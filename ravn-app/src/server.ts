import express, { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import path from 'path';
import { fileURLToPath } from 'url';
import { config } from './config.js';
import { testDbConnection, initDatabaseTables } from './db/connection.js';
import { CryptoService } from './services/cryptoService.js';
import { apiRouter } from './routes/api.js';
import { DownloadController } from './controllers/downloadController.js';
import { AdminController } from './controllers/adminController.js';
import { DeepLinkController } from './controllers/deepLinkController.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// 1. Trust proxy (for Nginx reverse proxy headers)
app.set('trust proxy', 1);

// 2. Security Middleware
app.use(
  helmet({
    contentSecurityPolicy: false, // Allows flexible CDN & Stripe.js on web checkout page
    crossOriginEmbedderPolicy: false,
  })
);

// Restrict CORS to production Purrfect Pal domains (+ local dev origins outside production)
const allowedOrigins = config.nodeEnv === 'production'
  ? [
      'https://ravn.purrfectpal.studio',
      'https://admin.purrfectpal.studio',
      'https://purrfectpal.studio',
    ]
  : [
      'https://ravn.purrfectpal.studio',
      'https://admin.purrfectpal.studio',
      'https://purrfectpal.studio',
      'http://localhost:3000',
      'http://localhost:8080',
      'http://127.0.0.1:3000',
      'http://127.0.0.1:8080',
    ];
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (mobile apps, Postman, curl, Swift URLSession)
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`CORS: origin ${origin} is not allowed.`));
      }
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'x-api-key',
      'x-proxy-key',
      'x-admin-token',
      'x-apple-review-secret',
      'stripe-signature',
    ],
  })
);

// ── 3. Global Rate Limiters ──────────────────────────────────────────────────

// General API limiter: 200 requests/15 min per IP
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many requests. Please try again later.' },
});

// Trial endpoint: 5 free trials per IP per 24h (prevents key farming)
const trialLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Trial key limit reached for today. Please try again tomorrow.' },
  keyGenerator: (req) => req.ip || 'unknown',
  skip: (req) => AdminController.isAuthorizedAdminRequest(req),
});

// License activation: 20 attempts per IP per hour (prevents brute-force)
const activationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many activation attempts. Please wait an hour before retrying.' },
});

// License lookup: 20 per IP per hour (prevents email/key enumeration)
const lookupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many license lookup requests. Please wait before trying again.' },
});

// License verification: 120 per IP per 15 min
const verifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many license verification requests.' },
});

// Relay allocation: 30 per IP per 15 min
const relayLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, code: 'RATE_LIMITED', error: 'Too many relay allocation requests. Please wait a moment.' },
});

// Checkout session creation: 30 per IP per hour (prevents Stripe abuse)
const checkoutLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many checkout requests. Please try again later.' },
});

// ── 4. Clean Extensionless Routes & Static Files ─────────────────────────────
const publicDir = path.resolve(__dirname, '../public');

// Automatically 301 redirect any direct *.html requests to clean route
app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.path.endsWith('.html')) {
    const cleanPath = req.path.slice(0, -5);
    const queryString = req.url.includes('?') ? req.url.substring(req.url.indexOf('?')) : '';
    return res.redirect(301, (cleanPath === '/index' ? '/' : cleanPath) + queryString);
  }
  next();
});

// Explicit Clean Page Routes (no-store so HTML & versioned CSS links always reload fresh)
const sendNoCacheHtml = (res: Response, fileName: string) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.sendFile(path.resolve(publicDir, fileName));
};

app.get(['/', '/index'], (_req: Request, res: Response) => {
  sendNoCacheHtml(res, 'index.html');
});

app.get(['/license', '/portal', '/my-license'], (_req: Request, res: Response) => {
  sendNoCacheHtml(res, 'license.html');
});

app.get(['/activate', '/device-activation'], (_req: Request, res: Response) => {
  sendNoCacheHtml(res, 'activate.html');
});

app.get(['/privacy', '/privacy-policy'], (_req: Request, res: Response) => {
  sendNoCacheHtml(res, 'privacy.html');
});

app.get(['/success', '/checkout-success'], (_req: Request, res: Response) => {
  sendNoCacheHtml(res, 'success.html');
});

// Apple Universal Links Association Manifest (iOS, iPadOS, macOS, visionOS, tvOS)
app.get(['/.well-known/apple-app-site-association', '/apple-app-site-association'], (req: Request, res: Response) => {
  DeepLinkController.serveAppleAppSiteAssociation(req, res);
});

// HTTPS Direct-Activation Deep-Link Bridge (Universal Link target + browser custom-scheme trampoline)
app.get(['/open/:product/activate', '/open/:product', '/open/activate', '/deeplink/activate'], (_req: Request, res: Response) => {
  sendNoCacheHtml(res, 'open.html');
});

// Watch Together Party Universal Link & Browser Handoff Page (opens ravnplayer://party/join?code=...)
app.get(['/party', '/party/join', '/party/join/:code'], (_req: Request, res: Response) => {
  sendNoCacheHtml(res, 'party.html');
});

// Dedicated macOS DMG Download Folder & Product Subfolders (/downloads/macos/, Ravn DM, Ravn RP, Ravn VP)
app.get(['/downloads/macos', '/downloads/macos/*'], (req: Request, res: Response) => {
  DownloadController.handleMacosDownloadsRequest(req, res);
});

// Static assets (images, css, dmgs, scripts) with immediate CSS/JS revalidation
app.use(express.static(publicDir, {
  extensions: ['html'],
  etag: true,
  lastModified: true,
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.css') || filePath.endsWith('.js') || filePath.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    }
  },
}));

// ── 5. Root Health Check ─────────────────────────────────────────────────────
app.get('/health', async (_req: Request, res: Response) => {
  const dbOk = await testDbConnection();
  res.status(dbOk ? 200 : 503).json({
    status: dbOk ? 'healthy' : 'degraded',
    service: 'ravn-api',
    database: dbOk ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString(),
  });
});

// ── 6. Direct Download & Apple Platform Distribution Routes ──────────────────
app.get('/download/:product/:platform', (req: Request, res: Response) => {
  DownloadController.downloadForPlatform(req, res);
});

app.get(['/download/:filename?', '/assets/macos/:filename?'], (req: Request, res: Response) => {
  DownloadController.downloadFile(req, res);
});

// ── 7. Apply Rate Limiters to specific API endpoints ─────────────────────────
app.use('/api/v1/license/start-trial', trialLimiter);
app.use('/api/v1/license/trial', trialLimiter);
app.use('/api/v1/license/activate', activationLimiter);
app.use('/api/v1/license/lookup', lookupLimiter);
app.use('/api/v1/license/verify', verifyLimiter);
app.use('/api/v1/relay/allocate', relayLimiter);
app.use('/api/v1/checkout', checkoutLimiter);
app.use('/api', generalLimiter);

// ── 8. API Routes ─────────────────────────────────────────────────────────────
app.use('/api', apiRouter);

// ── 9. 404 Handler ───────────────────────────────────────────────────────────
app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: 'Endpoint not found.' });
});

// ── 10. Global Error Handler ──────────────────────────────────────────────────
app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[Global Error]:', err);
  const status = err.status || 500;
  const message =
    config.nodeEnv === 'production' && status >= 500
      ? 'Internal server error'
      : err.message || 'Internal server error';
  res.status(status).json({
    error: message,
  });
});

// ── 11. Start Server ──────────────────────────────────────────────────────────
const server = app.listen(config.port, async () => {
  console.log('╔══════════════════════════════════════════════════════════════╗');
  console.log(`║ 🚀 RAVN PRODUCTION LICENSING & STRIPE SERVER ACTIVE         ║`);
  console.log(`║ 📡 Port: ${config.port} | Mode: ${config.nodeEnv.padEnd(11)}                       ║`);
  console.log(`║ 🌐 Base URL: ${config.appBaseUrl.padEnd(46)} ║`);
  console.log('╚══════════════════════════════════════════════════════════════╝');

  // Startup warnings for misconfigured values
  if (config.appBaseUrl.includes('localhost') || config.appBaseUrl.includes('127.0.0.1')) {
    console.warn('⚠️  [CONFIG] APP_BASE_URL is set to localhost — Stripe redirects will fail for real customers!');
  }
  if (!config.stripe.webhookSecret || config.stripe.webhookSecret.toLowerCase().startsWith('whsec_mock')) {
    console.warn('⚠️  [CONFIG] STRIPE_WEBHOOK_SECRET is a placeholder! Real Stripe webhooks will FAIL signature verification.');
    console.warn('   → Get the real secret from: Stripe Dashboard → Developers → Webhooks → your endpoint → Signing secret');
  }
  if (config.admin.apiKey === 'ravn_master_admin_key_9988') {
    console.warn('⚠️  [CONFIG] ADMIN_API_KEY is the default weak key. Please set a strong random key in .env!');
  }

  CryptoService.initialize();
  const dbOk = await testDbConnection();
  if (dbOk) {
    console.log('✅ MySQL 8.0 Database Connected & Ready');
    await initDatabaseTables();
  } else {
    console.warn('⚠️  MySQL Database connection pending or failed (check credentials/container)');
  }
});

// Graceful Shutdown
const shutdown = () => {
  console.log('\n[Server] Gracefully shutting down...');
  server.close(() => {
    console.log('[Server] HTTP server closed.');
    process.exit(0);
  });
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
