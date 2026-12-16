import crypto from 'node:crypto';

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  avatar: string;
  role: 'admin' | 'creator' | 'user';
  provider: 'google' | 'github' | 'apple' | 'local';
  planTier: 'free' | 'pro' | 'studio';
  createdAt: string;
}

export interface AuthSession {
  token: string;
  user: UserProfile;
  expiresAt: string;
}

export class AuthService {
  private jwtSecret: string;
  private users: Map<string, UserProfile> = new Map();

  constructor() {
    this.jwtSecret = process.env.JWT_SECRET || 'ravn_kine_secure_jwt_secret_studio_2026_x89a';
    this.initDefaultUsers();
  }

  private initDefaultUsers() {
    const defaultCreator: UserProfile = {
      id: 'usr_director_elena',
      email: 'creator@ravn.studio',
      name: 'Elena Rostova',
      avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=256&q=80',
      role: 'creator',
      provider: 'google',
      planTier: 'studio',
      createdAt: new Date().toISOString()
    };
    this.users.set(defaultCreator.id, defaultCreator);
    this.users.set(defaultCreator.email, defaultCreator);
  }

  /**
   * Generates a cryptographically signed HMAC SHA-256 JWT
   */
  generateJwt(user: UserProfile, expiresInDays = 7): string {
    const header = {
      alg: 'HS256',
      typ: 'JWT'
    };

    const expTime = Math.floor(Date.now() / 1000) + expiresInDays * 24 * 60 * 60;
    const payload = {
      sub: user.id,
      email: user.email,
      name: user.name,
      avatar: user.avatar,
      role: user.role,
      provider: user.provider,
      planTier: user.planTier,
      iat: Math.floor(Date.now() / 1000),
      exp: expTime
    };

    const b64Header = Buffer.from(JSON.stringify(header)).toString('base64url');
    const b64Payload = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signature = crypto
      .createHmac('sha256', this.jwtSecret)
      .update(`${b64Header}.${b64Payload}`)
      .digest('base64url');

    return `${b64Header}.${b64Payload}.${signature}`;
  }

  /**
   * Validates and verifies JWT token signature and expiration
   */
  verifyJwt(token: string): { valid: boolean; payload?: any; error?: string } {
    try {
      if (!token || typeof token !== 'string') {
        return { valid: false, error: 'Token missing' };
      }

      const parts = token.split('.');
      if (parts.length !== 3) {
        return { valid: false, error: 'Malformed token structure' };
      }

      const [b64Header, b64Payload, providedSignature] = parts;
      const expectedSignature = crypto
        .createHmac('sha256', this.jwtSecret)
        .update(`${b64Header}.${b64Payload}`)
        .digest('base64url');

      // Constant-time comparison to prevent timing attacks
      const providedBuf = Buffer.from(providedSignature);
      const expectedBuf = Buffer.from(expectedSignature);
      if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
        return { valid: false, error: 'Invalid cryptographic signature' };
      }

      const payload = JSON.parse(Buffer.from(b64Payload, 'base64url').toString('utf8'));
      const now = Math.floor(Date.now() / 1000);

      if (payload.exp && payload.exp < now) {
        return { valid: false, error: 'Token expired' };
      }

      return { valid: true, payload };
    } catch (err: any) {
      return { valid: false, error: err.message };
    }
  }

  /**
   * OAuth 2.0 Sign In / Verification
   */
  async loginWithOAuth(provider: 'google' | 'github' | 'apple', credentialToken?: string, mockProfile?: Partial<UserProfile>): Promise<AuthSession> {
    // In production, exchange code/token with Google/GitHub/Apple OAuth token endpoint
    // Fallback/Mock mode allows seamless local development & creator studio usage
    let email = `${provider}.creator@ravn.studio`;
    let name = provider === 'google' ? 'Elena Rostova (Google)' : provider === 'github' ? 'Alex Vance (GitHub)' : 'Studio Director (Apple)';
    let avatar = provider === 'google'
      ? 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=256&q=80'
      : provider === 'github'
      ? 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=256&q=80'
      : 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=256&q=80';

    if (mockProfile?.email) email = mockProfile.email;
    if (mockProfile?.name) name = mockProfile.name;
    if (mockProfile?.avatar) avatar = mockProfile.avatar;

    const id = `usr_${provider}_${crypto.createHash('md5').update(email).digest('hex').substring(0, 10)}`;

    let user = this.users.get(email) || this.users.get(id);
    if (!user) {
      user = {
        id,
        email,
        name,
        avatar,
        role: 'creator',
        provider,
        planTier: 'studio',
        createdAt: new Date().toISOString()
      };
      this.users.set(id, user);
      this.users.set(email, user);
    } else {
      user.name = name;
      user.avatar = avatar;
      user.provider = provider;
    }

    const token = this.generateJwt(user);
    const expDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    return {
      token,
      user,
      expiresAt: expDate
    };
  }

  getUserById(id: string): UserProfile | undefined {
    return this.users.get(id);
  }
}

export const authService = new AuthService();
