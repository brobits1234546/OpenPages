import {
  getCachedArchiveFiles,
  getCachedBookContent,
  getCachedMeta,
  setCachedArchiveFiles,
  setCachedBookContent,
  setCachedMeta,
} from './readerCache';

export interface ArchiveEditionSummary {
  identifier: string;
  title: string;
  creator: string;
  year?: string;
  downloads: number;
  hasTextFile: boolean;
  hasPdf: boolean;
  embedUrl: string;
}

export interface ReaderChapter {
  title: string;
  eyebrow?: string;
  pageIndex: number;
  level: 'part' | 'chapter';
}

export interface TocEntry {
  number?: string;
  label: string;
  pageRef?: string;
  targetPageIndex?: number;
  isSection?: boolean;
}

export type ReaderPageBlock =
  | {
      type: 'title-page';
      title: string;
      subtitle?: string;
      author: string;
      year?: string;
      coverUrl?: string;
      fallbackCoverUrl?: string;
    }
  | {
      type: 'toc-page';
      heading: string;
      entries: TocEntry[];
      continued?: boolean;
    }
  | {
      type: 'part-heading';
      eyebrow?: string;
      text: string;
      subtitle?: string;
    }
  | {
      type: 'chapter-heading';
      eyebrow?: string;
      text: string;
    }
  | {
      type: 'subheading';
      text: string;
    }
  | {
      type: 'paragraph';
      text: string;
      isFirstAfterHeading?: boolean;
      isChapterOpener?: boolean;
    }
  | {
      type: 'dialogue';
      text: string;
    }
  | {
      type: 'quote';
      text: string;
      attribution?: string;
    }
  | {
      type: 'list-item';
      marker: string;
      text: string;
    }
  | {
      type: 'divider';
    };

export interface LoadedBookContent {
  edition: ArchiveEditionSummary;
  pages: ReaderPageBlock[][];
  chapters: ReaderChapter[];
  wordCount: number;
  embedUrl: string;
  hasReadableText: boolean;
}

export interface SavedReadingState {
  pageIndex: number;
  totalPages: number;
  editionId: string;
  updatedAt: number;
  chapterTitle?: string;
  title?: string;
  author?: string;
  coverUrl?: string;
  accentHex?: string;
}

export interface PageBookmarkItem {
  pageIndex: number;
  chapterTitle?: string;
  snippet: string;
  createdAt: number;
}

export interface BookMetaHint {
  title?: string;
  author?: string;
  coverUrl?: string;
}

interface ArchiveSearchDoc {
  identifier?: string;
  title?: string | string[];
  creator?: string | string[];
  date?: string;
  year?: string | number;
  downloads?: number;
  format?: string[];
  language?: string | string[];
  mediatype?: string;
  collection?: string | string[];
  subject?: string | string[];
}

interface ArchiveSearchResponse {
  response?: {
    numFound?: number;
    docs?: ArchiveSearchDoc[];
  };
}

export interface ArchiveMetadataFile {
  name?: string;
  format?: string;
  size?: string;
  private?: string | boolean;
  source?: string;
  title?: string;
  track?: string;
  length?: string;
}

interface ArchiveFilesResponse {
  result?: ArchiveMetadataFile[];
}

const ARCHIVE_SEARCH_URL = 'https://archive.org/advancedsearch.php';
const ARCHIVE_METADATA_BASE = 'https://archive.org/metadata';
const ARCHIVE_DOWNLOAD_BASE = 'https://archive.org/download';
const ARCHIVE_EMBED_BASE = 'https://archive.org/embed';

const PROGRESS_STORAGE_KEY = 'openpages_reader_progress_v1';

const editionsCache = new Map<string, ArchiveEditionSummary[]>();
const contentCache = new Map<string, LoadedBookContent>();
const filesCache = new Map<string, ArchiveMetadataFile[]>();
const inFlightEditions = new Map<string, Promise<ArchiveEditionSummary[]>>();
const inFlightContent = new Map<string, Promise<LoadedBookContent>>();
const inFlightFiles = new Map<string, Promise<ArchiveMetadataFile[] | null>>();

/** Shared cached + timeout-guarded Archive item files lookup used by both Standard Reader and EPUB discovery */
export async function fetchArchiveItemFiles(
  identifier: string,
  signal?: AbortSignal,
  timeoutMs = 3500
): Promise<ArchiveMetadataFile[] | null> {
  const safeId = sanitizeIdentifier(identifier);
  if (!safeId) return null;

  const memCached = filesCache.get(safeId);
  if (memCached) return memCached;

  const existing = inFlightFiles.get(safeId);
  if (existing) return existing;

  const task = (async (): Promise<ArchiveMetadataFile[] | null> => {
    const idbCached = await getCachedArchiveFiles<ArchiveMetadataFile[]>(safeId);
    if (idbCached && idbCached.length > 0) {
      filesCache.set(safeId, idbCached);
      return idbCached;
    }

    const controller = new AbortController();
    const timer =
      timeoutMs > 0
        ? globalThis.setTimeout(() => controller.abort(), timeoutMs)
        : null;
    const onExternalAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) {
        if (timer !== null) globalThis.clearTimeout(timer);
        return null;
      }
      signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      const res = await fetch(
        `${ARCHIVE_METADATA_BASE}/${encodeURIComponent(safeId)}/files`,
        { signal: controller.signal }
      );
      if (!res.ok) return null;
      const data = (await res.json()) as ArchiveFilesResponse;
      const files = data.result ?? [];
      if (files.length > 0) {
        filesCache.set(safeId, files);
        void setCachedArchiveFiles(safeId, files);
      }
      return files;
    } catch {
      return null;
    } finally {
      if (timer !== null) globalThis.clearTimeout(timer);
      signal?.removeEventListener('abort', onExternalAbort);
    }
  })();

  inFlightFiles.set(safeId, task);
  try {
    return await task;
  } finally {
    inFlightFiles.delete(safeId);
  }
}

const NON_ENGLISH_HINTS = [
  'hindi',
  'urdu',
  'arabic',
  'espanol',
  'spanish',
  'francais',
  'french',
  'deutsch',
  'german',
  'italiano',
  'italian',
  'portugues',
  'portuguese',
  'russian',
  'bahasa',
  'indonesia',
  'indonesian',
  'perubahan',
  'terjemahan',
  'catatan',
  'edisi',
  'bangla',
  'bengali',
  'tamil',
  'telugu',
  'marathi',
  'gujarati',
  'turkish',
  'persian',
  'farsi',
  'vietnamese',
  'korean',
  'japanese',
  'chinese',
];

const NON_ENGLISH_ID_SUFFIX_RE =
  /(?:^|[-_])(id|es|fr|de|pt|ru|ar|hi|tr|zh|ja|ko|it|nl|pl|vi|th|ms|bn|ta|te|ur|fa)(?:$|[-_]\d)/i;

const ENGLISH_STOPWORDS = new Set([
  'the',
  'and',
  'of',
  'to',
  'in',
  'that',
  'is',
  'was',
  'for',
  'with',
  'it',
  'as',
  'you',
  'be',
  'this',
  'on',
  'are',
  'from',
  'by',
  'not',
  'have',
  'or',
  'at',
  'we',
  'they',
  'an',
  'which',
  'his',
  'her',
  'he',
  'she',
]);

function looksNonEnglishText(rawText: string): boolean {
  const sample = rawText.slice(0, 7500);
  if (!sample.trim()) return false;

  const nonSpace = sample.replace(/\s+/g, '');
  if (nonSpace.length >= 150) {
    const nonAscii = (nonSpace.match(/[^\x00-\x7F\u2010-\u2027\u2030-\u205E]/g) ?? []).length;
    if (nonAscii / nonSpace.length > 0.22) {
      return true;
    }
  }

  const words = sample
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  if (words.length < 90) return false;
  const engHits = words.filter((w) => ENGLISH_STOPWORDS.has(w)).length;
  return engHits / words.length < 0.08;
}

const SECONDARY_WORK_HINTS = [
  'summary',
  'workbook',
  'study guide',
  'book review',
  'key takeaways',
  'analysis of',
  'journal for',
];

function sanitizeIdentifier(id: string): string {
  return id.replace(/[^a-zA-Z0-9._-]/g, '');
}

function buildEmbedUrl(identifier: string): string {
  const safeId = sanitizeIdentifier(identifier);
  return `${ARCHIVE_EMBED_BASE}/${encodeURIComponent(safeId)}?ui=embed`;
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

function splitTitleAndSubtitle(fullTitle: string): { title: string; subtitle?: string } {
  const cleaned = fullTitle
    .replace(/\s+/g, ' ')
    .replace(/\s*[\[(](?:unabridged|annotated|illustrated|classic\s+edition)[\])]\s*$/i, '')
    .trim();
  const colonIdx = cleaned.indexOf(':');
  if (colonIdx > 2 && colonIdx < cleaned.length - 3) {
    return {
      title: cleaned.slice(0, colonIdx).trim(),
      subtitle: cleaned.slice(colonIdx + 1).trim(),
    };
  }
  const dashIdx = cleaned.search(/\s+[—–]\s+/);
  if (dashIdx > 2 && dashIdx < cleaned.length - 5) {
    return {
      title: cleaned.slice(0, dashIdx).trim(),
      subtitle: cleaned.slice(dashIdx).replace(/^\s+[—–]\s+/, '').trim(),
    };
  }
  return { title: cleaned };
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

function scoreArchiveCandidate(
  doc: ArchiveSearchDoc,
  targetTitle: string,
  targetAuthor: string
): number {
  const rawTitle = normalizeDocString(doc.title).toLowerCase();
  const rawCreator = normalizeDocString(doc.creator).toLowerCase();
  const cleanTarget = stripSubtitle(targetTitle).toLowerCase();
  const surname = extractAuthorSurname(targetAuthor).toLowerCase();

  let score = 0;

  if (rawTitle === cleanTarget) score += 82;
  else if (rawTitle.includes(cleanTarget)) score += 72;
  else {
    const words = cleanTarget.split(' ').filter((w) => w.length > 2);
    const matched = words.filter((w) => rawTitle.includes(w)).length;
    score += words.length > 0 ? Math.round((matched / words.length) * 45) : 0;
  }

  if (surname.length > 2 && (rawCreator.includes(surname) || rawTitle.includes(surname))) {
    score += 34;
  }

  const formats = (doc.format ?? []).map((f) => f.toLowerCase());
  if (formats.some((f) => f.includes('djvutxt') || f === 'text')) {
    score += 32;
  }
  if (formats.some((f) => f.includes('pdf'))) {
    score += 12;
  }

  const langVal = normalizeDocString(doc.language).toLowerCase();
  if (langVal && (langVal === 'eng' || langVal === 'english')) {
    score += 24;
  } else if (langVal && langVal !== 'eng' && langVal !== 'english') {
    score -= 60;
  }

  const idLower = (doc.identifier ?? '').toLowerCase();
  const combined = `${rawTitle} ${idLower}`;
  if (NON_ENGLISH_HINTS.some((hint) => combined.includes(hint))) {
    score -= 65;
  }
  if (NON_ENGLISH_ID_SUFFIX_RE.test(idLower)) {
    score -= 55;
  }
  if (SECONDARY_WORK_HINTS.some((hint) => rawTitle.includes(hint))) {
    score -= 45;
  }

  const downloads = Number(doc.downloads ?? 0);
  if (downloads > 0) {
    score += Math.min(48, Math.round(Math.log10(downloads + 1) * 8.5));
  }

  return score;
}

const ARCHIVE_BOOK_QUERY_FILTER = [
  'mediatype:(texts)',
  'NOT mediatype:(audio OR movies OR software OR image OR data OR web OR etree)',
  'NOT collection:(inlibrary OR printdisabled)',
  'NOT collection:(journals OR periodicals OR magazines OR magazine_rack OR pulpmagazinearchive OR computermagazines OR newspapers)',
  'NOT collection:(comics OR arxiv OR biostor OR pubmed OR jstor OR government-documents OR usgovernmentmirrors OR fedlink OR NASA_NTRS_Archive)',
  'NOT collection:(manuals OR datasheets OR technicalmanuals OR catalogs OR sheetmusic OR ephemera OR pamphlets)',
].join(' AND ');

const NON_BOOK_ARCHIVE_COLLECTION_RE =
  /(journal|periodical|magazine|newspaper|comic|arxiv|biostor|pubmed|jstor|government-documents|usgovernmentmirrors|nasa_ntrs|fedlink|manual|datasheet|catalog|sheetmusic|ephemera|pamphlet|software|audio|movie|etree|radio)/i;

const NON_BOOK_ARCHIVE_TITLE_RE =
  /\b(worksheet|newsletter|datasheet|press\s*release|technical\s*report|annual\s*report|proceedings\s+of|minutes\s+of|product\s+catalog|user\s+manual|service\s+manual|owner'?s\s+manual|magazine|newspaper|comic\s+book|comic\s+strip|sheet\s+music)\b/i;

const NON_BOOK_ONLY_ARCHIVE_FORMAT_RE =
  /\b(comic\s*book|cbr|cbz|powerpoint|spreadsheet|excel|word\s*document|disk\s*image|iso|audio|mp3|video|mp4)\b/i;

const READABLE_BOOK_ARCHIVE_FORMAT_RE =
  /\b(djvutxt|djvu|text|pdf|epub|daisy|abbyy|kindle|mobi|ocr)\b/i;

function normalizeStringList(val?: string | string[]): string[] {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

function isArchiveBookCandidate(doc: ArchiveSearchDoc, targetTitle: string): boolean {
  if (doc.mediatype && doc.mediatype.toLowerCase() !== 'texts') {
    return false;
  }

  const collections = normalizeStringList(doc.collection);
  if (collections.some((c) => NON_BOOK_ARCHIVE_COLLECTION_RE.test(c))) {
    return false;
  }

  const docTitle = normalizeDocString(doc.title).toLowerCase();
  const targetLower = targetTitle.toLowerCase();
  const titleMatch = docTitle.match(NON_BOOK_ARCHIVE_TITLE_RE);
  if (titleMatch && !targetLower.includes(titleMatch[0].toLowerCase())) {
    return false;
  }

  const formats = doc.format ?? [];
  if (formats.length > 0) {
    const hasBookFormat = formats.some((f) => READABLE_BOOK_ARCHIVE_FORMAT_RE.test(f));
    const hasNonBookPrimary = formats.some((f) => NON_BOOK_ONLY_ARCHIVE_FORMAT_RE.test(f));
    if (!hasBookFormat || (hasNonBookPrimary && !formats.some((f) => /epub|djvu|abbyy/i.test(f)))) {
      return false;
    }
  }

  return true;
}

async function runArchiveQuery(
  query: string,
  rows = 8,
  signal?: AbortSignal,
  timeoutMs = 3500
): Promise<ArchiveSearchDoc[]> {
  const params = new URLSearchParams();
  params.set('q', query);
  params.append('fl[]', 'identifier');
  params.append('fl[]', 'title');
  params.append('fl[]', 'creator');
  params.append('fl[]', 'year');
  params.append('fl[]', 'date');
  params.append('fl[]', 'downloads');
  params.append('fl[]', 'format');
  params.append('fl[]', 'language');
  params.append('fl[]', 'mediatype');
  params.append('fl[]', 'collection');
  params.append('fl[]', 'subject');
  params.append('sort[]', 'downloads desc');
  params.set('rows', String(rows));
  params.set('page', '1');
  params.set('output', 'json');

  const controller = new AbortController();
  const timer =
    timeoutMs > 0
      ? globalThis.setTimeout(() => controller.abort(), timeoutMs)
      : null;
  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      if (timer !== null) globalThis.clearTimeout(timer);
      throw new DOMException('Aborted', 'AbortError');
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const res = await fetch(`${ARCHIVE_SEARCH_URL}?${params.toString()}`, {
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Search returned ${res.status}`);
    }
    const data = (await res.json()) as ArchiveSearchResponse;
    return data.response?.docs ?? [];
  } finally {
    if (timer !== null) globalThis.clearTimeout(timer);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}

async function inspectKnownIaId(
  identifier: string,
  title: string,
  author: string,
  signal?: AbortSignal
): Promise<ArchiveEditionSummary | null> {
  const safeId = sanitizeIdentifier(identifier);
  if (!safeId) return null;
  try {
    const files = await fetchArchiveItemFiles(safeId, signal, 2600);
    if (!files || files.length === 0) return null;
    const publicFiles = files.filter((f) => f.name && isFilePublic(f));
    const hasNonBookOnlyFiles = publicFiles.some((f) => {
      const n = (f.name ?? '').toLowerCase();
      return n.endsWith('.cbr') || n.endsWith('.cbz') || n.endsWith('.iso') || n.endsWith('.exe');
    });
    const hasTextFile = publicFiles.some((f) => {
      const n = (f.name ?? '').toLowerCase();
      const fmt = (f.format ?? '').toLowerCase();
      if (n.endsWith('.gz') || n.includes('hocr') || n.includes('_meta')) return false;
      return fmt === 'djvutxt' || fmt === 'text' || n.endsWith('_djvu.txt') || n.endsWith('.txt');
    });
    const hasPdf = publicFiles.some((f) => (f.name ?? '').toLowerCase().endsWith('.pdf'));
    if (hasNonBookOnlyFiles && !hasTextFile) return null;
    if (!hasTextFile && !hasPdf) return null;
    return {
      identifier: safeId,
      title,
      creator: author,
      downloads: 5000,
      hasTextFile,
      hasPdf,
      embedUrl: buildEmbedUrl(safeId),
    };
  } catch {
    return null;
  }
}

/** Find open-access readable book editions (parallel queries + known ID fast-path + timeout guards) */
export async function searchArchiveEditions(
  title: string,
  author: string,
  signal?: AbortSignal,
  knownIaIds: string[] = []
): Promise<ArchiveEditionSummary[]> {
  const cacheKey = `${title.trim().toLowerCase()}::${author.trim().toLowerCase()}`;
  const cached = editionsCache.get(cacheKey);
  if (cached) return cached;

  const existing = inFlightEditions.get(cacheKey);
  if (existing) return existing;

  const task = (async () => {
    const idbEditions = await getCachedMeta<ArchiveEditionSummary[]>(`editions::${cacheKey}`);
    if (idbEditions && idbEditions.length > 0) {
      editionsCache.set(cacheKey, idbEditions);
      return idbEditions;
    }

    const baseTitle = stripSubtitle(title);
    const surname = extractAuthorSurname(author);
    const openFilter = ARCHIVE_BOOK_QUERY_FILTER;

    const primaryQueries: string[] = [];
    if (baseTitle && surname && surname.length > 2) {
      primaryQueries.push(`title:("${baseTitle}") AND creator:(${surname}) AND ${openFilter}`);
    }
    if (baseTitle) {
      primaryQueries.push(`title:("${baseTitle}") AND ${openFilter}`);
    }

    const collected = new Map<string, ArchiveSearchDoc>();
    const verifiedKnown: ArchiveEditionSummary[] = [];

    // Run search queries AND known identifier checks in parallel so opening never stalls
    const [queryResults, knownResults] = await Promise.all([
      primaryQueries.length > 0
        ? Promise.allSettled(primaryQueries.map((q) => runArchiveQuery(q, 8, signal, 3500)))
        : Promise.resolve([]),
      knownIaIds.length > 0
        ? Promise.allSettled(
            knownIaIds.slice(0, 3).map((id) => inspectKnownIaId(id, title, author, signal))
          )
        : Promise.resolve([]),
    ]);

    for (const r of queryResults) {
      if (r.status !== 'fulfilled') continue;
      for (const doc of r.value) {
        if (
          doc.identifier &&
          !collected.has(doc.identifier) &&
          isArchiveBookCandidate(doc, title)
        ) {
          collected.set(doc.identifier, doc);
        }
      }
    }

    for (const r of knownResults) {
      if (r.status === 'fulfilled' && r.value) {
        verifiedKnown.push(r.value);
      }
    }

    // Broad keyword fallback ONLY if neither primary queries nor known IDs yielded enough matches
    if (collected.size + verifiedKnown.length < 2 && !signal?.aborted) {
      const keywords = baseTitle
        .split(' ')
        .filter((w) => w.length > 2)
        .slice(0, 5)
        .join(' ');
      if (keywords) {
        const fallbackQuery =
          surname.length > 2
            ? `title:(${keywords}) AND creator:(${surname}) AND ${openFilter}`
            : `title:(${keywords}) AND ${openFilter}`;
        try {
          const docs = await runArchiveQuery(fallbackQuery, 8, signal, 3500);
          for (const doc of docs) {
            if (
              doc.identifier &&
              !collected.has(doc.identifier) &&
              isArchiveBookCandidate(doc, title)
            ) {
              collected.set(doc.identifier, doc);
            }
          }
        } catch {
          // Ignore fallback errors
        }
      }
    }

    const ranked = Array.from(collected.values())
      .map((doc) => ({
        doc,
        score: scoreArchiveCandidate(doc, title, author),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map(({ doc }): ArchiveEditionSummary => {
        const safeId = sanitizeIdentifier(doc.identifier || '');
        const formats = (doc.format ?? []).map((f) => f.toLowerCase());
        return {
          identifier: safeId,
          title: normalizeDocString(doc.title) || title,
          creator: normalizeDocString(doc.creator) || author,
          year: doc.year ? String(doc.year) : doc.date?.slice(0, 4),
          downloads: Number(doc.downloads ?? 0),
          hasTextFile: formats.some(
            (f) => f.includes('djvutxt') || f === 'text' || f.includes('txt')
          ),
          hasPdf: formats.some((f) => f.includes('pdf')),
          embedUrl: buildEmbedUrl(safeId),
        };
      })
      .filter((ed) => ed.identifier.length > 0);

    // Deduplicate verified known IDs (placed ahead only if they have readable text, else after ranked text editions)
    const seenIds = new Set(ranked.map((r) => r.identifier));
    const extraKnownText = verifiedKnown.filter((k) => k.hasTextFile && !seenIds.has(k.identifier));
    const extraKnownOther = verifiedKnown.filter((k) => !k.hasTextFile && !seenIds.has(k.identifier));
    const combined = [...extraKnownText, ...ranked, ...extraKnownOther].slice(0, 10);

    if (combined.length > 0) {
      editionsCache.set(cacheKey, combined);
      void setCachedMeta(`editions::${cacheKey}`, combined);
    }

    return combined;
  })();

  inFlightEditions.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inFlightEditions.delete(cacheKey);
  }
}

/* -------------------------------------------------------------------------- */
/*  Real-Book Raw Text Sanitizer, Structural Parser & Typesetting Paginator   */
/* -------------------------------------------------------------------------- */

const ROMAN_RE = /^[ivxlcdm]{1,7}$/i;

const ORDINAL_TO_NUM: Record<string, string> = {
  first: '1',
  second: '2',
  third: '3',
  fourth: '4',
  fifth: '5',
  sixth: '6',
  seventh: '7',
  eighth: '8',
  ninth: '9',
  tenth: '10',
  eleventh: '11',
  twelfth: '12',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  eleven: '11',
  twelve: '12',
  i: '1',
  ii: '2',
  iii: '3',
  iv: '4',
  v: '5',
  vi: '6',
  vii: '7',
  viii: '8',
  ix: '9',
  x: '10',
  xi: '11',
  xii: '12',
  '1st': '1',
  '2nd': '2',
  '3rd': '3',
  '4th': '4',
  '5th': '5',
};

const ORDINAL_WORDS_GROUP =
  '(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|1st|2nd|3rd|4th|5th)';

const PART_HEADING_RE = new RegExp(
  `^(?:` +
    `((?:part|book|section|volume|act)\\s+(?:[\\divxlcdm]{1,6}|${ORDINAL_WORDS_GROUP}))|` +
    `((?:the\\s+)?${ORDINAL_WORDS_GROUP}\\s+(?:book|part|section|volume|law))` +
    `)(?:\\.?|\\s*[:.—–-]\\s*(.+))$`,
  'i'
);

const CHAPTER_LABEL_RE = new RegExp(
  `^((?:chapter|chap\\.?|ch\\.|letter|essay|lesson|rule|principle)\\s+(?:[\\divxlcdm]{1,7}|${ORDINAL_WORDS_GROUP}))(?:\\.?|\\s*[:.—–-]\\s*(.+))$`,
  'i'
);

const STANDALONE_MAJOR_HEADING_RE =
  /^(introduction|preface|foreword|prologue|epilogue|conclusion|afterword|appendix|acknowledgments|acknowledgements|notes|bibliography|glossary|summary|overview|about\s+the\s+author|author'?s\s+note|translator'?s\s+note|editor'?s\s+note|dedication)(?:\.?|\s*[:—–-]\s*(.+))$/i;

const SECTION_RUNNING_WORDS =
  '(?:introduction|preface|foreword|prologue|epilogue|conclusion|afterword|appendix|notes|bibliography|glossary|contents|chapter\\s+[\\divxlcdm]+|book\\s+[\\divxlcdm]+)';

const SECTION_RUNNING_HEADER_RE = new RegExp(
  `^(?:(?:[\\divxlcdm]{1,6}|x{1,3}[ivl0-9]{0,4})\\s+${SECTION_RUNNING_WORDS}\\.?|${SECTION_RUNNING_WORDS}\\.?\\s+['’"]?(?:[\\divxlcdm]{1,6}|x{1,3}[ivl0-9]{0,4}))$`,
  'i'
);

const TOC_HEADER_RE =
  /^(?:(?:brief|detailed|full)?\s*(?:table\s+of\s+contents|contents)|c\s+o\s+n\s+t\s+e\s+n\s+t\s+s)(?:\s+(?:page|pages|ch\.?|chapters?))?[.,:;]?$/i;

const NUMBERED_INLINE_CHAPTER_RE =
  /^(?:0?(\d{1,2})|([IVXLCDM]{1,5}))[.)—–:-]\s+(.{2,96})$/;

const TOC_COLUMN_LABEL_RE = /^(page|pages|chapter|chapters|section|title|contents)$/i;

const WATERMARK_RE =
  /^(digitized\s+by|google\s+books|internet\s+archive|archive\.org|pdfdrive|oceanofpdf|z-?lib|downloaded\s+from|generated\s+on\s+\d|public\s+domain,\s*google|original\s+from|university\s+of\s+.+\s+library|library\s+of\s+congress|this\s+is\s+a\s+digital\s+copy)/i;

const LIBRARY_STAMP_RE =
  /(ny\s+public\s+library|new\s+york\s+public\s+library|the\s+branch\s+l[ib]raries|astor\s+le|tilden\s+foundation|chiswick\s+press|publi[c:]?\s*\.?\s*ibrary)/i;

const LIBRARY_CALL_NUMBER_RE =
  /^[A-Z]{1,3}\s*\d{1,5}(\.[A-Z]?\d{1,5}){1,3}(\s+\d{4})?$/;

const RUNNING_HEADER_NUM_LEFT_RE = /^(\d{1,4}|[ivxlcdm]{1,6})\s+[A-Z][A-Z0-9\s.,'’\-&]{2,44}$/;
const RUNNING_HEADER_NUM_RIGHT_RE = /^[A-Z][A-Z0-9\s.,'’\-&]{2,44}\s+(\d{1,4}|[ivxlcdm]{1,6})$/;

const DIVIDER_RE = /^(\*\s*\*\s*\*|•\s*•\s*•|—\s*—|-{3,}|_{3,}|={3,}|~\s*~\s*~)$/;

const LIST_ITEM_RE = /^(\d{1,2}[.)]|[•●▪◦‣–-]\s)\s*(.+)$/;

const MINOR_TITLE_WORDS = new Set([
  'a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'into',
  'nor', 'of', 'on', 'or', 'over', 'per', 'the', 'to', 'up', 'via', 'with',
  'vs', 'vs.', 'is', 'be', 'do', 'not',
]);

const SPLIT_DROPCAP_WORDS = new Set([
  'ON', 'IN', 'IF', 'IT', 'AS', 'AT', 'AN', 'OR', 'OF', 'TO', 'BY', 'MY', 'HE', 'WE', 'SO', 'NO',
  'THE', 'AND', 'FOR', 'BUT', 'NOT', 'YOU', 'ALL', 'ANY', 'CAN', 'HER', 'WAS', 'ONE', 'OUR', 'OUT',
  'HOW', 'NOW', 'WHO', 'WHY', 'SHE', 'HIS', 'HAS', 'HAD', 'ITS', 'MAY', 'NEW', 'OLD', 'TOO', 'TWO',
  'WHEN', 'WHAT', 'WITH', 'THIS', 'THAT', 'FROM', 'THEY', 'WERE', 'BEEN', 'HAVE', 'WILL', 'YOUR',
  'MORE', 'MOST', 'SOME', 'SUCH', 'THAN', 'THEN', 'THEM', 'EACH', 'ONLY', 'OVER', 'VERY', 'MUCH',
  'EVEN', 'WELL', 'ALSO', 'BACK', 'JUST', 'LONG', 'ONCE', 'UPON', 'INTO', 'HERE', 'THERE', 'WHERE',
  'WHILE', 'WHICH', 'THEIR', 'ABOUT', 'AFTER', 'EVERY', 'FIRST', 'GREAT', 'NEVER', 'OTHER', 'SINCE',
  'STILL', 'THESE', 'THOSE', 'THREE', 'UNDER', 'UNTIL', 'WOULD', 'COULD', 'SHOULD', 'BEFORE', 'DURING',
  'PEOPLE', 'THOUGH', 'ALMOST', 'ALWAYS', 'AROUND', 'BECAUSE', 'BETWEEN', 'HOWEVER', 'NOTHING', 'WITHOUT',
]);

function stripEmphasisWrapper(raw: string): { text: string; wasEmphasized: boolean } {
  const trimmed = raw.trim();
  const mdHeading = trimmed.match(/^#{1,4}\s+(.+?)\s*#*$/);
  if (mdHeading) {
    return { text: mdHeading[1].trim(), wasEmphasized: true };
  }
  const boldStar = trimmed.match(/^\*\*(.+?)\*\*$/);
  if (boldStar && !boldStar[1].includes('**')) {
    return { text: boldStar[1].trim(), wasEmphasized: true };
  }
  const boldUnder = trimmed.match(/^__(.+?)__$/);
  if (boldUnder && !boldUnder[1].includes('__')) {
    return { text: boldUnder[1].trim(), wasEmphasized: true };
  }
  return { text: trimmed, wasEmphasized: false };
}

function cleanInlineText(raw: string): string {
  return raw
    .replace(/\u00A0/g, ' ')
    .replace(/\uFB00/g, 'ff')
    .replace(/\uFB01/g, 'fi')
    .replace(/\uFB02/g, 'fl')
    .replace(/\uFB03/g, 'ffi')
    .replace(/\uFB04/g, 'ffl')
    .replace(/\*\*([^*\n]+?)\*\*/g, '$1')
    .replace(/__([^_\n]+?)__/g, '$1')
    .replace(/\[Illustration[^\]]*\]/gi, ' ')
    .replace(/<\d{1,4}>/g, '')
    .replace(/\|\s*\d{1,4}\b|\b\d{1,4}\s*\|/g, '')
    .replace(/\bThe\s+ist\s+Law\b/g, 'The 1st Law')
    .replace(/_([A-Za-z])/g, '$1')
    .replace(/([A-Za-z])_/g, '$1')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/([(“])\s+/g, '$1')
    .replace(/\s+([)”])/g, '$1')
    .trim();
}

function cleanHeadingText(raw: string): string {
  const { text } = stripEmphasisWrapper(raw);
  return cleanInlineText(text)
    .replace(/(?<=\s)\|(?=\s)/g, 'I')
    .replace(/^\|\s+(?=[A-Z])/, 'I ')
    .replace(/\b(BOOK|PART|CHAPTER|SECTION)\s+([IVX]*[IV])L\b/gi, '$1 $2I');
}

function fixSplitDropCap(text: string): string {
  if (/^NTIL\b/.test(text)) {
    return 'U' + text;
  }
  const m = text.match(/^([A-Z])\s+([A-Z]{1,8})(\b.*)$/);
  if (!m) return text;
  const combined = m[1] + m[2];
  if (SPLIT_DROPCAP_WORDS.has(combined)) {
    return combined + m[3];
  }
  return text;
}

function normalizeMatchKey(text: string): string {
  const cleaned = text
    .toLowerCase()
    .replace(/\bthe\s+/g, '')
    .replace(/^(chapter|book|part|section|ch\.?)\s+[\divxlcdm]+\s*[:.\-—–]?\s*(?=[a-z0-9]{2,})/i, '')
    .replace(/^\d{1,2}[.)]?\s+/, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const tokens = cleaned.split(' ').map((tok) => ORDINAL_TO_NUM[tok] ?? tok);
  if (tokens.length === 2 && /^\d+$/.test(tokens[0]) && /^(book|part|law|section|chapter)$/.test(tokens[1])) {
    return `${tokens[1]} ${tokens[0]}`;
  }
  return tokens.join(' ').trim();
}

function extractChapterNumFromString(raw?: string): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/[.)]+$/, '');
  const m = cleaned.match(/^(?:chapter|ch\.?)\s+(\d{1,2}|[ivxlcdm]{1,6})$/i);
  if (m) {
    const val = m[1].toLowerCase();
    return ORDINAL_TO_NUM[val] ?? val;
  }
  if (/^\d{1,2}$/.test(cleaned)) {
    return String(Number(cleaned));
  }
  if (/^[ivxlcdm]{1,6}$/i.test(cleaned)) {
    return ORDINAL_TO_NUM[cleaned.toLowerCase()] ?? cleaned.toLowerCase();
  }
  return null;
}

function isCleanTitleCaseLine(text: string, maxChars = 84, maxWords = 14): boolean {
  const cleaned = cleanHeadingText(text);
  if (cleaned.length < 3 || cleaned.length > maxChars) return false;
  if (/[-,;]$/.test(cleaned)) return false;
  if (/\.$/.test(cleaned) && !/^(mr|mrs|dr|st|jr|sr)\./i.test(cleaned) && cleaned.split(' ').length > 4) {
    return false;
  }
  if (/^[a-z]/.test(cleaned)) return false;

  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > maxWords) return false;

  let significantWords = 0;
  let capitalizedSignificant = 0;
  for (let i = 0; i < words.length; i++) {
    const bare = words[i].replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
    if (!bare) continue;
    if (i > 0 && MINOR_TITLE_WORDS.has(bare.toLowerCase())) continue;
    significantWords++;
    if (/^[A-Z0-9]/.test(bare)) {
      capitalizedSignificant++;
    }
  }

  if (significantWords === 0) return false;
  return capitalizedSignificant / significantWords >= 0.72;
}

function isOcrGarbageLine(trimmed: string, lineIdx: number, inTocZone = false): boolean {
  if (!trimmed) return false;
  if (WATERMARK_RE.test(trimmed)) return true;
  if (LIBRARY_CALL_NUMBER_RE.test(trimmed)) return true;
  if (lineIdx < 160 && LIBRARY_STAMP_RE.test(trimmed)) return true;

  if (!inTocZone && /^\d{1,4}$/.test(trimmed)) return true;
  if (/^[-–—]\s*\d{1,4}$/.test(trimmed)) return true;
  if (!inTocZone && /^[(\[-]\s*\d{1,4}\s*[)\]-]$/.test(trimmed)) return true;
  if (/^page\s+\d{1,4}(\s+of\s+\d{1,4})?$/i.test(trimmed)) return true;

  if (/([a-zA-Z])\1{3,}/.test(trimmed)) return true;
  if (inTocZone) {
    if (/([0-9_=~^*•·°])\1{4,}/.test(trimmed)) return true;
  } else {
    if (/([0-9.,:;*•·°_=~^\\-])\1{4,}/.test(trimmed)) return true;
    if (/\b([1-9])\1{3,}\b/.test(trimmed)) return true;
  }

  if (!DIVIDER_RE.test(trimmed) && /^[^a-zA-Z0-9]+$/.test(trimmed)) {
    return true;
  }

  if (/[\^~\\`<>™£}{]/.test(trimmed)) return true;

  const compact = trimmed.replace(/\s+/g, '');
  if (compact.length >= 5) {
    const letters = (compact.match(/[a-zA-Z\u00C0-\u024F]/g) ?? []).length;
    const ratio = letters / compact.length;
    if (!inTocZone && ratio < 0.48 && !/^\d{4}$/.test(compact)) {
      return true;
    }
    const tokens = trimmed.split(/\s+/);
    if (tokens.length >= 4) {
      const singleTokens = tokens.filter((tk) => tk.length === 1).length;
      if (singleTokens / tokens.length >= 0.55) {
        return true;
      }
    }
  }

  if (!inTocZone && trimmed.length <= 2 && !/^[IVX]{1,2}$/.test(trimmed)) {
    return true;
  }

  if (!inTocZone && lineIdx < 120) {
    if (trimmed.length <= 6 && !/^(the|book|part|vol|by|and|preface|notes)$/i.test(trimmed)) {
      if (/[^A-Za-z\s.,'-]/.test(trimmed) || /^[a-z]{2,6}$/.test(trimmed) || /^[a-z][A-Z]/.test(trimmed)) {
        return true;
      }
    }
    if (/[a-z][A-Z]/.test(trimmed) && trimmed.length < 36 && !/\b(Mc|Mac|iPhone|eBook|PDF)\w*/.test(trimmed)) {
      return true;
    }
    if (/[+©®•]/.test(trimmed) && !/copyright/i.test(trimmed) && trimmed.length < 40) {
      return true;
    }
  }

  return false;
}

function isRunningHeaderLine(
  trimmed: string,
  normBookTitle: string,
  normAuthor: string,
  lineIdx: number
): boolean {
  const cleaned = cleanInlineText(trimmed);
  if (cleaned.length > 58) return false;

  if (lineIdx > 25 && SECTION_RUNNING_HEADER_RE.test(cleaned)) {
    return true;
  }

  if (lineIdx < 30) return false;

  const numTitleMatch =
    cleaned.match(/^(\d{1,4}|[ivxlcdm]{1,6})\s+([A-Za-z][A-Za-z0-9\s.,'’\-&]{2,44})$/i) ||
    cleaned.match(/^([A-Za-z][A-Za-z0-9\s.,'’\-&]{2,44})\s+(\d{1,4}|[ivxlcdm]{1,6})$/i);

  if (numTitleMatch) {
    if (/^(chapter|book|part|section|act|volume|letter|lesson)\s+[\divxlcdm]+$/i.test(cleaned)) {
      return false;
    }
    const textPart = /^\d+$|^[ivxlcdm]+$/i.test(numTitleMatch[1])
      ? numTitleMatch[2]
      : numTitleMatch[1];
    const key = normalizeMatchKey(textPart);
    if (
      key.length >= 4 &&
      ((normBookTitle && (key === normBookTitle || normBookTitle.includes(key) || key.includes(normBookTitle))) ||
        (normAuthor && (key === normAuthor || normAuthor.includes(key) || key.includes(normAuthor))))
    ) {
      return true;
    }
  }

  if (RUNNING_HEADER_NUM_LEFT_RE.test(cleaned) || RUNNING_HEADER_NUM_RIGHT_RE.test(cleaned)) {
    if (/^(chapter|book|part|section|act|volume|letter|lesson)\s+[\divxlcdm]+$/i.test(cleaned)) {
      return false;
    }
    if (/^[ivxlcdm]{1,6}\s+[A-Z]/i.test(cleaned) || /\s+[ivxlcdm]{1,6}$/i.test(cleaned)) {
      return true;
    }
  }

  const exactKey = normalizeMatchKey(cleaned);
  if (
    exactKey.length >= 4 &&
    (exactKey === normBookTitle || exactKey === normAuthor) &&
    (cleaned === cleaned.toUpperCase() || lineIdx > 120)
  ) {
    return true;
  }
  return false;
}

function formatHeadingCase(text: string): string {
  const cleaned = cleanHeadingText(text);
  if (cleaned.length > 4 && cleaned === cleaned.toUpperCase() && /[A-Z]{3,}/.test(cleaned)) {
    return cleaned
      .toLowerCase()
      .split(' ')
      .map((word, idx, arr) => {
        const bare = word.replace(/[^a-z]/g, '');
        if (/^[ivxlcdm]{1,6}$/.test(bare) && idx > 0) {
          return word.toUpperCase();
        }
        if (idx > 0 && idx < arr.length - 1 && MINOR_TITLE_WORDS.has(bare)) {
          return word;
        }
        return word.charAt(0).toUpperCase() + word.slice(1);
      })
      .join(' ');
  }
  return cleaned;
}

function looksLikeProseSentence(text: string, maxChars = 94): boolean {
  const cleaned = cleanInlineText(text);
  if (/^[a-z]/.test(cleaned)) return true;
  const words = cleaned.split(/\s+/);
  if (words.length >= 8) {
    const lowercaseWords = words.filter((w, idx) => idx > 0 && /^[a-z]{3,}/.test(w)).length;
    if (lowercaseWords / words.length >= 0.55 && !/^\d{1,2}[.)]?\s+[A-Z]/.test(cleaned)) {
      return true;
    }
  }
  if (cleaned.length > maxChars) return true;
  if (/[;]\s+[a-z]/.test(cleaned) && words.length >= 7) return true;
  const withoutChapterPrefix = cleaned.replace(/^(?:\d{1,3}|[IVXLCDM]{1,5})[.)]\s+/i, '');
  if (/\.\s+[A-Z][a-z]+/.test(withoutChapterPrefix)) return true;
  return false;
}

function parseTocLine(raw: string): TocEntry | null {
  let line = raw
    .replace(/\u00A0/g, ' ')
    .trim()
    .replace(/^[\^~*•·°]+\s*/, '')
    .trim();
  if (!line || TOC_COLUMN_LABEL_RE.test(line)) return null;
  if (isOcrGarbageLine(line, 0, true)) return null;

  let pageRef: string | undefined;
  const dotLeaderMatch = line.match(/^(.+?)\s*(?:[.\s•·]{3,})([\divxlcdm]{1,6}|[*?0-9]{2,4})\s*$/i);
  if (dotLeaderMatch) {
    line = dotLeaderMatch[1].trim();
    const rawRef = dotLeaderMatch[2].trim();
    if (/^(\d{1,4}|[ivxlcdm]{1,6})$/i.test(rawRef)) {
      pageRef = rawRef;
    }
  } else {
    const spacedNumMatch = line.match(/^(.+?)\s{2,}(\d{1,4}|[ivxlcdm]{1,6})\s*$/i);
    if (spacedNumMatch) {
      line = spacedNumMatch[1].trim();
      pageRef = spacedNumMatch[2].trim();
    } else {
      const trailingNumMatch = line.match(/^([A-Za-z].{2,75}?)\s+(\d{1,4}|[ivxlcdm]{1,5})$/i);
      if (
        trailingNumMatch &&
        !/^(part|book|chapter|law|rule|act|section|volume)\s+[\divxlcdm]+$/i.test(line)
      ) {
        const candidateNum = trailingNumMatch[2];
        if (!/^(18|19|20)\d{2}$/.test(candidateNum)) {
          line = trailingNumMatch[1].trim();
          pageRef = candidateNum.trim();
        }
      }
    }
  }

  line = line.replace(/(\s*[.•·]){2,}.*$/, '').replace(/\.+$/, '').trim();
  line = cleanHeadingText(line);
  if (!line || line.length < 2 || line.length > 96) return null;
  if (TOC_COLUMN_LABEL_RE.test(line)) return null;
  if (/^\d{1,4}$/.test(line) || ROMAN_RE.test(line)) return null;

  if (looksLikeProseSentence(line, 94) && !/^(appendix|chapter|part|book|section)\b|^\d{1,3}[.)]\s/i.test(line)) {
    return null;
  }
  if (/[”"]\s+[a-z]+\s+[A-Z]/.test(line)) return null;

  if (
    /^(part\s+([\divxlcdm]+|one|two|three|four|five|six)(?:\s*[.:—–-]\s*.+)?|the\s+(1st|2nd|3rd|4th|5th|first|second|third|fourth|fifth)\s+law|section\s+[\divxlcdm]+(?:\s*[.:—–-]\s*.+)?|fundamentals|the\s+fundamentals|advanced\s+tactics)$/i.test(
      line
    )
  ) {
    return {
      label: formatHeadingCase(line),
      pageRef,
      isSection: true,
    };
  }

  const numberedChapter = line.match(
    /^((?:chapter|book|lesson|rule|law|letter|essay)\s+[\divxlcdm]+)[.:\s—–-]+(.+)$/i
  );
  if (numberedChapter) {
    return {
      number: numberedChapter[1].replace(/\s+/g, ' ').trim(),
      label: formatHeadingCase(numberedChapter[2]),
      pageRef,
    };
  }

  const numericPrefix = line.match(/^(\d{1,2}|[IVXLCDM]{1,5})[.)]?\s+([A-Z].{2,88})$/);
  if (numericPrefix) {
    return {
      number: numericPrefix[1],
      label: formatHeadingCase(numericPrefix[2]),
      pageRef,
    };
  }

  return {
    label: formatHeadingCase(line),
    pageRef,
  };
}

interface ExtractedToc {
  entries: TocEntry[];
  startLine: number;
  endLine: number;
}

function extractRawTableOfContents(lines: string[]): ExtractedToc | null {
  const scanLimit = Math.min(lines.length, 650);
  let headerIdx = -1;

  for (let i = 0; i < scanLimit; i++) {
    const t = cleanInlineText(lines[i]);
    if (TOC_HEADER_RE.test(t)) {
      headerIdx = i;
      break;
    }
  }

  if (headerIdx === -1) return null;

  const entries: TocEntry[] = [];
  const orphanPageRefs: string[] = [];
  let endLine = headerIdx;
  let consecutiveBlanks = 0;
  let consecutiveSkips = 0;

  for (let i = headerIdx + 1; i < Math.min(lines.length, headerIdx + 240); i++) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      consecutiveBlanks++;
      if (consecutiveBlanks >= 5 && entries.length >= 3) {
        let nextNonEmptyIdx = -1;
        for (let k = i + 1; k < Math.min(lines.length, i + 22); k++) {
          if (lines[k].trim()) {
            nextNonEmptyIdx = k;
            break;
          }
        }
        if (nextNonEmptyIdx === -1) break;
        const peekTrimmed = lines[nextNonEmptyIdx].trim();
        const peekKey = normalizeMatchKey(cleanInlineText(peekTrimmed));
        const peekRepeatedEarly = entries.slice(0, 5).some((e) => {
          const eKey = normalizeMatchKey(e.label);
          if (eKey.length < 5) return false;
          if (peekKey === eKey) return true;
          if (/\d$/.test(eKey) || /\d$/.test(peekKey)) return false;
          return peekKey.length >= 6 && (eKey.startsWith(peekKey) || peekKey.startsWith(eKey));
        });
        if (peekRepeatedEarly || !parseTocLine(lines[nextNonEmptyIdx])) {
          break;
        }
      }
      continue;
    }
    consecutiveBlanks = 0;

    if (/^[a-z]/.test(trimmed)) {
      break;
    }

    const cleanedForCheck = cleanInlineText(trimmed);
    if (entries.length >= 3 && SECTION_RUNNING_HEADER_RE.test(cleanedForCheck)) {
      break;
    }

    const nextTrimmed = lines[i + 1]?.trim() ?? '';
    if (
      entries.length >= 3 &&
      nextTrimmed.length > 0 &&
      /^[a-z]/.test(nextTrimmed) &&
      !/^\d{1,2}\s+[A-Z]/.test(trimmed)
    ) {
      break;
    }

    if (TOC_COLUMN_LABEL_RE.test(cleanedForCheck)) {
      endLine = i;
      continue;
    }

    if (/^\d{1,4}$/.test(trimmed) || (ROMAN_RE.test(trimmed) && trimmed.length <= 5)) {
      orphanPageRefs.push(trimmed);
      endLine = i;
      continue;
    }

    if (entries.length >= 4) {
      const curKey = normalizeMatchKey(cleanedForCheck);
      const repeatedEarly = entries.slice(0, 5).some((e) => {
        const eKey = normalizeMatchKey(e.label);
        if (eKey.length < 5) return false;
        if (curKey === eKey) return true;
        if (/\d$/.test(eKey) || /\d$/.test(curKey)) return false;
        return curKey.length >= 6 && (eKey.startsWith(curKey) || curKey.startsWith(eKey));
      });
      if (repeatedEarly) {
        break;
      }
    }

    const parsed = parseTocLine(raw);
    if (parsed) {
      const prevEntry = entries[entries.length - 1];
      if (
        prevEntry &&
        /\bX$/i.test(prevEntry.label) &&
        /\bXL$/i.test(parsed.label)
      ) {
        parsed.label = parsed.label.replace(/\bXL$/i, 'XI');
      }
      entries.push(parsed);
      endLine = i;
      consecutiveSkips = 0;
    } else if (
      isOcrGarbageLine(trimmed, i, true) ||
      (!looksLikeProseSentence(cleanedForCheck) && consecutiveSkips < 2)
    ) {
      endLine = i;
      consecutiveSkips++;
    } else if (entries.length >= 4) {
      break;
    }
  }

  if (entries.length < 3) return null;

  if (orphanPageRefs.length >= 3) {
    const targets = entries.filter((e) => !e.isSection && !e.pageRef);
    if (Math.abs(targets.length - orphanPageRefs.length) <= 3) {
      const count = Math.min(targets.length, orphanPageRefs.length);
      for (let i = 0; i < count; i++) {
        targets[i].pageRef = orphanPageRefs[i];
      }
    }
  }

  return {
    entries,
    startLine: headerIdx,
    endLine,
  };
}

/** Collect a 1-to-3 line wrapped title immediately following a chapter number or label */
function collectWrappedHeadingTitle(
  lines: string[],
  startSearchIdx: number,
  maxBlankGap = 3
): { title: string; endLineIdx: number } | null {
  let start = startSearchIdx;
  while (start < lines.length && lines[start].trim() === '' && start <= startSearchIdx + maxBlankGap) {
    start++;
  }
  if (start >= lines.length || !lines[start].trim()) return null;

  const collected: string[] = [];
  let cursor = start;
  while (cursor < lines.length && collected.length < 3) {
    const t = lines[cursor].trim();
    if (!t) break;
    if (DIVIDER_RE.test(t) || isOcrGarbageLine(t, cursor)) break;
    // Stop before swallowing a prose paragraph opener
    if (
      /^[a-z]/.test(t) ||
      looksLikeProseSentence(t, 84) ||
      (collected.length > 0 && /[.!?]["”’]?$/.test(collected[collected.length - 1]))
    ) {
      break;
    }
    if (t.length > 82 || (!isCleanTitleCaseLine(t, 82, 12) && t !== t.toUpperCase())) {
      break;
    }
    collected.push(t);
    cursor++;
  }

  if (collected.length === 0) return null;

  const afterLine = cursor < lines.length ? lines[cursor].trim() : '';
  const afterIsBlank = afterLine.length === 0;
  // If not separated by a blank line, only accept when the following line clearly begins prose (or wrapped prose sentence)
  const afterStartsProse =
    afterLine.length >= 28 &&
    (/^[A-Z][a-z]/.test(afterLine) || /^[“"]/.test(afterLine)) &&
    looksLikeProseSentence(afterLine, 120);

  if (!afterIsBlank && !afterStartsProse) return null;

  const joined = cleanHeadingText(collected.join(' '));
  if (joined.length < 3 || joined.length > 105) return null;
  if (isOcrGarbageLine(joined, start)) return null;
  if (CHAPTER_LABEL_RE.test(joined) || PART_HEADING_RE.test(joined)) return null;
  if (!isCleanTitleCaseLine(joined, 105, 16)) return null;
  if (looksLikeProseSentence(joined, 108)) return null;

  return {
    title: formatHeadingCase(joined),
    endLineIdx: cursor - 1,
  };
}

function classifyHeadingLine(
  trimmed: string,
  prevBlank: boolean,
  nextBlank: boolean,
  tocEntries: TocEntry[],
  nextLineTrimmed = ''
):
  | { kind: 'part'; eyebrow?: string; text: string }
  | { kind: 'chapter'; eyebrow?: string; text: string }
  | { kind: 'subheading'; text: string }
  | null {
  if (!prevBlank) return null;

  const { text: unwrapped, wasEmphasized } = stripEmphasisWrapper(trimmed);
  const cleaned = cleanHeadingText(unwrapped);
  if (cleaned.length < 2 || cleaned.length > 94) return null;
  if (SECTION_RUNNING_HEADER_RE.test(cleaned)) return null;

  const isolatedOrEmphasized = nextBlank || wasEmphasized;

  // 1. Exact match against the book's own Table of Contents entries
  if (isolatedOrEmphasized && tocEntries.length > 0 && cleaned.length >= 4) {
    const lineKey = normalizeMatchKey(cleaned);
    if (lineKey.length >= 4) {
      const tocHit = tocEntries.find((entry) => {
        const eKey = normalizeMatchKey(entry.label);
        if (eKey.length < 4) return false;
        if (eKey === lineKey) return true;
        if (entry.number) {
          const fullKey = normalizeMatchKey(`${entry.number} ${entry.label}`);
          if (fullKey === lineKey) return true;
        }
        return false;
      });
      if (tocHit) {
        if (tocHit.isSection) {
          return { kind: 'part', text: formatHeadingCase(tocHit.label) };
        }
        return {
          kind: 'chapter',
          eyebrow: tocHit.number
            ? /^\d+[.)]?$/.test(tocHit.number.trim())
              ? `CHAPTER ${Number(tocHit.number.replace(/[.)]/g, ''))}`
              : tocHit.number.toUpperCase()
            : undefined,
          text: formatHeadingCase(tocHit.label),
        };
      }
    }
  }

  // 2. Part / Book / Law heading
  const partMatch = cleaned.match(PART_HEADING_RE);
  if (partMatch) {
    const rawLabel = (partMatch[1] || partMatch[2] || '').trim();
    const rest = (partMatch[3] ?? '').trim();
    if (rest) {
      if (looksLikeProseSentence(rest) || /^[a-z]/.test(rest) || /\.$/.test(rest) || !isCleanTitleCaseLine(rest)) {
        return null;
      }
      return {
        kind: 'part',
        eyebrow: rawLabel.toUpperCase(),
        text: formatHeadingCase(rest),
      };
    }
    return { kind: 'part', text: formatHeadingCase(rawLabel) };
  }

  // 3. Chapter / Lesson / Letter heading
  const chMatch = cleaned.match(CHAPTER_LABEL_RE);
  if (chMatch) {
    const rawLabel = chMatch[1].trim();
    const rest = (chMatch[2] ?? '').trim();
    if (rest) {
      if (looksLikeProseSentence(rest) || /^[a-z]/.test(rest) || !isCleanTitleCaseLine(rest)) {
        return null;
      }
      return {
        kind: 'chapter',
        eyebrow: rawLabel.toUpperCase(),
        text: formatHeadingCase(rest),
      };
    }
    return { kind: 'chapter', text: formatHeadingCase(rawLabel) };
  }

  // 4. Standalone major sections (Introduction, Preface, Conclusion, Appendix, etc.)
  const majorMatch = cleaned.match(STANDALONE_MAJOR_HEADING_RE);
  if (majorMatch && (isolatedOrEmphasized || !/[.;,]$/.test(cleaned))) {
    const main = formatHeadingCase(majorMatch[1]);
    const rest = (majorMatch[2] ?? '').trim();
    if (rest.length >= 2) {
      if (looksLikeProseSentence(rest) || !isCleanTitleCaseLine(rest)) return null;
      return { kind: 'chapter', eyebrow: main.toUpperCase(), text: formatHeadingCase(rest) };
    }
    return { kind: 'chapter', text: main };
  }

  // 4b. Numbered chapter ("1. The Power of Habits", "01. Introduction", "1) Title")
  // Recognizes numbered headings with blank lines OR even immediately followed by a prose paragraph
  const numInline = cleaned.match(NUMBERED_INLINE_CHAPTER_RE);
  if (numInline) {
    const numMarker = (numInline[1] || numInline[2] || '').trim();
    const rest = (numInline[3] || '').trim();
    const nextLooksLikeSequentialListItem =
      !nextBlank && /^\d{1,2}[.)]\s+/.test(nextLineTrimmed.trim());
    const looksTitleOrCaps =
      isCleanTitleCaseLine(rest, 90, 14) ||
      (rest.length >= 3 && rest === rest.toUpperCase() && /[A-Z]{2,}/.test(rest));
    if (
      !nextLooksLikeSequentialListItem &&
      rest.length >= 3 &&
      !looksLikeProseSentence(rest, 90) &&
      !/[.,;]$/.test(rest) &&
      looksTitleOrCaps
    ) {
      return {
        kind: 'chapter',
        eyebrow: /^\d+$/.test(numMarker) ? `CHAPTER ${Number(numMarker)}` : numMarker.toUpperCase(),
        text: formatHeadingCase(rest),
      };
    }
  }

  // 5. Standalone Roman numeral chapter marker ("I", "IV", "XII") strictly isolated by blank lines
  if (/^[IVXLCDM]{1,6}\.?$/.test(cleaned) && nextBlank) {
    return { kind: 'chapter', text: cleaned.replace(/\.$/, '') };
  }

  // 5b. Explicit Bold / Markdown Heading (**Title**, __Title__, # Title)
  if (
    wasEmphasized &&
    cleaned.length >= 3 &&
    cleaned.length <= 84 &&
    !looksLikeProseSentence(cleaned, 84) &&
    !/[.;,]$/.test(cleaned) &&
    (isCleanTitleCaseLine(cleaned, 84, 13) ||
      (cleaned === cleaned.toUpperCase() && /[A-Z]{3,}/.test(cleaned)))
  ) {
    return { kind: 'chapter', text: formatHeadingCase(cleaned) };
  }

  // 6. Short ALL-CAPS subheading or title
  if (
    nextBlank &&
    cleaned.length >= 5 &&
    cleaned.length <= 58 &&
    cleaned === cleaned.toUpperCase() &&
    /[A-Z]{3,}/.test(cleaned) &&
    !/^\d+$/.test(cleaned) &&
    !/[.!?,;:-]$/.test(cleaned) &&
    !/[^A-Z0-9\s'’&—–-]/.test(cleaned)
  ) {
    return { kind: 'subheading', text: formatHeadingCase(cleaned) };
  }

  // 7. Short Title-Case standalone subheading strictly surrounded by blank lines
  if (
    nextBlank &&
    cleaned.length >= 4 &&
    cleaned.length <= 58 &&
    !/[.,;:!-]$/.test(cleaned) &&
    !/^[“"'\(\[]/.test(cleaned) &&
    !/\b(to|for|of|in|on|at|by|with|from|and|or|but|the|a|an|is|are|was|were)$/i.test(cleaned) &&
    !/\b(isbn|copyright|edition|penguin|random house|publisher|press|rights reserved)\b/i.test(cleaned) &&
    isCleanTitleCaseLine(cleaned) &&
    cleaned.split(' ').length >= 2 &&
    cleaned.split(' ').length <= 9
  ) {
    return { kind: 'subheading', text: formatHeadingCase(cleaned) };
  }

  return null;
}

function estimateBlockWeight(block: ReaderPageBlock): number {
  switch (block.type) {
    case 'title-page':
    case 'toc-page':
      return 999;
    case 'part-heading':
      return 58;
    case 'chapter-heading':
      return 50;
    case 'subheading':
      return 24;
    case 'divider':
      return 16;
    case 'quote':
      return block.text.split(/\s+/).filter(Boolean).length + 18;
    case 'list-item':
      return block.text.split(/\s+/).filter(Boolean).length + 8;
    case 'dialogue':
    case 'paragraph':
      return block.text.split(/\s+/).filter(Boolean).length + 6;
  }
}

function countBlockWords(block: ReaderPageBlock): number {
  switch (block.type) {
    case 'title-page':
      return block.title.split(/\s+/).filter(Boolean).length;
    case 'toc-page':
      return block.entries.reduce(
        (sum, e) => sum + e.label.split(/\s+/).filter(Boolean).length,
        1
      );
    case 'part-heading':
    case 'chapter-heading':
    case 'subheading':
    case 'paragraph':
    case 'dialogue':
    case 'quote':
    case 'list-item':
      return block.text.split(/\s+/).filter(Boolean).length;
    case 'divider':
      return 0;
  }
}

function wordOverlapRatio(keyA: string, keyB: string): number {
  const wordsA = keyA.split(' ').filter((w) => w.length > 2);
  const wordsB = new Set(keyB.split(' ').filter((w) => w.length > 2));
  if (wordsA.length === 0 || wordsB.size === 0) return 0;
  let hits = 0;
  for (const w of wordsA) {
    if (wordsB.has(w)) hits++;
  }
  return hits / wordsA.length;
}

/** Monotonically resolve every Table of Contents entry to its exact reader page index */
function resolveTocEntryTargets(
  tocEntries: TocEntry[],
  bodyChapters: ReaderChapter[],
  bodyPages: ReaderPageBlock[][],
  pageOffset: number
): TocEntry[] {
  const totalBodyPages = bodyPages.length;
  const matchedBodyPages: (number | undefined)[] = new Array(tocEntries.length).fill(undefined);

  // Pass 1: Direct high-confidence matches against detected chapters/parts (enforcing monotonic order!)
  let minBodyPage = 0;
  for (let idx = 0; idx < tocEntries.length; idx++) {
    const entry = tocEntries[idx];
    if (typeof entry.targetPageIndex === 'number') {
      matchedBodyPages[idx] = entry.targetPageIndex;
      minBodyPage = Math.max(minBodyPage, entry.targetPageIndex);
      continue;
    }

    const entryKey = normalizeMatchKey(entry.label);
    const entryNum = extractChapterNumFromString(entry.number);
    if (!entryKey || entryKey.length < 3) continue;

    const isNumberedSectionKey = /^(book|part|chapter|section|law)\s+\d+$/.test(entryKey);

    const hit = bodyChapters.find((ch) => {
      if (ch.pageIndex < minBodyPage) return false;
      const chKey = normalizeMatchKey(ch.title);
      const chNum = extractChapterNumFromString(ch.eyebrow);

      // Exact chapter number match when both have chapter numbers (e.g. "6" === "CHAPTER 6")
      if (entryNum && chNum && entryNum === chNum) {
        return true;
      }

      if (!chKey || chKey.length < 3) return false;
      if (chKey === entryKey) return true;

      if (isNumberedSectionKey || /^(book|part|chapter|section|law)\s+\d+$/.test(chKey)) {
        return false;
      }

      if (
        entryKey.length >= 6 &&
        chKey.length >= 6 &&
        (chKey.includes(entryKey) || entryKey.includes(chKey))
      ) {
        return true;
      }

      return wordOverlapRatio(entryKey, chKey) >= 0.65;
    });

    if (hit) {
      matchedBodyPages[idx] = hit.pageIndex;
      minBodyPage = hit.pageIndex;
    }
  }

  // Pass 2: Bounded window search inside body pages for any still-unmatched entry!
  // Searching ONLY between previous matched chapter and next matched chapter prevents jumping to appendices/summaries!
  for (let idx = 0; idx < tocEntries.length; idx++) {
    if (matchedBodyPages[idx] !== undefined) continue;
    const entry = tocEntries[idx];
    const entryKey = normalizeMatchKey(entry.label);
    if (!entryKey || entryKey.length < 4) continue;

    let lowerBound = 0;
    for (let j = idx - 1; j >= 0; j--) {
      if (matchedBodyPages[j] !== undefined) {
        lowerBound = matchedBodyPages[j]!;
        break;
      }
    }
    let upperBound = totalBodyPages - 1;
    for (let j = idx + 1; j < tocEntries.length; j++) {
      if (matchedBodyPages[j] !== undefined) {
        upperBound = matchedBodyPages[j]!;
        break;
      }
    }

    const isNumberedSectionKey = /^(book|part|chapter|section|law)\s+\d+$/.test(entryKey);

    // 2a. Check headings/subheadings inside [lowerBound, upperBound]
    let foundPage: number | undefined;
    for (let p = lowerBound; p <= upperBound; p++) {
      const hasHeadingHit = bodyPages[p].some((b) => {
        if (b.type === 'chapter-heading' || b.type === 'part-heading' || b.type === 'subheading') {
          const bKey = normalizeMatchKey(b.text);
          if (!bKey) return false;
          if (bKey === entryKey) return true;
          if (isNumberedSectionKey) return false;
          return wordOverlapRatio(entryKey, bKey) >= 0.6;
        }
        return false;
      });
      if (hasHeadingHit) {
        foundPage = p;
        break;
      }
    }

    // 2b. Check first 3 paragraphs/blocks of each page inside [lowerBound, upperBound]
    // (catches OCR-smudged chapter titles or "Introduction" starting on page 1 of body)
    if (foundPage === undefined && !entry.isSection) {
      if (entryKey === 'introduction' && lowerBound === 0) {
        foundPage = 0;
      } else {
        for (let p = lowerBound; p <= upperBound; p++) {
          const topBlocks = bodyPages[p].slice(0, 4);
          const hasProseHit = topBlocks.some((b) => {
            if (b.type !== 'paragraph' && b.type !== 'subheading') return false;
            const snippet = normalizeMatchKey(b.text.slice(0, 140));
            if (isNumberedSectionKey) {
              return snippet.startsWith(entryKey) || snippet.includes(` ${entryKey} `);
            }
            return wordOverlapRatio(entryKey, snippet) >= 0.72;
          });
          if (hasProseHit) {
            foundPage = p;
            break;
          }
        }
      }
    }

    if (foundPage !== undefined) {
      matchedBodyPages[idx] = foundPage;
    }
  }

  // Pass 3: Link any unmatched section divider ([SEC] like "The Fundamentals", "The 1st Law")
  // directly to the first matched chapter immediately below it!
  for (let idx = tocEntries.length - 1; idx >= 0; idx--) {
    if (matchedBodyPages[idx] !== undefined) continue;
    if (!tocEntries[idx].isSection) continue;
    for (let j = idx + 1; j < tocEntries.length; j++) {
      if (matchedBodyPages[j] !== undefined) {
        matchedBodyPages[idx] = matchedBodyPages[j];
        break;
      }
    }
  }

  // Build final TOC entries with 100% real clickable reader page numbers
  return tocEntries.map((entry, idx) => {
    const bodyIdx = matchedBodyPages[idx];
    if (typeof bodyIdx === 'number') {
      const finalIdx = bodyIdx + pageOffset;
      return {
        ...entry,
        targetPageIndex: finalIdx,
        pageRef: String(finalIdx + 1),
      };
    }
    // Never show stale mismatched printed page numbers if unlinked
    return {
      ...entry,
      targetPageIndex: undefined,
      pageRef: undefined,
    };
  });
}

const FRONTMATTER_BOILERPLATE_RE =
  /\b(isbn|all rights reserved|copyright\s*[©(]|authorized edition|cataloging-in-publication|library of congress|printed in the united states|penguin random house|penguin publishing|first published in|cover design by|set in\s+[a-z]+\s+by|ebook edition|thank you for buying)\b/i;

function isFrontmatterBoilerplateLine(trimmed: string, lineIdx: number): boolean {
  if (lineIdx > 120) return false;
  return FRONTMATTER_BOILERPLATE_RE.test(trimmed);
}

function findNextProseLine(
  lines: string[],
  startIdx: number,
  normBookTitle: string,
  normAuthor: string
): string {
  const limit = Math.min(lines.length, startIdx + 12);
  for (let k = startIdx; k < limit; k++) {
    const t = lines[k]?.trim() ?? '';
    if (!t) continue;
    if (isOcrGarbageLine(t, k, false)) continue;
    if (isRunningHeaderLine(t, normBookTitle, normAuthor, k)) continue;
    return t;
  }
  return '';
}

function stripGutenbergMarkers(rawLines: string[]): string[] {
  let start = 0;
  const startScanLimit = Math.min(rawLines.length, 320);
  for (let i = 0; i < startScanLimit; i++) {
    if (/\*\*\*\s*START OF (THIS|THE) PROJECT GUTENBERG/i.test(rawLines[i])) {
      start = i + 1;
      break;
    }
  }

  let end = rawLines.length;
  const endScanStart = Math.max(start, rawLines.length - 480);
  for (let i = rawLines.length - 1; i >= endScanStart; i--) {
    if (/\*\*\*\s*END OF (THIS|THE) PROJECT GUTENBERG/i.test(rawLines[i])) {
      end = i;
      break;
    }
  }

  return rawLines.slice(start, end);
}

/** Parse raw book text into an authentic printed-book structure */
function parseAndPaginateBookText(
  rawText: string,
  meta: {
    title: string;
    author: string;
    year?: string;
    coverUrl?: string;
    fallbackCoverUrl?: string;
  },
  wordsPerPage = 400
): {
  pages: ReaderPageBlock[][];
  chapters: ReaderChapter[];
  wordCount: number;
} {
  const normalized = rawText
    .replace(/\uFEFF/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\f/g, '\n\n')
    .replace(/([a-zA-Z])-\n+\s*([a-zA-Z])/g, '$1$2');

  const lines = stripGutenbergMarkers(normalized.split('\n'));
  const { title: mainTitle, subtitle: mainSubtitle } = splitTitleAndSubtitle(meta.title);
  const normBookTitle = normalizeMatchKey(mainTitle);
  const normAuthor = normalizeMatchKey(meta.author);

  const sampleLengths = lines
    .slice(0, 800)
    .map((l) => l.trim().length)
    .filter((len) => len >= 35 && len <= 110);
  const avgLineLen =
    sampleLengths.length > 20
      ? sampleLengths.reduce((a, b) => a + b, 0) / sampleLengths.length
      : 68;

  // Step 1: Detect raw Table of Contents section near start of book
  const extractedToc = extractRawTableOfContents(lines);
  const tocHints = extractedToc?.entries ?? [];

  // Step 2: Walk raw lines starting cleanly after TOC/cover/copyright boilerplate
  const bodyBlocks: ReaderPageBlock[] = [];
  let buffer: string[] = [];
  let prevRawLineLength = 0;

  const pushToBuffer = (chunk: string) => {
    if (buffer.length > 0) {
      const last = buffer[buffer.length - 1];
      if (/[a-zA-Z]-$/.test(last) && !/--$/.test(last) && /^[a-z]/.test(chunk)) {
        buffer[buffer.length - 1] = last.slice(0, -1) + chunk;
        return;
      }
    }
    buffer.push(chunk);
  };

  const flushBuffer = () => {
    if (buffer.length === 0) return;
    let joined = cleanInlineText(buffer.join(' '));
    buffer = [];
    if (joined.length < 2) return;

    if (bodyBlocks.length < 4) {
      if (FRONTMATTER_BOILERPLATE_RE.test(joined)) {
        return;
      }
      const key = normalizeMatchKey(joined);
      if (key && (key === normBookTitle || key === normAuthor || key === `${normBookTitle} ${normAuthor}`)) {
        return;
      }
    }

    const prevBlock = bodyBlocks[bodyBlocks.length - 1];
    if (
      !prevBlock ||
      prevBlock.type === 'chapter-heading' ||
      prevBlock.type === 'part-heading' ||
      prevBlock.type === 'subheading'
    ) {
      joined = fixSplitDropCap(joined);
    }

    const isQuoted =
      (joined.startsWith('“') && joined.endsWith('”')) ||
      (joined.startsWith('"') && joined.endsWith('"'));

    if (isQuoted && joined.length <= 240) {
      bodyBlocks.push({ type: 'dialogue', text: joined });
      return;
    }

    bodyBlocks.push({ type: 'paragraph', text: joined });
  };

  let bodyStartLine =
    extractedToc && extractedToc.endLine < Math.min(lines.length - 10, 560)
      ? extractedToc.endLine + 1
      : 0;

  // Trim stray short TOC tail fragments ("Index", OCR-mangled "About the Author", etc.) right before the first real chapter/intro heading
  if (extractedToc && bodyStartLine > 0) {
    const scanEnd = Math.min(lines.length, bodyStartLine + 28);
    let sawRealProse = false;
    for (let k = bodyStartLine; k < scanEnd; k++) {
      const t = lines[k]?.trim() ?? '';
      if (!t) continue;
      if (isOcrGarbageLine(t, k, false)) continue;
      if (t.length >= 90 && /[.!?]["”’]?$/.test(t)) {
        sawRealProse = true;
        break;
      }
      const prevB = k === bodyStartLine || lines[k - 1].trim().length === 0;
      const nextB = k === lines.length - 1 || lines[k + 1].trim().length === 0;
      const cls = classifyHeadingLine(t, prevB, nextB, tocHints);
      if (!sawRealProse && cls && (cls.kind === 'chapter' || cls.kind === 'part')) {
        bodyStartLine = k;
        break;
      }
    }
  }

  for (let i = bodyStartLine; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      const prevChunk = buffer[buffer.length - 1] ?? '';
      const nextProse =
        buffer.length > 0
          ? findNextProseLine(lines, i + 1, normBookTitle, normAuthor)
          : '';
      const nextStartsContinuation =
        nextProse.length > 0 &&
        classifyHeadingLine(nextProse, true, true, tocHints) === null &&
        !DIVIDER_RE.test(nextProse) &&
        !LIST_ITEM_RE.test(nextProse) &&
        (/^[a-z,(]/.test(nextProse) ||
          (/^[a-zA-Z]-$/.test(prevChunk) && /^[a-z]/.test(nextProse)) ||
          (prevChunk.length >= avgLineLen * 0.58 &&
            !/[.!?:;"”’]$/.test(prevChunk) &&
            !/^(chapter|part|book|section|introduction|preface|conclusion|appendix)\b/i.test(
              nextProse
            )));

      const looksMidSentence =
        buffer.length > 0 &&
        prevChunk.length > 22 &&
        !/[.!?:;"”’]$/.test(prevChunk) &&
        nextStartsContinuation;

      if (!looksMidSentence) {
        flushBuffer();
      }
      continue;
    }

    const prevBlank = i === bodyStartLine || lines[i - 1].trim().length === 0;
    const nextBlank = i === lines.length - 1 || lines[i + 1].trim().length === 0;

    // Step 2a: Detect standalone chapter number ("1", "1.", "01)", "1)") followed by 1-to-3 line wrapped Chapter Title!
    const standaloneNumMatch = trimmed.match(/^(?:0?(\d{1,2}))[.)]?$/);
    if (
      buffer.length === 0 &&
      prevBlank &&
      nextBlank &&
      standaloneNumMatch &&
      Number(standaloneNumMatch[1]) >= 1 &&
      Number(standaloneNumMatch[1]) <= 60
    ) {
      const chapNum = String(Number(standaloneNumMatch[1]));
      const wrapped = collectWrappedHeadingTitle(lines, i + 1, 3);
      if (wrapped) {
        const titleKey = normalizeMatchKey(wrapped.title);
        const isRunningBookOrAuthor =
          titleKey.length >= 4 &&
          ((normBookTitle && (titleKey === normBookTitle || normBookTitle.includes(titleKey) || titleKey.includes(normBookTitle))) ||
            (normAuthor && (titleKey === normAuthor || normAuthor.includes(titleKey) || titleKey.includes(normAuthor))));

        if (!isRunningBookOrAuthor) {
          bodyBlocks.push({
            type: 'chapter-heading',
            eyebrow: `CHAPTER ${chapNum}`,
            text: wrapped.title,
          });
          i = wrapped.endLineIdx;
          continue;
        }
      }
    }

    if (DIVIDER_RE.test(trimmed)) {
      flushBuffer();
      if (bodyBlocks.length > 0 && bodyBlocks[bodyBlocks.length - 1].type !== 'divider') {
        bodyBlocks.push({ type: 'divider' });
      }
      continue;
    }

    if (isOcrGarbageLine(trimmed, i, false)) {
      continue;
    }

    if (isFrontmatterBoilerplateLine(trimmed, i)) {
      continue;
    }

    if (isRunningHeaderLine(trimmed, normBookTitle, normAuthor, i)) {
      continue;
    }

    if (/^[—–-]\s*[A-Z][A-Za-z.\s,'-]{2,45}$/.test(trimmed) && buffer.length === 0) {
      const prevBlock = bodyBlocks[bodyBlocks.length - 1];
      if (
        prevBlock &&
        (prevBlock.type === 'dialogue' || prevBlock.type === 'paragraph') &&
        prevBlock.text.length < 340
      ) {
        bodyBlocks[bodyBlocks.length - 1] = {
          type: 'quote',
          text: prevBlock.text,
          attribution: cleanInlineText(trimmed.replace(/^[—–-]\s*/, '')),
        };
        continue;
      }
    }

    const prevRawTrimmed = i > bodyStartLine ? lines[i - 1].trim() : '';
    const prevWasDivider = prevRawTrimmed.length > 0 && DIVIDER_RE.test(prevRawTrimmed);
    const nextRawTrimmed = lines[i + 1]?.trim() ?? '';
    const heading =
      buffer.length === 0
        ? classifyHeadingLine(trimmed, prevBlank || prevWasDivider, nextBlank, tocHints, nextRawTrimmed)
        : null;

    if (heading) {
      flushBuffer();

      if (bodyBlocks.length < 6) {
        const headingKey = normalizeMatchKey(heading.text);
        if (
          headingKey &&
          (headingKey === normBookTitle ||
            headingKey === normAuthor ||
            headingKey === `by ${normAuthor}` ||
            headingKey === `${normBookTitle} ${normAuthor}`)
        ) {
          continue;
        }
      }

      // Safe multi-line chapter/part title look-ahead
      if ((heading.kind === 'chapter' || heading.kind === 'part') && !heading.eyebrow) {
        const wrapped = collectWrappedHeadingTitle(lines, i + 1, 2);
        if (wrapped) {
          if (heading.kind === 'part') {
            bodyBlocks.push({
              type: 'part-heading',
              eyebrow: heading.text.toUpperCase(),
              text: wrapped.title,
            });
          } else {
            bodyBlocks.push({
              type: 'chapter-heading',
              eyebrow: heading.text.toUpperCase(),
              text: wrapped.title,
            });
          }
          i = wrapped.endLineIdx;
          continue;
        }
      }

      if (heading.kind === 'part') {
        bodyBlocks.push({
          type: 'part-heading',
          eyebrow: heading.eyebrow,
          text: heading.text,
        });
      } else if (heading.kind === 'chapter') {
        bodyBlocks.push({
          type: 'chapter-heading',
          eyebrow: heading.eyebrow,
          text: heading.text,
        });
      } else {
        bodyBlocks.push({
          type: 'subheading',
          text: heading.text,
        });
      }
      continue;
    }

    const listMatch = trimmed.match(LIST_ITEM_RE);
    const prevWasList =
      bodyBlocks.length > 0 && bodyBlocks[bodyBlocks.length - 1].type === 'list-item';
    if (listMatch && (prevBlank || prevWasList) && buffer.length === 0 && listMatch[2].length >= 4) {
      const rawMarker = listMatch[1].trim();
      const marker = /^[•●▪◦‣–-]$/.test(rawMarker) ? '•' : rawMarker;
      bodyBlocks.push({
        type: 'list-item',
        marker,
        text: cleanInlineText(listMatch[2]),
      });
      continue;
    }

    const hasLeadingIndent = /^\s{3,}\S/.test(rawLine) && buffer.length > 0;
    const prevWasShortTerminal =
      buffer.length >= 2 &&
      prevRawLineLength > 0 &&
      prevRawLineLength < avgLineLen * 0.72 &&
      /[.!?"”’]$/.test(buffer[buffer.length - 1]);

    if (hasLeadingIndent || prevWasShortTerminal) {
      flushBuffer();
    }

    pushToBuffer(trimmed);
    prevRawLineLength = trimmed.length;

    if (buffer.length >= 10 && /[.!?"”’]$/.test(trimmed)) {
      flushBuffer();
    }
  }
  flushBuffer();

  // Step 2b: If very few explicit chapters were found, promote isolated multi-word subheadings into chapter headings
  const explicitChapterCount = bodyBlocks.filter(
    (b) => b.type === 'chapter-heading' || b.type === 'part-heading'
  ).length;
  if (explicitChapterCount < 2) {
    let wordsSinceLastPromoted = 999;
    for (let idx = 0; idx < bodyBlocks.length; idx++) {
      const b = bodyBlocks[idx];
      if (b.type === 'subheading' && wordsSinceLastPromoted >= 140 && b.text.split(' ').length >= 2) {
        bodyBlocks[idx] = { type: 'chapter-heading', text: b.text };
        wordsSinceLastPromoted = 0;
      } else {
        wordsSinceLastPromoted += countBlockWords(b);
      }
    }
  }

  // Step 3: Annotate first-paragraph-after-heading for classic book typography
  for (let idx = 0; idx < bodyBlocks.length; idx++) {
    const cur = bodyBlocks[idx];
    if (cur.type !== 'paragraph') continue;
    const prev = idx > 0 ? bodyBlocks[idx - 1] : null;
    if (
      !prev ||
      prev.type === 'chapter-heading' ||
      prev.type === 'part-heading' ||
      prev.type === 'subheading' ||
      prev.type === 'divider'
    ) {
      cur.isFirstAfterHeading = true;
      if (prev && (prev.type === 'chapter-heading' || prev.type === 'part-heading')) {
        cur.isChapterOpener = true;
      }
    }
  }

  // Step 4: Paginate body blocks cleanly (deduplicating repeated part summary mentions)
  const bodyPages: ReaderPageBlock[][] = [];
  const bodyChapters: ReaderChapter[] = [];
  const seenPartKeys = new Set<string>();
  let currentPage: ReaderPageBlock[] = [];
  let currentWeight = 0;
  let totalWords = 0;

  for (let i = 0; i < bodyBlocks.length; i++) {
    let block = bodyBlocks[i];
    const weight = estimateBlockWeight(block);
    totalWords += countBlockWords(block);

    if (block.type === 'part-heading') {
      const partKey = normalizeMatchKey(
        block.eyebrow ? `${block.eyebrow} ${block.text}` : block.text
      );
      if (partKey && seenPartKeys.has(partKey)) {
        block = {
          type: 'subheading',
          text: block.eyebrow ? `${formatHeadingCase(block.eyebrow)}: ${block.text}` : block.text,
        };
      } else if (partKey) {
        seenPartKeys.add(partKey);
      }
    }

    if (block.type === 'part-heading' && currentPage.length > 0 && currentWeight >= 140) {
      bodyPages.push(currentPage);
      currentPage = [];
      currentWeight = 0;
    }

    if (block.type === 'chapter-heading' && currentWeight >= 220) {
      bodyPages.push(currentPage);
      currentPage = [];
      currentWeight = 0;
    }

    if (block.type === 'subheading' && currentWeight > wordsPerPage - 75) {
      bodyPages.push(currentPage);
      currentPage = [];
      currentWeight = 0;
    }

    if (block.type === 'part-heading' && bodyChapters.length < 90) {
      bodyChapters.push({
        eyebrow: block.eyebrow,
        title: block.eyebrow ? `${block.eyebrow} — ${block.text}` : block.text,
        pageIndex: bodyPages.length,
        level: 'part',
      });
    } else if (block.type === 'chapter-heading' && bodyChapters.length < 90) {
      bodyChapters.push({
        eyebrow: block.eyebrow,
        title: block.eyebrow ? `${block.eyebrow}: ${block.text}` : block.text,
        pageIndex: bodyPages.length,
        level: 'chapter',
      });
    }

    if (currentWeight > 0 && currentWeight + weight > wordsPerPage) {
      bodyPages.push(currentPage);
      currentPage = [block];
      currentWeight = weight;
    } else {
      currentPage.push(block);
      currentWeight += weight;
    }
  }

  if (currentPage.length > 0) {
    if (bodyPages.length > 0 && currentWeight < 65) {
      bodyPages[bodyPages.length - 1].push(...currentPage);
    } else {
      bodyPages.push(currentPage);
    }
  }

  // Step 5: Assemble Authentic Frontmatter (Page 1: Cover & Title Page, Page 2+: Aligned Contents Page)
  const frontPages: ReaderPageBlock[][] = [
    [
      {
        type: 'title-page',
        title: mainTitle || meta.title,
        subtitle: mainSubtitle,
        author: meta.author,
        year: meta.year,
        coverUrl: meta.coverUrl,
        fallbackCoverUrl: meta.fallbackCoverUrl,
      },
    ],
  ];

  let tocEntries: TocEntry[] = [];
  if (extractedToc && extractedToc.entries.length >= 3) {
    tocEntries = extractedToc.entries.filter(
      (e) => !/^(title\s+page|copyright|epigraph)$/i.test(e.label)
    );
  }
  if (tocEntries.length < 2 && bodyChapters.length >= 2) {
    tocEntries = bodyChapters.slice(0, 60).map((ch) => ({
      number: ch.eyebrow,
      label: ch.eyebrow
        ? ch.title.replace(`${ch.eyebrow}: `, '').replace(`${ch.eyebrow} — `, '')
        : ch.title,
      isSection: ch.level === 'part',
      targetPageIndex: ch.pageIndex,
    }));
  }

  const TOC_PER_PAGE = 24;
  const tocPageCount =
    tocEntries.length > 0 ? Math.ceil(tocEntries.length / TOC_PER_PAGE) : 0;
  const pageOffset = 1 + tocPageCount;

  const finalChapters: ReaderChapter[] = [
    { title: 'Title Page', pageIndex: 0, level: 'chapter' },
  ];
  if (tocPageCount > 0) {
    finalChapters.push({ title: 'Contents', pageIndex: 1, level: 'chapter' });
  }
  for (const ch of bodyChapters) {
    finalChapters.push({
      ...ch,
      pageIndex: ch.pageIndex + pageOffset,
    });
  }

  const resolvedTocEntries = resolveTocEntryTargets(
    tocEntries,
    bodyChapters,
    bodyPages,
    pageOffset
  );

  for (let p = 0; p < tocPageCount; p++) {
    const slice = resolvedTocEntries.slice(p * TOC_PER_PAGE, (p + 1) * TOC_PER_PAGE);
    frontPages.push([
      {
        type: 'toc-page',
        heading: 'Contents',
        entries: slice,
        continued: p > 0,
      },
    ]);
  }

  const pages = [...frontPages, ...bodyPages];

  return {
    pages,
    chapters: finalChapters,
    wordCount: totalWords,
  };
}

function isFilePublic(file: ArchiveMetadataFile): boolean {
  return file.private !== 'true' && file.private !== true;
}

function applyCoverHintToTitlePage(
  loaded: LoadedBookContent,
  coverUrl: string | undefined,
  fallbackCoverUrl: string
): LoadedBookContent {
  if (!loaded.hasReadableText || loaded.pages.length === 0) return loaded;
  const firstPage = loaded.pages[0];
  if (!firstPage || firstPage.length === 0 || firstPage[0]?.type !== 'title-page') {
    return loaded;
  }
  const tp = firstPage[0];
  const nextCover = coverUrl || tp.coverUrl;
  const nextFallback = tp.fallbackCoverUrl || fallbackCoverUrl;
  if (tp.coverUrl === nextCover && tp.fallbackCoverUrl === nextFallback) {
    return loaded;
  }
  const updatedFirstPage: ReaderPageBlock[] = [
    { ...tp, coverUrl: nextCover, fallbackCoverUrl: nextFallback },
    ...firstPage.slice(1),
  ];
  return {
    ...loaded,
    pages: [updatedFirstPage, ...loaded.pages.slice(1)],
  };
}

export interface EditionLoadProgress {
  stage: 'checking' | 'downloading' | 'formatting' | 'ready';
  percent: number;
  label: string;
}

/** Download and parse the actual book content for an Archive.org edition (with streaming fast-start & in-flight deduplication) */
export async function loadArchiveEditionContent(
  edition: ArchiveEditionSummary,
  signal?: AbortSignal,
  metaHint?: BookMetaHint,
  onPartialReady?: (partial: LoadedBookContent) => void,
  onProgress?: (progress: EditionLoadProgress) => void
): Promise<LoadedBookContent> {
  const resolvedTitle = metaHint?.title?.trim() || edition.title;
  const resolvedAuthor = metaHint?.author?.trim() || edition.creator;
  const resolvedCoverUrl = metaHint?.coverUrl;
  const fallbackCoverUrl = `https://archive.org/services/img/${encodeURIComponent(
    edition.identifier
  )}`;
  const cacheKey = `v4::${edition.identifier}::${resolvedTitle.toLowerCase()}`;
  const cached = contentCache.get(cacheKey);
  if (cached) {
    onProgress?.({ stage: 'ready', percent: 100, label: 'Opening book' });
    return applyCoverHintToTitlePage(cached, resolvedCoverUrl, fallbackCoverUrl);
  }

  const existing = inFlightContent.get(cacheKey);
  if (existing) {
    onProgress?.({ stage: 'downloading', percent: 56, label: 'Preparing readable edition' });
    return existing;
  }

  const fallbackResult: LoadedBookContent = {
    edition,
    pages: [],
    chapters: [],
    wordCount: 0,
    embedUrl: edition.embedUrl,
    hasReadableText: false,
  };

  const task = (async () => {
    try {
      onProgress?.({ stage: 'checking', percent: 24, label: 'Checking edition files' });
      const idbCached = await getCachedBookContent<LoadedBookContent>(cacheKey);
      if (idbCached && idbCached.hasReadableText) {
        onProgress?.({ stage: 'ready', percent: 100, label: 'Opening cached edition' });
        const hydrated = applyCoverHintToTitlePage(
          idbCached,
          resolvedCoverUrl,
          fallbackCoverUrl
        );
        contentCache.set(cacheKey, hydrated);
        return hydrated;
      }

      const rawFiles = await fetchArchiveItemFiles(edition.identifier, signal, 5000);
      if (!rawFiles) {
        return fallbackResult;
      }

      const publicFiles = rawFiles.filter((f) => f.name && isFilePublic(f));

      const textCandidates = publicFiles.filter((f) => {
        const name = (f.name ?? '').toLowerCase();
        const fmt = (f.format ?? '').toLowerCase();
        if (name.endsWith('.gz') || name.includes('hocr') || name.includes('_meta')) {
          return false;
        }
        return fmt === 'djvutxt' || fmt === 'text' || name.endsWith('_djvu.txt') || name.endsWith('.txt');
      });

      const getTextQualityScore = (f: ArchiveMetadataFile) => {
        const n = (f.name ?? '').toLowerCase();
        const size = Number(f.size ?? 0);
        if (!n.endsWith('_djvu.txt') && n.endsWith('.txt') && (size === 0 || size >= 10_000)) {
          return 3;
        }
        if (n.endsWith('_djvu.txt')) return 2;
        return 1;
      };

      const sortedTextFiles = textCandidates.sort((a, b) => {
        const aScore = getTextQualityScore(a);
        const bScore = getTextQualityScore(b);
        if (aScore !== bScore) return bScore - aScore;
        return Number(b.size ?? 0) - Number(a.size ?? 0);
      });

      const chosenTextFile = sortedTextFiles.find((f) => {
        const size = Number(f.size ?? 0);
        return size === 0 || size >= 1500;
      });

      if (!chosenTextFile?.name) {
        contentCache.set(cacheKey, fallbackResult);
        return fallbackResult;
      }

      onProgress?.({ stage: 'downloading', percent: 36, label: 'Fetching book text' });

      const fileUrl = `${ARCHIVE_DOWNLOAD_BASE}/${encodeURIComponent(
        edition.identifier
      )}/${encodeURIComponent(chosenTextFile.name)}`;

      const fileSize = Number(chosenTextFile.size ?? 0);
      const headers: Record<string, string> = {};
      if (fileSize > 1_200_000) {
        headers.Range = 'bytes=0-1200000';
      }

      const textRes = await fetch(fileUrl, { signal, headers });
      if (!textRes.ok && textRes.status !== 206) {
        contentCache.set(cacheKey, fallbackResult);
        return fallbackResult;
      }

      const expectedBytes =
        fileSize > 0
          ? Math.min(fileSize, 1_200_000)
          : Number(textRes.headers.get('content-length') ?? 0);

      let rawText = '';
      // Stream progressively so the opening ~18 pages display immediately while the rest finishes loading
      if (textRes.body && typeof textRes.body.getReader === 'function') {
        const reader = textRes.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let bytesReceived = 0;
        let emittedFirstPartial = false;
        let emittedSecondPartial = false;
        let abortedForLanguage = false;
        let lastEmittedPct = 36;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            bytesReceived += value.byteLength;
            rawText += decoder.decode(value, { stream: true });

            if (onProgress) {
              const nextPct =
                expectedBytes > 0
                  ? Math.min(84, Math.round(36 + (bytesReceived / expectedBytes) * 48))
                  : Math.min(82, Math.round(36 + 46 * (1 - Math.exp(-bytesReceived / 280_000))));
              if (nextPct >= lastEmittedPct + 2) {
                lastEmittedPct = nextPct;
                onProgress({
                  stage: 'downloading',
                  percent: nextPct,
                  label: 'Downloading readable text',
                });
              }
            }

            if (onPartialReady && !emittedFirstPartial && bytesReceived >= 22_000) {
              if (looksNonEnglishText(rawText)) {
                abortedForLanguage = true;
                try {
                  await reader.cancel();
                } catch {
                  // Ignore cancel errors
                }
                break;
              }
              if (fileSize === 0 || fileSize > 42_000) {
                emittedFirstPartial = true;
                const partialParsed = parseAndPaginateBookText(rawText, {
                  title: resolvedTitle,
                  author: resolvedAuthor,
                  year: edition.year,
                  coverUrl: resolvedCoverUrl,
                  fallbackCoverUrl,
                });
                if (partialParsed.pages.length > 2 && partialParsed.wordCount >= 220) {
                  onProgress?.({ stage: 'ready', percent: 100, label: 'Opening book' });
                  onPartialReady({
                    edition,
                    pages: partialParsed.pages,
                    chapters: partialParsed.chapters,
                    wordCount: partialParsed.wordCount,
                    embedUrl: edition.embedUrl,
                    hasReadableText: true,
                  });
                }
              }
            } else if (
              onPartialReady &&
              !emittedSecondPartial &&
              bytesReceived >= 165_000 &&
              fileSize > 260_000
            ) {
              emittedSecondPartial = true;
              const midParsed = parseAndPaginateBookText(rawText, {
                title: resolvedTitle,
                author: resolvedAuthor,
                year: edition.year,
                coverUrl: resolvedCoverUrl,
                fallbackCoverUrl,
              });
              if (midParsed.pages.length > 4) {
                onPartialReady({
                  edition,
                  pages: midParsed.pages,
                  chapters: midParsed.chapters,
                  wordCount: midParsed.wordCount,
                  embedUrl: edition.embedUrl,
                  hasReadableText: true,
                });
              }
            }
          }
        }
        if (abortedForLanguage) {
          contentCache.set(cacheKey, fallbackResult);
          return fallbackResult;
        }
        rawText += decoder.decode();
      } else {
        rawText = await textRes.text();
      }

      if (looksNonEnglishText(rawText)) {
        contentCache.set(cacheKey, fallbackResult);
        return fallbackResult;
      }

      onProgress?.({ stage: 'formatting', percent: 90, label: 'Formatting pages & chapters' });

      const { pages, chapters, wordCount } = parseAndPaginateBookText(rawText, {
        title: resolvedTitle,
        author: resolvedAuthor,
        year: edition.year,
        coverUrl: resolvedCoverUrl,
        fallbackCoverUrl,
      });

      const loaded: LoadedBookContent = {
        edition,
        pages,
        chapters,
        wordCount,
        embedUrl: edition.embedUrl,
        hasReadableText: pages.length > 1 && wordCount >= 120,
      };

      onProgress?.({ stage: 'ready', percent: 100, label: 'Opening book' });

      contentCache.set(cacheKey, loaded);
      if (loaded.hasReadableText) {
        void setCachedBookContent(cacheKey, loaded);
      }
      return loaded;
    } catch {
      return fallbackResult;
    }
  })();

  inFlightContent.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inFlightContent.delete(cacheKey);
  }
}

/** Silently prefetch and pre-parse the top readable edition while user views cards or details */
export function prefetchBookForReader(
  title: string,
  author: string,
  bookId?: string,
  iaIds?: string[]
): void {
  void (async () => {
    try {
      const editions = await searchArchiveEditions(title, author, undefined, iaIds);
      if (editions.length > 0) {
        const saved = bookId ? getSavedReadingState(bookId) : null;
        const preferred =
          (saved && editions.find((ed) => ed.identifier === saved.editionId)) ||
          editions.find((ed) => ed.hasTextFile) ||
          editions[0];
        await loadArchiveEditionContent(preferred, undefined, { title, author });
      }
      // Silently pre-warm EPUB candidates metadata so toggling EPUB is instant
      const preferredForEpub =
        editions.length > 0
          ? editions.slice(0, 2)
          : (iaIds ?? []).slice(0, 2).map((id) => ({
              identifier: id,
              title,
              creator: author,
            }));
      const { findEpubCandidates } = await import('./epubService');
      await findEpubCandidates(title, author, preferredForEpub);
    } catch {
      // Background prefetch errors are silent
    }
  })();
}

type ProgressSyncHandler = (bookId: string, state: SavedReadingState) => void;
type ProgressRemoveHandler = (bookId: string) => void;
type ProgressClearHandler = () => void;

let onProgressSync: ProgressSyncHandler | null = null;
let onProgressRemove: ProgressRemoveHandler | null = null;
let onProgressClear: ProgressClearHandler | null = null;
const progressSyncTimers = new Map<string, number>();

export function registerReadingSyncHandlers(handlers: {
  onSave?: ProgressSyncHandler;
  onRemove?: ProgressRemoveHandler;
  onClear?: ProgressClearHandler;
}): void {
  onProgressSync = handlers.onSave ?? null;
  onProgressRemove = handlers.onRemove ?? null;
  onProgressClear = handlers.onClear ?? null;
}

export function hydrateReadingStatesFromServer(
  serverMap: Record<string, SavedReadingState>
): Record<string, SavedReadingState> {
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    const localMap = raw ? (JSON.parse(raw) as Record<string, SavedReadingState>) : {};
    const merged: Record<string, SavedReadingState> = { ...localMap };
    for (const [bookId, serverState] of Object.entries(serverMap)) {
      const localState = merged[bookId];
      if (!localState || serverState.updatedAt >= localState.updatedAt) {
        merged[bookId] = serverState;
      }
    }
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(merged));
    return merged;
  } catch {
    return serverMap;
  }
}

export function getSavedReadingState(bookId: string): SavedReadingState | null {
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, SavedReadingState>;
    return map[bookId] ?? null;
  } catch {
    return null;
  }
}

export function getAllSavedReadingStates(): Record<string, SavedReadingState> {
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return {};
    return (JSON.parse(raw) as Record<string, SavedReadingState>) ?? {};
  } catch {
    return {};
  }
}

export function saveReadingState(bookId: string, state: SavedReadingState): void {
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, SavedReadingState>) : {};
    map[bookId] = state;
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }

  if (onProgressSync) {
    const existingTimer = progressSyncTimers.get(bookId);
    if (existingTimer) {
      window.clearTimeout(existingTimer);
    }
    const handler = onProgressSync;
    const timer = window.setTimeout(() => {
      progressSyncTimers.delete(bookId);
      handler(bookId, state);
    }, 350);
    progressSyncTimers.set(bookId, timer);
  }
}

export function removeReadingState(bookId: string): void {
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (raw) {
      const map = JSON.parse(raw) as Record<string, SavedReadingState>;
      if (bookId in map) {
        delete map[bookId];
        window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(map));
      }
    }
  } catch {
    // Ignore storage errors
  }
  onProgressRemove?.(bookId);
}

export function clearAllReadingStates(): void {
  try {
    window.localStorage.removeItem(PROGRESS_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  onProgressClear?.();
}

const PAGE_BOOKMARKS_STORAGE_KEY = 'openpages_page_bookmarks_v1';

export function getPageBookmarks(bookId: string): PageBookmarkItem[] {
  try {
    const raw = window.localStorage.getItem(PAGE_BOOKMARKS_STORAGE_KEY);
    if (!raw) return [];
    const map = JSON.parse(raw) as Record<string, PageBookmarkItem[]>;
    return (map[bookId] ?? []).sort((a, b) => a.pageIndex - b.pageIndex);
  } catch {
    return [];
  }
}

export function savePageBookmarks(bookId: string, items: PageBookmarkItem[]): void {
  try {
    const raw = window.localStorage.getItem(PAGE_BOOKMARKS_STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, PageBookmarkItem[]>) : {};
    map[bookId] = items.sort((a, b) => a.pageIndex - b.pageIndex);
    window.localStorage.setItem(PAGE_BOOKMARKS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

