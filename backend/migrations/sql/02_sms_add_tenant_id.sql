-- Step 1 of the "Remove the Company concept everywhere" migration, SMS portal (phase 2,
-- after WhatsApp — see migrations/sql/01_whatsapp_add_tenant_id.sql for the pattern).
-- Additive only: adds tenantId alongside the existing companyId and backfills it from
-- sms_companies.ownerId. Old code keeps working untouched until the code deploy (step 2).

ALTER TABLE sms_users ADD COLUMN tenantId INT NULL;
ALTER TABLE sms_campaigns ADD COLUMN tenantId INT NULL;
ALTER TABLE sms_contacts ADD COLUMN tenantId INT NULL;
ALTER TABLE sms_contact_groups ADD COLUMN tenantId INT NULL;
ALTER TABLE sms_impersonation_logs ADD COLUMN tenantId INT NULL;
ALTER TABLE sms_sender_ids ADD COLUMN tenantId INT NULL;
ALTER TABLE sms_templates ADD COLUMN tenantId INT NULL;
ALTER TABLE sms_api_keys ADD COLUMN tenantId INT NULL;
ALTER TABLE sms_blocklist ADD COLUMN tenantId INT NULL;

UPDATE sms_users t JOIN sms_companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE sms_campaigns t JOIN sms_companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE sms_contacts t JOIN sms_companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE sms_contact_groups t JOIN sms_companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE sms_impersonation_logs t JOIN sms_companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE sms_sender_ids t JOIN sms_companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE sms_templates t JOIN sms_companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE sms_api_keys t JOIN sms_companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE sms_blocklist t JOIN sms_companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;

-- Sanity check: any row where the old companyId had no matching backfill.
SELECT 'sms_users' AS tbl, COUNT(*) AS orphaned FROM sms_users WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'sms_campaigns', COUNT(*) FROM sms_campaigns WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'sms_contacts', COUNT(*) FROM sms_contacts WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'sms_contact_groups', COUNT(*) FROM sms_contact_groups WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'sms_impersonation_logs', COUNT(*) FROM sms_impersonation_logs WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'sms_sender_ids', COUNT(*) FROM sms_sender_ids WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'sms_templates', COUNT(*) FROM sms_templates WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'sms_api_keys', COUNT(*) FROM sms_api_keys WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'sms_blocklist', COUNT(*) FROM sms_blocklist WHERE companyId IS NOT NULL AND tenantId IS NULL;
