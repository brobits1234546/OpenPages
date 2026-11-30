import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type TouchEvent,
} from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  BookMarked,
  Bookmark,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  Info,
  Layers,
  Maximize2,
  Minimize2,
  Search,
  Trash2,
  Type,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { BookCoverId, CatalogBook } from '../data/books';
import { BookCoverArt } from '../components/BookCoverArt';
import {
  EpubReaderView,
  type EpubProgressInfo,
} from '../components/EpubReaderView';
import {
  getPageBookmarks,
  getSavedReadingState,
  loadArchiveEditionContent,
  savePageBookmarks,
  saveReadingState,
  searchArchiveEditions,
  type ArchiveEditionSummary,
  type LoadedBookContent,
  type PageBookmarkItem,
  type ReaderPageBlock,
} from '../services/archiveReaderApi';
import {
  formatEpubSize,
  type EpubCandidate,
  type EpubTocItem,
} from '../services/epubService';

type ReaderTheme = 'paper' | 'cream' | 'sage' | 'night';
type ReaderFont = 'literata' | 'merriweather' | 'lora' | 'georgia';
type ReaderSize = 'sm' | 'md' | 'lg' | 'xl';
type ReaderLineHeight = 'compact' | 'balanced' | 'airy';
type ReaderViewMode = 'text' | 'epub' | 'pages';
type ReaderLayoutMode = 'landscape' | 'single';
type ContentsTab = 'chapters' | 'bookmarks' | 'editions';

interface BookReaderPageProps {
  book: CatalogBook;
  isSaved: boolean;
  onBack: () => void;
  onToggleSave: (id: BookCoverId) => void;
}

interface BookSearchHit {
  pageIndex: number;
  chapterTitle: string | null;
  snippet: string;
}

const GPU_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const FONT_SIZE_ORDER: ReaderSize[] = ['sm', 'md', 'lg', 'xl'];

const THEME_STYLES: Record<
  ReaderTheme,
  {
    root: string;
    bar: string;
    panel: string;
    sheet: string;
    border: string;
    rule: string;
    text: string;
    heading: string;
    muted: string;
    button: string;
    buttonActive: string;
    segmentBg: string;
    swatch: string;
    label: string;
    quoteBg: string;
  }
> = {
  paper: {
    root: 'bg-[#F8F8F8] text-[#111827]',
    bar: 'bg-[#F8F8F8]/95 border-[#E5E7EB]',
    panel: 'bg-white border-[#E5E7EB]',
    sheet:
      'bg-white border-[#E5E7EB] shadow-[0_2px_18px_-4px_rgba(0,0,0,0.06)]',
    border: 'border-[#E5E7EB]',
    rule: 'bg-[#111827]/20',
    text: 'text-[#1F2937]',
    heading: 'text-[#111827]',
    muted: 'text-[#6B7280]',
    button:
      'border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F3F4F6] hover:border-[#D1D5DB]',
    buttonActive: 'border-[#111827] bg-[#111827] text-white',
    segmentBg: 'bg-[#EDEDED]',
    swatch: '#FFFFFF',
    label: 'Clean',
    quoteBg: 'bg-[#F9FAFB] border-[#E5E7EB]',
  },
  cream: {
    root: 'bg-[#F4ECE0] text-[#1B1815]',
    bar: 'bg-[#F4ECE0]/95 border-[#DDD2C3]',
    panel: 'bg-[#FCF7EC] border-[#DDD2C3]',
    sheet:
      'bg-[#FCF7EC] border-[#DDD2C3] shadow-[0_4px_20px_-6px_rgba(33,24,14,0.12)]',
    border: 'border-[#DDD2C3]',
    rule: 'bg-[#1B1815]/20',
    text: 'text-[#231E17]',
    heading: 'text-[#14100C]',
    muted: 'text-[#6A6055]',
    button:
      'border-[#DDD2C3] bg-[#FFFDF8] text-[#1B1815] hover:bg-[#F3E9D8]',
    buttonActive: 'border-[#1B1815] bg-[#1B1815] text-[#FAF6F0]',
    segmentBg: 'bg-[#E7DEC9]',
    swatch: '#FCF7EC',
    label: 'Sepia',
    quoteBg: 'bg-[#F5EEDB] border-[#DDD2C3]',
  },
  sage: {
    root: 'bg-[#E4EBE4] text-[#162018]',
    bar: 'bg-[#E4EBE4]/95 border-[#C5D1C5]',
    panel: 'bg-[#EEF3ED] border-[#C5D1C5]',
    sheet:
      'bg-[#F4F8F3] border-[#C5D1C5] shadow-[0_4px_20px_-6px_rgba(22,32,24,0.1)]',
    border: 'border-[#C5D1C5]',
    rule: 'bg-[#162018]/20',
    text: 'text-[#19221A]',
    heading: 'text-[#0F1710]',
    muted: 'text-[#4D5C50]',
    button:
      'border-[#C5D1C5] bg-white/90 text-[#162018] hover:bg-[#E1EAE0]',
    buttonActive: 'border-[#162018] bg-[#162018] text-[#EEF3ED]',
    segmentBg: 'bg-[#D5E0D5]',
    swatch: '#F4F8F3',
    label: 'Sage',
    quoteBg: 'bg-[#E6EFE5] border-[#C5D1C5]',
  },
  night: {
    root: 'bg-[#111110] text-[#EDE8E1]',
    bar: 'bg-[#141413]/95 border-white/12',
    panel: 'bg-[#1C1B19] border-white/14',
    sheet:
      'bg-[#181715] border-white/12 shadow-[0_18px_46px_-22px_rgba(0,0,0,0.85)]',
    border: 'border-white/12',
    rule: 'bg-white/25',
    text: 'text-[#E7E2DA]',
    heading: 'text-[#FAF6F0]',
    muted: 'text-[#9A948C]',
    button:
      'border-white/15 bg-white/[0.06] text-[#EDE8E1] hover:bg-white/10 hover:border-white/30',
    buttonActive: 'border-[#F7E300] bg-[#F7E300] text-[#141414]',
    segmentBg: 'bg-white/[0.08]',
    swatch: '#181715',
    label: 'Night',
    quoteBg: 'bg-white/[0.04] border-white/12',
  },
};

const FONT_SIZE_BASE: Record<ReaderSize, string> = {
  sm: 'text-[14.5px]',
  md: 'text-[16px]',
  lg: 'text-[18px]',
  xl: 'text-[20px]',
};

const LINE_HEIGHT_CLASS: Record<ReaderLineHeight, string> = {
  compact: 'leading-[1.6]',
  balanced: 'leading-[1.78]',
  airy: 'leading-[1.95]',
};

const READER_FONT_CLASS: Record<ReaderFont, string> = {
  literata: "font-['Literata',Georgia,serif]",
  merriweather: "font-['Merriweather',Georgia,serif]",
  lora: "font-['Lora',Georgia,serif]",
  georgia: "font-[Georgia,'Palatino_Linotype','Book_Antiqua',Palatino,serif]",
};

const READER_FONT_OPTIONS: { id: ReaderFont; label: string }[] = [
  { id: 'literata', label: 'Literata' },
  { id: 'merriweather', label: 'Merriweather' },
  { id: 'lora', label: 'Lora' },
  { id: 'georgia', label: 'Georgia' },
];

const PREFS_STORAGE_KEY = 'openpages_reader_prefs_v1';

function loadSavedReaderFont(): ReaderFont {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const val = parsed?.readerFont;
      if (val === 'literata' || val === 'merriweather' || val === 'lora' || val === 'georgia') {
        return val;
      }
    }
  } catch {
    // Ignore storage read error
  }
  return 'literata';
}

function extractPagePlainText(blocks: ReaderPageBlock[]): string {
  const parts: string[] = [];
  for (const b of blocks) {
    if ('text' in b && b.text) parts.push(b.text);
    else if (b.type === 'title-page') parts.push(`${b.title} ${b.author}`);
    else if (b.type === 'toc-page') parts.push(b.entries.map((e) => e.label).join(' '));
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function TitlePageCoverArt({
  bookId,
  title,
  author,
  accentHex,
  coverUrl,
  fallbackCoverUrl,
  borderClass,
}: {
  bookId: BookCoverId;
  title: string;
  author: string;
  accentHex?: string;
  coverUrl?: string;
  fallbackCoverUrl?: string;
  borderClass: string;
}) {
  const sources = [coverUrl, fallbackCoverUrl].filter(
    (src, idx, arr): src is string => Boolean(src) && arr.indexOf(src) === idx
  );
  const [sourceIndex, setSourceIndex] = useState(0);

  useEffect(() => {
    setSourceIndex(0);
  }, [bookId, coverUrl, fallbackCoverUrl]);

  const activeSrc = sources[sourceIndex];

  return (
    <div
      className={`w-[210px] sm:w-[250px] lg:w-[290px] aspect-[0.68] rounded-xl border overflow-hidden shadow-[0_18px_42px_-12px_rgba(0,0,0,0.38)] shrink-0 ${borderClass}`}
    >
      {activeSrc ? (
        <img
          src={activeSrc}
          alt={`${title} book cover`}
          onError={() => setSourceIndex((prev) => prev + 1)}
          onLoad={(e) => {
            if (
              e.currentTarget.naturalWidth < 25 ||
              e.currentTarget.naturalHeight < 25
            ) {
              setSourceIndex((prev) => prev + 1);
            }
          }}
          className="w-full h-full object-cover"
        />
      ) : (
        <BookCoverArt
          id={bookId}
          title={title}
          author={author}
          accentHex={accentHex}
        />
      )}
    </div>
  );
}

export function BookReaderPage({
  book,
  isSaved,
  onBack,
  onToggleSave,
}: BookReaderPageProps) {
  const [editions, setEditions] = useState<ArchiveEditionSummary[]>([]);
  const [selectedEdition, setSelectedEdition] =
    useState<ArchiveEditionSummary | null>(null);
  const [content, setContent] = useState<LoadedBookContent | null>(null);
  const [status, setStatus] = useState<'searching' | 'loading' | 'ready' | 'empty'>(
    'searching'
  );
  const [pageIndex, setPageIndex] = useState(0);
  const [pageInputText, setPageInputText] = useState('1');
  const [pageDirection, setPageDirection] = useState(1);

  const [viewMode, setViewMode] = useState<ReaderViewMode>('text');
  const layoutMode: ReaderLayoutMode = 'landscape';
  const [isWideViewport, setIsWideViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 820 : true
  );
  const [theme, setTheme] = useState<ReaderTheme>('paper');
  const [fontFamily, setFontFamily] = useState<ReaderFont>(() => loadSavedReaderFont());
  const [fontSize, setFontSize] = useState<ReaderSize>('md');
  const [lineHeight, setLineHeight] = useState<ReaderLineHeight>('balanced');
  const [focusMode, setFocusMode] = useState(false);

  // Panels & Popovers
  const [tocOpen, setTocOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [inBookSearchOpen, setInBookSearchOpen] = useState(false);
  const [tocTab, setTocTab] = useState<ContentsTab>('chapters');
  const [chapterFilter, setChapterFilter] = useState('');
  const [bookSearchQuery, setBookSearchQuery] = useState('');
  const [customSearch, setCustomSearch] = useState('');

  // Persisted Per-Page Bookmarks
  const [pageBookmarks, setPageBookmarks] = useState<PageBookmarkItem[]>(() =>
    getPageBookmarks(book.id)
  );

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const inBookSearchInputRef = useRef<HTMLInputElement | null>(null);
  const userNavigatedRef = useRef(false);
  const swipeTouchRef = useRef<{ x: number; y: number } | null>(null);

  // EPUB mode state
  const [epubToc, setEpubToc] = useState<EpubTocItem[]>([]);
  const [epubCandidates, setEpubCandidates] = useState<EpubCandidate[]>([]);
  const [activeEpubId, setActiveEpubId] = useState<string | null>(null);
  const [epubProgress, setEpubProgress] = useState<EpubProgressInfo>({
    percentage: 0,
    chapterLabel: null,
    pageLabel: '',
    compactLabel: '0%',
    isReady: false,
  });
  const epubJumpRef = useRef<(href: string) => void>(() => {});
  const epubSelectRef = useRef<(candidate: EpubCandidate) => void>(() => {});
  const [epubNavControls, setEpubNavControls] = useState<{
    prev: () => void;
    next: () => void;
    canPrev: boolean;
    canNext: boolean;
  }>({
    prev: () => {},
    next: () => {},
    canPrev: false,
    canNext: false,
  });

  const handleEpubTocReady = useCallback(
    (items: EpubTocItem[], jumpFn: (href: string) => void) => {
      setEpubToc(items);
      epubJumpRef.current = jumpFn;
    },
    []
  );

  const handleEpubCandidatesReady = useCallback(
    (
      list: EpubCandidate[],
      activeId: string | null,
      selectFn: (candidate: EpubCandidate) => void
    ) => {
      setEpubCandidates(list);
      setActiveEpubId(activeId);
      epubSelectRef.current = selectFn;
    },
    []
  );

  const handleEpubProgressChange = useCallback((info: EpubProgressInfo) => {
    setEpubProgress(info);
  }, []);

  const enterPresentationMode = useCallback(() => {
    setFocusMode(true);
    setSettingsOpen(false);
    setTocOpen(false);
    setInfoOpen(false);
    setInBookSearchOpen(false);
    const rootEl = document.documentElement;
    if (rootEl?.requestFullscreen && !document.fullscreenElement) {
      void rootEl.requestFullscreen().catch(() => {
        // Fallback smoothly to in-viewport full-screen presentation layout
      });
    }
  }, []);

  const exitPresentationMode = useCallback(() => {
    setFocusMode(false);
    if (document.fullscreenElement && document.exitFullscreen) {
      void document.exitFullscreen().catch(() => {});
    }
  }, []);

  const togglePresentationMode = useCallback(
    (next?: boolean) => {
      if (typeof next === 'boolean') {
        if (next) enterPresentationMode();
        else exitPresentationMode();
        return;
      }
      setFocusMode((prev) => {
        const target = !prev;
        if (target) {
          setSettingsOpen(false);
          setTocOpen(false);
          setInfoOpen(false);
          setInBookSearchOpen(false);
          const rootEl = document.documentElement;
          if (rootEl?.requestFullscreen && !document.fullscreenElement) {
            void rootEl.requestFullscreen().catch(() => {});
          }
        } else if (document.fullscreenElement && document.exitFullscreen) {
          void document.exitFullscreen().catch(() => {});
        }
        return target;
      });
    },
    [enterPresentationMode]
  );

  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setFocusMode(false);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      if (document.fullscreenElement && document.exitFullscreen) {
        void document.exitFullscreen().catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 820px)');
    const onChange = () => setIsWideViewport(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      parsed.readerFont = fontFamily;
      window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(parsed));
    } catch {
      // Ignore storage write error
    }
  }, [fontFamily]);

  useEffect(() => {
    setPageBookmarks(getPageBookmarks(book.id));
  }, [book.id]);

  const styles = THEME_STYLES[theme];

  const loadEdition = useCallback(
    async (
      edition: ArchiveEditionSummary,
      fallbackEditions: ArchiveEditionSummary[],
      signal?: AbortSignal
    ) => {
      setSelectedEdition(edition);
      setStatus('loading');
      userNavigatedRef.current = false;

      const metaHint = {
        title: book.title,
        author: book.author,
        coverUrl: book.coverUrl,
      };

      const loaded = await loadArchiveEditionContent(
        edition,
        signal,
        metaHint,
        (partial) => {
          if (signal?.aborted) return;
          const saved = getSavedReadingState(book.id);
          const restoredPage =
            !userNavigatedRef.current && saved && saved.editionId === edition.identifier
              ? Math.min(Math.max(0, saved.pageIndex), Math.max(0, partial.pages.length - 1))
              : 0;
          setContent(partial);
          if (!userNavigatedRef.current) {
            setPageIndex(restoredPage);
          }
          setViewMode((prev) => (prev === 'epub' ? 'epub' : 'text'));
          setStatus('ready');
        }
      );
      if (signal?.aborted) return;

      if (loaded.hasReadableText) {
        setContent(loaded);
        if (!userNavigatedRef.current) {
          const saved = getSavedReadingState(book.id);
          const restoredPage =
            saved && saved.editionId === edition.identifier
              ? Math.min(Math.max(0, saved.pageIndex), Math.max(0, loaded.pages.length - 1))
              : 0;
          setPageIndex(restoredPage);
        }
        setViewMode((prev) => (prev === 'epub' ? 'epub' : 'text'));
        setStatus('ready');
        return;
      }

      const altCandidates = fallbackEditions
        .filter((ed) => ed.identifier !== edition.identifier && ed.hasTextFile)
        .slice(0, 4);

      for (const altCandidate of altCandidates) {
        if (signal?.aborted) return;
        const altLoaded = await loadArchiveEditionContent(altCandidate, signal, metaHint);
        if (signal?.aborted) return;
        if (altLoaded.hasReadableText) {
          setSelectedEdition(altCandidate);
          setContent(altLoaded);
          setPageIndex(0);
          setViewMode((prev) => (prev === 'epub' ? 'epub' : 'text'));
          setStatus('ready');
          return;
        }
      }

      setContent(loaded);
      setPageIndex(0);
      setViewMode((prev) => (prev === 'epub' ? 'epub' : 'pages'));
      setStatus('ready');
    },
    [book.id, book.title, book.author, book.coverUrl]
  );

  // Locate readable editions on mount
  useEffect(() => {
    const controller = new AbortController();
    setStatus('searching');
    setEditions([]);
    setContent(null);
    setSelectedEdition(null);
    setEpubToc([]);
    setEpubCandidates([]);
    setActiveEpubId(null);
    setChapterFilter('');
    setBookSearchQuery('');
    setInBookSearchOpen(false);
    setEpubProgress({
      percentage: 0,
      chapterLabel: null,
      pageLabel: '',
      compactLabel: '0%',
      isReady: false,
    });
    setCustomSearch(`${book.title} ${book.author}`);

    searchArchiveEditions(book.title, book.author, controller.signal, book.iaIds).then(
      (found) => {
        if (controller.signal.aborted) return;
        setEditions(found);
        if (found.length === 0) {
          setStatus('empty');
          return;
        }

        const saved = getSavedReadingState(book.id);
        const preferred =
          (saved && found.find((ed) => ed.identifier === saved.editionId)) ||
          found.find((ed) => ed.hasTextFile) ||
          found[0];

        void loadEdition(preferred, found, controller.signal);
      }
    );

    return () => controller.abort();
  }, [book.id, book.title, book.author, book.iaIds, loadEdition]);

  const totalPages = content?.pages.length ?? 0;

  // Strictly one single full-width landscape slide at a time
  const isShowingTwoPageSpread = false;
  const leftPageIdx = pageIndex;
  const rightPageIdx: number | null = null;

  useEffect(() => {
    setPageInputText(String(leftPageIdx + 1));
  }, [leftPageIdx]);

  const getChapterTitleForPage = useCallback(
    (targetIdx: number): string | null => {
      if (!content || content.chapters.length === 0) return null;
      let active: string | null = null;
      for (const ch of content.chapters) {
        if (ch.pageIndex <= targetIdx) {
          active = ch.title;
        } else {
          break;
        }
      }
      return active;
    },
    [content]
  );

  const activeEndPageIdx = leftPageIdx;
  const currentChapterTitle = useMemo(
    () => getChapterTitleForPage(activeEndPageIdx),
    [getChapterTitleForPage, activeEndPageIdx]
  );

  useEffect(() => {
    if (!content || !selectedEdition || !content.hasReadableText) return;
    saveReadingState(book.id, {
      pageIndex,
      totalPages: content.pages.length,
      editionId: selectedEdition.identifier,
      updatedAt: Date.now(),
      chapterTitle: currentChapterTitle ?? undefined,
      title: book.title,
      author: book.author,
      coverUrl: book.coverUrl,
      accentHex: book.accentHex,
    });
  }, [
    book.id,
    book.title,
    book.author,
    book.coverUrl,
    book.accentHex,
    content,
    selectedEdition,
    pageIndex,
    currentChapterTitle,
  ]);

  const goToPage = useCallback(
    (next: number) => {
      if (totalPages <= 0) return;
      userNavigatedRef.current = true;
      const clamped = Math.min(Math.max(0, next), totalPages - 1);
      setPageDirection(clamped >= pageIndex ? 1 : -1);
      setPageIndex(clamped);
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
    },
    [pageIndex, totalPages]
  );

  const handleNextPage = useCallback(() => {
    if (totalPages <= 0) return;
    goToPage(pageIndex + 1);
  }, [goToPage, pageIndex, totalPages]);

  const handlePrevPage = useCallback(() => {
    if (totalPages <= 0) return;
    goToPage(pageIndex - 1);
  }, [goToPage, pageIndex, totalPages]);

  const canGoPrev = leftPageIdx > 0;
  const canGoNext = leftPageIdx < totalPages - 1;

  const handleZoomOut = () => {
    const idx = FONT_SIZE_ORDER.indexOf(fontSize);
    if (idx > 0) setFontSize(FONT_SIZE_ORDER[idx - 1]);
  };

  const handleZoomIn = () => {
    const idx = FONT_SIZE_ORDER.indexOf(fontSize);
    if (idx < FONT_SIZE_ORDER.length - 1) setFontSize(FONT_SIZE_ORDER[idx + 1]);
  };

  const handlePageInputSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(pageInputText, 10);
    if (!Number.isNaN(parsed) && totalPages > 0) {
      goToPage(parsed - 1);
    } else {
      setPageInputText(String(leftPageIdx + 1));
    }
  };

  const isCurrentPageBookmarked = useMemo(
    () =>
      pageBookmarks.some(
        (bm) => bm.pageIndex === leftPageIdx || bm.pageIndex === rightPageIdx
      ),
    [pageBookmarks, leftPageIdx, rightPageIdx]
  );

  const handleToggleCurrentPageBookmark = useCallback(() => {
    if (!content || viewMode !== 'text') return;
    const existsOnCurrent = pageBookmarks.some(
      (bm) => bm.pageIndex === leftPageIdx || bm.pageIndex === rightPageIdx
    );
    let updated: PageBookmarkItem[];
    if (existsOnCurrent) {
      updated = pageBookmarks.filter(
        (bm) => bm.pageIndex !== leftPageIdx && bm.pageIndex !== rightPageIdx
      );
    } else {
      const blocks = content.pages[leftPageIdx] ?? [];
      const snippet =
        extractPagePlainText(blocks).slice(0, 120) || `Page ${leftPageIdx + 1}`;
      updated = [
        ...pageBookmarks,
        {
          pageIndex: leftPageIdx,
          chapterTitle: getChapterTitleForPage(leftPageIdx) ?? undefined,
          snippet,
          createdAt: Date.now(),
        },
      ];
    }
    setPageBookmarks(updated);
    savePageBookmarks(book.id, updated);
  }, [
    book.id,
    content,
    viewMode,
    pageBookmarks,
    leftPageIdx,
    rightPageIdx,
    getChapterTitleForPage,
  ]);

  const handleRemoveBookmark = useCallback(
    (targetPageIndex: number) => {
      const updated = pageBookmarks.filter((bm) => bm.pageIndex !== targetPageIndex);
      setPageBookmarks(updated);
      savePageBookmarks(book.id, updated);
    },
    [book.id, pageBookmarks]
  );

  const inBookSearchHits = useMemo<BookSearchHit[]>(() => {
    const q = bookSearchQuery.trim().toLowerCase();
    if (!q || q.length < 2 || !content?.pages.length) return [];
    const hits: BookSearchHit[] = [];
    for (let idx = 0; idx < content.pages.length && hits.length < 40; idx++) {
      const plain = extractPagePlainText(content.pages[idx]);
      const pos = plain.toLowerCase().indexOf(q);
      if (pos !== -1) {
        const start = Math.max(0, pos - 42);
        const end = Math.min(plain.length, pos + q.length + 78);
        const snippet =
          (start > 0 ? '...' : '') +
          plain.slice(start, end) +
          (end < plain.length ? '...' : '');
        hits.push({
          pageIndex: idx,
          chapterTitle: getChapterTitleForPage(idx),
          snippet,
        });
      }
    }
    return hits;
  }, [bookSearchQuery, content, getChapterTitleForPage]);

  const filteredChapters = useMemo(() => {
    if (!content?.chapters) return [];
    const q = chapterFilter.trim().toLowerCase();
    if (!q) return content.chapters;
    return content.chapters.filter((ch) => ch.title.toLowerCase().includes(q));
  }, [content, chapterFilter]);

  const filteredEpubToc = useMemo(() => {
    const q = chapterFilter.trim().toLowerCase();
    if (!q) return epubToc;
    return epubToc.filter((item) => item.label.toLowerCase().includes(q));
  }, [epubToc, chapterFilter]);

  const handleBookTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    swipeTouchRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleBookTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    const start = swipeTouchRef.current;
    swipeTouchRef.current = null;
    if (!start || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0 && canGoNext) {
        handleNextPage();
      } else if (dx > 0 && canGoPrev) {
        handlePrevPage();
      }
    }
  };

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')
      ) {
        if (e.key === 'Escape') {
          setInBookSearchOpen(false);
          target.blur();
        }
        return;
      }
      if (e.key === 'Escape') {
        setTocOpen(false);
        setSettingsOpen(false);
        setInfoOpen(false);
        setInBookSearchOpen(false);
        exitPresentationMode();
        return;
      }
      if (status === 'ready' && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault();
        togglePresentationMode();
        return;
      }
      if (status === 'ready' && (e.key === 'c' || e.key === 'C')) {
        e.preventDefault();
        setTocOpen((prev) => !prev);
        setSettingsOpen(false);
        setInfoOpen(false);
        setInBookSearchOpen(false);
        return;
      }
      if (viewMode === 'text' && status === 'ready') {
        if (e.key === '/') {
          e.preventDefault();
          setInBookSearchOpen((prev) => !prev);
          setSettingsOpen(false);
          setTocOpen(false);
          setInfoOpen(false);
          window.setTimeout(() => inBookSearchInputRef.current?.focus(), 60);
          return;
        }
        if (e.key === 'b' || e.key === 'B') {
          e.preventDefault();
          handleToggleCurrentPageBookmark();
          return;
        }
        if (e.key === 'ArrowRight' || e.key === 'PageDown') {
          e.preventDefault();
          handleNextPage();
        } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
          e.preventDefault();
          handlePrevPage();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [
    handleNextPage,
    handlePrevPage,
    handleToggleCurrentPageBookmark,
    exitPresentationMode,
    togglePresentationMode,
    viewMode,
    status,
  ]);

  const handleManualLookup = async (e: FormEvent) => {
    e.preventDefault();
    const q = customSearch.trim();
    if (!q) return;
    setStatus('searching');
    const found = await searchArchiveEditions(q, '', undefined);
    setEditions(found);
    if (found.length === 0) {
      setStatus('empty');
      return;
    }
    const preferred = found.find((ed) => ed.hasTextFile) || found[0];
    void loadEdition(preferred, found);
  };

  const progressPercent =
    totalPages > 0 ? Math.round(((activeEndPageIdx + 1) / totalPages) * 100) : 0;

  const estimatedMinutesLeft = useMemo(() => {
    if (!content || totalPages <= 0 || content.wordCount <= 0) return null;
    const remainingRatio = Math.max(0, (totalPages - (activeEndPageIdx + 1)) / totalPages);
    const wordsRemaining = Math.round(content.wordCount * remainingRatio);
    const mins = Math.max(1, Math.round(wordsRemaining / 235));
    if (activeEndPageIdx + 1 >= totalPages) return 0;
    return mins;
  }, [content, totalPages, activeEndPageIdx]);

  const leftBlocks = content?.pages[leftPageIdx] ?? [];

  const bodyFontClass = READER_FONT_CLASS[fontFamily] ?? READER_FONT_CLASS.literata;

  const activeDropdownLabel =
    viewMode === 'epub'
      ? epubProgress.chapterLabel || 'Contents'
      : currentChapterTitle || 'Contents';

  return (
    <div
      className={`h-dvh w-full flex flex-col overflow-hidden transition-colors duration-200 ${styles.root}`}
    >
      {/* Clean Aligned Reading Top Toolbar */}
      {!focusMode && (
        <header className={`shrink-0 z-30 border-b ${styles.border}`}>
          {/* Desktop Single-Row 3-Zone Aligned Toolbar */}
          <div className="hidden lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4 px-5 xl:px-7 h-[62px]">
            {/* Zone 1 (Left): Back + Cover + Title + Info + Author/Year */}
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={onBack}
                aria-label="Back to library"
                className={`w-9 h-9 rounded-lg border inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer ${styles.button}`}
              >
                <ArrowLeft className="w-4 h-4" />
              </button>

              <div
                className="w-8 h-10 rounded-[5px] border border-black/10 overflow-hidden shrink-0 shadow-2xs flex items-center justify-center text-[10px] font-bold text-white"
                style={{ backgroundColor: book.accentHex || '#111827' }}
              >
                {book.coverUrl ? (
                  <img
                    src={book.coverUrl}
                    alt={book.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span>{book.title.slice(0, 2).toUpperCase()}</span>
                )}
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <h1 className="font-semibold text-[15px] leading-tight truncate">
                    {book.title}
                  </h1>
                  <button
                    type="button"
                    onClick={() => {
                      setInfoOpen((prev) => !prev);
                      setTocOpen(false);
                      setSettingsOpen(false);
                      setInBookSearchOpen(false);
                    }}
                    aria-label="Book details and reading stats"
                    className={`p-0.5 rounded-full hover:opacity-100 opacity-60 transition-opacity shrink-0 cursor-pointer ${styles.muted}`}
                  >
                    <Info className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className={`text-[12px] leading-tight truncate ${styles.muted}`}>
                  by {book.author} · {selectedEdition?.year || book.year}
                </div>
              </div>
            </div>

            {/* Zone 2 (Center): Chapter / Contents Dropdown */}
            <div className="flex justify-center">
              {status === 'ready' && (
                <button
                  type="button"
                  onClick={() => {
                    setTocOpen((prev) => !prev);
                    setSettingsOpen(false);
                    setInfoOpen(false);
                    setInBookSearchOpen(false);
                  }}
                  className={`h-9 px-4 max-w-[290px] rounded-lg border text-[13px] font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                    tocOpen ? styles.buttonActive : styles.button
                  }`}
                >
                  <span className="truncate">{activeDropdownLabel}</span>
                  <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-70" />
                </button>
              )}
            </div>

            {/* Zone 3 (Right): Mode | Typography | Tools */}
            <div className="flex items-center justify-end gap-2 shrink-0">
              {/* Reading Mode Switchers */}
              <div className="flex items-center gap-1.5">
                {status === 'ready' && content && (
                  <button
                    type="button"
                    onClick={() => {
                      if (viewMode === 'pages' && content.hasReadableText) {
                        setViewMode('text');
                      } else {
                        setViewMode('pages');
                      }
                    }}
                    className={`h-9 px-3 rounded-lg border text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      viewMode === 'pages' ? styles.buttonActive : styles.button
                    }`}
                  >
                    {viewMode === 'pages' && content.hasReadableText ? (
                      <>
                        <FileText className="w-3.5 h-3.5" />
                        <span>Reader</span>
                      </>
                    ) : (
                      <>
                        <Layers className="w-3.5 h-3.5" />
                        <span>Pages</span>
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setInBookSearchOpen(false);
                    setInfoOpen(false);
                    setViewMode((prev) =>
                      prev === 'epub'
                        ? content?.hasReadableText
                          ? 'text'
                          : content
                          ? 'pages'
                          : 'text'
                        : 'epub'
                    );
                  }}
                  aria-pressed={viewMode === 'epub'}
                  title={viewMode === 'epub' ? 'Exit EPUB Mode' : 'Switch to EPUB Mode'}
                  className={`h-9 px-3 rounded-lg border text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    viewMode === 'epub' ? styles.buttonActive : styles.button
                  }`}
                >
                  <BookMarked className="w-3.5 h-3.5" />
                  <span>EPUB</span>
                </button>
              </div>

              {(viewMode === 'text' || viewMode === 'epub') && (
                <>
                  <div aria-hidden="true" className={`w-px h-5 ${styles.border} border-l`} />
                  {/* Typography Controls */}
                  <div className="flex items-center gap-1.5">
                    {status === 'ready' && (
                      <>
                        <button
                          type="button"
                          onClick={handleZoomOut}
                          disabled={fontSize === FONT_SIZE_ORDER[0]}
                          aria-label="Decrease font size"
                          title="Smaller text"
                          className={`w-9 h-9 rounded-lg border inline-flex items-center justify-center disabled:opacity-40 disabled:cursor-default transition-colors cursor-pointer ${styles.button}`}
                        >
                          <ZoomOut className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={handleZoomIn}
                          disabled={fontSize === FONT_SIZE_ORDER[FONT_SIZE_ORDER.length - 1]}
                          aria-label="Increase font size"
                          title="Larger text"
                          className={`w-9 h-9 rounded-lg border inline-flex items-center justify-center disabled:opacity-40 disabled:cursor-default transition-colors cursor-pointer ${styles.button}`}
                        >
                          <ZoomIn className="w-4 h-4" />
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setSettingsOpen((prev) => !prev);
                        setTocOpen(false);
                        setInfoOpen(false);
                        setInBookSearchOpen(false);
                      }}
                      aria-label="Display settings"
                      title="Theme & Typeface"
                      className={`w-9 h-9 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer ${
                        settingsOpen ? styles.buttonActive : styles.button
                      }`}
                    >
                      <Type className="w-4 h-4" />
                    </button>
                  </div>
                </>
              )}

              {status === 'ready' && (
                <>
                  <div aria-hidden="true" className={`w-px h-5 ${styles.border} border-l`} />
                  {/* Utility Controls: Search, Bookmark, Presentation */}
                  <div className="flex items-center gap-1.5">
                    {viewMode === 'text' && content?.hasReadableText && (
                      <button
                        type="button"
                        onClick={() => {
                          setInBookSearchOpen((prev) => !prev);
                          setSettingsOpen(false);
                          setTocOpen(false);
                          setInfoOpen(false);
                          window.setTimeout(() => inBookSearchInputRef.current?.focus(), 60);
                        }}
                        aria-label="Search inside book"
                        title="Find inside book (/)"
                        className={`w-9 h-9 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer ${
                          inBookSearchOpen ? styles.buttonActive : styles.button
                        }`}
                      >
                        <Search className="w-4 h-4" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={
                        viewMode === 'text' && content?.hasReadableText
                          ? handleToggleCurrentPageBookmark
                          : () => onToggleSave(book.id)
                      }
                      aria-label={
                        viewMode === 'text' && content?.hasReadableText
                          ? isCurrentPageBookmarked
                            ? 'Remove page bookmark'
                            : 'Bookmark this page'
                          : isSaved
                          ? 'Remove book from shelf'
                          : 'Save book to shelf'
                      }
                      title={
                        viewMode === 'text' && content?.hasReadableText
                          ? 'Bookmark page (B)'
                          : 'Save book'
                      }
                      className={`w-9 h-9 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer ${
                        (viewMode === 'text' ? isCurrentPageBookmarked : isSaved)
                          ? styles.buttonActive
                          : styles.button
                      }`}
                    >
                      <Bookmark
                        className={`w-4 h-4 ${
                          (viewMode === 'text' ? isCurrentPageBookmarked : isSaved)
                            ? 'fill-current'
                            : ''
                        }`}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={enterPresentationMode}
                      aria-label="Presentation mode"
                      title="Presentation Mode (F)"
                      className={`w-9 h-9 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer ${styles.button}`}
                    >
                      <Maximize2 className="w-4 h-4" />
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Mobile & Tablet Clean 2-Row Aligned Toolbar */}
          <div className="lg:hidden">
            <div className="px-3 sm:px-5 h-[56px] flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={onBack}
                  aria-label="Back to library"
                  className={`w-9 h-9 rounded-lg border inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer ${styles.button}`}
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>

                <div
                  className="w-7 h-9 rounded-[4px] border border-black/10 overflow-hidden shrink-0 flex items-center justify-center text-[9px] font-bold text-white"
                  style={{ backgroundColor: book.accentHex || '#111827' }}
                >
                  {book.coverUrl ? (
                    <img
                      src={book.coverUrl}
                      alt={book.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span>{book.title.slice(0, 2).toUpperCase()}</span>
                  )}
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-1 min-w-0">
                    <h1 className="font-semibold text-[14px] leading-tight truncate">
                      {book.title}
                    </h1>
                    <button
                      type="button"
                      onClick={() => {
                        setInfoOpen((prev) => !prev);
                        setTocOpen(false);
                        setSettingsOpen(false);
                        setInBookSearchOpen(false);
                      }}
                      aria-label="Book details and reading stats"
                      className={`p-0.5 rounded-full opacity-60 hover:opacity-100 shrink-0 cursor-pointer ${styles.muted}`}
                    >
                      <Info className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className={`text-[11px] truncate ${styles.muted}`}>
                    {book.author} · {selectedEdition?.year || book.year}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setInBookSearchOpen(false);
                    setInfoOpen(false);
                    setViewMode((prev) =>
                      prev === 'epub'
                        ? content?.hasReadableText
                          ? 'text'
                          : content
                          ? 'pages'
                          : 'text'
                        : 'epub'
                    );
                  }}
                  aria-pressed={viewMode === 'epub'}
                  className={`h-9 px-2.5 rounded-lg border text-[12px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                    viewMode === 'epub' ? styles.buttonActive : styles.button
                  }`}
                >
                  <BookMarked className="w-3.5 h-3.5" />
                  <span>EPUB</span>
                </button>

                {(viewMode === 'text' || viewMode === 'epub') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsOpen((prev) => !prev);
                      setTocOpen(false);
                      setInfoOpen(false);
                      setInBookSearchOpen(false);
                    }}
                    aria-label="Display settings"
                    className={`w-9 h-9 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer ${
                      settingsOpen ? styles.buttonActive : styles.button
                    }`}
                  >
                    <Type className="w-4 h-4" />
                  </button>
                )}

                {status === 'ready' && (
                  <button
                    type="button"
                    onClick={enterPresentationMode}
                    aria-label="Presentation mode"
                    className={`w-9 h-9 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer ${styles.button}`}
                  >
                    <Maximize2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {status === 'ready' && (
              <div className="px-3 sm:px-5 pb-2.5 pt-1 flex items-center justify-between gap-2">
                <div className="shrink-0">
                  {content && (
                    <button
                      type="button"
                      onClick={() => {
                        if (viewMode === 'pages' && content.hasReadableText) {
                          setViewMode('text');
                        } else {
                          setViewMode('pages');
                        }
                      }}
                      className={`h-9 px-2.5 rounded-lg border text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                        viewMode === 'pages' ? styles.buttonActive : styles.button
                      }`}
                    >
                      {viewMode === 'pages' && content.hasReadableText ? (
                        <>
                          <FileText className="w-3.5 h-3.5" />
                          <span>Reader</span>
                        </>
                      ) : (
                        <>
                          <Layers className="w-3.5 h-3.5" />
                          <span>Pages</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                <div className="min-w-0 flex-1 flex justify-center">
                  <button
                    type="button"
                    onClick={() => {
                      setTocOpen((prev) => !prev);
                      setSettingsOpen(false);
                      setInfoOpen(false);
                      setInBookSearchOpen(false);
                    }}
                    className={`h-9 px-3 max-w-full rounded-lg border text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      tocOpen ? styles.buttonActive : styles.button
                    }`}
                  >
                    <span className="truncate">{activeDropdownLabel}</span>
                    <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-70" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {viewMode === 'text' && content?.hasReadableText && (
                    <button
                      type="button"
                      onClick={() => {
                        setInBookSearchOpen((prev) => !prev);
                        setSettingsOpen(false);
                        setTocOpen(false);
                        setInfoOpen(false);
                        window.setTimeout(() => inBookSearchInputRef.current?.focus(), 60);
                      }}
                      aria-label="Search inside book"
                      className={`w-9 h-9 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer ${
                        inBookSearchOpen ? styles.buttonActive : styles.button
                      }`}
                    >
                      <Search className="w-4 h-4" />
                    </button>
                  )}
                  {(viewMode === 'text' || viewMode === 'epub') && (
                    <>
                      <button
                        type="button"
                        onClick={handleZoomOut}
                        disabled={fontSize === FONT_SIZE_ORDER[0]}
                        aria-label="Decrease font size"
                        className={`w-9 h-9 rounded-lg border inline-flex items-center justify-center disabled:opacity-40 disabled:cursor-default transition-colors cursor-pointer ${styles.button}`}
                      >
                        <ZoomOut className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={handleZoomIn}
                        disabled={fontSize === FONT_SIZE_ORDER[FONT_SIZE_ORDER.length - 1]}
                        aria-label="Increase font size"
                        className={`w-9 h-9 rounded-lg border inline-flex items-center justify-center disabled:opacity-40 disabled:cursor-default transition-colors cursor-pointer ${styles.button}`}
                      >
                        <ZoomIn className="w-4 h-4" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={
                      viewMode === 'text' && content?.hasReadableText
                        ? handleToggleCurrentPageBookmark
                        : () => onToggleSave(book.id)
                    }
                    aria-label="Bookmark"
                    className={`w-9 h-9 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer ${
                      (viewMode === 'text' ? isCurrentPageBookmarked : isSaved)
                        ? styles.buttonActive
                        : styles.button
                    }`}
                  >
                    <Bookmark
                      className={`w-4 h-4 ${
                        (viewMode === 'text' ? isCurrentPageBookmarked : isSaved)
                          ? 'fill-current'
                          : ''
                      }`}
                    />
                  </button>
                </div>
              </div>
            )}
          </div>
        </header>
      )}

      {/* Floating Presentation Mode Exit & Mobile Bar */}
      <AnimatePresence>
        {focusMode && (
          <>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.2, ease: GPU_EASE }}
              className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40"
            >
              <div
                className={`h-10 px-2.5 rounded-full border flex items-center gap-2 text-[12px] font-medium tabular-nums shadow-lg backdrop-blur-md ${styles.panel}`}
              >
                {viewMode !== 'pages' && (
                  <button
                    type="button"
                    disabled={viewMode === 'epub' ? !epubNavControls.canPrev : !canGoPrev}
                    onClick={viewMode === 'epub' ? epubNavControls.prev : handlePrevPage}
                    aria-label="Previous page"
                    className={`w-7 h-7 rounded-full border inline-flex items-center justify-center disabled:opacity-30 disabled:cursor-default cursor-pointer ${styles.button}`}
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                )}

                <span className="px-2 whitespace-nowrap">
                  {viewMode === 'epub'
                    ? epubProgress.compactLabel
                    : viewMode === 'pages'
                    ? book.title
                    : rightPageIdx !== null
                    ? `Pages ${leftPageIdx + 1}–${rightPageIdx + 1} of ${totalPages}`
                    : `Page ${leftPageIdx + 1} of ${totalPages}`}
                </span>

                {viewMode !== 'pages' && (
                  <button
                    type="button"
                    disabled={viewMode === 'epub' ? !epubNavControls.canNext : !canGoNext}
                    onClick={viewMode === 'epub' ? epubNavControls.next : handleNextPage}
                    aria-label="Next page"
                    className={`w-7 h-7 rounded-full border inline-flex items-center justify-center disabled:opacity-30 disabled:cursor-default cursor-pointer ${styles.button}`}
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={exitPresentationMode}
                  className={`h-7 px-3 ml-1 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${styles.buttonActive}`}
                >
                  <Minimize2 className="w-3 h-3" />
                  <span>Exit</span>
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Book Info & Reading Stats Popover (Triggered by `(i)` icon next to title) */}
      <AnimatePresence>
        {infoOpen && (
          <>
            <div
              onClick={() => setInfoOpen(false)}
              className="fixed inset-0 z-30"
              aria-hidden="true"
            />
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: GPU_EASE }}
              className={`fixed left-3 right-3 sm:left-16 sm:right-auto top-[68px] z-40 sm:w-[340px] rounded-xl border p-4 shadow-xl space-y-3 transform-gpu ${styles.panel}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-[14px] leading-snug">
                    {book.title}
                  </div>
                  <div className={`text-[12px] ${styles.muted}`}>{book.author}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setInfoOpen(false)}
                  aria-label="Close info"
                  className="p-1 cursor-pointer opacity-70 hover:opacity-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {book.synopsis && (
                <p className={`text-[12.5px] leading-relaxed line-clamp-3 ${styles.muted}`}>
                  {book.synopsis}
                </p>
              )}

              <div
                className={`pt-2.5 border-t flex flex-wrap items-center justify-between gap-2 text-[12px] tabular-nums ${styles.border} ${styles.muted}`}
              >
                <span>
                  {progressPercent}% read
                  {estimatedMinutesLeft !== null && estimatedMinutesLeft > 0
                    ? ` · ~${estimatedMinutesLeft}m left`
                    : ''}
                </span>
                <button
                  type="button"
                  onClick={() => onToggleSave(book.id)}
                  className={`h-7 px-2.5 rounded-md border text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer ${
                    isSaved ? styles.buttonActive : styles.button
                  }`}
                >
                  <Bookmark className={`w-3 h-3 ${isSaved ? 'fill-current' : ''}`} />
                  <span>{isSaved ? 'Saved in Shelf' : 'Save Book'}</span>
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* In-Book Full-Text Search Popover */}
      <AnimatePresence>
        {inBookSearchOpen && viewMode === 'text' && status === 'ready' && (
          <>
            <div
              onClick={() => setInBookSearchOpen(false)}
              className="fixed inset-0 z-30"
              aria-hidden="true"
            />
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: GPU_EASE }}
              className={`fixed left-3 right-3 sm:left-auto sm:right-8 top-[64px] z-40 sm:w-[390px] rounded-xl border p-4 shadow-xl space-y-3 transform-gpu ${styles.panel}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold tracking-[0.02em]">
                  Search Inside Book
                </span>
                <button
                  type="button"
                  onClick={() => setInBookSearchOpen(false)}
                  aria-label="Close book search"
                  className="p-1 cursor-pointer opacity-70 hover:opacity-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center bg-[#F9FAFB] text-[#111827] border border-[#E5E7EB] focus-within:border-[#111827] rounded-lg h-10 px-3">
                <Search className="w-3.5 h-3.5 mr-2 shrink-0 text-[#6B7280]" />
                <input
                  ref={inBookSearchInputRef}
                  type="text"
                  value={bookSearchQuery}
                  onChange={(e) => setBookSearchQuery(e.target.value)}
                  placeholder="Find phrase, character, or term..."
                  className="w-full min-w-0 bg-transparent text-[13.5px] focus:outline-none"
                />
                {bookSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setBookSearchQuery('')}
                    aria-label="Clear search"
                    className="p-1 text-[#6B7280] hover:text-[#111827] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {bookSearchQuery.trim().length >= 2 && (
                <div className="max-h-[280px] overflow-y-auto space-y-1.5 pr-0.5">
                  {inBookSearchHits.length === 0 ? (
                    <p className={`text-[12.5px] py-4 text-center ${styles.muted}`}>
                      No matches found for &ldquo;{bookSearchQuery.trim()}&rdquo;.
                    </p>
                  ) : (
                    inBookSearchHits.map((hit, idx) => (
                      <button
                        key={`hit-${hit.pageIndex}-${idx}`}
                        type="button"
                        onClick={() => {
                          goToPage(hit.pageIndex);
                          setInBookSearchOpen(false);
                        }}
                        className={`w-full p-2.5 rounded-lg border text-left space-y-1 transition-colors cursor-pointer ${styles.button}`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                          <span className="truncate opacity-80">
                            {hit.chapterTitle || 'Body Text'}
                          </span>
                          <span className="tabular-nums shrink-0">
                            p. {hit.pageIndex + 1}
                          </span>
                        </div>
                        <p className="text-[12px] leading-snug opacity-85 line-clamp-2">
                          {hit.snippet}
                        </p>
                      </button>
                    ))
                  )}
                </div>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Display Studio Popover */}
      <AnimatePresence>
        {settingsOpen && (
          <>
            <div
              onClick={() => setSettingsOpen(false)}
              className="fixed inset-0 z-30"
              aria-hidden="true"
            />
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: GPU_EASE }}
              className={`fixed left-3 right-3 sm:left-auto sm:right-8 top-[64px] z-40 sm:w-[320px] rounded-xl border p-4 shadow-xl space-y-4 transform-gpu ${styles.panel}`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold">Reading Display</span>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="p-1 cursor-pointer opacity-70 hover:opacity-100"
                  aria-label="Close display settings"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                <div className={`text-[11px] font-medium ${styles.muted}`}>
                  Paper Theme
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {(['paper', 'cream', 'sage', 'night'] as const).map((id) => {
                    const item = THEME_STYLES[id];
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setTheme(id)}
                        className={`py-2 px-1 rounded-lg border flex flex-col items-center gap-1.5 text-[11px] font-medium cursor-pointer ${
                          theme === id ? styles.buttonActive : styles.button
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded-full border border-black/20"
                          style={{ backgroundColor: item.swatch }}
                        />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="reader-font-select"
                  className={`block text-[11px] font-medium ${styles.muted}`}
                >
                  Reading Font
                </label>
                <select
                  id="reader-font-select"
                  value={fontFamily}
                  onChange={(e) => setFontFamily(e.target.value as ReaderFont)}
                  className={`w-full h-9 px-3 rounded-lg border text-[13px] font-medium cursor-pointer focus:outline-none ${styles.button}`}
                >
                  {READER_FONT_OPTIONS.map((opt) => (
                    <option
                      key={opt.id}
                      value={opt.id}
                      className={
                        theme === 'night'
                          ? 'bg-[#1C1B19] text-[#EDE8E1]'
                          : 'bg-white text-[#111827]'
                      }
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <div className={`text-[11px] font-medium ${styles.muted}`}>
                  Line Spacing
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['compact', 'balanced', 'airy'] as const).map((lh) => (
                    <button
                      key={lh}
                      type="button"
                      onClick={() => setLineHeight(lh)}
                      className={`h-8 rounded-lg border text-[11.5px] font-medium capitalize cursor-pointer ${
                        lineHeight === lh ? styles.buttonActive : styles.button
                      }`}
                    >
                      {lh}
                    </button>
                  ))}
                </div>
              </div>

              <div
                className={`pt-2.5 border-t text-[11px] flex flex-wrap gap-x-3 gap-y-1 ${styles.border} ${styles.muted}`}
              >
                <span>← → Turn</span>
                <span>F Focus</span>
                <span>/ Find</span>
                <span>B Bookmark</span>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Chapters, Bookmarks & Editions Slide-Over Drawer (Triggered by `Chapter X ⌄` dropdown) */}
      <AnimatePresence>
        {tocOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setTocOpen(false)}
              className="fixed inset-0 z-40 bg-black/35 md:bg-black/25 md:backdrop-blur-[1px]"
            />
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.2, ease: GPU_EASE }}
              className={`fixed top-0 right-0 bottom-0 z-50 w-full max-w-[380px] border-l flex flex-col shadow-2xl transform-gpu will-change-transform ${styles.panel}`}
            >
              <div
                className={`px-4 h-[60px] border-b flex items-center justify-between gap-2 ${styles.border}`}
              >
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  <button
                    type="button"
                    onClick={() => setTocTab('chapters')}
                    className={`h-8 px-3 rounded-lg border text-[12px] font-medium cursor-pointer whitespace-nowrap ${
                      tocTab === 'chapters' ? styles.buttonActive : styles.button
                    }`}
                  >
                    Chapters (
                    {viewMode === 'epub'
                      ? epubToc.length
                      : content?.chapters.length ?? 0}
                    )
                  </button>
                  {viewMode !== 'epub' && (
                    <button
                      type="button"
                      onClick={() => setTocTab('bookmarks')}
                      className={`h-8 px-3 rounded-lg border text-[12px] font-medium cursor-pointer whitespace-nowrap ${
                        tocTab === 'bookmarks' ? styles.buttonActive : styles.button
                      }`}
                    >
                      Bookmarks ({pageBookmarks.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setTocTab('editions')}
                    className={`h-8 px-3 rounded-lg border text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                      tocTab === 'editions' ? styles.buttonActive : styles.button
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>
                      {viewMode === 'epub'
                        ? `EPUBs (${epubCandidates.length})`
                        : `Editions (${editions.length})`}
                    </span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setTocOpen(false)}
                  aria-label="Close contents"
                  className="p-1.5 cursor-pointer shrink-0 opacity-70 hover:opacity-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {tocTab === 'chapters' &&
                ((viewMode === 'epub' && epubToc.length > 6) ||
                  (viewMode !== 'epub' && (content?.chapters.length ?? 0) > 6)) && (
                  <div className={`px-4 py-2.5 border-b ${styles.border}`}>
                    <div className="flex items-center bg-[#F9FAFB] text-[#111827] border border-[#E5E7EB] rounded-lg h-9 px-2.5">
                      <Search className="w-3.5 h-3.5 mr-2 text-[#6B7280] shrink-0" />
                      <input
                        type="text"
                        value={chapterFilter}
                        onChange={(e) => setChapterFilter(e.target.value)}
                        placeholder="Filter chapters..."
                        className="w-full min-w-0 bg-transparent text-[13px] focus:outline-none"
                      />
                    </div>
                  </div>
                )}

              <div className="flex-1 overflow-y-auto p-4 space-y-2">
                {viewMode === 'epub' ? (
                  tocTab === 'chapters' ? (
                    filteredEpubToc.length > 0 ? (
                      filteredEpubToc.map((item, idx) => (
                        <button
                          key={`${item.id}-${idx}`}
                          type="button"
                          onClick={() => {
                            epubJumpRef.current(item.href);
                            setTocOpen(false);
                          }}
                          style={{
                            paddingLeft: `${14 + Math.min(item.depth, 3) * 14}px`,
                          }}
                          className={`w-full pr-3.5 py-2.5 rounded-lg border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                            epubProgress.chapterLabel &&
                            epubProgress.chapterLabel === item.label
                              ? styles.buttonActive
                              : styles.button
                          }`}
                        >
                          <span className="text-[13px] font-medium truncate">
                            {item.label}
                          </span>
                        </button>
                      ))
                    ) : (
                      <p className={`text-[13px] py-6 ${styles.muted}`}>
                        No chapters matched. Use the pagination controls to navigate.
                      </p>
                    )
                  ) : (
                    <div className="space-y-2">
                      {epubCandidates.map((cand) => {
                        const active = activeEpubId === cand.identifier;
                        const sizeLabel = formatEpubSize(cand.fileSize);
                        return (
                          <button
                            key={`${cand.identifier}-${cand.fileName}`}
                            type="button"
                            onClick={() => {
                              setTocOpen(false);
                              epubSelectRef.current(cand);
                            }}
                            className={`w-full p-3.5 rounded-lg border text-left space-y-1 transition-colors cursor-pointer ${
                              active ? styles.buttonActive : styles.button
                            }`}
                          >
                            <div className="text-[13.5px] font-semibold leading-snug line-clamp-2">
                              {cand.title}
                            </div>
                            <div className="text-[11.5px] opacity-75 truncate">
                              {cand.creator}
                              {cand.year ? ` · ${cand.year}` : ''}
                              {sizeLabel ? ` · ${sizeLabel}` : ''}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )
                ) : tocTab === 'chapters' ? (
                  filteredChapters.length > 0 ? (
                    filteredChapters.map((chapter, idx) => {
                      const nextChapter = content?.chapters.find(
                        (c) => c.pageIndex > chapter.pageIndex
                      );
                      const isActive =
                        chapter.pageIndex <= pageIndex &&
                        (nextChapter?.pageIndex ?? Infinity) > pageIndex;
                      return (
                        <button
                          key={`${chapter.title}-${idx}`}
                          type="button"
                          onClick={() => {
                            setViewMode('text');
                            goToPage(chapter.pageIndex);
                            setTocOpen(false);
                          }}
                          className={`w-full px-3.5 py-2.5 rounded-lg border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                            isActive ? styles.buttonActive : styles.button
                          }`}
                        >
                          <span
                            className={`text-[13px] truncate ${
                              chapter.level === 'part' ? 'font-bold' : 'font-medium'
                            }`}
                          >
                            {chapter.title}
                          </span>
                          <span className="text-[11.5px] tabular-nums opacity-70 shrink-0">
                            p. {chapter.pageIndex + 1}
                          </span>
                        </button>
                      );
                    })
                  ) : (
                    <p className={`text-[13px] py-6 ${styles.muted}`}>
                      No chapters detected for this edition. Use the page input below to jump anywhere.
                    </p>
                  )
                ) : tocTab === 'bookmarks' ? (
                  pageBookmarks.length > 0 ? (
                    <div className="space-y-2">
                      {pageBookmarks.map((bm) => (
                        <div
                          key={`bm-${bm.pageIndex}`}
                          className={`rounded-lg border p-3 flex items-start justify-between gap-2.5 ${styles.button}`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setViewMode('text');
                              goToPage(bm.pageIndex);
                              setTocOpen(false);
                            }}
                            className="min-w-0 flex-1 text-left space-y-1 cursor-pointer"
                          >
                            <div className="flex items-center gap-2 text-[11.5px] font-semibold">
                              <span className="tabular-nums">Page {bm.pageIndex + 1}</span>
                              {bm.chapterTitle && (
                                <>
                                  <span>·</span>
                                  <span className="truncate opacity-75">
                                    {bm.chapterTitle}
                                  </span>
                                </>
                              )}
                            </div>
                            <p className="text-[12px] leading-snug opacity-80 line-clamp-2">
                              {bm.snippet}
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveBookmark(bm.pageIndex)}
                            aria-label={`Delete bookmark at page ${bm.pageIndex + 1}`}
                            className="p-1.5 opacity-60 hover:opacity-100 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="py-10 text-center space-y-2">
                      <p className={`text-[13px] leading-relaxed ${styles.muted}`}>
                        No page bookmarks saved yet. Tap the bookmark icon in the toolbar (or press B) to mark any page.
                      </p>
                    </div>
                  )
                ) : (
                  <div className="space-y-2">
                    {editions.map((ed) => {
                      const active = selectedEdition?.identifier === ed.identifier;
                      return (
                        <button
                          key={ed.identifier}
                          type="button"
                          onClick={() => {
                            setTocOpen(false);
                            void loadEdition(ed, editions);
                          }}
                          className={`w-full p-3.5 rounded-lg border text-left space-y-1 transition-colors cursor-pointer ${
                            active ? styles.buttonActive : styles.button
                          }`}
                        >
                          <div className="text-[13.5px] font-semibold leading-snug line-clamp-2">
                            {ed.title}
                          </div>
                          <div className="text-[11.5px] opacity-75 truncate">
                            {ed.creator}
                            {ed.year ? ` · ${ed.year}` : ''}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Main Centered Reading Viewport */}
      <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {viewMode === 'epub' ? (
          <EpubReaderView
            bookId={book.id}
            bookTitle={book.title}
            bookAuthor={book.author}
            preferredEditions={editions}
            theme={theme}
            fontFamily={fontFamily}
            fontSize={fontSize}
            lineHeight={lineHeight}
            layoutMode={layoutMode}
            isWideViewport={isWideViewport}
            focusMode={focusMode}
            styles={styles}
            onTocReady={handleEpubTocReady}
            onCandidatesReady={handleEpubCandidatesReady}
            onProgressChange={handleEpubProgressChange}
            onControlsReady={setEpubNavControls}
            onToggleFocusMode={togglePresentationMode}
            onSwitchToTextMode={() =>
              setViewMode(content?.hasReadableText ? 'text' : content ? 'pages' : 'text')
            }
          />
        ) : status === 'searching' || status === 'loading' ? (
          <div className="flex-1 min-h-0 flex flex-col items-center justify-center px-4 sm:px-6 py-6">
            <div
              className={`w-full ${
                isWideViewport && layoutMode === 'landscape'
                  ? 'max-w-[1040px]'
                  : 'max-w-[660px]'
              } rounded-xl border p-8 sm:p-12 space-y-6 ${styles.sheet}`}
            >
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-current/10">
                <div className="space-y-1 min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.12em] opacity-60">
                    {status === 'searching'
                      ? 'Finding Readable Edition'
                      : 'Preparing Book Pages'}
                  </div>
                  <h2 className="font-semibold text-[18px] sm:text-[21px] truncate">
                    {book.title}
                  </h2>
                  <p className={`text-[13px] ${styles.muted}`}>{book.author}</p>
                </div>
                <div className="w-6 h-6 border-2 border-current border-t-transparent rounded-full animate-spin shrink-0" />
              </div>

              <div className="space-y-3 animate-pulse">
                <div className="h-3 w-1/4 bg-current/15 rounded" />
                <div className="h-3 w-full bg-current/10 rounded" />
                <div className="h-3 w-11/12 bg-current/10 rounded" />
                <div className="h-3 w-full bg-current/10 rounded" />
                <div className="h-3 w-4/5 bg-current/10 rounded" />
                <div className="h-3 w-9/12 bg-current/10 rounded" />
              </div>
            </div>
          </div>
        ) : status === 'empty' ? (
          <div className="flex-1 overflow-y-auto flex flex-col items-center justify-center px-6 py-20 text-center">
            <div
              className={`max-w-[500px] w-full rounded-xl border p-7 space-y-5 ${styles.panel}`}
            >
              <div className="space-y-2">
                <h2 className="font-semibold text-[20px]">
                  No Readable Edition Matched Automatically
                </h2>
                <p className={`text-[13.5px] leading-[1.6] ${styles.muted}`}>
                  Try refining the title or author below to locate an available digital edition of this book.
                </p>
              </div>

              <form onSubmit={handleManualLookup} className="flex gap-2">
                <div className="flex-1 flex items-center bg-[#F9FAFB] border border-[#E5E7EB] rounded-lg px-3 h-10 text-[#111827]">
                  <Search className="w-4 h-4 mr-2 shrink-0 text-[#6B7280]" />
                  <input
                    type="text"
                    value={customSearch}
                    onChange={(e) => setCustomSearch(e.target.value)}
                    placeholder="Enter book title or author..."
                    className="w-full bg-transparent text-[13.5px] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="h-10 px-5 rounded-lg bg-[#111827] text-white text-[13px] font-medium cursor-pointer"
                >
                  Find
                </button>
              </form>

              <button
                type="button"
                onClick={onBack}
                className={`h-9 px-4 rounded-lg border text-[13px] font-medium cursor-pointer ${styles.button}`}
              >
                Return to Book Details
              </button>
            </div>
          </div>
        ) : status === 'ready' && content ? (
          <>
            {viewMode === 'pages' ? (
              <div className="flex-1 min-h-0 flex flex-col bg-[#141414]">
                <iframe
                  src={content.embedUrl}
                  title={`Reading ${book.title}`}
                  className="w-full flex-1 border-0"
                  allowFullScreen
                />
              </div>
            ) : (
              /* Clean Full-Width Landscape / Tablet Book Reading UI with Hover Side Arrows */
              <div className="group/reader relative flex-1 min-h-0 flex flex-col overflow-hidden">
                {/* Left Side Hover Page-Turn Arrow */}
                <button
                  type="button"
                  disabled={!canGoPrev}
                  onClick={handlePrevPage}
                  aria-label="Previous page"
                  className={`hidden md:flex absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 z-30 w-11 h-11 rounded-full border items-center justify-center shadow-lg backdrop-blur-md opacity-0 group-hover/reader:opacity-95 focus-visible:opacity-100 hover:scale-105 disabled:opacity-0 disabled:pointer-events-none transition-all duration-200 cursor-pointer ${styles.panel}`}
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>

                {/* Right Side Hover Page-Turn Arrow */}
                <button
                  type="button"
                  disabled={!canGoNext}
                  onClick={handleNextPage}
                  aria-label="Next page"
                  className={`hidden md:flex absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 z-30 w-11 h-11 rounded-full border items-center justify-center shadow-lg backdrop-blur-md opacity-0 group-hover/reader:opacity-95 focus-visible:opacity-100 hover:scale-105 disabled:opacity-0 disabled:pointer-events-none transition-all duration-200 cursor-pointer ${styles.panel}`}
                >
                  <ChevronRight className="w-5 h-5" />
                </button>

                <div
                  ref={scrollContainerRef}
                  className="flex-1 min-h-0 overflow-y-auto overscroll-contain"
                >
                  <div
                    className={`w-full min-h-full flex flex-col items-center justify-center ${
                      focusMode
                        ? 'px-2 sm:px-6 pt-3 pb-16 sm:pt-5 sm:pb-20'
                        : layoutMode === 'landscape'
                        ? 'px-2 sm:px-5 py-2 sm:py-3'
                        : 'px-3 sm:px-6 py-2 sm:py-3'
                    }`}
                  >
                    <div className="w-full flex flex-col flex-1 max-w-none">
                      {(() => {
                        const renderBlock = (block: ReaderPageBlock, idx: number) => {
                          switch (block.type) {
                            case 'title-page':
                              return (
                                <div
                                  key={`title-${idx}`}
                                  className="flex-1 flex flex-col md:flex-row items-center justify-center gap-7 md:gap-12 lg:gap-16 text-center md:text-left py-4 sm:py-8 px-2 sm:px-6"
                                >
                                  <TitlePageCoverArt
                                    bookId={book.id}
                                    title={block.title}
                                    author={block.author}
                                    accentHex={book.accentHex}
                                    coverUrl={block.coverUrl || book.coverUrl}
                                    fallbackCoverUrl={
                                      block.fallbackCoverUrl ||
                                      (selectedEdition
                                        ? `https://archive.org/services/img/${encodeURIComponent(
                                            selectedEdition.identifier
                                          )}`
                                        : undefined)
                                    }
                                    borderClass={styles.border}
                                  />
                                  <div className="max-w-[600px] flex flex-col items-center md:items-start">
                                    <h2
                                      className={`font-serif font-bold tracking-[-0.015em] text-[26px] sm:text-[36px] lg:text-[42px] leading-[1.12] [text-wrap:balance] ${styles.heading}`}
                                    >
                                      {block.title}
                                    </h2>
                                    {block.subtitle && (
                                      <p
                                        className={`font-serif italic text-[16px] sm:text-[19px] leading-[1.45] mt-3 ${styles.muted}`}
                                      >
                                        {block.subtitle}
                                      </p>
                                    )}
                                    <div className={`w-16 h-[1.5px] my-6 ${styles.rule}`} />
                                    <div
                                      className={`font-sans font-semibold uppercase tracking-[0.16em] text-[13px] ${styles.heading}`}
                                    >
                                      {block.author}
                                    </div>
                                    {block.year && (
                                      <div
                                        className={`mt-2.5 text-[12px] tracking-[0.18em] uppercase tabular-nums ${styles.muted}`}
                                      >
                                        {block.year}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              );

                            case 'toc-page': {
                              const hasNumberColumn = block.entries.some(
                                (e) => !e.isSection && Boolean(e.number)
                              );
                              return (
                                <div
                                  key={`toc-${idx}`}
                                  className="w-full py-1 sm:py-3"
                                >
                                  <div className="pb-4 mb-5 border-b border-current/12 flex items-baseline justify-between gap-4">
                                    <h2
                                      className={`font-sans font-bold text-[20px] sm:text-[24px] tracking-[-0.015em] ${styles.heading}`}
                                    >
                                      {block.heading}
                                    </h2>
                                    {block.continued && (
                                      <span className={`text-[12px] italic ${styles.muted}`}>
                                        (continued)
                                      </span>
                                    )}
                                  </div>

                                  <nav
                                    aria-label="Table of contents"
                                    className="grid grid-cols-1 md:grid-cols-2 gap-x-10 lg:gap-x-14 gap-y-1"
                                  >
                                    {block.entries.map((entry, eIdx) => {
                                      const clickable =
                                        typeof entry.targetPageIndex === 'number';
                                      if (entry.isSection) {
                                        return (
                                          <div
                                            key={`toc-sec-${eIdx}`}
                                            className={`md:col-span-2 pb-1 pt-3 font-sans font-semibold uppercase tracking-[0.08em] text-[11px] text-left ${styles.heading}`}
                                          >
                                            {clickable ? (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  goToPage(entry.targetPageIndex!)
                                                }
                                                className="hover:underline underline-offset-4 text-left cursor-pointer"
                                              >
                                                {entry.label}
                                              </button>
                                            ) : (
                                              <span>{entry.label}</span>
                                            )}
                                          </div>
                                        );
                                      }

                                      const rowInner = (
                                        <span className="w-full flex items-baseline gap-2.5 py-1.5 text-[14.5px] leading-[1.45]">
                                          {hasNumberColumn && (
                                            <span
                                              className={`font-semibold tabular-nums shrink-0 min-w-[2.2rem] text-left ${styles.heading}`}
                                            >
                                              {entry.number ?? ''}
                                            </span>
                                          )}
                                          <span className="font-medium text-left">
                                            {entry.label}
                                          </span>
                                          <span
                                            aria-hidden="true"
                                            className="flex-1 min-w-[14px] border-b border-dotted border-current opacity-25 mx-1 -translate-y-[3px]"
                                          />
                                          <span
                                            className={`tabular-nums text-[12.5px] font-semibold shrink-0 text-right min-w-[2rem] ${styles.muted}`}
                                          >
                                            {entry.pageRef ?? '—'}
                                          </span>
                                        </span>
                                      );

                                      return clickable ? (
                                        <button
                                          key={`toc-row-${eIdx}`}
                                          type="button"
                                          onClick={() => goToPage(entry.targetPageIndex!)}
                                          className="w-full block text-left hover:opacity-70 transition-opacity cursor-pointer"
                                        >
                                          {rowInner}
                                        </button>
                                      ) : (
                                        <div
                                          key={`toc-row-${eIdx}`}
                                          className="w-full opacity-75"
                                        >
                                          {rowInner}
                                        </div>
                                      );
                                    })}
                                  </nav>
                                </div>
                              );
                            }

                            case 'part-heading':
                              return (
                                <div
                                  key={`part-${idx}`}
                                  className="text-left pb-4 mb-5 border-b border-current/12 space-y-1.5"
                                >
                                  {block.eyebrow && (
                                    <div
                                      className={`font-sans font-semibold uppercase tracking-[0.12em] text-[12px] ${styles.muted}`}
                                    >
                                      {block.eyebrow}
                                    </div>
                                  )}
                                  <h2
                                    className={`font-sans font-bold text-[22px] sm:text-[28px] leading-[1.18] tracking-[-0.015em] ${styles.heading}`}
                                  >
                                    {block.text}
                                  </h2>
                                  {block.subtitle && (
                                    <p className={`font-serif italic text-[15px] ${styles.muted}`}>
                                      {block.subtitle}
                                    </p>
                                  )}
                                </div>
                              );

                            case 'chapter-heading':
                              return (
                                <header
                                  key={`ch-${idx}`}
                                  className="text-left pt-2 pb-4 mb-4 border-b border-current/12 space-y-1"
                                >
                                  {block.eyebrow && (
                                    <div
                                      className={`font-sans font-semibold uppercase tracking-[0.12em] text-[12px] ${styles.muted}`}
                                    >
                                      {block.eyebrow}
                                    </div>
                                  )}
                                  <h2
                                    className={`font-sans font-bold text-[21px] sm:text-[26px] leading-[1.2] tracking-[-0.015em] ${styles.heading}`}
                                  >
                                    {block.text}
                                  </h2>
                                </header>
                              );

                            case 'subheading':
                              return (
                                <h3
                                  key={`sub-${idx}`}
                                  className={`font-sans font-bold text-[1.08em] leading-[1.35] pt-4 pb-1.5 text-left ${styles.heading}`}
                                >
                                  {block.text}
                                </h3>
                              );

                            case 'quote':
                              return (
                                <blockquote
                                  key={`q-${idx}`}
                                  className={`my-4 px-5 py-3.5 rounded-lg border italic text-[0.95em] leading-[1.7] text-left ${styles.quoteBg}`}
                                >
                                  <p>{block.text}</p>
                                  {block.attribution && (
                                    <footer
                                      className={`mt-2 not-italic font-medium text-[0.85em] text-right ${styles.muted}`}
                                    >
                                      — {block.attribution}
                                    </footer>
                                  )}
                                </blockquote>
                              );

                            case 'list-item':
                              return (
                                <div
                                  key={`li-${idx}`}
                                  className="grid grid-cols-[2em_1fr] gap-1 my-2 text-left"
                                >
                                  <span
                                    className={`font-bold select-none ${styles.heading}`}
                                  >
                                    {block.marker}
                                  </span>
                                  <span>{block.text}</span>
                                </div>
                              );

                            case 'divider':
                              return (
                                <div
                                  key={`div-${idx}`}
                                  aria-hidden="true"
                                  className={`py-4 text-center tracking-[0.65em] text-[13px] select-none ${styles.muted}`}
                                >
                                  * * *
                                </div>
                              );

                            case 'dialogue':
                              return (
                                <p
                                  key={`dlg-${idx}`}
                                  className="mb-[0.65em] text-left"
                                >
                                  {block.text}
                                </p>
                              );

                            case 'paragraph': {
                              const showDropCap =
                                block.isChapterOpener &&
                                block.text.length >= 110 &&
                                /^[A-Z]/.test(block.text);

                              if (showDropCap) {
                                const firstLetter = block.text.charAt(0);
                                const restOfText = block.text.slice(1);
                                return (
                                  <p
                                    key={`p-${idx}`}
                                    className="indent-0 mb-[0.7em] text-left"
                                  >
                                    <span
                                      className={`float-left font-sans font-extrabold text-[2.9em] leading-[0.82] pr-2.5 pt-1 select-none ${styles.heading}`}
                                    >
                                      {firstLetter}
                                    </span>
                                    {restOfText}
                                  </p>
                                );
                              }

                              return (
                                <p
                                  key={`p-${idx}`}
                                  className="indent-0 mb-[0.68em] text-left"
                                >
                                  {block.text}
                                </p>
                              );
                            }
                          }
                        };

                        const renderBookLeaf = (
                          blocks: ReaderPageBlock[],
                          leafPageIdx: number
                        ) => {
                          const isLeafBookmarked = pageBookmarks.some(
                            (bm) => bm.pageIndex === leafPageIdx
                          );

                          return (
                            <div className="relative flex-1 flex flex-col justify-between px-6 py-6 sm:px-12 sm:py-8 lg:px-16 lg:py-9">
                              {isLeafBookmarked && (
                                <span
                                  aria-label="Bookmarked page"
                                  className={`absolute top-0 right-6 w-3 h-6 ${
                                    theme === 'night' ? 'bg-[#F7E300]' : 'bg-[#111827]'
                                  }`}
                                  style={{
                                    clipPath:
                                      'polygon(0 0, 100% 0, 100% 100%, 50% 72%, 0 100%)',
                                  }}
                                />
                              )}

                              <article
                                lang="en"
                                className={`flex-1 flex flex-col w-full max-w-none ${bodyFontClass} ${FONT_SIZE_BASE[fontSize]} ${
                                  LINE_HEIGHT_CLASS[lineHeight]
                                } ${styles.text}`}
                              >
                                {blocks.map((block, idx) => renderBlock(block, idx))}
                              </article>
                            </div>
                          );
                        };

                        return (
                          <div
                            onTouchStart={handleBookTouchStart}
                            onTouchEnd={handleBookTouchEnd}
                            className="flex-1 flex flex-col"
                          >
                            <motion.div
                              key={`slide-${selectedEdition?.identifier}-${leftPageIdx}-${isShowingTwoPageSpread ? '2p' : '1p'}`}
                              initial={{
                                opacity: 0,
                                x: pageDirection * 32,
                              }}
                              animate={{
                                opacity: 1,
                                x: 0,
                              }}
                              transition={{ duration: 0.24, ease: GPU_EASE }}
                              className={`relative flex-1 flex flex-col rounded-2xl border transition-colors duration-200 will-change-[transform,opacity] ${styles.sheet}`}
                            >
                              {renderBookLeaf(leftBlocks, leftPageIdx)}
                            </motion.div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                </div>

                {/* Centered Minimal Bottom Pagination Bar matching `<  Page [ 1 ] of 320  >` */}
                {!focusMode && (
                  <footer
                    className={`shrink-0 z-20 pb-[env(safe-area-inset-bottom)] transition-colors ${styles.bar}`}
                  >
                    <div className="w-full max-w-[680px] mx-auto px-4 h-[60px] flex items-center justify-between gap-4">
                      <button
                        type="button"
                        disabled={!canGoPrev}
                        onClick={handlePrevPage}
                        aria-label="Previous page"
                        className={`w-9 h-9 rounded-full border inline-flex items-center justify-center disabled:opacity-35 disabled:cursor-default transition-colors cursor-pointer shrink-0 ${styles.button}`}
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>

                      <form
                        onSubmit={handlePageInputSubmit}
                        className={`flex items-center gap-2 text-[13px] font-medium tabular-nums ${styles.muted}`}
                      >
                        <span>Page</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={pageInputText}
                          onChange={(e) =>
                            setPageInputText(e.target.value.replace(/[^0-9]/g, ''))
                          }
                          onBlur={() => {
                            const parsed = parseInt(pageInputText, 10);
                            if (!Number.isNaN(parsed) && totalPages > 0) {
                              goToPage(parsed - 1);
                            } else {
                              setPageInputText(String(leftPageIdx + 1));
                            }
                          }}
                          aria-label="Current page number"
                          className={`w-12 h-8 text-center rounded-lg border text-[13px] font-medium tabular-nums focus:outline-none ${styles.button}`}
                        />
                        <span>of {totalPages}</span>
                      </form>

                      <button
                        type="button"
                        disabled={!canGoNext}
                        onClick={handleNextPage}
                        aria-label="Next page"
                        className={`w-9 h-9 rounded-full border inline-flex items-center justify-center disabled:opacity-35 disabled:cursor-default transition-colors cursor-pointer shrink-0 ${styles.button}`}
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </footer>
                )}
              </div>
            )}
          </>
        ) : null}
      </main>
    </div>
  );
}
