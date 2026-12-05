import type { CatalogBook } from '../data/books';
import {
  fetchArchiveItemFiles,
  type ArchiveMetadataFile,
} from './archiveReaderApi';
import { getCachedMeta, setCachedMeta } from './readerCache';

export interface AudiobookTrack {
  id: string;
  bookId: string;
  bookTitle: string;
  bookAuthor: string;
  bookCoverUrl?: string;
  bookAccentHex: string;
  trackNumber: number;
  title: string;
  durationSeconds: number;
  streamUrl: string;
  sourceType: 'mp3';
  archiveIdentifier?: string;
}

export interface AudiobookFetchResult {
  tracks: AudiobookTrack[];
  sourceType: 'mp3';
  sourceLabel: string;
  archiveIdentifier?: string;
  unavailableMessage?: string;
}

interface ArchiveAudioDoc {
  identifier?: string;
  title?: string | string[];
  creator?: string | string[];
  downloads?: number;
  collection?: string | string[];
  language?: string | string[];
  subject?: string | string[];
}

interface ArchiveAudioSearchResponse {
  response?: {
    docs?: ArchiveAudioDoc[];
  };
}

const ARCHIVE_SEARCH_URL = 'https://archive.org/advancedsearch.php';
const ARCHIVE_DOWNLOAD_BASE = 'https://archive.org/download';
const UNAVAILABLE_MESSAGE = 'Audiobook is not available at this time.';

const audioLookupCache = new Map<string, AudiobookFetchResult>();
const inFlightAudioLookup = new Map<string, Promise<AudiobookFetchResult>>();

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'that',
  'this',
  'into',
  'your',
  'how',
  'why',
  'are',
  'you',
  'our',
  'about',
  'book',
  'novel',
  'edition',
]);

function sanitizeIdentifier(id: string): string {
  return id.replace(/[^a-zA-Z0-9._-]/g, '');
}

function normalizeQueryText(raw: string): string {
  return raw
    .replace(/[:;!?()[\]"'*,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripSubtitle(title: string): string {
  const beforeColon = title.split(':')[0] ?? title;
  const beforeDash = beforeColon.split(' - ')[0] ?? beforeColon;
  const beforeParen = beforeDash.split('(')[0] ?? beforeDash;
  return normalizeQueryText(beforeParen);
}

function stripLeadingArticle(title: string): string {
  return title.replace(/^(the|a|an)\s+/i, '').trim();
}

function extractSignificantWords(raw: string): string[] {
  return normalizeQueryText(raw)
    .toLowerCase()
    .split(' ')
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
}

function extractAuthorSurname(author: string): string {
  const firstAuthor = author.split(/[,&;/]/)[0] ?? author;
  const clean = normalizeQueryText(firstAuthor);
  const parts = clean.split(' ').filter(Boolean);
  return parts[parts.length - 1] ?? clean;
}

function normalizeDocString(val?: string | string[]): string {
  if (!val) return '';
  return Array.isArray(val) ? val.join(' ') : val;
}

function normalizeCollectionList(val?: string | string[]): string[] {
  if (!val) return [];
  return Array.isArray(val)
    ? val.map((v) => v.toLowerCase())
    : [val.toLowerCase()];
}

function isFilePublic(file: ArchiveMetadataFile): boolean {
  return file.private !== 'true' && file.private !== true;
}

function parseDurationToSeconds(raw?: string): number {
  if (!raw) return 0;
  const trimmed = raw.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    return Math.max(0, Math.round(Number(trimmed)));
  }
  const parts = trimmed.split(':').map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 2) {
    return parts[0] * 60 + Math.round(parts[1]);
  }
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + Math.round(parts[2]);
  }
  return 0;
}

function cleanTrackTitle(file: ArchiveMetadataFile, index: number): string {
  if (file.title && file.title.trim().length > 1) {
    return file.title.trim();
  }
  const baseName = (file.name ?? '')
    .split('/')
    .pop()
    ?.replace(/(_64kb|_128kb|_vbr)?\.(mp3|m4b|m4a|ogg)$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!baseName) return `Chapter ${index + 1}`;
  return baseName;
}

function isAudiobookCollection(cols: string[]): boolean {
  return cols.some(
    (c) =>
      c.includes('librivox') ||
      c === 'audio_bookspoetry' ||
      c.includes('audiobook') ||
      c.includes('audio_literature')
  );
}

function scoreAudioCandidate(
  doc: ArchiveAudioDoc,
  targetTitle: string,
  targetAuthor: string
): number {
  const rawTitle = normalizeQueryText(normalizeDocString(doc.title)).toLowerCase();
  const rawCreator = normalizeQueryText(normalizeDocString(doc.creator)).toLowerCase();
  const rawSubject = normalizeQueryText(normalizeDocString(doc.subject)).toLowerCase();
  const cleanTarget = stripSubtitle(targetTitle).toLowerCase();
  const shortTarget = stripLeadingArticle(cleanTarget);
  const surname = extractAuthorSurname(targetAuthor).toLowerCase();
  const cols = normalizeCollectionList(doc.collection);

  if (!rawTitle) return -100;

  let score = 0;

  // Title matching
  const targetWords = extractSignificantWords(shortTarget || cleanTarget);
  const matchedWords = targetWords.filter((w) => rawTitle.includes(w)).length;
  const wordCoverage =
    targetWords.length > 0 ? matchedWords / targetWords.length : 0;

  if (
    rawTitle === cleanTarget ||
    rawTitle === shortTarget ||
    rawTitle.startsWith(`${cleanTarget} `) ||
    rawTitle.startsWith(`${shortTarget} `)
  ) {
    score += 95;
  } else if (
    (cleanTarget.length >= 4 && rawTitle.includes(cleanTarget)) ||
    (shortTarget.length >= 4 && rawTitle.includes(shortTarget))
  ) {
    score += 76;
  } else if (wordCoverage >= 0.75) {
    score += Math.round(wordCoverage * 58);
  } else if (wordCoverage >= 0.5) {
    score += Math.round(wordCoverage * 34);
  } else {
    // Weak title overlap is likely an unrelated item
    return -50;
  }

  // Author verification
  const hasRealAuthor =
    surname.length > 2 &&
    !['unknown', 'anonymous', 'various', 'author', 'editors'].includes(surname);
  const authorMatched =
    hasRealAuthor &&
    (rawCreator.includes(surname) ||
      rawTitle.includes(surname) ||
      rawSubject.includes(surname));

  if (authorMatched) {
    score += 42;
  } else if (
    hasRealAuthor &&
    rawCreator.length > 2 &&
    !rawCreator.includes('librivox') &&
    !rawCreator.includes('various') &&
    !rawCreator.includes('internet archive')
  ) {
    // Creator is explicitly a different person
    score -= 36;
  }

  // Audiobook collection & format signals
  if (cols.some((c) => c.includes('librivox'))) {
    score += 40;
  } else if (isAudiobookCollection(cols)) {
    score += 28;
  }

  if (
    rawTitle.includes('audiobook') ||
    rawTitle.includes('audio book') ||
    rawTitle.includes('unabridged') ||
    rawSubject.includes('audiobook') ||
    rawSubject.includes('librivox')
  ) {
    score += 18;
  }

  // Penalize non-audiobook chatter / summaries / music
  if (
    /\b(podcast|interview|trailer|review|commentary|summary|remix|soundtrack|ost|karaoke)\b/i.test(
      rawTitle
    )
  ) {
    score -= 55;
  }
  if (cols.some((c) => c.includes('etree') || c.includes('audio_music'))) {
    score -= 60;
  }

  // Prefer English audio when language metadata is present
  const lang = normalizeDocString(doc.language).toLowerCase();
  if (lang && (lang.includes('eng') || lang.includes('english'))) {
    score += 16;
  } else if (lang && !lang.includes('eng') && !lang.includes('english')) {
    score -= 48;
  }

  const downloads = Number(doc.downloads ?? 0);
  if (downloads > 0) {
    score += Math.min(26, Math.round(Math.log10(downloads + 1) * 5.5));
  }

  return score;
}

async function runArchiveAudioQuery(
  query: string,
  rows = 10,
  signal?: AbortSignal
): Promise<ArchiveAudioDoc[]> {
  const params = new URLSearchParams();
  params.set('q', query);
  params.append('fl[]', 'identifier');
  params.append('fl[]', 'title');
  params.append('fl[]', 'creator');
  params.append('fl[]', 'downloads');
  params.append('fl[]', 'collection');
  params.append('fl[]', 'language');
  params.append('fl[]', 'subject');
  params.append('sort[]', 'downloads desc');
  params.set('rows', String(rows));
  params.set('page', '1');
  params.set('output', 'json');

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 8500);
  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      globalThis.clearTimeout(timer);
      throw new DOMException('Aborted', 'AbortError');
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const res = await fetch(`${ARCHIVE_SEARCH_URL}?${params.toString()}`, {
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as ArchiveAudioSearchResponse;
    return data.response?.docs ?? [];
  } catch {
    return [];
  } finally {
    globalThis.clearTimeout(timer);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}

function selectCleanAudioFiles(files: ArchiveMetadataFile[]): ArchiveMetadataFile[] {
  const publicAudioFiles = files.filter((f) => {
    if (!f.name || !isFilePublic(f)) return false;
    const lower = f.name.toLowerCase();
    if (lower.includes('_sample') || lower.includes('__macosx')) return false;
    return (
      lower.endsWith('.mp3') ||
      lower.endsWith('.m4b') ||
      lower.endsWith('.m4a') ||
      lower.endsWith('.ogg')
    );
  });

  if (publicAudioFiles.length === 0) return [];

  const mp3Files = publicAudioFiles.filter((f) =>
    (f.name ?? '').toLowerCase().endsWith('.mp3')
  );

  let chosen: ArchiveMetadataFile[] = [];

  if (mp3Files.length > 0) {
    const originalOrVbr = mp3Files.filter((f) => {
      const lower = (f.name ?? '').toLowerCase();
      return !lower.endsWith('_64kb.mp3') && !lower.endsWith('_128kb.mp3');
    });
    const mp3_128 = mp3Files.filter((f) =>
      (f.name ?? '').toLowerCase().endsWith('_128kb.mp3')
    );
    const mp3_64 = mp3Files.filter((f) =>
      (f.name ?? '').toLowerCase().endsWith('_64kb.mp3')
    );

    // Pick the cleanest complete non-duplicated MP3 tier
    chosen = mp3_128;
    if (originalOrVbr.length > chosen.length) {
      chosen = originalOrVbr;
    }
    if (chosen.length === 0 && mp3_64.length > 0) {
      chosen = mp3_64;
    } else if (mp3_64.length > chosen.length && chosen.length <= 1) {
      chosen = mp3_64;
    }
  } else {
    // Fallback to browser-playable m4a/m4b/ogg if no MP3 derivative exists
    const m4Files = publicAudioFiles.filter((f) => {
      const lower = (f.name ?? '').toLowerCase();
      return lower.endsWith('.m4b') || lower.endsWith('.m4a');
    });
    const oggFiles = publicAudioFiles.filter((f) =>
      (f.name ?? '').toLowerCase().endsWith('.ogg')
    );
    chosen = m4Files.length > 0 ? m4Files : oggFiles;
  }

  return chosen.sort((a, b) => {
    const trackA = Number(a.track?.split('/')[0] ?? NaN);
    const trackB = Number(b.track?.split('/')[0] ?? NaN);
    if (!Number.isNaN(trackA) && !Number.isNaN(trackB) && trackA !== trackB) {
      return trackA - trackB;
    }
    return (a.name ?? '').localeCompare(b.name ?? '', undefined, {
      numeric: true,
      sensitivity: 'base',
    });
  });
}

async function inspectIdentifierForAudioTracks(
  identifier: string,
  book: CatalogBook,
  signal?: AbortSignal
): Promise<AudiobookTrack[]> {
  const safeId = sanitizeIdentifier(identifier);
  if (!safeId) return [];

  const files = await fetchArchiveItemFiles(safeId, signal, 7500);
  if (!files || files.length === 0) return [];

  const chosenFiles = selectCleanAudioFiles(files);
  if (chosenFiles.length === 0) return [];

  const encodedId = encodeURIComponent(safeId);
  return chosenFiles.slice(0, 80).map((file, idx) => {
    const encodedName = (file.name ?? '')
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
    return {
      id: `${book.id}-ia-${safeId}-${idx}`,
      bookId: book.id,
      bookTitle: book.title,
      bookAuthor: book.author,
      bookCoverUrl: book.coverUrl,
      bookAccentHex: book.accentHex,
      trackNumber: idx + 1,
      title: cleanTrackTitle(file, idx),
      durationSeconds: parseDurationToSeconds(file.length) || 600,
      streamUrl: `${ARCHIVE_DOWNLOAD_BASE}/${encodedId}/${encodedName}`,
      sourceType: 'mp3',
      archiveIdentifier: safeId,
    };
  });
}

/**
 * Search Archive.org's real audiobook catalog (LibriVox, Audio Books & Poetry, and public audio recordings).
 * Never falls back to synthetic browser TTS — returns empty tracks with an unavailable notice if not found.
 */
export async function fetchAudiobookForBook(
  book: CatalogBook,
  signal?: AbortSignal
): Promise<AudiobookFetchResult> {
  const cacheKey = `audio::archive-v2::${book.id}::${book.title.toLowerCase()}`;
  const cached = audioLookupCache.get(cacheKey);
  if (cached) return cached;

  const existing = inFlightAudioLookup.get(cacheKey);
  if (existing) return existing;

  const task = (async (): Promise<AudiobookFetchResult> => {
    const idbCached = await getCachedMeta<AudiobookFetchResult>(cacheKey);
    if (
      idbCached &&
      idbCached.tracks.length > 0 &&
      idbCached.tracks.every((t) => t.sourceType === 'mp3' && Boolean(t.streamUrl))
    ) {
      audioLookupCache.set(cacheKey, idbCached);
      return idbCached;
    }

    const baseTitle = stripSubtitle(book.title);
    const shortTitle = stripLeadingArticle(baseTitle);
    const surname = extractAuthorSurname(book.author);
    const hasAuthor =
      surname.length > 2 &&
      !['unknown', 'anonymous', 'various', 'author', 'editors'].includes(
        surname.toLowerCase()
      );

    const publicAudioBase =
      'mediatype:(audio) AND NOT collection:(inlibrary) AND NOT collection:(printdisabled)';
    const audiobookCols =
      '(collection:(librivoxaudio) OR collection:(audio_bookspoetry))';

    const queries: string[] = [];
    if (baseTitle && hasAuthor) {
      queries.push(
        `title:("${baseTitle}") AND creator:(${surname}) AND ${publicAudioBase} AND ${audiobookCols}`
      );
      queries.push(
        `title:("${baseTitle}") AND creator:(${surname}) AND ${publicAudioBase}`
      );
    }
    if (baseTitle) {
      queries.push(
        `title:("${baseTitle}") AND ${publicAudioBase} AND ${audiobookCols}`
      );
      queries.push(
        `title:("${baseTitle}") AND (audiobook OR librivox OR unabridged OR "audio book") AND ${publicAudioBase}`
      );
    }
    if (shortTitle && shortTitle !== baseTitle && shortTitle.length >= 4) {
      queries.push(
        `title:("${shortTitle}") AND ${publicAudioBase} AND ${audiobookCols}`
      );
    }

    const docsMap = new Map<string, ArchiveAudioDoc>();
    if (queries.length > 0) {
      const results = await Promise.allSettled(
        queries.map((q) => runArchiveAudioQuery(q, 10, signal))
      );
      for (const r of results) {
        if (r.status !== 'fulfilled') continue;
        for (const doc of r.value) {
          if (doc.identifier && !docsMap.has(doc.identifier)) {
            docsMap.set(doc.identifier, doc);
          }
        }
      }
    }

    const rankedCandidates = Array.from(docsMap.values())
      .map((doc) => ({
        doc,
        score: scoreAudioCandidate(doc, book.title, book.author),
      }))
      .filter(({ score }) => score >= 62)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);

    for (const { doc } of rankedCandidates) {
      if (signal?.aborted) break;
      const safeId = sanitizeIdentifier(doc.identifier ?? '');
      if (!safeId) continue;

      const audioTracks = await inspectIdentifierForAudioTracks(
        safeId,
        book,
        signal
      );
      if (audioTracks.length > 0) {
        const cols = normalizeCollectionList(doc.collection);
        const sourceLabel = cols.some((c) => c.includes('librivox'))
          ? 'Archive.org · LibriVox'
          : 'Archive.org Audiobook';
        const res: AudiobookFetchResult = {
          tracks: audioTracks,
          sourceType: 'mp3',
          sourceLabel,
          archiveIdentifier: safeId,
        };
        audioLookupCache.set(cacheKey, res);
        void setCachedMeta(cacheKey, res);
        return res;
      }
    }

    return {
      tracks: [],
      sourceType: 'mp3',
      sourceLabel: 'Archive.org Audiobook',
      unavailableMessage: UNAVAILABLE_MESSAGE,
    };
  })();

  inFlightAudioLookup.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inFlightAudioLookup.delete(cacheKey);
  }
}

export function formatAudioClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
