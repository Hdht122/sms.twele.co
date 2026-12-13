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
  if (snap.empty) {
    return null;
  }
  const docSnap = snap.docs[0];
  const data = docSnap.data() || {};
  return {
    uid: String(data.uid || docSnap.id),
    email: String(data.email || cleanEmail).toLowerCase(),
  };
}

export async function savePlatformPricingAdmin(
  ownerUid: string,
  settings: {
    exchangeRateNgn: number;
    markupNgn: number;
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
    status: 'active' | 'completed' | 'refunded';
    createdAt: string;
  }>;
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
    bankName: 'Wema Bank' | 'Moniepoint';
    smsProvider: '5sim' | 'sms-activate' | 'daisysms' | 'smspool';
    updatedBy?: string;
    updatedAt?: string;
  } | null;
}

export async function getAdminOverviewData(isOwner: boolean): Promise<AdminOverviewPayload> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }

  const db = getAdminDb();

  const [usersSnap, ordersSnap, ticketsSnap, adminsSnap, invitesSnap, pricingSnap] =
    await Promise.all([
      db.collection('users').limit(500).get(),
      db.collectionGroup('orders').limit(500).get(),
      db.collectionGroup('tickets').limit(500).get(),
      isOwner ? db.collection('admins').limit(100).get() : Promise.resolve(null),
      isOwner ? db.collection('staffInvites').limit(100).get() : Promise.resolve(null),
      isOwner ? db.collection('settings').doc('pricing').get() : Promise.resolve(null),
    ]);

  const userDirectory: AdminOverviewPayload['userDirectory'] = {};
  const mappedUsers: AdminOverviewPayload['users'] = [];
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

    if (isOwner) {
      totalWalletKobo += balanceCents;
      mappedUsers.push({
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

  mappedUsers.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  let totalRevenueKobo = 0;
  let activeOrders = 0;
  let completedOrders = 0;
  let refundedOrders = 0;

  const orders: AdminOverviewPayload['orders'] = ordersSnap.docs
    .map((docSnap) => {
      const data = docSnap.data() || {};
      const parentUserId = docSnap.ref.parent.parent?.id || '';
      const ownerId = String(data.ownerId || parentUserId);
      const rawStatus = String(data.status || 'active');
      const status: 'active' | 'completed' | 'refunded' =
        rawStatus === 'completed' || rawStatus === 'refunded' ? rawStatus : 'active';
      const costCents = Math.max(0, Number(data.costCents ?? 0) || 0);

      if (status === 'active') activeOrders += 1;
      else if (status === 'completed') completedOrders += 1;
      else if (status === 'refunded') refundedOrders += 1;

      if (isOwner && status !== 'refunded') {
        totalRevenueKobo += costCents;
      }

      return {
        id: docSnap.id,
        ownerId,
        channelId: String(data.channelId || ''),
        platformName: String(data.platformName || ''),
        region: String(data.region || ''),
        address: String(data.address || ''),
        rentalMode:
          data.rentalMode === 'rental_30d' ? ('rental_30d' as const) : ('one_time' as const),
        // Never expose financial cost amounts to Staff
        costCents: isOwner ? costCents : 0,
        status,
        createdAt: tsToIsoAdmin(data.createdAt),
      };
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  let openTickets = 0;
  let wholesaleTickets = 0;

  const tickets: AdminOverviewPayload['tickets'] = ticketsSnap.docs
    .map((docSnap) => {
      const data = docSnap.data() || {};
      const parentUserId = docSnap.ref.parent.parent?.id || '';
      const ownerId = String(data.ownerId || parentUserId);
      const status: 'open' | 'in_review' | 'resolved' =
        data.status === 'resolved' || data.status === 'in_review' ? data.status : 'open';
      const ticketType: 'complaint' | 'wholesale' =
        data.ticketType === 'wholesale' ? 'wholesale' : 'complaint';

      if (status !== 'resolved') {
        openTickets += 1;
        if (ticketType === 'wholesale') {
          wholesaleTickets += 1;
        }
      }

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
        createdAt: tsToIsoAdmin(data.createdAt),
      };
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
      totalTickets: exactTicketsCount,
      openTickets,
      wholesaleTickets,
    },
    users: isOwner ? mappedUsers : [],
    userDirectory,
    orders,
    tickets,
    admins: isOwner ? admins : [],
    staffInvites: isOwner ? staffInvites : [],
    platformSettings,
  };
}

export async function updateSupportTicketAdmin(input: {
  ownerId: string;
  ticketId: string;
  status: 'open' | 'in_review' | 'resolved';
  adminReply: string;
}): Promise<void> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const db = getAdminDb();
  const ref = db.collection('users').doc(input.ownerId).collection('tickets').doc(input.ticketId);
  const trimmedReply = input.adminReply.trim().slice(0, 2000);
  await ref.update({
    status: input.status,
    adminReply: trimmedReply || null,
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
  channel: string;
  paidAt: string | null;
  customerEmail: string;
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

  return db.runTransaction(async (tx) => {
    const txSnap = await tx.get(txDocRef);
    if (!txSnap.exists) {
      return { status: 'not_found', reference: input.reference };
    }

    const txData = txSnap.data() || {};
    const currentStatus = String(txData.status || '');
    const userId = String(txData.userId || '').trim();
    const expectedCurrency = String(txData.currency || 'NGN').toUpperCase();
    const expectedAmount = Number(txData.amount);

    if (currentStatus === 'success') {
      return {
        status: 'already_credited',
        reference: input.reference,
        userId,
      };
    }

    if (currentStatus !== 'pending') {
      return {
        status: 'invalid_state',
        reference: input.reference,
        currentStatus,
      };
    }

    const expectedSubunit = Math.round(expectedAmount * 100);
    const paidMajor = input.verifiedAmountSubunit / 100;

    if (
      input.verifiedCurrency.toUpperCase() !== expectedCurrency ||
      !Number.isFinite(expectedAmount) ||
      expectedAmount <= 0 ||
      input.verifiedAmountSubunit !== expectedSubunit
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

    const creditNaira =
      expectedCurrency === 'NGN'
        ? expectedAmount
        : Number(txData.creditAmountNaira ?? 0);
    const creditKobo = Math.round(creditNaira * 100);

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
      paidAmountSubunit: expectedSubunit,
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
    provider: 'nowpayments',
    status: 'pending',
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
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
}> {
  if (!isAdminFirestoreConfigured()) {
    return { exchangeRateNgn: 1650, markupNgn: 350 };
  }
  try {
    const db = getAdminDb();
    const snap = await db.collection('settings').doc('pricing').get();
    const data = snap.data();
    const exchangeRateNgn =
      typeof data?.exchangeRateNgn === 'number' && data.exchangeRateNgn >= 100
        ? data.exchangeRateNgn
        : 1650;
    const markupNgn =
      typeof data?.markupNgn === 'number' && data.markupNgn >= 0 ? data.markupNgn : 350;
    return { exchangeRateNgn, markupNgn };
  } catch {
    return { exchangeRateNgn: 1650, markupNgn: 350 };
  }
}

export interface ServiceOrderHoldInput {
  orderId: string;
  userId: string;
  provider: 'vtpass' | 'reloadly';
  serviceKind: 'airtime-bills' | 'game-topup' | 'gift-card';
  title: string;
  targetLabel: string;
  costKobo: number;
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

    tx.set(orderRef, {
      orderId: input.orderId,
      userId: input.userId,
      provider: input.provider,
      serviceKind: input.serviceKind,
      title: input.title.slice(0, 140),
      targetLabel: input.targetLabel.slice(0, 160),
      costKobo,
      status: 'processing',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return { previousBalanceKobo, newBalanceKobo };
  });
}

export async function completeServiceOrder(input: {
  orderId: string;
  providerRef: string;
  fulfillmentLabel: string;
  fulfillmentCode: string;
}): Promise<void> {
  if (!isAdminFirestoreConfigured()) return;
  const db = getAdminDb();
  await db
    .collection('serviceOrders')
    .doc(input.orderId)
    .update({
      status: 'completed',
      providerRef: input.providerRef.slice(0, 128),
      fulfillmentLabel: input.fulfillmentLabel.slice(0, 80),
      fulfillmentCode: input.fulfillmentCode.slice(0, 240),
      completedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
}

export async function refundFailedServiceOrder(input: {
  orderId: string;
  userId: string;
  reason: string;
}): Promise<{ refunded: boolean }> {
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

    return { refunded: true };
  });
}

