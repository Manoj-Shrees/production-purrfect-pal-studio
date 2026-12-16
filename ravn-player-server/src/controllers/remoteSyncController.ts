import { Request, Response } from 'express';
import { getDbPool } from '../db/connection';
import { cache } from '../redis/client';

export class RemoteSyncController {
  /**
   * Register or ping an active Apple device (iOS, macOS, tvOS, visionOS, or PS VR2 host)
   */
  static async registerDevice(req: Request, res: Response) {
    const { deviceId, deviceName, deviceType = 'ios', capabilities } = req.body;
    const db = getDbPool();

    try {
      const now = new Date();
      await db.query(
        `INSERT INTO ravn_devices (id, user_id, device_token, device_name, device_type, is_online, last_seen_at)
         VALUES (?, ?, ?, ?, ?, 1, ?)
         ON DUPLICATE KEY UPDATE
           device_name = VALUES(device_name),
           device_type = VALUES(device_type),
           is_online = 1,
           last_seen_at = ?`,
        [deviceId, 'default_user', deviceId, deviceName || 'Apple Device', deviceType, now, now]
      );

      await cache.set(
        `device:${deviceId}`,
        JSON.stringify({ deviceId, deviceName, deviceType, capabilities, lastSeen: Date.now() }),
        300
      );

      res.json({ success: true, registered: deviceId });
    } catch (err) {
      console.error('Device register error:', err);
      res.status(500).json({ error: 'Failed to register device' });
    }
  }

  /**
   * List all online devices available for playback handoff or remote control
   */
  static async listAvailableDevices(req: Request, res: Response) {
    const db = getDbPool();

    try {
      const [devices]: any = await db.query(
        'SELECT * FROM ravn_devices WHERE is_online = 1 ORDER BY last_seen_at DESC'
      );
      res.json({ devices });
    } catch (err) {
      console.error('List devices error:', err);
      res.json({ devices: [] });
    }
  }

  /**
   * Send playback command (play, pause, seek, switch3D, volume) to target device
   */
  static async sendCommand(req: Request, res: Response) {
    const { targetDeviceId, command, payload } = req.body;

    try {
      await cache.set(
        `command:${targetDeviceId}:${Date.now()}`,
        JSON.stringify({ command, payload, sentAt: Date.now() }),
        60
      );

      res.json({ success: true, targetDeviceId, command });
    } catch (err) {
      res.status(500).json({ error: 'Command dispatch failed' });
    }
  }
}
