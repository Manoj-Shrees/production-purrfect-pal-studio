"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SyncSocketServer = void 0;
const ws_1 = require("ws");
const watchPartyService_1 = require("../services/watchPartyService");
const config_1 = require("../config");
class SyncSocketServer {
    static activeInstance = null;
    wss;
    clients = new Map();
    rooms = new Map();
    heartbeatTimer;
    constructor(server) {
        this.wss = new ws_1.Server({ noServer: true });
        SyncSocketServer.activeInstance = this;
        server.on('upgrade', (request, socket, head) => {
            const urlPath = (request.url || '').split('?')[0];
            if (urlPath === '/ws/sync' ||
                urlPath.startsWith('/ws/sync/') ||
                urlPath === '/sync-socket' ||
                urlPath.startsWith('/sync-socket/') ||
                urlPath === '/player-api/ws/sync') {
                this.wss.handleUpgrade(request, socket, head, (ws) => {
                    this.wss.emit('connection', ws, request);
                });
            }
            else {
                socket.destroy();
            }
        });
        this.wss.on('connection', (ws) => {
            const client = {
                ws,
                deviceId: `dev_${Math.random().toString(36).substring(2, 10)}`,
                deviceName: 'Apple Client',
                deviceType: 'Apple Device',
                latencyMs: 18,
                isAlive: true,
            };
            this.clients.set(ws, client);
            ws.on('pong', () => {
                client.isAlive = true;
            });
            ws.on('message', (message) => {
                this.handleMessage(ws, message).catch((err) => {
                    console.warn('WS message handling error:', err);
                });
            });
            ws.on('close', () => {
                this.handleDisconnect(ws).catch(() => { });
            });
        });
        // Keep idle WebSocket connections alive across Nginx / Cloudflare Tunnel proxies
        this.heartbeatTimer = setInterval(() => {
            for (const [ws, client] of this.clients.entries()) {
                if (!client.isAlive) {
                    ws.terminate();
                    continue;
                }
                client.isAlive = false;
                if (ws.readyState === ws_1.WebSocket.OPEN) {
                    ws.ping();
                }
            }
        }, 30_000);
        this.heartbeatTimer.unref();
        console.log('⚡ WebSocket Sync & Watch Together server initialized at /ws/sync & /sync-socket/');
    }
    static broadcastRoomEvent(roomCodeOrId, data, excludeDeviceId) {
        SyncSocketServer.activeInstance?.broadcastToRoom(roomCodeOrId, data, undefined, excludeDeviceId);
    }
    async resolveCanonicalRoomKey(roomIdOrCode) {
        const room = await watchPartyService_1.watchPartyService.getRoom(roomIdOrCode);
        if (room)
            return room.roomCode;
        return (0, watchPartyService_1.normalizeRoomCode)(roomIdOrCode) || 'GLOBAL';
    }
    attachClientToRoomSocket(ws, client, roomCode) {
        if (client.currentRoomCode && client.currentRoomCode !== roomCode) {
            this.rooms.get(client.currentRoomCode)?.delete(ws);
        }
        client.currentRoomCode = roomCode;
        if (!this.rooms.has(roomCode)) {
            this.rooms.set(roomCode, new Set());
        }
        this.rooms.get(roomCode)?.add(ws);
    }
    async handleDisconnect(ws) {
        const client = this.clients.get(ws);
        this.clients.delete(ws);
        if (!client)
            return;
        const roomCode = client.currentRoomCode;
        if (!roomCode)
            return;
        const roomSet = this.rooms.get(roomCode);
        roomSet?.delete(ws);
        if (roomSet && roomSet.size === 0) {
            this.rooms.delete(roomCode);
        }
        await watchPartyService_1.watchPartyService.leaveRoom(roomCode, client.deviceId);
        this.broadcastToRoom(roomCode, {
            type: 'USER_LEFT',
            roomCode,
            deviceId: client.deviceId,
            deviceName: client.deviceName,
        }, ws);
    }
    async handleMessage(ws, rawMessage) {
        const client = this.clients.get(ws);
        if (!client)
            return;
        let msg;
        try {
            msg = JSON.parse(rawMessage.toString());
        }
        catch {
            return;
        }
        if (!msg || typeof msg.type !== 'string')
            return;
        switch (msg.type) {
            case 'PING': {
                ws.send(JSON.stringify({
                    type: 'PONG',
                    clientTimestamp: Number(msg.clientTimestamp || 0),
                    serverTimestamp: Date.now() / 1000,
                }));
                break;
            }
            case 'REGISTER_DEVICE': {
                client.deviceId = String(msg.deviceId || client.deviceId).trim();
                client.deviceName = String(msg.deviceName || client.deviceName).trim();
                client.deviceType = String(msg.deviceType || client.deviceType).trim();
                if (typeof msg.latencyMs === 'number' && msg.latencyMs >= 0) {
                    client.latencyMs = Math.round(msg.latencyMs);
                }
                ws.send(JSON.stringify({
                    type: 'REGISTERED',
                    deviceId: client.deviceId,
                    deviceName: client.deviceName,
                    serverTimestamp: Date.now() / 1000,
                }));
                break;
            }
            case 'CREATE_WATCH_PARTY': {
                if (msg.deviceId)
                    client.deviceId = String(msg.deviceId).trim();
                if (msg.hostDeviceName || msg.deviceName) {
                    client.deviceName = String(msg.hostDeviceName || msg.deviceName).trim();
                }
                if (msg.deviceType)
                    client.deviceType = String(msg.deviceType).trim();
                const room = await watchPartyService_1.watchPartyService.createOrUpdateRoom({
                    id: msg.id,
                    roomCode: msg.roomCode || msg.roomId,
                    name: msg.name || msg.title,
                    hostDeviceId: client.deviceId,
                    hostDeviceName: client.deviceName,
                    hostDeviceType: client.deviceType,
                    mediaId: msg.mediaId || msg.mediaItem?.id,
                    mediaTitle: msg.mediaTitle || msg.mediaItem?.title,
                    mediaThumbnailURL: msg.mediaThumbnailURL ?? msg.mediaItem?.thumbnailURL,
                    mediaStreamURL: msg.mediaStreamURL ?? msg.mediaItem?.streamURL,
                    mediaItem: msg.mediaItem || null,
                    isPlaying: msg.isPlaying,
                    playbackPosition: msg.playbackPosition,
                    totalDuration: msg.totalDuration,
                    isPasscodeProtected: msg.isPasscodeProtected,
                    passcode: msg.passcode,
                    syncPolicy: msg.syncPolicy,
                    isSpatialVoiceActive: msg.isSpatialVoiceActive,
                });
                this.attachClientToRoomSocket(ws, client, room.roomCode);
                const publicRoom = (0, watchPartyService_1.toPublicRoom)(room, config_1.config.publicBaseUrl);
                ws.send(JSON.stringify({ type: 'WATCH_PARTY_CREATED', room: publicRoom }));
                ws.send(JSON.stringify({ type: 'WATCH_PARTY_STATE', room: publicRoom }));
                break;
            }
            case 'JOIN_WATCH_PARTY': {
                if (msg.deviceId)
                    client.deviceId = String(msg.deviceId).trim();
                if (msg.deviceName)
                    client.deviceName = String(msg.deviceName).trim();
                if (msg.deviceType)
                    client.deviceType = String(msg.deviceType).trim();
                const rawTarget = String(msg.roomCode || msg.roomId || 'global_room').trim();
                let room = await watchPartyService_1.watchPartyService.getRoom(rawTarget);
                if (!room && msg.autoCreateIfMissing) {
                    room = await watchPartyService_1.watchPartyService.createOrUpdateRoom({
                        roomCode: rawTarget,
                        name: msg.name,
                        hostDeviceId: client.deviceId,
                        hostDeviceName: client.deviceName,
                        hostDeviceType: client.deviceType,
                        mediaId: msg.mediaId,
                        mediaTitle: msg.mediaTitle,
                    });
                }
                if (room) {
                    const result = await watchPartyService_1.watchPartyService.joinRoom({
                        codeOrId: room.roomCode,
                        deviceId: client.deviceId,
                        deviceName: client.deviceName,
                        deviceType: client.deviceType,
                        passcode: msg.passcode,
                        latencyMs: client.latencyMs,
                    });
                    if (!result.ok) {
                        ws.send(JSON.stringify({
                            type: 'WATCH_PARTY_ERROR',
                            code: result.code,
                            error: result.error,
                            roomCode: room.roomCode,
                        }));
                        return;
                    }
                    this.attachClientToRoomSocket(ws, client, result.room.roomCode);
                    const publicRoom = (0, watchPartyService_1.toPublicRoom)(result.room, config_1.config.publicBaseUrl);
                    ws.send(JSON.stringify({ type: 'WATCH_PARTY_STATE', room: publicRoom }));
                    this.broadcastToRoom(result.room.roomCode, {
                        type: 'USER_JOINED',
                        roomCode: result.room.roomCode,
                        deviceId: client.deviceId,
                        deviceName: client.deviceName,
                        deviceType: client.deviceType,
                        participant: result.participant,
                    }, ws);
                }
                else {
                    // Legacy fallback channel (when joining a bare room ID without REST pre-creation)
                    const fallbackCode = (0, watchPartyService_1.normalizeRoomCode)(rawTarget) || rawTarget;
                    this.attachClientToRoomSocket(ws, client, fallbackCode);
                    this.broadcastToRoom(fallbackCode, {
                        type: 'USER_JOINED',
                        roomCode: fallbackCode,
                        deviceId: client.deviceId,
                        deviceName: client.deviceName,
                        deviceType: client.deviceType,
                    }, ws);
                }
                break;
            }
            case 'LEAVE_WATCH_PARTY': {
                const roomCode = client.currentRoomCode || (0, watchPartyService_1.normalizeRoomCode)(msg.roomCode || msg.roomId);
                if (!roomCode)
                    break;
                this.rooms.get(roomCode)?.delete(ws);
                client.currentRoomCode = undefined;
                await watchPartyService_1.watchPartyService.leaveRoom(roomCode, client.deviceId);
                this.broadcastToRoom(roomCode, {
                    type: 'USER_LEFT',
                    roomCode,
                    deviceId: client.deviceId,
                    deviceName: client.deviceName,
                }, ws);
                break;
            }
            case 'PLAYBACK_ACTION': {
                const targetRoom = client.currentRoomCode || (await this.resolveCanonicalRoomKey(msg.roomCode || msg.roomId || ''));
                if (!targetRoom)
                    break;
                const action = String(msg.action || 'play').toLowerCase();
                const requestedTime = Math.max(0, Number(msg.currentTime ?? msg.position ?? 0) || 0);
                const existingRoom = await watchPartyService_1.watchPartyService.getRoom(targetRoom);
                if (existingRoom) {
                    const update = await watchPartyService_1.watchPartyService.updatePlayback(targetRoom, client.deviceId, {
                        action,
                        currentTime: requestedTime,
                        mediaId: msg.mediaId ? String(msg.mediaId) : undefined,
                    });
                    if (!update.ok) {
                        ws.send(JSON.stringify({
                            type: 'WATCH_PARTY_ERROR',
                            code: update.code,
                            error: update.error,
                            roomCode: targetRoom,
                        }));
                        return;
                    }
                }
                this.broadcastToRoom(targetRoom, {
                    type: 'SYNC_PLAYBACK',
                    roomCode: targetRoom,
                    action,
                    currentTime: requestedTime,
                    mediaId: msg.mediaId,
                    isPlaying: action === 'play' ? true : action === 'pause' ? false : existingRoom?.isPlaying,
                    timestamp: Number(msg.timestamp || Date.now() / 1000),
                    sender: client.deviceName,
                    senderDeviceId: client.deviceId,
                }, ws);
                break;
            }
            case 'CHANGE_MEDIA': {
                const targetRoom = client.currentRoomCode || (await this.resolveCanonicalRoomKey(msg.roomCode || msg.roomId || ''));
                if (!targetRoom || !msg.mediaItem)
                    break;
                const existingRoom = await watchPartyService_1.watchPartyService.getRoom(targetRoom);
                if (existingRoom) {
                    const update = await watchPartyService_1.watchPartyService.updateMedia(targetRoom, client.deviceId, msg.mediaItem);
                    if (!update.ok) {
                        ws.send(JSON.stringify({
                            type: 'WATCH_PARTY_ERROR',
                            code: update.code,
                            error: update.error,
                            roomCode: targetRoom,
                        }));
                        return;
                    }
                }
                this.broadcastToRoom(targetRoom, {
                    type: 'MEDIA_CHANGED',
                    roomCode: targetRoom,
                    mediaItem: msg.mediaItem,
                    sender: client.deviceName,
                    senderDeviceId: client.deviceId,
                }, ws);
                break;
            }
            case 'REACTION': {
                const targetRoom = client.currentRoomCode || (await this.resolveCanonicalRoomKey(msg.roomCode || msg.roomId || ''));
                if (!targetRoom || !msg.emoji)
                    break;
                this.broadcastToRoom(targetRoom, {
                    type: 'PARTY_REACTION',
                    roomCode: targetRoom,
                    emoji: String(msg.emoji),
                    sender: String(msg.sender || client.deviceName),
                    senderDeviceId: client.deviceId,
                    timestamp: Date.now() / 1000,
                }, ws);
                break;
            }
            case 'RESYNC_REQUEST': {
                const targetRoom = client.currentRoomCode || (await this.resolveCanonicalRoomKey(msg.roomCode || msg.roomId || ''));
                if (!targetRoom)
                    break;
                const room = await watchPartyService_1.watchPartyService.getRoom(targetRoom);
                if (room) {
                    ws.send(JSON.stringify({
                        type: 'SYNC_PLAYBACK',
                        roomCode: room.roomCode,
                        action: room.isPlaying ? 'play' : 'pause',
                        currentTime: (0, watchPartyService_1.computeLivePlaybackPosition)(room),
                        mediaId: room.mediaId,
                        isPlaying: room.isPlaying,
                        timestamp: Date.now() / 1000,
                        sender: room.hostDeviceName,
                        senderDeviceId: room.hostDeviceId,
                    }));
                    ws.send(JSON.stringify({
                        type: 'WATCH_PARTY_STATE',
                        room: (0, watchPartyService_1.toPublicRoom)(room, config_1.config.publicBaseUrl),
                    }));
                }
                break;
            }
            case 'REMOTE_CONTROL_INPUT': {
                const targetId = msg.targetDeviceId;
                for (const [otherWs, otherClient] of this.clients.entries()) {
                    if (otherClient.deviceId === targetId && otherWs.readyState === ws_1.WebSocket.OPEN) {
                        otherWs.send(JSON.stringify({
                            type: 'EXECUTE_REMOTE_CMD',
                            command: msg.command,
                            payload: msg.payload,
                            fromDevice: client.deviceName,
                            fromDeviceId: client.deviceId,
                        }));
                        break;
                    }
                }
                break;
            }
        }
    }
    broadcastToRoom(roomCode, data, excludeWs, excludeDeviceId) {
        const normalized = (0, watchPartyService_1.normalizeRoomCode)(roomCode) || roomCode;
        const room = this.rooms.get(normalized) || this.rooms.get(roomCode);
        if (!room)
            return;
        const payload = JSON.stringify(data);
        for (const clientWs of room) {
            if (clientWs === excludeWs || clientWs.readyState !== ws_1.WebSocket.OPEN)
                continue;
            if (excludeDeviceId) {
                const meta = this.clients.get(clientWs);
                if (meta?.deviceId === excludeDeviceId)
                    continue;
            }
            clientWs.send(payload);
        }
    }
}
exports.SyncSocketServer = SyncSocketServer;
