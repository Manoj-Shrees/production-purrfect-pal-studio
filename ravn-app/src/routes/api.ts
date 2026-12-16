import { Router } from 'express';
import express from 'express';
import { LicenseController } from '../controllers/licenseController.js';
import { StripeController } from '../controllers/stripeController.js';
import { AdminController } from '../controllers/adminController.js';
import { DownloadController } from '../controllers/downloadController.js';
import { RelayController } from '../controllers/relayController.js';
import { DeepLinkController } from '../controllers/deepLinkController.js';

export const apiRouter = Router();

// ── 1. Software Distribution & Updates ──
apiRouter.get('/v1/app/version', DownloadController.getVersionInfo);
apiRouter.get('/v1/app/check-update', DownloadController.checkUpdate);
apiRouter.get('/v1/downloads/catalog', DownloadController.getPlatformCatalog);
apiRouter.get('/download/:product/:platform', DownloadController.downloadForPlatform);
apiRouter.get('/download/:filename?', DownloadController.downloadFile);
apiRouter.get('/v1/app/download/:filename?', DownloadController.downloadFile);

// ── 1b. Direct App Deep Links & Apple Universal Link Contract ──
apiRouter.get('/v1/deeplink/spec', DeepLinkController.getSpec);
apiRouter.post('/v1/deeplink/build', express.json(), DeepLinkController.buildLinks);

// ── 2. Public Licensing Endpoints (Client App) ──
apiRouter.post('/v1/license/activate', express.json(), LicenseController.activate);
apiRouter.post('/v1/license/deactivate', express.json(), LicenseController.deactivate);
apiRouter.post('/v1/license/unlink', express.json(), LicenseController.deactivate);
apiRouter.post('/v1/license/lookup', express.json(), LicenseController.lookup);
apiRouter.post('/v1/license/verify', express.json(), LicenseController.verify);
apiRouter.get('/v1/license/public-key', LicenseController.getPublicKey);
apiRouter.post('/v1/license/start-trial', express.json(), LicenseController.startTrial);
apiRouter.post('/v1/license/trial', express.json(), LicenseController.startTrial);

// ── 2b. Zero-Config 5G Global Relay (Pro+ Entitlement Enforced) ──
apiRouter.get('/v1/relay/regions', RelayController.getRegions);
apiRouter.post('/v1/relay/allocate', express.json(), RelayController.allocate);

// ── 3. Stripe Checkout & Customer Portal ──
apiRouter.get('/v1/checkout/config', StripeController.getConfig);
apiRouter.get('/v1/checkout/pricing', StripeController.getPricing);
apiRouter.post('/v1/checkout/create-intent', express.json(), StripeController.createPaymentIntent);
apiRouter.post('/v1/checkout/confirm-intent', express.json(), StripeController.confirmIntent);
apiRouter.post('/v1/checkout/create-session', express.json(), StripeController.createCheckoutSession);
apiRouter.post('/v1/stripe/create-checkout-session', express.json(), StripeController.createCheckoutSession);
apiRouter.get('/v1/checkout/session-status', StripeController.getSessionStatus);
apiRouter.post('/v1/billing/portal', express.json(), StripeController.createPortalSession);

// ── 4. Stripe Webhooks (Uses raw body parser) ──
apiRouter.post(
  '/v1/webhooks/stripe',
  express.raw({ type: 'application/json' }),
  StripeController.handleWebhook
);

// ── 5. Admin Protected Reporting & Management Endpoints ──
apiRouter.get('/v1/admin/reports/overview', AdminController.authMiddleware, AdminController.getOverviewReport);
apiRouter.get('/v1/admin/licenses', AdminController.authMiddleware, AdminController.getLicenses);
apiRouter.get('/v1/admin/devices', AdminController.authMiddleware, AdminController.getDevices);
apiRouter.delete('/v1/admin/devices/:id', AdminController.authMiddleware, AdminController.unlinkDevice);
apiRouter.post('/v1/admin/devices/:id/unlink', AdminController.authMiddleware, AdminController.unlinkDevice);
apiRouter.get('/v1/admin/audit-logs', AdminController.authMiddleware, AdminController.getAuditLogs);
apiRouter.get('/v1/admin/analytics', AdminController.authMiddleware, AdminController.getAnalytics);
apiRouter.post('/v1/admin/licenses/generate', express.json(), AdminController.authMiddleware, AdminController.generateManualLicense);
apiRouter.patch('/v1/admin/licenses/:id', express.json(), AdminController.authMiddleware, AdminController.updateLicense);
apiRouter.post('/v1/admin/licenses/:id/extend', express.json(), AdminController.authMiddleware, AdminController.extendLicense);
apiRouter.post('/v1/admin/licenses/:id/reactivate', express.json(), AdminController.authMiddleware, AdminController.reactivateLicense);
apiRouter.post('/v1/admin/licenses/revoke', express.json(), AdminController.authMiddleware, AdminController.revokeLicense);
apiRouter.delete('/v1/admin/licenses/:id', AdminController.authMiddleware, AdminController.deleteLicense);
apiRouter.post('/v1/admin/licenses/:id/reset-devices', express.json(), AdminController.authMiddleware, AdminController.resetDeviceActivations);
apiRouter.get('/v1/admin/stats', AdminController.authMiddleware, AdminController.getStats);
apiRouter.get('/v1/admin/config', AdminController.authMiddleware, AdminController.getAdminConfig);
apiRouter.get('/v1/admin/apple-review/status', AdminController.authMiddleware, AdminController.getAppleReviewStatus);
apiRouter.post('/v1/admin/apple-review/toggle', express.json(), AdminController.authMiddleware, AdminController.toggleAppleReviewAccess);
apiRouter.post('/v1/admin/apple-review/reset-devices', express.json(), AdminController.authMiddleware, AdminController.resetAppleReviewDevices);
