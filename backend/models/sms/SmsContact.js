const { DataTypes } = require('sequelize');
const smsSequelize = require('../../config/smsDatabase');

const SmsContact = smsSequelize.define('SmsContact', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  companyId: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  phone: {
    type: DataTypes.STRING(20),
    allowNull: false,
  },
  name: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  email: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  state: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  city: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  address: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  // MariaDB implements JSON as plain LONGTEXT, so mysql2 never auto-parses it on a
  // fresh SELECT the way real MySQL's native JSON type would.
  tags: {
    type: DataTypes.JSON,
    defaultValue: [],
    get() {
      const raw = this.getDataValue('tags');
      if (Array.isArray(raw) || raw == null) return raw;
      try { return JSON.parse(raw); } catch { return []; }
    },
  },
  isBlocked: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
  },
  isDnd: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
  },
}, {
  timestamps: true,
  tableName: 'sms_contacts',
  indexes: [
    { unique: true, fields: ['companyId', 'phone'] },
  ],
});

module.exports = SmsContact;
