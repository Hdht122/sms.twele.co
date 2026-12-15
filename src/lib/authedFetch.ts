import { auth } from '../firebase';

export interface AuthedJsonResult<T> {
  res: Response;
  data: T & { error?: string; code?: string };
}

/**
 * Performs an authenticated JSON fetch using the current Firebase user's ID token.
 * Automatically force-refreshes the ID token once if the server returns 401
 * (unless the 401 is an explicit inactivity session timeout).
 */
export async function authedFetchJson<T = Record<string, unknown>>(
  url: string,
  init?: RequestInit
): Promise<AuthedJsonResult<T>> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in to continue.');
  }

  const execute = async (forceRefresh: boolean) => {
    const token = await currentUser.getIdToken(forceRefresh);
    const headers = new Headers(init?.headers || {});
    headers.set('Authorization', `Bearer ${token}`);
    if (init?.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const res = await fetch(url, { ...init, headers });
    const data = (await res.json().catch(() => ({}))) as T & {
      error?: string;
      code?: string;
    };
    return { res, data };
  };

  const first = await execute(false);
  if (first.res.status === 401 && first.data?.code !== 'SESSION_IDLE_TIMEOUT') {
    try {
      return await execute(true);
    } catch {
      return first;
    }
  }
  return first;
}
