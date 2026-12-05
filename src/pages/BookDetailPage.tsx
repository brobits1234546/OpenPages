import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  BookOpen,
  Bookmark,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Globe,
  Headphones,
  ListPlus,
  Loader2,
  Lock,
  Star,
  User,
  Volume2,
} from 'lucide-react';
import type { BookCoverId, CatalogBook } from '../data/books';
import {
  fetchFullBookDetails,
  fetchRecommendedBooks,
  type FullBookDetails,
} from '../services/booksApi';
import {
  getSavedReadingState,
  prefetchBookForReader,
} from '../services/archiveReaderApi';
import {
  getDownloadedBooksMetadataSync,
  subscribeDownloads,
} from '../services/downloadService';
import { BookCoverArt } from '../components/BookCoverArt';
import { TiltBookCard } from '../components/TiltBookCard';
import { SelectEditionDownloadModal } from '../components/SelectEditionDownloadModal';
import { BookCommentsSection } from '../components/BookCommentsSection';
import {
  fetchBookTranslationsMeta,
  translateBookDetails,
  type BookTranslationData,
  type UserEntitlements,
} from '../services/userApi';
import {
  TRANSLATION_LANGUAGES,
  getTranslationLanguageMeta,
} from '../constants/languages';
import type { ProUpgradeReason } from '../components/ProUpgradeModal';
import { useDownloadLimitLift } from '../hooks/useDownloadLimitLift';

interface BookDetailPageProps {
  book: CatalogBook;
  isSaved: boolean;
  isAuthenticated?: boolean;
  entitlements?: UserEntitlements;
  onEntitlementsChange?: (next: UserEntitlements) => void;
  onRequireProUpgrade?: (reason: ProUpgradeReason) => void;
  isListeningBook?: boolean;
  isAudioLoading?: boolean;
  audioUnavailableMessage?: string | null;
  onBack: () => void;
  onReadNow: (
    id: BookCoverId,
    mode?: 'text' | 'epub',
    translateLang?: string
  ) => void;
  onListenNow?: (id: BookCoverId) => void;
  onDownloadBook?: (id: BookCoverId) => void;
  onAddToQueue?: (book: CatalogBook) => void;
  onToggleSave: (id: BookCoverId) => void;
  onSelectBook: (id: BookCoverId) => void;
  onRegisterBooks: (books: CatalogBook[]) => void;
  onOpenDownloads?: () => void;
  onRequireAuth?: () => void;
}

const GPU_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const STAR_KEYS: ('5' | '4' | '3' | '2' | '1')[] = ['5', '4', '3', '2', '1'];

export function BookDetailPage({
  book,
  isSaved,
  isAuthenticated = true,
  entitlements,
  onEntitlementsChange,
  onRequireProUpgrade,
  isListeningBook = false,
  isAudioLoading = false,
  audioUnavailableMessage = null,
  onBack,
  onReadNow,
  onListenNow,
  onDownloadBook,
  onAddToQueue,
  onToggleSave,
  onSelectBook,
  onRegisterBooks,
  onOpenDownloads,
  onRequireAuth,
}: BookDetailPageProps) {
  const canUseAudiobooks = Boolean(entitlements?.canUseAudiobooks);
  const canUseMultiLanguage = Boolean(entitlements?.canUseMultiLanguage);
  const isAtFreeDownloadLimit = Boolean(
    isAuthenticated &&
      entitlements &&
      !entitlements.isPro &&
      (entitlements.weeklyDownloadsRemaining ?? 0) <= 0
  );
  const { liftInfo: downloadLiftInfo } = useDownloadLimitLift(
    entitlements,
    isAtFreeDownloadLimit
  );
  const [details, setDetails] = useState<FullBookDetails>(() => ({
    book,
    workKey: book.workKey,
    authors: [book.author],
    description: book.synopsis,
    firstSentence: book.excerpt,
    excerpts: book.excerpt ? [{ text: book.excerpt }] : [],
    firstPublishDate: String(book.year),
    pages: book.pages,
    languages: ['English'],
    publishers: [],
    isbns: [],
    iaIds: book.iaIds ?? [],
    subjects: book.subjects ?? [book.category],
    subjectPlaces: [],
    subjectPeople: [],
    subjectTimes: [],
    deweyDecimals: [],
    lcClassifications: [],
    coverUrls: book.coverUrl ? [book.coverUrl] : [],
    ratingAverage: book.rating,
    ratingCount: 0,
    ratingDistribution: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 },
    bookshelves: { wantToRead: 0, currentlyReading: 0, alreadyRead: 0 },
    links: [],
    editions: [],
    openLibraryUrl: book.openLibraryUrl,
  }));
  const [loading, setLoading] = useState(true);
  const [activeCoverIndex, setActiveCoverIndex] = useState(0);
  const [authorPhotoFailed, setAuthorPhotoFailed] = useState(false);
  const [relatedBooks, setRelatedBooks] = useState<CatalogBook[]>([]);
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);
  const [isDownloaded, setIsDownloaded] = useState<boolean>(() =>
    getDownloadedBooksMetadataSync().some((item) => item.bookId === book.id)
  );
  const [activeLang, setActiveLang] = useState<string>('eng');
  const [cachedLanguages, setCachedLanguages] = useState<string[]>([]);
  const [translationCache, setTranslationCache] = useState<
    Record<string, BookTranslationData>
  >({});
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [lastFromDbCache, setLastFromDbCache] = useState(false);

  useEffect(() => {
    const syncStatus = () => {
      setIsDownloaded(
        getDownloadedBooksMetadataSync().some((item) => item.bookId === book.id)
      );
    };
    syncStatus();
    return subscribeDownloads(syncStatus);
  }, [book.id]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setActiveCoverIndex(0);
    setAuthorPhotoFailed(false);
    setLoading(true);
    setActiveLang('eng');
    setCachedLanguages([]);
    setTranslationCache({});
    setTranslating(false);
    setTranslateError(null);
    setLastFromDbCache(false);

    const controller = new AbortController();

    fetchFullBookDetails(book, controller.signal).then((full) => {
      if (controller.signal.aborted) return;
      setDetails(full);
      setLoading(false);
      onRegisterBooks([full.book]);
      if (isAuthenticated) {
        prefetchBookForReader(full.book.title, full.book.author, full.book.id, full.iaIds);
      }
    });

    fetchRecommendedBooks(book.category, 6, controller.signal).then((recs) => {
      if (controller.signal.aborted) return;
      const filtered = recs.filter((item) => item.id !== book.id).slice(0, 5);
      setRelatedBooks(filtered);
      onRegisterBooks(filtered);
    });

    fetchBookTranslationsMeta(book.id)
      .then((meta) => {
        if (controller.signal.aborted) return;
        setCachedLanguages(meta.cachedLanguages || []);
      })
      .catch(() => {
        // Ignore non-critical translation metadata failure
      });

    return () => controller.abort();
  }, [book, isAuthenticated, onRegisterBooks]);

  const activeCoverUrl = details.coverUrls[activeCoverIndex] ?? details.book.coverUrl;
  const totalDistVotes = STAR_KEYS.reduce(
    (sum, k) => sum + (details.ratingDistribution[k] || 0),
    0
  );
  const hasRatingsData = totalDistVotes > 0 || details.ratingCount > 0;
  const hasBookshelves =
    details.bookshelves.wantToRead > 0 ||
    details.bookshelves.currentlyReading > 0 ||
    details.bookshelves.alreadyRead > 0;

  const cleanExternalLinks = details.links.filter((link) => {
    const lower = link.url.toLowerCase();
    return !lower.includes('openlibrary.org') && !lower.includes('archive.org');
  });

  const accessLabel =
    details.ebookAccess === 'public' || details.ebookAccess === 'borrowable'
      ? 'Full Digital Edition'
      : null;

  const savedProgress = getSavedReadingState(book.id);

  const warmReader = () => {
    if (isAuthenticated) {
      prefetchBookForReader(
        details.book.title,
        details.book.author,
        details.book.id,
        details.iaIds
      );
    }
  };

  const handleSelectTranslationLanguage = async (langCode: string) => {
    setTranslateError(null);
    if (langCode === 'eng') {
      setActiveLang('eng');
      setLastFromDbCache(false);
      return;
    }
    if (!isAuthenticated) {
      onRequireAuth?.();
      return;
    }
    if (!canUseMultiLanguage) {
      onRequireProUpgrade?.('languages');
      return;
    }

    const existing = translationCache[langCode];
    if (existing) {
      setActiveLang(langCode);
      setLastFromDbCache(true);
      return;
    }

    setTranslating(true);
    try {
      const res = await translateBookDetails(book.id, {
        targetLang: langCode,
        title: details.book.title,
        subtitle: details.subtitle ?? '',
        description: details.description,
        firstSentence: details.firstSentence ?? '',
        excerpts: details.excerpts,
      });
      setTranslationCache((prev) => ({
        ...prev,
        [langCode]: res.translation,
      }));
      setCachedLanguages((prev) =>
        prev.includes(langCode) ? prev : [...prev, langCode]
      );
      setActiveLang(langCode);
      setLastFromDbCache(Boolean(res.fromCache));
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 403) {
        onRequireProUpgrade?.('languages');
        return;
      }
      setTranslateError(
        err instanceof Error
          ? err.message
          : 'Could not translate this book right now.'
      );
    } finally {
      setTranslating(false);
    }
  };

  const activeTranslation =
    activeLang !== 'eng' ? translationCache[activeLang] ?? null : null;
  const displayTitle = activeTranslation?.title || details.book.title;
  const displaySubtitle = activeTranslation
    ? activeTranslation.subtitle
    : details.subtitle;
  const displayDescription =
    activeTranslation?.description || details.description;
  const displayExcerpts = activeTranslation?.excerpts?.length
    ? activeTranslation.excerpts
    : details.excerpts;
  const activeLanguageMeta = getTranslationLanguageMeta(activeLang);
  const readLangArg = activeLang !== 'eng' ? activeLang : undefined;

  return (
    <motion.div
      key={`book-detail-${book.id}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18, ease: GPU_EASE }}
      className="space-y-8 sm:space-y-10 transform-gpu"
    >
      {/* Top Action Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3.5 sm:pb-4 border-b border-[#141414]/12 dark:border-white/10">
        <button
          type="button"
          onClick={onBack}
          className="h-9 sm:h-10 px-3 sm:px-4 rounded-xl border border-[#141414]/15 dark:border-white/15 bg-[#ECE7E2] dark:bg-[#15171D] text-[#141414] dark:text-[#F3F4F6] hover:bg-[#141414] hover:text-[#F5F2EE] dark:hover:bg-[#F3F4F6] dark:hover:text-[#111318] text-[13px] font-semibold inline-flex items-center gap-1.5 sm:gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" strokeWidth={2.1} />
          <span>Back</span>
        </button>

        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {loading && (
            <span className="hidden sm:inline text-[12.5px] font-medium text-[#5A5651] dark:text-[#9CA3AF]">
              Loading edition details...
            </span>
          )}
          <button
            type="button"
            onClick={() => onToggleSave(book.id)}
            className={`h-9 sm:h-10 px-3 sm:px-4 rounded-xl border text-[13px] font-semibold inline-flex items-center gap-1.5 sm:gap-2 transition-colors whitespace-nowrap cursor-pointer ${
              isSaved
                ? 'border-[#F7E300] bg-[#F7E300] text-[#141414]'
                : 'border-[#141414]/18 dark:border-white/15 bg-[#ECE7E2] dark:bg-[#15171D] text-[#141414] dark:text-[#F3F4F6] hover:border-[#141414] dark:hover:border-white/40'
            }`}
          >
            <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} />
            <span>{isSaved ? 'In Library' : 'Save'}</span>
          </button>

          <button
            type="button"
            onMouseEnter={warmReader}
            onFocus={warmReader}
            onClick={() => onReadNow(book.id, undefined, readLangArg)}
            className="h-9 sm:h-10 px-3.5 sm:px-5 rounded-xl bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] hover:bg-[#00A9B5] dark:hover:bg-[#00A9B5] dark:hover:text-white text-[13px] font-semibold inline-flex items-center gap-1.5 sm:gap-2 transition-colors whitespace-nowrap cursor-pointer"
          >
            <BookOpen className="w-4 h-4" />
            <span>{isAuthenticated ? 'Read Now' : 'Sign In to Read'}</span>
          </button>
        </div>
      </div>

      {/* Hero Editorial Spotlight with Large Cover */}
      <section className="relative rounded-2xl border border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2]/85 dark:bg-[#15171D] overflow-hidden">
        {/* Subtle Ambient Cover Aura */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          {activeCoverUrl && (
            <img
              src={activeCoverUrl}
              alt=""
              className="hidden sm:block w-full h-full object-cover scale-125 blur-3xl opacity-15 dark:opacity-20 saturate-125"
            />
          )}
          <div
            style={{
              background: `radial-gradient(ellipse 60% 70% at 22% 40%, ${details.book.accentHex} 0%, transparent 70%)`,
            }}
            className={`${activeCoverUrl ? 'sm:hidden ' : ''}w-full h-full opacity-15`}
          />
          <div className="hidden dark:block absolute inset-0 bg-gradient-to-t from-[#15171D]/90 via-[#15171D]/45 to-transparent" />
        </div>

        <div className="relative z-10 p-4 sm:p-9 lg:p-12 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 lg:gap-12 items-start">
          {/* Left Column: BIG Book Cover + Multi-Edition Cover Switcher */}
          <div
            onMouseEnter={warmReader}
            className="lg:col-span-5 xl:col-span-4 flex flex-col items-center gap-4 sm:gap-5"
          >
            <TiltBookCard
              ariaLabel={`Read ${displayTitle}`}
              onClick={() => onReadNow(book.id, undefined, readLangArg)}
              tiltIntensity={7}
              className="w-[176px] sm:w-[280px] lg:w-[310px] xl:w-[330px] aspect-[0.68] shadow-[0_26px_60px_-14px_rgba(0,0,0,0.45)]"
            >
              <BookCoverArt
                id={details.book.id}
                coverUrl={activeCoverUrl}
                title={details.book.title}
                author={details.authors[0] || details.book.author}
                accentHex={details.book.accentHex}
              />
            </TiltBookCard>

            {details.coverUrls.length > 1 && (
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                {details.coverUrls.map((url, idx) => (
                  <button
                    key={url}
                    type="button"
                    onClick={() => setActiveCoverIndex(idx)}
                    aria-label={`View cover edition ${idx + 1}`}
                    className={`w-11 aspect-[0.68] rounded-md overflow-hidden border-2 transition-all cursor-pointer ${
                      activeCoverIndex === idx
                        ? 'border-[#00A9B5] opacity-100 scale-105'
                        : 'border-transparent opacity-55 hover:opacity-95'
                    }`}
                  >
                    <img
                      src={url}
                      alt=""
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right Column: Title, Authors, Metrics, Primary Actions & Description */}
          <div className="lg:col-span-7 xl:col-span-8 space-y-6">
            <div className="space-y-3">
              {/* Unboxed Clean Metadata Line */}
              <div className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-[#5A5651] dark:text-[#9CA3AF] tabular-nums">
                <span className="font-semibold text-[#141414] dark:text-[#00A9B5]">
                  {details.book.category}
                </span>
                <span aria-hidden="true">·</span>
                <span>First published {details.firstPublishDate || details.book.year}</span>
                {details.languages.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{details.languages[0]}</span>
                  </>
                )}
                {accessLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{accessLabel}</span>
                  </>
                )}
              </div>

              <h1 className="font-display font-bold text-[24px] sm:text-[40px] lg:text-[44px] leading-[1.08] tracking-[-0.025em] text-[#141414] dark:text-[#F9FAFB] [text-wrap:balance]">
                {displayTitle}
              </h1>

              {displaySubtitle && (
                <p className="font-serif italic text-[16px] sm:text-[20px] leading-[1.4] text-[#474440] dark:text-[#D1D5DB]">
                  {displaySubtitle}
                </p>
              )}

              <div className="text-[15px] sm:text-[16.5px] font-medium text-[#2E2C29] dark:text-[#E5E7EB]">
                By {details.authors.join(', ')}
              </div>
            </div>

            {/* Clean Typographic Stat Row (No Nested Cards) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 sm:gap-5 py-3.5 sm:py-4 border-y border-[#141414]/12 dark:border-white/10">
              <div>
                <div className="text-[12px] font-medium text-[#5A5651] dark:text-[#9CA3AF]">
                  Length
                </div>
                <div className="mt-1 font-display font-bold text-[18px] text-[#141414] dark:text-[#F9FAFB] tabular-nums">
                  {details.pages} pages
                </div>
              </div>

              <div>
                <div className="text-[12px] font-medium text-[#5A5651] dark:text-[#9CA3AF]">
                  Editions
                </div>
                <div className="mt-1 font-display font-bold text-[18px] text-[#141414] dark:text-[#F9FAFB] tabular-nums">
                  {(details.editionCount ?? details.editions.length) || 1}
                </div>
              </div>

              <div>
                <div className="text-[12px] font-medium text-[#5A5651] dark:text-[#9CA3AF]">
                  Community Rating
                </div>
                <div className="mt-1 font-display font-bold text-[18px] text-[#141414] dark:text-[#F9FAFB] tabular-nums inline-flex items-center gap-1.5">
                  <Star className="w-4 h-4 fill-current text-[#F7E300]" />
                  <span>
                    {details.ratingAverage
                      ? `${details.ratingAverage.toFixed(1)} / 5`
                      : 'Unrated'}
                  </span>
                </div>
              </div>

              <div>
                <div className="text-[12px] font-medium text-[#5A5651] dark:text-[#9CA3AF]">
                  Est. Audio Length
                </div>
                <div className="mt-1 font-display font-bold text-[18px] text-[#141414] dark:text-[#F9FAFB] tabular-nums inline-flex items-center gap-1.5">
                  <Headphones className="w-4 h-4 opacity-70" />
                  <span>{details.book.audioDuration}</span>
                </div>
              </div>
            </div>

            {/* Primary Read & Listen CTAs */}
            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                onMouseEnter={warmReader}
                onFocus={warmReader}
                onClick={() => onReadNow(book.id, undefined, readLangArg)}
                className="w-full sm:w-auto justify-center h-11 sm:h-12 px-6 sm:px-7 rounded-xl bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] hover:bg-[#00A9B5] dark:hover:bg-[#00A9B5] dark:hover:text-white text-[14.5px] font-semibold inline-flex items-center gap-2.5 transition-colors cursor-pointer transform-gpu whitespace-nowrap"
              >
                <BookOpen className="w-4 h-4 shrink-0" />
                <span>
                  {!isAuthenticated
                    ? 'Sign In to Read'
                    : savedProgress && savedProgress.pageIndex > 0
                    ? `Continue Reading · Page ${savedProgress.pageIndex + 1}`
                    : 'Read'}
                </span>
              </motion.button>

              {onListenNow && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={() => {
                    if (isAuthenticated && !canUseAudiobooks) {
                      onRequireProUpgrade?.('audiobook');
                      return;
                    }
                    onListenNow(book.id);
                  }}
                  className={`flex-1 sm:flex-initial justify-center h-11 sm:h-12 px-4 sm:px-6 rounded-xl border text-[14px] sm:text-[14.5px] font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer transform-gpu whitespace-nowrap ${
                    isListeningBook
                      ? 'border-[#00A9B5] bg-[#00A9B5] text-white'
                      : isAuthenticated && !canUseAudiobooks
                      ? 'border-[#141414]/20 dark:border-white/15 bg-[#ECE7E2]/70 dark:bg-[#1A1D25] text-[#141414] dark:text-[#F3F4F6] hover:border-[#00A9B5] dark:hover:border-[#00A9B5]'
                      : 'border-[#141414]/25 dark:border-white/20 bg-white/85 dark:bg-[#1A1D25] text-[#141414] dark:text-[#F3F4F6] hover:border-[#00A9B5] dark:hover:border-[#00A9B5]'
                  }`}
                >
                  {isAudioLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : isListeningBook ? (
                    <Volume2 className="w-4 h-4 shrink-0" />
                  ) : isAuthenticated && !canUseAudiobooks ? (
                    <Lock className="w-3.5 h-3.5 text-[#008C96] dark:text-[#29C8D3] shrink-0" />
                  ) : (
                    <Headphones className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {!isAuthenticated
                      ? 'Sign In to Listen'
                      : !canUseAudiobooks
                      ? 'Listen · Pro'
                      : isAudioLoading
                      ? 'Loading Audio...'
                      : isListeningBook
                      ? 'Playing Now'
                      : 'Listen'}
                  </span>
                </motion.button>
              )}

              {isAuthenticated && onAddToQueue && (
                <button
                  type="button"
                  onClick={() => {
                    if (!canUseAudiobooks) {
                      onRequireProUpgrade?.('audiobook');
                      return;
                    }
                    onAddToQueue(details.book);
                  }}
                  title={
                    canUseAudiobooks
                      ? 'Add audiobook to sidebar queue'
                      : 'Audiobooks require OpenPages Pro'
                  }
                  className="flex-1 sm:flex-initial justify-center h-11 sm:h-12 px-4 rounded-xl border border-[#141414]/20 dark:border-white/15 bg-white/75 dark:bg-white/5 text-[#141414] dark:text-[#F3F4F6] hover:border-[#141414] dark:hover:border-white/40 text-[13.5px] font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {canUseAudiobooks ? (
                    <ListPlus className="w-4 h-4 shrink-0" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 shrink-0 opacity-75" />
                  )}
                  <span>{canUseAudiobooks ? 'Add to Queue' : 'Queue · Pro'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onToggleSave(book.id)}
                className={`w-full sm:w-auto justify-center h-11 sm:h-12 px-5 rounded-xl border text-[14px] font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  isSaved
                    ? 'border-[#F7E300] bg-[#F7E300] text-[#141414]'
                    : 'border-[#141414]/20 dark:border-white/15 bg-white/75 dark:bg-white/5 text-[#141414] dark:text-[#F3F4F6] hover:border-[#141414] dark:hover:border-white/40'
                }`}
              >
                <Bookmark className={`w-4 h-4 shrink-0 ${isSaved ? 'fill-current' : ''}`} />
                <span>{isSaved ? 'Saved in My Library' : 'Save to My Library'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!isAuthenticated) {
                    if (onDownloadBook) {
                      onDownloadBook(book.id);
                    } else {
                      onReadNow(book.id);
                    }
                    return;
                  }
                  if (isAtFreeDownloadLimit) {
                    onRequireProUpgrade?.('downloads');
                    return;
                  }
                  setDownloadModalOpen(true);
                }}
                className={`w-full sm:w-auto justify-center h-11 sm:h-12 px-5 rounded-xl border text-[14px] font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  isAuthenticated && isDownloaded
                    ? 'border-[#00A9B5]/60 bg-[#00A9B5]/12 text-[#008C96] dark:text-[#00A9B5] hover:border-[#00A9B5]'
                    : isAtFreeDownloadLimit
                    ? 'border-[#D97706]/45 bg-[#FEF3C7]/60 dark:bg-[#2A2012] text-[#92400E] dark:text-[#FCD34D] hover:border-[#D97706]'
                    : 'border-[#141414]/20 dark:border-white/15 bg-white/75 dark:bg-white/5 text-[#141414] dark:text-[#F3F4F6] hover:border-[#00A9B5] dark:hover:border-[#00A9B5]'
                }`}
              >
                {isAuthenticated && isDownloaded ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : isAtFreeDownloadLimit ? (
                  <Lock className="w-4 h-4 shrink-0" />
                ) : (
                  <Download className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {!isAuthenticated
                    ? 'Sign In to Download'
                    : isAtFreeDownloadLimit
                    ? 'Download Limit Reached · Pro'
                    : 'Download Book'}
                </span>
              </button>
            </div>

            {isAtFreeDownloadLimit && (
              <div
                role="status"
                className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-medium text-[#92400E] dark:text-[#FCD34D] tabular-nums"
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Weekly download limit reached ({entitlements?.weeklyDownloadsUsed ?? 4} /{' '}
                  {entitlements?.weeklyDownloadLimit ?? 4}).
                  {downloadLiftInfo && (
                    <>
                      {' '}
                      {downloadLiftInfo.isLifted ? (
                        downloadLiftInfo.summaryText
                      ) : (
                        <>
                          Limit will be lifted off at{' '}
                          <strong className="font-semibold text-[#141414] dark:text-[#F9FAFB]">
                            {downloadLiftInfo.dateTimeLabel}
                          </strong>{' '}
                          <span className="opacity-85">
                            ({downloadLiftInfo.countdownLabel})
                          </span>
                          .
                        </>
                      )}
                    </>
                  )}
                </span>
              </div>
            )}

            {/* Book Translation Selector (Pro Feature · Backed by Library DB) */}
            <div className="pt-1">
              <div className="inline-flex flex-wrap items-center gap-2.5 rounded-xl border border-[#141414]/15 dark:border-white/12 bg-white/75 dark:bg-[#1A1D25] px-3 py-2">
                <label
                  htmlFor={`book-detail-lang-${book.id}`}
                  className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#5A5651] dark:text-[#9CA3AF] shrink-0"
                >
                  <Globe className="w-3.5 h-3.5 text-[#008C96] dark:text-[#29C8D3]" />
                  <span>Language</span>
                </label>

                <select
                  id={`book-detail-lang-${book.id}`}
                  value={activeLang}
                  disabled={translating}
                  onChange={(e) =>
                    void handleSelectTranslationLanguage(e.target.value)
                  }
                  className="h-7 px-2 rounded-lg border border-[#141414]/15 dark:border-white/12 bg-[#F5F2EE] dark:bg-[#12141A] text-[13px] font-semibold text-[#141414] dark:text-[#F3F4F6] focus:outline-none focus:border-[#008C96] cursor-pointer disabled:opacity-60"
                >
                  {TRANSLATION_LANGUAGES.map((lang) => {
                    const savedInDb = cachedLanguages.includes(lang.code);
                    return (
                      <option key={lang.code} value={lang.code}>
                        {lang.code === 'eng'
                          ? 'English (Original)'
                          : `${lang.label} (${lang.nativeLabel})${
                              savedInDb ? ' · Saved' : ''
                            }`}
                      </option>
                    );
                  })}
                </select>

                {translating ? (
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#008C96] dark:text-[#29C8D3]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Translating...</span>
                  </span>
                ) : activeLang !== 'eng' ? (
                  <button
                    type="button"
                    onClick={() => void handleSelectTranslationLanguage('eng')}
                    className="text-[12px] font-semibold text-[#008C96] dark:text-[#29C8D3] hover:underline cursor-pointer"
                  >
                    Show Original
                  </button>
                ) : !isAuthenticated || !canUseMultiLanguage ? (
                  <button
                    type="button"
                    onClick={() =>
                      !isAuthenticated
                        ? onRequireAuth?.()
                        : onRequireProUpgrade?.('languages')
                    }
                    className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#5A5651] dark:text-[#9CA3AF] hover:text-[#008C96] dark:hover:text-[#29C8D3] cursor-pointer"
                  >
                    <Lock className="w-3 h-3 text-[#008C96] dark:text-[#29C8D3]" />
                    <span>Pro</span>
                  </button>
                ) : null}
              </div>

              {activeTranslation && !translateError && (
                <p className="mt-2 text-[12px] font-medium text-[#5A5651] dark:text-[#9CA3AF]">
                  Translated to {activeLanguageMeta.label} ({activeLanguageMeta.nativeLabel})
                  {lastFromDbCache ? ' · Loaded from library database' : ' · Saved to library database'}
                </p>
              )}

              {translateError && (
                <p
                  role="alert"
                  className="mt-2 text-[12.5px] font-medium text-[#B91C1C] dark:text-[#FCA5A5]"
                >
                  {translateError}
                </p>
              )}
            </div>

            {audioUnavailableMessage && (
              <div
                role="status"
                className="inline-flex items-center gap-2 text-[13.5px] font-medium text-[#5A5651] dark:text-[#D1D5DB] border border-[#141414]/15 dark:border-white/12 bg-white/70 dark:bg-white/[0.04] rounded-xl px-3.5 py-2"
              >
                <Headphones className="w-4 h-4 shrink-0 text-[#6A655F] dark:text-[#9CA3AF]" />
                <span>{audioUnavailableMessage}</span>
              </div>
            )}

            {/* Full Work Description */}
            <div className="space-y-2.5 pt-2">
              <h2 className="font-display font-bold text-[15px] text-[#141414] dark:text-[#F9FAFB]">
                Overview
              </h2>
              <p className="text-[15.5px] leading-[1.72] text-[#2B2926] dark:text-[#D1D5DB] max-w-[74ch]">
                {displayDescription}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Excerpts & Opening Lines */}
      {displayExcerpts.length > 0 && (
        <section className="rounded-2xl border border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2]/70 dark:bg-[#15171D] p-4 sm:p-8 space-y-4">
          <h2 className="font-display font-bold text-[18px] text-[#141414] dark:text-[#F9FAFB]">
            Excerpts &amp; Opening Passage
          </h2>
          <div className="divide-y divide-[#141414]/10 dark:divide-white/8">
            {displayExcerpts.slice(0, 4).map((ex, idx) => (
              <blockquote key={idx} className="py-4 first:pt-1 last:pb-1 space-y-1.5">
                <p className="font-serif italic text-[16px] sm:text-[17px] leading-[1.68] text-[#23211E] dark:text-[#E5E7EB]">
                  &ldquo;{ex.text}&rdquo;
                </p>
                {ex.comment && (
                  <footer className="text-[12.5px] font-medium text-[#5A5651] dark:text-[#9CA3AF]">
                    — {ex.comment}
                  </footer>
                )}
              </blockquote>
            ))}
          </div>
        </section>
      )}

      {/* Community Ratings & Reader Shelves */}
      {(hasRatingsData || hasBookshelves) && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {hasRatingsData && (
            <div
              className={`rounded-2xl border border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2]/70 dark:bg-[#15171D] p-4 sm:p-8 ${
                hasBookshelves ? 'lg:col-span-7' : 'lg:col-span-12'
              } space-y-5`}
            >
              <div className="flex items-baseline justify-between pb-3 border-b border-[#141414]/10 dark:border-white/8">
                <h2 className="font-display font-bold text-[18px] text-[#141414] dark:text-[#F9FAFB]">
                  Community Ratings
                </h2>
                <span className="text-[13px] font-medium tabular-nums text-[#5A5651] dark:text-[#9CA3AF]">
                  {details.ratingCount.toLocaleString()} total ratings
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-center">
                <div className="sm:col-span-4">
                  <div className="font-display font-bold text-[44px] leading-none text-[#141414] dark:text-[#F9FAFB] tabular-nums">
                    {details.ratingAverage ? details.ratingAverage.toFixed(2) : '—'}
                  </div>
                  <div className="mt-1.5 text-[12.5px] font-medium text-[#5A5651] dark:text-[#9CA3AF]">
                    Average out of 5.0
                  </div>
                </div>

                <div className="sm:col-span-8 space-y-2.5">
                  {STAR_KEYS.map((star) => {
                    const count = details.ratingDistribution[star] || 0;
                    const pct = totalDistVotes > 0 ? count / totalDistVotes : 0;
                    return (
                      <div
                        key={star}
                        className="flex items-center gap-3 text-[13px] tabular-nums"
                      >
                        <span className="w-8 font-semibold text-[#141414] dark:text-[#E5E7EB]">
                          {star}★
                        </span>
                        <div className="flex-1 h-2 rounded-full bg-[#141414]/12 dark:bg-white/10 overflow-hidden">
                          <motion.div
                            initial={{ scaleX: 0 }}
                            animate={{ scaleX: pct }}
                            transition={{ duration: 0.45, ease: GPU_EASE }}
                            style={{ transformOrigin: '0% 50%' }}
                            className="h-full w-full rounded-full bg-[#141414] dark:bg-[#00A9B5] transform-gpu"
                          />
                        </div>
                        <span className="w-12 text-right text-[#5A5651] dark:text-[#9CA3AF]">
                          {count.toLocaleString()}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {hasBookshelves && (
            <div
              className={`rounded-2xl border border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2]/70 dark:bg-[#15171D] p-4 sm:p-8 ${
                hasRatingsData ? 'lg:col-span-5' : 'lg:col-span-12'
              } space-y-5`}
            >
              <div className="pb-3 border-b border-[#141414]/10 dark:border-white/8">
                <h2 className="font-display font-bold text-[18px] text-[#141414] dark:text-[#F9FAFB]">
                  Reader Activity
                </h2>
              </div>

              <div className="grid grid-cols-3 gap-2.5 sm:gap-4 pt-2">
                <div>
                  <div className="font-display font-bold text-[19px] sm:text-[26px] text-[#141414] dark:text-[#F9FAFB] tabular-nums">
                    {details.bookshelves.wantToRead.toLocaleString()}
                  </div>
                  <div className="mt-1 text-[11.5px] sm:text-[12px] font-medium text-[#5A5651] dark:text-[#9CA3AF]">
                    Want to Read
                  </div>
                </div>
                <div>
                  <div className="font-display font-bold text-[19px] sm:text-[26px] text-[#00A9B5] tabular-nums">
                    {details.bookshelves.currentlyReading.toLocaleString()}
                  </div>
                  <div className="mt-1 text-[11.5px] sm:text-[12px] font-medium text-[#5A5651] dark:text-[#9CA3AF]">
                    Reading Now
                  </div>
                </div>
                <div>
                  <div className="font-display font-bold text-[19px] sm:text-[26px] text-[#141414] dark:text-[#F9FAFB] tabular-nums">
                    {details.bookshelves.alreadyRead.toLocaleString()}
                  </div>
                  <div className="mt-1 text-[11.5px] sm:text-[12px] font-medium text-[#5A5651] dark:text-[#9CA3AF]">
                    Completed
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Author Profile */}
      {details.authorDetails && (
        <section className="rounded-2xl border border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2]/70 dark:bg-[#15171D] p-4 sm:p-8 space-y-5">
          <div className="pb-3 border-b border-[#141414]/10 dark:border-white/8">
            <h2 className="font-display font-bold text-[18px] text-[#141414] dark:text-[#F9FAFB]">
              About the Author
            </h2>
          </div>

          <div className="flex flex-col sm:flex-row gap-6 items-start">
            <div className="w-24 h-24 rounded-xl border border-[#141414]/15 dark:border-white/12 bg-[#DFD9D3] dark:bg-[#1E2129] shrink-0 overflow-hidden flex items-center justify-center">
              {details.authorDetails.photoUrl && !authorPhotoFailed ? (
                <img
                  src={details.authorDetails.photoUrl}
                  alt={details.authorDetails.name}
                  referrerPolicy="no-referrer"
                  onError={() => setAuthorPhotoFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <User className="w-8 h-8 text-[#5A5651] dark:text-[#9CA3AF]" />
              )}
            </div>

            <div className="space-y-2.5 flex-1 min-w-0">
              <div className="flex flex-wrap items-baseline gap-3">
                <h3 className="font-display font-bold text-[20px] text-[#141414] dark:text-[#F9FAFB]">
                  {details.authorDetails.name}
                </h3>
                {(details.authorDetails.birthDate || details.authorDetails.deathDate) && (
                  <span className="text-[13px] font-medium text-[#5A5651] dark:text-[#9CA3AF] tabular-nums">
                    {details.authorDetails.birthDate || '?'}
                    {details.authorDetails.deathDate
                      ? ` – ${details.authorDetails.deathDate}`
                      : ''}
                  </span>
                )}
              </div>

              {details.authorDetails.bio && (
                <p className="text-[14.5px] leading-[1.68] text-[#3B3835] dark:text-[#D1D5DB] max-w-[74ch]">
                  {details.authorDetails.bio}
                </p>
              )}

              {details.authorDetails.alternateNames.length > 0 && (
                <p className="text-[13px] text-[#5A5651] dark:text-[#9CA3AF]">
                  <span className="font-semibold text-[#141414] dark:text-[#E5E7EB]">
                    Also known as:{' '}
                  </span>
                  {details.authorDetails.alternateNames.join(' · ')}
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Reader Comments & Discussion */}
      <BookCommentsSection
        bookId={book.id}
        bookTitle={details.book.title}
        isAuthenticated={isAuthenticated}
        onRequireAuth={onRequireAuth}
      />

      {/* Full Catalog Metadata, Taxonomy, Classification & Links */}
      <section className="rounded-2xl border border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2]/70 dark:bg-[#15171D] p-4 sm:p-8 space-y-6">
        <div className="pb-3 border-b border-[#141414]/10 dark:border-white/8">
          <h2 className="font-display font-bold text-[18px] text-[#141414] dark:text-[#F9FAFB]">
            Catalog Metadata &amp; Classification
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 text-[13.5px]">
          <div className="space-y-1.5">
            <div className="text-[12px] font-semibold text-[#5A5651] dark:text-[#9CA3AF]">
              Languages ({details.languages.length})
            </div>
            <div className="text-[#141414] dark:text-[#E5E7EB] leading-[1.6]">
              {details.languages.join(' · ')}
            </div>
          </div>

          {details.publishers.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[12px] font-semibold text-[#5A5651] dark:text-[#9CA3AF]">
                Publishers ({details.publishers.length})
              </div>
              <div className="text-[#141414] dark:text-[#E5E7EB] leading-[1.6]">
                {details.publishers.join(' · ')}
              </div>
            </div>
          )}

          {(details.isbns.length > 0 ||
            (details.deweyDecimals && details.deweyDecimals.length > 0) ||
            (details.lcClassifications && details.lcClassifications.length > 0) ||
            details.createdDate) && (
            <div className="space-y-1.5">
              <div className="text-[12px] font-semibold text-[#5A5651] dark:text-[#9CA3AF]">
                Identifiers &amp; Catalog Record
              </div>
              <div className="space-y-1 text-[13px] text-[#2E2C29] dark:text-[#D1D5DB] font-mono tabular-nums">
                {details.isbns.length > 0 && (
                  <div className="break-words">
                    ISBN: {details.isbns.slice(0, 4).join(', ')}
                  </div>
                )}
                {details.deweyDecimals && details.deweyDecimals.length > 0 && (
                  <div>Dewey Decimal: {details.deweyDecimals.join(', ')}</div>
                )}
                {details.lcClassifications && details.lcClassifications.length > 0 && (
                  <div>Library of Congress: {details.lcClassifications.join(', ')}</div>
                )}
                {details.createdDate && (
                  <div className="font-sans text-[#5A5651] dark:text-[#9CA3AF]">
                    Cataloged {details.createdDate}
                    {details.lastModifiedDate
                      ? ` · Updated ${details.lastModifiedDate}`
                      : ''}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-4 pt-5 border-t border-[#141414]/10 dark:border-white/8 text-[13.5px]">
          {details.subjects.length > 0 && (
            <div className="space-y-1">
              <div className="text-[12px] font-semibold text-[#5A5651] dark:text-[#9CA3AF]">
                Subjects
              </div>
              <p className="text-[#2E2C29] dark:text-[#D1D5DB] leading-[1.7]">
                {details.subjects.join(' · ')}
              </p>
            </div>
          )}

          {details.subjectPlaces.length > 0 && (
            <div className="space-y-1">
              <div className="text-[12px] font-semibold text-[#5A5651] dark:text-[#9CA3AF]">
                Places Featured
              </div>
              <p className="text-[#2E2C29] dark:text-[#D1D5DB] leading-[1.7]">
                {details.subjectPlaces.join(' · ')}
              </p>
            </div>
          )}

          {details.subjectPeople.length > 0 && (
            <div className="space-y-1">
              <div className="text-[12px] font-semibold text-[#5A5651] dark:text-[#9CA3AF]">
                Notable Figures
              </div>
              <p className="text-[#2E2C29] dark:text-[#D1D5DB] leading-[1.7]">
                {details.subjectPeople.join(' · ')}
              </p>
            </div>
          )}

          {details.subjectTimes.length > 0 && (
            <div className="space-y-1">
              <div className="text-[12px] font-semibold text-[#5A5651] dark:text-[#9CA3AF]">
                Time Periods
              </div>
              <p className="text-[#2E2C29] dark:text-[#D1D5DB] leading-[1.7]">
                {details.subjectTimes.join(' · ')}
              </p>
            </div>
          )}

          {cleanExternalLinks.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="text-[12px] font-semibold text-[#5A5651] dark:text-[#9CA3AF]">
                External References
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {cleanExternalLinks.map((link) => (
                  <a
                    key={link.url}
                    href={link.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[13.5px] font-semibold text-[#141414] dark:text-[#F3F4F6] hover:text-[#00A9B5] dark:hover:text-[#00A9B5] inline-flex items-center gap-1 underline underline-offset-4"
                  >
                    <span>{link.title}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Published Editions Table */}
      {details.editions.length > 0 && (
        <section className="rounded-2xl border border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2]/70 dark:bg-[#15171D] p-4 sm:p-8 space-y-4">
          <div className="flex items-baseline justify-between pb-3 border-b border-[#141414]/10 dark:border-white/8">
            <h2 className="font-display font-bold text-[18px] text-[#141414] dark:text-[#F9FAFB]">
              Published Editions
            </h2>
            <span className="text-[12.5px] font-medium tabular-nums text-[#5A5651] dark:text-[#9CA3AF]">
              Showing {details.editions.length} editions
            </span>
          </div>

          <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-[#141414]/15 dark:border-white/10 text-[12px] font-semibold text-[#5A5651] dark:text-[#9CA3AF]">
                  <th className="py-2.5 pr-4">Edition Title</th>
                  <th className="py-2.5 pr-4">Publisher</th>
                  <th className="py-2.5 pr-4">Published</th>
                  <th className="py-2.5 pr-4">Format</th>
                  <th className="py-2.5 pr-4">Pages</th>
                  <th className="py-2.5">ISBN</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#141414]/10 dark:divide-white/8">
                {details.editions.map((ed) => (
                  <tr
                    key={ed.key}
                    className="text-[#2E2C29] dark:text-[#D1D5DB] hover:bg-black/[0.03] dark:hover:bg-white/[0.03]"
                  >
                    <td className="py-3 pr-4 font-semibold text-[#141414] dark:text-[#F9FAFB]">
                      {ed.title}
                    </td>
                    <td className="py-3 pr-4">{ed.publishers[0] || '—'}</td>
                    <td className="py-3 pr-4 tabular-nums">{ed.publishDate || '—'}</td>
                    <td className="py-3 pr-4">{ed.physicalFormat || '—'}</td>
                    <td className="py-3 pr-4 tabular-nums">{ed.pages || '—'}</td>
                    <td className="py-3 font-mono text-[12px] tabular-nums">
                      {ed.isbn13 || ed.isbn10 || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Related Books */}
      {relatedBooks.length > 0 && (
        <section className="space-y-5 pt-2">
          <div className="pb-3 border-b border-[#141414]/12 dark:border-white/10">
            <h2 className="font-display font-bold text-[20px] sm:text-[22px] tracking-[-0.015em] text-[#141414] dark:text-[#F9FAFB]">
              More in {details.book.category}
            </h2>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-x-3.5 sm:gap-x-5 gap-y-6 sm:gap-y-7">
            {relatedBooks.map((item) => (
              <article key={item.id} className="group flex flex-col">
                <TiltBookCard
                  ariaLabel={`Open ${item.title}`}
                  onClick={() => onSelectBook(item.id)}
                  tiltIntensity={7}
                  className="w-full aspect-[0.68]"
                >
                  <BookCoverArt
                    id={item.id}
                    coverUrl={item.coverUrl}
                    title={item.title}
                    author={item.author}
                    accentHex={item.accentHex}
                  />
                </TiltBookCard>
                <button
                  type="button"
                  onClick={() => onSelectBook(item.id)}
                  className="mt-2.5 text-left font-display font-bold text-[14px] leading-[1.28] text-[#141414] dark:text-[#F5F5F4] truncate group-hover:underline underline-offset-2 cursor-pointer"
                >
                  {item.title}
                </button>
                <span className="mt-0.5 text-[12.5px] text-[#5B5752] dark:text-[#9CA3AF] truncate">
                  {item.author}
                </span>
              </article>
            ))}
          </div>
        </section>
      )}
      {/* Select Edition EPUB Download Modal (Authenticated Users Only) */}
      {isAuthenticated && (
        <SelectEditionDownloadModal
          open={downloadModalOpen}
          details={details}
          entitlements={entitlements}
          onEntitlementsChange={onEntitlementsChange}
          onRequireProUpgrade={() => onRequireProUpgrade?.('downloads')}
          onClose={() => setDownloadModalOpen(false)}
          onOpenDownloads={onOpenDownloads}
        />
      )}
    </motion.div>
  );
}
