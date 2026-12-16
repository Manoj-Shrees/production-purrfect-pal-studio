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
        usd: { monthly: 499, annual: 3999, lifetime: 7999, family: 12999, seat_addon: 1999 },
        cad: { monthly: 679, annual: 5499, lifetime: 10999, family: 16999, seat_addon: 2699 },
        mxn: { monthly: 9900, annual: 79900, lifetime: 159900, family: 259900, seat_addon: 39900 },
        // Europe
        eur: { monthly: 459, annual: 3699, lifetime: 7499, family: 12999, seat_addon: 1899 },
        gbp: { monthly: 399, annual: 3199, lifetime: 6499, family: 10999, seat_addon: 1599 },
        chf: { monthly: 449, annual: 3599, lifetime: 6999, family: 11999, seat_addon: 1799 },
        sek: { monthly: 5299, annual: 42999, lifetime: 85999, family: 139999, seat_addon: 21499 },
        nok: { monthly: 5499, annual: 43999, lifetime: 87999, family: 142999, seat_addon: 21999 },
        dkk: { monthly: 3499, annual: 27999, lifetime: 55999, family: 91999, seat_addon: 13999 },
        pln: { monthly: 1999, annual: 15999, lifetime: 31999, family: 52999, seat_addon: 7999 },
        czk: { monthly: 11500, annual: 92900, lifetime: 185900, family: 309900, seat_addon: 46500 },
        try: { monthly: 16900, annual: 134900, lifetime: 269900, family: 449900, seat_addon: 67900 },
        // Asia-Pacific & Oceania
        aud: { monthly: 749, annual: 5999, lifetime: 11999, family: 19999, seat_addon: 2999 },
        nzd: { monthly: 799, annual: 6499, lifetime: 12999, family: 21999, seat_addon: 3299 },
        jpy: { monthly: 750, annual: 5990, lifetime: 11990, family: 19980, seat_addon: 2990 },
        inr: { monthly: 41900, annual: 329900, lifetime: 669900, family: 1099900, seat_addon: 169900 },
        npr: { monthly: 69900, annual: 549900, lifetime: 1099900, family: 1799900, seat_addon: 279900 },
        sgd: { monthly: 669, annual: 5399, lifetime: 10799, family: 17999, seat_addon: 2699 },
        hkd: { monthly: 3899, annual: 31299, lifetime: 62499, family: 101999, seat_addon: 15699 },
        twd: { monthly: 15900, annual: 128000, lifetime: 256000, family: 419000, seat_addon: 64000 },
        krw: { monthly: 6800, annual: 54900, lifetime: 109000, family: 179000, seat_addon: 27900 },
        myr: { monthly: 2199, annual: 17999, lifetime: 35999, family: 58999, seat_addon: 8999 },
        thb: { monthly: 17900, annual: 144900, lifetime: 289900, family: 469900, seat_addon: 72900 },
        php: { monthly: 27900, annual: 224900, lifetime: 449900, family: 729900, seat_addon: 112900 },
        idr: { monthly: 7900000, annual: 63900000, lifetime: 127900000, family: 209000000, seat_addon: 31900000 },
        vnd: { monthly: 125000, annual: 999000, lifetime: 1999000, family: 3299000, seat_addon: 499000 },
        // Middle East & Africa
        aed: { monthly: 1849, annual: 14699, lifetime: 29399, family: 47999, seat_addon: 7399 },
        sar: { monthly: 1899, annual: 14999, lifetime: 29999, family: 48999, seat_addon: 7499 },
        ils: { monthly: 1899, annual: 14999, lifetime: 29999, family: 48999, seat_addon: 7499 },
        zar: { monthly: 8999, annual: 72999, lifetime: 145999, family: 239999, seat_addon: 36999 },
        // Latin America
        brl: { monthly: 2799, annual: 21999, lifetime: 43999, family: 71999, seat_addon: 9999 },
        ars: { monthly: 499900, annual: 3999900, lifetime: 7999900, family: 12999900, seat_addon: 1999900 },
        clp: { monthly: 4800, annual: 38900, lifetime: 77900, family: 127900, seat_addon: 19500 },
        cop: { monthly: 1990000, annual: 15990000, lifetime: 31990000, family: 51990000, seat_addon: 7990000 },
    };
    // Exact calibrated unit amounts for the 8 storefront currencies so Stripe Checkout matches UI to the exact penny
    static STOREFRONT_EXACT_PRICING = {
        player: {
            usd: { monthly: 299, annual: 1999, lifetime: 0, family: 7999, seat_addon: 1199 },
            eur: { monthly: 269, annual: 1799, lifetime: 0, family: 7499, seat_addon: 1149 },
            gbp: { monthly: 239, annual: 1599, lifetime: 0, family: 6499, seat_addon: 959 },
            aud: { monthly: 449, annual: 2999, lifetime: 0, family: 11999, seat_addon: 1799 },
            cad: { monthly: 399, annual: 2799, lifetime: 0, family: 10999, seat_addon: 1619 },
            jpy: { monthly: 450, annual: 2980, lifetime: 0, family: 11980, seat_addon: 1790 },
            inr: { monthly: 24900, annual: 169900, lifetime: 0, family: 649900, seat_addon: 101900 },
            npr: { monthly: 39900, annual: 269900, lifetime: 0, family: 1049900, seat_addon: 167900 },
        },
        dm: {
            usd: { monthly: 499, annual: 3999, lifetime: 7999, family: 12999, seat_addon: 1999 },
            eur: { monthly: 449, annual: 3699, lifetime: 7499, family: 12999, seat_addon: 1899 },
            gbp: { monthly: 399, annual: 3199, lifetime: 6499, family: 10999, seat_addon: 1599 },
            aud: { monthly: 799, annual: 5999, lifetime: 11999, family: 19999, seat_addon: 2999 },
            cad: { monthly: 699, annual: 5499, lifetime: 10999, family: 16999, seat_addon: 2699 },
            jpy: { monthly: 750, annual: 5980, lifetime: 11980, family: 19980, seat_addon: 2990 },
            inr: { monthly: 39900, annual: 329900, lifetime: 649900, family: 1099900, seat_addon: 169900 },
            npr: { monthly: 69900, annual: 549900, lifetime: 1099900, family: 1799900, seat_addon: 279900 },
        },
        remote: {
            usd: { monthly: 299, annual: 1499, lifetime: 3499, family: 5999, seat_addon: 999, proplus_monthly: 499, proplus_annual: 2999 },
            eur: { monthly: 269, annual: 1399, lifetime: 3299, family: 5499, seat_addon: 949, proplus_monthly: 459, proplus_annual: 2799 },
            gbp: { monthly: 239, annual: 1199, lifetime: 2799, family: 4799, seat_addon: 799, proplus_monthly: 399, proplus_annual: 2399 },
            aud: { monthly: 449, annual: 2299, lifetime: 5299, family: 8999, seat_addon: 1499, proplus_monthly: 749, proplus_annual: 4499 },
            cad: { monthly: 399, annual: 1999, lifetime: 4799, family: 7999, seat_addon: 1349, proplus_monthly: 679, proplus_annual: 4099 },
            jpy: { monthly: 450, annual: 2200, lifetime: 5200, family: 8980, seat_addon: 1490, proplus_monthly: 750, proplus_annual: 4490 },
            inr: { monthly: 24900, annual: 129900, lifetime: 299900, family: 499900, seat_addon: 84900, proplus_monthly: 41900, proplus_annual: 247900 },
            npr: { monthly: 39900, annual: 199900, lifetime: 479900, family: 799900, seat_addon: 139900, proplus_monthly: 69900, proplus_annual: 412500 },
        },
    };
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
                monthly: exact?.monthly ?? Math.round(base.monthly * 0.6),
                annual: exact?.annual ?? Math.round(base.annual * 0.5),
                lifetime: 0, // Standalone Player Pro has no Lifetime tier
                family: exact?.family ?? Math.round(base.family * 0.615),
                seat_addon: exact?.seat_addon ?? Math.round(base.seat_addon * 0.6),
                proplus_monthly: 0,
                proplus_annual: 0,
            };
        }
        else if (productType === 'remote') {
            // Ravn Remote Play (exact from RavnStoreManager.swift & RavnStore.storekit)
            const exact = this.STOREFRONT_EXACT_PRICING.remote[curr];
            return {
                monthly: exact?.monthly ?? Math.round(base.monthly * 0.6),
                annual: exact?.annual ?? Math.round(base.annual * 0.375),
                lifetime: exact?.lifetime ?? Math.round(base.lifetime * 0.4375),
                family: exact?.family ?? Math.round(base.family * 0.4615),
                seat_addon: exact?.seat_addon ?? Math.round(base.seat_addon * 0.5),
                proplus_monthly: exact?.proplus_monthly ?? base.monthly,
                proplus_annual: exact?.proplus_annual ?? Math.round(base.annual * 0.75),
            };
        }
        else if (productType === 'kine') {
            // Ravn Kine AI Studio: $9.99/mo, $79.99/yr, $149.99 lifetime, $249.99 studio team
            return {
                monthly: curr === 'usd' ? 999 : Math.round(base.monthly * 2.0),
                annual: curr === 'usd' ? 7999 : Math.round(base.annual * 2.0),
                lifetime: curr === 'usd' ? 14999 : Math.round(base.lifetime * 1.875),
                family: curr === 'usd' ? 24999 : Math.round(base.family * 1.92),
                seat_addon: Math.round(base.seat_addon * 1.5),
                proplus_monthly: 0,
                proplus_annual: 0,
            };
        }
        else if (productType === 'dm') {
            // Ravn Download Manager Turbo: $4.99/mo, $39.99/yr, $79.99 lifetime, $129.99 family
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
            // Fallback / legacy suite pricing
            return {
                monthly: curr === 'usd' ? 699 : Math.round(base.monthly * 1.4),
                annual: curr === 'usd' ? 4999 : Math.round(base.annual * 1.25),
                lifetime: curr === 'usd' ? 9999 : Math.round(base.lifetime * 1.25),
                family: curr === 'usd' ? 19999 : Math.round(base.family * 1.54),
                seat_addon: Math.round(base.seat_addon * 1.25),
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
            throw new Error('RAVN Player Pro does not offer a Lifetime plan. Please choose Pro Annual (Save 44% with 7-Day Free Trial), Pro Monthly, or Studio Team.');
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
            remote: '/assets/icons/ravn-remote-play-icon.png',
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
