-- Step 1 (expand, non-breaking) of removing the Company concept from the WhatsApp
-- portal: add tenantId next to the existing companyId on every table that has it,
-- and backfill it from companies.ownerId (the local User.id that owns that company).
-- Safe to run against the live DB while the old code is still running -- companyId
-- is left untouched, nothing is dropped. Run `02_whatsapp_drop_company_id.sql` only
-- after the new tenantId-based code is deployed and verified.

ALTER TABLE users ADD COLUMN tenantId INT NULL;
ALTER TABLE campaigns ADD COLUMN tenantId INT NULL;
ALTER TABLE chats ADD COLUMN tenantId INT NULL;
ALTER TABLE connectionlogs ADD COLUMN tenantId INT NULL;
ALTER TABLE contacts ADD COLUMN tenantId INT NULL;
ALTER TABLE contactgroups ADD COLUMN tenantId INT NULL;
ALTER TABLE impersonationlogs ADD COLUMN tenantId INT NULL;
ALTER TABLE messages ADD COLUMN tenantId INT NULL;
ALTER TABLE messagetemplates ADD COLUMN tenantId INT NULL;
ALTER TABLE whatsappaccounts ADD COLUMN tenantId INT NULL;
ALTER TABLE whatsappapikeys ADD COLUMN tenantId INT NULL;

UPDATE users t JOIN companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE campaigns t JOIN companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE chats t JOIN companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE connectionlogs t JOIN companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE contacts t JOIN companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE contactgroups t JOIN companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE impersonationlogs t JOIN companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE messages t JOIN companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE messagetemplates t JOIN companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE whatsappaccounts t JOIN companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE whatsappapikeys t JOIN companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;

-- Sanity check: any row that had a companyId but didn't get a tenantId means its
-- companyId pointed at a company row that no longer exists -- investigate before
-- proceeding to the code-migration step.
SELECT 'users' AS tbl, COUNT(*) AS orphaned FROM users WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'campaigns', COUNT(*) FROM campaigns WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'chats', COUNT(*) FROM chats WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'connectionlogs', COUNT(*) FROM connectionlogs WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'contacts', COUNT(*) FROM contacts WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'contactgroups', COUNT(*) FROM contactgroups WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'impersonationlogs', COUNT(*) FROM impersonationlogs WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'messages', COUNT(*) FROM messages WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'messagetemplates', COUNT(*) FROM messagetemplates WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'whatsappaccounts', COUNT(*) FROM whatsappaccounts WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'whatsappapikeys', COUNT(*) FROM whatsappapikeys WHERE companyId IS NOT NULL AND tenantId IS NULL;
