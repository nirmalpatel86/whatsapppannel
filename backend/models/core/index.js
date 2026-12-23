const coreSequelize = require('../../config/coreDatabase');
const CoreUser = require('./CoreUser');
const PortalAccess = require('./PortalAccess');
const Wallet = require('./Wallet');
const Transaction = require('./Transaction');
const DeductionRate = require('./DeductionRate');
const AccessRequest = require('./AccessRequest');

// User hierarchy (reseller -> users), global across all portals
CoreUser.belongsTo(CoreUser, { as: 'parent', foreignKey: 'parentId' });
CoreUser.hasMany(CoreUser, { as: 'children', foreignKey: 'parentId' });

// Portal access
CoreUser.hasMany(PortalAccess, { foreignKey: 'userId' });
PortalAccess.belongsTo(CoreUser, { foreignKey: 'userId' });
PortalAccess.belongsTo(CoreUser, { as: 'grantor', foreignKey: 'grantedBy' });

// Wallet (one per user, shared across portals)
Wallet.belongsTo(CoreUser, { foreignKey: 'userId' });
CoreUser.hasOne(Wallet, { foreignKey: 'userId' });

// Transactions (one ledger, tagged per portal)
Transaction.belongsTo(Wallet, { foreignKey: 'walletId' });
Transaction.belongsTo(CoreUser, { foreignKey: 'userId' });
Transaction.belongsTo(CoreUser, { as: 'performer', foreignKey: 'performedBy' });
Wallet.hasMany(Transaction, { foreignKey: 'walletId' });

// Deduction rates (per user, per portal override)
CoreUser.hasMany(DeductionRate, { foreignKey: 'userId' });
DeductionRate.belongsTo(CoreUser, { foreignKey: 'userId' });
DeductionRate.belongsTo(CoreUser, { as: 'editor', foreignKey: 'updatedBy' });

// Access requests — a user asking for a portal they don't have yet
CoreUser.hasMany(AccessRequest, { foreignKey: 'userId' });
AccessRequest.belongsTo(CoreUser, { foreignKey: 'userId' });
AccessRequest.belongsTo(CoreUser, { as: 'resolver', foreignKey: 'resolvedBy' });

module.exports = {
  coreSequelize,
  CoreUser,
  PortalAccess,
  Wallet,
  Transaction,
  DeductionRate,
  AccessRequest,
};
