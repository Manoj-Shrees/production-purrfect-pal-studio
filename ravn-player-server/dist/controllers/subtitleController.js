"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SubtitleController = exports.subtitleUploadMiddleware = void 0;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const crypto_1 = __importDefault(require("crypto"));
const multer_1 = __importDefault(require("multer"));
const config_1 = require("../config");
const connection_1 = require("../db/connection");
const catalogBuilder_1 = require("../services/catalogBuilder");
const ALLOWED_SUB_EXTS = new Set(['.srt', '.vtt', '.ass', '.ssa', '.sub']);
function safeId(raw) {
    const cleaned = path_1.default.basename(String(raw || '').trim());
    if (!cleaned || !/^[a-zA-Z0-9._-]{2,100}$/.test(cleaned))
        return null;
    return cleaned;
}
function mediaSubDir(mediaId) {
    const dir = path_1.default.join(config_1.config.storage.subtitlesDir, mediaId);
    if (!fs_1.default.existsSync(dir)) {
        fs_1.default.mkdirSync(dir, { recursive: true });
    }
    return dir;
}
function indexFilePath(mediaId) {
    return path_1.default.join(mediaSubDir(mediaId), 'subtitles_index.json');
}
function readDiskTracks(mediaId) {
    const idxPath = path_1.default.join(config_1.config.storage.subtitlesDir, mediaId, 'subtitles_index.json');
    if (!fs_1.default.existsSync(idxPath))
        return [];
    try {
        const parsed = JSON.parse(fs_1.default.readFileSync(idxPath, 'utf8'));
        return Array.isArray(parsed) ? parsed : [];
    }
    catch {
        return [];
    }
}
function writeDiskTracks(mediaId, tracks) {
    fs_1.default.writeFileSync(indexFilePath(mediaId), JSON.stringify(tracks, null, 2), 'utf8');
}
const subtitleStorage = multer_1.default.diskStorage({
    destination: (req, _file, cb) => {
        const mediaId = safeId(req.params.id);
        if (!mediaId)
            return cb(new Error('Invalid media id'), '');
        cb(null, mediaSubDir(mediaId));
    },
    filename: (_req, file, cb) => {
        const ext = path_1.default.extname(file.originalname || '.srt').toLowerCase() || '.srt';
        const base = path_1.default.basename(file.originalname || 'subtitle', ext)
            .toLowerCase()
            .replace(/[^a-z0-9_-]+/g, '_')
            .slice(0, 40) || 'sub';
        cb(null, `sub_${Date.now()}_${crypto_1.default.randomBytes(4).toString('hex')}_${base}${ext}`);
    }
});
exports.subtitleUploadMiddleware = (0, multer_1.default)({
    storage: subtitleStorage,
    limits: { fileSize: 20 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
        const ext = path_1.default.extname(file.originalname || '').toLowerCase();
        if (!ALLOWED_SUB_EXTS.has(ext)) {
            return cb(new Error('Unsupported subtitle format. Allowed: .srt, .vtt, .ass, .ssa, .sub'));
        }
        cb(null, true);
    }
}).single('subtitle');
/**
 * External Subtitle Upload, Listing, Delivery, and Deletion Controller
 */
class SubtitleController {
    /**
     * POST /admin/media/:id/subtitles
     * Multipart field: `subtitle` (.srt / .vtt / .ass / .ssa / .sub) OR JSON `{ filename, content, language, label }`
     */
    static async uploadSubtitle(req, res) {
        const mediaId = safeId(req.params.id);
        if (!mediaId) {
            return res.status(400).json({ success: false, error: 'Invalid media id' });
        }
        try {
            let filePath = '';
            let filename = '';
            let format = 'srt';
            if (req.file) {
                filePath = req.file.path;
                filename = req.file.filename;
                format = path_1.default.extname(req.file.originalname || req.file.filename).toLowerCase().replace('.', '') || 'srt';
            }
            else if (typeof req.body?.content === 'string' && req.body.content.trim().length > 0) {
                const rawName = String(req.body.filename || 'subtitle.vtt');
                const ext = path_1.default.extname(rawName).toLowerCase() || '.vtt';
                if (!ALLOWED_SUB_EXTS.has(ext)) {
                    return res.status(400).json({ success: false, error: 'Unsupported subtitle extension' });
                }
                format = ext.replace('.', '');
                filename = `sub_${Date.now()}_${crypto_1.default.randomBytes(4).toString('hex')}${ext}`;
                filePath = path_1.default.join(mediaSubDir(mediaId), filename);
                fs_1.default.writeFileSync(filePath, req.body.content, 'utf8');
            }
            else {
                return res.status(400).json({
                    success: false,
                    error: 'Provide a multipart "subtitle" file or JSON { content, filename }'
                });
            }
            const language = String(req.body?.language || 'en').trim();
            const label = String(req.body?.label || req.body?.title || `${language.toUpperCase()} [${format.toUpperCase()}]`).trim();
            const isDefault = req.body?.isDefault === true || req.body?.isDefault === 'true';
            const isForced = req.body?.isForced === true || req.body?.isForced === 'true';
            const trackId = `sub_${crypto_1.default.randomBytes(6).toString('hex')}`;
            const track = {
                id: trackId,
                mediaId,
                language,
                label,
                format,
                filename,
                filePath,
                isDefault,
                isForced,
                createdAt: new Date().toISOString()
            };
            const existingDisk = readDiskTracks(mediaId);
            existingDisk.push(track);
            writeDiskTracks(mediaId, existingDisk);
            // Persist to MySQL if available
            let persistedToDb = false;
            try {
                const db = (0, connection_1.getDbPool)();
                await db.query(`INSERT INTO ravn_media_tracks
           (id, media_item_id, track_index, track_type, codec, language, title, is_default, is_forced, external_file_path)
           VALUES (?, ?, ?, 'subtitle', ?, ?, ?, ?, ?, ?)`, [trackId, mediaId, existingDisk.length + 100, format, language, label, isDefault ? 1 : 0, isForced ? 1 : 0, filePath]);
                const [mediaRows] = await db.query('SELECT subtitle_languages FROM ravn_media_items WHERE id = ?', [mediaId]);
                if (mediaRows && mediaRows.length > 0) {
                    let langs = [];
                    try {
                        const raw = mediaRows[0].subtitle_languages;
                        langs = Array.isArray(raw) ? raw : (raw ? JSON.parse(raw) : []);
                    }
                    catch {
                        langs = [];
                    }
                    if (!langs.includes(label)) {
                        langs.push(label);
                        await db.query('UPDATE ravn_media_items SET subtitle_languages = ? WHERE id = ?', [JSON.stringify(langs), mediaId]);
                        await catalogBuilder_1.CatalogBuilder.rebuildAndPersistFromDb(req).catch(() => null);
                    }
                }
                persistedToDb = true;
            }
            catch (dbErr) {
                console.warn('Subtitle DB sync skipped:', dbErr.message);
            }
            const baseApi = (0, catalogBuilder_1.resolveBaseApiUrl)(req);
            res.status(201).json({
                success: true,
                persistedToDb,
                track: {
                    id: track.id,
                    mediaId: track.mediaId,
                    language: track.language,
                    label: track.label,
                    format: track.format,
                    isDefault: track.isDefault,
                    isForced: track.isForced,
                    url: `${baseApi}/media/${encodeURIComponent(mediaId)}/subtitles/${encodeURIComponent(track.id)}`
                }
            });
        }
        catch (err) {
            console.error('Upload subtitle error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    }
    /**
     * GET /media/:id/subtitles
     */
    static async listSubtitles(req, res) {
        const mediaId = safeId(req.params.id);
        if (!mediaId) {
            return res.status(400).json({ success: false, error: 'Invalid media id' });
        }
        const baseApi = (0, catalogBuilder_1.resolveBaseApiUrl)(req);
        const merged = new Map();
        // 1. Disk-indexed external subtitles
        for (const t of readDiskTracks(mediaId)) {
            if (fs_1.default.existsSync(t.filePath)) {
                merged.set(t.id, {
                    id: t.id,
                    mediaId,
                    language: t.language,
                    label: t.label,
                    format: t.format,
                    isDefault: t.isDefault,
                    isForced: t.isForced,
                    external: true,
                    url: `${baseApi}/media/${encodeURIComponent(mediaId)}/subtitles/${encodeURIComponent(t.id)}`
                });
            }
        }
        // 2. MySQL subtitle tracks
        try {
            const db = (0, connection_1.getDbPool)();
            const [rows] = await db.query(`SELECT id, language, title, codec, is_default, is_forced, external_file_path
         FROM ravn_media_tracks
         WHERE media_item_id = ? AND track_type = 'subtitle'`, [mediaId]);
            for (const r of rows || []) {
                if (!merged.has(r.id)) {
                    merged.set(r.id, {
                        id: r.id,
                        mediaId,
                        language: r.language || 'und',
                        label: r.title || r.language || 'Subtitle',
                        format: r.codec || 'srt',
                        isDefault: Boolean(r.is_default),
                        isForced: Boolean(r.is_forced),
                        external: Boolean(r.external_file_path),
                        url: r.external_file_path
                            ? `${baseApi}/media/${encodeURIComponent(mediaId)}/subtitles/${encodeURIComponent(r.id)}`
                            : undefined
                    });
                }
            }
        }
        catch {
            // Non-blocking fallback to disk tracks
        }
        res.json({
            success: true,
            mediaId,
            subtitles: Array.from(merged.values())
        });
    }
    /**
     * GET /media/:id/subtitles/:trackId
     */
    static async serveSubtitle(req, res) {
        const mediaId = safeId(req.params.id);
        const trackId = safeId(req.params.trackId);
        if (!mediaId || !trackId) {
            return res.status(400).json({ error: 'Invalid mediaId or trackId' });
        }
        let resolvedPath = null;
        const diskTrack = readDiskTracks(mediaId).find(t => t.id === trackId);
        if (diskTrack && fs_1.default.existsSync(diskTrack.filePath)) {
            resolvedPath = diskTrack.filePath;
        }
        if (!resolvedPath) {
            try {
                const db = (0, connection_1.getDbPool)();
                const [rows] = await db.query(`SELECT external_file_path FROM ravn_media_tracks
           WHERE id = ? AND media_item_id = ? AND track_type = 'subtitle'`, [trackId, mediaId]);
                if (rows?.[0]?.external_file_path && fs_1.default.existsSync(rows[0].external_file_path)) {
                    resolvedPath = rows[0].external_file_path;
                }
            }
            catch {
                // DB unavailable
            }
        }
        if (!resolvedPath) {
            return res.status(404).json({ error: 'Subtitle track not found' });
        }
        const ext = path_1.default.extname(resolvedPath).toLowerCase();
        let contentType = 'text/plain; charset=utf-8';
        if (ext === '.vtt')
            contentType = 'text/vtt; charset=utf-8';
        else if (ext === '.srt')
            contentType = 'application/x-subrip; charset=utf-8';
        res.setHeader('Content-Type', contentType);
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        return res.sendFile(path_1.default.resolve(resolvedPath));
    }
    /**
     * DELETE /admin/media/:id/subtitles/:trackId
     */
    static async deleteSubtitle(req, res) {
        const mediaId = safeId(req.params.id);
        const trackId = safeId(req.params.trackId);
        if (!mediaId || !trackId) {
            return res.status(400).json({ success: false, error: 'Invalid mediaId or trackId' });
        }
        const diskTracks = readDiskTracks(mediaId);
        const target = diskTracks.find(t => t.id === trackId);
        let removedFile = false;
        if (target) {
            if (fs_1.default.existsSync(target.filePath)) {
                try {
                    fs_1.default.unlinkSync(target.filePath);
                    removedFile = true;
                }
                catch { }
            }
            writeDiskTracks(mediaId, diskTracks.filter(t => t.id !== trackId));
        }
        try {
            const db = (0, connection_1.getDbPool)();
            const [rows] = await db.query('SELECT external_file_path FROM ravn_media_tracks WHERE id = ? AND media_item_id = ?', [trackId, mediaId]);
            if (rows?.[0]?.external_file_path && fs_1.default.existsSync(rows[0].external_file_path)) {
                try {
                    fs_1.default.unlinkSync(rows[0].external_file_path);
                    removedFile = true;
                }
                catch { }
            }
            await db.query('DELETE FROM ravn_media_tracks WHERE id = ? AND media_item_id = ?', [trackId, mediaId]);
            await catalogBuilder_1.CatalogBuilder.rebuildAndPersistFromDb(req).catch(() => null);
        }
        catch {
            // Non-blocking if DB offline
        }
        if (!target && !removedFile) {
            return res.status(404).json({ success: false, error: 'Subtitle track not found' });
        }
        res.json({ success: true, mediaId, trackId, removedFile });
    }
}
exports.SubtitleController = SubtitleController;
