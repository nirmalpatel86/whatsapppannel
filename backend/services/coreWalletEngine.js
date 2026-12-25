// Shared wallet/deduction engine backing every portal's wallet service.
//
// Balances and transactions now live in the shared core_panel database (one wallet per
// person, not one per portal), keyed by CoreUser.id. Every portal controller still calls
// its wallet service with a *local* (portal-DB) userId though, exactly as before this
// change — so this engine's job is to transparently resolve local userId -> coreUserId
// (via the `coreUserId` column added to each portal's local Users table) and operate on
// the core Wallet/Transaction/DeductionRate models instead.
//
// A per-user, per-portal DeductionRate (set by an admin) always wins over the portal's
// own default pricing when present.
const { coreSequelize, Wallet, Transaction, DeductionRate, CoreUser } = require('../models/core');

async function resolveCoreUserId(LocalUserModel, localUserId) {
  const localUser = await LocalUserModel.findByPk(localUserId, { attributes: ['id', 'coreUserId'] });
  if (!localUser || !localUser.coreUserId) {
    throw new Error('This account is not linked to the shared user database yet. Contact an admin.');
  }
  return localUser.coreUserId;
}

/**
 * @param {object} opts
 * @param {import('sequelize').Model} opts.LocalUserModel - e.g. User, SmsUser, BmUser
 * @param {'whatsapp'|'sms'|'bulkmail'} opts.portal
 * @param {(category: string) => number} opts.getDefaultCost - portal's own fallback pricing
 */
function createWalletService({ LocalUserModel, portal, getDefaultCost }) {
  const getOrCreateWallet = async (localUserId) => {
    const coreUserId = await resolveCoreUserId(LocalUserModel, localUserId);
    let [wallet] = await Wallet.findOrCreate({
      where: { userId: coreUserId },
      defaults: { balance: 0 },
    });
    return wallet;
  };

  const getRate = async (localUserId, category, fallbackCost) => {
    const coreUserId = await resolveCoreUserId(LocalUserModel, localUserId);
    const override = await DeductionRate.findOne({ where: { userId: coreUserId, portal } });
    if (override) return override.rate;
    return fallbackCost != null ? fallbackCost : getDefaultCost(category);
  };

  // Only super_admin injects fresh funds into the system (manual top-up, representing
  // money received outside the app). Every admin/reseller recharge instead transfers
  // out of the performer's own wallet, so money can't be created out of thin air at
  // any level below super_admin.
  const recharge = async ({ targetUserId, amount, performedById, reference }) => {
    const parsedAmount = parseFloat(amount);
    const coreUserId = await resolveCoreUserId(LocalUserModel, targetUserId);
    const performedBy = performedById ? await resolveCoreUserId(LocalUserModel, performedById) : null;

    const t = await coreSequelize.transaction();
    try {
      let performerWallet = null;
      let performerCoreUser = null;
      if (performedBy && performedBy !== coreUserId) {
        performerCoreUser = await CoreUser.findByPk(performedBy, { transaction: t });
      }
      const transferFromPerformer = !!(performerCoreUser && performerCoreUser.role !== 'super_admin');

      if (transferFromPerformer) {
        performerWallet = await Wallet.findOne({
          where: { userId: performedBy },
          lock: t.LOCK.UPDATE,
          transaction: t,
        });
        if (!performerWallet) {
          await t.rollback();
          throw new Error('Your own wallet was not found. Contact an admin.');
        }
        if (performerWallet.balance < parsedAmount) {
          await t.rollback();
          throw new Error(`Insufficient balance in your own wallet. Need ${parsedAmount.toFixed(4)}, have ${performerWallet.balance.toFixed(4)}`);
        }
      }

      let [wallet] = await Wallet.findOrCreate({
        where: { userId: coreUserId },
        defaults: { balance: 0 },
        transaction: t,
      });

      const newBalance = wallet.balance + parsedAmount;
      await wallet.update({
        balance: newBalance,
        totalRecharged: wallet.totalRecharged + parsedAmount,
      }, { transaction: t });

      const targetCoreUser = transferFromPerformer
        ? await CoreUser.findByPk(coreUserId, { transaction: t, attributes: ['name', 'phone'] })
        : null;

      const transaction = await Transaction.create({
        walletId: wallet.id,
        userId: coreUserId,
        portal,
        type: 'recharge',
        amount: parsedAmount,
        balanceAfter: newBalance,
        description: transferFromPerformer
          ? `Recharge of ${amount} (sent from ${performerCoreUser.name}'s wallet)`
          : `Recharge of ${amount}`,
        performedBy,
        reference: reference || null,
      }, { transaction: t });

      let performerTransaction = null;
      if (transferFromPerformer) {
        const performerNewBalance = performerWallet.balance - parsedAmount;
        await performerWallet.update({
          balance: performerNewBalance,
          totalSpent: performerWallet.totalSpent + parsedAmount,
        }, { transaction: t });

        performerTransaction = await Transaction.create({
          walletId: performerWallet.id,
          userId: performedBy,
          portal,
          type: 'deduction',
          amount: parsedAmount,
          balanceAfter: performerNewBalance,
          description: `Recharge sent to ${targetCoreUser ? targetCoreUser.name : 'user'}`,
          performedBy,
          reference: reference || null,
        }, { transaction: t });
      }

      await t.commit();
      return {
        wallet: await wallet.reload(),
        transaction,
        performerWallet: performerWallet ? await performerWallet.reload() : null,
        performerTransaction,
      };
    } catch (err) {
      if (!t.finished) await t.rollback();
      throw err;
    }
  };

  const deductForMessage = async ({ userId, messageId, campaignId, recipientPhone, category = 'text_only', cost: explicitCost, description: descriptionOverride }) => {
    const coreUserId = await resolveCoreUserId(LocalUserModel, userId);
    const cost = explicitCost != null ? explicitCost : await getRate(userId, category);

    const t = await coreSequelize.transaction();
    try {
      const wallet = await Wallet.findOne({
        where: { userId: coreUserId },
        lock: t.LOCK.UPDATE,
        transaction: t,
      });

      if (!wallet) {
        await t.rollback();
        throw new Error('Wallet not found. Please contact admin for recharge.');
      }

      if (wallet.balance < cost) {
        await t.rollback();
        throw new Error(`Insufficient balance. Need ${cost.toFixed(4)}, have ${wallet.balance.toFixed(4)}`);
      }

      const newBalance = wallet.balance - cost;
      await wallet.update({
        balance: newBalance,
        totalSpent: wallet.totalSpent + cost,
      }, { transaction: t });

      const description = descriptionOverride || (campaignId
        ? `Campaign message to ${recipientPhone}`
        : `Message to ${recipientPhone}`);

      const transaction = await Transaction.create({
        walletId: wallet.id,
        userId: coreUserId,
        portal,
        type: 'deduction',
        amount: cost,
        balanceAfter: newBalance,
        description,
        messageId: messageId || null,
        campaignId: campaignId || null,
        messageCategory: category,
        recipientPhone,
      }, { transaction: t });

      await t.commit();
      return { wallet: await wallet.reload(), transaction, cost };
    } catch (err) {
      if (!t.finished) await t.rollback();
      throw err;
    }
  };

  const checkBalance = async (userId, requiredMessages = 1, category = 'text_only') => {
    const wallet = await getOrCreateWallet(userId);
    const costPerMessage = await getRate(userId, category);
    const totalCost = costPerMessage * requiredMessages;
    return {
      balance: wallet.balance,
      costPerMessage,
      totalCost,
      canSend: wallet.balance >= totalCost,
      maxMessages: costPerMessage > 0 ? Math.floor(wallet.balance / costPerMessage) : Infinity,
    };
  };

  return {
    portal,
    getOrCreateWallet,
    getRate,
    recharge,
    deductForMessage,
    checkBalance,
  };
}

module.exports = { createWalletService, resolveCoreUserId, CoreUser, Wallet, Transaction, DeductionRate };
