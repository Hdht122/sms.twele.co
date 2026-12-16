import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
} from 'lucide-react';
import { resolveEmailFromIdentifier } from '../lib/usernameAuth';

interface PasswordResetFlowProps {
  initialIdentifier?: string;
  lockedEmail?: string;
  autoSendOnMount?: boolean;
  onCancel: () => void;
  onSuccess: (email: string) => void;
}

function maskEmailAddress(rawEmail: string): string {
  const clean = rawEmail.trim().toLowerCase();
  const atIndex = clean.indexOf('@');
  if (atIndex <= 1) return clean;
  const local = clean.slice(0, atIndex);
  const domain = clean.slice(atIndex + 1);
  return `${local[0]}***@${domain}`;
}

export function PasswordResetFlow({
  initialIdentifier = '',
  lockedEmail,
  autoSendOnMount = false,
  onCancel,
  onSuccess,
}: PasswordResetFlowProps) {
  const [step, setStep] = useState<'request' | 'verify'>(lockedEmail ? 'verify' : 'request');
  const [identifier, setIdentifier] = useState(lockedEmail || initialIdentifier);
  const [resolvedEmail, setResolvedEmail] = useState(
    lockedEmail ? lockedEmail.trim().toLowerCase() : ''
  );

  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [cooldown, setCooldown] = useState(0);
  const [isSending, setIsSending] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([null, null, null, null, null, null]);
  const hasAutoSentRef = useRef(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const sendResetCode = useCallback(
    async (targetEmail: string, isResend = false) => {
      const cleanEmail = targetEmail.trim().toLowerCase();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        setErrorMessage('Please enter a valid email address.');
        return false;
      }

      setIsSending(true);
      setErrorMessage(null);
      if (isResend) {
        setInfoMessage(null);
      }

      try {
        const res = await fetch('/api/auth/password-reset/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanEmail }),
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
          setErrorMessage(
            data.error || 'Unable to send reset code right now. Please try again.'
          );
          return false;
        }

        setResolvedEmail(cleanEmail);
        setStep('verify');
        setCooldown(typeof data.cooldownSeconds === 'number' ? data.cooldownSeconds : 60);
        if (isResend) {
          setDigits(['', '', '', '', '', '']);
          setInfoMessage(`A new 6-digit reset code has been sent to ${maskEmailAddress(cleanEmail)}.`);
        } else {
          setInfoMessage(`We sent a 6-digit reset code to ${maskEmailAddress(cleanEmail)}.`);
        }
        window.setTimeout(() => inputRefs.current[0]?.focus(), 80);
        return true;
      } catch {
        setErrorMessage('Network error while sending reset code. Please check your connection.');
        return false;
      } finally {
        setIsSending(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!autoSendOnMount || !lockedEmail || hasAutoSentRef.current) return;
    hasAutoSentRef.current = true;
    void sendResetCode(lockedEmail, false);
  }, [autoSendOnMount, lockedEmail, sendResetCode]);

  const handleRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);
    const rawId = identifier.trim();
    if (!rawId) {
      setErrorMessage('Enter your email address or username.');
      return;
    }

    setIsSending(true);
    try {
      const resolved = await resolveEmailFromIdentifier(rawId);
      if (!resolved || !resolved.includes('@')) {
        setErrorMessage('No account found with that username. Try entering your email address.');
        setIsSending(false);
        return;
      }
      await sendResetCode(resolved, false);
    } catch {
      setErrorMessage('Unable to look up your account right now. Please enter your email address.');
      setIsSending(false);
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
      for (let i = 0; i < 6; i += 1) {
        if (cleaned[i]) next[i] = cleaned[i];
      }
      setDigits(next);
      setErrorMessage(null);
      inputRefs.current[Math.min(cleaned.length, 5)]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = cleaned;
    setDigits(next);
    setErrorMessage(null);
    if (index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleDigitKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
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

  const handleConfirmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    const fullCode = digits.join('');

    if (!/^\d{6}$/.test(fullCode)) {
      setErrorMessage('Please enter all 6 digits from your email.');
      return;
    }
    if (newPassword.length < 6) {
      setErrorMessage('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage('Passwords do not match. Please re-enter your new password.');
      return;
    }

    setIsConfirming(true);
    try {
      const res = await fetch('/api/auth/password-reset/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: resolvedEmail,
          code: fullCode,
          newPassword,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };

      if (!res.ok || !data.ok) {
        setErrorMessage(data.error || 'Incorrect or expired reset code. Please try again.');
        return;
      }

      onSuccess(resolvedEmail);
    } catch {
      setErrorMessage('Network error while updating your password. Please try again.');
    } finally {
      setIsConfirming(false);
    }
  };

  if (step === 'request') {
    return (
      <div className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold tracking-tight font-display text-slate-900">
            Reset your password
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Enter your email address or username and we will send a 6-digit TweleSMS reset code to your inbox.
          </p>
        </div>

        <form onSubmit={handleRequestSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="reset-identifier"
              className="block text-xs font-semibold text-slate-700"
            >
              Email Address or Username
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="reset-identifier"
                type="text"
                inputMode="email"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
                placeholder="you@example.com or @username"
                value={identifier}
                onChange={(e) => {
                  setIdentifier(e.target.value);
                  setErrorMessage(null);
                }}
                className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#7C3AED] focus:ring-4 focus:ring-purple-500/15 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all"
              />
            </div>
          </div>

          {errorMessage && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 leading-relaxed break-words">
              {errorMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={isSending}
            className="w-full min-h-[46px] py-3 px-4 rounded-2xl bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 text-white text-sm font-bold shadow-md shadow-purple-500/20 flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            {isSending ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Sending 6-Digit Code...</span>
              </>
            ) : (
              <>
                <KeyRound className="w-4 h-4" />
                <span>Send 6-Digit Code</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onCancel}
            className="w-full min-h-[42px] py-2 px-3 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Sign In</span>
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="text-center space-y-1.5">
        <h2 className="text-lg font-bold tracking-tight font-display text-slate-900">
          Enter 6-digit reset code
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          Enter the 6-digit code sent to <span className="font-semibold text-slate-800">{maskEmailAddress(resolvedEmail)}</span> and choose a new password.
        </p>
      </div>

      <form onSubmit={handleConfirmSubmit} className="space-y-4">
        <div className="space-y-2">
          <label
            htmlFor="reset-otp-0"
            className="block text-center text-xs font-semibold text-slate-700"
          >
            Verification Code
          </label>
          <div className="flex items-center justify-center gap-2">
            {digits.map((digit, index) => (
              <input
                key={index}
                id={index === 0 ? 'reset-otp-0' : undefined}
                ref={(el) => {
                  inputRefs.current[index] = el;
                }}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                autoComplete={index === 0 ? 'one-time-code' : 'off'}
                aria-label={`Reset code digit ${index + 1}`}
                value={digit}
                disabled={isConfirming}
                onChange={(e) => handleDigitChange(index, e.target.value)}
                onKeyDown={(e) => handleDigitKeyDown(index, e)}
                onPaste={handlePaste}
                onFocus={(e) => e.currentTarget.select()}
                className="w-11 h-13 rounded-2xl border-2 border-slate-200 focus:border-[#7C3AED] focus:ring-4 focus:ring-purple-500/15 bg-slate-50 focus:bg-white text-center text-lg font-mono font-bold text-slate-900 outline-none transition-all disabled:opacity-50"
              />
            ))}
          </div>
          <p className="text-center text-[11px] text-slate-500">
            Code expires in 15 minutes.
          </p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="reset-new-password"
            className="block text-xs font-semibold text-slate-700"
          >
            New Password
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="reset-new-password"
              type={showNewPassword ? 'text' : 'password'}
              autoComplete="new-password"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              minLength={6}
              placeholder="At least 6 characters"
              value={newPassword}
              onChange={(e) => {
                setNewPassword(e.target.value);
                setErrorMessage(null);
              }}
              className="w-full pl-10 pr-11 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#7C3AED] focus:ring-4 focus:ring-purple-500/15 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all"
            />
            <button
              type="button"
              onClick={() => setShowNewPassword((prev) => !prev)}
              aria-label={showNewPassword ? 'Hide password' : 'Show password'}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="reset-confirm-password"
            className="block text-xs font-semibold text-slate-700"
          >
            Confirm New Password
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="reset-confirm-password"
              type={showConfirmPassword ? 'text' : 'password'}
              autoComplete="new-password"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              minLength={6}
              placeholder="Re-enter new password"
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                setErrorMessage(null);
              }}
              className="w-full pl-10 pr-11 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#7C3AED] focus:ring-4 focus:ring-purple-500/15 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all"
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword((prev) => !prev)}
              aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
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
          type="submit"
          disabled={isConfirming || digits.join('').length !== 6}
          className="w-full min-h-[46px] py-3 px-4 rounded-2xl bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-white text-sm font-bold shadow-md shadow-purple-500/20 flex items-center justify-center gap-2 cursor-pointer transition-colors"
        >
          {isConfirming ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Updating Password...</span>
            </>
          ) : (
            <>
              <KeyRound className="w-4 h-4" />
              <span>Update Password</span>
            </>
          )}
        </button>

        <div className="flex items-center justify-between gap-2 pt-1 text-xs">
          <button
            type="button"
            onClick={onCancel}
            className="font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={cooldown > 0 || isSending}
            onClick={() => void sendResetCode(resolvedEmail, true)}
            className="inline-flex items-center gap-1 font-bold text-[#7C3AED] hover:text-purple-800 disabled:text-slate-400 cursor-pointer disabled:cursor-not-allowed"
          >
            {isSending && <RefreshCw className="w-3 h-3 animate-spin" />}
            <span>
              {isSending
                ? 'Sending...'
                : cooldown > 0
                  ? `Resend (${cooldown}s)`
                  : 'Resend Code'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
