import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  PERSISTENT_SESSION_TTL_SECONDS,
  TRANSIENT_SESSION_TTL_SECONDS,
  generateOtpCode,
  hashOtpCode,
  hashPassword,
  readServerEnv,
  signOAuthState,
  signSessionToken,
  verifyOAuthState,
  verifyOtpHash,
  verifyPassword,
  verifySessionToken,
  type AuthProvider,
  type SessionTokenPayload,
} from './auth.ts';
import {
  BUILTIN_PRO_ACCOUNT_EMAIL,
  activateUserProSubscription,
  clearReadingProgressForUser,
  clearUserSearchHistory,
  consumeOtpChallenge,
  countRecentOtpChallenges,
  createBookComment,
  createOrActivateUser,
  createPendingChapaTransaction,
  createSiteReview,
  createUserSession,
  deleteBookComment,
  deleteReadingProgressBook,
  deleteUserSearch,
  ensureDatabaseSchema,
  ensureUserProfile,
  findActiveSession,
  findChapaTransaction,
  findOtpChallengeById,
  findUserByEmail,
  findUserById,
  findUserIdByUsername,
  getBookTranslationFromDb,
  getGlobalTopReaders,
  getPassageTranslationFromDb,
  getPublicPlatformStats,
  getReaderProfileView,
  getUnfinishedBooksForUser,
  getUserBundle,
  getUserEntitlements,
  incrementOtpAttempts,
  insertOtpChallenge,
  isTursoConfigured,
  listBookComments,
  listCachedBookTranslationLanguages,
  listSiteReviews,
  markChapaTransactionStatus,
  markReadingReminderSent,
  recordDownloadEventWithQuota,
  recordUserDownloadCount,
  removeSavedBook,
  revokeAllUserSessions,
  revokeUserSession,
  savePassageTranslationInDb,
  saveSupportMessage,
  searchPublicReaders,
  toggleReaderProfileLike,
  updateUserLastLogin,
  updateUserPassword,
  updateUserProfileRecord,
  upsertBookTranslationInDb,
  upsertOAuthUser,
  upsertReadingProgress,
  upsertSavedBook,
  upsertUserPreferences,
  upsertUserSearch,
  type DbUserPreferences,
  type DbUserRow,
} from './db.ts';
import {
  isSupportedTranslationLang,
  translateBookDetailsWithGemini,
  translatePassageBlocksWithGemini,
} from './translate.ts';
import {
  PRO_MONTHLY_DURATION_DAYS,
  PRO_MONTHLY_PRICE_ETB,
  PRO_MONTHLY_PRICE_USD,
  PRO_YEARLY_DISCOUNT_PCT,
  PRO_YEARLY_DURATION_DAYS,
  PRO_YEARLY_PRICE_ETB,
  PRO_YEARLY_PRICE_USD,
  getChapaConfigStatus,
  getPlanDurationDays,
  initializeChapaCheckout,
  verifyChapaTransaction,
  verifyChapaWebhookSignature,
  type ProBillingCycle,
  type SupportedChapaCurrency,
} from './chapa.ts';
import {
  getSupportEmailAddress,
  isSmtpConfigured,
  sendLoginNotificationEmail,
  sendOtpEmail,
  sendSupportQuestionEmail,
  sendUnfinishedBooksReminderEmail,
} from './email.ts';
import {
  buildReadingHistoryUrl,
  processDueDownloadLimitLiftEmails,
  processDueReadingReminders,
  rememberPublicOrigin,
} from './reminders.ts';
import {
  authenticateWorkosCallbackCode,
  buildWorkosAuthorizationUrl,
  hasWorkosApiKey,
  hasWorkosClientId,
  isWorkosConfigured,
  revokeWorkosSession,
} from './workos.ts';

const SESSION_COOKIE_NAME = 'openpages_session';
const OTP_EXPIRY_MS = 10 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function isAllowedAccountEmail(email: string): boolean {
  return email === BUILTIN_PRO_ACCOUNT_EMAIL || EMAIL_RE.test(email);
}

interface AuthenticatedRequest extends Request {
  authUser?: SessionTokenPayload;
  rawToken?: string;
}

function parseCookies(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function isHttpsRequest(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') {
    return true;
  }
  return req.secure;
}

function setSessionCookie(
  req: Request,
  res: Response,
  token: string,
  persistent: boolean,
  sameSiteMode: 'auto' | 'lax' = 'auto'
): void {
  const https = isHttpsRequest(req);
  const maxAgeAttr = persistent
    ? `; Max-Age=${PERSISTENT_SESSION_TTL_SECONDS}`
    : '';
  let cookieAttrs: string;
  if (sameSiteMode === 'lax') {
    cookieAttrs = https
      ? `Path=/; HttpOnly; Secure; SameSite=Lax${maxAgeAttr}`
      : `Path=/; HttpOnly; SameSite=Lax${maxAgeAttr}`;
  } else {
    cookieAttrs = https
      ? `Path=/; HttpOnly; Secure; SameSite=None; Partitioned${maxAgeAttr}`
      : `Path=/; HttpOnly; SameSite=Lax${maxAgeAttr}`;
  }
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; ${cookieAttrs}`
  );
}

function clearSessionCookie(res: Response): void {
  res.setHeader('Set-Cookie', [
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`,
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`,
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`,
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`,
  ]);
}

function isSameOriginMutationAllowed(req: Request): boolean {
  if (req.headers['x-requested-with'] === 'OpenPages') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '')
    .toString()
    .split(',')[0]
    .trim();
  if (!origin || !host) return false;
  try {
    const parsedOrigin = new URL(origin);
    return parsedOrigin.host === host;
  } catch {
    return false;
  }
}

function extractAuthToken(req: Request): {
  token: string | null;
  viaBearer: boolean;
} {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return { token, viaBearer: true };
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) return { token: cookieToken, viaBearer: false };
  return { token: null, viaBearer: false };
}

function getClientRequestMeta(req: Request): {
  ipAddress: string;
  userAgent: string;
} {
  const forwardedFor = req.headers['x-forwarded-for'];
  let ipAddress = '';
  if (typeof forwardedFor === 'string' && forwardedFor.trim()) {
    ipAddress = forwardedFor.split(',')[0].trim().slice(0, 64);
  } else if (typeof req.ip === 'string') {
    ipAddress = req.ip.replace(/^::ffff:/, '').slice(0, 64);
  }
  const userAgent = String(req.headers['user-agent'] || '').slice(0, 300);
  return { ipAddress, userAgent };
}

function resolveRequestOrigin(req: Request): string {
  const forwardedHost = req.headers['x-forwarded-host'];
  const rawHost = (
    typeof forwardedHost === 'string' && forwardedHost.trim()
      ? forwardedHost.split(',')[0]
      : req.headers.host || ''
  )
    .toString()
    .trim();

  const protoHeader = req.headers['x-forwarded-proto'];
  const proto =
    typeof protoHeader === 'string' && protoHeader.trim()
      ? protoHeader.split(',')[0].trim()
      : req.secure
      ? 'https'
      : 'http';

  if (rawHost && /^[a-zA-Z0-9.-]+(:\d+)?$/.test(rawHost)) {
    return `${proto === 'https' ? 'https' : 'http'}://${rawHost}`;
  }

  const appUrl = readServerEnv('APP_URL');
  if (appUrl && /^https?:\/\//i.test(appUrl)) {
    try {
      return new URL(appUrl).origin;
    } catch {
      // Fallback below
    }
  }

  return 'http://localhost:3000';
}

function safeJsonForScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function escapeHtmlText(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function issueSessionAndNotifyLogin(options: {
  req: Request;
  res: Response;
  user: DbUserRow;
  provider: AuthProvider;
  rememberMe: boolean;
  workosSessionId?: string | null;
  sendLoginEmail: boolean;
  sameSiteMode?: 'auto' | 'lax';
}): Promise<{
  token: string;
  user: {
    id: string;
    name: string;
    email: string;
    provider: AuthProvider;
  };
}> {
  const now = Date.now();
  const sessionId = crypto.randomUUID();
  const ttlSeconds = options.rememberMe
    ? PERSISTENT_SESSION_TTL_SECONDS
    : TRANSIENT_SESSION_TTL_SECONDS;
  const expiresAt = now + ttlSeconds * 1000;

  await createUserSession({
    id: sessionId,
    userId: options.user.id,
    provider: options.provider,
    workosSessionId: options.workosSessionId ?? null,
    expiresAt,
    createdAt: now,
  });

  const token = signSessionToken({
    sid: sessionId,
    id: options.user.id,
    email: options.user.email,
    name: options.user.name,
    provider: options.provider,
    ttlSeconds,
  });

  setSessionCookie(
    options.req,
    options.res,
    token,
    options.rememberMe,
    options.sameSiteMode ?? 'auto'
  );

  if (options.sendLoginEmail && isSmtpConfigured()) {
    const meta = getClientRequestMeta(options.req);
    await sendLoginNotificationEmail({
      to: options.user.email,
      name: options.user.name,
      provider: options.provider,
      loginAt: now,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    }).catch((err) => {
      console.error('[auth/login notification email]', err);
    });
  }

  return {
    token,
    user: {
      id: options.user.id,
      name: options.user.name,
      email: options.user.email,
      provider: options.provider,
    },
  };
}

async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const { token, viaBearer } = extractAuthToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  if (
    !viaBearer &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase()) &&
    !isSameOriginMutationAllowed(req)
  ) {
    res.status(403).json({ error: 'Invalid request origin.' });
    return;
  }

  const payload = verifySessionToken(token);
  if (!payload) {
    clearSessionCookie(res);
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }

  const activeSession = await findActiveSession(payload.sid);
  if (!activeSession) {
    clearSessionCookie(res);
    res.status(401).json({ error: 'Session ended. Please sign in again.' });
    return;
  }

  const dbUser = await findUserById(payload.sub);
  if (!dbUser) {
    clearSessionCookie(res);
    res.status(401).json({ error: 'Account not found.' });
    return;
  }

  const provider: AuthProvider =
    payload.provider === 'Google' || payload.provider === 'Microsoft'
      ? payload.provider
      : dbUser.provider === 'Google' || dbUser.provider === 'Microsoft'
      ? dbUser.provider
      : 'Email';

  req.authUser = {
    ...payload,
    name: dbUser.name,
    email: dbUser.email,
    provider,
  };
  req.rawToken = token;
  rememberPublicOrigin(resolveRequestOrigin(req));
  next();
}

function sanitizeBookId(raw: string): string {
  return raw.trim().slice(0, 120);
}

function renderOAuthPopupResultHtml(options: {
  ok: boolean;
  targetOrigin: string;
  token?: string;
  user?: { id: string; name: string; email: string; provider: AuthProvider };
  error?: string;
}): string {
  const payload = options.ok
    ? {
        type: 'WORKOS_AUTH_SUCCESS',
        token: options.token,
        user: options.user,
      }
    : {
        type: 'WORKOS_AUTH_ERROR',
        error: options.error || 'Authentication failed.',
      };

  const safeOriginJson = safeJsonForScript(options.targetOrigin || '/');
  const safePayloadJson = safeJsonForScript(payload);
  const heading = options.ok ? 'Signed in to OpenPages' : 'Sign-in could not be completed';
  const subtitle = options.ok
    ? 'Returning you to your reading library...'
    : options.error || 'Please close this window and try again.';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtmlText(heading)} — OpenPages</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #DFD9D3;
        color: #141414;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif;
        padding: 24px;
      }
      .card {
        max-width: 400px;
        width: 100%;
        background: #F4F0EC;
        border: 1.5px solid #141414;
        padding: 28px;
      }
      .brand {
        font-weight: 900;
        font-size: 22px;
        letter-spacing: -0.04em;
        margin-bottom: 14px;
      }
      .dot { color: #00A9B5; }
      h1 {
        font-size: 18px;
        margin: 0 0 8px;
      }
      p {
        font-size: 14px;
        line-height: 1.5;
        color: #45423E;
        margin: 0 0 18px;
      }
      a.btn {
        display: inline-block;
        padding: 10px 18px;
        background: #141414;
        color: #F4F0EC;
        text-decoration: none;
        font-size: 13.5px;
        font-weight: 600;
      }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="brand">OpenPages<span class="dot">.</span></div>
      <h1>${escapeHtmlText(heading)}</h1>
      <p>${escapeHtmlText(subtitle)}</p>
      <a class="btn" href="${escapeHtmlText(options.targetOrigin || '/')}">Continue to OpenPages</a>
    </div>
    <script>
      (function () {
        var payload = ${safePayloadJson};
        var targetOrigin = ${safeOriginJson};
        try {
          if (window.opener && !window.opener.closed) {
            window.opener.postMessage(payload, targetOrigin === '/' ? '*' : targetOrigin);
            window.close();
            setTimeout(function () { window.close(); }, 180);
            return;
          }
        } catch (err) {
          // Fallback to direct navigation below
        }
        if (payload.type === 'WORKOS_AUTH_SUCCESS') {
          window.location.replace(targetOrigin || '/');
        }
      })();
    </script>
  </body>
</html>`;
}

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '512kb' }));

  // Ensure Turso/libSQL schema exists before any API route runs (safe on serverless cold starts)
  app.use('/api', async (_req, res, next) => {
    try {
      await ensureDatabaseSchema();
      next();
    } catch (err) {
      console.error('[db schema init]', err);
      res.status(500).json({ error: 'Database initialization failed.' });
    }
  });

  // Health & config status (never exposes secrets)
  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const chapa = getChapaConfigStatus();
    res.json({
      ok: true,
      dbMode: isTursoConfigured() ? 'turso' : 'local',
      emailConfigured: isSmtpConfigured(),
      workosConfigured: isWorkosConfigured(),
      chapaConfigured: chapa.configured,
      chapaMode: chapa.mode,
      supportEmail: getSupportEmailAddress(),
    });
  });

  // Direct Email + Password Sign In (no OTP) — emails login notification on every login
  app.post('/api/auth/login', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawEmail =
        typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const email =
        rawEmail.replace(/\s+/g, '') === BUILTIN_PRO_ACCOUNT_EMAIL
          ? BUILTIN_PRO_ACCOUNT_EMAIL
          : rawEmail;
      const password =
        typeof body.password === 'string' ? body.password : '';
      const rememberMe = body.rememberMe !== false;

      if (!isAllowedAccountEmail(email) || email.length > 160) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (!password) {
        res.status(400).json({ error: 'Please enter your password.' });
        return;
      }

      const user = await findUserByEmail(email);
      if (!user) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      if (user.password_hash === 'oauth-managed') {
        const providerName =
          user.provider === 'Google' || user.provider === 'Microsoft'
            ? user.provider
            : 'social';
        res.status(401).json({
          error: `This account signs in with ${providerName}. Click Continue with ${providerName} below, or use Forgot password to set a password.`,
        });
        return;
      }

      let passwordOk = await verifyPassword(password, user.password_hash);
      if (!passwordOk && email === BUILTIN_PRO_ACCOUNT_EMAIL) {
        const normalizedBuiltinPassword = password
          .trim()
          .toLowerCase()
          .replace(/\s+/g, ' ');
        if (normalizedBuiltinPassword) {
          passwordOk = await verifyPassword(
            normalizedBuiltinPassword,
            user.password_hash
          );
        }
      }
      if (!passwordOk) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const now = Date.now();
      await updateUserLastLogin(user.id, now);

      const [session, entitlements] = await Promise.all([
        issueSessionAndNotifyLogin({
          req,
          res,
          user,
          provider: 'Email',
          rememberMe,
          sendLoginEmail: email !== BUILTIN_PRO_ACCOUNT_EMAIL,
        }),
        getUserEntitlements(user.id).catch(() => null),
      ]);

      res.json({
        ...session,
        user: {
          ...session.user,
          isPro: entitlements?.isPro ?? false,
        },
        entitlements,
      });
    } catch (err) {
      console.error('[auth/login]', err);
      res.status(500).json({
        error: 'Unable to sign in right now. Please try again.',
      });
    }
  });

  // Request 6-digit OTP for signup or password reset (no longer used for login)
  app.post('/api/auth/request-otp', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const mode =
        body.mode === 'signup' || body.mode === 'reset' ? body.mode : null;
      const email =
        typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password =
        typeof body.password === 'string' ? body.password : '';
      const name =
        typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';

      if (!mode) {
        res.status(400).json({
          error:
            body.mode === 'login'
              ? 'Sign-in uses your password directly without an OTP code.'
              : 'Invalid verification request mode.',
        });
        return;
      }

      if (!EMAIL_RE.test(email) || email.length > 160) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }

      if (!isSmtpConfigured()) {
        res.status(503).json({
          error:
            'Verification email delivery is not configured yet. Set SMTP_USER and SMTP_APP_PASSWORD in server secrets.',
          code: 'SMTP_NOT_CONFIGURED',
        });
        return;
      }

      // Per-email rate limiting: 25s cooldown & max 8 requests per 15 minutes
      const now = Date.now();
      const recent = await countRecentOtpChallenges(email, now - 15 * 60 * 1000);
      if (recent.latestCreatedAt > now - 25_000) {
        const waitSec = Math.ceil((25_000 - (now - recent.latestCreatedAt)) / 1000);
        res.status(429).json({
          error: `Please wait ${waitSec}s before requesting another code.`,
        });
        return;
      }
      if (recent.count >= 8) {
        res.status(429).json({
          error: 'Too many verification requests. Please try again in a few minutes.',
        });
        return;
      }

      if (mode === 'signup') {
        if (name.length < 2) {
          res.status(400).json({ error: 'Please enter your full name.' });
          return;
        }
        if (password.length < 8 || password.length > 128) {
          res.status(400).json({
            error: 'Password must be between 8 and 128 characters.',
          });
          return;
        }
        const existing = await findUserByEmail(email);
        if (existing) {
          res.status(409).json({
            error: 'An account with this email already exists. Please sign in.',
          });
          return;
        }

        const challengeId = crypto.randomUUID();
        const code = generateOtpCode();
        const codeHash = hashOtpCode(challengeId, code);
        const passwordHash = await hashPassword(password);

        await insertOtpChallenge({
          id: challengeId,
          email,
          purpose: 'signup',
          codeHash,
          pendingName: name,
          pendingPasswordHash: passwordHash,
          expiresAt: now + OTP_EXPIRY_MS,
          createdAt: now,
        });

        await sendOtpEmail({ to: email, name, code, purpose: 'signup' });

        res.json({
          challengeId,
          email,
          expiresInSeconds: Math.floor(OTP_EXPIRY_MS / 1000),
        });
        return;
      }

      // mode === 'reset'
      const existing = await findUserByEmail(email);
      const challengeId = crypto.randomUUID();
      if (existing) {
        const code = generateOtpCode();
        const codeHash = hashOtpCode(challengeId, code);
        await insertOtpChallenge({
          id: challengeId,
          email,
          purpose: 'reset',
          codeHash,
          expiresAt: now + OTP_EXPIRY_MS,
          createdAt: now,
        });
        await sendOtpEmail({
          to: email,
          name: existing.name,
          code,
          purpose: 'reset',
        });
      }

      res.json({
        challengeId,
        email,
        expiresInSeconds: Math.floor(OTP_EXPIRY_MS / 1000),
      });
    } catch (err) {
      console.error('[auth/request-otp]', err);
      res.status(500).json({
        error: 'Unable to send verification code right now. Please try again.',
      });
    }
  });

  // Verify 6-digit OTP for signup
  app.post('/api/auth/verify-otp', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      const body = (req.body ?? {}) as Record<string, unknown>;
      const challengeId =
        typeof body.challengeId === 'string' ? body.challengeId.trim() : '';
      const email =
        typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const code =
        typeof body.code === 'string' ? body.code.replace(/\s+/g, '') : '';
      const rememberMe = body.rememberMe !== false;

      if (!challengeId || !EMAIL_RE.test(email) || !/^\d{6}$/.test(code)) {
        res.status(400).json({ error: 'Please enter the full 6-digit code.' });
        return;
      }

      const challenge = await findOtpChallengeById(challengeId);
      if (
        !challenge ||
        challenge.email !== email ||
        challenge.purpose !== 'signup'
      ) {
        res.status(400).json({ error: 'Invalid or expired verification code.' });
        return;
      }

      if (challenge.consumed) {
        res.status(400).json({
          error: 'This code has already been used. Please request a new one.',
        });
        return;
      }

      const now = Date.now();
      if (challenge.expires_at < now) {
        await consumeOtpChallenge(challenge.id);
        res.status(400).json({
          error: 'Verification code expired. Please request a fresh 6-digit code.',
        });
        return;
      }

      if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
        await consumeOtpChallenge(challenge.id);
        res.status(429).json({
          error: 'Too many incorrect attempts. Please request a new code.',
        });
        return;
      }

      const validCode = verifyOtpHash(challenge.id, code, challenge.code_hash);
      if (!validCode) {
        await incrementOtpAttempts(challenge.id);
        const remaining = Math.max(0, OTP_MAX_ATTEMPTS - (challenge.attempts + 1));
        res.status(401).json({
          error:
            remaining > 0
              ? `Incorrect code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`
              : 'Too many incorrect attempts. Please request a new code.',
        });
        return;
      }

      await consumeOtpChallenge(challenge.id);

      let userRecord = await findUserByEmail(email);
      if (!userRecord) {
        if (!challenge.pending_name || !challenge.pending_password_hash) {
          res.status(400).json({
            error: 'Signup challenge incomplete. Please register again.',
          });
          return;
        }
        userRecord = await createOrActivateUser({
          id: crypto.randomUUID(),
          email,
          name: challenge.pending_name,
          passwordHash: challenge.pending_password_hash,
          now,
        });
      } else {
        await updateUserLastLogin(userRecord.id, now);
      }

      const session = await issueSessionAndNotifyLogin({
        req,
        res,
        user: userRecord,
        provider: 'Email',
        rememberMe,
        sendLoginEmail: false,
      });

      res.json(session);
    } catch (err) {
      console.error('[auth/verify-otp]', err);
      res.status(500).json({ error: 'Verification failed. Please try again.' });
    }
  });

  // Reset password using verified 6-digit OTP (revokes all prior sessions)
  app.post('/api/auth/reset-password', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const challengeId =
        typeof body.challengeId === 'string' ? body.challengeId.trim() : '';
      const email =
        typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const code =
        typeof body.code === 'string' ? body.code.replace(/\s+/g, '') : '';
      const newPassword =
        typeof body.newPassword === 'string' ? body.newPassword : '';

      if (!challengeId || !EMAIL_RE.test(email) || !/^\d{6}$/.test(code)) {
        res.status(400).json({ error: 'Please enter a valid 6-digit code.' });
        return;
      }
      if (newPassword.length < 8 || newPassword.length > 128) {
        res.status(400).json({
          error: 'New password must be between 8 and 128 characters.',
        });
        return;
      }

      const challenge = await findOtpChallengeById(challengeId);
      if (
        !challenge ||
        challenge.email !== email ||
        challenge.purpose !== 'reset' ||
        challenge.consumed ||
        challenge.expires_at < Date.now() ||
        challenge.attempts >= OTP_MAX_ATTEMPTS
      ) {
        res.status(400).json({ error: 'Invalid or expired verification code.' });
        return;
      }

      const validCode = verifyOtpHash(challenge.id, code, challenge.code_hash);
      if (!validCode) {
        await incrementOtpAttempts(challenge.id);
        res.status(401).json({ error: 'Incorrect verification code.' });
        return;
      }

      await consumeOtpChallenge(challenge.id);
      const nextHash = await hashPassword(newPassword);
      await updateUserPassword(email, nextHash);

      const user = await findUserByEmail(email);
      if (user) {
        await revokeAllUserSessions(user.id);
      }

      res.json({ ok: true });
    } catch (err) {
      console.error('[auth/reset-password]', err);
      res.status(500).json({ error: 'Unable to reset password right now.' });
    }
  });

  // WorkOS OAuth URL generator for Google & Microsoft sign-in/signup
  app.get('/api/auth/workos/url', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const rawProvider = String(req.query.provider || '').toLowerCase();
      const provider: 'Google' | 'Microsoft' | null =
        rawProvider === 'google'
          ? 'Google'
          : rawProvider === 'microsoft'
          ? 'Microsoft'
          : null;

      if (!provider) {
        res.status(400).json({ error: 'Unsupported social sign-in provider.' });
        return;
      }

      if (!isWorkosConfigured()) {
        const missingParts: string[] = [];
        if (!hasWorkosApiKey()) missingParts.push('WORKOS_API_KEY');
        if (!hasWorkosClientId()) missingParts.push('WORKOS_CLIENT_ID');
        res.status(503).json({
          error: `${provider} sign-in requires ${missingParts.join(' and ')} configured on the server.`,
          code: 'WORKOS_NOT_CONFIGURED',
        });
        return;
      }

      const rememberMe = req.query.rememberMe !== 'false';
      const flow: 'redirect' | 'tab' =
        req.query.flow === 'tab' ? 'tab' : 'redirect';
      const origin = resolveRequestOrigin(req);
      const redirectUri = `${origin}/api/auth/workos/callback`;
      const state = signOAuthState({
        provider,
        origin,
        redirectUri,
        rememberMe,
        flow,
      });

      const url = buildWorkosAuthorizationUrl({
        provider,
        redirectUri,
        state,
      });

      res.json({ url, redirectUri });
    } catch (err) {
      console.error('[auth/workos/url]', err);
      res.status(500).json({
        error: 'Could not start social sign-in. Please try again.',
      });
    }
  });

  // WorkOS OAuth callback (handles GoogleOAuth & MicrosoftOAuth code exchange)
  const handleWorkosCallback = async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    const rawState = typeof req.query.state === 'string' ? req.query.state : '';
    const stateData = rawState ? verifyOAuthState(rawState) : null;
    const fallbackOrigin = resolveRequestOrigin(req);
    const targetOrigin = stateData?.origin || fallbackOrigin;
    const flow = stateData?.flow ?? 'redirect';

    const respondWithError = (message: string) => {
      if (flow === 'redirect') {
        const dest = new URL('/', targetOrigin);
        dest.searchParams.set('auth_error', message);
        res.redirect(302, dest.toString());
        return;
      }
      res
        .status(400)
        .type('html')
        .send(
          renderOAuthPopupResultHtml({
            ok: false,
            targetOrigin,
            error: message,
          })
        );
    };

    const oauthError =
      typeof req.query.error_description === 'string'
        ? req.query.error_description
        : typeof req.query.error === 'string'
        ? req.query.error
        : '';

    if (oauthError) {
      respondWithError(oauthError);
      return;
    }

    if (!stateData) {
      respondWithError(
        'Sign-in verification state expired or was invalid. Please try again.'
      );
      return;
    }

    const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
    if (!code) {
      respondWithError('Missing authorization code from WorkOS.');
      return;
    }

    try {
      const meta = getClientRequestMeta(req);
      const profile = await authenticateWorkosCallbackCode({
        code,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      const userRecord = await upsertOAuthUser({
        id: crypto.randomUUID(),
        email: profile.email,
        name: profile.name,
        provider: stateData.provider,
        now: Date.now(),
      });

      const session = await issueSessionAndNotifyLogin({
        req,
        res,
        user: userRecord,
        provider: stateData.provider,
        rememberMe: stateData.rememberMe,
        workosSessionId: profile.workosSessionId,
        sendLoginEmail: true,
        sameSiteMode: flow === 'redirect' ? 'lax' : 'auto',
      });

      if (flow === 'redirect') {
        res.redirect(302, targetOrigin || '/');
        return;
      }

      res
        .status(200)
        .type('html')
        .send(
          renderOAuthPopupResultHtml({
            ok: true,
            targetOrigin,
            token: session.token,
            user: session.user,
          })
        );
    } catch (err) {
      console.error('[auth/workos/callback]', err);
      respondWithError(
        'Unable to complete WorkOS sign-in. Please verify your WorkOS Redirect URI and credentials.'
      );
    }
  };

  app.get('/api/auth/workos/callback', handleWorkosCallback);
  app.get('/api/auth/workos/callback/', handleWorkosCallback);

  // Restore authenticated user session cleanly
  app.get('/api/auth/me', requireAuth, async (req: AuthenticatedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    const authUser = req.authUser!;
    const entitlements = await getUserEntitlements(authUser.sub).catch(() => null);
    res.json({
      token: req.rawToken,
      user: {
        id: authUser.sub,
        name: authUser.name,
        email: authUser.email,
        provider: authUser.provider,
        isPro: entitlements?.isPro ?? false,
      },
      entitlements,
    });
  });

  // Real Logout: revoke session in DB + revoke WorkOS session if present + clear all cookie variants
  app.post('/api/auth/logout', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    try {
      const { token, viaBearer } = extractAuthToken(req);
      if (token && (viaBearer || isSameOriginMutationAllowed(req))) {
        const payload = verifySessionToken(token);
        if (payload?.sid) {
          const revoked = await revokeUserSession(payload.sid);
          if (revoked?.workosSessionId) {
            await revokeWorkosSession(revoked.workosSessionId);
          }
        }
      }
    } catch (err) {
      console.error('[auth/logout]', err);
    } finally {
      clearSessionCookie(res);
    }
    res.json({ ok: true });
  });

  // Hydrate all synced user library, reading progress, and preferences from Turso DB
  app.get('/api/user/data', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const bundle = await getUserBundle(req.authUser!.sub);
      res.json(bundle);
    } catch (err) {
      console.error('[user/data]', err);
      res.status(500).json({ error: 'Failed to load library data.' });
    }
  });

  // Save a book into My Library
  app.put(
    '/api/user/library/:bookId',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const bookId = sanitizeBookId(req.params.bookId || '');
        if (!bookId) {
          res.status(400).json({ error: 'Invalid book identifier.' });
          return;
        }
        const bookSnapshot =
          req.body && typeof req.body === 'object'
            ? (req.body as Record<string, unknown>)
            : { id: bookId };

        await upsertSavedBook(req.authUser!.sub, bookId, {
          ...bookSnapshot,
          id: bookId,
        });
        res.json({ ok: true });
      } catch (err) {
        console.error('[user/library PUT]', err);
        res.status(500).json({ error: 'Failed to save book.' });
      }
    }
  );

  // Remove a book from My Library
  app.delete(
    '/api/user/library/:bookId',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const bookId = sanitizeBookId(req.params.bookId || '');
        if (!bookId) {
          res.status(400).json({ error: 'Invalid book identifier.' });
          return;
        }
        await removeSavedBook(req.authUser!.sub, bookId);
        res.json({ ok: true });
      } catch (err) {
        console.error('[user/library DELETE]', err);
        res.status(500).json({ error: 'Failed to remove book.' });
      }
    }
  );

  // Sync reader progress to Turso DB
  app.put(
    '/api/user/progress/:bookId',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const bookId = sanitizeBookId(req.params.bookId || '');
        if (!bookId) {
          res.status(400).json({ error: 'Invalid book identifier.' });
          return;
        }
        const body = (req.body ?? {}) as Record<string, unknown>;
        const pageIndex = Number(body.pageIndex);
        const totalPages = Number(body.totalPages);
        if (!Number.isFinite(pageIndex) || !Number.isFinite(totalPages) || totalPages < 1) {
          res.status(400).json({ error: 'Invalid progress metrics.' });
          return;
        }

        await upsertReadingProgress(req.authUser!.sub, bookId, {
          pageIndex,
          totalPages,
          editionId:
            typeof body.editionId === 'string'
              ? body.editionId.slice(0, 120)
              : 'default',
          chapterTitle:
            typeof body.chapterTitle === 'string'
              ? body.chapterTitle.slice(0, 180)
              : undefined,
          title:
            typeof body.title === 'string' ? body.title.slice(0, 220) : undefined,
          author:
            typeof body.author === 'string' ? body.author.slice(0, 160) : undefined,
          coverUrl:
            typeof body.coverUrl === 'string' &&
            (body.coverUrl.startsWith('https://') || body.coverUrl.startsWith('/'))
              ? body.coverUrl.slice(0, 500)
              : undefined,
          accentHex:
            typeof body.accentHex === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(body.accentHex)
              ? body.accentHex
              : undefined,
          updatedAt:
            typeof body.updatedAt === 'number' && Number.isFinite(body.updatedAt)
              ? body.updatedAt
              : Date.now(),
        });
        res.json({ ok: true });
      } catch (err) {
        console.error('[user/progress PUT]', err);
        res.status(500).json({ error: 'Failed to sync reading progress.' });
      }
    }
  );

  app.delete(
    '/api/user/progress/:bookId',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const bookId = sanitizeBookId(req.params.bookId || '');
        if (!bookId) {
          res.status(400).json({ error: 'Invalid book identifier.' });
          return;
        }
        await deleteReadingProgressBook(req.authUser!.sub, bookId);
        res.json({ ok: true });
      } catch (err) {
        console.error('[user/progress DELETE]', err);
        res.status(500).json({ error: 'Failed to remove reading record.' });
      }
    }
  );

  app.delete(
    '/api/user/progress',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        await clearReadingProgressForUser(req.authUser!.sub);
        res.json({ ok: true });
      } catch (err) {
        console.error('[user/progress CLEAR]', err);
        res.status(500).json({ error: 'Failed to clear reading history.' });
      }
    }
  );

  app.put(
    '/api/user/preferences',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const dashThemeRaw = typeof body.dashTheme === 'string' ? body.dashTheme : 'light';
        const validThemes: DbUserPreferences['dashTheme'][] = [
          'light',
          'cream',
          'sage',
          'dark',
          'midnight',
          'forest',
        ];
        const prefs: DbUserPreferences = {
          dashTheme: validThemes.includes(dashThemeRaw as DbUserPreferences['dashTheme'])
            ? (dashThemeRaw as DbUserPreferences['dashTheme'])
            : 'light',
          readerFont:
            body.readerFont === 'merriweather' ||
            body.readerFont === 'lora' ||
            body.readerFont === 'georgia'
              ? body.readerFont
              : 'literata',
          fontScale:
            body.fontScale === 'Standard' || body.fontScale === 'Large'
              ? body.fontScale
              : 'Editorial',
          audioSpeed:
            body.audioSpeed === '1.25x' || body.audioSpeed === '1.5x'
              ? body.audioSpeed
              : '1.0x',
          dailyPageGoal: Math.min(
            120,
            Math.max(5, Math.round(Number(body.dailyPageGoal) || 25))
          ),
          readingRemindersEnabled:
            typeof body.readingRemindersEnabled === 'boolean'
              ? body.readingRemindersEnabled
              : undefined,
        };
        await upsertUserPreferences(req.authUser!.sub, prefs);
        res.json({ ok: true, preferences: prefs });
      } catch (err) {
        console.error('[user/preferences PUT]', err);
        res.status(500).json({ error: 'Failed to save preferences.' });
      }
    }
  );

  // Per-user cooldown for manual unfinished-book reminder email tests (60 seconds)
  const manualReminderCooldowns = new Map<string, number>();

  app.post(
    '/api/user/reminders/send-now',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const userId = req.authUser!.sub;
        const now = Date.now();
        const lastAttempt = manualReminderCooldowns.get(userId) ?? 0;
        const remainingMs = 60_000 - (now - lastAttempt);
        if (remainingMs > 0) {
          const secs = Math.ceil(remainingMs / 1000);
          res.status(429).json({
            error: `Please wait ${secs}s before sending another reminder email.`,
          });
          return;
        }

        if (req.authUser!.email === BUILTIN_PRO_ACCOUNT_EMAIL) {
          res.status(400).json({
            error: 'Built-in Pro test account (brobits@openpages) does not receive external emails.',
          });
          return;
        }

        if (!isSmtpConfigured()) {
          res.status(503).json({
            error:
              'Email delivery is not configured yet on the server. Add SMTP_USER and SMTP_APP_PASSWORD in Secrets.',
          });
          return;
        }

        const unfinishedBooks = await getUnfinishedBooksForUser(userId, 4);
        if (unfinishedBooks.length === 0) {
          res.status(400).json({
            error:
              'You do not have any unfinished books in your Reading History yet. Open a book and read a page first.',
          });
          return;
        }

        const historyUrl = buildReadingHistoryUrl(resolveRequestOrigin(req));
        await sendUnfinishedBooksReminderEmail({
          to: req.authUser!.email,
          name: req.authUser!.name,
          books: unfinishedBooks,
          readingHistoryUrl: historyUrl,
          intervalDays: 2,
        });
        await markReadingReminderSent(
          userId,
          unfinishedBooks.map((b) => b.bookId),
          now
        );
        if (manualReminderCooldowns.size > 500) {
          manualReminderCooldowns.clear();
        }
        manualReminderCooldowns.set(userId, now);

        res.json({
          ok: true,
          sentTo: req.authUser!.email,
          bookCount: unfinishedBooks.length,
        });
      } catch (err) {
        console.error('[user/reminders/send-now]', err);
        res.status(500).json({
          error: 'Could not send reminder email right now. Please try again shortly.',
        });
      }
    }
  );

  // Optional external cron trigger protected by constant-time secret verification
  app.post('/api/cron/reading-reminders', async (req, res) => {
    const configuredSecret = readServerEnv('REMINDER_CRON_SECRET');
    if (!configuredSecret) {
      res.status(503).json({
        error: 'External reminder cron secret is not configured on the server.',
      });
      return;
    }

    const authHeader = req.headers.authorization || '';
    const bearerSecret = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';
    const headerSecret =
      typeof req.headers['x-cron-secret'] === 'string'
        ? req.headers['x-cron-secret'].trim()
        : '';
    const provided = bearerSecret || headerSecret;

    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(configuredSecret, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(401).json({ error: 'Unauthorized cron trigger.' });
      return;
    }

    const origin = resolveRequestOrigin(req);
    const [result, limitLiftEmails] = await Promise.all([
      processDueReadingReminders(origin),
      processDueDownloadLimitLiftEmails(origin),
    ]);
    res.json({ ok: true, ...result, limitLiftEmails });
  });

  // Record a reader search query to power personalized recommendations and slider
  app.post(
    '/api/user/searches',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const rawQuery =
          typeof body.query === 'string'
            ? body.query.trim().replace(/\s+/g, ' ').slice(0, 120)
            : '';
        const normalized = rawQuery.toLowerCase();
        if (normalized.length < 2) {
          res.status(400).json({ error: 'Search query must be at least 2 characters.' });
          return;
        }
        const subjects = Array.isArray(body.subjects)
          ? body.subjects
              .filter((s): s is string => typeof s === 'string')
              .map((s) => s.trim().slice(0, 60))
              .filter(Boolean)
              .slice(0, 8)
          : [];
        const authors = Array.isArray(body.authors)
          ? body.authors
              .filter((a): a is string => typeof a === 'string')
              .map((a) => a.trim().slice(0, 80))
              .filter(Boolean)
              .slice(0, 4)
          : [];
        const lastSearchedAt = Number.isFinite(Number(body.lastSearchedAt))
          ? Number(body.lastSearchedAt)
          : Date.now();

        await upsertUserSearch(req.authUser!.sub, {
          query: rawQuery,
          normalized,
          subjects,
          authors,
          lastSearchedAt,
        });
        res.json({ ok: true });
      } catch (err) {
        console.error('[user/searches POST]', err);
        res.status(500).json({ error: 'Failed to record search query.' });
      }
    }
  );

  app.delete(
    '/api/user/searches/:normalized',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const normalized = String(req.params.normalized || '')
          .trim()
          .toLowerCase()
          .slice(0, 120);
        if (!normalized) {
          res.status(400).json({ error: 'Invalid search key.' });
          return;
        }
        await deleteUserSearch(req.authUser!.sub, normalized);
        res.json({ ok: true });
      } catch (err) {
        console.error('[user/searches DELETE]', err);
        res.status(500).json({ error: 'Failed to remove search query.' });
      }
    }
  );

  app.delete(
    '/api/user/searches',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        await clearUserSearchHistory(req.authUser!.sub);
        res.json({ ok: true });
      } catch (err) {
        console.error('[user/searches CLEAR]', err);
        res.status(500).json({ error: 'Failed to clear search history.' });
      }
    }
  );

  // Support / Contact form (persists message & sends email to support team)
  app.post('/api/support', async (req, res) => {
    try {
      const { token } = extractAuthToken(req);
      const authUser = token ? verifySessionToken(token) : null;
      const body = (req.body ?? {}) as Record<string, unknown>;

      const fromName = (
        typeof body.name === 'string' && body.name.trim()
          ? body.name.trim()
          : authUser?.name || 'OpenPages Reader'
      ).slice(0, 100);
      const fromEmail = (
        typeof body.email === 'string' && body.email.trim()
          ? body.email.trim().toLowerCase()
          : authUser?.email || ''
      ).slice(0, 160);
      const subject =
        typeof body.subject === 'string' ? body.subject.trim().slice(0, 140) : '';
      const message =
        typeof body.message === 'string' ? body.message.trim().slice(0, 3000) : '';

      if (!isAllowedAccountEmail(fromEmail)) {
        res.status(400).json({ error: 'Please provide a valid email address.' });
        return;
      }
      if (subject.length < 2 || message.length < 5) {
        res.status(400).json({
          error: 'Please enter both a subject and your question.',
        });
        return;
      }

      await saveSupportMessage({
        id: crypto.randomUUID(),
        userId: authUser?.sub ?? null,
        fromEmail,
        fromName,
        subject,
        message,
      });

      if (isSmtpConfigured()) {
        await sendSupportQuestionEmail({
          fromName,
          fromEmail,
          subject,
          message,
        });
      }

      res.json({ ok: true, supportEmail: getSupportEmailAddress() });
    } catch (err) {
      console.error('[support POST]', err);
      res.status(500).json({
        error: 'Could not send your message right now. You can email us directly.',
      });
    }
  });

  // -------------------------------------------------------------------------
  // Reader Profile, Privacy, Downloads Sync, Global Search & Top 100 Ranking
  // -------------------------------------------------------------------------

  const SAFE_AVATAR_DATA_URI_RE =
    /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
  const VALID_USERNAME_RE = /^[a-z0-9._]{3,28}$/;

  app.get('/api/user/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.sub;
      const profile = await getReaderProfileView(userId, userId);
      if (!profile || 'privateProfile' in profile) {
        res.status(404).json({ error: 'Profile not found.' });
        return;
      }
      res.json({ profile });
    } catch (err) {
      console.error('[user/profile GET]', err);
      res.status(500).json({ error: 'Could not load your profile.' });
    }
  });

  app.put('/api/user/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.sub;
      const body = (req.body || {}) as Record<string, unknown>;

      const updates: {
        name?: string;
        username?: string;
        bio?: string;
        avatarUrl?: string;
        isPublic?: boolean;
      } = {};

      if (typeof body.name === 'string') {
        const trimmedName = body.name.trim();
        if (trimmedName.length < 2 || trimmedName.length > 60) {
          res.status(400).json({ error: 'Display name must be between 2 and 60 characters.' });
          return;
        }
        updates.name = trimmedName;
      }

      if (typeof body.username === 'string') {
        const cleanedUsername = body.username.trim().toLowerCase().replace(/^@+/, '');
        if (!VALID_USERNAME_RE.test(cleanedUsername)) {
          res.status(400).json({
            error:
              'Username must be 3–28 characters using only lowercase letters, numbers, dots, or underscores.',
          });
          return;
        }
        updates.username = cleanedUsername;
      }

      if (typeof body.bio === 'string') {
        const trimmedBio = body.bio.trim();
        if (trimmedBio.length > 280) {
          res.status(400).json({ error: 'Bio must be 280 characters or fewer.' });
          return;
        }
        updates.bio = trimmedBio;
      }

      if (typeof body.avatarUrl === 'string') {
        const trimmedAvatar = body.avatarUrl.trim();
        if (trimmedAvatar.length > 0) {
          if (
            trimmedAvatar.length > 220_000 ||
            !SAFE_AVATAR_DATA_URI_RE.test(trimmedAvatar)
          ) {
            res.status(400).json({
              error: 'Profile photo must be a valid JPEG, PNG, or WebP image under 160 KB.',
            });
            return;
          }
        }
        updates.avatarUrl = trimmedAvatar;
      }

      if (typeof body.isPublic === 'boolean') {
        updates.isPublic = body.isPublic;
      }

      const result = await updateUserProfileRecord(userId, updates);
      if (!result.ok) {
        res.status(409).json({ error: result.error });
        return;
      }

      const profile = await getReaderProfileView(userId, userId);
      if (!profile || 'privateProfile' in profile) {
        res.status(404).json({ error: 'Profile not found.' });
        return;
      }

      res.json({ ok: true, profile });
    } catch (err) {
      console.error('[user/profile PUT]', err);
      res.status(500).json({ error: 'Could not update your profile.' });
    }
  });

  app.post('/api/user/downloads-record', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.sub;
      const body = (req.body || {}) as Record<string, unknown>;
      const increment = body.increment === true;
      const bookId =
        typeof body.bookId === 'string' ? sanitizeBookId(body.bookId) || 'book' : 'book';
      const minCount =
        typeof body.minCount === 'number' && Number.isFinite(body.minCount)
          ? Math.max(0, Math.min(5000, Math.round(body.minCount)))
          : undefined;

      if (increment) {
        const result = await recordDownloadEventWithQuota(userId, bookId);
        if (!result.allowed) {
          const resetAt = result.entitlements.weeklyDownloadResetAt;
          const resetHint = resetAt
            ? ` Your limit will be lifted off at ${new Date(resetAt).toLocaleString('en-US', {
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
              })}.`
            : '';
          res.status(403).json({
            ok: false,
            code: 'PRO_REQUIRED',
            error: `Free Plan allows up to 4 book downloads per week.${resetHint} Upgrade to OpenPages Pro for unlimited downloads.`,
            downloadsCount: result.downloadsCount,
            entitlements: result.entitlements,
          });
          return;
        }
        res.json({
          ok: true,
          downloadsCount: result.downloadsCount,
          entitlements: result.entitlements,
        });
        return;
      }

      const [downloadsCount, entitlements] = await Promise.all([
        recordUserDownloadCount(userId, { increment: false, minCount }),
        getUserEntitlements(userId),
      ]);
      res.json({ ok: true, downloadsCount, entitlements });
    } catch (err) {
      console.error('[user/downloads-record POST]', err);
      res.status(500).json({ error: 'Could not sync download count.' });
    }
  });

  // -------------------------------------------------------------------------
  // OpenPages Pro Subscription & Chapa Billing Endpoints
  // -------------------------------------------------------------------------

  app.get('/api/user/entitlements', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const entitlements = await getUserEntitlements(req.authUser!.sub);
      const chapa = getChapaConfigStatus();
      res.json({
        entitlements,
        chapa: {
          configured: chapa.configured,
          mode: chapa.mode,
        },
        pricing: {
          usd: PRO_MONTHLY_PRICE_USD,
          etb: PRO_MONTHLY_PRICE_ETB,
          durationDays: PRO_MONTHLY_DURATION_DAYS,
          monthly: {
            usd: PRO_MONTHLY_PRICE_USD,
            etb: PRO_MONTHLY_PRICE_ETB,
            durationDays: PRO_MONTHLY_DURATION_DAYS,
          },
          yearly: {
            usd: PRO_YEARLY_PRICE_USD,
            etb: PRO_YEARLY_PRICE_ETB,
            regularUsd: PRO_MONTHLY_PRICE_USD * 12,
            regularEtb: PRO_MONTHLY_PRICE_ETB * 12,
            discountPct: PRO_YEARLY_DISCOUNT_PCT,
            durationDays: PRO_YEARLY_DURATION_DAYS,
          },
        },
      });
    } catch (err) {
      console.error('[user/entitlements GET]', err);
      res.status(500).json({ error: 'Could not load subscription status.' });
    }
  });

  app.post(
    '/api/billing/chapa/initialize',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        res.setHeader('Cache-Control', 'no-store');
        const authUser = req.authUser!;
        const body = (req.body || {}) as Record<string, unknown>;
        const rawCurrency =
          typeof body.currency === 'string' ? body.currency.trim().toUpperCase() : 'ETB';
        const currency: SupportedChapaCurrency = rawCurrency === 'USD' ? 'USD' : 'ETB';
        const rawCycle =
          typeof body.billingCycle === 'string' ? body.billingCycle.trim().toLowerCase() : 'monthly';
        const billingCycle: ProBillingCycle = rawCycle === 'yearly' ? 'yearly' : 'monthly';

        const origin = resolveRequestOrigin(req);
        const init = await initializeChapaCheckout({
          email: authUser.email,
          fullName: authUser.name,
          origin,
          currency,
          billingCycle,
        });

        await createPendingChapaTransaction({
          merchantReference: init.merchantReference,
          chapaReference: init.chapaReference,
          userId: authUser.sub,
          amount: init.amount,
          currency: init.currency,
          billingCycle: init.billingCycle,
          durationDays: init.durationDays,
          checkoutUrl: init.checkoutUrl,
        });

        res.json({
          ok: true,
          merchantReference: init.merchantReference,
          checkoutUrl: init.checkoutUrl,
          amount: init.amount,
          currency: init.currency,
          billingCycle: init.billingCycle,
          durationDays: init.durationDays,
          mode: init.mode,
        });
      } catch (err) {
        console.error('[billing/chapa/initialize POST]', err);
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Could not initialize Chapa checkout right now.';
        res.status(502).json({ error: message });
      }
    }
  );

  app.get(
    '/api/billing/chapa/verify/:ref',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        res.setHeader('Cache-Control', 'no-store');
        const authUser = req.authUser!;
        const rawRef = String(req.params.ref || '').trim();
        if (!/^[A-Za-z0-9._-]{4,64}$/.test(rawRef)) {
          res.status(400).json({ error: 'Invalid payment reference.' });
          return;
        }

        const tx = await findChapaTransaction(rawRef);
        if (!tx || tx.userId !== authUser.sub) {
          res.status(404).json({ error: 'Payment transaction not found for this account.' });
          return;
        }

        // Idempotent shortcut if already verified & activated
        if (tx.status === 'success') {
          const entitlements = await getUserEntitlements(authUser.sub);
          res.json({
            ok: true,
            verified: true,
            status: 'success',
            message: 'OpenPages Pro is active on your account.',
            entitlements,
          });
          return;
        }

        const verifyRef = tx.chapaReference || tx.merchantReference;
        const verified = await verifyChapaTransaction(verifyRef);

        if (!verified.verified) {
          if (verified.status === 'failed') {
            await markChapaTransactionStatus({
              merchantReference: tx.merchantReference,
              status: 'failed',
            });
          }
          const entitlements = await getUserEntitlements(authUser.sub);
          res.json({
            ok: false,
            verified: false,
            status: verified.status,
            message: verified.message || 'Payment has not completed yet.',
            entitlements,
          });
          return;
        }

        // Server-side integrity check: amount & currency must match our stored checkout record
        if (
          verified.amount !== undefined &&
          Math.abs(verified.amount - tx.amount) > 0.05
        ) {
          res.status(409).json({
            ok: false,
            verified: false,
            error: 'Verified payment amount does not match the OpenPages Pro plan.',
          });
          return;
        }
        if (verified.currency && verified.currency !== tx.currency) {
          res.status(409).json({
            ok: false,
            verified: false,
            error: 'Verified payment currency does not match the checkout session.',
          });
          return;
        }

        await markChapaTransactionStatus({
          merchantReference: tx.merchantReference,
          status: 'success',
          chapaReference: verified.chapaReference || tx.chapaReference,
        });

        const entitlements = await activateUserProSubscription({
          userId: tx.userId,
          merchantReference: tx.merchantReference,
          chapaReference: verified.chapaReference || tx.chapaReference,
          amountPaid: tx.amount,
          currency: tx.currency,
          billingCycle: tx.billingCycle,
          durationDays: tx.durationDays || getPlanDurationDays(tx.billingCycle),
        });

        res.json({
          ok: true,
          verified: true,
          status: 'success',
          message: 'Payment verified. Welcome to OpenPages Pro.',
          entitlements,
        });
      } catch (err) {
        console.error('[billing/chapa/verify GET]', err);
        res.status(500).json({ error: 'Could not verify Chapa payment right now.' });
      }
    }
  );

  const handleChapaCallback = async (req: Request, res: Response) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
        string,
        unknown
      >;
      const sigHeader =
        (typeof req.headers['x-chapa-signature'] === 'string' &&
          req.headers['x-chapa-signature']) ||
        (typeof req.headers['chapa-signature'] === 'string' &&
          req.headers['chapa-signature']) ||
        undefined;

      if (sigHeader && req.method === 'POST') {
        const rawBody = JSON.stringify(body);
        if (!verifyChapaWebhookSignature(rawBody, sigHeader)) {
          res.status(401).json({ ok: false, error: 'Invalid webhook signature.' });
          return;
        }
      }

      const rawRef =
        (typeof body.merchant_reference === 'string' && body.merchant_reference) ||
        (typeof body.tx_ref === 'string' && body.tx_ref) ||
        (typeof body.trx_ref === 'string' && body.trx_ref) ||
        (typeof body.chapa_reference === 'string' && body.chapa_reference) ||
        (typeof req.query.trx_ref === 'string' && req.query.trx_ref) ||
        (typeof req.query.tx_ref === 'string' && req.query.tx_ref) ||
        (typeof req.query.merchant_reference === 'string' && req.query.merchant_reference) ||
        '';

      const cleanRef = rawRef.trim();
      if (!/^[A-Za-z0-9._-]{4,64}$/.test(cleanRef)) {
        res.status(200).json({ ok: true, ignored: true });
        return;
      }

      const tx = await findChapaTransaction(cleanRef);
      if (!tx) {
        res.status(200).json({ ok: true, ignored: true });
        return;
      }

      if (tx.status === 'success') {
        res.status(200).json({ ok: true, alreadyProcessed: true });
        return;
      }

      // Always re-verify directly against Chapa API before granting Pro
      const verified = await verifyChapaTransaction(tx.chapaReference || tx.merchantReference);
      if (
        verified.verified &&
        (verified.amount === undefined || Math.abs(verified.amount - tx.amount) <= 0.05) &&
        (!verified.currency || verified.currency === tx.currency)
      ) {
        await markChapaTransactionStatus({
          merchantReference: tx.merchantReference,
          status: 'success',
          chapaReference: verified.chapaReference || tx.chapaReference,
        });
        await activateUserProSubscription({
          userId: tx.userId,
          merchantReference: tx.merchantReference,
          chapaReference: verified.chapaReference || tx.chapaReference,
          amountPaid: tx.amount,
          currency: tx.currency,
          billingCycle: tx.billingCycle,
          durationDays: tx.durationDays || getPlanDurationDays(tx.billingCycle),
        });
      }

      res.status(200).json({ ok: true });
    } catch (err) {
      console.error('[billing/chapa/callback]', err);
      res.status(200).json({ ok: false });
    }
  };

  app.post('/api/billing/chapa/callback', handleChapaCallback);
  app.get('/api/billing/chapa/callback', handleChapaCallback);

  app.get('/api/global/readers', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
      const readers = await searchPublicReaders(rawQuery, 30, req.authUser!.sub);
      res.json({ readers });
    } catch (err) {
      console.error('[global/readers GET]', err);
      res.status(500).json({ error: 'Could not search readers right now.' });
    }
  });

  app.get('/api/global/leaderboard', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.sub;
      const [leaderboard, myProfile] = await Promise.all([
        getGlobalTopReaders(100, userId),
        ensureUserProfile({
          id: userId,
          name: req.authUser!.name,
          email: req.authUser!.email,
        }),
      ]);
      const myEntry = leaderboard.find((row) => row.userId === userId) ?? null;
      res.json({
        leaderboard,
        myRank: myEntry?.rank ?? null,
        myFinishedBooks: myEntry?.finishedBooks ?? 0,
        myIsPublic: myProfile.isPublic,
        myUsername: myProfile.username,
      });
    } catch (err) {
      console.error('[global/leaderboard GET]', err);
      res.status(500).json({ error: 'Could not load Global Top 100 readers.' });
    }
  });

  app.get('/api/global/readers/:username', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const viewerUserId = req.authUser!.sub;
      const rawUsername = String(req.params.username || '').trim().slice(0, 80);
      if (!rawUsername) {
        res.status(400).json({ error: 'Username is required.' });
        return;
      }

      let targetUserId = await findUserIdByUsername(rawUsername);
      if (!targetUserId) {
        const directUser = await findUserById(rawUsername);
        targetUserId = directUser?.id ?? null;
      }
      if (!targetUserId) {
        res.status(404).json({ error: 'Reader profile not found.' });
        return;
      }

      const profile = await getReaderProfileView(targetUserId, viewerUserId);
      if (!profile) {
        res.status(404).json({ error: 'Reader profile not found.' });
        return;
      }
      if ('privateProfile' in profile) {
        res.status(403).json({
          error: 'This reader has set their profile to private.',
          privateProfile: true,
        });
        return;
      }

      res.json({ profile });
    } catch (err) {
      console.error('[global/readers/:username GET]', err);
      res.status(500).json({ error: 'Could not load reader profile.' });
    }
  });

  app.post(
    '/api/global/readers/:username/like',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const likerUserId = req.authUser!.sub;
        const rawUsername = String(req.params.username || '').trim().slice(0, 80);
        if (!rawUsername) {
          res.status(400).json({ error: 'Username is required.' });
          return;
        }

        let targetUserId = await findUserIdByUsername(rawUsername);
        if (!targetUserId) {
          const directUser = await findUserById(rawUsername);
          targetUserId = directUser?.id ?? null;
        }
        if (!targetUserId) {
          res.status(404).json({ error: 'Reader profile not found.' });
          return;
        }

        const result = await toggleReaderProfileLike(targetUserId, likerUserId);
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }

        res.json({
          ok: true,
          liked: result.liked,
          likesCount: result.likesCount,
        });
      } catch (err) {
        console.error('[global/readers/:username/like POST]', err);
        res.status(500).json({ error: 'Could not update like right now.' });
      }
    }
  );

  // Safe Archive.org EPUB streaming proxy with Range support (strictly scoped to archive.org)
  app.get('/api/archive-epub', async (req, res) => {
    const rawId = typeof req.query.identifier === 'string' ? req.query.identifier.trim() : '';
    const rawFile = typeof req.query.file === 'string' ? req.query.file.trim() : '';

    if (!/^[a-zA-Z0-9._-]{2,120}$/.test(rawId)) {
      res.status(400).json({ error: 'Invalid archive identifier.' });
      return;
    }
    if (
      !rawFile ||
      rawFile.length > 260 ||
      rawFile.includes('..') ||
      rawFile.startsWith('/') ||
      !rawFile.toLowerCase().endsWith('.epub')
    ) {
      res.status(400).json({ error: 'Invalid EPUB filename.' });
      return;
    }

    const encodedFile = rawFile
      .split('/')
      .filter(Boolean)
      .map((seg) => encodeURIComponent(seg))
      .join('/');
    const targetUrl = `https://archive.org/download/${encodeURIComponent(rawId)}/${encodedFile}`;

    const controller = new AbortController();
    let inactivityTimer: ReturnType<typeof setTimeout> | null = null;
    const resetInactivityTimer = () => {
      if (inactivityTimer) clearTimeout(inactivityTimer);
      inactivityTimer = setTimeout(() => controller.abort(), 20000);
    };
    resetInactivityTimer();

    req.on('close', () => {
      if (inactivityTimer) clearTimeout(inactivityTimer);
      controller.abort();
    });

    try {
      const upstreamHeaders: Record<string, string> = {
        'User-Agent': 'OpenPagesReader/1.0',
      };
      const rangeHeader = req.headers.range;
      if (typeof rangeHeader === 'string' && /^bytes=\d+-\d*$/.test(rangeHeader.trim())) {
        upstreamHeaders.Range = rangeHeader.trim();
      }

      const upstream = await fetch(targetUrl, {
        signal: controller.signal,
        redirect: 'follow',
        headers: upstreamHeaders,
      });

      if (!upstream.ok && upstream.status !== 206) {
        res.status(upstream.status).json({ error: `Upstream returned ${upstream.status}` });
        return;
      }

      const contentType = upstream.headers.get('content-type') || '';
      if (contentType.toLowerCase().includes('text/html')) {
        res.status(502).json({ error: 'Upstream returned HTML instead of EPUB binary.' });
        return;
      }

      const contentLength = upstream.headers.get('content-length');
      if (contentLength && Number(contentLength) > 65 * 1024 * 1024) {
        res.status(413).json({ error: 'EPUB file exceeds size limit.' });
        return;
      }

      res.status(upstream.status === 206 ? 206 : 200);
      res.setHeader('Content-Type', 'application/epub+zip');
      res.setHeader('Accept-Ranges', 'bytes');
      if (contentLength) {
        res.setHeader('Content-Length', contentLength);
      }
      const contentRange = upstream.headers.get('content-range');
      if (contentRange) {
        res.setHeader('Content-Range', contentRange);
      }
      res.setHeader('Cache-Control', 'public, max-age=86400');

      if (!upstream.body) {
        const arrayBuf = await upstream.arrayBuffer();
        res.send(Buffer.from(arrayBuf));
        return;
      }

      const reader = upstream.body.getReader();
      let streamedBytes = 0;
      while (true) {
        resetInactivityTimer();
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          streamedBytes += value.byteLength;
          if (streamedBytes > 65 * 1024 * 1024) {
            controller.abort();
            break;
          }
          res.write(Buffer.from(value));
        }
      }
      res.end();
    } catch (err) {
      if (!controller.signal.aborted) {
        console.error('[archive-epub GET]', err);
      }
      if (!res.headersSent) {
        res.status(502).json({ error: 'Failed to fetch EPUB from Internet Archive.' });
      } else {
        res.end();
      }
    } finally {
      if (inactivityTimer) clearTimeout(inactivityTimer);
    }
  });

  // Landing page Reader Reviews (GET for marquee, POST for review submission)
  const reviewIpCooldown = new Map<string, number>();

  app.get('/api/reviews', async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const reviews = await listSiteReviews(30);
      res.json({ reviews });
    } catch (err) {
      console.error('[reviews GET]', err);
      res.status(500).json({ error: 'Could not load reader reviews.' });
    }
  });

  app.post('/api/reviews', async (req, res) => {
    try {
      const meta = getClientRequestMeta(req);
      const clientKey = meta.ipAddress || 'anon';
      const now = Date.now();
      const lastPostAt = reviewIpCooldown.get(clientKey) ?? 0;
      if (now - lastPostAt < 4000) {
        res.status(429).json({ error: 'Please wait a moment before submitting another review.' });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawName = typeof body.name === 'string' ? body.name.trim().replace(/\s+/g, ' ') : '';
      const rawComment = typeof body.comment === 'string' ? body.comment.trim().replace(/\s+/g, ' ') : '';
      const numericRating = Number(body.rating);

      if (rawName.length < 2 || rawName.length > 60) {
        res.status(400).json({ error: 'Please enter your name (2–60 characters).' });
        return;
      }
      if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
        res.status(400).json({ error: 'Please select a rating from 1 to 5.' });
        return;
      }
      if (rawComment.length < 3 || rawComment.length > 280) {
        res.status(400).json({ error: 'Please write a comment (3–280 characters).' });
        return;
      }

      const review = await createSiteReview({
        id: crypto.randomUUID(),
        name: rawName,
        rating: numericRating,
        comment: rawComment,
        createdAt: now,
      });

      if (reviewIpCooldown.size > 500) {
        reviewIpCooldown.clear();
      }
      reviewIpCooldown.set(clientKey, now);

      res.status(201).json({ ok: true, review });
    } catch (err) {
      console.error('[reviews POST]', err);
      res.status(500).json({ error: 'Could not submit your review right now.' });
    }
  });

  // Public platform aggregate stats (total readers, finished books, downloaded books)
  app.get('/api/stats', async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const stats = await getPublicPlatformStats();
      res.json(stats);
    } catch (err) {
      console.error('[stats GET]', err);
      res.status(500).json({ error: 'Could not load platform statistics.' });
    }
  });

  // Book Reader Comments (GET public with optional auth, POST/DELETE requireAuth)
  const bookCommentCooldown = new Map<string, number>();

  async function resolveOptionalViewerUserId(req: Request): Promise<string | null> {
    try {
      const { token } = extractAuthToken(req);
      if (!token) return null;
      const payload = verifySessionToken(token);
      if (!payload) return null;
      const activeSession = await findActiveSession(payload.sid);
      if (!activeSession) return null;
      return payload.sub;
    } catch {
      return null;
    }
  }

  app.get('/api/books/:bookId/comments', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const rawBookId = String(req.params.bookId || '').trim();
      if (!rawBookId || rawBookId.length > 160) {
        res.status(400).json({ error: 'Invalid book identifier.' });
        return;
      }
      const viewerUserId = await resolveOptionalViewerUserId(req);
      const data = await listBookComments(rawBookId, viewerUserId, 60);
      res.json(data);
    } catch (err) {
      console.error('[book comments GET]', err);
      res.status(500).json({ error: 'Could not load reader comments.' });
    }
  });

  app.post(
    '/api/books/:bookId/comments',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const userId = req.authUser!.sub;
        const rawBookId = String(req.params.bookId || '').trim();
        if (!rawBookId || rawBookId.length > 160) {
          res.status(400).json({ error: 'Invalid book identifier.' });
          return;
        }

        const now = Date.now();
        const lastPostAt = bookCommentCooldown.get(userId) ?? 0;
        if (now - lastPostAt < 2500) {
          res.status(429).json({
            error: 'Please wait a moment before posting another comment.',
          });
          return;
        }

        const bodyObj = (req.body ?? {}) as Record<string, unknown>;
        const rawBody =
          typeof bodyObj.body === 'string'
            ? bodyObj.body.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
            : '';

        if (rawBody.length < 2 || rawBody.length > 800) {
          res.status(400).json({
            error: 'Comment must be between 2 and 800 characters.',
          });
          return;
        }

        let rating: number | null = null;
        if (bodyObj.rating !== undefined && bodyObj.rating !== null && bodyObj.rating !== '') {
          const parsedRating = Number(bodyObj.rating);
          if (!Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
            res.status(400).json({ error: 'Rating must be an integer from 1 to 5.' });
            return;
          }
          rating = parsedRating;
        }

        await ensureUserProfile({
          id: userId,
          name: req.authUser!.name,
          email: req.authUser!.email,
        });

        const comment = await createBookComment({
          id: crypto.randomUUID(),
          bookId: rawBookId,
          userId,
          body: rawBody,
          rating,
          createdAt: now,
        });

        if (bookCommentCooldown.size > 500) {
          bookCommentCooldown.clear();
        }
        bookCommentCooldown.set(userId, now);

        res.status(201).json({ ok: true, comment });
      } catch (err) {
        console.error('[book comments POST]', err);
        res.status(500).json({ error: 'Could not post comment right now.' });
      }
    }
  );

  app.delete(
    '/api/books/:bookId/comments/:commentId',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const rawBookId = String(req.params.bookId || '').trim();
        const rawCommentId = String(req.params.commentId || '').trim();
        if (!rawBookId || rawBookId.length > 160 || !rawCommentId || rawCommentId.length > 120) {
          res.status(400).json({ error: 'Invalid comment identifier.' });
          return;
        }
        const deleted = await deleteBookComment(
          rawBookId,
          rawCommentId,
          req.authUser!.sub
        );
        if (!deleted) {
          res.status(404).json({ error: 'Comment not found.' });
          return;
        }
        res.json({ ok: true });
      } catch (err) {
        console.error('[book comments DELETE]', err);
        res.status(500).json({ error: 'Could not delete comment right now.' });
      }
    }
  );

  // Book Translations (Backed by Turso DB + Gemini for Pro users)
  app.get('/api/books/:bookId/translations', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const rawBookId = String(req.params.bookId || '').trim();
      if (!rawBookId || rawBookId.length > 160) {
        res.status(400).json({ error: 'Invalid book identifier.' });
        return;
      }

      const cachedLanguages = await listCachedBookTranslationLanguages(rawBookId);
      const langParam =
        typeof req.query.lang === 'string' ? req.query.lang.trim().toLowerCase() : '';

      if (langParam && isSupportedTranslationLang(langParam)) {
        const translation = await getBookTranslationFromDb(rawBookId, langParam);
        res.json({ cachedLanguages, translation });
        return;
      }

      res.json({ cachedLanguages });
    } catch (err) {
      console.error('[book translations GET]', err);
      res.status(500).json({ error: 'Could not load cached book translations.' });
    }
  });

  app.post(
    '/api/books/:bookId/translate',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const userId = req.authUser!.sub;
        const rawBookId = String(req.params.bookId || '').trim();
        if (!rawBookId || rawBookId.length > 160) {
          res.status(400).json({ error: 'Invalid book identifier.' });
          return;
        }

        const entitlements = await getUserEntitlements(userId);
        if (!entitlements.canUseMultiLanguage) {
          res.status(403).json({
            error: 'Book translation requires an active OpenPages Pro subscription.',
            upgradeRequired: true,
          });
          return;
        }

        const body = (req.body ?? {}) as Record<string, unknown>;
        const targetLang =
          typeof body.targetLang === 'string'
            ? body.targetLang.trim().toLowerCase()
            : '';

        if (!isSupportedTranslationLang(targetLang)) {
          res.status(400).json({ error: 'Unsupported target language.' });
          return;
        }

        const cached = await getBookTranslationFromDb(rawBookId, targetLang);
        if (cached) {
          res.json({ ok: true, fromCache: true, translation: cached });
          return;
        }

        const title =
          typeof body.title === 'string' ? body.title.trim().slice(0, 400) : '';
        const subtitle =
          typeof body.subtitle === 'string' ? body.subtitle.trim().slice(0, 500) : '';
        const description =
          typeof body.description === 'string'
            ? body.description.trim().slice(0, 8000)
            : '';
        const firstSentence =
          typeof body.firstSentence === 'string'
            ? body.firstSentence.trim().slice(0, 2000)
            : '';
        const rawExcerpts = Array.isArray(body.excerpts) ? body.excerpts : [];
        const excerpts = rawExcerpts
          .filter(
            (ex): ex is { text: string; comment?: string } =>
              Boolean(ex && typeof ex === 'object' && typeof (ex as { text?: unknown }).text === 'string')
          )
          .slice(0, 4)
          .map((ex) => ({
            text: ex.text.trim().slice(0, 2000),
            comment: typeof ex.comment === 'string' ? ex.comment.trim().slice(0, 240) : undefined,
          }))
          .filter((ex) => ex.text.length > 0);

        if (!title) {
          res.status(400).json({ error: 'Book title is required to translate.' });
          return;
        }

        const translated = await translateBookDetailsWithGemini({
          targetLang,
          title,
          subtitle,
          description,
          firstSentence,
          excerpts,
        });

        const saved = await upsertBookTranslationInDb({
          bookId: rawBookId,
          targetLang,
          title: translated.title,
          subtitle: translated.subtitle,
          description: translated.description,
          firstSentence: translated.firstSentence,
          excerpts: translated.excerpts,
          sourceLang: 'eng',
        });

        res.json({ ok: true, fromCache: false, translation: saved });
      } catch (err) {
        console.error('[book translate POST]', err);
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Could not translate this book right now.';
        const status = msg.includes('GEMINI_API_KEY') ? 503 : 500;
        res.status(status).json({ error: msg });
      }
    }
  );

  app.post(
    '/api/books/:bookId/translate-page',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const userId = req.authUser!.sub;
        const rawBookId = String(req.params.bookId || '').trim();
        if (!rawBookId || rawBookId.length > 160) {
          res.status(400).json({ error: 'Invalid book identifier.' });
          return;
        }

        const entitlements = await getUserEntitlements(userId);
        if (!entitlements.canUseMultiLanguage) {
          res.status(403).json({
            error: 'Book translation requires an active OpenPages Pro subscription.',
            upgradeRequired: true,
          });
          return;
        }

        const body = (req.body ?? {}) as Record<string, unknown>;
        const targetLang =
          typeof body.targetLang === 'string'
            ? body.targetLang.trim().toLowerCase()
            : '';
        if (!isSupportedTranslationLang(targetLang)) {
          res.status(400).json({ error: 'Unsupported target language.' });
          return;
        }

        const blocks = Array.isArray(body.blocks)
          ? body.blocks
              .filter((item): item is string => typeof item === 'string')
              .map((s) => s.trim().slice(0, 4000))
              .slice(0, 40)
          : [];
        if (blocks.length === 0) {
          res.json({ ok: true, fromCache: true, blocks: [] });
          return;
        }

        const textHash = crypto
          .createHash('sha256')
          .update(`${targetLang}\n${blocks.join('\n---\n')}`)
          .digest('hex')
          .slice(0, 48);

        const cachedBlocks = await getPassageTranslationFromDb(
          rawBookId,
          targetLang,
          textHash
        );
        if (cachedBlocks && cachedBlocks.length === blocks.length) {
          res.json({ ok: true, fromCache: true, blocks: cachedBlocks });
          return;
        }

        const translatedBlocks = await translatePassageBlocksWithGemini({
          targetLang,
          blocks,
        });

        await savePassageTranslationInDb(
          rawBookId,
          targetLang,
          textHash,
          translatedBlocks
        );

        res.json({ ok: true, fromCache: false, blocks: translatedBlocks });
      } catch (err) {
        console.error('[book translate-page POST]', err);
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Could not translate this page right now.';
        const status = msg.includes('GEMINI_API_KEY') ? 503 : 500;
        res.status(status).json({ error: msg });
      }
    }
  );

  // Explicit JSON 404 for unknown /api/* endpoints
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return app;
}
