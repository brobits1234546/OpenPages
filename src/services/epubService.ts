import JSZip from 'jszip';
import { fetchArchiveItemFiles, type ArchiveMetadataFile } from './archiveReaderApi';
import {
  getCachedEpubBuffer,
  getCachedMeta,
  setCachedEpubBuffer,
  setCachedMeta,
} from './readerCache';

export interface EpubCandidate {
  identifier: string;
  title: string;
  creator: string;
  year?: string;
  fileName: string;
  fileSize: number;
  downloadUrl: string;
  fallbackUrl: string;
  source?: string;
}

export interface EpubTocItem {
  id: string;
  label: string;
  href: string;
  depth: number;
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
    docs?: ArchiveSearchDoc[];
  };
}

const ARCHIVE_SEARCH_URL = 'https://archive.org/advancedsearch.php';
const ARCHIVE_CORS_BASE = 'https://cors.archive.org/cors';
const ARCHIVE_DOWNLOAD_BASE = 'https://archive.org/download';

const EPUB_PROGRESS_KEY = 'openpages_epub_progress_v1';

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
  'perubahan',
  'terjemahan',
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

const SECONDARY_WORK_HINTS = [
  'summary',
  'workbook',
  'study guide',
  'book review',
  'key takeaways',
  'analysis of',
  'journal for',
];

const candidatesCache = new Map<string, EpubCandidate[]>();
const inFlightCandidates = new Map<string, Promise<EpubCandidate[]>>();
const epubBufferCache = new Map<string, ArrayBuffer>();
const inFlightBuffers = new Map<string, Promise<ArrayBuffer>>();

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

function isFilePublic(file: ArchiveMetadataFile): boolean {
  return file.private !== 'true' && file.private !== true;
}

function scoreEpubDoc(
  doc: ArchiveSearchDoc,
  targetTitle: string,
  targetAuthor: string
): number {
  const rawTitle = normalizeDocString(doc.title).toLowerCase();
  const rawCreator = normalizeDocString(doc.creator).toLowerCase();
  const cleanTarget = stripSubtitle(targetTitle).toLowerCase();
  const surname = extractAuthorSurname(targetAuthor).toLowerCase();

  let score = 0;

  if (rawTitle === cleanTarget) score += 90;
  else if (cleanTarget && rawTitle.includes(cleanTarget)) score += 60;
  else {
    const words = cleanTarget.split(' ').filter((w) => w.length > 2);
    const matched = words.filter((w) => rawTitle.includes(w)).length;
    score += words.length > 0 ? Math.round((matched / words.length) * 45) : 0;
  }

  if (surname.length > 2 && (rawCreator.includes(surname) || rawTitle.includes(surname))) {
    score += 36;
  }

  const langVal = normalizeDocString(doc.language).toLowerCase();
  if (langVal && (langVal === 'eng' || langVal === 'english')) {
    score += 24;
  } else if (langVal && langVal !== 'eng' && langVal !== 'english') {
    score -= 50;
  }

  const idLower = (doc.identifier ?? '').toLowerCase();
  const combined = `${rawTitle} ${idLower}`;
  if (NON_ENGLISH_HINTS.some((hint) => combined.includes(hint))) {
    score -= 60;
  }
  if (SECONDARY_WORK_HINTS.some((hint) => rawTitle.includes(hint))) {
    score -= 42;
  }

  const downloads = Number(doc.downloads ?? 0);
  if (downloads > 0) {
    score += Math.min(30, Math.round(Math.log10(downloads + 1) * 6));
  }

  return score;
}

const ARCHIVE_EPUB_BOOK_FILTER = [
  'format:(EPUB)',
  'mediatype:(texts)',
  'NOT mediatype:(audio OR movies OR software OR image OR data OR web OR etree)',
  'NOT collection:(inlibrary OR printdisabled)',
  'NOT collection:(journals OR periodicals OR magazines OR magazine_rack OR pulpmagazinearchive OR computermagazines OR newspapers)',
  'NOT collection:(comics OR arxiv OR biostor OR pubmed OR jstor OR government-documents OR usgovernmentmirrors OR fedlink OR NASA_NTRS_Archive)',
  'NOT collection:(manuals OR datasheets OR technicalmanuals OR catalogs OR sheetmusic OR ephemera OR pamphlets)',
].join(' AND ');

const NON_BOOK_EPUB_COLLECTION_RE =
  /(journal|periodical|magazine|newspaper|comic|arxiv|biostor|pubmed|jstor|government-documents|usgovernmentmirrors|nasa_ntrs|fedlink|manual|datasheet|catalog|sheetmusic|ephemera|pamphlet|software|audio|movie|etree|radio)/i;

const NON_BOOK_EPUB_TITLE_RE =
  /\b(worksheet|newsletter|datasheet|press\s*release|technical\s*report|annual\s*report|proceedings\s+of|minutes\s+of|product\s+catalog|user\s+manual|service\s+manual|owner'?s\s+manual|magazine|newspaper|comic\s+book|comic\s+strip|sheet\s+music)\b/i;

function isArchiveBookEpubCandidate(doc: ArchiveSearchDoc, targetTitle: string): boolean {
  if (doc.mediatype && doc.mediatype.toLowerCase() !== 'texts') {
    return false;
  }

  const collections = doc.collection
    ? Array.isArray(doc.collection)
      ? doc.collection
      : [doc.collection]
    : [];
  if (collections.some((c) => NON_BOOK_EPUB_COLLECTION_RE.test(c))) {
    return false;
  }

  const docTitle = normalizeDocString(doc.title).toLowerCase();
  const targetLower = targetTitle.toLowerCase();
  const titleMatch = docTitle.match(NON_BOOK_EPUB_TITLE_RE);
  if (titleMatch && !targetLower.includes(titleMatch[0].toLowerCase())) {
    return false;
  }

  return true;
}

async function runArchiveEpubQuery(
  query: string,
  rows = 8,
  signal?: AbortSignal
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
    if (!res.ok) {
      throw new Error(`EPUB search failed (${res.status})`);
    }
    const data = (await res.json()) as ArchiveSearchResponse;
    return data.response?.docs ?? [];
  } finally {
    globalThis.clearTimeout(timer);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}

async function inspectIdentifierForEpub(
  identifier: string,
  meta: { title: string; creator: string; year?: string },
  signal?: AbortSignal
): Promise<EpubCandidate | null> {
  const safeId = sanitizeIdentifier(identifier);
  if (!safeId) return null;

  try {
    const files = await fetchArchiveItemFiles(safeId, signal, 3500);
    if (!files) return null;

    const epubFiles = files.filter((f) => {
      if (!f.name || !isFilePublic(f)) return false;
      const lower = f.name.toLowerCase();
      return lower.endsWith('.epub') && !lower.includes('_encrypted');
    });

    if (epubFiles.length === 0) return null;

    // Prefer authentic compact reflowable EPUBs (original source or < 12 MB) over huge image-only scan EPUBs
    epubFiles.sort((a, b) => {
      const aOrig = a.source === 'original' ? 1 : 0;
      const bOrig = b.source === 'original' ? 1 : 0;
      if (aOrig !== bOrig) return bOrig - aOrig;

      const aSize = Number(a.size ?? 0);
      const bSize = Number(b.size ?? 0);
      const aCompact = aSize >= 15_000 && aSize <= 12_000_000 ? 1 : 0;
      const bCompact = bSize >= 15_000 && bSize <= 12_000_000 ? 1 : 0;
      if (aCompact !== bCompact) return bCompact - aCompact;

      return aSize - bSize;
    });

    const best = epubFiles[0];
    if (!best.name) return null;

    const encodedId = encodeURIComponent(safeId);
    const encodedName = best.name
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');

    return {
      identifier: safeId,
      title: meta.title,
      creator: meta.creator,
      year: meta.year,
      fileName: best.name,
      fileSize: Number(best.size ?? 0),
      downloadUrl: `${ARCHIVE_CORS_BASE}/${encodedId}/${encodedName}`,
      fallbackUrl: `${ARCHIVE_DOWNLOAD_BASE}/${encodedId}/${encodedName}`,
      source: best.source,
    };
  } catch {
    return null;
  }
}

/** Discover public downloadable EPUB editions for a book */
export async function findEpubCandidates(
  title: string,
  author: string,
  preferredEditions: Array<{ identifier: string; title: string; creator: string; year?: string }> = [],
  signal?: AbortSignal
): Promise<EpubCandidate[]> {
  const cacheKey = `${title.trim().toLowerCase()}::${author.trim().toLowerCase()}`;
  const cached = candidatesCache.get(cacheKey);
  if (cached) return cached;

  const existing = inFlightCandidates.get(cacheKey);
  if (existing) return existing;

  const task = (async () => {
    const idbCandidates = await getCachedMeta<EpubCandidate[]>(`epubCandidates::${cacheKey}`);
    if (idbCandidates && idbCandidates.length > 0) {
      candidatesCache.set(cacheKey, idbCandidates);
      return idbCandidates;
    }

    const baseTitle = stripSubtitle(title);
    const surname = extractAuthorSurname(author);
    const openEpubFilter = ARCHIVE_EPUB_BOOK_FILTER;

    const queries: string[] = [];
    if (baseTitle && surname.length > 2) {
      queries.push(`title:("${baseTitle}") AND creator:(${surname}) AND ${openEpubFilter}`);
    }
    if (baseTitle) {
      queries.push(`title:("${baseTitle}") AND ${openEpubFilter}`);
    }

    const docsMap = new Map<string, ArchiveSearchDoc>();

    if (queries.length > 0) {
      const results = await Promise.allSettled(
        queries.map((q) => runArchiveEpubQuery(q, 8, signal))
      );
      for (const r of results) {
        if (r.status !== 'fulfilled') continue;
        for (const doc of r.value) {
          if (
            doc.identifier &&
            !docsMap.has(doc.identifier) &&
            isArchiveBookEpubCandidate(doc, title)
          ) {
            docsMap.set(doc.identifier, doc);
          }
        }
      }
    }

    // Keyword fallback if exact title EPUB search returned fewer than 2 items
    if (docsMap.size < 2 && !signal?.aborted) {
      const keywords = baseTitle
        .split(' ')
        .filter((w) => w.length > 2)
        .slice(0, 5)
        .join(' ');
      if (keywords) {
        const fallbackQuery =
          surname.length > 2
            ? `title:(${keywords}) AND creator:(${surname}) AND ${openEpubFilter}`
            : `title:(${keywords}) AND ${openEpubFilter}`;
        try {
          const docs = await runArchiveEpubQuery(fallbackQuery, 8, signal);
          for (const doc of docs) {
            if (
              doc.identifier &&
              !docsMap.has(doc.identifier) &&
              isArchiveBookEpubCandidate(doc, title)
            ) {
              docsMap.set(doc.identifier, doc);
            }
          }
        } catch {
          // Ignore fallback search failure
        }
      }
    }

    // Merge preferred identifiers (already matched by reader) + ranked EPUB search results
    const rankedDocs = Array.from(docsMap.values())
      .map((doc) => ({ doc, score: scoreEpubDoc(doc, title, author) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 6);

    const targetsToInspect: Array<{
      identifier: string;
      title: string;
      creator: string;
      year?: string;
      docScore: number;
    }> = [];
    const seenIds = new Set<string>();

    for (const pref of preferredEditions.slice(0, 2)) {
      const safeId = sanitizeIdentifier(pref.identifier);
      if (safeId && !seenIds.has(safeId)) {
        seenIds.add(safeId);
        targetsToInspect.push({
          identifier: safeId,
          title: pref.title || title,
          creator: pref.creator || author,
          year: pref.year,
          docScore: 95,
        });
      }
    }

    for (const { doc, score } of rankedDocs) {
      const safeId = sanitizeIdentifier(doc.identifier ?? '');
      if (safeId && !seenIds.has(safeId)) {
        seenIds.add(safeId);
        targetsToInspect.push({
          identifier: safeId,
          title: normalizeDocString(doc.title) || title,
          creator: normalizeDocString(doc.creator) || author,
          year: doc.year ? String(doc.year) : doc.date?.slice(0, 4),
          docScore: score,
        });
      }
    }

    const inspected = await Promise.allSettled(
      targetsToInspect.slice(0, 4).map(async (item) => {
        const candidate = await inspectIdentifierForEpub(
          item.identifier,
          { title: item.title, creator: item.creator, year: item.year },
          signal
        );
        return candidate ? { candidate, docScore: item.docScore } : null;
      })
    );

    const found: Array<{ candidate: EpubCandidate; totalScore: number }> = [];
    for (const res of inspected) {
      if (res.status !== 'fulfilled' || !res.value) continue;
      const { candidate, docScore } = res.value;
      // Strongly prefer compact reflowable EPUBs (< 10 MB) over huge 30+ MB image-only scan EPUBs
      let sizeBonus = 0;
      if (candidate.source === 'original') sizeBonus += 45;
      if (candidate.fileSize > 15_000 && candidate.fileSize <= 3_500_000) {
        sizeBonus += 55;
      } else if (candidate.fileSize > 3_500_000 && candidate.fileSize <= 12_000_000) {
        sizeBonus += 30;
      } else if (candidate.fileSize > 25_000_000) {
        sizeBonus -= 40;
      }
      found.push({ candidate, totalScore: docScore + sizeBonus });
    }

    const sorted = found
      .sort((a, b) => b.totalScore - a.totalScore)
      .map((item) => item.candidate);

    if (sorted.length > 0) {
      candidatesCache.set(cacheKey, sorted);
      void setCachedMeta(`epubCandidates::${cacheKey}`, sorted);
    }

    return sorted;
  })();

  inFlightCandidates.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inFlightCandidates.delete(cacheKey);
  }
}

function isZipBinary(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 64) return false;
  const view = new Uint8Array(buf, 0, 4);
  return view[0] === 0x50 && view[1] === 0x4b; // "PK"
}

async function downloadBinaryWithProgress(
  url: string,
  expectedSize: number,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<ArrayBuffer> {
  const controller = new AbortController();
  let stallTimer: ReturnType<typeof setTimeout> | null = null;
  const resetStallTimer = () => {
    if (stallTimer) clearTimeout(stallTimer);
    stallTimer = setTimeout(() => controller.abort(), 14000);
  };
  const onExternalAbort = () => controller.abort();

  if (signal) {
    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  resetStallTimer();

  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('text/html')) {
      throw new Error('Mirror returned HTML instead of EPUB binary');
    }

    const contentLength = Number(res.headers.get('content-length') ?? 0) || expectedSize;

    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let received = 0;

      while (true) {
        resetStallTimer();
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          if (chunks.length === 0 && value.byteLength >= 2) {
            if (value[0] !== 0x50 || value[1] !== 0x4b) {
              try {
                await reader.cancel();
              } catch {
                // Ignore cancel error
              }
              throw new Error('Response is not a valid EPUB archive');
            }
          }
          chunks.push(value);
          received += value.byteLength;
          if (onProgress) {
            if (contentLength > 0) {
              onProgress(Math.min(99, Math.max(2, Math.round((received / contentLength) * 100))));
            } else {
              const est = Math.round(12 + 78 * (1 - Math.exp(-received / 650_000)));
              onProgress(Math.min(95, est));
            }
          }
        }
      }

      const combined = new Uint8Array(received);
      let offset = 0;
      for (const chunk of chunks) {
        combined.set(chunk, offset);
        offset += chunk.byteLength;
      }
      onProgress?.(100);
      return combined.buffer;
    }

    const buf = await res.arrayBuffer();
    onProgress?.(100);
    return buf;
  } finally {
    if (stallTimer) clearTimeout(stallTimer);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}

function resolveOpfRelativePath(opfPath: string, href: string): string {
  const cleanHref = decodeURIComponent(href.split('#')[0].split('?')[0]);
  const slashIdx = opfPath.lastIndexOf('/');
  const baseDir = slashIdx >= 0 ? opfPath.slice(0, slashIdx + 1) : '';
  const combined = cleanHref.startsWith('/') ? cleanHref.slice(1) : `${baseDir}${cleanHref}`;
  const parts: string[] = [];
  for (const seg of combined.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return parts.join('/');
}

/**
 * Repair common real-world EPUB OPF bugs (such as EbookLib/Archive.org derivative EPUBs
 * emitting `<itemref idref="cover"/>` in `<spine>` when no `cover` entry exists in `<manifest>`),
 * which otherwise cause epub.js `Archive.request -> new Path(undefined)` crashes.
 */
async function sanitizeEpubArrayBuffer(buffer: ArrayBuffer): Promise<ArrayBuffer> {
  try {
    const zip = await JSZip.loadAsync(buffer);
    const containerFile = zip.file('META-INF/container.xml');
    if (!containerFile) return buffer;

    const containerXml = await containerFile.async('string');
    const opfMatch = containerXml.match(/full-path\s*=\s*["']([^"']+)["']/i);
    const opfPath = opfMatch?.[1];
    if (!opfPath) return buffer;

    const opfFile = zip.file(opfPath);
    if (!opfFile) return buffer;

    const opfXml = await opfFile.async('string');
    const manifestMap = new Map<string, string>();
    const itemTagRe = /<item\b([^>]*?)\/?\s*>/gi;
    let m: RegExpExecArray | null;
    while ((m = itemTagRe.exec(opfXml)) !== null) {
      const attrs = m[1];
      const idMatch = attrs.match(/\bid\s*=\s*["']([^"']+)["']/i);
      const hrefMatch = attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i);
      if (idMatch?.[1] && hrefMatch?.[1]) {
        manifestMap.set(idMatch[1], hrefMatch[1]);
      }
    }

    if (manifestMap.size === 0) return buffer;

    let modified = false;
    const itemrefRe = /<itemref\b[^>]*?(?:\/>|>\s*<\/itemref>)/gi;
    const cleanedOpf = opfXml.replace(itemrefRe, (tag) => {
      const idrefMatch = tag.match(/\bidref\s*=\s*["']([^"']+)["']/i);
      const idref = idrefMatch?.[1];
      if (!idref) {
        modified = true;
        return '';
      }
      const href = manifestMap.get(idref);
      if (!href) {
        modified = true;
        return '';
      }
      const resolvedPath = resolveOpfRelativePath(opfPath, href);
      if (!zip.file(resolvedPath) && !zip.file(href)) {
        modified = true;
        return '';
      }
      return tag;
    });

    if (!modified) {
      return buffer;
    }

    zip.file(opfPath, cleanedOpf);
    return await zip.generateAsync({
      type: 'arraybuffer',
      compression: 'STORE',
    });
  } catch {
    return buffer;
  }
}

/** Download an EPUB file into memory as an ArrayBuffer (cached + CORS-safe + ZIP validated + OPF sanitized) */
export async function fetchEpubArrayBuffer(
  candidate: EpubCandidate,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<ArrayBuffer> {
  const cacheKey = `${candidate.identifier}::${candidate.fileName}`;
  const cached = epubBufferCache.get(cacheKey);
  if (cached) {
    onProgress?.(100);
    return cached;
  }

  const existing = inFlightBuffers.get(cacheKey);
  if (existing && !signal) return existing;

  const task = (async () => {
    const idbBuffer = await getCachedEpubBuffer(cacheKey);
    if (idbBuffer && isZipBinary(idbBuffer)) {
      epubBufferCache.set(cacheKey, idbBuffer);
      onProgress?.(100);
      return idbBuffer;
    }

    const proxyUrl = `/api/archive-epub?identifier=${encodeURIComponent(
      candidate.identifier
    )}&file=${encodeURIComponent(candidate.fileName)}`;
    const urls = [proxyUrl, candidate.downloadUrl, candidate.fallbackUrl].filter(Boolean);
    let lastErr: unknown = null;

    for (const url of urls) {
      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      try {
        const rawBuffer = await downloadBinaryWithProgress(
          url,
          candidate.fileSize,
          onProgress,
          signal
        );
        if (!isZipBinary(rawBuffer)) {
          throw new Error('Downloaded file is not a valid EPUB archive');
        }
        const cleanBuffer = await sanitizeEpubArrayBuffer(rawBuffer);
        epubBufferCache.set(cacheKey, cleanBuffer);
        void setCachedEpubBuffer(cacheKey, cleanBuffer);
        return cleanBuffer;
      } catch (err) {
        if (signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        lastErr = err;
      }
    }

    throw lastErr ?? new Error('Unable to download EPUB edition');
  })();

  if (!signal) {
    inFlightBuffers.set(cacheKey, task);
  }
  try {
    return await task;
  } finally {
    inFlightBuffers.delete(cacheKey);
  }
}

export function formatEpubSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getSavedEpubCfi(bookId: string, identifier: string): string | null {
  try {
    const raw = window.localStorage.getItem(EPUB_PROGRESS_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, { identifier: string; cfi: string }>;
    const entry = map[bookId];
    return entry && entry.identifier === identifier ? entry.cfi : null;
  } catch {
    return null;
  }
}

export function saveEpubCfi(bookId: string, identifier: string, cfi: string): void {
  try {
    const raw = window.localStorage.getItem(EPUB_PROGRESS_KEY);
    const map = raw
      ? (JSON.parse(raw) as Record<string, { identifier: string; cfi: string }>)
      : {};
    map[bookId] = { identifier, cfi };
    window.localStorage.setItem(EPUB_PROGRESS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}
