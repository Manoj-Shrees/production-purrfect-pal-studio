import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { getDbPool } from '../db/connection';
import { config } from '../config';

export class AuthController {
  static async login(req: Request, res: Response) {
    const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const username = rawUsername || 'guest';
    const providedAdminKey =
      (typeof req.body?.adminKey === 'string' && req.body.adminKey.trim()) ||
      (typeof req.headers['x-api-key'] === 'string' && req.headers['x-api-key'].trim()) ||
      (typeof req.headers['x-proxy-key'] === 'string' && req.headers['x-proxy-key'].trim()) ||
      '';
    const configuredAdminKeys = [
      config.admin.apiKey,
      config.admin.adminKey,
      config.admin.proxyKey
    ].filter(Boolean);
    const isAdminAuthenticated =
      configuredAdminKeys.length > 0 && configuredAdminKeys.includes(providedAdminKey);
    const assignedRole: 'admin' | 'user' = isAdminAuthenticated ? 'admin' : 'user';
    const db = getDbPool();

    try {
      const [rows]: any = await db.query(
        'SELECT * FROM ravn_users WHERE username = ? OR email = ? LIMIT 1',
        [username, username]
      );
      let user = rows && rows[0];

      if (!user) {
        const id = isAdminAuthenticated ? 'usr_admin_default' : `usr_${username.toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 32)}`;
        const email = username.includes('@') ? username : `${username}@purrfectpal.studio`;
        await db.query(
          'INSERT IGNORE INTO ravn_users (id, username, email, password_hash, role) VALUES (?, ?, ?, ?, ?)',
          [id, username, email, 'managed', assignedRole]
        ).catch(() => null);
        user = { id, username, email, role: assignedRole };
      }

      // Never elevate a session to admin without verified admin credentials
      const effectiveRole: 'admin' | 'user' = isAdminAuthenticated ? 'admin' : 'user';

      const token = jwt.sign(
        { id: user.id, username: user.username, role: effectiveRole },
        config.jwtSecret,
        { expiresIn: '30d' }
      );

      res.json({
        token,
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          role: effectiveRole
        }
      });
    } catch (err) {
      console.error('Auth error:', err);
      const fallbackUser = isAdminAuthenticated
        ? { id: 'usr_admin_default', username, email: `${username}@purrfectpal.studio`, role: 'admin' as const }
        : { id: 'guest', username: 'Guest', email: 'guest@purrfectpal.studio', role: 'user' as const };
      const fallbackToken = jwt.sign(
        { id: fallbackUser.id, username: fallbackUser.username, role: fallbackUser.role },
        config.jwtSecret,
        { expiresIn: '30d' }
      );
      res.json({ token: fallbackToken, user: fallbackUser });
    }
  }

  static async me(req: Request, res: Response) {
    res.json({ status: 'authenticated', user: (req as any).user || { id: 'default', username: 'Ravn Streamer' } });
  }
}
