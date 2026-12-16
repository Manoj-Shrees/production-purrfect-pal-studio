"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LicenseController = void 0;
const crypto_1 = __importDefault(require("crypto"));
const connection_1 = require("../db/connection");
const appleReviewSecurity_1 = require("../utils/appleReviewSecurity");
const ALLOW_MEMORY_FALLBACK = process.env.NODE_ENV !== 'production' && process.env.ALLOW_MEMORY_FALLBACK === 'true';
const devFallbackRegistry = new Map([
    [
        'RAVN-PLAY-8KVR-PRO1-VIP9',
        {
            licenseKey: 'RAVN-PLAY-8KVR-PRO1-VIP9',
            productType: 'player',
            tier: 'lifetime',
            licensee: 'Player Cinema Dev VIP',
            email: 'player.vip@purrfectpal.studio',
            maxDevices: 3,
            devices: [],
            createdAt: '2026-12-02T09:30:00.000Z',
            expiresAt: null,
            status: 'active',
            isActive: true,
            isExpired: false,
            fromDatabase: false,
        },
    ],
    [
        appleReviewSecurity_1.PlayerAppleReviewSecurity.getReviewKey(),
        {
            licenseKey: appleReviewSecurity_1.PlayerAppleReviewSecurity.getReviewKey(),
            productType: 'suite',
            tier: 'yearly',
            licensee: 'Apple App Store Review',
            email: appleReviewSecurity_1.PlayerAppleReviewSecurity.getReviewEmail(),
            maxDevices: 3,
            devices: [],
            createdAt: '2026-12-14T00:00:00.000Z',
            expiresAt: '2027-03-31T23:59:59.000Z',
            status: 'active',
            isActive: true,
            isExpired: false,
            fromDatabase: false,
        },
    ],
]);
const SECRET_SIGNING_SALT = process.env.JWT_SECRET || 'ravn-studio-license-crypt-secret-2026';
function mapPlanToTier(planType) {
    const normalized = String(planType || '').trim().toLowerCase();
    if (normalized === 'monthly' || normalized === 'proplus_monthly' || normalized === 'trial') {
        return 'monthly';
    }
    if (normalized === 'lifetime') {
        return 'lifetime';
    }
    return 'yearly';
}
function buildSignature(cleanKey, tier, deviceId) {
    return crypto_1.default
        .createHash('sha256')
        .update(`${cleanKey}:${tier}:${deviceId}:${SECRET_SIGNING_SALT}`)
        .digest('hex');
}
async function loadLicenseFromDb(cleanKey) {
    const db = (0, connection_1.getDbPool)();
    const [rows] = await db.query(`SELECT l.id, l.license_key, COALESCE(l.product_type, 'suite') AS product_type,
            l.plan_type, l.status, l.max_activations, l.issued_at, l.expires_at,
            c.email AS customer_email, c.name AS customer_name
     FROM licenses l
     LEFT JOIN customers c ON l.customer_id = c.id
     WHERE UPPER(l.license_key) = ?
     LIMIT 1`, [cleanKey]);
    if (!rows || rows.length === 0)
        return null;
    const row = rows[0];
    const [actRows] = await db
        .query(`SELECT device_id, device_name, activated_at, app_version
       FROM license_activations
       WHERE license_id = ? AND is_active = 1
       ORDER BY activated_at ASC`, [row.id])
        .catch(() => [[]]);
    const mappedDevices = Array.isArray(actRows)
        ? actRows.map((d) => ({
            deviceId: d.device_id,
            deviceName: d.device_name || 'Apple Device',
            activatedAt: d.activated_at ? new Date(d.activated_at).toISOString() : new Date().toISOString(),
            appVersion: d.app_version || '2.5.0',
        }))
        : [];
    const expiresAtIso = row.expires_at ? new Date(row.expires_at).toISOString() : null;
    const isExpired = expiresAtIso ? new Date(expiresAtIso).getTime() <= Date.now() : false;
    const statusStr = String(row.status || 'revoked').toLowerCase();
    return {
        id: String(row.id),
        licenseKey: String(row.license_key).toUpperCase(),
        productType: (row.product_type || 'suite'),
        tier: mapPlanToTier(row.plan_type),
        licensee: row.customer_name || row.customer_email || 'Ravn Cinema Patron',
        email: row.customer_email || 'member@purrfectpal.studio',
        maxDevices: Math.max(1, Number(row.max_activations || 3)),
        devices: mappedDevices,
        createdAt: row.issued_at ? new Date(row.issued_at).toISOString() : new Date().toISOString(),
        expiresAt: expiresAtIso,
        status: statusStr,
        isActive: statusStr === 'active' && !isExpired,
        isExpired,
        fromDatabase: true,
    };
}
async function resolveLicense(cleanKey) {
    try {
        const fromDb = await loadLicenseFromDb(cleanKey);
        if (fromDb)
            return fromDb;
        return null;
    }
    catch (err) {
        if (ALLOW_MEMORY_FALLBACK) {
            return devFallbackRegistry.get(cleanKey) || null;
        }
        throw err;
    }
}
class LicenseController {
    static async getLicenseInfo(_req, res) {
        res.json({
            service: 'Ravn Cinema Pro License Server',
            endpoint: 'https://ravn.purrfectpal.studio/license',
            version: '2.5.0',
            status: 'active',
            methodsSupported: ['POST /license/activate', 'POST /license/verify', 'POST /license/deactivate'],
            supportedTiers: ['yearly', 'monthly', 'lifetime'],
            pricing: {
                currency: 'AUD',
                monthly: 'A$7.00',
                yearly: 'A$35.00',
                slots: 3,
            },
            documentation: 'https://ravn.purrfectpal.studio/docs/licensing',
        });
    }
    static async activateLicense(req, res) {
        try {
            const { licenseKey, email, deviceId, deviceName, osVersion, appVersion } = req.body || {};
            if (!licenseKey || typeof licenseKey !== 'string' || !licenseKey.trim()) {
                return res.status(400).json({
                    success: false,
                    valid: false,
                    error: 'Missing required field: licenseKey',
                });
            }
            const cleanKey = licenseKey.trim().toUpperCase();
            const appleCheck = appleReviewSecurity_1.PlayerAppleReviewSecurity.verifyAccess(req, {
                endpoint: 'activate',
                licenseKey: cleanKey,
                email: typeof email === 'string' ? email : undefined,
                osVersion: typeof osVersion === 'string' ? osVersion : undefined,
                deviceName: typeof deviceName === 'string' ? deviceName : undefined,
            });
            if (!appleCheck.allowed) {
                return res.status(403).json({
                    success: false,
                    valid: false,
                    code: appleCheck.code || 'APPLE_REVIEW_RESTRICTED',
                    error: appleCheck.error || 'Apple App Store Review license access denied.',
                });
            }
            const targetDeviceId = typeof deviceId === 'string' && deviceId.trim()
                ? deviceId.trim().slice(0, 120)
                : `device_${crypto_1.default.randomBytes(6).toString('hex')}`;
            const targetDeviceName = typeof deviceName === 'string' && deviceName.trim()
                ? deviceName.trim().slice(0, 240)
                : 'Ravn Player Device';
            const targetOsVersion = typeof osVersion === 'string' && osVersion.trim()
                ? osVersion.trim().slice(0, 60)
                : 'Apple OS';
            const targetAppVersion = typeof appVersion === 'string' && appVersion.trim()
                ? appVersion.trim().slice(0, 30)
                : '2.5.0';
            const clientIp = appleReviewSecurity_1.PlayerAppleReviewSecurity.extractClientIp(req).slice(0, 60);
            const license = await resolveLicense(cleanKey);
            if (!license) {
                return res.status(404).json({
                    success: false,
                    valid: false,
                    error: 'License key not found. Verify your key or generate one from Purrfect Pal Studio Admin.',
                });
            }
            if (license.isExpired || license.status === 'expired') {
                return res.status(403).json({
                    success: false,
                    valid: false,
                    error: 'This license key has expired. Please renew or extend it in Purrfect Pal Studio.',
                });
            }
            if (!license.isActive) {
                return res.status(403).json({
                    success: false,
                    valid: false,
                    error: `This license key is ${license.status || 'revoked'} and cannot be activated.`,
                });
            }
            if (license.productType !== 'suite' && license.productType !== 'player') {
                return res.status(403).json({
                    success: false,
                    valid: false,
                    error: `This license key is scoped for '${license.productType}' and cannot activate RAVN Player Pro.`,
                });
            }
            const existingDeviceIdx = license.devices.findIndex(d => d.deviceId === targetDeviceId);
            if (existingDeviceIdx < 0 && license.devices.length >= license.maxDevices) {
                return res.status(403).json({
                    success: false,
                    valid: false,
                    error: `Device limit reached (${license.maxDevices} active devices). Deactivate an old device to proceed.`,
                    maxDevices: license.maxDevices,
                    activeCount: license.devices.length,
                });
            }
            const nowIso = new Date().toISOString();
            if (license.fromDatabase && license.id) {
                const db = (0, connection_1.getDbPool)();
                const actId = `act_${crypto_1.default.randomBytes(10).toString('hex')}`;
                await db.query(`INSERT INTO license_activations (id, license_id, device_id, device_name, os_version, app_version, ip_address, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, TRUE)
           ON DUPLICATE KEY UPDATE
             device_name = VALUES(device_name),
             os_version = VALUES(os_version),
             app_version = VALUES(app_version),
             ip_address = VALUES(ip_address),
             is_active = TRUE,
             last_ping_at = CURRENT_TIMESTAMP`, [actId, license.id, targetDeviceId, targetDeviceName, targetOsVersion, targetAppVersion, clientIp]);
                await db.query(`UPDATE licenses l
           SET l.activations_count = (
             SELECT COUNT(*) FROM license_activations a WHERE a.license_id = l.id AND a.is_active = TRUE
           )
           WHERE l.id = ?`, [license.id]);
                await db
                    .query(`INSERT INTO audit_logs (event_type, license_key, device_id, ip_address, details)
             VALUES ('PLAYER_LICENSE_ACTIVATED', ?, ?, ?, ?)`, [cleanKey, targetDeviceId, clientIp, JSON.stringify({ deviceName: targetDeviceName, osVersion: targetOsVersion, appVersion: targetAppVersion })])
                    .catch(() => null);
            }
            if (existingDeviceIdx >= 0) {
                license.devices[existingDeviceIdx] = {
                    deviceId: targetDeviceId,
                    deviceName: targetDeviceName,
                    activatedAt: nowIso,
                    appVersion: targetAppVersion,
                };
            }
            else {
                license.devices.push({
                    deviceId: targetDeviceId,
                    deviceName: targetDeviceName,
                    activatedAt: nowIso,
                    appVersion: targetAppVersion,
                });
            }
            const signature = buildSignature(cleanKey, license.tier, targetDeviceId);
            const effectiveExpiresAt = appleCheck.isAppleReview
                ? appleReviewSecurity_1.PlayerAppleReviewSecurity.computeShortLivedExpiry(license.expiresAt)
                : license.expiresAt;
            return res.json({
                success: true,
                valid: true,
                productType: license.productType,
                tier: license.tier,
                licenseKey: cleanKey,
                licensee: license.licensee,
                email: license.email,
                maxDevices: license.maxDevices,
                activatedDevices: license.devices.length,
                deviceId: targetDeviceId,
                activatedAt: nowIso,
                expiresAt: effectiveExpiresAt,
                signature,
                devices: license.devices,
                message: `Successfully activated Ravn Cinema Pro (${license.tier.toUpperCase()}) for ${targetDeviceName}`,
            });
        }
        catch (err) {
            console.error('License activation error:', err);
            return res.status(500).json({
                success: false,
                valid: false,
                error: 'License activation service error: ' + err.message,
            });
        }
    }
    static async verifyLicense(req, res) {
        try {
            const { licenseKey, deviceId, signature } = req.body || {};
            if (!licenseKey || typeof licenseKey !== 'string' || !licenseKey.trim()) {
                return res.status(400).json({ valid: false, error: 'Missing licenseKey' });
            }
            const cleanKey = licenseKey.trim().toUpperCase();
            const appleCheck = appleReviewSecurity_1.PlayerAppleReviewSecurity.verifyAccess(req, {
                endpoint: 'verify',
                licenseKey: cleanKey,
            });
            if (!appleCheck.allowed) {
                return res.status(403).json({
                    valid: false,
                    code: appleCheck.code || 'APPLE_REVIEW_RESTRICTED',
                    error: appleCheck.error || 'Apple App Store Review license verification denied.',
                });
            }
            const license = await resolveLicense(cleanKey);
            if (!license) {
                return res.status(404).json({ valid: false, error: 'License key not found.' });
            }
            if (license.isExpired || license.status === 'expired') {
                return res.status(403).json({ valid: false, error: 'License key has expired.' });
            }
            if (!license.isActive) {
                return res.status(403).json({ valid: false, error: `License key is ${license.status || 'revoked'}.` });
            }
            if (license.productType !== 'suite' && license.productType !== 'player') {
                return res.status(403).json({
                    valid: false,
                    error: `License key is scoped for '${license.productType}' and not RAVN Player Pro.`,
                });
            }
            if (deviceId && typeof deviceId === 'string') {
                const cleanDeviceId = deviceId.trim();
                const activeOnDevice = license.devices.some(d => d.deviceId === cleanDeviceId);
                if (license.fromDatabase && !activeOnDevice) {
                    return res.status(403).json({
                        valid: false,
                        error: 'This device is no longer linked to the license key.',
                    });
                }
                if (signature && typeof signature === 'string') {
                    const expectedSig = buildSignature(cleanKey, license.tier, cleanDeviceId);
                    if (expectedSig !== signature) {
                        return res.status(401).json({ valid: false, error: 'Invalid license signature.' });
                    }
                }
                if (license.fromDatabase && license.id) {
                    const db = (0, connection_1.getDbPool)();
                    db.query('UPDATE license_activations SET last_ping_at = CURRENT_TIMESTAMP WHERE license_id = ? AND device_id = ? AND is_active = 1', [license.id, cleanDeviceId]).catch(() => null);
                }
            }
            return res.json({
                valid: true,
                productType: license.productType,
                tier: license.tier,
                licensee: license.licensee,
                expiresAt: license.expiresAt,
                activatedDevices: license.devices.length,
                maxDevices: license.maxDevices,
                devices: license.devices,
            });
        }
        catch (err) {
            return res.status(500).json({ valid: false, error: err.message });
        }
    }
    static async listDevices(req, res) {
        try {
            const licenseKey = (req.body?.licenseKey || req.query?.licenseKey);
            if (!licenseKey) {
                return res.status(400).json({ success: false, error: 'Missing licenseKey parameter' });
            }
            const cleanKey = licenseKey.trim().toUpperCase();
            const emailParam = (req.body?.email || req.query?.email);
            const appleCheck = appleReviewSecurity_1.PlayerAppleReviewSecurity.verifyAccess(req, {
                endpoint: 'devices',
                licenseKey: cleanKey,
                email: emailParam,
            });
            if (!appleCheck.allowed) {
                return res.status(403).json({
                    success: false,
                    code: appleCheck.code || 'APPLE_REVIEW_RESTRICTED',
                    error: appleCheck.error || 'Apple App Store Review device list denied.',
                });
            }
            const license = await resolveLicense(cleanKey);
            if (!license || !license.isActive) {
                return res.status(404).json({ success: false, error: 'License key not found or inactive' });
            }
            return res.json({
                success: true,
                maxDevices: license.maxDevices,
                activeCount: license.devices.length,
                devices: license.devices,
            });
        }
        catch (err) {
            return res.status(500).json({ success: false, error: err.message });
        }
    }
    static async revokeDevice(req, res) {
        try {
            const { licenseKey, deviceId } = req.body || {};
            if (!licenseKey || !deviceId) {
                return res.status(400).json({ success: false, error: 'Missing licenseKey or deviceId' });
            }
            const cleanKey = String(licenseKey).trim().toUpperCase();
            const cleanDeviceId = String(deviceId).trim();
            const appleCheck = appleReviewSecurity_1.PlayerAppleReviewSecurity.verifyAccess(req, {
                endpoint: 'revoke',
                licenseKey: cleanKey,
                email: typeof req.body?.email === 'string' ? req.body.email : undefined,
            });
            if (!appleCheck.allowed) {
                return res.status(403).json({
                    success: false,
                    code: appleCheck.code || 'APPLE_REVIEW_RESTRICTED',
                    error: appleCheck.error || 'Apple App Store Review access denied.',
                });
            }
            const db = (0, connection_1.getDbPool)();
            await db
                .query(`UPDATE license_activations a
           JOIN licenses l ON a.license_id = l.id
           SET a.is_active = FALSE
           WHERE UPPER(l.license_key) = ? AND a.device_id = ?`, [cleanKey, cleanDeviceId])
                .catch(() => null);
            await db
                .query(`UPDATE licenses l
           SET l.activations_count = (
             SELECT COUNT(*) FROM license_activations a WHERE a.license_id = l.id AND a.is_active = TRUE
           )
           WHERE UPPER(l.license_key) = ?`, [cleanKey])
                .catch(() => null);
            const license = await resolveLicense(cleanKey);
            if (!license) {
                return res.status(404).json({ success: false, error: 'License key not found' });
            }
            license.devices = license.devices.filter(d => d.deviceId !== cleanDeviceId);
            return res.json({
                success: true,
                message: 'Device revoked from slot successfully.',
                maxDevices: license.maxDevices,
                activeCount: license.devices.length,
                devices: license.devices,
            });
        }
        catch (err) {
            return res.status(500).json({ success: false, error: err.message });
        }
    }
    static async renameDevice(req, res) {
        try {
            const { licenseKey, deviceId, newName } = req.body || {};
            if (!licenseKey || !deviceId || !newName) {
                return res.status(400).json({ success: false, error: 'Missing licenseKey, deviceId, or newName' });
            }
            const cleanKey = String(licenseKey).trim().toUpperCase();
            const cleanDeviceId = String(deviceId).trim();
            const trimmedName = String(newName).trim().slice(0, 240);
            const db = (0, connection_1.getDbPool)();
            await db
                .query(`UPDATE license_activations a
           JOIN licenses l ON a.license_id = l.id
           SET a.device_name = ?
           WHERE UPPER(l.license_key) = ? AND a.device_id = ?`, [trimmedName, cleanKey, cleanDeviceId])
                .catch(() => null);
            const license = await resolveLicense(cleanKey);
            if (!license) {
                return res.status(404).json({ success: false, error: 'License key not found' });
            }
            const target = license.devices.find(d => d.deviceId === cleanDeviceId);
            if (!target) {
                return res.status(404).json({ success: false, error: 'Device ID not found in this license' });
            }
            target.deviceName = trimmedName;
            return res.json({
                success: true,
                message: 'Device slot renamed successfully.',
                devices: license.devices,
            });
        }
        catch (err) {
            return res.status(500).json({ success: false, error: err.message });
        }
    }
    static async deactivateLicense(req, res) {
        try {
            const { licenseKey, deviceId } = req.body || {};
            if (!licenseKey || !deviceId) {
                return res.status(400).json({ success: false, error: 'Missing licenseKey or deviceId' });
            }
            const cleanKey = String(licenseKey).trim().toUpperCase();
            const cleanDeviceId = String(deviceId).trim();
            const appleCheck = appleReviewSecurity_1.PlayerAppleReviewSecurity.verifyAccess(req, {
                endpoint: 'deactivate',
                licenseKey: cleanKey,
                email: typeof req.body?.email === 'string' ? req.body.email : undefined,
            });
            if (!appleCheck.allowed) {
                return res.status(403).json({
                    success: false,
                    code: appleCheck.code || 'APPLE_REVIEW_RESTRICTED',
                    error: appleCheck.error || 'Apple App Store Review access denied.',
                });
            }
            const db = (0, connection_1.getDbPool)();
            await db
                .query(`UPDATE license_activations a
           JOIN licenses l ON a.license_id = l.id
           SET a.is_active = FALSE
           WHERE UPPER(l.license_key) = ? AND a.device_id = ?`, [cleanKey, cleanDeviceId])
                .catch(() => null);
            await db
                .query(`UPDATE licenses l
           SET l.activations_count = (
             SELECT COUNT(*) FROM license_activations a WHERE a.license_id = l.id AND a.is_active = TRUE
           )
           WHERE UPPER(l.license_key) = ?`, [cleanKey])
                .catch(() => null);
            const license = await resolveLicense(cleanKey);
            if (!license) {
                return res.status(404).json({ success: false, error: 'License key not found' });
            }
            license.devices = license.devices.filter(d => d.deviceId !== cleanDeviceId);
            return res.json({
                success: true,
                message: 'Device successfully released from license.',
                remainingDevices: license.devices.length,
                maxDevices: license.maxDevices,
            });
        }
        catch (err) {
            return res.status(500).json({ success: false, error: err.message });
        }
    }
}
exports.LicenseController = LicenseController;
