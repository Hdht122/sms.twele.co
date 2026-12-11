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

export async function verifyAdminIdToken(
  idToken: string
): Promise<{ uid: string; email: string; name: string } | null> {
  try {
    const decoded = await getAdminAuth().verifyIdToken(idToken);
    if (!decoded.uid) return null;
    return {
      uid: decoded.uid,
      email: typeof decoded.email === 'string' ? decoded.email : '',
      name: typeof decoded.name === 'string' ? decoded.name : '',
    };
  } catch {
    return null;
  }
}

export interface WalletCreditInput {
  transactionId: string;
  txRef: string;
  flwRef: string;
  uid: string;
  amountNaira: number;
  amountKobo: number;
  currency: string;
  customerEmail: string;
  source: 'webhook' | 'callback';
}

export interface WalletCreditResult {
  credited: boolean;
  alreadyProcessed: boolean;
  uid: string;
  amountNaira: number;
  amountKobo: number;
  newBalanceKobo?: number;
}

export async function creditUserWalletIdempotently(
  input: WalletCreditInput
): Promise<WalletCreditResult> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }

  const db = getAdminDb();
  const txDocId = `flw_${input.transactionId}`;
  const refDocId = crypto.createHash('sha256').update(input.txRef).digest('hex');

  const txDocRef = db.collection('walletTransactions').doc(txDocId);
  const refDocRef = db.collection('walletTxRefs').doc(refDocId);
  const userRef = db.collection('users').doc(input.uid);

  return db.runTransaction(async (tx) => {
    const [existingTxSnap, existingRefSnap, userSnap] = await Promise.all([
      tx.get(txDocRef),
      tx.get(refDocRef),
      tx.get(userRef),
    ]);

    if (existingTxSnap.exists || existingRefSnap.exists) {
      const currentBalance = userSnap.exists ? Number(userSnap.data()?.balanceCents ?? 0) : undefined;
      return {
        credited: false,
        alreadyProcessed: true,
        uid: input.uid,
        amountNaira: input.amountNaira,
        amountKobo: input.amountKobo,
        newBalanceKobo: currentBalance,
      };
    }

    if (!userSnap.exists) {
      throw new Error(`Target user profile (${input.uid}) does not exist in Firestore.`);
    }

    const previousBalance = Number(userSnap.data()?.balanceCents ?? 0);
    const nextBalance = previousBalance + input.amountKobo;

    tx.set(txDocRef, {
      transactionId: input.transactionId,
      txRef: input.txRef,
      flwRef: input.flwRef,
      uid: input.uid,
      amountNaira: input.amountNaira,
      amountKobo: input.amountKobo,
      currency: input.currency,
      customerEmail: input.customerEmail,
      provider: 'flutterwave',
      source: input.source,
      status: 'credited',
      createdAt: FieldValue.serverTimestamp(),
    });

    tx.set(refDocRef, {
      transactionId: input.transactionId,
      txRef: input.txRef,
      uid: input.uid,
      amountKobo: input.amountKobo,
      createdAt: FieldValue.serverTimestamp(),
    });

    tx.update(userRef, {
      balanceCents: FieldValue.increment(input.amountKobo),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return {
      credited: true,
      alreadyProcessed: false,
      uid: input.uid,
      amountNaira: input.amountNaira,
      amountKobo: input.amountKobo,
      newBalanceKobo: nextBalance,
    };
  });
}

export interface PendingPaystackTxInput {
  userId: string;
  email: string;
  amount: number; // Naira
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

  const db = getAdminDb();
  const txRef = db.collection('paystackTransactions').doc(input.reference);
  await txRef.set({
    userId: input.userId,
    email: input.email,
    amount: input.amount,
    amountKobo: Math.round(input.amount * 100),
    reference: input.reference,
    currency: 'NGN',
    provider: 'paystack',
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
  verifiedAmountKobo: number;
  verifiedAmountNaira: number;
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
      expectedNaira: number;
      paidNaira: number;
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
    const expectedNaira = Number(txData.amount);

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

    const expectedKobo = Math.round(expectedNaira * 100);
    const paidNaira = input.verifiedAmountKobo / 100;

    if (
      !Number.isFinite(expectedNaira) ||
      expectedNaira <= 0 ||
      paidNaira !== expectedNaira ||
      input.verifiedAmountKobo !== expectedKobo
    ) {
      tx.update(txDocRef, {
        status: 'amount_mismatch',
        paidAmountNaira: paidNaira,
        paidAmountKobo: input.verifiedAmountKobo,
        paystackTransactionId: input.paystackTransactionId,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return {
        status: 'amount_mismatch',
        reference: input.reference,
        expectedNaira,
        paidNaira,
      };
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
    const newBalanceKobo = previousBalanceKobo + expectedKobo;

    tx.update(txDocRef, {
      status: 'success',
      paystackTransactionId: input.paystackTransactionId,
      paidAmountNaira: paidNaira,
      paidAmountKobo: expectedKobo,
      channel: input.channel,
      paidAt: input.paidAt,
      customerEmail: input.customerEmail,
      creditedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.update(userRef, {
      balanceCents: FieldValue.increment(expectedKobo),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return {
      status: 'credited',
      reference: input.reference,
      userId,
      amountNaira: expectedNaira,
      amountKobo: expectedKobo,
      newBalanceKobo,
    };
  });
}
