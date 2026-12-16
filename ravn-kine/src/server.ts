import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server as SocketIOServer } from 'socket.io';
import { createApp } from './app.js';
import { ModelRegistryService } from './services/model-registry.service.js';
import { GenerationQueue } from './queue/generation-queue.js';
import { ComfyUIProvider } from './providers/comfyui.provider.js';
import { ShortMovieService } from './services/short-movie.service.js';
import { VideoEditorService } from './services/video-editor.service.js';
import { StorageService } from './services/storage.service.js';
import { authService } from './services/auth.service.js';
import { GeminiService } from './services/gemini.service.js';
import { ElevenLabsService } from './services/elevenlabs.service.js';
import { db } from './database/db.js';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: [path.resolve(__dirname, '../../.env'), path.resolve(__dirname, '../.env'), path.resolve(process.cwd(), '.env'), path.resolve(process.cwd(), 'backend/.env')] });

const PORT = Number(process.env.PORT || 3001);
const PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL || (process.env.NODE_ENV === 'production' ? 'https://ravn.purrfectpal.studio' : `http://127.0.0.1:${PORT}`);
const COMFYUI_URL = process.env.COMFYUI_URL || 'http://127.0.0.1:8188';
const COMFYUI_WS_URL = process.env.COMFYUI_WS_URL || 'ws://127.0.0.1:8188/ws';
const STORAGE_DIR = process.env.STORAGE_DIR || path.resolve(__dirname, '../../storage');

async function bootstrap() {
  console.log('--- Initializing Ravn Kine Backend ---');

  // Initialize DB (MySQL if running, or resilient local fallback)
  await db.init();

  // Initialize Services
  const registry = new ModelRegistryService(path.resolve(__dirname, './config/model-registry.json'));
  const provider = new ComfyUIProvider({
    baseUrl: COMFYUI_URL,
    wsUrl: COMFYUI_WS_URL,
    outputDir: path.join(STORAGE_DIR, 'outputs')
  });
  const queue = new GenerationQueue(provider, STORAGE_DIR);
  const storageService = new StorageService(STORAGE_DIR);
  const movieService = new ShortMovieService(STORAGE_DIR);
  const editorService = new VideoEditorService(STORAGE_DIR, movieService);
  const geminiService = new GeminiService(STORAGE_DIR);
  provider.setGeminiService(geminiService);
  const elevenLabsService = new ElevenLabsService(STORAGE_DIR);

  // Sync initial ElevenLabs key if configured
  const initialConfig = (geminiService as any).config;
  if (initialConfig?.elevenlabsApiKey) {
    elevenLabsService.setApiKey(initialConfig.elevenlabsApiKey);
  }

  const app = createApp(registry, queue, provider, STORAGE_DIR, movieService, editorService, storageService, authService, geminiService, elevenLabsService);
  const server = http.createServer(app);

  const io = new SocketIOServer(server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST']
    }
  });

  queue.setSocketIO(io);
  movieService.setSocketIO(io);

  io.on('connection', (socket) => {
    console.log(`[Socket.IO] Client connected: ${socket.id}`);
    socket.on('disconnect', () => {
      console.log(`[Socket.IO] Client disconnected: ${socket.id}`);
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`✓ Ravn Kine Backend running on port ${PORT}`);
    console.log(`✓ Public Production URL: ${PUBLIC_BASE_URL}`);
    console.log(`✓ Local Gateway: http://127.0.0.1:${PORT}`);
    console.log(`✓ Storage directory: ${STORAGE_DIR}`);
    console.log(`✓ ComfyUI target: ${COMFYUI_URL}`);
  });
}

bootstrap().catch((err) => {
  console.error('Fatal initialization error in Ravn Kine backend:', err);
  process.exit(1);
});
