import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Globe,
  Headphones,
  RefreshCw,
  ShieldCheck,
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
    cadence: 'Billed monthly · 30 days',
    etb: 130,
    usd: 1,
    etbDisplay: '130 ETB',
    usdDisplay: '$1',
    regularEtbDisplay: null as string | null,
    regularUsdDisplay: null as string | null,
    periodSuffix: '/mo',
    savingsLabel: null as string | null,
  },
  yearly: {
    label: 'Yearly',
    cadence: '$0.80/mo · 365 days',
    etb: 1248,
    usd: 9.6,
    etbDisplay: '1,248 ETB',
    usdDisplay: '$9.60',
    regularEtbDisplay: '1,560 ETB',
    regularUsdDisplay: '$12',
    periodSuffix: '/yr',
    savingsLabel: 'Save 20%',
  },
} as const;

const REASON_COPY: Record<
  ProUpgradeReason,
  { eyebrow: string; title: string; subtitle: string }
> = {
  audiobook: {
    eyebrow: 'OpenPages Pro',
    title: 'Listen to Full Audiobooks',
    subtitle:
      'Stream complete LibriVox and Internet Archive audiobook recordings right inside your library.',
  },
  languages: {
    eyebrow: 'OpenPages Pro',
    title: 'Read Books in Any Language',
    subtitle:
      'Translate book overviews, excerpts, and reader pages into Spanish, French, Amharic, Arabic, German, Japanese, and more.',
  },
  downloads: {
    eyebrow: 'OpenPages Pro',
    title: 'Unlock Unlimited Downloads',
    subtitle:
      'You have reached the 4 weekly downloads on the Free plan. Upgrade for unlimited offline EPUB downloads.',
  },
  general: {
    eyebrow: 'OpenPages Pro',
    title: 'Read, Listen, and Translate Without Limits',
    subtitle:
      'Unlock full audiobooks, unlimited offline EPUB downloads, and instant multi-language reading.',
  },
};

const PRO_BENEFITS = [
  {
    icon: Headphones,
    title: 'Full Audiobooks',
    detail: 'Stream LibriVox & Internet Archive recordings anywhere',
  },
  {
    icon: Download,
    title: 'Unlimited EPUB Downloads',
    detail: 'Save offline editions to your library with no weekly cap',
  },
  {
    icon: Globe,
    title: '11+ Reading Languages',
    detail: 'Translate overviews, excerpts, and full reader pages',
  },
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

  // Sync preferred billing cycle when modal opens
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
              'Payment has not completed yet. Complete checkout on Chapa, then verify again.'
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

  // Auto-verify if redirected back from Chapa with ?chapa_ref=...
  useEffect(() => {
    if (!open || !initialVerifyRef || entitlements.isPro) return;
    void runVerification(initialVerifyRef, false);
  }, [open, initialVerifyRef, entitlements.isPro, runVerification]);

  // Auto-verify silently when returning from Chapa checkout tab
  useEffect(() => {
    if (!open || !activeRef || upgradedNow || entitlements.isPro) return;
    const handleFocus = () => {
      void runVerification(activeRef, true);
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [open, activeRef, upgradedNow, entitlements.isPro, runVerification]);

  // Escape key & scroll lock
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
  const copy = REASON_COPY[reason] ?? REASON_COPY.general;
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
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={onClose}
              className="fixed inset-0 bg-[#141414]/60 backdrop-blur-[3px]"
            />

            {/* Editorial Sheet Dialog */}
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="OpenPages Pro Subscription"
              initial={{ opacity: 0, y: 14, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.985 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-full max-w-[540px] max-h-[92vh] overflow-y-auto rounded-2xl bg-[#F5F2EE] dark:bg-[#141312] text-[#141414] dark:text-[#F5F2EE] border border-[#141414]/15 dark:border-white/12 shadow-[0_28px_80px_-18px_rgba(0,0,0,0.34)]"
            >
              <div className="p-6 sm:p-8 space-y-6">
                {/* Header */}
                <div className="flex items-start justify-between gap-4 pb-5 border-b border-[#141414]/10 dark:border-white/10">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#008C96] dark:text-[#29C8D3]">
                      {copy.eyebrow}
                    </p>
                    <h2 className="mt-1.5 font-display text-[23px] sm:text-[26px] font-black tracking-[-0.03em] leading-[1.12] text-[#141414] dark:text-[#F5F2EE] text-balance">
                      {isProActive ? 'OpenPages Pro Active' : copy.title}
                    </h2>
                    <p className="mt-2 text-[13.5px] leading-[1.55] text-[#5C5750] dark:text-[#A19B91]">
                      {isProActive
                        ? 'Your OpenPages Pro membership is active across your entire library.'
                        : copy.subtitle}
                    </p>
                    {!isProActive && (reason === 'downloads' || isAtFreeLimit) && isAtFreeLimit && liftInfo && (
                      <p className="mt-2.5 inline-flex flex-wrap items-center gap-1.5 text-[12.5px] font-medium text-[#92400E] dark:text-[#FCD34D] tabular-nums">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {liftInfo.isLifted ? (
                            liftInfo.summaryText
                          ) : (
                            <>
                              Your limit will be lifted off at{' '}
                              <strong className="font-semibold text-[#141414] dark:text-[#F5F2EE]">
                                {liftInfo.dateTimeLabel}
                              </strong>{' '}
                              ({liftInfo.countdownLabel}).
                            </>
                          )}
                        </span>
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close dialog"
                    className="w-9 h-9 rounded-full border border-[#141414]/14 dark:border-white/12 bg-[#ECE7E2]/70 dark:bg-[#1D1B19] flex items-center justify-center text-[#5E5952] dark:text-[#A49E94] hover:text-[#141414] dark:hover:text-[#F5F2EE] hover:border-[#141414]/35 dark:hover:border-white/30 transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {isProActive ? (
                  <div className="space-y-6">
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-[#008C96] dark:text-[#29C8D3] font-display font-bold text-[15px]">
                          <CheckCircle2 className="w-4.5 h-4.5 shrink-0" />
                          <span>
                            {entitlements.billingCycle === 'yearly' ? 'Yearly' : 'Monthly'} Pro
                            Membership
                          </span>
                        </div>
                        {entitlements.proExpiresAt && (
                          <span className="text-[12px] font-medium text-[#6A645C] dark:text-[#989288] tabular-nums">
                            Valid until{' '}
                            {new Date(entitlements.proExpiresAt).toLocaleDateString(undefined, {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}
                          </span>
                        )}
                      </div>

                      <div className="divide-y divide-[#141414]/8 dark:divide-white/8 border-y border-[#141414]/10 dark:border-white/10">
                        {PRO_BENEFITS.map((benefit) => {
                          const Icon = benefit.icon;
                          return (
                            <div key={benefit.title} className="py-3 flex items-center gap-3">
                              <span className="w-8 h-8 rounded-lg bg-[#00A9B5]/12 text-[#008C96] dark:text-[#29C8D3] inline-flex items-center justify-center shrink-0">
                                <Icon className="w-4 h-4" />
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-[13.5px] font-semibold text-[#141414] dark:text-[#F5F2EE]">
                                  {benefit.title}
                                </p>
                                <p className="text-[12.5px] text-[#5E5952] dark:text-[#989288]">
                                  {benefit.detail}
                                </p>
                              </div>
                              <Check className="w-4 h-4 text-[#008C96] dark:text-[#29C8D3] shrink-0" />
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={onClose}
                      className="w-full h-11.5 rounded-xl bg-[#141414] dark:bg-[#F5F2EE] text-[#F5F2EE] dark:text-[#141414] font-semibold text-[14px] hover:bg-[#008C96] dark:hover:bg-[#00A9B5] dark:hover:text-white transition-colors cursor-pointer"
                    >
                      Continue Reading
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Plan Header Row + Compact Currency Toggle */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#5E5952] dark:text-[#A19B91]">
                          Select Billing Cycle
                        </span>

                        <div
                          role="radiogroup"
                          aria-label="Checkout currency"
                          className="inline-flex items-center p-0.5 rounded-lg bg-[#E5DFD7] dark:bg-[#1E1C1A] border border-[#141414]/10 dark:border-white/10 shrink-0"
                        >
                          {(['ETB', 'USD'] as const).map((curr) => (
                            <button
                              key={curr}
                              type="button"
                              role="radio"
                              aria-checked={currency === curr}
                              disabled={initializing || Boolean(checkout)}
                              onClick={() => {
                                setCurrency(curr);
                                setErrorMsg(null);
                              }}
                              className={`px-3 py-1 rounded-md text-[11.5px] font-bold tabular-nums transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                                currency === curr
                                  ? 'bg-[#141414] text-[#F5F2EE] dark:bg-[#F5F2EE] dark:text-[#141414] shadow-xs'
                                  : 'text-[#5C5750] dark:text-[#989288] hover:text-[#141414] dark:hover:text-[#F5F2EE]'
                              }`}
                            >
                              {curr}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Monthly vs Yearly Plan Cards */}
                      <div
                        role="radiogroup"
                        aria-label="Billing cycle"
                        className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                      >
                        {(['monthly', 'yearly'] as const).map((cycle) => {
                          const selected = billingCycle === cycle;
                          const plan = PLAN_PRICING[cycle];
                          const priceText = currency === 'USD' ? plan.usdDisplay : plan.etbDisplay;
                          const regularText =
                            currency === 'USD' ? plan.regularUsdDisplay : plan.regularEtbDisplay;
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
                              className={`relative text-left p-4 rounded-xl border transition-all cursor-pointer disabled:opacity-60 ${
                                selected
                                  ? 'bg-[#141414] text-[#F5F2EE] border-[#141414] dark:bg-[#F5F2EE] dark:text-[#141414] dark:border-[#F5F2EE] shadow-[0_12px_28px_-14px_rgba(0,0,0,0.45)]'
                                  : 'bg-[#ECE7E2]/65 text-[#141414] border-[#141414]/12 hover:border-[#141414]/38 dark:bg-[#1B1A18] dark:text-[#F5F2EE] dark:border-white/10 dark:hover:border-white/28'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`text-[12px] font-bold tracking-[0.02em] ${
                                    selected
                                      ? 'text-[#F5F2EE] dark:text-[#141414]'
                                      : 'text-[#141414] dark:text-[#F5F2EE]'
                                  }`}
                                >
                                  {plan.label}
                                  {plan.savingsLabel && (
                                    <span
                                      className={`ml-1.5 font-semibold ${
                                        selected
                                          ? 'text-[#29C8D3] dark:text-[#007D87]'
                                          : 'text-[#008C96] dark:text-[#29C8D3]'
                                      }`}
                                    >
                                      · {plan.savingsLabel}
                                    </span>
                                  )}
                                </span>

                                <span
                                  aria-hidden="true"
                                  className={`w-4.5 h-4.5 rounded-full border inline-flex items-center justify-center shrink-0 transition-colors ${
                                    selected
                                      ? 'bg-[#00A9B5] border-[#00A9B5] text-white'
                                      : 'border-[#141414]/25 dark:border-white/25'
                                  }`}
                                >
                                  {selected && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                                </span>
                              </div>

                              <div className="mt-2.5 flex items-baseline gap-1.5 tabular-nums">
                                <span className="font-display text-[25px] font-black tracking-[-0.03em] leading-none">
                                  {priceText}
                                </span>
                                <span
                                  className={`text-[12px] font-medium ${
                                    selected
                                      ? 'text-[#CFC8BF] dark:text-[#5A5651]'
                                      : 'text-[#6A645C] dark:text-[#989288]'
                                  }`}
                                >
                                  {plan.periodSuffix}
                                </span>
                                {regularText && (
                                  <span
                                    className={`ml-1 text-[12px] line-through ${
                                      selected
                                        ? 'text-[#9A938A] dark:text-[#78726A]'
                                        : 'text-[#8B857D]'
                                    }`}
                                  >
                                    {regularText}
                                  </span>
                                )}
                              </div>

                              <p
                                className={`mt-1.5 text-[11.5px] tabular-nums ${
                                  selected
                                    ? 'text-[#B5AEA4] dark:text-[#5C5750]'
                                    : 'text-[#6A645C] dark:text-[#989288]'
                                }`}
                              >
                                {plan.cadence}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Pro Features List */}
                    <div className="pt-4 border-t border-[#141414]/10 dark:border-white/10 space-y-3">
                      {PRO_BENEFITS.map((benefit) => {
                        const Icon = benefit.icon;
                        return (
                          <div key={benefit.title} className="flex items-start gap-3">
                            <span className="w-8 h-8 rounded-lg bg-[#00A9B5]/12 text-[#008C96] dark:text-[#29C8D3] inline-flex items-center justify-center shrink-0 mt-0.5">
                              <Icon className="w-4 h-4" />
                            </span>
                            <div className="min-w-0">
                              <p className="text-[13.5px] font-semibold text-[#141414] dark:text-[#F5F2EE] leading-snug">
                                {benefit.title}
                              </p>
                              <p className="text-[12.5px] text-[#5E5952] dark:text-[#989288] leading-snug mt-0.5">
                                {benefit.detail}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Status / Error feedback */}
                    {errorMsg && (
                      <div className="rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] dark:bg-[#2B1616] px-4 py-3 text-[13px] text-[#991B1B] dark:text-[#FCA5A5]">
                        {errorMsg}
                      </div>
                    )}
                    {statusMsg && !errorMsg && (
                      <div className="rounded-xl border border-[#008C96]/30 bg-[#00A9B5]/8 px-4 py-3 text-[13px] text-[#007780] dark:text-[#5EEAD4]">
                        {statusMsg}
                      </div>
                    )}

                    {/* Chapa Checkout Actions */}
                    <div className="space-y-3 pt-1">
                      {!checkout ? (
                        <button
                          type="button"
                          disabled={initializing}
                          onClick={() => void handleStartChapaCheckout()}
                          className="w-full h-12 px-5 rounded-xl bg-[#141414] dark:bg-[#F5F2EE] text-[#F5F2EE] dark:text-[#141414] hover:bg-[#008C96] dark:hover:bg-[#00A9B5] dark:hover:text-white font-semibold text-[14.5px] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-65 shadow-[0_10px_24px_-12px_rgba(0,0,0,0.35)]"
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
                        <div className="space-y-2.5">
                          <a
                            href={checkout.checkoutUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full h-12 px-5 rounded-xl bg-[#008C96] hover:bg-[#00767F] text-white font-semibold text-[14.5px] inline-flex items-center justify-center gap-2 transition-colors"
                          >
                            <span>Open Chapa Checkout</span>
                            <ArrowUpRight className="w-4 h-4" />
                          </a>

                          <div className="flex flex-col sm:flex-row gap-2">
                            <button
                              type="button"
                              disabled={verifying}
                              onClick={() => void runVerification(checkout.merchantReference, false)}
                              className="flex-1 h-10 px-4 rounded-xl bg-[#141414] dark:bg-[#F5F2EE] text-[#F5F2EE] dark:text-[#141414] text-[13px] font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-60"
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
                              className="h-10 px-4 rounded-xl border border-[#141414]/15 dark:border-white/15 text-[13px] font-semibold text-[#5E5952] dark:text-[#A49E94] hover:text-[#141414] dark:hover:text-[#F5F2EE] transition-colors cursor-pointer"
                            >
                              Change Plan
                            </button>
                          </div>

                          <p className="text-[11.5px] font-mono text-[#7A746B] dark:text-[#928C82] text-center tabular-nums">
                            Ref {checkout.merchantReference}
                          </p>
                        </div>
                      )}

                      {initialVerifyRef && !checkout && (
                        <button
                          type="button"
                          disabled={verifying}
                          onClick={() => void runVerification(initialVerifyRef, false)}
                          className="w-full h-10 px-4 rounded-xl border border-[#141414]/18 dark:border-white/18 text-[13px] font-semibold text-[#141414] dark:text-[#F5F2EE] inline-flex items-center justify-center gap-2 cursor-pointer"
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

                      <div className="flex items-center justify-center gap-1.5 text-[11.5px] text-[#7A746B] dark:text-[#8E887E] pt-0.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-[#008C96] dark:text-[#29C8D3]" />
                        <span>Secure checkout via Chapa · Instant activation</span>
                      </div>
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
