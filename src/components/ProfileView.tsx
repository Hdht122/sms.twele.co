import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowLeft,
  Calendar,
  Camera,
  Check,
  Copy,
  KeyRound,
  LogOut,
  Mail,
  Pencil,
  ShieldCheck,
  Trash2,
  User,
} from 'lucide-react';
import { authedFetchJson } from '../lib/authedFetch';
import { toUserFriendlyError } from '../lib/errorFormat';
import { isValidUsername, normalizeUsername } from '../lib/usernameAuth';
import {
  updateLocalBiometricDisplayName,
  updateLocalBiometricUsername,
} from '../lib/webauthnClient';
import type { UserProfile } from '../types';
import { BiometricPasskeyCard } from './BiometricPasskeyCard';
import { PasswordResetFlow } from './PasswordResetFlow';

interface ProfileViewProps {
  userProfile: UserProfile;
  onUpdateDisplayName: (displayName: string) => Promise<void>;
  onUpdateUsername: (username: string) => Promise<string>;
  onUpdatePhotoURL: (photoURL: string | null) => Promise<void>;
  onBackHome: () => void;
  onCopyToast: (msg: string) => void;
  onSignOut: () => Promise<void>;
}

async function resizeImageToSquareDataUrl(file: File, size = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Unable to process image on this device.'));
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function ProfileView({
  userProfile,
  onUpdateDisplayName,
  onUpdateUsername,
  onUpdatePhotoURL,
  onBackHome,
  onCopyToast,
  onSignOut,
}: ProfileViewProps) {
  const [nameDraft, setNameDraft] = useState(userProfile.displayName);
  const [isSaving, setIsSaving] = useState(false);

  const [isEditingUsername, setIsEditingUsername] = useState(false);
  const [usernameDraft, setUsernameDraft] = useState(userProfile.username);
  const [isSavingUsername, setIsSavingUsername] = useState(false);
  const [usernameError, setUsernameError] = useState<string | null>(null);

  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [photoLoadFailed, setPhotoLoadFailed] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [copiedUsername, setCopiedUsername] = useState(false);

  useEffect(() => {
    setNameDraft(userProfile.displayName);
  }, [userProfile.displayName]);

  useEffect(() => {
    setUsernameDraft(userProfile.username);
  }, [userProfile.username]);

  useEffect(() => {
    setPhotoLoadFailed(false);
  }, [userProfile.photoURL]);

  const handlePhotoSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      onCopyToast('Please select an image file');
      return;
    }

    setIsUploadingPhoto(true);
    try {
      const dataUrl = await resizeImageToSquareDataUrl(file, 256);
      const { res, data: parsed } = await authedFetchJson<{
        photoURL?: string;
        error?: string;
      }>('/api/profile/avatar', {
        method: 'POST',
        body: JSON.stringify({
          uid: userProfile.uid,
          dataUrl,
        }),
      });
      if (!res.ok || !parsed.photoURL) {
        throw new Error(parsed.error || 'Could not upload profile picture.');
      }
      await onUpdatePhotoURL(parsed.photoURL);
      setPhotoLoadFailed(false);
      onCopyToast('Profile picture updated');
    } catch (err) {
      onCopyToast(
        toUserFriendlyError(err, 'Unable to upload profile picture right now.')
      );
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleRemovePhoto = async () => {
    setIsUploadingPhoto(true);
    try {
      await onUpdatePhotoURL(null);
      onCopyToast('Profile picture removed');
    } catch {
      onCopyToast('Unable to remove profile picture right now');
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleSaveName = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = nameDraft.trim();
    if (!trimmed || trimmed === userProfile.displayName) return;
    setIsSaving(true);
    try {
      await onUpdateDisplayName(trimmed);
      updateLocalBiometricDisplayName(userProfile.uid, trimmed);
      onCopyToast('Profile name updated');
    } catch (err) {
      onCopyToast(toUserFriendlyError(err, 'Unable to update profile name right now.'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveUsername = async (e: FormEvent) => {
    e.preventDefault();
    setUsernameError(null);
    const normalized = normalizeUsername(usernameDraft);
    if (!isValidUsername(normalized)) {
      setUsernameError('Use 3–30 characters: letters, numbers, dots, underscores, or hyphens.');
      return;
    }
    if (normalized === userProfile.username) {
      setIsEditingUsername(false);
      return;
    }
    setIsSavingUsername(true);
    try {
      const saved = await onUpdateUsername(normalized);
      updateLocalBiometricUsername(userProfile.uid, saved);
      setUsernameDraft(saved);
      setIsEditingUsername(false);
      onCopyToast(`Username updated to @${saved}`);
    } catch (err) {
      setUsernameError(
        toUserFriendlyError(err, 'Unable to update username right now.')
      );
    } finally {
      setIsSavingUsername(false);
    }
  };

  const handleCopyUsername = () => {
    navigator.clipboard.writeText(userProfile.username);
    setCopiedUsername(true);
    onCopyToast('Username copied');
    setTimeout(() => setCopiedUsername(false), 1500);
  };

  const memberSince = new Date(userProfile.createdAt).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const hasPhoto = Boolean(userProfile.photoURL && !photoLoadFailed);

  return (
    <div className="max-w-xl mx-auto px-4 py-5 space-y-4 pb-24">
      <button
        type="button"
        onClick={onBackHome}
        className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 bg-white/90 hover:bg-white rounded-xl shadow-xs text-xs font-semibold text-slate-800 cursor-pointer transition-colors"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to Home</span>
      </button>

      <div>
        <h1 className="text-xl font-bold text-slate-900 font-display">User Profile</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          View and manage your TweleSMS account details and security.
        </p>
      </div>

      {/* User Summary Card with Profile Picture Upload */}
      <section className="bg-white border border-slate-100 shadow-sm rounded-3xl p-5 flex items-center gap-4">
        <div className="relative shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handlePhotoSelect}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploadingPhoto}
            aria-label="Change profile picture"
            className="relative w-16 h-16 rounded-2xl overflow-hidden bg-gradient-to-br from-[#7C3AED] to-[#6D28D9] text-white flex items-center justify-center shadow-sm cursor-pointer group disabled:opacity-60"
          >
            {hasPhoto ? (
              <img
                src={userProfile.photoURL || ''}
                alt={userProfile.displayName}
                onError={() => setPhotoLoadFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <User className="w-7 h-7" />
            )}
            <span className="absolute inset-0 bg-slate-900/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
              <Camera className="w-5 h-5 text-white" />
            </span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploadingPhoto}
            aria-label="Upload profile picture"
            className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#7C3AED] hover:bg-purple-700 text-white border-2 border-white shadow-sm flex items-center justify-center cursor-pointer transition-colors disabled:opacity-60"
          >
            <Camera className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="min-w-0 flex-1">
          <div className="text-base font-bold text-slate-900 truncate font-display">
            {userProfile.displayName}
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-500 truncate mt-0.5">
            <Mail className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{userProfile.email}</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#F5F3FF] text-[#6D28D9] border border-[#DDD6FE] text-[11px] font-semibold">
              <ShieldCheck className="w-3 h-3" />
              <span>Verified Account</span>
            </span>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploadingPhoto}
              className="text-[11px] font-semibold text-[#7C3AED] hover:text-purple-800 cursor-pointer disabled:opacity-60"
            >
              {isUploadingPhoto ? 'Uploading...' : hasPhoto ? 'Change photo' : 'Add photo'}
            </button>
            {hasPhoto && !isUploadingPhoto && (
              <button
                type="button"
                onClick={handleRemovePhoto}
                aria-label="Remove profile picture"
                className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-slate-400 hover:text-red-600 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>Remove</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Personal Information */}
      <section className="bg-white border border-slate-100 shadow-sm rounded-3xl p-5 space-y-4">
        <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Personal Details
        </div>

        <form onSubmit={handleSaveName} className="space-y-2">
          <label
            htmlFor="profile-display-name"
            className="block text-xs font-semibold text-slate-700"
          >
            Display Name
          </label>
          <div className="flex items-center gap-2">
            <input
              id="profile-display-name"
              type="text"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              maxLength={100}
              className="flex-1 min-w-0 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#7C3AED]"
            />
            <button
              type="submit"
              disabled={isSaving || !nameDraft.trim() || nameDraft.trim() === userProfile.displayName}
              className="px-4 py-2.5 text-xs font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 rounded-xl cursor-pointer shrink-0 transition-colors"
            >
              {isSaving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>

        <div className="divide-y divide-slate-100 text-xs pt-1">
          <div className="py-3 flex items-center justify-between gap-3">
            <span className="text-slate-500">Email Address</span>
            <span className="font-semibold text-slate-900 truncate">{userProfile.email}</span>
          </div>

          <div className="py-3 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500">Username</span>
              {!isEditingUsername && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopyUsername}
                    className="inline-flex items-center gap-1.5 font-mono text-slate-900 font-semibold hover:text-[#7C3AED] cursor-pointer"
                  >
                    <span>@{userProfile.username}</span>
                    {copiedUsername ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUsernameDraft(userProfile.username);
                      setUsernameError(null);
                      setIsEditingUsername(true);
                    }}
                    aria-label="Edit username"
                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-[#F5F3FF] text-slate-600 hover:text-[#7C3AED] cursor-pointer transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {isEditingUsername && (
              <form onSubmit={handleSaveUsername} className="space-y-2 pt-1">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-mono text-sm">
                      @
                    </span>
                    <input
                      type="text"
                      value={usernameDraft}
                      onChange={(e) => {
                        setUsernameDraft(e.target.value.replace(/^@+/, ''));
                        setUsernameError(null);
                      }}
                      maxLength={30}
                      placeholder="your_username"
                      className="w-full pl-7 pr-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#7C3AED]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isSavingUsername}
                    className="px-3.5 py-2 text-xs font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 rounded-xl cursor-pointer shrink-0 transition-colors"
                  >
                    {isSavingUsername ? 'Saving...' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingUsername(false);
                      setUsernameError(null);
                    }}
                    className="px-3 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer shrink-0 transition-colors"
                  >
                    Cancel
                  </button>
                </div>
                {usernameError && (
                  <p className="text-[11px] text-red-600 font-medium">{usernameError}</p>
                )}
              </form>
            )}
          </div>

          <div className="py-3 flex items-center justify-between gap-3">
            <span className="text-slate-500 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              <span>Member Since</span>
            </span>
            <span className="font-semibold text-slate-900">{memberSince}</span>
          </div>
        </div>
      </section>

      {/* Login Settings: OPay-Style Face ID / Biometrics Toggle */}
      <BiometricPasskeyCard
        displayName={userProfile.displayName}
        username={userProfile.username}
        email={userProfile.email}
        role="user"
        onToast={onCopyToast}
      />

      {/* Account Security */}
      <section className="bg-white border border-slate-100 shadow-sm rounded-3xl p-4 flex items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="text-xs font-bold text-slate-900">Password &amp; Security</div>
          <p className="text-[11px] text-slate-500">
            Reset your password using a 6-digit code sent to your email.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIsResetModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer shrink-0 transition-colors"
        >
          <KeyRound className="w-3.5 h-3.5 text-[#7C3AED]" />
          <span>Reset Password</span>
        </button>
      </section>

      {isResetModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Reset Password"
          onClick={() => setIsResetModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white border border-purple-100 rounded-3xl p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <PasswordResetFlow
              lockedEmail={userProfile.email}
              autoSendOnMount
              onCancel={() => setIsResetModalOpen(false)}
              onSuccess={() => {
                setIsResetModalOpen(false);
                onCopyToast('Your TweleSMS password has been updated');
              }}
            />
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={onSignOut}
        className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 text-xs font-semibold text-red-600 hover:bg-red-50 bg-white border border-slate-200 rounded-2xl cursor-pointer transition-colors"
      >
        <LogOut className="w-4 h-4" />
        <span>Sign Out</span>
      </button>
    </div>
  );
}
