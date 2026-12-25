const { BmCompany, BmUser } = require('../../models/bulkmail');
const { batchLoadIdentities } = require('../../services/coreIdentity');

const PORTAL = 'bulkmail';

exports.list = async (req, res) => {
  try {
    const companies = await BmCompany.findAll({
      include: [{ model: BmUser, as: 'owner', attributes: ['id', 'coreUserId'] }],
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
    const company = await BmCompany.findByPk(req.params.id, {
      include: [
        { model: BmUser, as: 'owner', attributes: ['id', 'coreUserId'] },
        { model: BmUser, as: 'users', attributes: ['id', 'coreUserId'] },
      ],
    });
    if (!company) return res.status(404).json({ error: 'Company not found' });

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
    const { name, ownerId, plan, maxCampaignsPerDay } = req.body;
    if (!name) return res.status(400).json({ error: 'Name is required' });

    const resolvedOwnerId = ownerId || req.user.id;
    const owner = await BmUser.findByPk(resolvedOwnerId);
    if (!owner) return res.status(404).json({ error: 'Owner user not found' });

    const company = await BmCompany.create({
      name, ownerId: resolvedOwnerId, plan: plan || 'free',
      ...(maxCampaignsPerDay !== undefined && { maxCampaignsPerDay }),
    });
    await owner.update({ companyId: company.id });
    res.status(201).json({ company });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.update = async (req, res) => {
  try {
    const company = await BmCompany.findByPk(req.params.id);
    if (!company) return res.status(404).json({ error: 'Company not found' });

    const { name, plan, maxCampaignsPerDay, isActive } = req.body;
    await company.update({
      ...(name && { name }),
      ...(plan && { plan }),
      ...(maxCampaignsPerDay !== undefined && { maxCampaignsPerDay }),
      ...(isActive !== undefined && { isActive }),
    });
    res.json({ company });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.remove = async (req, res) => {
  try {
    const company = await BmCompany.findByPk(req.params.id);
    if (!company) return res.status(404).json({ error: 'Company not found' });
    await company.update({ isActive: false });
    res.json({ message: 'Company deactivated' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
