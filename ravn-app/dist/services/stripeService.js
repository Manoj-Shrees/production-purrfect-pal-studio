import Stripe from 'stripe';
import { config } from '../config.js';
import { dbPool } from '../db/connection.js';
import { LicenseService } from './licenseService.js';
import { EmailService } from './emailService.js';
export class StripeService {
    static stripeClient = new Stripe(config.stripe.secretKey, {
        apiVersion: '2025-01-27.acacia',
    });
    static sanitizeRedirectUrl(candidate, fallback) {
        if (!candidate || typeof candidate !== 'string')
            return fallback;
        try {
            const parsed = new URL(candidate);
            const allowedOrigins = new Set([
                new URL(config.appBaseUrl).origin,
                'https://ravn.purrfectpal.studio',
            ]);
            if (config.nodeEnv !== 'production') {
                allowedOrigins.add('http://localhost:3000');
                allowedOrigins.add('http://localhost:8080');
                allowedOrigins.add('http://127.0.0.1:3000');
                allowedOrigins.add('http://127.0.0.1:8080');
            }
            if (allowedOrigins.has(parsed.origin)) {
                return candidate;
            }
        }
        catch {
            // Invalid URL — fall back to configured safe URL
        }
        return fallback;
    }
    static SUPPORTED_CURRENCIES = {
        // North America
        usd: { code: 'usd', symbol: '$' },
        cad: { code: 'cad', symbol: 'CA$' },
        mxn: { code: 'mxn', symbol: 'MX$' },
        // Europe
        eur: { code: 'eur', symbol: '€' },
        gbp: { code: 'gbp', symbol: '£' },
        chf: { code: 'chf', symbol: 'CHF' },
        sek: { code: 'sek', symbol: 'kr' },
        nok: { code: 'nok', symbol: 'kr' },
        dkk: { code: 'dkk', symbol: 'kr' },
        pln: { code: 'pln', symbol: 'zł' },
        czk: { code: 'czk', symbol: 'Kč' },
        try: { code: 'try', symbol: '₺' },
        // Asia-Pacific & Oceania
        aud: { code: 'aud', symbol: 'A$' },
        nzd: { code: 'nzd', symbol: 'NZ$' },
        jpy: { code: 'jpy', symbol: '¥', isZeroDecimal: true },
        inr: { code: 'inr', symbol: '₹' },
        npr: { code: 'npr', symbol: 'Rs ' },
        sgd: { code: 'sgd', symbol: 'S$' },
        hkd: { code: 'hkd', symbol: 'HK$' },
        twd: { code: 'twd', symbol: 'NT$' },
        krw: { code: 'krw', symbol: '₩', isZeroDecimal: true },
        myr: { code: 'myr', symbol: 'RM' },
        thb: { code: 'thb', symbol: '฿' },
        php: { code: 'php', symbol: '₱' },
        idr: { code: 'idr', symbol: 'Rp' },
        vnd: { code: 'vnd', symbol: '₫', isZeroDecimal: true },
        // Middle East & Africa
        aed: { code: 'aed', symbol: 'AED ' },
        sar: { code: 'sar', symbol: 'SAR ' },
        ils: { code: 'ils', symbol: '₪' },
        zar: { code: 'zar', symbol: 'R ' },
        // Latin America
        brl: { code: 'brl', symbol: 'R$' },
        ars: { code: 'ars', symbol: '$' },
        clp: { code: 'clp', symbol: 'CLP$', isZeroDecimal: true },
        cop: { code: 'cop', symbol: 'COP$' },
    };
    static PLAN_PRICES = {
        // North America
        usd: { monthly: 599, annual: 4999, lifetime: 9999, family: 14999, seat_addon: 2499 },
        cad: { monthly: 829, annual: 6799, lifetime: 13499, family: 19999, seat_addon: 3399 },
        mxn: { monthly: 11900, annual: 99900, lifetime: 199900, family: 299900, seat_addon: 49900 },
        // Europe
        eur: { monthly: 549, annual: 4599, lifetime: 8999, family: 13999, seat_addon: 2299 },
        gbp: { monthly: 479, annual: 3999, lifetime: 7999, family: 11999, seat_addon: 1999 },
        chf: { monthly: 539, annual: 4499, lifetime: 8999, family: 13499, seat_addon: 2249 },
        sek: { monthly: 6399, annual: 53499, lifetime: 106999, family: 159999, seat_addon: 26999 },
        nok: { monthly: 6599, annual: 54999, lifetime: 109999, family: 164999, seat_addon: 27499 },
        dkk: { monthly: 4199, annual: 34999, lifetime: 69999, family: 104999, seat_addon: 17499 },
        pln: { monthly: 2399, annual: 19999, lifetime: 39999, family: 59999, seat_addon: 9999 },
        czk: { monthly: 13900, annual: 115900, lifetime: 231900, family: 349900, seat_addon: 57900 },
        try: { monthly: 19900, annual: 168900, lifetime: 337900, family: 509900, seat_addon: 84900 },
        // Asia-Pacific & Oceania
        aud: { monthly: 899, annual: 7499, lifetime: 14999, family: 22499, seat_addon: 3749 },
        nzd: { monthly: 959, annual: 7999, lifetime: 15999, family: 23999, seat_addon: 3999 },
        jpy: { monthly: 900, annual: 7480, lifetime: 14980, family: 22480, seat_addon: 3740 },
        inr: { monthly: 49900, annual: 419900, lifetime: 829900, family: 1249900, seat_addon: 209900 },
        npr: { monthly: 79900, annual: 669900, lifetime: 1329900, family: 1999900, seat_addon: 334900 },
        sgd: { monthly: 799, annual: 6749, lifetime: 13499, family: 20299, seat_addon: 3399 },
        hkd: { monthly: 4699, annual: 38999, lifetime: 77999, family: 116999, seat_addon: 19499 },
        twd: { monthly: 19000, annual: 159000, lifetime: 319000, family: 479000, seat_addon: 79000 },
        krw: { monthly: 8200, annual: 68900, lifetime: 136900, family: 205900, seat_addon: 34500 },
        myr: { monthly: 2699, annual: 22499, lifetime: 44999, family: 67999, seat_addon: 11299 },
        thb: { monthly: 21500, annual: 179900, lifetime: 359900, family: 539900, seat_addon: 89900 },
        php: { monthly: 33900, annual: 279900, lifetime: 559900, family: 839900, seat_addon: 139900 },
        idr: { monthly: 9500000, annual: 79900000, lifetime: 159900000, family: 239900000, seat_addon: 39900000 },
        vnd: { monthly: 149000, annual: 1249000, lifetime: 2499000, family: 3749000, seat_addon: 625000 },
        // Middle East & Africa
        aed: { monthly: 2199, annual: 18399, lifetime: 36799, family: 54999, seat_addon: 9199 },
        sar: { monthly: 2249, annual: 18799, lifetime: 37499, family: 56299, seat_addon: 9399 },
        ils: { monthly: 2249, annual: 18799, lifetime: 37499, family: 56299, seat_addon: 9399 },
        zar: { monthly: 10999, annual: 90999, lifetime: 181999, family: 272999, seat_addon: 45499 },
        // Latin America
        brl: { monthly: 3399, annual: 27499, lifetime: 54999, family: 82999, seat_addon: 13799 },
        ars: { monthly: 599900, annual: 4999900, lifetime: 9999900, family: 14999900, seat_addon: 2499900 },
        clp: { monthly: 5800, annual: 48500, lifetime: 97000, family: 145900, seat_addon: 24500 },
        cop: { monthly: 2390000, annual: 19900000, lifetime: 39900000, family: 59900000, seat_addon: 9990000 },
    };
    // Exact calibrated unit amounts for the 8 storefront currencies so Stripe Checkout matches UI to the exact penny
    static STOREFRONT_EXACT_PRICING = {
        player: {
            usd: { monthly: 399, annual: 3499, lifetime: 0, family: 8999, seat_addon: 1499 },
            eur: { monthly: 369, annual: 3199, lifetime: 0, family: 8299, seat_addon: 1399 },
            gbp: { monthly: 319, annual: 2799, lifetime: 0, family: 7199, seat_addon: 1199 },
            aud: { monthly: 599, annual: 5299, lifetime: 0, family: 13499, seat_addon: 2249 },
            cad: { monthly: 549, annual: 4799, lifetime: 0, family: 12499, seat_addon: 2049 },
            jpy: { monthly: 600, annual: 5280, lifetime: 0, family: 13480, seat_addon: 2250 },
            inr: { monthly: 32900, annual: 289900, lifetime: 0, family: 749900, seat_addon: 124900 },
            npr: { monthly: 52900, annual: 469900, lifetime: 0, family: 1199900, seat_addon: 199900 },
        },
        dm: {
            usd: { monthly: 599, annual: 4999, lifetime: 9999, family: 14999, seat_addon: 2499 },
            eur: { monthly: 549, annual: 4599, lifetime: 8999, family: 13999, seat_addon: 2299 },
            gbp: { monthly: 479, annual: 3999, lifetime: 7999, family: 11999, seat_addon: 1999 },
            aud: { monthly: 899, annual: 7499, lifetime: 14999, family: 22499, seat_addon: 3749 },
            cad: { monthly: 829, annual: 6799, lifetime: 13499, family: 19999, seat_addon: 3399 },
            jpy: { monthly: 900, annual: 7480, lifetime: 14980, family: 22480, seat_addon: 3740 },
            inr: { monthly: 49900, annual: 419900, lifetime: 829900, family: 1249900, seat_addon: 209900 },
            npr: { monthly: 79900, annual: 669900, lifetime: 1329900, family: 1999900, seat_addon: 334900 },
        },
        remote: {
            // Lower Direct Website pricing (avoids Apple App Store fees; used by Android, Windows & Web direct checkout)
            // Apple In-App Purchase carries higher charges: $5.99/mo, $49.99/yr, $89.99 Lifetime, $7.99/mo Pro+, $64.99/yr Pro+
            usd: { monthly: 499, annual: 3999, lifetime: 6999, family: 11999, seat_addon: 1799, proplus_monthly: 599, proplus_annual: 4999 },
            eur: { monthly: 459, annual: 3699, lifetime: 6499, family: 10999, seat_addon: 1649, proplus_monthly: 549, proplus_annual: 4599 },
            gbp: { monthly: 399, annual: 3199, lifetime: 5499, family: 9499, seat_addon: 1449, proplus_monthly: 479, proplus_annual: 3999 },
            aud: { monthly: 749, annual: 5999, lifetime: 10499, family: 17999, seat_addon: 2699, proplus_monthly: 899, proplus_annual: 7499 },
            cad: { monthly: 679, annual: 5499, lifetime: 9499, family: 16499, seat_addon: 2449, proplus_monthly: 829, proplus_annual: 6799 },
            jpy: { monthly: 750, annual: 5980, lifetime: 10480, family: 17980, seat_addon: 2680, proplus_monthly: 900, proplus_annual: 7480 },
            inr: { monthly: 41900, annual: 329900, lifetime: 579900, family: 999900, seat_addon: 149900, proplus_monthly: 49900, proplus_annual: 419900 },
            npr: { monthly: 66900, annual: 529900, lifetime: 929900, family: 1599900, seat_addon: 239900, proplus_monthly: 79900, proplus_annual: 669900 },
        },
    };
    /**
     * Authoritative comparison & purchase channel policy for RAVN Remote Play:
     * Apple platforms use StoreKit 2 In-App Purchase (higher charge to cover App Store fees);
     * Android, Windows & Web redirect directly to ravn.purrfectpal.studio at lower direct pricing.
     */
    static getRemotePlayChannelPolicy() {
        return {
            platformRouting: {
                ios: 'apple_iap',
                ipados: 'apple_iap',
                macos: 'apple_iap',
                tvos: 'apple_iap',
                visionos: 'apple_iap',
                android: 'website_redirect',
                windows: 'website_redirect',
                web: 'website_redirect',
            },
            websiteCheckoutUrl: `${config.appBaseUrl}/#pricing`,
            websiteDirectUSD: {
                monthly: 499,
                annual: 3999,
                lifetime: 6999,
                family: 11999,
                proplus_monthly: 599,
                proplus_annual: 4999,
            },
            appleInAppPurchaseUSD: {
                monthly: 599,
                annual: 4999,
                lifetime: 8999,
                proplus_monthly: 799,
                proplus_annual: 6499,
            },
            appleIAPSurchargeNotice: 'Apple In-App Purchase carries a higher charge than purchasing directly on ravn.purrfectpal.studio due to App Store platform fees. Android & Windows redirect directly to our website at lower direct pricing, and one website license key unlocks Apple, Android & Windows.',
        };
    }
    /**
     * Returns calculated plan pricing tailored per product and currency
     */
    static getProductPricing(productType = 'suite', currency = 'usd') {
        const curr = (currency || 'usd').toLowerCase().trim();
        const base = this.PLAN_PRICES[curr] || this.PLAN_PRICES.usd;
        // Exact pricing calibrated with Desktop/iOS source code & Website License Hub
        if (productType === 'player') {
            const exact = this.STOREFRONT_EXACT_PRICING.player[curr];
            return {
                monthly: exact?.monthly ?? Math.round(base.monthly * 0.666),
                annual: exact?.annual ?? Math.round(base.annual * 0.7),
                lifetime: 0, // Standalone Player Pro has no Lifetime tier
                family: exact?.family ?? Math.round(base.family * 0.6),
                seat_addon: exact?.seat_addon ?? Math.round(base.seat_addon * 0.6),
                proplus_monthly: 0,
                proplus_annual: 0,
            };
        }
        else if (productType === 'remote') {
            // Ravn Remote Play Direct Website Pricing (lower than Apple In-App Purchase in RavnStore.storekit)
            const exact = this.STOREFRONT_EXACT_PRICING.remote[curr];
            return {
                monthly: exact?.monthly ?? Math.round(base.monthly * 0.833),
                annual: exact?.annual ?? Math.round(base.annual * 0.8),
                lifetime: exact?.lifetime ?? Math.round(base.lifetime * 0.7),
                family: exact?.family ?? Math.round(base.family * 0.8),
                seat_addon: exact?.seat_addon ?? Math.round(base.seat_addon * 0.72),
                proplus_monthly: exact?.proplus_monthly ?? base.monthly,
                proplus_annual: exact?.proplus_annual ?? base.annual,
            };
        }
        else if (productType === 'kine') {
            // Ravn Kine AI Studio (In Production — annual capped at $49.99/yr)
            return {
                monthly: curr === 'usd' ? 599 : base.monthly,
                annual: curr === 'usd' ? 4999 : base.annual,
                lifetime: curr === 'usd' ? 9999 : base.lifetime,
                family: curr === 'usd' ? 14999 : base.family,
                seat_addon: curr === 'usd' ? 2499 : base.seat_addon,
                proplus_monthly: 0,
                proplus_annual: 0,
            };
        }
        else if (productType === 'dm') {
            // Ravn Download Manager Turbo: $5.99/mo, $49.99/yr, $99.99 lifetime, $149.99 family
            const exact = this.STOREFRONT_EXACT_PRICING.dm[curr];
            return {
                monthly: exact?.monthly ?? base.monthly,
                annual: exact?.annual ?? base.annual,
                lifetime: exact?.lifetime ?? base.lifetime,
                family: exact?.family ?? base.family,
                seat_addon: exact?.seat_addon ?? base.seat_addon,
                proplus_monthly: 0,
                proplus_annual: 0,
            };
        }
        else {
            // Fallback / legacy suite pricing (annual capped at $49.99/yr)
            return {
                monthly: curr === 'usd' ? 599 : base.monthly,
                annual: curr === 'usd' ? 4999 : base.annual,
                lifetime: curr === 'usd' ? 9999 : base.lifetime,
                family: curr === 'usd' ? 14999 : base.family,
                seat_addon: curr === 'usd' ? 2499 : base.seat_addon,
                proplus_monthly: 0,
                proplus_annual: 0,
            };
        }
    }
    /**
     * Creates a Stripe Checkout Session for Monthly, Annual, Pro+ Relay, Lifetime, Family, or Seat Add-on in selected currency
     */
    static async createCheckoutSession(options) {
        const planInfo = config.stripe.plans[options.planTier];
        if (!planInfo) {
            throw new Error(`Invalid plan tier: ${options.planTier}`);
        }
        if (options.productType === 'player' && options.planTier === 'lifetime') {
            throw new Error('RAVN Player Pro does not offer a Lifetime plan. Please choose Pro Annual (Save 27% with 7-Day Free Trial), Pro Monthly, or Studio Team.');
        }
        if ((options.planTier === 'proplus_monthly' || options.planTier === 'proplus_annual') && options.productType !== 'remote') {
            throw new Error('Pro+ 5G Relay plans are exclusive to RAVN Remote Play.');
        }
        const rawCurrency = (options.currency || 'usd').toLowerCase().trim();
        const curr = this.SUPPORTED_CURRENCIES[rawCurrency] || this.SUPPORTED_CURRENCIES.usd;
        const isSubscription = ['monthly', 'annual', 'proplus_monthly', 'proplus_annual'].includes(options.planTier);
        const isAnnual = options.planTier === 'annual' || options.planTier === 'proplus_annual';
        const successUrl = this.sanitizeRedirectUrl(options.successUrl, config.stripe.successUrl);
        const cancelUrl = this.sanitizeRedirectUrl(options.cancelUrl, config.stripe.cancelUrl);
        const productNames = {
            player: 'RAVN Player Pro (8K HDR & Spatial VR Cinema)',
            dm: 'RAVN Download Manager Turbo (48 Parallel Streams)',
            remote: 'RAVN Remote Play (4K HDR PS5, Xbox, PC & Cloud)',
            kine: 'RAVN Kine AI Studio (In Production)',
            editor: 'RAVN Video Editor Studio (In Production)',
            suite: 'RAVN All-Products VIP Pass',
        };
        const resolvedProduct = options.productType || 'player';
        const prodTitle = productNames[resolvedProduct] || 'RAVN Player Pro';
        const itemTitle = `${prodTitle} — ${planInfo.name}`;
        // Use product-specific public icon URL so Stripe Checkout displays the matching RAVN product artwork
        const productIconPaths = {
            player: '/assets/icons/ravn-player-icon.png',
            dm: '/assets/icons/ravn-dm-icon.png',
            remote: '/assets/icons/ravn-remote-play-icon.png?v=20261229',
        };
        let logoUrl = config.stripe.logoUrl;
        if (!logoUrl) {
            if (config.appBaseUrl && !config.appBaseUrl.includes('localhost') && !config.appBaseUrl.includes('127.0.0.1')) {
                logoUrl = `${config.appBaseUrl}${productIconPaths[resolvedProduct] || '/assets/logo.png'}`;
            }
            else {
                logoUrl = 'https://raw.githubusercontent.com/Manoj-Shrees/Ravn-Download-manager/main/ravn-backend/public/assets/app-icon.png';
            }
        }
        const productImages = logoUrl && (logoUrl.startsWith('http://') || logoUrl.startsWith('https://')) ? [logoUrl] : [];
        // Calculate exact unit amount tailored per product and target currency
        const productType = options.productType || 'player';
        const currencyPricing = this.getProductPricing(productType, curr.code);
        const unitAmount = currencyPricing[options.planTier] || planInfo.priceCents;
        const lineItems = [
            {
                price_data: {
                    currency: curr.code,
                    product_data: {
                        name: itemTitle,
                        description: options.planTier === 'proplus_annual'
                            ? `${prodTitle} — Ravn Pro+ 5G Global Relay Annual (7-Day Free Trial). Everything in Ravn Pro PLUS Zero-Config CGNAT & hotel Wi-Fi relay across 5 global edge regions (2 devices).`
                            : options.planTier === 'proplus_monthly'
                                ? `${prodTitle} — Ravn Pro+ 5G Global Relay Monthly. Everything in Ravn Pro PLUS Zero-Config 5G Global Relay bypass with no router port forwarding.`
                                : options.planTier === 'lifetime'
                                    ? `${prodTitle} — Lifetime VIP Pass. Own forever with lifetime updates, multi-seat licensing, and priority support.`
                                    : options.planTier === 'annual'
                                        ? `${prodTitle} — Pro Annual Pass with 7-Day Free Trial. Transfer seats anytime across your devices.`
                                        : options.planTier === 'family'
                                            ? `${prodTitle} — Studio & Family Team Pass. 5 device seats included with full capabilities.`
                                            : options.planTier === 'seat_addon'
                                                ? `${prodTitle} — Extra Hardware Seat (+1 Seat Add-on).`
                                                : `${prodTitle} — Pro Monthly Subscription. Cancel or transfer anytime.`,
                        images: productImages.length > 0 ? productImages : undefined,
                    },
                    unit_amount: unitAmount,
                    ...(isSubscription
                        ? {
                            recurring: {
                                interval: isAnnual ? 'year' : 'month',
                                interval_count: 1,
                            },
                        }
                        : {}),
                },
                quantity: 1,
            },
        ];
        const sessionParams = {
            mode: isSubscription ? 'subscription' : 'payment',
            line_items: lineItems,
            customer_email: options.customerEmail,
            success_url: successUrl,
            cancel_url: cancelUrl,
            billing_address_collection: 'auto',
            allow_promotion_codes: true,
            tax_id_collection: {
                enabled: true,
            },
            invoice_creation: !isSubscription
                ? {
                    enabled: true,
                    invoice_data: {
                        description: `${prodTitle} — ${planInfo.name}`,
                        footer: 'Thank you for choosing RAVN. For license management & device activation, visit /license',
                    },
                }
                : undefined,
            custom_text: {
                submit: {
                    message: '⚡️ Instant Delivery: Your cryptographic Ed25519 license key will be minted immediately.',
                },
                after_submit: {
                    message: 'You will be redirected back to 1-click activate RAVN on your Mac.',
                },
            },
            metadata: {
                planTier: options.planTier,
                productType: productType,
                app: prodTitle,
            },
            ...(isSubscription && isAnnual
                ? {
                    subscription_data: {
                        trial_period_days: 7,
                        metadata: { planTier: options.planTier, productType: productType },
                    },
                }
                : {}),
        };
        const session = await this.stripeClient.checkout.sessions.create(sessionParams);
        return {
            sessionId: session.id,
            checkoutUrl: session.url || '',
        };
    }
    /**
     * Creates a PaymentIntent or SetupIntent for custom in-page Stripe checkout
     */
    static async createPaymentIntent(options) {
        const productType = options.productType || 'player';
        if (productType === 'player' && options.planTier === 'lifetime') {
            throw new Error('RAVN Player Pro does not offer a Lifetime plan. Please choose Pro Annual, Pro Monthly, or Studio Team.');
        }
        if ((options.planTier === 'proplus_monthly' || options.planTier === 'proplus_annual') && productType !== 'remote') {
            throw new Error('Pro+ 5G Relay plans are exclusive to RAVN Remote Play.');
        }
        const rawCurrency = (options.currency || 'usd').toLowerCase().trim();
        const curr = this.SUPPORTED_CURRENCIES[rawCurrency] || this.SUPPORTED_CURRENCIES.usd;
        const currencyPricing = this.getProductPricing(productType, curr.code);
        const unitAmount = currencyPricing[options.planTier] || 499;
        const appLabel = productType === 'player'
            ? 'RAVN Player Pro'
            : productType === 'dm'
                ? 'RAVN Download Manager Turbo'
                : productType === 'remote'
                    ? 'RAVN Remote Play'
                    : productType === 'kine'
                        ? 'RAVN Kine AI Studio'
                        : 'RAVN Pro';
        // Find or create customer
        let customerId = '';
        const customers = await this.stripeClient.customers.list({ email: options.email, limit: 1 });
        if (customers.data.length > 0) {
            customerId = customers.data[0].id;
        }
        else {
            const newCustomer = await this.stripeClient.customers.create({
                email: options.email,
                metadata: { app: appLabel, productType },
            });
            customerId = newCustomer.id;
        }
        const isSubscription = ['monthly', 'annual', 'proplus_monthly', 'proplus_annual'].includes(options.planTier);
        const paymentMethodOptions = {
            card: {
                request_three_d_secure: 'automatic',
            },
        };
        if (isSubscription) {
            // Create SetupIntent for subscriptions (enables card / Apple Pay / Google Pay saving with 7-day trial)
            const setupIntent = await this.stripeClient.setupIntents.create({
                customer: customerId,
                automatic_payment_methods: {
                    enabled: true,
                    allow_redirects: 'always',
                },
                payment_method_options: paymentMethodOptions,
                metadata: {
                    planTier: options.planTier,
                    productType,
                    email: options.email,
                    currency: curr.code,
                    app: appLabel,
                },
            });
            return {
                clientSecret: setupIntent.client_secret || '',
                publishableKey: config.stripe.publishableKey,
                customerId,
                amount: unitAmount,
                currency: curr.code,
                isSubscription: true,
            };
        }
        else {
            // Create PaymentIntent for lifetime / family / seat add-on
            const paymentIntent = await this.stripeClient.paymentIntents.create({
                amount: unitAmount,
                currency: curr.code.toLowerCase(),
                customer: customerId,
                automatic_payment_methods: {
                    enabled: true,
                    allow_redirects: 'always',
                },
                payment_method_options: paymentMethodOptions,
                metadata: {
                    planTier: options.planTier,
                    productType,
                    email: options.email,
                    currency: curr.code,
                    app: appLabel,
                },
                description: `${appLabel} — ${config.stripe.plans[options.planTier]?.name || options.planTier}`,
            });
            return {
                clientSecret: paymentIntent.client_secret || '',
                publishableKey: config.stripe.publishableKey,
                customerId,
                amount: unitAmount,
                currency: curr.code,
                isSubscription: false,
            };
        }
    }
    /**
     * Confirms a verified Stripe PaymentIntent or SetupIntent and mints the cryptographic Ed25519 license key (idempotent).
     * SECURITY: Requires a valid Stripe PaymentIntent/SetupIntent ID and derives plan/product/email authoritatively from Stripe metadata.
     */
    static async confirmPaymentAndMintLicense(options) {
        const piId = options.paymentIntentId?.trim();
        const siId = options.setupIntentId?.trim();
        if (!piId && !siId) {
            throw new Error('A verified Stripe paymentIntentId or setupIntentId is required to issue a license.');
        }
        let intentReferenceId = '';
        let verifiedEmail = '';
        let verifiedPlanTier = 'monthly';
        let verifiedProduct = 'player';
        if (piId) {
            const pi = await this.stripeClient.paymentIntents.retrieve(piId);
            const metaPlan = (pi.metadata?.planTier || '');
            const metaProduct = (pi.metadata?.productType || '');
            const metaEmail = (pi.metadata?.email || pi.receipt_email || '').trim().toLowerCase();
            if (!metaPlan || !metaProduct || !metaEmail) {
                throw new Error('PaymentIntent is missing required Ravn checkout metadata.');
            }
            const isOneTimePayment = !['monthly', 'annual', 'proplus_monthly', 'proplus_annual'].includes(metaPlan);
            if (isOneTimePayment && pi.status !== 'succeeded') {
                throw new Error(`Payment has not been confirmed yet (status: ${pi.status}). ` +
                    `Your license will be delivered automatically once the payment clears.`);
            }
            if (!isOneTimePayment && pi.status !== 'succeeded' && pi.status !== 'processing') {
                throw new Error(`Payment has not succeeded yet (status: ${pi.status}).`);
            }
            intentReferenceId = pi.id;
            verifiedEmail = metaEmail;
            verifiedPlanTier = metaPlan;
            verifiedProduct = metaProduct;
        }
        else if (siId) {
            const si = await this.stripeClient.setupIntents.retrieve(siId);
            if (si.status !== 'succeeded') {
                throw new Error(`Setup intent has not succeeded yet (status: ${si.status}).`);
            }
            const metaPlan = (si.metadata?.planTier || '');
            const metaProduct = (si.metadata?.productType || '');
            const metaEmail = (si.metadata?.email || '').trim().toLowerCase();
            if (!metaPlan || !metaProduct || !metaEmail) {
                throw new Error('SetupIntent is missing required Ravn subscription metadata.');
            }
            intentReferenceId = si.id;
            verifiedEmail = metaEmail;
            verifiedPlanTier = metaPlan;
            verifiedProduct = metaProduct;
        }
        if (!['player', 'dm', 'remote'].includes(verifiedProduct)) {
            throw new Error(`Product '${verifiedProduct}' is not eligible for self-serve license minting.`);
        }
        // Idempotency guard: never mint duplicate keys for the same PaymentIntent / SetupIntent
        const [existingRows] = await dbPool.execute(`SELECT l.license_key, l.plan_type, l.max_activations, l.expires_at, c.email as customer_email
       FROM licenses l
       JOIN customers c ON l.customer_id = c.id
       WHERE l.subscription_id = ?
       LIMIT 1`, [intentReferenceId]);
        if (existingRows.length > 0) {
            const row = existingRows[0];
            return {
                success: true,
                licenseKey: row.license_key,
                plan: row.plan_type,
                maxDevices: row.max_activations,
                email: row.customer_email || verifiedEmail,
                expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
            };
        }
        const planType = verifiedPlanTier === 'annual' ? 'annual'
            : verifiedPlanTier === 'proplus_monthly' ? 'proplus_monthly'
                : verifiedPlanTier === 'proplus_annual' ? 'proplus_annual'
                    : verifiedPlanTier === 'family' ? 'family'
                        : verifiedPlanTier === 'lifetime' ? 'lifetime'
                            : 'monthly';
        const maxDevices = verifiedPlanTier === 'family' ? 5
            : verifiedPlanTier === 'lifetime' || verifiedPlanTier === 'proplus_annual' ? 2
                : 1;
        const license = await LicenseService.createLicense({
            email: verifiedEmail,
            productType: verifiedProduct,
            planType,
            subscriptionId: intentReferenceId,
            maxDevices,
        });
        // Send confirmation & license delivery email asynchronously
        EmailService.sendPurchaseConfirmationEmail({
            email: verifiedEmail,
            licenseKey: license.licenseKey,
            planType,
            maxDevices,
            expiresAt: license.expiresAt,
            productType: verifiedProduct,
        }).catch(err => {
            console.error('[StripeService] Non-blocking email error:', err.message);
        });
        return {
            success: true,
            licenseKey: license.licenseKey,
            plan: planType,
            maxDevices,
            email: verifiedEmail,
            expiresAt: license.expiresAt ? license.expiresAt.toISOString() : null,
        };
    }
    /**
     * Processes Stripe Webhooks with cryptographic signature verification
     */
    static async handleWebhookEvent(rawBody, signatureHeader) {
        let event;
        try {
            event = this.stripeClient.webhooks.constructEvent(rawBody, signatureHeader, config.stripe.webhookSecret);
        }
        catch (err) {
            console.error(`[Stripe Webhook] Cryptographic signature validation failed: ${err.message}`);
            throw new Error(`Webhook Signature Error: ${err.message}`);
        }
        console.log(`[Stripe Webhook] Verified event received: ${event.type} (${event.id})`);
        switch (event.type) {
            case 'checkout.session.completed': {
                const session = event.data.object;
                await this.handleCheckoutSessionCompleted(session);
                break;
            }
            case 'customer.subscription.updated':
            case 'customer.subscription.created': {
                const subscription = event.data.object;
                await this.handleSubscriptionUpdated(subscription);
                break;
            }
            case 'customer.subscription.deleted': {
                const subscription = event.data.object;
                await this.handleSubscriptionDeleted(subscription);
                break;
            }
            case 'invoice.payment_succeeded': {
                const invoice = event.data.object;
                await this.handleInvoicePaymentSucceeded(invoice);
                break;
            }
            case 'invoice.payment_failed': {
                const invoice = event.data.object;
                await this.handleInvoicePaymentFailed(invoice);
                break;
            }
            default:
                console.log(`[Stripe Webhook] Unhandled event type: ${event.type}`);
        }
        return { received: true, eventType: event.type };
    }
    /**
     * Provisions customer and cryptographic license on checkout completion
     */
    static async handleCheckoutSessionCompleted(session) {
        const email = session.customer_details?.email || session.customer_email;
        const name = session.customer_details?.name || 'Ravn Customer';
        const planTier = session.metadata?.planTier || 'monthly';
        const productType = session.metadata?.productType || 'player';
        const stripeCustomerId = session.customer;
        const stripeSubscriptionId = session.subscription || session.id;
        if (!email) {
            console.error('[Stripe Checkout] No email found in completed session:', session.id);
            return;
        }
        // Idempotency guard against duplicate webhook / success-page polling
        const [existingRows] = await dbPool.execute(`SELECT id, license_key FROM licenses WHERE subscription_id = ? LIMIT 1`, [stripeSubscriptionId]);
        if (existingRows.length > 0) {
            console.log(`[Stripe Checkout] Idempotent skip — license ${existingRows[0].license_key} already provisioned for ${stripeSubscriptionId}`);
            return;
        }
        console.log(`[Stripe Checkout] Creating license for ${email} on product ${productType} plan ${planTier}...`);
        // 1. Link Stripe customer ID in MySQL
        await dbPool.execute(`INSERT INTO customers (id, email, name, stripe_customer_id)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE stripe_customer_id = VALUES(stripe_customer_id), name = VALUES(name)`, [`cust_${session.id.substring(8, 24)}`, email.toLowerCase().trim(), name, stripeCustomerId]);
        // 2. Generate signed cryptographic license
        const maxDevices = planTier === 'family' ? 5 : (planTier === 'lifetime' || planTier === 'proplus_annual') ? 2 : 1;
        const license = await LicenseService.createLicense({
            email,
            name,
            productType,
            planType: planTier,
            subscriptionId: stripeSubscriptionId,
            maxDevices,
        });
        console.log(`[Stripe Checkout] SUCCESS: Issued license ${license.licenseKey} to ${email}`);
        // 3. Send receipt & license delivery email asynchronously
        const amountTotal = session.amount_total ? (session.amount_total / 100).toFixed(2) + ' ' + (session.currency || 'USD').toUpperCase() : undefined;
        EmailService.sendPurchaseConfirmationEmail({
            email,
            name,
            licenseKey: license.licenseKey,
            planType: planTier,
            maxDevices,
            expiresAt: license.expiresAt,
            amountPaid: amountTotal,
            productType,
        }).catch(err => {
            console.error('[Stripe Checkout] Non-blocking email error:', err.message);
        });
    }
    /**
     * Updates subscription period and extends license expiry
     */
    static async handleSubscriptionUpdated(subscription) {
        const stripeSubId = subscription.id;
        const status = subscription.status === 'active' || subscription.status === 'trialing' ? 'active' : 'suspended';
        const periodEnd = subscription.current_period_end ? new Date(subscription.current_period_end * 1000) : null;
        if (periodEnd) {
            await dbPool.execute(`UPDATE licenses SET expires_at = ?, status = ? WHERE subscription_id = ?`, [periodEnd, status, stripeSubId]);
        }
    }
    /**
     * Suspends / expires license when subscription is canceled
     */
    static async handleSubscriptionDeleted(subscription) {
        const stripeSubId = subscription.id;
        console.log(`[Stripe Subscription] Subscription deleted: ${stripeSubId}. Revoking active license...`);
        await dbPool.execute(`UPDATE licenses SET status = 'expired', revocation_reason = 'Stripe subscription canceled' WHERE subscription_id = ?`, [stripeSubId]);
    }
    static async handleInvoicePaymentSucceeded(invoice) {
        const subId = invoice.subscription;
        if (subId) {
            const periodEnd = invoice.lines?.data[0]?.period?.end
                ? new Date(invoice.lines.data[0].period.end * 1000)
                : null;
            if (periodEnd) {
                await dbPool.execute(`UPDATE licenses SET expires_at = ?, status = 'active' WHERE subscription_id = ?`, [periodEnd, subId]);
            }
        }
    }
    static async handleInvoicePaymentFailed(invoice) {
        const subId = invoice.subscription;
        if (subId) {
            await dbPool.execute(`UPDATE licenses SET status = 'suspended', revocation_reason = 'Payment renewal failed' WHERE subscription_id = ?`, [subId]);
        }
    }
    /**
     * Creates Customer Billing Portal Session with validated returnUrl
     */
    static async createCustomerPortalSession(customerId, returnUrl) {
        const safeReturnUrl = this.sanitizeRedirectUrl(returnUrl, config.appBaseUrl);
        const portal = await this.stripeClient.billingPortal.sessions.create({
            customer: customerId,
            return_url: safeReturnUrl,
        });
        return { portalUrl: portal.url };
    }
    /**
     * Resolves Stripe customer ID securely from a verified (licenseKey, email) pair
     */
    static async resolveStripeCustomerIdForLicense(licenseKey, email) {
        const [rows] = await dbPool.execute(`SELECT c.stripe_customer_id
       FROM licenses l
       JOIN customers c ON l.customer_id = c.id
       WHERE l.license_key = ? AND LOWER(c.email) = ?
       LIMIT 1`, [licenseKey.trim().toUpperCase(), email.trim().toLowerCase()]);
        if (rows.length === 0 || !rows[0].stripe_customer_id)
            return null;
        return String(rows[0].stripe_customer_id);
    }
    /**
     * Retrieves status and provisioned license key for a completed Checkout Session
     */
    static async getCheckoutSessionStatus(sessionId) {
        const session = await this.stripeClient.checkout.sessions.retrieve(sessionId);
        const email = session.customer_details?.email || session.customer_email || '';
        const planTier = session.metadata?.planTier || 'monthly';
        const productType = session.metadata?.productType || 'player';
        const status = session.status || 'open';
        if (session.payment_status === 'paid' || session.status === 'complete') {
            const stripeSubscriptionId = session.subscription || session.id;
            // Always match this exact checkout session / subscription first so returning customers never receive an older key
            let [rows] = await dbPool.execute(`SELECT l.license_key, l.plan_type, l.product_type, l.status
         FROM licenses l
         WHERE l.subscription_id = ?
         ORDER BY l.issued_at DESC LIMIT 1`, [stripeSubscriptionId]);
            if (rows.length === 0) {
                await this.handleCheckoutSessionCompleted(session);
                [rows] = await dbPool.execute(`SELECT l.license_key, l.plan_type, l.product_type, l.status
           FROM licenses l
           WHERE l.subscription_id = ?
           ORDER BY l.issued_at DESC LIMIT 1`, [stripeSubscriptionId]);
            }
            // Final fallback by email + product if webhook provisioned under another ID
            if (rows.length === 0 && email) {
                [rows] = await dbPool.execute(`SELECT l.license_key, l.plan_type, l.product_type, l.status
           FROM licenses l
           JOIN customers c ON l.customer_id = c.id
           WHERE c.email = ? AND l.product_type = ?
           ORDER BY l.issued_at DESC LIMIT 1`, [email.toLowerCase().trim(), productType]);
            }
            const licenseKey = rows.length > 0 ? rows[0].license_key : undefined;
            const resolvedProduct = rows.length > 0 ? (rows[0].product_type || productType) : productType;
            return {
                status,
                customerEmail: email,
                licenseKey,
                planTier,
                productType: resolvedProduct,
            };
        }
        return {
            status,
            customerEmail: email,
            planTier,
            productType,
        };
    }
}
