require('dotenv').config();

// A guessable/missing JWT secret lets anyone forge a valid token for any user
// (including super_admin) across all three panels — refuse to boot with one.
const WEAK_JWT_SECRETS = new Set([
  'whatsapp_panel_secret_key_change_in_production',
  'your_jwt_secret_change_this',
]);
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32 || WEAK_JWT_SECRETS.has(process.env.JWT_SECRET)) {
  console.error('Refusing to start: JWT_SECRET is missing, a known placeholder, or too short (needs 32+ chars).');
  console.error('Generate one with: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"');
  process.exit(1);
}

const express = require('express');
const http = require('http');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { Server } = require('socket.io');
const path = require('path');
const { sequelize, User, Company } = require('./models');
const jwt = require('jsonwebtoken');
const sessionManager = require('./whatsapp/sessionManager');

// SMS and BulkMail models
const { smsSequelize, SmsUser, SmsCompany } = require('./models/sms');
const { bulkmailSequelize, BmUser, BmCompany } = require('./models/bulkmail');

// Shared core database: Users, PortalAccess, Wallet, Transaction, DeductionRate
const { coreSequelize, CoreUser } = require('./models/core');
const { findOrCreateCoreUserForPortal } = require('./services/coreUserProvisioning');
const { loadIdentity, mergeForAuth } = require('./services/coreIdentity');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
});

// Production runs behind a single reverse proxy (nginx), which sets
// X-Forwarded-For. Without this, Express ignores that header (req.ip is the
// proxy's own address, so every visitor shares one rate-limit bucket) while
// express-rate-limit still throws, having spotted the header unused. Harmless
// with no proxy in front, e.g. local dev — there's no X-Forwarded-For to trust.
app.set('trust proxy', 1);

// Middleware
app.use(helmet({
  // This is a JSON API (not an HTML app), and a CSP tuned for that would need
  // per-route exceptions for the uploads dir and the unsubscribe landing page;
  // skip it rather than risk silently breaking either.
  contentSecurityPolicy: false,
  // Frontend and backend run on different ports/origins, so uploaded media
  // (chat attachments, etc.) must stay loadable cross-origin.
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));
// Bearer-token auth (no cookies) means CORS mainly matters for limiting which
// sites' browser-side JS can call the API directly. Defaults to allow-all to
// avoid breaking existing deployments; set CORS_ORIGIN (comma-separated) to
// lock it down once production frontend origin(s) are known.
const corsOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map(o => o.trim())
  : true;
app.use(cors({ origin: corsOrigins }));
app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 2000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please slow down.' },
}));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Shared core routes (portal switching, cross-portal admin access/rates)
app.use('/api/core', require('./routes/core'));
app.use('/api/core-admin', require('./routes/coreAdmin'));

// WhatsApp Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/companies', require('./routes/companies'));
// Must be registered before /api/whatsapp below — that router's blanket
// `authenticate` middleware would otherwise intercept /api/whatsapp/meta/webhook
// (Meta calls it with no auth header) before Express ever reaches this one.
app.use('/api/whatsapp/meta', require('./routes/metaCloud'));
app.use('/api/whatsapp', require('./routes/whatsapp'));
app.use('/api/chats', require('./routes/chats'));
app.use('/api/contacts', require('./routes/contacts'));
app.use('/api/campaigns', require('./routes/campaigns'));
app.use('/api/templates', require('./routes/templates'));
app.use('/api/wallet', require('./routes/wallet'));
app.use('/api/groups', require('./routes/groups'));
app.use('/api/whatsapp/api-keys', require('./routes/whatsappApiKeys'));
app.use('/api/whatsapp/send-message', require('./routes/whatsappSend'));
app.use('/api/whatsapp/get-balance', require('./routes/whatsappBalance'));
app.use('/api/whatsapp/reports', require('./routes/whatsappReports'));

// SMS Routes
app.use('/api/sms/auth', require('./routes/sms/auth'));
app.use('/api/sms/users', require('./routes/sms/users'));
app.use('/api/sms/companies', require('./routes/sms/companies'));
app.use('/api/sms/routes', require('./routes/sms/routes'));
app.use('/api/sms/sender-ids', require('./routes/sms/senderIds'));
app.use('/api/sms/templates', require('./routes/sms/templates'));
app.use('/api/sms/campaigns', require('./routes/sms/campaigns'));
app.use('/api/sms/contacts', require('./routes/sms/contacts'));
app.use('/api/sms/groups', require('./routes/sms/groups'));
app.use('/api/sms/wallet', require('./routes/sms/wallet'));
app.use('/api/sms/transactions', require('./routes/sms/transactions'));
app.use('/api/sms/api-keys', require('./routes/sms/apiKeys'));
app.use('/api/sms/send-message', require('./routes/sms/send'));
app.use('/api/sms/dlr', require('./routes/sms/dlr'));

// BulkMail Routes
app.use('/api/bulkmail/auth', require('./routes/bulkmail/auth'));
app.use('/api/bulkmail/users', require('./routes/bulkmail/users'));
app.use('/api/bulkmail/companies', require('./routes/bulkmail/companies'));
app.use('/api/bulkmail/smtp', require('./routes/bulkmail/smtp'));
app.use('/api/bulkmail/senders', require('./routes/bulkmail/senders'));
app.use('/api/bulkmail/sender-groups', require('./routes/bulkmail/senderGroups'));
app.use('/api/bulkmail/templates', require('./routes/bulkmail/templates'));
app.use('/api/bulkmail/campaigns', require('./routes/bulkmail/campaigns'));
app.use('/api/bulkmail/contacts', require('./routes/bulkmail/contacts'));
app.use('/api/bulkmail/contact-groups', require('./routes/bulkmail/contactGroups'));
app.use('/api/bulkmail/wallet', require('./routes/bulkmail/wallet'));
app.use('/api/bulkmail/transactions', require('./routes/bulkmail/transactions'));
app.use('/api/bulkmail/reports', require('./routes/bulkmail/reports'));
app.use('/api/bulkmail/plans', require('./routes/bulkmail/plans'));
app.use('/api/bulkmail/api-keys', require('./routes/bulkmail/apiKeys'));
app.use('/api/bulkmail/send-email', require('./routes/bulkmail/send'));
app.use('/api/bulkmail/send', require('./routes/bulkmail/quickSend'));

// WhatsApp Stats endpoint
const { authenticate } = require('./middleware/auth');
const { WhatsappAccount: WA, Contact: ContactModel, Chat: ChatModel, Campaign: CampaignModel, Message: MessageModel } = require('./models');
const walletService = require('./services/walletService');

app.get('/api/stats', authenticate, async (req, res) => {
  try {
    const userId = req.user.id;
    const role = req.user.role;
    const companyId = req.user.companyId;

    let accountFilter, chatFilter, contactFilter, campaignFilter, messageFilter;

    if (role === 'super_admin') {
      accountFilter = { companyId };
      chatFilter = { companyId };
      contactFilter = { companyId };
      campaignFilter = { companyId };
      messageFilter = { companyId };
    } else if (role === 'reseller') {
      accountFilter = { companyId };
      chatFilter = { companyId };
      contactFilter = { companyId };
      campaignFilter = { companyId };
      messageFilter = { companyId };
    } else {
      const userAccountIds = (await WA.findAll({ where: { createdBy: userId }, attributes: ['id'], raw: true })).map(a => a.id);
      accountFilter = { createdBy: userId };
      chatFilter = { whatsappAccountId: { [require('sequelize').Op.in]: userAccountIds } };
      contactFilter = { companyId, id: { [require('sequelize').Op.in]: require('sequelize').literal(`(SELECT DISTINCT contactId FROM chats WHERE whatsappAccountId IN (${userAccountIds.length ? userAccountIds.join(',') : 0}))`) } };
      campaignFilter = { createdBy: userId };
      messageFilter = { whatsappAccountId: { [require('sequelize').Op.in]: userAccountIds } };
    }

    const [accounts, chats, contacts, campaigns, wallet, msgStats] = await Promise.all([
      WA.count({ where: accountFilter }),
      ChatModel.count({ where: chatFilter }),
      ContactModel.count({ where: contactFilter }),
      CampaignModel.count({ where: campaignFilter }),
      walletService.getOrCreateWallet(userId),
      MessageModel.findAll({
        where: messageFilter,
        attributes: [
          [require('sequelize').fn('COUNT', require('sequelize').col('id')), 'total'],
          [require('sequelize').fn('SUM', require('sequelize').literal("CASE WHEN status = 'sent' THEN 1 ELSE 0 END")), 'sent'],
          [require('sequelize').fn('SUM', require('sequelize').literal("CASE WHEN status = 'delivered' THEN 1 ELSE 0 END")), 'delivered'],
          [require('sequelize').fn('SUM', require('sequelize').literal("CASE WHEN status = 'read' THEN 1 ELSE 0 END")), 'readCount'],
          [require('sequelize').fn('SUM', require('sequelize').literal("CASE WHEN status = 'failed' THEN 1 ELSE 0 END")), 'failed'],
          [require('sequelize').fn('SUM', require('sequelize').literal("CASE WHEN direction = 'inbound' THEN 1 ELSE 0 END")), 'inbound'],
          [require('sequelize').fn('SUM', require('sequelize').literal("CASE WHEN direction = 'outbound' THEN 1 ELSE 0 END")), 'outbound'],
        ],
        raw: true,
      }),
    ]);

    const stats = msgStats[0] || {};

    res.json({
      accounts,
      chats,
      contacts,
      campaigns,
      balance: wallet.balance,
      messages: {
        total: parseInt(stats.total) || 0,
        sent: parseInt(stats.sent) || 0,
        delivered: parseInt(stats.delivered) || 0,
        read: parseInt(stats.readCount) || 0,
        failed: parseInt(stats.failed) || 0,
        inbound: parseInt(stats.inbound) || 0,
        outbound: parseInt(stats.outbound) || 0,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// SMS Stats endpoint
const { smsAuthenticate } = require('./middleware/smsAuth');
const { SmsCampaign, SmsCampaignMessage, SmsContact, SmsTemplate } = require('./models/sms');
const { runSmsCampaign } = require('./controllers/sms/smsCampaignController');
const smsWalletService = require('./services/smsWalletService');

app.get('/api/sms/stats', smsAuthenticate, async (req, res) => {
  try {
    const userId = req.user.id;
    const companyId = req.user.companyId;
    const role = req.user.role;

    const companyFilter = (role === 'super_admin' || role === 'reseller') ? { companyId } : { createdBy: userId };
    const contactFilter = { companyId };

    const [campaigns, contacts, templates, wallet, msgStats] = await Promise.all([
      SmsCampaign.count({ where: companyFilter }),
      SmsContact.count({ where: contactFilter }),
      SmsTemplate.count({ where: { companyId } }),
      smsWalletService.getOrCreateWallet(userId),
      SmsCampaignMessage.findAll({
        attributes: [
          [smsSequelize.fn('COUNT', smsSequelize.col('id')), 'total'],
          [smsSequelize.fn('SUM', smsSequelize.literal("CASE WHEN status = 'sent' THEN 1 ELSE 0 END")), 'sent'],
          [smsSequelize.fn('SUM', smsSequelize.literal("CASE WHEN status = 'delivered' THEN 1 ELSE 0 END")), 'delivered'],
          [smsSequelize.fn('SUM', smsSequelize.literal("CASE WHEN status = 'failed' THEN 1 ELSE 0 END")), 'failed'],
          [smsSequelize.fn('SUM', smsSequelize.literal("CASE WHEN status = 'pending' THEN 1 ELSE 0 END")), 'pending'],
        ],
        raw: true,
      }),
    ]);

    const stats = msgStats[0] || {};
    res.json({
      campaigns,
      contacts,
      templates,
      balance: wallet.balance,
      messages: {
        total: parseInt(stats.total) || 0,
        sent: parseInt(stats.sent) || 0,
        delivered: parseInt(stats.delivered) || 0,
        failed: parseInt(stats.failed) || 0,
        pending: parseInt(stats.pending) || 0,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// BulkMail Stats endpoint
const { bmAuthenticate } = require('./middleware/bmAuth');
const { BmCampaign, BmCampaignEmail, BmContact, BmTemplate, BmSender } = require('./models/bulkmail');
const { runEmailCampaign } = require('./controllers/bulkmail/bmCampaignController');
const bmWalletService = require('./services/bmWalletService');

app.get('/api/bulkmail/stats', bmAuthenticate, async (req, res) => {
  try {
    const userId = req.user.id;
    const companyId = req.user.companyId;
    const role = req.user.role;

    const companyFilter = (role === 'super_admin' || role === 'reseller') ? { companyId } : { createdBy: userId };
    const contactFilter = { companyId };

    const [campaigns, contacts, templates, senders, wallet, emailStats] = await Promise.all([
      BmCampaign.count({ where: companyFilter }),
      BmContact.count({ where: contactFilter }),
      BmTemplate.count({ where: { companyId } }),
      BmSender.count({ where: { companyId } }),
      bmWalletService.getOrCreateWallet(userId),
      BmCampaignEmail.findAll({
        attributes: [
          [bulkmailSequelize.fn('COUNT', bulkmailSequelize.col('id')), 'total'],
          [bulkmailSequelize.fn('SUM', bulkmailSequelize.literal("CASE WHEN status = 'sent' THEN 1 ELSE 0 END")), 'sent'],
          [bulkmailSequelize.fn('SUM', bulkmailSequelize.literal("CASE WHEN status = 'delivered' THEN 1 ELSE 0 END")), 'delivered'],
          [bulkmailSequelize.fn('SUM', bulkmailSequelize.literal("CASE WHEN status = 'failed' THEN 1 ELSE 0 END")), 'failed'],
          [bulkmailSequelize.fn('SUM', bulkmailSequelize.literal("CASE WHEN status = 'bounced' THEN 1 ELSE 0 END")), 'bounced'],
          [bulkmailSequelize.fn('SUM', bulkmailSequelize.literal("CASE WHEN isOpened = 1 THEN 1 ELSE 0 END")), 'opened'],
          [bulkmailSequelize.fn('SUM', bulkmailSequelize.literal("CASE WHEN isLinkClicked = 1 THEN 1 ELSE 0 END")), 'clicked'],
        ],
        raw: true,
      }),
    ]);

    const stats = emailStats[0] || {};
    res.json({
      campaigns,
      contacts,
      templates,
      senders,
      balance: wallet.balance,
      emails: {
        total: parseInt(stats.total) || 0,
        sent: parseInt(stats.sent) || 0,
        delivered: parseInt(stats.delivered) || 0,
        failed: parseInt(stats.failed) || 0,
        bounced: parseInt(stats.bounced) || 0,
        opened: parseInt(stats.opened) || 0,
        clicked: parseInt(stats.clicked) || 0,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date() });
});

// Socket.IO auth and room joining
io.use(async (socket, next) => {
  const token = socket.handshake.auth.token;
  if (!token) return next(new Error('Authentication required'));
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findByPk(decoded.id);
    if (!user) return next(new Error('Invalid user'));
    const identity = await loadIdentity(user.coreUserId, 'whatsapp');
    if (!identity) return next(new Error('Invalid user'));
    socket.user = mergeForAuth(user, identity);
    next();
  } catch (err) {
    next(new Error('Invalid token'));
  }
});

io.on('connection', (socket) => {
  const user = socket.user;
  if (user.companyId) {
    socket.join(`company_${user.companyId}`);
  }
  if (user.role === 'super_admin') {
    socket.join('super_admin');
  }
  socket.on('disconnect', () => {});
});

sessionManager.setIO(io);

// Campaign scheduler
const cron = require('node-cron');
const { Campaign } = require('./models');
const { Op } = require('sequelize');
const { cleanupOldUploads } = require('./utils/cleanupUploads');

// Delete WhatsApp chat/campaign media older than UPLOAD_RETENTION_DAYS (default 30) —
// runs once on boot, then daily at 3 AM, so the uploads folder doesn't grow forever.
cleanupOldUploads();
cron.schedule('0 3 * * *', cleanupOldUploads);

// A server restart/crash mid-campaign leaves rows stuck in 'running' with nothing left
// to resume them (they're not 'scheduled', so the minute-cron below never picks them
// back up). Resume them once on boot, picking up right after their last sent message.
(async () => {
  const orphaned = await SmsCampaign.findAll({ where: { status: 'running' } });
  for (const campaign of orphaned) {
    runSmsCampaign(campaign.id).catch(console.error);
  }
})();

cron.schedule('* * * * *', async () => {
  const now = new Date();
  // WhatsApp campaigns
  const waCampaigns = await Campaign.findAll({
    where: { status: 'scheduled', scheduledAt: { [Op.lte]: now } },
  });
  for (const campaign of waCampaigns) {
    await campaign.update({ status: 'running', startedAt: new Date() });
  }

  // SMS campaigns
  const smsCampaigns = await SmsCampaign.findAll({
    where: { status: 'scheduled', scheduledAt: { [Op.lte]: now } },
  });
  for (const campaign of smsCampaigns) {
    await campaign.update({ status: 'running', startedAt: new Date() });
    runSmsCampaign(campaign.id).catch(console.error);
  }

  // BulkMail campaigns
  const bmCampaigns = await BmCampaign.findAll({
    where: { status: 'scheduled', scheduledAt: { [Op.lte]: now } },
  });
  for (const campaign of bmCampaigns) {
    await campaign.update({ status: 'running', startedAt: new Date() });
    runEmailCampaign(campaign.id).catch(console.error);
  }
});

// Start server
const PORT = process.env.PORT || 3001;

const startServer = async () => {
  try {
    // Connect all databases
    await coreSequelize.authenticate();
    console.log('Core database connected');

    await sequelize.authenticate();
    console.log('WhatsApp database connected');

    await smsSequelize.authenticate();
    console.log('SMS database connected');

    await bulkmailSequelize.authenticate();
    console.log('BulkMail database connected');

    // Sync all databases. Even without alter:true, Sequelize's sync() re-issues an
    // ADD/CHANGE UNIQUE statement for every `unique: true` column on EVERY call, existing
    // table or not — MySQL happily creates another uniquely-suffixed duplicate index each
    // time instead of recognizing the constraint already exists. On a server that restarts
    // often (pm2, systemd, nodemon, every crash-loop), that piles up duplicate indexes
    // until MySQL's 64-key-per-table limit is hit and the table can no longer be synced at
    // all (this has already happened once on Users/WhatsappApiKeys/sms_api_keys/etc — see
    // scripts/dedupeIndexes.js). So sync() now only runs against a database with no tables
    // yet (first-ever boot against an empty DB) or when DB_AUTO_ALTER=true is explicitly
    // opted into for local development. Once a database's tables exist, schema changes are
    // applied via backend/scripts/generateSchemaSql.js + `mysql < file.sql`, never sync().
    const autoAlter = process.env.DB_AUTO_ALTER === 'true';

    const syncIfNeeded = async (db, label) => {
      const [tables] = await db.getQueryInterface().showAllTables
        ? [await db.getQueryInterface().showAllTables()]
        : [[]];
      if (autoAlter || tables.length === 0) {
        await db.sync({ alter: autoAlter });
        console.log(`${label} database synced${autoAlter ? ' (alter)' : ' (fresh)'}`);
      } else {
        console.log(`${label} database already provisioned, skipped sync`);
      }
    };

    await syncIfNeeded(coreSequelize, 'Core');
    await syncIfNeeded(sequelize, 'WhatsApp');
    await syncIfNeeded(smsSequelize, 'SMS');
    await syncIfNeeded(bulkmailSequelize, 'BulkMail');

    // Create each portal's default super admin if missing, sharing ONE common identity
    // across all three (same phone => findOrCreateCoreUserForPortal reuses the same
    // CoreUser and just grants this portal's access on top).
    const DEFAULT_ADMIN_PHONE = '9999999999';
    const existingAdmin = await CoreUser.findOne({ where: { email: 'admin@admin.com', role: 'super_admin' } });

    if (!existingAdmin) {
      const { coreUser: waCoreUser } = await findOrCreateCoreUserForPortal({
        name: 'Super Admin', phone: DEFAULT_ADMIN_PHONE, email: 'admin@admin.com',
        password: 'admin123', role: 'super_admin', portal: 'whatsapp',
      });
      const waAdmin = await User.create({ coreUserId: waCoreUser.id });
      const waCompany = await Company.create({ name: 'Admin Company', ownerId: waAdmin.id });
      await waAdmin.update({ companyId: waCompany.id });
      console.log(`WhatsApp default super admin created: ${DEFAULT_ADMIN_PHONE} / admin123`);

      const { coreUser: smsCoreUser } = await findOrCreateCoreUserForPortal({
        name: 'Super Admin', phone: DEFAULT_ADMIN_PHONE,
        password: 'admin123', role: 'super_admin', portal: 'sms',
      });
      const smsAdmin = await SmsUser.create({ coreUserId: smsCoreUser.id });
      const smsCompany = await SmsCompany.create({ name: 'Admin Company', ownerId: smsAdmin.id });
      await smsAdmin.update({ companyId: smsCompany.id });
      console.log(`SMS default super admin created: ${DEFAULT_ADMIN_PHONE} / admin123`);

      const { coreUser: bmCoreUser } = await findOrCreateCoreUserForPortal({
        name: 'Super Admin', phone: DEFAULT_ADMIN_PHONE,
        password: 'admin123', role: 'super_admin', portal: 'bulkmail',
      });
      const bmAdmin = await BmUser.create({ coreUserId: bmCoreUser.id });
      const bmCompany = await BmCompany.create({ name: 'Admin Company', ownerId: bmAdmin.id });
      await bmAdmin.update({ companyId: bmCompany.id });
      console.log(`BulkMail default super admin created: ${DEFAULT_ADMIN_PHONE} / admin123`);
    }

    // Restore WhatsApp sessions
    await sessionManager.restoreSessions();

    server.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
};

startServer();
