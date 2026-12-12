export interface ReloadlyConfigStatus {
  configured: boolean;
  env: 'live' | 'sandbox';
  hasClientId: boolean;
  hasClientSecret: boolean;
}

export interface ReloadlyOrderInput {
  orderId: string;
  kind: 'game-topup' | 'gift-card';
  brandId: string;
  brandName: string;
  region?: string;
  unitPriceUsd: number;
  recipientEmail: string;
  playerId?: string;
}

export interface ReloadlyOrderResult {
  providerRef: string;
  productName: string;
  fulfillmentLabel: string;
  fulfillmentCode: string;
  pinCode: string | null;
  subtitle: string;
}

interface ReloadlyProduct {
  productId?: number;
  productName?: string;
  global?: boolean;
  country?: { isoName?: string };
  denominationType?: 'FIXED' | 'RANGE' | string;
  minRecipientDenomination?: number | null;
  maxRecipientDenomination?: number | null;
  fixedRecipientDenominations?: number[] | null;
  recipientCurrencyCode?: string;
}

const PLACEHOLDERS = new Set(['', 'YOUR_RELOADLY_CLIENT_ID', 'YOUR_RELOADLY_CLIENT_SECRET', 'CHANGE_ME']);

const BRAND_SEARCH_TERMS: Record<string, string> = {
  pubg: 'PUBG',
  freefire: 'Free Fire',
  codm: 'Call of Duty',
  mlbb: 'Mobile Legends',
  roblox: 'Roblox',
  valorant: 'Valorant',
  amazon: 'Amazon',
  apple: 'Apple',
  steam: 'Steam',
  'google-play': 'Google Play',
  playstation: 'PlayStation',
  xbox: 'Xbox',
  netflix: 'Netflix',
  sephora: 'Sephora',
  razer: 'Razer Gold',
  uber: 'Uber',
};

let cachedToken: { token: string; audience: string; expiresAtMs: number } | null = null;
const productSearchCache = new Map<string, { expiresAtMs: number; items: ReloadlyProduct[] }>();

function getReloadlyEnv(): 'live' | 'sandbox' {
  return (process.env.RELOADLY_ENV || 'live').trim().toLowerCase() === 'sandbox'
    ? 'sandbox'
    : 'live';
}

function getReloadlyAudience(): string {
  return getReloadlyEnv() === 'sandbox'
    ? 'https://giftcards-sandbox.reloadly.com'
    : 'https://giftcards.reloadly.com';
}

export function getReloadlyConfigStatus(): ReloadlyConfigStatus {
  const clientId = (process.env.RELOADLY_CLIENT_ID || '').trim();
  const clientSecret = (process.env.RELOADLY_CLIENT_SECRET || '').trim();
  const hasClientId = Boolean(clientId && !PLACEHOLDERS.has(clientId));
  const hasClientSecret = Boolean(clientSecret && !PLACEHOLDERS.has(clientSecret));
  return {
    configured: hasClientId && hasClientSecret,
    env: getReloadlyEnv(),
    hasClientId,
    hasClientSecret,
  };
}

function getReloadlyCredentials(): { clientId: string; clientSecret: string } {
  const clientId = (process.env.RELOADLY_CLIENT_ID || '').trim();
  const clientSecret = (process.env.RELOADLY_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret || PLACEHOLDERS.has(clientId) || PLACEHOLDERS.has(clientSecret)) {
    throw new Error('Reloadly is not configured yet on the server.');
  }
  return { clientId, clientSecret };
}

async function getReloadlyAccessToken(): Promise<string> {
  const audience = getReloadlyAudience();
  if (
    cachedToken &&
    cachedToken.audience === audience &&
    cachedToken.expiresAtMs > Date.now() + 60_000
  ) {
    return cachedToken.token;
  }

  const { clientId, clientSecret } = getReloadlyCredentials();
  const res = await fetch('https://auth.reloadly.com/oauth/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'client_credentials',
      audience,
    }),
    signal: AbortSignal.timeout(15000),
  });

  const data = (await res.json().catch(() => null)) as {
    access_token?: string;
    expires_in?: number;
    message?: string;
  } | null;

  if (!res.ok || !data?.access_token) {
    throw new Error(
      data?.message
        ? `Reloadly authentication failed: ${data.message.slice(0, 120)}`
        : `Reloadly authentication failed (HTTP ${res.status}).`
    );
  }

  const ttlMs = Math.max(300, Number(data.expires_in || 3600)) * 1000;
  cachedToken = {
    token: data.access_token,
    audience,
    expiresAtMs: Date.now() + ttlMs,
  };
  return data.access_token;
}

async function searchReloadlyProducts(
  token: string,
  searchTerm: string,
  countryCode?: string
): Promise<ReloadlyProduct[]> {
  const cacheKey = `${searchTerm.toLowerCase()}::${(countryCode || 'ALL').toUpperCase()}`;
  const cached = productSearchCache.get(cacheKey);
  if (cached && cached.expiresAtMs > Date.now()) {
    return cached.items;
  }

  const params = new URLSearchParams({
    productName: searchTerm,
    size: '20',
    page: '1',
    includeRange: 'true',
    includeFixed: 'true',
  });
  if (countryCode && /^[A-Z]{2}$/.test(countryCode)) {
    params.set('countryCode', countryCode);
  }

  const res = await fetch(`${getReloadlyAudience()}/products?${params.toString()}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/com.reloadly.giftcards-v1+json',
    },
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    return [];
  }
  const data = (await res.json().catch(() => null)) as { content?: ReloadlyProduct[] } | null;
  const items = Array.isArray(data?.content) ? data.content : [];
  productSearchCache.set(cacheKey, { expiresAtMs: Date.now() + 15 * 60 * 1000, items });
  return items;
}

function matchProductAndUnitPrice(
  products: ReloadlyProduct[],
  targetAmount: number
): { product: ReloadlyProduct; unitPrice: number } | null {
  for (const product of products) {
    if (!product.productId) continue;

    if (
      product.denominationType === 'RANGE' &&
      typeof product.minRecipientDenomination === 'number' &&
      typeof product.maxRecipientDenomination === 'number'
    ) {
      if (
        targetAmount >= product.minRecipientDenomination &&
        targetAmount <= product.maxRecipientDenomination
      ) {
        return { product, unitPrice: targetAmount };
      }
    }

    if (Array.isArray(product.fixedRecipientDenominations) && product.fixedRecipientDenominations.length > 0) {
      const exact = product.fixedRecipientDenominations.find(
        (d) => Math.abs(Number(d) - targetAmount) < 0.05
      );
      if (exact !== undefined) {
        return { product, unitPrice: Number(exact) };
      }
    }
  }

  // Fallback to closest fixed denomination within 25% if an exact match wasn't listed
  let best: { product: ReloadlyProduct; unitPrice: number; diff: number } | null = null;
  for (const product of products) {
    if (!product.productId || !Array.isArray(product.fixedRecipientDenominations)) continue;
    for (const denom of product.fixedRecipientDenominations) {
      const val = Number(denom);
      if (!Number.isFinite(val) || val <= 0) continue;
      const diff = Math.abs(val - targetAmount);
      if (diff <= targetAmount * 0.25 && (!best || diff < best.diff)) {
        best = { product, unitPrice: val, diff };
      }
    }
  }
  return best ? { product: best.product, unitPrice: best.unitPrice } : null;
}

async function fetchReloadlyRedeemCodes(
  token: string,
  transactionId: number | string
): Promise<{ cardNumber: string | null; pinCode: string | null }> {
  const res = await fetch(
    `${getReloadlyAudience()}/orders/transactions/${encodeURIComponent(String(transactionId))}/cards`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/com.reloadly.giftcards-v1+json',
      },
      signal: AbortSignal.timeout(12000),
    }
  );
  if (!res.ok) return { cardNumber: null, pinCode: null };
  const cards = (await res.json().catch(() => null)) as Array<{
    cardNumber?: string;
    pinCode?: string;
  }> | null;
  const first = Array.isArray(cards) ? cards[0] : null;
  return {
    cardNumber: first?.cardNumber ? String(first.cardNumber).trim() : null,
    pinCode: first?.pinCode ? String(first.pinCode).trim() : null,
  };
}

export async function executeReloadlyOrder(
  input: ReloadlyOrderInput
): Promise<ReloadlyOrderResult> {
  const token = await getReloadlyAccessToken();
  const searchTerm = BRAND_SEARCH_TERMS[input.brandId] || input.brandName;
  const isoCountry =
    input.region === 'UK' ? 'GB' : input.region === 'US' ? 'US' : undefined;

  let products = await searchReloadlyProducts(token, searchTerm, isoCountry);
  if (products.length === 0 && isoCountry) {
    products = await searchReloadlyProducts(token, searchTerm);
  }

  const matched = matchProductAndUnitPrice(products, input.unitPriceUsd);
  if (!matched?.product.productId) {
    throw new Error(
      `No live Reloadly inventory matched ${input.brandName} ($${input.unitPriceUsd}) right now. Try another amount or brand.`
    );
  }

  const res = await fetch(`${getReloadlyAudience()}/orders`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/com.reloadly.giftcards-v1+json',
    },
    body: JSON.stringify({
      productId: matched.product.productId,
      quantity: 1,
      unitPrice: matched.unitPrice,
      recipientEmail: input.recipientEmail,
      customIdentifier: input.orderId,
      senderName: 'Twele SMS',
      preOrder: false,
    }),
    signal: AbortSignal.timeout(25000),
  });

  const data = (await res.json().catch(() => null)) as {
    transactionId?: number | string;
    status?: string;
    product?: { productName?: string };
    productName?: string;
    redeemCode?: string;
    cardNumber?: string;
    pinCode?: string;
    message?: string;
    errorCode?: string;
  } | null;

  if (!res.ok || !data?.transactionId) {
    const msg = String(data?.message || `Reloadly order failed (HTTP ${res.status})`).trim();
    throw new Error(msg.slice(0, 160));
  }

  let redeemCode = String(data.redeemCode || data.cardNumber || '').trim();
  let pinCode = data.pinCode ? String(data.pinCode).trim() : null;

  if (!redeemCode) {
    const cards = await fetchReloadlyRedeemCodes(token, data.transactionId);
    redeemCode = cards.cardNumber || '';
    pinCode = pinCode || cards.pinCode;
  }

  const finalCode = redeemCode
    ? pinCode
      ? `${redeemCode} (PIN: ${pinCode})`
      : redeemCode
    : `TX-${data.transactionId}`;

  return {
    providerRef: String(data.transactionId),
    productName: String(data.product?.productName || data.productName || matched.product.productName || input.brandName),
    fulfillmentLabel: input.kind === 'game-topup' ? 'Redeem / Top-Up Code' : 'Gift Card Code',
    fulfillmentCode: finalCode,
    pinCode,
    subtitle:
      input.kind === 'game-topup'
        ? 'Live Reloadly game voucher issued (also sent to your email)'
        : 'Live Reloadly gift card issued (also sent to your email)',
  };
}
