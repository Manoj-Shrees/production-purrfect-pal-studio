import crypto from 'crypto';
import { config } from '../config.js';

export type RavnProductType = 'suite' | 'player' | 'dm' | 'remote' | 'kine' | 'editor';
export type RavnPlanType =
  | 'monthly'
  | 'annual'
  | 'lifetime'
  | 'family'
  | 'trial'
  | 'proplus_monthly'
  | 'proplus_annual';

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

export class CryptoService {
  private static privateKey: string = config.crypto.privateKey;
  private static publicKey: string = config.crypto.publicKey;
  private static keysConfiguredFromEnv: boolean = false;

  static initialize() {
    if (this.privateKey) {
      // Strip surrounding quotes and normalize escaped newlines (\n -> actual line break)
      this.privateKey = this.privateKey.replace(/^"|"$/g, '').replace(/\\n/g, '\n').trim();
    }
    if (this.publicKey) {
      this.publicKey = this.publicKey.replace(/^"|"$/g, '').trim();
    }

    if (this.privateKey && this.publicKey) {
      this.keysConfiguredFromEnv = true;
      return;
    }

    // In production, never silently rotate to ephemeral keys that break pinned client verification
    if (config.nodeEnv === 'production') {
      console.error('🚨 [CryptoService] CRITICAL: LICENSE_PRIVATE_KEY and LICENSE_PUBLIC_KEY must be set in production!');
      return;
    }

    // Non-production dev/test fallback: auto-generate ephemeral Ed25519 pair
    console.warn('[CryptoService] No Ed25519 keys found in development environment. Generating ephemeral dev key pair...');
    const { publicKey, privateKey } = this.generateKeyPair();
    this.privateKey = privateKey;
    this.publicKey = publicKey;
    console.log('[CryptoService] Dev Public Key (Base64):', this.publicKey);
  }

  static hasConfiguredKeys(): boolean {
    return this.keysConfiguredFromEnv || (Boolean(this.privateKey) && Boolean(this.publicKey));
  }

  /**
   * Constant-time string comparison to prevent timing side-channels on admin/API keys
   */
  static verifyConstantTime(candidate: string, expected: string): boolean {
    if (!candidate || !expected) return false;
    const a = Buffer.from(candidate, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  /**
   * Generates a new Ed25519 Key Pair for Asymmetric Cryptographic Signing
   */
  static generateKeyPair(): { publicKey: string; privateKey: string } {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });

    // Also extract raw 32-byte public key in base64 for Swift CryptoKit
    const rawPublicKey = crypto.createPublicKey(publicKey).export({ type: 'spki', format: 'der' });
    // In SPKI DER format for Ed25519, the last 32 bytes are the raw public key
    const raw32Bytes = rawPublicKey.subarray(rawPublicKey.length - 32);
    const rawBase64 = raw32Bytes.toString('base64');

    return {
      publicKey: rawBase64,
      privateKey: privateKey,
    };
  }

  /**
   * Generates a secure human-readable license key: RAVN-XXXX-XXXX-XXXX-XXXX
   */
  static generateLicenseKey(): string {
    const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Excludes ambiguous O, 0, I, 1
    const segments = 4;
    const segmentLength = 4;
    const parts: string[] = [];

    const randomBytes = crypto.randomBytes(segments * segmentLength);
    let byteIdx = 0;

    for (let i = 0; i < segments; i++) {
      let segment = '';
      for (let j = 0; j < segmentLength; j++) {
        segment += charset[randomBytes[byteIdx++] % charset.length];
      }
      parts.push(segment);
    }

    return `RAVN-${parts.join('-')}`;
  }

  /**
   * Canonicalizes license payload into a deterministic string for signing
   */
  static canonicalizePayload(payload: LicensePayload): string {
    return [
      `key=${payload.key.trim().toUpperCase()}`,
      `email=${payload.email.trim().toLowerCase()}`,
      payload.product ? `prod=${payload.product}` : '',
      `plan=${payload.plan}`,
      `maxDevices=${payload.maxDevices}`,
      `issuedAt=${payload.issuedAt}`,
      `expiresAt=${payload.expiresAt ?? 'never'}`,
      payload.hardwareId ? `hw=${payload.hardwareId}` : '',
    ].filter(Boolean).join('|');
  }

  /**
   * Strictly parses a canonical pipe-delimited license payload
   */
  static parseCanonicalPayload(canonical: string): ParsedCanonicalPayload | null {
    if (!canonical || typeof canonical !== 'string') return null;
    const map: Record<string, string> = {};
    for (const part of canonical.split('|')) {
      const eqIdx = part.indexOf('=');
      if (eqIdx <= 0) continue;
      const k = part.slice(0, eqIdx);
      const v = part.slice(eqIdx + 1);
      map[k] = v;
    }
    if (!map.key || !map.email || !map.plan || !map.issuedAt) {
      return null;
    }
    const rawExp = map.expiresAt;
    const expiresAt = !rawExp || rawExp.toLowerCase() === 'never' ? null : rawExp;
    const parsedMax = parseInt(map.maxDevices || '1', 10);
    return {
      key: map.key.trim().toUpperCase(),
      email: map.email.trim().toLowerCase(),
      product: map.prod ? map.prod.trim().toLowerCase() : undefined,
      plan: map.plan.trim().toLowerCase(),
      maxDevices: Number.isFinite(parsedMax) && parsedMax > 0 ? parsedMax : 1,
      issuedAt: map.issuedAt,
      expiresAt,
      hardwareId: map.hw ? map.hw.trim() : undefined,
    };
  }

  /**
   * Cryptographically signs payload with Ed25519 Private Key
   */
  static signPayload(payload: LicensePayload): { signature: string; canonical: string } {
    if (!this.privateKey) {
      this.initialize();
    }
    if (!this.privateKey) {
      throw new Error('Ed25519 signing key is not configured on the server.');
    }

    const cleanPrivateKey = this.privateKey.replace(/^"|"$/g, '').replace(/\\n/g, '\n').trim();
    const canonical = this.canonicalizePayload(payload);
    const signature = crypto.sign(null, Buffer.from(canonical, 'utf8'), cleanPrivateKey);
    return {
      signature: signature.toString('base64'),
      canonical,
    };
  }

  /**
   * Signs an ephemeral Zero-Config 5G Relay tunnel grant using Ed25519
   */
  static signRelayToken(payload: RelayTokenPayload): string {
    if (!this.privateKey) {
      this.initialize();
    }
    if (!this.privateKey) {
      throw new Error('Ed25519 signing key is not configured for relay token issuance.');
    }
    const cleanPrivateKey = this.privateKey.replace(/^"|"$/g, '').replace(/\\n/g, '\n').trim();
    const canonical = [
      `dev=${payload.deviceId}`,
      `console=${payload.consoleId}`,
      `region=${payload.region}`,
      `port=${payload.targetPort}`,
      `src=${payload.entitlementSource}`,
      `iat=${payload.issuedAt}`,
      `exp=${payload.expiresAt}`,
    ].join('|');
    const sig = crypto.sign(null, Buffer.from(canonical, 'utf8'), cleanPrivateKey).toString('base64');
    return Buffer.from(JSON.stringify({ payload: canonical, signature: sig })).toString('base64url');
  }

  /**
   * Verifies an Ed25519 digital signature
   */
  static verifySignature(canonical: string, signatureBase64: string): boolean {
    try {
      if (!this.publicKey) this.initialize();
      if (!this.publicKey) return false;

      const cleanPublicKey = this.publicKey.replace(/^"|"$/g, '').trim();
      // Construct SPKI DER buffer from 32-byte base64 public key
      const rawPublicKey = Buffer.from(cleanPublicKey, 'base64');
      const spkiHeader = Buffer.from([
        0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00
      ]);
      const spkiDer = Buffer.concat([spkiHeader, rawPublicKey]);

      const keyObject = crypto.createPublicKey({
        key: spkiDer,
        format: 'der',
        type: 'spki',
      });

      const signature = Buffer.from(signatureBase64, 'base64');
      return crypto.verify(null, Buffer.from(canonical, 'utf8'), keyObject, signature);
    } catch (err) {
      console.error('[CryptoService] Verification error:', err);
      return false;
    }
  }

  /**
   * Returns current raw public key in base64
   */
  static getPublicKey(): string {
    if (!this.publicKey) this.initialize();
    return this.publicKey;
  }
}
