import { useCallback, useEffect, useState } from 'react';
import { Loader2, ScanFace } from 'lucide-react';
import { auth } from '../firebase';
import {
  BIOMETRIC_PROFILE_UPDATED_EVENT,
  clearLocalBiometricProfile,
  detectClientDeviceLabel,
  fetchRegisteredPasskeys,
  formatBiometricError,
  isBiometricPreviouslyRegisteredError,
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
  username?: string;
  email?: string;
  role?: 'user' | 'staff' | 'owner';
  onToast?: (msg: string) => void;
  compact?: boolean;
}

export function BiometricPasskeyCard({
  displayName,
  username,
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
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const currentUser = auth.currentUser;
  const activeUid = currentUser?.uid || '';
  const activeEmail = (email || currentUser?.email || '').trim().toLowerCase();

  const persistLocalEnrollment = useCallback(
    (passkey: RegisteredPasskey) => {
      const uid = auth.currentUser?.uid || activeUid;
      const resolvedEmail = (email || auth.currentUser?.email || activeEmail).trim().toLowerCase();
      if (!uid || !resolvedEmail) return;
      const resolvedName = (
        displayName ||
        auth.currentUser?.displayName ||
        resolvedEmail.split('@')[0] ||
        'User'
      ).trim();
      const cleanUsername = (username || '').trim().replace(/^@+/, '');
      const nextLocal: LocalBiometricProfile = {
        uid,
        displayName: resolvedName,
        ...(cleanUsername ? { username: cleanUsername } : {}),
        email: resolvedEmail,
        role,
        credentialId: passkey.credentialId,
        deviceName: passkey.deviceName || detectClientDeviceLabel(),
        enrolledAt: passkey.createdAt || new Date().toISOString(),
      };
      saveLocalBiometricProfile(nextLocal);
      setLocalProfile(nextLocal);
    },
    [activeEmail, activeUid, displayName, email, role, username]
  );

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

  // Keep multiple BiometricPasskeyCard instances (e.g. header dropdown & Login Settings) in sync
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleSync = () => {
      const latest = loadLocalBiometricProfile();
      setLocalProfile(latest);
      setErrorMessage(null);
      if (latest && activeUid && latest.uid === activeUid) {
        setPasskeys((prev) =>
          prev.some((item) => item.credentialId === latest.credentialId)
            ? prev
            : [
                {
                  credentialId: latest.credentialId,
                  deviceName: latest.deviceName,
                  transports: ['internal'],
                  createdAt: latest.enrolledAt,
                  lastUsedAt: latest.enrolledAt,
                },
                ...prev,
              ]
        );
      }
    };
    window.addEventListener(BIOMETRIC_PROFILE_UPDATED_EVENT, handleSync);
    return () => {
      window.removeEventListener(BIOMETRIC_PROFILE_UPDATED_EVENT, handleSync);
    };
  }, [activeUid]);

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
    setIsToggling(true);

    try {
      if (!isEnabledOnThisDevice) {
        // Toggle ON -> trigger native WebAuthn passkey registration immediately
        try {
          const res = await registerBiometricPasskey();
          setPasskeys((prev) => [
            res.passkey,
            ...prev.filter((item) => item.credentialId !== res.passkey.credentialId),
          ]);
          persistLocalEnrollment(res.passkey);
          onToast?.('Face ID / Biometrics login enabled.');
        } catch (regErr) {
          // If the device / iCloud Keychain already holds a registered passkey for this account,
          // verify against the server's passkey list and re-enable Face ID smoothly on this device.
          if (isBiometricPreviouslyRegisteredError(regErr)) {
            const fresh = await fetchRegisteredPasskeys();
            setServerConfigured(fresh.configured);
            setPasskeys(fresh.passkeys);

            if (fresh.passkeys.length > 0) {
              const clientLabel = detectClientDeviceLabel();
              const matchedPasskey =
                fresh.passkeys.find((item) => item.deviceName === clientLabel) || fresh.passkeys[0];
              persistLocalEnrollment(matchedPasskey);
              setErrorMessage(null);
              onToast?.('Face ID / Biometrics login enabled for this device.');
              return;
            }

            // Rare race: server passkey was removed elsewhere; retry fresh registration once
            const retryRes = await registerBiometricPasskey();
            setPasskeys((prev) => [
              retryRes.passkey,
              ...prev.filter((item) => item.credentialId !== retryRes.passkey.credentialId),
            ]);
            persistLocalEnrollment(retryRes.passkey);
            onToast?.('Face ID / Biometrics login enabled.');
            return;
          }
          throw regErr;
        }
      } else {
        // Toggle OFF -> remove this device's passkey and clear local unlock profile
        const targetCredId = localProfile?.credentialId;
        if (targetCredId) {
          await removeRegisteredPasskey(targetCredId);
          setPasskeys((prev) => prev.filter((item) => item.credentialId !== targetCredId));
        }
        clearLocalBiometricProfile();
        setLocalProfile(null);

        onToast?.('Face ID / Biometrics login turned off.');
      }
    } catch (err) {
      const friendly = formatBiometricError(err, 'register');
      setErrorMessage(friendly);
    } finally {
      setIsToggling(false);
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

  const compactSubtitle =
    supported === false
      ? 'Not supported in this browser'
      : !serverConfigured
        ? 'Temporarily unavailable — use email & password'
        : isEnabledOnThisDevice
          ? 'Active on this device'
          : '1-tap unlock when you return';

  const fullSubtitle =
    supported === false
      ? 'Open sms.twele.co directly on a Face ID, Touch ID, Fingerprint, or Windows Hello device to enable.'
      : !serverConfigured
        ? 'Biometric sign-in is temporarily unavailable right now. Please sign in with your email and password.'
        : isToggling
          ? 'Waiting for your device biometric confirmation...'
          : isEnabledOnThisDevice
            ? 'Active — unlock your account with Face ID / Biometrics on your next visit.'
            : 'Turn on to register this device and unlock your account on your next visit.';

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
              {compactSubtitle && (
                <div className="text-[11px] text-slate-500 leading-snug">{compactSubtitle}</div>
              )}
            </div>
          </div>
          {renderSwitch()}
        </div>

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
      <div className="flex items-center justify-between gap-4 pt-3 border-t border-slate-100">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-purple-50 text-[#7C3AED] flex items-center justify-center shrink-0">
            <ScanFace className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 leading-snug">
              Log in with Face ID / Biometrics
            </div>
            {fullSubtitle && (
              <p className="text-xs text-slate-500 leading-relaxed mt-0.5">{fullSubtitle}</p>
            )}
          </div>
        </div>
        <div className="min-h-[44px] min-w-[48px] flex items-center justify-end shrink-0">
          {renderSwitch()}
        </div>
      </div>

      {errorMessage && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 leading-relaxed">
          {errorMessage}
        </div>
      )}
    </section>
  );
}
