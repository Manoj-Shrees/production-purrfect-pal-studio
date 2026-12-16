"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ChunkedUploadController = void 0;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const crypto_1 = __importDefault(require("crypto"));
const config_1 = require("../config");
const connection_1 = require("../db/connection");
const ffmpegService_1 = require("../services/ffmpegService");
const catalogBuilder_1 = require("../services/catalogBuilder");
function safeUploadId(raw) {
    const cleaned = path_1.default.basename(String(raw || '').trim());
    if (!cleaned || !/^[a-zA-Z0-9_-]{6,80}$/.test(cleaned))
        return null;
    return cleaned;
}
function sessionDir(uploadId) {
    return path_1.default.join(config_1.config.storage.chunksDir, uploadId);
}
function manifestPath(uploadId) {
    return path_1.default.join(sessionDir(uploadId), 'manifest.json');
}
function chunkFilePath(uploadId, index) {
    return path_1.default.join(sessionDir(uploadId), `chunk_${String(index).padStart(6, '0')}.part`);
}
function readManifest(uploadId) {
    const mp = manifestPath(uploadId);
    if (!fs_1.default.existsSync(mp))
        return null;
    try {
        return JSON.parse(fs_1.default.readFileSync(mp, 'utf8'));
    }
    catch {
        return null;
    }
}
function writeManifest(manifest) {
    const dir = sessionDir(manifest.uploadId);
    if (!fs_1.default.existsSync(dir)) {
        fs_1.default.mkdirSync(dir, { recursive: true });
    }
    fs_1.default.writeFileSync(manifestPath(manifest.uploadId), JSON.stringify(manifest, null, 2), 'utf8');
}
/**
 * Resumable Chunked 4K Upload Engine
 * Enables reliable multi-gigabyte uploads over unreliable networks with resume-after-disconnect.
 */
class ChunkedUploadController {
    /**
     * POST /admin/media/upload/init
     * Body: { filename, totalSize, chunkSize?, totalChunks?, metadata? }
     */
    static async initUpload(req, res) {
        try {
            const filename = String(req.body?.filename || '').trim();
            const totalSize = Number(req.body?.totalSize || 0);
            const chunkSize = Math.max(1024, Number(req.body?.chunkSize || 5 * 1024 * 1024));
            const computedChunks = totalSize > 0 ? Math.ceil(totalSize / chunkSize) : Number(req.body?.totalChunks || 0);
            const totalChunks = Number(req.body?.totalChunks || computedChunks);
            if (!filename) {
                return res.status(400).json({ success: false, error: 'filename is required' });
            }
            if (!Number.isInteger(totalChunks) || totalChunks < 1 || totalChunks > 20000) {
                return res.status(400).json({ success: false, error: 'totalChunks must be an integer between 1 and 20000' });
            }
            if (totalSize > config_1.config.storage.maxUploadBytes) {
                return res.status(413).json({ success: false, error: 'Upload exceeds maxUploadBytes limit' });
            }
            const uploadId = `upl_${Date.now()}_${crypto_1.default.randomBytes(6).toString('hex')}`;
            const manifest = {
                uploadId,
                filename: path_1.default.basename(filename),
                totalSize,
                chunkSize,
                totalChunks,
                receivedChunks: [],
                metadata: (req.body?.metadata && typeof req.body.metadata === 'object') ? req.body.metadata : {},
                createdAt: new Date().toISOString()
            };
            writeManifest(manifest);
            res.status(201).json({
                success: true,
                uploadId,
                filename: manifest.filename,
                chunkSize,
                totalChunks,
                receivedChunks: []
            });
        }
        catch (err) {
            console.error('Chunked upload init error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    }
    /**
     * PUT /admin/media/upload/:uploadId/chunk/:index
     * Accepts raw binary `application/octet-stream` chunk bytes (or JSON base64 `{ data }`).
     */
    static async uploadChunk(req, res) {
        const uploadId = safeUploadId(req.params.uploadId);
        const chunkIndex = parseInt(req.params.index, 10);
        if (!uploadId) {
            return res.status(400).json({ success: false, error: 'Invalid uploadId' });
        }
        const manifest = readManifest(uploadId);
        if (!manifest) {
            return res.status(404).json({ success: false, error: 'Upload session not found' });
        }
        if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= manifest.totalChunks) {
            return res.status(400).json({
                success: false,
                error: `Chunk index must be between 0 and ${manifest.totalChunks - 1}`
            });
        }
        try {
            let chunkBuffer;
            if (Buffer.isBuffer(req.body)) {
                chunkBuffer = req.body;
            }
            else if (typeof req.body?.data === 'string') {
                chunkBuffer = Buffer.from(req.body.data, 'base64');
            }
            else if (typeof req.body === 'string') {
                chunkBuffer = Buffer.from(req.body, 'binary');
            }
            else {
                return res.status(400).json({
                    success: false,
                    error: 'Expected binary application/octet-stream chunk body'
                });
            }
            if (chunkBuffer.length === 0) {
                return res.status(400).json({ success: false, error: 'Chunk payload cannot be empty' });
            }
            const targetChunkPath = chunkFilePath(uploadId, chunkIndex);
            fs_1.default.writeFileSync(targetChunkPath, chunkBuffer);
            if (!manifest.receivedChunks.includes(chunkIndex)) {
                manifest.receivedChunks.push(chunkIndex);
                manifest.receivedChunks.sort((a, b) => a - b);
                writeManifest(manifest);
            }
            const progress = manifest.receivedChunks.length / manifest.totalChunks;
            res.json({
                success: true,
                uploadId,
                chunkIndex,
                bytesReceived: chunkBuffer.length,
                receivedCount: manifest.receivedChunks.length,
                totalChunks: manifest.totalChunks,
                progress
            });
        }
        catch (err) {
            console.error('Chunk write error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    }
    /**
     * GET /admin/media/upload/:uploadId/status
     */
    static async getUploadStatus(req, res) {
        const uploadId = safeUploadId(req.params.uploadId);
        if (!uploadId) {
            return res.status(400).json({ success: false, error: 'Invalid uploadId' });
        }
        const manifest = readManifest(uploadId);
        if (!manifest) {
            return res.status(404).json({ success: false, error: 'Upload session not found' });
        }
        const receivedSet = new Set(manifest.receivedChunks);
        const missingChunks = [];
        for (let i = 0; i < manifest.totalChunks; i++) {
            if (!receivedSet.has(i))
                missingChunks.push(i);
        }
        res.json({
            success: true,
            uploadId,
            filename: manifest.filename,
            totalSize: manifest.totalSize,
            chunkSize: manifest.chunkSize,
            totalChunks: manifest.totalChunks,
            receivedChunks: manifest.receivedChunks,
            missingChunks,
            progress: manifest.receivedChunks.length / manifest.totalChunks,
            isComplete: missingChunks.length === 0
        });
    }
    /**
     * POST /admin/media/upload/:uploadId/complete
     * Assembles chunks sequentially, probes with FFprobe, extracts thumbnail, stores in MySQL, rebuilds catalog.
     */
    static async completeUpload(req, res) {
        const uploadId = safeUploadId(req.params.uploadId);
        if (!uploadId) {
            return res.status(400).json({ success: false, error: 'Invalid uploadId' });
        }
        const manifest = readManifest(uploadId);
        if (!manifest) {
            return res.status(404).json({ success: false, error: 'Upload session not found' });
        }
        const receivedSet = new Set(manifest.receivedChunks);
        const missingChunks = [];
        for (let i = 0; i < manifest.totalChunks; i++) {
            if (!receivedSet.has(i) || !fs_1.default.existsSync(chunkFilePath(uploadId, i))) {
                missingChunks.push(i);
            }
        }
        if (missingChunks.length > 0) {
            return res.status(409).json({
                success: false,
                error: 'Upload incomplete; missing chunks must be uploaded first',
                missingChunks
            });
        }
        try {
            [config_1.config.storage.uploadDir, config_1.config.storage.artworkDir].forEach(dir => {
                if (!fs_1.default.existsSync(dir))
                    fs_1.default.mkdirSync(dir, { recursive: true });
            });
            const ext = path_1.default.extname(manifest.filename).toLowerCase() || '.mp4';
            const cleanExt = ext.replace('.', '') || 'mp4';
            const base = path_1.default.basename(manifest.filename, ext)
                .toLowerCase()
                .replace(/[^a-z0-9_-]+/g, '_')
                .slice(0, 48) || 'media';
            const mediaId = `med_${Date.now()}_${crypto_1.default.randomBytes(4).toString('hex')}`;
            const finalFilename = `chunked_${mediaId}_${base}${ext}`;
            const finalPath = path_1.default.join(config_1.config.storage.uploadDir, finalFilename);
            // Concatenate chunks in sequential order
            await new Promise((resolve, reject) => {
                const writeStream = fs_1.default.createWriteStream(finalPath);
                writeStream.on('error', reject);
                writeStream.on('finish', resolve);
                const appendNext = (idx) => {
                    if (idx >= manifest.totalChunks) {
                        writeStream.end();
                        return;
                    }
                    const readStream = fs_1.default.createReadStream(chunkFilePath(uploadId, idx));
                    readStream.on('error', reject);
                    readStream.on('end', () => appendNext(idx + 1));
                    readStream.pipe(writeStream, { end: false });
                };
                appendNext(0);
            });
            const assembledSize = fs_1.default.statSync(finalPath).size;
            const meta = { ...manifest.metadata, ...(req.body?.metadata || req.body || {}) };
            const fallbackTitle = path_1.default.basename(manifest.filename, ext).replace(/[._-]+/g, ' ').trim() || 'Untitled Release';
            const title = (typeof meta.title === 'string' && meta.title.trim()) ? meta.title.trim() : fallbackTitle;
            const probe = await ffmpegService_1.FFmpegService.probeMedia(finalPath).catch(() => null);
            const isAudioExt = new Set(['mp3', 'flac', 'm4a', 'aac', 'wav', 'ogg', 'opus', 'alac', 'aiff']).has(cleanExt);
            const mediaType = meta.mediaType === 'audio' || (isAudioExt && !probe?.video) ? 'audio' : 'video';
            let thumbnailPathRel = null;
            if (mediaType === 'video') {
                const autoThumbFilename = `thumb_${mediaId}.jpg`;
                const autoThumbPath = path_1.default.join(config_1.config.storage.artworkDir, autoThumbFilename);
                const seekAt = probe && probe.duration > 2 ? Math.min(10, Math.max(0.5, probe.duration * 0.15)) : 0.5;
                await ffmpegService_1.FFmpegService.extractThumbnail(finalPath, seekAt, autoThumbPath).catch(() => null);
                if (fs_1.default.existsSync(autoThumbPath)) {
                    thumbnailPathRel = `/player-api/media/thumbnail/${autoThumbFilename}`;
                }
            }
            let resolution = '1080p FHD';
            if (probe?.video?.width) {
                if (probe.video.width >= 7000)
                    resolution = '8K Ultra HD';
                else if (probe.video.width >= 3400)
                    resolution = '4K UHD';
                else if (probe.video.width >= 1800)
                    resolution = '1080p FHD';
                else if (probe.video.width >= 1200)
                    resolution = '720p HD';
                else
                    resolution = `${probe.video.width}x${probe.video.height}`;
            }
            if (typeof meta.resolution === 'string' && meta.resolution.trim()) {
                resolution = meta.resolution.trim();
            }
            const vrInfo = (0, catalogBuilder_1.normalizeVRMode)(meta.defaultVRMode || probe?.video?.vrMode, title);
            const audioChannels = (probe?.audioTracks?.[0]?.channels || 2) >= 6 ? '5.1 Surround' : 'Stereo';
            const categories = Array.isArray(meta.categories) && meta.categories.length > 0 ? meta.categories : ['Latest Releases'];
            let persistedToDb = false;
            let itemDto = null;
            try {
                const db = (0, connection_1.getDbPool)();
                await db.query(`INSERT INTO ravn_media_items
          (id, library_id, title, tagline, file_path, file_size, duration_seconds, container_format, media_type,
           video_codec, audio_codec, resolution, width, height, framerate, bitrate, hdr_format, audio_channels,
           thumbnail_url, backdrop_url, release_year, genre, category_name, overview,
           audio_languages, subtitle_languages, is_3d, vr_mode)
          VALUES (?, 'lib_purrfect_uploads', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
                    mediaId,
                    title,
                    meta.tagline || null,
                    finalPath,
                    assembledSize,
                    probe?.duration || 0,
                    cleanExt,
                    mediaType,
                    probe?.video?.codec || null,
                    probe?.audioTracks?.[0]?.codec || null,
                    resolution,
                    probe?.video?.width || 0,
                    probe?.video?.height || 0,
                    probe?.video?.fps || 0,
                    probe?.bitrate || 0,
                    probe?.video?.hdr || 'SDR',
                    audioChannels,
                    thumbnailPathRel,
                    thumbnailPathRel,
                    Number(meta.releaseYear || new Date().getFullYear()),
                    categories.join(', '),
                    JSON.stringify(categories),
                    meta.synopsis || meta.overview || null,
                    JSON.stringify(probe?.audioTracks?.length ? Array.from(new Set(probe.audioTracks.map(t => t.language || 'English [Original]'))) : ['English [Original]']),
                    JSON.stringify(probe?.subtitles?.length ? Array.from(new Set(probe.subtitles.map(s => s.language || 'English [CC]'))) : ['English [CC]']),
                    vrInfo.is3D ? 1 : 0,
                    vrInfo.vrMode
                ]);
                const [rows] = await db.query('SELECT * FROM ravn_media_items WHERE id = ?', [mediaId]);
                itemDto = rows?.[0] ? (0, catalogBuilder_1.mapMediaRowToStreamItem)(rows[0], req) : null;
                await catalogBuilder_1.CatalogBuilder.rebuildAndPersistFromDb(req);
                persistedToDb = true;
            }
            catch (dbErr) {
                console.warn('Chunked upload DB persistence skipped:', dbErr.message);
            }
            // Clean up temporary chunk directory
            fs_1.default.rmSync(sessionDir(uploadId), { recursive: true, force: true });
            res.status(201).json({
                success: true,
                mediaId,
                title,
                filePath: finalPath,
                fileSize: assembledSize,
                resolution,
                duration: probe?.duration || 0,
                thumbnailUrl: thumbnailPathRel,
                persistedToDb,
                item: itemDto
            });
        }
        catch (err) {
            console.error('Chunked upload complete error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    }
    /**
     * DELETE /admin/media/upload/:uploadId
     */
    static async abortUpload(req, res) {
        const uploadId = safeUploadId(req.params.uploadId);
        if (!uploadId) {
            return res.status(400).json({ success: false, error: 'Invalid uploadId' });
        }
        const dir = sessionDir(uploadId);
        if (!fs_1.default.existsSync(dir)) {
            return res.status(404).json({ success: false, error: 'Upload session not found' });
        }
        fs_1.default.rmSync(dir, { recursive: true, force: true });
        res.json({ success: true, uploadId, message: 'Chunked upload session aborted and cleaned up' });
    }
}
exports.ChunkedUploadController = ChunkedUploadController;
