export interface ExtractionResult {
  extractedCode: string | null;
  extractedLink: string | null;
  codePattern: string | null;
}

export function extractVerificationData(
  body: string,
  subject?: string | null,
  explicitCode?: string | null
): ExtractionResult {
  const combined = [subject || '', body || ''].filter(Boolean).join('\n');

  const linkMatch = combined.match(/https?:\/\/[^\s<>"')]+/i);
  const extractedLink = linkMatch ? linkMatch[0] : null;

  if (explicitCode && explicitCode.trim()) {
    return {
      extractedCode: explicitCode.trim(),
      extractedLink,
      codePattern: 'Explicit OTP Field',
    };
  }

  const prefixedMatch = combined.match(/\b([A-Z]{1,4}-\d{4,8})\b/);
  if (prefixedMatch) {
    return {
      extractedCode: prefixedMatch[1],
      extractedLink,
      codePattern: 'Prefixed Verification Code',
    };
  }

  const keywordNumeric = combined.match(
    /(?:verification\s*code|security\s*code|auth(?:entication)?\s*code|passcode|one[- ]time\s*(?:password|code)|otp|pin|code)\s*(?:is|:|=|-|\s)\s*(\d{3}[-\s]?\d{3}|\d{4,8})\b/i
  );
  if (keywordNumeric) {
    const clean = keywordNumeric[1].replace(/[-\s]/g, '');
    return {
      extractedCode: clean,
      extractedLink,
      codePattern: `${clean.length}-digit OTP`,
    };
  }

  const keywordAlpha = combined.match(
    /(?:verification\s*code|code|token|otp|key)\s*(?:is|:|=)\s*([A-Z0-9]{4,6}-[A-Z0-9]{4,6}|[A-Z0-9]{6,10})\b/i
  );
  if (keywordAlpha && /\d/.test(keywordAlpha[1])) {
    return {
      extractedCode: keywordAlpha[1],
      extractedLink,
      codePattern: 'Alphanumeric Code',
    };
  }

  const sixDigitMatch = combined.match(/(?:^|[\s:(])(\d{6})(?:$|[\s.,)!?])/);
  if (sixDigitMatch) {
    return {
      extractedCode: sixDigitMatch[1],
      extractedLink,
      codePattern: '6-digit OTP',
    };
  }

  const numericMatches = combined.match(/\b\d{4,8}\b/g);
  if (numericMatches && numericMatches.length > 0) {
    const nonYear = numericMatches.find((n) => !/^20[2-3]\d$/.test(n)) || numericMatches[0];
    return {
      extractedCode: nonYear,
      extractedLink,
      codePattern: `${nonYear.length}-digit OTP`,
    };
  }

  return {
    extractedCode: null,
    extractedLink,
    codePattern: extractedLink ? 'Verification Link' : null,
  };
}

export function formatRelativeTime(isoDate: string, nowMs: number = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(isoDate).getTime()) / 1000));
  if (diffSec < 10) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export function formatClockTime(isoDate: string): string {
  try {
    return new Date(isoDate).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return isoDate;
  }
}

export function formatRemainingTtl(expiresAtIso: string, nowMs: number = Date.now()): string {
  const diffSec = Math.floor((new Date(expiresAtIso).getTime() - nowMs) / 1000);
  if (diffSec <= 0) return 'Window elapsed';
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${mins}m ${String(secs).padStart(2, '0')}s remaining`;
}
