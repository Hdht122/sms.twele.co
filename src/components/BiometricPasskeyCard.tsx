import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  ScanFace,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  clearLocalBiometricProfile,
  detectClientDeviceLabel,
  fetchRegisteredPasskeys,
  formatBiometricError,
  isPlatformBiometricsAvailable,
  loadLocalBiometricProfile,
  registerBiometricPasskey,
  removeRegisteredPasskey,
  saveLocalBiometricProfile,
  type LocalBiometricProfile,
  type RegisteredPasskey,
} from '../lib/webauthnClient';

export interface BiometricPasskeyCardProps {
  displayName?: string;
  email?: string;
  role?: 'user' | 'staff' | 'owner';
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
  displayName,
  email,
  role = 'user',
  onToast,
  compact = false,
}: BiometricPasskeyCardProps) {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [passkeys, setPasskeys] = useState<RegisteredPasskey[]>([]);
  const [localProfile, setLocalProfile] = useState<LocalBiometricProfile | null>(() =>
    loadLocalBiometricProfile()
  );
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [serverConfigured, setServerConfigured] = useState(true);
  const [isToggling, setIsToggling] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const currentUser = auth.currentUser;
  const activeUid = currentUser?.uid || '';
  const activeEmail = (email || currentUser?.email || '').trim().toLowerCase();
  const activeDisplayName = (
    displayName ||
    currentUser?.displayName ||
    activeEmail.split('@')[0] ||
    'User'
  ).trim();

  const loadPasskeys = useCallback(async () => {
    setIsLoadingList(true);
    try {
      const res = await fetchRegisteredPasskeys();
      setServerConfigured(res.configured);
      setPasskeys(res.passkeys);

      const savedLocal = loadLocalBiometricProfile();
      if (savedLocal && activeUid && savedLocal.uid === activeUid) {
        const stillExists = res.passkeys.some(
          (item) => item.credentialId === savedLocal.credentialId
        );
        if (!stillExists) {
          clearLocalBiometricProfile();
          setLocalProfile(null);
        } else {
          setLocalProfile(savedLocal);
        }
      } else {
        setLocalProfile(savedLocal);
      }
    } catch {
      // Keep current local state if network check fails silently
    } finally {
      setIsLoadingList(false);
    }
  }, [activeUid]);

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

  const isEnabledOnThisDevice = Boolean(
    localProfile &&
      activeUid &&
      localProfile.uid === activeUid &&
      (isLoadingList ||
        passkeys.some((item) => item.credentialId === localProfile.credentialId))
  );

  const handleToggleBiometrics = async () => {
    if (isToggling || supported !== true || !serverConfigured) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setIsToggling(true);

    try {
      if (!isEnabledOnThisDevice) {
        // Toggle ON -> trigger native WebAuthn passkey registration immediately
        const res = await registerBiometricPasskey();
        setPasskeys((prev) => [
          res.passkey,
          ...prev.filter((item) => item.credentialId !== res.passkey.credentialId),
        ]);

        if (activeUid && activeEmail) {
          const nextLocal: LocalBiometricProfile = {
            uid: activeUid,
            displayName: activeDisplayName,
            email: activeEmail,
            role,
            credentialId: res.passkey.credentialId,
            deviceName: res.passkey.deviceName || detectClientDeviceLabel(),
            enrolledAt: res.passkey.createdAt || new Date().toISOString(),
          };
          saveLocalBiometricProfile(nextLocal);
          setLocalProfile(nextLocal);
        }

        const msg = 'Face ID / Biometrics login enabled on this device.';
        setStatusMessage(msg);
        onToast?.(msg);
      } else {
        // Toggle OFF -> remove this device's passkey and clear local unlock profile
        const targetCredId = localProfile?.credentialId;
        if (targetCredId) {
          await removeRegisteredPasskey(targetCredId);
          setPasskeys((prev) => prev.filter((item) => item.credentialId !== targetCredId));
        }
        clearLocalBiometricProfile();
        setLocalProfile(null);

        const msg = 'Face ID / Biometrics login turned off on this device.';
        setStatusMessage(msg);
        onToast?.(msg);
      }
    } catch (err) {
      const friendly = formatBiometricError(err, 'register');
      setErrorMessage(friendly);
    } finally {
      setIsToggling(false);
    }
  };

  const handleRemovePasskey = async (credentialId: string, deviceName: string) => {
    setErrorMessage(null);
    setStatusMessage(null);
    setRemovingId(credentialId);
    try {
      await removeRegisteredPasskey(credentialId);
      setPasskeys((prev) => prev.filter((item) => item.credentialId !== credentialId));
      if (localProfile?.credentialId === credentialId) {
        clearLocalBiometricProfile();
        setLocalProfile(null);
      }
      const msg = `Removed ${deviceName} from biometric login`;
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

  const toggleDisabled = supported !== true || !serverConfigured || isToggling || isLoadingList;

  const renderSwitch = () => (
    <button
      type="button"
      role="switch"
      aria-checked={isEnabledOnThisDevice}
      aria-label="Log in with Face ID / Biometrics"
      disabled={toggleDisabled}
      onClick={() => void handleToggleBiometrics()}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] focus-visible:ring-offset-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
        isEnabledOnThisDevice ? 'bg-[#7C3AED]' : 'bg-slate-200'
      }`}
    >
      <span
        className={`pointer-events-none inline-flex h-5 w-5 items-center justify-center rounded-full bg-white shadow-sm transition-transform duration-200 ${
          isEnabledOnThisDevice ? 'translate-x-6' : 'translate-x-1'
        }`}
      >
        {isToggling && <Loader2 className="w-3 h-3 animate-spin text-[#7C3AED]" />}
      </span>
    </button>
  );

  if (compact) {
    return (
      <div className="pt-3 border-t border-slate-100 space-y-2.5">
        <div className="text-[11px] font-bold text-slate-500">Login Settings</div>

        <div className="flex items-center justify-between gap-3 py-1">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-purple-50 text-[#6D28D9] flex items-center justify-center shrink-0">
              <ScanFace className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 leading-snug">
                Log in with Face ID / Biometrics
              </div>
              <div className="text-[11px] text-slate-500 leading-snug">
                {supported === false
                  ? 'Not supported in this browser'
                  : !serverConfigured
                    ? 'Temporarily unavailable — use email & password'
                    : isEnabledOnThisDevice
                      ? `Active on ${localProfile?.deviceName || detectClientDeviceLabel()}`
                      : '1-tap unlock when you return'}
              </div>
            </div>
          </div>
          {renderSwitch()}
        </div>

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
    <section className="bg-white border border-slate-200/80 shadow-sm rounded-3xl p-5 space-y-4">
      <div className="space-y-0.5">
        <h2 className="text-sm font-bold text-slate-900 font-display">Login Settings</h2>
        <p className="text-xs text-slate-500 leading-relaxed">
          Manage fast biometric sign-in for this device.
        </p>
      </div>

      {/* OPay-style Toggle Row */}
      <div className="flex items-center justify-between gap-4 py-3 border-y border-slate-100">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-purple-50 text-[#7C3AED] flex items-center justify-center shrink-0">
            <ScanFace className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 leading-snug">
              Log in with Face ID / Biometrics
            </div>
            <p className="text-xs text-slate-500 leading-relaxed mt-0.5">
              {supported === false
                ? 'Open sms.twele.co directly on a Face ID, Touch ID, Fingerprint, or Windows Hello device to enable.'
                : !serverConfigured
                  ? 'Biometric sign-in is temporarily unavailable right now. Please sign in with your email and password.'
                  : isToggling
                    ? 'Waiting for your device biometric confirmation...'
                    : isEnabledOnThisDevice
                      ? `Enabled on ${localProfile?.deviceName || detectClientDeviceLabel()} · Shows Face ID Unlock when you return`
                      : 'Turn on to register this device and unlock instantly on your next visit.'}
            </p>
          </div>
        </div>
        <div className="min-h-[44px] min-w-[48px] flex items-center justify-end shrink-0">
          {renderSwitch()}
        </div>
      </div>

      {statusMessage && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 leading-relaxed">
          {errorMessage}
        </div>
      )}

      {/* Enrolled Devices List (Hairline-separated, no nested card clutter) */}
      {supported === true && !isLoadingList && passkeys.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="text-xs font-semibold text-slate-500">Enrolled Devices</div>
          <div className="divide-y divide-slate-100">
            {passkeys.map((pk) => {
              const isThisDevice = localProfile?.credentialId === pk.credentialId;
              return (
                <div
                  key={pk.credentialId}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Smartphone className="w-4 h-4 text-slate-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {pk.deviceName}
                        {isThisDevice ? ' · This device' : ''}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Added {formatShortDate(pk.createdAt)} · Last used{' '}
                        {formatShortDate(pk.lastUsedAt)}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={removingId === pk.credentialId || isToggling}
                    onClick={() => void handleRemovePasskey(pk.credentialId, pk.deviceName)}
                    className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-60 shrink-0 transition-colors"
                  >
                    {removingId === pk.credentialId ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    <span>Remove</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
