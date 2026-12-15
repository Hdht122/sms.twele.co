import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Fingerprint,
  Loader2,
  Plus,
  Smartphone,
  Trash2,
} from 'lucide-react';
import {
  fetchRegisteredPasskeys,
  formatBiometricError,
  isPlatformBiometricsAvailable,
  registerBiometricPasskey,
  removeRegisteredPasskey,
  type RegisteredPasskey,
} from '../lib/webauthnClient';

interface BiometricPasskeyCardProps {
  onToast?: (msg: string) => void;
  compact?: boolean;
}

function formatShortDate(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Recently';
  return dt.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function BiometricPasskeyCard({
  onToast,
  compact = false,
}: BiometricPasskeyCardProps) {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [passkeys, setPasskeys] = useState<RegisteredPasskey[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [isEnrolling, setIsEnrolling] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadPasskeys = useCallback(async () => {
    setIsLoadingList(true);
    try {
      const res = await fetchRegisteredPasskeys();
      setPasskeys(res.passkeys);
    } catch {
      // Keep current list if network check fails silently
    } finally {
      setIsLoadingList(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void isPlatformBiometricsAvailable().then((isAvailable) => {
      if (!active) return;
      setSupported(isAvailable);
      if (isAvailable) {
        void loadPasskeys();
      } else {
        setIsLoadingList(false);
      }
    });
    return () => {
      active = false;
    };
  }, [loadPasskeys]);

  const handleEnableBiometrics = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setIsEnrolling(true);
    try {
      const res = await registerBiometricPasskey();
      setPasskeys((prev) => [
        res.passkey,
        ...prev.filter((item) => item.credentialId !== res.passkey.credentialId),
      ]);
      setStatusMessage(res.message);
      onToast?.(res.message);
    } catch (err) {
      const friendly = formatBiometricError(err, 'register');
      setErrorMessage(friendly);
    } finally {
      setIsEnrolling(false);
    }
  };

  const handleRemovePasskey = async (credentialId: string, deviceName: string) => {
    setErrorMessage(null);
    setStatusMessage(null);
    setRemovingId(credentialId);
    try {
      await removeRegisteredPasskey(credentialId);
      setPasskeys((prev) => prev.filter((item) => item.credentialId !== credentialId));
      const msg = `Removed ${deviceName} from Biometric Sign-In`;
      setStatusMessage(msg);
      onToast?.(msg);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to remove this biometric device right now.'
      );
    } finally {
      setRemovingId(null);
    }
  };

  // Only show when platform biometrics (Face ID, Touch ID, Fingerprint, Windows Hello) are supported
  if (supported !== true) {
    return null;
  }

  if (compact) {
    return (
      <div className="pt-2.5 border-t border-slate-100 space-y-2.5">
        <div className="flex items-start gap-2.5">
          <span className="w-8 h-8 rounded-xl bg-purple-50 text-[#6D28D9] flex items-center justify-center shrink-0">
            <Fingerprint className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-slate-900">Biometric Sign-In</div>
            <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
              Use Face ID, Touch ID, or your device fingerprint to sign in quickly and securely.
            </p>
          </div>
        </div>

        {isLoadingList ? (
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <Loader2 className="w-3 h-3 animate-spin" />
            <span>Checking registered devices...</span>
          </div>
        ) : passkeys.length > 0 ? (
          <div className="space-y-1.5">
            {passkeys.map((pk) => (
              <div
                key={pk.credentialId}
                className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-slate-50 border border-slate-200/70"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-slate-800 truncate">
                    Registered Device: {pk.deviceName}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    Last used {formatShortDate(pk.lastUsedAt)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={removingId === pk.credentialId}
                  onClick={() => void handleRemovePasskey(pk.credentialId, pk.deviceName)}
                  className="px-2 py-1 rounded-lg bg-white hover:bg-rose-50 border border-slate-200 text-[11px] font-bold text-rose-600 cursor-pointer disabled:opacity-60 shrink-0"
                >
                  {removingId === pk.credentialId ? '...' : 'Remove'}
                </button>
              </div>
            ))}
            <button
              type="button"
              disabled={isEnrolling}
              onClick={() => void handleEnableBiometrics()}
              className="w-full h-8 rounded-xl bg-purple-50 hover:bg-purple-100 text-[#6D28D9] text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {isEnrolling ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              <span>{isEnrolling ? 'Waiting for Biometrics...' : 'Add This Device'}</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={isEnrolling}
            onClick={() => void handleEnableBiometrics()}
            className="w-full h-9 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {isEnrolling ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Fingerprint className="w-3.5 h-3.5" />
            )}
            <span>{isEnrolling ? 'Enabling...' : 'Enable Face ID / Touch ID'}</span>
          </button>
        )}

        {statusMessage && (
          <div className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 rounded-xl px-2.5 py-1.5">
            {statusMessage}
          </div>
        )}
        {errorMessage && (
          <div className="text-[11px] font-medium text-rose-700 bg-rose-50 border border-rose-200/80 rounded-xl px-2.5 py-1.5">
            {errorMessage}
          </div>
        )}
      </div>
    );
  }

  return (
    <section className="bg-white border border-slate-100 shadow-sm rounded-3xl p-5 space-y-4">
      <div className="flex items-start gap-3.5">
        <div className="w-11 h-11 rounded-2xl bg-purple-50 border border-purple-100 text-[#7C3AED] flex items-center justify-center shrink-0">
          <Fingerprint className="w-5 h-5" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <h2 className="text-sm font-bold text-slate-900 font-display">Biometric Sign-In</h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            Use Face ID, Touch ID, or your device fingerprint to sign in quickly and securely.
          </p>
        </div>
      </div>

      {isLoadingList ? (
        <div className="flex items-center gap-2 text-xs text-slate-500 py-1">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#7C3AED]" />
          <span>Checking registered biometric devices...</span>
        </div>
      ) : passkeys.length > 0 ? (
        <div className="space-y-2.5">
          {passkeys.map((pk) => (
            <div
              key={pk.credentialId}
              className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-2xl bg-slate-50 border border-slate-200/80"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate">
                    Registered Device: {pk.deviceName}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Added {formatShortDate(pk.createdAt)} · Last used {formatShortDate(pk.lastUsedAt)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={removingId === pk.credentialId}
                onClick={() => void handleRemovePasskey(pk.credentialId, pk.deviceName)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-200 text-xs font-semibold text-rose-600 cursor-pointer disabled:opacity-60 shrink-0 transition-colors"
              >
                {removingId === pk.credentialId ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>Remove</span>
              </button>
            </div>
          ))}

          <button
            type="button"
            disabled={isEnrolling}
            onClick={() => void handleEnableBiometrics()}
            className="w-full min-h-[42px] py-2.5 px-4 rounded-xl bg-purple-50 hover:bg-purple-100 border border-purple-200/80 text-[#6D28D9] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
          >
            {isEnrolling ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Waiting for Biometrics...</span>
              </>
            ) : (
              <>
                <Plus className="w-4 h-4" />
                <span>Enable on Another Device</span>
              </>
            )}
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={isEnrolling}
          onClick={() => void handleEnableBiometrics()}
          className="w-full min-h-[44px] py-3 px-4 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 disabled:opacity-60 text-white text-xs font-bold shadow-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-opacity"
        >
          {isEnrolling ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Setting up Biometrics...</span>
            </>
          ) : (
            <>
              <Fingerprint className="w-4 h-4" />
              <span>Enable Face ID / Touch ID</span>
            </>
          )}
        </button>
      )}

      {statusMessage && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700 leading-relaxed">
          {errorMessage}
        </div>
      )}
    </section>
  );
}
