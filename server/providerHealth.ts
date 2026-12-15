import { FieldValue } from 'firebase-admin/firestore';
import { getClubkonnectConfigStatus, getClubkonnectWalletBalance } from './clubkonnect.ts';
import { getAdminDb, isAdminFirestoreConfigured } from './firebaseAdmin.ts';
import { sendOwnerProviderStatusAlertEmail } from './opsSecurity.ts';
import { getLiveSmsProviderBalance, getSmsProviderConfig } from './smsProvider.ts';

export type MonitoredProviderId = 'smspool' | 'clubkonnect';
export type ProviderHealthStatus = 'operational' | 'degraded' | 'down';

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
}

export interface ServiceOperationalState {
  operational: boolean;
  status: ProviderHealthStatus;
  provider: MonitoredProviderId;
  message: string | null;
}

const POLL_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes
const DEGRADED_LATENCY_MS = 3500;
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
};

// Track whether an outage/degraded alert has already been sent for each provider
// so we send strictly ONE alert email on degraded/down and ONE recovery email on operational
const providerAlertActive: Record<MonitoredProviderId, boolean> = {
  smspool: false,
  clubkonnect: false,
};

let monitorTimer: ReturnType<typeof setInterval> | null = null;
let checkInFlight: Promise<void> | null = null;

function persistProviderHealthSnapshot(): void {
  if (!isAdminFirestoreConfigured()) return;
  try {
    const db = getAdminDb();
    const sms = providerStates.smspool;
    const ck = providerStates.clubkonnect;

    // Persist consolidated snapshot in Firestore `system_status/providers`
    void db
      .collection('system_status')
      .doc('providers')
      .set(
        {
          smspool: {
            provider: sms.provider,
            label: sms.label,
            configured: sms.configured,
            status: sms.status,
            latencyMs: sms.latencyMs,
            consecutiveFailures: sms.consecutiveFailures,
            lastChecked: FieldValue.serverTimestamp(),
            lastError: sms.lastError,
          },
          clubkonnect: {
            provider: ck.provider,
            label: ck.label,
            configured: ck.configured,
            status: ck.status,
            latencyMs: ck.latencyMs,
            consecutiveFailures: ck.consecutiveFailures,
            lastChecked: FieldValue.serverTimestamp(),
            lastError: ck.lastError,
          },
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
  const alertAlreadySent = providerAlertActive[entry.provider];

  if (entry.status === 'operational') {
    // Send strictly ONE recovery email when transitioning back to operational
    if (alertAlreadySent) {
      providerAlertActive[entry.provider] = false;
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

  // Send strictly ONE alert email when entering degraded/down; never repeat while still unhealthy
  if (!alertAlreadySent) {
    providerAlertActive[entry.provider] = true;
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

export async function runProviderHealthChecks(): Promise<ProviderHealthEntry[]> {
  if (!checkInFlight) {
    checkInFlight = Promise.all([
      checkSmsProviderHealth(),
      checkClubkonnectHealth(),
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

export function getProviderHealthSnapshot(includeBalances: boolean): ProviderHealthEntry[] {
  return (['smspool', 'clubkonnect'] as MonitoredProviderId[]).map((key) => {
    const entry = providerStates[key];
    return {
      ...entry,
      balanceFormatted: includeBalances ? entry.balanceFormatted : null,
    };
  });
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
      provider: 'smspool',
      message: smsOperational ? null : MAINTENANCE_NOTICE,
    },
    airtime: {
      operational: vtuOperational,
      status: vtuEntry.status,
      provider: 'clubkonnect',
      message: vtuOperational ? null : MAINTENANCE_NOTICE,
    },
    data: {
      operational: vtuOperational,
      status: vtuEntry.status,
      provider: 'clubkonnect',
      message: vtuOperational ? null : MAINTENANCE_NOTICE,
    },
  };
}
