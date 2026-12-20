import crypto from 'node:crypto';
import {
  applicationDefault,
  cert,
  getApp,
  getApps,
  initializeApp,
  type App,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore';
import {
  computeCompletedSpendKobo,
  computeTierProgressState,
  evaluateTierClaimEligibility,
  isRewardTierId,
  type ClaimedTierRecord,
  type RewardTierDefinition,
  type RewardTierId,
  type SanitizedRewardTierSummary,
} from './rewardTiers.ts';

const DEFAULT_PROJECT_ID = 'twele-sms';

let adminAppInstance: App | null = null;
let adminDbInstance: Firestore | null = null;
let adminAuthInstance: Auth | null = null;
let hasExplicitCredentials = false;
let initAttempted = false;

interface RawServiceAccountJson {
  project_id?: string;
  client_email?: string;
  private_key?: string;
  projectId?: string;
  clientEmail?: string;
  privateKey?: string;
}

function parseServiceAccountFromEnv(): ServiceAccount | null {
  const raw = (process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as RawServiceAccountJson;
    const projectId = (parsed.project_id || parsed.projectId || '').trim();
    const clientEmail = (parsed.client_email || parsed.clientEmail || '').trim();
    const privateKeyRaw = parsed.private_key || parsed.privateKey || '';
    const privateKey = privateKeyRaw.replace(/\\n/g, '\n').trim();

    if (!projectId || !clientEmail || !privateKey) {
      console.error(
        'FIREBASE_SERVICE_ACCOUNT is missing project_id, client_email, or private_key.'
      );
      return null;
    }

    return {
      projectId,
      clientEmail,
      privateKey,
    };
  } catch {
    console.error('FIREBASE_SERVICE_ACCOUNT is not valid JSON.');
    return null;
  }
}

function ensureAdminInitialized(): App {
  if (adminAppInstance) {
    return adminAppInstance;
  }

  if (getApps().length > 0) {
    adminAppInstance = getApp();
    return adminAppInstance;
  }

  initAttempted = true;
  const serviceAccount = parseServiceAccountFromEnv();

  if (serviceAccount) {
    hasExplicitCredentials = true;
    adminAppInstance = initializeApp({
      credential: cert(serviceAccount),
      projectId: serviceAccount.projectId || DEFAULT_PROJECT_ID,
    });
    return adminAppInstance;
  }

  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    hasExplicitCredentials = true;
    adminAppInstance = initializeApp({
      credential: applicationDefault(),
      projectId: (process.env.FIREBASE_PROJECT_ID || DEFAULT_PROJECT_ID).trim(),
    });
    return adminAppInstance;
  }

  // Fallback with projectId only — supports verifyIdToken() even before service account is set
  hasExplicitCredentials = false;
  adminAppInstance = initializeApp({
    projectId: (process.env.FIREBASE_PROJECT_ID || DEFAULT_PROJECT_ID).trim(),
  });
  return adminAppInstance;
}

export function isAdminFirestoreConfigured(): boolean {
  if (!initAttempted) {
    ensureAdminInitialized();
  }
  return hasExplicitCredentials;
}

export function getAdminAuth(): Auth {
  if (!adminAuthInstance) {
    adminAuthInstance = getAuth(ensureAdminInitialized());
  }
  return adminAuthInstance;
}

export function getAdminDb(): Firestore {
  if (!adminDbInstance) {
    const app = ensureAdminInitialized();
    const customDbId = (process.env.FIREBASE_DATABASE_ID || '').trim();
    adminDbInstance =
      customDbId && customDbId !== '(default)' ? getFirestore(app, customDbId) : getFirestore(app);
  }
  return adminDbInstance;
}

export interface VerifiedAdminToken {
  uid: string;
  email: string;
  name: string;
  emailVerified: boolean;
  role: string | null;
  totpVerified: boolean;
  otpVerified: boolean;
  webauthnVerified: boolean;
  authTimeSec?: number;
}

export async function verifyAdminIdToken(
  idToken: string
): Promise<VerifiedAdminToken | null> {
  try {
    const decoded = await getAdminAuth().verifyIdToken(idToken);
    if (!decoded.uid) return null;
    const rawRole = (decoded as Record<string, unknown>).role;
    const rawTotp = (decoded as Record<string, unknown>).totpVerified;
    const rawOtp = (decoded as Record<string, unknown>).otpVerified;
    const rawWebauthn = (decoded as Record<string, unknown>).webauthnVerified;

    let email = typeof decoded.email === 'string' ? decoded.email : '';
    let name = typeof decoded.name === 'string' ? decoded.name : '';
    let emailVerified = Boolean(decoded.email_verified);

    // Custom tokens may omit email/email_verified on the JWT; enrich from Firebase Auth when Admin SDK is ready
    if ((!email || !emailVerified) && isAdminFirestoreConfigured()) {
      try {
        const userRecord = await getAdminAuth().getUser(decoded.uid);
        if (!email && userRecord.email) {
          email = userRecord.email;
        }
        if (!name && userRecord.displayName) {
          name = userRecord.displayName;
        }
        if (userRecord.emailVerified) {
          emailVerified = true;
        }
      } catch {
        // Proceed with decoded token claims
      }
    }

    return {
      uid: decoded.uid,
      email,
      name,
      emailVerified,
      role: typeof rawRole === 'string' ? rawRole : null,
      totpVerified: rawTotp === true,
      otpVerified: rawOtp === true,
      webauthnVerified: rawWebauthn === true,
      authTimeSec: typeof decoded.auth_time === 'number' ? decoded.auth_time : undefined,
    };
  } catch {
    return null;
  }
}

export async function markUserEmailVerifiedAdmin(uid: string): Promise<void> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  await getAdminAuth().updateUser(uid, { emailVerified: true });
}

export async function updateUserPasswordAdmin(uid: string, newPassword: string): Promise<void> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  if (typeof newPassword !== 'string' || newPassword.length < 6 || newPassword.length > 128) {
    throw new Error('Password must be between 6 and 128 characters.');
  }
  await getAdminAuth().updateUser(uid, { password: newPassword });
}

export async function resolveUserGreetingNameAdmin(
  uid: string,
  email: string,
  authDisplayName?: string
): Promise<string> {
  try {
    if (isAdminFirestoreConfigured() && uid) {
      const snap = await getAdminDb().collection('users').doc(uid).get();
      if (snap.exists) {
        const data = snap.data() as { displayName?: string; username?: string } | undefined;
        const dbName = typeof data?.displayName === 'string' ? data.displayName.trim() : '';
        if (dbName) return dbName.slice(0, 80);
        const dbUsername = typeof data?.username === 'string' ? data.username.trim() : '';
        if (dbUsername) return dbUsername.slice(0, 60);
      }
    }
  } catch {
    // Fall back safely to Firebase Auth display name or email prefix
  }

  const cleanAuthName = (authDisplayName || '').trim();
  if (cleanAuthName) return cleanAuthName.slice(0, 80);

  const prefix = (email.split('@')[0] || '').replace(/[._-]+/g, ' ').trim();
  if (prefix) {
    return prefix.charAt(0).toUpperCase() + prefix.slice(1, 60);
  }
  return 'Customer';
}

export async function findAuthUserByEmailAdmin(
  email: string
): Promise<{ uid: string; email: string; displayName: string; emailVerified: boolean } | null> {
  if (!isAdminFirestoreConfigured()) {
    return null;
  }
  try {
    const record = await getAdminAuth().getUserByEmail(email.trim().toLowerCase());
    return {
      uid: record.uid,
      email: (record.email || email).toLowerCase(),
      displayName: record.displayName || '',
      emailVerified: Boolean(record.emailVerified),
    };
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/user-not-found') {
      return null;
    }
    throw err;
  }
}

export async function findAuthUserByUidAdmin(
  uid: string
): Promise<{ uid: string; email: string; displayName: string; emailVerified: boolean } | null> {
  if (!isAdminFirestoreConfigured()) {
    return null;
  }
  try {
    const record = await getAdminAuth().getUser(uid.trim());
    return {
      uid: record.uid,
      email: (record.email || '').toLowerCase(),
      displayName: record.displayName || '',
      emailVerified: Boolean(record.emailVerified),
    };
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/user-not-found') {
      return null;
    }
    throw err;
  }
}

export async function findOrCreateVerifiedUserAdmin(input: {
  email: string;
  displayName?: string;
  username?: string;
}): Promise<{ uid: string; email: string; displayName: string; isNewUser: boolean }> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const cleanEmail = input.email.trim().toLowerCase();
  const preferredName = (input.displayName || '').trim().slice(0, 100);
  const auth = getAdminAuth();
  const db = getAdminDb();

  let uid: string;
  let displayName = preferredName || cleanEmail.split('@')[0] || 'Twele User';
  let isNewUser = false;

  try {
    const existing = await auth.getUserByEmail(cleanEmail);
    uid = existing.uid;
    displayName = existing.displayName || displayName;
    if (!existing.emailVerified || (!existing.displayName && preferredName)) {
      await auth.updateUser(uid, {
        emailVerified: true,
        ...(preferredName && !existing.displayName ? { displayName: preferredName } : {}),
      });
    }
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code !== 'auth/user-not-found') {
      throw err;
    }
    const created = await auth.createUser({
      email: cleanEmail,
      displayName,
      emailVerified: true,
    });
    uid = created.uid;
    isNewUser = true;
  }

  // Ensure Firestore user profile exists with 0 balance for new accounts
  const userRef = db.collection('users').doc(uid);
  const userSnap = await userRef.get();
  if (!userSnap.exists) {
    const rawUsername = (input.username || displayName || cleanEmail.split('@')[0] || 'user')
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '')
      .slice(0, 24);
    const safeUsername =
      rawUsername.length >= 3
        ? rawUsername
        : `user${uid.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6)}`;
    await userRef.set({
      uid,
      email: cleanEmail,
      displayName: displayName.slice(0, 100),
      username: safeUsername,
      balanceCents: 0,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  }

  return { uid, email: cleanEmail, displayName, isNewUser };
}

export async function createCustomAuthTokenAdmin(
  uid: string,
  claims: Record<string, unknown>
): Promise<string> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  return getAdminAuth().createCustomToken(uid, claims);
}

export async function findStaffAdminRecordByEmail(
  email: string
): Promise<{ uid: string; email: string } | null> {
  if (!isAdminFirestoreConfigured()) {
    return null;
  }
  const cleanEmail = email.trim().toLowerCase();
  const db = getAdminDb();
  const snap = await db
    .collection('admins')
    .where('email', '==', cleanEmail)
    .limit(1)
    .get();
  if (!snap.empty) {
    const docSnap = snap.docs[0];
    const data = docSnap.data() || {};
    return {
      uid: String(data.uid || docSnap.id),
      email: String(data.email || cleanEmail).toLowerCase(),
    };
  }

  const userSnap = await db
    .collection('users')
    .where('email', '==', cleanEmail)
    .limit(1)
    .get();
  if (!userSnap.empty) {
    const uDoc = userSnap.docs[0];
    const uData = uDoc.data() || {};
    const uRole = typeof uData.role === 'string' ? uData.role.trim().toLowerCase() : '';
    if (uRole === 'staff' || uRole === 'admin') {
      return {
        uid: String(uData.uid || uDoc.id),
        email: String(uData.email || cleanEmail).toLowerCase(),
      };
    }
  }
  return null;
}

export async function savePlatformPricingAdmin(
  ownerUid: string,
  settings: {
    exchangeRateNgn: number;
    markupNgn: number;
    airtimeMarkupPercent: number;
    dataMarkupNgn: number;
    billsFeeNgn: number;
    socialMarkupPercent: number;
    bankName: 'Wema Bank' | 'Moniepoint';
    smsProvider: '5sim' | 'sms-activate' | 'daisysms' | 'smspool';
  }
): Promise<void> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const db = getAdminDb();
  await db.collection('settings').doc('pricing').set(
    {
      exchangeRateNgn: settings.exchangeRateNgn,
      markupNgn: settings.markupNgn,
      airtimeMarkupPercent: settings.airtimeMarkupPercent,
      dataMarkupNgn: settings.dataMarkupNgn,
      billsFeeNgn: settings.billsFeeNgn,
      socialMarkupPercent: settings.socialMarkupPercent,
      bankName: settings.bankName,
      smsProvider: settings.smsProvider,
      updatedBy: ownerUid,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );
}

export async function createStaffInviteAdmin(
  ownerUid: string,
  targetEmail: string
): Promise<{
  token: string;
  email: string;
  role: 'staff';
  status: 'pending';
  createdBy: string;
  createdAt: string;
  expiresAtMs: number;
}> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const cleanEmail = targetEmail.trim().toLowerCase().slice(0, 254);
  const token = `inv_${crypto.randomBytes(18).toString('hex')}`;
  const expiresAtMs = Date.now() + 7 * 24 * 60 * 60 * 1000;
  const db = getAdminDb();
  await db.collection('staffInvites').doc(token).set({
    token,
    email: cleanEmail,
    role: 'staff',
    status: 'pending',
    createdBy: ownerUid,
    createdAt: FieldValue.serverTimestamp(),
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
  };
}

export async function revokeStaffInviteAdmin(token: string): Promise<void> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const db = getAdminDb();
  await db.collection('staffInvites').doc(token).update({
    status: 'revoked',
  });
}

export async function removeStaffAccountAdmin(targetUid: string): Promise<void> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const db = getAdminDb();
  await db.collection('admins').doc(targetUid).delete();
}

export async function completeStaffInviteAdmin(input: {
  uid: string;
  email: string;
  displayName?: string;
  token: string;
}): Promise<{
  uid: string;
  email: string;
  displayName: string;
  role: 'staff';
  customToken: string;
}> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }

  const cleanUid = input.uid.trim();
  const cleanEmail = input.email.trim().toLowerCase();
  const cleanToken = input.token.trim();
  const cleanName = (input.displayName || cleanEmail.split('@')[0] || 'Staff Member')
    .trim()
    .slice(0, 80);

  if (!cleanUid || !cleanEmail || !cleanToken) {
    throw new Error('Missing required invitation activation parameters.');
  }

  const db = getAdminDb();
  const inviteRef = db.collection('staffInvites').doc(cleanToken);
  const adminRef = db.collection('admins').doc(cleanUid);
  const userRef = db.collection('users').doc(cleanUid);

  await db.runTransaction(async (tx) => {
    const [inviteSnap, existingUserSnap] = await Promise.all([
      tx.get(inviteRef),
      tx.get(userRef),
    ]);
    if (!inviteSnap.exists) {
      throw new Error('This staff invitation link is invalid or no longer exists.');
    }

    const invite = inviteSnap.data() || {};
    const inviteEmail = String(invite.email || '').trim().toLowerCase();
    const status = String(invite.status || '').trim().toLowerCase();
    const expiresAtMs = Number(invite.expiresAtMs ?? 0);

    if (inviteEmail !== cleanEmail) {
      throw new Error(`This invitation was issued for ${inviteEmail}. Please sign in with that exact email.`);
    }

    if (status === 'accepted') {
      const acceptedBy = String(invite.acceptedBy || '').trim();
      if (acceptedBy && acceptedBy === cleanUid) {
        // Idempotent retry by the same newly created staff member
        return;
      }
      throw new Error('This one-time staff invitation link has already been used.');
    }

    if (status !== 'pending') {
      throw new Error('This staff invitation has been revoked or is no longer active.');
    }

    if (expiresAtMs > 0 && Date.now() > expiresAtMs) {
      throw new Error('This staff invitation link has expired. Ask the Owner for a fresh invite.');
    }

    tx.set(
      adminRef,
      {
        uid: cleanUid,
        email: cleanEmail,
        displayName: cleanName,
        role: 'staff',
        invitedBy: String(invite.createdBy || ''),
        verifiedStaffBadge: true,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    const existingUserData = existingUserSnap.exists ? existingUserSnap.data() || {} : {};
    const staffUserPatch: Record<string, unknown> = {
      uid: cleanUid,
      email: cleanEmail,
      displayName: cleanName,
      username:
        typeof existingUserData.username === 'string' && existingUserData.username.trim()
          ? existingUserData.username.trim()
          : defaultUsernameAdmin(cleanName, cleanEmail, cleanUid),
      role: 'staff',
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (typeof existingUserData.balanceCents !== 'number') {
      staffUserPatch.balanceCents = 0;
    }
    if (!existingUserData.createdAt) {
      staffUserPatch.createdAt = FieldValue.serverTimestamp();
    }

    tx.set(userRef, staffUserPatch, { merge: true });

    tx.update(inviteRef, {
      status: 'accepted',
      acceptedBy: cleanUid,
      acceptedAt: FieldValue.serverTimestamp(),
    });
  });

  await markUserEmailVerifiedAdmin(cleanUid).catch(() => {});

  const customToken = await createCustomAuthTokenAdmin(cleanUid, {
    role: 'staff',
    otpVerified: true,
    otpVerifiedAt: Date.now(),
  });

  return {
    uid: cleanUid,
    email: cleanEmail,
    displayName: cleanName,
    role: 'staff',
    customToken,
  };
}

const OWNER_ADMIN_EMAIL = 'mickelectrical22@gmail.com';

function tsToIsoAdmin(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (val instanceof Date) return val.toISOString();
  if (
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (
    typeof val === 'object' &&
    '_seconds' in val &&
    typeof (val as { _seconds: number })._seconds === 'number'
  ) {
    return new Date((val as { _seconds: number })._seconds * 1000).toISOString();
  }
  return new Date().toISOString();
}

function defaultUsernameAdmin(displayName: string, email: string, uid: string): string {
  const base = (displayName || email.split('@')[0] || 'user')
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 22);
  if (base.length >= 3) return base;
  return `user${uid.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6)}`;
}

export async function getUserRoleAdmin(
  uid: string,
  email: string
): Promise<'owner' | 'staff' | 'user'> {
  const cleanEmail = email.trim().toLowerCase();
  if (cleanEmail === OWNER_ADMIN_EMAIL) {
    return 'owner';
  }
  if (!isAdminFirestoreConfigured()) {
    return 'user';
  }
  const db = getAdminDb();
  if (uid) {
    const byUid = await db.collection('admins').doc(uid).get();
    if (byUid.exists) {
      return 'staff';
    }
    const userDoc = await db.collection('users').doc(uid).get();
    if (userDoc.exists) {
      const rawRole = String(userDoc.data()?.role || '')
        .trim()
        .toLowerCase();
      if (rawRole === 'staff' || rawRole === 'admin') {
        return 'staff';
      }
    }
  }
  if (cleanEmail) {
    const byEmail = await db
      .collection('admins')
      .where('email', '==', cleanEmail)
      .limit(1)
      .get();
    if (!byEmail.empty) {
      return 'staff';
    }
  }
  return 'user';
}

export interface AdminOverviewPayload {
  role: 'owner' | 'staff';
  stats: {
    totalUsers: number;
    totalWalletKobo: number;
    totalRevenueKobo: number;
    totalOrders: number;
    activeOrders: number;
    completedOrders: number;
    refundedOrders: number;
    dailyVolume: number;
    activeNumbers: number;
    staffCount: number;
    totalTickets: number;
    openTickets: number;
    wholesaleTickets: number;
  };
  users: Array<{
    uid: string;
    email: string;
    displayName: string;
    username: string;
    photoURL: string | null;
    balanceCents: number;
    createdAt: string;
    updatedAt: string;
  }>;
  userDirectory: Record<
    string,
    { uid: string; displayName: string; username: string; email: string }
  >;
  orders: Array<{
    id: string;
    ownerId: string;
    channelId: string;
    platformName: string;
    region: string;
    address: string;
    rentalMode: 'one_time' | 'rental_30d';
    costCents: number;
    customerPriceNgn: number;
    markupKobo?: number;
    wholesaleKobo?: number;
    status: 'active' | 'completed' | 'refunded';
    createdAt: string;
  }>;
  serviceOrders: AdminServiceOrderRecord[];
  tickets: Array<{
    id: string;
    ownerId: string;
    ticketType: 'complaint' | 'wholesale';
    category: string;
    subject: string;
    message: string;
    contactInfo: string;
    orderReference: string | null;
    businessName: string | null;
    estimatedVolume: string | null;
    targetCountries: string | null;
    status: 'open' | 'in_review' | 'resolved';
    adminReply: string | null;
    adminReplyByName: string | null;
    createdAt: string;
  }>;
  admins: Array<{
    uid: string;
    email: string;
    role: 'staff';
    addedBy: string;
    createdAt: string;
  }>;
  staffInvites: Array<{
    token: string;
    email: string;
    role: 'staff';
    status: 'pending' | 'accepted' | 'revoked';
    createdBy: string;
    createdAt: string;
    expiresAtMs: number;
    acceptedByUid: string | null;
    acceptedAt: string | null;
  }>;
  platformSettings: {
    exchangeRateNgn: number;
    markupNgn: number;
    airtimeMarkupPercent: number;
    dataMarkupNgn: number;
    billsFeeNgn: number;
    socialMarkupPercent: number;
    bankName: 'Wema Bank' | 'Moniepoint';
    smsProvider: '5sim' | 'sms-activate' | 'daisysms' | 'smspool';
    updatedBy?: string;
    updatedAt?: string;
  } | null;
  payments: AdminPaymentRecord[];
  actionLogs: AdminActionLogRecord[];
}

export interface AdminPaymentRecord {
  id: string;
  reference: string;
  userId: string;
  email: string;
  provider: 'paystack' | 'paystack_ghana_momo' | 'monnify' | 'nowpayments';
  providerLabel: string;
  amountNaira: number;
  amountKobo: number;
  currency: string;
  status: string;
  createdAt: string;
}

export interface AdminActionLogRecord {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorRole: 'owner' | 'staff';
  action: string;
  target: string;
  details: string;
  createdAt: string;
}

export interface AdminServiceOrderRecord {
  id: string;
  orderId: string;
  userId: string;
  provider: string;
  serviceKind: string;
  category: 'airtime' | 'data' | 'bills' | 'other';
  title: string;
  targetLabel: string;
  costKobo: number;
  status: 'processing' | 'completed' | 'failed' | 'refunded';
  createdAt: string;
}

function classifyServiceOrderCategory(
  title: string,
  serviceKind: string
): 'airtime' | 'data' | 'bills' | 'other' {
  if (serviceKind !== 'airtime-bills') return 'other';
  if (/\bdata\b/i.test(title)) return 'data';
  if (/\bairtime\b/i.test(title)) return 'airtime';
  return 'bills';
}

function mapServiceOrdersFromSnap(
  snap: FirebaseFirestore.QuerySnapshot | null
): AdminServiceOrderRecord[] {
  if (!snap) return [];
  const rows: AdminServiceOrderRecord[] = snap.docs.map((docSnap) => {
    const d = docSnap.data() || {};
    const title = String(d.title || 'Digital Service');
    const serviceKind = String(d.serviceKind || 'airtime-bills');
    const rawStatus = String(d.status || 'completed');
    const status: AdminServiceOrderRecord['status'] =
      rawStatus === 'processing' ||
      rawStatus === 'completed' ||
      rawStatus === 'failed' ||
      rawStatus === 'refunded'
        ? rawStatus
        : 'completed';

    return {
      id: docSnap.id,
      orderId: String(d.orderId || docSnap.id),
      userId: String(d.userId || ''),
      provider: d.provider === 'social_gateway' ? 'Social Gateway' : String(d.provider || 'clubkonnect'),
      serviceKind,
      category: classifyServiceOrderCategory(title, serviceKind),
      title,
      targetLabel: String(d.targetLabel || ''),
      costKobo: Math.max(0, Number(d.costKobo ?? 0) || 0),
      status,
      createdAt: tsToIsoAdmin(d.createdAt),
    };
  });
  return rows.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

function mapAdminOrderSnapshot(
  docSnap: FirebaseFirestore.QueryDocumentSnapshot,
  isOwner: boolean
): {
  order: AdminOverviewPayload['orders'][number];
  rawCostCents: number;
  isWithin24h: boolean;
} {
  const data = docSnap.data() || {};
  const parentUserId = docSnap.ref.parent.parent?.id || '';
  const ownerId = String(data.ownerId || parentUserId);
  const rawStatus = String(data.status || 'active');
  const status: 'active' | 'completed' | 'refunded' =
    rawStatus === 'completed' || rawStatus === 'refunded' ? rawStatus : 'active';
  const rawCostCents = Math.max(0, Number(data.costCents ?? 0) || 0);
  const rawMarkupKobo =
    typeof data.markupKobo === 'number' && Number.isFinite(data.markupKobo) && data.markupKobo >= 0
      ? Math.round(data.markupKobo)
      : undefined;
  const rawWholesaleKobo =
    typeof data.wholesaleKobo === 'number' &&
    Number.isFinite(data.wholesaleKobo) &&
    data.wholesaleKobo >= 0
      ? Math.round(data.wholesaleKobo)
      : undefined;
  const createdAt = tsToIsoAdmin(data.createdAt);
  const createdMs = new Date(createdAt).getTime();
  const isWithin24h = Number.isFinite(createdMs) && Date.now() - createdMs <= 24 * 60 * 60 * 1000;

  return {
    rawCostCents,
    isWithin24h,
    order: {
      id: docSnap.id,
      ownerId,
      channelId: String(data.channelId || ''),
      platformName: String(data.platformName || ''),
      region: String(data.region || ''),
      address: String(data.address || ''),
      rentalMode:
        data.rentalMode === 'rental_30d' ? ('rental_30d' as const) : ('one_time' as const),
      // Never expose wholesale cost, markup, or platform profit amounts to Staff;
      // expose customerPriceNgn (customer's paid retail price) solely for Staff refund requests.
      costCents: isOwner ? rawCostCents : 0,
      customerPriceNgn: Number((rawCostCents / 100).toFixed(2)),
      ...(isOwner && rawMarkupKobo !== undefined ? { markupKobo: rawMarkupKobo } : {}),
      ...(isOwner && rawWholesaleKobo !== undefined ? { wholesaleKobo: rawWholesaleKobo } : {}),
      status,
      createdAt,
    },
  };
}

function mapAdminTicketSnapshot(
  docSnap: FirebaseFirestore.QueryDocumentSnapshot
): AdminOverviewPayload['tickets'][number] {
  const data = docSnap.data() || {};
  const parentUserId = docSnap.ref.parent.parent?.id || '';
  const ownerId = String(data.ownerId || parentUserId);
  const status: 'open' | 'in_review' | 'resolved' =
    data.status === 'resolved' || data.status === 'in_review' ? data.status : 'open';
  const ticketType: 'complaint' | 'wholesale' =
    data.ticketType === 'wholesale' ? 'wholesale' : 'complaint';

  return {
    id: docSnap.id,
    ownerId,
    ticketType,
    category: String(data.category || ''),
    subject: String(data.subject || ''),
    message: String(data.message || ''),
    contactInfo: String(data.contactInfo || ''),
    orderReference: data.orderReference ? String(data.orderReference) : null,
    businessName: data.businessName ? String(data.businessName) : null,
    estimatedVolume: data.estimatedVolume ? String(data.estimatedVolume) : null,
    targetCountries: data.targetCountries ? String(data.targetCountries) : null,
    status,
    adminReply: data.adminReply ? String(data.adminReply) : null,
    adminReplyByName: data.adminReplyByName ? String(data.adminReplyByName) : null,
    createdAt: tsToIsoAdmin(data.createdAt),
  };
}

function mapUserDirectoryFromSnap(
  usersSnap: FirebaseFirestore.QuerySnapshot,
  includeFullProfiles: boolean
): {
  userDirectory: AdminOverviewPayload['userDirectory'];
  users: AdminOverviewPayload['users'];
  totalWalletKobo: number;
} {
  const userDirectory: AdminOverviewPayload['userDirectory'] = {};
  const users: AdminOverviewPayload['users'] = [];
  let totalWalletKobo = 0;

  for (const docSnap of usersSnap.docs) {
    const data = docSnap.data() || {};
    const uid = String(data.uid || docSnap.id);
    const email = String(data.email || '');
    const displayName = String(data.displayName || 'User');
    const username =
      typeof data.username === 'string' && data.username.trim()
        ? data.username.trim()
        : defaultUsernameAdmin(displayName, email, uid);
    const balanceCents = Math.max(0, Number(data.balanceCents ?? 0) || 0);

    userDirectory[uid] = { uid, displayName, username, email };

    if (includeFullProfiles) {
      totalWalletKobo += balanceCents;
      users.push({
        uid,
        email,
        displayName,
        username,
        photoURL: typeof data.photoURL === 'string' ? data.photoURL : null,
        balanceCents,
        createdAt: tsToIsoAdmin(data.createdAt),
        updatedAt: tsToIsoAdmin(data.updatedAt),
      });
    }
  }

  users.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return { userDirectory, users, totalWalletKobo };
}

function mapPaymentsFromSnapshots(
  paystackSnap: FirebaseFirestore.QuerySnapshot | null,
  monnifySnap: FirebaseFirestore.QuerySnapshot | null,
  cryptoSnap: FirebaseFirestore.QuerySnapshot | null
): AdminPaymentRecord[] {
  const list: AdminPaymentRecord[] = [];

  if (paystackSnap) {
    for (const docSnap of paystackSnap.docs) {
      const d = docSnap.data() || {};
      const provider = d.provider === 'paystack_ghana_momo' ? 'paystack_ghana_momo' : 'paystack';
      const amountNaira = Number(d.creditAmountNaira ?? d.amountNaira ?? 0) || 0;
      const amountKobo = Number(d.creditAmountKobo ?? d.amountKobo ?? Math.round(amountNaira * 100)) || 0;
      list.push({
        id: `psk_${docSnap.id}`,
        reference: String(d.reference || docSnap.id),
        userId: String(d.userId || ''),
        email: String(d.email || d.customerEmail || ''),
        provider,
        providerLabel: provider === 'paystack_ghana_momo' ? 'Ghana MoMo' : 'Paystack',
        amountNaira: amountNaira || Math.round(amountKobo / 100),
        amountKobo,
        currency: String(d.currency || 'NGN'),
        status: String(d.status || 'pending'),
        createdAt: tsToIsoAdmin(d.creditedAt || d.createdAt),
      });
    }
  }

  if (monnifySnap) {
    for (const docSnap of monnifySnap.docs) {
      const d = docSnap.data() || {};
      const amountNaira = Number(d.amountNaira ?? 0) || 0;
      const amountKobo = Number(d.amountKobo ?? Math.round(amountNaira * 100)) || 0;
      list.push({
        id: `mnf_${docSnap.id}`,
        reference: String(d.transactionReference || d.paymentReference || docSnap.id),
        userId: String(d.userId || ''),
        email: String(d.customerEmail || ''),
        provider: 'monnify',
        providerLabel: 'Moniepoint',
        amountNaira: amountNaira || Math.round(amountKobo / 100),
        amountKobo,
        currency: String(d.currency || 'NGN'),
        status: String(d.status || 'success'),
        createdAt: tsToIsoAdmin(d.creditedAt || d.createdAt),
      });
    }
  }

  if (cryptoSnap) {
    for (const docSnap of cryptoSnap.docs) {
      const d = docSnap.data() || {};
      const amountNaira = Number(d.creditAmountNaira ?? 0) || 0;
      const amountKobo = Number(d.creditAmountKobo ?? Math.round(amountNaira * 100)) || 0;
      list.push({
        id: `cry_${docSnap.id}`,
        reference: String(d.orderId || docSnap.id),
        userId: String(d.userId || ''),
        email: String(d.email || ''),
        provider: 'nowpayments',
        providerLabel: 'Crypto (USDT)',
        amountNaira: amountNaira || Math.round(amountKobo / 100),
        amountKobo,
        currency: String(d.payCurrency || 'USD').toUpperCase(),
        status: String(d.status || 'pending'),
        createdAt: tsToIsoAdmin(d.creditedAt || d.createdAt),
      });
    }
  }

  return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

function mapActionLogsFromSnap(
  snap: FirebaseFirestore.QuerySnapshot | null,
  filterUid?: string
): AdminActionLogRecord[] {
  if (!snap) return [];
  const rows: AdminActionLogRecord[] = snap.docs.map((docSnap) => {
    const d = docSnap.data() || {};
    return {
      id: docSnap.id,
      actorUid: String(d.actorUid || ''),
      actorEmail: String(d.actorEmail || ''),
      actorRole: d.actorRole === 'staff' ? 'staff' : 'owner',
      action: String(d.action || 'Admin Action'),
      target: String(d.target || ''),
      details: String(d.details || ''),
      createdAt: tsToIsoAdmin(d.createdAt),
    };
  });
  const filtered = filterUid ? rows.filter((r) => r.actorUid === filterUid) : rows;
  return filtered.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function getAdminOverviewData(
  isOwner: boolean,
  actorUid?: string
): Promise<AdminOverviewPayload> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }

  const db = getAdminDb();

  const [
    usersSnap,
    ordersSnap,
    ticketsSnap,
    adminsSnap,
    invitesSnap,
    pricingSnap,
    paystackSnap,
    monnifySnap,
    cryptoSnap,
    logsSnap,
    serviceOrdersSnap,
  ] = await Promise.all([
    db.collection('users').limit(500).get(),
    db.collectionGroup('orders').limit(500).get(),
    db.collectionGroup('tickets').limit(500).get(),
    isOwner ? db.collection('admins').limit(100).get() : Promise.resolve(null),
    isOwner ? db.collection('staffInvites').limit(100).get() : Promise.resolve(null),
    isOwner ? db.collection('settings').doc('pricing').get() : Promise.resolve(null),
    isOwner ? db.collection('paystackTransactions').limit(150).get().catch(() => null) : Promise.resolve(null),
    isOwner ? db.collection('monnifyTransactions').limit(150).get().catch(() => null) : Promise.resolve(null),
    isOwner ? db.collection('cryptoTransactions').limit(150).get().catch(() => null) : Promise.resolve(null),
    db.collection('adminActionLogs').limit(150).get().catch(() => null),
    isOwner ? db.collection('serviceOrders').limit(300).get().catch(() => null) : Promise.resolve(null),
  ]);

  const { userDirectory, users: mappedUsers, totalWalletKobo } = mapUserDirectoryFromSnap(
    usersSnap,
    isOwner
  );

  let totalRevenueKobo = 0;
  let activeOrders = 0;
  let completedOrders = 0;
  let refundedOrders = 0;
  let dailyVolume = 0;

  const orders: AdminOverviewPayload['orders'] = ordersSnap.docs
    .map((docSnap) => {
      const { order, rawCostCents, isWithin24h } = mapAdminOrderSnapshot(docSnap, isOwner);

      if (order.status === 'active') activeOrders += 1;
      else if (order.status === 'completed') completedOrders += 1;
      else if (order.status === 'refunded') refundedOrders += 1;

      if (isWithin24h) dailyVolume += 1;

      if (isOwner && order.status !== 'refunded') {
        totalRevenueKobo += rawCostCents;
      }

      return order;
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  let openTickets = 0;
  let wholesaleTickets = 0;

  const tickets: AdminOverviewPayload['tickets'] = ticketsSnap.docs
    .map((docSnap) => {
      const ticket = mapAdminTicketSnapshot(docSnap);
      if (ticket.status !== 'resolved') {
        openTickets += 1;
        if (ticket.ticketType === 'wholesale') {
          wholesaleTickets += 1;
        }
      }
      return ticket;
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const admins: AdminOverviewPayload['admins'] = adminsSnap
    ? adminsSnap.docs
        .map((docSnap) => {
          const data = docSnap.data() || {};
          return {
            uid: String(data.uid || docSnap.id),
            email: String(data.email || ''),
            role: 'staff' as const,
            addedBy: String(data.addedBy || ''),
            createdAt: tsToIsoAdmin(data.createdAt),
          };
        })
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    : [];

  const staffInvites: AdminOverviewPayload['staffInvites'] = invitesSnap
    ? invitesSnap.docs
        .map((docSnap) => {
          const data = docSnap.data() || {};
          return {
            token: String(data.token || docSnap.id),
            email: String(data.email || ''),
            role: 'staff' as const,
            status:
              data.status === 'accepted' || data.status === 'revoked'
                ? (data.status as 'accepted' | 'revoked')
                : ('pending' as const),
            createdBy: String(data.createdBy || ''),
            createdAt: tsToIsoAdmin(data.createdAt),
            expiresAtMs: Number(data.expiresAtMs || 0),
            acceptedByUid: data.acceptedByUid ? String(data.acceptedByUid) : null,
            acceptedAt: data.acceptedAt ? tsToIsoAdmin(data.acceptedAt) : null,
          };
        })
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    : [];

  let platformSettings: AdminOverviewPayload['platformSettings'] = null;
  if (isOwner && pricingSnap?.exists) {
    const pData = pricingSnap.data() || {};
    platformSettings = {
      exchangeRateNgn:
        typeof pData.exchangeRateNgn === 'number' && pData.exchangeRateNgn >= 100
          ? pData.exchangeRateNgn
          : 1650,
      markupNgn:
        typeof pData.markupNgn === 'number' && pData.markupNgn >= 0 ? pData.markupNgn : 350,
      airtimeMarkupPercent:
        typeof pData.airtimeMarkupPercent === 'number' &&
        pData.airtimeMarkupPercent >= -5 &&
        pData.airtimeMarkupPercent <= 20
          ? pData.airtimeMarkupPercent
          : 0,
      dataMarkupNgn:
        typeof pData.dataMarkupNgn === 'number' &&
        pData.dataMarkupNgn >= 0 &&
        pData.dataMarkupNgn <= 5000
          ? pData.dataMarkupNgn
          : 50,
      billsFeeNgn:
        typeof pData.billsFeeNgn === 'number' &&
        pData.billsFeeNgn >= 0 &&
        pData.billsFeeNgn <= 5000
          ? pData.billsFeeNgn
          : 100,
      socialMarkupPercent:
        typeof pData.socialMarkupPercent === 'number' &&
        pData.socialMarkupPercent >= 0 &&
        pData.socialMarkupPercent <= 500
          ? pData.socialMarkupPercent
          : 65,
      bankName: pData.bankName === 'Moniepoint' ? 'Moniepoint' : 'Wema Bank',
      smsProvider:
        pData.smsProvider === 'sms-activate' ||
        pData.smsProvider === 'daisysms' ||
        pData.smsProvider === 'smspool'
          ? pData.smsProvider
          : '5sim',
      updatedBy: pData.updatedBy ? String(pData.updatedBy) : undefined,
      updatedAt: pData.updatedAt ? tsToIsoAdmin(pData.updatedAt) : undefined,
    };
  }

  // Exact count aggregation when collections exceed 500 docs
  let exactUsersCount = usersSnap.size;
  let exactOrdersCount = ordersSnap.size;
  let exactTicketsCount = ticketsSnap.size;
  try {
    const [uCount, oCount, tCount] = await Promise.all([
      isOwner ? db.collection('users').count().get() : Promise.resolve(null),
      db.collectionGroup('orders').count().get(),
      db.collectionGroup('tickets').count().get(),
    ]);
    if (uCount) exactUsersCount = Math.max(exactUsersCount, uCount.data().count);
    exactOrdersCount = Math.max(exactOrdersCount, oCount.data().count);
    exactTicketsCount = Math.max(exactTicketsCount, tCount.data().count);
  } catch {
    // Fallback to snapshot counts if count() fails
  }

  const payments = isOwner
    ? mapPaymentsFromSnapshots(paystackSnap, monnifySnap, cryptoSnap)
    : [];
  const serviceOrders = isOwner ? mapServiceOrdersFromSnap(serviceOrdersSnap) : [];
  const actionLogs = mapActionLogsFromSnap(logsSnap, isOwner ? undefined : actorUid);

  return {
    role: isOwner ? 'owner' : 'staff',
    stats: {
      totalUsers: isOwner ? exactUsersCount : 0,
      totalWalletKobo: isOwner ? totalWalletKobo : 0,
      totalRevenueKobo: isOwner ? totalRevenueKobo : 0,
      totalOrders: exactOrdersCount,
      activeOrders,
      completedOrders,
      refundedOrders,
      dailyVolume,
      activeNumbers: activeOrders,
      staffCount: isOwner ? admins.length : 0,
      totalTickets: exactTicketsCount,
      openTickets,
      wholesaleTickets,
    },
    users: isOwner ? mappedUsers : [],
    userDirectory,
    orders,
    serviceOrders,
    tickets,
    admins: isOwner ? admins : [],
    staffInvites: isOwner ? staffInvites : [],
    platformSettings,
    payments,
    actionLogs,
  };
}

export async function getAdminPaymentsData(): Promise<{ payments: AdminPaymentRecord[] }> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const db = getAdminDb();
  const [paystackSnap, monnifySnap, cryptoSnap] = await Promise.all([
    db.collection('paystackTransactions').limit(150).get().catch(() => null),
    db.collection('monnifyTransactions').limit(150).get().catch(() => null),
    db.collection('cryptoTransactions').limit(150).get().catch(() => null),
  ]);
  return { payments: mapPaymentsFromSnapshots(paystackSnap, monnifySnap, cryptoSnap) };
}

export async function getAdminActionLogsData(
  actorUid: string,
  isOwner: boolean
): Promise<{ actionLogs: AdminActionLogRecord[] }> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const db = getAdminDb();
  const logsSnap = await db.collection('adminActionLogs').limit(150).get().catch(() => null);
  return { actionLogs: mapActionLogsFromSnap(logsSnap, isOwner ? undefined : actorUid) };
}

export async function recordAdminActionLog(input: {
  actorUid: string;
  actorEmail: string;
  actorRole: 'owner' | 'staff';
  action: string;
  target: string;
  details: string;
}): Promise<void> {
  if (!isAdminFirestoreConfigured()) return;
  try {
    const db = getAdminDb();
    await db.collection('adminActionLogs').add({
      actorUid: input.actorUid,
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: input.action.slice(0, 120),
      target: input.target.slice(0, 160),
      details: input.details.slice(0, 400),
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (err) {
    console.warn('[AdminActionLog] Unable to persist action log:', err);
  }
}

export async function getAdminTicketsData(): Promise<{
  tickets: AdminOverviewPayload['tickets'];
  userDirectory: AdminOverviewPayload['userDirectory'];
  totalTickets: number;
  openTickets: number;
  wholesaleTickets: number;
}> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const db = getAdminDb();
  const [usersSnap, ticketsSnap] = await Promise.all([
    db.collection('users').limit(500).get(),
    db.collectionGroup('tickets').limit(500).get(),
  ]);

  const { userDirectory } = mapUserDirectoryFromSnap(usersSnap, false);
  let openTickets = 0;
  let wholesaleTickets = 0;

  const tickets = ticketsSnap.docs
    .map((docSnap) => {
      const ticket = mapAdminTicketSnapshot(docSnap);
      if (ticket.status !== 'resolved') {
        openTickets += 1;
        if (ticket.ticketType === 'wholesale') wholesaleTickets += 1;
      }
      return ticket;
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  let totalTickets = tickets.length;
  try {
    const countSnap = await db.collectionGroup('tickets').count().get();
    totalTickets = Math.max(totalTickets, countSnap.data().count);
  } catch {
    // Fallback to snapshot size
  }

  return { tickets, userDirectory, totalTickets, openTickets, wholesaleTickets };
}

export async function getAdminOrdersData(isOwner: boolean): Promise<{
  orders: AdminOverviewPayload['orders'];
  userDirectory: AdminOverviewPayload['userDirectory'];
  totalOrders: number;
  activeOrders: number;
  completedOrders: number;
  refundedOrders: number;
  dailyVolume: number;
  activeNumbers: number;
  totalRevenueKobo: number;
}> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const db = getAdminDb();
  const [usersSnap, ordersSnap] = await Promise.all([
    db.collection('users').limit(500).get(),
    db.collectionGroup('orders').limit(500).get(),
  ]);

  const { userDirectory } = mapUserDirectoryFromSnap(usersSnap, false);
  let totalRevenueKobo = 0;
  let activeOrders = 0;
  let completedOrders = 0;
  let refundedOrders = 0;
  let dailyVolume = 0;

  const orders = ordersSnap.docs
    .map((docSnap) => {
      const { order, rawCostCents, isWithin24h } = mapAdminOrderSnapshot(docSnap, isOwner);
      if (order.status === 'active') activeOrders += 1;
      else if (order.status === 'completed') completedOrders += 1;
      else if (order.status === 'refunded') refundedOrders += 1;
      if (isWithin24h) dailyVolume += 1;
      if (isOwner && order.status !== 'refunded') totalRevenueKobo += rawCostCents;
      return order;
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  let totalOrders = orders.length;
  try {
    const countSnap = await db.collectionGroup('orders').count().get();
    totalOrders = Math.max(totalOrders, countSnap.data().count);
  } catch {
    // Fallback to snapshot size
  }

  return {
    orders,
    userDirectory,
    totalOrders,
    activeOrders,
    completedOrders,
    refundedOrders,
    dailyVolume,
    activeNumbers: activeOrders,
    totalRevenueKobo: isOwner ? totalRevenueKobo : 0,
  };
}

export async function getAdminUsersData(): Promise<{
  users: AdminOverviewPayload['users'];
  admins: AdminOverviewPayload['admins'];
  staffInvites: AdminOverviewPayload['staffInvites'];
  totalUsers: number;
  totalWalletKobo: number;
  staffCount: number;
}> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const db = getAdminDb();
  const [usersSnap, adminsSnap, invitesSnap] = await Promise.all([
    db.collection('users').limit(500).get(),
    db.collection('admins').limit(100).get(),
    db.collection('staffInvites').limit(100).get(),
  ]);

  const { users, totalWalletKobo } = mapUserDirectoryFromSnap(usersSnap, true);

  const admins: AdminOverviewPayload['admins'] = adminsSnap.docs
    .map((docSnap) => {
      const data = docSnap.data() || {};
      return {
        uid: String(data.uid || docSnap.id),
        email: String(data.email || ''),
        role: 'staff' as const,
        addedBy: String(data.addedBy || ''),
        createdAt: tsToIsoAdmin(data.createdAt),
      };
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const staffInvites: AdminOverviewPayload['staffInvites'] = invitesSnap.docs
    .map((docSnap) => {
      const data = docSnap.data() || {};
      return {
        token: String(data.token || docSnap.id),
        email: String(data.email || ''),
        role: 'staff' as const,
        status:
          data.status === 'accepted' || data.status === 'revoked'
            ? (data.status as 'accepted' | 'revoked')
            : ('pending' as const),
        createdBy: String(data.createdBy || ''),
        createdAt: tsToIsoAdmin(data.createdAt),
        expiresAtMs: Number(data.expiresAtMs || 0),
        acceptedByUid: data.acceptedByUid ? String(data.acceptedByUid) : null,
        acceptedAt: data.acceptedAt ? tsToIsoAdmin(data.acceptedAt) : null,
      };
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  let totalUsers = users.length;
  try {
    const countSnap = await db.collection('users').count().get();
    totalUsers = Math.max(totalUsers, countSnap.data().count);
  } catch {
    // Fallback to snapshot size
  }

  return {
    users,
    admins,
    staffInvites,
    totalUsers,
    totalWalletKobo,
    staffCount: admins.length,
  };
}

export function formatSupportAgentSignature(
  rawDisplayName?: string | null,
  fallbackEmail?: string | null
): string {
  const extractFirstName = (raw: string): string => {
    const cleaned = raw.trim().replace(/^[^a-zA-Z]+/, '');
    if (!cleaned) return '';
    const firstToken = cleaned.split(/[\s._-]+/)[0] || '';
    const lettersOnly = firstToken.replace(/[^a-zA-Z']/g, '');
    if (lettersOnly.length < 2 || lettersOnly.length > 24) return '';
    return lettersOnly.charAt(0).toUpperCase() + lettersOnly.slice(1).toLowerCase();
  };

  const fromDisplayName = rawDisplayName ? extractFirstName(rawDisplayName) : '';
  if (fromDisplayName) {
    return `${fromDisplayName} (Twele)`;
  }

  const emailLocal = (fallbackEmail || '').split('@')[0] || '';
  const fromEmail = emailLocal ? extractFirstName(emailLocal.replace(/\d+$/, '')) : '';
  if (fromEmail) {
    return `${fromEmail} (Twele)`;
  }

  return 'Twele Support';
}

export async function resolveAdminReplySignature(
  uid: string,
  fallbackEmail?: string | null
): Promise<string> {
  if (isAdminFirestoreConfigured() && uid) {
    try {
      const db = getAdminDb();
      const [userSnap, adminSnap] = await Promise.all([
        db.collection('users').doc(uid).get(),
        db.collection('admins').doc(uid).get(),
      ]);
      const userDisplayName = userSnap.exists
        ? String(userSnap.data()?.displayName || '').trim()
        : '';
      if (userDisplayName) {
        return formatSupportAgentSignature(userDisplayName, fallbackEmail);
      }
      const adminDisplayName = adminSnap.exists
        ? String(adminSnap.data()?.displayName || adminSnap.data()?.name || '').trim()
        : '';
      if (adminDisplayName) {
        return formatSupportAgentSignature(adminDisplayName, fallbackEmail);
      }
    } catch {
      // Fall back to auth profile / email below
    }
  }
  return formatSupportAgentSignature(null, fallbackEmail);
}

export async function updateSupportTicketAdmin(input: {
  ownerId: string;
  ticketId: string;
  status: 'open' | 'in_review' | 'resolved';
  adminReply: string;
  adminReplyByName?: string | null;
}): Promise<void> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const db = getAdminDb();
  const ref = db.collection('users').doc(input.ownerId).collection('tickets').doc(input.ticketId);
  const trimmedReply = input.adminReply.trim().slice(0, 2000);
  const replySignature = trimmedReply
    ? String(input.adminReplyByName || 'Twele Support').trim().slice(0, 80)
    : null;
  await ref.update({
    status: input.status,
    adminReply: trimmedReply || null,
    adminReplyByName: replySignature,
    updatedAt: FieldValue.serverTimestamp(),
  });
}

export async function resolveOrderAdmin(input: {
  ownerId: string;
  orderId: string;
  channelId?: string | null;
}): Promise<void> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const db = getAdminDb();
  const orderRef = db.collection('users').doc(input.ownerId).collection('orders').doc(input.orderId);
  await orderRef.update({
    status: 'completed',
    updatedAt: FieldValue.serverTimestamp(),
  });
  if (input.channelId) {
    try {
      const channelRef = db
        .collection('users')
        .doc(input.ownerId)
        .collection('channels')
        .doc(input.channelId);
      await channelRef.update({
        status: 'completed',
        updatedAt: FieldValue.serverTimestamp(),
      });
    } catch {
      // Non-fatal if channel doc was already removed
    }
  }
}

export interface PendingPaystackTxInput {
  userId: string;
  email: string;
  amount: number; // Major units in charge currency (NGN or GHS)
  currency?: 'NGN' | 'GHS';
  creditAmountNaira?: number; // Exact NGN amount to credit to wallet upon settlement
  reference: string;
}

export async function createPendingPaystackTransaction(
  input: PendingPaystackTxInput
): Promise<void> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }

  const currency = input.currency === 'GHS' ? 'GHS' : 'NGN';
  const creditNaira = Math.round(
    Number(input.creditAmountNaira ?? (currency === 'NGN' ? input.amount : 0))
  );

  const db = getAdminDb();
  const txRef = db.collection('paystackTransactions').doc(input.reference);
  await txRef.set({
    userId: input.userId,
    email: input.email,
    amount: input.amount,
    amountSubunit: Math.round(input.amount * 100),
    currency,
    creditAmountNaira: creditNaira,
    creditAmountKobo: creditNaira * 100,
    reference: input.reference,
    provider: currency === 'GHS' ? 'paystack_ghana_momo' : 'paystack',
    status: 'pending',
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
}

export async function markPaystackTransactionFailed(
  reference: string,
  reason: string
): Promise<void> {
  if (!isAdminFirestoreConfigured()) return;
  try {
    const db = getAdminDb();
    await db.collection('paystackTransactions').doc(reference).update({
      status: 'failed',
      failureReason: reason.slice(0, 300),
      updatedAt: FieldValue.serverTimestamp(),
    });
  } catch (err) {
    console.error('[Paystack] Failed to mark pending transaction as failed:', err);
  }
}

export interface SettlePaystackInput {
  reference: string;
  paystackTransactionId: string;
  verifiedCurrency: string;
  verifiedAmountSubunit: number;
  verifiedAmountMajor: number;
  verifiedRequestedAmountSubunit?: number | null;
  channel: string;
  paidAt: string | null;
  customerEmail: string;
  metadataUserId?: string | null;
}

export type SettlePaystackResult =
  | { status: 'not_found'; reference: string }
  | { status: 'already_credited'; reference: string; userId: string }
  | {
      status: 'amount_mismatch';
      reference: string;
      expectedAmount: number;
      paidAmount: number;
      currency: string;
    }
  | { status: 'invalid_state'; reference: string; currentStatus: string }
  | {
      status: 'credited';
      reference: string;
      userId: string;
      amountNaira: number;
      amountKobo: number;
      newBalanceKobo: number;
    };

export async function settlePaystackTransactionAtomically(
  input: SettlePaystackInput
): Promise<SettlePaystackResult> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }

  const db = getAdminDb();
  const txDocRef = db.collection('paystackTransactions').doc(input.reference);

  // Pre-resolve a fallback user ID only if the transaction doc does not exist yet
  // (e.g., Paystack webhook arrived for a valid transfer/checkout before or without a pending doc).
  let fallbackUserId = String(input.metadataUserId || '').trim();
  const preSnap = await txDocRef.get();
  if (!preSnap.exists && !fallbackUserId && input.customerEmail) {
    const cleanEmail = input.customerEmail.trim().toLowerCase();
    if (cleanEmail) {
      const emailSnap = await db
        .collection('users')
        .where('email', '==', cleanEmail)
        .limit(2)
        .get()
        .catch(() => null);
      if (emailSnap && emailSnap.size === 1) {
        fallbackUserId = emailSnap.docs[0].id;
      }
    }
  }

  return db.runTransaction(async (tx) => {
    const txSnap = await tx.get(txDocRef);
    const verifiedCurrency = input.verifiedCurrency.toUpperCase();
    const paidMajor = input.verifiedAmountSubunit / 100;
    const requestedSubunit =
      typeof input.verifiedRequestedAmountSubunit === 'number' &&
      Number.isFinite(input.verifiedRequestedAmountSubunit) &&
      input.verifiedRequestedAmountSubunit > 0
        ? Math.round(input.verifiedRequestedAmountSubunit)
        : null;

    // Case 1: Paystack confirmed payment for a reference not yet stored in Firestore
    if (!txSnap.exists) {
      if (!fallbackUserId || verifiedCurrency !== 'NGN') {
        return { status: 'not_found', reference: input.reference };
      }
      const creditKobo = Math.min(
        input.verifiedAmountSubunit,
        requestedSubunit ?? input.verifiedAmountSubunit
      );
      if (!Number.isFinite(creditKobo) || creditKobo < 10_000) {
        return { status: 'not_found', reference: input.reference };
      }
      const userRef = db.collection('users').doc(fallbackUserId);
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists) {
        return { status: 'not_found', reference: input.reference };
      }
      const creditNaira = Math.round(creditKobo / 100);
      const previousBalanceKobo = Number(userSnap.data()?.balanceCents ?? 0);
      const newBalanceKobo = previousBalanceKobo + creditKobo;

      tx.set(txDocRef, {
        userId: fallbackUserId,
        email: String(userSnap.data()?.email || input.customerEmail || '').trim(),
        amount: creditNaira,
        amountSubunit: creditKobo,
        currency: 'NGN',
        creditAmountNaira: creditNaira,
        creditAmountKobo: creditKobo,
        reference: input.reference,
        provider: 'paystack',
        status: 'success',
        paystackTransactionId: input.paystackTransactionId,
        paidAmountMajor: paidMajor,
        paidAmountSubunit: input.verifiedAmountSubunit,
        creditedAmountNaira: creditNaira,
        creditedAmountKobo: creditKobo,
        channel: input.channel,
        paidAt: input.paidAt,
        customerEmail: input.customerEmail,
        creditedAt: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      tx.update(userRef, {
        balanceCents: FieldValue.increment(creditKobo),
        updatedAt: FieldValue.serverTimestamp(),
      });

      return {
        status: 'credited',
        reference: input.reference,
        userId: fallbackUserId,
        amountNaira: creditNaira,
        amountKobo: creditKobo,
        newBalanceKobo,
      };
    }

    const txData = txSnap.data() || {};
    const currentStatus = String(txData.status || '');
    const userId = String(txData.userId || fallbackUserId || '').trim();
    const expectedCurrency = String(txData.currency || 'NGN').toUpperCase();
    const expectedAmount = Number(txData.amount);

    if (currentStatus === 'success') {
      return {
        status: 'already_credited',
        reference: input.reference,
        userId,
      };
    }

    // Allow atomic settlement from pending, failed (e.g. init timeout), or prior amount_mismatch
    // because Paystack live verification has confirmed status === 'success'.
    if (
      currentStatus !== 'pending' &&
      currentStatus !== 'failed' &&
      currentStatus !== 'amount_mismatch'
    ) {
      return {
        status: 'invalid_state',
        reference: input.reference,
        currentStatus,
      };
    }

    const expectedSubunit = Math.round(expectedAmount * 100);
    if (
      verifiedCurrency !== expectedCurrency ||
      !Number.isFinite(expectedAmount) ||
      expectedAmount <= 0 ||
      input.verifiedAmountSubunit <= 0
    ) {
      tx.update(txDocRef, {
        status: 'amount_mismatch',
        paidAmountMajor: paidMajor,
        paidAmountSubunit: input.verifiedAmountSubunit,
        paidCurrency: input.verifiedCurrency,
        paystackTransactionId: input.paystackTransactionId,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return {
        status: 'amount_mismatch',
        reference: input.reference,
        expectedAmount,
        paidAmount: paidMajor,
        currency: expectedCurrency,
      };
    }

    let creditNaira = 0;
    let creditKobo = 0;

    if (expectedCurrency === 'NGN') {
      // Handle exact match, fee-inclusive Paystack payments (amount >= expected or requested_amount == expected),
      // and never credit more than Paystack verified receiving.
      const coversExpected =
        input.verifiedAmountSubunit >= expectedSubunit ||
        (requestedSubunit !== null && requestedSubunit === expectedSubunit);

      if (coversExpected) {
        creditKobo = expectedSubunit;
        creditNaira = expectedAmount;
      } else if (input.verifiedAmountSubunit >= 10_000) {
        // Underpayment still confirmed as paid by Paystack: credit the verified paid amount only.
        creditKobo = input.verifiedAmountSubunit;
        creditNaira = Math.round(creditKobo / 100);
      } else {
        tx.update(txDocRef, {
          status: 'amount_mismatch',
          paidAmountMajor: paidMajor,
          paidAmountSubunit: input.verifiedAmountSubunit,
          paidCurrency: input.verifiedCurrency,
          paystackTransactionId: input.paystackTransactionId,
          updatedAt: FieldValue.serverTimestamp(),
        });
        return {
          status: 'amount_mismatch',
          reference: input.reference,
          expectedAmount,
          paidAmount: paidMajor,
          currency: expectedCurrency,
        };
      }
    } else {
      // GHS Mobile Money: require verified paid subunit >= expected (covers customer-borne fees)
      if (
        input.verifiedAmountSubunit < expectedSubunit &&
        requestedSubunit !== expectedSubunit
      ) {
        tx.update(txDocRef, {
          status: 'amount_mismatch',
          paidAmountMajor: paidMajor,
          paidAmountSubunit: input.verifiedAmountSubunit,
          paidCurrency: input.verifiedCurrency,
          paystackTransactionId: input.paystackTransactionId,
          updatedAt: FieldValue.serverTimestamp(),
        });
        return {
          status: 'amount_mismatch',
          reference: input.reference,
          expectedAmount,
          paidAmount: paidMajor,
          currency: expectedCurrency,
        };
      }
      creditNaira = Number(txData.creditAmountNaira ?? 0);
      creditKobo = Math.round(creditNaira * 100);
    }

    if (!Number.isFinite(creditKobo) || creditKobo <= 0) {
      throw new Error(`Invalid credit amount configured for transaction ${input.reference}.`);
    }

    if (!userId) {
      throw new Error(`Pending Paystack transaction ${input.reference} has no userId.`);
    }

    const userRef = db.collection('users').doc(userId);
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists) {
      throw new Error(`User profile ${userId} not found in Firestore for ${input.reference}.`);
    }

    const previousBalanceKobo = Number(userSnap.data()?.balanceCents ?? 0);
    const newBalanceKobo = previousBalanceKobo + creditKobo;

    tx.update(txDocRef, {
      status: 'success',
      paystackTransactionId: input.paystackTransactionId,
      paidAmountMajor: paidMajor,
      paidAmountSubunit: input.verifiedAmountSubunit,
      creditedAmountNaira: creditNaira,
      creditedAmountKobo: creditKobo,
      channel: input.channel,
      paidAt: input.paidAt,
      customerEmail: input.customerEmail,
      creditedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.update(userRef, {
      balanceCents: FieldValue.increment(creditKobo),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return {
      status: 'credited',
      reference: input.reference,
      userId,
      amountNaira: creditNaira,
      amountKobo: creditKobo,
      newBalanceKobo,
    };
  });
}

export interface StoredVirtualAccount {
  userId: string;
  accountReference: string;
  accountNumber: string;
  accountName: string;
  bankName: string;
  bankCode: string;
  provider: 'monnify';
}

export async function getStoredMoniepointAccount(
  userId: string
): Promise<StoredVirtualAccount | null> {
  if (!isAdminFirestoreConfigured()) {
    return null;
  }
  const db = getAdminDb();
  const snap = await db.collection('virtualAccounts').doc(userId).get();
  if (!snap.exists) return null;
  const data = snap.data() || {};
  if (!data.accountNumber || !data.accountReference) return null;
  return {
    userId,
    accountReference: String(data.accountReference),
    accountNumber: String(data.accountNumber),
    accountName: String(data.accountName || ''),
    bankName: String(data.bankName || 'Moniepoint Microfinance Bank'),
    bankCode: String(data.bankCode || '50515'),
    provider: 'monnify',
  };
}

export async function saveMoniepointVirtualAccount(account: StoredVirtualAccount): Promise<void> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const db = getAdminDb();
  const batch = db.batch();
  batch.set(db.collection('virtualAccounts').doc(account.userId), {
    ...account,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  batch.set(db.collection('virtualAccountIndex').doc(account.accountReference), {
    userId: account.userId,
    accountNumber: account.accountNumber,
    accountName: account.accountName,
    bankName: account.bankName,
    bankCode: account.bankCode,
    createdAt: FieldValue.serverTimestamp(),
  });
  await batch.commit();
}

export interface SettleMonnifyDepositInput {
  transactionReference: string;
  paymentReference: string;
  accountReference: string;
  amountPaidNaira: number;
  amountPaidKobo: number;
  paidOn: string | null;
  customerEmail: string;
}

export type SettleMonnifyDepositResult =
  | { status: 'account_not_found'; accountReference: string }
  | { status: 'already_credited'; transactionReference: string; userId: string }
  | {
      status: 'credited';
      transactionReference: string;
      userId: string;
      amountNaira: number;
      amountKobo: number;
      newBalanceKobo: number;
    };

export async function settleMonnifyDepositAtomically(
  input: SettleMonnifyDepositInput
): Promise<SettleMonnifyDepositResult> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }

  const db = getAdminDb();
  const txDocId = crypto.createHash('sha256').update(input.transactionReference).digest('hex');
  const txDocRef = db.collection('monnifyTransactions').doc(txDocId);
  const accountIndexRef = db.collection('virtualAccountIndex').doc(input.accountReference);

  return db.runTransaction(async (tx) => {
    const [existingTxSnap, accountIndexSnap] = await Promise.all([
      tx.get(txDocRef),
      tx.get(accountIndexRef),
    ]);

    if (existingTxSnap.exists) {
      const existingUid = String(existingTxSnap.data()?.userId || '');
      return {
        status: 'already_credited',
        transactionReference: input.transactionReference,
        userId: existingUid,
      };
    }

    if (!accountIndexSnap.exists) {
      return {
        status: 'account_not_found',
        accountReference: input.accountReference,
      };
    }

    const userId = String(accountIndexSnap.data()?.userId || '').trim();
    if (!userId) {
      return {
        status: 'account_not_found',
        accountReference: input.accountReference,
      };
    }

    const userRef = db.collection('users').doc(userId);
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists) {
      throw new Error(`Target user profile ${userId} not found in Firestore.`);
    }

    const previousBalanceKobo = Number(userSnap.data()?.balanceCents ?? 0);
    const newBalanceKobo = previousBalanceKobo + input.amountPaidKobo;

    tx.set(txDocRef, {
      transactionReference: input.transactionReference,
      paymentReference: input.paymentReference,
      accountReference: input.accountReference,
      userId,
      amountNaira: input.amountPaidNaira,
      amountKobo: input.amountPaidKobo,
      currency: 'NGN',
      provider: 'monnify',
      bankName: 'Moniepoint Microfinance Bank',
      paidOn: input.paidOn,
      customerEmail: input.customerEmail,
      status: 'success',
      creditedAt: FieldValue.serverTimestamp(),
    });

    tx.update(userRef, {
      balanceCents: FieldValue.increment(input.amountPaidKobo),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return {
      status: 'credited',
      transactionReference: input.transactionReference,
      userId,
      amountNaira: input.amountPaidNaira,
      amountKobo: input.amountPaidKobo,
      newBalanceKobo,
    };
  });
}

export interface PendingCryptoTxInput {
  orderId: string;
  userId: string;
  email: string;
  amountUsd: number;
  creditAmountNaira: number;
  payCurrency?: string;
}

export async function createPendingCryptoTransaction(input: PendingCryptoTxInput): Promise<void> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const db = getAdminDb();
  await db.collection('cryptoTransactions').doc(input.orderId).set({
    orderId: input.orderId,
    userId: input.userId,
    email: input.email,
    amountUsd: input.amountUsd,
    creditAmountNaira: Math.round(input.creditAmountNaira),
    creditAmountKobo: Math.round(input.creditAmountNaira) * 100,
    ...(input.payCurrency ? { requestedPayCurrency: input.payCurrency, payCurrency: input.payCurrency } : {}),
    provider: 'nowpayments',
    status: 'pending',
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
}

export async function attachCryptoDepositDetails(
  orderId: string,
  details: {
    paymentId?: string;
    payAmount?: number;
    payCurrency?: string;
    network?: string;
    payAddress?: string;
  }
): Promise<void> {
  if (!isAdminFirestoreConfigured() || !orderId) return;
  try {
    const db = getAdminDb();
    await db.collection('cryptoTransactions').doc(orderId).set(
      {
        ...(details.paymentId ? { paymentId: details.paymentId } : {}),
        ...(typeof details.payAmount === 'number' && Number.isFinite(details.payAmount)
          ? { payAmount: details.payAmount }
          : {}),
        ...(details.payCurrency ? { payCurrency: details.payCurrency } : {}),
        ...(details.network ? { network: details.network } : {}),
        ...(details.payAddress ? { payAddress: details.payAddress } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('[Crypto] Failed to attach deposit invoice details:', err);
  }
}

export async function markCryptoTransactionFailed(orderId: string, reason: string): Promise<void> {
  if (!isAdminFirestoreConfigured()) return;
  try {
    const db = getAdminDb();
    await db.collection('cryptoTransactions').doc(orderId).update({
      status: 'failed',
      failureReason: reason.slice(0, 300),
      updatedAt: FieldValue.serverTimestamp(),
    });
  } catch (err) {
    console.error('[Crypto] Failed to mark pending crypto transaction as failed:', err);
  }
}

export async function getCryptoTransactionByOrderId(orderId: string): Promise<{
  userId: string;
  status: string;
  creditAmountNaira: number;
} | null> {
  if (!isAdminFirestoreConfigured()) return null;
  const db = getAdminDb();
  const snap = await db.collection('cryptoTransactions').doc(orderId).get().catch(() => null);
  if (!snap?.exists) return null;
  const d = snap.data() || {};
  return {
    userId: String(d.userId || '').trim(),
    status: String(d.status || 'pending').trim(),
    creditAmountNaira: Number(d.creditAmountNaira ?? 0),
  };
}

export interface SettleCryptoInput {
  orderId: string;
  paymentId: string;
  priceAmountUsd: number;
  payCurrency: string;
  actuallyPaid: number;
}

export type SettleCryptoResult =
  | { status: 'not_found'; orderId: string }
  | { status: 'already_credited'; orderId: string; userId: string }
  | { status: 'amount_mismatch'; orderId: string; expectedUsd: number; paidUsd: number }
  | { status: 'invalid_state'; orderId: string; currentStatus: string }
  | {
      status: 'credited';
      orderId: string;
      userId: string;
      amountNaira: number;
      amountKobo: number;
      newBalanceKobo: number;
    };

export async function settleCryptoTransactionAtomically(
  input: SettleCryptoInput
): Promise<SettleCryptoResult> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }

  const db = getAdminDb();
  const txDocRef = db.collection('cryptoTransactions').doc(input.orderId);

  return db.runTransaction(async (tx) => {
    const txSnap = await tx.get(txDocRef);
    if (!txSnap.exists) {
      return { status: 'not_found', orderId: input.orderId };
    }

    const txData = txSnap.data() || {};
    const currentStatus = String(txData.status || '');
    const userId = String(txData.userId || '').trim();
    const expectedUsd = Number(txData.amountUsd);

    if (currentStatus === 'success') {
      return { status: 'already_credited', orderId: input.orderId, userId };
    }

    if (currentStatus !== 'pending') {
      return { status: 'invalid_state', orderId: input.orderId, currentStatus };
    }

    if (
      !Number.isFinite(expectedUsd) ||
      expectedUsd <= 0 ||
      Math.abs(input.priceAmountUsd - expectedUsd) > 0.01
    ) {
      tx.update(txDocRef, {
        status: 'amount_mismatch',
        verifiedUsd: input.priceAmountUsd,
        paymentId: input.paymentId,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return {
        status: 'amount_mismatch',
        orderId: input.orderId,
        expectedUsd,
        paidUsd: input.priceAmountUsd,
      };
    }

    const creditNaira = Number(txData.creditAmountNaira ?? 0);
    const creditKobo = Math.round(creditNaira * 100);
    if (!userId || !Number.isFinite(creditKobo) || creditKobo <= 0) {
      throw new Error(`Invalid crypto transaction record for ${input.orderId}.`);
    }

    const userRef = db.collection('users').doc(userId);
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists) {
      throw new Error(`Target user profile ${userId} not found in Firestore.`);
    }

    const previousBalanceKobo = Number(userSnap.data()?.balanceCents ?? 0);
    const newBalanceKobo = previousBalanceKobo + creditKobo;

    tx.update(txDocRef, {
      status: 'success',
      paymentId: input.paymentId,
      payCurrency: input.payCurrency,
      actuallyPaid: input.actuallyPaid,
      creditedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.update(userRef, {
      balanceCents: FieldValue.increment(creditKobo),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return {
      status: 'credited',
      orderId: input.orderId,
      userId,
      amountNaira: creditNaira,
      amountKobo: creditKobo,
      newBalanceKobo,
    };
  });
}

export async function getPlatformPricingAdmin(): Promise<{
  exchangeRateNgn: number;
  markupNgn: number;
  airtimeMarkupPercent: number;
  dataMarkupNgn: number;
  billsFeeNgn: number;
  socialMarkupPercent: number;
}> {
  const defaults = {
    exchangeRateNgn: 1650,
    markupNgn: 350,
    airtimeMarkupPercent: 0,
    dataMarkupNgn: 50,
    billsFeeNgn: 100,
    socialMarkupPercent: 65,
  };
  if (!isAdminFirestoreConfigured()) {
    return defaults;
  }
  try {
    const db = getAdminDb();
    const snap = await db.collection('settings').doc('pricing').get();
    const data = snap.data();
    const exchangeRateNgn =
      typeof data?.exchangeRateNgn === 'number' && data.exchangeRateNgn >= 100
        ? data.exchangeRateNgn
        : defaults.exchangeRateNgn;
    const markupNgn =
      typeof data?.markupNgn === 'number' && data.markupNgn >= 0
        ? data.markupNgn
        : defaults.markupNgn;
    const airtimeMarkupPercent =
      typeof data?.airtimeMarkupPercent === 'number' &&
      data.airtimeMarkupPercent >= -5 &&
      data.airtimeMarkupPercent <= 20
        ? data.airtimeMarkupPercent
        : defaults.airtimeMarkupPercent;
    const dataMarkupNgn =
      typeof data?.dataMarkupNgn === 'number' &&
      data.dataMarkupNgn >= 0 &&
      data.dataMarkupNgn <= 5000
        ? data.dataMarkupNgn
        : defaults.dataMarkupNgn;
    const billsFeeNgn =
      typeof data?.billsFeeNgn === 'number' &&
      data.billsFeeNgn >= 0 &&
      data.billsFeeNgn <= 5000
        ? data.billsFeeNgn
        : defaults.billsFeeNgn;
    const socialMarkupPercent =
      typeof data?.socialMarkupPercent === 'number' &&
      data.socialMarkupPercent >= 0 &&
      data.socialMarkupPercent <= 500
        ? data.socialMarkupPercent
        : defaults.socialMarkupPercent;
    return {
      exchangeRateNgn,
      markupNgn,
      airtimeMarkupPercent,
      dataMarkupNgn,
      billsFeeNgn,
      socialMarkupPercent,
    };
  } catch {
    return defaults;
  }
}

export interface ServiceOrderHoldInput {
  orderId: string;
  userId: string;
  provider: 'clubkonnect' | 'reloadly' | 'esimaccess' | 'social_gateway';
  serviceKind: 'airtime-bills' | 'game-topup' | 'gift-card' | 'travel-esim' | 'social-boost';
  title: string;
  targetLabel: string;
  costKobo: number;
  wholesaleKobo?: number;
  retailPriceNgn?: number;
  wholesaleCostNgn?: number;
  socialPlatform?: string;
  socialServiceId?: string;
  socialServiceName?: string;
  targetLink?: string;
  quantity?: number;
}

export async function holdWalletForServiceOrder(
  input: ServiceOrderHoldInput
): Promise<{ previousBalanceKobo: number; newBalanceKobo: number }> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const db = getAdminDb();
  const userRef = db.collection('users').doc(input.userId);
  const orderRef = db.collection('serviceOrders').doc(input.orderId);
  const costKobo = Math.round(input.costKobo);

  if (!Number.isFinite(costKobo) || costKobo <= 0) {
    throw new Error('Invalid order cost.');
  }

  return db.runTransaction(async (tx) => {
    const [userSnap, existingOrderSnap] = await Promise.all([
      tx.get(userRef),
      tx.get(orderRef),
    ]);

    if (existingOrderSnap.exists) {
      throw new Error('Duplicate service order reference.');
    }

    if (!userSnap.exists) {
      throw new Error('User wallet profile not found.');
    }

    const previousBalanceKobo = Number(userSnap.data()?.balanceCents ?? 0);
    if (previousBalanceKobo < costKobo) {
      throw new Error('Insufficient wallet balance. Please tap Add Money to top up.');
    }

    const newBalanceKobo = previousBalanceKobo - costKobo;

    tx.update(userRef, {
      balanceCents: FieldValue.increment(-costKobo),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const orderDoc: Record<string, unknown> = {
      orderId: input.orderId,
      userId: input.userId,
      provider: input.provider,
      serviceKind: input.serviceKind,
      title: input.title.slice(0, 140),
      targetLabel: input.targetLabel.slice(0, 240),
      costKobo,
      status: 'processing',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (typeof input.wholesaleKobo === 'number' && Number.isFinite(input.wholesaleKobo) && input.wholesaleKobo >= 0) {
      orderDoc.wholesaleKobo = Math.round(input.wholesaleKobo);
    }
    if (typeof input.retailPriceNgn === 'number' && Number.isFinite(input.retailPriceNgn) && input.retailPriceNgn >= 0) {
      orderDoc.retailPriceNgn = Math.round(input.retailPriceNgn);
    }
    if (typeof input.wholesaleCostNgn === 'number' && Number.isFinite(input.wholesaleCostNgn) && input.wholesaleCostNgn >= 0) {
      orderDoc.wholesaleCostNgn = Math.round(input.wholesaleCostNgn);
    }
    if (input.socialPlatform) {
      orderDoc.socialPlatform = input.socialPlatform.slice(0, 40);
    }
    if (input.socialServiceId) {
      orderDoc.socialServiceId = input.socialServiceId.slice(0, 64);
    }
    if (input.socialServiceName) {
      orderDoc.socialServiceName = input.socialServiceName.slice(0, 140);
    }
    if (input.targetLink) {
      orderDoc.targetLink = input.targetLink.slice(0, 500);
    }
    if (typeof input.quantity === 'number' && Number.isFinite(input.quantity) && input.quantity > 0) {
      orderDoc.quantity = Math.round(input.quantity);
    }

    tx.set(orderRef, orderDoc);

    return { previousBalanceKobo, newBalanceKobo };
  });
}

export async function attachSocialExternalOrderAdmin(input: {
  orderId: string;
  externalOrderId: string;
}): Promise<void> {
  if (!isAdminFirestoreConfigured()) return;
  const db = getAdminDb();
  const orderRef = db.collection('serviceOrders').doc(input.orderId);
  await orderRef.update({
    externalOrderId: input.externalOrderId.slice(0, 128),
    providerRef: input.externalOrderId.slice(0, 128),
    updatedAt: FieldValue.serverTimestamp(),
  });
}

export interface StoredServiceOrderRecord {
  orderId: string;
  userId: string;
  provider: string;
  serviceKind: string;
  title: string;
  targetLabel: string;
  targetLink: string | null;
  socialPlatform: string | null;
  socialServiceName: string | null;
  quantity: number | null;
  costKobo: number;
  wholesaleKobo: number | null;
  externalOrderId: string | null;
  status: string;
}

export async function getServiceOrderByIdAdmin(
  orderId: string
): Promise<StoredServiceOrderRecord | null> {
  if (!isAdminFirestoreConfigured()) return null;
  const cleanId = orderId.trim();
  if (!cleanId) return null;
  const db = getAdminDb();
  const snap = await db.collection('serviceOrders').doc(cleanId).get();
  if (!snap.exists) return null;
  const d = snap.data() || {};
  return {
    orderId: String(d.orderId || snap.id),
    userId: String(d.userId || ''),
    provider: String(d.provider || 'clubkonnect'),
    serviceKind: String(d.serviceKind || 'airtime-bills'),
    title: String(d.title || 'Digital Service'),
    targetLabel: String(d.targetLabel || ''),
    targetLink: d.targetLink ? String(d.targetLink) : null,
    socialPlatform: d.socialPlatform ? String(d.socialPlatform) : null,
    socialServiceName: d.socialServiceName ? String(d.socialServiceName) : null,
    quantity: typeof d.quantity === 'number' && Number.isFinite(d.quantity) ? d.quantity : null,
    costKobo: Math.max(0, Math.round(Number(d.costKobo ?? 0))),
    wholesaleKobo:
      typeof d.wholesaleKobo === 'number' && Number.isFinite(d.wholesaleKobo)
        ? Math.max(0, Math.round(d.wholesaleKobo))
        : null,
    externalOrderId: d.externalOrderId
      ? String(d.externalOrderId)
      : d.providerRef
        ? String(d.providerRef)
        : null,
    status: String(d.status || 'processing'),
  };
}

export async function completeServiceOrder(input: {
  orderId: string;
  providerRef: string;
  fulfillmentLabel: string;
  fulfillmentCode: string;
  meterToken?: string | null;
  units?: string | null;
  meterNo?: string | null;
  customerName?: string | null;
  discoName?: string | null;
  phone?: string | null;
  telco?: string | null;
  planName?: string | null;
}): Promise<void> {
  if (!isAdminFirestoreConfigured()) return;
  const db = getAdminDb();
  const orderRef = db.collection('serviceOrders').doc(input.orderId);
  const existingSnap = await orderRef.get().catch(() => null);
  const orderData = existingSnap?.exists ? existingSnap.data() || {} : {};
  const existingStatus = String(orderData.status || '');
  if (existingStatus === 'completed' || existingStatus === 'refunded') {
    return;
  }

  const updateFields: Record<string, unknown> = {
    status: 'completed',
    providerRef: input.providerRef.slice(0, 128),
    fulfillmentLabel: input.fulfillmentLabel.slice(0, 80),
    fulfillmentCode: input.fulfillmentCode.slice(0, 240),
    completedAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };
  if (input.meterToken) updateFields.meterToken = input.meterToken;
  if (input.units) updateFields.units = input.units;
  if (input.meterNo) updateFields.meterNo = input.meterNo;
  if (input.customerName) updateFields.customerName = input.customerName;
  if (input.discoName) updateFields.discoName = input.discoName;
  if (input.phone) updateFields.phone = input.phone;
  if (input.telco) updateFields.telco = input.telco;
  if (input.planName) updateFields.planName = input.planName;

  await orderRef.update(updateFields);

  // Strict Profit Recording Rule: record into owner_profit_ledger ONLY upon SUCCESSFUL completion
  try {
    const customerPaidKobo = Math.max(0, Math.round(Number(orderData.costKobo ?? 0)));
    if (customerPaidKobo > 0) {
      const title = String(orderData.title || input.fulfillmentLabel || 'Utility Service').trim();
      const serviceKind = String(orderData.serviceKind || 'airtime-bills').trim();
      const { providerCostKobo, netProfitKobo } = computeServiceOrderCostBreakdownKobo({
        title,
        serviceKind,
        costKobo: customerPaidKobo,
        wholesaleKobo:
          typeof orderData.wholesaleKobo === 'number' ? orderData.wholesaleKobo : undefined,
      });
      const rawProvider = String(orderData.provider || 'clubkonnect');
      await recordOwnerProfitEntryAdmin({
        orderReferenceId: input.orderId,
        serviceName: title,
        serviceType: serviceKind === 'airtime-bills' ? 'vtu' : 'service',
        countryCode: 'NG',
        countryFlag: '🇳🇬',
        customerPaidKobo,
        providerCostKobo,
        netProfitKobo,
        userId: String(orderData.userId || ''),
        provider: rawProvider === 'social_gateway' ? 'Social Gateway' : rawProvider,
      });
    }
  } catch (profitErr) {
    console.error('[OwnerProfitLedger] Failed to record completed service order:', profitErr);
  }
}

export async function refundFailedServiceOrder(input: {
  orderId: string;
  userId: string;
  reason: string;
}): Promise<{ refunded: boolean; newBalanceKobo?: number }> {
  if (!isAdminFirestoreConfigured()) {
    return { refunded: false };
  }
  const db = getAdminDb();
  const orderRef = db.collection('serviceOrders').doc(input.orderId);
  const userRef = db.collection('users').doc(input.userId);

  return db.runTransaction(async (tx) => {
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) {
      return { refunded: false };
    }
    const orderData = orderSnap.data() || {};
    if (String(orderData.status || '') !== 'processing') {
      return { refunded: false };
    }

    const costKobo = Math.round(Number(orderData.costKobo ?? 0));
    if (!Number.isFinite(costKobo) || costKobo <= 0) {
      return { refunded: false };
    }

    const userSnap = await tx.get(userRef);
    const prevBal = Math.max(0, Math.round(Number(userSnap.data()?.balanceCents ?? 0)));
    const newBalanceKobo = prevBal + costKobo;

    tx.update(orderRef, {
      status: 'refunded',
      failureReason: input.reason.slice(0, 240),
      refundedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.update(userRef, {
      balanceCents: FieldValue.increment(costKobo),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return { refunded: true, newBalanceKobo };
  });
}

export interface CreateUserSupportTicketAdminInput {
  userId: string;
  ticketType: 'complaint' | 'wholesale';
  category: string;
  subject: string;
  message: string;
  contactInfo: string;
  orderReference?: string;
  businessName?: string;
  estimatedVolume?: string;
  targetCountries?: string;
}

export async function createUserSupportTicketAdmin(
  input: CreateUserSupportTicketAdminInput
): Promise<{ ticketId: string }> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }

  const db = getAdminDb();
  const ticketId = `tkt_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
  const ticketRef = db
    .collection('users')
    .doc(input.userId)
    .collection('tickets')
    .doc(ticketId);

  const payload: Record<string, unknown> = {
    ownerId: input.userId,
    ticketType: input.ticketType,
    category: input.category.trim().slice(0, 64),
    subject: input.subject.trim().slice(0, 140),
    message: input.message.trim().slice(0, 2000),
    contactInfo: input.contactInfo.trim().slice(0, 120),
    status: 'open',
    createdAt: FieldValue.serverTimestamp(),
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

  await ticketRef.set(payload);
  return { ticketId };
}

export async function markStaffEmailCodeVerifiedAdmin(uid: string): Promise<void> {
  if (!isAdminFirestoreConfigured() || !uid) return;
  const db = getAdminDb();
  const now = FieldValue.serverTimestamp();
  await Promise.all([
    db
      .collection('admins')
      .doc(uid)
      .set(
        {
          emailCodeVerified: true,
          emailCodeVerifiedAt: now,
          updatedAt: now,
        },
        { merge: true }
      ),
    db
      .collection('users')
      .doc(uid)
      .set(
        {
          emailCodeVerified: true,
          emailCodeVerifiedAt: now,
          updatedAt: now,
        },
        { merge: true }
      ),
  ]);
}

export async function getVerifiedStaffUidsAdmin(targetUid?: string): Promise<string[]> {
  if (!isAdminFirestoreConfigured()) return [];
  const db = getAdminDb();
  if (targetUid) {
    const snap = await db.collection('admins').doc(targetUid).get();
    if (snap.exists && Boolean(snap.data()?.emailCodeVerified)) {
      return [targetUid];
    }
    return [];
  }
  const snap = await db.collection('admins').where('emailCodeVerified', '==', true).get();
  return snap.docs.map((d) => d.id);
}

const ADMIN_USERNAME_REGEX = /^[a-z0-9._-]{3,30}$/;
const ADMIN_SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function sanitizeAdminPhotoUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length < 10 || trimmed.length > 500) return null;
  if (trimmed.startsWith('https://') || trimmed.startsWith('/api/avatars/')) {
    return trimmed;
  }
  return null;
}

function makeAdminDocId(prefix: string): string {
  const rand = crypto.randomBytes(4).toString('hex');
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export interface UserProfileSnapshotAdmin {
  uid: string;
  email: string;
  displayName: string;
  username: string;
  photoURL: string | null;
  balanceCents: number;
  createdAt: string;
  updatedAt: string;
}

export async function ensureUserProfileAdmin(input: {
  uid: string;
  email: string;
  displayName?: string;
  preferredUsername?: string;
  photoURL?: string | null;
}): Promise<UserProfileSnapshotAdmin> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const db = getAdminDb();
  const uid = input.uid.trim();
  const userRef = db.collection('users').doc(uid);
  const snap = await userRef.get();

  if (snap.exists) {
    const data = snap.data() || {};
    const email = String(data.email || input.email || 'user@example.com')
      .trim()
      .toLowerCase()
      .slice(0, 254);
    const displayName = String(
      data.displayName || input.displayName || email.split('@')[0] || 'Account User'
    )
      .trim()
      .slice(0, 100);
    let username =
      typeof data.username === 'string' && ADMIN_USERNAME_REGEX.test(data.username.trim())
        ? data.username.trim()
        : '';
    let photoURL = sanitizeAdminPhotoUrl(data.photoURL);
    const patch: Record<string, unknown> = {};

    if (!username) {
      const candidate = (input.preferredUsername || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9._-]/g, '')
        .slice(0, 30);
      username = ADMIN_USERNAME_REGEX.test(candidate)
        ? candidate
        : defaultUsernameAdmin(displayName, email, uid);
      patch.username = username;
    }
    if (!photoURL && data.photoURL === undefined && input.photoURL) {
      const safeAuthPhoto = sanitizeAdminPhotoUrl(input.photoURL);
      if (safeAuthPhoto) {
        photoURL = safeAuthPhoto;
        patch.photoURL = safeAuthPhoto;
      }
    }
    if (typeof data.balanceCents !== 'number' || !Number.isFinite(data.balanceCents)) {
      patch.balanceCents = 0;
    }
    if (!data.createdAt) {
      patch.createdAt = FieldValue.serverTimestamp();
    }
    if (Object.keys(patch).length > 0) {
      patch.updatedAt = FieldValue.serverTimestamp();
      await userRef.set(patch, { merge: true });
    }

    return {
      uid,
      email,
      displayName,
      username,
      photoURL,
      balanceCents: Number(data.balanceCents ?? 0),
      createdAt: tsToIsoAdmin(data.createdAt),
      updatedAt: tsToIsoAdmin(data.updatedAt),
    };
  }

  const email = (input.email || 'user@example.com').trim().toLowerCase().slice(0, 254);
  const displayName = (input.displayName || email.split('@')[0] || 'Account User')
    .trim()
    .slice(0, 100);
  const preferredClean = (input.preferredUsername || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 30);
  const username = ADMIN_USERNAME_REGEX.test(preferredClean)
    ? preferredClean
    : defaultUsernameAdmin(displayName, email, uid);
  const photoURL = sanitizeAdminPhotoUrl(input.photoURL);

  const payload: Record<string, unknown> = {
    uid,
    email,
    displayName,
    username,
    balanceCents: 0,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };
  if (photoURL) {
    payload.photoURL = photoURL;
  }

  await userRef.set(payload, { merge: true });
  const nowIso = new Date().toISOString();
  return {
    uid,
    email,
    displayName,
    username,
    photoURL,
    balanceCents: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function updateUserProfileAdmin(input: {
  uid: string;
  displayName?: string;
  username?: string;
  photoURL?: string | null;
  hasPhotoURL?: boolean;
}): Promise<UserProfileSnapshotAdmin> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const db = getAdminDb();
  const uid = input.uid.trim();
  const userRef = db.collection('users').doc(uid);
  const patch: Record<string, unknown> = {
    updatedAt: FieldValue.serverTimestamp(),
  };

  if (typeof input.displayName === 'string') {
    const cleanName = input.displayName.trim().slice(0, 100);
    if (!cleanName) {
      throw new Error('Display name cannot be empty.');
    }
    patch.displayName = cleanName;
  }

  if (typeof input.username === 'string') {
    const cleanUsername = input.username.trim().toLowerCase();
    if (!ADMIN_USERNAME_REGEX.test(cleanUsername)) {
      throw new Error(
        'Username must be 3–30 characters using lowercase letters, numbers, dots, underscores, or hyphens.'
      );
    }
    patch.username = cleanUsername;
  }

  if (input.hasPhotoURL) {
    if (input.photoURL === null) {
      patch.photoURL = null;
    } else {
      const safeUrl = sanitizeAdminPhotoUrl(input.photoURL);
      if (!safeUrl) {
        throw new Error('Invalid profile picture URL.');
      }
      patch.photoURL = safeUrl;
    }
  }

  await userRef.set(patch, { merge: true });
  const snap = await userRef.get();
  const data = snap.data() || {};
  const email = String(data.email || '');
  const displayName = String(data.displayName || 'Account User');
  return {
    uid,
    email,
    displayName,
    username:
      typeof data.username === 'string' && data.username.trim()
        ? data.username.trim()
        : defaultUsernameAdmin(displayName, email, uid),
    photoURL: sanitizeAdminPhotoUrl(data.photoURL),
    balanceCents: Number(data.balanceCents ?? 0),
    createdAt: tsToIsoAdmin(data.createdAt),
    updatedAt: tsToIsoAdmin(data.updatedAt),
  };
}

export async function getUserWorkspaceAdmin(uid: string): Promise<{
  profile: UserProfileSnapshotAdmin | null;
  channels: Array<Record<string, unknown>>;
  messages: Array<Record<string, unknown>>;
  orders: Array<Record<string, unknown>>;
  tickets: Array<Record<string, unknown>>;
  walletTransactions: Array<{
    id: string;
    reference: string;
    kind: 'deposit' | 'bill';
    direction: 'credit' | 'debit';
    title: string;
    subtitle: string;
    provider: string;
    amountKobo: number;
    status: string;
    fulfillmentLabel?: string | null;
    fulfillmentCode?: string | null;
    coinSymbol?: string | null;
    coinNetwork?: string | null;
    cryptoAmount?: number | null;
    amountUsd?: number | null;
    payAddress?: string | null;
    paymentChannel?: string | null;
    serviceCategory?: string | null;
    createdAt: string;
  }>;
  platformSettings: {
    exchangeRateNgn: number;
    markupNgn: number;
    airtimeMarkupPercent: number;
    dataMarkupNgn: number;
    billsFeeNgn: number;
    socialMarkupPercent: number;
    bankName: 'Wema Bank' | 'Moniepoint';
    smsProvider: '5sim' | 'sms-activate' | 'daisysms' | 'smspool';
    updatedBy?: string;
    updatedAt?: string;
  };
}> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const db = getAdminDb();
  const userDocRef = db.collection('users').doc(uid);

  const [
    userSnap,
    channelsSnap,
    messagesSnap,
    ordersSnap,
    ticketsSnap,
    settingsSnap,
    paystackSnap,
    monnifySnap,
    cryptoSnap,
    serviceOrdersSnap,
    rewardClaimsSnap,
  ] = await Promise.all([
    userDocRef.get(),
    userDocRef.collection('channels').limit(60).get(),
    userDocRef.collection('messages').limit(60).get(),
    userDocRef.collection('orders').limit(60).get(),
    userDocRef.collection('tickets').limit(40).get(),
    db.collection('settings').doc('pricing').get(),
    db.collection('paystackTransactions').where('userId', '==', uid).limit(40).get().catch(() => null),
    db.collection('monnifyTransactions').where('userId', '==', uid).limit(40).get().catch(() => null),
    db.collection('cryptoTransactions').where('userId', '==', uid).limit(40).get().catch(() => null),
    db.collection('serviceOrders').where('userId', '==', uid).limit(40).get().catch(() => null),
    db.collection('rewardTierClaims').where('userId', '==', uid).limit(10).get().catch(() => null),
  ]);

  let profile: UserProfileSnapshotAdmin | null = null;
  if (userSnap.exists) {
    const d = userSnap.data() || {};
    const email = String(d.email || '');
    const displayName = String(d.displayName || 'Account User');
    profile = {
      uid: String(d.uid || uid),
      email,
      displayName,
      username:
        typeof d.username === 'string' && d.username.trim()
          ? d.username.trim()
          : defaultUsernameAdmin(displayName, email, uid),
      photoURL: sanitizeAdminPhotoUrl(d.photoURL),
      balanceCents: Number(d.balanceCents ?? 0),
      createdAt: tsToIsoAdmin(d.createdAt),
      updatedAt: tsToIsoAdmin(d.updatedAt),
    };
  }

  const channels = channelsSnap.docs
    .map((docSnap) => {
      const d = docSnap.data() || {};
      return {
        id: docSnap.id,
        ownerId: String(d.ownerId || uid),
        type: String(d.type || 'sms'),
        address: String(d.address || ''),
        normalizedAddress: String(d.normalizedAddress || ''),
        label: String(d.label || ''),
        region: String(d.region || 'US'),
        platformName: String(d.platformName || 'General'),
        rentalMode: String(d.rentalMode || 'one_time'),
        rentalTier: d.rentalTier ? String(d.rentalTier) : null,
        serviceScope: d.serviceScope ? String(d.serviceScope) : null,
        voiceRouting: d.voiceRouting ? String(d.voiceRouting) : null,
        forwardingNumber: d.forwardingNumber ? String(d.forwardingNumber) : null,
        expiresAtMs: typeof d.expiresAtMs === 'number' ? d.expiresAtMs : null,
        provider: d.provider ? String(d.provider) : null,
        providerOrderId: d.providerOrderId ? String(d.providerOrderId) : null,
        status: String(d.status || 'active'),
        createdAt: tsToIsoAdmin(d.createdAt),
      };
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const messages = messagesSnap.docs
    .map((docSnap) => {
      const d = docSnap.data() || {};
      const expiresMs = Number(d.expiresAtMs || Date.now() + 600_000);
      return {
        id: docSnap.id,
        ownerId: String(d.ownerId || uid),
        channelId: String(d.channelId || ''),
        channelType: String(d.channelType || 'sms'),
        to: String(d.to || ''),
        from: String(d.from || ''),
        subject: d.subject ? String(d.subject) : null,
        body: String(d.body || ''),
        extractedCode: d.extractedCode ? String(d.extractedCode) : null,
        extractedLink: d.extractedLink ? String(d.extractedLink) : null,
        codePattern: d.codePattern ? String(d.codePattern) : null,
        receivedAt: tsToIsoAdmin(d.receivedAt),
        expiresAt: new Date(expiresMs).toISOString(),
        rawPayload: String(d.rawPayload || ''),
      };
    })
    .sort((a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime());

  const orders = ordersSnap.docs
    .map((docSnap) => {
      const d = docSnap.data() || {};
      return {
        id: docSnap.id,
        ownerId: String(d.ownerId || uid),
        channelId: String(d.channelId || ''),
        platformName: String(d.platformName || ''),
        region: String(d.region || ''),
        address: String(d.address || ''),
        rentalMode: String(d.rentalMode || 'one_time'),
        costCents: Number(d.costCents || 0),
        status: String(d.status || 'active'),
        createdAt: tsToIsoAdmin(d.createdAt),
      };
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const tickets = ticketsSnap.docs
    .map((docSnap) => {
      const d = docSnap.data() || {};
      return {
        id: docSnap.id,
        ownerId: String(d.ownerId || uid),
        ticketType: d.ticketType === 'wholesale' ? 'wholesale' : 'complaint',
        category: String(d.category || ''),
        subject: String(d.subject || ''),
        message: String(d.message || ''),
        contactInfo: String(d.contactInfo || ''),
        orderReference: d.orderReference ? String(d.orderReference) : null,
        businessName: d.businessName ? String(d.businessName) : null,
        estimatedVolume: d.estimatedVolume ? String(d.estimatedVolume) : null,
        targetCountries: d.targetCountries ? String(d.targetCountries) : null,
        status:
          d.status === 'resolved' || d.status === 'in_review' ? d.status : 'open',
        adminReply: d.adminReply ? String(d.adminReply) : null,
        adminReplyByName: d.adminReplyByName ? String(d.adminReplyByName) : null,
        createdAt: tsToIsoAdmin(d.createdAt),
      };
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const sData = settingsSnap.exists ? settingsSnap.data() || {} : {};
  const platformSettings = {
    exchangeRateNgn:
      typeof sData.exchangeRateNgn === 'number' && sData.exchangeRateNgn >= 100
        ? sData.exchangeRateNgn
        : 1650,
    markupNgn:
      typeof sData.markupNgn === 'number' && sData.markupNgn >= 0 ? sData.markupNgn : 350,
    airtimeMarkupPercent:
      typeof sData.airtimeMarkupPercent === 'number' &&
      sData.airtimeMarkupPercent >= -5 &&
      sData.airtimeMarkupPercent <= 20
        ? sData.airtimeMarkupPercent
        : 0,
    dataMarkupNgn:
      typeof sData.dataMarkupNgn === 'number' &&
      sData.dataMarkupNgn >= 0 &&
      sData.dataMarkupNgn <= 5000
        ? sData.dataMarkupNgn
        : 50,
    billsFeeNgn:
      typeof sData.billsFeeNgn === 'number' &&
      sData.billsFeeNgn >= 0 &&
      sData.billsFeeNgn <= 5000
        ? sData.billsFeeNgn
        : 100,
    socialMarkupPercent:
      typeof sData.socialMarkupPercent === 'number' &&
      sData.socialMarkupPercent >= 0 &&
      sData.socialMarkupPercent <= 500
        ? sData.socialMarkupPercent
        : 65,
    bankName: (sData.bankName === 'Moniepoint' ? 'Moniepoint' : 'Wema Bank') as
      | 'Wema Bank'
      | 'Moniepoint',
    smsProvider: (sData.smsProvider === 'sms-activate' ||
    sData.smsProvider === 'daisysms' ||
    sData.smsProvider === 'smspool'
      ? sData.smsProvider
      : '5sim') as '5sim' | 'sms-activate' | 'daisysms' | 'smspool',
    updatedBy: sData.updatedBy ? String(sData.updatedBy) : undefined,
    updatedAt: sData.updatedAt ? tsToIsoAdmin(sData.updatedAt) : undefined,
  };

  const walletTransactions: Array<{
    id: string;
    reference: string;
    kind: 'deposit' | 'bill';
    direction: 'credit' | 'debit';
    title: string;
    subtitle: string;
    provider: string;
    amountKobo: number;
    status: string;
    fulfillmentLabel?: string | null;
    fulfillmentCode?: string | null;
    coinSymbol?: string | null;
    coinNetwork?: string | null;
    cryptoAmount?: number | null;
    amountUsd?: number | null;
    payAddress?: string | null;
    paymentChannel?: string | null;
    serviceCategory?: string | null;
    serviceKind?: string | null;
    socialPlatform?: string | null;
    targetLink?: string | null;
    quantity?: number | null;
    meterToken?: string | null;
    units?: string | null;
    meterNo?: string | null;
    customerName?: string | null;
    discoName?: string | null;
    phone?: string | null;
    telco?: string | null;
    planName?: string | null;
    createdAt: string;
  }> = [];

  const parseCryptoCoinAndNetwork = (
    rawCurrency: string,
    rawNetwork?: string | null
  ): { coinSymbol: string; coinNetwork: string } => {
    const code = rawCurrency.trim().toLowerCase();
    const explicitNet = (rawNetwork || '').trim();
    const resolveNetwork = (fallback: string): string => {
      if (!explicitNet) return fallback;
      const lower = explicitNet.toLowerCase();
      if (lower.includes('trc') || lower === 'trx') return 'TRC20';
      if (lower.includes('bsc') || lower.includes('bep')) return 'BEP20';
      if (lower.includes('sol')) return 'Solana';
      if (lower.includes('erc') || lower === 'eth') return 'ERC20';
      if (lower.includes('ltc')) return 'Litecoin';
      return explicitNet.toUpperCase();
    };

    if (code.startsWith('usdt')) {
      const inferred = code.includes('trc')
        ? 'TRC20'
        : code.includes('bsc') || code.includes('bep')
          ? 'BEP20'
          : code.includes('sol')
            ? 'Solana'
            : code.includes('erc')
              ? 'ERC20'
              : 'TRC20';
      return { coinSymbol: 'USDT', coinNetwork: resolveNetwork(inferred) };
    }
    if (code.startsWith('usdc')) {
      const inferred = code.includes('sol')
        ? 'Solana'
        : code.includes('bsc') || code.includes('bep')
          ? 'BEP20'
          : code.includes('erc')
            ? 'ERC20'
            : 'BEP20';
      return { coinSymbol: 'USDC', coinNetwork: resolveNetwork(inferred) };
    }
    if (code === 'ltc' || code.includes('litecoin')) {
      return { coinSymbol: 'LTC', coinNetwork: resolveNetwork('Litecoin') };
    }
    if (code === 'btc' || code.includes('bitcoin')) {
      return { coinSymbol: 'BTC', coinNetwork: resolveNetwork('Bitcoin') };
    }
    return {
      coinSymbol: (rawCurrency || 'USDT').trim().toUpperCase(),
      coinNetwork: resolveNetwork('Crypto'),
    };
  };

  if (paystackSnap) {
    for (const docSnap of paystackSnap.docs) {
      const d = docSnap.data() || {};
      const isMomo = d.provider === 'paystack_ghana_momo';
      const amountNaira = Number(d.creditAmountNaira ?? d.amountNaira ?? 0) || 0;
      const amountKobo =
        Number(d.creditAmountKobo ?? d.amountKobo ?? Math.round(amountNaira * 100)) || 0;
      const reference = String(d.reference || docSnap.id);
      const status = String(d.status || 'pending');
      const createdAt = tsToIsoAdmin(d.creditedAt || d.createdAt);
      walletTransactions.push({
        id: `dep-${isMomo ? 'momo' : 'paystack'}-${docSnap.id}`,
        reference,
        kind: 'deposit',
        direction: 'credit',
        title: isMomo ? 'Ghana Mobile Money' : 'Paystack Deposit',
        subtitle: isMomo
          ? d.amountGhs
            ? `GH₵${Number(d.amountGhs).toLocaleString()} · Mobile Money`
            : 'Paystack Mobile Money'
          : 'Paystack Instant Deposit',
        provider: isMomo ? 'paystack_ghana_momo' : 'paystack',
        amountKobo,
        status,
        paymentChannel: isMomo ? 'Ghana Mobile Money' : 'Paystack',
        createdAt,
      });
    }
  }

  if (monnifySnap) {
    for (const docSnap of monnifySnap.docs) {
      const d = docSnap.data() || {};
      const amountNaira = Number(d.amountNaira ?? 0) || 0;
      const amountKobo = Number(d.amountKobo ?? Math.round(amountNaira * 100)) || 0;
      const reference = String(d.transactionReference || d.paymentReference || docSnap.id);
      const status = String(d.status || 'success');
      const createdAt = tsToIsoAdmin(d.creditedAt || d.createdAt);
      walletTransactions.push({
        id: `dep-monnify-${docSnap.id}`,
        reference,
        kind: 'deposit',
        direction: 'credit',
        title: 'Moniepoint Transfer',
        subtitle: 'Bank Transfer Deposit',
        provider: 'monnify',
        amountKobo,
        status,
        paymentChannel: 'Moniepoint Transfer',
        createdAt,
      });
    }
  }

  if (cryptoSnap) {
    for (const docSnap of cryptoSnap.docs) {
      const d = docSnap.data() || {};
      const amountNaira = Number(d.creditAmountNaira ?? 0) || 0;
      const amountKobo = Number(d.creditAmountKobo ?? Math.round(amountNaira * 100)) || 0;
      const rawCurrency = String(d.payCurrency || d.requestedPayCurrency || 'usdttrc20');
      const rawNetwork = typeof d.network === 'string' ? d.network : null;
      const { coinSymbol, coinNetwork } = parseCryptoCoinAndNetwork(rawCurrency, rawNetwork);
      const rawCryptoAmt = Number(d.actuallyPaid ?? d.payAmount ?? d.amountUsd ?? 0);
      const cryptoAmount = Number.isFinite(rawCryptoAmt) && rawCryptoAmt > 0 ? rawCryptoAmt : null;
      const rawUsd = Number(d.amountUsd ?? d.priceAmountUsd ?? 0);
      const amountUsd = Number.isFinite(rawUsd) && rawUsd > 0 ? rawUsd : null;
      const payAddress = typeof d.payAddress === 'string' && d.payAddress.trim() ? d.payAddress.trim() : null;
      const reference = String(d.orderId || docSnap.id);
      const status = String(d.status || 'pending');
      const createdAt = tsToIsoAdmin(d.creditedAt || d.createdAt);

      const cryptoAmtLabel = cryptoAmount
        ? `${Number(cryptoAmount.toFixed(4))} ${coinSymbol}`
        : coinSymbol;

      walletTransactions.push({
        id: `dep-crypto-${docSnap.id}`,
        reference,
        kind: 'deposit',
        direction: 'credit',
        title: `${coinSymbol} Deposit`,
        subtitle: `${cryptoAmtLabel} · ${coinNetwork}`,
        provider: 'nowpayments',
        amountKobo,
        status,
        coinSymbol,
        coinNetwork,
        cryptoAmount,
        amountUsd,
        payAddress,
        paymentChannel: `${coinSymbol} (${coinNetwork})`,
        createdAt,
      });
    }
  }

  if (serviceOrdersSnap) {
    for (const docSnap of serviceOrdersSnap.docs) {
      const d = docSnap.data() || {};
      const serviceKind = String(d.serviceKind || 'airtime-bills');
      const isSocial = serviceKind === 'social-boost';
      walletTransactions.push({
        id: `svc-${docSnap.id}`,
        reference: String(d.orderId || docSnap.id),
        kind: 'bill',
        direction: 'debit',
        title: String(d.title || (isSocial ? 'Social Boost' : 'Utility Bill')),
        subtitle: String(d.targetLabel || (isSocial ? 'Social Growth' : 'Bills & Top-Ups')),
        provider: isSocial || d.provider === 'social_gateway' ? 'Social Gateway' : String(d.provider || 'clubkonnect'),
        amountKobo: Math.max(0, Math.round(Number(d.costKobo ?? 0))),
        status: String(d.status || 'processing'),
        fulfillmentLabel: d.fulfillmentLabel ? String(d.fulfillmentLabel) : null,
        fulfillmentCode: d.fulfillmentCode ? String(d.fulfillmentCode) : null,
        serviceCategory: isSocial ? 'social-boost' : d.kind ? String(d.kind) : null,
        serviceKind,
        socialPlatform: d.socialPlatform ? String(d.socialPlatform) : null,
        targetLink: d.targetLink ? String(d.targetLink) : null,
        quantity: typeof d.quantity === 'number' && Number.isFinite(d.quantity) ? d.quantity : null,
        meterToken: d.meterToken ? String(d.meterToken) : null,
        units: d.units ? String(d.units) : null,
        meterNo: d.meterNo ? String(d.meterNo) : null,
        customerName: d.customerName ? String(d.customerName) : null,
        discoName: d.discoName ? String(d.discoName) : null,
        phone: d.phone ? String(d.phone) : null,
        telco: d.telco ? String(d.telco) : null,
        planName: d.planName ? String(d.planName) : null,
        createdAt: tsToIsoAdmin(d.createdAt),
      });
    }
  }

  if (rewardClaimsSnap) {
    for (const docSnap of rewardClaimsSnap.docs) {
      const d = docSnap.data() || {};
      const amountKobo = Math.max(0, Math.round(Number(d.rewardKobo ?? 0)));
      if (amountKobo <= 0) continue;
      walletTransactions.push({
        id: `reward-${docSnap.id}`,
        reference: String(d.claimId || docSnap.id),
        kind: 'deposit',
        direction: 'credit',
        title: `${String(d.tierName || 'Milestone Reward')} Bonus`,
        subtitle: 'Reward Credit · Platform Spend Only',
        provider: 'reward_tier',
        amountKobo,
        status: 'completed',
        paymentChannel: 'Mystery Milestone Bonus',
        createdAt: tsToIsoAdmin(d.claimedAt || d.createdAt),
      });
    }
  }

  walletTransactions.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  return { profile, channels, messages, orders, tickets, walletTransactions, platformSettings };
}

export async function provisionVirtualChannelAdmin(input: {
  userId: string;
  type: 'sms' | 'email' | 'webhook' | 'voice';
  address: string;
  normalizedAddress: string;
  label: string;
  region: string;
  platformName: string;
  rentalMode: 'one_time' | 'rental_7d' | 'rental_30d' | 'webhook';
  costCents: number;
  markupKobo?: number;
  wholesaleKobo?: number;
  rentalTier?: 'sms' | 'premium_sms' | 'voice' | 'premium_voice';
  serviceScope?: 'single' | 'multiple' | 'worldwide';
  voiceRouting?: 'webphone' | 'forwarding';
  forwardingNumber?: string;
  expiresAtMs?: number | null;
  provider?: '5sim' | 'sms-activate' | 'daisysms' | 'smspool' | 'simulation';
  providerOrderId?: string;
}): Promise<{ channelId: string; orderId: string; address: string; newBalanceCents: number }> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const db = getAdminDb();
  const userId = input.userId.trim();
  const costCents = Math.max(0, Math.min(10_000_000, Math.round(input.costCents)));
  const channelId = makeAdminDocId('ch');
  const orderId = makeAdminDocId('ord');

  const userRef = db.collection('users').doc(userId);
  const channelRef = userRef.collection('channels').doc(channelId);
  const orderRef = userRef.collection('orders').doc(orderId);

  const channelDoc: Record<string, unknown> = {
    ownerId: userId,
    type: input.type,
    address: input.address.trim().slice(0, 160),
    normalizedAddress: input.normalizedAddress.trim().slice(0, 160),
    label: input.label.trim().slice(0, 100),
    region: input.region.trim().slice(0, 32),
    platformName: input.platformName.trim().slice(0, 64),
    rentalMode: input.rentalMode,
    status: 'active',
    createdAt: FieldValue.serverTimestamp(),
  };
  if (input.rentalTier) channelDoc.rentalTier = input.rentalTier;
  if (input.serviceScope) channelDoc.serviceScope = input.serviceScope;
  if (input.voiceRouting) channelDoc.voiceRouting = input.voiceRouting;
  if (input.forwardingNumber?.trim()) {
    channelDoc.forwardingNumber = input.forwardingNumber.trim().slice(0, 40);
  }
  if (typeof input.expiresAtMs === 'number' && input.expiresAtMs > 0) {
    channelDoc.expiresAtMs = input.expiresAtMs;
  }
  if (input.provider) channelDoc.provider = input.provider;
  if (input.providerOrderId?.trim()) {
    channelDoc.providerOrderId = input.providerOrderId.trim().slice(0, 128);
  }

  const orderDoc: Record<string, unknown> = {
    ownerId: userId,
    channelId,
    platformName: input.platformName.trim().slice(0, 64),
    region: input.region.trim().slice(0, 32),
    address: input.address.trim().slice(0, 160),
    rentalMode: input.rentalMode,
    costCents,
    status: 'active',
    createdAt: FieldValue.serverTimestamp(),
  };
  if (typeof input.markupKobo === 'number' && Number.isFinite(input.markupKobo) && input.markupKobo >= 0) {
    orderDoc.markupKobo = Math.min(10_000_000, Math.round(input.markupKobo));
  }
  if (
    typeof input.wholesaleKobo === 'number' &&
    Number.isFinite(input.wholesaleKobo) &&
    input.wholesaleKobo >= 0
  ) {
    orderDoc.wholesaleKobo = Math.min(10_000_000, Math.round(input.wholesaleKobo));
  }

  const newBalanceCents = await db.runTransaction(async (tx) => {
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists) {
      throw new Error('Wallet profile not found.');
    }
    const currentBalance = Number(userSnap.data()?.balanceCents ?? 0);
    if (costCents > 0 && currentBalance < costCents) {
      throw new Error('Insufficient wallet balance. Please fund your wallet first.');
    }
    const nextBalance = Math.max(0, currentBalance - costCents);

    tx.set(channelRef, channelDoc);
    tx.set(orderRef, orderDoc);
    if (costCents > 0) {
      tx.update(userRef, {
        balanceCents: nextBalance,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    return nextBalance;
  });

  return {
    channelId,
    orderId,
    address: String(channelDoc.address),
    newBalanceCents,
  };
}

export async function renewRentedChannelAdmin(input: {
  userId: string;
  channelId: string;
  renewCostCents: number;
  markupKobo?: number;
  wholesaleKobo?: number;
}): Promise<{ nextExpiresAtMs: number; newBalanceCents: number }> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const db = getAdminDb();
  const userId = input.userId.trim();
  const channelId = input.channelId.trim();
  if (!ADMIN_SAFE_ID_REGEX.test(channelId)) {
    throw new Error('Invalid channel ID.');
  }
  const renewCostCents = Math.max(0, Math.min(10_000_000, Math.round(input.renewCostCents)));
  const userRef = db.collection('users').doc(userId);
  const channelRef = userRef.collection('channels').doc(channelId);
  const orderRef = userRef.collection('orders').doc(makeAdminDocId('ord'));

  return db.runTransaction(async (tx) => {
    const [userSnap, channelSnap] = await Promise.all([tx.get(userRef), tx.get(channelRef)]);
    if (!userSnap.exists) {
      throw new Error('Wallet profile not found.');
    }
    if (!channelSnap.exists) {
      throw new Error('Rented number not found.');
    }
    const chData = channelSnap.data() || {};
    const currentBalance = Number(userSnap.data()?.balanceCents ?? 0);
    if (renewCostCents > 0 && currentBalance < renewCostCents) {
      throw new Error('Insufficient wallet balance. Please fund your wallet first.');
    }
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    const existingExpiry = typeof chData.expiresAtMs === 'number' ? chData.expiresAtMs : 0;
    const baseExpiry = existingExpiry > Date.now() ? existingExpiry : Date.now();
    const nextExpiresAtMs = baseExpiry + thirtyDaysMs;
    const newBalanceCents = Math.max(0, currentBalance - renewCostCents);

    const renewOrderDoc: Record<string, unknown> = {
      ownerId: userId,
      channelId,
      platformName: `${String(chData.platformName || 'Rental')} (30d Renewal)`.slice(0, 64),
      region: String(chData.region || 'US').slice(0, 32),
      address: String(chData.address || '').slice(0, 160),
      rentalMode: 'rental_30d',
      costCents: renewCostCents,
      status: 'active',
      createdAt: FieldValue.serverTimestamp(),
    };
    if (typeof input.markupKobo === 'number' && Number.isFinite(input.markupKobo) && input.markupKobo >= 0) {
      renewOrderDoc.markupKobo = Math.min(10_000_000, Math.round(input.markupKobo));
    }
    if (
      typeof input.wholesaleKobo === 'number' &&
      Number.isFinite(input.wholesaleKobo) &&
      input.wholesaleKobo >= 0
    ) {
      renewOrderDoc.wholesaleKobo = Math.min(10_000_000, Math.round(input.wholesaleKobo));
    }

    tx.update(channelRef, { expiresAtMs: nextExpiresAtMs });
    tx.set(orderRef, renewOrderDoc);
    if (renewCostCents > 0) {
      tx.update(userRef, {
        balanceCents: newBalanceCents,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    return { nextExpiresAtMs, newBalanceCents };
  });
}

export async function updateVoiceRoutingAdmin(input: {
  userId: string;
  channelId: string;
  voiceRouting: 'webphone' | 'forwarding';
  forwardingNumber: string | null;
}): Promise<void> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const channelId = input.channelId.trim();
  if (!ADMIN_SAFE_ID_REGEX.test(channelId)) {
    throw new Error('Invalid channel ID.');
  }
  const db = getAdminDb();
  await db
    .collection('users')
    .doc(input.userId.trim())
    .collection('channels')
    .doc(channelId)
    .update({
      voiceRouting: input.voiceRouting,
      forwardingNumber:
        input.voiceRouting === 'forwarding' && input.forwardingNumber?.trim()
          ? input.forwardingNumber.trim().slice(0, 40)
          : null,
    });
}

export async function deductWalletBalanceAdmin(
  userId: string,
  costCents: number
): Promise<number> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const cleanCost = Math.round(costCents);
  if (!Number.isFinite(cleanCost) || cleanCost <= 0) {
    throw new Error('Invalid purchase amount.');
  }
  const db = getAdminDb();
  const userRef = db.collection('users').doc(userId.trim());
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(userRef);
    if (!snap.exists) {
      throw new Error('Wallet profile not found.');
    }
    const current = Number(snap.data()?.balanceCents ?? 0);
    if (current < cleanCost) {
      throw new Error('Insufficient wallet balance.');
    }
    const updated = current - cleanCost;
    tx.update(userRef, {
      balanceCents: updated,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return updated;
  });
}

export async function recordVerificationMessageAdmin(input: {
  userId: string;
  channelId: string;
  channelType: 'sms' | 'email' | 'webhook' | 'voice';
  to: string;
  from: string;
  subject: string | null;
  body: string;
  extractedCode: string | null;
  extractedLink: string | null;
  codePattern: string | null;
  rawPayload: string;
}): Promise<string> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const db = getAdminDb();
  const userId = input.userId.trim();
  const messageId = makeAdminDocId('msg');
  await db
    .collection('users')
    .doc(userId)
    .collection('messages')
    .doc(messageId)
    .set({
      ownerId: userId,
      channelId: input.channelId.trim().slice(0, 128),
      channelType: input.channelType,
      to: input.to.slice(0, 160),
      from: input.from.slice(0, 160),
      subject: input.subject ? input.subject.slice(0, 240) : null,
      body: input.body.slice(0, 4000),
      extractedCode: input.extractedCode ? input.extractedCode.slice(0, 32) : null,
      extractedLink: input.extractedLink ? input.extractedLink.slice(0, 1000) : null,
      codePattern: input.codePattern ? input.codePattern.slice(0, 64) : null,
      receivedAt: FieldValue.serverTimestamp(),
      expiresAtMs: Date.now() + 10 * 60_000,
      rawPayload: input.rawPayload.slice(0, 8000),
    });
  return messageId;
}

export async function deleteVerificationMessageAdmin(
  userId: string,
  messageId: string
): Promise<void> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  if (!ADMIN_SAFE_ID_REGEX.test(messageId)) {
    throw new Error('Invalid message ID.');
  }
  const db = getAdminDb();
  await db
    .collection('users')
    .doc(userId.trim())
    .collection('messages')
    .doc(messageId)
    .delete();
}

export async function clearChannelMessagesAdmin(
  userId: string,
  channelId: string
): Promise<void> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  if (!ADMIN_SAFE_ID_REGEX.test(channelId)) {
    throw new Error('Invalid channel ID.');
  }
  const db = getAdminDb();
  const snap = await db
    .collection('users')
    .doc(userId.trim())
    .collection('messages')
    .where('channelId', '==', channelId)
    .limit(100)
    .get();
  if (snap.empty) return;
  const batch = db.batch();
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
}

export async function deleteChannelAndMessagesAdmin(
  userId: string,
  channelId: string
): Promise<void> {
  await clearChannelMessagesAdmin(userId, channelId);
  const db = getAdminDb();
  await db
    .collection('users')
    .doc(userId.trim())
    .collection('channels')
    .doc(channelId)
    .delete();
}

export async function completeOrderAdmin(
  userId: string,
  orderId: string,
  channelId?: string
): Promise<void> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  if (!ADMIN_SAFE_ID_REGEX.test(orderId)) {
    throw new Error('Invalid order ID.');
  }
  const db = getAdminDb();
  const userRef = db.collection('users').doc(userId.trim());
  const orderRef = userRef.collection('orders').doc(orderId);
  const orderSnap = await orderRef.get().catch(() => null);
  const orderData = orderSnap?.exists ? orderSnap.data() || {} : null;

  // Never complete an already refunded order
  if (orderData && String(orderData.status || '') === 'refunded') {
    throw new Error('Cannot complete a refunded order.');
  }

  const batch = db.batch();
  batch.update(orderRef, {
    status: 'completed',
    completedAt: FieldValue.serverTimestamp(),
  });
  if (channelId && ADMIN_SAFE_ID_REGEX.test(channelId)) {
    batch.update(userRef.collection('channels').doc(channelId), { status: 'completed' });
  }
  await batch.commit();

  // Strict Profit Recording Rule: record into owner_profit_ledger ONLY when order reaches SUCCESSFUL (completed)
  if (orderData) {
    try {
      const customerPaidKobo = Math.max(0, Math.round(Number(orderData.costCents ?? 0)));
      if (customerPaidKobo > 0) {
        const settingsSnap = await db.collection('settings').doc('pricing').get().catch(() => null);
        const defaultMarkupNgn = Number(settingsSnap?.data()?.markupNgn ?? 350);
        const { providerCostKobo, netProfitKobo } = computeSmsOrderCostBreakdownKobo({
          costCents: customerPaidKobo,
          wholesaleKobo:
            typeof orderData.wholesaleKobo === 'number' ? orderData.wholesaleKobo : undefined,
          markupKobo: typeof orderData.markupKobo === 'number' ? orderData.markupKobo : undefined,
          defaultMarkupNgn: Number.isFinite(defaultMarkupNgn) ? defaultMarkupNgn : 350,
        });
        const regionRaw = String(orderData.region || '').trim();
        const { code: countryCode, flag: countryFlag } = resolveCountryMeta(regionRaw);
        const serviceName = String(orderData.platformName || 'SMS Verification').trim();
        await recordOwnerProfitEntryAdmin({
          orderReferenceId: orderId,
          serviceName,
          serviceType: 'sms',
          countryCode,
          countryFlag,
          customerPaidKobo,
          providerCostKobo,
          netProfitKobo,
          userId: userId.trim(),
          provider: 'smspool',
        });
      }
    } catch (profitErr) {
      console.error('[OwnerProfitLedger] Failed to record completed SMS order:', profitErr);
    }
  }
}

export async function refundOrderAndChannelAdmin(input: {
  userId: string;
  orderId: string;
  channelId?: string;
}): Promise<{ refundedCents: number; newBalanceCents: number }> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const userId = input.userId.trim();
  const orderId = input.orderId.trim();
  if (!ADMIN_SAFE_ID_REGEX.test(orderId)) {
    throw new Error('Invalid order ID.');
  }
  const db = getAdminDb();
  const userRef = db.collection('users').doc(userId);
  const orderRef = userRef.collection('orders').doc(orderId);

  return db.runTransaction(async (tx) => {
    const [userSnap, orderSnap] = await Promise.all([tx.get(userRef), tx.get(orderRef)]);
    if (!userSnap.exists) {
      throw new Error('Wallet profile not found.');
    }
    if (!orderSnap.exists) {
      throw new Error('Order not found.');
    }
    const orderData = orderSnap.data() || {};
    const currentStatus = String(orderData.status || '');
    const currentBalance = Number(userSnap.data()?.balanceCents ?? 0);
    if (currentStatus === 'refunded') {
      return { refundedCents: 0, newBalanceCents: currentBalance };
    }
    if (currentStatus !== 'active') {
      throw new Error('Only active orders can be cancelled and refunded.');
    }

    const storedCost = Math.max(0, Math.round(Number(orderData.costCents ?? 0)));
    const resolvedChannelId = String(orderData.channelId || input.channelId || '').trim();
    const newBalanceCents = Math.min(500_000_000, currentBalance + storedCost);

    tx.update(orderRef, { status: 'refunded' });
    if (resolvedChannelId && ADMIN_SAFE_ID_REGEX.test(resolvedChannelId)) {
      tx.set(
        userRef.collection('channels').doc(resolvedChannelId),
        { status: 'expired' },
        { merge: true }
      );
    }
    if (storedCost > 0) {
      tx.update(userRef, {
        balanceCents: newBalanceCents,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    return { refundedCents: storedCost, newBalanceCents };
  });
}

export async function deleteUserSupportTicketAdmin(
  userId: string,
  ticketId: string
): Promise<void> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  if (!ADMIN_SAFE_ID_REGEX.test(ticketId)) {
    throw new Error('Invalid ticket ID.');
  }
  const db = getAdminDb();
  await db
    .collection('users')
    .doc(userId.trim())
    .collection('tickets')
    .doc(ticketId)
    .delete();
}
// =========================================================================
// Owner-Only Profit Ledger & Payout Controls (Server-Only Firestore Collections)
// =========================================================================

const REGION_TO_COUNTRY_META: Record<string, { code: string; flag: string }> = {
  us: { code: 'US', flag: '🇺🇸' },
  usa: { code: 'US', flag: '🇺🇸' },
  'united states': { code: 'US', flag: '🇺🇸' },
  uk: { code: 'GB', flag: '🇬🇧' },
  gb: { code: 'GB', flag: '🇬🇧' },
  'united kingdom': { code: 'GB', flag: '🇬🇧' },
  ng: { code: 'NG', flag: '🇳🇬' },
  nigeria: { code: 'NG', flag: '🇳🇬' },
  ca: { code: 'CA', flag: '🇨🇦' },
  canada: { code: 'CA', flag: '🇨🇦' },
  de: { code: 'DE', flag: '🇩🇪' },
  germany: { code: 'DE', flag: '🇩🇪' },
  fr: { code: 'FR', flag: '🇫🇷' },
  france: { code: 'FR', flag: '🇫🇷' },
  nl: { code: 'NL', flag: '🇳🇱' },
  netherlands: { code: 'NL', flag: '🇳🇱' },
  es: { code: 'ES', flag: '🇪🇸' },
  spain: { code: 'ES', flag: '🇪🇸' },
  it: { code: 'IT', flag: '🇮🇹' },
  italy: { code: 'IT', flag: '🇮🇹' },
  au: { code: 'AU', flag: '🇦🇺' },
  australia: { code: 'AU', flag: '🇦🇺' },
  za: { code: 'ZA', flag: '🇿🇦' },
  'south africa': { code: 'ZA', flag: '🇿🇦' },
  ke: { code: 'KE', flag: '🇰🇪' },
  kenya: { code: 'KE', flag: '🇰🇪' },
  gh: { code: 'GH', flag: '🇬🇭' },
  ghana: { code: 'GH', flag: '🇬🇭' },
  in: { code: 'IN', flag: '🇮🇳' },
  india: { code: 'IN', flag: '🇮🇳' },
  br: { code: 'BR', flag: '🇧🇷' },
  brazil: { code: 'BR', flag: '🇧🇷' },
  mx: { code: 'MX', flag: '🇲🇽' },
  mexico: { code: 'MX', flag: '🇲🇽' },
  ph: { code: 'PH', flag: '🇵🇭' },
  philippines: { code: 'PH', flag: '🇵🇭' },
  id: { code: 'ID', flag: '🇮🇩' },
  indonesia: { code: 'ID', flag: '🇮🇩' },
  ru: { code: 'RU', flag: '🇷🇺' },
  russia: { code: 'RU', flag: '🇷🇺' },
  tr: { code: 'TR', flag: '🇹🇷' },
  turkey: { code: 'TR', flag: '🇹🇷' },
  pl: { code: 'PL', flag: '🇵🇱' },
  poland: { code: 'PL', flag: '🇵🇱' },
  se: { code: 'SE', flag: '🇸🇪' },
  sweden: { code: 'SE', flag: '🇸🇪' },
  ro: { code: 'RO', flag: '🇷🇴' },
  romania: { code: 'RO', flag: '🇷🇴' },
  pt: { code: 'PT', flag: '🇵🇹' },
  portugal: { code: 'PT', flag: '🇵🇹' },
  be: { code: 'BE', flag: '🇧🇪' },
  belgium: { code: 'BE', flag: '🇧🇪' },
  ch: { code: 'CH', flag: '🇨🇭' },
  switzerland: { code: 'CH', flag: '🇨🇭' },
  ie: { code: 'IE', flag: '🇮🇪' },
  ireland: { code: 'IE', flag: '🇮🇪' },
  sg: { code: 'SG', flag: '🇸🇬' },
  singapore: { code: 'SG', flag: '🇸🇬' },
  my: { code: 'MY', flag: '🇲🇾' },
  malaysia: { code: 'MY', flag: '🇲🇾' },
  vn: { code: 'VN', flag: '🇻🇳' },
  vietnam: { code: 'VN', flag: '🇻🇳' },
  th: { code: 'TH', flag: '🇹🇭' },
  thailand: { code: 'TH', flag: '🇹🇭' },
  jp: { code: 'JP', flag: '🇯🇵' },
  japan: { code: 'JP', flag: '🇯🇵' },
  ae: { code: 'AE', flag: '🇦🇪' },
  uae: { code: 'AE', flag: '🇦🇪' },
  eg: { code: 'EG', flag: '🇪🇬' },
  egypt: { code: 'EG', flag: '🇪🇬' },
};

function resolveCountryMeta(regionRaw: string): { code: string; flag: string } {
  const clean = regionRaw.trim();
  const key = clean.toLowerCase();
  if (REGION_TO_COUNTRY_META[key]) {
    return REGION_TO_COUNTRY_META[key];
  }
  // Check if region contains a known country name or 2-letter code
  for (const [k, meta] of Object.entries(REGION_TO_COUNTRY_META)) {
    if (k.length > 2 && key.includes(k)) {
      return meta;
    }
  }
  if (/^[A-Za-z]{2}$/.test(clean)) {
    const upper = clean.toUpperCase();
    const flag = String.fromCodePoint(
      ...[...upper].map((ch) => 127397 + ch.charCodeAt(0))
    );
    return { code: upper, flag };
  }
  return { code: clean.slice(0, 8).toUpperCase() || 'GL', flag: '🌍' };
}

function computeSmsOrderCostBreakdownKobo(input: {
  costCents: number;
  wholesaleKobo?: number;
  markupKobo?: number;
  defaultMarkupNgn: number;
}): { providerCostKobo: number; netProfitKobo: number } {
  const customerPaidKobo = Math.max(0, Math.round(input.costCents));
  if (customerPaidKobo <= 0) {
    return { providerCostKobo: 0, netProfitKobo: 0 };
  }
  if (typeof input.wholesaleKobo === 'number' && Number.isFinite(input.wholesaleKobo) && input.wholesaleKobo >= 0) {
    const providerCostKobo = Math.min(customerPaidKobo, Math.round(input.wholesaleKobo));
    return {
      providerCostKobo,
      netProfitKobo: Math.max(0, customerPaidKobo - providerCostKobo),
    };
  }
  if (typeof input.markupKobo === 'number' && Number.isFinite(input.markupKobo) && input.markupKobo >= 0) {
    const netProfitKobo = Math.min(customerPaidKobo, Math.round(input.markupKobo));
    return {
      providerCostKobo: Math.max(0, customerPaidKobo - netProfitKobo),
      netProfitKobo,
    };
  }
  const fallbackProfitKobo = Math.min(
    customerPaidKobo,
    Math.max(0, Math.round(input.defaultMarkupNgn * 100))
  );
  return {
    providerCostKobo: Math.max(0, customerPaidKobo - fallbackProfitKobo),
    netProfitKobo: fallbackProfitKobo,
  };
}

function computeServiceOrderCostBreakdownKobo(input: {
  title: string;
  serviceKind: string;
  costKobo: number;
  wholesaleKobo?: number;
}): { providerCostKobo: number; netProfitKobo: number } {
  const customerPaidKobo = Math.max(0, Math.round(input.costKobo));
  if (customerPaidKobo <= 0) {
    return { providerCostKobo: 0, netProfitKobo: 0 };
  }
  if (typeof input.wholesaleKobo === 'number' && Number.isFinite(input.wholesaleKobo) && input.wholesaleKobo >= 0) {
    const providerCostKobo = Math.min(customerPaidKobo, Math.round(input.wholesaleKobo));
    return {
      providerCostKobo,
      netProfitKobo: Math.max(0, customerPaidKobo - providerCostKobo),
    };
  }
  const lower = input.title.toLowerCase();
  let netProfitKobo = Math.round(customerPaidKobo * 0.04);
  if (lower.includes('airtime')) {
    netProfitKobo = Math.round(customerPaidKobo * 0.03);
  } else if (lower.includes('data') || lower.includes('gb') || lower.includes('mb')) {
    netProfitKobo = Math.round(customerPaidKobo * 0.06);
  } else if (
    lower.includes('electric') ||
    lower.includes('dstv') ||
    lower.includes('gotv') ||
    lower.includes('startimes') ||
    lower.includes('cable') ||
    lower.includes('bet')
  ) {
    netProfitKobo = Math.min(customerPaidKobo, 10_000);
  }
  netProfitKobo = Math.min(customerPaidKobo, Math.max(0, netProfitKobo));
  return {
    providerCostKobo: Math.max(0, customerPaidKobo - netProfitKobo),
    netProfitKobo,
  };
}

export interface OwnerProfitLedgerEntryAdmin {
  id: string;
  orderReferenceId: string;
  serviceName: string;
  serviceType: 'sms' | 'vtu' | 'service';
  countryCode: string;
  countryFlag: string;
  customerPaidKobo: number;
  providerCostKobo: number;
  netProfitKobo: number;
  recordedAt: string;
  provider: string;
}

export type OwnerPayoutStatusAdmin =
  | 'pending'
  | 'successful'
  | 'failed'
  | 'reversed'
  | 'recorded'
  | 'completed';

export interface OwnerPayoutRequestAdmin {
  id: string;
  reference: string;
  amountKobo: number;
  amountNgn: number;
  feeKobo?: number;
  bankName: string;
  bankCode?: string;
  accountNumber: string;
  accountName: string;
  note: string;
  status: OwnerPayoutStatusAdmin;
  provider?: 'paystack' | 'manual';
  transferCode?: string;
  recipientCode?: string;
  failureReason?: string | null;
  requestedByUid: string;
  requestedByEmail: string;
  createdAt: string;
  completedAt?: string | null;
}

export async function recordOwnerProfitEntryAdmin(input: {
  orderReferenceId: string;
  serviceName: string;
  serviceType: 'sms' | 'vtu' | 'service';
  countryCode: string;
  countryFlag: string;
  customerPaidKobo: number;
  providerCostKobo: number;
  netProfitKobo: number;
  userId?: string;
  provider?: string;
}): Promise<void> {
  if (!isAdminFirestoreConfigured()) return;
  const orderRefId = input.orderReferenceId.trim().slice(0, 128);
  if (!orderRefId || !/^[A-Za-z0-9_-]{3,128}$/.test(orderRefId)) return;

  const customerPaidKobo = Math.max(0, Math.round(input.customerPaidKobo));
  const providerCostKobo = Math.max(0, Math.min(customerPaidKobo, Math.round(input.providerCostKobo)));
  const netProfitKobo = Math.max(0, customerPaidKobo - providerCostKobo);

  const db = getAdminDb();
  const docRef = db.collection('owner_profit_ledger').doc(orderRefId);
  try {
    await docRef.create({
      orderReferenceId: orderRefId,
      serviceName: input.serviceName.trim().slice(0, 120) || 'Service Order',
      serviceType: input.serviceType,
      countryCode: input.countryCode.trim().slice(0, 12) || 'GL',
      countryFlag: input.countryFlag.trim().slice(0, 8) || '🌍',
      customerPaidKobo,
      providerCostKobo,
      netProfitKobo,
      userId: (input.userId || '').trim().slice(0, 128),
      provider: (input.provider || 'smspool').trim().slice(0, 48),
      status: 'SUCCESSFUL',
      recordedAt: FieldValue.serverTimestamp(),
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (err: unknown) {
    // Idempotent: ignore ALREADY_EXISTS (gRPC code 6) if this successful order was already recorded
    const code = (err as { code?: number | string })?.code;
    if (code === 6 || code === 'already-exists') {
      return;
    }
    throw err;
  }
}

export async function getOwnerProfitDashboardAdmin(): Promise<{
  summary: {
    todayProfitKobo: number;
    weekProfitKobo: number;
    allTimeProfitKobo: number;
    totalSuccessfulOrders: number;
    totalPayoutsKobo: number;
    availableProfitBalanceKobo: number;
  };
  ledger: OwnerProfitLedgerEntryAdmin[];
  payoutRequests: OwnerPayoutRequestAdmin[];
  incomingPayments: {
    totalCreditedKobo: number;
    todayCreditedKobo: number;
    paystackKobo: number;
    monnifyKobo: number;
    nowpaymentsKobo: number;
    recent: Array<{
      id: string;
      reference: string;
      email: string;
      providerLabel: string;
      amountKobo: number;
      createdAt: string;
    }>;
  };
}> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error('Firebase Admin credentials are not configured on the server.');
  }
  const db = getAdminDb();

  const [
    ledgerSnap,
    ordersSnap,
    serviceOrdersSnap,
    settingsSnap,
    payoutsSnap,
    paystackSnap,
    monnifySnap,
    cryptoSnap,
  ] = await Promise.all([
    db.collection('owner_profit_ledger').limit(500).get().catch(() => null),
    db.collectionGroup('orders').where('status', '==', 'completed').limit(500).get().catch(() => null),
    db.collection('serviceOrders').where('status', '==', 'completed').limit(500).get().catch(() => null),
    db.collection('settings').doc('pricing').get().catch(() => null),
    db.collection('owner_payout_requests').limit(100).get().catch(() => null),
    db.collection('paystackTransactions').limit(200).get().catch(() => null),
    db.collection('monnifyTransactions').limit(200).get().catch(() => null),
    db.collection('cryptoTransactions').limit(200).get().catch(() => null),
  ]);

  const defaultMarkupNgn = Number(settingsSnap?.data()?.markupNgn ?? 350);
  const safeDefaultMarkup = Number.isFinite(defaultMarkupNgn) ? defaultMarkupNgn : 350;

  // Map deduplicated by orderReferenceId — strictly SUCCESSFUL / completed orders ONLY
  const entriesByRef = new Map<string, OwnerProfitLedgerEntryAdmin>();

  if (ledgerSnap) {
    for (const docSnap of ledgerSnap.docs) {
      const d = docSnap.data() || {};
      const orderReferenceId = String(d.orderReferenceId || docSnap.id).trim();
      if (!orderReferenceId) continue;
      const customerPaidKobo = Math.max(0, Math.round(Number(d.customerPaidKobo ?? 0)));
      const providerCostKobo = Math.max(
        0,
        Math.min(customerPaidKobo, Math.round(Number(d.providerCostKobo ?? 0)))
      );
      const netProfitKobo = Math.max(0, customerPaidKobo - providerCostKobo);
      const rawType = String(d.serviceType || 'sms');
      const serviceType: 'sms' | 'vtu' | 'service' =
        rawType === 'vtu' || rawType === 'service' ? rawType : 'sms';
      entriesByRef.set(orderReferenceId, {
        id: docSnap.id,
        orderReferenceId,
        serviceName: String(d.serviceName || 'SMS Verification'),
        serviceType,
        countryCode: String(d.countryCode || 'GL'),
        countryFlag: String(d.countryFlag || '🌍'),
        customerPaidKobo,
        providerCostKobo,
        netProfitKobo,
        recordedAt: tsToIsoAdmin(d.recordedAt || d.createdAt),
        provider: String(d.provider || 'smspool'),
      });
    }
  }

  // Merge historical completed SMS orders that preceded owner_profit_ledger (strictly status === 'completed')
  if (ordersSnap) {
    for (const docSnap of ordersSnap.docs) {
      const d = docSnap.data() || {};
      if (String(d.status || '') !== 'completed') continue;
      const orderReferenceId = docSnap.id;
      if (entriesByRef.has(orderReferenceId)) continue;
      const customerPaidKobo = Math.max(0, Math.round(Number(d.costCents ?? 0)));
      if (customerPaidKobo <= 0) continue;
      const { providerCostKobo, netProfitKobo } = computeSmsOrderCostBreakdownKobo({
        costCents: customerPaidKobo,
        wholesaleKobo: typeof d.wholesaleKobo === 'number' ? d.wholesaleKobo : undefined,
        markupKobo: typeof d.markupKobo === 'number' ? d.markupKobo : undefined,
        defaultMarkupNgn: safeDefaultMarkup,
      });
      const { code: countryCode, flag: countryFlag } = resolveCountryMeta(String(d.region || ''));
      entriesByRef.set(orderReferenceId, {
        id: orderReferenceId,
        orderReferenceId,
        serviceName: String(d.platformName || 'SMS Verification'),
        serviceType: 'sms',
        countryCode,
        countryFlag,
        customerPaidKobo,
        providerCostKobo,
        netProfitKobo,
        recordedAt: tsToIsoAdmin(d.completedAt || d.createdAt),
        provider: 'smspool',
      });
    }
  }

  // Merge historical completed Clubkonnect/service orders (strictly status === 'completed')
  if (serviceOrdersSnap) {
    for (const docSnap of serviceOrdersSnap.docs) {
      const d = docSnap.data() || {};
      if (String(d.status || '') !== 'completed') continue;
      const orderReferenceId = String(d.orderId || docSnap.id).trim();
      if (!orderReferenceId || entriesByRef.has(orderReferenceId)) continue;
      const customerPaidKobo = Math.max(0, Math.round(Number(d.costKobo ?? 0)));
      if (customerPaidKobo <= 0) continue;
      const title = String(d.title || 'Utility Bill');
      const serviceKind = String(d.serviceKind || 'airtime-bills');
      const { providerCostKobo, netProfitKobo } = computeServiceOrderCostBreakdownKobo({
        title,
        serviceKind,
        costKobo: customerPaidKobo,
        wholesaleKobo: typeof d.wholesaleKobo === 'number' ? d.wholesaleKobo : undefined,
      });
      entriesByRef.set(orderReferenceId, {
        id: docSnap.id,
        orderReferenceId,
        serviceName: title,
        serviceType: serviceKind === 'airtime-bills' ? 'vtu' : 'service',
        countryCode: 'NG',
        countryFlag: '🇳🇬',
        customerPaidKobo,
        providerCostKobo,
        netProfitKobo,
        recordedAt: tsToIsoAdmin(d.completedAt || d.createdAt),
        provider: d.provider === 'social_gateway' ? 'Social Gateway' : String(d.provider || 'clubkonnect'),
      });
    }
  }

  const ledger = Array.from(entriesByRef.values()).sort(
    (a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime()
  );

  // Nigeria WAT (UTC+1) boundaries for accurate Today and This Week profit
  const WAT_OFFSET_MS = 60 * 60 * 1000;
  const nowWat = new Date(Date.now() + WAT_OFFSET_MS);
  const startOfTodayWatMs =
    Date.UTC(nowWat.getUTCFullYear(), nowWat.getUTCMonth(), nowWat.getUTCDate()) - WAT_OFFSET_MS;
  const dayOfWeek = nowWat.getUTCDay(); // 0=Sun..6=Sat
  const daysSinceMonday = (dayOfWeek + 6) % 7;
  const startOfWeekWatMs = startOfTodayWatMs - daysSinceMonday * 24 * 60 * 60 * 1000;

  let todayProfitKobo = 0;
  let weekProfitKobo = 0;
  let allTimeProfitKobo = 0;

  for (const row of ledger) {
    allTimeProfitKobo += row.netProfitKobo;
    const ms = new Date(row.recordedAt).getTime();
    if (Number.isFinite(ms)) {
      if (ms >= startOfTodayWatMs) todayProfitKobo += row.netProfitKobo;
      if (ms >= startOfWeekWatMs) weekProfitKobo += row.netProfitKobo;
    }
  }

  const payoutRequests: OwnerPayoutRequestAdmin[] = (payoutsSnap?.docs || [])
    .map((docSnap) => {
      const d = docSnap.data() || {};
      const amountKobo = Math.max(0, Math.round(Number(d.amountKobo ?? 0)));
      const feeKobo = Math.max(0, Math.round(Number(d.feeKobo ?? 0)));
      const rawStatus = String(d.status || 'recorded').toLowerCase();
      let status: OwnerPayoutStatusAdmin = 'recorded';
      if (
        rawStatus === 'pending' ||
        rawStatus === 'successful' ||
        rawStatus === 'failed' ||
        rawStatus === 'reversed' ||
        rawStatus === 'completed' ||
        rawStatus === 'recorded'
      ) {
        status = rawStatus;
      } else if (rawStatus === 'success') {
        status = 'successful';
      }
      return {
        id: docSnap.id,
        reference: String(d.reference || docSnap.id),
        amountKobo,
        amountNgn: Math.round(amountKobo / 100),
        feeKobo: feeKobo > 0 ? feeKobo : undefined,
        bankName: String(d.bankName || ''),
        bankCode: d.bankCode ? String(d.bankCode) : undefined,
        accountNumber: String(d.accountNumber || ''),
        accountName: String(d.accountName || ''),
        note: String(d.note || ''),
        status,
        provider: d.provider === 'paystack' ? ('paystack' as const) : ('manual' as const),
        transferCode: d.transferCode ? String(d.transferCode) : undefined,
        recipientCode: d.recipientCode ? String(d.recipientCode) : undefined,
        failureReason: typeof d.failureReason === 'string' && d.failureReason ? d.failureReason : null,
        requestedByUid: String(d.requestedByUid || ''),
        requestedByEmail: String(d.requestedByEmail || ''),
        createdAt: tsToIsoAdmin(d.createdAt),
        completedAt: d.completedAt ? tsToIsoAdmin(d.completedAt) : null,
      };
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  // Failed and reversed transfers do NOT deduct from the Owner's available balance
  const totalPayoutsKobo = payoutRequests.reduce(
    (sum, p) => (p.status === 'failed' || p.status === 'reversed' ? sum : sum + p.amountKobo),
    0
  );
  const availableProfitBalanceKobo = Math.max(0, allTimeProfitKobo - totalPayoutsKobo);

  let totalCreditedKobo = 0;
  let todayCreditedKobo = 0;
  let paystackKobo = 0;
  let monnifyKobo = 0;
  let nowpaymentsKobo = 0;
  const recentPayments: Array<{
    id: string;
    reference: string;
    email: string;
    providerLabel: string;
    amountKobo: number;
    createdAt: string;
  }> = [];

  const allPayments = mapPaymentsFromSnapshots(paystackSnap, monnifySnap, cryptoSnap);
  for (const payment of allPayments) {
    const status = String(payment.status || '').toLowerCase();
    if (status !== 'credited' && status !== 'success' && status !== 'completed') continue;
    const amountKobo = Math.max(0, Math.round(Number(payment.amountKobo ?? 0)));
    if (amountKobo <= 0) continue;

    let providerLabel = 'Paystack';
    if (payment.provider === 'monnify') {
      providerLabel = 'Monnify';
      monnifyKobo += amountKobo;
    } else if (payment.provider === 'nowpayments') {
      providerLabel = 'NOWPayments';
      nowpaymentsKobo += amountKobo;
    } else if (payment.provider === 'paystack_ghana_momo') {
      providerLabel = 'Paystack MoMo';
      paystackKobo += amountKobo;
    } else {
      paystackKobo += amountKobo;
    }

    totalCreditedKobo += amountKobo;
    const ms = new Date(payment.createdAt).getTime();
    if (Number.isFinite(ms) && ms >= startOfTodayWatMs) {
      todayCreditedKobo += amountKobo;
    }
    recentPayments.push({
      id: payment.id,
      reference: payment.reference,
      email: payment.email,
      providerLabel,
      amountKobo,
      createdAt: payment.createdAt,
    });
  }

  recentPayments.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return {
    summary: {
      todayProfitKobo,
      weekProfitKobo,
      allTimeProfitKobo,
      totalSuccessfulOrders: ledger.length,
      totalPayoutsKobo,
      availableProfitBalanceKobo,
    },
    ledger,
    payoutRequests,
    incomingPayments: {
      totalCreditedKobo,
      todayCreditedKobo,
      paystackKobo,
      monnifyKobo,
      nowpaymentsKobo,
      recent: recentPayments.slice(0, 20),
    },
  };
}

export async function createOwnerPayoutRequestAdmin(input: {
  amountNgn: number;
  bankName: string;
  accountNumber: string;
  accountName: string;
  note?: string;
  requestedByUid: string;
  requestedByEmail: string;
}): Promise<OwnerPayoutRequestAdmin> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error('Firebase Admin credentials are not configured on the server.');
  }
  const amountNgn = Math.round(Number(input.amountNgn));
  if (!Number.isFinite(amountNgn) || amountNgn < 100 || amountNgn > 100_000_000) {
    throw new Error('Enter a valid payout amount between ₦100 and ₦100,000,000.');
  }
  const bankName = input.bankName.trim().slice(0, 80);
  const accountNumber = input.accountNumber.replace(/\s+/g, '').slice(0, 24);
  const accountName = input.accountName.trim().slice(0, 100);
  const note = (input.note || '').trim().slice(0, 200);

  if (bankName.length < 2) {
    throw new Error('Bank name is required.');
  }
  if (!/^[0-9]{6,20}$/.test(accountNumber)) {
    throw new Error('Enter a valid numeric account number (6–20 digits).');
  }
  if (accountName.length < 2) {
    throw new Error('Account holder name is required.');
  }

  const amountKobo = amountNgn * 100;
  const id = makeAdminDocId('payout');
  const reference = `PAYOUT-${Date.now().toString(36).toUpperCase()}`;
  const db = getAdminDb();

  await db.collection('owner_payout_requests').doc(id).set({
    id,
    reference,
    amountKobo,
    amountNgn,
    bankName,
    accountNumber,
    accountName,
    note,
    status: 'recorded',
    requestedByUid: input.requestedByUid.trim().slice(0, 128),
    requestedByEmail: input.requestedByEmail.trim().toLowerCase().slice(0, 128),
    createdAt: FieldValue.serverTimestamp(),
  });

  await recordAdminActionLog({
    actorUid: input.requestedByUid,
    actorEmail: input.requestedByEmail,
    actorRole: 'owner',
    action: 'Owner Profit Payout Recorded',
    target: `${bankName} • ${accountNumber.slice(-4)}`,
    details: `Recorded payout of ₦${amountNgn.toLocaleString()} (${reference}) to ${accountName}`,
  }).catch(() => {});

  return {
    id,
    reference,
    amountKobo,
    amountNgn,
    bankName,
    accountNumber,
    accountName,
    note,
    status: 'recorded',
    provider: 'manual',
    requestedByUid: input.requestedByUid,
    requestedByEmail: input.requestedByEmail,
    createdAt: new Date().toISOString(),
  };
}

export async function recordOwnerPaystackPayoutAdmin(input: {
  reference: string;
  amountKobo: number;
  feeKobo: number;
  bankName: string;
  bankCode: string;
  accountNumber: string;
  accountName: string;
  transferCode: string;
  recipientCode: string;
  status: 'pending' | 'successful';
  note?: string;
  requestedByUid: string;
  requestedByEmail: string;
}): Promise<OwnerPayoutRequestAdmin> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error('Firebase Admin credentials are not configured on the server.');
  }
  const reference = input.reference.trim().slice(0, 128);
  const amountKobo = Math.max(0, Math.round(Number(input.amountKobo)));
  const amountNgn = Math.round(amountKobo / 100);
  const feeKobo = Math.max(0, Math.round(Number(input.feeKobo || 0)));
  const bankName = input.bankName.trim().slice(0, 80);
  const bankCode = input.bankCode.trim().slice(0, 16);
  const accountNumber = input.accountNumber.replace(/\D/g, '').slice(0, 16);
  const accountName = input.accountName.trim().slice(0, 100);
  const transferCode = input.transferCode.trim().slice(0, 80);
  const recipientCode = input.recipientCode.trim().slice(0, 80);
  const note = (input.note || 'Twele Owner Withdrawal').trim().slice(0, 200);
  const status: 'pending' | 'successful' = input.status === 'successful' ? 'successful' : 'pending';

  const db = getAdminDb();
  const docId = reference;
  const nowIso = new Date().toISOString();

  await db.collection('owner_payout_requests').doc(docId).set({
    id: docId,
    reference,
    amountKobo,
    amountNgn,
    feeKobo,
    bankName,
    bankCode,
    accountNumber,
    accountName,
    note,
    status,
    provider: 'paystack',
    transferCode,
    recipientCode,
    failureReason: null,
    requestedByUid: input.requestedByUid.trim().slice(0, 128),
    requestedByEmail: input.requestedByEmail.trim().toLowerCase().slice(0, 128),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    ...(status === 'successful' ? { completedAt: FieldValue.serverTimestamp() } : {}),
  });

  await recordAdminActionLog({
    actorUid: input.requestedByUid,
    actorEmail: input.requestedByEmail,
    actorRole: 'owner',
    action: 'Owner Bank Transfer Initiated (Paystack)',
    target: `${bankName} • ****${accountNumber.slice(-4)}`,
    details: `Initiated ₦${amountNgn.toLocaleString()} transfer (${reference}, status: ${status.toUpperCase()}) to ${accountName}`,
  }).catch(() => {});

  return {
    id: docId,
    reference,
    amountKobo,
    amountNgn,
    feeKobo,
    bankName,
    bankCode,
    accountNumber,
    accountName,
    note,
    status,
    provider: 'paystack',
    transferCode,
    recipientCode,
    failureReason: null,
    requestedByUid: input.requestedByUid,
    requestedByEmail: input.requestedByEmail,
    createdAt: nowIso,
    completedAt: status === 'successful' ? nowIso : null,
  };
}

export async function updateOwnerPayoutStatusByReferenceAdmin(input: {
  reference?: string;
  transferCode?: string;
  status: 'successful' | 'failed' | 'reversed';
  failureReason?: string;
}): Promise<{
  updated: boolean;
  id?: string;
  previousStatus?: string;
  status: 'successful' | 'failed' | 'reversed';
}> {
  if (!isAdminFirestoreConfigured()) {
    return { updated: false, status: input.status };
  }
  const db = getAdminDb();
  const col = db.collection('owner_payout_requests');
  const cleanRef = String(input.reference || '').trim().slice(0, 128);
  const cleanTransferCode = String(input.transferCode || '').trim().slice(0, 80);

  let targetRef: FirebaseFirestore.DocumentReference | null = null;
  let existingData: FirebaseFirestore.DocumentData | undefined;

  if (cleanRef && /^[a-zA-Z0-9._-]{4,128}$/.test(cleanRef)) {
    const directSnap = await col.doc(cleanRef).get();
    if (directSnap.exists) {
      targetRef = directSnap.ref;
      existingData = directSnap.data();
    } else {
      const byRefSnap = await col.where('reference', '==', cleanRef).limit(1).get();
      if (!byRefSnap.empty) {
        targetRef = byRefSnap.docs[0].ref;
        existingData = byRefSnap.docs[0].data();
      }
    }
  }

  if (!targetRef && cleanTransferCode) {
    const byCodeSnap = await col.where('transferCode', '==', cleanTransferCode).limit(1).get();
    if (!byCodeSnap.empty) {
      targetRef = byCodeSnap.docs[0].ref;
      existingData = byCodeSnap.docs[0].data();
    }
  }

  if (!targetRef || !existingData) {
    return { updated: false, status: input.status };
  }

  const previousStatus = String(existingData.status || 'pending').toLowerCase();
  const reason = (input.failureReason || '').trim().slice(0, 240);

  const patch: Record<string, unknown> = {
    status: input.status,
    updatedAt: FieldValue.serverTimestamp(),
  };
  if (input.status === 'successful') {
    patch.completedAt = FieldValue.serverTimestamp();
    patch.failureReason = null;
  } else {
    patch.failureReason =
      reason ||
      (input.status === 'reversed'
        ? 'Transfer reversed by Paystack; funds returned to owner balance.'
        : 'Transfer failed on Paystack; funds returned to owner balance.');
  }

  await targetRef.set(patch, { merge: true });

  await recordAdminActionLog({
    actorUid: 'system-paystack-webhook',
    actorEmail: 'paystack-webhook@twelesms.internal',
    actorRole: 'owner',
    action: `Owner Bank Transfer ${input.status.toUpperCase()}`,
    target: `${String(existingData.bankName || 'Bank')} • ****${String(existingData.accountNumber || '').slice(-4)}`,
    details: `Paystack transfer ${String(existingData.reference || targetRef.id)} updated from ${previousStatus.toUpperCase()} to ${input.status.toUpperCase()}${reason ? ` (${reason})` : ''}`,
  }).catch(() => {});

  return {
    updated: true,
    id: targetRef.id,
    previousStatus,
    status: input.status,
  };
}

// ============================================================================
// Customer Reward Tiers (Server-Side Silent Spend Tracking & Atomic Claims)
// ============================================================================

async function loadUserCompletedSpendAndClaimsAdmin(uid: string): Promise<{
  completedSpendKobo: number;
  claimedRecords: ClaimedTierRecord[];
}> {
  const db = getAdminDb();
  const userRef = db.collection('users').doc(uid);

  const [virtualOrdersSnap, serviceOrdersSnap, claimsSnap] = await Promise.all([
    userRef.collection('orders').get(),
    db.collection('serviceOrders').where('userId', '==', uid).get(),
    db.collection('rewardTierClaims').where('userId', '==', uid).get(),
  ]);

  const virtualOrders = virtualOrdersSnap.docs.map((docSnap) => docSnap.data() || {});
  const serviceOrders = serviceOrdersSnap.docs.map((docSnap) => docSnap.data() || {});
  const completedSpendKobo = computeCompletedSpendKobo(virtualOrders, serviceOrders);

  const claimedRecords: ClaimedTierRecord[] = [];
  for (const docSnap of claimsSnap.docs) {
    const d = docSnap.data() || {};
    if (isRewardTierId(d.tierId)) {
      claimedRecords.push({
        tierId: d.tierId,
        claimedAt: tsToIsoAdmin(d.claimedAt || d.createdAt),
        rewardNaira: typeof d.rewardNaira === 'number' ? d.rewardNaira : null,
      });
    }
  }

  return { completedSpendKobo, claimedRecords };
}

/**
 * Returns ONLY sanitized reward tier progress (no raw Naira spend or target amounts).
 */
export async function getUserRewardTierSummaryAdmin(
  uid: string
): Promise<SanitizedRewardTierSummary> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const cleanUid = uid.trim();
  const { completedSpendKobo, claimedRecords } =
    await loadUserCompletedSpendAndClaimsAdmin(cleanUid);
  return computeTierProgressState(completedSpendKobo, claimedRecords);
}

export type ClaimRewardTierAdminResult =
  | {
      outcome: 'claimed';
      tier: RewardTierDefinition;
      previousBalanceKobo: number;
      newBalanceKobo: number;
      tierState: SanitizedRewardTierSummary;
    }
  | {
      outcome: 'already_claimed' | 'locked' | 'all_claimed' | 'invalid_tier';
      tier?: RewardTierDefinition;
      tierState: SanitizedRewardTierSummary;
    };

/**
 * Atomically verifies completed spend, guarantees one-time idempotent claim per
 * (uid, tierId) inside a Firestore transaction, and credits non-withdrawable bonus
 * funds directly into `users/{uid}.balanceCents`.
 */
export async function claimUserRewardTierAtomicallyAdmin(
  uid: string,
  requestedTierId?: string
): Promise<ClaimRewardTierAdminResult> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const cleanUid = uid.trim();
  const db = getAdminDb();

  const { completedSpendKobo, claimedRecords } =
    await loadUserCompletedSpendAndClaimsAdmin(cleanUid);
  const claimedSet = new Set<string>(claimedRecords.map((r) => r.tierId));

  const eligibility = evaluateTierClaimEligibility(
    completedSpendKobo,
    claimedSet,
    requestedTierId
  );

  if (!eligibility.eligible) {
    return {
      outcome: eligibility.reason,
      tier: eligibility.tier,
      tierState: computeTierProgressState(completedSpendKobo, claimedRecords),
    };
  }

  const targetTier = eligibility.tier;
  const claimDocId = `${cleanUid}_${targetTier.id}`;
  const userRef = db.collection('users').doc(cleanUid);
  const claimRef = db.collection('rewardTierClaims').doc(claimDocId);

  const txResult = await db.runTransaction(async (tx) => {
    const [userSnap, claimSnap] = await Promise.all([
      tx.get(userRef),
      tx.get(claimRef),
    ]);

    // Race-condition safeguard: deterministic doc ID guarantees single-claim idempotency
    if (claimSnap.exists) {
      return { outcome: 'already_claimed' as const };
    }

    if (!userSnap.exists) {
      throw new Error('User wallet profile not found.');
    }

    const previousBalanceKobo = Math.max(0, Math.round(Number(userSnap.data()?.balanceCents ?? 0)));
    const newBalanceKobo = previousBalanceKobo + targetTier.rewardKobo;

    tx.set(claimRef, {
      claimId: claimDocId,
      userId: cleanUid,
      tierId: targetTier.id as RewardTierId,
      tierNumber: targetTier.tierNumber,
      tierName: targetTier.tierName,
      rewardKobo: targetTier.rewardKobo,
      rewardNaira: targetTier.rewardNaira,
      nonWithdrawable: true,
      spendOnly: true,
      status: 'claimed',
      claimedAt: FieldValue.serverTimestamp(),
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.update(userRef, {
      balanceCents: FieldValue.increment(targetTier.rewardKobo),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return {
      outcome: 'claimed' as const,
      previousBalanceKobo,
      newBalanceKobo,
    };
  });

  if (txResult.outcome === 'already_claimed') {
    const updatedRecords: ClaimedTierRecord[] = claimedSet.has(targetTier.id)
      ? claimedRecords
      : [
          ...claimedRecords,
          {
            tierId: targetTier.id,
            claimedAt: new Date().toISOString(),
            rewardNaira: targetTier.rewardNaira,
          },
        ];
    return {
      outcome: 'already_claimed',
      tier: targetTier,
      tierState: computeTierProgressState(completedSpendKobo, updatedRecords),
    };
  }

  const nextClaimedRecords: ClaimedTierRecord[] = [
    ...claimedRecords,
    {
      tierId: targetTier.id,
      claimedAt: new Date().toISOString(),
      rewardNaira: targetTier.rewardNaira,
    },
  ];

  return {
    outcome: 'claimed',
    tier: targetTier,
    previousBalanceKobo: txResult.previousBalanceKobo,
    newBalanceKobo: txResult.newBalanceKobo,
    tierState: computeTierProgressState(completedSpendKobo, nextClaimedRecords),
  };
}

