// Core-identity auth: a single login that doesn't ask which portal up front (picks
// whichever one the person already has access to), and moving a logged-in person from one
// portal to another without re-entering a password — both just check PortalAccess and
// (re)provision that portal's local profile row via provisionLocalProfile.
const jwt = require('jsonwebtoken');
const { CoreUser } = require('../models/core');
const { hasPortalAccess, getUserPortals, provisionLocalProfile } = require('../services/coreUserProvisioning');

// Order in which we auto-pick a portal to land a user on right after login, when they
// have access to more than one. They can switch to any other accessible portal from the
// dashboard's panel switcher afterwards.
const PORTAL_PRIORITY = ['whatsapp', 'sms', 'bulkmail'];

const PORTALS = {
  whatsapp: () => ({
    LocalUserModel: require('../models').User,
    LocalCompanyModel: require('../models').Company,
    walletService: require('../services/walletService'),
    authController: require('./authController'),
  }),
  sms: () => ({
    LocalUserModel: require('../models/sms').SmsUser,
    LocalCompanyModel: require('../models/sms').SmsCompany,
    walletService: require('../services/smsWalletService'),
    authController: require('./sms/smsAuthController'),
  }),
  bulkmail: () => ({
    LocalUserModel: require('../models/bulkmail').BmUser,
    LocalCompanyModel: require('../models/bulkmail').BmCompany,
    walletService: require('../services/bmWalletService'),
    authController: require('./bulkmail/bmAuthController'),
  }),
};

// Single login form for all three portals: validates against the shared CoreUser, then
// auto-lands the person on whichever portal they already have access to (PORTAL_PRIORITY
// breaks ties when they have more than one). If they have none yet, issues a core-only
// token (no portal, no local profile) just strong enough to let them file an access
// request — see accessRequestController.
exports.login = async (req, res) => {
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

    const portals = await getUserPortals(coreUser.id);
    if (!portals.length) {
      const coreToken = jwt.sign({ coreUserId: coreUser.id }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN });
      return res.json({
        noAccess: true,
        coreToken,
        user: { id: coreUser.id, name: coreUser.name, phone: coreUser.phone, email: coreUser.email, role: coreUser.role },
      });
    }

    const portal = PORTAL_PRIORITY.find((p) => portals.includes(p)) || portals[0];
    const { LocalUserModel, LocalCompanyModel, authController } = PORTALS[portal]();

    // portals is already filtered to PortalAccess.isActive === true (see getUserPortals),
    // so the chosen portal is confirmed active — no separate local isActive check needed.
    const localUser = await provisionLocalProfile(coreUser, LocalUserModel, LocalCompanyModel);

    const token = authController.generateToken(localUser, coreUser);
    const user = await authController.buildUserPayload(localUser, coreUser);
    res.json({ token, user, service: portal });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.switchPortal = async (req, res) => {
  try {
    const { portal } = req.body;
    if (!PORTALS[portal]) {
      return res.status(400).json({ error: 'Unknown portal' });
    }

    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'No token provided' });
    }
    const decoded = jwt.verify(authHeader.split(' ')[1], process.env.JWT_SECRET);

    const coreUser = await CoreUser.findByPk(decoded.coreUserId);
    if (!coreUser || !coreUser.isActive) {
      return res.status(401).json({ error: 'Invalid or inactive account' });
    }

    const allowed = await hasPortalAccess(coreUser.id, portal);
    if (!allowed) {
      return res.status(403).json({ error: `You don't have access to this portal yet. Ask an admin to grant it.` });
    }

    const { LocalUserModel, LocalCompanyModel, authController } = PORTALS[portal]();

    // hasPortalAccess above already confirmed PortalAccess.isActive for this portal.
    const localUser = await provisionLocalProfile(coreUser, LocalUserModel, LocalCompanyModel);

    const token = authController.generateToken(localUser, coreUser);
    const user = await authController.buildUserPayload(localUser, coreUser);
    res.json({ token, user });
  } catch (err) {
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Invalid token' });
    }
    res.status(500).json({ error: err.message });
  }
};
