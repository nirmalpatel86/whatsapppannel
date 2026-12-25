const path = require('path');
const crypto = require('crypto');
const { WhatsappAccount, User, MessageTemplate } = require('../models');
const { getVisibleCompanyIds } = require('../utils/scopeHelper');
const metaCloudProvider = require('../whatsapp/metaCloudProvider');
const messageIngest = require('../whatsapp/messageIngest');

const uploadsDir = path.join(__dirname, '..', 'uploads');

// Ownership check mirrors the pattern used throughout whatsappController.js.
const canAccessAccount = async (req, account) => {
  if (req.user.role === 'user') return account.createdBy === req.user.id;
  if (req.user.role === 'super_admin') return true;
  const visibleCompanyIds = await getVisibleCompanyIds(User, req.user);
  return visibleCompanyIds.includes(account.companyId);
};

// Per-client isolated model: each client brings their own Meta app + a permanent System
// User access token from their own Business Manager (no Embedded Signup, nothing shared
// across clients). We only verify the credentials actually work before storing them.
exports.webhookInfo = (req, res) => {
  if (!process.env.META_WEBHOOK_VERIFY_TOKEN) {
    return res.status(503).json({ error: 'Webhook verify token is not configured on this server yet' });
  }
  const host = process.env.PUBLIC_API_URL || `${req.protocol}://${req.get('host')}`;
  res.json({
    webhookUrl: `${host}/api/whatsapp/meta/webhook`,
    verifyToken: process.env.META_WEBHOOK_VERIFY_TOKEN,
  });
};

exports.connect = async (req, res) => {
  try {
    const { accountId, appId, appSecret, accessToken, wabaId, phoneNumberId } = req.body;
    if (!accountId || !appId || !accessToken || !wabaId || !phoneNumberId) {
      return res.status(400).json({ error: 'accountId, appId, accessToken, wabaId and phoneNumberId are required' });
    }

    const account = await WhatsappAccount.findByPk(accountId);
    if (!account) return res.status(404).json({ error: 'Account not found' });
    if (!(await canAccessAccount(req, account))) {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Verifies the token/phoneNumberId actually work before we store anything.
    const info = await metaCloudProvider.getPhoneNumberInfo(phoneNumberId, accessToken);

    // Idempotent housekeeping — a number already registered for Cloud API, or an app already
    // subscribed to the WABA's webhook events, both fail here; neither should block connecting.
    try {
      const pin = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
      await metaCloudProvider.registerPhoneNumber(phoneNumberId, pin, accessToken);
    } catch (regErr) {
      console.warn('[META CONNECT] registerPhoneNumber:', regErr.message);
    }
    let webhookSubscribed = true;
    try {
      await metaCloudProvider.subscribeApp(wabaId, accessToken);
    } catch (subErr) {
      webhookSubscribed = false;
      console.warn('[META CONNECT] subscribeApp:', subErr.message);
    }

    await account.update({
      provider: 'meta_cloud',
      metaAppId: appId,
      metaAppSecret: appSecret || null,
      metaAccessToken: accessToken,
      metaWabaId: wabaId,
      metaPhoneNumberId: phoneNumberId,
      phone: (info.display_phone_number || '').replace(/[^0-9]/g, ''),
      status: 'connected',
    });

    messageIngest.emitToCompany(account.companyId, 'connection_update', {
      accountId: account.id,
      status: 'connected',
      phone: account.phone,
    });

    res.json({
      account,
      warning: webhookSubscribed ? undefined : 'Connected, but the webhook subscription failed — inbound messages may not arrive. Double-check the app has whatsapp_business_messaging permission and try again from the account menu.',
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};

exports.verifyWebhook = (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === process.env.META_WEBHOOK_VERIFY_TOKEN) {
    return res.status(200).send(challenge);
  }
  res.sendStatus(403);
};

const MEDIA_TYPES = ['image', 'video', 'audio', 'document', 'sticker'];

exports.receiveWebhook = async (req, res) => {
  // Acknowledge immediately — Meta retries aggressively on anything but a fast 200.
  res.sendStatus(200);

  try {
    const entries = req.body?.entry || [];
    for (const entry of entries) {
      for (const change of entry.changes || []) {
        const value = change.value || {};

        if (value.message_template_status_update) {
          const { message_template_id, event } = value.message_template_status_update;
          const status = String(event).toLowerCase();
          await MessageTemplate.update(
            { status: ['approved', 'rejected', 'pending'].includes(status) ? status : 'pending' },
            { where: { metaTemplateId: message_template_id } }
          );
          continue;
        }

        const phoneNumberId = value.metadata?.phone_number_id;
        if (!phoneNumberId) continue;
        const account = await WhatsappAccount.findOne({ where: { metaPhoneNumberId: phoneNumberId } });
        if (!account) continue;

        for (const status of value.statuses || []) {
          await messageIngest.ingestStatusUpdate({
            account,
            waMessageId: status.id,
            status: status.status,
          });
        }

        for (const msg of value.messages || []) {
          const phone = msg.from;
          const pushName = value.contacts?.find(c => c.wa_id === phone)?.profile?.name || '';
          const timestamp = new Date(parseInt(msg.timestamp, 10) * 1000);

          let type = 'text';
          let body = '';
          let mediaUrl = null;

          if (msg.type === 'text') {
            body = msg.text?.body || '';
          } else if (MEDIA_TYPES.includes(msg.type)) {
            type = msg.type;
            body = msg[msg.type]?.caption || '';
            try {
              mediaUrl = await metaCloudProvider.downloadInboundMedia(msg[msg.type]?.id, uploadsDir, account.metaAccessToken);
            } catch (dlErr) {
              console.error('[META WEBHOOK] Failed to download media:', dlErr.message);
            }
          } else {
            // Unsupported inbound type (location, contacts, interactive reply, etc.) — skip for now.
            continue;
          }

          await messageIngest.ingestInboundMessage({
            account,
            phone,
            pushName,
            waMessageId: msg.id,
            type,
            body,
            mediaUrl,
            timestamp,
          });
        }
      }
    }
  } catch (err) {
    console.error('[META WEBHOOK] Error processing webhook payload:', err);
  }
};
