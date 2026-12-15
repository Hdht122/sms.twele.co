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
  lockedUntilMs: number | null;
  lastSentAtMs: number;
  hourlyCount: number;
  hourWindowStartMs: number;
}

const OTP_DIGITS = 6;
const OTP_TTL_MS = 15 * 60 * 1000; // 15 minutes
const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const OTP_MAX_ATTEMPTS = 5;
const OTP_LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes
const OTP_MAX_SENDS_PER_HOUR = 8;
const DEFAULT_FROM_ADDRESS = 'support@sms.twele.co';
const DEFAULT_FROM_HEADER = 'TweleSMS Security Team <support@sms.twele.co>';
const PLACEHOLDERS = new Set(['', 'YOUR_RESEND_API_KEY', 'YOUR_BREVO_API_KEY', 'CHANGE_ME']);

const otpMemoryStore = new Map<string, StoredOtpRecord>();

function hashOtpCode(code: string, salt: string): string {
  return crypto
    .createHash('sha256')
    .update(`${salt}:${code}`)
    .digest('hex');
}

function resolveSecurityFromHeader(): string {
  const rawFrom = (process.env.EMAIL_FROM || '').trim();
  if (!rawFrom) {
    return DEFAULT_FROM_HEADER;
  }
  const angleMatch = rawFrom.match(/<([^>]+)>/);
  const address = (angleMatch ? angleMatch[1] : rawFrom).trim();
  if (address && address.includes('@')) {
    return `TweleSMS Security Team <${address}>`;
  }
  return `TweleSMS Security Team <${DEFAULT_FROM_ADDRESS}>`;
}

export function getEmailOtpConfigStatus(): EmailOtpConfigStatus {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const brevoKey = (process.env.BREVO_API_KEY || '').trim();
  const fromEmail = resolveSecurityFromHeader();

  if (resendKey && !PLACEHOLDERS.has(resendKey)) {
    return {
      configured: true,
      provider: 'resend',
      fromEmail,
    };
  }

  if (brevoKey && !PLACEHOLDERS.has(brevoKey)) {
    return {
      configured: true,
      provider: 'brevo',
      fromEmail,
    };
  }

  return {
    configured: false,
    provider: 'none',
    fromEmail,
  };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildVerificationEmailContent(code: string, recipientName: string): {
  subject: string;
  text: string;
  html: string;
} {
  const userName = (recipientName || 'Customer').trim();
  const safeName = escapeHtml(userName);
  const safeCode = escapeHtml(code);

  const subject = 'TweleSMS – Your Account Verification Code';
  const text = [
    `Dear ${userName},`,
    '',
    'Welcome to TweleSMS!',
    '',
    'Thank you for creating an account with us.',
    '',
    'To complete your registration and verify your email address, please enter the six-digit verification code below:',
    '',
    'YOUR VERIFICATION CODE:',
    code,
    '',
    'This code expires in 15 minutes.',
    '',
    'If you did not create a TweleSMS account, you can safely ignore this email.',
    '',
    'Thank you,',
    'TweleSMS Security Team',
    '',
    'Rent or buy virtual numbers for instant OTP verification, buy airtime and mobile data, subscribe to cable TV, recharge prepaid electricity meters, and purchase gift cards with TweleSMS.',
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; background: #f5f3ff; border-radius: 18px;">
      <div style="background: #ffffff; border: 1px solid #e9d5ff; border-radius: 16px; padding: 28px; color: #1e293b;">
        <div style="font-size: 22px; font-weight: 800; color: #0f172a; margin-bottom: 18px; text-align: center;">
          Twele<span style="color: #7C3AED;">SMS</span>
        </div>
        <p style="font-size: 14px; line-height: 1.6; margin: 0 0 12px;">Dear ${safeName},</p>
        <p style="font-size: 14px; line-height: 1.6; margin: 0 0 12px; font-weight: 600;">Welcome to TweleSMS!</p>
        <p style="font-size: 14px; line-height: 1.6; margin: 0 0 12px;">Thank you for creating an account with us.</p>
        <p style="font-size: 14px; line-height: 1.6; margin: 0 0 18px;">To complete your registration and verify your email address, please enter the six-digit verification code below:</p>
        <div style="background: #fdf2f8; border: 1px solid #fbcfe8; border-radius: 12px; padding: 16px 20px; text-align: center; margin: 0 0 18px;">
          <div style="font-size: 11px; font-weight: 700; letter-spacing: 1px; color: #64748b; margin-bottom: 8px;">YOUR VERIFICATION CODE:</div>
          <div style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 32px; font-weight: 800; letter-spacing: 6px; color: #E11D74;">${safeCode}</div>
        </div>
        <p style="font-size: 13px; color: #334155; line-height: 1.6; margin: 0 0 12px;">This code expires in 15 minutes.</p>
        <p style="font-size: 13px; color: #475569; line-height: 1.6; margin: 0 0 18px;">If you did not create a TweleSMS account, you can safely ignore this email.</p>
        <p style="font-size: 14px; color: #1e293b; line-height: 1.6; margin: 0 0 18px;">
          Thank you,<br />
          <strong>TweleSMS Security Team</strong>
        </p>
        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 18px 0;" />
        <p style="font-size: 12px; color: #64748b; line-height: 1.6; margin: 0;">
          Rent or buy virtual numbers for instant OTP verification, buy airtime and mobile data, subscribe to cable TV, recharge prepaid electricity meters, and purchase gift cards with TweleSMS.
        </p>
      </div>
    </div>
  `.trim();

  return { subject, text, html };
}

async function sendViaResend(params: {
  to: string;
  name: string;
  code: string;
  fromEmail: string;
}): Promise<void> {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const content = buildVerificationEmailContent(params.code, params.name);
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
      subject: content.subject,
      html: content.html,
      text: content.text,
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
  const match = params.fromEmail.match(/^(.*)<([^>]+)>$/);
  const senderName = match ? match[1].trim() || 'TweleSMS Security Team' : 'TweleSMS Security Team';
  const senderEmail = match ? match[2].trim() : DEFAULT_FROM_ADDRESS;
  const content = buildVerificationEmailContent(params.code, params.name);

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
      subject: content.subject,
      htmlContent: content.html,
      textContent: content.text,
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
    if (existing.lockedUntilMs && existing.lockedUntilMs > now) {
      const waitMin = Math.ceil((existing.lockedUntilMs - now) / 60000);
      throw new Error(
        `Too many failed attempts. Please wait ${waitMin} ${waitMin === 1 ? 'minute' : 'minutes'} before requesting a new code.`
      );
    }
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

  const minVal = 10 ** (OTP_DIGITS - 1);
  const maxVal = 10 ** OTP_DIGITS;
  const code = String(crypto.randomInt(minVal, maxVal));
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
    lockedUntilMs: null,
    lastSentAtMs: now,
    hourlyCount: withinHour && existing ? existing.hourlyCount + 1 : 1,
    hourWindowStartMs: withinHour && existing ? existing.hourWindowStartMs : now,
  });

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
  if (!/^\d{6}$/.test(cleanCode)) {
    return { ok: false, error: 'Please enter the 6-digit code sent to your email.' };
  }

  const record = otpMemoryStore.get(input.uid);
  if (!record || record.email !== input.email.toLowerCase()) {
    return { ok: false, error: 'No active verification code found. Please resend a new code.' };
  }

  const now = Date.now();
  if (record.lockedUntilMs && record.lockedUntilMs > now) {
    const waitMin = Math.ceil((record.lockedUntilMs - now) / 60000);
    return {
      ok: false,
      error: `Too many failed attempts. Please wait ${waitMin} ${waitMin === 1 ? 'minute' : 'minutes'} before trying again.`,
    };
  }

  if (now > record.expiresAtMs) {
    otpMemoryStore.delete(input.uid);
    return { ok: false, error: 'This code has expired. Please request a new verification code.' };
  }

  const candidateHash = hashOtpCode(cleanCode, record.salt);
  const a = Buffer.from(candidateHash, 'hex');
  const b = Buffer.from(record.codeHash, 'hex');
  const matches = a.length === b.length && crypto.timingSafeEqual(a, b);

  if (!matches) {
    record.attempts += 1;
    const remaining = OTP_MAX_ATTEMPTS - record.attempts;
    if (remaining <= 0) {
      record.codeHash = '';
      record.salt = '';
      record.lockedUntilMs = now + OTP_LOCKOUT_MS;
      return {
        ok: false,
        error: 'Too many failed attempts. Verification is locked for 15 minutes.',
      };
    }
    return {
      ok: false,
      error: `Incorrect 6-digit code. ${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} left.`,
    };
  }

  otpMemoryStore.delete(input.uid);
  return { ok: true };
}
