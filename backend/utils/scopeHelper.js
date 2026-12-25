const { CoreUser } = require('../models/core');

/**
 * Computes which companyIds a non-super_admin user is allowed to see.
 *
 * Every reseller/admin gets their OWN dedicated company when created (see user
 * controllers' `create`), so companies are never shared between sibling resellers.
 * Visibility is therefore the set of companyIds belonging to the user themself plus
 * every descendant they (directly or indirectly) created, found by walking the
 * shared core_panel CoreUser.parentId tree (hierarchy lives only in core — see
 * backend/services/coreIdentity) and mapping each descendant back to their
 * *portal-local* companyId.
 *   - an `admin` see their own users AND resellers, and those resellers' own users
 *   - a `reseller` see only the users they personally created (their own company)
 *   - a plain `user` see only themself (no descendants, so just their own companyId)
 *
 * super_admin is NOT handled here — callers should check `role === 'super_admin'`
 * first and skip filtering entirely (they see everything, across all companies).
 *
 * @param {import('sequelize').Model} LocalUserModel - e.g. User, SmsUser, BmUser
 * @param {{ coreUserId: number, companyId: number|null }} currentUser - merged req.user
 * @returns {Promise<number[]>} companyIds visible to currentUser (always includes their own)
 */
async function getVisibleCompanyIds(LocalUserModel, currentUser) {
  const [localRows, coreRows] = await Promise.all([
    LocalUserModel.findAll({ attributes: ['companyId', 'coreUserId'], raw: true }),
    CoreUser.findAll({ attributes: ['id', 'parentId'], raw: true }),
  ]);

  const localByCoreId = new Map(localRows.filter((r) => r.coreUserId != null).map((r) => [r.coreUserId, r]));

  const childrenByParent = new Map();
  for (const r of coreRows) {
    if (r.parentId == null) continue;
    if (!childrenByParent.has(r.parentId)) childrenByParent.set(r.parentId, []);
    childrenByParent.get(r.parentId).push(r.id);
  }

  const companyIds = new Set();
  if (currentUser.companyId) companyIds.add(currentUser.companyId);

  const queue = [currentUser.coreUserId];
  const visited = new Set(queue);
  while (queue.length) {
    const coreId = queue.shift();
    const children = childrenByParent.get(coreId) || [];
    for (const childCoreId of children) {
      if (visited.has(childCoreId)) continue; // guard against any accidental cycle
      visited.add(childCoreId);
      const localRow = localByCoreId.get(childCoreId);
      if (localRow && localRow.companyId) companyIds.add(localRow.companyId);
      queue.push(childCoreId);
    }
  }

  return [...companyIds];
}

module.exports = { getVisibleCompanyIds };
