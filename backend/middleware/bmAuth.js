const jwt = require('jsonwebtoken');
const { BmUser } = require('../models/bulkmail');
const { loadIdentity, mergeForAuth } = require('../services/coreIdentity');

const bmAuthenticate = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'No token provided' });
  }

  try {
    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.service !== 'bulkmail') {
      return res.status(401).json({ error: 'Invalid service token' });
    }
    const user = await BmUser.findByPk(decoded.id);
    if (!user) {
      return res.status(401).json({ error: 'Invalid or inactive user' });
    }
    const identity = await loadIdentity(user.coreUserId, 'bulkmail');
    if (!identity) {
      return res.status(401).json({ error: 'Invalid or inactive user' });
    }
    req.user = mergeForAuth(user, identity);
    if (!req.user.isActive) {
      return res.status(401).json({ error: 'Invalid or inactive user' });
    }
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid token' });
  }
};

const bmAuthorize = (...roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    next();
  };
};

const bmTenantAccess = async (req, res, next) => {
  if (req.user.role === 'super_admin') {
    return next();
  }
  if (!req.user.tenantId) {
    return res.status(403).json({ error: 'No tenant assigned' });
  }
  req.tenantId = req.user.tenantId;
  next();
};

module.exports = { bmAuthenticate, bmAuthorize, bmTenantAccess };
