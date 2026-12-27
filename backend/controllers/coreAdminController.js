// Admin endpoints for the common identity: who can access which portal, and what rate
// they're charged per portal. Recharge itself stays on the existing /api/wallet routes
// (now core-backed) since those already work from any super_admin's point of view.
const { Op } = require('sequelize');
const { CoreUser, PortalAccess, DeductionRate, Wallet, AccessRequest } = require('../models/core');
const { getVisibleCoreUserIds } = require('../utils/coreScopeHelper');
const { parsePagination, paginated } = require('../utils/pagination');

const PORTALS = ['whatsapp', 'sms', 'bulkmail'];

exports.listUsers = async (req, res) => {
  try {
    const { search } = req.query;
    const where = {};
    if (req.coreUser.role !== 'super_admin') {
      const visibleIds = await getVisibleCoreUserIds(req.coreUser);
      where.id = visibleIds;
    }
    if (search) {
      where[Op.or] = [
        { name: { [Op.like]: `%${search}%` } },
        { phone: { [Op.like]: `%${search}%` } },
        { email: { [Op.like]: `%${search}%` } },
      ];
    }

    const pagination = parsePagination(req.query);
    const { rows: users, count } = await CoreUser.findAndCountAll({
      where, order: [['name', 'ASC']], limit: pagination.limit, offset: pagination.offset,
    });

    const result = await Promise.all(users.map(async (u) => {
      const [access, rates, wallet] = await Promise.all([
        PortalAccess.findAll({ where: { userId: u.id } }),
        DeductionRate.findAll({ where: { userId: u.id } }),
        Wallet.findOne({ where: { userId: u.id } }),
      ]);
      return {
        ...u.toJSON(),
        access: PORTALS.reduce((acc, p) => {
          const row = access.find(a => a.portal === p);
          acc[p] = !!(row && row.isActive);
          return acc;
        }, {}),
        rates: PORTALS.reduce((acc, p) => {
          const row = rates.find(r => r.portal === p);
          acc[p] = row ? row.rate : null;
          return acc;
        }, {}),
        balance: wallet ? wallet.balance : 0,
      };
    }));

    res.json(paginated(result, count, pagination));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

const assertVisible = async (req, target) => {
  if (req.coreUser.role === 'super_admin') return true;
  const visibleIds = await getVisibleCoreUserIds(req.coreUser);
  return visibleIds.includes(target.id);
};

exports.setAccess = async (req, res) => {
  try {
    const { id } = req.params;
    const { portal, isActive } = req.body;
    if (!PORTALS.includes(portal)) {
      return res.status(400).json({ error: 'Invalid portal' });
    }

    const target = await CoreUser.findByPk(id);
    if (!target) return res.status(404).json({ error: 'User not found' });
    if (!(await assertVisible(req, target))) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const [access] = await PortalAccess.findOrCreate({
      where: { userId: target.id, portal },
      defaults: { isActive: !!isActive, grantedBy: req.coreUser.id, grantedAt: new Date() },
    });
    await access.update({ isActive: !!isActive, grantedBy: req.coreUser.id, grantedAt: new Date() });

    res.json({ access });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.setRate = async (req, res) => {
  try {
    const { id } = req.params;
    const { portal, rate } = req.body;
    if (!PORTALS.includes(portal)) {
      return res.status(400).json({ error: 'Invalid portal' });
    }

    const target = await CoreUser.findByPk(id);
    if (!target) return res.status(404).json({ error: 'User not found' });
    if (!(await assertVisible(req, target))) {
      return res.status(403).json({ error: 'Access denied' });
    }

    if (rate === null || rate === '' || rate === undefined) {
      await DeductionRate.destroy({ where: { userId: target.id, portal } });
      return res.json({ rate: null });
    }

    const numRate = parseFloat(rate);
    if (isNaN(numRate) || numRate < 0) {
      return res.status(400).json({ error: 'Invalid rate' });
    }

    const [row] = await DeductionRate.findOrCreate({
      where: { userId: target.id, portal },
      defaults: { rate: numRate, updatedBy: req.coreUser.id },
    });
    await row.update({ rate: numRate, updatedBy: req.coreUser.id });

    res.json({ rate: row });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// The "notification" super_admin/admin see: users who logged in but didn't have access
// to a portal yet and asked for it (see accessRequestController.create).
exports.listAccessRequests = async (req, res) => {
  try {
    const where = { status: 'pending' };
    if (req.coreUser.role !== 'super_admin') {
      where.userId = await getVisibleCoreUserIds(req.coreUser);
    }
    const requests = await AccessRequest.findAll({
      where,
      include: [{ model: CoreUser, attributes: ['id', 'name', 'phone', 'email', 'role'] }],
      order: [['createdAt', 'ASC']],
    });
    res.json({ requests });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.resolveAccessRequest = async (req, res) => {
  try {
    const { id } = req.params;
    const { action } = req.body;
    if (!['approve', 'reject'].includes(action)) {
      return res.status(400).json({ error: 'Invalid action' });
    }

    const request = await AccessRequest.findByPk(id);
    if (!request) return res.status(404).json({ error: 'Request not found' });
    if (request.status !== 'pending') {
      return res.status(400).json({ error: 'This request was already resolved' });
    }

    const target = await CoreUser.findByPk(request.userId);
    if (!target || !(await assertVisible(req, target))) {
      return res.status(403).json({ error: 'Access denied' });
    }

    if (action === 'approve') {
      const [access] = await PortalAccess.findOrCreate({
        where: { userId: target.id, portal: request.portal },
        defaults: { isActive: true, grantedBy: req.coreUser.id, grantedAt: new Date() },
      });
      await access.update({ isActive: true, grantedBy: req.coreUser.id, grantedAt: new Date() });
    }

    await request.update({
      status: action === 'approve' ? 'approved' : 'rejected',
      resolvedBy: req.coreUser.id,
      resolvedAt: new Date(),
    });
    res.json({ request });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
