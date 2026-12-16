import { useCallback, useEffect, useRef, useState } from 'react';
import { signInWithCustomToken, type User } from 'firebase/auth';
import { CheckCircle2, Loader2, LogOut, Mail, RefreshCw, ShieldCheck } from 'lucide-react';
import { auth } from '../firebase';
import { AppBackground } from './AppBackground';
import { AuthFooter } from './AuthFooter';

interface EmailOtpVerifyGateProps {
  user: User;
  role: 'staff' | 'user';
  onVerified: (role: 'staff' | 'user') => Promise<void> | void;
  onSignOut: () => Promise<void> | void;
}

function maskEmailAddress(rawEmail: string): string {
  const clean = rawEmail.trim().toLowerCase();
  const atIndex = clean.indexOf('@');
  if (atIndex <= 0) return clean;
  const local = clean.slice(0, atIndex);
  const domain = clean.slice(atIndex + 1);
  return `${local[0]}***@${domain}`;
}

export function EmailOtpVerifyGate({
  user,
  role,
  onVerified,
  onSignOut,
}: EmailOtpVerifyGateProps) {
  const isStaff = role === 'staff';
  const codeLength: 5 | 6 = isStaff ? 5 : 6;
  const email = (user.email || '').trim().toLowerCase();
  const maskedEmail = maskEmailAddress(email);

  const [digits, setDigits] = useState<string[]>(() => Array(codeLength).fill(''));
  const [isSending, setIsSending] = useState(true);
  const [isVerifying, setIsVerifying] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const hasAutoSentRef = useRef(false);

  useEffect(() => {
    setDigits(Array(codeLength).fill(''));
    window.setTimeout(() => inputRefs.current[0]?.focus(), 80);
  }, [codeLength]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const sendChallenge = useCallback(
    async (isResend = false) => {
      setIsSending(true);
      setErrorMessage(null);
      if (isResend) {
        setInfoMessage(null);
      }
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
          res.status === 503 &&
          (data.code === 'EMAIL_OTP_NOT_CONFIGURED' || data.code === 'ADMIN_SDK_NOT_CONFIGURED')
        ) {
          if (isResend) {
            setErrorMessage('Unable to send verification code right now. Please try again shortly.');
          }
          window.setTimeout(() => inputRefs.current[0]?.focus(), 80);
          return;
        }

        if (!res.ok || !data.ok) {
          const waitMatch = (data.error || '').match(/(\d+)s/i);
          if (waitMatch) {
            setCooldown(Number(waitMatch[1]));
            if (!isResend && res.status === 429) {
              setInfoMessage(null);
              window.setTimeout(() => inputRefs.current[0]?.focus(), 80);
              return;
            }
          }
          setErrorMessage(
            data.error ||
              'Unable to send verification code right now. Please tap Resend to try again.'
          );
          return;
        }

        setCooldown(Number(data.cooldownSeconds ?? 60));
        if (isResend) {
          setDigits(Array(codeLength).fill(''));
          setInfoMessage(
            isStaff
              ? 'A new 5-digit security code has been sent to your email.'
              : `A new 6-digit verification code has been sent to ${maskedEmail}.`
          );
        }
        window.setTimeout(() => inputRefs.current[0]?.focus(), 80);
      } catch {
        setErrorMessage('Network error while sending verification email. Please try again.');
      } finally {
        setIsSending(false);
      }
    },
    [user, role, isStaff, codeLength, maskedEmail, onVerified]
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
        const token = await user.getIdToken();
        const res = await fetch('/api/auth/verify-email-otp', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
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
    [digits, codeLength, user, onVerified, role]
  );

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
      setDigits(next);
      setErrorMessage(null);
      inputRefs.current[Math.min(cleaned.length, codeLength - 1)]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = cleaned;
    setDigits(next);
    setErrorMessage(null);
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
    setDigits(next);
    setErrorMessage(null);
    inputRefs.current[Math.min(pasted.length, codeLength - 1)]?.focus();
  };

  return (
    <div className="relative min-h-screen w-full max-w-full overflow-x-hidden text-slate-900 flex flex-col justify-center px-4 py-10">
      <AppBackground />

      <div className="relative z-10 w-full max-w-md mx-auto space-y-5">
        {/* Brand Title */}
        <div className="text-center space-y-2.5">
          <div className="w-16 h-16 rounded-2xl overflow-hidden shadow-lg shadow-purple-500/25 mx-auto">
            <img
              src="/email-logo.png"
              alt="TweleSMS logo"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="text-2xl font-extrabold font-display tracking-tight text-slate-900">
            Twele<span className="text-[#7C3AED]">SMS</span>
          </div>
        </div>

        {/* Verification Card */}
        <div className="bg-white/95 backdrop-blur-md border border-purple-100 rounded-3xl p-6 sm:p-7 shadow-xl shadow-purple-500/10 space-y-5">
          <div className="text-center space-y-1.5">
            <h1 className="text-xl font-bold font-display tracking-tight text-slate-900">
              {isStaff ? 'Two-step verification' : 'Verify your email address'}
            </h1>
            <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed">
              {isStaff
                ? 'A security code has been sent to your registered administrator email.'
                : 'We’ve sent a 6-digit verification code to your email address.'}
            </p>
            {!isStaff && maskedEmail && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-50 border border-purple-100 text-xs font-semibold text-slate-800 mt-1">
                <Mail className="w-3.5 h-3.5 text-[#7C3AED]" />
                <span>{maskedEmail}</span>
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleVerify();
            }}
            className="space-y-4"
          >
              <div className="space-y-2.5">
                <label
                  htmlFor="otp-digit-0"
                  className="block text-center text-xs font-semibold text-slate-700"
                >
                  {isStaff ? 'Enter your 5-digit security code.' : 'Enter verification code'}
                </label>

                <div className="flex items-center justify-center gap-2 sm:gap-2.5">
                  {digits.map((digit, idx) => (
                    <input
                      key={idx}
                      id={idx === 0 ? 'otp-digit-0' : undefined}
                      ref={(el) => {
                        inputRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={codeLength}
                      autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                      aria-label={`Verification digit ${idx + 1}`}
                      value={digit}
                      disabled={isVerifying}
                      onChange={(e) => handleDigitChange(idx, e.target.value)}
                      onKeyDown={(e) => handleKeyDown(idx, e)}
                      onPaste={handlePaste}
                      onFocus={(e) => e.currentTarget.select()}
                      className={`${
                        isStaff ? 'w-12 h-14' : 'w-11 h-14'
                      } rounded-2xl border-2 border-slate-200 focus:border-[#7C3AED] focus:ring-4 focus:ring-purple-500/15 bg-slate-50 focus:bg-white text-center text-xl font-mono font-bold text-slate-900 outline-none transition-all disabled:opacity-50`}
                    />
                  ))}
                </div>

                <p className="text-center text-xs text-slate-500">
                  {isStaff ? 'Code expires in 15 minutes.' : 'Your code expires in 15 minutes.'}
                </p>
              </div>

              {isSending && !infoMessage && !errorMessage && (
                <div className="flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#7C3AED]" />
                  <span>Sending {codeLength}-digit code...</span>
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
                className="w-full min-h-[46px] py-3 px-4 rounded-2xl bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-white text-sm font-bold shadow-md shadow-purple-500/20 flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                {isVerifying ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>
                      {isStaff ? 'Verify & Access Dashboard' : 'Verify & Continue'}
                    </span>
                  </>
                )}
              </button>

              <div className="text-center pt-1 text-xs text-slate-600 flex items-center justify-center gap-1.5">
                <span>Didn’t receive a code?</span>
                <button
                  type="button"
                  disabled={cooldown > 0 || isSending}
                  onClick={() => void sendChallenge(true)}
                  className="inline-flex items-center gap-1 font-bold text-[#7C3AED] hover:text-purple-800 disabled:text-slate-400 cursor-pointer disabled:cursor-not-allowed"
                >
                  {isSending && <RefreshCw className="w-3 h-3 animate-spin" />}
                  <span>
                    {isSending
                      ? 'Sending...'
                      : cooldown > 0
                        ? `Resend (${cooldown}s)`
                        : 'Resend'}
                  </span>
                </button>
              </div>
          </form>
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
        <AuthFooter />
      </div>
    </div>
  );
}
