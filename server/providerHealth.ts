import { FieldValue } from 'firebase-admin/firestore';
import { getClubkonnectConfigStatus, getClubkonnectWalletBalance } from './clubkonnect.ts';
import { getEsimAccessBalance, getEsimAccessConfigStatus } from './esimAccess.ts';
import { getAdminDb, isAdminFirestoreConfigured } from './firebaseAdmin.ts';
import {
  sendOwnerProviderLowFundsAlertEmail,
  sendOwnerProviderStatusAlertEmail,
} from './opsSecurity.ts';
import {
  getSocialGatewayBalance,
  getSocialGatewayConfigStatus,
  getSocialGatewayPortalUrl,
} from './smmGateway.ts';
import { getLiveSmsProviderBalance, getSmsProviderConfig } from './smsProvider.ts';

export type MonitoredProviderId = 'smspool' | 'clubkonnect' | 'esim_access' | 'smm_gateway';
export type ProviderHealthStatus = 'operational' | 'degraded' | 'down';

export interface ProviderLowFundsAlert {
  id: string;
  provider: MonitoredProviderId;
  label: string;
  serviceName: string;
  errorMessage: string;
  balanceFormatted: string | null;
  occurrences: number;
  firstDetectedAt: string;
  lastDetectedAt: string;
  emailSent: boolean;
}

export interface ProviderHealthEntry {
  provider: MonitoredProviderId;
  label: string;
  configured: boolean;
  status: ProviderHealthStatus;
  latencyMs: number | null;
  balanceFormatted: string | null;
  consecutiveFailures: number;
  lastChecked: string | null;
  lastCheckedAt: string | null;
  lastError: string | null;
  portalUrl?: string | null;
}

export interface ServiceOperationalState {
  operational: boolean;
  status: ProviderHealthStatus;
  provider: string;
  message: string | null;
}

const POLL_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes background status poll
const ALERT_COOLDOWN_MS = 3 * 60 * 60 * 1000; // 3 hours (180 minutes) alert email throttle
const DEGRADED_LATENCY_MS = 6000;
const MAINTENANCE_NOTICE =
  'Temporarily under provider maintenance; please check back shortly.';

const providerStates: Record<MonitoredProviderId, ProviderHealthEntry> = {
  smspool: {
    provider: 'smspool',
    label: 'SMSPool',
    configured: false,
    status: 'operational',
    latencyMs: null,
    balanceFormatted: null,
    consecutiveFailures: 0,
    lastChecked: null,
    lastCheckedAt: null,
    lastError: null,
  },
  clubkonnect: {
    provider: 'clubkonnect',
    label: 'Clubkonnect',
    configured: false,
    status: 'operational',
    latencyMs: null,
    balanceFormatted: null,
    consecutiveFailures: 0,
    lastChecked: null,
    lastCheckedAt: null,
    lastError: null,
  },
  esim_access: {
    provider: 'esim_access',
    label: 'eSIM Access',
    configured: false,
    status: 'operational',
    latencyMs: null,
    balanceFormatted: null,
    consecutiveFailures: 0,
    lastChecked: null,
    lastCheckedAt: null,
    lastError: null,
  },
  smm_gateway: {
    provider: 'smm_gateway',
    label: 'Social Gateway',
    configured: false,
    status: 'operational',
    latencyMs: null,
    balanceFormatted: null,
    consecutiveFailures: 0,
    lastChecked: null,
    lastCheckedAt: null,
    lastError: null,
  },
};

interface ProviderAlertState {
  alertActive: boolean;
  lastAlertSentAtMs: number;
  lastAlertedStatus: ProviderHealthStatus | null;
}

// Track per-provider alert cooldown (3 hours) so degraded/down alerts never spam every 30 minutes,
// while still sending strictly ONE recovery email immediately when status returns to OPERATIONAL.
const providerAlertState: Record<MonitoredProviderId, ProviderAlertState> = {
  smspool: { alertActive: false, lastAlertSentAtMs: 0, lastAlertedStatus: null },
  clubkonnect: { alertActive: false, lastAlertSentAtMs: 0, lastAlertedStatus: null },
  esim_access: { alertActive: false, lastAlertSentAtMs: 0, lastAlertedStatus: null },
  smm_gateway: { alertActive: false, lastAlertSentAtMs: 0, lastAlertedStatus: null },
};

const LOW_FUNDS_EMAIL_COOLDOWN_MS = 3 * 60 * 60 * 1000; // 3 hours (180 minutes) cooldown per provider alert
const lowFundsAlerts: Partial<Record<MonitoredProviderId, ProviderLowFundsAlert>> = {};
const lowFundsEmailLastSentMs: Record<MonitoredProviderId, number> = {
  smspool: 0,
  clubkonnect: 0,
  esim_access: 0,
  smm_gateway: 0,
};

let alertStateHydrated = false;
let alertHydrationInFlight: Promise<void> | null = null;
let monitorTimer: ReturnType<typeof setInterval> | null = null;
let checkInFlight: Promise<void> | null = null;

async function hydrateAlertStateFromFirestore(): Promise<void> {
  if (alertStateHydrated || !isAdminFirestoreConfigured()) return;
  if (!alertHydrationInFlight) {
    alertHydrationInFlight = (async () => {
      try {
        const db = getAdminDb();
        const snap = await db.collection('system_status').doc('providers').get();
        if (snap.exists) {
          const data = (snap.data() || {}) as Record<string, unknown>;
          for (const key of ['smspool', 'clubkonnect', 'esim_access', 'smm_gateway'] as MonitoredProviderId[]) {
            const p = (data[key] || {}) as Record<string, unknown>;
            const savedSentMs = Number(p.lastAlertSentAtMs || 0);
            const savedActive = Boolean(p.alertActive);
            const savedStatus =
              p.lastAlertedStatus === 'operational' ||
              p.lastAlertedStatus === 'degraded' ||
              p.lastAlertedStatus === 'down'
                ? (p.lastAlertedStatus as ProviderHealthStatus)
                : null;
            if (Number.isFinite(savedSentMs) && savedSentMs > providerAlertState[key].lastAlertSentAtMs) {
              providerAlertState[key].lastAlertSentAtMs = savedSentMs;
            }
            if (savedActive) {
              providerAlertState[key].alertActive = true;
            }
            if (savedStatus && !providerAlertState[key].lastAlertedStatus) {
              providerAlertState[key].lastAlertedStatus = savedStatus;
            }
          }
        }
        const lowSnap = await db.collection('system_status').doc('provider_low_funds_alerts').get();
        if (lowSnap.exists) {
          const lowData = (lowSnap.data() || {}) as Record<string, unknown>;
          for (const key of ['smspool', 'clubkonnect', 'esim_access', 'smm_gateway'] as MonitoredProviderId[]) {
            const raw = lowData[key] as Partial<ProviderLowFundsAlert> | null | undefined;
            if (raw && typeof raw.errorMessage === 'string' && raw.errorMessage.trim()) {
              lowFundsAlerts[key] = {
                id: typeof raw.id === 'string' && raw.id ? raw.id : `low_funds_${key}`,
                provider: key,
                label:
                  typeof raw.label === 'string' && raw.label
                    ? raw.label
                    : providerStates[key].label,
                serviceName:
                  typeof raw.serviceName === 'string' && raw.serviceName
                    ? raw.serviceName
                    : 'Customer Purchase',
                errorMessage: raw.errorMessage.slice(0, 240),
                balanceFormatted:
                  typeof raw.balanceFormatted === 'string' ? raw.balanceFormatted : null,
                occurrences: Math.max(1, Number(raw.occurrences || 1)),
                firstDetectedAt:
                  typeof raw.firstDetectedAt === 'string' && raw.firstDetectedAt
                    ? raw.firstDetectedAt
                    : new Date().toISOString(),
                lastDetectedAt:
                  typeof raw.lastDetectedAt === 'string' && raw.lastDetectedAt
                    ? raw.lastDetectedAt
                    : new Date().toISOString(),
                emailSent: Boolean(raw.emailSent),
              };
            }
            const lastSent = Number(lowData[`${key}LastEmailSentAtMs`] || 0);
            if (Number.isFinite(lastSent) && lastSent > lowFundsEmailLastSentMs[key]) {
              lowFundsEmailLastSentMs[key] = lastSent;
            }
          }
        }
      } catch {
        // Non-fatal hydration failure; fall back to in-memory cooldown
      } finally {
        alertStateHydrated = true;
        alertHydrationInFlight = null;
      }
    })();
  }
  await alertHydrationInFlight;
}

function serializeProviderStateForFirestore(key: MonitoredProviderId) {
  const entry = providerStates[key];
  const alert = providerAlertState[key];
  return {
    provider: entry.provider,
    label: entry.label,
    configured: entry.configured,
    status: entry.status,
    latencyMs: entry.latencyMs,
    consecutiveFailures: entry.consecutiveFailures,
    lastChecked: FieldValue.serverTimestamp(),
    lastError: entry.lastError,
    alertActive: alert.alertActive,
    lastAlertSentAtMs: alert.lastAlertSentAtMs,
    lastAlertedStatus: alert.lastAlertedStatus,
  };
}

function persistProviderHealthSnapshot(): void {
  if (!isAdminFirestoreConfigured()) return;
  try {
    const db = getAdminDb();

    // Persist consolidated 4-provider snapshot in Firestore `system_status/providers`
    void db
      .collection('system_status')
      .doc('providers')
      .set(
        {
          smspool: serializeProviderStateForFirestore('smspool'),
          clubkonnect: serializeProviderStateForFirestore('clubkonnect'),
          esim_access: serializeProviderStateForFirestore('esim_access'),
          smm_gateway: serializeProviderStateForFirestore('smm_gateway'),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      )
      .catch(() => {});
  } catch {
    // Non-fatal persistence failure
  }
}

function maybeAlertOwnerOnStatusTransition(entry: ProviderHealthEntry): void {
  const track = providerAlertState[entry.provider];

  if (entry.status === 'operational') {
    // Status recovered to OPERATIONAL -> send strictly ONE recovery email if an alert was active
    if (track.alertActive) {
      track.alertActive = false;
      track.lastAlertedStatus = 'operational';
      track.lastAlertSentAtMs = 0;
      persistProviderHealthSnapshot();
      void sendOwnerProviderStatusAlertEmail({
        provider: entry.provider,
        label: entry.label,
        status: 'operational',
        latencyMs: entry.latencyMs,
        consecutiveFailures: 0,
        errorMessage: null,
      }).catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        console.error('[ProviderHealthAlert] Failed to send Owner recovery email:', msg);
      });
    }
    return;
  }

  // Only email the Owner when a provider is fully DOWN (never spam on DEGRADED / single failures).
  if (entry.status !== 'down') {
    return;
  }

  // Provider is fully DOWN (3+ consecutive failures):
  // Silence subsequent alert emails for the same provider for at least 3 hours (180 minutes)
  const nowMs = Date.now();
  if (track.lastAlertSentAtMs > 0 && nowMs - track.lastAlertSentAtMs < ALERT_COOLDOWN_MS) {
    track.alertActive = true;
    return;
  }

  track.alertActive = true;
  track.lastAlertSentAtMs = nowMs;
  track.lastAlertedStatus = entry.status;
  persistProviderHealthSnapshot();

  void sendOwnerProviderStatusAlertEmail({
    provider: entry.provider,
    label: entry.label,
    status: entry.status,
    latencyMs: entry.latencyMs,
    consecutiveFailures: entry.consecutiveFailures,
    errorMessage: entry.lastError,
  }).catch((err) => {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[ProviderHealthAlert] Failed to send Owner alert email:', msg);
  });
}

export function recordProviderSuccess(
  provider: MonitoredProviderId,
  latencyMs: number,
  balanceFormatted?: string | null,
  infoNote?: string | null
): void {
  const current = providerStates[provider];
  const nextStatus: ProviderHealthStatus =
    latencyMs >= DEGRADED_LATENCY_MS ? 'degraded' : 'operational';
  const nowIso = new Date().toISOString();

  providerStates[provider] = {
    ...current,
    configured: true,
    status: nextStatus,
    latencyMs: Math.max(1, Math.round(latencyMs)),
    balanceFormatted:
      balanceFormatted !== undefined ? balanceFormatted : current.balanceFormatted,
    consecutiveFailures: 0,
    lastChecked: nowIso,
    lastCheckedAt: nowIso,
    lastError:
      nextStatus === 'degraded'
        ? `Slow API response (${Math.round(latencyMs)} ms)`
        : infoNote
          ? infoNote.slice(0, 200)
          : null,
  };

  persistProviderHealthSnapshot();
  maybeAlertOwnerOnStatusTransition(providerStates[provider]);
}

export function recordProviderFailure(
  provider: MonitoredProviderId,
  errorMessage: string,
  latencyMs?: number | null
): void {
  const current = providerStates[provider];
  const consecutiveFailures = current.consecutiveFailures + 1;
  // 3 consecutive failures -> mark provider down; 1-2 failures -> degraded
  const nextStatus: ProviderHealthStatus =
    consecutiveFailures >= 3 ? 'down' : 'degraded';
  const nowIso = new Date().toISOString();

  providerStates[provider] = {
    ...current,
    configured: true,
    status: nextStatus,
    latencyMs:
      typeof latencyMs === 'number' && Number.isFinite(latencyMs)
        ? Math.max(1, Math.round(latencyMs))
        : current.latencyMs,
    consecutiveFailures,
    lastChecked: nowIso,
    lastCheckedAt: nowIso,
    lastError: errorMessage.slice(0, 200),
  };

  persistProviderHealthSnapshot();
  maybeAlertOwnerOnStatusTransition(providerStates[provider]);
}

async function checkSmsProviderHealth(): Promise<void> {
  const cfg = getSmsProviderConfig();
  const nowIso = new Date().toISOString();
  if (!cfg.configured || cfg.provider === 'simulation') {
    providerStates.smspool = {
      ...providerStates.smspool,
      label: 'SMSPool',
      configured: false,
      status: 'operational',
      latencyMs: null,
      balanceFormatted: null,
      consecutiveFailures: 0,
      lastChecked: nowIso,
      lastCheckedAt: nowIso,
      lastError: null,
    };
    persistProviderHealthSnapshot();
    return;
  }

  const startedAt = Date.now();
  try {
    const balance = await getLiveSmsProviderBalance();
    const latencyMs = Date.now() - startedAt;
    if (balance.available) {
      recordProviderSuccess('smspool', latencyMs, balance.formatted, balance.note || null);
    } else {
      recordProviderFailure(
        'smspool',
        balance.error || `Unable to reach ${cfg.provider.toUpperCase()} balance API`,
        latencyMs
      );
    }
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const msg = err instanceof Error ? err.message : 'SMS provider health check failed';
    recordProviderFailure('smspool', msg, latencyMs);
  }
}

async function checkClubkonnectHealth(): Promise<void> {
  const cfg = getClubkonnectConfigStatus();
  const nowIso = new Date().toISOString();
  if (!cfg.configured) {
    providerStates.clubkonnect = {
      ...providerStates.clubkonnect,
      configured: false,
      status: 'operational',
      latencyMs: null,
      balanceFormatted: null,
      consecutiveFailures: 0,
      lastChecked: nowIso,
      lastCheckedAt: nowIso,
      lastError: null,
    };
    persistProviderHealthSnapshot();
    return;
  }

  const startedAt = Date.now();
  try {
    const balance = await getClubkonnectWalletBalance();
    const latencyMs = Date.now() - startedAt;
    if (balance.available) {
      recordProviderSuccess('clubkonnect', latencyMs, balance.formatted);
    } else {
      recordProviderFailure('clubkonnect', 'Clubkonnect balance endpoint unavailable', latencyMs);
    }
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const msg = err instanceof Error ? err.message : 'Clubkonnect health check failed';
    recordProviderFailure('clubkonnect', msg, latencyMs);
  }
}

async function checkEsimAccessHealth(): Promise<void> {
  const cfg = getEsimAccessConfigStatus();
  const nowIso = new Date().toISOString();
  if (!cfg.configured) {
    providerStates.esim_access = {
      ...providerStates.esim_access,
      label: 'eSIM Access',
      configured: false,
      status: 'operational',
      latencyMs: null,
      balanceFormatted: null,
      consecutiveFailures: 0,
      lastChecked: nowIso,
      lastCheckedAt: nowIso,
      lastError: null,
    };
    persistProviderHealthSnapshot();
    return;
  }

  const startedAt = Date.now();
  try {
    const balance = await getEsimAccessBalance();
    const latencyMs = Date.now() - startedAt;
    if (balance.available) {
      recordProviderSuccess('esim_access', latencyMs, balance.formatted);
    } else {
      recordProviderFailure('esim_access', 'eSIM Access balance endpoint unavailable', latencyMs);
    }
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const msg = err instanceof Error ? err.message : 'eSIM Access health check failed';
    recordProviderFailure('esim_access', msg, latencyMs);
  }
}

async function checkSocialGatewayHealth(): Promise<void> {
  const cfg = getSocialGatewayConfigStatus();
  const nowIso = new Date().toISOString();
  if (!cfg.configured) {
    providerStates.smm_gateway = {
      ...providerStates.smm_gateway,
      label: 'Social Gateway',
      configured: false,
      status: 'operational',
      latencyMs: null,
      balanceFormatted: null,
      consecutiveFailures: 0,
      lastChecked: nowIso,
      lastCheckedAt: nowIso,
      lastError: null,
    };
    persistProviderHealthSnapshot();
    return;
  }

  const startedAt = Date.now();
  try {
    const balance = await getSocialGatewayBalance();
    const latencyMs = Date.now() - startedAt;
    if (balance.available) {
      recordProviderSuccess('smm_gateway', latencyMs, balance.formatted);
    } else {
      recordProviderFailure(
        'smm_gateway',
        balance.error || 'Social Gateway balance endpoint unavailable',
        latencyMs
      );
    }
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const msg = err instanceof Error ? err.message : 'Social Gateway health check failed';
    recordProviderFailure('smm_gateway', msg, latencyMs);
  }
}

export async function runProviderHealthChecks(): Promise<ProviderHealthEntry[]> {
  await hydrateAlertStateFromFirestore();
  if (!checkInFlight) {
    checkInFlight = Promise.all([
      checkSmsProviderHealth(),
      checkClubkonnectHealth(),
      checkEsimAccessHealth(),
      checkSocialGatewayHealth(),
    ])
      .then(() => undefined)
      .finally(() => {
        checkInFlight = null;
      });
  }
  await checkInFlight;
  return getProviderHealthSnapshot(true);
}

export function startProviderHealthMonitor(): void {
  if (monitorTimer) return;
  void runProviderHealthChecks();
  monitorTimer = setInterval(() => {
    void runProviderHealthChecks();
  }, POLL_INTERVAL_MS);
  if (typeof monitorTimer.unref === 'function') {
    monitorTimer.unref();
  }
}

const STAFF_SERVICE_LABELS: Record<MonitoredProviderId, string> = {
  smspool: 'SMS Service',
  clubkonnect: 'Bills & Data',
  esim_access: 'Travel eSIM',
  smm_gateway: 'Growth Network',
};

export function redactProviderNamesForStaff(raw: string | null | undefined): string {
  const input = String(raw || '');
  if (!input) return '';
  return input
    .replace(/\bsms\s*pool\b/gi, 'SMS Service')
    .replace(/\bdaisy\s*sms\b/gi, 'SMS Service')
    .replace(/\bsms[-\s]?activate\b/gi, 'SMS Service')
    .replace(/\btext\s*verified\b/gi, 'SMS Service')
    .replace(/\bclub\s*konnect\b/gi, 'Bills & Data')
    .replace(/\besim\s*access\b/gi, 'Travel eSIM')
    .replace(/\broot\s*smm\b/gi, 'Social Gateway')
    .replace(/\breloadly\b/gi, 'Digital Vouchers')
    .replace(/\bpaystack\b/gi, 'Payment Gateway')
    .replace(/\bmonnify\b/gi, 'Bank Transfer Gateway')
    .replace(/\bnowpayments\b/gi, 'Crypto Gateway');
}

function resolveOwnerProviderPortalUrl(provider: MonitoredProviderId): string | null {
  switch (provider) {
    case 'smspool':
      return 'https://www.smspool.net/deposit';
    case 'clubkonnect':
      return 'https://www.nellobytesystems.com';
    case 'esim_access':
      return 'https://console.esimaccess.com';
    case 'smm_gateway':
      return getSocialGatewayPortalUrl();
  }
}

export function getProviderHealthSnapshot(isOwner: boolean): ProviderHealthEntry[] {
  return (['smspool', 'clubkonnect', 'esim_access', 'smm_gateway'] as MonitoredProviderId[]).map(
    (key) => {
      const entry = providerStates[key];
      if (isOwner) {
        return {
          ...entry,
          portalUrl: resolveOwnerProviderPortalUrl(key),
        };
      }
      return {
        ...entry,
        label: STAFF_SERVICE_LABELS[key],
        balanceFormatted: null,
        portalUrl: null,
        lastError: entry.lastError ? redactProviderNamesForStaff(entry.lastError) : null,
      };
    }
  );
}

function persistLowFundsAlerts(): void {
  if (!isAdminFirestoreConfigured()) return;
  try {
    const db = getAdminDb();
    void db
      .collection('system_status')
      .doc('provider_low_funds_alerts')
      .set(
        {
          smspool: lowFundsAlerts.smspool ?? null,
          clubkonnect: lowFundsAlerts.clubkonnect ?? null,
          esim_access: lowFundsAlerts.esim_access ?? null,
          smm_gateway: lowFundsAlerts.smm_gateway ?? null,
          smspoolLastEmailSentAtMs: lowFundsEmailLastSentMs.smspool,
          clubkonnectLastEmailSentAtMs: lowFundsEmailLastSentMs.clubkonnect,
          esim_accessLastEmailSentAtMs: lowFundsEmailLastSentMs.esim_access,
          smm_gatewayLastEmailSentAtMs: lowFundsEmailLastSentMs.smm_gateway,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      )
      .catch(() => {});
  } catch {
    // Non-fatal persistence failure
  }
}

export function isLowFundsProviderError(errorMessage: string): boolean {
  const clean = (errorMessage || '').trim();
  if (!clean) return false;
  return /(insufficient|low\s*(balance|fund|wallet|credit)|no[_\s-]?balance|not\s+enough\s*(balance|fund|credit|money)|out\s+of\s+(funds|credit|balance)|wallet\s*(empty|low|insufficient)|top\s*up|account\s+balance\s+(too\s+)?low|exceeds\s+available\s+balance|balance\s+is\s+low|unable\s+to\s+complete.*balance)/i.test(
    clean
  );
}

export function recordProviderLowFundsIncident(input: {
  provider: MonitoredProviderId;
  serviceName: string;
  errorMessage: string;
}): ProviderLowFundsAlert {
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();
  const existing = lowFundsAlerts[input.provider];
  const providerEntry = providerStates[input.provider];
  const label = providerEntry.label;
  const occurrences = (existing?.occurrences ?? 0) + 1;

  const shouldSendEmail =
    lowFundsEmailLastSentMs[input.provider] === 0 ||
    nowMs - lowFundsEmailLastSentMs[input.provider] >= LOW_FUNDS_EMAIL_COOLDOWN_MS;

  const alert: ProviderLowFundsAlert = {
    id: `low_funds_${input.provider}`,
    provider: input.provider,
    label,
    serviceName: input.serviceName.trim().slice(0, 120) || 'Customer Purchase',
    errorMessage: input.errorMessage.trim().slice(0, 240) || 'Insufficient provider balance',
    balanceFormatted: providerEntry.balanceFormatted,
    occurrences,
    firstDetectedAt: existing?.firstDetectedAt ?? nowIso,
    lastDetectedAt: nowIso,
    emailSent: shouldSendEmail ? true : Boolean(existing?.emailSent),
  };

  lowFundsAlerts[input.provider] = alert;

  if (shouldSendEmail) {
    lowFundsEmailLastSentMs[input.provider] = nowMs;
    void sendOwnerProviderLowFundsAlertEmail({
      provider: input.provider,
      label,
      serviceName: alert.serviceName,
      balanceFormatted: alert.balanceFormatted,
      errorMessage: alert.errorMessage,
      occurrences,
    }).catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[ProviderLowFundsAlert] Failed to send instant Owner email:', msg);
    });
  }

  persistLowFundsAlerts();
  return alert;
}

export function getProviderLowFundsAlerts(): ProviderLowFundsAlert[] {
  return (['smspool', 'clubkonnect', 'esim_access', 'smm_gateway'] as MonitoredProviderId[])
    .map((key) => lowFundsAlerts[key])
    .filter((entry): entry is ProviderLowFundsAlert => Boolean(entry))
    .sort((a, b) => Date.parse(b.lastDetectedAt) - Date.parse(a.lastDetectedAt));
}

export function dismissProviderLowFundsAlert(provider: MonitoredProviderId): boolean {
  if (!lowFundsAlerts[provider]) return false;
  delete lowFundsAlerts[provider];
  lowFundsEmailLastSentMs[provider] = 0;
  persistLowFundsAlerts();
  return true;
}

export function getPublicServicesOperationalStatus(): {
  sms: ServiceOperationalState;
  airtime: ServiceOperationalState;
  data: ServiceOperationalState;
} {
  const smsEntry = providerStates.smspool;
  const vtuEntry = providerStates.clubkonnect;

  const smsOperational = smsEntry.status !== 'down';
  const vtuOperational = vtuEntry.status !== 'down';

  return {
    sms: {
      operational: smsOperational,
      status: smsEntry.status,
      provider: 'SMS Server',
      message: smsOperational ? null : MAINTENANCE_NOTICE,
    },
    airtime: {
      operational: vtuOperational,
      status: vtuEntry.status,
      provider: 'Utility Network',
      message: vtuOperational ? null : MAINTENANCE_NOTICE,
    },
    data: {
      operational: vtuOperational,
      status: vtuEntry.status,
      provider: 'Utility Network',
      message: vtuOperational ? null : MAINTENANCE_NOTICE,
    },
  };
}

export interface GatewayResellerBalancesSnapshot {
  sms: {
    provider: string;
    currency: string;
    configured: boolean;
    balance: number | null;
    formatted: string;
    status: 'green' | 'amber' | 'red';
  };
  utility: {
    provider: string;
    currency: string;
    configured: boolean;
    balance: number | null;
    formatted: string;
    status: 'green' | 'amber' | 'red';
  };
  esim: {
    provider: string;
    currency: string;
    configured: boolean;
    balance: number | null;
    formatted: string;
    status: 'green' | 'amber' | 'red';
  };
  social: {
    provider: string;
    currency: string;
    configured: boolean;
    balance: number | null;
    formatted: string;
    status: 'green' | 'amber' | 'red';
  };
}

export async function getLiveGatewayBalancesForOwner(): Promise<GatewayResellerBalancesSnapshot> {
  const smsCfg = getSmsProviderConfig();
  const ckCfg = getClubkonnectConfigStatus();
  const smsConfigured = Boolean(smsCfg.configured && smsCfg.provider !== 'simulation');
  const ckConfigured = Boolean(ckCfg.configured);

  const [smsBal, ckBal, esimBal, socialBal] = await Promise.all([
    smsConfigured
      ? getLiveSmsProviderBalance().catch(() => ({ available: false, balance: null, formatted: '$0.00' }))
      : Promise.resolve({ available: false, balance: null, formatted: '$0.00' }),
    ckConfigured
      ? getClubkonnectWalletBalance().catch(() => ({ available: false, balanceNgn: null, formatted: '₦0' }))
      : Promise.resolve({ available: false, balanceNgn: null, formatted: '₦0' }),
    getEsimAccessBalance().catch(() => ({ configured: false, available: false, balanceUsd: null, formatted: '$0.00' })),
    getSocialGatewayBalance().catch(() => ({
      configured: false,
      available: false,
      balanceUsd: null,
      currency: 'USD',
      formatted: '$0.00',
    })),
  ]);

  const esimConfigured = Boolean(esimBal.configured);
  const socialConfigured = Boolean(socialBal.configured);

  const smsBalanceNum = typeof smsBal.balance === 'number' ? smsBal.balance : null;
  const smsStatus: 'green' | 'amber' | 'red' =
    !smsConfigured || !smsBal.available || smsBalanceNum === null || smsBalanceNum <= 0
      ? 'red'
      : smsBalanceNum < 5.0
        ? 'amber'
        : 'green';

  const utilityBalanceNum = typeof ckBal.balanceNgn === 'number' ? ckBal.balanceNgn : null;
  const utilityStatus: 'green' | 'amber' | 'red' =
    !ckConfigured || !ckBal.available || utilityBalanceNum === null || utilityBalanceNum <= 0
      ? 'red'
      : utilityBalanceNum < 2000
        ? 'amber'
        : 'green';

  const esimBalanceNum = typeof esimBal.balanceUsd === 'number' ? esimBal.balanceUsd : null;
  const esimStatus: 'green' | 'amber' | 'red' =
    !esimConfigured || !esimBal.available || esimBalanceNum === null || esimBalanceNum <= 0
      ? 'red'
      : esimBalanceNum < 10.0
        ? 'amber'
        : 'green';

  const socialBalanceNum = typeof socialBal.balanceUsd === 'number' ? socialBal.balanceUsd : null;
  const socialCurrency = (socialBal.currency || 'USD').toUpperCase();
  const socialLowThreshold = socialCurrency === 'NGN' ? 2000 : 5.0;
  const socialStatus: 'green' | 'amber' | 'red' =
    !socialConfigured || !socialBal.available || socialBalanceNum === null || socialBalanceNum <= 0
      ? 'red'
      : socialBalanceNum < socialLowThreshold
        ? 'amber'
        : 'green';

  // Trigger automated owner alerts ONLY for configured gateways whose live balance is low or empty
  if (ckConfigured && (utilityStatus === 'amber' || utilityStatus === 'red')) {
    recordProviderLowFundsIncident({
      provider: 'clubkonnect',
      serviceName: 'Utility Gateway',
      errorMessage: `Utility Gateway balance is low (${ckBal.formatted}). Please top up your reseller wallet to prevent customer order failures.`,
    });
  }
  if (smsConfigured && (smsStatus === 'amber' || smsStatus === 'red')) {
    recordProviderLowFundsIncident({
      provider: 'smspool',
      serviceName: 'SMS Engine',
      errorMessage: `SMS wholesale balance is low (${smsBal.formatted}). Top up required.`,
    });
  }
  if (esimConfigured && (esimStatus === 'amber' || esimStatus === 'red')) {
    recordProviderLowFundsIncident({
      provider: 'esim_access',
      serviceName: 'eSIM Engine',
      errorMessage: `eSIM wholesale balance is low (${esimBal.formatted}). Top up required.`,
    });
  }
  if (socialConfigured && (socialStatus === 'amber' || socialStatus === 'red')) {
    recordProviderLowFundsIncident({
      provider: 'smm_gateway',
      serviceName: 'Social Gateway',
      errorMessage: `Social Gateway wholesale balance is low (${socialBal.formatted}). Top up required.`,
    });
  }

  return {
    sms: {
      provider: 'SMSPool',
      currency: 'USD',
      configured: smsConfigured,
      balance: smsBalanceNum,
      formatted: smsConfigured ? (smsBal.formatted || '$0.00') : 'Not linked',
      status: smsStatus,
    },
    utility: {
      provider: 'Clubkonnect',
      currency: 'NGN',
      configured: ckConfigured,
      balance: utilityBalanceNum,
      formatted: ckConfigured ? (ckBal.formatted || '₦0') : 'Not linked',
      status: utilityStatus,
    },
    esim: {
      provider: 'eSIM Access',
      currency: 'USD',
      configured: esimConfigured,
      balance: esimBalanceNum,
      formatted: esimConfigured ? (esimBal.formatted || '$0.00') : 'Not linked',
      status: esimStatus,
    },
    social: {
      provider: 'Social Gateway',
      currency: socialCurrency,
      configured: socialConfigured,
      balance: socialBalanceNum,
      formatted: socialConfigured ? (socialBal.formatted || '$0.00') : 'Not linked',
      status: socialStatus,
    },
  };
}
