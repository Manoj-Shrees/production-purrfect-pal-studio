import ffmpeg from 'fluent-ffmpeg';
import fs from 'fs';
import path from 'path';
import { config } from '../config';

export type ProbeVRMode =
  | 'sbs_half'
  | 'sbs_full'
  | 'over_under'
  | 'anaglyph'
  | 'vr180'
  | 'vr360'
  | 'spatial_mv_hevc'
  | '2d';

export interface MediaProbeResult {
  duration: number;
  format: string;
  bitrate: number;
  size: number;
  video?: {
    codec: string;
    width: number;
    height: number;
    fps: number;
    pixFmt?: string;
    hdr?: string;
    is3D?: boolean;
    vrMode?: ProbeVRMode;
  };
  audioTracks: Array<{
    index: number;
    codec: string;
    channels: number;
    language: string;
    title?: string;
  }>;
  subtitles: Array<{
    index: number;
    codec: string;
    language: string;
    title?: string;
  }>;
}

export type TranscodeStatus = 'starting' | 'running' | 'completed' | 'failed';

export interface TranscodeJob {
  jobKey: string;
  mediaId: string;
  outputDir: string;
  playlistPath: string;
  targetResolution: string;
  audioTrackIndex?: number;
  status: TranscodeStatus;
  error?: string;
  ffmpegProcess: any;
  startedAt: number;
  lastAccessedAt: number;
}

interface TranscodeCacheMeta {
  jobKey: string;
  status: 'running' | 'completed' | 'failed';
  sourceSize: number;
  sourceMtimeMs: number;
  updatedAt: number;
}

const JOB_META_FILE = '.jobmeta.json';

function parseFrameRate(rawRate?: string): number {
  if (!rawRate) return 0;
  const parts = rawRate.split('/');
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      return num / den;
    }
  }
  const direct = Number(rawRate);
  return Number.isFinite(direct) ? direct : 0;
}

function getDirSizeBytes(dirPath: string): number {
  let total = 0;
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dirPath, entry.name);
      try {
        if (entry.isDirectory()) {
          total += getDirSizeBytes(full);
        } else if (entry.isFile()) {
          total += fs.statSync(full).size;
        }
      } catch {
        // Skip files removed concurrently
      }
    }
  } catch {
    // Directory missing or unreadable
  }
  return total;
}

export class FFmpegService {
  private static activeJobsByKey = new Map<string, TranscodeJob>();
  private static activeJobsByDir = new Map<string, TranscodeJob>();

  /**
   * Build MKV/codec-safe video filter preserving aspect ratio and forcing even YUV420p-compatible dimensions.
   */
  static buildVideoScaleFilter(targetResolution: string): string {
    if (targetResolution === '1080p') {
      return 'scale=1920:1080:force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2';
    }
    if (targetResolution === '720p') {
      return 'scale=1280:720:force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2';
    }
    if (targetResolution === '480p') {
      return 'scale=854:480:force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2';
    }
    return 'scale=trunc(iw/2)*2:trunc(ih/2)*2';
  }

  /**
   * Build explicit FFmpeg output flags safe for MKV (10-bit HEVC/AV1/VP9, attached cover art, TrueHD/DTS, PGS/ASS).
   */
  static buildHlsOutputOptions(params: {
    outputDir: string;
    targetResolution: string;
    audioTrackIndex?: number;
    hasAudio?: boolean;
    availableAudioIndices?: number[];
  }): string[] {
    const {
      outputDir,
      targetResolution,
      audioTrackIndex,
      hasAudio = true,
      availableAudioIndices
    } = params;

    const options: string[] = [
      // Explicitly select primary real video stream (`V` skips MKV attached_pic cover art)
      '-map 0:V:0',
      '-sn',
      '-dn',
      '-c:v', 'libx264',
      '-pix_fmt', 'yuv420p',
      '-profile:v', 'main',
      '-level', '4.1',
      '-preset', 'veryfast',
      '-threads', String(config.features.transcodeThreads),
      '-vf', this.buildVideoScaleFilter(targetResolution),
      '-g', '96',
      '-keyint_min', '48',
      '-sc_threshold', '0',
      '-force_key_frames', 'expr:gte(t,n_forced*4)',
      '-max_muxing_queue_size', '2048'
    ];

    if (targetResolution === '1080p') {
      options.push('-b:v', '6000k', '-maxrate', '6500k', '-bufsize', '12000k');
    } else if (targetResolution === '720p') {
      options.push('-b:v', '3000k', '-maxrate', '3300k', '-bufsize', '6000k');
    } else if (targetResolution === '480p') {
      options.push('-b:v', '1500k', '-maxrate', '1650k', '-bufsize', '3000k');
    }

    if (hasAudio) {
      const requestedTrackValid =
        audioTrackIndex !== undefined &&
        Number.isFinite(audioTrackIndex) &&
        (!availableAudioIndices || availableAudioIndices.includes(audioTrackIndex));

      options.push('-map', requestedTrackValid ? `0:${audioTrackIndex}?` : '0:a:0?');
      options.push('-c:a', 'aac', '-b:a', '192k', '-ac', '2', '-ar', '48000');
    } else {
      options.push('-an');
    }

    options.push(
      '-f', 'hls',
      '-start_number', '0',
      '-hls_time', '4',
      '-hls_list_size', '0',
      '-hls_segment_type', 'fmp4',
      '-hls_fmp4_init_filename', 'init.mp4',
      '-hls_flags', 'independent_segments+temp_file',
      '-hls_segment_filename', path.join(outputDir, 'segment_%03d.m4s')
    );

    return options;
  }

  /**
   * Probe any media file to extract full stream details, codecs, audio channels, and 3D/VR tags
   */
  static probeMedia(filePath: string, timeoutMs = 15_000): Promise<MediaProbeResult> {
    return new Promise((resolve, reject) => {
      if (!filePath || !fs.existsSync(filePath)) {
        return reject(new Error('Media file not found'));
      }

      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error(`FFprobe timed out after ${timeoutMs}ms`));
        }
      }, timeoutMs);

      ffmpeg.ffprobe(filePath, (err, metadata) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) return reject(err);

        const format = metadata.format || {};
        const streams = metadata.streams || [];
        // Prefer actual video stream over attached JPEG/PNG cover art inside MKV containers
        const videoStream =
          streams.find(s => s.codec_type === 'video' && !(s as any).disposition?.attached_pic) ||
          streams.find(s => s.codec_type === 'video');
        const audioStreams = streams.filter(s => s.codec_type === 'audio');
        const subStreams = streams.filter(s => s.codec_type === 'subtitle');

        // Detect 3D / VR modes from filename and metadata tags
        const lowerName = path.basename(filePath).toLowerCase();
        let vrMode: ProbeVRMode = '2d';
        let is3D = false;

        if (lowerName.includes('.sbs') || lowerName.includes('3d-sbs') || lowerName.includes('hsbs')) {
          vrMode = 'sbs_half';
          is3D = true;
        } else if (lowerName.includes('.ou') || lowerName.includes('3d-ou') || lowerName.includes('tab') || lowerName.includes('top-and-bottom')) {
          vrMode = 'over_under';
          is3D = true;
        } else if (lowerName.includes('360') || lowerName.includes('vr360') || lowerName.includes('equirectangular')) {
          vrMode = 'vr360';
          is3D = true;
        } else if (lowerName.includes('180') || lowerName.includes('vr180')) {
          vrMode = 'vr180';
          is3D = true;
        } else if (lowerName.includes('spatial') || lowerName.includes('mv-hevc') || (videoStream?.codec_name === 'hevc' && (videoStream as any)?.stereo_mode)) {
          vrMode = 'spatial_mv_hevc';
          is3D = true;
        }

        // Detect HDR
        let hdr: string | undefined = undefined;
        if (videoStream?.color_transfer === 'smpte2084') {
          hdr = 'HDR10';
        } else if (videoStream?.color_transfer === 'arib-std-b67') {
          hdr = 'HLG';
        }

        const fps = parseFrameRate(videoStream?.r_frame_rate);

        const result: MediaProbeResult = {
          duration: Number(format.duration || 0),
          format: format.format_name || 'unknown',
          bitrate: Number(format.bit_rate || 0),
          size: Number(format.size || 0),
          video: videoStream ? {
            codec: videoStream.codec_name || 'unknown',
            width: videoStream.width || 0,
            height: videoStream.height || 0,
            fps: Math.round(fps * 100) / 100,
            pixFmt: (videoStream as any).pix_fmt,
            hdr,
            is3D,
            vrMode
          } : undefined,
          audioTracks: audioStreams.map(a => ({
            index: a.index,
            codec: a.codec_name || 'unknown',
            channels: a.channels || 2,
            language: (a.tags && (a.tags.language || a.tags.LANG)) || 'und',
            title: a.tags && (a.tags.title || a.tags.handler_name)
          })),
          subtitles: subStreams.map(s => ({
            index: s.index,
            codec: s.codec_name || 'unknown',
            language: (s.tags && (s.tags.language || s.tags.LANG)) || 'und',
            title: s.tags && (s.tags.title || s.tags.handler_name)
          }))
        };

        resolve(result);
      });
    });
  }

  /**
   * Generates an RFC 8216 Multi-Bitrate Adaptive HLS (ABR) Master Playlist referencing 1080p, 720p, and 480p variants.
   */
  static buildAbrMasterPlaylist(params: {
    sourceWidth?: number;
    sourceHeight?: number;
  } = {}): string {
    const srcH = params.sourceHeight || 1080;

    const allVariants = [
      { key: '1080p', width: 1920, height: 1080, bandwidth: 6192000, avgBandwidth: 5200000, codecs: 'avc1.640028,mp4a.40.2' },
      { key: '720p', width: 1280, height: 720, bandwidth: 3192000, avgBandwidth: 2600000, codecs: 'avc1.4d401f,mp4a.40.2' },
      { key: '480p', width: 854, height: 480, bandwidth: 1692000, avgBandwidth: 1350000, codecs: 'avc1.4d401e,mp4a.40.2' }
    ];

    const selected = allVariants.filter(v => v.height <= Math.max(480, srcH) || v.key === '480p');
    const lines = ['#EXTM3U', '#EXT-X-VERSION:7', '#EXT-X-INDEPENDENT-SEGMENTS'];
    for (const v of selected) {
      lines.push(
        `#EXT-X-STREAM-INF:BANDWIDTH=${v.bandwidth},AVERAGE-BANDWIDTH=${v.avgBandwidth},RESOLUTION=${v.width}x${v.height},CODECS="${v.codecs}",NAME="${v.key}"`
      );
      lines.push(`variant/${v.key}/playlist.m3u8`);
    }
    return lines.join('\n') + '\n';
  }

  private static readCacheMeta(outputDir: string): TranscodeCacheMeta | null {
    try {
      const metaPath = path.join(outputDir, JOB_META_FILE);
      if (!fs.existsSync(metaPath)) return null;
      return JSON.parse(fs.readFileSync(metaPath, 'utf8')) as TranscodeCacheMeta;
    } catch {
      return null;
    }
  }

  private static writeCacheMeta(outputDir: string, meta: TranscodeCacheMeta): void {
    try {
      const metaPath = path.join(outputDir, JOB_META_FILE);
      const tmpPath = `${metaPath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(meta), 'utf8');
      fs.renameSync(tmpPath, metaPath);
    } catch {
      // Non-fatal metadata write
    }
  }

  /**
   * Returns true only when playlist exists, init.mp4 (for fMP4) is present, and at least one listed segment exists on disk.
   */
  static isPlaylistPlayable(outputDir: string, playlistPath: string): boolean {
    try {
      if (!fs.existsSync(playlistPath)) return false;
      const stat = fs.statSync(playlistPath);
      if (!stat.isFile() || stat.size === 0) return false;

      const content = fs.readFileSync(playlistPath, 'utf8');
      if (!content.includes('#EXTM3U')) return false;

      // Require fMP4 initialization segment when referenced
      if (content.includes('#EXT-X-MAP:URI="init.mp4"')) {
        const initPath = path.join(outputDir, 'init.mp4');
        if (!fs.existsSync(initPath) || fs.statSync(initPath).size === 0) {
          return false;
        }
      }

      const firstSegment = content
        .split('\n')
        .map(l => l.trim())
        .find(l => l && !l.startsWith('#'));

      if (!firstSegment) return false;
      const segPath = path.join(outputDir, path.basename(firstSegment));
      return fs.existsSync(segPath) && fs.statSync(segPath).size > 0;
    } catch {
      return false;
    }
  }

  static getActiveJob(jobKey: string): TranscodeJob | undefined {
    const job = this.activeJobsByKey.get(jobKey);
    if (job) {
      job.lastAccessedAt = Date.now();
    }
    return job;
  }

  static touchActiveJobsForMedia(mediaId: string): void {
    const safeId = path.basename(mediaId || '');
    if (!safeId) return;
    const now = Date.now();
    for (const job of this.activeJobsByDir.values()) {
      if (job.mediaId === safeId) {
        job.lastAccessedAt = now;
      }
    }
  }

  static cleanupMedia(mediaId: string): void {
    const safeId = path.basename(mediaId || '');
    if (!safeId) return;
    for (const [dir, job] of Array.from(this.activeJobsByDir.entries())) {
      if (job.mediaId === safeId) {
        job.status = 'failed';
        job.error = 'Media deleted';
        this.killProcessSafe(job.ffmpegProcess);
        this.activeJobsByKey.delete(job.jobKey);
        this.activeJobsByDir.delete(dir);
      }
    }
  }

  static touchCachedDir(outputDir: string): void {
    try {
      const now = new Date();
      fs.utimesSync(outputDir, now, now);
    } catch {
      // Ignore missing dir
    }
  }

  static isValidCompletedCache(outputDir: string, playlistPath: string, jobKey?: string): boolean {
    const meta = this.readCacheMeta(outputDir);
    if (!meta || meta.status !== 'completed') return false;
    if (jobKey && meta.jobKey !== jobKey) return false;
    return this.isPlaylistPlayable(outputDir, playlistPath);
  }

  private static killProcessSafe(ffmpegProcess: any): void {
    if (!ffmpegProcess) return;
    try {
      ffmpegProcess.kill('SIGKILL');
    } catch {
      // Process may already have exited
    }
  }

  private static wipeDirContents(dirPath: string): void {
    try {
      if (!fs.existsSync(dirPath)) return;
      for (const entry of fs.readdirSync(dirPath)) {
        const target = path.join(dirPath, entry);
        fs.rmSync(target, { recursive: true, force: true });
      }
    } catch {
      // Ignore cleanup race
    }
  }

  /**
   * Prune inactive transcode cache directories when disk usage exceeds maxTranscodeCacheBytes.
   */
  static pruneTranscodeCache(): void {
    try {
      const cacheRoot = config.storage.transcodeCacheDir;
      if (!fs.existsSync(cacheRoot)) return;

      const mediaDirs = fs.readdirSync(cacheRoot, { withFileTypes: true }).filter(d => d.isDirectory());
      const protectedMediaDirs = new Set(Array.from(this.activeJobsByKey.values()).map(j => path.basename(j.mediaId)));

      let totalSize = 0;
      const candidates: Array<{ dirPath: string; size: number; mtimeMs: number }> = [];

      for (const d of mediaDirs) {
        const full = path.join(cacheRoot, d.name);
        const size = getDirSizeBytes(full);
        totalSize += size;

        if (!protectedMediaDirs.has(d.name)) {
          try {
            const stat = fs.statSync(full);
            candidates.push({ dirPath: full, size, mtimeMs: stat.mtimeMs });
          } catch {
            // Skip concurrent delete
          }
        }
      }

      if (totalSize <= config.storage.maxTranscodeCacheBytes) return;

      candidates.sort((a, b) => a.mtimeMs - b.mtimeMs);
      for (const cand of candidates) {
        if (totalSize <= Math.floor(config.storage.maxTranscodeCacheBytes * 0.8)) break;
        try {
          fs.rmSync(cand.dirPath, { recursive: true, force: true });
          totalSize -= cand.size;
          console.log(`🧹 Pruned cached HLS directory to keep storage bounded: ${cand.dirPath}`);
        } catch {
          // Ignore locked/missing dir
        }
      }
    } catch {
      // Non-fatal pruning
    }
  }

  /**
   * Start on-the-fly HLS transcoding for dynamic streaming to iOS/tvOS/macOS/visionOS.
   * Ensures MKV-safe libx264 yuv420p encoding, directory locking, atomic segment writes, and bounded concurrency.
   */
  static async startHlsTranscode(params: {
    mediaId: string;
    filePath: string;
    targetResolution?: string; // '1080p' | '720p' | '480p' | 'original'
    audioTrackIndex?: number;
    startTime?: number;
    variantSubdir?: string; // e.g. '1080p' | '720p' | '480p' for ABR isolated variant caches
  }): Promise<TranscodeJob> {
    const {
      mediaId,
      filePath,
      targetResolution = 'original',
      audioTrackIndex,
      startTime = 0,
      variantSubdir
    } = params;

    const safeMediaId = path.basename(mediaId);
    const outputDir = variantSubdir
      ? path.join(config.storage.transcodeCacheDir, safeMediaId, variantSubdir)
      : path.join(config.storage.transcodeCacheDir, safeMediaId);

    const playlistFilename = variantSubdir ? 'playlist.m3u8' : 'master.m3u8';
    const playlistPath = path.join(outputDir, playlistFilename);
    const jobKey = `${safeMediaId}:${variantSubdir || targetResolution}:${audioTrackIndex ?? 'default'}`;

    // 1. Reuse already-active job with matching jobKey
    const existingActive = this.activeJobsByKey.get(jobKey);
    if (existingActive && (existingActive.status === 'starting' || existingActive.status === 'running')) {
      existingActive.lastAccessedAt = Date.now();
      return existingActive;
    }

    const fileStat = fs.statSync(filePath);
    const existingMeta = this.readCacheMeta(outputDir);

    // 2. Reuse completed valid cache ONLY if it belongs to this exact jobKey & source file
    if (
      existingMeta &&
      existingMeta.status === 'completed' &&
      existingMeta.jobKey === jobKey &&
      existingMeta.sourceSize === fileStat.size &&
      existingMeta.sourceMtimeMs === Math.floor(fileStat.mtimeMs) &&
      this.isPlaylistPlayable(outputDir, playlistPath)
    ) {
      this.touchCachedDir(outputDir);
      return {
        jobKey,
        mediaId: safeMediaId,
        outputDir,
        playlistPath,
        targetResolution,
        audioTrackIndex,
        status: 'completed',
        ffmpegProcess: null,
        startedAt: existingMeta.updatedAt,
        lastAccessedAt: Date.now()
      };
    }

    // 3. Enforce concurrent transcode limit (evict abandoned idle jobs > 3 min first to protect RAM/CPU)
    const activeOthers = () =>
      Array.from(this.activeJobsByKey.values()).filter(
        j => (j.status === 'starting' || j.status === 'running') && j.outputDir !== outputDir
      );

    let runningList = activeOthers();
    if (runningList.length >= config.features.maxConcurrentTranscodes) {
      const staleCutoff = Date.now() - 180_000;
      for (const staleJob of runningList.filter(j => j.lastAccessedAt < staleCutoff)) {
        staleJob.status = 'failed';
        staleJob.error = 'Evicted idle transcode slot';
        this.killProcessSafe(staleJob.ffmpegProcess);
        this.activeJobsByKey.delete(staleJob.jobKey);
        this.activeJobsByDir.delete(staleJob.outputDir);
      }
      runningList = activeOthers();
    }

    if (runningList.length >= config.features.maxConcurrentTranscodes) {
      const busyErr: any = new Error('Transcoder busy handling active video renders; retry shortly.');
      busyErr.code = 'TRANSCODE_BUSY';
      throw busyErr;
    }

    // 4. Terminate any superseded transcode still writing to this exact outputDir
    const dirOwner = this.activeJobsByDir.get(outputDir);
    if (dirOwner && (dirOwner.status === 'starting' || dirOwner.status === 'running')) {
      dirOwner.status = 'failed';
      dirOwner.error = 'Superseded by newer stream request';
      this.killProcessSafe(dirOwner.ffmpegProcess);
      this.activeJobsByKey.delete(dirOwner.jobKey);
      this.activeJobsByDir.delete(outputDir);
    }

    this.pruneTranscodeCache();

    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    } else {
      // Wipe stale/partial/different-variant files so init.mp4 and segments are always consistent
      this.wipeDirContents(outputDir);
    }

    // 5. Probe source MKV/MP4 safely before configuring stream maps
    const probe = await this.probeMedia(filePath).catch(() => null);
    if (probe && !probe.video) {
      throw new Error('Source file has no decodable video stream for HLS video rendering.');
    }

    const hasAudio = probe ? probe.audioTracks.length > 0 : true;
    const availableAudioIndices = probe ? probe.audioTracks.map(t => t.index) : undefined;

    const job: TranscodeJob = {
      jobKey,
      mediaId: safeMediaId,
      outputDir,
      playlistPath,
      targetResolution,
      audioTrackIndex,
      status: 'starting',
      ffmpegProcess: null,
      startedAt: Date.now(),
      lastAccessedAt: Date.now()
    };

    this.activeJobsByKey.set(jobKey, job);
    this.activeJobsByDir.set(outputDir, job);
    this.writeCacheMeta(outputDir, {
      jobKey,
      status: 'running',
      sourceSize: fileStat.size,
      sourceMtimeMs: Math.floor(fileStat.mtimeMs),
      updatedAt: Date.now()
    });

    const cmd = ffmpeg(filePath);
    if (startTime > 0) {
      cmd.seekInput(startTime);
    }

    const outputOptions = this.buildHlsOutputOptions({
      outputDir,
      targetResolution,
      audioTrackIndex,
      hasAudio,
      availableAudioIndices
    });

    const ffmpegProcess = cmd.outputOptions(outputOptions).output(playlistPath);
    job.ffmpegProcess = ffmpegProcess;

    // Hard watchdog timeout so stuck MKV demux/decode can never leak an immortal FFmpeg process
    const timeoutHandle = setTimeout(() => {
      if (job.status === 'starting' || job.status === 'running') {
        job.status = 'failed';
        job.error = 'Transcode exceeded maximum runtime limit';
        this.killProcessSafe(ffmpegProcess);
      }
    }, config.features.transcodeTimeoutMs);
    if (typeof timeoutHandle.unref === 'function') {
      timeoutHandle.unref();
    }

    ffmpegProcess.on('start', (commandLine: string) => {
      job.status = 'running';
      console.log(`🎬 FFmpeg HLS transcode started for ${safeMediaId}: ${commandLine}`);
    });

    ffmpegProcess.on('end', () => {
      clearTimeout(timeoutHandle);
      if (this.activeJobsByKey.get(jobKey) === job) {
        this.activeJobsByKey.delete(jobKey);
      }
      if (this.activeJobsByDir.get(outputDir) === job) {
        this.activeJobsByDir.delete(outputDir);
      }

      if (job.status !== 'failed') {
        job.status = 'completed';
        this.writeCacheMeta(outputDir, {
          jobKey,
          status: 'completed',
          sourceSize: fileStat.size,
          sourceMtimeMs: Math.floor(fileStat.mtimeMs),
          updatedAt: Date.now()
        });
      }
    });

    ffmpegProcess.on('error', (err: Error) => {
      clearTimeout(timeoutHandle);
      const wasSuperseded = job.error === 'Superseded by newer stream request';
      job.status = 'failed';
      job.error = err.message;

      if (this.activeJobsByKey.get(jobKey) === job) {
        this.activeJobsByKey.delete(jobKey);
      }
      if (this.activeJobsByDir.get(outputDir) === job) {
        this.activeJobsByDir.delete(outputDir);
      }

      if (!wasSuperseded) {
        console.error(`❌ FFmpeg transcode error (${safeMediaId}):`, err.message);
        // Clean broken partial outputs so clients never serve a half-rendered cache
        this.wipeDirContents(outputDir);
      }
    });

    try {
      ffmpegProcess.run();
    } catch (spawnErr: any) {
      clearTimeout(timeoutHandle);
      job.status = 'failed';
      job.error = spawnErr?.message || 'Failed to spawn FFmpeg';
      this.activeJobsByKey.delete(jobKey);
      this.activeJobsByDir.delete(outputDir);
      this.wipeDirContents(outputDir);
      throw spawnErr;
    }

    return job;
  }

  /**
   * Gracefully terminate all active FFmpeg transcode processes (called on server shutdown).
   */
  static cleanupAll(): void {
    for (const job of this.activeJobsByDir.values()) {
      job.status = 'failed';
      job.error = 'Server shutting down';
      this.killProcessSafe(job.ffmpegProcess);
    }
    this.activeJobsByKey.clear();
    this.activeJobsByDir.clear();
  }

  /**
   * Extract video thumbnail preview cleanly with fast keyframe seek and timeout guard.
   */
  static extractThumbnail(filePath: string, timeSeconds: number, outputPath: string, timeoutMs = 15_000): Promise<string> {
    return new Promise((resolve, reject) => {
      if (!filePath || !fs.existsSync(filePath)) {
        return reject(new Error('Source file missing for thumbnail extraction'));
      }

      const dir = path.dirname(outputPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

      const seekAt = Number.isFinite(timeSeconds) && timeSeconds > 0 ? Number(timeSeconds.toFixed(2)) : 1;
      let settled = false;
      let cmdProc: any = null;

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.killProcessSafe(cmdProc);
          reject(new Error(`Thumbnail extraction timed out after ${timeoutMs}ms`));
        }
      }, timeoutMs);

      cmdProc = ffmpeg(filePath)
        .inputOptions(['-ss', String(seekAt), '-noaccurate_seek'])
        .outputOptions([
          '-map', '0:V:0',
          '-frames:v', '1',
          '-an',
          '-sn',
          '-dn',
          '-vf', 'scale=640:360:force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2',
          '-q:v', '4'
        ])
        .output(outputPath)
        .on('end', () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(outputPath);
        })
        .on('error', (err: Error) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(err);
        });

      cmdProc.run();
    });
  }
}
