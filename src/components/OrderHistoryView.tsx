import { useState } from 'react';
import { ArrowLeft, Check, Copy, History } from 'lucide-react';
import { COUNTRY_OPTIONS, formatNaira } from '../lib/catalog';
import { formatRelativeTime } from '../lib/codeExtractor';
import type { OrderRecord, VerificationMessage } from '../types';

interface OrderHistoryViewProps {
  orders: OrderRecord[];
  messages: VerificationMessage[];
  onOpenChannel: (channelId: string) => void;
  onCopyToast: (msg: string) => void;
  onGoBuyNumber: () => void;
  onBackHome?: () => void;
}

export function OrderHistoryView({
  orders,
  messages,
  onOpenChannel,
  onCopyToast,
  onGoBuyNumber,
  onBackHome,
}: OrderHistoryViewProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = (e: React.MouseEvent, id: string, text: string, label: string) => {
    e.stopPropagation();
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    onCopyToast(label);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-5 space-y-4 pb-24">
      {onBackHome && (
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 bg-white/90 hover:bg-white rounded-xl shadow-xs text-xs font-semibold text-slate-800 cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Home</span>
        </button>
      )}

      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 font-display">Order History</h1>
          <p className="text-xs text-slate-500">
            All virtual numbers, Naira charges, refunds, and received OTP codes.
          </p>
        </div>

        <button
          type="button"
          onClick={onGoBuyNumber}
          className="px-3.5 py-2 text-xs font-bold text-white bg-[#E11D74] hover:bg-pink-700 rounded-xl whitespace-nowrap cursor-pointer"
        >
          + New Number
        </button>
      </div>

      {orders.length === 0 ? (
        <div className="bg-white border border-slate-200 shadow-xs rounded-2xl p-8 text-center space-y-3">
          <History className="w-8 h-8 text-[#E11D74] mx-auto" />
          <div className="text-sm font-semibold text-slate-900">No orders yet</div>
          <p className="text-xs text-slate-500">
            Rent your first virtual number from Home to see order history here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => {
            const otpMsg = messages.find(
              (m) => m.channelId === order.channelId && Boolean(m.extractedCode)
            );
            const country = COUNTRY_OPTIONS.find((c) => c.code === order.region);
            const statusLabel =
              order.status === 'completed'
                ? 'Completed'
                : order.status === 'refunded'
                  ? 'Refunded'
                  : 'Active';
            const statusClass =
              order.status === 'completed'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : order.status === 'refunded'
                  ? 'bg-red-50 text-red-700 border-red-200'
                  : 'bg-amber-50 text-amber-700 border-amber-200';

            return (
              <div
                key={order.id}
                onClick={() => onOpenChannel(order.channelId)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenChannel(order.channelId);
                  }
                }}
                className="bg-white hover:border-emerald-400 border border-slate-200 shadow-xs rounded-2xl p-4 space-y-3 transition-colors cursor-pointer"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-500 flex-wrap">
                      <span>{country?.flag || '🌐'}</span>
                      <span className="font-semibold text-slate-900">{order.platformName}</span>
                      <span>· {order.region}</span>
                      {order.rentalMode === 'rental_30d' && (
                        <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded">
                          30-Day Rental
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <span className="font-mono font-bold text-sm text-slate-900">
                        {order.address}
                      </span>
                      <button
                        type="button"
                        onClick={(e) =>
                          handleCopy(e, `num-${order.id}`, order.address, 'Number copied')
                        }
                        aria-label={`Copy ${order.address}`}
                        className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
                      >
                        {copiedId === `num-${order.id}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="text-right shrink-0 space-y-1">
                    <span
                      className={`inline-block px-2.5 py-0.5 text-[11px] font-semibold rounded-full border ${statusClass}`}
                    >
                      {statusLabel}
                    </span>
                    <div className="text-xs font-mono font-bold text-slate-900 tabular-nums">
                      {order.costCents === 0 ? 'Free' : formatNaira(order.costCents)}
                    </div>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-3 text-xs">
                  <span className="text-slate-500 font-mono">
                    {formatRelativeTime(order.createdAt)}
                  </span>

                  {otpMsg?.extractedCode ? (
                    <button
                      type="button"
                      onClick={(e) =>
                        handleCopy(
                          e,
                          `otp-${order.id}`,
                          otpMsg.extractedCode || '',
                          'OTP code copied'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 font-mono font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
                    >
                      <span>{otpMsg.extractedCode}</span>
                      {copiedId === `otp-${order.id}` ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  ) : (
                    <span className="text-slate-500">
                      {order.status === 'refunded' ? 'Returned to wallet' : 'Tap to view inbox'}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
