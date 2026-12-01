import JSZip from 'jszip';
import type { CatalogBook } from '../data/books';
import {
  loadArchiveEditionContent,
  searchArchiveEditions,
  type ArchiveEditionSummary,
  type ReaderPageBlock,
} from './archiveReaderApi';
import type { FullBookDetails } from './booksApi';
import {
  findEpubCandidates,
  formatEpubSize,
  type EpubCandidate,
} from './epubService';
import { addNotification } from './notificationsService';
import { getCachedEpubBuffer, setCachedEpubBuffer } from './readerCache';

export type DownloadSourceKind = 'archive-epub' | 'archive-text' | 'excerpt-epub';

export interface DownloadableEdition {
  id: string;
  identifier: string;
  title: string;
  subtitle?: string;
  creator: string;
  year?: string;
  language?: string;
  fileSize: number;
  sizeLabel: string;
  sourceKind: DownloadSourceKind;
  formatLabel: string;
  rawFileName: string;
  epubCandidate?: EpubCandidate;
  archiveEdition?: ArchiveEditionSummary;
}

export interface LocalDownloadMetadata {
  id: string;
  bookId: string;
  book: CatalogBook;
  editionId: string;
  editionTitle: string;
  creator: string;
  year?: string;
  fileName: string;
  fileSize: number;
  sourceKind: DownloadSourceKind;
  downloadedAt: number;
  identifier: string;
  rawFileName: string;
}

export interface LocalDownloadRecord extends LocalDownloadMetadata {
  buffer: ArrayBuffer;
}

export interface ActiveDownloadItem {
  id: string;
  bookId: string;
  book: CatalogBook;
  edition: DownloadableEdition;
  targetFileName: string;
  status: 'downloading' | 'paused' | 'error';
  progress: number;
  receivedBytes: number;
  totalBytes: number;
  stage: 'downloading' | 'renaming' | 'saving';
  errorMessage?: string;
  startedAt: number;
}

interface InternalDownloadJob extends ActiveDownloadItem {
  details: FullBookDetails;
  chunks: Uint8Array[];
  abortController: AbortController | null;
  paused: boolean;
  cancelled: boolean;
  onProgress?: (pct: number, stage: ActiveDownloadItem['stage']) => void;
  completionWaiters: Array<{
    resolve: (meta: LocalDownloadMetadata) => void;
    reject: (err: unknown) => void;
  }>;
}

const DB_NAME = 'openpages_local_downloads_v1';
const DB_VERSION = 1;
const STORE_DOWNLOADS = 'downloads';
const META_LS_KEY = 'openpages_downloads_meta_v1';

let dbPromise: Promise<IDBDatabase | null> | null = null;
const activeJobsMap = new Map<string, InternalDownloadJob>();
const listeners = new Set<() => void>();

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeDownloads(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getActiveDownloads(): ActiveDownloadItem[] {
  return Array.from(activeJobsMap.values())
    .map(
      ({
        details: _details,
        chunks: _chunks,
        abortController: _ac,
        paused: _paused,
        cancelled: _cancelled,
        onProgress: _op,
        completionWaiters: _cw,
        ...publicItem
      }) => publicItem
    )
    .sort((a, b) => b.startedAt - a.startedAt);
}

/** Build a clean, OS-safe EPUB filename from the book's exact title */
export function buildCorrectEpubFilename(title: string): string {
  const cleaned = title
    .replace(/[\x00-\x1f]/g, ' ')
    .replace(/[<>:"/\\|?*]/g, ' - ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 140)
    .trim();
  const base = cleaned || 'OpenPages Book';
  return base.toLowerCase().endsWith('.epub') ? base : `${base}.epub`;
}

function openDownloadsDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_DOWNLOADS)) {
          db.createObjectStore(STORE_DOWNLOADS, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

function readMetaFromLocalStorage(): LocalDownloadMetadata[] {
  try {
    const raw = window.localStorage.getItem(META_LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LocalDownloadMetadata[];
    if (!Array.isArray(parsed)) return [];
    return parsed.sort((a, b) => b.downloadedAt - a.downloadedAt);
  } catch {
    return [];
  }
}

function writeMetaToLocalStorage(items: LocalDownloadMetadata[]): void {
  try {
    window.localStorage.setItem(META_LS_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function getDownloadedBooksMetadataSync(): LocalDownloadMetadata[] {
  return readMetaFromLocalStorage();
}

export async function listLocalDownloads(): Promise<LocalDownloadMetadata[]> {
  const db = await openDownloadsDb();
  if (!db) {
    return readMetaFromLocalStorage();
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_DOWNLOADS, 'readonly');
      const store = tx.objectStore(STORE_DOWNLOADS);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = ((req.result as LocalDownloadRecord[]) ?? [])
          .map(({ buffer: _buf, ...meta }) => meta)
          .sort((a, b) => b.downloadedAt - a.downloadedAt);
        writeMetaToLocalStorage(rows);
        resolve(rows);
      };
      req.onerror = () => resolve(readMetaFromLocalStorage());
    } catch {
      resolve(readMetaFromLocalStorage());
    }
  });
}

export async function getLocalDownloadRecord(id: string): Promise<LocalDownloadRecord | null> {
  const db = await openDownloadsDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_DOWNLOADS, 'readonly');
      const store = tx.objectStore(STORE_DOWNLOADS);
      const req = store.get(id);
      req.onsuccess = () => resolve((req.result as LocalDownloadRecord) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function putLocalDownloadRecord(record: LocalDownloadRecord): Promise<void> {
  const { buffer: _buf, ...meta } = record;
  const currentMeta = readMetaFromLocalStorage().filter((m) => m.id !== meta.id);
  writeMetaToLocalStorage([meta, ...currentMeta]);

  const db = await openDownloadsDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_DOWNLOADS, 'readwrite');
      const store = tx.objectStore(STORE_DOWNLOADS);
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function removeLocalDownload(id: string): Promise<void> {
  const currentMeta = readMetaFromLocalStorage().filter((m) => m.id !== id);
  writeMetaToLocalStorage(currentMeta);

  const db = await openDownloadsDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_DOWNLOADS, 'readwrite');
        const store = tx.objectStore(STORE_DOWNLOADS);
        store.delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  notifyListeners();
}

export async function clearAllLocalDownloads(): Promise<void> {
  writeMetaToLocalStorage([]);
  const db = await openDownloadsDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_DOWNLOADS, 'readwrite');
        const store = tx.objectStore(STORE_DOWNLOADS);
        store.clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  notifyListeners();
}

export function triggerBrowserFileSave(buffer: ArrayBuffer, fileName: string): void {
  try {
    const blob = new Blob([buffer], { type: 'application/epub+zip' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
      link.remove();
    }, 1500);
  } catch {
    // Ignore browser download trigger failure
  }
}

export async function saveLocalDownloadToDevice(id: string): Promise<boolean> {
  const record = await getLocalDownloadRecord(id);
  if (!record || !record.buffer) return false;
  triggerBrowserFileSave(record.buffer, record.fileName);
  return true;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function blocksToHtml(blocks: ReaderPageBlock[]): string {
  const lines: string[] = [];
  for (const block of blocks) {
    if (block.type === 'title-page' || block.type === 'toc-page') {
      continue;
    } else if (block.type === 'part-heading' || block.type === 'chapter-heading') {
      lines.push(`<h2>${escapeXml(block.text)}</h2>`);
    } else if (block.type === 'subheading') {
      lines.push(`<h3>${escapeXml(block.text)}</h3>`);
    } else if (block.type === 'quote') {
      lines.push(
        `<blockquote><p>${escapeXml(block.text)}</p>${
          block.attribution ? `<footer>— ${escapeXml(block.attribution)}</footer>` : ''
        }</blockquote>`
      );
    } else if (block.type === 'list-item') {
      lines.push(`<p><strong>${escapeXml(block.marker)}</strong> ${escapeXml(block.text)}</p>`);
    } else if (block.type === 'divider') {
      lines.push('<hr/>');
    } else if (block.type === 'paragraph' || block.type === 'dialogue') {
      lines.push(`<p>${escapeXml(block.text)}</p>`);
    }
  }
  return lines.join('\n');
}

interface BuiltEpubSection {
  id: string;
  fileName: string;
  title: string;
  htmlBody: string;
}

async function generateStandardEpubBuffer(params: {
  title: string;
  author: string;
  year?: string;
  language?: string;
  description?: string;
  sections: BuiltEpubSection[];
}): Promise<ArrayBuffer> {
  const zip = new JSZip();
  const bookUuid =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `openpages-${Date.now()}`;

  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`
  );

  zip.file(
    'OEBPS/style.css',
    `body { font-family: Georgia, serif; line-height: 1.65; margin: 1.2em; color: #1a1816; }
h1, h2, h3 { line-height: 1.25; margin-top: 1.3em; margin-bottom: 0.6em; }
p { margin: 0 0 0.9em 0; text-align: left; }
blockquote { margin: 1em 1.2em; font-style: italic; }`
  );

  const safeSections =
    params.sections.length > 0
      ? params.sections
      : [
          {
            id: 'chapter-1',
            fileName: 'chapter-1.xhtml',
            title: params.title,
            htmlBody: `<h1>${escapeXml(params.title)}</h1><p>${escapeXml(
              params.description || `Digital edition by ${params.author}.`
            )}</p>`,
          },
        ];

  for (const sec of safeSections) {
    zip.file(
      `OEBPS/${sec.fileName}`,
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>${escapeXml(sec.title)}</title>
  <link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
${sec.htmlBody}
</body>
</html>`
    );
  }

  const navItems = safeSections
    .map((sec) => `      <li><a href="${escapeXml(sec.fileName)}">${escapeXml(sec.title)}</a></li>`)
    .join('\n');

  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>Contents</title>
  <link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Contents</h1>
    <ol>
${navItems}
    </ol>
  </nav>
</body>
</html>`
  );

  const ncxNavPoints = safeSections
    .map(
      (sec, idx) => `    <navPoint id="navPoint-${idx + 1}" playOrder="${idx + 1}">
      <navLabel><text>${escapeXml(sec.title)}</text></navLabel>
      <content src="${escapeXml(sec.fileName)}"/>
    </navPoint>`
    )
    .join('\n');

  zip.file(
    'OEBPS/toc.ncx',
    `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="urn:uuid:${bookUuid}"/>
  </head>
  <docTitle><text>${escapeXml(params.title)}</text></docTitle>
  <navMap>
${ncxNavPoints}
  </navMap>
</ncx>`
  );

  const manifestItems = safeSections
    .map(
      (sec) =>
        `    <item id="${escapeXml(sec.id)}" href="${escapeXml(
          sec.fileName
        )}" media-type="application/xhtml+xml"/>`
    )
    .join('\n');
  const spineItems = safeSections
    .map((sec) => `    <itemref idref="${escapeXml(sec.id)}"/>`)
    .join('\n');

  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="BookId">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="BookId">urn:uuid:${bookUuid}</dc:identifier>
    <dc:title>${escapeXml(params.title)}</dc:title>
    <dc:creator>${escapeXml(params.author)}</dc:creator>
    <dc:language>${escapeXml(params.language || 'en')}</dc:language>
    ${params.year ? `<dc:date>${escapeXml(params.year)}</dc:date>` : ''}
    ${params.description ? `<dc:description>${escapeXml(params.description)}</dc:description>` : ''}
    <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ncx" href="toc.ncx" media-type="application/x-pkcs7-signature"/>
    <item id="css" href="style.css" media-type="text/css"/>
${manifestItems}
  </manifest>
  <spine toc="ncx">
${spineItems}
  </spine>
</package>`
  );

  return zip.generateAsync({
    type: 'arraybuffer',
    compression: 'DEFLATE',
  });
}

function isZipBinary(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 64) return false;
  const view = new Uint8Array(buf, 0, 4);
  return view[0] === 0x50 && view[1] === 0x4b;
}

function concatChunks(chunks: Uint8Array[], totalLength: number): ArrayBuffer {
  const combined = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined.buffer;
}

/** Discover all selectable EPUB editions for the "Select Edition" sidebar */
export async function discoverDownloadableEditions(
  details: FullBookDetails,
  signal?: AbortSignal
): Promise<DownloadableEdition[]> {
  const primaryAuthor = details.authors[0] || details.book.author;
  const preferredArchiveHints = (details.iaIds ?? []).slice(0, 3).map((id) => ({
    identifier: id,
    title: details.book.title,
    creator: primaryAuthor,
    year: details.firstPublishDate,
  }));

  const [epubCandidates, archiveEditions] = await Promise.all([
    findEpubCandidates(details.book.title, primaryAuthor, preferredArchiveHints, signal).catch(
      () => [] as EpubCandidate[]
    ),
    searchArchiveEditions(
      details.book.title,
      primaryAuthor,
      signal,
      details.iaIds
    ).catch(() => [] as ArchiveEditionSummary[]),
  ]);

  const editions: DownloadableEdition[] = [];
  const seenArchiveIds = new Set<string>();

  for (const cand of epubCandidates) {
    const key = `${cand.identifier}::${cand.fileName}`;
    if (seenArchiveIds.has(cand.identifier)) continue;
    seenArchiveIds.add(cand.identifier);
    editions.push({
      id: `epub-${key}`,
      identifier: cand.identifier,
      title: cand.title || details.book.title,
      subtitle: cand.fileName,
      creator: cand.creator || primaryAuthor,
      year: cand.year,
      language: details.languages[0] || 'English',
      fileSize: cand.fileSize,
      sizeLabel: formatEpubSize(cand.fileSize) || 'EPUB',
      sourceKind: 'archive-epub',
      formatLabel: 'Full EPUB Edition',
      rawFileName: cand.fileName,
      epubCandidate: cand,
    });
  }

  for (const arch of archiveEditions) {
    if (!arch.hasTextFile || seenArchiveIds.has(arch.identifier)) continue;
    seenArchiveIds.add(arch.identifier);
    editions.push({
      id: `txt-${arch.identifier}`,
      identifier: arch.identifier,
      title: arch.title || details.book.title,
      creator: arch.creator || primaryAuthor,
      year: arch.year,
      language: details.languages[0] || 'English',
      fileSize: 0,
      sizeLabel: 'Standard EPUB',
      sourceKind: 'archive-text',
      formatLabel: 'Archive Text → EPUB',
      rawFileName: buildCorrectEpubFilename(details.book.title),
      archiveEdition: arch,
    });
  }

  if (editions.length === 0) {
    if (details.editions.length > 0) {
      for (const olEd of details.editions.slice(0, 4)) {
        const pub = olEd.publishers[0] || primaryAuthor;
        editions.push({
          id: `ol-${olEd.key}`,
          identifier: `${details.book.id}-${olEd.key.replace(/[^a-zA-Z0-9_-]/g, '')}`,
          title: olEd.title || details.book.title,
          subtitle: olEd.physicalFormat || 'Digital Edition',
          creator: pub,
          year: olEd.publishDate,
          language: olEd.languages[0] || details.languages[0] || 'English',
          fileSize: 0,
          sizeLabel: 'Compact EPUB',
          sourceKind: 'excerpt-epub',
          formatLabel: 'Overview & Excerpts EPUB',
          rawFileName: buildCorrectEpubFilename(details.book.title),
        });
      }
    } else {
      editions.push({
        id: `openpages-${details.book.id}`,
        identifier: details.book.id,
        title: details.book.title,
        subtitle: `${details.book.category} Edition`,
        creator: primaryAuthor,
        year: details.firstPublishDate || String(details.book.year),
        language: details.languages[0] || 'English',
        fileSize: 0,
        sizeLabel: 'Compact EPUB',
        sourceKind: 'excerpt-epub',
        formatLabel: 'Overview & Excerpts EPUB',
        rawFileName: buildCorrectEpubFilename(details.book.title),
      });
    }
  }

  return editions;
}

/**
 * Resumable mirror downloader with chunk accumulation, HTTP Range (206) support,
 * 12s per-chunk stall timeout, and instant HTML/non-ZIP rejection.
 */
async function downloadArchiveEpubResumable(job: InternalDownloadJob): Promise<ArrayBuffer> {
  const candidate = job.edition.epubCandidate;
  if (!candidate) {
    throw new Error('Missing EPUB candidate details');
  }

  const cacheKey = `${candidate.identifier}::${candidate.fileName}`;
  const cached = await getCachedEpubBuffer(cacheKey);
  if (cached && isZipBinary(cached)) {
    job.receivedBytes = cached.byteLength;
    job.totalBytes = cached.byteLength;
    job.progress = 92;
    job.onProgress?.(92, 'downloading');
    notifyListeners();
    return cached;
  }

  const proxyUrl = `/api/archive-epub?identifier=${encodeURIComponent(
    candidate.identifier
  )}&file=${encodeURIComponent(candidate.fileName)}`;
  const mirrors = [proxyUrl, candidate.downloadUrl, candidate.fallbackUrl].filter(Boolean);

  let lastError: unknown = null;

  for (const url of mirrors) {
    if (job.paused || job.cancelled) {
      throw new DOMException('PausedOrCancelled', 'AbortError');
    }

    const isCrossOrigin = url.startsWith('http');
    const attemptModes: Array<{ useRange: boolean }> =
      job.receivedBytes > 0 && job.chunks.length > 0
        ? isCrossOrigin
          ? [{ useRange: true }, { useRange: false }]
          : [{ useRange: true }]
        : [{ useRange: false }];

    for (const mode of attemptModes) {
      if (job.paused || job.cancelled) {
        throw new DOMException('PausedOrCancelled', 'AbortError');
      }

      const controller = new AbortController();
      job.abortController = controller;
      let stallTimer: ReturnType<typeof setTimeout> | null = null;
      const armStallWatchdog = () => {
        if (stallTimer) clearTimeout(stallTimer);
        stallTimer = setTimeout(() => controller.abort(), 14000);
      };

      armStallWatchdog();

      try {
        const headers: Record<string, string> = {};
        const resumeOffset = mode.useRange ? job.receivedBytes : 0;
        if (mode.useRange && resumeOffset > 0 && job.chunks.length > 0) {
          headers.Range = `bytes=${resumeOffset}-`;
        } else if (!mode.useRange && job.chunks.length > 0) {
          job.chunks = [];
          job.receivedBytes = 0;
        }

        const res = await fetch(url, {
          signal: controller.signal,
          headers,
        });

        if (!res.ok && res.status !== 206) {
          throw new Error(`Mirror returned HTTP ${res.status}`);
        }

        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        if (contentType.includes('text/html')) {
          throw new Error('Mirror returned HTML instead of EPUB binary');
        }

        // If server ignored Range and returned 200 OK from byte 0, reset chunk buffer cleanly
        if (res.status === 200 && resumeOffset > 0) {
          job.chunks = [];
          job.receivedBytes = 0;
        }

        const contentLengthHeader = Number(res.headers.get('content-length') ?? 0);
        const contentRangeHeader = res.headers.get('content-range');
        let knownTotal = job.totalBytes || candidate.fileSize || 0;
        if (contentRangeHeader) {
          const match = contentRangeHeader.match(/\/(\d+)$/);
          if (match?.[1]) knownTotal = Number(match[1]);
        } else if (res.status === 200 && contentLengthHeader > 0) {
          knownTotal = contentLengthHeader;
        } else if (res.status === 206 && contentLengthHeader > 0 && resumeOffset > 0) {
          knownTotal = Math.max(knownTotal, resumeOffset + contentLengthHeader);
        }
        if (knownTotal > 0) {
          job.totalBytes = knownTotal;
        }

        if (!res.body || typeof res.body.getReader !== 'function') {
          const buf = await res.arrayBuffer();
          if (!isZipBinary(buf)) {
            throw new Error('Downloaded file is not a valid EPUB archive');
          }
          job.receivedBytes = buf.byteLength;
          job.totalBytes = buf.byteLength;
          job.progress = 92;
          job.onProgress?.(92, 'downloading');
          notifyListeners();
          return buf;
        }

        const reader = res.body.getReader();
        while (true) {
          if (job.paused || job.cancelled) {
            try {
              await reader.cancel();
            } catch {
              // Ignore cancel error
            }
            throw new DOMException('PausedOrCancelled', 'AbortError');
          }

          armStallWatchdog();
          const { done, value } = await reader.read();
          if (done) break;

          if (value && value.byteLength > 0) {
            // Validate ZIP PK header on very first bytes
            if (job.chunks.length === 0 && value.byteLength >= 2) {
              if (value[0] !== 0x50 || value[1] !== 0x4b) {
                try {
                  await reader.cancel();
                } catch {
                  // Ignore cancel error
                }
                throw new Error('Response is not a valid EPUB archive');
              }
            }

            job.chunks.push(value);
            job.receivedBytes += value.byteLength;

            if (job.totalBytes > 0) {
              job.progress = Math.min(
                92,
                Math.max(4, Math.round((job.receivedBytes / job.totalBytes) * 92))
              );
            } else {
              const est = Math.round(12 + 76 * (1 - Math.exp(-job.receivedBytes / 650_000)));
              job.progress = Math.min(90, est);
            }
            job.onProgress?.(job.progress, 'downloading');
            notifyListeners();
          }
        }

        if (job.paused || job.cancelled) {
          throw new DOMException('PausedOrCancelled', 'AbortError');
        }

        const combined = concatChunks(job.chunks, job.receivedBytes);
        if (!isZipBinary(combined)) {
          job.chunks = [];
          job.receivedBytes = 0;
          throw new Error('Downloaded file is not a valid EPUB archive');
        }

        void setCachedEpubBuffer(cacheKey, combined);
        return combined;
      } catch (err) {
        if (job.paused || job.cancelled) {
          throw new DOMException('PausedOrCancelled', 'AbortError');
        }
        lastError = err;
      } finally {
        if (stallTimer) clearTimeout(stallTimer);
        if (job.abortController === controller) {
          job.abortController = null;
        }
      }
    }
  }

  throw lastError ?? new Error('Unable to download EPUB from available mirrors');
}

async function runJobExecution(job: InternalDownloadJob): Promise<void> {
  const { details, edition } = job;
  const finalFileName = job.targetFileName;

  const updateStage = (pct: number, stage: ActiveDownloadItem['stage']) => {
    job.progress = pct;
    job.stage = stage;
    job.onProgress?.(pct, stage);
    notifyListeners();
  };

  try {
    job.status = 'downloading';
    job.errorMessage = undefined;
    notifyListeners();

    let epubBuffer: ArrayBuffer;

    if (edition.sourceKind === 'archive-epub' && edition.epubCandidate) {
      epubBuffer = await downloadArchiveEpubResumable(job);
    } else if (edition.sourceKind === 'archive-text' && edition.archiveEdition) {
      updateStage(Math.max(job.progress, 20), 'downloading');
      const controller = new AbortController();
      job.abortController = controller;
      const timeout = setTimeout(() => controller.abort(), 20000);

      try {
        const loaded = await loadArchiveEditionContent(
          edition.archiveEdition,
          controller.signal,
          {
            title: details.book.title,
            author: details.authors[0] || details.book.author,
            coverUrl: details.coverUrls[0] || details.book.coverUrl,
          }
        );

        if (job.paused || job.cancelled) {
          throw new DOMException('PausedOrCancelled', 'AbortError');
        }

        updateStage(72, 'renaming');

        const sections: BuiltEpubSection[] = [];
        const titlePageHtml = `<h1>${escapeXml(details.book.title)}</h1>
<p><strong>By ${escapeXml(details.authors.join(', '))}</strong></p>
${edition.year ? `<p>Edition: ${escapeXml(edition.year)}</p>` : ''}
<p>${escapeXml(details.description)}</p>`;
        sections.push({
          id: 'title-page',
          fileName: 'title.xhtml',
          title: details.book.title,
          htmlBody: titlePageHtml,
        });

        if (loaded.pages.length > 0) {
          let currentHeading = 'Chapter 1';
          let currentBlocks: ReaderPageBlock[] = [];
          let partIndex = 1;

          for (const page of loaded.pages) {
            for (const block of page) {
              if (block.type === 'chapter-heading' || block.type === 'part-heading') {
                if (currentBlocks.length > 0) {
                  sections.push({
                    id: `sec-${partIndex}`,
                    fileName: `chapter-${partIndex}.xhtml`,
                    title: currentHeading,
                    htmlBody: `<h1>${escapeXml(currentHeading)}</h1>\n${blocksToHtml(currentBlocks)}`,
                  });
                  partIndex += 1;
                  currentBlocks = [];
                }
                currentHeading = block.text;
              } else if (block.type !== 'title-page' && block.type !== 'toc-page') {
                currentBlocks.push(block);
              }
            }
          }
          if (currentBlocks.length > 0) {
            sections.push({
              id: `sec-${partIndex}`,
              fileName: `chapter-${partIndex}.xhtml`,
              title: currentHeading,
              htmlBody: `<h1>${escapeXml(currentHeading)}</h1>\n${blocksToHtml(currentBlocks)}`,
            });
          }
        }

        epubBuffer = await generateStandardEpubBuffer({
          title: details.book.title,
          author: details.authors.join(', '),
          year: edition.year || details.firstPublishDate,
          description: details.description,
          sections,
        });
      } finally {
        clearTimeout(timeout);
        if (job.abortController === controller) {
          job.abortController = null;
        }
      }
    } else {
      updateStage(Math.max(job.progress, 45), 'downloading');
      const excerptHtml =
        details.excerpts.length > 0
          ? details.excerpts
              .map(
                (ex) =>
                  `<blockquote><p>${escapeXml(ex.text)}</p>${
                    ex.comment ? `<footer>— ${escapeXml(ex.comment)}</footer>` : ''
                  }</blockquote>`
              )
              .join('\n')
          : '';

      const sections: BuiltEpubSection[] = [
        {
          id: 'overview',
          fileName: 'overview.xhtml',
          title: details.book.title,
          htmlBody: `<h1>${escapeXml(details.book.title)}</h1>
${details.subtitle ? `<h3>${escapeXml(details.subtitle)}</h3>` : ''}
<p><strong>Author:</strong> ${escapeXml(details.authors.join(', '))}</p>
<p><strong>Publisher / Edition:</strong> ${escapeXml(edition.creator)}${
            edition.year ? ` (${escapeXml(edition.year)})` : ''
          }</p>
<hr/>
<h2>Overview</h2>
<p>${escapeXml(details.description)}</p>
${excerptHtml ? `<h2>Opening Passages &amp; Excerpts</h2>\n${excerptHtml}` : ''}`,
        },
      ];

      epubBuffer = await generateStandardEpubBuffer({
        title: details.book.title,
        author: details.authors.join(', '),
        year: edition.year || details.firstPublishDate,
        description: details.description,
        sections,
      });
    }

    if (job.paused || job.cancelled) {
      return;
    }

    job.totalBytes = epubBuffer.byteLength;
    job.receivedBytes = epubBuffer.byteLength;
    updateStage(95, 'renaming');

    const record: LocalDownloadRecord = {
      id: job.id,
      bookId: details.book.id,
      book: details.book,
      editionId: edition.id,
      editionTitle: edition.title,
      creator: edition.creator,
      year: edition.year,
      fileName: finalFileName,
      fileSize: epubBuffer.byteLength,
      sourceKind: edition.sourceKind,
      downloadedAt: Date.now(),
      identifier: edition.identifier,
      rawFileName: edition.rawFileName,
      buffer: epubBuffer,
    };

    updateStage(98, 'saving');
    await putLocalDownloadRecord(record);

    if (edition.epubCandidate) {
      const readerCacheKey = `${edition.epubCandidate.identifier}::${edition.epubCandidate.fileName}`;
      void setCachedEpubBuffer(readerCacheKey, epubBuffer);
    }

    triggerBrowserFileSave(epubBuffer, finalFileName);
    updateStage(100, 'saving');

    addNotification({
      title: `Downloaded "${finalFileName}"`,
      message: `Saved locally (${edition.formatLabel}${
        epubBuffer.byteLength > 0 ? ` · ${formatEpubSize(epubBuffer.byteLength)}` : ''
      }).`,
      category: 'download',
      actionSection: 'downloads',
      bookId: details.book.id,
    });

    const { buffer: _buf, ...meta } = record;
    activeJobsMap.delete(job.id);
    notifyListeners();
    for (const waiter of job.completionWaiters) {
      waiter.resolve(meta);
    }
    job.completionWaiters = [];
  } catch (err) {
    if (job.paused) {
      job.status = 'paused';
      notifyListeners();
      return;
    }

    if (job.cancelled || (err instanceof DOMException && err.name === 'AbortError' && job.cancelled)) {
      activeJobsMap.delete(job.id);
      notifyListeners();
      for (const waiter of job.completionWaiters) {
        waiter.reject(new DOMException('Cancelled', 'AbortError'));
      }
      job.completionWaiters = [];
      return;
    }

    const msg =
      err instanceof Error
        ? err.message
        : 'Could not download this EPUB edition right now.';
    job.status = 'error';
    job.errorMessage = msg;
    notifyListeners();

    addNotification({
      title: `Download failed for "${details.book.title}"`,
      message: msg,
      category: 'download',
      actionSection: 'downloads',
      bookId: details.book.id,
    });

    for (const waiter of job.completionWaiters) {
      waiter.reject(err);
    }
    job.completionWaiters = [];
  }
}

/**
 * Start (or resume) downloading a selected edition as EPUB, rename to the book's exact title,
 * save locally to IndexedDB + browser file download, and emit a completion notification.
 */
export function downloadBookEditionAsEpub(
  details: FullBookDetails,
  edition: DownloadableEdition,
  onProgress?: (pct: number, stage: ActiveDownloadItem['stage']) => void
): Promise<LocalDownloadMetadata> {
  const finalFileName = buildCorrectEpubFilename(details.book.title);
  const downloadId = `${details.book.id}::${edition.id}`;

  const existing = activeJobsMap.get(downloadId);
  if (existing) {
    if (onProgress) existing.onProgress = onProgress;
    return new Promise((resolve, reject) => {
      existing.completionWaiters.push({ resolve, reject });
      if (existing.status === 'paused' || existing.status === 'error') {
        existing.paused = false;
        void runJobExecution(existing);
      }
    });
  }

  const job: InternalDownloadJob = {
    id: downloadId,
    bookId: details.book.id,
    book: details.book,
    edition,
    details,
    targetFileName: finalFileName,
    status: 'downloading',
    progress: 4,
    receivedBytes: 0,
    totalBytes: edition.fileSize || 0,
    stage: 'downloading',
    startedAt: Date.now(),
    chunks: [],
    abortController: null,
    paused: false,
    cancelled: false,
    onProgress,
    completionWaiters: [],
  };

  activeJobsMap.set(downloadId, job);
  notifyListeners();

  return new Promise((resolve, reject) => {
    job.completionWaiters.push({ resolve, reject });
    void runJobExecution(job);
  });
}

export function pauseDownload(id: string): void {
  const job = activeJobsMap.get(id);
  if (!job || job.status !== 'downloading') return;
  job.paused = true;
  job.status = 'paused';
  job.abortController?.abort();
  notifyListeners();
}

export function resumeDownload(id: string): void {
  const job = activeJobsMap.get(id);
  if (!job || job.status === 'downloading') return;
  job.paused = false;
  job.cancelled = false;
  job.status = 'downloading';
  job.errorMessage = undefined;
  notifyListeners();
  void runJobExecution(job);
}

export function pauseAllDownloads(): void {
  for (const job of activeJobsMap.values()) {
    if (job.status === 'downloading') {
      job.paused = true;
      job.status = 'paused';
      job.abortController?.abort();
    }
  }
  notifyListeners();
}

export function resumeAllDownloads(): void {
  for (const job of activeJobsMap.values()) {
    if (job.status === 'paused' || job.status === 'error') {
      job.paused = false;
      job.cancelled = false;
      job.status = 'downloading';
      job.errorMessage = undefined;
      void runJobExecution(job);
    }
  }
  notifyListeners();
}

export function cancelActiveDownload(id: string): void {
  const job = activeJobsMap.get(id);
  if (!job) return;
  job.cancelled = true;
  job.paused = false;
  job.abortController?.abort();
  activeJobsMap.delete(id);
  notifyListeners();
  for (const waiter of job.completionWaiters) {
    waiter.reject(new DOMException('Cancelled', 'AbortError'));
  }
  job.completionWaiters = [];
}
