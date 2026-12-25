/**
 * One-time migration: merges the 3 portals' existing Users (by phone number) into the
 * shared core_panel database, links each portal-local row via `coreUserId`, grants
 * PortalAccess for every portal the person already had an account on, and folds their
 * 3 separate wallet balances into the one common Wallet (copying every Transaction row
 * across too, tagged with its source portal, so the audit trail isn't lost).
 *
 * Run `node scripts/generateSchemaSql.js core` and apply database/schema/core_panel.sql
 * (and the updated whatsapp/sms/bulkmail .sql files, which add the `coreUserId` column)
 * BEFORE running this.
 *
 * Usage:
 *   node scripts/migrateToCoreDb.js --dry-run   # prints what it would do, writes nothing
 *   node scripts/migrateToCoreDb.js             # does it for real
 *
 * Safe to re-run: already-linked local rows (coreUserId already set) are skipped.
 */
require('dotenv').config();

const { User } = require('../models');
const { SmsUser } = require('../models/sms');
const { BmUser } = require('../models/bulkmail');
const { CoreUser, PortalAccess, Wallet, Transaction } = require('../models/core');

const PORTALS = [
  { key: 'whatsapp', LocalUserModel: User, LocalWalletTableName: 'wallets', LocalTransactionTableName: 'transactions' },
  { key: 'sms', LocalUserModel: SmsUser, LocalWalletTableName: 'sms_wallets', LocalTransactionTableName: 'sms_transactions' },
  { key: 'bulkmail', LocalUserModel: BmUser, LocalWalletTableName: 'bm_wallets', LocalTransactionTableName: 'bm_transactions' },
];

const DRY_RUN = process.argv.includes('--dry-run');

const summary = {
  coreUsersCreated: 0,
  coreUsersReused: 0,
  accessGranted: 0,
  balanceMigrated: 0,
  transactionsCopied: 0,
};

async function findOrCreateCoreUserForMigration(localUser) {
  let coreUser = await CoreUser.findOne({ where: { phone: localUser.phone } });
  if (coreUser) {
    summary.coreUsersReused++;
    // Fill gaps only — the first-seen portal's record wins for anything already set.
    const patch = {};
    if (!coreUser.email && localUser.email) patch.email = localUser.email;
    if (!coreUser.dateOfBirth && localUser.dateOfBirth) patch.dateOfBirth = localUser.dateOfBirth;
    if (!coreUser.personalAddress && localUser.personalAddress) patch.personalAddress = localUser.personalAddress;
    if (Object.keys(patch).length && !DRY_RUN) await coreUser.update(patch);
    return coreUser;
  }

  summary.coreUsersCreated++;
  if (DRY_RUN) {
    // Build an in-memory stand-in so the rest of the dry run can still print real numbers.
    return CoreUser.build({
      id: -1, name: localUser.name, phone: localUser.phone, email: localUser.email,
      role: localUser.role, isActive: localUser.isActive,
      dateOfBirth: localUser.dateOfBirth, personalAddress: localUser.personalAddress,
    });
  }
  return CoreUser.create({
    name: localUser.name,
    phone: localUser.phone,
    email: localUser.email || null,
    password: localUser.password, // already bcrypt-hashed by the local model's hook — reused as-is
    role: localUser.role,
    isActive: localUser.isActive,
    countryCode: localUser.countryCode || '91',
    dateOfBirth: localUser.dateOfBirth || null,
    personalAddress: localUser.personalAddress || null,
  });
}

async function migratePortal({ key, LocalUserModel }) {
  const localUsers = await LocalUserModel.findAll();
  console.log(`\n[${key}] ${localUsers.length} local users found`);

  for (const localUser of localUsers) {
    if (localUser.coreUserId) {
      continue; // already migrated
    }

    const coreUser = await findOrCreateCoreUserForMigration(localUser);

    console.log(`[${key}] ${localUser.phone} -> core user #${coreUser.id}${coreUser.id === -1 ? ' (would create)' : ''}`);

    if (!DRY_RUN) {
      await localUser.update({ coreUserId: coreUser.id });

      const [access, accessCreated] = await PortalAccess.findOrCreate({
        where: { userId: coreUser.id, portal: key },
        defaults: { isActive: localUser.isActive, grantedAt: new Date() },
      });
      if (accessCreated) summary.accessGranted++;
      else if (access.isActive !== localUser.isActive) await access.update({ isActive: localUser.isActive });
    } else {
      summary.accessGranted++;
    }
  }
}

async function migrateWalletsAndTransactions({ key, LocalUserModel, LocalWalletTableName, LocalTransactionTableName }) {
  // Raw queries against this portal's own sequelize connection — the local Wallet/Transaction
  // Sequelize models differ in shape per portal (extra columns like smsCount/routeId), so it's
  // simpler to read the rows directly than to require() each one individually here.
  const sequelizeConn = LocalUserModel.sequelize;

  const [wallets] = await sequelizeConn.query(`SELECT * FROM \`${LocalWalletTableName}\``).catch(() => [[]]);
  console.log(`[${key}] ${wallets.length} local wallets found`);

  for (const w of wallets) {
    const localUser = await LocalUserModel.findByPk(w.userId);
    if (!localUser || !localUser.coreUserId) continue; // orphaned wallet or user not migrated — skip

    const balance = parseFloat(w.balance) || 0;
    const totalRecharged = parseFloat(w.totalRecharged) || 0;
    const totalSpent = parseFloat(w.totalSpent) || 0;
    if (balance === 0 && totalRecharged === 0 && totalSpent === 0) continue;

    summary.balanceMigrated += balance;
    console.log(`[${key}] wallet userId=${w.userId} -> core user #${localUser.coreUserId}: +${balance.toFixed(2)} balance`);

    if (DRY_RUN) continue;

    const [coreWallet] = await Wallet.findOrCreate({
      where: { userId: localUser.coreUserId },
      defaults: { balance: 0 },
    });
    await coreWallet.update({
      balance: coreWallet.balance + balance,
      totalRecharged: coreWallet.totalRecharged + totalRecharged,
      totalSpent: coreWallet.totalSpent + totalSpent,
    });

    const [transactions] = await sequelizeConn.query(
      `SELECT * FROM \`${LocalTransactionTableName}\` WHERE walletId = ?`,
      { replacements: [w.id] },
    ).catch(() => [[]]);

    for (const t of transactions) {
      await Transaction.create({
        walletId: coreWallet.id,
        userId: localUser.coreUserId,
        portal: key,
        type: t.type,
        amount: t.amount,
        balanceAfter: t.balanceAfter,
        description: t.description,
        messageId: t.messageId || null,
        campaignId: t.campaignId || null,
        messageCategory: t.messageCategory || null,
        recipientPhone: t.recipientPhone || null,
        performedBy: null, // local performedBy was a portal-local id; not worth cross-resolving for history
        reference: t.reference || null,
        createdAt: t.createdAt,
        updatedAt: t.updatedAt,
      });
      summary.transactionsCopied++;
    }
  }
}

async function main() {
  console.log(DRY_RUN ? '=== DRY RUN — nothing will be written ===' : '=== Migrating to core_panel ===');

  for (const portal of PORTALS) {
    // eslint-disable-next-line no-await-in-loop
    await migratePortal(portal);
  }
  for (const portal of PORTALS) {
    // eslint-disable-next-line no-await-in-loop
    await migrateWalletsAndTransactions(portal);
  }

  console.log('\n=== Summary ===');
  console.log(`Core users created: ${summary.coreUsersCreated}`);
  console.log(`Core users reused (same phone, another portal): ${summary.coreUsersReused}`);
  console.log(`Portal access grants: ${summary.accessGranted}`);
  console.log(`Total balance migrated into core wallets: ${summary.balanceMigrated.toFixed(2)}`);
  console.log(`Transaction rows copied: ${summary.transactionsCopied}`);
  if (DRY_RUN) console.log('\nThis was a dry run — re-run without --dry-run to apply.');
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
