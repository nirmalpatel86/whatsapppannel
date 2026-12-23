// Factory for the near-identical register/login/me/updateProfile logic of each
// portal's auth controller (whatsapp/sms/bulkmail), now backed by the shared
// core_panel identity (CoreUser owns the password + role; the local Users table
// stays a "portal profile" row linked by coreUserId — see backend/models/core).
const jwt = require('jsonwebtoken');
const { CoreUser } = require('../models/core');
const { findOrCreateCoreUserForPortal, hasPortalAccess, getUserPortals, provisionLocalProfile } = require('./coreUserProvisioning');

/**
 * @param {object} opts
 * @param {'whatsapp'|'sms'|'bulkmail'} opts.portal
 * @param {import('sequelize').Model} opts.LocalUserModel - e.g. User, SmsUser, BmUser
 * @param {import('sequelize').Model} opts.LocalCompanyModel - e.g. Company, SmsCompany, BmCompany
 * @param {object} opts.walletService - this portal's wallet service (getOrCreateWallet by local id)
 */
function createPortalAuthController({ portal, LocalUserModel, LocalCompanyModel, walletService }) {
  const generateToken = (localUser, coreUserId) => jwt.sign(
    { id: localUser.id, role: localUser.role, companyId: localUser.companyId, coreUserId, service: portal },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN }
  );

  const buildUserPayload = async (localUser, coreUser) => {
    const [portals, wallet] = await Promise.all([
      getUserPortals(coreUser.id),
      walletService.getOrCreateWallet(localUser.id),
    ]);
    return { ...localUser.toJSON(), portals, balance: wallet.balance };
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

      const existingLocal = await LocalUserModel.findOne({ where: { phone: cleanPhone } });
      if (existingLocal) {
        return res.status(400).json({ error: 'Phone number already registered' });
      }

      const { coreUser } = await findOrCreateCoreUserForPortal({
        name, phone: cleanPhone, password, role: 'reseller', portal,
      });

      const localUser = await LocalUserModel.create({
        name: coreUser.name,
        phone: cleanPhone,
        password,
        role: coreUser.role,
        coreUserId: coreUser.id,
      });
      const company = await LocalCompanyModel.create({
        name: companyName || `${name}'s Company`,
        ownerId: localUser.id,
      });
      await localUser.update({ companyId: company.id });

      const token = generateToken(localUser, coreUser.id);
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

      const allowed = await hasPortalAccess(coreUser.id, portal);
      if (!allowed) {
        return res.status(403).json({ error: `You don't have access to this portal yet. Ask an admin to grant it.` });
      }

      const localUser = await provisionLocalProfile(coreUser, LocalUserModel, LocalCompanyModel);
      if (!localUser.isActive) {
        return res.status(403).json({ error: 'Account is deactivated' });
      }

      const token = generateToken(localUser, coreUser.id);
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
      if (name) { user.name = name; coreUser.name = name; }
      if (email !== undefined) { user.email = email || null; coreUser.email = email || null; }
      if (dateOfBirth !== undefined) { user.dateOfBirth = dateOfBirth || null; coreUser.dateOfBirth = dateOfBirth || null; }
      if (personalAddress !== undefined) { user.personalAddress = personalAddress || null; coreUser.personalAddress = personalAddress || null; }

      await coreUser.save();
      await user.save();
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
