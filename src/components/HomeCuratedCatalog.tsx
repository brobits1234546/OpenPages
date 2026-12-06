import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight } from 'lucide-react';
import {
  CATALOG_BOOKS,
  type BookCategory,
  type BookCoverId,
  type CatalogBook,
  type PageRoute,
} from '../data/books';
import { fetchRecommendedBooks, searchBooksApi } from '../services/booksApi';
import { fetchReaderReviews, type ReaderReview } from '../services/reviewsApi';
import { BookCoverArt } from './BookCoverArt';
import { TiltBookCard } from './TiltBookCard';
import { ReviewsMarquee } from './ReviewsMarquee';
import { ReviewFormSection } from './ReviewFormSection';
import { LandingStatsSection } from './LandingStatsSection';
import { PlatformMarqueeSection } from './PlatformMarqueeSection';
import { SearchingDots } from './SearchingDots';

const FILTER_OPTIONS: ('All' | BookCategory)[] = [
  'All',
  'Business',
  'Psychology',
  'Productivity',
  'Classics',
];

interface HomeCuratedCatalogProps {
  searchQuery?: string;
  onClearSearch?: () => void;
  onSelectBook: (id: BookCoverId) => void;
  onRegisterBooks?: (books: CatalogBook[]) => void;
  onNavigate: (route: PageRoute) => void;
  onSearchingChange?: (searching: boolean) => void;
}

export function HomeCuratedCatalog({
  searchQuery = '',
  onClearSearch,
  onSelectBook,
  onRegisterBooks,
  onNavigate,
  onSearchingChange,
}: HomeCuratedCatalogProps) {
  const [activeFilter, setActiveFilter] = useState<'All' | BookCategory>('All');
  const [apiBooks, setApiBooks] = useState<CatalogBook[]>(() =>
    CATALOG_BOOKS.filter((book) => book.id !== 'psychology-of-money').slice(0, 8)
  );
  const [isSearching, setIsSearching] = useState(false);
  const [reviews, setReviews] = useState<ReaderReview[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    setLoadingReviews(true);
    fetchReaderReviews(controller.signal)
      .then((rows) => {
        if (!controller.signal.aborted) {
          setReviews(rows);
        }
      })
      .catch(() => {
        // Keep empty list silently if offline
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingReviews(false);
        }
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const trimmed = searchQuery.trim();
    const shouldReportSearching = trimmed.length > 0 || activeFilter !== 'All';

    if (shouldReportSearching) {
      setIsSearching(true);
    }
    onSearchingChange?.(trimmed.length > 0);

    const timer = window.setTimeout(
      async () => {
        try {
          const results = trimmed
            ? await searchBooksApi(trimmed, 8, controller.signal)
            : await fetchRecommendedBooks(activeFilter, 8, controller.signal);

          if (controller.signal.aborted) return;
          const filtered = trimmed
            ? results
            : results.filter((b) => b.id !== 'psychology-of-money');
          setApiBooks(filtered.slice(0, 8));
          if (filtered.length > 0) {
            onRegisterBooks?.(filtered);
          }
        } finally {
          if (!controller.signal.aborted) {
            setIsSearching(false);
            onSearchingChange?.(false);
          }
        }
      },
      trimmed ? 260 : 0
    );

    return () => {
      window.clearTimeout(timer);
      controller.abort();
      onSearchingChange?.(false);
    };
  }, [activeFilter, searchQuery, onRegisterBooks, onSearchingChange]);

  const visibleBooks = apiBooks.slice(0, 8);

  const handleReviewSubmitted = (newReview: ReaderReview) => {
    setReviews((prev) => [newReview, ...prev.filter((r) => r.id !== newReview.id)]);
  };

  const scrollToReviewForm = () => {
    document
      .getElementById('reader-review-form')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <>
      {/* Curated Bookshelf Section */}
      <section
        id="curated-catalog"
        aria-label="Curated Reading Collection"
        className="relative w-full px-4 sm:px-10 lg:px-14 pt-5 sm:pt-6 pb-14 lg:pb-24"
      >
        <motion.div
          initial={{ scaleX: 0 }}
          whileInView={{ scaleX: 1 }}
          viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: 0.78, ease: [0.16, 1, 0.3, 1] }}
          className="h-[1px] w-full origin-left bg-[#B9B2AA]/90"
        />

        {/* Live Reader Reviews Marquee directly on top of TOP BOOKS */}
        <ReviewsMarquee
          reviews={reviews}
          loading={loadingReviews}
          onScrollToForm={scrollToReviewForm}
        />

        <div className="pt-9 sm:pt-12 lg:pt-14 flex flex-col lg:flex-row lg:items-end justify-between gap-5 sm:gap-8">
          <div>
            <h2 className="font-display font-black uppercase tracking-[-0.03em] leading-[0.98] text-[clamp(1.85rem,6vw,3.1rem)] text-[#141414]">
              TOP BOOKS
            </h2>
          </div>

          {/* Interactive Category Filter Tabs */}
          <div
            role="tablist"
            aria-label="Filter curated books by discipline"
            className="flex items-center gap-2 sm:gap-3 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap"
          >
            {FILTER_OPTIONS.map((category) => {
              const isSelected = activeFilter === category;
              return (
                <button
                  key={category}
                  role="tab"
                  type="button"
                  aria-selected={isSelected}
                  onClick={() => setActiveFilter(category)}
                  className={`relative h-10 px-4 text-[13.5px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                    isSelected
                      ? 'border-[#141414] text-[#F5F2EE]'
                      : 'border-[#B9B2AA] text-[#2F2D2A] hover:border-[#141414] hover:text-[#141414]'
                  }`}
                >
                  {isSelected && (
                    <motion.span
                      layoutId="homeShelfFilterBg"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 bg-[#141414]"
                    />
                  )}
                  <span className="relative z-10">{category}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Search / Collection Status Strip */}
        {isSearching && (
          <div className="mt-5">
            <SearchingDots
              label={
                searchQuery.trim()
                  ? `Searching for "${searchQuery.trim()}"`
                  : 'Updating collection'
              }
              size="md"
              className="text-[13px] font-medium text-[#4E4A45]"
            />
          </div>
        )}

        {/* 2-Column Mobile / 4-Column Desktop Editorial Book Grid */}
        <motion.div
          layout
          className={`mt-8 sm:mt-12 grid grid-cols-2 lg:grid-cols-4 gap-x-3.5 gap-y-7 sm:gap-x-7 sm:gap-y-12 transition-opacity duration-200 ${
            isSearching ? 'opacity-60' : 'opacity-100'
          }`}
        >
          <AnimatePresence mode="popLayout">
            {visibleBooks.map((book, idx) => (
              <motion.article
                key={book.id}
                layout
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{
                  duration: 0.44,
                  delay: idx * 0.04,
                  ease: [0.16, 1, 0.3, 1],
                }}
                className="group flex flex-col"
              >
                <div className="bg-[#D6CFC8]/55 px-3.5 py-4 sm:px-7 sm:py-8 flex items-center justify-center border border-[#141414]/8">
                  <TiltBookCard
                    ariaLabel={`Preview ${book.title} by ${book.author}`}
                    onClick={() => onSelectBook(book.id)}
                    tiltIntensity={7}
                    className="w-full max-w-[134px] sm:max-w-[178px] aspect-[0.68]"
                  >
                    <BookCoverArt
                      id={book.id}
                      coverUrl={book.coverUrl}
                      title={book.title}
                      author={book.author}
                      accentHex={book.accentHex}
                    />
                  </TiltBookCard>
                </div>

                {/* Clean Title & Author */}
                <div className="pt-3 sm:pt-4 flex-1 flex flex-col justify-between">
                  <div>
                    <button
                      type="button"
                      onClick={() => onSelectBook(book.id)}
                      className="text-left font-display font-bold text-[14px] sm:text-[16.5px] leading-[1.26] text-[#141414] group-hover:underline underline-offset-4 line-clamp-2 cursor-pointer"
                    >
                      {book.title}
                    </button>

                    <p className="mt-1 text-[12px] sm:text-[13.5px] text-[#4E4A45] truncate">
                      {book.author}
                    </p>
                  </div>

                  <div className="mt-3 sm:mt-4 pt-2.5 sm:pt-3 border-t border-[#B9B2AA]/70 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => onSelectBook(book.id)}
                      className="text-[12.5px] sm:text-[13px] font-semibold text-[#141414] inline-flex items-center gap-1.5 hover:opacity-75 transition-opacity cursor-pointer"
                    >
                      <span>Read Now</span>
                      <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={2.2} />
                    </button>
                  </div>
                </div>
              </motion.article>
            ))}
          </AnimatePresence>
        </motion.div>

        {/* Empty Search State */}
        {visibleBooks.length === 0 && !isSearching && (
          <div className="mt-10 border border-[#B9B2AA] bg-[#E8E2DC]/60 p-10 text-center space-y-3">
            <p className="font-display font-bold text-[18px] text-[#141414]">
              No matching books found for &ldquo;{searchQuery}&rdquo;
            </p>
            {onClearSearch && (
              <button
                type="button"
                onClick={() => {
                  onClearSearch();
                  setActiveFilter('All');
                }}
                className="h-10 px-5 bg-[#141414] text-[#F5F2EE] text-[13px] font-semibold cursor-pointer"
              >
                Clear Search
              </button>
            )}
          </div>
        )}

        {/* Bottom Catalog CTA Row */}
        <div className="mt-14 flex flex-col sm:flex-row sm:items-center justify-between gap-6 pt-8 border-t border-[#B9B2AA]/80">
          <p className="text-[15px] text-[#474440] max-w-[520px]">
            Read eBooks free online anytime with 4 weekly downloads, or subscribe to OpenPages Pro ($1/mo) for audiobooks, unlimited downloads, and books in more languages.
          </p>
          <motion.button
            type="button"
            onClick={() => onNavigate('login')}
            whileHover={{ x: 2 }}
            whileTap={{ scale: 0.97 }}
            className="inline-flex items-center justify-center gap-4 h-[50px] px-7 bg-[#141414] text-[#F5F2EE] text-[14px] font-semibold whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#242220] transition-colors"
          >
            <span>Start Reading</span>
            <span aria-hidden="true" className="w-[1px] h-4 bg-white/30" />
            <ArrowUpRight className="w-4 h-4" strokeWidth={2.2} />
          </motion.button>
        </div>
      </section>

      {/* Sleek Reader Review Form (replaces Weekly Dispatch) */}
      <ReviewFormSection
        reviews={reviews}
        onReviewSubmitted={handleReviewSubmitted}
      />

      {/* Live Community Ledger under the Review Form */}
      <LandingStatsSection />

      {/* Platform Logos Marquee under OpenPages in Numbers */}
      <PlatformMarqueeSection />
    </>
  );
}
