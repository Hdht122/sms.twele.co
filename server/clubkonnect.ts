import crypto from 'node:crypto';

export type ClubkonnectBillMode = 'airtime' | 'data' | 'bills' | 'betting';

export interface ClubkonnectConfigStatus {
  configured: boolean;
}

export interface ClubkonnectPurchaseInput {
  mode: ClubkonnectBillMode;
  requestId: string;
  telco?: string;
  bundleId?: string;
  dataPlanCode?: string;
  altDataPlanCode?: string;
  phone: string;
  billProviderId?: string;
  billAccountNumber?: string;
  meterType?: '01' | '02';
  cablePackageId?: string;
  bettingProviderId?: string;
  bettingCustomerId?: string;
  amountNgn: number;
}

export interface ClubkonnectPurchaseResult {
  providerRef: string;
  requestId: string;
  status: 'delivered' | 'pending';
  fulfillmentLabel: string;
  fulfillmentCode: string;
  subtitle: string;
  isElectricity?: boolean;
  meterToken?: string | null;
  units?: string | null;
  meterNo?: string | null;
  meterType?: '01' | '02';
  discoName?: string | null;
}

const CLUBKONNECT_BASE_URL = 'https://www.nellobytesystems.com';

const PLACEHOLDERS = new Set([
  '',
  'YOUR_CLUBKONNECT_USER_ID',
  'YOUR_CLUBKONNECT_API_KEY',
  'CHANGE_ME',
]);

// Clubkonnect MobileNetwork codes: 01=MTN, 02=Glo, 03=9mobile, 04=Airtel
export const CLUBKONNECT_NETWORK_CODES: Record<string, string> = {
  MTN: '01',
  Glo: '02',
  '9mobile': '03',
  Airtel: '04',
};

// Fallback Direct DataPlan codes per network (used only if live Clubkonnect plan catalog is unreachable)
const DEFAULT_DATA_PLAN_CODES: Record<string, Record<string, string>> = {
  '01': {
    '500mb': '500.01',
    '1gb': '1000.01',
    '2gb': '2000.01',
    '5gb': '5000.01',
    '10gb': '10000.01',
    '20gb': '20000.01',
  },
  '02': {
    '500mb': '500.01',
    '1gb': '1000.01',
    '2gb': '2000.01',
    '5gb': '5000.01',
    '10gb': '10000.01',
    '20gb': '20000.01',
  },
  '03': {
    '500mb': '500.01',
    '1gb': '1000.01',
    '2gb': '2000.01',
    '5gb': '5000.01',
    '10gb': '10000.01',
    '20gb': '20000.01',
  },
  '04': {
    '500mb': '500.01',
    '1gb': '1000.01',
    '2gb': '2000.01',
    '5gb': '5000.01',
    '10gb': '10000.01',
    '20gb': '20000.01',
  },
};

// Clubkonnect major DISCO codes
export const CLUBKONNECT_DISCOS: Record<string, { code: string; name: string }> = {
  ekedc: { code: '01', name: 'Eko Electric (EKEDC)' },
  ikedc: { code: '02', name: 'Ikeja Electric (IKEDC)' },
  aedc: { code: '03', name: 'Abuja Electric (AEDC)' },
  kedco: { code: '04', name: 'Kano Electric (KEDCO)' },
  phed: { code: '05', name: 'Port Harcourt Electric (PHED)' },
  eedc: { code: '08', name: 'Enugu Electric (EEDC)' },
  ibedc: { code: '09', name: 'Ibadan Electric (IBEDC)' },
};

export interface CablePackageSpec {
  id: string;
  label: string;
  priceNgn: number;
}

export const CLUBKONNECT_CABLE_PACKAGES: Record<'dstv' | 'gotv' | 'startimes', CablePackageSpec[]> = {
  dstv: [
    { id: 'dstv-padi', label: 'DStv Padi', priceNgn: 3600 },
    { id: 'dstv-yanga', label: 'DStv Yanga', priceNgn: 5100 },
    { id: 'dstv-confam', label: 'DStv Confam', priceNgn: 9300 },
    { id: 'dstv-compact', label: 'DStv Compact', priceNgn: 15700 },
    { id: 'dstv-compact-plus', label: 'DStv Compact Plus', priceNgn: 25000 },
    { id: 'dstv-premium', label: 'DStv Premium', priceNgn: 37000 },
  ],
  gotv: [
    { id: 'gotv-smallie', label: 'GOtv Smallie', priceNgn: 1575 },
    { id: 'gotv-jinja', label: 'GOtv Jinja', priceNgn: 3300 },
    { id: 'gotv-jolli', label: 'GOtv Jolli', priceNgn: 4850 },
    { id: 'gotv-max', label: 'GOtv Max', priceNgn: 7200 },
    { id: 'gotv-supa', label: 'GOtv Supa', priceNgn: 9600 },
  ],
  startimes: [
    { id: 'nova', label: 'StarTimes Nova', priceNgn: 1900 },
    { id: 'basic', label: 'StarTimes Basic', priceNgn: 3800 },
    { id: 'smart', label: 'StarTimes Smart', priceNgn: 4700 },
    { id: 'classic', label: 'StarTimes Classic', priceNgn: 6200 },
    { id: 'super', label: 'StarTimes Super', priceNgn: 9500 },
  ],
};

export const CLUBKONNECT_BETTING_COMPANIES: Record<string, string> = {
  bet9ja: 'Bet9ja',
  sportybet: 'SportyBet',
  '1xbet': '1xBet',
  betking: 'BetKing',
  msport: 'MSport',
  betway: 'Betway',
  nairabet: 'NairaBet',
  merrybet: 'MerryBet',
  bangbet: 'BangBet',
  paripesa: 'PariPesa',
};

export function getClubkonnectConfigStatus(): ClubkonnectConfigStatus {
  const userId = (process.env.CLUBKONNECT_USER_ID || '').trim();
  const apiKey = (process.env.CLUBKONNECT_API_KEY || '').trim();
  const configured = Boolean(
    userId && apiKey && !PLACEHOLDERS.has(userId) && !PLACEHOLDERS.has(apiKey)
  );
  return { configured };
}

function getClubkonnectCredentials(): { userId: string; apiKey: string } {
  const userId = (process.env.CLUBKONNECT_USER_ID || '').trim();
  const apiKey = (process.env.CLUBKONNECT_API_KEY || '').trim();
  if (!userId || !apiKey || PLACEHOLDERS.has(userId) || PLACEHOLDERS.has(apiKey)) {
    throw new Error('Bill payment gateway is not connected on this server yet.');
  }
  return { userId, apiKey };
}

export interface ClubkonnectDataPlanItem {
  id: string;
  altPlanCode?: string;
  telco: string;
  label: string;
  rawName: string;
  wholesaleNgn: number;
  priceNgn: number;
  isDirect: boolean;
}

interface DataPlansCacheEntry {
  fetchedAt: number;
  plansByNetwork: Record<string, ClubkonnectDataPlanItem[]>;
}

let dataPlansCache: DataPlansCacheEntry | null = null;
const DATA_PLANS_CACHE_TTL_MS = 15 * 60 * 1000;

const NON_DIRECT_PLAN_PATTERN =
  /\b(sme|data\s*share|share|cg|c\.g|corporate|gifting|coupon|awoof|transfer|sme2|sme\s*2)\b/i;

function normalizeClubkonnectNetworkKey(rawKey: string): string | null {
  const cleaned = rawKey.trim().toLowerCase();
  if (cleaned === 'mtn' || cleaned === '01' || cleaned.includes('mtn')) return 'MTN';
  if (cleaned === 'glo' || cleaned === '02' || cleaned.includes('glo')) return 'Glo';
  if (
    cleaned === '9mobile' ||
    cleaned === 'm_9mobile' ||
    cleaned === '03' ||
    cleaned.includes('9mobile') ||
    cleaned.includes('etisalat')
  ) {
    return '9mobile';
  }
  if (cleaned === 'airtel' || cleaned === '04' || cleaned.includes('airtel')) return 'Airtel';
  return null;
}

function cleanDataPlanLabel(rawName: string, telco: string): string {
  const withoutNetwork = rawName
    .replace(new RegExp(`^${telco}\\s*[-:]?\\s*`, 'i'), '')
    .replace(/\s*\(\s*direct\s*\)/gi, '')
    .replace(/\s*-\s*direct\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return withoutNetwork || rawName.trim();
}

function computeRetailDataPriceNgn(wholesaleNgn: number): number {
  const base = Math.max(50, wholesaleNgn);
  // Keep a small sustainable margin (~4% + ₦20) rounded cleanly to the nearest ₦10
  return Math.ceil((base * 1.04 + 20) / 10) * 10;
}

function extractProductsFromNetworkBucket(bucket: unknown): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  const visit = (node: unknown) => {
    if (!node) return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (typeof node === 'object') {
      const rec = node as Record<string, unknown>;
      if (rec.PRODUCT_ID !== undefined || rec.product_id !== undefined) {
        out.push(rec);
        return;
      }
      if (Array.isArray(rec.PRODUCT)) {
        visit(rec.PRODUCT);
      } else if (Array.isArray(rec.product)) {
        visit(rec.product);
      } else if (Array.isArray(rec.DATA)) {
        visit(rec.DATA);
      }
    }
  };
  visit(bucket);
  return out;
}

async function fetchRawClubkonnectPlansPayload(userId: string): Promise<Record<string, unknown> | null> {
  const endpoints = [
    `${CLUBKONNECT_BASE_URL}/APIDatabundlePlansV2.asp?UserID=${encodeURIComponent(userId)}`,
    `${CLUBKONNECT_BASE_URL}/APIDatabundlePlansV3.asp?UserID=${encodeURIComponent(userId)}`,
  ];

  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json, text/plain;q=0.9',
          'User-Agent': 'Twele/1.0',
        },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) continue;
      const text = await res.text();
      if (!text.trim() || looksLikeHtmlOrMarkup(text)) continue;
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && parsed.MOBILE_NETWORK) {
        return parsed;
      }
    } catch {
      // Try next endpoint version
    }
  }
  return null;
}

export async function fetchClubkonnectDataPlans(
  telco: string,
  options?: { forceRefresh?: boolean }
): Promise<ClubkonnectDataPlanItem[]> {
  const normalizedTelco = normalizeClubkonnectNetworkKey(telco) || 'MTN';
  const status = getClubkonnectConfigStatus();
  if (!status.configured) {
    return [];
  }

  if (
    !options?.forceRefresh &&
    dataPlansCache &&
    Date.now() - dataPlansCache.fetchedAt < DATA_PLANS_CACHE_TTL_MS
  ) {
    return dataPlansCache.plansByNetwork[normalizedTelco] || [];
  }

  const { userId } = getClubkonnectCredentials();
  const payload = await fetchRawClubkonnectPlansPayload(userId);
  if (!payload || !payload.MOBILE_NETWORK || typeof payload.MOBILE_NETWORK !== 'object') {
    return dataPlansCache?.plansByNetwork[normalizedTelco] || [];
  }

  const mobileNetworkObj = payload.MOBILE_NETWORK as Record<string, unknown>;
  const plansByNetwork: Record<string, ClubkonnectDataPlanItem[]> = {
    MTN: [],
    Glo: [],
    '9mobile': [],
    Airtel: [],
  };

  for (const [rawNetKey, bucket] of Object.entries(mobileNetworkObj)) {
    const netName = normalizeClubkonnectNetworkKey(rawNetKey);
    if (!netName) continue;

    const rawProducts = extractProductsFromNetworkBucket(bucket);
    const parsedAll: ClubkonnectDataPlanItem[] = [];
    const seenIds = new Set<string>();

    for (const prod of rawProducts) {
      const rawId = String(prod.PRODUCT_ID ?? prod.product_id ?? '').trim();
      const rawCode = String(prod.PRODUCT_CODE ?? prod.product_code ?? '').trim();
      const rawName = String(prod.PRODUCT_NAME ?? prod.product_name ?? '').trim();
      const rawAmt = Number(
        String(prod.PRODUCT_AMOUNT ?? prod.product_amount ?? '').replace(/[^0-9.]/g, '')
      );
      if (!rawId || !rawName || !Number.isFinite(rawAmt) || rawAmt <= 0) continue;
      if (seenIds.has(rawId)) continue;
      seenIds.add(rawId);

      const hasExplicitDirect = /\bdirect\b/i.test(rawName);
      const isNonDirectName = NON_DIRECT_PLAN_PATTERN.test(rawName);
      // On Clubkonnect, numeric IDs ending strictly in ".0" (e.g. 500.0, 1000.0, 2000.0) are SME / Data Share
      const isLegacySmeCode = /^\d+\.0$/.test(rawId) && !hasExplicitDirect;
      const isDirect = hasExplicitDirect || (!isNonDirectName && !isLegacySmeCode);

      parsedAll.push({
        id: rawId,
        altPlanCode: rawCode && rawCode !== rawId ? rawCode : undefined,
        telco: netName,
        label: cleanDataPlanLabel(rawName, netName),
        rawName,
        wholesaleNgn: Math.round(rawAmt),
        priceNgn: computeRetailDataPriceNgn(rawAmt),
        isDirect,
      });
    }

    const directPlans = parsedAll.filter((p) => p.isDirect);
    // Serve Direct plans across all 4 Nigerian networks (MTN, Airtel, Glo, 9mobile) so customers receive official carrier activation SMS
    const chosen = directPlans.length > 0 ? directPlans : parsedAll;

    chosen.sort((a, b) => a.priceNgn - b.priceNgn);
    plansByNetwork[netName] = chosen.slice(0, 24);
  }

  dataPlansCache = {
    fetchedAt: Date.now(),
    plansByNetwork,
  };

  return plansByNetwork[normalizedTelco] || [];
}

export function buildClubkonnectRequestId(): string {
  const ts = Date.now().toString(36);
  const rand = crypto.randomBytes(5).toString('hex');
  return `tw${ts}${rand}`;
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

function resolveCablePackage(
  cableTv: 'dstv' | 'gotv' | 'startimes',
  requestedId: string | undefined,
  amountNgn: number
): CablePackageSpec {
  const packages = CLUBKONNECT_CABLE_PACKAGES[cableTv];
  if (requestedId) {
    const exact = packages.find((p) => p.id === requestedId.trim().toLowerCase());
    if (exact) return exact;
  }
  let closest = packages[0];
  let bestDiff = Math.abs(closest.priceNgn - amountNgn);
  for (const pkg of packages) {
    const diff = Math.abs(pkg.priceNgn - amountNgn);
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = pkg;
    }
  }
  return closest;
}

interface ClubkonnectRawResponse {
  orderid?: string | number;
  OrderID?: string | number;
  requestid?: string;
  RequestID?: string;
  statuscode?: string | number;
  StatusCode?: string | number;
  status?: string;
  Status?: string;
  remark?: string;
  Remark?: string;
  message?: string;
  Message?: string;
  metertoken?: string;
  MeterToken?: string;
  token?: string;
  Token?: string;
  pin?: string;
  Pin?: string;
  units?: string | number;
  Units?: string | number;
  unit?: string | number;
}

function looksLikeHtmlOrMarkup(text: string): boolean {
  return /<!doctype|<html|<head|<body|<title|<\/[a-z]+>/i.test(text);
}

function parseClubkonnectBody(rawText: string): ClubkonnectRawResponse | null {
  const trimmed = rawText.trim();
  if (!trimmed || looksLikeHtmlOrMarkup(trimmed)) return null;
  try {
    const parsed = JSON.parse(trimmed) as ClubkonnectRawResponse;
    if (parsed && typeof parsed === 'object') {
      return parsed;
    }
  } catch {
    // Some Clubkonnect edge errors return plain text status tokens (never HTML)
    return { status: trimmed.slice(0, 120) };
  }
  return null;
}

function isClubkonnectSuccess(resOk: boolean, data: ClubkonnectRawResponse | null): boolean {
  if (!resOk || !data) return false;
  const statusStr = String(data.status || data.Status || '')
    .trim()
    .toUpperCase();
  const statusCode = String(data.statuscode || data.StatusCode || '').trim();

  if (
    statusStr === 'ORDER_RECEIVED' ||
    statusStr === 'ORDER_COMPLETED' ||
    statusStr === 'ORDER_ONHOLD' ||
    statusStr === 'SUCCESS' ||
    statusStr === 'SUCCESSFUL'
  ) {
    return true;
  }
  if (statusCode === '100' || statusCode === '200') {
    return !statusStr.includes('FAIL') && !statusStr.includes('ERROR') && !statusStr.includes('INVALID');
  }
  return false;
}

export class ClubkonnectApiError extends Error {
  readonly customerMessage: string;
  readonly rawDetail: string;
  readonly isCustomerInputError: boolean;

  constructor(params: {
    customerMessage: string;
    rawDetail: string;
    isCustomerInputError: boolean;
  }) {
    super(params.customerMessage);
    this.name = 'ClubkonnectApiError';
    this.customerMessage = params.customerMessage;
    this.rawDetail = params.rawDetail;
    this.isCustomerInputError = params.isCustomerInputError;
  }
}

function resolveClubkonnectCallbackUrl(): string {
  const candidates = [process.env.APP_URL, process.env.PUBLIC_APP_URL, 'https://sms.twele.co'];
  for (const raw of candidates) {
    const trimmed = (raw || '').trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
      return `${parsed.origin}/api/webhooks/clubkonnect`;
    } catch {
      // Try next candidate
    }
  }
  return 'https://sms.twele.co/api/webhooks/clubkonnect';
}

function buildClubkonnectRawDetail(
  data: ClubkonnectRawResponse | null,
  httpStatus: number,
  rawText: string,
  contextTag: string
): string {
  const statusCode = String(data?.statuscode ?? data?.StatusCode ?? '').trim();
  const statusStr = String(data?.status ?? data?.Status ?? '').trim();
  const remark = String(data?.remark ?? data?.Remark ?? data?.message ?? data?.Message ?? '').trim();
  const parts: string[] = [`HTTP ${httpStatus}`];
  if (contextTag) parts.push(contextTag);
  if (statusCode) parts.push(`code=${statusCode}`);
  if (statusStr) parts.push(`status=${statusStr}`);
  if (remark && remark.toUpperCase() !== statusStr.toUpperCase()) {
    parts.push(`remark=${remark}`);
  }
  if (!statusCode && !statusStr && !remark) {
    const snippet = rawText.replace(/\s+/g, ' ').trim().slice(0, 140);
    parts.push(snippet ? `raw=${snippet}` : 'empty_response');
  }
  return parts.join(' | ').slice(0, 260);
}

function classifyClubkonnectFailure(data: ClubkonnectRawResponse | null): {
  customerMessage: string;
  isCustomerInputError: boolean;
} {
  const statusStr = String(data?.status || data?.Status || '').trim();
  const remark = String(data?.remark || data?.Remark || data?.message || data?.Message || '').trim();
  const combined = `${statusStr} ${remark}`.toUpperCase();

  if (/INVALID_MOBILENUMBER|INVALID_PHONE/.test(combined)) {
    return {
      customerMessage:
        'The phone number entered was rejected by the mobile network. Please check the number.',
      isCustomerInputError: true,
    };
  }
  if (/INVALID_AMOUNT|MINIMUM_AMOUNT|BELOW_MINIMUM/.test(combined)) {
    return {
      customerMessage:
        'The entered amount is below the network minimum. Please enter at least ₦100.',
      isCustomerInputError: true,
    };
  }
  if (/INVALID_METER|INVALID_SMARTCARD|INVALID_CUSTOMER/.test(combined)) {
    return {
      customerMessage:
        'The account or meter number could not be verified. Please double-check and try again.',
      isCustomerInputError: true,
    };
  }

  // Universal customer shielding: never leak upstream balances, internal codes, or raw vendor remarks
  return {
    customerMessage:
      'Network gateway is temporarily busy. Your wallet has been refunded. Please try again in a few moments.',
    isCustomerInputError: false,
  };
}

export async function executeClubkonnectPurchase(
  input: ClubkonnectPurchaseInput
): Promise<ClubkonnectPurchaseResult> {
  const { userId, apiKey } = getClubkonnectCredentials();
  const phone = normalizeNigerianPhone(input.phone || '08000000000');
  const callbackUrl = resolveClubkonnectCallbackUrl();

  let endpointPath = '';
  const params = new URLSearchParams();
  params.set('UserID', userId);
  params.set('APIKey', apiKey);
  params.set('RequestID', input.requestId);
  params.set('CallBackURL', callbackUrl);

  let fulfillmentLabel = 'Transaction Reference';
  let subtitle = 'Instant VTU delivery confirmed';
  let isElectricity = false;
  let discoName: string | null = null;
  let resolvedMeterType: '01' | '02' = input.meterType === '02' ? '02' : '01';
  let primaryDataPlan = '';
  let fallbackDataPlan = '';

  if (input.mode === 'airtime') {
    const mobileNetwork = CLUBKONNECT_NETWORK_CODES[input.telco || 'MTN'];
    if (!mobileNetwork) {
      throw new Error('Unsupported Nigerian mobile network selected.');
    }
    endpointPath = '/APIAirtimeV1.asp';
    params.set('MobileNetwork', mobileNetwork);
    params.set('Amount', String(Math.round(input.amountNgn)));
    params.set('MobileNumber', phone);
    fulfillmentLabel = 'Airtime Reference';
    subtitle = `${input.telco || 'Mobile'} direct airtime delivered`;
  } else if (input.mode === 'data') {
    const mobileNetwork = CLUBKONNECT_NETWORK_CODES[input.telco || 'MTN'];
    if (!mobileNetwork) {
      throw new Error('Unsupported Nigerian mobile network selected.');
    }
    const explicitCode = (input.dataPlanCode || '').trim();
    const bundleKey = (input.bundleId || '1gb').trim().toLowerCase();
    primaryDataPlan =
      explicitCode ||
      DEFAULT_DATA_PLAN_CODES[mobileNetwork]?.[bundleKey] ||
      DEFAULT_DATA_PLAN_CODES['01'][bundleKey];
    if (!primaryDataPlan) {
      throw new Error('Selected data bundle plan is not available.');
    }
    const altCode = (input.altDataPlanCode || '').trim();
    if (altCode && altCode !== primaryDataPlan) {
      fallbackDataPlan = altCode;
    }
    endpointPath = '/APIDatabundleV1.asp';
    params.set('MobileNetwork', mobileNetwork);
    params.set('DataPlan', primaryDataPlan);
    params.set('MobileNumber', phone);
    fulfillmentLabel = 'Data Plan Reference';
    subtitle = `${input.telco || 'Mobile'} direct data plan activated`;
  } else if (input.mode === 'betting') {
    const providerKey = (input.bettingProviderId || '').trim().toLowerCase();
    const bettingCompany = CLUBKONNECT_BETTING_COMPANIES[providerKey];
    if (!bettingCompany) {
      throw new Error('Unsupported betting platform selected.');
    }
    const customerId = (input.bettingCustomerId || '').trim();
    if (customerId.length < 3) {
      throw new Error('Enter a valid betting account ID.');
    }
    endpointPath = '/APIBettingV1.asp';
    params.set('BettingCompany', bettingCompany);
    params.set('CustomerID', customerId);
    params.set('Amount', String(Math.round(input.amountNgn)));
    fulfillmentLabel = 'Betting Top-Up Reference';
    subtitle = `${bettingCompany} wallet credited`;
  } else {
    const providerKey = (input.billProviderId || '').trim().toLowerCase();
    const accountNo = (input.billAccountNumber || '').trim();
    if (accountNo.length < 8) {
      throw new Error('Enter a valid meter or smartcard number.');
    }

    if (providerKey === 'dstv' || providerKey === 'gotv' || providerKey === 'startimes') {
      const pkg = resolveCablePackage(providerKey, input.cablePackageId, input.amountNgn);
      endpointPath = '/APICableTVV1.asp';
      params.set('CableTV', providerKey);
      params.set('Package', pkg.id);
      params.set('SmartCardNo', accountNo);
      params.set('PhoneNo', phone);
      fulfillmentLabel = 'Cable TV Reference';
      subtitle = `${pkg.label} subscription renewed`;
    } else {
      const disco = CLUBKONNECT_DISCOS[providerKey];
      if (!disco) {
        throw new Error('Unsupported electricity DISCO or cable biller selected.');
      }
      isElectricity = true;
      discoName = disco.name;
      endpointPath = '/APIElectricityV1.asp';
      params.set('ElectricCompany', disco.code);
      params.set('MeterNo', accountNo);
      params.set('Amount', String(Math.round(input.amountNgn)));
      params.set('PhoneNo', phone);
      params.set('MeterType', resolvedMeterType);
      fulfillmentLabel = resolvedMeterType === '01' ? 'Prepaid Meter Token' : 'Electricity Reference';
      subtitle = `${disco.name} ${resolvedMeterType === '01' ? 'Prepaid' : 'Postpaid'} payment confirmed`;
    }
  }

  const executeAttempt = async (attemptParams: URLSearchParams) => {
    const targetUrl = `${CLUBKONNECT_BASE_URL}${endpointPath}?${attemptParams.toString()}`;
    const res = await fetch(targetUrl, {
      method: 'GET',
      headers: { Accept: 'application/json, text/plain;q=0.9' },
      signal: AbortSignal.timeout(25000),
    });
    const rawText = await res.text().catch(() => '');
    const data = parseClubkonnectBody(rawText);
    return { res, rawText, data };
  };

  let { res, rawText, data } = await executeAttempt(params);
  let activePlanUsed = primaryDataPlan;

  // Automatic single retry with PRODUCT_CODE when Clubkonnect rejects PRODUCT_ID with a plan-code error
  if (!isClubkonnectSuccess(res.ok, data) && input.mode === 'data' && fallbackDataPlan) {
    const errText = `${String(data?.status || data?.Status || '')} ${String(data?.remark || data?.Remark || '')}`.toUpperCase();
    if (/INVALID_DATAPLAN|INVALID_PRODUCT|INVALID_PLAN|DATAPLAN_NOT_FOUND|PLAN_NOT_AVAILABLE/.test(errText)) {
      const retryParams = new URLSearchParams(params);
      retryParams.set('DataPlan', fallbackDataPlan);
      retryParams.set('RequestID', `${input.requestId}b`);
      activePlanUsed = fallbackDataPlan;
      const retryAttempt = await executeAttempt(retryParams);
      res = retryAttempt.res;
      rawText = retryAttempt.rawText;
      data = retryAttempt.data;
    }
  }

  if (!isClubkonnectSuccess(res.ok, data)) {
    const { customerMessage, isCustomerInputError } = classifyClubkonnectFailure(data);
    const contextTag =
      input.mode === 'data'
        ? `${endpointPath} plan=${activePlanUsed}`
        : endpointPath;
    const rawDetail = buildClubkonnectRawDetail(data, res.status, rawText, contextTag);
    throw new ClubkonnectApiError({
      customerMessage,
      rawDetail,
      isCustomerInputError,
    });
  }

  const providerRef = String(
    data?.orderid || data?.OrderID || data?.requestid || data?.RequestID || input.requestId
  ).trim();

  const rawToken = String(
    data?.metertoken ||
      data?.MeterToken ||
      data?.token ||
      data?.Token ||
      data?.pin ||
      data?.Pin ||
      ''
  )
    .replace(/^(Token|Pin)\s*:\s*/i, '')
    .trim();

  const rawUnits = data?.units ?? data?.Units ?? data?.unit ?? null;
  const units =
    rawUnits !== null && rawUnits !== undefined && String(rawUnits).trim()
      ? String(rawUnits).trim()
      : null;

  const statusUpper = String(data?.status || data?.Status || '').toUpperCase();
  const status: 'delivered' | 'pending' =
    statusUpper === 'ORDER_RECEIVED' || statusUpper === 'ORDER_ONHOLD' ? 'pending' : 'delivered';

  return {
    providerRef,
    requestId: input.requestId,
    status,
    fulfillmentLabel,
    fulfillmentCode: rawToken || providerRef,
    subtitle,
    isElectricity,
    meterToken: isElectricity ? rawToken || null : null,
    units,
    meterNo: isElectricity ? (input.billAccountNumber || '').trim() : null,
    meterType: isElectricity ? resolvedMeterType : undefined,
    discoName,
  };
}

export interface ClubkonnectBalanceResult {
  available: boolean;
  balanceNgn: number | null;
  formatted: string;
  rawStatus?: string;
}

function extractBalanceNumberFromJson(obj: unknown, depth = 0): number | null {
  if (depth > 2 || !obj || typeof obj !== 'object') return null;
  const record = obj as Record<string, unknown>;
  for (const [k, v] of Object.entries(record)) {
    if (/^(wallet[_-]?balance|balance|available[_-]?balance|credit[_-]?balance|amount)$/i.test(k.trim())) {
      if (typeof v === 'number' && Number.isFinite(v)) return v;
      if (typeof v === 'string' && v.trim()) {
        const cleaned = v.replace(/[^0-9.-]/g, '');
        const num = Number(cleaned);
        if (cleaned !== '' && Number.isFinite(num)) return num;
      }
    }
  }
  for (const v of Object.values(record)) {
    if (v && typeof v === 'object') {
      const nested = extractBalanceNumberFromJson(v, depth + 1);
      if (nested !== null) return nested;
    }
  }
  return null;
}

export async function getClubkonnectWalletBalance(): Promise<ClubkonnectBalanceResult> {
  const cfg = getClubkonnectConfigStatus();
  if (!cfg.configured) {
    return {
      available: false,
      balanceNgn: null,
      formatted: '₦0',
      rawStatus: 'NOT_CONFIGURED',
    };
  }

  const { userId, apiKey } = getClubkonnectCredentials();
  const params = new URLSearchParams({ UserID: userId, APIKey: apiKey });
  const url = `${CLUBKONNECT_BASE_URL}/APIWalletBalanceV1.asp?${params.toString()}`;

  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json, text/plain;q=0.9' },
    signal: AbortSignal.timeout(8000),
  });

  const rawText = (await res.text().catch(() => '')).trim();
  if (!res.ok) {
    throw new Error(`Clubkonnect HTTP ${res.status}`);
  }

  let balanceNum: number | null = null;
  try {
    const parsed = JSON.parse(rawText) as unknown;
    if (typeof parsed === 'number' && Number.isFinite(parsed)) {
      balanceNum = parsed;
    } else if (typeof parsed === 'string') {
      const cleaned = parsed.replace(/[^0-9.-]/g, '');
      const num = Number(cleaned);
      if (cleaned !== '' && Number.isFinite(num)) balanceNum = num;
    } else {
      balanceNum = extractBalanceNumberFromJson(parsed);
    }
  } catch {
    // Fallback to plain-text numeric extraction below
  }

  if (balanceNum === null) {
    const labeledMatch = rawText.match(
      /(?:wallet[_\s-]?balance|balance)\s*[:=]\s*["']?(?:₦|NGN\s*)?([\d,]+(?:\.\d+)?)/i
    );
    const genericMatch = labeledMatch || rawText.match(/([\d,]+(?:\.\d+)?)/);
    if (genericMatch) {
      const num = Number(genericMatch[1].replace(/,/g, ''));
      if (Number.isFinite(num)) balanceNum = num;
    }
  }

  if (balanceNum === null) {
    if (/INVALID|ERROR|FAIL|DENIED/i.test(rawText)) {
      throw new Error(`Clubkonnect error: ${rawText.slice(0, 120)}`);
    }
    return {
      available: true,
      balanceNgn: null,
      formatted: 'Connected',
      rawStatus: rawText.slice(0, 120),
    };
  }

  const hasFraction = Math.abs(balanceNum - Math.round(balanceNum)) >= 0.01;
  const formatted = `₦${balanceNum.toLocaleString('en-NG', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  })}`;

  return {
    available: true,
    balanceNgn: balanceNum,
    formatted,
    rawStatus: 'OK',
  };
}

export interface ClubkonnectOrderQueryResult {
  checked: boolean;
  providerRef: string;
  status: 'completed' | 'pending' | 'failed' | 'unknown';
  rawStatus: string;
  remark: string;
  meterToken?: string | null;
}

export async function queryClubkonnectOrderStatus(input: {
  orderId?: string;
  requestId?: string;
}): Promise<ClubkonnectOrderQueryResult> {
  const cfg = getClubkonnectConfigStatus();
  if (!cfg.configured) {
    return {
      checked: false,
      providerRef: input.orderId || input.requestId || '',
      status: 'unknown',
      rawStatus: 'NOT_CONFIGURED',
      remark: 'Clubkonnect credentials are not configured on this server.',
    };
  }

  const { userId, apiKey } = getClubkonnectCredentials();
  const params = new URLSearchParams({ UserID: userId, APIKey: apiKey });
  if (input.orderId && /^\d+$/.test(input.orderId.trim())) {
    params.set('OrderID', input.orderId.trim());
  } else if (input.requestId && input.requestId.trim()) {
    params.set('RequestID', input.requestId.trim());
  } else if (input.orderId && input.orderId.trim()) {
    params.set('RequestID', input.orderId.trim());
  } else {
    throw new Error('OrderID or RequestID is required to query Clubkonnect.');
  }

  const url = `${CLUBKONNECT_BASE_URL}/APIQueryV1.asp?${params.toString()}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json, text/plain;q=0.9' },
    signal: AbortSignal.timeout(10000),
  });

  const rawText = (await res.text().catch(() => '')).trim();
  const parsed = parseClubkonnectBody(rawText);
  const rawStatus = String(
    parsed?.status || parsed?.Status || parsed?.statuscode || parsed?.StatusCode || rawText || 'UNKNOWN'
  ).trim();
  const remark = String(
    parsed?.remark || parsed?.Remark || parsed?.message || parsed?.Message || rawStatus
  ).trim();
  const token = String(
    parsed?.metertoken || parsed?.MeterToken || parsed?.token || parsed?.Token || ''
  ).trim();

  const upper = rawStatus.toUpperCase();
  let status: ClubkonnectOrderQueryResult['status'] = 'unknown';
  if (
    upper.includes('COMPLETED') ||
    upper.includes('SUCCESS') ||
    upper === '200'
  ) {
    status = 'completed';
  } else if (
    upper.includes('RECEIVED') ||
    upper.includes('ONHOLD') ||
    upper.includes('PENDING') ||
    upper.includes('PROCESS') ||
    upper === '100'
  ) {
    status = 'pending';
  } else if (
    upper.includes('CANCEL') ||
    upper.includes('FAIL') ||
    upper.includes('INVALID') ||
    upper.includes('REFUND') ||
    upper.includes('ERROR')
  ) {
    status = 'failed';
  }

  return {
    checked: true,
    providerRef: String(parsed?.orderid || parsed?.OrderID || input.orderId || input.requestId || ''),
    status,
    rawStatus: rawStatus.slice(0, 120),
    remark: remark.slice(0, 240),
    meterToken: token || null,
  };
}

export interface VerifyClubkonnectAccountInput {
  type: 'electricity' | 'cable';
  providerId: string;
  accountNumber: string;
  meterType?: '01' | '02';
}

export interface VerifyClubkonnectAccountResult {
  verified: boolean;
  customerName?: string;
  customerAddress?: string;
  accountNumber: string;
  providerId: string;
  providerName: string;
  error?: string;
}

export async function verifyClubkonnectAccount(
  input: VerifyClubkonnectAccountInput
): Promise<VerifyClubkonnectAccountResult> {
  const accountNumber = (input.accountNumber || '').trim();
  if (!accountNumber || accountNumber.length < 6) {
    return {
      verified: false,
      accountNumber,
      providerId: input.providerId,
      providerName: input.providerId,
      error: 'Please enter a valid account or meter number.',
    };
  }

  const cfg = getClubkonnectConfigStatus();
  if (!cfg.configured) {
    // Graceful simulation fallback when live Clubkonnect API keys are not supplied in development
    const providerName =
      input.type === 'electricity'
        ? (CLUBKONNECT_DISCOS[input.providerId]?.name || input.providerId.toUpperCase())
        : (input.providerId.toUpperCase());
    return {
      verified: true,
      customerName: 'Verified Customer (Test Account)',
      customerAddress: 'Plot 14 Victoria Island, Lagos',
      accountNumber,
      providerId: input.providerId,
      providerName,
    };
  }

  const { userId, apiKey } = getClubkonnectCredentials();
  try {
    if (input.type === 'electricity') {
      const disco = CLUBKONNECT_DISCOS[input.providerId];
      if (!disco) {
        return {
          verified: false,
          accountNumber,
          providerId: input.providerId,
          providerName: input.providerId,
          error: 'Unsupported electricity distribution company.',
        };
      }
      const meterType = input.meterType === '02' ? '02' : '01';
      const params = new URLSearchParams({
        UserID: userId,
        APIKey: apiKey,
        ElectricCompany: disco.code,
        MeterNo: accountNumber,
        MeterType: meterType,
      });
      const url = `${CLUBKONNECT_BASE_URL}/APIVerifyElectricityV1.asp?${params.toString()}`;
      const res = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json, text/plain;q=0.9' },
        signal: AbortSignal.timeout(15000),
      });
      const rawText = (await res.text().catch(() => '')).trim();
      const parsed = parseClubkonnectBody(rawText);
      const parsedRecord = (parsed || {}) as Record<string, unknown>;

      const customerName = String(
        parsedRecord.customer_name ||
          parsedRecord.Customer_Name ||
          parsedRecord.customername ||
          parsedRecord.CustomerName ||
          parsedRecord.name ||
          parsedRecord.Name ||
          ''
      ).trim();
      const customerAddress = String(
        parsedRecord.customer_address ||
          parsedRecord.Customer_Address ||
          parsedRecord.address ||
          parsedRecord.Address ||
          ''
      ).trim();
      const statusStr = String(parsedRecord.status || parsedRecord.Status || '').toUpperCase();

      if (
        customerName &&
        !/INVALID|ERROR|NOT_FOUND|FAIL/i.test(customerName) &&
        !/INVALID|FAIL|400|404/i.test(statusStr)
      ) {
        return {
          verified: true,
          customerName,
          customerAddress: customerAddress || undefined,
          accountNumber,
          providerId: input.providerId,
          providerName: disco.name,
        };
      }

      return {
        verified: false,
        accountNumber,
        providerId: input.providerId,
        providerName: disco.name,
        error: 'Unable to verify meter number. Please verify the digits and meter type.',
      };
    } else {
      // Cable TV
      const cableTv = input.providerId.toLowerCase();
      if (!['dstv', 'gotv', 'startimes'].includes(cableTv)) {
        return {
          verified: false,
          accountNumber,
          providerId: input.providerId,
          providerName: input.providerId,
          error: 'Unsupported cable TV provider.',
        };
      }
      const params = new URLSearchParams({
        UserID: userId,
        APIKey: apiKey,
        CableTV: cableTv,
        SmartCardNo: accountNumber,
      });
      const url = `${CLUBKONNECT_BASE_URL}/APIVerifyCableTVV1.asp?${params.toString()}`;
      const res = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json, text/plain;q=0.9' },
        signal: AbortSignal.timeout(15000),
      });
      const rawText = (await res.text().catch(() => '')).trim();
      const parsed = parseClubkonnectBody(rawText);
      const parsedRecord = (parsed || {}) as Record<string, unknown>;

      const customerName = String(
        parsedRecord.customer_name ||
          parsedRecord.Customer_Name ||
          parsedRecord.customername ||
          parsedRecord.CustomerName ||
          parsedRecord.name ||
          parsedRecord.Name ||
          ''
      ).trim();
      const statusStr = String(parsedRecord.status || parsedRecord.Status || '').toUpperCase();

      if (
        customerName &&
        !/INVALID|ERROR|NOT_FOUND|FAIL/i.test(customerName) &&
        !/INVALID|FAIL|400|404/i.test(statusStr)
      ) {
        return {
          verified: true,
          customerName,
          accountNumber,
          providerId: input.providerId,
          providerName: cableTv.toUpperCase(),
        };
      }

      return {
        verified: false,
        accountNumber,
        providerId: input.providerId,
        providerName: cableTv.toUpperCase(),
        error: 'Unable to verify smartcard/IUC number. Please check the digits and try again.',
      };
    }
  } catch {
    return {
      verified: false,
      accountNumber,
      providerId: input.providerId,
      providerName: input.providerId,
      error: 'Account verification is temporarily unavailable. Please try again shortly.',
    };
  }
}


