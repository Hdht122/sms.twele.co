import { useState, type FormEvent } from 'react';
import {
  Activity,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  CreditCard,
  KeyRound,
  Link2,
  Mail,
  MessageSquareReply,
  Phone,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Server,
  Settings,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Ticket,
  Trash2,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { calculateTieredNairaPrice, formatNaira } from '../../lib/catalog';
import { BOOTSTRAP_ADMIN_EMAIL } from '../../services/firestoreService';
import type {
  AdminRecord,
  OrderRecord,
  PlatformSettings,
  StaffInvite,
  SupportTicket,
  UserProfile,
} from '../../types';
import { BiometricPasskeyCard } from '../BiometricPasskeyCard';
import { DisputesDeskSection } from './DisputesDeskSection';
import { OwnerActivityLogSection } from './OwnerActivityLogSection';
import { PendingApprovalsSection } from './PendingApprovalsSection';
import {
  PRIMARY_REFUND_REASONS,
  buildInviteUrl,
  formatProviderLabel,
  type AdminActionLogRecord,
  type AdminPaymentRecord,
  type AdminSection,
  type DirectoryEntry,
  type DisputeRecord,
  type DisputeServiceType,
  type GatewayStatusSummary,
  type OrderFilter,
  type PaymentFilter,
  type ProviderHealthEntry,
  type RefundAuditRecord,
  type RefundRequestRecord,
  type SmsBalanceInfo,
  type SmsGatewayStatus,
  type StaffActivityLogRecord,
  type TicketFilter,
  type UserSortMode,
} from './adminTypes';

export interface AdminWorkspaceViewsProps {
  activeSection: Exclude<AdminSection, 'dashboard' | 'profit'>;
  isOwner: boolean;
  isLoading: boolean;
  currentAdminUid: string;
  currentAdminEmail: string;
  currentAdminName?: string;
  users: UserProfile[];
  usersById: Map<string, DirectoryEntry>;
  orders: OrderRecord[];
  tickets: SupportTicket[];
  disputeTickets: SupportTicket[];
  disputeOrders: OrderRecord[];
  payments: AdminPaymentRecord[];
  actionLogs: AdminActionLogRecord[];
  staffRecords: AdminRecord[];
  staffInvites: StaffInvite[];
  pendingInvites: StaffInvite[];
  platformSettings: PlatformSettings;
  smsStatus: SmsGatewayStatus | null;
  smsBalance: SmsBalanceInfo | null;
  gatewayStatus: GatewayStatusSummary | null;

  // Orders state
  orderFilter: OrderFilter;
  setOrderFilter: (v: OrderFilter) => void;
  orderSearch: string;
  setOrderSearch: (v: string) => void;
  orderOwnerFilter: string | null;
  setOrderOwnerFilter: (v: string | null) => void;
  filteredOrders: OrderRecord[];
  resolvingOrderId: string | null;
  onResolveOrder: (ord: OrderRecord) => Promise<void>;

  // Payments state
  paymentFilter: PaymentFilter;
  setPaymentFilter: (v: PaymentFilter) => void;
  paymentSearch: string;
  setPaymentSearch: (v: string) => void;
  filteredPayments: AdminPaymentRecord[];

  // Tickets state
  ticketFilter: TicketFilter;
  setTicketFilter: (v: TicketFilter) => void;
  ticketOwnerFilter: string | null;
  setTicketOwnerFilter: (v: string | null) => void;
  filteredTickets: SupportTicket[];
  openTicketsCount: number;
  replyDrafts: Record<string, string>;
  setReplyDrafts: (updater: (prev: Record<string, string>) => Record<string, string>) => void;
  statusDrafts: Record<string, SupportTicket['status']>;
  setStatusDrafts: (
    updater: (prev: Record<string, SupportTicket['status']>) => Record<string, SupportTicket['status']>
  ) => void;
  savingTicketId: string | null;
  onSaveTicket: (ticket: SupportTicket) => Promise<void>;

  // Users state
  userSearch: string;
  setUserSearch: (v: string) => void;
  userSort: UserSortMode;
  setUserSort: (v: UserSortMode) => void;
  filteredUsers: UserProfile[];
  orderCountByUser: Map<string, number>;
  ticketCountByUser: Map<string, number>;
  staffUidSet: Set<string>;
  onJumpToUser: (target: DirectoryEntry | undefined) => void;
  onJumpToUserOrders: (uid: string) => void;
  onJumpToUserTickets: (uid: string) => void;

  // Pricing & Provider form state
  exchangeRateNgn: string;
  setExchangeRateNgn: (v: string) => void;
  markupNgn: string;
  setMarkupNgn: (v: string) => void;
  airtimeMarkupPercent: string;
  setAirtimeMarkupPercent: (v: string) => void;
  dataMarkupNgn: string;
  setDataMarkupNgn: (v: string) => void;
  billsFeeNgn: string;
  setBillsFeeNgn: (v: string) => void;
  socialMarkupPercent: string;
  setSocialMarkupPercent: (v: string) => void;
  bankName: PlatformSettings['bankName'];
  setBankName: (v: PlatformSettings['bankName']) => void;
  smsProvider: PlatformSettings['smsProvider'];
  setSmsProvider: (v: PlatformSettings['smsProvider']) => void;
  isSavingPricing: boolean;
  pricingSavedAt: string | null;
  onSavePricingForm: (e: FormEvent) => Promise<void>;
  onSaveProviderOnly: () => Promise<void>;
  onOpenOwnerTotpSetup?: () => void;

  // Staff state
  inviteEmail: string;
  setInviteEmail: (v: string) => void;
  isCreatingInvite: boolean;
  latestInvite: StaffInvite | null;
  copiedToken: string | null;
  busyUid: string | null;
  onCreateInvite: (e: FormEvent) => Promise<void>;
  onCopyInviteLink: (invite: StaffInvite) => void;
  onRevokeInvite: (invite: StaffInvite) => Promise<void>;
  onRemoveStaffRecord: (record: AdminRecord) => Promise<void>;

  // Disputes Desk & Strict Refund state
  disputes: DisputeRecord[];
  busyDisputeId: string | null;
  onRefreshDisputes: () => Promise<void>;
  onCheckProviderStatus: (dispute: DisputeRecord) => Promise<void>;
  onIssueDisputeRefund: (input: {
    dispute: DisputeRecord;
    amountNaira: number;
    reason: string;
    notes: string;
  }) => Promise<boolean>;
  onResolveDispute: (input: {
    disputeId: string;
    resolutionReason: string;
    resolutionNote: string;
  }) => Promise<boolean>;
  onRejectDispute: (input: {
    disputeId: string;
    rejectionReason: string;
  }) => Promise<boolean>;
  onCreateDispute: (input: {
    customerUserId: string;
    customerEmail: string;
    orderId: string;
    orderSource: 'sms' | 'service';
    serviceType: DisputeServiceType;
    amountNaira: number;
    complaint: string;
  }) => Promise<boolean>;
  onIssueOrderRefund: (input: {
    ord: OrderRecord;
    amountNaira: number;
    reason: string;
    notes: string;
  }) => Promise<boolean>;

  // Live Provider Health Monitor
  providerHealth: ProviderHealthEntry[];
  isCheckingHealth: boolean;
  onRunHealthCheck: () => Promise<void>;

  // Owner-Only Pending Refund Approvals
  refundRequests: RefundRequestRecord[];
  isLoadingRefundRequests: boolean;
  busyRefundRequestId: string | null;
  onRefreshRefundRequests: () => Promise<void>;
  onApproveRefundRequest: (request: RefundRequestRecord) => Promise<boolean>;
  onRejectRefundRequest: (request: RefundRequestRecord, rejectionNote: string) => Promise<boolean>;

  // Owner-Only Immutable Staff Activity Log & Refund Logs
  staffActivityLogs: StaffActivityLogRecord[];
  refundAudits: RefundAuditRecord[];
  isLoadingStaffActivity: boolean;
  onRefreshStaffActivity: () => Promise<void>;

  // Staff verification state for Action Log
  verifiedStaffUids: string[];
  onOpenStaffVerifyModal: () => void;

  // Common helpers
  onBackToDashboard: () => void;
  onCopyText: (text: string, label: string) => void;
  onToast: (msg: string) => void;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Recent';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function SectionTopBar({
  title,
  subtitle,
  onBack,
  rightSlot,
}: {
  title: string;
  subtitle?: string;
  onBack: () => void;
  rightSlot?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to dashboard"
          className="w-9 h-9 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer shadow-2xs transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-extrabold text-[#1E1B4B] tracking-tight truncate">
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs text-slate-500 font-medium truncate">{subtitle}</p>
          )}
        </div>
      </div>
      {rightSlot}
    </div>
  );
}

export function AdminWorkspaceViews(props: AdminWorkspaceViewsProps) {
  const {
    activeSection,
    isOwner,
    isLoading,
    currentAdminUid,
    currentAdminEmail,
    currentAdminName,
    usersById,
    orders,
    tickets,
    disputeTickets,
    disputeOrders,
    payments,
    actionLogs,
    staffRecords,
    pendingInvites,
    platformSettings,
    smsStatus,
    smsBalance,
    gatewayStatus,
    orderFilter,
    setOrderFilter,
    orderSearch,
    setOrderSearch,
    orderOwnerFilter,
    setOrderOwnerFilter,
    filteredOrders,
    resolvingOrderId,
    onResolveOrder,
    paymentFilter,
    setPaymentFilter,
    paymentSearch,
    setPaymentSearch,
    filteredPayments,
    ticketFilter,
    setTicketFilter,
    ticketOwnerFilter,
    setTicketOwnerFilter,
    filteredTickets,
    openTicketsCount,
    replyDrafts,
    setReplyDrafts,
    statusDrafts,
    setStatusDrafts,
    savingTicketId,
    onSaveTicket,
    userSearch,
    setUserSearch,
    userSort,
    setUserSort,
    filteredUsers,
    orderCountByUser,
    ticketCountByUser,
    staffUidSet,
    onJumpToUser,
    onJumpToUserOrders,
    onJumpToUserTickets,
    exchangeRateNgn,
    setExchangeRateNgn,
    markupNgn,
    setMarkupNgn,
    airtimeMarkupPercent,
    setAirtimeMarkupPercent,
    dataMarkupNgn,
    setDataMarkupNgn,
    billsFeeNgn,
    setBillsFeeNgn,
    socialMarkupPercent,
    setSocialMarkupPercent,
    bankName,
    setBankName,
    smsProvider,
    setSmsProvider,
    isSavingPricing,
    pricingSavedAt,
    onSavePricingForm,
    onSaveProviderOnly,
    onOpenOwnerTotpSetup,
    inviteEmail,
    setInviteEmail,
    isCreatingInvite,
    latestInvite,
    copiedToken,
    busyUid,
    onCreateInvite,
    onCopyInviteLink,
    onRevokeInvite,
    onRemoveStaffRecord,
    disputes,
    busyDisputeId,
    onRefreshDisputes,
    onCheckProviderStatus,
    onIssueDisputeRefund,
    onResolveDispute,
    onRejectDispute,
    onCreateDispute,
    onIssueOrderRefund,
    providerHealth,
    isCheckingHealth,
    onRunHealthCheck,
    staffActivityLogs,
    refundAudits,
    isLoadingStaffActivity,
    onRefreshStaffActivity,
    refundRequests,
    isLoadingRefundRequests,
    busyRefundRequestId,
    onRefreshRefundRequests,
    onApproveRefundRequest,
    onRejectRefundRequest,
    onBackToDashboard,
    onCopyText,
    onToast,
    verifiedStaffUids,
    onOpenStaffVerifyModal,
  } = props;

  // Inline strict refund panel state for SMS Orders
  const [refundingOrderId, setRefundingOrderId] = useState<string | null>(null);
  const [orderRefundAmount, setOrderRefundAmount] = useState('');
  const [orderRefundReason, setOrderRefundReason] = useState<string>(PRIMARY_REFUND_REASONS[0]);
  const [orderRefundNotes, setOrderRefundNotes] = useState('');
  const [isSubmittingOrderRefund, setIsSubmittingOrderRefund] = useState(false);

  const filteredTicketOwner = ticketOwnerFilter ? usersById.get(ticketOwnerFilter) : null;
  const filteredOrderOwner = orderOwnerFilter ? usersById.get(orderOwnerFilter) : null;

  const previewRate = Math.max(100, Number(exchangeRateNgn) || 1650);
  const previewAirtimePct = Number.isFinite(Number(airtimeMarkupPercent))
    ? Math.max(-5, Math.min(20, Number(airtimeMarkupPercent)))
    : 0;
  const previewDataMarkup = Math.max(0, Math.round(Number(dataMarkupNgn) || 0));
  const previewBillsFee = Math.max(0, Math.round(Number(billsFeeNgn) || 0));
  const previewSocialPct = Math.max(0, Math.min(500, Math.round(Number(socialMarkupPercent) || 65)));
  const sampleUnder2 = calculateTieredNairaPrice(0.97, previewRate);
  const sample2Plus = calculateTieredNairaPrice(3.0, previewRate);
  const sampleAirtime1000 = Math.max(50, Math.round(1000 * (1 + previewAirtimePct / 100)));
  const sampleData1Gb = 380 + previewDataMarkup;
  const sampleBill5000 = 5000 + previewBillsFee;
  const sampleSocial1kRaw = Math.round(Math.round(1.45 * previewRate) * (1 + previewSocialPct / 100));
  const sampleSocial1k = Math.max(500, Math.ceil(sampleSocial1kRaw / 50) * 50);

  const ADMIN_TICKET_QUICK_TEMPLATES = [
    {
      label: 'Payment Credited',
      text: 'Your payment has been verified and credited to your wallet.',
    },
    {
      label: 'Awaiting Bank',
      text: 'Your transaction is currently pending confirmation from your bank. Please allow a few minutes.',
    },
    {
      label: 'Send Session ID',
      text: 'Please provide your 30-digit bank transfer Session ID or receipt so we can trace this payment.',
    },
  ] as const;

  const extractTicketPaymentRef = (ticket: SupportTicket): string | null => {
    const directRef = (ticket.orderReference || '').trim();
    if (directRef) return directRef;
    const match = (ticket.message || '').match(
      /\b(twelesms-(?:psk|momo)-[a-zA-Z0-9-]+|psk_[a-zA-Z0-9_-]+|PAY-[a-zA-Z0-9_-]+|REF[-_][a-zA-Z0-9_-]+)\b/i
    );
    return match ? match[1] : null;
  };

  const renderTicketCard = (ticket: SupportTicket) => {
    const owner = usersById.get(ticket.ownerId);
    const draftStatus = statusDrafts[ticket.id] || ticket.status;
    const draftReply = replyDrafts[ticket.id] ?? '';
    const isSaving = savingTicketId === ticket.id;
    const paymentRef = extractTicketPaymentRef(ticket);
    const existingAdminReply = (ticket.adminReply || '').trim();
    const replyLineCount = draftReply.split('\n').length;
    const computedRows = Math.max(4, Math.min(10, replyLineCount + Math.floor(draftReply.length / 72)));

    const handleInsertTemplate = (templateText: string) => {
      setReplyDrafts((prev) => {
        const current = (prev[ticket.id] ?? '').trim();
        const isExistingTemplate = ADMIN_TICKET_QUICK_TEMPLATES.some((t) => t.text === current);
        const nextValue =
          !current || isExistingTemplate ? templateText : `${current}\n${templateText}`;
        return {
          ...prev,
          [ticket.id]: nextValue,
        };
      });
    };

    return (
      <article
        key={ticket.id}
        className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-2xs space-y-3"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                  ticket.ticketType === 'wholesale'
                    ? 'bg-purple-50 text-[#6D28D9] border border-purple-200/70'
                    : 'bg-[#F5F3FF] text-[#6D28D9] border border-[#DDD6FE]'
                }`}
              >
                {ticket.ticketType === 'wholesale' ? 'Wholesale' : 'Support'}
              </span>
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                  ticket.status === 'resolved'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                    : ticket.status === 'in_review'
                      ? 'bg-amber-50 text-amber-700 border border-amber-200/70'
                      : 'bg-sky-50 text-sky-700 border border-sky-200/70'
                }`}
              >
                {ticket.status.replace('_', ' ')}
              </span>
              <span className="text-[11px] font-medium text-slate-400">
                {formatDateTime(ticket.createdAt)}
              </span>
            </div>
            <h3 className="text-sm font-bold text-slate-900 break-words">{ticket.subject}</h3>
            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>{owner?.displayName || ticket.contactInfo || 'Customer'}</span>
              <span className="text-slate-300">·</span>
              {isOwner && owner ? (
                <button
                  type="button"
                  onClick={() => onJumpToUser(owner)}
                  className="font-semibold text-[#6D28D9] hover:underline cursor-pointer break-all"
                >
                  {owner.email}
                </button>
              ) : (
                <span className="break-all">{owner?.email || ticket.contactInfo}</span>
              )}
              {paymentRef && (
                <span className="inline-flex flex-wrap items-center gap-1.5 bg-slate-50 border border-slate-200/80 rounded-lg px-2 py-0.5">
                  <span className="font-mono text-[11px] text-slate-700 break-all">
                    Ref: {paymentRef}
                  </span>
                  <button
                    type="button"
                    onClick={() => onCopyText(paymentRef, 'Reference copied')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white hover:bg-purple-50 border border-slate-200 hover:border-purple-200 text-[11px] font-bold text-[#6D28D9] cursor-pointer transition-colors"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Copy Ref</span>
                  </button>
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onCopyText(ticket.id, 'Ticket ID copied')}
            title="Copy Ticket ID"
            className="w-8 h-8 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-slate-500 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
        </div>

        {ticket.ticketType === 'wholesale' &&
          (ticket.businessName || ticket.estimatedVolume || ticket.targetCountries) && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 bg-purple-50/70 border border-purple-100 rounded-xl p-2.5 text-xs">
              {ticket.businessName && (
                <div>
                  <span className="text-[10px] font-bold uppercase text-purple-500 block">
                    Business
                  </span>
                  <span className="font-semibold text-slate-800">{ticket.businessName}</span>
                </div>
              )}
              {ticket.estimatedVolume && (
                <div>
                  <span className="text-[10px] font-bold uppercase text-purple-500 block">
                    Estimated Volume
                  </span>
                  <span className="font-semibold text-slate-800">{ticket.estimatedVolume}</span>
                </div>
              )}
              {ticket.targetCountries && (
                <div>
                  <span className="text-[10px] font-bold uppercase text-purple-500 block">
                    Target Countries
                  </span>
                  <span className="font-semibold text-slate-800">{ticket.targetCountries}</span>
                </div>
              )}
            </div>
          )}

        {/* Conversation History */}
        <div className="space-y-2.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Conversation History
          </div>

          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 space-y-1">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-slate-700">
                {owner?.displayName || 'Customer'}
              </span>
              <span className="text-slate-400">{formatDateTime(ticket.createdAt)}</span>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap break-words">
              {ticket.message}
            </p>
          </div>

          {existingAdminReply && (
            <div className="bg-purple-50/75 border border-purple-200/80 rounded-xl p-3 space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-900">
                  {ticket.adminReplyByName || 'Twele Support'}
                </span>
              </div>
              <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap break-words">
                {existingAdminReply}
              </p>
            </div>
          )}
        </div>

        <div className="space-y-2.5 pt-2 border-t border-slate-100">
          {/* Quick-Reply Template Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {ADMIN_TICKET_QUICK_TEMPLATES.map((template) => (
              <button
                key={template.label}
                type="button"
                disabled={isSaving}
                onClick={() => handleInsertTemplate(template.text)}
                className="px-2.5 py-1.5 rounded-full bg-purple-50 hover:bg-purple-100 border border-purple-200/80 text-[11px] font-semibold text-[#6D28D9] cursor-pointer disabled:opacity-60 transition-colors"
              >
                {template.label}
              </button>
            ))}
          </div>

          <textarea
            rows={computedRows}
            value={draftReply}
            onChange={(e) => {
              const target = e.currentTarget;
              target.style.height = 'auto';
              target.style.height = `${Math.max(target.scrollHeight, 108)}px`;
              setReplyDrafts((prev) => ({
                ...prev,
                [ticket.id]: e.target.value,
              }));
            }}
            placeholder="Write a clear response for the customer..."
            className="w-full min-h-[108px] p-3 rounded-xl bg-white border border-slate-200 text-sm sm:text-xs text-slate-800 leading-relaxed focus:outline-none focus:border-[#6D28D9] focus:ring-2 focus:ring-purple-100 resize-y transition-colors"
          />

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <select
              value={draftStatus}
              onChange={(e) =>
                setStatusDrafts((prev) => ({
                  ...prev,
                  [ticket.id]: e.target.value as SupportTicket['status'],
                }))
              }
              aria-label="Ticket status"
              className="sm:w-44 h-10 px-3 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 focus:outline-none focus:border-[#6D28D9]"
            >
              <option value="open">Open</option>
              <option value="in_review">In Review</option>
              <option value="resolved">Resolved</option>
            </select>

            <button
              type="button"
              disabled={isSaving}
              onClick={() => void onSaveTicket(ticket)}
              className="h-10 px-4 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60 transition-colors"
            >
              <MessageSquareReply className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Saving...' : 'Save Reply'}</span>
            </button>
          </div>
        </div>
      </article>
    );
  };

  // 0. PENDING REFUND APPROVALS (Owner Only)
  if (activeSection === 'approvals' && isOwner) {
    return (
      <PendingApprovalsSection
        requests={refundRequests}
        isLoading={isLoadingRefundRequests}
        busyRequestId={busyRefundRequestId}
        onRefresh={onRefreshRefundRequests}
        onApproveRequest={onApproveRefundRequest}
        onRejectRequest={onRejectRefundRequest}
        onBackToDashboard={onBackToDashboard}
        onCopyText={onCopyText}
      />
    );
  }

  // 1. SMS ORDERS
  if (activeSection === 'orders') {
    return (
      <section className="space-y-4">
        <SectionTopBar
          title="SMS Orders"
          onBack={onBackToDashboard}
          rightSlot={
            <span className="px-3 py-1.5 rounded-xl bg-sky-50 border border-sky-200/80 text-xs font-bold text-sky-700 tabular-nums">
              {orders.length.toLocaleString()} Total
            </span>
          }
        />

        {filteredOrderOwner && (
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-purple-50 border border-purple-200 rounded-xl text-xs">
            <span className="text-slate-700 truncate">
              Filtered to <span className="font-bold text-[#6D28D9]">{filteredOrderOwner.email}</span>
            </span>
            <button
              type="button"
              onClick={() => setOrderOwnerFilter(null)}
              className="inline-flex items-center gap-1 font-bold text-[#6D28D9] hover:text-purple-900 shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
              placeholder="Search number, platform, country, order ID, or user email..."
              className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:border-[#6D28D9]"
            />
          </div>
          <div className="flex items-center flex-nowrap gap-1.5 overflow-x-auto pb-0.5">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'active', label: 'Active' },
                { id: 'completed', label: 'Completed' },
                { id: 'pending_owner_approval', label: 'Pending Owner' },
                { id: 'refunded', label: 'Refunded' },
              ] as Array<{ id: OrderFilter; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setOrderFilter(f.id)}
                className={`h-11 px-3.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  orderFilter === f.id
                    ? 'bg-[#6D28D9] text-white shadow-2xs'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center text-xs text-slate-500">
            Loading SMS orders...
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center space-y-2">
            <Phone className="w-8 h-8 text-sky-400 mx-auto" />
            <div className="text-sm font-bold text-slate-900">No SMS orders match this filter</div>
            <p className="text-xs text-slate-500">
              Try clearing your search or switching the order status filter.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredOrders.map((ord) => {
              const owner = usersById.get(ord.ownerId);
              const isResolving = resolvingOrderId === ord.id;
              return (
                <article
                  key={ord.id}
                  className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-extrabold text-slate-900">
                        {ord.address}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                          ord.status === 'completed'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                            : ord.status === 'pending_owner_approval'
                              ? 'bg-amber-50 text-amber-800 border border-amber-300/80'
                              : ord.status === 'rejected_by_owner'
                                ? 'bg-rose-50 text-rose-700 border border-rose-200/70'
                                : ord.status === 'refunded'
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200/70'
                                  : 'bg-purple-50 text-[#6D28D9] border border-purple-200/70'
                        }`}
                      >
                        {ord.status === 'pending_owner_approval'
                          ? 'Pending Owner Approval'
                          : ord.status === 'rejected_by_owner'
                            ? 'Rejected by Owner'
                            : ord.status}
                      </span>
                      {isOwner && (
                        <span className="text-xs font-bold font-mono text-emerald-700">
                          {formatNaira(ord.costCents || 0)}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-semibold text-slate-700">{ord.platformName}</span>
                      <span>·</span>
                      <span>{ord.region}</span>
                      <span>·</span>
                      <span>{formatDateTime(ord.createdAt)}</span>
                      {owner && (
                        <>
                          <span>·</span>
                          {isOwner ? (
                            <button
                              type="button"
                              onClick={() => onJumpToUser(owner)}
                              className="text-[#6D28D9] font-semibold hover:underline cursor-pointer"
                            >
                              {owner.email}
                            </button>
                          ) : (
                            <span>{owner.email}</span>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onCopyText(ord.address, 'Number copied')}
                      className="h-9 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </button>
                    {ord.status === 'active' && (
                      <button
                        type="button"
                        disabled={isResolving}
                        onClick={() => void onResolveOrder(ord)}
                        className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{isResolving ? 'Resolving...' : 'Mark Completed'}</span>
                      </button>
                    )}
                    {ord.status !== 'refunded' &&
                      ord.status !== 'pending_owner_approval' &&
                      (ord.status !== 'completed' || isOwner) && (() => {
                        const paidAmountNgn =
                          typeof ord.customerPriceNgn === 'number' && ord.customerPriceNgn > 0
                            ? ord.customerPriceNgn
                            : Number(((ord.costCents || 0) / 100).toFixed(2));
                        return (
                          <button
                            type="button"
                            onClick={() => {
                              if (refundingOrderId === ord.id) {
                                setRefundingOrderId(null);
                              } else {
                                setRefundingOrderId(ord.id);
                                setOrderRefundAmount(paidAmountNgn > 0 ? String(paidAmountNgn) : '');
                                setOrderRefundReason(
                                  ord.status === 'completed'
                                    ? 'Manual Owner Override'
                                    : 'SMS Not Received / Expired'
                                );
                                setOrderRefundNotes('');
                              }
                            }}
                            className={`h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer border ${
                              isOwner
                                ? 'bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-700'
                                : 'bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-800'
                            }`}
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{isOwner ? 'Approve Refund' : 'Request Owner Approval'}</span>
                          </button>
                        );
                      })()}
                  </div>
                  {refundingOrderId === ord.id && (() => {
                    const paidAmountNgn =
                      typeof ord.customerPriceNgn === 'number' && ord.customerPriceNgn > 0
                        ? ord.customerPriceNgn
                        : Number(((ord.costCents || 0) / 100).toFixed(2));
                    return (
                      <div className="w-full sm:col-span-full mt-2 pt-3 border-t border-slate-100 space-y-2.5">
                        {!isOwner && (
                          <div className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200/80 rounded-xl px-3 py-2">
                            Refund requests are sent directly to the Owner for approval. No wallet funds move until approved.
                            {paidAmountNgn > 0 && (
                              <span className="ml-1 font-mono font-bold">
                                (Customer paid: ₦{paidAmountNgn.toLocaleString('en-NG')})
                              </span>
                            )}
                          </div>
                        )}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="number"
                            min={1}
                            max={paidAmountNgn > 0 ? paidAmountNgn : undefined}
                            step="any"
                            value={orderRefundAmount}
                            onChange={(e) => setOrderRefundAmount(e.target.value)}
                            placeholder={
                              paidAmountNgn > 0
                                ? `Amount (₦, max ₦${paidAmountNgn.toLocaleString('en-NG')})`
                                : 'Amount (₦)'
                            }
                            className="h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-[#6D28D9]"
                          />
                        <select
                          value={orderRefundReason}
                          onChange={(e) => setOrderRefundReason(e.target.value)}
                          className="h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 focus:bg-white focus:outline-none focus:border-[#6D28D9]"
                        >
                          {(isOwner
                            ? [...PRIMARY_REFUND_REASONS]
                            : PRIMARY_REFUND_REASONS.filter((r) => r !== 'Manual Owner Override')
                          ).map((reason) => (
                            <option key={reason} value={reason}>
                              {reason}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={orderRefundNotes}
                          onChange={(e) => setOrderRefundNotes(e.target.value)}
                          placeholder="Required explanation notes..."
                          className="h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 focus:bg-white focus:outline-none focus:border-[#6D28D9]"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setRefundingOrderId(null)}
                          className="h-8 px-3 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isSubmittingOrderRefund}
                          onClick={async () => {
                            setIsSubmittingOrderRefund(true);
                            try {
                              const ok = await onIssueOrderRefund({
                                ord,
                                amountNaira: Number(orderRefundAmount),
                                reason: orderRefundReason,
                                notes: orderRefundNotes.trim(),
                              });
                              if (ok) setRefundingOrderId(null);
                            } finally {
                              setIsSubmittingOrderRefund(false);
                            }
                          }}
                          className={`h-8 px-3.5 rounded-lg text-white text-xs font-bold cursor-pointer disabled:opacity-60 ${
                            isOwner
                              ? 'bg-emerald-600 hover:bg-emerald-700'
                              : 'bg-amber-600 hover:bg-amber-700'
                          }`}
                        >
                          {isSubmittingOrderRefund
                            ? isOwner
                              ? 'Refunding...'
                              : 'Submitting...'
                            : isOwner
                              ? 'Approve Refund'
                              : 'Request Owner Approval'}
                        </button>
                      </div>
                    </div>
                    );
                  })()}
                </article>
              );
            })}
          </div>
        )}
      </section>
    );
  }

  // 2. PAYMENTS & TOP-UPS (Owner Only)
  if (activeSection === 'payments' && isOwner) {
    const totalFundedKobo = filteredPayments
      .filter((p) => ['success', 'credited', 'finished', 'completed'].includes(p.status.toLowerCase()))
      .reduce((sum, p) => sum + Math.max(0, p.amountKobo || 0), 0);

    return (
      <section className="space-y-4">
        <SectionTopBar
          title="Payments & Top-ups"
          subtitle="Paystack, Moniepoint virtual bank transfers, and crypto wallet deposits"
          onBack={onBackToDashboard}
          rightSlot={
            <span className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200/80 text-xs font-bold text-emerald-700 font-mono tabular-nums">
              {formatNaira(totalFundedKobo)}
            </span>
          }
        />

        <div className="grid grid-cols-3 gap-2.5">
          {[
            { label: 'Paystack', live: Boolean(gatewayStatus?.paystack) },
            { label: 'Moniepoint', live: Boolean(gatewayStatus?.monnify) },
            { label: 'Crypto (NOWPayments)', live: Boolean(gatewayStatus?.crypto) },
          ].map((gw) => (
            <div
              key={gw.label}
              className="bg-white border border-slate-200/80 rounded-2xl p-3 flex items-center justify-between gap-2"
            >
              <span className="text-xs font-bold text-slate-800 truncate">{gw.label}</span>
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase shrink-0 ${
                  gw.live
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                {gw.live ? 'Ready' : 'Pending'}
              </span>
            </div>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={paymentSearch}
              onChange={(e) => setPaymentSearch(e.target.value)}
              placeholder="Search reference, email, or gateway..."
              className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:border-[#6D28D9]"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: `All (${payments.length})` },
                { id: 'paystack', label: 'Paystack' },
                { id: 'monnify', label: 'Moniepoint' },
                { id: 'nowpayments', label: 'Crypto' },
              ] as Array<{ id: PaymentFilter; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setPaymentFilter(f.id)}
                className={`h-11 px-3.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  paymentFilter === f.id
                    ? 'bg-[#6D28D9] text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center text-xs text-slate-500">
            Loading wallet top-ups...
          </div>
        ) : filteredPayments.length === 0 ? (
          <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center space-y-2">
            <CreditCard className="w-8 h-8 text-emerald-500 mx-auto" />
            <div className="text-sm font-bold text-slate-900">No top-up transactions found</div>
            <p className="text-xs text-slate-500">
              Verified Paystack, Moniepoint, and crypto wallet deposits will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredPayments.map((pay) => {
              const owner = pay.userId ? usersById.get(pay.userId) : undefined;
              const isSuccess = ['success', 'credited', 'finished', 'completed'].includes(
                pay.status.toLowerCase()
              );
              return (
                <article
                  key={pay.id}
                  className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-extrabold text-emerald-700">
                        {formatNaira(pay.amountKobo)}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-slate-100 text-slate-700">
                        {pay.providerLabel}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                          isSuccess
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                            : 'bg-amber-50 text-amber-700 border border-amber-200/70'
                        }`}
                      >
                        {pay.status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-mono text-slate-700">{pay.reference}</span>
                      <span>·</span>
                      <span>{owner?.email || pay.email || 'Wallet User'}</span>
                      <span>·</span>
                      <span>{formatDateTime(pay.createdAt)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onCopyText(pay.reference, 'Payment reference copied')}
                    className="h-9 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Ref</span>
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>
    );
  }

  // 3. TICKETS & WHOLESALE
  if (activeSection === 'tickets') {
    return (
      <section className="space-y-4">
        <SectionTopBar
          title="Tickets & Wholesale"
          subtitle="Reply to customer support requests and manage wholesale inquiries"
          onBack={onBackToDashboard}
          rightSlot={
            <span className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200/80 text-xs font-bold text-amber-700 tabular-nums">
              {openTicketsCount} Open
            </span>
          }
        />

        {filteredTicketOwner && (
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-purple-50 border border-purple-200 rounded-xl text-xs">
            <span className="text-slate-700 truncate">
              Showing tickets for{' '}
              <span className="font-bold text-[#6D28D9]">{filteredTicketOwner.email}</span>
            </span>
            <button
              type="button"
              onClick={() => setTicketOwnerFilter(null)}
              className="inline-flex items-center gap-1 font-bold text-[#6D28D9] hover:text-purple-900 shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          </div>
        )}

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: `All (${tickets.length})` },
              { id: 'open', label: `Open (${openTicketsCount})` },
              { id: 'complaint', label: 'Complaints' },
              { id: 'wholesale', label: 'Wholesale' },
              { id: 'resolved', label: 'Resolved' },
            ] as Array<{ id: TicketFilter; label: string }>
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setTicketFilter(f.id)}
              className={`h-10 px-3.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                ticketFilter === f.id
                  ? 'bg-[#6D28D9] text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center text-xs text-slate-500">
            Loading support tickets...
          </div>
        ) : filteredTickets.length === 0 ? (
          <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
            <div className="text-sm font-bold text-slate-900">No tickets in this queue</div>
            <p className="text-xs text-slate-500">
              Customer support requests and wholesale leads will show here automatically.
            </p>
          </div>
        ) : (
          <div className="space-y-3">{filteredTickets.map(renderTicketCard)}</div>
        )}
      </section>
    );
  }

  // 4. USERS & WALLETS (Owner Only)
  if (activeSection === 'users' && isOwner) {
    const totalWalletsKobo = filteredUsers.reduce(
      (sum, u) => sum + Math.max(0, u.balanceCents || 0),
      0
    );

    return (
      <section className="space-y-4">
        <SectionTopBar
          title="Users & Wallets"
          subtitle="Inspect registered accounts, Naira balances, and order history"
          onBack={onBackToDashboard}
          rightSlot={
            <span className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200/80 text-xs font-bold text-emerald-700 font-mono tabular-nums">
              {formatNaira(totalWalletsKobo)}
            </span>
          }
        />

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search user name, username, email, or UID..."
              className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:border-[#6D28D9]"
            />
          </div>
          <div className="flex gap-1.5">
            {(
              [
                { id: 'newest', label: 'Newest' },
                { id: 'wallet', label: 'Highest Wallet' },
              ] as Array<{ id: UserSortMode; label: string }>
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setUserSort(s.id)}
                className={`h-11 px-3.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  userSort === s.id
                    ? 'bg-[#6D28D9] text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center text-xs text-slate-500">
            Loading user directory...
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center space-y-2">
            <Users className="w-8 h-8 text-slate-400 mx-auto" />
            <div className="text-sm font-bold text-slate-900">No users found</div>
            <p className="text-xs text-slate-500">Try a different search keyword.</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredUsers.map((u) => {
              const ordersCount = orderCountByUser.get(u.uid) || 0;
              const ticketsCount = ticketCountByUser.get(u.uid) || 0;
              const isTeamMember = staffUidSet.has(u.uid);

              return (
                <article
                  key={u.uid}
                  className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-slate-900 truncate">
                        {u.displayName || u.username || 'Customer'}
                      </span>
                      {u.username && (
                        <span className="text-xs font-mono text-slate-400">@{u.username}</span>
                      )}
                      {isTeamMember && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-purple-50 text-[#6D28D9] border border-purple-200/70">
                          Admin Team
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="break-all">{u.email}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        Joined {formatDateTime(u.createdAt)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <div className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200/70 text-emerald-700 font-mono text-xs font-extrabold inline-flex items-center gap-1.5">
                      <Wallet className="w-3.5 h-3.5" />
                      <span>{formatNaira(u.balanceCents || 0)}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onJumpToUserOrders(u.uid)}
                      className="h-9 px-3 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200/70 text-sky-700 text-xs font-bold cursor-pointer"
                    >
                      {ordersCount} Orders
                    </button>
                    <button
                      type="button"
                      onClick={() => onJumpToUserTickets(u.uid)}
                      className="h-9 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200/70 text-amber-700 text-xs font-bold cursor-pointer"
                    >
                      {ticketsCount} Tickets
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    );
  }

  // 5. DISPUTES & SUPPORT (STAFF DESK)
  if (activeSection === 'disputes') {
    return (
      <DisputesDeskSection
        isOwner={isOwner}
        isLoading={isLoading}
        disputes={disputes}
        disputeTickets={disputeTickets}
        disputeOrders={disputeOrders}
        usersById={usersById}
        busyDisputeId={busyDisputeId}
        onRefreshDisputes={onRefreshDisputes}
        onCheckProviderStatus={onCheckProviderStatus}
        onIssueDisputeRefund={onIssueDisputeRefund}
        onResolveDispute={onResolveDispute}
        onRejectDispute={onRejectDispute}
        onCreateDispute={onCreateDispute}
        renderTicketCard={renderTicketCard}
        onBackToDashboard={onBackToDashboard}
        onCopyText={onCopyText}
      />
    );
  }

  // 6. PRICING & MARKUP (Owner Only)
  if (activeSection === 'pricing' && isOwner) {
    return (
      <section className="space-y-4">
        <SectionTopBar
          title="Pricing & Rate Control"
          subtitle="Set live Naira retail rates across Virtual Numbers, Airtime, Data, Utility Bills & Social Boost"
          onBack={onBackToDashboard}
        />

        <form
          onSubmit={onSavePricingForm}
          className="bg-white border border-slate-200/80 rounded-3xl p-5 sm:p-6 shadow-2xs space-y-6"
        >
          {/* Group 1: Virtual Numbers & USD Services */}
          <div className="space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#6D28D9]">
              Virtual Numbers &amp; USD Services
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1.5 block">
                <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Coins className="w-3.5 h-3.5 text-[#6D28D9]" />
                  USD → NGN Exchange Rate (₦)
                </span>
                <input
                  type="number"
                  min={100}
                  max={10000}
                  step={1}
                  value={exchangeRateNgn}
                  onChange={(e) => setExchangeRateNgn(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-900 font-mono focus:bg-white focus:outline-none focus:border-[#6D28D9]"
                />
                <span className="text-[11px] text-slate-500 block">
                  Used for Virtual Numbers, eSIMs, and Social Boost USD conversion
                </span>
              </label>

              <label className="space-y-1.5 block">
                <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#6D28D9]" />
                  Virtual Number Profit Markup (₦)
                </span>
                <input
                  type="number"
                  min={0}
                  max={50000}
                  step={10}
                  value={markupNgn}
                  onChange={(e) => setMarkupNgn(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-900 font-mono focus:bg-white focus:outline-none focus:border-[#6D28D9]"
                />
                <span className="text-[11px] text-slate-500 block">
                  Fixed Naira margin added on top of wholesale USD orders
                </span>
              </label>
            </div>
          </div>

          {/* Group 2: Nigerian Airtime, Data & Utility Bills */}
          <div className="space-y-3 pt-4 border-t border-slate-100">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#6D28D9]">
              Airtime, Data Plans &amp; Utility Bills
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="space-y-1.5 block">
                <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-[#6D28D9]" />
                  Airtime Rate Adjustment (%)
                </span>
                <input
                  type="number"
                  min={-5}
                  max={20}
                  step={0.5}
                  value={airtimeMarkupPercent}
                  onChange={(e) => setAirtimeMarkupPercent(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-900 font-mono focus:bg-white focus:outline-none focus:border-[#6D28D9]"
                />
                <span className="text-[11px] text-slate-500 block">
                  0% = face value, negative = discount, positive = fee
                </span>
              </label>

              <label className="space-y-1.5 block">
                <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Wifi className="w-3.5 h-3.5 text-[#6D28D9]" />
                  Data Plan Markup (₦)
                </span>
                <input
                  type="number"
                  min={0}
                  max={5000}
                  step={10}
                  value={dataMarkupNgn}
                  onChange={(e) => setDataMarkupNgn(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-900 font-mono focus:bg-white focus:outline-none focus:border-[#6D28D9]"
                />
                <span className="text-[11px] text-slate-500 block">
                  Added to every MTN, Airtel, Glo &amp; 9mobile data bundle
                </span>
              </label>

              <label className="space-y-1.5 block">
                <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-[#6D28D9]" />
                  Utility Bills &amp; Betting Fee (₦)
                </span>
                <input
                  type="number"
                  min={0}
                  max={5000}
                  step={10}
                  value={billsFeeNgn}
                  onChange={(e) => setBillsFeeNgn(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-900 font-mono focus:bg-white focus:outline-none focus:border-[#6D28D9]"
                />
                <span className="text-[11px] text-slate-500 block">
                  Convenience fee for Electricity, Cable TV &amp; Betting
                </span>
              </label>
            </div>
          </div>

          {/* Group 3: Social Boost Services & Bank Rail */}
          <div className="space-y-3 pt-4 border-t border-slate-100">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#6D28D9]">
              Social Boost &amp; Deposit Rail
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1.5 block">
                <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-[#6D28D9]" />
                  Social Boost Profit Margin (%)
                </span>
                <input
                  type="number"
                  min={0}
                  max={500}
                  step={5}
                  value={socialMarkupPercent}
                  onChange={(e) => setSocialMarkupPercent(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-900 font-mono focus:bg-white focus:outline-none focus:border-[#6D28D9]"
                />
                <span className="text-[11px] text-slate-500 block">
                  Applied over wholesale USD/1,000 cost (rounded neatly to ₦50)
                </span>
              </label>

              <div className="space-y-1.5">
                <span className="text-xs font-bold text-slate-700 block">
                  Primary Virtual Account Bank
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  {(['Moniepoint', 'Wema Bank'] as Array<PlatformSettings['bankName']>).map(
                    (bank) => (
                      <button
                        key={bank}
                        type="button"
                        onClick={() => setBankName(bank)}
                        className={`h-11 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                          bankName === bank
                            ? 'bg-purple-50 border-[#6D28D9] text-[#6D28D9]'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {bank}
                      </button>
                    )
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Live Customer Price Preview Across All 5 Services */}
          <div className="bg-[#F5F3FF] border border-[#DDD6FE] rounded-2xl p-4 space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-wide text-[#6D28D9]">
              Live Customer Checkout Preview (All 5 Services)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              <div className="bg-white/95 border border-[#DDD6FE] rounded-xl p-3 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold text-[#6D28D9]">SMS (&lt;$2 · 2.0×)</div>
                  <div className="text-[11px] text-slate-600">$0.97 at ₦{previewRate.toLocaleString()}/$</div>
                </div>
                <div className="text-base font-extrabold font-mono text-[#1E1B4B] tabular-nums">
                  ₦{sampleUnder2.totalNaira.toLocaleString('en-NG')}
                </div>
              </div>
              <div className="bg-white/95 border border-[#DDD6FE] rounded-xl p-3 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold text-[#6D28D9]">SMS ($2+ · 1.5×)</div>
                  <div className="text-[11px] text-slate-600">$3.00 at ₦{previewRate.toLocaleString()}/$</div>
                </div>
                <div className="text-base font-extrabold font-mono text-[#1E1B4B] tabular-nums">
                  ₦{sample2Plus.totalNaira.toLocaleString('en-NG')}
                </div>
              </div>
              <div className="bg-white/95 border border-[#DDD6FE] rounded-xl p-3 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold text-[#6D28D9]">₦1,000 Airtime</div>
                  <div className="text-[11px] text-slate-600">
                    {previewAirtimePct >= 0 ? `+${previewAirtimePct}%` : `${previewAirtimePct}%`} adjustment
                  </div>
                </div>
                <div className="text-base font-extrabold font-mono text-[#1E1B4B] tabular-nums">
                  ₦{sampleAirtime1000.toLocaleString('en-NG')}
                </div>
              </div>
              <div className="bg-white/95 border border-[#DDD6FE] rounded-xl p-3 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold text-[#6D28D9]">1GB Data Plan</div>
                  <div className="text-[11px] text-slate-600">Base ₦380 + ₦{previewDataMarkup.toLocaleString()}</div>
                </div>
                <div className="text-base font-extrabold font-mono text-[#1E1B4B] tabular-nums">
                  ₦{sampleData1Gb.toLocaleString('en-NG')}
                </div>
              </div>
              <div className="bg-white/95 border border-[#DDD6FE] rounded-xl p-3 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold text-[#6D28D9]">₦5,000 Utility Bill</div>
                  <div className="text-[11px] text-slate-600">+ ₦{previewBillsFee.toLocaleString()} fee</div>
                </div>
                <div className="text-base font-extrabold font-mono text-[#1E1B4B] tabular-nums">
                  ₦{sampleBill5000.toLocaleString('en-NG')}
                </div>
              </div>
              <div className="bg-white/95 border border-[#DDD6FE] rounded-xl p-3 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold text-[#6D28D9]">1k Social Followers</div>
                  <div className="text-[11px] text-slate-600">$1.45 base + {previewSocialPct}%</div>
                </div>
                <div className="text-base font-extrabold font-mono text-[#1E1B4B] tabular-nums">
                  ₦{sampleSocial1k.toLocaleString('en-NG')}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs text-slate-500">
              {pricingSavedAt
                ? `Saved to Firestore at ${new Date(pricingSavedAt).toLocaleTimeString()} · Active for all customers`
                : 'Saved directly to Firestore and applied immediately across all customer checkouts.'}
            </div>
            <button
              type="submit"
              disabled={isSavingPricing}
              className="h-11 px-5 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>{isSavingPricing ? 'Saving...' : 'Save All Pricing Rates'}</span>
            </button>
          </div>
        </form>
      </section>
    );
  }

  // 7. STAFF & ROLES (Owner Only)
  if (activeSection === 'staff' && isOwner) {
    return (
      <section className="space-y-4">
        <SectionTopBar
          title="Staff & Roles"
          subtitle="Invite support agents, manage pending links, and enforce role boundaries"
          onBack={onBackToDashboard}
          rightSlot={
            <span className="px-3 py-1.5 rounded-xl bg-purple-50 border border-purple-200/80 text-xs font-bold text-[#6D28D9]">
              {Math.max(1, staffRecords.length)} Team
            </span>
          }
        />

        <form
          onSubmit={onCreateInvite}
          className="bg-white border border-slate-200/80 rounded-3xl p-5 shadow-2xs space-y-3"
        >
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-[#6D28D9]" />
            <h3 className="text-sm font-extrabold text-slate-900">Invite Support Staff</h3>
          </div>
          <p className="text-xs text-slate-500">
            Staff accounts can handle SMS Orders, Support Tickets, and OTP Disputes. Financial
            revenue, wallets, payments, and pricing remain Owner-only.
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="agent@example.com"
                className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-800 focus:bg-white focus:outline-none focus:border-[#6D28D9]"
              />
            </div>
            <button
              type="submit"
              disabled={isCreatingInvite}
              className="h-11 px-5 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
            >
              <Link2 className="w-4 h-4" />
              <span>{isCreatingInvite ? 'Sending Invite...' : 'Send Staff Invite'}</span>
            </button>
          </div>

          {latestInvite && (
            <div className="bg-purple-50 border border-purple-200 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-[#6D28D9]">
                  One-time setup link emailed &amp; ready for {latestInvite.email}
                </div>
                <div className="text-[11px] font-mono text-slate-600 truncate">
                  {buildInviteUrl(latestInvite.token, latestInvite.email)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onCopyInviteLink(latestInvite)}
                className="h-9 px-3 rounded-xl bg-[#6D28D9] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                {copiedToken === latestInvite.token ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedToken === latestInvite.token ? 'Copied' : 'Copy Link'}</span>
              </button>
            </div>
          )}
        </form>

        {pendingInvites.length > 0 && (
          <div className="bg-white border border-slate-200/80 rounded-3xl p-5 shadow-2xs space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Pending Invites ({pendingInvites.length})
            </h3>
            <div className="space-y-2">
              {pendingInvites.map((inv) => (
                <div
                  key={inv.token}
                  className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-slate-50 border border-slate-200/70"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">{inv.email}</div>
                    <div className="text-[11px] text-slate-500">
                      Expires {formatDateTime(new Date(inv.expiresAtMs).toISOString())}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onCopyInviteLink(inv)}
                      className="h-8 px-3 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                    >
                      {copiedToken === inv.token ? 'Copied' : 'Copy Link'}
                    </button>
                    <button
                      type="button"
                      disabled={busyUid === inv.token}
                      onClick={() => void onRevokeInvite(inv)}
                      className="h-8 px-3 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-xs font-bold text-rose-700 cursor-pointer disabled:opacity-60"
                    >
                      Revoke
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="bg-white border border-slate-200/80 rounded-3xl p-5 shadow-2xs space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Active Admin & Staff Roster
          </h3>
          {staffRecords.length === 0 ? (
            <div className="text-xs text-slate-500 py-4">
              Owner account active. Invite support staff above to expand your team.
            </div>
          ) : (
            <div className="space-y-2">
              {staffRecords.map((member) => {
                const isBootstrapOwner =
                  member.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
                return (
                  <div
                    key={member.uid}
                    className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          isBootstrapOwner
                            ? 'bg-purple-100 text-[#6D28D9]'
                            : 'bg-amber-100 text-amber-700'
                        }`}
                      >
                        <Shield className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {member.email}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          Added {formatDateTime(member.createdAt)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase ${
                          isBootstrapOwner
                            ? 'bg-purple-100 text-[#6D28D9]'
                            : 'bg-slate-200/80 text-slate-700'
                        }`}
                      >
                        {isBootstrapOwner ? 'Owner' : 'Staff'}
                      </span>
                      {!isBootstrapOwner && member.uid !== currentAdminUid && (
                        <button
                          type="button"
                          disabled={busyUid === member.uid}
                          onClick={() => void onRemoveStaffRecord(member)}
                          className="h-8 px-2.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    );
  }

  // 8. PROVIDER SETTINGS (Owner Only — includes Owner 2FA)
  if (activeSection === 'providers' && isOwner) {
    const providerCards: Array<{
      id: PlatformSettings['smsProvider'];
      name: string;
      desc: string;
    }> = [
      { id: 'smspool', name: 'SMSPool', desc: 'High-success US/UK & global OTP inventory' },
      { id: '5sim', name: '5sim', desc: 'Broad international numbers & fast routing' },
      { id: 'sms-activate', name: 'SMS-Activate', desc: 'Wide carrier coverage across 180+ countries' },
      { id: 'daisysms', name: 'DaisySMS', desc: 'Dedicated real US mobile non-VoIP lines' },
    ];

    const gatewayChecks = [
      {
        name: `SMS Gateway (${formatProviderLabel(smsStatus?.provider || platformSettings.smsProvider)})`,
        live: Boolean(gatewayStatus?.sms?.configured ?? smsStatus?.configured),
      },
      { name: 'Paystack Checkout', live: Boolean(gatewayStatus?.paystack) },
      { name: 'Moniepoint / Monnify', live: Boolean(gatewayStatus?.monnify) },
      { name: 'NOWPayments Crypto', live: Boolean(gatewayStatus?.crypto) },
      { name: 'Clubkonnect Airtime, Data & Bills', live: Boolean(gatewayStatus?.clubkonnect) },
      { name: 'Reloadly Gift Cards', live: Boolean(gatewayStatus?.reloadly) },
      { name: 'Brevo Email Mailer', live: Boolean(gatewayStatus?.emailOtp) },
    ];

    return (
      <section className="space-y-4">
        <SectionTopBar
          title="Provider Settings"
          subtitle="Manage active SMS supplier, gateway health, and Owner 2FA security"
          onBack={onBackToDashboard}
          rightSlot={
            <span className="px-3 py-1.5 rounded-xl bg-[#FEFBE8] border border-[#F9EEB6] text-xs font-bold text-[#854D0E] font-mono">
              {smsBalance?.available ? smsBalance.formatted : 'Balance: —'}
            </span>
          }
        />

        <div className="bg-white border border-slate-200/80 rounded-3xl p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-[#6D28D9]" />
              <h3 className="text-sm font-extrabold text-slate-900">Active SMS Provider</h3>
            </div>
            <span className="text-xs font-semibold text-slate-500">
              Current: {formatProviderLabel(platformSettings.smsProvider)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {providerCards.map((p) => {
              const selected = smsProvider === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSmsProvider(p.id)}
                  className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer ${
                    selected
                      ? 'bg-[#F5F2FF] border-[#6D28D9] ring-2 ring-purple-100'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-900">{p.name}</span>
                    {selected && (
                      <span className="w-5 h-5 rounded-full bg-[#6D28D9] text-white flex items-center justify-center">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">{p.desc}</p>
                </button>
              );
            })}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={isSavingPricing}
              onClick={() => void onSaveProviderOnly()}
              className="h-10 px-5 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>{isSavingPricing ? 'Saving...' : 'Save Active Provider'}</span>
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200/80 rounded-3xl p-5 shadow-2xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#6D28D9]" />
              <h3 className="text-sm font-extrabold text-slate-900">
                Live Provider Health Monitor (30-min Auto Check)
              </h3>
            </div>
            <button
              type="button"
              disabled={isCheckingHealth}
              onClick={() => void onRunHealthCheck()}
              className="h-8 px-3 rounded-xl bg-purple-50 hover:bg-purple-100 border border-purple-200 text-[#6D28D9] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isCheckingHealth ? 'animate-spin' : ''}`} />
              <span>{isCheckingHealth ? 'Checking...' : 'Run Health Check Now'}</span>
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {providerHealth.map((p) => {
              const tone =
                p.status === 'down'
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : p.status === 'degraded'
                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800';
              return (
                <div
                  key={p.provider}
                  className={`rounded-2xl border p-3.5 space-y-1 ${tone}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold">{p.label}</span>
                    <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-md bg-white/80">
                      {p.status}
                    </span>
                  </div>
                  <div className="text-[11px] flex flex-wrap items-center gap-x-2 gap-y-0.5 opacity-90">
                    <span>Latency: {p.latencyMs !== null ? `${p.latencyMs}ms` : '—'}</span>
                    {p.balanceFormatted && (
                      <>
                        <span>·</span>
                        <span className="font-mono font-bold">Bal: {p.balanceFormatted}</span>
                      </>
                    )}
                    {p.lastChecked && (
                      <>
                        <span>·</span>
                        <span>Checked {formatDateTime(p.lastChecked)}</span>
                      </>
                    )}
                  </div>
                  {p.lastError && (
                    <div className="text-[11px] font-semibold opacity-90">{p.lastError}</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white border border-slate-200/80 rounded-3xl p-5 shadow-2xs space-y-3">
          <h3 className="text-sm font-extrabold text-slate-900">Connected Gateways</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {gatewayChecks.map((g) => (
              <div
                key={g.name}
                className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/70"
              >
                <span className="text-xs font-semibold text-slate-700 truncate">{g.name}</span>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase shrink-0 ${
                    g.live
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                      : 'bg-amber-50 text-amber-700 border border-amber-200/80'
                  }`}
                >
                  {g.live ? 'Connected' : 'Not Configured'}
                </span>
              </div>
            ))}
          </div>
        </div>

        {onOpenOwnerTotpSetup && (
          <div className="bg-white border border-purple-200/80 rounded-3xl p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-2xl bg-[#EEFBF3] text-[#15803D] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </span>
              <div className="space-y-0.5">
                <h3 className="text-sm font-extrabold text-slate-900">
                  Owner Authenticator 2FA & Backup Codes
                </h3>
                <p className="text-xs text-slate-500">
                  Protect Owner access with Google Authenticator or Authy TOTP plus recovery codes.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenOwnerTotpSetup}
              className="h-10 px-4 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              <span>Configure 2FA</span>
            </button>
          </div>
        )}

        <BiometricPasskeyCard
          displayName={currentAdminName || currentAdminEmail}
          email={currentAdminEmail}
          role="owner"
          onToast={onToast}
        />
      </section>
    );
  }

  // 8B. OWNER-ONLY IMMUTABLE STAFF ACTIVITY LOG & REFUND LOGS
  if (activeSection === 'staff-activity' && isOwner) {
    return (
      <OwnerActivityLogSection
        logs={staffActivityLogs}
        refundAudits={refundAudits}
        isLoading={isLoadingStaffActivity}
        onRefresh={onRefreshStaffActivity}
        onBackToDashboard={onBackToDashboard}
        onCopyText={onCopyText}
      />
    );
  }

  // 8C. LOGIN SETTINGS (Staff & Owner)
  if (activeSection === 'login-settings') {
    return (
      <section className="space-y-4">
        <SectionTopBar
          title="Login Settings"
          subtitle="Manage Face ID / Biometrics quick unlock and login security for this device"
          onBack={onBackToDashboard}
        />

        <BiometricPasskeyCard
          displayName={currentAdminName || currentAdminEmail}
          email={currentAdminEmail}
          role={isOwner ? 'owner' : 'staff'}
          onToast={onToast}
        />

        {isOwner && onOpenOwnerTotpSetup && (
          <div className="bg-white border border-slate-200/80 rounded-3xl p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-2xl bg-[#EEFBF3] text-[#15803D] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </span>
              <div className="space-y-0.5">
                <h3 className="text-sm font-bold text-slate-900">
                  Owner Authenticator 2FA & Backup Codes
                </h3>
                <p className="text-xs text-slate-500">
                  Manage your 6-digit Authenticator app TOTP verification for password logins.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenOwnerTotpSetup}
              className="min-h-[42px] px-4 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              <span>Configure 2FA</span>
            </button>
          </div>
        )}
      </section>
    );
  }

  // 9. MY ACTION LOG
  return (
    <section className="space-y-4">
      <SectionTopBar
        title="My Action Log"
        onBack={onBackToDashboard}
        rightSlot={
          <span className="px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 tabular-nums">
            {actionLogs.length} Events
          </span>
        }
      />

      {actionLogs.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center space-y-2">
          <Clock className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="text-sm font-bold text-slate-900">No admin events recorded yet</div>
          <p className="text-xs text-slate-500">
            Actions you perform—such as replying to tickets, resolving orders, or saving pricing—are logged here.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {actionLogs.map((entry) => {
            const cleanDetails = (entry.details || '')
              .replace(/\s+and sent official Welcome Email\.?$/i, '')
              .trim();
            const isStaffSetupEntry =
              entry.action === 'Activated Staff Support Account' ||
              /completed one-time password setup/i.test(cleanDetails);
            const isStaffVerified = verifiedStaffUids.includes(entry.actorUid);
            const isCurrentStaffEntry = !isOwner && entry.actorUid === currentAdminUid;
            const showTarget =
              Boolean(entry.target?.trim()) &&
              entry.target.trim().toLowerCase() !== entry.actorEmail.trim().toLowerCase();

            return (
              <article
                key={entry.id}
                className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-2xs flex items-start gap-3"
              >
                <span className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0 mt-0.5">
                  <Clock className="w-4 h-4" />
                </span>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-extrabold text-slate-900">{entry.action}</span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                          entry.actorRole === 'owner'
                            ? 'bg-purple-50 text-[#6D28D9]'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {entry.actorRole}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {formatDateTime(entry.createdAt)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs text-slate-600 break-words">{cleanDetails}</p>
                    {isStaffSetupEntry &&
                      (isStaffVerified ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Verified</span>
                        </span>
                      ) : isCurrentStaffEntry ? (
                        <button
                          type="button"
                          onClick={onOpenStaffVerifyModal}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-800 text-[11px] font-bold shrink-0 cursor-pointer transition-colors"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Tap to Verify</span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold shrink-0">
                          <span>Pending Verification</span>
                        </span>
                      ))}
                  </div>

                  <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-2">
                    <span className="truncate">{entry.actorEmail}</span>
                    {showTarget && (
                      <>
                        <span>·</span>
                        <span className="font-mono text-slate-500">{entry.target}</span>
                      </>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
