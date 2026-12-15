import { useEffect, useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Fingerprint,
  Loader2,
  Lock,
  Mail,
  User as UserIcon,
} from 'lucide-react';
import { AppBackground } from './AppBackground';
import { auth } from '../firebase';
import {
  checkUsernameAvailable,
  isValidUsername,
  normalizeUsername,
  registerUsernameDirectory,
  resolveEmailFromIdentifier,
  saveLocalUsernameMapping,
  savePendingSignupUsername,
} from '../lib/usernameAuth';
import {
  formatBiometricError,
  isPlatformBiometricsAvailable,
  signInWithBiometricPasskey,
} from '../lib/webauthnClient';

const REMEMBER_KEY = 'twelesms_remembered_login_v1';

function loadRememberedIdentifier(): string {
  try {
    return localStorage.getItem(REMEMBER_KEY) || '';
  } catch {
    return '';
  }
}

function formatAuthError(error: unknown): string {
  const msg =
    typeof error === 'string'
      ? error
      : error instanceof Error
        ? error.message
        : 'Unable to complete authentication.';
  if (msg.includes('auth/operation-not-allowed')) {
    return 'Email/password sign-in is not enabled in Firebase Authentication.';
  }
  if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password')) {
    return 'Incorrect email/username or password. Double-check your details or reset your password.';
  }
  if (msg.includes('auth/user-not-found')) {
    return 'No account found with that email. Switch to Create Account to register.';
  }
  if (msg.includes('auth/email-already-in-use')) {
    return 'An account with this email already exists. Switch to Sign In instead.';
  }
  if (msg.includes('auth/weak-password')) {
    return 'Password must be at least 6 characters long.';
  }
  if (msg.includes('auth/too-many-requests')) {
    return 'Too many failed attempts. Please wait a few minutes and try again.';
  }
  if (msg.includes('auth/invalid-email')) {
    return 'Please enter a valid email address.';
  }
  if (msg.includes('auth/network-request-failed')) {
    return 'Network error while reaching the login server. Please check your connection and try again.';
  }
  if (msg.includes('auth/operation-not-supported-in-this-environment')) {
    return 'Browser storage is restricted in this preview window. Please try signing in again or open the app in a new tab.';
  }
  return msg.replace('Firebase: ', '');
}

type PortalMode = 'signin' | 'signup';

interface LoginPortalProps {
  sessionExpiredNotice?: string | null;
  onDismissNotice?: () => void;
}

export function LoginPortal({ sessionExpiredNotice, onDismissNotice }: LoginPortalProps = {}) {
  const [mode, setMode] = useState<PortalMode>('signin');
  const [identifier, setIdentifier] = useState(() => loadRememberedIdentifier());
  const [fullName, setFullName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => Boolean(loadRememberedIdentifier()));

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isBiometricLoading, setIsBiometricLoading] = useState(false);
  const [biometricsAvailable, setBiometricsAvailable] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void isPlatformBiometricsAvailable().then((supported) => {
      if (active) setBiometricsAvailable(supported);
    });
    return () => {
      active = false;
    };
  }, []);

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
        // Fallback safely to Firebase's default in-memory persistence inside restricted iframes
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
          setAuthError('Your email address is missing the "@" symbol (for example, name@gmail.com).');
          return;
        }
        const resolved = await resolveEmailFromIdentifier(rawId);
        if (!resolved || !resolved.includes('@')) {
          setAuthError('No account found with that username. Try entering your email address.');
          return;
        }
        const cleanEmail = resolved.trim().toLowerCase();

        await signInWithEmailAndPassword(auth, cleanEmail, password);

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

        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        const displayName = rawName || cleanEmail.split('@')[0] || 'Twele User';
        await updateProfile(cred.user, { displayName });

        if (normalizedUsername) {
          saveLocalUsernameMapping(normalizedUsername, cleanEmail);
          void registerUsernameDirectory(normalizedUsername, cleanEmail, cred.user.uid);
        }

        if (rememberMe) {
          try {
            localStorage.setItem(REMEMBER_KEY, cleanEmail);
          } catch {
            // Ignore storage errors
          }
        }
      }
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    setAuthError(null);
    setInfoMessage(null);
    const rawId = identifier.trim();
    if (!rawId) {
      setAuthError('Enter your email address or username first to receive a password reset link.');
      return;
    }
    setIsSubmitting(true);
    try {
      const resolved = await resolveEmailFromIdentifier(rawId);
      if (!resolved || !resolved.includes('@')) {
        setAuthError('Enter your registered email address to reset your password.');
        return;
      }
      await sendPasswordResetEmail(auth, resolved.trim().toLowerCase());
      setInfoMessage(`Password reset link sent to ${resolved.trim().toLowerCase()}.`);
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleBiometricSignIn = async () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setAuthError(null);
    setInfoMessage(null);
    setIsBiometricLoading(true);

    try {
      try {
        await setPersistence(
          auth,
          rememberMe ? browserLocalPersistence : browserSessionPersistence
        );
      } catch {
        // Fallback safely to Firebase default persistence
      }

      let resolvedEmail: string | undefined;
      const rawId = identifier.trim();
      if (rawId) {
        const resolved = await resolveEmailFromIdentifier(rawId);
        if (resolved && resolved.includes('@')) {
          resolvedEmail = resolved.trim().toLowerCase();
        } else if (rawId.includes('@')) {
          resolvedEmail = rawId.toLowerCase();
        }
      }

      const result = await signInWithBiometricPasskey(resolvedEmail);
      if (rememberMe && result.email) {
        try {
          localStorage.setItem(REMEMBER_KEY, rawId || result.email);
        } catch {
          // Ignore storage errors
        }
      }
    } catch (err) {
      setAuthError(formatBiometricError(err, 'signin'));
    } finally {
      setIsBiometricLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen w-full max-w-full overflow-x-hidden text-slate-900 flex flex-col justify-center px-4 py-10">
      <AppBackground />

      <div className="relative z-10 w-full max-w-md mx-auto space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-3">
          <div className="w-20 h-20 rounded-2xl overflow-hidden bg-[#5B21B6] shadow-lg shadow-purple-500/25 mx-auto">
            <img
              src="/assets/aistudio/IMG_6170_bc7a24d5.jpeg"
              alt="Twele SMS logo"
              className="w-full h-full object-cover object-[50%_46%] scale-[1.08]"
            />
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl font-bold tracking-tight font-display text-slate-900">
              Twele <span className="text-[#7C3AED]">SMS</span>
            </h1>
            <p className="text-xs font-medium text-slate-500">
              Send · Receive · Stay Connected
            </p>
          </div>
        </div>

        {/* Auth Card */}
        <div className="bg-white/95 backdrop-blur-md border border-purple-100 rounded-3xl p-6 sm:p-7 shadow-xl shadow-purple-500/10 space-y-5">
          {sessionExpiredNotice && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3.5 py-3 text-xs text-amber-900 flex items-start gap-2.5">
              <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="flex-1 space-y-0.5 leading-relaxed">
                <div className="font-bold text-amber-950">Session Timed Out</div>
                <div>{sessionExpiredNotice}</div>
              </div>
              {onDismissNotice && (
                <button
                  type="button"
                  onClick={onDismissNotice}
                  className="text-[11px] font-bold text-amber-700 hover:text-amber-950 cursor-pointer shrink-0"
                >
                  Dismiss
                </button>
              )}
            </div>
          )}

          {/* Segmented Mode Switcher */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-purple-50/80 border border-purple-100">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setConfirmPassword('');
                setAuthError(null);
                setInfoMessage(null);
              }}
              className={`min-h-[42px] py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                mode === 'signin'
                  ? 'bg-gradient-to-r from-[#7C3AED] to-[#E11D74] text-white shadow-sm'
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
              className={`min-h-[42px] py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                mode === 'signup'
                  ? 'bg-gradient-to-r from-[#7C3AED] to-[#E11D74] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' ? (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="signup-name" className="block text-xs font-semibold text-slate-700">
                    Full Name or Username
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="signup-name"
                      type="text"
                      autoComplete="name"
                      placeholder="e.g. Alex Carter"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#7C3AED] focus:ring-4 focus:ring-purple-500/15 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="signup-email" className="block text-xs font-semibold text-slate-700">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="signup-email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      required
                      placeholder="you@example.com"
                      value={signupEmail}
                      onChange={(e) => setSignupEmail(e.target.value)}
                      className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#7C3AED] focus:ring-4 focus:ring-purple-500/15 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all"
                    />
                  </div>
                </div>
              </>
            ) : (
              <div className="space-y-1.5">
                <label htmlFor="signin-id" className="block text-xs font-semibold text-slate-700">
                  Email Address or Username
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="signin-id"
                    type="text"
                    inputMode="email"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    required
                    placeholder="you@example.com or @username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#7C3AED] focus:ring-4 focus:ring-purple-500/15 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-700">
                  Password
                </label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => void handleForgotPassword()}
                    className="text-xs font-semibold text-[#7C3AED] hover:text-purple-800 cursor-pointer whitespace-nowrap"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                  minLength={6}
                  placeholder={mode === 'signup' ? 'Create a password' : 'Enter your password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-11 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#7C3AED] focus:ring-4 focus:ring-purple-500/15 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {mode === 'signup' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-confirm-password"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    required
                    minLength={6}
                    placeholder="Confirm password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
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
            )}

            <label className="flex items-center gap-2.5 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 accent-[#7C3AED]"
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
              disabled={isSubmitting || isBiometricLoading}
              className="w-full min-h-[48px] py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 disabled:opacity-60 text-white text-sm font-bold shadow-md shadow-pink-500/20 flex items-center justify-center gap-2 cursor-pointer transition-opacity"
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

          {mode === 'signin' && biometricsAvailable && (
            <div className="space-y-3 pt-1">
              <div className="relative flex items-center justify-center">
                <span className="w-full border-t border-slate-200/90" />
                <span className="bg-white px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400 shrink-0">
                  or
                </span>
                <span className="w-full border-t border-slate-200/90" />
              </div>

              <button
                type="button"
                disabled={isSubmitting || isBiometricLoading}
                onClick={() => void handleBiometricSignIn()}
                className="w-full min-h-[48px] py-3 px-4 rounded-2xl bg-purple-50/90 hover:bg-purple-100/90 border border-purple-200/90 disabled:opacity-60 text-[#5B21B6] text-sm font-bold flex items-center justify-center gap-2.5 cursor-pointer transition-colors"
              >
                {isBiometricLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying Biometrics...</span>
                  </>
                ) : (
                  <>
                    <Fingerprint className="w-5 h-5 text-[#7C3AED] shrink-0" />
                    <span>Sign in with Face ID / Biometrics</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
