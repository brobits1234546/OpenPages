import type { CatalogBook } from '../data/books';
import type { SignedInUser } from '../components/Header';
import type { SavedReadingState } from './archiveReaderApi';
import type { DashboardTheme } from '../constants/themes';

export interface UserPreferencesPayload {
  dashTheme: DashboardTheme;
  readerFont: 'literata' | 'merriweather' | 'lora' | 'georgia';
  fontScale: 'Standard' | 'Editorial' | 'Large';
  audioSpeed: '1.0x' | '1.25x' | '1.5x';
  dailyPageGoal: number;
  readingRemindersEnabled?: boolean;
}

export interface SearchHistoryEntryPayload {
  query: string;
  normalized: string;
  subjects: string[];
  authors: string[];
  count: number;
  lastSearchedAt: number;
}

export type ProBillingCycle = 'monthly' | 'yearly';

export interface UserEntitlements {
  planTier: 'free' | 'pro';
  isPro: boolean;
  billingCycle?: ProBillingCycle | null;
  proExpiresAt: number | null;
  weeklyDownloadsUsed: number;
  weeklyDownloadLimit: number | null;
  weeklyDownloadsRemaining: number | null;
  weeklyDownloadResetAt?: number | null;
  canUseAudiobooks: boolean;
  canUseMultiLanguage: boolean;
}

export const DEFAULT_FREE_ENTITLEMENTS: UserEntitlements = {
  planTier: 'free',
  isPro: false,
  billingCycle: null,
  proExpiresAt: null,
  weeklyDownloadsUsed: 0,
  weeklyDownloadLimit: 4,
  weeklyDownloadsRemaining: 4,
  weeklyDownloadResetAt: null,
  canUseAudiobooks: false,
  canUseMultiLanguage: false,
};

export interface DownloadLimitLiftInfo {
  resetAt: number;
  remainingMs: number;
  isLifted: boolean;
  dateTimeLabel: string;
  countdownLabel: string;
  summaryText: string;
}

export function getDownloadLimitLiftInfo(
  resetAt?: number | null,
  nowMs: number = Date.now()
): DownloadLimitLiftInfo | null {
  if (typeof resetAt !== 'number' || !Number.isFinite(resetAt) || resetAt <= 0) {
    return null;
  }

  const remainingMs = Math.max(0, resetAt - nowMs);
  const isLifted = remainingMs <= 0;

  const resetDate = new Date(resetAt);
  const nowDate = new Date(nowMs);
  const showYear = resetDate.getFullYear() !== nowDate.getFullYear();

  const dateTimeLabel = resetDate.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(showYear ? { year: 'numeric' } : {}),
    hour: 'numeric',
    minute: '2-digit',
  });

  let countdownLabel = 'now';
  if (!isLifted) {
    const totalSeconds = Math.ceil(remainingMs / 1000);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    if (days > 0) {
      countdownLabel = `in ${days}d ${hours}h ${minutes}m`;
    } else if (hours > 0) {
      countdownLabel = `in ${hours}h ${minutes}m`;
    } else if (minutes > 0) {
      countdownLabel = `in ${minutes}m ${seconds}s`;
    } else {
      countdownLabel = `in ${seconds}s`;
    }
  }

  const summaryText = isLifted
    ? 'Your download limit has lifted — refresh to continue.'
    : `Limit will be lifted off at ${dateTimeLabel} (${countdownLabel})`;

  return {
    resetAt,
    remainingMs,
    isLifted,
    dateTimeLabel,
    countdownLabel,
    summaryText,
  };
}

export interface UserDataBundle {
  savedBookIds: string[];
  savedBooks: CatalogBook[];
  readingProgress: Record<string, SavedReadingState>;
  preferences: UserPreferencesPayload;
  searchHistory?: SearchHistoryEntryPayload[];
  entitlements?: UserEntitlements;
}

export interface HealthStatus {
  ok: boolean;
  dbMode: 'turso' | 'local';
  emailConfigured: boolean;
  workosConfigured?: boolean;
  chapaConfigured?: boolean;
  chapaMode?: 'test' | 'live' | 'unconfigured';
  supportEmail: string;
}

// Keep session Bearer token strictly in memory (never localStorage/sessionStorage)
let memoryAuthToken: string | null = null;

export function setMemoryAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function hasMemoryAuthToken(): boolean {
  return Boolean(memoryAuthToken);
}

async function apiFetch<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'OpenPages');
  if (memoryAuthToken) {
    headers.set('Authorization', `Bearer ${memoryAuthToken}`);
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const errMsg =
      typeof data.error === 'string'
        ? data.error
        : res.status === 404
        ? 'API server route not found (404). Make sure the app is running with the Node backend (npm start) rather than static-only hosting.'
        : `Request failed (${res.status})`;
    const err = new Error(errMsg) as Error & {
      code?: string;
      status?: number;
      entitlements?: UserEntitlements;
    };
    if (typeof data.code === 'string') err.code = data.code;
    if (data.entitlements && typeof data.entitlements === 'object') {
      err.entitlements = data.entitlements as UserEntitlements;
    }
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export async function getServerHealth(): Promise<HealthStatus> {
  return apiFetch<HealthStatus>('/api/health', { method: 'GET' });
}

export async function restoreAuthSession(): Promise<{
  user: SignedInUser;
  token: string;
  entitlements?: UserEntitlements | null;
} | null> {
  try {
    const res = await apiFetch<{
      user: SignedInUser;
      token: string;
      entitlements?: UserEntitlements | null;
    }>('/api/auth/me', { method: 'GET', cache: 'no-store' });
    if (res?.token && res?.user) {
      setMemoryAuthToken(res.token);
      return res;
    }
    return null;
  } catch {
    setMemoryAuthToken(null);
    return null;
  }
}

export async function loginWithPassword(payload: {
  email: string;
  password: string;
  rememberMe: boolean;
}): Promise<{
  token: string;
  user: SignedInUser;
  entitlements?: UserEntitlements | null;
}> {
  const res = await apiFetch<{
    token: string;
    user: SignedInUser;
    entitlements?: UserEntitlements | null;
  }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (res.token) {
    setMemoryAuthToken(res.token);
  }
  return res;
}

export async function getWorkosAuthUrl(payload: {
  provider: 'Google' | 'Microsoft';
  rememberMe: boolean;
  flow?: 'redirect' | 'tab';
}): Promise<{ url: string; redirectUri?: string }> {
  const params = new URLSearchParams({
    provider: payload.provider.toLowerCase(),
    rememberMe: payload.rememberMe ? 'true' : 'false',
    flow: payload.flow === 'tab' ? 'tab' : 'redirect',
  });
  return apiFetch<{ url: string; redirectUri?: string }>(
    `/api/auth/workos/url?${params.toString()}`,
    { method: 'GET', cache: 'no-store' }
  );
}

export async function requestEmailOtp(payload: {
  mode: 'signup' | 'reset';
  email: string;
  password?: string;
  name?: string;
}): Promise<{
  challengeId: string;
  email: string;
  expiresInSeconds: number;
}> {
  return apiFetch('/api/auth/request-otp', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function verifyEmailOtp(payload: {
  challengeId: string;
  email: string;
  code: string;
  rememberMe: boolean;
}): Promise<{ token: string; user: SignedInUser }> {
  const res = await apiFetch<{ token: string; user: SignedInUser }>(
    '/api/auth/verify-otp',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
  if (res.token) {
    setMemoryAuthToken(res.token);
  }
  return res;
}

export async function resetPasswordWithOtp(payload: {
  challengeId: string;
  email: string;
  code: string;
  newPassword: string;
}): Promise<{ ok: boolean }> {
  return apiFetch('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function logoutServerSession(): Promise<void> {
  const tokenToRevoke = memoryAuthToken;
  setMemoryAuthToken(null);
  try {
    const headers: Record<string, string> = {
      'X-Requested-With': 'OpenPages',
    };
    if (tokenToRevoke) {
      headers.Authorization = `Bearer ${tokenToRevoke}`;
    }
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 2500);
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers,
      credentials: 'include',
      keepalive: true,
      signal: controller.signal,
    });
    window.clearTimeout(timeoutId);
  } catch {
    // Ignore logout network timeout/error after clearing token locally
  }
}

export async function fetchUserLibraryData(): Promise<UserDataBundle> {
  return apiFetch<UserDataBundle>('/api/user/data', { method: 'GET' });
}

export async function syncSaveBookToDb(book: CatalogBook): Promise<void> {
  if (!memoryAuthToken) return;
  await apiFetch(`/api/user/library/${encodeURIComponent(book.id)}`, {
    method: 'PUT',
    body: JSON.stringify({
      id: book.id,
      title: book.title,
      author: book.author,
      coverUrl: book.coverUrl,
      accentHex: book.accentHex,
      category: book.category,
      year: book.year,
      pages: book.pages,
      audioDuration: book.audioDuration,
      accessLabel: book.accessLabel,
      formats: book.formats,
      synopsis: book.synopsis,
      excerpt: book.excerpt,
      workKey: book.workKey,
      iaIds: book.iaIds,
      subjects: book.subjects,
      openLibraryUrl: book.openLibraryUrl,
      rating: book.rating,
    }),
  });
}

export async function syncRemoveBookFromDb(bookId: string): Promise<void> {
  if (!memoryAuthToken) return;
  await apiFetch(`/api/user/library/${encodeURIComponent(bookId)}`, {
    method: 'DELETE',
  });
}

export async function syncReadingProgressToDb(
  bookId: string,
  state: SavedReadingState
): Promise<void> {
  if (!memoryAuthToken) return;
  await apiFetch(`/api/user/progress/${encodeURIComponent(bookId)}`, {
    method: 'PUT',
    body: JSON.stringify(state),
  });
}

export async function syncRemoveReadingProgressFromDb(
  bookId: string
): Promise<void> {
  if (!memoryAuthToken) return;
  await apiFetch(`/api/user/progress/${encodeURIComponent(bookId)}`, {
    method: 'DELETE',
  });
}

export async function syncClearReadingProgressInDb(): Promise<void> {
  if (!memoryAuthToken) return;
  await apiFetch('/api/user/progress', { method: 'DELETE' });
}

export async function syncUserPreferencesToDb(
  prefs: UserPreferencesPayload
): Promise<void> {
  if (!memoryAuthToken) return;
  await apiFetch('/api/user/preferences', {
    method: 'PUT',
    body: JSON.stringify(prefs),
  });
}

export async function sendReadingReminderNow(): Promise<{
  ok: boolean;
  sentTo: string;
  bookCount: number;
}> {
  return apiFetch('/api/user/reminders/send-now', {
    method: 'POST',
  });
}

export async function syncRecordSearchToDb(payload: {
  query: string;
  subjects: string[];
  authors: string[];
  lastSearchedAt: number;
}): Promise<void> {
  if (!memoryAuthToken) return;
  await apiFetch('/api/user/searches', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function syncDeleteSearchFromDb(normalized: string): Promise<void> {
  if (!memoryAuthToken) return;
  await apiFetch(`/api/user/searches/${encodeURIComponent(normalized)}`, {
    method: 'DELETE',
  });
}

export async function syncClearSearchesInDb(): Promise<void> {
  if (!memoryAuthToken) return;
  await apiFetch('/api/user/searches', { method: 'DELETE' });
}

export async function sendSupportMessage(payload: {
  name: string;
  email: string;
  subject: string;
  message: string;
}): Promise<{ ok: boolean; supportEmail: string }> {
  return apiFetch('/api/support', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// ---------------------------------------------------------------------------
// Profile, Achievements, Global Reader Search & Top 100 Ranking
// ---------------------------------------------------------------------------

export interface ProfileAchievement {
  id: string;
  title: string;
  description: string;
  category: 'reading' | 'finishing' | 'library' | 'downloads';
  unlocked: boolean;
  current: number;
  target: number;
}

export interface ProfileReadingRecord {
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

export interface ProfileFavoriteBook {
  id: string;
  title: string;
  author: string;
  coverUrl?: string;
  accentHex?: string;
  category: string;
  year: number;
}

export interface ReaderProfileStats {
  finishedBooks: number;
  inProgressBooks: number;
  totalTrackedBooks: number;
  favoriteBooksCount: number;
  totalPagesRead: number;
  downloadsCount: number;
  likesCount: number;
  globalRank: number | null;
}

export interface ReaderProfileView {
  userId: string;
  name: string;
  username: string;
  bio: string;
  avatarUrl: string;
  isPublic: boolean;
  isPro?: boolean;
  joinedAt: number;
  isOwnProfile?: boolean;
  likedByMe: boolean;
  stats: ReaderProfileStats;
  readingHistory: ProfileReadingRecord[];
  favoriteBooks: ProfileFavoriteBook[];
  achievements: ProfileAchievement[];
}

export interface GlobalReaderRow {
  userId: string;
  name: string;
  username: string;
  bio: string;
  avatarUrl: string;
  isPro?: boolean;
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

export async function fetchMyProfile(): Promise<ReaderProfileView> {
  const res = await apiFetch<{ profile: ReaderProfileView }>('/api/user/profile', {
    method: 'GET',
  });
  return res.profile;
}

export async function updateMyProfile(payload: {
  name?: string;
  username?: string;
  bio?: string;
  avatarUrl?: string;
  isPublic?: boolean;
}): Promise<ReaderProfileView> {
  const res = await apiFetch<{ ok: boolean; profile: ReaderProfileView }>(
    '/api/user/profile',
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    }
  );
  return res.profile;
}

export async function syncDownloadCountToDb(payload: {
  increment?: boolean;
  minCount?: number;
  bookId?: string;
}): Promise<{ downloadsCount: number; entitlements?: UserEntitlements }> {
  if (!memoryAuthToken) return { downloadsCount: 0 };
  const res = await apiFetch<{
    ok: boolean;
    downloadsCount: number;
    entitlements?: UserEntitlements;
  }>('/api/user/downloads-record', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return {
    downloadsCount: res.downloadsCount,
    entitlements: res.entitlements,
  };
}

export interface EntitlementsResponse {
  entitlements: UserEntitlements;
  chapa: {
    configured: boolean;
    mode: 'test' | 'live' | 'unconfigured';
  };
  pricing: {
    usd: number;
    etb: number;
    durationDays: number;
    monthly?: {
      usd: number;
      etb: number;
      durationDays: number;
    };
    yearly?: {
      usd: number;
      etb: number;
      regularUsd: number;
      regularEtb: number;
      discountPct: number;
      durationDays: number;
    };
  };
}

export async function fetchUserEntitlements(): Promise<EntitlementsResponse> {
  return apiFetch<EntitlementsResponse>('/api/user/entitlements', {
    method: 'GET',
    cache: 'no-store',
  });
}

export interface ChapaInitResponse {
  ok: boolean;
  merchantReference: string;
  checkoutUrl: string;
  amount: number;
  currency: 'ETB' | 'USD';
  billingCycle: ProBillingCycle;
  durationDays: number;
  mode: 'test' | 'live';
}

export async function initializeChapaProCheckout(
  currency: 'ETB' | 'USD' = 'ETB',
  billingCycle: ProBillingCycle = 'monthly'
): Promise<ChapaInitResponse> {
  return apiFetch<ChapaInitResponse>('/api/billing/chapa/initialize', {
    method: 'POST',
    body: JSON.stringify({ currency, billingCycle }),
  });
}

export interface ChapaVerifyResponse {
  ok: boolean;
  verified: boolean;
  status: 'success' | 'pending' | 'failed';
  message?: string;
  entitlements?: UserEntitlements;
}

export async function verifyChapaProPayment(
  reference: string
): Promise<ChapaVerifyResponse> {
  return apiFetch<ChapaVerifyResponse>(
    `/api/billing/chapa/verify/${encodeURIComponent(reference.trim())}`,
    {
      method: 'GET',
      cache: 'no-store',
    }
  );
}

export async function searchGlobalReaders(query: string): Promise<GlobalReaderRow[]> {
  const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
  const res = await apiFetch<{ readers: GlobalReaderRow[] }>(
    `/api/global/readers${qs}`,
    { method: 'GET' }
  );
  return res.readers || [];
}

export async function fetchGlobalLeaderboard(): Promise<{
  leaderboard: GlobalReaderRow[];
  myRank: number | null;
  myFinishedBooks: number;
  myIsPublic: boolean;
  myUsername: string;
}> {
  return apiFetch('/api/global/leaderboard', { method: 'GET' });
}

export async function fetchPublicReaderProfile(
  username: string
): Promise<ReaderProfileView> {
  const res = await apiFetch<{ profile: ReaderProfileView }>(
    `/api/global/readers/${encodeURIComponent(username.trim())}`,
    { method: 'GET' }
  );
  return res.profile;
}

export async function toggleReaderLike(username: string): Promise<{
  ok: boolean;
  liked: boolean;
  likesCount: number;
}> {
  return apiFetch(`/api/global/readers/${encodeURIComponent(username.trim())}/like`, {
    method: 'POST',
  });
}

export interface BookCommentItem {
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

export async function fetchBookComments(bookId: string): Promise<{
  comments: BookCommentItem[];
  totalCount: number;
}> {
  return apiFetch<{ comments: BookCommentItem[]; totalCount: number }>(
    `/api/books/${encodeURIComponent(bookId.trim())}/comments`,
    { method: 'GET', cache: 'no-store' }
  );
}

export async function postBookComment(
  bookId: string,
  body: string,
  rating?: number | null
): Promise<BookCommentItem> {
  const res = await apiFetch<{ ok: boolean; comment: BookCommentItem }>(
    `/api/books/${encodeURIComponent(bookId.trim())}/comments`,
    {
      method: 'POST',
      body: JSON.stringify({
        body,
        rating: typeof rating === 'number' ? rating : null,
      }),
    }
  );
  return res.comment;
}

export async function deleteBookComment(
  bookId: string,
  commentId: string
): Promise<void> {
  await apiFetch<{ ok: boolean }>(
    `/api/books/${encodeURIComponent(bookId.trim())}/comments/${encodeURIComponent(
      commentId.trim()
    )}`,
    { method: 'DELETE' }
  );
}

export interface BookTranslationData {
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

export async function fetchBookTranslationsMeta(
  bookId: string,
  lang?: string
): Promise<{
  cachedLanguages: string[];
  translation?: BookTranslationData | null;
}> {
  const qs = lang ? `?lang=${encodeURIComponent(lang.trim().toLowerCase())}` : '';
  return apiFetch<{
    cachedLanguages: string[];
    translation?: BookTranslationData | null;
  }>(`/api/books/${encodeURIComponent(bookId.trim())}/translations${qs}`, {
    method: 'GET',
    cache: 'no-store',
  });
}

export async function translateBookDetails(
  bookId: string,
  payload: {
    targetLang: string;
    title: string;
    subtitle?: string;
    description: string;
    firstSentence?: string;
    excerpts?: Array<{ text: string; comment?: string }>;
  }
): Promise<{
  ok: boolean;
  fromCache: boolean;
  translation: BookTranslationData;
}> {
  return apiFetch<{
    ok: boolean;
    fromCache: boolean;
    translation: BookTranslationData;
  }>(`/api/books/${encodeURIComponent(bookId.trim())}/translate`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function translateBookPageBlocks(
  bookId: string,
  targetLang: string,
  blocks: string[]
): Promise<{
  ok: boolean;
  fromCache: boolean;
  blocks: string[];
}> {
  return apiFetch<{
    ok: boolean;
    fromCache: boolean;
    blocks: string[];
  }>(`/api/books/${encodeURIComponent(bookId.trim())}/translate-page`, {
    method: 'POST',
    body: JSON.stringify({ targetLang, blocks }),
  });
}
