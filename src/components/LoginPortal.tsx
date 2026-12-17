import { useCallback, useEffect, useRef, useState } from 'react';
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

export function LoginPortal({ sessionExpiredNotice, onDismissNotice }: LoginPortalProps = {}) {
  const [enrolledProfile, setEnrolledProfile] = useState<LocalBiometricProfile | null>(() =>
    loadLocalBiometricProfile()
  );
  const [lockoutMsLeft, setLockoutMsLeft] = useState<number>(() => getLockoutRemainingMs());

  const [mode, setMode] = useState<PortalMode>('signin');
  const [identifier, setIdentifier] = useState(
    () => loadRememberedIdentifier() || loadLocalBiometricProfile()?.email || ''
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

  // Update lockout countdown timer
  useEffect(() => {
    const timer = window.setInterval(() => {
      const left = getLockoutRemainingMs();
      setLockoutMsLeft(left);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const isLockedOut = lockoutMsLeft > 0;

  const triggerBiometricUnlock = useCallback(
    async (isAutoAttempt: boolean) => {
      if (!enrolledProfile || isLockedOut) return;
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      if (!isAutoAttempt) {
        setAuthError(null);
        setInfoMessage(null);
      }
      setIsBiometricLoading(true);

      try {
        try {
          await setPersistence(auth, browserLocalPersistence);
        } catch {
          // Fallback safely to Firebase default persistence
        }

        const result = await signInWithBiometricPasskey(enrolledProfile.email);
        clearBiometricAttempts();
        if (result.email) {
          try {
            localStorage.setItem(REMEMBER_KEY, result.email);
          } catch {
            // Ignore storage errors
          }
        }
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : String(err || '');
        const isStalePasskey =
          /NO_PASSKEY_FOR_ACCOUNT|not recognized|no biometric passkey/i.test(rawMsg);

        if (isStalePasskey) {
          clearLocalBiometricProfile();
          setEnrolledProfile(null);
          setIdentifier(enrolledProfile.email);
          setAuthError(
            'Face ID enrollment on this device is no longer active. Please sign in with your password.'
          );
        } else if (isBiometricCancellationError(err)) {
          // Cancelled by user or browser auto-prompt restriction: keep standard password form ready
        } else {
          const fails = recordFailedBiometricAttempt();
          const currentLeft = getLockoutRemainingMs();
          if (currentLeft > 0) {
            setLockoutMsLeft(currentLeft);
            setAuthError(
              'Too many failed biometric attempts. Try again in 20 minutes, or sign in with your password.'
            );
          } else if (!isAutoAttempt) {
            const leftAttempts = MAX_FAILED_ATTEMPTS - fails;
            const errText = formatBiometricError(err, 'signin');
            setAuthError(
              leftAttempts > 0
                ? `${errText} (${leftAttempts} failed attempt${leftAttempts === 1 ? '' : 's'} remaining before 20-min lockout).`
                : errText
            );
          }
        }
      } finally {
        setIsBiometricLoading(false);
      }
    },
    [enrolledProfile, isLockedOut]
  );

  // AUTOMATIC BIOMETRIC AUTHENTICATION ON APP LAUNCH:
  // If an enrolled profile exists on this device, immediately trigger native Face ID / Passkey prompt!
  useEffect(() => {
    if (!enrolledProfile || autoPromptAttemptedRef.current || isLockedOut) return;
    autoPromptAttemptedRef.current = true;
    const timer = window.setTimeout(() => {
      void triggerBiometricUnlock(true);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [enrolledProfile, triggerBiometricUnlock, isLockedOut]);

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

        await signInWithEmailAndPassword(auth, cleanEmail, password);
        clearBiometricAttempts();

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
        clearBiometricAttempts();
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

  return (
    <div className="relative min-h-[100dvh] w-full flex flex-col items-center justify-center p-4 sm:p-6 text-slate-900">
      <AppBackground />
      <div className="relative z-10 w-full max-w-sm sm:max-w-md bg-white border border-purple-100/80 rounded-3xl p-6 sm:p-8 shadow-xl shadow-purple-900/10 space-y-6">
        {/* Brand Header with Original SMS Logo */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-20 h-20 rounded-2xl overflow-hidden shadow-md">
            <img
              src="/email-logo.png"
              alt="Twele SMS logo"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="space-y-0.5">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 font-display">
              Twele <span className="text-[#6D28D9]">SMS</span>
            </h1>
            <p className="text-xs text-slate-500 font-medium">
              Send &bull; Receive &bull; Stay Connected
            </p>
          </div>
        </div>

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
              Biometric lockout active. Try again in {lockoutMinutes} minute{lockoutMinutes === 1 ? '' : 's'}, or sign in with your password below.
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
              setMode('signin');
              setIdentifier(resetEmail);
              setPassword('');
              setAuthError(null);
              setInfoMessage('Your password has been updated. Sign in with your new password.');
            }}
          />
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
                className={`min-h-[44px] py-2.5 rounded-xl text-sm font-bold transition-all cursor-pointer whitespace-nowrap active:scale-[0.98] ${
                  mode === 'signin'
                    ? 'bg-[#6D28D9] text-white shadow-sm'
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
                className={`min-h-[44px] py-2.5 rounded-xl text-sm font-bold transition-all cursor-pointer whitespace-nowrap active:scale-[0.98] ${
                  mode === 'signup'
                    ? 'bg-[#6D28D9] text-white shadow-sm'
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
                  <label htmlFor="auth-signup-email" className="block text-xs font-bold text-slate-700">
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
                  <label htmlFor="auth-identifier" className="block text-xs font-bold text-slate-700">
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
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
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
                className="w-full min-h-[48px] py-3.5 px-4 rounded-2xl bg-[#6D28D9] hover:bg-[#5B21B6] active:scale-[0.98] transition-all disabled:opacity-60 text-white text-sm font-bold shadow-md shadow-purple-500/20 flex items-center justify-center gap-2 cursor-pointer"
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
              <div className="pt-2 text-center">
                <button
                  type="button"
                  disabled={isBiometricLoading}
                  onClick={() => void triggerBiometricUnlock(false)}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 text-sm font-bold text-[#7C3AED] hover:text-[#6D28D9] active:scale-95 transition-all cursor-pointer disabled:opacity-60"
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

        <AuthFooter />
      </div>
    </div>
  );
}
