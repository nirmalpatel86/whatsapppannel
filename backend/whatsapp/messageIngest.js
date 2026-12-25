// Provider-agnostic inbound-message/status ingestion shared by the Baileys session handlers
// (sessionManager.js) and the Meta Cloud webhook (controllers/metaCloudController.js), so both
// providers land in the same Contact/Chat/Message tables and emit the same socket events —
// the chat UI and reports don't need to know which provider a message came from.
const { Contact, Chat, Message } = require('../models');

let ioInstance = null;

const setIO = (io) => {
  ioInstance = io;
};

const emitToCompany = (companyId, event, data) => {
  if (ioInstance) {
    ioInstance.to(`company_${companyId}`).emit(event, data);
  }
};

const ingestInboundMessage = async ({ account, phone, pushName, waMessageId, type, body, mediaUrl, timestamp }) => {
  let [contact] = await Contact.findOrCreate({
    where: { companyId: account.companyId, phone },
    defaults: { name: pushName || phone, pushName: pushName || null, lastMessageAt: timestamp },
  });
  if (pushName && contact.pushName !== pushName) {
    await contact.update({ pushName, name: contact.name || pushName });
  }

  let [chat] = await Chat.findOrCreate({
    where: { contactId: contact.id, whatsappAccountId: account.id },
    defaults: { companyId: account.companyId },
  });

  const message = await Message.create({
    chatId: chat.id,
    whatsappAccountId: account.id,
    contactId: contact.id,
    companyId: account.companyId,
    waMessageId,
    direction: 'inbound',
    type,
    body,
    mediaUrl,
    status: 'delivered',
    timestamp,
  });

  await chat.update({
    lastMessage: body || `[${type}]`,
    lastMessageAt: timestamp,
    unreadCount: chat.unreadCount + 1,
  });

  await contact.update({ lastMessageAt: timestamp });

  emitToCompany(account.companyId, 'new_message', {
    message: message.toJSON(),
    chat: chat.toJSON(),
    contact: contact.toJSON(),
  });

  return message;
};

const STATUS_ORDER = { pending: 0, sent: 1, delivered: 2, read: 3, failed: -1 };

const ingestStatusUpdate = async ({ account, waMessageId, status }) => {
  const message = await Message.findOne({ where: { waMessageId, whatsappAccountId: account.id } });
  if (!message) return;
  if (message.direction !== 'outbound') return;
  if ((STATUS_ORDER[status] ?? 0) <= (STATUS_ORDER[message.status] ?? 0)) return;

  await message.update({ status });
  emitToCompany(account.companyId, 'message_status', {
    messageId: message.id,
    chatId: message.chatId,
    waMessageId,
    status,
  });
};

module.exports = {
  setIO,
  emitToCompany,
  ingestInboundMessage,
  ingestStatusUpdate,
};
