const { DataTypes } = require('sequelize');
const bulkmailSequelize = require('../../config/bulkmailDatabase');

// Grants a user access to use one SMTP server for one send category, mirroring the legacy
// panel's "Conn Root" feature: an admin/super_admin builds a pool of SMTP servers per user,
// separately for API sends, Quick Send and Campaign sends (see services/bmSmtpResolver.js).
const BmSmtpAssignment = bulkmailSequelize.define('BmSmtpAssignment', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  userId: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  smtpId: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  category: {
    type: DataTypes.ENUM('api', 'quick', 'campaign'),
    allowNull: false,
  },
  assignedBy: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
}, {
  timestamps: true,
  tableName: 'bm_smtp_assignments',
  indexes: [
    { unique: true, fields: ['userId', 'smtpId', 'category'] },
  ],
});

module.exports = BmSmtpAssignment;
