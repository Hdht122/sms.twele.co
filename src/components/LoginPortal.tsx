import { useCallback, useEffect, useRef, useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  setPersistence,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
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
import { AppBackground } from './AppBackground';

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
    return 'Email/password sign-in is not enabled yet in Firebase Authentication.';
  }
  if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password')) {
    return 'Invalid email or password. Double-check your details or tap Forgot password?';
  }
  if (msg.includes('auth/user-not-found')) {
    return 'No account found with that email. Switch to Create Account instead.';
  }
  if (msg.includes('auth/email-already-in-use')) {
    return 'An account with this email already exists. Please sign in instead.';
  }
  if (msg.includes('auth/weak-password')) {
    return 'Password should be at least 6 characters.';
  }
  return msg.replace('Firebase: ', '');
}

type PortalMode = 'signin' | 'signup';
type FlowStep = 'entry' | 'email_otp' | 'owner_totp' | 'password_fallback';

interface ActiveOtpSession {
  email: string;
  role: 'staff' | 'user';
  codeLength: 5 | 6;
  expiresInSeconds: number;
  displayName?: string;
  username?: string;
}

interface ActiveOwnerSession {
  email: string;
  totpEnrolled: boolean;
  accountExists: boolean;
}

export function LoginPortal() {
  const [mode, setMode] = useState<PortalMode>('signin');
  const [step, setStep] = useState<FlowStep>('entry');

  // Entry fields
  const [identifier, setIdentifier] = useState(() => loadRememberedIdentifier());
  const [fullName, setFullName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [rememberMe, setRememberMe] = useState(() => Boolean(loadRememberedIdentifier()));

  // Email OTP state (5 digits for Staff Admin, 6 digits for Ordinary User)
  const [otpSession, setOtpSession] = useState<ActiveOtpSession | null>(null);
  const [otpDigits, setOtpDigits] = useState<string[]>([]);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [isResending, setIsResending] = useState(false);

  // Owner TOTP state (mandatory Authenticator, NEVER email OTP)
  const [ownerSession, setOwnerSession] = useState<ActiveOwnerSession | null>(null);
  const [ownerPassword, setOwnerPassword] = useState('');
  const [showOwnerPassword, setShowOwnerPassword] = useState(false);
  const [ownerTotpCode, setOwnerTotpCode] = useState('');
  const [ownerUseBackup, setOwnerUseBackup] = useState(false);

  // Local-preview password fallback (ordinary users only if email provider not yet set)
  const [fallbackEmail, setFallbackEmail] = useState('');
  const [fallbackPassword, setFallbackPassword] = useState('');
  const [showFallbackPassword, setShowFallbackPassword] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const otpInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const lastSubmittedOtpRef = useRef('');

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const resetToEntry = () => {
    setStep('entry');
    setOtpSession(null);
    setOwnerSession(null);
    setOtpDigits([]);
    setOwnerPassword('');
    setOwnerTotpCode('');
    setOwnerUseBackup(false);
    setAuthError(null);
    setInfoMessage(null);
    lastSubmittedOtpRef.current = '';
  };

  const handleInitiateLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    window.scrollTo(0, 0);
    setAuthError(null);
    setInfoMessage(null);

    let cleanEmail = '';
    let normalizedUsername = '';
    let displayName = '';

    if (mode === 'signup') {
      const rawName = fullName.trim();
      normalizedUsername = normalizeUsername(rawName);
      if (rawName && normalizedUsername && !isValidUsername(normalizedUsername)) {
        // Still allow full names with spaces; derive username safely
        normalizedUsername = '';
      }
      displayName = rawName;
      cleanEmail = signupEmail.trim().toLowerCase();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        setAuthError('Please enter a valid Gmail or email address.');
        return;
      }
    } else {
      const rawId = identifier.trim();
      if (!rawId) {
        setAuthError('Enter your email address or username.');
        return;
      }
      setIsSubmitting(true);
      try {
        const resolved = await resolveEmailFromIdentifier(rawId);
        if (!resolved || !resolved.includes('@')) {
          setAuthError('No account found with that username. Enter your email address instead.');
          setIsSubmitting(false);
          return;
        }
        cleanEmail = resolved.trim().toLowerCase();
      } catch {
        setAuthError('Could not look up that username. Try entering your email address.');
        setIsSubmitting(false);
        return;
      }
    }

    setIsSubmitting(true);
    try {
      if (mode === 'signup' && normalizedUsername) {
        const avail = await checkUsernameAvailable(normalizedUsername);
        if (avail.available) {
          savePendingSignupUsername(normalizedUsername);
        } else {
          normalizedUsername = '';
        }
      }

      const res = await fetch('/api/auth/login-initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          mode,
          displayName,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        method?: 'totp' | 'email_otp';
        role?: 'owner' | 'staff' | 'user';
        email?: string;
        totpEnrolled?: boolean;
        accountExists?: boolean;
        codeLength?: number;
        expiresInSeconds?: number;
        cooldownSeconds?: number;
        code?: string;
        error?: string;
      };

      if (
        res.status === 503 &&
        (data.code === 'EMAIL_OTP_NOT_CONFIGURED' || data.code === 'ADMIN_SDK_NOT_CONFIGURED')
      ) {
        // Graceful fallback for non-Owner accounts when preview lacks Resend/Admin keys
        setFallbackEmail(cleanEmail);
        setStep('password_fallback');
        setInfoMessage(
          'Email OTP delivery is not configured on this preview server yet. Sign in with password below.'
        );
        return;
      }

      if (!res.ok || !data.ok) {
        setAuthError(data.error || 'Unable to start sign-in. Please try again.');
        return;
      }

      if (rememberMe) {
        try {
          localStorage.setItem(REMEMBER_KEY, mode === 'signin' ? identifier.trim() : cleanEmail);
        } catch {
          // Ignore storage error
        }
      } else {
        try {
          localStorage.removeItem(REMEMBER_KEY);
        } catch {
          // Ignore storage error
        }
      }

      // TIER 1: OWNER (Mandatory Google/Microsoft Authenticator TOTP)
      if (data.method === 'totp' && data.role === 'owner') {
        setOwnerSession({
          email: data.email || cleanEmail,
          totpEnrolled: Boolean(data.totpEnrolled),
          accountExists: data.accountExists !== false,
        });
        setOwnerPassword('');
        setOwnerTotpCode('');
        setOwnerUseBackup(false);
        setStep('owner_totp');
        return;
      }

      // TIER 2 (Staff Admin - 5 digits) & TIER 3 (Ordinary User - 6 digits)
      const codeLength: 5 | 6 = data.codeLength === 5 ? 5 : 6;
      const resolvedRole: 'staff' | 'user' = data.role === 'staff' ? 'staff' : 'user';
      setOtpSession({
        email: data.email || cleanEmail,
        role: resolvedRole,
        codeLength,
        expiresInSeconds: Number(data.expiresInSeconds ?? (codeLength === 5 ? 300 : 600)),
        displayName,
        username: normalizedUsername,
      });
      setOtpDigits(Array(codeLength).fill(''));
      setResendCooldown(Number(data.cooldownSeconds ?? 60));
      lastSubmittedOtpRef.current = '';
      setInfoMessage(
        resolvedRole === 'staff'
          ? `Sent a 5-digit Staff Admin code to ${cleanEmail} (expires in 5 minutes).`
          : `Sent a 6-digit verification code to ${cleanEmail} (expires in 10 minutes).`
      );
      setStep('email_otp');
      window.setTimeout(() => otpInputRefs.current[0]?.focus(), 80);
    } catch {
      setAuthError('Network error while contacting Twele SMS servers. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyEmailOtp = useCallback(
    async (codeOverride?: string) => {
      if (!otpSession) return;
      const code = (codeOverride ?? otpDigits.join('')).trim();
      if (!new RegExp(`^\\d{${otpSession.codeLength}}$`).test(code)) {
        setAuthError(`Please enter all ${otpSession.codeLength} digits from your email.`);
        return;
      }

      setIsSubmitting(true);
      setAuthError(null);
      try {
        await setPersistence(
          auth,
          rememberMe ? browserLocalPersistence : browserSessionPersistence
        );
        const res = await fetch('/api/auth/verify-email-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: otpSession.email,
            code,
            displayName: otpSession.displayName || '',
            username: otpSession.username || '',
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          customToken?: string;
          uid?: string;
          error?: string;
        };

        if (!res.ok || !data.ok || !data.customToken) {
          setAuthError(data.error || 'Invalid or expired code. Please try again.');
          return;
        }

        const cred = await signInWithCustomToken(auth, data.customToken);
        if (otpSession.username && cred.user.uid) {
          saveLocalUsernameMapping(otpSession.username, otpSession.email);
          void registerUsernameDirectory(otpSession.username, otpSession.email, cred.user.uid);
        }
      } catch (err) {
        setAuthError(formatAuthError(err));
      } finally {
        setIsSubmitting(false);
      }
    },
    [otpSession, otpDigits, rememberMe]
  );

  const handleResendEmailOtp = async () => {
    if (!otpSession || resendCooldown > 0 || isResending) return;
    setIsResending(true);
    setAuthError(null);
    try {
      const res = await fetch('/api/auth/resend-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: otpSession.email,
          displayName: otpSession.displayName || '',
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        cooldownSeconds?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        const waitMatch = (data.error || '').match(/(\d+)s/i);
        if (waitMatch) setResendCooldown(Number(waitMatch[1]));
        setAuthError(data.error || 'Could not resend code right now.');
        return;
      }
      setOtpDigits(Array(otpSession.codeLength).fill(''));
      lastSubmittedOtpRef.current = '';
      setResendCooldown(Number(data.cooldownSeconds ?? 60));
      setInfoMessage(`Fresh ${otpSession.codeLength}-digit code sent to ${otpSession.email}. Previous codes are now invalid.`);
      window.setTimeout(() => otpInputRefs.current[0]?.focus(), 60);
    } catch {
      setAuthError('Network error while resending code.');
    } finally {
      setIsResending(false);
    }
  };

  const handleOwnerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownerSession) return;
    setAuthError(null);
    setInfoMessage(null);

    if (!ownerPassword) {
      setAuthError('Enter your Owner password.');
      return;
    }

    if (ownerSession.totpEnrolled) {
      const cleanCode = ownerTotpCode.trim();
      if (ownerUseBackup) {
        if (cleanCode.replace(/[^a-zA-Z0-9]/g, '').length < 8) {
          setAuthError('Enter a valid 8-character backup recovery code (e.g. A1B2-C3D4).');
          return;
        }
      } else if (!/^\d{6}$/.test(cleanCode.replace(/\s+/g, ''))) {
        setAuthError('Enter the 6-digit code from Google or Microsoft Authenticator.');
        return;
      }
    } else if (ownerPassword.length < 6) {
      setAuthError('Password must be at least 6 characters.');
      return;
    }

    setIsSubmitting(true);
    try {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );

      let signedInUser = auth.currentUser;
      if (ownerSession.accountExists) {
        const cred = await signInWithEmailAndPassword(auth, ownerSession.email, ownerPassword);
        signedInUser = cred.user;
      } else {
        const cred = await createUserWithEmailAndPassword(auth, ownerSession.email, ownerPassword);
        await updateProfile(cred.user, { displayName: 'Twele Owner' });
        signedInUser = cred.user;
      }

      // If TOTP is not yet enrolled, App.tsx immediately launches mandatory OwnerTotpSetupModal
      if (!ownerSession.totpEnrolled || !signedInUser) {
        return;
      }

      // Verify TOTP or Backup Recovery Code with server
      const idToken = await signedInUser.getIdToken();
      const res = await fetch('/api/auth/verify-totp', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          code: ownerTotpCode.trim(),
          isBackupCode: ownerUseBackup,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        customToken?: string;
        error?: string;
      };

      if (!res.ok || !data.ok || !data.customToken) {
        setAuthError(data.error || 'Invalid Authenticator code. Please try again.');
        return;
      }

      await signInWithCustomToken(auth, data.customToken);
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePasswordFallbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!fallbackEmail.includes('@') || fallbackPassword.length < 6) {
      setAuthError('Enter your email and a password of at least 6 characters.');
      return;
    }
    setIsSubmitting(true);
    try {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );
      if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, fallbackEmail, fallbackPassword);
        await updateProfile(cred.user, {
          displayName: fullName.trim() || fallbackEmail.split('@')[0],
        });
      } else {
        await signInWithEmailAndPassword(auth, fallbackEmail, fallbackPassword);
      }
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOwnerForgotPassword = async () => {
    if (!ownerSession?.email) return;
    setAuthError(null);
    setInfoMessage(null);
    try {
      await sendPasswordResetEmail(auth, ownerSession.email);
      setInfoMessage(`Password reset link sent to ${ownerSession.email}.`);
    } catch (err) {
      setAuthError(formatAuthError(err));
    }
  };

  const applyOtpDigits = (nextDigits: string[]) => {
    setOtpDigits(nextDigits);
    setAuthError(null);
    if (!otpSession) return;
    const joined = nextDigits.join('');
    if (
      joined.length === otpSession.codeLength &&
      new RegExp(`^\\d{${otpSession.codeLength}}$`).test(joined) &&
      !isSubmitting &&
      lastSubmittedOtpRef.current !== joined
    ) {
      lastSubmittedOtpRef.current = joined;
      void handleVerifyEmailOtp(joined);
    }
  };

  const handleOtpDigitChange = (index: number, raw: string) => {
    if (!otpSession) return;
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      const next = [...otpDigits];
      next[index] = '';
      setOtpDigits(next);
      setAuthError(null);
      return;
    }
    if (cleaned.length > 1) {
      const next = [...otpDigits];
      for (let i = 0; i < otpSession.codeLength; i += 1) {
        if (cleaned[i]) next[i] = cleaned[i];
      }
      applyOtpDigits(next);
      otpInputRefs.current[Math.min(cleaned.length, otpSession.codeLength - 1)]?.focus();
      return;
    }
    const next = [...otpDigits];
    next[index] = cleaned;
    applyOtpDigits(next);
    if (index < otpSession.codeLength - 1) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!otpSession) return;
    if (e.key === 'Backspace') {
      if (otpDigits[index]) {
        const next = [...otpDigits];
        next[index] = '';
        setOtpDigits(next);
        e.preventDefault();
      } else if (index > 0) {
        const next = [...otpDigits];
        next[index - 1] = '';
        setOtpDigits(next);
        otpInputRefs.current[index - 1]?.focus();
        e.preventDefault();
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < otpSession.codeLength - 1) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    if (!otpSession) return;
    const pasted = e.clipboardData
      .getData('text')
      .replace(/\D/g, '')
      .slice(0, otpSession.codeLength);
    if (!pasted) return;
    e.preventDefault();
    const next = Array(otpSession.codeLength).fill('');
    for (let i = 0; i < pasted.length; i += 1) {
      next[i] = pasted[i];
    }
    applyOtpDigits(next);
    otpInputRefs.current[Math.min(pasted.length, otpSession.codeLength - 1)]?.focus();
  };

  return (
    <div className="relative min-h-screen w-full max-w-full overflow-x-hidden bg-[#0E0A1F] text-white flex flex-col justify-center px-4 py-10">
      <AppBackground />
      <div className="relative z-10 w-full max-w-md mx-auto space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-2.5">
          <div className="w-20 h-20 rounded-2xl overflow-hidden bg-[#5B21B6] shadow-xl shadow-purple-700/35 mx-auto ring-1 ring-purple-400/30">
            <img
              src="/assets/aistudio/IMG_6170_bc7a24d5.jpeg"
              alt="Twele SMS logo"
              className="w-full h-full object-cover object-[50%_46%] scale-[1.08]"
            />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight font-display text-white">
              Twele <span className="text-[#A855F7]">SMS</span>
            </h1>
            <p className="text-xs font-semibold text-purple-300 mt-1">
              Send • Receive • Stay Connected
            </p>
          </div>
        </div>

        {/* Auth Card */}
        <div className="bg-[#16102B]/95 backdrop-blur-xl border border-purple-500/25 rounded-3xl p-6 shadow-2xl shadow-purple-950/60 space-y-5">
          {step === 'entry' && (
            <>
              {/* Mode Switcher */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-white/5 border border-purple-400/15">
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setAuthError(null);
                    setInfoMessage(null);
                  }}
                  className={`py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    mode === 'signin'
                      ? 'bg-gradient-to-r from-[#7C3AED] to-[#E11D74] text-white shadow-md'
                      : 'text-purple-200/75 hover:text-white'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setAuthError(null);
                    setInfoMessage(null);
                  }}
                  className={`py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    mode === 'signup'
                      ? 'bg-gradient-to-r from-[#7C3AED] to-[#E11D74] text-white shadow-md'
                      : 'text-purple-200/75 hover:text-white'
                  }`}
                >
                  Create Account
                </button>
              </div>

              <form onSubmit={handleInitiateLogin} className="space-y-4">
                {mode === 'signup' ? (
                  <>
                    <div className="space-y-1.5">
                      <label htmlFor="signup-name" className="block text-xs font-semibold text-purple-100">
                        Full Name or Username
                      </label>
                      <input
                        id="signup-name"
                        type="text"
                        autoComplete="name"
                        placeholder="e.g. Alex Carter"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full px-4 py-3 rounded-xl bg-white/10 border border-purple-400/25 focus:border-[#E11D74] focus:ring-2 focus:ring-pink-500/25 text-sm text-white placeholder:text-purple-300/40 outline-none"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="signup-email" className="block text-xs font-semibold text-purple-100">
                        Email Address
                      </label>
                      <input
                        id="signup-email"
                        type="email"
                        autoComplete="email"
                        required
                        placeholder="you@gmail.com"
                        value={signupEmail}
                        onChange={(e) => setSignupEmail(e.target.value)}
                        className="w-full px-4 py-3 rounded-xl bg-white/10 border border-purple-400/25 focus:border-[#E11D74] focus:ring-2 focus:ring-pink-500/25 text-sm text-white placeholder:text-purple-300/40 outline-none"
                      />
                    </div>
                  </>
                ) : (
                  <div className="space-y-1.5">
                    <label htmlFor="signin-id" className="block text-xs font-semibold text-purple-100">
                      Email Address or Username
                    </label>
                    <input
                      id="signin-id"
                      type="text"
                      autoComplete="username"
                      required
                      placeholder="you@gmail.com or @username"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      className="w-full px-4 py-3 rounded-xl bg-white/10 border border-purple-400/25 focus:border-[#E11D74] focus:ring-2 focus:ring-pink-500/25 text-sm text-white placeholder:text-purple-300/40 outline-none"
                    />
                  </div>
                )}

                <label className="flex items-center gap-2 text-xs text-purple-200/85 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-purple-400/40 accent-[#E11D74]"
                  />
                  <span>Keep me signed in on this device</span>
                </label>

                {authError && (
                  <div className="rounded-xl bg-red-500/15 border border-red-400/40 px-3.5 py-2.5 text-xs text-red-200 leading-relaxed break-words">
                    {authError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 disabled:opacity-60 text-white text-sm font-bold shadow-lg shadow-pink-600/25 flex items-center justify-center gap-2 cursor-pointer transition-opacity"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Continuing...</span>
                    </>
                  ) : (
                    <>
                      <Mail className="w-4 h-4" />
                      <span>
                        {mode === 'signup' ? 'Send 6-Digit Verification Code' : 'Continue'}
                      </span>
                    </>
                  )}
                </button>

                <p className="text-[11px] text-center text-purple-300/70 leading-relaxed">
                  Passwordless Email OTP for Users &amp; Staff · Mandatory Authenticator 2FA for Owner
                </p>
              </form>
            </>
          )}

          {/* STEP 2A: OWNER MANDATORY TOTP STEP */}
          {step === 'owner_totp' && ownerSession && (
            <form onSubmit={handleOwnerSubmit} className="space-y-4">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={resetToEntry}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-purple-200/80 hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-purple-500/20 border border-purple-400/30 text-[11px] font-bold text-purple-200">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#F472B6]" />
                  <span>Owner Security</span>
                </span>
              </div>

              <div className="text-center space-y-1">
                <h2 className="text-lg font-bold font-display text-white">
                  {ownerSession.totpEnrolled
                    ? 'Owner Authenticator Login'
                    : 'Owner First-Time Setup'}
                </h2>
                <p className="text-xs text-purple-200/80 break-all">{ownerSession.email}</p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="owner-pass" className="block text-xs font-semibold text-purple-100">
                  {ownerSession.accountExists ? 'Owner Password' : 'Create Owner Password'}
                </label>
                <div className="relative">
                  <input
                    id="owner-pass"
                    type={showOwnerPassword ? 'text' : 'password'}
                    autoComplete={ownerSession.accountExists ? 'current-password' : 'new-password'}
                    required
                    placeholder="Enter Owner password"
                    value={ownerPassword}
                    onChange={(e) => setOwnerPassword(e.target.value)}
                    className="w-full px-4 py-3 pr-11 rounded-xl bg-white/10 border border-purple-400/25 focus:border-[#E11D74] focus:ring-2 focus:ring-pink-500/25 text-sm text-white placeholder:text-purple-300/40 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowOwnerPassword((prev) => !prev)}
                    aria-label={showOwnerPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-purple-300/70 hover:text-white cursor-pointer"
                  >
                    {showOwnerPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {ownerSession.totpEnrolled ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="owner-totp"
                      className="text-xs font-semibold text-purple-100 inline-flex items-center gap-1.5"
                    >
                      {ownerUseBackup ? (
                        <KeyRound className="w-3.5 h-3.5 text-[#F472B6]" />
                      ) : (
                        <Smartphone className="w-3.5 h-3.5 text-[#F472B6]" />
                      )}
                      <span>
                        {ownerUseBackup
                          ? '8-Character Backup Recovery Code'
                          : '6-Digit Authenticator Code'}
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setOwnerUseBackup((prev) => !prev);
                        setOwnerTotpCode('');
                        setAuthError(null);
                      }}
                      className="text-[11px] font-bold text-[#F472B6] hover:text-pink-300 cursor-pointer"
                    >
                      {ownerUseBackup ? 'Use 6-digit TOTP' : 'Use backup code'}
                    </button>
                  </div>
                  <input
                    id="owner-totp"
                    type="text"
                    inputMode={ownerUseBackup ? 'text' : 'numeric'}
                    autoComplete="one-time-code"
                    required
                    placeholder={ownerUseBackup ? 'XXXX-XXXX' : '000000'}
                    maxLength={ownerUseBackup ? 12 : 6}
                    value={ownerTotpCode}
                    onChange={(e) =>
                      setOwnerTotpCode(
                        ownerUseBackup
                          ? e.target.value.toUpperCase()
                          : e.target.value.replace(/\D/g, '').slice(0, 6)
                      )
                    }
                    className="w-full px-4 py-3.5 rounded-xl bg-white/10 border border-purple-400/30 focus:border-[#E11D74] focus:ring-2 focus:ring-pink-500/25 text-center font-mono text-xl font-bold tracking-[0.35em] text-white placeholder:text-purple-300/30 outline-none"
                  />
                </div>
              ) : (
                <div className="rounded-xl bg-purple-500/15 border border-purple-400/30 px-3.5 py-2.5 text-xs text-purple-100 leading-relaxed">
                  Next step: you will scan a QR code with Google or Microsoft Authenticator and
                  save your 8 single-use backup codes.
                </div>
              )}

              {infoMessage && (
                <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/35 px-3.5 py-2.5 text-xs text-emerald-200">
                  {infoMessage}
                </div>
              )}

              {authError && (
                <div className="rounded-xl bg-red-500/15 border border-red-400/40 px-3.5 py-2.5 text-xs text-red-200 leading-relaxed break-words">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 disabled:opacity-60 text-white text-sm font-bold shadow-lg shadow-pink-600/25 flex items-center justify-center gap-2 cursor-pointer transition-opacity"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying Owner...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>
                      {ownerSession.totpEnrolled
                        ? 'Verify & Open Owner Dashboard'
                        : 'Continue to Authenticator QR Setup'}
                    </span>
                  </>
                )}
              </button>

              {ownerSession.accountExists && (
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => void handleOwnerForgotPassword()}
                    className="text-xs font-semibold text-purple-300/80 hover:text-white cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
              )}
            </form>
          )}

          {/* STEP 2B: EMAIL OTP STEP (5-digit Staff Admin / 6-digit Ordinary User) */}
          {step === 'email_otp' && otpSession && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleVerifyEmailOtp();
              }}
              className="space-y-4"
            >
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={resetToEntry}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-purple-200/80 hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Change email</span>
                </button>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-purple-500/20 border border-purple-400/30 text-[11px] font-bold text-purple-200">
                  <span>
                    {otpSession.role === 'staff'
                      ? 'Staff Admin · 5-Digit Code'
                      : 'Email OTP · 6-Digit Code'}
                  </span>
                </span>
              </div>

              <div className="text-center space-y-1">
                <h2 className="text-lg font-bold font-display text-white">
                  Enter Verification Code
                </h2>
                <p className="text-xs text-purple-200/80 break-all">
                  Sent to <strong className="text-white">{otpSession.email}</strong>
                </p>
              </div>

              {/* Dynamic 5-box (Staff) or 6-box (User) OTP Inputs */}
              <div className="flex items-center justify-center gap-2 pt-1">
                {otpDigits.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      otpInputRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                    aria-label={`Verification digit ${idx + 1}`}
                    value={digit}
                    disabled={isSubmitting}
                    onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                    onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                    onPaste={handleOtpPaste}
                    onFocus={(e) => e.currentTarget.select()}
                    className={`${
                      otpSession.codeLength === 5 ? 'w-12 h-14' : 'w-11 h-14'
                    } rounded-xl border border-purple-400/35 focus:border-[#E11D74] focus:ring-2 focus:ring-pink-500/30 bg-white/10 text-center text-xl font-mono font-bold text-white outline-none transition-all disabled:opacity-50`}
                  />
                ))}
              </div>

              {infoMessage && !authError && (
                <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/35 px-3.5 py-2.5 text-xs text-emerald-200 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{infoMessage}</span>
                </div>
              )}

              {authError && (
                <div className="rounded-xl bg-red-500/15 border border-red-400/40 px-3.5 py-2.5 text-xs text-red-200 leading-relaxed break-words">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting || otpDigits.join('').length !== otpSession.codeLength}
                className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 disabled:opacity-50 text-white text-sm font-bold shadow-lg shadow-pink-600/25 flex items-center justify-center gap-2 cursor-pointer transition-opacity"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying Code...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>
                      {otpSession.role === 'staff'
                        ? 'Verify & Open Staff Dashboard'
                        : 'Verify & Open Dashboard'}
                    </span>
                  </>
                )}
              </button>

              <div className="text-center pt-1">
                <button
                  type="button"
                  disabled={resendCooldown > 0 || isResending}
                  onClick={() => void handleResendEmailOtp()}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#F472B6] hover:text-pink-300 disabled:text-purple-300/45 cursor-pointer disabled:cursor-not-allowed"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isResending ? 'animate-spin' : ''}`} />
                  <span>
                    {isResending
                      ? 'Sending fresh code...'
                      : resendCooldown > 0
                        ? `Resend code in ${resendCooldown}s`
                        : 'Resend Verification Code'}
                  </span>
                </button>
              </div>
            </form>
          )}

          {/* Preview-only fallback when RESEND_API_KEY / FIREBASE_SERVICE_ACCOUNT are not configured */}
          {step === 'password_fallback' && (
            <form onSubmit={handlePasswordFallbackSubmit} className="space-y-4">
              <button
                type="button"
                onClick={resetToEntry}
                className="inline-flex items-center gap-1 text-xs font-semibold text-purple-200/80 hover:text-white cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>

              {infoMessage && (
                <div className="rounded-xl bg-amber-500/15 border border-amber-400/35 px-3.5 py-2.5 text-xs text-amber-200 leading-relaxed">
                  {infoMessage}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-purple-100">Email</label>
                <input
                  type="email"
                  required
                  value={fallbackEmail}
                  onChange={(e) => setFallbackEmail(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl bg-white/10 border border-purple-400/25 text-sm text-white outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-purple-100">Password</label>
                <div className="relative">
                  <input
                    type={showFallbackPassword ? 'text' : 'password'}
                    required
                    value={fallbackPassword}
                    onChange={(e) => setFallbackPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full px-4 py-3 pr-11 rounded-xl bg-white/10 border border-purple-400/25 text-sm text-white outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowFallbackPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-purple-300/70 hover:text-white cursor-pointer"
                  >
                    {showFallbackPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {authError && (
                <div className="rounded-xl bg-red-500/15 border border-red-400/40 px-3.5 py-2.5 text-xs text-red-200">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#E11D74] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
              >
                {isSubmitting ? 'Signing in...' : mode === 'signup' ? 'Create Account' : 'Sign In'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
