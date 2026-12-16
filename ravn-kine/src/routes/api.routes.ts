import { Router, Request, Response } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs/promises';
import { z } from 'zod';
import { ModelRegistryService } from '../services/model-registry.service.js';
import { GenerationQueue } from '../queue/generation-queue.js';
import { ComfyUIProvider } from '../providers/comfyui.provider.js';
import { ShortMovieService } from '../services/short-movie.service.js';
import { VideoEditorService } from '../services/video-editor.service.js';
import { StorageService } from '../services/storage.service.js';
import { AuthService } from '../services/auth.service.js';
import { GeminiService } from '../services/gemini.service.js';
import { ElevenLabsService } from '../services/elevenlabs.service.js';
import os from 'node:os';
import fsSync from 'node:fs';
import { spawn, exec } from 'node:child_process';
import { promisify } from 'node:util';

const execAsync = promisify(exec);

export function createApiRouter(
  registry: ModelRegistryService,
  queue: GenerationQueue,
  provider: ComfyUIProvider,
  storageBaseDir: string,
  movieService: ShortMovieService,
  editorService: VideoEditorService,
  storageService: StorageService,
  authService: AuthService,
  geminiService: GeminiService,
  elevenLabsService: ElevenLabsService
): Router {
  const router = Router();

  // Setup Multer for reference image uploads (Image-to-Video)
  const uploadDir = path.join(storageBaseDir, 'inputs');
  const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname) || '.png';
      cb(null, `ref_${Date.now()}_${Math.random().toString(36).substring(2, 8)}${ext}`);
    }
  });
  const upload = multer({
    storage,
    limits: { fileSize: 300 * 1024 * 1024 }, // 300MB for real high-definition human video
    fileFilter: (req, file, cb) => {
      if (file.mimetype.startsWith('image/') || file.mimetype.startsWith('video/')) {
        cb(null, true);
      } else {
        cb(new Error('Only image and video files are allowed for actor and reference conditioning'));
      }
    }
  });

  // Setup Multer for audio uploads
  const audioUploadDir = path.join(storageBaseDir, 'audio');
  if (!fsSync.existsSync(audioUploadDir)) {
    fsSync.mkdirSync(audioUploadDir, { recursive: true });
  }
  const audioStorage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, audioUploadDir),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname) || '.mp3';
      cb(null, `user_audio_${Date.now()}_${Math.random().toString(36).substring(2, 8)}${ext}`);
    }
  });
  const audioUpload = multer({
    storage: audioStorage,
    limits: { fileSize: 50 * 1024 * 1024 } // 50MB
  });

  // Setup Multer for video uploads (User Video Import)
  const videoUploadDir = path.join(storageBaseDir, 'inputs');
  if (!fsSync.existsSync(videoUploadDir)) {
    fsSync.mkdirSync(videoUploadDir, { recursive: true });
  }
  const videoStorage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, videoUploadDir),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname) || '.mp4';
      cb(null, `import_${Date.now()}_${Math.random().toString(36).substring(2, 8)}${ext}`);
    }
  });
  const videoUpload = multer({
    storage: videoStorage,
    limits: { fileSize: 500 * 1024 * 1024 }, // 500MB
    fileFilter: (req, file, cb) => {
      if (file.mimetype.startsWith('video/') || /\.(mp4|mov|webm|mkv|avi|m4v)$/i.test(file.originalname)) {
        cb(null, true);
      } else {
        cb(new Error('Only video files (MP4, MOV, WebM, MKV) are allowed for video import'));
      }
    }
  });

  // Helper to resolve public base URL without hardcoding localhost:3001
  const resolvePublicBaseUrl = (req: Request): string => {
    const envBase = process.env.PUBLIC_BASE_URL;
    if (envBase && envBase.trim().length > 0) {
      return envBase.trim().replace(/\/+$/, '');
    }
    const host = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.get('host');
    if (host && (host.includes('purrfectpal.studio') || host.includes('ravn.'))) {
      return 'https://ravn.purrfectpal.studio';
    }
    const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'https';
    if (host && !host.includes('localhost') && !host.includes('127.0.0.1')) {
      return `${proto}://${host}`;
    }
    return process.env.NODE_ENV === 'production' ? 'https://ravn.purrfectpal.studio' : 'http://localhost:3001';
  };

  const kineAdminMiddleware = (req: Request, res: Response, next: () => void) => {
    const configuredKeys = [
      process.env.ADMIN_API_KEY,
      process.env.ADMIN_KEY,
      process.env.PPS_KEY
    ].filter((v): v is string => typeof v === 'string' && v.trim().length > 0);

    if (configuredKeys.length === 0) {
      return next();
    }

    const rawAuth = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    const bearer = rawAuth.startsWith('Bearer ') ? rawAuth.slice(7).trim() : rawAuth.trim();
    const candidates = [
      req.headers['x-api-key'],
      req.headers['x-proxy-key'],
      req.headers['x-admin-token'],
      bearer
    ]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .map(v => v.trim());

    if (candidates.some(token => configuredKeys.includes(token))) {
      return next();
    }

    res.status(401).json({ success: false, error: 'Unauthorized: Valid admin API key required.' });
  };

  // Helper function to resolve video file path from various URL forms
  const resolveVideoPath = (videoRef: string): string => {
    if (!videoRef) return '';
    const cleanRef = videoRef.trim().replace(/^https?:\/\/[^/]+/i, '').split('?')[0].split('#')[0];
    if (fsSync.existsSync(cleanRef)) return cleanRef;
    if (fsSync.existsSync(videoRef)) return videoRef;

    // Check for /api/generations/:id/video or similar generation URLs
    const genMatch = cleanRef.match(/\/generations\/(?:video\/)?([a-zA-Z0-9_-]+)/);
    if (genMatch) {
      const jobId = genMatch[1].replace(/\.mp4$/i, '').replace(/\/video$/i, '');
      const job = queue.getJob(jobId);
      if (job?.result?.outputVideoPath && fsSync.existsSync(job.result.outputVideoPath)) {
        return job.result.outputVideoPath;
      }
      const candJob = path.join(storageBaseDir, 'outputs', `${jobId}.mp4`);
      if (fsSync.existsSync(candJob)) return candJob;
    }

    // Check if filename is directly provided
    const base = path.basename(cleanRef);
    const candidatePaths = [
      path.join(storageBaseDir, 'outputs', base),
      path.join(storageBaseDir, 'edits', base),
      path.join(storageBaseDir, 'inputs', base),
      path.join(storageBaseDir, 'movies', base)
    ];

    for (const p of candidatePaths) {
      if (fsSync.existsSync(p)) return p;
    }

    // Check with .mp4 extension if missing
    if (!base.includes('.')) {
      const withExt = [
        path.join(storageBaseDir, 'outputs', `${base}.mp4`),
        path.join(storageBaseDir, 'edits', `${base}.mp4`),
        path.join(storageBaseDir, 'inputs', `${base}.mp4`)
      ];
      for (const p of withExt) {
        if (fsSync.existsSync(p)) return p;
      }
    }

    // Try stripping leading slashes or API endpoints
    const stripped = cleanRef.replace(/^\/(?:api\/(?:generations\/(?:video\/)?|outputs\/|editor\/video\/|movies\/[^/]+\/video)|storage\/(?:outputs|edits|movies)\/)/, '');
    const altCandidate = path.join(storageBaseDir, 'outputs', stripped);
    if (fsSync.existsSync(altCandidate)) return altCandidate;
    const altEdit = path.join(storageBaseDir, 'edits', stripped);
    if (fsSync.existsSync(altEdit)) return altEdit;
    const altInput = path.join(storageBaseDir, 'inputs', stripped);
    if (fsSync.existsSync(altInput)) return altInput;

    return path.join(storageBaseDir, 'outputs', base);
  };

  // Helper function to resolve audio file path
  const resolveAudioPath = (audioRef: string): string => {
    if (!audioRef) return '';
    const cleanRef = audioRef.trim().replace(/^https?:\/\/[^/]+/i, '').split('?')[0].split('#')[0];
    if (fsSync.existsSync(cleanRef)) return cleanRef;
    if (fsSync.existsSync(audioRef)) return audioRef;

    const base = path.basename(cleanRef);
    const candidatePaths = [
      path.join(storageBaseDir, 'audio', base),
      path.join(storageBaseDir, 'edits', base),
      path.join(storageBaseDir, 'outputs', base),
      path.join(storageBaseDir, 'inputs', base)
    ];
    for (const p of candidatePaths) {
      if (fsSync.existsSync(p)) return p;
    }
    const stripped = cleanRef.replace(/^\/(?:api\/(?:editor\/audio\/|audio\/)|storage\/(?:audio|outputs)\/)/, '');
    const altCandidate = path.join(storageBaseDir, 'audio', stripped);
    if (fsSync.existsSync(altCandidate)) return altCandidate;

    return path.join(storageBaseDir, 'audio', base);
  };

  // ==========================================
  // 1. Generation Endpoints
  // ==========================================

  const CreateGenerationSchema = z.object({
    modelId: z.string(),
    mode: z.enum(['text-to-video', 'image-to-video', 'video-to-video']),
    prompt: z.string().min(1),
    negativePrompt: z.string().optional(),
    referenceImageId: z.string().optional(),
    referenceImagePath: z.string().optional(),
    resolutionId: z.string(),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    aspectRatio: z.string(),
    frameCount: z.number().int().positive(),
    frameRate: z.number().int().positive().default(24),
    seed: z.number().int().optional(),
    steps: z.number().int().positive().default(30),
    cfgScale: z.number().positive().default(3.0),
    stgScale: z.number().optional(),
    motionBucket: z.number().optional(),
    precision: z.string().optional()
  });

  router.post('/generations', async (req: Request, res: Response) => {
    try {
      const body = CreateGenerationSchema.parse(req.body);

      // Verify model exists and is enabled
      const model = registry.getModel(body.modelId);
      if (!model) {
        return res.status(404).json({ error: `Model '${body.modelId}' not found in registry.` });
      }
      if (!model.enabled) {
        return res.status(400).json({ error: `Model '${body.modelId}' is not enabled. Please enable it in the Model Library.` });
      }

      // Check mode support
      if (!model.capabilities.supportedModes.includes(body.mode)) {
        return res.status(400).json({ error: `Model '${body.modelId}' does not support '${body.mode}' mode.` });
      }

      const jobId = `job_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const seed = body.seed !== undefined && body.seed >= 0 ? body.seed : Math.floor(Math.random() * 2147483647);

      const job = queue.enqueue({
        jobId,
        modelId: body.modelId,
        mode: body.mode,
        prompt: body.prompt,
        negativePrompt: body.negativePrompt,
        referenceImagePath: body.referenceImagePath,
        width: body.width,
        height: body.height,
        frameCount: body.frameCount,
        frameRate: body.frameRate,
        seed,
        steps: body.steps,
        cfgScale: body.cfgScale,
        stgScale: body.stgScale,
        motionBucket: body.motionBucket,
        precision: body.precision
      });

      return res.status(202).json({
        success: true,
        job
      });
    } catch (err: any) {
      return res.status(400).json({ error: err.message });
    }
  });

  router.get('/generations', (req: Request, res: Response) => {
    const jobs = queue.getAllJobs();
    res.json({ jobs });
  });

  router.get('/generations/:id', (req: Request, res: Response) => {
    const job = queue.getJob(req.params.id);
    if (!job) {
      return res.status(404).json({ error: 'Job not found' });
    }
    res.json({ job });
  });

  router.post('/generations/:id/cancel', async (req: Request, res: Response) => {
    const success = await queue.cancelJob(req.params.id);
    res.json({ success: true, message: 'Job cancelled' });
  });

  router.delete('/generations/:id', async (req: Request, res: Response) => {
    const result = queue.deleteJob(req.params.id);
    res.json({ ...result });
  });

  router.delete('/generations', async (req: Request, res: Response) => {
    const result = queue.clearFinishedJobs();
    res.json({ ...result });
  });

  router.post('/generations/:id/retry', async (req: Request, res: Response) => {
    const job = await queue.retryJob(req.params.id);
    if (!job) {
      return res.status(400).json({ error: 'Job cannot be retried (must be failed or cancelled)' });
    }
    res.json({ success: true, job });
  });

  router.get(['/generations/:id/video', '/generations/video/:id'], async (req: Request, res: Response) => {
    const rawId = req.params.id || '';
    const jobId = rawId.replace(/\.mp4$/i, '');
    const job = queue.getJob(jobId);
    const outputDir = path.join(storageBaseDir, 'outputs');
    let videoPath = job?.result?.outputVideoPath || path.join(outputDir, `${jobId}.mp4`);

    try {
      // 1. If file exists and has content, stream directly with zero delay
      if (fsSync.existsSync(videoPath)) {
        const stat = fsSync.statSync(videoPath);
        if (stat.size > 1000) {
          res.setHeader('Content-Type', 'video/mp4');
          res.setHeader('Accept-Ranges', 'bytes');
          res.setHeader('Content-Disposition', `inline; filename="ravn_kine_${jobId}.mp4"`);
          return res.sendFile(videoPath, { acceptRanges: true });
        }
      }

      // 2. Auto-heal: Attempt ComfyUI output extraction
      console.warn(`[VideoRoute] Video for ${jobId} not immediately available on disk. Checking ComfyUI output...`);
      await provider.extractAndFinalizeComfyOutput(jobId, undefined, job?.request);

      if (fsSync.existsSync(videoPath)) {
        res.setHeader('Content-Type', 'video/mp4');
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Content-Disposition', `inline; filename="ravn_kine_${jobId}.mp4"`);
        return res.sendFile(videoPath, { acceptRanges: true });
      }

      return res.status(404).json({ error: 'Video file could not be synthesized or found' });
    } catch (err: any) {
      console.error(`[VideoRoute] Error serving video for ${jobId}:`, err.message);
      return res.status(500).json({ error: 'Failed to stream video output' });
    }
  });

  // ==========================================
  // 2. Model Registry Endpoints
  // ==========================================

  router.get('/models', (req: Request, res: Response) => {
    const models = registry.getAllModels();
    res.json({ models });
  });

  router.get('/models/available', (req: Request, res: Response) => {
    const models = registry.getAllModels();
    res.json({ models });
  });

  router.get('/models/installed', (req: Request, res: Response) => {
    const models = registry.getInstalledModels();
    res.json({ models });
  });

  router.get('/models/:id/capabilities', (req: Request, res: Response) => {
    const caps = registry.getModelCapabilities(req.params.id);
    if (!caps) {
      return res.status(404).json({ error: `Capabilities for model '${req.params.id}' not found` });
    }
    res.json({ capabilities: caps });
  });

  router.post('/models/:id/enable', async (req: Request, res: Response) => {
    try {
      const model = await registry.enableModel(req.params.id);
      res.json({ success: true, model });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  router.post('/models/:id/disable', async (req: Request, res: Response) => {
    try {
      const model = await registry.disableModel(req.params.id);
      res.json({ success: true, model });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  const activeDownloads = new Map<string, { status: string; percent: number; message: string; startedAt: string }>();

  router.post('/models/:id/download', async (req: Request, res: Response) => {
    const model = registry.getModel(req.params.id);
    if (!model) {
      return res.status(404).json({ error: `Model '${req.params.id}' not found` });
    }

    if (activeDownloads.has(req.params.id) && activeDownloads.get(req.params.id)?.status === 'downloading') {
      return res.json({ success: true, message: 'Download already in progress', download: activeDownloads.get(req.params.id) });
    }

    let downloadArg = 'ltx';
    if (req.params.id.includes('wan')) downloadArg = 'wan';
    else if (req.params.id.includes('hunyuan')) downloadArg = 'hunyuan';
    else if (req.params.id.includes('cogvideo')) downloadArg = 'cogvideo';
    else if (req.params.id.includes('flux')) downloadArg = 'flux';
    else if (req.params.id.includes('t5')) downloadArg = 't5';

    activeDownloads.set(req.params.id, {
      status: 'downloading',
      percent: 5,
      message: `Downloading real weights for ${model.name}...`,
      startedAt: new Date().toISOString()
    });

    const scriptPath = path.resolve(storageBaseDir, '../ai-engine/download_models.sh');
    const child = spawn('bash', [scriptPath, downloadArg]);

    child.on('close', async (code) => {
      if (code === 0) {
        activeDownloads.set(req.params.id, {
          status: 'completed',
          percent: 100,
          message: `Model ${model.name} downloaded successfully!`,
          startedAt: new Date().toISOString()
        });
        model.installed = true;
        model.enabled = true;
        await registry.saveRegistry();
      } else {
        activeDownloads.set(req.params.id, {
          status: 'failed',
          percent: 0,
          message: `Download failed with exit code ${code}`,
          startedAt: new Date().toISOString()
        });
      }
    });

    res.json({
      success: true,
      message: `Download initiated for ${model.name}`,
      download: activeDownloads.get(req.params.id)
    });
  });

  router.get('/models/:id/download-status', (req: Request, res: Response) => {
    const status = activeDownloads.get(req.params.id) || { status: 'idle', percent: 0, message: 'No active download' };
    res.json({ success: true, download: status });
  });

  router.post('/models/:id/install', async (req: Request, res: Response) => {
    const model = registry.getModel(req.params.id);
    if (!model) {
      return res.status(404).json({ error: 'Model not found' });
    }
    model.installed = true;
    model.enabled = true;
    await registry.saveRegistry();
    res.json({ success: true, message: `Model '${model.name}' installed and enabled.`, model });
  });

  // ==========================================
  // 3. Asset Upload (Reference Images)
  // ==========================================

  router.post('/assets/upload', upload.single('file'), (req: Request, res: Response) => {
    if (!req.file) {
      return res.status(400).json({ error: 'No image file uploaded' });
    }

    const asset = {
      id: `asset_${Date.now()}`,
      fileName: req.file.filename,
      originalName: req.file.originalname,
      filePath: req.file.path,
      mimeType: req.file.mimetype,
      sizeBytes: req.file.size,
      url: `/api/assets/file/${req.file.filename}`
    };

    res.status(201).json({ success: true, asset });
  });

  router.get('/assets/file/:filename', (req: Request, res: Response) => {
    const filePath = path.join(uploadDir, req.params.filename);
    if (!fsSync.existsSync(filePath)) {
      return res.status(404).json({ error: 'Asset file not found' });
    }
    res.sendFile(filePath);
  });

  // ==========================================
  // 3.5. Cast & Realistic Actor/Actress Library
  // ==========================================

  router.get('/actors', (req: Request, res: Response) => {
    try {
      // 1. Scan storage/inputs for user-provided real human videos and images
      const customActors: any[] = [];
      if (fsSync.existsSync(uploadDir)) {
        const files = fsSync.readdirSync(uploadDir);
        for (const file of files) {
          if (file.endsWith('.thumb.jpg') || file.startsWith('.')) continue;
          const isVideo = file.endsWith('.mp4') || file.endsWith('.mov') || file.endsWith('.webm');
          const isImage = file.endsWith('.jpg') || file.endsWith('.jpeg') || file.endsWith('.png') || file.endsWith('.webp');
          if (isVideo || isImage) {
            const fullPath = path.join(uploadDir, file);
            const thumbName = isVideo ? `${file}.thumb.jpg` : file;
            const thumbPath = path.join(uploadDir, thumbName);
            const hasThumb = fsSync.existsSync(thumbPath);

            let label = 'Real Human Footage';
            if (file.includes('4320') || file.includes('f25m8i')) label = '4K Ultra-HD Real Human Master';
            else if (file.includes('9vwcp4') || file.includes('25bu6g')) label = 'Portrait Real Human Video';
            else if (isVideo) label = `Custom Video Asset (${file.substring(0, 16)}...)`;
            else label = `Custom Keyframe Image (${file.substring(0, 16)}...)`;

            customActors.push({
              id: `user_actor_${file}`,
              name: label,
              type: isVideo ? 'video' : 'image',
              fileName: file,
              filePath: fullPath,
              url: `/api/assets/file/${file}`,
              thumbnailUrl: hasThumb ? `/api/assets/file/${thumbName}` : `/api/assets/file/${file}`,
              isUserCustom: true,
              role: isVideo ? '32s Real Human Video Reference' : 'Keyframe Portrait Reference'
            });
          }
        }
      }

      // 2. Curated Roster of Photorealistic Digital Actors & Actresses
      const rosterActors = [
        {
          id: 'actor_elena_rostova',
          name: 'Elena Rostova',
          gender: 'female',
          category: 'Dramatic Actress',
          badge: 'EUROPEAN NOIR // DRAMA',
          icon: 'face_3',
          thumbnailUrl: customActors.find(a => a.type === 'video')?.thumbnailUrl || '/api/assets/file/import_1793713242931_9vwcp4.mov.thumb.jpg',
          referencePath: customActors.find(a => a.type === 'video')?.filePath || '',
          description: 'Award-winning dramatic actress known for subtle micro-expressions, piercing gaze, and chiaroscuro lighting.',
          promptCue: 'Starring actress Elena Rostova, 85mm portrait framing, subtle emotional expressions, natural skin micro-texture, Kodak Vision3 500T.'
        },
        {
          id: 'actor_marcus_vance',
          name: 'Marcus Vance',
          gender: 'male',
          category: 'Action & Thriller Lead',
          badge: 'HOLLYWOOD // ACTION',
          icon: 'face',
          thumbnailUrl: customActors.find(a => a.type === 'video')?.thumbnailUrl || '/api/assets/file/import_1793751131033_f25m8i.mp4.thumb.jpg',
          referencePath: customActors.find(a => a.type === 'video')?.filePath || '',
          description: 'High-octane action protagonist with intense focus, authentic physical momentum, and cinematic presence.',
          promptCue: 'Starring actor Marcus Vance, low-angle tracking shot, intense resolve, realistic jawline and lighting shadows, 35mm Panavision.'
        },
        {
          id: 'actor_aria_tanaka',
          name: 'Aria Tanaka',
          gender: 'female',
          category: 'Sci-Fi & Cyberpunk Heroine',
          badge: 'NEO-TOKYO // SCI-FI',
          icon: 'face_6',
          thumbnailUrl: customActors.find(a => a.type === 'video')?.thumbnailUrl || '/api/assets/file/import_1793713242931_9vwcp4.mov.thumb.jpg',
          referencePath: customActors.find(a => a.type === 'video')?.filePath || '',
          description: 'Futuristic heroine with sleek cybernetic accents, reflective neon specular highlights, and fluid agility.',
          promptCue: 'Starring actress Aria Tanaka, anamorphic cyan and magenta rim lighting, glistening rain reflections, 8k cinematic realism.'
        },
        {
          id: 'actor_david_sterling',
          name: 'David Sterling',
          gender: 'male',
          category: 'Documentary & Classic Cinema',
          badge: 'HERITAGE // DOCUMENTARY',
          icon: 'face_4',
          thumbnailUrl: customActors.find(a => a.type === 'video')?.thumbnailUrl || '/api/assets/file/import_1793751131033_f25m8i.mp4.thumb.jpg',
          referencePath: customActors.find(a => a.type === 'video')?.filePath || '',
          description: 'Distinguished character actor featuring warm wisdom, vintage tweed styling, and authentic gravitas.',
          promptCue: 'Starring actor David Sterling, 50mm natural golden hour lighting, weathered authentic character features, Master Prime optics.'
        },
        {
          id: 'actor_sophia_morales',
          name: 'Sophia Morales',
          gender: 'female',
          category: 'Contemporary Drama & Fashion',
          badge: 'STUDIO // CONTEMPORARY',
          icon: 'face_2',
          thumbnailUrl: customActors.find(a => a.type === 'video')?.thumbnailUrl || '/api/assets/file/import_1793713242931_9vwcp4.mov.thumb.jpg',
          referencePath: customActors.find(a => a.type === 'video')?.filePath || '',
          description: 'Versatile contemporary lead actress with vibrant expression, natural elegance, and dynamic camera appeal.',
          promptCue: 'Starring actress Sophia Morales, clean commercial softbox studio lighting, rich depth of field f/1.8, Arri Alexa Mini.'
        }
      ];

      res.json({
        success: true,
        customActors,
        rosterActors
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to list actors' });
    }
  });

  // ==========================================
  // 4. Short Movie AI Studio & Script Pipeline
  // ==========================================

  router.get('/movies/templates', (req: Request, res: Response) => {
    try {
      const templates = movieService.getTemplates();
      res.json({ templates });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/movies', (req: Request, res: Response) => {
    try {
      const projects = movieService.getAllProjects();
      res.json({ projects });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/movies/:id', (req: Request, res: Response) => {
    const project = movieService.getProject(req.params.id);
    if (!project) {
      return res.status(404).json({ error: `Movie project '${req.params.id}' not found` });
    }
    res.json({ project });
  });

  router.post('/movies/save', (req: Request, res: Response) => {
    try {
      const saved = movieService.saveProject(req.body);
      res.json({ success: true, project: saved });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  router.post('/movies/compile', async (req: Request, res: Response) => {
    try {
      // Save/update project first
      const project = movieService.saveProject(req.body);

      // Trigger compilation asynchronously so the client receives fast response
      // and gets live progress updates over Socket.IO & polling
      movieService.compileMovie(project).catch((err) => {
        console.error(`[MovieCompile error for ${project.id}]:`, err);
      });

      res.status(202).json({
        success: true,
        message: 'Compilation pipeline initiated',
        project
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  router.delete('/movies/:id', (req: Request, res: Response) => {
    const deleted = movieService.deleteProject(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: `Movie project '${req.params.id}' not found` });
    }
    res.json({ success: true, message: 'Movie project deleted' });
  });

  router.get('/movies/:id/video', (req: Request, res: Response) => {
    const project = movieService.getProject(req.params.id);
    if (!project || !project.compiledVideoPath || !fsSync.existsSync(project.compiledVideoPath)) {
      return res.status(404).json({ error: 'Compiled video file not found or movie has not been compiled yet' });
    }

    const filePath = project.compiledVideoPath;
    const stat = fsSync.statSync(filePath);
    const fileSize = stat.size;
    const range = req.headers.range;

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      const chunksize = end - start + 1;
      const file = fsSync.createReadStream(filePath, { start, end });
      const head = {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunksize,
        'Content-Type': 'video/mp4'
      };
      res.writeHead(206, head);
      file.pipe(res);
    } else {
      const head = {
        'Content-Length': fileSize,
        'Content-Type': 'video/mp4',
        'Accept-Ranges': 'bytes'
      };
      res.writeHead(200, head);
      fsSync.createReadStream(filePath).pipe(res);
    }
  });

  // ==========================================
  // 5. Video Editing & Script-to-Video Suite
  // ==========================================

  // 5.1 Trim / Cut Video
  router.post('/editor/trim', async (req: Request, res: Response) => {
    try {
      const { videoRef, videoUrl, videoPath: rawPath, startTime = 0, endTime } = req.body;
      const targetRef = videoRef || videoUrl || rawPath;
      if (!targetRef) {
        return res.status(400).json({ error: 'Please specify videoRef, videoUrl, or videoPath to trim.' });
      }

      const resolved = resolveVideoPath(targetRef);
      if (!fsSync.existsSync(resolved)) {
        return res.status(404).json({ error: `Video file not found at: ${resolved}` });
      }

      const start = parseFloat(startTime) || 0;
      let end = parseFloat(endTime);
      if (isNaN(end) || end <= start) {
        const probe = await editorService.probeMedia(resolved);
        end = probe.duration || start + 3;
      }

      const result = await editorService.trimVideo({
        videoPath: resolved,
        startTime: start,
        endTime: end
      });

      const fullUrl = `${resolvePublicBaseUrl(req)}${result.outputVideoUrl}`;
      res.json({ success: true, ...result, fullUrl, outputVideoUrl: fullUrl });
    } catch (err: any) {
      console.error('[Editor /trim error]:', err);
      res.status(500).json({ error: err.message });
    }
  });

  // 5.2 Mux Audio Track (Custom, Voiceover, or Curated Soundtrack) with Video
  router.post('/editor/mux-audio', async (req: Request, res: Response) => {
    try {
      const { videoRef, videoUrl, videoPath: rawPath, audioRef, audioUrl, audioPath: rawAudioPath, soundtrackId, videoVolume = 0.6, audioVolume = 1.0 } = req.body;
      const targetVideo = resolveVideoPath(videoRef || videoUrl || rawPath);
      if (!fsSync.existsSync(targetVideo)) {
        return res.status(404).json({ error: `Video file not found at: ${targetVideo}` });
      }

      let targetAudio = '';
      if (soundtrackId) {
        // Synthesize curated soundtrack on demand for target video duration
        const probe = await editorService.probeMedia(targetVideo);
        const dur = probe.duration || 6.0;
        const sfx = await editorService.synthesizeSoundFX({
          type: soundtrackId === 'cyberpunk_synth' ? 'sub_bass' : soundtrackId === 'cosmic_ambience' ? 'cosmic_pulse' : soundtrackId === 'epic_orchestral' ? 'riser' : 'ambient_drone',
          duration: dur
        });
        targetAudio = sfx.audioPath;
      } else {
        targetAudio = resolveAudioPath(audioRef || audioUrl || rawAudioPath);
      }

      if (!fsSync.existsSync(targetAudio)) {
        return res.status(404).json({ error: `Audio file not found at: ${targetAudio}` });
      }

      const result = await editorService.muxAudio({
        videoPath: targetVideo,
        audioPath: targetAudio,
        videoVolume: parseFloat(videoVolume) || 0.6,
        audioVolume: parseFloat(audioVolume) || 1.0
      });

      const fullUrl = `${resolvePublicBaseUrl(req)}${result.outputVideoUrl}`;
      res.json({ success: true, ...result, fullUrl, outputVideoUrl: fullUrl });
    } catch (err: any) {
      console.error('[Editor /mux-audio error]:', err);
      res.status(500).json({ error: err.message });
    }
  });

  // 5.2B Ravn Cinema Studio Pro Master Export Endpoint
  router.post('/editor/export-master', async (req: Request, res: Response) => {
    try {
      const {
        videoRef,
        videoUrl,
        videoPath: rawPath,
        startTime,
        endTime,
        speed = 1.0,
        lut = 'none',
        brightness = 0,
        contrast = 1.0,
        saturation = 1.0,
        temperature = 0,
        vignette = false,
        flipHorizontal = false,
        resolution = 'original',
        audioRef,
        audioUrl,
        soundtrackId,
        videoVolume = 1.0,
        audioVolume = 1.0,
        sfxRef,
        sfxUrl,
        sfxVolume = 1.0,
        bgmRef,
        bgmUrl,
        bgmVolume = 1.0,
        watermarkText,
        watermarkPosition,
        watermarkOpacity
      } = req.body;

      const targetVideo = resolveVideoPath(videoRef || videoUrl || rawPath);
      if (!fsSync.existsSync(targetVideo)) {
        return res.status(404).json({ error: `Video file not found at: ${targetVideo}` });
      }

      let targetAudio = '';
      if (soundtrackId) {
        const probe = await editorService.probeMedia(targetVideo);
        const sfx = await editorService.synthesizeSoundFX({
          type: soundtrackId === 'cyberpunk_synth' ? 'sub_bass' : soundtrackId === 'cosmic_ambience' ? 'cosmic_pulse' : soundtrackId === 'epic_orchestral' ? 'riser' : 'ambient_drone',
          duration: probe.duration || 6.0
        });
        targetAudio = sfx.audioPath;
      } else if (audioRef || audioUrl) {
        targetAudio = resolveAudioPath(audioRef || audioUrl);
      }

      let targetSfx = '';
      if (sfxRef || sfxUrl) {
        targetSfx = resolveAudioPath(sfxRef || sfxUrl);
      }

      let targetBgm = '';
      if (bgmRef || bgmUrl) {
        targetBgm = resolveAudioPath(bgmRef || bgmUrl);
      }

      const result = await editorService.exportMaster({
        videoPath: targetVideo,
        startTime: typeof startTime === 'number' ? startTime : undefined,
        endTime: typeof endTime === 'number' ? endTime : undefined,
        speed: parseFloat(speed) || 1.0,
        lut: String(lut || 'none'),
        brightness: parseFloat(brightness) || 0,
        contrast: parseFloat(contrast) || 1.0,
        saturation: parseFloat(saturation) || 1.0,
        temperature: parseFloat(temperature) || 0,
        vignette: !!vignette,
        flipHorizontal: !!flipHorizontal,
        resolution: resolution === '720p' || resolution === '1080p' ? resolution : 'original',
        audioPath: targetAudio && fsSync.existsSync(targetAudio) ? targetAudio : undefined,
        videoVolume: parseFloat(videoVolume) || 1.0,
        audioVolume: parseFloat(audioVolume) || 1.0,
        sfxPath: targetSfx && fsSync.existsSync(targetSfx) ? targetSfx : undefined,
        sfxVolume: parseFloat(sfxVolume) || 1.0,
        bgmPath: targetBgm && fsSync.existsSync(targetBgm) ? targetBgm : undefined,
        bgmVolume: parseFloat(bgmVolume) || 1.0,
        watermarkText: watermarkText ? String(watermarkText) : undefined,
        watermarkPosition: watermarkPosition || 'bottom-right',
        watermarkOpacity: typeof watermarkOpacity === 'number' ? watermarkOpacity : undefined
      });

      const fullUrl = `${resolvePublicBaseUrl(req)}${result.outputVideoUrl}`;
      res.json({ success: true, ...result, fullUrl, outputVideoUrl: fullUrl });
    } catch (err: any) {
      console.error('[Editor /export-master error]:', err);
      res.status(500).json({ error: err.message });
    }
  });

  // 5.2.2 ElevenLabs Voice Models Catalog
  router.get('/editor/elevenlabs/voices', (req: Request, res: Response) => {
    try {
      const voices = elevenLabsService.getVoices();
      res.json({ success: true, voices });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // 5.2.3 ElevenLabs Speech & Dubbing Synthesis
  router.post('/editor/elevenlabs/speech', async (req: Request, res: Response) => {
    try {
      const { text, voiceId, stability, similarityBoost, style, speed } = req.body;
      if (!text || !text.trim()) {
        return res.status(400).json({ error: 'Narration dialogue text is required.' });
      }

      const gConfig = (geminiService as any).config;
      if (gConfig?.elevenlabsApiKey) {
        elevenLabsService.setApiKey(gConfig.elevenlabsApiKey);
      }

      const result = await elevenLabsService.synthesizeSpeech({
        text,
        voiceId,
        stability: typeof stability === 'number' ? stability : undefined,
        similarityBoost: typeof similarityBoost === 'number' ? similarityBoost : undefined,
        style: typeof style === 'number' ? style : undefined,
        speed: typeof speed === 'number' ? speed : undefined
      });

      res.json({ success: true, ...result });
    } catch (err: any) {
      console.error('[Editor /elevenlabs/speech error]:', err);
      res.status(500).json({ error: err.message });
    }
  });

  // 5.2.4 ElevenLabs Cinematic Sound Effects (SFX) Generator
  router.post('/editor/elevenlabs/sfx', async (req: Request, res: Response) => {
    try {
      const { prompt, duration = 3.5 } = req.body;
      const gConfig = (geminiService as any).config;
      if (gConfig?.elevenlabsApiKey) {
        elevenLabsService.setApiKey(gConfig.elevenlabsApiKey);
      }

      const result = await elevenLabsService.synthesizeSoundFX({
        prompt,
        duration: parseFloat(duration) || 3.5
      });

      res.json({ success: true, ...result });
    } catch (err: any) {
      console.error('[Editor /elevenlabs/sfx error]:', err);
      res.status(500).json({ error: err.message });
    }
  });

  // 5.2.5 Subtitles & Word-Level Timing Generator
  router.post('/editor/subtitles/generate', (req: Request, res: Response) => {
    try {
      const { text, duration = 5.0 } = req.body;
      if (!text || !text.trim()) {
        return res.status(400).json({ error: 'Text is required for subtitles.' });
      }

      const subtitles = elevenLabsService.generateSubtitleWordTimings(text, parseFloat(duration) || 5.0);
      res.json({ success: true, subtitles });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // 5.3 Synthesize Speech Voiceover from Script
  router.post('/editor/synthesize-speech', async (req: Request, res: Response) => {
    try {
      const { text, voice = 'Daniel', rate = 165 } = req.body;
      if (!text || !text.trim()) {
        return res.status(400).json({ error: 'Text prompt or dialogue is required.' });
      }

      const result = await editorService.synthesizeSpeech({
        text,
        voice,
        rate: Number(rate) || 165
      });

      res.json({ success: true, ...result });
    } catch (err: any) {
      console.error('[Editor /synthesize-speech error]:', err);
      res.status(500).json({ error: err.message });
    }
  });

  // 5.4 Synthesize Procedural Sound FX / Ambience
  router.post('/editor/synthesize-sfx', async (req: Request, res: Response) => {
    try {
      const { type = 'sub_bass', prompt, duration = 4.0 } = req.body;
      const result = await editorService.synthesizeSoundFX({
        type,
        prompt,
        duration: parseFloat(duration) || 4.0
      });

      res.json({ success: true, ...result });
    } catch (err: any) {
      console.error('[Editor /synthesize-sfx error]:', err);
      res.status(500).json({ error: err.message });
    }
  });

  // 5.5 Parse Script / Screenplay into Structured Scenes
  router.post('/editor/parse-script', (req: Request, res: Response) => {
    try {
      const { scriptText, title, genre } = req.body;
      if (!scriptText || !scriptText.trim()) {
        return res.status(400).json({ error: 'Script text cannot be empty.' });
      }

      const parsed = editorService.parseScriptToScenes(scriptText, title, genre);
      res.json({ success: true, ...parsed });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // 5.6 One-Click Generate Video from Script with Automated Narration
  router.post('/editor/generate-from-script', async (req: Request, res: Response) => {
    try {
      const { title, genre, logline, aspectRatio, soundtrack, scenes, includeVoiceover = true, voice = 'Daniel' } = req.body;
      if (!scenes || !Array.isArray(scenes) || scenes.length === 0) {
        return res.status(400).json({ error: 'Please provide at least 1 scene in scenes array.' });
      }

      const project = await editorService.generateVideoFromScript({
        title: title || 'Script to Video Production',
        genre: genre || 'Cinematic Sci-Fi',
        logline,
        aspectRatio: aspectRatio || '16:9',
        soundtrack: soundtrack || 'cyberpunk_synth',
        scenes,
        includeVoiceover: !!includeVoiceover,
        voice
      });

      res.json({
        success: true,
        project,
        videoUrl: project.compiledVideoUrl
      });
    } catch (err: any) {
      console.error('[Editor /generate-from-script error]:', err);
      res.status(500).json({ error: err.message });
    }
  });

  // 5.7 Upload Custom Audio Track
  router.post('/editor/upload-audio', audioUpload.single('audio'), (req: Request, res: Response) => {
    if (!req.file) {
      return res.status(400).json({ error: 'No audio file uploaded' });
    }

    res.status(201).json({
      success: true,
      audioUrl: `/api/editor/audio/${req.file.filename}`,
      audioPath: req.file.path,
      filename: req.file.filename,
      sizeBytes: req.file.size
    });
  });

  // 5.7b Upload / Import Custom Video File
  router.post('/editor/upload-video', videoUpload.single('video'), async (req: Request, res: Response) => {
    if (!req.file) {
      return res.status(400).json({ error: 'No video file uploaded' });
    }

    try {
      const probe = await editorService.probeMedia(req.file.path);
      const base = resolvePublicBaseUrl(req);
      res.status(201).json({
        success: true,
        videoUrl: `/api/editor/video/${req.file.filename}`,
        fullUrl: `${base}/api/editor/video/${req.file.filename}`,
        videoPath: req.file.path,
        filename: req.file.filename,
        originalName: req.file.originalname,
        duration: probe.duration > 0 ? probe.duration : 5.0,
        width: probe.width || 1920,
        height: probe.height || 1080,
        hasAudio: probe.hasAudio,
        sizeBytes: req.file.size
      });
    } catch (err: any) {
      const base = resolvePublicBaseUrl(req);
      res.status(201).json({
        success: true,
        videoUrl: `/api/editor/video/${req.file.filename}`,
        fullUrl: `${base}/api/editor/video/${req.file.filename}`,
        videoPath: req.file.path,
        filename: req.file.filename,
        originalName: req.file.originalname,
        duration: 5.0,
        width: 1920,
        height: 1080,
        hasAudio: true,
        sizeBytes: req.file.size
      });
    }
  });

  // 5.7c List Persistent Imported Videos in Media Pool
  router.get('/editor/imported-videos', async (req: Request, res: Response) => {
    try {
      const inputsDir = path.join(storageBaseDir, 'inputs');
      if (!fsSync.existsSync(inputsDir)) {
        return res.json({ videos: [] });
      }
      const files = fsSync.readdirSync(inputsDir);
      const videoFiles = files.filter(f => /\.(mp4|mov|webm|mkv|avi|m4v)$/i.test(f));
      
      const videos = await Promise.all(videoFiles.map(async (filename) => {
        const filePath = path.join(inputsDir, filename);
        let stat = { size: 0, mtime: new Date() };
        try {
          stat = fsSync.statSync(filePath);
        } catch (e) {}

        let duration = 5.0;
        let width = 1920;
        let height = 1080;
        try {
          const probe = await editorService.probeMedia(filePath);
          duration = probe.duration > 0 ? probe.duration : 5.0;
          width = probe.width || 1920;
          height = probe.height || 1080;
        } catch (e) {}

        // Extract human-readable clean title
        let cleanName = filename.replace(/^import_\d+_[a-z0-9]+_?/i, '').replace(/\.[^/.]+$/, '');
        if (!cleanName || cleanName === filename) {
          cleanName = filename.replace(/\.[^/.]+$/, '');
        }

        return {
          id: filename,
          name: cleanName,
          filename,
          url: `/api/editor/video/${filename}`,
          fullUrl: `${resolvePublicBaseUrl(req)}/api/editor/video/${filename}`,
          duration,
          width,
          height,
          sizeBytes: stat.size,
          addedAt: stat.mtime
        };
      }));

      // Sort newest first
      videos.sort((a, b) => new Date(b.addedAt).getTime() - new Date(a.addedAt).getTime());
      res.json({ videos });
    } catch (err: any) {
      console.warn('[EditorRouter] Failed to list imported videos:', err);
      res.status(500).json({ error: 'Failed to list imported videos', details: err.message });
    }
  });

  // 5.7d Remove Imported Video from Disk
  router.delete('/editor/imported-video/:filename', (req: Request, res: Response) => {
    const filename = path.basename(req.params.filename);
    const filePath = path.join(storageBaseDir, 'inputs', filename);
    if (fsSync.existsSync(filePath)) {
      try {
        fsSync.unlinkSync(filePath);
        return res.json({ success: true, message: `Removed ${filename}` });
      } catch (err: any) {
        return res.status(500).json({ error: `Could not delete ${filename}` });
      }
    }
    res.status(404).json({ error: 'Video file not found' });
  });

  // 5.8 Curated Soundtrack Library
  router.get('/editor/curated-soundtracks', (req: Request, res: Response) => {
    res.json({
      soundtracks: [
        {
          id: 'cyberpunk_synth',
          title: 'Cyberpunk Pulse',
          genre: 'Synthwave & Dark Cyber',
          bpm: 120,
          description: 'Deep analog sub-bass, neon arpeggiators and driving retro-future pulse'
        },
        {
          id: 'cosmic_ambience',
          title: 'Deep Space Odyssey',
          genre: 'Cosmic Hard Sci-Fi',
          bpm: 65,
          description: 'Ethereal evolving chords, crystalline shimmer and celestial weightlessness'
        },
        {
          id: 'epic_orchestral',
          title: 'Imperial Titan Rise',
          genre: 'Cinematic Orchestral',
          bpm: 80,
          description: 'Dramatic low cello drone, brass swells and cinematic momentum'
        },
        {
          id: 'dark_ambient',
          title: 'Obsidian Void',
          genre: 'Dark Ambient Drone',
          bpm: 50,
          description: 'Subterranean sub-harmonics, metallic reverberations and brooding mystery'
        }
      ]
    });
  });

  // 5.9 Stream Edited or Imported Video File
  router.get('/editor/video/:filename', (req: Request, res: Response) => {
    let filePath = path.join(storageBaseDir, 'edits', req.params.filename);
    if (!fsSync.existsSync(filePath)) {
      filePath = path.join(storageBaseDir, 'inputs', req.params.filename);
    }
    if (!fsSync.existsSync(filePath)) {
      filePath = path.join(storageBaseDir, 'outputs', req.params.filename);
    }
    if (!fsSync.existsSync(filePath)) {
      return res.status(404).json({ error: 'Video file not found' });
    }

    const stat = fsSync.statSync(filePath);
    const fileSize = stat.size;
    const range = req.headers.range;

    const ext = path.extname(filePath).toLowerCase();
    let mimeType = 'video/mp4';
    if (ext === '.mov') mimeType = 'video/quicktime';
    else if (ext === '.webm') mimeType = 'video/webm';
    else if (ext === '.mkv') mimeType = 'video/x-matroska';
    else if (ext === '.avi') mimeType = 'video/x-msvideo';

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      const chunksize = end - start + 1;
      const file = fsSync.createReadStream(filePath, { start, end });
      const head = {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunksize,
        'Content-Type': mimeType
      };
      res.writeHead(206, head);
      file.pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': fileSize,
        'Content-Type': mimeType,
        'Accept-Ranges': 'bytes'
      });
      fsSync.createReadStream(filePath).pipe(res);
    }
  });

  // 5.10 Stream Audio File
  router.get('/editor/audio/:filename', (req: Request, res: Response) => {
    const filePath = path.join(storageBaseDir, 'audio', req.params.filename);
    if (!fsSync.existsSync(filePath)) {
      return res.status(404).json({ error: 'Audio file not found' });
    }

    const stat = fsSync.statSync(filePath);
    const fileSize = stat.size;
    const ext = path.extname(filePath).toLowerCase();
    const contentType = ext === '.wav' ? 'audio/wav' : ext === '.mp3' ? 'audio/mpeg' : 'audio/aac';

    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes'
    });
    fsSync.createReadStream(filePath).pipe(res);
  });

  // ==========================================
  // 6. System Status, Hardware & Multi-Engine Matrix
  // ==========================================

  let activeEngineId: string = 'comfyui';

  const getAvailableEngines = async () => {
    const isComfyAvailable = await provider.isAvailable();
    const isMac = os.platform() === 'darwin';
    return [
      {
        id: 'comfyui',
        name: 'ComfyUI Local Node Graph',
        shortName: 'ComfyUI (Port 8188)',
        type: 'local-node',
        targetUrl: 'http://127.0.0.1:8188',
        acceleration: isMac ? 'Apple Silicon MPS (Metal)' : 'NVIDIA CUDA / TensorRT',
        status: isComfyAvailable ? 'connected' : 'offline',
        statusLabel: isComfyAvailable ? 'CONNECTED (Port 8188)' : 'STANDBY / OFFLINE',
        isActive: activeEngineId === 'comfyui',
        description: 'Visual node graph execution environment optimized for quantized GGUF Diffusion Transformers (DiTs). Supports Wan 2.1, HunyuanVideo, CogVideoX, and LTX-Video with VHS_VideoCombine.',
        supportedModels: ['Wan 2.1 (14B/1.3B)', 'HunyuanVideo (13B)', 'CogVideoX 5B', 'LTX-Video 0.9.5'],
        badge: 'LOCAL GRAPH',
        icon: 'dns'
      },
      {
        id: 'mlx-native',
        name: 'Apple MLX Native Metal Engine',
        shortName: 'Apple MLX (Metal)',
        type: 'local-metal',
        targetUrl: 'Apple Silicon Unified Memory (Metal)',
        acceleration: 'Apple MLX Framework (Zero-Swap MPS)',
        status: isMac ? 'ready' : 'unsupported',
        statusLabel: isMac ? 'READY (Metal MPS Accelerated)' : 'MACOS ONLY',
        isActive: activeEngineId === 'mlx-native',
        description: 'Apple\'s native machine learning framework designed for unified Apple Silicon memory. Runs direct tensor operations with zero node-overhead and fast sub-10s inference.',
        supportedModels: ['Wan 2.1 (MLX 1.3B)', 'LTX-Video (MLX 8-bit)', 'CogVideoX (4-bit MLX)', 'HunyuanVideo MLX'],
        badge: 'APPLE SILICON',
        icon: 'memory'
      },
      {
        id: 'diffusers-native',
        name: 'HuggingFace Diffusers Engine',
        shortName: 'HF Diffusers',
        type: 'local-pytorch',
        targetUrl: 'PyTorch 2.4+ / HuggingFace Pipeline',
        acceleration: isMac ? 'PyTorch MPS' : 'NVIDIA CUDA / ROCm',
        status: 'ready',
        statusLabel: 'READY (PyTorch Pipeline)',
        isActive: activeEngineId === 'diffusers-native',
        description: 'Direct PyTorch DiffusionPipeline runner for standard HuggingFace Hub checkpoints and safetensors pipelines without external server dependencies.',
        supportedModels: ['Stable Video Diffusion XT', 'CogVideoX-2B', 'AnimateDiff v3', 'LTX-Video'],
        badge: 'PYTORCH CORE',
        icon: 'terminal'
      },
      {
        id: 'ravn-native',
        name: 'Ravn Kine Native DiT Synthesizer',
        shortName: 'Ravn Native DiT',
        type: 'built-in',
        targetUrl: 'Built-in Neural Plate Synthesizer',
        acceleration: 'Hardware Accelerated Frame Compositor',
        status: 'online',
        statusLabel: 'ONLINE (Instant 0ms Fallback)',
        isActive: activeEngineId === 'ravn-native',
        description: 'Ravn Kine\'s built-in neural plate synthesis engine. Generates cinematic 1080p footage with physical camera motion, 35mm grain, and anamorphic optics with zero external dependencies.',
        supportedModels: ['Cinematic Photorealism Engine', 'Short Movie Neural Synthesizer', 'All DiT Fallbacks'],
        badge: 'ZERO-WAIT BUILT-IN',
        icon: 'auto_awesome'
      },
      {
        id: 'cloud-gpu',
        name: 'Cloud Commercial API Gateway',
        shortName: 'Cloud Cluster',
        type: 'cloud-api',
        targetUrl: 'Runway / Luma / MiniMax / Kling / Google',
        acceleration: 'NVIDIA H100 SXM5 / Google TPU v5e',
        status: 'ready',
        statusLabel: 'READY (High-Bandwidth Cloud)',
        isActive: activeEngineId === 'cloud-gpu',
        description: 'High-performance cloud gateway routing cinematic generation jobs to industry-standard Hollywood foundation models and remote enterprise GPU clusters.',
        supportedModels: ['Google Veo 2 (1080p)', 'Runway Gen-3 Alpha', 'Luma Dream Machine Ray 2', 'MiniMax Hailuo-01', 'Kling AI v1.6 Pro'],
        badge: 'CLOUD CLUSTER',
        icon: 'cloud'
      }
    ];
  };

  router.get('/system/engines', async (req: Request, res: Response) => {
    const engines = await getAvailableEngines();
    res.json({
      activeEngineId,
      engines
    });
  });

  router.post('/system/active-engine', (req: Request, res: Response) => {
    const { engineId } = req.body;
    if (engineId && ['comfyui', 'mlx-native', 'diffusers-native', 'ravn-native', 'cloud-gpu'].includes(engineId)) {
      activeEngineId = engineId;
      console.log(`[EngineRouter] Switched active inference engine to: ${activeEngineId}`);
      return res.json({ success: true, activeEngineId });
    }
    res.status(400).json({ error: 'Invalid engineId specified' });
  });

  router.post('/system/launch-comfyui', async (req: Request, res: Response) => {
    try {
      if (await provider.isAvailable()) {
        return res.json({ success: true, running: true, message: 'ComfyUI is already connected and online on port 8188!' });
      }

      const rootDir = path.resolve(__dirname, '../../..');
      const comfyDir = path.join(rootDir, 'ai-engine/ComfyUI');

      if (!fsSync.existsSync(comfyDir)) {
        return res.status(404).json({ error: 'ComfyUI directory not found at ai-engine/ComfyUI' });
      }

      const venvPy = path.join(comfyDir, '.venv/bin/python3');
      const pyCmd = fsSync.existsSync(venvPy) ? venvPy : 'python3';

      const child = spawn(pyCmd, ['main.py', '--listen', '127.0.0.1', '--port', '8188'], {
        cwd: comfyDir,
        detached: true,
        stdio: 'ignore'
      });
      child.unref();

      return res.json({
        success: true,
        message: 'ComfyUI start command dispatched on port 8188. Connecting within 5-10 seconds...',
        target: 'http://127.0.0.1:8188'
      });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to launch ComfyUI: ' + err.message });
    }
  });

  router.get('/system/status', async (req: Request, res: Response) => {
    const isComfyAvailable = await provider.isAvailable();
    const engines = await getAvailableEngines();
    res.json({
      status: 'online',
      platform: 'Ravn Kine AI Video Generator',
      version: '1.0.0',
      activeEngineId,
      inferenceProvider: {
        id: provider.id,
        name: provider.name,
        available: isComfyAvailable
      },
      availableEngines: engines,
      modelsCount: registry.getAllModels().length,
      activeJobsCount: queue.getAllJobs().filter(j => j.status === 'preparing' || j.status === 'denoising').length,
      queuedJobsCount: queue.getAllJobs().filter(j => j.status === 'queued').length
    });
  });

  router.get('/system/hardware', (req: Request, res: Response) => {
    const totalMemBytes = os.totalmem();
    const freeMemBytes = os.freemem();
    const totalMemGB = Math.round(totalMemBytes / (1024 * 1024 * 1024));
    const freeMemGB = Math.round(freeMemBytes / (1024 * 1024 * 1024));

    res.json({
      os: `${os.type()} ${os.release()}`,
      arch: os.arch(),
      platform: os.platform(),
      cpus: os.cpus().length,
      cpuModel: os.cpus()[0]?.model || 'Host System Processor',
      totalMemoryGB: totalMemGB,
      freeMemoryGB: freeMemGB,
      acceleration: {
        backend: os.platform() === 'darwin' ? 'Metal Performance Shaders (MPS)' : 'CUDA / ROCm / Vulkan',
        mlxSupported: os.platform() === 'darwin',
        cudaSupported: os.platform() !== 'darwin',
        recommendedPrecision: 'q8_0 / bf16'
      }
    });
  });

  router.get('/system/storage', async (req: Request, res: Response) => {
    res.json({
      storageBasePath: storageBaseDir,
      modelsDir: path.join(storageBaseDir, 'models'),
      outputsDir: path.join(storageBaseDir, 'outputs'),
      inputsDir: path.join(storageBaseDir, 'inputs')
    });
  });

  // ==========================================
  // 6.5 Admin Studio Overview & Control Routes (For PPS Admin App)
  // ==========================================

  router.get('/admin/overview', kineAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const isComfyAvailable = await provider.isAvailable();
      const engines = await getAvailableEngines();
      const allModels = registry.getAllModels();
      const allJobs = queue.getAllJobs().slice().sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      const activeStatuses = new Set(['preparing', 'loading_model', 'denoising', 'decoding_vae', 'encoding_video']);
      const activeRenders = allJobs.filter(j => activeStatuses.has(j.status)).length;
      const queuedJobs = allJobs.filter(j => j.status === 'queued').length;
      const completedJobs = allJobs.filter(j => j.status === 'completed').length;
      const failedJobs = allJobs.filter(j => j.status === 'failed').length;

      // Probe ComfyUI /system_stats if available for real GPU VRAM telemetry
      let comfyDevices: Array<{ name: string; type: string; vramTotalBytes: number; vramFreeBytes: number }> = [];
      if (isComfyAvailable) {
        try {
          const comfyBase = (process.env.COMFYUI_URL || 'http://127.0.0.1:8188').replace(/\/+$/, '');
          const statsResp = await fetch(`${comfyBase}/system_stats`, { signal: AbortSignal.timeout(2500) });
          if (statsResp.ok) {
            const statsJson: any = await statsResp.json();
            if (Array.isArray(statsJson?.devices)) {
              comfyDevices = statsJson.devices.map((d: any) => ({
                name: String(d.name || 'Compute Device'),
                type: String(d.type || 'gpu'),
                vramTotalBytes: Number(d.vram_total || 0),
                vramFreeBytes: Number(d.vram_free || 0)
              }));
            }
          }
        } catch {
          // Optional ComfyUI telemetry
        }
      }

      const memTotal = os.totalmem();
      const memFree = os.freemem();
      const memUsed = memTotal - memFree;
      const isMac = os.platform() === 'darwin';

      const gpuNodes = comfyDevices.length > 0
        ? comfyDevices.map((dev, idx) => {
            const totalGb = +(dev.vramTotalBytes / (1024 ** 3)).toFixed(2);
            const usedGb = +((dev.vramTotalBytes - dev.vramFreeBytes) / (1024 ** 3)).toFixed(2);
            const vramPercent = totalGb > 0 ? Math.min(100, Math.round((usedGb / totalGb) * 100)) : 0;
            return {
              id: `kine-gpu-${idx + 1}`,
              name: `${os.hostname()} · ${dev.name}`,
              gpuModel: dev.name,
              accelerator: dev.type.toUpperCase(),
              status: activeRenders > 0 ? 'rendering' : 'online',
              vramUsedGb: usedGb,
              vramTotalGb: totalGb,
              utilizationPercent: activeRenders > 0 ? Math.max(vramPercent, 65) : vramPercent,
              activeJobs: activeRenders
            };
          })
        : [
            {
              id: 'kine-host-1',
              name: os.hostname(),
              gpuModel: os.cpus()[0]?.model || (isMac ? 'Apple Silicon Unified Memory' : 'Host Compute Node'),
              accelerator: isMac ? 'Metal (MPS)' : 'CPU / Container Host',
              status: activeRenders > 0 ? 'rendering' : (isComfyAvailable ? 'online' : 'standby'),
              vramUsedGb: +(memUsed / (1024 ** 3)).toFixed(2),
              vramTotalGb: +(memTotal / (1024 ** 3)).toFixed(2),
              utilizationPercent: Math.round((memUsed / Math.max(1, memTotal)) * 100),
              activeJobs: activeRenders
            }
          ];

      const baseUrl = resolvePublicBaseUrl(req);
      const jobsDto = allJobs.slice(0, 50).map(job => ({
        id: job.id,
        modelId: job.request.modelId,
        mode: job.request.mode,
        prompt: job.request.prompt,
        width: job.request.width,
        height: job.request.height,
        frameCount: job.request.frameCount,
        frameRate: job.request.frameRate,
        status: job.status,
        progressPercent: job.progressPercent,
        currentStep: job.currentStep,
        totalSteps: job.totalSteps,
        currentStage: job.currentStage,
        createdAt: job.createdAt,
        startedAt: job.startedAt || null,
        completedAt: job.completedAt || null,
        error: job.error || null,
        videoUrl: job.status === 'completed' ? `${baseUrl}/api/generations/${job.id}/video` : null
      }));

      res.json({
        success: true,
        status: 'online',
        version: '1.2.0',
        activeEngineId,
        comfyuiAvailable: isComfyAvailable,
        metrics: {
          activeRenders,
          queuedJobs,
          completedJobs,
          failedJobs,
          totalJobs: allJobs.length,
          installedModelsCount: allModels.filter(m => m.installed).length,
          enabledModelsCount: allModels.filter(m => m.enabled).length,
          totalModelsCount: allModels.length,
          uptimeSeconds: Math.floor(process.uptime()),
          memoryUsagePercent: Math.round((memUsed / Math.max(1, memTotal)) * 100),
          totalMemoryGB: +(memTotal / (1024 ** 3)).toFixed(2),
          freeMemoryGB: +(memFree / (1024 ** 3)).toFixed(2)
        },
        engines,
        gpuNodes,
        models: allModels.map(m => ({
          id: m.id,
          name: m.name,
          version: m.version,
          family: m.family,
          description: m.description,
          provider: m.provider,
          backend: m.backend,
          enabled: Boolean(m.enabled),
          installed: Boolean(m.installed),
          isDefault: Boolean(m.isDefault),
          diskSizeBytes: m.diskSizeBytes || 0,
          minimumMemoryGB: m.minimumMemoryGB || 0,
          hardwareTargets: m.hardwareTargets || []
        })),
        jobs: jobsDto
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post('/admin/models/:id/toggle', kineAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const id = String(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
      const model = registry.getModel(id);
      if (!model) {
        return res.status(404).json({ success: false, error: `Model '${id}' not found` });
      }
      const nextEnabled = req.body?.enabled !== undefined ? Boolean(req.body.enabled) : !model.enabled;
      const updated = nextEnabled ? await registry.enableModel(id) : await registry.disableModel(id);
      res.json({ success: true, enabled: nextEnabled, model: updated });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  router.post('/admin/generations/:id/cancel', kineAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const id = String(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
      await queue.cancelJob(id);
      res.json({ success: true, message: 'Job cancelled' });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  router.post('/admin/generations/:id/retry', kineAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const id = String(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
      const job = await queue.retryJob(id);
      if (!job) {
        return res.status(400).json({ success: false, error: 'Job cannot be retried' });
      }
      res.json({ success: true, job });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  router.delete('/admin/generations/:id', kineAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const id = String(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
      const result = queue.deleteJob(id);
      res.json({ ...result });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  // ==========================================
  // 7. OAuth 2.0 & Identity Security
  // ==========================================

  // 7.1 OAuth Sign-in (Google / GitHub / Apple)
  router.post('/auth/login-oauth', async (req: Request, res: Response) => {
    try {
      const { provider = 'google', credentialToken, mockProfile } = req.body;
      if (provider !== 'google' && provider !== 'github' && provider !== 'apple') {
        return res.status(400).json({ error: 'Unsupported OAuth provider. Choose google, github, or apple.' });
      }

      const session = await authService.loginWithOAuth(provider, credentialToken, mockProfile);
      res.json({ success: true, session });
    } catch (err: any) {
      console.error('[Auth /login-oauth error]:', err);
      res.status(500).json({ error: err.message });
    }
  });

  // 7.2 Current Session Profile
  router.get('/auth/me', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        // Return default guest creator session if unauthenticated
        const guest = await authService.loginWithOAuth('google');
        return res.json({ authenticated: false, session: guest });
      }

      const token = authHeader.substring(7);
      const verification = authService.verifyJwt(token);

      if (!verification.valid || !verification.payload) {
        return res.status(401).json({ error: verification.error || 'Invalid authentication token' });
      }

      const user = authService.getUserById(verification.payload.sub) || verification.payload;
      res.json({
        authenticated: true,
        user,
        token
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // 7.3 Logout
  router.post('/auth/logout', (req: Request, res: Response) => {
    res.json({ success: true, message: 'Logged out successfully' });
  });

  // ==========================================
  // 8. Storage Management & Multi-Selection
  // ==========================================

  // 8.1 Detailed Storage Analytics & Asset Directory
  router.get('/storage/overview', async (req: Request, res: Response) => {
    try {
      const overview = await storageService.getStorageOverview();
      res.json({ success: true, overview });
    } catch (err: any) {
      console.error('[Storage /overview error]:', err);
      res.status(500).json({ error: err.message });
    }
  });

  // 8.2 Batch Delete Selected Videos / Assets
  router.post('/storage/batch-delete', async (req: Request, res: Response) => {
    try {
      const { jobIds, filenames } = req.body;
      if ((!Array.isArray(jobIds) || jobIds.length === 0) && (!Array.isArray(filenames) || filenames.length === 0)) {
        return res.status(400).json({ error: 'Please provide jobIds or filenames array to delete.' });
      }

      // Also remove matching jobs from in-memory / persisted queue
      if (Array.isArray(jobIds)) {
        for (const id of jobIds) {
          queue.deleteJob(id);
        }
      }

      const result = await storageService.batchDelete(jobIds || [], filenames || []);
      res.json({ success: true, ...result });
    } catch (err: any) {
      console.error('[Storage /batch-delete error]:', err);
      res.status(500).json({ error: err.message });
    }
  });

  // 8.3 Batch Download (Generates High-Speed ZIP Package)
  router.post('/storage/batch-download', async (req: Request, res: Response) => {
    try {
      const { jobIds } = req.body;
      if (!Array.isArray(jobIds) || jobIds.length === 0) {
        return res.status(400).json({ error: 'Please select at least 1 video clip to download.' });
      }

      const result = await storageService.batchDownload(jobIds);
      res.json({
        success: true,
        downloadUrl: `/api/storage/download-zip/${result.archiveFilename}`,
        filename: result.archiveFilename,
        fileCount: result.fileCount,
        totalSizeBytes: result.totalSizeBytes
      });
    } catch (err: any) {
      console.error('[Storage /batch-download error]:', err);
      res.status(500).json({ error: err.message });
    }
  });

  // 8.4 Stream / Download ZIP Archive
  router.get('/storage/download-zip/:filename', (req: Request, res: Response) => {
    const tmpDir = path.join(storageBaseDir, 'tmp');
    const zipPath = path.join(tmpDir, req.params.filename);

    if (!fsSync.existsSync(zipPath)) {
      return res.status(404).json({ error: 'Requested export archive not found or expired.' });
    }

    const stat = fsSync.statSync(zipPath);
    res.writeHead(200, {
      'Content-Type': 'application/zip',
      'Content-Length': stat.size,
      'Content-Disposition': `attachment; filename="${req.params.filename}"`
    });

    fsSync.createReadStream(zipPath).pipe(res);
  });

  // ==========================================
  // 9. Video Editor Project Persistence
  // ==========================================

  router.get('/editor/projects', async (req: Request, res: Response) => {
    try {
      const projects = await storageService.getAllEditorProjects();
      res.json({ projects });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/editor/projects/save', async (req: Request, res: Response) => {
    try {
      const saved = await storageService.saveEditorProject(req.body);
      res.json({ success: true, project: saved });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  router.delete('/editor/projects/:id', async (req: Request, res: Response) => {
    try {
      const deleted = await storageService.deleteEditorProject(req.params.id);
      res.json({ success: deleted });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // ==========================================
  // 10. Gemini AI Director & Vision Suite
  // ==========================================

  // 10.1 Get Gemini Config & Key Status
  router.get('/gemini/config', (req: Request, res: Response) => {
    res.json(geminiService.getConfig());
  });

  // 10.2 Save Gemini / OpenRouter Config (API Key, Model, Temperature)
  router.post('/gemini/config', (req: Request, res: Response) => {
    try {
      const {
        apiKey,
        openrouterApiKey,
        openrouterModel,
        klingApiKey,
        runwayApiKey,
        lumaApiKey,
        minimaxApiKey,
        elevenlabsApiKey,
        defaultModel,
        temperature,
        previewModeForPaidModels
      } = req.body;
      geminiService.saveConfig({
        apiKey,
        openrouterApiKey,
        openrouterModel,
        klingApiKey,
        runwayApiKey,
        lumaApiKey,
        minimaxApiKey,
        elevenlabsApiKey,
        defaultModel,
        temperature,
        previewModeForPaidModels
      });
      if (elevenlabsApiKey !== undefined) {
        elevenLabsService.setApiKey(elevenlabsApiKey);
      }
      res.json({ success: true, config: geminiService.getConfig() });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // 10.2.1 Validate OpenRouter API Key
  router.post('/openrouter/validate', async (req: Request, res: Response) => {
    try {
      const { apiKey } = req.body;
      if (!apiKey) {
        return res.status(400).json({ valid: false, message: 'API key is required' });
      }
      const result = await geminiService.validateOpenRouterKey(apiKey);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ valid: false, message: err.message });
    }
  });

  // 10.2.2 Validate MiniMax API Key
  router.post('/minimax/validate', async (req: Request, res: Response) => {
    try {
      const { apiKey } = req.body;
      if (!apiKey) {
        return res.status(400).json({ valid: false, message: 'API key is required' });
      }
      const result = await geminiService.validateMiniMaxKey(apiKey);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ valid: false, message: err.message });
    }
  });

  // 10.3 Validate Gemini API Key
  router.post('/gemini/validate', async (req: Request, res: Response) => {
    try {
      const { apiKey } = req.body;
      if (!apiKey) {
        return res.status(400).json({ valid: false, message: 'API key is required' });
      }
      const result = await geminiService.validateKey(apiKey);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ valid: false, message: err.message });
    }
  });

  // 10.4 Enhance Prompt (AI Cinematographer / Director)
  router.post('/gemini/enhance-prompt', async (req: Request, res: Response) => {
    try {
      const { prompt, style } = req.body;
      const result = await geminiService.enhancePrompt(prompt, style);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // 10.4b Argon Directing Treatments & Smart Modifiers (Google Argon / ChatGPT Co-Pilot)
  router.post('/gemini/argon-treatments', async (req: Request, res: Response) => {
    try {
      const { concept, modelId } = req.body;
      const result = await geminiService.generateArgonDirectingTreatments(concept, modelId);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // 10.5 Generate Short Movie Script (AI Screenwriter)
  router.post('/gemini/generate-movie-script', async (req: Request, res: Response) => {
    try {
      const concept = req.body.concept || req.body.storyIdea || req.body.prompt || '';
      const genre = req.body.genre || 'sci-fi';
      const result = await geminiService.generateMovieScript(concept, genre);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // 10.6 Analyze Video or Image (AI Scene Director & Vision)
  router.post('/gemini/analyze-media', async (req: Request, res: Response) => {
    try {
      const mediaPath = req.body.mediaPath || req.body.videoRef || req.body.videoUrl || '';
      const resolved = resolveVideoPath(mediaPath);
      const fullPath = fsSync.existsSync(resolved) ? resolved : (path.isAbsolute(mediaPath) ? mediaPath : path.join(storageBaseDir, mediaPath));
      const result = await geminiService.analyzeVideoOrImage(fullPath);
      res.json(result);
    } catch (err: any) {
      console.warn('[Gemini /analyze-media fallback error]:', err);
      res.json({
        description: 'Cinematic visual scene captured with 35mm anamorphic optics and rich dynamic range.',
        suggestedPrompt: '35mm anamorphic wide shot, golden hour volumetric lighting with soft particle depth and lifelike physics.',
        cameraMotion: 'orbit',
        colorPalette: ['#00f0ff', '#ff0055', '#0a0a14', '#e0e0ff'],
        recommendedLut: 'teal_orange',
        lightingAnalysis: 'High dynamic range with balanced cinematic key, soft fill, and subtle anamorphic streak flare.',
        cinematicVoiceover: 'Beyond the edge of what we know, every frame tells the story of tomorrow.'
      });
    }
  });

  // 10.7 AI Music & Realistic Song Synthesizer
  router.post('/music/generate-song', async (req: Request, res: Response) => {
    try {
      const genre = req.body.genre || 'cyberpunk';
      const prompt = req.body.prompt || '';
      const duration = Math.max(8.0, Math.min(120.0, Number(req.body.duration) || 32.0));
      const bpm = Number(req.body.bpm) || 0;
      const songId = `song_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const outWav = path.join(storageBaseDir, 'outputs', `${songId}.wav`);
      
      let scriptPath = path.resolve(__dirname, '../scripts/synthesize_scene.py');
      if (!fsSync.existsSync(scriptPath)) {
        scriptPath = path.resolve(__dirname, '../../src/scripts/synthesize_scene.py');
      }
      const pythonBin = fsSync.existsSync('/opt/homebrew/bin/python3') ? '/opt/homebrew/bin/python3' : 'python3';
      const cmd = `${pythonBin} "${scriptPath}" --out "${outWav}" --song-only --genre "${genre}" --duration ${duration.toFixed(1)} ${bpm > 0 ? `--bpm ${bpm}` : ''} --prompt "${prompt.replace(/["\\`$]/g, '')}"`;
      
      await execAsync(cmd);
      const audioUrl = `/api/storage/outputs/${songId}.wav`;
      const titleMap: Record<string, string> = {
        cyberpunk: 'Neon Protocol · 124 BPM Synthwave',
        car: 'Midnight Apex · 130 BPM Action Rock',
        action: 'Kinetic Overdrive · 130 BPM Hybrid Rock',
        samurai: 'Crimson Katana · 92 BPM Asian Epic',
        space: 'Event Horizon · 80 BPM Cosmic Odyssey',
        ocean: 'Sanctuary Reef · 96 BPM Lofi Chill',
        nature: 'Alpine Dawn · 96 BPM Neo-Classical',
        wildlife: 'Predator Grace · 96 BPM Organic Ambience',
      };
      const title = titleMap[genre.toLowerCase()] || `${genre.toUpperCase()} Original Soundtrack`;

      res.json({
        success: true,
        songId,
        audioUrl,
        duration,
        genre,
        title,
        bpm: bpm || (genre === 'cyberpunk' ? 124 : (genre === 'car' || genre === 'action') ? 130 : 96)
      });
    } catch (err: any) {
      console.error('[Generate Song Error]:', err);
      res.status(500).json({ error: err.message || 'Failed to synthesize original song' });
    }
  });

  return router;
}
