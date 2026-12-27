const sequelize = require('../config/database');
const User = require('./User');
const WhatsappAccount = require('./WhatsappAccount');
const Contact = require('./Contact');
const Chat = require('./Chat');
const Message = require('./Message');
const Campaign = require('./Campaign');
const MessageTemplate = require('./MessageTemplate');
const ContactGroup = require('./ContactGroup');
const ContactGroupMember = require('./ContactGroupMember');
const WhatsappApiKey = require('./WhatsappApiKey');
const ConnectionLog = require('./ConnectionLog');
const ImpersonationLog = require('./ImpersonationLog');

// WhatsappAccount associations
WhatsappAccount.belongsTo(User, { as: 'creator', foreignKey: 'createdBy' });
User.hasMany(WhatsappAccount, { foreignKey: 'createdBy' });

// Chat associations
Chat.belongsTo(Contact, { foreignKey: 'contactId' });
Chat.belongsTo(WhatsappAccount, { foreignKey: 'whatsappAccountId' });
Contact.hasMany(Chat, { foreignKey: 'contactId' });
WhatsappAccount.hasMany(Chat, { foreignKey: 'whatsappAccountId' });

// Message associations
Message.belongsTo(Chat, { foreignKey: 'chatId' });
Message.belongsTo(WhatsappAccount, { foreignKey: 'whatsappAccountId' });
Message.belongsTo(Contact, { foreignKey: 'contactId' });
Chat.hasMany(Message, { foreignKey: 'chatId' });

// Campaign associations
Campaign.belongsTo(WhatsappAccount, { foreignKey: 'whatsappAccountId' });
Campaign.belongsTo(User, { as: 'creator', foreignKey: 'createdBy' });

// MessageTemplate associations
MessageTemplate.belongsTo(WhatsappAccount, { foreignKey: 'whatsappAccountId' });
WhatsappAccount.hasMany(MessageTemplate, { foreignKey: 'whatsappAccountId' });

// ContactGroup associations
ContactGroup.belongsTo(User, { as: 'creator', foreignKey: 'createdBy' });

// ContactGroup <-> Contact (many-to-many through ContactGroupMember)
ContactGroup.belongsToMany(Contact, { through: ContactGroupMember, foreignKey: 'groupId', otherKey: 'contactId' });
Contact.belongsToMany(ContactGroup, { through: ContactGroupMember, foreignKey: 'contactId', otherKey: 'groupId' });
ContactGroup.hasMany(ContactGroupMember, { foreignKey: 'groupId' });
ContactGroupMember.belongsTo(ContactGroup, { foreignKey: 'groupId' });
ContactGroupMember.belongsTo(Contact, { foreignKey: 'contactId' });

// API Keys
WhatsappApiKey.belongsTo(User, { foreignKey: 'userId' });
WhatsappApiKey.belongsTo(WhatsappAccount, { foreignKey: 'whatsappAccountId' });

// Connection Logs
ConnectionLog.belongsTo(WhatsappAccount, { foreignKey: 'whatsappAccountId' });
WhatsappAccount.hasMany(ConnectionLog, { foreignKey: 'whatsappAccountId' });

// Impersonation Logs
ImpersonationLog.belongsTo(User, { as: 'actor', foreignKey: 'actorId' });
ImpersonationLog.belongsTo(User, { as: 'target', foreignKey: 'targetUserId' });

module.exports = {
  sequelize,
  User,
  WhatsappAccount,
  Contact,
  Chat,
  Message,
  Campaign,
  MessageTemplate,
  ContactGroup,
  ContactGroupMember,
  WhatsappApiKey,
  ConnectionLog,
  ImpersonationLog,
};
