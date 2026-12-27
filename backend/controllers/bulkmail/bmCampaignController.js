const { BmCampaign, BmCampaignEmail, BmSender, BmSmtp, BmContact, BmContactGroup, BmSenderGroup, BmTemplate, BmUser } = require('../../models/bulkmail');
const nodemailer = require('nodemailer');
const crypto = require('crypto');
const { Op } = require('sequelize');
const { getVisibleTenantIds } = require('../../utils/scopeHelper');
const bmWalletService = require('../../services/bmWalletService');
const { resolveSmtp } = require('../../services/bmSmtpResolver');
const { parsePagination, paginated } = require('../../utils/pagination');

exports.list = async (req, res) => {
  try {
    const { search, status } = req.query;
    const where = {};
    if (req.user.role === 'super_admin') {
      where.tenantId = req.query.tenantId || req.user.tenantId;
    } else if (req.user.role === 'admin' || req.user.role === 'reseller') {
      where.tenantId = { [Op.in]: await getVisibleTenantIds(BmUser, req.user) };
    } else {
      where.createdBy = req.user.id;
    }
    if (search) where.name = { [Op.like]: `%${search}%` };
    if (status) where.status = status;

    const pagination = parsePagination(req.query);
    const { rows: campaigns, count } = await BmCampaign.findAndCountAll({
      where,
      include: [
        { model: BmSender, attributes: ['id', 'name', 'email'] },
        { model: BmContactGroup, attributes: ['id', 'name'] },
      ],
      order: [['createdAt', 'DESC']],
      limit: pagination.limit,
      offset: pagination.offset,
    });
    res.json(paginated(campaigns, count, pagination));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.get = async (req, res) => {
  try {
    const campaign = await BmCampaign.findByPk(req.params.id, {
      include: [
        { model: BmSender },
        { model: BmContactGroup },
        { model: BmTemplate },
      ],
    });
    if (!campaign) return res.status(404).json({ error: 'Campaign not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(BmUser, req.user);
      if (!visibleTenantIds.includes(campaign.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    res.json({ campaign });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.create = async (req, res) => {
  try {
    const tenantId = req.user.role === 'super_admin'
      ? (req.body.tenantId || req.user.tenantId)
      : req.user.tenantId;

    const { name, contactGroupId, senderId, templateId, senderGroupId, subject, body, scheduledAt, campaignType } = req.body;
    if (!name) return res.status(400).json({ error: 'Campaign name is required' });

    let totalRecipients = 0;
    if (contactGroupId) {
      const group = await BmContactGroup.findByPk(contactGroupId);
      if (group) totalRecipients = group.contactCount;
    }

    const campaign = await BmCampaign.create({
      tenantId, createdBy: req.user.id, name,
      contactGroupId: contactGroupId || null,
      senderId: senderId || null,
      templateId: templateId || null,
      senderGroupId: senderGroupId || null,
      subject: subject || '', body: body || '',
      totalRecipients,
      scheduledAt: scheduledAt || null,
      campaignType: campaignType || 'regular',
      status: scheduledAt ? 'scheduled' : 'draft',
    });

    res.status(201).json({ campaign });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// Shared by quickSend/groupSend/roundRobinSend below: creates the BmCampaign row and
// either leaves it 'scheduled' for the cron in server.js to pick up, or starts it right
// away. Throws an Error with `.code = 'NO_BALANCE'` when an immediate send can't proceed.
async function buildAndQueueSend({ tenantId, createdBy, name, campaignType, senderId, senderGroupId, templateId, subject, body, groupIds, emails, scheduledAt }) {
  const cleanGroupIds = [...new Set((groupIds || []).filter(Boolean).map(Number))];
  const cleanEmails = [...new Set((emails || []).map((e) => (e || '').trim()).filter(Boolean))];
  const [primaryGroupId, ...extraGroupIds] = cleanGroupIds;

  let totalRecipients = cleanEmails.length;
  if (cleanGroupIds.length) {
    const groups = await BmContactGroup.findAll({ where: { id: { [Op.in]: cleanGroupIds } } });
    totalRecipients += groups.reduce((sum, g) => sum + (g.contactCount || 0), 0);
  }

  const scheduledDate = scheduledAt ? new Date(scheduledAt) : null;
  const isFutureSchedule = scheduledDate && scheduledDate.getTime() > Date.now();

  const campaign = await BmCampaign.create({
    tenantId, createdBy, name,
    contactGroupId: primaryGroupId || null,
    extraGroupIds: extraGroupIds.length ? extraGroupIds : null,
    extraEmails: cleanEmails.length ? cleanEmails : null,
    senderId: senderId || null,
    senderGroupId: senderGroupId || null,
    templateId: templateId || null,
    subject: subject || '', body: body || '',
    totalRecipients,
    scheduledAt: isFutureSchedule ? scheduledDate : null,
    campaignType,
    status: isFutureSchedule ? 'scheduled' : 'draft',
  });

  if (!isFutureSchedule) {
    const wallet = await bmWalletService.getOrCreateWallet(createdBy);
    if (wallet.balance <= 0) {
      await campaign.update({ status: 'failed' });
      const err = new Error('Insufficient balance');
      err.code = 'NO_BALANCE';
      throw err;
    }
    await campaign.update({ status: 'running', startedAt: new Date() });
    runEmailCampaign(campaign.id).catch(console.error);
  }

  return campaign;
}

const MAX_QUICK_SEND_RECIPIENTS = 5;

// Compose & send pages — Quick Send (a handful of ad-hoc addresses), Group Send (one or
// more contact groups) and Round Robin (same recipients, rotated across a sender group's
// SMTP servers). All three are just BmCampaign rows under the hood, so they share
// scheduling (the cron in server.js) and the sending engine (runEmailCampaign) with
// regular campaigns.
exports.quickSend = async (req, res) => {
  try {
    const { senderId, templateId, subject, body, emails, scheduledAt } = req.body;
    if (!senderId) return res.status(400).json({ error: 'Sender is required' });
    if (!subject?.trim() || !body?.trim()) return res.status(400).json({ error: 'Subject and body are required' });

    const cleanEmails = [...new Set((emails || []).map((e) => (e || '').trim()).filter(Boolean))];
    if (!cleanEmails.length) return res.status(400).json({ error: 'Enter at least one recipient email' });
    if (cleanEmails.length > MAX_QUICK_SEND_RECIPIENTS) {
      return res.status(400).json({ error: `Quick Send allows up to ${MAX_QUICK_SEND_RECIPIENTS} recipients — use Group Send for more` });
    }

    const campaign = await buildAndQueueSend({
      tenantId: req.user.tenantId, createdBy: req.user.id, name: `Quick Send: ${subject}`.slice(0, 255),
      campaignType: 'quick', senderId, templateId, subject, body, emails: cleanEmails, scheduledAt,
    });
    res.status(201).json({ message: campaign.status === 'scheduled' ? 'Email scheduled' : 'Email queued for sending', campaign });
  } catch (err) {
    if (err.code === 'NO_BALANCE') return res.status(402).json({ error: err.message });
    res.status(500).json({ error: err.message });
  }
};

exports.groupSend = async (req, res) => {
  try {
    const { senderId, templateId, subject, body, groupIds, emails, scheduledAt } = req.body;
    if (!senderId) return res.status(400).json({ error: 'Sender is required' });
    if (!subject?.trim() || !body?.trim()) return res.status(400).json({ error: 'Subject and body are required' });
    if ((!groupIds || !groupIds.length) && (!emails || !emails.length)) {
      return res.status(400).json({ error: 'Select at least one contact group or enter email addresses' });
    }

    const campaign = await buildAndQueueSend({
      tenantId: req.user.tenantId, createdBy: req.user.id, name: `Group Send: ${subject}`.slice(0, 255),
      campaignType: 'group', senderId, templateId, subject, body, groupIds, emails, scheduledAt,
    });
    res.status(201).json({ message: campaign.status === 'scheduled' ? 'Email scheduled' : 'Email queued for sending', campaign });
  } catch (err) {
    if (err.code === 'NO_BALANCE') return res.status(402).json({ error: err.message });
    res.status(500).json({ error: err.message });
  }
};

exports.roundRobinSend = async (req, res) => {
  try {
    const { senderGroupId, templateId, subject, body, groupIds, emails, scheduledAt } = req.body;
    if (!senderGroupId) return res.status(400).json({ error: 'A sender group is required for Round Robin' });
    if (!subject?.trim() || !body?.trim()) return res.status(400).json({ error: 'Subject and body are required' });
    if ((!groupIds || !groupIds.length) && (!emails || !emails.length)) {
      return res.status(400).json({ error: 'Select at least one contact group or enter email addresses' });
    }

    const campaign = await buildAndQueueSend({
      tenantId: req.user.tenantId, createdBy: req.user.id, name: `Round Robin: ${subject}`.slice(0, 255),
      campaignType: 'roundrobin', senderGroupId, templateId, subject, body, groupIds, emails, scheduledAt,
    });
    res.status(201).json({ message: campaign.status === 'scheduled' ? 'Email scheduled' : 'Email queued for sending', campaign });
  } catch (err) {
    if (err.code === 'NO_BALANCE') return res.status(402).json({ error: err.message });
    res.status(500).json({ error: err.message });
  }
};

exports.start = async (req, res) => {
  try {
    const campaign = await BmCampaign.findByPk(req.params.id);
    if (!campaign) return res.status(404).json({ error: 'Campaign not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(BmUser, req.user);
      if (!visibleTenantIds.includes(campaign.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    if (!['draft', 'scheduled', 'paused'].includes(campaign.status)) {
      return res.status(400).json({ error: 'Campaign cannot be started' });
    }

    const wallet = await bmWalletService.getOrCreateWallet(campaign.createdBy);
    if (wallet.balance <= 0) {
      return res.status(402).json({ error: 'Insufficient balance' });
    }

    await campaign.update({ status: 'running', startedAt: new Date() });
    runEmailCampaign(campaign.id).catch(console.error);
    res.json({ message: 'Campaign started', campaign });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.pause = async (req, res) => {
  try {
    const campaign = await BmCampaign.findByPk(req.params.id);
    if (!campaign) return res.status(404).json({ error: 'Campaign not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(BmUser, req.user);
      if (!visibleTenantIds.includes(campaign.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    if (campaign.status !== 'running') {
      return res.status(400).json({ error: 'Campaign is not running' });
    }
    await campaign.update({ status: 'paused' });
    res.json({ message: 'Campaign paused', campaign });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.stats = async (req, res) => {
  try {
    const campaign = await BmCampaign.findByPk(req.params.id);
    if (!campaign) return res.status(404).json({ error: 'Campaign not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(BmUser, req.user);
      if (!visibleTenantIds.includes(campaign.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    const emailStats = await BmCampaignEmail.findAll({
      where: { campaignId: campaign.id },
      attributes: [
        [require('sequelize').fn('COUNT', require('sequelize').col('id')), 'total'],
        [require('sequelize').fn('SUM', require('sequelize').literal("CASE WHEN status = 'sent' THEN 1 ELSE 0 END")), 'sent'],
        [require('sequelize').fn('SUM', require('sequelize').literal("CASE WHEN status = 'delivered' THEN 1 ELSE 0 END")), 'delivered'],
        [require('sequelize').fn('SUM', require('sequelize').literal("CASE WHEN status = 'failed' THEN 1 ELSE 0 END")), 'failed'],
        [require('sequelize').fn('SUM', require('sequelize').literal("CASE WHEN status = 'bounced' THEN 1 ELSE 0 END")), 'bounced'],
        [require('sequelize').fn('SUM', require('sequelize').literal("CASE WHEN isOpened = 1 THEN 1 ELSE 0 END")), 'opened'],
        [require('sequelize').fn('SUM', require('sequelize').literal("CASE WHEN isLinkClicked = 1 THEN 1 ELSE 0 END")), 'clicked'],
        [require('sequelize').fn('SUM', require('sequelize').col('openCount')), 'totalOpens'],
      ],
      raw: true,
    });

    res.json({ campaign, stats: emailStats[0] || {} });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.trackOpen = async (req, res) => {
  try {
    const { trackingCode } = req.params;
    const campaignEmail = await BmCampaignEmail.findOne({ where: { trackingCode } });
    if (campaignEmail) {
      await campaignEmail.update({
        isOpened: true,
        openCount: campaignEmail.openCount + 1,
        openedAt: campaignEmail.openedAt || new Date(),
      });
    }
  } catch (_) {
    // tracking failure should be silent
  }
  const pixel = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
  res.set('Content-Type', 'image/gif');
  res.set('Cache-Control', 'no-store');
  res.send(pixel);
};

exports.trackClick = async (req, res) => {
  try {
    const { trackingCode } = req.params;
    const { url } = req.query;
    const campaignEmail = await BmCampaignEmail.findOne({ where: { trackingCode } });
    if (campaignEmail) {
      await campaignEmail.update({ isLinkClicked: true });
    }
    if (url) {
      return res.redirect(url);
    }
    res.status(200).send('OK');
  } catch (_) {
    res.status(200).send('OK');
  }
};

exports.delete = async (req, res) => {
  try {
    const campaign = await BmCampaign.findByPk(req.params.id);
    if (!campaign) return res.status(404).json({ error: 'Campaign not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(BmUser, req.user);
      if (!visibleTenantIds.includes(campaign.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    if (campaign.status === 'running') {
      return res.status(400).json({ error: 'Cannot delete a running campaign' });
    }
    await BmCampaignEmail.destroy({ where: { campaignId: campaign.id } });
    await campaign.destroy();
    res.json({ message: 'Campaign deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

const makeTransporter = (smtp) => nodemailer.createTransport({
  host: smtp.host,
  port: smtp.port,
  secure: smtp.secure === 'ssl',
  auth: { user: smtp.username, pass: smtp.password },
  ...(smtp.secure === 'tls' && { tls: { rejectUnauthorized: false } }),
});

async function runEmailCampaign(campaignId) {
  const campaign = await BmCampaign.findByPk(campaignId, {
    include: [{ model: BmSender, include: [{ model: BmSmtp }] }],
  });
  if (!campaign || campaign.status !== 'running') return;

  // Senders to rotate through: a sender group (Round Robin) takes priority; otherwise
  // just the single sender the campaign/send was created with.
  let senderRotation = [];
  if (campaign.senderGroupId) {
    senderRotation = await BmSender.findAll({
      where: { senderGroupId: campaign.senderGroupId, isActive: true },
      include: [{ model: BmSmtp }],
    });
  }
  if (!senderRotation.length && campaign.BmSender) {
    senderRotation = [campaign.BmSender];
  }
  senderRotation = senderRotation.filter((s) => s.BmSmtp);
  if (!senderRotation.length) {
    await campaign.update({ status: 'failed' });
    return;
  }

  // Recipients: the primary contact group plus any extra groups (Group Send can target
  // more than one) and any ad-hoc emails not tied to a group (Quick Send), deduplicated.
  const groupIds = [campaign.contactGroupId, ...(campaign.extraGroupIds || [])].filter(Boolean);
  let contacts = [];
  if (groupIds.length) {
    contacts = (await BmContact.findAll({
      where: { groupId: { [Op.in]: groupIds }, isSubscribed: true, isActive: true },
    })).map((c) => c.toJSON());
  }
  const seenEmails = new Set(contacts.map((c) => c.email));
  for (const email of campaign.extraEmails || []) {
    if (email && !seenEmails.has(email)) {
      contacts.push({ email });
      seenEmails.add(email);
    }
  }

  const baseUrl = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3001}`;
  let sentCount = 0;
  let failedCount = 0;
  let deliveredCount = 0;

  for (let i = 0; i < contacts.length; i++) {
    const refreshed = await BmCampaign.findByPk(campaignId);
    if (refreshed.status !== 'running') break;

    const contact = contacts[i];
    const trackingCode = crypto.randomBytes(32).toString('hex');
    const currentSender = senderRotation[i % senderRotation.length];
    const currentSmtp = await resolveSmtp(campaign.createdBy, 'campaign', currentSender.BmSmtp);
    const currentTransporter = makeTransporter(currentSmtp);

    try {
      const trackPixel = `<img src="${baseUrl}/api/bulkmail/campaigns/track/open/${trackingCode}" width="1" height="1" style="display:none" alt="" />`;

      let htmlBody = campaign.body || '';
      htmlBody = htmlBody.replace(/\{name\}/gi, contact.name || '')
        .replace(/\{email\}/gi, contact.email || '')
        .replace(/\{company\}/gi, contact.companyName || '')
        .replace(/\{profession\}/gi, contact.profession || '')
        .replace(/\{col1\}/gi, contact.col1 || '')
        .replace(/\{col2\}/gi, contact.col2 || '')
        .replace(/\{col3\}/gi, contact.col3 || '')
        .replace(/\{col4\}/gi, contact.col4 || '')
        .replace(/\{col5\}/gi, contact.col5 || '');

      // Add tracking pixel before closing body tag
      if (htmlBody.includes('</body>')) {
        htmlBody = htmlBody.replace('</body>', `${trackPixel}</body>`);
      } else {
        htmlBody += trackPixel;
      }

      // Replace links for click tracking
      htmlBody = htmlBody.replace(/href="(https?:\/\/[^"]+)"/gi, (match, url) => {
        const trackUrl = `${baseUrl}/api/bulkmail/campaigns/track/click/${trackingCode}?url=${encodeURIComponent(url)}`;
        return `href="${trackUrl}"`;
      });

      const unsubscribeUrl = `${baseUrl}/api/bulkmail/campaigns/unsubscribe/${trackingCode}`;
      htmlBody += `<br/><p style="font-size:11px;color:#999;text-align:center;"><a href="${unsubscribeUrl}">Unsubscribe</a></p>`;

      await currentTransporter.sendMail({
        from: `"${currentSender.name}" <${currentSender.email}>`,
        replyTo: currentSender.replyEmail || currentSender.email,
        to: contact.email,
        subject: (campaign.subject || '').replace(/\{name\}/gi, contact.name || ''),
        html: htmlBody,
      });

      await BmCampaignEmail.create({
        campaignId, email: contact.email, status: 'sent',
        trackingCode, senderId: currentSender.id, sentAt: new Date(),
      });

      sentCount++;
      deliveredCount++;
    } catch (err) {
      await BmCampaignEmail.create({
        campaignId, email: contact.email, status: 'failed',
        trackingCode, responseCode: err.message, senderId: currentSender.id,
      });
      failedCount++;
    }

    await campaign.update({ sentCount, deliveredCount, failedCount });

    if (i < contacts.length - 1) {
      await new Promise(r => setTimeout(r, 200));
    }
  }

  // Deduct from wallet
  if (sentCount > 0) {
    const rate = await bmWalletService.getRate(campaign.createdBy);
    await bmWalletService.deductForMessage({
      userId: campaign.createdBy,
      campaignId: campaign.id,
      recipientPhone: `${sentCount} recipients`,
      cost: sentCount * rate,
      description: `Campaign: ${campaign.name} (${sentCount} emails)`,
    });
  }

  await campaign.update({
    status: 'completed', completedAt: new Date(),
    sentCount, deliveredCount, failedCount,
  });
}

exports.unsubscribe = async (req, res) => {
  try {
    const { trackingCode } = req.params;
    const campaignEmail = await BmCampaignEmail.findOne({ where: { trackingCode } });
    if (campaignEmail) {
      await BmContact.update(
        { isSubscribed: false },
        { where: { email: campaignEmail.email } }
      );
      const campaign = await BmCampaign.findByPk(campaignEmail.campaignId);
      if (campaign) {
        await campaign.increment('unsubscribeCount');
      }
    }
    res.send('<html><body><h2>You have been unsubscribed successfully.</h2></body></html>');
  } catch (_) {
    res.send('<html><body><h2>Unsubscribe processed.</h2></body></html>');
  }
};

exports.runEmailCampaign = runEmailCampaign;
