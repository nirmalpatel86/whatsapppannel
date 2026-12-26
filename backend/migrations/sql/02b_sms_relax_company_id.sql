-- Step 1b of the SMS phase: new code no longer writes companyId on insert, only
-- tenantId. companyId is kept as a safety net until the contract step, but several
-- columns are NOT NULL with no default, which would otherwise break every insert.
ALTER TABLE sms_api_keys MODIFY companyId INT NULL;
ALTER TABLE sms_blocklist MODIFY companyId INT NULL;
ALTER TABLE sms_campaigns MODIFY companyId INT NULL;
ALTER TABLE sms_contacts MODIFY companyId INT NULL;
ALTER TABLE sms_contact_groups MODIFY companyId INT NULL;
ALTER TABLE sms_sender_ids MODIFY companyId INT NULL;
ALTER TABLE sms_templates MODIFY companyId INT NULL;
