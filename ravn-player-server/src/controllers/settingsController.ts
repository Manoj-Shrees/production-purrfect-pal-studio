import { Request, Response } from 'express';
import crypto from 'crypto';
import { config } from '../config';
import { getDbPool } from '../db/connection';
import { invalidateStreamAuthCache, isStreamTokenRequired } from '../middleware/streamAuth';

export interface RavnRuntimeSettingsPayload {
  requireStreamToken: boolean;
  publicBaseUrl: string;
  playerApiPrefix: string;
  licenseEndpointUrl: string;
  drmEnabled: boolean;
  enableHwAccel: boolean;
  maxUploadBytes: number;
  maxUploadGB: number;
  activeTokenCount: number;
  totalTokenCount: number;
  serverVersion: string;
  nodeEnv: string;
}

async function loadSettingMap(): Promise<Record<string, string>> {
  const map: Record<string, string> = {};
  try {
    const db = getDbPool();
    const [rows]: any = await db.query('SELECT setting_key, setting_value FROM ravn_api_settings');
    if (Array.isArray(rows)) {
      for (const row of rows) {
        map[String(row.setting_key)] = String(row.setting_value);
      }
    }
  } catch {
    // Non-fatal fallback to env defaults
  }
  return map;
}

async function upsertSetting(key: string, value: string): Promise<void> {
  const db = getDbPool();
  await db.query(
    `INSERT INTO ravn_api_settings (setting_key, setting_value)
     VALUES (?, ?)
     ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
    [key, value]
  );
}

export class SettingsController {
  /**
   * GET /api/admin/settings
   * Returns live streaming & API configuration managed by Purrfect Pal Studio Admin App.
   */
  static async getSettings(_req: Request, res: Response) {
    try {
      const stored = await loadSettingMap();
      const requireStreamToken = await isStreamTokenRequired();

      const publicBaseUrl = (stored.publicBaseUrl || config.publicBaseUrl).replace(/\/+$/, '');
      const playerApiPrefix = stored.playerApiPrefix || config.playerApiPrefix;
      const licenseEndpointUrl = stored.licenseEndpointUrl || `${publicBaseUrl}/license`;
      const drmEnabled = stored.drmEnabled !== undefined ? stored.drmEnabled === 'true' : config.drm.enabled;
      const enableHwAccel = stored.enableHwAccel !== undefined ? stored.enableHwAccel === 'true' : config.features.enableHardwareAcceleration;
      const maxUploadBytes = stored.maxUploadBytes ? Number(stored.maxUploadBytes) : config.storage.maxUploadBytes;

      let activeTokenCount = 0;
      let totalTokenCount = 0;
      try {
        const db = getDbPool();
        const [rows]: any = await db.query(
          `SELECT COUNT(*) AS total,
                  SUM(CASE WHEN is_active = 1 AND (expires_at IS NULL OR expires_at > NOW()) THEN 1 ELSE 0 END) AS active
           FROM ravn_stream_tokens`
        );
        totalTokenCount = Number(rows?.[0]?.total || 0);
        activeTokenCount = Number(rows?.[0]?.active || 0);
      } catch {
        // Ignore if table not yet seeded
      }

      const payload: RavnRuntimeSettingsPayload = {
        requireStreamToken,
        publicBaseUrl,
        playerApiPrefix,
        licenseEndpointUrl,
        drmEnabled,
        enableHwAccel,
        maxUploadBytes,
        maxUploadGB: Math.max(1, Math.round((maxUploadBytes / (1024 * 1024 * 1024)) * 10) / 10),
        activeTokenCount,
        totalTokenCount,
        serverVersion: '2.5.0',
        nodeEnv: config.nodeEnv
      };

      return res.json({ success: true, settings: payload });
    } catch (err: any) {
      console.error('[SettingsController.getSettings] Error:', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  /**
   * PUT /api/admin/settings
   * Persists streaming & API configuration updates from Purrfect Pal Studio Admin App.
   */
  static async updateSettings(req: Request, res: Response) {
    try {
      const body = req.body || {};

      if (typeof body.requireStreamToken === 'boolean') {
        config.streaming.requireStreamToken = body.requireStreamToken;
        await upsertSetting('requireStreamToken', body.requireStreamToken ? 'true' : 'false');
      }
      if (typeof body.publicBaseUrl === 'string' && body.publicBaseUrl.trim()) {
        const clean = body.publicBaseUrl.trim().replace(/\/+$/, '');
        config.publicBaseUrl = clean;
        await upsertSetting('publicBaseUrl', clean);
      }
      if (typeof body.playerApiPrefix === 'string' && body.playerApiPrefix.trim()) {
        const cleanPrefix = body.playerApiPrefix.trim().startsWith('/')
          ? body.playerApiPrefix.trim()
          : `/${body.playerApiPrefix.trim()}`;
        config.playerApiPrefix = cleanPrefix;
        await upsertSetting('playerApiPrefix', cleanPrefix);
      }
      if (typeof body.licenseEndpointUrl === 'string' && body.licenseEndpointUrl.trim()) {
        await upsertSetting('licenseEndpointUrl', body.licenseEndpointUrl.trim().replace(/\/+$/, ''));
      }
      if (typeof body.drmEnabled === 'boolean') {
        config.drm.enabled = body.drmEnabled;
        await upsertSetting('drmEnabled', body.drmEnabled ? 'true' : 'false');
      }
      if (typeof body.enableHwAccel === 'boolean') {
        config.features.enableHardwareAcceleration = body.enableHwAccel;
        await upsertSetting('enableHwAccel', body.enableHwAccel ? 'true' : 'false');
      }
      if (body.maxUploadGB !== undefined && Number.isFinite(Number(body.maxUploadGB)) && Number(body.maxUploadGB) > 0) {
        const bytes = Math.round(Number(body.maxUploadGB) * 1024 * 1024 * 1024);
        config.storage.maxUploadBytes = bytes;
        await upsertSetting('maxUploadBytes', String(bytes));
      }

      invalidateStreamAuthCache();
      return SettingsController.getSettings(req, res);
    } catch (err: any) {
      console.error('[SettingsController.updateSettings] Error:', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  /**
   * GET /api/admin/stream-tokens
   * Lists all Streaming Access Tokens issued for Ravn Player clients.
   */
  static async listStreamTokens(_req: Request, res: Response) {
    try {
      const db = getDbPool();
      const [rows]: any = await db.query(
        `SELECT id, label, token_value, token_prefix, is_active, max_concurrent_streams,
                expires_at, last_used_at, created_by, created_at
         FROM ravn_stream_tokens
         ORDER BY created_at DESC`
      );

      const tokens = Array.isArray(rows)
        ? rows.map((r: any) => ({
            id: r.id,
            label: r.label,
            tokenValue: r.token_value,
            tokenPrefix: r.token_prefix,
            isActive: Boolean(r.is_active),
            maxConcurrentStreams: Number(r.max_concurrent_streams || 3),
            expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : null,
            lastUsedAt: r.last_used_at ? new Date(r.last_used_at).toISOString() : null,
            createdBy: r.created_by || 'Purrfect Pal Admin',
            createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString()
          }))
        : [];

      const streamServerUrl = `${config.publicBaseUrl}${config.playerApiPrefix}`;
      return res.json({
        success: true,
        streamServerUrl,
        requireStreamToken: await isStreamTokenRequired(),
        tokens
      });
    } catch (err: any) {
      console.error('[SettingsController.listStreamTokens] Error:', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  /**
   * POST /api/admin/stream-tokens
   * Generates a new cryptographically secure Streaming Access Token for Ravn Player.
   */
  static async createStreamToken(req: Request, res: Response) {
    try {
      const rawLabel = typeof req.body?.label === 'string' ? req.body.label.trim() : '';
      const label = rawLabel || `Ravn Viewer Token ${new Date().toISOString().slice(0, 10)}`;
      const maxConcurrentStreams = Math.max(1, Math.min(25, parseInt(String(req.body?.maxConcurrentStreams ?? 3), 10) || 3));
      const expiresDays = req.body?.expiresDays !== undefined && req.body?.expiresDays !== null
        ? parseInt(String(req.body.expiresDays), 10)
        : null;
      const createdBy = typeof req.body?.createdBy === 'string' && req.body.createdBy.trim()
        ? req.body.createdBy.trim().slice(0, 120)
        : 'Purrfect Pal Admin';

      const id = `stok_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const tokenValue = `rvn_live_${crypto.randomBytes(24).toString('hex')}`;
      const tokenPrefix = `${tokenValue.slice(0, 14)}…${tokenValue.slice(-4)}`;
      let expiresAt: Date | null = null;
      if (expiresDays && Number.isFinite(expiresDays) && expiresDays > 0) {
        expiresAt = new Date();
        expiresAt.setDate(expiresAt.getDate() + expiresDays);
      }

      const db = getDbPool();
      await db.query(
        `INSERT INTO ravn_stream_tokens
         (id, label, token_value, token_prefix, is_active, max_concurrent_streams, expires_at, created_by)
         VALUES (?, ?, ?, ?, TRUE, ?, ?, ?)`,
        [id, label, tokenValue, tokenPrefix, maxConcurrentStreams, expiresAt, createdBy]
      );

      invalidateStreamAuthCache();

      return res.status(201).json({
        success: true,
        streamServerUrl: `${config.publicBaseUrl}${config.playerApiPrefix}`,
        token: {
          id,
          label,
          tokenValue,
          tokenPrefix,
          isActive: true,
          maxConcurrentStreams,
          expiresAt: expiresAt ? expiresAt.toISOString() : null,
          lastUsedAt: null,
          createdBy,
          createdAt: new Date().toISOString()
        }
      });
    } catch (err: any) {
      console.error('[SettingsController.createStreamToken] Error:', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  /**
   * POST /api/admin/stream-tokens/:id/revoke
   */
  static async revokeStreamToken(req: Request, res: Response) {
    try {
      const id = String(req.params.id || '').trim();
      if (!id) return res.status(400).json({ success: false, error: 'Token ID is required.' });
      const db = getDbPool();
      const [result]: any = await db.query('UPDATE ravn_stream_tokens SET is_active = FALSE WHERE id = ?', [id]);
      invalidateStreamAuthCache();
      if (!result?.affectedRows) {
        return res.status(404).json({ success: false, error: 'Streaming token not found.' });
      }
      return res.json({ success: true, message: 'Streaming token revoked immediately.' });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  /**
   * POST /api/admin/stream-tokens/:id/reactivate
   */
  static async reactivateStreamToken(req: Request, res: Response) {
    try {
      const id = String(req.params.id || '').trim();
      if (!id) return res.status(400).json({ success: false, error: 'Token ID is required.' });
      const db = getDbPool();
      const [result]: any = await db.query('UPDATE ravn_stream_tokens SET is_active = TRUE WHERE id = ?', [id]);
      invalidateStreamAuthCache();
      if (!result?.affectedRows) {
        return res.status(404).json({ success: false, error: 'Streaming token not found.' });
      }
      return res.json({ success: true, message: 'Streaming token reactivated.' });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  /**
   * DELETE /api/admin/stream-tokens/:id
   */
  static async deleteStreamToken(req: Request, res: Response) {
    try {
      const id = String(req.params.id || '').trim();
      if (!id) return res.status(400).json({ success: false, error: 'Token ID is required.' });
      const db = getDbPool();
      const [result]: any = await db.query('DELETE FROM ravn_stream_tokens WHERE id = ?', [id]);
      invalidateStreamAuthCache();
      if (!result?.affectedRows) {
        return res.status(404).json({ success: false, error: 'Streaming token not found.' });
      }
      return res.json({ success: true, message: 'Streaming token deleted permanently.' });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }
}
