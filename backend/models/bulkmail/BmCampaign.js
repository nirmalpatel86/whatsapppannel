const { DataTypes } = require('sequelize');
const bulkmailSequelize = require('../../config/bulkmailDatabase');

const BmCampaign = bulkmailSequelize.define('BmCampaign', {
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
  contactGroupId: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  // Extra contact groups beyond contactGroupId (Group Send can target more than one) and
  // ad-hoc recipient emails not tied to any group (Quick Send). Both are unioned with
  // contactGroupId's members at send time — see runEmailCampaign.
  //
  // MariaDB has no native JSON column type (it's a LONGTEXT alias), so mysql2 never
  // auto-parses these back into arrays on a fresh SELECT the way it would on real MySQL —
  // only a same-request, no-reload read keeps the original JS array. The get() below
  // parses defensively so every reader (controllers, API responses) sees a real array.
  extraGroupIds: {
    type: DataTypes.JSON,
    allowNull: true,
    get() {
      const raw = this.getDataValue('extraGroupIds');
      if (Array.isArray(raw) || raw == null) return raw;
      try { return JSON.parse(raw); } catch { return null; }
    },
  },
  extraEmails: {
    type: DataTypes.JSON,
    allowNull: true,
    get() {
      const raw = this.getDataValue('extraEmails');
      if (Array.isArray(raw) || raw == null) return raw;
      try { return JSON.parse(raw); } catch { return null; }
    },
  },
  senderId: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  templateId: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  subject: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  body: {
    type: DataTypes.TEXT('long'),
    allowNull: true,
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
  openCount: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
  },
  clickCount: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
  },
  bounceCount: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
  },
  unsubscribeCount: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
  },
  status: {
    type: DataTypes.ENUM('draft', 'scheduled', 'running', 'paused', 'completed', 'failed'),
    defaultValue: 'draft',
  },
  campaignType: {
    type: DataTypes.ENUM('regular', 'api', 'quick', 'group', 'roundrobin'),
    defaultValue: 'regular',
  },
  senderGroupId: {
    type: DataTypes.INTEGER,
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
}, {
  timestamps: true,
  tableName: 'bm_campaigns',
});

module.exports = BmCampaign;
