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

