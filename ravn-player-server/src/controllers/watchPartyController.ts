import { Request, Response } from 'express';
import { config } from '../config';
import {
  normalizeRoomCode,
  toPublicRoom,
  watchPartyService,
} from '../services/watchPartyService';
import { SyncSocketServer } from '../sockets/syncSocket';

export class WatchPartyController {
  private static wsUrlForRequest(req: Request): string {
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'ravn.purrfectpal.studio';
    const proto = ((req.headers['x-forwarded-proto'] as string) || req.protocol || 'https').toLowerCase();
    const wsProto = proto === 'http' ? 'ws' : 'wss';
    return `${wsProto}://${host}/sync-socket/`;
  }

  static async listRooms(req: Request, res: Response): Promise<void> {
    try {
      const rooms = await watchPartyService.listRooms();
      const publicRooms = rooms.map((r) => toPublicRoom(r, config.publicBaseUrl));
      res.json({
        success: true,
        count: publicRooms.length,
        wsUrl: WatchPartyController.wsUrlForRequest(req),
        rooms: publicRooms,
      });
    } catch (err: any) {
      console.error('[WatchParty.listRooms] Error:', err);
      res.status(500).json({ success: false, error: 'Failed to list active Watch Parties.' });
    }
  }

  static async getRoom(req: Request, res: Response): Promise<void> {
    try {
      const rawCode = String(req.params.code || '').trim();
      const room = await watchPartyService.getRoom(rawCode);
      if (!room) {
        res.status(404).json({
          success: false,
          code: 'ROOM_NOT_FOUND',
          error: `No active Watch Party found for "${rawCode}".`,
        });
        return;
      }
      res.json({
        success: true,
        wsUrl: WatchPartyController.wsUrlForRequest(req),
        room: toPublicRoom(room, config.publicBaseUrl),
      });
    } catch (err: any) {
      console.error('[WatchParty.getRoom] Error:', err);
      res.status(500).json({ success: false, error: 'Failed to look up Watch Party room.' });
    }
  }

  static async createRoom(req: Request, res: Response): Promise<void> {
    try {
      const body = req.body || {};
      const room = await watchPartyService.createOrUpdateRoom({
        id: body.id,
        roomCode: body.roomCode || body.code,
        name: body.name || body.title,
        hostDeviceId: body.hostDeviceId || body.deviceId,
        hostDeviceName: body.hostDeviceName || body.deviceName,
        hostDeviceType: body.hostDeviceType || body.deviceType,
        mediaId: body.mediaId || body.mediaItem?.id,
        mediaTitle: body.mediaTitle || body.mediaItem?.title,
        mediaThumbnailURL: body.mediaThumbnailURL ?? body.mediaItem?.thumbnailURL,
        mediaStreamURL: body.mediaStreamURL ?? body.mediaItem?.streamURL,
        mediaItem: body.mediaItem || null,
        isPlaying: body.isPlaying,
        playbackPosition: body.playbackPosition,
        totalDuration: body.totalDuration,
        isPasscodeProtected: body.isPasscodeProtected,
        passcode: body.passcode,
        syncPolicy: body.syncPolicy,
        isSpatialVoiceActive: body.isSpatialVoiceActive,
      });

      const publicRoom = toPublicRoom(room, config.publicBaseUrl);
      SyncSocketServer.broadcastRoomEvent(room.roomCode, {
        type: 'WATCH_PARTY_STATE',
        room: publicRoom,
      });

      res.status(201).json({
        success: true,
        wsUrl: WatchPartyController.wsUrlForRequest(req),
        room: publicRoom,
      });
    } catch (err: any) {
      console.error('[WatchParty.createRoom] Error:', err);
      res.status(500).json({ success: false, error: 'Failed to create Watch Party room.' });
    }
  }

  static async joinRoom(req: Request, res: Response): Promise<void> {
    try {
      const rawCode = String(req.params.code || req.body?.roomCode || '').trim();
      const body = req.body || {};
      const deviceId = String(body.deviceId || `dev_${Math.random().toString(36).slice(2, 10)}`).trim();
      const deviceName = String(body.deviceName || 'Ravn Viewer').trim();
      const deviceType = String(body.deviceType || 'Apple Device').trim();
      const ipAddress = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || null;

      const result = await watchPartyService.joinRoom({
        codeOrId: rawCode,
        deviceId,
        deviceName,
        deviceType,
        passcode: body.passcode,
        latencyMs: typeof body.latencyMs === 'number' ? body.latencyMs : undefined,
        ipAddress,
      });

      if (!result.ok) {
        res.status(result.status).json({
          success: false,
          code: result.code,
          error: result.error,
        });
        return;
      }

      const publicRoom = toPublicRoom(result.room, config.publicBaseUrl);
      SyncSocketServer.broadcastRoomEvent(
        result.room.roomCode,
        {
          type: 'USER_JOINED',
          roomCode: result.room.roomCode,
          deviceId: result.participant.id,
          deviceName: result.participant.name,
          deviceType: result.participant.deviceType,
          participant: result.participant,
        },
        result.participant.id
      );

      res.json({
        success: true,
        wsUrl: WatchPartyController.wsUrlForRequest(req),
        room: publicRoom,
        participant: result.participant,
      });
    } catch (err: any) {
      console.error('[WatchParty.joinRoom] Error:', err);
      res.status(500).json({ success: false, error: 'Failed to join Watch Party room.' });
    }
  }

  static async leaveRoom(req: Request, res: Response): Promise<void> {
    try {
      const rawCode = String(req.params.code || req.body?.roomCode || '').trim();
      const deviceId = String(req.body?.deviceId || req.body?.deviceName || '').trim();
      const normalizedCode = normalizeRoomCode(rawCode) || rawCode;

      const updatedRoom = await watchPartyService.leaveRoom(normalizedCode, deviceId);
      SyncSocketServer.broadcastRoomEvent(
        normalizedCode,
        {
          type: 'USER_LEFT',
          roomCode: normalizedCode,
          deviceId,
          deviceName: String(req.body?.deviceName || deviceId),
        },
        deviceId
      );

      res.json({
        success: true,
        closed: !updatedRoom,
        room: updatedRoom ? toPublicRoom(updatedRoom, config.publicBaseUrl) : null,
      });
    } catch (err: any) {
      console.error('[WatchParty.leaveRoom] Error:', err);
      res.status(500).json({ success: false, error: 'Failed to leave Watch Party room.' });
    }
  }

  static async syncRoom(req: Request, res: Response): Promise<void> {
    try {
      const rawCode = String(req.params.code || '').trim();
      const body = req.body || {};
      const deviceId = String(body.deviceId || '').trim();
      const action = String(body.action || 'play').toLowerCase() as 'play' | 'pause' | 'seek' | 'resync';
      const currentTime = Math.max(0, Number(body.currentTime ?? body.position ?? 0) || 0);

      const update = await watchPartyService.updatePlayback(rawCode, deviceId, {
        action,
        currentTime,
        mediaId: body.mediaId,
        isPlaying: body.isPlaying,
      });

      if (!update.ok) {
        res.status(update.status).json({
          success: false,
          code: update.code,
          error: update.error,
        });
        return;
      }

      const publicRoom = toPublicRoom(update.room, config.publicBaseUrl);
      SyncSocketServer.broadcastRoomEvent(
        update.room.roomCode,
        {
          type: 'SYNC_PLAYBACK',
          roomCode: update.room.roomCode,
          action,
          currentTime: publicRoom.playbackPosition,
          mediaId: update.room.mediaId,
          isPlaying: update.room.isPlaying,
          timestamp: Date.now() / 1000,
          sender: String(body.deviceName || update.room.hostDeviceName),
          senderDeviceId: deviceId,
        },
        deviceId || undefined
      );

      res.json({
        success: true,
        room: publicRoom,
      });
    } catch (err: any) {
      console.error('[WatchParty.syncRoom] Error:', err);
      res.status(500).json({ success: false, error: 'Failed to synchronize Watch Party room.' });
    }
  }

  static async deleteRoom(req: Request, res: Response): Promise<void> {
    try {
      const rawCode = String(req.params.code || '').trim();
      const room = await watchPartyService.getRoom(rawCode);
      if (!room) {
        res.status(404).json({ success: false, error: 'Watch Party room not found.' });
        return;
      }
      await watchPartyService.deleteRoom(room.roomCode);
      SyncSocketServer.broadcastRoomEvent(room.roomCode, {
        type: 'WATCH_PARTY_ENDED',
        roomCode: room.roomCode,
      });
      res.json({ success: true, roomCode: room.roomCode });
    } catch (err: any) {
      console.error('[WatchParty.deleteRoom] Error:', err);
      res.status(500).json({ success: false, error: 'Failed to delete Watch Party room.' });
    }
  }
}
