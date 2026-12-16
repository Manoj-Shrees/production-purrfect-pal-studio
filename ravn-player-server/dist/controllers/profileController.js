"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProfileController = void 0;
const crypto_1 = __importDefault(require("crypto"));
const connection_1 = require("../db/connection");
const defaultSeedProfiles = [
    {
        id: 'profile_popcorn',
        name: 'Popcorn Patron',
        avatarColorHex: '#E50914',
        avatarIconName: 'popcorn.fill',
        isKids: false,
        preferredAudioLanguage: 'en',
        preferredSubtitleLanguage: 'off',
        soundProfile: 'subBassBloom',
        preloaderStyle: 'orbitalCosmos',
        watchHistoryCount: 14,
        lastActiveAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
    },
    {
        id: 'profile_director',
        name: "Director's Cut",
        avatarColorHex: '#00F0FF',
        avatarIconName: 'film.fill',
        isKids: false,
        preferredAudioLanguage: 'en',
        preferredSubtitleLanguage: 'en',
        soundProfile: 'crystalGlass',
        preloaderStyle: 'soundwaveSpectrum',
        watchHistoryCount: 28,
        lastActiveAt: new Date(Date.now() - 3600000).toISOString(),
        createdAt: new Date().toISOString(),
    },
    {
        id: 'profile_kids',
        name: 'Kids & Family',
        avatarColorHex: '#FFB800',
        avatarIconName: 'sparkles',
        isKids: true,
        preferredAudioLanguage: 'en',
        preferredSubtitleLanguage: 'off',
        soundProfile: 'spatialAtmosphere',
        preloaderStyle: 'glassMorphPulse',
        watchHistoryCount: 9,
        lastActiveAt: new Date(Date.now() - 86400000).toISOString(),
        createdAt: new Date().toISOString(),
    },
    {
        id: 'profile_spatial',
        name: 'Spatial Sci-Fi',
        avatarColorHex: '#B026FF',
        avatarIconName: 'visionpro.fill',
        isKids: false,
        preferredAudioLanguage: 'en',
        preferredSubtitleLanguage: 'en',
        soundProfile: 'subBassBloom',
        preloaderStyle: 'orbitalCosmos',
        watchHistoryCount: 32,
        lastActiveAt: new Date(Date.now() - 7200000).toISOString(),
        createdAt: new Date().toISOString(),
    },
    {
        id: 'profile_guest',
        name: 'Cinema Guest',
        avatarColorHex: '#00FF66',
        avatarIconName: 'theatermasks.fill',
        isKids: false,
        preferredAudioLanguage: 'en',
        preferredSubtitleLanguage: 'off',
        soundProfile: 'cinemaClassic',
        preloaderStyle: 'soundwaveSpectrum',
        watchHistoryCount: 0,
        lastActiveAt: new Date(Date.now() - 172800000).toISOString(),
        createdAt: new Date().toISOString(),
    },
];
const profileStore = new Map([
    ['default', [...defaultSeedProfiles]],
]);
function mapProfileRow(row) {
    return {
        id: row.id,
        deviceId: row.device_id || undefined,
        userId: row.user_id || undefined,
        name: row.name,
        avatarColorHex: row.avatar_color_hex || '#E50914',
        avatarIconName: row.avatar_icon_name || 'popcorn.fill',
        isKids: Boolean(row.is_kids),
        preferredAudioLanguage: row.preferred_audio_lang || 'en',
        preferredSubtitleLanguage: row.preferred_subtitle_lang || 'off',
        soundProfile: row.sound_profile || 'subBassBloom',
        preloaderStyle: row.preloader_style || 'orbitalCosmos',
        lastActiveAt: row.last_active_at ? new Date(row.last_active_at).toISOString() : undefined,
        createdAt: row.created_at ? new Date(row.created_at).toISOString() : undefined,
    };
}
class ProfileController {
    static getProfilesForDevice(deviceId) {
        const key = deviceId && deviceId.trim().length > 0 ? deviceId.trim() : 'default';
        if (!profileStore.has(key)) {
            profileStore.set(key, defaultSeedProfiles.map(p => ({ ...p, deviceId: key })));
        }
        return profileStore.get(key) || [];
    }
    static async listProfiles(req, res) {
        const deviceId = req.query.deviceId || req.headers['x-device-id'] || 'default';
        try {
            const db = (0, connection_1.getDbPool)();
            const [rows] = await db.query('SELECT * FROM ravn_viewer_profiles WHERE device_id = ? OR device_id IS NULL ORDER BY created_at ASC', [deviceId]);
            if (Array.isArray(rows) && rows.length > 0) {
                const profiles = rows.map(mapProfileRow);
                profileStore.set(deviceId, profiles);
                return res.json({
                    success: true,
                    profiles,
                    source: 'database',
                });
            }
        }
        catch {
            // Fallback to in-memory store
        }
        const profiles = ProfileController.getProfilesForDevice(deviceId);
        res.json({
            success: true,
            profiles,
            source: 'memory_store',
            count: profiles.length,
        });
    }
    static async loadProfilesForDevice(deviceId) {
        const key = deviceId && deviceId.trim().length > 0 ? deviceId.trim() : 'default';
        if (!profileStore.has(key)) {
            try {
                const db = (0, connection_1.getDbPool)();
                const [rows] = await db.query('SELECT * FROM ravn_viewer_profiles WHERE device_id = ? OR device_id IS NULL ORDER BY created_at ASC', [key]);
                if (Array.isArray(rows) && rows.length > 0) {
                    const profiles = rows.map(mapProfileRow);
                    profileStore.set(key, profiles);
                    return profiles;
                }
            }
            catch {
                // Fallback to in-memory seed
            }
        }
        return ProfileController.getProfilesForDevice(key);
    }
    static async getProfile(req, res) {
        const { id } = req.params;
        const deviceId = req.query.deviceId || req.headers['x-device-id'] || 'default';
        const profiles = await ProfileController.loadProfilesForDevice(deviceId);
        const profile = profiles.find(p => p.id === id);
        if (!profile) {
            return res.status(404).json({ success: false, error: 'Profile not found' });
        }
        res.json({ success: true, profile });
    }
    static async createProfile(req, res) {
        const { name, avatarColorHex, avatarIconName, isKids, preferredAudioLanguage, preferredSubtitleLanguage, soundProfile, preloaderStyle, } = req.body;
        if (!name || typeof name !== 'string' || name.trim().length === 0) {
            return res.status(400).json({ success: false, error: 'Profile name is required.' });
        }
        const deviceId = req.body.deviceId || req.headers['x-device-id'] || 'default';
        const newProfile = {
            id: (typeof req.body.id === 'string' && req.body.id.trim()) || `profile_${crypto_1.default.randomUUID().slice(0, 8)}`,
            deviceId,
            name: name.trim(),
            avatarColorHex: avatarColorHex || '#E50914',
            avatarIconName: avatarIconName || 'popcorn.fill',
            isKids: Boolean(isKids),
            preferredAudioLanguage: preferredAudioLanguage || 'en',
            preferredSubtitleLanguage: preferredSubtitleLanguage || 'off',
            soundProfile: soundProfile || 'subBassBloom',
            preloaderStyle: preloaderStyle || 'orbitalCosmos',
            watchHistoryCount: 0,
            lastActiveAt: new Date().toISOString(),
            createdAt: new Date().toISOString(),
        };
        try {
            const db = (0, connection_1.getDbPool)();
            await db.query(`INSERT INTO ravn_viewer_profiles (id, device_id, name, avatar_color_hex, avatar_icon_name, is_kids, preferred_audio_lang, preferred_subtitle_lang, sound_profile, preloader_style)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE name = VALUES(name), avatar_color_hex = VALUES(avatar_color_hex)`, [
                newProfile.id,
                deviceId,
                newProfile.name,
                newProfile.avatarColorHex,
                newProfile.avatarIconName,
                newProfile.isKids ? 1 : 0,
                newProfile.preferredAudioLanguage,
                newProfile.preferredSubtitleLanguage,
                newProfile.soundProfile,
                newProfile.preloaderStyle,
            ]);
        }
        catch {
            // Ignored for in-memory fallback
        }
        const list = ProfileController.getProfilesForDevice(deviceId);
        list.push(newProfile);
        profileStore.set(deviceId, list);
        res.status(201).json({
            success: true,
            message: 'Profile created successfully.',
            profile: newProfile,
        });
    }
    static async updateProfile(req, res) {
        const { id } = req.params;
        const deviceId = req.body.deviceId || req.headers['x-device-id'] || 'default';
        const list = await ProfileController.loadProfilesForDevice(deviceId);
        const index = list.findIndex(p => p.id === id);
        if (index === -1) {
            return res.status(404).json({ success: false, error: 'Profile not found.' });
        }
        const existing = list[index];
        const updated = {
            ...existing,
            name: req.body.name?.trim() || existing.name,
            avatarColorHex: req.body.avatarColorHex || existing.avatarColorHex,
            avatarIconName: req.body.avatarIconName || existing.avatarIconName,
            isKids: req.body.isKids !== undefined ? Boolean(req.body.isKids) : existing.isKids,
            preferredAudioLanguage: req.body.preferredAudioLanguage || existing.preferredAudioLanguage,
            preferredSubtitleLanguage: req.body.preferredSubtitleLanguage || existing.preferredSubtitleLanguage,
            soundProfile: req.body.soundProfile || existing.soundProfile,
            preloaderStyle: req.body.preloaderStyle || existing.preloaderStyle,
            lastActiveAt: new Date().toISOString(),
        };
        list[index] = updated;
        profileStore.set(deviceId, list);
        try {
            const db = (0, connection_1.getDbPool)();
            await db.query(`UPDATE ravn_viewer_profiles
         SET name = ?, avatar_color_hex = ?, avatar_icon_name = ?, is_kids = ?, preferred_audio_lang = ?, preferred_subtitle_lang = ?, sound_profile = ?, preloader_style = ?, last_active_at = NOW()
         WHERE id = ?`, [
                updated.name,
                updated.avatarColorHex,
                updated.avatarIconName,
                updated.isKids ? 1 : 0,
                updated.preferredAudioLanguage,
                updated.preferredSubtitleLanguage,
                updated.soundProfile,
                updated.preloaderStyle,
                id,
            ]);
        }
        catch {
            // Ignored for in-memory fallback
        }
        res.json({
            success: true,
            message: 'Profile updated successfully.',
            profile: updated,
        });
    }
    static async deleteProfile(req, res) {
        const { id } = req.params;
        const deviceId = req.query.deviceId || req.headers['x-device-id'] || 'default';
        const list = await ProfileController.loadProfilesForDevice(deviceId);
        if (list.length <= 1) {
            return res.status(400).json({ success: false, error: 'Cannot delete the only remaining profile.' });
        }
        const filtered = list.filter(p => p.id !== id);
        if (filtered.length === list.length) {
            return res.status(404).json({ success: false, error: 'Profile not found.' });
        }
        profileStore.set(deviceId, filtered);
        try {
            const db = (0, connection_1.getDbPool)();
            await db.query('DELETE FROM ravn_viewer_profiles WHERE id = ?', [id]);
        }
        catch {
            // Ignored
        }
        res.json({
            success: true,
            message: 'Profile deleted successfully.',
            remainingCount: filtered.length,
        });
    }
    static async selectProfile(req, res) {
        const { id } = req.params;
        const deviceId = req.body.deviceId || req.headers['x-device-id'] || 'default';
        const list = await ProfileController.loadProfilesForDevice(deviceId);
        const profile = list.find(p => p.id === id);
        if (!profile) {
            return res.status(404).json({ success: false, error: 'Profile not found.' });
        }
        profile.lastActiveAt = new Date().toISOString();
        res.json({
            success: true,
            message: `Profile '${profile.name}' is now active.`,
            activeProfile: profile,
        });
    }
    static async syncProfiles(req, res) {
        const deviceId = req.body.deviceId || 'default';
        const clientProfiles = req.body.profiles;
        if (!Array.isArray(clientProfiles) || clientProfiles.length === 0) {
            const serverList = ProfileController.getProfilesForDevice(deviceId);
            return res.json({ success: true, profiles: serverList });
        }
        const serverList = ProfileController.getProfilesForDevice(deviceId);
        const mergedMap = new Map();
        serverList.forEach(p => mergedMap.set(p.id, p));
        clientProfiles.forEach(p => {
            mergedMap.set(p.id, {
                ...mergedMap.get(p.id),
                ...p,
                deviceId,
                lastActiveAt: p.lastActiveAt || new Date().toISOString(),
            });
        });
        const mergedList = Array.from(mergedMap.values());
        profileStore.set(deviceId, mergedList);
        res.json({
            success: true,
            profiles: mergedList,
            syncedAt: new Date().toISOString(),
        });
    }
}
exports.ProfileController = ProfileController;
