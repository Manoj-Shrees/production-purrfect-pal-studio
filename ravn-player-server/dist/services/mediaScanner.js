"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MediaScannerService = void 0;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const connection_1 = require("../db/connection");
const ffmpegService_1 = require("./ffmpegService");
const catalogBuilder_1 = require("./catalogBuilder");
const config_1 = require("../config");
const VIDEO_EXTENSIONS = new Set(['.mp4', '.mkv', '.mov', '.avi', '.webm', '.m4v', '.ts', '.flv', '.wmv', '.iso']);
const AUDIO_EXTENSIONS = new Set(['.mp3', '.flac', '.m4a', '.aac', '.wav', '.ogg', '.opus', '.alac', '.aiff']);
class MediaScannerService {
    /**
     * Recursively scan a folder for video and audio content and index into ravn_media_items
     */
    static async scanDirectory(libraryId, folderPath) {
        const db = (0, connection_1.getDbPool)();
        let indexedCount = 0;
        async function walk(currentDir) {
            if (!fs_1.default.existsSync(currentDir))
                return;
            const entries = fs_1.default.readdirSync(currentDir, { withFileTypes: true });
            for (const entry of entries) {
                const fullPath = path_1.default.join(currentDir, entry.name);
                if (entry.isDirectory()) {
                    if (entry.name === 'artwork' || entry.name.startsWith('.'))
                        continue;
                    await walk(fullPath);
                }
                else if (entry.isFile()) {
                    const ext = path_1.default.extname(entry.name).toLowerCase();
                    const isVideo = VIDEO_EXTENSIONS.has(ext);
                    const isAudio = AUDIO_EXTENSIONS.has(ext);
                    if (isVideo || isAudio) {
                        try {
                            const [existing] = await db.query('SELECT id FROM ravn_media_items WHERE file_path = ? LIMIT 1', [fullPath]);
                            if (existing && existing.length > 0)
                                continue;
                            const stats = fs_1.default.statSync(fullPath);
                            const probe = await ffmpegService_1.FFmpegService.probeMedia(fullPath).catch(() => null);
                            const id = `med_${Math.random().toString(36).substring(2, 9)}_${Date.now()}`;
                            const cleanTitle = path_1.default.basename(entry.name, ext).replace(/[._-]/g, ' ').trim();
                            const vrInfo = (0, catalogBuilder_1.normalizeVRMode)(probe?.video?.vrMode, cleanTitle);
                            let thumbUrl = null;
                            if (isVideo && probe && probe.duration > 1) {
                                const thumbFile = `${id}.jpg`;
                                const thumbPath = path_1.default.join(config_1.config.storage.artworkDir, thumbFile);
                                await ffmpegService_1.FFmpegService.extractThumbnail(fullPath, Math.min(15, Math.max(1, probe.duration / 4)), thumbPath).catch(() => null);
                                if (fs_1.default.existsSync(thumbPath)) {
                                    thumbUrl = `/player-api/media/thumbnail/${thumbFile}`;
                                }
                            }
                            let resolution = '1080p FHD';
                            if (probe?.video?.width) {
                                if (probe.video.width >= 7000)
                                    resolution = '8K Ultra HD';
                                else if (probe.video.width >= 3800)
                                    resolution = '4K UHD';
                                else if (probe.video.width >= 1900)
                                    resolution = '1080p FHD';
                                else if (probe.video.width >= 1200)
                                    resolution = '720p HD';
                                else
                                    resolution = 'SD';
                            }
                            await db.query(`INSERT INTO ravn_media_items
                (id, library_id, title, file_path, file_size, duration_seconds, container_format, media_type,
                 video_codec, audio_codec, resolution, width, height, framerate, bitrate, hdr_format, thumbnail_url, backdrop_url, is_3d, vr_mode)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
                                id,
                                libraryId,
                                cleanTitle,
                                fullPath,
                                stats.size,
                                probe?.duration || 0,
                                ext.replace('.', ''),
                                isVideo ? 'video' : 'audio',
                                probe?.video?.codec || null,
                                probe?.audioTracks[0]?.codec || null,
                                resolution,
                                probe?.video?.width || 0,
                                probe?.video?.height || 0,
                                probe?.video?.fps || 0,
                                probe?.bitrate || 0,
                                probe?.video?.hdr || null,
                                thumbUrl,
                                thumbUrl,
                                vrInfo.is3D ? 1 : 0,
                                vrInfo.vrMode
                            ]);
                            if (probe?.audioTracks) {
                                for (const track of probe.audioTracks) {
                                    const trackId = `trk_${Math.random().toString(36).substring(2, 9)}`;
                                    await db.query(`INSERT INTO ravn_media_tracks (id, media_item_id, track_index, track_type, codec, language, title, channels)
                     VALUES (?, ?, ?, 'audio', ?, ?, ?, ?)`, [trackId, id, track.index, track.codec, track.language, track.title || null, track.channels]).catch(() => null);
                                }
                            }
                            if (probe?.subtitles) {
                                for (const sub of probe.subtitles) {
                                    const subId = `sub_${Math.random().toString(36).substring(2, 9)}`;
                                    await db.query(`INSERT INTO ravn_media_tracks (id, media_item_id, track_index, track_type, codec, language, title)
                     VALUES (?, ?, ?, 'subtitle', ?, ?, ?)`, [subId, id, sub.index, sub.codec, sub.language, sub.title || null]).catch(() => null);
                                }
                            }
                            indexedCount++;
                        }
                        catch (err) {
                            console.warn(`Could not index file ${fullPath}:`, err.message);
                        }
                    }
                }
            }
        }
        await walk(folderPath);
        if (indexedCount > 0) {
            await catalogBuilder_1.CatalogBuilder.rebuildAndPersistFromDb().catch(() => null);
        }
        return indexedCount;
    }
}
exports.MediaScannerService = MediaScannerService;
