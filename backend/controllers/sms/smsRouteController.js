const { SmsRoute } = require('../../models/sms');
const { Op } = require('sequelize');
const { parsePagination, paginated } = require('../../utils/pagination');

// Static — every client's carrier/SMSC is told to point its DLR callback at this one
// shared URL; SmsCampaignMessage.providerMessageId is what disambiguates the message.
exports.dlrInfo = (req, res) => {
  const host = process.env.PUBLIC_API_URL || `${req.protocol}://${req.get('host')}`;
  res.json({ dlrWebhookUrl: `${host}/api/sms/dlr` });
};

exports.list = async (req, res) => {
  try {
    const { search } = req.query;
    const where = {};
    if (req.query.routeType) where.routeType = req.query.routeType;
    if (req.query.isActive !== undefined) where.isActive = req.query.isActive === 'true';
    if (search) where.name = { [Op.like]: `%${search}%` };

    const pagination = parsePagination(req.query);
    const { rows: routes, count } = await SmsRoute.findAndCountAll({
      where,
      order: [['createdAt', 'DESC']],
      limit: pagination.limit,
      offset: pagination.offset,
    });
    res.json(paginated(routes, count, pagination));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.get = async (req, res) => {
  try {
    const route = await SmsRoute.findByPk(req.params.id);
    if (!route) return res.status(404).json({ error: 'Route not found' });
    res.json({ route });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.create = async (req, res) => {
  try {
    const { name, routeType, smscId, apiUrl, apiUsername, apiPassword, dlrUrl, dlrIdRegex, costPerSms } = req.body;
    if (!name || !routeType) {
      return res.status(400).json({ error: 'Name and route type are required' });
    }
    const route = await SmsRoute.create({
      name, routeType, smscId, apiUrl, apiUsername, apiPassword, dlrUrl, dlrIdRegex,
      costPerSms: costPerSms || 0,
    });
    res.status(201).json({ route });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.update = async (req, res) => {
  try {
    const route = await SmsRoute.findByPk(req.params.id);
    if (!route) return res.status(404).json({ error: 'Route not found' });
    const { name, routeType, smscId, apiUrl, apiUsername, apiPassword, dlrUrl, dlrIdRegex, costPerSms, isActive } = req.body;
    await route.update({
      ...(name && { name }),
      ...(routeType && { routeType }),
      ...(smscId !== undefined && { smscId }),
      ...(apiUrl !== undefined && { apiUrl }),
      ...(apiUsername !== undefined && { apiUsername }),
      ...(apiPassword !== undefined && { apiPassword }),
      ...(dlrUrl !== undefined && { dlrUrl }),
      ...(dlrIdRegex !== undefined && { dlrIdRegex }),
      ...(costPerSms !== undefined && { costPerSms }),
      ...(isActive !== undefined && { isActive }),
    });
    res.json({ route });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.remove = async (req, res) => {
  try {
    const route = await SmsRoute.findByPk(req.params.id);
    if (!route) return res.status(404).json({ error: 'Route not found' });
    await route.destroy();
    res.json({ message: 'Route deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
