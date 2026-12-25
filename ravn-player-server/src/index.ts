import http from 'http';
import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import fs from 'fs';
import { config } from './config';
import apiRouter from './routes/api';
import { initDatabase } from './db/connection';
import { SyncSocketServer } from './sockets/syncSocket';
import { FFmpegService } from './services/ffmpegService';

const app = express();
app.set('trust proxy', 1);

const server = http.createServer(app);
// Support multi-hour 4K video uploads cleanly without Node socket timeout
server.requestTimeout = 0;
server.headersTimeout = 120000;

app.use(cors({ origin: true, credentials: true }));
app.use(express.raw({ type: 'application/octet-stream', limit: '25mb' }));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(morgan('combined'));

// Ensure media, upload, chunks, subtitles, artwork, thumbnail, and HLS cache directories exist
[
  config.storage.mediaRoot,
  config.storage.uploadDir,
  config.storage.chunksDir,
  config.storage.subtitlesDir,
  config.storage.artworkDir,
  config.storage.transcodeCacheDir,
  config.storage.thumbnailDir
].forEach(dir => {
  if (!fs.existsSync(dir)) {
    try { fs.mkdirSync(dir, { recursive: true }); } catch {}
  }
});

// Mount Routes across /player-api, /api/v1, /api, and root / for seamless nginx, k8s ingress & direct access
app.use('/player-api', apiRouter);
app.use('/api/v1', apiRouter);
app.use('/api', apiRouter);
app.use('/', apiRouter);

// Global upload / server error formatter
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[Ravn Player Server Error]:', err);
  const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 500);
  res.status(status).json({
    success: false,
    error: err.message || 'Internal server error'
  });
});

// Initialize WebSockets for real-time remote control and Watch Parties
new SyncSocketServer(server);

async function start() {
  await initDatabase();

  server.listen(config.port, config.host, () => {
    console.log(`
  ╔═════════════════════════════════════════════════════════════════╗
  ║                                                                 ║
  ║   🦅  RAVN PLAYER - PRODUCTION STREAMING BACKEND                ║
  ║   Universal Video & Audio Engine • HLS • Spatial VR • Admin CMS ║
  ║                                                                 ║
  ║   • HTTP API:    http://${config.host}:${config.port}/api/health              ║
  ║   • WebSockets:  ws://${config.host}:${config.port}/ws/sync                   ║
  ║   • Public Base: ${config.publicBaseUrl.padEnd(46)}║
  ║                                                                 ║
  ╚═════════════════════════════════════════════════════════════════╝
    `);
  });
}

const shutdown = (signal: string) => {
  console.log(`\n[Ravn Player Server] Received ${signal}, cleaning up FFmpeg transcodes...`);
  FFmpegService.cleanupAll();
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  console.error('[Ravn Player Server] Unhandled promise rejection:', reason);
});

start().catch(err => {
  console.error('Fatal server startup error:', err);
});
