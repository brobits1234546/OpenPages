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
  BookOpen,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  Globe,
  Info,
  Layers,
  List,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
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
  type EditionLoadProgress,
  type LoadedBookContent,
  type PageBookmarkItem,
  type ReaderPageBlock,
} from '../services/archiveReaderApi';
import {
  formatEpubSize,
  type EpubCandidate,
  type EpubTocItem,
} from '../services/epubService';
import {
  getDashboardThemeOption,
  normalizeDashboardTheme,
} from '../constants/themes';
import {
  TRANSLATION_LANGUAGES,
  getTranslationLanguageMeta,
} from '../constants/languages';
import { translateBookPageBlocks } from '../services/userApi';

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
  initialViewMode?: 'text' | 'epub';
  initialLanguage?: string;
  canTranslate?: boolean;
  onRequireProUpgrade?: () => void;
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
const FONT_SIZE_PX_LABEL: Record<ReaderSize, string> = {
  sm: '14px',
  md: '16px',
  lg: '18px',
  xl: '20px',
};

const THEME_STYLES: Record<
  ReaderTheme,
  {
    root: string;
    bar: string;
    panel: string;
    sheet: string;
    bookOuter: string;
    spineShadow: string;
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
    progressTrack: string;
    progressFill: string;
  }
> = {
  paper: {
    root: 'bg-[#DFD9D3] text-[#141414]',
    bar: 'bg-[#ECE7E2]/95 border-[#B9B2AA]',
    panel: 'bg-[#F4F0EC] border-[#141414]/18',
    sheet:
      'bg-[#FFFEFC] border-[#B9B2AA] shadow-[0_24px_54px_-24px_rgba(20,18,16,0.3)]',
    bookOuter: 'bg-[#E5DFD7] border-[#B9B2AA]',
    spineShadow:
      'bg-gradient-to-r from-black/[0.06] via-black/[0.02] to-transparent',
    border: 'border-[#B9B2AA]',
    rule: 'bg-[#141414]/20',
    text: 'text-[#24211E]',
    heading: 'text-[#141414]',
    muted: 'text-[#5C5751]',
    button:
      'border-[#141414]/18 bg-white text-[#141414] hover:bg-[#FAF7F4] hover:border-[#141414]',
    buttonActive: 'border-[#141414] bg-[#141414] text-[#F4F0EC]',
    segmentBg: 'bg-[#E2DDD6]',
    swatch: '#FFFFFF',
    label: 'Light',
    quoteBg: 'bg-[#F7F4F0] border-[#D8D1C7]',
    progressTrack: 'bg-[#D2CBC2]',
    progressFill: 'bg-[#00A9B5]',
  },
  cream: {
    root: 'bg-[#E8DFCE] text-[#1B1815]',
    bar: 'bg-[#EFE7D8]/95 border-[#CFC2AC]',
    panel: 'bg-[#F6EFE2] border-[#CFC2AC]',
    sheet:
      'bg-[#FCF7EC] border-[#CFC2AC] shadow-[0_24px_54px_-24px_rgba(33,24,14,0.22)]',
    bookOuter: 'bg-[#E3D8C3] border-[#C9B99F]',
    spineShadow:
      'bg-gradient-to-r from-[#3B2B14]/[0.08] via-[#3B2B14]/[0.02] to-transparent',
    border: 'border-[#CFC2AC]',
    rule: 'bg-[#1B1815]/20',
    text: 'text-[#262018]',
    heading: 'text-[#14100C]',
    muted: 'text-[#6A6055]',
    button:
      'border-[#CFC2AC] bg-[#FFFDF8] text-[#1B1815] hover:bg-[#F3E9D8] hover:border-[#8C7B65]',
    buttonActive: 'border-[#1B1815] bg-[#1B1815] text-[#FAF6F0]',
    segmentBg: 'bg-[#E2D6C1]',
    swatch: '#FCF7EC',
    label: 'Sepia',
    quoteBg: 'bg-[#F5EEDB] border-[#DDD2C3]',
    progressTrack: 'bg-[#D6C9B4]',
    progressFill: 'bg-[#008C96]',
  },
  sage: {
    root: 'bg-[#DCE4DC] text-[#162018]',
    bar: 'bg-[#E6EDE5]/95 border-[#BDCBBF]',
    panel: 'bg-[#EEF4ED] border-[#BDCBBF]',
    sheet:
      'bg-[#F7FAF6] border-[#BDCBBF] shadow-[0_24px_54px_-24px_rgba(22,32,24,0.18)]',
    bookOuter: 'bg-[#D4DFD4] border-[#B4C5B6]',
    spineShadow:
      'bg-gradient-to-r from-[#162018]/[0.07] via-[#162018]/[0.02] to-transparent',
    border: 'border-[#BDCBBF]',
    rule: 'bg-[#162018]/20',
    text: 'text-[#19221A]',
    heading: 'text-[#0F1710]',
    muted: 'text-[#4D5C50]',
    button:
      'border-[#BDCBBF] bg-white/95 text-[#162018] hover:bg-[#E1EAE0] hover:border-[#4D5C50]',
    buttonActive: 'border-[#162018] bg-[#162018] text-[#EEF3ED]',
    segmentBg: 'bg-[#D2DDD2]',
    swatch: '#EEF4ED',
    label: 'Sage',
    quoteBg: 'bg-[#E6EFE5] border-[#C5D1C5]',
    progressTrack: 'bg-[#C4D2C5]',
    progressFill: 'bg-[#008C96]',
  },
  night: {
    root: 'bg-[#121110] text-[#EDE8E1]',
    bar: 'bg-[#191816]/95 border-white/12',
    panel: 'bg-[#1B1A18] border-white/14',
    sheet:
      'bg-[#171614] border-white/14 shadow-[0_24px_54px_-20px_rgba(0,0,0,0.85)]',
    bookOuter: 'bg-[#1E1D1B] border-white/14',
    spineShadow:
      'bg-gradient-to-r from-black/45 via-black/15 to-transparent',
    border: 'border-white/12',
    rule: 'bg-white/25',
    text: 'text-[#E7E2DA]',
    heading: 'text-[#FAF6F0]',
    muted: 'text-[#A09990]',
    button:
      'border-white/15 bg-white/[0.06] text-[#EDE8E1] hover:bg-white/12 hover:border-white/30',
    buttonActive: 'border-[#00A9B5] bg-[#00A9B5] text-[#141414]',
    segmentBg: 'bg-white/[0.08]',
    swatch: '#181715',
    label: 'Dark',
    quoteBg: 'bg-white/[0.04] border-white/12',
    progressTrack: 'bg-white/12',
    progressFill: 'bg-[#00A9B5]',
  },
};

const FONT_SIZE_BASE: Record<ReaderSize, string> = {
  sm: 'text-[14px]',
  md: 'text-[15.5px]',
  lg: 'text-[17.5px]',
  xl: 'text-[19.5px]',
};

const LINE_HEIGHT_CLASS: Record<ReaderLineHeight, string> = {
  compact: 'leading-[1.58]',
  balanced: 'leading-[1.76]',
  airy: 'leading-[1.94]',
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
const READER_TOOLS_STORAGE_KEY = 'openpages_reader_tools_v1';

interface SavedReadingToolsSettings {
  theme: ReaderTheme;
  fontFamily: ReaderFont;
  fontSize: ReaderSize;
  lineHeight: ReaderLineHeight;
  layoutMode: ReaderLayoutMode;
  showReadingProgress: boolean;
  toolsPanelOpen: boolean;
}

function isReaderTheme(val: unknown): val is ReaderTheme {
  return val === 'paper' || val === 'cream' || val === 'sage' || val === 'night';
}

function isReaderFont(val: unknown): val is ReaderFont {
  return (
    val === 'literata' ||
    val === 'merriweather' ||
    val === 'lora' ||
    val === 'georgia'
  );
}

function isReaderSize(val: unknown): val is ReaderSize {
  return val === 'sm' || val === 'md' || val === 'lg' || val === 'xl';
}

function isReaderLineHeight(val: unknown): val is ReaderLineHeight {
  return val === 'compact' || val === 'balanced' || val === 'airy';
}

function isReaderLayoutMode(val: unknown): val is ReaderLayoutMode {
  return val === 'landscape' || val === 'single';
}

function loadSavedReadingTools(): SavedReadingToolsSettings {
  const defaultPanelOpen =
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true;

  let fallbackTheme: ReaderTheme = 'paper';
  let fallbackFont: ReaderFont = 'literata';
  let fallbackSize: ReaderSize = 'md';

  try {
    const rawDashTheme = window.localStorage.getItem('openpages_dashboard_theme_v2');
    if (rawDashTheme) {
      fallbackTheme = getDashboardThemeOption(
        normalizeDashboardTheme(rawDashTheme)
      ).readerTheme;
    }
  } catch {
    // Ignore storage read error
  }

  try {
    const rawPrefs = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (rawPrefs) {
      const parsedPrefs = JSON.parse(rawPrefs) as {
        readerFont?: unknown;
        fontScale?: unknown;
      };
      if (isReaderFont(parsedPrefs.readerFont)) {
        fallbackFont = parsedPrefs.readerFont;
      }
      if (parsedPrefs.fontScale === 'Standard') fallbackSize = 'sm';
      else if (parsedPrefs.fontScale === 'Editorial') fallbackSize = 'md';
      else if (parsedPrefs.fontScale === 'Large') fallbackSize = 'lg';
    }
  } catch {
    // Ignore storage read error
  }

  try {
    const rawTools = window.localStorage.getItem(READER_TOOLS_STORAGE_KEY);
    if (rawTools) {
      const parsed = JSON.parse(rawTools) as Partial<SavedReadingToolsSettings>;
      return {
        theme: isReaderTheme(parsed.theme) ? parsed.theme : fallbackTheme,
        fontFamily: isReaderFont(parsed.fontFamily)
          ? parsed.fontFamily
          : fallbackFont,
        fontSize: isReaderSize(parsed.fontSize) ? parsed.fontSize : fallbackSize,
        lineHeight: isReaderLineHeight(parsed.lineHeight)
          ? parsed.lineHeight
          : 'balanced',
        layoutMode: isReaderLayoutMode(parsed.layoutMode)
          ? parsed.layoutMode
          : 'single',
        showReadingProgress:
          typeof parsed.showReadingProgress === 'boolean'
            ? parsed.showReadingProgress
            : true,
        toolsPanelOpen:
          typeof parsed.toolsPanelOpen === 'boolean'
            ? parsed.toolsPanelOpen
            : defaultPanelOpen,
      };
    }
  } catch {
    // Ignore storage read error
  }

  return {
    theme: fallbackTheme,
    fontFamily: fallbackFont,
    fontSize: fallbackSize,
    lineHeight: 'balanced',
    layoutMode: 'single',
    showReadingProgress: true,
    toolsPanelOpen: defaultPanelOpen,
  };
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

function extractTranslatableStrings(blocks: ReaderPageBlock[]): string[] {
  const out: string[] = [];
  for (const b of blocks) {
    switch (b.type) {
      case 'title-page':
        out.push(b.title);
        if (b.subtitle) out.push(b.subtitle);
        break;
      case 'toc-page':
        out.push(b.heading);
        for (const entry of b.entries) {
          out.push(entry.label);
        }
        break;
      case 'part-heading':
        if (b.eyebrow) out.push(b.eyebrow);
        out.push(b.text);
        if (b.subtitle) out.push(b.subtitle);
        break;
      case 'chapter-heading':
        if (b.eyebrow) out.push(b.eyebrow);
        out.push(b.text);
        break;
      case 'subheading':
      case 'paragraph':
      case 'dialogue':
      case 'list-item':
        out.push(b.text);
        break;
      case 'quote':
        out.push(b.text);
        if (b.attribution) out.push(b.attribution);
        break;
      case 'divider':
        break;
    }
  }
  return out;
}

function applyTranslatedStrings(
  blocks: ReaderPageBlock[],
  translated: string[]
): ReaderPageBlock[] {
  let cursor = 0;
  const take = (fallback: string): string => {
    const val = translated[cursor];
    cursor += 1;
    return typeof val === 'string' && val.trim() ? val : fallback;
  };

  return blocks.map((b) => {
    switch (b.type) {
      case 'title-page':
        return {
          ...b,
          title: take(b.title),
          subtitle: b.subtitle ? take(b.subtitle) : b.subtitle,
        };
      case 'toc-page':
        return {
          ...b,
          heading: take(b.heading),
          entries: b.entries.map((entry) => ({
            ...entry,
            label: take(entry.label),
          })),
        };
      case 'part-heading':
        return {
          ...b,
          eyebrow: b.eyebrow ? take(b.eyebrow) : b.eyebrow,
          text: take(b.text),
          subtitle: b.subtitle ? take(b.subtitle) : b.subtitle,
        };
      case 'chapter-heading':
        return {
          ...b,
          eyebrow: b.eyebrow ? take(b.eyebrow) : b.eyebrow,
          text: take(b.text),
        };
      case 'subheading':
      case 'paragraph':
      case 'dialogue':
      case 'list-item':
        return { ...b, text: take(b.text) };
      case 'quote':
        return {
          ...b,
          text: take(b.text),
          attribution: b.attribution ? take(b.attribution) : b.attribution,
        };
      case 'divider':
        return b;
    }
  });
}

function TitlePageCoverArt({
  bookId,
  title,
  author,
  accentHex,
  coverUrl,
  fallbackCoverUrl,
  borderClass,
  compact = false,
}: {
  bookId: BookCoverId;
  title: string;
  author: string;
  accentHex?: string;
  coverUrl?: string;
  fallbackCoverUrl?: string;
  borderClass: string;
  compact?: boolean;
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
      className={`${
        compact
          ? 'w-[170px] sm:w-[215px]'
          : 'w-[195px] sm:w-[235px] lg:w-[255px]'
      } aspect-[0.68] rounded-lg border overflow-hidden shadow-[0_18px_38px_-14px_rgba(0,0,0,0.34)] shrink-0 ${borderClass}`}
    >
      {activeSrc ? (
        <img
          src={activeSrc}
          alt={`${title} book cover`}
          referrerPolicy="no-referrer"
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
  initialViewMode,
  initialLanguage,
  canTranslate = false,
  onRequireProUpgrade,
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
  const [prepProgress, setPrepProgress] = useState<{
    percent: number;
    label: string;
    stepIndex: number;
  }>({
    percent: 12,
    label: 'Locating readable edition',
    stepIndex: 0,
  });
  const [pageIndex, setPageIndex] = useState(0);
  const [pageInputText, setPageInputText] = useState('1');
  const [pageDirection, setPageDirection] = useState(1);

  const [viewMode, setViewMode] = useState<ReaderViewMode>(
    () => initialViewMode ?? 'text'
  );
  const [readerLang, setReaderLang] = useState<string>(() =>
    canTranslate && initialLanguage ? initialLanguage : 'eng'
  );
  const [pageTranslations, setPageTranslations] = useState<
    Record<string, ReaderPageBlock[]>
  >({});
  const [translatingPage, setTranslatingPage] = useState(false);
  const [translatePageError, setTranslatePageError] = useState<string | null>(
    null
  );
  const translatingKeysRef = useRef<Set<string>>(new Set());

  const initialTools = useMemo(() => loadSavedReadingTools(), []);

  const [layoutMode, setLayoutMode] = useState<ReaderLayoutMode>(initialTools.layoutMode);
  const [isWideViewport, setIsWideViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [theme, setTheme] = useState<ReaderTheme>(initialTools.theme);
  const [fontFamily, setFontFamily] = useState<ReaderFont>(initialTools.fontFamily);
  const [fontSize, setFontSize] = useState<ReaderSize>(initialTools.fontSize);
  const [lineHeight, setLineHeight] = useState<ReaderLineHeight>(initialTools.lineHeight);
  const [showReadingProgress, setShowReadingProgress] = useState(
    initialTools.showReadingProgress
  );
  const [focusMode, setFocusMode] = useState(false);

  // Side Reading Tools box (auto-persisted open/collapsed state on desktop; drawer on mobile)
  const [toolsPanelOpen, setToolsPanelOpen] = useState<boolean>(
    initialTools.toolsPanelOpen
  );
  const [toolsAutoSavedVisible, setToolsAutoSavedVisible] = useState(false);
  const toolsHydratedRef = useRef(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [headerCoverError, setHeaderCoverError] = useState(false);

  // Drawers & Popovers
  const [tocOpen, setTocOpen] = useState(false);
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

  const leftLeafScrollRef = useRef<HTMLDivElement | null>(null);
  const rightLeafScrollRef = useRef<HTMLDivElement | null>(null);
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
    setMobileToolsOpen(false);
    setTocOpen(false);
    setInfoOpen(false);
    setInBookSearchOpen(false);
    const rootEl = document.documentElement;
    if (rootEl?.requestFullscreen && !document.fullscreenElement) {
      void rootEl.requestFullscreen().catch(() => {
        // Fallback smoothly to in-viewport presentation layout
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
          setMobileToolsOpen(false);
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
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = () => setIsWideViewport(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Automatically save all Reading Tools settings whenever any control changes
  useEffect(() => {
    try {
      const nextTools: SavedReadingToolsSettings = {
        theme,
        fontFamily,
        fontSize,
        lineHeight,
        layoutMode,
        showReadingProgress,
        toolsPanelOpen,
      };
      window.localStorage.setItem(
        READER_TOOLS_STORAGE_KEY,
        JSON.stringify(nextTools)
      );

      const rawPrefs = window.localStorage.getItem(PREFS_STORAGE_KEY);
      const parsedPrefs = rawPrefs ? JSON.parse(rawPrefs) : {};
      parsedPrefs.readerFont = fontFamily;
      parsedPrefs.fontScale =
        fontSize === 'sm'
          ? 'Standard'
          : fontSize === 'md'
          ? 'Editorial'
          : 'Large';
      window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(parsedPrefs));
    } catch {
      // Ignore storage write error
    }

    if (!toolsHydratedRef.current) {
      toolsHydratedRef.current = true;
      return;
    }

    setToolsAutoSavedVisible(true);
    const timer = window.setTimeout(() => {
      setToolsAutoSavedVisible(false);
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [
    theme,
    fontFamily,
    fontSize,
    lineHeight,
    layoutMode,
    showReadingProgress,
    toolsPanelOpen,
  ]);

  useEffect(() => {
    setPageBookmarks(getPageBookmarks(book.id));
    setHeaderCoverError(false);
    setPageTranslations({});
    setTranslatePageError(null);
    translatingKeysRef.current.clear();
    setReaderLang(canTranslate && initialLanguage ? initialLanguage : 'eng');
  }, [book.id, canTranslate, initialLanguage]);

  const styles = THEME_STYLES[theme];

  // Gentle progress pulse while querying catalog for editions
  useEffect(() => {
    if (status !== 'searching') return;
    const timer = window.setInterval(() => {
      setPrepProgress((prev) => {
        if (prev.stepIndex > 0 || prev.percent >= 26) return prev;
        return { ...prev, percent: Math.min(26, prev.percent + 2) };
      });
    }, 240);
    return () => window.clearInterval(timer);
  }, [status]);

  const loadEdition = useCallback(
    async (
      edition: ArchiveEditionSummary,
      fallbackEditions: ArchiveEditionSummary[],
      signal?: AbortSignal
    ) => {
      setSelectedEdition(edition);
      setStatus('loading');
      setPrepProgress({
        percent: 28,
        label: 'Checking edition files',
        stepIndex: 1,
      });
      userNavigatedRef.current = false;

      const handleProgressUpdate = (info: EditionLoadProgress) => {
        if (signal?.aborted) return;
        const stepIndex =
          info.stage === 'formatting' || info.stage === 'ready' ? 2 : 1;
        setPrepProgress((prev) => ({
          percent: Math.max(prev.percent, info.percent),
          label: info.label,
          stepIndex,
        }));
      };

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
        },
        handleProgressUpdate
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

      for (let i = 0; i < altCandidates.length; i++) {
        const altCandidate = altCandidates[i];
        if (signal?.aborted) return;
        setPrepProgress({
          percent: 32,
          label: `Checking alternate edition (${i + 1} of ${altCandidates.length})`,
          stepIndex: 1,
        });
        const altLoaded = await loadArchiveEditionContent(
          altCandidate,
          signal,
          metaHint,
          undefined,
          (info) => {
            if (signal?.aborted) return;
            setPrepProgress({
              percent: info.percent,
              label:
                info.stage === 'formatting'
                  ? info.label
                  : `${info.label} (alternate ${i + 1}/${altCandidates.length})`,
              stepIndex: info.stage === 'formatting' || info.stage === 'ready' ? 2 : 1,
            });
          }
        );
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
      setViewMode('epub');
      setStatus('ready');
    },
    [book.id, book.title, book.author, book.coverUrl]
  );

  // Locate readable editions on mount
  useEffect(() => {
    const controller = new AbortController();
    setViewMode(initialViewMode ?? 'text');
    setStatus('searching');
    setPrepProgress({
      percent: 12,
      label: 'Locating readable edition',
      stepIndex: 0,
    });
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
          setViewMode('epub');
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
  }, [book.id, book.title, book.author, book.iaIds, initialViewMode, loadEdition]);

  const totalPages = content?.pages.length ?? 0;

  // Open-book 2-page spread on desktop landscape, single leaf on mobile/single-page mode
  const isShowingTwoPageSpread =
    viewMode === 'text' &&
    isWideViewport &&
    layoutMode === 'landscape' &&
    totalPages > 1;

  const leftPageIdx = isShowingTwoPageSpread
    ? pageIndex - (pageIndex % 2)
    : pageIndex;
  const rightPageIdx =
    isShowingTwoPageSpread && leftPageIdx + 1 < totalPages
      ? leftPageIdx + 1
      : null;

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

  const activeEndPageIdx = rightPageIdx ?? leftPageIdx;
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
      if (leftLeafScrollRef.current) leftLeafScrollRef.current.scrollTop = 0;
      if (rightLeafScrollRef.current) rightLeafScrollRef.current.scrollTop = 0;
    },
    [pageIndex, totalPages]
  );

  const handleNextPage = useCallback(() => {
    if (totalPages <= 0) return;
    const step = isShowingTwoPageSpread ? 2 : 1;
    const base = isShowingTwoPageSpread ? leftPageIdx : pageIndex;
    goToPage(base + step);
  }, [goToPage, isShowingTwoPageSpread, leftPageIdx, pageIndex, totalPages]);

  const handlePrevPage = useCallback(() => {
    if (totalPages <= 0) return;
    const step = isShowingTwoPageSpread ? 2 : 1;
    const base = isShowingTwoPageSpread ? leftPageIdx : pageIndex;
    goToPage(base - step);
  }, [goToPage, isShowingTwoPageSpread, leftPageIdx, pageIndex, totalPages]);

  const canGoPrev = leftPageIdx > 0;
  const canGoNext = (rightPageIdx ?? leftPageIdx) < totalPages - 1;

  const handleZoomOut = () => {
    const idx = FONT_SIZE_ORDER.indexOf(fontSize);
    if (idx > 0) setFontSize(FONT_SIZE_ORDER[idx - 1]);
  };

  const handleZoomIn = () => {
    const idx = FONT_SIZE_ORDER.indexOf(fontSize);
    if (idx < FONT_SIZE_ORDER.length - 1) setFontSize(FONT_SIZE_ORDER[idx + 1]);
  };

  const handleResetSettings = () => {
    setTheme('paper');
    setFontFamily('literata');
    setFontSize('md');
    setLineHeight('balanced');
    setLayoutMode('single');
    setShowReadingProgress(true);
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
        setMobileToolsOpen(false);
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
        setInfoOpen(false);
        setInBookSearchOpen(false);
        return;
      }
      if (viewMode === 'text' && status === 'ready') {
        if (e.key === '/') {
          e.preventDefault();
          setInBookSearchOpen((prev) => !prev);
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
    setPrepProgress({
      percent: 12,
      label: 'Locating readable edition',
      stepIndex: 0,
    });
    const found = await searchArchiveEditions(q, '', undefined);
    setEditions(found);
    if (found.length === 0) {
      setStatus('empty');
      setViewMode('epub');
      return;
    }
    const preferred = found.find((ed) => ed.hasTextFile) || found[0];
    void loadEdition(preferred, found);
  };

  const progressPercent =
    viewMode === 'epub'
      ? Math.round(epubProgress.percentage || 0)
      : totalPages > 0
      ? Math.round(((activeEndPageIdx + 1) / totalPages) * 100)
      : 0;

  const estimatedMinutesLeft = useMemo(() => {
    if (!content || totalPages <= 0 || content.wordCount <= 0) return null;
    const remainingRatio = Math.max(
      0,
      (totalPages - (activeEndPageIdx + 1)) / totalPages
    );
    const wordsRemaining = Math.round(content.wordCount * remainingRatio);
    const mins = Math.max(1, Math.round(wordsRemaining / 235));
    if (activeEndPageIdx + 1 >= totalPages) return 0;
    return mins;
  }, [content, totalPages, activeEndPageIdx]);

  const rawLeftBlocks = content?.pages[leftPageIdx] ?? [];
  const rawRightBlocks =
    rightPageIdx !== null ? content?.pages[rightPageIdx] ?? [] : [];

  const editionTranslationId = selectedEdition?.identifier || 'default';
  const leftTransKey = `${editionTranslationId}:${readerLang}:${leftPageIdx}`;
  const rightTransKey =
    rightPageIdx !== null
      ? `${editionTranslationId}:${readerLang}:${rightPageIdx}`
      : null;

  useEffect(() => {
    if (
      readerLang === 'eng' ||
      viewMode !== 'text' ||
      status !== 'ready' ||
      !content?.pages.length
    ) {
      return;
    }
    if (!canTranslate) {
      setReaderLang('eng');
      return;
    }

    const targets: Array<{ pageIdx: number; key: string; blocks: ReaderPageBlock[] }> =
      [];
    if (!pageTranslations[leftTransKey] && !translatingKeysRef.current.has(leftTransKey)) {
      targets.push({ pageIdx: leftPageIdx, key: leftTransKey, blocks: rawLeftBlocks });
    }
    if (
      rightPageIdx !== null &&
      rightTransKey &&
      !pageTranslations[rightTransKey] &&
      !translatingKeysRef.current.has(rightTransKey)
    ) {
      targets.push({ pageIdx: rightPageIdx, key: rightTransKey, blocks: rawRightBlocks });
    }
    if (targets.length === 0) return;

    let cancelled = false;
    setTranslatingPage(true);
    setTranslatePageError(null);

    const run = async () => {
      try {
        for (const t of targets) {
          const strings = extractTranslatableStrings(t.blocks);
          if (strings.length === 0) {
            if (!cancelled) {
              setPageTranslations((prev) => ({ ...prev, [t.key]: t.blocks }));
            }
            continue;
          }
          translatingKeysRef.current.add(t.key);
          const translatedAll: string[] = [];
          try {
            for (let i = 0; i < strings.length; i += 35) {
              const chunk = strings.slice(i, i + 35);
              const res = await translateBookPageBlocks(book.id, readerLang, chunk);
              if (cancelled) return;
              translatedAll.push(...res.blocks);
            }
            const nextBlocks = applyTranslatedStrings(t.blocks, translatedAll);
            if (!cancelled) {
              setPageTranslations((prev) => ({ ...prev, [t.key]: nextBlocks }));
            }
          } finally {
            translatingKeysRef.current.delete(t.key);
          }
        }
      } catch (err) {
        if (cancelled) return;
        const errStatus = (err as { status?: number })?.status;
        if (errStatus === 403) {
          setReaderLang('eng');
          onRequireProUpgrade?.();
          return;
        }
        setTranslatePageError(
          err instanceof Error
            ? err.message
            : 'Could not translate this page right now.'
        );
      } finally {
        if (!cancelled) {
          setTranslatingPage(false);
        }
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [
    book.id,
    canTranslate,
    content?.pages.length,
    leftPageIdx,
    leftTransKey,
    onRequireProUpgrade,
    pageTranslations,
    rawLeftBlocks,
    rawRightBlocks,
    readerLang,
    rightPageIdx,
    rightTransKey,
    status,
    viewMode,
  ]);

  const leftBlocks =
    readerLang !== 'eng' ? pageTranslations[leftTransKey] ?? rawLeftBlocks : rawLeftBlocks;
  const rightBlocks =
    readerLang !== 'eng' && rightTransKey
      ? pageTranslations[rightTransKey] ?? rawRightBlocks
      : rawRightBlocks;

  const handleSelectReaderLanguage = (nextLang: string) => {
    setTranslatePageError(null);
    if (nextLang === 'eng') {
      setReaderLang('eng');
      return;
    }
    if (!canTranslate) {
      onRequireProUpgrade?.();
      return;
    }
    setReaderLang(nextLang);
  };

  const bodyFontClass = READER_FONT_CLASS[fontFamily] ?? READER_FONT_CLASS.literata;

  const activeChapterLabel =
    viewMode === 'epub'
      ? epubProgress.chapterLabel || 'Chapters'
      : currentChapterTitle || 'Chapters';

  const topProgressLabel =
    viewMode === 'epub'
      ? epubProgress.compactLabel || `${progressPercent}%`
      : totalPages > 0
      ? rightPageIdx !== null
        ? `Pages ${leftPageIdx + 1}–${rightPageIdx + 1} of ${totalPages}`
        : `Page ${leftPageIdx + 1} of ${totalPages}`
      : 'Loading edition...';

  const renderReadingToolsContent = (isDrawer = false) => (
    <div className="flex flex-col h-full min-h-0">
      {/* Side Box Header */}
      <div
        className={`px-4 py-3.5 border-b flex items-center justify-between gap-2 shrink-0 ${styles.border}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <SlidersHorizontal className="w-4 h-4 text-[#00A9B5] shrink-0" />
          <h2 className="font-display font-bold text-[13.5px] uppercase tracking-[0.06em] truncate">
            Reading Tools
          </h2>
        </div>
        <button
          type="button"
          onClick={() => {
            if (isDrawer) setMobileToolsOpen(false);
            else setToolsPanelOpen(false);
          }}
          aria-label="Close reading tools"
          className={`w-7 h-7 rounded-md border inline-flex items-center justify-center transition-colors cursor-pointer ${styles.button}`}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Scrollable Tool Controls */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* Paper Theme */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-semibold uppercase tracking-[0.08em] ${styles.muted}`}>
              Theme
            </span>
            <span className="text-[11px] font-medium opacity-75">
              {styles.label}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {(['paper', 'cream', 'sage', 'night'] as const).map((id) => {
              const item = THEME_STYLES[id];
              const active = theme === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTheme(id)}
                  className={`py-2 px-1 border flex flex-col items-center gap-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                    active ? styles.buttonActive : styles.button
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-full border ${
                      id === 'night' ? 'border-white/30' : 'border-[#141414]/25'
                    }`}
                    style={{ backgroundColor: item.swatch }}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Font Size Stepper */}
        {(viewMode === 'text' || viewMode === 'epub') && (
          <div className="space-y-2">
            <span className={`block text-[11px] font-semibold uppercase tracking-[0.08em] ${styles.muted}`}>
              Font Size
            </span>
            <div
              className={`h-10 border flex items-center justify-between px-1.5 ${styles.panel}`}
            >
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={fontSize === FONT_SIZE_ORDER[0]}
                aria-label="Decrease font size"
                className={`w-8 h-7 border inline-flex items-center justify-center disabled:opacity-35 disabled:cursor-default transition-colors cursor-pointer ${styles.button}`}
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="text-[13px] font-semibold tabular-nums">
                {FONT_SIZE_PX_LABEL[fontSize]}
              </span>
              <button
                type="button"
                onClick={handleZoomIn}
                disabled={fontSize === FONT_SIZE_ORDER[FONT_SIZE_ORDER.length - 1]}
                aria-label="Increase font size"
                className={`w-8 h-7 border inline-flex items-center justify-center disabled:opacity-35 disabled:cursor-default transition-colors cursor-pointer ${styles.button}`}
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Font Family */}
        {(viewMode === 'text' || viewMode === 'epub') && (
          <div className="space-y-2">
            <label
              htmlFor={isDrawer ? 'reader-font-select-mobile' : 'reader-font-select'}
              className={`block text-[11px] font-semibold uppercase tracking-[0.08em] ${styles.muted}`}
            >
              Font Family
            </label>
            <select
              id={isDrawer ? 'reader-font-select-mobile' : 'reader-font-select'}
              value={fontFamily}
              onChange={(e) => setFontFamily(e.target.value as ReaderFont)}
              className={`w-full h-10 px-3 border text-[13px] font-medium cursor-pointer focus:outline-none ${styles.button}`}
            >
              {READER_FONT_OPTIONS.map((opt) => (
                <option
                  key={opt.id}
                  value={opt.id}
                  className={
                    theme === 'night'
                      ? 'bg-[#1C1B19] text-[#EDE8E1]'
                      : 'bg-white text-[#141414]'
                  }
                >
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Language Translation (Pro) */}
        {viewMode === 'text' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={isDrawer ? 'reader-lang-select-mobile' : 'reader-lang-select'}
                className={`inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] ${styles.muted}`}
              >
                <Globe className="w-3 h-3 text-[#00A9B5]" />
                <span>Language</span>
              </label>
              {!canTranslate && (
                <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#008C96]">
                  <Lock className="w-2.5 h-2.5" />
                  <span>Pro</span>
                </span>
              )}
            </div>
            <select
              id={isDrawer ? 'reader-lang-select-mobile' : 'reader-lang-select'}
              value={readerLang}
              onChange={(e) => handleSelectReaderLanguage(e.target.value)}
              className={`w-full h-10 px-3 border text-[13px] font-medium cursor-pointer focus:outline-none ${styles.button}`}
            >
              {TRANSLATION_LANGUAGES.map((lang) => (
                <option
                  key={lang.code}
                  value={lang.code}
                  className={
                    theme === 'night'
                      ? 'bg-[#1C1B19] text-[#EDE8E1]'
                      : 'bg-white text-[#141414]'
                  }
                >
                  {lang.code === 'eng'
                    ? 'English (Original)'
                    : `${lang.label} (${lang.nativeLabel})`}
                </option>
              ))}
            </select>
            {translatingPage && (
              <div className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#00A9B5]">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>
                  Translating to {getTranslationLanguageMeta(readerLang).label}...
                </span>
              </div>
            )}
            {translatePageError && (
              <p className="text-[11.5px] text-[#DC2626] dark:text-[#FCA5A5]">
                {translatePageError}
              </p>
            )}
          </div>
        )}

        {/* Line Spacing */}
        {(viewMode === 'text' || viewMode === 'epub') && (
          <div className="space-y-2">
            <span className={`block text-[11px] font-semibold uppercase tracking-[0.08em] ${styles.muted}`}>
              Line Spacing
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {(['compact', 'balanced', 'airy'] as const).map((lh) => (
                <button
                  key={lh}
                  type="button"
                  onClick={() => setLineHeight(lh)}
                  className={`h-8.5 border text-[11.5px] font-semibold capitalize transition-colors cursor-pointer ${
                    lineHeight === lh ? styles.buttonActive : styles.button
                  }`}
                >
                  {lh}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Format Switcher (Reader | EPUB) */}
        <div className="space-y-2">
          <span className={`block text-[11px] font-semibold uppercase tracking-[0.08em] ${styles.muted}`}>
            Book Format
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={!content?.hasReadableText}
              onClick={() => setViewMode('text')}
              className={`h-9 px-2 border text-[11.5px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-40 transition-colors cursor-pointer ${
                viewMode === 'text' ? styles.buttonActive : styles.button
              }`}
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span>Reader</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setInBookSearchOpen(false);
                setInfoOpen(false);
                setViewMode('epub');
              }}
              className={`h-9 px-2 border text-[11.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                viewMode === 'epub' ? styles.buttonActive : styles.button
              }`}
            >
              <BookMarked className="w-3.5 h-3.5 shrink-0" />
              <span>EPUB</span>
            </button>
          </div>
        </div>

        {/* Page Layout Toggle on Desktop */}
        {viewMode === 'text' && isWideViewport && totalPages > 1 && (
          <div className="space-y-2">
            <span className={`block text-[11px] font-semibold uppercase tracking-[0.08em] ${styles.muted}`}>
              Page Layout
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setLayoutMode('single')}
                className={`h-8.5 border text-[11.5px] font-semibold transition-colors cursor-pointer ${
                  layoutMode === 'single' ? styles.buttonActive : styles.button
                }`}
              >
                Single Page
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('landscape')}
                className={`h-8.5 border text-[11.5px] font-semibold transition-colors cursor-pointer ${
                  layoutMode === 'landscape' ? styles.buttonActive : styles.button
                }`}
              >
                Book Spread
              </button>
            </div>
          </div>
        )}

        {/* Quick Toggles */}
        <div className={`pt-3 border-t space-y-3 ${styles.border}`}>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[13px] font-medium">Reading Progress</span>
            <button
              type="button"
              role="switch"
              aria-checked={showReadingProgress}
              onClick={() => setShowReadingProgress((prev) => !prev)}
              className={`relative w-10 h-5.5 rounded-full transition-colors cursor-pointer shrink-0 ${
                showReadingProgress
                  ? 'bg-[#00A9B5]'
                  : theme === 'night'
                  ? 'bg-white/20'
                  : 'bg-[#C7C0B7]'
              }`}
            >
              <span
                className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${
                  showReadingProgress ? 'translate-x-5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-[13px] font-medium">Saved in Shelf</span>
            <button
              type="button"
              role="switch"
              aria-checked={isSaved}
              onClick={() => onToggleSave(book.id)}
              className={`relative w-10 h-5.5 rounded-full transition-colors cursor-pointer shrink-0 ${
                isSaved
                  ? 'bg-[#00A9B5]'
                  : theme === 'night'
                  ? 'bg-white/20'
                  : 'bg-[#C7C0B7]'
              }`}
            >
              <span
                className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${
                  isSaved ? 'translate-x-5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Existing Reader Navigation & Search Actions */}
        {status === 'ready' && (
          <div className={`pt-3 border-t space-y-2 ${styles.border}`}>
            <button
              type="button"
              onClick={() => {
                setTocOpen(true);
                setMobileToolsOpen(false);
                setInfoOpen(false);
                setInBookSearchOpen(false);
              }}
              className={`w-full h-9.5 px-3 border text-[12.5px] font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${styles.button}`}
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <List className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{activeChapterLabel}</span>
              </span>
              <span className="text-[11px] opacity-70 tabular-nums shrink-0">
                {viewMode === 'epub'
                  ? `${epubToc.length} ch`
                  : `${content?.chapters.length ?? 0} ch · ${pageBookmarks.length} bm`}
              </span>
            </button>

            {viewMode === 'text' && content?.hasReadableText && (
              <button
                type="button"
                onClick={() => {
                  setInBookSearchOpen(true);
                  setMobileToolsOpen(false);
                  setTocOpen(false);
                  setInfoOpen(false);
                  window.setTimeout(() => inBookSearchInputRef.current?.focus(), 60);
                }}
                className={`w-full h-9.5 px-3 border text-[12.5px] font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${styles.button}`}
              >
                <span className="inline-flex items-center gap-2">
                  <Search className="w-3.5 h-3.5 shrink-0" />
                  <span>Find Inside Book</span>
                </span>
                <span className="text-[11px] opacity-60 font-mono">/</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Side Box Footer: Auto-Save Indicator + Reset Settings */}
      <div className={`p-4 border-t space-y-2.5 shrink-0 ${styles.border}`}>
        <div className="flex items-center justify-between text-[11px] font-medium">
          <span className={styles.muted}>Changes save automatically</span>
          <span
            className={`inline-flex items-center gap-1 text-[#00A9B5] transition-opacity duration-200 ${
              toolsAutoSavedVisible ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <Check className="w-3 h-3" strokeWidth={2.5} />
            <span>Saved</span>
          </span>
        </div>
        <button
          type="button"
          onClick={handleResetSettings}
          className={`w-full h-9.5 px-3 border text-[12.5px] font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${styles.button}`}
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Settings</span>
        </button>
      </div>
    </div>
  );

  return (
    <div
      className={`h-dvh w-full flex flex-col overflow-hidden transition-colors duration-200 ${styles.root}`}
    >
      {/* Clean Aligned OpenPages Reading Top Bar */}
      {!focusMode && (
        <header className={`shrink-0 z-30 border-b ${styles.bar}`}>
          <div className="px-2.5 sm:px-6 lg:px-8 h-[56px] sm:h-[64px] flex items-center justify-between gap-2 sm:gap-5">
            {/* Left Zone: Back + Cover + Title + Info + Author */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0 lg:w-[290px] xl:w-[320px] shrink-0">
              <button
                type="button"
                onClick={onBack}
                aria-label="Back to library"
                className={`w-9 h-9 border inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer ${styles.button}`}
              >
                <ArrowLeft className="w-4 h-4" />
              </button>

              <div
                className="hidden sm:flex w-8 h-10 border border-black/15 overflow-hidden shrink-0 items-center justify-center text-[10px] font-bold text-white"
                style={{ backgroundColor: book.accentHex || '#141414' }}
              >
                {book.coverUrl && !headerCoverError ? (
                  <img
                    src={book.coverUrl}
                    alt={book.title}
                    referrerPolicy="no-referrer"
                    onError={() => setHeaderCoverError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span>{book.title.slice(0, 2).toUpperCase()}</span>
                )}
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <h1 className="font-display font-bold text-[14px] sm:text-[15px] tracking-[-0.015em] leading-tight truncate max-w-[140px] sm:max-w-none">
                    {book.title}
                  </h1>
                  <button
                    type="button"
                    onClick={() => {
                      setInfoOpen((prev) => !prev);
                      setTocOpen(false);
                      setInBookSearchOpen(false);
                    }}
                    aria-label="Book details and reading stats"
                    className={`p-0.5 rounded-full hover:opacity-100 opacity-65 transition-opacity shrink-0 cursor-pointer ${styles.muted}`}
                  >
                    <Info className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className={`text-[11.5px] leading-tight truncate ${styles.muted}`}>
                  by {book.author}
                  {selectedEdition?.year || book.year
                    ? ` · ${selectedEdition?.year || book.year}`
                    : ''}
                </div>
              </div>
            </div>

            {/* Center Zone: Reading Progress Indicator Bar (matches screenshot) */}
            {showReadingProgress && status === 'ready' ? (
              <div className="hidden md:flex flex-col flex-1 max-w-[460px] mx-auto px-2 min-w-0">
                <div className="flex items-center justify-between gap-3 text-[12px] font-medium tabular-nums mb-1.5">
                  <span className="truncate">{topProgressLabel}</span>
                  <span className="font-semibold shrink-0">{progressPercent}%</span>
                </div>
                <div
                  className={`w-full h-1.5 rounded-full overflow-hidden ${styles.progressTrack}`}
                >
                  <div
                    className={`h-full rounded-full transition-[width] duration-300 ${styles.progressFill}`}
                    style={{ width: `${Math.max(2, Math.min(100, progressPercent))}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="hidden md:flex flex-1" />
            )}

            {/* Right Zone: Bookmark · Chapters · Fullscreen · Quick Theme · Reading Tools */}
            <div className="flex items-center justify-end gap-1.5 sm:gap-2 shrink-0">
              {status === 'ready' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setTocOpen((prev) => !prev);
                      setInfoOpen(false);
                      setInBookSearchOpen(false);
                    }}
                    aria-label="Chapters and bookmarks"
                    title="Chapters & Bookmarks (C)"
                    className={`h-9 px-2.5 sm:px-3 border text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      tocOpen ? styles.buttonActive : styles.button
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Contents</span>
                  </button>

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
                    className={`w-9 h-9 border inline-flex items-center justify-center transition-colors cursor-pointer ${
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
                    aria-label="Fullscreen focus mode"
                    title="Fullscreen Mode (F)"
                    className={`hidden sm:inline-flex w-9 h-9 border items-center justify-center transition-colors cursor-pointer ${styles.button}`}
                  >
                    <Maximize2 className="w-4 h-4" />
                  </button>
                </>
              )}

              {/* Desktop / Mobile Toggle for the Reading Tools Side Box */}
              <button
                type="button"
                onClick={() => {
                  if (isWideViewport) {
                    setToolsPanelOpen((prev) => !prev);
                  } else {
                    setMobileToolsOpen((prev) => !prev);
                  }
                }}
                aria-label="Toggle reading tools"
                title="Reading Tools"
                className={`h-9 px-2.5 sm:px-3 border text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  (isWideViewport ? toolsPanelOpen : mobileToolsOpen)
                    ? styles.buttonActive
                    : styles.button
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Tools</span>
              </button>
            </div>
          </div>

          {/* Mobile compact progress strip */}
          {showReadingProgress && status === 'ready' && (
            <div className="md:hidden px-3 pb-2 flex items-center gap-2.5 text-[11px] font-medium tabular-nums">
              <span className="truncate shrink-0">{topProgressLabel}</span>
              <div
                className={`flex-1 h-1.5 rounded-full overflow-hidden ${styles.progressTrack}`}
              >
                <div
                  className={`h-full rounded-full transition-[width] duration-300 ${styles.progressFill}`}
                  style={{ width: `${Math.max(2, Math.min(100, progressPercent))}%` }}
                />
              </div>
              <span className="font-semibold shrink-0">{progressPercent}%</span>
            </div>
          )}
        </header>
      )}

      {/* Floating Presentation Mode Exit & Page Bar */}
      <AnimatePresence>
        {focusMode && (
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
        )}
      </AnimatePresence>

      {/* Book Info & Reading Stats Popover */}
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
              className={`fixed left-3 right-3 sm:left-16 sm:right-auto top-[68px] z-40 sm:w-[340px] border p-4 shadow-xl space-y-3 transform-gpu ${styles.panel}`}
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
                  className={`h-7 px-2.5 border text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer ${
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
              className={`fixed left-3 right-3 sm:left-auto sm:right-8 top-[68px] z-40 sm:w-[390px] border p-4 shadow-xl space-y-3 transform-gpu ${styles.panel}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold uppercase tracking-[0.06em]">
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

              <div className="flex items-center bg-white text-[#141414] border border-[#141414]/20 focus-within:border-[#141414] h-10 px-3">
                <Search className="w-3.5 h-3.5 mr-2 shrink-0 text-[#5C5751]" />
                <input
                  ref={inBookSearchInputRef}
                  type="text"
                  value={bookSearchQuery}
                  onChange={(e) => setBookSearchQuery(e.target.value)}
                  placeholder="Find phrase, character, or term..."
                  className="w-full min-w-0 bg-transparent text-[16px] sm:text-[13.5px] focus:outline-none"
                />
                {bookSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setBookSearchQuery('')}
                    aria-label="Clear search"
                    className="p-1 text-[#5C5751] hover:text-[#141414] cursor-pointer"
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
                        className={`w-full p-2.5 border text-left space-y-1 transition-colors cursor-pointer ${styles.button}`}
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

      {/* Mobile Reading Tools Drawer */}
      <AnimatePresence>
        {!focusMode && mobileToolsOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setMobileToolsOpen(false)}
              className="lg:hidden fixed inset-0 z-40 bg-black/40"
            />
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.2, ease: GPU_EASE }}
              className={`lg:hidden fixed top-0 right-0 bottom-0 z-50 w-full max-w-[320px] border-l shadow-2xl transform-gpu will-change-transform ${styles.panel}`}
            >
              {renderReadingToolsContent(true)}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Chapters, Bookmarks & Editions Slide-Over Drawer */}
      <AnimatePresence>
        {tocOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setTocOpen(false)}
              className="fixed inset-0 z-40 bg-black/35 md:bg-black/25"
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
                    className={`h-8 px-3 border text-[12px] font-semibold cursor-pointer whitespace-nowrap ${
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
                      className={`h-8 px-3 border text-[12px] font-semibold cursor-pointer whitespace-nowrap ${
                        tocTab === 'bookmarks' ? styles.buttonActive : styles.button
                      }`}
                    >
                      Bookmarks ({pageBookmarks.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setTocTab('editions')}
                    className={`h-8 px-3 border text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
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
                    <div className="flex items-center bg-white text-[#141414] border border-[#141414]/20 h-9 px-2.5">
                      <Search className="w-3.5 h-3.5 mr-2 text-[#5C5751] shrink-0" />
                      <input
                        type="text"
                        value={chapterFilter}
                        onChange={(e) => setChapterFilter(e.target.value)}
                        placeholder="Filter chapters..."
                        className="w-full min-w-0 bg-transparent text-[16px] sm:text-[13px] focus:outline-none"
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
                          className={`w-full pr-3.5 py-2.5 border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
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
                            className={`w-full p-3.5 border text-left space-y-1 transition-colors cursor-pointer ${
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
                          className={`w-full px-3.5 py-2.5 border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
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
                          className={`border p-3 flex items-start justify-between gap-2.5 ${styles.button}`}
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
                          className={`w-full p-3.5 border text-left space-y-1 transition-colors cursor-pointer ${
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

      {/* Main 2-Column Reading Workspace: Book Spread + Right Reading Tools Side Box */}
      <main className="flex-1 min-h-0 flex overflow-hidden">
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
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
            <div className="flex-1 min-h-0 flex flex-col items-center justify-center px-4 sm:px-8 py-6">
              <div
                className={`w-full max-w-[960px] border p-6 sm:p-12 space-y-6 ${styles.sheet}`}
              >
                <div className="flex items-start justify-between gap-4 pb-5 border-b border-current/10">
                  <div className="space-y-1 min-w-0">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#00A9B5]">
                      {status === 'searching'
                        ? 'Finding Readable Edition'
                        : 'Preparing Readable Edition'}
                    </div>
                    <h2 className="font-display font-bold text-[19px] sm:text-[22px] truncate">
                      {book.title}
                    </h2>
                    <p className={`text-[13px] ${styles.muted}`}>{book.author}</p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0 pt-0.5">
                    <span className="font-mono text-[13px] font-semibold tabular-nums">
                      {prepProgress.percent}%
                    </span>
                    <div className="w-5 h-5 border-2 border-[#00A9B5] border-t-transparent rounded-full animate-spin" />
                  </div>
                </div>

                {/* Live Progress Bar & Preparation Stages */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3 text-[12.5px]">
                    <span className="font-medium truncate">{prepProgress.label}</span>
                    <span className={`text-[11.5px] tabular-nums shrink-0 ${styles.muted}`}>
                      Step {prepProgress.stepIndex + 1} of 3
                    </span>
                  </div>

                  <div
                    role="progressbar"
                    aria-valuenow={prepProgress.percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={prepProgress.label}
                    className="h-2 w-full rounded-full bg-current/10 overflow-hidden"
                  >
                    <motion.div
                      initial={{ width: '10%' }}
                      animate={{ width: `${prepProgress.percent}%` }}
                      transition={{ duration: 0.24, ease: GPU_EASE }}
                      className="h-full rounded-full bg-[#00A9B5]"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-1">
                    {[
                      'Locate edition',
                      'Fetch readable text',
                      'Format pages',
                    ].map((stageLabel, idx) => {
                      const isDone = prepProgress.stepIndex > idx;
                      const isCurrent = prepProgress.stepIndex === idx;
                      return (
                        <div
                          key={stageLabel}
                          className={`flex items-center gap-1.5 text-[11.5px] font-medium truncate transition-opacity ${
                            isDone
                              ? 'opacity-90'
                              : isCurrent
                              ? 'opacity-100 font-semibold'
                              : 'opacity-45'
                          }`}
                        >
                          <span
                            className={`w-4 h-4 rounded-full inline-flex items-center justify-center shrink-0 text-[10px] ${
                              isDone
                                ? 'bg-[#00A9B5] text-white'
                                : isCurrent
                                ? 'border-[1.5px] border-[#00A9B5] text-[#00A9B5]'
                                : 'border border-current/25'
                            }`}
                          >
                            {isDone ? (
                              <Check className="w-2.5 h-2.5" strokeWidth={2.8} />
                            ) : (
                              idx + 1
                            )}
                          </span>
                          <span className="truncate">{stageLabel}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-3 pt-2 animate-pulse">
                  <div className="h-3 w-1/4 bg-current/15 rounded" />
                  <div className="h-3 w-full bg-current/10 rounded" />
                  <div className="h-3 w-11/12 bg-current/10 rounded" />
                  <div className="h-3 w-full bg-current/10 rounded" />
                  <div className="h-3 w-4/5 bg-current/10 rounded" />
                </div>
              </div>
            </div>
          ) : status === 'empty' ? (
            <div className="flex-1 overflow-y-auto flex flex-col items-center justify-center px-6 py-20 text-center">
              <div className={`max-w-[500px] w-full border p-7 space-y-5 ${styles.panel}`}>
                <div className="space-y-2">
                  <h2 className="font-display font-bold text-[20px]">
                    No Readable Edition Matched Automatically
                  </h2>
                  <p className={`text-[13.5px] leading-[1.6] ${styles.muted}`}>
                    Try refining the title or author below to locate an available digital edition of this book.
                  </p>
                </div>

                <form onSubmit={handleManualLookup} className="flex gap-2">
                  <div className="flex-1 flex items-center bg-white border border-[#141414]/20 px-3 h-10 text-[#141414]">
                    <Search className="w-4 h-4 mr-2 shrink-0 text-[#5C5751]" />
                    <input
                      type="text"
                      value={customSearch}
                      onChange={(e) => setCustomSearch(e.target.value)}
                      placeholder="Enter book title or author..."
                      className="w-full bg-transparent text-[16px] sm:text-[13.5px] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    className="h-10 px-5 bg-[#141414] text-[#F4F0EC] text-[13px] font-semibold cursor-pointer"
                  >
                    Find
                  </button>
                </form>

                <button
                  type="button"
                  onClick={onBack}
                  className={`h-9 px-4 border text-[13px] font-semibold cursor-pointer ${styles.button}`}
                >
                  Return to Book Details
                </button>
              </div>
            </div>
          ) : status === 'ready' && content ? (
            viewMode === 'pages' ? (
              <div className="flex-1 min-h-0 flex flex-col bg-[#141414]">
                <iframe
                  src={content.embedUrl}
                  title={`Reading ${book.title}`}
                  className="w-full flex-1 border-0"
                  allowFullScreen
                />
              </div>
            ) : (
              /* Open-Book Stage + Bottom Previous / Page / Next Bar */
              <div className="group/reader relative flex-1 min-h-0 flex flex-col overflow-hidden">
                {/* Hover Quick Page-Turn Side Arrows */}
                <button
                  type="button"
                  disabled={!canGoPrev}
                  onClick={handlePrevPage}
                  aria-label="Previous page"
                  className={`hidden md:flex absolute left-3 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full border items-center justify-center shadow-md opacity-0 group-hover/reader:opacity-95 focus-visible:opacity-100 hover:scale-105 disabled:opacity-0 disabled:pointer-events-none transition-all duration-200 cursor-pointer ${styles.panel}`}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  disabled={!canGoNext}
                  onClick={handleNextPage}
                  aria-label="Next page"
                  className={`hidden md:flex absolute right-3 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full border items-center justify-center shadow-md opacity-0 group-hover/reader:opacity-95 focus-visible:opacity-100 hover:scale-105 disabled:opacity-0 disabled:pointer-events-none transition-all duration-200 cursor-pointer ${styles.panel}`}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>

                {/* Open Book Frame */}
                <div
                  onTouchStart={handleBookTouchStart}
                  onTouchEnd={handleBookTouchEnd}
                  className={`flex-1 min-h-0 flex items-center justify-center ${
                    focusMode ? 'p-1.5 sm:p-6 pb-14 sm:pb-16' : 'p-1.5 sm:p-5 lg:px-7 lg:py-4'
                  }`}
                >
                  {(() => {
                    const renderBlock = (block: ReaderPageBlock, idx: number) => {
                      switch (block.type) {
                        case 'title-page':
                          return (
                            <div
                              key={`title-${idx}`}
                              className={`flex-1 flex flex-col ${
                                isShowingTwoPageSpread
                                  ? 'items-center justify-center text-center py-4 px-2 gap-5'
                                  : 'md:flex-row items-center justify-center gap-7 md:gap-12 text-center md:text-left py-4 px-2 sm:px-6'
                              }`}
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
                                compact={isShowingTwoPageSpread}
                              />
                              <div
                                className={`max-w-[520px] flex flex-col ${
                                  isShowingTwoPageSpread
                                    ? 'items-center'
                                    : 'items-center md:items-start'
                                }`}
                              >
                                <h2
                                  className={`font-serif font-bold tracking-[-0.015em] ${
                                    isShowingTwoPageSpread
                                      ? 'text-[22px] xl:text-[26px]'
                                      : 'text-[26px] sm:text-[34px]'
                                  } leading-[1.15] [text-wrap:balance] ${styles.heading}`}
                                >
                                  {block.title}
                                </h2>
                                {block.subtitle && (
                                  <p
                                    className={`font-serif italic text-[14.5px] sm:text-[16px] leading-[1.45] mt-2 ${styles.muted}`}
                                  >
                                    {block.subtitle}
                                  </p>
                                )}
                                <div className={`w-12 h-[1.5px] my-4 ${styles.rule}`} />
                                <div
                                  className={`font-sans font-semibold uppercase tracking-[0.15em] text-[12px] ${styles.heading}`}
                                >
                                  {block.author}
                                </div>
                                {block.year && (
                                  <div
                                    className={`mt-1.5 text-[11px] tracking-[0.16em] uppercase tabular-nums ${styles.muted}`}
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
                            <div key={`toc-${idx}`} className="w-full py-1">
                              <div className="pb-3 mb-4 border-b border-current/12 flex items-baseline justify-between gap-4">
                                <h2
                                  className={`font-display font-bold text-[18px] sm:text-[21px] tracking-[-0.015em] ${styles.heading}`}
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
                                className={`grid grid-cols-1 ${
                                  isShowingTwoPageSpread ? '' : 'md:grid-cols-2 gap-x-10'
                                } gap-y-1`}
                              >
                                {block.entries.map((entry, eIdx) => {
                                  const clickable =
                                    typeof entry.targetPageIndex === 'number';
                                  if (entry.isSection) {
                                    return (
                                      <div
                                        key={`toc-sec-${eIdx}`}
                                        className={`${
                                          isShowingTwoPageSpread ? '' : 'md:col-span-2'
                                        } pb-1 pt-2.5 font-sans font-semibold uppercase tracking-[0.08em] text-[11px] text-left ${styles.heading}`}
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
                                    <span className="w-full flex items-baseline gap-2 py-1 text-[13.5px] leading-[1.4]">
                                      {hasNumberColumn && (
                                        <span
                                          className={`font-semibold tabular-nums shrink-0 min-w-[2rem] text-left ${styles.heading}`}
                                        >
                                          {entry.number ?? ''}
                                        </span>
                                      )}
                                      <span className="font-medium text-left">
                                        {entry.label}
                                      </span>
                                      <span
                                        aria-hidden="true"
                                        className="flex-1 min-w-[12px] border-b border-dotted border-current opacity-25 mx-1 -translate-y-[3px]"
                                      />
                                      <span
                                        className={`tabular-nums text-[12px] font-semibold shrink-0 text-right min-w-[1.8rem] ${styles.muted}`}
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
                              className="text-left pb-3.5 mb-4 border-b border-current/12 space-y-1.5"
                            >
                              {block.eyebrow && (
                                <div
                                  className={`font-sans font-semibold uppercase tracking-[0.12em] text-[11px] ${styles.muted}`}
                                >
                                  {block.eyebrow}
                                </div>
                              )}
                              <h2
                                className={`font-serif font-bold text-[22px] sm:text-[26px] leading-[1.18] tracking-[-0.015em] ${styles.heading}`}
                              >
                                {block.text}
                              </h2>
                              {block.subtitle && (
                                <p className={`font-serif italic text-[14.5px] ${styles.muted}`}>
                                  {block.subtitle}
                                </p>
                              )}
                            </div>
                          );

                        case 'chapter-heading':
                          return (
                            <header
                              key={`ch-${idx}`}
                              className="text-center pt-1 pb-4 mb-4 border-b border-current/12 space-y-1.5"
                            >
                              {block.eyebrow && (
                                <div
                                  className={`font-sans font-semibold uppercase tracking-[0.14em] text-[11px] ${styles.muted}`}
                                >
                                  {block.eyebrow}
                                </div>
                              )}
                              <h2
                                className={`font-serif font-bold text-[22px] sm:text-[25px] leading-[1.2] tracking-[-0.015em] ${styles.heading}`}
                              >
                                {block.text}
                              </h2>
                            </header>
                          );

                        case 'subheading':
                          return (
                            <h3
                              key={`sub-${idx}`}
                              className={`font-serif font-bold text-[1.06em] leading-[1.35] pt-3 pb-1 text-left ${styles.heading}`}
                            >
                              {block.text}
                            </h3>
                          );

                        case 'quote':
                          return (
                            <blockquote
                              key={`q-${idx}`}
                              className={`my-3.5 px-4 py-3 border italic text-[0.95em] leading-[1.68] text-left ${styles.quoteBg}`}
                            >
                              <p>{block.text}</p>
                              {block.attribution && (
                                <footer
                                  className={`mt-1.5 not-italic font-medium text-[0.85em] text-right ${styles.muted}`}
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
                              className="grid grid-cols-[2em_1fr] gap-1 my-1.5 text-left"
                            >
                              <span className={`font-bold select-none ${styles.heading}`}>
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
                              className={`py-3 text-center tracking-[0.65em] text-[12px] select-none ${styles.muted}`}
                            >
                              * * *
                            </div>
                          );

                        case 'dialogue':
                          return (
                            <p key={`dlg-${idx}`} className="mb-[0.62em] text-left">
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
                                className="indent-0 mb-[0.68em] text-left"
                              >
                                <span
                                  className={`float-left font-serif font-extrabold text-[2.85em] leading-[0.82] pr-2.5 pt-1 select-none ${styles.heading}`}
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
                              className="indent-0 mb-[0.66em] text-left"
                            >
                              {block.text}
                            </p>
                          );
                        }
                      }
                    };

                    const renderLeaf = (
                      blocks: ReaderPageBlock[],
                      leafPageIdx: number,
                      scrollRef: typeof leftLeafScrollRef,
                      side: 'left' | 'right' | 'single'
                    ) => {
                      const isLeafBookmarked = pageBookmarks.some(
                        (bm) => bm.pageIndex === leafPageIdx
                      );

                      return (
                        <div
                          ref={scrollRef}
                          className={`relative flex-1 min-w-0 h-full overflow-y-auto overscroll-contain ${
                            side === 'single'
                              ? 'px-4 py-4 sm:px-10 sm:py-7 lg:px-12 lg:py-8'
                              : 'px-4 py-4 sm:px-8 sm:py-7 lg:px-9 lg:py-7'
                          } flex flex-col justify-between`}
                        >
                          {side === 'right' && (
                            <div
                              aria-hidden="true"
                              className={`pointer-events-none absolute inset-y-0 left-0 w-7 ${styles.spineShadow}`}
                            />
                          )}
                          {isLeafBookmarked && (
                            <span
                              aria-label="Bookmarked page"
                              className="absolute top-0 right-5 w-3 h-6 bg-[#00A9B5]"
                              style={{
                                clipPath:
                                  'polygon(0 0, 100% 0, 100% 100%, 50% 72%, 0 100%)',
                              }}
                            />
                          )}

                          <article
                            lang={readerLang === 'eng' ? 'en' : readerLang}
                            className={`relative z-10 flex-1 flex flex-col w-full ${bodyFontClass} ${
                              FONT_SIZE_BASE[fontSize]
                            } ${LINE_HEIGHT_CLASS[lineHeight]} ${styles.text}`}
                          >
                            {blocks.map((block, idx) => renderBlock(block, idx))}
                          </article>

                          <div
                            className={`relative z-10 pt-4 mt-4 border-t border-current/10 flex items-center justify-between text-[11px] font-medium tabular-nums ${styles.muted}`}
                          >
                            <span className="truncate max-w-[70%]">
                              {side === 'left'
                                ? book.title
                                : getChapterTitleForPage(leafPageIdx) || book.author}
                            </span>
                            <span>{leafPageIdx + 1}</span>
                          </div>
                        </div>
                      );
                    };

                    return (
                      <motion.div
                        key={`spread-${selectedEdition?.identifier}-${leftPageIdx}-${
                          isShowingTwoPageSpread ? '2p' : '1p'
                        }`}
                        initial={{
                          opacity: 0,
                          x: pageDirection * 24,
                        }}
                        animate={{
                          opacity: 1,
                          x: 0,
                        }}
                        transition={{ duration: 0.22, ease: GPU_EASE }}
                        className={`relative w-full h-full ${
                          isShowingTwoPageSpread ? 'max-w-[1080px] max-h-[790px]' : ''
                        } p-1 sm:p-2 border rounded-[8px] sm:rounded-[10px] transition-colors ${styles.bookOuter}`}
                      >
                        <div
                          className={`relative w-full h-full border rounded-[6px] overflow-hidden flex ${styles.sheet}`}
                        >
                          {renderLeaf(
                            leftBlocks,
                            leftPageIdx,
                            leftLeafScrollRef,
                            isShowingTwoPageSpread ? 'left' : 'single'
                          )}

                          {isShowingTwoPageSpread && rightPageIdx !== null && (
                            <>
                              <div
                                aria-hidden="true"
                                className={`w-px shrink-0 ${styles.border} border-l`}
                              />
                              {renderLeaf(
                                rightBlocks,
                                rightPageIdx,
                                rightLeafScrollRef,
                                'right'
                              )}
                            </>
                          )}
                        </div>
                      </motion.div>
                    );
                  })()}
                </div>

                {/* Bottom Previous · Page / Total · Next Bar (matching screenshot layout in OpenPages UI) */}
                {!focusMode && (
                  <footer
                    className={`shrink-0 z-20 border-t pb-[env(safe-area-inset-bottom)] transition-colors ${styles.bar}`}
                  >
                    <div className="w-full max-w-[920px] mx-auto px-2.5 sm:px-6 h-[52px] sm:h-[56px] flex items-center justify-between gap-2 sm:gap-3">
                      <button
                        type="button"
                        disabled={!canGoPrev}
                        onClick={handlePrevPage}
                        aria-label="Previous page"
                        className={`h-9 px-2.5 sm:px-4 border text-[13px] font-semibold inline-flex items-center gap-1 sm:gap-1.5 disabled:opacity-35 disabled:cursor-default transition-colors cursor-pointer shrink-0 ${styles.button}`}
                      >
                        <ChevronLeft className="w-4 h-4" />
                        <span>Previous</span>
                      </button>

                      <form
                        onSubmit={handlePageInputSubmit}
                        className={`flex items-center gap-1.5 sm:gap-2 text-[12.5px] sm:text-[13px] font-medium tabular-nums ${styles.muted}`}
                      >
                        <BookOpen className="w-4 h-4 shrink-0 opacity-75 hidden sm:block" />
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
                          className={`w-11 sm:w-12 h-8 text-center border text-[16px] sm:text-[13px] font-semibold tabular-nums focus:outline-none ${styles.button}`}
                        />
                        <span>/ {totalPages}</span>
                      </form>

                      <button
                        type="button"
                        disabled={!canGoNext}
                        onClick={handleNextPage}
                        aria-label="Next page"
                        className={`h-9 px-2.5 sm:px-4 border text-[13px] font-semibold inline-flex items-center gap-1 sm:gap-1.5 disabled:opacity-35 disabled:cursor-default transition-colors cursor-pointer shrink-0 ${styles.button}`}
                      >
                        <span>Next</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </footer>
                )}
              </div>
            )
          ) : null}
        </div>

        {/* Desktop Right Side Box: OpenPages Reading Tools */}
        {!focusMode && toolsPanelOpen && (
          <aside
            aria-label="Reading tools"
            className={`hidden lg:flex flex-col w-[295px] xl:w-[315px] shrink-0 border-l transition-colors ${styles.panel}`}
          >
            {renderReadingToolsContent(false)}
          </aside>
        )}
      </main>
    </div>
  );
}
