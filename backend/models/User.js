const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// Portal-local profile row: identity (name/phone/email/password/role/hierarchy/
// isActive) lives only in the shared core_panel CoreUser + PortalAccess — see
// backend/services/coreIdentity.js. This table keeps just what's genuinely
// WhatsApp-specific: which company this person belongs to here, and their
// WhatsApp account quotas/provider access. Other tables (Company.ownerId,
// Campaign.createdBy, etc.) still FK to this table's own `id`.
const User = sequelize.define('User', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  companyId: {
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
