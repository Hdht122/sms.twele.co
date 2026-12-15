import crypto from 'node:crypto';
import type express from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { isoBase64URL, isoUint8Array } from '@simplewebauthn/server/helpers';
import { getAdminDb, isAdminFirestoreConfigured } from './firebaseAdmin.ts';

const RP_NAME = 'TweleSMS';
const CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const PASSKEY_ID_RE = /^[A-Za-z0-9_-]{8,512}$/;

export interface StoredPasskeyRecord {
  credentialId: string;
  publicKey: string;
  counter: number;
  deviceName: string;
  transports: string[];
  createdAt: string;
  lastUsedAt: string;
}

export interface PublicPasskeySummary {
  credentialId: string;
  deviceName: string;
  transports: string[];
  createdAt: string;
  lastUsedAt: string;
}

interface PendingChallengeRecord {
  challenge: string;
  rpID: string;
  expectedOrigins: string[];
  uid?: string;
  kind: 'registration' | 'authentication';
  expiresAtMs: number;
}

const pendingRegChallenges = new Map<string, PendingChallengeRecord>();
const pendingAuthChallenges = new Map<string, PendingChallengeRecord>();

function pruneChallengeMap(map: Map<string, PendingChallengeRecord>): void {
  const now = Date.now();
  for (const [key, value] of map.entries()) {
    if (value.expiresAtMs <= now) {
      map.delete(key);
    }
  }
  if (map.size > 1000) {
    const excess = map.size - 800;
    let count = 0;
    for (const key of map.keys()) {
      map.delete(key);
      count += 1;
      if (count >= excess) break;
    }
  }
}

function tsToIso(value: unknown): string {
  if (value && typeof value === 'object' && 'toDate' in value) {
    const fn = (value as { toDate?: () => Date }).toDate;
    if (typeof fn === 'function') {
      try {
        return fn().toISOString();
      } catch {
        return new Date().toISOString();
      }
    }
  }
  if (typeof value === 'string' && value.trim()) {
    return value;
  }
  return new Date().toISOString();
}

export function detectPasskeyDeviceName(userAgentRaw: unknown): string {
  const ua = typeof userAgentRaw === 'string' ? userAgentRaw : '';
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'MacBook';
  if (/Android/i.test(ua)) return 'Android Device';
  if (/Windows NT/i.test(ua)) return 'Windows PC';
  if (/CrOS/i.test(ua)) return 'Chromebook';
  if (/Linux/i.test(ua)) return 'Linux Device';
  return 'Trusted Device';
}

export function resolveWebAuthnRpConfig(req: express.Request): {
  rpName: string;
  rpID: string;
  expectedOrigins: string[];
} {
  const forwardedHost = req.headers['x-forwarded-host'];
  const rawHostHeader = Array.isArray(forwardedHost)
    ? forwardedHost[0]
    : typeof forwardedHost === 'string' && forwardedHost.trim()
      ? forwardedHost.split(',')[0]
      : String(req.headers.host || 'localhost:3000');

  const cleanHost = rawHostHeader.trim().toLowerCase();
  const hostWithoutPort = cleanHost.split(':')[0] || 'localhost';

  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  let originUrl: URL | null = null;
  if (originHeader) {
    try {
      const parsed = new URL(originHeader);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        originUrl = parsed;
      }
    } catch {
      originUrl = null;
    }
  }

  let rpID = hostWithoutPort;
  if (!/^[a-z0-9.-]+$/.test(rpID)) {
    rpID = 'localhost';
  }
  if (rpID === '127.0.0.1') {
    rpID = 'localhost';
  }

  // Prefer origin hostname if it matches or is a valid parent/subdomain of host
  if (originUrl) {
    const originHost = originUrl.hostname.toLowerCase();
    if (
      originHost === hostWithoutPort ||
      originHost === 'localhost' ||
      originHost === 'sms.twele.co' ||
      originHost.endsWith('.twele.co')
    ) {
      rpID = originHost === '127.0.0.1' ? 'localhost' : originHost;
    }
  }

  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto = Array.isArray(forwardedProto)
    ? forwardedProto[0]
    : typeof forwardedProto === 'string' && forwardedProto.trim()
      ? forwardedProto.split(',')[0].trim()
      : req.protocol || (rpID === 'localhost' ? 'http' : 'https');

  const originsSet = new Set<string>();
  if (originUrl) {
    originsSet.add(originUrl.origin);
  }
  originsSet.add(`${proto}://${cleanHost}`);
  if (rpID !== 'localhost') {
    originsSet.add(`https://${rpID}`);
  } else {
    originsSet.add('http://localhost:3000');
    originsSet.add('http://127.0.0.1:3000');
  }

  const configuredAppUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configuredAppUrl) {
    try {
      const parsedAppUrl = new URL(configuredAppUrl);
      if (parsedAppUrl.hostname.toLowerCase() === rpID) {
        originsSet.add(parsedAppUrl.origin);
      }
    } catch {
      // Ignore invalid APP_URL
    }
  }

  return {
    rpName: RP_NAME,
    rpID,
    expectedOrigins: Array.from(originsSet),
  };
}

function challengeDocId(kind: 'registration' | 'authentication', key: string): string {
  return `${kind}_${crypto.createHash('sha256').update(key).digest('hex')}`;
}

async function savePendingChallenge(
  key: string,
  record: PendingChallengeRecord
): Promise<void> {
  const map = record.kind === 'registration' ? pendingRegChallenges : pendingAuthChallenges;
  pruneChallengeMap(map);
  map.set(key, record);

  if (isAdminFirestoreConfigured()) {
    try {
      const db = getAdminDb();
      await db
        .collection('webauthnChallenges')
        .doc(challengeDocId(record.kind, key))
        .set({
          challenge: record.challenge,
          rpID: record.rpID,
          expectedOrigins: record.expectedOrigins,
          uid: record.uid || null,
          kind: record.kind,
          expiresAtMs: record.expiresAtMs,
          createdAt: FieldValue.serverTimestamp(),
        });
    } catch {
      // In-memory map remains available as fallback
    }
  }
}

async function consumePendingChallenge(
  kind: 'registration' | 'authentication',
  key: string
): Promise<PendingChallengeRecord | null> {
  const map = kind === 'registration' ? pendingRegChallenges : pendingAuthChallenges;
  const now = Date.now();
  const inMemory = map.get(key);
  if (inMemory) {
    map.delete(key);
    if (isAdminFirestoreConfigured()) {
      void getAdminDb()
        .collection('webauthnChallenges')
        .doc(challengeDocId(kind, key))
        .delete()
        .catch(() => {});
    }
    return inMemory.expiresAtMs > now ? inMemory : null;
  }

  if (!isAdminFirestoreConfigured()) {
    return null;
  }

  try {
    const db = getAdminDb();
    const docRef = db.collection('webauthnChallenges').doc(challengeDocId(kind, key));
    const snap = await docRef.get();
    if (!snap.exists) return null;
    await docRef.delete().catch(() => {});
    const data = snap.data() || {};
    const expiresAtMs = Number(data.expiresAtMs || 0);
    if (!expiresAtMs || expiresAtMs <= now) return null;
    return {
      challenge: String(data.challenge || ''),
      rpID: String(data.rpID || ''),
      expectedOrigins: Array.isArray(data.expectedOrigins)
        ? data.expectedOrigins.map(String)
        : [],
      uid: data.uid ? String(data.uid) : undefined,
      kind,
      expiresAtMs,
    };
  } catch {
    return null;
  }
}

export async function listUserPasskeysAdmin(uid: string): Promise<StoredPasskeyRecord[]> {
  if (!isAdminFirestoreConfigured()) {
    return [];
  }
  const db = getAdminDb();
  const snap = await db.collection('users').doc(uid).collection('passkeys').limit(20).get();
  return snap.docs
    .map((docSnap) => {
      const d = docSnap.data() || {};
      return {
        credentialId: String(d.credentialId || docSnap.id),
        publicKey: String(d.publicKey || ''),
        counter: Number(d.counter ?? 0) || 0,
        deviceName: String(d.deviceName || 'Trusted Device'),
        transports: Array.isArray(d.transports)
          ? d.transports.map(String).filter(Boolean)
          : ['internal'],
        createdAt: tsToIso(d.createdAt),
        lastUsedAt: tsToIso(d.lastUsedAt || d.createdAt),
      };
    })
    .filter((item) => Boolean(item.credentialId && item.publicKey))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function listUserPublicPasskeysAdmin(uid: string): Promise<PublicPasskeySummary[]> {
  const full = await listUserPasskeysAdmin(uid);
  return full.map(({ credentialId, deviceName, transports, createdAt, lastUsedAt }) => ({
    credentialId,
    deviceName,
    transports,
    createdAt,
    lastUsedAt,
  }));
}

export async function deleteUserPasskeyAdmin(
  uid: string,
  credentialId: string
): Promise<{ deleted: boolean }> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const cleanId = credentialId.trim();
  if (!PASSKEY_ID_RE.test(cleanId)) {
    throw new Error('Invalid passkey identifier.');
  }
  const db = getAdminDb();
  const passkeyRef = db.collection('users').doc(uid).collection('passkeys').doc(cleanId);
  const snap = await passkeyRef.get();
  if (!snap.exists) {
    return { deleted: false };
  }
  await Promise.all([
    passkeyRef.delete(),
    db.collection('passkeyIndex').doc(cleanId).delete().catch(() => {}),
  ]);
  return { deleted: true };
}

export async function createWebAuthnRegistrationOptions(input: {
  req: express.Request;
  uid: string;
  email: string;
  displayName?: string;
}) {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Biometric passkey storage requires server database configuration (FIREBASE_SERVICE_ACCOUNT).'
    );
  }

  const { rpName, rpID, expectedOrigins } = resolveWebAuthnRpConfig(input.req);
  const existing = await listUserPasskeysAdmin(input.uid);

  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userName: input.email.trim().toLowerCase(),
    userID: isoUint8Array.fromUTF8String(input.uid),
    userDisplayName: (input.displayName || input.email).trim().slice(0, 100),
    timeout: 60_000,
    attestationType: 'none',
    excludeCredentials: existing.map((cred) => ({
      id: cred.credentialId,
      transports: cred.transports,
    })),
    authenticatorSelection: {
      authenticatorAttachment: 'platform',
      residentKey: 'preferred',
      userVerification: 'required',
    },
    preferredAuthenticatorType: 'localDevice',
  });

  await savePendingChallenge(input.uid, {
    challenge: options.challenge,
    rpID,
    expectedOrigins,
    uid: input.uid,
    kind: 'registration',
    expiresAtMs: Date.now() + CHALLENGE_TTL_MS,
  });

  return options;
}

export async function verifyAndSaveWebAuthnRegistration(input: {
  req: express.Request;
  uid: string;
  email: string;
  response: RegistrationResponseJSON;
  deviceNameOverride?: string;
}): Promise<PublicPasskeySummary> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Biometric passkey storage requires server database configuration (FIREBASE_SERVICE_ACCOUNT).'
    );
  }

  const pending = await consumePendingChallenge('registration', input.uid);
  if (!pending) {
    throw new Error('Registration session expired. Please try enabling Biometric Sign-In again.');
  }

  const verification = await verifyRegistrationResponse({
    response: input.response,
    expectedChallenge: pending.challenge,
    expectedOrigin: pending.expectedOrigins,
    expectedRPID: pending.rpID,
    requireUserPresence: true,
    requireUserVerification: true,
  });

  if (!verification.verified || !verification.registrationInfo) {
    throw new Error('Biometric verification failed. Please try again.');
  }

  const { credential } = verification.registrationInfo;
  const credentialId = String(credential.id || '').trim();
  if (!PASSKEY_ID_RE.test(credentialId)) {
    throw new Error('Received an invalid passkey credential identifier.');
  }

  const publicKeyBase64Url = isoBase64URL.fromBuffer(credential.publicKey);
  const counter = Number(credential.counter ?? 0) || 0;
  const transports =
    Array.isArray(credential.transports) && credential.transports.length > 0
      ? credential.transports.map(String)
      : ['internal'];

  const deviceName =
    typeof input.deviceNameOverride === 'string' && input.deviceNameOverride.trim()
      ? input.deviceNameOverride.trim().slice(0, 60)
      : detectPasskeyDeviceName(input.req.headers['user-agent']);

  const db = getAdminDb();
  const nowIso = new Date().toISOString();

  await Promise.all([
    db
      .collection('users')
      .doc(input.uid)
      .collection('passkeys')
      .doc(credentialId)
      .set({
        credentialId,
        publicKey: publicKeyBase64Url,
        counter,
        deviceName,
        transports,
        createdAt: FieldValue.serverTimestamp(),
        lastUsedAt: FieldValue.serverTimestamp(),
      }),
    db.collection('passkeyIndex').doc(credentialId).set({
      credentialId,
      uid: input.uid,
      email: input.email.trim().toLowerCase(),
      createdAt: FieldValue.serverTimestamp(),
    }),
  ]);

  return {
    credentialId,
    deviceName,
    transports,
    createdAt: nowIso,
    lastUsedAt: nowIso,
  };
}

export async function createWebAuthnAuthenticationOptions(input: {
  req: express.Request;
  uid?: string | null;
}) {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Biometric passkey authentication requires server database configuration (FIREBASE_SERVICE_ACCOUNT).'
    );
  }

  const { rpID, expectedOrigins } = resolveWebAuthnRpConfig(input.req);
  let allowCredentials: Array<{ id: string; transports?: string[] }> | undefined;

  if (input.uid) {
    const userPasskeys = await listUserPasskeysAdmin(input.uid);
    if (userPasskeys.length === 0) {
      throw new Error(
        'NO_PASSKEY_FOR_ACCOUNT'
      );
    }
    allowCredentials = userPasskeys.map((cred) => ({
      id: cred.credentialId,
      transports: cred.transports,
    }));
  }

  const options = await generateAuthenticationOptions({
    rpID,
    timeout: 60_000,
    userVerification: 'required',
    ...(allowCredentials ? { allowCredentials } : {}),
  });

  await savePendingChallenge(options.challenge, {
    challenge: options.challenge,
    rpID,
    expectedOrigins,
    uid: input.uid || undefined,
    kind: 'authentication',
    expiresAtMs: Date.now() + CHALLENGE_TTL_MS,
  });

  return options;
}

function extractChallengeFromClientData(clientDataJSONBase64Url: string): string | null {
  try {
    const rawBytes = isoBase64URL.toBuffer(clientDataJSONBase64Url);
    const decoded = JSON.parse(Buffer.from(rawBytes).toString('utf8')) as {
      challenge?: unknown;
    };
    return typeof decoded.challenge === 'string' && decoded.challenge.trim()
      ? decoded.challenge.trim()
      : null;
  } catch {
    return null;
  }
}

async function lookupPasskeyByCredentialId(credentialId: string): Promise<{
  uid: string;
  passkey: StoredPasskeyRecord;
} | null> {
  const db = getAdminDb();

  // Fast O(1) lookup via server-maintained passkeyIndex
  const indexSnap = await db.collection('passkeyIndex').doc(credentialId).get();
  if (indexSnap.exists) {
    const uid = String(indexSnap.data()?.uid || '').trim();
    if (uid) {
      const passkeySnap = await db
        .collection('users')
        .doc(uid)
        .collection('passkeys')
        .doc(credentialId)
        .get();
      if (passkeySnap.exists) {
        const d = passkeySnap.data() || {};
        return {
          uid,
          passkey: {
            credentialId: String(d.credentialId || passkeySnap.id),
            publicKey: String(d.publicKey || ''),
            counter: Number(d.counter ?? 0) || 0,
            deviceName: String(d.deviceName || 'Trusted Device'),
            transports: Array.isArray(d.transports)
              ? d.transports.map(String).filter(Boolean)
              : ['internal'],
            createdAt: tsToIso(d.createdAt),
            lastUsedAt: tsToIso(d.lastUsedAt || d.createdAt),
          },
        };
      }
    }
  }

  // Fallback: collectionGroup lookup if passkey doc exists without index entry
  try {
    const cgSnap = await db
      .collectionGroup('passkeys')
      .where('credentialId', '==', credentialId)
      .limit(1)
      .get();
    if (!cgSnap.empty) {
      const docSnap = cgSnap.docs[0];
      const uid = docSnap.ref.parent.parent?.id || '';
      if (uid) {
        const d = docSnap.data() || {};
        return {
          uid,
          passkey: {
            credentialId: String(d.credentialId || docSnap.id),
            publicKey: String(d.publicKey || ''),
            counter: Number(d.counter ?? 0) || 0,
            deviceName: String(d.deviceName || 'Trusted Device'),
            transports: Array.isArray(d.transports)
              ? d.transports.map(String).filter(Boolean)
              : ['internal'],
            createdAt: tsToIso(d.createdAt),
            lastUsedAt: tsToIso(d.lastUsedAt || d.createdAt),
          },
        };
      }
    }
  } catch {
    // Ignore missing index errors
  }

  return null;
}

export async function verifyWebAuthnAuthentication(input: {
  response: AuthenticationResponseJSON;
}): Promise<{
  uid: string;
  credentialId: string;
  deviceName: string;
}> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Biometric passkey authentication requires server database configuration (FIREBASE_SERVICE_ACCOUNT).'
    );
  }

  const credentialId = String(input.response?.id || '').trim();
  const clientDataJSON = String(input.response?.response?.clientDataJSON || '').trim();
  if (!PASSKEY_ID_RE.test(credentialId) || !clientDataJSON) {
    throw new Error('Invalid biometric authentication payload.');
  }

  const challengeFromClient = extractChallengeFromClientData(clientDataJSON);
  if (!challengeFromClient) {
    throw new Error('Invalid biometric challenge data.');
  }

  const pending = await consumePendingChallenge('authentication', challengeFromClient);
  if (!pending) {
    throw new Error('Biometric sign-in session expired. Please try again.');
  }

  const found = await lookupPasskeyByCredentialId(credentialId);
  if (!found || !found.passkey.publicKey) {
    throw new Error('This biometric passkey is not recognized. Please sign in with your password.');
  }

  // If the auth challenge was scoped to a specific email/uid, enforce it strictly
  if (pending.uid && pending.uid !== found.uid) {
    throw new Error('Biometric passkey does not match the entered account.');
  }

  const verification = await verifyAuthenticationResponse({
    response: input.response,
    expectedChallenge: pending.challenge,
    expectedOrigin: pending.expectedOrigins,
    expectedRPID: pending.rpID,
    credential: {
      id: found.passkey.credentialId,
      publicKey: isoBase64URL.toBuffer(found.passkey.publicKey),
      counter: found.passkey.counter,
      transports: found.passkey.transports,
    },
    requireUserVerification: true,
  });

  if (!verification.verified) {
    throw new Error('Biometric verification could not be confirmed.');
  }

  const db = getAdminDb();
  await db
    .collection('users')
    .doc(found.uid)
    .collection('passkeys')
    .doc(found.passkey.credentialId)
    .update({
      counter: verification.authenticationInfo.newCounter,
      lastUsedAt: FieldValue.serverTimestamp(),
    });

  return {
    uid: found.uid,
    credentialId: found.passkey.credentialId,
    deviceName: found.passkey.deviceName,
  };
}
