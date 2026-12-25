const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const WhatsappAccount = sequelize.define('WhatsappAccount', {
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
    allowNull: true,
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  phone: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  status: {
    type: DataTypes.ENUM('disconnected', 'connecting', 'connected', 'qr_pending'),
    defaultValue: 'disconnected',
  },
  sessionData: {
    type: DataTypes.TEXT('long'),
    allowNull: true,
  },
  // Meta Cloud API fields
  metaPhoneNumberId: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  metaWabaId: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  provider: {
    type: DataTypes.ENUM('baileys', 'meta_cloud'),
    defaultValue: 'baileys',
  },
  // Per-client isolated Meta app credentials (each client owns their own Meta app/Business
  // Manager and pastes these in themselves — see controllers/metaCloudController.js).
  // Never returned in toJSON below.
  metaAppId: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  metaAppSecret: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  metaAccessToken: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
}, {
  timestamps: true,
  tableName: 'whatsappaccounts',
});

WhatsappAccount.prototype.toJSON = function () {
  const values = { ...this.get() };
  delete values.sessionData;
  delete values.metaAppSecret;
  delete values.metaAccessToken;
  return values;
};

module.exports = WhatsappAccount;
