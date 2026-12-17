/**
 * Converts unknown runtime, API, or Firestore errors into clean, human-readable
 * messages for customer-facing screens—never exposing raw JSON payloads,
 * internal stack traces, or developer setup instructions.
 */
export function toUserFriendlyError(error: unknown, fallback: string): string {
  const raw =
    typeof error === 'string'
      ? error.trim()
      : error instanceof Error
        ? error.message.trim()
        : '';

  if (!raw) return fallback;

  // Catch structured JSON error blobs (e.g., from handleFirestoreError)
  if (raw.startsWith('{') || raw.includes('"authInfo"') || raw.includes('"operationType"')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed.error && /permission|denied/i.test(parsed.error)) {
        return 'Your session needs to be refreshed. Please reload or sign in again.';
      }
      if (parsed.error && /offline|unavailable|network/i.test(parsed.error)) {
        return 'Unable to reach Twele SMS right now. Please check your connection and try again.';
      }
    } catch {
      // Fall through to generic safe fallback
    }
    return fallback;
  }

  if (/missing or insufficient permissions|permission-denied/i.test(raw)) {
    return 'Your session needs to be refreshed. Please reload or sign in again.';
  }

  if (/failed to fetch|networkerror|load failed|client is offline|unavailable/i.test(raw)) {
    return 'Unable to reach Twele SMS right now. Please check your connection and try again.';
  }

  // Strip raw Firebase prefix and avoid leaking HTML error pages or environment variable hints
  const cleaned = raw.replace(/^Firebase:\s*/i, '');
  if (
    /<!doctype|<html|<head|<body|<title|<\/[a-z]+>/i.test(cleaned) ||
    /FIREBASE_SERVICE_ACCOUNT|firestore\.rules|Firebase Console|BREVO_API_KEY|SMS_API_KEY/i.test(
      cleaned
    )
  ) {
    return fallback;
  }

  return cleaned.length > 200 ? `${cleaned.slice(0, 197)}...` : cleaned;
}
