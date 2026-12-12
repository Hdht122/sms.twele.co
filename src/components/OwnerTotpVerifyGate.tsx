import { useCallback, useEffect, useRef, useState } from 'react';
import { signInWithCustomToken, type User } from 'firebase/auth';
import { KeyRound, Loader2, LogOut, ShieldCheck, Smartphone } from 'lucide-react';
import { auth } from '../firebase';
import { AppBackground } from './AppBackground';
import { OwnerTotpSetupModal } from './OwnerTotpSetupModal';

interface OwnerTotpVerifyGateProps {
  user: User;
  onVerified: () => Promise<void> | void;
  onSignOut: () => Promise<void> | void;
}

export function OwnerTotpVerifyGate({
  user,
  onVerified,
  onSignOut,
}: OwnerTotpVerifyGateProps) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [totpEnabled, setTotpEnabled] = useState<boolean>(false);
  const [adminReady, setAdminReady] = useState<boolean>(true);
  const [remainingBackupCodes, setRemainingBackupCodes] = useState<number>(0);

  const [useBackupMode, setUseBackupMode] = useState(false);
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [backupInput, setBackupInput] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([null, null, null, null, null, null]);

  useEffect(() => {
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
        if (data.sessionTotpVerified) {
          await onVerified();
          return;
        }
        setAdminReady(data.adminReady !== false);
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
  }, [user, onVerified]);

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

  if (statusLoading) {
    return (
      <div className="relative min-h-screen w-full flex items-center justify-center px-6 bg-[#0E0A1F]">
        <AppBackground />
        <div className="relative z-10 flex flex-col items-center gap-4 text-white">
          <Loader2 className="w-8 h-8 text-[#A855F7] animate-spin" />
          <p className="text-xs font-semibold text-purple-200">
            Checking Owner Authenticator security...
          </p>
        </div>
      </div>
    );
  }

  if (!adminReady) {
    return (
      <div className="relative min-h-screen w-full flex items-center justify-center px-4 py-8 bg-[#0E0A1F]">
        <AppBackground />
        <div className="relative z-10 w-full max-w-md bg-[#16102B] border border-purple-500/30 rounded-3xl p-6 text-white space-y-4 shadow-2xl">
          <div className="text-center space-y-2">
            <ShieldCheck className="w-10 h-10 text-[#E11D74] mx-auto" />
            <h2 className="text-lg font-bold font-display">Owner Security Server Pending</h2>
            <p className="text-xs text-purple-200/80 leading-relaxed">
              Owner TOTP security requires <code className="text-pink-300">FIREBASE_SERVICE_ACCOUNT</code>{' '}
              configured on the server (already active on production Render).
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="w-full py-3 rounded-2xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  // Mandatory first-time enrollment modal when Owner has not enrolled TOTP yet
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
    <div className="relative min-h-screen w-full max-w-full overflow-x-hidden flex flex-col justify-center px-4 py-8 bg-[#0E0A1F]">
      <AppBackground />
      <div className="relative z-10 w-full max-w-md mx-auto bg-[#16102B] border border-purple-500/30 rounded-3xl p-6 shadow-2xl shadow-purple-950/50 text-white space-y-5">
        <div className="text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#7C3AED] to-[#E11D74] shadow-lg shadow-purple-600/30 mx-auto flex items-center justify-center">
            {useBackupMode ? (
              <KeyRound className="w-7 h-7 text-white" />
            ) : (
              <Smartphone className="w-7 h-7 text-white" />
            )}
          </div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-purple-500/20 border border-purple-400/30 text-[11px] font-bold text-purple-200">
            <span>Owner 2FA · Authenticator Required</span>
          </div>
          <h1 className="text-xl font-bold font-display tracking-tight">
            {useBackupMode ? 'Enter Backup Recovery Code' : 'Authenticator Verification'}
          </h1>
          <p className="text-xs text-purple-200/80 leading-relaxed">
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
                className="block text-xs font-semibold text-purple-100"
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
                className="w-full px-4 py-3.5 rounded-2xl bg-white/10 border border-purple-400/35 focus:border-[#E11D74] focus:ring-2 focus:ring-pink-500/30 text-center font-mono text-lg tracking-widest text-white placeholder:text-purple-300/40 outline-none"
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
                  className="w-11 h-14 rounded-xl border border-purple-400/35 focus:border-[#E11D74] focus:ring-2 focus:ring-pink-500/30 bg-white/10 text-center text-xl font-mono font-bold text-white outline-none transition-all disabled:opacity-50"
                />
              ))}
            </div>
          )}

          {errorMessage && (
            <div className="rounded-xl bg-red-500/15 border border-red-400/40 px-3.5 py-2.5 text-xs text-red-200 leading-relaxed break-words">
              {errorMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={
              isVerifying ||
              (useBackupMode ? backupInput.trim().length < 8 : digits.join('').length !== 6)
            }
            className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 disabled:opacity-50 text-white text-sm font-bold shadow-lg shadow-pink-600/25 flex items-center justify-center gap-2 cursor-pointer transition-opacity"
          >
            {isVerifying ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Verifying...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                <span>Verify &amp; Unlock Owner Dashboard</span>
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
              className="font-semibold text-[#F472B6] hover:text-pink-300 cursor-pointer"
            >
              {useBackupMode
                ? 'Use 6-digit Authenticator code instead'
                : 'Lost your device? Use a Backup Recovery Code'}
            </button>
          </div>
        </form>

        <div className="pt-3 border-t border-white/10 flex justify-center">
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-200/75 hover:text-white cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out / Switch account</span>
          </button>
        </div>
      </div>
    </div>
  );
}
