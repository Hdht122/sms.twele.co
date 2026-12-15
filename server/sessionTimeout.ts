export type SessionTimeoutRole = 'owner' | 'staff' | 'user';

// Exact inactivity auto-logout thresholds
export const USER_IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes
export const STAFF_IDLE_TIMEOUT_MS = 60 * 60 * 1000; // 1 hour
export const OWNER_IDLE_TIMEOUT_MS = 120 * 60 * 1000; // 2 hours

interface SessionActivityEntry {
  lastActivityAtMs: number;
  lastAuthTimeSec: number;
}

const sessionActivityStore = new Map<string, SessionActivityEntry>();

export function getIdleTimeoutMsForRole(role: SessionTimeoutRole): number {
  if (role === 'owner') return OWNER_IDLE_TIMEOUT_MS;
  if (role === 'staff') return STAFF_IDLE_TIMEOUT_MS;
  return USER_IDLE_TIMEOUT_MS;
}

export function getIdleTimeoutLabelForRole(role: SessionTimeoutRole): string {
  if (role === 'owner') return '2 hours';
  if (role === 'staff') return '1 hour';
  return '30 minutes';
}

export function resetUserSessionActivity(uid: string, authTimeSec?: number): void {
  if (!uid) return;
  if (sessionActivityStore.size > 5000) {
    const cutoff = Date.now() - OWNER_IDLE_TIMEOUT_MS * 2;
    for (const [key, entry] of sessionActivityStore.entries()) {
      if (entry.lastActivityAtMs < cutoff) {
        sessionActivityStore.delete(key);
      }
    }
  }
  sessionActivityStore.set(uid, {
    lastActivityAtMs: Date.now(),
    lastAuthTimeSec: typeof authTimeSec === 'number' && authTimeSec > 0 ? authTimeSec : Math.floor(Date.now() / 1000),
  });
}

export function clearUserSessionActivity(uid: string): void {
  if (!uid) return;
  sessionActivityStore.delete(uid);
}

export function verifyAndTouchSessionActivity(input: {
  uid: string;
  role: SessionTimeoutRole;
  authTimeSec?: number;
}): {
  expired: boolean;
  timeoutMs: number;
  idleMs: number;
  message?: string;
} {
  const timeoutMs = getIdleTimeoutMsForRole(input.role);
  const now = Date.now();
  const tokenAuthSec = typeof input.authTimeSec === 'number' && input.authTimeSec > 0 ? input.authTimeSec : 0;

  const existing = sessionActivityStore.get(input.uid);

  // If the user freshly re-authenticated (newer Firebase auth_time), reset their idle timer
  if (existing && tokenAuthSec > existing.lastAuthTimeSec) {
    sessionActivityStore.set(input.uid, {
      lastActivityAtMs: now,
      lastAuthTimeSec: tokenAuthSec,
    });
    return { expired: false, timeoutMs, idleMs: 0 };
  }

  if (!existing) {
    // Seed server activity on first observed call after boot
    sessionActivityStore.set(input.uid, {
      lastActivityAtMs: now,
      lastAuthTimeSec: tokenAuthSec || Math.floor(now / 1000),
    });
    return { expired: false, timeoutMs, idleMs: 0 };
  }

  const idleMs = now - existing.lastActivityAtMs;
  if (idleMs > timeoutMs) {
    sessionActivityStore.delete(input.uid);
    return {
      expired: true,
      timeoutMs,
      idleMs,
      message: `Your session expired after ${getIdleTimeoutLabelForRole(input.role)} of inactivity. Please sign in again with Face ID or your credentials.`,
    };
  }

  existing.lastActivityAtMs = now;
  return { expired: false, timeoutMs, idleMs };
}
