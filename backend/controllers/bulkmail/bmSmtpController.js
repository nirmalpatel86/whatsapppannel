const { BmSmtp, BmUser, BmSmtpAssignment } = require('../../models/bulkmail');
const nodemailer = require('nodemailer');
const { Op } = require('sequelize');
const { getVisibleCompanyIds } = require('../../utils/scopeHelper');
const { batchLoadIdentities, mergeForResponse } = require('../../services/coreIdentity');

const PORTAL = 'bulkmail';
const CATEGORIES = ['api', 'quick', 'campaign'];

exports.list = async (req, res) => {
  try {
    const companyId = req.user.role === 'super_admin'
      ? (req.query.companyId || req.user.companyId)
      : { [Op.in]: await getVisibleCompanyIds(BmUser, req.user) };
    const servers = await BmSmtp.findAll({ where: { companyId } });
    res.json({ servers });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.get = async (req, res) => {
  try {
    const server = await BmSmtp.findByPk(req.params.id);
    if (!server) return res.status(404).json({ error: 'SMTP server not found' });
    if (req.user.role !== 'super_admin') {
      const visibleCompanyIds = await getVisibleCompanyIds(BmUser, req.user);
      if (!visibleCompanyIds.includes(server.companyId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    res.json({ server });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.create = async (req, res) => {
  try {
    const companyId = req.user.role === 'super_admin'
      ? (req.body.companyId || req.user.companyId)
      : req.user.companyId;

    const { name, host, port, username, password, secure, userId, type, maxPerHour } = req.body;
    if (!host || !username || !password) {
      return res.status(400).json({ error: 'Host, username and password are required' });
    }

    const server = await BmSmtp.create({
      companyId, name: name || host, host, port: port || 587,
      username, password, secure: secure || 'tls',
      userId: userId || null, type: type || 'general',
      maxPerHour: maxPerHour || 100,
    });
    res.status(201).json({ server });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.update = async (req, res) => {
  try {
    const server = await BmSmtp.findByPk(req.params.id);
    if (!server) return res.status(404).json({ error: 'SMTP server not found' });
    if (req.user.role !== 'super_admin') {
      const visibleCompanyIds = await getVisibleCompanyIds(BmUser, req.user);
      if (!visibleCompanyIds.includes(server.companyId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    const { name, host, port, username, password, secure, userId, type, maxPerHour, isActive } = req.body;
    await server.update({
      ...(name && { name }),
      ...(host && { host }),
      ...(port && { port }),
      ...(username && { username }),
      ...(password && { password }),
      ...(secure && { secure }),
      ...(userId !== undefined && { userId }),
      ...(type && { type }),
      ...(maxPerHour !== undefined && { maxPerHour }),
      ...(isActive !== undefined && { isActive }),
    });
    res.json({ server });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.test = async (req, res) => {
  try {
    const server = await BmSmtp.findByPk(req.params.id);
    if (!server) return res.status(404).json({ error: 'SMTP server not found' });
    if (req.user.role !== 'super_admin') {
      const visibleCompanyIds = await getVisibleCompanyIds(BmUser, req.user);
      if (!visibleCompanyIds.includes(server.companyId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    const transporter = nodemailer.createTransport({
      host: server.host,
      port: server.port,
      secure: server.secure === 'ssl',
      auth: { user: server.username, pass: server.password },
      ...(server.secure === 'tls' && { tls: { rejectUnauthorized: false } }),
    });

    await transporter.verify();
    res.json({ message: 'SMTP connection successful' });
  } catch (err) {
    res.status(400).json({ error: `SMTP test failed: ${err.message}` });
  }
};

exports.remove = async (req, res) => {
  try {
    const server = await BmSmtp.findByPk(req.params.id);
    if (!server) return res.status(404).json({ error: 'SMTP server not found' });
    if (req.user.role !== 'super_admin') {
      const visibleCompanyIds = await getVisibleCompanyIds(BmUser, req.user);
      if (!visibleCompanyIds.includes(server.companyId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    await server.destroy();
    res.json({ message: 'SMTP server deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// Users and SMTP servers an admin/super_admin can grant to each other, plus each user's
// current pool per send category (api/quick/campaign) and their per-hour send limit.
// Scoped the same way as everywhere else: super_admin sees all companies, an admin/reseller
// only sees their own company-tree (getVisibleCompanyIds), so sibling admins never see
// each other's users, resellers or SMTP servers.
exports.listAssignments = async (req, res) => {
  try {
    const companyIds = req.user.role === 'super_admin' ? null : await getVisibleCompanyIds(BmUser, req.user);

    const userWhere = {};
    if (companyIds) userWhere.companyId = { [Op.in]: companyIds };
    const rows = await BmUser.findAll({
      where: userWhere,
      attributes: ['id', 'companyId', 'perHrLimit', 'coreUserId'],
    });
    const identities = await batchLoadIdentities(rows.map((r) => r.coreUserId), PORTAL);
    const users = rows
      .map((r) => {
        const identity = identities.get(r.coreUserId);
        return identity ? mergeForResponse(r, identity) : null;
      })
      .filter((u) => u && ['reseller', 'user'].includes(u.role))
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''));

    const smtpWhere = companyIds ? { companyId: { [Op.in]: companyIds } } : {};
    const servers = await BmSmtp.findAll({
      where: smtpWhere,
      attributes: ['id', 'name', 'host', 'username', 'type', 'isActive'],
      order: [['name', 'ASC']],
    });

    const assignments = users.length
      ? await BmSmtpAssignment.findAll({ where: { userId: { [Op.in]: users.map((u) => u.id) } } })
      : [];
    const byUser = {};
    for (const a of assignments) {
      if (!byUser[a.userId]) byUser[a.userId] = { api: [], quick: [], campaign: [] };
      byUser[a.userId][a.category].push(a.smtpId);
    }

    res.json({
      servers,
      users: users.map((u) => ({
        ...u,
        assignments: byUser[u.id] || { api: [], quick: [], campaign: [] },
      })),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.updateAssignments = async (req, res) => {
  try {
    const { userId, api = [], quick = [], campaign = [], perHrLimit } = req.body;
    if (!userId) return res.status(400).json({ error: 'userId is required' });

    const user = await BmUser.findByPk(userId);
    if (!user) return res.status(404).json({ error: 'User not found' });

    let visibleCompanyIds = null;
    if (req.user.role !== 'super_admin') {
      visibleCompanyIds = await getVisibleCompanyIds(BmUser, req.user);
      if (!visibleCompanyIds.includes(user.companyId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    const byCategory = { api, quick, campaign };
    const allSmtpIds = [...new Set([...api, ...quick, ...campaign].map((id) => Number(id)))];
    if (allSmtpIds.length) {
      const smtpWhere = { id: { [Op.in]: allSmtpIds } };
      if (visibleCompanyIds) smtpWhere.companyId = { [Op.in]: visibleCompanyIds };
      const validServers = await BmSmtp.findAll({ where: smtpWhere, attributes: ['id'] });
      if (validServers.length !== allSmtpIds.length) {
        return res.status(400).json({ error: 'One or more SMTP servers are not accessible' });
      }
    }

    await BmSmtpAssignment.destroy({ where: { userId } });
    const rows = [];
    for (const cat of CATEGORIES) {
      for (const smtpId of byCategory[cat] || []) {
        rows.push({ userId, smtpId: Number(smtpId), category: cat, assignedBy: req.user.id });
      }
    }
    if (rows.length) await BmSmtpAssignment.bulkCreate(rows);

    if (perHrLimit !== undefined && perHrLimit !== '') {
      await user.update({ perHrLimit: parseInt(perHrLimit, 10) || 100 });
    }

    res.json({ message: 'SMTP assignments updated' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
