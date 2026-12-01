import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  RefreshCw,
} from 'lucide-react';
import type { PageRoute } from '../data/books';
import type { SignedInUser } from '../components/Header';
import { BookCoverArt } from '../components/BookCoverArt';
import { TiltBookCard } from '../components/TiltBookCard';
import {
  getServerHealth,
  getWorkosAuthUrl,
  loginWithPassword,
  requestEmailOtp,
  resetPasswordWithOtp,
  setMemoryAuthToken,
  verifyEmailOtp,
} from '../services/userApi';

interface LoginPageProps {
  onSignIn: (user: SignedInUser, token: string) => void;
  onNavigate: (route: PageRoute) => void;
  authNotice?: string;
  initialError?: string | null;
}

type AuthMode = 'login' | 'signup' | 'reset';

function GoogleBrandLogo() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-[18px] h-[18px] shrink-0"
      aria-hidden="true"
    >
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3.02h3.88c2.27-2.09 3.54-5.17 3.54-8.89Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.95-2.9l-3.88-3.02c-1.08.72-2.46 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.12A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.27a7.2 7.2 0 0 1 0-4.54V6.61H1.27a12 12 0 0 0 0 10.78l4-3.12Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.23 0 12 0 7.31 0 3.25 2.69 1.27 6.61l4 3.12c.95-2.85 3.6-4.96 6.73-4.96Z"
      />
    </svg>
  );
}

function MicrosoftBrandLogo() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-[17px] h-[17px] shrink-0"
      aria-hidden="true"
    >
      <rect x="1.5" y="1.5" width="9.5" height="9.5" fill="#F25022" />
      <rect x="13" y="1.5" width="9.5" height="9.5" fill="#7FBA00" />
      <rect x="1.5" y="13" width="9.5" height="9.5" fill="#00A4EF" />
      <rect x="13" y="13" width="9.5" height="9.5" fill="#FFB900" />
    </svg>
  );
}

export function LoginPage({
  onSignIn,
  onNavigate,
  authNotice,
  initialError,
}: LoginPageProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [step, setStep] = useState<'credentials' | 'otp'>('credentials');

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const otpRefs = useRef<(HTMLInputElement | null)[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [oauthProviderLoading, setOauthProviderLoading] = useState<
    'Google' | 'Microsoft' | null
  >(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    initialError ?? null
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [supportEmail, setSupportEmail] = useState('openpagesnetwork.team@gmail.com');

  const oauthCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    getServerHealth()
      .then((health) => {
        if (health.supportEmail) {
          setSupportEmail(health.supportEmail);
        }
      })
      .catch(() => {
        // Ignore silent health fetch error
      });
  }, []);

  useEffect(() => {
    return () => {
      oauthCleanupRef.current?.();
      oauthCleanupRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setStep('credentials');
    setChallengeId(null);
    setOtpDigits(['', '', '', '', '', '']);
    setErrorMessage(null);
    setStatusMessage(null);
  };

  const focusOtpInput = (idx: number) => {
    window.setTimeout(() => {
      otpRefs.current[idx]?.focus();
      otpRefs.current[idx]?.select();
    }, 20);
  };

  const handleSocialAuth = async (provider: 'Google' | 'Microsoft') => {
    if (submitting || oauthProviderLoading) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setOauthProviderLoading(provider);

    let isInIframe = false;
    try {
      isInIframe = window.self !== window.top;
    } catch {
      isInIframe = true;
    }

    // Standard top-level browser (e.g. https://openpagesbook.vercel.app/): direct full-page redirect (no modal/popup)
    if (!isInIframe) {
      try {
        const { url } = await getWorkosAuthUrl({
          provider,
          rememberMe,
          flow: 'redirect',
        });
        window.location.assign(url);
      } catch (err) {
        setOauthProviderLoading(null);
        setErrorMessage(
          err instanceof Error
            ? err.message
            : `Unable to launch ${provider} sign-in. Please try again.`
        );
      }
      return;
    }

    // Embedded iframe preview fallback: open a full browser tab (not a sized modal dialog) because Google/Microsoft block framing
    const authTab = window.open('about:blank', '_blank');

    let finished = false;
    let closePollTimer: number | null = null;

    const cleanup = () => {
      window.removeEventListener('message', handleMessage);
      if (closePollTimer !== null) {
        window.clearInterval(closePollTimer);
        closePollTimer = null;
      }
      oauthCleanupRef.current = null;
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as
        | {
            type?: string;
            token?: string;
            user?: SignedInUser;
            error?: string;
          }
        | undefined;
      if (!data || typeof data.type !== 'string') return;

      if (data.type === 'WORKOS_AUTH_SUCCESS' && data.token && data.user) {
        finished = true;
        cleanup();
        setOauthProviderLoading(null);
        setMemoryAuthToken(data.token);
        onSignIn(data.user, data.token);
      } else if (data.type === 'WORKOS_AUTH_ERROR') {
        finished = true;
        cleanup();
        setOauthProviderLoading(null);
        setErrorMessage(
          data.error || `Unable to sign in with ${provider}. Please try again.`
        );
      }
    };

    oauthCleanupRef.current?.();
    oauthCleanupRef.current = cleanup;
    window.addEventListener('message', handleMessage);

    try {
      const { url } = await getWorkosAuthUrl({
        provider,
        rememberMe,
        flow: 'tab',
      });

      if (authTab && !authTab.closed) {
        authTab.location.replace(url);
        closePollTimer = window.setInterval(() => {
          if (authTab.closed && !finished) {
            window.setTimeout(() => {
              if (!finished) {
                cleanup();
                setOauthProviderLoading(null);
              }
            }, 250);
          }
        }, 350);
      } else {
        cleanup();
        window.location.assign(url);
      }
    } catch (err) {
      cleanup();
      if (authTab && !authTab.closed) {
        authTab.close();
      }
      setOauthProviderLoading(null);
      setErrorMessage(
        err instanceof Error
          ? err.message
          : `Unable to launch ${provider} sign-in. Please try again.`
      );
    }
  };

  const handleRequestOtp = async () => {
    setErrorMessage(null);
    setStatusMessage(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    if (mode === 'signup') {
      if (fullName.trim().length < 2) {
        setErrorMessage('Please enter your full name.');
        return;
      }
      if (password.length < 8) {
        setErrorMessage('Password must be at least 8 characters long.');
        return;
      }
    }

    const otpMode: 'signup' | 'reset' = mode === 'reset' ? 'reset' : 'signup';

    setSubmitting(true);
    try {
      const res = await requestEmailOtp({
        mode: otpMode,
        email: cleanEmail,
        password: otpMode === 'reset' ? undefined : password,
        name: otpMode === 'signup' ? fullName.trim() : undefined,
      });
      setChallengeId(res.challengeId);
      setOtpDigits(['', '', '', '', '', '']);
      setStep('otp');
      setResendCooldown(25);
      setStatusMessage(
        `We sent a 6-digit verification code to ${res.email}.`
      );
      focusOtpInput(0);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Could not send verification email. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCredentialsSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    if (mode === 'login') {
      if (!password) {
        setErrorMessage('Please enter your password.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await loginWithPassword({
          email: cleanEmail,
          password,
          rememberMe,
        });
        onSignIn(res.user, res.token);
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Unable to sign in. Please check your credentials.'
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    await handleRequestOtp();
  };

  const submitOtpVerification = async (codeOverride?: string) => {
    setErrorMessage(null);
    setStatusMessage(null);

    const code = codeOverride ?? otpDigits.join('');
    if (!/^\d{6}$/.test(code)) {
      setErrorMessage('Enter all 6 digits from your verification email.');
      return;
    }
    if (!challengeId) {
      setErrorMessage('Verification session expired. Please request a new code.');
      return;
    }

    if (mode === 'reset') {
      if (newPassword.length < 8) {
        setErrorMessage('New password must be at least 8 characters long.');
        return;
      }
      setSubmitting(true);
      try {
        await resetPasswordWithOtp({
          challengeId,
          email: email.trim().toLowerCase(),
          code,
          newPassword,
        });
        setPassword('');
        setNewPassword('');
        switchMode('login');
        setStatusMessage(
          'Password updated. You can now sign in with your new password.'
        );
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to reset password.'
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      const res = await verifyEmailOtp({
        challengeId,
        email: email.trim().toLowerCase(),
        code,
        rememberMe,
      });
      onSignIn(res.user, res.token);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Invalid verification code.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleOtpFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitOtpVerification();
  };

  const handleDigitChange = (index: number, rawVal: string) => {
    const cleaned = rawVal.replace(/\D/g, '');
    if (!cleaned) {
      setOtpDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }

    if (cleaned.length > 1) {
      const chars = cleaned.slice(0, 6).split('');
      const next = ['', '', '', '', '', ''];
      for (let i = 0; i < chars.length; i++) {
        next[i] = chars[i];
      }
      setOtpDigits(next);
      const nextFocus = Math.min(chars.length, 5);
      focusOtpInput(nextFocus);
      if (chars.length === 6 && mode !== 'reset') {
        void submitOtpVerification(next.join(''));
      }
      return;
    }

    const next = [...otpDigits];
    next[index] = cleaned;
    setOtpDigits(next);
    if (index < 5) {
      focusOtpInput(index + 1);
    } else if (next.every((d) => d.length === 1) && mode !== 'reset') {
      void submitOtpVerification(next.join(''));
    }
  };

  const handleDigitKeyDown = (
    index: number,
    e: KeyboardEvent<HTMLInputElement>
  ) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      const next = [...otpDigits];
      next[index - 1] = '';
      setOtpDigits(next);
      focusOtpInput(index - 1);
    } else if (e.key === 'ArrowLeft' && index > 0) {
      focusOtpInput(index - 1);
    } else if (e.key === 'ArrowRight' && index < 5) {
      focusOtpInput(index + 1);
    }
  };

  const handleDigitPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = ['', '', '', '', '', ''];
    for (let i = 0; i < pasted.length; i++) {
      next[i] = pasted[i];
    }
    setOtpDigits(next);
    focusOtpInput(Math.min(pasted.length, 5));
    if (pasted.length === 6 && mode !== 'reset') {
      void submitOtpVerification(next.join(''));
    }
  };

  const busy = submitting || oauthProviderLoading !== null;

  return (
    <section
      aria-label="Reader Sign In and Account Creation"
      className="relative w-full px-4 sm:px-10 lg:px-14 pt-5 sm:pt-8 pb-16 lg:pb-24"
    >
      {/* Clean Editorial Return Link */}
      <motion.div
        initial={{ opacity: 0, x: -10 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        className="mb-5 sm:mb-8"
      >
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="inline-flex items-center gap-2 text-[14px] font-semibold text-[#2C2A28] hover:text-[#141414] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" strokeWidth={2.2} />
          <span>Back to OpenPages</span>
        </button>
      </motion.div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-y-8 sm:gap-y-12 lg:gap-x-12 items-start">
        {/* Left Editorial Column matching the main page typography & book showcase */}
        <div className="order-2 lg:order-1 lg:col-span-6 space-y-6 sm:space-y-8 pt-1">
          <div>
            <AnimatePresence mode="wait">
              <motion.h1
                key={`${mode}-${step}`}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
                className="font-display font-black uppercase text-[#141414] tracking-[-0.032em] leading-[0.96] text-[clamp(2.1rem,8vw,4.35rem)]"
              >
                {step === 'otp' ? (
                  <>
                    <span className="block">CHECK</span>
                    <span className="block">YOUR EMAIL</span>
                    <span className="block">INBOX.</span>
                  </>
                ) : mode === 'login' ? (
                  <>
                    <span className="block">WELCOME</span>
                    <span className="block">BACK TO</span>
                    <span className="block">OPENPAGES.</span>
                  </>
                ) : mode === 'reset' ? (
                  <>
                    <span className="block">RECOVER</span>
                    <span className="block">YOUR READER</span>
                    <span className="block">ACCESS.</span>
                  </>
                ) : (
                  <>
                    <span className="block">START YOUR</span>
                    <span className="block">NEXT GREAT</span>
                    <span className="block">CHAPTER.</span>
                  </>
                )}
              </motion.h1>
            </AnimatePresence>
          </div>

          <p className="text-[15.5px] sm:text-[16.5px] leading-[1.6] text-[#282624] max-w-[440px]">
            <span className="font-semibold text-[#141414] underline decoration-[1.5px] underline-offset-[4px]">
              Synced across every device.
            </span>{' '}
            Your library, reading progress, and audiobook queue are saved directly to your account—with Google or Microsoft sign-in and instant login alert emails.
          </p>

          {/* Signature Diagonal 14/20 Motif + Staggered Mini Book Duo */}
          <div className="pt-2 flex flex-wrap items-end gap-8">
            <div className="flex items-center gap-4">
              <div className="relative w-[74px] h-[74px] shrink-0 overflow-hidden shadow-[0_10px_22px_-8px_rgba(20,18,16,0.28)] select-none">
                <div
                  className="absolute inset-0 bg-[#00A9B5]"
                  style={{ clipPath: 'polygon(0 0, 100% 0, 0 100%)' }}
                />
                <div
                  className="absolute inset-0 bg-[#141414]"
                  style={{ clipPath: 'polygon(100% 0, 100% 100%, 0 100%)' }}
                />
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
                <span className="absolute top-2 left-2.5 font-display font-extrabold text-[18px] leading-none text-white tabular-nums">
                  14
                </span>
                <span className="absolute bottom-2 right-2.5 font-display font-extrabold text-[18px] leading-none text-white tabular-nums">
                  20
                </span>
              </div>

              <div>
                <div className="font-display font-bold text-[17px] text-[#141414]">
                  20k+ Books
                </div>
                <p className="mt-1 text-[13.5px] leading-[1.45] text-[#45423E]">
                  Instant open access to eBooks
                  <br />
                  and narrated audiobooks
                </p>
              </div>
            </div>

            {/* Paired 3D Book Covers */}
            <div className="hidden sm:flex items-end gap-4">
              <TiltBookCard
                ariaLabel="The First 90 Days cover"
                tiltIntensity={7}
                className="w-[104px] aspect-[0.68]"
              >
                <BookCoverArt id="first-90-days" />
              </TiltBookCard>
              <TiltBookCard
                ariaLabel="Hooked cover"
                tiltIntensity={7}
                className="w-[96px] aspect-[0.68] -translate-y-4"
              >
                <BookCoverArt id="hooked" />
              </TiltBookCard>
            </div>
          </div>
        </div>

        {/* Right Column: Sharp Editorial Login / Create Account / WorkOS Card */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.56, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className="order-1 lg:order-2 lg:col-span-6"
        >
          <div className="bg-[#ECE7E2]/90 border-[1.5px] border-[#141414] p-5 sm:p-10 shadow-[0_22px_48px_-18px_rgba(20,18,16,0.2)]">
            {authNotice && (
              <div className="mb-5 px-3.5 py-2.5 bg-white border border-[#141414]/25 text-[13px] font-medium text-[#141414]">
                {authNotice}
              </div>
            )}

            {/* Mode Tabs: Sign In | Create Account */}
            <div className="flex items-center gap-6 sm:gap-8 border-b border-[#B9B2AA] pb-3 mb-5 sm:mb-6">
              {(
                [
                  { id: 'login', label: 'Sign In' },
                  { id: 'signup', label: 'Create Account' },
                ] as const
              ).map((tab) => {
                const active =
                  mode === tab.id || (mode === 'reset' && tab.id === 'login');
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => switchMode(tab.id)}
                    className={`relative pb-3 -mb-[13px] font-display font-extrabold text-[15px] uppercase tracking-[0.02em] transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'text-[#141414]'
                        : 'text-[#6A655F] hover:text-[#141414]'
                    }`}
                  >
                    {tab.label}
                    {active && (
                      <motion.span
                        layoutId="authModeUnderline"
                        transition={{
                          type: 'spring',
                          stiffness: 420,
                          damping: 32,
                        }}
                        className="absolute left-0 right-0 bottom-0 h-[2.5px] bg-[#141414]"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="mb-5 px-4 py-3 bg-[#FEF2F2] border border-[#DC2626]/35 text-[13.5px] font-medium text-[#991B1B]"
              >
                {errorMessage}
              </div>
            )}

            {statusMessage && (
              <div className="mb-5 px-4 py-3 bg-white border border-[#00A9B5]/45 text-[13.5px] font-medium text-[#141414] flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#00A9B5] shrink-0 mt-0.5" />
                <span>{statusMessage}</span>
              </div>
            )}

            {/* WorkOS Google & Microsoft Sign-In / Sign-Up Buttons */}
            {step === 'credentials' && mode !== 'reset' && (
              <div className="mb-6 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSocialAuth('Google')}
                    className="h-[46px] sm:h-[48px] px-3 sm:px-4 bg-white border-[1.5px] border-[#141414] text-[#141414] text-[13.5px] font-semibold inline-flex items-center justify-center gap-2.5 hover:bg-[#FAF8F5] active:scale-[0.99] disabled:opacity-55 transition-all cursor-pointer whitespace-nowrap"
                  >
                    {oauthProviderLoading === 'Google' ? (
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    ) : (
                      <GoogleBrandLogo />
                    )}
                    <span>Continue with Google</span>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSocialAuth('Microsoft')}
                    className="h-[46px] sm:h-[48px] px-3 sm:px-4 bg-white border-[1.5px] border-[#141414] text-[#141414] text-[13.5px] font-semibold inline-flex items-center justify-center gap-2.5 hover:bg-[#FAF8F5] active:scale-[0.99] disabled:opacity-55 transition-all cursor-pointer whitespace-nowrap"
                  >
                    {oauthProviderLoading === 'Microsoft' ? (
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    ) : (
                      <MicrosoftBrandLogo />
                    )}
                    <span>Continue with Microsoft</span>
                  </button>
                </div>

                <div className="relative flex items-center py-1.5">
                  <div className="flex-1 h-[1px] bg-[#B9B2AA]/70" />
                  <span className="px-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5E5953]">
                    or with email
                  </span>
                  <div className="flex-1 h-[1px] bg-[#B9B2AA]/70" />
                </div>
              </div>
            )}

            {step === 'credentials' ? (
              <form
                onSubmit={handleCredentialsSubmit}
                noValidate
                className="space-y-4"
              >
                <AnimatePresence initial={false}>
                  {mode === 'signup' && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="pb-1 space-y-1.5">
                        <label
                          htmlFor="openpages-name"
                          className="block text-[12.5px] font-semibold uppercase tracking-[0.08em] text-[#282624]"
                        >
                          Full Name
                        </label>
                        <input
                          id="openpages-name"
                          type="text"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Elena Vance"
                          autoComplete="name"
                          className="w-full h-[48px] bg-white px-4 text-[16px] sm:text-[14.5px] text-[#141414] placeholder:text-[#8E8983] border border-[#141414]/20 focus:border-[#141414] focus:outline-none transition-colors"
                        />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="space-y-1.5">
                  <label
                    htmlFor="openpages-email"
                    className="block text-[12.5px] font-semibold uppercase tracking-[0.08em] text-[#282624]"
                  >
                    Email Address
                  </label>
                  <input
                    id="openpages-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="reader@openpages.org"
                    autoComplete="email"
                    className="w-full h-[48px] bg-white px-4 text-[16px] sm:text-[14.5px] text-[#141414] placeholder:text-[#8E8983] border border-[#141414]/20 focus:border-[#141414] focus:outline-none transition-colors"
                  />
                </div>

                {mode !== 'reset' && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="openpages-password"
                        className="block text-[12.5px] font-semibold uppercase tracking-[0.08em] text-[#282624]"
                      >
                        Password
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => switchMode('reset')}
                          className="text-[12.5px] font-semibold text-[#474440] underline underline-offset-4 hover:text-[#141414] transition-colors cursor-pointer"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative flex items-center bg-white border border-[#141414]/20 focus-within:border-[#141414] transition-colors">
                      <input
                        id="openpages-password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={
                          mode === 'signup'
                            ? 'Minimum 8 characters'
                            : 'Enter your password'
                        }
                        autoComplete={
                          mode === 'login' ? 'current-password' : 'new-password'
                        }
                        className="w-full h-[48px] bg-transparent px-4 pr-12 text-[16px] sm:text-[14.5px] text-[#141414] placeholder:text-[#8E8983] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 p-1.5 text-[#5E5953] hover:text-[#141414] transition-colors cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {mode !== 'reset' && (
                  <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-4 h-4 accent-[#141414] cursor-pointer"
                    />
                    <span className="text-[13.5px] text-[#3B3835]">
                      Keep me signed in on this device
                    </span>
                  </label>
                )}

                <motion.button
                  type="submit"
                  disabled={busy}
                  whileHover="hover"
                  whileTap={{ scale: 0.98 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                  className="w-full mt-2 h-[54px] bg-[#141414] text-[#F5F2EE] text-[14.5px] font-semibold inline-flex items-center justify-center gap-4 shadow-[0_12px_28px_-10px_rgba(20,18,16,0.4)] hover:bg-[#22201E] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>
                        {mode === 'login'
                          ? 'Signing In...'
                          : 'Sending 6-Digit Code...'}
                      </span>
                    </>
                  ) : (
                    <>
                      <span>
                        {mode === 'login'
                          ? 'Sign In'
                          : mode === 'reset'
                          ? 'Send Reset Code'
                          : 'Create Account & Verify'}
                      </span>
                      <span aria-hidden="true" className="w-[1px] h-4 bg-white/30" />
                      <ArrowUpRight className="w-4 h-4" strokeWidth={2.2} />
                    </>
                  )}
                </motion.button>

                {mode === 'reset' && (
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="w-full text-center text-[13px] font-semibold text-[#474440] hover:text-[#141414] pt-1 cursor-pointer"
                  >
                    Back to Sign In
                  </button>
                )}
              </form>
            ) : (
              /* 6-Digit OTP Verification Form (Signup & Password Reset) */
              <form onSubmit={handleOtpFormSubmit} noValidate className="space-y-5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-[#282624]">
                      Enter 6-Digit Code
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setStep('credentials');
                        setErrorMessage(null);
                        setStatusMessage(null);
                      }}
                      className="text-[12.5px] font-semibold text-[#474440] underline underline-offset-4 hover:text-[#141414] cursor-pointer"
                    >
                      Change email
                    </button>
                  </div>

                  <p className="text-[13px] text-[#4E4A45]">
                    Sent to <span className="font-semibold text-[#141414]">{email}</span>
                  </p>
                </div>

                <div className="grid grid-cols-6 gap-1.5 sm:gap-2.5">
                  {otpDigits.map((digit, idx) => (
                    <input
                      key={idx}
                      ref={(el) => {
                        otpRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                      maxLength={6}
                      value={digit}
                      onChange={(e) => handleDigitChange(idx, e.target.value)}
                      onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                      onPaste={handleDigitPaste}
                      aria-label={`Verification digit ${idx + 1}`}
                      className="h-[48px] sm:h-[54px] bg-white border-[1.5px] border-[#141414]/25 focus:border-[#141414] text-center font-display font-bold text-[20px] sm:text-[22px] text-[#141414] tabular-nums focus:outline-none transition-colors"
                    />
                  ))}
                </div>

                {mode === 'reset' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="openpages-new-password"
                      className="block text-[12.5px] font-semibold uppercase tracking-[0.08em] text-[#282624]"
                    >
                      New Password
                    </label>
                    <input
                      id="openpages-new-password"
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      autoComplete="new-password"
                      className="w-full h-[48px] bg-white px-4 text-[16px] sm:text-[14.5px] text-[#141414] placeholder:text-[#8E8983] border border-[#141414]/20 focus:border-[#141414] focus:outline-none transition-colors"
                    />
                  </div>
                )}

                <motion.button
                  type="submit"
                  disabled={submitting}
                  whileHover="hover"
                  whileTap={{ scale: 0.98 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                  className="w-full h-[54px] bg-[#141414] text-[#F5F2EE] text-[14.5px] font-semibold inline-flex items-center justify-center gap-3 shadow-[0_12px_28px_-10px_rgba(20,18,16,0.4)] hover:bg-[#22201E] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Verifying...</span>
                    </>
                  ) : (
                    <>
                      <span>
                        {mode === 'reset'
                          ? 'Verify & Update Password'
                          : 'Verify & Finish Sign Up'}
                      </span>
                      <ArrowUpRight className="w-4 h-4" strokeWidth={2.2} />
                    </>
                  )}
                </motion.button>

                <div className="flex items-center justify-between text-[13px] text-[#4E4A45]">
                  <span>Expires in 10 minutes</span>
                  <button
                    type="button"
                    disabled={resendCooldown > 0 || submitting}
                    onClick={() => void handleRequestOtp()}
                    className="inline-flex items-center gap-1.5 font-semibold text-[#141414] disabled:opacity-45 hover:underline underline-offset-4 cursor-pointer tabular-nums"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>
                      {resendCooldown > 0
                        ? `Resend in ${resendCooldown}s`
                        : 'Resend code'}
                    </span>
                  </button>
                </div>
              </form>
            )}

            {/* Bottom Mode Switch & Support Footer */}
            <div className="mt-6 pt-5 border-t border-[#141414]/12 space-y-3 text-center">
              <p className="text-[13.5px] text-[#474440]">
                {mode === 'login' ? (
                  <>
                    New to OpenPages?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('signup')}
                      className="font-semibold text-[#141414] underline underline-offset-4 hover:opacity-75 cursor-pointer"
                    >
                      Create an account
                    </button>
                  </>
                ) : (
                  <>
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="font-semibold text-[#141414] underline underline-offset-4 hover:opacity-75 cursor-pointer"
                    >
                      Sign in instead
                    </button>
                  </>
                )}
              </p>

              <p className="text-[12.5px] text-[#55514C] flex items-center justify-center gap-1.5 flex-wrap">
                <Mail className="w-3.5 h-3.5 shrink-0 opacity-75" />
                <span>Questions? Email us at</span>
                <a
                  href={`mailto:${supportEmail}`}
                  className="font-semibold text-[#141414] underline underline-offset-4 hover:text-[#008C96]"
                >
                  {supportEmail}
                </a>
              </p>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
