import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  ChevronsUpDown,
  Coins,
  Info,
  RefreshCw,
  SlidersHorizontal,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type { OrderRecord, PlatformSettings, UserProfile } from '../../types';
import {
  isWithinDateRange,
  type AdminPaymentRecord,
  type AdminServiceOrderRecord,
  type DateRangeKey,
  type DirectoryEntry,
} from './adminTypes';

export type ProfitLedgerFilter = 'all' | 'sms' | 'vtu' | 'bills';

export interface OrderProfitResult {
  grossKobo: number;
  costKobo: number;
  gainKobo: number;
  isExact: boolean;
  excluded: boolean;
}

export interface ServiceOrderProfitResult {
  grossKobo: number;
  costKobo: number;
  gainKobo: number;
  rateLabel: string;
  excluded: boolean;
}

export interface ServiceBreakdownRow {
  key: 'sms' | 'vtu' | 'bills';
  label: string;
  providerLabel: string;
  count: number;
  grossKobo: number;
  costKobo: number;
  gainKobo: number;
  basisLabel: string;
}

export interface ProfitLedgerRow {
  id: string;
  group: 'sms' | 'vtu' | 'bills';
  title: string;
  subtitle: string;
  customerId: string;
  grossKobo: number;
  costKobo: number;
  gainKobo: number;
  basisTag: string;
  createdAt: string;
}

export interface ProfitSummaryMetrics {
  totalGrossKobo: number;
  totalCostKobo: number;
  totalGainKobo: number;
  totalCompletedCount: number;
  refundedExcludedCount: number;
  marginPct: number;
  rangedDepositsKobo: number;
  activeUserWalletsKobo: number;
  breakdown: ServiceBreakdownRow[];
  ledgerRows: ProfitLedgerRow[];
}

export function computeSmsOrderProfitKobo(
  order: OrderRecord,
  defaultMarkupNgn: number
): OrderProfitResult {
  if (order.status === 'refunded' || order.status === 'rejected_by_owner') {
    return { grossKobo: 0, costKobo: 0, gainKobo: 0, isExact: true, excluded: true };
  }
  const grossKobo = Math.max(0, Math.round(order.costCents || 0));
  if (grossKobo === 0) {
    return { grossKobo: 0, costKobo: 0, gainKobo: 0, isExact: true, excluded: false };
  }

  if (typeof order.markupKobo === 'number' && Number.isFinite(order.markupKobo) && order.markupKobo >= 0) {
    const gainKobo = Math.min(grossKobo, Math.round(order.markupKobo));
    const costKobo =
      typeof order.wholesaleKobo === 'number' &&
      Number.isFinite(order.wholesaleKobo) &&
      order.wholesaleKobo >= 0
        ? Math.min(grossKobo, Math.round(order.wholesaleKobo))
        : Math.max(0, grossKobo - gainKobo);
    return { grossKobo, costKobo, gainKobo, isExact: true, excluded: false };
  }

  const fallbackMarkupKobo = Math.max(0, Math.round((defaultMarkupNgn || 0) * 100));
  const gainKobo = Math.min(grossKobo, fallbackMarkupKobo);
  const costKobo = Math.max(0, grossKobo - gainKobo);
  return { grossKobo, costKobo, gainKobo, isExact: false, excluded: false };
}

export function computeServiceOrderProfitKobo(
  order: AdminServiceOrderRecord
): ServiceOrderProfitResult {
  if (order.status === 'refunded' || order.status === 'failed') {
    return { grossKobo: 0, costKobo: 0, gainKobo: 0, rateLabel: '0%', excluded: true };
  }
  const grossKobo = Math.max(0, Math.round(order.costKobo || 0));
  if (grossKobo === 0) {
    return { grossKobo: 0, costKobo: 0, gainKobo: 0, rateLabel: '0%', excluded: false };
  }

  let rate = 0.01;
  let rateLabel = '~1% est.';
  if (order.category === 'data') {
    rate = 0.08;
    rateLabel = '~8% est.';
  } else if (order.category === 'airtime') {
    rate = 0.025;
    rateLabel = '~2.5% est.';
  } else if (order.category === 'bills') {
    rate = 0.01;
    rateLabel = '~1% est.';
  } else {
    rate = 0.02;
    rateLabel = '~2% est.';
  }

  const gainKobo = Math.round(grossKobo * rate);
  const costKobo = Math.max(0, grossKobo - gainKobo);
  return { grossKobo, costKobo, gainKobo, rateLabel, excluded: false };
}

export function summarizeProfitMetrics(input: {
  orders: OrderRecord[];
  serviceOrders: AdminServiceOrderRecord[];
  payments: AdminPaymentRecord[];
  users: UserProfile[];
  dateRange: DateRangeKey;
  defaultMarkupNgn: number;
}): ProfitSummaryMetrics {
  const { orders, serviceOrders, payments, users, dateRange, defaultMarkupNgn } = input;

  let smsCount = 0;
  let smsGross = 0;
  let smsCost = 0;
  let smsGain = 0;

  let vtuCount = 0;
  let vtuGross = 0;
  let vtuCost = 0;
  let vtuGain = 0;

  let billsCount = 0;
  let billsGross = 0;
  let billsCost = 0;
  let billsGain = 0;

  let refundedExcludedCount = 0;
  const ledgerRows: ProfitLedgerRow[] = [];

  for (const ord of orders) {
    if (!isWithinDateRange(ord.createdAt, dateRange)) continue;
    const calc = computeSmsOrderProfitKobo(ord, defaultMarkupNgn);
    if (calc.excluded) {
      refundedExcludedCount += 1;
      continue;
    }
    smsCount += 1;
    smsGross += calc.grossKobo;
    smsCost += calc.costKobo;
    smsGain += calc.gainKobo;

    ledgerRows.push({
      id: `sms_${ord.id}`,
      group: 'sms',
      title: `${ord.platformName || 'Virtual Number'} (${ord.region || 'Global'})`,
      subtitle: ord.address || ord.rentalMode,
      customerId: ord.ownerId,
      grossKobo: calc.grossKobo,
      costKobo: calc.costKobo,
      gainKobo: calc.gainKobo,
      basisTag: calc.isExact ? 'Exact markup' : 'Est. markup',
      createdAt: ord.createdAt,
    });
  }

  for (const svc of serviceOrders) {
    if (!isWithinDateRange(svc.createdAt, dateRange)) continue;
    const calc = computeServiceOrderProfitKobo(svc);
    if (calc.excluded) {
      refundedExcludedCount += 1;
      continue;
    }
    const isVtu = svc.category === 'airtime' || svc.category === 'data';
    if (isVtu) {
      vtuCount += 1;
      vtuGross += calc.grossKobo;
      vtuCost += calc.costKobo;
      vtuGain += calc.gainKobo;
    } else {
      billsCount += 1;
      billsGross += calc.grossKobo;
      billsCost += calc.costKobo;
      billsGain += calc.gainKobo;
    }

    ledgerRows.push({
      id: `svc_${svc.id}`,
      group: isVtu ? 'vtu' : 'bills',
      title: svc.title || 'Digital Service',
      subtitle: svc.targetLabel || svc.provider,
      customerId: svc.userId,
      grossKobo: calc.grossKobo,
      costKobo: calc.costKobo,
      gainKobo: calc.gainKobo,
      basisTag: calc.rateLabel,
      createdAt: svc.createdAt,
    });
  }

  ledgerRows.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const totalGrossKobo = smsGross + vtuGross + billsGross;
  const totalCostKobo = smsCost + vtuCost + billsCost;
  const totalGainKobo = smsGain + vtuGain + billsGain;
  const totalCompletedCount = smsCount + vtuCount + billsCount;
  const marginPct = totalGrossKobo > 0 ? (totalGainKobo / totalGrossKobo) * 100 : 0;

  const rangedDepositsKobo = payments
    .filter(
      (p) =>
        isWithinDateRange(p.createdAt, dateRange) &&
        /success|credited|completed|finished|paid/i.test(p.status)
    )
    .reduce((sum, p) => sum + Math.max(0, Math.round(p.amountKobo || p.amountNaira * 100 || 0)), 0);

  const activeUserWalletsKobo = users.reduce(
    (sum, u) => sum + Math.max(0, Math.round(u.balanceCents || 0)),
    0
  );

  const breakdown: ServiceBreakdownRow[] = [
    {
      key: 'sms',
      label: 'Virtual Numbers',
      providerLabel: 'SMSPool',
      count: smsCount,
      grossKobo: smsGross,
      costKobo: smsCost,
      gainKobo: smsGain,
      basisLabel: `₦${Math.round(defaultMarkupNgn || 0).toLocaleString()} per-number markup`,
    },
    {
      key: 'vtu',
      label: 'Airtime & Mobile Data',
      providerLabel: 'Clubkonnect',
      count: vtuCount,
      grossKobo: vtuGross,
      costKobo: vtuCost,
      gainKobo: vtuGain,
      basisLabel: 'Est. reseller discount (~2.5% Airtime / ~8% Data)',
    },
    {
      key: 'bills',
      label: 'Cable TV, Electricity & Betting',
      providerLabel: 'Clubkonnect',
      count: billsCount,
      grossKobo: billsGross,
      costKobo: billsCost,
      gainKobo: billsGain,
      basisLabel: 'Est. reseller discount (~1%)',
    },
  ];

  return {
    totalGrossKobo,
    totalCostKobo,
    totalGainKobo,
    totalCompletedCount,
    refundedExcludedCount,
    marginPct,
    rangedDepositsKobo,
    activeUserWalletsKobo,
    breakdown,
    ledgerRows,
  };
}

function formatNairaExact(kobo: number): string {
  const naira = Math.max(0, kobo) / 100;
  return `₦${naira.toLocaleString(undefined, {
    minimumFractionDigits: naira % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export interface ProfitBreakdownSectionProps {
  orders: OrderRecord[];
  serviceOrders: AdminServiceOrderRecord[];
  payments: AdminPaymentRecord[];
  users: UserProfile[];
  usersById: Map<string, DirectoryEntry>;
  platformSettings: PlatformSettings;
  dateRange: DateRangeKey;
  setDateRange: (range: DateRangeKey) => void;
  isLoading: boolean;
  onRefresh: () => void;
  onOpenPricing: () => void;
  onBackToDashboard: () => void;
}

export function ProfitBreakdownSection({
  orders,
  serviceOrders,
  payments,
  users,
  usersById,
  platformSettings,
  dateRange,
  setDateRange,
  isLoading,
  onRefresh,
  onOpenPricing,
  onBackToDashboard,
}: ProfitBreakdownSectionProps) {
  const [ledgerFilter, setLedgerFilter] = useState<ProfitLedgerFilter>('all');

  const summary = useMemo(
    () =>
      summarizeProfitMetrics({
        orders,
        serviceOrders,
        payments,
        users,
        dateRange,
        defaultMarkupNgn: platformSettings.markupNgn,
      }),
    [orders, serviceOrders, payments, users, dateRange, platformSettings.markupNgn]
  );

  const filteredLedger = useMemo(() => {
    if (ledgerFilter === 'all') return summary.ledgerRows;
    return summary.ledgerRows.filter((row) => row.group === ledgerFilter);
  }, [ledgerFilter, summary.ledgerRows]);

  const filterTabs: Array<{ id: ProfitLedgerFilter; label: string; count: number }> = [
    { id: 'all', label: 'All Services', count: summary.ledgerRows.length },
    {
      id: 'sms',
      label: 'Virtual Numbers',
      count: summary.breakdown[0]?.count ?? 0,
    },
    {
      id: 'vtu',
      label: 'Airtime & Data',
      count: summary.breakdown[1]?.count ?? 0,
    },
    {
      id: 'bills',
      label: 'Bills & Betting',
      count: summary.breakdown[2]?.count ?? 0,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToDashboard}
            aria-label="Back to admin dashboard"
            className="w-11 h-11 rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-[22px] sm:text-[26px] font-extrabold text-[#1E1B4B] tracking-tight leading-tight truncate">
              Profit &amp; Gain
            </h1>
            <p className="text-xs sm:text-[13px] text-slate-500 mt-0.5">
              Owner-only breakdown of sales, supplier refill cost, and net gain
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <div className="relative flex items-center bg-white border border-slate-200 rounded-xl px-3 h-11">
            <Calendar className="w-4 h-4 text-slate-500 shrink-0 pointer-events-none" />
            <select
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value as DateRangeKey)}
              aria-label="Filter profit metrics by date range"
              className="appearance-none bg-transparent pl-2 pr-5 text-[13px] font-semibold text-slate-700 focus:outline-none cursor-pointer"
            >
              <option value="today">Today</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
              <option value="all">All Time</option>
            </select>
            <ChevronsUpDown className="w-3.5 h-3.5 text-slate-500 absolute right-2.5 pointer-events-none" />
          </div>

          <button
            type="button"
            onClick={onOpenPricing}
            className="h-11 px-3.5 rounded-xl bg-white border border-purple-200 hover:bg-purple-50 text-[#6D28D9] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Edit Markup</span>
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            aria-label="Refresh profit breakdown"
            className="w-11 h-11 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 flex items-center justify-center cursor-pointer disabled:opacity-60 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Top 3 KPI Summary Cards */}
      <section aria-label="Profit summary" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-[#EEFBF3] border border-[#CBEFD8] rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[#15803D]">
              Estimated Net Gain
            </span>
            <span className="w-8 h-8 rounded-xl bg-[#D7F5E3] text-[#15803D] flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl sm:text-[28px] font-extrabold font-mono tabular-nums text-[#14532D] mt-2 leading-tight">
            {formatNairaExact(summary.totalGainKobo)}
          </div>
          <div className="text-xs text-[#166534]/85 mt-1.5 font-medium">
            {summary.totalGrossKobo > 0
              ? `${summary.marginPct.toFixed(1)}% avg margin across ${summary.totalCompletedCount.toLocaleString()} orders`
              : 'No completed sales in this period'}
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Gross Customer Sales
            </span>
            <span className="w-8 h-8 rounded-xl bg-purple-50 text-[#6D28D9] flex items-center justify-center shrink-0">
              <Coins className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl sm:text-[28px] font-extrabold font-mono tabular-nums text-slate-900 mt-2 leading-tight">
            {formatNairaExact(summary.totalGrossKobo)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            {summary.refundedExcludedCount > 0
              ? `${summary.refundedExcludedCount} refunded/failed excluded`
              : 'Refunded orders automatically excluded'}
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Est. Supplier Cost (Float)
            </span>
            <span className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl sm:text-[28px] font-extrabold font-mono tabular-nums text-slate-900 mt-2 leading-tight">
            {formatNairaExact(summary.totalCostKobo)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            Amount used from SMSPool &amp; Clubkonnect balances
          </div>
        </div>
      </section>

      {/* Per-Service Gain Breakdown */}
      <section
        aria-label="Per-service profit breakdown"
        className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden"
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-extrabold text-[#1E1B4B]">Gain by Service</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Virtual numbers use your live markup; Airtime, Data &amp; Bills use Clubkonnect reseller discount only
            </p>
          </div>
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-5">Service</th>
                <th className="py-3 px-4 text-right">Orders</th>
                <th className="py-3 px-4 text-right">Gross Sales</th>
                <th className="py-3 px-4 text-right">Supplier Cost</th>
                <th className="py-3 px-5 text-right">Net Gain</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {summary.breakdown.map((row) => (
                <tr key={row.key} className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-5">
                    <div className="font-bold text-slate-900">{row.label}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {row.providerLabel} · {row.basisLabel}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-700">
                    {row.count.toLocaleString()}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {formatNairaExact(row.grossKobo)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-600">
                    {formatNairaExact(row.costKobo)}
                  </td>
                  <td className="py-3.5 px-5 text-right font-mono tabular-nums font-extrabold text-[#15803D]">
                    +{formatNairaExact(row.gainKobo)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile Stacked Rows */}
        <div className="md:hidden divide-y divide-slate-100">
          {summary.breakdown.map((row) => (
            <div key={row.key} className="p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-slate-900">{row.label}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {row.providerLabel} · {row.basisLabel}
                  </div>
                </div>
                <span className="text-sm font-extrabold font-mono tabular-nums text-[#15803D] shrink-0">
                  +{formatNairaExact(row.gainKobo)}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
                <div>
                  <div className="text-[11px] text-slate-400 font-medium">Orders</div>
                  <div className="font-mono tabular-nums font-bold text-slate-800 mt-0.5">
                    {row.count.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400 font-medium">Gross Sales</div>
                  <div className="font-mono tabular-nums font-bold text-slate-800 mt-0.5">
                    {formatNairaExact(row.grossKobo)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400 font-medium">Supplier Cost</div>
                  <div className="font-mono tabular-nums font-semibold text-slate-600 mt-0.5">
                    {formatNairaExact(row.costKobo)}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Cashflow & Where Your Profit Sits */}
      <section
        aria-label="Cashflow and settlement summary"
        className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[15px] font-extrabold text-[#1E1B4B]">Cashflow &amp; Settlements</h2>
          <span className="text-xs font-semibold text-slate-500">Paystack + NOWPayments</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Deposits Received
            </div>
            <div className="text-lg font-extrabold font-mono tabular-nums text-slate-900 mt-1">
              {formatNairaExact(summary.rangedDepositsKobo)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Credited top-ups in selected range
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Customer Wallets Held
            </div>
            <div className="text-lg font-extrabold font-mono tabular-nums text-slate-900 mt-1">
              {formatNairaExact(summary.activeUserWalletsKobo)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Unspent balances currently in user accounts
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Completed Sales
            </div>
            <div className="text-lg font-extrabold font-mono tabular-nums text-slate-900 mt-1">
              {formatNairaExact(summary.totalGrossKobo)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Spent by users on numbers, VTU &amp; bills
            </div>
          </div>
        </div>

        <div className="flex items-start gap-2.5 text-xs text-slate-600 bg-purple-50/55 border border-purple-100 rounded-xl p-3">
          <Info className="w-4 h-4 text-[#6D28D9] shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Customer deposits settle into your <strong className="text-slate-900">Paystack bank account</strong> and{' '}
            <strong className="text-slate-900">NOWPayments crypto wallet</strong>. After setting aside{' '}
            <span className="font-mono font-bold text-slate-900">
              {formatNairaExact(summary.totalCostKobo)}
            </span>{' '}
            to refill SMSPool and Clubkonnect (plus customer wallet balances still unspent), your{' '}
            <span className="font-mono font-bold text-[#15803D]">
              {formatNairaExact(summary.totalGainKobo)}
            </span>{' '}
            net gain stays in your settlement account.
          </p>
        </div>
      </section>

      {/* Order-by-Order Profit Ledger */}
      <section
        aria-label="Order profit ledger"
        className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden"
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-extrabold text-[#1E1B4B]">Order Profit Ledger</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Completed orders with customer price, supplier cost, and net gain
            </p>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {filterTabs.map((tab) => {
              const active = ledgerFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLedgerFilter(tab.id)}
                  className={`h-10 px-3 rounded-xl text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#6D28D9] text-white'
                      : 'bg-slate-100 hover:bg-slate-200/70 text-slate-700'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded-md ${
                      active ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {filteredLedger.length === 0 ? (
          <div className="p-8 sm:p-10 text-center space-y-2.5">
            <div className="text-sm font-bold text-slate-800">
              No completed orders in this period yet
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
              As soon as customers buy virtual numbers, airtime, data, or pay bills, each order&apos;s
              customer price, supplier cost, and exact gain will appear here.
            </p>
            {dateRange !== 'all' && (
              <button
                type="button"
                onClick={() => setDateRange('all')}
                className="mt-1 h-10 px-4 rounded-xl bg-purple-50 hover:bg-purple-100 text-[#6D28D9] text-xs font-bold cursor-pointer"
              >
                Show All Time
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredLedger.slice(0, 100).map((row) => {
              const customer = usersById.get(row.customerId);
              const customerLabel = customer?.email || customer?.displayName || row.customerId || 'Customer';
              return (
                <div
                  key={row.id}
                  className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50/60 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-slate-900 truncate">{row.title}</span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                        {row.basisTag}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 truncate">
                      {customerLabel} · {row.subtitle} · {formatShortDate(row.createdAt)}
                    </div>
                  </div>

                  <div className="flex items-center gap-4 sm:gap-6 shrink-0 text-right">
                    <div>
                      <div className="text-[10.5px] uppercase tracking-wider text-slate-400 font-semibold">
                        Paid
                      </div>
                      <div className="text-xs sm:text-sm font-mono tabular-nums font-bold text-slate-900">
                        {formatNairaExact(row.grossKobo)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10.5px] uppercase tracking-wider text-slate-400 font-semibold">
                        Cost
                      </div>
                      <div className="text-xs sm:text-sm font-mono tabular-nums text-slate-600">
                        {formatNairaExact(row.costKobo)}
                      </div>
                    </div>
                    <div className="min-w-[78px]">
                      <div className="text-[10.5px] uppercase tracking-wider text-[#15803D]/80 font-semibold">
                        Net Gain
                      </div>
                      <div className="text-xs sm:text-sm font-mono tabular-nums font-extrabold text-[#15803D]">
                        +{formatNairaExact(row.gainKobo)}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
