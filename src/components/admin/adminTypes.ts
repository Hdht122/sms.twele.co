import { auth } from '../../firebase';
import type {
  AdminRecord,
  OrderRecord,
  PlatformSettings,
  StaffInvite,
  SupportTicket,
  UserProfile,
} from '../../types';

export type AdminSection =
  | 'dashboard'
  | 'profit'
  | 'approvals'
  | 'orders'
  | 'payments'
  | 'tickets'
  | 'users'
  | 'disputes'
  | 'pricing'
  | 'staff'
  | 'providers'
  | 'staff-activity'
  | 'login-settings'
  | 'logs';

export type DateRangeKey = 'today' | '7d' | '30d' | 'all';
export type TicketFilter = 'all' | 'open' | 'complaint' | 'wholesale' | 'resolved';
export type OrderFilter = 'all' | 'active' | 'completed' | 'pending_owner_approval' | 'refunded';
export type PaymentFilter = 'all' | 'paystack' | 'monnify' | 'nowpayments';
export type UserSortMode = 'newest' | 'wallet';

export const PRIMARY_REFUND_REASONS = [
  'SMS Not Received / Expired',
  'VTU Failed / Unfulfilled',
  'Duplicate Charge',
  'Manual Owner Override',
] as const;

export type ProviderHealthStatus = 'operational' | 'degraded' | 'down';

export interface ProviderHealthEntry {
  provider: 'smspool' | 'clubkonnect' | 'esim_access' | 'smm_gateway';
  label: string;
  configured: boolean;
  status: ProviderHealthStatus;
  latencyMs: number | null;
  balanceFormatted: string | null;
  consecutiveFailures: number;
  lastChecked: string | null;
  lastCheckedAt: string | null;
  lastError: string | null;
  portalUrl?: string | null;
}

export interface ProviderLowFundsAlert {
  id: string;
  provider: 'smspool' | 'clubkonnect' | 'esim_access' | 'smm_gateway';
  label: string;
  serviceName: string;
  errorMessage: string;
  balanceFormatted: string | null;
  occurrences: number;
  firstDetectedAt: string;
  lastDetectedAt: string;
  emailSent: boolean;
}

export type DisputeStatus =
  | 'Open'
  | 'Under Investigation'
  | 'Pending Owner Approval'
  | 'Resolved'
  | 'Resolved - Refunded'
  | 'Rejected by Owner'
  | 'Rejected';

export type DisputeFilter =
  | 'all'
  | 'pending'
  | 'investigating'
  | 'awaiting-owner'
  | 'resolved'
  | 'refunded'
  | 'rejected';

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
  reason: string;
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

export interface DisputeRecord {
  id: string;
  customerUserId: string;
  customerEmail: string;
  customerWalletKobo?: number;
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

export interface RefundAuditRecord {
  refundId: string;
  transactionRef: string;
  originalTransactionRef: string;
  orderId: string;
  customerUid: string;
  customerUserId: string;
  customerEmail: string;
  maskedCustomerEmail: string;
  amountRefunded: number;
  amount: number;
  amountKobo: number;
  reason: string;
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
  amount: number | null;
  reason: string;
  ipAddress: string;
  timestamp: string;
}

export interface SmsGatewayStatus {
  configured: boolean;
  provider: string;
}

export interface SmsBalanceInfo {
  available: boolean;
  provider: string;
  balance: number | null;
  currency: string;
  formatted: string;
}

export interface GatewayStatusSummary {
  sms: { configured: boolean; provider: string };
  paystack: boolean;
  monnify: boolean;
  crypto: boolean;
  clubkonnect: boolean;
  reloadly: boolean;
  emailOtp: boolean;
}

export interface AdminStatsSnapshot {
  totalUsers: number;
  totalWalletKobo: number;
  totalRevenueKobo: number;
  totalOrders: number;
  activeOrders: number;
  completedOrders: number;
  refundedOrders: number;
  dailyVolume: number;
  activeNumbers: number;
  staffCount: number;
  totalTickets: number;
  openTickets: number;
  wholesaleTickets: number;
}

export interface DirectoryEntry {
  uid: string;
  displayName: string;
  username: string;
  email: string;
}

export interface AdminPaymentRecord {
  id: string;
  reference: string;
  userId: string;
  email: string;
  provider: 'paystack' | 'paystack_ghana_momo' | 'monnify' | 'nowpayments';
  providerLabel: string;
  amountNaira: number;
  amountKobo: number;
  currency: string;
  status: string;
  createdAt: string;
}

export interface AdminActionLogRecord {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorRole: 'owner' | 'staff';
  action: string;
  target: string;
  details: string;
  createdAt: string;
}

export interface AdminServiceOrderRecord {
  id: string;
  orderId: string;
  userId: string;
  provider: 'clubkonnect' | 'reloadly' | string;
  serviceKind: 'airtime-bills' | 'game-topup' | 'gift-card' | string;
  category: 'airtime' | 'data' | 'bills' | 'other';
  title: string;
  targetLabel: string;
  costKobo: number;
  status: 'processing' | 'completed' | 'failed' | 'refunded';
  createdAt: string;
}

export interface OwnerProfitLedgerEntry {
  id: string;
  orderReferenceId: string;
  serviceName: string;
  serviceType: 'sms' | 'vtu' | 'service';
  countryCode: string;
  countryFlag: string;
  customerPaidKobo: number;
  providerCostKobo: number;
  netProfitKobo: number;
  recordedAt: string;
  provider: string;
}

export interface PaystackBankOption {
  name: string;
  code: string;
  slug: string;
  type?: string;
}

export type OwnerPayoutStatus =
  | 'pending'
  | 'successful'
  | 'failed'
  | 'reversed'
  | 'recorded'
  | 'completed';

export interface OwnerPayoutRequestRecord {
  id: string;
  reference: string;
  amountKobo: number;
  amountNgn: number;
  feeKobo?: number;
  bankName: string;
  bankCode?: string;
  accountNumber: string;
  accountName: string;
  note: string;
  status: OwnerPayoutStatus;
  provider?: 'paystack' | 'manual';
  transferCode?: string;
  recipientCode?: string;
  failureReason?: string | null;
  requestedByUid: string;
  requestedByEmail: string;
  createdAt: string;
  completedAt?: string | null;
}

export interface OwnerProfitDashboardResponse {
  ok?: boolean;
  summary: {
    todayProfitKobo: number;
    weekProfitKobo: number;
    allTimeProfitKobo: number;
    totalSuccessfulOrders: number;
    totalPayoutsKobo: number;
    availableProfitBalanceKobo: number;
  };
  ledger: OwnerProfitLedgerEntry[];
  payoutRequests: OwnerPayoutRequestRecord[];
  incomingPayments: {
    totalCreditedKobo: number;
    todayCreditedKobo: number;
    paystackKobo: number;
    monnifyKobo: number;
    nowpaymentsKobo: number;
    recent: Array<{
      id: string;
      reference: string;
      email: string;
      providerLabel: string;
      amountKobo: number;
      createdAt: string;
    }>;
  };
  providerBalances: {
    smspool: SmsBalanceInfo | null;
    clubkonnect: {
      configured: boolean;
      available: boolean;
      balance: number | null;
      formatted: string;
    };
    esimaccess?: {
      configured: boolean;
      available: boolean;
      balance: number | null;
      formatted: string;
    };
  };
}

export interface AdminOverviewResponse {
  ok?: boolean;
  error?: string;
  role?: 'owner' | 'staff';
  stats?: AdminStatsSnapshot;
  users?: UserProfile[];
  userDirectory?: Record<string, DirectoryEntry>;
  orders?: OrderRecord[];
  serviceOrders?: AdminServiceOrderRecord[];
  tickets?: SupportTicket[];
  admins?: AdminRecord[];
  staffInvites?: StaffInvite[];
  platformSettings?: PlatformSettings | null;
  smsStatus?: SmsGatewayStatus | null;
  smsBalance?: SmsBalanceInfo | null;
  gatewayStatus?: GatewayStatusSummary | null;
  payments?: AdminPaymentRecord[];
  actionLogs?: AdminActionLogRecord[];
  verifiedStaffUids?: string[];
}

export function formatProviderLabel(provider?: string | null): string {
  const key = (provider || '').trim().toLowerCase();
  if (key === 'smspool' || key === 'sms-pool') return 'SMSPool';
  if (key === 'esimaccess' || key === 'esim-access') return 'eSIM Access';
  if (key === '5sim') return '5sim';
  if (key === 'sms-activate' || key === 'smsactivate') return 'SMS-Activate';
  if (key === 'daisysms' || key === 'daisy') return 'DaisySMS';
  return 'SMSPool';
}

export function buildInviteUrl(token: string, email: string): string {
  const configuredOrigin =
    typeof import.meta.env.VITE_PUBLIC_APP_URL === 'string'
      ? import.meta.env.VITE_PUBLIC_APP_URL.trim().replace(/\/+$/, '')
      : '';
  const origin =
    configuredOrigin && configuredOrigin.startsWith('https://')
      ? configuredOrigin
      : typeof window !== 'undefined'
        ? window.location.origin
        : 'https://sms.twele.co';
  return `${origin}/?staff_invite=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}`;
}

export function sanitizeAdminError(raw: unknown, fallback: string): string {
  const message =
    typeof raw === 'string'
      ? raw.trim()
      : raw instanceof Error
        ? raw.message.trim()
        : '';

  if (!message) return fallback;

  if (
    message.startsWith('{') ||
    message.includes('"authInfo"') ||
    message.includes('"operationType"')
  ) {
    return 'Unable to reach the admin database right now. Please tap Retry.';
  }
  if (/missing or insufficient permissions|permission-denied/i.test(message)) {
    return 'Admin permissions check failed. Please refresh your session or tap Retry.';
  }
  if (/failed to fetch|networkerror|load failed/i.test(message)) {
    return 'Could not connect to Twele servers. Check your connection and tap Retry.';
  }
  if (/FIREBASE_SERVICE_ACCOUNT/i.test(message)) {
    return 'Unable to reach the admin database right now. Please tap Retry.';
  }
  return message.length > 180 ? `${message.slice(0, 177)}...` : message;
}

export async function adminApiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Your admin session has expired. Please sign in again.');
  }

  const runRequest = async (forceRefresh: boolean) => {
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

  let { res, data } = await runRequest(false);
  if (res.status === 401 && data?.code !== 'SESSION_IDLE_TIMEOUT') {
    try {
      ({ res, data } = await runRequest(true));
    } catch {
      // Keep original response if token refresh fails
    }
  }

  if (!res.ok) {
    throw new Error(
      sanitizeAdminError(
        data?.error,
        res.status === 401 || res.status === 403
          ? 'Your admin session needs to be verified again.'
          : 'Unable to complete this admin request right now.'
      )
    );
  }
  return data;
}

export function isWithinDateRange(isoDate: string, range: DateRangeKey): boolean {
  if (range === 'all') return true;
  const ms = new Date(isoDate).getTime();
  if (!Number.isFinite(ms)) return true;
  const now = Date.now();
  if (range === 'today') return now - ms <= 24 * 60 * 60 * 1000;
  if (range === '7d') return now - ms <= 7 * 24 * 60 * 60 * 1000;
  return now - ms <= 30 * 24 * 60 * 60 * 1000;
}

export function isOtpDisputeTicket(ticket: SupportTicket): boolean {
  if (ticket.ticketType === 'wholesale') return false;
  const haystack = `${ticket.category} ${ticket.subject} ${ticket.message}`.toLowerCase();
  return (
    Boolean(ticket.orderReference) ||
    /otp|code|refund|number|sms|missing|dispute|didn't receive|not received/.test(haystack)
  );
}
