import { useCallback, useEffect, useRef, useState } from 'react';
import { signInWithCustomToken, type User } from 'firebase/auth';
import { KeyRound, Loader2, LogOut, ShieldCheck, Smartphone } from 'lucide-react';
import { auth } from '../firebase';
import { AppBackground } from './AppBackground';
import { AuthFooter } from './AuthFooter';
import { OwnerTotpSetupModal } from './OwnerTotpSetupModal';
import { TweleBrandLogo } from './TweleBrandLogo';

export interface OwnerTotpStatusSnapshot {
  totpEnabled: boolean;
  adminReady: boolean;
  remainingBackupCodes: number;
  sessionTotpVerified: boolean;
}

interface OwnerTotpVerifyGateProps {
  user: User;
  initialStatus?: OwnerTotpStatusSnapshot | null;
  onVerified: () => Promise<void> | void;
  onSignOut: () => Promise<void> | void;
}

export function OwnerTotpVerifyGate({
  user,
  initialStatus = null,
  onVerified,
  onSignOut,
}: OwnerTotpVerifyGateProps) {
  const [statusLoading, setStatusLoading] = useState(!initialStatus);
  const [totpEnabled, setTotpEnabled] = useState<boolean>(Boolean(initialStatus?.totpEnabled));
  const [adminReady, setAdminReady] = useState<boolean>(initialStatus?.adminReady !== false);
  const [remainingBackupCodes, setRemainingBackupCodes] = useState<number>(
    Number(initialStatus?.remainingBackupCodes ?? 0)
  );

  const [useBackupMode, setUseBackupMode] = useState(false);
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [backupInput, setBackupInput] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([null, null, null, null, null, null]);

  useEffect(() => {
    if (initialStatus) {
      if (initialStatus.sessionTotpVerified || initialStatus.adminReady === false) {
        void onVerified();
        return;
      }
      setAdminReady(true);
      setTotpEnabled(Boolean(initialStatus.totpEnabled));
      setRemainingBackupCodes(Number(initialStatus.remainingBackupCodes ?? 0));
      setStatusLoading(false);
      return;
    }
    let active = true;
    const loadStatus = async () => {
      setStatusLoading(true);
      setErrorMessage(null);
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/auth/owner/totp-status', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          totpEnabled?: boolean;
          remainingBackupCodes?: number;
          sessionTotpVerified?: boolean;
          adminReady?: boolean;
          error?: string;
        };
        if (!active) return;
        if (!res.ok || !data.ok) {
          setErrorMessage(data.error || 'Unable to verify Owner security status.');
          setStatusLoading(false);
          return;
        }
        if (data.sessionTotpVerified || data.adminReady === false) {
          await onVerified();
          return;
        }
        setAdminReady(true);
        setTotpEnabled(Boolean(data.totpEnabled));
        setRemainingBackupCodes(Number(data.remainingBackupCodes ?? 0));
      } catch {
        if (!active) return;
        setErrorMessage('Network error while checking Owner Authenticator status.');
      } finally {
        if (active) {
          setStatusLoading(false);
        }
      }
    };
    void loadStatus();
    return () => {
      active = false;
    };
  }, [user, initialStatus, onVerified]);

  const handleSubmitVerify = useCallback(
    async (overrideCode?: string) => {
      const code = useBackupMode ? backupInput.trim() : (overrideCode ?? digits.join('')).trim();
      if (useBackupMode) {
        if (code.replace(/[^a-zA-Z0-9]/g, '').length < 8) {
          setErrorMessage('Enter one of your 8-character backup recovery codes (e.g. A1B2-C3D4).');
          return;
        }
      } else if (!/^\d{6}$/.test(code)) {
        setErrorMessage('Enter the 6-digit code from Google or Microsoft Authenticator.');
        return;
      }

      setIsVerifying(true);
      setErrorMessage(null);
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/auth/verify-totp', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            code,
            isBackupCode: useBackupMode,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          customToken?: string;
          error?: string;
        };

        if (!res.ok || !data.ok || !data.customToken) {
          setErrorMessage(data.error || 'Invalid Authenticator code. Please try again.');
          return;
        }

        await signInWithCustomToken(auth, data.customToken);
        await onVerified();
      } catch {
        setErrorMessage('Network error verifying Authenticator code. Please try again.');
      } finally {
        setIsVerifying(false);
      }
    },
    [useBackupMode, backupInput, digits, user, onVerified]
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
      for (let i = 0; i < 6; i += 1) {
        if (cleaned[i]) next[i] = cleaned[i];
      }
      setDigits(next);
      setErrorMessage(null);
      inputRefs.current[Math.min(cleaned.length, 5)]?.focus();
      const joined = next.join('');
      if (joined.length === 6 && !isVerifying) {
        void handleSubmitVerify(joined);
      }
      return;
    }

    const next = [...digits];
    next[index] = cleaned;
    setDigits(next);
    setErrorMessage(null);
    if (index < 5) {
      inputRefs.current[index + 1]?.focus();
    } else {
      const joined = next.join('');
      if (joined.length === 6 && !isVerifying) {
        void handleSubmitVerify(joined);
      }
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
    if (pasted.length === 6 && !isVerifying) {
      void handleSubmitVerify(pasted);
    }
  };

  if (statusLoading || !adminReady) {
    return (
      <div
        className="relative min-h-[100dvh] w-full flex items-center justify-center px-6"
        role="status"
        aria-label="Loading Twele"
      >
        <AppBackground />
        <div className="relative z-10 flex flex-col items-center gap-5">
          <img
            src="/pwa-512x512.png"
            alt="Twele logo"
            width={96}
            height={96}
            referrerPolicy="no-referrer"
            className="w-24 h-24 rounded-[22px] object-contain shadow-xl shadow-purple-500/25"
          />
          <div
            aria-hidden="true"
            className="w-8 h-8 rounded-full border-[3px] border-purple-200 border-t-[#7C3AED] animate-spin"
          />
        </div>
      </div>
    );
  }

  // Mandatory first-time full-screen enrollment when Owner has not enrolled TOTP yet
  if (!totpEnabled) {
    return (
      <OwnerTotpSetupModal
        user={user}
        isMandatory
        onComplete={onVerified}
        onSignOut={onSignOut}
      />
    );
  }

  return (
    <div className="relative min-h-[100dvh] w-full max-w-full overflow-x-hidden flex flex-col justify-center px-4 pt-10 pb-36 sm:pb-40 text-slate-900">
      <AppBackground />
      <div className="relative z-10 w-full max-w-md mx-auto space-y-5">
        <TweleBrandLogo variant="auth" />
        <div className="bg-white/95 backdrop-blur-md border border-purple-100 rounded-3xl p-6 sm:p-7 shadow-xl shadow-purple-500/10 space-y-6">
        <div className="text-center space-y-2.5">
          <div className="w-12 h-12 rounded-xl bg-[#5b11ed]/10 text-[#5b11ed] mx-auto flex items-center justify-center">
            {useBackupMode ? (
              <KeyRound className="w-6 h-6" />
            ) : (
              <Smartphone className="w-6 h-6" />
            )}
          </div>
          <p className="text-xs font-semibold text-[#5b11ed]">
            Owner 2FA · Authenticator Verification
          </p>
          <h1 className="text-xl font-bold font-display tracking-tight text-slate-900">
            {useBackupMode ? 'Enter Backup Recovery Code' : 'Enter 6-Digit Authenticator Code'}
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed break-all">
            {useBackupMode
              ? `Enter one of your unused single-use recovery codes (${remainingBackupCodes} remaining).`
              : `Open Google or Microsoft Authenticator and enter the 6-digit code for ${user.email}.`}
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmitVerify();
          }}
          className="space-y-4"
        >
          {useBackupMode ? (
            <div className="space-y-1.5">
              <label
                htmlFor="owner-backup-code"
                className="block text-xs font-semibold text-slate-700"
              >
                Backup Recovery Code
              </label>
              <input
                id="owner-backup-code"
                type="text"
                autoComplete="off"
                placeholder="XXXX-XXXX"
                value={backupInput}
                disabled={isVerifying}
                onChange={(e) => {
                  setBackupInput(e.target.value.toUpperCase());
                  setErrorMessage(null);
                }}
                className="w-full px-4 py-3.5 rounded-xl bg-white border border-slate-300 focus:border-[#5b11ed] focus:ring-2 focus:ring-[#5b11ed]/20 text-center font-mono text-lg tracking-widest text-slate-900 placeholder:text-slate-400 outline-none"
              />
            </div>
          ) : (
            <div className="flex items-center justify-center gap-2 pt-1">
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
                  aria-label={`Authenticator digit ${idx + 1}`}
                  value={digit}
                  disabled={isVerifying}
                  onChange={(e) => handleDigitChange(idx, e.target.value)}
                  onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                  onPaste={handlePaste}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-11 h-14 rounded-xl border border-slate-300 focus:border-[#5b11ed] focus:ring-2 focus:ring-[#5b11ed]/20 bg-white text-center text-xl font-mono font-bold text-slate-900 outline-none transition-colors disabled:opacity-50"
                />
              ))}
            </div>
          )}

          {errorMessage && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 leading-relaxed break-words">
              {errorMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={
              isVerifying ||
              (useBackupMode ? backupInput.trim().length < 8 : digits.join('').length !== 6)
            }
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
                <span>Verify &amp; Open Owner Dashboard</span>
              </>
            )}
          </button>

          <div className="flex flex-col items-center gap-2 pt-1 text-xs">
            <button
              type="button"
              onClick={() => {
                setUseBackupMode((prev) => !prev);
                setErrorMessage(null);
              }}
              className="font-semibold text-[#5b11ed] hover:text-[#490bc4] cursor-pointer"
            >
              {useBackupMode
                ? 'Use 6-digit Authenticator code instead'
                : 'Lost your device? Use a Backup Recovery Code'}
            </button>
          </div>
        </form>

        <div className="pt-4 border-t border-slate-200 flex justify-center">
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out / Switch account</span>
          </button>
          </div>
        </div>

        <AuthFooter />
      </div>
    </div>
  );
}
