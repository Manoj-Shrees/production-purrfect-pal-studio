"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.WatchPartyController = void 0;
const config_1 = require("../config");
const watchPartyService_1 = require("../services/watchPartyService");
const syncSocket_1 = require("../sockets/syncSocket");
class WatchPartyController {
    static wsUrlForRequest(req) {
        const host = req.headers['x-forwarded-host'] || req.headers.host || 'ravn.purrfectpal.studio';
        const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'https').toLowerCase();
        const wsProto = proto === 'http' ? 'ws' : 'wss';
        return `${wsProto}://${host}/sync-socket/`;
    }
    static async listRooms(req, res) {
        try {
            const rooms = await watchPartyService_1.watchPartyService.listRooms();
            const publicRooms = rooms.map((r) => (0, watchPartyService_1.toPublicRoom)(r, config_1.config.publicBaseUrl));
            res.json({
                success: true,
                count: publicRooms.length,
                wsUrl: WatchPartyController.wsUrlForRequest(req),
                rooms: publicRooms,
            });
        }
        catch (err) {
            console.error('[WatchParty.listRooms] Error:', err);
            res.status(500).json({ success: false, error: 'Failed to list active Watch Parties.' });
        }
    }
    static async getRoom(req, res) {
        try {
            const rawCode = String(req.params.code || '').trim();
            const room = await watchPartyService_1.watchPartyService.getRoom(rawCode);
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
                room: (0, watchPartyService_1.toPublicRoom)(room, config_1.config.publicBaseUrl),
            });
        }
        catch (err) {
            console.error('[WatchParty.getRoom] Error:', err);
            res.status(500).json({ success: false, error: 'Failed to look up Watch Party room.' });
        }
    }
    static async createRoom(req, res) {
        try {
            const body = req.body || {};
            const room = await watchPartyService_1.watchPartyService.createOrUpdateRoom({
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
            const publicRoom = (0, watchPartyService_1.toPublicRoom)(room, config_1.config.publicBaseUrl);
            syncSocket_1.SyncSocketServer.broadcastRoomEvent(room.roomCode, {
                type: 'WATCH_PARTY_STATE',
                room: publicRoom,
            });
            res.status(201).json({
                success: true,
                wsUrl: WatchPartyController.wsUrlForRequest(req),
                room: publicRoom,
            });
        }
        catch (err) {
            console.error('[WatchParty.createRoom] Error:', err);
            res.status(500).json({ success: false, error: 'Failed to create Watch Party room.' });
        }
    }
    static async joinRoom(req, res) {
        try {
            const rawCode = String(req.params.code || req.body?.roomCode || '').trim();
            const body = req.body || {};
            const deviceId = String(body.deviceId || `dev_${Math.random().toString(36).slice(2, 10)}`).trim();
            const deviceName = String(body.deviceName || 'Ravn Viewer').trim();
            const deviceType = String(body.deviceType || 'Apple Device').trim();
            const ipAddress = req.headers['x-forwarded-for'] || req.socket.remoteAddress || null;
            const result = await watchPartyService_1.watchPartyService.joinRoom({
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
            const publicRoom = (0, watchPartyService_1.toPublicRoom)(result.room, config_1.config.publicBaseUrl);
            syncSocket_1.SyncSocketServer.broadcastRoomEvent(result.room.roomCode, {
                type: 'USER_JOINED',
                roomCode: result.room.roomCode,
                deviceId: result.participant.id,
                deviceName: result.participant.name,
                deviceType: result.participant.deviceType,
                participant: result.participant,
            }, result.participant.id);
            res.json({
                success: true,
                wsUrl: WatchPartyController.wsUrlForRequest(req),
                room: publicRoom,
                participant: result.participant,
            });
        }
        catch (err) {
            console.error('[WatchParty.joinRoom] Error:', err);
            res.status(500).json({ success: false, error: 'Failed to join Watch Party room.' });
        }
    }
    static async leaveRoom(req, res) {
        try {
            const rawCode = String(req.params.code || req.body?.roomCode || '').trim();
            const deviceId = String(req.body?.deviceId || req.body?.deviceName || '').trim();
            const normalizedCode = (0, watchPartyService_1.normalizeRoomCode)(rawCode) || rawCode;
            const updatedRoom = await watchPartyService_1.watchPartyService.leaveRoom(normalizedCode, deviceId);
            syncSocket_1.SyncSocketServer.broadcastRoomEvent(normalizedCode, {
                type: 'USER_LEFT',
                roomCode: normalizedCode,
                deviceId,
                deviceName: String(req.body?.deviceName || deviceId),
            }, deviceId);
            res.json({
                success: true,
                closed: !updatedRoom,
                room: updatedRoom ? (0, watchPartyService_1.toPublicRoom)(updatedRoom, config_1.config.publicBaseUrl) : null,
            });
        }
        catch (err) {
            console.error('[WatchParty.leaveRoom] Error:', err);
            res.status(500).json({ success: false, error: 'Failed to leave Watch Party room.' });
        }
    }
    static async syncRoom(req, res) {
        try {
            const rawCode = String(req.params.code || '').trim();
            const body = req.body || {};
            const deviceId = String(body.deviceId || '').trim();
            const action = String(body.action || 'play').toLowerCase();
            const currentTime = Math.max(0, Number(body.currentTime ?? body.position ?? 0) || 0);
            const update = await watchPartyService_1.watchPartyService.updatePlayback(rawCode, deviceId, {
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
            const publicRoom = (0, watchPartyService_1.toPublicRoom)(update.room, config_1.config.publicBaseUrl);
            syncSocket_1.SyncSocketServer.broadcastRoomEvent(update.room.roomCode, {
                type: 'SYNC_PLAYBACK',
                roomCode: update.room.roomCode,
                action,
                currentTime: publicRoom.playbackPosition,
                mediaId: update.room.mediaId,
                isPlaying: update.room.isPlaying,
                timestamp: Date.now() / 1000,
                sender: String(body.deviceName || update.room.hostDeviceName),
                senderDeviceId: deviceId,
            }, deviceId || undefined);
            res.json({
                success: true,
                room: publicRoom,
            });
        }
        catch (err) {
            console.error('[WatchParty.syncRoom] Error:', err);
            res.status(500).json({ success: false, error: 'Failed to synchronize Watch Party room.' });
        }
    }
    static async deleteRoom(req, res) {
        try {
            const rawCode = String(req.params.code || '').trim();
            const room = await watchPartyService_1.watchPartyService.getRoom(rawCode);
            if (!room) {
                res.status(404).json({ success: false, error: 'Watch Party room not found.' });
                return;
            }
            await watchPartyService_1.watchPartyService.deleteRoom(room.roomCode);
            syncSocket_1.SyncSocketServer.broadcastRoomEvent(room.roomCode, {
                type: 'WATCH_PARTY_ENDED',
                roomCode: room.roomCode,
            });
            res.json({ success: true, roomCode: room.roomCode });
        }
        catch (err) {
            console.error('[WatchParty.deleteRoom] Error:', err);
            res.status(500).json({ success: false, error: 'Failed to delete Watch Party room.' });
        }
    }
}
exports.WatchPartyController = WatchPartyController;
