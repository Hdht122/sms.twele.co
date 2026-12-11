import crypto from 'node:crypto';

const FLW_API_BASE = 'https://api.flutterwave.com/v3';
const TX_REF_PREFIX = 'twelesms-';
const SAFE_UID_PATTERN = /^[a-zA-Z0-9_-]{4,128}$/;
const SAFE_TX_ID_PATTERN = /^\d{1,30}$/;

export interface FlutterwaveConfigStatus {
  configured: boolean;
  hasPublicKey: boolean;
  hasSecretKey: boolean;
  hasSecretHash: boolean;
}

export interface InitiateDepositInput {
  uid: string;
  email: string;
  name: string;
  amountNaira: number;
  redirectUrl: string;
}

export interface InitiateDepositResult {
  link: string;
  txRef: string;
  amountNaira: number;
}

export interface VerifiedFlutterwavePayment {
  transactionId: string;
  txRef: string;
  flwRef: string;
  uid: string;
  amountNaira: number;
  amountKobo: number;
  currency: string;
  customerEmail: string;
}

export function getFlutterwaveConfigStatus(): FlutterwaveConfigStatus {
  const hasPublicKey = Boolean((process.env.FLW_PUBLIC_KEY || '').trim());
  const hasSecretKey = Boolean((process.env.FLW_SECRET_KEY || '').trim());
  const hasSecretHash = Boolean((process.env.FLW_SECRET_HASH || '').trim());
  return {
    configured: hasSecretKey && hasSecretHash,
    hasPublicKey,
    hasSecretKey,
    hasSecretHash,
  };
}

export function verifyFlutterwaveWebhookHash(receivedHash: string | undefined): boolean {
  const expectedHash = (process.env.FLW_SECRET_HASH || '').trim();
  const actualHash = (receivedHash || '').trim();
  if (!expectedHash || !actualHash) {
    return false;
  }

  const expectedBuf = Buffer.from(expectedHash, 'utf8');
  const actualBuf = Buffer.from(actualHash, 'utf8');
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function buildTweleTxRef(uid: string): string {
  const safeUid = uid.trim();
  if (!SAFE_UID_PATTERN.test(safeUid)) {
    throw new Error('Invalid user identifier for payment reference.');
  }
  const suffix = crypto.randomBytes(4).toString('hex');
  return `${TX_REF_PREFIX}${safeUid}-${Date.now()}-${suffix}`;
}

export function isTweleTxRef(txRef: string): boolean {
  return typeof txRef === 'string' && txRef.startsWith(TX_REF_PREFIX);
}

export function extractUidFromTxRef(txRef: string): string | null {
  if (!isTweleTxRef(txRef)) return null;
  const remainder = txRef.slice(TX_REF_PREFIX.length);
  // Format: <uid>-<13-digit-timestamp> or <uid>-<13-digit-timestamp>-<8-hex-chars>
  const match = remainder.match(/^([a-zA-Z0-9_-]{4,128})-(\d{10,16})(?:-[a-f0-9]{4,16})?$/);
  if (!match) return null;
  return match[1];
}

export async function initiateFlutterwavePayment(
  input: InitiateDepositInput
): Promise<InitiateDepositResult> {
  const secretKey = (process.env.FLW_SECRET_KEY || '').trim();
  if (!secretKey) {
    throw new Error('Flutterwave secret key (FLW_SECRET_KEY) is not configured on the server.');
  }

  const amountNaira = Math.round(Number(input.amountNaira));
  if (!Number.isFinite(amountNaira) || amountNaira < 100 || amountNaira > 500_000) {
    throw new Error('Deposit amount must be between ₦100 and ₦500,000.');
  }

  const txRef = buildTweleTxRef(input.uid);

  const response = await fetch(`${FLW_API_BASE}/payments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      tx_ref: txRef,
      amount: amountNaira,
      currency: 'NGN',
      redirect_url: input.redirectUrl,
      customer: {
        email: input.email || `${input.uid}@sms.twele.co`,
        name: input.name || 'Twele SMS User',
      },
      meta: {
        userId: input.uid,
        service: 'twelesms',
      },
      customizations: {
        title: 'Twele SMS Wallet Deposit',
        description: `Wallet top-up of ₦${amountNaira.toLocaleString('en-NG')}`,
      },
    }),
    signal: AbortSignal.timeout(15_000),
  });

  const payload = (await response.json().catch(() => null)) as {
    status?: string;
    message?: string;
    data?: { link?: string };
  } | null;

  if (!response.ok || payload?.status !== 'success' || !payload.data?.link) {
    throw new Error(payload?.message || 'Unable to generate Flutterwave payment link right now.');
  }

  let parsedLink: URL;
  try {
    parsedLink = new URL(payload.data.link);
  } catch {
    throw new Error('Received an invalid payment link from Flutterwave.');
  }

  if (parsedLink.protocol !== 'https:') {
    throw new Error('Payment link must use HTTPS.');
  }

  return {
    link: parsedLink.toString(),
    txRef,
    amountNaira,
  };
}

export async function verifyFlutterwaveTransaction(
  rawTransactionId: string | number
): Promise<VerifiedFlutterwavePayment | null> {
  const secretKey = (process.env.FLW_SECRET_KEY || '').trim();
  if (!secretKey) {
    throw new Error('Flutterwave secret key (FLW_SECRET_KEY) is not configured on the server.');
  }

  const transactionId = String(rawTransactionId ?? '').trim();
  if (!SAFE_TX_ID_PATTERN.test(transactionId)) {
    throw new Error('Invalid Flutterwave transaction ID.');
  }

  const response = await fetch(
    `${FLW_API_BASE}/transactions/${encodeURIComponent(transactionId)}/verify`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(15_000),
    }
  );

  const payload = (await response.json().catch(() => null)) as {
    status?: string;
    message?: string;
    data?: {
      id?: number | string;
      tx_ref?: string;
      flw_ref?: string;
      status?: string;
      currency?: string;
      amount?: number | string;
      charged_amount?: number | string;
      customer?: { email?: string };
      meta?: { userId?: string };
    };
  } | null;

  if (!response.ok || payload?.status !== 'success' || !payload.data) {
    throw new Error(payload?.message || 'Flutterwave transaction verification failed.');
  }

  const data = payload.data;
  const txRef = String(data.tx_ref || '').trim();

  // Ignore payments belonging to other services on the same Flutterwave account
  if (!isTweleTxRef(txRef)) {
    return null;
  }

  if (String(data.status || '').toLowerCase() !== 'successful') {
    throw new Error(`Payment is not successful (status: ${String(data.status || 'unknown')}).`);
  }

  const currency = String(data.currency || '').toUpperCase();
  if (currency !== 'NGN') {
    throw new Error(`Unsupported payment currency: ${currency || 'unknown'}.`);
  }

  const amountNaira = Number(data.amount);
  const chargedAmount = Number(data.charged_amount ?? data.amount);
  if (
    !Number.isFinite(amountNaira) ||
    amountNaira < 100 ||
    amountNaira > 5_000_000 ||
    !Number.isFinite(chargedAmount) ||
    chargedAmount < amountNaira
  ) {
    throw new Error('Verified payment amount is invalid or incomplete.');
  }

  const uidFromRef = extractUidFromTxRef(txRef);
  const uidFromMeta =
    typeof data.meta?.userId === 'string' && SAFE_UID_PATTERN.test(data.meta.userId.trim())
      ? data.meta.userId.trim()
      : null;

  if (!uidFromRef) {
    throw new Error('Unable to identify user from payment tx_ref.');
  }
  if (uidFromMeta && uidFromMeta !== uidFromRef) {
    throw new Error('Payment metadata user mismatch.');
  }

  return {
    transactionId: String(data.id ?? transactionId),
    txRef,
    flwRef: String(data.flw_ref || ''),
    uid: uidFromRef,
    amountNaira,
    amountKobo: Math.round(amountNaira * 100),
    currency,
    customerEmail: String(data.customer?.email || ''),
  };
}
