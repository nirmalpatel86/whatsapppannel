// Helpers shared by every portal's auth controller for working with the common
// (core_panel) identity: finding/creating the one CoreUser behind a phone number and
// granting/checking which portals they can move into.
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
    // CoreUser.email is unique across the whole platform (shared identity, not per-portal),
    // but each portal's own "email already in use" check only looks at its own local table —
    // so a caller can pass an email already claimed by a different phone/CoreUser and get
    // past that check, only to crash here on the DB-level unique constraint with an opaque
    // "Validation error". Check first and fail with a clear message instead.
    if (email) {
      const emailOwner = await CoreUser.findOne({ where: { email } });
      if (emailOwner) {
        const err = new Error('Email already in use by another account');
        err.statusCode = 400;
        throw err;
      }
    }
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
    localUser = await LocalUserModel.create({ coreUserId: coreUser.id });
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
