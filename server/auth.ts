import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(crypto.scrypt);

function readEnv(key: string): string {
  const raw = process.env[key]?.trim() ?? '';
  if (
    (raw.startsWith('"') && raw.endsWith('"')) ||
    (raw.startsWith("'") && raw.endsWith("'"))
  ) {
    return raw.slice(1, -1).trim();
  }
  return raw;
}

// Session/OTP HMAC secret: use SESSION_SECRET, or deterministically derive from server secrets
// so multi-instance serverless environments (e.g., Vercel) share the same signing key.
const PROCESS_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  const explicit = readEnv('SESSION_SECRET');
  if (explicit) return explicit;

  const seedParts = [
    readEnv('TURSO_AUTH_TOKEN'),
    readEnv('SMTP_APP_PASSWORD'),
    readEnv('TURSO_DATABASE_URL'),
    readEnv('SMTP_USER'),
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
  sub: string;
  email: string;
  name: string;
  provider: 'Email';
  iat: number;
  exp: number;
}

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days

export function signSessionToken(user: {
  id: string;
  email: string;
  name: string;
}): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: SessionTokenPayload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    provider: 'Email',
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url'
  );
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${sig}`;
}

export function verifySessionToken(token: string): SessionTokenPayload | null {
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
    ) as SessionTokenPayload;
    if (
      !parsed ||
      typeof parsed.sub !== 'string' ||
      typeof parsed.email !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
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
