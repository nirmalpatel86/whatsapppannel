const smsSequelize = require('../../config/smsDatabase');
const SmsUser = require('./SmsUser');
const SmsRoute = require('./SmsRoute');
const SmsSenderId = require('./SmsSenderId');
const SmsTemplate = require('./SmsTemplate');
const SmsCampaign = require('./SmsCampaign');
const SmsCampaignMessage = require('./SmsCampaignMessage');
const SmsContact = require('./SmsContact');
const SmsContactGroup = require('./SmsContactGroup');
const SmsContactGroupMember = require('./SmsContactGroupMember');
const SmsApiKey = require('./SmsApiKey');
const SmsBlocklist = require('./SmsBlocklist');
const SmsImpersonationLog = require('./SmsImpersonationLog');

// SenderIds
SmsSenderId.belongsTo(SmsRoute, { foreignKey: 'routeId' });

// Templates
SmsTemplate.belongsTo(SmsUser, { as: 'creator', foreignKey: 'createdBy' });
SmsTemplate.belongsTo(SmsSenderId, { foreignKey: 'senderIdId' });
SmsTemplate.belongsTo(SmsRoute, { foreignKey: 'routeId' });

// Campaign associations
SmsCampaign.belongsTo(SmsUser, { as: 'creator', foreignKey: 'createdBy' });
SmsCampaign.belongsTo(SmsTemplate, { foreignKey: 'templateId' });
SmsCampaign.belongsTo(SmsSenderId, { foreignKey: 'senderIdId' });
SmsCampaign.belongsTo(SmsRoute, { foreignKey: 'routeId' });
SmsCampaign.hasMany(SmsCampaignMessage, { foreignKey: 'campaignId' });
SmsCampaignMessage.belongsTo(SmsCampaign, { foreignKey: 'campaignId' });

// Contact Groups
SmsContactGroup.belongsTo(SmsUser, { as: 'creator', foreignKey: 'createdBy' });
SmsContactGroup.belongsToMany(SmsContact, { through: SmsContactGroupMember, foreignKey: 'groupId', otherKey: 'contactId' });
SmsContact.belongsToMany(SmsContactGroup, { through: SmsContactGroupMember, foreignKey: 'contactId', otherKey: 'groupId' });
SmsContactGroup.hasMany(SmsContactGroupMember, { foreignKey: 'groupId' });
SmsContactGroupMember.belongsTo(SmsContactGroup, { foreignKey: 'groupId' });
SmsContactGroupMember.belongsTo(SmsContact, { foreignKey: 'contactId' });

// API Keys
SmsApiKey.belongsTo(SmsUser, { foreignKey: 'userId' });
SmsApiKey.belongsTo(SmsSenderId, { foreignKey: 'senderIdId' });
SmsApiKey.belongsTo(SmsRoute, { foreignKey: 'routeId' });

// Impersonation Logs
SmsImpersonationLog.belongsTo(SmsUser, { as: 'actor', foreignKey: 'actorId' });
SmsImpersonationLog.belongsTo(SmsUser, { as: 'target', foreignKey: 'targetUserId' });

module.exports = {
  smsSequelize,
  SmsUser,
  SmsRoute,
  SmsSenderId,
  SmsTemplate,
  SmsCampaign,
  SmsCampaignMessage,
  SmsContact,
  SmsContactGroup,
  SmsContactGroupMember,
  SmsApiKey,
  SmsBlocklist,
  SmsImpersonationLog,
};
