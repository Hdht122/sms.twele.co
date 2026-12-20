import {
  Timestamp,
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getAggregateFromServer,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  sum,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { OperationType, db, handleFirestoreError } from '../firebase';
import { authedFetchJson } from '../lib/authedFetch';
import { generateCountryNumber, normalizeAddress } from '../lib/catalog';
import {
  USERNAME_REGEX,
  buildDefaultUsername,
  consumePendingSignupUsername,
  normalizeUsername,
  registerUsernameDirectory,
} from '../lib/usernameAuth';
import type {
  AdminRecord,
  AdminRole,
  Channel,
  ChannelType,
  OrderRecord,
  PlatformSettings,
  RentalMode,
  RentalTier,
  ServiceScope,
  SmsProviderId,
  StaffInvite,
  SupportTicket,
  SupportTicketType,
  UserProfile,
  VerificationMessage,
  VoiceRouting,
  WalletTransactionRecord,
} from '../types';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function generateSecureInviteToken(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `inv_${hex}`;
}

export function tsToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

async function claimUniqueUsername(
  preferred: string,
  email: string,
  uid: string
): Promise<string> {
  const base = normalizeUsername(preferred);
  const candidate = USERNAME_REGEX.test(base) ? base : buildDefaultUsername(preferred, email, uid);
  const first = await registerUsernameDirectory(candidate, email, uid);
  if (first.ok) {
    return first.username;
  }
  const suffix = uid.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 4) || '101';
  const fallback = `${candidate.slice(0, 25)}${suffix}`;
  const second = await registerUsernameDirectory(fallback, email, uid);
  return second.username;
}

function sanitizePhotoUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length < 10 || trimmed.length > 500) return null;
  if (trimmed.startsWith('https://') || trimmed.startsWith('/api/avatars/')) {
    return trimmed;
  }
  return null;
}

function isTransientOfflineError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    msg.includes('client is offline') ||
    msg.includes('unavailable') ||
    msg.includes('failed to get document')
  );
}

async function getDocWithRetry(ref: ReturnType<typeof doc>, retries = 2) {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await getDoc(ref);
    } catch (err) {
      lastError = err;
      if (!isTransientOfflineError(err) || attempt === retries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 750 * (attempt + 1)));
    }
  }
  throw lastError;
}

export interface ServerWorkspaceSnapshot {
  profile: UserProfile | null;
  channels: Channel[];
  messages: VerificationMessage[];
  orders: OrderRecord[];
  tickets: SupportTicket[];
  walletTransactions: WalletTransactionRecord[];
  platformSettings: PlatformSettings;
}

export async function fetchUserWorkspaceFromServer(): Promise<ServerWorkspaceSnapshot | null> {
  try {
    const { res, data } = await authedFetchJson<
      Partial<ServerWorkspaceSnapshot> & { ok?: boolean }
    >('/api/user/workspace');
    if (res.ok && data.ok && data.platformSettings) {
      return {
        profile: data.profile || null,
        channels: Array.isArray(data.channels) ? data.channels : [],
        messages: Array.isArray(data.messages) ? data.messages : [],
        orders: Array.isArray(data.orders) ? data.orders : [],
        tickets: Array.isArray(data.tickets) ? data.tickets : [],
        walletTransactions: Array.isArray(data.walletTransactions) ? data.walletTransactions : [],
        platformSettings: data.platformSettings,
      };
    }
  } catch {
    // Non-fatal fallback to client Firestore listeners
  }
  return null;
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const userRef = doc(db, 'users', user.uid);
  const pendingUsername = consumePendingSignupUsername();

  // Prefer server-backed profile hydration so server-set fields never trigger client rule mismatches
  try {
    const { res, data } = await authedFetchJson<{ ok?: boolean; profile?: UserProfile }>(
      '/api/user/profile/ensure',
      {
        method: 'POST',
        body: JSON.stringify({
          displayName: user.displayName || undefined,
          preferredUsername: pendingUsername || undefined,
          photoURL: user.photoURL || undefined,
        }),
      }
    );
    if (res.ok && data.ok && data.profile) {
      return data.profile;
    }
    if (!(res.status === 503 && data.code === 'ADMIN_SDK_NOT_CONFIGURED')) {
      // Fall through to client Firestore only if server Admin SDK isn't configured or unreachable
      if (res.status >= 400 && res.status < 500 && res.status !== 401) {
        throw new Error(data.error || 'Unable to load your profile.');
      }
    }
  } catch (serverErr) {
    if (
      serverErr instanceof Error &&
      !serverErr.message.toLowerCase().includes('failed to fetch') &&
      !serverErr.message.toLowerCase().includes('load failed') &&
      !serverErr.message.toLowerCase().includes('please sign in')
    ) {
      // Continue to client Firestore fallback so preview/offline resilience stays intact
    }
  }

  try {
    const snap = await getDocWithRetry(userRef);
    if (snap.exists()) {
      const data = snap.data();
      const email = String(data.email || user.email || 'user@example.com');
      const displayName = String(data.displayName || user.displayName || 'Account User');
      let username =
        typeof data.username === 'string' && USERNAME_REGEX.test(data.username)
          ? data.username
          : '';
      let photoURL = sanitizePhotoUrl(data.photoURL);

      if (!username) {
        const preferred = pendingUsername || buildDefaultUsername(displayName, email, user.uid);
        username = await claimUniqueUsername(preferred, email, user.uid);
        await updateDoc(userRef, {
          username,
          updatedAt: serverTimestamp(),
        });
      } else {
        void registerUsernameDirectory(username, email, user.uid);
      }

      if (!photoURL && data.photoURL === undefined) {
        const authPhoto = sanitizePhotoUrl(user.photoURL);
        if (authPhoto) {
          photoURL = authPhoto;
          await updateDoc(userRef, {
            photoURL: authPhoto,
            updatedAt: serverTimestamp(),
          });
        }
      }

      return {
        uid: String(data.uid),
        email,
        displayName,
        username,
        photoURL,
        balanceCents: Number(data.balanceCents ?? 0),
        createdAt: tsToIso(data.createdAt),
        updatedAt: tsToIso(data.updatedAt),
      };
    }

    const batch = writeBatch(db);
    const displayName = (user.displayName || user.email?.split('@')[0] || 'Account User').slice(
      0,
      100
    );
    const email = (user.email || 'user@example.com').slice(0, 254);
    const preferredUsername =
      pendingUsername || buildDefaultUsername(displayName, email, user.uid);
    const username = await claimUniqueUsername(preferredUsername, email, user.uid);
    const photoURL = sanitizePhotoUrl(user.photoURL);

    const newProfilePayload: Record<string, unknown> = {
      uid: user.uid,
      email,
      displayName,
      username,
      balanceCents: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (photoURL) {
      newProfilePayload.photoURL = photoURL;
    }

    batch.set(userRef, newProfilePayload);

    await batch.commit();

    const nowIso = new Date().toISOString();
    return {
      uid: user.uid,
      email,
      displayName,
      username,
      photoURL,
      balanceCents: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function provisionVirtualChannel(
  userId: string,
  currentBalanceCents: number,
  input: {
    type: ChannelType;
    region: string;
    platformName: string;
    rentalMode: RentalMode;
    costCents: number;
    markupKobo?: number;
    wholesaleKobo?: number;
    label?: string;
    customAlias?: string;
    rentalTier?: RentalTier;
    serviceScope?: ServiceScope;
    voiceRouting?: VoiceRouting;
    forwardingNumber?: string;
    addressOverride?: string;
    provider?: SmsProviderId;
    providerOrderId?: string;
    expiresAtMsOverride?: number | null;
  }
): Promise<{ channelId: string; address: string }> {
  const channelId = makeId('ch');
  const orderId = makeId('ord');

  let address = '';
  if (input.addressOverride?.trim()) {
    address = input.addressOverride.trim();
  } else if (input.type === 'email') {
    const clean = (input.customAlias || `verify-${Math.random().toString(36).slice(2, 7)}`)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '');
    address = clean.includes('@') ? clean : `${clean}@sms.twele.co`;
  } else if (input.type === 'webhook') {
    const clean = (input.customAlias || `wh_${Math.random().toString(36).slice(2, 8)}`)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_');
    address = clean;
  } else {
    address = generateCountryNumber(input.region);
  }

  const label = (
    input.label?.trim() || `${input.platformName} · ${input.region}`
  ).slice(0, 100);

  const nextBalance = Math.max(0, currentBalanceCents - input.costCents);
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
  const expiresAtMs =
    input.expiresAtMsOverride && input.expiresAtMsOverride > Date.now()
      ? input.expiresAtMsOverride
      : input.rentalMode === 'rental_30d'
        ? Date.now() + thirtyDaysMs
        : null;

  try {
    const { res, data } = await authedFetchJson<{
      ok?: boolean;
      channelId?: string;
      address?: string;
    }>('/api/user/channels/provision', {
      method: 'POST',
      body: JSON.stringify({
        type: input.type,
        address: address.slice(0, 160),
        normalizedAddress: normalizeAddress(address).slice(0, 160),
        label,
        region: input.region.slice(0, 32),
        platformName: input.platformName.slice(0, 64),
        rentalMode: input.rentalMode,
        costCents: input.costCents,
        markupKobo: input.markupKobo,
        wholesaleKobo: input.wholesaleKobo,
        rentalTier: input.rentalTier,
        serviceScope: input.serviceScope,
        voiceRouting: input.voiceRouting,
        forwardingNumber: input.forwardingNumber,
        expiresAtMs,
        provider: input.provider,
        providerOrderId: input.providerOrderId,
      }),
    });
    if (res.ok && data.ok && data.channelId) {
      return { channelId: data.channelId, address: data.address || address };
    }
    if (!(res.status === 503 && data.code === 'ADMIN_SDK_NOT_CONFIGURED')) {
      throw new Error(data.error || 'Unable to provision number right now.');
    }
  } catch (err) {
    if (!(err instanceof TypeError)) {
      throw err;
    }
  }

  const batch = writeBatch(db);
  const channelRef = doc(db, 'users', userId, 'channels', channelId);
  const orderRef = doc(db, 'users', userId, 'orders', orderId);
  const userRef = doc(db, 'users', userId);

  const channelDoc: Record<string, unknown> = {
    ownerId: userId,
    type: input.type,
    address: address.slice(0, 160),
    normalizedAddress: normalizeAddress(address).slice(0, 160),
    label,
    region: input.region.slice(0, 32),
    platformName: input.platformName.slice(0, 64),
    rentalMode: input.rentalMode,
    status: 'active',
    createdAt: serverTimestamp(),
  };

  if (input.rentalTier) {
    channelDoc.rentalTier = input.rentalTier;
  }
  if (input.serviceScope) {
    channelDoc.serviceScope = input.serviceScope;
  }
  if (input.voiceRouting) {
    channelDoc.voiceRouting = input.voiceRouting;
  }
  if (input.forwardingNumber?.trim()) {
    channelDoc.forwardingNumber = input.forwardingNumber.trim().slice(0, 40);
  }
  if (expiresAtMs) {
    channelDoc.expiresAtMs = expiresAtMs;
  }
  if (input.provider) {
    channelDoc.provider = input.provider;
  }
  if (input.providerOrderId?.trim()) {
    channelDoc.providerOrderId = input.providerOrderId.trim().slice(0, 128);
  }

  batch.set(channelRef, channelDoc);

  const orderDoc: Record<string, unknown> = {
    ownerId: userId,
    channelId,
    platformName: input.platformName.slice(0, 64),
    region: input.region.slice(0, 32),
    address: address.slice(0, 160),
    rentalMode: input.rentalMode,
    costCents: input.costCents,
    status: 'active',
    createdAt: serverTimestamp(),
  };
  if (typeof input.markupKobo === 'number' && Number.isFinite(input.markupKobo) && input.markupKobo >= 0) {
    orderDoc.markupKobo = Math.min(10000000, Math.round(input.markupKobo));
  }
  if (
    typeof input.wholesaleKobo === 'number' &&
    Number.isFinite(input.wholesaleKobo) &&
    input.wholesaleKobo >= 0
  ) {
    orderDoc.wholesaleKobo = Math.min(10000000, Math.round(input.wholesaleKobo));
  }

  batch.set(orderRef, orderDoc);

  if (input.costCents > 0) {
    batch.update(userRef, {
      balanceCents: nextBalance,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return { channelId, address };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${userId}/channels/${channelId}`);
  }
}

export async function renewRentedChannel(
  userId: string,
  channel: Channel,
  currentBalanceCents: number,
  renewCostCents: number,
  profitSnapshot?: { markupKobo?: number; wholesaleKobo?: number }
): Promise<number> {
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
  const baseExpiry =
    channel.expiresAtMs && channel.expiresAtMs > Date.now()
      ? channel.expiresAtMs
      : Date.now();
  const nextExpiresAtMs = baseExpiry + thirtyDaysMs;
  const nextBalance = Math.max(0, currentBalanceCents - renewCostCents);

  try {
    const { res, data } = await authedFetchJson<{
      ok?: boolean;
      nextExpiresAtMs?: number;
    }>(`/api/user/channels/${encodeURIComponent(channel.id)}/renew`, {
      method: 'POST',
      body: JSON.stringify({
        renewCostCents,
        markupKobo: profitSnapshot?.markupKobo,
        wholesaleKobo: profitSnapshot?.wholesaleKobo,
      }),
    });
    if (res.ok && data.ok && typeof data.nextExpiresAtMs === 'number') {
      return data.nextExpiresAtMs;
    }
    if (!(res.status === 503 && data.code === 'ADMIN_SDK_NOT_CONFIGURED')) {
      throw new Error(data.error || 'Unable to renew this number right now.');
    }
  } catch (err) {
    if (!(err instanceof TypeError)) {
      throw err;
    }
  }

  const channelRef = doc(db, 'users', userId, 'channels', channel.id);
  const orderRef = doc(db, 'users', userId, 'orders', makeId('ord'));
  const userRef = doc(db, 'users', userId);

  const batch = writeBatch(db);
  batch.update(channelRef, {
    expiresAtMs: nextExpiresAtMs,
  });
  const renewOrderDoc: Record<string, unknown> = {
    ownerId: userId,
    channelId: channel.id,
    platformName: `${channel.platformName} (30d Renewal)`.slice(0, 64),
    region: channel.region.slice(0, 32),
    address: channel.address.slice(0, 160),
    rentalMode: 'rental_30d',
    costCents: renewCostCents,
    status: 'active',
    createdAt: serverTimestamp(),
  };
  if (
    typeof profitSnapshot?.markupKobo === 'number' &&
    Number.isFinite(profitSnapshot.markupKobo) &&
    profitSnapshot.markupKobo >= 0
  ) {
    renewOrderDoc.markupKobo = Math.min(10000000, Math.round(profitSnapshot.markupKobo));
  }
  if (
    typeof profitSnapshot?.wholesaleKobo === 'number' &&
    Number.isFinite(profitSnapshot.wholesaleKobo) &&
    profitSnapshot.wholesaleKobo >= 0
  ) {
    renewOrderDoc.wholesaleKobo = Math.min(10000000, Math.round(profitSnapshot.wholesaleKobo));
  }
  batch.set(orderRef, renewOrderDoc);
  if (renewCostCents > 0) {
    batch.update(userRef, {
      balanceCents: nextBalance,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return nextExpiresAtMs;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${userId}/channels/${channel.id}`);
  }
}

export async function updateVoiceRouting(
  userId: string,
  channelId: string,
  voiceRouting: VoiceRouting,
  forwardingNumber: string | null
): Promise<void> {
  try {
    const { res, data } = await authedFetchJson<{ ok?: boolean }>(
      `/api/user/channels/${encodeURIComponent(channelId)}/voice-routing`,
      {
        method: 'PATCH',
        body: JSON.stringify({ voiceRouting, forwardingNumber }),
      }
    );
    if (res.ok && data.ok) return;
    if (!(res.status === 503 && data.code === 'ADMIN_SDK_NOT_CONFIGURED')) {
      throw new Error(data.error || 'Unable to update voice routing right now.');
    }
  } catch (err) {
    if (!(err instanceof TypeError)) {
      throw err;
    }
  }

  const channelRef = doc(db, 'users', userId, 'channels', channelId);
  try {
    await updateDoc(channelRef, {
      voiceRouting,
      forwardingNumber:
        voiceRouting === 'forwarding' && forwardingNumber?.trim()
          ? forwardingNumber.trim().slice(0, 40)
          : null,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${userId}/channels/${channelId}`);
  }
}

export async function deductWalletBalance(
  userId: string,
  costCents: number
): Promise<number> {
  if (costCents <= 0) {
    throw new Error('Invalid purchase amount.');
  }
  try {
    const { res, data } = await authedFetchJson<{
      ok?: boolean;
      newBalanceCents?: number;
    }>('/api/user/wallet/deduct', {
      method: 'POST',
      body: JSON.stringify({ costCents }),
    });
    if (res.ok && data.ok && typeof data.newBalanceCents === 'number') {
      return data.newBalanceCents;
    }
    if (!(res.status === 503 && data.code === 'ADMIN_SDK_NOT_CONFIGURED')) {
      throw new Error(data.error || 'Unable to deduct wallet balance.');
    }
  } catch (err) {
    if (!(err instanceof TypeError)) {
      throw err;
    }
  }

  const userRef = doc(db, 'users', userId);
  try {
    const nextBalance = await runTransaction(db, async (tx) => {
      const snap = await tx.get(userRef);
      if (!snap.exists()) {
        throw new Error('Wallet profile not found.');
      }
      const current = Number(snap.data().balanceCents ?? 0);
      if (current < costCents) {
        throw new Error('Insufficient wallet balance.');
      }
      const updated = current - costCents;
      tx.update(userRef, {
        balanceCents: updated,
        updatedAt: serverTimestamp(),
      });
      return updated;
    });
    return nextBalance;
  } catch (error) {
    if (error instanceof Error && error.message === 'Insufficient wallet balance.') {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `users/${userId}`);
  }
}

export async function recordVerificationMessage(
  userId: string,
  input: {
    channelId: string;
    channelType: ChannelType;
    to: string;
    from: string;
    subject: string | null;
    body: string;
    extractedCode: string | null;
    extractedLink: string | null;
    codePattern: string | null;
    rawPayload: string;
  }
): Promise<string> {
  try {
    const { res, data } = await authedFetchJson<{ ok?: boolean; messageId?: string }>(
      '/api/user/messages',
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    if (res.ok && data.ok && data.messageId) {
      return data.messageId;
    }
    if (!(res.status === 503 && data.code === 'ADMIN_SDK_NOT_CONFIGURED')) {
      throw new Error(data.error || 'Unable to record verification message.');
    }
  } catch (err) {
    if (!(err instanceof TypeError)) {
      throw err;
    }
  }

  const messageId = makeId('msg');
  const msgRef = doc(db, 'users', userId, 'messages', messageId);
  try {
    await writeBatch(db)
      .set(msgRef, {
        ownerId: userId,
        channelId: input.channelId,
        channelType: input.channelType,
        to: input.to.slice(0, 160),
        from: input.from.slice(0, 160),
        subject: input.subject ? input.subject.slice(0, 240) : null,
        body: input.body.slice(0, 4000),
        extractedCode: input.extractedCode ? input.extractedCode.slice(0, 32) : null,
        extractedLink: input.extractedLink ? input.extractedLink.slice(0, 1000) : null,
        codePattern: input.codePattern ? input.codePattern.slice(0, 64) : null,
        receivedAt: serverTimestamp(),
        expiresAtMs: Date.now() + 10 * 60_000,
        rawPayload: input.rawPayload.slice(0, 8000),
      })
      .commit();
    return messageId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${userId}/messages/${messageId}`);
  }
}

export async function deleteVerificationMessage(
  userId: string,
  messageId: string
): Promise<void> {
  try {
    const { res, data } = await authedFetchJson<{ ok?: boolean }>(
      `/api/user/messages/${encodeURIComponent(messageId)}`,
      { method: 'DELETE' }
    );
    if (res.ok && data.ok) return;
    if (!(res.status === 503 && data.code === 'ADMIN_SDK_NOT_CONFIGURED')) {
      throw new Error(data.error || 'Unable to delete message.');
    }
  } catch (err) {
    if (!(err instanceof TypeError)) {
      throw err;
    }
  }

  const msgRef = doc(db, 'users', userId, 'messages', messageId);
  try {
    await deleteDoc(msgRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${userId}/messages/${messageId}`);
  }
}

export async function clearChannelMessages(
  userId: string,
  channelId: string
): Promise<void> {
  try {
    const { res, data } = await authedFetchJson<{ ok?: boolean }>(
      `/api/user/channels/${encodeURIComponent(channelId)}/messages`,
      { method: 'DELETE' }
    );
    if (res.ok && data.ok) return;
    if (!(res.status === 503 && data.code === 'ADMIN_SDK_NOT_CONFIGURED')) {
      throw new Error(data.error || 'Unable to clear messages.');
    }
  } catch (err) {
    if (!(err instanceof TypeError)) {
      throw err;
    }
  }

  const path = `users/${userId}/messages`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', userId),
      where('channelId', '==', channelId),
      limit(100)
    );
    const snap = await getDocs(q);
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteChannelAndMessages(
  userId: string,
  channelId: string
): Promise<void> {
  try {
    const { res, data } = await authedFetchJson<{ ok?: boolean }>(
      `/api/user/channels/${encodeURIComponent(channelId)}`,
      { method: 'DELETE' }
    );
    if (res.ok && data.ok) return;
    if (!(res.status === 503 && data.code === 'ADMIN_SDK_NOT_CONFIGURED')) {
      throw new Error(data.error || 'Unable to remove number.');
    }
  } catch (err) {
    if (!(err instanceof TypeError)) {
      throw err;
    }
  }

  await clearChannelMessages(userId, channelId);
  const channelRef = doc(db, 'users', userId, 'channels', channelId);
  try {
    await deleteDoc(channelRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${userId}/channels/${channelId}`);
  }
}

export async function completeOrder(
  userId: string,
  orderId: string,
  channelId?: string
): Promise<void> {
  try {
    const { res, data } = await authedFetchJson<{ ok?: boolean }>(
      `/api/user/orders/${encodeURIComponent(orderId)}/complete`,
      {
        method: 'POST',
        body: JSON.stringify({ channelId }),
      }
    );
    if (res.ok && data.ok) return;
    if (!(res.status === 503 && data.code === 'ADMIN_SDK_NOT_CONFIGURED')) {
      throw new Error(data.error || 'Unable to complete order.');
    }
  } catch (err) {
    if (!(err instanceof TypeError)) {
      throw err;
    }
  }

  const orderRef = doc(db, 'users', userId, 'orders', orderId);
  const batch = writeBatch(db);
  batch.update(orderRef, { status: 'completed' });
  if (channelId) {
    const channelRef = doc(db, 'users', userId, 'channels', channelId);
    batch.update(channelRef, { status: 'completed' });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${userId}/orders/${orderId}`);
  }
}

export async function refundOrderAndChannel(
  userId: string,
  orderId: string,
  channelId: string,
  currentBalanceCents: number,
  refundCents: number
): Promise<void> {
  try {
    const { res, data } = await authedFetchJson<{ ok?: boolean }>(
      `/api/user/orders/${encodeURIComponent(orderId)}/refund`,
      {
        method: 'POST',
        body: JSON.stringify({ channelId }),
      }
    );
    if (res.ok && data.ok) return;
    if (!(res.status === 503 && data.code === 'ADMIN_SDK_NOT_CONFIGURED')) {
      throw new Error(data.error || 'Unable to cancel and refund this order.');
    }
  } catch (err) {
    if (!(err instanceof TypeError)) {
      throw err;
    }
  }

  const orderRef = doc(db, 'users', userId, 'orders', orderId);
  const channelRef = doc(db, 'users', userId, 'channels', channelId);
  const userRef = doc(db, 'users', userId);

  const batch = writeBatch(db);
  batch.update(orderRef, { status: 'refunded' });
  batch.update(channelRef, { status: 'expired' });
  if (refundCents > 0) {
    batch.update(userRef, {
      balanceCents: Math.min(500_000_000, currentBalanceCents + refundCents),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${userId}/orders/${orderId}`);
  }
}

export function mapChannelDoc(id: string, data: Record<string, unknown>): Channel {
  return {
    id,
    ownerId: String(data.ownerId || ''),
    type: (data.type as ChannelType) || 'sms',
    address: String(data.address || ''),
    normalizedAddress: String(data.normalizedAddress || ''),
    label: String(data.label || ''),
    region: String(data.region || 'US'),
    platformName: String(data.platformName || 'General'),
    rentalMode: (data.rentalMode as RentalMode) || 'one_time',
    rentalTier: (data.rentalTier as RentalTier) || null,
    serviceScope: (data.serviceScope as ServiceScope) || null,
    voiceRouting: (data.voiceRouting as VoiceRouting) || null,
    forwardingNumber: data.forwardingNumber ? String(data.forwardingNumber) : null,
    expiresAtMs: typeof data.expiresAtMs === 'number' ? data.expiresAtMs : null,
    provider: (data.provider as SmsProviderId) || null,
    providerOrderId: data.providerOrderId ? String(data.providerOrderId) : null,
    status: (data.status as Channel['status']) || 'active',
    createdAt: tsToIso(data.createdAt),
  };
}

export function mapMessageDoc(id: string, data: Record<string, unknown>): VerificationMessage {
  const expiresMs = Number(data.expiresAtMs || Date.now() + 600_000);
  return {
    id,
    ownerId: String(data.ownerId || ''),
    channelId: String(data.channelId || ''),
    channelType: (data.channelType as ChannelType) || 'sms',
    to: String(data.to || ''),
    from: String(data.from || ''),
    subject: data.subject ? String(data.subject) : null,
    body: String(data.body || ''),
    extractedCode: data.extractedCode ? String(data.extractedCode) : null,
    extractedLink: data.extractedLink ? String(data.extractedLink) : null,
    codePattern: data.codePattern ? String(data.codePattern) : null,
    receivedAt: tsToIso(data.receivedAt),
    expiresAt: new Date(expiresMs).toISOString(),
    rawPayload: String(data.rawPayload || ''),
  };
}

export function mapOrderDoc(id: string, data: Record<string, unknown>): OrderRecord {
  return {
    id,
    ownerId: String(data.ownerId || ''),
    channelId: String(data.channelId || ''),
    platformName: String(data.platformName || ''),
    region: String(data.region || ''),
    address: String(data.address || ''),
    rentalMode: (data.rentalMode as RentalMode) || 'one_time',
    costCents: Number(data.costCents || 0),
    status: (data.status as OrderRecord['status']) || 'active',
    createdAt: tsToIso(data.createdAt),
  };
}

export async function updateUserDisplayName(uid: string, displayName: string): Promise<void> {
  const cleanName = displayName.trim().slice(0, 100);
  if (!cleanName) return;
  try {
    const { res, data } = await authedFetchJson<{ ok?: boolean }>('/api/user/profile', {
      method: 'PUT',
      body: JSON.stringify({ displayName: cleanName }),
    });
    if (res.ok && data.ok) return;
    if (!(res.status === 503 && data.code === 'ADMIN_SDK_NOT_CONFIGURED')) {
      throw new Error(data.error || 'Unable to update profile name right now.');
    }
  } catch (err) {
    if (!(err instanceof TypeError)) {
      throw err;
    }
  }

  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: cleanName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function updateUserUsername(
  uid: string,
  email: string,
  rawUsername: string
): Promise<string> {
  const normalized = normalizeUsername(rawUsername);
  if (!USERNAME_REGEX.test(normalized)) {
    throw new Error(
      'Username must be 3–30 characters using lowercase letters, numbers, dots, underscores, or hyphens.'
    );
  }

  try {
    const { res, data } = await authedFetchJson<{
      ok?: boolean;
      profile?: { username?: string };
    }>('/api/user/profile', {
      method: 'PUT',
      body: JSON.stringify({ username: normalized }),
    });
    if (res.ok && data.ok) {
      return data.profile?.username || normalized;
    }
    if (!(res.status === 503 && data.code === 'ADMIN_SDK_NOT_CONFIGURED')) {
      throw new Error(data.error || 'Unable to update username right now.');
    }
  } catch (err) {
    if (!(err instanceof TypeError)) {
      throw err;
    }
  }

  const registered = await registerUsernameDirectory(normalized, email, uid);
  if (!registered.ok) {
    throw new Error(registered.error || 'That username is already taken.');
  }
  try {
    await updateDoc(doc(db, 'users', uid), {
      username: registered.username,
      updatedAt: serverTimestamp(),
    });
    return registered.username;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function updateUserPhotoURL(
  uid: string,
  photoURL: string | null
): Promise<void> {
  const cleanUrl = photoURL === null ? null : sanitizePhotoUrl(photoURL);
  if (photoURL !== null && !cleanUrl) {
    throw new Error('Invalid profile picture URL.');
  }

  try {
    const { res, data } = await authedFetchJson<{ ok?: boolean }>('/api/user/profile', {
      method: 'PUT',
      body: JSON.stringify({ photoURL: cleanUrl }),
    });
    if (res.ok && data.ok) return;
    if (!(res.status === 503 && data.code === 'ADMIN_SDK_NOT_CONFIGURED')) {
      throw new Error(data.error || 'Unable to update profile picture right now.');
    }
  } catch (err) {
    if (!(err instanceof TypeError)) {
      throw err;
    }
  }

  try {
    await updateDoc(doc(db, 'users', uid), {
      photoURL: cleanUrl,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function createSupportTicket(
  userId: string,
  input: {
    ticketType: SupportTicketType;
    category: string;
    subject: string;
    message: string;
    contactInfo: string;
    orderReference?: string;
    businessName?: string;
    estimatedVolume?: string;
    targetCountries?: string;
  }
): Promise<string> {
  const ticketId = makeId('tkt');
  const ticketRef = doc(db, 'users', userId, 'tickets', ticketId);

  const payload: Record<string, unknown> = {
    ownerId: userId,
    ticketType: input.ticketType,
    category: input.category.trim().slice(0, 64),
    subject: input.subject.trim().slice(0, 140),
    message: input.message.trim().slice(0, 2000),
    contactInfo: input.contactInfo.trim().slice(0, 120),
    status: 'open',
    createdAt: serverTimestamp(),
  };

  if (input.orderReference?.trim()) {
    payload.orderReference = input.orderReference.trim().slice(0, 80);
  }
  if (input.businessName?.trim()) {
    payload.businessName = input.businessName.trim().slice(0, 100);
  }
  if (input.estimatedVolume?.trim()) {
    payload.estimatedVolume = input.estimatedVolume.trim().slice(0, 64);
  }
  if (input.targetCountries?.trim()) {
    payload.targetCountries = input.targetCountries.trim().slice(0, 160);
  }

  try {
    await writeBatch(db).set(ticketRef, payload).commit();
    return ticketId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${userId}/tickets/${ticketId}`);
  }
}

export async function deleteSupportTicket(userId: string, ticketId: string): Promise<void> {
  try {
    const { res, data } = await authedFetchJson<{ ok?: boolean }>(
      `/api/support/tickets/${encodeURIComponent(ticketId)}`,
      { method: 'DELETE' }
    );
    if (res.ok && data.ok) return;
    if (!(res.status === 503 && data.code === 'ADMIN_SDK_NOT_CONFIGURED')) {
      throw new Error(data.error || 'Unable to remove ticket right now.');
    }
  } catch (err) {
    if (!(err instanceof TypeError)) {
      throw err;
    }
  }

  const ticketRef = doc(db, 'users', userId, 'tickets', ticketId);
  try {
    await deleteDoc(ticketRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${userId}/tickets/${ticketId}`);
  }
}

export function mapTicketDoc(id: string, data: Record<string, unknown>): SupportTicket {
  return {
    id,
    ownerId: String(data.ownerId || ''),
    ticketType: data.ticketType === 'wholesale' ? 'wholesale' : 'complaint',
    category: String(data.category || ''),
    subject: String(data.subject || ''),
    message: String(data.message || ''),
    contactInfo: String(data.contactInfo || ''),
    orderReference: data.orderReference ? String(data.orderReference) : null,
    businessName: data.businessName ? String(data.businessName) : null,
    estimatedVolume: data.estimatedVolume ? String(data.estimatedVolume) : null,
    targetCountries: data.targetCountries ? String(data.targetCountries) : null,
    status:
      data.status === 'resolved' || data.status === 'in_review' ? data.status : 'open',
    adminReply: data.adminReply ? String(data.adminReply) : null,
    adminReplyByName: data.adminReplyByName ? String(data.adminReplyByName) : null,
    createdAt: tsToIso(data.createdAt),
  };
}

export const BOOTSTRAP_ADMIN_EMAIL = 'mickelectrical22@gmail.com';

export async function getUserAdminRole(user: User): Promise<AdminRole | null> {
  if (
    user.emailVerified &&
    user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()
  ) {
    return 'owner';
  }
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    if (snap.exists()) return 'staff';
  } catch {
    // Fall through to users/{uid} role check
  }
  try {
    const userSnap = await getDoc(doc(db, 'users', user.uid));
    if (userSnap.exists()) {
      const rawRole = String(userSnap.data()?.role || '')
        .trim()
        .toLowerCase();
      if (rawRole === 'staff' || rawRole === 'admin') {
        return 'staff';
      }
    }
  } catch {
    // Ignore read errors
  }
  return null;
}

export function mapPlatformSettingsDoc(data: Record<string, unknown>): PlatformSettings {
  return {
    exchangeRateNgn:
      typeof data.exchangeRateNgn === 'number' && data.exchangeRateNgn >= 100
        ? data.exchangeRateNgn
        : 1650,
    markupNgn:
      typeof data.markupNgn === 'number' && data.markupNgn >= 0 ? data.markupNgn : 350,
    airtimeMarkupPercent:
      typeof data.airtimeMarkupPercent === 'number' &&
      data.airtimeMarkupPercent >= -5 &&
      data.airtimeMarkupPercent <= 20
        ? data.airtimeMarkupPercent
        : 0,
    dataMarkupNgn:
      typeof data.dataMarkupNgn === 'number' && data.dataMarkupNgn >= 0 && data.dataMarkupNgn <= 5000
        ? data.dataMarkupNgn
        : 50,
    billsFeeNgn:
      typeof data.billsFeeNgn === 'number' && data.billsFeeNgn >= 0 && data.billsFeeNgn <= 5000
        ? data.billsFeeNgn
        : 100,
    socialMarkupPercent:
      typeof data.socialMarkupPercent === 'number' &&
      data.socialMarkupPercent >= 0 &&
      data.socialMarkupPercent <= 500
        ? data.socialMarkupPercent
        : 65,
    bankName: data.bankName === 'Moniepoint' ? 'Moniepoint' : 'Wema Bank',
    smsProvider:
      data.smsProvider === 'sms-activate' ||
      data.smsProvider === 'daisysms' ||
      data.smsProvider === 'smspool'
        ? data.smsProvider
        : '5sim',
    updatedBy: data.updatedBy ? String(data.updatedBy) : undefined,
    updatedAt: data.updatedAt ? tsToIso(data.updatedAt) : undefined,
  };
}

export async function saveGlobalPlatformSettings(
  adminUid: string,
  settings: PlatformSettings
): Promise<void> {
  const ref = doc(db, 'settings', 'pricing');
  const payload = {
    exchangeRateNgn: Math.max(100, Math.min(10000, Math.round(settings.exchangeRateNgn))),
    markupNgn: Math.max(0, Math.min(50000, Math.round(settings.markupNgn))),
    airtimeMarkupPercent: Math.max(
      -5,
      Math.min(20, Math.round((Number(settings.airtimeMarkupPercent ?? 0) || 0) * 10) / 10)
    ),
    dataMarkupNgn: Math.max(0, Math.min(5000, Math.round(Number(settings.dataMarkupNgn ?? 50)))),
    billsFeeNgn: Math.max(0, Math.min(5000, Math.round(Number(settings.billsFeeNgn ?? 100)))),
    socialMarkupPercent: Math.max(
      0,
      Math.min(500, Math.round(Number(settings.socialMarkupPercent ?? 65)))
    ),
    bankName: settings.bankName === 'Moniepoint' ? 'Moniepoint' : 'Wema Bank',
    smsProvider:
      settings.smsProvider === 'sms-activate' ||
      settings.smsProvider === 'daisysms' ||
      settings.smsProvider === 'smspool'
        ? settings.smsProvider
        : '5sim',
    updatedBy: adminUid,
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/pricing');
  }
}

export interface AdminDashboardStats {
  totalUsers: number;
  totalWalletKobo: number;
  totalRevenueKobo: number;
  totalOrders: number;
  activeOrders: number;
  totalTickets: number;
  openTickets: number;
}

export async function fetchAdminDashboardData(isOwner = true): Promise<{
  users: UserProfile[];
  tickets: SupportTicket[];
  orders: OrderRecord[];
  admins: AdminRecord[];
  stats: AdminDashboardStats;
}> {
  try {
    const [usersSnap, ticketsSnap, ordersSnap, adminsSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(100))),
      getDocs(query(collectionGroup(db, 'tickets'), limit(100))),
      getDocs(query(collectionGroup(db, 'orders'), limit(100))),
      getDocs(query(collection(db, 'admins'), limit(50))),
    ]);

    const users: UserProfile[] = usersSnap.docs
      .map((d) => {
        const data = d.data();
        const email = String(data.email || '');
        const displayName = String(data.displayName || 'User');
        return {
          uid: String(data.uid || d.id),
          email,
          displayName,
          username:
            typeof data.username === 'string' && data.username
              ? data.username
              : buildDefaultUsername(displayName, email, d.id),
          photoURL: sanitizePhotoUrl(data.photoURL),
          balanceCents: Number(data.balanceCents ?? 0),
          createdAt: tsToIso(data.createdAt),
          updatedAt: tsToIso(data.updatedAt),
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const tickets: SupportTicket[] = ticketsSnap.docs
      .map((d) => mapTicketDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const orders: OrderRecord[] = ordersSnap.docs
      .map((d) => mapOrderDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const admins: AdminRecord[] = adminsSnap.docs
      .map((d) => {
        const data = d.data();
        return {
          uid: String(data.uid || d.id),
          email: String(data.email || ''),
          role: 'staff' as const,
          addedBy: String(data.addedBy || ''),
          createdAt: tsToIso(data.createdAt),
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    // Fallback totals derived from the loaded docs
    const fallbackStats: AdminDashboardStats = {
      totalUsers: users.length,
      totalWalletKobo: isOwner
        ? users.reduce((acc, u) => acc + Math.max(0, u.balanceCents || 0), 0)
        : 0,
      totalRevenueKobo: isOwner
        ? orders
            .filter((o) => o.status !== 'refunded')
            .reduce((acc, o) => acc + Math.max(0, o.costCents || 0), 0)
        : 0,
      totalOrders: orders.length,
      activeOrders: orders.filter((o) => o.status === 'active').length,
      totalTickets: tickets.length,
      openTickets: tickets.filter((t) => t.status !== 'resolved').length,
    };

    // Server-side Firestore aggregations for true platform totals beyond the 100-doc list cap
    const [
      userCountRes,
      ticketCountRes,
      orderCountRes,
      activeOrderCountRes,
      walletSumRes,
      orderRevSumRes,
      refundedRevSumRes,
    ] = await Promise.allSettled([
      getCountFromServer(collection(db, 'users')),
      getCountFromServer(collectionGroup(db, 'tickets')),
      getCountFromServer(collectionGroup(db, 'orders')),
      getCountFromServer(query(collectionGroup(db, 'orders'), where('status', '==', 'active'))),
      isOwner
        ? getAggregateFromServer(collection(db, 'users'), {
            totalWalletKobo: sum('balanceCents'),
          })
        : Promise.resolve(null),
      isOwner
        ? getAggregateFromServer(collectionGroup(db, 'orders'), {
            totalGrossKobo: sum('costCents'),
          })
        : Promise.resolve(null),
      isOwner
        ? getAggregateFromServer(
            query(collectionGroup(db, 'orders'), where('status', '==', 'refunded')),
            { totalRefundedKobo: sum('costCents') }
          )
        : Promise.resolve(null),
    ]);

    const totalUsers =
      userCountRes.status === 'fulfilled'
        ? userCountRes.value.data().count
        : fallbackStats.totalUsers;
    const totalTickets =
      ticketCountRes.status === 'fulfilled'
        ? ticketCountRes.value.data().count
        : fallbackStats.totalTickets;
    const totalOrders =
      orderCountRes.status === 'fulfilled'
        ? orderCountRes.value.data().count
        : fallbackStats.totalOrders;
    const activeOrders =
      activeOrderCountRes.status === 'fulfilled'
        ? activeOrderCountRes.value.data().count
        : fallbackStats.activeOrders;

    const totalWalletKobo =
      isOwner && walletSumRes.status === 'fulfilled' && walletSumRes.value
        ? Math.max(0, Number(walletSumRes.value.data().totalWalletKobo || 0))
        : fallbackStats.totalWalletKobo;

    let totalRevenueKobo = fallbackStats.totalRevenueKobo;
    if (isOwner && orderRevSumRes.status === 'fulfilled' && orderRevSumRes.value) {
      const grossKobo = Math.max(0, Number(orderRevSumRes.value.data().totalGrossKobo || 0));
      const refundedKobo =
        refundedRevSumRes.status === 'fulfilled' && refundedRevSumRes.value
          ? Math.max(0, Number(refundedRevSumRes.value.data().totalRefundedKobo || 0))
          : orders
              .filter((o) => o.status === 'refunded')
              .reduce((acc, o) => acc + Math.max(0, o.costCents || 0), 0);
      totalRevenueKobo = Math.max(0, grossKobo - refundedKobo);
    }

    return {
      users,
      tickets,
      orders,
      admins,
      stats: {
        totalUsers,
        totalWalletKobo,
        totalRevenueKobo,
        totalOrders,
        activeOrders,
        totalTickets,
        openTickets: fallbackStats.openTickets,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin_dashboard');
  }
}

export async function adminResolveOrder(
  ownerId: string,
  orderId: string,
  channelId?: string | null
): Promise<void> {
  const orderRef = doc(db, 'users', ownerId, 'orders', orderId);
  try {
    await updateDoc(orderRef, { status: 'completed' });
    if (channelId) {
      try {
        await updateDoc(doc(db, 'users', ownerId, 'channels', channelId), {
          status: 'completed',
        });
      } catch {
        // Non-fatal if channel was already deleted or expired
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${ownerId}/orders/${orderId}`);
  }
}

export async function adminUpdateSupportTicket(
  ownerId: string,
  ticketId: string,
  status: SupportTicket['status'],
  adminReply: string
): Promise<void> {
  const ref = doc(db, 'users', ownerId, 'tickets', ticketId);
  const trimmedReply = adminReply.trim().slice(0, 2000);
  try {
    await updateDoc(ref, {
      status,
      adminReply: trimmedReply || null,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${ownerId}/tickets/${ticketId}`);
  }
}

export function mapStaffInviteDoc(id: string, data: Record<string, unknown>): StaffInvite {
  return {
    token: String(data.token || id),
    email: String(data.email || ''),
    role: 'staff',
    status:
      data.status === 'accepted' || data.status === 'revoked' ? data.status : 'pending',
    createdBy: String(data.createdBy || ''),
    createdAt: tsToIso(data.createdAt),
    expiresAtMs: Number(data.expiresAtMs || 0),
    acceptedByUid: data.acceptedByUid ? String(data.acceptedByUid) : null,
    acceptedAt: data.acceptedAt ? tsToIso(data.acceptedAt) : null,
  };
}

export async function fetchOwnerStaffInvites(): Promise<StaffInvite[]> {
  try {
    const snap = await getDocs(query(collection(db, 'staffInvites'), limit(100)));
    return snap.docs
      .map((d) => mapStaffInviteDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'staffInvites');
  }
}

export async function createStaffInvite(
  ownerUid: string,
  targetEmail: string
): Promise<StaffInvite> {
  const cleanEmail = targetEmail.trim().toLowerCase().slice(0, 254);
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  if (cleanEmail === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
    throw new Error('That email already belongs to the Owner account.');
  }

  const token = generateSecureInviteToken();
  const expiresAtMs = Date.now() + 7 * 24 * 60 * 60 * 1000;
  try {
    await setDoc(doc(db, 'staffInvites', token), {
      token,
      email: cleanEmail,
      role: 'staff',
      status: 'pending',
      createdBy: ownerUid,
      createdAt: serverTimestamp(),
      expiresAtMs,
    });
    return {
      token,
      email: cleanEmail,
      role: 'staff',
      status: 'pending',
      createdBy: ownerUid,
      createdAt: new Date().toISOString(),
      expiresAtMs,
      acceptedByUid: null,
      acceptedAt: null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `staffInvites/${token}`);
  }
}

export async function revokeStaffInvite(token: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'staffInvites', token), {
      status: 'revoked',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `staffInvites/${token}`);
  }
}

export async function acceptStaffInvite(user: User, token: string): Promise<void> {
  const cleanToken = token.trim();
  const userEmail = (user.email || '').trim().toLowerCase();
  if (!cleanToken || !userEmail) {
    throw new Error('Invalid invite link or account email.');
  }

  const inviteRef = doc(db, 'staffInvites', cleanToken);
  const adminRef = doc(db, 'admins', user.uid);

  const inviteSnap = await getDoc(inviteRef);
  if (!inviteSnap.exists()) {
    throw new Error('This Staff Admin invite link is invalid or no longer exists.');
  }
  const invite = mapStaffInviteDoc(
    inviteSnap.id,
    inviteSnap.data() as Record<string, unknown>
  );

  if (invite.email.toLowerCase() !== userEmail) {
    throw new Error(`This invite link is reserved for ${invite.email}.`);
  }
  if (invite.status === 'revoked') {
    throw new Error('This Staff Admin invite link was revoked by the Owner.');
  }
  if (invite.status === 'accepted') {
    const existingAdmin = await getDoc(adminRef);
    if (existingAdmin.exists()) {
      return;
    }
    throw new Error('This invite link has already been used.');
  }
  if (invite.expiresAtMs <= Date.now()) {
    throw new Error('This invite link has expired. Ask the Owner to generate a new one.');
  }

  const batch = writeBatch(db);
  batch.update(inviteRef, {
    status: 'accepted',
    acceptedByUid: user.uid,
    acceptedAt: serverTimestamp(),
  });
  batch.set(adminRef, {
    uid: user.uid,
    email: userEmail,
    role: 'staff',
    inviteToken: cleanToken,
    addedBy: invite.createdBy,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `staffInvites/${cleanToken}`);
  }
}

export async function ownerRemoveStaffAccount(targetUid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'admins', targetUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `admins/${targetUid}`);
  }
}
