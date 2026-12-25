const { Company, User, WhatsappAccount } = require('../models');
const { getVisibleCompanyIds } = require('../utils/scopeHelper');
const { batchLoadIdentities, mergeForResponse } = require('../services/coreIdentity');

const PORTAL = 'whatsapp';

exports.list = async (req, res) => {
  try {
    const companies = await Company.findAll({
      include: [{ model: User, as: 'owner', attributes: ['id', 'coreUserId'] }],
    });
    const plain = companies.map((c) => c.toJSON());
    const identities = await batchLoadIdentities(plain.map((c) => c.owner && c.owner.coreUserId).filter(Boolean), PORTAL);
    const withIdentity = plain.map((c) => {
      if (!c.owner) return c;
      const identity = identities.get(c.owner.coreUserId);
      return { ...c, owner: identity ? { id: c.owner.id, ...identity.fields } : c.owner };
    });
    res.json({ companies: withIdentity });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.get = async (req, res) => {
  try {
    const company = await Company.findByPk(req.params.id, {
      include: [
        { model: User, as: 'owner', attributes: ['id', 'coreUserId'] },
        { model: User, as: 'users', attributes: ['id', 'coreUserId'] },
        { model: WhatsappAccount },
      ],
    });
    if (!company) return res.status(404).json({ error: 'Company not found' });
    if (req.user.role !== 'super_admin') {
      const visibleCompanyIds = await getVisibleCompanyIds(User, req.user);
      if (!visibleCompanyIds.includes(company.id)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    const plain = company.toJSON();
    const coreUserIds = [plain.owner && plain.owner.coreUserId, ...(plain.users || []).map((u) => u.coreUserId)].filter(Boolean);
    const identities = await batchLoadIdentities(coreUserIds, PORTAL);
    if (plain.owner) {
      const identity = identities.get(plain.owner.coreUserId);
      plain.owner = identity ? { id: plain.owner.id, ...identity.fields } : plain.owner;
    }
    if (plain.users) {
      plain.users = plain.users.map((u) => {
        const identity = identities.get(u.coreUserId);
        return identity ? { id: u.id, ...identity.fields } : u;
      });
    }

    res.json({ company: plain });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.create = async (req, res) => {
  try {
    const { name, plan, maxWhatsappAccounts, maxCampaignsPerDay, ownerId } = req.body;
    const company = await Company.create({
      name,
      ownerId: ownerId || req.user.id,
      plan: plan || 'free',
      maxWhatsappAccounts: maxWhatsappAccounts || 2,
      maxCampaignsPerDay: maxCampaignsPerDay || 5,
    });
    if (ownerId) {
      await User.update({ companyId: company.id }, { where: { id: ownerId } });
    }
    res.status(201).json({ company });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.update = async (req, res) => {
  try {
    const company = await Company.findByPk(req.params.id);
    if (!company) return res.status(404).json({ error: 'Company not found' });
    const { name, plan, maxWhatsappAccounts, maxCampaignsPerDay, isActive } = req.body;
    await company.update({
      ...(name && { name }),
      ...(plan && { plan }),
      ...(maxWhatsappAccounts !== undefined && { maxWhatsappAccounts }),
      ...(maxCampaignsPerDay !== undefined && { maxCampaignsPerDay }),
      ...(isActive !== undefined && { isActive }),
    });
    res.json({ company });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
