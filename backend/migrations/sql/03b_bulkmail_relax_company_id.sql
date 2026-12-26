-- Step 1b of the BulkMail phase: new code no longer writes companyId on insert, only
-- tenantId. companyId is kept as a safety net until the contract step, but several
-- columns are NOT NULL with no default, which would otherwise break every insert.
ALTER TABLE bm_api_keys MODIFY companyId INT NULL;
ALTER TABLE bm_campaigns MODIFY companyId INT NULL;
ALTER TABLE bm_contacts MODIFY companyId INT NULL;
ALTER TABLE bm_contact_groups MODIFY companyId INT NULL;
ALTER TABLE bm_images MODIFY companyId INT NULL;
ALTER TABLE bm_senders MODIFY companyId INT NULL;
ALTER TABLE bm_sender_groups MODIFY companyId INT NULL;
ALTER TABLE bm_smtp_servers MODIFY companyId INT NULL;
ALTER TABLE bm_templates MODIFY companyId INT NULL;
