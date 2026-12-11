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
