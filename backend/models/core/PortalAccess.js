const { DataTypes } = require('sequelize');
const coreSequelize = require('../../config/coreDatabase');

const PortalAccess = coreSequelize.define('PortalAccess', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  userId: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  portal: {
    type: DataTypes.ENUM('whatsapp', 'sms', 'bulkmail'),
    allowNull: false,
  },
  isActive: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
  },
  grantedBy: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  grantedAt: {
    type: DataTypes.DATE,
    allowNull: true,
  },
}, {
  timestamps: true,
  tableName: 'portalaccesses',
  indexes: [
    { unique: true, fields: ['userId', 'portal'] },
  ],
});

module.exports = PortalAccess;
