import { motion } from 'motion/react';
import { ArrowUpRight, Check, Lock, Minus } from 'lucide-react';

interface LandingPlansSectionProps {
  onStartFree: () => void;
}

const MONTHLY_PRICE = 3.9;
const YEARLY_REGULAR = MONTHLY_PRICE * 12; // 46.80
const YEARLY_DISCOUNT_RATE = 0.3;
const YEARLY_DISCOUNTED = YEARLY_REGULAR * (1 - YEARLY_DISCOUNT_RATE); // 32.76
const YEARLY_SAVINGS = YEARLY_REGULAR - YEARLY_DISCOUNTED; // 14.04
const YEARLY_EFFECTIVE_MONTHLY = YEARLY_DISCOUNTED / 12; // 2.73

export function LandingPlansSection({ onStartFree }: LandingPlansSectionProps) {
  return (
    <div
      aria-label="OpenPages Reading Plans"
      className="pt-8 sm:pt-10 lg:pt-12 space-y-6 sm:space-y-7"
    >
      {/* Notice Text Box Before the Plan Boxes */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.3 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="w-full border border-[#141414] bg-[#ECE7E2] px-4 sm:px-6 py-3.5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
      >
        <p className="font-display font-bold text-[14.5px] sm:text-[16px] leading-[1.4] tracking-[-0.01em] text-[#141414]">
          Use OpenPages for Free Plan And Subscriptions Will Come In the Future
        </p>
        <span className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[#55514C] whitespace-nowrap shrink-0">
          Free Access Active Now
        </span>
      </motion.div>

      {/* Three Plan Boxes: Free (Active), Monthly (Blurred), Yearly (Blurred) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6 items-stretch">
        {/* 01 · FREE PLAN (Active & Unblurred) */}
        <motion.article
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="relative flex flex-col justify-between border-[1.5px] border-[#141414] bg-[#F5F2EE] p-6 sm:p-7"
        >
          <div className="space-y-5">
            <div className="flex items-baseline justify-between gap-3 pb-4 border-b border-[#141414]/15">
              <div>
                <div className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-[#008C96]">
                  Available Now
                </div>
                <h3 className="mt-1 font-display font-black text-[24px] tracking-[-0.025em] text-[#141414]">
                  Free Plan
                </h3>
              </div>
              <div className="text-right tabular-nums">
                <span className="font-display font-black text-[34px] leading-none tracking-[-0.03em] text-[#141414]">
                  $0
                </span>
                <span className="block text-[12px] font-medium text-[#5A5651] mt-0.5">
                  free forever
                </span>
              </div>
            </div>

            <p className="text-[14px] leading-[1.6] text-[#3F3C38]">
              Start reading immediately with full access to the OpenPages catalog and reader tools.
            </p>

            <ul className="space-y-3 text-[13.5px] text-[#1D1C1A] pt-1">
              <li className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#008C96] shrink-0 mt-0.5" strokeWidth={2.4} />
                <span>
                  <strong className="font-semibold text-[#141414]">4 book downloads per week</strong>{' '}
                  (EPUB offline editions)
                </span>
              </li>
              <li className="flex items-start gap-2.5 text-[#66615B]">
                <Minus className="w-4 h-4 text-[#8C857D] shrink-0 mt-0.5" strokeWidth={2.2} />
                <span>
                  <strong className="font-semibold text-[#4B4742]">No audiobooks</strong> included
                  on Free Plan
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#008C96] shrink-0 mt-0.5" strokeWidth={2.4} />
                <span>Unlimited online eBook reading in browser</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#008C96] shrink-0 mt-0.5" strokeWidth={2.4} />
                <span>Personal library, reading history &amp; search feed</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#008C96] shrink-0 mt-0.5" strokeWidth={2.4} />
                <span>All other OpenPages features free to use</span>
              </li>
            </ul>
          </div>

          <div className="pt-7 mt-6 border-t border-[#141414]/12">
            <button
              type="button"
              onClick={onStartFree}
              className="w-full h-11 px-5 bg-[#141414] text-[#F5F2EE] hover:bg-[#00A9B5] text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>Use Free Plan</span>
              <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>
        </motion.article>

        {/* 02 · MONTHLY PLAN (Blurred · Future Subscription) */}
        <motion.article
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.5, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
          className="relative overflow-hidden border border-[#141414]/25 bg-[#ECE7E2]/90 p-6 sm:p-7 flex flex-col justify-between"
        >
          {/* Blurred Plan Content */}
          <div
            aria-hidden="true"
            className="flex flex-col justify-between h-full blur-[5px] select-none pointer-events-none opacity-80"
          >
            <div className="space-y-5">
              <div className="flex items-baseline justify-between gap-3 pb-4 border-b border-[#141414]/15">
                <div>
                  <div className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-[#55514C]">
                    Monthly
                  </div>
                  <h3 className="mt-1 font-display font-black text-[24px] tracking-[-0.025em] text-[#141414]">
                    Monthly Plan
                  </h3>
                </div>
                <div className="text-right tabular-nums">
                  <span className="font-display font-black text-[34px] leading-none tracking-[-0.03em] text-[#141414]">
                    ${MONTHLY_PRICE.toFixed(2)}
                  </span>
                  <span className="block text-[12px] font-medium text-[#5A5651] mt-0.5">
                    per month
                  </span>
                </div>
              </div>

              <p className="text-[14px] leading-[1.6] text-[#3F3C38]">
                Full access to every OpenPages feature, unlimited downloads, and audiobooks.
              </p>

              <ul className="space-y-3 text-[13.5px] text-[#1D1C1A] pt-1">
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#141414] shrink-0 mt-0.5" strokeWidth={2.4} />
                  <span>Access to all OpenPages features</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#141414] shrink-0 mt-0.5" strokeWidth={2.4} />
                  <span>Unlimited weekly book downloads</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#141414] shrink-0 mt-0.5" strokeWidth={2.4} />
                  <span>Full audiobook library &amp; player queue</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#141414] shrink-0 mt-0.5" strokeWidth={2.4} />
                  <span>Cloud reading sync &amp; 2-day reminders</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#141414] shrink-0 mt-0.5" strokeWidth={2.4} />
                  <span>Flexible monthly billing, cancel anytime</span>
                </li>
              </ul>
            </div>

            <div className="pt-7 mt-6 border-t border-[#141414]/12">
              <div className="w-full h-11 px-5 bg-[#141414] text-[#F5F2EE] text-[14px] font-semibold inline-flex items-center justify-center">
                Subscribe · ${MONTHLY_PRICE.toFixed(2)}/mo
              </div>
            </div>
          </div>

          {/* Crisp Unblurred Future-Plan Overlay */}
          <div className="absolute inset-0 flex items-center justify-center p-5 bg-[#DFD9D3]/35">
            <div className="border border-[#141414]/30 bg-[#F5F2EE]/95 px-4 py-3 text-center shadow-sm max-w-[240px]">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#55514C]">
                <Lock className="w-3.5 h-3.5" />
                <span>Coming in the Future</span>
              </div>
              <div className="mt-1 font-display font-bold text-[15px] text-[#141414] tabular-nums">
                Monthly · ${MONTHLY_PRICE.toFixed(2)}/mo
              </div>
              <div className="mt-0.5 text-[12px] text-[#5A5651]">
                All features unlocked
              </div>
            </div>
          </div>
        </motion.article>

        {/* 03 · YEARLY PLAN (Blurred · Future Subscription · 30% Off) */}
        <motion.article
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.5, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
          className="relative overflow-hidden border border-[#141414]/25 bg-[#ECE7E2]/90 p-6 sm:p-7 flex flex-col justify-between"
        >
          {/* Blurred Plan Content */}
          <div
            aria-hidden="true"
            className="flex flex-col justify-between h-full blur-[5px] select-none pointer-events-none opacity-80"
          >
            <div className="space-y-5">
              <div className="flex items-baseline justify-between gap-3 pb-4 border-b border-[#141414]/15">
                <div>
                  <div className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-[#008C96]">
                    Yearly · 30% Off
                  </div>
                  <h3 className="mt-1 font-display font-black text-[24px] tracking-[-0.025em] text-[#141414]">
                    Yearly Plan
                  </h3>
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-[12px] text-[#6A655F] line-through">
                    ${YEARLY_REGULAR.toFixed(2)}/yr
                  </div>
                  <span className="font-display font-black text-[34px] leading-none tracking-[-0.03em] text-[#141414]">
                    ${YEARLY_DISCOUNTED.toFixed(2)}
                  </span>
                  <span className="block text-[12px] font-medium text-[#5A5651] mt-0.5">
                    per year (${YEARLY_EFFECTIVE_MONTHLY.toFixed(2)}/mo)
                  </span>
                </div>
              </div>

              <p className="text-[14px] leading-[1.6] text-[#3F3C38] tabular-nums">
                Full access to all features. Save ${YEARLY_SAVINGS.toFixed(2)} per year with 30%
                annual savings vs. ${MONTHLY_PRICE.toFixed(2)} × 12 (${YEARLY_REGULAR.toFixed(2)}).
              </p>

              <ul className="space-y-3 text-[13.5px] text-[#1D1C1A] pt-1">
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#141414] shrink-0 mt-0.5" strokeWidth={2.4} />
                  <span>Access to all OpenPages features</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#141414] shrink-0 mt-0.5" strokeWidth={2.4} />
                  <span>Unlimited weekly book downloads</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#141414] shrink-0 mt-0.5" strokeWidth={2.4} />
                  <span>Full audiobook library &amp; player queue</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#141414] shrink-0 mt-0.5" strokeWidth={2.4} />
                  <span>30% off annual rate (save ${YEARLY_SAVINGS.toFixed(2)}/yr)</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#141414] shrink-0 mt-0.5" strokeWidth={2.4} />
                  <span>Cloud library sync &amp; reading reminders</span>
                </li>
              </ul>
            </div>

            <div className="pt-7 mt-6 border-t border-[#141414]/12">
              <div className="w-full h-11 px-5 bg-[#141414] text-[#F5F2EE] text-[14px] font-semibold inline-flex items-center justify-center">
                Subscribe · ${YEARLY_DISCOUNTED.toFixed(2)}/yr
              </div>
            </div>
          </div>

          {/* Crisp Unblurred Future-Plan Overlay */}
          <div className="absolute inset-0 flex items-center justify-center p-5 bg-[#DFD9D3]/35">
            <div className="border border-[#141414]/30 bg-[#F5F2EE]/95 px-4 py-3 text-center shadow-sm max-w-[250px]">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#55514C]">
                <Lock className="w-3.5 h-3.5" />
                <span>Coming in the Future</span>
              </div>
              <div className="mt-1 font-display font-bold text-[15px] text-[#141414] tabular-nums">
                Yearly · ${YEARLY_DISCOUNTED.toFixed(2)}/yr
              </div>
              <div className="mt-0.5 text-[12px] text-[#5A5651] tabular-nums">
                30% off ${YEARLY_REGULAR.toFixed(2)}/yr · All features
              </div>
            </div>
          </div>
        </motion.article>
      </div>
    </div>
  );
}
