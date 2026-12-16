"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.streamTelemetry = void 0;
const crypto_1 = __importDefault(require("crypto"));
/**
 * Tracks real-time streaming playback sessions and cumulative metrics
 * for the Purrfect Pal Studio Admin Video Player Hub.
 */
class StreamTelemetryStore {
    sessions = new Map();
    totalStreamsToday = 0;
    totalBytesServed = 0;
    recordStreamHit(params) {
        const now = Date.now();
        this.pruneStale(now);
        const ua = params.userAgent || 'Apple AVPlayer';
        const key = `${params.mediaId}:${params.ip || 'client'}:${ua.slice(0, 32)}`;
        let session = this.sessions.get(key);
        if (!session) {
            this.totalStreamsToday += 1;
            session = {
                id: `strm_${crypto_1.default.createHash('sha1').update(key).digest('hex').slice(0, 12)}`,
                mediaId: params.mediaId,
                title: params.title,
                clientDevice: this.detectDeviceLabel(ua),
                resolution: params.resolution || '1080p',
                codec: (params.codec || 'HEVC').toUpperCase(),
                bitrateMbps: Math.round(((params.bitrateBps || 12_000_000) / 1_000_000) * 10) / 10,
                bufferHealthMs: 5200,
                drmStatus: params.drmType || 'TLS Direct Stream',
                userEmail: 'viewer@ravn.purrfectpal.studio',
                location: params.ip && params.ip !== '127.0.0.1' ? params.ip : 'Production CDN',
                startedAt: new Date(now).toISOString(),
                lastActiveMs: now
            };
            this.sessions.set(key, session);
        }
        else {
            session.lastActiveMs = now;
        }
        if (params.bytesServed && params.bytesServed > 0) {
            this.totalBytesServed += params.bytesServed;
        }
        return session;
    }
    getActiveSessions() {
        this.pruneStale(Date.now());
        return Array.from(this.sessions.values()).sort((a, b) => b.lastActiveMs - a.lastActiveMs);
    }
    terminateSession(sessionId) {
        for (const [key, session] of this.sessions.entries()) {
            if (session.id === sessionId) {
                this.sessions.delete(key);
                return true;
            }
        }
        return false;
    }
    getSummary() {
        const active = this.getActiveSessions();
        const totalMbps = active.reduce((acc, s) => acc + s.bitrateMbps, 0);
        return {
            activeStreamsNow: active.length,
            totalStreamsToday: Math.max(this.totalStreamsToday, active.length),
            bandwidthGbps: Math.round((totalMbps / 1000) * 100) / 100
        };
    }
    pruneStale(now) {
        const ttlMs = 15 * 60 * 1000;
        for (const [key, session] of this.sessions.entries()) {
            if (now - session.lastActiveMs > ttlMs) {
                this.sessions.delete(key);
            }
        }
    }
    detectDeviceLabel(userAgent) {
        const lower = userAgent.toLowerCase();
        if (lower.includes('iphone'))
            return 'iPhone (iOS)';
        if (lower.includes('ipad'))
            return 'iPadOS';
        if (lower.includes('appletv') || lower.includes('tvos'))
            return 'Apple TV 4K';
        if (lower.includes('visionos') || lower.includes('reality'))
            return 'Apple Vision Pro';
        if (lower.includes('mac') || lower.includes('darwin') || lower.includes('cfnetwork'))
            return 'Apple Silicon Mac / Ravn Player';
        if (lower.includes('windows'))
            return 'Windows Client';
        return 'Web / Streaming Client';
    }
}
exports.streamTelemetry = new StreamTelemetryStore();
