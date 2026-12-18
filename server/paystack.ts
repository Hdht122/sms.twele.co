import crypto from 'node:crypto';

const PAYSTACK_API_BASE = 'https://api.paystack.co';
const PAYSTACK_REF_PREFIX = 'twelesms-psk-';
const PAYSTACK_MOMO_REF_PREFIX = 'twelesms-momo-';
const SAFE_REF_PATTERN = /^[a-zA-Z0-9._-]{6,128}$/;

export const PAYSTACK_MIN_DEPOSIT_NAIRA = 100;
export const PAYSTACK_MAX_DEPOSIT_NAIRA = 500_000;
export const PAYSTACK_GH_MIN_GHS = 10;
export const PAYSTACK_GH_MAX_GHS = 5_000;

export interface PaystackConfigStatus {
  configured: boolean;
  hasSecretKey: boolean;
  hasPublicKey: boolean;
  ghsToNgnRate: number;
}

export type PaystackChannel =
  | 'card'
  | 'bank'
  | 'ussd'
  | 'qr'
  | 'mobile_money'
  | 'bank_transfer'
  | 'eft';

export interface PaystackInitializeInput {
  email: string;
  amountNaira: number;
  reference: string;
  userId: string;
  callbackUrl: string;
  channels?: PaystackChannel[];
}

export interface PaystackDirectBankTransferResult {
  reference: string;
  amountNaira: number;
  amountKobo: number;
  bankName: string;
  accountNumber: string;
  accountName: string;
  expiresAt: string | null;
  displayText: string | null;
}

export interface PaystackGhanaMomoInput {
  email: string;
  amountGhs: number;
  reference: string;
  userId: string;
  callbackUrl: string;
}

export interface PaystackInitializeResult {
  authorization_url: string;
  access_code: string;
  reference: string;
  amountNaira: number;
  amountKobo: number;
}

export interface PaystackGhanaMomoResult {
  authorization_url: string;
  access_code: string;
  reference: string;
  amountGhs: number;
  amountPesewas: number;
}

export interface VerifiedPaystackTransaction {
  id: string;
  reference: string;
  status: string;
  currency: string;
  amountSubunit: number; // kobo for NGN, pesewas for GHS
  amountMajor: number; // Naira for NGN, Cedis for GHS
  requestedAmountSubunit: number | null; // original pre-fee subunit when Paystack returns requested_amount
  channel: string;
  paidAt: string | null;
  customerEmail: string;
  metadataUserId: string | null;
}

export function getGhsToNgnRate(): number {
  const raw = Number(process.env.GHS_TO_NGN_RATE || 110);
  if (Number.isFinite(raw) && raw >= 20 && raw <= 2_000) {
    return raw;
  }
  return 110;
}

export function getPaystackConfigStatus(): PaystackConfigStatus {
  const hasSecretKey = Boolean((process.env.PAYSTACK_SECRET_KEY || '').trim());
  const hasPublicKey = Boolean((process.env.PAYSTACK_PUBLIC_KEY || '').trim());
  return {
    configured: hasSecretKey,
    hasSecretKey,
    hasPublicKey,
    ghsToNgnRate: getGhsToNgnRate(),
  };
}

export function buildPaystackReference(): string {
  return `${PAYSTACK_REF_PREFIX}${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
}

export function buildPaystackMomoReference(): string {
  return `${PAYSTACK_MOMO_REF_PREFIX}${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
}

export function isGhanaMomoReference(reference: string): boolean {
  return typeof reference === 'string' && reference.startsWith(PAYSTACK_MOMO_REF_PREFIX);
}

export function isValidPaystackReference(reference: string): boolean {
  return SAFE_REF_PATTERN.test(reference);
}

function getSecretKeysForVerification(): string[] {
  const keys: string[] = [];
  const primary = (process.env.PAYSTACK_SECRET_KEY || '').trim();
  const ghana = (process.env.PAYSTACK_GH_SECRET_KEY || '').trim();
  if (primary) keys.push(primary);
  if (ghana && ghana !== primary) keys.push(ghana);
  return keys;
}

function getSecretKeyForReference(reference: string): string {
  if (isGhanaMomoReference(reference)) {
    const ghKey = (process.env.PAYSTACK_GH_SECRET_KEY || '').trim();
    if (ghKey) return ghKey;
  }
  return (process.env.PAYSTACK_SECRET_KEY || '').trim();
}

export function verifyPaystackSignature(
  rawBody: Buffer | undefined,
  signatureHeader: string | undefined
): boolean {
  const receivedSig = (signatureHeader || '').trim().toLowerCase();
  const keys = getSecretKeysForVerification();

  if (keys.length === 0 || !rawBody || rawBody.length === 0 || !receivedSig) {
    return false;
  }

  const receivedBuf = Buffer.from(receivedSig, 'utf8');

  for (const secretKey of keys) {
    const expectedSig = crypto
      .createHmac('sha512', secretKey)
      .update(rawBody)
      .digest('hex')
      .toLowerCase();
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (expectedBuf.length === receivedBuf.length && crypto.timingSafeEqual(expectedBuf, receivedBuf)) {
      return true;
    }
  }

  return false;
}

export async function initializePaystackTransaction(
  input: PaystackInitializeInput
): Promise<PaystackInitializeResult> {
  const secretKey = (process.env.PAYSTACK_SECRET_KEY || '').trim();
  if (!secretKey) {
    throw new Error('Paystack secret key (PAYSTACK_SECRET_KEY) is not configured on the server.');
  }

  const amountNaira = Math.round(Number(input.amountNaira));
  if (
    !Number.isFinite(amountNaira) ||
    amountNaira < PAYSTACK_MIN_DEPOSIT_NAIRA ||
    amountNaira > PAYSTACK_MAX_DEPOSIT_NAIRA
  ) {
    throw new Error(
      `Deposit amount must be between ₦${PAYSTACK_MIN_DEPOSIT_NAIRA.toLocaleString('en-NG')} and ₦${PAYSTACK_MAX_DEPOSIT_NAIRA.toLocaleString('en-NG')}.`
    );
  }

  const amountKobo = amountNaira * 100;

  const payloadBody: Record<string, unknown> = {
    email: input.email,
    amount: amountKobo,
    currency: 'NGN',
    reference: input.reference,
    callback_url: input.callbackUrl,
    metadata: {
      userId: input.userId,
      reference: input.reference,
      service: 'twelesms',
    },
  };
  if (Array.isArray(input.channels) && input.channels.length > 0) {
    payloadBody.channels = input.channels;
  }

  const response = await fetch(`${PAYSTACK_API_BASE}/transaction/initialize`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payloadBody),
    signal: AbortSignal.timeout(15_000),
  });

  const payload = (await response.json().catch(() => null)) as {
    status?: boolean;
    message?: string;
    data?: {
      authorization_url?: string;
      access_code?: string;
      reference?: string;
    };
  } | null;

  if (!response.ok || payload?.status !== true || !payload.data?.authorization_url) {
    throw new Error(payload?.message || 'Unable to initialize Paystack transaction right now.');
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(payload.data.authorization_url);
  } catch {
    throw new Error('Received an invalid authorization_url from Paystack.');
  }

  if (parsedUrl.protocol !== 'https:') {
    throw new Error('Paystack authorization_url must use HTTPS.');
  }

  return {
    authorization_url: parsedUrl.toString(),
    access_code: String(payload.data.access_code || ''),
    reference: String(payload.data.reference || input.reference),
    amountNaira,
    amountKobo,
  };
}

export async function initializePaystackDirectBankTransfer(input: {
  email: string;
  amountNaira: number;
  reference: string;
  userId: string;
}): Promise<PaystackDirectBankTransferResult> {
  const secretKey = (process.env.PAYSTACK_SECRET_KEY || '').trim();
  if (!secretKey) {
    throw new Error('Paystack secret key (PAYSTACK_SECRET_KEY) is not configured on the server.');
  }

  const amountNaira = Math.round(Number(input.amountNaira));
  if (
    !Number.isFinite(amountNaira) ||
    amountNaira < PAYSTACK_MIN_DEPOSIT_NAIRA ||
    amountNaira > PAYSTACK_MAX_DEPOSIT_NAIRA
  ) {
    throw new Error(
      `Deposit amount must be between ₦${PAYSTACK_MIN_DEPOSIT_NAIRA.toLocaleString('en-NG')} and ₦${PAYSTACK_MAX_DEPOSIT_NAIRA.toLocaleString('en-NG')}.`
    );
  }

  const amountKobo = amountNaira * 100;
  const accountExpiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

  const response = await fetch(`${PAYSTACK_API_BASE}/charge`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: input.email,
      amount: amountKobo,
      currency: 'NGN',
      reference: input.reference,
      bank_transfer: {
        account_expires_at: accountExpiresAt,
      },
      metadata: {
        userId: input.userId,
        reference: input.reference,
        service: 'twelesms',
        channel: 'bank_transfer',
      },
    }),
    signal: AbortSignal.timeout(15_000),
  });

  const payload = (await response.json().catch(() => null)) as {
    status?: boolean;
    message?: string;
    data?: {
      reference?: string;
      status?: string;
      display_text?: string;
      account_name?: string;
      account_number?: string;
      bank?: { name?: string; id?: number; slug?: string };
      account_expiration?: string;
    };
  } | null;

  const accountNumber = String(payload?.data?.account_number || '').trim();
  if (!response.ok || payload?.status !== true || !accountNumber) {
    throw new Error(
      payload?.message || 'Direct bank transfer account could not be generated right now.'
    );
  }

  const bankName = String(payload.data?.bank?.name || 'Wema Bank').trim() || 'Wema Bank';
  const rawAccountName = String(payload.data?.account_name || '').trim();
  const accountName = rawAccountName || 'Paystack - Twele SMS';

  return {
    reference: String(payload.data?.reference || input.reference),
    amountNaira,
    amountKobo,
    bankName,
    accountNumber,
    accountName,
    expiresAt:
      typeof payload.data?.account_expiration === 'string'
        ? payload.data.account_expiration
        : accountExpiresAt,
    displayText:
      typeof payload.data?.display_text === 'string' ? payload.data.display_text : null,
  };
}

export async function initializePaystackGhanaMomo(
  input: PaystackGhanaMomoInput
): Promise<PaystackGhanaMomoResult> {
  const secretKey =
    (process.env.PAYSTACK_GH_SECRET_KEY || '').trim() ||
    (process.env.PAYSTACK_SECRET_KEY || '').trim();
  if (!secretKey) {
    throw new Error(
      'Paystack secret key (PAYSTACK_GH_SECRET_KEY or PAYSTACK_SECRET_KEY) is not configured on the server.'
    );
  }

  const amountGhs = Math.round(Number(input.amountGhs) * 100) / 100;
  if (
    !Number.isFinite(amountGhs) ||
    amountGhs < PAYSTACK_GH_MIN_GHS ||
    amountGhs > PAYSTACK_GH_MAX_GHS
  ) {
    throw new Error(
      `Mobile Money deposit must be between GH₵${PAYSTACK_GH_MIN_GHS} and GH₵${PAYSTACK_GH_MAX_GHS.toLocaleString('en-GH')}.`
    );
  }

  const amountPesewas = Math.round(amountGhs * 100);

  const response = await fetch(`${PAYSTACK_API_BASE}/transaction/initialize`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: input.email,
      amount: amountPesewas,
      currency: 'GHS',
      channels: ['mobile_money'],
      reference: input.reference,
      callback_url: input.callbackUrl,
      metadata: {
        userId: input.userId,
        reference: input.reference,
        service: 'twelesms',
        method: 'ghana_mobile_money',
      },
    }),
    signal: AbortSignal.timeout(15_000),
  });

  const payload = (await response.json().catch(() => null)) as {
    status?: boolean;
    message?: string;
    data?: {
      authorization_url?: string;
      access_code?: string;
      reference?: string;
    };
  } | null;

  if (!response.ok || payload?.status !== true || !payload.data?.authorization_url) {
    throw new Error(
      payload?.message || 'Unable to start Ghana Mobile Money checkout right now.'
    );
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(payload.data.authorization_url);
  } catch {
    throw new Error('Received an invalid Mobile Money checkout URL.');
  }

  if (parsedUrl.protocol !== 'https:') {
    throw new Error('Mobile Money checkout URL must use HTTPS.');
  }

  return {
    authorization_url: parsedUrl.toString(),
    access_code: String(payload.data.access_code || ''),
    reference: String(payload.data.reference || input.reference),
    amountGhs,
    amountPesewas,
  };
}

export async function verifyPaystackTransaction(
  rawReference: string
): Promise<VerifiedPaystackTransaction> {
  const reference = String(rawReference || '').trim();
  if (!isValidPaystackReference(reference)) {
    throw new Error('Invalid Paystack transaction reference.');
  }

  const secretKey = getSecretKeyForReference(reference);
  if (!secretKey) {
    throw new Error('Paystack secret key is not configured on the server.');
  }

  const response = await fetch(
    `${PAYSTACK_API_BASE}/transaction/verify/${encodeURIComponent(reference)}`,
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
    status?: boolean;
    message?: string;
    data?: {
      id?: number | string;
      reference?: string;
      status?: string;
      currency?: string;
      amount?: number | string;
      requested_amount?: number | string | null;
      channel?: string;
      paid_at?: string | null;
      customer?: { email?: string };
      metadata?: { userId?: string } | string | null;
    };
  } | null;

  if (!response.ok || payload?.status !== true || !payload.data) {
    throw new Error(payload?.message || 'Paystack transaction verification failed.');
  }

  const data = payload.data;
  const status = String(data.status || '').toLowerCase();
  if (status !== 'success') {
    throw new Error(`Paystack transaction status is "${status || 'unknown'}", expected "success".`);
  }

  const currency = String(data.currency || '').toUpperCase();
  if (currency !== 'NGN' && currency !== 'GHS') {
    throw new Error(`Unsupported Paystack currency: ${currency || 'unknown'}.`);
  }

  const amountSubunit = Number(data.amount);
  if (!Number.isFinite(amountSubunit) || amountSubunit <= 0) {
    throw new Error('Paystack returned an invalid transaction amount.');
  }

  const rawRequested = Number(data.requested_amount);
  const requestedAmountSubunit =
    Number.isFinite(rawRequested) && rawRequested > 0 ? Math.round(rawRequested) : null;
  const rawMetaUserId =
    data.metadata && typeof data.metadata === 'object' && typeof data.metadata.userId === 'string'
      ? data.metadata.userId.trim()
      : '';

  return {
    id: String(data.id ?? ''),
    reference: String(data.reference || reference),
    status,
    currency,
    amountSubunit: Math.round(amountSubunit),
    amountMajor: Math.round(amountSubunit) / 100,
    requestedAmountSubunit,
    channel: String(data.channel || ''),
    paidAt: typeof data.paid_at === 'string' ? data.paid_at : null,
    customerEmail: String(data.customer?.email || ''),
    metadataUserId: rawMetaUserId || null,
  };
}

export async function checkPaystackTransactionStatus(rawReference: string): Promise<
  | { verified: true; transaction: VerifiedPaystackTransaction }
  | { verified: false; status: string; gatewayResponse: string }
> {
  const reference = String(rawReference || '').trim();
  if (!isValidPaystackReference(reference)) {
    throw new Error('Invalid Paystack transaction reference.');
  }

  const secretKey = getSecretKeyForReference(reference);
  if (!secretKey) {
    throw new Error('Paystack secret key is not configured on the server.');
  }

  const response = await fetch(
    `${PAYSTACK_API_BASE}/transaction/verify/${encodeURIComponent(reference)}`,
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
    status?: boolean;
    message?: string;
    data?: {
      id?: number | string;
      reference?: string;
      status?: string;
      gateway_response?: string;
      currency?: string;
      amount?: number | string;
      requested_amount?: number | string | null;
      channel?: string;
      paid_at?: string | null;
      customer?: { email?: string };
      metadata?: { userId?: string } | string | null;
    };
  } | null;

  if (!response.ok || payload?.status !== true || !payload.data) {
    return {
      verified: false,
      status: 'pending',
      gatewayResponse: payload?.message || 'Transfer not confirmed yet.',
    };
  }

  const data = payload.data;
  const status = String(data.status || 'pending').toLowerCase();
  if (status !== 'success') {
    return {
      verified: false,
      status,
      gatewayResponse: String(data.gateway_response || payload.message || 'Pending bank confirmation'),
    };
  }

  const currency = String(data.currency || '').toUpperCase();
  const amountSubunit = Number(data.amount);
  if ((currency !== 'NGN' && currency !== 'GHS') || !Number.isFinite(amountSubunit) || amountSubunit <= 0) {
    throw new Error('Paystack returned an invalid transaction response.');
  }

  const rawRequested = Number(data.requested_amount);
  const requestedAmountSubunit =
    Number.isFinite(rawRequested) && rawRequested > 0 ? Math.round(rawRequested) : null;
  const rawMetaUserId =
    data.metadata && typeof data.metadata === 'object' && typeof data.metadata.userId === 'string'
      ? data.metadata.userId.trim()
      : '';

  return {
    verified: true,
    transaction: {
      id: String(data.id ?? ''),
      reference: String(data.reference || reference),
      status,
      currency,
      amountSubunit: Math.round(amountSubunit),
      amountMajor: Math.round(amountSubunit) / 100,
      requestedAmountSubunit,
      channel: String(data.channel || ''),
      paidAt: typeof data.paid_at === 'string' ? data.paid_at : null,
      customerEmail: String(data.customer?.email || ''),
      metadataUserId: rawMetaUserId || null,
    },
  };
}

// ============================================================================
// Paystack Transfers API (Owner-Only Bank Withdrawals)
// ============================================================================

export interface PaystackBank {
  name: string;
  code: string;
  slug: string;
  type?: string;
}

export interface ResolvedBankAccount {
  accountNumber: string;
  accountName: string;
  bankCode: string;
  bankId?: number;
}

export interface PaystackTransferRecipientResult {
  recipientCode: string;
  name: string;
  accountNumber: string;
  bankCode: string;
  bankName: string;
  currency: string;
}

export interface PaystackTransferInitResult {
  transferCode: string;
  reference: string;
  status: string;
  amountKobo: number;
  transferId: string;
  message: string;
}

export const OWNER_PAYOUT_MIN_NGN = 100;
export const OWNER_PAYOUT_MAX_NGN = 50_000_000;

export const FALLBACK_NIGERIAN_BANKS: PaystackBank[] = [
  { name: 'Access Bank', code: '044', slug: 'access-bank', type: 'nuban' },
  { name: 'Access Bank (Diamond)', code: '063', slug: 'access-bank-diamond', type: 'nuban' },
  { name: 'Carbon', code: '565', slug: 'carbon', type: 'nuban' },
  { name: 'Citibank Nigeria', code: '023', slug: 'citibank-nigeria', type: 'nuban' },
  { name: 'Ecobank Nigeria', code: '050', slug: 'ecobank-nigeria', type: 'nuban' },
  { name: 'Eyowo', code: '50126', slug: 'eyowo', type: 'nuban' },
  { name: 'Fidelity Bank', code: '070', slug: 'fidelity-bank', type: 'nuban' },
  { name: 'First Bank of Nigeria', code: '011', slug: 'first-bank-of-nigeria', type: 'nuban' },
  { name: 'First City Monument Bank (FCMB)', code: '214', slug: 'first-city-monument-bank', type: 'nuban' },
  { name: 'Globus Bank', code: '00103', slug: 'globus-bank', type: 'nuban' },
  { name: 'Guaranty Trust Bank (GTBank)', code: '058', slug: 'guaranty-trust-bank', type: 'nuban' },
  { name: 'Jaiz Bank', code: '301', slug: 'jaiz-bank', type: 'nuban' },
  { name: 'Keystone Bank', code: '082', slug: 'keystone-bank', type: 'nuban' },
  { name: 'Kuda Bank', code: '50211', slug: 'kuda-bank', type: 'nuban' },
  { name: 'Lotus Bank', code: '303', slug: 'lotus-bank', type: 'nuban' },
  { name: 'Moniepoint MFB', code: '50515', slug: 'moniepoint-mfb-ng', type: 'nuban' },
  { name: 'OPay Digital Services Limited (OPay)', code: '999992', slug: 'paycom', type: 'nuban' },
  { name: 'PalmPay', code: '999991', slug: 'palmpay', type: 'nuban' },
  { name: 'Parallex Bank', code: '104', slug: 'parallex-bank', type: 'nuban' },
  { name: 'Polaris Bank', code: '076', slug: 'polaris-bank', type: 'nuban' },
  { name: 'Providus Bank', code: '101', slug: 'providus-bank', type: 'nuban' },
  { name: 'Rubies MFB', code: '125', slug: 'rubies-mfb', type: 'nuban' },
  { name: 'Sparkle Microfinance Bank', code: '51310', slug: 'sparkle-microfinance-bank', type: 'nuban' },
  { name: 'Stanbic IBTC Bank', code: '221', slug: 'stanbic-ibtc-bank', type: 'nuban' },
  { name: 'Standard Chartered Bank', code: '068', slug: 'standard-chartered-bank', type: 'nuban' },
  { name: 'Sterling Bank', code: '232', slug: 'sterling-bank', type: 'nuban' },
  { name: 'Suntrust Bank', code: '100', slug: 'suntrust-bank', type: 'nuban' },
  { name: 'TAJ Bank', code: '302', slug: 'taj-bank', type: 'nuban' },
  { name: 'Titan Bank', code: '102', slug: 'titan-bank', type: 'nuban' },
  { name: 'Union Bank of Nigeria', code: '032', slug: 'union-bank-of-nigeria', type: 'nuban' },
  { name: 'United Bank For Africa (UBA)', code: '033', slug: 'united-bank-for-africa', type: 'nuban' },
  { name: 'Unity Bank', code: '215', slug: 'unity-bank', type: 'nuban' },
  { name: 'VFD Microfinance Bank', code: '566', slug: 'vfd', type: 'nuban' },
  { name: 'Wema Bank', code: '035', slug: 'wema-bank', type: 'nuban' },
  { name: 'Zenith Bank', code: '057', slug: 'zenith-bank', type: 'nuban' },
];

let cachedNigerianBanks: PaystackBank[] | null = null;
let cachedNigerianBanksAt = 0;
const NIGERIAN_BANKS_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

/**
 * Standard Paystack Nigeria NUBAN transfer fee schedule (in kobo):
 * - <= ₦5,000: ₦10 (1,000 kobo)
 * - ₦5,001 to ₦50,000: ₦25 (2,500 kobo)
 * - > ₦50,000: ₦50 (5,000 kobo)
 */
export function computePaystackTransferFeeKobo(amountNgn: number): number {
  const naira = Math.max(0, Math.round(Number(amountNgn) || 0));
  if (naira <= 0) return 0;
  if (naira <= 5_000) return 1_000;
  if (naira <= 50_000) return 2_500;
  return 5_000;
}

export function buildOwnerPayoutReference(): string {
  const randomSuffix = crypto.randomBytes(5).toString('hex');
  return `twelesms-payout-${Date.now()}-${randomSuffix}`;
}

export async function listPaystackNigerianBanks(
  forceRefresh = false
): Promise<{ banks: PaystackBank[]; source: 'paystack' | 'fallback' }> {
  if (
    !forceRefresh &&
    cachedNigerianBanks &&
    Date.now() - cachedNigerianBanksAt < NIGERIAN_BANKS_CACHE_TTL_MS
  ) {
    return { banks: cachedNigerianBanks, source: 'paystack' };
  }

  const secretKey = (process.env.PAYSTACK_SECRET_KEY || '').trim();
  if (!secretKey) {
    return { banks: FALLBACK_NIGERIAN_BANKS, source: 'fallback' };
  }

  try {
    const response = await fetch(
      `${PAYSTACK_API_BASE}/bank?country=nigeria&use_cursor=false&perPage=100`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(12_000),
      }
    );

    const payload = (await response.json().catch(() => null)) as {
      status?: boolean;
      message?: string;
      data?: Array<{
        name?: string;
        code?: string;
        slug?: string;
        type?: string;
        active?: boolean;
        currency?: string;
      }>;
    } | null;

    if (!response.ok || payload?.status !== true || !Array.isArray(payload.data)) {
      return { banks: FALLBACK_NIGERIAN_BANKS, source: 'fallback' };
    }

    const byCode = new Map<string, PaystackBank>();
    for (const item of payload.data) {
      const name = String(item?.name || '').trim();
      const code = String(item?.code || '').trim();
      const currency = String(item?.currency || 'NGN').toUpperCase();
      if (!name || !code || item?.active === false || (currency && currency !== 'NGN')) {
        continue;
      }
      if (!byCode.has(code)) {
        byCode.set(code, {
          name,
          code,
          slug: String(item?.slug || name.toLowerCase().replace(/[^a-z0-9]+/g, '-')),
          type: String(item?.type || 'nuban'),
        });
      }
    }

    // Ensure major MFBs / fintechs (OPay, PalmPay, Moniepoint, Kuda) are always present
    for (const fb of FALLBACK_NIGERIAN_BANKS) {
      if (!byCode.has(fb.code)) {
        byCode.set(fb.code, fb);
      }
    }

    const sorted = Array.from(byCode.values()).sort((a, b) => a.name.localeCompare(b.name));
    if (sorted.length === 0) {
      return { banks: FALLBACK_NIGERIAN_BANKS, source: 'fallback' };
    }

    cachedNigerianBanks = sorted;
    cachedNigerianBanksAt = Date.now();
    return { banks: sorted, source: 'paystack' };
  } catch {
    return { banks: FALLBACK_NIGERIAN_BANKS, source: 'fallback' };
  }
}

export async function resolvePaystackBankAccount(input: {
  accountNumber: string;
  bankCode: string;
}): Promise<ResolvedBankAccount> {
  const accountNumber = String(input.accountNumber || '').replace(/\D/g, '');
  const bankCode = String(input.bankCode || '').trim();

  if (!/^\d{10}$/.test(accountNumber)) {
    throw new Error('Enter a valid 10-digit Nigerian account number.');
  }
  if (!/^[a-zA-Z0-9_-]{2,16}$/.test(bankCode)) {
    throw new Error('Select a valid Nigerian bank.');
  }

  const secretKey = (process.env.PAYSTACK_SECRET_KEY || '').trim();
  if (!secretKey) {
    throw new Error('Paystack secret key is not configured on the server.');
  }

  const response = await fetch(
    `${PAYSTACK_API_BASE}/bank/resolve?account_number=${encodeURIComponent(
      accountNumber
    )}&bank_code=${encodeURIComponent(bankCode)}`,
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
    status?: boolean;
    message?: string;
    data?: {
      account_number?: string;
      account_name?: string;
      bank_id?: number;
    };
  } | null;

  if (!response.ok || payload?.status !== true || !payload.data?.account_name) {
    throw new Error(
      payload?.message ||
        'Could not verify this account number with the selected bank. Please check and try again.'
    );
  }

  return {
    accountNumber: String(payload.data.account_number || accountNumber),
    accountName: String(payload.data.account_name).trim(),
    bankCode,
    bankId: typeof payload.data.bank_id === 'number' ? payload.data.bank_id : undefined,
  };
}

export async function createPaystackTransferRecipient(input: {
  name: string;
  accountNumber: string;
  bankCode: string;
}): Promise<PaystackTransferRecipientResult> {
  const name = String(input.name || '').trim().slice(0, 100);
  const accountNumber = String(input.accountNumber || '').replace(/\D/g, '');
  const bankCode = String(input.bankCode || '').trim();

  if (name.length < 2) {
    throw new Error('Verified account holder name is required.');
  }
  if (!/^\d{10}$/.test(accountNumber)) {
    throw new Error('Account number must be exactly 10 digits.');
  }
  if (!/^[a-zA-Z0-9_-]{2,16}$/.test(bankCode)) {
    throw new Error('Valid bank code is required.');
  }

  const secretKey = (process.env.PAYSTACK_SECRET_KEY || '').trim();
  if (!secretKey) {
    throw new Error('Paystack secret key is not configured on the server.');
  }

  const response = await fetch(`${PAYSTACK_API_BASE}/transferrecipient`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      type: 'nuban',
      name,
      account_number: accountNumber,
      bank_code: bankCode,
      currency: 'NGN',
    }),
    signal: AbortSignal.timeout(15_000),
  });

  const payload = (await response.json().catch(() => null)) as {
    status?: boolean;
    message?: string;
    data?: {
      recipient_code?: string;
      name?: string;
      currency?: string;
      details?: {
        account_number?: string;
        account_name?: string;
        bank_code?: string;
        bank_name?: string;
      };
    };
  } | null;

  if (!response.ok || payload?.status !== true || !payload.data?.recipient_code) {
    throw new Error(
      payload?.message || 'Unable to register bank transfer recipient with Paystack.'
    );
  }

  return {
    recipientCode: String(payload.data.recipient_code).trim(),
    name: String(payload.data.details?.account_name || payload.data.name || name).trim(),
    accountNumber: String(payload.data.details?.account_number || accountNumber),
    bankCode: String(payload.data.details?.bank_code || bankCode),
    bankName: String(payload.data.details?.bank_name || '').trim(),
    currency: String(payload.data.currency || 'NGN').toUpperCase(),
  };
}

export async function initiatePaystackTransfer(input: {
  amountKobo: number;
  recipientCode: string;
  reference: string;
  reason?: string;
}): Promise<PaystackTransferInitResult> {
  const amountKobo = Math.round(Number(input.amountKobo));
  const recipientCode = String(input.recipientCode || '').trim();
  const reference = String(input.reference || '').trim();
  const reason = String(input.reason || 'Twele SMS Owner Withdrawal').trim().slice(0, 100);

  if (!Number.isFinite(amountKobo) || amountKobo < OWNER_PAYOUT_MIN_NGN * 100) {
    throw new Error(`Minimum withdrawal amount is ₦${OWNER_PAYOUT_MIN_NGN.toLocaleString()}.`);
  }
  if (!recipientCode) {
    throw new Error('Transfer recipient code is required.');
  }
  if (!SAFE_REF_PATTERN.test(reference)) {
    throw new Error('Invalid transfer reference format.');
  }

  const secretKey = (process.env.PAYSTACK_SECRET_KEY || '').trim();
  if (!secretKey) {
    throw new Error('Paystack secret key is not configured on the server.');
  }

  const response = await fetch(`${PAYSTACK_API_BASE}/transfer`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      source: 'balance',
      amount: amountKobo,
      recipient: recipientCode,
      reference,
      reason,
    }),
    signal: AbortSignal.timeout(20_000),
  });

  const payload = (await response.json().catch(() => null)) as {
    status?: boolean;
    message?: string;
    data?: {
      id?: number | string;
      transfer_code?: string;
      reference?: string;
      status?: string;
      amount?: number;
    };
  } | null;

  if (!response.ok || payload?.status !== true || !payload.data) {
    const rawMsg = String(payload?.message || '').trim();
    throw new Error(
      rawMsg || 'Paystack could not initiate this transfer. Please verify your Paystack balance.'
    );
  }

  const rawStatus = String(payload.data.status || 'pending').toLowerCase();
  return {
    transferCode: String(payload.data.transfer_code || '').trim(),
    reference: String(payload.data.reference || reference).trim(),
    status: rawStatus,
    amountKobo: Math.round(Number(payload.data.amount || amountKobo)),
    transferId: String(payload.data.id ?? ''),
    message: String(payload.message || 'Transfer initiated'),
  };
}

