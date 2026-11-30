import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  generateOtpCode,
  hashOtpCode,
  hashPassword,
  signSessionToken,
  verifyOtpHash,
  verifyPassword,
  verifySessionToken,
  type SessionTokenPayload,
} from './server/auth.ts';
import {
  clearReadingProgressForUser,
  consumeOtpChallenge,
  countRecentOtpChallenges,
  createOrActivateUser,
  deleteReadingProgressBook,
  ensureDatabaseSchema,
  findOtpChallengeById,
  findUserByEmail,
  findUserById,
  getUserBundle,
  incrementOtpAttempts,
  insertOtpChallenge,
  isTursoConfigured,
  removeSavedBook,
  saveSupportMessage,
  updateUserLastLogin,
  updateUserPassword,
  upsertReadingProgress,
  upsertSavedBook,
  upsertUserPreferences,
  type DbUserPreferences,
} from './server/db.ts';
import {
  getSupportEmailAddress,
  isSmtpConfigured,
  sendOtpEmail,
  sendSupportQuestionEmail,
} from './server/email.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const SESSION_COOKIE_NAME = 'openpages_session';
const OTP_EXPIRY_MS = 10 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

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
  persistent: boolean
): void {
  const https = isHttpsRequest(req);
  const maxAgeAttr = persistent ? `; Max-Age=${60 * 60 * 24 * 14}` : '';
  const cookieAttrs = https
    ? `Path=/; HttpOnly; Secure; SameSite=None; Partitioned${maxAgeAttr}`
    : `Path=/; HttpOnly; SameSite=Lax${maxAgeAttr}`;
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; ${cookieAttrs}`
  );
}

function clearSessionCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  const cookieAttrs = https
    ? 'Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0'
    : 'Path=/; HttpOnly; SameSite=Lax; Max-Age=0';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE_NAME}=; ${cookieAttrs}`);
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
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }

  const dbUser = await findUserById(payload.sub);
  if (!dbUser) {
    res.status(401).json({ error: 'Account not found.' });
    return;
  }

  req.authUser = {
    ...payload,
    name: dbUser.name,
    email: dbUser.email,
  };
  req.rawToken = token;
  next();
}

function sanitizeBookId(raw: string): string {
  return raw.trim().slice(0, 120);
}

async function startServer() {
  await ensureDatabaseSchema();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '512kb' }));

  // Health & config status (never exposes secrets)
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      dbMode: isTursoConfigured() ? 'turso' : 'local',
      emailConfigured: isSmtpConfigured(),
      supportEmail: getSupportEmailAddress(),
    });
  });

  // Request 6-digit OTP for signup, login, or password reset
  app.post('/api/auth/request-otp', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const mode =
        body.mode === 'signup' || body.mode === 'login' || body.mode === 'reset'
          ? body.mode
          : null;
      const email =
        typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password =
        typeof body.password === 'string' ? body.password : '';
      const name =
        typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';

      if (!mode) {
        res.status(400).json({ error: 'Invalid verification request mode.' });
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

      if (mode === 'login') {
        if (!password) {
          res.status(400).json({ error: 'Please enter your password.' });
          return;
        }
        const user = await findUserByEmail(email);
        if (!user) {
          res.status(401).json({ error: 'Invalid email or password.' });
          return;
        }
        const passwordOk = await verifyPassword(password, user.password_hash);
        if (!passwordOk) {
          res.status(401).json({ error: 'Invalid email or password.' });
          return;
        }

        const challengeId = crypto.randomUUID();
        const code = generateOtpCode();
        const codeHash = hashOtpCode(challengeId, code);

        await insertOtpChallenge({
          id: challengeId,
          email,
          purpose: 'login',
          codeHash,
          expiresAt: now + OTP_EXPIRY_MS,
          createdAt: now,
        });

        await sendOtpEmail({
          to: email,
          name: user.name,
          code,
          purpose: 'login',
        });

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

  // Verify 6-digit OTP for signup or login
  app.post('/api/auth/verify-otp', async (req, res) => {
    try {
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
        (challenge.purpose !== 'signup' && challenge.purpose !== 'login')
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
      if (challenge.purpose === 'signup') {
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
      } else {
        if (!userRecord) {
          res.status(404).json({ error: 'Account not found.' });
          return;
        }
        await updateUserLastLogin(userRecord.id, now);
      }

      const token = signSessionToken({
        id: userRecord.id,
        email: userRecord.email,
        name: userRecord.name,
      });

      setSessionCookie(req, res, token, rememberMe);

      res.json({
        token,
        user: {
          id: userRecord.id,
          name: userRecord.name,
          email: userRecord.email,
          provider: 'Email',
        },
      });
    } catch (err) {
      console.error('[auth/verify-otp]', err);
      res.status(500).json({ error: 'Verification failed. Please try again.' });
    }
  });

  // Reset password using verified 6-digit OTP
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

      res.json({ ok: true });
    } catch (err) {
      console.error('[auth/reset-password]', err);
      res.status(500).json({ error: 'Unable to reset password right now.' });
    }
  });

  // Restore authenticated user session cleanly
  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    res.json({
      token: req.rawToken,
      user: {
        id: authUser.sub,
        name: authUser.name,
        email: authUser.email,
        provider: 'Email',
      },
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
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
        const prefs: DbUserPreferences = {
          dashTheme: body.dashTheme === 'dark' ? 'dark' : 'light',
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
        };
        await upsertUserPreferences(req.authUser!.sub, prefs);
        res.json({ ok: true, preferences: prefs });
      } catch (err) {
        console.error('[user/preferences PUT]', err);
        res.status(500).json({ error: 'Failed to save preferences.' });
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

      if (!EMAIL_RE.test(fromEmail)) {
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

  // Explicit JSON 404 for unknown /api/* endpoints so they never fall through to SPA HTML
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Frontend serving: serve built dist in production / npm start, Vite middleware in dev
  const distDir = path.resolve(__dirname, 'dist');
  const distIndexFile = path.join(distDir, 'index.html');
  const srcDir = path.resolve(__dirname, 'src');
  const shouldServeStaticDist =
    process.env.NODE_ENV === 'production' ||
    (process.env.npm_lifecycle_event === 'start' && fs.existsSync(distIndexFile)) ||
    (!fs.existsSync(srcDir) && fs.existsSync(distIndexFile));

  if (!shouldServeStaticDist) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      if (fs.existsSync(distIndexFile)) {
        res.sendFile(distIndexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `OpenPages server running on http://0.0.0.0:${PORT} (db=${
        isTursoConfigured() ? 'turso' : 'local'
      })`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start OpenPages server:', err);
  process.exit(1);
});
