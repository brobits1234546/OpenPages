import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  Globe,
  Headphones,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  initializeChapaProCheckout,
  verifyChapaProPayment,
  type ChapaInitResponse,
  type UserEntitlements,
} from '../services/userApi';

export type ProUpgradeReason = 'audiobook' | 'languages' | 'downloads' | 'general';

interface ProUpgradeModalProps {
  open: boolean;
  reason?: ProUpgradeReason;
  entitlements: UserEntitlements;
  initialVerifyRef?: string | null;
  onClose: () => void;
  onUpgraded: (entitlements: UserEntitlements) => void;
}

const REASON_COPY: Record<
  ProUpgradeReason,
  { eyebrow: string; title: string; subtitle: string }
> = {
  audiobook: {
    eyebrow: 'OpenPages Pro · Audiobooks',
    title: 'Unlock Real Audiobooks',
    subtitle:
      'Stream real LibriVox and Internet Archive audiobooks directly inside your OpenPages library with OpenPages Pro.',
  },
  languages: {
    eyebrow: 'OpenPages Pro · Global Editions',
    title: 'Read Books in Different Languages',
    subtitle:
      'Browse and search books across Spanish, French, German, Amharic, Arabic, Japanese, Portuguese, and more.',
  },
  downloads: {
    eyebrow: 'OpenPages Pro · Unlimited Offline Library',
    title: 'Weekly Free Download Limit Reached',
    subtitle:
      'The Free Plan includes 4 book downloads per week. Upgrade to OpenPages Pro for unlimited EPUB downloads anytime.',
  },
  general: {
    eyebrow: 'OpenPages Pro · Chapa Checkout',
    title: 'Upgrade to OpenPages Pro',
    subtitle:
      'Unlock real audiobooks, unlimited offline EPUB downloads, multi-language discovery, and your Pro gradient profile.',
  },
};

function detectDarkMode(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(document.querySelector('.dark'));
}

export function ProUpgradeModal({
  open,
  reason = 'general',
  entitlements,
  initialVerifyRef,
  onClose,
  onUpgraded,
}: ProUpgradeModalProps) {
  const [currency, setCurrency] = useState<'ETB' | 'USD'>('ETB');
  const [checkout, setCheckout] = useState<ChapaInitResponse | null>(null);
  const [initializing, setInitializing] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [upgradedNow, setUpgradedNow] = useState(false);

  const activeRef = checkout?.merchantReference || initialVerifyRef || null;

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
              'Payment has not completed yet. Finish checkout on Chapa, then click Verify Payment.'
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

  // Auto-verify silently when the user returns to this tab after finishing Chapa checkout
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
      const res = await initializeChapaProCheckout(currency);
      setCheckout(res);
      setStatusMsg(
        'Checkout link ready. Complete payment on Chapa, then return here to activate OpenPages Pro.'
      );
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

  const isDark = detectDarkMode();
  const copy = REASON_COPY[reason] ?? REASON_COPY.general;
  const isProActive = upgradedNow || entitlements.isPro;

  return createPortal(
    <div className={isDark ? 'dark' : ''}>
      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 sm:p-6">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={onClose}
              className="fixed inset-0 bg-[#0D0C0B]/65 backdrop-blur-[3px]"
            />

            {/* Dialog Card */}
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="OpenPages Pro Subscription"
              initial={{ opacity: 0, y: 18, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-full max-w-[540px] max-h-[92vh] overflow-y-auto rounded-2xl bg-[#FAF8F5] dark:bg-[#121110] text-[#141414] dark:text-[#F5F3EE] border border-[#D8D1C7] dark:border-[#2B2723] shadow-[0_28px_90px_rgba(0,0,0,0.34)]"
            >
              {/* Signature OpenPages Pro Editorial Gradient Top Rule */}
              <div
                aria-hidden="true"
                className="h-[3.5px] w-full bg-gradient-to-r from-[#00A9B5] via-[#38BDF8] to-[#F59E0B]"
              />

              <div className="p-6 sm:p-7 space-y-6">
                {/* Header */}
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-[11.5px] font-bold uppercase tracking-[0.12em] bg-gradient-to-r from-[#008C96] via-[#0284C7] to-[#D97706] dark:from-[#29C8D3] dark:via-[#38BDF8] dark:to-[#FBBF24] bg-clip-text text-transparent">
                      <Sparkles className="w-3.5 h-3.5 text-[#00A9B5] shrink-0" />
                      <span>{copy.eyebrow}</span>
                    </div>
                    <h2 className="mt-1.5 font-display text-[24px] sm:text-[27px] font-black tracking-[-0.03em] leading-[1.12] text-[#141414] dark:text-[#F5F3EE]">
                      {isProActive ? 'OpenPages Pro Active' : copy.title}
                    </h2>
                    <p className="mt-1.5 text-[13.5px] leading-[1.55] text-[#5C5750] dark:text-[#9E978D]">
                      {isProActive
                        ? 'Your account now has full OpenPages Pro access, including your gradient profile identity.'
                        : copy.subtitle}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close upgrade dialog"
                    className="w-9 h-9 rounded-lg border border-[#DDD7CD] dark:border-[#2B2723] bg-white/80 dark:bg-[#191715] flex items-center justify-center text-[#5E5952] dark:text-[#A49E94] hover:text-[#141414] dark:hover:text-[#F5F3EE] transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {isProActive ? (
                  <div className="space-y-5">
                    <div className="rounded-xl p-5 bg-gradient-to-br from-[#00A9B5]/12 via-[#38BDF8]/10 to-[#F59E0B]/12 border border-[#00A9B5]/30 space-y-3">
                      <div className="flex items-center gap-2.5 text-[#008C96] dark:text-[#29C8D3] font-display font-bold text-[16px]">
                        <CheckCircle2 className="w-5 h-5 shrink-0" />
                        <span>Welcome to OpenPages Pro</span>
                      </div>
                      <ul className="space-y-2 text-[13.5px] text-[#2D2A26] dark:text-[#E2DDD5]">
                        <li className="flex items-center gap-2">
                          <Check className="w-4 h-4 text-[#00A9B5] shrink-0" />
                          <span>Real Archive.org Audiobooks unlocked</span>
                        </li>
                        <li className="flex items-center gap-2">
                          <Check className="w-4 h-4 text-[#00A9B5] shrink-0" />
                          <span>Unlimited offline EPUB downloads active</span>
                        </li>
                        <li className="flex items-center gap-2">
                          <Check className="w-4 h-4 text-[#00A9B5] shrink-0" />
                          <span>Books in 11+ languages unlocked</span>
                        </li>
                        <li className="flex items-center gap-2">
                          <Check className="w-4 h-4 text-[#00A9B5] shrink-0" />
                          <span>OpenPages Pro gradient profile theme enabled</span>
                        </li>
                      </ul>
                      {entitlements.proExpiresAt && (
                        <p className="pt-2 border-t border-[#141414]/10 dark:border-white/10 text-[12px] text-[#6A645C] dark:text-[#989288] tabular-nums">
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
                      className="w-full h-11 rounded-xl bg-[#141414] dark:bg-[#F5F3EE] text-[#FAF8F5] dark:text-[#141414] font-semibold text-[14px] hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      Start Using OpenPages Pro
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Pro Feature Ledger */}
                    <div className="border-y border-[#E6E0D6] dark:border-[#24211D] py-4 space-y-3">
                      <div className="flex items-start gap-3">
                        <Headphones className="w-4 h-4 text-[#00A9B5] shrink-0 mt-0.5" />
                        <div className="text-[13.5px]">
                          <strong className="font-semibold text-[#141414] dark:text-[#F5F3EE]">
                            Audiobook
                          </strong>
                          <span className="text-[#5E5952] dark:text-[#989288]">
                            {' '}
                            — Stream full LibriVox &amp; Internet Archive audio recordings
                          </span>
                        </div>
                      </div>
                      <div className="flex items-start gap-3">
                        <Download className="w-4 h-4 text-[#0EA5E9] shrink-0 mt-0.5" />
                        <div className="text-[13.5px]">
                          <strong className="font-semibold text-[#141414] dark:text-[#F5F3EE]">
                            Unlimited Download
                          </strong>
                          <span className="text-[#5E5952] dark:text-[#989288]">
                            {' '}
                            — Remove the 4 books/week Free Plan download limit
                          </span>
                        </div>
                      </div>
                      <div className="flex items-start gap-3">
                        <Globe className="w-4 h-4 text-[#D97706] dark:text-[#F59E0B] shrink-0 mt-0.5" />
                        <div className="text-[13.5px]">
                          <strong className="font-semibold text-[#141414] dark:text-[#F5F3EE]">
                            Books in different languages
                          </strong>
                          <span className="text-[#5E5952] dark:text-[#989288]">
                            {' '}
                            — Discover &amp; search editions in Spanish, French, Amharic, Arabic, German, Japanese &amp; more
                          </span>
                        </div>
                      </div>
                      <div className="flex items-start gap-3">
                        <Sparkles className="w-4 h-4 text-[#00A9B5] shrink-0 mt-0.5" />
                        <div className="text-[13.5px]">
                          <strong className="font-semibold text-[#141414] dark:text-[#F5F3EE]">
                            Pro Gradient Profile
                          </strong>
                          <span className="text-[#5E5952] dark:text-[#989288]">
                            {' '}
                            — Distinctive editorial gradient treatment across your reader profile &amp; Global rank
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Currency & Price Row */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <div className="text-[12px] font-semibold text-[#756F67] dark:text-[#989288]">
                          Monthly Subscription · 30 Days
                        </div>
                        <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
                          <span className="font-display text-[32px] font-black tracking-[-0.03em] text-[#141414] dark:text-[#F5F3EE] leading-none">
                            {currency === 'USD' ? '$3.90' : '500 ETB'}
                          </span>
                          <span className="text-[13px] font-medium text-[#6A645C] dark:text-[#989288]">
                            / month
                          </span>
                        </div>
                      </div>

                      {/* Currency Segmented Toggle */}
                      <div
                        role="radiogroup"
                        aria-label="Checkout currency"
                        className="inline-flex items-center p-1 rounded-lg bg-[#EAE5DD] dark:bg-[#1B1917] self-start sm:self-auto shrink-0"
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
                            className={`px-3.5 py-1.5 rounded-md text-[12.5px] font-bold transition-colors cursor-pointer disabled:opacity-60 ${
                              currency === curr
                                ? 'bg-white dark:bg-[#2B2824] text-[#141414] dark:text-[#F5F3EE] shadow-xs'
                                : 'text-[#6A645C] dark:text-[#989288] hover:text-[#141414] dark:hover:text-[#F5F3EE]'
                            }`}
                          >
                            {curr === 'ETB' ? 'ETB (500)' : 'USD ($3.90)'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Status / Error feedback */}
                    {errorMsg && (
                      <div className="rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] dark:bg-[#2B1616] px-4 py-3 text-[13px] text-[#991B1B] dark:text-[#FCA5A5]">
                        {errorMsg}
                      </div>
                    )}
                    {statusMsg && !errorMsg && (
                      <div className="rounded-xl border border-[#00A9B5]/30 bg-[#00A9B5]/8 px-4 py-3 text-[13px] text-[#007780] dark:text-[#5EEAD4]">
                        {statusMsg}
                      </div>
                    )}

                    {/* Chapa Checkout Actions */}
                    <div className="space-y-3">
                      {!checkout ? (
                        <button
                          type="button"
                          disabled={initializing}
                          onClick={() => void handleStartChapaCheckout()}
                          className="w-full h-12 px-5 rounded-xl bg-gradient-to-r from-[#008C96] via-[#0284C7] to-[#D97706] text-white font-display font-bold text-[14.5px] tracking-[-0.01em] inline-flex items-center justify-center gap-2 hover:brightness-105 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-60 shadow-sm"
                        >
                          {initializing ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>Connecting to Chapa...</span>
                            </>
                          ) : (
                            <span>
                              Pay {currency === 'USD' ? '$3.90' : '500 ETB'} with Chapa
                            </span>
                          )}
                        </button>
                      ) : (
                        <div className="space-y-2.5">
                          <a
                            href={checkout.checkoutUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full h-12 px-5 rounded-xl bg-gradient-to-r from-[#008C96] via-[#0284C7] to-[#D97706] text-white font-display font-bold text-[14.5px] tracking-[-0.01em] inline-flex items-center justify-center gap-2 hover:brightness-105 transition-all shadow-sm"
                          >
                            <span>Open Chapa Checkout</span>
                            <ExternalLink className="w-4 h-4" />
                          </a>

                          <div className="flex flex-col sm:flex-row gap-2">
                            <button
                              type="button"
                              disabled={verifying}
                              onClick={() => void runVerification(checkout.merchantReference, false)}
                              className="flex-1 h-11 px-4 rounded-xl bg-[#141414] dark:bg-[#F5F3EE] text-[#FAF8F5] dark:text-[#141414] text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-60"
                            >
                              {verifying ? (
                                <>
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                  <span>Verifying...</span>
                                </>
                              ) : (
                                <>
                                  <RefreshCw className="w-3.5 h-3.5" />
                                  <span>I&apos;ve Paid — Verify Now</span>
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
                              className="h-11 px-4 rounded-xl border border-[#D4CEC4] dark:border-[#322E29] text-[13px] font-semibold text-[#5E5952] dark:text-[#A49E94] hover:text-[#141414] dark:hover:text-[#F5F3EE] transition-colors cursor-pointer"
                            >
                              Change Currency
                            </button>
                          </div>

                          <p className="text-[11.5px] font-mono text-[#7A746B] dark:text-[#928C82] text-center tabular-nums">
                            Ref: {checkout.merchantReference}
                          </p>
                        </div>
                      )}

                      {initialVerifyRef && !checkout && (
                        <button
                          type="button"
                          disabled={verifying}
                          onClick={() => void runVerification(initialVerifyRef, false)}
                          className="w-full h-10 px-4 rounded-xl border border-[#141414]/20 dark:border-white/20 text-[13px] font-semibold text-[#141414] dark:text-[#F5F3EE] inline-flex items-center justify-center gap-2 cursor-pointer"
                        >
                          {verifying ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5" />
                          )}
                          <span>Verify Reference {initialVerifyRef}</span>
                        </button>
                      )}

                      <div className="flex items-center justify-center gap-1.5 text-[11.5px] text-[#7A746B] dark:text-[#928C82] pt-1">
                        <ShieldCheck className="w-3.5 h-3.5 text-[#00A9B5] shrink-0" />
                        <span>Payments securely processed and verified via Chapa</span>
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
