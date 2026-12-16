-- ============================================================================
-- RAVN PRODUCTION LICENSING & MONETIZATION DATABASE SCHEMA
-- MySQL 8.0 Compatible with utf8mb4 collation
-- ============================================================================

CREATE DATABASE IF NOT EXISTS `ravn_db` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `ravn_db`;

-- 1. Customers
CREATE TABLE IF NOT EXISTS `customers` (
  `id` VARCHAR(64) PRIMARY KEY,
  `email` VARCHAR(255) NOT NULL UNIQUE,
  `name` VARCHAR(255) DEFAULT NULL,
  `stripe_customer_id` VARCHAR(128) UNIQUE DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_customers_email` (`email`),
  INDEX `idx_customers_stripe` (`stripe_customer_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Plans
CREATE TABLE IF NOT EXISTS `plans` (
  `id` VARCHAR(64) PRIMARY KEY,
  `name` VARCHAR(128) NOT NULL,
  `tier` ENUM('monthly', 'annual', 'lifetime', 'family', 'trial', 'proplus_monthly', 'proplus_annual') NOT NULL,
  `price_cents` INT UNSIGNED NOT NULL,
  `currency` VARCHAR(3) NOT NULL DEFAULT 'usd',
  `billing_interval` VARCHAR(32) NOT NULL DEFAULT 'month',
  `stripe_price_id` VARCHAR(128) DEFAULT NULL,
  `max_devices` INT UNSIGNED NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Insert Default Production Plans
INSERT INTO `plans` (`id`, `name`, `tier`, `price_cents`, `currency`, `billing_interval`, `stripe_price_id`, `max_devices`)
VALUES 
  ('plan_monthly', 'Ravn Pro Monthly', 'monthly', 499, 'usd', 'month', 'price_monthly_sample', 1),
  ('plan_annual', 'Ravn Pro Annual', 'annual', 3999, 'usd', 'year', 'price_annual_sample', 1),
  ('plan_lifetime', 'Ravn Ultra Lifetime', 'lifetime', 7999, 'usd', 'one_time', 'price_lifetime_sample', 2),
  ('plan_family', 'Ravn Family & Team Pass (5 Macs)', 'family', 12999, 'usd', 'one_time', 'price_family_sample', 5),
  ('plan_trial', 'Ravn Pro 7-Day Free Trial', 'trial', 0, 'usd', 'trial', NULL, 1)
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`), `max_devices` = VALUES(`max_devices`);

-- 3. Subscriptions
CREATE TABLE IF NOT EXISTS `subscriptions` (
  `id` VARCHAR(64) PRIMARY KEY,
  `customer_id` VARCHAR(64) NOT NULL,
  `plan_id` VARCHAR(64) NOT NULL,
  `stripe_subscription_id` VARCHAR(128) UNIQUE DEFAULT NULL,
  `status` ENUM('active', 'trialing', 'past_due', 'canceled', 'unpaid') NOT NULL DEFAULT 'active',
  `current_period_start` TIMESTAMP NULL DEFAULT NULL,
  `current_period_end` TIMESTAMP NULL DEFAULT NULL,
  `cancel_at_period_end` BOOLEAN NOT NULL DEFAULT FALSE,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`),
  INDEX `idx_sub_stripe` (`stripe_subscription_id`),
  INDEX `idx_sub_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Cryptographic Licenses
CREATE TABLE IF NOT EXISTS `licenses` (
  `id` VARCHAR(64) PRIMARY KEY,
  `license_key` VARCHAR(64) NOT NULL UNIQUE,
  `customer_id` VARCHAR(64) NOT NULL,
  `subscription_id` VARCHAR(64) DEFAULT NULL,
  `product_type` ENUM('suite', 'player', 'dm', 'remote', 'kine', 'editor') NOT NULL DEFAULT 'suite',
  `plan_type` ENUM('monthly', 'annual', 'lifetime', 'family', 'trial', 'proplus_monthly', 'proplus_annual') NOT NULL DEFAULT 'monthly',
  `status` ENUM('active', 'revoked', 'expired', 'suspended') NOT NULL DEFAULT 'active',
  `max_activations` INT UNSIGNED NOT NULL DEFAULT 1,
  `activations_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `signature` TEXT NOT NULL,
  `signed_payload` TEXT NOT NULL,
  `issued_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `expires_at` TIMESTAMP NULL DEFAULT NULL,
  `revoked_at` TIMESTAMP NULL DEFAULT NULL,
  `revocation_reason` VARCHAR(255) DEFAULT NULL,
  FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE CASCADE,
  INDEX `idx_licenses_key` (`license_key`),
  INDEX `idx_licenses_product` (`product_type`),
  INDEX `idx_licenses_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Pre-provision VIP Customers and Pro Lifetime Licenses (Ed25519 Signed)
INSERT INTO `customers` (`id`, `email`, `name`)
VALUES 
  ('cust_keshar_rai', 'keesshhaarr1234@gmail.com', 'Keshar Rai'),
  ('cust_suwas_vip', 'suwasmgr77@gmail.com', 'Suwas'),
  ('cust_manoj_shrees', 'manojshrees77@gmail.com', 'Manoj Shrees'),
  ('cust_tenzin_s', 'tenzins0025@gmail.com', 'Tenzin S'),
  ('cust_player_vip', 'player.vip@purrfectpal.studio', 'Player Cinema VIP'),
  ('cust_dm_vip', 'dm.turbo@purrfectpal.studio', 'DM Turbo VIP'),
  ('cust_remote_vip', 'remote.vip@purrfectpal.studio', 'Remote Play VIP'),
  ('cust_kine_vip', 'kine.vip@purrfectpal.studio', 'Kine AI VIP'),
  ('cust_apple_review', 'apple-review@purrfectpal.studio', 'Apple App Store Review')
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`);

INSERT INTO `licenses` (
  `id`, `license_key`, `customer_id`, `subscription_id`, `product_type`, `plan_type`,
  `status`, `max_activations`, `signature`, `signed_payload`, `issued_at`, `expires_at`
) VALUES 
  ('lic_keshar_rai', 'RAVN-2LBM-ZJ9Y-RJX9-96UK', 'cust_keshar_rai', NULL, 'suite', 'lifetime', 'active', 5, 'JKXss/wAdUlgFgZqmkZn4A9v33HH87t7NjWAXftIsT8L3oz3vGZTZsyce77YelX4t3UFj65ZwhGQwBhYWxDfDw==', 'key=RAVN-2LBM-ZJ9Y-RJX9-96UK|email=keesshhaarr1234@gmail.com|prod=suite|plan=lifetime|maxDevices=5|issuedAt=2026-12-02T09:30:00.000Z|expiresAt=never', NOW(), NULL),
  ('lic_suwas_vip', 'RAVN-ELA3-HGBR-74PZ-D78R', 'cust_suwas_vip', NULL, 'suite', 'lifetime', 'active', 5, 'u0aKvGC01UFjAVn8ZiHiL/q9kj5gEI9rJWAM32Y6fPtQNs7DUlYqac166zID9EI5GNBDx5IuTwRxX6EUCawWCA==', 'key=RAVN-ELA3-HGBR-74PZ-D78R|email=suwasmgr77@gmail.com|prod=suite|plan=lifetime|maxDevices=5|issuedAt=2026-12-02T09:30:00.000Z|expiresAt=never', NOW(), NULL),
  ('lic_manoj_shrees', 'RAVN-7UGF-E896-NC3A-PW2M', 'cust_manoj_shrees', NULL, 'suite', 'lifetime', 'active', 5, 'JRF3vA71xgPxa2c6KooQfRtC2LgZXffZpKmgzNebEwGWPOSrwPZJLCqrOV6J52wrmlFLOc2M6yU0FBMtlXqzCA==', 'key=RAVN-7UGF-E896-NC3A-PW2M|email=manojshrees77@gmail.com|prod=suite|plan=lifetime|maxDevices=5|issuedAt=2026-12-02T09:30:00.000Z|expiresAt=never', NOW(), NULL),
  ('lic_tenzin_s', 'RAVN-D26H-GRS8-JZSD-HDH7', 'cust_tenzin_s', NULL, 'suite', 'lifetime', 'active', 3, 'gWzHIIgTBZGACO+p15Sw1Ll44rYxKEkpNHvHiDpyr6iHP/xdVE4U8CllOZIWuH5w8avLFo6LZ4wUF1B5+WLHCA==', 'key=RAVN-D26H-GRS8-JZSD-HDH7|email=tenzins0025@gmail.com|prod=suite|plan=lifetime|maxDevices=3|issuedAt=2026-12-02T09:30:00.000Z|expiresAt=never', NOW(), NULL),
  ('lic_player_vip', 'RAVN-PLAY-8KVR-PRO1-VIP9', 'cust_player_vip', NULL, 'player', 'lifetime', 'active', 2, 'EpoNuAxfR2jaOAR+6UCVzB2Mfbho/7kL1fENm82XqCjQ99r6rw/x76LyNOUm7Tu+qXrMNQKZfvRJfeCc8U1xBg==', 'key=RAVN-PLAY-8KVR-PRO1-VIP9|email=player.vip@purrfectpal.studio|prod=player|plan=lifetime|maxDevices=2|issuedAt=2026-12-02T09:30:00.000Z|expiresAt=never', NOW(), NULL),
  ('lic_dm_vip', 'RAVN-DM48-TURB-CHB7-PRO8', 'cust_dm_vip', NULL, 'dm', 'lifetime', 'active', 2, 'DPYz92Qm0ibvJWPLB1L7cMc/BZ+HLzhqcH4ALvXW1a3UZR2+5ZwcTBRWwVDkDA/MyTEXB4cJOmiurYt0qbubDw==', 'key=RAVN-DM48-TURB-CHB7-PRO8|email=dm.turbo@purrfectpal.studio|prod=dm|plan=lifetime|maxDevices=2|issuedAt=2026-12-02T09:30:00.000Z|expiresAt=never', NOW(), NULL),
  ('lic_remote_vip', 'RAVN-REM4-PLAY-4KH1-VIP8', 'cust_remote_vip', NULL, 'remote', 'lifetime', 'active', 2, 'z8UIMYDIWQVc5YOVPS2tkJJfR7zz90AYDHH/w2aRlMOqN/yd32vTGlS8weNYCAGeYqAzFzr8sMSJuMFkydZfBg==', 'key=RAVN-REM4-PLAY-4KH1-VIP8|email=remote.vip@purrfectpal.studio|prod=remote|plan=lifetime|maxDevices=2|issuedAt=2026-12-02T09:30:00.000Z|expiresAt=never', NOW(), NULL),
  ('lic_kine_vip', 'RAVN-KINE-AI4K-PRO1-VIP8', 'cust_kine_vip', NULL, 'kine', 'lifetime', 'active', 2, 'MToGkUPT9MgeQJ3sFO+P8QDr6bljEMJhEDnzioGUWHdMIAP14syByG8+uhZVkkl5bq4nD1HdqVmsbKM0/gsKAg==', 'key=RAVN-KINE-AI4K-PRO1-VIP8|email=kine.vip@purrfectpal.studio|prod=kine|plan=lifetime|maxDevices=2|issuedAt=2026-12-02T09:30:00.000Z|expiresAt=never', NOW(), NULL),
  ('lic_apple_review', 'RAVN-QVPJ-Z6GM-YDNK-C2TN', 'cust_apple_review', NULL, 'suite', 'proplus_annual', 'active', 3, '5on4B7ctR0xWq4mNc/4VZE8jYk9BD7CwBgjig+27TNYr+asa8AsqRJQTJRGpHY+QG2wRCYpFEFQgOyjvTPS9DQ==', 'key=RAVN-QVPJ-Z6GM-YDNK-C2TN|email=apple-review@purrfectpal.studio|prod=suite|plan=proplus_annual|maxDevices=3|issuedAt=2026-12-14T00:00:00.000Z|expiresAt=2027-03-31T23:59:59.000Z', NOW(), '2027-03-31 23:59:59')
ON DUPLICATE KEY UPDATE
  `product_type` = VALUES(`product_type`),
  `plan_type` = VALUES(`plan_type`),
  `status` = 'active',
  `max_activations` = VALUES(`max_activations`),
  `signature` = VALUES(`signature`),
  `signed_payload` = VALUES(`signed_payload`),
  `expires_at` = VALUES(`expires_at`);

-- 5. Machine Activations (Hardware Binding)
CREATE TABLE IF NOT EXISTS `license_activations` (
  `id` VARCHAR(64) PRIMARY KEY,
  `license_id` VARCHAR(64) NOT NULL,
  `device_id` VARCHAR(128) NOT NULL,
  `device_name` VARCHAR(255) DEFAULT 'Mac',
  `os_version` VARCHAR(64) DEFAULT 'macOS',
  `app_version` VARCHAR(32) DEFAULT '1.0.0',
  `ip_address` VARCHAR(64) DEFAULT NULL,
  `activated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `last_ping_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `is_active` BOOLEAN NOT NULL DEFAULT TRUE,
  FOREIGN KEY (`license_id`) REFERENCES `licenses`(`id`) ON DELETE CASCADE,
  UNIQUE KEY `uniq_license_device` (`license_id`, `device_id`),
  INDEX `idx_activations_device` (`device_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Audit & Security Logs
CREATE TABLE IF NOT EXISTS `audit_logs` (
  `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
  `event_type` VARCHAR(64) NOT NULL,
  `license_key` VARCHAR(64) DEFAULT NULL,
  `device_id` VARCHAR(128) DEFAULT NULL,
  `ip_address` VARCHAR(64) DEFAULT NULL,
  `details` JSON DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_audit_event` (`event_type`),
  INDEX `idx_audit_key` (`license_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
