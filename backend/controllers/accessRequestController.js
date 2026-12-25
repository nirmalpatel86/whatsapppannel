// A user (logged in via any portal, or holding a core-only "no access yet" token) asking
// an admin to grant them access to a portal they don't already have — super_admin/admin
// see these as a notification (coreAdminController.listAccessRequests) and approve/reject.
const { AccessRequest } = require('../models/core');
const { hasPortalAccess } = require('../services/coreUserProvisioning');

const PORTALS = ['whatsapp', 'sms', 'bulkmail'];

exports.create = async (req, res) => {
  try {
    const { portal, note } = req.body;
    if (!PORTALS.includes(portal)) {
      return res.status(400).json({ error: 'Invalid portal' });
    }

    if (await hasPortalAccess(req.coreUser.id, portal)) {
      return res.status(400).json({ error: 'You already have access to this portal' });
    }
    const existing = await AccessRequest.findOne({
      where: { userId: req.coreUser.id, portal, status: 'pending' },
    });
    if (existing) {
      return res.status(400).json({ error: 'A request for this portal is already pending' });
    }

    const request = await AccessRequest.create({ userId: req.coreUser.id, portal, note: note || null });
    res.status(201).json({ request });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.mine = async (req, res) => {
  try {
    const requests = await AccessRequest.findAll({
      where: { userId: req.coreUser.id },
      order: [['createdAt', 'DESC']],
    });
    res.json({ requests });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
