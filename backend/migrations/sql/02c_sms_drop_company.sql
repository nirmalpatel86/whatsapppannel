-- Step 2c (contract) of removing the Company concept from the SMS portal.
-- Run only after 02/02b have been applied, the tenantId-based code has been live
-- and verified, and a fresh backup of leadofy_sms has been taken.
--
-- SmsContact and SmsBlocklist already declare UNIQUE(tenantId, phone) indexes
-- (models/sms/SmsContact.js, models/sms/SmsBlocklist.js) that were never created
-- in the DB because DB_AUTO_ALTER=false. Since the code deploy stopped writing
-- companyId on new rows, the old UNIQUE(companyId, phone) indexes no longer
-- actually enforce per-tenant phone uniqueness (companyId is NULL on new rows).
-- Add the new indexes before dropping the old ones so uniqueness is never
-- unenforced.
ALTER TABLE sms_contacts ADD UNIQUE INDEX sms_contacts_tenant_id_phone (tenantId, phone);
ALTER TABLE sms_blocklist ADD UNIQUE INDEX sms_blocklist_tenant_id_phone (tenantId, phone);

-- Drop FK constraints that reference sms_companies(id).
ALTER TABLE sms_api_keys DROP FOREIGN KEY sms_api_keys_ibfk_210;
ALTER TABLE sms_blocklist DROP FOREIGN KEY sms_blocklist_ibfk_1;
ALTER TABLE sms_campaigns DROP FOREIGN KEY sms_campaigns_ibfk_261;
ALTER TABLE sms_contacts DROP FOREIGN KEY sms_contacts_ibfk_1;
ALTER TABLE sms_contact_groups DROP FOREIGN KEY sms_contact_groups_ibfk_105;
ALTER TABLE sms_sender_ids DROP FOREIGN KEY sms_sender_ids_ibfk_107;
ALTER TABLE sms_templates DROP FOREIGN KEY sms_templates_ibfk_211;
ALTER TABLE sms_users DROP FOREIGN KEY sms_users_ibfk_107;

-- Drop the old companyId-based unique indexes (sms_impersonation_logs never had
-- an FK or a composite index on companyId, just the plain column below).
ALTER TABLE sms_contacts DROP INDEX sms_contacts_company_id_phone;
ALTER TABLE sms_blocklist DROP INDEX sms_blocklist_company_id_phone;

-- Drop companyId from every table that has it.
ALTER TABLE sms_users DROP COLUMN companyId;
ALTER TABLE sms_campaigns DROP COLUMN companyId;
ALTER TABLE sms_contacts DROP COLUMN companyId;
ALTER TABLE sms_contact_groups DROP COLUMN companyId;
ALTER TABLE sms_impersonation_logs DROP COLUMN companyId;
ALTER TABLE sms_sender_ids DROP COLUMN companyId;
ALTER TABLE sms_templates DROP COLUMN companyId;
ALTER TABLE sms_api_keys DROP COLUMN companyId;
ALTER TABLE sms_blocklist DROP COLUMN companyId;

-- Finally, drop the now-unreferenced sms_companies table.
DROP TABLE sms_companies;
