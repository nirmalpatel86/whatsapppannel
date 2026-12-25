/**
 * One-time data migration: old CodeIgniter BulkMail project ("bulkmail_new" DB) -> new
 * unified panel (bulkmail_panel DB + shared core_panel DB).
 *
 * WHY THIS SCRIPT LOOKS THE WAY IT DOES:
 * - Identity (name/phone/email/password/role/hierarchy) now lives only in the shared
 *   core_panel CoreUser table, not on BmUser — see backend/services/coreIdentity.js and
 *   backend/services/coreUserProvisioning.js. Every migrated tenant gets a CoreUser +
 *   a PortalAccess row for 'bulkmail', plus its BmUser/BmCompany profile row.
 * - `sm_register.user_pass` is not recoverable (hashed), so every migrated account gets a
 *   fresh random temp password. Written to migrations/output/bulkmail-temp-passwords.csv —
 *   share with each user and have them change password after first login. Because identity
 *   is shared across portals, this is the person's login for every portal they have access
 *   to, not just BulkMail.
 * - The old schema has NO role/level column for tenants — only `parent_id`. So: a `sm_register`
 *   row with no resolvable parent becomes a 'reseller' (top-level tenant, gets its own company);
 *   a row whose parent_id matches another migrated row becomes a 'user' under that reseller's
 *   company. `tbl_user` (the CI app's own internal staff/admin accounts) is intentionally NOT
 *   migrated as tenants — it's a different concept (backend staff, not a wallet-owning tenant).
 *   Promote any migrated account to super_admin manually afterwards if needed.
 * - Wallet balance now lives in the shared core_panel Wallet (one balance per person across
 *   all portals, not per-portal). If the person's CoreUser already existed (e.g. migrated by
 *   the SMS migration first, or already signed up on another portal) their wallet is left
 *   untouched — the old BulkMail balance is reported but not added, to avoid double-crediting.
 * - `tbl_smtp` has no owning company in the old schema (it was global). All migrated SMTP
 *   servers are attached to the first migrated company — reassign manually if your old setup
 *   actually had per-reseller SMTP servers.
 * - Campaign history, `sm_balance` ledger entries, coupons, and the email queue are NOT migrated
 *   — they're historical/operational data, not needed for the app to function going forward.
 *
 * SAFE TO RE-RUN: every insert is guarded by an existence check, so retrying after a
 * partial failure (e.g. a data conflict in a later row) will not duplicate anything
 * already created by an earlier attempt. On top of that, every per-row insert across
 * every section (users, SMTP, sender groups, senders, templates, contacts, plans) is
 * wrapped so one bad/incomplete old row (missing SMTP host, etc.) is skipped and logged
 * under the matching report.*Failed array instead of stopping the whole migration.
 *
 * USAGE:
 *   1. Point OLD_BULKMAIL_DB_* (see .env.example) at a database that has the real old data —
 *      either a restored dump, or the live old database directly.
 *   2. Preview first:   DRY_RUN=true node migrations/migrate-bulkmail.js
 *   3. Then run for real: node migrations/migrate-bulkmail.js
 *   4. Check migrations/output/bulkmail-temp-passwords.csv and migrations/output/bulkmail-migration-report.json
 */

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mysql = require('mysql2/promise');

const { CoreUser, Wallet } = require('../models/core');
const { findOrCreateCoreUserForPortal } = require('../services/coreUserProvisioning');
const {
  BmUser, BmCompany,
  BmSmtp, BmSender, BmSenderGroup, BmTemplate,
  BmContact, BmPlan,
} = require('../models/bulkmail');

const DRY_RUN = String(process.env.DRY_RUN).toLowerCase() === 'true';
const OUTPUT_DIR = path.join(__dirname, 'output');
const PORTAL = 'bulkmail';

function genTempPassword() {
  return crypto.randomBytes(9).toString('base64').replace(/[^a-zA-Z0-9]/g, '').slice(0, 10);
}

function cleanPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits : null;
}

function splitEmails(raw) {
  return String(raw || '').split(/[\n,;]+/).map(e => e.trim()).filter(e => e.includes('@'));
}

// Creates (or reuses) the CoreUser + PortalAccess + BmUser + BmCompany + Wallet for one
// migrated tenant. Returns { coreUserId, newUserId, newCompanyId } or null if skipped.
//
// Two data-quality issues the old schema allowed but the new shared-identity schema
// doesn't:
// - Same phone on two different old "accounts" (no unique constraint in sm_register).
//   Login identity is now one CoreUser per phone, so the second account is merged into
//   the first's company instead of failing — its contacts/templates/senders still get
//   attached (via idMap), just under the first account's company rather than a new one.
// - Same email on two different phones. CoreUser.email is unique platform-wide, so the
//   second account can't keep that email — it's dropped (account still migrates, just
//   without an email on file) instead of crashing the whole run.
async function migrateTenant({ name, phone, email, role, parentCoreUserId, businessFields, balance, report, tempPasswords }) {
  if (DRY_RUN) {
    report.usersCreated++;
    if (!businessFields.companyId) report.companiesCreated++;
    return { coreUserId: -1, newUserId: -1, newCompanyId: -1 };
  }

  const existingCore = await CoreUser.findOne({ where: { phone } });
  if (existingCore) {
    const existingBmUser = await BmUser.findOne({ where: { coreUserId: existingCore.id } });
    if (existingBmUser) {
      report.usersSkipped.push({ phone, reason: 'already has a BulkMail profile' });
      return { coreUserId: existingCore.id, newUserId: existingBmUser.id, newCompanyId: existingBmUser.companyId };
    }
  }

  let effectiveEmail = email || null;
  if (effectiveEmail) {
    const emailOwner = await CoreUser.findOne({ where: { email: effectiveEmail } });
    if (emailOwner && emailOwner.phone !== phone) {
      report.emailConflicts = report.emailConflicts || [];
      report.emailConflicts.push({ phone, email: effectiveEmail, emailKeptByPhone: emailOwner.phone });
      effectiveEmail = null;
    }
  }

  const tempPassword = genTempPassword();
  // Creates the CoreUser only if the phone is new; otherwise reuses the existing shared
  // identity and just grants it BulkMail access on top.
  const { coreUser, created } = await findOrCreateCoreUserForPortal({
    name, phone, email: effectiveEmail, password: tempPassword, role,
    portal: PORTAL, parentId: parentCoreUserId || null,
  });
  if (created) {
    tempPasswords.push({ phone, name, role, tempPassword });
  } else {
    report.usersSkipped.push({ phone, reason: 'reusing existing shared identity (from another portal), adding BulkMail access' });
  }

  const bmUser = await BmUser.create({ coreUserId: coreUser.id, ...businessFields });
  // Top-level (reseller) tenants get their own new company; children already carry
  // `companyId: parent.newCompanyId` in businessFields and must NOT get a fresh one.
  let companyId = businessFields.companyId;
  if (!companyId) {
    const company = await BmCompany.create({ name: businessFields.businessName || `${name}'s Company`, ownerId: bmUser.id });
    companyId = company.id;
    await bmUser.update({ companyId });
    report.companiesCreated++;
  }

  const [wallet, walletCreated] = await Wallet.findOrCreate({ where: { userId: coreUser.id }, defaults: { balance } });
  if (!walletCreated && balance) {
    report.walletsNotMigrated = report.walletsNotMigrated || [];
    report.walletsNotMigrated.push({ phone, oldBalance: balance, currentBalance: wallet.balance });
  }

  report.usersCreated++;
  if (walletCreated) report.walletsCreated = (report.walletsCreated || 0) + 1;
  return { coreUserId: coreUser.id, newUserId: bmUser.id, newCompanyId: companyId };
}

async function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const oldConn = await mysql.createConnection({
    host: process.env.OLD_BULKMAIL_DB_HOST || 'localhost',
    port: process.env.OLD_BULKMAIL_DB_PORT || 3306,
    user: process.env.OLD_BULKMAIL_DB_USER || 'root',
    password: process.env.OLD_BULKMAIL_DB_PASSWORD || '',
    database: process.env.OLD_BULKMAIL_DB_NAME || 'bulkmail_new',
  });

  const { bulkmailSequelize } = require('../models/bulkmail');
  await bulkmailSequelize.authenticate();
  console.log(`Connected. DRY_RUN=${DRY_RUN}`);

  const report = {
    companiesCreated: 0, usersCreated: 0, usersSkipped: [],
    smtpCreated: 0, senderGroupsCreated: 0, sendersCreated: 0,
    templatesCreated: 0, contactsCreated: 0, contactsSkipped: 0, plansCreated: 0,
  };
  const tempPasswords = []; // { phone, name, role, tempPassword }

  // ---------- 1. Users, companies, wallets (from sm_register) ----------
  const [registerRows] = await oldConn.query('SELECT * FROM `sm_register`');
  const regIdSet = new Set(registerRows.map(r => String(r.id)));
  const topLevel = registerRows.filter(r => !r.parent_id || !regIdSet.has(String(r.parent_id)) || String(r.parent_id) === String(r.id));
  const children = registerRows.filter(r => r.parent_id && regIdSet.has(String(r.parent_id)) && String(r.parent_id) !== String(r.id));

  // oldId (string) -> { coreUserId, newUserId, newCompanyId }
  const idMap = new Map();

  for (const row of topLevel) {
    const phone = cleanPhone(row.phone) || cleanPhone(row.business_email) /* last-ditch fallback, usually fails */;
    if (!phone) { report.usersSkipped.push({ oldId: row.id, reason: 'no usable phone number' }); continue; }

    const name = row.name || row.business_name || `User ${row.id}`;
    if (DRY_RUN) { console.log(`[DRY RUN] would create top-level reseller: ${name} (${phone})`); }

    try {
      const result = await migrateTenant({
        name, phone, email: row.email || row.business_email || null, role: 'reseller', parentCoreUserId: null,
        businessFields: {
          businessName: row.business_name || null,
          businessEmail: row.business_email || null,
          brand: row.brand || null,
          logo: row.logo || null,
          billingAddress: row.billing_address || null,
          perHrLimit: parseInt(row.per_hr_limit) || 100,
        },
        balance: parseFloat(row.availble_blnce) || 0,
        report, tempPasswords,
      });
      if (result) idMap.set(String(row.id), result);
    } catch (err) {
      report.usersSkipped.push({ oldId: row.id, phone, reason: `failed: ${err.message}` });
    }
  }

  for (const row of children) {
    const parent = idMap.get(String(row.parent_id));
    if (!parent) { report.usersSkipped.push({ oldId: row.id, reason: 'parent not migrated' }); continue; }

    const phone = cleanPhone(row.phone);
    if (!phone) { report.usersSkipped.push({ oldId: row.id, reason: 'no usable phone number' }); continue; }

    const name = row.name || row.business_name || `User ${row.id}`;
    if (DRY_RUN) { console.log(`[DRY RUN] would create child user: ${name} (${phone}) under company ${parent.newCompanyId}`); }

    try {
      const result = await migrateTenant({
        name, phone, email: row.email || row.business_email || null, role: 'user', parentCoreUserId: parent.coreUserId,
        businessFields: {
          companyId: parent.newCompanyId,
          businessName: row.business_name || null,
          perHrLimit: parseInt(row.per_hr_limit) || 100,
        },
        balance: parseFloat(row.availble_blnce) || 0,
        report, tempPasswords,
      });
      if (result) idMap.set(String(row.id), { ...result, newCompanyId: result.newCompanyId || parent.newCompanyId });
    } catch (err) {
      report.usersSkipped.push({ oldId: row.id, phone, reason: `failed: ${err.message}` });
    }
  }

  const firstMigrated = [...idMap.values()][0];

  // ---------- 2. SMTP servers (global in old schema -> attached to first migrated company) ----------
  const oldSmtpIdToNew = new Map();
  report.smtpFailed = [];
  if (firstMigrated) {
    const [smtpRows] = await oldConn.query('SELECT * FROM `tbl_smtp`');
    const SECURE_VALUES = new Set(['none', 'ssl', 'tls']);
    for (const row of smtpRows) {
      if (DRY_RUN) { report.smtpCreated++; continue; }
      if (!row.smtp_host) {
        report.smtpSkipped = (report.smtpSkipped || 0) + 1;
        report.smtpFailed.push({ oldId: row.id, reason: 'no host on old row' });
        continue;
      }
      try {
        const secure = SECURE_VALUES.has(String(row.smtp_secure || '').toLowerCase())
          ? String(row.smtp_secure).toLowerCase() : 'tls';
        const existing = await BmSmtp.findOne({
          where: { companyId: firstMigrated.newCompanyId, host: row.smtp_host, port: parseInt(row.smtp_port) || 587, username: row.smtp_user || '' },
        });
        if (existing) {
          oldSmtpIdToNew.set(String(row.id), existing.id);
          report.smtpSkipped = (report.smtpSkipped || 0) + 1;
          continue;
        }
        const smtp = await BmSmtp.create({
          companyId: firstMigrated.newCompanyId,
          name: `${row.smtp_host || 'SMTP'} (migrated)`,
          host: row.smtp_host,
          port: parseInt(row.smtp_port) || 587,
          username: row.smtp_user || '',
          password: row.smtp_pass || '',
          secure,
        });
        oldSmtpIdToNew.set(String(row.id), smtp.id);
        report.smtpCreated++;
      } catch (err) {
        report.smtpFailed.push({ oldId: row.id, host: row.smtp_host, reason: err.message });
      }
    }
  }

  // ---------- 3. Sender groups ----------
  const oldSenderGroupIdToNew = new Map();
  report.senderGroupsFailed = [];
  const [senderGroupRows] = await oldConn.query('SELECT * FROM `tbl_sender_group`');
  for (const row of senderGroupRows) {
    const owner = idMap.get(String(row.user_id)) || firstMigrated;
    if (!owner) continue;
    if (DRY_RUN) { report.senderGroupsCreated++; continue; }
    try {
      const groupName = row.group_name || `Group ${row.id}`;
      const existing = await BmSenderGroup.findOne({ where: { companyId: owner.newCompanyId, name: groupName } });
      if (existing) {
        oldSenderGroupIdToNew.set(String(row.id), existing.id);
        report.senderGroupsSkipped = (report.senderGroupsSkipped || 0) + 1;
        continue;
      }
      const group = await BmSenderGroup.create({ companyId: owner.newCompanyId, name: groupName });
      oldSenderGroupIdToNew.set(String(row.id), group.id);
      report.senderGroupsCreated++;
    } catch (err) {
      report.senderGroupsFailed.push({ oldId: row.id, reason: err.message });
    }
  }

  // ---------- 4. Senders ----------
  report.sendersFailed = [];
  const [senderRows] = await oldConn.query('SELECT * FROM `sm_sender`');
  for (const row of senderRows) {
    const owner = idMap.get(String(row.user_id)) || firstMigrated;
    if (!owner || !row.email) continue;
    if (DRY_RUN) { report.sendersCreated++; continue; }
    try {
      const existing = await BmSender.findOne({ where: { companyId: owner.newCompanyId, email: row.email } });
      if (existing) { report.sendersSkipped = (report.sendersSkipped || 0) + 1; continue; }
      await BmSender.create({
        companyId: owner.newCompanyId,
        name: row.name || row.email,
        email: row.email,
        replyName: row.reply_name || null,
        replyEmail: row.reply_email || null,
        smtpId: oldSmtpIdToNew.get(String(row.sender_smpt)) || null,
        senderGroupId: oldSenderGroupIdToNew.get(String(row.sender_smpt_grup)) || null,
      });
      report.sendersCreated++;
    } catch (err) {
      report.sendersFailed.push({ oldId: row.id, email: row.email, reason: err.message });
    }
  }

  // ---------- 5. Templates ----------
  report.templatesFailed = [];
  const [templateRows] = await oldConn.query('SELECT * FROM `sm_templates`');
  for (const row of templateRows) {
    const owner = idMap.get(String(row.user_id)) || firstMigrated;
    if (!owner || !row.template) continue;
    if (DRY_RUN) { report.templatesCreated++; continue; }
    try {
      const templateName = row.name || `Template ${row.id}`;
      const existing = await BmTemplate.findOne({ where: { companyId: owner.newCompanyId, name: templateName } });
      if (existing) { report.templatesSkipped = (report.templatesSkipped || 0) + 1; continue; }
      await BmTemplate.create({
        companyId: owner.newCompanyId,
        createdBy: owner.newUserId,
        name: templateName,
        subject: row.name || null,
        body: row.template,
        status: String(row.status) === '1' ? 'active' : 'draft',
      });
      report.templatesCreated++;
    } catch (err) {
      report.templatesFailed.push({ oldId: row.id, reason: err.message });
    }
  }

  // ---------- 6. Contacts (merge sm_contacts + tbl_contacts_list, dedupe by companyId+email) ----------
  const seenContact = new Set(); // `${companyId}:${email}`
  report.contactsFailed = [];

  const [smContactRows] = await oldConn.query('SELECT * FROM `sm_contacts`');
  for (const row of smContactRows) {
    const owner = idMap.get(String(row.user_id)) || firstMigrated;
    if (!owner) continue;
    for (const email of splitEmails(row.emails)) {
      const key = `${owner.newCompanyId}:${email.toLowerCase()}`;
      if (seenContact.has(key)) { report.contactsSkipped++; continue; }
      seenContact.add(key);
      if (DRY_RUN) { report.contactsCreated++; continue; }
      try {
        const existing = await BmContact.findOne({ where: { companyId: owner.newCompanyId, email } });
        if (existing) { report.contactsSkipped++; continue; }
        await BmContact.create({
          companyId: owner.newCompanyId,
          name: row.name || null,
          email,
          companyName: row.company_name || null,
          profession: row.proffesion || null,
          col1: row.col_1 || null, col2: row.col_2 || null, col3: row.col_3 || null,
          col4: row.col_4 || null, col5: row.col_5 || null,
        });
        report.contactsCreated++;
      } catch (err) {
        report.contactsFailed.push({ oldId: row.id, email, reason: err.message });
      }
    }
  }

  const [listContactRows] = await oldConn.query('SELECT * FROM `tbl_contacts_list`');
  for (const row of listContactRows) {
    const owner = idMap.get(String(row.user_id)) || firstMigrated;
    if (!owner || !row.email) continue;
    const key = `${owner.newCompanyId}:${row.email.toLowerCase()}`;
    if (seenContact.has(key)) { report.contactsSkipped++; continue; }
    seenContact.add(key);
    if (DRY_RUN) { report.contactsCreated++; continue; }
    try {
      const existing = await BmContact.findOne({ where: { companyId: owner.newCompanyId, email: row.email } });
      if (existing) { report.contactsSkipped++; continue; }
      await BmContact.create({
        companyId: owner.newCompanyId,
        email: row.email,
        isSubscribed: String(row.subscribe) !== '0',
      });
      report.contactsCreated++;
    } catch (err) {
      report.contactsFailed.push({ oldId: row.id, email: row.email, reason: err.message });
    }
  }

  // ---------- 7. Plans ----------
  report.plansFailed = [];
  const [planRows] = await oldConn.query('SELECT * FROM `tbl_plan_email`');
  for (const row of planRows) {
    if (!row.name) continue;
    if (DRY_RUN) { report.plansCreated++; continue; }
    try {
      const existing = await BmPlan.findOne({ where: { name: row.name } });
      if (existing) continue;
      await BmPlan.create({
        name: row.name,
        emailCount: parseInt(row.email) || 0,
        validityDays: parseInt(row.valid) || 30,
        price: parseFloat(row.price) || 0,
        isActive: String(row.status).toLowerCase() !== 'inactive',
      });
      report.plansCreated++;
    } catch (err) {
      report.plansFailed.push({ oldId: row.id, reason: err.message });
    }
  }

  await oldConn.end();

  fs.writeFileSync(
    path.join(OUTPUT_DIR, 'bulkmail-temp-passwords.csv'),
    'phone,name,role,tempPassword\n' + tempPasswords.map(t => `${t.phone},"${t.name}",${t.role},${t.tempPassword}`).join('\n'),
  );
  fs.writeFileSync(path.join(OUTPUT_DIR, 'bulkmail-migration-report.json'), JSON.stringify(report, null, 2));

  console.log('\n=== BulkMail migration summary ===');
  console.log(report);
  console.log(`\nTemp passwords written to: ${path.join(OUTPUT_DIR, 'bulkmail-temp-passwords.csv')}`);
  console.log(`Full report written to: ${path.join(OUTPUT_DIR, 'bulkmail-migration-report.json')}`);
  if (DRY_RUN) console.log('\nThis was a DRY RUN — nothing was written. Re-run without DRY_RUN=true to apply.');

  process.exit(0);
}

main().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});
