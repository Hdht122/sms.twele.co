import crypto from 'node:crypto';

export type VtpassBillMode = 'airtime' | 'data' | 'bills' | 'betting';

export interface VtpassConfigStatus {
  configured: boolean;
  env: 'live' | 'sandbox';
  hasApiKey: boolean;
  hasSecretKey: boolean;
  hasPublicKey: boolean;
}

export interface VtpassPurchaseInput {
  mode: VtpassBillMode;
  requestId: string;
  telco?: string;
  bundleId?: string;
  phone: string;
  billProviderId?: string;
  billAccountNumber?: string;
  bettingProviderId?: string;
  bettingCustomerId?: string;
  amountNgn: number;
}

export interface VtpassPurchaseResult {
  providerRef: string;
  requestId: string;
  status: 'delivered' | 'pending';
  fulfillmentLabel: string;
  fulfillmentCode: string;
  subtitle: string;
}

interface VtpassVariation {
  variation_code?: string;
  name?: string;
  variation_amount?: string | number;
}

const PLACEHOLDERS = new Set(['', 'YOUR_VTPASS_API_KEY', 'YOUR_VTPASS_SECRET_KEY', 'CHANGE_ME']);

const AIRTIME_SERVICE_IDS: Record<string, string> = {
  MTN: 'mtn',
  Airtel: 'airtel',
  Glo: 'glo',
  '9mobile': 'etisalat',
};

const DATA_SERVICE_IDS: Record<string, string> = {
  MTN: 'mtn-data',
  Airtel: 'airtel-data',
  Glo: 'glo-data',
  '9mobile': 'etisalat-data',
};

const BILL_SERVICE_MAP: Record<
  string,
  { serviceID: string; category: 'Cable TV' | 'Electricity'; variationCode?: string }
> = {
  dstv: { serviceID: 'dstv', category: 'Cable TV' },
  gotv: { serviceID: 'gotv', category: 'Cable TV' },
  startimes: { serviceID: 'startimes', category: 'Cable TV' },
  ekedc: { serviceID: 'eko-electric', category: 'Electricity', variationCode: 'prepaid' },
  ikedc: { serviceID: 'ikeja-electric', category: 'Electricity', variationCode: 'prepaid' },
  aedc: { serviceID: 'abuja-electric', category: 'Electricity', variationCode: 'prepaid' },
};

const BETTING_SERVICE_IDS: Record<string, string> = {
  bet9ja: 'bet9ja',
  sportybet: 'sportybet',
  '1xbet': '1xbet',
  betking: 'betking',
  msport: 'msport',
  betway: 'betway',
  nairabet: 'nairabet',
  merrybet: 'merrybet',
  bangbet: 'bangbet',
  paripesa: 'paripesa',
};

const DATA_BUNDLE_MATCHERS: Record<string, { targetGb: number; label: string }> = {
  '500mb': { targetGb: 0.5, label: '500MB' },
  '1gb': { targetGb: 1, label: '1GB' },
  '2gb': { targetGb: 2, label: '2GB' },
  '5gb': { targetGb: 5, label: '5GB' },
  '10gb': { targetGb: 10, label: '10GB' },
  '20gb': { targetGb: 20, label: '20GB' },
};

const variationCache = new Map<string, { expiresAt: number; items: VtpassVariation[] }>();

function getVtpassEnv(): 'live' | 'sandbox' {
  return (process.env.VTPASS_ENV || 'live').trim().toLowerCase() === 'sandbox'
    ? 'sandbox'
    : 'live';
}

function getVtpassBaseUrl(): string {
  return getVtpassEnv() === 'sandbox'
    ? 'https://sandbox.vtpass.com/api'
    : 'https://vtpass.com/api';
}

export function getVtpassConfigStatus(): VtpassConfigStatus {
  const apiKey = (process.env.VTPASS_API_KEY || '').trim();
  const secretKey = (process.env.VTPASS_SECRET_KEY || '').trim();
  const publicKey = (process.env.VTPASS_PUBLIC_KEY || '').trim();
  const hasApiKey = Boolean(apiKey && !PLACEHOLDERS.has(apiKey));
  const hasSecretKey = Boolean(secretKey && !PLACEHOLDERS.has(secretKey));
  const hasPublicKey = Boolean(publicKey && !PLACEHOLDERS.has(publicKey));
  return {
    configured: hasApiKey && hasSecretKey,
    env: getVtpassEnv(),
    hasApiKey,
    hasSecretKey,
    hasPublicKey,
  };
}

function getVtpassKeys(): { apiKey: string; secretKey: string; publicKey: string } {
  const apiKey = (process.env.VTPASS_API_KEY || '').trim();
  const secretKey = (process.env.VTPASS_SECRET_KEY || '').trim();
  const publicKey = (process.env.VTPASS_PUBLIC_KEY || '').trim();
  if (!apiKey || !secretKey || PLACEHOLDERS.has(apiKey) || PLACEHOLDERS.has(secretKey)) {
    throw new Error('VTpass is not configured yet on the server.');
  }
  return { apiKey, secretKey, publicKey };
}

/**
 * VTpass requires request_id to start with YYYYMMDDHHmm in Africa/Lagos (UTC+1).
 */
export function buildVtpassRequestId(): string {
  const nowUtc = new Date();
  const lagosMs = nowUtc.getTime() + 60 * 60 * 1000;
  const lagos = new Date(lagosMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  const prefix = [
    lagos.getUTCFullYear(),
    pad(lagos.getUTCMonth() + 1),
    pad(lagos.getUTCDate()),
    pad(lagos.getUTCHours()),
    pad(lagos.getUTCMinutes()),
  ].join('');
  const suffix = crypto.randomBytes(5).toString('hex');
  return `${prefix}tw${suffix}`;
}

export function normalizeNigerianPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('234') && digits.length >= 13) {
    return `0${digits.slice(3, 13)}`;
  }
  if (digits.length === 10 && !digits.startsWith('0')) {
    return `0${digits}`;
  }
  return digits.slice(0, 11);
}

async function fetchVtpassVariations(serviceID: string): Promise<VtpassVariation[]> {
  const cached = variationCache.get(serviceID);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.items;
  }

  const { apiKey, publicKey, secretKey } = getVtpassKeys();
  const url = `${getVtpassBaseUrl()}/service-variations?serviceID=${encodeURIComponent(serviceID)}`;
  const headers: Record<string, string> = {
    'api-key': apiKey,
    Accept: 'application/json',
  };
  if (publicKey) {
    headers['public-key'] = publicKey;
  } else {
    headers['secret-key'] = secretKey;
  }

  const res = await fetch(url, {
    method: 'GET',
    headers,
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    return [];
  }
  const data = (await res.json().catch(() => null)) as {
    content?: { varations?: VtpassVariation[]; variations?: VtpassVariation[] };
  } | null;
  const items = data?.content?.varations || data?.content?.variations || [];
  if (Array.isArray(items) && items.length > 0) {
    variationCache.set(serviceID, { expiresAt: Date.now() + 15 * 60 * 1000, items });
    return items;
  }
  return [];
}

function pickClosestDataVariation(
  variations: VtpassVariation[],
  bundleId: string,
  amountNgn: number
): VtpassVariation | null {
  if (variations.length === 0) return null;
  const matcher = DATA_BUNDLE_MATCHERS[bundleId];
  const labelToken = matcher?.label.toLowerCase() || bundleId.toLowerCase();

  const exactLabel = variations.find((v) => {
    const name = String(v.name || '').toLowerCase();
    return name.includes(labelToken);
  });
  if (exactLabel?.variation_code) return exactLabel;

  // Fallback to closest price variation
  let best: VtpassVariation | null = null;
  let bestDiff = Infinity;
  for (const v of variations) {
    if (!v.variation_code) continue;
    const price = Number(v.variation_amount || 0);
    if (!Number.isFinite(price) || price <= 0) continue;
    const diff = Math.abs(price - amountNgn);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = v;
    }
  }
  return best;
}

function pickClosestTvVariation(
  variations: VtpassVariation[],
  amountNgn: number
): VtpassVariation | null {
  let best: VtpassVariation | null = null;
  let bestDiff = Infinity;
  for (const v of variations) {
    if (!v.variation_code) continue;
    const price = Number(v.variation_amount || 0);
    if (!Number.isFinite(price) || price <= 0) continue;
    const diff = Math.abs(price - amountNgn);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = v;
    }
  }
  return best;
}

export async function executeVtpassPurchase(
  input: VtpassPurchaseInput
): Promise<VtpassPurchaseResult> {
  const { apiKey, secretKey } = getVtpassKeys();
  const phone = normalizeNigerianPhone(input.phone || '08000000000');

  let payload: Record<string, string | number>;
  let fulfillmentLabel = 'VTpass Reference';
  let subtitle = 'Instant delivery confirmed';

  if (input.mode === 'airtime') {
    const serviceID = AIRTIME_SERVICE_IDS[input.telco || 'MTN'];
    if (!serviceID) {
      throw new Error('Unsupported mobile network selected.');
    }
    payload = {
      request_id: input.requestId,
      serviceID,
      amount: Math.round(input.amountNgn),
      phone,
    };
    fulfillmentLabel = 'Recharge Reference';
    subtitle = 'Live mobile airtime delivered via VTpass';
  } else if (input.mode === 'data') {
    const serviceID = DATA_SERVICE_IDS[input.telco || 'MTN'];
    if (!serviceID) {
      throw new Error('Unsupported data network selected.');
    }
    const variations = await fetchVtpassVariations(serviceID);
    const chosen = pickClosestDataVariation(
      variations,
      input.bundleId || '1gb',
      input.amountNgn
    );
    if (!chosen?.variation_code) {
      throw new Error(`No live ${input.telco} data plan matched right now. Please try another plan.`);
    }
    payload = {
      request_id: input.requestId,
      serviceID,
      billersCode: phone,
      variation_code: chosen.variation_code,
      amount: Math.round(Number(chosen.variation_amount) || input.amountNgn),
      phone,
    };
    fulfillmentLabel = 'Data Bundle Reference';
    subtitle = `${chosen.name || 'Data bundle'} activated via VTpass`;
  } else if (input.mode === 'betting') {
    const providerId = (input.bettingProviderId || '').trim().toLowerCase();
    const serviceID = BETTING_SERVICE_IDS[providerId];
    if (!serviceID) {
      throw new Error('Unsupported betting provider selected.');
    }
    const customerId = (input.bettingCustomerId || '').trim();
    if (customerId.length < 3) {
      throw new Error('Enter a valid betting account ID.');
    }
    payload = {
      request_id: input.requestId,
      serviceID,
      billersCode: customerId,
      variation_code: serviceID,
      amount: Math.round(input.amountNgn),
      phone,
    };
    fulfillmentLabel = 'Betting Funding Reference';
    subtitle = 'Live betting wallet funded via VTpass';
  } else {
    const billEntry = BILL_SERVICE_MAP[(input.billProviderId || '').trim().toLowerCase()];
    if (!billEntry) {
      throw new Error('Unsupported utility or TV biller selected.');
    }
    const account = (input.billAccountNumber || '').trim();
    if (account.length < 8) {
      throw new Error('Enter a valid meter or smartcard number.');
    }

    let variationCode = billEntry.variationCode || '';
    let resolvedAmount = Math.round(input.amountNgn);
    if (billEntry.category === 'Cable TV') {
      const variations = await fetchVtpassVariations(billEntry.serviceID);
      const chosen = pickClosestTvVariation(variations, input.amountNgn);
      if (!chosen?.variation_code) {
        throw new Error('Unable to match a live Cable TV bouquet for this amount.');
      }
      variationCode = chosen.variation_code;
      resolvedAmount = Math.round(Number(chosen.variation_amount) || input.amountNgn);
      fulfillmentLabel = 'TV Renewal Reference';
      subtitle = `${chosen.name || 'Cable TV bouquet'} renewed via VTpass`;
    } else {
      fulfillmentLabel = 'Prepaid Meter Token';
      subtitle = 'Live electricity token issued via VTpass';
    }

    payload = {
      request_id: input.requestId,
      serviceID: billEntry.serviceID,
      billersCode: account,
      variation_code: variationCode,
      amount: resolvedAmount,
      phone,
    };
  }

  const res = await fetch(`${getVtpassBaseUrl()}/pay`, {
    method: 'POST',
    headers: {
      'api-key': apiKey,
      'secret-key': secretKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(25000),
  });

  const data = (await res.json().catch(() => null)) as {
    code?: string;
    response_description?: string;
    requestId?: string;
    purchased_code?: string;
    token?: string;
    mainToken?: string;
    Token?: string;
    content?: {
      transactions?: {
        status?: string;
        transactionId?: string;
      };
    };
  } | null;

  if (!res.ok || !data) {
    throw new Error(`VTpass payment gateway returned HTTP ${res.status}.`);
  }

  const code = String(data.code || '');
  const txStatus = String(data.content?.transactions?.status || '').toLowerCase();
  const providerRef = String(
    data.content?.transactions?.transactionId || data.requestId || input.requestId
  );

  // VTpass code '000' = transaction processed/delivered; '099' = processing
  const isSuccess =
    code === '000' &&
    txStatus !== 'failed' &&
    txStatus !== 'reversed';

  if (!isSuccess) {
    const desc = String(data.response_description || 'Transaction could not be completed').trim();
    throw new Error(`VTpass rejected transaction: ${desc.slice(0, 140)}`);
  }

  const rawToken = String(
    data.purchased_code || data.mainToken || data.token || data.Token || ''
  )
    .replace(/^Token\s*:\s*/i, '')
    .trim();

  return {
    providerRef,
    requestId: input.requestId,
    status: txStatus === 'pending' ? 'pending' : 'delivered',
    fulfillmentLabel,
    fulfillmentCode: rawToken || providerRef,
    subtitle,
  };
}
