"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const mediaController_1 = require("../controllers/mediaController");
const chunkedUploadController_1 = require("../controllers/chunkedUploadController");
const subtitleController_1 = require("../controllers/subtitleController");
const streamController_1 = require("../controllers/streamController");
const authController_1 = require("../controllers/authController");
const remoteSyncController_1 = require("../controllers/remoteSyncController");
const watchPartyController_1 = require("../controllers/watchPartyController");
const drmController_1 = require("../controllers/drmController");
const licenseController_1 = require("../controllers/licenseController");
const profileController_1 = require("../controllers/profileController");
const settingsController_1 = require("../controllers/settingsController");
const adminAuth_1 = require("../middleware/adminAuth");
const streamAuth_1 = require("../middleware/streamAuth");
const connection_1 = require("../db/connection");
const streamTelemetry_1 = require("../services/streamTelemetry");
const router = (0, express_1.Router)();
// Health Check (compatible with PurrfectServerHealth in Ravn Player iOS/macOS)
router.get('/health', async (_req, res) => {
    let mediaCount = 0;
    try {
        const db = (0, connection_1.getDbPool)();
        const [rows] = await db.query('SELECT COUNT(*) AS count FROM ravn_media_items');
        mediaCount = Number(rows?.[0]?.count || 0);
    }
    catch {
        // Non-blocking health check
    }
    const requiresStreamToken = await (0, streamAuth_1.isStreamTokenRequired)().catch(() => true);
    res.json({
        status: 'healthy',
        service: 'ravn-stream-server',
        serverName: 'Purrfect Pal Studio Cinema Engine',
        version: '2.5.0',
        requiresStreamToken,
        activeStreams: streamTelemetry_1.streamTelemetry.getSummary().activeStreamsNow,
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
router.post('/auth/login', authController_1.AuthController.login);
router.get('/auth/me', authController_1.AuthController.me);
// Media Library & Admin Upload / Management (Client reads protected by Streaming Access Token)
router.get('/media', streamAuth_1.streamAuthMiddleware, mediaController_1.MediaController.listMedia);
router.get('/media/continue-watching', streamAuth_1.streamAuthMiddleware, mediaController_1.MediaController.getContinueWatching);
router.get('/media/thumbnail/:filename', streamAuth_1.streamAuthMiddleware, mediaController_1.MediaController.getThumbnail);
router.post('/media/upload', adminAuth_1.adminAuthMiddleware, mediaController_1.mediaUploadMiddleware, mediaController_1.MediaController.uploadMedia);
router.post('/media/scan', adminAuth_1.adminAuthMiddleware, mediaController_1.MediaController.scanLibrary);
router.get('/media/:id/subtitles', streamAuth_1.streamAuthMiddleware, subtitleController_1.SubtitleController.listSubtitles);
router.get('/media/:id/subtitles/:trackId', streamAuth_1.streamAuthMiddleware, subtitleController_1.SubtitleController.serveSubtitle);
router.get('/media/:id', streamAuth_1.streamAuthMiddleware, mediaController_1.MediaController.getMediaDetail);
router.delete('/media/:id', adminAuth_1.adminAuthMiddleware, mediaController_1.MediaController.deleteMedia);
// Dedicated Purrfect Pal Studio Admin App Endpoints
router.get('/admin/stats', adminAuth_1.adminAuthMiddleware, mediaController_1.MediaController.getAdminStats);
router.get('/admin/settings', adminAuth_1.adminAuthMiddleware, settingsController_1.SettingsController.getSettings);
router.put('/admin/settings', adminAuth_1.adminAuthMiddleware, settingsController_1.SettingsController.updateSettings);
router.get('/admin/stream-tokens', adminAuth_1.adminAuthMiddleware, settingsController_1.SettingsController.listStreamTokens);
router.post('/admin/stream-tokens', adminAuth_1.adminAuthMiddleware, settingsController_1.SettingsController.createStreamToken);
router.post('/admin/stream-tokens/:id/revoke', adminAuth_1.adminAuthMiddleware, settingsController_1.SettingsController.revokeStreamToken);
router.post('/admin/stream-tokens/:id/reactivate', adminAuth_1.adminAuthMiddleware, settingsController_1.SettingsController.reactivateStreamToken);
router.delete('/admin/stream-tokens/:id', adminAuth_1.adminAuthMiddleware, settingsController_1.SettingsController.deleteStreamToken);
router.get('/admin/sessions', adminAuth_1.adminAuthMiddleware, mediaController_1.MediaController.listActiveSessions);
router.delete('/admin/sessions/:id', adminAuth_1.adminAuthMiddleware, mediaController_1.MediaController.terminateSession);
router.post('/admin/sessions/:id/terminate', adminAuth_1.adminAuthMiddleware, mediaController_1.MediaController.terminateSession);
router.post('/admin/media/upload/init', adminAuth_1.adminAuthMiddleware, chunkedUploadController_1.ChunkedUploadController.initUpload);
router.put('/admin/media/upload/:uploadId/chunk/:index', adminAuth_1.adminAuthMiddleware, chunkedUploadController_1.ChunkedUploadController.uploadChunk);
router.get('/admin/media/upload/:uploadId/status', adminAuth_1.adminAuthMiddleware, chunkedUploadController_1.ChunkedUploadController.getUploadStatus);
router.post('/admin/media/upload/:uploadId/complete', adminAuth_1.adminAuthMiddleware, chunkedUploadController_1.ChunkedUploadController.completeUpload);
router.delete('/admin/media/upload/:uploadId', adminAuth_1.adminAuthMiddleware, chunkedUploadController_1.ChunkedUploadController.abortUpload);
router.post('/admin/media/upload', adminAuth_1.adminAuthMiddleware, mediaController_1.mediaUploadMiddleware, mediaController_1.MediaController.uploadMedia);
router.post('/admin/media/:id/subtitles', adminAuth_1.adminAuthMiddleware, subtitleController_1.subtitleUploadMiddleware, subtitleController_1.SubtitleController.uploadSubtitle);
router.delete('/admin/media/:id/subtitles/:trackId', adminAuth_1.adminAuthMiddleware, subtitleController_1.SubtitleController.deleteSubtitle);
router.put('/admin/media/:id', adminAuth_1.adminAuthMiddleware, mediaController_1.mediaUploadMiddleware, mediaController_1.MediaController.updateMedia);
router.delete('/admin/media/:id', adminAuth_1.adminAuthMiddleware, mediaController_1.MediaController.deleteMedia);
router.get('/admin/homepage', adminAuth_1.adminAuthMiddleware, streamController_1.StreamController.getCatalog);
router.post('/admin/homepage', adminAuth_1.adminAuthMiddleware, streamController_1.StreamController.updateCatalog);
router.post('/admin/catalog/rebuild', adminAuth_1.adminAuthMiddleware, streamController_1.StreamController.rebuildCatalog);
// Digital Rights Management (DRM) & Key Delivery (must be registered BEFORE /stream/:id/:segment)
router.get('/stream/drm/status', streamAuth_1.streamAuthMiddleware, drmController_1.DRMController.getDrmStatus);
router.get('/stream/drm/certificate.der', streamAuth_1.streamAuthMiddleware, drmController_1.DRMController.getCertificate);
router.post('/stream/drm/license', streamAuth_1.streamAuthMiddleware, drmController_1.DRMController.acquireLicense);
router.get('/stream/drm/key', streamAuth_1.streamAuthMiddleware, drmController_1.DRMController.getAesKey);
router.get('/stream/drm/key/:keyId', streamAuth_1.streamAuthMiddleware, drmController_1.DRMController.getAesKey);
router.post('/stream/drm/clearkey', streamAuth_1.streamAuthMiddleware, drmController_1.DRMController.clearKeyLicense);
// Streaming & Transcoding Engine (Requires valid Streaming Access Token)
router.get('/stream/catalog', streamAuth_1.streamAuthMiddleware, streamController_1.StreamController.getCatalog);
router.put('/stream/catalog', adminAuth_1.adminAuthMiddleware, streamController_1.StreamController.updateCatalog);
router.post('/stream/catalog', adminAuth_1.adminAuthMiddleware, streamController_1.StreamController.updateCatalog);
router.post('/stream/progress', streamAuth_1.streamAuthMiddleware, streamController_1.StreamController.updateProgress);
router.get('/stream/:id/direct', streamAuth_1.streamAuthMiddleware, streamController_1.StreamController.directStream);
router.get('/stream/:id/abr.m3u8', streamAuth_1.streamAuthMiddleware, streamController_1.StreamController.abrMasterPlaylist);
router.get('/stream/:id/variant/:quality/playlist.m3u8', streamAuth_1.streamAuthMiddleware, streamController_1.StreamController.hlsVariantPlaylist);
router.get('/stream/:id/variant/:quality/:segment', streamAuth_1.streamAuthMiddleware, streamController_1.StreamController.hlsVariantSegment);
router.get('/stream/:id/master.m3u8', streamAuth_1.streamAuthMiddleware, streamController_1.StreamController.hlsPlaylist);
router.post('/stream/:id/progress', streamAuth_1.streamAuthMiddleware, streamController_1.StreamController.updateProgress);
router.get('/stream/:id/:segment', streamAuth_1.streamAuthMiddleware, streamController_1.StreamController.hlsSegment);
// Device Registry, AirPlay & Remote Control
router.post('/devices/register', streamAuth_1.streamAuthMiddleware, remoteSyncController_1.RemoteSyncController.registerDevice);
router.get('/devices/available', streamAuth_1.streamAuthMiddleware, remoteSyncController_1.RemoteSyncController.listAvailableDevices);
router.post('/devices/command', streamAuth_1.streamAuthMiddleware, remoteSyncController_1.RemoteSyncController.sendCommand);
// Watch Together Cloud Rooms & Real-Time Playback Coordination
router.get('/party/rooms', watchPartyController_1.WatchPartyController.listRooms);
router.post('/party/rooms', watchPartyController_1.WatchPartyController.createRoom);
router.get('/party/rooms/:code', watchPartyController_1.WatchPartyController.getRoom);
router.post('/party/rooms/:code/join', watchPartyController_1.WatchPartyController.joinRoom);
router.post('/party/rooms/:code/leave', watchPartyController_1.WatchPartyController.leaveRoom);
router.post('/party/rooms/:code/sync', watchPartyController_1.WatchPartyController.syncRoom);
router.delete('/party/rooms/:code', watchPartyController_1.WatchPartyController.deleteRoom);
// Ravn Cinema Pro License Key Activation & Verification Portal
router.get('/license', licenseController_1.LicenseController.getLicenseInfo);
router.post('/license', licenseController_1.LicenseController.activateLicense);
router.post('/license/activate', licenseController_1.LicenseController.activateLicense);
router.post('/license/verify', licenseController_1.LicenseController.verifyLicense);
router.post('/license/deactivate', licenseController_1.LicenseController.deactivateLicense);
router.get('/license/devices', licenseController_1.LicenseController.listDevices);
router.post('/license/devices', licenseController_1.LicenseController.listDevices);
router.post('/license/device/revoke', licenseController_1.LicenseController.revokeDevice);
router.post('/license/device/rename', licenseController_1.LicenseController.renameDevice);
// Multi-Viewer Profiles (Protected by Streaming Access Token)
router.get('/profiles', streamAuth_1.streamAuthMiddleware, profileController_1.ProfileController.listProfiles);
router.get('/profiles/:id', streamAuth_1.streamAuthMiddleware, profileController_1.ProfileController.getProfile);
router.post('/profiles', streamAuth_1.streamAuthMiddleware, profileController_1.ProfileController.createProfile);
router.put('/profiles/:id', streamAuth_1.streamAuthMiddleware, profileController_1.ProfileController.updateProfile);
router.delete('/profiles/:id', streamAuth_1.streamAuthMiddleware, profileController_1.ProfileController.deleteProfile);
router.post('/profiles/:id/select', streamAuth_1.streamAuthMiddleware, profileController_1.ProfileController.selectProfile);
router.post('/profiles/sync', streamAuth_1.streamAuthMiddleware, profileController_1.ProfileController.syncProfiles);
exports.default = router;
