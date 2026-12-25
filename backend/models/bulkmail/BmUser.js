const { DataTypes } = require('sequelize');
const bulkmailSequelize = require('../../config/bulkmailDatabase');

// Portal-local profile row: identity (name/phone/email/password/role/hierarchy/
// isActive) lives only in the shared core_panel CoreUser + PortalAccess — see
// backend/services/coreIdentity.js. This table keeps just what's genuinely
// BulkMail-specific: which company this person belongs to here, branding/
// billing details, and quotas. Other tables (BmCompany.ownerId,
// BmCampaign.createdBy, etc.) still FK to this table's own `id`.
const BmUser = bulkmailSequelize.define('BmUser', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  companyId: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  maxUsers: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
  },
  businessName: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  businessEmail: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  brand: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  logo: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  billingAddress: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  perHrLimit: {
    type: DataTypes.INTEGER,
    defaultValue: 100,
  },
  // Links this portal profile to its record in the shared core_panel database,
  // which owns identity, password and wallet. See backend/models/core.
  coreUserId: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
}, {
  timestamps: true,
  tableName: 'bm_users',
  indexes: [
    { fields: ['coreUserId'] },
  ],
});

module.exports = BmUser;
