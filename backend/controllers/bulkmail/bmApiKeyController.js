const { BmApiKey, BmSender, BmUser } = require('../../models/bulkmail');
const { Op } = require('sequelize');
const { getVisibleTenantIds } = require('../../utils/scopeHelper');
const { parsePagination, paginated } = require('../../utils/pagination');

exports.list = async (req, res) => {
  try {
    const { search } = req.query;
    const tenantId = req.user.role === 'super_admin'
      ? (req.query.tenantId || req.user.tenantId)
      : { [Op.in]: await getVisibleTenantIds(BmUser, req.user) };

    const where = { tenantId };
    if (req.user.role === 'user') where.userId = req.user.id;
    if (search) where.name = { [Op.like]: `%${search}%` };

    const pagination = parsePagination(req.query);
    const { rows: apiKeys, count } = await BmApiKey.findAndCountAll({
      where,
      include: [{ model: BmSender, attributes: ['id', 'name', 'email'] }],
      order: [['createdAt', 'DESC']],
      limit: pagination.limit,
      offset: pagination.offset,
    });
    res.json(paginated(apiKeys, count, pagination));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.get = async (req, res) => {
  try {
    const apiKey = await BmApiKey.findByPk(req.params.id, {
      include: [{ model: BmSender }],
    });
    if (!apiKey) return res.status(404).json({ error: 'API key not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(BmUser, req.user);
      if (!visibleTenantIds.includes(apiKey.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    res.json({ apiKey });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.create = async (req, res) => {
  try {
    const tenantId = req.user.role === 'super_admin'
      ? (req.body.tenantId || req.user.tenantId)
      : req.user.tenantId;

    const { name, senderId } = req.body;
    if (!name) return res.status(400).json({ error: 'Name is required' });

    const apiKey = await BmApiKey.create({
      userId: req.user.id, tenantId, name,
      senderId: senderId || null,
    });
    res.status(201).json({ apiKey });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.update = async (req, res) => {
  try {
    const apiKey = await BmApiKey.findByPk(req.params.id);
    if (!apiKey) return res.status(404).json({ error: 'API key not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(BmUser, req.user);
      if (!visibleTenantIds.includes(apiKey.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    const { name, senderId, isActive } = req.body;
    await apiKey.update({
      ...(name && { name }),
      ...(senderId !== undefined && { senderId }),
      ...(isActive !== undefined && { isActive }),
    });
    res.json({ apiKey });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.remove = async (req, res) => {
  try {
    const apiKey = await BmApiKey.findByPk(req.params.id);
    if (!apiKey) return res.status(404).json({ error: 'API key not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(BmUser, req.user);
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
