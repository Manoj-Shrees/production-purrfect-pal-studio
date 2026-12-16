import { RavnPlanType, RavnProductType } from './cryptoService.js';
export interface CreateLicenseOptions {
    email: string;
    name?: string;
    productType?: RavnProductType;
    planType: RavnPlanType;
    subscriptionId?: string;
    expiresAt?: Date | null;
    maxDevices?: number;
    deviceId?: string;
}
export interface ActivationOptions {
    licenseKey: string;
    email: string;
    deviceId: string;
    deviceName?: string;
    osVersion?: string;
    appVersion?: string;
    ipAddress?: string;
    productType?: RavnProductType;
}
export interface VerifyActivationOptions {
    signedPayload: string;
    signature: string;
    deviceId?: string;
    productType?: string;
}
export interface VerifyActivationResult {
    valid: boolean;
    revoked: boolean;
    error?: string;
    licenseKey?: string;
    productType?: RavnProductType;
    plan?: string;
    includesRelay?: boolean;
    expiresAt?: string | null;
}
export declare class LicenseService {
    private static canUseMemoryFallback;
    static isProductAuthorized(licenseProduct: string | undefined, requestedProduct?: string): boolean;
    static planIncludesZeroConfigRelay(plan: string | undefined, product: string | undefined): boolean;
    private static isDbConnError;
    /**
     * Generates and stores a new cryptographically signed license in MySQL (or dev memory fallback)
     */
    static createLicense(options: CreateLicenseOptions): Promise<{
        licenseKey: string;
        signature: string;
        signedPayload: string;
        expiresAt: Date | null;
    }>;
    private static createLicenseDb;
    private static createLicenseMemory;
    /**
     * Activates a license on a specific machine/device (Machine-Locking)
     */
    static activateLicense(options: ActivationOptions): Promise<{
        success: boolean;
        message: string;
        token?: string;
        signature?: string;
        signedPayload?: string;
        licenseKey?: string;
        customerEmail?: string;
        customerName?: string;
        productType?: RavnProductType;
        plan?: string;
        includesRelay?: boolean;
        unlockedProducts?: string[];
        protocolUrls?: Record<string, string>;
        universalLinks?: Record<string, string>;
        primaryDeepLink?: string;
        primaryUniversalLink?: string;
        deviceId?: string;
        deviceName?: string;
        expiresAt?: string | null;
        activationsRemaining?: number;
        maxDevices?: number;
        activatedCount?: number;
    }>;
    private static activateLicenseDb;
    private static activateLicenseMemory;
    /**
     * Cryptographically and authoritatively verifies a signed license payload against both Ed25519
     * and live database revocation / expiry / product-scope / hardware-seat records.
     */
    static verifySignedActivation(options: VerifyActivationOptions): Promise<VerifyActivationResult>;
    /**
     * Deactivates a license from a specific machine
     */
    static deactivateLicense(licenseKey: string, deviceId: string): Promise<{
        success: boolean;
        message: string;
    }>;
    private static deactivateLicenseDb;
    private static deactivateLicenseMemory;
    /**
     * Revokes a license key permanently
     */
    static revokeLicense(licenseKey: string, reason: string): Promise<boolean>;
    /**
     * Retrieves public license status, plan, signature validity, and active devices list
     */
    static getLicenseDetails(licenseKey: string, email?: string): Promise<any>;
    private static getLicenseDetailsDb;
    private static getLicenseDetailsMemory;
    /**
     * Retrieves existing active license key and details by customer email
     */
    static getLicenseDetailsByEmail(email: string): Promise<any>;
    private static getLicenseDetailsByEmailDb;
    private static getLicenseDetailsByEmailMemory;
    /**
     * Updates license attributes (productType, planType, maxDevices, status, expiresAt)
     */
    static updateLicense(idOrKey: string, updates: {
        productType?: RavnProductType;
        planType?: RavnPlanType;
        maxDevices?: number;
        status?: 'active' | 'revoked' | 'expired' | 'suspended';
        expiresAt?: Date | null;
        revocationReason?: string | null;
    }): Promise<{
        success: boolean;
        message: string;
        license?: any;
    }>;
    /**
     * Extends a license expiration date by `days` from max(now, currentExpiresAt)
     */
    static extendLicense(idOrKey: string, days: number): Promise<{
        success: boolean;
        message: string;
        expiresAt?: string | null;
    }>;
    /**
     * Permanently deletes a license and its hardware activations
     */
    static deleteLicense(idOrKey: string): Promise<{
        success: boolean;
        message: string;
        licenseKey?: string;
    }>;
}
