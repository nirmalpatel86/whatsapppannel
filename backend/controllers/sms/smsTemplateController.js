const { SmsTemplate, SmsSenderId, SmsRoute, SmsUser } = require('../../models/sms');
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
    if (req.query.templateType) where.templateType = req.query.templateType;
    if (req.query.status) where.status = req.query.status;
    if (search) where.name = { [Op.like]: `%${search}%` };

    const pagination = parsePagination(req.query);
    const { rows: templates, count } = await SmsTemplate.findAndCountAll({
      where,
      include: [
        { model: SmsSenderId, attributes: ['id', 'senderId'] },
        { model: SmsRoute, attributes: ['id', 'name', 'routeType'] },
      ],
      order: [['createdAt', 'DESC']],
      limit: pagination.limit,
      offset: pagination.offset,
    });
    res.json(paginated(templates, count, pagination));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.get = async (req, res) => {
  try {
    const template = await SmsTemplate.findByPk(req.params.id, {
      include: [
        { model: SmsSenderId, attributes: ['id', 'senderId'] },
        { model: SmsRoute, attributes: ['id', 'name', 'routeType'] },
      ],
    });
    if (!template) return res.status(404).json({ error: 'Template not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(SmsUser, req.user);
      if (!visibleTenantIds.includes(template.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    res.json({ template });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.create = async (req, res) => {
  try {
    const tenantId = req.user.role === 'super_admin'
      ? (req.body.tenantId || req.user.tenantId)
      : req.user.tenantId;

    const { name, body, senderIdId, routeId, dltContentId, entityId, templateType, isUnicode } = req.body;
    if (!name || !body) return res.status(400).json({ error: 'Name and body are required' });

    const template = await SmsTemplate.create({
      tenantId,
      createdBy: req.user.id,
      name, body, senderIdId: senderIdId || null, routeId: routeId || null,
      dltContentId: dltContentId || null, entityId: entityId || null,
      templateType: templateType || 'transactional',
      isUnicode: isUnicode || false,
      status: req.user.role === 'super_admin' ? 'approved' : 'pending',
    });
    res.status(201).json({ template });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.update = async (req, res) => {
  try {
    const template = await SmsTemplate.findByPk(req.params.id);
    if (!template) return res.status(404).json({ error: 'Template not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(SmsUser, req.user);
      if (!visibleTenantIds.includes(template.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    const canSetStatus = req.user.role === 'super_admin' || req.user.role === 'admin';
    const { name, body, senderIdId, routeId, dltContentId, entityId, templateType, isUnicode, status } = req.body;
    if (status && !canSetStatus) {
      return res.status(403).json({ error: 'Only super_admin or admin can approve/reject templates' });
    }
    if (status && !['draft', 'pending', 'approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }
    await template.update({
      ...(name && { name }),
      ...(body && { body }),
      ...(senderIdId !== undefined && { senderIdId }),
      ...(routeId !== undefined && { routeId }),
      ...(dltContentId !== undefined && { dltContentId }),
      ...(entityId !== undefined && { entityId }),
      ...(templateType && { templateType }),
      ...(isUnicode !== undefined && { isUnicode }),
      ...(canSetStatus && status && { status }),
    });
    res.json({ template });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.remove = async (req, res) => {
  try {
    const template = await SmsTemplate.findByPk(req.params.id);
    if (!template) return res.status(404).json({ error: 'Template not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(SmsUser, req.user);
      if (!visibleTenantIds.includes(template.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    await template.destroy();
    res.json({ message: 'Template deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
