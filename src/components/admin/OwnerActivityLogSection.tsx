import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Copy,
  FileCheck2,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import type { RefundAuditRecord, StaffActivityLogRecord } from './adminTypes';

export interface OwnerActivityLogSectionProps {
  logs: StaffActivityLogRecord[];
  refundAudits: RefundAuditRecord[];
  isLoading: boolean;
  onRefresh: () => Promise<void>;
  onBackToDashboard: () => void;
  onCopyText: (text: string, label: string) => void;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Recent';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function OwnerActivityLogSection({
  logs,
  refundAudits,
  isLoading,
  onRefresh,
  onBackToDashboard,
  onCopyText,
}: OwnerActivityLogSectionProps) {
  const [tab, setTab] = useState<'activity' | 'refunds'>('activity');
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.staffName.toLowerCase().includes(q) ||
        l.staffEmail.toLowerCase().includes(q) ||
        l.targetUser.toLowerCase().includes(q) ||
        l.transactionRef.toLowerCase().includes(q) ||
        l.reason.toLowerCase().includes(q)
    );
  }, [logs, search]);

  const filteredRefunds = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return refundAudits;
    return refundAudits.filter(
      (r) =>
        r.refundId.toLowerCase().includes(q) ||
        r.orderId.toLowerCase().includes(q) ||
        r.transactionRef.toLowerCase().includes(q) ||
        r.customerEmail.toLowerCase().includes(q) ||
        r.customerUid.toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q) ||
        r.notes.toLowerCase().includes(q) ||
        r.staffEmail.toLowerCase().includes(q)
    );
  }, [refundAudits, search]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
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
              Staff Activity Log
            </h2>
            <p className="text-xs text-slate-500 font-medium truncate">
              Immutable Owner-only security audit trail of staff refunds, dispute actions, and order changes
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="px-2.5 py-1.5 rounded-xl bg-purple-50 border border-purple-200 text-[11px] font-bold text-[#6D28D9] inline-flex items-center gap-1">
            <Lock className="w-3 h-3" />
            <span>Immutable · Owner Only</span>
          </span>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleRefresh()}
            aria-label="Refresh staff activity logs"
            className="w-9 h-9 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 flex items-center justify-center cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Sub-tabs + Search */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="flex gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setTab('activity')}
            className={`h-11 px-4 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'activity'
                ? 'bg-[#6D28D9] text-white shadow-2xs'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Staff Activity ({logs.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('refunds')}
            className={`h-11 px-4 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'refunds'
                ? 'bg-[#6D28D9] text-white shadow-2xs'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <FileCheck2 className="w-3.5 h-3.5" />
            <span>Refund Logs ({refundAudits.length})</span>
          </button>
        </div>

        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              tab === 'activity'
                ? 'Search staff email, action, customer, or reference...'
                : 'Search refund ID, order ID, customer, staff email, or reason...'
            }
            className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:border-[#6D28D9]"
          />
        </div>
      </div>

      {isLoading && logs.length === 0 && refundAudits.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center text-xs text-slate-500">
          Loading immutable security records...
        </div>
      ) : tab === 'activity' ? (
        filteredLogs.length === 0 ? (
          <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center space-y-2">
            <ShieldAlert className="w-8 h-8 text-purple-400 mx-auto" />
            <div className="text-sm font-bold text-slate-900">
              No sensitive staff activity recorded yet
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Every refund issued, dispute resolution, wallet adjustment, or order status change by Staff is permanently logged here and emailed to the Owner.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredLogs.map((entry) => (
              <article
                key={entry.id}
                className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-2xs space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-extrabold text-slate-900">{entry.action}</span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                        entry.staffRole === 'owner'
                          ? 'bg-purple-50 text-[#6D28D9] border border-purple-200/70'
                          : 'bg-amber-50 text-amber-800 border border-amber-200/70'
                      }`}
                    >
                      {entry.staffRole}
                    </span>
                    {entry.amount !== null && entry.amount > 0 && (
                      <span className="font-mono text-xs font-extrabold text-rose-700">
                        ₦{entry.amount.toLocaleString('en-NG')}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-medium text-slate-400">
                    {formatDateTime(entry.timestamp)}
                  </span>
                </div>

                <p className="text-xs text-slate-700 leading-relaxed break-words">
                  {entry.reason || 'No additional notes'}
                </p>

                <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-1 border-t border-slate-100">
                  <span>
                    Actor: <strong className="text-slate-700">{entry.staffName}</strong> (
                    {entry.staffEmail})
                  </span>
                  <span>·</span>
                  <span>
                    Target: <span className="font-mono text-slate-700">{entry.targetUser}</span>
                  </span>
                  {entry.transactionRef && (
                    <>
                      <span>·</span>
                      <button
                        type="button"
                        onClick={() => onCopyText(entry.transactionRef, 'Reference copied')}
                        className="font-mono text-[#6D28D9] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>{entry.transactionRef}</span>
                        <Copy className="w-3 h-3" />
                      </button>
                    </>
                  )}
                  <span>·</span>
                  <span className="font-mono text-slate-400">IP: {entry.ipAddress}</span>
                </div>
              </article>
            ))}
          </div>
        )
      ) : filteredRefunds.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center space-y-2">
          <FileCheck2 className="w-8 h-8 text-emerald-500 mx-auto" />
          <div className="text-sm font-bold text-slate-900">No immutable refund logs yet</div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Every authorized refund creates an immutable entry in <code className="font-mono">refund_logs</code> with full transaction references, staff attribution, and notes.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredRefunds.map((ref) => (
            <article
              key={ref.refundId}
              className="bg-white border border-emerald-200/70 rounded-2xl p-4 shadow-2xs space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-md">
                    {ref.refundId}
                  </span>
                  <span className="font-mono text-sm font-extrabold text-slate-900">
                    ₦{ref.amountRefunded.toLocaleString('en-NG')}
                  </span>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-purple-50 text-[#6D28D9]">
                    {ref.reason}
                  </span>
                </div>
                <span className="text-[11px] font-medium text-slate-400">
                  {formatDateTime(ref.timestamp)}
                </span>
              </div>

              {ref.notes && (
                <p className="text-xs text-slate-700 bg-slate-50 border border-slate-100 rounded-xl p-2.5 break-words">
                  {ref.notes}
                </p>
              )}

              <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-1 border-t border-slate-100">
                <span>
                  Order: <span className="font-mono font-bold text-slate-700">{ref.orderId}</span>
                </span>
                <span>·</span>
                <span>
                  Tx Ref: <span className="font-mono text-slate-700">{ref.transactionRef}</span>
                </span>
                <span>·</span>
                <span>
                  Customer:{' '}
                  <strong className="text-slate-700">
                    {ref.customerEmail || ref.maskedCustomerEmail}
                  </strong>{' '}
                  ({ref.customerUid})
                </span>
                <span>·</span>
                <span>
                  Authorized by:{' '}
                  <strong className="text-slate-700">{ref.staffAdminName}</strong> (
                  {ref.staffEmail} · {ref.staffAdminRole})
                </span>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
