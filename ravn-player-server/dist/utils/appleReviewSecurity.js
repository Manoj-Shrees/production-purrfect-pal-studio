"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PlayerAppleReviewSecurity = exports.APPLE_OFFICIAL_CIDRS = void 0;
exports.ipMatchesCidr = ipMatchesCidr;
const crypto_1 = __importDefault(require("crypto"));
const net_1 = __importDefault(require("net"));
exports.APPLE_OFFICIAL_CIDRS = [
    '17.0.0.0/8',
    '2620:149::/32',
    '2a01:b740::/32',
    '2403:300::/32',
];
const APPLE_PLATFORM_MARKERS = [
    'macos', 'mac os', 'macintel', 'macintosh', 'darwin', 'cfnetwork',
    'ios', 'ipados', 'tvos', 'visionos', 'watchos', 'iphone', 'ipad',
    'apple tv', 'appletv', 'apple silicon', 'macbook', 'imac', 'mac mini',
    'mac studio', 'mac pro', 'ravnplayer', 'apple',
];
const NON_APPLE_PLATFORM_MARKERS = [
    'windows', 'win32', 'win64', 'android', 'linux', 'ubuntu', 'debian',
    'fedora', 'centos', 'cros', 'freebsd', 'postmanruntime', 'python-requests',
    'python-urllib', 'wget/', 'go-http-client', 'curl/', 'scrapy',
];
function constantTimeEquals(a, b) {
    if (!a || !b)
        return false;
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length)
        return false;
    return crypto_1.default.timingSafeEqual(bufA, bufB);
}
function normalizeIp(raw) {
    if (!raw || typeof raw !== 'string')
        return '';
    let ip = raw.trim();
    if (!ip)
        return '';
    if (ip.startsWith('[')) {
        const closeIdx = ip.indexOf(']');
        if (closeIdx > 1)
            ip = ip.slice(1, closeIdx);
    }
    else if (ip.includes(':') && ip.includes('.') && !ip.startsWith('::ffff:')) {
        const lastColon = ip.lastIndexOf(':');
        if (lastColon > 0 && /^\d+$/.test(ip.slice(lastColon + 1))) {
            ip = ip.slice(0, lastColon);
        }
    }
    const zoneIdx = ip.indexOf('%');
    if (zoneIdx > 0)
        ip = ip.slice(0, zoneIdx);
    if (ip.toLowerCase().startsWith('::ffff:')) {
        const mapped = ip.slice(7);
        if (net_1.default.isIPv4(mapped))
            return mapped;
    }
    return ip.toLowerCase();
}
function ipv4ToBigInt(ip) {
    if (!net_1.default.isIPv4(ip))
        return null;
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255))
        return null;
    return (BigInt(parts[0]) << 24n) | (BigInt(parts[1]) << 16n) | (BigInt(parts[2]) << 8n) | BigInt(parts[3]);
}
function ipv6ToBigInt(rawIp) {
    const ip = normalizeIp(rawIp);
    if (!net_1.default.isIPv6(ip))
        return null;
    const halves = ip.split('::');
    if (halves.length > 2)
        return null;
    const left = halves[0] ? halves[0].split(':').filter(Boolean) : [];
    const right = halves.length === 2 && halves[1] ? halves[1].split(':').filter(Boolean) : [];
    const missing = 8 - (left.length + right.length);
    if (halves.length === 1 && left.length !== 8)
        return null;
    if (halves.length === 2 && missing < 0)
        return null;
    const groups = halves.length === 2 ? [...left, ...Array(missing).fill('0'), ...right] : left;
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
function ipMatchesCidr(rawIp, cidrOrIp) {
    const ip = normalizeIp(rawIp);
    const target = cidrOrIp.trim();
    if (!ip || !target)
        return false;
    const slashIdx = target.indexOf('/');
    const network = normalizeIp(slashIdx >= 0 ? target.slice(0, slashIdx) : target);
    const prefixRaw = slashIdx >= 0 ? target.slice(slashIdx + 1).trim() : null;
    if (net_1.default.isIPv4(ip) && net_1.default.isIPv4(network)) {
        const a = ipv4ToBigInt(ip);
        const b = ipv4ToBigInt(network);
        if (a === null || b === null)
            return false;
        const prefix = prefixRaw === null ? 32 : parseInt(prefixRaw, 10);
        if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32)
            return false;
        return prefix === 0 || (a >> BigInt(32 - prefix)) === (b >> BigInt(32 - prefix));
    }
    if (net_1.default.isIPv6(ip) && net_1.default.isIPv6(network)) {
        const a = ipv6ToBigInt(ip);
        const b = ipv6ToBigInt(network);
        if (a === null || b === null)
            return false;
        const prefix = prefixRaw === null ? 128 : parseInt(prefixRaw, 10);
        if (!Number.isInteger(prefix) || prefix < 0 || prefix > 128)
            return false;
        return prefix === 0 || (a >> BigInt(128 - prefix)) === (b >> BigInt(128 - prefix));
    }
    return false;
}
class PlayerAppleReviewSecurity {
    static getReviewKey() {
        return (process.env.APPLE_REVIEW_LICENSE_KEY || 'RAVN-QVPJ-Z6GM-YDNK-C2TN').trim().toUpperCase();
    }
    static getReviewEmail() {
        return (process.env.APPLE_REVIEW_EMAIL || 'apple-review@purrfectpal.studio').trim().toLowerCase();
    }
    static isEnabled() {
        return process.env.APPLE_REVIEW_ENABLED !== 'false';
    }
    static isReviewKey(key) {
        if (!key)
            return false;
        return constantTimeEquals(key.trim().toUpperCase(), this.getReviewKey());
    }
    static extractClientIp(req) {
        const xRealIp = typeof req.headers?.['x-real-ip'] === 'string' ? req.headers['x-real-ip'].trim() : '';
        if (xRealIp)
            return normalizeIp(xRealIp);
        if (typeof req.ip === 'string' && req.ip.trim())
            return normalizeIp(req.ip);
        const xffRaw = req.headers?.['x-forwarded-for'];
        const xff = Array.isArray(xffRaw) ? xffRaw.join(',') : typeof xffRaw === 'string' ? xffRaw : '';
        if (xff) {
            const hops = xff.split(',').map(s => s.trim()).filter(Boolean);
            if (hops.length > 0)
                return normalizeIp(hops[hops.length - 1]);
        }
        return normalizeIp(req.socket?.remoteAddress || '');
    }
    static computeShortLivedExpiry(baseExpiresAt) {
        const ttlHours = Math.max(1, Math.min(168, parseInt(process.env.APPLE_REVIEW_TOKEN_TTL_HOURS || '48', 10) || 48));
        const rolling = new Date(Date.now() + ttlHours * 60 * 60 * 1000);
        if (baseExpiresAt) {
            const hard = new Date(baseExpiresAt);
            if (!Number.isNaN(hard.getTime()) && hard < rolling) {
                return hard.toISOString();
            }
        }
        return rolling.toISOString();
    }
    static verifyAccess(req, options) {
        if (!this.isReviewKey(options.licenseKey)) {
            return { isAppleReview: false, allowed: true };
        }
        if (!this.isEnabled()) {
            return {
                isAppleReview: true,
                allowed: false,
                code: 'APPLE_REVIEW_DISABLED',
                error: 'This Apple App Store Review test license is currently disabled.',
            };
        }
        // Require exact review email on activate & devices listing
        if (options.endpoint === 'activate' || options.endpoint === 'devices') {
            const cleanEmail = (options.email || '').trim().toLowerCase();
            if (!cleanEmail || !constantTimeEquals(cleanEmail, this.getReviewEmail())) {
                return {
                    isAppleReview: true,
                    allowed: false,
                    code: 'APPLE_REVIEW_PAIRING_REQUIRED',
                    error: 'Apple App Store Review license requires BOTH the exact assigned Review License Key and Review Email.',
                };
            }
        }
        const ip = this.extractClientIp(req);
        const strictIp = process.env.APPLE_REVIEW_STRICT_IP !== 'false';
        const allowLocalhost = process.env.APPLE_REVIEW_ALLOW_LOCALHOST === 'true' ||
            (process.env.NODE_ENV || 'production') !== 'production';
        const allowedIps = (process.env.APPLE_REVIEW_ALLOWED_IPS || '')
            .split(',')
            .map(s => s.trim())
            .filter(Boolean);
        const configuredSecret = (process.env.APPLE_REVIEW_SECRET || '').trim();
        const providedSecret = String(req.headers?.['x-apple-review-secret'] ||
            req.body?.reviewPasscode ||
            req.body?.appleReviewSecret ||
            '').trim();
        const secretOk = Boolean(configuredSecret) && Boolean(providedSecret) && constantTimeEquals(providedSecret, configuredSecret);
        const ipOk = !strictIp ||
            secretOk ||
            (Boolean(ip) && exports.APPLE_OFFICIAL_CIDRS.some(cidr => ipMatchesCidr(ip, cidr))) ||
            (Boolean(ip) && allowedIps.some(cidr => ipMatchesCidr(ip, cidr))) ||
            (Boolean(ip) && allowLocalhost && (ip === '127.0.0.1' || ip === '::1' || ipMatchesCidr(ip, '127.0.0.0/8')));
        if (!ipOk) {
            return {
                isAppleReview: true,
                allowed: false,
                code: 'APPLE_REVIEW_IP_BLOCKED',
                error: 'This test license is locked exclusively to Apple App Store Review systems.',
            };
        }
        if (options.endpoint === 'activate' || options.endpoint === 'verify') {
            const ua = typeof req.headers?.['user-agent'] === 'string' ? req.headers['user-agent'] : '';
            const combined = [options.osVersion || '', ua, options.deviceName || ''].join(' ').toLowerCase().trim();
            if (NON_APPLE_PLATFORM_MARKERS.some(m => combined.includes(m))) {
                return {
                    isAppleReview: true,
                    allowed: false,
                    code: 'APPLE_REVIEW_OS_BLOCKED',
                    error: 'This Apple App Store Review test license can only be used on Apple platforms.',
                };
            }
            if (options.endpoint === 'activate' && combined && !APPLE_PLATFORM_MARKERS.some(m => combined.includes(m))) {
                return {
                    isAppleReview: true,
                    allowed: false,
                    code: 'APPLE_REVIEW_OS_BLOCKED',
                    error: 'This Apple App Store Review test license can only be activated on Apple platforms.',
                };
            }
        }
        return { isAppleReview: true, allowed: true };
    }
}
exports.PlayerAppleReviewSecurity = PlayerAppleReviewSecurity;
