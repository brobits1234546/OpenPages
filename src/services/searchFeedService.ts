import type { BookCategory, CatalogBook } from '../data/books';
import {
  syncClearSearchesInDb,
  syncDeleteSearchFromDb,
  syncRecordSearchToDb,
  type SearchHistoryEntryPayload,
} from './userApi';

export interface ReaderSearchRecord {
  query: string;
  normalized: string;
  subjects: string[];
  authors: string[];
  count: number;
  lastSearchedAt: number;
}

const STORAGE_PREFIX = 'openpages_reader_searches_v1:';
const MAX_LOCAL_SEARCHES = 20;

const NOISY_SUBJECT_PATTERNS = [
  'accessible book',
  'protected daisy',
  'in library',
  'overdrive',
  'lending library',
  'large type',
  'large print',
  'internet archive',
  'open library',
  'nyt:',
  'new york times',
  'fiction, general',
  'nonfiction, general',
  'general',
  'english language',
  'translations',
  'juvenile',
  'books and reading',
  'electronic books',
  'audiobooks',
  'bestsellers',
  'criticism and interpretation',
];

type SearchListener = (records: ReaderSearchRecord[]) => void;
const listenersByUser = new Map<string, Set<SearchListener>>();

function storageKeyFor(userId: string): string {
  return `${STORAGE_PREFIX}${userId || 'guest'}`;
}

export function normalizeSearchQuery(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

function cleanSubjectLabel(raw: string): string {
  return raw
    .split('--')[0]
    .replace(/\([^)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isCleanSubject(subject: string): boolean {
  const s = subject.trim().toLowerCase();
  if (s.length < 3 || s.length > 38) return false;
  if (/^\d+$/.test(s)) return false;
  if (s === 'fiction' || s === 'nonfiction' || s === 'english' || s === 'books') {
    return false;
  }
  return !NOISY_SUBJECT_PATTERNS.some((noise) => s.includes(noise));
}

function extractSignalsFromBooks(books: CatalogBook[] = []): {
  subjects: string[];
  authors: string[];
} {
  const subjectFreq = new Map<string, number>();
  const authorFreq = new Map<string, number>();

  for (const book of books.slice(0, 10)) {
    let addedSubjectForBook = false;
    for (const sub of book.subjects ?? []) {
      const clean = cleanSubjectLabel(sub);
      if (!isCleanSubject(clean)) continue;
      const normalizedKey = clean.toLowerCase();
      // Preserve best casing while counting frequency cleanly
      const existingKey = Array.from(subjectFreq.keys()).find(
        (k) => k.toLowerCase() === normalizedKey
      );
      const mapKey = existingKey ?? clean;
      subjectFreq.set(mapKey, (subjectFreq.get(mapKey) ?? 0) + 2);
      addedSubjectForBook = true;
    }
    if (!addedSubjectForBook && book.category) {
      subjectFreq.set(book.category, (subjectFreq.get(book.category) ?? 0) + 1);
    }
    const author = book.author?.trim();
    if (
      author &&
      author.toLowerCase() !== 'featured author' &&
      author.toLowerCase() !== 'unknown' &&
      author.length >= 3
    ) {
      authorFreq.set(author, (authorFreq.get(author) ?? 0) + 1);
    }
  }

  const subjects = [...subjectFreq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([sub]) => sub);

  const authors = [...authorFreq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([author]) => author);

  return { subjects, authors };
}

function readRecords(userId: string): ReaderSearchRecord[] {
  try {
    const raw = window.localStorage.getItem(storageKeyFor(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ReaderSearchRecord[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item) =>
          item &&
          typeof item.query === 'string' &&
          typeof item.normalized === 'string' &&
          item.normalized.length >= 2
      )
      .sort((a, b) => b.lastSearchedAt - a.lastSearchedAt)
      .slice(0, MAX_LOCAL_SEARCHES);
  } catch {
    return [];
  }
}

function writeRecords(userId: string, records: ReaderSearchRecord[]): void {
  const sorted = [...records]
    .sort((a, b) => b.lastSearchedAt - a.lastSearchedAt)
    .slice(0, MAX_LOCAL_SEARCHES);
  try {
    window.localStorage.setItem(storageKeyFor(userId), JSON.stringify(sorted));
  } catch {
    // Ignore localStorage quota failures
  }
  const listeners = listenersByUser.get(userId);
  if (listeners) {
    for (const cb of listeners) {
      cb(sorted);
    }
  }
}

export function getReaderSearchHistory(userId: string): ReaderSearchRecord[] {
  return readRecords(userId);
}

export function subscribeReaderSearches(
  userId: string,
  listener: SearchListener
): () => void {
  let set = listenersByUser.get(userId);
  if (!set) {
    set = new Set();
    listenersByUser.set(userId, set);
  }
  set.add(listener);
  listener(readRecords(userId));
  return () => {
    set?.delete(listener);
  };
}

export function recordReaderSearch(
  userId: string,
  rawQuery: string,
  matchedBooks?: CatalogBook[]
): ReaderSearchRecord[] {
  const cleanQuery = normalizeSearchQuery(rawQuery);
  const normalized = cleanQuery.toLowerCase();
  if (normalized.length < 2) {
    return readRecords(userId);
  }

  const now = Date.now();
  const { subjects, authors } = extractSignalsFromBooks(matchedBooks);
  const existing = readRecords(userId);

  // Coalesce incremental typing prefixes saved within the last 8 seconds (e.g. "atom" -> "atomic habits")
  const filtered = existing.filter((item) => {
    if (item.normalized === normalized) return true;
    const isRecentPrefix =
      now - item.lastSearchedAt < 8000 &&
      (normalized.startsWith(item.normalized) || item.normalized.startsWith(normalized)) &&
      item.normalized.length < normalized.length;
    if (isRecentPrefix) {
      void syncDeleteSearchFromDb(item.normalized).catch(() => {});
      return false;
    }
    return true;
  });

  const prevIdx = filtered.findIndex((item) => item.normalized === normalized);
  const prev = prevIdx >= 0 ? filtered[prevIdx] : undefined;

  const mergedSubjects = Array.from(
    new Set([...subjects, ...(prev?.subjects ?? [])])
  ).slice(0, 6);
  const mergedAuthors = Array.from(
    new Set([...authors, ...(prev?.authors ?? [])])
  ).slice(0, 3);

  const nextRecord: ReaderSearchRecord = {
    query: cleanQuery,
    normalized,
    subjects: mergedSubjects,
    authors: mergedAuthors,
    count: (prev?.count ?? 0) + 1,
    lastSearchedAt: now,
  };

  const nextList = [
    nextRecord,
    ...filtered.filter((item) => item.normalized !== normalized),
  ].slice(0, MAX_LOCAL_SEARCHES);

  writeRecords(userId, nextList);

  void syncRecordSearchToDb({
    query: nextRecord.query,
    subjects: nextRecord.subjects,
    authors: nextRecord.authors,
    lastSearchedAt: nextRecord.lastSearchedAt,
  }).catch(() => {});

  return nextList;
}

export function removeReaderSearch(
  userId: string,
  normalizedQuery: string
): ReaderSearchRecord[] {
  const norm = normalizedQuery.trim().toLowerCase();
  const next = readRecords(userId).filter((item) => item.normalized !== norm);
  writeRecords(userId, next);
  void syncDeleteSearchFromDb(norm).catch(() => {});
  return next;
}

export function clearReaderSearchHistory(userId: string): void {
  writeRecords(userId, []);
  void syncClearSearchesInDb().catch(() => {});
}

export function hydrateReaderSearchesFromServer(
  userId: string,
  serverEntries: SearchHistoryEntryPayload[] | undefined
): void {
  if (!serverEntries || serverEntries.length === 0) return;
  const local = readRecords(userId);
  const mergedMap = new Map<string, ReaderSearchRecord>();

  for (const item of serverEntries) {
    if (!item.normalized || item.normalized.length < 2) continue;
    mergedMap.set(item.normalized, {
      query: item.query,
      normalized: item.normalized,
      subjects: Array.isArray(item.subjects) ? item.subjects : [],
      authors: Array.isArray(item.authors) ? item.authors : [],
      count: Math.max(1, item.count || 1),
      lastSearchedAt: Number(item.lastSearchedAt) || Date.now(),
    });
  }

  for (const item of local) {
    const existing = mergedMap.get(item.normalized);
    if (!existing || item.lastSearchedAt > existing.lastSearchedAt) {
      mergedMap.set(item.normalized, {
        ...item,
        count: Math.max(item.count, existing?.count ?? 1),
        subjects:
          item.subjects.length > 0 ? item.subjects : existing?.subjects ?? [],
        authors:
          item.authors.length > 0 ? item.authors : existing?.authors ?? [],
      });
    }
  }

  writeRecords(userId, [...mergedMap.values()]);
}

export interface SearchFeedProfile {
  queries: string[];
  subjects: string[];
  authors: string[];
  preferredCategories: BookCategory[];
}

export function buildSearchFeedProfile(
  records: ReaderSearchRecord[],
  savedBooks: CatalogBook[] = [],
  readingHistoryBooks: CatalogBook[] = []
): SearchFeedProfile {
  const sortedByRecency = [...records].sort(
    (a, b) => b.lastSearchedAt - a.lastSearchedAt
  );

  // Prioritize latest search query first, then blend top repeated/recent searches
  const queries: string[] = [];
  const seenQuery = new Set<string>();
  for (const rec of sortedByRecency) {
    if (seenQuery.has(rec.normalized)) continue;
    seenQuery.add(rec.normalized);
    queries.push(rec.query);
    if (queries.length >= 6) break;
  }

  const subjectScores = new Map<string, number>();
  const authorScores = new Map<string, number>();

  sortedByRecency.slice(0, 8).forEach((rec, idx) => {
    const recencyWeight = Math.max(1, 8 - idx) * Math.min(3, rec.count);
    for (const sub of rec.subjects) {
      subjectScores.set(sub, (subjectScores.get(sub) ?? 0) + recencyWeight);
    }
    for (const author of rec.authors) {
      authorScores.set(author, (authorScores.get(author) ?? 0) + recencyWeight);
    }
  });

  // Gently blend categories/authors from saved/reading books only as secondary support
  const catScores = new Map<BookCategory, number>();
  for (const book of [...savedBooks, ...readingHistoryBooks].slice(0, 12)) {
    if (book.category) {
      catScores.set(book.category, (catScores.get(book.category) ?? 0) + 1);
    }
  }

  const subjects = [...subjectScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([s]) => s);

  const authors = [...authorScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([a]) => a);

  const preferredCategories = [...catScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([c]) => c);

  return { queries, subjects, authors, preferredCategories };
}
