// Factory for the near-identical register/login/me/updateProfile logic of each
// portal's auth controller (whatsapp/sms/bulkmail), backed by the shared
// core_panel identity (CoreUser owns name/phone/email/password/role/hierarchy/
// wallet; the local Users table is just a portal profile row linked by
// coreUserId — see backend/models/core and backend/services/coreIdentity).
const jwt = require('jsonwebtoken');
const { CoreUser, PortalAccess } = require('../models/core');
const { findOrCreateCoreUserForPortal, hasPortalAccess, getUserPortals, provisionLocalProfile } = require('./coreUserProvisioning');
const { identityFields, mergeForResponse } = require('./coreIdentity');

/**
 * @param {object} opts
 * @param {'whatsapp'|'sms'|'bulkmail'} opts.portal
 * @param {import('sequelize').Model} opts.LocalUserModel - e.g. User, SmsUser, BmUser
 * @param {import('sequelize').Model} [opts.LocalCompanyModel] - e.g. SmsCompany, BmCompany; omit for a portal
 *   already migrated to tenantId (see "Remove the Company concept everywhere" plan)
 * @param {object} opts.walletService - this portal's wallet service (getOrCreateWallet by local id)
 */
function createPortalAuthController({ portal, LocalUserModel, LocalCompanyModel, walletService }) {
  const generateToken = (localUser, coreUser) => jwt.sign(
    { id: localUser.id, role: coreUser.role, tenantId: localUser.tenantId, companyId: localUser.companyId, coreUserId: coreUser.id, service: portal },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN }
  );

  const buildUserPayload = async (localUser, coreUser) => {
    const [portals, wallet, portalAccess] = await Promise.all([
      getUserPortals(coreUser.id),
      walletService.getOrCreateWallet(localUser.id),
      PortalAccess.findOne({ where: { userId: coreUser.id, portal } }),
    ]);
    return {
      ...mergeForResponse(localUser, { coreUser, portalAccess, fields: identityFields(coreUser, portalAccess) }),
      portals,
      balance: wallet.balance,
    };
  };

  const register = async (req, res) => {
    try {
      const { name, phone, password, companyName } = req.body;

      if (!phone || !password || !name) {
        return res.status(400).json({ error: 'Name, phone and password are required' });
      }

      const cleanPhone = phone.replace(/\D/g, '');
      if (cleanPhone.length < 10 || cleanPhone.length > 15) {
        return res.status(400).json({ error: 'Invalid phone number' });
      }

      const existingCoreUser = await CoreUser.findOne({ where: { phone: cleanPhone } });
      if (existingCoreUser && await hasPortalAccess(existingCoreUser.id, portal)) {
        return res.status(400).json({ error: 'Phone number already registered' });
      }

      const { coreUser } = await findOrCreateCoreUserForPortal({
        name, phone: cleanPhone, password, role: 'reseller', portal,
      });

      const localUser = await LocalUserModel.create({ coreUserId: coreUser.id });
      if (LocalCompanyModel) {
        const company = await LocalCompanyModel.create({
          name: companyName || `${name}'s Company`,
          ownerId: localUser.id,
        });
        await localUser.update({ companyId: company.id });
      } else {
        await localUser.update({ tenantId: localUser.id });
      }

      const token = generateToken(localUser, coreUser);
      res.status(201).json({ token, user: await buildUserPayload(localUser, coreUser) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  };

  const login = async (req, res) => {
    try {
      const { phone, password } = req.body;
      const cleanPhone = (phone || '').replace(/\D/g, '');

      const coreUser = await CoreUser.findOne({ where: { phone: cleanPhone } });
      if (!coreUser) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }
      const valid = await coreUser.validatePassword(password);
      if (!valid) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }
      if (!coreUser.isActive) {
        return res.status(403).json({ error: 'Account is deactivated' });
      }

      const access = await PortalAccess.findOne({ where: { userId: coreUser.id, portal } });
      if (!access || !access.isActive) {
        return res.status(403).json({ error: access ? 'Account is deactivated' : `You don't have access to this portal yet. Ask an admin to grant it.` });
      }

      const localUser = await provisionLocalProfile(coreUser, LocalUserModel, LocalCompanyModel);

      const token = generateToken(localUser, coreUser);
      res.json({ token, user: await buildUserPayload(localUser, coreUser) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  };

  const me = async (req, res) => {
    try {
      const coreUser = await CoreUser.findByPk(req.user.coreUserId);
      res.json({ user: await buildUserPayload(req.user, coreUser) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  };

  const updateProfile = async (req, res) => {
    try {
      const { name, email, password, currentPassword, dateOfBirth, personalAddress } = req.body;
      const user = req.user;
      const coreUser = await CoreUser.findByPk(user.coreUserId);

      if (password) {
        if (!currentPassword) {
          return res.status(400).json({ error: 'Current password is required to set a new password' });
        }
        const valid = await coreUser.validatePassword(currentPassword);
        if (!valid) {
          return res.status(401).json({ error: 'Current password is incorrect' });
        }
        coreUser.password = password;
      }
      if (name) coreUser.name = name;
      if (email !== undefined) coreUser.email = email || null;
      if (dateOfBirth !== undefined) coreUser.dateOfBirth = dateOfBirth || null;
      if (personalAddress !== undefined) coreUser.personalAddress = personalAddress || null;

      await coreUser.save();
      res.json({ user: await buildUserPayload(user, coreUser) });
    } catch (err) {
      if (err.name === 'SequelizeUniqueConstraintError') {
        return res.status(400).json({ error: 'Email already in use' });
      }
      res.status(500).json({ error: err.message });
    }
  };

  return { register, login, me, updateProfile, generateToken, buildUserPayload };
}

module.exports = { createPortalAuthController };
