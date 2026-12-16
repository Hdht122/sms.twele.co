import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  RefreshCw,
  Search,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import type { OrderRecord, PlatformSettings, UserProfile } from '../../types';
import { ServiceBrandLogo } from '../OrderReceiptModal';
import {
  adminApiFetch,
  isWithinDateRange,
  sanitizeAdminError,
  type AdminPaymentRecord,
  type AdminServiceOrderRecord,
  type DateRangeKey,
  type DirectoryEntry,
  type OwnerPayoutRequestRecord,
  type OwnerProfitDashboardResponse,
  type OwnerProfitLedgerEntry,
  type SmsBalanceInfo,
} from './adminTypes';

export interface ProfitBreakdownSectionProps {
  ownerProfitData: OwnerProfitDashboardResponse | null;
  orders: OrderRecord[];
  serviceOrders: AdminServiceOrderRecord[];
  payments: AdminPaymentRecord[];
  users: UserProfile[];
  usersById: Map<string, DirectoryEntry>;
  platformSettings: PlatformSettings;
  smsBalance?: SmsBalanceInfo | null;
  hideBalance: boolean;
  onToggleHideBalance: () => void;
  isLoading: boolean;
  onRefresh: () => Promise<void> | void;
  onOpenPricing: () => void;
  onBackToDashboard: () => void;
  onCopyToast?: (msg: string) => void;
}

export interface ProfitSummarySnapshot {
  totalGainKobo: number;
  smsGainKobo: number;
  vtuGainKobo: number;
  serviceGainKobo: number;
  grossCustomerSalesKobo: number;
  providerCostKobo: number;
  smsOrdersCount: number;
  serviceOrdersCount: number;
  totalCompletedOrders: number;
  walletDepositsKobo: number;
  walletDepositsCount: number;
  totalUserWalletHoldingsKobo: number;
}

export function formatNairaProfit(kobo: number): string {
  const naira = Math.round(Math.max(0, kobo) / 100);
  return `₦${naira.toLocaleString()}`;
}

export function computeSmsOrderProfitKobo(order: OrderRecord, defaultMarkupNgn: number): number {
  // STRICT RULE: ONLY completed (SUCCESSFUL) orders generate profit.
  if (order.status !== 'completed') {
    return 0;
  }
  const customerPaidKobo = Math.max(0, Math.round(order.costCents || 0));
  if (customerPaidKobo <= 0) return 0;

  if (typeof order.wholesaleKobo === 'number' && Number.isFinite(order.wholesaleKobo) && order.wholesaleKobo >= 0) {
    return Math.max(0, customerPaidKobo - Math.round(order.wholesaleKobo));
  }
  if (typeof order.markupKobo === 'number' && Number.isFinite(order.markupKobo) && order.markupKobo >= 0) {
    return Math.min(customerPaidKobo, Math.round(order.markupKobo));
  }
  const fallbackKobo = Math.max(0, Math.round(defaultMarkupNgn * 100));
  return Math.min(customerPaidKobo, fallbackKobo);
}

export function computeServiceOrderProfitKobo(order: AdminServiceOrderRecord): number {
  // STRICT RULE: ONLY completed (SUCCESSFUL) orders generate profit.
  if (order.status !== 'completed') return 0;
  const paid = Math.max(0, Math.round(order.costKobo || 0));
  if (paid <= 0) return 0;
  if (order.category === 'airtime') return Math.round(paid * 0.03);
  if (order.category === 'data') return Math.round(paid * 0.06);
  if (order.category === 'bills') return Math.min(paid, 10_000);
  return Math.round(paid * 0.04);
}

export function summarizeProfitMetrics(input: {
  orders: OrderRecord[];
  serviceOrders: AdminServiceOrderRecord[];
  payments: AdminPaymentRecord[];
  users: UserProfile[];
  dateRange: DateRangeKey;
  defaultMarkupNgn: number;
}): ProfitSummarySnapshot {
  const { orders, serviceOrders, payments, users, dateRange, defaultMarkupNgn } = input;

  // STRICT RULE: ONLY completed (SUCCESSFUL) orders are counted in profit metrics
  const successfulSms = orders.filter(
    (o) => o.status === 'completed' && isWithinDateRange(o.createdAt, dateRange)
  );
  const successfulServices = serviceOrders.filter(
    (s) => s.status === 'completed' && isWithinDateRange(s.createdAt, dateRange)
  );
  const rangedDeposits = payments.filter(
    (p) =>
      (p.status === 'credited' || p.status === 'success' || p.status === 'completed') &&
      isWithinDateRange(p.createdAt, dateRange)
  );

  let smsGainKobo = 0;
  let smsGrossKobo = 0;
  for (const ord of successfulSms) {
    smsGrossKobo += Math.max(0, ord.costCents || 0);
    smsGainKobo += computeSmsOrderProfitKobo(ord, defaultMarkupNgn);
  }

  let vtuGainKobo = 0;
  let serviceGainKobo = 0;
  let serviceGrossKobo = 0;
  for (const svc of successfulServices) {
    serviceGrossKobo += Math.max(0, svc.costKobo || 0);
    const gain = computeServiceOrderProfitKobo(svc);
    if (svc.serviceKind === 'airtime-bills') {
      vtuGainKobo += gain;
    } else {
      serviceGainKobo += gain;
    }
  }

  const grossCustomerSalesKobo = smsGrossKobo + serviceGrossKobo;
  const totalGainKobo = smsGainKobo + vtuGainKobo + serviceGainKobo;
  const providerCostKobo = Math.max(0, grossCustomerSalesKobo - totalGainKobo);
  const walletDepositsKobo = rangedDeposits.reduce(
    (sum, p) => sum + Math.max(0, p.amountKobo || Math.round((p.amountNaira || 0) * 100)),
    0
  );
  const totalUserWalletHoldingsKobo = users.reduce(
    (sum, u) => sum + Math.max(0, u.balanceCents || 0),
    0
  );

  return {
    totalGainKobo,
    smsGainKobo,
    vtuGainKobo,
    serviceGainKobo,
    grossCustomerSalesKobo,
    providerCostKobo,
    smsOrdersCount: successfulSms.length,
    serviceOrdersCount: successfulServices.length,
    totalCompletedOrders: successfulSms.length + successfulServices.length,
    walletDepositsKobo,
    walletDepositsCount: rangedDeposits.length,
    totalUserWalletHoldingsKobo,
  };
}

function formatDateTime(iso: string): { date: string; time: string } {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) {
    return { date: '—', time: '' };
  }
  return {
    date: dt.toLocaleDateString('en-NG', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }),
    time: dt.toLocaleTimeString('en-NG', {
      hour: '2-digit',
      minute: '2-digit',
    }),
  };
}

function resolveRegionFlagFallback(regionRaw: string): { code: string; flag: string } {
  const key = (regionRaw || '').trim().toLowerCase();
  if (key.includes('united states') || key === 'us' || key === 'usa') return { code: 'US', flag: '🇺🇸' };
  if (key.includes('united kingdom') || key === 'uk' || key === 'gb') return { code: 'GB', flag: '🇬🇧' };
  if (key.includes('nigeria') || key === 'ng') return { code: 'NG', flag: '🇳🇬' };
  if (key.includes('canada') || key === 'ca') return { code: 'CA', flag: '🇨🇦' };
  if (key.includes('germany') || key === 'de') return { code: 'DE', flag: '🇩🇪' };
  if (key.includes('france') || key === 'fr') return { code: 'FR', flag: '🇫🇷' };
  if (key.includes('netherlands') || key === 'nl') return { code: 'NL', flag: '🇳🇱' };
  if (key.includes('south africa') || key === 'za') return { code: 'ZA', flag: '🇿🇦' };
  if (key.includes('ghana') || key === 'gh') return { code: 'GH', flag: '🇬🇭' };
  if (key.includes('kenya') || key === 'ke') return { code: 'KE', flag: '🇰🇪' };
  return { code: (regionRaw || 'GL').slice(0, 4).toUpperCase(), flag: '🌍' };
}

export function ProfitBreakdownSection({
  ownerProfitData,
  orders,
  serviceOrders,
  payments,
  platformSettings,
  smsBalance,
  hideBalance,
  onToggleHideBalance,
  isLoading,
  onRefresh,
  onBackToDashboard,
  onCopyToast,
}: ProfitBreakdownSectionProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedRef, setCopiedRef] = useState<string | null>(null);

  // Quick Action Modals
  const [isPayoutModalOpen, setIsPayoutModalOpen] = useState(false);
  const [isReceiveModalOpen, setIsReceiveModalOpen] = useState(false);

  // Payout Form State
  const [payoutAmountNgn, setPayoutAmountNgn] = useState('');
  const [payoutBankName, setPayoutBankName] = useState<string>(platformSettings.bankName || 'Moniepoint');
  const [payoutAccountNumber, setPayoutAccountNumber] = useState('');
  const [payoutAccountName, setPayoutAccountName] = useState('');
  const [payoutNote, setPayoutNote] = useState('');
  const [payoutSubmitting, setPayoutSubmitting] = useState(false);
  const [payoutError, setPayoutError] = useState<string | null>(null);
  const [payoutSuccessMsg, setPayoutSuccessMsg] = useState<string | null>(null);
  const [localPayouts, setLocalPayouts] = useState<OwnerPayoutRequestRecord[]>([]);

  // Build strict SUCCESSFUL-only ledger (prefers authoritative backend ledger, falls back to local completed-only orders)
  const ledgerRows = useMemo<OwnerProfitLedgerEntry[]>(() => {
    if (ownerProfitData && Array.isArray(ownerProfitData.ledger)) {
      return ownerProfitData.ledger;
    }

    const fallbackRows: OwnerProfitLedgerEntry[] = [];
    for (const ord of orders) {
      if (ord.status !== 'completed') continue;
      const customerPaidKobo = Math.max(0, Math.round(ord.costCents || 0));
      if (customerPaidKobo <= 0) continue;
      const netProfitKobo = computeSmsOrderProfitKobo(ord, platformSettings.markupNgn);
      const providerCostKobo = Math.max(0, customerPaidKobo - netProfitKobo);
      const meta = resolveRegionFlagFallback(ord.region);
      fallbackRows.push({
        id: ord.id,
        orderReferenceId: ord.id,
        serviceName: ord.platformName || 'SMS Verification',
        serviceType: 'sms',
        countryCode: meta.code,
        countryFlag: meta.flag,
        customerPaidKobo,
        providerCostKobo,
        netProfitKobo,
        recordedAt: ord.createdAt,
        provider: 'smspool',
      });
    }

    for (const svc of serviceOrders) {
      if (svc.status !== 'completed') continue;
      const customerPaidKobo = Math.max(0, Math.round(svc.costKobo || 0));
      if (customerPaidKobo <= 0) continue;
      const netProfitKobo = computeServiceOrderProfitKobo(svc);
      const providerCostKobo = Math.max(0, customerPaidKobo - netProfitKobo);
      fallbackRows.push({
        id: svc.id,
        orderReferenceId: svc.orderId || svc.id,
        serviceName: svc.title || 'Utility Service',
        serviceType: svc.serviceKind === 'airtime-bills' ? 'vtu' : 'service',
        countryCode: 'NG',
        countryFlag: '🇳🇬',
        customerPaidKobo,
        providerCostKobo,
        netProfitKobo,
        recordedAt: svc.createdAt,
        provider: svc.provider || 'clubkonnect',
      });
    }

    return fallbackRows.sort(
      (a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime()
    );
  }, [ownerProfitData, orders, serviceOrders, platformSettings.markupNgn]);

  const summary = useMemo(() => {
    if (ownerProfitData?.summary) {
      return ownerProfitData.summary;
    }
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    let todayProfitKobo = 0;
    let weekProfitKobo = 0;
    let allTimeProfitKobo = 0;
    for (const row of ledgerRows) {
      allTimeProfitKobo += row.netProfitKobo;
      const ts = new Date(row.recordedAt).getTime();
      if (Number.isFinite(ts)) {
        if (now - ts <= dayMs) todayProfitKobo += row.netProfitKobo;
        if (now - ts <= 7 * dayMs) weekProfitKobo += row.netProfitKobo;
      }
    }
    return {
      todayProfitKobo,
      weekProfitKobo,
      allTimeProfitKobo,
      totalSuccessfulOrders: ledgerRows.length,
      totalPayoutsKobo: 0,
      availableProfitBalanceKobo: allTimeProfitKobo,
    };
  }, [ownerProfitData, ledgerRows]);

  const mergedPayoutRequests = useMemo(() => {
    const serverList = ownerProfitData?.payoutRequests || [];
    const seen = new Set<string>();
    const combined: OwnerPayoutRequestRecord[] = [];
    for (const item of [...localPayouts, ...serverList]) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        combined.push(item);
      }
    }
    return combined;
  }, [localPayouts, ownerProfitData?.payoutRequests]);

  const incomingPayments = useMemo(() => {
    if (ownerProfitData?.incomingPayments) {
      return ownerProfitData.incomingPayments;
    }
    let totalCreditedKobo = 0;
    let todayCreditedKobo = 0;
    let paystackKobo = 0;
    let monnifyKobo = 0;
    let nowpaymentsKobo = 0;
    const recent: Array<{
      id: string;
      reference: string;
      email: string;
      providerLabel: string;
      amountKobo: number;
      createdAt: string;
    }> = [];
    const dayAgo = Date.now() - 24 * 60 * 60 * 1000;

    for (const p of payments) {
      if (p.status !== 'credited' && p.status !== 'success' && p.status !== 'completed') continue;
      const amt = Math.max(0, p.amountKobo || Math.round((p.amountNaira || 0) * 100));
      totalCreditedKobo += amt;
      if (new Date(p.createdAt).getTime() >= dayAgo) todayCreditedKobo += amt;
      if (p.provider === 'monnify') monnifyKobo += amt;
      else if (p.provider === 'nowpayments') nowpaymentsKobo += amt;
      else paystackKobo += amt;
      recent.push({
        id: p.id,
        reference: p.reference,
        email: p.email,
        providerLabel: p.providerLabel,
        amountKobo: amt,
        createdAt: p.createdAt,
      });
    }

    return {
      totalCreditedKobo,
      todayCreditedKobo,
      paystackKobo,
      monnifyKobo,
      nowpaymentsKobo,
      recent: recent.slice(0, 20),
    };
  }, [ownerProfitData?.incomingPayments, payments]);

  const filteredLedger = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return ledgerRows;
    return ledgerRows.filter(
      (row) =>
        row.serviceName.toLowerCase().includes(q) ||
        row.orderReferenceId.toLowerCase().includes(q) ||
        row.countryCode.toLowerCase().includes(q)
    );
  }, [ledgerRows, searchQuery]);

  const formatMoney = (kobo: number) => (hideBalance ? '₦••••••' : formatNairaProfit(kobo));

  const handleCopyRef = (ref: string) => {
    void navigator.clipboard?.writeText(ref).catch(() => {});
    setCopiedRef(ref);
    onCopyToast?.('Order reference copied');
    window.setTimeout(() => setCopiedRef((prev) => (prev === ref ? null : prev)), 1500);
  };

  const handleExportCsv = () => {
    const headers = [
      'Date & Time',
      'Service',
      'Country',
      'Order Reference ID',
      'Customer Paid (NGN)',
      'Provider Cost (NGN)',
      'Net Profit (NGN)',
    ];
    const csvRows = [
      headers.join(','),
      ...filteredLedger.map((r) =>
        [
          `"${new Date(r.recordedAt).toISOString()}"`,
          `"${r.serviceName.replace(/"/g, '""')}"`,
          `"${r.countryCode}"`,
          `"${r.orderReferenceId}"`,
          Math.round(r.customerPaidKobo / 100),
          Math.round(r.providerCostKobo / 100),
          Math.round(r.netProfitKobo / 100),
        ].join(',')
      ),
    ];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `twelesms-profit-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSubmitPayout = async (e: FormEvent) => {
    e.preventDefault();
    setPayoutError(null);
    setPayoutSuccessMsg(null);
    const amountNum = Number(payoutAmountNgn.replace(/,/g, '').trim());
    if (!Number.isFinite(amountNum) || amountNum < 100) {
      setPayoutError('Enter a valid amount of at least ₦100.');
      return;
    }
    if (!payoutBankName.trim() || !payoutAccountNumber.trim() || !payoutAccountName.trim()) {
      setPayoutError('Please fill in bank name, account number, and account name.');
      return;
    }

    setPayoutSubmitting(true);
    try {
      const res = await adminApiFetch<{ ok?: boolean; payout?: OwnerPayoutRequestRecord }>(
        '/api/admin/owner/payout-requests',
        {
          method: 'POST',
          body: JSON.stringify({
            amountNgn: Math.round(amountNum),
            bankName: payoutBankName.trim(),
            accountNumber: payoutAccountNumber.trim(),
            accountName: payoutAccountName.trim(),
            note: payoutNote.trim(),
          }),
        }
      );
      if (res.payout) {
        setLocalPayouts((prev) => [res.payout!, ...prev]);
      }
      setPayoutSuccessMsg(
        `Payout of ₦${Math.round(amountNum).toLocaleString()} recorded (${res.payout?.reference || 'Saved'}).`
      );
      setPayoutAmountNgn('');
      setPayoutNote('');
      onCopyToast?.('Owner payout recorded');
      void onRefresh();
    } catch (err) {
      setPayoutError(sanitizeAdminError(err, 'Unable to record payout right now.'));
    } finally {
      setPayoutSubmitting(false);
    }
  };

  const smsProviderBalanceText =
    ownerProfitData?.providerBalances?.smspool?.formatted ||
    (smsBalance?.available ? smsBalance.formatted : 'Unavailable');

  const ckProviderBalance = ownerProfitData?.providerBalances?.clubkonnect;

  return (
    <div className="space-y-5 pb-12">
      {/* Top Breadcrumb Bar */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToDashboard}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Dashboard</span>
        </button>

        <button
          type="button"
          onClick={() => void onRefresh()}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-[#F5F3FF] hover:border-[#DDD6FE] hover:text-[#6D28D9] text-xs font-bold text-slate-700 cursor-pointer transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Header Section: Profit Title, Total Balance Display with Synchronized Eye Toggle, and Two Quick Action Buttons */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#7C3AED] via-[#6D28D9] to-[#4C1D95] text-white p-5 sm:p-7 shadow-xl shadow-purple-700/15">
        <div className="relative z-10 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="text-sm sm:text-base font-bold text-purple-100 tracking-wide">
                  Profit
                </span>
                <button
                  type="button"
                  onClick={onToggleHideBalance}
                  aria-label={hideBalance ? 'Show profit balance' : 'Hide profit balance'}
                  className="w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 text-white inline-flex items-center justify-center transition-colors cursor-pointer"
                >
                  {hideBalance ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <div className="text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums">
                {formatMoney(summary.allTimeProfitKobo)}
              </div>
              <p className="text-xs text-purple-200 font-medium">
                Net profit from successful completed orders only
              </p>
            </div>

            <div className="hidden sm:flex items-center justify-center w-12 h-12 rounded-2xl bg-white/15 border border-white/20 shrink-0">
              <TrendingUp className="w-6 h-6 text-white" />
            </div>
          </div>

          {/* Two Quick Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                setPayoutError(null);
                setPayoutSuccessMsg(null);
                setIsPayoutModalOpen(true);
              }}
              className="flex items-center justify-center gap-2.5 px-4 py-3.5 rounded-2xl bg-white text-[#5B21B6] hover:bg-[#F5F3FF] font-extrabold text-sm shadow-sm transition-all cursor-pointer active:scale-[0.99]"
            >
              <ArrowUpRight className="w-4 h-4 shrink-0" />
              <span>Send Money Out</span>
            </button>

            <button
              type="button"
              onClick={() => setIsReceiveModalOpen(true)}
              className="flex items-center justify-center gap-2.5 px-4 py-3.5 rounded-2xl bg-white/15 hover:bg-white/25 border border-white/25 text-white font-extrabold text-sm transition-all cursor-pointer active:scale-[0.99]"
            >
              <ArrowDownLeft className="w-4 h-4 shrink-0" />
              <span>Receive / Top-up</span>
            </button>
          </div>
        </div>
      </section>

      {/* Top 4 Stat Cards */}
      <section aria-label="Profit statistics" className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">Today&apos;s Profit</div>
          <div className="mt-1.5 text-xl sm:text-2xl font-extrabold text-emerald-700 tabular-nums truncate">
            {formatMoney(summary.todayProfitKobo)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400 font-medium">NGN • Successful orders</div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">This Week&apos;s Profit</div>
          <div className="mt-1.5 text-xl sm:text-2xl font-extrabold text-emerald-700 tabular-nums truncate">
            {formatMoney(summary.weekProfitKobo)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400 font-medium">NGN • Current week</div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">All-Time Total Profit</div>
          <div className="mt-1.5 text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums truncate">
            {formatMoney(summary.allTimeProfitKobo)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400 font-medium">NGN • Net cumulative</div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">Total Successful Orders</div>
          <div className="mt-1.5 text-xl sm:text-2xl font-extrabold text-[#6D28D9] tabular-nums">
            {summary.totalSuccessfulOrders.toLocaleString()}
          </div>
          <div className="mt-1 text-[11px] text-slate-400 font-medium">Completed deliveries</div>
        </div>
      </section>

      {/* Profit History Table */}
      <section className="bg-white border border-slate-200/90 rounded-3xl shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">Profit History</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Chronological feed of successful orders only — expired, pending, failed, and refunded orders are excluded.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-60">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search service or ref..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/30 focus:border-[#7C3AED]"
              />
            </div>

            {filteredLedger.length > 0 && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F5F3FF] hover:bg-[#EDE9FE] text-[#6D28D9] text-xs font-bold cursor-pointer transition-colors shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">CSV</span>
              </button>
            )}
          </div>
        </div>

        {filteredLedger.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-[#F5F3FF] text-[#7C3AED] flex items-center justify-center mx-auto">
              <TrendingUp className="w-6 h-6" />
            </div>
            <div className="text-sm font-bold text-slate-800">No successful profit entries yet</div>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Entries appear here automatically as soon as an SMS verification or utility bill order reaches SUCCESSFUL status.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/90 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="px-5 py-3.5">Date &amp; Time</th>
                    <th className="px-4 py-3.5">Service</th>
                    <th className="px-4 py-3.5">Order Reference ID</th>
                    <th className="px-4 py-3.5 text-right">Customer Paid (NGN)</th>
                    <th className="px-4 py-3.5 text-right">Provider Cost (NGN)</th>
                    <th className="px-5 py-3.5 text-right">Net Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredLedger.map((entry) => {
                    const dt = formatDateTime(entry.recordedAt);
                    return (
                      <tr key={entry.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <div className="text-xs font-semibold text-slate-800">{dt.date}</div>
                          <div className="text-[11px] text-slate-400">{dt.time}</div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <ServiceBrandLogo serviceName={entry.serviceName} size={28} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 font-semibold text-slate-900 text-xs sm:text-sm truncate">
                                <span aria-hidden="true">{entry.countryFlag}</span>
                                <span className="truncate">{entry.serviceName}</span>
                              </div>
                              <div className="text-[11px] text-slate-400 uppercase tracking-wide">
                                {entry.countryCode} · {entry.serviceType === 'sms' ? 'SMS OTP' : 'Utility / VTU'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleCopyRef(entry.orderReferenceId)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-[#F5F3FF] text-slate-700 hover:text-[#6D28D9] font-mono text-xs font-semibold cursor-pointer transition-colors"
                            title="Copy order reference ID"
                          >
                            <span>{entry.orderReferenceId}</span>
                            {copiedRef === entry.orderReferenceId ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3 opacity-60" />
                            )}
                          </button>
                        </td>
                        <td className="px-4 py-3.5 text-right font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                          {formatMoney(entry.customerPaidKobo)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-medium text-slate-500 tabular-nums whitespace-nowrap">
                          {formatMoney(entry.providerCostKobo)}
                        </td>
                        <td className="px-5 py-3.5 text-right font-extrabold text-emerald-700 tabular-nums whitespace-nowrap">
                          +{formatMoney(entry.netProfitKobo)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Line-by-Line Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredLedger.map((entry) => {
                const dt = formatDateTime(entry.recordedAt);
                return (
                  <div key={entry.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ServiceBrandLogo serviceName={entry.serviceName} size={32} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-bold text-slate-900 text-sm truncate">
                            <span aria-hidden="true">{entry.countryFlag}</span>
                            <span className="truncate">{entry.serviceName}</span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {dt.date} · {dt.time}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-extrabold text-emerald-700 tabular-nums">
                          +{formatMoney(entry.netProfitKobo)}
                        </div>
                        <div className="text-[10px] font-semibold text-emerald-600">Net Profit</div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs bg-slate-50 rounded-xl px-3 py-2">
                      <button
                        type="button"
                        onClick={() => handleCopyRef(entry.orderReferenceId)}
                        className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-slate-600 truncate cursor-pointer"
                      >
                        <span className="truncate max-w-[130px]">{entry.orderReferenceId}</span>
                        {copiedRef === entry.orderReferenceId ? (
                          <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                        ) : (
                          <Copy className="w-3 h-3 opacity-60 shrink-0" />
                        )}
                      </button>
                      <div className="flex items-center gap-3 tabular-nums shrink-0">
                        <span className="text-slate-700 font-semibold">
                          Paid: {formatMoney(entry.customerPaidKobo)}
                        </span>
                        <span className="text-slate-500">
                          Cost: {formatMoney(entry.providerCostKobo)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* Send Money Out (Payout / Withdrawal) Modal */}
      {isPayoutModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg max-h-[90dvh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-[#F5F3FF] text-[#6D28D9] flex items-center justify-center">
                  <ArrowUpRight className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">Send Money Out</h3>
                  <p className="text-xs text-slate-500">Owner Profit Payout &amp; Settlement Log</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsPayoutModalOpen(false)}
                aria-label="Close modal"
                className="w-9 h-9 rounded-xl hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              <div className="rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-[#5B21B6]">Available Net Profit</div>
                  <div className="text-xl font-extrabold text-[#4C1D95] tabular-nums mt-0.5">
                    {formatMoney(summary.availableProfitBalanceKobo)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] font-medium text-slate-500">Total Logged Payouts</div>
                  <div className="text-sm font-bold text-slate-800 tabular-nums">
                    {formatMoney(summary.totalPayoutsKobo)}
                  </div>
                </div>
              </div>

              <form onSubmit={(e) => void handleSubmitPayout(e)} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Amount (NGN)
                  </label>
                  <input
                    type="number"
                    min={100}
                    step={100}
                    required
                    value={payoutAmountNgn}
                    onChange={(e) => setPayoutAmountNgn(e.target.value)}
                    placeholder="e.g. 50000"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/30 focus:border-[#7C3AED]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Destination Bank
                    </label>
                    <input
                      type="text"
                      required
                      value={payoutBankName}
                      onChange={(e) => setPayoutBankName(e.target.value)}
                      placeholder="e.g. Moniepoint, GTBank"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/30 focus:border-[#7C3AED]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Account Number
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      value={payoutAccountNumber}
                      onChange={(e) => setPayoutAccountNumber(e.target.value)}
                      placeholder="10-digit account number"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/30 focus:border-[#7C3AED]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Account Name
                  </label>
                  <input
                    type="text"
                    required
                    value={payoutAccountName}
                    onChange={(e) => setPayoutAccountName(e.target.value)}
                    placeholder="Account holder full name"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/30 focus:border-[#7C3AED]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={payoutNote}
                    onChange={(e) => setPayoutNote(e.target.value)}
                    placeholder="e.g. Weekly profit withdrawal"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/30 focus:border-[#7C3AED]"
                  />
                </div>

                {payoutError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                    {payoutError}
                  </div>
                )}

                {payoutSuccessMsg && (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{payoutSuccessMsg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={payoutSubmitting}
                  className="w-full py-3 rounded-2xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white font-extrabold text-sm shadow-sm transition-colors cursor-pointer disabled:opacity-60"
                >
                  {payoutSubmitting ? 'Recording Payout...' : 'Confirm Payout Withdrawal'}
                </button>
              </form>

              {mergedPayoutRequests.length > 0 && (
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <div className="text-xs font-bold text-slate-700">Recent Payouts</div>
                  <div className="space-y-2 max-h-44 overflow-y-auto">
                    {mergedPayoutRequests.slice(0, 8).map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 truncate">
                            {p.bankName} · {p.accountNumber}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {p.accountName} · {p.reference}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-extrabold text-slate-900 tabular-nums">
                            {formatMoney(p.amountKobo)}
                          </div>
                          <div className="text-[10px] font-semibold text-emerald-700 uppercase">
                            {p.status}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Receive / Top-up Modal (Incoming Merchant Payments & Provider Wholesale Balances) */}
      {isReceiveModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg max-h-[90dvh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-[#F5F3FF] text-[#6D28D9] flex items-center justify-center">
                  <ArrowDownLeft className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">Receive / Top-up</h3>
                  <p className="text-xs text-slate-500">
                    Incoming merchant payments &amp; wholesale balances
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsReceiveModalOpen(false)}
                aria-label="Close modal"
                className="w-9 h-9 rounded-xl hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {/* Wholesale Provider Balances */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    Provider Wholesale Balances
                  </div>
                  <button
                    type="button"
                    onClick={() => void onRefresh()}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#7C3AED] hover:text-[#6D28D9] cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                    <span>Sync</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
                      <Wallet className="w-3.5 h-3.5 text-[#7C3AED]" />
                      <span>SMSPool Balance</span>
                    </div>
                    <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                      {hideBalance ? '••••••' : smsProviderBalanceText}
                    </div>
                    <div className="text-[11px] text-slate-400">SMS OTP wholesale float</div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
                      <Building2 className="w-3.5 h-3.5 text-[#7C3AED]" />
                      <span>Clubkonnect Balance</span>
                    </div>
                    <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                      {hideBalance
                        ? '••••••'
                        : ckProviderBalance?.available
                          ? ckProviderBalance.formatted
                          : ckProviderBalance?.configured
                            ? 'Check Live'
                            : 'Not Configured'}
                    </div>
                    <div className="text-[11px] text-slate-400">Airtime, Data &amp; Bills float</div>
                  </div>
                </div>
              </div>

              {/* Incoming Merchant Payments */}
              <div className="space-y-2.5">
                <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Incoming Customer Deposits
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200/80">
                    <div className="text-[11px] font-semibold text-emerald-700">Today Credited</div>
                    <div className="text-lg font-extrabold text-emerald-800 tabular-nums mt-0.5">
                      {formatMoney(incomingPayments.todayCreditedKobo)}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE]">
                    <div className="text-[11px] font-semibold text-[#5B21B6]">Total Credited</div>
                    <div className="text-lg font-extrabold text-[#4C1D95] tabular-nums mt-0.5">
                      {formatMoney(incomingPayments.totalCreditedKobo)}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                    <div className="text-[10px] font-bold text-slate-500">Paystack</div>
                    <div className="text-xs font-extrabold text-slate-900 tabular-nums mt-0.5">
                      {formatMoney(incomingPayments.paystackKobo)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                    <div className="text-[10px] font-bold text-slate-500">Monnify</div>
                    <div className="text-xs font-extrabold text-slate-900 tabular-nums mt-0.5">
                      {formatMoney(incomingPayments.monnifyKobo)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                    <div className="text-[10px] font-bold text-slate-500">Crypto</div>
                    <div className="text-xs font-extrabold text-slate-900 tabular-nums mt-0.5">
                      {formatMoney(incomingPayments.nowpaymentsKobo)}
                    </div>
                  </div>
                </div>

                {incomingPayments.recent.length > 0 && (
                  <div className="space-y-1.5 pt-2">
                    <div className="text-xs font-bold text-slate-700">Recent Incoming Deposits</div>
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      {incomingPayments.recent.slice(0, 10).map((dep) => {
                        const dt = formatDateTime(dep.createdAt);
                        return (
                          <div
                            key={dep.id}
                            className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-slate-800 truncate">
                                {dep.providerLabel} · {dep.email || dep.reference}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {dt.date} {dt.time}
                              </div>
                            </div>
                            <span className="font-extrabold text-emerald-700 tabular-nums shrink-0">
                              +{formatMoney(dep.amountKobo)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
