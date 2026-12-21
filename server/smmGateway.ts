export type SocialPlatformId =
  | 'instagram'
  | 'tiktok'
  | 'youtube'
  | 'telegram'
  | 'facebook'
  | 'x';

export interface SocialServiceItem {
  id: string;
  platform: SocialPlatformId;
  name: string;
  serviceType: string;
  min: number;
  max: number;
  /** Customer-facing retail price per 1,000 units in Naira */
  retailNgnPer1000: number;
  /** Internal wholesale cost per 1,000 units in Naira (never sent to client!) */
  wholesaleNgnPer1000: number;
  /** Whether this came from live upstream catalog */
  live: boolean;
}

export interface PublicSocialServiceItem {
  id: string;
  platform: SocialPlatformId;
  name: string;
  serviceType: string;
  min: number;
  max: number;
  retailNgnPer1000: number;
}

export interface SocialGatewayConfigStatus {
  configured: boolean;
}

export interface SocialAddOrderResult {
  externalOrderId: string;
}

export interface SocialOrderStatusResult {
  externalOrderId: string;
  rawStatus: string;
  normalizedStatus: 'processing' | 'completed' | 'refunded';
  startCount: number | null;
  remains: number | null;
  chargeUsd: number | null;
}

export interface SocialGatewayBalanceResult {
  configured: boolean;
  available: boolean;
  balanceUsd: number | null;
  currency: string;
  formatted: string;
  error?: string;
}

const DEFAULT_SOCIAL_MARKUP_PERCENT = 65;
const MIN_RETAIL_NGN_PER_1000 = 500;
const MIN_ORDER_RETAIL_NGN = 100;
const CATALOG_CACHE_TTL_MS = 10 * 60 * 1000;

interface CachedCatalog {
  fetchedAtMs: number;
  exchangeRateNgn: number;
  socialMarkupPercent: number;
  items: SocialServiceItem[];
}

let cachedCatalog: CachedCatalog | null = null;

export function clearSocialCatalogCache(): void {
  cachedCatalog = null;
}

function getSmmCredentials(): { apiUrl: string; apiKey: string } {
  const apiUrl = (process.env.SMM_API_URL || '').trim();
  const apiKey = (process.env.SMM_API_KEY || '').trim();
  return { apiUrl, apiKey };
}

export function getSocialGatewayConfigStatus(): SocialGatewayConfigStatus {
  const { apiUrl, apiKey } = getSmmCredentials();
  if (!apiUrl || !apiKey) return { configured: false };
  try {
    const parsed = new URL(apiUrl);
    return {
      configured: parsed.protocol === 'https:' || parsed.protocol === 'http:',
    };
  } catch {
    return { configured: false };
  }
}

/**
 * Derives strictly the safe protocol + host origin (e.g., https://panel.example.com)
 * from SMM_API_URL for Owner-only top-up deep links. Never exposes API paths or keys.
 */
export function getSocialGatewayPortalUrl(): string | null {
  const { apiUrl } = getSmmCredentials();
  if (!apiUrl) return null;
  try {
    const parsed = new URL(apiUrl);
    if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || !parsed.host) {
      return null;
    }
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return null;
  }
}

/**
 * Strictly validates customer-supplied public profile / post links.
 * Allows only http(s) URLs to public internet hostnames and blocks private/loopback targets.
 */
export function sanitizeSocialTargetLink(rawLink: unknown): {
  ok: true;
  link: string;
} | {
  ok: false;
  error: string;
} {
  if (typeof rawLink !== 'string') {
    return { ok: false, error: 'Please enter a valid public profile or post link.' };
  }
  const trimmed = rawLink.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!trimmed || trimmed.length > 500) {
    return { ok: false, error: 'Please enter a valid public link (under 500 characters).' };
  }
  if (/^\s*(javascript|data|vbscript|file):/i.test(trimmed)) {
    return { ok: false, error: 'Invalid link format. Please enter an https:// link.' };
  }

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: 'Please enter a valid public URL (for example, https://instagram.com/yourusername).' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Only http:// and https:// links are supported.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    !host.includes('.') ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^0\./.test(host) ||
    host === '[::1]'
  ) {
    return { ok: false, error: 'Please enter a valid public social media link.' };
  }

  return { ok: true, link: parsed.toString() };
}

function detectPlatform(category: string, name: string): SocialPlatformId | null {
  const text = `${category} ${name}`.toLowerCase();
  if (/\b(instagram|insta|\big\b)\b/.test(text)) return 'instagram';
  if (/\b(tiktok|tik\s*tok)\b/.test(text)) return 'tiktok';
  if (/\b(youtube|yt\s*shorts|youtu\.be)\b/.test(text)) return 'youtube';
  if (/\b(telegram|\btg\b)\b/.test(text)) return 'telegram';
  if (/\b(facebook|\bfb\b)\b/.test(text)) return 'facebook';
  if (/\b(twitter|x\.com|tweet|retweet|\bx\s+(followers|likes|views|retweets|comments))\b/.test(text)) {
    return 'x';
  }
  return null;
}

function detectServiceType(name: string): string {
  const lower = name.toLowerCase();
  if (/subscrib/.test(lower)) return 'Subscribers';
  if (/member|group|channel\s*join/.test(lower)) return 'Group Members';
  if (/follow/.test(lower)) return 'Followers';
  if (/retweet|repost/.test(lower)) return 'Reposts';
  if (/like|reaction/.test(lower)) return 'Likes';
  if (/view|watch|impression|reach|play/.test(lower)) return 'Views';
  if (/comment/.test(lower)) return 'Comments';
  if (/share|save|bookmark/.test(lower)) return 'Shares & Saves';
  return 'Engagement';
}

function cleanServiceDisplayName(rawName: string, platform: SocialPlatformId, serviceType: string): string {
  const platformTitle: Record<SocialPlatformId, string> = {
    instagram: 'Instagram',
    tiktok: 'TikTok',
    youtube: 'YouTube',
    telegram: 'Telegram',
    facebook: 'Facebook',
    x: 'X (Twitter)',
  };

  // Strip vendor branding, URLs, emojis/brackets clutter while keeping useful quality indicators
  let clean = rawName
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\b(rootsmm|root\s*smm|smmpanel|justanotherpanel|jap|peakerr|morethanpanel)\b/gi, '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[|•🔥⚡⭐👑💎🚀💯✅♻️]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (clean.length > 76) {
    clean = `${clean.slice(0, 73).trim()}...`;
  }
  if (!clean || clean.length < 4) {
    return `${platformTitle[platform]} ${serviceType}`;
  }
  return clean;
}

function computeRetailNgnPer1000(
  wholesaleUsdPer1000: number,
  exchangeRateNgn: number,
  socialMarkupPercent = DEFAULT_SOCIAL_MARKUP_PERCENT
): {
  wholesaleNgnPer1000: number;
  retailNgnPer1000: number;
} {
  const safeRate = Number.isFinite(exchangeRateNgn) && exchangeRateNgn >= 100 ? exchangeRateNgn : 1650;
  const safeMarkupPct =
    Number.isFinite(socialMarkupPercent) && socialMarkupPercent >= 0 && socialMarkupPercent <= 500
      ? socialMarkupPercent
      : DEFAULT_SOCIAL_MARKUP_PERCENT;
  const multiplier = 1 + safeMarkupPct / 100;
  const wholesaleNgnPer1000 = Math.max(10, Math.round(wholesaleUsdPer1000 * safeRate));
  const rawRetail = Math.round(wholesaleNgnPer1000 * multiplier);
  // Round neatly to nearest ₦50 for clean Naira pricing
  const roundedRetail = Math.max(
    MIN_RETAIL_NGN_PER_1000,
    Math.ceil(rawRetail / 50) * 50
  );
  return {
    wholesaleNgnPer1000,
    retailNgnPer1000: Math.max(roundedRetail, wholesaleNgnPer1000),
  };
}

export function calculateSocialOrderPricingKobo(
  service: Pick<SocialServiceItem, 'retailNgnPer1000' | 'wholesaleNgnPer1000'>,
  quantity: number
): {
  retailPriceNgn: number;
  retailCostKobo: number;
  wholesaleCostNgn: number;
  wholesaleCostKobo: number;
} {
  const safeQty = Math.max(1, Math.round(quantity));
  const retailPriceNgn = Math.max(
    MIN_ORDER_RETAIL_NGN,
    Math.ceil((service.retailNgnPer1000 * safeQty) / 1000)
  );
  const wholesaleCostNgn = Math.max(
    1,
    Math.round((service.wholesaleNgnPer1000 * safeQty) / 1000)
  );
  const clampedWholesaleNgn = Math.min(retailPriceNgn, wholesaleCostNgn);
  return {
    retailPriceNgn,
    retailCostKobo: retailPriceNgn * 100,
    wholesaleCostNgn: clampedWholesaleNgn,
    wholesaleCostKobo: clampedWholesaleNgn * 100,
  };
}

function buildFallbackCatalog(
  exchangeRateNgn: number,
  socialMarkupPercent = DEFAULT_SOCIAL_MARKUP_PERCENT
): SocialServiceItem[] {
  const templates: Array<{
    id: string;
    platform: SocialPlatformId;
    name: string;
    serviceType: string;
    min: number;
    max: number;
    usdPer1000: number;
  }> = [
    { id: 'ig_followers', platform: 'instagram', name: 'Instagram Followers (High Quality)', serviceType: 'Followers', min: 100, max: 50000, usdPer1000: 1.45 },
    { id: 'ig_likes', platform: 'instagram', name: 'Instagram Post Likes (Fast Delivery)', serviceType: 'Likes', min: 100, max: 50000, usdPer1000: 0.45 },
    { id: 'ig_views', platform: 'instagram', name: 'Instagram Reels & Video Views', serviceType: 'Views', min: 100, max: 100000, usdPer1000: 0.25 },
    { id: 'tt_followers', platform: 'tiktok', name: 'TikTok Followers (Active Mix)', serviceType: 'Followers', min: 100, max: 50000, usdPer1000: 1.8 },
    { id: 'tt_likes', platform: 'tiktok', name: 'TikTok Video Likes (Instant)', serviceType: 'Likes', min: 100, max: 100000, usdPer1000: 0.5 },
    { id: 'tt_views', platform: 'tiktok', name: 'TikTok Video Views (High Speed)', serviceType: 'Views', min: 100, max: 500000, usdPer1000: 0.2 },
    { id: 'yt_subscribers', platform: 'youtube', name: 'YouTube Channel Subscribers', serviceType: 'Subscribers', min: 100, max: 10000, usdPer1000: 6.5 },
    { id: 'yt_views', platform: 'youtube', name: 'YouTube Video Views (Retention)', serviceType: 'Views', min: 100, max: 100000, usdPer1000: 1.6 },
    { id: 'yt_likes', platform: 'youtube', name: 'YouTube Video Likes', serviceType: 'Likes', min: 100, max: 25000, usdPer1000: 1.2 },
    { id: 'tg_members', platform: 'telegram', name: 'Telegram Channel / Group Members', serviceType: 'Group Members', min: 100, max: 50000, usdPer1000: 1.35 },
    { id: 'tg_views', platform: 'telegram', name: 'Telegram Post Views', serviceType: 'Views', min: 100, max: 100000, usdPer1000: 0.3 },
    { id: 'fb_followers', platform: 'facebook', name: 'Facebook Page Followers', serviceType: 'Followers', min: 100, max: 50000, usdPer1000: 1.5 },
    { id: 'fb_likes', platform: 'facebook', name: 'Facebook Post & Page Likes', serviceType: 'Likes', min: 100, max: 50000, usdPer1000: 0.9 },
    { id: 'fb_views', platform: 'facebook', name: 'Facebook Video & Reel Views', serviceType: 'Views', min: 100, max: 100000, usdPer1000: 0.35 },
    { id: 'x_followers', platform: 'x', name: 'X (Twitter) Followers', serviceType: 'Followers', min: 100, max: 25000, usdPer1000: 2.9 },
    { id: 'x_likes', platform: 'x', name: 'X (Twitter) Post Likes', serviceType: 'Likes', min: 100, max: 25000, usdPer1000: 1.1 },
    { id: 'x_views', platform: 'x', name: 'X (Twitter) Video & Post Views', serviceType: 'Views', min: 100, max: 200000, usdPer1000: 0.35 },
  ];

  return templates.map((t) => {
    const pricing = computeRetailNgnPer1000(t.usdPer1000, exchangeRateNgn, socialMarkupPercent);
    return {
      id: t.id,
      platform: t.platform,
      name: t.name,
      serviceType: t.serviceType,
      min: t.min,
      max: t.max,
      retailNgnPer1000: pricing.retailNgnPer1000,
      wholesaleNgnPer1000: pricing.wholesaleNgnPer1000,
      live: false,
    };
  });
}

async function postSmmApi<T = unknown>(
  params: Record<string, string>,
  timeoutMs = 20000
): Promise<T> {
  const { apiUrl, apiKey } = getSmmCredentials();
  if (!apiUrl || !apiKey) {
    throw new Error('Social Gateway is not configured on the server.');
  }

  const form = new URLSearchParams({
    key: apiKey,
    ...params,
  });

  const res = await fetch(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: form.toString(),
    signal: AbortSignal.timeout(timeoutMs),
  });

  const rawText = (await res.text().catch(() => '')).trim();
  let parsed: unknown;
  try {
    parsed = rawText ? JSON.parse(rawText) : {};
  } catch {
    throw new Error(`Social Gateway returned unexpected response (HTTP ${res.status}).`);
  }

  if (!res.ok) {
    const errMsg =
      typeof (parsed as { error?: unknown })?.error === 'string'
        ? String((parsed as { error: string }).error)
        : `Social Gateway request failed (HTTP ${res.status}).`;
    throw new Error(errMsg);
  }

  if (parsed && typeof parsed === 'object' && 'error' in parsed) {
    const errVal = (parsed as { error?: unknown }).error;
    if (typeof errVal === 'string' && errVal.trim()) {
      throw new Error(errVal.trim());
    }
  }

  return parsed as T;
}

export async function fetchSocialServicesCatalog(
  exchangeRateNgn: number,
  socialMarkupPercent = DEFAULT_SOCIAL_MARKUP_PERCENT,
  forceRefresh = false
): Promise<{ configured: boolean; items: SocialServiceItem[] }> {
  const safeMarkupPct =
    Number.isFinite(socialMarkupPercent) && socialMarkupPercent >= 0 && socialMarkupPercent <= 500
      ? socialMarkupPercent
      : DEFAULT_SOCIAL_MARKUP_PERCENT;
  const cfg = getSocialGatewayConfigStatus();
  if (!cfg.configured) {
    return { configured: false, items: buildFallbackCatalog(exchangeRateNgn, safeMarkupPct) };
  }

  const now = Date.now();
  if (
    !forceRefresh &&
    cachedCatalog &&
    now - cachedCatalog.fetchedAtMs < CATALOG_CACHE_TTL_MS &&
    cachedCatalog.exchangeRateNgn === exchangeRateNgn &&
    cachedCatalog.socialMarkupPercent === safeMarkupPct &&
    cachedCatalog.items.length > 0
  ) {
    return { configured: true, items: cachedCatalog.items };
  }

  try {
    const rawList = await postSmmApi<Array<Record<string, unknown>>>({ action: 'services' }, 18000);
    if (!Array.isArray(rawList) || rawList.length === 0) {
      return {
        configured: true,
        items: cachedCatalog?.items || buildFallbackCatalog(exchangeRateNgn, safeMarkupPct),
      };
    }

    const byPlatform: Record<SocialPlatformId, SocialServiceItem[]> = {
      instagram: [],
      tiktok: [],
      youtube: [],
      telegram: [],
      facebook: [],
      x: [],
    };

    for (const row of rawList) {
      const id = String(row.service ?? row.id ?? '').trim();
      const rawName = String(row.name ?? '').trim();
      const rawCategory = String(row.category ?? '').trim();
      const rawType = String(row.type ?? 'Default').toLowerCase();
      const rateUsd = Number(row.rate ?? 0);
      const min = Math.max(10, Math.round(Number(row.min ?? 100)));
      const max = Math.max(min, Math.round(Number(row.max ?? 10000)));

      if (!id || !rawName || !Number.isFinite(rateUsd) || rateUsd <= 0 || rateUsd > 250) continue;
      // Only include standard link+quantity services (skip custom-comment/subscription/poll packages that need extra fields)
      if (rawType && rawType !== 'default' && !rawType.includes('standard')) continue;

      const platform = detectPlatform(rawCategory, rawName);
      if (!platform) continue;

      const serviceType = detectServiceType(rawName);
      const pricing = computeRetailNgnPer1000(rateUsd, exchangeRateNgn, safeMarkupPct);

      byPlatform[platform].push({
        id,
        platform,
        name: cleanServiceDisplayName(rawName, platform, serviceType),
        serviceType,
        min,
        max,
        retailNgnPer1000: pricing.retailNgnPer1000,
        wholesaleNgnPer1000: pricing.wholesaleNgnPer1000,
        live: true,
      });
    }

    // Select a crisp, curated set per platform (up to 4 options per service type, max 16 per platform)
    const curated: SocialServiceItem[] = [];
    const platforms: SocialPlatformId[] = [
      'instagram',
      'tiktok',
      'youtube',
      'telegram',
      'facebook',
      'x',
    ];

    for (const platform of platforms) {
      const list = byPlatform[platform];
      list.sort((a, b) => a.retailNgnPer1000 - b.retailNgnPer1000);
      const picked: SocialServiceItem[] = [];
      const typeCounts = new Map<string, number>();

      for (const item of list) {
        if (picked.length >= 16) break;
        const count = typeCounts.get(item.serviceType) || 0;
        if (count >= 4) continue;
        typeCounts.set(item.serviceType, count + 1);
        picked.push(item);
      }

      curated.push(...picked);
    }

    if (curated.length > 0) {
      cachedCatalog = {
        fetchedAtMs: now,
        exchangeRateNgn,
        socialMarkupPercent: safeMarkupPct,
        items: curated,
      };
      return { configured: true, items: curated };
    }
  } catch (err) {
    console.error('[SocialGateway] Failed to fetch live service catalog:', err);
  }

  return {
    configured: true,
    items: cachedCatalog?.items || buildFallbackCatalog(exchangeRateNgn, safeMarkupPct),
  };
}

export function toPublicSocialServices(items: SocialServiceItem[]): PublicSocialServiceItem[] {
  return items.map((item) => ({
    id: item.id,
    platform: item.platform,
    name: item.name,
    serviceType: item.serviceType,
    min: item.min,
    max: item.max,
    retailNgnPer1000: item.retailNgnPer1000,
  }));
}

export async function placeSocialBoostOrder(input: {
  serviceId: string;
  link: string;
  quantity: number;
}): Promise<SocialAddOrderResult> {
  const payload = await postSmmApi<{ order?: string | number; error?: string }>({
    action: 'add',
    service: input.serviceId,
    link: input.link,
    quantity: String(Math.round(input.quantity)),
  });

  const externalOrderId = payload?.order != null ? String(payload.order).trim() : '';
  if (!externalOrderId) {
    throw new Error(payload?.error || 'Social Gateway did not return an order reference.');
  }
  return { externalOrderId };
}

export async function checkSocialOrderStatus(
  externalOrderId: string
): Promise<SocialOrderStatusResult> {
  const cleanId = externalOrderId.trim();
  if (!cleanId) {
    throw new Error('Missing external order reference.');
  }

  const payload = await postSmmApi<Record<string, unknown>>({
    action: 'status',
    order: cleanId,
  });

  const rawStatus = String(payload?.status || 'Processing').trim();
  const lower = rawStatus.toLowerCase();

  let normalizedStatus: 'processing' | 'completed' | 'refunded' = 'processing';
  if (lower === 'completed' || lower === 'complete' || lower === 'done' || lower === 'success') {
    normalizedStatus = 'completed';
  } else if (
    lower === 'canceled' ||
    lower === 'cancelled' ||
    lower === 'refunded' ||
    lower === 'fail' ||
    lower === 'failed'
  ) {
    normalizedStatus = 'refunded';
  }

  const startNum = Number(payload?.start_count);
  const remainsNum = Number(payload?.remains);
  const chargeNum = Number(payload?.charge);

  return {
    externalOrderId: cleanId,
    rawStatus,
    normalizedStatus,
    startCount: Number.isFinite(startNum) ? startNum : null,
    remains: Number.isFinite(remainsNum) ? remainsNum : null,
    chargeUsd: Number.isFinite(chargeNum) ? chargeNum : null,
  };
}

export async function getSocialGatewayBalance(): Promise<SocialGatewayBalanceResult> {
  const cfg = getSocialGatewayConfigStatus();
  if (!cfg.configured) {
    return {
      configured: false,
      available: false,
      balanceUsd: null,
      currency: 'USD',
      formatted: '$0.00',
    };
  }

  try {
    const payload = await postSmmApi<{ balance?: string | number; currency?: string }>(
      { action: 'balance' },
      12000
    );
    const balNum = Number(payload?.balance);
    const currency = String(payload?.currency || 'USD').toUpperCase();
    if (!Number.isFinite(balNum)) {
      return {
        configured: true,
        available: false,
        balanceUsd: null,
        currency,
        formatted: '$0.00',
        error: 'Unable to parse Social Gateway balance.',
      };
    }
    return {
      configured: true,
      available: true,
      balanceUsd: balNum,
      currency,
      formatted: currency === 'NGN' ? `₦${Math.round(balNum).toLocaleString('en-NG')}` : `$${balNum.toFixed(2)}`,
    };
  } catch (err) {
    return {
      configured: true,
      available: false,
      balanceUsd: null,
      currency: 'USD',
      formatted: '$0.00',
      error: err instanceof Error ? err.message : 'Unable to reach Social Gateway.',
    };
  }
}
