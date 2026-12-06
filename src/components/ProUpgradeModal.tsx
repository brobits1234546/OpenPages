import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  initializeChapaProCheckout,
  verifyChapaProPayment,
  type ChapaInitResponse,
  type ProBillingCycle,
  type UserEntitlements,
} from '../services/userApi';
import {
  isDarkDashboardTheme,
  normalizeDashboardTheme,
  type DashboardTheme,
} from '../constants/themes';
import { SearchingDots } from './SearchingDots';
import { DownloadLimitLiftNotice } from './DownloadLimitLiftNotice';
import { useDownloadLimitLift } from '../hooks/useDownloadLimitLift';

export type ProUpgradeReason = 'audiobook' | 'languages' | 'downloads' | 'general';

interface ProUpgradeModalProps {
  open: boolean;
  reason?: ProUpgradeReason;
  initialBillingCycle?: ProBillingCycle;
  entitlements: UserEntitlements;
  initialVerifyRef?: string | null;
  onClose: () => void;
  onUpgraded: (entitlements: UserEntitlements) => void;
}

const PLAN_PRICING = {
  monthly: {
    label: 'Monthly',
    etbDisplay: '130 ETB',
    usdDisplay: '$1',
    periodSuffix: '/mo',
    sublabel: 'Billed monthly',
  },
  yearly: {
    label: 'Yearly',
    etbDisplay: '1,248 ETB',
    usdDisplay: '$9.60',
    periodSuffix: '/yr',
    sublabel: 'Save 20%',
  },
} as const;

const REASON_SUBTITLE: Record<ProUpgradeReason, string> = {
  audiobook: 'Listen to full audiobooks right inside your OpenPages library.',
  languages: 'Translate books, excerpts, and reader pages into 11+ languages.',
  downloads: 'Unlock unlimited offline EPUB downloads with no weekly limit.',
  general: 'Full audiobooks, unlimited offline EPUBs, and multi-language reading.',
};

const PRO_INCLUDES = [
  'Full LibriVox & Archive audiobooks',
  'Unlimited offline EPUB downloads',
  'Translate books into 11+ languages',
] as const;

function detectActiveDashboardTheme(): DashboardTheme {
  if (typeof document === 'undefined') return 'light';
  const attr =
    document.documentElement.dataset.dashTheme ||
    document.querySelector('[data-dash-theme]')?.getAttribute('data-dash-theme');
  if (attr) return normalizeDashboardTheme(attr);
  if (document.querySelector('.dark')) return 'dark';
  try {
    return normalizeDashboardTheme(
      window.localStorage.getItem('openpages_dashboard_theme_v2')
    );
  } catch {
    return 'light';
  }
}

export function ProUpgradeModal({
  open,
  reason = 'general',
  initialBillingCycle = 'monthly',
  entitlements,
  initialVerifyRef,
  onClose,
  onUpgraded,
}: ProUpgradeModalProps) {
  const [billingCycle, setBillingCycle] = useState<ProBillingCycle>(initialBillingCycle);
  const [currency, setCurrency] = useState<'ETB' | 'USD'>('ETB');
  const [checkout, setCheckout] = useState<ChapaInitResponse | null>(null);
  const [initializing, setInitializing] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [upgradedNow, setUpgradedNow] = useState(false);

  const activeRef = checkout?.merchantReference || initialVerifyRef || null;
  const activePlan = PLAN_PRICING[billingCycle];
  const activePriceDisplay =
    currency === 'USD' ? activePlan.usdDisplay : activePlan.etbDisplay;

  useEffect(() => {
    if (!open) return;
    setBillingCycle(initialBillingCycle);
    if (!initialVerifyRef) {
      setCheckout(null);
      setErrorMsg(null);
      setStatusMsg(null);
    }
  }, [open, initialBillingCycle, initialVerifyRef]);

  const runVerification = useCallback(
    async (refToVerify: string, silentIfPending = false) => {
      if (!refToVerify || verifying) return;
      setVerifying(true);
      if (!silentIfPending) {
        setErrorMsg(null);
        setStatusMsg('Checking payment status with Chapa...');
      }
      try {
        const res = await verifyChapaProPayment(refToVerify);
        if (res.verified && res.entitlements) {
          setUpgradedNow(true);
          setStatusMsg(res.message || 'OpenPages Pro is now active on your account.');
          setErrorMsg(null);
          onUpgraded(res.entitlements);
          return;
        }
        if (!silentIfPending) {
          setStatusMsg(null);
          setErrorMsg(
            res.message ||
              'Payment is still pending. Complete checkout on Chapa, then verify again.'
          );
        }
      } catch (err) {
        if (!silentIfPending) {
          setStatusMsg(null);
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'Could not verify payment with Chapa right now.'
          );
        }
      } finally {
        setVerifying(false);
      }
    },
    [onUpgraded, verifying]
  );

  useEffect(() => {
    if (!open || !initialVerifyRef || entitlements.isPro) return;
    void runVerification(initialVerifyRef, false);
  }, [open, initialVerifyRef, entitlements.isPro, runVerification]);

  useEffect(() => {
    if (!open || !activeRef || upgradedNow || entitlements.isPro) return;
    const handleFocus = () => {
      void runVerification(activeRef, true);
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [open, activeRef, upgradedNow, entitlements.isPro, runVerification]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  const handleStartChapaCheckout = async () => {
    setInitializing(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await initializeChapaProCheckout(currency, billingCycle);
      setCheckout(res);
      setStatusMsg('Redirecting you to Chapa checkout...');
      if (typeof window !== 'undefined' && res.checkoutUrl) {
        if (window.self === window.top) {
          window.location.assign(res.checkoutUrl);
        } else {
          const anchor = document.createElement('a');
          anchor.href = res.checkoutUrl;
          anchor.target = '_blank';
          anchor.rel = 'noopener noreferrer';
          anchor.style.display = 'none';
          document.body.appendChild(anchor);
          anchor.click();
          anchor.remove();
        }
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not start Chapa checkout right now.'
      );
    } finally {
      setInitializing(false);
    }
  };

  if (typeof document === 'undefined') return null;

  const activeTheme = detectActiveDashboardTheme();
  const isDark = isDarkDashboardTheme(activeTheme);
  const subtitle = REASON_SUBTITLE[reason] ?? REASON_SUBTITLE.general;
  const isProActive = upgradedNow || entitlements.isPro;
  const { isAtFreeLimit, liftInfo } = useDownloadLimitLift(
    entitlements,
    open && !isProActive
  );

  return createPortal(
    <div data-dash-theme={activeTheme} className={isDark ? 'dark' : ''}>
      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 sm:p-6">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={onClose}
              className="fixed inset-0 bg-[#141414]/55 backdrop-blur-[3px]"
            />

            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="OpenPages Pro Subscription"
              initial={{ opacity: 0, y: 12, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.985 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-full max-w-[440px] max-h-[92vh] overflow-y-auto rounded-2xl bg-[#F5F2EE] dark:bg-[#141312] text-[#141414] dark:text-[#F5F2EE] border border-[#141414]/15 dark:border-white/12 shadow-[0_24px_64px_-16px_rgba(0,0,0,0.34)]"
            >
              <div className="p-6 sm:p-7 space-y-5">
                {/* Header */}
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h2 className="font-display text-[22px] font-black tracking-[-0.03em] leading-[1.15] text-[#141414] dark:text-[#F5F2EE]">
                      {isProActive ? (
                        'OpenPages Pro Active'
                      ) : (
                        <>
                          OpenPages Pro<span className="text-[#00A9B5]">.</span>
                        </>
                      )}
                    </h2>
                    <p className="mt-1.5 text-[13.5px] leading-[1.5] text-[#5C5750] dark:text-[#A19B91]">
                      {isProActive
                        ? 'All Pro features are unlocked across your library.'
                        : subtitle}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close dialog"
                    className="w-8 h-8 rounded-full border border-[#141414]/12 dark:border-white/12 flex items-center justify-center text-[#5E5952] dark:text-[#A49E94] hover:text-[#141414] dark:hover:text-[#F5F2EE] hover:border-[#141414]/35 dark:hover:border-white/30 transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {isProActive ? (
                  <div className="space-y-5 pt-2 border-t border-[#141414]/10 dark:border-white/10">
                    <div className="flex items-center justify-between gap-3 text-[13px]">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#008C96] dark:text-[#29C8D3]">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>
                          {entitlements.billingCycle === 'yearly' ? 'Yearly' : 'Monthly'} Plan
                        </span>
                      </span>
                      {entitlements.proExpiresAt && (
                        <span className="text-[#6A645C] dark:text-[#989288] tabular-nums">
                          Renews{' '}
                          {new Date(entitlements.proExpiresAt).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </span>
                      )}
                    </div>

                    <ul className="space-y-2.5 text-[13.5px] text-[#2A2825] dark:text-[#E5E0D8]">
                      {PRO_INCLUDES.map((item) => (
                        <li key={item} className="flex items-center gap-2.5">
                          <Check className="w-4 h-4 text-[#008C96] dark:text-[#29C8D3] shrink-0" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>

                    <button
                      type="button"
                      onClick={onClose}
                      className="w-full h-11 rounded-xl bg-[#141414] dark:bg-[#F5F2EE] text-[#F5F2EE] dark:text-[#141414] font-semibold text-[14px] hover:bg-[#008C96] dark:hover:bg-[#00A9B5] dark:hover:text-white transition-colors cursor-pointer"
                    >
                      Continue Reading
                    </button>
                  </div>
                ) : (
                  <>
                    {isAtFreeLimit && liftInfo && (
                      <DownloadLimitLiftNotice
                        liftInfo={liftInfo}
                        variant="compact"
                        showEmailHint={true}
                      />
                    )}

                    {/* Plan Selector */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-[12px]">
                        <span className="font-semibold text-[#5E5952] dark:text-[#9CA3AF]">
                          Choose plan
                        </span>

                        <div
                          role="radiogroup"
                          aria-label="Checkout currency"
                          className="inline-flex items-center gap-2 font-semibold tabular-nums"
                        >
                          {(['ETB', 'USD'] as const).map((curr, idx) => (
                            <span key={curr} className="inline-flex items-center gap-2">
                              {idx > 0 && (
                                <span
                                  aria-hidden="true"
                                  className="text-[#141414]/25 dark:text-white/25"
                                >
                                  /
                                </span>
                              )}
                              <button
                                type="button"
                                role="radio"
                                aria-checked={currency === curr}
                                disabled={initializing || Boolean(checkout)}
                                onClick={() => {
                                  setCurrency(curr);
                                  setErrorMsg(null);
                                }}
                                className={`transition-colors cursor-pointer disabled:opacity-60 ${
                                  currency === curr
                                    ? 'text-[#141414] dark:text-[#F5F2EE] underline underline-offset-4 decoration-[#008C96]'
                                    : 'text-[#7A746B] dark:text-[#8E887E] hover:text-[#141414] dark:hover:text-[#F5F2EE]'
                                }`}
                              >
                                {curr}
                              </button>
                            </span>
                          ))}
                        </div>
                      </div>

                      <div
                        role="radiogroup"
                        aria-label="Billing cycle"
                        className="grid grid-cols-2 gap-2.5"
                      >
                        {(['monthly', 'yearly'] as const).map((cycle) => {
                          const selected = billingCycle === cycle;
                          const plan = PLAN_PRICING[cycle];
                          const priceText =
                            currency === 'USD' ? plan.usdDisplay : plan.etbDisplay;

                          return (
                            <button
                              key={cycle}
                              type="button"
                              role="radio"
                              aria-checked={selected}
                              disabled={initializing || Boolean(checkout)}
                              onClick={() => {
                                setBillingCycle(cycle);
                                setErrorMsg(null);
                              }}
                              className={`text-left px-3.5 py-3 rounded-xl border transition-colors cursor-pointer disabled:opacity-60 ${
                                selected
                                  ? 'border-[#141414] dark:border-[#F5F2EE] bg-white/85 dark:bg-white/[0.08]'
                                  : 'border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2]/45 dark:bg-white/[0.02] hover:border-[#141414]/30 dark:hover:border-white/25'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 text-[12.5px] font-semibold">
                                <span className="text-[#141414] dark:text-[#F5F2EE]">
                                  {plan.label}
                                </span>
                                <span
                                  className={
                                    cycle === 'yearly'
                                      ? 'text-[#008C96] dark:text-[#29C8D3]'
                                      : 'text-[#6E685F] dark:text-[#989288] font-normal'
                                  }
                                >
                                  {plan.sublabel}
                                </span>
                              </div>

                              <div className="mt-1.5 flex items-baseline gap-1 tabular-nums">
                                <span className="font-display text-[21px] font-black tracking-[-0.03em] text-[#141414] dark:text-[#F5F2EE]">
                                  {priceText}
                                </span>
                                <span className="text-[12px] text-[#6E685F] dark:text-[#989288]">
                                  {plan.periodSuffix}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Included Features */}
                    <ul className="pt-3 border-t border-[#141414]/10 dark:border-white/10 space-y-2 text-[13px] text-[#3F3B36] dark:text-[#C5BFB5]">
                      {PRO_INCLUDES.map((item) => (
                        <li key={item} className="flex items-center gap-2.5">
                          <Check className="w-3.5 h-3.5 text-[#008C96] dark:text-[#29C8D3] shrink-0" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>

                    {/* Feedback */}
                    {errorMsg && (
                      <div className="rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] dark:bg-[#2B1616] px-3.5 py-2.5 text-[12.5px] text-[#991B1B] dark:text-[#FCA5A5]">
                        {errorMsg}
                      </div>
                    )}
                    {statusMsg && !errorMsg && (
                      <div className="rounded-xl border border-[#008C96]/25 bg-[#00A9B5]/8 px-3.5 py-2.5 text-[12.5px] text-[#007780] dark:text-[#5EEAD4]">
                        {statusMsg}
                      </div>
                    )}

                    {/* Action */}
                    <div className="space-y-2.5">
                      {!checkout ? (
                        <button
                          type="button"
                          disabled={initializing}
                          onClick={() => void handleStartChapaCheckout()}
                          className="w-full h-11.5 px-5 rounded-xl bg-[#141414] dark:bg-[#F5F2EE] text-[#F5F2EE] dark:text-[#141414] hover:bg-[#008C96] dark:hover:bg-[#00A9B5] dark:hover:text-white font-semibold text-[14px] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-65 tabular-nums"
                        >
                          {initializing ? (
                            <SearchingDots
                              label="Connecting to Chapa"
                              size="md"
                              dotClassName="bg-current"
                            />
                          ) : (
                            <>
                              <span>Continue with Chapa · {activePriceDisplay}</span>
                              <ArrowUpRight className="w-4 h-4" />
                            </>
                          )}
                        </button>
                      ) : (
                        <div className="space-y-2">
                          <a
                            href={checkout.checkoutUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full h-11 px-5 rounded-xl bg-[#008C96] hover:bg-[#00767F] text-white font-semibold text-[14px] inline-flex items-center justify-center gap-2 transition-colors"
                          >
                            <span>Open Chapa Checkout</span>
                            <ArrowUpRight className="w-4 h-4" />
                          </a>

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={verifying}
                              onClick={() => void runVerification(checkout.merchantReference, false)}
                              className="h-9.5 px-3 rounded-xl bg-[#141414] dark:bg-[#F5F2EE] text-[#F5F2EE] dark:text-[#141414] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-60"
                            >
                              {verifying ? (
                                <SearchingDots
                                  label="Verifying"
                                  size="sm"
                                  dotClassName="bg-current"
                                />
                              ) : (
                                <>
                                  <RefreshCw className="w-3.5 h-3.5" />
                                  <span>Verify Payment</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              disabled={initializing || verifying}
                              onClick={() => {
                                setCheckout(null);
                                setErrorMsg(null);
                                setStatusMsg(null);
                              }}
                              className="h-9.5 px-3 rounded-xl border border-[#141414]/15 dark:border-white/15 text-[12.5px] font-semibold text-[#5E5952] dark:text-[#A49E94] hover:text-[#141414] dark:hover:text-[#F5F2EE] transition-colors cursor-pointer"
                            >
                              Change Plan
                            </button>
                          </div>

                          <p className="text-[11px] font-mono text-[#7A746B] dark:text-[#928C82] text-center tabular-nums">
                            Ref {checkout.merchantReference}
                          </p>
                        </div>
                      )}

                      {initialVerifyRef && !checkout && (
                        <button
                          type="button"
                          disabled={verifying}
                          onClick={() => void runVerification(initialVerifyRef, false)}
                          className="w-full h-9.5 px-4 rounded-xl border border-[#141414]/15 dark:border-white/15 text-[12.5px] font-semibold text-[#141414] dark:text-[#F5F2EE] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          {verifying ? (
                            <SearchingDots
                              label="Verifying"
                              size="sm"
                              dotClassName="bg-current"
                            />
                          ) : (
                            <>
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>Verify Reference {initialVerifyRef}</span>
                            </>
                          )}
                        </button>
                      )}

                      <p className="text-center text-[11.5px] text-[#7A746B] dark:text-[#8E887E]">
                        Secured by Chapa · Instant activation
                      </p>
                    </div>
                  </>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>,
    document.body
  );
}
