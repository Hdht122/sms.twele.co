import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Check,
  Copy,
  History,
  Receipt,
} from 'lucide-react';
import { COUNTRY_OPTIONS, formatNaira } from '../lib/catalog';
import { formatRelativeTime } from '../lib/codeExtractor';
import {
  OrderReceiptModal,
  ServiceBrandLogo,
  WalletTransactionReceiptModal,
} from './OrderReceiptModal';
import type { OrderRecord, VerificationMessage, WalletTransactionRecord } from '../types';

type HistoryFilter = 'all' | 'sms' | 'deposits' | 'bills';

interface OrderHistoryViewProps {
  orders: OrderRecord[];
  messages: VerificationMessage[];
  walletTransactions?: WalletTransactionRecord[];
  onOpenChannel: (channelId: string) => void;
  onCopyToast: (msg: string) => void;
  onGoBuyNumber: () => void;
  onBackHome?: () => void;
  onReportIssue?: () => void;
}

type UnifiedHistoryItem =
  | { kind: 'sms'; createdAt: string; order: OrderRecord }
  | { kind: 'wallet'; createdAt: string; tx: WalletTransactionRecord };

export function OrderHistoryView({
  orders,
  messages,
  walletTransactions = [],
  onOpenChannel,
  onCopyToast,
  onGoBuyNumber,
  onBackHome,
  onReportIssue,
}: OrderHistoryViewProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<OrderRecord | null>(null);
  const [receiptWalletTx, setReceiptWalletTx] = useState<WalletTransactionRecord | null>(null);
  const [filter, setFilter] = useState<HistoryFilter>('all');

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

  const depositsCount = useMemo(
    () => walletTransactions.filter((t) => t.kind === 'deposit').length,
    [walletTransactions]
  );
  const billsCount = useMemo(
    () => walletTransactions.filter((t) => t.kind === 'bill').length,
    [walletTransactions]
  );

  const visibleItems = useMemo<UnifiedHistoryItem[]>(() => {
    const items: UnifiedHistoryItem[] = [];
    if (filter === 'all' || filter === 'sms') {
      for (const order of orders) {
        items.push({ kind: 'sms', createdAt: order.createdAt, order });
      }
    }
    if (filter === 'all' || filter === 'deposits') {
      for (const tx of walletTransactions) {
        if (tx.kind === 'deposit') {
          items.push({ kind: 'wallet', createdAt: tx.createdAt, tx });
        }
      }
    }
    if (filter === 'all' || filter === 'bills') {
      for (const tx of walletTransactions) {
        if (tx.kind === 'bill') {
          items.push({ kind: 'wallet', createdAt: tx.createdAt, tx });
        }
      }
    }
    items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return items;
  }, [orders, walletTransactions, filter]);

  const filterTabs: Array<{ id: HistoryFilter; label: string; count: number }> = [
    { id: 'all', label: 'All Activity', count: orders.length + walletTransactions.length },
    { id: 'sms', label: 'SMS Numbers', count: orders.length },
    { id: 'deposits', label: 'Deposits', count: depositsCount },
    { id: 'bills', label: 'Bills & Airtime', count: billsCount },
  ];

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
          <h1 className="text-xl font-bold text-slate-900 font-display">
            Transactions &amp; Orders
          </h1>
          <p className="text-xs text-slate-500">
            Wallet deposits, utility bill receipts, and SMS verification history.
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

      {/* Ledger Category Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {filterTabs.map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border whitespace-nowrap cursor-pointer transition-colors ${
                active
                  ? 'bg-[#7C3AED] text-white border-[#7C3AED] shadow-xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-[#C4B5FD]'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${
                  active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {visibleItems.length === 0 ? (
        <div className="bg-white border border-slate-200 shadow-xs rounded-2xl p-8 text-center space-y-3">
          <History className="w-8 h-8 text-[#7C3AED] mx-auto" />
          <div className="text-sm font-semibold text-slate-900">
            {filter === 'deposits'
              ? 'No wallet deposits yet'
              : filter === 'bills'
                ? 'No airtime or bill transactions yet'
                : 'No transactions yet'}
          </div>
          <p className="text-xs text-slate-500">
            {filter === 'deposits'
              ? 'Tap Add Money on Home to fund your wallet via Paystack, Moniepoint, or Crypto.'
              : filter === 'bills'
                ? 'Airtime, mobile data, cable TV, and electricity purchases will appear here.'
                : 'Fund your wallet or buy a virtual number from Home to see transaction receipts here.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleItems.map((item) => {
            if (item.kind === 'wallet') {
              const { tx } = item;
              const isCredit = tx.direction === 'credit';
              const normStatus = tx.status.toLowerCase();
              const isSuccess =
                normStatus === 'success' ||
                normStatus === 'completed' ||
                normStatus === 'credited' ||
                normStatus === 'finished' ||
                normStatus === 'confirmed';
              const isFailed = normStatus === 'failed' || normStatus === 'expired';
              const isRefunded = normStatus === 'refunded';
              const statusLabel = isSuccess
                ? isCredit
                  ? 'Credited'
                  : 'Successful'
                : isRefunded
                  ? 'Refunded'
                  : isFailed
                    ? normStatus === 'expired'
                      ? 'Expired'
                      : 'Failed'
                    : normStatus === 'confirming' || normStatus === 'sending'
                      ? 'Confirming'
                      : 'Pending';
              const statusClass = isSuccess
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : isRefunded
                  ? 'bg-[#F5F3FF] text-[#6D28D9] border-[#DDD6FE]'
                  : isFailed
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200';

              return (
                <div
                  key={tx.id}
                  onClick={() => setReceiptWalletTx(tx)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setReceiptWalletTx(tx);
                    }
                  }}
                  className="bg-white/95 backdrop-blur-xs hover:border-[#7C3AED] border border-purple-100/80 shadow-xs rounded-2xl p-4 space-y-3 transition-colors cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <ServiceBrandLogo
                        serviceName={`${tx.coinSymbol || ''} ${tx.paymentChannel || ''} ${tx.title} ${tx.subtitle} ${tx.serviceCategory || ''}`.trim()}
                        size={40}
                        shape="circle"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 truncate">{tx.title}</div>
                        <div className="text-xs text-slate-500 truncate">{tx.subtitle}</div>
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] font-mono text-slate-400">
                          <span className="truncate max-w-[180px] sm:max-w-[260px]">
                            Ref: {tx.reference}
                          </span>
                          <button
                            type="button"
                            onClick={(e) =>
                              handleCopy(e, `ref-${tx.id}`, tx.reference, 'Reference copied')
                            }
                            aria-label="Copy transaction reference"
                            className="p-0.5 text-slate-400 hover:text-[#7C3AED] cursor-pointer"
                          >
                            {copiedId === `ref-${tx.id}` ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0 space-y-1">
                      <span
                        className={`inline-block px-2.5 py-0.5 text-[11px] font-semibold rounded-full border ${statusClass}`}
                      >
                        {statusLabel}
                      </span>
                      <div
                        className={`text-sm font-mono font-bold tabular-nums flex items-center justify-end gap-0.5 ${
                          isCredit ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {isCredit ? '+' : '-'}
                        {formatNaira(tx.amountKobo)}
                      </div>
                    </div>
                  </div>

                  {tx.fulfillmentCode && (
                    <div className="bg-[#F5F3FF] border border-[#DDD6FE] rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <span className="text-[11px] font-semibold text-[#6D28D9]">
                          {tx.fulfillmentLabel || 'Token / PIN'}:{' '}
                        </span>
                        <span className="font-mono font-bold text-slate-900 break-all">
                          {tx.fulfillmentCode}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) =>
                          handleCopy(
                            e,
                            `code-${tx.id}`,
                            tx.fulfillmentCode || '',
                            'Token copied'
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-lg cursor-pointer shrink-0"
                      >
                        {copiedId === `code-${tx.id}` ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedId === `code-${tx.id}` ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <span className="font-mono">{formatRelativeTime(tx.createdAt)}</span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                      {isCredit ? (
                        <ArrowDownLeft className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <ArrowUpRight className="w-3 h-3 text-[#7C3AED]" />
                      )}
                      <span>{isCredit ? 'Wallet Credit' : 'Wallet Debit'}</span>
                    </span>
                  </div>
                </div>
              );
            }

            const { order } = item;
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
          onReportIssue={onReportIssue}
        />
      )}

      {receiptWalletTx && (
        <WalletTransactionReceiptModal
          transaction={receiptWalletTx}
          onClose={() => setReceiptWalletTx(null)}
          onCopyToast={onCopyToast}
          onReportIssue={onReportIssue}
        />
      )}
    </div>
  );
}
