import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(crypto.scrypt);

export type AuthProvider = 'Email' | 'Google' | 'Microsoft';

export function readServerEnv(key: string): string {
  const raw = process.env[key]?.trim() ?? '';
  if (
    (raw.startsWith('"') && raw.endsWith('"')) ||
    (raw.startsWith("'") && raw.endsWith("'"))
  ) {
    return raw.slice(1, -1).trim();
  }
  return raw;
}

// Session/OTP/State HMAC secret: use SESSION_SECRET, or deterministically derive from server secrets
// so multi-instance serverless environments (e.g., Vercel) share the same signing key.
const PROCESS_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  const explicit = readServerEnv('SESSION_SECRET');
  if (explicit) return explicit;

  const seedParts = [
    readServerEnv('TURSO_AUTH_TOKEN'),
    readServerEnv('SMTP_APP_PASSWORD'),
    readServerEnv('TURSO_DATABASE_URL'),
    readServerEnv('WORKOS_API_KEY'),
    readServerEnv('SMTP_USER'),
  ].filter(Boolean);

  if (seedParts.length > 0) {
    return crypto
      .createHmac('sha256', 'openpages-serverless-signing-key-v1')
      .update(seedParts.join('|'))
      .digest('hex');
  }

  return PROCESS_FALLBACK_SECRET;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) return false;
  try {
    const expected = Buffer.from(hexDigest, 'hex');
    const derived = (await scryptAsync(password, salt, 64)) as Buffer;
    if (expected.length !== derived.length) return false;
    return crypto.timingSafeEqual(expected, derived);
  } catch {
    return false;
  }
}

export function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashOtpCode(challengeId: string, code: string): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${challengeId}:${code.trim()}`)
    .digest('hex');
}

export function verifyOtpHash(
  challengeId: string,
  submittedCode: string,
  storedHash: string
): boolean {
  const candidateHex = hashOtpCode(challengeId, submittedCode);
  try {
    const a = Buffer.from(candidateHex, 'hex');
    const b = Buffer.from(storedHash, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export interface SessionTokenPayload {
  sid: string;
  sub: string;
  email: string;
  name: string;
  provider: AuthProvider;
  iat: number;
  exp: number;
}

export const PERSISTENT_SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days
export const TRANSIENT_SESSION_TTL_SECONDS = 60 * 60 * 24; // 24 hours

function signHmacToken(payload: object): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url'
  );
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${sig}`;
}

function verifyHmacToken<T extends { exp?: number }>(token: string): T | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');

  try {
    const a = Buffer.from(providedSig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as T;
    if (!parsed || typeof parsed.exp !== 'number') {
      return null;
    }
    if (parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function signSessionToken(user: {
  sid: string;
  id: string;
  email: string;
  name: string;
  provider: AuthProvider;
  ttlSeconds?: number;
}): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const ttl = user.ttlSeconds ?? PERSISTENT_SESSION_TTL_SECONDS;
  const payload: SessionTokenPayload = {
    sid: user.sid,
    sub: user.id,
    email: user.email,
    name: user.name,
    provider: user.provider,
    iat: nowSec,
    exp: nowSec + ttl,
  };
  return signHmacToken(payload);
}

export function verifySessionToken(token: string): SessionTokenPayload | null {
  const parsed = verifyHmacToken<SessionTokenPayload>(token);
  if (
    !parsed ||
    typeof parsed.sid !== 'string' ||
    typeof parsed.sub !== 'string' ||
    typeof parsed.email !== 'string'
  ) {
    return null;
  }
  const provider: AuthProvider =
    parsed.provider === 'Google' || parsed.provider === 'Microsoft'
      ? parsed.provider
      : 'Email';
  return {
    ...parsed,
    provider,
  };
}

export interface OAuthStatePayload {
  nonce: string;
  provider: 'Google' | 'Microsoft';
  origin: string;
  redirectUri: string;
  rememberMe: boolean;
  flow: 'redirect' | 'tab';
  exp: number;
}

export function signOAuthState(input: {
  provider: 'Google' | 'Microsoft';
  origin: string;
  redirectUri: string;
  rememberMe: boolean;
  flow?: 'redirect' | 'tab';
}): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: OAuthStatePayload = {
    nonce: crypto.randomBytes(16).toString('hex'),
    provider: input.provider,
    origin: input.origin,
    redirectUri: input.redirectUri,
    rememberMe: input.rememberMe,
    flow: input.flow === 'tab' ? 'tab' : 'redirect',
    exp: nowSec + 60 * 10, // 10 minutes
  };
  return signHmacToken(payload);
}

export function verifyOAuthState(stateToken: string): OAuthStatePayload | null {
  const parsed = verifyHmacToken<OAuthStatePayload>(stateToken);
  if (
    !parsed ||
    (parsed.provider !== 'Google' && parsed.provider !== 'Microsoft') ||
    typeof parsed.origin !== 'string' ||
    typeof parsed.redirectUri !== 'string' ||
    typeof parsed.nonce !== 'string'
  ) {
    return null;
  }
  return {
    ...parsed,
    flow: parsed.flow === 'tab' ? 'tab' : 'redirect',
  };
}
