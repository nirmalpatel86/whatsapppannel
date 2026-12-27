const { BmCampaign, BmUser } = require('../../models/bulkmail');
const { Op } = require('sequelize');
const { getVisibleTenantIds } = require('../../utils/scopeHelper');
const { parsePagination, paginated } = require('../../utils/pagination');

exports.getReport = async (req, res) => {
  try {
    const { campaignId, startDate, endDate, search } = req.query;
    const tenantId = req.user.role === 'super_admin'
      ? (req.query.tenantId || req.user.tenantId)
      : { [Op.in]: await getVisibleTenantIds(BmUser, req.user) };

    const where = { tenantId };
    if (campaignId) where.id = campaignId;
    if (search) where.name = { [Op.like]: `%${search}%` };
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt[Op.gte] = new Date(startDate);
      if (endDate) where.createdAt[Op.lte] = new Date(`${endDate}T23:59:59.999Z`);
    }

    const campaigns = await BmCampaign.findAll({ where, order: [['createdAt', 'DESC']] });

    const campaignStats = campaigns.map(c => ({
      id: c.id,
      name: c.name,
      sent: c.sentCount || 0,
      delivered: c.deliveredCount || 0,
      opened: c.openCount || 0,
      clicked: c.clickCount || 0,
      bounced: c.bounceCount || 0,
      unsubscribed: c.unsubscribeCount || 0,
    }));

    const summary = campaignStats.reduce((acc, c) => ({
      totalSent: acc.totalSent + c.sent,
      delivered: acc.delivered + c.delivered,
      opened: acc.opened + c.opened,
      clicked: acc.clicked + c.clicked,
      bounced: acc.bounced + c.bounced,
    }), { totalSent: 0, delivered: 0, opened: 0, clicked: 0, bounced: 0 });

    // summary is computed over every matching campaign; only the per-campaign
    // breakdown table below is paginated.
    const pagination = parsePagination(req.query);
    const page = campaignStats.slice(pagination.offset, pagination.offset + pagination.limit);
    res.json({ ...paginated(page, campaignStats.length, pagination), summary });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
