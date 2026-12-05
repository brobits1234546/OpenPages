import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, type PanInfo } from 'motion/react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Bell,
  BookCopy,
  BookOpen,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Download,
  Flame,
  Globe,
  Home,
  LayoutGrid,
  List,
  LogOut,
  Moon,
  Search,
  Settings,
  Shuffle,
  Star,
  Sun,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  CATALOG_BOOKS,
  type BookCategory,
  type BookCoverId,
  type CatalogBook,
} from '../data/books';
import {
  fetchDashboardShelfBooks,
  fetchFeaturedSliderBooks,
  fetchRecommendedFeedPage,
  searchBooksApi,
  searchBooksPaginated,
  titleStartsWithLetter,
} from '../services/booksApi';
import {
  buildSearchFeedProfile,
  clearReaderSearchHistory,
  getReaderSearchHistory,
  recordReaderSearch,
  removeReaderSearch,
  subscribeReaderSearches,
  type ReaderSearchRecord,
} from '../services/searchFeedService';
import {
  clearAllReadingStates,
  getAllSavedReadingStates,
  prefetchBookForReader,
  removeReadingState,
  type SavedReadingState,
} from '../services/archiveReaderApi';
import {
  fetchMyProfile,
  fetchPublicReaderProfile,
  sendReadingReminderNow,
  syncDownloadCountToDb,
  syncUserPreferencesToDb,
  type ReaderProfileView,
  type UserEntitlements,
  type UserPreferencesPayload,
} from '../services/userApi';
import {
  getActiveDownloads,
  getDownloadedBooksMetadataSync,
  subscribeDownloads,
} from '../services/downloadService';
import {
  clearAllNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  removeNotification,
  subscribeNotifications,
  type AppNotification,
} from '../services/notificationsService';
import type { SignedInUser } from '../components/Header';
import { BookCoverArt } from '../components/BookCoverArt';
import { TiltBookCard } from '../components/TiltBookCard';
import { SidebarAudioPlayer } from '../components/SidebarAudioPlayer';
import { ReaderStatusView } from '../components/ReaderStatusView';
import { DownloadsView } from '../components/DownloadsView';
import { ProfileView } from '../components/ProfileView';
import { GlobalView } from '../components/GlobalView';
import { SettingsView } from '../components/SettingsView';
import type { ProUpgradeReason } from '../components/ProUpgradeModal';
import { SearchingDots } from '../components/SearchingDots';
import type { AudiobookPlayerController } from '../hooks/useAudiobookPlayer';
import { BookDetailPage } from './BookDetailPage';
import {
  isDarkDashboardTheme,
  normalizeDashboardTheme,
  type DashboardTheme,
} from '../constants/themes';

type SidebarSection =
  | 'home'
  | 'discover'
  | 'all-books'
  | 'categories'
  | 'trending'
  | 'my-library'
  | 'history'
  | 'status'
  | 'global'
  | 'profile'
  | 'downloads'
  | 'settings';

type ReaderFontPref = 'literata' | 'merriweather' | 'lora' | 'georgia';
type AlphabetOrder = 'asc' | 'desc';
type TrendingShelfTab = 'Popular' | 'Top Read' | 'New';

interface FeedEntry {
  feedKey: string;
  book: CatalogBook;
}

interface ReadingHistoryEntry {
  bookId: string;
  book: CatalogBook;
  state: SavedReadingState;
  progressPct: number;
}

interface DashboardPageProps {
  user: SignedInUser;
  entitlements: UserEntitlements;
  onEntitlementsChange: (next: UserEntitlements) => void;
  onOpenProUpgrade: (reason?: ProUpgradeReason) => void;
  savedIds: BookCoverId[];
  bookMap: Record<string, CatalogBook>;
  selectedBookId: BookCoverId | null;
  audioPlayer: AudiobookPlayerController;
  initialPreferences?: UserPreferencesPayload | null;
  initialSection?: SidebarSection;
  onConsumeInitialSection?: () => void;
  syncVersion?: number;
  isReaderOpen?: boolean;
  onSelectBook: (id: BookCoverId) => void;
  onCloseBook: () => void;
  onRegisterBooks: (books: CatalogBook[]) => void;
  onToggleSave: (id: BookCoverId) => void;
  onReadBook: (
    id: BookCoverId,
    initialMode?: 'text' | 'epub',
    translateLang?: string
  ) => void;
  onListenNow: (id: BookCoverId) => void;
  onAddToQueue: (book: CatalogBook) => void;
  onUpdateUserName?: (name: string) => void;
  onSignOut: () => void;
}

const SIDEBAR_ITEMS: {
  id: SidebarSection;
  label: string;
  shortLabel: string;
  icon: typeof Home;
}[] = [
  { id: 'home', label: 'Home', shortLabel: 'Home', icon: Home },
  { id: 'discover', label: 'Discover', shortLabel: 'Discover', icon: Compass },
  { id: 'all-books', label: 'All Books', shortLabel: 'Books', icon: BookCopy },
  { id: 'categories', label: 'Categories', shortLabel: 'Browse', icon: LayoutGrid },
  { id: 'trending', label: 'Trending', shortLabel: 'Trending', icon: Flame },
  { id: 'my-library', label: 'My Library', shortLabel: 'Library', icon: Bookmark },
  { id: 'history', label: 'Reading History', shortLabel: 'History', icon: Clock },
  { id: 'status', label: 'Status', shortLabel: 'Status', icon: Activity },
  { id: 'global', label: 'Global', shortLabel: 'Global', icon: Globe },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
];

const GENRE_OPTIONS: readonly ('All' | BookCategory)[] = [
  'All',
  'Business',
  'Psychology',
  'Productivity',
  'Classics',
];

const DISCOVER_PROMPTS = [
  'Behavioral Economics',
  'Stoic Philosophy',
  'Deep Work',
  'Design & Architecture',
  'World History',
  'Cognitive Psychology',
];

const READER_FONT_OPTIONS: { id: ReaderFontPref; label: string }[] = [
  { id: 'literata', label: 'Literata (Default)' },
  { id: 'merriweather', label: 'Merriweather' },
  { id: 'lora', label: 'Lora' },
  { id: 'georgia', label: 'Georgia' },
];

const CATEGORY_SHOWCASE: {
  id: string;
  label: string;
  subtitle: string;
  query: string;
  bookCategory?: BookCategory;
}[] = [
  {
    id: 'Fiction',
    label: 'Fiction',
    subtitle: 'Novels, contemporary stories, and literary fiction',
    query: 'subject:(fiction OR novels OR literature) language:eng',
  },
  {
    id: 'Non-Fiction',
    label: 'Non-Fiction',
    subtitle: 'Essays, journalism, culture, and true narratives',
    query: 'subject:(nonfiction OR essays OR journalism) language:eng',
  },
  {
    id: 'Science Fiction',
    label: 'Science Fiction',
    subtitle: 'Space exploration, futures, and speculative worlds',
    query: 'subject:("science fiction" OR sci-fi OR dystopian) language:eng',
  },
  {
    id: 'Fantasy',
    label: 'Fantasy',
    subtitle: 'Mythic realms, magic systems, and epic quests',
    query: 'subject:(fantasy OR magic OR mythology) language:eng',
  },
  {
    id: 'Mystery & Thriller',
    label: 'Mystery & Thriller',
    subtitle: 'Detective fiction, suspense, and crime investigations',
    query: 'subject:(mystery OR thriller OR detective OR suspense) language:eng',
  },
  {
    id: 'Romance',
    label: 'Romance',
    subtitle: 'Love stories, relationships, and emotional drama',
    query: 'subject:(romance OR "love stories") language:eng',
  },
  {
    id: 'Horror',
    label: 'Horror',
    subtitle: 'Gothic tales, supernatural dread, and dark fiction',
    query: 'subject:(horror OR gothic OR supernatural) language:eng',
  },
  {
    id: 'Adventure',
    label: 'Adventure',
    subtitle: 'Expeditions, survival, voyages, and action tales',
    query: 'subject:(adventure OR exploration OR voyages) language:eng',
  },
  {
    id: 'History',
    label: 'History',
    subtitle: 'World civilizations, turning points, and archival eras',
    query: 'subject:(history OR civilization OR historical) language:eng',
  },
  {
    id: 'Biography & Autobiography',
    label: 'Biography & Autobiography',
    subtitle: 'Memoirs, diaries, and portraits of notable lives',
    query: 'subject:(biography OR autobiography OR memoir) language:eng',
  },
  {
    id: 'Science & Technology',
    label: 'Science & Technology',
    subtitle: 'Physics, computing, engineering, and discovery',
    query: 'subject:(science OR technology OR physics OR computing) language:eng',
  },
  {
    id: 'Education & Textbooks',
    label: 'Education & Textbooks',
    subtitle: 'Academic guides, study manuals, and reference texts',
    query: 'subject:(education OR textbook OR mathematics OR study) language:eng',
  },
  {
    id: 'Business & Economics',
    label: 'Business & Economics',
    subtitle: 'Strategy, markets, leadership, and finance',
    query: 'subject:(business OR economics OR leadership OR finance) language:eng',
    bookCategory: 'Business',
  },
  {
    id: 'Philosophy',
    label: 'Philosophy',
    subtitle: 'Ethics, Stoicism, logic, and classical thought',
    query: 'subject:(philosophy OR ethics OR stoicism) language:eng',
    bookCategory: 'Classics',
  },
  {
    id: 'Psychology',
    label: 'Psychology',
    subtitle: 'Human behavior, cognition, and decision science',
    query: 'subject:(psychology OR "behavioral economics" OR cognition) language:eng',
    bookCategory: 'Psychology',
  },
  {
    id: 'Religion & Spirituality',
    label: 'Religion & Spirituality',
    subtitle: 'Sacred texts, theology, and contemplative traditions',
    query: 'subject:(religion OR spirituality OR theology OR mindfulness) language:eng',
  },
  {
    id: 'Poetry',
    label: 'Poetry',
    subtitle: 'Verse collections, classic sonnets, and modern poets',
    query: 'subject:(poetry OR poems OR verse) language:eng',
  },
  {
    id: 'Comics & Graphic Novels',
    label: 'Comics & Graphic Novels',
    subtitle: 'Illustrated storytelling, graphic memoirs, and comics',
    query: 'subject:("graphic novels" OR comics OR manga) language:eng',
  },
  {
    id: 'Self-Improvement',
    label: 'Self-Improvement',
    subtitle: 'Habits, deep focus, creativity, and personal growth',
    query: 'subject:("self-help" OR "personal growth" OR productivity OR habits) language:eng',
    bookCategory: 'Productivity',
  },
];

const TRENDING_TABS: { id: TrendingShelfTab; label: string }[] = [
  { id: 'Popular', label: 'Most Popular' },
  { id: 'Top Read', label: 'Highest Rated' },
  { id: 'New', label: 'New Arrivals' },
];

const ALPHABET_LETTERS = ['All', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')] as const;

const PREFS_STORAGE_KEY = 'openpages_reader_prefs_v1';
const THEME_STORAGE_KEY = 'openpages_dashboard_theme_v2';
const LEGACY_THEME_STORAGE_KEY = 'openpages_dashboard_theme_v1';
const SLIDER_AUTOPLAY_MS = 6000;
const GPU_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const FAST_SPRING = { type: 'spring' as const, stiffness: 380, damping: 32, mass: 0.7 };
const SPOTLIGHT_SLIDE_VARIANTS = {
  enter: (dir: number) => ({
    opacity: 0,
    x: dir * 64,
    scale: 0.975,
  }),
  center: {
    opacity: 1,
    x: 0,
    scale: 1,
  },
  exit: (dir: number) => ({
    opacity: 0,
    x: dir * -64,
    scale: 0.975,
    pointerEvents: 'none' as const,
  }),
};

function getGreetingPrefix(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function formatRelativeDay(timestamp: number): string {
  const diffMs = Date.now() - timestamp;
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 2) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

function loadDashboardTheme(): DashboardTheme {
  try {
    window.localStorage.removeItem(LEGACY_THEME_STORAGE_KEY);
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return normalizeDashboardTheme(raw);
  } catch {
    // Ignore storage error
  }
  return 'light';
}

function loadPrefs(): {
  fontScale: 'Standard' | 'Editorial' | 'Large';
  audioSpeed: '1.0x' | '1.25x' | '1.5x';
  dailyPageGoal: number;
  readerFont: ReaderFontPref;
} {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const rf = parsed.readerFont;
      const validRf: ReaderFontPref =
        rf === 'literata' || rf === 'merriweather' || rf === 'lora' || rf === 'georgia'
          ? rf
          : 'literata';
      return {
        fontScale: parsed.fontScale || 'Editorial',
        audioSpeed: parsed.audioSpeed || '1.0x',
        dailyPageGoal: Number(parsed.dailyPageGoal) || 25,
        readerFont: validRf,
      };
    }
  } catch {
    // Ignore storage error
  }
  return {
    fontScale: 'Editorial',
    audioSpeed: '1.0x',
    dailyPageGoal: 25,
    readerFont: 'literata',
  };
}

export function DashboardPage({
  user,
  entitlements,
  onEntitlementsChange,
  onOpenProUpgrade,
  savedIds,
  bookMap,
  selectedBookId,
  audioPlayer,
  initialPreferences,
  initialSection,
  onConsumeInitialSection,
  syncVersion = 0,
  isReaderOpen = false,
  onSelectBook,
  onCloseBook,
  onRegisterBooks,
  onToggleSave,
  onReadBook,
  onListenNow,
  onAddToQueue,
  onUpdateUserName,
  onSignOut,
}: DashboardPageProps) {
  const [dashTheme, setDashTheme] = useState<DashboardTheme>(
    () => initialPreferences?.dashTheme ?? loadDashboardTheme()
  );
  const [activeSection, setActiveSection] = useState<SidebarSection>(
    () => initialSection ?? 'home'
  );

  // Profile & Global Reader Inspection state
  const [myProfile, setMyProfile] = useState<ReaderProfileView | null>(null);
  const [myProfileLoading, setMyProfileLoading] = useState(false);
  const [myProfileError, setMyProfileError] = useState<string | null>(null);
  const [viewedReaderUsername, setViewedReaderUsername] = useState<string | null>(null);
  const [viewedReaderProfile, setViewedReaderProfile] = useState<ReaderProfileView | null>(null);
  const [viewedReaderLoading, setViewedReaderLoading] = useState(false);
  const [viewedReaderError, setViewedReaderError] = useState<string | null>(null);

  const loadMyProfile = useCallback(async (silent = false) => {
    if (!silent) {
      setMyProfileLoading(true);
      setMyProfileError(null);
    }
    try {
      const profile = await fetchMyProfile();
      setMyProfile(profile);
      setMyProfileError(null);
    } catch (err) {
      if (!silent) {
        setMyProfileError(
          err instanceof Error ? err.message : 'Could not load your profile.'
        );
      }
    } finally {
      if (!silent) setMyProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMyProfile(true);
  }, [loadMyProfile, entitlements.isPro]);

  useEffect(() => {
    if (activeSection === 'profile' && !viewedReaderUsername) {
      void loadMyProfile(Boolean(myProfile));
    }
  }, [activeSection, viewedReaderUsername, syncVersion, loadMyProfile]);

  const handleOpenReaderProfile = useCallback(
    (username: string) => {
      onCloseBook();
      const cleaned = username.trim().toLowerCase().replace(/^@+/, '');
      if (myProfile && cleaned === myProfile.username.toLowerCase()) {
        setViewedReaderUsername(null);
        setViewedReaderProfile(null);
        setViewedReaderError(null);
        setActiveSection('profile');
        void loadMyProfile(true);
        return;
      }

      setViewedReaderUsername(cleaned);
      setViewedReaderProfile(null);
      setViewedReaderError(null);
      setViewedReaderLoading(true);
      setActiveSection('profile');
      mobileScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      window.scrollTo({ top: 0, behavior: 'smooth' });

      fetchPublicReaderProfile(cleaned)
        .then((profile) => {
          setViewedReaderProfile(profile);
        })
        .catch((err) => {
          setViewedReaderError(
            err instanceof Error ? err.message : 'Could not load reader profile.'
          );
        })
        .finally(() => {
          setViewedReaderLoading(false);
        });
    },
    [myProfile, loadMyProfile, onCloseBook]
  );

  useEffect(() => {
    if (!initialSection) return;
    onCloseBook();
    setViewedReaderUsername(null);
    setActiveSection(initialSection);
    onConsumeInitialSection?.();
  }, [initialSection, onCloseBook, onConsumeInitialSection]);
  const [showWelcomeAlert, setShowWelcomeAlert] = useState(true);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifTab, setNotifTab] = useState<'all' | 'unread'>('all');
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [activeDownloadsCount, setActiveDownloadsCount] = useState<number>(
    () => getActiveDownloads().length
  );
  const notificationsRef = useRef<HTMLDivElement | null>(null);
  const lastSyncedDownloadCountRef = useRef<number>(-1);

  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(max-width: 767px)').matches
      : false
  );

  useEffect(() => {
    const unsubNotif = subscribeNotifications(setNotifications);
    const syncDl = () => {
      setActiveDownloadsCount(getActiveDownloads().length);
      const completedCount = getDownloadedBooksMetadataSync().length;
      if (completedCount > 0 && completedCount !== lastSyncedDownloadCountRef.current) {
        lastSyncedDownloadCountRef.current = completedCount;
        void syncDownloadCountToDb({ minCount: completedCount });
      }
    };
    syncDl();
    const unsubDl = subscribeDownloads(syncDl);
    return () => {
      unsubNotif();
      unsubDl();
    };
  }, []);

  useEffect(() => {
    if (!notificationsOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        notificationsRef.current &&
        !notificationsRef.current.contains(e.target as Node)
      ) {
        setNotificationsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotificationsOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [notificationsOpen]);

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((item) => !item.read).length,
    [notifications]
  );

  const displayedNotifications = useMemo(
    () =>
      notifTab === 'unread'
        ? notifications.filter((item) => !item.read)
        : notifications,
    [notifications, notifTab]
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 767px)');
    setIsMobileViewport(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setIsMobileViewport(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Auto-dismiss the welcome alert cleanly after a brief greeting
  useEffect(() => {
    if (!showWelcomeAlert) return;
    const timer = window.setTimeout(() => {
      setShowWelcomeAlert(false);
    }, 3600);
    return () => window.clearTimeout(timer);
  }, [showWelcomeAlert]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (isReaderOpen) {
      delete document.documentElement.dataset.dashTheme;
      return;
    }
    document.documentElement.dataset.dashTheme = dashTheme;
    return () => {
      delete document.documentElement.dataset.dashTheme;
    };
  }, [dashTheme, isReaderOpen]);

  const selectDashboardTheme = (nextTheme: DashboardTheme) => {
    setDashTheme(nextTheme);
    setSettingsSaved(false);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // Ignore storage error
    }
    persistPrefs(fontScale, readerFont, audioSpeed, dailyPageGoal, nextTheme);
  };

  // Home Featured Slider
  const [sliderBooks, setSliderBooks] = useState<CatalogBook[]>(() =>
    CATALOG_BOOKS.slice(0, 6)
  );
  const [activeSlide, setActiveSlide] = useState(0);
  const [slideDirection, setSlideDirection] = useState(1);
  const [sliderPaused, setSliderPaused] = useState(false);
  const [sliderShuffleSeed, setSliderShuffleSeed] = useState(0);
  const [sliderShuffling, setSliderShuffling] = useState(false);

  // Home Recommended Feed
  const [homeCategory, setHomeCategory] = useState<'All' | BookCategory>('All');
  const [feedEntries, setFeedEntries] = useState<FeedEntry[]>(() =>
    CATALOG_BOOKS.map((book, idx) => ({
      feedKey: `init-${book.id}-${idx}`,
      book,
    }))
  );
  const [feedLoading, setFeedLoading] = useState(false);
  const feedPageRef = useRef(1);
  const feedLoadingRef = useRef(false);
  const feedEntriesRef = useRef<FeedEntry[]>(feedEntries);
  feedEntriesRef.current = feedEntries;
  const feedRequestSeqRef = useRef(0);
  const feedSentinelRef = useRef<HTMLDivElement | null>(null);
  const [searchHistory, setSearchHistory] = useState<ReaderSearchRecord[]>(() =>
    getReaderSearchHistory(user.email.toLowerCase())
  );

  // Discover Page (Dedicated Search & Explore Page)
  const [discoverInput, setDiscoverInput] = useState('');
  const [debouncedDiscoverQuery, setDebouncedDiscoverQuery] = useState('');
  const [discoverResults, setDiscoverResults] = useState<CatalogBook[]>(CATALOG_BOOKS);
  const [discoverPage, setDiscoverPage] = useState(1);
  const [discoverHasMore, setDiscoverHasMore] = useState(true);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const isDiscoverSearching =
    discoverLoading ||
    (activeSection === 'discover' &&
      discoverInput.trim() !== debouncedDiscoverQuery);
  const [navSearchFocused, setNavSearchFocused] = useState(false);
  const discoverInputRef = useRef<HTMLInputElement | null>(null);
  const mobileScrollRef = useRef<HTMLDivElement | null>(null);

  // All Books Section state (A-Z mode)
  const [allBooksLetter, setAllBooksLetter] = useState<string>('All');
  const [allBooksOrder, setAllBooksOrder] = useState<AlphabetOrder>('asc');
  const [allBooksList, setAllBooksList] = useState<CatalogBook[]>(CATALOG_BOOKS);
  const [allBooksPage, setAllBooksPage] = useState(1);
  const [allBooksHasMore, setAllBooksHasMore] = useState(true);
  const [allBooksLoading, setAllBooksLoading] = useState(false);

  // Categories Section state
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('Fiction');
  const [categoryBooks, setCategoryBooks] = useState<CatalogBook[]>(CATALOG_BOOKS);
  const [categoryLoading, setCategoryLoading] = useState(false);
  const [categorySort, setCategorySort] = useState<'default' | 'rating' | 'newest' | 'title'>('default');
  const [categoryFilterQuery, setCategoryFilterQuery] = useState('');
  const [categoriesExpanded, setCategoriesExpanded] = useState(false);

  // Trending Section state
  const [trendingTab, setTrendingTab] = useState<TrendingShelfTab>('Popular');
  const [trendingBooks, setTrendingBooks] = useState<CatalogBook[]>(CATALOG_BOOKS);
  const [trendingLoading, setTrendingLoading] = useState(false);
  const [trendingCategoryFilter, setTrendingCategoryFilter] = useState<string>('All');

  // My Library Section state
  const [libraryQuery, setLibraryQuery] = useState('');
  const [libraryCategory, setLibraryCategory] = useState<string>('All');
  const [librarySort, setLibrarySort] = useState<'recent' | 'title' | 'author' | 'progress'>('recent');
  const [libraryViewMode, setLibraryViewMode] = useState<'grid' | 'list'>('grid');

  // Reading History Section state & refresh tick
  const [historyVersion, setHistoryVersion] = useState(0);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'in-progress' | 'completed'>('all');
  const [historyQuery, setHistoryQuery] = useState('');
  const [historySort, setHistorySort] = useState<'recent' | 'progress' | 'title'>('recent');
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);

  // Reader Preferences (Settings)
  const initialPrefs = useMemo(() => loadPrefs(), []);
  const [fontScale, setFontScale] = useState<'Standard' | 'Editorial' | 'Large'>(
    initialPrefs.fontScale
  );
  const [readerFont, setReaderFont] = useState<ReaderFontPref>(initialPrefs.readerFont);
  const [audioSpeed, setAudioSpeed] = useState<'1.0x' | '1.25x' | '1.5x'>(
    initialPrefs.audioSpeed
  );
  const [dailyPageGoal, setDailyPageGoal] = useState(initialPrefs.dailyPageGoal);
  const [readingRemindersEnabled, setReadingRemindersEnabled] = useState<boolean>(
    () => initialPreferences?.readingRemindersEnabled ?? true
  );
  const [sendingReminderNow, setSendingReminderNow] = useState(false);
  const [reminderFeedback, setReminderFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [settingsSaved, setSettingsSaved] = useState(false);

  // Sync preferences hydrated from database when available
  useEffect(() => {
    if (!initialPreferences) return;
    setDashTheme(initialPreferences.dashTheme);
    setFontScale(initialPreferences.fontScale);
    setReaderFont(initialPreferences.readerFont);
    setAudioSpeed(initialPreferences.audioSpeed);
    setDailyPageGoal(initialPreferences.dailyPageGoal);
    if (typeof initialPreferences.readingRemindersEnabled === 'boolean') {
      setReadingRemindersEnabled(initialPreferences.readingRemindersEnabled);
    }
    try {
      window.localStorage.setItem(
        PREFS_STORAGE_KEY,
        JSON.stringify({
          fontScale: initialPreferences.fontScale,
          readerFont: initialPreferences.readerFont,
          audioSpeed: initialPreferences.audioSpeed,
          dailyPageGoal: initialPreferences.dailyPageGoal,
        })
      );
    } catch {
      // Ignore storage errors
    }
  }, [initialPreferences]);

  // Hover prefetch deduplication cache so books open fast on click
  const prefetchedBookIdsRef = useRef<Set<string>>(new Set());
  const warmBookForReader = useCallback((book: CatalogBook) => {
    if (prefetchedBookIdsRef.current.has(book.id)) return;
    prefetchedBookIdsRef.current.add(book.id);
    prefetchBookForReader(book.title, book.author, book.id, book.iaIds);
  }, []);

  const firstName = useMemo(() => {
    const trimmed = user.name.trim();
    return trimmed.split(/\s+/)[0] || 'Reader';
  }, [user.name]);

  // Real Reading History / Continue Reading list built from persisted reader state
  const readingHistoryItems = useMemo<ReadingHistoryEntry[]>(() => {
    void historyVersion;
    void syncVersion;
    const rawMap = getAllSavedReadingStates();
    const entries: ReadingHistoryEntry[] = [];
    for (const [bookId, state] of Object.entries(rawMap)) {
      if (!state || state.totalPages <= 1) continue;
      const mappedBook: CatalogBook | undefined =
        bookMap[bookId] ||
        (state.title && state.author
          ? {
              id: bookId,
              title: state.title,
              author: state.author,
              coverUrl: state.coverUrl,
              accentHex: state.accentHex || '#141414',
              category: 'Classics',
              year: 2020,
              pages: state.totalPages,
              audioDuration: '5h 00m',
              accessLabel: 'Open',
              formats: ['eBook'],
              synopsis: '',
              excerpt: '',
            }
          : undefined);
      if (!mappedBook) continue;
      const pct = Math.min(
        100,
        Math.max(1, Math.round(((state.pageIndex + 1) / state.totalPages) * 100))
      );
      entries.push({
        bookId,
        book: mappedBook,
        state,
        progressPct: pct,
      });
    }
    return entries.sort((a, b) => b.state.updatedAt - a.state.updatedAt);
  }, [bookMap, activeSection, historyVersion, syncVersion]);

  const continueReadingItems = useMemo(
    () => readingHistoryItems.slice(0, 3),
    [readingHistoryItems]
  );

  // Subscribe to per-reader search history so Home slider & feed stay synced live
  useEffect(() => {
    return subscribeReaderSearches(user.email.toLowerCase(), setSearchHistory);
  }, [user.email.toLowerCase()]);

  // Clicking any book opens the full Book Detail page (and enriches search feed if opened from search)
  const savedMobileScrollTopRef = useRef(0);
  const prevSelectedBookRef = useRef<BookCoverId | null>(selectedBookId);

  const handleOpenBookDetail = useCallback(
    (book: CatalogBook) => {
      if (!selectedBookId) {
        savedMobileScrollTopRef.current = mobileScrollRef.current?.scrollTop ?? 0;
      }
      const activeQuery = (debouncedDiscoverQuery || discoverInput).trim();
      if (activeSection === 'discover' && activeQuery.length >= 2) {
        recordReaderSearch(user.email.toLowerCase(), activeQuery, [book]);
      }
      onRegisterBooks([book]);
      onSelectBook(book.id);
    },
    [
      selectedBookId,
      activeSection,
      debouncedDiscoverQuery,
      discoverInput,
      onRegisterBooks,
      onSelectBook,
      user.email.toLowerCase(),
    ]
  );

  const selectedBook = selectedBookId ? bookMap[selectedBookId] ?? null : null;

  const savedBooksForProfile = useMemo(
    () =>
      savedIds
        .map((id) => bookMap[id])
        .filter((b): b is CatalogBook => Boolean(b)),
    [savedIds, bookMap]
  );

  const searchProfile = useMemo(
    () =>
      buildSearchFeedProfile(
        searchHistory,
        savedBooksForProfile,
        readingHistoryItems.map((entry) => entry.book)
      ),
    [searchHistory, savedBooksForProfile, readingHistoryItems]
  );
  const searchProfileRef = useRef(searchProfile);
  searchProfileRef.current = searchProfile;

  const searchSignature = useMemo(
    () =>
      searchHistory
        .slice(0, 6)
        .map(
          (item) =>
            `${item.normalized}:${item.count}:${item.lastSearchedAt}:${item.subjects
              .slice(0, 3)
              .join(',')}`
        )
        .join('|'),
    [searchHistory]
  );

  const activeSearchTerms = useMemo(
    () => searchHistory.slice(0, 4),
    [searchHistory]
  );

  // Load randomized featured books for the Home spotlight slider
  useEffect(() => {
    const controller = new AbortController();
    setSliderShuffling(true);
    fetchFeaturedSliderBooks(controller.signal).then((books) => {
      if (controller.signal.aborted) return;
      setSliderShuffling(false);
      if (books.length === 0) return;
      setSliderBooks(books);
      setSlideDirection(1);
      setActiveSlide(0);
      onRegisterBooks(books);
    });
    return () => controller.abort();
  }, [onRegisterBooks, syncVersion, sliderShuffleSeed]);

  // Auto-advance Home slider
  useEffect(() => {
    if (isReaderOpen || activeSection !== 'home' || sliderPaused || sliderBooks.length <= 1) {
      return;
    }
    const interval = window.setInterval(() => {
      setSlideDirection(1);
      setActiveSlide((prev) => (prev + 1) % sliderBooks.length);
    }, SLIDER_AUTOPLAY_MS);
    return () => window.clearInterval(interval);
  }, [isReaderOpen, activeSection, sliderPaused, sliderBooks.length]);

  const goToSlide = useCallback(
    (nextIdx: number, direction: number) => {
      if (sliderBooks.length === 0) return;
      setSlideDirection(direction);
      setActiveSlide((nextIdx + sliderBooks.length) % sliderBooks.length);
    },
    [sliderBooks.length]
  );

  const handleSliderDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo
  ) => {
    if (info.offset.x < -45 || info.velocity.x < -300) {
      goToSlide(activeSlide + 1, 1);
    } else if (info.offset.x > 45 || info.velocity.x > 300) {
      goToSlide(activeSlide - 1, -1);
    }
  };

  // Load next page for Home Feed System (search-driven + category-aware)
  const loadNextFeedBatch = useCallback(
    async (replaceInitial = false, categoryOverride?: 'All' | BookCategory) => {
      const targetCat = categoryOverride ?? homeCategory;
      if (feedLoadingRef.current && !replaceInitial) return;
      feedLoadingRef.current = true;
      setFeedLoading(true);

      const requestSeq = ++feedRequestSeqRef.current;
      const pageToFetch = replaceInitial ? 1 : feedPageRef.current;
      const excludeIds = replaceInitial
        ? []
        : feedEntriesRef.current.slice(-36).map((e) => e.book.id);

      try {
        const books = await fetchRecommendedFeedPage(pageToFetch, 12, undefined, {
          category: targetCat,
          profile: searchProfileRef.current,
          excludeIds,
        });

        if (requestSeq !== feedRequestSeqRef.current) return;

        if (books.length > 0) {
          onRegisterBooks(books);
          setFeedEntries((prev) => {
            const batchEntries: FeedEntry[] = books.map((book, idx) => ({
              feedKey: `${targetCat}-p${pageToFetch}-${searchProfileRef.current.queries[0] || 'all'}-${book.id}-${idx}`,
              book,
            }));
            if (replaceInitial) {
              return batchEntries;
            }
            const seenInRecent = new Set(prev.slice(-36).map((e) => e.book.id));
            const fresh = batchEntries.filter((e) => !seenInRecent.has(e.book.id));
            return [...prev, ...(fresh.length > 0 ? fresh : batchEntries)];
          });
          feedPageRef.current = pageToFetch + 1;
        }
      } finally {
        if (requestSeq === feedRequestSeqRef.current) {
          feedLoadingRef.current = false;
          setFeedLoading(false);
        }
      }
    },
    [homeCategory, onRegisterBooks]
  );

  // Refresh the Home feed on mount and whenever reader searches change
  useEffect(() => {
    feedPageRef.current = 1;
    void loadNextFeedBatch(true, homeCategory);
  }, [searchSignature, syncVersion, homeCategory, loadNextFeedBatch]);

  const handleSelectHomeCategory = (category: 'All' | BookCategory) => {
    setHomeCategory(category);
    feedPageRef.current = 1;
  };

  // Infinite scroll sentinel for Home feed
  useEffect(() => {
    if (activeSection !== 'home') return;
    const sentinel = feedSentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadNextFeedBatch(false);
        }
      },
      { rootMargin: '420px 0px' }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [activeSection, loadNextFeedBatch]);

  // Debounce Discover search input
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedDiscoverQuery(discoverInput.trim());
    }, 240);
    return () => window.clearTimeout(timer);
  }, [discoverInput]);

  // Execute search on Discover page and feed results into reader search profile
  useEffect(() => {
    if (activeSection !== 'discover') return;
    const controller = new AbortController();
    setDiscoverLoading(true);
    setDiscoverPage(1);

    searchBooksPaginated(
      debouncedDiscoverQuery,
      {
        category: 'All',
        sort: 'relevance',
        page: 1,
        limit: 16,
      },
      controller.signal
    ).then((res) => {
      if (controller.signal.aborted) return;
      setDiscoverResults(res.books);
      setDiscoverHasMore(res.hasMore);
      setDiscoverLoading(false);
      if (res.books.length > 0) {
        onRegisterBooks(res.books);
      }
      if (debouncedDiscoverQuery.length >= 2 && res.books.length > 0) {
        recordReaderSearch(user.email.toLowerCase(), debouncedDiscoverQuery, res.books);
      }
    });

    return () => controller.abort();
  }, [
    activeSection,
    debouncedDiscoverQuery,
    onRegisterBooks,
    user.email.toLowerCase(),
  ]);

  const loadMoreDiscoverResults = async () => {
    if (discoverLoading || !discoverHasMore) return;
    setDiscoverLoading(true);
    const nextPage = discoverPage + 1;
    const res = await searchBooksPaginated(debouncedDiscoverQuery, {
      category: 'All',
      sort: 'relevance',
      page: nextPage,
      limit: 16,
    });
    if (res.books.length > 0) {
      onRegisterBooks(res.books);
      setDiscoverResults((prev) => {
        const existing = new Set(prev.map((b) => b.id));
        const unique = res.books.filter((b) => !existing.has(b.id));
        return [...prev, ...unique];
      });
      setDiscoverPage(nextPage);
    }
    setDiscoverHasMore(res.hasMore);
    setDiscoverLoading(false);
  };

  // Load All Books when activeSection === 'all-books' (A-Z mode)
  useEffect(() => {
    if (activeSection !== 'all-books') return;
    const controller = new AbortController();
    setAllBooksLoading(true);
    setAllBooksPage(1);
    setAllBooksList([]);

    searchBooksPaginated(
      '',
      {
        category: 'All',
        letter: allBooksLetter === 'All' ? undefined : allBooksLetter,
        page: 1,
        limit: 24,
      },
      controller.signal
    ).then((res) => {
      if (controller.signal.aborted) return;
      const fallback =
        allBooksLetter === 'All'
          ? CATALOG_BOOKS
          : CATALOG_BOOKS.filter((b) =>
              titleStartsWithLetter(b.title, allBooksLetter)
            );
      setAllBooksList(res.books.length > 0 ? res.books : fallback);
      setAllBooksHasMore(res.hasMore);
      setAllBooksLoading(false);
      if (res.books.length > 0) onRegisterBooks(res.books);
    });

    return () => controller.abort();
  }, [activeSection, allBooksLetter, onRegisterBooks]);

  const sortedAllBooks = useMemo(() => {
    const base =
      allBooksLetter !== 'All'
        ? allBooksList.filter((b) =>
            titleStartsWithLetter(b.title, allBooksLetter)
          )
        : allBooksList;

    return [...base].sort((a, b) => {
      const cmp = a.title.localeCompare(b.title, undefined, {
        sensitivity: 'base',
      });
      return allBooksOrder === 'asc' ? cmp : -cmp;
    });
  }, [allBooksList, allBooksLetter, allBooksOrder]);

  const loadMoreAllBooks = async () => {
    if (allBooksLoading || !allBooksHasMore) return;
    setAllBooksLoading(true);
    const nextPage = allBooksPage + 1;
    const res = await searchBooksPaginated('', {
      category: 'All',
      letter: allBooksLetter === 'All' ? undefined : allBooksLetter,
      page: nextPage,
      limit: 24,
    });
    if (res.books.length > 0) {
      onRegisterBooks(res.books);
      setAllBooksList((prev) => {
        const seen = new Set(prev.map((b) => b.id));
        return [...prev, ...res.books.filter((b) => !seen.has(b.id))];
      });
      setAllBooksPage(nextPage);
    }
    setAllBooksHasMore(res.hasMore);
    setAllBooksLoading(false);
  };

  // Load Categories view when activeSection === 'categories'
  useEffect(() => {
    if (activeSection !== 'categories') return;
    const catInfo =
      CATEGORY_SHOWCASE.find((c) => c.id === selectedCategoryId) ??
      CATEGORY_SHOWCASE[0];
    const controller = new AbortController();
    setCategoryLoading(true);
    setCategoryBooks([]);

    const fetchPromise = searchBooksApi(
      catInfo.query,
      16,
      controller.signal,
      'rating'
    );

    fetchPromise.then((books) => {
      if (controller.signal.aborted) return;
      if (books.length > 0) {
        setCategoryBooks(books);
        onRegisterBooks(books);
      } else {
        setCategoryBooks(CATALOG_BOOKS);
      }
      setCategoryLoading(false);
    });

    return () => controller.abort();
  }, [activeSection, selectedCategoryId, onRegisterBooks]);

  // Load Trending view when activeSection === 'trending'
  useEffect(() => {
    if (activeSection !== 'trending') return;
    const controller = new AbortController();
    setTrendingLoading(true);

    fetchDashboardShelfBooks(trendingTab, 16, controller.signal).then((books) => {
      if (controller.signal.aborted) return;
      setTrendingBooks(books.length > 0 ? books : CATALOG_BOOKS);
      setTrendingLoading(false);
      if (books.length > 0) onRegisterBooks(books);
    });

    return () => controller.abort();
  }, [activeSection, trendingTab, onRegisterBooks]);

  // Global "/" shortcut routes to Discover page & focuses its input
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if (isReaderOpen) return;
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (e.key === '/' && !isInput) {
        e.preventDefault();
        setActiveSection('discover');
        window.setTimeout(() => {
          discoverInputRef.current?.focus();
        }, 60);
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, [isReaderOpen]);

  const savedBooks = useMemo(
    () =>
      savedIds
        .map((id) => bookMap[id])
        .filter((b): b is CatalogBook => Boolean(b)),
    [savedIds, bookMap]
  );

  const readingProgressByBookId = useMemo(() => {
    const map = new Map<string, ReadingHistoryEntry>();
    for (const entry of readingHistoryItems) {
      map.set(entry.bookId, entry);
    }
    return map;
  }, [readingHistoryItems]);

  const activeCategoryMeta = useMemo(
    () =>
      CATEGORY_SHOWCASE.find((c) => c.id === selectedCategoryId) ??
      CATEGORY_SHOWCASE[0],
    [selectedCategoryId]
  );

  const filteredCategoryBooks = useMemo(() => {
    const q = categoryFilterQuery.trim().toLowerCase();
    const filtered = q
      ? categoryBooks.filter(
          (b) =>
            b.title.toLowerCase().includes(q) ||
            b.author.toLowerCase().includes(q)
        )
      : categoryBooks;
    if (categorySort === 'rating') {
      return [...filtered].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    }
    if (categorySort === 'newest') {
      return [...filtered].sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
    }
    if (categorySort === 'title') {
      return [...filtered].sort((a, b) =>
        a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })
      );
    }
    return filtered;
  }, [categoryBooks, categoryFilterQuery, categorySort]);

  const trendingAvailableCategories = useMemo(() => {
    const seen = new Set<string>();
    for (const b of trendingBooks) {
      if (b.category) seen.add(b.category);
    }
    return ['All', ...Array.from(seen)];
  }, [trendingBooks]);

  const filteredTrendingBooks = useMemo(() => {
    if (trendingCategoryFilter === 'All') return trendingBooks;
    return trendingBooks.filter((b) => b.category === trendingCategoryFilter);
  }, [trendingBooks, trendingCategoryFilter]);

  useEffect(() => {
    setTrendingCategoryFilter('All');
  }, [trendingTab]);

  const libraryCategories = useMemo(() => {
    const seen = new Set<string>();
    for (const b of savedBooks) {
      if (b.category) seen.add(b.category);
    }
    return ['All', ...Array.from(seen)];
  }, [savedBooks]);

  const filteredLibraryBooks = useMemo(() => {
    const q = libraryQuery.trim().toLowerCase();
    const filtered = savedBooks.filter((b) => {
      if (libraryCategory !== 'All' && b.category !== libraryCategory) return false;
      if (
        q &&
        !b.title.toLowerCase().includes(q) &&
        !b.author.toLowerCase().includes(q) &&
        !b.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    if (librarySort === 'title') {
      return [...filtered].sort((a, b) =>
        a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })
      );
    }
    if (librarySort === 'author') {
      return [...filtered].sort((a, b) =>
        a.author.localeCompare(b.author, undefined, { sensitivity: 'base' })
      );
    }
    if (librarySort === 'progress') {
      return [...filtered].sort((a, b) => {
        const pa = readingProgressByBookId.get(a.id)?.progressPct ?? -1;
        const pb = readingProgressByBookId.get(b.id)?.progressPct ?? -1;
        return pb - pa;
      });
    }
    return filtered;
  }, [savedBooks, libraryQuery, libraryCategory, librarySort, readingProgressByBookId]);

  const libraryProgressSummary = useMemo(() => {
    let inProgress = 0;
    let completed = 0;
    for (const b of savedBooks) {
      const entry = readingProgressByBookId.get(b.id);
      if (!entry) continue;
      if (entry.progressPct >= 100) completed += 1;
      else inProgress += 1;
    }
    return { inProgress, completed };
  }, [savedBooks, readingProgressByBookId]);

  const historySummary = useMemo(() => {
    let inProgress = 0;
    let completed = 0;
    let totalPagesRead = 0;
    for (const entry of readingHistoryItems) {
      totalPagesRead += entry.state.pageIndex + 1;
      if (entry.progressPct >= 100) completed += 1;
      else inProgress += 1;
    }
    return { inProgress, completed, totalPagesRead };
  }, [readingHistoryItems]);

  const filteredHistoryItems = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    const filtered = readingHistoryItems.filter((entry) => {
      if (historyFilter === 'in-progress' && entry.progressPct >= 100) return false;
      if (historyFilter === 'completed' && entry.progressPct < 100) return false;
      if (
        q &&
        !entry.book.title.toLowerCase().includes(q) &&
        !entry.book.author.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
    if (historySort === 'progress') {
      return [...filtered].sort((a, b) => b.progressPct - a.progressPct);
    }
    if (historySort === 'title') {
      return [...filtered].sort((a, b) =>
        a.book.title.localeCompare(b.book.title, undefined, { sensitivity: 'base' })
      );
    }
    return filtered;
  }, [readingHistoryItems, historyFilter, historyQuery, historySort]);

  useEffect(() => {
    const prevSelected = prevSelectedBookRef.current;
    prevSelectedBookRef.current = selectedBookId;

    if (prevSelected && !selectedBookId) {
      mobileScrollRef.current?.scrollTo({
        top: savedMobileScrollTopRef.current,
        behavior: 'auto',
      });
      return;
    }

    mobileScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeSection, selectedBookId]);

  const selectSection = (section: SidebarSection) => {
    onCloseBook();
    if (section !== 'profile') {
      setViewedReaderUsername(null);
      setViewedReaderProfile(null);
      setViewedReaderError(null);
    }
    setActiveSection(section);
    mobileScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (section === 'discover') {
      window.setTimeout(() => discoverInputRef.current?.focus(), 80);
    }
  };

  const savedToastTimerRef = useRef<number | null>(null);
  const triggerSavedToast = useCallback(() => {
    setSettingsSaved(true);
    if (savedToastTimerRef.current) {
      window.clearTimeout(savedToastTimerRef.current);
    }
    savedToastTimerRef.current = window.setTimeout(() => {
      setSettingsSaved(false);
    }, 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (savedToastTimerRef.current) {
        window.clearTimeout(savedToastTimerRef.current);
      }
    };
  }, []);

  const persistPrefs = (
    nextScale: 'Standard' | 'Editorial' | 'Large',
    nextFont: ReaderFontPref,
    nextSpeed: '1.0x' | '1.25x' | '1.5x',
    nextGoal: number,
    nextTheme: DashboardTheme = dashTheme,
    nextReminders: boolean = readingRemindersEnabled
  ) => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
      window.localStorage.setItem(
        PREFS_STORAGE_KEY,
        JSON.stringify({
          fontScale: nextScale,
          readerFont: nextFont,
          audioSpeed: nextSpeed,
          dailyPageGoal: nextGoal,
        })
      );
    } catch {
      // Ignore storage error
    }
    void syncUserPreferencesToDb({
      dashTheme: nextTheme,
      readerFont: nextFont,
      fontScale: nextScale,
      audioSpeed: nextSpeed,
      dailyPageGoal: nextGoal,
      readingRemindersEnabled: nextReminders,
    });
    triggerSavedToast();
  };

  const handleSendReminderTest = async () => {
    setSendingReminderNow(true);
    setReminderFeedback(null);
    try {
      const res = await sendReadingReminderNow();
      setReminderFeedback({
        type: 'success',
        text: `Reminder sent to ${res.sentTo} (${res.bookCount} unfinished ${
          res.bookCount === 1 ? 'book' : 'books'
        }).`,
      });
    } catch (err) {
      setReminderFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to send reminder email right now.',
      });
    } finally {
      setSendingReminderNow(false);
    }
  };

  const totalSlides = sliderBooks.length;
  const currentSliderBook = sliderBooks[activeSlide] ?? sliderBooks[0];
  const prevSliderBook =
    totalSlides > 1
      ? sliderBooks[(activeSlide - 1 + totalSlides) % totalSlides]
      : null;
  const nextSliderBook =
    totalSlides > 1 ? sliderBooks[(activeSlide + 1) % totalSlides] : null;

  // Reusable Big-Cover Portrait Card (Clicking opens Book Detail Page)
  const renderBookGridCard = (
    book: CatalogBook,
    key: string,
    index: number,
    rankBadge?: number
  ) => {
    const isSaved = savedIds.includes(book.id);
    const cardContent = (
      <>
        <div className="relative">
          <TiltBookCard
            ariaLabel={`Inspect ${book.title} by ${book.author}`}
            onClick={() => handleOpenBookDetail(book)}
            tiltIntensity={6}
            className="w-full aspect-[0.68]"
          >
            <BookCoverArt
              id={book.id}
              coverUrl={book.coverUrl}
              title={book.title}
              author={book.author}
              accentHex={book.accentHex}
            />
          </TiltBookCard>

          {typeof rankBadge === 'number' && (
            <div className="pointer-events-none absolute top-2.5 left-2.5 z-20 px-2 py-0.5 rounded bg-[#141414]/90 dark:bg-black/85 text-[#F5F2EE] text-[11px] font-mono font-bold tabular-nums tracking-tight border border-white/10">
              #{String(rankBadge).padStart(2, '0')}
            </div>
          )}

          {/* Mobile Quick Save Button on Cover Corner */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSave(book.id);
            }}
            aria-label={
              isSaved
                ? `Remove ${book.title} from My Library`
                : `Add ${book.title} to My Library`
            }
            className={`sm:hidden absolute top-2 right-2 z-20 w-7 h-7 rounded-lg inline-flex items-center justify-center shadow-sm transition-colors cursor-pointer ${
              isSaved
                ? 'bg-[#F7E300] text-[#141414]'
                : 'bg-[#141414]/75 text-white'
            }`}
          >
            <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-current' : ''}`} />
          </button>

          {/* Hover Quick Actions Overlay (Desktop) */}
          <div className="hidden sm:flex opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-150 absolute bottom-2.5 inset-x-2.5 z-20 items-center justify-between gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleOpenBookDetail(book);
              }}
              aria-label={`View details for ${book.title}`}
              className="h-8 px-3 rounded-lg bg-[#141414]/95 dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] hover:bg-[#00A9B5] dark:hover:bg-[#00A9B5] dark:hover:text-white text-[11.5px] font-semibold inline-flex items-center gap-1.5 shadow-md transition-colors cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Details</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleSave(book.id);
              }}
              aria-label={
                isSaved
                  ? `Remove ${book.title} from My Library`
                  : `Add ${book.title} to My Library`
              }
              className={`w-8 h-8 rounded-lg inline-flex items-center justify-center shadow-md transition-colors cursor-pointer ${
                isSaved
                  ? 'bg-[#F7E300] text-[#141414]'
                  : 'bg-white/95 dark:bg-[#1E2129]/95 text-[#141414] dark:text-[#F3F4F6] hover:bg-[#141414] hover:text-[#F5F2EE] dark:hover:bg-[#00A9B5]'
              }`}
            >
              <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-current' : ''}`} />
            </button>
          </div>
        </div>

        {/* Clean Unboxed Book Metadata Below Cover */}
        <div className="mt-2.5 sm:mt-3 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] sm:text-[11.5px] text-[#5A5651] dark:text-[#9CA3AF] tabular-nums truncate">
            <span>{book.category}</span>
            <span aria-hidden="true">·</span>
            <span>{book.year}</span>
            {book.rating && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-0.5 font-semibold text-[#141414] dark:text-[#F3F4F6]">
                  <Star className="w-3 h-3 fill-current" />
                  {book.rating}
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => handleOpenBookDetail(book)}
            className="block text-left font-display font-bold text-[14px] sm:text-[15.5px] leading-[1.28] text-[#141414] dark:text-[#F5F5F4] group-hover:underline underline-offset-3 line-clamp-2 cursor-pointer"
            title={book.title}
          >
            {book.title}
          </button>

          <div className="text-[12px] sm:text-[13px] text-[#55514C] dark:text-[#9CA3AF] truncate">
            {book.author}
          </div>
        </div>
      </>
    );

    if (isMobileViewport) {
      return (
        <article key={key} className="group flex flex-col">
          {cardContent}
        </article>
      );
    }

    return (
      <motion.article
        key={key}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: 0.2,
          delay: Math.min((index % 8) * 0.015, 0.1),
          ease: GPU_EASE,
        }}
        onMouseEnter={() => warmBookForReader(book)}
        className="group flex flex-col transform-gpu will-change-[transform,opacity]"
      >
        {cardContent}
      </motion.article>
    );
  };

  // Compact Mini Boxed Card for All Books A-Z Index
  const renderMiniBoxCard = (book: CatalogBook, key: string, index: number) => {
    const isSaved = savedIds.includes(book.id);
    const boxInner = (
      <>
        <div className="relative w-full aspect-[0.68] rounded-md overflow-hidden shadow-sm">
          <BookCoverArt
            id={book.id}
            coverUrl={book.coverUrl}
            title={book.title}
            author={book.author}
            accentHex={book.accentHex}
          />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSave(book.id);
            }}
            aria-label={
              isSaved
                ? `Remove ${book.title} from My Library`
                : `Add ${book.title} to My Library`
            }
            className={`absolute top-1.5 right-1.5 z-10 w-6 h-6 rounded-md inline-flex items-center justify-center transition-opacity cursor-pointer shadow-sm ${
              isSaved
                ? 'bg-[#F7E300] text-[#141414] opacity-100'
                : 'bg-[#141414]/80 text-white opacity-0 group-hover:opacity-100 hover:bg-[#00A9B5]'
            }`}
          >
            <Bookmark className={`w-3 h-3 ${isSaved ? 'fill-current' : ''}`} />
          </button>
        </div>

        <div className="mt-2.5 flex-1 flex flex-col justify-between gap-1 min-w-0">
          <div className="space-y-0.5 min-w-0">
            <h3
              className="font-display font-bold text-[12.5px] leading-[1.24] text-[#141414] dark:text-[#F5F5F4] group-hover:text-[#008C96] dark:group-hover:text-[#00A9B5] line-clamp-2 transition-colors"
              title={book.title}
            >
              {book.title}
            </h3>
            <p className="text-[11px] text-[#55514C] dark:text-[#9CA3AF] truncate">
              {book.author}
            </p>
          </div>
          <div className="pt-1 flex items-center justify-between text-[10.5px] text-[#6A655F] dark:text-[#6B7280] tabular-nums">
            <span className="truncate">{book.category}</span>
            <span>{book.year}</span>
          </div>
        </div>
      </>
    );

    if (isMobileViewport) {
      return (
        <article
          key={key}
          onClick={() => handleOpenBookDetail(book)}
          className="group relative rounded-xl border border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2]/80 dark:bg-[#15171D] active:scale-[0.985] p-2.5 flex flex-col cursor-pointer transition-transform"
        >
          {boxInner}
        </article>
      );
    }

    return (
      <motion.article
        key={key}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: 0.18,
          delay: Math.min((index % 12) * 0.012, 0.1),
          ease: GPU_EASE,
        }}
        onMouseEnter={() => warmBookForReader(book)}
        onClick={() => handleOpenBookDetail(book)}
        className="group relative rounded-xl border border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2]/80 dark:bg-[#15171D] hover:border-[#141414]/45 dark:hover:border-[#00A9B5]/65 p-2.5 flex flex-col cursor-pointer transition-colors transform-gpu"
      >
        {boxInner}
      </motion.article>
    );
  };

  const isDarkTheme = isDarkDashboardTheme(dashTheme);

  return (
    <div
      data-dash-theme={dashTheme}
      className={`${
        isDarkTheme ? 'dark' : ''
      } min-h-dvh transition-colors duration-200`}
    >
      <div className="fixed inset-0 z-20 flex flex-col overflow-hidden bg-[#DFD9D3] dark:bg-[#0D0E11] text-[#141414] dark:text-[#F3F4F6] transition-colors duration-200 lg:static lg:inset-auto lg:z-auto lg:block lg:min-h-screen lg:overflow-visible">
        {/* Dashboard Navbar with Centered Search Bar */}
        <header className="shrink-0 z-30 bg-[#DFD9D3]/98 lg:sticky lg:top-0 lg:bg-[#DFD9D3]/92 dark:bg-[#0D0E11]/98 lg:dark:bg-[#0D0E11]/92 lg:backdrop-blur-md border-b border-[#141414]/10 dark:border-white/8 pt-[env(safe-area-inset-top)]">
          <div className="w-full px-4 sm:px-7 lg:px-10 h-[56px] lg:h-[62px] flex items-center justify-between gap-3 sm:gap-5">
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => selectSection('home')}
                className="inline-flex items-baseline font-display font-black text-[22px] sm:text-[25px] tracking-[-0.045em] text-[#141414] dark:text-[#F5F5F4] whitespace-nowrap cursor-pointer"
              >
                <span>OpenPages</span>
                <span>.</span>
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const q = discoverInput.trim();
                onCloseBook();
                setActiveSection('discover');
                setDebouncedDiscoverQuery(q);
                if (q.length >= 2) {
                  recordReaderSearch(user.email.toLowerCase(), q);
                }
              }}
              className="hidden sm:flex flex-1 max-w-[460px] mx-auto items-center gap-2 h-10 px-3.5 rounded-xl bg-[#FAF8F5]/90 dark:bg-[#161820]/95 hover:bg-white dark:hover:bg-[#1A1D26] border border-[#141414]/12 dark:border-white/10 focus-within:bg-white dark:focus-within:bg-[#1C1F29] focus-within:border-[#008C96] dark:focus-within:border-[#00A9B5] focus-within:ring-2 focus-within:ring-[#00A9B5]/15 shadow-[0_1px_3px_rgba(20,18,16,0.05)] dark:shadow-none transition-all duration-150"
            >
              <Search
                className={`w-4 h-4 shrink-0 transition-colors duration-150 ${
                  navSearchFocused || discoverInput.trim().length > 0
                    ? 'text-[#008C96] dark:text-[#29C8D3]'
                    : 'text-[#6A655E] dark:text-[#9CA3AF]'
                }`}
              />
              <input
                type="text"
                value={discoverInput}
                onFocus={() => setNavSearchFocused(true)}
                onBlur={() => setNavSearchFocused(false)}
                onChange={(e) => {
                  const val = e.target.value;
                  setDiscoverInput(val);
                  if (selectedBook) onCloseBook();
                  if (activeSection !== 'discover') {
                    setActiveSection('discover');
                  }
                }}
                placeholder="Search books, authors, or topics..."
                aria-label="Search library"
                className="w-full min-w-0 bg-transparent text-[13.5px] text-[#141414] dark:text-[#F3F4F6] placeholder:text-[#76716B] dark:placeholder:text-[#6B7280] focus:outline-none"
              />
              {isDiscoverSearching && discoverInput.trim().length > 0 && (
                <SearchingDots size="sm" />
              )}
              {discoverInput ? (
                <button
                  type="button"
                  onClick={() => {
                    setDiscoverInput('');
                    setDebouncedDiscoverQuery('');
                  }}
                  aria-label="Clear search"
                  className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[#5A5651] dark:text-[#9CA3AF] hover:bg-[#141414]/8 dark:hover:bg-white/10 hover:text-[#141414] dark:hover:text-white transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : (
                !navSearchFocused && (
                  <kbd
                    aria-hidden="true"
                    className="hidden md:inline-flex items-center justify-center h-5 min-w-[20px] px-1.5 rounded-md border border-[#141414]/14 dark:border-white/14 bg-[#EDE8E2]/80 dark:bg-white/[0.06] text-[11px] font-mono font-medium text-[#6B665F] dark:text-[#9CA3AF] shrink-0"
                  >
                    /
                  </kbd>
                )
              )}
            </form>

            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              {!entitlements.isPro && (
                <button
                  type="button"
                  onClick={() => onOpenProUpgrade('general')}
                  className="lg:hidden h-8 px-2.5 rounded-lg border border-[#141414]/18 dark:border-white/18 bg-[#ECE7E2]/90 dark:bg-white/[0.06] text-[#141414] dark:text-[#F3F4F6] hover:border-[#008C96] text-[12px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Pro</span>
                  <ArrowRight className="w-3 h-3 text-[#008C96] dark:text-[#29C8D3]" />
                </button>
              )}

              <button
                type="button"
                onClick={() => selectSection('discover')}
                aria-label="Search books"
                className="sm:hidden min-w-[40px] min-h-[40px] rounded-full text-[#141414] dark:text-[#F3F4F6] hover:bg-[#141414]/[0.07] dark:hover:bg-white/[0.08] inline-flex items-center justify-center active:scale-95 transition-colors cursor-pointer"
              >
                <Search className="w-[18px] h-[18px]" strokeWidth={2} />
              </button>

              {/* Corner Download Page Icon (Borderless) */}
              <button
                type="button"
                onClick={() => {
                  setNotificationsOpen(false);
                  selectSection('downloads');
                }}
                aria-label="Open Downloads"
                title="Downloads"
                className={`relative min-w-[40px] min-h-[40px] rounded-full inline-flex items-center justify-center transition-colors cursor-pointer ${
                  activeSection === 'downloads' && !selectedBook
                    ? 'bg-[#141414]/10 dark:bg-white/12 text-[#008C96] dark:text-[#00A9B5]'
                    : 'text-[#141414] dark:text-[#F3F4F6] hover:bg-[#141414]/[0.07] dark:hover:bg-white/[0.08]'
                }`}
              >
                <Download className="w-[18px] h-[18px]" strokeWidth={2} />
                {activeDownloadsCount > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0.5 right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#00A9B5] text-white text-[10px] font-bold leading-none flex items-center justify-center tabular-nums"
                  >
                    {activeDownloadsCount}
                  </span>
                )}
              </button>

              {/* Corner Notifications Icon (Borderless) & Popover */}
              <div ref={notificationsRef} className="relative">
                <button
                  type="button"
                  onClick={() => setNotificationsOpen((prev) => !prev)}
                  aria-label="Open notifications"
                  aria-expanded={notificationsOpen}
                  title="Notifications"
                  className={`relative min-w-[40px] min-h-[40px] rounded-full inline-flex items-center justify-center transition-colors cursor-pointer ${
                    notificationsOpen
                      ? 'bg-[#141414]/10 dark:bg-white/12 text-[#008C96] dark:text-[#00A9B5]'
                      : 'text-[#141414] dark:text-[#F3F4F6] hover:bg-[#141414]/[0.07] dark:hover:bg-white/[0.08]'
                  }`}
                >
                  <Bell className="w-[18px] h-[18px]" strokeWidth={2} />
                  {unreadNotificationsCount > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0.5 right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#00A9B5] text-white text-[10px] font-bold leading-none flex items-center justify-center tabular-nums"
                    >
                      {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                    </span>
                  )}
                </button>

                <AnimatePresence>
                  {notificationsOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.98 }}
                      transition={{ duration: 0.16, ease: GPU_EASE }}
                      className="absolute right-0 mt-2 w-[calc(100vw-2rem)] sm:w-[390px] rounded-xl border border-[#141414]/12 dark:border-white/10 bg-[#F4F0EC] dark:bg-[#15171D] text-[#141414] dark:text-[#F3F4F6] shadow-[0_22px_54px_-14px_rgba(20,20,20,0.25)] dark:shadow-[0_22px_54px_-14px_rgba(0,0,0,0.7)] overflow-hidden z-50"
                    >
                      {/* Header */}
                      <div className="px-4 pt-3.5 pb-0 border-b border-[#141414]/10 dark:border-white/10 bg-[#ECE7E2]/65 dark:bg-[#191C24]">
                        <div className="flex items-center justify-between gap-2 pb-2.5">
                          <h3 className="font-display font-bold text-[15px] text-[#141414] dark:text-[#F9FAFB]">
                            Notifications
                          </h3>
                          <div className="flex items-center gap-3 text-[12px] font-semibold">
                            {unreadNotificationsCount > 0 && (
                              <button
                                type="button"
                                onClick={() => markAllNotificationsRead()}
                                className="text-[#008C96] dark:text-[#00A9B5] hover:underline cursor-pointer inline-flex items-center gap-1"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Mark all read</span>
                              </button>
                            )}
                            {notifications.length > 0 && (
                              <button
                                type="button"
                                onClick={() => clearAllNotifications()}
                                className="text-[#5A5651] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white cursor-pointer"
                              >
                                Clear all
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Clean Underlined Filter Tabs */}
                        <div className="flex items-center gap-5">
                          <button
                            type="button"
                            onClick={() => setNotifTab('all')}
                            className={`pb-2 text-[12.5px] font-semibold border-b-2 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                              notifTab === 'all'
                                ? 'border-[#141414] dark:border-[#00A9B5] text-[#141414] dark:text-[#F9FAFB]'
                                : 'border-transparent text-[#6A655F] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white'
                            }`}
                          >
                            <span>All</span>
                            <span className="text-[11px] tabular-nums opacity-75">
                              {notifications.length}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setNotifTab('unread')}
                            className={`pb-2 text-[12.5px] font-semibold border-b-2 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                              notifTab === 'unread'
                                ? 'border-[#141414] dark:border-[#00A9B5] text-[#141414] dark:text-[#F9FAFB]'
                                : 'border-transparent text-[#6A655F] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white'
                            }`}
                          >
                            <span>Unread</span>
                            <span className="text-[11px] tabular-nums opacity-75">
                              {unreadNotificationsCount}
                            </span>
                          </button>
                        </div>
                      </div>

                      {/* Notification Rows */}
                      <div className="max-h-[360px] overflow-y-auto divide-y divide-[#141414]/8 dark:divide-white/8">
                        {displayedNotifications.length === 0 ? (
                          <div className="py-11 px-6 text-center space-y-1.5">
                            <Bell className="w-5 h-5 mx-auto text-[#6A655F] dark:text-[#9CA3AF] mb-2" />
                            <p className="font-display font-bold text-[14.5px] text-[#141414] dark:text-[#F9FAFB]">
                              {notifTab === 'unread'
                                ? 'All caught up'
                                : 'No notifications yet'}
                            </p>
                            <p className="text-[12.5px] text-[#55514C] dark:text-[#9CA3AF]">
                              {notifTab === 'unread'
                                ? 'You have read all of your notifications.'
                                : 'Completed book downloads and reading updates appear here.'}
                            </p>
                          </div>
                        ) : (
                          displayedNotifications.map((notif) => (
                            <div
                              key={notif.id}
                              className={`group px-4 py-3.5 flex items-start gap-3 transition-colors ${
                                notif.read
                                  ? 'hover:bg-black/[0.025] dark:hover:bg-white/[0.025]'
                                  : 'bg-[#ECE7E2]/70 dark:bg-white/[0.04] hover:bg-[#ECE7E2] dark:hover:bg-white/[0.06]'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  markNotificationRead(notif.id);
                                  setNotificationsOpen(false);
                                  if (notif.actionSection) {
                                    selectSection(notif.actionSection);
                                  }
                                }}
                                className="flex-1 min-w-0 text-left flex items-start gap-3 cursor-pointer"
                              >
                                <span
                                  className={`mt-0.5 shrink-0 ${
                                    notif.read
                                      ? 'text-[#6A655F] dark:text-[#9CA3AF]'
                                      : 'text-[#008C96] dark:text-[#00A9B5]'
                                  }`}
                                >
                                  {notif.category === 'download' ? (
                                    <Download className="w-4 h-4" />
                                  ) : (
                                    <Bell className="w-4 h-4" />
                                  )}
                                </span>

                                <div className="min-w-0 flex-1 space-y-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-display font-bold text-[13.5px] leading-snug text-[#141414] dark:text-[#F9FAFB] truncate">
                                      {notif.title}
                                    </span>
                                    <span className="text-[11px] text-[#6A655F] dark:text-[#9CA3AF] tabular-nums shrink-0">
                                      {formatRelativeDay(notif.createdAt)}
                                    </span>
                                  </div>
                                  <p className="text-[12.5px] leading-relaxed text-[#4E4A45] dark:text-[#D1D5DB] line-clamp-2">
                                    {notif.message}
                                  </p>
                                  {notif.actionSection === 'downloads' && (
                                    <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#008C96] dark:text-[#00A9B5]">
                                      <span>Open Downloads</span>
                                      <ArrowRight className="w-3 h-3" />
                                    </span>
                                  )}
                                </div>
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  removeNotification(notif.id);
                                }}
                                aria-label={`Dismiss ${notif.title}`}
                                className="mt-0.5 p-1 rounded-md text-[#76716B] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer shrink-0"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))
                        )}
                      </div>

                      {notifications.length > 0 && (
                        <div className="px-4 py-2.5 border-t border-[#141414]/10 dark:border-white/10 bg-[#ECE7E2]/50 dark:bg-[#191C24] flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => {
                              setNotificationsOpen(false);
                              selectSection('downloads');
                            }}
                            className="text-[12px] font-semibold text-[#141414] dark:text-[#F3F4F6] hover:text-[#008C96] dark:hover:text-[#00A9B5] inline-flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <span>Go to Downloads</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                          <span className="text-[11.5px] text-[#6A655F] dark:text-[#9CA3AF] tabular-nums">
                            {unreadNotificationsCount} unread
                          </span>
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </header>

        {/* Workspace Shell */}
        <div
          ref={mobileScrollRef}
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain lg:overflow-visible w-full px-4 sm:px-7 lg:px-10 pt-3 lg:pt-5 pb-6 lg:pb-12"
        >
          <div className="flex flex-col lg:flex-row gap-8 xl:gap-11 items-start">
            {/* RECONSTRUCTED 8-ITEM DESKTOP SIDEBAR + AUDIO PLAYER & QUEUE */}
            <aside
              aria-label="Library Navigation"
              className="hidden lg:flex w-[268px] shrink-0 flex-col justify-between pr-5 border-r border-[#141414]/10 dark:border-white/8 sticky top-[82px] min-h-[calc(100vh-110px)]"
            >
              <div>
                <nav className="space-y-1">
                  {SIDEBAR_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const active = activeSection === item.id;
                    const badgeCount =
                      item.id === 'my-library'
                        ? savedIds.length
                        : item.id === 'history'
                        ? readingHistoryItems.length
                        : 0;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => selectSection(item.id)}
                        className={`relative w-full h-[43px] px-3.5 rounded-xl flex items-center gap-3 text-[14px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'text-[#F5F2EE] dark:text-[#111318]'
                            : 'text-[#3D3A36] dark:text-[#A1A7B3] hover:text-[#141414] dark:hover:text-[#F3F4F6] hover:bg-[#141414]/6 dark:hover:bg-white/6'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="dashboardSidebarActive"
                            transition={FAST_SPRING}
                            className="absolute inset-0 rounded-xl bg-[#141414] dark:bg-[#F3F4F6] transform-gpu"
                          />
                        )}
                        <Icon
                          className="relative z-10 w-[17px] h-[17px] shrink-0"
                          strokeWidth={active ? 2.1 : 1.9}
                        />
                        <span className="relative z-10">{item.label}</span>
                        {badgeCount > 0 && (
                          <span
                            className={`relative z-10 ml-auto text-[12px] font-medium tabular-nums ${
                              active
                                ? 'text-[#F7E300] dark:text-[#008C96]'
                                : 'text-[#6A655F] dark:text-[#6B7280]'
                            }`}
                          >
                            {badgeCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>

                <SidebarAudioPlayer
                  player={audioPlayer}
                  variant="sidebar"
                  onOpenBook={onSelectBook}
                />
              </div>

              <div className="pt-4 mt-6 border-t border-[#141414]/10 dark:border-white/8 space-y-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setViewedReaderUsername(null);
                    setViewedReaderProfile(null);
                    setViewedReaderError(null);
                    selectSection('profile');
                    void loadMyProfile(Boolean(myProfile));
                  }}
                  className={`w-full px-2.5 py-2 rounded-xl flex items-center gap-3 text-left transition-colors cursor-pointer ${
                    activeSection === 'profile' && !viewedReaderUsername
                      ? 'bg-[#141414] text-[#F5F2EE] dark:bg-[#F3F4F6] dark:text-[#111318]'
                      : 'text-[#141414] dark:text-[#F3F4F6] hover:bg-[#141414]/6 dark:hover:bg-white/6'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-full shrink-0 ${
                      entitlements.isPro
                        ? 'p-[2px] bg-gradient-to-tr from-[#00A9B5] via-[#38BDF8] to-[#F59E0B]'
                        : 'border border-[#141414]/15 dark:border-white/15'
                    }`}
                  >
                    <div className="w-full h-full rounded-full overflow-hidden bg-[#141414] dark:bg-[#F2EFE9] flex items-center justify-center">
                      {myProfile?.avatarUrl ? (
                        <img
                          src={myProfile.avatarUrl}
                          alt={myProfile.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="font-display text-[12px] font-black text-white dark:text-[#141414]">
                          {(myProfile?.name || user.name).trim().slice(0, 2).toUpperCase()}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="text-[13px] font-bold truncate leading-tight">
                        {myProfile?.name || user.name}
                      </p>
                      {entitlements.isPro && (
                        <span className="text-[10px] font-black uppercase tracking-[0.08em] bg-gradient-to-r from-[#00A9B5] via-[#38BDF8] to-[#F59E0B] bg-clip-text text-transparent shrink-0">
                          PRO
                        </span>
                      )}
                    </div>
                    <p
                      className={`text-[11.5px] font-mono truncate leading-tight mt-0.5 ${
                        activeSection === 'profile' && !viewedReaderUsername
                          ? 'text-[#D6D2CB] dark:text-[#4B5563]'
                          : 'text-[#6A655F] dark:text-[#9CA3AF]'
                      }`}
                    >
                      {myProfile?.username ? `@${myProfile.username}` : 'My Profile'}
                    </p>
                  </div>
                </button>

                {!entitlements.isPro && (
                  <button
                    type="button"
                    onClick={() => onOpenProUpgrade('general')}
                    className="w-full h-9 px-3 rounded-xl flex items-center justify-between text-[12.5px] font-semibold text-[#141414] dark:text-[#F3F4F6] bg-[#141414]/[0.05] dark:bg-white/[0.05] hover:bg-[#141414] hover:text-[#F5F2EE] dark:hover:bg-[#F5F2EE] dark:hover:text-[#141414] transition-colors cursor-pointer"
                  >
                    <span className="truncate">OpenPages Pro</span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                  </button>
                )}

                <button
                  type="button"
                  onClick={onSignOut}
                  className="w-full h-9 px-3 rounded-xl flex items-center gap-3 text-[13px] font-semibold text-[#4A4641] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white hover:bg-[#141414]/6 dark:hover:bg-white/6 transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4 shrink-0" strokeWidth={2} />
                  <span>Sign Out</span>
                </button>
              </div>
            </aside>

            {/* MAIN WORKSPACE STAGE */}
            <div className="flex-1 min-w-0 w-full">
              <AnimatePresence mode="wait">
                {selectedBook ? (
                  <motion.div
                    key={`dash-book-detail-${selectedBook.id}`}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{
                      duration: isMobileViewport ? 0.11 : 0.18,
                      ease: GPU_EASE,
                    }}
                    className="transform-gpu"
                  >
                    <BookDetailPage
                      book={selectedBook}
                      isSaved={savedIds.includes(selectedBook.id)}
                      isAuthenticated={true}
                      entitlements={entitlements}
                      onEntitlementsChange={onEntitlementsChange}
                      onRequireProUpgrade={onOpenProUpgrade}
                      isListeningBook={
                        audioPlayer.currentTrack?.bookId === selectedBook.id &&
                        audioPlayer.isPlaying
                      }
                      isAudioLoading={
                        audioPlayer.isLoading &&
                        audioPlayer.loadingBookId === selectedBook.id
                      }
                      audioUnavailableMessage={
                        audioPlayer.unavailableBookId === selectedBook.id
                          ? audioPlayer.errorMessage
                          : null
                      }
                      onBack={onCloseBook}
                      onReadNow={onReadBook}
                      onListenNow={onListenNow}
                      onAddToQueue={onAddToQueue}
                      onToggleSave={onToggleSave}
                      onSelectBook={onSelectBook}
                      onRegisterBooks={onRegisterBooks}
                      onOpenDownloads={() => selectSection('downloads')}
                    />
                  </motion.div>
                ) : activeSection === 'home' ? (
                  /* HOME VIEW */
                  <motion.div
                    key="dash-home"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{
                      duration: isMobileViewport ? 0.11 : 0.18,
                      ease: GPU_EASE,
                    }}
                    className="space-y-8 sm:space-y-10 transform-gpu"
                  >
                    {/* Auto-Disappearing Welcome Alert */}
                    <AnimatePresence initial={false}>
                      {showWelcomeAlert && (
                        <motion.div
                          key="welcome-alert"
                          initial={{ opacity: 1, y: 0 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.2, ease: GPU_EASE }}
                          className="pb-4 border-b border-[#141414]/10 dark:border-white/8 flex items-start justify-between gap-3 transform-gpu"
                        >
                          <div className="min-w-0">
                            <h1 className="font-display font-bold text-[24px] sm:text-[32px] leading-[1.12] tracking-[-0.02em] text-[#141414] dark:text-[#F9FAFB] [text-wrap:balance]">
                              {getGreetingPrefix()}, {firstName}
                            </h1>
                            <p className="text-[13.5px] sm:text-[14px] text-[#55514C] dark:text-[#9CA3AF] mt-1">
                              {readingHistoryItems.length > 0
                                ? `You have ${readingHistoryItems.length} ${
                                    readingHistoryItems.length === 1 ? 'book' : 'books'
                                  } in progress and ${savedBooks.length} saved in My Library.`
                                : 'Click any book cover to explore full edition details and open the reader.'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowWelcomeAlert(false)}
                            aria-label="Dismiss welcome message"
                            className="min-w-[36px] min-h-[36px] rounded-lg text-[#5A5651] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {/* Polished Featured Book Spotlight Slider */}
                    {currentSliderBook && (
                      <section
                        aria-label="Featured book spotlight"
                        onMouseEnter={() => setSliderPaused(true)}
                        onMouseLeave={() => setSliderPaused(false)}
                        className="relative rounded-2xl bg-[#ECE7E2]/80 dark:bg-[#15171D] border border-[#141414]/10 dark:border-white/10 overflow-hidden shadow-[0_18px_44px_-22px_rgba(0,0,0,0.28)]"
                      >
                        <div className="relative w-full min-h-[260px] sm:min-h-[360px] lg:min-h-[400px] flex items-center justify-center py-5 sm:py-9 px-4 sm:px-20">
                          {/* Subtle Ambient Cover Aura (Desktop blurred cover, mobile lightweight tint) */}
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 overflow-hidden"
                          >
                            <AnimatePresence initial={false}>
                              <motion.div
                                key={`aura-${currentSliderBook.id}`}
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.45, ease: GPU_EASE }}
                                className="absolute inset-0"
                              >
                                {currentSliderBook.coverUrl && (
                                  <img
                                    src={currentSliderBook.coverUrl}
                                    alt=""
                                    aria-hidden="true"
                                    className="hidden sm:block w-full h-full object-cover scale-125 blur-3xl opacity-20 dark:opacity-25 saturate-125"
                                  />
                                )}
                                <div
                                  style={{
                                    background: `radial-gradient(ellipse 65% 85% at 50% 50%, ${currentSliderBook.accentHex} 0%, transparent 72%)`,
                                  }}
                                  className={`${
                                    currentSliderBook.coverUrl ? 'sm:hidden ' : ''
                                  }w-full h-full opacity-18`}
                                />
                              </motion.div>
                            </AnimatePresence>
                            <div className="absolute inset-0 bg-gradient-to-t from-black/5 via-transparent to-transparent dark:from-[#15171D]/85 dark:via-[#15171D]/35 dark:to-transparent" />
                          </div>

                          {/* Previous Slide Button */}
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.92 }}
                            transition={FAST_SPRING}
                            onClick={() => goToSlide(activeSlide - 1, -1)}
                            aria-label="Previous featured book"
                            className="absolute left-2.5 sm:left-5 top-[96px] sm:top-1/2 -translate-y-1/2 z-30 w-9 h-9 sm:w-10 sm:h-10 rounded-full border border-[#141414]/15 dark:border-white/15 bg-white/90 dark:bg-[#1E2129]/90 text-[#141414] dark:text-[#F3F4F6] hover:bg-[#141414] hover:text-[#F5F2EE] dark:hover:bg-[#F3F4F6] dark:hover:text-[#111318] inline-flex items-center justify-center shadow-sm transition-colors cursor-pointer"
                          >
                            <ArrowLeft className="w-4 h-4" strokeWidth={2} />
                          </motion.button>

                          {/* Swipeable Slide Stage */}
                          <motion.div
                            drag="x"
                            dragConstraints={{ left: 0, right: 0 }}
                            dragElastic={0.14}
                            onDragEnd={handleSliderDragEnd}
                            className="relative z-10 w-full flex items-center justify-center select-none cursor-grab active:cursor-grabbing"
                          >
                            {prevSliderBook && (
                              <motion.button
                                key={`prev-${prevSliderBook.id}`}
                                type="button"
                                aria-label={`Preview ${prevSliderBook.title}`}
                                onClick={() => goToSlide(activeSlide - 1, -1)}
                                initial={{ opacity: 0, x: -16 }}
                                animate={{ opacity: 0.24, x: 0 }}
                                whileHover={{ opacity: 0.55, scale: 1.03 }}
                                transition={{ duration: 0.34, ease: GPU_EASE }}
                                className="hidden 2xl:block absolute left-8 w-[128px] aspect-[0.68] cursor-pointer transform-gpu"
                              >
                                <BookCoverArt
                                  id={prevSliderBook.id}
                                  coverUrl={prevSliderBook.coverUrl}
                                  title={prevSliderBook.title}
                                  author={prevSliderBook.author}
                                  accentHex={prevSliderBook.accentHex}
                                />
                              </motion.button>
                            )}

                            <div className="relative z-20 w-full max-w-[860px] overflow-x-clip px-1 sm:px-3 py-2 -my-2 grid items-center">
                              <AnimatePresence initial={false} custom={slideDirection}>
                                <motion.div
                                  key={`spotlight-${currentSliderBook.id}`}
                                  custom={slideDirection}
                                  variants={SPOTLIGHT_SLIDE_VARIANTS}
                                  initial="enter"
                                  animate="center"
                                  exit="exit"
                                  transition={{
                                    x: {
                                      type: 'spring',
                                      stiffness: isMobileViewport ? 280 : 240,
                                      damping: 30,
                                      mass: 0.9,
                                    },
                                    opacity: {
                                      duration: isMobileViewport ? 0.24 : 0.34,
                                      ease: GPU_EASE,
                                    },
                                    scale: {
                                      duration: isMobileViewport ? 0.26 : 0.36,
                                      ease: GPU_EASE,
                                    },
                                  }}
                                  onMouseEnter={() => warmBookForReader(currentSliderBook)}
                                  className="col-start-1 row-start-1 flex flex-col sm:flex-row items-center gap-4 sm:gap-11 w-full transform-gpu"
                                >
                                  <TiltBookCard
                                    ariaLabel={`View details for ${currentSliderBook.title} by ${currentSliderBook.author}`}
                                    onClick={() => handleOpenBookDetail(currentSliderBook)}
                                    tiltIntensity={6}
                                    className="w-[138px] sm:w-[206px] lg:w-[238px] aspect-[0.68] shrink-0"
                                  >
                                    <BookCoverArt
                                      id={currentSliderBook.id}
                                      coverUrl={currentSliderBook.coverUrl}
                                      title={currentSliderBook.title}
                                      author={currentSliderBook.author}
                                      accentHex={currentSliderBook.accentHex}
                                    />
                                  </TiltBookCard>

                                  <div className="min-w-0 w-full flex-1 text-center sm:text-left space-y-2.5 sm:space-y-3">
                                    <div className="flex items-center justify-center sm:justify-start gap-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#008C96] dark:text-[#00A9B5]">
                                      <span>Featured Discovery</span>
                                      <button
                                        type="button"
                                        onClick={() => setSliderShuffleSeed((prev) => prev + 1)}
                                        disabled={sliderShuffling}
                                        aria-label="Randomize featured books"
                                        title="Randomize featured books"
                                        className="inline-flex items-center gap-1 text-[#5A5651] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                                      >
                                        <Shuffle
                                          className={`w-3 h-3 ${
                                            sliderShuffling ? 'animate-spin' : ''
                                          }`}
                                        />
                                        <span className="normal-case tracking-normal font-medium">
                                          Shuffle
                                        </span>
                                      </button>
                                    </div>
                                    <div className="flex items-center justify-center sm:justify-start gap-2 text-[12px] font-medium text-[#5A5651] dark:text-[#9CA3AF] tabular-nums">
                                      <span>{currentSliderBook.category}</span>
                                      <span aria-hidden="true">·</span>
                                      <span>{currentSliderBook.year}</span>
                                      {currentSliderBook.rating && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="inline-flex items-center gap-1 text-[#141414] dark:text-[#F3F4F6] font-semibold">
                                            <Star className="w-3.5 h-3.5 fill-current" />
                                            {currentSliderBook.rating}
                                          </span>
                                        </>
                                      )}
                                    </div>

                                    <button
                                      type="button"
                                      onClick={() => handleOpenBookDetail(currentSliderBook)}
                                      className="block w-full text-center sm:text-left font-display font-bold text-[20px] sm:text-[30px] lg:text-[34px] leading-[1.12] tracking-[-0.02em] text-[#141414] dark:text-[#F9FAFB] hover:underline underline-offset-4 line-clamp-2 cursor-pointer [text-wrap:balance]"
                                    >
                                      {currentSliderBook.title}
                                    </button>

                                    <div className="text-[14px] sm:text-[16px] font-medium text-[#4E4A45] dark:text-[#D1D5DB] truncate">
                                      {currentSliderBook.author}
                                    </div>

                                    {currentSliderBook.synopsis && (
                                      <p className="hidden sm:line-clamp-2 text-[13.5px] leading-[1.6] text-[#55514C] dark:text-[#9CA3AF] max-w-[490px]">
                                        {currentSliderBook.synopsis}
                                      </p>
                                    )}

                                    <div className="pt-1.5 sm:pt-2 flex items-center justify-center sm:justify-start gap-2.5">
                                      <button
                                        type="button"
                                        onClick={() => handleOpenBookDetail(currentSliderBook)}
                                        className="h-10 flex-1 sm:flex-initial justify-center px-4 sm:px-5 rounded-xl bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] text-[13.5px] font-semibold inline-flex items-center gap-2 hover:bg-[#00A9B5] dark:hover:bg-[#00A9B5] dark:hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                                      >
                                        <BookOpen className="w-4 h-4" />
                                        <span>Open Book</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onToggleSave(currentSliderBook.id)}
                                        aria-label="Save to My Library"
                                        className={`h-10 px-4 rounded-xl border text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
                                          savedIds.includes(currentSliderBook.id)
                                            ? 'border-[#F7E300] bg-[#F7E300] text-[#141414]'
                                            : 'border-[#141414]/20 dark:border-white/15 bg-white/80 dark:bg-white/6 text-[#141414] dark:text-[#F3F4F6] hover:border-[#141414] dark:hover:border-white/40'
                                        }`}
                                      >
                                        <Bookmark
                                          className={`w-3.5 h-3.5 ${
                                            savedIds.includes(currentSliderBook.id) ? 'fill-current' : ''
                                          }`}
                                        />
                                        <span>
                                          {savedIds.includes(currentSliderBook.id)
                                            ? 'In Library'
                                            : 'Save'}
                                        </span>
                                      </button>
                                    </div>
                                  </div>
                                </motion.div>
                              </AnimatePresence>
                            </div>

                            {nextSliderBook && (
                              <motion.button
                                key={`next-${nextSliderBook.id}`}
                                type="button"
                                aria-label={`Preview ${nextSliderBook.title}`}
                                onClick={() => goToSlide(activeSlide + 1, 1)}
                                initial={{ opacity: 0, x: 16 }}
                                animate={{ opacity: 0.24, x: 0 }}
                                whileHover={{ opacity: 0.55, scale: 1.03 }}
                                transition={{ duration: 0.34, ease: GPU_EASE }}
                                className="hidden 2xl:block absolute right-8 w-[128px] aspect-[0.68] cursor-pointer transform-gpu"
                              >
                                <BookCoverArt
                                  id={nextSliderBook.id}
                                  coverUrl={nextSliderBook.coverUrl}
                                  title={nextSliderBook.title}
                                  author={nextSliderBook.author}
                                  accentHex={nextSliderBook.accentHex}
                                />
                              </motion.button>
                            )}
                          </motion.div>

                          {/* Next Slide Button */}
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.92 }}
                            transition={FAST_SPRING}
                            onClick={() => goToSlide(activeSlide + 1, 1)}
                            aria-label="Next featured book"
                            className="absolute right-2.5 sm:right-5 top-[96px] sm:top-1/2 -translate-y-1/2 z-30 w-9 h-9 sm:w-10 sm:h-10 rounded-full border border-[#141414]/15 dark:border-white/15 bg-white/90 dark:bg-[#1E2129]/90 text-[#141414] dark:text-[#F3F4F6] hover:bg-[#141414] hover:text-[#F5F2EE] dark:hover:bg-[#F3F4F6] dark:hover:text-[#111318] inline-flex items-center justify-center shadow-sm transition-colors cursor-pointer"
                          >
                            <ArrowRight className="w-4 h-4" strokeWidth={2} />
                          </motion.button>
                        </div>

                        {/* Sleek Slide Progress Strip */}
                        <div className="px-6 pb-4 max-w-[300px] mx-auto flex items-center gap-1.5">
                          {sliderBooks.map((book, idx) => {
                            const isCurrent = idx === activeSlide;
                            const isPassed = idx < activeSlide;
                            return (
                              <button
                                key={`seg-${book.id}`}
                                type="button"
                                onClick={() =>
                                  goToSlide(idx, idx >= activeSlide ? 1 : -1)
                                }
                                aria-label={`Go to slide ${idx + 1}: ${book.title}`}
                                className="flex-1 py-1.5 cursor-pointer"
                              >
                                <span className="block h-[2.5px] w-full bg-[#141414]/15 dark:bg-white/15 overflow-hidden relative rounded-full">
                                  {isPassed && (
                                    <span className="absolute inset-0 bg-[#141414]/55 dark:bg-white/55" />
                                  )}
                                  {isCurrent && (
                                    <motion.span
                                      key={`prog-${activeSlide}-${sliderPaused ? 'p' : 'r'}`}
                                      initial={{ scaleX: 0 }}
                                      animate={{ scaleX: sliderPaused ? 0.5 : 1 }}
                                      transition={{
                                        duration: sliderPaused
                                          ? 0.2
                                          : SLIDER_AUTOPLAY_MS / 1000,
                                        ease: 'linear',
                                      }}
                                      style={{ transformOrigin: '0% 50%' }}
                                      className="absolute inset-0 bg-[#141414] dark:bg-[#00A9B5] transform-gpu"
                                    />
                                  )}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </section>
                    )}

                    {/* Continue Reading Shelf */}
                    {continueReadingItems.length > 0 && (
                      <section aria-label="Continue Reading" className="space-y-4">
                        <div className="flex items-center justify-between">
                          <h2 className="font-display font-bold text-[19px] sm:text-[22px] tracking-[-0.015em] text-[#141414] dark:text-[#F9FAFB]">
                            Continue Reading
                          </h2>
                          <button
                            type="button"
                            onClick={() => selectSection('history')}
                            className="text-[13px] font-semibold text-[#55514C] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span>View history</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex md:grid md:grid-cols-3 gap-3.5 sm:gap-4 overflow-x-auto no-scrollbar snap-x snap-mandatory -mx-4 px-4 md:mx-0 md:px-0 pb-1 md:pb-0">
                          {continueReadingItems.map(({ bookId, book, state, progressPct }) => (
                            <div
                              key={`cr-${bookId}`}
                              onMouseEnter={() => warmBookForReader(book)}
                              className="min-w-[82vw] sm:min-w-[320px] md:min-w-0 snap-start rounded-2xl border border-[#141414]/10 dark:border-white/10 bg-[#ECE7E2]/80 dark:bg-[#15171D] hover:border-[#141414]/35 dark:hover:border-white/25 transition-colors p-3.5 sm:p-4 flex items-center gap-3.5 sm:gap-4"
                            >
                              <TiltBookCard
                                ariaLabel={`View details for ${book.title}`}
                                onClick={() => handleOpenBookDetail(book)}
                                tiltIntensity={5}
                                className="w-[86px] sm:w-[96px] aspect-[0.68] shrink-0"
                              >
                                <BookCoverArt
                                  id={book.id}
                                  coverUrl={book.coverUrl}
                                  title={book.title}
                                  author={book.author}
                                  accentHex={book.accentHex}
                                />
                              </TiltBookCard>

                              <div className="min-w-0 flex-1 space-y-2">
                                <div>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenBookDetail(book)}
                                    className="block text-left font-display font-bold text-[14.5px] leading-snug text-[#141414] dark:text-[#F3F4F6] hover:underline line-clamp-2 cursor-pointer w-full"
                                  >
                                    {book.title}
                                  </button>
                                  <div className="text-[12px] text-[#55514C] dark:text-[#9CA3AF] truncate mt-0.5">
                                    {book.author}
                                  </div>
                                </div>

                                <div className="space-y-1">
                                  <div className="flex items-center justify-between text-[11.5px] text-[#5A5651] dark:text-[#9CA3AF] tabular-nums">
                                    <span>
                                      Page {state.pageIndex + 1} of {state.totalPages}
                                    </span>
                                    <span className="font-semibold text-[#141414] dark:text-[#F3F4F6]">
                                      {progressPct}%
                                    </span>
                                  </div>
                                  <div className="h-1.5 w-full rounded-full bg-[#141414]/12 dark:bg-white/10 overflow-hidden">
                                    <div
                                      className="h-full rounded-full bg-[#141414] dark:bg-[#00A9B5]"
                                      style={{ width: `${progressPct}%` }}
                                    />
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => handleOpenBookDetail(book)}
                                  className="pt-0.5 text-[12.5px] font-semibold text-[#141414] dark:text-[#F3F4F6] hover:text-[#00A9B5] dark:hover:text-[#00A9B5] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                                >
                                  <BookOpen className="w-3.5 h-3.5" />
                                  <span>Open Book</span>
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </section>
                    )}

                    {/* Recommended Books Grid with Big Covers */}
                    <section aria-label="Recommended Books" className="space-y-6">
                      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 pb-4 border-b border-[#141414]/10 dark:border-white/8">
                        <div className="min-w-0">
                          <h2 className="font-display font-bold text-[20px] sm:text-[24px] tracking-[-0.015em] text-[#141414] dark:text-[#F9FAFB]">
                            Recommended for You
                          </h2>
                          {(activeSearchTerms.length > 0 ||
                            (searchProfile.subjects && searchProfile.subjects.length > 0)) && (
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-[#55514C] dark:text-[#9CA3AF]">
                              {searchProfile.subjects && searchProfile.subjects.length > 0 ? (
                                <>
                                  <span>Tuned to categories from your searches:</span>
                                  {searchProfile.subjects.slice(0, 3).map((subject, idx) => (
                                    <span key={`sub-${subject}`} className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setDiscoverInput(subject);
                                          setDebouncedDiscoverQuery(subject);
                                          selectSection('discover');
                                        }}
                                        className="font-semibold text-[#008C96] dark:text-[#29C8D3] underline decoration-[#008C96]/35 dark:decoration-[#29C8D3]/35 underline-offset-2 hover:text-[#141414] dark:hover:text-white cursor-pointer"
                                      >
                                        {subject}
                                      </button>
                                      {idx < Math.min(2, searchProfile.subjects!.length - 1) && (
                                        <span aria-hidden="true">·</span>
                                      )}
                                    </span>
                                  ))}
                                </>
                              ) : (
                                <>
                                  <span>Based on your searches:</span>
                                  {activeSearchTerms.slice(0, 3).map((term, idx) => (
                                    <span key={term.normalized} className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setDiscoverInput(term.query);
                                          setDebouncedDiscoverQuery(term.query);
                                          selectSection('discover');
                                        }}
                                        className="font-semibold text-[#141414] dark:text-[#F3F4F6] underline decoration-[#141414]/30 dark:decoration-white/30 underline-offset-2 hover:text-[#008C96] dark:hover:text-[#00A9B5] cursor-pointer"
                                      >
                                        {term.query}
                                      </button>
                                      {idx < Math.min(2, activeSearchTerms.length - 1) && (
                                        <span aria-hidden="true">·</span>
                                      )}
                                    </span>
                                  ))}
                                </>
                              )}
                              {activeSearchTerms.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => clearReaderSearchHistory(user.email.toLowerCase())}
                                  className="ml-1 text-[11.5px] font-medium text-[#6A655F] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white cursor-pointer"
                                >
                                  Clear
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 md:pb-0">
                          {GENRE_OPTIONS.map((cat) => (
                            <button
                              key={`home-cat-${cat}`}
                              type="button"
                              onClick={() => handleSelectHomeCategory(cat)}
                              className={`h-8 px-3.5 rounded-lg text-[12.5px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                homeCategory === cat
                                  ? 'bg-[#141414] text-[#F5F2EE] dark:bg-[#F3F4F6] dark:text-[#111318]'
                                  : 'bg-[#ECE7E2]/90 dark:bg-[#17191F] text-[#3D3A36] dark:text-[#A1A7B3] hover:text-[#141414] dark:hover:text-white'
                              }`}
                            >
                              {cat}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-3.5 gap-y-6 sm:gap-x-5 sm:gap-y-8 lg:gap-x-7 lg:gap-y-10">
                        {feedEntries.map(({ feedKey, book }, idx) =>
                          renderBookGridCard(book, feedKey, idx)
                        )}
                      </div>

                      {/* Infinite Scroll Sentinel */}
                      <div
                        ref={feedSentinelRef}
                        className="pt-6 flex flex-col items-center justify-center gap-3"
                      >
                        {feedLoading ? (
                          <div className="flex items-center gap-2.5 text-[13px] font-semibold text-[#55514C] dark:text-[#9CA3AF]">
                            <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                            <span>Loading more books...</span>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void loadNextFeedBatch(false)}
                            className="h-10 px-6 rounded-xl border border-[#141414]/20 dark:border-white/15 bg-[#ECE7E2] dark:bg-[#17191F] text-[13px] font-semibold text-[#141414] dark:text-[#F3F4F6] hover:bg-[#141414] hover:text-[#F5F2EE] dark:hover:bg-[#F3F4F6] dark:hover:text-[#111318] transition-colors cursor-pointer"
                          >
                            Load More Books
                          </button>
                        )}
                      </div>
                    </section>
                  </motion.div>
                ) : activeSection === 'discover' ? (
                  /* DEDICATED DISCOVER PAGE (Contains Search Bar + Clean Results Grid) */
                  <motion.div
                    key="dash-discover"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{
                      duration: isMobileViewport ? 0.11 : 0.18,
                      ease: GPU_EASE,
                    }}
                    className="space-y-8 transform-gpu"
                  >
                    <div className="space-y-5 pb-5 border-b border-[#141414]/10 dark:border-white/8">
                      <div>
                        <h1 className="font-display font-bold text-[25px] sm:text-[32px] tracking-[-0.02em] text-[#141414] dark:text-[#F9FAFB]">
                          Discover
                        </h1>
                        <p className="text-[14px] text-[#55514C] dark:text-[#9CA3AF] mt-1">
                          Search across titles, authors, and open subjects to start reading.
                        </p>
                      </div>

                      {/* Sleek Search Input Inside Discover Page */}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const trimmed = discoverInput.trim();
                          setDebouncedDiscoverQuery(trimmed);
                          if (trimmed.length >= 2) {
                            recordReaderSearch(user.email.toLowerCase(), trimmed);
                          }
                        }}
                        className="flex items-center gap-2.5 rounded-xl bg-white/90 dark:bg-[#161922] border border-[#141414]/14 dark:border-white/12 shadow-[0_8px_24px_-14px_rgba(20,18,16,0.18)] dark:shadow-none focus-within:bg-white dark:focus-within:bg-[#1B1E28] focus-within:border-[#008C96] dark:focus-within:border-[#00A9B5] focus-within:ring-2 focus-within:ring-[#00A9B5]/15 h-[52px] px-4 transition-all duration-150 max-w-[680px]"
                      >
                        <Search
                          className={`w-4 h-4 shrink-0 transition-colors ${
                            discoverInput.trim()
                              ? 'text-[#008C96] dark:text-[#29C8D3]'
                              : 'text-[#6A655E] dark:text-[#9CA3AF]'
                          }`}
                        />
                        <input
                          ref={discoverInputRef}
                          type="text"
                          value={discoverInput}
                          onChange={(e) => setDiscoverInput(e.target.value)}
                          placeholder="Search books, authors, or topics..."
                          aria-label="Search books in Discover"
                          className="w-full min-w-0 bg-transparent text-[16px] sm:text-[15px] text-[#141414] dark:text-[#F3F4F6] placeholder:text-[#76716B] dark:placeholder:text-[#6B7280] focus:outline-none"
                        />
                        {isDiscoverSearching && (
                          <SearchingDots size="sm" />
                        )}
                        {discoverInput && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setDiscoverInput('');
                                setDebouncedDiscoverQuery('');
                                discoverInputRef.current?.focus();
                              }}
                              aria-label="Clear search"
                              className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[#5A5651] dark:text-[#9CA3AF] hover:bg-[#141414]/8 dark:hover:bg-white/10 hover:text-[#141414] dark:hover:text-white transition-colors cursor-pointer shrink-0"
                            >
                              <X className="w-4 h-4" />
                            </button>
                            <button
                              type="submit"
                              className="h-8 px-3.5 rounded-lg bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] text-[12.5px] font-semibold hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
                            >
                              Search
                            </button>
                          </>
                        )}
                      </form>

                      {/* Recent Searches (Directly powers Home Slider & Recommended Feed) */}
                      {searchHistory.length > 0 && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between max-w-[680px]">
                            <span className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[#5A5651] dark:text-[#9CA3AF]">
                              Recent Searches
                            </span>
                            <button
                              type="button"
                              onClick={() => clearReaderSearchHistory(user.email.toLowerCase())}
                              className="text-[11.5px] font-medium text-[#6A655F] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white cursor-pointer"
                            >
                              Clear all
                            </button>
                          </div>
                          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap">
                            {searchHistory.slice(0, 8).map((item) => {
                              const isCurrent =
                                debouncedDiscoverQuery.toLowerCase() === item.normalized;
                              return (
                                <div
                                  key={`recent-${item.normalized}`}
                                  className={`h-8 inline-flex items-center rounded-lg border text-[12px] font-semibold shrink-0 transition-colors ${
                                    isCurrent
                                      ? 'border-[#141414] bg-[#141414] text-[#F5F2EE] dark:border-[#F3F4F6] dark:bg-[#F3F4F6] dark:text-[#111318]'
                                      : 'border-[#141414]/15 dark:border-white/12 bg-[#ECE7E2]/90 dark:bg-[#17191F] text-[#3D3A36] dark:text-[#D1D5DB]'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDiscoverInput(item.query);
                                      setDebouncedDiscoverQuery(item.query);
                                      recordReaderSearch(user.email.toLowerCase(), item.query);
                                    }}
                                    className="h-full pl-3 pr-1.5 inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <Clock className="w-3 h-3 opacity-65" />
                                    <span>{item.query}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removeReaderSearch(user.email.toLowerCase(), item.normalized)}
                                    aria-label={`Remove ${item.query} from search history`}
                                    className="h-full px-2 inline-flex items-center justify-center opacity-60 hover:opacity-100 cursor-pointer"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Quick Inspiration Prompts */}
                      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap">
                        {DISCOVER_PROMPTS.map((topic) => (
                          <button
                            key={topic}
                            type="button"
                            onClick={() => {
                              setDiscoverInput(topic);
                              setDebouncedDiscoverQuery(topic);
                              recordReaderSearch(user.email.toLowerCase(), topic);
                            }}
                            className={`h-8 px-3 rounded-lg text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              debouncedDiscoverQuery.toLowerCase() === topic.toLowerCase()
                                ? 'bg-[#141414] text-[#F5F2EE] dark:bg-[#F3F4F6] dark:text-[#111318]'
                                : 'bg-[#ECE7E2]/90 dark:bg-[#17191F] text-[#3D3A36] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white'
                            }`}
                          >
                            {topic}
                          </button>
                        ))}
                      </div>
                    </div>

                    {isDiscoverSearching && discoverResults.length === 0 ? (
                      <div className="space-y-5">
                        <SearchingDots
                          label={
                            discoverInput.trim()
                              ? `Searching for "${discoverInput.trim()}"`
                              : 'Searching library'
                          }
                          size="md"
                          className="text-[13px] font-medium text-[#5A5651] dark:text-[#9CA3AF]"
                        />
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-3.5 gap-y-6 sm:gap-x-5 sm:gap-y-8 lg:gap-x-7 lg:gap-y-10">
                          {Array.from({ length: 8 }).map((_, idx) => (
                            <div key={`disc-skel-${idx}`} className="space-y-3 animate-pulse">
                              <div className="w-full aspect-[0.68] bg-[#CFC8BF] dark:bg-[#1E2129]" />
                              <div className="h-3 w-24 bg-[#CFC8BF] dark:bg-[#1E2129]" />
                              <div className="h-4 w-4/5 bg-[#CFC8BF] dark:bg-[#1E2129]" />
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : discoverResults.length === 0 ? (
                      <div className="py-16 text-center space-y-3.5">
                        <h2 className="font-display font-bold text-[20px] text-[#141414] dark:text-[#F9FAFB]">
                          No matching books found
                        </h2>
                        <p className="text-[14.5px] text-[#55514C] dark:text-[#9CA3AF] max-w-[380px] mx-auto">
                          Try a different title, author name, or choose one of the topics above.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setDiscoverInput('');
                            setDebouncedDiscoverQuery('');
                          }}
                          className="h-10 px-5 rounded-xl bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] text-[13px] font-semibold cursor-pointer"
                        >
                          Reset Search
                        </button>
                      </div>
                    ) : (
                      <>
                        {isDiscoverSearching && (
                          <div className="pb-1">
                            <SearchingDots
                              label={
                                discoverInput.trim()
                                  ? `Searching for "${discoverInput.trim()}"`
                                  : 'Updating library'
                              }
                              size="md"
                              className="text-[13px] font-medium text-[#5A5651] dark:text-[#9CA3AF]"
                            />
                          </div>
                        )}
                        <div
                          className={`grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-3.5 gap-y-6 sm:gap-x-5 sm:gap-y-8 lg:gap-x-7 lg:gap-y-10 transition-opacity duration-200 ${
                            isDiscoverSearching ? 'opacity-60' : 'opacity-100'
                          }`}
                        >
                          {discoverResults.map((book, idx) =>
                            renderBookGridCard(book, `disc-${book.id}`, idx)
                          )}
                        </div>

                        {discoverHasMore && (
                          <div className="pt-4 flex justify-center">
                            <button
                              type="button"
                              disabled={discoverLoading}
                              onClick={() => void loadMoreDiscoverResults()}
                              className="h-10 px-6 rounded-xl bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] text-[13px] font-semibold hover:opacity-90 disabled:opacity-70 transition-opacity inline-flex items-center justify-center cursor-pointer"
                            >
                              {discoverLoading ? (
                                <SearchingDots
                                  label="Loading more"
                                  size="sm"
                                  dotClassName="bg-current"
                                />
                              ) : (
                                'Load More Books'
                              )}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </motion.div>
                ) : activeSection === 'all-books' ? (
                  /* ALL BOOKS VIEW — MINI BOXED GRID + A-Z DIRECTORY */
                  <motion.div
                    key="dash-all-books"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{
                      duration: isMobileViewport ? 0.11 : 0.18,
                      ease: GPU_EASE,
                    }}
                    className="space-y-6 transform-gpu"
                  >
                    <div className="space-y-4 pb-5 border-b border-[#141414]/10 dark:border-white/8">
                      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                        <div>
                          <div className="flex flex-wrap items-baseline gap-3">
                            <h1 className="font-display font-bold text-[25px] sm:text-[32px] tracking-[-0.02em] text-[#141414] dark:text-[#F9FAFB]">
                              All Books · A–Z Index
                            </h1>
                            <span className="inline-flex items-center h-7 px-2.5 rounded-lg bg-[#ECE7E2]/90 dark:bg-[#15171D] border border-[#141414]/12 dark:border-white/12 text-[12.5px] font-semibold tabular-nums text-[#141414] dark:text-[#F3F4F6]">
                              {allBooksLoading && sortedAllBooks.length === 0
                                ? 'Loading...'
                                : `${sortedAllBooks.length} ${
                                    sortedAllBooks.length === 1 ? 'book' : 'books'
                                  }`}
                            </span>
                          </div>
                          <p className="text-[14px] text-[#55514C] dark:text-[#9CA3AF] mt-1">
                            {allBooksLetter === 'All'
                              ? 'Browse the full library alphabetically in compact edition boxes.'
                              : `Showing books starting with "${allBooksLetter}" in compact edition boxes.`}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setAllBooksOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))
                          }
                          aria-label="Toggle alphabetical sort direction"
                          className="h-9 px-3.5 rounded-xl bg-[#ECE7E2]/90 dark:bg-[#15171D] border border-[#141414]/15 dark:border-white/12 text-[12.5px] font-semibold text-[#141414] dark:text-[#F3F4F6] hover:border-[#141414]/45 dark:hover:border-[#00A9B5] inline-flex items-center gap-2 self-start sm:self-auto transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <ArrowUpDown className="w-3.5 h-3.5 text-[#00A9B5]" />
                          <span>{allBooksOrder === 'asc' ? 'Order: A → Z' : 'Order: Z → A'}</span>
                        </button>
                      </div>

                      {/* Interactive A–Z Filter Bar */}
                      <div
                        role="tablist"
                        aria-label="Filter All Books by Starting Letter"
                        className="flex items-center sm:flex-wrap gap-1.5 sm:gap-1 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 pb-1 sm:pb-0"
                      >
                        {ALPHABET_LETTERS.map((letter) => {
                          const active = allBooksLetter === letter;
                          return (
                            <button
                              key={`az-${letter}`}
                              type="button"
                              onClick={() => setAllBooksLetter(letter)}
                              className={`h-8 shrink-0 ${
                                letter === 'All' ? 'px-3' : 'w-8'
                              } rounded-lg text-[12px] font-semibold tabular-nums transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[#141414] text-[#F5F2EE] dark:bg-[#00A9B5] dark:text-white'
                                  : 'bg-[#ECE7E2]/75 dark:bg-[#15171D] text-[#4E4A45] dark:text-[#9CA3AF] border border-[#141414]/10 dark:border-white/8 hover:text-[#141414] dark:hover:text-white'
                              }`}
                            >
                              {letter}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {allBooksLoading && allBooksList.length === 0 ? (
                      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-3 sm:gap-3.5">
                        {Array.from({ length: 14 }).map((_, idx) => (
                          <div
                            key={`ab-skel-${idx}`}
                            className="rounded-xl border border-[#141414]/10 dark:border-white/8 bg-[#ECE7E2]/60 dark:bg-[#15171D] p-2.5 space-y-2 animate-pulse"
                          >
                            <div className="w-full aspect-[0.68] rounded-md bg-[#CFC8BF] dark:bg-[#1E2129]" />
                            <div className="h-3 w-4/5 bg-[#CFC8BF] dark:bg-[#1E2129] rounded" />
                            <div className="h-2.5 w-3/5 bg-[#CFC8BF] dark:bg-[#1E2129] rounded" />
                          </div>
                        ))}
                      </div>
                    ) : sortedAllBooks.length === 0 ? (
                      <div className="rounded-xl border border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2]/60 dark:bg-[#15171D] p-8 text-center">
                        <p className="font-display font-bold text-[16px] text-[#141414] dark:text-[#F9FAFB]">
                          No books found starting with &ldquo;{allBooksLetter}&rdquo;
                        </p>
                        <p className="text-[13.5px] text-[#55514C] dark:text-[#9CA3AF] mt-1">
                          Try another letter or return to All Books.
                        </p>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-3 sm:gap-3.5">
                          {sortedAllBooks.map((book, idx) =>
                            renderMiniBoxCard(book, `ab-${allBooksLetter}-${book.id}-${idx}`, idx)
                          )}
                        </div>

                        {allBooksHasMore && (
                          <div className="pt-4 flex justify-center">
                            <button
                              type="button"
                              disabled={allBooksLoading}
                              onClick={() => void loadMoreAllBooks()}
                              className="h-10 px-6 rounded-xl bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] text-[13px] font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
                            >
                              {allBooksLoading ? 'Loading...' : 'Load More Books'}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </motion.div>
                ) : activeSection === 'categories' ? (
                  /* CATEGORIES VIEW */
                  <motion.div
                    key="dash-categories"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{
                      duration: isMobileViewport ? 0.11 : 0.18,
                      ease: GPU_EASE,
                    }}
                    className="space-y-6 transform-gpu"
                  >
                    {/* Header & Subject Directory Toggle */}
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#141414]/10 dark:border-white/8">
                      <div>
                        <h1 className="font-display font-bold text-[25px] sm:text-[32px] tracking-[-0.02em] text-[#141414] dark:text-[#F9FAFB]">
                          Categories
                        </h1>
                        <p className="text-[14px] text-[#55514C] dark:text-[#9CA3AF] mt-1 tabular-nums">
                          {CATEGORY_SHOWCASE.length} curated subjects across fiction, science, history, and craft.
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => setCategoriesExpanded((prev) => !prev)}
                        className="h-9 px-3.5 rounded-xl border border-[#141414]/15 dark:border-white/15 bg-[#ECE7E2]/90 dark:bg-[#15171D] text-[12.5px] font-semibold text-[#141414] dark:text-[#F3F4F6] hover:border-[#141414]/40 dark:hover:border-white/30 inline-flex items-center gap-1.5 self-start sm:self-auto transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <LayoutGrid className="w-3.5 h-3.5" />
                        <span>{categoriesExpanded ? 'Hide Subject Index' : 'All 16 Subjects'}</span>
                        {categoriesExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    {/* Horizontal Quick Subject Ribbon (keeps books immediately above the fold) */}
                    <div
                      role="tablist"
                      aria-label="Browse book categories"
                      className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-1 px-1 pb-1"
                    >
                      {CATEGORY_SHOWCASE.map((cat) => {
                        const active = selectedCategoryId === cat.id;
                        return (
                          <button
                            key={cat.id}
                            role="tab"
                            type="button"
                            aria-selected={active}
                            onClick={() => {
                              setSelectedCategoryId(cat.id);
                              setCategoryFilterQuery('');
                            }}
                            className={`h-9 px-3.5 rounded-xl text-[13px] font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#141414] text-[#F5F2EE] border-[#141414] dark:bg-[#F3F4F6] dark:text-[#111318] dark:border-[#F3F4F6]'
                                : 'bg-[#ECE7E2]/70 dark:bg-[#15171D] text-[#4E4A45] dark:text-[#9CA3AF] border-[#141414]/10 dark:border-white/10 hover:border-[#141414]/35 dark:hover:border-white/25 hover:text-[#141414] dark:hover:text-white'
                            }`}
                          >
                            {cat.label}
                          </button>
                        );
                      })}
                    </div>

                    {/* Optional Expandable Full 16-Subject Index */}
                    <AnimatePresence initial={false}>
                      {categoriesExpanded && (
                        <motion.div
                          initial={{ opacity: 0, y: -6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.18, ease: GPU_EASE }}
                          className="rounded-2xl border border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2]/75 dark:bg-[#15171D] p-3.5 sm:p-4"
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                            {CATEGORY_SHOWCASE.map((cat) => {
                              const active = selectedCategoryId === cat.id;
                              return (
                                <button
                                  key={`dir-${cat.id}`}
                                  type="button"
                                  onClick={() => {
                                    setSelectedCategoryId(cat.id);
                                    setCategoryFilterQuery('');
                                    setCategoriesExpanded(false);
                                  }}
                                  className={`text-left px-3 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                                    active
                                      ? 'bg-[#141414] text-[#F5F2EE] border-[#141414] dark:bg-[#F3F4F6] dark:text-[#111318] dark:border-[#F3F4F6]'
                                      : 'bg-white/60 dark:bg-white/[0.03] text-[#141414] dark:text-[#F3F4F6] border-[#141414]/8 dark:border-white/8 hover:border-[#141414]/30 dark:hover:border-white/25'
                                  }`}
                                >
                                  <div className="font-display font-bold text-[13px] leading-snug truncate">
                                    {cat.label}
                                  </div>
                                  <div
                                    className={`text-[11.5px] leading-snug line-clamp-1 mt-0.5 ${
                                      active
                                        ? 'text-[#D6D0C9] dark:text-[#4B5563]'
                                        : 'text-[#5E5A54] dark:text-[#9CA3AF]'
                                    }`}
                                  >
                                    {cat.subtitle}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {/* Active Subject Context Bar + Filter & Sort */}
                    <div className="rounded-2xl border border-[#141414]/10 dark:border-white/10 bg-[#ECE7E2]/70 dark:bg-[#15171D] px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-2.5">
                          <h2 className="font-display font-bold text-[18px] sm:text-[20px] tracking-[-0.015em] text-[#141414] dark:text-[#F9FAFB]">
                            {activeCategoryMeta.label}
                          </h2>
                          {!categoryLoading && (
                            <span className="text-[12.5px] font-medium text-[#5A5651] dark:text-[#9CA3AF] tabular-nums">
                              {filteredCategoryBooks.length}{' '}
                              {filteredCategoryBooks.length === 1 ? 'title' : 'titles'}
                            </span>
                          )}
                        </div>
                        <p className="text-[13px] text-[#55514C] dark:text-[#9CA3AF] mt-0.5">
                          {activeCategoryMeta.subtitle}
                        </p>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 shrink-0">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-[#5E5A54] dark:text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={categoryFilterQuery}
                            onChange={(e) => setCategoryFilterQuery(e.target.value)}
                            placeholder={`Filter ${activeCategoryMeta.label}...`}
                            aria-label={`Filter books in ${activeCategoryMeta.label}`}
                            className="w-full sm:w-[220px] h-9.5 pl-8.5 pr-8 rounded-xl border border-[#141414]/14 dark:border-white/12 bg-white/90 dark:bg-[#14161D] text-[13px] text-[#141414] dark:text-[#F3F4F6] placeholder:text-[#6E6963] dark:placeholder:text-[#6B7280] focus:outline-none focus:bg-white dark:focus:bg-[#181B24] focus:border-[#008C96] dark:focus:border-[#00A9B5] focus:ring-2 focus:ring-[#00A9B5]/15 transition-all"
                          />
                          {categoryFilterQuery && (
                            <button
                              type="button"
                              onClick={() => setCategoryFilterQuery('')}
                              aria-label="Clear category filter"
                              className="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full inline-flex items-center justify-center text-[#6E6963] hover:bg-[#141414]/8 dark:hover:bg-white/10 hover:text-[#141414] dark:hover:text-white transition-colors cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white/75 dark:bg-[#0F1115] border border-[#141414]/12 dark:border-white/12 self-start sm:self-auto">
                          {(
                            [
                              { id: 'default', label: 'Featured' },
                              { id: 'rating', label: 'Top Rated' },
                              { id: 'newest', label: 'Newest' },
                              { id: 'title', label: 'A–Z' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setCategorySort(opt.id)}
                              className={`h-7 px-2.5 rounded-lg text-[12px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                categorySort === opt.id
                                  ? 'bg-[#141414] text-[#F5F2EE] dark:bg-[#F3F4F6] dark:text-[#111318]'
                                  : 'text-[#55514C] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {categoryLoading ? (
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-3.5 gap-y-6 sm:gap-x-5 sm:gap-y-8 lg:gap-x-7 lg:gap-y-10">
                        {Array.from({ length: 8 }).map((_, idx) => (
                          <div key={`cat-skel-${idx}`} className="space-y-3 animate-pulse">
                            <div className="w-full aspect-[0.68] rounded-md bg-[#CFC8BF] dark:bg-[#1E2129]" />
                            <div className="h-3 w-24 rounded bg-[#CFC8BF] dark:bg-[#1E2129]" />
                            <div className="h-4 w-4/5 rounded bg-[#CFC8BF] dark:bg-[#1E2129]" />
                          </div>
                        ))}
                      </div>
                    ) : filteredCategoryBooks.length === 0 ? (
                      <div className="py-14 text-center space-y-3 rounded-2xl bg-[#ECE7E2]/65 dark:bg-[#15171D] border border-[#141414]/10 dark:border-white/10 px-6">
                        <h3 className="font-display font-bold text-[17px] text-[#141414] dark:text-[#F9FAFB]">
                          No matching titles in {activeCategoryMeta.label}
                        </h3>
                        <p className="text-[13.5px] text-[#55514C] dark:text-[#9CA3AF]">
                          Try a different keyword or clear the filter to view all books in this subject.
                        </p>
                        <button
                          type="button"
                          onClick={() => setCategoryFilterQuery('')}
                          className="h-9 px-4 rounded-xl bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] text-[13px] font-semibold cursor-pointer hover:opacity-90"
                        >
                          Clear Filter
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-3.5 gap-y-6 sm:gap-x-5 sm:gap-y-8 lg:gap-x-7 lg:gap-y-10">
                        {filteredCategoryBooks.map((book, idx) =>
                          renderBookGridCard(book, `cat-${selectedCategoryId}-${book.id}`, idx)
                        )}
                      </div>
                    )}
                  </motion.div>
                ) : activeSection === 'trending' ? (
                  /* TRENDING VIEW */
                  <motion.div
                    key="dash-trending"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{
                      duration: isMobileViewport ? 0.11 : 0.18,
                      ease: GPU_EASE,
                    }}
                    className="space-y-7 transform-gpu"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#141414]/10 dark:border-white/8">
                      <div>
                        <h1 className="font-display font-bold text-[25px] sm:text-[32px] tracking-[-0.02em] text-[#141414] dark:text-[#F9FAFB]">
                          Trending Now
                        </h1>
                        <p className="text-[14px] text-[#55514C] dark:text-[#9CA3AF] mt-1">
                          Most-read editions and top-rated picks across OpenPages.
                        </p>
                      </div>

                      <div className="inline-flex max-w-full overflow-x-auto no-scrollbar items-center gap-1 p-1 rounded-xl bg-[#ECE7E2]/90 dark:bg-[#15171D] border border-[#141414]/10 dark:border-white/10 self-start sm:self-auto">
                        {TRENDING_TABS.map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setTrendingTab(tab.id)}
                            className={`h-8 px-3 sm:px-3.5 rounded-lg text-[12px] sm:text-[12.5px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              trendingTab === tab.id
                                ? 'bg-[#141414] text-[#F5F2EE] dark:bg-[#F3F4F6] dark:text-[#111318]'
                                : 'text-[#4E4A45] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Subtle Discipline Filter Strip */}
                    {!trendingLoading && trendingAvailableCategories.length > 2 && (
                      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-1 px-1">
                        {trendingAvailableCategories.map((cat) => {
                          const active = trendingCategoryFilter === cat;
                          return (
                            <button
                              key={`tr-cat-${cat}`}
                              type="button"
                              onClick={() => setTrendingCategoryFilter(cat)}
                              className={`h-8 px-3 rounded-lg text-[12.5px] font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[#141414] text-[#F5F2EE] border-[#141414] dark:bg-[#F3F4F6] dark:text-[#111318] dark:border-[#F3F4F6]'
                                  : 'bg-transparent text-[#55514C] dark:text-[#9CA3AF] border-[#141414]/12 dark:border-white/12 hover:border-[#141414]/35 dark:hover:border-white/30'
                              }`}
                            >
                              {cat}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {trendingLoading ? (
                      <div className="space-y-6">
                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                          {Array.from({ length: 3 }).map((_, idx) => (
                            <div
                              key={`tr-top-skel-${idx}`}
                              className="rounded-2xl border border-[#141414]/10 dark:border-white/10 bg-[#ECE7E2]/70 dark:bg-[#15171D] p-4 flex gap-4 animate-pulse"
                            >
                              <div className="w-[84px] aspect-[0.68] rounded-md bg-[#CFC8BF] dark:bg-[#1E2129] shrink-0" />
                              <div className="flex-1 space-y-2.5 py-1">
                                <div className="h-3 w-16 rounded bg-[#CFC8BF] dark:bg-[#1E2129]" />
                                <div className="h-4 w-4/5 rounded bg-[#CFC8BF] dark:bg-[#1E2129]" />
                                <div className="h-3 w-1/2 rounded bg-[#CFC8BF] dark:bg-[#1E2129]" />
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-3.5 gap-y-6 sm:gap-x-5 sm:gap-y-8 lg:gap-x-7 lg:gap-y-10">
                          {Array.from({ length: 8 }).map((_, idx) => (
                            <div key={`tr-skel-${idx}`} className="space-y-3 animate-pulse">
                              <div className="w-full aspect-[0.68] rounded-md bg-[#CFC8BF] dark:bg-[#1E2129]" />
                              <div className="h-3 w-24 rounded bg-[#CFC8BF] dark:bg-[#1E2129]" />
                              <div className="h-4 w-4/5 rounded bg-[#CFC8BF] dark:bg-[#1E2129]" />
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-8">
                        {/* Top 3 Chart Leaders Spotlight */}
                        {filteredTrendingBooks.length >= 3 && (
                          <section className="space-y-3.5">
                            <div className="flex items-baseline justify-between">
                              <h2 className="font-display font-bold text-[15px] uppercase tracking-[0.08em] text-[#55514C] dark:text-[#9CA3AF]">
                                Top 3 Right Now
                              </h2>
                              <span className="text-[12px] font-medium text-[#6A655F] dark:text-[#6B7280] tabular-nums">
                                Ranked #01 – #03
                              </span>
                            </div>

                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                              {filteredTrendingBooks.slice(0, 3).map((book, idx) => {
                                const isSaved = savedIds.includes(book.id);
                                return (
                                  <article
                                    key={`tr-top-${trendingTab}-${book.id}`}
                                    onMouseEnter={() => warmBookForReader(book)}
                                    className="rounded-2xl border border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2]/80 dark:bg-[#15171D] hover:border-[#141414]/35 dark:hover:border-white/25 transition-colors p-4 flex gap-4 items-stretch"
                                  >
                                    <TiltBookCard
                                      ariaLabel={`Inspect ${book.title}`}
                                      onClick={() => handleOpenBookDetail(book)}
                                      tiltIntensity={5}
                                      className="w-[82px] sm:w-[92px] aspect-[0.68] shrink-0 self-center"
                                    >
                                      <BookCoverArt
                                        id={book.id}
                                        coverUrl={book.coverUrl}
                                        title={book.title}
                                        author={book.author}
                                        accentHex={book.accentHex}
                                      />
                                    </TiltBookCard>

                                    <div className="min-w-0 flex-1 flex flex-col justify-between gap-2.5">
                                      <div className="space-y-1">
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="font-display font-black text-[20px] leading-none tracking-[-0.03em] text-[#008C96] dark:text-[#00A9B5] tabular-nums">
                                            {String(idx + 1).padStart(2, '0')}
                                          </span>
                                          <span className="text-[11.5px] font-medium text-[#5A5651] dark:text-[#9CA3AF] tabular-nums inline-flex items-center gap-1 truncate">
                                            <span>{book.category}</span>
                                            {book.rating && (
                                              <>
                                                <span aria-hidden="true">·</span>
                                                <span className="inline-flex items-center gap-0.5 font-semibold text-[#141414] dark:text-[#F3F4F6]">
                                                  <Star className="w-3 h-3 fill-current" />
                                                  {book.rating}
                                                </span>
                                              </>
                                            )}
                                          </span>
                                        </div>

                                        <button
                                          type="button"
                                          onClick={() => handleOpenBookDetail(book)}
                                          className="block text-left font-display font-bold text-[15.5px] leading-snug text-[#141414] dark:text-[#F9FAFB] hover:underline line-clamp-2 cursor-pointer"
                                          title={book.title}
                                        >
                                          {book.title}
                                        </button>

                                        <div className="text-[12.5px] text-[#55514C] dark:text-[#9CA3AF] truncate">
                                          {book.author} · {book.year}
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-2 pt-1">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            onRegisterBooks([book]);
                                            onReadBook(book.id);
                                          }}
                                          className="h-8 px-3 rounded-lg bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] hover:bg-[#00A9B5] dark:hover:bg-[#00A9B5] dark:hover:text-white text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                                        >
                                          <BookOpen className="w-3.5 h-3.5" />
                                          <span>Read</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleOpenBookDetail(book)}
                                          className="h-8 px-2.5 rounded-lg border border-[#141414]/15 dark:border-white/15 text-[12px] font-semibold text-[#141414] dark:text-[#E5E7EB] hover:border-[#141414]/40 dark:hover:border-white/35 transition-colors cursor-pointer whitespace-nowrap"
                                        >
                                          Details
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => onToggleSave(book.id)}
                                          aria-label={
                                            isSaved
                                              ? `Remove ${book.title} from My Library`
                                              : `Save ${book.title} to My Library`
                                          }
                                          className={`ml-auto w-8 h-8 rounded-lg inline-flex items-center justify-center border transition-colors cursor-pointer shrink-0 ${
                                            isSaved
                                              ? 'border-[#F7E300] bg-[#F7E300] text-[#141414]'
                                              : 'border-[#141414]/15 dark:border-white/15 text-[#4E4A45] dark:text-[#9CA3AF] hover:border-[#141414]/40 dark:hover:border-white/35'
                                          }`}
                                        >
                                          <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-current' : ''}`} />
                                        </button>
                                      </div>
                                    </div>
                                  </article>
                                );
                              })}
                            </div>
                          </section>
                        )}

                        {/* Remaining Ranked Trending Catalog (clean unobstructed covers) */}
                        {filteredTrendingBooks.length > 0 && (
                          <section className="space-y-4">
                            {filteredTrendingBooks.length >= 3 && (
                              <div className="flex items-baseline justify-between pt-1 border-t border-[#141414]/10 dark:border-white/8">
                                <h2 className="font-display font-bold text-[15px] uppercase tracking-[0.08em] text-[#55514C] dark:text-[#9CA3AF] pt-4">
                                  More Trending Titles
                                </h2>
                                <span className="text-[12px] font-medium text-[#6A655F] dark:text-[#6B7280] tabular-nums">
                                  #04 – #{String(filteredTrendingBooks.length).padStart(2, '0')}
                                </span>
                              </div>
                            )}

                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-3.5 gap-y-6 sm:gap-x-5 sm:gap-y-8 lg:gap-x-7 lg:gap-y-10">
                              {(filteredTrendingBooks.length >= 3
                                ? filteredTrendingBooks.slice(3)
                                : filteredTrendingBooks
                              ).map((book, idx) => {
                                const rankNum =
                                  filteredTrendingBooks.length >= 3 ? idx + 4 : idx + 1;
                                const isSaved = savedIds.includes(book.id);
                                return (
                                  <article
                                    key={`tr-chart-${trendingTab}-${book.id}`}
                                    onMouseEnter={() => warmBookForReader(book)}
                                    className="group flex flex-col"
                                  >
                                    <div className="relative">
                                      <TiltBookCard
                                        ariaLabel={`Inspect ${book.title} by ${book.author}`}
                                        onClick={() => handleOpenBookDetail(book)}
                                        tiltIntensity={6}
                                        className="w-full aspect-[0.68]"
                                      >
                                        <BookCoverArt
                                          id={book.id}
                                          coverUrl={book.coverUrl}
                                          title={book.title}
                                          author={book.author}
                                          accentHex={book.accentHex}
                                        />
                                      </TiltBookCard>

                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onToggleSave(book.id);
                                        }}
                                        aria-label={
                                          isSaved
                                            ? `Remove ${book.title} from My Library`
                                            : `Add ${book.title} to My Library`
                                        }
                                        className={`sm:hidden absolute top-2 right-2 z-20 w-7 h-7 rounded-lg inline-flex items-center justify-center shadow-sm transition-colors cursor-pointer ${
                                          isSaved
                                            ? 'bg-[#F7E300] text-[#141414]'
                                            : 'bg-[#141414]/75 text-white'
                                        }`}
                                      >
                                        <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-current' : ''}`} />
                                      </button>

                                      <div className="hidden sm:flex opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-150 absolute bottom-2.5 inset-x-2.5 z-20 items-center justify-between gap-2">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            onRegisterBooks([book]);
                                            onReadBook(book.id);
                                          }}
                                          className="h-8 px-3 rounded-lg bg-[#141414]/95 dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] hover:bg-[#00A9B5] dark:hover:bg-[#00A9B5] dark:hover:text-white text-[11.5px] font-semibold inline-flex items-center gap-1.5 shadow-md transition-colors cursor-pointer"
                                        >
                                          <BookOpen className="w-3.5 h-3.5" />
                                          <span>Read</span>
                                        </button>

                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            onToggleSave(book.id);
                                          }}
                                          aria-label={
                                            isSaved
                                              ? `Remove ${book.title} from My Library`
                                              : `Add ${book.title} to My Library`
                                          }
                                          className={`w-8 h-8 rounded-lg inline-flex items-center justify-center shadow-md transition-colors cursor-pointer ${
                                            isSaved
                                              ? 'bg-[#F7E300] text-[#141414]'
                                              : 'bg-white/95 dark:bg-[#1E2129]/95 text-[#141414] dark:text-[#F3F4F6] hover:bg-[#141414] hover:text-[#F5F2EE] dark:hover:bg-[#00A9B5]'
                                          }`}
                                        >
                                          <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-current' : ''}`} />
                                        </button>
                                      </div>
                                    </div>

                                    <div className="mt-2.5 sm:mt-3 space-y-1">
                                      <div className="flex items-center gap-1.5 text-[11px] sm:text-[11.5px] text-[#5A5651] dark:text-[#9CA3AF] tabular-nums truncate">
                                        <span className="font-mono font-bold text-[#008C96] dark:text-[#00A9B5]">
                                          #{String(rankNum).padStart(2, '0')}
                                        </span>
                                        <span aria-hidden="true">·</span>
                                        <span className="truncate">{book.category}</span>
                                        {book.rating && (
                                          <>
                                            <span aria-hidden="true">·</span>
                                            <span className="inline-flex items-center gap-0.5 font-semibold text-[#141414] dark:text-[#F3F4F6] shrink-0">
                                              <Star className="w-3 h-3 fill-current" />
                                              {book.rating}
                                            </span>
                                          </>
                                        )}
                                      </div>

                                      <button
                                        type="button"
                                        onClick={() => handleOpenBookDetail(book)}
                                        className="block text-left font-display font-bold text-[14px] sm:text-[15.5px] leading-[1.28] text-[#141414] dark:text-[#F5F5F4] group-hover:underline underline-offset-3 line-clamp-2 cursor-pointer"
                                        title={book.title}
                                      >
                                        {book.title}
                                      </button>

                                      <div className="text-[12px] sm:text-[13px] text-[#55514C] dark:text-[#9CA3AF] truncate">
                                        {book.author}
                                      </div>
                                    </div>
                                  </article>
                                );
                              })}
                            </div>
                          </section>
                        )}
                      </div>
                    )}
                  </motion.div>
                ) : activeSection === 'my-library' ? (
                  /* MY LIBRARY VIEW */
                  <motion.div
                    key="dash-my-library"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{
                      duration: isMobileViewport ? 0.11 : 0.18,
                      ease: GPU_EASE,
                    }}
                    className="space-y-6 transform-gpu"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#141414]/10 dark:border-white/8">
                      <div>
                        <h1 className="font-display font-bold text-[25px] sm:text-[32px] tracking-[-0.02em] text-[#141414] dark:text-[#F9FAFB]">
                          My Library
                        </h1>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13.5px] text-[#55514C] dark:text-[#9CA3AF] mt-1 tabular-nums">
                          <span>
                            <strong className="font-semibold text-[#141414] dark:text-[#F3F4F6]">
                              {savedBooks.length}
                            </strong>{' '}
                            {savedBooks.length === 1 ? 'saved book' : 'saved books'}
                          </span>
                          {libraryProgressSummary.inProgress > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{libraryProgressSummary.inProgress} in progress</span>
                            </>
                          )}
                          {libraryProgressSummary.completed > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{libraryProgressSummary.completed} completed</span>
                            </>
                          )}
                        </div>
                      </div>

                      {savedBooks.length > 0 && (
                        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#ECE7E2]/90 dark:bg-[#15171D] border border-[#141414]/10 dark:border-white/10 self-start sm:self-auto">
                          <button
                            type="button"
                            onClick={() => setLibraryViewMode('grid')}
                            aria-label="Grid view"
                            className={`h-8 px-3 rounded-lg text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                              libraryViewMode === 'grid'
                                ? 'bg-[#141414] text-[#F5F2EE] dark:bg-[#F3F4F6] dark:text-[#111318]'
                                : 'text-[#55514C] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white'
                            }`}
                          >
                            <LayoutGrid className="w-3.5 h-3.5" />
                            <span>Grid</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setLibraryViewMode('list')}
                            aria-label="List view"
                            className={`h-8 px-3 rounded-lg text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                              libraryViewMode === 'list'
                                ? 'bg-[#141414] text-[#F5F2EE] dark:bg-[#F3F4F6] dark:text-[#111318]'
                                : 'text-[#55514C] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white'
                            }`}
                          >
                            <List className="w-3.5 h-3.5" />
                            <span>Shelf List</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {savedBooks.length === 0 ? (
                      <div className="py-16 text-center space-y-4 rounded-2xl bg-[#ECE7E2]/65 dark:bg-[#15171D] border border-[#141414]/10 dark:border-white/10 px-6">
                        <h2 className="font-display font-bold text-[19px] text-[#141414] dark:text-[#F9FAFB]">
                          Your library is empty
                        </h2>
                        <p className="text-[14.5px] text-[#55514C] dark:text-[#9CA3AF] max-w-[400px] mx-auto">
                          Save any book while browsing to keep it right here for quick access.
                        </p>
                        <button
                          type="button"
                          onClick={() => selectSection('all-books')}
                          className="h-10 px-6 rounded-xl bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] text-[13.5px] font-semibold cursor-pointer hover:opacity-90 transition-opacity"
                        >
                          Browse All Books
                        </button>
                      </div>
                    ) : (
                      <>
                        {/* Interactive Search, Category Filter & Sort Toolbar */}
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 min-w-0">
                            <div className="relative w-full sm:max-w-[280px]">
                              <Search className="w-3.5 h-3.5 text-[#5E5A54] dark:text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                type="text"
                                value={libraryQuery}
                                onChange={(e) => setLibraryQuery(e.target.value)}
                                placeholder="Search saved books..."
                                aria-label="Search saved books in My Library"
                                className="w-full h-9.5 pl-8.5 pr-8 rounded-xl border border-[#141414]/14 dark:border-white/12 bg-white/90 dark:bg-[#15171D] text-[13px] text-[#141414] dark:text-[#F3F4F6] placeholder:text-[#6E6963] dark:placeholder:text-[#6B7280] focus:outline-none focus:bg-white dark:focus:bg-[#181B24] focus:border-[#008C96] dark:focus:border-[#00A9B5] focus:ring-2 focus:ring-[#00A9B5]/15 transition-all"
                              />
                              {libraryQuery && (
                                <button
                                  type="button"
                                  onClick={() => setLibraryQuery('')}
                                  aria-label="Clear library search"
                                  className="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full inline-flex items-center justify-center text-[#6E6963] hover:bg-[#141414]/8 dark:hover:bg-white/10 hover:text-[#141414] dark:hover:text-white transition-colors cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>

                            {libraryCategories.length > 2 && (
                              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                                {libraryCategories.map((cat) => (
                                  <button
                                    key={`lib-cat-${cat}`}
                                    type="button"
                                    onClick={() => setLibraryCategory(cat)}
                                    className={`h-8 px-3 rounded-lg text-[12px] font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                                      libraryCategory === cat
                                        ? 'bg-[#141414] text-[#F5F2EE] border-[#141414] dark:bg-[#F3F4F6] dark:text-[#111318] dark:border-[#F3F4F6]'
                                        : 'bg-[#ECE7E2]/65 dark:bg-[#15171D] text-[#55514C] dark:text-[#9CA3AF] border-[#141414]/10 dark:border-white/10 hover:border-[#141414]/35 dark:hover:border-white/25'
                                    }`}
                                  >
                                    {cat}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#ECE7E2]/85 dark:bg-[#15171D] border border-[#141414]/10 dark:border-white/10 self-start lg:self-auto overflow-x-auto max-w-full no-scrollbar">
                            {(
                              [
                                { id: 'recent', label: 'Saved Order' },
                                { id: 'progress', label: 'Progress' },
                                { id: 'title', label: 'Title A–Z' },
                                { id: 'author', label: 'Author' },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setLibrarySort(opt.id)}
                                className={`h-7 px-2.5 rounded-lg text-[12px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                                  librarySort === opt.id
                                    ? 'bg-[#141414] text-[#F5F2EE] dark:bg-[#F3F4F6] dark:text-[#111318]'
                                    : 'text-[#55514C] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {filteredLibraryBooks.length === 0 ? (
                          <div className="py-14 text-center space-y-3 rounded-2xl bg-[#ECE7E2]/65 dark:bg-[#15171D] border border-[#141414]/10 dark:border-white/10 px-6">
                            <h2 className="font-display font-bold text-[17px] text-[#141414] dark:text-[#F9FAFB]">
                              No saved books match your filter
                            </h2>
                            <p className="text-[13.5px] text-[#55514C] dark:text-[#9CA3AF]">
                              Reset your search or category filter to see all {savedBooks.length} saved books.
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                setLibraryQuery('');
                                setLibraryCategory('All');
                              }}
                              className="h-9 px-4 rounded-xl bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] text-[13px] font-semibold cursor-pointer hover:opacity-90"
                            >
                              Clear Filters
                            </button>
                          </div>
                        ) : libraryViewMode === 'list' ? (
                          <div className="rounded-2xl border border-[#141414]/10 dark:border-white/10 bg-[#ECE7E2]/70 dark:bg-[#15171D] divide-y divide-[#141414]/10 dark:divide-white/8 overflow-hidden">
                            {filteredLibraryBooks.map((book) => {
                              const progressEntry = readingProgressByBookId.get(book.id);
                              return (
                                <div
                                  key={`lib-list-${book.id}`}
                                  onMouseEnter={() => warmBookForReader(book)}
                                  className="p-3.5 sm:p-4 flex items-center gap-3.5 sm:gap-4 hover:bg-black/[0.025] dark:hover:bg-white/[0.025] transition-colors"
                                >
                                  <button
                                    type="button"
                                    onClick={() => handleOpenBookDetail(book)}
                                    className="w-[54px] sm:w-[62px] aspect-[0.68] rounded-md overflow-hidden shrink-0 cursor-pointer shadow-sm"
                                    aria-label={`Open ${book.title}`}
                                  >
                                    <BookCoverArt
                                      id={book.id}
                                      coverUrl={book.coverUrl}
                                      title={book.title}
                                      author={book.author}
                                      accentHex={book.accentHex}
                                    />
                                  </button>

                                  <div className="min-w-0 flex-1 space-y-1">
                                    <div className="text-[11.5px] text-[#5A5651] dark:text-[#9CA3AF] tabular-nums truncate">
                                      {book.category} · {book.year}
                                      {book.pages ? ` · ${book.pages} pages` : ''}
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenBookDetail(book)}
                                      className="block text-left font-display font-bold text-[15px] sm:text-[16px] leading-snug text-[#141414] dark:text-[#F9FAFB] hover:underline truncate cursor-pointer"
                                    >
                                      {book.title}
                                    </button>
                                    <div className="text-[12.5px] text-[#55514C] dark:text-[#9CA3AF] truncate">
                                      {book.author}
                                    </div>

                                    {progressEntry && (
                                      <div className="pt-1 max-w-[260px] space-y-1">
                                        <div className="flex items-center justify-between text-[11px] text-[#5A5651] dark:text-[#9CA3AF] tabular-nums">
                                          <span>
                                            Page {progressEntry.state.pageIndex + 1} of{' '}
                                            {progressEntry.state.totalPages}
                                          </span>
                                          <span className="font-semibold text-[#008C96] dark:text-[#00A9B5]">
                                            {progressEntry.progressPct}%
                                          </span>
                                        </div>
                                        <div className="h-1 w-full rounded-full bg-[#141414]/12 dark:bg-white/10 overflow-hidden">
                                          <div
                                            className="h-full rounded-full bg-[#00A9B5]"
                                            style={{ width: `${progressEntry.progressPct}%` }}
                                          />
                                        </div>
                                      </div>
                                    )}
                                  </div>

                                  <div className="flex flex-col sm:flex-row items-end sm:items-center gap-2 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onRegisterBooks([book]);
                                        onReadBook(book.id);
                                      }}
                                      className="h-8 px-3.5 rounded-lg bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] hover:bg-[#00A9B5] dark:hover:bg-[#00A9B5] dark:hover:text-white text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                                    >
                                      <BookOpen className="w-3.5 h-3.5" />
                                      <span>
                                        {progressEntry && progressEntry.progressPct < 100
                                          ? 'Continue'
                                          : 'Read'}
                                      </span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => onToggleSave(book.id)}
                                      aria-label={`Remove ${book.title} from My Library`}
                                      className="h-8 px-2.5 rounded-lg border border-[#141414]/15 dark:border-white/15 text-[12px] font-medium text-[#5A5651] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white hover:border-[#141414]/35 dark:hover:border-white/35 transition-colors cursor-pointer"
                                    >
                                      Remove
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-3.5 gap-y-7 sm:gap-x-5 sm:gap-y-8 lg:gap-x-7 lg:gap-y-10">
                            {filteredLibraryBooks.map((book) => {
                              const progressEntry = readingProgressByBookId.get(book.id);
                              return (
                                <article
                                  key={`lib-${book.id}`}
                                  onMouseEnter={() => warmBookForReader(book)}
                                  className="group flex flex-col justify-between"
                                >
                                  <div>
                                    <div className="relative">
                                      <TiltBookCard
                                        ariaLabel={`Inspect ${book.title} by ${book.author}`}
                                        onClick={() => handleOpenBookDetail(book)}
                                        tiltIntensity={6}
                                        className="w-full aspect-[0.68]"
                                      >
                                        <BookCoverArt
                                          id={book.id}
                                          coverUrl={book.coverUrl}
                                          title={book.title}
                                          author={book.author}
                                          accentHex={book.accentHex}
                                        />
                                      </TiltBookCard>

                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onToggleSave(book.id);
                                        }}
                                        aria-label={`Remove ${book.title} from My Library`}
                                        title="Remove from My Library"
                                        className="absolute top-2 right-2 z-20 w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#F7E300] text-[#141414] inline-flex items-center justify-center shadow-sm hover:opacity-90 transition-opacity cursor-pointer"
                                      >
                                        <Bookmark className="w-3.5 h-3.5 fill-current" />
                                      </button>
                                    </div>

                                    {progressEntry && (
                                      <div className="mt-2.5 space-y-1">
                                        <div className="flex items-center justify-between text-[11px] text-[#5A5651] dark:text-[#9CA3AF] tabular-nums">
                                          <span>
                                            {progressEntry.progressPct >= 100
                                              ? 'Completed'
                                              : `Page ${progressEntry.state.pageIndex + 1}`}
                                          </span>
                                          <span className="font-semibold text-[#008C96] dark:text-[#00A9B5]">
                                            {progressEntry.progressPct}%
                                          </span>
                                        </div>
                                        <div className="h-1 w-full rounded-full bg-[#141414]/12 dark:bg-white/10 overflow-hidden">
                                          <div
                                            className="h-full rounded-full bg-[#00A9B5]"
                                            style={{ width: `${progressEntry.progressPct}%` }}
                                          />
                                        </div>
                                      </div>
                                    )}

                                    <div className="mt-2.5 space-y-1">
                                      <div className="flex items-center gap-1.5 text-[11px] sm:text-[11.5px] text-[#5A5651] dark:text-[#9CA3AF] tabular-nums truncate">
                                        <span>{book.category}</span>
                                        <span aria-hidden="true">·</span>
                                        <span>{book.year}</span>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => handleOpenBookDetail(book)}
                                        className="block text-left font-display font-bold text-[14px] sm:text-[15.5px] leading-[1.28] text-[#141414] dark:text-[#F5F5F4] group-hover:underline underline-offset-3 line-clamp-2 cursor-pointer"
                                        title={book.title}
                                      >
                                        {book.title}
                                      </button>
                                      <div className="text-[12px] sm:text-[13px] text-[#55514C] dark:text-[#9CA3AF] truncate">
                                        {book.author}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="mt-3 pt-2.5 border-t border-[#141414]/10 dark:border-white/8 flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onRegisterBooks([book]);
                                        onReadBook(book.id);
                                      }}
                                      className="flex-1 h-8 px-2.5 rounded-lg bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] hover:bg-[#00A9B5] dark:hover:bg-[#00A9B5] dark:hover:text-white text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                                    >
                                      <BookOpen className="w-3.5 h-3.5" />
                                      <span>
                                        {progressEntry && progressEntry.progressPct < 100
                                          ? 'Continue'
                                          : 'Read'}
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenBookDetail(book)}
                                      className="h-8 px-2.5 rounded-lg border border-[#141414]/15 dark:border-white/15 text-[12px] font-semibold text-[#4E4A45] dark:text-[#D1D5DB] hover:text-[#141414] dark:hover:text-white hover:border-[#141414]/40 dark:hover:border-white/35 transition-colors cursor-pointer whitespace-nowrap"
                                    >
                                      Details
                                    </button>
                                  </div>
                                </article>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}
                  </motion.div>
                ) : activeSection === 'history' ? (
                  /* READING HISTORY VIEW */
                  <motion.div
                    key="dash-history"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{
                      duration: isMobileViewport ? 0.11 : 0.18,
                      ease: GPU_EASE,
                    }}
                    className="space-y-6 transform-gpu"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3.5 pb-5 border-b border-[#141414]/10 dark:border-white/8">
                      <div>
                        <h1 className="font-display font-bold text-[25px] sm:text-[32px] tracking-[-0.02em] text-[#141414] dark:text-[#F9FAFB]">
                          Reading History
                        </h1>
                        {readingHistoryItems.length > 0 ? (
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13.5px] text-[#55514C] dark:text-[#9CA3AF] mt-1 tabular-nums">
                            <span>
                              <strong className="font-semibold text-[#141414] dark:text-[#F3F4F6]">
                                {historySummary.inProgress}
                              </strong>{' '}
                              in progress
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              <strong className="font-semibold text-[#141414] dark:text-[#F3F4F6]">
                                {historySummary.completed}
                              </strong>{' '}
                              completed
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              <strong className="font-semibold text-[#141414] dark:text-[#F3F4F6]">
                                {historySummary.totalPagesRead.toLocaleString()}
                              </strong>{' '}
                              pages read
                            </span>
                          </div>
                        ) : (
                          <p className="text-[14px] text-[#55514C] dark:text-[#9CA3AF] mt-1">
                            Books you have opened, with your saved page and progress.
                          </p>
                        )}
                      </div>

                      {readingHistoryItems.length > 0 && (
                        <div className="flex items-center gap-2 self-start sm:self-auto">
                          {confirmClearHistory ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  clearAllReadingStates();
                                  setHistoryVersion((v) => v + 1);
                                  setConfirmClearHistory(false);
                                }}
                                className="h-9 px-3.5 rounded-xl bg-[#DC2626] text-white text-[12.5px] font-semibold hover:bg-[#B91C1C] transition-colors cursor-pointer whitespace-nowrap"
                              >
                                Confirm Clear All
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmClearHistory(false)}
                                className="h-9 px-3 rounded-xl border border-[#141414]/15 dark:border-white/15 text-[12.5px] font-semibold text-[#55514C] dark:text-[#D1D5DB] hover:text-[#141414] dark:hover:text-white cursor-pointer"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmClearHistory(true)}
                              className="h-9 px-3.5 rounded-xl border border-[#141414]/15 dark:border-white/15 bg-[#ECE7E2] dark:bg-[#15171D] text-[12.5px] font-semibold text-[#4E4A45] dark:text-[#D1D5DB] hover:text-[#141414] dark:hover:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Clear History</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {readingHistoryItems.length === 0 ? (
                      <div className="py-16 text-center space-y-4 rounded-2xl bg-[#ECE7E2]/65 dark:bg-[#15171D] border border-[#141414]/10 dark:border-white/10 px-6">
                        <h2 className="font-display font-bold text-[19px] text-[#141414] dark:text-[#F9FAFB]">
                          No reading history yet
                        </h2>
                        <p className="text-[14.5px] text-[#55514C] dark:text-[#9CA3AF] max-w-[400px] mx-auto">
                          Once you open and read a book, your reading progress and last page will appear here.
                        </p>
                        <button
                          type="button"
                          onClick={() => selectSection('home')}
                          className="h-10 px-6 rounded-xl bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] text-[13.5px] font-semibold cursor-pointer hover:opacity-90 transition-opacity"
                        >
                          Explore Books
                        </button>
                      </div>
                    ) : (
                      <>
                        {/* Filter Tabs, Search & Sort Controls */}
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 min-w-0">
                            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#ECE7E2]/90 dark:bg-[#15171D] border border-[#141414]/10 dark:border-white/10 self-start sm:self-auto">
                              {(
                                [
                                  { id: 'all', label: `All (${readingHistoryItems.length})` },
                                  { id: 'in-progress', label: `In Progress (${historySummary.inProgress})` },
                                  { id: 'completed', label: `Completed (${historySummary.completed})` },
                                ] as const
                              ).map((tab) => (
                                <button
                                  key={tab.id}
                                  type="button"
                                  onClick={() => setHistoryFilter(tab.id)}
                                  className={`h-8 px-3 rounded-lg text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                                    historyFilter === tab.id
                                      ? 'bg-[#141414] text-[#F5F2EE] dark:bg-[#F3F4F6] dark:text-[#111318]'
                                      : 'text-[#4E4A45] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white'
                                  }`}
                                >
                                  {tab.label}
                                </button>
                              ))}
                            </div>

                            <div className="relative w-full sm:max-w-[250px]">
                              <Search className="w-3.5 h-3.5 text-[#5E5A54] dark:text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                type="text"
                                value={historyQuery}
                                onChange={(e) => setHistoryQuery(e.target.value)}
                                placeholder="Filter reading history..."
                                aria-label="Filter reading history"
                                className="w-full h-9.5 pl-8.5 pr-8 rounded-xl border border-[#141414]/14 dark:border-white/12 bg-white/90 dark:bg-[#15171D] text-[13px] text-[#141414] dark:text-[#F3F4F6] placeholder:text-[#6E6963] dark:placeholder:text-[#6B7280] focus:outline-none focus:bg-white dark:focus:bg-[#181B24] focus:border-[#008C96] dark:focus:border-[#00A9B5] focus:ring-2 focus:ring-[#00A9B5]/15 transition-all"
                              />
                              {historyQuery && (
                                <button
                                  type="button"
                                  onClick={() => setHistoryQuery('')}
                                  aria-label="Clear history search"
                                  className="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full inline-flex items-center justify-center text-[#6E6963] hover:bg-[#141414]/8 dark:hover:bg-white/10 hover:text-[#141414] dark:hover:text-white transition-colors cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#ECE7E2]/85 dark:bg-[#15171D] border border-[#141414]/10 dark:border-white/10 self-start lg:self-auto">
                            {(
                              [
                                { id: 'recent', label: 'Recent' },
                                { id: 'progress', label: 'Progress' },
                                { id: 'title', label: 'Title A–Z' },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setHistorySort(opt.id)}
                                className={`h-7 px-2.5 rounded-lg text-[12px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                                  historySort === opt.id
                                    ? 'bg-[#141414] text-[#F5F2EE] dark:bg-[#F3F4F6] dark:text-[#111318]'
                                    : 'text-[#55514C] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {filteredHistoryItems.length === 0 ? (
                          <div className="py-14 text-center space-y-3 rounded-2xl bg-[#ECE7E2]/65 dark:bg-[#15171D] border border-[#141414]/10 dark:border-white/10 px-6">
                            <h2 className="font-display font-bold text-[17px] text-[#141414] dark:text-[#F9FAFB]">
                              No books in this view
                            </h2>
                            <p className="text-[13.5px] text-[#55514C] dark:text-[#9CA3AF]">
                              Switch tabs or clear your search filter to view all reading history entries.
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                setHistoryFilter('all');
                                setHistoryQuery('');
                              }}
                              className="h-9 px-4 rounded-xl bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] text-[13px] font-semibold cursor-pointer hover:opacity-90"
                            >
                              Show All History
                            </button>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {filteredHistoryItems.map(({ bookId, book, state, progressPct }) => {
                              const isCompleted = progressPct >= 100;
                              const pagesLeft = Math.max(0, state.totalPages - (state.pageIndex + 1));
                              const isSaved = savedIds.includes(book.id);
                              return (
                                <article
                                  key={`hist-${bookId}`}
                                  onMouseEnter={() => warmBookForReader(book)}
                                  className="rounded-2xl border border-[#141414]/10 dark:border-white/10 bg-[#ECE7E2]/80 dark:bg-[#15171D] hover:border-[#141414]/35 dark:hover:border-white/25 transition-colors p-4 sm:p-5 flex items-start gap-4"
                                >
                                  <TiltBookCard
                                    ariaLabel={`Inspect ${book.title}`}
                                    onClick={() => handleOpenBookDetail(book)}
                                    tiltIntensity={5}
                                    className="w-[80px] sm:w-[104px] aspect-[0.68] shrink-0"
                                  >
                                    <BookCoverArt
                                      id={book.id}
                                      coverUrl={book.coverUrl}
                                      title={book.title}
                                      author={book.author}
                                      accentHex={book.accentHex}
                                    />
                                  </TiltBookCard>

                                  <div className="min-w-0 flex-1 flex flex-col justify-between gap-3">
                                    <div className="space-y-1">
                                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] tabular-nums">
                                        <span
                                          className={`inline-flex items-center gap-1.5 font-semibold ${
                                            isCompleted
                                              ? 'text-[#15803D] dark:text-[#4ADE80]'
                                              : 'text-[#008C96] dark:text-[#00A9B5]'
                                          }`}
                                        >
                                          {isCompleted ? (
                                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                          ) : (
                                            <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />
                                          )}
                                          <span>{isCompleted ? 'Completed' : 'In Progress'}</span>
                                        </span>
                                        <span className="text-[#5E5A54] dark:text-[#9CA3AF]">
                                          {formatRelativeDay(state.updatedAt)}
                                        </span>
                                      </div>

                                      <button
                                        type="button"
                                        onClick={() => handleOpenBookDetail(book)}
                                        className="block text-left font-display font-bold text-[15.5px] sm:text-[16.5px] leading-snug text-[#141414] dark:text-[#F9FAFB] hover:underline line-clamp-2 cursor-pointer"
                                      >
                                        {book.title}
                                      </button>

                                      <div className="text-[12.5px] sm:text-[13px] text-[#55514C] dark:text-[#9CA3AF] truncate">
                                        {book.author}
                                      </div>

                                      {state.chapterTitle && (
                                        <div className="text-[12px] text-[#6A655F] dark:text-[#6B7280] truncate">
                                          {state.chapterTitle}
                                        </div>
                                      )}
                                    </div>

                                    <div className="space-y-1.5">
                                      <div className="flex items-center justify-between gap-2 text-[12px] text-[#5A5651] dark:text-[#9CA3AF] tabular-nums">
                                        <span>
                                          Page {state.pageIndex + 1} of {state.totalPages}
                                          {!isCompleted && pagesLeft > 0
                                            ? ` · ${pagesLeft} left`
                                            : ''}
                                        </span>
                                        <span className="font-semibold text-[#141414] dark:text-[#F3F4F6]">
                                          {progressPct}%
                                        </span>
                                      </div>
                                      <div className="h-1.5 w-full rounded-full bg-[#141414]/12 dark:bg-white/10 overflow-hidden">
                                        <div
                                          className={`h-full rounded-full ${
                                            isCompleted
                                              ? 'bg-[#16A34A] dark:bg-[#4ADE80]'
                                              : 'bg-[#141414] dark:bg-[#00A9B5]'
                                          }`}
                                          style={{ width: `${progressPct}%` }}
                                        />
                                      </div>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onRegisterBooks([book]);
                                          onReadBook(book.id);
                                        }}
                                        className="h-8 px-3.5 rounded-lg bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] text-[12px] font-semibold inline-flex items-center gap-1.5 hover:bg-[#00A9B5] dark:hover:bg-[#00A9B5] dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                                      >
                                        <BookOpen className="w-3.5 h-3.5" />
                                        <span>{isCompleted ? 'Read Again' : 'Resume Reading'}</span>
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => handleOpenBookDetail(book)}
                                        className="h-8 px-2.5 rounded-lg border border-[#141414]/15 dark:border-white/15 text-[12px] font-semibold text-[#4E4A45] dark:text-[#D1D5DB] hover:text-[#141414] dark:hover:text-white hover:border-[#141414]/40 dark:hover:border-white/35 transition-colors cursor-pointer whitespace-nowrap"
                                      >
                                        Details
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => onToggleSave(book.id)}
                                        aria-label={
                                          isSaved
                                            ? `Remove ${book.title} from My Library`
                                            : `Save ${book.title} to My Library`
                                        }
                                        title={isSaved ? 'Saved in My Library' : 'Save to My Library'}
                                        className={`w-8 h-8 rounded-lg inline-flex items-center justify-center border transition-colors cursor-pointer ${
                                          isSaved
                                            ? 'border-[#F7E300] bg-[#F7E300] text-[#141414]'
                                            : 'border-[#141414]/15 dark:border-white/15 text-[#5A5651] dark:text-[#9CA3AF] hover:border-[#141414]/40 dark:hover:border-white/35'
                                        }`}
                                      >
                                        <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-current' : ''}`} />
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => {
                                          removeReadingState(bookId);
                                          setHistoryVersion((v) => v + 1);
                                        }}
                                        aria-label={`Remove ${book.title} from history`}
                                        className="ml-auto text-[12px] font-medium text-[#6A655F] dark:text-[#9CA3AF] hover:text-[#DC2626] dark:hover:text-[#F87171] transition-colors cursor-pointer"
                                      >
                                        Remove
                                      </button>
                                    </div>
                                  </div>
                                </article>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}
                  </motion.div>
                ) : activeSection === 'status' ? (
                  /* READER STATUS & PROGRESS OVERVIEW */
                  <motion.div
                    key="dash-status"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{
                      duration: isMobileViewport ? 0.11 : 0.18,
                      ease: GPU_EASE,
                    }}
                    className="transform-gpu"
                  >
                    <ReaderStatusView
                      entries={readingHistoryItems}
                      savedCount={savedBooks.length}
                      dailyPageGoal={dailyPageGoal}
                      onOpenBook={handleOpenBookDetail}
                      onReadBook={onReadBook}
                      onBrowseBooks={() => selectSection('all-books')}
                    />
                  </motion.div>
                ) : activeSection === 'downloads' ? (
                  /* DOWNLOADS VIEW */
                  <motion.div
                    key="dash-downloads"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{
                      duration: isMobileViewport ? 0.11 : 0.18,
                      ease: GPU_EASE,
                    }}
                    className="transform-gpu"
                  >
                    <DownloadsView
                      entitlements={entitlements}
                      onUpgradePro={() => onOpenProUpgrade('downloads')}
                      onOpenBook={handleOpenBookDetail}
                      onReadBook={(bookId) => onReadBook(bookId, 'epub')}
                      onBrowseBooks={() => selectSection('all-books')}
                    />
                  </motion.div>
                ) : activeSection === 'global' ? (
                  <motion.div
                    key="dash-global"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{
                      duration: isMobileViewport ? 0.11 : 0.18,
                      ease: GPU_EASE,
                    }}
                    className="transform-gpu"
                  >
                    <GlobalView
                      currentUserId={myProfile?.userId}
                      onOpenReaderProfile={handleOpenReaderProfile}
                      onOpenPrivacySettings={() => selectSection('settings')}
                    />
                  </motion.div>
                ) : activeSection === 'profile' ? (
                  <motion.div
                    key={
                      viewedReaderUsername
                        ? `dash-profile-${viewedReaderUsername}`
                        : 'dash-profile-own'
                    }
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{
                      duration: isMobileViewport ? 0.11 : 0.18,
                      ease: GPU_EASE,
                    }}
                    className="transform-gpu"
                  >
                    <ProfileView
                      profile={viewedReaderUsername ? viewedReaderProfile : myProfile}
                      isLoading={
                        viewedReaderUsername ? viewedReaderLoading : myProfileLoading
                      }
                      error={viewedReaderUsername ? viewedReaderError : myProfileError}
                      isOwnProfile={!viewedReaderUsername}
                      isProOverride={!viewedReaderUsername ? entitlements.isPro : undefined}
                      onUpgradePro={
                        !viewedReaderUsername ? () => onOpenProUpgrade('general') : undefined
                      }
                      onBackToGlobal={
                        viewedReaderUsername ? () => selectSection('global') : undefined
                      }
                      onOpenSettings={
                        !viewedReaderUsername ? () => selectSection('settings') : undefined
                      }
                      onSelectBook={handleOpenBookDetail}
                      onLikeUpdated={(liked, likesCount) => {
                        setViewedReaderProfile((prev) =>
                          prev
                            ? {
                                ...prev,
                                likedByMe: liked,
                                stats: { ...prev.stats, likesCount },
                              }
                            : prev
                        );
                      }}
                      onRetry={
                        viewedReaderUsername
                          ? () => handleOpenReaderProfile(viewedReaderUsername)
                          : () => void loadMyProfile(false)
                      }
                    />
                  </motion.div>
                ) : (
                  /* MODERN SEARCHABLE SETTINGS VIEW */
                  <motion.div
                    key="dash-settings"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{
                      duration: isMobileViewport ? 0.11 : 0.18,
                      ease: GPU_EASE,
                    }}
                    className="transform-gpu"
                  >
                    <SettingsView
                      user={user}
                      myProfile={myProfile}
                      entitlements={entitlements}
                      onUpgradePro={() => onOpenProUpgrade('general')}
                      onProfileUpdated={(updated) => {
                        setMyProfile(updated);
                        if (updated.name && updated.name !== user.name) {
                          onUpdateUserName?.(updated.name);
                        }
                      }}
                      onOpenProfile={() => {
                        setViewedReaderUsername(null);
                        selectSection('profile');
                      }}
                      dashTheme={dashTheme}
                      onChangeDashTheme={(nextTheme) => selectDashboardTheme(nextTheme)}
                      readerFont={readerFont}
                      onChangeReaderFont={(nextFont) => {
                        setReaderFont(nextFont);
                        persistPrefs(
                          fontScale,
                          nextFont,
                          audioSpeed,
                          dailyPageGoal,
                          dashTheme,
                          readingRemindersEnabled
                        );
                      }}
                      fontScale={fontScale}
                      onChangeFontScale={(nextScale) => {
                        setFontScale(nextScale);
                        persistPrefs(
                          nextScale,
                          readerFont,
                          audioSpeed,
                          dailyPageGoal,
                          dashTheme,
                          readingRemindersEnabled
                        );
                      }}
                      audioSpeed={audioSpeed}
                      onChangeAudioSpeed={(nextSpeed) => {
                        setAudioSpeed(nextSpeed);
                        const numericRate = Number.parseFloat(nextSpeed);
                        if (Number.isFinite(numericRate)) {
                          audioPlayer.setPlaybackRateValue(numericRate);
                        }
                        persistPrefs(
                          fontScale,
                          readerFont,
                          nextSpeed,
                          dailyPageGoal,
                          dashTheme,
                          readingRemindersEnabled
                        );
                      }}
                      dailyPageGoal={dailyPageGoal}
                      onChangeDailyPageGoal={(nextGoal) => {
                        setDailyPageGoal(nextGoal);
                        persistPrefs(
                          fontScale,
                          readerFont,
                          audioSpeed,
                          nextGoal,
                          dashTheme,
                          readingRemindersEnabled
                        );
                      }}
                      readingRemindersEnabled={readingRemindersEnabled}
                      onChangeReadingRemindersEnabled={(nextEnabled) => {
                        setReadingRemindersEnabled(nextEnabled);
                        persistPrefs(
                          fontScale,
                          readerFont,
                          audioSpeed,
                          dailyPageGoal,
                          dashTheme,
                          nextEnabled
                        );
                      }}
                      sendingReminderNow={sendingReminderNow}
                      reminderFeedback={
                        reminderFeedback
                          ? {
                              type: reminderFeedback.type === 'success' ? 'ok' : 'err',
                              text: reminderFeedback.text,
                            }
                          : null
                      }
                      onSendReminderNow={() => void handleSendReminderTest()}
                      prefsSavedToast={settingsSaved}
                      onSignOut={onSignOut}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>

        {/* Mobile Bottom Navigation Bar + Audio Dock (Pinned inside fixed mobile viewport shell) */}
        <div className="shrink-0 lg:hidden w-full z-20 flex flex-col">
          <SidebarAudioPlayer
            player={audioPlayer}
            variant="mobile"
            onOpenBook={onSelectBook}
          />

          <nav
            aria-label="Mobile Navigation"
            className="w-full touch-manipulation overscroll-none select-none border-t border-[#141414]/15 dark:border-white/10 bg-[#DFD9D3]/98 dark:bg-[#0D0E11]/98 backdrop-blur-md shadow-[0_-4px_18px_-6px_rgba(0,0,0,0.16)] pb-[env(safe-area-inset-bottom)]"
          >
            <div className="flex items-stretch overflow-x-auto no-scrollbar w-full h-[58px]">
              {[
                ...SIDEBAR_ITEMS,
                {
                  id: 'profile' as SidebarSection,
                  label: 'Profile',
                  shortLabel: 'Profile',
                  icon: User,
                },
              ].map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                const badgeCount =
                  item.id === 'my-library'
                    ? savedIds.length
                    : item.id === 'history'
                    ? readingHistoryItems.length
                    : 0;
                return (
                  <button
                    key={`mob-tab-${item.id}`}
                    type="button"
                    onClick={() => {
                      if (item.id === 'profile') {
                        setViewedReaderUsername(null);
                        setViewedReaderProfile(null);
                        setViewedReaderError(null);
                      }
                      selectSection(item.id);
                    }}
                    aria-current={active ? 'page' : undefined}
                    className={`relative flex-1 min-w-[56px] shrink-0 px-1 flex flex-col items-center justify-center gap-1 text-[9.5px] sm:text-[10.5px] leading-none font-semibold tracking-[-0.02em] transition-colors cursor-pointer ${
                      active
                        ? 'text-[#141414] dark:text-[#F9FAFB]'
                        : 'text-[#615C56] dark:text-[#9CA3AF]'
                    }`}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute top-0 left-1.5 right-1.5 h-[2px] bg-[#141414] dark:bg-[#00A9B5]"
                      />
                    )}
                    <div className="relative">
                      {item.id === 'profile' && myProfile?.avatarUrl ? (
                        <img
                          src={myProfile.avatarUrl}
                          alt="Profile"
                          className="w-[18px] h-[18px] rounded-full object-cover border border-[#141414]/20 dark:border-white/25"
                        />
                      ) : (
                        <Icon
                          className="w-[17px] h-[17px] sm:w-[18px] sm:h-[18px]"
                          strokeWidth={active ? 2.25 : 1.8}
                        />
                      )}
                      {badgeCount > 0 && (
                        <span className="absolute -top-1.5 -right-2 min-w-[14px] h-[14px] px-0.5 rounded-full bg-[#141414] dark:bg-[#00A9B5] text-[#F7E300] dark:text-white text-[8.5px] font-extrabold leading-none flex items-center justify-center tabular-nums">
                          {badgeCount > 99 ? '99+' : badgeCount}
                        </span>
                      )}
                    </div>
                    <span className="truncate max-w-full px-[1px]">
                      {item.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </nav>
        </div>
      </div>
    </div>
  );
}
