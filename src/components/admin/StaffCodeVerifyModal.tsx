import { useCallback, useEffect, useRef, useState } from 'react';
import { signInWithCustomToken } from 'firebase/auth';
import { CheckCircle2, Loader2, Mail, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { auth } from '../../firebase';

interface StaffCodeVerifyModalProps {
  isOpen: boolean;
  staffEmail: string;
  onVerified: () => void;
  onClose: () => void;
}

const CODE_LENGTH = 5;

export function StaffCodeVerifyModal({
  isOpen,
  staffEmail,
  onVerified,
  onClose,
}: StaffCodeVerifyModalProps) {
  const [digits, setDigits] = useState<string[]>(() => Array(CODE_LENGTH).fill(''));
  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [verifiedSuccess, setVerifiedSuccess] = useState(false);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const hasSentOnOpenRef = useRef(false);

  const sendVerificationCode = useCallback(async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      setErrorMessage('Your session expired. Please sign in again.');
      return;
    }

    setIsSending(true);
    setErrorMessage(null);
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch('/api/auth/resend-otp', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          displayName: currentUser.displayName || '',
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        cooldownSeconds?: number;
        error?: string;
      };

      if (!res.ok || !data.ok) {
        const waitMatch = (data.error || '').match(/(\d+)s/i);
        if (waitMatch) {
          setCooldown(Number(waitMatch[1]));
        }
        setErrorMessage(data.error || 'Unable to send verification code right now.');
        return;
      }

      setCooldown(Number(data.cooldownSeconds ?? 60));
      setInfoMessage(`A 5-digit verification code has been sent to ${staffEmail}.`);
      window.setTimeout(() => inputRefs.current[0]?.focus(), 80);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to send verification code right now.'
      );
    } finally {
      setIsSending(false);
    }
  }, [staffEmail]);

  useEffect(() => {
    if (!isOpen) {
      hasSentOnOpenRef.current = false;
      setDigits(Array(CODE_LENGTH).fill(''));
      setErrorMessage(null);
      setInfoMessage(null);
      setVerifiedSuccess(false);
      return;
    }
    if (!hasSentOnOpenRef.current) {
      hasSentOnOpenRef.current = true;
      void sendVerificationCode();
    }
  }, [isOpen, sendVerificationCode]);

  useEffect(() => {
    if (!isOpen || cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, cooldown]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isVerifying) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isVerifying, onClose]);

  const submitCode = useCallback(
    async (fullCode: string) => {
      const cleanCode = fullCode.replace(/\D/g, '').slice(0, CODE_LENGTH);
      if (cleanCode.length !== CODE_LENGTH) {
        setErrorMessage('Please enter all 5 digits from your email.');
        return;
      }

      const currentUser = auth.currentUser;
      if (!currentUser) {
        setErrorMessage('Your session expired. Please sign in again.');
        return;
      }

      setIsVerifying(true);
      setErrorMessage(null);
      try {
        const token = await currentUser.getIdToken();
        const res = await fetch('/api/auth/verify-email-otp', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            code: cleanCode,
            displayName: currentUser.displayName || '',
          }),
        });

        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          customToken?: string;
          error?: string;
        };

        if (!res.ok || !data.ok) {
          setErrorMessage(data.error || 'Invalid or expired verification code.');
          setDigits(Array(CODE_LENGTH).fill(''));
          window.setTimeout(() => inputRefs.current[0]?.focus(), 60);
          return;
        }

        if (data.customToken) {
          try {
            await signInWithCustomToken(auth, data.customToken);
          } catch {
            // Token refresh optional when already signed in
          }
        }

        setVerifiedSuccess(true);
        window.setTimeout(() => {
          onVerified();
          onClose();
        }, 700);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to verify code right now.');
      } finally {
        setIsVerifying(false);
      }
    },
    [onClose, onVerified]
  );

  if (!isOpen) return null;

  const handleDigitChange = (idx: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    setErrorMessage(null);

    if (cleaned.length > 1) {
      const next = Array(CODE_LENGTH).fill('');
      for (let i = 0; i < CODE_LENGTH && i < cleaned.length; i++) {
        next[i] = cleaned[i];
      }
      setDigits(next);
      if (cleaned.length >= CODE_LENGTH) {
        void submitCode(next.join(''));
      } else {
        inputRefs.current[Math.min(cleaned.length, CODE_LENGTH - 1)]?.focus();
      }
      return;
    }

    const next = [...digits];
    next[idx] = cleaned;
    setDigits(next);

    if (cleaned && idx < CODE_LENGTH - 1) {
      inputRefs.current[idx + 1]?.focus();
    } else if (cleaned && idx === CODE_LENGTH - 1 && next.every(Boolean)) {
      void submitCode(next.join(''));
    }
  };

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[idx] && idx > 0) {
      inputRefs.current[idx - 1]?.focus();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/55 backdrop-blur-xs"
      onClick={() => {
        if (!isVerifying) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="staff-verify-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white border border-purple-100 rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden text-slate-900"
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-purple-100 bg-purple-50/40">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-10 h-10 rounded-2xl bg-purple-100 text-[#6D28D9] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3
                id="staff-verify-modal-title"
                className="text-base font-extrabold text-[#1E1B4B] font-display truncate"
              >
                Verify Staff Account
              </h3>
              <p className="text-[11px] text-slate-500 truncate">{staffEmail}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={isVerifying}
            onClick={onClose}
            aria-label="Close verification modal"
            className="w-9 h-9 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {verifiedSuccess ? (
            <div className="py-6 text-center space-y-2.5">
              <span className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </span>
              <div className="text-base font-extrabold text-emerald-800">Account Verified</div>
              <p className="text-xs text-slate-600">
                Your staff verification badge is now active in your dashboard.
              </p>
            </div>
          ) : (
            <>
              <div className="rounded-2xl bg-purple-50/70 border border-purple-100 p-3.5 flex items-start gap-2.5 text-xs text-slate-700">
                <Mail className="w-4 h-4 text-[#6D28D9] shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Enter the <strong>5-digit verification code</strong> sent to{' '}
                  <span className="font-semibold text-slate-900 break-all">{staffEmail}</span> to
                  complete your staff verification.
                </p>
              </div>

              {infoMessage && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800">
                  {infoMessage}
                </div>
              )}

              {errorMessage && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700">
                  {errorMessage}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitCode(digits.join(''));
                }}
                className="space-y-4"
              >
                <div className="grid grid-cols-5 gap-2">
                  {digits.map((digit, idx) => (
                    <input
                      key={idx}
                      ref={(el) => {
                        inputRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                      maxLength={CODE_LENGTH}
                      disabled={isVerifying}
                      value={digit}
                      onChange={(e) => handleDigitChange(idx, e.target.value)}
                      onKeyDown={(e) => handleKeyDown(idx, e)}
                      aria-label={`Verification digit ${idx + 1}`}
                      className="h-14 text-center text-xl font-mono font-extrabold bg-slate-50 border-2 border-slate-200 focus:border-[#7C3AED] focus:bg-white rounded-2xl text-slate-900 focus:outline-none transition-colors"
                    />
                  ))}
                </div>

                <button
                  type="submit"
                  disabled={isVerifying || digits.some((d) => !d)}
                  className="w-full min-h-[48px] py-3 px-4 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-opacity shadow-md shadow-purple-500/20"
                >
                  {isVerifying ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Verifying Code...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Verify Code</span>
                    </>
                  )}
                </button>
              </form>

              <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-xs">
                <span className="text-slate-500">Didn&apos;t receive the code?</span>
                <button
                  type="button"
                  disabled={isSending || cooldown > 0}
                  onClick={() => void sendVerificationCode()}
                  className="inline-flex items-center gap-1.5 font-bold text-[#6D28D9] hover:text-purple-900 disabled:text-slate-400 cursor-pointer disabled:cursor-not-allowed"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSending ? 'animate-spin' : ''}`} />
                  <span>
                    {isSending
                      ? 'Sending...'
                      : cooldown > 0
                        ? `Resend in ${cooldown}s`
                        : 'Resend Code'}
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
