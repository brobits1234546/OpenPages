import { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowUpLeft, Bell } from 'lucide-react';
import { LandingPlansSection } from './LandingPlansSection';
import type { ProBillingCycle } from '../services/userApi';

const MARQUEE_ITEMS = Array.from({ length: 12 }, (_, index) => index);

interface TrendingSectionProps {
  onStartFree?: () => void;
  onUpgradePro?: (billingCycle?: ProBillingCycle) => void;
}

export function TrendingSection({
  onStartFree,
  onUpgradePro,
}: TrendingSectionProps) {
  const [bellNotified, setBellNotified] = useState(false);
  const [bellRingCount, setBellRingCount] = useState(0);

  const handleBellClick = () => {
    setBellNotified((prev) => !prev);
    setBellRingCount((prev) => prev + 1);
  };

  const handleScrollTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <section
      aria-label="Trending and Popular eBooks"
      className="relative w-full px-4 sm:px-10 lg:px-14 pt-4 sm:pt-6 pb-12 lg:pb-20"
    >
      {/* Bold Structural Horizontal Rule */}
      <motion.div
        initial={{ scaleX: 0 }}
        whileInView={{ scaleX: 1 }}
        viewport={{ once: true, amount: 0.4 }}
        transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
        className="h-[1.5px] w-full origin-left bg-[#181716]"
      />

      {/* Horizontal Black Subscription & Free eBooks Marquee Strip */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.3 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        aria-label="OpenPages Plans Marquee"
        className="group/sale relative mt-6 w-full h-[50px] sm:h-[54px] bg-[#141414] text-white overflow-hidden select-none flex items-center"
      >
        <div className="animate-horizontal-marquee flex items-center shrink-0">
          {[0, 1].map((track) => (
            <div
              key={track}
              className="flex items-center gap-10 pr-10 shrink-0"
            >
              {MARQUEE_ITEMS.map((item) => (
                <div
                  key={`${track}-${item}`}
                  className="flex items-center gap-3.5 text-[12.5px] sm:text-[13.5px] font-display font-semibold tracking-[0.18em] uppercase text-white/95 whitespace-nowrap"
                >
                  <span>FREE EBOOKS</span>
                  <span className="text-[#F7E300] font-bold">PRO $1/MO</span>
                  <span>20% OFF YEARLY</span>
                  <span
                    aria-hidden="true"
                    className="ml-6 inline-block w-1.5 h-1.5 bg-white/35"
                  />
                </div>
              ))}
            </div>
          ))}
        </div>
      </motion.div>

      {/* Free Plan & OpenPages Pro Plan Directly Under the Marquee */}
      <LandingPlansSection
        onStartFree={onStartFree ?? (() => {})}
        onUpgradePro={onUpgradePro ?? onStartFree ?? (() => {})}
      />

      {/* Editorial Statement & Dual-Square Action Cluster */}
      <div className="pt-8 sm:pt-10 lg:pt-12 flex flex-col sm:flex-row sm:items-center justify-between gap-7 sm:gap-10">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.65, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
          className="flex items-center gap-7 sm:gap-9"
        >
          <div
            aria-hidden="true"
            className="hidden sm:block w-[1.5px] h-[96px] bg-[#181716] shrink-0"
          />

          <p className="text-[19.5px] sm:text-[26px] xl:text-[28px] leading-[1.4] sm:leading-[1.42] tracking-[-0.015em] font-medium text-[#181716] max-w-[540px]">
            Read trending{' '}
            <strong className="font-display font-extrabold text-[#141414]">
              eBooks
            </strong>{' '}
            free online, or unlock audiobooks and unlimited downloads with Pro.{' '}
            <motion.span
              whileHover={{ rotate: 24, scale: 1.15 }}
              transition={{ type: 'spring', stiffness: 320, damping: 16 }}
              className="inline-flex align-middle ml-1 -mt-1 cursor-pointer"
              aria-hidden="true"
            >
              <svg viewBox="0 0 28 28" className="w-7 h-7">
                <defs>
                  <radialGradient id="blissGlobe" cx="35%" cy="30%" r="70%">
                    <stop offset="0%" stopColor="#60A5FA" />
                    <stop offset="65%" stopColor="#2563EB" />
                    <stop offset="100%" stopColor="#1E3A8A" />
                  </radialGradient>
                </defs>
                <circle cx="14" cy="14" r="12.5" fill="url(#blissGlobe)" />
                <path
                  d="M8.5 7.5 C10.5 6.5 14 7.5 13.5 10.5 C13 13 9.5 13.5 10.5 16.5 C11.2 18.5 14 19 13.2 21.5 C10 21.5 6.2 18.2 5.8 14 C5.6 11.4 6.8 8.4 8.5 7.5 Z"
                  fill="#4ADE80"
                  opacity="0.92"
                />
                <path
                  d="M16.5 6.5 C19.8 7.5 22.2 10.2 22.4 13.5 C21 15 18.6 14.4 18 12.6 C17.4 10.8 15.4 9 16.5 6.5 Z"
                  fill="#22C55E"
                  opacity="0.9"
                />
                <path
                  d="M17.2 16.2 C19.5 15.8 21.5 17.4 20.6 20 C19.4 21.6 17.5 22.4 16 22.2 C16.2 19.8 15.8 17.2 17.2 16.2 Z"
                  fill="#4ADE80"
                  opacity="0.88"
                />
              </svg>
            </motion.span>
          </p>
        </motion.div>

        {/* Staggered Overlapping Dual-Square Action Cluster */}
        <motion.div
          initial={{ opacity: 0, scale: 0.92 }}
          whileInView={{ opacity: 1, scale: 1 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.62, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="flex justify-end items-center shrink-0 self-end sm:self-auto"
        >
          <div className="relative w-[108px] h-[108px]">
            {/* Top-Left Ink Black Arrow Square */}
            <motion.button
              type="button"
              onClick={handleScrollTop}
              aria-label="Scroll back to top"
              whileHover={{ y: -3, x: -3 }}
              whileTap={{ scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 400, damping: 24 }}
              className="group absolute top-0 left-0 w-[60px] h-[60px] bg-[#141414] text-white inline-flex items-center justify-center shadow-[0_12px_24px_-8px_rgba(20,18,16,0.38)] hover:bg-[#23211F] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#141414]"
            >
              <ArrowUpLeft
                className="w-5 h-5 transition-transform duration-200 group-hover:-translate-x-0.5 group-hover:-translate-y-0.5"
                strokeWidth={2.2}
              />
            </motion.button>

            {/* Bottom-Right Overlapping Crisp White Notification Bell Square */}
            <motion.button
              type="button"
              onClick={handleBellClick}
              aria-label={
                bellNotified
                  ? 'Reading alerts enabled'
                  : 'Toggle reading alerts'
              }
              aria-pressed={bellNotified}
              whileHover={{ y: -3, scale: 1.04 }}
              whileTap={{ scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 400, damping: 24 }}
              className="absolute bottom-0 right-0 w-[60px] h-[60px] bg-white text-[#141414] inline-flex items-center justify-center shadow-[0_14px_28px_-8px_rgba(20,18,16,0.16)] border border-black/5 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#141414]"
            >
              <motion.span
                key={bellRingCount}
                animate={
                  bellRingCount > 0
                    ? { rotate: [0, -18, 16, -12, 8, 0] }
                    : { rotate: 0 }
                }
                transition={{ duration: 0.55, ease: 'easeInOut' }}
                className="inline-flex items-center justify-center"
              >
                <Bell
                  className="w-5 h-5 transition-colors duration-200"
                  fill={bellNotified ? '#141414' : 'none'}
                  strokeWidth={2.1}
                />
              </motion.span>
            </motion.button>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
