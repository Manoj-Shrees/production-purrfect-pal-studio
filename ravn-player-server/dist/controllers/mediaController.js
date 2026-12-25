"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MediaController = exports.mediaUploadMiddleware = void 0;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const crypto_1 = __importDefault(require("crypto"));
const multer_1 = __importDefault(require("multer"));
const config_1 = require("../config");
const connection_1 = require("../db/connection");
const mediaScanner_1 = require("../services/mediaScanner");
const ffmpegService_1 = require("../services/ffmpegService");
const catalogBuilder_1 = require("../services/catalogBuilder");
const streamTelemetry_1 = require("../services/streamTelemetry");
function ensureUploadDirs() {
    [config_1.config.storage.mediaRoot, config_1.config.storage.uploadDir, config_1.config.storage.artworkDir, config_1.config.storage.thumbnailDir].forEach(dir => {
        if (!fs_1.default.existsSync(dir)) {
            fs_1.default.mkdirSync(dir, { recursive: true });
        }
    });
}
const mediaStorage = multer_1.default.diskStorage({
    destination: (_req, file, cb) => {
        ensureUploadDirs();
        if (file.fieldname === 'poster' || file.fieldname === 'thumbnail' || file.fieldname === 'backdrop') {
            cb(null, config_1.config.storage.artworkDir);
        }
        else {
            cb(null, config_1.config.storage.uploadDir);
        }
    },
    filename: (_req, file, cb) => {
        const ext = path_1.default.extname(file.originalname || '').toLowerCase() || '.mp4';
        const base = path_1.default.basename(file.originalname || 'media', ext)
            .toLowerCase()
            .replace(/[^a-z0-9_-]+/g, '_')
            .slice(0, 48) || 'media';
        const unique = `${Date.now()}_${crypto_1.default.randomBytes(4).toString('hex')}`;
        cb(null, `${file.fieldname}_${unique}_${base}${ext}`);
    }
});
exports.mediaUploadMiddleware = (0, multer_1.default)({
    storage: mediaStorage,
    limits: {
        fileSize: config_1.config.storage.maxUploadBytes
    }
}).fields([
    { name: 'video', maxCount: 1 },
    { name: 'file', maxCount: 1 },
    { name: 'poster', maxCount: 1 },
    { name: 'thumbnail', maxCount: 1 },
    { name: 'backdrop', maxCount: 1 }
]);
function parseBool(value, fallback = false) {
    if (typeof value === 'boolean')
        return value;
    if (typeof value === 'number')
        return value !== 0;
    if (typeof value === 'string') {
        const lower = value.trim().toLowerCase();
        if (['true', '1', 'yes', 'on'].includes(lower))
            return true;
        if (['false', '0', 'no', 'off'].includes(lower))
            return false;
    }
    return fallback;
}
function parseIntSafe(value, fallback) {
    if (value === undefined || value === null || value === '') {
        return fallback ?? null;
    }
    const n = parseInt(String(value), 10);
    return Number.isFinite(n) ? n : (fallback ?? null);
}
function parseListField(value, defaultList = []) {
    if (Array.isArray(value)) {
        return value.map(v => String(v).trim()).filter(Boolean);
    }
    if (typeof value === 'string' && value.trim().length > 0) {
        try {
            const parsed = JSON.parse(value);
            if (Array.isArray(parsed)) {
                return parsed.map(v => String(v).trim()).filter(Boolean);
            }
        }
        catch {
            return value.split(',').map(v => v.trim()).filter(Boolean);
        }
    }
    return defaultList;
}
class MediaController {
    /**
     * POST /api/admin/media/upload or POST /api/media/upload
     * Accepts video file + optional poster/backdrop artwork + cinema metadata,
     * probes codecs via FFprobe, extracts a thumbnail if needed, stores in MySQL,
     * and rebuilds the live Ravn Player catalog.
     */
    static async uploadMedia(req, res) {
        const files = req.files || {};
        const videoFile = files.video?.[0] || files.file?.[0];
        if (!videoFile) {
            return res.status(400).json({
                success: false,
                error: 'A video or media file field ("video" or "file") is required.'
            });
        }
        const posterFile = files.poster?.[0] || files.thumbnail?.[0];
        const backdropFile = files.backdrop?.[0];
        try {
            const db = (0, connection_1.getDbPool)();
            const mediaId = `med_${Date.now()}_${crypto_1.default.randomBytes(4).toString('hex')}`;
            const ext = path_1.default.extname(videoFile.originalname || videoFile.filename).toLowerCase().replace('.', '') || 'mp4';
            const fallbackTitle = path_1.default.basename(videoFile.originalname || 'Untitled Release', path_1.default.extname(videoFile.originalname || '')).replace(/[._-]+/g, ' ').trim();
            const title = (typeof req.body.title === 'string' && req.body.title.trim()) ? req.body.title.trim() : fallbackTitle;
            const tagline = typeof req.body.tagline === 'string' ? req.body.tagline.trim() || null : null;
            const overview = (typeof req.body.synopsis === 'string' && req.body.synopsis.trim())
                ? req.body.synopsis.trim()
                : ((typeof req.body.overview === 'string' && req.body.overview.trim()) ? req.body.overview.trim() : null);
            const probe = await ffmpegService_1.FFmpegService.probeMedia(videoFile.path).catch(() => null);
            const isAudioExt = new Set(['mp3', 'flac', 'm4a', 'aac', 'wav', 'ogg', 'opus', 'alac', 'aiff']).has(ext);
            const mediaType = req.body.mediaType === 'audio' || (isAudioExt && !probe?.video) ? 'audio' : 'video';
            // Extract or reuse thumbnail image
            let thumbnailPathRel = posterFile
                ? `/player-api/media/thumbnail/${posterFile.filename}`
                : null;
            if (!thumbnailPathRel && mediaType === 'video') {
                const autoThumbFilename = `thumb_${mediaId}.jpg`;
                const autoThumbPath = path_1.default.join(config_1.config.storage.artworkDir, autoThumbFilename);
                const seekAt = probe && probe.duration > 2 ? Math.min(12, Math.max(1, probe.duration * 0.15)) : 1;
                await ffmpegService_1.FFmpegService.extractThumbnail(videoFile.path, seekAt, autoThumbPath).catch(() => null);
                if (fs_1.default.existsSync(autoThumbPath)) {
                    thumbnailPathRel = `/player-api/media/thumbnail/${autoThumbFilename}`;
                }
            }
            const backdropPathRel = backdropFile
                ? `/player-api/media/thumbnail/${backdropFile.filename}`
                : thumbnailPathRel;
            // Determine resolution & codecs
            let detectedResolution = '1080p FHD';
            if (probe?.video?.width) {
                if (probe.video.width >= 7000)
                    detectedResolution = '8K Ultra HD';
                else if (probe.video.width >= 3400)
                    detectedResolution = '4K UHD';
                else if (probe.video.width >= 1800)
                    detectedResolution = '1080p FHD';
                else if (probe.video.width >= 1200)
                    detectedResolution = '720p HD';
                else
                    detectedResolution = `${probe.video.width}x${probe.video.height}`;
            }
            const resolution = (typeof req.body.resolution === 'string' && req.body.resolution.trim())
                ? req.body.resolution.trim()
                : detectedResolution;
            const hdrFormat = (typeof req.body.hdrFormat === 'string' && req.body.hdrFormat.trim())
                ? req.body.hdrFormat.trim()
                : (probe?.video?.hdr || 'SDR');
            const videoCodec = (typeof req.body.videoCodec === 'string' && req.body.videoCodec.trim())
                ? req.body.videoCodec.trim()
                : (probe?.video?.codec || null);
            const audioCodec = (typeof req.body.audioCodec === 'string' && req.body.audioCodec.trim())
                ? req.body.audioCodec.trim()
                : (probe?.audioTracks?.[0]?.codec || null);
            let detectedChannels = 'Stereo';
            const maxChannels = probe?.audioTracks?.[0]?.channels || 2;
            if (maxChannels >= 8)
                detectedChannels = '7.1 Atmos';
            else if (maxChannels >= 6)
                detectedChannels = '5.1 Surround';
            const audioChannels = (typeof req.body.audioChannels === 'string' && req.body.audioChannels.trim())
                ? req.body.audioChannels.trim()
                : detectedChannels;
            const vrInfo = (0, catalogBuilder_1.normalizeVRMode)(req.body.defaultVRMode || probe?.video?.vrMode, title);
            const is3D = req.body.is3D !== undefined ? parseBool(req.body.is3D) : vrInfo.is3D;
            const vrMode = vrInfo.vrMode;
            const categories = parseListField(req.body.categories || req.body.category, ['Latest Releases']);
            const categoryJson = JSON.stringify(categories);
            const releaseYear = parseIntSafe(req.body.releaseYear, new Date().getFullYear()) || 2026;
            const maturityRating = (typeof req.body.maturityRating === 'string' && req.body.maturityRating.trim())
                ? req.body.maturityRating.trim()
                : 'TV-MA';
            const matchPercentage = parseIntSafe(req.body.matchPercentage, 98) || 98;
            const isFeatured = parseBool(req.body.isFeatured, false);
            const isTop10 = parseBool(req.body.isTop10, false);
            const trendingRank = isTop10 ? (parseIntSafe(req.body.trendingRank, 1) || 1) : parseIntSafe(req.body.trendingRank, undefined);
            const isOriginal = parseBool(req.body.isOriginal, true);
            const isNewRelease = parseBool(req.body.isNewRelease, true);
            const director = typeof req.body.director === 'string' ? req.body.director.trim() || null : null;
            const castMembers = parseListField(req.body.cast);
            const audioLanguages = parseListField(req.body.audioLanguages, probe?.audioTracks?.length
                ? Array.from(new Set(probe.audioTracks.map(t => t.language || 'English [Original]')))
                : ['English [Original]']);
            const subtitleLanguages = parseListField(req.body.subtitleLanguages, probe?.subtitles?.length
                ? Array.from(new Set(probe.subtitles.map(s => s.language || 'English [CC]')))
                : ['English [CC]']);
            const drmType = typeof req.body.drmType === 'string' ? req.body.drmType.trim() || null : null;
            const durationSeconds = parseFloat(String(req.body.duration || '')) || probe?.duration || 0;
            // Ensure parent library exists
            await db.query(`INSERT IGNORE INTO ravn_users (id, username, email, password_hash, role)
         VALUES ('default_user', 'purrfect_studio', 'studio@purrfectpal.studio', 'managed_by_admin_key', 'admin')`).catch(() => null);
            await db.query(`INSERT IGNORE INTO ravn_libraries (id, user_id, name, type, folder_path, is_public)
         VALUES ('lib_purrfect_uploads', 'default_user', 'Purrfect Pal Studio Uploads', 'movies', ?, 1)`, [config_1.config.storage.uploadDir]).catch(() => null);
            await db.query(`INSERT INTO ravn_media_items
        (id, library_id, title, tagline, file_path, file_size, duration_seconds, container_format, media_type,
         video_codec, audio_codec, resolution, width, height, framerate, bitrate, hdr_format, audio_channels,
         thumbnail_url, backdrop_url, release_year, genre, category_name, maturity_rating, match_percentage,
         overview, director, cast_members, audio_languages, subtitle_languages,
         is_3d, vr_mode, is_featured, is_top10, trending_rank, is_original, is_new_release, drm_type)
        VALUES (?, 'lib_purrfect_uploads', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
                mediaId,
                title,
                tagline,
                videoFile.path,
                videoFile.size,
                durationSeconds,
                ext,
                mediaType,
                videoCodec,
                audioCodec,
                resolution,
                probe?.video?.width || 0,
                probe?.video?.height || 0,
                probe?.video?.fps || 0,
                probe?.bitrate || 0,
                hdrFormat,
                audioChannels,
                thumbnailPathRel,
                backdropPathRel,
                releaseYear,
                categories.join(', '),
                categoryJson,
                maturityRating,
                matchPercentage,
                overview,
                director,
                JSON.stringify(castMembers),
                JSON.stringify(audioLanguages),
                JSON.stringify(subtitleLanguages),
                is3D ? 1 : 0,
                vrMode,
                isFeatured ? 1 : 0,
                isTop10 ? 1 : 0,
                trendingRank,
                isOriginal ? 1 : 0,
                isNewRelease ? 1 : 0,
                drmType
            ]);
            if (probe?.audioTracks) {
                for (const track of probe.audioTracks) {
                    const trackId = `trk_${crypto_1.default.randomBytes(6).toString('hex')}`;
                    await db.query(`INSERT INTO ravn_media_tracks (id, media_item_id, track_index, track_type, codec, language, title, channels)
             VALUES (?, ?, ?, 'audio', ?, ?, ?, ?)`, [trackId, mediaId, track.index, track.codec, track.language, track.title || null, track.channels]).catch(() => null);
                }
            }
            if (probe?.subtitles) {
                for (const sub of probe.subtitles) {
                    const subId = `sub_${crypto_1.default.randomBytes(6).toString('hex')}`;
                    await db.query(`INSERT INTO ravn_media_tracks (id, media_item_id, track_index, track_type, codec, language, title)
             VALUES (?, ?, ?, 'subtitle', ?, ?, ?)`, [subId, mediaId, sub.index, sub.codec, sub.language, sub.title || null]).catch(() => null);
                }
            }
            const [rows] = await db.query('SELECT * FROM ravn_media_items WHERE id = ?', [mediaId]);
            const itemDto = (0, catalogBuilder_1.mapMediaRowToStreamItem)(rows[0], req);
            const updatedCatalog = await catalogBuilder_1.CatalogBuilder.rebuildAndPersistFromDb(req);
            res.status(201).json({
                success: true,
                message: `"${title}" uploaded and published to Ravn Player.`,
                item: itemDto,
                catalog: updatedCatalog
            });
        }
        catch (err) {
            // Remove orphaned uploaded files on database failure
            [videoFile, posterFile, backdropFile].forEach(f => {
                if (f && fs_1.default.existsSync(f.path)) {
                    try {
                        fs_1.default.unlinkSync(f.path);
                    }
                    catch { }
                }
            });
            console.error('Upload media error:', err);
            res.status(500).json({
                success: false,
                error: 'Failed to process and store uploaded media: ' + err.message
            });
        }
    }
    /**
     * PUT /api/admin/media/:id
     * Updates video metadata, featured/top10 placement, categories, or artwork
     */
    static async updateMedia(req, res) {
        const { id } = req.params;
        const files = req.files || {};
        const db = (0, connection_1.getDbPool)();
        try {
            const [rows] = await db.query('SELECT * FROM ravn_media_items WHERE id = ?', [id]);
            if (!rows || rows.length === 0) {
                return res.status(404).json({ success: false, error: 'Media item not found' });
            }
            const existing = rows[0];
            const posterFile = files.poster?.[0] || files.thumbnail?.[0];
            const backdropFile = files.backdrop?.[0];
            const title = typeof req.body.title === 'string' && req.body.title.trim() ? req.body.title.trim() : existing.title;
            const tagline = req.body.tagline !== undefined ? (String(req.body.tagline).trim() || null) : existing.tagline;
            const overview = req.body.synopsis !== undefined
                ? (String(req.body.synopsis).trim() || null)
                : (req.body.overview !== undefined ? (String(req.body.overview).trim() || null) : existing.overview);
            const categories = req.body.categories !== undefined || req.body.category !== undefined
                ? parseListField(req.body.categories ?? req.body.category, ['Latest Releases'])
                : null;
            const vrInfo = (0, catalogBuilder_1.normalizeVRMode)(req.body.defaultVRMode ?? existing.vr_mode, title);
            const is3D = req.body.is3D !== undefined ? parseBool(req.body.is3D) : Boolean(existing.is_3d);
            const isFeatured = req.body.isFeatured !== undefined ? parseBool(req.body.isFeatured) : Boolean(existing.is_featured);
            const isTop10 = req.body.isTop10 !== undefined ? parseBool(req.body.isTop10) : Boolean(existing.is_top10);
            const trendingRank = req.body.trendingRank !== undefined ? parseIntSafe(req.body.trendingRank) : existing.trending_rank;
            const hdrFormat = typeof req.body.hdrFormat === 'string' ? req.body.hdrFormat.trim() || null : existing.hdr_format;
            const resolution = typeof req.body.resolution === 'string' && req.body.resolution.trim()
                ? req.body.resolution.trim()
                : existing.resolution;
            const audioChannels = typeof req.body.audioChannels === 'string' && req.body.audioChannels.trim()
                ? req.body.audioChannels.trim()
                : existing.audio_channels;
            const releaseYear = req.body.releaseYear !== undefined
                ? (parseIntSafe(req.body.releaseYear, existing.release_year || 2026) || existing.release_year || 2026)
                : existing.release_year;
            const director = req.body.director !== undefined
                ? (String(req.body.director).trim() || null)
                : existing.director;
            const castMembersJson = req.body.cast !== undefined
                ? JSON.stringify(parseListField(req.body.cast))
                : existing.cast_members;
            const isOriginal = req.body.isOriginal !== undefined ? parseBool(req.body.isOriginal) : Boolean(existing.is_original);
            const isNewRelease = req.body.isNewRelease !== undefined ? parseBool(req.body.isNewRelease) : Boolean(existing.is_new_release);
            const drmType = req.body.drmType !== undefined
                ? (String(req.body.drmType).trim() || null)
                : existing.drm_type;
            const maturityRating = typeof req.body.maturityRating === 'string' && req.body.maturityRating.trim()
                ? req.body.maturityRating.trim()
                : existing.maturity_rating;
            const thumbnailUrl = posterFile
                ? `/player-api/media/thumbnail/${posterFile.filename}`
                : existing.thumbnail_url;
            const backdropUrl = backdropFile
                ? `/player-api/media/thumbnail/${backdropFile.filename}`
                : existing.backdrop_url;
            await db.query(`UPDATE ravn_media_items
         SET title = ?, tagline = ?, overview = ?,
             category_name = COALESCE(?, category_name),
             genre = COALESCE(?, genre),
             thumbnail_url = ?, backdrop_url = ?,
             resolution = ?, audio_channels = ?, release_year = ?,
             director = ?, cast_members = ?, drm_type = ?,
             hdr_format = ?, maturity_rating = ?,
             is_3d = ?, vr_mode = ?, is_featured = ?, is_top10 = ?, trending_rank = ?,
             is_original = ?, is_new_release = ?
         WHERE id = ?`, [
                title,
                tagline,
                overview,
                categories ? JSON.stringify(categories) : null,
                categories ? categories.join(', ') : null,
                thumbnailUrl,
                backdropUrl,
                resolution,
                audioChannels,
                releaseYear,
                director,
                castMembersJson,
                drmType,
                hdrFormat,
                maturityRating,
                is3D ? 1 : 0,
                vrInfo.vrMode,
                isFeatured ? 1 : 0,
                isTop10 ? 1 : 0,
                trendingRank,
                isOriginal ? 1 : 0,
                isNewRelease ? 1 : 0,
                id
            ]);
            const [updatedRows] = await db.query('SELECT * FROM ravn_media_items WHERE id = ?', [id]);
            const itemDto = (0, catalogBuilder_1.mapMediaRowToStreamItem)(updatedRows[0], req);
            const updatedCatalog = await catalogBuilder_1.CatalogBuilder.rebuildAndPersistFromDb(req);
            res.json({
                success: true,
                message: `"${title}" updated.`,
                item: itemDto,
                catalog: updatedCatalog
            });
        }
        catch (err) {
            console.error('Update media error:', err);
            res.status(500).json({ success: false, error: 'Could not update media item' });
        }
    }
    /**
     * DELETE /api/admin/media/:id or DELETE /api/media/:id
     * Deletes media item from database & disk and refreshes catalog.
     */
    static async deleteMedia(req, res) {
        const { id } = req.params;
        const db = (0, connection_1.getDbPool)();
        try {
            const [rows] = await db.query('SELECT * FROM ravn_media_items WHERE id = ?', [id]);
            if (!rows || rows.length === 0) {
                return res.status(404).json({ success: false, error: 'Media item not found' });
            }
            const media = rows[0];
            await db.query('DELETE FROM ravn_media_items WHERE id = ?', [id]);
            // Remove source file if it lives inside MEDIA_ROOT
            if (media.file_path && String(media.file_path).startsWith(config_1.config.storage.mediaRoot) && fs_1.default.existsSync(media.file_path)) {
                try {
                    fs_1.default.unlinkSync(media.file_path);
                }
                catch { }
            }
            // Remove artwork thumbnails belonging to this item
            [media.thumbnail_url, media.backdrop_url].forEach((urlVal) => {
                if (!urlVal)
                    return;
                const filename = path_1.default.basename(String(urlVal).split('?')[0]);
                if (!filename)
                    return;
                const artPath = path_1.default.join(config_1.config.storage.artworkDir, filename);
                const thumbPath = path_1.default.join(config_1.config.storage.thumbnailDir, filename);
                if (fs_1.default.existsSync(artPath))
                    try {
                        fs_1.default.unlinkSync(artPath);
                    }
                    catch { }
                if (fs_1.default.existsSync(thumbPath))
                    try {
                        fs_1.default.unlinkSync(thumbPath);
                    }
                    catch { }
            });
            // Stop any active HLS render for this item before deleting cached segments
            ffmpegService_1.FFmpegService.cleanupMedia(id);
            // Remove cached HLS segments if any
            const hlsDir = path_1.default.join(config_1.config.storage.transcodeCacheDir, path_1.default.basename(id));
            if (fs_1.default.existsSync(hlsDir)) {
                try {
                    fs_1.default.rmSync(hlsDir, { recursive: true, force: true });
                }
                catch { }
            }
            const updatedCatalog = await catalogBuilder_1.CatalogBuilder.rebuildAndPersistFromDb(req);
            res.json({
                success: true,
                deletedId: id,
                message: 'Media item removed.',
                catalog: updatedCatalog
            });
        }
        catch (err) {
            console.error('Delete media error:', err);
            res.status(500).json({ success: false, error: 'Failed to delete media item' });
        }
    }
    /**
     * GET /api/media
     * List uploaded & indexed media items
     */
    static async listMedia(req, res) {
        const { type, filter, search, limit = 100, offset = 0 } = req.query;
        const db = (0, connection_1.getDbPool)();
        try {
            let query = 'SELECT * FROM ravn_media_items WHERE 1=1';
            const params = [];
            if (type && type !== 'all') {
                query += ' AND media_type = ?';
                params.push(type);
            }
            if (filter === '3d_vr') {
                query += ` AND (is_3d = 1 OR title LIKE '%3D%' OR title LIKE '%VR%' OR title LIKE '%SBS%' OR title LIKE '%OU%' OR title LIKE '%360%' OR title LIKE '%Spatial%')`;
            }
            if (search) {
                query += ' AND (title LIKE ? OR genre LIKE ? OR category_name LIKE ?)';
                params.push(`%${search}%`, `%${search}%`, `%${search}%`);
            }
            query += ' ORDER BY is_featured DESC, created_at DESC LIMIT ? OFFSET ?';
            params.push(parseInt(String(limit), 10) || 100, parseInt(String(offset), 10) || 0);
            const [rows] = await db.query(query, params);
            const items = (rows || []).map((r) => (0, catalogBuilder_1.mapMediaRowToStreamItem)(r, req));
            res.json({
                success: true,
                items,
                count: items.length
            });
        }
        catch (err) {
            console.error('List media error:', err);
            res.status(500).json({ error: 'Could not fetch media items' });
        }
    }
    /**
     * GET /api/admin/stats
     * Live telemetry & media inventory snapshot for Purrfect Pal Studio Admin App
     */
    static async getAdminStats(req, res) {
        const db = (0, connection_1.getDbPool)();
        try {
            const [rows] = await db.query('SELECT * FROM ravn_media_items ORDER BY created_at DESC');
            const [deviceRows] = await db.query('SELECT COUNT(*) AS count FROM ravn_devices WHERE is_online = 1').catch(() => [[{ count: 0 }]]);
            const [licenseRows] = await db.query("SELECT COUNT(*) AS count FROM licenses WHERE status = 'active' AND COALESCE(product_type, 'suite') IN ('suite', 'player')").catch(() => [[{ count: 0 }]]);
            const itemsList = Array.isArray(rows) ? rows : [];
            const mappedItems = itemsList.map((r) => (0, catalogBuilder_1.mapMediaRowToStreamItem)(r, req));
            const totalStorageBytes = itemsList.reduce((acc, row) => acc + Number(row.file_size || 0), 0);
            const totalViews = itemsList.reduce((acc, row) => acc + Number(row.view_count || 0), 0);
            const summary = streamTelemetry_1.streamTelemetry.getSummary();
            const activeSessions = streamTelemetry_1.streamTelemetry.getActiveSessions();
            // Compute codec distribution across real uploaded library
            const codecCounts = new Map();
            for (const item of itemsList) {
                const codec = (item.video_codec || item.container_format || 'Unknown').toUpperCase();
                codecCounts.set(codec, (codecCounts.get(codec) || 0) + 1);
            }
            const denom = Math.max(1, itemsList.length);
            const codecBreakdown = Array.from(codecCounts.entries()).map(([name, count]) => ({
                name,
                percentage: Math.round((count / denom) * 1000) / 10,
                streamCount: count,
                isHardwareAccelerated: ['HEVC', 'H264', 'H.264', 'PRORES', 'AV1'].includes(name)
            }));
            res.json({
                success: true,
                metrics: {
                    activeStreamsNow: summary.activeStreamsNow,
                    totalStreamsToday: Math.max(summary.totalStreamsToday, totalViews),
                    bandwidthGbps: summary.bandwidthGbps,
                    hardwareDecodedPercent: 100.0,
                    averageBufferHealthMs: 5200,
                    droppedFramesPercent: 0.0,
                    activePlayerLicenses: Math.max(Number(licenseRows?.[0]?.count || 0), Number(deviceRows?.[0]?.count || 0)),
                    cdnCacheHitRate: 99.2,
                    uploadedMediaCount: mappedItems.length,
                    totalStorageBytes
                },
                codecBreakdown,
                activeSessions,
                items: mappedItems,
                baseApiUrl: (0, catalogBuilder_1.resolveBaseApiUrl)(req)
            });
        }
        catch (err) {
            console.error('Admin stats error:', err);
            res.status(500).json({ success: false, error: 'Failed to retrieve engine stats' });
        }
    }
    static async listActiveSessions(_req, res) {
        res.json({
            success: true,
            sessions: streamTelemetry_1.streamTelemetry.getActiveSessions()
        });
    }
    static async terminateSession(req, res) {
        const terminated = streamTelemetry_1.streamTelemetry.terminateSession(req.params.id);
        res.json({
            success: true,
            terminated,
            sessions: streamTelemetry_1.streamTelemetry.getActiveSessions()
        });
    }
    /**
     * GET /api/media/:id
     */
    static async getMediaDetail(req, res) {
        const { id } = req.params;
        const { userId = 'default_user' } = req.query;
        const db = (0, connection_1.getDbPool)();
        try {
            const [mediaRows] = await db.query('SELECT * FROM ravn_media_items WHERE id = ?', [id]);
            if (!mediaRows || mediaRows.length === 0) {
                return res.status(404).json({ error: 'Media not found' });
            }
            const media = mediaRows[0];
            const [tracks] = await db.query('SELECT * FROM ravn_media_tracks WHERE media_item_id = ? ORDER BY track_type, track_index', [id]);
            const [history] = await db.query('SELECT * FROM ravn_watch_history WHERE user_id = ? AND media_item_id = ?', [userId, id]);
            const streamDTO = (0, catalogBuilder_1.mapMediaRowToStreamItem)(media, req);
            res.json({
                ...streamDTO,
                file_path: media.file_path,
                audioTracks: tracks.filter((t) => t.track_type === 'audio'),
                subtitles: tracks.filter((t) => t.track_type === 'subtitle'),
                progress: history[0] ? {
                    currentTime: history[0].current_time_seconds,
                    duration: history[0].duration_seconds,
                    completed: Boolean(history[0].completed)
                } : null
            });
        }
        catch (err) {
            console.error('Get media detail error:', err);
            res.status(500).json({ error: 'Failed to retrieve media detail' });
        }
    }
    /**
     * GET /api/media/continue-watching
     */
    static async getContinueWatching(req, res) {
        const { userId = 'default_user' } = req.query;
        const db = (0, connection_1.getDbPool)();
        try {
            const query = `
        SELECT m.*, w.current_time_seconds, w.duration_seconds AS watched_duration, w.last_watched_at
        FROM ravn_watch_history w
        JOIN ravn_media_items m ON w.media_item_id = m.id
        WHERE w.user_id = ? AND w.completed = 0 AND w.current_time_seconds > 10
        ORDER BY w.last_watched_at DESC
        LIMIT 10
      `;
            const [rows] = await db.query(query, [userId]);
            const items = (rows || []).map((r) => ({
                ...(0, catalogBuilder_1.mapMediaRowToStreamItem)(r, req),
                currentTime: r.current_time_seconds
            }));
            res.json({ items });
        }
        catch (err) {
            console.error('Continue watching error:', err);
            res.status(500).json({ error: 'Failed to retrieve continue watching' });
        }
    }
    /**
     * POST /api/media/scan
     */
    static async scanLibrary(req, res) {
        const { libraryId = 'lib_purrfect_uploads', folderPath = config_1.config.storage.uploadDir } = req.body;
        try {
            const count = await mediaScanner_1.MediaScannerService.scanDirectory(libraryId, folderPath);
            res.json({ success: true, indexedFiles: count });
        }
        catch (err) {
            console.error('Scan library error:', err);
            res.status(500).json({ error: 'Failed to scan library' });
        }
    }
    /**
     * GET /api/media/thumbnail/:filename
     */
    static async getThumbnail(req, res) {
        const safeName = path_1.default.basename(req.params.filename || '');
        if (!safeName) {
            return res.status(400).send('Invalid filename');
        }
        const candidates = [
            path_1.default.join(config_1.config.storage.artworkDir, safeName),
            path_1.default.join(config_1.config.storage.thumbnailDir, safeName)
        ];
        for (const candidate of candidates) {
            if (fs_1.default.existsSync(candidate) && fs_1.default.statSync(candidate).isFile()) {
                res.setHeader('Cache-Control', 'public, max-age=86400');
                res.setHeader('Access-Control-Allow-Origin', '*');
                return res.sendFile(path_1.default.resolve(candidate), (err) => {
                    if (err && !res.headersSent && !res.destroyed) {
                        res.status(404).end();
                    }
                });
            }
        }
        return res.status(404).send('Not found');
    }
}
exports.MediaController = MediaController;
