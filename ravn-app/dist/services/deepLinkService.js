import { config } from '../config.js';
export class DeepLinkService {
    static normalizeProduct(raw) {
        const p = (raw || 'player').trim().toLowerCase();
        if (p === 'player' || p === 'dm' || p === 'remote' || p === 'suite' || p === 'kine' || p === 'editor') {
            return p;
        }
        return 'player';
    }
    static buildQueryString(params) {
        const pairs = [];
        if (params.token)
            pairs.push(`token=${encodeURIComponent(params.token)}`);
        if (params.key)
            pairs.push(`key=${encodeURIComponent(params.key)}`);
        if (params.email)
            pairs.push(`email=${encodeURIComponent(params.email)}`);
        if (params.product)
            pairs.push(`product=${encodeURIComponent(params.product)}`);
        if (params.deviceId)
            pairs.push(`deviceId=${encodeURIComponent(params.deviceId)}`);
        return pairs.join('&');
    }
    static normalizedBaseUrl() {
        return (config.appBaseUrl || 'https://ravn.purrfectpal.studio').replace(/\/+$/, '');
    }
    /**
     * Builds standardized custom URL scheme deep links and HTTPS Apple Universal Links
     * for direct one-tap activation across RAVN Player Pro, RAVN DM Turbo, and RAVN Remote Play.
     *
     * Note on real native Swift listeners:
     * - RAVN Remote Play (`Purrfect-pal-studio.Ravn-remote-play`) listens on `ravnremote://activate?key=...&token=...&email=...`
     * - RAVN DM Turbo (`Purrfect-pal-studio.Ravn`) listens on `ravn://activate?key=...&email=...` (legacy `swiftdm://`, alias `ravn-dm://`)
     * - RAVN Player Pro (`Purrfect-pal-studio.Ravn-Player`) uses `ravn-player://activate?key=...&token=...&email=...` (alias `ravnplayer://`)
     */
    static buildActivationLinks(input) {
        const productType = this.normalizeProduct(input.productType);
        const key = (input.licenseKey || '').trim().toUpperCase();
        const email = (input.email || '').trim();
        const token = (input.token || '').trim();
        const deviceId = (input.deviceId || '').trim();
        const base = this.normalizedBaseUrl();
        const makeCustom = (scheme, prodTag) => {
            const qs = this.buildQueryString({
                token: token || undefined,
                key,
                email: email || undefined,
                product: prodTag,
                deviceId: deviceId || undefined,
            });
            return `${scheme}://activate?${qs}`;
        };
        const makeUniversal = (pathSuffix, prodTag) => {
            const qs = this.buildQueryString({
                key,
                email: email || undefined,
                token: token || undefined,
                product: prodTag,
            });
            return `${base}${pathSuffix}?${qs}`;
        };
        const protocolUrls = {
            suite: makeCustom('ravn', 'suite'),
            player: makeCustom('ravn-player', 'player'),
            playerAlt: makeCustom('ravnplayer', 'player'),
            // Preserves legacy `ravn-dm://` contract while exposing exact native `ravn://` listener as `dmNative`
            dm: makeCustom('ravn-dm', 'dm'),
            dmNative: makeCustom('ravn', 'dm'),
            remote: makeCustom('ravnremote', 'remote'),
            kine: makeCustom('ravn-kine', 'kine'),
            editor: makeCustom('ravn-editor', 'editor'),
        };
        const universalLinks = {
            suite: makeUniversal('/open/activate', 'suite'),
            player: makeUniversal('/open/player/activate'),
            dm: makeUniversal('/open/dm/activate'),
            remote: makeUniversal('/open/remote/activate'),
            kine: makeUniversal('/open/kine/activate'),
            editor: makeUniversal('/open/editor/activate'),
        };
        const primaryCustomUrl = productType === 'dm'
            ? protocolUrls.dmNative
            : productType === 'remote'
                ? protocolUrls.remote
                : productType === 'player'
                    ? protocolUrls.player
                    : productType === 'kine'
                        ? protocolUrls.kine
                        : productType === 'editor'
                            ? protocolUrls.editor
                            : protocolUrls.suite;
        const fallbackCustomUrls = productType === 'dm'
            ? [protocolUrls.dm, makeCustom('swiftdm', 'dm')]
            : productType === 'player'
                ? [protocolUrls.playerAlt, makeCustom('ravn', 'player')]
                : productType === 'remote'
                    ? [makeCustom('ravn-remote', 'remote'), makeCustom('ravn', 'remote')]
                    : [protocolUrls.player, protocolUrls.dmNative, protocolUrls.remote];
        return {
            productType,
            protocolUrls,
            universalLinks,
            primaryCustomUrl,
            primaryUniversalUrl: universalLinks[productType] || universalLinks.player,
            fallbackCustomUrls,
        };
    }
    /**
     * Generates the official Apple App Site Association (AASA) JSON payload for Universal Links
     * on iOS, iPadOS, macOS, visionOS, and tvOS.
     */
    static buildAppleAppSiteAssociation() {
        const teamId = config.deepLinks.appleTeamId;
        const apps = config.deepLinks.apps;
        const playerAppId = `${teamId}.${apps.player.bundleId}`;
        const dmAppId = `${teamId}.${apps.dm.bundleId}`;
        const remoteAppId = `${teamId}.${apps.remote.bundleId}`;
        return {
            applinks: {
                details: [
                    {
                        appIDs: [playerAppId],
                        components: [
                            { '/': '/party/*', comment: 'RAVN Player Pro Watch Together party invite links' },
                            { '/': '/open/player/*', comment: 'RAVN Player Pro direct activation & launch' },
                            { '/': '/open/activate', '?': { product: 'player' }, comment: 'RAVN Player Pro universal activation' },
                            { '/': '/activate', '?': { product: 'player' }, comment: 'RAVN Player Pro activation terminal' },
                        ],
                    },
                    {
                        appIDs: [dmAppId],
                        components: [
                            { '/': '/open/dm/*', comment: 'RAVN Download Manager Turbo direct activation & launch' },
                            { '/': '/open/activate', '?': { product: 'dm' }, comment: 'RAVN DM Turbo universal activation' },
                            { '/': '/activate', '?': { product: 'dm' }, comment: 'RAVN DM Turbo activation terminal' },
                        ],
                    },
                    {
                        appIDs: [remoteAppId],
                        components: [
                            { '/': '/open/remote/*', comment: 'RAVN Remote Play direct activation & launch' },
                            { '/': '/open/activate', '?': { product: 'remote' }, comment: 'RAVN Remote Play universal activation' },
                            { '/': '/activate', '?': { product: 'remote' }, comment: 'RAVN Remote Play activation terminal' },
                        ],
                    },
                ],
            },
            webcredentials: {
                apps: [playerAppId, dmAppId, remoteAppId],
            },
        };
    }
    /**
     * Public contract specification for native RAVN apps integrating direct-activation deep links.
     */
    static getPublicDeepLinkSpec() {
        const teamId = config.deepLinks.appleTeamId;
        const base = this.normalizedBaseUrl();
        const apps = config.deepLinks.apps;
        return {
            success: true,
            domain: base,
            appleTeamId: teamId,
            aasaEndpoints: [
                `${base}/.well-known/apple-app-site-association`,
                `${base}/apple-app-site-association`,
            ],
            associatedDomainEntitlement: `applinks:${base.replace(/^https?:\/\//, '')}`,
            queryContract: {
                host: 'activate',
                aliases: ['license'],
                parameters: {
                    key: 'Required — Official RAVN license key (RAVN-XXXX-XXXX-XXXX-XXXX)',
                    email: 'Optional — Registered email address (recommended for online binding)',
                    token: 'Optional — Base64 Ed25519 signed activation token for instant offline verification',
                    product: 'Optional — Target product identifier (player | dm | remote | suite)',
                },
            },
            products: {
                player: {
                    name: apps.player.name,
                    appId: `${teamId}.${apps.player.bundleId}`,
                    bundleId: apps.player.bundleId,
                    primaryScheme: `${apps.player.primaryScheme}://activate`,
                    fallbackSchemes: apps.player.fallbackSchemes.map((s) => `${s}://activate`),
                    universalLink: `${base}${apps.player.universalPath}`,
                    platforms: apps.player.platforms,
                },
                dm: {
                    name: apps.dm.name,
                    appId: `${teamId}.${apps.dm.bundleId}`,
                    bundleId: apps.dm.bundleId,
                    primaryScheme: `${apps.dm.primaryScheme}://activate`,
                    fallbackSchemes: apps.dm.fallbackSchemes.map((s) => `${s}://activate`),
                    universalLink: `${base}${apps.dm.universalPath}`,
                    platforms: apps.dm.platforms,
                },
                remote: {
                    name: apps.remote.name,
                    appId: `${teamId}.${apps.remote.bundleId}`,
                    bundleId: apps.remote.bundleId,
                    primaryScheme: `${apps.remote.primaryScheme}://activate`,
                    fallbackSchemes: apps.remote.fallbackSchemes.map((s) => `${s}://activate`),
                    universalLink: `${base}${apps.remote.universalPath}`,
                    platforms: apps.remote.platforms,
                },
            },
        };
    }
}
