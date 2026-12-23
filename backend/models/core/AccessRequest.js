const { DataTypes } = require('sequelize');
const coreSequelize = require('../../config/coreDatabase');

// A user asking an admin to grant them access to a portal they don't have yet —
// shown to super_admin/admin as a notification (see coreAdminController).
const AccessRequest = coreSequelize.define('AccessRequest', {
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
  status: {
    type: DataTypes.ENUM('pending', 'approved', 'rejected'),
    defaultValue: 'pending',
  },
  note: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  resolvedBy: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  resolvedAt: {
    type: DataTypes.DATE,
    allowNull: true,
  },
}, {
  timestamps: true,
  tableName: 'access_requests',
});

module.exports = AccessRequest;
