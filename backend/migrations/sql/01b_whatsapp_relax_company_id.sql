-- Step 1b of the "Remove the Company concept everywhere" migration (WhatsApp portal).
-- New code (post Step 2 "migrate code") no longer writes companyId on insert, only
-- tenantId. The old companyId columns are kept as a safety net until Step 3
-- (02_whatsapp_drop_company_id.sql), but several are NOT NULL with no default, which
-- would otherwise break every insert. Make them nullable; existing rows already have
-- data from the Step 1 backfill, so this has no effect on anything that reads companyId.
ALTER TABLE campaigns MODIFY companyId INT NULL;
ALTER TABLE chats MODIFY companyId INT NULL;
ALTER TABLE connectionlogs MODIFY companyId INT NULL;
ALTER TABLE contactgroups MODIFY companyId INT NULL;
ALTER TABLE contacts MODIFY companyId INT NULL;
ALTER TABLE messages MODIFY companyId INT NULL;
ALTER TABLE messagetemplates MODIFY companyId INT NULL;
ALTER TABLE whatsappaccounts MODIFY companyId INT NULL;
ALTER TABLE whatsappapikeys MODIFY companyId INT NULL;
