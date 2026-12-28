const { Op } = require('sequelize');
const ConnectionLog = require('../models/ConnectionLog');

/**
 * Deletes WhatsApp connection history rows older than RETENTION_DAYS (env
 * CONNECTION_LOG_RETENTION_DAYS, default 30). Every connect/disconnect/QR event is logged
 * for the Connection History report — without this it grows forever, so only the last
 * 30 days is kept.
 */
async function cleanupOldConnectionLogs() {
  const retentionDays = parseInt(process.env.CONNECTION_LOG_RETENTION_DAYS) || 30;
  const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);

  const deleted = await ConnectionLog.destroy({ where: { createdAt: { [Op.lt]: cutoff } } });
  if (deleted > 0) {
    console.log(`Connection log cleanup: deleted ${deleted} row(s) older than ${retentionDays} days`);
  }
}

module.exports = { cleanupOldConnectionLogs };
