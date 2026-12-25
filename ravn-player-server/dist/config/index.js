"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.config = void 0;
const dotenv_1 = __importDefault(require("dotenv"));
const path_1 = __importDefault(require("path"));
dotenv_1.default.config();
const mediaRoot = process.env.MEDIA_ROOT || '/media';
exports.config = {
    port: parseInt(process.env.PORT || '4000', 10),
    host: process.env.HOST || '0.0.0.0',
    nodeEnv: process.env.NODE_ENV || 'production',
    publicBaseUrl: (process.env.PUBLIC_BASE_URL || 'https://ravn.purrfectpal.studio').replace(/\/+$/, ''),
    playerApiPrefix: process.env.PLAYER_API_PREFIX || '/player-api',
    jwtSecret: process.env.JWT_SECRET || 'ravn_ultra_secure_jwt_secret_998877',
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '30d',
    admin: {
        apiKey: process.env.ADMIN_API_KEY || '',
        adminKey: process.env.ADMIN_KEY || '',
        proxyKey: process.env.PPS_KEY || ''
    },
    streaming: {
        requireStreamToken: process.env.REQUIRE_STREAM_TOKEN !== 'false',
        staticAccessToken: process.env.STREAM_API_TOKEN || ''
    },
    db: {
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT || '3306', 10),
        user: process.env.DB_USER || 'ravn_user',
        password: process.env.DB_PASSWORD || 'ravn_secure_pass',
        database: process.env.DB_NAME || 'ravn_db',
        connectionLimit: 20
    },
    redis: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379', 10),
        password: process.env.REDIS_PASSWORD || undefined
    },
    storage: {
        mediaRoot,
        uploadDir: process.env.UPLOAD_DIR || path_1.default.join(mediaRoot, 'uploads'),
        chunksDir: process.env.CHUNKS_DIR || path_1.default.join(process.env.UPLOAD_DIR || path_1.default.join(mediaRoot, 'uploads'), '.chunks'),
        subtitlesDir: process.env.SUBTITLES_DIR || path_1.default.join(mediaRoot, 'subtitles'),
        artworkDir: process.env.ARTWORK_DIR || path_1.default.join(mediaRoot, 'artwork'),
        transcodeCacheDir: process.env.TRANSCODE_CACHE_DIR || '/tmp/ravn_hls',
        thumbnailDir: process.env.THUMBNAIL_DIR || '/tmp/ravn_thumbs',
        maxUploadBytes: parseInt(process.env.MAX_UPLOAD_BYTES || String(10 * 1024 * 1024 * 1024), 10),
        maxTranscodeCacheBytes: parseInt(process.env.MAX_TRANSCODE_CACHE_BYTES || String(4 * 1024 * 1024 * 1024), 10)
    },
    features: {
        enableHardwareAcceleration: process.env.ENABLE_HW_ACCEL !== 'false',
        enableOnTheFlyTranscoding: true,
        maxConcurrentTranscodes: Math.max(1, parseInt(process.env.MAX_CONCURRENT_TRANSCODES || '3', 10) || 3),
        transcodeThreads: Math.max(1, parseInt(process.env.FFMPEG_THREADS || '2', 10) || 2),
        transcodeTimeoutMs: Math.max(60_000, parseInt(process.env.TRANSCODE_TIMEOUT_MS || String(30 * 60 * 1000), 10) || 30 * 60 * 1000),
        supportedVideoCodecs: ['h264', 'hevc', 'av1', 'vp9', 'prores', 'mpeg2video', 'vc1', 'vp8', 'theora'],
        supportedAudioCodecs: ['aac', 'ac3', 'eac3', 'dts', 'truehd', 'flac', 'opus', 'mp3', 'vorbis', 'alac', 'pcm'],
        vr3dSupportedModes: ['sbs_half', 'sbs_full', 'over_under', 'anaglyph_red_cyan', 'vr180', 'vr360', 'spatial_mv_hevc']
    },
    drm: {
        enabled: process.env.DRM_ENABLED !== 'false',
        fairplayCertPath: process.env.FPS_CERT_PATH || '',
        fairplayPrivateKeyPath: process.env.FPS_KEY_PATH || '',
        fairplayApplicationSecret: process.env.FPS_ASK || 'RAVN_FAIRPLAY_ASK_SECRET_KEY',
        aesKeySecret: process.env.AES_SECRET || 'ravn_aes128_master_key_salt_443322'
    }
};
