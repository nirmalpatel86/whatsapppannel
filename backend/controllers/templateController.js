const { MessageTemplate, WhatsappAccount, User } = require('../models');
const { Op } = require('sequelize');
const { getVisibleTenantIds } = require('../utils/scopeHelper');
const metaCloudProvider = require('../whatsapp/metaCloudProvider');
const { parsePagination, paginated } = require('../utils/pagination');

exports.list = async (req, res) => {
  try {
    const { search } = req.query;
    const tenantId = req.user.role === 'super_admin'
      ? (req.query.tenantId || req.user.tenantId)
      : { [Op.in]: await getVisibleTenantIds(User, req.user) };

    const where = { tenantId };
    if (search) where.name = { [Op.like]: `%${search}%` };

    const pagination = parsePagination(req.query);
    const { rows: templates, count } = await MessageTemplate.findAndCountAll({
      where,
      order: [['createdAt', 'DESC']],
      limit: pagination.limit,
      offset: pagination.offset,
    });
    res.json(paginated(templates, count, pagination));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.create = async (req, res) => {
  try {
    const tenantId = req.user.role === 'super_admin'
      ? (req.body.tenantId || req.user.tenantId)
      : req.user.tenantId;

    const { name, language, category, body, header, footer, buttons, whatsappAccountId } = req.body;
    const template = await MessageTemplate.create({
      tenantId,
      whatsappAccountId: whatsappAccountId || null,
      name,
      language: language || 'en',
      category: category || 'marketing',
      body,
      header,
      footer,
      buttons,
    });
    res.status(201).json({ template });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.update = async (req, res) => {
  try {
    const template = await MessageTemplate.findByPk(req.params.id);
    if (!template) return res.status(404).json({ error: 'Template not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(User, req.user);
      if (!visibleTenantIds.includes(template.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    await template.update(req.body);
    res.json({ template });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.delete = async (req, res) => {
  try {
    const template = await MessageTemplate.findByPk(req.params.id);
    if (!template) return res.status(404).json({ error: 'Template not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(User, req.user);
      if (!visibleTenantIds.includes(template.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    await template.destroy();
    res.json({ message: 'Template deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// Submits a draft template to Meta for approval. Official-number campaigns can only use
// templates whose status comes back 'approved' (see campaignController.js runCampaign).
exports.submit = async (req, res) => {
  try {
    const template = await MessageTemplate.findByPk(req.params.id);
    if (!template) return res.status(404).json({ error: 'Template not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(User, req.user);
      if (!visibleTenantIds.includes(template.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    if (!template.whatsappAccountId) {
      return res.status(400).json({ error: 'Link this template to a WhatsApp account before submitting' });
    }
    const account = await WhatsappAccount.findByPk(template.whatsappAccountId);
    if (!account || account.provider !== 'meta_cloud' || !account.metaWabaId) {
      return res.status(400).json({ error: 'Linked account is not an official (Meta Cloud) WhatsApp number' });
    }

    const components = [{ type: 'BODY', text: template.body }];
    if (template.header) components.push({ type: 'HEADER', format: 'TEXT', text: template.header });
    if (template.footer) components.push({ type: 'FOOTER', text: template.footer });
    if (template.buttons && template.buttons.length) components.push({ type: 'BUTTONS', buttons: template.buttons });

    const result = await metaCloudProvider.createTemplate(account.metaWabaId, {
      name: template.name,
      language: template.language,
      category: template.category,
      components,
    }, account.metaAccessToken);

    await template.update({ metaTemplateId: result.id, status: 'pending' });
    res.json({ template });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// Pulls current approval status for every template on a WABA from Meta and updates any
// local rows that match by name+language (new rows aren't created here — Meta's own
// statuses occasionally lag/differ from what's shown in Business Manager, so this only
// refreshes templates this panel already knows about).
exports.sync = async (req, res) => {
  try {
    const { whatsappAccountId } = req.body;
    const account = await WhatsappAccount.findByPk(whatsappAccountId);
    if (!account) return res.status(404).json({ error: 'Account not found' });
    if (req.user.role !== 'super_admin') {
      const visibleTenantIds = await getVisibleTenantIds(User, req.user);
      if (!visibleTenantIds.includes(account.tenantId)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    if (account.provider !== 'meta_cloud' || !account.metaWabaId) {
      return res.status(400).json({ error: 'Account is not an official (Meta Cloud) WhatsApp number' });
    }

    const metaTemplates = await metaCloudProvider.listTemplates(account.metaWabaId, account.metaAccessToken);
    let updated = 0;
    for (const mt of metaTemplates) {
      const status = String(mt.status || '').toLowerCase();
      const [count] = await MessageTemplate.update(
        { status: ['approved', 'rejected', 'pending'].includes(status) ? status : 'pending', metaTemplateId: mt.id },
        { where: { whatsappAccountId: account.id, name: mt.name, language: mt.language } }
      );
      updated += count;
    }
    res.json({ message: `Synced ${metaTemplates.length} templates from Meta, updated ${updated} local rows`, templates: metaTemplates });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
