import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient, type Client } from '@libsql/client';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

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
      ],
      'write'
    );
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

export interface DbUserPreferences {
  dashTheme: 'dark' | 'light';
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
    dashTheme: prefRow?.dash_theme === 'dark' ? 'dark' : 'light',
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

  return { savedBookIds, savedBooks, readingProgress, preferences, searchHistory };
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
