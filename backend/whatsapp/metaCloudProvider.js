// Thin wrapper over Meta's WhatsApp Cloud (Graph API). Per-client isolated model: every
// client owns their own Meta app, System User token, WABA and phone number — nothing here
// is shared across clients. Every call below takes that client's own access token explicitly
// (read from their WhatsappAccount row), never a platform-wide token. Mirrors
// sessionManager.js's public shape (sendMessage(phoneNumberId, phone, content) returning
// { key: { id } }) so the dispatcher in sessionManager.js can delegate to either provider
// transparently.
const path = require('path');
const fs = require('fs');

const GRAPH_VERSION = process.env.META_GRAPH_VERSION || 'v21.0';
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;

async function graphFetch(pathSegment, { method = 'GET', body, token, query } = {}) {
  if (!token) throw new Error('A Meta access token is required for this request');
  const url = new URL(`${GRAPH_BASE}${pathSegment}`);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, v);
    }
  }
  const res = await fetch(url, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      Authorization: `Bearer ${token}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = data?.error?.message || `Graph API request failed (${res.status})`;
    throw new Error(message);
  }
  return data;
}

const registerPhoneNumber = async (phoneNumberId, pin, token) => {
  return graphFetch(`/${phoneNumberId}/register`, {
    method: 'POST',
    body: { messaging_product: 'whatsapp', pin },
    token,
  });
};

const subscribeApp = async (wabaId, token) => {
  return graphFetch(`/${wabaId}/subscribed_apps`, { method: 'POST', body: {}, token });
};

const getPhoneNumberInfo = async (phoneNumberId, token) => {
  return graphFetch(`/${phoneNumberId}`, { query: { fields: 'display_phone_number,verified_name' }, token });
};

const CONTENT_FIELD = { image: 'image', video: 'video', audio: 'audio', document: 'document' };

const buildMessagePayload = (phone, content) => {
  const to = phone.replace(/[^0-9]/g, '');

  if (content.template) {
    const { name, language, components } = content.template;
    return {
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: {
        name,
        language: { code: language || 'en_US' },
        ...(components ? { components } : {}),
      },
    };
  }

  const mediaField = CONTENT_FIELD[content.type];
  if (mediaField && content.mediaUrl) {
    const payload = {
      messaging_product: 'whatsapp',
      to,
      type: mediaField,
      [mediaField]: { link: content.mediaUrl },
    };
    if (mediaField === 'document') {
      payload.document.filename = content.fileName || 'document';
    } else if (content.body) {
      payload[mediaField].caption = content.body;
    }
    return payload;
  }

  return {
    messaging_product: 'whatsapp',
    to,
    type: 'text',
    text: { body: content.body || '' },
  };
};

const sendMessage = async (phoneNumberId, phone, content, token) => {
  const payload = buildMessagePayload(phone, content);
  const result = await graphFetch(`/${phoneNumberId}/messages`, { method: 'POST', body: payload, token });
  const waMessageId = result?.messages?.[0]?.id;
  // Normalized to the same shape sessionManager.sendMessage's Baileys path returns.
  return { key: { id: waMessageId } };
};

const downloadInboundMedia = async (mediaId, uploadsDir, token) => {
  const meta = await graphFetch(`/${mediaId}`, { token });
  const res = await fetch(meta.url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Failed to download media ${mediaId} (${res.status})`);
  const buffer = Buffer.from(await res.arrayBuffer());

  const mimeExt = {
    'image/jpeg': '.jpg', 'image/png': '.png', 'video/mp4': '.mp4',
    'audio/ogg': '.ogg', 'audio/mpeg': '.mp3', 'application/pdf': '.pdf',
  };
  const ext = mimeExt[meta.mime_type] || path.extname(meta.mime_type ? `.${meta.mime_type.split('/')[1]}` : '.bin');
  const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
  fs.writeFileSync(path.join(uploadsDir, fileName), buffer);
  return `/uploads/${fileName}`;
};

const listTemplates = async (wabaId, token) => {
  const data = await graphFetch(`/${wabaId}/message_templates`, { query: { limit: 200 }, token });
  return data.data || [];
};

const createTemplate = async (wabaId, { name, language, category, components }, token) => {
  return graphFetch(`/${wabaId}/message_templates`, {
    method: 'POST',
    body: { name, language: language || 'en_US', category: (category || 'marketing').toUpperCase(), components },
    token,
  });
};

module.exports = {
  registerPhoneNumber,
  subscribeApp,
  getPhoneNumberInfo,
  sendMessage,
  downloadInboundMedia,
  listTemplates,
  createTemplate,
};
