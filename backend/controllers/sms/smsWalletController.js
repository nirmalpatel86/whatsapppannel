const { SmsUser } = require('../../models/sms');
const { CoreUser } = require('../../models/core');
const smsWalletService = require('../../services/smsWalletService');
const { Op } = require('sequelize');
const { getVisibleCompanyIds } = require('../../utils/scopeHelper');
const { batchLoadIdentities, mergeForResponse } = require('../../services/coreIdentity');

const PORTAL = 'sms';

exports.getMyWallet = async (req, res) => {
  try {
    const wallet = await smsWalletService.getOrCreateWallet(req.user.id);
    res.json({ wallet });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getWallet = async (req, res) => {
  try {
    const { userId } = req.params;
    const targetUser = await SmsUser.findByPk(userId);
    if (!targetUser) return res.status(404).json({ error: 'User not found' });

    if (req.user.role !== 'super_admin') {
      const visibleCompanyIds = await getVisibleCompanyIds(SmsUser, req.user);
      if (!visibleCompanyIds.includes(targetUser.companyId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    const wallet = await smsWalletService.getOrCreateWallet(userId);
    const identities = await batchLoadIdentities([targetUser.coreUserId], PORTAL);
    const identity = identities.get(targetUser.coreUserId);
    res.json({ wallet, user: identity ? mergeForResponse(targetUser, identity) : targetUser.toJSON() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.recharge = async (req, res) => {
  try {
    const { userId, amount, reference } = req.body;

    if (!userId || !amount || amount <= 0) {
      return res.status(400).json({ error: 'Valid userId and positive amount required' });
    }

    const targetUser = await SmsUser.findByPk(userId);
    if (!targetUser) return res.status(404).json({ error: 'User not found' });

    if (req.user.role !== 'super_admin') {
      const visibleCompanyIds = await getVisibleCompanyIds(SmsUser, req.user);
      if (!visibleCompanyIds.includes(targetUser.companyId)) {
        return res.status(403).json({ error: 'You can only recharge users in your own scope' });
      }
      if (req.user.role === 'reseller') {
        const targetCoreUser = await CoreUser.findByPk(targetUser.coreUserId);
        if (!targetCoreUser || targetCoreUser.role !== 'user') {
          return res.status(403).json({ error: 'Resellers can only recharge their users' });
        }
      }
    }

    const { wallet, transaction, performerWallet } = await smsWalletService.recharge({
      targetUserId: userId,
      amount,
      performedById: req.user.id,
      reference,
    });

    res.json({ wallet, transaction, performerWallet, message: `Recharged ${amount} successfully` });
  } catch (err) {
    const status = /insufficient balance/i.test(err.message) ? 402 : 500;
    res.status(status).json({ error: err.message });
  }
};

exports.getRechargeableUsers = async (req, res) => {
  try {
    let where = {};
    const allowedRoles = req.user.role === 'super_admin'
      ? ['admin', 'reseller', 'user']
      : (req.user.role === 'reseller' ? ['user'] : ['reseller', 'user']);

    if (req.user.role !== 'super_admin') {
      where.companyId = { [Op.in]: await getVisibleCompanyIds(SmsUser, req.user) };
    }

    const rows = await SmsUser.findAll({ where, attributes: ['id', 'companyId', 'coreUserId'] });
    const identities = await batchLoadIdentities(rows.map((r) => r.coreUserId), PORTAL);

    const usersWithBalance = await Promise.all(
      rows
        .filter((r) => {
          const identity = identities.get(r.coreUserId);
          return identity && identity.fields.isActive && allowedRoles.includes(identity.coreUser.role);
        })
        .map(async (r) => {
          const identity = identities.get(r.coreUserId);
          const wallet = await smsWalletService.getOrCreateWallet(r.id);
          return { ...mergeForResponse(r, identity), Wallet: { balance: wallet.balance } };
        })
    );
    usersWithBalance.sort((a, b) => (a.name || '').localeCompare(b.name || ''));

    res.json({ users: usersWithBalance });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.checkBalance = async (req, res) => {
  try {
    const wallet = await smsWalletService.getOrCreateWallet(req.user.id);
    res.json({ balance: wallet.balance });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
