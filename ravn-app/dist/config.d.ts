export declare const config: {
    port: number;
    nodeEnv: string;
    appBaseUrl: string;
    db: {
        host: string;
        port: number;
        user: string;
        password: string;
        database: string;
        connectionLimit: number;
    };
    redis: {
        host: string;
        port: number;
    };
    stripe: {
        secretKey: string;
        publishableKey: string;
        webhookSecret: string;
        logoUrl: string;
        successUrl: string;
        cancelUrl: string;
        plans: {
            monthly: {
                id: string;
                priceId: string;
                name: string;
                priceCents: number;
                maxDevices: number;
            };
            annual: {
                id: string;
                priceId: string;
                name: string;
                priceCents: number;
                maxDevices: number;
            };
            lifetime: {
                id: string;
                priceId: string;
                name: string;
                priceCents: number;
                maxDevices: number;
            };
            family: {
                id: string;
                priceId: string;
                name: string;
                priceCents: number;
                maxDevices: number;
            };
            seat_addon: {
                id: string;
                priceId: string;
                name: string;
                priceCents: number;
                maxDevices: number;
            };
            proplus_monthly: {
                id: string;
                priceId: string;
                name: string;
                priceCents: number;
                maxDevices: number;
            };
            proplus_annual: {
                id: string;
                priceId: string;
                name: string;
                priceCents: number;
                maxDevices: number;
            };
        };
    };
    relay: {
        edgeEnabled: boolean;
        defaultPort: number;
        tokenTtlSeconds: number;
        appleBundleId: string;
        allowSandboxStoreKit: boolean;
    };
    allowMemoryFallback: boolean;
    appleReview: {
        enabled: boolean;
        strictIp: boolean;
        allowLocalhost: boolean;
        licenseKey: string;
        email: string;
        secret: string;
        allowedIps: string[];
        tokenTtlHours: number;
        maxDevices: number;
        expiresAt: string;
    };
    crypto: {
        privateKey: string;
        publicKey: string;
    };
    email: {
        host: string;
        port: number;
        secure: boolean;
        user: string;
        pass: string;
        from: string;
    };
    admin: {
        apiKey: string;
        adminKey: string;
        proxyKey: string;
        jwtSecret: string;
    };
    downloads: {
        player: {
            macosUrl: string;
            iosUrl: string;
            visionosUrl: string;
            tvosUrl: string;
        };
        dm: {
            macosUrl: string;
            iosUrl: string;
        };
        remote: {
            macosUrl: string;
            iosUrl: string;
            visionosUrl: string;
            tvosUrl: string;
            androidUrl: string;
            windowsUrl: string;
        };
    };
    deepLinks: {
        appleTeamId: string;
        apps: {
            player: {
                name: string;
                bundleId: string;
                primaryScheme: string;
                fallbackSchemes: string[];
                universalPath: string;
                platforms: readonly ["macos", "ios", "visionos", "tvos"];
            };
            dm: {
                name: string;
                bundleId: string;
                primaryScheme: string;
                legacyScheme: string;
                fallbackSchemes: string[];
                universalPath: string;
                platforms: readonly ["macos", "ios"];
            };
            remote: {
                name: string;
                bundleId: string;
                primaryScheme: string;
                fallbackSchemes: string[];
                universalPath: string;
                platforms: readonly ["macos", "ios", "visionos", "tvos"];
            };
            kine: {
                name: string;
                bundleId: string;
                primaryScheme: string;
                fallbackSchemes: string[];
                universalPath: string;
                platforms: readonly ["macos"];
            };
            editor: {
                name: string;
                bundleId: string;
                primaryScheme: string;
                fallbackSchemes: string[];
                universalPath: string;
                platforms: readonly ["macos"];
            };
        };
    };
};
