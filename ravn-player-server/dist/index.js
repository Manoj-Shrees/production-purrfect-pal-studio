"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const http_1 = __importDefault(require("http"));
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const morgan_1 = __importDefault(require("morgan"));
const fs_1 = __importDefault(require("fs"));
const config_1 = require("./config");
const api_1 = __importDefault(require("./routes/api"));
const connection_1 = require("./db/connection");
const syncSocket_1 = require("./sockets/syncSocket");
const ffmpegService_1 = require("./services/ffmpegService");
const app = (0, express_1.default)();
app.set('trust proxy', 1);
const server = http_1.default.createServer(app);
// Support multi-hour 4K video uploads cleanly without Node socket timeout
server.requestTimeout = 0;
server.headersTimeout = 120000;
app.use((0, cors_1.default)({ origin: true, credentials: true }));
app.use(express_1.default.raw({ type: 'application/octet-stream', limit: '25mb' }));
app.use(express_1.default.json({ limit: '50mb' }));
app.use(express_1.default.urlencoded({ extended: true, limit: '50mb' }));
app.use((0, morgan_1.default)('combined'));
// Ensure media, upload, chunks, subtitles, artwork, thumbnail, and HLS cache directories exist
[
    config_1.config.storage.mediaRoot,
    config_1.config.storage.uploadDir,
    config_1.config.storage.chunksDir,
    config_1.config.storage.subtitlesDir,
    config_1.config.storage.artworkDir,
    config_1.config.storage.transcodeCacheDir,
    config_1.config.storage.thumbnailDir
].forEach(dir => {
    if (!fs_1.default.existsSync(dir)) {
        try {
            fs_1.default.mkdirSync(dir, { recursive: true });
        }
        catch { }
    }
});
// Mount Routes across /player-api, /api/v1, /api, and root / for seamless nginx, k8s ingress & direct access
app.use('/player-api', api_1.default);
app.use('/api/v1', api_1.default);
app.use('/api', api_1.default);
app.use('/', api_1.default);
// Global upload / server error formatter
app.use((err, _req, res, _next) => {
    console.error('[Ravn Player Server Error]:', err);
    const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 500);
    res.status(status).json({
        success: false,
        error: err.message || 'Internal server error'
    });
});
// Initialize WebSockets for real-time remote control and Watch Parties
new syncSocket_1.SyncSocketServer(server);
async function start() {
    await (0, connection_1.initDatabase)();
    server.listen(config_1.config.port, config_1.config.host, () => {
        console.log(`
  ╔═════════════════════════════════════════════════════════════════╗
  ║                                                                 ║
  ║   🦅  RAVN PLAYER - PRODUCTION STREAMING BACKEND                ║
  ║   Universal Video & Audio Engine • HLS • Spatial VR • Admin CMS ║
  ║                                                                 ║
  ║   • HTTP API:    http://${config_1.config.host}:${config_1.config.port}/api/health              ║
  ║   • WebSockets:  ws://${config_1.config.host}:${config_1.config.port}/ws/sync                   ║
  ║   • Public Base: ${config_1.config.publicBaseUrl.padEnd(46)}║
  ║                                                                 ║
  ╚═════════════════════════════════════════════════════════════════╝
    `);
    });
}
const shutdown = (signal) => {
    console.log(`\n[Ravn Player Server] Received ${signal}, cleaning up FFmpeg transcodes...`);
    ffmpegService_1.FFmpegService.cleanupAll();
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
