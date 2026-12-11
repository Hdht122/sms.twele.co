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

export interface PaystackInitializeInput {
  email: string;
  amountNaira: number;
  reference: string;
  userId: string;
  callbackUrl: string;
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
  channel: string;
  paidAt: string | null;
  customerEmail: string;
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

  const response = await fetch(`${PAYSTACK_API_BASE}/transaction/initialize`, {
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
      callback_url: input.callbackUrl,
      metadata: {
        userId: input.userId,
        reference: input.reference,
        service: 'twelesms',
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
      channel?: string;
      paid_at?: string | null;
      customer?: { email?: string };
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

  return {
    id: String(data.id ?? ''),
    reference: String(data.reference || reference),
    status,
    currency,
    amountSubunit: Math.round(amountSubunit),
    amountMajor: Math.round(amountSubunit) / 100,
    channel: String(data.channel || ''),
    paidAt: typeof data.paid_at === 'string' ? data.paid_at : null,
    customerEmail: String(data.customer?.email || ''),
  };
}
