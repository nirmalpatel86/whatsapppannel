const { Chat, Contact, Message, WhatsappAccount, User } = require('../models');
const sessionManager = require('../whatsapp/sessionManager');
const walletService = require('../services/walletService');
const { Op } = require('sequelize');
const path = require('path');
const fs = require('fs');
const { getVisibleCompanyIds } = require('../utils/scopeHelper');

const getMediaType = (mimetype) => {
  if (mimetype.startsWith('image/')) return 'image';
  if (mimetype.startsWith('video/')) return 'video';
  if (mimetype.startsWith('audio/')) return 'audio';
  return 'document';
};

// mediaUrl is stored as "/uploads/<filename>" — deletes the on-disk file it points to, if any.
const deleteMediaFile = (mediaUrl) => {
  if (!mediaUrl) return;
  const filePath = path.join(__dirname, '..', 'uploads', path.basename(mediaUrl));
  fs.unlink(filePath, (err) => {
    if (err && err.code !== 'ENOENT') console.error(`Failed to delete media file ${filePath}:`, err.message);
  });
};

exports.listChats = async (req, res) => {
  try {
    const { whatsappAccountId, search } = req.query;
    const where = {};

    if (req.user.role === 'super_admin') {
      where.companyId = req.query.companyId || req.user.companyId;
    } else if (req.user.role === 'admin' || req.user.role === 'reseller') {
      where.companyId = { [Op.in]: await getVisibleCompanyIds(User, req.user) };
    } else {
      const userAccountIds = (await WhatsappAccount.findAll({ where: { createdBy: req.user.id }, attributes: ['id'], raw: true })).map(a => a.id);
      where.whatsappAccountId = { [Op.in]: userAccountIds };
    }
    if (whatsappAccountId) where.whatsappAccountId = whatsappAccountId;

    const chats = await Chat.findAll({
      where,
      include: [
        {
          model: Contact,
          ...(search ? {
            where: {
              [Op.or]: [
                { name: { [Op.like]: `%${search}%` } },
                { phone: { [Op.like]: `%${search}%` } },
                { pushName: { [Op.like]: `%${search}%` } },
              ],
            },
          } : {}),
        },
        { model: WhatsappAccount, attributes: ['id', 'name', 'phone'] },
      ],
      order: [['lastMessageAt', 'DESC']],
    });
    res.json({ chats });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getMessages = async (req, res) => {
  try {
    const { chatId } = req.params;
    const { page = 1, limit = 50 } = req.query;

    const chat = await Chat.findByPk(chatId);
    if (!chat) return res.status(404).json({ error: 'Chat not found' });

    if (req.user.role !== 'super_admin') {
      const visibleCompanyIds = await getVisibleCompanyIds(User, req.user);
      if (!visibleCompanyIds.includes(chat.companyId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    const messages = await Message.findAndCountAll({
      where: { chatId },
      order: [['timestamp', 'DESC']],
      limit: parseInt(limit),
      offset: (parseInt(page) - 1) * parseInt(limit),
    });

    // Mark as read
    await chat.update({ unreadCount: 0 });

    res.json({
      messages: messages.rows.reverse(),
      total: messages.count,
      page: parseInt(page),
      totalPages: Math.ceil(messages.count / parseInt(limit)),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.sendMessage = async (req, res) => {
  try {
    const { chatId } = req.params;
    const { body, type = 'text', mediaUrl, messageCategory = 'text_only' } = req.body;

    const chat = await Chat.findByPk(chatId, {
      include: [{ model: Contact }, { model: WhatsappAccount }],
    });
    if (!chat) return res.status(404).json({ error: 'Chat not found' });

    if (req.user.role !== 'super_admin') {
      const visibleCompanyIds = await getVisibleCompanyIds(User, req.user);
      if (!visibleCompanyIds.includes(chat.companyId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    // Check balance before sending
    const balanceCheck = await walletService.checkBalance(req.user.id, 1, messageCategory);
    if (!balanceCheck.canSend) {
      return res.status(402).json({
        error: `Insufficient balance. Need ${balanceCheck.costPerMessage.toFixed(4)}, have ${balanceCheck.balance.toFixed(4)}`,
        balance: balanceCheck.balance,
        costPerMessage: balanceCheck.costPerMessage,
      });
    }

    const result = await sessionManager.sendMessage(chat.whatsappAccountId, chat.Contact.phone, {
      type,
      body,
      mediaUrl,
    });

    const message = await Message.create({
      chatId: chat.id,
      whatsappAccountId: chat.whatsappAccountId,
      contactId: chat.contactId,
      companyId: chat.companyId,
      waMessageId: result.key.id,
      direction: 'outbound',
      type,
      body,
      mediaUrl,
      status: 'sent',
      sentBy: req.user.id,
      timestamp: new Date(),
    });

    // Deduct balance after successful send
    const deduction = await walletService.deductForMessage({
      userId: req.user.id,
      messageId: message.id,
      recipientPhone: chat.Contact.phone,
      category: messageCategory,
    });

    await chat.update({
      lastMessage: body || `[${type}]`,
      lastMessageAt: new Date(),
    });

    res.json({ message: message.toJSON(), cost: deduction.cost, balance: deduction.wallet.balance });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.sendNewMessage = async (req, res) => {
  try {
    const { whatsappAccountId, phone, body, type = 'text', mediaUrl, messageCategory = 'text_only' } = req.body;

    const account = await WhatsappAccount.findByPk(whatsappAccountId);
    if (!account) return res.status(404).json({ error: 'WhatsApp account not found' });

    if (req.user.role !== 'super_admin') {
      const visibleCompanyIds = await getVisibleCompanyIds(User, req.user);
      if (!visibleCompanyIds.includes(account.companyId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    // Check balance before sending
    const balanceCheck = await walletService.checkBalance(req.user.id, 1, messageCategory);
    if (!balanceCheck.canSend) {
      return res.status(402).json({
        error: `Insufficient balance. Need ${balanceCheck.costPerMessage.toFixed(4)}, have ${balanceCheck.balance.toFixed(4)}`,
      });
    }

    let [contact] = await Contact.findOrCreate({
      where: { companyId: account.companyId, phone },
      defaults: { name: phone },
    });

    let [chat] = await Chat.findOrCreate({
      where: { contactId: contact.id, whatsappAccountId },
      defaults: { companyId: account.companyId },
    });

    const result = await sessionManager.sendMessage(whatsappAccountId, phone, {
      type,
      body,
      mediaUrl,
    });

    const message = await Message.create({
      chatId: chat.id,
      whatsappAccountId,
      contactId: contact.id,
      companyId: account.companyId,
      waMessageId: result.key.id,
      direction: 'outbound',
      type,
      body,
      mediaUrl,
      status: 'sent',
      sentBy: req.user.id,
      timestamp: new Date(),
    });

    // Deduct balance after successful send
    const deduction = await walletService.deductForMessage({
      userId: req.user.id,
      messageId: message.id,
      recipientPhone: phone,
      category: messageCategory,
    });

    await chat.update({
      lastMessage: body || `[${type}]`,
      lastMessageAt: new Date(),
    });

    res.json({ message: message.toJSON(), chat: chat.toJSON(), cost: deduction.cost, balance: deduction.wallet.balance });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.deleteMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    const message = await Message.findByPk(messageId, { include: [{ model: Chat, include: [{ model: Contact }] }] });
    if (!message) return res.status(404).json({ error: 'Message not found' });

    if (req.user.role !== 'super_admin') {
      const visibleCompanyIds = await getVisibleCompanyIds(User, req.user);
      if (!visibleCompanyIds.includes(message.companyId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    // "Delete for everyone" on WhatsApp only applies to messages we sent ourselves — ask
    // Baileys to revoke it there too, but don't let a failure (session offline, message too
    // old, official/Meta Cloud account) block removing it from our own inbox view.
    let warning = null;
    if (message.direction === 'outbound' && message.Chat?.Contact?.phone) {
      try {
        await sessionManager.deleteMessage(message.whatsappAccountId, message.Chat.Contact.phone, message.waMessageId);
      } catch (err) {
        warning = `Removed here, but could not delete on WhatsApp: ${err.message}`;
      }
    }

    if (message.mediaUrl) deleteMediaFile(message.mediaUrl);
    await message.update({ body: '', mediaUrl: null, isDeleted: true });

    if (message.Chat) {
      const lastMessage = await Message.findOne({
        where: { chatId: message.chatId },
        order: [['timestamp', 'DESC']],
      });
      await message.Chat.update({
        lastMessage: lastMessage ? (lastMessage.isDeleted ? 'This message was deleted' : (lastMessage.body || `[${lastMessage.type}]`)) : '',
      });
    }

    res.json({ message: message.toJSON(), warning });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.editMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    const { body } = req.body;
    if (!body || !body.trim()) return res.status(400).json({ error: 'New message text is required' });

    const message = await Message.findByPk(messageId, { include: [{ model: Chat, include: [{ model: Contact }] }] });
    if (!message) return res.status(404).json({ error: 'Message not found' });

    if (req.user.role !== 'super_admin') {
      const visibleCompanyIds = await getVisibleCompanyIds(User, req.user);
      if (!visibleCompanyIds.includes(message.companyId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    if (message.direction !== 'outbound') {
      return res.status(400).json({ error: 'Only messages you sent can be edited' });
    }
    if (message.isDeleted) {
      return res.status(400).json({ error: 'This message was deleted' });
    }
    if (message.type !== 'text') {
      return res.status(400).json({ error: 'Only text messages can be edited' });
    }
    if (!message.Chat?.Contact?.phone) {
      return res.status(400).json({ error: 'Could not resolve this chat\'s contact' });
    }

    await sessionManager.editMessage(message.whatsappAccountId, message.Chat.Contact.phone, message.waMessageId, body);
    await message.update({ body, isEdited: true });

    const latest = await Message.findOne({ where: { chatId: message.chatId }, order: [['timestamp', 'DESC']] });
    if (latest && latest.id === message.id) {
      await message.Chat.update({ lastMessage: body });
    }

    res.json({ message: message.toJSON() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.clearChat = async (req, res) => {
  try {
    const { chatId } = req.params;
    const chat = await Chat.findByPk(chatId);
    if (!chat) return res.status(404).json({ error: 'Chat not found' });

    if (req.user.role !== 'super_admin') {
      const visibleCompanyIds = await getVisibleCompanyIds(User, req.user);
      if (!visibleCompanyIds.includes(chat.companyId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    const mediaMessages = await Message.findAll({
      where: { chatId, mediaUrl: { [Op.ne]: null } },
      attributes: ['mediaUrl'],
      raw: true,
    });
    mediaMessages.forEach((m) => deleteMediaFile(m.mediaUrl));

    await Message.destroy({ where: { chatId } });
    await chat.update({ lastMessage: '', unreadCount: 0 });

    res.json({ message: 'Chat cleared' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.sendAttachment = async (req, res) => {
  try {
    const { chatId } = req.params;
    const { caption = '' } = req.body;
    const file = req.file;
    if (!file) return res.status(400).json({ error: 'No file uploaded' });

    const chat = await Chat.findByPk(chatId, {
      include: [{ model: Contact }, { model: WhatsappAccount }],
    });
    if (!chat) return res.status(404).json({ error: 'Chat not found' });
    if (req.user.role !== 'super_admin') {
      const visibleCompanyIds = await getVisibleCompanyIds(User, req.user);
      if (!visibleCompanyIds.includes(chat.companyId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    const msgType = getMediaType(file.mimetype);
    const mediaUrl = `/uploads/${file.filename}`;
    const mediaPath = path.join(__dirname, '..', 'uploads', file.filename);

    const balanceCheck = await walletService.checkBalance(req.user.id, 1, 'text_only');
    if (!balanceCheck.canSend) {
      return res.status(402).json({ error: 'Insufficient balance' });
    }

    const content = { type: msgType, body: caption, mediaUrl: mediaPath };
    if (msgType === 'document') {
      content.fileName = file.originalname;
      content.mimetype = file.mimetype;
    }
    const result = await sessionManager.sendMessage(chat.whatsappAccountId, chat.Contact.phone, content);

    const message = await Message.create({
      chatId: chat.id,
      whatsappAccountId: chat.whatsappAccountId,
      contactId: chat.contactId,
      companyId: chat.companyId,
      waMessageId: result.key.id,
      direction: 'outbound',
      type: msgType,
      body: caption,
      mediaUrl,
      status: 'sent',
      sentBy: req.user.id,
      timestamp: new Date(),
    });

    const deduction = await walletService.deductForMessage({
      userId: req.user.id, messageId: message.id,
      recipientPhone: chat.Contact.phone, category: 'text_only',
    });

    await chat.update({ lastMessage: caption || `[${msgType}]`, lastMessageAt: new Date() });
    res.json({ message: message.toJSON(), cost: deduction.cost, balance: deduction.wallet.balance });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.sendNewAttachment = async (req, res) => {
  try {
    const { whatsappAccountId, phone, caption = '' } = req.body;
    const file = req.file;
    if (!file) return res.status(400).json({ error: 'No file uploaded' });

    const account = await WhatsappAccount.findByPk(whatsappAccountId);
    if (!account) return res.status(404).json({ error: 'WhatsApp account not found' });
    if (req.user.role !== 'super_admin') {
      const visibleCompanyIds = await getVisibleCompanyIds(User, req.user);
      if (!visibleCompanyIds.includes(account.companyId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    const balanceCheck = await walletService.checkBalance(req.user.id, 1, 'text_only');
    if (!balanceCheck.canSend) {
      return res.status(402).json({ error: 'Insufficient balance' });
    }

    let [contact] = await Contact.findOrCreate({
      where: { companyId: account.companyId, phone },
      defaults: { name: phone },
    });

    let [chat] = await Chat.findOrCreate({
      where: { contactId: contact.id, whatsappAccountId: parseInt(whatsappAccountId) },
      defaults: { companyId: account.companyId },
    });

    const msgType = getMediaType(file.mimetype);
    const mediaUrl = `/uploads/${file.filename}`;
    const mediaPath = path.join(__dirname, '..', 'uploads', file.filename);

    const content = { type: msgType, body: caption, mediaUrl: mediaPath };
    if (msgType === 'document') {
      content.fileName = file.originalname;
      content.mimetype = file.mimetype;
    }
    const result = await sessionManager.sendMessage(parseInt(whatsappAccountId), phone, content);

    const message = await Message.create({
      chatId: chat.id,
      whatsappAccountId: parseInt(whatsappAccountId),
      contactId: contact.id,
      companyId: account.companyId,
      waMessageId: result.key.id,
      direction: 'outbound',
      type: msgType,
      body: caption,
      mediaUrl,
      status: 'sent',
      sentBy: req.user.id,
      timestamp: new Date(),
    });

    const deduction = await walletService.deductForMessage({
      userId: req.user.id, messageId: message.id,
      recipientPhone: phone, category: 'text_only',
    });

    await chat.update({ lastMessage: caption || `[${msgType}]`, lastMessageAt: new Date() });
    res.json({ message: message.toJSON(), chat: chat.toJSON(), cost: deduction.cost, balance: deduction.wallet.balance });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
