import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Download,
  Globe,
  Headphones,
  Loader2,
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
    durationLabel: '30 Days',
    etb: 130,
    usd: 1,
    etbDisplay: '130 ETB',
    usdDisplay: '$1',
    regularEtbDisplay: null as string | null,
    regularUsdDisplay: null as string | null,
    periodSuffix: '/ month',
  },
  yearly: {
    label: 'Yearly · Save 20%',
    durationLabel: '365 Days',
    etb: 1248,
    usd: 9.6,
    etbDisplay: '1,248 ETB',
    usdDisplay: '$9.60',
    regularEtbDisplay: '1,560 ETB',
    regularUsdDisplay: '$12',
    periodSuffix: '/ year',
  },
} as const;

const REASON_COPY: Record<
  ProUpgradeReason,
  { eyebrow: string; title: string; subtitle: string }
> = {
  audiobook: {
    eyebrow: 'OpenPages Pro',
    title: 'Listen to Real Audiobooks',
    subtitle:
      'Stream full LibriVox and Internet Archive audiobook recordings directly inside your library.',
  },
  languages: {
    eyebrow: 'OpenPages Pro',
    title: 'Translate Books into Any Language',
    subtitle:
      'Translate book overviews, excerpts, and reader pages into Spanish, French, Amharic, Arabic, German, Japanese, and more.',
  },
  downloads: {
    eyebrow: 'OpenPages Pro',
    title: 'Weekly Download Limit Reached',
    subtitle:
      'The Free Plan includes 4 book downloads per week. Upgrade to OpenPages Pro for unlimited EPUB downloads.',
  },
  general: {
    eyebrow: 'OpenPages Pro',
    title: 'Upgrade to OpenPages Pro',
    subtitle:
      'Full access to real audiobooks, unlimited offline EPUB downloads, and instant book translation.',
  },
};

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
  const regularPriceDisplay =
    currency === 'USD' ? activePlan.regularUsdDisplay : activePlan.regularEtbDisplay;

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
              className="fixed inset-0 bg-[#141414]/60 backdrop-blur-[2px]"
            />

            {/* Editorial Sheet Dialog */}
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="OpenPages Pro Subscription"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-full max-w-[520px] max-h-[92vh] overflow-y-auto rounded-xl bg-[#F5F2EE] dark:bg-[#141312] text-[#141414] dark:text-[#F5F2EE] border border-[#141414]/15 dark:border-white/12 shadow-[0_24px_70px_rgba(0,0,0,0.28)]"
            >
              <div className="p-6 sm:p-7 space-y-5">
                {/* Header */}
                <div className="flex items-start justify-between gap-4 pb-5 border-b border-[#141414]/12 dark:border-white/10">
                  <div>
                    <p className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-[#008C96] dark:text-[#29C8D3]">
                      {copy.eyebrow}
                    </p>
                    <h2 className="mt-1 font-display text-[24px] sm:text-[26px] font-black tracking-[-0.03em] leading-[1.12] text-[#141414] dark:text-[#F5F2EE] text-balance">
                      {isProActive ? 'OpenPages Pro Active' : copy.title}
                    </h2>
                    <p className="mt-1.5 text-[13.5px] leading-[1.55] text-[#5C5750] dark:text-[#9E978D]">
                      {isProActive
                        ? 'Your OpenPages Pro subscription is active across your library.'
                        : copy.subtitle}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close dialog"
                    className="w-8 h-8 rounded-lg border border-[#141414]/15 dark:border-white/12 bg-[#ECE7E2]/70 dark:bg-[#1D1B19] flex items-center justify-center text-[#5E5952] dark:text-[#A49E94] hover:text-[#141414] dark:hover:text-[#F5F2EE] transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {isProActive ? (
                  <div className="space-y-5">
                    <div className="rounded-lg p-5 bg-[#ECE7E2]/80 dark:bg-[#1B1A18] border border-[#141414]/12 dark:border-white/10 space-y-3">
                      <div className="flex items-center gap-2 text-[#008C96] dark:text-[#29C8D3] font-display font-bold text-[15px]">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>
                          Included in your{' '}
                          {entitlements.billingCycle === 'yearly' ? 'Yearly ' : ''}
                          plan
                        </span>
                      </div>
                      <ul className="space-y-2 text-[13.5px] text-[#2D2A26] dark:text-[#E2DDD5]">
                        <li className="flex items-center gap-2.5">
                          <Check className="w-4 h-4 text-[#008C96] dark:text-[#29C8D3] shrink-0" />
                          <span>Audiobook streaming from Archive.org &amp; LibriVox</span>
                        </li>
                        <li className="flex items-center gap-2.5">
                          <Check className="w-4 h-4 text-[#008C96] dark:text-[#29C8D3] shrink-0" />
                          <span>Unlimited offline EPUB downloads</span>
                        </li>
                        <li className="flex items-center gap-2.5">
                          <Check className="w-4 h-4 text-[#008C96] dark:text-[#29C8D3] shrink-0" />
                          <span>Books in 11+ different languages</span>
                        </li>
                      </ul>
                      {entitlements.proExpiresAt && (
                        <p className="pt-2.5 border-t border-[#141414]/10 dark:border-white/10 text-[12px] text-[#6A645C] dark:text-[#989288] tabular-nums">
                          Active until{' '}
                          {new Date(entitlements.proExpiresAt).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={onClose}
                      className="w-full h-11 rounded-lg bg-[#141414] dark:bg-[#F5F2EE] text-[#F5F2EE] dark:text-[#141414] font-semibold text-[14px] hover:bg-[#008C96] dark:hover:bg-[#00A9B5] dark:hover:text-white transition-colors cursor-pointer"
                    >
                      Continue Reading
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Core Pro Features */}
                    <ul className="space-y-2.5 text-[13.5px]">
                      <li className="flex items-start gap-3">
                        <Headphones className="w-4 h-4 text-[#008C96] dark:text-[#29C8D3] shrink-0 mt-0.5" />
                        <div>
                          <strong className="font-semibold text-[#141414] dark:text-[#F5F2EE]">
                            Audiobook
                          </strong>
                          <span className="text-[#5E5952] dark:text-[#989288]">
                            {' '}
                            — Listen to full LibriVox &amp; Internet Archive recordings
                          </span>
                        </div>
                      </li>
                      <li className="flex items-start gap-3">
                        <Download className="w-4 h-4 text-[#008C96] dark:text-[#29C8D3] shrink-0 mt-0.5" />
                        <div>
                          <strong className="font-semibold text-[#141414] dark:text-[#F5F2EE]">
                            Unlimited Download
                          </strong>
                          <span className="text-[#5E5952] dark:text-[#989288]">
                            {' '}
                            — Save offline EPUB editions with no weekly cap
                          </span>
                        </div>
                      </li>
                      <li className="flex items-start gap-3">
                        <Globe className="w-4 h-4 text-[#008C96] dark:text-[#29C8D3] shrink-0 mt-0.5" />
                        <div>
                          <strong className="font-semibold text-[#141414] dark:text-[#F5F2EE]">
                            Books in different languages
                          </strong>
                          <span className="text-[#5E5952] dark:text-[#989288]">
                            {' '}
                            — Spanish, French, Amharic, Arabic, German, Japanese &amp; more
                          </span>
                        </div>
                      </li>
                    </ul>

                    {/* Billing Cycle Selector: Monthly vs Yearly (Save 20%) */}
                    <div
                      role="radiogroup"
                      aria-label="Billing cycle"
                      className="grid grid-cols-2 gap-2.5"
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
                            className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer disabled:opacity-60 ${
                              selected
                                ? 'bg-[#141414] text-[#F5F2EE] border-[#141414] dark:bg-[#F5F2EE] dark:text-[#141414] dark:border-[#F5F2EE]'
                                : 'bg-[#ECE7E2]/70 text-[#141414] border-[#141414]/15 hover:border-[#141414]/40 dark:bg-[#1B1A18] dark:text-[#F5F2EE] dark:border-white/12 dark:hover:border-white/30'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`text-[11px] font-semibold uppercase tracking-[0.09em] ${
                                  cycle === 'yearly'
                                    ? selected
                                      ? 'text-[#29C8D3] dark:text-[#007D87]'
                                      : 'text-[#008C96] dark:text-[#29C8D3]'
                                    : selected
                                    ? 'text-[#CFC8BF] dark:text-[#5A5651]'
                                    : 'text-[#6A645C] dark:text-[#989288]'
                                }`}
                              >
                                {plan.label}
                              </span>
                            </div>
                            <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
                              <span className="font-display text-[19px] font-black tracking-[-0.02em]">
                                {priceText}
                              </span>
                              {regularText && (
                                <span
                                  className={`text-[12px] line-through ${
                                    selected
                                      ? 'text-[#8F8980] dark:text-[#78726A]'
                                      : 'text-[#8B857D]'
                                  }`}
                                >
                                  {regularText}
                                </span>
                              )}
                            </div>
                            <div
                              className={`mt-0.5 text-[11.5px] tabular-nums ${
                                selected
                                  ? 'text-[#B5AEA4] dark:text-[#5C5750]'
                                  : 'text-[#6A645C] dark:text-[#989288]'
                              }`}
                            >
                              {cycle === 'yearly' ? '$0.80/mo · 365 days' : 'Billed monthly · 30 days'}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Selected Summary + Currency Switcher */}
                    <div className="rounded-lg bg-[#ECE7E2] dark:bg-[#1B1A18] border border-[#141414]/10 dark:border-white/8 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <p className="text-[11.5px] font-medium text-[#6A645C] dark:text-[#989288]">
                          {billingCycle === 'yearly'
                            ? 'Yearly Plan · 365 Days · 20% Off'
                            : 'Monthly Plan · 30 Days'}
                        </p>
                        <div className="mt-0.5 flex items-baseline gap-2 tabular-nums">
                          {regularPriceDisplay && (
                            <span className="text-[14px] font-medium text-[#8B857D] line-through">
                              {regularPriceDisplay}
                            </span>
                          )}
                          <span className="font-display text-[28px] font-black tracking-[-0.03em] text-[#141414] dark:text-[#F5F2EE] leading-none">
                            {activePriceDisplay}
                          </span>
                          <span className="text-[12.5px] font-medium text-[#6A645C] dark:text-[#989288]">
                            {activePlan.periodSuffix}
                          </span>
                        </div>
                      </div>

                      <div
                        role="radiogroup"
                        aria-label="Checkout currency"
                        className="inline-flex items-center p-1 rounded-md bg-[#E1DBD3] dark:bg-[#121110] self-start sm:self-auto shrink-0"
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
                            className={`px-3 py-1 rounded text-[12px] font-bold tabular-nums transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                              currency === curr
                                ? 'bg-[#141414] text-[#F5F2EE] dark:bg-[#F5F2EE] dark:text-[#141414]'
                                : 'text-[#5C5750] dark:text-[#989288] hover:text-[#141414] dark:hover:text-[#F5F2EE]'
                            }`}
                          >
                            {curr === 'ETB'
                              ? `ETB · ${activePlan.etb.toLocaleString()}`
                              : `USD · ${activePlan.usdDisplay}`}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Status / Error feedback */}
                    {errorMsg && (
                      <div className="rounded-lg border border-[#DC2626]/30 bg-[#FEF2F2] dark:bg-[#2B1616] px-3.5 py-2.5 text-[13px] text-[#991B1B] dark:text-[#FCA5A5]">
                        {errorMsg}
                      </div>
                    )}
                    {statusMsg && !errorMsg && (
                      <div className="rounded-lg border border-[#008C96]/30 bg-[#00A9B5]/8 px-3.5 py-2.5 text-[13px] text-[#007780] dark:text-[#5EEAD4]">
                        {statusMsg}
                      </div>
                    )}

                    {/* Chapa Checkout Actions */}
                    <div className="space-y-2.5 pt-1">
                      {!checkout ? (
                        <button
                          type="button"
                          disabled={initializing}
                          onClick={() => void handleStartChapaCheckout()}
                          className="w-full h-11 px-5 rounded-lg bg-[#141414] dark:bg-[#F5F2EE] text-[#F5F2EE] dark:text-[#141414] hover:bg-[#008C96] dark:hover:bg-[#00A9B5] dark:hover:text-white font-semibold text-[14px] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                        >
                          {initializing ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>Redirecting to Chapa...</span>
                            </>
                          ) : (
                            <>
                              <span>Continue with Chapa ({activePriceDisplay})</span>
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
                            className="w-full h-11 px-5 rounded-lg bg-[#008C96] hover:bg-[#00767F] text-white font-semibold text-[14px] inline-flex items-center justify-center gap-2 transition-colors"
                          >
                            <span>Open Chapa Checkout</span>
                            <ArrowUpRight className="w-4 h-4" />
                          </a>

                          <div className="flex flex-col sm:flex-row gap-2">
                            <button
                              type="button"
                              disabled={verifying}
                              onClick={() => void runVerification(checkout.merchantReference, false)}
                              className="flex-1 h-10 px-4 rounded-lg bg-[#141414] dark:bg-[#F5F2EE] text-[#F5F2EE] dark:text-[#141414] text-[13px] font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-60"
                            >
                              {verifying ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  <span>Verifying...</span>
                                </>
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
                              className="h-10 px-4 rounded-lg border border-[#141414]/15 dark:border-white/15 text-[13px] font-semibold text-[#5E5952] dark:text-[#A49E94] hover:text-[#141414] dark:hover:text-[#F5F2EE] transition-colors cursor-pointer"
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
                          className="w-full h-10 px-4 rounded-lg border border-[#141414]/18 dark:border-white/18 text-[13px] font-semibold text-[#141414] dark:text-[#F5F2EE] inline-flex items-center justify-center gap-2 cursor-pointer"
                        >
                          {verifying ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5" />
                          )}
                          <span>Verify Reference {initialVerifyRef}</span>
                        </button>
                      )}

                      <p className="text-[11.5px] text-[#7A746B] dark:text-[#8E887E] text-center pt-1">
                        Securely processed through Chapa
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
