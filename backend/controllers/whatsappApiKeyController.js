const { WhatsappApiKey, WhatsappAccount, User } = require('../models');
const { Op } = require('sequelize');
const { getVisibleTenantIds } = require('../utils/scopeHelper');
const { parsePagination, paginated } = require('../utils/pagination');

exports.list = async (req, res) => {
  try {
    const { search } = req.query;
    let where = {};
    if (req.user.role === 'super_admin') {
      where = {};
    } else {
      where = { tenantId: { [Op.in]: await getVisibleTenantIds(User, req.user) } };
    }
    if (req.user.role === 'user') where.userId = req.user.id;
    if (search) where.name = { [Op.like]: `%${search}%` };

    const pagination = parsePagination(req.query);
    const { rows: apiKeys, count } = await WhatsappApiKey.findAndCountAll({
      where,
      include: [{ model: WhatsappAccount, attributes: ['id', 'name', 'phone', 'status'] }],
      order: [['createdAt', 'DESC']],
      limit: pagination.limit,
      offset: pagination.offset,
    });
    res.json(paginated(apiKeys, count, pagination));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.create = async (req, res) => {
  try {
    const { name, whatsappAccountId } = req.body;
    if (!name) return res.status(400).json({ error: 'Name is required' });

    if (whatsappAccountId) {
      const account = await WhatsappAccount.findByPk(whatsappAccountId);
      if (!account) return res.status(404).json({ error: 'WhatsApp account not found' });
      if (req.user.role === 'user' && account.createdBy !== req.user.id) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    const apiKey = await WhatsappApiKey.create({
      name,
      userId: req.user.id,
      tenantId: req.user.tenantId,
      whatsappAccountId: whatsappAccountId || null,
    });
    res.status(201).json({ apiKey });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.update = async (req, res) => {
  try {
    const apiKey = await WhatsappApiKey.findByPk(req.params.id);
    if (!apiKey) return res.status(404).json({ error: 'API key not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(User, req.user);
      if (!visibleTenantIds.includes(apiKey.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    const { name, whatsappAccountId, isActive } = req.body;
    await apiKey.update({
      ...(name !== undefined && { name }),
      ...(whatsappAccountId !== undefined && { whatsappAccountId }),
      ...(isActive !== undefined && { isActive }),
    });
    res.json({ apiKey });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.remove = async (req, res) => {
  try {
    const apiKey = await WhatsappApiKey.findByPk(req.params.id);
    if (!apiKey) return res.status(404).json({ error: 'API key not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(User, req.user);
      if (!visibleTenantIds.includes(apiKey.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    await apiKey.destroy();
    res.json({ message: 'API key deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
