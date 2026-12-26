const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// Portal-local profile row: identity (name/phone/email/password/role/hierarchy/
// isActive) lives only in the shared core_panel CoreUser + PortalAccess — see
// backend/services/coreIdentity.js. This table keeps just what's genuinely
// WhatsApp-specific: tenantId (see below) and WhatsApp account quotas/provider
// access. Other tables (Campaign.createdBy, etc.) still FK to this table's own `id`.
const User = sequelize.define('User', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  // The local User.id of this tenant's root (a reseller/admin/super_admin is their
  // own tenant, i.e. tenantId === id; everyone created under them copies the same
  // value). Replaces the old separate Company table — see utils/scopeHelper.js.
  tenantId: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  maxWhatsappAccounts: {
    type: DataTypes.INTEGER,
    defaultValue: 1,
  },
  // Which WhatsApp connection type(s) this user/reseller is allowed to use when
  // creating an account: Baileys (QR scan), official Meta Cloud API, or both.
  // Set by admin/super_admin only (see userController.updateUser).
  whatsappProviderAccess: {
    type: DataTypes.ENUM('baileys', 'official', 'both'),
    defaultValue: 'baileys',
  },
  maxUsers: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
  },
  // Links this portal profile to its record in the shared core_panel database,
  // which owns identity, password and wallet. See backend/models/core.
  coreUserId: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
}, {
  timestamps: true,
  tableName: 'users',
  indexes: [
    { fields: ['coreUserId'] },
  ],
});

module.exports = User;
