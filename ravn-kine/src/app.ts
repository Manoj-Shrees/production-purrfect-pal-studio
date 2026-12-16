import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { ModelRegistryService } from './services/model-registry.service.js';
import { GenerationQueue } from './queue/generation-queue.js';
import { ComfyUIProvider } from './providers/comfyui.provider.js';
import { ShortMovieService } from './services/short-movie.service.js';
import { VideoEditorService } from './services/video-editor.service.js';
import { StorageService } from './services/storage.service.js';
import { AuthService } from './services/auth.service.js';
import { GeminiService } from './services/gemini.service.js';
import { ElevenLabsService } from './services/elevenlabs.service.js';
import { createApiRouter } from './routes/api.routes.js';

export function createApp(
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
) {
  const app = express();

  // Production security headers configured for cross-origin media embedding
  app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    crossOriginOpenerPolicy: false,
    contentSecurityPolicy: false
  }));

  // Gzip compression for API payloads
  app.use(compression());

  app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-api-key', 'x-proxy-key', 'x-admin-token']
  }));

  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));

  // Static files for outputs, edits, audio, and inputs
  app.use('/storage/outputs', express.static(path.join(storageBaseDir, 'outputs'), {
    setHeaders: (res) => {
      res.setHeader('Accept-Ranges', 'bytes');
    }
  }));
  app.use('/storage/edits', express.static(path.join(storageBaseDir, 'edits'), {
    setHeaders: (res) => {
      res.setHeader('Accept-Ranges', 'bytes');
    }
  }));
  app.use('/storage/audio', express.static(path.join(storageBaseDir, 'audio'), {
    setHeaders: (res) => {
      res.setHeader('Accept-Ranges', 'bytes');
    }
  }));
  app.use('/storage/inputs', express.static(path.join(storageBaseDir, 'inputs')));

  // API router
  app.use('/api', createApiRouter(registry, queue, provider, storageBaseDir, movieService, editorService, storageService, authService, geminiService, elevenLabsService));

  // Production Healthcheck & Diagnostics
  app.get('/health', (req, res) => {
    const memTotal = os.totalmem();
    const memFree = os.freemem();
    const memUsed = memTotal - memFree;

    res.json({
      status: 'healthy',
      service: 'ravn-kine-backend',
      version: '1.2.0',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      system: {
        platform: os.platform(),
        arch: os.arch(),
        cpus: os.cpus().length,
        memory: {
          totalGb: +(memTotal / (1024 ** 3)).toFixed(2),
          usedGb: +(memUsed / (1024 ** 3)).toFixed(2),
          freeGb: +(memFree / (1024 ** 3)).toFixed(2),
          usagePercent: Math.round((memUsed / memTotal) * 100)
        }
      },
      queue: {
        totalJobs: queue.getAllJobs().length
      }
    });
  });

  // Serve compiled production frontend if available (e.g. deployed to ravn.purrfectpal.studio)
  const candidateFrontendDirs = [
    path.resolve(storageBaseDir, '../frontend/dist/ravn-kine-ui/browser'),
    path.resolve(process.cwd(), 'frontend/dist/ravn-kine-ui/browser'),
    path.resolve(process.cwd(), '../frontend/dist/ravn-kine-ui/browser')
  ];
  const frontendDist = candidateFrontendDirs.find(d => fs.existsSync(d));
  if (frontendDist) {
    app.use(express.static(frontendDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/storage') || req.path.startsWith('/health') || req.path.startsWith('/socket.io')) {
        return next();
      }
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  }

  return app;
}
