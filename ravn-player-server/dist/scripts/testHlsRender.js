"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = __importDefault(require("node:fs"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const fluent_ffmpeg_1 = __importDefault(require("fluent-ffmpeg"));
const config_1 = require("../config");
const ffmpegService_1 = require("../services/ffmpegService");
const streamController_1 = require("../controllers/streamController");
const mediaController_1 = require("../controllers/mediaController");
const connection_1 = require("../db/connection");
function createMockResponse() {
    const headers = {};
    let statusCode = 200;
    let body = '';
    const listeners = new Map();
    const res = {
        headersSent: false,
        destroyed: false,
        setHeader(name, val) {
            headers[name.toLowerCase()] = String(val);
        },
        writeHead(code, hdrs) {
            statusCode = code;
            this.headersSent = true;
            if (hdrs) {
                for (const [k, v] of Object.entries(hdrs)) {
                    headers[k.toLowerCase()] = String(v);
                }
            }
            return this;
        },
        status(code) {
            statusCode = code;
            return this;
        },
        json(payload) {
            this.headersSent = true;
            body = payload;
            return this;
        },
        send(payload) {
            this.headersSent = true;
            body = payload;
            return this;
        },
        end(payload) {
            this.headersSent = true;
            if (payload !== undefined)
                body = payload;
            return this;
        },
        on(event, fn) {
            const list = listeners.get(event) || [];
            list.push(fn);
            listeners.set(event, list);
            return this;
        },
        emit(event, ...args) {
            for (const fn of listeners.get(event) || []) {
                fn(...args);
            }
        },
        sendFile(filePath, cb) {
            this.headersSent = true;
            body = filePath;
            if (cb)
                cb();
        }
    };
    return { res, getStatus: () => statusCode, getHeaders: () => headers, getBody: () => body };
}
async function runTests() {
    console.log('🧪 Running Ravn Player Server MKV & HLS Transcode Regression Suite...');
    // 1. FFmpeg option tokenization & MKV codec flags
    const optsSpace = ffmpegService_1.FFmpegService.buildHlsOutputOptions({
        outputDir: '/tmp/ravn test space',
        targetResolution: '720p',
        audioTrackIndex: 2,
        hasAudio: true,
        availableAudioIndices: [1, 2]
    });
    const argv = (0, fluent_ffmpeg_1.default)('/tmp/sample movie.mkv').outputOptions(optsSpace).output('/tmp/ravn test space/playlist.m3u8')._getArguments();
    (0, strict_1.default)(argv.includes('-c:v') && argv[argv.indexOf('-c:v') + 1] === 'libx264', 'Must encode video explicitly to H.264');
    (0, strict_1.default)(argv.includes('-pix_fmt') && argv[argv.indexOf('-pix_fmt') + 1] === 'yuv420p', 'Must convert 10-bit/exotic MKV pixel formats to yuv420p');
    (0, strict_1.default)(argv.includes('0:V:0'), 'Must select primary non-cover-art video stream via 0:V:0');
    (0, strict_1.default)(argv.includes('-sn') && argv.includes('-dn'), 'Must strip MKV subtitle & data tracks from fMP4 mux');
    (0, strict_1.default)(argv.includes('-hls_flags') && argv[argv.indexOf('-hls_flags') + 1].includes('temp_file'), 'Must use atomic temp_file HLS writes');
    (0, strict_1.default)(argv.includes('-hls_segment_filename') && argv[argv.indexOf('-hls_segment_filename') + 1] === '/tmp/ravn test space/segment_%03d.m4s', 'Must keep space-containing segment paths intact');
    (0, strict_1.default)(argv.includes('0:2?'), 'Must map requested valid audio track');
    // 2. Out-of-range audio index & silent MKV fallback
    const optsBadAudio = ffmpegService_1.FFmpegService.buildHlsOutputOptions({
        outputDir: '/tmp/out',
        targetResolution: 'original',
        audioTrackIndex: 99,
        hasAudio: true,
        availableAudioIndices: [1]
    });
    (0, strict_1.default)(optsBadAudio.includes('0:a:0?') && !optsBadAudio.includes('0:99?'), 'Invalid audio track index must fall back to 0:a:0?');
    const optsSilent = ffmpegService_1.FFmpegService.buildHlsOutputOptions({
        outputDir: '/tmp/out',
        targetResolution: '1080p',
        hasAudio: false
    });
    (0, strict_1.default)(optsSilent.includes('-an') && !optsSilent.includes('aac'), 'Silent MKV must disable audio encoding cleanly');
    // 3. Playlist playability & cache metadata validation
    const tmpRoot = node_fs_1.default.mkdtempSync(node_path_1.default.join(node_os_1.default.tmpdir(), 'ravn-hls-test-'));
    const prevCacheDir = config_1.config.storage.transcodeCacheDir;
    const prevMaxCache = config_1.config.storage.maxTranscodeCacheBytes;
    config_1.config.storage.transcodeCacheDir = tmpRoot;
    try {
        const mediaDir = node_path_1.default.join(tmpRoot, 'med_mkv_1');
        node_fs_1.default.mkdirSync(mediaDir, { recursive: true });
        const playlistPath = node_path_1.default.join(mediaDir, 'master.m3u8');
        // Empty playlist must NOT be considered playable
        node_fs_1.default.writeFileSync(playlistPath, '');
        strict_1.default.equal(ffmpegService_1.FFmpegService.isPlaylistPlayable(mediaDir, playlistPath), false);
        // Playlist without init.mp4 or segment_000.m4s on disk must NOT be playable
        node_fs_1.default.writeFileSync(playlistPath, '#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:4.0,\nsegment_000.m4s\n');
        strict_1.default.equal(ffmpegService_1.FFmpegService.isPlaylistPlayable(mediaDir, playlistPath), false);
        // Missing segment_000.m4s with init.mp4 present still NOT playable
        node_fs_1.default.writeFileSync(node_path_1.default.join(mediaDir, 'init.mp4'), 'init-bytes');
        strict_1.default.equal(ffmpegService_1.FFmpegService.isPlaylistPlayable(mediaDir, playlistPath), false);
        // Present init.mp4 + segment_000.m4s -> playable
        node_fs_1.default.writeFileSync(node_path_1.default.join(mediaDir, 'segment_000.m4s'), 'seg-bytes');
        strict_1.default.equal(ffmpegService_1.FFmpegService.isPlaylistPlayable(mediaDir, playlistPath), true);
        // Stale running metadata must NOT pass completed cache check
        node_fs_1.default.writeFileSync(node_path_1.default.join(mediaDir, '.jobmeta.json'), JSON.stringify({
            jobKey: 'med_mkv_1:original:default',
            status: 'running',
            sourceSize: 100,
            sourceMtimeMs: 1,
            updatedAt: Date.now()
        }));
        strict_1.default.equal(ffmpegService_1.FFmpegService.isValidCompletedCache(mediaDir, playlistPath, 'med_mkv_1:original:default'), false);
        node_fs_1.default.writeFileSync(node_path_1.default.join(mediaDir, '.jobmeta.json'), JSON.stringify({
            jobKey: 'med_mkv_1:original:default',
            status: 'completed',
            sourceSize: 100,
            sourceMtimeMs: 1,
            updatedAt: Date.now()
        }));
        strict_1.default.equal(ffmpegService_1.FFmpegService.isValidCompletedCache(mediaDir, playlistPath, 'med_mkv_1:original:default'), true);
        strict_1.default.equal(ffmpegService_1.FFmpegService.isValidCompletedCache(mediaDir, playlistPath, 'med_mkv_1:720p:1'), false);
        // 4. Cache pruning enforces storage ceiling
        const oldDir = node_path_1.default.join(tmpRoot, 'old_movie');
        node_fs_1.default.mkdirSync(oldDir, { recursive: true });
        node_fs_1.default.writeFileSync(node_path_1.default.join(oldDir, 'segment_000.m4s'), Buffer.alloc(4096, 1));
        const oldTime = new Date(Date.now() - 3600_000);
        node_fs_1.default.utimesSync(oldDir, oldTime, oldTime);
        config_1.config.storage.maxTranscodeCacheBytes = 100;
        ffmpegService_1.FFmpegService.pruneTranscodeCache();
        strict_1.default.equal(node_fs_1.default.existsSync(oldDir), false, 'Old transcode cache dir exceeding quota must be pruned');
        // 5. StreamController handles missing source file cleanly & fails fast when FFmpeg crashes (no setInterval crash/hang)
        const dbPool = (0, connection_1.getDbPool)();
        const origQuery = dbPool.query;
        const origStart = ffmpegService_1.FFmpegService.startHlsTranscode;
        try {
            dbPool.query = async () => [[{ id: 'med_missing', title: 'Bad MKV', file_path: null }]];
            const missingRes = createMockResponse();
            await streamController_1.StreamController.directStream({ params: { id: 'med_missing' }, headers: {}, get: () => '' }, missingRes.res);
            strict_1.default.equal(missingRes.getStatus(), 404);
            const dummyMkv = node_path_1.default.join(tmpRoot, 'dummy.mkv');
            node_fs_1.default.writeFileSync(dummyMkv, 'not-a-real-mkv');
            dbPool.query = async () => [[{ id: 'med_mkv_fail', title: 'Broken MKV', file_path: dummyMkv }]];
            ffmpegService_1.FFmpegService.startHlsTranscode = (async () => {
                const job = {
                    jobKey: 'med_mkv_fail:original:default',
                    mediaId: 'med_mkv_fail',
                    outputDir: node_path_1.default.join(tmpRoot, 'med_mkv_fail'),
                    playlistPath: node_path_1.default.join(tmpRoot, 'med_mkv_fail', 'master.m3u8'),
                    targetResolution: 'original',
                    status: 'running',
                    error: undefined,
                    ffmpegProcess: null,
                    startedAt: Date.now(),
                    lastAccessedAt: Date.now()
                };
                setTimeout(() => {
                    job.status = 'failed';
                    job.error = 'Simulated MKV decoder failure';
                }, 60);
                return job;
            });
            const failRes = createMockResponse();
            const startMs = Date.now();
            await streamController_1.StreamController.hlsPlaylist({ params: { id: 'med_mkv_fail' }, query: {}, headers: {} }, failRes.res);
            await new Promise(r => setTimeout(r, 500));
            strict_1.default.equal(failRes.getStatus(), 500, 'Failed MKV render must abort polling fast with 500');
            (0, strict_1.default)(Date.now() - startMs < 2000, 'Must fail fast instead of stalling until timeout');
            // Busy transcode backpressure returns 503 Retry-After
            ffmpegService_1.FFmpegService.startHlsTranscode = (async () => {
                const err = new Error('Transcoder busy');
                err.code = 'TRANSCODE_BUSY';
                throw err;
            });
            const busyRes = createMockResponse();
            await streamController_1.StreamController.hlsPlaylist({ params: { id: 'med_mkv_fail' }, query: {}, headers: {} }, busyRes.res);
            strict_1.default.equal(busyRes.getStatus(), 503);
            strict_1.default.equal(busyRes.getHeaders()['retry-after'], '5');
            // Segment sendFile broken-pipe error callback does not throw unhandled errors
            const segFile = node_path_1.default.join(mediaDir, 'init.mp4');
            const segMock = createMockResponse();
            segMock.res.headersSent = false;
            segMock.res.sendFile = (_p, cb) => {
                if (cb)
                    cb(new Error('ENOENT race'));
            };
            await streamController_1.StreamController.hlsSegment({ params: { id: 'med_mkv_1', segment: 'init.mp4' } }, segMock.res);
            strict_1.default.equal(segMock.getStatus(), 404);
            // MediaController.getThumbnail also guards missing/broken files safely
            const thumbMock = createMockResponse();
            await mediaController_1.MediaController.getThumbnail({ params: { filename: 'does_not_exist.jpg' } }, thumbMock.res);
            strict_1.default.equal(thumbMock.getStatus(), 404);
        }
        finally {
            dbPool.query = origQuery;
            ffmpegService_1.FFmpegService.startHlsTranscode = origStart;
        }
        // 6. Test cleanupMedia & cleanupAll clear state safely
        ffmpegService_1.FFmpegService.cleanupMedia('nonexistent');
        ffmpegService_1.FFmpegService.cleanupAll();
        console.log('✅ ALL 6 MKV & HLS RENDERING REGRESSION TESTS PASSED!');
    }
    finally {
        config_1.config.storage.transcodeCacheDir = prevCacheDir;
        config_1.config.storage.maxTranscodeCacheBytes = prevMaxCache;
        node_fs_1.default.rmSync(tmpRoot, { recursive: true, force: true });
        const pool = (0, connection_1.getDbPool)();
        await pool.end().catch(() => null);
    }
}
runTests().catch(err => {
    console.error('❌ Test failed:', err);
    process.exit(1);
});
