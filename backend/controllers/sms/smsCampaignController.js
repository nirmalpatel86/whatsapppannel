const { SmsCampaign, SmsCampaignMessage, SmsTemplate, SmsSenderId, SmsRoute, SmsContact, SmsContactGroup, SmsUser, SmsBlocklist } = require('../../models/sms');
const { Op } = require('sequelize');
const http = require('http');
const https = require('https');
const { getVisibleTenantIds } = require('../../utils/scopeHelper');
const smsWalletService = require('../../services/smsWalletService');
const { extractTemplateVariables, renderTemplate } = require('../../utils/smsTemplateVars');
const { parsePagination, paginated } = require('../../utils/pagination');

function calculateSmsCount(text, isUnicode) {
  let len = text.length;
  const newlineCount = (text.match(/\n/g) || []).length;
  len -= newlineCount;

  if (isUnicode) {
    if (len < 71) return 1;
    if (len < 135) return 2;
    if (len < 202) return 3;
    if (len < 269) return 4;
    if (len < 336) return 5;
    if (len < 403) return 6;
    if (len < 470) return 7;
    if (len < 537) return 8;
    return 8 + Math.ceil((len - 536) / 63);
  }

  if (len < 161) return 1;
  if (len < 307) return 2;
  if (len < 460) return 3;
  if (len < 613) return 4;
  if (len < 766) return 5;
  if (len < 919) return 6;
  if (len < 1072) return 7;
  if (len < 1225) return 8;
  if (len < 1378) return 9;
  return 9 + Math.ceil((len - 1377) / 153);
}

function sendHttpSms(apiUrl, params) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(apiUrl);
    const searchParams = new URLSearchParams(parsed.search);
    for (const [key, value] of Object.entries(params)) {
      searchParams.set(key, value);
    }
    parsed.search = searchParams.toString();

    const protocol = parsed.protocol === 'https:' ? https : http;
    protocol.get(parsed.toString(), (resp) => {
      let data = '';
      resp.on('data', chunk => data += chunk);
      resp.on('end', () => resolve(data));
    }).on('error', reject);
  });
}

// Transient network hiccups to a carrier's API shouldn't permanently fail a message;
// retry a couple of times with a short gap before giving up.
async function sendWithRetry(apiUrl, params, retries = 2) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await sendHttpSms(apiUrl, params);
    } catch (err) {
      lastErr = err;
      if (attempt < retries) await new Promise(r => setTimeout(r, 400));
    }
  }
  throw lastErr;
}

// Pulls the carrier's own message id out of its send-API response so the DLR webhook
// can later match a delivery callback back to this exact SmsCampaignMessage row.
function deriveProviderMessageId(route, responseText) {
  const text = (responseText || '').toString().trim();
  if (!text) return null;
  if (route.dlrIdRegex) {
    try {
      const re = new RegExp(route.dlrIdRegex);
      const m = re.exec(text);
      if (m) return (m[1] || m[0]).slice(0, 191);
    } catch (err) {
      // Misconfigured regex on the route — fall through to the raw-text default below.
    }
  }
  return text.slice(0, 191);
}

// Numbers that are on this company's own blocklist, or whose SmsContact record is
// flagged DND/blocked, must never receive a campaign send.
async function findBlockedPhones(tenantId, phones) {
  if (!phones.length) return new Set();
  const [blocklist, dndContacts] = await Promise.all([
    SmsBlocklist.findAll({ where: { tenantId, phone: { [Op.in]: phones } }, attributes: ['phone'] }),
    SmsContact.findAll({
      where: { tenantId, phone: { [Op.in]: phones }, [Op.or]: [{ isDnd: true }, { isBlocked: true }] },
      attributes: ['phone'],
    }),
  ]);
  return new Set([...blocklist.map(b => b.phone), ...dndContacts.map(c => c.phone)]);
}

exports.list = async (req, res) => {
  try {
    const { search, status } = req.query;
    const where = {};
    if (req.user.role === 'super_admin') {
      where.tenantId = req.query.tenantId || req.user.tenantId;
    } else if (req.user.role === 'admin' || req.user.role === 'reseller') {
      where.tenantId = { [Op.in]: await getVisibleTenantIds(SmsUser, req.user) };
    } else {
      where.createdBy = req.user.id;
    }
    if (search) where.name = { [Op.like]: `%${search}%` };
    if (status) where.status = status;

    const pagination = parsePagination(req.query);
    const { rows: campaigns, count } = await SmsCampaign.findAndCountAll({
      where,
      include: [
        { model: SmsSenderId, attributes: ['id', 'senderId'] },
        { model: SmsRoute, attributes: ['id', 'name', 'routeType'] },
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
    const campaign = await SmsCampaign.findByPk(req.params.id, {
      include: [
        { model: SmsSenderId, attributes: ['id', 'senderId'] },
        { model: SmsRoute, attributes: ['id', 'name', 'routeType'] },
        { model: SmsCampaignMessage },
      ],
    });
    if (!campaign) return res.status(404).json({ error: 'Campaign not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(SmsUser, req.user);
      if (!visibleTenantIds.includes(campaign.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    res.json({ campaign });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// Parses an uploaded CSV/Excel sheet into { columns, rows } so the frontend can let
// the user map one column to the phone number and the rest to template {#var#}s,
// before sending the mapped result back to create() as personalizedRecipients.
exports.uploadPreview = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'A file is required' });

    const filename = (req.file.originalname || '').toLowerCase();
    let rows = [];

    if (filename.endsWith('.csv')) {
      const { parse } = require('csv-parse/sync');
      rows = parse(req.file.buffer.toString('utf-8'), {
        columns: true, skip_empty_lines: true, trim: true, bom: true,
      });
    } else {
      const ExcelJS = require('exceljs');
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(req.file.buffer);
      const sheet = workbook.worksheets[0];
      if (!sheet) return res.status(400).json({ error: 'No sheet found in the uploaded file' });

      const headerValues = sheet.getRow(1).values || [];
      const headers = headerValues.slice(1).map(h => String(h ?? '').trim());

      for (let r = 2; r <= sheet.rowCount; r++) {
        const values = (sheet.getRow(r).values || []).slice(1);
        if (values.every(v => v === undefined || v === null || v === '')) continue;
        const row = {};
        headers.forEach((h, idx) => {
          const col = h || `Column${idx + 1}`;
          const v = values[idx];
          row[col] = v === undefined || v === null ? '' : String(v);
        });
        rows.push(row);
      }
    }

    if (!rows.length) return res.status(400).json({ error: 'The file has no data rows' });
    if (rows.length > 10000) {
      return res.status(400).json({ error: `File has ${rows.length} rows; the limit is 10,000 per upload` });
    }

    res.json({ columns: Object.keys(rows[0]), rows });
  } catch (err) {
    res.status(400).json({ error: `Could not read the file: ${err.message}` });
  }
};

exports.create = async (req, res) => {
  try {
    const tenantId = req.user.role === 'super_admin'
      ? (req.body.tenantId || req.user.tenantId)
      : req.user.tenantId;

    const {
      name, templateId, senderIdId, routeId,
      recipients, groupId, groupIds, scheduledAt, delayBetweenMessages,
      messageType, isPersonalized, personalizedRecipients,
    } = req.body;

    if (!name) return res.status(400).json({ error: 'Campaign name is required' });
    if (!senderIdId) return res.status(400).json({ error: 'Sender ID is required' });

    // Sender IDs and templates are DLT-sensitive: only an approved one may be used to
    // send, and its registered entityId/dltContentId are always taken from the record
    // itself, never from client input, so a caller can't forge compliance fields.
    const senderIdRecord = await SmsSenderId.findOne({ where: { id: senderIdId, tenantId } });
    if (!senderIdRecord) return res.status(404).json({ error: 'Sender ID not found' });
    if (senderIdRecord.status !== 'approved') {
      return res.status(400).json({ error: `Sender ID "${senderIdRecord.senderId}" is not yet approved (status: ${senderIdRecord.status})` });
    }

    let message, dltContentId, entityId, resolvedMessageType;
    let templateRecord = null;
    if (templateId) {
      templateRecord = await SmsTemplate.findOne({ where: { id: templateId, tenantId } });
      if (!templateRecord) return res.status(404).json({ error: 'Template not found' });
      if (templateRecord.status !== 'approved') {
        return res.status(400).json({ error: `Template "${templateRecord.name}" is not yet approved (status: ${templateRecord.status})` });
      }
      message = templateRecord.body;
      dltContentId = templateRecord.dltContentId || null;
      entityId = templateRecord.entityId || senderIdRecord.entityId || null;
      resolvedMessageType = templateRecord.isUnicode ? 'unicode' : (messageType || 'text');
    } else {
      message = req.body.message;
      if (!message) return res.status(400).json({ error: 'Message is required' });
      dltContentId = null;
      entityId = senderIdRecord.entityId || null;
      resolvedMessageType = messageType || 'text';
    }

    // "Auto" route in the UI means pick one automatically rather than leaving it
    // unset — otherwise /start always fails later with "No route assigned".
    let resolvedRouteId = routeId || null;
    if (!resolvedRouteId) {
      const autoRoute = await SmsRoute.findOne({ where: { isActive: true }, order: [['costPerSms', 'ASC']] });
      if (autoRoute) resolvedRouteId = autoRoute.id;
    }

    let allRecipients = [];
    let personalizedData = null;
    const isPersonalizedFlag = !!isPersonalized && Array.isArray(personalizedRecipients) && personalizedRecipients.length > 0;

    if (isPersonalizedFlag) {
      if (personalizedRecipients.length > 10000) {
        return res.status(400).json({ error: 'Personalized campaigns support at most 10,000 recipients per upload' });
      }

      const requiredVars = extractTemplateVariables(message);
      const invalidRows = [];
      const normalizedRows = personalizedRecipients.map((row, idx) => {
        const phone = String(row.phone || '').replace(/\D/g, '');
        const variables = row.variables || {};
        if (!phone) {
          invalidRows.push({ row: idx + 1, reason: 'Missing phone number' });
        } else {
          const missing = requiredVars.filter(v => variables[v] === undefined || variables[v] === null || variables[v] === '');
          if (missing.length) invalidRows.push({ row: idx + 1, reason: `Missing value for: ${missing.join(', ')}` });
        }
        return { phone, variables };
      });

      if (invalidRows.length) {
        return res.status(400).json({
          error: `${invalidRows.length} row(s) are invalid`,
          invalidRows: invalidRows.slice(0, 20),
          totalInvalid: invalidRows.length,
        });
      }

      allRecipients = normalizedRows.map(r => r.phone);
      personalizedData = normalizedRows;
    } else {
      allRecipients = recipients || [];
      const resolvedGroupIds = groupIds && groupIds.length ? groupIds : (groupId ? [groupId] : []);
      if (resolvedGroupIds.length > 0) {
        const groups = await SmsContactGroup.findAll({
          where: { id: resolvedGroupIds, tenantId },
          include: [{ model: SmsContact, attributes: ['phone'] }],
        });
        for (const group of groups) {
          const phones = group.SmsContacts.map(c => c.phone);
          allRecipients = [...allRecipients, ...phones];
        }
        allRecipients = [...new Set(allRecipients)];
      }
    }

    if (allRecipients.length === 0) {
      return res.status(400).json({ error: 'Enter numbers, select a group, or upload a personalized recipient list' });
    }

    // Strip anyone on the company's DND/blocklist before the campaign is even created,
    // so a paused/restarted campaign can never retry a number that should never be sent to.
    const blockedSet = await findBlockedPhones(tenantId, allRecipients);
    let blockedCount = 0;
    if (blockedSet.size) {
      if (isPersonalizedFlag) {
        const before = personalizedData.length;
        personalizedData = personalizedData.filter(r => !blockedSet.has(r.phone));
        blockedCount = before - personalizedData.length;
        allRecipients = personalizedData.map(r => r.phone);
      } else {
        const before = allRecipients.length;
        allRecipients = allRecipients.filter(p => !blockedSet.has(p));
        blockedCount = before - allRecipients.length;
      }
    }

    if (allRecipients.length === 0) {
      return res.status(400).json({ error: 'Every recipient is on the DND/blocklist', blockedCount });
    }

    const campaign = await SmsCampaign.create({
      tenantId,
      createdBy: req.user.id,
      name,
      templateId: templateId || null,
      senderIdId,
      routeId: resolvedRouteId,
      message,
      recipients: allRecipients,
      totalRecipients: allRecipients.length,
      messageType: resolvedMessageType,
      dltContentId,
      entityId,
      isPersonalized: isPersonalizedFlag,
      personalizedData: isPersonalizedFlag ? personalizedData : null,
      scheduledAt: scheduledAt || null,
      delayBetweenMessages: delayBetweenMessages || 100,
      status: scheduledAt ? 'scheduled' : 'draft',
    });

    res.status(201).json({ campaign, blockedCount });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// Estimates how many SMS units / how much balance the remaining (unsent) recipients
// will cost. For a personalized campaign each recipient's rendered text can be a
// different length, so this is computed per-recipient rather than a single multiply.
function estimateRemainingCost(campaign, perSmsRate) {
  const isUnicode = campaign.messageType === 'unicode';
  if (!campaign.isPersonalized) {
    const smsPerMsg = calculateSmsCount(campaign.message || '', isUnicode);
    const remaining = campaign.totalRecipients - campaign.sentCount;
    return { totalSms: remaining * smsPerMsg, totalCost: remaining * smsPerMsg * perSmsRate };
  }
  let totalSms = 0;
  for (let i = campaign.sentCount; i < campaign.recipients.length; i++) {
    const variables = campaign.personalizedData?.[i]?.variables || {};
    const rendered = renderTemplate(campaign.message, variables);
    totalSms += calculateSmsCount(rendered, isUnicode);
  }
  return { totalSms, totalCost: totalSms * perSmsRate };
}

exports.start = async (req, res) => {
  try {
    const campaign = await SmsCampaign.findByPk(req.params.id, {
      include: [
        { model: SmsSenderId },
        { model: SmsRoute },
        { model: SmsTemplate },
      ],
    });
    if (!campaign) return res.status(404).json({ error: 'Campaign not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(SmsUser, req.user);
      if (!visibleTenantIds.includes(campaign.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    if (!['draft', 'scheduled', 'paused'].includes(campaign.status)) {
      return res.status(400).json({ error: 'Campaign cannot be started' });
    }

    if (!campaign.SmsRoute) {
      return res.status(400).json({ error: 'No route assigned to campaign' });
    }

    // Re-check compliance status in case the sender ID or template was rejected/revoked
    // after this campaign was created (defense in depth on top of the check in create()).
    if (!campaign.SmsSenderId || campaign.SmsSenderId.status !== 'approved') {
      return res.status(400).json({ error: 'The sender ID for this campaign is no longer approved' });
    }
    if (campaign.templateId && (!campaign.SmsTemplate || campaign.SmsTemplate.status !== 'approved')) {
      return res.status(400).json({ error: 'The template for this campaign is no longer approved' });
    }

    const defaultCostPerSms = parseFloat(campaign.SmsRoute.costPerSms) || 0;
    const perSmsRate = await smsWalletService.getRate(campaign.createdBy, null, defaultCostPerSms);
    const { totalSms, totalCost } = estimateRemainingCost(campaign, perSmsRate);

    const wallet = await smsWalletService.getOrCreateWallet(campaign.createdBy);
    if (wallet.balance < totalCost) {
      return res.status(402).json({
        error: `Insufficient balance. Need ${totalCost.toFixed(4)} for ${totalSms} SMS, have ${wallet.balance.toFixed(4)}`,
        balance: wallet.balance,
        totalCost,
      });
    }

    await campaign.update({ status: 'running', startedAt: new Date() });
    runSmsCampaign(campaign.id).catch(console.error);
    res.json({ message: 'Campaign started', campaign });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.pause = async (req, res) => {
  try {
    const campaign = await SmsCampaign.findByPk(req.params.id);
    if (!campaign) return res.status(404).json({ error: 'Campaign not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(SmsUser, req.user);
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

exports.delete = async (req, res) => {
  try {
    const campaign = await SmsCampaign.findByPk(req.params.id);
    if (!campaign) return res.status(404).json({ error: 'Campaign not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(SmsUser, req.user);
      if (!visibleTenantIds.includes(campaign.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    if (campaign.status === 'running') {
      return res.status(400).json({ error: 'Cannot delete a running campaign' });
    }
    await SmsCampaignMessage.destroy({ where: { campaignId: campaign.id } });
    await campaign.destroy();
    res.json({ message: 'Campaign deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.calculateSmsCount = (req, res) => {
  const { text, isUnicode } = req.body;
  if (!text) return res.status(400).json({ error: 'Text is required' });
  const count = calculateSmsCount(text, isUnicode || false);
  res.json({ text: text.length, smsCount: count, isUnicode: isUnicode || false });
};

async function runSmsCampaign(campaignId) {
  const campaign = await SmsCampaign.findByPk(campaignId, {
    include: [{ model: SmsSenderId }, { model: SmsRoute }],
  });
  if (!campaign || campaign.status !== 'running') return;

  const route = campaign.SmsRoute;
  const senderIdRecord = campaign.SmsSenderId;
  if (!route || !route.apiUrl) {
    await campaign.update({ status: 'failed' });
    return;
  }

  const recipients = campaign.recipients;
  let sentCount = campaign.sentCount;
  let failedCount = campaign.failedCount;
  let deliveredCount = campaign.deliveredCount;

  const isUnicode = campaign.messageType === 'unicode';
  const staticMsgText = campaign.message || '';
  const staticSmsPerMsg = calculateSmsCount(staticMsgText, isUnicode);
  const defaultCostPerSms = parseFloat(route.costPerSms) || 0;
  const perSmsRate = await smsWalletService.getRate(campaign.createdBy, null, defaultCostPerSms);

  for (let i = sentCount; i < recipients.length; i++) {
    const refreshed = await SmsCampaign.findByPk(campaignId);
    if (refreshed.status !== 'running') break;

    const phone = recipients[i];
    const variables = campaign.isPersonalized ? (campaign.personalizedData?.[i]?.variables || {}) : null;
    const msgText = campaign.isPersonalized ? renderTemplate(staticMsgText, variables) : staticMsgText;
    const smsPerMsg = campaign.isPersonalized ? calculateSmsCount(msgText, isUnicode) : staticSmsPerMsg;
    const costForThis = smsPerMsg * perSmsRate;

    try {
      const wallet = await smsWalletService.getOrCreateWallet(campaign.createdBy);
      if (wallet.balance < costForThis) {
        await campaign.update({ status: 'paused' });
        break;
      }

      const params = {
        to: phone,
        text: msgText,
        from: senderIdRecord ? senderIdRecord.senderId : '',
        ...(campaign.dltContentId && { 'dlr-mask': '31', dltTemplateId: campaign.dltContentId }),
        ...(campaign.entityId && { entityId: campaign.entityId }),
      };

      const response = await sendWithRetry(route.apiUrl, params);
      const providerMessageId = deriveProviderMessageId(route, response);

      await SmsCampaignMessage.create({
        campaignId: campaign.id,
        phone,
        status: 'sent',
        responseCode: response,
        smscId: route.smscId,
        providerMessageId,
        personalizedMessage: campaign.isPersonalized ? msgText : null,
        sentAt: new Date(),
      });

      await smsWalletService.deductForMessage({
        userId: campaign.createdBy,
        campaignId: campaign.id,
        recipientPhone: phone,
        cost: costForThis,
        description: `SMS campaign: ${campaign.name}`,
      });

      sentCount++;
    } catch (err) {
      await SmsCampaignMessage.create({
        campaignId: campaign.id,
        phone,
        status: 'failed',
        responseCode: err.message,
        personalizedMessage: campaign.isPersonalized ? msgText : null,
      });
      failedCount++;
    }

    await campaign.update({ sentCount, failedCount, deliveredCount });

    if (i < recipients.length - 1 && campaign.delayBetweenMessages > 0) {
      await new Promise(r => setTimeout(r, campaign.delayBetweenMessages));
    }
  }

  const final = await SmsCampaign.findByPk(campaignId);
  if (final.status === 'running') {
    await final.update({
      status: 'completed',
      completedAt: new Date(),
      sentCount,
      failedCount,
      deliveredCount,
    });
  }
}

exports.runSmsCampaign = runSmsCampaign;
