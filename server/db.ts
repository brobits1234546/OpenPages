import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient, type Client } from '@libsql/client';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const BUILTIN_PRO_ACCOUNT_EMAIL = 'brobits@openpages';
const BUILTIN_PRO_ACCOUNT_ID = 'usr_openpages_brobits_pro';
const BUILTIN_PRO_ACCOUNT_NAME = 'Brobits';
const BUILTIN_PRO_PASSWORD_HASH =
  'scrypt$7583e3f139143fe030e0855154be0974$5413bc7278d27c0d6c1cecc8c8f4a87d1023a4bc3988ee48d9612b6e9322d21fdf14cc8a3ca5078ab767b29e31822ff5923fb2df485d3354e71e559469afd200';
const BUILTIN_PRO_DURATION_MS = 10 * 365 * 24 * 60 * 60 * 1000;

let dbClient: Client | null = null;
let schemaReadyPromise: Promise<void> | null = null;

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

export function isTursoConfigured(): boolean {
  return Boolean(readEnv('TURSO_DATABASE_URL') && readEnv('TURSO_AUTH_TOKEN'));
}

export function getDbClient(): Client {
  if (dbClient) return dbClient;

  const tursoUrl = readEnv('TURSO_DATABASE_URL');
  const tursoToken = readEnv('TURSO_AUTH_TOKEN');

  if (tursoUrl) {
    dbClient = createClient({
      url: tursoUrl,
      authToken: tursoToken,
    });
  } else {
    // Embedded local libSQL fallback when Turso env vars are not yet configured
    const dataDir = process.env.VERCEL
      ? path.resolve('/tmp', 'openpages-data')
      : path.resolve(PROJECT_ROOT, 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const localDbPath = path.join(dataDir, 'openpages-local.db');
    dbClient = createClient({
      url: `file:${localDbPath}`,
    });
  }

  return dbClient;
}

export async function ensureDatabaseSchema(): Promise<void> {
  if (schemaReadyPromise) return schemaReadyPromise;

  schemaReadyPromise = (async () => {
    const db = getDbClient();

    await db.batch(
      [
        `CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          email TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          provider TEXT NOT NULL DEFAULT 'Email',
          email_verified INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL,
          last_login_at INTEGER NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS otp_challenges (
          id TEXT PRIMARY KEY,
          email TEXT NOT NULL,
          purpose TEXT NOT NULL,
          code_hash TEXT NOT NULL,
          pending_name TEXT,
          pending_password_hash TEXT,
          attempts INTEGER NOT NULL DEFAULT 0,
          expires_at INTEGER NOT NULL,
          consumed INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL
        )`,
        `CREATE INDEX IF NOT EXISTS idx_otp_email_purpose
          ON otp_challenges (email, purpose, created_at)`,
        `CREATE TABLE IF NOT EXISTS user_library (
          user_id TEXT NOT NULL,
          book_id TEXT NOT NULL,
          book_json TEXT NOT NULL,
          saved_at INTEGER NOT NULL,
          PRIMARY KEY (user_id, book_id)
        )`,
        `CREATE TABLE IF NOT EXISTS reading_progress (
          user_id TEXT NOT NULL,
          book_id TEXT NOT NULL,
          page_index INTEGER NOT NULL,
          total_pages INTEGER NOT NULL,
          edition_id TEXT NOT NULL,
          chapter_title TEXT,
          title TEXT,
          author TEXT,
          cover_url TEXT,
          accent_hex TEXT,
          progress_pct INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'reading',
          updated_at INTEGER NOT NULL,
          PRIMARY KEY (user_id, book_id)
        )`,
        `CREATE TABLE IF NOT EXISTS user_preferences (
          user_id TEXT PRIMARY KEY,
          dash_theme TEXT NOT NULL DEFAULT 'light',
          reader_font TEXT NOT NULL DEFAULT 'literata',
          font_scale TEXT NOT NULL DEFAULT 'Editorial',
          audio_speed TEXT NOT NULL DEFAULT '1.0x',
          daily_page_goal INTEGER NOT NULL DEFAULT 25,
          updated_at INTEGER NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS support_messages (
          id TEXT PRIMARY KEY,
          user_id TEXT,
          from_email TEXT NOT NULL,
          from_name TEXT NOT NULL,
          subject TEXT NOT NULL,
          message TEXT NOT NULL,
          created_at INTEGER NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS user_sessions (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          provider TEXT NOT NULL DEFAULT 'Email',
          workos_session_id TEXT,
          expires_at INTEGER NOT NULL,
          revoked_at INTEGER,
          created_at INTEGER NOT NULL
        )`,
        `CREATE INDEX IF NOT EXISTS idx_user_sessions_user
          ON user_sessions (user_id, revoked_at)`,
        `CREATE TABLE IF NOT EXISTS user_search_history (
          user_id TEXT NOT NULL,
          query_norm TEXT NOT NULL,
          query_text TEXT NOT NULL,
          subjects_json TEXT NOT NULL DEFAULT '[]',
          authors_json TEXT NOT NULL DEFAULT '[]',
          search_count INTEGER NOT NULL DEFAULT 1,
          last_searched_at INTEGER NOT NULL,
          PRIMARY KEY (user_id, query_norm)
        )`,
        `CREATE INDEX IF NOT EXISTS idx_user_search_recent
          ON user_search_history (user_id, last_searched_at DESC)`,
        `CREATE TABLE IF NOT EXISTS reading_reminder_state (
          user_id TEXT PRIMARY KEY,
          enabled INTEGER NOT NULL DEFAULT 1,
          interval_days INTEGER NOT NULL DEFAULT 2,
          last_sent_at INTEGER NOT NULL DEFAULT 0,
          last_book_ids_json TEXT NOT NULL DEFAULT '[]',
          updated_at INTEGER NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS user_profiles (
          user_id TEXT PRIMARY KEY,
          username TEXT NOT NULL UNIQUE,
          bio TEXT NOT NULL DEFAULT '',
          avatar_url TEXT NOT NULL DEFAULT '',
          is_public INTEGER NOT NULL DEFAULT 1,
          downloads_count INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL
        )`,
        `CREATE INDEX IF NOT EXISTS idx_user_profiles_public
          ON user_profiles (is_public, username)`,
        `CREATE TABLE IF NOT EXISTS profile_likes (
          target_user_id TEXT NOT NULL,
          liker_user_id TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          PRIMARY KEY (target_user_id, liker_user_id)
        )`,
        `CREATE INDEX IF NOT EXISTS idx_profile_likes_target
          ON profile_likes (target_user_id)`,
        `CREATE TABLE IF NOT EXISTS site_reviews (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          rating INTEGER NOT NULL,
          comment TEXT NOT NULL,
          created_at INTEGER NOT NULL
        )`,
        `CREATE INDEX IF NOT EXISTS idx_site_reviews_created
          ON site_reviews (created_at DESC)`,
        `CREATE TABLE IF NOT EXISTS user_subscriptions (
          user_id TEXT PRIMARY KEY,
          plan_tier TEXT NOT NULL DEFAULT 'free',
          status TEXT NOT NULL DEFAULT 'inactive',
          billing_cycle TEXT NOT NULL DEFAULT 'monthly',
          chapa_reference TEXT NOT NULL DEFAULT '',
          merchant_reference TEXT NOT NULL DEFAULT '',
          amount_paid REAL NOT NULL DEFAULT 0,
          currency TEXT NOT NULL DEFAULT 'ETB',
          started_at INTEGER NOT NULL DEFAULT 0,
          expires_at INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS chapa_transactions (
          merchant_reference TEXT PRIMARY KEY,
          chapa_reference TEXT NOT NULL DEFAULT '',
          user_id TEXT NOT NULL,
          amount REAL NOT NULL,
          currency TEXT NOT NULL,
          billing_cycle TEXT NOT NULL DEFAULT 'monthly',
          duration_days INTEGER NOT NULL DEFAULT 30,
          status TEXT NOT NULL DEFAULT 'pending',
          checkout_url TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL,
          verified_at INTEGER NOT NULL DEFAULT 0
        )`,
        `CREATE INDEX IF NOT EXISTS idx_chapa_transactions_user
          ON chapa_transactions (user_id, created_at DESC)`,
        `CREATE TABLE IF NOT EXISTS user_download_events (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          book_id TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL
        )`,
        `CREATE INDEX IF NOT EXISTS idx_user_download_events_window
          ON user_download_events (user_id, created_at DESC)`,
        `CREATE TABLE IF NOT EXISTS book_comments (
          id TEXT PRIMARY KEY,
          book_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          body TEXT NOT NULL,
          rating INTEGER,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        )`,
        `CREATE INDEX IF NOT EXISTS idx_book_comments_book_created
          ON book_comments (book_id, created_at DESC)`,
        `CREATE TABLE IF NOT EXISTS book_translations (
          book_id TEXT NOT NULL,
          target_lang TEXT NOT NULL,
          title TEXT NOT NULL,
          subtitle TEXT NOT NULL DEFAULT '',
          description TEXT NOT NULL DEFAULT '',
          first_sentence TEXT NOT NULL DEFAULT '',
          excerpts_json TEXT NOT NULL DEFAULT '[]',
          source_lang TEXT NOT NULL DEFAULT 'eng',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          PRIMARY KEY (book_id, target_lang)
        )`,
        `CREATE TABLE IF NOT EXISTS book_passage_translations (
          book_id TEXT NOT NULL,
          target_lang TEXT NOT NULL,
          text_hash TEXT NOT NULL,
          blocks_json TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          PRIMARY KEY (book_id, target_lang, text_hash)
        )`,
        `CREATE TABLE IF NOT EXISTS download_limit_notifications (
          user_id TEXT PRIMARY KEY,
          hit_at INTEGER NOT NULL DEFAULT 0,
          lift_at INTEGER NOT NULL DEFAULT 0,
          notified_at INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL DEFAULT 0
        )`,
        `CREATE INDEX IF NOT EXISTS idx_download_limit_notifications_due
          ON download_limit_notifications (notified_at, lift_at)`,
      ],
      'write'
    );

    const ensureColumn = async (tableName: string, columnName: string, columnDef: string) => {
      const info = await db.execute({ sql: `PRAGMA table_info(${tableName})`, args: [] });
      const hasColumn = info.rows.some(
        (r) => String(r.name ?? '').toLowerCase() === columnName.toLowerCase()
      );
      if (!hasColumn) {
        await db.execute({
          sql: `ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef}`,
          args: [],
        });
      }
    };

    await ensureColumn('user_subscriptions', 'billing_cycle', `TEXT NOT NULL DEFAULT 'monthly'`);
    await ensureColumn('chapa_transactions', 'billing_cycle', `TEXT NOT NULL DEFAULT 'monthly'`);
    await ensureColumn('chapa_transactions', 'duration_days', `INTEGER NOT NULL DEFAULT 30`);

    // Ensure built-in Pro demo account exists and retains active Pro status
    const seedNow = Date.now();
    const existingSeedRes = await db.execute({
      sql: `SELECT id FROM users WHERE email = ? LIMIT 1`,
      args: [BUILTIN_PRO_ACCOUNT_EMAIL],
    });
    const seedUserId = existingSeedRes.rows[0]?.id
      ? String(existingSeedRes.rows[0].id)
      : BUILTIN_PRO_ACCOUNT_ID;

    if (!existingSeedRes.rows[0]) {
      await db.execute({
        sql: `INSERT INTO users (id, email, name, password_hash, provider, email_verified, created_at, last_login_at)
              VALUES (?, ?, ?, ?, 'Email', 1, ?, ?)`,
        args: [
          seedUserId,
          BUILTIN_PRO_ACCOUNT_EMAIL,
          BUILTIN_PRO_ACCOUNT_NAME,
          BUILTIN_PRO_PASSWORD_HASH,
          seedNow,
          seedNow,
        ],
      });
    } else {
      await db.execute({
        sql: `UPDATE users
              SET password_hash = ?, email_verified = 1
              WHERE id = ?`,
        args: [BUILTIN_PRO_PASSWORD_HASH, seedUserId],
      });
    }

    await db.execute({
      sql: `INSERT OR IGNORE INTO user_preferences (user_id, dash_theme, reader_font, font_scale, audio_speed, daily_page_goal, updated_at)
            VALUES (?, 'light', 'literata', 'Editorial', '1.0x', 25, ?)`,
      args: [seedUserId, seedNow],
    });

    await db.execute({
      sql: `INSERT OR IGNORE INTO reading_reminder_state (user_id, enabled, interval_days, last_sent_at, last_book_ids_json, updated_at)
            VALUES (?, 0, 2, 0, '[]', ?)`,
      args: [seedUserId, seedNow],
    });

    const existingSeedProfile = await db.execute({
      sql: `SELECT user_id FROM user_profiles WHERE user_id = ? LIMIT 1`,
      args: [seedUserId],
    });
    if (!existingSeedProfile.rows[0]) {
      const candidateUsernames = ['brobits', 'brobits_pro', `brobits_${seedUserId.slice(-6)}`];
      for (const candidateUsername of candidateUsernames) {
        try {
          await db.execute({
            sql: `INSERT INTO user_profiles (user_id, username, bio, avatar_url, is_public, downloads_count, updated_at)
                  VALUES (?, ?, '', '', 0, 0, ?)`,
            args: [seedUserId, candidateUsername, seedNow],
          });
          break;
        } catch {
          // Try next fallback username on collision
        }
      }
    }

    await db.execute({
      sql: `INSERT INTO user_subscriptions (
              user_id, plan_tier, status, billing_cycle, chapa_reference, merchant_reference,
              amount_paid, currency, started_at, expires_at, updated_at
            )
            VALUES (?, 'pro', 'active', 'yearly', 'builtin-pro', 'builtin-pro', 0, 'USD', ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
              plan_tier = 'pro',
              status = 'active',
              billing_cycle = 'yearly',
              expires_at = MAX(user_subscriptions.expires_at, excluded.expires_at),
              updated_at = excluded.updated_at`,
      args: [seedUserId, seedNow, seedNow + BUILTIN_PRO_DURATION_MS, seedNow],
    });
  })().catch((err) => {
    schemaReadyPromise = null;
    throw err;
  });

  return schemaReadyPromise;
}

export interface DbUserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  provider: string;
  email_verified: number;
  created_at: number;
  last_login_at: number;
}

export interface DbOtpRow {
  id: string;
  email: string;
  purpose: 'signup' | 'login' | 'reset';
  code_hash: string;
  pending_name: string | null;
  pending_password_hash: string | null;
  attempts: number;
  expires_at: number;
  consumed: number;
  created_at: number;
}

export type DbDashTheme =
  | 'light'
  | 'cream'
  | 'sage'
  | 'dark'
  | 'midnight'
  | 'forest';

const VALID_DASH_THEMES = new Set<DbDashTheme>([
  'light',
  'cream',
  'sage',
  'dark',
  'midnight',
  'forest',
]);

export function normalizeDbDashTheme(raw: unknown): DbDashTheme {
  if (typeof raw === 'string' && VALID_DASH_THEMES.has(raw as DbDashTheme)) {
    return raw as DbDashTheme;
  }
  return 'light';
}

export interface DbUserPreferences {
  dashTheme: DbDashTheme;
  readerFont: 'literata' | 'merriweather' | 'lora' | 'georgia';
  fontScale: 'Standard' | 'Editorial' | 'Large';
  audioSpeed: '1.0x' | '1.25x' | '1.5x';
  dailyPageGoal: number;
  readingRemindersEnabled?: boolean;
}

export interface DbUnfinishedBookRow {
  bookId: string;
  title: string;
  author: string;
  chapterTitle?: string;
  pageIndex: number;
  totalPages: number;
  progressPct: number;
  updatedAt: number;
}

export interface DbDueReminderCandidate {
  userId: string;
  email: string;
  name: string;
  intervalDays: number;
  lastSentAt: number;
  books: DbUnfinishedBookRow[];
}

export async function findUserByEmail(email: string): Promise<DbUserRow | null> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const res = await db.execute({
    sql: `SELECT id, email, name, password_hash, provider, email_verified, created_at, last_login_at
          FROM users WHERE email = ? LIMIT 1`,
    args: [email.trim().toLowerCase()],
  });
  const row = res.rows[0];
  if (!row) return null;
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    password_hash: String(row.password_hash),
    provider: String(row.provider),
    email_verified: Number(row.email_verified),
    created_at: Number(row.created_at),
    last_login_at: Number(row.last_login_at),
  };
}

export async function findUserById(userId: string): Promise<DbUserRow | null> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const res = await db.execute({
    sql: `SELECT id, email, name, password_hash, provider, email_verified, created_at, last_login_at
          FROM users WHERE id = ? LIMIT 1`,
    args: [userId],
  });
  const row = res.rows[0];
  if (!row) return null;
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    password_hash: String(row.password_hash),
    provider: String(row.provider),
    email_verified: Number(row.email_verified),
    created_at: Number(row.created_at),
    last_login_at: Number(row.last_login_at),
  };
}

export async function countRecentOtpChallenges(
  email: string,
  sinceMs: number
): Promise<{ count: number; latestCreatedAt: number }> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const res = await db.execute({
    sql: `SELECT COUNT(*) AS cnt, COALESCE(MAX(created_at), 0) AS latest
          FROM otp_challenges
          WHERE email = ? AND created_at >= ?`,
    args: [email.trim().toLowerCase(), sinceMs],
  });
  const row = res.rows[0];
  return {
    count: Number(row?.cnt ?? 0),
    latestCreatedAt: Number(row?.latest ?? 0),
  };
}

export async function insertOtpChallenge(challenge: {
  id: string;
  email: string;
  purpose: 'signup' | 'login' | 'reset';
  codeHash: string;
  pendingName?: string | null;
  pendingPasswordHash?: string | null;
  expiresAt: number;
  createdAt: number;
}): Promise<void> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  // Mark earlier unconsumed challenges for same email & purpose as consumed
  await db.execute({
    sql: `UPDATE otp_challenges SET consumed = 1 WHERE email = ? AND purpose = ? AND consumed = 0`,
    args: [challenge.email.trim().toLowerCase(), challenge.purpose],
  });
  await db.execute({
    sql: `INSERT INTO otp_challenges (
            id, email, purpose, code_hash, pending_name, pending_password_hash,
            attempts, expires_at, consumed, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, 0, ?)`,
    args: [
      challenge.id,
      challenge.email.trim().toLowerCase(),
      challenge.purpose,
      challenge.codeHash,
      challenge.pendingName ?? null,
      challenge.pendingPasswordHash ?? null,
      challenge.expiresAt,
      challenge.createdAt,
    ],
  });
}

export async function findOtpChallengeById(id: string): Promise<DbOtpRow | null> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const res = await db.execute({
    sql: `SELECT id, email, purpose, code_hash, pending_name, pending_password_hash,
                 attempts, expires_at, consumed, created_at
          FROM otp_challenges WHERE id = ? LIMIT 1`,
    args: [id],
  });
  const row = res.rows[0];
  if (!row) return null;
  return {
    id: String(row.id),
    email: String(row.email),
    purpose: String(row.purpose) as 'signup' | 'login' | 'reset',
    code_hash: String(row.code_hash),
    pending_name: row.pending_name !== null ? String(row.pending_name) : null,
    pending_password_hash:
      row.pending_password_hash !== null
        ? String(row.pending_password_hash)
        : null,
    attempts: Number(row.attempts),
    expires_at: Number(row.expires_at),
    consumed: Number(row.consumed),
    created_at: Number(row.created_at),
  };
}

export async function incrementOtpAttempts(challengeId: string): Promise<void> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  await db.execute({
    sql: `UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = ?`,
    args: [challengeId],
  });
}

export async function consumeOtpChallenge(challengeId: string): Promise<void> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  await db.execute({
    sql: `UPDATE otp_challenges SET consumed = 1 WHERE id = ?`,
    args: [challengeId],
  });
}

export async function createOrActivateUser(user: {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  now: number;
}): Promise<DbUserRow> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const normalizedEmail = user.email.trim().toLowerCase();
  const existing = await findUserByEmail(normalizedEmail);
  if (existing) {
    await db.execute({
      sql: `UPDATE users SET last_login_at = ?, email_verified = 1 WHERE id = ?`,
      args: [user.now, existing.id],
    });
    return { ...existing, last_login_at: user.now, email_verified: 1 };
  }

  await db.execute({
    sql: `INSERT INTO users (id, email, name, password_hash, provider, email_verified, created_at, last_login_at)
          VALUES (?, ?, ?, ?, 'Email', 1, ?, ?)`,
    args: [user.id, normalizedEmail, user.name, user.passwordHash, user.now, user.now],
  });

  await db.execute({
    sql: `INSERT OR IGNORE INTO user_preferences (user_id, dash_theme, reader_font, font_scale, audio_speed, daily_page_goal, updated_at)
          VALUES (?, 'light', 'literata', 'Editorial', '1.0x', 25, ?)`,
    args: [user.id, user.now],
  });

  return {
    id: user.id,
    email: normalizedEmail,
    name: user.name,
    password_hash: user.passwordHash,
    provider: 'Email',
    email_verified: 1,
    created_at: user.now,
    last_login_at: user.now,
  };
}

export async function updateUserLastLogin(
  userId: string,
  now: number
): Promise<void> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  await db.execute({
    sql: `UPDATE users SET last_login_at = ?, email_verified = 1 WHERE id = ?`,
    args: [now, userId],
  });
}

export async function upsertOAuthUser(input: {
  id: string;
  email: string;
  name: string;
  provider: 'Google' | 'Microsoft';
  now: number;
}): Promise<DbUserRow> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const normalizedEmail = input.email.trim().toLowerCase();
  const cleanName = input.name.trim() || normalizedEmail.split('@')[0] || 'Reader';
  const existing = await findUserByEmail(normalizedEmail);

  if (existing) {
    const nextName = existing.name?.trim() ? existing.name : cleanName;
    await db.execute({
      sql: `UPDATE users SET name = ?, provider = ?, email_verified = 1, last_login_at = ? WHERE id = ?`,
      args: [nextName, input.provider, input.now, existing.id],
    });
    return {
      ...existing,
      name: nextName,
      provider: input.provider,
      email_verified: 1,
      last_login_at: input.now,
    };
  }

  const oauthPasswordSentinel = 'oauth-managed';
  await db.execute({
    sql: `INSERT INTO users (id, email, name, password_hash, provider, email_verified, created_at, last_login_at)
          VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
    args: [
      input.id,
      normalizedEmail,
      cleanName,
      oauthPasswordSentinel,
      input.provider,
      input.now,
      input.now,
    ],
  });

  await db.execute({
    sql: `INSERT OR IGNORE INTO user_preferences (user_id, dash_theme, reader_font, font_scale, audio_speed, daily_page_goal, updated_at)
          VALUES (?, 'light', 'literata', 'Editorial', '1.0x', 25, ?)`,
    args: [input.id, input.now],
  });

  return {
    id: input.id,
    email: normalizedEmail,
    name: cleanName,
    password_hash: oauthPasswordSentinel,
    provider: input.provider,
    email_verified: 1,
    created_at: input.now,
    last_login_at: input.now,
  };
}

export async function createUserSession(session: {
  id: string;
  userId: string;
  provider: 'Email' | 'Google' | 'Microsoft';
  workosSessionId?: string | null;
  expiresAt: number;
  createdAt: number;
}): Promise<void> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  await db.execute({
    sql: `INSERT INTO user_sessions (id, user_id, provider, workos_session_id, expires_at, revoked_at, created_at)
          VALUES (?, ?, ?, ?, ?, NULL, ?)`,
    args: [
      session.id,
      session.userId,
      session.provider,
      session.workosSessionId ?? null,
      session.expiresAt,
      session.createdAt,
    ],
  });
}

export async function findActiveSession(sessionId: string): Promise<{
  id: string;
  userId: string;
  provider: string;
  workosSessionId: string | null;
  expiresAt: number;
} | null> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const res = await db.execute({
    sql: `SELECT id, user_id, provider, workos_session_id, expires_at, revoked_at
          FROM user_sessions WHERE id = ? LIMIT 1`,
    args: [sessionId],
  });
  const row = res.rows[0];
  if (!row) return null;
  if (row.revoked_at !== null && row.revoked_at !== undefined) return null;
  const expiresAt = Number(row.expires_at);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return null;

  return {
    id: String(row.id),
    userId: String(row.user_id),
    provider: String(row.provider),
    workosSessionId:
      row.workos_session_id !== null && row.workos_session_id !== undefined
        ? String(row.workos_session_id)
        : null,
    expiresAt,
  };
}

export async function revokeUserSession(sessionId: string): Promise<{
  workosSessionId: string | null;
} | null> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const existing = await db.execute({
    sql: `SELECT workos_session_id FROM user_sessions WHERE id = ? LIMIT 1`,
    args: [sessionId],
  });
  const row = existing.rows[0];
  if (!row) return null;

  await db.execute({
    sql: `UPDATE user_sessions SET revoked_at = COALESCE(revoked_at, ?) WHERE id = ?`,
    args: [Date.now(), sessionId],
  });

  return {
    workosSessionId:
      row.workos_session_id !== null && row.workos_session_id !== undefined
        ? String(row.workos_session_id)
        : null,
  };
}

export async function revokeAllUserSessions(userId: string): Promise<void> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  await db.execute({
    sql: `UPDATE user_sessions SET revoked_at = COALESCE(revoked_at, ?) WHERE user_id = ?`,
    args: [Date.now(), userId],
  });
}

export async function updateUserPassword(
  email: string,
  passwordHash: string
): Promise<void> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  await db.execute({
    sql: `UPDATE users SET password_hash = ? WHERE email = ?`,
    args: [passwordHash, email.trim().toLowerCase()],
  });
}

export interface DbSearchHistoryEntry {
  query: string;
  normalized: string;
  subjects: string[];
  authors: string[];
  count: number;
  lastSearchedAt: number;
}

export async function getUserBundle(userId: string): Promise<{
  savedBookIds: string[];
  savedBooks: Record<string, unknown>[];
  readingProgress: Record<string, Record<string, unknown>>;
  preferences: DbUserPreferences;
  searchHistory: DbSearchHistoryEntry[];
  entitlements: DbUserEntitlements;
}> {
  await ensureDatabaseSchema();
  const db = getDbClient();

  const [libRes, progRes, prefRes, searchRes, reminderRes] = await Promise.all([
    db.execute({
      sql: `SELECT book_id, book_json, saved_at FROM user_library WHERE user_id = ? ORDER BY saved_at DESC`,
      args: [userId],
    }),
    db.execute({
      sql: `SELECT book_id, page_index, total_pages, edition_id, chapter_title, title, author, cover_url, accent_hex, updated_at
            FROM reading_progress WHERE user_id = ? ORDER BY updated_at DESC`,
      args: [userId],
    }),
    db.execute({
      sql: `SELECT dash_theme, reader_font, font_scale, audio_speed, daily_page_goal
            FROM user_preferences WHERE user_id = ? LIMIT 1`,
      args: [userId],
    }),
    db.execute({
      sql: `SELECT query_norm, query_text, subjects_json, authors_json, search_count, last_searched_at
            FROM user_search_history WHERE user_id = ? ORDER BY last_searched_at DESC LIMIT 20`,
      args: [userId],
    }),
    db.execute({
      sql: `SELECT enabled, interval_days, last_sent_at
            FROM reading_reminder_state WHERE user_id = ? LIMIT 1`,
      args: [userId],
    }),
  ]);

  const savedBookIds: string[] = [];
  const savedBooks: Record<string, unknown>[] = [];
  for (const row of libRes.rows) {
    const id = String(row.book_id);
    savedBookIds.push(id);
    try {
      const parsed = JSON.parse(String(row.book_json)) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') {
        savedBooks.push(parsed);
      }
    } catch {
      // Skip malformed entry
    }
  }

  const readingProgress: Record<string, Record<string, unknown>> = {};
  for (const row of progRes.rows) {
    const id = String(row.book_id);
    readingProgress[id] = {
      pageIndex: Number(row.page_index),
      totalPages: Number(row.total_pages),
      editionId: String(row.edition_id),
      chapterTitle:
        row.chapter_title !== null ? String(row.chapter_title) : undefined,
      title: row.title !== null ? String(row.title) : undefined,
      author: row.author !== null ? String(row.author) : undefined,
      coverUrl: row.cover_url !== null ? String(row.cover_url) : undefined,
      accentHex: row.accent_hex !== null ? String(row.accent_hex) : undefined,
      updatedAt: Number(row.updated_at),
    };
  }

  const prefRow = prefRes.rows[0];
  const reminderRow = reminderRes.rows[0];
  const preferences: DbUserPreferences = {
    dashTheme: normalizeDbDashTheme(prefRow?.dash_theme),
    readerFont:
      prefRow?.reader_font === 'merriweather' ||
      prefRow?.reader_font === 'lora' ||
      prefRow?.reader_font === 'georgia'
        ? prefRow.reader_font
        : 'literata',
    fontScale:
      prefRow?.font_scale === 'Standard' || prefRow?.font_scale === 'Large'
        ? prefRow.font_scale
        : 'Editorial',
    audioSpeed:
      prefRow?.audio_speed === '1.25x' || prefRow?.audio_speed === '1.5x'
        ? prefRow.audio_speed
        : '1.0x',
    dailyPageGoal: Math.min(
      120,
      Math.max(5, Number(prefRow?.daily_page_goal ?? 25))
    ),
    readingRemindersEnabled:
      reminderRow === undefined ? true : Number(reminderRow.enabled ?? 1) === 1,
  };

  const searchHistory: DbSearchHistoryEntry[] = [];
  for (const row of searchRes.rows) {
    let subjects: string[] = [];
    let authors: string[] = [];
    try {
      const parsedSubjects = JSON.parse(String(row.subjects_json || '[]'));
      if (Array.isArray(parsedSubjects)) {
        subjects = parsedSubjects.filter((s): s is string => typeof s === 'string');
      }
    } catch {
      subjects = [];
    }
    try {
      const parsedAuthors = JSON.parse(String(row.authors_json || '[]'));
      if (Array.isArray(parsedAuthors)) {
        authors = parsedAuthors.filter((a): a is string => typeof a === 'string');
      }
    } catch {
      authors = [];
    }
    searchHistory.push({
      normalized: String(row.query_norm),
      query: String(row.query_text),
      subjects,
      authors,
      count: Math.max(1, Number(row.search_count ?? 1)),
      lastSearchedAt: Number(row.last_searched_at ?? Date.now()),
    });
  }

  const entitlements = await getUserEntitlements(userId);
  return { savedBookIds, savedBooks, readingProgress, preferences, searchHistory, entitlements };
}

export async function upsertSavedBook(
  userId: string,
  bookId: string,
  bookSnapshot: Record<string, unknown>
): Promise<void> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  await db.execute({
    sql: `INSERT INTO user_library (user_id, book_id, book_json, saved_at)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(user_id, book_id) DO UPDATE SET
            book_json = excluded.book_json,
            saved_at = excluded.saved_at`,
    args: [userId, bookId, JSON.stringify(bookSnapshot), Date.now()],
  });
}

export async function removeSavedBook(
  userId: string,
  bookId: string
): Promise<void> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  await db.execute({
    sql: `DELETE FROM user_library WHERE user_id = ? AND book_id = ?`,
    args: [userId, bookId],
  });
}

export async function upsertReadingProgress(
  userId: string,
  bookId: string,
  state: {
    pageIndex: number;
    totalPages: number;
    editionId: string;
    chapterTitle?: string;
    title?: string;
    author?: string;
    coverUrl?: string;
    accentHex?: string;
    updatedAt: number;
  }
): Promise<void> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const totalPages = Math.max(1, Math.round(state.totalPages));
  const pageIndex = Math.max(0, Math.min(totalPages - 1, Math.round(state.pageIndex)));
  const progressPct = Math.min(
    100,
    Math.max(1, Math.round(((pageIndex + 1) / totalPages) * 100))
  );
  const status = progressPct >= 98 || pageIndex + 1 >= totalPages ? 'completed' : 'reading';

  await db.execute({
    sql: `INSERT INTO reading_progress (
            user_id, book_id, page_index, total_pages, edition_id,
            chapter_title, title, author, cover_url, accent_hex,
            progress_pct, status, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id, book_id) DO UPDATE SET
            page_index = excluded.page_index,
            total_pages = excluded.total_pages,
            edition_id = excluded.edition_id,
            chapter_title = excluded.chapter_title,
            title = COALESCE(excluded.title, reading_progress.title),
            author = COALESCE(excluded.author, reading_progress.author),
            cover_url = COALESCE(excluded.cover_url, reading_progress.cover_url),
            accent_hex = COALESCE(excluded.accent_hex, reading_progress.accent_hex),
            progress_pct = excluded.progress_pct,
            status = excluded.status,
            updated_at = excluded.updated_at`,
    args: [
      userId,
      bookId,
      pageIndex,
      totalPages,
      state.editionId || 'default',
      state.chapterTitle ?? null,
      state.title ?? null,
      state.author ?? null,
      state.coverUrl ?? null,
      state.accentHex ?? null,
      progressPct,
      status,
      state.updatedAt || Date.now(),
    ],
  });
}

export async function deleteReadingProgressBook(
  userId: string,
  bookId: string
): Promise<void> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  await db.execute({
    sql: `DELETE FROM reading_progress WHERE user_id = ? AND book_id = ?`,
    args: [userId, bookId],
  });
}

export async function clearReadingProgressForUser(userId: string): Promise<void> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  await db.execute({
    sql: `DELETE FROM reading_progress WHERE user_id = ?`,
    args: [userId],
  });
}

export async function upsertUserPreferences(
  userId: string,
  prefs: DbUserPreferences
): Promise<void> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const now = Date.now();
  await db.execute({
    sql: `INSERT INTO user_preferences (
            user_id, dash_theme, reader_font, font_scale, audio_speed, daily_page_goal, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET
            dash_theme = excluded.dash_theme,
            reader_font = excluded.reader_font,
            font_scale = excluded.font_scale,
            audio_speed = excluded.audio_speed,
            daily_page_goal = excluded.daily_page_goal,
            updated_at = excluded.updated_at`,
    args: [
      userId,
      prefs.dashTheme,
      prefs.readerFont,
      prefs.fontScale,
      prefs.audioSpeed,
      prefs.dailyPageGoal,
      now,
    ],
  });

  if (typeof prefs.readingRemindersEnabled === 'boolean') {
    await db.execute({
      sql: `INSERT INTO reading_reminder_state (
              user_id, enabled, interval_days, last_sent_at, last_book_ids_json, updated_at
            ) VALUES (?, ?, 2, 0, '[]', ?)
            ON CONFLICT(user_id) DO UPDATE SET
              enabled = excluded.enabled,
              updated_at = excluded.updated_at`,
      args: [userId, prefs.readingRemindersEnabled ? 1 : 0, now],
    });
  }
}

export async function saveSupportMessage(entry: {
  id: string;
  userId?: string | null;
  fromEmail: string;
  fromName: string;
  subject: string;
  message: string;
}): Promise<void> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  await db.execute({
    sql: `INSERT INTO support_messages (id, user_id, from_email, from_name, subject, message, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
    args: [
      entry.id,
      entry.userId ?? null,
      entry.fromEmail,
      entry.fromName,
      entry.subject,
      entry.message,
      Date.now(),
    ],
  });
}

export async function upsertUserSearch(
  userId: string,
  entry: {
    query: string;
    normalized: string;
    subjects: string[];
    authors: string[];
    lastSearchedAt?: number;
  }
): Promise<void> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const now = entry.lastSearchedAt || Date.now();
  await db.execute({
    sql: `INSERT INTO user_search_history (
            user_id, query_norm, query_text, subjects_json, authors_json, search_count, last_searched_at
          ) VALUES (?, ?, ?, ?, ?, 1, ?)
          ON CONFLICT(user_id, query_norm) DO UPDATE SET
            query_text = excluded.query_text,
            subjects_json = CASE
              WHEN excluded.subjects_json != '[]' THEN excluded.subjects_json
              ELSE user_search_history.subjects_json
            END,
            authors_json = CASE
              WHEN excluded.authors_json != '[]' THEN excluded.authors_json
              ELSE user_search_history.authors_json
            END,
            search_count = user_search_history.search_count + 1,
            last_searched_at = excluded.last_searched_at`,
    args: [
      userId,
      entry.normalized,
      entry.query,
      JSON.stringify(entry.subjects.slice(0, 8)),
      JSON.stringify(entry.authors.slice(0, 4)),
      now,
    ],
  });

  // Cap stored history per user to 24 most recent queries
  await db.execute({
    sql: `DELETE FROM user_search_history
          WHERE user_id = ?
            AND query_norm NOT IN (
              SELECT query_norm FROM user_search_history
              WHERE user_id = ?
              ORDER BY last_searched_at DESC
              LIMIT 24
            )`,
    args: [userId, userId],
  });
}

export async function deleteUserSearch(
  userId: string,
  normalizedQuery: string
): Promise<void> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  await db.execute({
    sql: `DELETE FROM user_search_history WHERE user_id = ? AND query_norm = ?`,
    args: [userId, normalizedQuery],
  });
}

export async function clearUserSearchHistory(userId: string): Promise<void> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  await db.execute({
    sql: `DELETE FROM user_search_history WHERE user_id = ?`,
    args: [userId],
  });
}

const DAY_MS = 24 * 60 * 60 * 1000;

export async function getUnfinishedBooksForUser(
  userId: string,
  limit = 4
): Promise<DbUnfinishedBookRow[]> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const safeLimit = Math.min(10, Math.max(1, Math.round(limit)));
  const res = await db.execute({
    sql: `SELECT book_id, title, author, chapter_title, page_index, total_pages, progress_pct, updated_at
          FROM reading_progress
          WHERE user_id = ?
            AND status != 'completed'
            AND progress_pct < 98
            AND total_pages > 1
          ORDER BY updated_at DESC
          LIMIT ?`,
    args: [userId, safeLimit],
  });

  return res.rows.map((row) => {
    const totalPages = Math.max(1, Number(row.total_pages ?? 1));
    const pageIndex = Math.max(0, Math.min(totalPages - 1, Number(row.page_index ?? 0)));
    const progressPct = Math.min(
      99,
      Math.max(1, Number(row.progress_pct ?? Math.round(((pageIndex + 1) / totalPages) * 100)))
    );
    return {
      bookId: String(row.book_id),
      title: row.title ? String(row.title) : 'Untitled Book',
      author: row.author ? String(row.author) : 'OpenPages Library',
      chapterTitle: row.chapter_title ? String(row.chapter_title) : undefined,
      pageIndex,
      totalPages,
      progressPct,
      updatedAt: Number(row.updated_at ?? Date.now()),
    };
  });
}

export async function findDueUnfinishedBookReminders(
  nowMs = Date.now()
): Promise<DbDueReminderCandidate[]> {
  await ensureDatabaseSchema();
  const db = getDbClient();

  // Select users with reminders enabled who have unfinished books untouched for >= interval_days (default 2 days)
  // and haven't already been emailed within the last interval_days.
  const eligibleRes = await db.execute({
    sql: `SELECT
            u.id AS user_id,
            u.email AS email,
            u.name AS name,
            COALESCE(rrs.interval_days, 2) AS interval_days,
            COALESCE(rrs.last_sent_at, 0) AS last_sent_at,
            MAX(rp.updated_at) AS latest_read_at
          FROM users u
          INNER JOIN reading_progress rp
            ON rp.user_id = u.id
            AND rp.status != 'completed'
            AND rp.progress_pct < 98
            AND rp.total_pages > 1
          LEFT JOIN reading_reminder_state rrs
            ON rrs.user_id = u.id
          WHERE COALESCE(rrs.enabled, 1) = 1
          GROUP BY u.id, u.email, u.name, rrs.interval_days, rrs.last_sent_at
          HAVING (? - MAX(rp.updated_at)) >= (COALESCE(rrs.interval_days, 2) * ?)
             AND (? - COALESCE(rrs.last_sent_at, 0)) >= (COALESCE(rrs.interval_days, 2) * ?)
          LIMIT 50`,
    args: [nowMs, DAY_MS, nowMs, DAY_MS],
  });

  const candidates: DbDueReminderCandidate[] = [];
  for (const row of eligibleRes.rows) {
    const userId = String(row.user_id);
    const books = await getUnfinishedBooksForUser(userId, 4);
    if (books.length === 0) continue;
    candidates.push({
      userId,
      email: String(row.email),
      name: String(row.name || 'Reader'),
      intervalDays: Math.max(1, Number(row.interval_days ?? 2)),
      lastSentAt: Number(row.last_sent_at ?? 0),
      books,
    });
  }

  return candidates;
}

export async function markReadingReminderSent(
  userId: string,
  bookIds: string[],
  sentAt = Date.now()
): Promise<void> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  await db.execute({
    sql: `INSERT INTO reading_reminder_state (
            user_id, enabled, interval_days, last_sent_at, last_book_ids_json, updated_at
          ) VALUES (?, 1, 2, ?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET
            last_sent_at = excluded.last_sent_at,
            last_book_ids_json = excluded.last_book_ids_json,
            updated_at = excluded.updated_at`,
    args: [userId, sentAt, JSON.stringify(bookIds.slice(0, 8)), sentAt],
  });
}

// ---------------------------------------------------------------------------
// User Profiles, Achievements, Global Reader Search & Top 100 Leaderboard
// ---------------------------------------------------------------------------

export interface DbProfileAchievement {
  id: string;
  title: string;
  description: string;
  category: 'reading' | 'finishing' | 'library' | 'downloads';
  unlocked: boolean;
  current: number;
  target: number;
}

export interface DbProfileReadingRecord {
  bookId: string;
  title: string;
  author: string;
  coverUrl?: string;
  accentHex?: string;
  chapterTitle?: string;
  pageIndex: number;
  totalPages: number;
  progressPct: number;
  status: 'reading' | 'completed';
  updatedAt: number;
}

export interface DbProfileFavoriteBook {
  id: string;
  title: string;
  author: string;
  coverUrl?: string;
  accentHex?: string;
  category: string;
  year: number;
}

export interface DbReaderProfileStats {
  finishedBooks: number;
  inProgressBooks: number;
  totalTrackedBooks: number;
  favoriteBooksCount: number;
  totalPagesRead: number;
  downloadsCount: number;
  likesCount: number;
  globalRank: number | null;
}

export interface DbReaderProfileView {
  userId: string;
  name: string;
  username: string;
  bio: string;
  avatarUrl: string;
  isPublic: boolean;
  isPro: boolean;
  joinedAt: number;
  isOwnProfile?: boolean;
  likedByMe: boolean;
  stats: DbReaderProfileStats;
  readingHistory: DbProfileReadingRecord[];
  favoriteBooks: DbProfileFavoriteBook[];
  achievements: DbProfileAchievement[];
}

export interface DbGlobalReaderRow {
  userId: string;
  name: string;
  username: string;
  bio: string;
  avatarUrl: string;
  isPro: boolean;
  joinedAt: number;
  finishedBooks: number;
  inProgressBooks: number;
  totalPagesRead: number;
  favoriteBooksCount: number;
  downloadsCount: number;
  likesCount: number;
  likedByMe: boolean;
  rank: number;
}

function buildBaseUsername(name: string, email: string): string {
  const source = name.trim() || email.split('@')[0] || 'reader';
  const cleaned = source
    .toLowerCase()
    .replace(/[^a-z0-9._]+/g, '_')
    .replace(/^[._]+|[._]+$/g, '')
    .replace(/[._]{2,}/g, '_')
    .slice(0, 18);
  return cleaned.length >= 3 ? cleaned : `reader_${cleaned || 'user'}`;
}

export async function ensureUserProfile(user: {
  id: string;
  name: string;
  email: string;
}): Promise<{
  userId: string;
  username: string;
  bio: string;
  avatarUrl: string;
  isPublic: boolean;
  downloadsCount: number;
}> {
  await ensureDatabaseSchema();
  const db = getDbClient();

  const existing = await db.execute({
    sql: `SELECT user_id, username, bio, avatar_url, is_public, downloads_count
          FROM user_profiles WHERE user_id = ? LIMIT 1`,
    args: [user.id],
  });
  const row = existing.rows[0];
  if (row) {
    return {
      userId: String(row.user_id),
      username: String(row.username),
      bio: String(row.bio ?? ''),
      avatarUrl: String(row.avatar_url ?? ''),
      isPublic: Number(row.is_public ?? 1) === 1,
      downloadsCount: Math.max(0, Number(row.downloads_count ?? 0)),
    };
  }

  const base = buildBaseUsername(user.name, user.email);
  const now = Date.now();
  let candidate = base;

  for (let attempt = 0; attempt < 8; attempt++) {
    const suffix = attempt === 0 ? '' : `_${Math.floor(100 + Math.random() * 8999)}`;
    candidate = `${base.slice(0, 22 - suffix.length)}${suffix}`;
    try {
      await db.execute({
        sql: `INSERT INTO user_profiles (user_id, username, bio, avatar_url, is_public, downloads_count, updated_at)
              VALUES (?, ?, '', '', 1, 0, ?)`,
        args: [user.id, candidate, now],
      });
      return {
        userId: user.id,
        username: candidate,
        bio: '',
        avatarUrl: '',
        isPublic: true,
        downloadsCount: 0,
      };
    } catch {
      // Username collision or concurrent insert — check if profile was created concurrently
      const retry = await db.execute({
        sql: `SELECT user_id, username, bio, avatar_url, is_public, downloads_count
              FROM user_profiles WHERE user_id = ? LIMIT 1`,
        args: [user.id],
      });
      if (retry.rows[0]) {
        const r = retry.rows[0];
        return {
          userId: String(r.user_id),
          username: String(r.username),
          bio: String(r.bio ?? ''),
          avatarUrl: String(r.avatar_url ?? ''),
          isPublic: Number(r.is_public ?? 1) === 1,
          downloadsCount: Math.max(0, Number(r.downloads_count ?? 0)),
        };
      }
    }
  }

  const fallbackUsername = `reader_${user.id.replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 10)}`;
  await db.execute({
    sql: `INSERT OR IGNORE INTO user_profiles (user_id, username, bio, avatar_url, is_public, downloads_count, updated_at)
          VALUES (?, ?, '', '', 1, 0, ?)`,
    args: [user.id, fallbackUsername, now],
  });
  return {
    userId: user.id,
    username: fallbackUsername,
    bio: '',
    avatarUrl: '',
    isPublic: true,
    downloadsCount: 0,
  };
}

async function ensureAllRegisteredUserProfiles(): Promise<void> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const missing = await db.execute({
    sql: `SELECT u.id, u.name, u.email
          FROM users u
          LEFT JOIN user_profiles up ON up.user_id = u.id
          WHERE up.user_id IS NULL
          LIMIT 200`,
    args: [],
  });
  for (const row of missing.rows) {
    await ensureUserProfile({
      id: String(row.id),
      name: String(row.name || 'Reader'),
      email: String(row.email || ''),
    });
  }
}

export function computeProfileAchievements(stats: {
  finishedBooks: number;
  totalTrackedBooks: number;
  favoriteBooksCount: number;
  totalPagesRead: number;
  downloadsCount: number;
}): DbProfileAchievement[] {
  const defs: Array<{
    id: string;
    title: string;
    description: string;
    category: 'reading' | 'finishing' | 'library' | 'downloads';
    current: number;
    target: number;
  }> = [
    {
      id: 'first-page',
      title: 'First Chapter',
      description: 'Open and start reading your first book on OpenPages.',
      category: 'reading',
      current: stats.totalTrackedBooks,
      target: 1,
    },
    {
      id: 'first-finish',
      title: 'Cover to Cover',
      description: 'Finish reading your first complete book.',
      category: 'finishing',
      current: stats.finishedBooks,
      target: 1,
    },
    {
      id: 'five-finished',
      title: 'Dedicated Reader',
      description: 'Complete 5 full books across any category.',
      category: 'finishing',
      current: stats.finishedBooks,
      target: 5,
    },
    {
      id: 'twenty-finished',
      title: 'Master Scholar',
      description: 'Complete 20 full books to climb the Global Top 100.',
      category: 'finishing',
      current: stats.finishedBooks,
      target: 20,
    },
    {
      id: 'hundred-pages',
      title: 'Page Turner',
      description: 'Read 100 cumulative pages across your reading history.',
      category: 'reading',
      current: stats.totalPagesRead,
      target: 100,
    },
    {
      id: 'thousand-pages',
      title: 'Marathon Reader',
      description: 'Read 1,000 cumulative pages on OpenPages.',
      category: 'reading',
      current: stats.totalPagesRead,
      target: 1000,
    },
    {
      id: 'curator',
      title: 'Library Curator',
      description: 'Save 5 favorite books to your personal library.',
      category: 'library',
      current: stats.favoriteBooksCount,
      target: 5,
    },
    {
      id: 'offline-collector',
      title: 'Offline Collector',
      description: 'Download a book edition locally for offline reading.',
      category: 'downloads',
      current: stats.downloadsCount,
      target: 1,
    },
  ];

  return defs.map((d) => ({
    ...d,
    unlocked: d.current >= d.target,
    current: Math.min(d.current, d.target),
  }));
}

export async function updateUserProfileRecord(
  userId: string,
  updates: {
    name?: string;
    username?: string;
    bio?: string;
    avatarUrl?: string;
    isPublic?: boolean;
  }
): Promise<{ ok: true } | { ok: false; code: 'USERNAME_TAKEN'; error: string }> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const user = await findUserById(userId);
  if (!user) {
    return { ok: false, code: 'USERNAME_TAKEN', error: 'User not found.' };
  }

  const currentProfile = await ensureUserProfile({
    id: user.id,
    name: user.name,
    email: user.email,
  });

  const nextUsername =
    typeof updates.username === 'string' && updates.username.trim()
      ? updates.username.trim().toLowerCase()
      : currentProfile.username;

  if (nextUsername !== currentProfile.username) {
    const conflict = await db.execute({
      sql: `SELECT user_id FROM user_profiles WHERE LOWER(username) = LOWER(?) AND user_id != ? LIMIT 1`,
      args: [nextUsername, userId],
    });
    if (conflict.rows.length > 0) {
      return {
        ok: false,
        code: 'USERNAME_TAKEN',
        error: 'That username is already taken. Please choose another one.',
      };
    }
  }

  const nextBio =
    typeof updates.bio === 'string' ? updates.bio.trim().slice(0, 280) : currentProfile.bio;
  const nextAvatar =
    typeof updates.avatarUrl === 'string' ? updates.avatarUrl : currentProfile.avatarUrl;
  const nextPublic =
    typeof updates.isPublic === 'boolean' ? updates.isPublic : currentProfile.isPublic;
  const now = Date.now();

  if (typeof updates.name === 'string' && updates.name.trim().length >= 2) {
    await db.execute({
      sql: `UPDATE users SET name = ? WHERE id = ?`,
      args: [updates.name.trim().slice(0, 60), userId],
    });
  }

  await db.execute({
    sql: `UPDATE user_profiles
          SET username = ?, bio = ?, avatar_url = ?, is_public = ?, updated_at = ?
          WHERE user_id = ?`,
    args: [nextUsername, nextBio, nextAvatar, nextPublic ? 1 : 0, now, userId],
  });

  return { ok: true };
}

export async function recordUserDownloadCount(
  userId: string,
  options: { increment?: boolean; minCount?: number }
): Promise<number> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const user = await findUserById(userId);
  if (!user) return 0;

  const current = await ensureUserProfile({
    id: user.id,
    name: user.name,
    email: user.email,
  });

  let nextCount = current.downloadsCount;
  if (options.increment) {
    nextCount += 1;
  }
  if (typeof options.minCount === 'number' && Number.isFinite(options.minCount)) {
    nextCount = Math.max(nextCount, Math.max(0, Math.min(5000, Math.round(options.minCount))));
  }

  if (nextCount !== current.downloadsCount) {
    await db.execute({
      sql: `UPDATE user_profiles SET downloads_count = ?, updated_at = ? WHERE user_id = ?`,
      args: [nextCount, Date.now(), userId],
    });
  }
  return nextCount;
}

export async function getGlobalTopReaders(
  limit = 100,
  viewerUserId?: string
): Promise<DbGlobalReaderRow[]> {
  await ensureAllRegisteredUserProfiles();
  const db = getDbClient();
  const safeLimit = Math.min(100, Math.max(1, Math.round(limit)));
  const viewerId = viewerUserId || '';

  const now = Date.now();
  const res = await db.execute({
    sql: `SELECT
            u.id AS user_id,
            u.name AS name,
            u.created_at AS joined_at,
            up.username AS username,
            up.bio AS bio,
            up.avatar_url AS avatar_url,
            up.downloads_count AS downloads_count,
            CASE WHEN sub.plan_tier = 'pro' AND sub.status = 'active' AND sub.expires_at > ? THEN 1 ELSE 0 END AS is_pro,
            COALESCE(rp_stats.finished_books, 0) AS finished_books,
            COALESCE(rp_stats.in_progress_books, 0) AS in_progress_books,
            COALESCE(rp_stats.total_pages_read, 0) AS total_pages_read,
            COALESCE(lib_stats.favorite_count, 0) AS favorite_count,
            COALESCE(like_stats.likes_count, 0) AS likes_count,
            CASE WHEN my_like.liker_user_id IS NOT NULL THEN 1 ELSE 0 END AS liked_by_me
          FROM users u
          INNER JOIN user_profiles up ON up.user_id = u.id
          LEFT JOIN user_subscriptions sub ON sub.user_id = u.id
          LEFT JOIN (
            SELECT
              user_id,
              SUM(CASE WHEN status = 'completed' OR progress_pct >= 98 THEN 1 ELSE 0 END) AS finished_books,
              SUM(CASE WHEN status != 'completed' AND progress_pct < 98 AND total_pages > 1 THEN 1 ELSE 0 END) AS in_progress_books,
              SUM(CASE WHEN total_pages > 1 THEN page_index + 1 ELSE 0 END) AS total_pages_read
            FROM reading_progress
            GROUP BY user_id
          ) rp_stats ON rp_stats.user_id = u.id
          LEFT JOIN (
            SELECT user_id, COUNT(*) AS favorite_count
            FROM user_library
            GROUP BY user_id
          ) lib_stats ON lib_stats.user_id = u.id
          LEFT JOIN (
            SELECT target_user_id, COUNT(*) AS likes_count
            FROM profile_likes
            GROUP BY target_user_id
          ) like_stats ON like_stats.target_user_id = u.id
          LEFT JOIN profile_likes my_like
            ON my_like.target_user_id = u.id AND my_like.liker_user_id = ?
          WHERE up.is_public = 1
          ORDER BY
            COALESCE(rp_stats.finished_books, 0) DESC,
            COALESCE(rp_stats.total_pages_read, 0) DESC,
            COALESCE(lib_stats.favorite_count, 0) DESC,
            u.created_at ASC
          LIMIT ?`,
    args: [now, viewerId, safeLimit],
  });

  return res.rows.map((row, idx) => ({
    userId: String(row.user_id),
    name: String(row.name || 'Reader'),
    username: String(row.username || 'reader'),
    bio: String(row.bio ?? ''),
    avatarUrl: String(row.avatar_url ?? ''),
    isPro: Number(row.is_pro ?? 0) === 1,
    joinedAt: Number(row.joined_at ?? Date.now()),
    finishedBooks: Number(row.finished_books ?? 0),
    inProgressBooks: Number(row.in_progress_books ?? 0),
    totalPagesRead: Number(row.total_pages_read ?? 0),
    favoriteBooksCount: Number(row.favorite_count ?? 0),
    downloadsCount: Number(row.downloads_count ?? 0),
    likesCount: Number(row.likes_count ?? 0),
    likedByMe: Number(row.liked_by_me ?? 0) === 1,
    rank: idx + 1,
  }));
}

export async function searchPublicReaders(
  query: string,
  limit = 30,
  viewerUserId?: string
): Promise<DbGlobalReaderRow[]> {
  const leaderboard = await getGlobalTopReaders(100, viewerUserId);
  const rankMap = new Map<string, number>();
  for (const row of leaderboard) {
    rankMap.set(row.userId, row.rank);
  }

  const trimmed = query.trim().toLowerCase().replace(/^@+/, '');
  if (!trimmed) {
    return leaderboard.slice(0, Math.min(limit, 24));
  }

  const db = getDbClient();
  const safeLimit = Math.min(50, Math.max(1, Math.round(limit)));
  const pattern = `%${trimmed.replace(/[%_]/g, '')}%`;
  const viewerId = viewerUserId || '';

  const now = Date.now();
  const res = await db.execute({
    sql: `SELECT
            u.id AS user_id,
            u.name AS name,
            u.created_at AS joined_at,
            up.username AS username,
            up.bio AS bio,
            up.avatar_url AS avatar_url,
            up.downloads_count AS downloads_count,
            CASE WHEN sub.plan_tier = 'pro' AND sub.status = 'active' AND sub.expires_at > ? THEN 1 ELSE 0 END AS is_pro,
            COALESCE(rp_stats.finished_books, 0) AS finished_books,
            COALESCE(rp_stats.in_progress_books, 0) AS in_progress_books,
            COALESCE(rp_stats.total_pages_read, 0) AS total_pages_read,
            COALESCE(lib_stats.favorite_count, 0) AS favorite_count,
            COALESCE(like_stats.likes_count, 0) AS likes_count,
            CASE WHEN my_like.liker_user_id IS NOT NULL THEN 1 ELSE 0 END AS liked_by_me
          FROM users u
          INNER JOIN user_profiles up ON up.user_id = u.id
          LEFT JOIN user_subscriptions sub ON sub.user_id = u.id
          LEFT JOIN (
            SELECT
              user_id,
              SUM(CASE WHEN status = 'completed' OR progress_pct >= 98 THEN 1 ELSE 0 END) AS finished_books,
              SUM(CASE WHEN status != 'completed' AND progress_pct < 98 AND total_pages > 1 THEN 1 ELSE 0 END) AS in_progress_books,
              SUM(CASE WHEN total_pages > 1 THEN page_index + 1 ELSE 0 END) AS total_pages_read
            FROM reading_progress
            GROUP BY user_id
          ) rp_stats ON rp_stats.user_id = u.id
          LEFT JOIN (
            SELECT user_id, COUNT(*) AS favorite_count
            FROM user_library
            GROUP BY user_id
          ) lib_stats ON lib_stats.user_id = u.id
          LEFT JOIN (
            SELECT target_user_id, COUNT(*) AS likes_count
            FROM profile_likes
            GROUP BY target_user_id
          ) like_stats ON like_stats.target_user_id = u.id
          LEFT JOIN profile_likes my_like
            ON my_like.target_user_id = u.id AND my_like.liker_user_id = ?
          WHERE up.is_public = 1
            AND (LOWER(u.name) LIKE ? OR LOWER(up.username) LIKE ?)
          ORDER BY
            CASE WHEN LOWER(up.username) = ? THEN 0 WHEN LOWER(up.username) LIKE ? THEN 1 ELSE 2 END,
            COALESCE(rp_stats.finished_books, 0) DESC,
            u.created_at ASC
          LIMIT ?`,
    args: [now, viewerId, pattern, pattern, trimmed, `${trimmed}%`, safeLimit],
  });

  return res.rows.map((row) => {
    const uid = String(row.user_id);
    return {
      userId: uid,
      name: String(row.name || 'Reader'),
      username: String(row.username || 'reader'),
      bio: String(row.bio ?? ''),
      avatarUrl: String(row.avatar_url ?? ''),
      isPro: Number(row.is_pro ?? 0) === 1,
      joinedAt: Number(row.joined_at ?? Date.now()),
      finishedBooks: Number(row.finished_books ?? 0),
      inProgressBooks: Number(row.in_progress_books ?? 0),
      totalPagesRead: Number(row.total_pages_read ?? 0),
      favoriteBooksCount: Number(row.favorite_count ?? 0),
      downloadsCount: Number(row.downloads_count ?? 0),
      likesCount: Number(row.likes_count ?? 0),
      likedByMe: Number(row.liked_by_me ?? 0) === 1,
      rank: rankMap.get(uid) ?? 0,
    };
  });
}

export async function getReaderProfileView(
  targetUserId: string,
  viewerUserId: string
): Promise<DbReaderProfileView | { privateProfile: true } | null> {
  await ensureDatabaseSchema();
  const db = getDbClient();

  const user = await findUserById(targetUserId);
  if (!user) return null;

  const profile = await ensureUserProfile({
    id: user.id,
    name: user.name,
    email: user.email,
  });

  const isOwnProfile = targetUserId === viewerUserId;
  if (!profile.isPublic && !isOwnProfile) {
    return { privateProfile: true };
  }

  const [progRes, libRes, likesRes, myLikeRes, leaderboard, entitlements] = await Promise.all([
    db.execute({
      sql: `SELECT book_id, page_index, total_pages, chapter_title, title, author, cover_url, accent_hex, progress_pct, status, updated_at
            FROM reading_progress
            WHERE user_id = ? AND total_pages > 1
            ORDER BY updated_at DESC
            LIMIT 200`,
      args: [targetUserId],
    }),
    db.execute({
      sql: `SELECT book_id, book_json, saved_at
            FROM user_library
            WHERE user_id = ?
            ORDER BY saved_at DESC
            LIMIT 200`,
      args: [targetUserId],
    }),
    db.execute({
      sql: `SELECT COUNT(*) AS cnt FROM profile_likes WHERE target_user_id = ?`,
      args: [targetUserId],
    }),
    db.execute({
      sql: `SELECT 1 AS liked FROM profile_likes WHERE target_user_id = ? AND liker_user_id = ? LIMIT 1`,
      args: [targetUserId, viewerUserId],
    }),
    getGlobalTopReaders(100, viewerUserId),
    getUserEntitlements(targetUserId),
  ]);

  let finishedBooks = 0;
  let inProgressBooks = 0;
  let totalPagesRead = 0;

  const readingHistory: DbProfileReadingRecord[] = [];
  for (const row of progRes.rows) {
    const totalPages = Math.max(1, Number(row.total_pages ?? 1));
    const pageIndex = Math.max(0, Math.min(totalPages - 1, Number(row.page_index ?? 0)));
    const progressPct = Math.min(
      100,
      Math.max(1, Number(row.progress_pct ?? Math.round(((pageIndex + 1) / totalPages) * 100)))
    );
    const isCompleted = String(row.status) === 'completed' || progressPct >= 98;
    if (isCompleted) finishedBooks += 1;
    else inProgressBooks += 1;
    totalPagesRead += pageIndex + 1;

    if (readingHistory.length < 24) {
      readingHistory.push({
        bookId: String(row.book_id),
        title: row.title ? String(row.title) : 'Untitled Book',
        author: row.author ? String(row.author) : 'OpenPages Library',
        coverUrl: row.cover_url ? String(row.cover_url) : undefined,
        accentHex: row.accent_hex ? String(row.accent_hex) : undefined,
        chapterTitle: row.chapter_title ? String(row.chapter_title) : undefined,
        pageIndex,
        totalPages,
        progressPct: isCompleted ? 100 : progressPct,
        status: isCompleted ? 'completed' : 'reading',
        updatedAt: Number(row.updated_at ?? Date.now()),
      });
    }
  }

  const favoriteBooks: DbProfileFavoriteBook[] = [];
  let favoriteBooksCount = 0;
  for (const row of libRes.rows) {
    try {
      const parsed = JSON.parse(String(row.book_json)) as Record<string, unknown>;
      favoriteBooksCount += 1;
      if (favoriteBooks.length < 24) {
        favoriteBooks.push({
          id: String(row.book_id),
          title: typeof parsed.title === 'string' ? parsed.title : 'Saved Book',
          author: typeof parsed.author === 'string' ? parsed.author : 'OpenPages Library',
          coverUrl: typeof parsed.coverUrl === 'string' ? parsed.coverUrl : undefined,
          accentHex: typeof parsed.accentHex === 'string' ? parsed.accentHex : undefined,
          category: typeof parsed.category === 'string' ? parsed.category : 'Classics',
          year: Number(parsed.year) || 2020,
        });
      }
    } catch {
      // Skip malformed entry
    }
  }

  const likesCount = Number(likesRes.rows[0]?.cnt ?? 0);
  const likedByMe = myLikeRes.rows.length > 0;
  const globalRank =
    leaderboard.find((entry) => entry.userId === targetUserId)?.rank ?? null;

  const stats: DbReaderProfileStats = {
    finishedBooks,
    inProgressBooks,
    totalTrackedBooks: finishedBooks + inProgressBooks,
    favoriteBooksCount,
    totalPagesRead,
    downloadsCount: profile.downloadsCount,
    likesCount,
    globalRank,
  };

  return {
    userId: user.id,
    name: user.name,
    username: profile.username,
    bio: profile.bio,
    avatarUrl: profile.avatarUrl,
    isPublic: profile.isPublic,
    isPro: entitlements.isPro,
    joinedAt: user.created_at,
    isOwnProfile,
    likedByMe,
    stats,
    readingHistory,
    favoriteBooks,
    achievements: computeProfileAchievements(stats),
  };
}

export async function toggleReaderProfileLike(
  targetUserId: string,
  likerUserId: string
): Promise<
  | { ok: true; liked: boolean; likesCount: number }
  | { ok: false; status: number; error: string }
> {
  await ensureDatabaseSchema();
  const db = getDbClient();

  if (targetUserId === likerUserId) {
    return {
      ok: false,
      status: 400,
      error: 'You cannot like your own profile.',
    };
  }

  const targetUser = await findUserById(targetUserId);
  if (!targetUser) {
    return { ok: false, status: 404, error: 'Reader profile not found.' };
  }

  const profile = await ensureUserProfile({
    id: targetUser.id,
    name: targetUser.name,
    email: targetUser.email,
  });

  if (!profile.isPublic) {
    return {
      ok: false,
      status: 403,
      error: 'This reader has set their profile to private.',
    };
  }

  const existing = await db.execute({
    sql: `SELECT 1 FROM profile_likes WHERE target_user_id = ? AND liker_user_id = ? LIMIT 1`,
    args: [targetUserId, likerUserId],
  });

  let liked: boolean;
  if (existing.rows.length > 0) {
    await db.execute({
      sql: `DELETE FROM profile_likes WHERE target_user_id = ? AND liker_user_id = ?`,
      args: [targetUserId, likerUserId],
    });
    liked = false;
  } else {
    await db.execute({
      sql: `INSERT OR IGNORE INTO profile_likes (target_user_id, liker_user_id, created_at)
            VALUES (?, ?, ?)`,
      args: [targetUserId, likerUserId, Date.now()],
    });
    liked = true;
  }

  const countRes = await db.execute({
    sql: `SELECT COUNT(*) AS cnt FROM profile_likes WHERE target_user_id = ?`,
    args: [targetUserId],
  });
  const likesCount = Number(countRes.rows[0]?.cnt ?? 0);

  return { ok: true, liked, likesCount };
}

export async function findUserIdByUsername(username: string): Promise<string | null> {
  await ensureAllRegisteredUserProfiles();
  const db = getDbClient();
  const cleaned = username.trim().toLowerCase().replace(/^@+/, '');
  if (!cleaned) return null;
  const res = await db.execute({
    sql: `SELECT user_id FROM user_profiles WHERE LOWER(username) = LOWER(?) LIMIT 1`,
    args: [cleaned],
  });
  return res.rows[0]?.user_id ? String(res.rows[0].user_id) : null;
}

// ---------------------------------------------------------------------------
// Landing Page Reader Reviews (Review Form + Live Marquee)
// ---------------------------------------------------------------------------

export interface DbSiteReview {
  id: string;
  name: string;
  rating: number;
  comment: string;
  createdAt: number;
}

export async function listSiteReviews(limit = 30): Promise<DbSiteReview[]> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const safeLimit = Math.min(60, Math.max(1, Math.round(limit)));

  const res = await db.execute({
    sql: `SELECT id, name, rating, comment, created_at
          FROM site_reviews
          ORDER BY created_at DESC
          LIMIT ?`,
    args: [safeLimit],
  });

  return res.rows.map((row) => ({
    id: String(row.id),
    name: String(row.name || 'Reader'),
    rating: Math.min(5, Math.max(1, Math.round(Number(row.rating ?? 5)))),
    comment: String(row.comment || ''),
    createdAt: Number(row.created_at ?? Date.now()),
  }));
}

export async function createSiteReview(input: {
  id: string;
  name: string;
  rating: number;
  comment: string;
  createdAt?: number;
}): Promise<DbSiteReview> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const createdAt = input.createdAt ?? Date.now();
  const cleanName = input.name.trim().slice(0, 60);
  const cleanRating = Math.min(5, Math.max(1, Math.round(input.rating)));
  const cleanComment = input.comment.trim().slice(0, 320);

  await db.execute({
    sql: `INSERT INTO site_reviews (id, name, rating, comment, created_at)
          VALUES (?, ?, ?, ?, ?)`,
    args: [input.id, cleanName, cleanRating, cleanComment, createdAt],
  });

  return {
    id: input.id,
    name: cleanName,
    rating: cleanRating,
    comment: cleanComment,
    createdAt,
  };
}

export interface DbPublicPlatformStats {
  totalReaders: number;
  totalBooksFinished: number;
  totalBooksDownloaded: number;
}

export async function getPublicPlatformStats(): Promise<DbPublicPlatformStats> {
  await ensureDatabaseSchema();
  const db = getDbClient();

  const [usersRes, finishedRes, downloadsRes] = await Promise.all([
    db.execute({
      sql: `SELECT COUNT(*) AS cnt FROM users`,
      args: [],
    }),
    db.execute({
      sql: `SELECT COUNT(*) AS cnt FROM reading_progress
            WHERE status = 'completed' OR progress_pct >= 98`,
      args: [],
    }),
    db.execute({
      sql: `SELECT COALESCE(SUM(downloads_count), 0) AS total FROM user_profiles`,
      args: [],
    }),
  ]);

  return {
    totalReaders: Math.max(0, Number(usersRes.rows[0]?.cnt ?? 0)),
    totalBooksFinished: Math.max(0, Number(finishedRes.rows[0]?.cnt ?? 0)),
    totalBooksDownloaded: Math.max(0, Number(downloadsRes.rows[0]?.total ?? 0)),
  };
}

// ---------------------------------------------------------------------------
// OpenPages Pro Subscriptions, Chapa Billing Transactions & Download Quota
// ---------------------------------------------------------------------------

export const FREE_WEEKLY_DOWNLOAD_LIMIT = 4;
const ROLLING_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export interface DbUserEntitlements {
  planTier: 'free' | 'pro';
  isPro: boolean;
  billingCycle: 'monthly' | 'yearly' | null;
  proExpiresAt: number | null;
  weeklyDownloadsUsed: number;
  weeklyDownloadLimit: number | null;
  weeklyDownloadsRemaining: number | null;
  weeklyDownloadResetAt: number | null;
  canUseAudiobooks: boolean;
  canUseMultiLanguage: boolean;
}

export interface DbChapaTransaction {
  merchantReference: string;
  chapaReference: string;
  userId: string;
  amount: number;
  currency: string;
  billingCycle: 'monthly' | 'yearly';
  durationDays: number;
  status: 'pending' | 'success' | 'failed';
  checkoutUrl: string;
  createdAt: number;
  verifiedAt: number;
}

export async function getUserEntitlements(
  userId: string
): Promise<DbUserEntitlements> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const now = Date.now();
  const weekStart = now - ROLLING_WEEK_MS;

  const [subRes, dlRes] = await Promise.all([
    db.execute({
      sql: `SELECT plan_tier, status, billing_cycle, expires_at
            FROM user_subscriptions
            WHERE user_id = ?
            LIMIT 1`,
      args: [userId],
    }),
    db.execute({
      sql: `SELECT created_at
            FROM user_download_events
            WHERE user_id = ? AND created_at >= ?
            ORDER BY created_at DESC`,
      args: [userId, weekStart],
    }),
  ]);

  const subRow = subRes.rows[0];
  const expiresAt = subRow ? Number(subRow.expires_at ?? 0) : 0;
  const isPro = Boolean(
    subRow &&
      String(subRow.plan_tier) === 'pro' &&
      String(subRow.status) === 'active' &&
      expiresAt > now
  );
  const billingCycle: 'monthly' | 'yearly' | null = isPro
    ? String(subRow?.billing_cycle) === 'yearly'
      ? 'yearly'
      : 'monthly'
    : null;

  const downloadTimestamps = dlRes.rows
    .map((row) => Number(row.created_at ?? 0))
    .filter((ts) => Number.isFinite(ts) && ts > 0);
  const weeklyDownloadsUsed = downloadTimestamps.length;
  const weeklyDownloadLimit = isPro ? null : FREE_WEEKLY_DOWNLOAD_LIMIT;
  const weeklyDownloadsRemaining = isPro
    ? null
    : Math.max(0, FREE_WEEKLY_DOWNLOAD_LIMIT - weeklyDownloadsUsed);

  let weeklyDownloadResetAt: number | null = null;
  if (!isPro && weeklyDownloadsUsed > 0) {
    // When at/over the free weekly limit, the limit lifts as soon as the 4th newest
    // download ages past the 7-day rolling window (bringing active count below 4).
    const thresholdIdx =
      weeklyDownloadsUsed >= FREE_WEEKLY_DOWNLOAD_LIMIT
        ? FREE_WEEKLY_DOWNLOAD_LIMIT - 1
        : downloadTimestamps.length - 1;
    const thresholdCreatedAt = downloadTimestamps[thresholdIdx];
    if (Number.isFinite(thresholdCreatedAt) && thresholdCreatedAt > 0) {
      weeklyDownloadResetAt = thresholdCreatedAt + ROLLING_WEEK_MS;
    }
  }

  if (
    !isPro &&
    weeklyDownloadsRemaining === 0 &&
    weeklyDownloadResetAt &&
    weeklyDownloadResetAt > now
  ) {
    await db.execute({
      sql: `INSERT INTO download_limit_notifications (
              user_id, hit_at, lift_at, notified_at, updated_at
            )
            VALUES (?, ?, ?, 0, ?)
            ON CONFLICT(user_id) DO UPDATE SET
              hit_at = CASE
                WHEN download_limit_notifications.lift_at != excluded.lift_at THEN excluded.hit_at
                ELSE download_limit_notifications.hit_at
              END,
              lift_at = excluded.lift_at,
              notified_at = CASE
                WHEN download_limit_notifications.lift_at != excluded.lift_at THEN 0
                ELSE download_limit_notifications.notified_at
              END,
              updated_at = excluded.updated_at`,
      args: [userId, now, weeklyDownloadResetAt, now],
    });
  }

  return {
    planTier: isPro ? 'pro' : 'free',
    isPro,
    billingCycle,
    proExpiresAt: isPro ? expiresAt : null,
    weeklyDownloadsUsed,
    weeklyDownloadLimit,
    weeklyDownloadsRemaining,
    weeklyDownloadResetAt,
    canUseAudiobooks: isPro,
    canUseMultiLanguage: isPro,
  };
}

export interface DbDownloadLimitLiftCandidate {
  userId: string;
  email: string;
  name: string;
  liftAt: number;
}

export async function upsertDownloadLimitNotification(
  userId: string,
  liftAt: number,
  hitAt: number = Date.now()
): Promise<void> {
  if (!Number.isFinite(liftAt) || liftAt <= 0) return;
  await ensureDatabaseSchema();
  const db = getDbClient();
  const now = Date.now();
  await db.execute({
    sql: `INSERT INTO download_limit_notifications (
            user_id, hit_at, lift_at, notified_at, updated_at
          )
          VALUES (?, ?, ?, 0, ?)
          ON CONFLICT(user_id) DO UPDATE SET
            hit_at = CASE
              WHEN download_limit_notifications.lift_at != excluded.lift_at THEN excluded.hit_at
              ELSE download_limit_notifications.hit_at
            END,
            lift_at = excluded.lift_at,
            notified_at = CASE
              WHEN download_limit_notifications.lift_at != excluded.lift_at THEN 0
              ELSE download_limit_notifications.notified_at
            END,
            updated_at = excluded.updated_at`,
    args: [userId, hitAt, liftAt, now],
  });
}

export async function findDueDownloadLimitLiftCandidates(
  now: number = Date.now()
): Promise<DbDownloadLimitLiftCandidate[]> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const res = await db.execute({
    sql: `SELECT n.user_id, u.email, u.name, n.lift_at
          FROM download_limit_notifications n
          INNER JOIN users u ON u.id = n.user_id
          WHERE n.notified_at = 0
            AND n.lift_at > 0
            AND n.lift_at <= ?
            AND LOWER(u.email) != ?
            AND NOT EXISTS (
              SELECT 1
              FROM user_subscriptions s
              WHERE s.user_id = n.user_id
                AND s.plan_tier = 'pro'
                AND s.status = 'active'
                AND s.expires_at > ?
            )
          ORDER BY n.lift_at ASC
          LIMIT 100`,
    args: [now, BUILTIN_PRO_ACCOUNT_EMAIL, now],
  });

  return res.rows.map((row) => ({
    userId: String(row.user_id),
    email: String(row.email || '').trim().toLowerCase(),
    name: String(row.name || 'Reader'),
    liftAt: Number(row.lift_at ?? 0),
  }));
}

export async function markDownloadLimitLiftNotified(
  userId: string,
  notifiedAt: number = Date.now()
): Promise<void> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  await db.execute({
    sql: `UPDATE download_limit_notifications
          SET notified_at = ?, updated_at = ?
          WHERE user_id = ?`,
    args: [notifiedAt, notifiedAt, userId],
  });
}

export async function createPendingChapaTransaction(input: {
  merchantReference: string;
  chapaReference?: string;
  userId: string;
  amount: number;
  currency: string;
  billingCycle?: 'monthly' | 'yearly';
  durationDays?: number;
  checkoutUrl: string;
}): Promise<void> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const now = Date.now();
  const billingCycle: 'monthly' | 'yearly' =
    input.billingCycle === 'yearly' ? 'yearly' : 'monthly';
  const durationDays =
    typeof input.durationDays === 'number' && input.durationDays > 0
      ? Math.round(input.durationDays)
      : billingCycle === 'yearly'
      ? 365
      : 30;

  await db.execute({
    sql: `INSERT INTO chapa_transactions (
            merchant_reference, chapa_reference, user_id, amount, currency,
            billing_cycle, duration_days, status, checkout_url, created_at, verified_at
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, 0)
          ON CONFLICT(merchant_reference) DO UPDATE SET
            chapa_reference = excluded.chapa_reference,
            billing_cycle = excluded.billing_cycle,
            duration_days = excluded.duration_days,
            checkout_url = excluded.checkout_url`,
    args: [
      input.merchantReference,
      input.chapaReference || '',
      input.userId,
      input.amount,
      input.currency.toUpperCase(),
      billingCycle,
      durationDays,
      input.checkoutUrl,
      now,
    ],
  });
}

export async function findChapaTransaction(
  reference: string
): Promise<DbChapaTransaction | null> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const cleaned = reference.trim();
  if (!cleaned) return null;

  const res = await db.execute({
    sql: `SELECT merchant_reference, chapa_reference, user_id, amount, currency,
                 billing_cycle, duration_days, status, checkout_url, created_at, verified_at
          FROM chapa_transactions
          WHERE merchant_reference = ? OR chapa_reference = ?
          LIMIT 1`,
    args: [cleaned, cleaned],
  });

  const row = res.rows[0];
  if (!row) return null;

  const statusRaw = String(row.status || 'pending');
  const status: 'pending' | 'success' | 'failed' =
    statusRaw === 'success' || statusRaw === 'failed' ? statusRaw : 'pending';
  const billingCycle: 'monthly' | 'yearly' =
    String(row.billing_cycle || 'monthly') === 'yearly' ? 'yearly' : 'monthly';
  const rawDuration = Number(row.duration_days ?? 0);
  const durationDays =
    Number.isFinite(rawDuration) && rawDuration > 0
      ? Math.round(rawDuration)
      : billingCycle === 'yearly'
      ? 365
      : 30;

  return {
    merchantReference: String(row.merchant_reference),
    chapaReference: String(row.chapa_reference ?? ''),
    userId: String(row.user_id),
    amount: Number(row.amount ?? 0),
    currency: String(row.currency || 'ETB').toUpperCase(),
    billingCycle,
    durationDays,
    status,
    checkoutUrl: String(row.checkout_url ?? ''),
    createdAt: Number(row.created_at ?? 0),
    verifiedAt: Number(row.verified_at ?? 0),
  };
}

export async function markChapaTransactionStatus(input: {
  merchantReference: string;
  status: 'pending' | 'success' | 'failed';
  chapaReference?: string;
}): Promise<void> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const verifiedAt = input.status === 'success' ? Date.now() : 0;

  await db.execute({
    sql: `UPDATE chapa_transactions
          SET status = ?,
              chapa_reference = CASE WHEN ? != '' THEN ? ELSE chapa_reference END,
              verified_at = CASE WHEN ? > 0 THEN ? ELSE verified_at END
          WHERE merchant_reference = ?`,
    args: [
      input.status,
      input.chapaReference || '',
      input.chapaReference || '',
      verifiedAt,
      verifiedAt,
      input.merchantReference,
    ],
  });
}

export async function activateUserProSubscription(input: {
  userId: string;
  merchantReference: string;
  chapaReference?: string;
  amountPaid: number;
  currency: string;
  billingCycle?: 'monthly' | 'yearly';
  durationDays?: number;
}): Promise<DbUserEntitlements> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const now = Date.now();
  const billingCycle: 'monthly' | 'yearly' =
    input.billingCycle === 'yearly' ? 'yearly' : 'monthly';
  const durationDays =
    typeof input.durationDays === 'number' && input.durationDays > 0
      ? Math.round(input.durationDays)
      : billingCycle === 'yearly'
      ? 365
      : 30;
  const durationMs = durationDays * 24 * 60 * 60 * 1000;

  const existing = await db.execute({
    sql: `SELECT expires_at FROM user_subscriptions WHERE user_id = ? LIMIT 1`,
    args: [input.userId],
  });
  const currentExpiry = Number(existing.rows[0]?.expires_at ?? 0);
  const baseStart = currentExpiry > now ? currentExpiry : now;
  const nextExpiry = baseStart + durationMs;

  await db.execute({
    sql: `INSERT INTO user_subscriptions (
            user_id, plan_tier, status, billing_cycle, chapa_reference, merchant_reference,
            amount_paid, currency, started_at, expires_at, updated_at
          )
          VALUES (?, 'pro', 'active', ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET
            plan_tier = 'pro',
            status = 'active',
            billing_cycle = excluded.billing_cycle,
            chapa_reference = excluded.chapa_reference,
            merchant_reference = excluded.merchant_reference,
            amount_paid = excluded.amount_paid,
            currency = excluded.currency,
            expires_at = excluded.expires_at,
            updated_at = excluded.updated_at`,
    args: [
      input.userId,
      billingCycle,
      input.chapaReference || '',
      input.merchantReference,
      input.amountPaid,
      input.currency.toUpperCase(),
      now,
      nextExpiry,
      now,
    ],
  });

  await db.execute({
    sql: `DELETE FROM download_limit_notifications WHERE user_id = ?`,
    args: [input.userId],
  });

  return getUserEntitlements(input.userId);
}

export async function recordDownloadEventWithQuota(
  userId: string,
  bookId: string
): Promise<{
  allowed: boolean;
  downloadsCount: number;
  entitlements: DbUserEntitlements;
}> {
  await ensureDatabaseSchema();
  const db = getDbClient();

  const currentEntitlements = await getUserEntitlements(userId);
  if (
    !currentEntitlements.isPro &&
    currentEntitlements.weeklyDownloadsUsed >= FREE_WEEKLY_DOWNLOAD_LIMIT
  ) {
    const user = await findUserById(userId);
    const profile = user
      ? await ensureUserProfile({ id: user.id, name: user.name, email: user.email })
      : null;
    return {
      allowed: false,
      downloadsCount: profile?.downloadsCount ?? 0,
      entitlements: currentEntitlements,
    };
  }

  const eventId = `dl_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  await db.execute({
    sql: `INSERT INTO user_download_events (id, user_id, book_id, created_at)
          VALUES (?, ?, ?, ?)`,
    args: [eventId, userId, bookId.slice(0, 120), Date.now()],
  });

  const downloadsCount = await recordUserDownloadCount(userId, { increment: true });
  const updatedEntitlements = await getUserEntitlements(userId);

  return {
    allowed: true,
    downloadsCount,
    entitlements: updatedEntitlements,
  };
}

// ---------------------------------------------------------------------------
// Book Comments & Reader Notes
// ---------------------------------------------------------------------------

export interface DbBookComment {
  id: string;
  bookId: string;
  authorName: string;
  authorUsername: string;
  authorAvatarUrl: string;
  authorIsPro: boolean;
  body: string;
  rating: number | null;
  isMine: boolean;
  createdAt: number;
}

function mapBookCommentRow(
  row: Record<string, unknown>,
  viewerUserId?: string | null
): DbBookComment {
  const now = Date.now();
  const planTier = String(row.plan_tier || 'free');
  const subStatus = String(row.sub_status || 'inactive');
  const expiresAt = Number(row.expires_at ?? 0);
  const authorIsPro =
    planTier === 'pro' && subStatus === 'active' && expiresAt > now;
  const isPublicProfile =
    row.is_public === undefined || row.is_public === null
      ? true
      : Number(row.is_public) === 1;
  const rawRating = row.rating !== null && row.rating !== undefined ? Number(row.rating) : NaN;
  const rating =
    Number.isInteger(rawRating) && rawRating >= 1 && rawRating <= 5
      ? rawRating
      : null;

  return {
    id: String(row.id),
    bookId: String(row.book_id),
    authorName: String(row.user_name || 'OpenPages Reader'),
    authorUsername: isPublicProfile ? String(row.username || '') : '',
    authorAvatarUrl: String(row.avatar_url || ''),
    authorIsPro,
    body: String(row.body || ''),
    rating,
    isMine: Boolean(viewerUserId && String(row.user_id) === viewerUserId),
    createdAt: Number(row.created_at ?? now),
  };
}

export async function listBookComments(
  bookId: string,
  viewerUserId?: string | null,
  limit = 60
): Promise<{ comments: DbBookComment[]; totalCount: number }> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const cleanBookId = bookId.trim().slice(0, 160);
  if (!cleanBookId) {
    return { comments: [], totalCount: 0 };
  }
  const safeLimit = Math.min(100, Math.max(1, Math.round(limit)));

  const [rowsRes, countRes] = await Promise.all([
    db.execute({
      sql: `SELECT
              c.id, c.book_id, c.user_id, c.body, c.rating, c.created_at,
              u.name AS user_name,
              p.username, p.avatar_url, p.is_public,
              s.plan_tier, s.status AS sub_status, s.expires_at
            FROM book_comments c
            LEFT JOIN users u ON u.id = c.user_id
            LEFT JOIN user_profiles p ON p.user_id = c.user_id
            LEFT JOIN user_subscriptions s ON s.user_id = c.user_id
            WHERE c.book_id = ?
            ORDER BY c.created_at DESC
            LIMIT ?`,
      args: [cleanBookId, safeLimit],
    }),
    db.execute({
      sql: `SELECT COUNT(*) AS cnt FROM book_comments WHERE book_id = ?`,
      args: [cleanBookId],
    }),
  ]);

  const comments = rowsRes.rows.map((row) =>
    mapBookCommentRow(row as Record<string, unknown>, viewerUserId)
  );
  const totalCount = Math.max(comments.length, Number(countRes.rows[0]?.cnt ?? 0));

  return { comments, totalCount };
}

export async function createBookComment(input: {
  id: string;
  bookId: string;
  userId: string;
  body: string;
  rating?: number | null;
  createdAt?: number;
}): Promise<DbBookComment> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const now = input.createdAt ?? Date.now();
  const cleanBookId = input.bookId.trim().slice(0, 160);
  const cleanBody = input.body.trim().slice(0, 800);
  const rating =
    typeof input.rating === 'number' &&
    Number.isInteger(input.rating) &&
    input.rating >= 1 &&
    input.rating <= 5
      ? input.rating
      : null;

  await db.execute({
    sql: `INSERT INTO book_comments (id, book_id, user_id, body, rating, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
    args: [input.id, cleanBookId, input.userId, cleanBody, rating, now, now],
  });

  const res = await db.execute({
    sql: `SELECT
            c.id, c.book_id, c.user_id, c.body, c.rating, c.created_at,
            u.name AS user_name,
            p.username, p.avatar_url, p.is_public,
            s.plan_tier, s.status AS sub_status, s.expires_at
          FROM book_comments c
          LEFT JOIN users u ON u.id = c.user_id
          LEFT JOIN user_profiles p ON p.user_id = c.user_id
          LEFT JOIN user_subscriptions s ON s.user_id = c.user_id
          WHERE c.id = ?
          LIMIT 1`,
    args: [input.id],
  });

  const row = res.rows[0];
  if (!row) {
    return {
      id: input.id,
      bookId: cleanBookId,
      authorName: 'OpenPages Reader',
      authorUsername: '',
      authorAvatarUrl: '',
      authorIsPro: false,
      body: cleanBody,
      rating,
      isMine: true,
      createdAt: now,
    };
  }

  return mapBookCommentRow(row as Record<string, unknown>, input.userId);
}

export async function deleteBookComment(
  bookId: string,
  commentId: string,
  userId: string
): Promise<boolean> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const cleanBookId = bookId.trim().slice(0, 160);
  const cleanCommentId = commentId.trim().slice(0, 120);
  if (!cleanBookId || !cleanCommentId) return false;

  const existing = await db.execute({
    sql: `SELECT id FROM book_comments WHERE id = ? AND book_id = ? AND user_id = ? LIMIT 1`,
    args: [cleanCommentId, cleanBookId, userId],
  });
  if (existing.rows.length === 0) return false;

  await db.execute({
    sql: `DELETE FROM book_comments WHERE id = ? AND book_id = ? AND user_id = ?`,
    args: [cleanCommentId, cleanBookId, userId],
  });
  return true;
}

// ---------------------------------------------------------------------------
// Book & Reader Translations Cache (Backed by Turso DB)
// ---------------------------------------------------------------------------

export interface DbBookTranslation {
  bookId: string;
  targetLang: string;
  title: string;
  subtitle: string;
  description: string;
  firstSentence: string;
  excerpts: Array<{ text: string; comment?: string }>;
  sourceLang: string;
  createdAt: number;
  updatedAt: number;
}

export async function listCachedBookTranslationLanguages(
  bookId: string
): Promise<string[]> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const cleanBookId = bookId.trim().slice(0, 160);
  if (!cleanBookId) return [];
  const res = await db.execute({
    sql: `SELECT target_lang FROM book_translations WHERE book_id = ? ORDER BY updated_at DESC`,
    args: [cleanBookId],
  });
  return res.rows
    .map((r) => String(r.target_lang || '').trim())
    .filter(Boolean);
}

export async function getBookTranslationFromDb(
  bookId: string,
  targetLang: string
): Promise<DbBookTranslation | null> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const cleanBookId = bookId.trim().slice(0, 160);
  const cleanLang = targetLang.trim().toLowerCase().slice(0, 16);
  if (!cleanBookId || !cleanLang) return null;

  const res = await db.execute({
    sql: `SELECT book_id, target_lang, title, subtitle, description, first_sentence,
                 excerpts_json, source_lang, created_at, updated_at
          FROM book_translations
          WHERE book_id = ? AND target_lang = ?
          LIMIT 1`,
    args: [cleanBookId, cleanLang],
  });

  const row = res.rows[0];
  if (!row) return null;

  let excerpts: Array<{ text: string; comment?: string }> = [];
  try {
    const parsed = JSON.parse(String(row.excerpts_json || '[]'));
    if (Array.isArray(parsed)) {
      excerpts = parsed
        .filter((item): item is { text: string; comment?: string } =>
          Boolean(item && typeof item === 'object' && typeof item.text === 'string')
        )
        .map((item) => ({
          text: item.text,
          comment: typeof item.comment === 'string' ? item.comment : undefined,
        }));
    }
  } catch {
    excerpts = [];
  }

  return {
    bookId: String(row.book_id),
    targetLang: String(row.target_lang),
    title: String(row.title || ''),
    subtitle: String(row.subtitle || ''),
    description: String(row.description || ''),
    firstSentence: String(row.first_sentence || ''),
    excerpts,
    sourceLang: String(row.source_lang || 'eng'),
    createdAt: Number(row.created_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
  };
}

export async function upsertBookTranslationInDb(input: {
  bookId: string;
  targetLang: string;
  title: string;
  subtitle: string;
  description: string;
  firstSentence: string;
  excerpts: Array<{ text: string; comment?: string }>;
  sourceLang?: string;
}): Promise<DbBookTranslation> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const now = Date.now();
  const cleanBookId = input.bookId.trim().slice(0, 160);
  const cleanLang = input.targetLang.trim().toLowerCase().slice(0, 16);
  const sourceLang = (input.sourceLang || 'eng').trim().toLowerCase().slice(0, 16);

  await db.execute({
    sql: `INSERT INTO book_translations (
            book_id, target_lang, title, subtitle, description,
            first_sentence, excerpts_json, source_lang, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(book_id, target_lang) DO UPDATE SET
            title = excluded.title,
            subtitle = excluded.subtitle,
            description = excluded.description,
            first_sentence = excluded.first_sentence,
            excerpts_json = excluded.excerpts_json,
            source_lang = excluded.source_lang,
            updated_at = excluded.updated_at`,
    args: [
      cleanBookId,
      cleanLang,
      input.title.slice(0, 400),
      input.subtitle.slice(0, 500),
      input.description.slice(0, 8000),
      input.firstSentence.slice(0, 2000),
      JSON.stringify(input.excerpts.slice(0, 6)),
      sourceLang,
      now,
      now,
    ],
  });

  return {
    bookId: cleanBookId,
    targetLang: cleanLang,
    title: input.title,
    subtitle: input.subtitle,
    description: input.description,
    firstSentence: input.firstSentence,
    excerpts: input.excerpts,
    sourceLang,
    createdAt: now,
    updatedAt: now,
  };
}

export async function getPassageTranslationFromDb(
  bookId: string,
  targetLang: string,
  textHash: string
): Promise<string[] | null> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  const res = await db.execute({
    sql: `SELECT blocks_json
          FROM book_passage_translations
          WHERE book_id = ? AND target_lang = ? AND text_hash = ?
          LIMIT 1`,
    args: [
      bookId.trim().slice(0, 160),
      targetLang.trim().toLowerCase().slice(0, 16),
      textHash.trim().slice(0, 64),
    ],
  });
  const row = res.rows[0];
  if (!row) return null;
  try {
    const parsed = JSON.parse(String(row.blocks_json || '[]'));
    if (Array.isArray(parsed) && parsed.every((x) => typeof x === 'string')) {
      return parsed;
    }
  } catch {
    // Ignore malformed cache
  }
  return null;
}

export async function savePassageTranslationInDb(
  bookId: string,
  targetLang: string,
  textHash: string,
  translatedBlocks: string[]
): Promise<void> {
  await ensureDatabaseSchema();
  const db = getDbClient();
  await db.execute({
    sql: `INSERT INTO book_passage_translations (
            book_id, target_lang, text_hash, blocks_json, created_at
          ) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(book_id, target_lang, text_hash) DO UPDATE SET
            blocks_json = excluded.blocks_json`,
    args: [
      bookId.trim().slice(0, 160),
      targetLang.trim().toLowerCase().slice(0, 16),
      textHash.trim().slice(0, 64),
      JSON.stringify(translatedBlocks),
      Date.now(),
    ],
  });
}





