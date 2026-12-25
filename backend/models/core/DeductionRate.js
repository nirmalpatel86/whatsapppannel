const { DataTypes } = require('sequelize');
const coreSequelize = require('../../config/coreDatabase');

const DeductionRate = coreSequelize.define('DeductionRate', {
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
  rate: {
    type: DataTypes.DECIMAL(12, 4),
    allowNull: false,
    get() {
      return parseFloat(this.getDataValue('rate')) || 0;
    },
  },
  updatedBy: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
}, {
  timestamps: true,
  tableName: 'deductionrates',
  indexes: [
    { unique: true, fields: ['userId', 'portal'] },
  ],
});

module.exports = DeductionRate;
