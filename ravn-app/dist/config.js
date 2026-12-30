import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// Explicitly load ravn-backend/.env
const envPath = path.resolve(__dirname, '../.env');
if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
}
dotenv.config();
export const config = {
    port: parseInt(process.env.PORT || '3000', 10),
    nodeEnv: process.env.NODE_ENV || 'production',
    appBaseUrl: process.env.APP_BASE_URL || 'https://ravn.purrfectpal.studio',
    db: {
        host: process.env.DB_HOST || '127.0.0.1',
        port: parseInt(process.env.DB_PORT || '3306', 10),
        user: process.env.DB_USER || 'ravn_user',
        password: process.env.DB_PASSWORD || 'ravn_super_secret_password_2026',
        database: process.env.DB_NAME || 'ravn_db',
        connectionLimit: 15,
    },
    redis: {
        host: process.env.REDIS_HOST || '127.0.0.1',
        port: parseInt(process.env.REDIS_PORT || '6379', 10),
    },
    stripe: {
        secretKey: process.env.STRIPE_SECRET_KEY || '',
        publishableKey: process.env.STRIPE_PUBLISHABLE_KEY || 'pk_live_51QZ0jqCr1bc7EQACqZqkOVdRA8KTakavMewoC7IaQkM5rhBV3R38YPaAfhvyxtc75Gljnu4SVkT22t8Xe6n1cfHc00N8sGTGOa',
        webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || 'whsec_mock',
        logoUrl: process.env.STRIPE_LOGO_URL || '',
        successUrl: process.env.STRIPE_SUCCESS_URL || 'https://ravn.purrfectpal.studio/success?session_id={CHECKOUT_SESSION_ID}',
        cancelUrl: process.env.STRIPE_CANCEL_URL || 'https://ravn.purrfectpal.studio/',
        plans: {
            monthly: {
                id: 'plan_monthly',
                priceId: process.env.STRIPE_PRICE_MONTHLY || 'price_monthly_sample',
                name: 'Ravn Pro Monthly',
                priceCents: 599,
                maxDevices: 1,
            },
            annual: {
                id: 'plan_annual',
                priceId: process.env.STRIPE_PRICE_ANNUAL || 'price_annual_sample',
                name: 'Ravn Pro Annual',
                priceCents: 4999,
                maxDevices: 1,
            },
            lifetime: {
                id: 'plan_lifetime',
                priceId: process.env.STRIPE_PRICE_LIFETIME || 'price_lifetime_sample',
                name: 'Ravn Ultra Lifetime',
                priceCents: 9999,
                maxDevices: 2,
            },
            family: {
                id: 'plan_family',
                priceId: process.env.STRIPE_PRICE_FAMILY || 'price_family_sample',
                name: 'Ravn Family & Team Pass (5 Macs)',
                priceCents: 14999,
                maxDevices: 5,
            },
            seat_addon: {
                id: 'plan_seat_addon',
                priceId: process.env.STRIPE_PRICE_SEAT_ADDON || 'price_seat_addon_sample',
                name: 'Ravn Extra Mac Seat Add-on (+1 Mac)',
                priceCents: 2499,
                maxDevices: 1,
            },
            proplus_monthly: {
                id: 'plan_proplus_monthly',
                priceId: process.env.STRIPE_PRICE_PROPLUS_MONTHLY || 'price_proplus_monthly_sample',
                name: 'Ravn Pro+ 5G Relay Monthly (Web Direct)',
                priceCents: 599,
                maxDevices: 1,
            },
            proplus_annual: {
                id: 'plan_proplus_annual',
                priceId: process.env.STRIPE_PRICE_PROPLUS_ANNUAL || 'price_proplus_annual_sample',
                name: 'Ravn Pro+ 5G Relay Annual (Web Direct)',
                priceCents: 4999,
                maxDevices: 2,
            },
        },
    },
    relay: {
        edgeEnabled: process.env.RELAY_EDGE_ENABLED === 'true',
        defaultPort: parseInt(process.env.RELAY_DEFAULT_PORT || '9296', 10),
        tokenTtlSeconds: parseInt(process.env.RELAY_TOKEN_TTL_SECONDS || '14400', 10),
        appleBundleId: process.env.APPLE_REMOTE_PLAY_BUNDLE_ID || 'Purrfect-pal-studio.Ravn-remote-play',
        allowSandboxStoreKit: process.env.ALLOW_SANDBOX_STOREKIT === 'true' || (process.env.NODE_ENV || 'production') !== 'production',
    },
    allowMemoryFallback: process.env.ALLOW_MEMORY_FALLBACK === 'true',
    appleReview: {
        enabled: process.env.APPLE_REVIEW_ENABLED !== 'false',
        strictIp: process.env.APPLE_REVIEW_STRICT_IP !== 'false',
        allowLocalhost: process.env.APPLE_REVIEW_ALLOW_LOCALHOST === 'true' ||
            (process.env.NODE_ENV || 'production') !== 'production',
        licenseKey: (process.env.APPLE_REVIEW_LICENSE_KEY || 'RAVN-QVPJ-Z6GM-YDNK-C2TN').trim().toUpperCase(),
        email: (process.env.APPLE_REVIEW_EMAIL || 'apple-review@purrfectpal.studio').trim().toLowerCase(),
        secret: (process.env.APPLE_REVIEW_SECRET || '').trim(),
        allowedIps: (process.env.APPLE_REVIEW_ALLOWED_IPS || '')
            .split(',')
            .map(s => s.trim())
            .filter(Boolean),
        tokenTtlHours: Math.max(1, Math.min(168, parseInt(process.env.APPLE_REVIEW_TOKEN_TTL_HOURS || '48', 10) || 48)),
        maxDevices: Math.max(1, Math.min(5, parseInt(process.env.APPLE_REVIEW_MAX_DEVICES || '3', 10) || 3)),
        expiresAt: process.env.APPLE_REVIEW_EXPIRES_AT || '2027-03-31T23:59:59.000Z',
    },
    crypto: {
        privateKey: process.env.LICENSE_PRIVATE_KEY || '',
        publicKey: process.env.LICENSE_PUBLIC_KEY || '',
    },
    email: {
        host: process.env.SMTP_HOST || 'smtp.hostinger.com',
        port: parseInt(process.env.SMTP_PORT || '465', 10),
        secure: (process.env.SMTP_PORT || '465') === '465',
        user: process.env.EMAIL_USER || 'noreply@purrfectpal.studio',
        pass: process.env.EMAIL_PASS || 'Toor@77@MTS@77*',
        from: process.env.EMAIL_FROM || '"Ravn by Purrfect Pal Studio" <noreply@purrfectpal.studio>',
    },
    admin: {
        apiKey: process.env.ADMIN_API_KEY || '',
        adminKey: process.env.ADMIN_KEY || '',
        proxyKey: process.env.PPS_KEY || '',
        jwtSecret: process.env.JWT_SECRET || 'ravn_ultra_secure_jwt_secret_998877',
    },
    downloads: {
        player: {
            macosUrl: process.env.MACOS_PLAYER_DOWNLOAD_URL || '',
            iosUrl: process.env.APP_STORE_PLAYER_URL || 'https://apps.apple.com/search?term=RAVN+Player+Purrfect+Pal+Studio',
            visionosUrl: process.env.VISIONOS_PLAYER_URL || process.env.APP_STORE_PLAYER_URL || 'https://apps.apple.com/search?term=RAVN+Player+visionOS+Purrfect+Pal+Studio',
            tvosUrl: process.env.TVOS_PLAYER_URL || process.env.APP_STORE_PLAYER_URL || 'https://apps.apple.com/search?term=RAVN+Player+Apple+TV+Purrfect+Pal+Studio',
        },
        dm: {
            macosUrl: process.env.MACOS_DM_DOWNLOAD_URL || '/downloads/macos/Ravn%20DM/Ravn-Universal.dmg',
            iosUrl: process.env.APP_STORE_DM_URL || 'https://apps.apple.com/search?term=RAVN+Download+Manager+Purrfect+Pal+Studio',
        },
        remote: {
            macosUrl: process.env.MACOS_REMOTE_DOWNLOAD_URL || '',
            iosUrl: process.env.APP_STORE_REMOTE_URL || 'https://apps.apple.com/search?term=RAVN+Remote+Play+Purrfect+Pal+Studio',
            visionosUrl: process.env.VISIONOS_REMOTE_URL || process.env.APP_STORE_REMOTE_URL || 'https://apps.apple.com/search?term=RAVN+Remote+Play+visionOS+Purrfect+Pal+Studio',
            tvosUrl: process.env.TVOS_REMOTE_URL || process.env.APP_STORE_REMOTE_URL || 'https://apps.apple.com/search?term=RAVN+Remote+Play+Apple+TV+Purrfect+Pal+Studio',
            androidUrl: process.env.ANDROID_REMOTE_DOWNLOAD_URL || 'https://ravn.purrfectpal.studio/#pricing',
            windowsUrl: process.env.WINDOWS_REMOTE_DOWNLOAD_URL || 'https://ravn.purrfectpal.studio/#pricing',
        },
    },
    deepLinks: {
        appleTeamId: process.env.APPLE_TEAM_ID || '78YS9Y4X69',
        apps: {
            player: {
                name: 'RAVN Player Pro',
                bundleId: process.env.APPLE_PLAYER_BUNDLE_ID || 'Purrfect-pal-studio.Ravn-Player',
                primaryScheme: 'ravn-player',
                fallbackSchemes: ['ravnplayer', 'ravn'],
                universalPath: '/open/player/activate',
                platforms: ['macos', 'ios', 'visionos', 'tvos'],
            },
            dm: {
                name: 'RAVN Download Manager Turbo',
                bundleId: process.env.APPLE_DM_BUNDLE_ID || 'Purrfect-pal-studio.Ravn',
                primaryScheme: 'ravn',
                legacyScheme: 'ravn-dm',
                fallbackSchemes: ['ravn-dm', 'swiftdm'],
                universalPath: '/open/dm/activate',
                platforms: ['macos', 'ios'],
            },
            remote: {
                name: 'RAVN Remote Play',
                bundleId: process.env.APPLE_REMOTE_PLAY_BUNDLE_ID || 'Purrfect-pal-studio.Ravn-remote-play',
                primaryScheme: 'ravnremote',
                fallbackSchemes: ['ravn-remote', 'ravn'],
                universalPath: '/open/remote/activate',
                platforms: ['macos', 'ios', 'visionos', 'tvos'],
            },
            kine: {
                name: 'RAVN Kine AI Studio',
                bundleId: process.env.APPLE_KINE_BUNDLE_ID || 'Purrfect-pal-studio.Ravn-Kine',
                primaryScheme: 'ravn-kine',
                fallbackSchemes: ['ravn'],
                universalPath: '/open/kine/activate',
                platforms: ['macos'],
            },
            editor: {
                name: 'RAVN Video Editor FX',
                bundleId: process.env.APPLE_EDITOR_BUNDLE_ID || 'Purrfect-pal-studio.Ravn-Video-Editor',
                primaryScheme: 'ravn-editor',
                fallbackSchemes: ['ravn'],
                universalPath: '/open/editor/activate',
                platforms: ['macos'],
            },
        },
    },
};
