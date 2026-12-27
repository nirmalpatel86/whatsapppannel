const { BmSender, BmSmtp, BmSenderGroup, BmUser } = require('../../models/bulkmail');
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
    if (search) {
      where[Op.or] = [
        { name: { [Op.like]: `%${search}%` } },
        { email: { [Op.like]: `%${search}%` } },
      ];
    }

    const pagination = parsePagination(req.query);
    const { rows: senders, count } = await BmSender.findAndCountAll({
      where,
      include: [
        { model: BmSmtp, attributes: ['id', 'name', 'host'] },
        { model: BmSenderGroup, attributes: ['id', 'name'] },
      ],
      order: [['createdAt', 'DESC']],
      limit: pagination.limit,
      offset: pagination.offset,
    });
    res.json(paginated(senders, count, pagination));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.get = async (req, res) => {
  try {
    const sender = await BmSender.findByPk(req.params.id, {
      include: [{ model: BmSmtp }, { model: BmSenderGroup }],
    });
    if (!sender) return res.status(404).json({ error: 'Sender not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(BmUser, req.user);
      if (!visibleTenantIds.includes(sender.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    res.json({ sender });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.create = async (req, res) => {
  try {
    const tenantId = req.user.role === 'super_admin'
      ? (req.body.tenantId || req.user.tenantId)
      : req.user.tenantId;

    const { name, email, replyName, replyEmail, smtpId, senderGroupId } = req.body;
    if (!name || !email) return res.status(400).json({ error: 'Name and email are required' });

    const sender = await BmSender.create({
      tenantId, name, email,
      replyName: replyName || null, replyEmail: replyEmail || null,
      smtpId: smtpId || null, senderGroupId: senderGroupId || null,
    });
    res.status(201).json({ sender });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.update = async (req, res) => {
  try {
    const sender = await BmSender.findByPk(req.params.id);
    if (!sender) return res.status(404).json({ error: 'Sender not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(BmUser, req.user);
      if (!visibleTenantIds.includes(sender.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    const { name, email, replyName, replyEmail, smtpId, senderGroupId, isActive } = req.body;
    await sender.update({
      ...(name && { name }),
      ...(email && { email }),
      ...(replyName !== undefined && { replyName }),
      ...(replyEmail !== undefined && { replyEmail }),
      ...(smtpId !== undefined && { smtpId }),
      ...(senderGroupId !== undefined && { senderGroupId }),
      ...(isActive !== undefined && { isActive }),
    });
    res.json({ sender });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.remove = async (req, res) => {
  try {
    const sender = await BmSender.findByPk(req.params.id);
    if (!sender) return res.status(404).json({ error: 'Sender not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(BmUser, req.user);
      if (!visibleTenantIds.includes(sender.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    await sender.destroy();
    res.json({ message: 'Sender deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
