"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CatalogBuilder = void 0;
exports.resolveBaseApiUrl = resolveBaseApiUrl;
exports.absolutizeServerUrl = absolutizeServerUrl;
exports.normalizeVRMode = normalizeVRMode;
exports.mapMediaRowToStreamItem = mapMediaRowToStreamItem;
exports.emptyCatalog = emptyCatalog;
exports.normalizeCatalogUrls = normalizeCatalogUrls;
const config_1 = require("../config");
const connection_1 = require("../db/connection");
const client_1 = require("../redis/client");
const CATALOG_CACHE_KEY = 'purrfect:stream:catalog';
const HOMEPAGE_ROW_ID = 'main_homepage';
/**
 * Resolves the external origin + mount prefix for stream & artwork URLs.
 * Requests proxied via nginx at https://ravn.purrfectpal.studio/player-api/... receive /player-api prefix;
 * direct requests receive /api prefix unless X-Forwarded-Prefix overrides it.
 */
function resolveBaseApiUrl(req) {
    if (!req) {
        return `${config_1.config.publicBaseUrl}${config_1.config.playerApiPrefix}`;
    }
    const forwardedProto = typeof req.headers['x-forwarded-proto'] === 'string'
        ? req.headers['x-forwarded-proto'].split(',')[0].trim()
        : req.protocol || 'https';
    const forwardedHost = typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host'].split(',')[0].trim()
        : (req.get('host') || '');
    const explicitPrefix = typeof req.headers['x-forwarded-prefix'] === 'string'
        ? req.headers['x-forwarded-prefix'].trim().replace(/\/+$/, '')
        : '';
    if (!forwardedHost) {
        return `${config_1.config.publicBaseUrl}${config_1.config.playerApiPrefix}`;
    }
    const isLocal = forwardedHost.startsWith('localhost') || forwardedHost.startsWith('127.0.0.1');
    const proto = isLocal ? 'http' : forwardedProto;
    const prefix = explicitPrefix || (isLocal ? '/api' : config_1.config.playerApiPrefix);
    return `${proto}://${forwardedHost}${prefix}`;
}
function absolutizeServerUrl(rawUrl, req) {
    if (!rawUrl || !rawUrl.trim())
        return undefined;
    const trimmed = rawUrl.trim();
    const baseApi = resolveBaseApiUrl(req);
    const baseOrigin = baseApi.replace(/\/(player-api|api(\/v1)?)$/, '');
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
        return trimmed;
    }
    if (trimmed.startsWith('/player-api/') || trimmed.startsWith('/api/v1/') || trimmed.startsWith('/api/')) {
        const cleanRel = trimmed.replace(/^\/(player-api|api\/v1|api)/, '');
        return `${baseApi}${cleanRel}`;
    }
    if (trimmed.startsWith('/')) {
        return `${baseOrigin}${trimmed}`;
    }
    return `${baseApi}/${trimmed}`;
}
function parseJsonArray(raw, fallback = []) {
    if (Array.isArray(raw)) {
        return raw.map(v => String(v).trim()).filter(Boolean);
    }
    if (typeof raw === 'string' && raw.trim().length > 0) {
        try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
                return parsed.map(v => String(v).trim()).filter(Boolean);
            }
        }
        catch {
            return raw.split(',').map(v => v.trim()).filter(Boolean);
        }
    }
    return fallback;
}
function normalizeVRMode(rawMode, title) {
    const validModes = new Set([
        '2D Standard',
        '3D Side-by-Side (Half)',
        '3D Side-by-Side (Full)',
        '3D Over-Under (Top/Bottom)',
        '3D Anaglyph (Red / Cyan)',
        'VR 180° Spatial',
        'VR 360° Equirectangular',
        'Apple Spatial Video (MV-HEVC)',
        'PlayStation VR2 (Direct HMD Mode)'
    ]);
    if (rawMode && validModes.has(rawMode)) {
        return { is3D: rawMode !== '2D Standard', vrMode: rawMode };
    }
    const lower = `${rawMode || ''} ${title}`.toLowerCase();
    if (lower.includes('360') || lower.includes('vr360'))
        return { is3D: true, vrMode: 'VR 360° Equirectangular' };
    if (lower.includes('180') || lower.includes('vr180'))
        return { is3D: true, vrMode: 'VR 180° Spatial' };
    if (lower.includes('spatial') || lower.includes('mv-hevc'))
        return { is3D: true, vrMode: 'Apple Spatial Video (MV-HEVC)' };
    if (lower.includes('psvr') || lower.includes('ps vr'))
        return { is3D: true, vrMode: 'PlayStation VR2 (Direct HMD Mode)' };
    if (lower.includes('sbs_full') || lower.includes('full sbs'))
        return { is3D: true, vrMode: '3D Side-by-Side (Full)' };
    if (lower.includes('sbs') || lower.includes('hsbs'))
        return { is3D: true, vrMode: '3D Side-by-Side (Half)' };
    if (lower.includes('ou') || lower.includes('over_under') || lower.includes('tab'))
        return { is3D: true, vrMode: '3D Over-Under (Top/Bottom)' };
    if (lower.includes('anaglyph'))
        return { is3D: true, vrMode: '3D Anaglyph (Red / Cyan)' };
    return { is3D: false, vrMode: '2D Standard' };
}
function mapMediaRowToStreamItem(row, req) {
    const baseApi = resolveBaseApiUrl(req);
    const vrInfo = normalizeVRMode(row.vr_mode, row.title || '');
    const is3D = Boolean(row.is_3d) || vrInfo.is3D;
    const categoriesList = parseJsonArray(row.category_name || row.genre, ['Latest Releases']);
    if (is3D && !categoriesList.includes('3D & Spatial')) {
        categoriesList.push('3D & Spatial');
    }
    const posterAbs = absolutizeServerUrl(row.thumbnail_url, req);
    const backdropAbs = absolutizeServerUrl(row.backdrop_url || row.thumbnail_url, req);
    return {
        id: row.id,
        title: row.title,
        tagline: row.tagline || undefined,
        synopsis: row.overview || 'Streamed directly from Purrfect Pal Studio Cinema Engine.',
        streamURL: `${baseApi}/stream/${encodeURIComponent(row.id)}/direct`,
        backupStreamURL: `${baseApi}/stream/${encodeURIComponent(row.id)}/master.m3u8`,
        posterURL: posterAbs,
        backdropURL: backdropAbs,
        duration: Number(row.duration_seconds || 0),
        releaseYear: Number(row.release_year || 2026),
        maturityRating: row.maturity_rating || 'TV-MA',
        matchPercentage: Number(row.match_percentage || 98),
        resolution: row.resolution || '1080p',
        hdrFormat: row.hdr_format || undefined,
        audioChannels: row.audio_channels || '5.1 Surround',
        videoCodec: row.video_codec ? String(row.video_codec).toUpperCase() : undefined,
        audioCodec: row.audio_codec ? String(row.audio_codec).toUpperCase() : undefined,
        categories: categoriesList,
        is3D,
        defaultVRMode: vrInfo.vrMode,
        trendingRank: row.trending_rank ? Number(row.trending_rank) : undefined,
        isOriginal: row.is_original !== undefined ? Boolean(row.is_original) : true,
        isNewRelease: row.is_new_release !== undefined ? Boolean(row.is_new_release) : true,
        cast: parseJsonArray(row.cast_members),
        director: row.director || undefined,
        audioLanguages: parseJsonArray(row.audio_languages, ['English [Original]']),
        subtitleLanguages: parseJsonArray(row.subtitle_languages, ['English [CC]']),
        hasAutoSubtitles: true,
        drmType: row.drm_type || undefined,
        mediaType: row.media_type === 'audio' ? 'audio' : 'video',
        fileSizeBytes: Number(row.file_size || 0),
        isFeatured: Boolean(row.is_featured),
        isTop10: Boolean(row.is_top10),
        createdAt: row.created_at ? new Date(row.created_at).toISOString() : undefined
    };
}
function emptyCatalog() {
    return {
        featured: [],
        top10: [],
        categories: [],
        continueWatching: []
    };
}
function normalizeCatalogUrls(catalog, req) {
    const fixItem = (item) => ({
        ...item,
        streamURL: absolutizeServerUrl(item.streamURL, req) || item.streamURL,
        backupStreamURL: absolutizeServerUrl(item.backupStreamURL, req),
        posterURL: absolutizeServerUrl(item.posterURL, req),
        backdropURL: absolutizeServerUrl(item.backdropURL, req)
    });
    return {
        featured: (catalog.featured || []).map(fixItem),
        top10: (catalog.top10 || []).map(fixItem),
        categories: (catalog.categories || []).map(cat => ({
            ...cat,
            items: (cat.items || []).map(fixItem)
        })),
        continueWatching: (catalog.continueWatching || []).map(fixItem)
    };
}
class CatalogBuilder {
    /**
     * Builds catalog purely from real uploaded/indexed rows in `ravn_media_items`.
     * Returns an empty catalog (triggering "Coming Soon" in Ravn Player) if 0 videos exist.
     */
    static async buildCatalogFromDatabase(req) {
        const db = (0, connection_1.getDbPool)();
        const [rows] = await db.query('SELECT * FROM ravn_media_items ORDER BY is_featured DESC, COALESCE(trending_rank, 999) ASC, created_at DESC LIMIT 100');
        if (!rows || rows.length === 0) {
            return emptyCatalog();
        }
        const items = rows.map((row) => mapMediaRowToStreamItem(row, req));
        const explicitFeatured = items.filter(i => i.isFeatured);
        const featured = explicitFeatured.length > 0 ? explicitFeatured : [items[0]];
        const explicitTop10 = items
            .filter(i => i.isTop10 || (i.trendingRank && i.trendingRank >= 1 && i.trendingRank <= 10))
            .sort((a, b) => (a.trendingRank || 99) - (b.trendingRank || 99));
        const top10 = (explicitTop10.length > 0 ? explicitTop10 : items.slice(0, 10)).map((item, idx) => ({
            ...item,
            trendingRank: item.trendingRank || idx + 1
        }));
        // Build dynamic shelves grouped by category
        const categoryBuckets = new Map();
        for (const item of items) {
            for (const rawCat of item.categories) {
                const catName = rawCat.trim();
                if (!catName)
                    continue;
                if (!categoryBuckets.has(catName)) {
                    categoryBuckets.set(catName, []);
                }
                categoryBuckets.get(catName).push(item);
            }
        }
        const categories = [];
        categories.push({
            id: 'cat_latest_releases',
            name: 'Latest Releases on Purrfect Pal Studio',
            subtitle: 'Newly premiered 4K/HDR & Spatial streams',
            slug: 'latest-releases',
            items: items.slice(0, 20)
        });
        const spatialItems = items.filter(i => i.is3D);
        if (spatialItems.length > 0) {
            categories.push({
                id: 'cat_spatial_vr',
                name: '3D & Spatial Cinema',
                subtitle: 'Stereoscopic & VR experiences for Apple Vision Pro & PS VR2',
                slug: 'spatial-3d',
                items: spatialItems
            });
        }
        for (const [name, bucketItems] of categoryBuckets.entries()) {
            const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'category';
            if (slug === 'latest-releases' || slug === '3d-spatial')
                continue;
            categories.push({
                id: `cat_${slug}`,
                name,
                subtitle: undefined,
                slug,
                items: bucketItems
            });
        }
        return {
            featured,
            top10,
            categories,
            continueWatching: []
        };
    }
    static async persistCatalog(catalog) {
        const json = JSON.stringify(catalog);
        await client_1.cache.set(CATALOG_CACHE_KEY, json, 86400 * 30).catch(() => null);
        try {
            const db = (0, connection_1.getDbPool)();
            await db.query(`INSERT INTO ravn_homepage_catalog (id, catalog_json) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE catalog_json = VALUES(catalog_json)`, [HOMEPAGE_ROW_ID, json]);
        }
        catch (err) {
            console.warn('Could not persist homepage catalog to MySQL:', err.message);
        }
    }
    static async rebuildAndPersistFromDb(req) {
        const fresh = await CatalogBuilder.buildCatalogFromDatabase(req);
        await CatalogBuilder.persistCatalog(fresh);
        return fresh;
    }
    static async getPersistedCatalog(req) {
        // 1. Check live DB first if catalog was rebuilt or empty
        try {
            const cached = await client_1.cache.get(CATALOG_CACHE_KEY);
            if (cached) {
                const parsed = JSON.parse(cached);
                return normalizeCatalogUrls(parsed, req);
            }
        }
        catch {
            // Fallback to MySQL
        }
        try {
            const db = (0, connection_1.getDbPool)();
            const [savedRows] = await db.query('SELECT catalog_json FROM ravn_homepage_catalog WHERE id = ?', [HOMEPAGE_ROW_ID]);
            if (savedRows && savedRows.length > 0 && savedRows[0].catalog_json) {
                const parsed = JSON.parse(savedRows[0].catalog_json);
                await client_1.cache.set(CATALOG_CACHE_KEY, savedRows[0].catalog_json, 86400 * 30).catch(() => null);
                return normalizeCatalogUrls(parsed, req);
            }
        }
        catch {
            // Fall through to DB rebuild
        }
        return CatalogBuilder.rebuildAndPersistFromDb(req);
    }
}
exports.CatalogBuilder = CatalogBuilder;
