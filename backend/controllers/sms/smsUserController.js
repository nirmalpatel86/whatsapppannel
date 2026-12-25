const { SmsUser, SmsCompany, SmsImpersonationLog } = require('../../models/sms');
const { CoreUser } = require('../../models/core');
const { Op } = require('sequelize');
const { getVisibleCompanyIds } = require('../../utils/scopeHelper');
const { findOrCreateCoreUserForPortal } = require('../../services/coreUserProvisioning');
const { batchLoadIdentities, mergeForResponse, setPortalActive } = require('../../services/coreIdentity');
const jwt = require('jsonwebtoken');

const PORTAL = 'sms';
// Roles that own their own tenant space and therefore get a dedicated Company at creation.
const OWNS_COMPANY_ROLES = ['super_admin', 'admin', 'reseller'];
const PHONE_REGEX = /^\d{12}$/;
const ROLE_RANK = { super_admin: 4, admin: 3, reseller: 2, user: 1 };

exports.list = async (req, res) => {
  try {
    let where = {};
    if (req.user.role === 'super_admin') {
      if (req.query.companyId) where.companyId = req.query.companyId;
    } else {
      const visibleCompanyIds = await getVisibleCompanyIds(SmsUser, req.user);
      where.companyId = { [Op.in]: visibleCompanyIds };
    }
    const rows = await SmsUser.findAll({ where, include: [{ model: SmsCompany }] });
    const identities = await batchLoadIdentities(rows.map((r) => r.coreUserId), PORTAL);
    const users = rows.map((r) => {
      const identity = identities.get(r.coreUserId);
      return identity ? mergeForResponse(r, identity) : r.toJSON();
    });
    res.json({ users });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.create = async (req, res) => {
  try {
    const { name, phone, email, password, role, companyName } = req.body;

    if (!phone) {
      return res.status(400).json({ error: 'Phone number is required' });
    }
    if (!PHONE_REGEX.test(phone)) {
      return res.status(400).json({ error: 'Mobile number must be exactly 12 digits (country code + number)' });
    }

    if (req.user.role === 'reseller' && role !== 'user') {
      return res.status(403).json({ error: 'Resellers can only create users' });
    }

    const existingPhone = await CoreUser.findOne({ where: { phone } });
    if (existingPhone) {
      return res.status(400).json({ error: 'Phone number already in use' });
    }

    const canSetRole = ['super_admin', 'admin'].includes(req.user.role);
    const targetRole = canSetRole ? (role || 'user') : 'user';

    const { coreUser } = await findOrCreateCoreUserForPortal({
      name, phone, email, password, role: targetRole, portal: PORTAL,
      grantedBy: req.user.coreUserId, parentId: req.user.coreUserId,
    });

    const user = await SmsUser.create({ coreUserId: coreUser.id });

    if (OWNS_COMPANY_ROLES.includes(targetRole)) {
      // Each reseller/admin gets their own isolated tenant space — never shared with siblings.
      const company = await SmsCompany.create({
        name: companyName || `${name}'s Company`,
        ownerId: user.id,
      });
      await user.update({ companyId: company.id });
    } else {
      const companyId = canSetRole ? (req.body.companyId || req.user.companyId) : req.user.companyId;
      await user.update({ companyId });
    }

    const identities = await batchLoadIdentities([coreUser.id], PORTAL);
    res.status(201).json({ user: mergeForResponse(user, identities.get(coreUser.id)) });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
};

exports.update = async (req, res) => {
  try {
    const user = await SmsUser.findByPk(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    if (req.user.role !== 'super_admin') {
      const visibleCompanyIds = await getVisibleCompanyIds(SmsUser, req.user);
      if (!visibleCompanyIds.includes(user.companyId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    const coreUser = await CoreUser.findByPk(user.coreUserId);
    if (!coreUser) return res.status(400).json({ error: 'This user has no linked core identity' });

    const canSetRole = ['super_admin', 'admin'].includes(req.user.role);
    const { name, phone, email, isActive, role, password, maxUsers, entityId } = req.body;
    if (phone && !PHONE_REGEX.test(phone)) {
      return res.status(400).json({ error: 'Mobile number must be exactly 12 digits (country code + number)' });
    }

    await coreUser.update({
      ...(name && { name }),
      ...(phone && { phone }),
      ...(email !== undefined && { email: email || null }),
      ...(password && { password }),
      ...(canSetRole && role && { role }),
    });
    if (isActive !== undefined) {
      await setPortalActive(user.coreUserId, PORTAL, isActive);
    }
    await user.update({
      ...(maxUsers !== undefined && { maxUsers }),
      ...(entityId !== undefined && { entityId }),
    });

    const identities = await batchLoadIdentities([user.coreUserId], PORTAL);
    res.json({ user: mergeForResponse(user, identities.get(user.coreUserId)) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.impersonate = async (req, res) => {
  try {
    const target = await SmsUser.findByPk(req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found' });

    const identities = await batchLoadIdentities([target.coreUserId], PORTAL);
    const identity = identities.get(target.coreUserId);
    if (!identity) return res.status(400).json({ error: 'This user has no linked core identity' });
    const targetRole = identity.coreUser.role;

    const actorRank = ROLE_RANK[req.user.role] || 0;
    const targetRank = ROLE_RANK[targetRole] || 0;

    if (targetRank >= actorRank) {
      return res.status(403).json({ error: 'Cannot impersonate a user with equal or higher privileges' });
    }
    if (!identity.fields.isActive) {
      return res.status(403).json({ error: 'Target account is deactivated' });
    }
    if (req.user.role !== 'super_admin') {
      const visibleCompanyIds = await getVisibleCompanyIds(SmsUser, req.user);
      if (!visibleCompanyIds.includes(target.companyId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    await SmsImpersonationLog.create({
      actorId: req.user.id,
      actorRole: req.user.role,
      targetUserId: target.id,
      companyId: target.companyId,
    });

    const token = jwt.sign(
      {
        id: target.id,
        role: targetRole,
        companyId: target.companyId,
        coreUserId: target.coreUserId,
        service: 'sms',
        impersonatedBy: req.user.id,
        impersonatorRole: req.user.role,
      },
      process.env.JWT_SECRET,
      { expiresIn: '2h' }
    );

    res.json({ token, user: mergeForResponse(target, identity) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.remove = async (req, res) => {
  try {
    const user = await SmsUser.findByPk(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (req.user.role !== 'super_admin') {
      const visibleCompanyIds = await getVisibleCompanyIds(SmsUser, req.user);
      if (!visibleCompanyIds.includes(user.companyId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    await setPortalActive(user.coreUserId, PORTAL, false);
    res.json({ message: 'User deactivated' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
