import { useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import { ArrowRight, CheckCircle2, Eye, EyeOff, Loader2, Lock, Mail, User as UserIcon } from 'lucide-react';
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
  return msg.replace('Firebase: ', '');
}

type PortalMode = 'signin' | 'signup';

export function LoginPortal() {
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
  const [authError, setAuthError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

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
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );

      if (mode === 'signin') {
        const rawId = identifier.trim();
        if (!rawId) {
          setAuthError('Enter your email address or username.');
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
                      className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#7C3AED] focus:ring-4 focus:ring-purple-500/15 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all"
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
                      autoComplete="email"
                      required
                      placeholder="you@example.com"
                      value={signupEmail}
                      onChange={(e) => setSignupEmail(e.target.value)}
                      className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#7C3AED] focus:ring-4 focus:ring-purple-500/15 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all"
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
                    autoComplete="username"
                    required
                    placeholder="you@example.com or @username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#7C3AED] focus:ring-4 focus:ring-purple-500/15 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all"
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
                  required
                  minLength={6}
                  placeholder={mode === 'signup' ? 'Create a password' : 'Enter your password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-11 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#7C3AED] focus:ring-4 focus:ring-purple-500/15 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all"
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
                    required
                    minLength={6}
                    placeholder="Confirm password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full pl-10 pr-11 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#7C3AED] focus:ring-4 focus:ring-purple-500/15 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all"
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
              disabled={isSubmitting}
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
        </div>
      </div>
    </div>
  );
}
