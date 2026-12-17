import crypto from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { queryClubkonnectOrderStatus } from './clubkonnect.ts';
import { getAdminDb, isAdminFirestoreConfigured } from './firebaseAdmin.ts';
import { checkLiveOrderStatus, type LiveSmsProvider } from './smsProvider.ts';
import {
  OWNER_EMAIL,
  buildTweleEmailShell,
  sendTransactionalEmail,
} from './threeTierAuth.ts';

export const PRIMARY_REFUND_REASONS = [
  'SMS Not Received / Expired',
  'VTU Failed / Unfulfilled',
  'Duplicate Charge',
  'Manual Owner Override',
] as const;

export const LEGACY_REFUND_REASONS = [
  'SMS timeout / no code received',
  'Failed airtime/data delivery',
  'Network provider error',
  'Wrong number entered by customer',
  'Other - see notes',
] as const;

export const ALLOWED_REFUND_REASONS = [
  ...PRIMARY_REFUND_REASONS,
  ...LEGACY_REFUND_REASONS,
] as const;

export type RefundReason = (typeof ALLOWED_REFUND_REASONS)[number];

export type DisputeStatus =
  | 'Open'
  | 'Under Investigation'
  | 'Pending Owner Approval'
  | 'Resolved'
  | 'Resolved - Refunded'
  | 'Rejected by Owner'
  | 'Rejected';

export type RefundRequestStatus =
  | 'Pending Owner Approval'
  | 'Refunded'
  | 'Rejected by Owner';

export interface RefundRequestRecord {
  id: string;
  orderId: string;
  orderSource: 'sms' | 'service';
  transactionRef: string;
  serviceType: DisputeServiceType;
  disputeId: string | null;
  customerUserId: string;
  customerEmail: string;
  maskedCustomerEmail: string;
  amountNaira: number;
  amountKobo: number;
  originalOrderAmountKobo: number;
  reason: RefundReason;
  notes: string;
  status: RefundRequestStatus;
  requestedByUid: string;
  requestedByName: string;
  requestedByEmail: string;
  requestedByRole: 'owner' | 'staff';
  reviewedByUid: string | null;
  reviewedByName: string | null;
  reviewedByEmail: string | null;
  reviewedAt: string | null;
  rejectionNote: string | null;
  refundId: string | null;
  createdAt: string;
  updatedAt: string;
}

export type DisputeServiceType =
  | 'SMS'
  | 'Airtime'
  | 'Data'
  | 'Electricity'
  | 'Cable'
  | 'Gift Card';

export interface RefundAuditRecord {
  refundId: string;
  transactionRef: string;
  originalTransactionRef: string;
  orderId: string;
  customerUid: string;
  customerUserId: string;
  customerEmail: string;
  maskedCustomerEmail: string;
  amountRefunded: number; // Naira
  amount: number; // Naira
  amountKobo: number;
  reason: RefundReason;
  notes: string;
  timestamp: string;
  staffId: string;
  staffAdminId: string;
  staffEmail: string;
  staffAdminName: string;
  staffAdminEmail: string;
  staffAdminRole: 'owner' | 'staff';
}

export interface StaffActivityLogRecord {
  id: string;
  action: string;
  staffId: string;
  staffName: string;
  staffEmail: string;
  staffRole: 'owner' | 'staff';
  targetUser: string;
  transactionRef: string;
  amount: number | null; // Naira
  reason: string;
  ipAddress: string;
  timestamp: string;
}

export interface DisputeRecord {
  id: string;
  customerUserId: string;
  customerEmail: string;
  customerWalletKobo: number;
  orderId: string;
  orderSource: 'sms' | 'service';
  serviceType: DisputeServiceType;
  provider: string;
  providerOrderId: string | null;
  providerResponseLog: string;
  amountNaira: number;
  amountKobo: number;
  complaint: string;
  status: DisputeStatus;
  resolutionReason?: string | null;
  resolutionNote: string | null;
  rejectionReason: string | null;
  refundId: string | null;
  handledByUid: string | null;
  handledByName: string | null;
  createdAt: string;
  updatedAt: string;
}

const HIGH_VALUE_DISPUTE_NAIRA = 2000;
const VALID_SMS_PROVIDERS = new Set<LiveSmsProvider>([
  'smspool',
  '5sim',
  'sms-activate',
  'daisysms',
]);

function tsToIso(value: unknown): string {
  if (value && typeof value === 'object' && 'toDate' in value) {
    const fn = (value as { toDate?: () => Date }).toDate;
    if (typeof fn === 'function') {
      try {
        return fn().toISOString();
      } catch {
        return new Date().toISOString();
      }
    }
  }
  if (typeof value === 'string' && value.trim()) {
    return value;
  }
  return new Date().toISOString();
}

export function maskCustomerEmail(email: string): string {
  const clean = email.trim().toLowerCase();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return 'c***@unknown';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  if (local.length <= 1) return `${local}***@${domain}`;
  return `${local[0]}***@${domain}`;
}

export function generateRefundReference(): string {
  const year = new Date().getUTCFullYear();
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `REF-${year}-${suffix}`;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatWatTimestamp(date = new Date()): string {
  return `${date.toLocaleString('en-GB', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
    timeZone: 'Africa/Lagos',
  })} (WAT)`;
}

export function isValidRefundReason(reason: unknown): reason is RefundReason {
  return (
    typeof reason === 'string' &&
    (ALLOWED_REFUND_REASONS as readonly string[]).includes(reason.trim())
  );
}

/* ==========================================================================
   4. OWNER REAL-TIME ACTIVITY NOTIFICATIONS & IMMUTABLE STAFF AUDIT LOG
   ========================================================================== */

export async function sendOwnerSecurityAlertEmail(input: {
  actionType: string;
  amountNaira: number | null;
  staffName: string;
  staffEmail: string;
  customerAffected: string;
  transactionRef: string;
  reason: string;
  ipAddress: string;
}): Promise<void> {
  const exactTimestamp = formatWatTimestamp();
  const amountText =
    typeof input.amountNaira === 'number' && Number.isFinite(input.amountNaira) && input.amountNaira > 0
      ? `₦${input.amountNaira.toLocaleString('en-NG', { maximumFractionDigits: 2 })}`
      : 'N/A';

  const subject = `[TweleSMS Security Alert] Staff Action: ${input.actionType} (${amountText})`;

  const text = [
    'Dear Owner,',
    '',
    'A sensitive administrative action was performed on TweleSMS:',
    '',
    `Action Type: ${input.actionType}`,
    `Amount: ${amountText}`,
    `Staff Name: ${input.staffName}`,
    `Staff Email: ${input.staffEmail}`,
    `Customer Affected: ${input.customerAffected}`,
    `Transaction Reference: ${input.transactionRef}`,
    `Reason: ${input.reason}`,
    `IP Address: ${input.ipAddress}`,
    `Exact Timestamp: ${exactTimestamp}`,
    '',
    'This event has been permanently recorded in the Owner Staff Activity Log.',
    '',
    'Regards,',
    'TweleSMS Security Team',
  ].join('\n');

  const html = buildTweleEmailShell({
    accentColor: '#be123c',
    bodyHtml: `
      <div style="font-size: 11px; font-weight: 700; color: #be123c; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 6px;">Security Alert</div>
      <h2 style="margin: 0 0 16px; font-size: 18px; font-weight: 700; color: #0f172a;">Staff Action: ${escapeHtml(input.actionType)} (${escapeHtml(amountText)})</h2>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width: 100%; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px;">
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #64748b; border-bottom: 1px solid #e2e8f0; width: 38%;">Staff Name</td>
          <td style="padding: 9px 14px; font-size: 13px; color: #0f172a; font-weight: 600; border-bottom: 1px solid #e2e8f0;">${escapeHtml(input.staffName)}</td>
        </tr>
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Staff Email</td>
          <td style="padding: 9px 14px; font-size: 13px; color: #0f172a; border-bottom: 1px solid #e2e8f0;">${escapeHtml(input.staffEmail)}</td>
        </tr>
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Customer Affected</td>
          <td style="padding: 9px 14px; font-size: 13px; color: #0f172a; border-bottom: 1px solid #e2e8f0;">${escapeHtml(input.customerAffected)}</td>
        </tr>
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Transaction Ref</td>
          <td style="padding: 9px 14px; font-size: 12px; color: #0f172a; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; border-bottom: 1px solid #e2e8f0;">${escapeHtml(input.transactionRef)}</td>
        </tr>
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Amount</td>
          <td style="padding: 9px 14px; font-size: 13px; color: #0f172a; font-weight: 700; border-bottom: 1px solid #e2e8f0;">${escapeHtml(amountText)}</td>
        </tr>
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Reason</td>
          <td style="padding: 9px 14px; font-size: 13px; color: #0f172a; border-bottom: 1px solid #e2e8f0;">${escapeHtml(input.reason)}</td>
        </tr>
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #64748b; border-bottom: 1px solid #e2e8f0;">IP Address</td>
          <td style="padding: 9px 14px; font-size: 12px; color: #0f172a; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; border-bottom: 1px solid #e2e8f0;">${escapeHtml(input.ipAddress)}</td>
        </tr>
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #64748b;">Timestamp</td>
          <td style="padding: 9px 14px; font-size: 13px; color: #0f172a;">${escapeHtml(exactTimestamp)}</td>
        </tr>
      </table>
      <p style="font-size: 12px; color: #64748b; line-height: 1.6; margin: 16px 0 0;">
        This event has been permanently recorded in the Owner Staff Activity Log on sms.twele.co.
      </p>
    `.trim(),
  });

  await sendTransactionalEmail({
    to: OWNER_EMAIL,
    toName: 'TweleSMS Owner',
    subject,
    text,
    html,
  });
}

export async function sendOwnerProviderStatusAlertEmail(input: {
  provider: string;
  label: string;
  status: 'operational' | 'degraded' | 'down';
  latencyMs: number | null;
  consecutiveFailures: number;
  errorMessage: string | null;
}): Promise<void> {
  const exactTimestamp = formatWatTimestamp();
  const isRecovery = input.status === 'operational';
  const statusUpper = input.status.toUpperCase();
  const subject = isRecovery
    ? `[TweleSMS Provider Recovered] ${input.label} is OPERATIONAL`
    : `[TweleSMS Provider Alert] ${input.label} is ${statusUpper}`;

  const text = isRecovery
    ? [
        'Dear Owner,',
        '',
        `Good news — ${input.label} has recovered and is now OPERATIONAL:`,
        '',
        `Provider: ${input.label} (${input.provider})`,
        'Current Status: OPERATIONAL',
        `Response Latency: ${input.latencyMs !== null ? `${input.latencyMs} ms` : 'Normal'}`,
        `Exact Timestamp: ${exactTimestamp}`,
        '',
        'All customer services on this provider are active. Automated health check alert cooldown is set to 3 hours.',
        '',
        'Regards,',
        'TweleSMS Health Monitor',
      ].join('\n')
    : [
        'Dear Owner,',
        '',
        `TweleSMS automated provider health monitoring detected a status change for ${input.label}:`,
        '',
        `Provider: ${input.label} (${input.provider})`,
        `Current Status: ${statusUpper}`,
        `Response Latency: ${input.latencyMs !== null ? `${input.latencyMs} ms` : 'Unavailable'}`,
        `Consecutive Failures: ${input.consecutiveFailures}`,
        `Diagnostic Detail: ${input.errorMessage || 'High latency or endpoint timeout'}`,
        `Exact Timestamp: ${exactTimestamp}`,
        '',
        input.status === 'down'
          ? 'Customer checkout for this service has been automatically paused with a maintenance banner until the provider recovers. Automated health check alert cooldown is set to 3 hours. You will receive one recovery email when it returns to operational.'
          : 'Automated health check alert cooldown is set to 3 hours. You will receive one recovery email when it returns to operational.',
        '',
        'Regards,',
        'TweleSMS Health Monitor',
      ].join('\n');

  const badgeColor = isRecovery
    ? '#15803d'
    : input.status === 'down'
      ? '#be123c'
      : '#b45309';
  const headerLabel = isRecovery
    ? 'TweleSMS Provider Recovery'
    : 'TweleSMS Provider Health Alert';
  const headline = isRecovery
    ? `${escapeHtml(input.label)} is back to OPERATIONAL`
    : `${escapeHtml(input.label)} is currently ${escapeHtml(statusUpper)}`;

  const html = buildTweleEmailShell({
    accentColor: badgeColor,
    bodyHtml: `
      <div style="font-size: 11px; font-weight: 700; color: ${badgeColor}; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 6px;">${headerLabel}</div>
      <h2 style="margin: 0 0 16px; font-size: 18px; font-weight: 700; color: #0f172a;">${headline}</h2>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width: 100%; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px;">
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #64748b; border-bottom: 1px solid #e2e8f0; width: 38%;">Provider</td>
          <td style="padding: 9px 14px; font-size: 13px; color: #0f172a; font-weight: 600; border-bottom: 1px solid #e2e8f0;">${escapeHtml(input.label)} <span style="color: #64748b; font-weight: 400;">(${escapeHtml(input.provider)})</span></td>
        </tr>
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Status</td>
          <td style="padding: 9px 14px; font-size: 13px; font-weight: 700; color: ${badgeColor}; border-bottom: 1px solid #e2e8f0;">${escapeHtml(statusUpper)}</td>
        </tr>
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Latency</td>
          <td style="padding: 9px 14px; font-size: 13px; color: #0f172a; border-bottom: 1px solid #e2e8f0;">${escapeHtml(input.latencyMs !== null ? `${input.latencyMs} ms` : isRecovery ? 'Normal' : 'Unavailable')}</td>
        </tr>
        ${
          isRecovery
            ? ''
            : `<tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Consecutive Failures</td>
          <td style="padding: 9px 14px; font-size: 13px; color: #0f172a; border-bottom: 1px solid #e2e8f0;">${escapeHtml(String(input.consecutiveFailures))}</td>
        </tr>
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #64748b; border-bottom: 1px solid #e2e8f0;">Error Detail</td>
          <td style="padding: 9px 14px; font-size: 13px; color: #0f172a; border-bottom: 1px solid #e2e8f0;">${escapeHtml(input.errorMessage || 'High latency or endpoint timeout')}</td>
        </tr>`
        }
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #64748b;">Timestamp</td>
          <td style="padding: 9px 14px; font-size: 13px; color: #0f172a;">${escapeHtml(exactTimestamp)}</td>
        </tr>
      </table>
      <p style="font-size: 12px; color: #64748b; line-height: 1.6; margin: 16px 0 0;">
        ${
          isRecovery
            ? 'All customer services on this provider are active. Automated health check alert cooldown is set to 3 hours.'
            : input.status === 'down'
              ? 'Customer purchase checkout for this service is automatically paused with a maintenance notice until recovery. Automated health check alert cooldown is set to 3 hours. You will receive one recovery email when it returns to operational.'
              : 'Automated health check alert cooldown is set to 3 hours. You will receive one recovery email when it returns to operational.'
        }
      </p>
    `.trim(),
  });

  await sendTransactionalEmail({
    to: OWNER_EMAIL,
    toName: 'TweleSMS Owner',
    subject,
    text,
    html,
  });
}

export async function sendOwnerProviderLowFundsAlertEmail(input: {
  provider: string;
  label: string;
  serviceName: string;
  balanceFormatted: string | null;
  errorMessage: string;
  occurrences: number;
}): Promise<void> {
  const exactTimestamp = formatWatTimestamp();
  const subject = `[TweleSMS Urgent] ${input.label} Low Funds During Customer Purchase`;
  const balanceLine = input.balanceFormatted || 'Unavailable / Depleted';

  const text = [
    'Dear Owner,',
    '',
    `URGENT: A customer purchase failed because your ${input.label} provider wallet has insufficient funds.`,
    '',
    `Provider: ${input.label} (${input.provider})`,
    `Service Attempted: ${input.serviceName}`,
    `Last Known Balance: ${balanceLine}`,
    `Provider Response: ${input.errorMessage}`,
    `Failed Attempts Recorded: ${input.occurrences}`,
    `Exact Timestamp: ${exactTimestamp}`,
    '',
    'Please top up your provider account immediately from your TweleSMS Admin Dashboard (Receive / Top-up) so customer orders resume without interruption.',
    '',
    'Regards,',
    'TweleSMS Operations Monitor',
  ].join('\n');

  const html = buildTweleEmailShell({
    accentColor: '#be123c',
    bodyHtml: `
      <div style="font-size: 11px; font-weight: 700; color: #be123c; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 6px;">Urgent Low Provider Funds</div>
      <h2 style="margin: 0 0 14px; font-size: 18px; font-weight: 700; color: #0f172a;">${escapeHtml(input.label)} needs an immediate top-up</h2>
      <p style="font-size: 13px; color: #334155; line-height: 1.6; margin: 0 0 16px;">
        A live customer order could not be fulfilled because your <strong>${escapeHtml(input.label)}</strong> upstream wallet reported insufficient balance.
      </p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width: 100%; background-color: #fff1f2; border: 1px solid #fecdd3; border-radius: 10px;">
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #881337; border-bottom: 1px solid #fecdd3; width: 38%;">Provider</td>
          <td style="padding: 9px 14px; font-size: 13px; color: #0f172a; font-weight: 700; border-bottom: 1px solid #fecdd3;">${escapeHtml(input.label)}</td>
        </tr>
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #881337; border-bottom: 1px solid #fecdd3;">Service Attempted</td>
          <td style="padding: 9px 14px; font-size: 13px; color: #0f172a; font-weight: 600; border-bottom: 1px solid #fecdd3;">${escapeHtml(input.serviceName)}</td>
        </tr>
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #881337; border-bottom: 1px solid #fecdd3;">Last Known Balance</td>
          <td style="padding: 9px 14px; font-size: 13px; color: #be123c; font-weight: 700; border-bottom: 1px solid #fecdd3;">${escapeHtml(balanceLine)}</td>
        </tr>
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #881337; border-bottom: 1px solid #fecdd3;">Provider Error</td>
          <td style="padding: 9px 14px; font-size: 13px; color: #0f172a; border-bottom: 1px solid #fecdd3;">${escapeHtml(input.errorMessage)}</td>
        </tr>
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #881337;">Timestamp</td>
          <td style="padding: 9px 14px; font-size: 13px; color: #0f172a;">${escapeHtml(exactTimestamp)}</td>
        </tr>
      </table>
      <p style="font-size: 12px; color: #64748b; line-height: 1.6; margin: 16px 0 0;">
        Open <strong>TweleSMS Admin &rarr; Receive / Top-up</strong> to view live provider balances and fund your upstream provider wallet.
      </p>
    `.trim(),
  });

  await sendTransactionalEmail({
    to: OWNER_EMAIL,
    toName: 'TweleSMS Owner',
    subject,
    text,
    html,
  });
}

export async function recordSensitiveStaffActivity(input: {
  action: string;
  staffId: string;
  staffName: string;
  staffEmail: string;
  staffRole: 'owner' | 'staff';
  targetUser: string;
  transactionRef: string;
  amountNaira: number | null;
  reason: string;
  ipAddress: string;
  notifyOwner?: boolean;
}): Promise<void> {
  if (isAdminFirestoreConfigured()) {
    try {
      const db = getAdminDb();
      await db.collection('staff_activity_logs').add({
        action: input.action.slice(0, 120),
        staffId: input.staffId,
        staffName: input.staffName.slice(0, 100),
        staffEmail: input.staffEmail.slice(0, 160),
        staffRole: input.staffRole,
        targetUser: input.targetUser.slice(0, 200),
        transactionRef: input.transactionRef.slice(0, 160),
        amount:
          typeof input.amountNaira === 'number' && Number.isFinite(input.amountNaira)
            ? Number(input.amountNaira.toFixed(2))
            : null,
        reason: input.reason.slice(0, 400),
        ipAddress: input.ipAddress.slice(0, 64),
        timestamp: FieldValue.serverTimestamp(),
      });
    } catch (err) {
      console.error('[StaffActivityLog] Failed to persist immutable log:', err);
    }
  }

  // Send immediate Resend alert email to Owner whenever Staff performs a sensitive action
  const shouldEmailOwner = input.notifyOwner ?? input.staffRole === 'staff';
  if (shouldEmailOwner) {
    void sendOwnerSecurityAlertEmail({
      actionType: input.action,
      amountNaira: input.amountNaira,
      staffName: input.staffName,
      staffEmail: input.staffEmail,
      customerAffected: input.targetUser,
      transactionRef: input.transactionRef,
      reason: input.reason,
      ipAddress: input.ipAddress,
    }).catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[OwnerAlertEmail] Unable to dispatch security alert:', msg);
    });
  }
}

export async function getStaffActivityLogsOwnerOnly(): Promise<{
  logs: StaffActivityLogRecord[];
  refundAudits: RefundAuditRecord[];
}> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const db = getAdminDb();
  const [activitySnap, refundLogsSnap, refundAuditsSnap] = await Promise.all([
    db.collection('staff_activity_logs').limit(250).get().catch(() => null),
    db.collection('refund_logs').limit(250).get().catch(() => null),
    db.collection('refund_audits').limit(250).get().catch(() => null),
  ]);

  const logs: StaffActivityLogRecord[] = activitySnap
    ? activitySnap.docs
        .map((docSnap) => {
          const d = docSnap.data() || {};
          return {
            id: docSnap.id,
            action: String(d.action || 'Sensitive Action'),
            staffId: String(d.staffId || ''),
            staffName: String(d.staffName || d.staffEmail || 'Staff'),
            staffEmail: String(d.staffEmail || ''),
            staffRole: d.staffRole === 'owner' ? ('owner' as const) : ('staff' as const),
            targetUser: String(d.targetUser || ''),
            transactionRef: String(d.transactionRef || ''),
            amount:
              typeof d.amount === 'number' && Number.isFinite(d.amount) ? d.amount : null,
            reason: String(d.reason || ''),
            ipAddress: String(d.ipAddress || 'Unknown'),
            timestamp: tsToIso(d.timestamp),
          };
        })
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    : [];

  const refundMap = new Map<string, RefundAuditRecord>();
  const mapRefundDoc = (docSnap: FirebaseFirestore.QueryDocumentSnapshot) => {
    const d = docSnap.data() || {};
    const refundId = String(d.refundId || docSnap.id);
    const amountNaira = Number(d.amountRefunded ?? d.amount ?? 0) || 0;
    const customerEmail = String(d.customerEmail || '');
    const maskedCustomerEmail = String(
      d.maskedCustomerEmail || (customerEmail ? maskCustomerEmail(customerEmail) : '')
    );
    const orderId = String(d.orderId || d.originalTransactionRef || '');
    const transactionRef = String(d.transactionRef || d.originalTransactionRef || orderId);
    const customerUid = String(d.customerUid || d.customerUserId || '');
    const staffId = String(d.staffId || d.staffAdminId || '');
    const staffEmail = String(d.staffEmail || d.staffAdminEmail || '');
    refundMap.set(refundId, {
      refundId,
      transactionRef,
      originalTransactionRef: transactionRef,
      orderId,
      customerUid,
      customerUserId: customerUid,
      customerEmail: customerEmail || maskedCustomerEmail,
      maskedCustomerEmail,
      amountRefunded: amountNaira,
      amount: amountNaira,
      amountKobo: Number(d.amountKobo ?? Math.round(amountNaira * 100)) || 0,
      reason: (isValidRefundReason(d.reason)
        ? d.reason
        : 'Manual Owner Override') as RefundReason,
      notes: String(d.notes || ''),
      timestamp: tsToIso(d.timestamp),
      staffId,
      staffAdminId: staffId,
      staffEmail,
      staffAdminName: String(d.staffAdminName || staffEmail || 'Staff'),
      staffAdminEmail: staffEmail,
      staffAdminRole: d.staffAdminRole === 'owner' ? ('owner' as const) : ('staff' as const),
    });
  };

  if (refundAuditsSnap) {
    refundAuditsSnap.docs.forEach(mapRefundDoc);
  }
  if (refundLogsSnap) {
    refundLogsSnap.docs.forEach(mapRefundDoc);
  }

  const refundAudits = Array.from(refundMap.values()).sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );

  return { logs, refundAudits };
}

/* ==========================================================================
   1. STRICT REFUND ACCOUNTABILITY & ATOMIC TRANSACTION (refund_logs)
   ========================================================================== */

export class RefundValidationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

export async function issueStrictWalletRefund(input: {
  orderSource: 'sms' | 'service';
  originalTransactionRef: string;
  transactionRef?: string;
  customerUserId: string;
  amountNaira: number;
  reason: string;
  notes?: string;
  disputeId?: string | null;
  staffAdminId: string;
  staffAdminName: string;
  staffAdminEmail: string;
  staffAdminRole: 'owner' | 'staff';
  ipAddress: string;
}): Promise<{
  refundAudit: RefundAuditRecord;
  newCustomerBalanceKobo: number;
}> {
  if (!isAdminFirestoreConfigured()) {
    throw new RefundValidationError(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.',
      503
    );
  }

  const trimmedReason = String(input.reason || '').trim();
  if (!isValidRefundReason(trimmedReason)) {
    throw new RefundValidationError(
      'Please select a valid refund reason from the approved list.',
      400
    );
  }

  if (trimmedReason === 'Manual Owner Override' && input.staffAdminRole !== 'owner') {
    throw new RefundValidationError(
      'Only the Owner Admin can authorize a "Manual Owner Override" refund.',
      403
    );
  }

  const cleanNotes = String(input.notes || '').trim().slice(0, 500);
  if (cleanNotes.length < 3) {
    throw new RefundValidationError(
      'Staff explanation notes are required before authorizing any refund.',
      400
    );
  }

  const cleanOrderRef = String(input.originalTransactionRef || '').trim();
  const cleanCustomerUid = String(input.customerUserId || '').trim();
  if (!cleanOrderRef || !cleanCustomerUid) {
    throw new RefundValidationError('Order reference and customer ID are required.', 400);
  }

  const requestedNaira = Number(input.amountNaira);
  if (!Number.isFinite(requestedNaira) || requestedNaira <= 0) {
    throw new RefundValidationError('Refund amount must be a positive Naira value.', 400);
  }
  const refundKobo = Math.round(requestedNaira * 100);
  if (refundKobo <= 0) {
    throw new RefundValidationError('Refund amount must be greater than ₦0.', 400);
  }

  const db = getAdminDb();
  const userRef = db.collection('users').doc(cleanCustomerUid);
  const orderRef =
    input.orderSource === 'sms'
      ? db.collection('users').doc(cleanCustomerUid).collection('orders').doc(cleanOrderRef)
      : db.collection('serviceOrders').doc(cleanOrderRef);

  const lockKey = crypto
    .createHash('sha256')
    .update(`${input.orderSource}:${cleanCustomerUid}:${cleanOrderRef}`)
    .digest('hex');
  const lockRef = db.collection('refund_locks').doc(lockKey);
  const refundId = generateRefundReference();
  const refundLogRef = db.collection('refund_logs').doc(refundId);
  const auditRef = db.collection('refund_audits').doc(refundId);
  const disputeRef = input.disputeId
    ? db.collection('disputes').doc(input.disputeId.trim())
    : null;

  const txResult = await db.runTransaction(async (tx) => {
    const [lockSnap, orderSnap, userSnap, disputeSnap] = await Promise.all([
      tx.get(lockRef),
      tx.get(orderRef),
      tx.get(userRef),
      disputeRef ? tx.get(disputeRef) : Promise.resolve(null),
    ]);

    if (lockSnap.exists) {
      throw new RefundValidationError('Transaction already refunded', 400);
    }

    if (!userSnap.exists) {
      throw new RefundValidationError('Customer account not found.', 404);
    }

    let originalChargedKobo = 0;
    let channelIdToExpire: string | null = null;
    let resolvedTransactionRef = String(input.transactionRef || '').trim() || cleanOrderRef;

    if (orderSnap.exists) {
      const orderData = orderSnap.data() || {};
      const currentStatus = String(orderData.status || '').trim().toLowerCase();
      if (currentStatus === 'refunded') {
        throw new RefundValidationError('Transaction already refunded', 400);
      }

      // Reject refund requests on orders with status "completed" unless authorized by Owner
      if (
        (currentStatus === 'completed' || currentStatus === 'delivered' || currentStatus === 'code_received') &&
        input.staffAdminRole !== 'owner'
      ) {
        throw new RefundValidationError(
          'Completed orders cannot be refunded by Staff. Owner authorization is required.',
          403
        );
      }

      if (input.orderSource === 'sms') {
        originalChargedKobo = Math.round(Number(orderData.costCents ?? 0));
        if (typeof orderData.channelId === 'string' && orderData.channelId.trim()) {
          channelIdToExpire = orderData.channelId.trim();
        }
        if (typeof orderData.paymentRef === 'string' && orderData.paymentRef.trim()) {
          resolvedTransactionRef = orderData.paymentRef.trim();
        }
      } else {
        originalChargedKobo = Math.round(Number(orderData.costKobo ?? 0));
        const orderOwner = String(orderData.userId || '').trim();
        if (orderOwner && orderOwner !== cleanCustomerUid) {
          throw new RefundValidationError(
            'Order does not belong to the specified customer.',
            400
          );
        }
        if (typeof orderData.providerRef === 'string' && orderData.providerRef.trim()) {
          resolvedTransactionRef = orderData.providerRef.trim();
        }
      }
    } else if (disputeSnap?.exists) {
      const disputeData = disputeSnap.data() || {};
      if (
        String(disputeData.status || '') === 'Resolved - Refunded' ||
        Boolean(disputeData.refundId)
      ) {
        throw new RefundValidationError('Transaction already refunded', 400);
      }
      originalChargedKobo = Math.round(
        Number(disputeData.amountKobo ?? Math.round((Number(disputeData.amountNaira ?? 0) || 0) * 100))
      );
      if (typeof disputeData.providerOrderId === 'string' && disputeData.providerOrderId.trim()) {
        resolvedTransactionRef = disputeData.providerOrderId.trim();
      }
    } else {
      throw new RefundValidationError('Original order transaction not found.', 404);
    }

    if (originalChargedKobo <= 0) {
      throw new RefundValidationError(
        'Original transaction amount is invalid and cannot be refunded.',
        400
      );
    }

    if (refundKobo > originalChargedKobo) {
      throw new RefundValidationError(
        `Refund amount (₦${(refundKobo / 100).toLocaleString('en-NG')}) cannot exceed the original charged amount (₦${(originalChargedKobo / 100).toLocaleString('en-NG')}).`,
        400
      );
    }

    const userData = userSnap.data() || {};
    const customerEmail = String(userData.email || '').trim().toLowerCase();
    const maskedEmail = maskCustomerEmail(customerEmail);
    const previousBalanceKobo = Math.max(0, Number(userData.balanceCents ?? 0) || 0);
    const newBalanceKobo = previousBalanceKobo + refundKobo;
    const exactAmountNaira = Number((refundKobo / 100).toFixed(2));

    // 1. Atomic customer wallet credit
    tx.update(userRef, {
      balanceCents: FieldValue.increment(refundKobo),
      updatedAt: FieldValue.serverTimestamp(),
    });

    // 2. Mark original order as refunded (if present)
    if (orderSnap.exists) {
      tx.update(orderRef, {
        status: 'refunded',
        refundId,
        refundReason: trimmedReason,
        refundNotes: cleanNotes,
        refundedBy: input.staffAdminId,
        refundedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    if (channelIdToExpire) {
      const channelRef = db
        .collection('users')
        .doc(cleanCustomerUid)
        .collection('channels')
        .doc(channelIdToExpire);
      tx.set(
        channelRef,
        { status: 'expired', updatedAt: FieldValue.serverTimestamp() },
        { merge: true }
      );
    }

    // 3. Immutable idempotency lock (strictly prevents refunding same order twice)
    tx.set(lockRef, {
      refundId,
      orderId: cleanOrderRef,
      transactionRef: resolvedTransactionRef,
      originalTransactionRef: cleanOrderRef,
      orderSource: input.orderSource,
      customerUid: cleanCustomerUid,
      customerUserId: cleanCustomerUid,
      createdAt: FieldValue.serverTimestamp(),
    });

    const immutableRecord = {
      refundId,
      transactionRef: resolvedTransactionRef,
      originalTransactionRef: cleanOrderRef,
      orderId: cleanOrderRef,
      customerUid: cleanCustomerUid,
      customerUserId: cleanCustomerUid,
      customerEmail,
      maskedCustomerEmail: maskedEmail,
      amountRefunded: exactAmountNaira,
      amount: exactAmountNaira,
      amountKobo: refundKobo,
      reason: trimmedReason,
      notes: cleanNotes,
      timestamp: FieldValue.serverTimestamp(),
      staffId: input.staffAdminId,
      staffAdminId: input.staffAdminId,
      staffEmail: input.staffAdminEmail.slice(0, 160),
      staffAdminName: input.staffAdminName.slice(0, 100),
      staffAdminEmail: input.staffAdminEmail.slice(0, 160),
      staffAdminRole: input.staffAdminRole,
    };

    // 4. Immutable refund_logs (primary) and refund_audits (mirror) records
    tx.set(refundLogRef, immutableRecord);
    tx.set(auditRef, immutableRecord);

    // 5. Close linked dispute as "Resolved - Refunded" atomically
    if (disputeRef && disputeSnap?.exists) {
      tx.update(disputeRef, {
        status: 'Resolved - Refunded',
        refundId,
        resolutionReason: trimmedReason,
        resolutionNote: `Refund ${refundId} (₦${exactAmountNaira.toLocaleString('en-NG')}): ${trimmedReason} — ${cleanNotes}`,
        handledByUid: input.staffAdminId,
        handledByName: input.staffAdminName.slice(0, 100),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    return {
      customerEmail,
      maskedEmail,
      exactAmountNaira,
      newBalanceKobo,
      resolvedTransactionRef,
    };
  });

  const nowIso = new Date().toISOString();
  const refundAudit: RefundAuditRecord = {
    refundId,
    transactionRef: txResult.resolvedTransactionRef,
    originalTransactionRef: cleanOrderRef,
    orderId: cleanOrderRef,
    customerUid: cleanCustomerUid,
    customerUserId: cleanCustomerUid,
    customerEmail: txResult.customerEmail,
    maskedCustomerEmail: txResult.maskedEmail,
    amountRefunded: txResult.exactAmountNaira,
    amount: txResult.exactAmountNaira,
    amountKobo: refundKobo,
    reason: trimmedReason,
    notes: cleanNotes,
    timestamp: nowIso,
    staffId: input.staffAdminId,
    staffAdminId: input.staffAdminId,
    staffEmail: input.staffAdminEmail,
    staffAdminName: input.staffAdminName,
    staffAdminEmail: input.staffAdminEmail,
    staffAdminRole: input.staffAdminRole,
  };

  // Append to immutable staff_activity_logs & notify Owner via Resend immediately
  await recordSensitiveStaffActivity({
    action: 'Wallet Refund Issued',
    staffId: input.staffAdminId,
    staffName: input.staffAdminName,
    staffEmail: input.staffAdminEmail,
    staffRole: input.staffAdminRole,
    targetUser: `${txResult.customerEmail || txResult.maskedEmail} (${cleanCustomerUid})`,
    transactionRef: `${cleanOrderRef} / ${refundId}`,
    amountNaira: txResult.exactAmountNaira,
    reason: `${trimmedReason} — ${cleanNotes}`,
    ipAddress: input.ipAddress,
    notifyOwner: input.staffAdminRole === 'staff',
  });

  return {
    refundAudit,
    newCustomerBalanceKobo: txResult.newBalanceKobo,
  };
}

/* ==========================================================================
   3. CUSTOMER DISPUTE MANAGEMENT (disputes collection — STAFF DESK)
   ========================================================================== */

function normalizeDisputeStatus(raw: unknown): DisputeStatus {
  const s = String(raw || '').trim();
  if (
    s === 'Open' ||
    s === 'Under Investigation' ||
    s === 'Resolved' ||
    s === 'Resolved - Refunded' ||
    s === 'Rejected'
  ) {
    return s;
  }
  return 'Open';
}

function normalizeServiceType(raw: unknown): DisputeServiceType {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'airtime') return 'Airtime';
  if (s === 'data') return 'Data';
  if (s === 'electricity') return 'Electricity';
  if (s === 'cable') return 'Cable';
  if (s === 'gift card' || s === 'gift-card') return 'Gift Card';
  return 'SMS';
}

export async function listDisputesAdmin(): Promise<{ disputes: DisputeRecord[] }> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const db = getAdminDb();
  const [disputesSnap, usersSnap] = await Promise.all([
    db.collection('disputes').limit(250).get(),
    db.collection('users').limit(500).get(),
  ]);

  const userWalletMap = new Map<string, { email: string; balanceCents: number }>();
  for (const uDoc of usersSnap.docs) {
    const u = uDoc.data() || {};
    const uid = String(u.uid || uDoc.id);
    userWalletMap.set(uid, {
      email: String(u.email || ''),
      balanceCents: Math.max(0, Number(u.balanceCents ?? 0) || 0),
    });
  }

  const disputes: DisputeRecord[] = disputesSnap.docs
    .map((docSnap) => {
      const d = docSnap.data() || {};
      const customerUserId = String(d.customerUserId || '');
      const uInfo = userWalletMap.get(customerUserId);
      const amountKobo = Math.round(
        Number(d.amountKobo ?? Math.round((Number(d.amountNaira ?? 0) || 0) * 100))
      );
      return {
        id: docSnap.id,
        customerUserId,
        customerEmail: String(d.customerEmail || uInfo?.email || 'customer@twele.co'),
        customerWalletKobo: uInfo?.balanceCents ?? 0,
        orderId: String(d.orderId || ''),
        orderSource: d.orderSource === 'service' ? ('service' as const) : ('sms' as const),
        serviceType: normalizeServiceType(d.serviceType),
        provider: String(d.provider || (d.orderSource === 'service' ? 'clubkonnect' : 'smspool')),
        providerOrderId: d.providerOrderId ? String(d.providerOrderId) : null,
        providerResponseLog: String(d.providerResponseLog || 'No provider check run yet.'),
        amountNaira: Number((amountKobo / 100).toFixed(2)),
        amountKobo,
        complaint: String(d.complaint || ''),
        status: normalizeDisputeStatus(d.status),
        resolutionReason: d.resolutionReason ? String(d.resolutionReason) : null,
        resolutionNote: d.resolutionNote ? String(d.resolutionNote) : null,
        rejectionReason: d.rejectionReason ? String(d.rejectionReason) : null,
        refundId: d.refundId ? String(d.refundId) : null,
        handledByUid: d.handledByUid ? String(d.handledByUid) : null,
        handledByName: d.handledByName ? String(d.handledByName) : null,
        createdAt: tsToIso(d.createdAt),
        updatedAt: tsToIso(d.updatedAt || d.createdAt),
      };
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return { disputes };
}

export async function createCustomerDisputeAdmin(input: {
  customerUserId: string;
  customerEmail: string;
  orderId: string;
  orderSource: 'sms' | 'service';
  serviceType: DisputeServiceType;
  complaint: string;
  provider?: string;
  providerOrderId?: string | null;
  amountNaira?: number;
}): Promise<DisputeRecord> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const db = getAdminDb();
  const cleanOrderId = input.orderId.trim().slice(0, 128);
  const cleanComplaint = input.complaint.trim().slice(0, 1000);
  if (!cleanOrderId || !cleanComplaint) {
    throw new Error('Order ID and complaint description are required.');
  }

  // Enrich from original order doc if available
  let provider = (input.provider || (input.orderSource === 'service' ? 'clubkonnect' : 'smspool')).toLowerCase();
  let providerOrderId = input.providerOrderId || null;
  let amountKobo = Math.max(0, Math.round((Number(input.amountNaira ?? 0) || 0) * 100));
  let providerResponseLog = 'Dispute opened by customer. Pending provider status verification.';

  if (input.orderSource === 'sms') {
    const ordSnap = await db
      .collection('users')
      .doc(input.customerUserId)
      .collection('orders')
      .doc(cleanOrderId)
      .get();
    if (ordSnap.exists) {
      const ord = ordSnap.data() || {};
      amountKobo = Math.round(Number(ord.costCents ?? amountKobo)) || amountKobo;
      const channelId = String(ord.channelId || '').trim();
      if (channelId) {
        const chSnap = await db
          .collection('users')
          .doc(input.customerUserId)
          .collection('channels')
          .doc(channelId)
          .get();
        if (chSnap.exists) {
          const ch = chSnap.data() || {};
          if (ch.provider) provider = String(ch.provider);
          if (ch.providerOrderId) providerOrderId = String(ch.providerOrderId);
        }
      }
      providerResponseLog = `Order status: ${String(ord.status || 'active')} · Number: ${String(ord.address || 'N/A')} · Platform: ${String(ord.platformName || 'SMS')}`;
    }
  } else {
    const svcSnap = await db.collection('serviceOrders').doc(cleanOrderId).get();
    if (svcSnap.exists) {
      const svc = svcSnap.data() || {};
      amountKobo = Math.round(Number(svc.costKobo ?? amountKobo)) || amountKobo;
      if (svc.provider) provider = String(svc.provider);
      if (svc.providerRef) providerOrderId = String(svc.providerRef);
      providerResponseLog = `VTU Status: ${String(svc.status || 'processing')} · Ref: ${String(svc.providerRef || cleanOrderId)} · Target: ${String(svc.targetLabel || '')}`;
    }
  }

  const userSnap = await db.collection('users').doc(input.customerUserId).get();
  const customerWalletKobo = Math.max(0, Number(userSnap.data()?.balanceCents ?? 0) || 0);

  const disputeId = `DSP-${new Date().getUTCFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const nowIso = new Date().toISOString();

  await db.collection('disputes').doc(disputeId).set({
    id: disputeId,
    customerUserId: input.customerUserId,
    customerEmail: input.customerEmail.trim().toLowerCase(),
    orderId: cleanOrderId,
    orderSource: input.orderSource,
    serviceType: input.serviceType,
    provider,
    providerOrderId,
    providerResponseLog,
    amountNaira: Number((amountKobo / 100).toFixed(2)),
    amountKobo,
    complaint: cleanComplaint,
    status: 'Open',
    resolutionNote: null,
    rejectionReason: null,
    refundId: null,
    handledByUid: null,
    handledByName: null,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  return {
    id: disputeId,
    customerUserId: input.customerUserId,
    customerEmail: input.customerEmail.trim().toLowerCase(),
    customerWalletKobo,
    orderId: cleanOrderId,
    orderSource: input.orderSource,
    serviceType: input.serviceType,
    provider,
    providerOrderId,
    providerResponseLog,
    amountNaira: Number((amountKobo / 100).toFixed(2)),
    amountKobo,
    complaint: cleanComplaint,
    status: 'Open',
    resolutionNote: null,
    rejectionReason: null,
    refundId: null,
    handledByUid: null,
    handledByName: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function checkDisputeProviderStatusAdmin(input: {
  disputeId: string;
  staffAdminId: string;
  staffAdminName: string;
}): Promise<{
  providerStatus: string;
  summary: string;
  providerResponseLog: string;
  nextStatus: DisputeStatus;
}> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const db = getAdminDb();
  const disputeRef = db.collection('disputes').doc(input.disputeId);
  const snap = await disputeRef.get();
  if (!snap.exists) {
    throw new Error('Dispute record not found.');
  }
  const d = snap.data() || {};
  const orderSource = d.orderSource === 'service' ? 'service' : 'sms';
  const provider = String(d.provider || (orderSource === 'service' ? 'clubkonnect' : 'smspool')).toLowerCase();
  const providerOrderId = String(d.providerOrderId || d.orderId || '').trim();

  let providerStatus = 'unknown';
  let summary = '';

  try {
    if (orderSource === 'sms' && VALID_SMS_PROVIDERS.has(provider as LiveSmsProvider) && providerOrderId) {
      const live = await checkLiveOrderStatus(provider as LiveSmsProvider, providerOrderId);
      providerStatus = live.status;
      summary =
        live.messages.length > 0
          ? `${provider.toUpperCase()} status=${live.status} (${live.messages.length} SMS delivered)`
          : `${provider.toUpperCase()} status=${live.status} (no SMS received)`;
    } else if (orderSource === 'service' && provider === 'clubkonnect') {
      const live = await queryClubkonnectOrderStatus({
        orderId: providerOrderId,
        requestId: String(d.orderId || ''),
      });
      providerStatus = live.status;
      summary = live.checked
        ? `Clubkonnect status=${live.rawStatus} (${live.remark})${live.meterToken ? ` · Token: ${live.meterToken}` : ''}`
        : live.remark;
    } else {
      providerStatus = 'unavailable';
      summary = `Live query not available for provider "${provider}" (Order: ${providerOrderId || 'N/A'}).`;
    }
  } catch (err) {
    providerStatus = 'error';
    summary = `Provider check failed: ${err instanceof Error ? err.message : 'Unable to reach provider API'}`;
  }

  const timestampLine = `[${formatWatTimestamp()}] ${summary}`;
  const existingLog = String(d.providerResponseLog || '').trim();
  const combinedLog = existingLog
    ? `${timestampLine}\n${existingLog}`.slice(0, 1500)
    : timestampLine;

  const currentStatus = normalizeDisputeStatus(d.status);
  const nextStatus: DisputeStatus =
    currentStatus === 'Open' ? 'Under Investigation' : currentStatus;

  await disputeRef.update({
    providerResponseLog: combinedLog,
    status: nextStatus,
    handledByUid: input.staffAdminId,
    handledByName: input.staffAdminName.slice(0, 100),
    updatedAt: FieldValue.serverTimestamp(),
  });

  return {
    providerStatus,
    summary,
    providerResponseLog: combinedLog,
    nextStatus,
  };
}

export async function markDisputeResolvedAdmin(input: {
  disputeId: string;
  resolutionReason?: string;
  resolutionNote: string;
  staffAdminId: string;
  staffAdminName: string;
  staffAdminEmail: string;
  staffAdminRole: 'owner' | 'staff';
  ipAddress: string;
}): Promise<{ status: DisputeStatus; resolutionReason: string; resolutionNote: string }> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const cleanReason = String(input.resolutionReason || '').trim().slice(0, 140);
  const cleanNote = String(input.resolutionNote || '').trim().slice(0, 500);
  if (cleanReason.length < 2) {
    throw new Error('Please select or enter a resolution reason before closing this dispute.');
  }
  if (cleanNote.length < 3) {
    throw new Error('Please enter an internal resolution note before closing this dispute.');
  }

  const db = getAdminDb();
  const disputeRef = db.collection('disputes').doc(input.disputeId);
  const snap = await disputeRef.get();
  if (!snap.exists) {
    throw new Error('Dispute record not found.');
  }
  const d = snap.data() || {};
  const amountNaira = Number(d.amountNaira ?? 0) || 0;
  const customerEmail = String(d.customerEmail || '');
  const customerUid = String(d.customerUserId || '');
  const orderId = String(d.orderId || input.disputeId);

  await disputeRef.update({
    status: 'Resolved',
    resolutionReason: cleanReason,
    resolutionNote: cleanNote,
    handledByUid: input.staffAdminId,
    handledByName: input.staffAdminName.slice(0, 100),
    updatedAt: FieldValue.serverTimestamp(),
  });

  const isHighValue = amountNaira >= HIGH_VALUE_DISPUTE_NAIRA;
  await recordSensitiveStaffActivity({
    action: isHighValue ? 'High-Value Dispute Resolved' : 'Dispute Resolved',
    staffId: input.staffAdminId,
    staffName: input.staffAdminName,
    staffEmail: input.staffAdminEmail,
    staffRole: input.staffAdminRole,
    targetUser: `${customerEmail || maskCustomerEmail(customerEmail)} (${customerUid})`,
    transactionRef: `${orderId} / ${input.disputeId}`,
    amountNaira,
    reason: `${cleanReason} — ${cleanNote}`,
    ipAddress: input.ipAddress,
    notifyOwner: input.staffAdminRole === 'staff' && isHighValue,
  });

  return { status: 'Resolved', resolutionReason: cleanReason, resolutionNote: cleanNote };
}

export async function rejectDisputeAdmin(input: {
  disputeId: string;
  rejectionReason: string;
  staffAdminId: string;
  staffAdminName: string;
  staffAdminEmail: string;
  staffAdminRole: 'owner' | 'staff';
  ipAddress: string;
}): Promise<{ status: DisputeStatus; rejectionReason: string }> {
  if (!isAdminFirestoreConfigured()) {
    throw new Error(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.'
    );
  }
  const cleanReason = input.rejectionReason.trim().slice(0, 500);
  if (cleanReason.length < 5) {
    throw new Error(
      'Please enter a clear explanation (e.g. "Provider confirms SMS was delivered successfully") before rejecting.'
    );
  }

  const db = getAdminDb();
  const disputeRef = db.collection('disputes').doc(input.disputeId);
  const snap = await disputeRef.get();
  if (!snap.exists) {
    throw new Error('Dispute record not found.');
  }
  const d = snap.data() || {};
  const amountNaira = Number(d.amountNaira ?? 0) || 0;
  const customerEmail = String(d.customerEmail || '');
  const customerUid = String(d.customerUserId || '');
  const orderId = String(d.orderId || input.disputeId);

  await disputeRef.update({
    status: 'Rejected',
    rejectionReason: cleanReason,
    handledByUid: input.staffAdminId,
    handledByName: input.staffAdminName.slice(0, 100),
    updatedAt: FieldValue.serverTimestamp(),
  });

  const isHighValue = amountNaira >= HIGH_VALUE_DISPUTE_NAIRA;
  await recordSensitiveStaffActivity({
    action: isHighValue ? 'High-Value Dispute Rejected' : 'Dispute Rejected',
    staffId: input.staffAdminId,
    staffName: input.staffAdminName,
    staffEmail: input.staffAdminEmail,
    staffRole: input.staffAdminRole,
    targetUser: `${maskCustomerEmail(customerEmail)} (${customerUid})`,
    transactionRef: `${orderId} / ${input.disputeId}`,
    amountNaira,
    reason: cleanReason,
    ipAddress: input.ipAddress,
    notifyOwner: input.staffAdminRole === 'staff' && isHighValue,
  });

  return { status: 'Rejected', rejectionReason: cleanReason };
}

/* ==========================================================================
   5. STRICT OWNER-ONLY REFUND APPROVAL WORKFLOW (refund_requests)
   Staff can ONLY submit refund requests; ZERO money moves until Owner approves.
   ========================================================================== */

export function generateRefundRequestReference(): string {
  const year = new Date().getUTCFullYear();
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `REQ-${year}-${suffix}`;
}

export async function sendOwnerRefundApprovalRequestEmail(input: {
  requestId: string;
  staffName: string;
  staffEmail: string;
  customerEmail: string;
  orderRef: string;
  serviceType: string;
  amountNaira: number;
  reason: string;
  notes: string;
}): Promise<void> {
  const exactTimestamp = formatWatTimestamp();
  const amountText = `₦${input.amountNaira.toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;
  const subject = `[TweleSMS Approval Required] Refund Request ${input.requestId} (${amountText})`;

  const text = [
    'Dear Owner,',
    '',
    'A Staff Support member has submitted a customer refund request that requires your approval. No funds have been credited yet.',
    '',
    `Request ID: ${input.requestId}`,
    `Staff Name: ${input.staffName}`,
    `Staff Email: ${input.staffEmail}`,
    `Customer Email: ${input.customerEmail}`,
    `Order Reference: ${input.orderRef}`,
    `Service: ${input.serviceType}`,
    `Refund Amount: ${amountText}`,
    `Reason: ${input.reason}`,
    `Staff Notes: ${input.notes}`,
    `Submitted At: ${exactTimestamp}`,
    '',
    'Sign in to your Owner Control Hub (Pending Approvals) on sms.twele.co to [Approve Refund] or [Reject Refund].',
    '',
    'Regards,',
    'TweleSMS Security Team',
  ].join('\n');

  const html = buildTweleEmailShell({
    accentColor: '#b45309',
    bodyHtml: `
      <div style="font-size: 11px; font-weight: 700; color: #b45309; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 6px;">
        Owner Financial Approval Required
      </div>
      <h2 style="margin: 0 0 10px; font-size: 18px; font-weight: 700; color: #0f172a;">
        Pending Refund Request: ${escapeHtml(amountText)}
      </h2>
      <p style="font-size: 13px; color: #475569; margin: 0 0 16px; line-height: 1.6;">
        A staff member requested a customer refund. <strong>Zero wallet credit has moved.</strong> Open <strong>Pending Approvals</strong> in your Owner Control Hub to approve or reject.
      </p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width: 100%; background-color: #fffbeb; border: 1px solid #fde68a; border-radius: 10px;">
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #78350f; border-bottom: 1px solid #fde68a; width: 38%;">Request ID</td>
          <td style="padding: 9px 14px; font-size: 12px; color: #0f172a; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; border-bottom: 1px solid #fde68a;">${escapeHtml(input.requestId)}</td>
        </tr>
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #78350f; border-bottom: 1px solid #fde68a;">Staff Member</td>
          <td style="padding: 9px 14px; font-size: 13px; color: #0f172a; border-bottom: 1px solid #fde68a;">${escapeHtml(input.staffName)} (${escapeHtml(input.staffEmail)})</td>
        </tr>
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #78350f; border-bottom: 1px solid #fde68a;">Customer Email</td>
          <td style="padding: 9px 14px; font-size: 13px; color: #0f172a; border-bottom: 1px solid #fde68a;">${escapeHtml(input.customerEmail)}</td>
        </tr>
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #78350f; border-bottom: 1px solid #fde68a;">Order Reference</td>
          <td style="padding: 9px 14px; font-size: 12px; color: #0f172a; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; border-bottom: 1px solid #fde68a;">${escapeHtml(input.orderRef)} (${escapeHtml(input.serviceType)})</td>
        </tr>
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #78350f; border-bottom: 1px solid #fde68a;">Refund Amount</td>
          <td style="padding: 9px 14px; font-size: 13px; font-weight: 700; color: #b45309; border-bottom: 1px solid #fde68a;">${escapeHtml(amountText)}</td>
        </tr>
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #78350f; border-bottom: 1px solid #fde68a;">Reason</td>
          <td style="padding: 9px 14px; font-size: 13px; color: #0f172a; border-bottom: 1px solid #fde68a;">${escapeHtml(input.reason)}</td>
        </tr>
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #78350f; border-bottom: 1px solid #fde68a;">Staff Notes</td>
          <td style="padding: 9px 14px; font-size: 13px; color: #0f172a; border-bottom: 1px solid #fde68a;">${escapeHtml(input.notes)}</td>
        </tr>
        <tr>
          <td style="padding: 9px 14px; font-size: 12px; color: #78350f;">Submitted At</td>
          <td style="padding: 9px 14px; font-size: 13px; color: #0f172a;">${escapeHtml(exactTimestamp)}</td>
        </tr>
      </table>
      <p style="font-size: 12px; color: #64748b; line-height: 1.6; margin: 16px 0 0;">
        Only the Owner account on sms.twele.co can approve and credit customer refunds.
      </p>
    `.trim(),
  });

  await sendTransactionalEmail({
    to: OWNER_EMAIL,
    toName: 'TweleSMS Owner',
    subject,
    text,
    html,
  });
}

export async function submitRefundRequestAdmin(input: {
  orderSource: 'sms' | 'service';
  orderId: string;
  transactionRef?: string;
  serviceType?: DisputeServiceType;
  customerUserId: string;
  amountNaira: number;
  reason: string;
  notes: string;
  disputeId?: string | null;
  staffAdminId: string;
  staffAdminName: string;
  staffAdminEmail: string;
  staffAdminRole: 'owner' | 'staff';
  ipAddress: string;
}): Promise<RefundRequestRecord> {
  if (!isAdminFirestoreConfigured()) {
    throw new RefundValidationError(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.',
      503
    );
  }

  const trimmedReason = String(input.reason || '').trim();
  if (!isValidRefundReason(trimmedReason)) {
    throw new RefundValidationError(
      'Please select a valid refund reason from the approved list.',
      400
    );
  }

  if (trimmedReason === 'Manual Owner Override' && input.staffAdminRole !== 'owner') {
    throw new RefundValidationError(
      'Staff cannot select "Manual Owner Override". Choose a verified customer issue reason.',
      403
    );
  }

  const cleanNotes = String(input.notes || '').trim().slice(0, 500);
  if (cleanNotes.length < 3) {
    throw new RefundValidationError(
      'Explanation notes are required before submitting a refund request to the Owner.',
      400
    );
  }

  const cleanOrderRef = String(input.orderId || '').trim();
  const cleanCustomerUid = String(input.customerUserId || '').trim();
  if (!cleanOrderRef || !cleanCustomerUid) {
    throw new RefundValidationError('Order reference and customer ID are required.', 400);
  }

  const requestedNaira = Number(input.amountNaira);
  if (!Number.isFinite(requestedNaira) || requestedNaira <= 0) {
    throw new RefundValidationError('Refund amount must be a positive Naira value.', 400);
  }
  const refundKobo = Math.round(requestedNaira * 100);
  if (refundKobo <= 0) {
    throw new RefundValidationError('Refund amount must be greater than ₦0.', 400);
  }

  const db = getAdminDb();
  const userRef = db.collection('users').doc(cleanCustomerUid);
  const orderRef =
    input.orderSource === 'sms'
      ? db.collection('users').doc(cleanCustomerUid).collection('orders').doc(cleanOrderRef)
      : db.collection('serviceOrders').doc(cleanOrderRef);

  const lockKey = crypto
    .createHash('sha256')
    .update(`${input.orderSource}:${cleanCustomerUid}:${cleanOrderRef}`)
    .digest('hex');
  const refundLockRef = db.collection('refund_locks').doc(lockKey);
  const requestLockRef = db.collection('refund_request_locks').doc(lockKey);
  const requestId = generateRefundRequestReference();
  const requestRef = db.collection('refund_requests').doc(requestId);
  const disputeRef = input.disputeId
    ? db.collection('disputes').doc(input.disputeId.trim())
    : null;

  const txResult = await db.runTransaction(async (tx) => {
    const [refundLockSnap, requestLockSnap, orderSnap, userSnap, disputeSnap] = await Promise.all([
      tx.get(refundLockRef),
      tx.get(requestLockRef),
      tx.get(orderRef),
      tx.get(userRef),
      disputeRef ? tx.get(disputeRef) : Promise.resolve(null),
    ]);

    if (refundLockSnap.exists) {
      throw new RefundValidationError('Transaction already refunded', 400);
    }

    if (requestLockSnap.exists) {
      throw new RefundValidationError(
        'A refund request for this order is already pending Owner approval.',
        409
      );
    }

    if (!userSnap.exists) {
      throw new RefundValidationError('Customer account not found.', 404);
    }

    let originalChargedKobo = 0;
    let resolvedTransactionRef = String(input.transactionRef || '').trim() || cleanOrderRef;
    let resolvedServiceType: DisputeServiceType =
      input.serviceType || (input.orderSource === 'sms' ? 'SMS' : 'Airtime');

    if (orderSnap.exists) {
      const orderData = orderSnap.data() || {};
      const currentStatus = String(orderData.status || '').trim().toLowerCase();
      if (currentStatus === 'refunded') {
        throw new RefundValidationError('Transaction already refunded', 400);
      }
      if (currentStatus === 'pending_owner_approval') {
        throw new RefundValidationError(
          'A refund request for this order is already pending Owner approval.',
          409
        );
      }
      if (
        (currentStatus === 'completed' ||
          currentStatus === 'delivered' ||
          currentStatus === 'code_received') &&
        input.staffAdminRole !== 'owner'
      ) {
        throw new RefundValidationError(
          'Completed orders cannot be queued for refund by Staff. Escalate directly to the Owner.',
          403
        );
      }

      if (input.orderSource === 'sms') {
        originalChargedKobo = Math.round(Number(orderData.costCents ?? 0));
        if (typeof orderData.paymentRef === 'string' && orderData.paymentRef.trim()) {
          resolvedTransactionRef = orderData.paymentRef.trim();
        }
      } else {
        originalChargedKobo = Math.round(Number(orderData.costKobo ?? 0));
        const orderOwner = String(orderData.userId || '').trim();
        if (orderOwner && orderOwner !== cleanCustomerUid) {
          throw new RefundValidationError('Order does not belong to the specified customer.', 400);
        }
        if (typeof orderData.providerRef === 'string' && orderData.providerRef.trim()) {
          resolvedTransactionRef = orderData.providerRef.trim();
        }
      }
    } else if (disputeSnap?.exists) {
      const disputeData = disputeSnap.data() || {};
      if (
        String(disputeData.status || '') === 'Resolved - Refunded' ||
        Boolean(disputeData.refundId)
      ) {
        throw new RefundValidationError('Transaction already refunded', 400);
      }
      if (String(disputeData.status || '') === 'Pending Owner Approval') {
        throw new RefundValidationError(
          'A refund request for this dispute is already pending Owner approval.',
          409
        );
      }
      originalChargedKobo = Math.round(
        Number(
          disputeData.amountKobo ?? Math.round((Number(disputeData.amountNaira ?? 0) || 0) * 100)
        )
      );
      if (typeof disputeData.providerOrderId === 'string' && disputeData.providerOrderId.trim()) {
        resolvedTransactionRef = disputeData.providerOrderId.trim();
      }
      if (typeof disputeData.serviceType === 'string' && disputeData.serviceType.trim()) {
        resolvedServiceType = disputeData.serviceType.trim() as DisputeServiceType;
      }
    } else {
      throw new RefundValidationError('Original order transaction not found.', 404);
    }

    if (originalChargedKobo <= 0) {
      throw new RefundValidationError(
        'Original transaction amount is invalid and cannot be refunded.',
        400
      );
    }

    if (refundKobo > originalChargedKobo) {
      throw new RefundValidationError(
        `Refund amount (₦${(refundKobo / 100).toLocaleString('en-NG')}) cannot exceed the original charged amount (₦${(originalChargedKobo / 100).toLocaleString('en-NG')}).`,
        400
      );
    }

    const userData = userSnap.data() || {};
    const customerEmail = String(userData.email || '').trim().toLowerCase();
    const maskedEmail = maskCustomerEmail(customerEmail);
    const exactAmountNaira = Number((refundKobo / 100).toFixed(2));

    // ZERO wallet credit moves here — create pending approval request only!
    tx.set(requestRef, {
      id: requestId,
      orderId: cleanOrderRef,
      orderSource: input.orderSource,
      transactionRef: resolvedTransactionRef,
      serviceType: resolvedServiceType,
      disputeId: input.disputeId || null,
      customerUserId: cleanCustomerUid,
      customerEmail,
      maskedCustomerEmail: maskedEmail,
      amountNaira: exactAmountNaira,
      amountKobo: refundKobo,
      originalOrderAmountKobo: originalChargedKobo,
      reason: trimmedReason,
      notes: cleanNotes,
      status: 'Pending Owner Approval' as RefundRequestStatus,
      requestedByUid: input.staffAdminId,
      requestedByName: input.staffAdminName.slice(0, 100),
      requestedByEmail: input.staffAdminEmail.slice(0, 160),
      requestedByRole: input.staffAdminRole,
      reviewedByUid: null,
      reviewedByName: null,
      reviewedByEmail: null,
      reviewedAt: null,
      rejectionNote: null,
      refundId: null,
      lockKey,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.set(requestLockRef, {
      requestId,
      orderId: cleanOrderRef,
      orderSource: input.orderSource,
      customerUserId: cleanCustomerUid,
      createdAt: FieldValue.serverTimestamp(),
    });

    if (orderSnap.exists) {
      tx.update(orderRef, {
        status: 'pending_owner_approval',
        pendingRefundRequestId: requestId,
        refundRequestReason: trimmedReason,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    if (disputeRef && disputeSnap?.exists) {
      tx.update(disputeRef, {
        status: 'Pending Owner Approval',
        pendingRefundRequestId: requestId,
        resolutionReason: trimmedReason,
        resolutionNote: `Refund request ${requestId} (₦${exactAmountNaira.toLocaleString('en-NG')}) submitted for Owner approval: ${cleanNotes}`,
        handledByUid: input.staffAdminId,
        handledByName: input.staffAdminName.slice(0, 100),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    return {
      customerEmail,
      maskedEmail,
      exactAmountNaira,
      originalChargedKobo,
      resolvedTransactionRef,
      resolvedServiceType,
    };
  });

  const nowIso = new Date().toISOString();
  const record: RefundRequestRecord = {
    id: requestId,
    orderId: cleanOrderRef,
    orderSource: input.orderSource,
    transactionRef: txResult.resolvedTransactionRef,
    serviceType: txResult.resolvedServiceType,
    disputeId: input.disputeId || null,
    customerUserId: cleanCustomerUid,
    customerEmail: txResult.customerEmail,
    maskedCustomerEmail: txResult.maskedEmail,
    amountNaira: txResult.exactAmountNaira,
    amountKobo: refundKobo,
    originalOrderAmountKobo: txResult.originalChargedKobo,
    reason: trimmedReason,
    notes: cleanNotes,
    status: 'Pending Owner Approval',
    requestedByUid: input.staffAdminId,
    requestedByName: input.staffAdminName.slice(0, 100),
    requestedByEmail: input.staffAdminEmail.slice(0, 160),
    requestedByRole: input.staffAdminRole,
    reviewedByUid: null,
    reviewedByName: null,
    reviewedByEmail: null,
    reviewedAt: null,
    rejectionNote: null,
    refundId: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // Log immutable staff action without duplicate generic alert, then send dedicated Owner approval email
  await recordSensitiveStaffActivity({
    action: 'Refund Request Submitted (Pending Owner Approval)',
    staffId: input.staffAdminId,
    staffName: input.staffAdminName,
    staffEmail: input.staffAdminEmail,
    staffRole: input.staffAdminRole,
    targetUser: `${txResult.customerEmail || txResult.maskedEmail} (${cleanCustomerUid})`,
    transactionRef: `${cleanOrderRef} / ${requestId}`,
    amountNaira: txResult.exactAmountNaira,
    reason: `${trimmedReason} — ${cleanNotes}`,
    ipAddress: input.ipAddress,
    notifyOwner: false,
  });

  void sendOwnerRefundApprovalRequestEmail({
    requestId,
    staffName: input.staffAdminName,
    staffEmail: input.staffAdminEmail,
    customerEmail: txResult.customerEmail || txResult.maskedEmail,
    orderRef: cleanOrderRef,
    serviceType: txResult.resolvedServiceType,
    amountNaira: txResult.exactAmountNaira,
    reason: trimmedReason,
    notes: cleanNotes,
  }).catch((err) => {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('[OpsSecurity] Owner refund approval email alert failed:', msg);
  });

  return record;
}

export async function listRefundRequestsOwnerOnly(): Promise<RefundRequestRecord[]> {
  if (!isAdminFirestoreConfigured()) {
    return [];
  }

  const db = getAdminDb();
  const snap = await db
    .collection('refund_requests')
    .orderBy('createdAt', 'desc')
    .limit(200)
    .get()
    .catch(() => db.collection('refund_requests').limit(200).get());

  return snap.docs
    .map((docSnap) => {
      const d = docSnap.data() || {};
      const statusRaw = String(d.status || 'Pending Owner Approval');
      const status: RefundRequestStatus =
        statusRaw === 'Refunded' || statusRaw === 'Rejected by Owner'
          ? statusRaw
          : 'Pending Owner Approval';
      const customerEmail = String(d.customerEmail || '');
      return {
        id: String(d.id || docSnap.id),
        orderId: String(d.orderId || ''),
        orderSource: d.orderSource === 'service' ? ('service' as const) : ('sms' as const),
        transactionRef: String(d.transactionRef || d.orderId || ''),
        serviceType: (String(d.serviceType || 'SMS') as DisputeServiceType) || 'SMS',
        disputeId: typeof d.disputeId === 'string' && d.disputeId.trim() ? d.disputeId.trim() : null,
        customerUserId: String(d.customerUserId || ''),
        customerEmail,
        maskedCustomerEmail: String(d.maskedCustomerEmail || maskCustomerEmail(customerEmail)),
        amountNaira: Number(d.amountNaira ?? 0) || 0,
        amountKobo: Number(d.amountKobo ?? 0) || 0,
        originalOrderAmountKobo: Number(d.originalOrderAmountKobo ?? 0) || 0,
        reason: (isValidRefundReason(d.reason) ? d.reason : 'SMS Not Received / Expired') as RefundReason,
        notes: String(d.notes || ''),
        status,
        requestedByUid: String(d.requestedByUid || ''),
        requestedByName: String(d.requestedByName || 'Staff Member'),
        requestedByEmail: String(d.requestedByEmail || ''),
        requestedByRole: d.requestedByRole === 'owner' ? ('owner' as const) : ('staff' as const),
        reviewedByUid: typeof d.reviewedByUid === 'string' ? d.reviewedByUid : null,
        reviewedByName: typeof d.reviewedByName === 'string' ? d.reviewedByName : null,
        reviewedByEmail: typeof d.reviewedByEmail === 'string' ? d.reviewedByEmail : null,
        reviewedAt: d.reviewedAt ? tsToIso(d.reviewedAt) : null,
        rejectionNote: typeof d.rejectionNote === 'string' ? d.rejectionNote : null,
        refundId: typeof d.refundId === 'string' ? d.refundId : null,
        createdAt: tsToIso(d.createdAt),
        updatedAt: tsToIso(d.updatedAt),
      };
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function approveRefundRequestOwnerOnly(input: {
  requestId: string;
  ownerUid: string;
  ownerName: string;
  ownerEmail: string;
  ipAddress: string;
}): Promise<{
  request: RefundRequestRecord;
  refundAudit: RefundAuditRecord;
  newCustomerBalanceKobo: number;
}> {
  if (!isAdminFirestoreConfigured()) {
    throw new RefundValidationError(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.',
      503
    );
  }

  const db = getAdminDb();
  const requestRef = db.collection('refund_requests').doc(input.requestId.trim());
  const snap = await requestRef.get();
  if (!snap.exists) {
    throw new RefundValidationError('Refund request not found.', 404);
  }

  const d = snap.data() || {};
  const currentStatus = String(d.status || '');
  if (currentStatus === 'Refunded') {
    throw new RefundValidationError('This refund request has already been approved and credited.', 400);
  }
  if (currentStatus === 'Rejected by Owner') {
    throw new RefundValidationError('This refund request was already rejected by the Owner.', 400);
  }

  const orderSource = d.orderSource === 'service' ? 'service' : 'sms';
  const orderId = String(d.orderId || '');
  const transactionRef = String(d.transactionRef || orderId);
  const customerUserId = String(d.customerUserId || '');
  const amountNaira = Number(d.amountNaira ?? 0);
  const reason = String(d.reason || 'SMS Not Received / Expired');
  const notes = String(d.notes || 'Approved by Owner');
  const disputeId = typeof d.disputeId === 'string' && d.disputeId.trim() ? d.disputeId.trim() : null;

  // Execute the atomic Firestore wallet credit + immutable refund_logs write as Owner
  const refundResult = await issueStrictWalletRefund({
    orderSource,
    originalTransactionRef: orderId,
    transactionRef,
    customerUserId,
    amountNaira,
    reason,
    notes: `[Approved Request ${input.requestId} requested by ${String(d.requestedByEmail || 'staff')}] ${notes}`,
    disputeId,
    staffAdminId: input.ownerUid,
    staffAdminName: input.ownerName,
    staffAdminEmail: input.ownerEmail,
    staffAdminRole: 'owner',
    ipAddress: input.ipAddress,
  });

  // Update refund request status to Refunded & clean up pending request lock
  await requestRef.update({
    status: 'Refunded' as RefundRequestStatus,
    refundId: refundResult.refundAudit.refundId,
    reviewedByUid: input.ownerUid,
    reviewedByName: input.ownerName.slice(0, 100),
    reviewedByEmail: input.ownerEmail.slice(0, 160),
    reviewedAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  const lockKey = typeof d.lockKey === 'string' ? d.lockKey : '';
  if (lockKey) {
    await db.collection('refund_request_locks').doc(lockKey).delete().catch(() => {});
  }

  const nowIso = new Date().toISOString();
  const customerEmail = String(d.customerEmail || refundResult.refundAudit.customerEmail || '');
  const updatedRequest: RefundRequestRecord = {
    id: input.requestId,
    orderId,
    orderSource,
    transactionRef,
    serviceType: (String(d.serviceType || 'SMS') as DisputeServiceType) || 'SMS',
    disputeId,
    customerUserId,
    customerEmail,
    maskedCustomerEmail: String(d.maskedCustomerEmail || maskCustomerEmail(customerEmail)),
    amountNaira,
    amountKobo: Number(d.amountKobo ?? Math.round(amountNaira * 100)) || 0,
    originalOrderAmountKobo: Number(d.originalOrderAmountKobo ?? 0) || 0,
    reason: (isValidRefundReason(reason) ? reason : 'SMS Not Received / Expired') as RefundReason,
    notes,
    status: 'Refunded',
    requestedByUid: String(d.requestedByUid || ''),
    requestedByName: String(d.requestedByName || 'Staff Member'),
    requestedByEmail: String(d.requestedByEmail || ''),
    requestedByRole: d.requestedByRole === 'owner' ? 'owner' : 'staff',
    reviewedByUid: input.ownerUid,
    reviewedByName: input.ownerName,
    reviewedByEmail: input.ownerEmail,
    reviewedAt: nowIso,
    rejectionNote: null,
    refundId: refundResult.refundAudit.refundId,
    createdAt: tsToIso(d.createdAt),
    updatedAt: nowIso,
  };

  return {
    request: updatedRequest,
    refundAudit: refundResult.refundAudit,
    newCustomerBalanceKobo: refundResult.newCustomerBalanceKobo,
  };
}

export async function rejectRefundRequestOwnerOnly(input: {
  requestId: string;
  rejectionNote?: string;
  ownerUid: string;
  ownerName: string;
  ownerEmail: string;
  ipAddress: string;
}): Promise<RefundRequestRecord> {
  if (!isAdminFirestoreConfigured()) {
    throw new RefundValidationError(
      'Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT) are not configured on the server.',
      503
    );
  }

  const cleanRejectionNote =
    String(input.rejectionNote || '').trim().slice(0, 400) ||
    'Refund request declined by Owner after verification.';

  const db = getAdminDb();
  const requestRef = db.collection('refund_requests').doc(input.requestId.trim());

  const txResult = await db.runTransaction(async (tx) => {
    const snap = await tx.get(requestRef);
    if (!snap.exists) {
      throw new RefundValidationError('Refund request not found.', 404);
    }
    const d = snap.data() || {};
    const currentStatus = String(d.status || '');
    if (currentStatus === 'Refunded') {
      throw new RefundValidationError('Cannot reject a refund that was already approved and credited.', 400);
    }
    if (currentStatus === 'Rejected by Owner') {
      throw new RefundValidationError('This refund request has already been rejected.', 400);
    }

    const orderSource = d.orderSource === 'service' ? ('service' as const) : ('sms' as const);
    const orderId = String(d.orderId || '');
    const customerUserId = String(d.customerUserId || '');
    const disputeId = typeof d.disputeId === 'string' && d.disputeId.trim() ? d.disputeId.trim() : null;
    const lockKey = typeof d.lockKey === 'string' ? d.lockKey : '';

    const orderRef =
      orderId && customerUserId
        ? orderSource === 'sms'
          ? db.collection('users').doc(customerUserId).collection('orders').doc(orderId)
          : db.collection('serviceOrders').doc(orderId)
        : null;
    const disputeRef = disputeId ? db.collection('disputes').doc(disputeId) : null;

    const [orderSnap, disputeSnap] = await Promise.all([
      orderRef ? tx.get(orderRef) : Promise.resolve(null),
      disputeRef ? tx.get(disputeRef) : Promise.resolve(null),
    ]);

    // ZERO money moves — cancel request & update status to Rejected by Owner
    tx.update(requestRef, {
      status: 'Rejected by Owner' as RefundRequestStatus,
      rejectionNote: cleanRejectionNote,
      reviewedByUid: input.ownerUid,
      reviewedByName: input.ownerName.slice(0, 100),
      reviewedByEmail: input.ownerEmail.slice(0, 160),
      reviewedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    if (lockKey) {
      tx.delete(db.collection('refund_request_locks').doc(lockKey));
    }

    if (orderRef && orderSnap?.exists) {
      tx.update(orderRef, {
        status: 'rejected_by_owner',
        refundRequestRejectedNote: cleanRejectionNote,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    if (disputeRef && disputeSnap?.exists) {
      tx.update(disputeRef, {
        status: 'Rejected by Owner',
        rejectionReason: cleanRejectionNote,
        handledByUid: input.ownerUid,
        handledByName: input.ownerName.slice(0, 100),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    return { d, orderSource, orderId, customerUserId, disputeId };
  });

  const d = txResult.d;
  const nowIso = new Date().toISOString();
  const customerEmail = String(d.customerEmail || '');
  const amountNaira = Number(d.amountNaira ?? 0) || 0;

  await recordSensitiveStaffActivity({
    action: 'Refund Request Rejected by Owner',
    staffId: input.ownerUid,
    staffName: input.ownerName,
    staffEmail: input.ownerEmail,
    staffRole: 'owner',
    targetUser: `${customerEmail || maskCustomerEmail(customerEmail)} (${txResult.customerUserId})`,
    transactionRef: `${txResult.orderId} / ${input.requestId}`,
    amountNaira,
    reason: cleanRejectionNote,
    ipAddress: input.ipAddress,
    notifyOwner: false,
  });

  return {
    id: input.requestId,
    orderId: txResult.orderId,
    orderSource: txResult.orderSource,
    transactionRef: String(d.transactionRef || txResult.orderId),
    serviceType: (String(d.serviceType || 'SMS') as DisputeServiceType) || 'SMS',
    disputeId: txResult.disputeId,
    customerUserId: txResult.customerUserId,
    customerEmail,
    maskedCustomerEmail: String(d.maskedCustomerEmail || maskCustomerEmail(customerEmail)),
    amountNaira,
    amountKobo: Number(d.amountKobo ?? Math.round(amountNaira * 100)) || 0,
    originalOrderAmountKobo: Number(d.originalOrderAmountKobo ?? 0) || 0,
    reason: (isValidRefundReason(d.reason) ? d.reason : 'SMS Not Received / Expired') as RefundReason,
    notes: String(d.notes || ''),
    status: 'Rejected by Owner',
    requestedByUid: String(d.requestedByUid || ''),
    requestedByName: String(d.requestedByName || 'Staff Member'),
    requestedByEmail: String(d.requestedByEmail || ''),
    requestedByRole: d.requestedByRole === 'owner' ? 'owner' : 'staff',
    reviewedByUid: input.ownerUid,
    reviewedByName: input.ownerName,
    reviewedByEmail: input.ownerEmail,
    reviewedAt: nowIso,
    rejectionNote: cleanRejectionNote,
    refundId: null,
    createdAt: tsToIso(d.createdAt),
    updatedAt: nowIso,
  };
}
