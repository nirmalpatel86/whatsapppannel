// Auth middleware for cross-portal admin endpoints (/api/core-admin, /api/core): accepts
// a token from ANY portal (it just needs a valid coreUserId claim) and authorizes by the
// shared CoreUser role, instead of a single portal's local user/role.
const jwt = require('jsonwebtoken');
const { CoreUser } = require('../models/core');

const coreAuthenticate = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'No token provided' });
  }
  try {
    const decoded = jwt.verify(authHeader.split(' ')[1], process.env.JWT_SECRET);
    if (!decoded.coreUserId) {
      return res.status(401).json({ error: 'Invalid token' });
    }
    const coreUser = await CoreUser.findByPk(decoded.coreUserId);
    if (!coreUser || !coreUser.isActive) {
      return res.status(401).json({ error: 'Invalid or inactive user' });
    }
    req.coreUser = coreUser;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid token' });
  }
};

const coreAuthorize = (...roles) => (req, res, next) => {
  if (!roles.includes(req.coreUser.role)) {
    return res.status(403).json({ error: 'Insufficient permissions' });
  }
  next();
};

module.exports = { coreAuthenticate, coreAuthorize };
