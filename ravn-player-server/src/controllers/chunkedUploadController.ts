import { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { config } from '../config';
import { getDbPool } from '../db/connection';
import { FFmpegService } from '../services/ffmpegService';
import {
  CatalogBuilder,
  mapMediaRowToStreamItem,
  normalizeVRMode
} from '../services/catalogBuilder';

interface ChunkedUploadManifest {
  uploadId: string;
  filename: string;
  totalSize: number;
  chunkSize: number;
  totalChunks: number;
  receivedChunks: number[];
  metadata: Record<string, any>;
  createdAt: string;
}

function safeUploadId(raw: string): string | null {
  const cleaned = path.basename(String(raw || '').trim());
  if (!cleaned || !/^[a-zA-Z0-9_-]{6,80}$/.test(cleaned)) return null;
  return cleaned;
}

function sessionDir(uploadId: string): string {
  return path.join(config.storage.chunksDir, uploadId);
}

function manifestPath(uploadId: string): string {
  return path.join(sessionDir(uploadId), 'manifest.json');
}

function chunkFilePath(uploadId: string, index: number): string {
  return path.join(sessionDir(uploadId), `chunk_${String(index).padStart(6, '0')}.part`);
}

function readManifest(uploadId: string): ChunkedUploadManifest | null {
  const mp = manifestPath(uploadId);
  if (!fs.existsSync(mp)) return null;
  try {
    return JSON.parse(fs.readFileSync(mp, 'utf8')) as ChunkedUploadManifest;
  } catch {
    return null;
  }
}

function writeManifest(manifest: ChunkedUploadManifest): void {
  const dir = sessionDir(manifest.uploadId);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(manifestPath(manifest.uploadId), JSON.stringify(manifest, null, 2), 'utf8');
}

/**
 * Resumable Chunked 4K Upload Engine
 * Enables reliable multi-gigabyte uploads over unreliable networks with resume-after-disconnect.
 */
export class ChunkedUploadController {
  /**
   * POST /admin/media/upload/init
   * Body: { filename, totalSize, chunkSize?, totalChunks?, metadata? }
   */
  static async initUpload(req: Request, res: Response) {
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
      if (totalSize > config.storage.maxUploadBytes) {
        return res.status(413).json({ success: false, error: 'Upload exceeds maxUploadBytes limit' });
      }

      const uploadId = `upl_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
      const manifest: ChunkedUploadManifest = {
        uploadId,
        filename: path.basename(filename),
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
    } catch (err) {
      console.error('Chunked upload init error:', err);
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  }

  /**
   * PUT /admin/media/upload/:uploadId/chunk/:index
   * Accepts raw binary `application/octet-stream` chunk bytes (or JSON base64 `{ data }`).
   */
  static async uploadChunk(req: Request, res: Response) {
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
      let chunkBuffer: Buffer;
      if (Buffer.isBuffer(req.body)) {
        chunkBuffer = req.body;
      } else if (typeof req.body?.data === 'string') {
        chunkBuffer = Buffer.from(req.body.data, 'base64');
      } else if (typeof req.body === 'string') {
        chunkBuffer = Buffer.from(req.body, 'binary');
      } else {
        return res.status(400).json({
          success: false,
          error: 'Expected binary application/octet-stream chunk body'
        });
      }

      if (chunkBuffer.length === 0) {
        return res.status(400).json({ success: false, error: 'Chunk payload cannot be empty' });
      }

      const targetChunkPath = chunkFilePath(uploadId, chunkIndex);
      fs.writeFileSync(targetChunkPath, chunkBuffer);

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
    } catch (err) {
      console.error('Chunk write error:', err);
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  }

  /**
   * GET /admin/media/upload/:uploadId/status
   */
  static async getUploadStatus(req: Request, res: Response) {
    const uploadId = safeUploadId(req.params.uploadId);
    if (!uploadId) {
      return res.status(400).json({ success: false, error: 'Invalid uploadId' });
    }
    const manifest = readManifest(uploadId);
    if (!manifest) {
      return res.status(404).json({ success: false, error: 'Upload session not found' });
    }

    const receivedSet = new Set(manifest.receivedChunks);
    const missingChunks: number[] = [];
    for (let i = 0; i < manifest.totalChunks; i++) {
      if (!receivedSet.has(i)) missingChunks.push(i);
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
  static async completeUpload(req: Request, res: Response) {
    const uploadId = safeUploadId(req.params.uploadId);
    if (!uploadId) {
      return res.status(400).json({ success: false, error: 'Invalid uploadId' });
    }
    const manifest = readManifest(uploadId);
    if (!manifest) {
      return res.status(404).json({ success: false, error: 'Upload session not found' });
    }

    const receivedSet = new Set(manifest.receivedChunks);
    const missingChunks: number[] = [];
    for (let i = 0; i < manifest.totalChunks; i++) {
      if (!receivedSet.has(i) || !fs.existsSync(chunkFilePath(uploadId, i))) {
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
      [config.storage.uploadDir, config.storage.artworkDir].forEach(dir => {
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      });

      const ext = path.extname(manifest.filename).toLowerCase() || '.mp4';
      const cleanExt = ext.replace('.', '') || 'mp4';
      const base = path.basename(manifest.filename, ext)
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '_')
        .slice(0, 48) || 'media';
      const mediaId = `med_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const finalFilename = `chunked_${mediaId}_${base}${ext}`;
      const finalPath = path.join(config.storage.uploadDir, finalFilename);

      // Concatenate chunks in sequential order
      await new Promise<void>((resolve, reject) => {
        const writeStream = fs.createWriteStream(finalPath);
        writeStream.on('error', reject);
        writeStream.on('finish', resolve);

        const appendNext = (idx: number) => {
          if (idx >= manifest.totalChunks) {
            writeStream.end();
            return;
          }
          const readStream = fs.createReadStream(chunkFilePath(uploadId, idx));
          readStream.on('error', reject);
          readStream.on('end', () => appendNext(idx + 1));
          readStream.pipe(writeStream, { end: false });
        };

        appendNext(0);
      });

      const assembledSize = fs.statSync(finalPath).size;
      const meta = { ...manifest.metadata, ...(req.body?.metadata || req.body || {}) };
      const fallbackTitle = path.basename(manifest.filename, ext).replace(/[._-]+/g, ' ').trim() || 'Untitled Release';
      const title = (typeof meta.title === 'string' && meta.title.trim()) ? meta.title.trim() : fallbackTitle;

      const probe = await FFmpegService.probeMedia(finalPath).catch(() => null);
      const isAudioExt = new Set(['mp3', 'flac', 'm4a', 'aac', 'wav', 'ogg', 'opus', 'alac', 'aiff']).has(cleanExt);
      const mediaType = meta.mediaType === 'audio' || (isAudioExt && !probe?.video) ? 'audio' : 'video';

      let thumbnailPathRel: string | null = null;
      if (mediaType === 'video') {
        const autoThumbFilename = `thumb_${mediaId}.jpg`;
        const autoThumbPath = path.join(config.storage.artworkDir, autoThumbFilename);
        const seekAt = probe && probe.duration > 2 ? Math.min(10, Math.max(0.5, probe.duration * 0.15)) : 0.5;
        await FFmpegService.extractThumbnail(finalPath, seekAt, autoThumbPath).catch(() => null);
        if (fs.existsSync(autoThumbPath)) {
          thumbnailPathRel = `/player-api/media/thumbnail/${autoThumbFilename}`;
        }
      }

      let resolution = '1080p FHD';
      if (probe?.video?.width) {
        if (probe.video.width >= 7000) resolution = '8K Ultra HD';
        else if (probe.video.width >= 3400) resolution = '4K UHD';
        else if (probe.video.width >= 1800) resolution = '1080p FHD';
        else if (probe.video.width >= 1200) resolution = '720p HD';
        else resolution = `${probe.video.width}x${probe.video.height}`;
      }
      if (typeof meta.resolution === 'string' && meta.resolution.trim()) {
        resolution = meta.resolution.trim();
      }

      const vrInfo = normalizeVRMode(meta.defaultVRMode || probe?.video?.vrMode, title);
      const audioChannels = (probe?.audioTracks?.[0]?.channels || 2) >= 6 ? '5.1 Surround' : 'Stereo';
      const categories = Array.isArray(meta.categories) && meta.categories.length > 0 ? meta.categories : ['Latest Releases'];

      let persistedToDb = false;
      let itemDto: any = null;
      try {
        const db = getDbPool();
        await db.query(
          `INSERT INTO ravn_media_items
          (id, library_id, title, tagline, file_path, file_size, duration_seconds, container_format, media_type,
           video_codec, audio_codec, resolution, width, height, framerate, bitrate, hdr_format, audio_channels,
           thumbnail_url, backdrop_url, release_year, genre, category_name, overview,
           audio_languages, subtitle_languages, is_3d, vr_mode)
          VALUES (?, 'lib_purrfect_uploads', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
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
          ]
        );
        const [rows]: any = await db.query('SELECT * FROM ravn_media_items WHERE id = ?', [mediaId]);
        itemDto = rows?.[0] ? mapMediaRowToStreamItem(rows[0], req) : null;
        await CatalogBuilder.rebuildAndPersistFromDb(req);
        persistedToDb = true;
      } catch (dbErr) {
        console.warn('Chunked upload DB persistence skipped:', (dbErr as Error).message);
      }

      // Clean up temporary chunk directory
      fs.rmSync(sessionDir(uploadId), { recursive: true, force: true });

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
    } catch (err) {
      console.error('Chunked upload complete error:', err);
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  }

  /**
   * DELETE /admin/media/upload/:uploadId
   */
  static async abortUpload(req: Request, res: Response) {
    const uploadId = safeUploadId(req.params.uploadId);
    if (!uploadId) {
      return res.status(400).json({ success: false, error: 'Invalid uploadId' });
    }
    const dir = sessionDir(uploadId);
    if (!fs.existsSync(dir)) {
      return res.status(404).json({ success: false, error: 'Upload session not found' });
    }
    fs.rmSync(dir, { recursive: true, force: true });
    res.json({ success: true, uploadId, message: 'Chunked upload session aborted and cleaned up' });
  }
}
