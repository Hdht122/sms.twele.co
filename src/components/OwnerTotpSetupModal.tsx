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
    <div className="relative w-full max-w-md mx-auto bg-white/95 backdrop-blur-md border border-purple-100 rounded-3xl p-6 sm:p-7 shadow-xl shadow-purple-500/10 text-slate-900 space-y-5">
      {!isMandatory && onClose && step !== 'backup_codes' && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close authenticator setup"
          className="absolute top-4 right-4 p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      )}

      {/* Header */}
      <div className="text-center space-y-2">
        <div className="w-12 h-12 rounded-xl bg-[#5b11ed]/10 text-[#5b11ed] mx-auto flex items-center justify-center">
          {step === 'backup_codes' ? (
            <KeyRound className="w-6 h-6" />
          ) : (
            <ShieldCheck className="w-6 h-6" />
          )}
        </div>
        <p className="text-xs font-semibold text-[#5b11ed]">
          Owner Security · RFC 6238 TOTP
        </p>
        <h2 className="text-xl font-bold font-display tracking-tight text-slate-900">
          {step === 'backup_codes'
            ? 'Save Your 8 Backup Recovery Codes'
            : 'Set Up Owner Authenticator'}
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          {step === 'backup_codes'
            ? 'Each recovery code can be used once if you lose access to your Authenticator app. These codes will not be shown again.'
            : 'Scan the QR code with Google Authenticator or Microsoft Authenticator, then enter the 6-digit code to activate.'}
        </p>
      </div>

      {step === 'loading' && (
        <div className="py-10 flex flex-col items-center justify-center gap-3 text-center">
          <Loader2 className="w-7 h-7 text-[#5b11ed] animate-spin" />
          <p className="text-xs text-slate-600">Generating TOTP secret &amp; QR code...</p>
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
              <div className="bg-white border border-slate-200 rounded-xl p-3 w-fit mx-auto">
                <img
                  src={qrCodeDataUrl}
                  alt="TweleSMS Owner Authenticator QR Code"
                  className="w-44 h-44 block"
                />
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-600">
                  <span className="inline-flex items-center gap-1 font-semibold">
                    <Smartphone className="w-3.5 h-3.5 text-[#5b11ed]" />
                    <span>Manual Setup Key</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyManualSecret()}
                    className="inline-flex items-center gap-1 text-[#5b11ed] hover:text-[#490bc4] font-semibold cursor-pointer"
                  >
                    {copiedSecret ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedSecret ? 'Copied' : 'Copy Key'}</span>
                  </button>
                </div>
                <div className="font-mono text-xs tracking-wider text-slate-900 bg-white border border-slate-200 rounded-lg px-3 py-2 break-all select-all text-center">
                  {manualSecret}
                </div>
              </div>
            </div>
          ) : (
            <div className="py-4 text-center">
              <button
                type="button"
                onClick={() => void initSetup()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry QR Generation</span>
              </button>
            </div>
          )}

          {/* 6-Digit Verification Boxes */}
          <div className="space-y-2">
            <label className="block text-center text-xs font-semibold text-slate-700">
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
                  className="w-11 h-14 rounded-xl border border-slate-300 focus:border-[#5b11ed] focus:ring-2 focus:ring-[#5b11ed]/20 bg-white text-center text-xl font-mono font-bold text-slate-900 outline-none transition-colors disabled:opacity-50"
                />
              ))}
            </div>
          </div>

          {errorMessage && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 leading-relaxed break-words">
              {errorMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting || digits.join('').length !== 6}
            className="w-full min-h-[46px] py-3 px-4 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 disabled:opacity-50 text-white text-sm font-bold shadow-md shadow-pink-500/20 flex items-center justify-center gap-2 cursor-pointer transition-opacity"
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
            <div className="pt-3 border-t border-slate-200 flex justify-center">
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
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
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Owner Authenticator is active. Store these 8 single-use recovery codes safely.</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {backupCodes.map((code, idx) => (
              <div
                key={idx}
                className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-center font-mono text-sm font-bold tracking-wider text-slate-900 select-all"
              >
                {code}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => void copyAllBackupCodes()}
              className="min-h-[40px] py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copiedBackups ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedBackups ? 'Copied All' : 'Copy All 8'}</span>
            </button>
            <button
              type="button"
              onClick={downloadBackupCodes}
              className="min-h-[40px] py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download .txt</span>
            </button>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={savedConfirmed}
              onChange={(e) => setSavedConfirmed(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-slate-300 accent-[#5b11ed]"
            />
            <span>I have saved my 8 single-use backup recovery codes in a safe place.</span>
          </label>

          <button
            type="button"
            disabled={!savedConfirmed}
            onClick={() => void onComplete()}
            className="w-full min-h-[46px] py-3 px-4 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 disabled:opacity-45 text-white text-sm font-bold shadow-md shadow-pink-500/20 cursor-pointer transition-opacity"
          >
            Open Owner Admin Dashboard
          </button>
        </div>
      )}
    </div>
  );

  if (!isMandatory) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
        {cardBody}
      </div>
    );
  }

  if (step === 'loading') {
    return (
      <div
        className="relative min-h-screen w-full flex items-center justify-center px-6"
        role="status"
        aria-label="Loading Twele SMS"
      >
        <AppBackground />
        <div className="relative z-10 flex flex-col items-center gap-5">
          <div className="w-24 h-24 rounded-3xl overflow-hidden bg-[#5B21B6] shadow-xl shadow-purple-500/25">
            <img
              src="/assets/aistudio/IMG_6170_bc7a24d5.jpeg"
              alt="Twele SMS logo"
              className="w-full h-full object-cover object-[50%_46%] scale-[1.08]"
            />
          </div>
          <div
            aria-hidden="true"
            className="w-8 h-8 rounded-full border-[3px] border-purple-200 border-t-[#7C3AED] animate-spin"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen w-full max-w-full overflow-x-hidden flex flex-col justify-center px-4 py-10">
      <AppBackground />
      <div className="relative z-10 w-full">{cardBody}</div>
    </div>
  );
}
