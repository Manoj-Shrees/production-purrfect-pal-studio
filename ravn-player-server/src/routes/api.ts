import { Router } from 'express';
import { MediaController, mediaUploadMiddleware } from '../controllers/mediaController';
import { ChunkedUploadController } from '../controllers/chunkedUploadController';
import { SubtitleController, subtitleUploadMiddleware } from '../controllers/subtitleController';
import { StreamController } from '../controllers/streamController';
import { AuthController } from '../controllers/authController';
import { RemoteSyncController } from '../controllers/remoteSyncController';
import { WatchPartyController } from '../controllers/watchPartyController';
import { DRMController } from '../controllers/drmController';
import { LicenseController } from '../controllers/licenseController';
import { ProfileController } from '../controllers/profileController';
import { SettingsController } from '../controllers/settingsController';
import { adminAuthMiddleware } from '../middleware/adminAuth';
import { streamAuthMiddleware, isStreamTokenRequired } from '../middleware/streamAuth';
import { getDbPool } from '../db/connection';
import { streamTelemetry } from '../services/streamTelemetry';

const router = Router();

// Health Check (compatible with PurrfectServerHealth in Ravn Player iOS/macOS)
router.get('/health', async (_req, res) => {
  let mediaCount = 0;
  try {
    const db = getDbPool();
    const [rows]: any = await db.query('SELECT COUNT(*) AS count FROM ravn_media_items');
    mediaCount = Number(rows?.[0]?.count || 0);
  } catch {
    // Non-blocking health check
  }

  const requiresStreamToken = await isStreamTokenRequired().catch(() => true);

  res.json({
    status: 'healthy',
    service: 'ravn-stream-server',
    serverName: 'Purrfect Pal Studio Cinema Engine',
    version: '2.5.0',
    requiresStreamToken,
    activeStreams: streamTelemetry.getSummary().activeStreamsNow,
    storageUsage: `${mediaCount} titles hosted`,
    capabilities: [
      'direct-stream',
      'hls-transcode',
      'hls-abr-multi-bitrate',
      'spatial-vr',
      'ps-vr2-support',
      'airplay-sync',
      'watch-together-cloud',
      'fairplay-drm',
      'aes-128-drm',
      'clearkey',
      'admin-media-upload',
      'chunked-4k-upload',
      'external-subtitles',
      'continue-watching-sync',
      'stream-token-auth'
    ]
  });
});

// Authentication
router.post('/auth/login', AuthController.login);
router.get('/auth/me', AuthController.me);

// Media Library & Admin Upload / Management (Client reads protected by Streaming Access Token)
router.get('/media', streamAuthMiddleware, MediaController.listMedia);
router.get('/media/continue-watching', streamAuthMiddleware, MediaController.getContinueWatching);
router.get('/media/thumbnail/:filename', streamAuthMiddleware, MediaController.getThumbnail);
router.post('/media/upload', adminAuthMiddleware, mediaUploadMiddleware, MediaController.uploadMedia);
router.post('/media/scan', adminAuthMiddleware, MediaController.scanLibrary);
router.get('/media/:id/subtitles', streamAuthMiddleware, SubtitleController.listSubtitles);
router.get('/media/:id/subtitles/:trackId', streamAuthMiddleware, SubtitleController.serveSubtitle);
router.get('/media/:id', streamAuthMiddleware, MediaController.getMediaDetail);
router.delete('/media/:id', adminAuthMiddleware, MediaController.deleteMedia);

// Dedicated Purrfect Pal Studio Admin App Endpoints
router.get('/admin/stats', adminAuthMiddleware, MediaController.getAdminStats);
router.get('/admin/settings', adminAuthMiddleware, SettingsController.getSettings);
router.put('/admin/settings', adminAuthMiddleware, SettingsController.updateSettings);
router.get('/admin/stream-tokens', adminAuthMiddleware, SettingsController.listStreamTokens);
router.post('/admin/stream-tokens', adminAuthMiddleware, SettingsController.createStreamToken);
router.post('/admin/stream-tokens/:id/revoke', adminAuthMiddleware, SettingsController.revokeStreamToken);
router.post('/admin/stream-tokens/:id/reactivate', adminAuthMiddleware, SettingsController.reactivateStreamToken);
router.delete('/admin/stream-tokens/:id', adminAuthMiddleware, SettingsController.deleteStreamToken);
router.get('/admin/sessions', adminAuthMiddleware, MediaController.listActiveSessions);
router.delete('/admin/sessions/:id', adminAuthMiddleware, MediaController.terminateSession);
router.post('/admin/sessions/:id/terminate', adminAuthMiddleware, MediaController.terminateSession);
router.post('/admin/media/upload/init', adminAuthMiddleware, ChunkedUploadController.initUpload);
router.put('/admin/media/upload/:uploadId/chunk/:index', adminAuthMiddleware, ChunkedUploadController.uploadChunk);
router.get('/admin/media/upload/:uploadId/status', adminAuthMiddleware, ChunkedUploadController.getUploadStatus);
router.post('/admin/media/upload/:uploadId/complete', adminAuthMiddleware, ChunkedUploadController.completeUpload);
router.delete('/admin/media/upload/:uploadId', adminAuthMiddleware, ChunkedUploadController.abortUpload);
router.post('/admin/media/upload', adminAuthMiddleware, mediaUploadMiddleware, MediaController.uploadMedia);
router.post('/admin/media/:id/subtitles', adminAuthMiddleware, subtitleUploadMiddleware, SubtitleController.uploadSubtitle);
router.delete('/admin/media/:id/subtitles/:trackId', adminAuthMiddleware, SubtitleController.deleteSubtitle);
router.put('/admin/media/:id', adminAuthMiddleware, mediaUploadMiddleware, MediaController.updateMedia);
router.delete('/admin/media/:id', adminAuthMiddleware, MediaController.deleteMedia);
router.get('/admin/homepage', adminAuthMiddleware, StreamController.getCatalog);
router.post('/admin/homepage', adminAuthMiddleware, StreamController.updateCatalog);
router.post('/admin/catalog/rebuild', adminAuthMiddleware, StreamController.rebuildCatalog);

// Digital Rights Management (DRM) & Key Delivery (must be registered BEFORE /stream/:id/:segment)
router.get('/stream/drm/status', streamAuthMiddleware, DRMController.getDrmStatus);
router.get('/stream/drm/certificate.der', streamAuthMiddleware, DRMController.getCertificate);
router.post('/stream/drm/license', streamAuthMiddleware, DRMController.acquireLicense);
router.get('/stream/drm/key', streamAuthMiddleware, DRMController.getAesKey);
router.get('/stream/drm/key/:keyId', streamAuthMiddleware, DRMController.getAesKey);
router.post('/stream/drm/clearkey', streamAuthMiddleware, DRMController.clearKeyLicense);

// Streaming & Transcoding Engine (Requires valid Streaming Access Token)
router.get('/stream/catalog', streamAuthMiddleware, StreamController.getCatalog);
router.put('/stream/catalog', adminAuthMiddleware, StreamController.updateCatalog);
router.post('/stream/catalog', adminAuthMiddleware, StreamController.updateCatalog);
router.post('/stream/progress', streamAuthMiddleware, StreamController.updateProgress);
router.get('/stream/:id/direct', streamAuthMiddleware, StreamController.directStream);
router.get('/stream/:id/abr.m3u8', streamAuthMiddleware, StreamController.abrMasterPlaylist);
router.get('/stream/:id/variant/:quality/playlist.m3u8', streamAuthMiddleware, StreamController.hlsVariantPlaylist);
router.get('/stream/:id/variant/:quality/:segment', streamAuthMiddleware, StreamController.hlsVariantSegment);
router.get('/stream/:id/master.m3u8', streamAuthMiddleware, StreamController.hlsPlaylist);
router.post('/stream/:id/progress', streamAuthMiddleware, StreamController.updateProgress);
router.get('/stream/:id/:segment', streamAuthMiddleware, StreamController.hlsSegment);

// Device Registry, AirPlay & Remote Control
router.post('/devices/register', streamAuthMiddleware, RemoteSyncController.registerDevice);
router.get('/devices/available', streamAuthMiddleware, RemoteSyncController.listAvailableDevices);
router.post('/devices/command', streamAuthMiddleware, RemoteSyncController.sendCommand);

// Watch Together Cloud Rooms & Real-Time Playback Coordination
router.get('/party/rooms', WatchPartyController.listRooms);
router.post('/party/rooms', WatchPartyController.createRoom);
router.get('/party/rooms/:code', WatchPartyController.getRoom);
router.post('/party/rooms/:code/join', WatchPartyController.joinRoom);
router.post('/party/rooms/:code/leave', WatchPartyController.leaveRoom);
router.post('/party/rooms/:code/sync', WatchPartyController.syncRoom);
router.delete('/party/rooms/:code', WatchPartyController.deleteRoom);

// Ravn Cinema Pro License Key Activation & Verification Portal
router.get('/license', LicenseController.getLicenseInfo);
router.post('/license', LicenseController.activateLicense);
router.post('/license/activate', LicenseController.activateLicense);
router.post('/license/verify', LicenseController.verifyLicense);
router.post('/license/deactivate', LicenseController.deactivateLicense);
router.get('/license/devices', LicenseController.listDevices);
router.post('/license/devices', LicenseController.listDevices);
router.post('/license/device/revoke', LicenseController.revokeDevice);
router.post('/license/device/rename', LicenseController.renameDevice);

// Multi-Viewer Profiles (Protected by Streaming Access Token)
router.get('/profiles', streamAuthMiddleware, ProfileController.listProfiles);
router.get('/profiles/:id', streamAuthMiddleware, ProfileController.getProfile);
router.post('/profiles', streamAuthMiddleware, ProfileController.createProfile);
router.put('/profiles/:id', streamAuthMiddleware, ProfileController.updateProfile);
router.delete('/profiles/:id', streamAuthMiddleware, ProfileController.deleteProfile);
router.post('/profiles/:id/select', streamAuthMiddleware, ProfileController.selectProfile);
router.post('/profiles/sync', streamAuthMiddleware, ProfileController.syncProfiles);

export default router;
