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

export class FFmpegService {
  private static activeTranscodes = new Map<string, any>();

  /**
   * Probe any media file to extract full stream details, codecs, audio channels, and 3D/VR tags
   */
  static probeMedia(filePath: string): Promise<MediaProbeResult> {
    return new Promise((resolve, reject) => {
      ffmpeg.ffprobe(filePath, (err, metadata) => {
        if (err) return reject(err);

        const format = metadata.format;
        const streams = metadata.streams || [];
        const videoStream = streams.find(s => s.codec_type === 'video');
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
    const srcW = params.sourceWidth || 1920;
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

  /**
   * Start on-the-fly HLS transcoding for dynamic streaming to iOS/tvOS/macOS/visionOS
   */
  static startHlsTranscode(params: {
    mediaId: string;
    filePath: string;
    targetResolution?: string; // '1080p' | '720p' | '480p' | 'original'
    audioTrackIndex?: number;
    startTime?: number;
    variantSubdir?: string; // e.g. '1080p' | '720p' | '480p' for ABR isolated variant caches
  }): { outputDir: string; playlistPath: string; ffmpegProcess: any } {
    const { mediaId, filePath, targetResolution = 'original', audioTrackIndex, startTime = 0, variantSubdir } = params;
    const outputDir = variantSubdir
      ? path.join(config.storage.transcodeCacheDir, mediaId, variantSubdir)
      : path.join(config.storage.transcodeCacheDir, mediaId);

    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    const playlistFilename = variantSubdir ? 'playlist.m3u8' : 'master.m3u8';
    const playlistPath = path.join(outputDir, playlistFilename);
    const jobKey = `${mediaId}:${variantSubdir || targetResolution}:${audioTrackIndex ?? 'default'}`;

    // Reuse existing cached playlist or active transcode process so playlist refreshes don't collide
    if (this.activeTranscodes.has(jobKey)) {
      return { outputDir, playlistPath, ffmpegProcess: this.activeTranscodes.get(jobKey) };
    }
    if (fs.existsSync(playlistPath) && fs.statSync(playlistPath).size > 0) {
      return { outputDir, playlistPath, ffmpegProcess: null };
    }

    const cmd = ffmpeg(filePath);

    if (startTime > 0) {
      cmd.seekInput(startTime);
    }

    cmd
      .outputOptions([
        '-profile:v main',
        '-level 4.0',
        '-start_number 0',
        '-hls_time 4',
        '-hls_list_size 0',
        '-hls_segment_type fmp4',
        '-hls_fmp4_init_filename init.mp4',
        `-hls_segment_filename ${path.join(outputDir, 'segment_%03d.m4s')}`,
        '-f hls'
      ]);

    if (targetResolution === '720p') {
      cmd.size('1280x720');
      cmd.videoBitrate('3000k');
    } else if (targetResolution === '480p') {
      cmd.size('854x480');
      cmd.videoBitrate('1500k');
    } else if (targetResolution === '1080p') {
      cmd.size('1920x1080');
      cmd.videoBitrate('6000k');
    }

    cmd
      .audioCodec('aac')
      .audioBitrate('192k')
      .audioChannels(2);

    if (audioTrackIndex !== undefined) {
      cmd.outputOptions(['-map 0:v:0', `-map 0:${audioTrackIndex}`]);
    }

    const ffmpegProcess = cmd.output(playlistPath);
    this.activeTranscodes.set(jobKey, ffmpegProcess);

    ffmpegProcess.on('start', (commandLine: string) => {
      console.log(`🎬 FFmpeg HLS transcode started for ${mediaId}: ${commandLine}`);
    });

    ffmpegProcess.on('end', () => {
      this.activeTranscodes.delete(jobKey);
    });

    ffmpegProcess.on('error', (err: Error) => {
      this.activeTranscodes.delete(jobKey);
      console.error(`❌ FFmpeg transcode error (${mediaId}):`, err.message);
    });

    ffmpegProcess.run();

    return { outputDir, playlistPath, ffmpegProcess };
  }

  /**
   * Extract video thumbnail preview at a given timestamp
   */
  static extractThumbnail(filePath: string, timeSeconds: number, outputPath: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const dir = path.dirname(outputPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

      ffmpeg(filePath)
        .screenshots({
          timestamps: [timeSeconds],
          filename: path.basename(outputPath),
          folder: dir,
          size: '640x360'
        })
        .on('end', () => resolve(outputPath))
        .on('error', (err: Error) => reject(err));
    });
  }
}
