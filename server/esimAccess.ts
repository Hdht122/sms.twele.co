import crypto from 'crypto';

const ESIM_ACCESS_BASE_URL = 'https://api.esimaccess.com/api/v1/open';
const PLACEHOLDERS = new Set([
  '',
  'YOUR_ESIM_ACCESS_KEY',
  'YOUR_ESIM_ACCESS_SECRET',
  'CHANGE_ME',
]);

export interface EsimAccessConfigStatus {
  configured: boolean;
  provider: 'esimaccess';
  hasSecret: boolean;
}

export interface EsimAccessBalanceResult {
  configured: boolean;
  available: boolean;
  balanceUsd: number | null;
  formatted: string;
}

export interface EsimAccessPackageItem {
  packageCode: string;
  slug: string;
  name: string;
  locationCode: string;
  locationName: string;
  dataGb: number;
  validityDays: number;
  priceRaw: number;
  priceUsd: number;
  speed: string;
}

export interface EsimAccessProvisionedProfile {
  orderNo: string;
  iccid: string;
  lpaString: string;
  smdpAddress: string;
  activationCode: string;
  qrCodeUrl: string | null;
}

interface PackageCacheEntry {
  fetchedAt: number;
  items: EsimAccessPackageItem[];
}

const PACKAGE_CACHE = new Map<string, PackageCacheEntry>();
const PACKAGE_CACHE_TTL_MS = 10 * 60 * 1000;

export interface EsimAccessDiagnosticResult {
  keyDetected: boolean;
  secretDetected: boolean;
  matchedKeyEnvName: string | null;
  matchedSecretEnvName: string | null;
  detectedEsimEnvNames: string[];
  configured: boolean;
  balanceAvailable: boolean;
  balanceUsd: number | null;
  balanceFormatted: string;
  packageCount: number;
  latencyMs: number;
  error: string | null;
}

const ACCESS_KEY_ENV_CANDIDATES = [
  'ESIM_ACCESS_KEY',
  'ESIM_ACCESS_CODE',
  'ESIMACCESS_ACCESS_CODE',
  'ESIMACCESS_KEY',
  'ESIM_ACCESS_API_KEY',
  'ESIMACCESS_API_KEY',
  'ESIM_API_KEY',
  'ESIM_KEY',
  'RT_ACCESS_CODE',
] as const;

const SECRET_KEY_ENV_CANDIDATES = [
  'ESIM_ACCESS_SECRET',
  'ESIM_ACCESS_SECRET_KEY',
  'ESIM_SECRET_KEY',
  'ESIMACCESS_SECRET_KEY',
  'ESIMACCESS_SECRET',
  'ESIM_SECRET',
  'RT_SECRET_KEY',
] as const;

function cleanEnvValue(raw?: string): string {
  const trimmed = (raw || '').trim().replace(/^['"]|['"]$/g, '').trim();
  return PLACEHOLDERS.has(trimmed) ? '' : trimmed;
}

function resolveEnvCandidate(candidates: readonly string[]): {
  value: string;
  envName: string | null;
} {
  for (const name of candidates) {
    const cleaned = cleanEnvValue(process.env[name]);
    if (cleaned) {
      return { value: cleaned, envName: name };
    }
  }
  return { value: '', envName: null };
}

function listDetectedEsimEnvNames(): string[] {
  return Object.keys(process.env)
    .filter((name) => {
      if (!/esim|airalo|rt_access|rt_secret/i.test(name)) return false;
      return cleanEnvValue(process.env[name]).length > 0;
    })
    .sort()
    .slice(0, 12);
}

function readAccessKey(): string {
  return resolveEnvCandidate(ACCESS_KEY_ENV_CANDIDATES).value;
}

function readSecretKey(): string {
  return resolveEnvCandidate(SECRET_KEY_ENV_CANDIDATES).value;
}

export function getEsimAccessConfigStatus(): EsimAccessConfigStatus {
  const accessKey = readAccessKey();
  const secretKey = readSecretKey();
  return {
    configured: Boolean(accessKey),
    provider: 'esimaccess',
    hasSecret: Boolean(secretKey),
  };
}

function buildEsimAccessHeaders(rawBody: string): Record<string, string> {
  const accessCode = readAccessKey();
  const secretKey = readSecretKey();
  const timestamp = String(Date.now());
  const requestId = crypto.randomUUID();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'RT-AccessCode': accessCode,
    'RT-Timestamp': timestamp,
    'RT-RequestID': requestId,
  };
  if (secretKey) {
    const signInput = `${timestamp}${requestId}${accessCode}${rawBody}`;
    // eSIM Access API requires lowercase hexadecimal HMAC-SHA256 digest
    const signature = crypto
      .createHmac('sha256', secretKey)
      .update(signInput)
      .digest('hex')
      .toLowerCase();
    headers['RT-Signature'] = signature;
  }
  return headers;
}

async function callEsimAccessApi<T>(
  endpointPath: string,
  payload: Record<string, unknown>,
  timeoutMs = 15_000
): Promise<T> {
  const status = getEsimAccessConfigStatus();
  if (!status.configured) {
    throw new Error('Travel eSIM provider (ESIM_ACCESS_KEY) is not configured on this server.');
  }

  const rawBody = JSON.stringify(payload);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${ESIM_ACCESS_BASE_URL}${endpointPath}`, {
      method: 'POST',
      headers: buildEsimAccessHeaders(rawBody),
      body: rawBody,
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed: {
      success?: boolean;
      errorCode?: string | null;
      errorMsg?: string | null;
      obj?: T;
    } = {};
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error(`eSIM Access returned an invalid response (HTTP ${res.status}).`);
    }

    if (!res.ok || parsed.success === false) {
      const msg =
        parsed.errorMsg ||
        (parsed.errorCode ? `eSIM Access error ${parsed.errorCode}` : '') ||
        `eSIM Access request failed (HTTP ${res.status}).`;
      throw new Error(msg);
    }

    return parsed.obj as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function getEsimAccessBalance(): Promise<EsimAccessBalanceResult> {
  const status = getEsimAccessConfigStatus();
  if (!status.configured) {
    return {
      configured: false,
      available: false,
      balanceUsd: null,
      formatted: 'Not configured',
    };
  }
  try {
    const obj = await callEsimAccessApi<{ balance?: number }>('/balance/query', {}, 10_000);
    const raw = Number(obj?.balance);
    if (!Number.isFinite(raw)) {
      return {
        configured: true,
        available: false,
        balanceUsd: null,
        formatted: 'Unavailable',
      };
    }
    // eSIM Access reports balances in 1/10,000 USD units (e.g., 10000 = $1.00)
    const balanceUsd = Math.round((raw / 10000) * 100) / 100;
    return {
      configured: true,
      available: true,
      balanceUsd,
      formatted: `$${balanceUsd.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`,
    };
  } catch {
    return {
      configured: true,
      available: false,
      balanceUsd: null,
      formatted: 'Unavailable',
    };
  }
}

export async function runEsimAccessDiagnostic(): Promise<EsimAccessDiagnosticResult> {
  const startedAt = Date.now();
  const keyMatch = resolveEnvCandidate(ACCESS_KEY_ENV_CANDIDATES);
  const secretMatch = resolveEnvCandidate(SECRET_KEY_ENV_CANDIDATES);
  const detectedEsimEnvNames = listDetectedEsimEnvNames();

  if (!keyMatch.value) {
    const extraHint =
      detectedEsimEnvNames.length > 0
        ? ` Found unrecognized eSIM env var(s): ${detectedEsimEnvNames.join(', ')}. Rename to ESIM_ACCESS_KEY and ESIM_ACCESS_SECRET.`
        : ' No eSIM env vars exist on this running server revision yet. Add ESIM_ACCESS_KEY and ESIM_ACCESS_SECRET in your deployment environment and deploy a new revision.';
    return {
      keyDetected: false,
      secretDetected: Boolean(secretMatch.value),
      matchedKeyEnvName: null,
      matchedSecretEnvName: secretMatch.envName,
      detectedEsimEnvNames,
      configured: false,
      balanceAvailable: false,
      balanceUsd: null,
      balanceFormatted: 'Not configured',
      packageCount: 0,
      latencyMs: Date.now() - startedAt,
      error: `ESIM_ACCESS_KEY is not detected on this server.${extraHint}`,
    };
  }

  let balanceAvailable = false;
  let balanceUsd: number | null = null;
  let balanceFormatted = 'Unavailable';
  let packageCount = 0;
  let error: string | null = null;

  try {
    const obj = await callEsimAccessApi<{ balance?: number }>('/balance/query', {}, 12_000);
    const raw = Number(obj?.balance);
    if (Number.isFinite(raw)) {
      balanceUsd = Math.round((raw / 10000) * 100) / 100;
      balanceAvailable = true;
      balanceFormatted = `$${balanceUsd.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
    }
  } catch (err) {
    error = err instanceof Error ? err.message : 'Unable to query eSIM Access balance.';
  }

  try {
    const packages = await listEsimAccessPackages('US');
    packageCount = packages.length;
  } catch (err) {
    if (!error) {
      error = err instanceof Error ? err.message : 'Unable to fetch eSIM Access packages.';
    }
  }

  if (error && !secretMatch.value && /sign|auth|header|token|101001|101002|101003/i.test(error)) {
    error = `${error} Also set ESIM_ACCESS_SECRET so signed requests succeed.`;
  }

  return {
    keyDetected: true,
    secretDetected: Boolean(secretMatch.value),
    matchedKeyEnvName: keyMatch.envName,
    matchedSecretEnvName: secretMatch.envName,
    detectedEsimEnvNames,
    configured: true,
    balanceAvailable,
    balanceUsd,
    balanceFormatted,
    packageCount,
    latencyMs: Date.now() - startedAt,
    error,
  };
}

export async function listEsimAccessPackages(
  locationCode = ''
): Promise<EsimAccessPackageItem[]> {
  const cacheKey = locationCode.trim().toUpperCase() || '__ALL__';
  const cached = PACKAGE_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < PACKAGE_CACHE_TTL_MS) {
    return cached.items;
  }

  const body: Record<string, unknown> = {
    type: 'BASE',
    locationCode: locationCode.trim().toUpperCase(),
    slug: '',
    packageCode: '',
    iccid: '',
  };

  const obj = await callEsimAccessApi<{
    packageList?: Array<{
      packageCode?: string;
      slug?: string;
      name?: string;
      price?: number;
      volume?: number;
      duration?: number;
      durationUnit?: string;
      location?: string;
      locationCode?: string;
      speed?: string;
    }>;
  }>('/package/list', body, 18_000);

  const rawList = Array.isArray(obj?.packageList) ? obj.packageList : [];
  const items: EsimAccessPackageItem[] = [];

  for (const entry of rawList) {
    const packageCode = String(entry.packageCode || '').trim();
    const priceRaw = Number(entry.price);
    const volumeBytes = Number(entry.volume);
    const durationDays = Number(entry.duration);
    if (!packageCode || !Number.isFinite(priceRaw) || priceRaw <= 0) continue;

    const priceUsd = Math.round((priceRaw / 10000) * 100) / 100;
    const dataGb = Number.isFinite(volumeBytes) && volumeBytes > 0
      ? Math.round((volumeBytes / (1024 * 1024 * 1024)) * 10) / 10
      : 1;
    const rawLoc = String(entry.locationCode || entry.location || 'GL')
      .split(',')[0]
      .trim()
      .toUpperCase();
    const name = String(entry.name || `${rawLoc} ${dataGb}GB ${durationDays || 7}D`).trim();

    items.push({
      packageCode,
      slug: String(entry.slug || packageCode).trim(),
      name,
      locationCode: rawLoc || 'GL',
      locationName: String(entry.location || rawLoc || 'Global').trim(),
      dataGb: dataGb > 0 ? dataGb : 1,
      validityDays: Number.isFinite(durationDays) && durationDays > 0 ? durationDays : 7,
      priceRaw: Math.round(priceRaw),
      priceUsd,
      speed: String(entry.speed || '4G/5G').trim(),
    });
  }

  PACKAGE_CACHE.set(cacheKey, { fetchedAt: Date.now(), items });
  return items;
}

function parseLpaString(rawAc: string): {
  lpaString: string;
  smdpAddress: string;
  activationCode: string;
} {
  const clean = rawAc.trim();
  if (clean.toUpperCase().startsWith('LPA:1$')) {
    const parts = clean.split('$');
    return {
      lpaString: clean,
      smdpAddress: parts[1] || 'rsp.esimaccess.com',
      activationCode: parts[2] || clean,
    };
  }
  return {
    lpaString: clean,
    smdpAddress: 'rsp.esimaccess.com',
    activationCode: clean,
  };
}

function sanitizeSafeQrUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('https://')) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export async function orderEsimAccessPackage(input: {
  packageCode: string;
  transactionId: string;
  priceRaw: number;
}): Promise<EsimAccessProvisionedProfile> {
  const orderObj = await callEsimAccessApi<{ orderNo?: string }>(
    '/esim/order',
    {
      transactionId: input.transactionId,
      amount: input.priceRaw,
      packageInfoList: [
        {
          packageCode: input.packageCode,
          count: 1,
          price: input.priceRaw,
        },
      ],
    },
    20_000
  );

  const orderNo = String(orderObj?.orderNo || '').trim();
  if (!orderNo) {
    throw new Error('eSIM Access did not return an order number.');
  }

  // Poll /esim/query briefly until profile allocation completes
  for (let attempt = 0; attempt < 5; attempt += 1) {
    if (attempt > 0) {
      await new Promise((resolve) => setTimeout(resolve, 1200));
    }
    try {
      const queryObj = await callEsimAccessApi<{
        esimList?: Array<{
          iccid?: string;
          ac?: string;
          qrCodeUrl?: string;
          smdpStatus?: string;
        }>;
      }>(
        '/esim/query',
        {
          orderNo,
          iccid: '',
          pager: { pageNum: 1, pageSize: 5 },
        },
        12_000
      );
      const profile = Array.isArray(queryObj?.esimList) ? queryObj.esimList[0] : null;
      if (profile && (profile.ac || profile.iccid)) {
        const parsedAc = parseLpaString(String(profile.ac || ''));
        return {
          orderNo,
          iccid: String(profile.iccid || orderNo).trim(),
          lpaString: parsedAc.lpaString || `LPA:1$${parsedAc.smdpAddress}$${parsedAc.activationCode}`,
          smdpAddress: parsedAc.smdpAddress,
          activationCode: parsedAc.activationCode,
          qrCodeUrl: sanitizeSafeQrUrl(profile.qrCodeUrl),
        };
      }
    } catch {
      // Retry on transient allocation delay
    }
  }

  return {
    orderNo,
    iccid: orderNo,
    lpaString: '',
    smdpAddress: 'Pending allocation',
    activationCode: orderNo,
    qrCodeUrl: null,
  };
}
