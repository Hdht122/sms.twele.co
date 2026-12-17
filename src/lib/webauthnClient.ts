import {
  browserSupportsWebAuthn,
  platformAuthenticatorIsAvailable,
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import {
  browserLocalPersistence,
  setPersistence,
  signInWithCustomToken,
} from 'firebase/auth';
import { auth } from '../firebase';

export interface RegisteredPasskey {
  credentialId: string;
  deviceName: string;
  transports: string[];
  createdAt: string;
  lastUsedAt: string;
}

export interface LocalBiometricProfile {
  uid: string;
  displayName: string;
  username?: string;
  email: string;
  role: 'user' | 'staff' | 'owner';
  credentialId: string;
  deviceName: string;
  enrolledAt: string;
}

const LOCAL_BIOMETRIC_PROFILE_KEY = 'twelesms_biometric_device_v1';
export const BIOMETRIC_PROFILE_UPDATED_EVENT = 'twelesms:biometric-profile-updated';

function emitBiometricProfileUpdated(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(BIOMETRIC_PROFILE_UPDATED_EVENT));
  } catch {
    // Ignore event dispatch errors
  }
}

export function loadLocalBiometricProfile(): LocalBiometricProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_BIOMETRIC_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalBiometricProfile>;
    if (
      !parsed ||
      typeof parsed.uid !== 'string' ||
      !parsed.uid.trim() ||
      typeof parsed.email !== 'string' ||
      !parsed.email.includes('@') ||
      typeof parsed.credentialId !== 'string' ||
      !parsed.credentialId.trim()
    ) {
      return null;
    }
    const role =
      parsed.role === 'owner' || parsed.role === 'staff' || parsed.role === 'user'
        ? parsed.role
        : 'user';
    const fallbackName = parsed.email.split('@')[0] || 'User';
    return {
      uid: parsed.uid.trim(),
      displayName:
        typeof parsed.displayName === 'string' && parsed.displayName.trim()
          ? parsed.displayName.trim()
          : fallbackName,
      username:
        typeof parsed.username === 'string' && parsed.username.trim()
          ? parsed.username.trim().replace(/^@+/, '')
          : undefined,
      email: parsed.email.trim().toLowerCase(),
      role,
      credentialId: parsed.credentialId.trim(),
      deviceName:
        typeof parsed.deviceName === 'string' && parsed.deviceName.trim()
          ? parsed.deviceName.trim()
          : detectClientDeviceLabel(),
      enrolledAt:
        typeof parsed.enrolledAt === 'string' && parsed.enrolledAt.trim()
          ? parsed.enrolledAt
          : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveLocalBiometricProfile(profile: LocalBiometricProfile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_BIOMETRIC_PROFILE_KEY, JSON.stringify(profile));
    emitBiometricProfileUpdated();
  } catch {
    // Ignore restricted storage errors
  }
}

export function clearLocalBiometricProfile(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LOCAL_BIOMETRIC_PROFILE_KEY);
    emitBiometricProfileUpdated();
  } catch {
    // Ignore restricted storage errors
  }
}

export function updateLocalBiometricDisplayName(uid: string, displayName: string): void {
  const existing = loadLocalBiometricProfile();
  if (!existing || existing.uid !== uid) return;
  const clean = displayName.trim();
  if (!clean) return;
  saveLocalBiometricProfile({ ...existing, displayName: clean });
}

export function updateLocalBiometricUsername(uid: string, username: string): void {
  const existing = loadLocalBiometricProfile();
  if (!existing || existing.uid !== uid) return;
  const clean = username.trim().replace(/^@+/, '');
  if (!clean) return;
  saveLocalBiometricProfile({ ...existing, username: clean });
}

export function maskEmailForUnlock(email: string): string {
  const clean = email.trim().toLowerCase();
  const atIndex = clean.indexOf('@');
  if (atIndex <= 1) return clean;
  const local = clean.slice(0, atIndex);
  const domain = clean.slice(atIndex);
  if (local.length <= 2) return `${local[0]}*${domain}`;
  return `${local.slice(0, 2)}${'•'.repeat(Math.min(4, local.length - 2))}${local.slice(-1)}${domain}`;
}

export async function isPlatformBiometricsAvailable(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!browserSupportsWebAuthn()) return false;
  try {
    if (
      typeof PublicKeyCredential !== 'undefined' &&
      typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function'
    ) {
      return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
    return await platformAuthenticatorIsAvailable();
  } catch {
    return false;
  }
}

export function detectClientDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'This Device';
  const ua = navigator.userAgent || '';
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'MacBook';
  if (/Android/i.test(ua)) return 'Android Device';
  if (/Windows NT/i.test(ua)) return 'Windows PC';
  return 'Trusted Device';
}

export function isBiometricCancellationError(err: unknown): boolean {
  if (!err) return false;
  const name =
    typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name || '') : '';
  const code =
    typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const msg = err instanceof Error ? err.message : String(err);
  return (
    name === 'NotAllowedError' ||
    name === 'AbortError' ||
    code === 'ERROR_CEREMONY_ABORTED' ||
    /cancel|abort|not allowed|timed out|user denied|gesture/i.test(msg)
  );
}

export function isBiometricPreviouslyRegisteredError(err: unknown): boolean {
  if (!err) return false;
  const name =
    typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name || '') : '';
  const code =
    typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const msg = err instanceof Error ? err.message : String(err);
  return (
    name === 'InvalidStateError' ||
    code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED' ||
    /ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED|InvalidStateError|previously registered|already registered/i.test(
      msg
    )
  );
}

export function formatBiometricError(err: unknown, context: 'signin' | 'register'): string {
  if (isBiometricCancellationError(err)) {
    return context === 'signin'
      ? 'Biometric sign-in canceled. You can sign in using your password.'
      : 'Biometric setup was canceled. You can enable it anytime in your settings.';
  }
  if (isBiometricPreviouslyRegisteredError(err)) {
    return 'This device is already registered for Face ID / Biometrics.';
  }
  const msg = err instanceof Error ? err.message : String(err || '');
  if (/not supported|NotSupportedError|SecurityError/i.test(msg)) {
    return 'Biometric authentication is not available in this browser window. Open sms.twele.co directly on a supported device.';
  }
  if (/FIREBASE_SERVICE_ACCOUNT|server database configuration/i.test(msg)) {
    return 'Biometric sign-in is temporarily unavailable right now. Please sign in with your email and password.';
  }
  return msg.trim() || (context === 'signin'
    ? 'Biometric sign-in canceled. You can sign in using your password.'
    : 'Unable to enable Biometric Sign-In right now. Please try again.');
}

async function getBearerHeader(): Promise<Record<string, string>> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Your session has expired. Please sign in again.');
  }
  const idToken = await currentUser.getIdToken();
  return {
    Authorization: `Bearer ${idToken}`,
    'Content-Type': 'application/json',
  };
}

export async function fetchRegisteredPasskeys(): Promise<{
  passkeys: RegisteredPasskey[];
  configured: boolean;
}> {
  const headers = await getBearerHeader();
  const res = await fetch('/api/auth/webauthn/passkeys', { headers });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    passkeys?: RegisteredPasskey[];
    configured?: boolean;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to load biometric devices.');
  }
  return {
    passkeys: Array.isArray(data.passkeys) ? data.passkeys : [],
    configured: data.configured !== false,
  };
}

export async function registerBiometricPasskey(): Promise<{
  message: string;
  passkey: RegisteredPasskey;
}> {
  const headers = await getBearerHeader();

  const optionsRes = await fetch('/api/auth/webauthn/register-options', {
    method: 'POST',
    headers,
    body: JSON.stringify({}),
  });
  const optionsData = (await optionsRes.json().catch(() => ({}))) as
    | PublicKeyCredentialCreationOptionsJSON
    | { error?: string };

  if (!optionsRes.ok || !('challenge' in optionsData)) {
    throw new Error(
      ('error' in optionsData && optionsData.error) || 'Unable to start biometric setup.'
    );
  }

  const attestationResponse = await startRegistration({ optionsJSON: optionsData });

  const verifyRes = await fetch('/api/auth/webauthn/verify-registration', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...attestationResponse,
      deviceName: detectClientDeviceLabel(),
    }),
  });
  const verifyData = (await verifyRes.json().catch(() => ({}))) as {
    success?: boolean;
    message?: string;
    passkey?: RegisteredPasskey;
    error?: string;
  };

  if (!verifyRes.ok || !verifyData.success || !verifyData.passkey) {
    throw new Error(verifyData.error || 'Could not complete biometric setup.');
  }

  return {
    message: verifyData.message || 'Biometric login enabled successfully!',
    passkey: verifyData.passkey,
  };
}

export async function removeRegisteredPasskey(credentialId: string): Promise<void> {
  const headers = await getBearerHeader();
  const res = await fetch(
    `/api/auth/webauthn/passkeys/${encodeURIComponent(credentialId)}`,
    {
      method: 'DELETE',
      headers,
    }
  );
  if (res.status === 404) {
    // Already removed on server — treat as cleanly turned off
    return;
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to remove biometric device.');
  }
}

const BIOMETRIC_SESSION_UNLOCK_KEY = 'twelesms_biometric_session_unlocked_v1';

export function markBiometricSessionUnlocked(uid: string): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.sessionStorage.setItem(BIOMETRIC_SESSION_UNLOCK_KEY, uid);
  } catch {
    // Ignore storage restrictions
  }
}

export function isBiometricSessionUnlockedForUid(uid: string): boolean {
  if (typeof window === 'undefined' || !uid) return false;
  try {
    return window.sessionStorage.getItem(BIOMETRIC_SESSION_UNLOCK_KEY) === uid;
  } catch {
    return false;
  }
}

export function clearBiometricSessionUnlocked(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(BIOMETRIC_SESSION_UNLOCK_KEY);
  } catch {
    // Ignore storage restrictions
  }
}

export async function prefetchBiometricAuthOptions(
  email?: string
): Promise<PublicKeyCredentialRequestOptionsJSON> {
  const cleanEmail = (email || '').trim().toLowerCase();
  const optionsRes = await fetch('/api/auth/webauthn/auth-options', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cleanEmail ? { email: cleanEmail } : {}),
  });
  const optionsData = (await optionsRes.json().catch(() => ({}))) as
    | PublicKeyCredentialRequestOptionsJSON
    | { error?: string };

  if (!optionsRes.ok || !('challenge' in optionsData)) {
    throw new Error(
      ('error' in optionsData && optionsData.error) || 'Unable to start biometric sign-in.'
    );
  }
  return optionsData;
}

export async function signInWithBiometricPasskey(
  email?: string,
  prefetchedOptions?: PublicKeyCredentialRequestOptionsJSON | null
): Promise<{
  role: 'owner' | 'staff' | 'user';
  email: string;
  redirectTo: string;
}> {
  const cleanEmail = (email || '').trim().toLowerCase();
  const optionsData = prefetchedOptions ?? (await prefetchBiometricAuthOptions(cleanEmail));

  const assertionResponse = await startAuthentication({ optionsJSON: optionsData });

  const verifyRes = await fetch('/api/auth/webauthn/verify-auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(assertionResponse),
  });
  const verifyData = (await verifyRes.json().catch(() => ({}))) as {
    ok?: boolean;
    success?: boolean;
    role?: 'owner' | 'staff' | 'user';
    email?: string;
    customToken?: string;
    redirectTo?: string;
    error?: string;
  };

  if (!verifyRes.ok || !verifyData.customToken) {
    throw new Error(
      verifyData.error || 'Biometric sign-in canceled. You can sign in using your password.'
    );
  }

  try {
    await setPersistence(auth, browserLocalPersistence);
  } catch {
    // Fallback safely to Firebase default persistence
  }

  const cred = await signInWithCustomToken(auth, verifyData.customToken);
  if (cred.user?.uid) {
    markBiometricSessionUnlocked(cred.user.uid);
  }

  return {
    role: verifyData.role || 'user',
    email: verifyData.email || cleanEmail,
    redirectTo: verifyData.redirectTo || '/',
  };
}
