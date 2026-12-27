-- Step 1c (contract) of removing the Company concept from the WhatsApp portal.
-- Run only after 01/01b have been applied, the tenantId-based code has been live
-- and verified, and a fresh backup of leadofy_whatsapp has been taken.
--
-- The Contact model already declares a UNIQUE(tenantId, phone) index
-- (models/Contact.js) that was never created in the DB because DB_AUTO_ALTER=false.
-- Since the code deploy stopped writing companyId on new rows, the old
-- UNIQUE(companyId, phone) index no longer actually enforces per-tenant phone
-- uniqueness (companyId is NULL on new rows). Add the new index before dropping
-- the old one so uniqueness is never unenforced.
ALTER TABLE contacts ADD UNIQUE INDEX contacts_tenant_id_phone (tenantId, phone);

-- Drop FK constraints that reference companies(id).
ALTER TABLE campaigns DROP FOREIGN KEY campaigns_ibfk_1;
ALTER TABLE chats DROP FOREIGN KEY chats_ibfk_1;
ALTER TABLE connectionlogs DROP FOREIGN KEY connectionlogs_ibfk_10;
ALTER TABLE contactgroups DROP FOREIGN KEY contactgroups_ibfk_1;
ALTER TABLE contacts DROP FOREIGN KEY contacts_ibfk_1;
ALTER TABLE messagetemplates DROP FOREIGN KEY messagetemplates_ibfk_1;
ALTER TABLE users DROP FOREIGN KEY users_ibfk_1;
ALTER TABLE whatsappaccounts DROP FOREIGN KEY whatsappaccounts_ibfk_1;
ALTER TABLE whatsappapikeys DROP FOREIGN KEY whatsappapikeys_ibfk_101;

-- Drop the old companyId-based unique index (impersonationlogs/messages never had
-- an FK or a composite index on companyId, just the plain column below).
ALTER TABLE contacts DROP INDEX contacts_company_id_phone;

-- Drop companyId from every table that has it.
ALTER TABLE users DROP COLUMN companyId;
ALTER TABLE campaigns DROP COLUMN companyId;
ALTER TABLE chats DROP COLUMN companyId;
ALTER TABLE connectionlogs DROP COLUMN companyId;
ALTER TABLE contacts DROP COLUMN companyId;
ALTER TABLE contactgroups DROP COLUMN companyId;
ALTER TABLE impersonationlogs DROP COLUMN companyId;
ALTER TABLE messages DROP COLUMN companyId;
ALTER TABLE messagetemplates DROP COLUMN companyId;
ALTER TABLE whatsappaccounts DROP COLUMN companyId;
ALTER TABLE whatsappapikeys DROP COLUMN companyId;

-- Finally, drop the now-unreferenced companies table.
DROP TABLE companies;
