import { useCallback, useEffect, useRef, useState } from 'react';
import { signInWithCustomToken, type User } from 'firebase/auth';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import { AppBackground } from './AppBackground';

interface OwnerTotpSetupModalProps {
  user: User;
  isMandatory?: boolean;
  onComplete: () => Promise<void> | void;
  onClose?: () => void;
  onSignOut?: () => Promise<void> | void;
}

export function OwnerTotpSetupModal({
  user,
  isMandatory = false,
  onComplete,
  onClose,
  onSignOut,
}: OwnerTotpSetupModalProps) {
  const [step, setStep] = useState<'loading' | 'scan' | 'backup_codes'>('loading');
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>('');
  const [manualSecret, setManualSecret] = useState<string>('');
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedBackups, setCopiedBackups] = useState(false);
  const [savedConfirmed, setSavedConfirmed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([null, null, null, null, null, null]);
  const initializedRef = useRef(false);

  const initSetup = useCallback(async () => {
    setStep('loading');
    setErrorMessage(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/auth/owner/setup-totp', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'init' }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        qrCodeDataUrl?: string;
        manualSecret?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.qrCodeDataUrl || !data.manualSecret) {
        setErrorMessage(data.error || 'Unable to generate Authenticator QR code right now.');
        setStep('scan');
        return;
      }
      setQrCodeDataUrl(data.qrCodeDataUrl);
      setManualSecret(data.manualSecret);
      setDigits(['', '', '', '', '', '']);
      setStep('scan');
      window.setTimeout(() => inputRefs.current[0]?.focus(), 80);
    } catch {
      setErrorMessage('Network error while preparing Authenticator setup.');
      setStep('scan');
    }
  }, [user]);

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    void initSetup();
  }, [initSetup]);

  const handleConfirmCode = useCallback(
    async (overrideCode?: string) => {
      const code = (overrideCode ?? digits.join('')).trim();
      if (!/^\d{6}$/.test(code)) {
        setErrorMessage('Enter the 6-digit code shown in Google or Microsoft Authenticator.');
        return;
      }

      setIsSubmitting(true);
      setErrorMessage(null);
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/auth/owner/setup-totp', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ action: 'confirm', code }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          backupCodes?: string[];
          customToken?: string;
          error?: string;
        };

        if (!res.ok || !data.ok || !Array.isArray(data.backupCodes) || !data.customToken) {
          setErrorMessage(data.error || 'Invalid 6-digit code. Please check your Authenticator app.');
          return;
        }

        // Upgrade current session with TOTP-verified Owner custom token
        await signInWithCustomToken(auth, data.customToken);
        setBackupCodes(data.backupCodes);
        setStep('backup_codes');
      } catch {
        setErrorMessage('Unable to activate Authenticator right now. Please try again.');
      } finally {
        setIsSubmitting(false);
      }
    },
    [digits, user]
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
      if (joined.length === 6 && !isSubmitting) {
        void handleConfirmCode(joined);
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
      if (joined.length === 6 && !isSubmitting) {
        void handleConfirmCode(joined);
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
    if (pasted.length === 6 && !isSubmitting) {
      void handleConfirmCode(pasted);
    }
  };

  const copyManualSecret = async () => {
    if (!manualSecret) return;
    try {
      await navigator.clipboard.writeText(manualSecret);
      setCopiedSecret(true);
      window.setTimeout(() => setCopiedSecret(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const copyAllBackupCodes = async () => {
    if (backupCodes.length === 0) return;
    const content = [
      'TweleSMS Owner Single-Use Backup Recovery Codes',
      `Account: ${user.email || 'mickelectrical22@gmail.com'}`,
      `Generated: ${new Date().toISOString()}`,
      '',
      ...backupCodes.map((c, idx) => `${idx + 1}. ${c}`),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(content);
      setCopiedBackups(true);
      setSavedConfirmed(true);
      window.setTimeout(() => setCopiedBackups(false), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const downloadBackupCodes = () => {
    if (backupCodes.length === 0) return;
    const content = [
      'TweleSMS Owner Single-Use Backup Recovery Codes',
      `Account: ${user.email || 'mickelectrical22@gmail.com'}`,
      `Generated: ${new Date().toISOString()}`,
      'Keep these codes in a safe offline location. Each code can only be used once.',
      '',
      ...backupCodes.map((c, idx) => `${idx + 1}. ${c}`),
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'twelesms-owner-backup-codes.txt';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setSavedConfirmed(true);
  };

  const cardBody = (
    <div className="relative w-full max-w-md mx-auto bg-[#16102B] border border-purple-500/30 rounded-3xl p-6 shadow-2xl shadow-purple-950/50 text-white space-y-5">
      {!isMandatory && onClose && step !== 'backup_codes' && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close authenticator setup"
          className="absolute top-4 right-4 p-2 rounded-xl text-purple-200/70 hover:text-white hover:bg-white/10 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      )}

      {/* Header */}
      <div className="text-center space-y-2">
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#7C3AED] to-[#E11D74] shadow-lg shadow-purple-600/30 mx-auto flex items-center justify-center">
          {step === 'backup_codes' ? (
            <KeyRound className="w-7 h-7 text-white" />
          ) : (
            <ShieldCheck className="w-7 h-7 text-white" />
          )}
        </div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-purple-500/20 border border-purple-400/30 text-[11px] font-bold text-purple-200">
          <span>Owner Security · RFC 6238 TOTP</span>
        </div>
        <h2 className="text-xl font-bold font-display tracking-tight text-white">
          {step === 'backup_codes'
            ? 'Save Your 8 Backup Recovery Codes'
            : 'Set Up Owner Authenticator'}
        </h2>
        <p className="text-xs text-purple-200/80 leading-relaxed">
          {step === 'backup_codes'
            ? 'Each recovery code can be used once if you lose access to your Authenticator app. These codes will not be shown again.'
            : 'Scan the QR code below with Google Authenticator or Microsoft Authenticator, then enter the 6-digit code to activate.'}
        </p>
      </div>

      {step === 'loading' && (
        <div className="py-10 flex flex-col items-center justify-center gap-3 text-center">
          <Loader2 className="w-8 h-8 text-[#A855F7] animate-spin" />
          <p className="text-xs text-purple-200">Generating encrypted TOTP secret &amp; QR code...</p>
        </div>
      )}

      {step === 'scan' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleConfirmCode();
          }}
          className="space-y-4"
        >
          {qrCodeDataUrl ? (
            <div className="space-y-3">
              {/* White QR contrast frame */}
              <div className="bg-white rounded-2xl p-3.5 w-fit mx-auto shadow-lg">
                <img
                  src={qrCodeDataUrl}
                  alt="TweleSMS Owner Authenticator QR Code"
                  className="w-44 h-44 block"
                />
              </div>

              {/* Manual Secret Copy Box */}
              <div className="rounded-2xl bg-white/5 border border-purple-400/25 p-3 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-purple-200/80">
                  <span className="inline-flex items-center gap-1 font-semibold">
                    <Smartphone className="w-3.5 h-3.5 text-[#F472B6]" />
                    <span>Manual Setup Key</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyManualSecret()}
                    className="inline-flex items-center gap-1 text-[#F472B6] hover:text-pink-300 font-bold cursor-pointer"
                  >
                    {copiedSecret ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedSecret ? 'Copied' : 'Copy Key'}</span>
                  </button>
                </div>
                <div className="font-mono text-xs tracking-wider text-white bg-black/30 rounded-xl px-3 py-2 break-all select-all text-center">
                  {manualSecret}
                </div>
              </div>
            </div>
          ) : (
            <div className="py-4 text-center">
              <button
                type="button"
                onClick={() => void initSetup()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry QR Generation</span>
              </button>
            </div>
          )}

          {/* 6-Digit Verification Boxes */}
          <div className="space-y-2">
            <label className="block text-center text-xs font-semibold text-purple-100">
              Enter the 6-digit code from your Authenticator app
            </label>
            <div className="flex items-center justify-center gap-2">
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
                  disabled={isSubmitting}
                  onChange={(e) => handleDigitChange(idx, e.target.value)}
                  onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                  onPaste={handlePaste}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-11 h-14 rounded-xl border border-purple-400/35 focus:border-[#E11D74] focus:ring-2 focus:ring-pink-500/30 bg-white/10 text-center text-xl font-mono font-bold text-white outline-none transition-all disabled:opacity-50"
                />
              ))}
            </div>
          </div>

          {errorMessage && (
            <div className="rounded-xl bg-red-500/15 border border-red-400/40 px-3.5 py-2.5 text-xs text-red-200 leading-relaxed break-words">
              {errorMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting || digits.join('').length !== 6}
            className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 disabled:opacity-50 text-white text-sm font-bold shadow-lg shadow-pink-600/25 flex items-center justify-center gap-2 cursor-pointer transition-opacity"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Activating Authenticator...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                <span>Verify &amp; Activate Authenticator</span>
              </>
            )}
          </button>

          {isMandatory && onSignOut && (
            <div className="pt-2 border-t border-white/10 flex justify-center">
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-200/75 hover:text-white cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          )}
        </form>
      )}

      {step === 'backup_codes' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/30 px-3.5 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Owner Authenticator is now active! Store these 8 recovery codes safely.</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {backupCodes.map((code, idx) => (
              <div
                key={idx}
                className="rounded-xl bg-black/40 border border-purple-400/25 px-3 py-2 text-center font-mono text-sm font-bold tracking-wider text-purple-100 select-all"
              >
                {code}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => void copyAllBackupCodes()}
              className="py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copiedBackups ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedBackups ? 'Copied All' : 'Copy All 8'}</span>
            </button>
            <button
              type="button"
              onClick={downloadBackupCodes}
              className="py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download .txt</span>
            </button>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-purple-100/90 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={savedConfirmed}
              onChange={(e) => setSavedConfirmed(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-purple-400/40 accent-[#E11D74]"
            />
            <span>I have saved my 8 single-use backup recovery codes in a safe place.</span>
          </label>

          <button
            type="button"
            disabled={!savedConfirmed}
            onClick={() => void onComplete()}
            className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 disabled:opacity-45 text-white text-sm font-bold shadow-lg shadow-pink-600/25 cursor-pointer transition-opacity"
          >
            Open Owner Admin Dashboard
          </button>
        </div>
      )}
    </div>
  );

  if (!isMandatory) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
        {cardBody}
      </div>
    );
  }

  return (
    <div className="relative min-h-screen w-full max-w-full overflow-x-hidden flex flex-col justify-center px-4 py-8 bg-[#0E0A1F]">
      <AppBackground />
      <div className="relative z-10 w-full">{cardBody}</div>
    </div>
  );
}
