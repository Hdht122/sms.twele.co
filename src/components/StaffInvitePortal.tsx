import { useState, type FormEvent } from 'react';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  setPersistence,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react';
import { auth } from '../firebase';
import { toUserFriendlyError } from '../lib/errorFormat';
import { acceptStaffInvite, ensureUserProfile } from '../services/firestoreService';
import { AppBackground } from './AppBackground';

interface StaffInvitePortalProps {
  inviteToken: string;
  invitedEmail: string;
  currentUser: User | null;
  onAccepted: (user: User) => Promise<void>;
  onCancel: () => void;
}

function formatInviteError(error: unknown): string {
  const msg = error instanceof Error ? error.message : '';
  if (msg.includes('auth/operation-not-allowed')) {
    return 'Password sign-in is currently unavailable. Please contact the platform Owner.';
  }
  if (msg.includes('auth/email-already-in-use')) {
    return 'An account with this email already exists. Tap "Already have a password? Sign in & activate" below.';
  }
  if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password')) {
    return 'Incorrect password for this email address.';
  }
  if (msg.includes('auth/weak-password')) {
    return 'Password must be at least 6 characters long.';
  }
  if (msg.includes('Missing or insufficient permissions')) {
    return 'This invite link is invalid, expired, or has already been revoked by the Owner.';
  }
  return toUserFriendlyError(error, 'Unable to activate Staff Admin invite. Please try again.');
}

export function StaffInvitePortal({
  inviteToken,
  invitedEmail,
  currentUser,
  onAccepted,
  onCancel,
}: StaffInvitePortalProps) {
  const cleanInvitedEmail = invitedEmail.trim().toLowerCase();
  const [mode, setMode] = useState<'create' | 'signin'>('create');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isDifferentUserSignedIn =
    Boolean(currentUser?.email) &&
    currentUser!.email!.toLowerCase() !== cleanInvitedEmail;

  const isInvitedUserAlreadySignedIn =
    Boolean(currentUser?.email) &&
    currentUser!.email!.toLowerCase() === cleanInvitedEmail;

  const handleSignOutCurrent = async () => {
    setError(null);
    await signOut(auth);
  };

  const completeInviteActivation = async (signedInUser: User, explicitName?: string): Promise<User> => {
    await ensureUserProfile(signedInUser);
    const idToken = await signedInUser.getIdToken();
    const res = await fetch('/api/auth/staff/complete-invite', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        token: inviteToken,
        displayName: (explicitName || signedInUser.displayName || '').trim(),
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      customToken?: string;
      code?: string;
      error?: string;
    };

    if (res.ok && data.ok) {
      if (data.customToken) {
        const cred = await signInWithCustomToken(auth, data.customToken);
        return cred.user;
      }
      return signedInUser;
    }

    // Fallback to client Firestore only if server Admin SDK isn't provisioned in preview
    if (res.status === 503 && data.code === 'ADMIN_SDK_NOT_CONFIGURED') {
      await acceptStaffInvite(signedInUser, inviteToken);
      return signedInUser;
    }

    throw new Error(data.error || 'Unable to activate Staff Admin invite.');
  };

  const handleActivateAlreadySignedIn = async () => {
    if (!currentUser) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const activatedUser = await completeInviteActivation(currentUser);
      await onAccepted(activatedUser);
    } catch (err) {
      setError(formatInviteError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!cleanInvitedEmail || !cleanInvitedEmail.includes('@')) {
      setError('Invalid invite email in link. Ask the Owner to generate a fresh invite link.');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    if (mode === 'create' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      try {
        await setPersistence(auth, browserLocalPersistence);
      } catch {
        // Fallback cleanly inside restricted preview iframes
      }

      let signedInUser: User;
      let staffDisplayName = '';
      if (mode === 'create') {
        const cred = await createUserWithEmailAndPassword(auth, cleanInvitedEmail, password);
        staffDisplayName = fullName.trim() || cleanInvitedEmail.split('@')[0] || 'Staff Admin';
        await updateProfile(cred.user, { displayName: staffDisplayName });
        signedInUser = cred.user;
      } else {
        const cred = await signInWithEmailAndPassword(auth, cleanInvitedEmail, password);
        staffDisplayName = cred.user.displayName || cleanInvitedEmail.split('@')[0] || 'Staff Admin';
        signedInUser = cred.user;
      }

      const activatedUser = await completeInviteActivation(signedInUser, staffDisplayName);
      await onAccepted(activatedUser);
    } catch (err) {
      const msg = formatInviteError(err);
      setError(msg);
      if (err instanceof Error && err.message.includes('auth/email-already-in-use')) {
        setMode('signin');
      }
    } finally {
      setIsSubmitting(false);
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
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-100 text-[#7C3AED] text-[11px] font-bold mb-2">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Staff Admin Invitation</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight font-display text-slate-900">
              Twele <span className="text-[#7C3AED]">SMS</span>
            </h1>
          </div>
        </div>

        <div className="bg-white/95 backdrop-blur-md border border-purple-100 rounded-3xl p-6 space-y-5 shadow-xl shadow-purple-900/5">
          {isDifferentUserSignedIn ? (
            <div className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-bold text-slate-900 font-display">
                  Switch account to accept invite
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  You are currently signed in as{' '}
                  <span className="font-semibold text-slate-900">{currentUser?.email}</span>. This
                  Staff Admin invite link is for{' '}
                  <span className="font-semibold text-[#7C3AED]">{cleanInvitedEmail}</span>.
                </p>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => void handleSignOutCurrent()}
                  className="w-full py-3 px-4 text-sm font-bold text-white bg-[#E11D74] hover:bg-pink-700 rounded-xl transition-colors cursor-pointer"
                >
                  Sign Out &amp; Continue Invite
                </button>
                <button
                  type="button"
                  onClick={onCancel}
                  className="w-full py-2.5 px-4 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
                >
                  Return to App
                </button>
              </div>
            </div>
          ) : isInvitedUserAlreadySignedIn ? (
            <div className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-bold text-slate-900 font-display">
                  Activate Staff Admin Access
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  You are signed in as{' '}
                  <span className="font-semibold text-slate-900">{cleanInvitedEmail}</span>. Tap
                  below to activate your Staff Admin dashboard access.
                </p>
              </div>

              {error && (
                <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl text-center">
                  {error}
                </div>
              )}

              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void handleActivateAlreadySignedIn()}
                className="w-full py-3.5 px-4 text-sm font-bold text-white bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 disabled:opacity-60 rounded-xl transition-opacity cursor-pointer"
              >
                {isSubmitting ? 'Activating...' : 'Activate Staff Admin Account'}
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="w-full py-2.5 px-4 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <>
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-slate-900 font-display">
                  {mode === 'create'
                    ? 'Create your Staff password'
                    : 'Sign in to activate Staff access'}
                </h2>
                <p className="text-xs text-slate-500">
                  {mode === 'create'
                    ? 'Set a password for your invited email to sign in as the Second Admin (Staff).'
                    : 'Enter your existing password for this invited email to activate Staff access.'}
                </p>
              </div>

              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Invited Email Address
                  </label>
                  <div className="flex items-center gap-2 px-3.5 py-2.5 text-sm bg-purple-50/70 border border-purple-200 rounded-xl text-slate-900 font-semibold">
                    <Mail className="w-4 h-4 text-[#7C3AED] shrink-0" />
                    <span className="truncate">{cleanInvitedEmail}</span>
                  </div>
                </div>

                {mode === 'create' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="staff-full-name"
                      className="block text-[11px] font-bold uppercase tracking-wider text-slate-600"
                    >
                      Your Name (Optional)
                    </label>
                    <input
                      id="staff-full-name"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Support Manager"
                      className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#7C3AED]"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="staff-password"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-600"
                  >
                    {mode === 'create' ? 'Create Password' : 'Password'}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="staff-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full pl-10 pr-10 py-2.5 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#7C3AED]"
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

                {mode === 'create' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="staff-confirm-password"
                      className="block text-[11px] font-bold uppercase tracking-wider text-slate-600"
                    >
                      Confirm Password
                    </label>
                    <input
                      id="staff-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your password"
                      className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#7C3AED]"
                    />
                  </div>
                )}

                {error && (
                  <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl text-center">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-3.5 px-4 text-sm font-bold text-white bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 disabled:opacity-60 rounded-xl transition-opacity cursor-pointer"
                >
                  {isSubmitting
                    ? 'Activating Staff Access...'
                    : mode === 'create'
                      ? 'Create Password & Sign In as Staff'
                      : 'Sign In & Activate Staff Access'}
                </button>
              </form>

              <div className="text-center space-y-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode((prev) => (prev === 'create' ? 'signin' : 'create'));
                  }}
                  className="text-xs font-bold text-[#7C3AED] hover:text-purple-800 cursor-pointer"
                >
                  {mode === 'create'
                    ? 'Already have a password for this email? Sign in & activate'
                    : 'New to Twele SMS? Create password instead'}
                </button>
                <div>
                  <button
                    type="button"
                    onClick={onCancel}
                    className="text-[11px] font-semibold text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    Go to regular Sign In
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
