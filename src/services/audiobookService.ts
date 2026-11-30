import type { CatalogBook } from '../data/books';
import {
  fetchArchiveItemFiles,
  loadArchiveEditionContent,
  searchArchiveEditions,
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
  streamUrl?: string;
  ttsText?: string;
  sourceType: 'mp3' | 'tts';
}

export interface AudiobookFetchResult {
  tracks: AudiobookTrack[];
  sourceType: 'mp3' | 'tts';
  sourceLabel: string;
}

interface ArchiveAudioDoc {
  identifier?: string;
  title?: string | string[];
  creator?: string | string[];
  downloads?: number;
  collection?: string | string[];
  language?: string | string[];
}

interface ArchiveAudioSearchResponse {
  response?: {
    docs?: ArchiveAudioDoc[];
  };
}

const ARCHIVE_SEARCH_URL = 'https://archive.org/advancedsearch.php';
const ARCHIVE_DOWNLOAD_BASE = 'https://archive.org/download';

const audioLookupCache = new Map<string, AudiobookFetchResult>();
const inFlightAudioLookup = new Map<string, Promise<AudiobookFetchResult>>();

function sanitizeIdentifier(id: string): string {
  return id.replace(/[^a-zA-Z0-9._-]/g, '');
}

function normalizeQueryText(raw: string): string {
  return raw
    .replace(/[:;!?()[\]"'*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripSubtitle(title: string): string {
  const beforeColon = title.split(':')[0] ?? title;
  const beforeDash = beforeColon.split(' - ')[0] ?? beforeColon;
  return normalizeQueryText(beforeDash);
}

function extractAuthorSurname(author: string): string {
  const clean = normalizeQueryText(author);
  const parts = clean.split(' ').filter(Boolean);
  return parts[parts.length - 1] ?? clean;
}

function normalizeDocString(val?: string | string[]): string {
  if (!val) return '';
  return Array.isArray(val) ? val[0] ?? '' : val;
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
    ?.replace(/(_64kb|_128kb|_vbr)?\.mp3$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!baseName) return `Track ${index + 1}`;
  return baseName;
}

function scoreAudioCandidate(
  doc: ArchiveAudioDoc,
  targetTitle: string,
  targetAuthor: string
): number {
  const rawTitle = normalizeDocString(doc.title).toLowerCase();
  const rawCreator = normalizeDocString(doc.creator).toLowerCase();
  const cleanTarget = stripSubtitle(targetTitle).toLowerCase();
  const surname = extractAuthorSurname(targetAuthor).toLowerCase();

  let score = 0;

  if (rawTitle === cleanTarget) score += 92;
  else if (cleanTarget && rawTitle.includes(cleanTarget)) score += 68;
  else {
    const words = cleanTarget.split(' ').filter((w) => w.length > 2);
    const matched = words.filter((w) => rawTitle.includes(w)).length;
    score += words.length > 0 ? Math.round((matched / words.length) * 44) : 0;
  }

  if (surname.length > 2 && (rawCreator.includes(surname) || rawTitle.includes(surname))) {
    score += 36;
  }

  const cols = normalizeCollectionList(doc.collection);
  if (cols.some((c) => c.includes('librivox'))) {
    score += 32;
  }

  const lang = normalizeDocString(doc.language).toLowerCase();
  if (lang && (lang === 'eng' || lang === 'english')) {
    score += 20;
  } else if (lang && lang !== 'eng' && lang !== 'english') {
    score -= 60;
  }

  const downloads = Number(doc.downloads ?? 0);
  if (downloads > 0) {
    score += Math.min(30, Math.round(Math.log10(downloads + 1) * 6));
  }

  return score;
}

async function runArchiveAudioQuery(
  query: string,
  rows = 8,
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
  params.append('sort[]', 'downloads desc');
  params.set('rows', String(rows));
  params.set('page', '1');
  params.set('output', 'json');

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 3800);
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

function selectCleanMp3Files(files: ArchiveMetadataFile[]): ArchiveMetadataFile[] {
  const mp3Files = files.filter((f) => {
    if (!f.name || !isFilePublic(f)) return false;
    const lower = f.name.toLowerCase();
    return lower.endsWith('.mp3') && !lower.includes('_sample');
  });

  if (mp3Files.length === 0) return [];

  const originalOrStandard = mp3Files.filter((f) => {
    const lower = (f.name ?? '').toLowerCase();
    return !lower.endsWith('_64kb.mp3') && !lower.endsWith('_128kb.mp3');
  });
  const mp3_128 = mp3Files.filter((f) =>
    (f.name ?? '').toLowerCase().endsWith('_128kb.mp3')
  );
  const mp3_64 = mp3Files.filter((f) =>
    (f.name ?? '').toLowerCase().endsWith('_64kb.mp3')
  );

  // Pick the most complete non-duplicated bitrate tier
  let chosen = originalOrStandard;
  if (mp3_128.length > chosen.length) {
    chosen = mp3_128;
  } else if (chosen.length === 0 && mp3_64.length > 0) {
    chosen = mp3_64;
  } else if (mp3_64.length > chosen.length && chosen.length <= 1) {
    chosen = mp3_64;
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

async function inspectIdentifierForMp3Tracks(
  identifier: string,
  book: CatalogBook,
  signal?: AbortSignal
): Promise<AudiobookTrack[]> {
  const safeId = sanitizeIdentifier(identifier);
  if (!safeId) return [];

  const files = await fetchArchiveItemFiles(safeId, signal, 3800);
  if (!files || files.length === 0) return [];

  const chosenMp3s = selectCleanMp3Files(files);
  if (chosenMp3s.length === 0) return [];

  const encodedId = encodeURIComponent(safeId);
  return chosenMp3s.slice(0, 60).map((file, idx) => {
    const encodedName = (file.name ?? '')
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
    return {
      id: `${book.id}-mp3-${safeId}-${idx}`,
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
    };
  });
}

async function buildReadAloudFallbackTracks(
  book: CatalogBook,
  signal?: AbortSignal
): Promise<AudiobookTrack[]> {
  try {
    const editions = await searchArchiveEditions(
      book.title,
      book.author,
      signal,
      book.iaIds
    );
    const preferred = editions.find((e) => e.hasTextFile) || editions[0];
    if (preferred && !signal?.aborted) {
      const loaded = await loadArchiveEditionContent(preferred, signal, {
        title: book.title,
        author: book.author,
        coverUrl: book.coverUrl,
      });

      if (loaded.hasReadableText && loaded.pages.length > 0) {
        const tracks: AudiobookTrack[] = [];
        const bodyChapters = loaded.chapters.filter(
          (ch) => ch.title !== 'Title Page' && ch.title !== 'Contents'
        );

        if (bodyChapters.length >= 2) {
          for (let i = 0; i < Math.min(bodyChapters.length, 24); i++) {
            const startPage = bodyChapters[i].pageIndex;
            const endPage =
              i + 1 < bodyChapters.length
                ? bodyChapters[i + 1].pageIndex
                : loaded.pages.length;
            const textParts: string[] = [];
            for (let p = startPage; p < Math.min(endPage, startPage + 6); p++) {
              for (const block of loaded.pages[p] ?? []) {
                if ('text' in block && block.text) {
                  textParts.push(block.text);
                }
              }
            }
            const combined = textParts.join(' ').trim().slice(0, 6500);
            if (combined.length < 40) continue;
            const estSeconds = Math.max(
              30,
              Math.round((combined.split(/\s+/).length / 155) * 60)
            );
            tracks.push({
              id: `${book.id}-tts-ch-${i}`,
              bookId: book.id,
              bookTitle: book.title,
              bookAuthor: book.author,
              bookCoverUrl: book.coverUrl,
              bookAccentHex: book.accentHex,
              trackNumber: tracks.length + 1,
              title: bodyChapters[i].title,
              durationSeconds: estSeconds,
              ttsText: combined,
              sourceType: 'tts',
            });
          }
        } else {
          // Group readable pages into narration segments
          const bodyStart = Math.min(1, loaded.pages.length - 1);
          for (
            let p = bodyStart;
            p < Math.min(loaded.pages.length, bodyStart + 12);
            p++
          ) {
            const textParts = (loaded.pages[p] ?? [])
              .map((b) => ('text' in b && b.text ? b.text : ''))
              .filter(Boolean);
            const combined = textParts.join(' ').trim().slice(0, 4500);
            if (combined.length < 40) continue;
            const estSeconds = Math.max(
              25,
              Math.round((combined.split(/\s+/).length / 155) * 60)
            );
            tracks.push({
              id: `${book.id}-tts-p-${p}`,
              bookId: book.id,
              bookTitle: book.title,
              bookAuthor: book.author,
              bookCoverUrl: book.coverUrl,
              bookAccentHex: book.accentHex,
              trackNumber: tracks.length + 1,
              title: `Section ${tracks.length + 1} · Page ${p + 1}`,
              durationSeconds: estSeconds,
              ttsText: combined,
              sourceType: 'tts',
            });
          }
        }

        if (tracks.length > 0) {
          return tracks;
        }
      }
    }
  } catch {
    // Fall through to synopsis narration
  }

  const fallbackProse = [
    `${book.title}, by ${book.author}.`,
    book.synopsis,
    book.excerpt,
  ]
    .filter(Boolean)
    .join(' ')
    .trim();

  const words = fallbackProse.split(/\s+/).filter(Boolean).length;
  return [
    {
      id: `${book.id}-tts-overview`,
      bookId: book.id,
      bookTitle: book.title,
      bookAuthor: book.author,
      bookCoverUrl: book.coverUrl,
      bookAccentHex: book.accentHex,
      trackNumber: 1,
      title: 'Overview & Opening Passage',
      durationSeconds: Math.max(20, Math.round((words / 155) * 60)),
      ttsText: fallbackProse,
      sourceType: 'tts',
    },
  ];
}

/** Fetch genuine public audiobook MP3 tracks first, falling back smoothly to chapter read-aloud narration */
export async function fetchAudiobookForBook(
  book: CatalogBook,
  signal?: AbortSignal
): Promise<AudiobookFetchResult> {
  const cacheKey = `audio::v1::${book.id}::${book.title.toLowerCase()}`;
  const cached = audioLookupCache.get(cacheKey);
  if (cached) return cached;

  const existing = inFlightAudioLookup.get(cacheKey);
  if (existing) return existing;

  const task = (async (): Promise<AudiobookFetchResult> => {
    const idbCached = await getCachedMeta<AudiobookFetchResult>(cacheKey);
    if (idbCached && idbCached.tracks.length > 0) {
      audioLookupCache.set(cacheKey, idbCached);
      return idbCached;
    }

    const baseTitle = stripSubtitle(book.title);
    const surname = extractAuthorSurname(book.author);
    const audioFilter =
      'mediatype:(audio) AND NOT collection:(inlibrary) AND NOT collection:(printdisabled)';

    const queries: string[] = [];
    if (baseTitle && surname.length > 2) {
      queries.push(`title:("${baseTitle}") AND creator:(${surname}) AND ${audioFilter}`);
    }
    if (baseTitle) {
      queries.push(`title:("${baseTitle}") AND ${audioFilter}`);
    }

    const docsMap = new Map<string, ArchiveAudioDoc>();
    if (queries.length > 0) {
      const results = await Promise.allSettled(
        queries.map((q) => runArchiveAudioQuery(q, 8, signal))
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

    const rankedIds = Array.from(docsMap.values())
      .map((doc) => ({
        doc,
        score: scoreAudioCandidate(doc, book.title, book.author),
      }))
      .filter(({ score }) => score >= 52)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map(({ doc }) => sanitizeIdentifier(doc.identifier ?? ''))
      .filter(Boolean);

    // Also include any known IA identifiers that might host audio
    const idsToCheck = Array.from(
      new Set([...rankedIds, ...(book.iaIds ?? []).slice(0, 2)])
    ).slice(0, 4);

    for (const id of idsToCheck) {
      if (signal?.aborted) break;
      const mp3Tracks = await inspectIdentifierForMp3Tracks(id, book, signal);
      if (mp3Tracks.length > 0) {
        const res: AudiobookFetchResult = {
          tracks: mp3Tracks,
          sourceType: 'mp3',
          sourceLabel: 'Audiobook',
        };
        audioLookupCache.set(cacheKey, res);
        void setCachedMeta(cacheKey, res);
        return res;
      }
    }

    const ttsTracks = await buildReadAloudFallbackTracks(book, signal);
    const fallbackRes: AudiobookFetchResult = {
      tracks: ttsTracks,
      sourceType: 'tts',
      sourceLabel: 'Read-Aloud Narration',
    };
    audioLookupCache.set(cacheKey, fallbackRes);
    return fallbackRes;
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
