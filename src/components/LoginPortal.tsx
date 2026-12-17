import { useCallback, useEffect, useRef, useState } from 'react';
import type { PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import {
  Mail,
  Lock,
  Loader2,
  ScanFace,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  User as UserIcon,
  KeyRound,
} from 'lucide-react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  signInWithEmailAndPassword,
  setPersistence,
} from 'firebase/auth';
import { auth } from '../firebase';
import { AuthFooter } from './AuthFooter';
import {
  clearLocalBiometricProfile,
  formatBiometricError,
  isBiometricCancellationError,
  loadLocalBiometricProfile,
  markBiometricSessionUnlocked,
  maskEmailForUnlock,
  prefetchBiometricAuthOptions,
  signInWithBiometricPasskey,
  type LocalBiometricProfile,
} from '../lib/webauthnClient';
import {
  checkUsernameAvailable,
  isValidUsername,
  normalizeUsername,
  resolveEmailFromIdentifier,
  savePendingSignupUsername,
} from '../lib/usernameAuth';
import { PasswordResetFlow } from './PasswordResetFlow';
import { AppBackground } from './AppBackground';

type PortalMode = 'signin' | 'signup';

interface LoginPortalProps {
  sessionExpiredNotice?: string | null;
  onDismissNotice?: () => void;
  biometricLockMode?: boolean;
  lockedUserEmail?: string;
  deferAutoBiometric?: boolean;
  onBiometricUnlocked?: (method: 'biometric' | 'password') => void;
}

const REMEMBER_KEY = 'twelesms_remembered_identifier_v1';
const LOCKOUT_KEY = 'twelesms_biometric_lockout_v1';
const ATTEMPTS_KEY = 'twelesms_biometric_attempts_v1';
const LOCKOUT_DURATION_MS = 20 * 60 * 1000; // 20 minutes
const MAX_FAILED_ATTEMPTS = 5;

function getGreetingFirstName(name?: string): string {
  const clean = (name || '').trim();
  if (!clean || clean.includes('@')) return 'there';
  return clean.split(/\s+/)[0] || 'there';
}

function getLockoutRemainingMs(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = localStorage.getItem(LOCKOUT_KEY);
    if (!raw) return 0;
    const expiresAt = Number(raw) || 0;
    const left = expiresAt - Date.now();
    if (left <= 0) {
      localStorage.removeItem(LOCKOUT_KEY);
      localStorage.removeItem(ATTEMPTS_KEY);
      return 0;
    }
    return left;
  } catch {
    return 0;
  }
}

function recordFailedBiometricAttempt(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const current = Number(localStorage.getItem(ATTEMPTS_KEY) || '0') + 1;
    if (current >= MAX_FAILED_ATTEMPTS) {
      const expiresAt = Date.now() + LOCKOUT_DURATION_MS;
      localStorage.setItem(LOCKOUT_KEY, String(expiresAt));
      localStorage.setItem(ATTEMPTS_KEY, '0');
      return MAX_FAILED_ATTEMPTS;
    }
    localStorage.setItem(ATTEMPTS_KEY, String(current));
    return current;
  } catch {
    return 0;
  }
}

function clearBiometricAttempts(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(ATTEMPTS_KEY);
    localStorage.removeItem(LOCKOUT_KEY);
  } catch {
    // Ignore
  }
}

function loadRememberedIdentifier(): string {
  if (typeof window === 'undefined') return '';
  try {
    return localStorage.getItem(REMEMBER_KEY) || '';
  } catch {
    return '';
  }
}

export function LoginPortal({
  sessionExpiredNotice,
  onDismissNotice,
  biometricLockMode = false,
  lockedUserEmail,
  deferAutoBiometric = false,
  onBiometricUnlocked,
}: LoginPortalProps = {}) {
  const [enrolledProfile, setEnrolledProfile] = useState<LocalBiometricProfile | null>(() =>
    loadLocalBiometricProfile()
  );
  const [lockoutMsLeft, setLockoutMsLeft] = useState<number>(() => getLockoutRemainingMs());
  const [usePasswordMode, setUsePasswordMode] = useState<boolean>(
    () => !loadLocalBiometricProfile() || getLockoutRemainingMs() > 0
  );

  const [mode, setMode] = useState<PortalMode>('signin');
  const [identifier, setIdentifier] = useState(
    () => lockedUserEmail || loadRememberedIdentifier() || loadLocalBiometricProfile()?.email || ''
  );
  const [fullName, setFullName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => Boolean(loadRememberedIdentifier()));

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isBiometricLoading, setIsBiometricLoading] = useState(false);
  const [isResettingPassword, setIsResettingPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const autoPromptAttemptedRef = useRef(false);
  const prefetchedOptionsRef = useRef<PublicKeyCredentialRequestOptionsJSON | null>(null);
  const biometricInFlightRef = useRef(false);

  // Update lockout countdown timer
  useEffect(() => {
    const timer = window.setInterval(() => {
      const left = getLockoutRemainingMs();
      setLockoutMsLeft(left);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const isLockedOut = lockoutMsLeft > 0;
  const activeBiometricEmail = (
    enrolledProfile?.email ||
    lockedUserEmail ||
    ''
  )
    .trim()
    .toLowerCase();

  const refreshPrefetchedChallenge = useCallback(async (email: string) => {
    if (!email) return null;
    try {
      const opts = await prefetchBiometricAuthOptions(email);
      prefetchedOptionsRef.current = opts;
      return opts;
    } catch {
      prefetchedOptionsRef.current = null;
      return null;
    }
  }, []);

  const triggerBiometricUnlock = useCallback(
    async (
      isAutoAttempt: boolean,
      overrideOptions?: PublicKeyCredentialRequestOptionsJSON | null
    ) => {
      if (!enrolledProfile || !activeBiometricEmail || isLockedOut || biometricInFlightRef.current) {
        return;
      }
      biometricInFlightRef.current = true;
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      if (!isAutoAttempt) {
        setAuthError(null);
        setInfoMessage(null);
      }
      setIsBiometricLoading(true);
      const startedAtMs = Date.now();

      // Consume prefetched WebAuthn challenge synchronously so iOS preserves the user tap gesture
      const cachedOptions = overrideOptions ?? prefetchedOptionsRef.current;
      prefetchedOptionsRef.current = null;

      try {
        const result = await signInWithBiometricPasskey(activeBiometricEmail, cachedOptions);
        clearBiometricAttempts();
        if (result.email) {
          try {
            localStorage.setItem(REMEMBER_KEY, result.email);
          } catch {
            // Ignore storage errors
          }
        }
        onBiometricUnlocked?.('biometric');
      } catch (err) {
        const elapsedMs = Date.now() - startedAtMs;
        const rawMsg = err instanceof Error ? err.message : String(err || '');
        const isStalePasskey =
          /NO_PASSKEY_FOR_ACCOUNT|not recognized|no biometric passkey/i.test(rawMsg);

        if (isStalePasskey) {
          clearLocalBiometricProfile();
          setEnrolledProfile(null);
          setUsePasswordMode(true);
          setIdentifier(activeBiometricEmail);
          setAuthError(
            'Face ID enrollment on this device is no longer active. Please sign in with your password.'
          );
        } else if (isBiometricCancellationError(err)) {
          // On iOS Safari, un-gestured auto-prompts fail immediately (< 350ms) without showing the sheet.
          // Keep the 1-tap Face ID card ready in that case; if the user actually dismissed Face ID (>= 350ms)
          // or tapped Cancel on a manual attempt, switch straight to the standard password login.
          if (!isAutoAttempt || elapsedMs >= 350) {
            setUsePasswordMode(true);
            setIdentifier(activeBiometricEmail);
          }
        } else {
          const fails = recordFailedBiometricAttempt();
          const currentLeft = getLockoutRemainingMs();
          setUsePasswordMode(true);
          setIdentifier(activeBiometricEmail);
          if (currentLeft > 0) {
            setLockoutMsLeft(currentLeft);
            setAuthError(
              'Too many failed biometric attempts. Try again in 20 minutes, or sign in with your password.'
            );
          } else {
            const leftAttempts = MAX_FAILED_ATTEMPTS - fails;
            const errText = formatBiometricError(err, 'signin');
            setAuthError(
              leftAttempts > 0
                ? `${errText} (${leftAttempts} failed attempt${leftAttempts === 1 ? '' : 's'} remaining before 20-min lockout).`
                : errText
            );
          }
        }

        // Pre-warm a fresh WebAuthn challenge in the background so the next tap is instant
        if (!isStalePasskey) {
          void refreshPrefetchedChallenge(activeBiometricEmail);
        }
      } finally {
        biometricInFlightRef.current = false;
        setIsBiometricLoading(false);
      }
    },
    [
      activeBiometricEmail,
      enrolledProfile,
      isLockedOut,
      onBiometricUnlocked,
      refreshPrefetchedChallenge,
    ]
  );

  // Pre-warm the WebAuthn challenge immediately on mount (even while the 1.2s launch splash is visible)
  useEffect(() => {
    if (!enrolledProfile || !activeBiometricEmail || isLockedOut || prefetchedOptionsRef.current) {
      return;
    }
    void refreshPrefetchedChallenge(activeBiometricEmail);
  }, [activeBiometricEmail, enrolledProfile, isLockedOut, refreshPrefetchedChallenge]);

  // IMMEDIATE BIOMETRIC LAUNCH:
  // Once the 1.2s launch splash clears, trigger native Face ID immediately using the pre-warmed challenge.
  useEffect(() => {
    if (
      deferAutoBiometric ||
      !enrolledProfile ||
      !activeBiometricEmail ||
      isLockedOut ||
      autoPromptAttemptedRef.current
    ) {
      return;
    }
    autoPromptAttemptedRef.current = true;
    let cancelled = false;

    void (async () => {
      const options =
        prefetchedOptionsRef.current ?? (await refreshPrefetchedChallenge(activeBiometricEmail));
      if (cancelled) return;
      if (options) {
        void triggerBiometricUnlock(true, options);
      } else {
        setUsePasswordMode(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    activeBiometricEmail,
    deferAutoBiometric,
    enrolledProfile,
    isLockedOut,
    refreshPrefetchedChallenge,
    triggerBiometricUnlock,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    window.scrollTo(0, 0);
    setAuthError(null);
    setInfoMessage(null);

    if (password.length < 6) {
      setAuthError('Password must be at least 6 characters.');
      return;
    }

    if (mode === 'signup' && password !== confirmPassword) {
      setAuthError('Passwords do not match. Please re-enter your password.');
      return;
    }

    setIsSubmitting(true);
    try {
      try {
        await setPersistence(
          auth,
          rememberMe ? browserLocalPersistence : browserSessionPersistence
        );
      } catch {
        // Fallback safely to Firebase default persistence inside restricted iframes
      }

      if (mode === 'signin') {
        const rawId = identifier.trim();
        if (!rawId) {
          setAuthError('Enter your email address or username.');
          return;
        }
        if (
          !rawId.includes('@') &&
          /(gmail|yahoo|outlook|hotmail|icloud|protonmail|live|msn)\.(com|net|org|co|uk)$/i.test(
            rawId
          )
        ) {
          setAuthError(
            'Your email address is missing the "@" symbol (for example, name@gmail.com).'
          );
          return;
        }
        const resolved = await resolveEmailFromIdentifier(rawId);
        if (!resolved || !resolved.includes('@')) {
          setAuthError('No account found with that username. Try entering your email address.');
          return;
        }
        const cleanEmail = resolved.trim().toLowerCase();

        const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
        clearBiometricAttempts();
        if (cred.user?.uid) {
          markBiometricSessionUnlocked(cred.user.uid);
        }

        if (rememberMe) {
          try {
            localStorage.setItem(REMEMBER_KEY, rawId);
          } catch {
            // Ignore storage errors
          }
        } else {
          try {
            localStorage.removeItem(REMEMBER_KEY);
          } catch {
            // Ignore storage errors
          }
        }
        onBiometricUnlocked?.('password');
      } else {
        const cleanEmail = signupEmail.trim().toLowerCase();
        if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
          setAuthError('Please enter a valid email address.');
          return;
        }

        const rawName = fullName.trim();
        let normalizedUsername = normalizeUsername(rawName);
        if (normalizedUsername && !isValidUsername(normalizedUsername)) {
          normalizedUsername = '';
        }
        if (normalizedUsername) {
          const avail = await checkUsernameAvailable(normalizedUsername);
          if (avail.available) {
            savePendingSignupUsername(normalizedUsername);
          } else {
            normalizedUsername = '';
          }
        }

        const { createUserWithEmailAndPassword, updateProfile } = await import('firebase/auth');
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        if (rawName) {
          await updateProfile(cred.user, { displayName: rawName }).catch(() => {});
        }
        if (cred.user?.uid) {
          markBiometricSessionUnlocked(cred.user.uid);
        }
        clearBiometricAttempts();
        onBiometricUnlocked?.('password');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err || '');
      let friendly = msg;
      if (/invalid-credential|wrong-password|user-not-found|invalid-email/i.test(msg)) {
        friendly = 'Incorrect email address or password. Please check your details and try again.';
      } else if (/email-already-in-use/i.test(msg)) {
        friendly = 'An account with this email address already exists. Please sign in instead.';
      } else if (/weak-password/i.test(msg)) {
        friendly = 'Password should be at least 6 characters long.';
      } else if (/network-request-failed/i.test(msg)) {
        friendly = 'Network connection error. Please check your internet connection.';
      }
      setAuthError(friendly);
    } finally {
      setIsSubmitting(false);
    }
  };

  const lockoutMinutes = Math.ceil(lockoutMsLeft / (60 * 1000));
  const greetingName = enrolledProfile
    ? enrolledProfile.username
      ? `@${enrolledProfile.username}`
      : getGreetingFirstName(enrolledProfile.displayName)
    : '';
  const showFaceIdCard = Boolean(enrolledProfile && !usePasswordMode && !isLockedOut && !isResettingPassword);

  return (
    <div className="relative min-h-[100dvh] w-full flex flex-col items-center justify-center p-4 sm:p-6 text-slate-900">
      <AppBackground />
      <div className="relative z-10 w-full max-w-sm sm:max-w-md flex flex-col items-center space-y-6">
        {/* Brand Header above white card (matching IMG_6712) */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-20 h-20 rounded-2xl overflow-hidden shadow-md">
            <img
              src="/email-logo.png"
              alt="Twele SMS logo"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 font-display">
              Twele <span className="text-[#7C3AED]">SMS</span>
            </h1>
            <p className="text-xs text-slate-500 font-medium">
              Send &bull; Receive &bull; Stay Connected
            </p>
          </div>
        </div>

        <div className="w-full bg-white border border-purple-100/80 rounded-3xl p-6 sm:p-7 shadow-xl shadow-purple-900/10 space-y-5">
          {sessionExpiredNotice && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200/80 px-4 py-3 text-xs text-amber-900 flex items-start justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <div className="font-bold">Session Notice</div>
                <div className="leading-relaxed">{sessionExpiredNotice}</div>
              </div>
              {onDismissNotice && (
                <button
                  type="button"
                  onClick={onDismissNotice}
                  className="text-amber-800 hover:text-amber-950 font-bold shrink-0 cursor-pointer"
                >
                  Dismiss
                </button>
              )}
            </div>
          )}

          {isLockedOut && (
            <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-800 flex items-center gap-3">
              <ScanFace className="w-5 h-5 text-rose-600 shrink-0" />
              <div className="leading-relaxed">
                Biometric lockout active. Try again in {lockoutMinutes} minute
                {lockoutMinutes === 1 ? '' : 's'}, or sign in with your password below.
              </div>
            </div>
          )}

          {isResettingPassword ? (
            <PasswordResetFlow
              initialIdentifier={identifier}
              onCancel={() => {
                setIsResettingPassword(false);
                setAuthError(null);
              }}
              onSuccess={(resetEmail) => {
                setIsResettingPassword(false);
                setUsePasswordMode(true);
                setMode('signin');
                setIdentifier(resetEmail);
                setPassword('');
                setAuthError(null);
                setInfoMessage('Your password has been updated. Sign in with your new password.');
              }}
            />
          ) : showFaceIdCard && enrolledProfile ? (
            /* Direct Face ID Unlock Card — triggers native Face ID immediately on open & instantaneously on 1 tap */
            <div className="space-y-5 text-center">
              <div className="space-y-1">
                <h2 className="text-xl font-extrabold text-slate-900 font-display tracking-tight">
                  Welcome Back, {greetingName}
                </h2>
                <p className="text-xs font-medium text-slate-500">
                  {maskEmailForUnlock(activeBiometricEmail)}
                </p>
              </div>

              <button
                type="button"
                disabled={isBiometricLoading}
                onClick={() => void triggerBiometricUnlock(false)}
                className="w-full py-7 px-5 rounded-2xl bg-[#F8F7FD] hover:bg-purple-50 border border-purple-200/80 flex flex-col items-center justify-center gap-3 cursor-pointer disabled:opacity-75"
              >
                <span className="w-16 h-16 rounded-2xl bg-white border border-purple-100 shadow-sm text-[#7C3AED] flex items-center justify-center">
                  {isBiometricLoading ? (
                    <Loader2 className="w-8 h-8 animate-spin" />
                  ) : (
                    <ScanFace className="w-9 h-9" />
                  )}
                </span>
                <div className="space-y-0.5">
                  <div className="text-base font-extrabold text-slate-900 font-display">
                    {isBiometricLoading ? 'Scanning Face ID...' : 'Tap to Unlock with Face ID'}
                  </div>
                  <p className="text-xs text-slate-500">
                    {isBiometricLoading
                      ? 'Verifying your identity'
                      : biometricLockMode
                        ? 'Unlock straight into your dashboard'
                        : 'Instant biometric sign-in'}
                  </p>
                </div>
              </button>

              {authError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 leading-relaxed text-left break-words">
                  {authError}
                </div>
              )}

              <button
                type="button"
                disabled={isBiometricLoading}
                onClick={() => {
                  setUsePasswordMode(true);
                  setIdentifier(activeBiometricEmail);
                  setAuthError(null);
                }}
                className="w-full min-h-[46px] py-3 px-4 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <KeyRound className="w-4 h-4 text-slate-500 shrink-0" />
                <span>Log in with Password</span>
              </button>
            </div>
          ) : (
            <>
              {/* Sign In / Create Account Toggle */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[#F8F7FD] border border-purple-100">
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setConfirmPassword('');
                    setAuthError(null);
                    setInfoMessage(null);
                  }}
                  className={`min-h-[44px] py-2.5 rounded-xl text-sm font-bold cursor-pointer whitespace-nowrap ${
                    mode === 'signin'
                      ? 'bg-[#7C3AED] text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setConfirmPassword('');
                    setAuthError(null);
                    setInfoMessage(null);
                  }}
                  className={`min-h-[44px] py-2.5 rounded-xl text-sm font-bold cursor-pointer whitespace-nowrap ${
                    mode === 'signup'
                      ? 'bg-[#7C3AED] text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Create Account
                </button>
              </div>

              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                {mode === 'signup' && (
                  <div className="space-y-1.5">
                    <label htmlFor="auth-fullname" className="block text-xs font-bold text-slate-700">
                      Full Name
                    </label>
                    <div className="relative">
                      <UserIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                      <input
                        id="auth-fullname"
                        type="text"
                        required
                        placeholder="e.g. Adebayo Smith"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full pl-10 pr-3.5 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#7C3AED] focus:ring-4 focus:ring-purple-500/15 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all"
                      />
                    </div>
                  </div>
                )}

                {mode === 'signup' ? (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-signup-email"
                      className="block text-xs font-bold text-slate-700"
                    >
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                      <input
                        id="auth-signup-email"
                        type="email"
                        required
                        placeholder="name@example.com"
                        value={signupEmail}
                        onChange={(e) => setSignupEmail(e.target.value)}
                        className="w-full pl-10 pr-3.5 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#7C3AED] focus:ring-4 focus:ring-purple-500/15 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-identifier"
                      className="block text-xs font-bold text-slate-700"
                    >
                      Email Address or Username
                    </label>
                    <div className="relative">
                      <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                      <input
                        id="auth-identifier"
                        type="text"
                        required
                        autoComplete="username email"
                        placeholder="you@example.com or @username"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        className="w-full pl-10 pr-3.5 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#7C3AED] focus:ring-4 focus:ring-purple-500/15 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all"
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="auth-password" className="block text-xs font-bold text-slate-700">
                      Password
                    </label>
                    {mode === 'signin' && (
                      <button
                        type="button"
                        onClick={() => setIsResettingPassword(true)}
                        className="text-xs font-bold text-[#7C3AED] hover:text-[#6D28D9] hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                      required
                      minLength={6}
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pl-10 pr-11 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#7C3AED] focus:ring-4 focus:ring-purple-500/15 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {mode === 'signup' && (
                  <div className="space-y-1.5">
                    <label htmlFor="auth-confirm" className="block text-xs font-bold text-slate-700">
                      Confirm Password
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                      <input
                        id="auth-confirm"
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={6}
                        placeholder="••••••••"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="w-full pl-10 pr-11 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#7C3AED] focus:ring-4 focus:ring-purple-500/15 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        aria-label={
                          showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                        }
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[#7C3AED] accent-[#7C3AED] cursor-pointer"
                  />
                  <span>Keep me signed in on this device</span>
                </label>

                {infoMessage && (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800 flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{infoMessage}</span>
                  </div>
                )}

                {authError && (
                  <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 leading-relaxed break-words">
                    {authError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full min-h-[48px] py-3.5 px-4 rounded-2xl bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 text-white text-sm font-bold shadow-md shadow-purple-500/20 flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{mode === 'signup' ? 'Creating Account...' : 'Signing In...'}</span>
                    </>
                  ) : (
                    <>
                      <span>{mode === 'signup' ? 'Create Account' : 'Sign In'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>

              {/* Bottom link: "Back to Face ID Unlock (Name)" matching user screenshot IMG_6712.png */}
              {mode === 'signin' && enrolledProfile && !isLockedOut && (
                <div className="pt-1 text-center">
                  <button
                    type="button"
                    disabled={isBiometricLoading}
                    onClick={() => void triggerBiometricUnlock(false)}
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 text-sm font-bold text-[#7C3AED] hover:text-[#6D28D9] cursor-pointer disabled:opacity-60"
                  >
                    {isBiometricLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[#7C3AED]" />
                    ) : (
                      <ScanFace className="w-4 h-4 text-[#7C3AED]" />
                    )}
                    <span>
                      {isBiometricLoading
                        ? 'Verifying Face ID...'
                        : `Back to Face ID Unlock (${greetingName})`}
                    </span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        <AuthFooter />
      </div>
    </div>
  );
}
