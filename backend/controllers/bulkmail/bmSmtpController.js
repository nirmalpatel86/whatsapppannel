const { BmSmtp, BmUser, BmSmtpAssignment } = require('../../models/bulkmail');
const nodemailer = require('nodemailer');
const { Op } = require('sequelize');
const { getVisibleTenantIds } = require('../../utils/scopeHelper');
const { batchLoadIdentities, mergeForResponse } = require('../../services/coreIdentity');
const { parsePagination, paginated } = require('../../utils/pagination');

const PORTAL = 'bulkmail';
const CATEGORIES = ['api', 'quick', 'campaign'];

// super_admin and admin manage SMTP infrastructure platform-wide, so they see (and can
// edit/delete/test) every tenant's servers, not just their own tenant tree — unlike
// resellers/users, who stay scoped to getVisibleTenantIds.
const SEES_ALL_SMTP_ROLES = ['super_admin', 'admin'];

exports.list = async (req, res) => {
  try {
    const { search, type, status, tenantId: tenantFilter } = req.query;
    const where = {};
    if (SEES_ALL_SMTP_ROLES.includes(req.user.role)) {
      if (tenantFilter) where.tenantId = tenantFilter;
    } else {
      where.tenantId = { [Op.in]: await getVisibleTenantIds(BmUser, req.user) };
    }
    if (type) where.type = type;
    if (status) where.isActive = status === 'active';
    if (search) {
      where[Op.or] = [
        { host: { [Op.like]: `%${search}%` } },
        { username: { [Op.like]: `%${search}%` } },
        { userId: { [Op.like]: `%${search}%` } },
      ];
    }

    const pagination = parsePagination(req.query);
    const { rows: servers, count } = await BmSmtp.findAndCountAll({
      where,
      order: [['createdAt', 'DESC']],
      limit: pagination.limit,
      offset: pagination.offset,
    });
    res.json(paginated(servers, count, pagination));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.get = async (req, res) => {
  try {
    const server = await BmSmtp.findByPk(req.params.id);
    if (!server) return res.status(404).json({ error: 'SMTP server not found' });
    if (!SEES_ALL_SMTP_ROLES.includes(req.user.role)) {
      const visibleTenantIds = await getVisibleTenantIds(BmUser, req.user);
      if (!visibleTenantIds.includes(server.tenantId)) {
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
    const tenantId = SEES_ALL_SMTP_ROLES.includes(req.user.role)
      ? (req.body.tenantId || req.user.tenantId)
      : req.user.tenantId;

    const { name, host, port, username, password, secure, userId, type, maxPerHour } = req.body;
    if (!host || !username || !password) {
      return res.status(400).json({ error: 'Host, username and password are required' });
    }

    const server = await BmSmtp.create({
      tenantId, name: name || host, host, port: port || 587,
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
    if (!SEES_ALL_SMTP_ROLES.includes(req.user.role)) {
      const visibleTenantIds = await getVisibleTenantIds(BmUser, req.user);
      if (!visibleTenantIds.includes(server.tenantId)) {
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
    if (!SEES_ALL_SMTP_ROLES.includes(req.user.role)) {
      const visibleTenantIds = await getVisibleTenantIds(BmUser, req.user);
      if (!visibleTenantIds.includes(server.tenantId)) {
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
    if (!SEES_ALL_SMTP_ROLES.includes(req.user.role)) {
      const visibleTenantIds = await getVisibleTenantIds(BmUser, req.user);
      if (!visibleTenantIds.includes(server.tenantId)) {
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
// Scoped the same way as everywhere else: super_admin sees all tenants, an admin/reseller
// only sees their own tenant tree (getVisibleTenantIds), so sibling admins never see
// each other's users, resellers or SMTP servers.
exports.listAssignments = async (req, res) => {
  try {
    const { search, role, tenantId: tenantFilter } = req.query;
    const tenantIds = req.user.role === 'super_admin' ? null : await getVisibleTenantIds(BmUser, req.user);

    const userWhere = {};
    if (tenantIds) userWhere.tenantId = { [Op.in]: tenantIds };
    const rows = await BmUser.findAll({
      where: userWhere,
      attributes: ['id', 'tenantId', 'perHrLimit', 'coreUserId'],
    });
    const identities = await batchLoadIdentities(rows.map((r) => r.coreUserId), PORTAL);
    const allUsers = rows
      .map((r) => {
        const identity = identities.get(r.coreUserId);
        return identity ? mergeForResponse(r, identity) : null;
      })
      .filter((u) => u && ['reseller', 'user'].includes(u.role))
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''));

    const resellers = allUsers.filter((u) => u.role === 'reseller').map((u) => ({ id: u.id, tenantId: u.tenantId, name: u.name }));

    let users = allUsers;
    if (role) users = users.filter((u) => u.role === role);
    if (tenantFilter) users = users.filter((u) => String(u.tenantId) === String(tenantFilter));
    if (search) {
      const q = search.toLowerCase();
      users = users.filter((u) =>
        (u.name || '').toLowerCase().includes(q) ||
        (u.phone || '').includes(q) ||
        (u.email || '').toLowerCase().includes(q));
    }

    const smtpWhere = tenantIds ? { tenantId: { [Op.in]: tenantIds } } : {};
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

    const pagination = parsePagination(req.query);
    const pagedUsers = users.slice(pagination.offset, pagination.offset + pagination.limit);

    res.json({
      ...paginated(pagedUsers.map((u) => ({
        ...u,
        assignments: byUser[u.id] || { api: [], quick: [], campaign: [] },
      })), users.length, pagination),
      servers,
      resellers,
    }); // `rows` holds the current page of users; `servers`/`resellers` are always complete, never paginated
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

    let visibleTenantIds = null;
    if (req.user.role !== 'super_admin') {
      visibleTenantIds = await getVisibleTenantIds(BmUser, req.user);
      if (!visibleTenantIds.includes(user.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    const byCategory = { api, quick, campaign };
    const allSmtpIds = [...new Set([...api, ...quick, ...campaign].map((id) => Number(id)))];
    if (allSmtpIds.length) {
      const smtpWhere = { id: { [Op.in]: allSmtpIds } };
      if (visibleTenantIds) smtpWhere.tenantId = { [Op.in]: visibleTenantIds };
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
