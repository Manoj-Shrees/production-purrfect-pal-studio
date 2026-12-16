import crypto from 'crypto';
import { config } from '../config.js';
import { dbPool } from '../db/connection.js';
import { CryptoService } from './cryptoService.js';
import { AppleReviewSecurity } from './appleReviewSecurity.js';
import { DeepLinkService } from './deepLinkService.js';
// In-Memory fallback store (development / test only unless ALLOW_MEMORY_FALLBACK=true)
const memoryStore = new Map();
function initMemoryStore() {
    if (memoryStore.size > 0)
        return;
    if (config.nodeEnv === 'production' && !config.allowMemoryFallback)
        return;
    const vips = [
        { id: 'lic_keshar_rai', key: 'RAVN-2LBM-ZJ9Y-RJX9-96UK', email: 'keesshhaarr1234@gmail.com', name: 'Keshar Rai', maxDevices: 5, product_type: 'suite' },
        { id: 'lic_suwas_vip', key: 'RAVN-ELA3-HGBR-74PZ-D78R', email: 'suwasmgr77@gmail.com', name: 'Suwas', maxDevices: 5, product_type: 'suite' },
        { id: 'lic_manoj_shrees', key: 'RAVN-7UGF-E896-NC3A-PW2M', email: 'manojshrees77@gmail.com', name: 'Manoj Shrees', maxDevices: 5, product_type: 'suite' },
        { id: 'lic_tenzin_s', key: 'RAVN-D26H-GRS8-JZSD-HDH7', email: 'tenzins0025@gmail.com', name: 'Tenzin S', maxDevices: 3, product_type: 'suite' },
        { id: 'lic_player_vip', key: 'RAVN-PLAY-8KVR-PRO1-VIP9', email: 'player.vip@purrfectpal.studio', name: 'Player Cinema VIP', maxDevices: 2, product_type: 'player' },
        { id: 'lic_dm_vip', key: 'RAVN-DM48-TURB-CHB7-PRO8', email: 'dm.turbo@purrfectpal.studio', name: 'DM Turbo VIP', maxDevices: 2, product_type: 'dm' },
        { id: 'lic_remote_vip', key: 'RAVN-REM4-PLAY-4KH1-VIP8', email: 'remote.vip@purrfectpal.studio', name: 'Remote Play VIP', maxDevices: 2, product_type: 'remote' },
        { id: 'lic_kine_vip', key: 'RAVN-KINE-AI4K-PRO1-VIP8', email: 'kine.vip@purrfectpal.studio', name: 'Kine AI VIP', maxDevices: 2, product_type: 'kine' },
    ];
    for (const v of vips) {
        const payload = {
            key: v.key,
            email: v.email,
            product: v.product_type,
            plan: 'lifetime',
            maxDevices: v.maxDevices,
            issuedAt: new Date().toISOString(),
            expiresAt: null,
        };
        const { signature, canonical } = CryptoService.signPayload(payload);
        memoryStore.set(v.key, {
            id: v.id,
            license_key: v.key,
            customer_email: v.email,
            customer_name: v.name,
            product_type: v.product_type,
            plan_type: 'lifetime',
            status: 'active',
            max_activations: v.maxDevices,
            signature,
            signed_payload: canonical,
            issued_at: new Date(),
            expires_at: null,
            activations: new Map(),
        });
    }
    // Dedicated Apple App Store Review test license (time-boxed, 3 seats, Pro+ Relay enabled, guarded by AppleReviewSecurity)
    const appleKey = AppleReviewSecurity.getReviewLicenseKey();
    const appleEmail = AppleReviewSecurity.getReviewEmail();
    const appleExpiresAt = AppleReviewSecurity.getReviewExpiresAt();
    const appleMaxDevices = AppleReviewSecurity.getMaxDevices();
    const appleIssuedAt = new Date('2026-12-14T00:00:00.000Z');
    const applePayload = {
        key: appleKey,
        email: appleEmail,
        product: 'suite',
        plan: 'proplus_annual',
        maxDevices: appleMaxDevices,
        issuedAt: appleIssuedAt.toISOString(),
        expiresAt: appleExpiresAt.toISOString(),
    };
    const appleSigned = CryptoService.signPayload(applePayload);
    memoryStore.set(appleKey, {
        id: 'lic_apple_review',
        license_key: appleKey,
        customer_email: appleEmail,
        customer_name: 'Apple App Store Review',
        product_type: 'suite',
        plan_type: 'proplus_annual',
        status: 'active',
        max_activations: appleMaxDevices,
        signature: appleSigned.signature,
        signed_payload: appleSigned.canonical,
        issued_at: appleIssuedAt,
        expires_at: appleExpiresAt,
        activations: new Map(),
    });
}
if (config.nodeEnv !== 'production' || config.allowMemoryFallback) {
    initMemoryStore();
}
export class LicenseService {
    static canUseMemoryFallback() {
        return config.nodeEnv !== 'production' || config.allowMemoryFallback;
    }
    static isProductAuthorized(licenseProduct, requestedProduct) {
        const licProd = (licenseProduct || 'suite').trim().toLowerCase();
        const reqProd = (requestedProduct || '').trim().toLowerCase();
        if (!reqProd || reqProd === 'suite')
            return true;
        if (licProd === 'suite')
            return true;
        return licProd === reqProd;
    }
    static planIncludesZeroConfigRelay(plan, product) {
        const lowerPlan = (plan || '').trim().toLowerCase();
        const lowerProd = (product || 'suite').trim().toLowerCase();
        if (['pro+', 'proplus', 'proplus_monthly', 'proplus_annual', 'relay', 'family'].includes(lowerPlan)) {
            return true;
        }
        if (lowerProd === 'suite' && lowerPlan === 'lifetime') {
            return true;
        }
        return false;
    }
    static isDbConnError(err) {
        return (err?.code === 'ECONNREFUSED' ||
            err?.code === 'EPERM' ||
            err?.code === 'ETIMEDOUT' ||
            err?.code === 'ENOTFOUND' ||
            err?.code === 'PROTOCOL_CONNECTION_LOST' ||
            String(err?.message || '').includes('connect ECONNREFUSED') ||
            String(err?.message || '').includes('connect EPERM'));
    }
    /**
     * Generates and stores a new cryptographically signed license in MySQL (or dev memory fallback)
     */
    static async createLicense(options) {
        try {
            return await this.createLicenseDb(options);
        }
        catch (err) {
            if (this.isDbConnError(err) && this.canUseMemoryFallback()) {
                console.warn('[LicenseService] MySQL offline (dev mode), falling back to memory engine for createLicense:', err.message);
                return this.createLicenseMemory(options);
            }
            throw err;
        }
    }
    static async createLicenseDb(options) {
        const normalizedEmail = options.email.toLowerCase().trim();
        // ── Enforce 1 Trial per Email & Device ID ──
        if (options.planType === 'trial') {
            // 1. Check existing trial by Email Address
            const [existingTrials] = await dbPool.execute(`SELECT l.* FROM licenses l
         JOIN customers c ON l.customer_id = c.id
         WHERE c.email = ? AND l.plan_type = 'trial'`, [normalizedEmail]);
            if (existingTrials.length > 0) {
                const existing = existingTrials[0];
                const isExpired = existing.expires_at ? new Date(existing.expires_at) < new Date() : false;
                if (isExpired || existing.status === 'expired' || existing.status === 'revoked') {
                    throw new Error(`A 7-day free trial has already been used for ${normalizedEmail} and has expired. Please purchase a Pro license to continue.`);
                }
                else {
                    return {
                        licenseKey: existing.license_key,
                        signature: existing.signature,
                        signedPayload: existing.signed_payload,
                        expiresAt: existing.expires_at ? new Date(existing.expires_at) : null,
                    };
                }
            }
            // 2. Check existing trial by Device ID (Hardware UUID)
            if (options.deviceId && options.deviceId.trim()) {
                const cleanDeviceId = options.deviceId.trim();
                const [deviceTrials] = await dbPool.execute(`SELECT l.*, c.email as customer_email FROM license_activations la
           JOIN licenses l ON la.license_id = l.id
           JOIN customers c ON l.customer_id = c.id
           WHERE la.device_id = ? AND l.plan_type = 'trial'`, [cleanDeviceId]);
                if (deviceTrials.length > 0) {
                    const existing = deviceTrials[0];
                    const existingEmail = (existing.customer_email || '').toLowerCase().trim();
                    if (existingEmail && existingEmail !== normalizedEmail) {
                        throw new Error(`This device has already activated a 7-day free trial under another account (${existingEmail.substring(0, 3)}***). Only one free trial is allowed per device. Please sign in with your original account or upgrade to Ravn Pro.`);
                    }
                    const isExpired = existing.expires_at ? new Date(existing.expires_at) < new Date() : false;
                    if (isExpired || existing.status === 'expired' || existing.status === 'revoked') {
                        throw new Error(`This Mac (Device ID: ${cleanDeviceId.substring(0, 8)}...) has already used its 7-day free trial. Please purchase a Pro license to continue.`);
                    }
                    else {
                        return {
                            licenseKey: existing.license_key,
                            signature: existing.signature,
                            signedPayload: existing.signed_payload,
                            expiresAt: existing.expires_at ? new Date(existing.expires_at) : null,
                        };
                    }
                }
            }
        }
        // Upsert customer record
        const customerId = `cust_${crypto.randomBytes(12).toString('hex')}`;
        await dbPool.execute(`INSERT INTO customers (id, email, name)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE name = COALESCE(VALUES(name), name)`, [customerId, normalizedEmail, options.name ?? null]);
        const [customerRows] = await dbPool.execute(`SELECT id FROM customers WHERE email = ?`, [normalizedEmail]);
        const resolvedCustomerId = customerRows[0].id;
        // Generate unique license key & dates
        const licenseId = `lic_${crypto.randomBytes(12).toString('hex')}`;
        const licenseKey = CryptoService.generateLicenseKey();
        const issuedAt = new Date().toISOString();
        let expiresAt = options.expiresAt ?? null;
        let maxDevices = options.maxDevices ?? 1;
        if (!expiresAt) {
            if (options.planType === 'monthly' || options.planType === 'proplus_monthly') {
                const d = new Date();
                d.setMonth(d.getMonth() + 1);
                expiresAt = d;
            }
            else if (options.planType === 'annual' || options.planType === 'proplus_annual') {
                const d = new Date();
                d.setFullYear(d.getFullYear() + 1);
                expiresAt = d;
                if (options.planType === 'proplus_annual') {
                    maxDevices = options.maxDevices ?? 2;
                }
            }
            else if (options.planType === 'trial') {
                const d = new Date();
                d.setDate(d.getDate() + 7);
                expiresAt = d;
            }
            else if (options.planType === 'lifetime') {
                expiresAt = null;
                maxDevices = options.maxDevices ?? 2;
            }
            else if (options.planType === 'family') {
                expiresAt = null;
                maxDevices = options.maxDevices ?? 5;
            }
        }
        const prodType = options.productType || 'suite';
        const payload = {
            key: licenseKey,
            email: normalizedEmail,
            product: prodType,
            plan: options.planType,
            maxDevices,
            issuedAt,
            expiresAt: expiresAt ? expiresAt.toISOString() : null,
        };
        const { signature, canonical } = CryptoService.signPayload(payload);
        await dbPool.execute(`INSERT INTO licenses (
        id, license_key, customer_id, subscription_id, product_type, plan_type,
        status, max_activations, signature, signed_payload, issued_at, expires_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?)`, [
            licenseId,
            licenseKey,
            resolvedCustomerId,
            options.subscriptionId ?? null,
            prodType,
            options.planType,
            maxDevices,
            signature,
            canonical,
            new Date(issuedAt),
            expiresAt,
        ]);
        return {
            licenseKey,
            signature,
            signedPayload: canonical,
            expiresAt,
        };
    }
    static createLicenseMemory(options) {
        initMemoryStore();
        const normalizedEmail = options.email.toLowerCase().trim();
        if (options.planType === 'trial') {
            for (const rec of memoryStore.values()) {
                if (rec.plan_type === 'trial' && rec.customer_email.toLowerCase() === normalizedEmail) {
                    const isExpired = rec.expires_at ? new Date(rec.expires_at) < new Date() : false;
                    if (isExpired || rec.status === 'expired' || rec.status === 'revoked') {
                        throw new Error(`A 7-day free trial has already been used for ${normalizedEmail} and has expired. Please purchase a Pro license to continue.`);
                    }
                    return {
                        licenseKey: rec.license_key,
                        signature: rec.signature,
                        signedPayload: rec.signed_payload,
                        expiresAt: rec.expires_at,
                    };
                }
                if (options.deviceId && rec.plan_type === 'trial' && rec.activations.has(options.deviceId.trim())) {
                    throw new Error('This device has already used its 7-day free trial. Please purchase a Pro license to continue.');
                }
            }
        }
        const licenseKey = CryptoService.generateLicenseKey();
        const issuedAt = new Date().toISOString();
        let expiresAt = options.expiresAt ?? null;
        let maxDevices = options.maxDevices ?? 1;
        if (!expiresAt) {
            if (options.planType === 'monthly' || options.planType === 'proplus_monthly') {
                const d = new Date();
                d.setMonth(d.getMonth() + 1);
                expiresAt = d;
            }
            else if (options.planType === 'annual' || options.planType === 'proplus_annual') {
                const d = new Date();
                d.setFullYear(d.getFullYear() + 1);
                expiresAt = d;
                if (options.planType === 'proplus_annual') {
                    maxDevices = options.maxDevices ?? 2;
                }
            }
            else if (options.planType === 'trial') {
                const d = new Date();
                d.setDate(d.getDate() + 7);
                expiresAt = d;
            }
            else if (options.planType === 'lifetime') {
                expiresAt = null;
                maxDevices = options.maxDevices ?? 2;
            }
            else if (options.planType === 'family') {
                expiresAt = null;
                maxDevices = options.maxDevices ?? 5;
            }
        }
        const prodType = options.productType || 'suite';
        const payload = {
            key: licenseKey,
            email: normalizedEmail,
            product: prodType,
            plan: options.planType,
            maxDevices,
            issuedAt,
            expiresAt: expiresAt ? expiresAt.toISOString() : null,
        };
        const { signature, canonical } = CryptoService.signPayload(payload);
        memoryStore.set(licenseKey, {
            id: `lic_${crypto.randomBytes(8).toString('hex')}`,
            license_key: licenseKey,
            customer_email: normalizedEmail,
            customer_name: options.name,
            product_type: prodType,
            plan_type: options.planType,
            status: 'active',
            max_activations: maxDevices,
            signature,
            signed_payload: canonical,
            issued_at: new Date(issuedAt),
            expires_at: expiresAt,
            activations: new Map(),
        });
        return {
            licenseKey,
            signature,
            signedPayload: canonical,
            expiresAt,
        };
    }
    /**
     * Activates a license on a specific machine/device (Machine-Locking)
     */
    static async activateLicense(options) {
        try {
            return await this.activateLicenseDb(options);
        }
        catch (err) {
            if (this.isDbConnError(err) && this.canUseMemoryFallback()) {
                console.warn('[LicenseService] MySQL offline (dev mode), falling back to memory engine for activateLicense:', err.message);
                return this.activateLicenseMemory(options);
            }
            throw err;
        }
    }
    static async activateLicenseDb(options) {
        const key = options.licenseKey.trim().toUpperCase();
        const email = options.email ? options.email.trim().toLowerCase() : '';
        const [rows] = await dbPool.execute(`SELECT l.*, c.email as customer_email, c.name as customer_name
       FROM licenses l
       JOIN customers c ON l.customer_id = c.id
       WHERE l.license_key = ?`, [key]);
        if (rows.length === 0) {
            return { success: false, message: 'Invalid license key. Please check your key and try again.' };
        }
        const license = rows[0];
        if (license.status === 'revoked') {
            return { success: false, message: 'This license has been revoked. Reason: ' + (license.revocation_reason ?? 'Administrative action') };
        }
        if (license.status === 'suspended') {
            return { success: false, message: 'This license is currently suspended due to a billing issue. Please update your payment method.' };
        }
        if (license.status === 'expired' || (license.expires_at && new Date(license.expires_at) < new Date())) {
            return { success: false, message: 'This license has expired. Please upgrade or renew your subscription.' };
        }
        const isAppleReviewKey = AppleReviewSecurity.isReviewLicenseKey(license.license_key);
        if (isAppleReviewKey && !AppleReviewSecurity.isEnabled()) {
            return { success: false, message: 'This Apple App Store Review test license is currently disabled.' };
        }
        if (isAppleReviewKey && (!email || license.customer_email.toLowerCase() !== email)) {
            return { success: false, message: 'Apple App Store Review license requires the exact assigned Apple Review email address.' };
        }
        if (email && license.customer_email.toLowerCase() !== email) {
            return { success: false, message: 'The provided email address does not match the registered license holder.' };
        }
        const licenseProduct = (license.product_type || 'suite');
        if (!this.isProductAuthorized(licenseProduct, options.productType)) {
            return {
                success: false,
                message: `This license key is scoped for '${licenseProduct}' and cannot activate '${options.productType}'. Please purchase a standalone '${options.productType}' license at https://ravn.purrfectpal.studio/license.`,
            };
        }
        // Check device activations count
        const [countRows] = await dbPool.execute(`SELECT COUNT(*) as count FROM license_activations WHERE license_id = ? AND is_active = TRUE`, [license.id]);
        const activeCount = Number(countRows[0]?.count || 0);
        const [activeRows] = await dbPool.execute(`SELECT * FROM license_activations WHERE license_id = ? AND device_id = ? AND is_active = TRUE`, [license.id, options.deviceId]);
        if (activeRows.length === 0 && activeCount >= license.max_activations) {
            return {
                success: false,
                message: `Device seat limit reached (${activeCount}/${license.max_activations} active Macs). Please unlink a device on the License Portal or purchase extra Mac seats.`,
            };
        }
        let finalActiveCount = activeCount;
        if (activeRows.length === 0) {
            const activationId = `act_${crypto.randomBytes(12).toString('hex')}`;
            await dbPool.execute(`INSERT INTO license_activations (id, license_id, device_id, device_name, os_version, app_version, ip_address, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, TRUE)
         ON DUPLICATE KEY UPDATE
           device_name = VALUES(device_name),
           os_version = VALUES(os_version),
           app_version = VALUES(app_version),
           ip_address = VALUES(ip_address),
           is_active = TRUE,
           last_ping_at = CURRENT_TIMESTAMP`, [
                activationId,
                license.id,
                options.deviceId,
                options.deviceName ?? 'Mac Workstation',
                options.osVersion ?? 'macOS',
                options.appVersion ?? '2.5.0',
                options.ipAddress ?? null,
            ]);
            finalActiveCount = activeCount + 1;
            await dbPool.execute(`UPDATE licenses SET activations_count = ? WHERE id = ?`, [finalActiveCount, license.id]);
        }
        else {
            await dbPool.execute(`UPDATE license_activations SET device_name = COALESCE(?, device_name), os_version = COALESCE(?, os_version), app_version = COALESCE(?, app_version), ip_address = COALESCE(?, ip_address), last_ping_at = CURRENT_TIMESTAMP WHERE id = ?`, [options.deviceName ?? null, options.osVersion ?? null, options.appVersion ?? null, options.ipAddress ?? null, activeRows[0].id]);
        }
        const effectiveExpiresAt = isAppleReviewKey
            ? AppleReviewSecurity.computeShortLivedTokenExpiry(license.expires_at ? new Date(license.expires_at) : null)
            : license.expires_at
                ? new Date(license.expires_at)
                : null;
        const activationPayload = {
            key: license.license_key,
            email: license.customer_email,
            product: licenseProduct,
            plan: license.plan_type,
            maxDevices: license.max_activations,
            issuedAt: license.issued_at instanceof Date ? license.issued_at.toISOString() : new Date(license.issued_at).toISOString(),
            expiresAt: effectiveExpiresAt ? effectiveExpiresAt.toISOString() : null,
            hardwareId: options.deviceId,
        };
        const { signature, canonical } = CryptoService.signPayload(activationPayload);
        const token = Buffer.from(JSON.stringify({ payload: canonical, signature })).toString('base64');
        const resolvedProduct = licenseProduct;
        const unlockedProducts = resolvedProduct === 'suite'
            ? ['suite', 'player', 'dm', 'remote', 'kine', 'editor']
            : [resolvedProduct];
        const linkBundle = DeepLinkService.buildActivationLinks({
            productType: resolvedProduct,
            licenseKey: license.license_key,
            email: license.customer_email || options.email || '',
            token,
            deviceId: options.deviceId,
        });
        const protocolUrls = linkBundle.protocolUrls;
        await dbPool.execute(`INSERT INTO audit_logs (event_type, license_key, device_id, ip_address, details) VALUES (?, ?, ?, ?, ?)`, [
            'LICENSE_ACTIVATED',
            license.license_key,
            options.deviceId,
            options.ipAddress ?? null,
            JSON.stringify({ productType: resolvedProduct, requestedProduct: options.productType ?? null, plan: license.plan_type, deviceName: options.deviceName ?? 'Mac Workstation' }),
        ]).catch(() => null);
        return {
            success: true,
            message: 'License activated successfully on this device.',
            token,
            signature,
            signedPayload: canonical,
            licenseKey: license.license_key,
            customerEmail: license.customer_email,
            customerName: license.customer_name || undefined,
            productType: resolvedProduct,
            plan: license.plan_type,
            includesRelay: this.planIncludesZeroConfigRelay(license.plan_type, resolvedProduct),
            unlockedProducts,
            protocolUrls,
            universalLinks: linkBundle.universalLinks,
            primaryDeepLink: linkBundle.primaryCustomUrl,
            primaryUniversalLink: linkBundle.primaryUniversalUrl,
            deviceId: options.deviceId,
            deviceName: options.deviceName ?? 'Mac Workstation',
            expiresAt: effectiveExpiresAt ? effectiveExpiresAt.toISOString() : null,
            activationsRemaining: Math.max(0, license.max_activations - finalActiveCount),
            maxDevices: license.max_activations,
            activatedCount: finalActiveCount,
        };
    }
    static activateLicenseMemory(options) {
        initMemoryStore();
        const key = options.licenseKey.trim().toUpperCase();
        const email = options.email ? options.email.trim().toLowerCase() : '';
        const rec = memoryStore.get(key);
        if (!rec) {
            return { success: false, message: 'Invalid license key. Please check your key and try again.' };
        }
        if (rec.status === 'revoked') {
            return { success: false, message: 'This license has been revoked.' };
        }
        if (rec.expires_at && new Date(rec.expires_at) < new Date()) {
            return { success: false, message: 'This license has expired.' };
        }
        const isAppleReviewKey = AppleReviewSecurity.isReviewLicenseKey(rec.license_key);
        if (isAppleReviewKey && !AppleReviewSecurity.isEnabled()) {
            return { success: false, message: 'This Apple App Store Review test license is currently disabled.' };
        }
        if (isAppleReviewKey && (!email || rec.customer_email.toLowerCase() !== email)) {
            return { success: false, message: 'Apple App Store Review license requires the exact assigned Apple Review email address.' };
        }
        if (email && rec.customer_email.toLowerCase() !== email) {
            return { success: false, message: 'The provided email address does not match the registered license holder.' };
        }
        const memProduct = (rec.product_type || 'suite');
        if (options.productType &&
            options.productType !== 'suite' &&
            memProduct !== 'suite' &&
            memProduct !== options.productType) {
            return {
                success: false,
                message: `This license key is scoped for '${memProduct}' and cannot activate '${options.productType}'.`,
            };
        }
        if (!rec.activations.has(options.deviceId)) {
            if (rec.activations.size >= rec.max_activations) {
                return {
                    success: false,
                    message: `Device seat limit reached (${rec.activations.size}/${rec.max_activations} active Macs). Please unlink a device on the License Portal or purchase extra Mac seats.`,
                };
            }
            rec.activations.set(options.deviceId, {
                id: `act_${crypto.randomBytes(8).toString('hex')}`,
                device_id: options.deviceId,
                device_name: options.deviceName || 'Mac Workstation',
                os_version: options.osVersion || 'macOS',
                app_version: options.appVersion || '2.5.0',
                activated_at: new Date(),
                is_active: true,
            });
        }
        const effectiveExpiresAt = isAppleReviewKey
            ? AppleReviewSecurity.computeShortLivedTokenExpiry(rec.expires_at)
            : rec.expires_at;
        const activationPayload = {
            key: rec.license_key,
            email: rec.customer_email,
            product: memProduct,
            plan: rec.plan_type,
            maxDevices: rec.max_activations,
            issuedAt: rec.issued_at.toISOString(),
            expiresAt: effectiveExpiresAt ? effectiveExpiresAt.toISOString() : null,
            hardwareId: options.deviceId,
        };
        const { signature, canonical } = CryptoService.signPayload(activationPayload);
        const token = Buffer.from(JSON.stringify({ payload: canonical, signature })).toString('base64');
        const resolvedProduct = memProduct;
        const unlockedProducts = resolvedProduct === 'suite'
            ? ['suite', 'player', 'dm', 'remote', 'kine', 'editor']
            : [resolvedProduct];
        const linkBundle = DeepLinkService.buildActivationLinks({
            productType: resolvedProduct,
            licenseKey: rec.license_key,
            email: rec.customer_email || options.email || '',
            token,
            deviceId: options.deviceId,
        });
        const protocolUrls = linkBundle.protocolUrls;
        return {
            success: true,
            message: 'License activated successfully on this device.',
            token,
            signature,
            signedPayload: canonical,
            licenseKey: rec.license_key,
            customerEmail: rec.customer_email,
            customerName: rec.customer_name,
            productType: resolvedProduct,
            plan: rec.plan_type,
            includesRelay: this.planIncludesZeroConfigRelay(rec.plan_type, resolvedProduct),
            unlockedProducts,
            protocolUrls,
            universalLinks: linkBundle.universalLinks,
            primaryDeepLink: linkBundle.primaryCustomUrl,
            primaryUniversalLink: linkBundle.primaryUniversalUrl,
            deviceId: options.deviceId,
            deviceName: options.deviceName || 'Mac Workstation',
            expiresAt: effectiveExpiresAt ? effectiveExpiresAt.toISOString() : null,
            activationsRemaining: Math.max(0, rec.max_activations - rec.activations.size),
            maxDevices: rec.max_activations,
            activatedCount: rec.activations.size,
        };
    }
    /**
     * Cryptographically and authoritatively verifies a signed license payload against both Ed25519
     * and live database revocation / expiry / product-scope / hardware-seat records.
     */
    static async verifySignedActivation(options) {
        const { signedPayload, signature, deviceId, productType } = options;
        if (!signedPayload || !signature) {
            return { valid: false, revoked: false, error: 'signedPayload and signature are required.' };
        }
        const isSigValid = CryptoService.verifySignature(signedPayload, signature);
        if (!isSigValid) {
            return { valid: false, revoked: true, error: 'Digital signature invalid or tampered with.' };
        }
        const parsed = CryptoService.parseCanonicalPayload(signedPayload);
        if (!parsed) {
            return { valid: false, revoked: true, error: 'Malformed signed license payload.' };
        }
        if (AppleReviewSecurity.isReviewLicenseKey(parsed.key) && !AppleReviewSecurity.isEnabled()) {
            return { valid: false, revoked: true, error: 'This Apple App Store Review test license is currently disabled.' };
        }
        if (deviceId) {
            const cleanDev = deviceId.trim();
            if (!parsed.hardwareId || parsed.hardwareId !== cleanDev) {
                return { valid: false, revoked: true, error: 'License signature is not authorized for this hardware UUID.' };
            }
        }
        if (parsed.expiresAt) {
            const parsedExp = new Date(parsed.expiresAt);
            if (Number.isNaN(parsedExp.getTime()) || parsedExp < new Date()) {
                return { valid: false, revoked: true, error: 'This license has expired.' };
            }
        }
        const parsedProd = (parsed.product || 'suite');
        if (!this.isProductAuthorized(parsedProd, productType)) {
            return {
                valid: false,
                revoked: true,
                error: `This license is scoped for '${parsedProd}' and is not authorized for '${productType}'.`,
            };
        }
        // Live authoritative check against MySQL (revocations, suspensions, renewals, seat unlinks)
        try {
            const [rows] = await dbPool.execute(`SELECT id, license_key, product_type, plan_type, status, expires_at, revocation_reason
         FROM licenses
         WHERE license_key = ?
         LIMIT 1`, [parsed.key]);
            if (rows.length === 0) {
                return { valid: false, revoked: true, error: 'License key no longer exists on server.' };
            }
            const lic = rows[0];
            if (lic.status === 'revoked') {
                return {
                    valid: false,
                    revoked: true,
                    error: 'This license has been revoked: ' + (lic.revocation_reason || 'Administrative action'),
                };
            }
            if (lic.status === 'suspended') {
                return {
                    valid: false,
                    revoked: true,
                    error: 'This license is suspended due to a billing failure. Please update your payment method.',
                };
            }
            if (lic.status === 'expired' || (lic.expires_at && new Date(lic.expires_at) < new Date())) {
                return { valid: false, revoked: true, error: 'This license has expired. Please renew to continue.' };
            }
            const dbProd = (lic.product_type || 'suite');
            if (!this.isProductAuthorized(dbProd, productType)) {
                return {
                    valid: false,
                    revoked: true,
                    error: `This license is scoped for '${dbProd}' and cannot verify '${productType}'.`,
                };
            }
            if (deviceId) {
                const [actRows] = await dbPool.execute(`SELECT id, is_active FROM license_activations WHERE license_id = ? AND device_id = ? LIMIT 1`, [lic.id, deviceId.trim()]);
                if (actRows.length === 0 || !actRows[0].is_active) {
                    return {
                        valid: false,
                        revoked: true,
                        error: 'This device seat was unlinked or deactivated. Re-activate your license to restore access.',
                    };
                }
                await dbPool.execute(`UPDATE license_activations SET last_ping_at = CURRENT_TIMESTAMP WHERE id = ?`, [actRows[0].id]).catch(() => null);
            }
            return {
                valid: true,
                revoked: false,
                licenseKey: lic.license_key,
                productType: dbProd,
                plan: lic.plan_type,
                includesRelay: this.planIncludesZeroConfigRelay(lic.plan_type, dbProd),
                expiresAt: lic.expires_at ? new Date(lic.expires_at).toISOString() : null,
            };
        }
        catch (err) {
            if (this.isDbConnError(err) && this.canUseMemoryFallback()) {
                initMemoryStore();
                const rec = memoryStore.get(parsed.key);
                if (!rec || rec.status !== 'active') {
                    return { valid: false, revoked: true, error: 'License is inactive or revoked.' };
                }
                if (rec.expires_at && new Date(rec.expires_at) < new Date()) {
                    return { valid: false, revoked: true, error: 'License has expired.' };
                }
                if (deviceId && !rec.activations.has(deviceId.trim())) {
                    return { valid: false, revoked: true, error: 'Device seat is not active for this license.' };
                }
                return {
                    valid: true,
                    revoked: false,
                    licenseKey: rec.license_key,
                    productType: rec.product_type,
                    plan: rec.plan_type,
                    includesRelay: this.planIncludesZeroConfigRelay(rec.plan_type, rec.product_type),
                    expiresAt: rec.expires_at ? rec.expires_at.toISOString() : null,
                };
            }
            throw err;
        }
    }
    /**
     * Deactivates a license from a specific machine
     */
    static async deactivateLicense(licenseKey, deviceId) {
        try {
            return await this.deactivateLicenseDb(licenseKey, deviceId);
        }
        catch (err) {
            if (this.isDbConnError(err) && this.canUseMemoryFallback()) {
                return this.deactivateLicenseMemory(licenseKey, deviceId);
            }
            throw err;
        }
    }
    static async deactivateLicenseDb(licenseKey, deviceId) {
        const key = licenseKey.trim().toUpperCase();
        const [rows] = await dbPool.execute(`SELECT id FROM licenses WHERE license_key = ?`, [key]);
        if (rows.length === 0)
            return { success: false, message: 'License key not found.' };
        const licenseId = rows[0].id;
        await dbPool.execute(`UPDATE license_activations SET is_active = FALSE WHERE license_id = ? AND device_id = ?`, [licenseId, deviceId]);
        const [countRows] = await dbPool.execute(`SELECT COUNT(*) as count FROM license_activations WHERE license_id = ? AND is_active = TRUE`, [licenseId]);
        const activeCount = Number(countRows[0]?.count || 0);
        await dbPool.execute(`UPDATE licenses SET activations_count = ? WHERE id = ?`, [activeCount, licenseId]);
        await dbPool.execute(`INSERT INTO audit_logs (event_type, license_key, device_id, details) VALUES (?, ?, ?, ?)`, ['LICENSE_DEACTIVATED', key, deviceId, JSON.stringify({ remainingActiveSeats: activeCount })]).catch(() => null);
        return { success: true, message: 'Device deactivated successfully.' };
    }
    static deactivateLicenseMemory(licenseKey, deviceId) {
        initMemoryStore();
        const rec = memoryStore.get(licenseKey.trim().toUpperCase());
        if (!rec)
            return { success: false, message: 'License key not found.' };
        rec.activations.delete(deviceId);
        return { success: true, message: 'Device deactivated successfully.' };
    }
    /**
     * Revokes a license key permanently
     */
    static async revokeLicense(licenseKey, reason) {
        try {
            const key = licenseKey.trim().toUpperCase();
            const [result] = await dbPool.execute(`UPDATE licenses SET status = 'revoked', revoked_at = CURRENT_TIMESTAMP, revocation_reason = ? WHERE license_key = ?`, [reason, key]);
            return result.affectedRows > 0;
        }
        catch (err) {
            if (this.isDbConnError(err) && this.canUseMemoryFallback()) {
                const rec = memoryStore.get(licenseKey.trim().toUpperCase());
                if (rec) {
                    rec.status = 'revoked';
                    return true;
                }
                return false;
            }
            throw err;
        }
    }
    /**
     * Retrieves public license status, plan, signature validity, and active devices list
     */
    static async getLicenseDetails(licenseKey, email) {
        try {
            return await this.getLicenseDetailsDb(licenseKey, email);
        }
        catch (err) {
            if (this.isDbConnError(err) && this.canUseMemoryFallback()) {
                return this.getLicenseDetailsMemory(licenseKey, email);
            }
            throw err;
        }
    }
    static async getLicenseDetailsDb(licenseKey, email) {
        const key = licenseKey.trim().toUpperCase();
        const [rows] = await dbPool.execute(`SELECT l.*, c.email AS customer_email, c.name AS customer_name
       FROM licenses l
       LEFT JOIN customers c ON l.customer_id = c.id
       WHERE l.license_key = ?`, [key]);
        if (rows.length === 0) {
            return { found: false, valid: false, error: 'License key not found.' };
        }
        const license = rows[0];
        if (email && email.trim()) {
            const cleanEmail = email.trim().toLowerCase();
            if (license.customer_email && license.customer_email.toLowerCase() !== cleanEmail) {
                return { found: false, valid: false, error: 'The email address does not match this license record.' };
            }
        }
        const [deviceRows] = await dbPool.execute(`SELECT device_id, device_name, os_version, app_version, activated_at, last_ping_at
       FROM license_activations
       WHERE license_id = ? AND is_active = TRUE
       ORDER BY activated_at DESC`, [license.id]);
        const isExpired = license.expires_at ? new Date(license.expires_at) < new Date() : false;
        const isRevoked = license.status === 'revoked' || license.status === 'expired' || license.status === 'suspended';
        const resolvedProd = license.product_type || 'suite';
        const deepLinks = DeepLinkService.buildActivationLinks({
            productType: resolvedProd,
            licenseKey: license.license_key,
            email: license.customer_email || '',
        });
        return {
            found: true,
            valid: !isExpired && !isRevoked,
            licenseKey: license.license_key,
            email: license.customer_email || '',
            productType: resolvedProd,
            plan: license.plan_type,
            status: isExpired ? 'expired' : license.status,
            maxDevices: license.max_activations,
            deepLinks,
            activeDevices: deviceRows.map((d) => ({
                device_id: d.device_id,
                device_name: d.device_name || 'Mac',
                os_version: d.os_version || 'macOS',
                activated_at: d.activated_at ? new Date(d.activated_at).toISOString() : '',
                last_ping_at: d.last_ping_at ? new Date(d.last_ping_at).toISOString() : '',
            })),
            expiresAt: license.expires_at ? new Date(license.expires_at).toISOString() : null,
        };
    }
    static getLicenseDetailsMemory(licenseKey, email) {
        initMemoryStore();
        const key = licenseKey.trim().toUpperCase();
        const rec = memoryStore.get(key);
        if (!rec) {
            return { found: false, valid: false, error: 'License key not found.' };
        }
        if (email && email.trim()) {
            if (rec.customer_email.toLowerCase() !== email.trim().toLowerCase()) {
                return { found: false, valid: false, error: 'The email address does not match this license record.' };
            }
        }
        const isExpired = rec.expires_at ? new Date(rec.expires_at) < new Date() : false;
        const activeDevs = Array.from(rec.activations.values()).filter(a => a.is_active);
        const resolvedProd = rec.product_type || 'suite';
        const deepLinks = DeepLinkService.buildActivationLinks({
            productType: resolvedProd,
            licenseKey: rec.license_key,
            email: rec.customer_email,
        });
        return {
            found: true,
            valid: !isExpired && rec.status === 'active',
            licenseKey: rec.license_key,
            email: rec.customer_email,
            productType: resolvedProd,
            plan: rec.plan_type,
            status: isExpired ? 'expired' : rec.status,
            maxDevices: rec.max_activations,
            deepLinks,
            activeDevices: activeDevs.map(d => ({
                device_id: d.device_id,
                device_name: d.device_name,
                os_version: d.os_version,
                activated_at: d.activated_at.toISOString(),
                last_ping_at: d.activated_at.toISOString(),
            })),
            expiresAt: rec.expires_at ? rec.expires_at.toISOString() : null,
        };
    }
    /**
     * Retrieves existing active license key and details by customer email
     */
    static async getLicenseDetailsByEmail(email) {
        if (AppleReviewSecurity.isReviewEmail(email)) {
            return {
                found: false,
                valid: false,
                error: 'Apple App Store Review license cannot be looked up by email alone.',
            };
        }
        try {
            return await this.getLicenseDetailsByEmailDb(email);
        }
        catch (err) {
            if (this.isDbConnError(err) && this.canUseMemoryFallback()) {
                return this.getLicenseDetailsByEmailMemory(email);
            }
            throw err;
        }
    }
    static async getLicenseDetailsByEmailDb(email) {
        const cleanEmail = email.trim().toLowerCase();
        const [rows] = await dbPool.execute(`SELECT l.license_key FROM licenses l
       JOIN customers c ON l.customer_id = c.id
       WHERE c.email = ? AND l.status = 'active'
       ORDER BY l.issued_at DESC LIMIT 1`, [cleanEmail]);
        if (rows.length === 0) {
            return { found: false, valid: false, error: `No active license found for ${cleanEmail}.` };
        }
        return this.getLicenseDetails(rows[0].license_key, cleanEmail);
    }
    static getLicenseDetailsByEmailMemory(email) {
        initMemoryStore();
        const cleanEmail = email.trim().toLowerCase();
        for (const rec of memoryStore.values()) {
            if (rec.customer_email.toLowerCase() === cleanEmail && rec.status === 'active') {
                return this.getLicenseDetailsMemory(rec.license_key, cleanEmail);
            }
        }
        return { found: false, valid: false, error: `No active license found for ${cleanEmail}.` };
    }
    /**
     * Updates license attributes (productType, planType, maxDevices, status, expiresAt)
     */
    static async updateLicense(idOrKey, updates) {
        try {
            const [rows] = await dbPool.execute(`SELECT l.*, c.email AS customer_email, c.name AS customer_name
         FROM licenses l
         JOIN customers c ON l.customer_id = c.id
         WHERE l.id = ? OR l.license_key = ?`, [idOrKey, idOrKey.trim().toUpperCase()]);
            if (rows.length === 0) {
                return { success: false, message: 'License not found.' };
            }
            const existing = rows[0];
            const nextProduct = updates.productType || existing.product_type || 'suite';
            const nextPlan = updates.planType || existing.plan_type;
            const nextMaxDevices = updates.maxDevices !== undefined ? Math.max(1, updates.maxDevices) : existing.max_activations;
            const nextStatus = updates.status || existing.status;
            const nextExpiresAt = updates.expiresAt !== undefined ? updates.expiresAt : existing.expires_at;
            const nextRevokedAt = nextStatus === 'revoked' ? (existing.revoked_at || new Date()) : null;
            const nextReason = nextStatus === 'revoked' ? (updates.revocationReason ?? existing.revocation_reason ?? 'Revoked by admin') : null;
            const payload = {
                key: existing.license_key,
                email: existing.customer_email,
                product: nextProduct,
                plan: nextPlan,
                maxDevices: nextMaxDevices,
                issuedAt: existing.issued_at instanceof Date ? existing.issued_at.toISOString() : new Date(existing.issued_at).toISOString(),
                expiresAt: nextExpiresAt ? new Date(nextExpiresAt).toISOString() : null,
            };
            const { signature, canonical } = CryptoService.signPayload(payload);
            await dbPool.execute(`UPDATE licenses
         SET product_type = ?, plan_type = ?, max_activations = ?, status = ?,
             expires_at = ?, revoked_at = ?, revocation_reason = ?,
             signature = ?, signed_payload = ?
         WHERE id = ?`, [
                nextProduct,
                nextPlan,
                nextMaxDevices,
                nextStatus,
                nextExpiresAt,
                nextRevokedAt,
                nextReason,
                signature,
                canonical,
                existing.id,
            ]);
            const [updatedRows] = await dbPool.execute(`SELECT l.id, l.license_key, l.product_type, l.plan_type, l.status, l.max_activations, l.activations_count,
                l.issued_at, l.expires_at, l.revoked_at, l.revocation_reason,
                c.id as customer_id, c.email as customer_email, c.name as customer_name
         FROM licenses l
         JOIN customers c ON l.customer_id = c.id
         WHERE l.id = ?`, [existing.id]);
            return { success: true, message: 'License updated successfully.', license: updatedRows[0] };
        }
        catch (err) {
            if (this.isDbConnError(err) && this.canUseMemoryFallback()) {
                initMemoryStore();
                for (const rec of memoryStore.values()) {
                    if (rec.id === idOrKey || rec.license_key === idOrKey.trim().toUpperCase()) {
                        if (updates.productType)
                            rec.product_type = updates.productType;
                        if (updates.planType)
                            rec.plan_type = updates.planType;
                        if (updates.maxDevices !== undefined)
                            rec.max_activations = Math.max(1, updates.maxDevices);
                        if (updates.status && updates.status !== 'suspended')
                            rec.status = updates.status;
                        if (updates.expiresAt !== undefined)
                            rec.expires_at = updates.expiresAt;
                        return { success: true, message: 'License updated in fallback store.' };
                    }
                }
                return { success: false, message: 'License not found.' };
            }
            throw err;
        }
    }
    /**
     * Extends a license expiration date by `days` from max(now, currentExpiresAt)
     */
    static async extendLicense(idOrKey, days) {
        const safeDays = Math.max(1, Math.min(3650, days));
        try {
            const [rows] = await dbPool.execute(`SELECT id, license_key, expires_at FROM licenses WHERE id = ? OR license_key = ?`, [idOrKey, idOrKey.trim().toUpperCase()]);
            if (rows.length === 0) {
                return { success: false, message: 'License not found.' };
            }
            const row = rows[0];
            const baseDate = row.expires_at && new Date(row.expires_at) > new Date()
                ? new Date(row.expires_at)
                : new Date();
            baseDate.setDate(baseDate.getDate() + safeDays);
            const res = await this.updateLicense(row.id, {
                status: 'active',
                expiresAt: baseDate,
            });
            return {
                success: res.success,
                message: `License extended by ${safeDays} days.`,
                expiresAt: baseDate.toISOString(),
            };
        }
        catch (err) {
            throw err;
        }
    }
    /**
     * Permanently deletes a license and its hardware activations
     */
    static async deleteLicense(idOrKey) {
        const [rows] = await dbPool.execute(`SELECT id, license_key FROM licenses WHERE id = ? OR license_key = ?`, [idOrKey, idOrKey.trim().toUpperCase()]);
        if (rows.length === 0) {
            return { success: false, message: 'License not found.' };
        }
        const row = rows[0];
        await dbPool.execute(`DELETE FROM license_activations WHERE license_id = ?`, [row.id]);
        await dbPool.execute(`DELETE FROM licenses WHERE id = ?`, [row.id]);
        return { success: true, message: 'License permanently deleted.', licenseKey: row.license_key };
    }
}
