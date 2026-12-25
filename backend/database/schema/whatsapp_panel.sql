-- Schema for leadofy_whatsapp -- generated from Sequelize models by scripts/generateSchemaSql.js
-- Generated 2026-12-25T12:24:48.657Z
-- Apply with: mysql -u USER -p leadofy_whatsapp < database/schema/whatsapp_panel.sql
-- Re-run the generator (not sequelize.sync({ alter: true })) whenever models change.

CREATE DATABASE IF NOT EXISTS `leadofy_whatsapp`;
USE `leadofy_whatsapp`;

CREATE TABLE IF NOT EXISTS `users` (`id` INTEGER auto_increment , `companyId` INTEGER, `maxWhatsappAccounts` INTEGER DEFAULT 1, `whatsappProviderAccess` ENUM('baileys', 'official', 'both') DEFAULT 'baileys', `maxUsers` INTEGER DEFAULT 0, `coreUserId` INTEGER, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL, PRIMARY KEY (`id`)) ENGINE=InnoDB;

ALTER TABLE `users` ADD INDEX `users_core_user_id` (`coreUserId`);

CREATE TABLE IF NOT EXISTS `companies` (`id` INTEGER auto_increment , `name` VARCHAR(255) NOT NULL, `ownerId` INTEGER NOT NULL, `plan` ENUM('free', 'basic', 'pro', 'enterprise') DEFAULT 'free', `maxWhatsappAccounts` INTEGER DEFAULT 2, `maxCampaignsPerDay` INTEGER DEFAULT 5, `isActive` TINYINT(1) DEFAULT true, `metaBusinessId` VARCHAR(255), `metaAccessToken` TEXT, `metaWebhookSecret` VARCHAR(255), `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL, PRIMARY KEY (`id`)) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `whatsappaccounts` (`id` INTEGER auto_increment , `companyId` INTEGER NOT NULL, `createdBy` INTEGER, `name` VARCHAR(255) NOT NULL, `phone` VARCHAR(255), `status` ENUM('disconnected', 'connecting', 'connected', 'qr_pending') DEFAULT 'disconnected', `sessionData` LONGTEXT, `metaPhoneNumberId` VARCHAR(255), `metaWabaId` VARCHAR(255), `provider` ENUM('baileys', 'meta_cloud') DEFAULT 'baileys', `metaAppId` VARCHAR(255), `metaAppSecret` VARCHAR(255), `metaAccessToken` TEXT, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL, PRIMARY KEY (`id`)) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `contacts` (`id` INTEGER auto_increment , `companyId` INTEGER NOT NULL, `phone` VARCHAR(255) NOT NULL, `name` VARCHAR(255), `firstName` VARCHAR(255), `lastName` VARCHAR(255), `alternateMobile` VARCHAR(255), `email` VARCHAR(255), `profession` VARCHAR(255), `contactType` VARCHAR(255), `dateOfBirth` DATE, `anniversary` DATE, `state` VARCHAR(255), `city` VARCHAR(255), `address` TEXT, `pushName` VARCHAR(255), `profilePicUrl` TEXT, `isBlocked` TINYINT(1) DEFAULT false, `tags` JSON, `lastMessageAt` DATETIME, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL, PRIMARY KEY (`id`)) ENGINE=InnoDB;

ALTER TABLE `contacts` ADD UNIQUE INDEX `contacts_company_id_phone` (`companyId`, `phone`);

CREATE TABLE IF NOT EXISTS `chats` (`id` INTEGER auto_increment , `companyId` INTEGER NOT NULL, `contactId` INTEGER NOT NULL, `whatsappAccountId` INTEGER NOT NULL, `lastMessage` TEXT, `lastMessageAt` DATETIME, `unreadCount` INTEGER DEFAULT 0, `isArchived` TINYINT(1) DEFAULT false, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL, PRIMARY KEY (`id`)) ENGINE=InnoDB;

ALTER TABLE `chats` ADD UNIQUE INDEX `chats_contact_id_whatsapp_account_id` (`contactId`, `whatsappAccountId`);

CREATE TABLE IF NOT EXISTS `messages` (`id` INTEGER auto_increment , `chatId` INTEGER NOT NULL, `whatsappAccountId` INTEGER NOT NULL, `contactId` INTEGER NOT NULL, `companyId` INTEGER NOT NULL, `waMessageId` VARCHAR(255), `direction` ENUM('inbound', 'outbound') NOT NULL, `type` ENUM('text', 'image', 'video', 'audio', 'document', 'sticker', 'location', 'template') DEFAULT 'text', `body` TEXT, `mediaUrl` TEXT, `mediaType` VARCHAR(255), `status` ENUM('pending', 'sent', 'delivered', 'read', 'failed') DEFAULT 'pending', `sentBy` INTEGER, `timestamp` DATETIME, `isDeleted` TINYINT(1) DEFAULT false, `isEdited` TINYINT(1) DEFAULT false, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL, PRIMARY KEY (`id`)) ENGINE=InnoDB;

ALTER TABLE `messages` ADD INDEX `messages_chat_id` (`chatId`);

ALTER TABLE `messages` ADD INDEX `messages_wa_message_id` (`waMessageId`);

CREATE TABLE IF NOT EXISTS `campaigns` (`id` INTEGER auto_increment , `companyId` INTEGER NOT NULL, `whatsappAccountId` INTEGER NOT NULL, `createdBy` INTEGER NOT NULL, `name` VARCHAR(255) NOT NULL, `status` ENUM('draft', 'scheduled', 'running', 'paused', 'completed', 'failed') DEFAULT 'draft', `type` ENUM('text', 'image', 'template') DEFAULT 'text', `messageBody` TEXT, `mediaUrl` TEXT, `templateName` VARCHAR(255), `templateLanguage` VARCHAR(255), `templateParams` JSON, `recipients` JSON NOT NULL, `totalRecipients` INTEGER DEFAULT 0, `sentCount` INTEGER DEFAULT 0, `failedCount` INTEGER DEFAULT 0, `deliveredCount` INTEGER DEFAULT 0, `scheduledAt` DATETIME, `startedAt` DATETIME, `completedAt` DATETIME, `delayBetweenMessages` INTEGER DEFAULT 3000, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL, PRIMARY KEY (`id`)) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `messagetemplates` (`id` INTEGER auto_increment , `companyId` INTEGER NOT NULL, `whatsappAccountId` INTEGER, `name` VARCHAR(255) NOT NULL, `language` VARCHAR(255) DEFAULT 'en', `category` ENUM('marketing', 'utility', 'authentication') DEFAULT 'marketing', `body` TEXT NOT NULL, `header` TEXT, `footer` TEXT, `buttons` JSON, `status` ENUM('draft', 'pending', 'approved', 'rejected') DEFAULT 'draft', `metaTemplateId` VARCHAR(255), `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL, PRIMARY KEY (`id`)) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `contactgroups` (`id` INTEGER auto_increment , `companyId` INTEGER NOT NULL, `name` VARCHAR(255) NOT NULL, `description` VARCHAR(255), `createdBy` INTEGER NOT NULL, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL, PRIMARY KEY (`id`)) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `contactgroupmembers` (`id` INTEGER auto_increment , `groupId` INTEGER NOT NULL, `contactId` INTEGER NOT NULL, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL, UNIQUE `contactgroupmembers_contactId_groupId_unique` (`groupId`, `contactId`), PRIMARY KEY (`id`)) ENGINE=InnoDB;

ALTER TABLE `contactgroupmembers` ADD UNIQUE INDEX `contactgroupmembers_group_id_contact_id` (`groupId`, `contactId`);

CREATE TABLE IF NOT EXISTS `whatsappapikeys` (`id` INTEGER auto_increment , `userId` INTEGER NOT NULL, `companyId` INTEGER NOT NULL, `whatsappAccountId` INTEGER, `name` VARCHAR(255) NOT NULL, `apiKey` VARCHAR(64) NOT NULL UNIQUE, `isActive` TINYINT(1) DEFAULT true, `lastUsedAt` DATETIME, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL, PRIMARY KEY (`id`)) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `connectionlogs` (`id` INTEGER auto_increment , `whatsappAccountId` INTEGER NOT NULL, `companyId` INTEGER NOT NULL, `event` ENUM('connecting', 'qr_pending', 'connected', 'disconnected') NOT NULL, `phone` VARCHAR(255), `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL, PRIMARY KEY (`id`)) ENGINE=InnoDB;

ALTER TABLE `connectionlogs` ADD INDEX `connectionlogs_whatsapp_account_id` (`whatsappAccountId`);

CREATE TABLE IF NOT EXISTS `impersonationlogs` (`id` INTEGER auto_increment , `actorId` INTEGER NOT NULL, `actorRole` VARCHAR(255) NOT NULL, `targetUserId` INTEGER NOT NULL, `companyId` INTEGER, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL, PRIMARY KEY (`id`)) ENGINE=InnoDB;

ALTER TABLE `users` ADD FOREIGN KEY (`companyId`) REFERENCES `companies` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `users` CHANGE `maxWhatsappAccounts` `maxWhatsappAccounts` INTEGER DEFAULT 1;

ALTER TABLE `users` CHANGE `whatsappProviderAccess` `whatsappProviderAccess` ENUM('baileys', 'official', 'both') DEFAULT 'baileys';

ALTER TABLE `users` CHANGE `maxUsers` `maxUsers` INTEGER DEFAULT 0;

ALTER TABLE `users` CHANGE `coreUserId` `coreUserId` INTEGER;

ALTER TABLE `users` CHANGE `createdAt` `createdAt` DATETIME NOT NULL;

ALTER TABLE `users` CHANGE `updatedAt` `updatedAt` DATETIME NOT NULL;

ALTER TABLE `companies` CHANGE `name` `name` VARCHAR(255) NOT NULL;

ALTER TABLE `companies` ADD FOREIGN KEY (`ownerId`) REFERENCES `users` (`id`) ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE `companies` CHANGE `plan` `plan` ENUM('free', 'basic', 'pro', 'enterprise') DEFAULT 'free';

ALTER TABLE `companies` CHANGE `maxWhatsappAccounts` `maxWhatsappAccounts` INTEGER DEFAULT 2;

ALTER TABLE `companies` CHANGE `maxCampaignsPerDay` `maxCampaignsPerDay` INTEGER DEFAULT 5;

ALTER TABLE `companies` CHANGE `isActive` `isActive` TINYINT(1) DEFAULT true;

ALTER TABLE `companies` CHANGE `metaBusinessId` `metaBusinessId` VARCHAR(255);

ALTER TABLE `companies` CHANGE `metaAccessToken` `metaAccessToken` TEXT;

ALTER TABLE `companies` CHANGE `metaWebhookSecret` `metaWebhookSecret` VARCHAR(255);

ALTER TABLE `companies` CHANGE `createdAt` `createdAt` DATETIME NOT NULL;

ALTER TABLE `companies` CHANGE `updatedAt` `updatedAt` DATETIME NOT NULL;

ALTER TABLE `whatsappaccounts` ADD FOREIGN KEY (`companyId`) REFERENCES `companies` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `whatsappaccounts` ADD FOREIGN KEY (`createdBy`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `whatsappaccounts` CHANGE `name` `name` VARCHAR(255) NOT NULL;

ALTER TABLE `whatsappaccounts` CHANGE `phone` `phone` VARCHAR(255);

ALTER TABLE `whatsappaccounts` CHANGE `status` `status` ENUM('disconnected', 'connecting', 'connected', 'qr_pending') DEFAULT 'disconnected';

ALTER TABLE `whatsappaccounts` CHANGE `sessionData` `sessionData` LONGTEXT;

ALTER TABLE `whatsappaccounts` CHANGE `metaPhoneNumberId` `metaPhoneNumberId` VARCHAR(255);

ALTER TABLE `whatsappaccounts` CHANGE `metaWabaId` `metaWabaId` VARCHAR(255);

ALTER TABLE `whatsappaccounts` CHANGE `provider` `provider` ENUM('baileys', 'meta_cloud') DEFAULT 'baileys';

ALTER TABLE `whatsappaccounts` CHANGE `metaAppId` `metaAppId` VARCHAR(255);

ALTER TABLE `whatsappaccounts` CHANGE `metaAppSecret` `metaAppSecret` VARCHAR(255);

ALTER TABLE `whatsappaccounts` CHANGE `metaAccessToken` `metaAccessToken` TEXT;

ALTER TABLE `whatsappaccounts` CHANGE `createdAt` `createdAt` DATETIME NOT NULL;

ALTER TABLE `whatsappaccounts` CHANGE `updatedAt` `updatedAt` DATETIME NOT NULL;

ALTER TABLE `contacts` ADD FOREIGN KEY (`companyId`) REFERENCES `companies` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `contacts` CHANGE `phone` `phone` VARCHAR(255) NOT NULL;

ALTER TABLE `contacts` CHANGE `name` `name` VARCHAR(255);

ALTER TABLE `contacts` CHANGE `firstName` `firstName` VARCHAR(255);

ALTER TABLE `contacts` CHANGE `lastName` `lastName` VARCHAR(255);

ALTER TABLE `contacts` CHANGE `alternateMobile` `alternateMobile` VARCHAR(255);

ALTER TABLE `contacts` CHANGE `email` `email` VARCHAR(255);

ALTER TABLE `contacts` CHANGE `profession` `profession` VARCHAR(255);

ALTER TABLE `contacts` CHANGE `contactType` `contactType` VARCHAR(255);

ALTER TABLE `contacts` CHANGE `dateOfBirth` `dateOfBirth` DATE;

ALTER TABLE `contacts` CHANGE `anniversary` `anniversary` DATE;

ALTER TABLE `contacts` CHANGE `state` `state` VARCHAR(255);

ALTER TABLE `contacts` CHANGE `city` `city` VARCHAR(255);

ALTER TABLE `contacts` CHANGE `address` `address` TEXT;

ALTER TABLE `contacts` CHANGE `pushName` `pushName` VARCHAR(255);

ALTER TABLE `contacts` CHANGE `profilePicUrl` `profilePicUrl` TEXT;

ALTER TABLE `contacts` CHANGE `isBlocked` `isBlocked` TINYINT(1) DEFAULT false;

ALTER TABLE `contacts` CHANGE `tags` `tags` JSON;

ALTER TABLE `contacts` CHANGE `lastMessageAt` `lastMessageAt` DATETIME;

ALTER TABLE `contacts` CHANGE `createdAt` `createdAt` DATETIME NOT NULL;

ALTER TABLE `contacts` CHANGE `updatedAt` `updatedAt` DATETIME NOT NULL;

ALTER TABLE `chats` ADD FOREIGN KEY (`companyId`) REFERENCES `companies` (`id`) ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE `chats` ADD FOREIGN KEY (`contactId`) REFERENCES `contacts` (`id`) ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE `chats` ADD FOREIGN KEY (`whatsappAccountId`) REFERENCES `whatsappaccounts` (`id`) ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE `chats` CHANGE `lastMessage` `lastMessage` TEXT;

ALTER TABLE `chats` CHANGE `lastMessageAt` `lastMessageAt` DATETIME;

ALTER TABLE `chats` CHANGE `unreadCount` `unreadCount` INTEGER DEFAULT 0;

ALTER TABLE `chats` CHANGE `isArchived` `isArchived` TINYINT(1) DEFAULT false;

ALTER TABLE `chats` CHANGE `createdAt` `createdAt` DATETIME NOT NULL;

ALTER TABLE `chats` CHANGE `updatedAt` `updatedAt` DATETIME NOT NULL;

ALTER TABLE `messages` ADD FOREIGN KEY (`chatId`) REFERENCES `chats` (`id`) ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE `messages` ADD FOREIGN KEY (`whatsappAccountId`) REFERENCES `whatsappaccounts` (`id`) ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE `messages` ADD FOREIGN KEY (`contactId`) REFERENCES `contacts` (`id`) ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE `messages` CHANGE `companyId` `companyId` INTEGER NOT NULL;

ALTER TABLE `messages` CHANGE `waMessageId` `waMessageId` VARCHAR(255);

ALTER TABLE `messages` CHANGE `direction` `direction` ENUM('inbound', 'outbound') NOT NULL;

ALTER TABLE `messages` CHANGE `type` `type` ENUM('text', 'image', 'video', 'audio', 'document', 'sticker', 'location', 'template') DEFAULT 'text';

ALTER TABLE `messages` CHANGE `body` `body` TEXT;

ALTER TABLE `messages` CHANGE `mediaUrl` `mediaUrl` TEXT;

ALTER TABLE `messages` CHANGE `mediaType` `mediaType` VARCHAR(255);

ALTER TABLE `messages` CHANGE `status` `status` ENUM('pending', 'sent', 'delivered', 'read', 'failed') DEFAULT 'pending';

ALTER TABLE `messages` CHANGE `sentBy` `sentBy` INTEGER;

ALTER TABLE `messages` CHANGE `timestamp` `timestamp` DATETIME;

ALTER TABLE `messages` CHANGE `isDeleted` `isDeleted` TINYINT(1) DEFAULT false;

ALTER TABLE `messages` CHANGE `isEdited` `isEdited` TINYINT(1) DEFAULT false;

ALTER TABLE `messages` CHANGE `createdAt` `createdAt` DATETIME NOT NULL;

ALTER TABLE `messages` CHANGE `updatedAt` `updatedAt` DATETIME NOT NULL;

ALTER TABLE `campaigns` ADD FOREIGN KEY (`companyId`) REFERENCES `companies` (`id`) ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE `campaigns` ADD FOREIGN KEY (`whatsappAccountId`) REFERENCES `whatsappaccounts` (`id`) ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE `campaigns` ADD FOREIGN KEY (`createdBy`) REFERENCES `users` (`id`) ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE `campaigns` CHANGE `name` `name` VARCHAR(255) NOT NULL;

ALTER TABLE `campaigns` CHANGE `status` `status` ENUM('draft', 'scheduled', 'running', 'paused', 'completed', 'failed') DEFAULT 'draft';

ALTER TABLE `campaigns` CHANGE `type` `type` ENUM('text', 'image', 'template') DEFAULT 'text';

ALTER TABLE `campaigns` CHANGE `messageBody` `messageBody` TEXT;

ALTER TABLE `campaigns` CHANGE `mediaUrl` `mediaUrl` TEXT;

ALTER TABLE `campaigns` CHANGE `templateName` `templateName` VARCHAR(255);

ALTER TABLE `campaigns` CHANGE `templateLanguage` `templateLanguage` VARCHAR(255);

ALTER TABLE `campaigns` CHANGE `templateParams` `templateParams` JSON;

ALTER TABLE `campaigns` CHANGE `recipients` `recipients` JSON NOT NULL;

ALTER TABLE `campaigns` CHANGE `totalRecipients` `totalRecipients` INTEGER DEFAULT 0;

ALTER TABLE `campaigns` CHANGE `sentCount` `sentCount` INTEGER DEFAULT 0;

ALTER TABLE `campaigns` CHANGE `failedCount` `failedCount` INTEGER DEFAULT 0;

ALTER TABLE `campaigns` CHANGE `deliveredCount` `deliveredCount` INTEGER DEFAULT 0;

ALTER TABLE `campaigns` CHANGE `scheduledAt` `scheduledAt` DATETIME;

ALTER TABLE `campaigns` CHANGE `startedAt` `startedAt` DATETIME;

ALTER TABLE `campaigns` CHANGE `completedAt` `completedAt` DATETIME;

ALTER TABLE `campaigns` CHANGE `delayBetweenMessages` `delayBetweenMessages` INTEGER DEFAULT 3000;

ALTER TABLE `campaigns` CHANGE `createdAt` `createdAt` DATETIME NOT NULL;

ALTER TABLE `campaigns` CHANGE `updatedAt` `updatedAt` DATETIME NOT NULL;

ALTER TABLE `messagetemplates` ADD FOREIGN KEY (`companyId`) REFERENCES `companies` (`id`) ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE `messagetemplates` ADD FOREIGN KEY (`whatsappAccountId`) REFERENCES `whatsappaccounts` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `messagetemplates` CHANGE `name` `name` VARCHAR(255) NOT NULL;

ALTER TABLE `messagetemplates` CHANGE `language` `language` VARCHAR(255) DEFAULT 'en';

ALTER TABLE `messagetemplates` CHANGE `category` `category` ENUM('marketing', 'utility', 'authentication') DEFAULT 'marketing';

ALTER TABLE `messagetemplates` CHANGE `body` `body` TEXT NOT NULL;

ALTER TABLE `messagetemplates` CHANGE `header` `header` TEXT;

ALTER TABLE `messagetemplates` CHANGE `footer` `footer` TEXT;

ALTER TABLE `messagetemplates` CHANGE `buttons` `buttons` JSON;

ALTER TABLE `messagetemplates` CHANGE `status` `status` ENUM('draft', 'pending', 'approved', 'rejected') DEFAULT 'draft';

ALTER TABLE `messagetemplates` CHANGE `metaTemplateId` `metaTemplateId` VARCHAR(255);

ALTER TABLE `messagetemplates` CHANGE `createdAt` `createdAt` DATETIME NOT NULL;

ALTER TABLE `messagetemplates` CHANGE `updatedAt` `updatedAt` DATETIME NOT NULL;

ALTER TABLE `contactgroups` ADD FOREIGN KEY (`companyId`) REFERENCES `companies` (`id`) ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE `contactgroups` CHANGE `name` `name` VARCHAR(255) NOT NULL;

ALTER TABLE `contactgroups` CHANGE `description` `description` VARCHAR(255);

ALTER TABLE `contactgroups` ADD FOREIGN KEY (`createdBy`) REFERENCES `users` (`id`) ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE `contactgroups` CHANGE `createdAt` `createdAt` DATETIME NOT NULL;

ALTER TABLE `contactgroups` CHANGE `updatedAt` `updatedAt` DATETIME NOT NULL;

ALTER TABLE `contactgroupmembers` ADD FOREIGN KEY (`groupId`) REFERENCES `contactgroups` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `contactgroupmembers` ADD FOREIGN KEY (`contactId`) REFERENCES `contacts` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `contactgroupmembers` CHANGE `createdAt` `createdAt` DATETIME NOT NULL;

ALTER TABLE `contactgroupmembers` CHANGE `updatedAt` `updatedAt` DATETIME NOT NULL;

ALTER TABLE `whatsappapikeys` ADD FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE `whatsappapikeys` ADD FOREIGN KEY (`companyId`) REFERENCES `companies` (`id`) ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE `whatsappapikeys` ADD FOREIGN KEY (`whatsappAccountId`) REFERENCES `whatsappaccounts` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `whatsappapikeys` CHANGE `name` `name` VARCHAR(255) NOT NULL;

ALTER TABLE `whatsappapikeys` CHANGE `apiKey` `apiKey` VARCHAR(64) NOT NULL UNIQUE;

ALTER TABLE `whatsappapikeys` CHANGE `isActive` `isActive` TINYINT(1) DEFAULT true;

ALTER TABLE `whatsappapikeys` CHANGE `lastUsedAt` `lastUsedAt` DATETIME;

ALTER TABLE `whatsappapikeys` CHANGE `createdAt` `createdAt` DATETIME NOT NULL;

ALTER TABLE `whatsappapikeys` CHANGE `updatedAt` `updatedAt` DATETIME NOT NULL;

ALTER TABLE `connectionlogs` ADD FOREIGN KEY (`whatsappAccountId`) REFERENCES `whatsappaccounts` (`id`) ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE `connectionlogs` ADD FOREIGN KEY (`companyId`) REFERENCES `companies` (`id`) ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE `connectionlogs` CHANGE `event` `event` ENUM('connecting', 'qr_pending', 'connected', 'disconnected') NOT NULL;

ALTER TABLE `connectionlogs` CHANGE `phone` `phone` VARCHAR(255);

ALTER TABLE `connectionlogs` CHANGE `createdAt` `createdAt` DATETIME NOT NULL;

ALTER TABLE `connectionlogs` CHANGE `updatedAt` `updatedAt` DATETIME NOT NULL;

ALTER TABLE `impersonationlogs` ADD FOREIGN KEY (`actorId`) REFERENCES `users` (`id`) ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE `impersonationlogs` CHANGE `actorRole` `actorRole` VARCHAR(255) NOT NULL;

ALTER TABLE `impersonationlogs` ADD FOREIGN KEY (`targetUserId`) REFERENCES `users` (`id`) ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE `impersonationlogs` CHANGE `companyId` `companyId` INTEGER;

ALTER TABLE `impersonationlogs` CHANGE `createdAt` `createdAt` DATETIME NOT NULL;

ALTER TABLE `impersonationlogs` CHANGE `updatedAt` `updatedAt` DATETIME NOT NULL;
