"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.syncLicenseActivationMiddleware = syncLicenseActivationMiddleware;
const crypto_1 = __importDefault(require("crypto"));
const connection_1 = require("../db/connection");
/**
 * Intercepts successful `/license/activate` responses from LicenseController
 * and persists the device activation + activation count into shared MySQL `ravn_db`
 * so Ravn License Manager and Download Manager stay synchronized.
 */
function syncLicenseActivationMiddleware(req, res, next) {
    const originalJson = res.json.bind(res);
    res.json = ((payload) => {
        try {
            const ok = res.statusCode >= 200 && res.statusCode < 300 && payload?.success !== false && payload?.valid !== false;
            const rawKey = req.body?.licenseKey || payload?.licenseKey;
            const rawDeviceId = req.body?.deviceId || payload?.deviceId;
            if (ok && rawKey && rawDeviceId) {
                const cleanKey = String(rawKey).trim().toUpperCase();
                const deviceId = String(rawDeviceId).trim();
                const deviceName = String(req.body?.deviceName || payload?.deviceName || 'Ravn Player Device').slice(0, 240);
                const osVersion = String(req.body?.osVersion || payload?.platform || 'macOS/iOS').slice(0, 60);
                const appVersion = String(req.body?.appVersion || '2.5.0').slice(0, 30);
                const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').slice(0, 60);
                const db = (0, connection_1.getDbPool)();
                void (async () => {
                    try {
                        const [licRows] = await db.query('SELECT id FROM licenses WHERE license_key = ? LIMIT 1', [cleanKey]);
                        if (Array.isArray(licRows) && licRows.length > 0) {
                            const licenseId = licRows[0].id;
                            const actId = `act_${crypto_1.default.randomBytes(10).toString('hex')}`;
                            await db.query(`INSERT INTO license_activations (id, license_id, device_id, device_name, os_version, app_version, ip_address, is_active)
                 VALUES (?, ?, ?, ?, ?, ?, ?, TRUE)
                 ON DUPLICATE KEY UPDATE
                   device_name = VALUES(device_name),
                   os_version = VALUES(os_version),
                   app_version = VALUES(app_version),
                   ip_address = VALUES(ip_address),
                   is_active = TRUE,
                   last_ping_at = CURRENT_TIMESTAMP`, [actId, licenseId, deviceId, deviceName, osVersion, appVersion, ip]);
                            await db.query(`UPDATE licenses l
                 SET l.activations_count = (
                   SELECT COUNT(*) FROM license_activations a WHERE a.license_id = l.id AND a.is_active = TRUE
                 )
                 WHERE l.id = ?`, [licenseId]);
                            await db.query(`INSERT INTO audit_logs (event_type, license_key, device_id, ip_address, details)
                 VALUES ('PLAYER_LICENSE_ACTIVATED', ?, ?, ?, ?)`, [cleanKey, deviceId, ip, JSON.stringify({ deviceName, osVersion, appVersion })]).catch(() => null);
                        }
                    }
                    catch (err) {
                        console.warn('[SyncLicenseActivation] Non-blocking DB sync skipped:', err.message);
                    }
                })();
            }
        }
        catch {
            // Never block client activation response
        }
        return originalJson(payload);
    });
    next();
}
