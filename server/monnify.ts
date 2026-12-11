import crypto from 'node:crypto';

const DEFAULT_MONNIFY_BASE_URL = 'https://api.monnify.com';
const MONIEPOINT_BANK_CODE = '50515';
const ACCOUNT_REF_PREFIX = 'twelesms-moniepoint-';
const SAFE_TX_REF_PATTERN = /^[a-zA-Z0-9|._-]{4,160}$/;
const SAFE_ID_NUMBER_PATTERN = /^\d{11}$/;

let cachedAccessToken: { token: string; expiresAtMs: number } | null = null;

export interface MonnifyConfigStatus {
  configured: boolean;
  hasApiKey: boolean;
  hasSecretKey: boolean;
  hasContractCode: boolean;
}

export interface CreateMoniepointAccountInput {
  userId: string;
  customerName: string;
  customerEmail: string;
  idType: 'nin' | 'bvn';
  idNumber: string;
}

export interface MoniepointVirtualAccount {
  userId: string;
  accountReference: string;
  accountNumber: string;
  accountName: string;
  bankName: string;
  bankCode: string;
  provider: 'monnify';
}

export interface VerifiedMonnifyTransaction {
  transactionReference: string;
  paymentReference: string;
  accountReference: string;
  paymentStatus: string;
  currencyCode: string;
  amountPaidNaira: number;
  amountPaidKobo: number;
  paidOn: string | null;
  customerEmail: string;
}

function getMonnifyBaseUrl(): string {
  const configured = (process.env.MONNIFY_BASE_URL || '').trim().replace(/\/+$/, '');
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:' && parsed.hostname.endsWith('monnify.com')) {
        return parsed.origin;
      }
    } catch {
      // Fallback to default production URL
    }
  }
  return DEFAULT_MONNIFY_BASE_URL;
}

export function getMonnifyConfigStatus(): MonnifyConfigStatus {
  const hasApiKey = Boolean((process.env.MONNIFY_API_KEY || '').trim());
  const hasSecretKey = Boolean((process.env.MONNIFY_SECRET_KEY || '').trim());
  const hasContractCode = Boolean((process.env.MONNIFY_CONTRACT_CODE || '').trim());
  return {
    configured: hasApiKey && hasSecretKey && hasContractCode,
    hasApiKey,
    hasSecretKey,
    hasContractCode,
  };
}

export function buildMoniepointAccountReference(userId: string): string {
  return `${ACCOUNT_REF_PREFIX}${userId.trim()}`;
}

export function isTweleMoniepointAccountRef(accountRef: string): boolean {
  return typeof accountRef === 'string' && accountRef.startsWith(ACCOUNT_REF_PREFIX);
}

export function isValidMonnifyTransactionRef(ref: string): boolean {
  return SAFE_TX_REF_PATTERN.test(ref);
}

export function verifyMonnifyWebhookSignature(
  rawBody: Buffer | undefined,
  signatureHeader: string | undefined
): boolean {
  const secretKey = (process.env.MONNIFY_SECRET_KEY || '').trim();
  const receivedSig = (signatureHeader || '').trim().toLowerCase();

  if (!secretKey || !rawBody || rawBody.length === 0 || !receivedSig) {
    return false;
  }

  const expectedSig = crypto
    .createHmac('sha512', secretKey)
    .update(rawBody)
    .digest('hex')
    .toLowerCase();

  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  const receivedBuf = Buffer.from(receivedSig, 'utf8');
  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

async function getMonnifyAccessToken(): Promise<string> {
  if (cachedAccessToken && cachedAccessToken.expiresAtMs > Date.now() + 60_000) {
    return cachedAccessToken.token;
  }

  const apiKey = (process.env.MONNIFY_API_KEY || '').trim();
  const secretKey = (process.env.MONNIFY_SECRET_KEY || '').trim();
  if (!apiKey || !secretKey) {
    throw new Error(
      'Monnify credentials (MONNIFY_API_KEY and MONNIFY_SECRET_KEY) are not configured on the server.'
    );
  }

  const basicAuth = Buffer.from(`${apiKey}:${secretKey}`, 'utf8').toString('base64');
  const response = await fetch(`${getMonnifyBaseUrl()}/api/v1/auth/login`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basicAuth}`,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(15_000),
  });

  const payload = (await response.json().catch(() => null)) as {
    requestSuccessful?: boolean;
    responseMessage?: string;
    responseBody?: {
      accessToken?: string;
      expiresIn?: number;
    };
  } | null;

  if (!response.ok || !payload?.requestSuccessful || !payload.responseBody?.accessToken) {
    throw new Error(payload?.responseMessage || 'Unable to authenticate with Monnify right now.');
  }

  const expiresInSec = Number(payload.responseBody.expiresIn || 3000);
  cachedAccessToken = {
    token: payload.responseBody.accessToken,
    expiresAtMs: Date.now() + Math.max(300, expiresInSec) * 1000,
  };
  return cachedAccessToken.token;
}

export async function createMoniepointReservedAccount(
  input: CreateMoniepointAccountInput
): Promise<MoniepointVirtualAccount> {
  const contractCode = (process.env.MONNIFY_CONTRACT_CODE || '').trim();
  if (!contractCode) {
    throw new Error('MONNIFY_CONTRACT_CODE is not configured on the server.');
  }

  const cleanId = input.idNumber.replace(/\s+/g, '');
  if (!SAFE_ID_NUMBER_PATTERN.test(cleanId)) {
    throw new Error('Please enter a valid 11-digit NIN or BVN.');
  }

  const cleanName = input.customerName.trim().slice(0, 80);
  if (cleanName.length < 2) {
    throw new Error('Please enter your full name to generate your Moniepoint account.');
  }

  const accountReference = buildMoniepointAccountReference(input.userId);
  const accessToken = await getMonnifyAccessToken();

  const body: Record<string, unknown> = {
    accountReference,
    accountName: cleanName,
    currencyCode: 'NGN',
    contractCode,
    customerEmail: input.customerEmail,
    customerName: cleanName,
    getAllAvailableBanks: false,
    preferredBanks: [MONIEPOINT_BANK_CODE],
  };

  if (input.idType === 'bvn') {
    body.bvn = cleanId;
  } else {
    body.nin = cleanId;
  }

  const response = await fetch(`${getMonnifyBaseUrl()}/api/v2/bank-transfer/reserved-accounts`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });

  const payload = (await response.json().catch(() => null)) as {
    requestSuccessful?: boolean;
    responseMessage?: string;
    responseBody?: {
      accountReference?: string;
      accountName?: string;
      accounts?: Array<{
        bankCode?: string;
        bankName?: string;
        accountNumber?: string;
        accountName?: string;
      }>;
    };
  } | null;

  if (!response.ok || !payload?.requestSuccessful || !payload.responseBody) {
    throw new Error(
      payload?.responseMessage || 'Unable to generate your Moniepoint virtual account right now.'
    );
  }

  const accounts = Array.isArray(payload.responseBody.accounts)
    ? payload.responseBody.accounts
    : [];
  const chosen =
    accounts.find((a) => String(a.bankCode || '').trim() === MONIEPOINT_BANK_CODE) || accounts[0];

  if (!chosen?.accountNumber) {
    throw new Error('Monnify did not return a Moniepoint account number.');
  }

  return {
    userId: input.userId,
    accountReference: String(payload.responseBody.accountReference || accountReference),
    accountNumber: String(chosen.accountNumber).trim(),
    accountName: String(chosen.accountName || payload.responseBody.accountName || cleanName).trim(),
    bankName: String(chosen.bankName || 'Moniepoint Microfinance Bank').trim(),
    bankCode: String(chosen.bankCode || MONIEPOINT_BANK_CODE).trim(),
    provider: 'monnify',
  };
}

export async function verifyMonnifyTransaction(
  rawTransactionReference: string
): Promise<VerifiedMonnifyTransaction> {
  const transactionReference = String(rawTransactionReference || '').trim();
  if (!isValidMonnifyTransactionRef(transactionReference)) {
    throw new Error('Invalid Monnify transaction reference.');
  }

  const accessToken = await getMonnifyAccessToken();
  const response = await fetch(
    `${getMonnifyBaseUrl()}/api/v2/transactions/${encodeURIComponent(transactionReference)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(15_000),
    }
  );

  const payload = (await response.json().catch(() => null)) as {
    requestSuccessful?: boolean;
    responseMessage?: string;
    responseBody?: {
      transactionReference?: string;
      paymentReference?: string;
      amountPaid?: number | string;
      totalPayable?: number | string;
      currencyCode?: string;
      paymentStatus?: string;
      paidOn?: string | null;
      customer?: { email?: string };
      product?: { type?: string; reference?: string };
    };
  } | null;

  if (!response.ok || !payload?.requestSuccessful || !payload.responseBody) {
    throw new Error(payload?.responseMessage || 'Monnify transaction verification failed.');
  }

  const data = payload.responseBody;
  const paymentStatus = String(data.paymentStatus || '').toUpperCase();
  if (paymentStatus !== 'PAID') {
    throw new Error(`Monnify transaction status is "${paymentStatus || 'unknown'}", expected "PAID".`);
  }

  const currencyCode = String(data.currencyCode || '').toUpperCase();
  if (currencyCode !== 'NGN') {
    throw new Error(`Unsupported Monnify currency: ${currencyCode || 'unknown'}.`);
  }

  const amountPaidNaira = Number(data.amountPaid);
  if (!Number.isFinite(amountPaidNaira) || amountPaidNaira <= 0) {
    throw new Error('Monnify returned an invalid paid amount.');
  }

  const accountReference = String(data.product?.reference || '').trim();

  return {
    transactionReference: String(data.transactionReference || transactionReference),
    paymentReference: String(data.paymentReference || ''),
    accountReference,
    paymentStatus,
    currencyCode,
    amountPaidNaira,
    amountPaidKobo: Math.round(amountPaidNaira * 100),
    paidOn: typeof data.paidOn === 'string' ? data.paidOn : null,
    customerEmail: String(data.customer?.email || ''),
  };
}
