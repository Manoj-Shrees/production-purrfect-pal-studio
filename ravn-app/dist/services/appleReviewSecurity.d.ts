import { Request } from 'express';
/**
 * Official Apple Inc. corporate & App Review IP ranges (ARIN / RIPE / APNIC):
 *  - 17.0.0.0/8         (Apple Inc. global Class A — Cupertino, Cork, Austin, Tokyo, Singapore)
 *  - 2620:149::/32      (Apple Inc. ARIN IPv6)
 *  - 2a01:b740::/32     (Apple Inc. RIPE EMEA IPv6)
 *  - 2403:300::/32      (Apple Inc. APNIC APAC IPv6)
 */
export declare const APPLE_OFFICIAL_CIDRS: readonly string[];
export type AppleReviewEndpoint = 'activate' | 'lookup' | 'verify' | 'relay' | 'deactivate';
export interface AppleReviewAuditEntry {
    timestamp: string;
    event: 'APPLE_REVIEW_ACCESS_GRANTED' | 'APPLE_REVIEW_ACCESS_DENIED';
    endpoint: AppleReviewEndpoint;
    ipAddress: string;
    reason: string;
    authMethod?: string;
    deviceId?: string;
    osVersion?: string;
    userAgent?: string;
}
export interface AppleReviewAuthContext {
    endpoint: AppleReviewEndpoint;
    licenseKey?: string;
    email?: string;
    ipAddress?: string;
    osVersion?: string;
    deviceName?: string;
    userAgent?: string;
    deviceId?: string;
    reviewSecret?: string;
    isAdmin?: boolean;
}
export interface AppleReviewAuthDecision {
    isAppleReview: boolean;
    allowed: boolean;
    statusCode?: number;
    code?: string;
    reason?: string;
    authMethod?: 'apple_cidr' | 'allowed_ip' | 'review_secret' | 'admin' | 'localhost_dev';
}
export declare function ipMatchesCidr(rawIp: string, cidrOrIp: string): boolean;
export declare function isLoopbackIp(rawIp: string): boolean;
export declare function isAppleOfficialIp(rawIp: string): boolean;
export declare class AppleReviewSecurity {
    private static runtimeEnabled;
    private static recentAuditEvents;
    static getReviewLicenseKey(): string;
    static getReviewEmail(): string;
    static getTokenTtlHours(): number;
    static getMaxDevices(): number;
    static getReviewExpiresAt(): Date;
    static isEnabled(): boolean;
    static setEnabled(enabled: boolean): void;
    static isReviewLicenseKey(licenseKey: string | undefined | null): boolean;
    static isReviewEmail(email: string | undefined | null): boolean;
    static isReviewTarget(licenseKey?: string | null, email?: string | null): boolean;
    /**
     * Computes a short-lived rolling offline token expiry (default 48h) bounded by the review license's hard expiry.
     * Ensures even an extracted offline Ed25519 token auto-expires quickly.
     */
    static computeShortLivedTokenExpiry(licenseExpiresAt: Date | null): Date;
    /**
     * Spoof-resistant client IP extraction.
     * Prefers Nginx's unconditionally overwritten X-Real-IP, then Express req.ip (trust proxy = 1),
     * then the RIGHTMOST hop of X-Forwarded-For (never leftmost, which callers can forge).
     */
    static extractClientIp(req: Request): string;
    static extractReviewSecret(req: Request): string;
    /**
     * Checks whether request metadata comes from a genuine Apple platform (iOS/iPadOS/macOS/tvOS/visionOS).
     */
    static isApplePlatform(options: {
        osVersion?: string;
        userAgent?: string;
        deviceName?: string;
        requirePositiveSignal: boolean;
    }): boolean;
    static authorizeRequest(ctx: AppleReviewAuthContext): AppleReviewAuthDecision;
    private static recordAudit;
    static getStatusSnapshot(): {
        enabled: boolean;
        strictIp: boolean;
        allowLocalhost: boolean;
        hasRemoteReviewerSecret: boolean;
        licenseKeyMasked: string;
        email: string;
        productType: string;
        planType: string;
        includesZeroConfigRelay: boolean;
        maxDevices: number;
        tokenTtlHours: number;
        expiresAt: string;
        officialAppleCidrs: readonly string[];
        extraAllowedIpsCount: number;
        recentEvents: AppleReviewAuditEntry[];
    };
}
