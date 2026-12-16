export type RavnProductKey = 'suite' | 'player' | 'dm' | 'remote' | 'kine' | 'editor';
export interface ActivationDeepLinkInput {
    productType?: string;
    licenseKey: string;
    email?: string;
    token?: string;
    deviceId?: string;
}
export interface ActivationDeepLinkBundle {
    productType: RavnProductKey;
    /** Backwards-compatible per-product native custom URL schemes */
    protocolUrls: Record<string, string>;
    /** Apple Universal Links (HTTPS) that wake installed iOS/macOS/visionOS/tvOS apps directly or open the web handoff */
    universalLinks: Record<string, string>;
    /** Recommended native scheme URI for the requested product (uses real `ravn://` for DM Turbo) */
    primaryCustomUrl: string;
    /** Recommended HTTPS Universal Link for the requested product */
    primaryUniversalUrl: string;
    /** Alternate native schemes for fallback compatibility */
    fallbackCustomUrls: string[];
}
export declare class DeepLinkService {
    private static normalizeProduct;
    private static buildQueryString;
    private static normalizedBaseUrl;
    /**
     * Builds standardized custom URL scheme deep links and HTTPS Apple Universal Links
     * for direct one-tap activation across RAVN Player Pro, RAVN DM Turbo, and RAVN Remote Play.
     *
     * Note on real native Swift listeners:
     * - RAVN Remote Play (`Purrfect-pal-studio.Ravn-remote-play`) listens on `ravnremote://activate?key=...&token=...&email=...`
     * - RAVN DM Turbo (`Purrfect-pal-studio.Ravn`) listens on `ravn://activate?key=...&email=...` (legacy `swiftdm://`, alias `ravn-dm://`)
     * - RAVN Player Pro (`Purrfect-pal-studio.Ravn-Player`) uses `ravn-player://activate?key=...&token=...&email=...` (alias `ravnplayer://`)
     */
    static buildActivationLinks(input: ActivationDeepLinkInput): ActivationDeepLinkBundle;
    /**
     * Generates the official Apple App Site Association (AASA) JSON payload for Universal Links
     * on iOS, iPadOS, macOS, visionOS, and tvOS.
     */
    static buildAppleAppSiteAssociation(): {
        applinks: {
            details: {
                appIDs: string[];
                components: ({
                    '/': string;
                    comment: string;
                    '?'?: undefined;
                } | {
                    '/': string;
                    '?': {
                        product: string;
                    };
                    comment: string;
                })[];
            }[];
        };
        webcredentials: {
            apps: string[];
        };
    };
    /**
     * Public contract specification for native RAVN apps integrating direct-activation deep links.
     */
    static getPublicDeepLinkSpec(): {
        success: boolean;
        domain: string;
        appleTeamId: string;
        aasaEndpoints: string[];
        associatedDomainEntitlement: string;
        queryContract: {
            host: string;
            aliases: string[];
            parameters: {
                key: string;
                email: string;
                token: string;
                product: string;
            };
        };
        products: {
            player: {
                name: string;
                appId: string;
                bundleId: string;
                primaryScheme: string;
                fallbackSchemes: string[];
                universalLink: string;
                platforms: readonly ["macos", "ios", "visionos", "tvos"];
            };
            dm: {
                name: string;
                appId: string;
                bundleId: string;
                primaryScheme: string;
                fallbackSchemes: string[];
                universalLink: string;
                platforms: readonly ["macos", "ios"];
            };
            remote: {
                name: string;
                appId: string;
                bundleId: string;
                primaryScheme: string;
                fallbackSchemes: string[];
                universalLink: string;
                platforms: readonly ["macos", "ios", "visionos", "tvos"];
            };
        };
    };
}
