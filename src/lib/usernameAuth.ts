const USERNAME_MAP_KEY = 'twelesms_username_map_v1';
const PENDING_USERNAME_KEY = 'twelesms_pending_username_v1';

export const USERNAME_REGEX = /^[a-z0-9._-]{3,30}$/;

export function normalizeUsername(raw: string): string {
  return raw
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 30);
}

export function isValidUsername(raw: string): boolean {
  return USERNAME_REGEX.test(normalizeUsername(raw));
}

export function buildDefaultUsername(
  displayName?: string | null,
  email?: string | null,
  uid?: string
): string {
  const emailPrefix = email && email.includes('@') ? email.split('@')[0] : '';
  const fromLocal = email ? findLocalUsernameByEmail(email) : null;
  const candidate = normalizeUsername(fromLocal || displayName || emailPrefix || '');
  if (candidate.length >= 3) {
    return candidate.slice(0, 30);
  }
  const suffix = (uid || 'user').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6) || '123';
  return `${candidate || 'user'}${suffix}`.slice(0, 30);
}

export function savePendingSignupUsername(username: string): void {
  const normalized = normalizeUsername(username);
  if (!normalized) return;
  try {
    sessionStorage.setItem(PENDING_USERNAME_KEY, normalized);
  } catch {
    // Ignore storage errors
  }
}

export function consumePendingSignupUsername(): string | null {
  try {
    const val = sessionStorage.getItem(PENDING_USERNAME_KEY);
    if (val) {
      sessionStorage.removeItem(PENDING_USERNAME_KEY);
      return normalizeUsername(val);
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

export function saveLocalUsernameMapping(username: string, email: string): void {
  const normalized = normalizeUsername(username);
  const cleanEmail = email.trim().toLowerCase();
  if (!normalized || !cleanEmail.includes('@')) return;
  try {
    const raw = localStorage.getItem(USERNAME_MAP_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    for (const [k, v] of Object.entries(map)) {
      if (v.toLowerCase() === cleanEmail && k !== normalized) {
        delete map[k];
      }
    }
    map[normalized] = cleanEmail;
    localStorage.setItem(USERNAME_MAP_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

export function findLocalUsernameByEmail(email: string): string | null {
  const target = email.trim().toLowerCase();
  if (!target) return null;
  try {
    const raw = localStorage.getItem(USERNAME_MAP_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, string>;
    const match = Object.entries(map).find(([, v]) => v.toLowerCase() === target);
    return match?.[0] || null;
  } catch {
    return null;
  }
}

export async function checkUsernameAvailable(
  username: string,
  uid?: string
): Promise<{ available: boolean; normalized: string }> {
  const normalized = normalizeUsername(username);
  if (!USERNAME_REGEX.test(normalized)) {
    return { available: false, normalized };
  }
  try {
    const res = await fetch('/api/auth/check-username', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: normalized, uid }),
    });
    if (res.ok) {
      const data = (await res.json()) as { available?: boolean; normalized?: string };
      return {
        available: Boolean(data.available),
        normalized: data.normalized || normalized,
      };
    }
  } catch {
    // Fallback to optimistic availability if backend unreachable
  }
  return { available: true, normalized };
}

export async function registerUsernameDirectory(
  username: string,
  email: string,
  uid: string
): Promise<{ ok: boolean; username: string; error?: string }> {
  const normalized = normalizeUsername(username);
  const cleanEmail = email.trim().toLowerCase();
  if (!USERNAME_REGEX.test(normalized)) {
    return {
      ok: false,
      username: normalized,
      error: 'Username must be 3–30 characters using letters, numbers, dots, underscores, or hyphens.',
    };
  }
  try {
    const res = await fetch('/api/auth/register-username', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: normalized, email: cleanEmail, uid }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      username?: string;
      error?: string;
    };
    if (!res.ok) {
      return {
        ok: false,
        username: normalized,
        error: data.error || 'That username is already taken. Please try another.',
      };
    }
    const finalName = data.username || normalized;
    saveLocalUsernameMapping(finalName, cleanEmail);
    return { ok: true, username: finalName };
  } catch {
    saveLocalUsernameMapping(normalized, cleanEmail);
    return { ok: true, username: normalized };
  }
}

export async function resolveEmailFromIdentifier(identifier: string): Promise<string | null> {
  const trimmed = identifier.trim();
  if (!trimmed) return null;

  // Treat as email if '@' appears after the first character (e.g. name@gmail.com)
  const atIndex = trimmed.indexOf('@');
  if (atIndex > 0) {
    return trimmed.toLowerCase();
  }

  const normalized = normalizeUsername(trimmed);
  if (!normalized) return null;

  try {
    const res = await fetch('/api/auth/resolve-identifier', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: normalized }),
    });
    if (res.ok) {
      const data = (await res.json()) as { email?: string };
      if (data.email && data.email.includes('@')) {
        saveLocalUsernameMapping(normalized, data.email);
        return data.email;
      }
    }
  } catch {
    // Fallback to localStorage below
  }

  try {
    const raw = localStorage.getItem(USERNAME_MAP_KEY);
    if (raw) {
      const map = JSON.parse(raw) as Record<string, string>;
      const mapped = map[normalized];
      if (mapped && mapped.includes('@')) return mapped;
    }
  } catch {
    // Ignore storage errors
  }

  return null;
}
