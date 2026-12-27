-- Step 3c (contract) of removing the Company concept from the BulkMail portal.
-- Run only after 03/03b have been applied, the tenantId-based code has been live
-- and verified, and a fresh backup of leadofy_bulkmail has been taken.
--
-- BmContact already declares a (non-unique) index on (tenantId, email)
-- (models/bulkmail/BmContact.js) that was never created in the DB because
-- DB_AUTO_ALTER=false; the old (companyId, email) index was non-unique too, so
-- there's no uniqueness regression here, just add the new index for query
-- performance parity before dropping the old one.
ALTER TABLE bm_contacts ADD INDEX bm_contacts_tenant_id_email (tenantId, email);

-- Drop FK constraints that reference bm_companies(id).
ALTER TABLE bm_api_keys DROP FOREIGN KEY bm_api_keys_ibfk_158;
ALTER TABLE bm_campaigns DROP FOREIGN KEY bm_campaigns_ibfk_313;
ALTER TABLE bm_contacts DROP FOREIGN KEY bm_contacts_ibfk_105;
ALTER TABLE bm_contact_groups DROP FOREIGN KEY bm_contact_groups_ibfk_105;
ALTER TABLE bm_images DROP FOREIGN KEY bm_images_ibfk_1;
ALTER TABLE bm_senders DROP FOREIGN KEY bm_senders_ibfk_157;
ALTER TABLE bm_sender_groups DROP FOREIGN KEY bm_sender_groups_ibfk_1;
ALTER TABLE bm_smtp_servers DROP FOREIGN KEY bm_smtp_servers_ibfk_1;
ALTER TABLE bm_templates DROP FOREIGN KEY bm_templates_ibfk_105;
ALTER TABLE bm_users DROP FOREIGN KEY bm_users_ibfk_105;

-- Drop the old companyId-based index (bm_impersonation_logs never had an FK or a
-- composite index on companyId, just the plain column below).
ALTER TABLE bm_contacts DROP INDEX bm_contacts_company_id_email;

-- Drop companyId from every table that has it.
ALTER TABLE bm_users DROP COLUMN companyId;
ALTER TABLE bm_campaigns DROP COLUMN companyId;
ALTER TABLE bm_contacts DROP COLUMN companyId;
ALTER TABLE bm_contact_groups DROP COLUMN companyId;
ALTER TABLE bm_images DROP COLUMN companyId;
ALTER TABLE bm_impersonation_logs DROP COLUMN companyId;
ALTER TABLE bm_senders DROP COLUMN companyId;
ALTER TABLE bm_sender_groups DROP COLUMN companyId;
ALTER TABLE bm_smtp_servers DROP COLUMN companyId;
ALTER TABLE bm_templates DROP COLUMN companyId;
ALTER TABLE bm_api_keys DROP COLUMN companyId;

-- Finally, drop the now-unreferenced bm_companies table.
DROP TABLE bm_companies;
