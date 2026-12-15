import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Copy,
  RefreshCw,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import type { RefundRequestRecord } from './adminTypes';

export interface PendingApprovalsSectionProps {
  requests: RefundRequestRecord[];
  isLoading: boolean;
  busyRequestId: string | null;
  onRefresh: () => Promise<void>;
  onApproveRequest: (request: RefundRequestRecord) => Promise<boolean>;
  onRejectRequest: (request: RefundRequestRecord, rejectionNote: string) => Promise<boolean>;
  onBackToDashboard: () => void;
  onCopyText: (text: string, label: string) => void;
}

type ApprovalFilter = 'pending' | 'all' | 'approved' | 'rejected';

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Recent';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function badgeClass(status: RefundRequestRecord['status']): string {
  if (status === 'Refunded') {
    return 'bg-emerald-50 text-emerald-700 border border-emerald-200/80';
  }
  if (status === 'Rejected by Owner') {
    return 'bg-rose-50 text-rose-700 border border-rose-200/80';
  }
  return 'bg-amber-50 text-amber-800 border border-amber-200/80';
}

export function PendingApprovalsSection({
  requests,
  isLoading,
  busyRequestId,
  onRefresh,
  onApproveRequest,
  onRejectRequest,
  onBackToDashboard,
  onCopyText,
}: PendingApprovalsSectionProps) {
  const [filter, setFilter] = useState<ApprovalFilter>('pending');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectionNote, setRejectionNote] = useState('');

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const r of requests) {
      if (r.status === 'Pending Owner Approval') pending += 1;
      else if (r.status === 'Refunded') approved += 1;
      else if (r.status === 'Rejected by Owner') rejected += 1;
    }
    return { pending, approved, rejected };
  }, [requests]);

  const filtered = useMemo(() => {
    return requests.filter((r) => {
      if (filter === 'pending') return r.status === 'Pending Owner Approval';
      if (filter === 'approved') return r.status === 'Refunded';
      if (filter === 'rejected') return r.status === 'Rejected by Owner';
      return true;
    });
  }, [requests, filter]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setIsRefreshing(false);
    }
  };

  return (
    <section className="space-y-4">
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
              Pending Approvals
            </h2>
            <p className="text-xs text-slate-500 font-medium truncate">
              Owner financial control — approve to credit wallet atomically or reject with zero funds moved
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200/80 text-xs font-bold text-amber-800 tabular-nums">
            {counts.pending} Pending
          </span>
          <button
            type="button"
            disabled={isRefreshing}
            onClick={() => void handleRefresh()}
            aria-label="Refresh pending approvals"
            className="w-9 h-9 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 flex items-center justify-center cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Filter tabs */}
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            { id: 'pending', label: `Pending Owner Approval (${counts.pending})` },
            { id: 'approved', label: `Refunded (${counts.approved})` },
            { id: 'rejected', label: `Rejected (${counts.rejected})` },
            { id: 'all', label: `All (${requests.length})` },
          ] as Array<{ id: ApprovalFilter; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`h-10 px-3.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              filter === tab.id
                ? 'bg-[#6D28D9] text-white shadow-2xs'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {isLoading && requests.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center text-xs text-slate-500">
          Loading refund approval requests...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center space-y-2">
          <ShieldCheck className="w-8 h-8 text-emerald-500 mx-auto" />
          <div className="text-sm font-bold text-slate-900">
            {filter === 'pending'
              ? 'No pending refund approvals right now'
              : 'No refund requests match this filter'}
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Whenever Staff investigates a customer complaint and requests a refund, it queues here with zero wallet credit moved until you explicitly approve it.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((reqItem) => {
            const isBusy = busyRequestId === reqItem.id;
            const isPending = reqItem.status === 'Pending Owner Approval';
            const isRejectOpen = rejectingId === reqItem.id;

            return (
              <article
                key={reqItem.id}
                className={`bg-white rounded-2xl p-4 shadow-2xs space-y-3 border ${
                  isPending ? 'border-amber-200' : 'border-slate-200/80'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-extrabold text-[#1E1B4B]">
                        {reqItem.id}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${badgeClass(
                          reqItem.status
                        )}`}
                      >
                        {reqItem.status}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-purple-50 text-[#6D28D9] border border-purple-200/70">
                        {reqItem.serviceType}
                      </span>
                      <span className="font-mono text-sm font-extrabold text-amber-700">
                        ₦{reqItem.amountNaira.toLocaleString('en-NG')}
                      </span>
                    </div>

                    <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>
                        Customer:{' '}
                        <strong className="text-slate-900">{reqItem.customerEmail || reqItem.maskedCustomerEmail}</strong>
                      </span>
                      <span className="text-slate-300">·</span>
                      <span>
                        Order:{' '}
                        <span className="font-mono font-bold text-slate-800">{reqItem.orderId}</span>
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>
                        Requested by{' '}
                        <strong className="text-slate-700">{reqItem.requestedByName}</strong> (
                        {reqItem.requestedByEmail})
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatDateTime(reqItem.createdAt)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onCopyText(reqItem.orderId, 'Order reference copied')}
                    title="Copy Order Reference"
                    className="w-8 h-8 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-500 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="bg-slate-50 border border-slate-100 rounded-xl p-3 space-y-1">
                  <div className="text-[11px] font-bold text-slate-700">
                    Reason: <span className="text-[#6D28D9]">{reqItem.reason}</span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap break-words">
                    {reqItem.notes}
                  </p>
                </div>

                {reqItem.status === 'Refunded' && (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200/80 px-3 py-2 text-xs text-emerald-800 flex flex-wrap items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="font-bold">Approved &amp; Credited</span>
                    {reqItem.refundId && (
                      <span className="font-mono px-1.5 py-0.5 rounded bg-emerald-100 text-[11px]">
                        {reqItem.refundId}
                      </span>
                    )}
                    {reqItem.reviewedAt && (
                      <span className="text-[11px] opacity-80">
                        · {formatDateTime(reqItem.reviewedAt)}
                      </span>
                    )}
                  </div>
                )}

                {reqItem.status === 'Rejected by Owner' && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200/80 px-3 py-2 text-xs text-rose-800 space-y-0.5">
                    <div className="font-bold flex items-center gap-1.5">
                      <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>Rejected by Owner (Zero Funds Moved)</span>
                    </div>
                    {reqItem.rejectionNote && <p className="text-[11px]">{reqItem.rejectionNote}</p>}
                  </div>
                )}

                {isPending && (
                  <div className="pt-1 border-t border-slate-100 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void onApproveRequest(reqItem)}
                        className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{isBusy ? 'Processing...' : 'Approve Refund'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          if (isRejectOpen) {
                            setRejectingId(null);
                          } else {
                            setRejectingId(reqItem.id);
                            setRejectionNote('');
                          }
                        }}
                        className="h-9 px-4 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject Refund</span>
                      </button>
                    </div>

                    {isRejectOpen && (
                      <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-rose-900">
                            Decline Refund Request (Zero Money Moves)
                          </span>
                          <button
                            type="button"
                            onClick={() => setRejectingId(null)}
                            className="text-rose-700 hover:text-rose-950 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          value={rejectionNote}
                          onChange={(e) => setRejectionNote(e.target.value)}
                          placeholder="Optional note explaining why this refund request was declined..."
                          className="w-full p-2.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-rose-500"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setRejectingId(null)}
                            className="h-8 px-3 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              const ok = await onRejectRequest(reqItem, rejectionNote.trim());
                              if (ok) {
                                setRejectingId(null);
                                setRejectionNote('');
                              }
                            }}
                            className="h-8 px-3.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                          >
                            {isBusy ? 'Rejecting...' : 'Confirm Reject'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
