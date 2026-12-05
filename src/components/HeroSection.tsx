import { useEffect, useRef, useState, type TouchEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  EDITORIAL_SPREADS,
  type BookCoverId,
  type EditorialSpread,
} from '../data/books';
import { BookCoverArt } from './BookCoverArt';
import { TiltBookCard } from './TiltBookCard';

const HEADLINE_LINES = ['Every Book.', 'One Place.'];
const AUTO_SLIDE_INTERVAL_MS = 4800;
const HERO_SLIDE_VARIANTS = {
  enter: (dir: number) => ({
    opacity: 0,
    x: dir * 56,
    scale: 0.985,
  }),
  center: {
    opacity: 1,
    x: 0,
    scale: 1,
  },
  exit: (dir: number) => ({
    opacity: 0,
    x: dir * -56,
    scale: 0.985,
    pointerEvents: 'none' as const,
  }),
};

interface HeroSectionProps {
  spreads?: EditorialSpread[];
  onExplore?: () => void;
  onSelectBook?: (bookId: BookCoverId) => void;
}

export function HeroSection({
  spreads = EDITORIAL_SPREADS,
  onExplore,
  onSelectBook,
}: HeroSectionProps) {
  const [spreadIndex, setSpreadIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [bookCount, setBookCount] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isPageVisible, setIsPageVisible] = useState(true);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const activeSpreads = spreads.length > 0 ? spreads : EDITORIAL_SPREADS;
  const activeIndex = spreadIndex % activeSpreads.length;
  const currentSpread = activeSpreads[activeIndex];

  // Crisp smooth numeric roll-up for "20k+" on initial load
  useEffect(() => {
    const duration = 850;
    const start = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setBookCount(Math.round(eased * 20));
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, []);

  // Respect prefers-reduced-motion and pause when browser tab is hidden
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotion = () => setPrefersReducedMotion(mediaQuery.matches);
    syncMotion();
    mediaQuery.addEventListener?.('change', syncMotion);

    const handleVisibility = () => {
      setIsPageVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      mediaQuery.removeEventListener?.('change', syncMotion);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // Auto-advance featured book spreads; resets cleanly after manual navigation
  useEffect(() => {
    if (
      activeSpreads.length <= 1 ||
      isPaused ||
      !isPageVisible ||
      prefersReducedMotion
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      setDirection(1);
      setSpreadIndex((prev) => (prev + 1) % activeSpreads.length);
    }, AUTO_SLIDE_INTERVAL_MS);

    return () => window.clearTimeout(timer);
  }, [activeSpreads.length, isPaused, isPageVisible, prefersReducedMotion, spreadIndex]);

  const handleStep = (delta: number) => {
    setDirection(delta);
    setSpreadIndex(
      (prev) => (prev + delta + activeSpreads.length) % activeSpreads.length
    );
  };

  const handleJumpToSpread = (targetIdx: number) => {
    if (targetIdx === activeIndex) return;
    setDirection(targetIdx > activeIndex ? 1 : -1);
    setSpreadIndex(targetIdx);
  };

  const handleHeroTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    setIsPaused(true);
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleHeroTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    setIsPaused(false);
    if (!start || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) >= 42 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      handleStep(dx < 0 ? 1 : -1);
    }
  };

  return (
    <section
      id="top"
      aria-label="Featured Books Showcase"
      className="relative w-full px-4 sm:px-10 lg:px-14 pt-6 sm:pt-16 lg:pt-[72px] pb-8 sm:pb-12 lg:pb-16"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-y-8 sm:gap-y-14 lg:gap-x-8 items-start">
        {/* Left Editorial Column */}
        <div className="lg:col-span-5 pt-0.5 lg:pt-3">
          {/* Masked Line-by-Line Display Headline */}
          <h1 className="font-display font-black uppercase text-[#141414] tracking-[-0.032em] leading-[0.96] text-[clamp(1.95rem,9vw,2.85rem)] sm:text-[clamp(2.9rem,5.2vw,4.95rem)]">
            {HEADLINE_LINES.map((line, idx) => (
              <span key={line} className="block overflow-hidden pb-1">
                <motion.span
                  initial={{ y: '108%', opacity: 0.2 }}
                  animate={{ y: '0%', opacity: 1 }}
                  transition={{
                    duration: 0.72,
                    delay: 0.1 + idx * 0.1,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="block whitespace-nowrap"
                >
                  {line}
                </motion.span>
              </span>
            ))}
          </h1>

          {/* Editorial Subcopy */}
          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.62, delay: 0.42, ease: [0.16, 1, 0.3, 1] }}
            className="mt-5 sm:mt-8 max-w-[400px] text-[15px] sm:text-[16.5px] leading-[1.58] text-[#282624]"
          >
            <span className="font-semibold text-[#141414] underline decoration-[1.5px] underline-offset-[4px]">
              Not sure what to read next?
            </span>{' '}
            Read eBooks free online anytime, or subscribe to OpenPages Pro for audiobooks and unlimited downloads.
          </motion.p>

          {/* Primary Sharp Charcoal CTA Button */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.62, delay: 0.54, ease: [0.16, 1, 0.3, 1] }}
            className="mt-6 sm:mt-10"
          >
            <motion.button
              type="button"
              onClick={onExplore}
              whileHover="hover"
              whileTap={{ scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 420, damping: 28 }}
              className="group w-full sm:w-auto inline-flex items-center justify-center gap-4 sm:gap-5 h-[50px] sm:h-[56px] px-6 sm:px-7 bg-[#141414] text-[#F5F2EE] text-[14.5px] font-semibold tracking-[0.005em] shadow-[0_12px_28px_-10px_rgba(20,18,16,0.42)] hover:bg-[#22201E] transition-colors duration-200 cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#141414]"
            >
              <span>Explore Now</span>
              <span aria-hidden="true" className="w-[1px] h-4 bg-white/30" />
              <span className="relative w-4 h-4 overflow-hidden inline-flex items-center justify-center">
                <motion.span
                  variants={{
                    hover: {
                      x: 16,
                      y: -16,
                      transition: { duration: 0.24, ease: [0.16, 1, 0.3, 1] },
                    },
                  }}
                  className="inline-flex"
                >
                  <ArrowUpRight className="w-4 h-4" strokeWidth={2.2} />
                </motion.span>
                <motion.span
                  initial={{ x: -16, y: 16 }}
                  variants={{
                    hover: {
                      x: 0,
                      y: 0,
                      transition: { duration: 0.28, delay: 0.04, ease: [0.16, 1, 0.3, 1] },
                    },
                  }}
                  className="absolute inset-0 inline-flex items-center justify-center"
                >
                  <ArrowUpRight className="w-4 h-4" strokeWidth={2.2} />
                </motion.span>
              </span>
            </motion.button>
          </motion.div>
        </div>

        {/* Right Staggered Book Showcase Column */}
        <div
          className="lg:col-span-7 relative"
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={() => setIsPaused(false)}
          onFocusCapture={() => setIsPaused(true)}
          onBlurCapture={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setIsPaused(false);
            }
          }}
        >
          {/* Upper-Right "20k+ Books" Metric Callout */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.32, ease: [0.16, 1, 0.3, 1] }}
            className="flex items-baseline gap-2.5 lg:block lg:justify-end mb-4 lg:mb-0 lg:absolute lg:top-0 lg:right-2 z-20"
          >
            <div className="lg:text-left flex items-baseline gap-2 lg:block">
              <div className="font-display font-black text-[30px] sm:text-[40px] leading-none tracking-[-0.03em] text-[#141414] tabular-nums">
                {bookCount}k+
              </div>
              <div className="lg:mt-1.5 text-[14px] sm:text-[15px] font-semibold text-[#1A1918]">
                Books
              </div>
            </div>
          </motion.div>

          {/* 3-Book Cascading Diagonal Composition */}
          <div
            onTouchStart={handleHeroTouchStart}
            onTouchEnd={handleHeroTouchEnd}
            className="relative lg:pl-6"
          >
            {/* Stable-height slide stage so auto-sliding never shifts the controls below */}
            <div className="grid overflow-x-clip px-2 -mx-2 py-3 -my-3">
              <AnimatePresence initial={false} custom={direction}>
                <motion.div
                  key={currentSpread.id}
                  custom={direction}
                  variants={HERO_SLIDE_VARIANTS}
                  initial={prefersReducedMotion ? { opacity: 0 } : 'enter'}
                  animate="center"
                  exit={
                    prefersReducedMotion
                      ? { opacity: 0, pointerEvents: 'none' }
                      : 'exit'
                  }
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.2 }
                      : {
                          x: {
                            type: 'spring',
                            stiffness: 230,
                            damping: 28,
                            mass: 0.92,
                          },
                          opacity: { duration: 0.34, ease: [0.22, 1, 0.36, 1] },
                          scale: { duration: 0.36, ease: [0.22, 1, 0.36, 1] },
                        }
                  }
                  className="col-start-1 row-start-1 grid grid-cols-3 gap-2.5 sm:gap-5 lg:gap-6 items-start transform-gpu"
                >
                  {currentSpread.books.map((book, idx) => {
                    // Cascading diagonal staircase offsets with clean clearance below 20k+ callout
                    const verticalOffsetClass =
                      idx === 0
                        ? 'mt-0'
                        : idx === 1
                          ? 'mt-6 sm:mt-14 lg:mt-[68px]'
                          : 'mt-12 sm:mt-28 lg:mt-[138px]';

                    return (
                      <motion.div
                        key={book.id}
                        initial={
                          prefersReducedMotion ? false : { opacity: 0.4, y: 14 }
                        }
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          duration: 0.38,
                          delay: prefersReducedMotion ? 0 : idx * 0.045,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                        className={`${verticalOffsetClass} flex justify-center`}
                      >
                        <TiltBookCard
                          ariaLabel={`${book.title} by ${book.author}`}
                          onClick={onSelectBook ? () => onSelectBook(book.id) : undefined}
                          className="w-full max-w-[196px] aspect-[0.67]"
                        >
                          <BookCoverArt
                            id={book.id}
                            coverUrl={book.coverUrl}
                            title={book.title}
                            author={book.author}
                            accentHex={book.accentHex}
                          />
                        </TiltBookCard>
                      </motion.div>
                    );
                  })}
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Dedicated Showcase Controls Strip cleanly BELOW the book covers (zero overlap) */}
            <div className="mt-7 sm:mt-10 lg:mt-9 pt-5 border-t border-[#141414]/12 flex flex-row flex-wrap sm:flex-nowrap items-center justify-between gap-4 sm:gap-6">
              {/* Diagonal Split 14 / 20 Graphic Badge + Editorial Caption */}
              <motion.div
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.62, delay: 0.56, ease: [0.16, 1, 0.3, 1] }}
                className="flex items-center gap-3.5 sm:gap-5 min-w-0"
              >
                {/* Split Teal / Ink Square */}
                <div
                  aria-label={`Collection ${currentSpread.currentNumber} of ${currentSpread.totalNumber}`}
                  className="relative w-[68px] h-[68px] sm:w-[80px] sm:h-[80px] shrink-0 overflow-hidden shadow-[0_10px_22px_-8px_rgba(20,18,16,0.28)] select-none"
                >
                  {/* Top-left teal triangle */}
                  <div
                    className="absolute inset-0 bg-[#00A9B5]"
                    style={{ clipPath: 'polygon(0 0, 100% 0, 0 100%)' }}
                  />
                  {/* Bottom-right ink black triangle */}
                  <div
                    className="absolute inset-0 bg-[#141414]"
                    style={{ clipPath: 'polygon(100% 0, 100% 100%, 0 100%)' }}
                  />
                  {/* Crisp white diagonal divider line */}
                  <svg
                    viewBox="0 0 100 100"
                    className="absolute inset-0 w-full h-full pointer-events-none"
                    aria-hidden="true"
                  >
                    <line
                      x1="12"
                      y1="88"
                      x2="88"
                      y2="12"
                      stroke="#FFFFFF"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                  </svg>

                  {/* Top-left rolling number */}
                  <div className="absolute top-2 left-2.5 h-7 overflow-hidden">
                    <AnimatePresence mode="popLayout" initial={false}>
                      <motion.span
                        key={currentSpread.currentNumber}
                        initial={{ y: direction > 0 ? 22 : -22, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: direction > 0 ? -22 : 22, opacity: 0 }}
                        transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
                        className="block font-display font-extrabold text-[19px] sm:text-[20px] leading-none text-white tabular-nums"
                      >
                        {currentSpread.currentNumber}
                      </motion.span>
                    </AnimatePresence>
                  </div>

                  {/* Bottom-right total number */}
                  <span className="absolute bottom-2 right-2.5 font-display font-extrabold text-[19px] sm:text-[20px] leading-none text-white tabular-nums">
                    {currentSpread.totalNumber}
                  </span>
                </div>

                {/* Editorial Caption */}
                <div className="min-w-0 sm:min-w-[185px]">
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={currentSpread.id}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                    >
                      <div className="font-display font-bold text-[16px] sm:text-[18px] text-[#141414] leading-tight">
                        {currentSpread.label}
                      </div>
                      <p className="mt-1 sm:mt-1.5 text-[12.5px] sm:text-[13.5px] leading-[1.4] text-[#45423E]">
                        {currentSpread.captionLine1}
                        <br />
                        {currentSpread.captionLine2}
                      </p>
                    </motion.div>
                  </AnimatePresence>
                </div>
              </motion.div>

              {/* Spread Progress Indicators & Circular Carousel Navigation Buttons (< >) */}
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.58, delay: 0.64, ease: [0.16, 1, 0.3, 1] }}
                className="flex items-center gap-4 ml-auto sm:ml-0 shrink-0"
              >
                {activeSpreads.length > 1 && (
                  <div
                    role="tablist"
                    aria-label="Featured book collections"
                    className="hidden sm:flex items-center gap-1.5"
                  >
                    {activeSpreads.map((spread, idx) => {
                      const isCurrent = idx === activeIndex;
                      return (
                        <button
                          key={spread.id}
                          type="button"
                          role="tab"
                          aria-selected={isCurrent}
                          aria-label={`View ${spread.label} collection`}
                          onClick={() => handleJumpToSpread(idx)}
                          className="py-3 px-0.5 cursor-pointer group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141414]"
                        >
                          <span
                            className={`block h-[2.5px] overflow-hidden transition-all duration-300 ${
                              isCurrent
                                ? 'w-8 bg-[#141414]/20'
                                : 'w-3.5 bg-[#141414]/22 group-hover:bg-[#141414]/50'
                            }`}
                          >
                            {isCurrent && (
                              <motion.span
                                key={`${spread.id}-${isPaused ? 'paused' : 'playing'}`}
                                initial={{ scaleX: isPaused || prefersReducedMotion ? 1 : 0 }}
                                animate={{ scaleX: 1 }}
                                transition={{
                                  duration:
                                    isPaused || prefersReducedMotion
                                      ? 0
                                      : AUTO_SLIDE_INTERVAL_MS / 1000,
                                  ease: 'linear',
                                }}
                                className="block h-full w-full origin-left bg-[#141414]"
                              />
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex items-center gap-2.5 sm:gap-3">
                  <motion.button
                    type="button"
                    onClick={() => handleStep(-1)}
                    whileHover={{ scale: 1.07 }}
                    whileTap={{ scale: 0.92 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                    aria-label="Previous featured book set"
                    className="group w-11 h-11 rounded-full border-[1.5px] border-[#141414] inline-flex items-center justify-center text-[#141414] hover:bg-[#141414] hover:text-[#DFD9D3] transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#141414]"
                  >
                    <ChevronLeft
                      className="w-4 h-4 transition-transform duration-200 group-hover:-translate-x-0.5"
                      strokeWidth={2.2}
                    />
                  </motion.button>
                  <motion.button
                    type="button"
                    onClick={() => handleStep(1)}
                    whileHover={{ scale: 1.07 }}
                    whileTap={{ scale: 0.92 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                    aria-label="Next featured book set"
                    className="group w-11 h-11 rounded-full border-[1.5px] border-[#141414] inline-flex items-center justify-center text-[#141414] hover:bg-[#141414] hover:text-[#DFD9D3] transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#141414]"
                  >
                    <ChevronRight
                      className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5"
                      strokeWidth={2.2}
                    />
                  </motion.button>
                </div>
              </motion.div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
