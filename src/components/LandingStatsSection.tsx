import { useEffect, useRef, useState } from 'react';
import { motion, useInView } from 'motion/react';
import { fetchPlatformStats, type PlatformStats } from '../services/reviewsApi';

function AnimatedNumber({ value }: { value: number }) {
  const [display, setDisplay] = useState(0);
  const ref = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(ref, { once: true, amount: 0.35 });

  useEffect(() => {
    if (!inView) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || value <= 0) {
      setDisplay(value);
      return;
    }

    const duration = 700;
    const start = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(eased * value));
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [value, inView]);

  return (
    <span ref={ref} className="tabular-nums">
      {display.toLocaleString()}
    </span>
  );
}

export function LandingStatsSection() {
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    fetchPlatformStats(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setStats(data);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setStats({
            totalReaders: 0,
            totalBooksFinished: 0,
            totalBooksDownloaded: 0,
          });
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, []);

  const items = [
    {
      index: '01',
      label: 'Total Readers',
      caption: 'Registered readers on OpenPages',
      value: stats?.totalReaders ?? 0,
      accent: 'text-[#141414]',
    },
    {
      index: '02',
      label: 'Books Finished',
      caption: 'Completed cover to cover',
      value: stats?.totalBooksFinished ?? 0,
      accent: 'text-[#008C96]',
    },
    {
      index: '03',
      label: 'Downloaded Books',
      caption: 'Saved locally for offline reading',
      value: stats?.totalBooksDownloaded ?? 0,
      accent: 'text-[#141414]',
    },
  ];

  return (
    <section
      aria-label="OpenPages Community Statistics"
      className="relative w-full px-4 sm:px-10 lg:px-14 pt-6 sm:pt-10 pb-14 lg:pb-24"
    >
      {/* Editorial Heading & Text on Top */}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.3 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        className="max-w-2xl"
      >
        <h2 className="font-display font-black uppercase tracking-[-0.03em] leading-[0.98] text-[clamp(1.75rem,5.5vw,2.85rem)] text-[#141414] text-balance">
          OPENPAGES IN NUMBERS
        </h2>
        <p className="mt-3 text-[14.5px] sm:text-[15.5px] leading-[1.6] text-[#3B3835]">
          Live reading activity shared across our growing open library — every reader, finished book, and offline download counted in real time.
        </p>
      </motion.div>

      {/* Unboxed Vertical Editorial Count Ledger */}
      <div className="mt-8 sm:mt-10 border-t border-b border-[#141414]/20 divide-y divide-[#141414]/15">
        {items.map((item, idx) => (
          <motion.div
            key={item.index}
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{
              duration: 0.45,
              delay: idx * 0.06,
              ease: [0.16, 1, 0.3, 1],
            }}
            className="py-6 sm:py-8 flex items-baseline sm:items-center justify-between gap-6"
          >
            <div className="flex items-baseline gap-4 sm:gap-7 min-w-0">
              <span className="font-mono text-[12px] sm:text-[13px] font-semibold text-[#756F67] tabular-nums shrink-0">
                {item.index}
              </span>
              <div className="min-w-0">
                <div className="font-display font-bold text-[18px] sm:text-[22px] tracking-[-0.02em] text-[#141414] leading-tight">
                  {item.label}
                </div>
                <p className="mt-1 text-[13px] sm:text-[14px] text-[#55514C]">
                  {item.caption}
                </p>
              </div>
            </div>

            <div className="shrink-0 text-right">
              {loading ? (
                <div className="h-[44px] sm:h-[60px] w-24 sm:w-32 bg-[#CFC8BF]/70 animate-pulse" />
              ) : (
                <div
                  className={`font-display font-black tracking-[-0.04em] leading-none text-[clamp(2.35rem,6vw,4.5rem)] ${item.accent}`}
                >
                  <AnimatedNumber value={item.value} />
                </div>
              )}
            </div>
          </motion.div>
        ))}
      </div>
    </section>
  );
}
