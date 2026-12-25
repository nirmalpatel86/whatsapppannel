const { Op } = require('sequelize');
const {
  sequelize, User, Company, WhatsappAccount, Contact, Chat, Message, Campaign,
  MessageTemplate, ContactGroup, ContactGroupMember,
  WhatsappApiKey, ConnectionLog, ImpersonationLog,
} = require('../models');
const {
  smsSequelize, SmsUser, SmsCompany, SmsSenderId, SmsTemplate, SmsCampaign,
  SmsCampaignMessage, SmsContact, SmsContactGroup, SmsContactGroupMember,
  SmsApiKey, SmsBlocklist, SmsImpersonationLog,
} = require('../models/sms');
const {
  bulkmailSequelize, BmUser, BmCompany, BmSmtp, BmSmtpAssignment, BmSender,
  BmSenderGroup, BmTemplate, BmCampaign, BmCampaignEmail, BmContactGroup,
  BmContact, BmApiKey, BmImage, BmImpersonationLog,
} = require('../models/bulkmail');
const {
  coreSequelize, CoreUser, Wallet: CoreWallet, Transaction: CoreTransaction,
} = require('../models/core');

// Roles that get their own isolated company at creation (see userController.create) —
// deleting one of these means deleting the whole company, since it's never shared.
const OWNS_COMPANY_ROLES = ['super_admin', 'admin', 'reseller'];

async function idsOf(model, where, transaction) {
  const rows = await model.findAll({ where, attributes: ['id'], transaction });
  return rows.map((r) => r.id);
}

async function purgeWhatsappPortal(localUser, coreRole) {
  return sequelize.transaction(async (t) => {
    if (OWNS_COMPANY_ROLES.includes(coreRole) && localUser.companyId) {
      const companyId = localUser.companyId;
      const userIds = await idsOf(User, { companyId }, t);
      const accountIds = await idsOf(WhatsappAccount, { companyId }, t);
      const groupIds = await idsOf(ContactGroup, { companyId }, t);

      await Message.destroy({ where: { whatsappAccountId: accountIds }, transaction: t });
      await ConnectionLog.destroy({ where: { companyId }, transaction: t });
      await Chat.destroy({ where: { companyId }, transaction: t });
      await ContactGroupMember.destroy({ where: { groupId: groupIds }, transaction: t });
      await ContactGroup.destroy({ where: { companyId }, transaction: t });
      await Contact.destroy({ where: { companyId }, transaction: t });
      await WhatsappApiKey.destroy({ where: { companyId }, transaction: t });
      await Campaign.destroy({ where: { companyId }, transaction: t });
      await MessageTemplate.destroy({ where: { companyId }, transaction: t });
      await ImpersonationLog.destroy({ where: { [Op.or]: [{ actorId: userIds }, { targetUserId: userIds }] }, transaction: t });
      await WhatsappAccount.destroy({ where: { companyId }, transaction: t });
      // Company.ownerId is NOT NULL, so it can't be cleared first: delete the company
      // (which drops the row holding that reference) before deleting its owner user.
      await Company.destroy({ where: { id: companyId }, transaction: t });
      await User.destroy({ where: { id: userIds }, transaction: t });
      return { scope: 'company', deletedUsers: userIds.length, deletedAccounts: accountIds.length };
    }

    const accountIds = await idsOf(WhatsappAccount, { createdBy: localUser.id }, t);
    await Message.destroy({ where: { whatsappAccountId: accountIds }, transaction: t });
    await ConnectionLog.destroy({ where: { whatsappAccountId: accountIds }, transaction: t });
    await Chat.destroy({ where: { whatsappAccountId: accountIds }, transaction: t });
    await MessageTemplate.destroy({ where: { whatsappAccountId: accountIds }, transaction: t });
    await Campaign.destroy({ where: { [Op.or]: [{ createdBy: localUser.id }, { whatsappAccountId: accountIds }] }, transaction: t });
    await WhatsappApiKey.destroy({ where: { userId: localUser.id }, transaction: t });
    await ImpersonationLog.destroy({ where: { [Op.or]: [{ actorId: localUser.id }, { targetUserId: localUser.id }] }, transaction: t });
    await WhatsappAccount.destroy({ where: { id: accountIds }, transaction: t });
    await User.destroy({ where: { id: localUser.id }, transaction: t });
    return { scope: 'user', deletedAccounts: accountIds.length };
  });
}

async function purgeSmsPortal(localUser, coreRole) {
  return smsSequelize.transaction(async (t) => {
    if (OWNS_COMPANY_ROLES.includes(coreRole) && localUser.companyId) {
      const companyId = localUser.companyId;
      const userIds = await idsOf(SmsUser, { companyId }, t);
      const campaignIds = await idsOf(SmsCampaign, { companyId }, t);
      const groupIds = await idsOf(SmsContactGroup, { companyId }, t);

      await SmsCampaignMessage.destroy({ where: { campaignId: campaignIds }, transaction: t });
      await SmsImpersonationLog.destroy({ where: { [Op.or]: [{ actorId: userIds }, { targetUserId: userIds }] }, transaction: t });
      await SmsApiKey.destroy({ where: { companyId }, transaction: t });
      await SmsCampaign.destroy({ where: { companyId }, transaction: t });
      await SmsContactGroupMember.destroy({ where: { groupId: groupIds }, transaction: t });
      await SmsContact.destroy({ where: { companyId }, transaction: t });
      await SmsContactGroup.destroy({ where: { companyId }, transaction: t });
      await SmsTemplate.destroy({ where: { companyId }, transaction: t });
      await SmsBlocklist.destroy({ where: { companyId }, transaction: t });
      await SmsSenderId.destroy({ where: { companyId }, transaction: t });
      await SmsCompany.destroy({ where: { id: companyId }, transaction: t });
      await SmsUser.destroy({ where: { id: userIds }, transaction: t });
      return { scope: 'company', deletedUsers: userIds.length };
    }

    const campaignIds = await idsOf(SmsCampaign, { createdBy: localUser.id }, t);
    const groupIds = await idsOf(SmsContactGroup, { createdBy: localUser.id }, t);

    await SmsCampaignMessage.destroy({ where: { campaignId: campaignIds }, transaction: t });
    await SmsImpersonationLog.destroy({ where: { [Op.or]: [{ actorId: localUser.id }, { targetUserId: localUser.id }] }, transaction: t });
    await SmsApiKey.destroy({ where: { userId: localUser.id }, transaction: t });
    await SmsCampaign.destroy({ where: { createdBy: localUser.id }, transaction: t });
    await SmsContactGroupMember.destroy({ where: { groupId: groupIds }, transaction: t });
    await SmsContactGroup.destroy({ where: { createdBy: localUser.id }, transaction: t });
    await SmsTemplate.destroy({ where: { createdBy: localUser.id }, transaction: t });
    await SmsUser.destroy({ where: { id: localUser.id }, transaction: t });
    return { scope: 'user' };
  });
}

async function purgeBulkmailPortal(localUser, coreRole) {
  return bulkmailSequelize.transaction(async (t) => {
    if (OWNS_COMPANY_ROLES.includes(coreRole) && localUser.companyId) {
      const companyId = localUser.companyId;
      const userIds = await idsOf(BmUser, { companyId }, t);
      const campaignIds = await idsOf(BmCampaign, { companyId }, t);

      await BmCampaignEmail.destroy({ where: { campaignId: campaignIds }, transaction: t });
      await BmImpersonationLog.destroy({ where: { [Op.or]: [{ actorId: userIds }, { targetUserId: userIds }] }, transaction: t });
      await BmSmtpAssignment.destroy({ where: { userId: userIds }, transaction: t });
      await BmApiKey.destroy({ where: { companyId }, transaction: t });
      await BmCampaign.destroy({ where: { companyId }, transaction: t });
      await BmContact.destroy({ where: { companyId }, transaction: t });
      await BmContactGroup.destroy({ where: { companyId }, transaction: t });
      await BmTemplate.destroy({ where: { companyId }, transaction: t });
      await BmSender.destroy({ where: { companyId }, transaction: t });
      await BmSenderGroup.destroy({ where: { companyId }, transaction: t });
      await BmSmtp.destroy({ where: { companyId }, transaction: t });
      await BmImage.destroy({ where: { companyId }, transaction: t });
      await BmCompany.destroy({ where: { id: companyId }, transaction: t });
      await BmUser.destroy({ where: { id: userIds }, transaction: t });
      return { scope: 'company', deletedUsers: userIds.length };
    }

    const campaignIds = await idsOf(BmCampaign, { createdBy: localUser.id }, t);

    await BmCampaignEmail.destroy({ where: { campaignId: campaignIds }, transaction: t });
    await BmImpersonationLog.destroy({ where: { [Op.or]: [{ actorId: localUser.id }, { targetUserId: localUser.id }] }, transaction: t });
    await BmSmtpAssignment.destroy({ where: { userId: localUser.id }, transaction: t });
    await BmApiKey.destroy({ where: { userId: localUser.id }, transaction: t });
    await BmCampaign.destroy({ where: { createdBy: localUser.id }, transaction: t });
    await BmContactGroup.destroy({ where: { createdBy: localUser.id }, transaction: t });
    await BmTemplate.destroy({ where: { createdBy: localUser.id }, transaction: t });
    await BmUser.destroy({ where: { id: localUser.id }, transaction: t });
    return { scope: 'user' };
  });
}

async function purgeCorePortal(coreUser) {
  return coreSequelize.transaction(async (t) => {
    // PortalAccess/DeductionRate/AccessRequest all CASCADE on userId at the DB level,
    // so deleting the CoreUser row removes them automatically.
    await CoreTransaction.destroy({ where: { userId: coreUser.id }, transaction: t });
    await CoreWallet.destroy({ where: { userId: coreUser.id }, transaction: t });
    await CoreUser.destroy({ where: { id: coreUser.id }, transaction: t });
  });
}

// Permanently deletes a user's shared identity and every bit of data they own or created
// across all three portals (WhatsApp, SMS, BulkMail). Refuses if the user has sub-users
// under them anywhere — those must be reassigned or deleted first, never cascade-deleted
// along with their parent.
async function purgeUser(coreUserId) {
  const coreUser = await CoreUser.findByPk(coreUserId);
  if (!coreUser) {
    const err = new Error('User not found');
    err.statusCode = 404;
    throw err;
  }
  if (coreUser.role === 'super_admin') {
    const err = new Error('Cannot permanently delete a super_admin account');
    err.statusCode = 400;
    throw err;
  }

  const childCount = await CoreUser.count({ where: { parentId: coreUserId } });
  if (childCount > 0) {
    const err = new Error(`Cannot delete: this user has ${childCount} sub-user(s) under them. Delete or reassign those first.`);
    err.statusCode = 400;
    throw err;
  }

  const summary = {};

  const whatsappUser = await User.findOne({ where: { coreUserId } });
  if (whatsappUser) summary.whatsapp = await purgeWhatsappPortal(whatsappUser, coreUser.role);

  const smsUser = await SmsUser.findOne({ where: { coreUserId } });
  if (smsUser) summary.sms = await purgeSmsPortal(smsUser, coreUser.role);

  const bmUser = await BmUser.findOne({ where: { coreUserId } });
  if (bmUser) summary.bulkmail = await purgeBulkmailPortal(bmUser, coreUser.role);

  await purgeCorePortal(coreUser);

  return summary;
}

module.exports = { purgeUser };
