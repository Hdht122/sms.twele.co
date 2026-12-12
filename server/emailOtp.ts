import crypto from 'node:crypto';

export interface EmailOtpConfigStatus {
  configured: boolean;
  provider: 'resend' | 'brevo' | 'none';
  fromEmail: string;
}

interface StoredOtpRecord {
  uid: string;
  email: string;
  salt: string;
  codeHash: string;
  expiresAtMs: number;
  attempts: number;
  lastSentAtMs: number;
  hourlyCount: number;
  hourWindowStartMs: number;
}

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const OTP_MAX_ATTEMPTS = 5;
const OTP_MAX_SENDS_PER_HOUR = 6;
const PLACEHOLDERS = new Set(['', 'YOUR_RESEND_API_KEY', 'YOUR_BREVO_API_KEY', 'CHANGE_ME']);

const otpMemoryStore = new Map<string, StoredOtpRecord>();

function hashOtpCode(code: string, salt: string): string {
  return crypto
    .createHash('sha256')
    .update(`${salt}:${code}`)
    .digest('hex');
}

export function getEmailOtpConfigStatus(): EmailOtpConfigStatus {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const brevoKey = (process.env.BREVO_API_KEY || '').trim();
  const fromEmail = (process.env.EMAIL_FROM || '').trim();

  if (resendKey && !PLACEHOLDERS.has(resendKey)) {
    return {
      configured: true,
      provider: 'resend',
      fromEmail: fromEmail || 'Twele SMS <onboarding@resend.dev>',
    };
  }

  if (brevoKey && !PLACEHOLDERS.has(brevoKey)) {
    return {
      configured: true,
      provider: 'brevo',
      fromEmail: fromEmail || 'no-reply@sms.twele.co',
    };
  }

  return {
    configured: false,
    provider: 'none',
    fromEmail: fromEmail || 'no-reply@sms.twele.co',
  };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildVerificationEmailHtml(code: string, recipientName: string): string {
  const safeName = escapeHtml(recipientName || 'there');
  const spacedCode = code.split('').join(' ');
  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; background: #faf5ff; border-radius: 16px;">
      <div style="background: #ffffff; border: 1px solid #e9d5ff; border-radius: 16px; padding: 28px; text-align: center;">
        <div style="font-size: 20px; font-weight: 800; color: #0f172a; margin-bottom: 6px;">
          Twele <span style="color: #7C3AED;">SMS</span>
        </div>
        <div style="font-size: 12px; font-weight: 600; color: #7C3AED; margin-bottom: 20px;">
          Send &bull; Receive &bull; Stay Connected
        </div>
        <p style="font-size: 14px; color: #334155; margin: 0 0 16px;">
          Hi ${safeName}, enter this 4-digit code to verify your email and open your Twele SMS dashboard:
        </p>
        <div style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 34px; font-weight: 800; letter-spacing: 8px; color: #E11D74; background: #fdf2f8; border: 1px solid #fbcfe8; border-radius: 12px; padding: 14px 20px; display: inline-block; margin-bottom: 18px;">
          ${spacedCode}
        </div>
        <p style="font-size: 12px; color: #64748b; margin: 0;">
          This code expires in 10 minutes. If you didn&apos;t create a Twele SMS account, you can safely ignore this email.
        </p>
      </div>
    </div>
  `.trim();
}

async function sendViaResend(params: {
  to: string;
  name: string;
  code: string;
  fromEmail: string;
}): Promise<void> {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      from: params.fromEmail,
      to: [params.to],
      subject: `${params.code} is your Twele SMS verification code`,
      html: buildVerificationEmailHtml(params.code, params.name),
      text: `Your Twele SMS 4-digit verification code is: ${params.code}. This code expires in 10 minutes.`,
    }),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
    const msg = data?.message || data?.error || `HTTP ${res.status}`;
    throw new Error(`Email delivery failed: ${String(msg).slice(0, 140)}`);
  }
}

async function sendViaBrevo(params: {
  to: string;
  name: string;
  code: string;
  fromEmail: string;
}): Promise<void> {
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  // Parse optional "Name <email@domain>" format
  const match = params.fromEmail.match(/^(.*)<([^>]+)>$/);
  const senderName = match ? match[1].trim() || 'Twele SMS' : 'Twele SMS';
  const senderEmail = match ? match[2].trim() : params.fromEmail;

  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      sender: { name: senderName, email: senderEmail },
      to: [{ email: params.to, name: params.name || params.to.split('@')[0] }],
      subject: `${params.code} is your Twele SMS verification code`,
      htmlContent: buildVerificationEmailHtml(params.code, params.name),
      textContent: `Your Twele SMS 4-digit verification code is: ${params.code}. This code expires in 10 minutes.`,
    }),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { message?: string } | null;
    const msg = data?.message || `HTTP ${res.status}`;
    throw new Error(`Email delivery failed: ${String(msg).slice(0, 140)}`);
  }
}

export async function issueAndSendEmailOtp(input: {
  uid: string;
  email: string;
  name: string;
}): Promise<{ cooldownSeconds: number; expiresInSeconds: number }> {
  const cfg = getEmailOtpConfigStatus();
  if (!cfg.configured) {
    throw new Error('EMAIL_PROVIDER_NOT_CONFIGURED');
  }

  const now = Date.now();
  const existing = otpMemoryStore.get(input.uid);

  if (existing) {
    const elapsedMs = now - existing.lastSentAtMs;
    if (elapsedMs < OTP_RESEND_COOLDOWN_MS) {
      const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsedMs) / 1000);
      throw new Error(`Please wait ${waitSec}s before requesting another code.`);
    }
    const withinHour = now - existing.hourWindowStartMs < 60 * 60 * 1000;
    if (withinHour && existing.hourlyCount >= OTP_MAX_SENDS_PER_HOUR) {
      throw new Error('Too many verification emails requested. Please try again in an hour.');
    }
  }

  const code = String(crypto.randomInt(1000, 10000));
  const salt = crypto.randomBytes(16).toString('hex');
  const codeHash = hashOtpCode(code, salt);

  if (cfg.provider === 'resend') {
    await sendViaResend({
      to: input.email,
      name: input.name,
      code,
      fromEmail: cfg.fromEmail,
    });
  } else {
    await sendViaBrevo({
      to: input.email,
      name: input.name,
      code,
      fromEmail: cfg.fromEmail,
    });
  }

  const withinHour = existing ? now - existing.hourWindowStartMs < 60 * 60 * 1000 : false;
  otpMemoryStore.set(input.uid, {
    uid: input.uid,
    email: input.email.toLowerCase(),
    salt,
    codeHash,
    expiresAtMs: now + OTP_TTL_MS,
    attempts: 0,
    lastSentAtMs: now,
    hourlyCount: withinHour && existing ? existing.hourlyCount + 1 : 1,
    hourWindowStartMs: withinHour && existing ? existing.hourWindowStartMs : now,
  });

  // Periodic cleanup to keep memory bounded
  if (otpMemoryStore.size > 2000) {
    for (const [key, rec] of otpMemoryStore.entries()) {
      if (rec.expiresAtMs < now - 60 * 60 * 1000) {
        otpMemoryStore.delete(key);
      }
    }
  }

  return {
    cooldownSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
    expiresInSeconds: Math.round(OTP_TTL_MS / 1000),
  };
}

export function verifyEmailOtpCode(input: {
  uid: string;
  email: string;
  code: string;
}): { ok: true } | { ok: false; error: string } {
  const cleanCode = input.code.trim();
  if (!/^\d{4}$/.test(cleanCode)) {
    return { ok: false, error: 'Please enter the 4-digit code sent to your email.' };
  }

  const record = otpMemoryStore.get(input.uid);
  if (!record || record.email !== input.email.toLowerCase()) {
    return { ok: false, error: 'No active verification code found. Tap Resend Code.' };
  }

  if (Date.now() > record.expiresAtMs) {
    otpMemoryStore.delete(input.uid);
    return { ok: false, error: 'This code has expired. Tap Resend Code for a new one.' };
  }

  if (record.attempts >= OTP_MAX_ATTEMPTS) {
    otpMemoryStore.delete(input.uid);
    return {
      ok: false,
      error: 'Too many incorrect attempts. Please tap Resend Code to get a fresh code.',
    };
  }

  const candidateHash = hashOtpCode(cleanCode, record.salt);
  const a = Buffer.from(candidateHash, 'hex');
  const b = Buffer.from(record.codeHash, 'hex');
  const matches = a.length === b.length && crypto.timingSafeEqual(a, b);

  if (!matches) {
    record.attempts += 1;
    const remaining = OTP_MAX_ATTEMPTS - record.attempts;
    if (remaining <= 0) {
      otpMemoryStore.delete(input.uid);
      return {
        ok: false,
        error: 'Incorrect code. Maximum attempts reached — tap Resend Code for a new code.',
      };
    }
    return {
      ok: false,
      error: `Incorrect 4-digit code. ${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} left.`,
    };
  }

  otpMemoryStore.delete(input.uid);
  return { ok: true };
}
