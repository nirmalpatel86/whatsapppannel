// Helpers shared by every portal's auth controller for working with the common
// (core_panel) identity: finding/creating the one CoreUser behind a phone number and
// granting/checking which portals they can move into.
const crypto = require('crypto');
const { CoreUser, PortalAccess } = require('../models/core');

/**
 * Finds the common CoreUser for a phone number, creating one if this is the person's
 * first account on any portal, and makes sure they have access to `portal`.
 *
 * Used by both self-registration and an admin creating a sub-user in a panel — either
 * way, a new phone number gets a new shared identity, and a phone number that already
 * exists (because the person has an account on another portal) gets linked instead of
 * duplicated, with access to this portal granted on top of whatever they already had.
 */
async function findOrCreateCoreUserForPortal({ name, phone, email, password, role, countryCode, portal, grantedBy, parentId }) {
  let coreUser = await CoreUser.findOne({ where: { phone } });
  let created = false;
  if (!coreUser) {
    coreUser = await CoreUser.create({ name, phone, email: email || null, password, role, countryCode, parentId: parentId || null });
    created = true;
  }

  const [access] = await PortalAccess.findOrCreate({
    where: { userId: coreUser.id, portal },
    defaults: { isActive: true, grantedBy: grantedBy || null, grantedAt: new Date() },
  });
  if (!access.isActive) {
    await access.update({ isActive: true, grantedBy: grantedBy || access.grantedBy, grantedAt: new Date() });
  }

  return { coreUser, created };
}

async function hasPortalAccess(coreUserId, portal) {
  const access = await PortalAccess.findOne({ where: { userId: coreUserId, portal } });
  return !!(access && access.isActive);
}

async function getUserPortals(coreUserId) {
  const rows = await PortalAccess.findAll({
    where: { userId: coreUserId, isActive: true },
    attributes: ['portal'],
  });
  return rows.map(r => r.portal);
}

/**
 * Loads (or, the first time this shared identity is used on a portal, auto-creates) the
 * portal-local profile row + company for a CoreUser — shared by every place that hands out
 * a portal-scoped session: each portal's own login, core login (picks a portal for the
 * person automatically) and switch-portal. Does NOT check PortalAccess — callers must have
 * already confirmed access before calling this.
 */
async function provisionLocalProfile(coreUser, LocalUserModel, LocalCompanyModel) {
  let localUser = await LocalUserModel.findOne({
    where: { coreUserId: coreUser.id },
    include: [{ model: LocalCompanyModel }],
  });
  if (!localUser) {
    localUser = await LocalUserModel.create({
      name: coreUser.name,
      phone: coreUser.phone,
      email: coreUser.email,
      password: crypto.randomBytes(24).toString('hex'),
      role: coreUser.role,
      coreUserId: coreUser.id,
    });
    const company = await LocalCompanyModel.create({
      name: `${coreUser.name}'s Company`,
      ownerId: localUser.id,
    });
    await localUser.update({ companyId: company.id });
    localUser = await LocalUserModel.findByPk(localUser.id, { include: [{ model: LocalCompanyModel }] });
  }
  return localUser;
}

module.exports = { findOrCreateCoreUserForPortal, hasPortalAccess, getUserPortals, provisionLocalProfile };
