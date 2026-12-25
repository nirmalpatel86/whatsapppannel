const { CoreUser } = require('../models/core');

/**
 * Computes which CoreUser ids a non-super_admin user is allowed to manage: themself
 * plus every descendant found by walking the CoreUser.parentId tree (set when a
 * reseller/admin creates a sub-user, or when someone registers under a referrer).
 * Mirrors utils/scopeHelper.js, but over the shared core identity instead of a
 * single portal's companyId.
 *
 * @param {{ id: number }} currentCoreUser
 * @returns {Promise<number[]>}
 */
async function getVisibleCoreUserIds(currentCoreUser) {
  const all = await CoreUser.findAll({ attributes: ['id', 'parentId'], raw: true });

  const childrenByParentId = new Map();
  for (const u of all) {
    if (u.parentId == null) continue;
    if (!childrenByParentId.has(u.parentId)) childrenByParentId.set(u.parentId, []);
    childrenByParentId.get(u.parentId).push(u);
  }

  const visible = new Set([currentCoreUser.id]);
  const queue = [currentCoreUser.id];
  while (queue.length) {
    const id = queue.shift();
    const children = childrenByParentId.get(id) || [];
    for (const child of children) {
      if (visible.has(child.id)) continue;
      visible.add(child.id);
      queue.push(child.id);
    }
  }

  return [...visible];
}

module.exports = { getVisibleCoreUserIds };
