-- Schema for leadofy_core -- generated from Sequelize models by scripts/generateSchemaSql.js
-- Generated 2026-12-25T10:47:43.344Z
-- Apply with: mysql -u USER -p leadofy_core < database/schema/core_panel.sql
-- Re-run the generator (not sequelize.sync({ alter: true })) whenever models change.

CREATE DATABASE IF NOT EXISTS `leadofy_core`;
USE `leadofy_core`;

CREATE TABLE IF NOT EXISTS `users` (`id` INTEGER auto_increment , `name` VARCHAR(255) NOT NULL, `phone` VARCHAR(255) NOT NULL UNIQUE, `email` VARCHAR(255) UNIQUE, `password` VARCHAR(255) NOT NULL, `role` ENUM('super_admin', 'admin', 'reseller', 'user') DEFAULT 'user', `parentId` INTEGER, `isActive` TINYINT(1) DEFAULT true, `countryCode` VARCHAR(5) DEFAULT '91', `dateOfBirth` DATE, `personalAddress` TEXT, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL, PRIMARY KEY (`id`), FOREIGN KEY (`parentId`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `PortalAccesses` (`id` INTEGER auto_increment , `userId` INTEGER NOT NULL, `portal` ENUM('whatsapp', 'sms', 'bulkmail') NOT NULL, `isActive` TINYINT(1) DEFAULT true, `grantedBy` INTEGER, `grantedAt` DATETIME, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL, PRIMARY KEY (`id`), FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE, FOREIGN KEY (`grantedBy`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE) ENGINE=InnoDB;

ALTER TABLE `PortalAccesses` ADD UNIQUE INDEX `portal_accesses_user_id_portal` (`userId`, `portal`);

CREATE TABLE IF NOT EXISTS `Wallets` (`id` INTEGER auto_increment , `userId` INTEGER NOT NULL UNIQUE, `balance` DECIMAL(12,4) DEFAULT 0, `currency` VARCHAR(3) DEFAULT 'INR', `totalRecharged` DECIMAL(12,4) DEFAULT 0, `totalSpent` DECIMAL(12,4) DEFAULT 0, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL, PRIMARY KEY (`id`), FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE NO ACTION ON UPDATE CASCADE) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `Transactions` (`id` INTEGER auto_increment , `walletId` INTEGER NOT NULL, `userId` INTEGER NOT NULL, `portal` ENUM('whatsapp', 'sms', 'bulkmail'), `type` ENUM('recharge', 'deduction', 'refund') NOT NULL, `amount` DECIMAL(12,4) NOT NULL, `balanceAfter` DECIMAL(12,4) NOT NULL, `description` VARCHAR(255), `messageId` INTEGER, `campaignId` INTEGER, `messageCategory` VARCHAR(255), `recipientPhone` VARCHAR(255), `performedBy` INTEGER, `reference` VARCHAR(255), `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL, PRIMARY KEY (`id`), FOREIGN KEY (`walletId`) REFERENCES `Wallets` (`id`) ON DELETE NO ACTION ON UPDATE CASCADE, FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE NO ACTION ON UPDATE CASCADE, FOREIGN KEY (`performedBy`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE) ENGINE=InnoDB;

ALTER TABLE `Transactions` ADD INDEX `transactions_wallet_id` (`walletId`);

ALTER TABLE `Transactions` ADD INDEX `transactions_user_id` (`userId`);

ALTER TABLE `Transactions` ADD INDEX `transactions_portal` (`portal`);

ALTER TABLE `Transactions` ADD INDEX `transactions_type` (`type`);

ALTER TABLE `Transactions` ADD INDEX `transactions_created_at` (`createdAt`);

CREATE TABLE IF NOT EXISTS `DeductionRates` (`id` INTEGER auto_increment , `userId` INTEGER NOT NULL, `portal` ENUM('whatsapp', 'sms', 'bulkmail') NOT NULL, `rate` DECIMAL(12,4) NOT NULL, `updatedBy` INTEGER, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL, PRIMARY KEY (`id`), FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE, FOREIGN KEY (`updatedBy`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE) ENGINE=InnoDB;

ALTER TABLE `DeductionRates` ADD UNIQUE INDEX `deduction_rates_user_id_portal` (`userId`, `portal`);

CREATE TABLE IF NOT EXISTS `access_requests` (`id` INTEGER auto_increment , `userId` INTEGER NOT NULL, `portal` ENUM('whatsapp', 'sms', 'bulkmail') NOT NULL, `status` ENUM('pending', 'approved', 'rejected') DEFAULT 'pending', `note` TEXT, `resolvedBy` INTEGER, `resolvedAt` DATETIME, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL, PRIMARY KEY (`id`), FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE, FOREIGN KEY (`resolvedBy`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE) ENGINE=InnoDB;
