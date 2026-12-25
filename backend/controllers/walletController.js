const { User } = require('../models');
const { Transaction, CoreUser } = require('../models/core');
const walletService = require('../services/walletService');
const { Op } = require('sequelize');
const { getVisibleCompanyIds } = require('../utils/scopeHelper');
const { batchLoadIdentities, mergeForResponse } = require('../services/coreIdentity');

const PORTAL = 'whatsapp';

exports.getMyWallet = async (req, res) => {
  try {
    const wallet = await walletService.getOrCreateWallet(req.user.id);
    res.json({ wallet, pricing: walletService.META_PRICING });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getWallet = async (req, res) => {
  try {
    const { userId } = req.params;
    const targetUser = await User.findByPk(userId);
    if (!targetUser) return res.status(404).json({ error: 'User not found' });

    if (req.user.role !== 'super_admin') {
      const visibleCompanyIds = await getVisibleCompanyIds(User, req.user);
      if (!visibleCompanyIds.includes(targetUser.companyId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    const wallet = await walletService.getOrCreateWallet(userId);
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

    const targetUser = await User.findByPk(userId);
    if (!targetUser) return res.status(404).json({ error: 'User not found' });

    // Super admin can recharge anyone; admin/reseller only within their own visible scope
    if (req.user.role !== 'super_admin') {
      const visibleCompanyIds = await getVisibleCompanyIds(User, req.user);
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

    const { wallet, transaction, performerWallet } = await walletService.recharge({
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

exports.getTransactions = async (req, res) => {
  try {
    const { userId } = req.params;
    const { page = 1, limit = 50, type, startDate, endDate } = req.query;

    // Determine target user
    let targetUserId = userId || req.user.id;

    if (userId && req.user.role !== 'super_admin' && req.user.role !== 'user') {
      const targetUser = await User.findByPk(userId);
      const visibleCompanyIds = await getVisibleCompanyIds(User, req.user);
      if (!targetUser || !visibleCompanyIds.includes(targetUser.companyId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    if (userId && req.user.role === 'user' && parseInt(userId) !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const wallet = await walletService.getOrCreateWallet(targetUserId);

    const where = { walletId: wallet.id };
    if (type) where.type = type;
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt[Op.gte] = new Date(startDate);
      if (endDate) where.createdAt[Op.lte] = new Date(endDate);
    }

    const transactions = await Transaction.findAndCountAll({
      where,
      include: [
        { model: CoreUser, as: 'performer', attributes: ['id', 'name', 'email', 'role'] },
      ],
      order: [['createdAt', 'DESC']],
      limit: parseInt(limit),
      offset: (parseInt(page) - 1) * parseInt(limit),
    });

    res.json({
      transactions: transactions.rows,
      total: transactions.count,
      page: parseInt(page),
      totalPages: Math.ceil(transactions.count / parseInt(limit)),
      wallet,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getRechargeableUsers = async (req, res) => {
  try {
    let where = {};
    const allowedRoles = req.user.role === 'super_admin'
      ? ['admin', 'reseller', 'user']
      : (req.user.role === 'reseller' ? ['user'] : ['reseller', 'user']);

    if (req.user.role !== 'super_admin') {
      where.companyId = { [Op.in]: await getVisibleCompanyIds(User, req.user) };
    }

    const rows = await User.findAll({ where, attributes: ['id', 'companyId', 'coreUserId'] });
    const identities = await batchLoadIdentities(rows.map((r) => r.coreUserId), PORTAL);

    const usersWithBalance = await Promise.all(
      rows
        .filter((r) => {
          const identity = identities.get(r.coreUserId);
          return identity && identity.fields.isActive && allowedRoles.includes(identity.coreUser.role);
        })
        .map(async (r) => {
          const identity = identities.get(r.coreUserId);
          const wallet = await walletService.getOrCreateWallet(r.id);
          return { ...mergeForResponse(r, identity), Wallet: { balance: wallet.balance } };
        })
    );
    usersWithBalance.sort((a, b) => (a.name || '').localeCompare(b.name || ''));

    res.json({ users: usersWithBalance });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getPricing = async (req, res) => {
  res.json({ pricing: walletService.META_PRICING });
};

exports.checkBalance = async (req, res) => {
  try {
    const { messages = 1, category = 'text_only' } = req.query;
    const result = await walletService.checkBalance(req.user.id, parseInt(messages), category);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
