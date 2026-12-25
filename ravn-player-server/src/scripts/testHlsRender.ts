import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ffmpeg from 'fluent-ffmpeg';
import { config } from '../config';
import { FFmpegService, TranscodeJob } from '../services/ffmpegService';
import { StreamController } from '../controllers/streamController';
import { MediaController } from '../controllers/mediaController';
import { getDbPool } from '../db/connection';

function createMockResponse() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: any = '';
  const listeners = new Map<string, Function[]>();

  const res: any = {
    headersSent: false,
    destroyed: false,
    setHeader(name: string, val: string) {
      headers[name.toLowerCase()] = String(val);
    },
    writeHead(code: number, hdrs?: Record<string, any>) {
      statusCode = code;
      this.headersSent = true;
      if (hdrs) {
        for (const [k, v] of Object.entries(hdrs)) {
          headers[k.toLowerCase()] = String(v);
        }
      }
      return this;
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: any) {
      this.headersSent = true;
      body = payload;
      return this;
    },
    send(payload: any) {
      this.headersSent = true;
      body = payload;
      return this;
    },
    end(payload?: any) {
      this.headersSent = true;
      if (payload !== undefined) body = payload;
      return this;
    },
    on(event: string, fn: Function) {
      const list = listeners.get(event) || [];
      list.push(fn);
      listeners.set(event, list);
      return this;
    },
    emit(event: string, ...args: any[]) {
      for (const fn of listeners.get(event) || []) {
        fn(...args);
      }
    },
    sendFile(filePath: string, cb?: (err?: Error) => void) {
      this.headersSent = true;
      body = filePath;
      if (cb) cb();
    }
  };

  return { res, getStatus: () => statusCode, getHeaders: () => headers, getBody: () => body };
}

async function runTests() {
  console.log('🧪 Running Ravn Player Server MKV & HLS Transcode Regression Suite...');

  // 1. FFmpeg option tokenization & MKV codec flags
  const optsSpace = FFmpegService.buildHlsOutputOptions({
    outputDir: '/tmp/ravn test space',
    targetResolution: '720p',
    audioTrackIndex: 2,
    hasAudio: true,
    availableAudioIndices: [1, 2]
  });
  const argv = ffmpeg('/tmp/sample movie.mkv').outputOptions(optsSpace).output('/tmp/ravn test space/playlist.m3u8')._getArguments();

  assert(argv.includes('-c:v') && argv[argv.indexOf('-c:v') + 1] === 'libx264', 'Must encode video explicitly to H.264');
  assert(argv.includes('-pix_fmt') && argv[argv.indexOf('-pix_fmt') + 1] === 'yuv420p', 'Must convert 10-bit/exotic MKV pixel formats to yuv420p');
  assert(argv.includes('0:V:0'), 'Must select primary non-cover-art video stream via 0:V:0');
  assert(argv.includes('-sn') && argv.includes('-dn'), 'Must strip MKV subtitle & data tracks from fMP4 mux');
  assert(argv.includes('-hls_flags') && argv[argv.indexOf('-hls_flags') + 1].includes('temp_file'), 'Must use atomic temp_file HLS writes');
  assert(argv.includes('-hls_segment_filename') && argv[argv.indexOf('-hls_segment_filename') + 1] === '/tmp/ravn test space/segment_%03d.m4s', 'Must keep space-containing segment paths intact');
  assert(argv.includes('0:2?'), 'Must map requested valid audio track');

  // 2. Out-of-range audio index & silent MKV fallback
  const optsBadAudio = FFmpegService.buildHlsOutputOptions({
    outputDir: '/tmp/out',
    targetResolution: 'original',
    audioTrackIndex: 99,
    hasAudio: true,
    availableAudioIndices: [1]
  });
  assert(optsBadAudio.includes('0:a:0?') && !optsBadAudio.includes('0:99?'), 'Invalid audio track index must fall back to 0:a:0?');

  const optsSilent = FFmpegService.buildHlsOutputOptions({
    outputDir: '/tmp/out',
    targetResolution: '1080p',
    hasAudio: false
  });
  assert(optsSilent.includes('-an') && !optsSilent.includes('aac'), 'Silent MKV must disable audio encoding cleanly');

  // 3. Playlist playability & cache metadata validation
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ravn-hls-test-'));
  const prevCacheDir = config.storage.transcodeCacheDir;
  const prevMaxCache = config.storage.maxTranscodeCacheBytes;
  config.storage.transcodeCacheDir = tmpRoot;

  try {
    const mediaDir = path.join(tmpRoot, 'med_mkv_1');
    fs.mkdirSync(mediaDir, { recursive: true });
    const playlistPath = path.join(mediaDir, 'master.m3u8');

    // Empty playlist must NOT be considered playable
    fs.writeFileSync(playlistPath, '');
    assert.equal(FFmpegService.isPlaylistPlayable(mediaDir, playlistPath), false);

    // Playlist without init.mp4 or segment_000.m4s on disk must NOT be playable
    fs.writeFileSync(playlistPath, '#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:4.0,\nsegment_000.m4s\n');
    assert.equal(FFmpegService.isPlaylistPlayable(mediaDir, playlistPath), false);

    // Missing segment_000.m4s with init.mp4 present still NOT playable
    fs.writeFileSync(path.join(mediaDir, 'init.mp4'), 'init-bytes');
    assert.equal(FFmpegService.isPlaylistPlayable(mediaDir, playlistPath), false);

    // Present init.mp4 + segment_000.m4s -> playable
    fs.writeFileSync(path.join(mediaDir, 'segment_000.m4s'), 'seg-bytes');
    assert.equal(FFmpegService.isPlaylistPlayable(mediaDir, playlistPath), true);

    // Stale running metadata must NOT pass completed cache check
    fs.writeFileSync(path.join(mediaDir, '.jobmeta.json'), JSON.stringify({
      jobKey: 'med_mkv_1:original:default',
      status: 'running',
      sourceSize: 100,
      sourceMtimeMs: 1,
      updatedAt: Date.now()
    }));
    assert.equal(FFmpegService.isValidCompletedCache(mediaDir, playlistPath, 'med_mkv_1:original:default'), false);

    fs.writeFileSync(path.join(mediaDir, '.jobmeta.json'), JSON.stringify({
      jobKey: 'med_mkv_1:original:default',
      status: 'completed',
      sourceSize: 100,
      sourceMtimeMs: 1,
      updatedAt: Date.now()
    }));
    assert.equal(FFmpegService.isValidCompletedCache(mediaDir, playlistPath, 'med_mkv_1:original:default'), true);
    assert.equal(FFmpegService.isValidCompletedCache(mediaDir, playlistPath, 'med_mkv_1:720p:1'), false);

    // 4. Cache pruning enforces storage ceiling
    const oldDir = path.join(tmpRoot, 'old_movie');
    fs.mkdirSync(oldDir, { recursive: true });
    fs.writeFileSync(path.join(oldDir, 'segment_000.m4s'), Buffer.alloc(4096, 1));
    const oldTime = new Date(Date.now() - 3600_000);
    fs.utimesSync(oldDir, oldTime, oldTime);

    config.storage.maxTranscodeCacheBytes = 100;
    FFmpegService.pruneTranscodeCache();
    assert.equal(fs.existsSync(oldDir), false, 'Old transcode cache dir exceeding quota must be pruned');

    // 5. StreamController handles missing source file cleanly & fails fast when FFmpeg crashes (no setInterval crash/hang)
    const dbPool = getDbPool() as any;
    const origQuery = dbPool.query;
    const origStart = FFmpegService.startHlsTranscode;

    try {
      dbPool.query = async () => [[{ id: 'med_missing', title: 'Bad MKV', file_path: null }]];
      const missingRes = createMockResponse();
      await StreamController.directStream({ params: { id: 'med_missing' }, headers: {}, get: () => '' } as any, missingRes.res);
      assert.equal(missingRes.getStatus(), 404);

      const dummyMkv = path.join(tmpRoot, 'dummy.mkv');
      fs.writeFileSync(dummyMkv, 'not-a-real-mkv');
      dbPool.query = async () => [[{ id: 'med_mkv_fail', title: 'Broken MKV', file_path: dummyMkv }]];

      FFmpegService.startHlsTranscode = (async () => {
        const job: TranscodeJob = {
          jobKey: 'med_mkv_fail:original:default',
          mediaId: 'med_mkv_fail',
          outputDir: path.join(tmpRoot, 'med_mkv_fail'),
          playlistPath: path.join(tmpRoot, 'med_mkv_fail', 'master.m3u8'),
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
      }) as any;

      const failRes = createMockResponse();
      const startMs = Date.now();
      await StreamController.hlsPlaylist({ params: { id: 'med_mkv_fail' }, query: {}, headers: {} } as any, failRes.res);
      await new Promise(r => setTimeout(r, 500));
      assert.equal(failRes.getStatus(), 500, 'Failed MKV render must abort polling fast with 500');
      assert(Date.now() - startMs < 2000, 'Must fail fast instead of stalling until timeout');

      // Busy transcode backpressure returns 503 Retry-After
      FFmpegService.startHlsTranscode = (async () => {
        const err: any = new Error('Transcoder busy');
        err.code = 'TRANSCODE_BUSY';
        throw err;
      }) as any;
      const busyRes = createMockResponse();
      await StreamController.hlsPlaylist({ params: { id: 'med_mkv_fail' }, query: {}, headers: {} } as any, busyRes.res);
      assert.equal(busyRes.getStatus(), 503);
      assert.equal(busyRes.getHeaders()['retry-after'], '5');

      // Segment sendFile broken-pipe error callback does not throw unhandled errors
      const segFile = path.join(mediaDir, 'init.mp4');
      const segMock = createMockResponse();
      segMock.res.headersSent = false;
      segMock.res.sendFile = (_p: string, cb?: (err?: Error) => void) => {
        if (cb) cb(new Error('ENOENT race'));
      };
      await StreamController.hlsSegment({ params: { id: 'med_mkv_1', segment: 'init.mp4' } } as any, segMock.res);
      assert.equal(segMock.getStatus(), 404);

      // MediaController.getThumbnail also guards missing/broken files safely
      const thumbMock = createMockResponse();
      await MediaController.getThumbnail({ params: { filename: 'does_not_exist.jpg' } } as any, thumbMock.res);
      assert.equal(thumbMock.getStatus(), 404);
    } finally {
      dbPool.query = origQuery;
      FFmpegService.startHlsTranscode = origStart;
    }

    // 6. Test cleanupMedia & cleanupAll clear state safely
    FFmpegService.cleanupMedia('nonexistent');
    FFmpegService.cleanupAll();

    console.log('✅ ALL 6 MKV & HLS RENDERING REGRESSION TESTS PASSED!');
  } finally {
    config.storage.transcodeCacheDir = prevCacheDir;
    config.storage.maxTranscodeCacheBytes = prevMaxCache;
    fs.rmSync(tmpRoot, { recursive: true, force: true });
    const pool = getDbPool();
    await pool.end().catch(() => null);
  }
}

runTests().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
