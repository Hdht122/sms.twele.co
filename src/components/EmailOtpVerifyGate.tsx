import { useCallback, useEffect, useRef, useState } from 'react';
import { sendEmailVerification, signInWithCustomToken, type User } from 'firebase/auth';
import { CheckCircle2, Loader2, LogOut, Mail, RefreshCw, ShieldCheck } from 'lucide-react';
import { auth } from '../firebase';
import { AppBackground } from './AppBackground';

interface EmailOtpVerifyGateProps {
  user: User;
  role: 'staff' | 'user';
  onVerified: (role: 'staff' | 'user') => Promise<void> | void;
  onSignOut: () => Promise<void> | void;
}

export function EmailOtpVerifyGate({
  user,
  role,
  onVerified,
  onSignOut,
}: EmailOtpVerifyGateProps) {
  const codeLength: 5 | 6 = role === 'staff' ? 5 : 6;
  const email = (user.email || '').trim().toLowerCase();

  const [digits, setDigits] = useState<string[]>(() => Array(codeLength).fill(''));
  const [isSending, setIsSending] = useState(true);
  const [isVerifying, setIsVerifying] = useState(false);
  const [useLinkFallback, setUseLinkFallback] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const hasAutoSentRef = useRef(false);
  const lastSubmittedRef = useRef('');

  useEffect(() => {
    setDigits(Array(codeLength).fill(''));
    lastSubmittedRef.current = '';
  }, [codeLength]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const sendFallbackLink = useCallback(
    async (silentIfLimited = false) => {
      setIsSending(true);
      setErrorMessage(null);
      try {
        await sendEmailVerification(user);
        setCooldown(60);
        setInfoMessage(
          `We sent a verification link to ${email}. Open your inbox (or Spam), tap the link, then tap Continue below.`
        );
      } catch (err) {
        const raw = err instanceof Error ? err.message : 'Unable to send verification email.';
        if (raw.includes('auth/too-many-requests')) {
          setCooldown(60);
          if (silentIfLimited) {
            setInfoMessage(
              `A verification link was already sent to ${email}. Open it in your inbox, then tap Continue below.`
            );
          } else {
            setErrorMessage('Please wait a moment before requesting another email.');
          }
        } else {
          setErrorMessage(raw.replace('Firebase: ', ''));
        }
      } finally {
        setIsSending(false);
      }
    },
    [user, email]
  );

  const sendChallenge = useCallback(
    async (isResend = false) => {
      setIsSending(true);
      setErrorMessage(null);
      try {
        const token = await user.getIdToken();
        const endpoint = isResend ? '/api/auth/resend-otp' : '/api/auth/post-password-challenge';
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            email,
            displayName: user.displayName || '',
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          alreadyVerified?: boolean;
          role?: 'owner' | 'staff' | 'user';
          code?: string;
          cooldownSeconds?: number;
          expiresInSeconds?: number;
          error?: string;
        };

        if (res.ok && data.alreadyVerified) {
          await onVerified(data.role === 'staff' ? 'staff' : role);
          return;
        }

        if (
          role === 'user' &&
          res.status === 503 &&
          (data.code === 'EMAIL_OTP_NOT_CONFIGURED' || data.code === 'ADMIN_SDK_NOT_CONFIGURED')
        ) {
          setUseLinkFallback(true);
          await sendFallbackLink(true);
          return;
        }

        if (!res.ok || !data.ok) {
          const waitMatch = (data.error || '').match(/(\d+)s/i);
          if (waitMatch) setCooldown(Number(waitMatch[1]));
          setErrorMessage(
            data.error ||
              'Unable to send verification code right now. Please tap Resend Code to try again.'
          );
          return;
        }

        setCooldown(Number(data.cooldownSeconds ?? 60));
        setInfoMessage(
          role === 'staff'
            ? `Sent a 5-digit Staff verification code to ${email} (valid for 5 minutes).`
            : `Sent a 6-digit verification code to ${email} (valid for 10 minutes).`
        );
        if (isResend) {
          setDigits(Array(codeLength).fill(''));
          lastSubmittedRef.current = '';
        }
        window.setTimeout(() => inputRefs.current[0]?.focus(), 80);
      } catch {
        setErrorMessage('Network error while sending verification email. Please try again.');
      } finally {
        setIsSending(false);
      }
    },
    [user, email, role, codeLength, onVerified, sendFallbackLink]
  );

  useEffect(() => {
    if (hasAutoSentRef.current) return;
    hasAutoSentRef.current = true;
    void sendChallenge(false);
  }, [sendChallenge]);

  const handleVerify = useCallback(
    async (overrideCode?: string) => {
      const code = (overrideCode ?? digits.join('')).trim();
      if (!new RegExp(`^\\d{${codeLength}}$`).test(code)) {
        setErrorMessage(`Please enter all ${codeLength} digits from your email.`);
        return;
      }

      setIsVerifying(true);
      setErrorMessage(null);
      try {
        const res = await fetch('/api/auth/verify-email-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email,
            code,
            displayName: user.displayName || '',
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          role?: 'staff' | 'user';
          customToken?: string;
          error?: string;
        };

        if (!res.ok || !data.ok || !data.customToken) {
          setErrorMessage(data.error || 'Incorrect or expired verification code.');
          return;
        }

        await signInWithCustomToken(auth, data.customToken);
        await onVerified(data.role === 'staff' ? 'staff' : role);
      } catch {
        setErrorMessage('Network error verifying code. Please try again.');
      } finally {
        setIsVerifying(false);
      }
    },
    [digits, codeLength, email, user.displayName, onVerified, role]
  );

  const handleCheckLinkVerified = async () => {
    setIsVerifying(true);
    setErrorMessage(null);
    try {
      await user.reload();
      await user.getIdToken(true);
      if (user.emailVerified) {
        await onVerified('user');
      } else {
        setErrorMessage(
          'Your email is not verified yet. Open the verification link sent to your inbox first, then tap Continue.'
        );
      }
    } catch {
      setErrorMessage('Unable to check verification status right now. Please try again.');
    } finally {
      setIsVerifying(false);
    }
  };

  const applyDigits = (next: string[]) => {
    setDigits(next);
    setErrorMessage(null);
    const joined = next.join('');
    if (
      joined.length === codeLength &&
      new RegExp(`^\\d{${codeLength}}$`).test(joined) &&
      !isVerifying &&
      lastSubmittedRef.current !== joined
    ) {
      lastSubmittedRef.current = joined;
      void handleVerify(joined);
    }
  };

  const handleDigitChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      const next = [...digits];
      next[index] = '';
      setDigits(next);
      setErrorMessage(null);
      return;
    }

    if (cleaned.length > 1) {
      const next = [...digits];
      for (let i = 0; i < codeLength; i += 1) {
        if (cleaned[i]) next[i] = cleaned[i];
      }
      applyDigits(next);
      inputRefs.current[Math.min(cleaned.length, codeLength - 1)]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = cleaned;
    applyDigits(next);
    if (index < codeLength - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (digits[index]) {
        const next = [...digits];
        next[index] = '';
        setDigits(next);
        e.preventDefault();
      } else if (index > 0) {
        const next = [...digits];
        next[index - 1] = '';
        setDigits(next);
        inputRefs.current[index - 1]?.focus();
        e.preventDefault();
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < codeLength - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, codeLength);
    if (!pasted) return;
    e.preventDefault();
    const next = Array(codeLength).fill('');
    for (let i = 0; i < pasted.length; i += 1) {
      next[i] = pasted[i];
    }
    applyDigits(next);
    inputRefs.current[Math.min(pasted.length, codeLength - 1)]?.focus();
  };

  return (
    <div className="relative min-h-screen w-full max-w-full overflow-x-hidden text-slate-900 flex flex-col justify-center px-4 py-10">
      <AppBackground />

      <div className="relative z-10 w-full max-w-md mx-auto space-y-5">
        <div className="text-center space-y-2.5">
          <div className="w-16 h-16 rounded-2xl overflow-hidden bg-[#5B21B6] shadow-lg shadow-purple-500/25 mx-auto">
            <img
              src="/assets/aistudio/IMG_6170_bc7a24d5.jpeg"
              alt="Twele SMS logo"
              className="w-full h-full object-cover object-[50%_46%] scale-[1.08]"
            />
          </div>
          <h1 className="text-xl font-bold font-display tracking-tight text-slate-900">
            {role === 'staff' ? 'Staff Verification' : 'Verify Your Email'}
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed break-all">
            {useLinkFallback ? (
              <>
                Confirm <strong className="font-semibold text-slate-900">{email}</strong> to open
                your dashboard
              </>
            ) : (
              <>
                Enter the {codeLength}-digit code sent to{' '}
                <strong className="font-semibold text-slate-900">{email}</strong>
              </>
            )}
          </p>
        </div>

        <div className="bg-white/95 backdrop-blur-md border border-purple-100 rounded-3xl p-6 sm:p-7 shadow-xl shadow-purple-500/10 space-y-5">
          {useLinkFallback ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-2xl bg-purple-50/80 border border-purple-100 p-3.5">
                <div className="w-9 h-9 rounded-xl bg-white border border-purple-100 text-[#7C3AED] flex items-center justify-center shrink-0">
                  <Mail className="w-4 h-4" />
                </div>
                <div className="min-w-0 text-xs text-slate-700 leading-relaxed">
                  Open the verification email sent to{' '}
                  <strong className="text-slate-900 break-all">{email}</strong>, tap the link, then
                  tap Continue below.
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
                className="w-full min-h-[46px] py-3 px-4 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 disabled:opacity-50 text-white text-sm font-bold shadow-md shadow-pink-500/20 flex items-center justify-center gap-2 cursor-pointer transition-opacity"
              >
                {isVerifying ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Checking Verification...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>I&apos;ve Verified — Continue</span>
                  </>
                )}
              </button>

              <div className="text-center">
                <button
                  type="button"
                  disabled={cooldown > 0 || isSending}
                  onClick={() => void sendFallbackLink(false)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#7C3AED] hover:text-purple-800 disabled:text-slate-400 cursor-pointer disabled:cursor-not-allowed"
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
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleVerify();
              }}
              className="space-y-4"
            >
              <div className="flex items-center gap-3 rounded-2xl bg-purple-50/80 border border-purple-100 px-3.5 py-3">
                <div className="w-9 h-9 rounded-xl bg-white border border-purple-100 text-[#7C3AED] flex items-center justify-center shrink-0">
                  <Mail className="w-4 h-4" />
                </div>
                <div className="min-w-0 text-xs text-slate-700 leading-relaxed">
                  Enter the <strong className="text-slate-900">{codeLength}-digit code</strong> sent
                  to your email inbox.
                </div>
              </div>

              <div className="flex items-center justify-center gap-2 sm:gap-2.5 pt-1">
                {digits.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      inputRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                    aria-label={`Verification digit ${idx + 1}`}
                    value={digit}
                    disabled={isVerifying}
                    onChange={(e) => handleDigitChange(idx, e.target.value)}
                    onKeyDown={(e) => handleKeyDown(idx, e)}
                    onPaste={handlePaste}
                    onFocus={(e) => e.currentTarget.select()}
                    className={`${
                      codeLength === 5 ? 'w-12 h-14' : 'w-11 h-14'
                    } rounded-2xl border-2 border-slate-200 focus:border-[#7C3AED] focus:ring-4 focus:ring-purple-500/15 bg-slate-50 focus:bg-white text-center text-xl font-mono font-bold text-slate-900 outline-none transition-all disabled:opacity-50`}
                  />
                ))}
              </div>

              {isSending && !infoMessage && !errorMessage && (
                <div className="flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#7C3AED]" />
                  <span>Sending {codeLength}-digit code to your inbox...</span>
                </div>
              )}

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
                disabled={isVerifying || digits.join('').length !== codeLength}
                className="w-full min-h-[46px] py-3 px-4 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 disabled:opacity-50 text-white text-sm font-bold shadow-md shadow-pink-500/20 flex items-center justify-center gap-2 cursor-pointer transition-opacity"
              >
                {isVerifying ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying Code...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>
                      {role === 'staff' ? 'Verify & Open Staff Dashboard' : 'Verify & Open Dashboard'}
                    </span>
                  </>
                )}
              </button>

              <div className="text-center pt-1">
                <button
                  type="button"
                  disabled={cooldown > 0 || isSending}
                  onClick={() => void sendChallenge(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#7C3AED] hover:text-purple-800 disabled:text-slate-400 cursor-pointer disabled:cursor-not-allowed"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSending ? 'animate-spin' : ''}`} />
                  <span>
                    {isSending
                      ? 'Sending fresh code...'
                      : cooldown > 0
                        ? `Resend code in ${cooldown}s`
                        : 'Resend Verification Code'}
                  </span>
                </button>
              </div>
            </form>
          )}

          <div className="pt-3 border-t border-slate-100 flex justify-center">
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out / Switch account</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
