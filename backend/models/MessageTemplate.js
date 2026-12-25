const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const MessageTemplate = sequelize.define('MessageTemplate', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  companyId: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  // Which WhatsApp account this template belongs to — required once it's submitted to Meta,
  // since templates live under a specific WABA (metaWabaId), not the whole company.
  whatsappAccountId: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  language: {
    type: DataTypes.STRING,
    defaultValue: 'en',
  },
  category: {
    type: DataTypes.ENUM('marketing', 'utility', 'authentication'),
    defaultValue: 'marketing',
  },
  body: {
    type: DataTypes.TEXT,
    allowNull: false,
  },
  header: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  footer: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  // MariaDB implements JSON as plain LONGTEXT, so mysql2 never auto-parses it on a
  // fresh SELECT the way real MySQL's native JSON type would.
  buttons: {
    type: DataTypes.JSON,
    allowNull: true,
    get() {
      const raw = this.getDataValue('buttons');
      if (typeof raw !== 'string') return raw;
      try { return JSON.parse(raw); } catch { return null; }
    },
  },
  status: {
    type: DataTypes.ENUM('draft', 'pending', 'approved', 'rejected'),
    defaultValue: 'draft',
  },
  // Meta template ID when synced
  metaTemplateId: {
    type: DataTypes.STRING,
    allowNull: true,
  },
}, {
  timestamps: true,
  tableName: 'messagetemplates',
});

module.exports = MessageTemplate;
