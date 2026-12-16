"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.invalidateStreamAuthCache = invalidateStreamAuthCache;
exports.isStreamTokenRequired = isStreamTokenRequired;
exports.streamAuthMiddleware = streamAuthMiddleware;
const crypto_1 = __importDefault(require("crypto"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const config_1 = require("../config");
const connection_1 = require("../db/connection");
let settingsCache = null;
const tokenValidationCache = new Map();
const CACHE_TTL_MS = 15_000;
function invalidateStreamAuthCache() {
    settingsCache = null;
    tokenValidationCache.clear();
}
function timingSafeEqualString(a, b) {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length)
        return false;
    return crypto_1.default.timingSafeEqual(bufA, bufB);
}
async function isStreamTokenRequired() {
    if (settingsCache && Date.now() - settingsCache.fetchedAt < CACHE_TTL_MS) {
        return settingsCache.requireStreamToken;
    }
    let required = config_1.config.streaming.requireStreamToken;
    try {
        const db = (0, connection_1.getDbPool)();
        const [rows] = await db.query('SELECT setting_value FROM ravn_api_settings WHERE setting_key = ? LIMIT 1', ['requireStreamToken']);
        if (Array.isArray(rows) && rows.length > 0) {
            const raw = String(rows[0].setting_value).trim().toLowerCase();
            if (raw === 'false' || raw === '0')
                required = false;
            else if (raw === 'true' || raw === '1')
                required = true;
        }
    }
    catch {
        // Fallback cleanly to env default (true in production)
    }
    settingsCache = { requireStreamToken: required, fetchedAt: Date.now() };
    return required;
}
function extractCandidateTokens(req) {
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : authHeader.trim();
    const queryToken = typeof req.query.token === 'string'
        ? req.query.token
        : (typeof req.query.api_key === 'string' ? req.query.api_key : '');
    return [
        req.headers['x-stream-token'],
        req.headers['x-api-key'],
        req.headers['x-proxy-key'],
        req.headers['x-admin-token'],
        bearerToken,
        queryToken
    ]
        .filter((v) => typeof v === 'string' && v.trim().length > 0)
        .map(v => v.trim());
}
function matchesAdminOrStaticKey(candidateTokens) {
    const privilegedKeys = [
        config_1.config.admin.apiKey,
        config_1.config.admin.adminKey,
        config_1.config.admin.proxyKey,
        config_1.config.streaming.staticAccessToken
    ].filter((v) => typeof v === 'string' && v.trim().length > 0);
    for (const token of candidateTokens) {
        if (privilegedKeys.some(expected => timingSafeEqualString(token, expected))) {
            return true;
        }
        try {
            const decoded = jsonwebtoken_1.default.verify(token, config_1.config.jwtSecret);
            if (decoded && decoded.role === 'admin') {
                return true;
            }
        }
        catch {
            // Not a valid admin JWT
        }
    }
    return false;
}
async function validateIssuedStreamToken(token) {
    const cached = tokenValidationCache.get(token);
    if (cached && Date.now() - cached.checkedAt < CACHE_TTL_MS) {
        return { valid: cached.valid, tokenId: cached.tokenId };
    }
    try {
        const db = (0, connection_1.getDbPool)();
        const [rows] = await db.query(`SELECT id, is_active, expires_at
       FROM ravn_stream_tokens
       WHERE token_value = ?
       LIMIT 1`, [token]);
        if (Array.isArray(rows) && rows.length > 0) {
            const row = rows[0];
            const active = Boolean(row.is_active);
            const notExpired = !row.expires_at || new Date(row.expires_at).getTime() > Date.now();
            const valid = active && notExpired;
            tokenValidationCache.set(token, { valid, tokenId: row.id, checkedAt: Date.now() });
            if (valid) {
                db.query('UPDATE ravn_stream_tokens SET last_used_at = NOW() WHERE id = ?', [row.id]).catch(() => null);
            }
            return { valid, tokenId: row.id };
        }
    }
    catch (err) {
        console.warn('[streamAuthMiddleware] Token lookup failed:', err.message);
    }
    tokenValidationCache.set(token, { valid: false, checkedAt: Date.now() });
    return { valid: false };
}
/**
 * Protects all private Ravn Player streaming, catalog, media, subtitle, DRM, and profile endpoints.
 * Default users without a valid Streaming Access Token issued from Purrfect Pal Studio Admin
 * receive HTTP 401 and cannot access hosted streams or catalog items.
 */
async function streamAuthMiddleware(req, res, next) {
    try {
        const required = await isStreamTokenRequired();
        if (!required) {
            next();
            return;
        }
        const candidates = extractCandidateTokens(req);
        if (candidates.length === 0) {
            res.status(401).json({
                success: false,
                error: 'Streaming access denied: No API token provided. Request a Streaming Access Token from Purrfect Pal Studio Admin.'
            });
            return;
        }
        if (matchesAdminOrStaticKey(candidates)) {
            next();
            return;
        }
        for (const candidate of candidates) {
            const result = await validateIssuedStreamToken(candidate);
            if (result.valid) {
                next();
                return;
            }
        }
        res.status(401).json({
            success: false,
            error: 'Streaming access denied: Invalid, expired, or revoked Streaming Access Token.'
        });
    }
    catch (err) {
        console.error('[streamAuthMiddleware] Error:', err);
        res.status(500).json({
            success: false,
            error: 'Streaming authentication service error.'
        });
    }
}
