const { DataTypes } = require('sequelize');
const smsSequelize = require('../../config/smsDatabase');

const SmsCampaignMessage = smsSequelize.define('SmsCampaignMessage', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  campaignId: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  phone: {
    type: DataTypes.STRING(20),
    allowNull: false,
  },
  status: {
    type: DataTypes.ENUM('pending', 'sent', 'delivered', 'failed', 'rejected', 'expired'),
    defaultValue: 'pending',
  },
  responseCode: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  smscId: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  // The carrier's own id for this message, parsed out of its send-API response (see
  // SmsRoute.dlrIdRegex). The DLR webhook looks messages up by this id to update status.
  providerMessageId: {
    type: DataTypes.STRING(191),
    allowNull: true,
  },
  // The fully rendered text actually sent, once a personalized campaign's {#var#}
  // placeholders are substituted per recipient. Null for non-personalized campaigns,
  // where the campaign's own `message` is identical for every row.
  personalizedMessage: {
    type: DataTypes.TEXT('medium'),
    allowNull: true,
  },
  sentAt: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  deliveredAt: {
    type: DataTypes.DATE,
    allowNull: true,
  },
}, {
  timestamps: true,
  tableName: 'sms_campaign_messages',
  indexes: [
    { fields: ['campaignId'] },
    { fields: ['phone'] },
    { fields: ['status'] },
    { fields: ['providerMessageId'] },
  ],
});

module.exports = SmsCampaignMessage;
