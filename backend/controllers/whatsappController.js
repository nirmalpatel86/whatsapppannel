const { WhatsappAccount, User } = require('../models');
const sessionManager = require('../whatsapp/sessionManager');
const QRCode = require('qrcode');
const { Op } = require('sequelize');
const { getVisibleTenantIds } = require('../utils/scopeHelper');
const { parsePagination, paginated } = require('../utils/pagination');

exports.listAccounts = async (req, res) => {
  try {
    const { search, status } = req.query;
    const where = {};
    if (req.user.role === 'super_admin') {
      where.tenantId = req.query.tenantId || req.user.tenantId;
    } else if (req.user.role === 'admin' || req.user.role === 'reseller') {
      where.tenantId = { [Op.in]: await getVisibleTenantIds(User, req.user) };
    } else {
      where.createdBy = req.user.id;
    }
    if (search) where.name = { [Op.like]: `%${search}%` };
    if (status) where.status = status;

    const pagination = parsePagination(req.query);
    const { rows: accounts, count } = await WhatsappAccount.findAndCountAll({
      where,
      order: [['createdAt', 'DESC']],
      limit: pagination.limit,
      offset: pagination.offset,
    });
    res.json(paginated(accounts, count, pagination));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.createAccount = async (req, res) => {
  try {
    const tenantId = req.user.role === 'super_admin'
      ? (req.body.tenantId || req.user.tenantId)
      : req.user.tenantId;

    const userLimit = req.user.maxWhatsappAccounts || 1;
    const existingCount = await WhatsappAccount.count({ where: { createdBy: req.user.id } });

    if (existingCount >= userLimit) {
      return res.status(400).json({ error: `Maximum WhatsApp accounts reached (${userLimit})` });
    }

    const requestedProvider = req.body.provider === 'meta_cloud' ? 'meta_cloud' : 'baileys';
    // Admin/super_admin can create an account of either provider for anyone; resellers/users
    // are limited to what admin granted them via User.whatsappProviderAccess.
    const isPrivileged = ['super_admin', 'admin'].includes(req.user.role);
    if (!isPrivileged) {
      const access = req.user.whatsappProviderAccess || 'baileys';
      const allowed = access === 'both'
        ? ['baileys', 'meta_cloud']
        : access === 'official' ? ['meta_cloud'] : ['baileys'];
      if (!allowed.includes(requestedProvider)) {
        return res.status(403).json({ error: 'You are not permitted to create this type of WhatsApp account. Ask your admin for access.' });
      }
    }

    const account = await WhatsappAccount.create({
      tenantId,
      createdBy: req.user.id,
      name: req.body.name || 'WhatsApp Account',
      provider: requestedProvider,
    });
    res.status(201).json({ account });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.connectAccount = async (req, res) => {
  try {
    const account = await WhatsappAccount.findByPk(req.params.id);
    if (!account) return res.status(404).json({ error: 'Account not found' });

    if (req.user.role === 'user' && account.createdBy !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    } else if (req.user.role !== 'super_admin' && req.user.role !== 'user') {
      const visibleTenantIds = await getVisibleTenantIds(User, req.user);
      if (!visibleTenantIds.includes(account.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    if (account.provider === 'meta_cloud') {
      return res.status(400).json({ error: 'Official WhatsApp accounts connect via Embedded Signup, not QR scan. Use the "Connect Official WhatsApp" button.' });
    }

    await account.update({ status: 'connecting' });
    await sessionManager.createSession(account.id);
    res.json({ message: 'Connection initiated. Watch for QR code via WebSocket.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.disconnectAccount = async (req, res) => {
  try {
    const account = await WhatsappAccount.findByPk(req.params.id);
    if (!account) return res.status(404).json({ error: 'Account not found' });

    if (req.user.role === 'user' && account.createdBy !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    } else if (req.user.role !== 'super_admin' && req.user.role !== 'user') {
      const visibleTenantIds = await getVisibleTenantIds(User, req.user);
      if (!visibleTenantIds.includes(account.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    await sessionManager.disconnectSession(account.id);
    await account.update({ status: 'disconnected' });
    res.json({ message: 'Disconnected' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getStatus = async (req, res) => {
  try {
    const account = await WhatsappAccount.findByPk(req.params.id);
    if (!account) return res.status(404).json({ error: 'Account not found' });

    if (req.user.role === 'user' && account.createdBy !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    } else if (req.user.role !== 'super_admin' && req.user.role !== 'user') {
      const visibleTenantIds = await getVisibleTenantIds(User, req.user);
      if (!visibleTenantIds.includes(account.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    res.json({ status: account.status, phone: account.phone });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.deleteAccount = async (req, res) => {
  try {
    const account = await WhatsappAccount.findByPk(req.params.id);
    if (!account) return res.status(404).json({ error: 'Account not found' });

    if (req.user.role === 'user' && account.createdBy !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    } else if (req.user.role !== 'super_admin' && req.user.role !== 'user') {
      const visibleTenantIds = await getVisibleTenantIds(User, req.user);
      if (!visibleTenantIds.includes(account.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    if (await sessionManager.isConnected(account.id)) {
      await sessionManager.disconnectSession(account.id);
    }
    await account.destroy();
    res.json({ message: 'Account deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
