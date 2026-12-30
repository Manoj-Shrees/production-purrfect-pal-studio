import { RavnProductType } from './cryptoService.js';
export type CheckoutPlanTier = 'monthly' | 'annual' | 'lifetime' | 'family' | 'seat_addon' | 'proplus_monthly' | 'proplus_annual';
export declare class StripeService {
    private static stripeClient;
    private static sanitizeRedirectUrl;
    static readonly SUPPORTED_CURRENCIES: Record<string, {
        code: string;
        symbol: string;
        isZeroDecimal?: boolean;
    }>;
    static readonly PLAN_PRICES: Record<string, Record<'monthly' | 'annual' | 'lifetime' | 'family' | 'seat_addon', number>>;
    private static readonly STOREFRONT_EXACT_PRICING;
    /**
     * Authoritative comparison & purchase channel policy for RAVN Remote Play:
     * Apple platforms use StoreKit 2 In-App Purchase (higher charge to cover App Store fees);
     * Android, Windows & Web redirect directly to ravn.purrfectpal.studio at lower direct pricing.
     */
    static getRemotePlayChannelPolicy(): {
        platformRouting: {
            ios: string;
            ipados: string;
            macos: string;
            tvos: string;
            visionos: string;
            android: string;
            windows: string;
            web: string;
        };
        websiteCheckoutUrl: string;
        websiteDirectUSD: {
            monthly: number;
            annual: number;
            lifetime: number;
            family: number;
            proplus_monthly: number;
            proplus_annual: number;
        };
        appleInAppPurchaseUSD: {
            monthly: number;
            annual: number;
            lifetime: number;
            proplus_monthly: number;
            proplus_annual: number;
        };
        appleIAPSurchargeNotice: string;
    };
    /**
     * Returns calculated plan pricing tailored per product and currency
     */
    static getProductPricing(productType?: RavnProductType, currency?: string): Record<CheckoutPlanTier, number>;
    /**
     * Creates a Stripe Checkout Session for Monthly, Annual, Pro+ Relay, Lifetime, Family, or Seat Add-on in selected currency
     */
    static createCheckoutSession(options: {
        planTier: CheckoutPlanTier;
        productType?: RavnProductType;
        customerEmail?: string;
        currency?: string;
        licenseKey?: string;
        successUrl?: string;
        cancelUrl?: string;
    }): Promise<{
        sessionId: string;
        checkoutUrl: string;
    }>;
    /**
     * Creates a PaymentIntent or SetupIntent for custom in-page Stripe checkout
     */
    static createPaymentIntent(options: {
        planTier: CheckoutPlanTier;
        email: string;
        currency?: string;
        productType?: RavnProductType;
    }): Promise<{
        clientSecret: string;
        publishableKey: string;
        customerId: string;
        amount: number;
        currency: string;
        isSubscription: boolean;
    }>;
    /**
     * Confirms a verified Stripe PaymentIntent or SetupIntent and mints the cryptographic Ed25519 license key (idempotent).
     * SECURITY: Requires a valid Stripe PaymentIntent/SetupIntent ID and derives plan/product/email authoritatively from Stripe metadata.
     */
    static confirmPaymentAndMintLicense(options: {
        paymentIntentId?: string;
        setupIntentId?: string;
        email?: string;
        planTier?: CheckoutPlanTier;
        productType?: RavnProductType;
    }): Promise<{
        success: boolean;
        licenseKey: string;
        plan: string;
        maxDevices: number;
        email: string;
        expiresAt: string | null;
    }>;
    /**
     * Processes Stripe Webhooks with cryptographic signature verification
     */
    static handleWebhookEvent(rawBody: Buffer, signatureHeader: string): Promise<{
        received: boolean;
        eventType: string;
    }>;
    /**
     * Provisions customer and cryptographic license on checkout completion
     */
    private static handleCheckoutSessionCompleted;
    /**
     * Updates subscription period and extends license expiry
     */
    private static handleSubscriptionUpdated;
    /**
     * Suspends / expires license when subscription is canceled
     */
    private static handleSubscriptionDeleted;
    private static handleInvoicePaymentSucceeded;
    private static handleInvoicePaymentFailed;
    /**
     * Creates Customer Billing Portal Session with validated returnUrl
     */
    static createCustomerPortalSession(customerId: string, returnUrl?: string): Promise<{
        portalUrl: string;
    }>;
    /**
     * Resolves Stripe customer ID securely from a verified (licenseKey, email) pair
     */
    static resolveStripeCustomerIdForLicense(licenseKey: string, email: string): Promise<string | null>;
    /**
     * Retrieves status and provisioned license key for a completed Checkout Session
     */
    static getCheckoutSessionStatus(sessionId: string): Promise<{
        status: string;
        customerEmail?: string;
        licenseKey?: string;
        planTier?: string;
        productType?: string;
    }>;
}
