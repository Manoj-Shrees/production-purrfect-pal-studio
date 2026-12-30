import { config } from '../config.js';
import { StripeService } from '../services/stripeService.js';
const VALID_PLAN_TIERS = [
    'monthly',
    'annual',
    'lifetime',
    'family',
    'seat_addon',
    'proplus_monthly',
    'proplus_annual',
];
export class StripeController {
    /**
     * POST /api/v1/checkout/create-session
     */
    static async createCheckoutSession(req, res) {
        try {
            const { planTier, email, currency, successUrl, cancelUrl, productType } = req.body;
            if (!planTier || !VALID_PLAN_TIERS.includes(planTier)) {
                res.status(400).json({
                    success: false,
                    error: 'Valid planTier (monthly, annual, lifetime, family, seat_addon, proplus_monthly, proplus_annual) is required.',
                });
                return;
            }
            const prod = (productType || 'player');
            if (prod === 'kine' || prod === 'editor') {
                const label = prod === 'kine' ? 'RAVN Kine AI Studio' : 'RAVN Video Editor FX';
                res.status(400).json({
                    success: false,
                    error: `${label} is still in production. Please join the early access waitlist — live licenses are available for RAVN Player Pro, RAVN DM Turbo, and RAVN Remote Play.`,
                });
                return;
            }
            if (prod === 'suite') {
                res.status(400).json({
                    success: false,
                    error: 'RAVN products are licensed individually. Please select RAVN Player Pro, RAVN DM Turbo, or RAVN Remote Play.',
                });
                return;
            }
            if (prod === 'player' && planTier === 'lifetime') {
                res.status(400).json({
                    success: false,
                    error: 'RAVN Player Pro does not offer a standalone Lifetime plan. Please choose Pro Annual (Save 44% with 7-Day Free Trial), Pro Monthly, or Studio Team.',
                });
                return;
            }
            if ((planTier === 'proplus_monthly' || planTier === 'proplus_annual') && prod !== 'remote') {
                res.status(400).json({
                    success: false,
                    error: 'Pro+ 5G Relay plans are exclusive to RAVN Remote Play.',
                });
                return;
            }
            const session = await StripeService.createCheckoutSession({
                planTier,
                productType: prod,
                customerEmail: email,
                currency,
                successUrl,
                cancelUrl,
            });
            res.status(200).json({
                success: true,
                sessionId: session.sessionId,
                checkoutUrl: session.checkoutUrl,
            });
        }
        catch (err) {
            console.error('[StripeController.createCheckoutSession] Error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    }
    /**
     * GET /api/v1/checkout/config
     * Returns Stripe publishable key
     */
    static async getConfig(_req, res) {
        res.status(200).json({
            success: true,
            publishableKey: config.stripe.publishableKey,
        });
    }
    /**
     * GET /api/v1/checkout/pricing?currency=usd
     * Returns authoritative product pricing in smallest currency units for frontend/client parity
     */
    static async getPricing(req, res) {
        const rawCurr = typeof req.query.currency === 'string' ? req.query.currency.toLowerCase().trim() : 'usd';
        const curr = StripeService.SUPPORTED_CURRENCIES[rawCurr] || StripeService.SUPPORTED_CURRENCIES.usd;
        res.status(200).json({
            success: true,
            currency: curr.code,
            symbol: curr.symbol,
            isZeroDecimal: Boolean(curr.isZeroDecimal),
            products: {
                player: StripeService.getProductPricing('player', curr.code),
                dm: StripeService.getProductPricing('dm', curr.code),
                remote: StripeService.getProductPricing('remote', curr.code),
            },
            remotePlayChannelPolicy: StripeService.getRemotePlayChannelPolicy(),
        });
    }
    /**
     * POST /api/v1/checkout/create-intent
     * Creates a PaymentIntent or SetupIntent for in-page Stripe Payment Element
     */
    static async createPaymentIntent(req, res) {
        try {
            const { planTier, email, currency, productType } = req.body;
            if (!planTier || !VALID_PLAN_TIERS.includes(planTier)) {
                res.status(400).json({
                    success: false,
                    error: 'Valid planTier (monthly, annual, lifetime, family, seat_addon, proplus_monthly, proplus_annual) is required.',
                });
                return;
            }
            if (!email || !email.includes('@')) {
                res.status(400).json({
                    success: false,
                    error: 'Valid customer email is required.',
                });
                return;
            }
            const prod = (productType || 'player');
            if (prod === 'kine' || prod === 'editor') {
                const label = prod === 'kine' ? 'RAVN Kine AI Studio' : 'RAVN Video Editor FX';
                res.status(400).json({
                    success: false,
                    error: `${label} is still in production. Please join the early access waitlist — live licenses are available for RAVN Player Pro, RAVN DM Turbo, and RAVN Remote Play.`,
                });
                return;
            }
            if (prod === 'suite') {
                res.status(400).json({
                    success: false,
                    error: 'RAVN products are licensed individually. Please select RAVN Player Pro, RAVN DM Turbo, or RAVN Remote Play.',
                });
                return;
            }
            if (prod === 'player' && planTier === 'lifetime') {
                res.status(400).json({
                    success: false,
                    error: 'RAVN Player Pro does not offer a standalone Lifetime plan. Please choose Pro Annual (Save 44% with 7-Day Free Trial), Pro Monthly, or Studio Team.',
                });
                return;
            }
            if ((planTier === 'proplus_monthly' || planTier === 'proplus_annual') && prod !== 'remote') {
                res.status(400).json({
                    success: false,
                    error: 'Pro+ 5G Relay plans are exclusive to RAVN Remote Play.',
                });
                return;
            }
            const intent = await StripeService.createPaymentIntent({
                planTier,
                email,
                currency,
                productType: prod,
            });
            res.status(200).json({
                success: true,
                ...intent,
            });
        }
        catch (err) {
            console.error('[StripeController.createPaymentIntent] Error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    }
    /**
     * POST /api/v1/checkout/confirm-intent
     * Confirms a verified Stripe PaymentIntent/SetupIntent and mints an Ed25519 license key (idempotent)
     */
    static async confirmIntent(req, res) {
        try {
            const { paymentIntentId, setupIntentId, email, planTier, productType } = req.body;
            if (!paymentIntentId && !setupIntentId) {
                res.status(400).json({
                    success: false,
                    error: 'A verified Stripe paymentIntentId or setupIntentId is required.',
                });
                return;
            }
            const license = await StripeService.confirmPaymentAndMintLicense({
                paymentIntentId,
                setupIntentId,
                email,
                planTier,
                productType,
            });
            res.status(200).json(license);
        }
        catch (err) {
            console.error('[StripeController.confirmIntent] Error:', err);
            res.status(400).json({ success: false, error: err.message });
        }
    }
    /**
     * POST /api/v1/webhooks/stripe
     * Handles raw Stripe webhooks with cryptographic signature verification
     */
    static async handleWebhook(req, res) {
        const signature = req.headers['stripe-signature'];
        if (!signature) {
            res.status(400).json({ error: 'Missing stripe-signature header' });
            return;
        }
        try {
            const rawBody = req.body; // Buffer from express.raw()
            const result = await StripeService.handleWebhookEvent(rawBody, signature);
            res.status(200).json(result);
        }
        catch (err) {
            console.error('[StripeController.handleWebhook] Failed:', err.message);
            res.status(400).json({ error: err.message });
        }
    }
    /**
     * POST /api/v1/billing/portal
     * Requires verified licenseKey + email ownership before opening Stripe Billing Portal
     */
    static async createPortalSession(req, res) {
        try {
            const { licenseKey, email, returnUrl } = req.body;
            if (!licenseKey || !email) {
                res.status(400).json({
                    success: false,
                    error: 'licenseKey and registered email are required to access the billing portal.',
                });
                return;
            }
            const customerId = await StripeService.resolveStripeCustomerIdForLicense(String(licenseKey), String(email));
            if (!customerId) {
                res.status(404).json({
                    success: false,
                    error: 'No Stripe billing profile found matching this license key and email address.',
                });
                return;
            }
            const portal = await StripeService.createCustomerPortalSession(customerId, returnUrl);
            res.status(200).json({ success: true, portalUrl: portal.portalUrl });
        }
        catch (err) {
            res.status(500).json({ success: false, error: err.message });
        }
    }
    /**
     * GET /api/v1/checkout/session-status
     */
    static async getSessionStatus(req, res) {
        try {
            const sessionId = req.query.session_id;
            if (!sessionId) {
                res.status(400).json({ success: false, error: 'session_id query parameter is required' });
                return;
            }
            const statusData = await StripeService.getCheckoutSessionStatus(sessionId);
            res.status(200).json({
                success: true,
                ...statusData,
            });
        }
        catch (err) {
            console.error('[StripeController.getSessionStatus] Error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    }
}
