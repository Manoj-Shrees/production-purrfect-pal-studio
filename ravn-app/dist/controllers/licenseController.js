import { LicenseService } from '../services/licenseService.js';
import { CryptoService } from '../services/cryptoService.js';
import { EmailService } from '../services/emailService.js';
import { AppleReviewSecurity } from '../services/appleReviewSecurity.js';
import { DeepLinkService } from '../services/deepLinkService.js';
import { AdminController } from './adminController.js';
const VALID_PRODUCT_TYPES = new Set(['suite', 'player', 'dm', 'remote', 'kine', 'editor']);
const PUBLIC_TRIAL_PRODUCTS = new Set(['player', 'dm', 'remote']);
function normalizeProductType(raw) {
    if (typeof raw !== 'string' || !raw.trim())
        return undefined;
    const lower = raw.trim().toLowerCase();
    if (lower === 'remote-play' || lower === 'remote_play' || lower === 'remoteplay')
        return 'remote';
    if (VALID_PRODUCT_TYPES.has(lower)) {
        return lower;
    }
    return undefined;
}
export class LicenseController {
    /**
     * POST /api/v1/license/activate
     */
    static async activate(req, res) {
        try {
            const { licenseKey, email, deviceId, deviceName, osVersion, appVersion, productType } = req.body;
            if (!licenseKey || !deviceId) {
                res.status(400).json({
                    success: false,
                    error: 'Missing required parameters: licenseKey and deviceId are required.',
                });
                return;
            }
            const normalizedProduct = normalizeProductType(productType);
            if (productType !== undefined && productType !== '' && !normalizedProduct) {
                res.status(400).json({
                    success: false,
                    error: 'Invalid productType specified.',
                });
                return;
            }
            const ipAddress = AppleReviewSecurity.extractClientIp(req);
            const userAgent = typeof req.headers?.['user-agent'] === 'string' ? req.headers['user-agent'] : '';
            const reviewSecret = AppleReviewSecurity.extractReviewSecret(req);
            const isAdmin = AdminController.isAuthorizedAdminRequest(req);
            const appleGuard = AppleReviewSecurity.authorizeRequest({
                endpoint: 'activate',
                licenseKey: String(licenseKey),
                email: email ? String(email) : '',
                ipAddress,
                osVersion: osVersion ? String(osVersion) : undefined,
                deviceName: deviceName ? String(deviceName) : undefined,
                userAgent,
                deviceId: String(deviceId),
                reviewSecret,
                isAdmin,
            });
            if (!appleGuard.allowed) {
                res.status(appleGuard.statusCode || 403).json({
                    success: false,
                    code: appleGuard.code || 'APPLE_REVIEW_RESTRICTED',
                    error: appleGuard.reason || 'Apple App Store Review license access denied.',
                });
                return;
            }
            const result = await LicenseService.activateLicense({
                licenseKey: String(licenseKey),
                email: email ? String(email) : '',
                deviceId: String(deviceId),
                deviceName: deviceName ? String(deviceName) : undefined,
                osVersion: osVersion ? String(osVersion) : undefined,
                appVersion: appVersion ? String(appVersion) : undefined,
                ipAddress,
                productType: normalizedProduct,
            });
            if (!result.success) {
                res.status(400).json(result);
                return;
            }
            res.status(200).json(result);
        }
        catch (err) {
            console.error('[LicenseController.activate] Error:', err);
            res.status(500).json({ success: false, error: 'Internal activation error.' });
        }
    }
    /**
     * POST /api/v1/license/deactivate
     */
    static async deactivate(req, res) {
        try {
            const { licenseKey, deviceId } = req.body;
            if (!licenseKey || !deviceId) {
                res.status(400).json({ success: false, error: 'licenseKey and deviceId are required.' });
                return;
            }
            const appleGuard = AppleReviewSecurity.authorizeRequest({
                endpoint: 'deactivate',
                licenseKey: String(licenseKey),
                email: req.body?.email ? String(req.body.email) : undefined,
                ipAddress: AppleReviewSecurity.extractClientIp(req),
                userAgent: typeof req.headers?.['user-agent'] === 'string' ? req.headers['user-agent'] : '',
                deviceId: String(deviceId),
                reviewSecret: AppleReviewSecurity.extractReviewSecret(req),
                isAdmin: AdminController.isAuthorizedAdminRequest(req),
            });
            if (!appleGuard.allowed) {
                res.status(appleGuard.statusCode || 403).json({
                    success: false,
                    code: appleGuard.code || 'APPLE_REVIEW_RESTRICTED',
                    error: appleGuard.reason || 'Apple App Store Review license access denied.',
                });
                return;
            }
            const result = await LicenseService.deactivateLicense(String(licenseKey), String(deviceId));
            res.status(200).json(result);
        }
        catch (err) {
            console.error('[LicenseController.deactivate] Error:', err);
            res.status(500).json({ success: false, error: 'Deactivation error.' });
        }
    }
    /**
     * POST /api/v1/license/lookup
     * Returns license details, plan, active devices, and signature status for the web portal
     */
    static async lookup(req, res) {
        try {
            const { licenseKey, email } = req.body;
            if (!licenseKey && !email) {
                res.status(400).json({ success: false, error: 'A license key or registered email address is required.' });
                return;
            }
            const appleGuard = AppleReviewSecurity.authorizeRequest({
                endpoint: 'lookup',
                licenseKey: licenseKey ? String(licenseKey) : undefined,
                email: email ? String(email) : undefined,
                ipAddress: AppleReviewSecurity.extractClientIp(req),
                userAgent: typeof req.headers?.['user-agent'] === 'string' ? req.headers['user-agent'] : '',
                reviewSecret: AppleReviewSecurity.extractReviewSecret(req),
                isAdmin: AdminController.isAuthorizedAdminRequest(req),
            });
            if (!appleGuard.allowed) {
                res.status(appleGuard.statusCode || 403).json({
                    success: false,
                    code: appleGuard.code || 'APPLE_REVIEW_RESTRICTED',
                    error: appleGuard.reason || 'Apple App Store Review license lookup denied.',
                });
                return;
            }
            let result;
            if (licenseKey && String(licenseKey).trim()) {
                result = await LicenseService.getLicenseDetails(String(licenseKey).trim(), email ? String(email).trim() : undefined);
            }
            else if (email && String(email).trim()) {
                result = await LicenseService.getLicenseDetailsByEmail(String(email).trim());
            }
            else {
                res.status(400).json({ success: false, error: 'Please provide a valid license key or email.' });
                return;
            }
            if (!result.found) {
                res.status(404).json({ success: false, error: result.error || 'No active license found.' });
                return;
            }
            res.status(200).json({ success: true, ...result });
        }
        catch (err) {
            console.error('[LicenseController.lookup] Error:', err);
            res.status(500).json({ success: false, error: 'Lookup error.' });
        }
    }
    /**
     * POST /api/v1/license/verify
     * Verifies an Ed25519 digital signature AND authoritative DB status (revocation, expiry, product scope, device seat)
     */
    static async verify(req, res) {
        try {
            const { signedPayload, signature, deviceId, productType } = req.body;
            if (!signedPayload || !signature) {
                res.status(400).json({ success: false, valid: false, revoked: false, error: 'signedPayload and signature are required.' });
                return;
            }
            const parsedPreview = CryptoService.parseCanonicalPayload(String(signedPayload));
            if (parsedPreview && AppleReviewSecurity.isReviewTarget(parsedPreview.key, parsedPreview.email)) {
                const appleGuard = AppleReviewSecurity.authorizeRequest({
                    endpoint: 'verify',
                    licenseKey: parsedPreview.key,
                    email: parsedPreview.email,
                    ipAddress: AppleReviewSecurity.extractClientIp(req),
                    userAgent: typeof req.headers?.['user-agent'] === 'string' ? req.headers['user-agent'] : '',
                    deviceId: deviceId ? String(deviceId) : parsedPreview.hardwareId,
                    reviewSecret: AppleReviewSecurity.extractReviewSecret(req),
                    isAdmin: AdminController.isAuthorizedAdminRequest(req),
                });
                if (!appleGuard.allowed) {
                    res.status(appleGuard.statusCode || 403).json({
                        success: false,
                        valid: false,
                        revoked: true,
                        code: appleGuard.code || 'APPLE_REVIEW_RESTRICTED',
                        error: appleGuard.reason || 'Apple App Store Review license verification denied.',
                    });
                    return;
                }
            }
            const normalizedProduct = normalizeProductType(productType);
            const result = await LicenseService.verifySignedActivation({
                signedPayload: String(signedPayload),
                signature: String(signature),
                deviceId: deviceId ? String(deviceId) : undefined,
                productType: normalizedProduct,
            });
            if (!result.valid) {
                res.status(result.revoked ? 403 : 400).json({
                    success: false,
                    valid: false,
                    revoked: result.revoked,
                    error: result.error || 'Digital signature invalid or license revoked.',
                });
                return;
            }
            res.status(200).json({
                success: true,
                valid: true,
                revoked: false,
                licenseKey: result.licenseKey,
                productType: result.productType,
                plan: result.plan,
                includesRelay: Boolean(result.includesRelay),
                expiresAt: result.expiresAt ?? null,
                message: 'Ed25519 cryptographic signature authentic and license active.',
            });
        }
        catch (err) {
            console.error('[LicenseController.verify] Error:', err);
            res.status(503).json({ success: false, valid: false, revoked: false, error: 'Verification service temporarily unavailable.' });
        }
    }
    /**
     * GET /api/v1/license/public-key
     * Returns the server's Ed25519 public key for client-side offline verification
     */
    static async getPublicKey(_req, res) {
        const publicKey = CryptoService.getPublicKey();
        if (!publicKey) {
            res.status(503).json({ success: false, error: 'Public verification key is not configured.' });
            return;
        }
        res.status(200).json({
            algorithm: 'Ed25519',
            format: 'raw-32-base64',
            publicKey,
        });
    }
    /**
     * POST /api/v1/license/start-trial
     * Instantly provisions an Ed25519-signed 7-day trial license without requiring payment
     */
    static async startTrial(req, res) {
        try {
            const { email, name, deviceId, productType } = req.body;
            const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
            if (!cleanEmail || !cleanEmail.includes('@') || !cleanEmail.includes('.')) {
                res.status(400).json({ success: false, error: 'A valid email address is required to receive your trial license.' });
                return;
            }
            const prod = normalizeProductType(productType) || 'player';
            if (prod === 'editor' || prod === 'kine') {
                const label = prod === 'kine' ? 'RAVN Kine AI Studio' : 'RAVN Video Editor Studio';
                res.status(400).json({
                    success: false,
                    error: `Licensing for ${label} is currently in closed beta. Please join the creator waitlist.`,
                });
                return;
            }
            if (!PUBLIC_TRIAL_PRODUCTS.has(prod)) {
                res.status(400).json({
                    success: false,
                    error: 'Public 7-day trials are issued per product (player, dm, or remote). Please select a specific RAVN app.',
                });
                return;
            }
            const license = await LicenseService.createLicense({
                email: cleanEmail,
                name: name ? String(name).trim() : undefined,
                productType: prod,
                planType: 'trial',
                maxDevices: 1,
                deviceId: deviceId ? String(deviceId).trim() : undefined,
            });
            // Send 7-day trial email asynchronously
            EmailService.sendTrialLicenseEmail({
                email: cleanEmail,
                name: name ? String(name).trim() : undefined,
                licenseKey: license.licenseKey,
                expiresAt: license.expiresAt,
                productType: prod,
            }).catch(err => {
                console.error('[LicenseController.startTrial] Non-blocking email error:', err.message);
            });
            const deepLinks = DeepLinkService.buildActivationLinks({
                productType: prod,
                licenseKey: license.licenseKey,
                email: cleanEmail,
            });
            res.status(200).json({
                success: true,
                licenseKey: license.licenseKey,
                productType: prod,
                plan: 'trial',
                days: 7,
                expiresAt: license.expiresAt,
                deepLinks,
                message: 'Your 7-Day Free Trial license has been successfully minted and emailed to you.',
            });
        }
        catch (err) {
            const msg = String(err?.message || 'Could not generate trial license.');
            if (msg.includes('already been used') || msg.includes('already activated') || msg.includes('already used')) {
                res.status(409).json({ success: false, error: msg });
                return;
            }
            console.error('[LicenseController.startTrial] Error:', err);
            res.status(500).json({ success: false, error: 'Could not generate trial license.' });
        }
    }
}
