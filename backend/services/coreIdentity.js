// Shared identity helpers for every portal's local user row. Local Users/sms_users/
// bm_users tables only keep their tenant/company link, coreUserId and their own
// portal-specific business fields — all identity (name/phone/email/password/role/
// hierarchy/active) lives solely in the core_panel CoreUser + PortalAccess, fetched here.
const { CoreUser, PortalAccess } = require('../models/core');

function identityFields(coreUser, portalAccess) {
  return {
    name: coreUser.name,
    phone: coreUser.phone,
    email: coreUser.email,
    role: coreUser.role,
    parentId: coreUser.parentId,
    dateOfBirth: coreUser.dateOfBirth,
    personalAddress: coreUser.personalAddress,
    countryCode: coreUser.countryCode,
    isActive: portalAccess ? portalAccess.isActive : false,
  };
}

async function loadIdentity(coreUserId, portal) {
  if (!coreUserId) return null;
  const coreUser = await CoreUser.findByPk(coreUserId);
  if (!coreUser) return null;
  const portalAccess = await PortalAccess.findOne({ where: { userId: coreUserId, portal } });
  return { coreUser, portalAccess, fields: identityFields(coreUser, portalAccess) };
}

// Auth middleware: mutate the live Sequelize instance in place (in-memory only,
// never persisted) so req.user.role / req.user.name / etc. read naturally and
// req.user.update({ ...local-only fields }) still works unchanged.
function mergeForAuth(localUser, identity) {
  Object.assign(localUser, identity.fields);
  return localUser;
}

// API responses: localUser.toJSON() (tenantId/companyId, portal-specific fields,
// coreUserId) plus identity fields layered on top.
function mergeForResponse(localUser, identity) {
  return { ...localUser.toJSON(), ...identity.fields };
}

async function batchLoadIdentities(coreUserIds, portal) {
  const ids = [...new Set(coreUserIds.filter(Boolean))];
  const [coreUsers, portalAccesses] = await Promise.all([
    CoreUser.findAll({ where: { id: ids } }),
    PortalAccess.findAll({ where: { userId: ids, portal } }),
  ]);
  const paByUser = new Map(portalAccesses.map((pa) => [pa.userId, pa]));
  const map = new Map();
  for (const cu of coreUsers) {
    map.set(cu.id, { coreUser: cu, portalAccess: paByUser.get(cu.id), fields: identityFields(cu, paByUser.get(cu.id)) });
  }
  return map; // keyed by coreUserId
}

async function setPortalActive(coreUserId, portal, isActive) {
  const [access] = await PortalAccess.findOrCreate({ where: { userId: coreUserId, portal }, defaults: { isActive } });
  if (access.isActive !== isActive) await access.update({ isActive });
  return access;
}

module.exports = { identityFields, loadIdentity, mergeForAuth, mergeForResponse, batchLoadIdentities, setPortalActive };
