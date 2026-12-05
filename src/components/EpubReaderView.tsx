import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import ePub, { type Book, type Location, type NavItem, type Rendition } from 'epubjs';
import { motion } from 'motion/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { BookUnavailableNotice } from './BookUnavailableNotice';
import {
  fetchEpubArrayBuffer,
  findEpubCandidates,
  getSavedEpubCfi,
  saveEpubCfi,
  type EpubCandidate,
  type EpubTocItem,
} from '../services/epubService';
import {
  getLocalDownloadRecord,
  listLocalDownloads,
} from '../services/downloadService';

export interface EpubReaderStyles {
  root: string;
  bar: string;
  panel: string;
  sheet: string;
  bookOuter?: string;
  border: string;
  rule: string;
  text: string;
  heading: string;
  muted: string;
  button: string;
  buttonActive: string;
}

export interface EpubProgressInfo {
  percentage: number;
  chapterLabel: string | null;
  pageLabel: string;
  compactLabel: string;
  isReady: boolean;
}

interface EpubReaderViewProps {
  bookId: string;
  bookTitle: string;
  bookAuthor: string;
  preferredEditions: Array<{
    identifier: string;
    title: string;
    creator: string;
    year?: string;
  }>;
  theme: 'paper' | 'cream' | 'sage' | 'night';
  fontFamily: 'literata' | 'merriweather' | 'lora' | 'georgia';
  fontSize: 'sm' | 'md' | 'lg' | 'xl';
  lineHeight?: 'compact' | 'balanced' | 'airy';
  layoutMode: 'landscape' | 'single';
  isWideViewport: boolean;
  focusMode?: boolean;
  styles: EpubReaderStyles;
  onTocReady: (items: EpubTocItem[], jumpToHref: (href: string) => void) => void;
  onCandidatesReady: (
    candidates: EpubCandidate[],
    activeIdentifier: string | null,
    selectCandidate: (candidate: EpubCandidate) => void
  ) => void;
  onProgressChange: (info: EpubProgressInfo) => void;
  onControlsReady?: (controls: {
    prev: () => void;
    next: () => void;
    canPrev: boolean;
    canNext: boolean;
  }) => void;
  onToggleFocusMode?: (next?: boolean) => void;
  onSwitchToTextMode: () => void;
  readerUnavailable?: boolean;
  onFindOtherBooks?: () => void;
  onEmptyChange?: (empty: boolean) => void;
}

const GPU_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

const EPUB_THEME_COLORS: Record<
  'paper' | 'cream' | 'sage' | 'night',
  { bg: string; text: string; heading: string; link: string }
> = {
  paper: {
    bg: '#FFFEFC',
    text: '#24211E',
    heading: '#141414',
    link: '#008C96',
  },
  cream: {
    bg: '#FCF7EC',
    text: '#262018',
    heading: '#14100C',
    link: '#008C96',
  },
  sage: {
    bg: '#F7FAF6',
    text: '#19221A',
    heading: '#0F1710',
    link: '#008C96',
  },
  night: {
    bg: '#171614',
    text: '#E7E2DA',
    heading: '#FAF6F0',
    link: '#00A9B5',
  },
};

const EPUB_FONT_SIZES: Record<'sm' | 'md' | 'lg' | 'xl', string> = {
  sm: '92%',
  md: '104%',
  lg: '118%',
  xl: '132%',
};

const EPUB_LINE_HEIGHTS: Record<'compact' | 'balanced' | 'airy', string> = {
  compact: '1.56',
  balanced: '1.76',
  airy: '1.96',
};

const EPUB_MINOR_WORDS = new Set([
  'a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'into',
  'nor', 'of', 'on', 'or', 'over', 'the', 'to', 'up', 'via', 'with',
]);

function cleanEpubHeadingLabel(raw: string): string {
  const collapsed = raw
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!collapsed) return '';
  if (
    collapsed.length > 4 &&
    collapsed === collapsed.toUpperCase() &&
    /[A-Z]{3,}/.test(collapsed)
  ) {
    return collapsed
      .toLowerCase()
      .split(' ')
      .map((word, idx, arr) => {
        const bare = word.replace(/[^a-z]/g, '');
        if (/^[ivxlcdm]{1,6}$/.test(bare) && idx > 0) {
          return word.toUpperCase();
        }
        if (idx > 0 && idx < arr.length - 1 && EPUB_MINOR_WORDS.has(bare)) {
          return word;
        }
        return word.charAt(0).toUpperCase() + word.slice(1);
      })
      .join(' ');
  }
  return collapsed;
}

function decodeSafeHref(href: string): string {
  try {
    return decodeURIComponent(href);
  } catch {
    return href;
  }
}

function normalizeHrefBase(href: string): string {
  return decodeSafeHref(href)
    .split('#')[0]
    .replace(/^(\.\.?\/)+/, '')
    .replace(/^\/+/, '')
    .replace(/\/+/g, '/')
    .toLowerCase();
}

function getHrefFragment(href: string): string {
  const hashIdx = href.indexOf('#');
  if (hashIdx === -1) return '';
  return decodeSafeHref(href.slice(hashIdx + 1)).trim();
}

function hrefPathsMatch(aRaw: string, bRaw: string): boolean {
  const a = normalizeHrefBase(aRaw);
  const b = normalizeHrefBase(bRaw);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.endsWith(`/${b}`) || b.endsWith(`/${a}`)) return true;
  const aBase = a.split('/').pop() ?? a;
  const bBase = b.split('/').pop() ?? b;
  return Boolean(aBase && aBase === bBase);
}

function normalizeTitleCompareKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isGenericSectionLabel(label: string): boolean {
  const k = normalizeTitleCompareKey(label);
  return (
    !k ||
    k === 'cover' ||
    k === 'title' ||
    k === 'title page' ||
    k === 'body' ||
    k === 'text' ||
    k === 'main' ||
    k === 'content' ||
    k === 'unknown' ||
    /^(section|page|part|split)\s*\d+$/.test(k)
  );
}

function flattenToc(items: NavItem[], depth = 0): EpubTocItem[] {
  const flat: EpubTocItem[] = [];
  for (const item of items) {
    const label = cleanEpubHeadingLabel(item.label ?? '');
    if (label && item.href) {
      flat.push({
        id: item.id || `${depth}-${item.href}-${flat.length}`,
        label,
        href: item.href,
        depth,
      });
    }
    if (item.subitems && item.subitems.length > 0) {
      flat.push(...flattenToc(item.subitems, depth + 1));
    }
  }
  return flat;
}

export function EpubReaderView({
  bookId,
  bookTitle,
  bookAuthor,
  preferredEditions,
  theme,
  fontFamily,
  fontSize,
  lineHeight = 'balanced',
  layoutMode: _layoutMode,
  isWideViewport: _isWideViewport,
  focusMode = false,
  styles,
  onTocReady,
  onCandidatesReady,
  onProgressChange,
  onControlsReady,
  onToggleFocusMode,
  onSwitchToTextMode,
  readerUnavailable = false,
  onFindOtherBooks,
  onEmptyChange,
}: EpubReaderViewProps) {
  const [status, setStatus] = useState<'searching' | 'downloading' | 'opening' | 'ready' | 'empty'>(
    'searching'
  );
  const [downloadPercent, setDownloadPercent] = useState(0);
  const [activeCandidate, setActiveCandidate] = useState<EpubCandidate | null>(null);
  const [loadedBuffer, setLoadedBuffer] = useState<ArrayBuffer | null>(null);
  const [customQuery, setCustomQuery] = useState(`${bookTitle} ${bookAuthor}`);

  const [progressPct, setProgressPct] = useState(0);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);
  const [locationsReady, setLocationsReady] = useState(false);
  const [chapterLabel, setChapterLabel] = useState<string | null>(null);
  const [pageInfoLabel, setPageInfoLabel] = useState('Opening EPUB');
  const [compactLabel, setCompactLabel] = useState('0%');
  const [turnPulse, setTurnPulse] = useState<{ key: number; dir: 1 | -1 }>({ key: 0, dir: 1 });

  const viewerRef = useRef<HTMLDivElement | null>(null);
  const bookRef = useRef<Book | null>(null);
  const renditionRef = useRef<Rendition | null>(null);
  const tocRef = useRef<EpubTocItem[]>([]);
  const spineCountRef = useRef<number>(1);
  const preferredEditionsRef = useRef(preferredEditions);
  preferredEditionsRef.current = preferredEditions;

  useEffect(() => {
    onEmptyChange?.(status === 'empty');
  }, [status, onEmptyChange]);

  const isSpread = false;

  const applyEpubTheme = useCallback(
    (rendition: Rendition) => {
      const palette = EPUB_THEME_COLORS[theme];
      const stack =
        fontFamily === 'merriweather'
          ? "'Merriweather', Georgia, serif"
          : fontFamily === 'lora'
          ? "'Lora', Georgia, serif"
          : fontFamily === 'georgia'
          ? "Georgia, 'Palatino Linotype', 'Book Antiqua', Palatino, serif"
          : "'Literata', Georgia, serif";

      rendition.themes.default({
        html: {
          background: `${palette.bg} !important`,
          color: `${palette.text} !important`,
        },
        body: {
          background: `${palette.bg} !important`,
          color: `${palette.text} !important`,
          'font-family': `${stack} !important`,
          'line-height': `${EPUB_LINE_HEIGHTS[lineHeight]} !important`,
          'text-align': 'left !important',
          'word-spacing': 'normal !important',
          'letter-spacing': 'normal !important',
          'overflow-wrap': 'break-word !important',
          hyphens: 'auto !important',
          '-webkit-hyphens': 'auto !important',
          '-webkit-font-smoothing': 'antialiased !important',
          'padding-top': '10px !important',
          'padding-bottom': '14px !important',
          margin: '0 !important',
        },
        'p, div, span, li, dd, dt': {
          color: `${palette.text} !important`,
          'font-family': `${stack} !important`,
          'max-width': '100% !important',
          'box-sizing': 'border-box !important',
        },
        p: {
          'text-align': 'left !important',
          'text-indent': '0 !important',
          'margin-top': '0 !important',
          'margin-bottom': '0.72em !important',
          'margin-left': '0 !important',
          'margin-right': '0 !important',
          'line-height': `${EPUB_LINE_HEIGHTS[lineHeight]} !important`,
        },
        'h1, h2, h3': {
          color: `${palette.heading} !important`,
          'font-family': `${stack} !important`,
          'font-weight': '700 !important',
          'line-height': '1.25 !important',
          'text-align': 'center !important',
          'text-indent': '0 !important',
          'letter-spacing': '-0.015em !important',
          'margin-top': '0.75em !important',
          'margin-bottom': '0.65em !important',
          'margin-left': 'auto !important',
          'margin-right': 'auto !important',
          'padding-bottom': '0.28em !important',
          'break-after': 'avoid !important',
          'page-break-after': 'avoid !important',
        },
        'h4, h5, h6': {
          color: `${palette.heading} !important`,
          'font-family': `${stack} !important`,
          'font-weight': '700 !important',
          'line-height': '1.3 !important',
          'text-align': 'left !important',
          'text-indent': '0 !important',
          'margin-top': '0.8em !important',
          'margin-bottom': '0.45em !important',
          'break-after': 'avoid !important',
        },
        blockquote: {
          color: `${palette.text} !important`,
          'font-family': `${stack} !important`,
          'text-align': 'left !important',
          'text-indent': '0 !important',
          margin: '0.85em 0 !important',
          padding: '0.55em 1em !important',
          'border-left': `2px solid ${palette.link} !important`,
          'font-style': 'italic !important',
        },
        'ul, ol': {
          'text-align': 'left !important',
          margin: '0.6em 0 !important',
          'padding-left': '1.4em !important',
        },
        li: {
          'text-align': 'left !important',
          'text-indent': '0 !important',
          'margin-bottom': '0.35em !important',
        },
        'figure, figcaption, .cover, .titlepage': {
          'text-align': 'center !important',
          'margin-left': 'auto !important',
          'margin-right': 'auto !important',
        },
        'img, svg': {
          display: 'block !important',
          margin: '0.8em auto !important',
          'max-width': '100% !important',
          'max-height': '68vh !important',
          height: 'auto !important',
        },
        a: {
          color: `${palette.link} !important`,
        },
      });
      rendition.themes.fontSize(EPUB_FONT_SIZES[fontSize]);
    },
    [theme, fontFamily, fontSize, lineHeight]
  );

  const jumpToHref = useCallback((href: string) => {
    const rendition = renditionRef.current;
    if (!rendition || !href) return;
    void rendition.display(href).catch(() => {
      // Retry without anchor fragment if fragment target fails
      const baseHref = href.split('#')[0];
      if (baseHref && baseHref !== href) {
        void rendition.display(baseHref).catch(() => {});
      }
    });
  }, []);

  const openCandidate = useCallback(
    async (
      target: EpubCandidate,
      allCandidates: EpubCandidate[],
      signal?: AbortSignal
    ) => {
      setActiveCandidate(target);
      setLoadedBuffer(null);
      setLocationsReady(false);
      setDownloadPercent(0);
      setStatus('downloading');
      onProgressChange({
        percentage: 0,
        chapterLabel: null,
        pageLabel: 'Downloading EPUB',
        compactLabel: '0%',
        isReady: false,
      });

      // Try selected candidate first, then seamlessly fall back to remaining candidates if one is corrupted/unreachable
      const queue = [
        target,
        ...allCandidates.filter(
          (c) => !(c.identifier === target.identifier && c.fileName === target.fileName)
        ),
      ].slice(0, 4);

      for (const candidate of queue) {
        if (signal?.aborted) return;
        setActiveCandidate(candidate);
        setDownloadPercent(0);
        try {
          let buffer: ArrayBuffer;
          if (candidate.source?.startsWith('local-download::')) {
            const localId = candidate.source.slice('local-download::'.length);
            const record = await getLocalDownloadRecord(localId);
            if (!record?.buffer) {
              throw new Error('Local EPUB file not found');
            }
            buffer = record.buffer;
            if (!signal?.aborted) setDownloadPercent(100);
          } else {
            buffer = await fetchEpubArrayBuffer(
              candidate,
              (pct) => {
                if (!signal?.aborted) setDownloadPercent(pct);
              },
              signal
            );
          }
          if (signal?.aborted) return;
          setStatus('opening');
          setLoadedBuffer(buffer);
          onCandidatesReady(allCandidates, candidate.identifier, (next) => {
            void openCandidate(next, allCandidates);
          });
          return;
        } catch {
          if (signal?.aborted) return;
          // Try next EPUB candidate automatically
        }
      }

      if (!signal?.aborted) {
        setStatus('empty');
      }
    },
    [onCandidatesReady, onProgressChange]
  );

  // Discover EPUB editions (checking locally saved downloads first) when entering EPUB mode for this book
  useEffect(() => {
    const controller = new AbortController();
    setStatus('searching');
    setActiveCandidate(null);
    setLoadedBuffer(null);
    setCustomQuery(`${bookTitle} ${bookAuthor}`);

    Promise.all([
      listLocalDownloads().catch(() => []),
      findEpubCandidates(
        bookTitle,
        bookAuthor,
        preferredEditionsRef.current,
        controller.signal
      ).catch(() => [] as EpubCandidate[]),
    ]).then(([localList, remoteFound]) => {
      if (controller.signal.aborted) return;

      const matchingLocal = localList.filter((item) => item.bookId === bookId);
      const localCandidates: EpubCandidate[] = matchingLocal.map((item) => ({
        identifier: item.identifier,
        title: `${item.editionTitle} (Saved Locally)`,
        creator: item.creator,
        year: item.year,
        fileName: item.fileName,
        fileSize: item.fileSize,
        downloadUrl: '',
        fallbackUrl: '',
        source: `local-download::${item.id}`,
      }));

      const seen = new Set(localCandidates.map((c) => c.identifier));
      const found = [
        ...localCandidates,
        ...remoteFound.filter((c) => !seen.has(c.identifier)),
      ];

      if (found.length === 0) {
        onCandidatesReady([], null, () => {});
        setStatus('empty');
        return;
      }
      onCandidatesReady(found, found[0].identifier, (next) => {
        void openCandidate(next, found);
      });
      void openCandidate(found[0], found, controller.signal);
    });

    return () => controller.abort();
  }, [bookId, bookTitle, bookAuthor, openCandidate, onCandidatesReady]);

  // Mount epub.js Book + Rendition whenever a fresh EPUB binary buffer is loaded
  useEffect(() => {
    if (!loadedBuffer || !activeCandidate || !viewerRef.current) return;

    let disposed = false;
    const container = viewerRef.current;
    container.innerHTML = '';

    // Copy ArrayBuffer so the cached master copy stays intact if user toggles modes
    const epubBook = ePub(loadedBuffer.slice(0));
    bookRef.current = epubBook;

    const rendition = epubBook.renderTo(container, {
      width: '100%',
      height: '100%',
      flow: 'paginated',
      manager: 'default',
      spread: isSpread ? 'always' : 'none',
      minSpreadWidth: 820,
    });
    renditionRef.current = rendition;

    rendition.hooks.content.register((contents: { document?: Document }) => {
      const doc = contents?.document;
      if (!doc?.head || doc.getElementById('openpages-epub-fonts')) return;
      const link = doc.createElement('link');
      link.id = 'openpages-epub-fonts';
      link.rel = 'stylesheet';
      link.href =
        'https://fonts.googleapis.com/css2?family=Literata:ital,opsz,wght@0,7..72,400..700;1,7..72,400..600&family=Lora:ital,wght@0,400;0,500;0,600;0,700;1,400&family=Merriweather:ital,wght@0,400;0,700;1,400&display=swap';
      doc.head.appendChild(link);
    });

    applyEpubTheme(rendition);

    // Handle arrow keys and presentation shortcuts when focus is inside the EPUB iframe
    const onIframeKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        setTurnPulse((p) => ({ key: p.key + 1, dir: 1 }));
        void rendition.next();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setTurnPulse((p) => ({ key: p.key + 1, dir: -1 }));
        void rendition.prev();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        onToggleFocusMode?.();
      } else if (e.key === 'Escape') {
        onToggleFocusMode?.(false);
      }
    };
    rendition.on('keydown', onIframeKeyDown);

    // Handle horizontal touch-swipe gestures inside the EPUB iframe on mobile
    let touchStart: { x: number; y: number } | null = null;
    const onIframeTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    };
    const onIframeTouchEnd = (e: TouchEvent) => {
      const start = touchStart;
      touchStart = null;
      if (!start || e.changedTouches.length !== 1) return;
      const dx = e.changedTouches[0].clientX - start.x;
      const dy = e.changedTouches[0].clientY - start.y;
      if (Math.abs(dx) >= 44 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        if (dx < 0) {
          setTurnPulse((p) => ({ key: p.key + 1, dir: 1 }));
          void rendition.next();
        } else {
          setTurnPulse((p) => ({ key: p.key + 1, dir: -1 }));
          void rendition.prev();
        }
      }
    };
    rendition.on('touchstart', onIframeTouchStart);
    rendition.on('touchend', onIframeTouchEnd);

    const handleRelocated = (location: Location) => {
      if (disposed || !location?.start) return;
      const startCfi = location.start.cfi;
      if (startCfi) {
        saveEpubCfi(bookId, activeCandidate.identifier, startCfi);
      }

      setAtStart(Boolean(location.atStart));
      setAtEnd(Boolean(location.atEnd));

      // Compute accurate percentage (using generated locations when ready, else spine ratio)
      let pct = 0;
      const totalLocs = epubBook.locations?.length() ?? 0;
      if (totalLocs > 0 && startCfi) {
        const rawPct = epubBook.locations.percentageFromCfi(startCfi);
        pct = Number.isFinite(rawPct) ? Math.round(rawPct * 100) : 0;
      } else {
        const spineTotal = Math.max(1, spineCountRef.current);
        pct = Math.min(99, Math.round(((location.start.index + 1) / spineTotal) * 100));
      }
      pct = Math.min(100, Math.max(0, pct));
      setProgressPct(pct);

      // Match active chapter from EPUB navigation TOC (handling nested paths & anchor fragments) + DOM headings
      const currentHref = location.start.href ?? '';
      const matchingTocItems = tocRef.current.filter((item) =>
        hrefPathsMatch(item.href, currentHref)
      );

      let matchedLabel: string | null = null;
      const activeContents = (
        rendition.getContents() as unknown as Array<{ document?: Document }>
      )?.[0];
      const activeDoc = activeContents?.document;
      let startRange: Range | null = null;
      if (startCfi) {
        try {
          startRange = rendition.getRange(startCfi) as Range;
        } catch {
          startRange = null;
        }
      }

      if (matchingTocItems.length > 1 && activeDoc && startRange) {
        // Multiple chapters live in the same HTML file with #fragment anchors — pick the latest anchor at or above current location
        let bestItem: EpubTocItem | null = matchingTocItems[0];
        for (const item of matchingTocItems) {
          const frag = getHrefFragment(item.href);
          if (!frag) continue;
          const anchorEl = activeDoc.getElementById(frag);
          if (!anchorEl) continue;
          try {
            const elRange = activeDoc.createRange();
            elRange.selectNodeContents(anchorEl);
            if (elRange.compareBoundaryPoints(Range.START_TO_START, startRange) <= 0) {
              bestItem = item;
            }
          } catch {
            // Ignore cross-document range errors
          }
        }
        matchedLabel = bestItem?.label ?? null;
      } else if (matchingTocItems.length > 0) {
        matchedLabel = matchingTocItems[0]?.label ?? null;
      }

      // If TOC missed or returned a generic/filename label, inspect rendered DOM headings cleanly
      if ((!matchedLabel || isGenericSectionLabel(matchedLabel)) && activeDoc) {
        const bookKey = normalizeTitleCompareKey(bookTitle);
        const headings = Array.from(
          activeDoc.querySelectorAll(
            'h1, h2, h3, [role="heading"], .chapter-title, .chapter-heading, .title'
          )
        );
        let pickedDomTitle: string | null = null;
        for (const el of headings) {
          const raw = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
          const cleaned = cleanEpubHeadingLabel(raw);
          if (!cleaned || cleaned.length < 2 || cleaned.length > 90) continue;
          if (/^\d{1,4}$/.test(cleaned)) continue;
          const key = normalizeTitleCompareKey(cleaned);
          if (key === bookKey || isGenericSectionLabel(cleaned)) continue;
          if (startRange) {
            try {
              const hRange = activeDoc.createRange();
              hRange.selectNodeContents(el);
              if (hRange.compareBoundaryPoints(Range.START_TO_START, startRange) <= 0) {
                pickedDomTitle = cleaned;
              } else if (!pickedDomTitle) {
                // Heading visible near top of first page of section
                pickedDomTitle = cleaned;
                break;
              }
            } catch {
              if (!pickedDomTitle) pickedDomTitle = cleaned;
            }
          } else {
            pickedDomTitle = cleaned;
            break;
          }
        }
        if (pickedDomTitle) {
          matchedLabel = pickedDomTitle;
        }
      }

      const nextChapter =
        matchedLabel && !isGenericSectionLabel(matchedLabel) ? matchedLabel : null;
      setChapterLabel(nextChapter);

      const dispPage = location.start.displayed?.page;
      const dispTotal = location.start.displayed?.total;
      const pLabel =
        dispPage && dispTotal
          ? `Section ${dispPage} of ${dispTotal} · ${pct}%`
          : `${pct}% read`;
      const cLabel =
        dispPage && dispTotal ? `${dispPage} / ${dispTotal} (${pct}%)` : `${pct}%`;

      setPageInfoLabel(pLabel);
      setCompactLabel(cLabel);
      onProgressChange({
        percentage: pct,
        chapterLabel: nextChapter,
        pageLabel: pLabel,
        compactLabel: cLabel,
        isReady: true,
      });
    };

    rendition.on('relocated', handleRelocated);

    // Responsive container resize observer
    const resizeObserver = new ResizeObserver((entries) => {
      if (disposed) return;
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 120 && rect.height > 120) {
        try {
          rendition.resize(Math.floor(rect.width), Math.floor(rect.height));
        } catch {
          // Ignore transient resize during teardown
        }
      }
    });
    resizeObserver.observe(container);

    void (async () => {
      try {
        await epubBook.ready;
        await epubBook.opened;
        if (disposed) return;

        // Inspect valid spine items (skip any entry lacking url/href)
        const rawSpineItems =
          (epubBook.spine as unknown as {
            spineItems?: Array<{ href?: string; url?: string; index?: number; linear?: boolean }>;
          })?.spineItems ?? [];
        const validSpineItems = rawSpineItems.filter((item) => Boolean(item?.url || item?.href));
        spineCountRef.current = Math.max(1, validSpineItems.length || rawSpineItems.length);

        const firstValidSection =
          validSpineItems.find((item) => item.linear !== false) ?? validSpineItems[0];

        if (!firstValidSection) {
          throw new Error('EPUB contains no readable sections');
        }

        // Extract authentic EPUB Table of Contents (with clean spine fallback if sparse)
        const nav = await epubBook.loaded.navigation;
        if (!disposed) {
          let flat = flattenToc(nav?.toc ?? []);
          if (flat.length < 2 && validSpineItems.length > 1) {
            const spineFallback: EpubTocItem[] = [];
            validSpineItems.forEach((sec, idx) => {
              const secHref = sec.href || sec.url;
              if (!secHref) return;
              const rawName = decodeSafeHref(secHref)
                .split('/')
                .pop()
                ?.replace(/\.(x?html?|xml)$/i, '')
                .replace(/[_-]+/g, ' ')
                .trim();
              if (!rawName) return;
              const cleaned = cleanEpubHeadingLabel(rawName);
              const label = isGenericSectionLabel(cleaned)
                ? `Section ${idx + 1}`
                : cleaned;
              spineFallback.push({
                id: `spine-${idx}`,
                label,
                href: secHref,
                depth: 0,
              });
            });
            if (spineFallback.length > flat.length) {
              flat = spineFallback;
            }
          }
          tocRef.current = flat;
          onTocReady(flat, jumpToHref);
        }

        const displayFirstValid = () =>
          firstValidSection.href
            ? rendition.display(firstValidSection.href)
            : rendition.display(firstValidSection.index ?? 0);

        // Restore saved CFI position or display first valid spine section
        const savedCfi = getSavedEpubCfi(bookId, activeCandidate.identifier);
        try {
          if (savedCfi) {
            await rendition.display(savedCfi);
          } else {
            await displayFirstValid();
          }
        } catch {
          await displayFirstValid();
        }

        if (disposed) return;
        setStatus('ready');

        // Generate book-wide CFI locations in the background for smooth scrubber jumping
        void epubBook.locations
          .generate(1400)
          .then(() => {
            if (disposed) return;
            setLocationsReady(true);
            const curLoc = rendition.location;
            if (curLoc) handleRelocated(curLoc);
          })
          .catch(() => {
            // Locations generation is optional enhancement
          });
      } catch {
        if (!disposed) {
          setStatus('empty');
        }
      }
    })();

    return () => {
      disposed = true;
      resizeObserver.disconnect();
      try {
        rendition.off('keydown', onIframeKeyDown);
        rendition.off('touchstart', onIframeTouchStart);
        rendition.off('touchend', onIframeTouchEnd);
        rendition.off('relocated', handleRelocated);
        rendition.destroy();
      } catch {
        // Ignore cleanup errors
      }
      try {
        epubBook.destroy();
      } catch {
        // Ignore cleanup errors
      }
      renditionRef.current = null;
      bookRef.current = null;
    };
    // Intentionally only rebuild Book/Rendition when loadedBuffer or activeCandidate changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedBuffer, activeCandidate, bookId]);

  // Live-update theme, font family, and font size without reloading the EPUB
  useEffect(() => {
    const rendition = renditionRef.current;
    if (!rendition) return;
    applyEpubTheme(rendition);
  }, [applyEpubTheme]);

  // Live-update Landscape Spread vs Single Page without reloading the EPUB
  useEffect(() => {
    const rendition = renditionRef.current;
    if (!rendition) return;
    try {
      rendition.spread(isSpread ? 'always' : 'none');
      const rect = viewerRef.current?.getBoundingClientRect();
      if (rect && rect.width > 120 && rect.height > 120) {
        rendition.resize(Math.floor(rect.width), Math.floor(rect.height));
      }
    } catch {
      // Ignore if rendition not yet attached
    }
  }, [isSpread]);

  const handleNext = useCallback(() => {
    const rendition = renditionRef.current;
    if (!rendition || atEnd) return;
    setTurnPulse((p) => ({ key: p.key + 1, dir: 1 }));
    void rendition.next().catch(() => {});
  }, [atEnd]);

  const handlePrev = useCallback(() => {
    const rendition = renditionRef.current;
    if (!rendition || atStart) return;
    setTurnPulse((p) => ({ key: p.key + 1, dir: -1 }));
    void rendition.prev().catch(() => {});
  }, [atStart]);

  useEffect(() => {
    onControlsReady?.({
      prev: handlePrev,
      next: handleNext,
      canPrev: status === 'ready' && !atStart,
      canNext: status === 'ready' && !atEnd,
    });
  }, [onControlsReady, handlePrev, handleNext, status, atStart, atEnd]);

  // Outer window keyboard navigation while in EPUB mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if (status !== 'ready') return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        handlePrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [status, handleNext, handlePrev]);

  const handleScrubChange = (pct: number) => {
    setProgressPct(pct);
    const book = bookRef.current;
    const rendition = renditionRef.current;
    if (!book || !rendition) return;

    if (locationsReady && (book.locations?.length() ?? 0) > 0) {
      const cfi = book.locations.cfiFromPercentage(pct / 100);
      if (cfi) {
        void rendition.display(cfi);
      }
    } else {
      const spineTotal = Math.max(1, spineCountRef.current);
      const targetSpine = Math.min(
        spineTotal - 1,
        Math.max(0, Math.round((pct / 100) * (spineTotal - 1)))
      );
      void rendition.display(targetSpine);
    }
  };

  const handleManualEpubSearch = async (e: FormEvent) => {
    e.preventDefault();
    const q = customQuery.trim();
    if (!q) return;
    setStatus('searching');
    const found = await findEpubCandidates(q, '', []);
    if (found.length === 0) {
      setStatus('empty');
      return;
    }
    onCandidatesReady(found, found[0].identifier, (next) => {
      void openCandidate(next, found);
    });
    void openCandidate(found[0], found);
  };

  if (status === 'empty') {
    return (
      <BookUnavailableNotice
        bookTitle={bookTitle}
        bookAuthor={bookAuthor}
        styles={styles}
        bothModesUnavailable={readerUnavailable}
        customQuery={customQuery}
        onCustomQueryChange={setCustomQuery}
        onManualLookup={handleManualEpubSearch}
        onFindOtherBooks={onFindOtherBooks || onSwitchToTextMode}
        alternateActionLabel={!readerUnavailable ? 'Switch to Standard Reader' : undefined}
        onAlternateAction={!readerUnavailable ? onSwitchToTextMode : undefined}
      />
    );
  }

  const isLoading = status === 'searching' || status === 'downloading' || status === 'opening';

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Main EPUB Stage with Left/Right Hover Page-Turn Arrows */}
      <div
        className={`group/epub relative flex-1 min-h-0 flex items-center justify-center overflow-hidden ${
          focusMode ? 'p-1.5 sm:p-6 pb-14 sm:pb-16' : 'p-1.5 sm:p-5 lg:px-7 lg:py-4'
        }`}
      >
        {/* Left Hover Page-Turn Arrow */}
        {status === 'ready' && (
          <button
            type="button"
            disabled={atStart}
            onClick={handlePrev}
            aria-label="Previous EPUB page"
            className={`hidden md:flex absolute left-3 top-1/2 -translate-y-1/2 z-30 w-10 h-10 items-center justify-center border rounded-full shadow-md opacity-0 group-hover/epub:opacity-95 focus-visible:opacity-100 hover:scale-105 disabled:opacity-0 disabled:pointer-events-none transition-all duration-200 cursor-pointer ${styles.panel}`}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}

        <div
          className={`relative w-full h-full max-w-[840px] max-h-[820px] p-1 sm:p-2 border rounded-[8px] sm:rounded-[10px] transition-colors ${
            styles.bookOuter || styles.panel
          }`}
        >
          <div
            className={`relative w-full h-full flex flex-col border rounded-[6px] overflow-hidden ${styles.sheet}`}
          >
            {/* Running EPUB Book Header */}
            <div
              className={`shrink-0 px-3.5 sm:px-9 h-8 sm:h-9 border-b flex items-center justify-between gap-4 text-[11px] font-medium tracking-[0.02em] ${styles.border} ${styles.muted}`}
            >
              <span className="truncate">{bookTitle}</span>
              <span className="truncate italic font-serif text-[11.5px] sm:text-[12px] shrink-0 max-w-[46%]">
                {chapterLabel || bookAuthor}
              </span>
            </div>

            {/* Center Book Spine Shadow in Landscape Two-Page Spread */}
            {isSpread && status === 'ready' && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-9 bottom-0 left-1/2 -translate-x-1/2 z-10 w-8 flex"
              >
                <div className="w-1/2 h-full bg-gradient-to-l from-black/[0.04] to-transparent border-r border-black/[0.06]" />
                <div className="w-1/2 h-full bg-gradient-to-r from-black/[0.03] to-transparent" />
              </div>
            )}

            {/* Subtle Paper Light-Sweep on Page Turn */}
            {turnPulse.key > 0 && status === 'ready' && (
              <motion.div
                key={turnPulse.key}
                aria-hidden="true"
                initial={{ opacity: 0.24, x: turnPulse.dir > 0 ? '30%' : '-30%' }}
                animate={{ opacity: 0, x: '0%' }}
                transition={{ duration: 0.3, ease: GPU_EASE }}
                className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-r from-transparent via-black/[0.04] to-transparent"
              />
            )}

            {/* epub.js Mount Container */}
            <div className="relative flex-1 min-h-0 w-full overflow-hidden px-2.5 sm:px-9 py-2 sm:py-3">
              <div ref={viewerRef} className="w-full h-full" />

              {/* Loading Overlay */}
              {isLoading && (
                <div
                  className={`absolute inset-0 z-20 flex flex-col items-center justify-center px-6 text-center space-y-4 ${styles.sheet}`}
                >
                  <div className="w-8 h-8 border-2 border-[#00A9B5] border-t-transparent rounded-full animate-spin" />
                  <div className="space-y-1">
                    <h2 className="font-display font-bold text-[17px] tracking-[-0.01em]">
                      {status === 'searching'
                        ? 'Finding EPUB Edition'
                        : status === 'downloading'
                        ? downloadPercent > 0
                          ? `Fetching EPUB (${downloadPercent}%)`
                          : 'Fetching EPUB Book'
                        : 'Opening EPUB'}
                    </h2>
                    <p className={`text-[13px] ${styles.muted}`}>
                      {bookTitle} — {bookAuthor}
                    </p>
                  </div>
                  {status === 'downloading' && downloadPercent > 0 && (
                    <div className="w-52 h-1.5 rounded-full bg-black/10 overflow-hidden">
                      <div
                        className="h-full transition-all duration-150 bg-[#00A9B5]"
                        style={{ width: `${downloadPercent}%` }}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Hover Page-Turn Arrow */}
        {status === 'ready' && (
          <button
            type="button"
            disabled={atEnd}
            onClick={handleNext}
            aria-label="Next EPUB page"
            className={`hidden md:flex absolute right-3 top-1/2 -translate-y-1/2 z-30 w-10 h-10 items-center justify-center border rounded-full shadow-md opacity-0 group-hover/epub:opacity-95 focus-visible:opacity-100 hover:scale-105 disabled:opacity-0 disabled:pointer-events-none transition-all duration-200 cursor-pointer ${styles.panel}`}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Bottom Previous · Position · Next Bar (matching Reader UI) */}
      {!focusMode && (
        <footer
          className={`shrink-0 z-20 border-t pb-[env(safe-area-inset-bottom)] transition-colors ${styles.bar}`}
        >
          <div className="w-full max-w-[920px] mx-auto px-2.5 sm:px-6 h-[52px] sm:h-[56px] flex items-center justify-between gap-2 sm:gap-3">
            <button
              type="button"
              disabled={status !== 'ready' || atStart}
              onClick={handlePrev}
              aria-label="Previous EPUB page"
              className={`h-9 px-2.5 sm:px-4 border text-[13px] font-semibold inline-flex items-center gap-1 sm:gap-1.5 disabled:opacity-35 disabled:cursor-default transition-colors cursor-pointer shrink-0 ${styles.button}`}
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Previous</span>
            </button>

            <div className="flex-1 flex items-center justify-center gap-2 sm:gap-3 max-w-[340px]">
              <input
                type="range"
                min={0}
                max={100}
                value={progressPct}
                disabled={status !== 'ready'}
                onChange={(e) => handleScrubChange(Number(e.target.value))}
                aria-label="Jump to EPUB reading position"
                className="w-full cursor-pointer disabled:opacity-40 accent-[#00A9B5]"
              />
              <span
                title={pageInfoLabel}
                className={`text-[12px] sm:text-[12.5px] font-medium tabular-nums whitespace-nowrap ${styles.muted}`}
              >
                {compactLabel}
              </span>
            </div>

            <button
              type="button"
              disabled={status !== 'ready' || atEnd}
              onClick={handleNext}
              aria-label="Next EPUB page"
              className={`h-9 px-2.5 sm:px-4 border text-[13px] font-semibold inline-flex items-center gap-1 sm:gap-1.5 disabled:opacity-35 disabled:cursor-default transition-colors cursor-pointer shrink-0 ${styles.button}`}
            >
              <span>Next</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </footer>
      )}
    </div>
  );
}
