import net from 'net';
import { config } from '../config.js';
import { dbPool } from '../db/connection.js';
import { CryptoService } from './cryptoService.js';
/**
 * Official Apple Inc. corporate & App Review IP ranges (ARIN / RIPE / APNIC):
 *  - 17.0.0.0/8         (Apple Inc. global Class A — Cupertino, Cork, Austin, Tokyo, Singapore)
 *  - 2620:149::/32      (Apple Inc. ARIN IPv6)
 *  - 2a01:b740::/32     (Apple Inc. RIPE EMEA IPv6)
 *  - 2403:300::/32      (Apple Inc. APNIC APAC IPv6)
 */
export const APPLE_OFFICIAL_CIDRS = [
    '17.0.0.0/8',
    '2620:149::/32',
    '2a01:b740::/32',
    '2403:300::/32',
];
const APPLE_PLATFORM_MARKERS = [
    'macos',
    'mac os',
    'macintel',
    'macintosh',
    'darwin',
    'cfnetwork',
    'ios',
    'ipados',
    'tvos',
    'visionos',
    'watchos',
    'iphone',
    'ipad',
    'apple tv',
    'appletv',
    'apple silicon',
    'macbook',
    'imac',
    'mac mini',
    'mac studio',
    'mac pro',
    'ravnremote',
    'ravnplayer',
    'ravn remote play',
    'apple',
];
const NON_APPLE_PLATFORM_MARKERS = [
    'windows',
    'win32',
    'win64',
    'android',
    'linux',
    'ubuntu',
    'debian',
    'fedora',
    'centos',
    'cros',
    'freebsd',
    'postmanruntime',
    'python-requests',
    'python-urllib',
    'wget/',
    'go-http-client',
    'curl/',
    'scrapy',
];
function normalizeIpString(raw) {
    if (!raw || typeof raw !== 'string')
        return '';
    let ip = raw.trim();
    if (!ip)
        return '';
    // Strip IPv6 brackets and optional port: [2620:149::1]:443
    if (ip.startsWith('[')) {
        const closeIdx = ip.indexOf(']');
        if (closeIdx > 1) {
            ip = ip.slice(1, closeIdx);
        }
    }
    else if (ip.includes(':') && ip.includes('.') && !ip.startsWith('::ffff:')) {
        // IPv4 with port, e.g. 17.58.101.42:54321
        const lastColon = ip.lastIndexOf(':');
        if (lastColon > 0 && /^\d+$/.test(ip.slice(lastColon + 1))) {
            ip = ip.slice(0, lastColon);
        }
    }
    // Strip IPv6 scope/zone id (e.g. fe80::1%en0)
    const zoneIdx = ip.indexOf('%');
    if (zoneIdx > 0) {
        ip = ip.slice(0, zoneIdx);
    }
    // Unwrap IPv4-mapped IPv6 addresses (::ffff:17.58.101.42 -> 17.58.101.42)
    if (ip.toLowerCase().startsWith('::ffff:')) {
        const mapped = ip.slice(7);
        if (net.isIPv4(mapped)) {
            return mapped;
        }
    }
    return ip.toLowerCase();
}
function ipv4ToBigInt(ip) {
    if (!net.isIPv4(ip))
        return null;
    const parts = ip.split('.').map(n => Number(n));
    if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) {
        return null;
    }
    return ((BigInt(parts[0]) << 24n) |
        (BigInt(parts[1]) << 16n) |
        (BigInt(parts[2]) << 8n) |
        BigInt(parts[3]));
}
function ipv6ToBigInt(rawIp) {
    const ip = normalizeIpString(rawIp);
    if (!net.isIPv6(ip))
        return null;
    // Handle embedded IPv4 suffix (e.g. ::ffff:17.1.2.3 already unwrapped above, or 64:ff9b::17.1.2.3)
    let work = ip;
    const lastColon = work.lastIndexOf(':');
    if (lastColon >= 0 && work.slice(lastColon + 1).includes('.')) {
        const v4 = ipv4ToBigInt(work.slice(lastColon + 1));
        if (v4 === null)
            return null;
        const hi = Number((v4 >> 16n) & 0xffffn).toString(16);
        const lo = Number(v4 & 0xffffn).toString(16);
        work = `${work.slice(0, lastColon)}:${hi}:${lo}`;
    }
    const halves = work.split('::');
    if (halves.length > 2)
        return null;
    const left = halves[0] ? halves[0].split(':').filter(Boolean) : [];
    const right = halves.length === 2 && halves[1] ? halves[1].split(':').filter(Boolean) : [];
    const missing = 8 - (left.length + right.length);
    if (halves.length === 1 && left.length !== 8)
        return null;
    if (halves.length === 2 && missing < 0)
        return null;
    const groups = halves.length === 2
        ? [...left, ...Array(missing).fill('0'), ...right]
        : left;
    if (groups.length !== 8)
        return null;
    let value = 0n;
    for (const g of groups) {
        if (!/^[0-9a-f]{1,4}$/i.test(g))
            return null;
        value = (value << 16n) | BigInt(parseInt(g, 16));
    }
    return value;
}
export function ipMatchesCidr(rawIp, cidrOrIp) {
    const ip = normalizeIpString(rawIp);
    const target = cidrOrIp.trim();
    if (!ip || !target)
        return false;
    const slashIdx = target.indexOf('/');
    const networkRaw = slashIdx >= 0 ? target.slice(0, slashIdx).trim() : target;
    const prefixRaw = slashIdx >= 0 ? target.slice(slashIdx + 1).trim() : null;
    const network = normalizeIpString(networkRaw);
    if (net.isIPv4(ip) && net.isIPv4(network)) {
        const ipVal = ipv4ToBigInt(ip);
        const netVal = ipv4ToBigInt(network);
        if (ipVal === null || netVal === null)
            return false;
        const prefix = prefixRaw === null ? 32 : parseInt(prefixRaw, 10);
        if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32)
            return false;
        if (prefix === 0)
            return true;
        const shift = BigInt(32 - prefix);
        return (ipVal >> shift) === (netVal >> shift);
    }
    if (net.isIPv6(ip) && net.isIPv6(network)) {
        const ipVal = ipv6ToBigInt(ip);
        const netVal = ipv6ToBigInt(network);
        if (ipVal === null || netVal === null)
            return false;
        const prefix = prefixRaw === null ? 128 : parseInt(prefixRaw, 10);
        if (!Number.isInteger(prefix) || prefix < 0 || prefix > 128)
            return false;
        if (prefix === 0)
            return true;
        const shift = BigInt(128 - prefix);
        return (ipVal >> shift) === (netVal >> shift);
    }
    return false;
}
export function isLoopbackIp(rawIp) {
    const ip = normalizeIpString(rawIp);
    return ip === '127.0.0.1' || ip === '::1' || ipMatchesCidr(ip, '127.0.0.0/8');
}
export function isAppleOfficialIp(rawIp) {
    const ip = normalizeIpString(rawIp);
    if (!ip)
        return false;
    return APPLE_OFFICIAL_CIDRS.some(cidr => ipMatchesCidr(ip, cidr));
}
export class AppleReviewSecurity {
    static runtimeEnabled = config.appleReview.enabled;
    static recentAuditEvents = [];
    static getReviewLicenseKey() {
        return config.appleReview.licenseKey;
    }
    static getReviewEmail() {
        return config.appleReview.email;
    }
    static getTokenTtlHours() {
        return config.appleReview.tokenTtlHours;
    }
    static getMaxDevices() {
        return config.appleReview.maxDevices;
    }
    static getReviewExpiresAt() {
        const parsed = new Date(config.appleReview.expiresAt);
        if (Number.isNaN(parsed.getTime())) {
            return new Date('2027-03-31T23:59:59.000Z');
        }
        return parsed;
    }
    static isEnabled() {
        return this.runtimeEnabled;
    }
    static setEnabled(enabled) {
        this.runtimeEnabled = Boolean(enabled);
    }
    static isReviewLicenseKey(licenseKey) {
        if (!licenseKey || typeof licenseKey !== 'string')
            return false;
        const candidate = licenseKey.trim().toUpperCase();
        const expected = this.getReviewLicenseKey();
        if (!candidate || !expected)
            return false;
        return CryptoService.verifyConstantTime(candidate, expected);
    }
    static isReviewEmail(email) {
        if (!email || typeof email !== 'string')
            return false;
        const candidate = email.trim().toLowerCase();
        const expected = this.getReviewEmail();
        if (!candidate || !expected)
            return false;
        return CryptoService.verifyConstantTime(candidate, expected);
    }
    static isReviewTarget(licenseKey, email) {
        return this.isReviewLicenseKey(licenseKey) || this.isReviewEmail(email);
    }
    /**
     * Computes a short-lived rolling offline token expiry (default 48h) bounded by the review license's hard expiry.
     * Ensures even an extracted offline Ed25519 token auto-expires quickly.
     */
    static computeShortLivedTokenExpiry(licenseExpiresAt) {
        const rollingExpiry = new Date(Date.now() + this.getTokenTtlHours() * 60 * 60 * 1000);
        const hardCap = licenseExpiresAt || this.getReviewExpiresAt();
        return rollingExpiry < hardCap ? rollingExpiry : hardCap;
    }
    /**
     * Spoof-resistant client IP extraction.
     * Prefers Nginx's unconditionally overwritten X-Real-IP, then Express req.ip (trust proxy = 1),
     * then the RIGHTMOST hop of X-Forwarded-For (never leftmost, which callers can forge).
     */
    static extractClientIp(req) {
        const xRealIp = typeof req.headers?.['x-real-ip'] === 'string' ? req.headers['x-real-ip'].trim() : '';
        if (xRealIp) {
            return normalizeIpString(xRealIp);
        }
        if (typeof req.ip === 'string' && req.ip.trim()) {
            return normalizeIpString(req.ip);
        }
        const xffRaw = req.headers?.['x-forwarded-for'];
        const xff = Array.isArray(xffRaw) ? xffRaw.join(',') : typeof xffRaw === 'string' ? xffRaw : '';
        if (xff) {
            const hops = xff
                .split(',')
                .map(s => s.trim())
                .filter(Boolean);
            if (hops.length > 0) {
                return normalizeIpString(hops[hops.length - 1]);
            }
        }
        return normalizeIpString(req.socket?.remoteAddress || '');
    }
    static extractReviewSecret(req) {
        const headerVal = req.headers?.['x-apple-review-secret'];
        if (typeof headerVal === 'string' && headerVal.trim()) {
            return headerVal.trim();
        }
        const bodyVal = req.body?.reviewPasscode ?? req.body?.appleReviewSecret;
        if (typeof bodyVal === 'string' && bodyVal.trim()) {
            return bodyVal.trim();
        }
        return '';
    }
    /**
     * Checks whether request metadata comes from a genuine Apple platform (iOS/iPadOS/macOS/tvOS/visionOS).
     */
    static isApplePlatform(options) {
        const combined = [options.osVersion || '', options.userAgent || '', options.deviceName || '']
            .join(' ')
            .toLowerCase()
            .trim();
        if (!combined) {
            return !options.requirePositiveSignal;
        }
        if (NON_APPLE_PLATFORM_MARKERS.some(marker => combined.includes(marker))) {
            return false;
        }
        if (!options.requirePositiveSignal) {
            return true;
        }
        return APPLE_PLATFORM_MARKERS.some(marker => combined.includes(marker));
    }
    static authorizeRequest(ctx) {
        const matchesKey = this.isReviewLicenseKey(ctx.licenseKey);
        const matchesEmail = this.isReviewEmail(ctx.email);
        if (!matchesKey && !matchesEmail) {
            return { isAppleReview: false, allowed: true };
        }
        const ip = normalizeIpString(ctx.ipAddress || '');
        // Layer 1: Master Kill-Switch
        if (!this.isEnabled()) {
            this.recordAudit({
                event: 'APPLE_REVIEW_ACCESS_DENIED',
                endpoint: ctx.endpoint,
                ipAddress: ip || 'unknown',
                reason: 'APPLE_REVIEW_DISABLED',
                deviceId: ctx.deviceId,
                osVersion: ctx.osVersion,
                userAgent: ctx.userAgent,
            });
            return {
                isAppleReview: true,
                allowed: false,
                statusCode: 403,
                code: 'APPLE_REVIEW_DISABLED',
                reason: 'This Apple App Store Review test license is currently disabled.',
            };
        }
        // Layer 2: Mandatory Exact Key + Exact Email Pairing on activate & lookup (prevents email-only or key-only scraping)
        if (ctx.endpoint === 'activate' || ctx.endpoint === 'lookup') {
            if (!matchesKey || !matchesEmail) {
                this.recordAudit({
                    event: 'APPLE_REVIEW_ACCESS_DENIED',
                    endpoint: ctx.endpoint,
                    ipAddress: ip || 'unknown',
                    reason: !matchesKey ? 'APPLE_REVIEW_KEY_REQUIRED' : 'APPLE_REVIEW_EMAIL_REQUIRED',
                    deviceId: ctx.deviceId,
                    osVersion: ctx.osVersion,
                    userAgent: ctx.userAgent,
                });
                return {
                    isAppleReview: true,
                    allowed: false,
                    statusCode: 403,
                    code: 'APPLE_REVIEW_PAIRING_REQUIRED',
                    reason: 'Apple App Store Review license requires BOTH the exact assigned Review License Key and Review Email address.',
                };
            }
        }
        // Layer 3: Apple Official Network Origin (17.0.0.0/8, 2620:149::/32, 2a01:b740::/32, 2403:300::/32)
        //          OR env-configured APPLE_REVIEW_SECRET / APPLE_REVIEW_ALLOWED_IPS / verified Admin
        let authMethod;
        const configuredSecret = config.appleReview.secret;
        const secretValid = Boolean(configuredSecret) &&
            Boolean(ctx.reviewSecret) &&
            CryptoService.verifyConstantTime(ctx.reviewSecret.trim(), configuredSecret);
        if (ctx.isAdmin) {
            authMethod = 'admin';
        }
        else if (secretValid) {
            authMethod = 'review_secret';
        }
        else if (ip && isAppleOfficialIp(ip)) {
            authMethod = 'apple_cidr';
        }
        else if (ip && config.appleReview.allowedIps.some(entry => ipMatchesCidr(ip, entry))) {
            authMethod = 'allowed_ip';
        }
        else if (ip && config.appleReview.allowLocalhost && isLoopbackIp(ip)) {
            authMethod = 'localhost_dev';
        }
        else if (!config.appleReview.strictIp) {
            authMethod = 'allowed_ip';
        }
        if (!authMethod) {
            this.recordAudit({
                event: 'APPLE_REVIEW_ACCESS_DENIED',
                endpoint: ctx.endpoint,
                ipAddress: ip || 'unknown',
                reason: 'APPLE_REVIEW_IP_BLOCKED',
                deviceId: ctx.deviceId,
                osVersion: ctx.osVersion,
                userAgent: ctx.userAgent,
            });
            return {
                isAppleReview: true,
                allowed: false,
                statusCode: 403,
                code: 'APPLE_REVIEW_IP_BLOCKED',
                reason: 'This test license is locked exclusively to Apple App Store Review systems and cannot be activated from external networks.',
            };
        }
        // Layer 4: Apple OS / Hardware Platform Guard (skip only for explicit Admin management)
        if (!ctx.isAdmin && ctx.endpoint !== 'lookup' && ctx.endpoint !== 'deactivate') {
            const requirePositiveSignal = ctx.endpoint === 'activate';
            const osOk = this.isApplePlatform({
                osVersion: ctx.osVersion,
                userAgent: ctx.userAgent,
                deviceName: ctx.deviceName,
                requirePositiveSignal,
            });
            if (!osOk) {
                this.recordAudit({
                    event: 'APPLE_REVIEW_ACCESS_DENIED',
                    endpoint: ctx.endpoint,
                    ipAddress: ip || 'unknown',
                    reason: 'APPLE_REVIEW_OS_BLOCKED',
                    deviceId: ctx.deviceId,
                    osVersion: ctx.osVersion,
                    userAgent: ctx.userAgent,
                });
                return {
                    isAppleReview: true,
                    allowed: false,
                    statusCode: 403,
                    code: 'APPLE_REVIEW_OS_BLOCKED',
                    reason: 'This Apple App Store Review test license can only be used on Apple platforms (iOS, iPadOS, macOS, tvOS, visionOS).',
                };
            }
        }
        this.recordAudit({
            event: 'APPLE_REVIEW_ACCESS_GRANTED',
            endpoint: ctx.endpoint,
            ipAddress: ip || 'unknown',
            reason: 'AUTHORIZED',
            authMethod,
            deviceId: ctx.deviceId,
            osVersion: ctx.osVersion,
            userAgent: ctx.userAgent,
        });
        return {
            isAppleReview: true,
            allowed: true,
            authMethod,
        };
    }
    static recordAudit(entry) {
        const fullEntry = {
            timestamp: new Date().toISOString(),
            ...entry,
        };
        this.recentAuditEvents.unshift(fullEntry);
        if (this.recentAuditEvents.length > 50) {
            this.recentAuditEvents.length = 50;
        }
        // Non-blocking audit persistence to MySQL
        dbPool
            .execute(`INSERT INTO audit_logs (event_type, license_key, device_id, ip_address, details) VALUES (?, ?, ?, ?, ?)`, [
            fullEntry.event,
            this.getReviewLicenseKey(),
            fullEntry.deviceId || null,
            fullEntry.ipAddress.slice(0, 64),
            JSON.stringify({
                endpoint: fullEntry.endpoint,
                reason: fullEntry.reason,
                authMethod: fullEntry.authMethod || null,
                osVersion: fullEntry.osVersion || null,
                userAgent: fullEntry.userAgent ? fullEntry.userAgent.slice(0, 180) : null,
            }),
        ])
            .catch(() => null);
    }
    static getStatusSnapshot() {
        return {
            enabled: this.runtimeEnabled,
            strictIp: config.appleReview.strictIp,
            allowLocalhost: config.appleReview.allowLocalhost,
            hasRemoteReviewerSecret: Boolean(config.appleReview.secret),
            licenseKeyMasked: this.getReviewLicenseKey().replace(/^(RAVN-[A-Z0-9]{4}-)[A-Z0-9]{4}-[A-Z0-9]{4}(-[A-Z0-9]{4})$/, '$1****-****$2'),
            email: this.getReviewEmail(),
            productType: 'suite',
            planType: 'proplus_annual',
            includesZeroConfigRelay: true,
            maxDevices: this.getMaxDevices(),
            tokenTtlHours: this.getTokenTtlHours(),
            expiresAt: this.getReviewExpiresAt().toISOString(),
            officialAppleCidrs: APPLE_OFFICIAL_CIDRS,
            extraAllowedIpsCount: config.appleReview.allowedIps.length,
            recentEvents: this.recentAuditEvents.slice(0, 20),
        };
    }
}
