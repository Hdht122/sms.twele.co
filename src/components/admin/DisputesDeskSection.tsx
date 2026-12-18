import { useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Gavel,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { formatNaira } from '../../lib/catalog';
import type { OrderRecord, SupportTicket } from '../../types';
import {
  PRIMARY_REFUND_REASONS,
  type DirectoryEntry,
  type DisputeFilter,
  type DisputeRecord,
  type DisputeServiceType,
} from './adminTypes';

export interface DisputesDeskSectionProps {
  isOwner: boolean;
  isLoading: boolean;
  disputes: DisputeRecord[];
  disputeTickets: SupportTicket[];
  disputeOrders: OrderRecord[];
  usersById: Map<string, DirectoryEntry>;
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
  renderTicketCard: (ticket: SupportTicket) => React.ReactNode;
  onBackToDashboard: () => void;
  onCopyText: (text: string, label: string) => void;
}

const RESOLUTION_REASONS = [
  'Provider confirmed successful delivery',
  'Customer received code / value after delay',
  'Resolved via alternative delivery / support',
  'Duplicate ticket closed',
  'Other support resolution',
] as const;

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

function statusBadgeClass(status: DisputeRecord['status']): string {
  if (status === 'Resolved - Refunded') {
    return 'bg-emerald-50 text-emerald-700 border border-emerald-200/80';
  }
  if (status === 'Pending Owner Approval') {
    return 'bg-amber-50 text-amber-800 border border-amber-300/80';
  }
  if (status === 'Rejected by Owner') {
    return 'bg-rose-50 text-rose-700 border border-rose-200/80';
  }
  if (status === 'Resolved') {
    return 'bg-sky-50 text-sky-700 border border-sky-200/80';
  }
  if (status === 'Under Investigation') {
    return 'bg-purple-50 text-[#6D28D9] border border-purple-200/80';
  }
  if (status === 'Rejected') {
    return 'bg-slate-100 text-slate-600 border border-slate-200';
  }
  return 'bg-rose-50 text-rose-700 border border-rose-200/80';
}

function statusDisplayLabel(status: DisputeRecord['status']): string {
  if (status === 'Open') return 'Pending';
  if (status === 'Under Investigation') return 'Investigating';
  if (status === 'Resolved - Refunded') return 'Refunded';
  return status;
}

export function DisputesDeskSection({
  isOwner,
  isLoading,
  disputes,
  disputeTickets,
  disputeOrders,
  usersById,
  busyDisputeId,
  onRefreshDisputes,
  onCheckProviderStatus,
  onIssueDisputeRefund,
  onResolveDispute,
  onRejectDispute,
  onCreateDispute,
  renderTicketCard,
  onBackToDashboard,
  onCopyText,
}: DisputesDeskSectionProps) {
  const [filter, setFilter] = useState<DisputeFilter>('all');
  const [search, setSearch] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Per-card expanded action drawer state
  const [activeAction, setActiveAction] = useState<{
    disputeId: string;
    mode: 'refund' | 'resolve' | 'reject';
  } | null>(null);

  // Refund form state
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState<string>(PRIMARY_REFUND_REASONS[0]);
  const [refundNotes, setRefundNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Resolve form state
  const [resolveReason, setResolveReason] = useState<string>(RESOLUTION_REASONS[0]);
  const [resolveNote, setResolveNote] = useState('');

  // Reject form state
  const [rejectReason, setRejectReason] = useState('');

  // Quick log new dispute form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newCustomerUid, setNewCustomerUid] = useState('');
  const [newCustomerEmail, setNewCustomerEmail] = useState('');
  const [newOrderId, setNewOrderId] = useState('');
  const [newOrderSource, setNewOrderSource] = useState<'sms' | 'service'>('sms');
  const [newServiceType, setNewServiceType] = useState<DisputeServiceType>('SMS');
  const [newAmountNaira, setNewAmountNaira] = useState('');
  const [newComplaint, setNewComplaint] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  const availableRefundReasons = useMemo(
    () =>
      isOwner
        ? [...PRIMARY_REFUND_REASONS]
        : PRIMARY_REFUND_REASONS.filter((r) => r !== 'Manual Owner Override'),
    [isOwner]
  );

  const counts = useMemo(() => {
    let pending = 0;
    let investigating = 0;
    let awaitingOwner = 0;
    let resolved = 0;
    let refunded = 0;
    let rejected = 0;
    for (const d of disputes) {
      if (d.status === 'Open') pending += 1;
      else if (d.status === 'Under Investigation') investigating += 1;
      else if (d.status === 'Pending Owner Approval') awaitingOwner += 1;
      else if (d.status === 'Resolved') resolved += 1;
      else if (d.status === 'Resolved - Refunded') refunded += 1;
      else if (d.status === 'Rejected' || d.status === 'Rejected by Owner') rejected += 1;
    }
    return { pending, investigating, awaitingOwner, resolved, refunded, rejected };
  }, [disputes]);

  const filteredDisputes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return disputes.filter((d) => {
      if (filter === 'pending' && d.status !== 'Open') return false;
      if (filter === 'investigating' && d.status !== 'Under Investigation') return false;
      if (filter === 'awaiting-owner' && d.status !== 'Pending Owner Approval') return false;
      if (filter === 'resolved' && d.status !== 'Resolved') return false;
      if (filter === 'refunded' && d.status !== 'Resolved - Refunded') return false;
      if (filter === 'rejected' && d.status !== 'Rejected' && d.status !== 'Rejected by Owner')
        return false;
      if (!q) return true;
      return (
        d.id.toLowerCase().includes(q) ||
        d.orderId.toLowerCase().includes(q) ||
        d.customerEmail.toLowerCase().includes(q) ||
        d.customerUserId.toLowerCase().includes(q) ||
        d.serviceType.toLowerCase().includes(q) ||
        d.provider.toLowerCase().includes(q) ||
        d.complaint.toLowerCase().includes(q)
      );
    });
  }, [disputes, filter, search]);

  const openActionPanel = (dispute: DisputeRecord, mode: 'refund' | 'resolve' | 'reject') => {
    setFormError(null);
    if (activeAction?.disputeId === dispute.id && activeAction.mode === mode) {
      setActiveAction(null);
      return;
    }
    setActiveAction({ disputeId: dispute.id, mode });
    if (mode === 'refund') {
      setRefundAmount(dispute.amountNaira > 0 ? String(dispute.amountNaira) : '');
      setRefundReason(
        dispute.orderSource === 'service'
          ? 'VTU Failed / Unfulfilled'
          : 'SMS Not Received / Expired'
      );
      setRefundNotes('');
    } else if (mode === 'resolve') {
      setResolveReason(RESOLUTION_REASONS[0]);
      setResolveNote('');
    } else {
      setRejectReason('');
    }
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await onRefreshDisputes();
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setIsCreating(true);
    try {
      const ok = await onCreateDispute({
        customerUserId: newCustomerUid.trim(),
        customerEmail: newCustomerEmail.trim(),
        orderId: newOrderId.trim(),
        orderSource: newOrderSource,
        serviceType: newServiceType,
        amountNaira: Number(newAmountNaira) || 0,
        complaint: newComplaint.trim(),
      });
      if (ok) {
        setShowCreateForm(false);
        setNewCustomerUid('');
        setNewCustomerEmail('');
        setNewOrderId('');
        setNewAmountNaira('');
        setNewComplaint('');
      }
    } finally {
      setIsCreating(false);
    }
  };

  const activeCount = counts.pending + counts.investigating;

  return (
    <section className="space-y-4">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToDashboard}
            aria-label="Back to dashboard"
            className="w-9 h-9 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer shadow-2xs transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#1E1B4B] tracking-tight truncate">
              Disputes &amp; Support
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200/80 text-xs font-bold text-rose-700 tabular-nums">
            {activeCount} Open
          </span>
          <button
            type="button"
            onClick={() => setShowCreateForm((v) => !v)}
            className="h-9 px-3 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Log Dispute</span>
          </button>
          <button
            type="button"
            disabled={isRefreshing}
            onClick={() => void handleRefresh()}
            aria-label="Refresh disputes"
            className="w-9 h-9 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 flex items-center justify-center cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Collapsible Log Customer Dispute Form */}
      {showCreateForm && (
        <form
          onSubmit={(e) => void handleCreateSubmit(e)}
          className="bg-white border border-purple-200/80 rounded-2xl p-4 shadow-2xs space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-extrabold text-[#1E1B4B] uppercase tracking-wide">
              Log Customer Complaint / Failed Transaction
            </h3>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              required
              value={newCustomerUid}
              onChange={(e) => setNewCustomerUid(e.target.value)}
              placeholder="Customer UID *"
              className="h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 focus:bg-white focus:outline-none focus:border-[#6D28D9]"
            />
            <input
              type="email"
              value={newCustomerEmail}
              onChange={(e) => setNewCustomerEmail(e.target.value)}
              placeholder="Customer Email"
              className="h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 focus:bg-white focus:outline-none focus:border-[#6D28D9]"
            />
            <input
              type="text"
              required
              value={newOrderId}
              onChange={(e) => setNewOrderId(e.target.value)}
              placeholder="Order ID / Reference *"
              className="h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-800 focus:bg-white focus:outline-none focus:border-[#6D28D9]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <select
              value={newOrderSource}
              onChange={(e) => {
                const src = e.target.value === 'service' ? 'service' : 'sms';
                setNewOrderSource(src);
                setNewServiceType(src === 'sms' ? 'SMS' : 'Airtime');
              }}
              className="h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700 focus:bg-white focus:outline-none focus:border-[#6D28D9]"
            >
              <option value="sms">{isOwner ? 'SMS Order (SMSPool)' : 'SMS Order'}</option>
              <option value="service">
                {isOwner ? 'VTU / Utility Order (Clubkonnect)' : 'Bills & Data Order'}
              </option>
            </select>
            <select
              value={newServiceType}
              onChange={(e) => setNewServiceType(e.target.value as DisputeServiceType)}
              className="h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700 focus:bg-white focus:outline-none focus:border-[#6D28D9]"
            >
              <option value="SMS">SMS Verification</option>
              <option value="Airtime">Airtime</option>
              <option value="Data">Data</option>
              <option value="Electricity">Electricity</option>
              <option value="Cable">Cable TV</option>
              <option value="Gift Card">Gift Card</option>
            </select>
            <input
              type="number"
              min={0}
              step="any"
              value={newAmountNaira}
              onChange={(e) => setNewAmountNaira(e.target.value)}
              placeholder="Order Amount (₦, optional if order exists)"
              className="h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-800 focus:bg-white focus:outline-none focus:border-[#6D28D9]"
            />
          </div>
          <textarea
            required
            rows={2}
            value={newComplaint}
            onChange={(e) => setNewComplaint(e.target.value)}
            placeholder="Describe the customer complaint or failed transaction detail..."
            className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 focus:bg-white focus:outline-none focus:border-[#6D28D9]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="h-9 px-3.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isCreating}
              className="h-9 px-4 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {isCreating ? 'Saving...' : 'Create Dispute Case'}
            </button>
          </div>
        </form>
      )}

      {/* Search + Status Filter Pills */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search dispute ID, order ID, customer email/UID, or service..."
            className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:border-[#6D28D9]"
          />
        </div>
        <div className="flex items-center flex-nowrap gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              { id: 'all', label: `All (${disputes.length})` },
              { id: 'pending', label: `Pending (${counts.pending})` },
              { id: 'investigating', label: `Investigating (${counts.investigating})` },
              { id: 'awaiting-owner', label: `Awaiting Owner (${counts.awaitingOwner})` },
              { id: 'resolved', label: `Resolved (${counts.resolved})` },
              { id: 'refunded', label: `Refunded (${counts.refunded})` },
              { id: 'rejected', label: `Rejected (${counts.rejected})` },
            ] as Array<{ id: DisputeFilter; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`h-11 px-3 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                filter === tab.id
                  ? 'bg-[#6D28D9] text-white shadow-2xs'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Primary Disputes Collection Cards */}
      {isLoading && disputes.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center text-xs text-slate-500">
          Loading customer disputes...
        </div>
      ) : filteredDisputes.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-8 text-center space-y-2">
          <Gavel className="w-8 h-8 text-[#7C3AED] mx-auto" />
          <div className="text-sm font-bold text-slate-900">
            No customer disputes match this filter
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Customer complaints and failed SMS or VTU transactions logged into the Disputes Desk will appear here for live provider checks and audited refunds.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredDisputes.map((dispute) => {
            const isBusy = busyDisputeId === dispute.id;
            const isAlreadyRefunded =
              dispute.status === 'Resolved - Refunded' || Boolean(dispute.refundId);
            const isAwaitingOwner = dispute.status === 'Pending Owner Approval';
            const isClosed =
              isAlreadyRefunded ||
              isAwaitingOwner ||
              dispute.status === 'Resolved' ||
              dispute.status === 'Rejected' ||
              dispute.status === 'Rejected by Owner';
            const panelMode =
              activeAction?.disputeId === dispute.id ? activeAction.mode : null;

            return (
              <article
                key={dispute.id}
                className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-2xs space-y-3"
              >
                {/* Top Metadata Row */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-extrabold text-[#1E1B4B]">
                        {dispute.id}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${statusBadgeClass(
                          dispute.status
                        )}`}
                      >
                        {statusDisplayLabel(dispute.status)}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-purple-50 text-[#6D28D9] border border-purple-200/70">
                        {dispute.serviceType}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-slate-100 text-slate-600">
                        {isOwner
                          ? dispute.provider
                          : dispute.orderSource === 'service'
                            ? 'Bills & Data'
                            : 'SMS Service'}
                      </span>
                      {dispute.amountNaira > 0 && (
                        <span className="font-mono text-xs font-extrabold text-rose-700">
                          ₦{dispute.amountNaira.toLocaleString('en-NG')}
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-semibold text-slate-900 break-all">
                        {dispute.customerEmail}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono text-[11px] text-slate-500">
                        UID: {dispute.customerUserId}
                      </span>
                      {isOwner && typeof dispute.customerWalletKobo === 'number' && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-emerald-700">
                            <Wallet className="w-3 h-3" />
                            Wallet: {formatNaira(dispute.customerWalletKobo)}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>
                        Order:{' '}
                        <span className="font-mono font-bold text-slate-700">{dispute.orderId}</span>
                      </span>
                      {dispute.providerOrderId && (
                        <>
                          <span>·</span>
                          <span>
                            {isOwner ? 'Provider Ref:' : 'Service Ref:'}{' '}
                            <span className="font-mono text-slate-700">
                              {dispute.providerOrderId}
                            </span>
                          </span>
                        </>
                      )}
                      <span>·</span>
                      <span>Opened {formatDateTime(dispute.createdAt)}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onCopyText(dispute.orderId, 'Order ID copied')}
                    title="Copy Order ID"
                    className="w-8 h-8 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-500 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Customer Complaint */}
                <div className="bg-slate-50 border border-slate-100 rounded-xl p-3 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Customer Complaint
                  </div>
                  <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap break-words">
                    {dispute.complaint}
                  </p>
                </div>

                {/* Provider Response Log */}
                <div className="bg-[#0F172A] text-slate-100 rounded-xl p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                      {isOwner ? 'Provider Response Code & Log' : 'Service Status & Log'}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      Updated {formatDateTime(dispute.updatedAt)}
                    </span>
                  </div>
                  <pre className="text-[11px] font-mono text-slate-200 whitespace-pre-wrap break-words max-h-28 overflow-y-auto">
                    {dispute.providerResponseLog}
                  </pre>
                </div>

                {/* Resolution / Refund / Rejection Trail */}
                {(dispute.refundId || dispute.resolutionNote || dispute.rejectionReason) && (
                  <div
                    className={`rounded-xl p-3 text-xs border space-y-1 ${
                      dispute.rejectionReason
                        ? 'bg-slate-50 border-slate-200 text-slate-700'
                        : 'bg-emerald-50/70 border-emerald-200/80 text-emerald-900'
                    }`}
                  >
                    <div className="font-extrabold flex flex-wrap items-center gap-2">
                      {dispute.refundId && (
                        <span className="font-mono px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[11px]">
                          {dispute.refundId}
                        </span>
                      )}
                      <span>
                        {dispute.rejectionReason
                          ? 'Dispute Rejected'
                          : dispute.resolutionReason || 'Resolution Summary'}
                      </span>
                      {dispute.handledByName && (
                        <span className="font-normal text-[11px] opacity-75">
                          by {dispute.handledByName}
                        </span>
                      )}
                    </div>
                    <p className="leading-relaxed">
                      {dispute.rejectionReason || dispute.resolutionNote}
                    </p>
                  </div>
                )}

                {/* Staff Action Buttons */}
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void onCheckProviderStatus(dispute)}
                    className="h-9 px-3 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200/80 text-sky-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Activity className="w-3.5 h-3.5" />
                    <span>
                      {isBusy
                        ? 'Checking...'
                        : isOwner
                          ? 'Check Provider Status'
                          : 'Check Service Status'}
                    </span>
                  </button>

                  {!isAlreadyRefunded && !isAwaitingOwner && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openActionPanel(dispute, 'refund')}
                      className={`h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                        panelMode === 'refund'
                          ? isOwner
                            ? 'bg-emerald-700 text-white'
                            : 'bg-amber-700 text-white'
                          : isOwner
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                            : 'bg-amber-600 hover:bg-amber-700 text-white'
                      }`}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{isOwner ? 'Issue Refund' : 'Request Owner Approval'}</span>
                    </button>
                  )}

                  {!isClosed && (
                    <>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openActionPanel(dispute, 'resolve')}
                        className={`h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                          panelMode === 'resolve'
                            ? 'bg-[#6D28D9] text-white'
                            : 'bg-purple-50 hover:bg-purple-100 border border-purple-200 text-[#6D28D9]'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Mark Resolved with Note</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openActionPanel(dispute, 'reject')}
                        className={`h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                          panelMode === 'reject'
                            ? 'bg-rose-700 text-white'
                            : 'bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700'
                        }`}
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject Dispute</span>
                      </button>
                    </>
                  )}
                </div>

                {/* Inline Refund Panel */}
                {panelMode === 'refund' && (
                  <div
                    className={`rounded-2xl p-3.5 space-y-2.5 border ${
                      isOwner
                        ? 'bg-emerald-50/60 border-emerald-200'
                        : 'bg-amber-50/70 border-amber-200'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-xs font-extrabold ${
                          isOwner ? 'text-emerald-900' : 'text-amber-950'
                        }`}
                      >
                        {isOwner
                          ? 'Authorize Audited Owner Refund (Credits Wallet & Logs to refund_logs)'
                          : 'Request Owner Approval (Staff Cannot Credit Wallets — Owner Review Required)'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveAction(null)}
                        className="text-slate-600 hover:text-slate-950 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    {formError && (
                      <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{formError}</span>
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="space-y-1 block">
                        <span className="text-[11px] font-bold text-slate-700">
                          Refund Amount (₦) {dispute.amountNaira > 0 ? `(Max ₦${dispute.amountNaira.toLocaleString('en-NG')})` : ''}
                        </span>
                        <input
                          type="number"
                          min={1}
                          max={dispute.amountNaira > 0 ? dispute.amountNaira : undefined}
                          step="any"
                          value={refundAmount}
                          onChange={(e) => setRefundAmount(e.target.value)}
                          placeholder="Enter Naira amount"
                          className="w-full h-10 px-3 rounded-xl bg-white border border-slate-200 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-emerald-600"
                        />
                      </label>
                      <label className="space-y-1 block">
                        <span className="text-[11px] font-bold text-slate-700">
                          Approved Refund Reason *
                        </span>
                        <select
                          value={refundReason}
                          onChange={(e) => setRefundReason(e.target.value)}
                          className="w-full h-10 px-3 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-800 focus:outline-none focus:border-emerald-600"
                        >
                          {availableRefundReasons.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <label className="space-y-1 block">
                      <span className="text-[11px] font-bold text-slate-700">
                        Required Staff Explanation Notes *
                      </span>
                      <textarea
                        rows={2}
                        value={refundNotes}
                        onChange={(e) => setRefundNotes(e.target.value)}
                        placeholder={
                          isOwner
                            ? 'Explain verification steps (e.g. checked SMSPool status, number expired with 0 SMS received)...'
                            : 'Explain verification steps (e.g. checked order status, number expired with 0 SMS received)...'
                        }
                        className="w-full p-2.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-emerald-600"
                      />
                    </label>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveAction(null)}
                        className="h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setFormError(null);
                          const amt = Number(refundAmount);
                          if (!Number.isFinite(amt) || amt <= 0) {
                            setFormError('Enter a valid positive Naira refund amount.');
                            return;
                          }
                          if (refundNotes.trim().length < 3) {
                            setFormError('Please enter a brief explanation note before continuing.');
                            return;
                          }
                          const ok = await onIssueDisputeRefund({
                            dispute,
                            amountNaira: amt,
                            reason: refundReason,
                            notes: refundNotes.trim(),
                          });
                          if (ok) setActiveAction(null);
                        }}
                        className={`h-9 px-4 rounded-xl text-white text-xs font-bold cursor-pointer disabled:opacity-60 ${
                          isOwner
                            ? 'bg-emerald-600 hover:bg-emerald-700'
                            : 'bg-amber-600 hover:bg-amber-700'
                        }`}
                      >
                        {isBusy
                          ? isOwner
                            ? 'Processing Refund...'
                            : 'Submitting Request...'
                          : isOwner
                            ? 'Approve Refund'
                            : 'Request Owner Approval'}
                      </button>
                    </div>
                  </div>
                )}

                {/* Inline Resolve with Note Panel */}
                {panelMode === 'resolve' && (
                  <div className="bg-purple-50/70 border border-purple-200 rounded-2xl p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-[#1E1B4B]">
                        Mark Dispute Resolved (Reason &amp; Note Required)
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveAction(null)}
                        className="text-purple-700 hover:text-purple-950 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    {formError && (
                      <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                        {formError}
                      </div>
                    )}
                    <select
                      value={resolveReason}
                      onChange={(e) => setResolveReason(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-800 focus:outline-none focus:border-[#6D28D9]"
                    >
                      {RESOLUTION_REASONS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                    <textarea
                      rows={2}
                      value={resolveNote}
                      onChange={(e) => setResolveNote(e.target.value)}
                      placeholder="Enter required internal resolution note explaining how this case was closed..."
                      className="w-full p-2.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-[#6D28D9]"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveAction(null)}
                        className="h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setFormError(null);
                          if (resolveNote.trim().length < 3) {
                            setFormError('Resolution note is required before closing this dispute.');
                            return;
                          }
                          const ok = await onResolveDispute({
                            disputeId: dispute.id,
                            resolutionReason: resolveReason,
                            resolutionNote: resolveNote.trim(),
                          });
                          if (ok) setActiveAction(null);
                        }}
                        className="h-9 px-4 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                      >
                        {isBusy ? 'Saving...' : 'Confirm Resolved'}
                      </button>
                    </div>
                  </div>
                )}

                {/* Inline Reject Panel */}
                {panelMode === 'reject' && (
                  <div className="bg-rose-50/70 border border-rose-200 rounded-2xl p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-rose-900">
                        Reject Dispute (Explanation Required)
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveAction(null)}
                        className="text-rose-700 hover:text-rose-950 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    {formError && (
                      <div className="p-2.5 rounded-xl bg-white border border-rose-300 text-xs font-semibold text-rose-700">
                        {formError}
                      </div>
                    )}
                    <textarea
                      rows={2}
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder='e.g. "Provider confirms SMS was delivered successfully"'
                      className="w-full p-2.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-rose-500"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveAction(null)}
                        className="h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setFormError(null);
                          if (rejectReason.trim().length < 5) {
                            setFormError('Please provide a clear explanation (at least 5 characters).');
                            return;
                          }
                          const ok = await onRejectDispute({
                            disputeId: dispute.id,
                            rejectionReason: rejectReason.trim(),
                          });
                          if (ok) setActiveAction(null);
                        }}
                        className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                      >
                        {isBusy ? 'Rejecting...' : 'Confirm Reject'}
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Existing OTP Dispute Tickets & Refunded Orders */}
      {disputeTickets.length > 0 && (
        <div className="space-y-3 pt-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Related Support Dispute Tickets ({disputeTickets.length})
          </h3>
          {disputeTickets.map(renderTicketCard)}
        </div>
      )}

      {disputeOrders.length > 0 && (
        <div className="space-y-2.5 pt-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Recently Refunded SMS Orders ({disputeOrders.length})
          </h3>
          {disputeOrders.map((ord) => {
            const owner = usersById.get(ord.ownerId);
            return (
              <div
                key={ord.id}
                className="bg-white border border-rose-200/70 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-extrabold text-slate-900">
                      {ord.address}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-rose-50 text-rose-700">
                      {ord.status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500">
                    {ord.platformName} · {ord.region} · {owner?.email || ord.ownerId}
                  </div>
                </div>
                {isOwner && (
                  <span className="font-mono text-xs font-bold text-rose-700">
                    {formatNaira(ord.costCents || 0)}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
