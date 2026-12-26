const { DataTypes } = require('sequelize');
const smsSequelize = require('../../config/smsDatabase');

// Portal-local profile row: identity (name/phone/email/password/role/hierarchy/
// isActive) lives only in the shared core_panel CoreUser + PortalAccess — see
// backend/services/coreIdentity.js. This table keeps just what's genuinely
// SMS-specific: tenantId (see below), DLT registration details, and quotas.
// Other tables (SmsCampaign.createdBy, etc.) still FK to this table's own `id`.
const SmsUser = smsSequelize.define('SmsUser', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  // The local SmsUser.id of this tenant's root (a reseller/admin/super_admin is their
  // own tenant, i.e. tenantId === id; everyone created under them copies the same
  // value). Replaces the old separate SmsCompany table — see utils/scopeHelper.js.
  tenantId: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  maxUsers: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
  },
  companyName: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  address: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  websiteUrl: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  apiKey: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  entityId: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  // Links this portal profile to its record in the shared core_panel database,
  // which owns identity, password and wallet. See backend/models/core.
  coreUserId: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
}, {
  timestamps: true,
  tableName: 'sms_users',
  indexes: [
    { fields: ['coreUserId'] },
  ],
});

module.exports = SmsUser;
