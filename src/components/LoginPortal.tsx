import { useEffect, useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  updateProfile,
} from 'firebase/auth';
import { Eye, EyeOff } from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import {
  checkUsernameAvailable,
  isValidUsername,
  normalizeUsername,
  registerUsernameDirectory,
  resolveEmailFromIdentifier,
  saveLocalUsernameMapping,
  savePendingSignupUsername,
} from '../lib/usernameAuth';
import { AppBackground } from './AppBackground';

const REMEMBER_KEY = 'twelesms_remembered_login_v1';

function loadRememberedIdentifier(): string {
  try {
    return localStorage.getItem(REMEMBER_KEY) || '';
  } catch {
    return '';
  }
}

function isMobileBrowser(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isMobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const isIPadOS = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  const isCoarseTouch =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches &&
    window.innerWidth <= 1024;
  return isMobileUA || isIPadOS || isCoarseTouch;
}

function formatAuthError(error: unknown): string {
  const msg =
    typeof error === 'string'
      ? error
      : error instanceof Error
        ? error.message
        : 'Unable to complete authentication.';
  if (msg.includes('auth/operation-not-allowed')) {
    return 'Email/username sign-in is not enabled on this Firebase project yet. Please use Continue with Google or enable Email/Password in Firebase Auth.';
  }
  if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password')) {
    return 'Invalid username/Gmail or password. If you signed up with Google, tap Continue with Google or use Forgot password? to set a password.';
  }
  if (msg.includes('auth/user-not-found')) {
    return 'No account found with that username or Gmail. Tap "Create an account" below.';
  }
  if (msg.includes('auth/email-already-in-use')) {
    return 'An account with this email already exists. Please sign in instead.';
  }
  if (msg.includes('auth/weak-password')) {
    return 'Password should be at least 6 characters.';
  }
  if (msg.includes('auth/unauthorized-domain')) {
    return 'This domain is not yet authorized in Firebase Authentication. Add it under Firebase Console → Authentication → Settings → Authorized domains.';
  }
  if (msg.includes('auth/popup-blocked')) {
    return 'Your browser blocked the sign-in popup. Please allow popups or try again.';
  }
  if (msg.includes('auth/popup-closed-by-user') || msg.includes('auth/cancelled-popup-request')) {
    return 'Google sign-in was closed before completing. Please try again.';
  }
  return msg.replace('Firebase: ', '');
}

interface LoginPortalProps {
  initialAuthError?: string | null;
}

export function LoginPortal({ initialAuthError = null }: LoginPortalProps) {
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>('signin');
  const [identifier, setIdentifier] = useState(() => loadRememberedIdentifier());
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => Boolean(loadRememberedIdentifier()));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(() =>
    initialAuthError ? formatAuthError(initialAuthError) : null
  );
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  useEffect(() => {
    if (initialAuthError) {
      setAuthError(formatAuthError(initialAuthError));
    }
  }, [initialAuthError]);

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setInfoMessage(null);

    if (mode === 'forgot') {
      setIsSubmitting(true);
      try {
        const targetEmail = await resolveEmailFromIdentifier(identifier);
        if (!targetEmail || !targetEmail.includes('@')) {
          setAuthError('Enter your registered username or Gmail address.');
          return;
        }
        await sendPasswordResetEmail(auth, targetEmail);
        setInfoMessage(`Password reset link sent to ${targetEmail}.`);
      } catch (error) {
        setAuthError(formatAuthError(error));
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (mode === 'signup') {
      const normalizedUser = normalizeUsername(username);
      if (username.trim() && !isValidUsername(normalizedUser)) {
        setAuthError(
          'Username must be 3–30 characters using letters, numbers, dots, underscores, or hyphens.'
        );
        return;
      }
      if (!email.trim().includes('@')) {
        setAuthError('Please enter a valid Gmail or email address.');
        return;
      }
      if (password.length < 6) {
        setAuthError('Password must be at least 6 characters.');
        return;
      }
      setIsSubmitting(true);
      try {
        if (normalizedUser) {
          const check = await checkUsernameAvailable(normalizedUser);
          if (!check.available) {
            setAuthError('That username is already taken. Please choose another one.');
            return;
          }
          savePendingSignupUsername(normalizedUser);
        }

        await setPersistence(
          auth,
          rememberMe ? browserLocalPersistence : browserSessionPersistence
        );
        const cleanEmail = email.trim().toLowerCase();
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        const display = username.trim() || cleanEmail.split('@')[0];
        await updateProfile(cred.user, { displayName: display });
        if (normalizedUser) {
          saveLocalUsernameMapping(normalizedUser, cleanEmail);
          await registerUsernameDirectory(normalizedUser, cleanEmail, cred.user.uid);
        }
        if (rememberMe) {
          localStorage.setItem(REMEMBER_KEY, normalizedUser || cleanEmail);
        }
      } catch (error) {
        setAuthError(formatAuthError(error));
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // Sign In mode (supports username, @username, or Gmail / email)
    if (!identifier.trim()) {
      setAuthError('Enter your username or Gmail address.');
      return;
    }
    if (!password) {
      setAuthError('Please enter your password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const resolvedEmail = await resolveEmailFromIdentifier(identifier);
      if (!resolvedEmail || !resolvedEmail.includes('@')) {
        setAuthError('No account found with that username. Try your Gmail address or sign in with Google.');
        return;
      }
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );
      await signInWithEmailAndPassword(auth, resolvedEmail, password);
      if (rememberMe) {
        localStorage.setItem(REMEMBER_KEY, identifier.trim());
      } else {
        localStorage.removeItem(REMEMBER_KEY);
      }
    } catch (error) {
      setAuthError(formatAuthError(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setIsGoogleLoading(true);
    setAuthError(null);
    setInfoMessage(null);
    try {
      if (isMobileBrowser()) {
        await setPersistence(auth, browserLocalPersistence);
        await signInWithRedirect(auth, googleProvider);
        return;
      }

      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );
      await signInWithPopup(auth, googleProvider);
      setIsGoogleLoading(false);
    } catch (error) {
      setAuthError(formatAuthError(error));
      setIsGoogleLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen w-full max-w-full overflow-x-hidden text-slate-900 flex flex-col justify-center px-4 py-10">
      <AppBackground />
      <div className="relative z-10 w-full max-w-md mx-auto space-y-6">
        <div className="text-center space-y-2.5">
          <div className="w-20 h-20 rounded-2xl overflow-hidden bg-[#5B21B6] shadow-lg shadow-purple-500/25 mx-auto">
            <img
              src="/assets/aistudio/IMG_6170_bc7a24d5.jpeg"
              alt="Twele SMS logo"
              className="w-full h-full object-cover object-[50%_46%] scale-[1.08]"
            />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight font-display text-slate-900">
              Twele <span className="text-[#7C3AED]">SMS</span>
            </h1>
            <p className="text-xs font-semibold text-[#7C3AED] mt-1">
              Send • Receive • Stay Connected
            </p>
          </div>
        </div>

        <div className="bg-white/95 backdrop-blur-md border border-purple-100 rounded-3xl p-6 space-y-5 shadow-xl shadow-purple-900/5">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-slate-900 font-display">
              {mode === 'signup'
                ? 'Create your account'
                : mode === 'forgot'
                  ? 'Reset your password'
                  : 'Sign in to continue'}
            </h2>
            {mode === 'forgot' && (
              <p className="text-xs text-slate-500">
                Enter your username or Gmail address and we will send you a reset link.
              </p>
            )}
          </div>

          <form onSubmit={handleEmailAuth} className="space-y-4">
            {mode === 'signup' ? (
              <>
                <div className="space-y-1.5">
                  <label
                    htmlFor="signup-username"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-600"
                  >
                    Username
                  </label>
                  <input
                    id="signup-username"
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. mick12"
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#E11D74]"
                  />
                  <p className="text-[11px] text-slate-400">
                    You can sign in later with this username or your Gmail.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="signup-email"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-600"
                  >
                    Gmail / Email Address
                  </label>
                  <input
                    id="signup-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@gmail.com"
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#E11D74]"
                  />
                </div>
              </>
            ) : (
              <div className="space-y-1.5">
                <label
                  htmlFor="login-identifier"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-600"
                >
                  Username or Gmail
                </label>
                <input
                  id="login-identifier"
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Enter your username or Gmail"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#E11D74]"
                />
              </div>
            )}

            {mode !== 'forgot' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="login-password"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-600"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#E11D74]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'signin' && (
              <div className="flex items-center justify-between text-xs">
                <label className="inline-flex items-center gap-2 text-slate-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[#E11D74] focus:ring-[#E11D74]"
                  />
                  <span>Remember me</span>
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setAuthError(null);
                    setInfoMessage(null);
                    setMode('forgot');
                  }}
                  className="font-semibold text-[#E11D74] hover:text-pink-700 cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting || isGoogleLoading}
              className="w-full py-3.5 px-4 text-sm font-bold text-white bg-[#E11D74] hover:bg-pink-700 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
            >
              {isSubmitting
                ? 'Please wait...'
                : mode === 'signup'
                  ? 'Create Account'
                  : mode === 'forgot'
                    ? 'Send Reset Link'
                    : 'Sign In'}
            </button>
          </form>

          {mode !== 'forgot' && (
            <>
              <div className="relative flex items-center justify-center">
                <div className="border-t border-slate-200 w-full" />
                <span className="bg-white px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  OR
                </span>
                <div className="border-t border-slate-200 w-full" />
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isGoogleLoading || isSubmitting}
                className="w-full flex items-center justify-center gap-3 py-3 px-4 text-sm font-bold text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                  />
                </svg>
                <span>{isGoogleLoading ? 'Signing In...' : 'Continue with Google'}</span>
              </button>
            </>
          )}

          {infoMessage && (
            <div className="p-3 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl text-center">
              {infoMessage}
            </div>
          )}

          {authError && (
            <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl text-center">
              {authError}
            </div>
          )}

          <div className="text-center text-xs text-slate-500 pt-1">
            {mode === 'signin' ? (
              <>
                New here?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setAuthError(null);
                    setInfoMessage(null);
                    setMode('signup');
                  }}
                  className="font-bold text-[#E11D74] hover:text-pink-700 cursor-pointer"
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setAuthError(null);
                    setInfoMessage(null);
                    setMode('signin');
                  }}
                  className="font-bold text-[#E11D74] hover:text-pink-700 cursor-pointer"
                >
                  Sign In
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
