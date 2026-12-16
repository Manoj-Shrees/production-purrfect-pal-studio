import mysql from 'mysql2/promise';
import { Redis } from 'ioredis';
import { config } from '../config.js';
// MySQL Connection Pool
export const dbPool = mysql.createPool({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database,
    waitForConnections: true,
    connectionLimit: config.db.connectionLimit,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
});
// Redis Client with graceful error fallback
export const redis = new Redis({
    host: config.redis.host,
    port: config.redis.port,
    retryStrategy: (times) => {
        const delay = Math.min(times * 100, 3000);
        return delay;
    },
    maxRetriesPerRequest: 3,
    lazyConnect: true,
});
redis.on('error', (err) => {
    // Silent log in dev / container warmup
    if (config.nodeEnv !== 'test') {
        console.warn(`[Redis] Cache warning: ${err.message}`);
    }
});
// Health check helper
export async function testDbConnection() {
    try {
        const connection = await dbPool.getConnection();
        await connection.ping();
        connection.release();
        return true;
    }
    catch (error) {
        console.error('[Database] Connection check failed:', error);
        return false;
    }
}
// Auto-migration table initialization
export async function initDatabaseTables() {
    let connection;
    try {
        connection = await dbPool.getConnection();
        console.log('[Database] Checking and initializing database schema tables...');
        // 1. Customers
        await connection.query(`
      CREATE TABLE IF NOT EXISTS \`customers\` (
        \`id\` VARCHAR(64) PRIMARY KEY,
        \`email\` VARCHAR(255) NOT NULL UNIQUE,
        \`name\` VARCHAR(255) DEFAULT NULL,
        \`stripe_customer_id\` VARCHAR(128) UNIQUE DEFAULT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX \`idx_customers_email\` (\`email\`),
        INDEX \`idx_customers_stripe\` (\`stripe_customer_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
        // 2. Plans (Per-Product Pricing Architecture)
        await connection.query(`
      CREATE TABLE IF NOT EXISTS \`plans\` (
        \`id\` VARCHAR(64) PRIMARY KEY,
        \`name\` VARCHAR(128) NOT NULL,
        \`product_type\` ENUM('suite', 'player', 'dm', 'remote', 'kine', 'editor') NOT NULL DEFAULT 'suite',
        \`tier\` ENUM('monthly', 'annual', 'lifetime', 'family', 'trial', 'proplus_monthly', 'proplus_annual') NOT NULL,
        \`price_cents\` INT UNSIGNED NOT NULL,
        \`currency\` VARCHAR(3) NOT NULL DEFAULT 'usd',
        \`billing_interval\` VARCHAR(32) NOT NULL DEFAULT 'month',
        \`stripe_price_id\` VARCHAR(128) DEFAULT NULL,
        \`max_devices\` INT UNSIGNED NOT NULL DEFAULT 1,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_plans_product\` (\`product_type\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
        // Safe auto-migration for existing tables (each statement isolated for MySQL 8.0 compatibility)
        const runSafeMigration = async (sql) => {
            try {
                await connection.query(sql);
            }
            catch (_) { }
        };
        await runSafeMigration(`ALTER TABLE \`plans\` ADD COLUMN \`product_type\` ENUM('suite', 'player', 'dm', 'remote', 'kine', 'editor') NOT NULL DEFAULT 'suite';`);
        await runSafeMigration(`ALTER TABLE \`plans\` MODIFY COLUMN \`product_type\` ENUM('suite', 'player', 'dm', 'remote', 'kine', 'editor') NOT NULL DEFAULT 'suite';`);
        await runSafeMigration(`ALTER TABLE \`plans\` MODIFY COLUMN \`tier\` ENUM('monthly', 'annual', 'lifetime', 'family', 'trial', 'proplus_monthly', 'proplus_annual') NOT NULL;`);
        // Insert Default Plans Per Product
        await connection.query(`
      INSERT INTO \`plans\` (\`id\`,\`name\`,\`product_type\`,\`tier\`,\`price_cents\`,\`currency\`,\`billing_interval\`,\`stripe_price_id\`,\`max_devices\`)
      VALUES 
        -- 🌟 RAVN Suite (All Together Pass)
        ('suite_monthly', 'RAVN Suite All-in-One Monthly', 'suite', 'monthly', 699, 'usd', 'month', 'price_suite_monthly', 1),
        ('suite_annual', 'RAVN Suite All-in-One Annual', 'suite', 'annual', 4999, 'usd', 'year', 'price_suite_annual', 1),
        ('suite_lifetime', 'RAVN Suite Ultra Lifetime VIP', 'suite', 'lifetime', 9999, 'usd', 'one_time', 'price_suite_lifetime', 3),
        ('suite_family', 'RAVN Suite Studio Team Fleet (10 Seats)', 'suite', 'family', 19999, 'usd', 'year', 'price_suite_team', 10),
        ('suite_trial', 'RAVN Suite 7-Day Free Trial', 'suite', 'trial', 0, 'usd', 'trial', NULL, 1),

        -- 🎬 RAVN Player Pro (8K & Spatial VR Cinema — Exact from RavnProManager.swift)
        ('player_monthly', 'RAVN Player Pro Monthly', 'player', 'monthly', 299, 'usd', 'month', 'price_player_monthly', 1),
        ('player_annual', 'RAVN Player Pro Annual', 'player', 'annual', 1999, 'usd', 'year', 'price_player_annual', 1),
        ('player_lifetime', 'RAVN Player Ultra Lifetime', 'player', 'lifetime', 4999, 'usd', 'one_time', 'price_player_lifetime', 2),
        ('player_family', 'RAVN Player Studio Cinema Pass', 'player', 'family', 7999, 'usd', 'one_time', 'price_player_family', 5),
        ('player_trial', 'RAVN Player 7-Day Free Trial', 'player', 'trial', 0, 'usd', 'trial', NULL, 1),

        -- ⚡ RAVN Download Manager Turbo (48 Streams — Exact from SubscriptionManager.swift)
        ('dm_monthly', 'RAVN Download Manager Monthly', 'dm', 'monthly', 499, 'usd', 'month', 'price_dm_monthly', 1),
        ('dm_annual', 'RAVN Download Manager Annual', 'dm', 'annual', 3999, 'usd', 'year', 'price_dm_annual', 1),
        ('dm_lifetime', 'RAVN Download Manager Lifetime', 'dm', 'lifetime', 7999, 'usd', 'one_time', 'price_dm_lifetime', 2),
        ('dm_family', 'RAVN Download Manager Team Pass', 'dm', 'family', 12999, 'usd', 'one_time', 'price_dm_family', 5),
        ('dm_trial', 'RAVN Download Manager 7-Day Trial', 'dm', 'trial', 0, 'usd', 'trial', NULL, 1),

        -- 🎮 RAVN Remote Play (4K HDR PS5/Xbox/PC & Cloud — Exact from RavnStoreManager.swift & RavnStore.storekit)
        ('remote_monthly', 'RAVN Remote Play Pro Monthly', 'remote', 'monthly', 299, 'usd', 'month', 'price_remote_monthly', 1),
        ('remote_annual', 'RAVN Remote Play Pro Annual', 'remote', 'annual', 1499, 'usd', 'year', 'price_remote_annual', 1),
        ('remote_lifetime', 'RAVN Remote Play Pro Lifetime', 'remote', 'lifetime', 3499, 'usd', 'one_time', 'price_remote_lifetime', 2),
        ('remote_proplus_monthly', 'RAVN Remote Play Pro+ 5G Relay Monthly', 'remote', 'proplus_monthly', 499, 'usd', 'month', 'price_remote_proplus_monthly', 1),
        ('remote_proplus_annual', 'RAVN Remote Play Pro+ 5G Relay Yearly', 'remote', 'proplus_annual', 2999, 'usd', 'year', 'price_remote_proplus_annual', 2),
        ('remote_family', 'RAVN Remote Play Studio Fleet (5 Devices)', 'remote', 'family', 5999, 'usd', 'year', 'price_remote_family', 5),
        ('remote_trial', 'RAVN Remote Play 7-Day Trial', 'remote', 'trial', 0, 'usd', 'trial', NULL, 1),

        -- 🎥 RAVN Kine AI Studio (In Production)
        ('kine_monthly', 'RAVN Kine AI Studio Monthly', 'kine', 'monthly', 999, 'usd', 'month', 'price_kine_monthly', 1),
        ('kine_annual', 'RAVN Kine AI Studio Annual', 'kine', 'annual', 8999, 'usd', 'year', 'price_kine_annual', 2),
        ('kine_lifetime', 'RAVN Kine AI Studio Lifetime', 'kine', 'lifetime', 19999, 'usd', 'one_time', 'price_kine_lifetime', 3),
        ('kine_family', 'RAVN Kine AI Studio Fleet (5 Macs)', 'kine', 'family', 29999, 'usd', 'one_time', 'price_kine_family', 5),
        ('kine_trial', 'RAVN Kine AI 7-Day Trial', 'kine', 'trial', 0, 'usd', 'trial', NULL, 1)
      ON DUPLICATE KEY UPDATE \`name\` = VALUES(\`name\`), \`price_cents\` = VALUES(\`price_cents\`), \`max_devices\` = VALUES(\`max_devices\`);
    `);
        // 3. Subscriptions
        await connection.query(`
      CREATE TABLE IF NOT EXISTS \`subscriptions\` (
        \`id\` VARCHAR(64) PRIMARY KEY,
        \`customer_id\` VARCHAR(64) NOT NULL,
        \`plan_id\` VARCHAR(64) NOT NULL,
        \`stripe_subscription_id\` VARCHAR(128) UNIQUE DEFAULT NULL,
        \`status\` ENUM('active', 'trialing', 'past_due', 'canceled', 'unpaid') NOT NULL DEFAULT 'active',
        \`current_period_start\` TIMESTAMP NULL DEFAULT NULL,
        \`current_period_end\` TIMESTAMP NULL DEFAULT NULL,
        \`cancel_at_period_end\` BOOLEAN NOT NULL DEFAULT FALSE,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX \`idx_sub_stripe\` (\`stripe_subscription_id\`),
        INDEX \`idx_sub_status\` (\`status\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
        // 4. Cryptographic Licenses
        await connection.query(`
      CREATE TABLE IF NOT EXISTS \`licenses\` (
        \`id\` VARCHAR(64) PRIMARY KEY,
        \`license_key\` VARCHAR(64) NOT NULL UNIQUE,
        \`customer_id\` VARCHAR(64) NOT NULL,
        \`subscription_id\` VARCHAR(64) DEFAULT NULL,
        \`product_type\` ENUM('suite', 'player', 'dm', 'remote', 'kine', 'editor') NOT NULL DEFAULT 'suite',
        \`plan_type\` ENUM('monthly', 'annual', 'lifetime', 'family', 'trial', 'proplus_monthly', 'proplus_annual') NOT NULL DEFAULT 'monthly',
        \`status\` ENUM('active', 'revoked', 'expired', 'suspended') NOT NULL DEFAULT 'active',
        \`max_activations\` INT UNSIGNED NOT NULL DEFAULT 1,
        \`activations_count\` INT UNSIGNED NOT NULL DEFAULT 0,
        \`signature\` TEXT NOT NULL,
        \`signed_payload\` TEXT NOT NULL,
        \`issued_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`expires_at\` TIMESTAMP NULL DEFAULT NULL,
        \`revoked_at\` TIMESTAMP NULL DEFAULT NULL,
        \`revocation_reason\` VARCHAR(255) DEFAULT NULL,
        INDEX \`idx_licenses_key\` (\`license_key\`),
        INDEX \`idx_licenses_product\` (\`product_type\`),
        INDEX \`idx_licenses_status\` (\`status\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
        // Safe auto-migration for licenses table (isolated for MySQL 8.0 compatibility)
        await runSafeMigration(`ALTER TABLE \`licenses\` ADD COLUMN \`product_type\` ENUM('suite', 'player', 'dm', 'remote', 'kine', 'editor') NOT NULL DEFAULT 'suite';`);
        await runSafeMigration(`ALTER TABLE \`licenses\` MODIFY COLUMN \`product_type\` ENUM('suite', 'player', 'dm', 'remote', 'kine', 'editor') NOT NULL DEFAULT 'suite';`);
        await runSafeMigration(`ALTER TABLE \`licenses\` MODIFY COLUMN \`plan_type\` ENUM('monthly', 'annual', 'lifetime', 'family', 'trial', 'proplus_monthly', 'proplus_annual') NOT NULL DEFAULT 'monthly';`);
        await runSafeMigration(`ALTER TABLE \`licenses\` ADD COLUMN \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP;`);
        // Pre-provision verified VIP Lifetime Licenses into database (Ed25519 signed)
        await connection.query(`
      INSERT INTO customers (id, email, name)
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
      ON DUPLICATE KEY UPDATE name = VALUES(name);
    `);
        await connection.query(`
      INSERT INTO licenses (
        id, license_key, customer_id, subscription_id, product_type, plan_type,
        status, max_activations, signature, signed_payload, issued_at, expires_at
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
        product_type = VALUES(product_type),
        plan_type = VALUES(plan_type),
        status = 'active',
        max_activations = VALUES(max_activations),
        signature = VALUES(signature),
        signed_payload = VALUES(signed_payload),
        expires_at = VALUES(expires_at);
    `);
        // 5. Machine Activations (Hardware Binding)
        await connection.query(`
      CREATE TABLE IF NOT EXISTS \`license_activations\` (
        \`id\` VARCHAR(64) PRIMARY KEY,
        \`license_id\` VARCHAR(64) NOT NULL,
        \`device_id\` VARCHAR(128) NOT NULL,
        \`device_name\` VARCHAR(255) DEFAULT 'Mac',
        \`os_version\` VARCHAR(64) DEFAULT 'macOS',
        \`app_version\` VARCHAR(32) DEFAULT '1.0.0',
        \`ip_address\` VARCHAR(64) DEFAULT NULL,
        \`activated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`last_ping_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        \`is_active\` BOOLEAN NOT NULL DEFAULT TRUE,
        UNIQUE KEY \`uniq_license_device\` (\`license_id\`, \`device_id\`),
        INDEX \`idx_activations_device\` (\`device_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
        // 6. Audit & Security Logs
        await connection.query(`
      CREATE TABLE IF NOT EXISTS \`audit_logs\` (
        \`id\` BIGINT AUTO_INCREMENT PRIMARY KEY,
        \`event_type\` VARCHAR(64) NOT NULL,
        \`license_key\` VARCHAR(64) DEFAULT NULL,
        \`device_id\` VARCHAR(128) DEFAULT NULL,
        \`ip_address\` VARCHAR(64) DEFAULT NULL,
        \`details\` JSON DEFAULT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_audit_event\` (\`event_type\`),
        INDEX \`idx_audit_key\` (\`license_key\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
        console.log('[Database] Database tables successfully verified & initialized.');
    }
    catch (error) {
        console.error('[Database] Schema table initialization error:', error);
    }
    finally {
        if (connection)
            connection.release();
    }
}
