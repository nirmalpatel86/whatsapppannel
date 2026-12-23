const { BmSmtpAssignment, BmSmtp } = require('../models/bulkmail');

// Round-robin cursor per (userId, category), kept in memory. Resets on server restart,
// which only affects send-distribution fairness, not correctness.
const cursors = new Map();

/**
 * Picks which SMTP server a user's email should go out through for a given send category,
 * from the pool an admin/super_admin assigned them (see bmSmtpController assignments).
 * Falls back to `fallbackSmtp` (the sender's own configured SMTP) when the user has no
 * assigned pool for this category, so existing senders keep working unchanged.
 *
 * @param {number} userId
 * @param {'api'|'quick'|'campaign'} category
 * @param {object|null} fallbackSmtp - a BmSmtp instance/plain object, or null
 */
async function resolveSmtp(userId, category, fallbackSmtp = null) {
  if (!userId) return fallbackSmtp;

  const assignments = await BmSmtpAssignment.findAll({
    where: { userId, category },
    include: [{ model: BmSmtp, where: { isActive: true }, required: true }],
  });
  if (!assignments.length) return fallbackSmtp;

  const key = `${userId}:${category}`;
  const idx = (cursors.get(key) || 0) % assignments.length;
  cursors.set(key, idx + 1);
  return assignments[idx].BmSmtp;
}

module.exports = { resolveSmtp };
