-- Step 1 of the "Remove the Company concept everywhere" migration, BulkMail portal
-- (phase 3, final — see migrations/sql/01_whatsapp_add_tenant_id.sql for the pattern).
-- Additive only: adds tenantId alongside the existing companyId and backfills it from
-- bm_companies.ownerId. Old code keeps working untouched until the code deploy (step 2).

ALTER TABLE bm_users ADD COLUMN tenantId INT NULL;
ALTER TABLE bm_campaigns ADD COLUMN tenantId INT NULL;
ALTER TABLE bm_contacts ADD COLUMN tenantId INT NULL;
ALTER TABLE bm_contact_groups ADD COLUMN tenantId INT NULL;
ALTER TABLE bm_images ADD COLUMN tenantId INT NULL;
ALTER TABLE bm_impersonation_logs ADD COLUMN tenantId INT NULL;
ALTER TABLE bm_senders ADD COLUMN tenantId INT NULL;
ALTER TABLE bm_sender_groups ADD COLUMN tenantId INT NULL;
ALTER TABLE bm_smtp_servers ADD COLUMN tenantId INT NULL;
ALTER TABLE bm_templates ADD COLUMN tenantId INT NULL;
ALTER TABLE bm_api_keys ADD COLUMN tenantId INT NULL;

UPDATE bm_users t JOIN bm_companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE bm_campaigns t JOIN bm_companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE bm_contacts t JOIN bm_companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE bm_contact_groups t JOIN bm_companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE bm_images t JOIN bm_companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE bm_impersonation_logs t JOIN bm_companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE bm_senders t JOIN bm_companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE bm_sender_groups t JOIN bm_companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE bm_smtp_servers t JOIN bm_companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE bm_templates t JOIN bm_companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;
UPDATE bm_api_keys t JOIN bm_companies c ON t.companyId = c.id SET t.tenantId = c.ownerId;

-- Sanity check: any row where the old companyId had no matching backfill.
SELECT 'bm_users' AS tbl, COUNT(*) AS orphaned FROM bm_users WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'bm_campaigns', COUNT(*) FROM bm_campaigns WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'bm_contacts', COUNT(*) FROM bm_contacts WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'bm_contact_groups', COUNT(*) FROM bm_contact_groups WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'bm_images', COUNT(*) FROM bm_images WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'bm_impersonation_logs', COUNT(*) FROM bm_impersonation_logs WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'bm_senders', COUNT(*) FROM bm_senders WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'bm_sender_groups', COUNT(*) FROM bm_sender_groups WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'bm_smtp_servers', COUNT(*) FROM bm_smtp_servers WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'bm_templates', COUNT(*) FROM bm_templates WHERE companyId IS NOT NULL AND tenantId IS NULL
UNION ALL SELECT 'bm_api_keys', COUNT(*) FROM bm_api_keys WHERE companyId IS NOT NULL AND tenantId IS NULL;
