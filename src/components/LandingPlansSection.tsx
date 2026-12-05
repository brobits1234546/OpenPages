import { motion } from 'motion/react';
import { ArrowUpRight, Check, Minus } from 'lucide-react';
import type { ProBillingCycle } from '../services/userApi';

interface LandingPlansSectionProps {
  onStartFree: () => void;
  onUpgradePro?: (billingCycle?: ProBillingCycle) => void;
}

const PRO_MONTHLY_USD = 1;
const PRO_MONTHLY_ETB = 130;
const PRO_YEARLY_USD = 9.6;
const PRO_YEARLY_ETB = 1248;

export function LandingPlansSection({
  onStartFree,
  onUpgradePro,
}: LandingPlansSectionProps) {
  const handleChoosePlan = (cycle: ProBillingCycle) => {
    if (onUpgradePro) {
      onUpgradePro(cycle);
    } else {
      onStartFree();
    }
  };

  return (
    <div
      aria-label="OpenPages Reading Plans"
      className="pt-8 sm:pt-10 lg:pt-12 space-y-6 sm:space-y-7"
    >
      {/* Editorial Plan Header Bar */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.3 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="w-full border border-[#141414] bg-[#ECE7E2] px-4 sm:px-6 py-3.5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
      >
        <p className="font-display font-bold text-[14.5px] sm:text-[16px] leading-[1.4] tracking-[-0.01em] text-[#141414]">
          Start free or subscribe to OpenPages Pro monthly or yearly
        </p>
        <span className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[#5A5651] whitespace-nowrap shrink-0">
          Free Plan · Monthly · Yearly (20% Off)
        </span>
      </motion.div>

      {/* Three Plan Boxes: Free Plan, Pro Monthly, and Pro Yearly (Save 20%) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6 items-stretch">
        {/* 01 · FREE PLAN */}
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
                <div className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-[#5A5651]">
                  Starter Access
                </div>
                <h3 className="mt-1 font-display font-black text-[23px] tracking-[-0.025em] text-[#141414]">
                  Free Plan
                </h3>
              </div>
              <div className="text-right tabular-nums">
                <span className="font-display font-black text-[32px] leading-none tracking-[-0.03em] text-[#141414]">
                  $0
                </span>
                <span className="block text-[12px] font-medium text-[#5A5651] mt-0.5">
                  free forever
                </span>
              </div>
            </div>

            <p className="text-[14px] leading-[1.6] text-[#3F3C38]">
              Start reading immediately with full access to the OpenPages English catalog and reader tools.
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
                  <strong className="font-semibold text-[#4B4742]">Audiobook</strong> not included
                </span>
              </li>
              <li className="flex items-start gap-2.5 text-[#66615B]">
                <Minus className="w-4 h-4 text-[#8C857D] shrink-0 mt-0.5" strokeWidth={2.2} />
                <span>
                  <strong className="font-semibold text-[#4B4742]">Books in different languages</strong>{' '}
                  not included
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#008C96] shrink-0 mt-0.5" strokeWidth={2.4} />
                <span>Unlimited online eBook reading in browser</span>
              </li>
            </ul>
          </div>

          <div className="pt-7 mt-6 border-t border-[#141414]/12">
            <button
              type="button"
              onClick={onStartFree}
              className="w-full h-11 px-5 bg-[#141414] text-[#F5F2EE] hover:bg-[#2A2825] text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>Use Free Plan</span>
              <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>
        </motion.article>

        {/* 02 · OPENPAGES PRO MONTHLY */}
        <motion.article
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.5, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
          className="relative flex flex-col justify-between border-[1.5px] border-[#141414] bg-[#ECE7E2] p-6 sm:p-7"
        >
          <div className="space-y-5">
            <div className="flex items-baseline justify-between gap-3 pb-4 border-b border-[#141414]/15">
              <div>
                <div className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-[#007D87]">
                  Monthly Plan
                </div>
                <h3 className="mt-1 font-display font-black text-[23px] tracking-[-0.025em] text-[#141414]">
                  Pro Monthly
                </h3>
              </div>
              <div className="text-right tabular-nums">
                <span className="font-display font-black text-[32px] leading-none tracking-[-0.03em] text-[#141414]">
                  ${PRO_MONTHLY_USD}
                </span>
                <span className="block text-[12px] font-medium text-[#5A5651] mt-0.5">
                  / month · {PRO_MONTHLY_ETB} ETB
                </span>
              </div>
            </div>

            <p className="text-[14px] leading-[1.6] text-[#3F3C38]">
              Pay month-to-month for full listening, unlimited offline EPUBs, and multi-language reading.
            </p>

            <ul className="space-y-3 text-[13.5px] text-[#1D1C1A] pt-1">
              <li className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#008C96] shrink-0 mt-0.5" strokeWidth={2.4} />
                <span>
                  <strong className="font-semibold text-[#141414]">Audiobook</strong> — stream real
                  Internet Archive &amp; LibriVox recordings
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#008C96] shrink-0 mt-0.5" strokeWidth={2.4} />
                <span>
                  <strong className="font-semibold text-[#141414]">Unlimited Download</strong> — save
                  as many offline EPUBs as you like
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#008C96] shrink-0 mt-0.5" strokeWidth={2.4} />
                <span>
                  <strong className="font-semibold text-[#141414]">Books in different languages</strong>{' '}
                  — Spanish, French, Amharic, Arabic, German &amp; more
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#008C96] shrink-0 mt-0.5" strokeWidth={2.4} />
                <span>30 days of OpenPages Pro access per payment</span>
              </li>
            </ul>
          </div>

          <div className="pt-7 mt-6 border-t border-[#141414]/15">
            <button
              type="button"
              onClick={() => handleChoosePlan('monthly')}
              className="w-full h-11 px-5 bg-[#141414] text-[#F5F2EE] hover:bg-[#008C96] text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>Choose Monthly ($1)</span>
              <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>
        </motion.article>

        {/* 03 · OPENPAGES PRO YEARLY (SAVE 20% — Inverted Editorial Ink Sheet) */}
        <motion.article
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.5, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
          className="relative border-[1.5px] border-[#141414] bg-[#141414] text-[#F5F2EE] p-6 sm:p-7 flex flex-col justify-between"
        >
          <div className="space-y-5">
            <div className="flex items-baseline justify-between gap-3 pb-4 border-b border-white/14">
              <div>
                <div className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-[#29C8D3]">
                  Yearly Plan · Save 20%
                </div>
                <h3 className="mt-1 font-display font-black text-[23px] tracking-[-0.025em] text-[#F5F2EE]">
                  Pro Yearly
                </h3>
              </div>
              <div className="text-right tabular-nums">
                <div className="flex items-baseline justify-end gap-1.5">
                  <span className="text-[15px] font-medium text-[#8B857D] line-through">
                    $12
                  </span>
                  <span className="font-display font-black text-[32px] leading-none tracking-[-0.03em] text-[#F5F2EE]">
                    ${PRO_YEARLY_USD.toFixed(2)}
                  </span>
                </div>
                <span className="block text-[12px] font-medium text-[#A9A299] mt-0.5">
                  / year · {PRO_YEARLY_ETB.toLocaleString()} ETB
                </span>
              </div>
            </div>

            <p className="text-[14px] leading-[1.6] text-[#CFC8BF]">
              Pay once for a full year ($0.80/mo) and save 20% off monthly pricing with every Pro feature unlocked.
            </p>

            <ul className="space-y-3 text-[13.5px] text-[#E6E0D8] pt-1">
              <li className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#29C8D3] shrink-0 mt-0.5" strokeWidth={2.4} />
                <span>
                  <strong className="font-semibold text-white">Save 20% ($2.40 / 312 ETB off)</strong>{' '}
                  with one annual payment
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#29C8D3] shrink-0 mt-0.5" strokeWidth={2.4} />
                <span>
                  <strong className="font-semibold text-white">Audiobook</strong> — stream real
                  Internet Archive &amp; LibriVox recordings
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#29C8D3] shrink-0 mt-0.5" strokeWidth={2.4} />
                <span>
                  <strong className="font-semibold text-white">Unlimited Download</strong> — save
                  as many offline EPUBs as you like
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#29C8D3] shrink-0 mt-0.5" strokeWidth={2.4} />
                <span>
                  <strong className="font-semibold text-white">Books in different languages</strong>{' '}
                  — 365 days of full catalog access
                </span>
              </li>
            </ul>
          </div>

          <div className="pt-7 mt-6 border-t border-white/14">
            <button
              type="button"
              onClick={() => handleChoosePlan('yearly')}
              className="w-full h-11 px-5 bg-[#F5F2EE] text-[#141414] hover:bg-[#00A9B5] hover:text-white text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>Choose Yearly (Save 20%)</span>
              <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>
        </motion.article>
      </div>
    </div>
  );
}
