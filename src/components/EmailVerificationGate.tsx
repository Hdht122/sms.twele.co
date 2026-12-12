import { useCallback, useEffect, useRef, useState } from 'react';
import { sendEmailVerification, type User } from 'firebase/auth';
import {
  CheckCircle2,
  Loader2,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { AppBackground } from './AppBackground';

interface EmailVerificationGateProps {
  user: User;
  onVerified: () => Promise<void> | void;
  onSignOut: () => Promise<void> | void;
}

type VerificationMode = 'initializing' | 'code' | 'link_fallback';

export function EmailVerificationGate({
  user,
  onVerified,
  onSignOut,
}: EmailVerificationGateProps) {
  const [mode, setMode] = useState<VerificationMode>('initializing');
  const [digits, setDigits] = useState<string[]>(['', '', '', '']);
  const [cooldown, setCooldown] = useState<number>(0);
  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([null, null, null, null]);
  const hasInitializedRef = useRef(false);
  const lastAutoSubmittedCodeRef = useRef<string>('');

  const emailAddress = user.email || 'your email';

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const sendFirebaseVerificationLink = useCallback(
    async (silentIfRateLimited = false) => {
      setIsSending(true);
      setErrorMessage(null);
      try {
        await sendEmailVerification(user);
        setInfoMessage(
          `We sent a verification link to ${emailAddress}. Open your Gmail/inbox (check Spam if needed), tap the link, then tap "I've Verified — Continue".`
        );
        setCooldown(60);
      } catch (err) {
        const raw = err instanceof Error ? err.message : 'Unable to send verification email.';
        if (raw.includes('auth/too-many-requests')) {
          if (silentIfRateLimited) {
            setInfoMessage(
              `A verification link was recently sent to ${emailAddress}. Open it in your inbox, then tap "I've Verified — Continue".`
            );
          } else {
            setErrorMessage('Please wait a moment before requesting another verification email.');
          }
          setCooldown(60);
        } else {
          setErrorMessage(raw.replace('Firebase: ', ''));
        }
      } finally {
        setIsSending(false);
      }
    },
    [user, emailAddress]
  );

  const sendFourDigitCode = useCallback(
    async (isInitial = false) => {
      setIsSending(true);
      setErrorMessage(null);
      if (!isInitial) {
        setInfoMessage(null);
      }
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/auth/email-otp/send', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          code?: string;
          error?: string;
          cooldownSeconds?: number;
        };

        if (res.status === 503 && data.code === 'EMAIL_OTP_NOT_CONFIGURED') {
          setMode('link_fallback');
          await sendFirebaseVerificationLink(true);
          return;
        }

        setMode('code');

        if (res.status === 429) {
          const waitMatch = (data.error || '').match(/(\d+)s/i);
          setCooldown(waitMatch ? Number(waitMatch[1]) : 60);
          setInfoMessage(
            `A 4-digit code was already sent to ${emailAddress}. Check your inbox or Spam folder.`
          );
          return;
        }

        if (!res.ok) {
          setErrorMessage(data.error || 'Could not send verification code right now.');
          return;
        }

        setCooldown(typeof data.cooldownSeconds === 'number' ? data.cooldownSeconds : 60);
        setInfoMessage(
          `We sent a 4-digit verification code to ${emailAddress}. Check your inbox or Spam folder.`
        );
        lastAutoSubmittedCodeRef.current = '';
        window.setTimeout(() => {
          inputRefs.current[0]?.focus();
        }, 60);
      } catch {
        setMode('code');
        setErrorMessage('Network error while sending code. Check your connection and tap Resend.');
      } finally {
        setIsSending(false);
      }
    },
    [user, emailAddress, sendFirebaseVerificationLink]
  );

  useEffect(() => {
    if (hasInitializedRef.current) return;
    hasInitializedRef.current = true;
    void sendFourDigitCode(true);
  }, [sendFourDigitCode]);

  const handleVerifyCode = useCallback(
    async (codeOverride?: string) => {
      const code = (codeOverride ?? digits.join('')).trim();
      if (!/^\d{4}$/.test(code)) {
        setErrorMessage('Please enter all 4 digits from your email.');
        return;
      }

      setIsVerifying(true);
      setErrorMessage(null);
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/auth/email-otp/verify', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ code }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          verified?: boolean;
          error?: string;
        };

        if (!res.ok || !data.ok) {
          setErrorMessage(data.error || 'Invalid or expired code. Please try again.');
          return;
        }

        await user.reload();
        await user.getIdToken(true);
        await onVerified();
      } catch {
        setErrorMessage('Unable to verify code right now. Please check your connection and try again.');
      } finally {
        setIsVerifying(false);
      }
    },
    [digits, user, onVerified]
  );

  const handleCheckLinkVerified = async () => {
    setIsVerifying(true);
    setErrorMessage(null);
    try {
      await user.reload();
      await user.getIdToken(true);
      if (user.emailVerified) {
        await onVerified();
      } else {
        setErrorMessage(
          'Your email is not verified yet. Please open the link sent to your inbox first, then tap Continue.'
        );
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to check verification status right now.'
      );
    } finally {
      setIsVerifying(false);
    }
  };

  const applyDigits = (nextDigits: string[]) => {
    setDigits(nextDigits);
    setErrorMessage(null);
    const joined = nextDigits.join('');
    if (
      joined.length === 4 &&
      /^\d{4}$/.test(joined) &&
      !isVerifying &&
      lastAutoSubmittedCodeRef.current !== joined
    ) {
      lastAutoSubmittedCodeRef.current = joined;
      void handleVerifyCode(joined);
    }
  };

  const handleDigitChange = (index: number, rawValue: string) => {
    const cleaned = rawValue.replace(/\D/g, '');
    if (!cleaned) {
      const updated = [...digits];
      updated[index] = '';
      setDigits(updated);
      setErrorMessage(null);
      return;
    }

    if (cleaned.length > 1) {
      const next = [...digits];
      for (let i = 0; i < 4; i += 1) {
        if (cleaned[i]) {
          next[i] = cleaned[i];
        }
      }
      applyDigits(next);
      const focusIdx = Math.min(cleaned.length, 3);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    const updated = [...digits];
    updated[index] = cleaned;
    applyDigits(updated);
    if (index < 3) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleDigitKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (digits[index]) {
        const updated = [...digits];
        updated[index] = '';
        setDigits(updated);
        e.preventDefault();
      } else if (index > 0) {
        const updated = [...digits];
        updated[index - 1] = '';
        setDigits(updated);
        inputRefs.current[index - 1]?.focus();
        e.preventDefault();
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 3) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 4);
    if (!pasted) return;
    e.preventDefault();
    const next = ['', '', '', ''];
    for (let i = 0; i < pasted.length; i += 1) {
      next[i] = pasted[i];
    }
    applyDigits(next);
    inputRefs.current[Math.min(pasted.length, 3)]?.focus();
  };

  const fullCode = digits.join('');

  return (
    <div className="relative min-h-screen w-full max-w-full overflow-x-hidden text-slate-900 flex flex-col justify-center px-4 py-10">
      <AppBackground />

      <div className="relative z-10 w-full max-w-md mx-auto space-y-5">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="w-16 h-16 rounded-2xl overflow-hidden bg-[#5B21B6] shadow-lg shadow-purple-500/25 mx-auto">
            <img
              src="/assets/aistudio/IMG_6170_bc7a24d5.jpeg"
              alt="Twele SMS logo"
              className="w-full h-full object-cover object-[50%_46%] scale-[1.08]"
            />
          </div>
          <h1 className="text-xl font-bold tracking-tight font-display text-slate-900">
            Verify Your Email
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            Confirm <span className="font-semibold text-slate-900 break-all">{emailAddress}</span>{' '}
            to open your Twele SMS dashboard.
          </p>
        </div>

        {/* Main Card */}
        <div className="bg-white/95 backdrop-blur-md border border-purple-100 rounded-3xl p-6 shadow-xl shadow-purple-500/10 space-y-5">
          {mode === 'initializing' ? (
            <div className="py-10 flex flex-col items-center justify-center gap-3 text-center">
              <Loader2 className="w-8 h-8 text-[#7C3AED] animate-spin" />
              <div className="text-sm font-bold text-slate-900">
                Sending verification code...
              </div>
              <p className="text-xs text-slate-500">
                Preparing a 4-digit code for {emailAddress}
              </p>
            </div>
          ) : mode === 'code' ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleVerifyCode();
              }}
              className="space-y-5"
            >
              <div className="flex items-center gap-3 rounded-2xl bg-purple-50/80 border border-purple-100 px-3.5 py-3">
                <div className="w-9 h-9 rounded-xl bg-white border border-purple-100 text-[#7C3AED] flex items-center justify-center shrink-0">
                  <Mail className="w-4 h-4" />
                </div>
                <div className="min-w-0 text-xs text-slate-700 leading-relaxed">
                  Enter the <strong className="text-slate-900">4-digit code</strong> we sent to
                  your Gmail/email inbox.
                </div>
              </div>

              {/* 4-Digit Input Boxes */}
              <div className="flex items-center justify-center gap-3 pt-1">
                {digits.map((digit, index) => (
                  <input
                    key={index}
                    ref={(el) => {
                      inputRefs.current[index] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete={index === 0 ? 'one-time-code' : 'off'}
                    aria-label={`Verification digit ${index + 1}`}
                    value={digit}
                    disabled={isVerifying}
                    onChange={(e) => handleDigitChange(index, e.target.value)}
                    onKeyDown={(e) => handleDigitKeyDown(index, e)}
                    onPaste={handlePaste}
                    onFocus={(e) => e.currentTarget.select()}
                    className="w-14 h-16 rounded-2xl border-2 border-slate-200 focus:border-[#7C3AED] focus:ring-4 focus:ring-purple-500/15 bg-slate-50 focus:bg-white text-center text-2xl font-mono font-bold text-slate-900 outline-none transition-all disabled:opacity-60"
                  />
                ))}
              </div>

              {infoMessage && !errorMessage && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{infoMessage}</span>
                </div>
              )}

              {errorMessage && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 leading-relaxed break-words">
                  {errorMessage}
                </div>
              )}

              <button
                type="submit"
                disabled={isVerifying || fullCode.length !== 4}
                className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 disabled:opacity-50 text-white text-sm font-bold shadow-md shadow-pink-500/20 flex items-center justify-center gap-2 cursor-pointer transition-opacity"
              >
                {isVerifying ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying Code...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Verify &amp; Open Dashboard</span>
                  </>
                )}
              </button>

              <div className="flex flex-col items-center gap-2 pt-1 text-xs">
                <button
                  type="button"
                  disabled={isSending || cooldown > 0}
                  onClick={() => void sendFourDigitCode(false)}
                  className="inline-flex items-center gap-1.5 font-bold text-[#7C3AED] hover:text-purple-800 disabled:text-slate-400 cursor-pointer disabled:cursor-not-allowed"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSending ? 'animate-spin' : ''}`} />
                  <span>
                    {isSending
                      ? 'Sending code...'
                      : cooldown > 0
                        ? `Resend 4-digit code in ${cooldown}s`
                        : 'Resend 4-Digit Code'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isSending || isVerifying}
                  onClick={() => {
                    setMode('link_fallback');
                    void sendFirebaseVerificationLink(false);
                  }}
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-700 underline underline-offset-2 cursor-pointer"
                >
                  Prefer a Gmail verification link instead?
                </button>
              </div>
            </form>
          ) : (
            /* Graceful Gmail Link Fallback (used if RESEND_API_KEY / BREVO_API_KEY isn't configured yet) */
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-2xl bg-purple-50/80 border border-purple-100 p-3.5">
                <div className="w-9 h-9 rounded-xl bg-white border border-purple-100 text-[#7C3AED] flex items-center justify-center shrink-0">
                  <Mail className="w-4 h-4" />
                </div>
                <div className="min-w-0 space-y-1 text-xs text-slate-700 leading-relaxed">
                  <div className="font-bold text-slate-900">Check Your Gmail Inbox</div>
                  <p>
                    Open the verification email sent to{' '}
                    <strong className="text-slate-900 break-all">{emailAddress}</strong>, click the
                    verification link, then tap the button below to enter your dashboard.
                  </p>
                </div>
              </div>

              {infoMessage && !errorMessage && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{infoMessage}</span>
                </div>
              )}

              {errorMessage && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 leading-relaxed break-words">
                  {errorMessage}
                </div>
              )}

              <button
                type="button"
                disabled={isVerifying}
                onClick={() => void handleCheckLinkVerified()}
                className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 disabled:opacity-50 text-white text-sm font-bold shadow-md shadow-pink-500/20 flex items-center justify-center gap-2 cursor-pointer transition-opacity"
              >
                {isVerifying ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Checking Verification...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>I&apos;ve Verified — Continue to Dashboard</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isSending || cooldown > 0}
                onClick={() => void sendFirebaseVerificationLink(false)}
                className="w-full py-2.5 px-4 rounded-xl bg-purple-50 hover:bg-purple-100 disabled:opacity-50 text-[#7C3AED] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSending ? 'animate-spin' : ''}`} />
                <span>
                  {isSending
                    ? 'Sending email...'
                    : cooldown > 0
                      ? `Resend email in ${cooldown}s`
                      : 'Resend Verification Email'}
                </span>
              </button>
            </div>
          )}

          {/* Sign Out / Switch Account */}
          <div className="pt-3 border-t border-slate-100 flex items-center justify-center">
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Use a different account</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
