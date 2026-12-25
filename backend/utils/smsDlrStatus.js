// Normalizes the many status strings real SMSC/HTTP SMS gateways use in their DLR
// callbacks down to SmsCampaignMessage's own status enum.
const DELIVERED = new Set(['delivered', 'delivrd', 'ack', 'success', 'd']);
const EXPIRED = new Set(['expired', 'expird', 'exp']);
const REJECTED = new Set(['rejected', 'rejectd', 'reject', 'blocked', 'dnd']);
// Everything else (undeliv, failed, nack, error, timeout, ...) maps to 'failed'.

function normalizeDlrStatus(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (DELIVERED.has(s)) return 'delivered';
  if (EXPIRED.has(s)) return 'expired';
  if (REJECTED.has(s)) return 'rejected';
  return 'failed';
}

module.exports = { normalizeDlrStatus };
