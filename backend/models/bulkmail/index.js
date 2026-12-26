const bulkmailSequelize = require('../../config/bulkmailDatabase');
const BmUser = require('./BmUser');
const BmSmtp = require('./BmSmtp');
const BmSmtpAssignment = require('./BmSmtpAssignment');
const BmSender = require('./BmSender');
const BmSenderGroup = require('./BmSenderGroup');
const BmTemplate = require('./BmTemplate');
const BmCampaign = require('./BmCampaign');
const BmCampaignEmail = require('./BmCampaignEmail');
const BmContactGroup = require('./BmContactGroup');
const BmContact = require('./BmContact');
const BmPlan = require('./BmPlan');
const BmApiKey = require('./BmApiKey');
const BmImage = require('./BmImage');
const BmSpamWord = require('./BmSpamWord');
const BmImpersonationLog = require('./BmImpersonationLog');

// SMTP pool assignments (per user, per send category)
BmUser.hasMany(BmSmtpAssignment, { foreignKey: 'userId', as: 'smtpAssignments' });
BmSmtpAssignment.belongsTo(BmUser, { foreignKey: 'userId' });
BmSmtp.hasMany(BmSmtpAssignment, { foreignKey: 'smtpId' });
BmSmtpAssignment.belongsTo(BmSmtp, { foreignKey: 'smtpId' });

// Senders
BmSender.belongsTo(BmSmtp, { foreignKey: 'smtpId' });
BmSender.belongsTo(BmSenderGroup, { foreignKey: 'senderGroupId' });

// SenderGroups
BmSenderGroup.hasMany(BmSender, { foreignKey: 'senderGroupId' });

// Templates
BmTemplate.belongsTo(BmUser, { as: 'creator', foreignKey: 'createdBy' });

// Campaign associations
BmCampaign.belongsTo(BmUser, { as: 'creator', foreignKey: 'createdBy' });
BmCampaign.belongsTo(BmContactGroup, { foreignKey: 'contactGroupId' });
BmCampaign.belongsTo(BmSender, { foreignKey: 'senderId' });
BmCampaign.belongsTo(BmTemplate, { foreignKey: 'templateId' });
BmCampaign.belongsTo(BmSenderGroup, { foreignKey: 'senderGroupId' });
BmCampaign.hasMany(BmCampaignEmail, { foreignKey: 'campaignId' });
BmCampaignEmail.belongsTo(BmCampaign, { foreignKey: 'campaignId' });
BmCampaignEmail.belongsTo(BmSender, { foreignKey: 'senderId' });

// Contact Groups
BmContactGroup.belongsTo(BmUser, { as: 'creator', foreignKey: 'createdBy' });
BmContactGroup.hasMany(BmContact, { foreignKey: 'groupId' });
BmContact.belongsTo(BmContactGroup, { foreignKey: 'groupId' });

// API Keys
BmApiKey.belongsTo(BmUser, { foreignKey: 'userId' });
BmApiKey.belongsTo(BmSender, { foreignKey: 'senderId' });

// Impersonation Logs
BmImpersonationLog.belongsTo(BmUser, { as: 'actor', foreignKey: 'actorId' });
BmImpersonationLog.belongsTo(BmUser, { as: 'target', foreignKey: 'targetUserId' });

module.exports = {
  bulkmailSequelize,
  BmUser,
  BmSmtp,
  BmSmtpAssignment,
  BmSender,
  BmSenderGroup,
  BmTemplate,
  BmCampaign,
  BmCampaignEmail,
  BmContactGroup,
  BmContact,
  BmPlan,
  BmApiKey,
  BmImage,
  BmSpamWord,
  BmImpersonationLog,
};
