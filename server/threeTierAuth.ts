import crypto from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { generateSecret, generateURI, verifySync } from 'otplib';
import QRCode from 'qrcode';
import {
  createCustomAuthTokenAdmin,
  findAuthUserByEmailAdmin,
  findOrCreateVerifiedUserAdmin,
  findStaffAdminRecordByEmail,
  getAdminDb,
  isAdminFirestoreConfigured,
  markUserEmailVerifiedAdmin,
} from './firebaseAdmin.ts';

export const OWNER_EMAIL = 'mickelectrical22@gmail.com';
const TOTP_ISSUER = 'TweleSMS';

const STAFF_OTP_DIGITS = 5;
const STAFF_OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const USER_OTP_DIGITS = 6;
const USER_OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes
const MAX_SENDS_PER_HOUR = 8;

const PLACEHOLDERS = new Set(['', 'YOUR_RESEND_API_KEY', 'YOUR_BREVO_API_KEY', 'CHANGE_ME']);

export type AuthTierRole = 'owner' | 'staff' | 'user';

interface BackupCodeHashEntry {
  id: string;
  salt: string;
  hash: string;
}

interface AdminSecurityDoc {
  ownerUid: string;
  email: string;
  totpEnabled: boolean;
  totpSecret: string | null;
  pendingSecret: string | null;
  backupCodeHashes: BackupCodeHashEntry[];
  failedAttempts: number;
  lockedUntilMs: number | null;
  lastVerifiedTimeStep: number | null;
}

interface StoredEmailOtpDoc {
  email: string;
  role: 'staff' | 'user';
  codeLength: number;
  salt: string;
  codeHash: string;
  expiresAtMs: number;
  consumed: boolean;
  failedAttempts: number;
  lockedUntilMs: number | null;
  lastSentAtMs: number;
  hourlyCount: number;
  hourWindowStartMs: number;
}

export interface EmailProviderConfig {
  configured: boolean;
  provider: 'resend' | 'brevo' | 'none';
  fromEmail: string;
}

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isOwnerEmail(email: string): boolean {
  return normalizeEmail(email) === OWNER_EMAIL;
}

export function isValidEmailAddress(email: string): boolean {
  const clean = normalizeEmail(email);
  return clean.length >= 3 && clean.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean);
}

function hashWithSalt(value: string, salt: string): string {
  return crypto.createHash('sha256').update(`${salt}:${value}`).digest('hex');
}

function timingSafeHexEquals(hexA: string, hexB: string): boolean {
  if (!hexA || !hexB || hexA.length !== hexB.length) return false;
  const bufA = Buffer.from(hexA, 'hex');
  const bufB = Buffer.from(hexB, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function emailDocId(email: string): string {
  return crypto.createHash('sha256').update(normalizeEmail(email)).digest('hex');
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getThreeTierEmailConfig(): EmailProviderConfig {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const brevoKey = (process.env.BREVO_API_KEY || '').trim();
  const customFrom = (process.env.EMAIL_FROM || '').trim();

  if (resendKey && !PLACEHOLDERS.has(resendKey)) {
    return {
      configured: true,
      provider: 'resend',
      fromEmail: customFrom || 'Twele SMS Support <support@sms.twele.co>',
    };
  }

  if (brevoKey && !PLACEHOLDERS.has(brevoKey)) {
    return {
      configured: true,
      provider: 'brevo',
      fromEmail: customFrom || 'Twele SMS Support <support@sms.twele.co>',
    };
  }

  return {
    configured: false,
    provider: 'none',
    fromEmail: customFrom || 'Twele SMS Support <support@sms.twele.co>',
  };
}

function buildOtpEmailHtml(params: {
  code: string;
  role: 'staff' | 'user';
  recipientName: string;
  expiryMinutes: number;
}): string {
  const safeName = escapeHtml(params.recipientName || 'there');
  const spacedCode = params.code.split('').join(' ');
  const badgeText =
    params.role === 'staff' ? 'Staff Admin Sign-In Verification' : 'Account Verification Code';
  const bodyCopy =
    params.role === 'staff'
      ? `Hi ${safeName}, enter this 5-digit one-time code to sign into the Twele SMS Staff Dashboard:`
      : `Hi ${safeName}, enter this 6-digit verification code to sign in to your Twele SMS dashboard:`;

  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; background: #1e1b4b; border-radius: 18px;">
      <div style="background: #ffffff; border: 1px solid #e9d5ff; border-radius: 16px; padding: 28px; text-align: center;">
        <div style="font-size: 21px; font-weight: 800; color: #0f172a; margin-bottom: 4px;">
          Twele <span style="color: #7C3AED;">SMS</span>
        </div>
        <div style="font-size: 12px; font-weight: 700; color: #7C3AED; margin-bottom: 18px;">
          ${badgeText}
        </div>
        <p style="font-size: 14px; color: #334155; margin: 0 0 18px; line-height: 1.5;">
          ${bodyCopy}
        </p>
        <div style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #E11D74; background: #fdf2f8; border: 1px solid #fbcfe8; border-radius: 12px; padding: 14px 20px; display: inline-block; margin-bottom: 18px;">
          ${spacedCode}
        </div>
        <p style="font-size: 12px; color: #64748b; margin: 0; line-height: 1.5;">
          This single-use code expires in <strong>${params.expiryMinutes} minutes</strong>. Never share this code with anyone.
        </p>
      </div>
    </div>
  `.trim();
}

async function deliverOtpEmail(params: {
  to: string;
  name: string;
  code: string;
  role: 'staff' | 'user';
  expiryMinutes: number;
}): Promise<void> {
  const cfg = getThreeTierEmailConfig();
  if (!cfg.configured) {
    throw new Error('EMAIL_PROVIDER_NOT_CONFIGURED');
  }

  const subject =
    params.role === 'staff'
      ? `${params.code} — Twele SMS Staff Admin Sign-In Code`
      : `${params.code} is your Twele SMS verification code`;
  const html = buildOtpEmailHtml({
    code: params.code,
    role: params.role,
    recipientName: params.name,
    expiryMinutes: params.expiryMinutes,
  });
  const text = `Your Twele SMS ${params.code.length}-digit verification code is: ${params.code}. It expires in ${params.expiryMinutes} minutes.`;

  if (cfg.provider === 'resend') {
    const apiKey = (process.env.RESEND_API_KEY || '').trim();
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        from: cfg.fromEmail,
        to: [params.to],
        subject,
        html,
        text,
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as {
        message?: string;
        error?: string;
      } | null;
      const msg = data?.message || data?.error || `HTTP ${res.status}`;
      throw new Error(`Email delivery failed: ${String(msg).slice(0, 140)}`);
    }
    return;
  }

  // Brevo fallback
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  const match = cfg.fromEmail.match(/^(.*)<([^>]+)>$/);
  const senderName = match ? match[1].trim() || 'Twele SMS Support' : 'Twele SMS Support';
  const senderEmail = match ? match[2].trim() : cfg.fromEmail;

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
      subject,
      htmlContent: html,
      textContent: text,
    }),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { message?: string } | null;
    const msg = data?.message || `HTTP ${res.status}`;
    throw new Error(`Email delivery failed: ${String(msg).slice(0, 140)}`);
  }
}

export async function resolveEmailTier(email: string): Promise<{
  role: AuthTierRole;
  staffUid?: string;
}> {
  const cleanEmail = normalizeEmail(email);
  if (cleanEmail === OWNER_EMAIL) {
    return { role: 'owner' };
  }
  const staff = await findStaffAdminRecordByEmail(cleanEmail);
  if (staff) {
    return { role: 'staff', staffUid: staff.uid };
  }
  return { role: 'user' };
}

/* ==========================================================================
   TIER 1: OWNER MANDATORY TOTP (RFC 6238, 6 digits, 30s) + 8 BACKUP CODES
   Stored exclusively in admin_security/{ownerUid} (Admin SDK only)
   ========================================================================== */

export async function getOwnerTotpStatus(ownerUid: string): Promise<{
  totpEnabled: boolean;
  remainingBackupCodes: number;
  lockedUntilMs: number | null;
}> {
  if (!isAdminFirestoreConfigured()) {
    return { totpEnabled: false, remainingBackupCodes: 0, lockedUntilMs: null };
  }
  const db = getAdminDb();
  const snap = await db.collection('admin_security').doc(ownerUid).get();
  if (!snap.exists) {
    return { totpEnabled: false, remainingBackupCodes: 0, lockedUntilMs: null };
  }
  const data = snap.data() as Partial<AdminSecurityDoc>;
  const hashes = Array.isArray(data.backupCodeHashes) ? data.backupCodeHashes : [];
  const lockedUntilMs =
    typeof data.lockedUntilMs === 'number' && data.lockedUntilMs > Date.now()
      ? data.lockedUntilMs
      : null;
  return {
    totpEnabled: Boolean(data.totpEnabled && data.totpSecret),
    remainingBackupCodes: hashes.length,
    lockedUntilMs,
  };
}

export async function getOwnerTotpEnrolledByEmail(): Promise<{
  ownerUid: string | null;
  totpEnabled: boolean;
  accountExists: boolean;
}> {
  const ownerAuth = await findAuthUserByEmailAdmin(OWNER_EMAIL);
  if (!ownerAuth) {
    return { ownerUid: null, totpEnabled: false, accountExists: false };
  }
  const status = await getOwnerTotpStatus(ownerAuth.uid);
  return {
    ownerUid: ownerAuth.uid,
    totpEnabled: status.totpEnabled,
    accountExists: true,
  };
}

export async function beginOwnerTotpSetup(
  ownerUid: string,
  ownerEmail: string
): Promise<{
  qrCodeDataUrl: string;
  manualSecret: string;
  issuer: string;
  accountName: string;
}> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const cleanEmail = normalizeEmail(ownerEmail);
  if (cleanEmail !== OWNER_EMAIL) {
    throw new Error('Only the platform Owner can enroll TOTP.');
  }

  const secret = generateSecret();
  const otpauthUri = generateURI({
    issuer: TOTP_ISSUER,
    label: cleanEmail,
    secret,
    digits: 6,
    period: 30,
  });

  const qrCodeDataUrl = await QRCode.toDataURL(otpauthUri, {
    width: 240,
    margin: 2,
    color: {
      dark: '#1e1b4b',
      light: '#ffffff',
    },
  });

  const db = getAdminDb();
  await db
    .collection('admin_security')
    .doc(ownerUid)
    .set(
      {
        ownerUid,
        email: cleanEmail,
        pendingSecret: secret,
        pendingCreatedAtMs: Date.now(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

  return {
    qrCodeDataUrl,
    manualSecret: secret,
    issuer: TOTP_ISSUER,
    accountName: cleanEmail,
  };
}

function generateEightBackupCodes(): {
  plaintextCodes: string[];
  hashedEntries: BackupCodeHashEntry[];
} {
  const plaintextCodes: string[] = [];
  const hashedEntries: BackupCodeHashEntry[] = [];
  for (let i = 0; i < 8; i += 1) {
    const hex = crypto.randomBytes(4).toString('hex').toUpperCase();
    const formatted = `${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
    const normalized = hex;
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashWithSalt(normalized, salt);
    plaintextCodes.push(formatted);
    hashedEntries.push({
      id: `bk_${i + 1}_${crypto.randomBytes(4).toString('hex')}`,
      salt,
      hash,
    });
  }
  return { plaintextCodes, hashedEntries };
}

export async function confirmOwnerTotpSetup(input: {
  ownerUid: string;
  ownerEmail: string;
  code: string;
}): Promise<{
  backupCodes: string[];
  customToken: string;
}> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const cleanEmail = normalizeEmail(input.ownerEmail);
  if (cleanEmail !== OWNER_EMAIL) {
    throw new Error('Only the platform Owner can confirm TOTP setup.');
  }

  const cleanCode = input.code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode)) {
    throw new Error('Enter the 6-digit code from your Authenticator app.');
  }

  const db = getAdminDb();
  const docRef = db.collection('admin_security').doc(input.ownerUid);
  const snap = await docRef.get();
  if (!snap.exists) {
    throw new Error('TOTP setup session not found. Please generate a new QR code.');
  }

  const data = snap.data() as Partial<AdminSecurityDoc>;
  const pendingSecret = typeof data.pendingSecret === 'string' ? data.pendingSecret.trim() : '';
  if (!pendingSecret) {
    throw new Error('No pending authenticator setup found. Please regenerate your QR code.');
  }

  const check = verifySync({
    token: cleanCode,
    secret: pendingSecret,
    digits: 6,
    period: 30,
    epochTolerance: 30,
  });

  if (!check.valid) {
    throw new Error('Invalid 6-digit authenticator code. Check your phone clock and try again.');
  }

  const { plaintextCodes, hashedEntries } = generateEightBackupCodes();

  const verifiedTimeStep =
    'timeStep' in check && typeof check.timeStep === 'number' ? check.timeStep : null;

  await docRef.set(
    {
      ownerUid: input.ownerUid,
      email: cleanEmail,
      totpEnabled: true,
      totpSecret: pendingSecret,
      pendingSecret: null,
      backupCodeHashes: hashedEntries,
      failedAttempts: 0,
      lockedUntilMs: null,
      lastVerifiedTimeStep: verifiedTimeStep,
      enrolledAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  await markUserEmailVerifiedAdmin(input.ownerUid);
  const customToken = await createCustomAuthTokenAdmin(input.ownerUid, {
    role: 'owner',
    totpVerified: true,
    totpVerifiedAt: Date.now(),
  });

  return {
    backupCodes: plaintextCodes,
    customToken,
  };
}

export async function verifyOwnerTotpOrBackup(input: {
  ownerUid: string;
  ownerEmail: string;
  code: string;
  isBackupCode?: boolean;
}): Promise<
  | {
      ok: true;
      customToken: string;
      usedBackupCode: boolean;
      remainingBackupCodes: number;
    }
  | {
      ok: false;
      statusCode: number;
      error: string;
    }
> {
  if (!isAdminFirestoreConfigured()) {
    return {
      ok: false,
      statusCode: 503,
      error: 'Server security store is not configured yet.',
    };
  }

  if (normalizeEmail(input.ownerEmail) !== OWNER_EMAIL) {
    return {
      ok: false,
      statusCode: 403,
      error: 'Owner TOTP verification is restricted to the platform Owner.',
    };
  }

  const rawCode = input.code.trim();
  if (!rawCode) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Please enter your 6-digit authenticator code or a backup recovery code.',
    };
  }

  const db = getAdminDb();
  const docRef = db.collection('admin_security').doc(input.ownerUid);
  const now = Date.now();

  const txResult = await db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    if (!snap.exists) {
      return {
        ok: false as const,
        statusCode: 400,
        error: 'Authenticator is not enrolled yet. Please complete TOTP setup first.',
      };
    }

    const data = snap.data() as Partial<AdminSecurityDoc>;
    if (!data.totpEnabled || !data.totpSecret) {
      return {
        ok: false as const,
        statusCode: 400,
        error: 'Authenticator is not enrolled yet. Please complete TOTP setup first.',
      };
    }

    const lockedUntilMs = typeof data.lockedUntilMs === 'number' ? data.lockedUntilMs : 0;
    if (lockedUntilMs > now) {
      const waitMin = Math.ceil((lockedUntilMs - now) / 60000);
      return {
        ok: false as const,
        statusCode: 429,
        error: `Too many failed attempts. Please wait ${waitMin} ${waitMin === 1 ? 'minute' : 'minutes'} before trying again.`,
      };
    }

    const backupHashes = Array.isArray(data.backupCodeHashes) ? data.backupCodeHashes : [];
    const digitsOnly = rawCode.replace(/\s+/g, '');
    const treatAsTotp = !input.isBackupCode && /^\d{6}$/.test(digitsOnly);

    if (treatAsTotp) {
      const check = verifySync({
        token: digitsOnly,
        secret: data.totpSecret,
        digits: 6,
        period: 30,
        epochTolerance: 30,
      });

      if (check.valid) {
        const verifiedTimeStep =
          'timeStep' in check && typeof check.timeStep === 'number' ? check.timeStep : null;
        if (
          verifiedTimeStep !== null &&
          typeof data.lastVerifiedTimeStep === 'number' &&
          verifiedTimeStep === data.lastVerifiedTimeStep
        ) {
          return {
            ok: false as const,
            statusCode: 400,
            error: 'That 6-digit code was already used. Wait a few seconds for the next code.',
          };
        }

        tx.update(docRef, {
          failedAttempts: 0,
          lockedUntilMs: null,
          lastVerifiedTimeStep: verifiedTimeStep,
          lastVerifiedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });

        return {
          ok: true as const,
          usedBackupCode: false,
          remainingBackupCodes: backupHashes.length,
        };
      }
    } else {
      // Single-use backup recovery code verification
      const normalizedBackup = rawCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (normalizedBackup.length >= 8) {
        const matchedIndex = backupHashes.findIndex((entry) => {
          if (!entry || typeof entry.salt !== 'string' || typeof entry.hash !== 'string') {
            return false;
          }
          const candidate = hashWithSalt(normalizedBackup, entry.salt);
          return timingSafeHexEquals(candidate, entry.hash);
        });

        if (matchedIndex !== -1) {
          const remaining = backupHashes.filter((_, idx) => idx !== matchedIndex);
          tx.update(docRef, {
            backupCodeHashes: remaining,
            failedAttempts: 0,
            lockedUntilMs: null,
            lastVerifiedAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
          return {
            ok: true as const,
            usedBackupCode: true,
            remainingBackupCodes: remaining.length,
          };
        }
      }
    }

    // Verification failed — increment failed attempts & enforce 15-min lockout after 5 fails
    const nextAttempts = Number(data.failedAttempts ?? 0) + 1;
    if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
      tx.update(docRef, {
        failedAttempts: 0,
        lockedUntilMs: now + LOCKOUT_DURATION_MS,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return {
        ok: false as const,
        statusCode: 429,
        error: 'Too many failed attempts. Owner login is locked for 15 minutes.',
      };
    }

    tx.update(docRef, {
      failedAttempts: nextAttempts,
      updatedAt: FieldValue.serverTimestamp(),
    });
    const remainingTries = MAX_FAILED_ATTEMPTS - nextAttempts;
    return {
      ok: false as const,
      statusCode: 400,
      error: `Invalid authenticator or backup code. ${remainingTries} ${remainingTries === 1 ? 'attempt' : 'attempts'} remaining.`,
    };
  });

  if (!txResult.ok) {
    return txResult;
  }

  await markUserEmailVerifiedAdmin(input.ownerUid);
  const customToken = await createCustomAuthTokenAdmin(input.ownerUid, {
    role: 'owner',
    totpVerified: true,
    totpVerifiedAt: Date.now(),
  });

  return {
    ok: true,
    customToken,
    usedBackupCode: txResult.usedBackupCode,
    remainingBackupCodes: txResult.remainingBackupCodes,
  };
}

/* ==========================================================================
   TIER 2 (STAFF ADMIN - 5 digits, 5 min, admin_otps)
   & TIER 3 (ORDINARY USERS - 6 digits, 10 min, email_otps)
   ========================================================================== */

export async function issueTierEmailOtp(input: {
  email: string;
  role: 'staff' | 'user';
  displayName?: string;
}): Promise<
  | {
      ok: true;
      codeLength: number;
      expiresInSeconds: number;
      cooldownSeconds: number;
    }
  | {
      ok: false;
      statusCode: number;
      code?: string;
      error: string;
    }
> {
  const cleanEmail = normalizeEmail(input.email);
  if (cleanEmail === OWNER_EMAIL) {
    return {
      ok: false,
      statusCode: 403,
      error: 'Owner accounts must authenticate with Google/Microsoft Authenticator (TOTP).',
    };
  }

  if (!isAdminFirestoreConfigured()) {
    return {
      ok: false,
      statusCode: 503,
      code: 'ADMIN_SDK_NOT_CONFIGURED',
      error: 'Server authentication storage (FIREBASE_SERVICE_ACCOUNT) is not configured yet.',
    };
  }

  const emailCfg = getThreeTierEmailConfig();
  if (!emailCfg.configured) {
    return {
      ok: false,
      statusCode: 503,
      code: 'EMAIL_OTP_NOT_CONFIGURED',
      error: 'Email delivery is waiting for RESEND_API_KEY in server environment variables.',
    };
  }

  const collectionName = input.role === 'staff' ? 'admin_otps' : 'email_otps';
  const codeLength = input.role === 'staff' ? STAFF_OTP_DIGITS : USER_OTP_DIGITS;
  const ttlMs = input.role === 'staff' ? STAFF_OTP_TTL_MS : USER_OTP_TTL_MS;
  const expiryMinutes = Math.round(ttlMs / 60000);

  const db = getAdminDb();
  const docRef = db.collection(collectionName).doc(emailDocId(cleanEmail));
  const now = Date.now();

  const existingSnap = await docRef.get();
  const existing = existingSnap.exists
    ? (existingSnap.data() as Partial<StoredEmailOtpDoc>)
    : null;

  if (existing) {
    const lockedUntilMs = typeof existing.lockedUntilMs === 'number' ? existing.lockedUntilMs : 0;
    if (lockedUntilMs > now) {
      const waitMin = Math.ceil((lockedUntilMs - now) / 60000);
      return {
        ok: false,
        statusCode: 429,
        error: `Too many failed attempts. Please wait ${waitMin} ${waitMin === 1 ? 'minute' : 'minutes'} before requesting a new code.`,
      };
    }

    const lastSentAtMs = typeof existing.lastSentAtMs === 'number' ? existing.lastSentAtMs : 0;
    const elapsedMs = now - lastSentAtMs;
    if (elapsedMs < OTP_RESEND_COOLDOWN_MS) {
      const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsedMs) / 1000);
      return {
        ok: false,
        statusCode: 429,
        error: `Please wait ${waitSec}s before requesting another code.`,
      };
    }

    const hourWindowStartMs =
      typeof existing.hourWindowStartMs === 'number' ? existing.hourWindowStartMs : 0;
    const withinHour = now - hourWindowStartMs < 60 * 60 * 1000;
    if (withinHour && Number(existing.hourlyCount ?? 0) >= MAX_SENDS_PER_HOUR) {
      return {
        ok: false,
        statusCode: 429,
        error: 'Too many verification codes requested. Please try again in an hour.',
      };
    }
  }

  const minVal = 10 ** (codeLength - 1);
  const maxVal = 10 ** codeLength;
  const otpCode = String(crypto.randomInt(minVal, maxVal));
  const salt = crypto.randomBytes(16).toString('hex');
  const codeHash = hashWithSalt(otpCode, salt);

  try {
    await deliverOtpEmail({
      to: cleanEmail,
      name: (input.displayName || '').trim() || cleanEmail.split('@')[0] || 'there',
      code: otpCode,
      role: input.role,
      expiryMinutes,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to deliver verification email.';
    return {
      ok: false,
      statusCode: 502,
      error: msg,
    };
  }

  const prevHourStart =
    existing && typeof existing.hourWindowStartMs === 'number' ? existing.hourWindowStartMs : 0;
  const withinHour = prevHourStart > 0 && now - prevHourStart < 60 * 60 * 1000;

  // Overwrite doc completely so any previously issued code is immediately invalidated
  await docRef.set({
    email: cleanEmail,
    role: input.role,
    codeLength,
    salt,
    codeHash,
    expiresAtMs: now + ttlMs,
    consumed: false,
    failedAttempts: 0,
    lockedUntilMs: null,
    lastSentAtMs: now,
    hourlyCount: withinHour && existing ? Number(existing.hourlyCount ?? 0) + 1 : 1,
    hourWindowStartMs: withinHour && existing ? prevHourStart : now,
    updatedAt: FieldValue.serverTimestamp(),
  });

  return {
    ok: true,
    codeLength,
    expiresInSeconds: Math.round(ttlMs / 1000),
    cooldownSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
  };
}

export async function verifyTierEmailOtp(input: {
  email: string;
  code: string;
  displayName?: string;
  username?: string;
}): Promise<
  | {
      ok: true;
      role: 'staff' | 'user';
      uid: string;
      email: string;
      customToken: string;
    }
  | {
      ok: false;
      statusCode: number;
      error: string;
    }
> {
  const cleanEmail = normalizeEmail(input.email);
  if (cleanEmail === OWNER_EMAIL) {
    return {
      ok: false,
      statusCode: 403,
      error: 'Owner accounts must authenticate using Google/Microsoft Authenticator (TOTP).',
    };
  }

  if (!isAdminFirestoreConfigured()) {
    return {
      ok: false,
      statusCode: 503,
      error: 'Server verification service is not configured yet.',
    };
  }

  const tier = await resolveEmailTier(cleanEmail);
  const role: 'staff' | 'user' = tier.role === 'staff' ? 'staff' : 'user';
  const expectedLength = role === 'staff' ? STAFF_OTP_DIGITS : USER_OTP_DIGITS;
  const cleanCode = input.code.replace(/\s+/g, '');

  if (!new RegExp(`^\\d{${expectedLength}}$`).test(cleanCode)) {
    return {
      ok: false,
      statusCode: 400,
      error: `Please enter the ${expectedLength}-digit code sent to your email.`,
    };
  }

  const collectionName = role === 'staff' ? 'admin_otps' : 'email_otps';
  const db = getAdminDb();
  const docRef = db.collection(collectionName).doc(emailDocId(cleanEmail));
  const now = Date.now();

  const txResult = await db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    if (!snap.exists) {
      return {
        ok: false as const,
        statusCode: 400,
        error: 'No active verification code found. Tap Resend Code.',
      };
    }

    const data = snap.data() as Partial<StoredEmailOtpDoc>;
    const lockedUntilMs = typeof data.lockedUntilMs === 'number' ? data.lockedUntilMs : 0;
    if (lockedUntilMs > now) {
      const waitMin = Math.ceil((lockedUntilMs - now) / 60000);
      return {
        ok: false as const,
        statusCode: 429,
        error: `Too many failed attempts. Please wait ${waitMin} ${waitMin === 1 ? 'minute' : 'minutes'} before trying again.`,
      };
    }

    if (data.consumed || !data.codeHash || !data.salt) {
      return {
        ok: false as const,
        statusCode: 400,
        error: 'This code has already been used. Tap Resend Code for a new one.',
      };
    }

    if (typeof data.expiresAtMs !== 'number' || now > data.expiresAtMs) {
      tx.update(docRef, {
        consumed: true,
        codeHash: '',
        updatedAt: FieldValue.serverTimestamp(),
      });
      return {
        ok: false as const,
        statusCode: 400,
        error: 'This verification code has expired. Tap Resend Code for a new one.',
      };
    }

    const candidateHash = hashWithSalt(cleanCode, data.salt);
    if (!timingSafeHexEquals(candidateHash, data.codeHash)) {
      const nextAttempts = Number(data.failedAttempts ?? 0) + 1;
      if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
        tx.update(docRef, {
          failedAttempts: 0,
          consumed: true,
          codeHash: '',
          lockedUntilMs: now + LOCKOUT_DURATION_MS,
          updatedAt: FieldValue.serverTimestamp(),
        });
        return {
          ok: false as const,
          statusCode: 429,
          error: 'Too many failed attempts. Verification is locked for 15 minutes.',
        };
      }

      tx.update(docRef, {
        failedAttempts: nextAttempts,
        updatedAt: FieldValue.serverTimestamp(),
      });
      const remaining = MAX_FAILED_ATTEMPTS - nextAttempts;
      return {
        ok: false as const,
        statusCode: 400,
        error: `Incorrect ${expectedLength}-digit code. ${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} left.`,
      };
    }

    // Atomically mark single-use code consumed and clear hash
    tx.update(docRef, {
      consumed: true,
      codeHash: '',
      salt: '',
      failedAttempts: 0,
      lockedUntilMs: null,
      verifiedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return { ok: true as const };
  });

  if (!txResult.ok) {
    return txResult;
  }

  // Find or create verified Firebase Auth account & ensure Firestore profile
  const userRecord = await findOrCreateVerifiedUserAdmin({
    email: cleanEmail,
    displayName: input.displayName,
    username: input.username,
  });

  const customToken = await createCustomAuthTokenAdmin(userRecord.uid, {
    role,
    otpVerified: true,
    otpVerifiedAt: Date.now(),
  });

  return {
    ok: true,
    role,
    uid: userRecord.uid,
    email: userRecord.email,
    customToken,
  };
}
