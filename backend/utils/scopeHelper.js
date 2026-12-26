const { CoreUser } = require('../models/core');

/**
 * Computes which tenantIds (or, for a portal not yet migrated off the old Company
 * table, companyIds) a non-super_admin user is allowed to see.
 *
 * Every reseller/admin is their OWN dedicated tenant when created (tenantId ===
 * their own local id, see user controllers' `create`), so tenants are never shared
 * between sibling resellers. Visibility is therefore the set of tenantIds belonging
 * to the user themself plus every descendant they (directly or indirectly) created,
 * found by walking the shared core_panel CoreUser.parentId tree (hierarchy lives
 * only in core — see backend/services/coreIdentity) and mapping each descendant back
 * to their *portal-local* tenantId.
 *   - an `admin` see their own users AND resellers, and those resellers' own users
 *   - a `reseller` see only the users they personally created (their own tenant)
 *   - a plain `user` see only themself (no descendants, so just their own tenantId)
 *
 * super_admin is NOT handled here — callers should check `role === 'super_admin'`
 * first and skip filtering entirely (they see everything, across all tenants).
 *
 * @param {import('sequelize').Model} LocalUserModel - e.g. User, SmsUser, BmUser
 * @param {{ coreUserId: number }} currentUser - merged req.user
 * @param {string} field - 'tenantId' (new) or 'companyId' (old, pre-migration portals)
 * @returns {Promise<number[]>} ids visible to currentUser (always includes their own)
 */
async function getVisibleIds(LocalUserModel, currentUser, field) {
  const [localRows, coreRows] = await Promise.all([
    LocalUserModel.findAll({ attributes: [field, 'coreUserId'], raw: true }),
    CoreUser.findAll({ attributes: ['id', 'parentId'], raw: true }),
  ]);

  const localByCoreId = new Map(localRows.filter((r) => r.coreUserId != null).map((r) => [r.coreUserId, r]));

  const childrenByParent = new Map();
  for (const r of coreRows) {
    if (r.parentId == null) continue;
    if (!childrenByParent.has(r.parentId)) childrenByParent.set(r.parentId, []);
    childrenByParent.get(r.parentId).push(r.id);
  }

  const ids = new Set();
  if (currentUser[field]) ids.add(currentUser[field]);

  const queue = [currentUser.coreUserId];
  const visited = new Set(queue);
  while (queue.length) {
    const coreId = queue.shift();
    const children = childrenByParent.get(coreId) || [];
    for (const childCoreId of children) {
      if (visited.has(childCoreId)) continue; // guard against any accidental cycle
      visited.add(childCoreId);
      const localRow = localByCoreId.get(childCoreId);
      if (localRow && localRow[field]) ids.add(localRow[field]);
      queue.push(childCoreId);
    }
  }

  return [...ids];
}

// New portals (migrated off the Company table) use this.
const getVisibleTenantIds = (LocalUserModel, currentUser) => getVisibleIds(LocalUserModel, currentUser, 'tenantId');

// TODO: remove once every portal is migrated off companyId/Company (see the
// "Remove the Company concept everywhere" plan) — kept only so SMS/BulkMail
// controllers keep working until their own migration phase.
const getVisibleCompanyIds = (LocalUserModel, currentUser) => getVisibleIds(LocalUserModel, currentUser, 'companyId');

module.exports = { getVisibleTenantIds, getVisibleCompanyIds };
