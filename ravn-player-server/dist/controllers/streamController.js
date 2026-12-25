"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.StreamController = void 0;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const config_1 = require("../config");
const connection_1 = require("../db/connection");
const ffmpegService_1 = require("../services/ffmpegService");
const client_1 = require("../redis/client");
const catalogBuilder_1 = require("../services/catalogBuilder");
const streamTelemetry_1 = require("../services/streamTelemetry");
const ALLOWED_ABR_QUALITIES = new Set(['1080p', '720p', '480p']);
function extractRequestToken(req) {
    if (typeof req.query.token === 'string' && req.query.token.trim()) {
        return req.query.token.trim();
    }
    if (typeof req.query.api_key === 'string' && req.query.api_key.trim()) {
        return req.query.api_key.trim();
    }
    const headerToken = req.headers['x-stream-token'] || req.headers['x-api-key'];
    if (typeof headerToken === 'string' && headerToken.trim()) {
        return headerToken.trim();
    }
    const auth = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    if (auth.startsWith('Bearer ') && auth.slice(7).trim()) {
        return auth.slice(7).trim();
    }
    return '';
}
function appendTokenToUri(uri, token) {
    if (!token || !uri || uri.includes('token='))
        return uri;
    const sep = uri.includes('?') ? '&' : '?';
    return `${uri}${sep}token=${encodeURIComponent(token)}`;
}
function rewritePlaylistWithToken(m3u8, req) {
    const token = extractRequestToken(req);
    if (!token)
        return m3u8;
    return m3u8
        .split('\n')
        .map(rawLine => {
        const trimmed = rawLine.trim();
        if (!trimmed)
            return rawLine;
        if (trimmed.startsWith('#')) {
            if (trimmed.includes('URI="')) {
                return rawLine.replace(/URI="([^"]+)"/g, (_match, uri) => `URI="${appendTokenToUri(uri, token)}"`);
            }
            return rawLine;
        }
        return appendTokenToUri(trimmed, token);
    })
        .join('\n');
}
const memoryProgressByUser = new Map();
class StreamController {
    /**
     * Direct Play with HTTP Range requests (206 Partial Content)
     */
    static async directStream(req, res) {
        const { id } = req.params;
        const db = (0, connection_1.getDbPool)();
        try {
            const [rows] = await db.query('SELECT * FROM ravn_media_items WHERE id = ?', [id]);
            if (!rows || rows.length === 0) {
                return res.status(404).json({ error: 'Media item not found' });
            }
            const media = rows[0];
            const filePath = media.file_path;
            if (!filePath || typeof filePath !== 'string' || !fs_1.default.existsSync(filePath) || !fs_1.default.statSync(filePath).isFile()) {
                return res.status(404).json({ error: 'Source media file missing on disk' });
            }
            const stat = fs_1.default.statSync(filePath);
            const fileSize = stat.size;
            const range = req.headers.range;
            const ext = path_1.default.extname(filePath).toLowerCase();
            let contentType = 'video/mp4';
            if (ext === '.mkv')
                contentType = 'video/x-matroska';
            else if (ext === '.webm')
                contentType = 'video/webm';
            else if (ext === '.mov')
                contentType = 'video/quicktime';
            else if (ext === '.m4v')
                contentType = 'video/x-m4v';
            else if (ext === '.mp3')
                contentType = 'audio/mpeg';
            else if (ext === '.flac')
                contentType = 'audio/flac';
            else if (ext === '.m4a')
                contentType = 'audio/mp4';
            else if (ext === '.wav')
                contentType = 'audio/wav';
            streamTelemetry_1.streamTelemetry.recordStreamHit({
                mediaId: media.id,
                title: media.title,
                userAgent: req.get('user-agent'),
                ip: req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.ip,
                resolution: media.resolution,
                codec: media.video_codec || media.container_format,
                bitrateBps: Number(media.bitrate || 0),
                drmType: media.drm_type
            });
            // Only increment view counter once on initial GET request (bytes=0- or non-range)
            if (req.method !== 'HEAD' && (!range || range.startsWith('bytes=0-'))) {
                db.query('UPDATE ravn_media_items SET view_count = COALESCE(view_count, 0) + 1 WHERE id = ?', [id]).catch(() => null);
            }
            if (range) {
                const rangeSpec = range.replace(/^bytes=/i, '').split(',')[0].trim();
                const [startStr, endStr] = rangeSpec.split('-');
                let start;
                let end;
                if (startStr === '' && endStr) {
                    // Suffix byte range: bytes=-N
                    const suffixLen = parseInt(endStr, 10);
                    if (!Number.isFinite(suffixLen) || suffixLen <= 0) {
                        res.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
                        return res.end();
                    }
                    start = Math.max(0, fileSize - suffixLen);
                    end = fileSize - 1;
                }
                else {
                    start = parseInt(startStr, 10);
                    const parsedEnd = endStr ? parseInt(endStr, 10) : fileSize - 1;
                    end = Math.min(Number.isFinite(parsedEnd) ? parsedEnd : fileSize - 1, fileSize - 1);
                }
                if (!Number.isFinite(start) || start < 0 || start >= fileSize || end < start) {
                    res.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
                    return res.end();
                }
                const chunkSize = end - start + 1;
                res.writeHead(206, {
                    'Content-Range': `bytes ${start}-${end}/${fileSize}`,
                    'Accept-Ranges': 'bytes',
                    'Content-Length': chunkSize,
                    'Content-Type': contentType,
                    'Access-Control-Allow-Origin': '*'
                });
                if (req.method === 'HEAD') {
                    return res.end();
                }
                const fileStream = fs_1.default.createReadStream(filePath, { start, end });
                fileStream.on('error', (streamErr) => {
                    console.error('Direct range stream read error:', streamErr);
                    if (!res.destroyed)
                        res.end();
                });
                res.on('close', () => {
                    fileStream.destroy();
                });
                fileStream.pipe(res);
            }
            else {
                res.writeHead(200, {
                    'Content-Length': fileSize,
                    'Content-Type': contentType,
                    'Accept-Ranges': 'bytes',
                    'Access-Control-Allow-Origin': '*'
                });
                if (req.method === 'HEAD') {
                    return res.end();
                }
                const fileStream = fs_1.default.createReadStream(filePath);
                fileStream.on('error', (streamErr) => {
                    console.error('Direct stream read error:', streamErr);
                    if (!res.destroyed)
                        res.end();
                });
                res.on('close', () => {
                    fileStream.destroy();
                });
                fileStream.pipe(res);
            }
        }
        catch (err) {
            console.error('Direct stream error:', err);
            if (!res.headersSent) {
                res.status(500).json({ error: 'Failed to stream media' });
            }
        }
    }
    static sendSegmentFile(res, segmentPath, safeSegment, notFoundMsg) {
        try {
            if (!fs_1.default.existsSync(segmentPath) || !fs_1.default.statSync(segmentPath).isFile()) {
                return res.status(404).send(notFoundMsg);
            }
        }
        catch {
            return res.status(404).send(notFoundMsg);
        }
        const lower = safeSegment.toLowerCase();
        if (lower.endsWith('.m4s')) {
            res.setHeader('Content-Type', 'video/iso.segment');
            res.setHeader('Cache-Control', 'public, max-age=3600');
        }
        else if (lower.endsWith('.mp4')) {
            res.setHeader('Content-Type', 'video/mp4');
            res.setHeader('Cache-Control', 'public, max-age=3600');
        }
        else if (lower.endsWith('.ts')) {
            res.setHeader('Content-Type', 'video/mp2t');
            res.setHeader('Cache-Control', 'public, max-age=3600');
        }
        else if (lower.endsWith('.m3u8')) {
            res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
            res.setHeader('Cache-Control', 'no-cache');
        }
        res.setHeader('Access-Control-Allow-Origin', '*');
        return res.sendFile(path_1.default.resolve(segmentPath), (err) => {
            if (err && !res.headersSent && !res.destroyed) {
                res.status(404).end();
            }
        });
    }
    static async serveTranscodedPlaylist(req, res, opts) {
        const { mediaId, quality, variantSubdir, audioTrackIndex, timeoutLabel } = opts;
        const sendPlaylistFromDisk = (outputDir, playlistPath) => {
            if (res.headersSent || res.destroyed)
                return;
            try {
                const raw = fs_1.default.readFileSync(playlistPath, 'utf-8');
                ffmpegService_1.FFmpegService.touchCachedDir(outputDir);
                res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
                res.setHeader('Access-Control-Allow-Origin', '*');
                res.setHeader('Cache-Control', 'no-cache');
                res.status(200).send(rewritePlaylistWithToken(raw, req));
            }
            catch (readErr) {
                console.error('Failed to read generated HLS playlist:', readErr);
                if (!res.headersSent && !res.destroyed) {
                    res.status(500).json({ error: 'Generated HLS playlist unreadable' });
                }
            }
        };
        try {
            const db = (0, connection_1.getDbPool)();
            const [rows] = await db.query('SELECT * FROM ravn_media_items WHERE id = ?', [mediaId]);
            if (!rows || rows.length === 0) {
                return res.status(404).json({ error: 'Media item not found' });
            }
            const media = rows[0];
            if (!media.file_path || typeof media.file_path !== 'string' || !fs_1.default.existsSync(media.file_path) || !fs_1.default.statSync(media.file_path).isFile()) {
                return res.status(404).json({ error: 'Source media file missing on disk' });
            }
            const job = await ffmpegService_1.FFmpegService.startHlsTranscode({
                mediaId,
                filePath: media.file_path,
                targetResolution: quality,
                variantSubdir,
                audioTrackIndex
            });
            if (ffmpegService_1.FFmpegService.isPlaylistPlayable(job.outputDir, job.playlistPath)) {
                return sendPlaylistFromDisk(job.outputDir, job.playlistPath);
            }
            if (job.status === 'failed') {
                return res.status(500).json({ error: job.error || 'Failed to render HLS stream' });
            }
            let checks = 0;
            let settled = false;
            const interval = setInterval(() => {
                if (settled)
                    return;
                try {
                    checks++;
                    if (res.destroyed || res.headersSent) {
                        settled = true;
                        clearInterval(interval);
                        return;
                    }
                    if (job.status === 'failed') {
                        settled = true;
                        clearInterval(interval);
                        res.status(500).json({ error: job.error || 'MKV/video transcode failed' });
                        return;
                    }
                    if (ffmpegService_1.FFmpegService.isPlaylistPlayable(job.outputDir, job.playlistPath)) {
                        settled = true;
                        clearInterval(interval);
                        sendPlaylistFromDisk(job.outputDir, job.playlistPath);
                        return;
                    }
                    if (checks >= 60) {
                        settled = true;
                        clearInterval(interval);
                        if (!res.headersSent && !res.destroyed) {
                            res.status(504).json({ error: timeoutLabel });
                        }
                    }
                }
                catch (pollErr) {
                    settled = true;
                    clearInterval(interval);
                    console.error('HLS playlist polling error:', pollErr);
                    if (!res.headersSent && !res.destroyed) {
                        res.status(500).json({ error: 'HLS playlist polling failed' });
                    }
                }
            }, 300);
            res.on('close', () => {
                settled = true;
                clearInterval(interval);
            });
        }
        catch (err) {
            if (err?.code === 'TRANSCODE_BUSY') {
                res.setHeader('Retry-After', '5');
                return res.status(503).json({ error: err.message });
            }
            console.error('HLS stream error:', err);
            if (!res.headersSent && !res.destroyed) {
                res.status(500).json({ error: err?.message || 'Failed to initiate HLS transcode' });
            }
        }
    }
    /**
     * On-the-fly HLS Master Playlist generation
     */
    static async hlsPlaylist(req, res) {
        const safeId = path_1.default.basename(req.params.id || '');
        if (!safeId) {
            return res.status(400).json({ error: 'Invalid media id' });
        }
        const { quality = 'original', audioIndex } = req.query;
        const parsedAudio = audioIndex !== undefined ? parseInt(String(audioIndex), 10) : undefined;
        return StreamController.serveTranscodedPlaylist(req, res, {
            mediaId: safeId,
            quality: String(quality),
            audioTrackIndex: parsedAudio !== undefined && Number.isFinite(parsedAudio) ? parsedAudio : undefined,
            timeoutLabel: 'Transcoder timeout'
        });
    }
    /**
     * GET /stream/:id/abr.m3u8
     * Multi-bitrate adaptive HLS master playlist (1080p / 720p / 480p variants)
     */
    static async abrMasterPlaylist(req, res) {
        const safeId = path_1.default.basename(req.params.id || '');
        if (!safeId) {
            return res.status(400).send('Invalid media id');
        }
        let sourceWidth = 1920;
        let sourceHeight = 1080;
        try {
            const db = (0, connection_1.getDbPool)();
            const [rows] = await db.query('SELECT width, height FROM ravn_media_items WHERE id = ?', [safeId]);
            if (rows && rows.length > 0) {
                if (Number(rows[0].width) > 0)
                    sourceWidth = Number(rows[0].width);
                if (Number(rows[0].height) > 0)
                    sourceHeight = Number(rows[0].height);
            }
        }
        catch {
            // Fallback to standard 1080p ladder when DB offline
        }
        const masterM3U8 = rewritePlaylistWithToken(ffmpegService_1.FFmpegService.buildAbrMasterPlaylist({ sourceWidth, sourceHeight }), req);
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cache-Control', 'no-cache');
        return res.status(200).send(masterM3U8);
    }
    /**
     * GET /stream/:id/variant/:quality/playlist.m3u8
     * On-the-fly isolated variant HLS playlist (1080p / 720p / 480p)
     */
    static async hlsVariantPlaylist(req, res) {
        const safeId = path_1.default.basename(req.params.id || '');
        const quality = path_1.default.basename(req.params.quality || '');
        const { audioIndex } = req.query;
        if (!safeId || !ALLOWED_ABR_QUALITIES.has(quality)) {
            return res.status(400).json({ error: 'Invalid mediaId or quality (expected 1080p, 720p, or 480p)' });
        }
        const parsedAudio = audioIndex !== undefined ? parseInt(String(audioIndex), 10) : undefined;
        const validAudioIndex = parsedAudio !== undefined && Number.isFinite(parsedAudio) ? parsedAudio : undefined;
        const expectedJobKey = `${safeId}:${quality}:${validAudioIndex ?? 'default'}`;
        // Serve verified cached variant playlist without hitting DB when already complete
        const cachedDir = path_1.default.join(config_1.config.storage.transcodeCacheDir, safeId, quality);
        const cachedPlaylist = path_1.default.join(cachedDir, 'playlist.m3u8');
        if (ffmpegService_1.FFmpegService.isValidCompletedCache(cachedDir, cachedPlaylist, expectedJobKey)) {
            try {
                ffmpegService_1.FFmpegService.touchCachedDir(cachedDir);
                const raw = fs_1.default.readFileSync(cachedPlaylist, 'utf-8');
                res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
                res.setHeader('Access-Control-Allow-Origin', '*');
                res.setHeader('Cache-Control', 'no-cache');
                return res.status(200).send(rewritePlaylistWithToken(raw, req));
            }
            catch {
                // Fall through to DB-backed transcode path
            }
        }
        return StreamController.serveTranscodedPlaylist(req, res, {
            mediaId: safeId,
            quality,
            variantSubdir: quality,
            audioTrackIndex: validAudioIndex,
            timeoutLabel: 'ABR transcoder timeout'
        });
    }
    /**
     * GET /stream/:id/variant/:quality/:segment
     */
    static async hlsVariantSegment(req, res) {
        const safeId = path_1.default.basename(req.params.id || '');
        const quality = path_1.default.basename(req.params.quality || '');
        const safeSegment = path_1.default.basename(req.params.segment || '');
        if (!safeId || !ALLOWED_ABR_QUALITIES.has(quality) || !safeSegment || !/\.(m4s|mp4|ts|m3u8)$/i.test(safeSegment)) {
            return res.status(400).send('Invalid ABR variant segment path');
        }
        const segmentPath = path_1.default.join(config_1.config.storage.transcodeCacheDir, safeId, quality, safeSegment);
        ffmpegService_1.FFmpegService.touchActiveJobsForMedia(safeId);
        return StreamController.sendSegmentFile(res, segmentPath, safeSegment, 'Variant segment not found');
    }
    /**
     * Serve generated HLS fMP4 / TS segment files referenced by master.m3u8
     */
    static async hlsSegment(req, res) {
        const safeId = path_1.default.basename(req.params.id || '');
        const safeSegment = path_1.default.basename(req.params.segment || '');
        if (!safeId || !safeSegment || !/\.(m4s|mp4|ts|m3u8)$/i.test(safeSegment)) {
            return res.status(400).send('Invalid segment path');
        }
        const segmentPath = path_1.default.join(config_1.config.storage.transcodeCacheDir, safeId, safeSegment);
        ffmpegService_1.FFmpegService.touchActiveJobsForMedia(safeId);
        return StreamController.sendSegmentFile(res, segmentPath, safeSegment, 'Segment not found');
    }
    /**
     * Sync Watch Progress across devices
     * Supports both POST /stream/:id/progress and POST /stream/progress
     */
    static async updateProgress(req, res) {
        const id = req.params.id || req.body.mediaId;
        const currentTime = req.body.currentTime ?? req.body.positionSeconds ?? 0;
        const duration = req.body.duration ?? req.body.durationSeconds ?? 0;
        const completed = Boolean(req.body.completed);
        const deviceName = req.body.deviceName || 'Apple Device';
        const userId = req.body.userId || 'default_user';
        if (!id) {
            return res.status(400).json({ success: false, error: 'Missing mediaId' });
        }
        const db = (0, connection_1.getDbPool)();
        let persistedToDb = false;
        try {
            const historyId = `hist_${userId}_${id}`;
            await db.query(`INSERT INTO ravn_watch_history (id, user_id, media_item_id, current_time_seconds, duration_seconds, completed, last_watched_device)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           current_time_seconds = VALUES(current_time_seconds),
           duration_seconds = VALUES(duration_seconds),
           completed = VALUES(completed),
           last_watched_device = VALUES(last_watched_device)`, [historyId, userId, id, currentTime, duration, completed ? 1 : 0, deviceName]);
            persistedToDb = true;
        }
        catch (err) {
            // Non-fatal if mediaId is external/local or DB temporarily unavailable; cache still records progress
            console.warn('Progress DB persistence skipped:', err.message);
        }
        // Record progress in fast in-memory index so Continue Watching is instantaneously consistent
        if (!memoryProgressByUser.has(userId)) {
            memoryProgressByUser.set(userId, new Map());
        }
        memoryProgressByUser.get(userId).set(id, {
            mediaId: id,
            currentTime: Number(currentTime),
            duration: Number(duration),
            completed,
            deviceName,
            updatedAt: Date.now()
        });
        try {
            await client_1.cache.set(`progress:${userId}:${id}`, JSON.stringify({ currentTime, duration, completed, deviceName, timestamp: Date.now() }), 86400);
            res.json({ success: true, currentTime, persistedToDb });
        }
        catch (err) {
            console.error('Progress update error:', err);
            res.status(500).json({ error: 'Could not update progress' });
        }
    }
    /**
     * GET /api/stream/catalog & GET /api/admin/homepage
     * Returns real uploaded media catalog dynamically enriched with user Continue Watching history.
     */
    static async getCatalog(req, res) {
        try {
            const baseCatalog = (await catalogBuilder_1.CatalogBuilder.getPersistedCatalog(req)) || (0, catalogBuilder_1.emptyCatalog)();
            const userId = String(req.query.userId || 'default_user').trim() || 'default_user';
            let continueWatchingItems = [...(baseCatalog.continueWatching || [])];
            // 1. Live MySQL watch history join
            try {
                const db = (0, connection_1.getDbPool)();
                const [rows] = await db.query(`SELECT m.*, w.current_time_seconds, w.last_watched_at
           FROM ravn_watch_history w
           JOIN ravn_media_items m ON w.media_item_id = m.id
           WHERE w.user_id = ? AND w.completed = 0 AND w.current_time_seconds > 5
           ORDER BY w.last_watched_at DESC
           LIMIT 12`, [userId]);
                if (rows && rows.length > 0) {
                    continueWatchingItems = rows.map((r) => ({
                        ...(0, catalogBuilder_1.mapMediaRowToStreamItem)(r, req),
                        currentTime: Number(r.current_time_seconds || 0)
                    }));
                }
            }
            catch {
                // Non-blocking fallback when MySQL is unavailable
            }
            // 2. Merge recent in-memory progress hits matching any catalog item
            const memUserMap = memoryProgressByUser.get(userId);
            if (memUserMap && memUserMap.size > 0) {
                const allCatalogItems = [
                    ...baseCatalog.featured,
                    ...baseCatalog.top10,
                    ...baseCatalog.categories.flatMap(c => c.items)
                ];
                const byId = new Map(allCatalogItems.map(item => [item.id, item]));
                const recentEntries = Array.from(memUserMap.values())
                    .filter(e => !e.completed && e.currentTime > 5)
                    .sort((a, b) => b.updatedAt - a.updatedAt);
                for (const entry of recentEntries) {
                    const matched = byId.get(entry.mediaId);
                    if (matched && !continueWatchingItems.some(cw => cw.id === matched.id)) {
                        continueWatchingItems.unshift({
                            ...matched,
                            ...{ currentTime: entry.currentTime }
                        });
                    }
                }
            }
            res.json({
                ...baseCatalog,
                continueWatching: continueWatchingItems.slice(0, 12)
            });
        }
        catch (err) {
            console.error('Catalog fetch error:', err);
            res.status(500).json({ error: 'Failed to fetch homepage catalog' });
        }
    }
    /**
     * PUT/POST /api/stream/catalog & POST /api/admin/homepage
     * Allows Purrfect Pal Admin App to curate featured banner, Top 10, and category shelves.
     */
    static async updateCatalog(req, res) {
        try {
            const payload = req.body;
            if (!payload) {
                return res.status(400).json({ error: 'Missing catalog payload' });
            }
            const catalog = (0, catalogBuilder_1.normalizeCatalogUrls)({
                featured: Array.isArray(payload.featured) ? payload.featured : [],
                top10: Array.isArray(payload.top10) ? payload.top10 : [],
                categories: Array.isArray(payload.categories) ? payload.categories : [],
                continueWatching: Array.isArray(payload.continueWatching) ? payload.continueWatching : []
            }, req);
            await catalogBuilder_1.CatalogBuilder.persistCatalog(catalog);
            console.log(`[Admin] Homepage catalog updated: Featured=${catalog.featured.length}, Top10=${catalog.top10.length}, Shelves=${catalog.categories.length}`);
            res.json({
                success: true,
                message: 'Homepage catalog updated successfully',
                catalog
            });
        }
        catch (err) {
            console.error('Catalog update error:', err);
            res.status(500).json({ error: 'Failed to update homepage catalog' });
        }
    }
    /**
     * POST /api/admin/catalog/rebuild
     * Forces a fresh catalog rebuild from ravn_media_items
     */
    static async rebuildCatalog(req, res) {
        try {
            const catalog = await catalogBuilder_1.CatalogBuilder.rebuildAndPersistFromDb(req);
            res.json({ success: true, catalog });
        }
        catch (err) {
            console.error('Catalog rebuild error:', err);
            res.status(500).json({ success: false, error: 'Failed to rebuild catalog' });
        }
    }
}
exports.StreamController = StreamController;
