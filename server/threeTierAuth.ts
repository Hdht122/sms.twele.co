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
  resolveUserGreetingNameAdmin,
  updateUserPasswordAdmin,
} from './firebaseAdmin.ts';

export const OWNER_EMAIL = 'mickelectrical22@gmail.com';
const TOTP_ISSUER = 'TweleSMS';

const STAFF_OTP_DIGITS = 5;
const STAFF_OTP_TTL_MS = 15 * 60 * 1000; // 15 minutes
const USER_OTP_DIGITS = 6;
const USER_OTP_TTL_MS = 15 * 60 * 1000; // 15 minutes
const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes
const MAX_SENDS_PER_HOUR = 8;

const DEFAULT_FROM_ADDRESS = 'support@twele.co';
const DEFAULT_FROM_HEADER = 'TweleSMS Security Team <support@twele.co>';

const PLACEHOLDERS = new Set(['', 'YOUR_BREVO_API_KEY', 'CHANGE_ME']);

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
  provider: 'brevo' | 'none';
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
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const DEFAULT_PUBLIC_APP_URL = 'https://sms.twele.co';
const EMAIL_BRAND_LOGO_PATH = '/email-logo.png?v=2';

export function buildTweleEmailBrandHeader(marginBottomPx = 22): string {
  const configuredOrigin = (
    process.env.PUBLIC_APP_URL ||
    process.env.APP_URL ||
    DEFAULT_PUBLIC_APP_URL
  )
    .trim()
    .replace(/\/+$/, '');
  const baseUrl = /^https?:\/\//i.test(configuredOrigin)
    ? configuredOrigin
    : DEFAULT_PUBLIC_APP_URL;
  const logoUrl = escapeHtml(`${baseUrl}${EMAIL_BRAND_LOGO_PATH}`);

  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width: 100%; border-bottom: 1px solid #f1f5f9; margin: 0 0 ${marginBottomPx}px 0;">
      <tr>
        <td style="padding: 0 0 16px 0;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td style="vertical-align: middle; padding-right: 11px;">
                <img src="${logoUrl}" alt="TweleSMS" width="40" height="40" style="display: block; width: 40px; height: 40px; border: 0; outline: none; text-decoration: none; border-radius: 10px;" />
              </td>
              <td style="vertical-align: middle; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
                <div style="font-size: 20px; font-weight: 800; letter-spacing: -0.02em; color: #0f172a; line-height: 1.1;">
                  Twele<span style="color: #7C3AED;">SMS</span>
                </div>
                <div style="font-size: 11px; font-weight: 500; color: #64748b; line-height: 1.3; margin-top: 2px;">
                  sms.twele.co
                </div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  `.trim();
}

export function buildTweleEmailShell(params: {
  bodyHtml: string;
  preheader?: string;
  accentColor?: string;
  footerHtml?: string;
}): string {
  const accent = params.accentColor || '#7C3AED';
  const year = new Date().getUTCFullYear();
  const footer =
    params.footerHtml ||
    `&copy; ${year} TweleSMS &middot; <a href="https://sms.twele.co" style="color: #64748b; text-decoration: none;">sms.twele.co</a>`;
  const preheaderHtml = params.preheader
    ? `<div style="display:none;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#f8fafc;">${escapeHtml(params.preheader)}${'&nbsp;&zwnj;'.repeat(28)}</div>`
    : '';

  return `
    ${preheaderHtml}
    <div style="margin: 0; padding: 28px 14px; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #0f172a;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 560px; margin: 0 auto;">
        <tr>
          <td style="background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden;">
            <div style="height: 4px; background-color: ${accent}; line-height: 4px; font-size: 4px;">&nbsp;</div>
            <div style="padding: 26px 26px 24px 26px;">
              ${buildTweleEmailBrandHeader(20)}
              ${params.bodyHtml}
            </div>
          </td>
        </tr>
        <tr>
          <td style="padding: 16px 8px 0 8px; text-align: center; font-size: 11px; line-height: 1.5; color: #94a3b8;">
            ${footer}
          </td>
        </tr>
      </table>
    </div>
  `.trim();
}

function resolveSecurityFromHeader(): string {
  const rawFrom = (process.env.EMAIL_FROM || '').trim();
  if (!rawFrom) {
    return DEFAULT_FROM_HEADER;
  }
  const angleMatch = rawFrom.match(/^(.*)<([^>]+)>$/);
  if (angleMatch) {
    const customName = angleMatch[1].trim().replace(/^["']|["']$/g, '');
    const address = angleMatch[2].trim();
    if (address && address.includes('@')) {
      return `${customName || 'TweleSMS Security Team'} <${address}>`;
    }
  }
  if (rawFrom.includes('@')) {
    return `TweleSMS Security Team <${rawFrom}>`;
  }
  return DEFAULT_FROM_HEADER;
}

export function getThreeTierEmailConfig(): EmailProviderConfig {
  const brevoKey = (process.env.BREVO_API_KEY || '').trim();
  const fromEmail = resolveSecurityFromHeader();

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

function buildUserVerificationEmail(params: {
  recipientName: string;
  code: string;
}): { subject: string; text: string; html: string } {
  const userName = (params.recipientName || 'Customer').trim();
  const safeName = escapeHtml(userName);
  const safeCode = escapeHtml(params.code);

  const subject = `${params.code} is your Twele SMS verification code`;
  const text = [
    `Your Twele SMS verification code is ${params.code}.`,
    '',
    `Dear ${userName},`,
    '',
    'Welcome to TweleSMS!',
    '',
    'Enter this 6-digit verification code to confirm your account (expires in 15 minutes):',
    params.code,
    '',
    'If you did not create a TweleSMS account, you can safely ignore this email.',
    '',
    'Thank you,',
    'TweleSMS Security Team',
    '',
    'Rent or buy virtual numbers for instant OTP verification, buy airtime and mobile data, subscribe to cable TV, and recharge prepaid electricity meters with TweleSMS.',
  ].join('\n');

  const html = buildTweleEmailShell({
    preheader: `${params.code} is your Twele SMS verification code. Expires in 15 minutes.`,
    bodyHtml: `
      <p style="font-size: 14px; line-height: 1.6; color: #1e293b; margin: 0 0 12px;">Dear ${safeName},</p>
      <p style="font-size: 15px; line-height: 1.5; color: #0f172a; margin: 0 0 10px; font-weight: 700;">Welcome to TweleSMS!</p>
      <p style="font-size: 14px; line-height: 1.6; color: #334155; margin: 0 0 18px;">
        Thank you for creating an account with us. To complete your registration and verify your email address, enter the six-digit verification code below:
      </p>
      <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px 20px; text-align: center; margin: 0 0 18px;">
        <div style="font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #64748b; margin-bottom: 8px;">Your Verification Code</div>
        <div style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 32px; font-weight: 800; letter-spacing: 6px; color: #7C3AED;">${safeCode}</div>
      </div>
      <p style="font-size: 13px; color: #475569; line-height: 1.6; margin: 0 0 10px;">This code expires in <strong>15 minutes</strong>.</p>
      <p style="font-size: 13px; color: #64748b; line-height: 1.6; margin: 0 0 20px;">If you did not create a TweleSMS account, you can safely ignore this email.</p>
      <p style="font-size: 13px; color: #1e293b; line-height: 1.6; margin: 0 0 18px;">
        Thank you,<br />
        <strong>TweleSMS Security Team</strong>
      </p>
      <hr style="border: none; border-top: 1px solid #f1f5f9; margin: 18px 0;" />
      <p style="font-size: 12px; color: #64748b; line-height: 1.6; margin: 0;">
        Rent or buy virtual numbers for instant OTP verification, buy airtime and mobile data, subscribe to cable TV, and recharge prepaid electricity meters with TweleSMS.
      </p>
    `.trim(),
  });

  return { subject, text, html };
}

function buildStaffVerificationEmail(params: {
  code: string;
}): { subject: string; text: string; html: string } {
  const safeCode = escapeHtml(params.code);

  const subject = `${params.code} is your Twele SMS login code`;
  const text = [
    `Your Twele SMS login verification code is ${params.code}.`,
    '',
    'Dear Administrator,',
    '',
    'Enter this 5-digit code to sign in to your TweleSMS dashboard. It expires in 15 minutes:',
    params.code,
    '',
    'If you did not attempt to sign in, please secure your account immediately.',
    '',
    'Regards,',
    'TweleSMS Security Team',
  ].join('\n');

  const html = buildTweleEmailShell({
    preheader: `${params.code} is your Twele SMS login verification code. Expires in 15 minutes.`,
    bodyHtml: `
      <p style="font-size: 14px; line-height: 1.6; color: #1e293b; margin: 0 0 12px;">Dear Administrator,</p>
      <p style="font-size: 14px; line-height: 1.6; color: #334155; margin: 0 0 18px;">
        Enter the 5-digit authorization code below to sign in to your TweleSMS dashboard. It expires in <strong>15 minutes</strong>.
      </p>
      <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px 20px; text-align: center; margin: 0 0 18px;">
        <div style="font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #64748b; margin-bottom: 8px;">Your Verification Code</div>
        <div style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #7C3AED;">${safeCode}</div>
      </div>
      <p style="font-size: 13px; color: #64748b; line-height: 1.6; margin: 0 0 18px;">If you did not attempt to sign in, please secure your account immediately.</p>
      <p style="font-size: 13px; color: #1e293b; line-height: 1.6; margin: 0;">
        Regards,<br />
        <strong>TweleSMS Security Team</strong>
      </p>
    `.trim(),
  });

  return { subject, text, html };
}

function buildStaffLoginNotificationEmail(params: {
  loginTime: string;
  ipAddress: string;
  deviceInfo: string;
  approxLocation: string;
}): { subject: string; text: string; html: string } {
  const safeTime = escapeHtml(params.loginTime);
  const safeIp = escapeHtml(params.ipAddress);
  const safeDevice = escapeHtml(params.deviceInfo);
  const safeLocation = escapeHtml(params.approxLocation);

  const subject = 'TweleSMS: New Login Notification';
  const text = [
    'Dear Administrator,',
    '',
    'You successfully logged in to your TweleSMS account.',
    '',
    'Login details:',
    `* Date and time: ${params.loginTime}`,
    `* IP address: ${params.ipAddress}`,
    `* Device: ${params.deviceInfo}`,
    `* Location: ${params.approxLocation}`,
    '',
    'If you did not log in at this time, please secure your account immediately.',
    '',
    'Regards,',
    'TweleSMS Security Team',
  ].join('\n');

  const html = buildTweleEmailShell({
    bodyHtml: `
      <div style="font-size: 11px; font-weight: 700; color: #7C3AED; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 6px;">Security Notification</div>
      <h2 style="margin: 0 0 12px; font-size: 18px; font-weight: 700; color: #0f172a;">New Login Detected</h2>
      <p style="font-size: 14px; line-height: 1.6; color: #334155; margin: 0 0 18px;">
        Dear Administrator, you successfully signed in to your TweleSMS account.
      </p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width: 100%; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; margin: 0 0 18px;">
        <tr>
          <td style="padding: 10px 14px; font-size: 12px; color: #64748b; border-bottom: 1px solid #e2e8f0; width: 34%;">Date &amp; Time</td>
          <td style="padding: 10px 14px; font-size: 13px; color: #0f172a; font-weight: 600; border-bottom: 1px solid #e2e8f0;">${safeTime}</td>
        </tr>
        <tr>
          <td style="padding: 10px 14px; font-size: 12px; color: #64748b; border-bottom: 1px solid #e2e8f0;">IP Address</td>
          <td style="padding: 10px 14px; font-size: 13px; color: #0f172a; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; border-bottom: 1px solid #e2e8f0;">${safeIp}</td>
        </tr>
        <tr>
          <td style="padding: 10px 14px; font-size: 12px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Device</td>
          <td style="padding: 10px 14px; font-size: 13px; color: #0f172a; border-bottom: 1px solid #e2e8f0;">${safeDevice}</td>
        </tr>
        <tr>
          <td style="padding: 10px 14px; font-size: 12px; color: #64748b;">Location</td>
          <td style="padding: 10px 14px; font-size: 13px; color: #0f172a;">${safeLocation}</td>
        </tr>
      </table>
      <p style="font-size: 13px; color: #64748b; line-height: 1.6; margin: 0 0 18px;">If you did not log in at this time, please secure your account immediately.</p>
      <p style="font-size: 13px; color: #1e293b; line-height: 1.6; margin: 0;">
        Regards,<br />
        <strong>TweleSMS Security Team</strong>
      </p>
    `.trim(),
  });

  return { subject, text, html };
}

export async function sendTransactionalEmail(params: {
  to: string;
  toName?: string;
  subject: string;
  html: string;
  text: string;
}): Promise<void> {
  const cfg = getThreeTierEmailConfig();
  if (!cfg.configured) {
    throw new Error('EMAIL_PROVIDER_NOT_CONFIGURED');
  }

  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  const match = cfg.fromEmail.match(/^(.*)<([^>]+)>$/);
  const senderName = match ? match[1].trim() || 'TweleSMS Security Team' : 'TweleSMS Security Team';
  const senderEmail = match ? match[2].trim() : DEFAULT_FROM_ADDRESS;

  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      sender: { name: senderName, email: senderEmail },
      to: [{ email: params.to, name: params.toName || params.to.split('@')[0] }],
      subject: params.subject,
      htmlContent: params.html,
      textContent: params.text,
    }),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { message?: string; code?: string } | null;
    const msg = data?.message || data?.code || `HTTP ${res.status}`;
    throw new Error(`Brevo email delivery failed: ${String(msg).slice(0, 140)}`);
  }
}

async function deliverOtpEmail(params: {
  to: string;
  name: string;
  code: string;
  role: 'staff' | 'user';
}): Promise<void> {
  const emailContent =
    params.role === 'staff'
      ? buildStaffVerificationEmail({ code: params.code })
      : buildUserVerificationEmail({ recipientName: params.name, code: params.code });

  await sendTransactionalEmail({
    to: params.to,
    toName: params.role === 'staff' ? 'Administrator' : params.name,
    subject: emailContent.subject,
    html: emailContent.html,
    text: emailContent.text,
  });
}

export async function sendStaffLoginNotificationEmail(params: {
  to: string;
  loginTime: string;
  ipAddress: string;
  deviceInfo: string;
  approxLocation: string;
}): Promise<void> {
  const cfg = getThreeTierEmailConfig();
  if (!cfg.configured) {
    return;
  }
  const emailContent = buildStaffLoginNotificationEmail({
    loginTime: params.loginTime,
    ipAddress: params.ipAddress,
    deviceInfo: params.deviceInfo,
    approxLocation: params.approxLocation,
  });

  await sendTransactionalEmail({
    to: params.to,
    toName: 'Administrator',
    subject: emailContent.subject,
    html: emailContent.html,
    text: emailContent.text,
  });
}

export async function sendServicePurchaseNotificationEmail(params: {
  to: string;
  recipientName?: string;
  title: string;
  subtitle: string;
  targetLabel: string;
  amountNgn: number;
  reference: string;
  token?: string | null;
  units?: string | null;
}): Promise<void> {
  const cfg = getThreeTierEmailConfig();
  if (!cfg.configured || !params.to || !params.to.includes('@')) {
    return;
  }

  const customerName = (params.recipientName || params.to.split('@')[0] || 'Customer').trim();
  const formattedAmount = `₦${Math.max(0, Math.round(params.amountNgn)).toLocaleString('en-NG')}`;
  const timestamp = new Date().toLocaleString('en-NG', {
    timeZone: 'Africa/Lagos',
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const safeName = escapeHtml(customerName);
  const safeTitle = escapeHtml(params.title);
  const safeSubtitle = escapeHtml(params.subtitle);
  const safeTarget = escapeHtml(params.targetLabel);
  const safeAmount = escapeHtml(formattedAmount);
  const safeRef = escapeHtml(params.reference);
  const safeTime = escapeHtml(`${timestamp} WAT`);
  const safeToken = params.token ? escapeHtml(params.token) : '';
  const safeUnits = params.units ? escapeHtml(params.units) : '';

  const subject = `${params.title} Delivered — Twele SMS`;
  const textLines = [
    `Hello ${customerName},`,
    '',
    `Your purchase on Twele SMS was delivered successfully.`,
    '',
    `Service: ${params.title}`,
    `Details: ${params.subtitle}`,
    `Recipient: ${params.targetLabel}`,
    `Amount Paid: ${formattedAmount}`,
    `Reference: ${params.reference}`,
    ...(params.token ? [`Meter Token: ${params.token}`] : []),
    ...(params.units ? [`Units: ${params.units}`] : []),
    `Date: ${timestamp} WAT`,
    '',
    'Thank you for using Twele SMS.',
  ];

  const tokenRowHtml = safeToken
    ? `
        <tr>
          <td style="padding: 8px 0; font-size: 13px; color: #64748b; border-bottom: 1px solid #f1f5f9;">Meter Token</td>
          <td style="padding: 8px 0; font-size: 14px; font-weight: 700; color: #5b21b6; text-align: right; font-family: monospace; border-bottom: 1px solid #f1f5f9;">${safeToken}${safeUnits ? ` (${safeUnits} units)` : ''}</td>
        </tr>`
    : '';

  const html = buildTweleEmailShell({
    preheader: `${params.title} (${formattedAmount}) delivered to ${params.targetLabel}.`,
    bodyHtml: `
      <div style="font-size: 11px; font-weight: 700; color: #059669; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 6px;">Delivery Confirmation</div>
      <h2 style="margin: 0 0 12px; font-size: 18px; font-weight: 700; color: #0f172a;">${safeTitle}</h2>
      <p style="font-size: 14px; line-height: 1.6; color: #334155; margin: 0 0 18px;">
        Hello ${safeName}, your order on <strong>Twele SMS</strong> has been delivered successfully.
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse: collapse; margin: 0 0 18px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px;">
        <tr>
          <td style="padding: 14px 16px;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse: collapse;">
              <tr>
                <td style="padding: 8px 0; font-size: 13px; color: #64748b; border-bottom: 1px solid #f1f5f9;">Service</td>
                <td style="padding: 8px 0; font-size: 13px; font-weight: 600; color: #0f172a; text-align: right; border-bottom: 1px solid #f1f5f9;">${safeSubtitle}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; font-size: 13px; color: #64748b; border-bottom: 1px solid #f1f5f9;">Recipient</td>
                <td style="padding: 8px 0; font-size: 13px; font-weight: 600; color: #0f172a; text-align: right; font-family: monospace; border-bottom: 1px solid #f1f5f9;">${safeTarget}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; font-size: 13px; color: #64748b; border-bottom: 1px solid #f1f5f9;">Amount Paid</td>
                <td style="padding: 8px 0; font-size: 13px; font-weight: 700; color: #059669; text-align: right; border-bottom: 1px solid #f1f5f9;">${safeAmount}</td>
              </tr>${tokenRowHtml}
              <tr>
                <td style="padding: 8px 0; font-size: 13px; color: #64748b; border-bottom: 1px solid #f1f5f9;">Reference</td>
                <td style="padding: 8px 0; font-size: 12px; font-weight: 600; color: #334155; text-align: right; font-family: monospace; border-bottom: 1px solid #f1f5f9;">${safeRef}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; font-size: 13px; color: #64748b;">Time</td>
                <td style="padding: 8px 0; font-size: 12px; color: #475569; text-align: right;">${safeTime}</td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
      <p style="font-size: 13px; line-height: 1.5; color: #64748b; margin: 0;">
        You can view or download this receipt anytime inside <strong>History</strong> on Twele SMS.
      </p>
    `,
  });

  await sendTransactionalEmail({
    to: params.to,
    toName: customerName,
    subject,
    html,
    text: textLines.join('\n'),
  });
}

export async function sendStaffInviteEmail(params: {
  to: string;
  inviteUrl: string;
  invitedByEmail?: string;
}): Promise<{ sent: boolean; reason?: string }> {
  const cfg = getThreeTierEmailConfig();
  if (!cfg.configured) {
    return { sent: false, reason: 'EMAIL_PROVIDER_NOT_CONFIGURED' };
  }

  const safeUrl = escapeHtml(params.inviteUrl);
  const safeInviter = escapeHtml((params.invitedByEmail || OWNER_EMAIL).trim());
  const subject = 'TweleSMS — Staff Support Account Invitation';

  const text = [
    'Hello,',
    '',
    'You have been invited to join the TweleSMS Staff Support Team.',
    `Invited by: ${params.invitedByEmail || OWNER_EMAIL}`,
    '',
    'Use the secure one-time setup link below to choose your password and activate your staff account:',
    params.inviteUrl,
    '',
    'This setup link is single-use and expires in 7 days.',
    'Once active, every login with email and password will require a 5-digit authorization code sent to this email (or 1-tap Face ID / Passkey on a registered device).',
    '',
    'Regards,',
    'TweleSMS Security Team',
  ].join('\n');

  const html = buildTweleEmailShell({
    bodyHtml: `
      <div style="font-size: 11px; font-weight: 700; color: #7C3AED; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 6px;">Staff Support Invitation</div>
      <h2 style="margin: 0 0 14px; font-size: 18px; font-weight: 700; color: #0f172a;">Activate Your Staff Account</h2>
      <p style="font-size: 14px; line-height: 1.6; color: #334155; margin: 0 0 14px;">
        Hello, you have been invited by <strong>${safeInviter}</strong> to join the TweleSMS Staff Support Team on <strong>sms.twele.co</strong>.
      </p>
      <p style="font-size: 14px; line-height: 1.6; color: #334155; margin: 0 0 22px;">
        Use the secure one-time button below to set your password and activate your account:
      </p>
      <div style="margin: 0 0 22px;">
        <a href="${safeUrl}" style="display: inline-block; background-color: #7C3AED; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 700; padding: 12px 24px; border-radius: 10px;">
          Set Up Staff Account
        </a>
      </div>
      <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 14px; margin: 0 0 18px; font-size: 12px; color: #475569; word-break: break-all;">
        <div style="font-weight: 700; color: #334155; margin-bottom: 4px;">Direct one-time setup link:</div>
        <a href="${safeUrl}" style="color: #6d28d9;">${safeUrl}</a>
      </div>
      <p style="font-size: 12px; color: #64748b; line-height: 1.6; margin: 0 0 16px;">
        This invitation link can only be used once and expires in 7 days.
      </p>
      <p style="font-size: 13px; color: #1e293b; line-height: 1.6; margin: 0;">
        Regards,<br />
        <strong>TweleSMS Security Team</strong>
      </p>
    `.trim(),
  });

  await sendTransactionalEmail({
    to: params.to,
    toName: params.to.split('@')[0] || 'Staff Member',
    subject,
    html,
    text,
  });

  return { sent: true };
}

export async function sendStaffWelcomeEmail(params: {
  to: string;
  staffName: string;
}): Promise<{ sent: boolean; reason?: string }> {
  const cfg = getThreeTierEmailConfig();
  if (!cfg.configured) {
    return { sent: false, reason: 'EMAIL_PROVIDER_NOT_CONFIGURED' };
  }

  const displayName = (params.staffName || params.to.split('@')[0] || 'Staff Member').trim();
  const safeName = escapeHtml(displayName);
  const subject = 'Welcome to Twele SMS Staff Support';

  const text = [
    `Hello ${displayName} [Verified Staff Badge]`,
    '',
    'Your staff account is now active. As a support team member, you can now resolve customer disputes, inspect order statuses, and assist users.',
    '',
    'Remember: Every time you log in with your email and password, a 5-digit authorization code will be sent to this email.',
    '',
    'Regards,',
    'TweleSMS Security Team',
  ].join('\n');

  const html = buildTweleEmailShell({
    accentColor: '#15803d',
    bodyHtml: `
      <div style="font-size: 11px; font-weight: 700; color: #15803d; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 6px;">&#10003; Verified Staff Account</div>
      <h2 style="margin: 0 0 14px; font-size: 18px; font-weight: 700; color: #0f172a;">Welcome, ${safeName}</h2>
      <p style="font-size: 14px; color: #334155; line-height: 1.65; margin: 0 0 16px;">
        Your staff account is now active. As a support team member, you can now resolve customer disputes, inspect order statuses, and assist users.
      </p>
      <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 16px; margin: 0 0 20px; font-size: 13px; color: #334155; line-height: 1.6;">
        <strong style="color: #0f172a;">Security reminder:</strong> Every time you log in with your email and password, a <strong>5-digit authorization code</strong> will be sent to this email.
      </div>
      <p style="font-size: 13px; color: #1e293b; line-height: 1.6; margin: 0;">
        Regards,<br />
        <strong>TweleSMS Security Team</strong>
      </p>
    `.trim(),
  });

  await sendTransactionalEmail({
    to: params.to,
    toName: displayName,
    subject,
    html,
    text,
  });

  return { sent: true };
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
      error: 'Email delivery is waiting for BREVO_API_KEY in server environment variables.',
    };
  }

  const collectionName = input.role === 'staff' ? 'admin_otps' : 'email_otps';
  const codeLength = input.role === 'staff' ? STAFF_OTP_DIGITS : USER_OTP_DIGITS;
  const ttlMs = input.role === 'staff' ? STAFF_OTP_TTL_MS : USER_OTP_TTL_MS;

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
      name: (input.displayName || '').trim() || cleanEmail.split('@')[0] || 'Customer',
      code: otpCode,
      role: input.role,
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

/* ==========================================================================
   BRANDED 6-DIGIT PASSWORD RESET OTP (Zero Firebase Links or Domains)
   ========================================================================== */

const PASSWORD_RESET_OTP_DIGITS = 6;
const PASSWORD_RESET_OTP_TTL_MS = 15 * 60 * 1000; // 15 minutes

interface StoredPasswordResetOtpDoc {
  email: string;
  uid: string;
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

function buildPasswordResetEmail(params: {
  recipientName: string;
  code: string;
}): { subject: string; text: string; html: string } {
  const personName = (params.recipientName || 'Customer').trim();
  const safeName = escapeHtml(personName);
  const safeCode = escapeHtml(params.code);

  const subject = `${params.code} is your Twele SMS password reset code`;
  const text = [
    `Your Twele SMS password reset code is ${params.code}.`,
    '',
    `Hello ${personName},`,
    '',
    'We received a request to reset your TweleSMS account password.',
    '',
    'Enter this 6-digit verification code inside TweleSMS to choose a new password:',
    params.code,
    '',
    'This code expires in 15 minutes.',
    '',
    'If you did not ask to reset your password, you can safely ignore this email and your password will remain unchanged.',
    '',
    'Thanks,',
    'TweleSMS Security Team',
  ].join('\n');

  const html = buildTweleEmailShell({
    preheader: `${params.code} is your Twele SMS password reset code. Expires in 15 minutes.`,
    bodyHtml: `
      <p style="font-size: 14px; line-height: 1.6; color: #1e293b; margin: 0 0 12px;">Hello ${safeName},</p>
      <p style="font-size: 14px; line-height: 1.6; color: #334155; margin: 0 0 18px;">
        We received a request to reset your <strong>TweleSMS</strong> account password. Enter the 6-digit code below inside the app to choose a new password:
      </p>
      <div style="background-color: #f5f3ff; border: 1px solid #ddd6fe; border-radius: 12px; padding: 18px 20px; text-align: center; margin: 0 0 18px;">
        <div style="font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #6d28d9; margin-bottom: 8px;">Your Password Reset Code</div>
        <div style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 32px; font-weight: 800; letter-spacing: 6px; color: #7C3AED;">${safeCode}</div>
      </div>
      <p style="font-size: 13px; color: #475569; line-height: 1.6; margin: 0 0 10px;">This code expires in <strong>15 minutes</strong>.</p>
      <p style="font-size: 13px; color: #64748b; line-height: 1.6; margin: 0 0 20px;">If you didn't ask to reset your password, you can ignore this email and your password will stay unchanged.</p>
      <p style="font-size: 13px; color: #1e293b; line-height: 1.6; margin: 0;">
        Thanks,<br />
        <strong>TweleSMS Security Team</strong>
      </p>
    `.trim(),
  });

  return { subject, text, html };
}

export async function issuePasswordResetOtp(input: {
  email: string;
}): Promise<
  | {
      ok: true;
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
  if (!isValidEmailAddress(cleanEmail)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Please enter a valid email address.',
    };
  }

  if (!isAdminFirestoreConfigured()) {
    return {
      ok: false,
      statusCode: 503,
      code: 'ADMIN_SDK_NOT_CONFIGURED',
      error: 'Password reset service is temporarily unavailable. Please try again shortly.',
    };
  }

  const emailCfg = getThreeTierEmailConfig();
  if (!emailCfg.configured) {
    return {
      ok: false,
      statusCode: 503,
      code: 'EMAIL_OTP_NOT_CONFIGURED',
      error: 'Password reset email delivery is temporarily unavailable. Please try again shortly.',
    };
  }

  const db = getAdminDb();
  const docRef = db.collection('password_reset_otps').doc(emailDocId(cleanEmail));
  const now = Date.now();

  const existingSnap = await docRef.get();
  const existing = existingSnap.exists
    ? (existingSnap.data() as Partial<StoredPasswordResetOtpDoc>)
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
        error: `Please wait ${waitSec}s before requesting another reset code.`,
      };
    }

    const hourWindowStartMs =
      typeof existing.hourWindowStartMs === 'number' ? existing.hourWindowStartMs : 0;
    const withinHour = now - hourWindowStartMs < 60 * 60 * 1000;
    if (withinHour && Number(existing.hourlyCount ?? 0) >= MAX_SENDS_PER_HOUR) {
      return {
        ok: false,
        statusCode: 429,
        error: 'Too many password reset requests. Please try again in an hour.',
      };
    }
  }

  const authUser = await findAuthUserByEmailAdmin(cleanEmail);
  if (!authUser) {
    // Return uniform success response to prevent account email enumeration
    return {
      ok: true,
      expiresInSeconds: Math.round(PASSWORD_RESET_OTP_TTL_MS / 1000),
      cooldownSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
    };
  }

  const recipientName = await resolveUserGreetingNameAdmin(
    authUser.uid,
    cleanEmail,
    authUser.displayName
  );
  const otpCode = String(
    crypto.randomInt(10 ** (PASSWORD_RESET_OTP_DIGITS - 1), 10 ** PASSWORD_RESET_OTP_DIGITS)
  );
  const salt = crypto.randomBytes(16).toString('hex');
  const codeHash = hashWithSalt(otpCode, salt);

  const emailContent = buildPasswordResetEmail({
    recipientName,
    code: otpCode,
  });

  try {
    await sendTransactionalEmail({
      to: cleanEmail,
      toName: recipientName,
      subject: emailContent.subject,
      html: emailContent.html,
      text: emailContent.text,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to send password reset email.';
    return {
      ok: false,
      statusCode: 502,
      error: msg,
    };
  }

  const prevHourStart =
    existing && typeof existing.hourWindowStartMs === 'number' ? existing.hourWindowStartMs : 0;
  const withinHour = prevHourStart > 0 && now - prevHourStart < 60 * 60 * 1000;

  await docRef.set({
    email: cleanEmail,
    uid: authUser.uid,
    salt,
    codeHash,
    expiresAtMs: now + PASSWORD_RESET_OTP_TTL_MS,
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
    expiresInSeconds: Math.round(PASSWORD_RESET_OTP_TTL_MS / 1000),
    cooldownSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
  };
}

export async function confirmPasswordResetWithOtp(input: {
  email: string;
  code: string;
  newPassword: string;
}): Promise<
  | { ok: true }
  | {
      ok: false;
      statusCode: number;
      error: string;
    }
> {
  const cleanEmail = normalizeEmail(input.email);
  if (!isValidEmailAddress(cleanEmail)) {
    return { ok: false, statusCode: 400, error: 'Please provide a valid email address.' };
  }

  const cleanCode = input.code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Please enter the 6-digit reset code sent to your email.',
    };
  }

  if (typeof input.newPassword !== 'string' || input.newPassword.length < 6) {
    return {
      ok: false,
      statusCode: 400,
      error: 'New password must be at least 6 characters long.',
    };
  }
  if (input.newPassword.length > 128) {
    return {
      ok: false,
      statusCode: 400,
      error: 'New password must be 128 characters or fewer.',
    };
  }

  if (!isAdminFirestoreConfigured()) {
    return {
      ok: false,
      statusCode: 503,
      error: 'Password reset service is temporarily unavailable. Please try again shortly.',
    };
  }

  const db = getAdminDb();
  const docRef = db.collection('password_reset_otps').doc(emailDocId(cleanEmail));
  const now = Date.now();

  const txResult = await db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    if (!snap.exists) {
      return {
        ok: false as const,
        statusCode: 400,
        error: 'No active reset code found. Tap Resend Code to request a new one.',
      };
    }

    const data = snap.data() as Partial<StoredPasswordResetOtpDoc>;
    const lockedUntilMs = typeof data.lockedUntilMs === 'number' ? data.lockedUntilMs : 0;
    if (lockedUntilMs > now) {
      const waitMin = Math.ceil((lockedUntilMs - now) / 60000);
      return {
        ok: false as const,
        statusCode: 429,
        error: `Too many failed attempts. Please wait ${waitMin} ${waitMin === 1 ? 'minute' : 'minutes'} before trying again.`,
      };
    }

    if (data.consumed || !data.codeHash || !data.salt || !data.uid) {
      return {
        ok: false as const,
        statusCode: 400,
        error: 'This reset code has already been used. Request a new code.',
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
        error: 'This reset code has expired. Tap Resend Code for a new one.',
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
          error: 'Too many failed attempts. Password reset is locked for 15 minutes.',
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
        error: `Incorrect 6-digit code. ${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} left.`,
      };
    }

    tx.update(docRef, {
      consumed: true,
      codeHash: '',
      salt: '',
      failedAttempts: 0,
      lockedUntilMs: null,
      verifiedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return { ok: true as const, uid: data.uid };
  });

  if (!txResult.ok) {
    return txResult;
  }

  await updateUserPasswordAdmin(txResult.uid, input.newPassword);
  return { ok: true };
}
