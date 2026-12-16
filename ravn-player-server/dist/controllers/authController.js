"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthController = void 0;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const connection_1 = require("../db/connection");
const config_1 = require("../config");
class AuthController {
    static async login(req, res) {
        const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
        const username = rawUsername || 'guest';
        const providedAdminKey = (typeof req.body?.adminKey === 'string' && req.body.adminKey.trim()) ||
            (typeof req.headers['x-api-key'] === 'string' && req.headers['x-api-key'].trim()) ||
            (typeof req.headers['x-proxy-key'] === 'string' && req.headers['x-proxy-key'].trim()) ||
            '';
        const configuredAdminKeys = [
            config_1.config.admin.apiKey,
            config_1.config.admin.adminKey,
            config_1.config.admin.proxyKey
        ].filter(Boolean);
        const isAdminAuthenticated = configuredAdminKeys.length > 0 && configuredAdminKeys.includes(providedAdminKey);
        const assignedRole = isAdminAuthenticated ? 'admin' : 'user';
        const db = (0, connection_1.getDbPool)();
        try {
            const [rows] = await db.query('SELECT * FROM ravn_users WHERE username = ? OR email = ? LIMIT 1', [username, username]);
            let user = rows && rows[0];
            if (!user) {
                const id = isAdminAuthenticated ? 'usr_admin_default' : `usr_${username.toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 32)}`;
                const email = username.includes('@') ? username : `${username}@purrfectpal.studio`;
                await db.query('INSERT IGNORE INTO ravn_users (id, username, email, password_hash, role) VALUES (?, ?, ?, ?, ?)', [id, username, email, 'managed', assignedRole]).catch(() => null);
                user = { id, username, email, role: assignedRole };
            }
            // Never elevate a session to admin without verified admin credentials
            const effectiveRole = isAdminAuthenticated ? 'admin' : 'user';
            const token = jsonwebtoken_1.default.sign({ id: user.id, username: user.username, role: effectiveRole }, config_1.config.jwtSecret, { expiresIn: '30d' });
            res.json({
                token,
                user: {
                    id: user.id,
                    username: user.username,
                    email: user.email,
                    role: effectiveRole
                }
            });
        }
        catch (err) {
            console.error('Auth error:', err);
            const fallbackUser = isAdminAuthenticated
                ? { id: 'usr_admin_default', username, email: `${username}@purrfectpal.studio`, role: 'admin' }
                : { id: 'guest', username: 'Guest', email: 'guest@purrfectpal.studio', role: 'user' };
            const fallbackToken = jsonwebtoken_1.default.sign({ id: fallbackUser.id, username: fallbackUser.username, role: fallbackUser.role }, config_1.config.jwtSecret, { expiresIn: '30d' });
            res.json({ token: fallbackToken, user: fallbackUser });
        }
    }
    static async me(req, res) {
        res.json({ status: 'authenticated', user: req.user || { id: 'default', username: 'Ravn Streamer' } });
    }
}
exports.AuthController = AuthController;
