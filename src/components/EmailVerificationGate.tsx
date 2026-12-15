import { useCallback, useEffect, useRef, useState } from 'react';
import { sendEmailVerification, type User } from 'firebase/auth';
import { CheckCircle2, Loader2, LogOut, Mail, RefreshCw, ShieldCheck } from 'lucide-react';
import { AppBackground } from './AppBackground';

interface EmailVerificationGateProps {
  user: User;
  onVerified: () => Promise<void> | void;
  onSignOut: () => Promise<void> | void;
}

type VerificationMode = 'initializing' | 'code' | 'link_fallback';

function maskEmailAddress(rawEmail: string): string {
  const clean = rawEmail.trim().toLowerCase();
  const atIndex = clean.indexOf('@');
  if (atIndex <= 0) return clean;
  return `${clean[0]}***@${clean.slice(atIndex + 1)}`;
}

export function EmailVerificationGate({
  user,
  onVerified,
  onSignOut,
}: EmailVerificationGateProps) {
  const [mode, setMode] = useState<VerificationMode>('initializing');
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [cooldown, setCooldown] = useState<number>(0);
  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([null, null, null, null, null, null]);
  const hasInitializedRef = useRef(false);

  const emailAddress = (user.email || '').trim().toLowerCase();
  const maskedEmail = maskEmailAddress(emailAddress);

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
          `We sent a verification link to ${maskedEmail}. Open your inbox, tap the link, then tap Verify & Continue.`
        );
        setCooldown(60);
      } catch (err) {
        const raw = err instanceof Error ? err.message : 'Unable to send verification email.';
        if (raw.includes('auth/too-many-requests')) {
          if (silentIfRateLimited) {
            setInfoMessage(
              `A verification link was recently sent to ${maskedEmail}. Open it in your inbox, then tap Verify & Continue.`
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
    [user, maskedEmail]
  );

  const sendSixDigitCode = useCallback(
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
          return;
        }

        if (!res.ok) {
          setErrorMessage(data.error || 'Could not send verification code right now.');
          return;
        }

        setCooldown(typeof data.cooldownSeconds === 'number' ? data.cooldownSeconds : 60);
        if (!isInitial) {
          setDigits(['', '', '', '', '', '']);
          setInfoMessage(`A new 6-digit verification code has been sent to ${maskedEmail}.`);
        }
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
    [user, maskedEmail, sendFirebaseVerificationLink]
  );

  useEffect(() => {
    if (hasInitializedRef.current) return;
    hasInitializedRef.current = true;
    void sendSixDigitCode(true);
  }, [sendSixDigitCode]);

  const handleVerifyCode = useCallback(
    async (codeOverride?: string) => {
      const code = (codeOverride ?? digits.join('')).trim();
      if (!/^\d{6}$/.test(code)) {
        setErrorMessage('Please enter all 6 digits from your email.');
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
      for (let i = 0; i < 6; i += 1) {
        if (cleaned[i]) next[i] = cleaned[i];
      }
      setDigits(next);
      setErrorMessage(null);
      inputRefs.current[Math.min(cleaned.length, 5)]?.focus();
      return;
    }

    const updated = [...digits];
    updated[index] = cleaned;
    setDigits(updated);
    setErrorMessage(null);
    if (index < 5) {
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
    } else if (e.key === 'ArrowRight' && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = ['', '', '', '', '', ''];
    for (let i = 0; i < pasted.length; i += 1) {
      next[i] = pasted[i];
    }
    setDigits(next);
    setErrorMessage(null);
    inputRefs.current[Math.min(pasted.length, 5)]?.focus();
  };

  const fullCode = digits.join('');

  return (
    <div className="relative min-h-screen w-full max-w-full overflow-x-hidden text-slate-900 flex flex-col justify-center px-4 py-10">
      <AppBackground />

      <div className="relative z-10 w-full max-w-md mx-auto space-y-5">
        <div className="text-center space-y-2.5">
          <div className="w-16 h-16 rounded-2xl overflow-hidden bg-[#5B21B6] shadow-lg shadow-purple-500/25 mx-auto">
            <img
              src="/assets/aistudio/IMG_6170_bc7a24d5.jpeg"
              alt="TweleSMS logo"
              className="w-full h-full object-cover object-[50%_46%] scale-[1.08]"
            />
          </div>
          <div className="text-2xl font-extrabold tracking-tight font-display text-slate-900">
            Twele<span className="text-[#7C3AED]">SMS</span>
          </div>
        </div>

        <div className="bg-white/95 backdrop-blur-md border border-purple-100 rounded-3xl p-6 sm:p-7 shadow-xl shadow-purple-500/10 space-y-5">
          <div className="text-center space-y-1.5">
            <h1 className="text-xl font-bold tracking-tight font-display text-slate-900">
              Verify your email address
            </h1>
            <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed">
              We’ve sent a 6-digit verification code to your email address.
            </p>
            {maskedEmail && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-50 border border-purple-100 text-xs font-semibold text-slate-800 mt-1">
                <Mail className="w-3.5 h-3.5 text-[#7C3AED]" />
                <span>{maskedEmail}</span>
              </div>
            )}
          </div>

          {mode === 'initializing' ? (
            <div className="py-8 flex flex-col items-center justify-center gap-3 text-center">
              <Loader2 className="w-8 h-8 text-[#7C3AED] animate-spin" />
              <div className="text-sm font-bold text-slate-900">Sending verification code...</div>
            </div>
          ) : mode === 'code' ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleVerifyCode();
              }}
              className="space-y-4"
            >
              <div className="space-y-2.5">
                <label
                  htmlFor="verify-digit-0"
                  className="block text-center text-xs font-semibold text-slate-700"
                >
                  Enter verification code
                </label>

                <div className="flex items-center justify-center gap-2 sm:gap-2.5">
                  {digits.map((digit, index) => (
                    <input
                      key={index}
                      id={index === 0 ? 'verify-digit-0' : undefined}
                      ref={(el) => {
                        inputRefs.current[index] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={6}
                      autoComplete={index === 0 ? 'one-time-code' : 'off'}
                      aria-label={`Verification digit ${index + 1}`}
                      value={digit}
                      disabled={isVerifying}
                      onChange={(e) => handleDigitChange(index, e.target.value)}
                      onKeyDown={(e) => handleDigitKeyDown(index, e)}
                      onPaste={handlePaste}
                      onFocus={(e) => e.currentTarget.select()}
                      className="w-11 h-14 rounded-2xl border-2 border-slate-200 focus:border-[#7C3AED] focus:ring-4 focus:ring-purple-500/15 bg-slate-50 focus:bg-white text-center text-xl font-mono font-bold text-slate-900 outline-none transition-all disabled:opacity-60"
                    />
                  ))}
                </div>

                <p className="text-center text-xs text-slate-500">
                  Your code expires in 15 minutes.
                </p>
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
                disabled={isVerifying || fullCode.length !== 6}
                className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 disabled:opacity-50 text-white text-sm font-bold shadow-md shadow-pink-500/20 flex items-center justify-center gap-2 cursor-pointer transition-opacity"
              >
                {isVerifying ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Verify &amp; Continue</span>
                  </>
                )}
              </button>

              <div className="text-center pt-1 text-xs text-slate-600 flex items-center justify-center gap-1.5">
                <span>Didn’t receive a code?</span>
                <button
                  type="button"
                  disabled={isSending || cooldown > 0}
                  onClick={() => void sendSixDigitCode(false)}
                  className="inline-flex items-center gap-1 font-bold text-[#7C3AED] hover:text-purple-800 disabled:text-slate-400 cursor-pointer disabled:cursor-not-allowed"
                >
                  {isSending && <RefreshCw className="w-3 h-3 animate-spin" />}
                  <span>
                    {isSending ? 'Sending...' : cooldown > 0 ? `Resend (${cooldown}s)` : 'Resend'}
                  </span>
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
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
                    <span>Verify &amp; Continue</span>
                  </>
                )}
              </button>

              <div className="text-center text-xs text-slate-600">
                <span>Didn’t receive a code? </span>
                <button
                  type="button"
                  disabled={isSending || cooldown > 0}
                  onClick={() => void sendFirebaseVerificationLink(false)}
                  className="font-bold text-[#7C3AED] hover:text-purple-800 disabled:text-slate-400 cursor-pointer disabled:cursor-not-allowed"
                >
                  {isSending ? 'Sending...' : cooldown > 0 ? `Resend (${cooldown}s)` : 'Resend'}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </div>
  );
}
