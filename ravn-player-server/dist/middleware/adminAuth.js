"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.adminAuthMiddleware = adminAuthMiddleware;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const config_1 = require("../config");
/**
 * Middleware protecting Purrfect Pal Admin App upload and catalog curation endpoints.
 * Accepts any configured admin/proxy API key via standard headers or a valid signed admin JWT.
 */
function adminAuthMiddleware(req, res, next) {
    const configuredKeys = [
        config_1.config.admin.apiKey,
        config_1.config.admin.adminKey,
        config_1.config.admin.proxyKey
    ].filter(Boolean);
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : authHeader.trim();
    const candidateTokens = [
        req.headers['x-api-key'],
        req.headers['x-proxy-key'],
        req.headers['x-admin-token'],
        bearerToken
    ]
        .filter((v) => typeof v === 'string' && v.trim().length > 0)
        .map(v => v.trim());
    if (configuredKeys.length === 0) {
        if (config_1.config.nodeEnv === 'production') {
            res.status(503).json({
                success: false,
                error: 'Server admin keys are not configured. Set ADMIN_API_KEY, ADMIN_KEY, or PPS_KEY.'
            });
            return;
        }
        next();
        return;
    }
    const matchesConfiguredKey = candidateTokens.some(token => configuredKeys.includes(token));
    if (matchesConfiguredKey) {
        next();
        return;
    }
    for (const token of candidateTokens) {
        try {
            const decoded = jsonwebtoken_1.default.verify(token, config_1.config.jwtSecret);
            if (decoded && decoded.role === 'admin') {
                next();
                return;
            }
        }
        catch {
            // Ignore invalid JWT candidate and continue checking
        }
    }
    res.status(401).json({
        success: false,
        error: 'Unauthorized: Valid Purrfect Pal Studio admin credentials are required.'
    });
}
