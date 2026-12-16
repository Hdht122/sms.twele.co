import { useState } from 'react';
import { ArrowLeft, Check, Copy, History, Receipt } from 'lucide-react';
import { COUNTRY_OPTIONS, formatNaira } from '../lib/catalog';
import { formatRelativeTime } from '../lib/codeExtractor';
import { OrderReceiptModal, ServiceBrandLogo } from './OrderReceiptModal';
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
  const [receiptOrder, setReceiptOrder] = useState<OrderRecord | null>(null);

  const handleCopy = (e: React.MouseEvent, id: string, text: string, label: string) => {
    e.stopPropagation();
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    onCopyToast(label);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const activeReceiptMessage = receiptOrder
    ? messages.find(
        (m) => m.channelId === receiptOrder.channelId && Boolean(m.extractedCode)
      ) || null
    : null;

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
            Tap any order to view its official TweleSMS receipt, OTP code, or refund status.
          </p>
        </div>

        <button
          type="button"
          onClick={onGoBuyNumber}
          className="px-3.5 py-2 text-xs font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl whitespace-nowrap cursor-pointer transition-colors"
        >
          + New Number
        </button>
      </div>

      {orders.length === 0 ? (
        <div className="bg-white border border-slate-200 shadow-xs rounded-2xl p-8 text-center space-y-3">
          <History className="w-8 h-8 text-[#7C3AED] mx-auto" />
          <div className="text-sm font-semibold text-slate-900">No orders yet</div>
          <p className="text-xs text-slate-500">
            Rent your first virtual number from Home to see order receipts here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => {
            const otpMsg = messages.find(
              (m) => m.channelId === order.channelId && Boolean(m.extractedCode)
            );
            const country = COUNTRY_OPTIONS.find((c) => c.code === order.region);
            const isRefunded = order.status === 'refunded';
            const isSuccessful = order.status === 'completed' || Boolean(otpMsg?.extractedCode);
            const statusLabel = isRefunded
              ? 'Refunded to Wallet'
              : isSuccessful
                ? 'Successful'
                : 'Waiting for SMS';
            const statusClass = isRefunded
              ? 'bg-[#F5F3FF] text-[#6D28D9] border-[#DDD6FE]'
              : isSuccessful
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200';

            return (
              <div
                key={order.id}
                onClick={() => setReceiptOrder(order)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setReceiptOrder(order);
                  }
                }}
                className="bg-white hover:border-[#7C3AED] border border-slate-200 shadow-xs rounded-2xl p-4 space-y-3 transition-colors cursor-pointer"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-500 flex-wrap">
                      <ServiceBrandLogo serviceName={order.platformName} size={22} />
                      <span className="font-bold text-slate-900">{order.platformName}</span>
                      <span>
                        · {country?.flag || '🌐'} {order.region}
                      </span>
                      {order.rentalMode === 'rental_30d' && (
                        <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-[#F5F3FF] text-[#6D28D9] border border-[#DDD6FE] rounded">
                          30-Day Rental
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <span className="font-mono font-bold text-sm text-slate-900">
                        {order.address}
                      </span>
                      <button
                        type="button"
                        onClick={(e) =>
                          handleCopy(e, `num-${order.id}`, order.address, 'Number copied')
                        }
                        aria-label={`Copy ${order.address}`}
                        className="p-1 text-slate-400 hover:text-[#7C3AED] cursor-pointer"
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

                <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap text-xs">
                  <span className="text-slate-500 font-mono">
                    {formatRelativeTime(order.createdAt)}
                  </span>

                  <div className="flex items-center gap-2">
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
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 font-mono font-bold text-[#6D28D9] bg-[#F5F3FF] border border-[#DDD6FE] hover:bg-purple-100 rounded-lg cursor-pointer"
                      >
                        <span>{otpMsg.extractedCode}</span>
                        {copiedId === `otp-${order.id}` ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3 text-[#7C3AED]" />
                        )}
                      </button>
                    ) : !isRefunded ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenChannel(order.channelId);
                        }}
                        className="px-2.5 py-1 text-[11px] font-bold text-[#6D28D9] bg-[#F5F3FF] border border-[#DDD6FE] hover:bg-purple-100 rounded-lg cursor-pointer"
                      >
                        Open Inbox
                      </button>
                    ) : null}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setReceiptOrder(order);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                    >
                      <Receipt className="w-3 h-3 text-[#7C3AED]" />
                      <span>Receipt</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {receiptOrder && (
        <OrderReceiptModal
          order={receiptOrder}
          otpMessage={activeReceiptMessage}
          onClose={() => setReceiptOrder(null)}
          onCopyToast={onCopyToast}
        />
      )}
    </div>
  );
}
