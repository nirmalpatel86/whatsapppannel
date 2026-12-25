const { DataTypes } = require('sequelize');
const coreSequelize = require('../../config/coreDatabase');

const Transaction = coreSequelize.define('Transaction', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  walletId: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  userId: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  portal: {
    type: DataTypes.ENUM('whatsapp', 'sms', 'bulkmail'),
    allowNull: true,
  },
  type: {
    type: DataTypes.ENUM('recharge', 'deduction', 'refund'),
    allowNull: false,
  },
  amount: {
    type: DataTypes.DECIMAL(12, 4),
    allowNull: false,
    get() {
      return parseFloat(this.getDataValue('amount')) || 0;
    },
  },
  balanceAfter: {
    type: DataTypes.DECIMAL(12, 4),
    allowNull: false,
    get() {
      return parseFloat(this.getDataValue('balanceAfter')) || 0;
    },
  },
  description: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  // Loose reference to the portal-local message/campaign row (no cross-db FK).
  messageId: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  campaignId: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  messageCategory: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  recipientPhone: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  performedBy: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  reference: {
    type: DataTypes.STRING,
    allowNull: true,
  },
}, {
  timestamps: true,
  tableName: 'transactions',
  indexes: [
    { fields: ['walletId'] },
    { fields: ['userId'] },
    { fields: ['portal'] },
    { fields: ['type'] },
    { fields: ['createdAt'] },
  ],
});

module.exports = Transaction;
