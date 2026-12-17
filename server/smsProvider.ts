export type LiveSmsProvider = '5sim' | 'sms-activate' | 'daisysms' | 'smspool';
export type SmsProviderMode = LiveSmsProvider | 'simulation';

export interface SmsProviderConfig {
  configured: boolean;
  provider: SmsProviderMode;
}

export interface ProviderOrderResult {
  provider: LiveSmsProvider;
  providerOrderId: string;
  phoneNumber: string;
  expiresAtMs?: number | null;
}

export interface ProviderSmsItem {
  from: string;
  body: string;
  code: string | null;
  receivedAt: string;
}

export interface ProviderOrderStatus {
  provider: LiveSmsProvider;
  providerOrderId: string;
  status: 'pending' | 'received' | 'completed' | 'canceled' | 'expired';
  messages: ProviderSmsItem[];
}

const PLACEHOLDER_KEYS = new Set([
  '',
  'MY_5SIM_OR_SMS_ACTIVATE_API_KEY',
  'YOUR_API_KEY',
  'CHANGE_ME',
]);

function readConfiguredSmsApiKey(): string {
  const candidates = [
    process.env.SMS_API_KEY,
    process.env.SMSPOOL_API_KEY,
    process.env.SMS_POOL_API_KEY,
  ];
  for (const candidate of candidates) {
    const trimmed = (candidate || '').trim();
    if (trimmed && !PLACEHOLDER_KEYS.has(trimmed)) {
      return trimmed;
    }
  }
  return '';
}

export function getSmsProviderConfig(): SmsProviderConfig {
  const apiKey = readConfiguredSmsApiKey();
  const rawProvider = (process.env.SMS_PROVIDER || 'smspool').trim().toLowerCase();

  if (!apiKey) {
    return { configured: false, provider: 'simulation' };
  }

  if (rawProvider === 'smspool' || rawProvider === 'sms-pool') {
    return { configured: true, provider: 'smspool' };
  }
  if (rawProvider === 'sms-activate' || rawProvider === 'smsactivate') {
    return { configured: true, provider: 'sms-activate' };
  }
  if (rawProvider === 'daisysms' || rawProvider === 'daisy') {
    return { configured: true, provider: 'daisysms' };
  }
  return { configured: true, provider: '5sim' };
}

function getApiKey(): string {
  const key = readConfiguredSmsApiKey();
  if (!key) {
    throw new Error('Live SMS provider API key is not configured on the server.');
  }
  return key;
}

const FIVE_SIM_COUNTRIES: Record<string, string> = {
  US: 'usa',
  UK: 'england',
  GB: 'england',
  CA: 'canada',
  NL: 'netherlands',
  DE: 'germany',
  NG: 'nigeria',
  FR: 'france',
  ES: 'spain',
  IT: 'italy',
  BR: 'brazil',
  IN: 'india',
  ID: 'indonesia',
  PH: 'philippines',
  ZA: 'southafrica',
  KE: 'kenya',
  GH: 'ghana',
  AU: 'australia',
  SG: 'singapore',
  PL: 'poland',
  TR: 'turkey',
  MX: 'mexico',
  JP: 'japan',
  SE: 'sweden',
  PT: 'portugal',
  IE: 'ireland',
  BE: 'belgium',
  AT: 'austria',
  CH: 'switzerland',
  RO: 'romania',
  CZ: 'czech',
  GR: 'greece',
  EG: 'egypt',
  MA: 'morocco',
  PK: 'pakistan',
  VN: 'vietnam',
  TH: 'thailand',
  MY: 'malaysia',
  HK: 'hongkong',
  AE: 'uae',
  SA: 'saudiarabia',
  AR: 'argentina',
  CO: 'colombia',
  CL: 'chile',
  PE: 'peru',
};

const FIVE_SIM_PRODUCTS: Record<string, string> = {
  whatsapp: 'whatsapp',
  telegram: 'telegram',
  tiktok: 'tiktok',
  instagram: 'instagram',
  google: 'google',
  gmail: 'google',
  facebook: 'facebook',
  twitter: 'twitter',
  x: 'twitter',
  openai: 'openai',
  chatgpt: 'openai',
  paypal: 'paypal',
  amazon: 'amazon',
  discord: 'discord',
  uber: 'uber',
  microsoft: 'microsoft',
  apple: 'apple',
  snapchat: 'snapchat',
  tinder: 'tinder',
  signal: 'signal',
  viber: 'viber',
  cashapp: 'cashapp',
  'cash app': 'cashapp',
  binance: 'binance',
  coinbase: 'coinbase',
  netflix: 'netflix',
  spotify: 'spotify',
  linkedin: 'linkedin',
  steam: 'steam',
  ebay: 'ebay',
  airbnb: 'airbnb',
  yahoo: 'yahoo',
  venmo: 'venmo',
  wise: 'wise',
  revolut: 'revolut',
};

const SMS_ACTIVATE_COUNTRIES: Record<string, string> = {
  US: '187',
  UK: '16',
  GB: '16',
  CA: '36',
  NL: '48',
  DE: '43',
  NG: '19',
  FR: '78',
  ES: '56',
  IT: '86',
  BR: '73',
  IN: '22',
  ID: '6',
  PH: '4',
  ZA: '31',
  KE: '8',
  GH: '38',
  AU: '175',
  SG: '196',
  PL: '15',
  TR: '62',
  MX: '54',
  SE: '46',
  PT: '117',
  IE: '23',
  RO: '32',
  EG: '21',
  VN: '10',
  TH: '52',
  MY: '7',
  CO: '33',
  AR: '39',
};

const SMS_ACTIVATE_SERVICES: Record<string, string> = {
  whatsapp: 'wa',
  telegram: 'tg',
  tiktok: 'lf',
  instagram: 'ig',
  google: 'go',
  gmail: 'go',
  facebook: 'fb',
  twitter: 'tw',
  x: 'tw',
  openai: 'dr',
  chatgpt: 'dr',
  paypal: 'ts',
  amazon: 'am',
  discord: 'ds',
  uber: 'ub',
  microsoft: 'mm',
  apple: 'wx',
  snapchat: 'fu',
  tinder: 'oi',
  signal: 'bw',
  viber: 'vi',
  cashapp: 'it',
  'cash app': 'it',
  binance: 'aon',
  coinbase: 're',
  netflix: 'nf',
  linkedin: 'tn',
  steam: 'mt',
  ebay: 'dh',
  airbnb: 'uk',
  yahoo: 'mb',
  venmo: 'yy',
  wise: 'bo',
  revolut: 'ij',
};

function mapFiveSimCountry(region: string): string {
  const code = region.trim().toUpperCase();
  return FIVE_SIM_COUNTRIES[code] || 'any';
}

function mapFiveSimProduct(platformName: string): string {
  const cleaned = platformName
    .toLowerCase()
    .replace(/\(30d\)/g, '')
    .split('/')[0]
    .trim();
  if (FIVE_SIM_PRODUCTS[cleaned]) return FIVE_SIM_PRODUCTS[cleaned];
  for (const [key, val] of Object.entries(FIVE_SIM_PRODUCTS)) {
    if (cleaned.includes(key)) return val;
  }
  const slug = cleaned.replace(/[^a-z0-9]/g, '');
  return slug.length >= 2 && slug.length <= 24 ? slug : 'other';
}

function mapSmsActivateCountry(region: string): string {
  const code = region.trim().toUpperCase();
  return SMS_ACTIVATE_COUNTRIES[code] || '187';
}

function mapSmsActivateService(platformName: string): string {
  const cleaned = platformName
    .toLowerCase()
    .replace(/\(30d\)/g, '')
    .split('/')[0]
    .trim();
  if (SMS_ACTIVATE_SERVICES[cleaned]) return SMS_ACTIVATE_SERVICES[cleaned];
  for (const [key, val] of Object.entries(SMS_ACTIVATE_SERVICES)) {
    if (cleaned.includes(key)) return val;
  }
  return 'ot';
}

const SMSPOOL_API_BASE = 'https://api.smspool.net';

const SMSPOOL_COUNTRY_OVERRIDES: Record<string, string> = {
  UK: 'GB',
  USA: 'US',
};

const SMSPOOL_SERVICES: Record<string, string> = {
  whatsapp: 'WhatsApp',
  telegram: 'Telegram',
  tiktok: 'TikTok',
  instagram: 'Instagram',
  google: 'Google',
  gmail: 'Google',
  facebook: 'Facebook',
  twitter: 'Twitter',
  x: 'Twitter',
  openai: 'OpenAI',
  chatgpt: 'OpenAI',
  paypal: 'PayPal',
  amazon: 'Amazon',
  discord: 'Discord',
  uber: 'Uber',
  microsoft: 'Microsoft',
  apple: 'Apple',
  snapchat: 'Snapchat',
  tinder: 'Tinder',
  signal: 'Signal',
  viber: 'Viber',
  cashapp: 'Cash App',
  'cash app': 'Cash App',
  binance: 'Binance',
  coinbase: 'Coinbase',
  netflix: 'Netflix',
  spotify: 'Spotify',
  linkedin: 'LinkedIn',
  steam: 'Steam',
  ebay: 'eBay',
  airbnb: 'Airbnb',
  yahoo: 'Yahoo',
  venmo: 'Venmo',
  wise: 'Wise',
  revolut: 'Revolut',
};

function mapSmsPoolCountry(region: string): string {
  const code = region.trim().toUpperCase();
  if (SMSPOOL_COUNTRY_OVERRIDES[code]) return SMSPOOL_COUNTRY_OVERRIDES[code];
  if (/^[A-Z]{2}$/.test(code)) return code;
  return 'US';
}

function mapSmsPoolService(platformName: string): string {
  const cleaned = platformName
    .replace(/\(30d\)/gi, '')
    .split('/')[0]
    .trim();
  const lower = cleaned.toLowerCase();
  if (SMSPOOL_SERVICES[lower]) return SMSPOOL_SERVICES[lower];
  for (const [key, val] of Object.entries(SMSPOOL_SERVICES)) {
    if (lower.includes(key)) return val;
  }
  const safeName = cleaned.replace(/[^a-zA-Z0-9 ._-]/g, '').trim().slice(0, 48);
  return safeName || 'Other';
}

function extractSmsPoolErrorMessage(payload: {
  message?: unknown;
  errors?: Array<{ message?: unknown }> | unknown;
}): string {
  if (typeof payload.message === 'string' && payload.message.trim()) {
    return payload.message.trim();
  }
  if (Array.isArray(payload.errors)) {
    const first = payload.errors.find(
      (item): item is { message: string } =>
        Boolean(item) && typeof item === 'object' && typeof (item as { message?: unknown }).message === 'string'
    );
    if (first?.message.trim()) return first.message.trim();
  }
  return '';
}

function formatPhone(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return trimmed;
  return trimmed.startsWith('+') ? trimmed : `+${trimmed.replace(/^\++/, '')}`;
}

export async function orderLiveNumber(input: {
  region: string;
  platformName: string;
  rentalMode: 'one_time' | 'rental_7d' | 'rental_30d' | 'webhook';
}): Promise<ProviderOrderResult> {
  const config = getSmsProviderConfig();
  if (!config.configured || config.provider === 'simulation') {
    throw new Error('Live SMS provider is not configured.');
  }
  const apiKey = getApiKey();

  if (config.provider === 'smspool') {
    const country = mapSmsPoolCountry(input.region);
    const service = mapSmsPoolService(input.platformName);

    const body = new URLSearchParams({
      key: apiKey,
      country,
      service,
    });

    const res = await fetch(`${SMSPOOL_API_BASE}/purchase/sms`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
      signal: AbortSignal.timeout(15000),
    });

    const rawText = await res.text();
    let data: {
      success?: number | string | boolean;
      order_id?: string | number;
      orderid?: string | number;
      number?: string | number;
      phonenumber?: string | number;
      cc?: string | number;
      expires_in?: number | string;
      message?: string;
      errors?: Array<{ message?: string }>;
    } = {};

    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error(`SMSPool returned an unexpected response (${res.status}).`);
    }

    const isSuccess = data.success === 1 || data.success === '1' || data.success === true;
    const orderId = String(data.order_id ?? data.orderid ?? '').trim();
    const rawNumber = data.number !== undefined && data.number !== null ? String(data.number).trim() : '';
    const rawLocal = data.phonenumber !== undefined && data.phonenumber !== null ? String(data.phonenumber).trim() : '';
    const rawCc = data.cc !== undefined && data.cc !== null ? String(data.cc).replace(/^\+/, '').trim() : '';

    let combinedPhone = '';
    if (rawNumber) {
      const digitsOnly = rawNumber.replace(/^\+/, '');
      combinedPhone = rawCc && !digitsOnly.startsWith(rawCc) ? `${rawCc}${digitsOnly}` : digitsOnly;
    } else if (rawLocal) {
      const digitsOnly = rawLocal.replace(/^\+/, '');
      combinedPhone = rawCc && !digitsOnly.startsWith(rawCc) ? `${rawCc}${digitsOnly}` : digitsOnly;
    }

    if (!res.ok || !isSuccess || !orderId || !combinedPhone) {
      const providerMsg = extractSmsPoolErrorMessage(data);
      const lowerMsg = providerMsg.toLowerCase();
      if (lowerMsg.includes('balance') || lowerMsg.includes('fund')) {
        throw new Error('Live SMS provider balance is low. Please top up your SMSPool account.');
      }
      if (
        lowerMsg.includes('stock') ||
        lowerMsg.includes('pool') ||
        lowerMsg.includes('available') ||
        lowerMsg.includes('no number')
      ) {
        throw new Error(
          `No live ${input.region} numbers currently in stock for ${input.platformName}. Try another country.`
        );
      }
      throw new Error(
        providerMsg
          ? `SMSPool rejected the order: ${providerMsg.slice(0, 140)}`
          : `SMSPool could not fulfill this ${input.region} ${input.platformName} order right now.`
      );
    }

    const expiresInSec = Number(data.expires_in);
    const expiresAtMs =
      Number.isFinite(expiresInSec) && expiresInSec > 0
        ? Date.now() + Math.round(expiresInSec * 1000)
        : null;

    return {
      provider: 'smspool',
      providerOrderId: orderId,
      phoneNumber: formatPhone(combinedPhone),
      expiresAtMs,
    };
  }

  if (config.provider === '5sim') {
    const country = encodeURIComponent(mapFiveSimCountry(input.region));
    const product = encodeURIComponent(mapFiveSimProduct(input.platformName));
    const kind = input.rentalMode === 'rental_30d' ? 'hosting' : 'activation';
    const url = `https://5sim.net/v1/user/buy/${kind}/${country}/any/${product}`;

    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(15000),
    });

    const text = await res.text();
    if (!res.ok) {
      throw new Error(
        text.trim() === 'no free phones'
          ? `No live ${input.region} numbers currently in stock for ${input.platformName}. Try another country.`
          : `5sim rejected the order (${res.status}): ${text.slice(0, 140)}`
      );
    }

    const data = JSON.parse(text) as {
      id?: number | string;
      phone?: string;
      expires?: string;
    };
    if (!data.id || !data.phone) {
      throw new Error('5sim returned an incomplete order response.');
    }
    return {
      provider: '5sim',
      providerOrderId: String(data.id),
      phoneNumber: formatPhone(data.phone),
      expiresAtMs: data.expires ? new Date(data.expires).getTime() || null : null,
    };
  }

  // SMS-Activate or DaisySMS (compatible stub API)
  const isDaisy = config.provider === 'daisysms';
  const baseUrl = isDaisy
    ? 'https://daisysms.com/stubs/handler_api.php'
    : 'https://api.sms-activate.ae/stubs/handler_api.php';

  const service = mapSmsActivateService(input.platformName);
  const country = mapSmsActivateCountry(input.region);

  if (!isDaisy && input.rentalMode === 'rental_30d') {
    const params = new URLSearchParams({
      api_key: apiKey,
      action: 'getRentNumber',
      service: service === 'ot' ? 'full' : service,
      rent_time: '720',
      country,
    });
    const res = await fetch(`${baseUrl}?${params.toString()}`, {
      signal: AbortSignal.timeout(15000),
    });
    const raw = await res.text();
    let parsed: { status?: string; message?: string; phone?: { id?: string | number; number?: string; endDate?: string } } = {};
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error(`SMS-Activate rental error: ${raw.slice(0, 140)}`);
    }
    if (parsed.status !== 'success' || !parsed.phone?.id || !parsed.phone?.number) {
      throw new Error(parsed.message || 'No 30-day rental numbers available for this selection.');
    }
    return {
      provider: 'sms-activate',
      providerOrderId: `rent_${parsed.phone.id}`,
      phoneNumber: formatPhone(String(parsed.phone.number)),
      expiresAtMs: parsed.phone.endDate ? new Date(parsed.phone.endDate).getTime() || null : null,
    };
  }

  const params = new URLSearchParams({
    api_key: apiKey,
    action: 'getNumber',
    service,
  });
  if (!isDaisy) {
    params.set('country', country);
  }

  const res = await fetch(`${baseUrl}?${params.toString()}`, {
    signal: AbortSignal.timeout(15000),
  });
  const text = (await res.text()).trim();

  if (text.startsWith('ACCESS_NUMBER:')) {
    const parts = text.split(':');
    const orderId = parts[1];
    const phone = parts[2];
    if (!orderId || !phone) {
      throw new Error('Provider returned malformed number details.');
    }
    return {
      provider: config.provider,
      providerOrderId: orderId,
      phoneNumber: formatPhone(phone),
    };
  }

  if (text.includes('NO_NUMBERS')) {
    throw new Error(`No live ${input.region} numbers currently available for ${input.platformName}.`);
  }
  if (text.includes('NO_BALANCE')) {
    throw new Error('Live SMS provider balance is low. Please top up your wholesale provider account.');
  }
  throw new Error(`Provider error: ${text.slice(0, 120)}`);
}

export async function checkLiveOrderStatus(
  provider: LiveSmsProvider,
  providerOrderId: string
): Promise<ProviderOrderStatus> {
  const apiKey = getApiKey();

  if (provider === 'smspool') {
    const body = new URLSearchParams({
      key: apiKey,
      orderid: providerOrderId,
    });

    const res = await fetch(`${SMSPOOL_API_BASE}/sms/check`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
      signal: AbortSignal.timeout(12000),
    });

    if (!res.ok) {
      throw new Error(`Unable to check SMSPool order (${res.status}).`);
    }

    const data = (await res.json()) as {
      status?: number | string;
      sms?: string | number | null;
      full_sms?: string | null;
      timestamp?: string | number;
    };

    const statusNum = Number(data.status);
    const rawCode =
      data.sms !== undefined && data.sms !== null && String(data.sms).trim()
        ? String(data.sms).trim()
        : null;
    const rawFullSms =
      typeof data.full_sms === 'string' && data.full_sms.trim() ? data.full_sms.trim() : null;

    const messages: ProviderSmsItem[] =
      rawCode || rawFullSms
        ? [
            {
              from: 'Verification SMS',
              body: rawFullSms || `Your verification code is ${rawCode}`,
              code: rawCode,
              receivedAt: new Date().toISOString(),
            },
          ]
        : [];

    let mappedStatus: ProviderOrderStatus['status'] = 'pending';
    if (statusNum === 3 || messages.length > 0) {
      mappedStatus = 'received';
    } else if (statusNum === 2) {
      mappedStatus = 'expired';
    } else if (statusNum === 5 || statusNum === 6) {
      mappedStatus = 'canceled';
    }

    return {
      provider: 'smspool',
      providerOrderId,
      status: mappedStatus,
      messages,
    };
  }

  if (provider === '5sim') {
    const safeId = encodeURIComponent(providerOrderId);
    const res = await fetch(`https://5sim.net/v1/user/check/${safeId}`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) {
      throw new Error(`Unable to check 5sim order (${res.status}).`);
    }
    const data = (await res.json()) as {
      status?: string;
      sms?: Array<{ sender?: string; text?: string; code?: string; created_at?: string }>;
    };
    const smsList: ProviderSmsItem[] = Array.isArray(data.sms)
      ? data.sms.map((item) => ({
          from: String(item.sender || 'Verification SMS'),
          body: String(item.text || (item.code ? `Your verification code is ${item.code}` : '')),
          code: item.code ? String(item.code) : null,
          receivedAt: item.created_at || new Date().toISOString(),
        }))
      : [];

    const rawStatus = String(data.status || 'PENDING').toUpperCase();
    const mappedStatus: ProviderOrderStatus['status'] =
      rawStatus === 'FINISHED'
        ? 'completed'
        : rawStatus === 'CANCELED' || rawStatus === 'BANNED'
          ? 'canceled'
          : rawStatus === 'TIMEOUT'
            ? 'expired'
            : smsList.length > 0 || rawStatus === 'RECEIVED'
              ? 'received'
              : 'pending';

    return {
      provider,
      providerOrderId,
      status: mappedStatus,
      messages: smsList,
    };
  }

  const isDaisy = provider === 'daisysms';
  const baseUrl = isDaisy
    ? 'https://daisysms.com/stubs/handler_api.php'
    : 'https://api.sms-activate.ae/stubs/handler_api.php';

  if (!isDaisy && providerOrderId.startsWith('rent_')) {
    const numericId = providerOrderId.replace(/^rent_/, '');
    const params = new URLSearchParams({
      api_key: apiKey,
      action: 'getRentStatus',
      id: numericId,
    });
    const res = await fetch(`${baseUrl}?${params.toString()}`, {
      signal: AbortSignal.timeout(12000),
    });
    const raw = await res.text();
    const parsed = JSON.parse(raw) as {
      status?: string;
      values?: Record<string, { phoneFrom?: string; text?: string; date?: string }>;
    };
    const values = parsed.values ? Object.values(parsed.values) : [];
    const messages: ProviderSmsItem[] = values.map((v) => ({
      from: String(v.phoneFrom || 'SMS'),
      body: String(v.text || ''),
      code: null,
      receivedAt: v.date || new Date().toISOString(),
    }));
    return {
      provider,
      providerOrderId,
      status: messages.length > 0 ? 'received' : 'pending',
      messages,
    };
  }

  const params = new URLSearchParams({
    api_key: apiKey,
    action: 'getStatus',
    id: providerOrderId,
  });
  const res = await fetch(`${baseUrl}?${params.toString()}`, {
    signal: AbortSignal.timeout(12000),
  });
  const text = (await res.text()).trim();

  if (text.startsWith('STATUS_OK:')) {
    const code = text.slice('STATUS_OK:'.length).trim();
    return {
      provider,
      providerOrderId,
      status: 'received',
      messages: [
        {
          from: 'Verification SMS',
          body: `Your verification code is ${code}`,
          code,
          receivedAt: new Date().toISOString(),
        },
      ],
    };
  }

  if (text.includes('STATUS_CANCEL')) {
    return { provider, providerOrderId, status: 'canceled', messages: [] };
  }

  return { provider, providerOrderId, status: 'pending', messages: [] };
}

export async function cancelLiveOrder(
  provider: LiveSmsProvider,
  providerOrderId: string
): Promise<{ ok: boolean; status: string }> {
  const apiKey = getApiKey();

  if (provider === 'smspool') {
    const body = new URLSearchParams({
      key: apiKey,
      orderid: providerOrderId,
    });

    const res = await fetch(`${SMSPOOL_API_BASE}/sms/cancel`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
      signal: AbortSignal.timeout(12000),
    });

    const rawText = await res.text();
    try {
      const data = JSON.parse(rawText) as {
        success?: number | string | boolean;
        message?: string;
      };
      const ok = res.ok && (data.success === 1 || data.success === '1' || data.success === true);
      return {
        ok,
        status: ok ? 'canceled' : String(data.message || `http_${res.status}`).slice(0, 120),
      };
    } catch {
      return { ok: false, status: `http_${res.status}` };
    }
  }

  if (provider === '5sim') {
    const safeId = encodeURIComponent(providerOrderId);
    const res = await fetch(`https://5sim.net/v1/user/cancel/${safeId}`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(12000),
    });
    return { ok: res.ok, status: res.ok ? 'canceled' : `http_${res.status}` };
  }

  const isDaisy = provider === 'daisysms';
  const baseUrl = isDaisy
    ? 'https://daisysms.com/stubs/handler_api.php'
    : 'https://api.sms-activate.ae/stubs/handler_api.php';

  if (!isDaisy && providerOrderId.startsWith('rent_')) {
    const numericId = providerOrderId.replace(/^rent_/, '');
    const params = new URLSearchParams({
      api_key: apiKey,
      action: 'setRentStatus',
      id: numericId,
      status: '2',
    });
    const res = await fetch(`${baseUrl}?${params.toString()}`, {
      signal: AbortSignal.timeout(12000),
    });
    return { ok: res.ok, status: (await res.text()).trim() };
  }

  const params = new URLSearchParams({
    api_key: apiKey,
    action: 'setStatus',
    status: '8',
    id: providerOrderId,
  });
  const res = await fetch(`${baseUrl}?${params.toString()}`, {
    signal: AbortSignal.timeout(12000),
  });
  return { ok: res.ok, status: (await res.text()).trim() };
}

export async function finishLiveOrder(
  provider: LiveSmsProvider,
  providerOrderId: string
): Promise<void> {
  const apiKey = getApiKey();

  if (provider === 'smspool') {
    // SMSPool automatically completes orders upon SMS receipt.
    return;
  }

  if (provider === '5sim') {
    const safeId = encodeURIComponent(providerOrderId);
    await fetch(`https://5sim.net/v1/user/finish/${safeId}`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(10000),
    });
    return;
  }

  if (providerOrderId.startsWith('rent_')) return;

  const baseUrl =
    provider === 'daisysms'
      ? 'https://daisysms.com/stubs/handler_api.php'
      : 'https://api.sms-activate.ae/stubs/handler_api.php';

  const params = new URLSearchParams({
    api_key: apiKey,
    action: 'setStatus',
    status: '6',
    id: providerOrderId,
  });
  await fetch(`${baseUrl}?${params.toString()}`, {
    signal: AbortSignal.timeout(10000),
  });
}

export interface LiveProviderBalanceResult {
  available: boolean;
  provider: SmsProviderMode;
  balance: number | null;
  currency: string;
  formatted: string;
  error?: string | null;
  note?: string | null;
}

export async function getLiveSmsProviderBalance(): Promise<LiveProviderBalanceResult> {
  const cfg = getSmsProviderConfig();
  if (!cfg.configured || cfg.provider === 'simulation') {
    return {
      available: false,
      provider: cfg.provider,
      balance: null,
      currency: 'USD',
      formatted: '$0.00',
      error: 'SMS provider API key is not configured.',
    };
  }

  const apiKey = getApiKey();
  try {
    if (cfg.provider === 'smspool') {
      const form = new URLSearchParams({ key: apiKey });
      const res = await fetch('https://api.smspool.net/request/balance', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json, text/plain;q=0.9',
        },
        body: form.toString(),
        signal: AbortSignal.timeout(8000),
      });

      const rawText = (await res.text().catch(() => '')).trim();
      type SmsPoolBalancePayload = {
        balance?: string | number | null;
        success?: number | string | boolean;
        message?: unknown;
        errors?: Array<{ message?: unknown }> | unknown;
      };
      let json: SmsPoolBalancePayload | null = null;

      try {
        const parsed = JSON.parse(rawText);
        if (parsed && typeof parsed === 'object') {
          json = parsed as SmsPoolBalancePayload;
        }
      } catch {
        json = null;
      }

      const upstreamMsg = json ? extractSmsPoolErrorMessage(json) : '';
      const explicitFailure =
        json !== null &&
        (json.success === 0 || json.success === '0' || json.success === false);

      if (!res.ok || explicitFailure) {
        const detail =
          upstreamMsg ||
          (rawText ? rawText.slice(0, 180) : `HTTP ${res.status} with empty body`);
        return {
          available: false,
          provider: 'smspool',
          balance: null,
          currency: 'USD',
          formatted: '$0.00',
          error: `SMSPool HTTP ${res.status}: ${detail}`,
        };
      }

      const rawBalance = json?.balance;
      const cleanedBalance =
        rawBalance !== undefined && rawBalance !== null
          ? String(rawBalance).replace(/[^0-9.-]/g, '').trim()
          : '';
      const num = cleanedBalance !== '' ? Number(cleanedBalance) : Number.NaN;

      if (Number.isFinite(num)) {
        const formatted = `$${num.toFixed(2)}`;
        const zeroNote =
          num <= 0
            ? upstreamMsg
              ? `SMSPool balance is ${formatted} (${upstreamMsg})`
              : `SMSPool API operational — account balance is ${formatted} (top up SMSPool to fulfill live orders)`
            : null;
        return {
          available: true,
          provider: 'smspool',
          balance: num,
          currency: 'USD',
          formatted,
          error: null,
          note: zeroNote,
        };
      }

      const detail =
        upstreamMsg ||
        (rawText ? rawText.slice(0, 180) : 'Empty response from SMSPool balance endpoint');
      return {
        available: false,
        provider: 'smspool',
        balance: null,
        currency: 'USD',
        formatted: '$0.00',
        error: `SMSPool unexpected balance response (HTTP ${res.status}): ${detail}`,
      };
    } else if (cfg.provider === '5sim') {
      const res = await fetch('https://5sim.net/v1/user/profile', {
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
      });
      const rawText = (await res.text().catch(() => '')).trim();
      if (!res.ok) {
        return {
          available: false,
          provider: '5sim',
          balance: null,
          currency: 'RUB',
          formatted: '0.00 RUB',
          error: `5sim HTTP ${res.status}: ${rawText.slice(0, 160) || 'Request failed'}`,
        };
      }
      let json: { balance?: string | number } = {};
      try {
        json = JSON.parse(rawText) as { balance?: string | number };
      } catch {
        return {
          available: false,
          provider: '5sim',
          balance: null,
          currency: 'RUB',
          formatted: '0.00 RUB',
          error: `5sim unexpected response: ${rawText.slice(0, 160)}`,
        };
      }
      const num = Number(json.balance);
      if (Number.isFinite(num)) {
        return {
          available: true,
          provider: '5sim',
          balance: num,
          currency: 'RUB',
          formatted: `${num.toFixed(2)} RUB`,
          error: null,
          note: num <= 0 ? '5sim API operational — account balance is 0.00 RUB' : null,
        };
      }
      return {
        available: false,
        provider: '5sim',
        balance: null,
        currency: 'RUB',
        formatted: '0.00 RUB',
        error: `5sim missing balance field: ${rawText.slice(0, 160)}`,
      };
    } else {
      const baseUrl =
        cfg.provider === 'daisysms'
          ? 'https://daisysms.com/stubs/handler_api.php'
          : 'https://api.sms-activate.ae/stubs/handler_api.php';
      const params = new URLSearchParams({ api_key: apiKey, action: 'getBalance' });
      const res = await fetch(`${baseUrl}?${params.toString()}`, {
        signal: AbortSignal.timeout(8000),
      });
      const text = (await res.text().catch(() => '')).trim();
      if (!res.ok) {
        return {
          available: false,
          provider: cfg.provider,
          balance: null,
          currency: 'USD',
          formatted: '$0.00',
          error: `${cfg.provider.toUpperCase()} HTTP ${res.status}: ${text.slice(0, 160)}`,
        };
      }
      const match = text.match(/ACCESS_BALANCE:([\d.]+)/i);
      if (match) {
        const num = Number(match[1]);
        if (Number.isFinite(num)) {
          const formatted = `$${num.toFixed(2)}`;
          return {
            available: true,
            provider: cfg.provider,
            balance: num,
            currency: 'USD',
            formatted,
            error: null,
            note: num <= 0 ? `${cfg.provider.toUpperCase()} API operational — account balance is ${formatted}` : null,
          };
        }
      }
      return {
        available: false,
        provider: cfg.provider,
        balance: null,
        currency: 'USD',
        formatted: '$0.00',
        error: `${cfg.provider.toUpperCase()} response: ${text.slice(0, 160) || 'Empty response'}`,
      };
    }
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err || 'Network error');
    return {
      available: false,
      provider: cfg.provider,
      balance: null,
      currency: 'USD',
      formatted: '$0.00',
      error: `${cfg.provider.toUpperCase()} request failed: ${errMsg.slice(0, 180)}`,
    };
  }
}

