const { DataTypes } = require('sequelize');
const coreSequelize = require('../../config/coreDatabase');

const Wallet = coreSequelize.define('Wallet', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  userId: {
    type: DataTypes.INTEGER,
    allowNull: false,
    unique: true,
  },
  balance: {
    type: DataTypes.DECIMAL(12, 4),
    defaultValue: 0,
    get() {
      return parseFloat(this.getDataValue('balance')) || 0;
    },
  },
  currency: {
    type: DataTypes.STRING(3),
    defaultValue: 'INR',
  },
  totalRecharged: {
    type: DataTypes.DECIMAL(12, 4),
    defaultValue: 0,
    get() {
      return parseFloat(this.getDataValue('totalRecharged')) || 0;
    },
  },
  totalSpent: {
    type: DataTypes.DECIMAL(12, 4),
    defaultValue: 0,
    get() {
      return parseFloat(this.getDataValue('totalSpent')) || 0;
    },
  },
}, {
  timestamps: true,
  tableName: 'wallets',
});

module.exports = Wallet;
