import {
  browserSupportsWebAuthn,
  platformAuthenticatorIsAvailable,
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import { signInWithCustomToken } from 'firebase/auth';
import { auth } from '../firebase';

export interface RegisteredPasskey {
  credentialId: string;
  deviceName: string;
  transports: string[];
  createdAt: string;
  lastUsedAt: string;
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

export function formatBiometricError(err: unknown, context: 'signin' | 'register'): string {
  if (isBiometricCancellationError(err)) {
    return context === 'signin'
      ? 'Biometric sign-in canceled. You can sign in using your password.'
      : 'Biometric setup was canceled. You can enable it anytime in your settings.';
  }
  const msg = err instanceof Error ? err.message : String(err || '');
  if (
    /ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED|InvalidStateError|already registered/i.test(msg)
  ) {
    return 'This device is already registered for Biometric Sign-In.';
  }
  if (/not supported|NotSupportedError|SecurityError/i.test(msg)) {
    return 'Biometric authentication is not available in this browser window. Open sms.twele.co directly on a supported device.';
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
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to remove biometric device.');
  }
}

export async function signInWithBiometricPasskey(email?: string): Promise<{
  role: 'owner' | 'staff' | 'user';
  email: string;
  redirectTo: string;
}> {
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

  await signInWithCustomToken(auth, verifyData.customToken);

  return {
    role: verifyData.role || 'user',
    email: verifyData.email || cleanEmail,
    redirectTo: verifyData.redirectTo || '/',
  };
}
