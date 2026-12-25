const { DataTypes } = require('sequelize');
const smsSequelize = require('../../config/smsDatabase');

const SmsCampaign = smsSequelize.define('SmsCampaign', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  companyId: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  createdBy: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  templateId: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  senderIdId: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  routeId: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  message: {
    type: DataTypes.TEXT('medium'),
    allowNull: true,
  },
  // MariaDB implements JSON as plain LONGTEXT, so mysql2 never auto-parses it on a
  // fresh SELECT the way real MySQL's native JSON type would — only a same-request,
  // no-reload read keeps the original JS array. The get() parses defensively so every
  // reader (runSmsCampaign, controllers, API responses) sees a real array.
  recipients: {
    type: DataTypes.JSON,
    allowNull: false,
    defaultValue: [],
    get() {
      const raw = this.getDataValue('recipients');
      if (Array.isArray(raw) || raw == null) return raw;
      try { return JSON.parse(raw); } catch { return []; }
    },
  },
  totalRecipients: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
  },
  sentCount: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
  },
  deliveredCount: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
  },
  failedCount: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
  },
  status: {
    type: DataTypes.ENUM('draft', 'scheduled', 'running', 'paused', 'completed', 'failed'),
    defaultValue: 'draft',
  },
  messageType: {
    type: DataTypes.ENUM('text', 'unicode', 'flash'),
    defaultValue: 'text',
  },
  dltContentId: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  entityId: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  scheduledAt: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  startedAt: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  completedAt: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  delayBetweenMessages: {
    type: DataTypes.INTEGER,
    defaultValue: 100,
  },
  isPersonalized: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
  },
  // One entry per recipient, in the same order as `recipients`: { phone, variables: { name: 'Nirmal', ... } }.
  // Only populated when isPersonalized is true; used by runSmsCampaign to render each
  // recipient's own copy of `message` by substituting its {#var#} placeholders.
  personalizedData: {
    type: DataTypes.JSON,
    allowNull: true,
    get() {
      const raw = this.getDataValue('personalizedData');
      if (Array.isArray(raw) || raw == null) return raw;
      try { return JSON.parse(raw); } catch { return null; }
    },
  },
}, {
  timestamps: true,
  tableName: 'sms_campaigns',
});

module.exports = SmsCampaign;
