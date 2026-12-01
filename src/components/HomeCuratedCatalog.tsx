import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, Check } from 'lucide-react';
import {
  CATALOG_BOOKS,
  type BookCategory,
  type BookCoverId,
  type CatalogBook,
  type PageRoute,
} from '../data/books';
import { fetchRecommendedBooks, searchBooksApi } from '../services/booksApi';
import { BookCoverArt } from './BookCoverArt';
import { TiltBookCard } from './TiltBookCard';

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
}

export function HomeCuratedCatalog({
  searchQuery = '',
  onClearSearch,
  onSelectBook,
  onRegisterBooks,
  onNavigate,
}: HomeCuratedCatalogProps) {
  const [activeFilter, setActiveFilter] = useState<'All' | BookCategory>('All');
  const [apiBooks, setApiBooks] = useState<CatalogBook[]>(() =>
    CATALOG_BOOKS.filter((book) => book.id !== 'psychology-of-money').slice(0, 8)
  );
  const [digestEmail, setDigestEmail] = useState('');
  const [digestJoined, setDigestJoined] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const trimmed = searchQuery.trim();

    const timer = window.setTimeout(
      async () => {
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
      },
      trimmed ? 260 : 0
    );

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [activeFilter, searchQuery, onRegisterBooks]);

  const visibleBooks = apiBooks.slice(0, 8);

  const handleDigestSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!digestEmail.trim()) return;
    setDigestJoined(true);
    setDigestEmail('');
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

        <div className="pt-9 sm:pt-12 lg:pt-16 flex flex-col lg:flex-row lg:items-end justify-between gap-5 sm:gap-8">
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

        {/* 2-Column Mobile / 4-Column Desktop Editorial Book Grid */}
        <motion.div
          layout
          className="mt-8 sm:mt-12 grid grid-cols-2 lg:grid-cols-4 gap-x-3.5 gap-y-7 sm:gap-x-7 sm:gap-y-12"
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
        {visibleBooks.length === 0 && (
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
          <p className="text-[15px] text-[#474440] max-w-[480px]">
            Every edition on OpenPages is open to read online or listen to as an audiobook—no fees or paywalls.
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

      {/* Editorial Manifesto & Weekly Reading Digest Band */}
      <section
        aria-label="OpenPages Weekly Dispatch"
        className="relative w-full px-4 sm:px-10 lg:px-14 pb-14 lg:pb-24"
      >
        <div className="border-t-[1.5px] border-b-[1.5px] border-[#181716] py-10 sm:py-14 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 sm:gap-10 items-center">
          <div className="lg:col-span-6 space-y-4 sm:space-y-5">
            <div className="text-[12px] sm:text-[12.5px] font-semibold tracking-[0.14em] uppercase text-[#5A5651]">
              02. Weekly Dispatch
            </div>
            <h2 className="font-display font-black uppercase tracking-[-0.03em] leading-[0.98] text-[clamp(1.7rem,6.5vw,2.95rem)] text-[#141414]">
              CURATED BOOKS DELIVERED EVERY SUNDAY
            </h2>
            <p className="text-[14.5px] sm:text-[15.5px] leading-[1.6] text-[#3B3835] max-w-[490px]">
              One Sunday essay, three hand-picked editions from our volunteer curators, and early access to newly restored classics.
            </p>
          </div>

          <div className="lg:col-span-6 space-y-6 sm:space-y-7">
            {/* Editorial Stats Strip */}
            <div className="grid grid-cols-3 gap-3 sm:gap-6 pb-5 sm:pb-6 border-b border-[#B9B2AA]">
              <div>
                <div className="font-display font-black text-[22px] sm:text-[32px] leading-none text-[#141414] tabular-nums">
                  20k+
                </div>
                <div className="mt-1.5 text-[11.5px] sm:text-[13px] font-medium text-[#4E4A45]">
                  Open Titles
                </div>
              </div>
              <div>
                <div className="font-display font-black text-[22px] sm:text-[32px] leading-none text-[#00A9B5] tabular-nums">
                  180+
                </div>
                <div className="mt-1.5 text-[11.5px] sm:text-[13px] font-medium text-[#4E4A45]">
                  Volunteer Curators
                </div>
              </div>
              <div>
                <div className="font-display font-black text-[22px] sm:text-[32px] leading-none text-[#141414] tabular-nums">
                  $0
                </div>
                <div className="mt-1.5 text-[11.5px] sm:text-[13px] font-medium text-[#4E4A45]">
                  Always No Fees
                </div>
              </div>
            </div>

            {/* Crisp Newsletter Form */}
            {digestJoined ? (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-center gap-3 bg-white border-[1.5px] border-[#141414] px-5 py-4 text-[14.5px] font-semibold text-[#141414]"
              >
                <span className="w-6 h-6 bg-[#00A9B5] text-white inline-flex items-center justify-center shrink-0">
                  <Check className="w-4 h-4" strokeWidth={2.5} />
                </span>
                <span>You&apos;re on the Sunday Dispatch list. Happy reading.</span>
              </motion.div>
            ) : (
              <form
                onSubmit={handleDigestSubmit}
                className="flex flex-col sm:flex-row items-stretch gap-3"
              >
                <input
                  type="email"
                  required
                  value={digestEmail}
                  onChange={(e) => setDigestEmail(e.target.value)}
                  placeholder="Enter your email address..."
                  aria-label="Email address for Sunday Dispatch"
                  className="flex-1 h-[48px] sm:h-[52px] bg-white px-4 text-[16px] sm:text-[14.5px] text-[#141414] placeholder:text-[#8E8983] border border-[#141414]/15 focus:border-[#141414] focus:outline-none transition-colors"
                />
                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.97 }}
                  className="h-[48px] sm:h-[52px] px-7 bg-[#141414] text-[#F5F2EE] text-[14px] font-semibold whitespace-nowrap shrink-0 hover:bg-[#242220] transition-colors cursor-pointer"
                >
                  Subscribe
                </motion.button>
              </form>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
