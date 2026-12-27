const { SmsSenderId, SmsRoute, SmsUser } = require('../../models/sms');
const { Op } = require('sequelize');
const { getVisibleTenantIds } = require('../../utils/scopeHelper');
const { parsePagination, paginated } = require('../../utils/pagination');

exports.list = async (req, res) => {
  try {
    const { search } = req.query;
    const tenantId = req.user.role === 'super_admin'
      ? (req.query.tenantId || req.user.tenantId)
      : { [Op.in]: await getVisibleTenantIds(SmsUser, req.user) };

    const where = { tenantId };
    if (req.query.status) where.status = req.query.status;
    if (search) where.senderId = { [Op.like]: `%${search}%` };

    const pagination = parsePagination(req.query);
    const { rows: senderIds, count } = await SmsSenderId.findAndCountAll({
      where,
      include: [{ model: SmsRoute, attributes: ['id', 'name', 'routeType'] }],
      order: [['createdAt', 'DESC']],
      limit: pagination.limit,
      offset: pagination.offset,
    });
    res.json(paginated(senderIds, count, pagination));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.get = async (req, res) => {
  try {
    const senderId = await SmsSenderId.findByPk(req.params.id, {
      include: [{ model: SmsRoute, attributes: ['id', 'name', 'routeType'] }],
    });
    if (!senderId) return res.status(404).json({ error: 'Sender ID not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(SmsUser, req.user);
      if (!visibleTenantIds.includes(senderId.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    res.json({ senderId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.create = async (req, res) => {
  try {
    const tenantId = req.user.role === 'super_admin'
      ? (req.body.tenantId || req.user.tenantId)
      : req.user.tenantId;

    const { senderId, routeId, entityId } = req.body;
    if (!senderId) return res.status(400).json({ error: 'Sender ID is required' });
    if (senderId.length > 11) return res.status(400).json({ error: 'Sender ID must be 11 characters or less' });

    const record = await SmsSenderId.create({
      tenantId, senderId, routeId: routeId || null, entityId: entityId || null,
      status: req.user.role === 'super_admin' ? 'approved' : 'pending',
    });

    res.status(201).json({ senderId: record });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.update = async (req, res) => {
  try {
    const record = await SmsSenderId.findByPk(req.params.id);
    if (!record) return res.status(404).json({ error: 'Sender ID not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(SmsUser, req.user);
      if (!visibleTenantIds.includes(record.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    const { senderId, routeId, entityId, status, isActive } = req.body;
    await record.update({
      ...(senderId && { senderId }),
      ...(routeId !== undefined && { routeId }),
      ...(entityId !== undefined && { entityId }),
      ...(req.user.role === 'super_admin' && status && { status }),
      ...(isActive !== undefined && { isActive }),
    });
    res.json({ senderId: record });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.remove = async (req, res) => {
  try {
    const record = await SmsSenderId.findByPk(req.params.id);
    if (!record) return res.status(404).json({ error: 'Sender ID not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(SmsUser, req.user);
      if (!visibleTenantIds.includes(record.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    await record.destroy();
    res.json({ message: 'Sender ID deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
