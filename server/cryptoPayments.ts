import crypto from 'node:crypto';

const NOWPAYMENTS_API_BASE = 'https://api.nowpayments.io/v1';
const CRYPTO_ORDER_PREFIX = 'twelesms-crypto-';
const SAFE_ORDER_ID_PATTERN = /^[a-zA-Z0-9._-]{6,128}$/;
const SAFE_PAYMENT_ID_PATTERN = /^\d{1,30}$/;

export const CRYPTO_MIN_DEPOSIT_USD = 2;
export const CRYPTO_MAX_DEPOSIT_USD = 1_000;

export const ALLOWED_CRYPTO_PAY_CURRENCIES = [
  'usdttrc20',
  'usdtbep20',
  'ltc',
  'btc',
] as const;

export type AllowedCryptoPayCurrency = (typeof ALLOWED_CRYPTO_PAY_CURRENCIES)[number];

export function normalizeAllowedCryptoPayCurrency(
  raw: unknown
): AllowedCryptoPayCurrency | null {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return 'usdttrc20';
  }
  const normalized = String(raw).trim().toLowerCase();
  return (ALLOWED_CRYPTO_PAY_CURRENCIES as readonly string[]).includes(normalized)
    ? (normalized as AllowedCryptoPayCurrency)
    : null;
}

export interface CryptoConfigStatus {
  configured: boolean;
  hasApiKey: boolean;
  hasIpnSecret: boolean;
  usdToNgnRate: number;
}

export interface CreateCryptoInvoiceInput {
  orderId: string;
  amountUsd: number;
  payCurrency?: AllowedCryptoPayCurrency;
  description: string;
  ipnCallbackUrl: string;
  successUrl: string;
  cancelUrl: string;
}

export interface CreateCryptoInvoiceResult {
  invoice_url: string;
  invoiceId: string;
  orderId: string;
  amountUsd: number;
}

export interface VerifiedCryptoPayment {
  paymentId: string;
  orderId: string;
  paymentStatus: string;
  priceAmountUsd: number;
  priceCurrency: string;
  payCurrency: string;
  actuallyPaid: number;
}

export function getUsdToNgnRate(): number {
  const raw = Number(process.env.USD_TO_NGN_RATE || 1650);
  if (Number.isFinite(raw) && raw >= 500 && raw <= 10_000) {
    return raw;
  }
  return 1650;
}

export function getCryptoConfigStatus(): CryptoConfigStatus {
  const hasApiKey = Boolean((process.env.NOWPAYMENTS_API_KEY || '').trim());
  const hasIpnSecret = Boolean((process.env.NOWPAYMENTS_IPN_SECRET || '').trim());
  return {
    configured: hasApiKey && hasIpnSecret,
    hasApiKey,
    hasIpnSecret,
    usdToNgnRate: getUsdToNgnRate(),
  };
}

export function buildCryptoOrderId(): string {
  return `${CRYPTO_ORDER_PREFIX}${Date.now()}-${crypto.randomBytes(5).toString('hex')}`;
}

export function isValidCryptoOrderId(orderId: string): boolean {
  return SAFE_ORDER_ID_PATTERN.test(orderId) && orderId.startsWith(CRYPTO_ORDER_PREFIX);
}

function sortObjectKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortObjectKeysDeep);
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return Object.keys(obj)
      .sort()
      .reduce<Record<string, unknown>>((acc, key) => {
        acc[key] = sortObjectKeysDeep(obj[key]);
        return acc;
      }, {});
  }
  return value;
}

export function verifyNowPaymentsSignature(
  payload: unknown,
  signatureHeader: string | undefined
): boolean {
  const ipnSecret = (process.env.NOWPAYMENTS_IPN_SECRET || '').trim();
  const receivedSig = (signatureHeader || '').trim().toLowerCase();

  if (!ipnSecret || !receivedSig || !payload || typeof payload !== 'object') {
    return false;
  }

  const sortedJson = JSON.stringify(sortObjectKeysDeep(payload));
  const expectedSig = crypto
    .createHmac('sha512', ipnSecret)
    .update(sortedJson)
    .digest('hex')
    .toLowerCase();

  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  const receivedBuf = Buffer.from(receivedSig, 'utf8');
  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

export async function createNowPaymentsInvoice(
  input: CreateCryptoInvoiceInput
): Promise<CreateCryptoInvoiceResult> {
  const apiKey = (process.env.NOWPAYMENTS_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('Crypto gateway (NOWPAYMENTS_API_KEY) is not configured on the server.');
  }

  const amountUsd = Math.round(Number(input.amountUsd) * 100) / 100;
  if (
    !Number.isFinite(amountUsd) ||
    amountUsd < CRYPTO_MIN_DEPOSIT_USD ||
    amountUsd > CRYPTO_MAX_DEPOSIT_USD
  ) {
    throw new Error(
      `Crypto deposit must be between $${CRYPTO_MIN_DEPOSIT_USD} and $${CRYPTO_MAX_DEPOSIT_USD}.`
    );
  }

  const payCurrency = normalizeAllowedCryptoPayCurrency(input.payCurrency) ?? 'usdttrc20';

  const response = await fetch(`${NOWPAYMENTS_API_BASE}/invoice`, {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      price_amount: amountUsd,
      price_currency: 'usd',
      pay_currency: payCurrency,
      order_id: input.orderId,
      order_description: input.description,
      ipn_callback_url: input.ipnCallbackUrl,
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
    }),
    signal: AbortSignal.timeout(15_000),
  });

  const payload = (await response.json().catch(() => null)) as {
    id?: string | number;
    invoice_url?: string;
    message?: string;
  } | null;

  if (!response.ok || !payload?.invoice_url) {
    throw new Error(payload?.message || 'Unable to create crypto checkout invoice right now.');
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(payload.invoice_url);
  } catch {
    throw new Error('Received an invalid crypto invoice URL.');
  }

  if (parsedUrl.protocol !== 'https:') {
    throw new Error('Crypto invoice URL must use HTTPS.');
  }

  return {
    invoice_url: parsedUrl.toString(),
    invoiceId: String(payload.id ?? ''),
    orderId: input.orderId,
    amountUsd,
  };
}

export async function verifyNowPaymentsPayment(
  rawPaymentId: string | number
): Promise<VerifiedCryptoPayment> {
  const apiKey = (process.env.NOWPAYMENTS_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('Crypto gateway (NOWPAYMENTS_API_KEY) is not configured on the server.');
  }

  const paymentId = String(rawPaymentId ?? '').trim();
  if (!SAFE_PAYMENT_ID_PATTERN.test(paymentId)) {
    throw new Error('Invalid NOWPayments payment ID.');
  }

  const response = await fetch(
    `${NOWPAYMENTS_API_BASE}/payment/${encodeURIComponent(paymentId)}`,
    {
      method: 'GET',
      headers: {
        'x-api-key': apiKey,
      },
      signal: AbortSignal.timeout(15_000),
    }
  );

  const data = (await response.json().catch(() => null)) as {
    payment_id?: string | number;
    order_id?: string;
    payment_status?: string;
    price_amount?: number | string;
    price_currency?: string;
    pay_currency?: string;
    actually_paid?: number | string;
    message?: string;
  } | null;

  if (!response.ok || !data?.order_id) {
    throw new Error(data?.message || 'Unable to verify crypto payment with NOWPayments.');
  }

  const paymentStatus = String(data.payment_status || '').toLowerCase();
  if (paymentStatus !== 'finished') {
    throw new Error(`Crypto payment status is "${paymentStatus || 'unknown'}", expected "finished".`);
  }

  const priceCurrency = String(data.price_currency || '').toUpperCase();
  if (priceCurrency !== 'USD') {
    throw new Error(`Unsupported crypto invoice currency: ${priceCurrency || 'unknown'}.`);
  }

  const priceAmountUsd = Number(data.price_amount);
  if (!Number.isFinite(priceAmountUsd) || priceAmountUsd <= 0) {
    throw new Error('Invalid verified USD amount from NOWPayments.');
  }

  return {
    paymentId: String(data.payment_id ?? paymentId),
    orderId: String(data.order_id).trim(),
    paymentStatus,
    priceAmountUsd,
    priceCurrency,
    payCurrency: String(data.pay_currency || '').toUpperCase(),
    actuallyPaid: Number(data.actually_paid ?? 0),
  };
}
