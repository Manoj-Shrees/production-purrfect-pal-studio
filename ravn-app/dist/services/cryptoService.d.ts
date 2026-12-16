export type RavnProductType = 'suite' | 'player' | 'dm' | 'remote' | 'kine' | 'editor';
export type RavnPlanType = 'monthly' | 'annual' | 'lifetime' | 'family' | 'trial' | 'proplus_monthly' | 'proplus_annual';
export interface LicensePayload {
    key: string;
    email: string;
    product?: RavnProductType;
    plan: RavnPlanType;
    maxDevices: number;
    issuedAt: string;
    expiresAt: string | null;
    hardwareId?: string;
}
export interface ParsedCanonicalPayload {
    key: string;
    email: string;
    product?: string;
    plan: string;
    maxDevices: number;
    issuedAt: string;
    expiresAt: string | null;
    hardwareId?: string;
}
export interface RelayTokenPayload {
    deviceId: string;
    consoleId: string;
    region: string;
    targetPort: number;
    entitlementSource: string;
    issuedAt: string;
    expiresAt: string;
}
export declare class CryptoService {
    private static privateKey;
    private static publicKey;
    private static keysConfiguredFromEnv;
    static initialize(): void;
    static hasConfiguredKeys(): boolean;
    /**
     * Constant-time string comparison to prevent timing side-channels on admin/API keys
     */
    static verifyConstantTime(candidate: string, expected: string): boolean;
    /**
     * Generates a new Ed25519 Key Pair for Asymmetric Cryptographic Signing
     */
    static generateKeyPair(): {
        publicKey: string;
        privateKey: string;
    };
    /**
     * Generates a secure human-readable license key: RAVN-XXXX-XXXX-XXXX-XXXX
     */
    static generateLicenseKey(): string;
    /**
     * Canonicalizes license payload into a deterministic string for signing
     */
    static canonicalizePayload(payload: LicensePayload): string;
    /**
     * Strictly parses a canonical pipe-delimited license payload
     */
    static parseCanonicalPayload(canonical: string): ParsedCanonicalPayload | null;
    /**
     * Cryptographically signs payload with Ed25519 Private Key
     */
    static signPayload(payload: LicensePayload): {
        signature: string;
        canonical: string;
    };
    /**
     * Signs an ephemeral Zero-Config 5G Relay tunnel grant using Ed25519
     */
    static signRelayToken(payload: RelayTokenPayload): string;
    /**
     * Verifies an Ed25519 digital signature
     */
    static verifySignature(canonical: string, signatureBase64: string): boolean;
    /**
     * Returns current raw public key in base64
     */
    static getPublicKey(): string;
}
