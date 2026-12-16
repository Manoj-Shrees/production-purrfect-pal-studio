import { cache } from '../redis/client';

export type WatchPartySyncPolicy = 'Host Controls Only' | 'Open Collaboration';

export interface WatchPartyParticipant {
  id: string;
  name: string;
  deviceType: string;
  ipAddress?: string | null;
  isOnline: boolean;
  latencyMs: number;
  joinedAt: string;
}

export interface WatchPartyMediaPayload {
  id: string;
  title: string;
  overview?: string;
  streamURL?: string | null;
  thumbnailURL?: string | null;
  backdropURL?: string | null;
  duration?: number;
  mediaType?: string;
  containerFormat?: string;
  videoCodec?: string;
  audioCodec?: string;
  resolution?: string;
  hdrFormat?: string;
  audioChannels?: string;
  is3D?: boolean;
  defaultVRMode?: string;
}

export interface WatchPartyRoom {
  id: string;
  roomCode: string;
  name: string;
  hostDeviceId: string;
  hostDeviceName: string;
  mediaId: string;
  mediaTitle: string;
  mediaThumbnailURL: string | null;
  mediaStreamURL: string | null;
  mediaItem?: WatchPartyMediaPayload | null;
  participants: WatchPartyParticipant[];
  isPlaying: boolean;
  playbackPosition: number;
  totalDuration: number;
  isPasscodeProtected: boolean;
  passcode?: string | null;
  syncPolicy: WatchPartySyncPolicy;
  isSpatialVoiceActive: boolean;
  lastSyncDate: string;
  lastSyncEpochMs: number;
  createdAt: string;
  updatedAt: string;
}

export interface PublicWatchPartyRoom extends Omit<WatchPartyRoom, 'passcode'> {
  participantCount: number;
  inviteUrl: string;
  deepLinkUrl: string;
}

const ROOM_TTL_SECONDS = 6 * 60 * 60; // 6 hours idle expiration
const ROOM_INDEX_KEY = 'watch_party:room_codes';
const ROOM_KEY_PREFIX = 'watch_party:room:';

export function normalizeRoomCode(raw?: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('RAVN-') && cleaned.length >= 6) return cleaned;
  if (/^RAVN[A-Z0-9]{4,}$/.test(cleaned)) {
    return `RAVN-${cleaned.slice(4)}`;
  }
  return cleaned;
}

export function normalizeSyncPolicy(raw?: string): WatchPartySyncPolicy {
  const v = String(raw || '').trim().toLowerCase();
  if (v === 'democratic' || v === 'open collaboration' || v === 'open') {
    return 'Open Collaboration';
  }
  return 'Host Controls Only';
}

export function generateRoomCode(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `RAVN-${num}`;
}

export function computeLivePlaybackPosition(room: WatchPartyRoom): number {
  const basePos = Math.max(0, Number(room.playbackPosition) || 0);
  if (!room.isPlaying) return basePos;
  const elapsedSec = Math.max(0, (Date.now() - (room.lastSyncEpochMs || Date.now())) / 1000);
  const pos = basePos + elapsedSec;
  if (room.totalDuration > 0) {
    return Math.min(pos, room.totalDuration);
  }
  return pos;
}

export function toPublicRoom(room: WatchPartyRoom, publicBaseUrl = 'https://ravn.purrfectpal.studio'): PublicWatchPartyRoom {
  const { passcode: _omittedPasscode, ...rest } = room;
  const base = publicBaseUrl.replace(/\/+$/, '');
  const livePos = computeLivePlaybackPosition(room);
  return {
    ...rest,
    playbackPosition: Number(livePos.toFixed(3)),
    participantCount: room.participants.length,
    inviteUrl: `${base}/party/join?code=${encodeURIComponent(room.roomCode)}`,
    deepLinkUrl: `ravnplayer://party/join?code=${encodeURIComponent(room.roomCode)}`,
  };
}

class WatchPartyService {
  private roomsByCode = new Map<string, WatchPartyRoom>();

  private async persistRoom(room: WatchPartyRoom): Promise<void> {
    this.roomsByCode.set(room.roomCode, room);
    await cache.set(`${ROOM_KEY_PREFIX}${room.roomCode}`, JSON.stringify(room), ROOM_TTL_SECONDS);
    await this.persistIndex();
  }

  private async removePersistedRoom(roomCode: string): Promise<void> {
    this.roomsByCode.delete(roomCode);
    await cache.del(`${ROOM_KEY_PREFIX}${roomCode}`);
    await this.persistIndex();
  }

  private async persistIndex(): Promise<void> {
    const codes = Array.from(this.roomsByCode.keys());
    await cache.set(ROOM_INDEX_KEY, JSON.stringify(codes), ROOM_TTL_SECONDS);
  }

  private pruneExpiredInMemory(): void {
    const cutoff = Date.now() - ROOM_TTL_SECONDS * 1000;
    for (const [code, room] of this.roomsByCode.entries()) {
      const updatedMs = Date.parse(room.updatedAt || room.lastSyncDate || '') || room.lastSyncEpochMs || 0;
      if (updatedMs > 0 && updatedMs < cutoff) {
        this.roomsByCode.delete(code);
      }
    }
  }

  private async loadRoomFromCache(roomCode: string): Promise<WatchPartyRoom | null> {
    const normalized = normalizeRoomCode(roomCode);
    if (!normalized) return null;

    const existing = this.roomsByCode.get(normalized);
    if (existing) return existing;

    const raw = await cache.get(`${ROOM_KEY_PREFIX}${normalized}`);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as WatchPartyRoom;
      if (parsed && parsed.roomCode) {
        this.roomsByCode.set(parsed.roomCode, parsed);
        return parsed;
      }
    } catch {
      // Ignore corrupt cache entries
    }
    return null;
  }

  async listRooms(): Promise<WatchPartyRoom[]> {
    this.pruneExpiredInMemory();

    // Hydrate any rooms persisted in Redis by another instance or pre-restart
    try {
      const indexRaw = await cache.get(ROOM_INDEX_KEY);
      if (indexRaw) {
        const codes = JSON.parse(indexRaw);
        if (Array.isArray(codes)) {
          for (const code of codes) {
            if (typeof code === 'string' && !this.roomsByCode.has(code)) {
              await this.loadRoomFromCache(code);
            }
          }
        }
      }
    } catch {
      // Non-blocking Redis hydration
    }

    return Array.from(this.roomsByCode.values()).sort(
      (a, b) => (b.lastSyncEpochMs || 0) - (a.lastSyncEpochMs || 0)
    );
  }

  async getRoom(codeOrId: string): Promise<WatchPartyRoom | null> {
    const normalized = normalizeRoomCode(codeOrId);
    if (!normalized) return null;

    const direct = await this.loadRoomFromCache(normalized);
    if (direct) return direct;

    const rooms = await this.listRooms();
    const upper = String(codeOrId || '').trim().toUpperCase();
    const noDash = normalized.replace(/-/g, '');
    return (
      rooms.find(
        (r) =>
          r.roomCode.toUpperCase() === normalized ||
          r.id.toUpperCase() === upper ||
          r.roomCode.replace(/-/g, '').toUpperCase() === noDash
      ) || null
    );
  }

  async createOrUpdateRoom(input: {
    id?: string;
    roomCode?: string;
    name?: string;
    hostDeviceId?: string;
    hostDeviceName?: string;
    hostDeviceType?: string;
    mediaId?: string;
    mediaTitle?: string;
    mediaThumbnailURL?: string | null;
    mediaStreamURL?: string | null;
    mediaItem?: WatchPartyMediaPayload | null;
    isPlaying?: boolean;
    playbackPosition?: number;
    totalDuration?: number;
    isPasscodeProtected?: boolean;
    passcode?: string | null;
    syncPolicy?: string;
    isSpatialVoiceActive?: boolean;
  }): Promise<WatchPartyRoom> {
    let code = normalizeRoomCode(input.roomCode);
    if (!code) {
      do {
        code = generateRoomCode();
      } while (this.roomsByCode.has(code));
    }

    const existing = await this.getRoom(code);
    const nowIso = new Date().toISOString();
    const nowMs = Date.now();
    const hostId = String(input.hostDeviceId || existing?.hostDeviceId || `host_${Math.random().toString(36).slice(2, 10)}`);
    const hostName = String(input.hostDeviceName || existing?.hostDeviceName || 'Ravn Host').trim() || 'Ravn Host';
    const hostType = String(input.hostDeviceType || 'Mac').trim() || 'Mac';

    const rawPasscode = input.passcode !== undefined ? input.passcode : existing?.passcode;
    const cleanPasscode = rawPasscode ? String(rawPasscode).trim() : null;
    const isPasscodeProtected = Boolean(
      input.isPasscodeProtected !== undefined
        ? input.isPasscodeProtected && Boolean(cleanPasscode)
        : existing?.isPasscodeProtected && Boolean(cleanPasscode)
    );

    const mediaTitle = String(
      input.mediaTitle || input.mediaItem?.title || existing?.mediaTitle || 'Shared Cinema Stream'
    ).trim();
    const mediaId = String(input.mediaId || input.mediaItem?.id || existing?.mediaId || code).trim();

    const participants = existing ? [...existing.participants] : [];
    const existingHostIdx = participants.findIndex((p) => p.id === hostId || p.name === hostName);
    const hostParticipant: WatchPartyParticipant = {
      id: hostId,
      name: hostName,
      deviceType: hostType,
      isOnline: true,
      latencyMs: existingHostIdx >= 0 ? participants[existingHostIdx].latencyMs : 12,
      joinedAt: existingHostIdx >= 0 ? participants[existingHostIdx].joinedAt : nowIso,
    };
    if (existingHostIdx >= 0) {
      participants[existingHostIdx] = hostParticipant;
    } else {
      participants.unshift(hostParticipant);
    }

    const room: WatchPartyRoom = {
      id: existing?.id || input.id || `party_${code.toLowerCase().replace(/[^a-z0-9]/g, '')}_${nowMs.toString(36)}`,
      roomCode: code,
      name: String(input.name || existing?.name || `${mediaTitle} Watch Room`).trim(),
      hostDeviceId: hostId,
      hostDeviceName: hostName,
      mediaId,
      mediaTitle,
      mediaThumbnailURL: input.mediaThumbnailURL ?? input.mediaItem?.thumbnailURL ?? existing?.mediaThumbnailURL ?? null,
      mediaStreamURL: input.mediaStreamURL ?? input.mediaItem?.streamURL ?? existing?.mediaStreamURL ?? null,
      mediaItem: input.mediaItem ?? existing?.mediaItem ?? null,
      participants,
      isPlaying: input.isPlaying !== undefined ? Boolean(input.isPlaying) : (existing?.isPlaying ?? true),
      playbackPosition: Math.max(0, Number(input.playbackPosition ?? existing?.playbackPosition ?? 0) || 0),
      totalDuration: Math.max(0, Number(input.totalDuration ?? input.mediaItem?.duration ?? existing?.totalDuration ?? 7200) || 7200),
      isPasscodeProtected,
      passcode: isPasscodeProtected ? cleanPasscode : null,
      syncPolicy: input.syncPolicy !== undefined ? normalizeSyncPolicy(input.syncPolicy) : (existing?.syncPolicy ?? 'Host Controls Only'),
      isSpatialVoiceActive: input.isSpatialVoiceActive !== undefined ? Boolean(input.isSpatialVoiceActive) : (existing?.isSpatialVoiceActive ?? true),
      lastSyncDate: nowIso,
      lastSyncEpochMs: nowMs,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    await this.persistRoom(room);
    return room;
  }

  async joinRoom(input: {
    codeOrId: string;
    deviceId: string;
    deviceName: string;
    deviceType?: string;
    passcode?: string;
    latencyMs?: number;
    ipAddress?: string | null;
  }): Promise<{ ok: true; room: WatchPartyRoom; participant: WatchPartyParticipant } | { ok: false; code: string; status: number; error: string }> {
    const room = await this.getRoom(input.codeOrId);
    if (!room) {
      return {
        ok: false,
        code: 'ROOM_NOT_FOUND',
        status: 404,
        error: `No active Watch Party found for code "${input.codeOrId}".`,
      };
    }

    if (room.isPasscodeProtected && room.passcode) {
      const supplied = String(input.passcode || '').trim();
      if (supplied !== room.passcode) {
        return {
          ok: false,
          code: 'INVALID_PASSCODE',
          status: 403,
          error: 'Incorrect Watch Party passcode.',
        };
      }
    }

    const nowIso = new Date().toISOString();
    const participant: WatchPartyParticipant = {
      id: input.deviceId,
      name: input.deviceName || 'Ravn Viewer',
      deviceType: input.deviceType || 'Apple Device',
      ipAddress: input.ipAddress ?? null,
      isOnline: true,
      latencyMs: typeof input.latencyMs === 'number' && input.latencyMs >= 0 ? Math.round(input.latencyMs) : 18,
      joinedAt: nowIso,
    };

    const existingIdx = room.participants.findIndex((p) => p.id === participant.id);
    if (existingIdx >= 0) {
      room.participants[existingIdx] = {
        ...room.participants[existingIdx],
        ...participant,
        joinedAt: room.participants[existingIdx].joinedAt,
      };
    } else {
      room.participants.push(participant);
    }

    room.updatedAt = nowIso;
    await this.persistRoom(room);
    return { ok: true, room, participant };
  }

  async leaveRoom(codeOrId: string, deviceIdOrName: string): Promise<WatchPartyRoom | null> {
    const room = await this.getRoom(codeOrId);
    if (!room) return null;

    const target = String(deviceIdOrName || '').trim();
    room.participants = room.participants.filter(
      (p) => p.id !== target && p.name !== target
    );
    room.updatedAt = new Date().toISOString();

    if (room.participants.length === 0) {
      await this.removePersistedRoom(room.roomCode);
      return null;
    }

    await this.persistRoom(room);
    return room;
  }

  async updatePlayback(
    codeOrId: string,
    deviceId: string,
    update: {
      action: 'play' | 'pause' | 'seek' | 'resync';
      currentTime: number;
      mediaId?: string;
      isPlaying?: boolean;
    }
  ): Promise<{ ok: true; room: WatchPartyRoom } | { ok: false; code: string; status: number; error: string }> {
    const room = await this.getRoom(codeOrId);
    if (!room) {
      return { ok: false, code: 'ROOM_NOT_FOUND', status: 404, error: 'Watch Party room not found.' };
    }

    if (room.syncPolicy === 'Host Controls Only' && deviceId && room.hostDeviceId && deviceId !== room.hostDeviceId) {
      return {
        ok: false,
        code: 'HOST_CONTROLS_ONLY',
        status: 403,
        error: `Only host "${room.hostDeviceName}" can control playback in this room.`,
      };
    }

    const nowIso = new Date().toISOString();
    const nowMs = Date.now();
    if (update.action === 'play') {
      room.isPlaying = true;
    } else if (update.action === 'pause') {
      room.isPlaying = false;
    } else if (typeof update.isPlaying === 'boolean') {
      room.isPlaying = update.isPlaying;
    }

    if (Number.isFinite(update.currentTime) && update.currentTime >= 0) {
      room.playbackPosition = Number(update.currentTime);
    }
    if (update.mediaId) {
      room.mediaId = update.mediaId;
    }
    room.lastSyncDate = nowIso;
    room.lastSyncEpochMs = nowMs;
    room.updatedAt = nowIso;

    await this.persistRoom(room);
    return { ok: true, room };
  }

  async updateMedia(
    codeOrId: string,
    deviceId: string,
    media: WatchPartyMediaPayload
  ): Promise<{ ok: true; room: WatchPartyRoom } | { ok: false; code: string; status: number; error: string }> {
    const room = await this.getRoom(codeOrId);
    if (!room) {
      return { ok: false, code: 'ROOM_NOT_FOUND', status: 404, error: 'Watch Party room not found.' };
    }

    if (room.syncPolicy === 'Host Controls Only' && deviceId && room.hostDeviceId && deviceId !== room.hostDeviceId) {
      return {
        ok: false,
        code: 'HOST_CONTROLS_ONLY',
        status: 403,
        error: `Only host "${room.hostDeviceName}" can change media in this room.`,
      };
    }

    const nowIso = new Date().toISOString();
    room.mediaId = media.id || room.mediaId;
    room.mediaTitle = media.title || room.mediaTitle;
    room.mediaThumbnailURL = media.thumbnailURL ?? room.mediaThumbnailURL;
    room.mediaStreamURL = media.streamURL ?? room.mediaStreamURL;
    room.mediaItem = media;
    if (typeof media.duration === 'number' && media.duration > 0) {
      room.totalDuration = media.duration;
    }
    room.playbackPosition = 0;
    room.lastSyncDate = nowIso;
    room.lastSyncEpochMs = Date.now();
    room.updatedAt = nowIso;

    await this.persistRoom(room);
    return { ok: true, room };
  }

  async deleteRoom(codeOrId: string): Promise<boolean> {
    const room = await this.getRoom(codeOrId);
    if (!room) return false;
    await this.removePersistedRoom(room.roomCode);
    return true;
  }
}

export const watchPartyService = new WatchPartyService();
