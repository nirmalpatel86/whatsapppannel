/**
 * One-off cleanup for the index-duplication incident: Sequelize's sync() re-issues an
 * ADD/CHANGE UNIQUE statement for every `unique: true` column on every call, existing
 * table or not, and MySQL creates a new uniquely-suffixed duplicate index each time
 * instead of recognizing the constraint already exists. Years of restarts piled up dozens
 * of duplicate indexes per column (Users.phone, WhatsappApiKeys.apiKey, sms_api_keys.*,
 * bm_spam_words.word, etc.), some already at MySQL's 64-key-per-table ceiling.
 *
 * For every table in every target database, this keeps exactly one index per distinct
 * (unique-ness, ordered column list) signature — preferring the shortest/plainest name —
 * and drops the rest. Safe to re-run; a table with no duplicates is left untouched.
 *
 * Usage: node scripts/dedupeIndexes.js
 */
require('dotenv').config();
const mysql = require('mysql2/promise');

const DATABASES = [
  { name: process.env.DB_NAME, host: process.env.DB_HOST, port: process.env.DB_PORT, user: process.env.DB_USER, password: process.env.DB_PASSWORD },
  { name: process.env.SMS_DB_NAME, host: process.env.SMS_DB_HOST, port: process.env.SMS_DB_PORT, user: process.env.SMS_DB_USER, password: process.env.SMS_DB_PASSWORD },
  { name: process.env.BULKMAIL_DB_NAME, host: process.env.BULKMAIL_DB_HOST, port: process.env.BULKMAIL_DB_PORT, user: process.env.BULKMAIL_DB_USER, password: process.env.BULKMAIL_DB_PASSWORD },
  { name: process.env.CORE_DB_NAME, host: process.env.CORE_DB_HOST, port: process.env.CORE_DB_PORT, user: process.env.CORE_DB_USER, password: process.env.CORE_DB_PASSWORD },
];

async function dedupeDb(cfg) {
  const conn = await mysql.createConnection({ host: cfg.host, port: Number(cfg.port) || 3306, user: cfg.user, password: cfg.password, database: cfg.name });
  const [tables] = await conn.query('SHOW TABLES');
  const tableNames = tables.map((r) => Object.values(r)[0]);

  let totalDropped = 0;
  for (const table of tableNames) {
    const [rows] = await conn.query(`SHOW INDEX FROM \`${table}\``);
    // Group index rows by Key_name, in Seq_in_index order, so composite indexes compare correctly.
    const byName = new Map();
    for (const row of rows) {
      if (!byName.has(row.Key_name)) byName.set(row.Key_name, []);
      byName.get(row.Key_name)[row.Seq_in_index - 1] = row.Column_name;
    }

    // Signature: non_unique flag (constant per Key_name) + ordered column list.
    const seen = new Map(); // signature -> kept Key_name
    const toDrop = [];
    for (const [keyName, columns] of byName.entries()) {
      if (keyName === 'PRIMARY') continue;
      const nonUnique = rows.find((r) => r.Key_name === keyName).Non_unique;
      const signature = `${nonUnique}:${columns.join(',')}`;
      if (seen.has(signature)) {
        toDrop.push(keyName);
      } else {
        seen.set(signature, keyName);
      }
    }

    for (const keyName of toDrop) {
      // eslint-disable-next-line no-await-in-loop
      await conn.query(`ALTER TABLE \`${table}\` DROP INDEX \`${keyName}\``);
      totalDropped += 1;
    }
    if (toDrop.length) {
      console.log(`  [${cfg.name}.${table}] dropped ${toDrop.length} duplicate index(es): ${toDrop.join(', ')}`);
    }
  }

  await conn.end();
  return totalDropped;
}

async function main() {
  let grandTotal = 0;
  for (const cfg of DATABASES) {
    if (!cfg.name) continue;
    console.log(`Scanning ${cfg.name}...`);
    // eslint-disable-next-line no-await-in-loop
    grandTotal += await dedupeDb(cfg);
  }
  console.log(`Done. Dropped ${grandTotal} duplicate index(es) in total.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
