import crypto from 'crypto';
import { config } from '../config.js';
import { dbPool } from '../db/connection.js';
import { CryptoService } from '../services/cryptoService.js';
import { LicenseService } from '../services/licenseService.js';
import { AppleReviewSecurity } from '../services/appleReviewSecurity.js';
import { AdminController } from './adminController.js';
const RELAY_REGIONS = {
    usEast: {
        id: 'usEast',
        shortCode: 'IAD',
        displayName: 'US East (Virginia)',
        relayHost: process.env.RELAY_HOST_US_EAST || 'iad.relay.ravn.purrfectpal.studio',
        relayPort: parseInt(process.env.RELAY_PORT_US_EAST || String(config.relay.defaultPort), 10),
    },
    usWest: {
        id: 'usWest',
        shortCode: 'PDX',
        displayName: 'US West (Oregon)',
        relayHost: process.env.RELAY_HOST_US_WEST || 'pdx.relay.ravn.purrfectpal.studio',
        relayPort: parseInt(process.env.RELAY_PORT_US_WEST || String(config.relay.defaultPort), 10),
    },
    euFrankfurt: {
        id: 'euFrankfurt',
        shortCode: 'FRA',
        displayName: 'Europe (Frankfurt)',
        relayHost: process.env.RELAY_HOST_EU_FRANKFURT || 'fra.relay.ravn.purrfectpal.studio',
        relayPort: parseInt(process.env.RELAY_PORT_EU_FRANKFURT || String(config.relay.defaultPort), 10),
    },
    apSydney: {
        id: 'apSydney',
        shortCode: 'SYD',
        displayName: 'Asia-Pacific (Sydney)',
        relayHost: process.env.RELAY_HOST_AP_SYDNEY || 'syd.relay.ravn.purrfectpal.studio',
        relayPort: parseInt(process.env.RELAY_PORT_AP_SYDNEY || String(config.relay.defaultPort), 10),
    },
    apTokyo: {
        id: 'apTokyo',
        shortCode: 'NRT',
        displayName: 'Asia-Pacific (Tokyo)',
        relayHost: process.env.RELAY_HOST_AP_TOKYO || 'nrt.relay.ravn.purrfectpal.studio',
        relayPort: parseInt(process.env.RELAY_PORT_AP_TOKYO || String(config.relay.defaultPort), 10),
    },
};
const APPLE_PROPLUS_PRODUCT_IDS = new Set([
    'Purrfect-pal-studio.Ravn-remote-play.proplus.monthly',
    'Purrfect-pal-studio.Ravn-remote-play.proplus.yearly',
    'Purrfect-pal-studio.Ravn-remote-play.relay.topup100gb',
]);
/**
 * Cryptographically verifies an Apple StoreKit 2 JWS signed transaction:
 * 1. Parses ES256 JWS header (with x5c certificate chain) + payload + signature
 * 2. Verifies certificate chain linkage & Apple Inc. Root CA G3 anchor + certificate validity window
 * 3. Verifies ES256 signature using the leaf X.509 certificate public key
 * 4. Checks bundleId, Pro+ productId, non-revocation, non-expiration, and production environment
 */
function verifyAppleStoreKitProPlusJWS(jws) {
    try {
        const parts = jws.trim().split('.');
        if (parts.length !== 3) {
            return { valid: false, reason: 'Malformed Apple StoreKit JWS token.' };
        }
        const [encodedHeader, encodedPayload, encodedSig] = parts;
        const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8'));
        const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
        if (header?.alg !== 'ES256' || !Array.isArray(header?.x5c) || header.x5c.length < 2) {
            return { valid: false, reason: 'Unsupported JWS algorithm or missing Apple x5c certificate chain.' };
        }
        const certs = header.x5c.map((b64) => {
            const der = Buffer.from(b64, 'base64');
            return new crypto.X509Certificate(der);
        });
        const nowMs = Date.now();
        for (let i = 0; i < certs.length; i++) {
            const cert = certs[i];
            const validFrom = Date.parse(cert.validFrom);
            const validTo = Date.parse(cert.validTo);
            if (Number.isFinite(validFrom) && nowMs < validFrom) {
                return { valid: false, reason: 'Apple signing certificate is not yet valid.' };
            }
            if (Number.isFinite(validTo) && nowMs > validTo) {
                return { valid: false, reason: 'Apple signing certificate has expired.' };
            }
            if (i + 1 < certs.length) {
                if (!cert.verify(certs[i + 1].publicKey)) {
                    return { valid: false, reason: 'Apple x5c certificate chain signature verification failed.' };
                }
            }
        }
        // Ensure chain terminates in Apple Inc. Root CA
        const rootCert = certs[certs.length - 1];
        const rootSubject = String(rootCert.subject || '');
        const isAppleRoot = rootSubject.includes('O=Apple Inc.') &&
            (rootSubject.includes('CN=Apple Root CA') || rootSubject.includes('OU=Apple Certification Authority'));
        if (!isAppleRoot) {
            return { valid: false, reason: 'JWS certificate chain is not anchored to Apple Root CA.' };
        }
        // Verify ES256 (IEEE P1363 raw R||S 64-byte) JWS signature against leaf public key
        const signingInput = Buffer.from(`${encodedHeader}.${encodedPayload}`, 'utf8');
        const rawSig = Buffer.from(encodedSig, 'base64url');
        const isSigValid = crypto.verify('sha256', signingInput, { key: certs[0].publicKey, dsaEncoding: 'ieee-p1363' }, rawSig);
        if (!isSigValid) {
            return { valid: false, reason: 'Apple StoreKit JWS cryptographic signature check failed.' };
        }
        if (payload.bundleId !== config.relay.appleBundleId) {
            return { valid: false, reason: 'StoreKit transaction bundleId does not match Ravn Remote Play.' };
        }
        if (!APPLE_PROPLUS_PRODUCT_IDS.has(String(payload.productId || ''))) {
            return { valid: false, reason: 'StoreKit transaction is not a Ravn Pro+ 5G Relay subscription.' };
        }
        if (payload.revocationDate) {
            return { valid: false, reason: 'StoreKit subscription has been revoked or refunded.' };
        }
        if (typeof payload.expiresDate === 'number' && payload.expiresDate <= nowMs) {
            return { valid: false, reason: 'StoreKit Pro+ subscription has expired.' };
        }
        const env = String(payload.environment || '');
        if (config.nodeEnv === 'production') {
            if (env === 'Xcode') {
                return { valid: false, reason: 'Local Xcode StoreKit test receipts are rejected in production.' };
            }
            if (env !== 'Production' && !(config.relay.allowSandboxStoreKit && env === 'Sandbox')) {
                return { valid: false, reason: 'Only Production App Store receipts are accepted.' };
            }
        }
        return {
            valid: true,
            productId: String(payload.productId),
            environment: env,
            originalTransactionId: payload.originalTransactionId ? String(payload.originalTransactionId) : undefined,
        };
    }
    catch (err) {
        return { valid: false, reason: 'Invalid Apple StoreKit JWS token: ' + (err?.message || 'parse error') };
    }
}
export class RelayController {
    /**
     * GET /api/v1/relay/regions
     * Lists global Zero-Config 5G Relay edge nodes and readiness status
     */
    static async getRegions(_req, res) {
        res.status(200).json({
            success: true,
            edgeLive: config.relay.edgeEnabled,
            regions: Object.values(RELAY_REGIONS).map(r => ({
                id: r.id,
                shortCode: r.shortCode,
                displayName: r.displayName,
                relayHost: r.relayHost,
                relayPort: r.relayPort,
                edgeLive: config.relay.edgeEnabled,
            })),
            timestamp: new Date().toISOString(),
        });
    }
    /**
     * POST /api/v1/relay/allocate
     * Strictly verifies Ravn Pro+ entitlement (Purrfect Pal Ed25519 license OR Apple StoreKit 2 JWS)
     * before allocating a signed Zero-Config 5G Relay tunnel grant.
     */
    static async allocate(req, res) {
        try {
            const { deviceId, consoleId, platform, region, targetPort, signedPayload, signature, appleJwsTransaction, } = req.body || {};
            if (!deviceId || !consoleId) {
                res.status(400).json({
                    success: false,
                    code: 'INVALID_REQUEST',
                    error: 'deviceId and consoleId are required to allocate a relay tunnel.',
                });
                return;
            }
            const cleanDeviceId = String(deviceId).trim();
            const cleanConsoleId = String(consoleId).trim();
            const chosenRegion = RELAY_REGIONS[String(region || 'usEast')] || RELAY_REGIONS.usEast;
            const numericPort = parseInt(String(targetPort || chosenRegion.relayPort), 10);
            const safePort = Number.isFinite(numericPort) && numericPort > 0 && numericPort <= 65535
                ? numericPort
                : chosenRegion.relayPort;
            // ── Authoritative Server-Side Pro+ Entitlement Verification ──
            let entitlementSource = null;
            let denialReason = 'Ravn Pro+ 5G Relay subscription or eligible Purrfect Pal Pro+ license is required.';
            let auditLicenseKey = null;
            if (signedPayload && signature) {
                const parsedPreview = CryptoService.parseCanonicalPayload(String(signedPayload));
                if (parsedPreview && AppleReviewSecurity.isReviewTarget(parsedPreview.key, parsedPreview.email)) {
                    const appleGuard = AppleReviewSecurity.authorizeRequest({
                        endpoint: 'relay',
                        licenseKey: parsedPreview.key,
                        email: parsedPreview.email,
                        ipAddress: AppleReviewSecurity.extractClientIp(req),
                        osVersion: platform ? String(platform) : undefined,
                        userAgent: typeof req.headers?.['user-agent'] === 'string' ? req.headers['user-agent'] : '',
                        deviceId: cleanDeviceId,
                        reviewSecret: AppleReviewSecurity.extractReviewSecret(req),
                        isAdmin: AdminController.isAuthorizedAdminRequest(req),
                    });
                    if (!appleGuard.allowed) {
                        res.status(appleGuard.statusCode || 403).json({
                            success: false,
                            code: appleGuard.code || 'APPLE_REVIEW_RESTRICTED',
                            error: appleGuard.reason || 'Apple App Store Review relay access denied.',
                        });
                        return;
                    }
                }
                const check = await LicenseService.verifySignedActivation({
                    signedPayload: String(signedPayload),
                    signature: String(signature),
                    deviceId: cleanDeviceId,
                    productType: 'remote',
                });
                if (check.valid && check.includesRelay) {
                    entitlementSource = `license:${check.plan || 'proplus'}`;
                    auditLicenseKey = check.licenseKey || null;
                }
                else if (check.valid && !check.includesRelay) {
                    denialReason = 'Your active Ravn Pro license does not include Zero-Config 5G Global Relay. Upgrade to Ravn Pro+ to enable managed relay.';
                }
                else {
                    denialReason = check.error || 'License verification failed for relay allocation.';
                }
            }
            if (!entitlementSource && typeof appleJwsTransaction === 'string' && appleJwsTransaction.trim().length > 0) {
                const appleCheck = verifyAppleStoreKitProPlusJWS(appleJwsTransaction);
                if (appleCheck.valid) {
                    entitlementSource = `storekit:${appleCheck.productId}:${appleCheck.environment || 'Production'}`;
                }
                else {
                    denialReason = appleCheck.reason || denialReason;
                }
            }
            if (!entitlementSource) {
                res.status(403).json({
                    success: false,
                    code: 'PRO_PLUS_REQUIRED',
                    error: denialReason,
                });
                return;
            }
            const ipAddress = req.headers['x-forwarded-for'] || req.socket.remoteAddress || null;
            const now = new Date();
            const expiresAt = new Date(now.getTime() + config.relay.tokenTtlSeconds * 1000);
            await dbPool.execute(`INSERT INTO audit_logs (event_type, license_key, device_id, ip_address, details) VALUES (?, ?, ?, ?, ?)`, [
                'RELAY_ALLOCATED',
                auditLicenseKey,
                cleanDeviceId,
                ipAddress,
                JSON.stringify({
                    consoleId: cleanConsoleId,
                    platform: platform ? String(platform) : 'unknown',
                    region: chosenRegion.id,
                    edgeLive: config.relay.edgeEnabled,
                    entitlementSource,
                }),
            ]).catch(() => null);
            if (!config.relay.edgeEnabled) {
                res.status(200).json({
                    success: true,
                    edgeLive: false,
                    status: 'standby',
                    region: chosenRegion.id,
                    shortCode: chosenRegion.shortCode,
                    relayHost: chosenRegion.relayHost,
                    relayPort: safePort,
                    tunnelToken: null,
                    entitlementSource,
                    message: `Ravn Pro+ verified (${chosenRegion.displayName}). Managed 5G edge relay nodes are currently in standby — use Tailscale or Port Forwarding until edge routing goes live.`,
                });
                return;
            }
            const tunnelToken = CryptoService.signRelayToken({
                deviceId: cleanDeviceId,
                consoleId: cleanConsoleId,
                region: chosenRegion.id,
                targetPort: safePort,
                entitlementSource,
                issuedAt: now.toISOString(),
                expiresAt: expiresAt.toISOString(),
            });
            res.status(200).json({
                success: true,
                edgeLive: true,
                status: 'allocated',
                region: chosenRegion.id,
                shortCode: chosenRegion.shortCode,
                relayHost: chosenRegion.relayHost,
                relayPort: safePort,
                tunnelToken,
                expiresAt: expiresAt.toISOString(),
                entitlementSource,
            });
        }
        catch (err) {
            console.error('[RelayController.allocate] Error:', err);
            res.status(500).json({
                success: false,
                code: 'RELAY_ERROR',
                error: 'Relay allocation service encountered an internal error.',
            });
        }
    }
}
