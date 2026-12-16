import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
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
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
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
  type OwnerPayoutStatus,
  type OwnerProfitDashboardResponse,
  type OwnerProfitLedgerEntry,
  type PaystackBankOption,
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
  autoOpenWithdrawModal?: boolean;
  onAutoOpenWithdrawHandled?: () => void;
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

function computeTransferFeeNgn(amountNgn: number): number {
  const naira = Math.max(0, Math.round(amountNgn || 0));
  if (naira <= 0) return 0;
  if (naira <= 5_000) return 10;
  if (naira <= 50_000) return 25;
  return 50;
}

function getPayoutStatusMeta(status: OwnerPayoutStatus): {
  label: string;
  badgeClass: string;
} {
  switch (status) {
    case 'successful':
    case 'completed':
      return {
        label: 'SUCCESSFUL',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    case 'pending':
      return {
        label: 'PENDING',
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
      };
    case 'failed':
      return {
        label: 'FAILED',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
      };
    case 'reversed':
      return {
        label: 'REVERSED',
        badgeClass: 'bg-purple-50 text-[#6D28D9] border-purple-200',
      };
    default:
      return {
        label: 'RECORDED',
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
      };
  }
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
  autoOpenWithdrawModal,
  onAutoOpenWithdrawHandled,
}: ProfitBreakdownSectionProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedRef, setCopiedRef] = useState<string | null>(null);

  // Quick Action Modals
  const [isPayoutModalOpen, setIsPayoutModalOpen] = useState(false);
  const [isReceiveModalOpen, setIsReceiveModalOpen] = useState(false);

  // Paystack Owner Bank Transfer State
  const [banks, setBanks] = useState<PaystackBankOption[]>([]);
  const [banksLoading, setBanksLoading] = useState(false);
  const [banksError, setBanksError] = useState<string | null>(null);
  const [bankSearch, setBankSearch] = useState('');
  const [selectedBankCode, setSelectedBankCode] = useState('');
  const [payoutAccountNumber, setPayoutAccountNumber] = useState('');
  const [resolvedAccountName, setResolvedAccountName] = useState('');
  const [resolvingAccount, setResolvingAccount] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [payoutAmountNgn, setPayoutAmountNgn] = useState('');
  const [payoutNote, setPayoutNote] = useState('');
  const [payoutStep, setPayoutStep] = useState<'form' | 'confirm'>('form');
  const [payoutSubmitting, setPayoutSubmitting] = useState(false);
  const [payoutError, setPayoutError] = useState<string | null>(null);
  const [payoutSuccessMsg, setPayoutSuccessMsg] = useState<string | null>(null);
  const [localPayouts, setLocalPayouts] = useState<OwnerPayoutRequestRecord[]>([]);

  // Allow parent Owner Dashboard Balance card to open the withdrawal modal directly
  useEffect(() => {
    if (autoOpenWithdrawModal) {
      setPayoutError(null);
      setPayoutSuccessMsg(null);
      setPayoutStep('form');
      setIsPayoutModalOpen(true);
      onAutoOpenWithdrawHandled?.();
    }
  }, [autoOpenWithdrawModal, onAutoOpenWithdrawHandled]);

  // Fetch Nigerian banks (commercial + microfinance) via protected Owner Paystack endpoint when modal opens
  useEffect(() => {
    if (!isPayoutModalOpen || banks.length > 0) return;
    let cancelled = false;
    setBanksLoading(true);
    setBanksError(null);
    adminApiFetch<{ ok?: boolean; banks?: PaystackBankOption[] }>('/api/owner/banks')
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res.banks) ? res.banks : [];
        setBanks(list);
      })
      .catch((err) => {
        if (cancelled) return;
        setBanksError(sanitizeAdminError(err, 'Unable to load Nigerian banks.'));
      })
      .finally(() => {
        if (!cancelled) setBanksLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isPayoutModalOpen, banks.length]);

  // Automatically resolve Account Name via Paystack /bank/resolve as soon as 10 digits + bank selected
  useEffect(() => {
    if (!isPayoutModalOpen) return;
    const cleanAcct = payoutAccountNumber.replace(/\D/g, '');
    if (cleanAcct.length !== 10 || !selectedBankCode) {
      setResolvedAccountName('');
      setResolveError(null);
      setResolvingAccount(false);
      return;
    }

    let cancelled = false;
    setResolvingAccount(true);
    setResolveError(null);
    setResolvedAccountName('');

    const timer = window.setTimeout(() => {
      adminApiFetch<{
        ok?: boolean;
        accountName?: string;
        accountNumber?: string;
        bankCode?: string;
      }>(
        `/api/owner/banks/resolve?account_number=${encodeURIComponent(
          cleanAcct
        )}&bank_code=${encodeURIComponent(selectedBankCode)}`
      )
        .then((res) => {
          if (cancelled) return;
          if (res.accountName) {
            setResolvedAccountName(res.accountName);
            setResolveError(null);
          } else {
            setResolvedAccountName('');
            setResolveError('Could not verify account name for these bank details.');
          }
        })
        .catch((err) => {
          if (cancelled) return;
          setResolvedAccountName('');
          setResolveError(
            sanitizeAdminError(
              err,
              'Could not verify this account number with the selected bank.'
            )
          );
        })
        .finally(() => {
          if (!cancelled) setResolvingAccount(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isPayoutModalOpen, payoutAccountNumber, selectedBankCode]);

  const selectedBank = useMemo(
    () => banks.find((b) => b.code === selectedBankCode) || null,
    [banks, selectedBankCode]
  );

  const filteredBanks = useMemo(() => {
    const q = bankSearch.trim().toLowerCase();
    if (!q) return banks;
    return banks.filter(
      (b) => b.name.toLowerCase().includes(q) || b.code.toLowerCase().includes(q)
    );
  }, [banks, bankSearch]);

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

  const availableOwnerBalanceNgn = Math.floor(
    Math.max(0, summary.availableProfitBalanceKobo) / 100
  );
  const parsedPayoutAmountNgn = Math.round(
    Number(payoutAmountNgn.replace(/,/g, '').trim()) || 0
  );
  const estimatedTransferFeeNgn = computeTransferFeeNgn(parsedPayoutAmountNgn);
  const amountExceedsBalance =
    parsedPayoutAmountNgn > 0 && parsedPayoutAmountNgn > availableOwnerBalanceNgn;

  const canProceedToConfirm =
    Boolean(selectedBank) &&
    payoutAccountNumber.length === 10 &&
    Boolean(resolvedAccountName) &&
    !resolvingAccount &&
    parsedPayoutAmountNgn >= 100 &&
    !amountExceedsBalance;

  const handleProceedToConfirm = (e: FormEvent) => {
    e.preventDefault();
    setPayoutError(null);
    setPayoutSuccessMsg(null);

    if (!selectedBank) {
      setPayoutError('Please select a destination Nigerian bank.');
      return;
    }
    if (payoutAccountNumber.length !== 10) {
      setPayoutError('Enter a valid 10-digit Nigerian account number.');
      return;
    }
    if (resolvingAccount) {
      setPayoutError('Please wait for account name verification to complete.');
      return;
    }
    if (!resolvedAccountName) {
      setPayoutError(
        resolveError || 'Account name could not be verified. Check the bank and account number.'
      );
      return;
    }
    if (!Number.isFinite(parsedPayoutAmountNgn) || parsedPayoutAmountNgn < 100) {
      setPayoutError('Enter a valid withdrawal amount of at least ₦100.');
      return;
    }
    if (parsedPayoutAmountNgn > availableOwnerBalanceNgn) {
      setPayoutError(
        `Amount exceeds your available owner balance (₦${availableOwnerBalanceNgn.toLocaleString()}).`
      );
      return;
    }

    setPayoutStep('confirm');
  };

  const handleAuthorizeTransfer = async () => {
    if (!selectedBank || !resolvedAccountName || payoutSubmitting) return;
    setPayoutError(null);
    setPayoutSuccessMsg(null);
    setPayoutSubmitting(true);

    try {
      const res = await adminApiFetch<{
        ok?: boolean;
        payout?: OwnerPayoutRequestRecord;
        transfer?: { reference?: string; status?: string; message?: string };
      }>('/api/owner/payout', {
        method: 'POST',
        body: JSON.stringify({
          amountNgn: parsedPayoutAmountNgn,
          bankCode: selectedBank.code,
          bankName: selectedBank.name,
          accountNumber: payoutAccountNumber,
          accountName: resolvedAccountName,
          note: payoutNote.trim() || 'Twele SMS Owner Withdrawal',
        }),
      });

      if (res.payout) {
        setLocalPayouts((prev) => [res.payout!, ...prev]);
      }

      const refText = res.payout?.reference || res.transfer?.reference || 'Initiated';
      const statusLabel = (res.payout?.status || res.transfer?.status || 'pending').toUpperCase();
      setPayoutSuccessMsg(
        `Transfer of ₦${parsedPayoutAmountNgn.toLocaleString()} to ${resolvedAccountName} initiated (${statusLabel} · Ref: ${refText}).`
      );
      onCopyToast?.(
        `Withdrawal of ₦${parsedPayoutAmountNgn.toLocaleString()} sent via Paystack`
      );
      setPayoutAmountNgn('');
      setPayoutNote('');
      setPayoutStep('form');
      void onRefresh();
    } catch (err) {
      const cleanErr = sanitizeAdminError(
        err,
        'Unable to initiate Paystack transfer. Owner balance was not deducted.'
      );
      setPayoutError(cleanErr);
      onCopyToast?.(cleanErr);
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
                {formatMoney(summary.availableProfitBalanceKobo)}
              </div>
              <p className="text-xs text-purple-200 font-medium">
                Available owner profit balance · All-time net: {formatMoney(summary.allTimeProfitKobo)}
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
                setPayoutStep('form');
                setIsPayoutModalOpen(true);
              }}
              className="flex items-center justify-center gap-2.5 px-4 py-3.5 rounded-2xl bg-white text-[#5B21B6] hover:bg-[#F5F3FF] font-extrabold text-sm shadow-sm transition-all cursor-pointer active:scale-[0.99]"
            >
              <ArrowUpRight className="w-4 h-4 shrink-0" />
              <span>Withdraw to Bank</span>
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

      {/* Owner Withdrawal Ledger */}
      {mergedPayoutRequests.length > 0 && (
        <section className="bg-white border border-slate-200/90 rounded-3xl shadow-xs overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                Owner Withdrawal Ledger
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Live Paystack bank transfers and settlement statuses updated automatically via webhook.
              </p>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">
                Total Withdrawn
              </div>
              <div className="text-sm sm:text-base font-extrabold text-slate-900 tabular-nums">
                {formatMoney(summary.totalPayoutsKobo)}
              </div>
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {mergedPayoutRequests.slice(0, 15).map((p) => {
              const dt = formatDateTime(p.createdAt);
              const badge = getPayoutStatusMeta(p.status);
              return (
                <div
                  key={p.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center flex-wrap gap-2">
                      <span className="font-bold text-slate-900 text-sm truncate">
                        {p.accountName}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold tracking-wide ${badge.badgeClass}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 flex items-center flex-wrap gap-x-2 gap-y-0.5">
                      <span className="font-semibold">{p.bankName}</span>
                      <span className="text-slate-300">•</span>
                      <span className="font-mono">{p.accountNumber}</span>
                      <span className="text-slate-300">•</span>
                      <span className="text-slate-400">
                        {dt.date} · {dt.time}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyRef(p.reference)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 hover:bg-[#F5F3FF] text-slate-600 hover:text-[#6D28D9] font-mono text-[11px] font-semibold cursor-pointer transition-colors"
                      >
                        <span>{p.reference}</span>
                        {copiedRef === p.reference ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3 opacity-60" />
                        )}
                      </button>
                      {p.feeKobo ? (
                        <span className="text-[11px] text-slate-400">
                          Fee: {formatNairaProfit(p.feeKobo)}
                        </span>
                      ) : null}
                    </div>
                    {p.failureReason && (
                      <div className="text-[11px] font-medium text-rose-600">
                        {p.failureReason}
                      </div>
                    )}
                  </div>

                  <div className="text-left sm:text-right shrink-0">
                    <div className="text-base font-extrabold text-slate-900 tabular-nums">
                      {formatMoney(p.amountKobo)}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {p.provider === 'paystack' ? 'Paystack Transfer' : 'Manual Payout'}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Owner-Only Paystack Bank Withdrawal Modal */}
      {isPayoutModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-xs">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg max-h-[92dvh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-[#F5F3FF] text-[#6D28D9] flex items-center justify-center">
                  <Building2 className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    {payoutStep === 'confirm' ? 'Confirm Bank Transfer' : 'Withdraw to Bank'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Owner-only instant NUBAN payout via Paystack Transfers
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={payoutSubmitting}
                onClick={() => {
                  setIsPayoutModalOpen(false);
                  setPayoutStep('form');
                }}
                aria-label="Close withdrawal modal"
                className="w-9 h-9 rounded-xl hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Available Owner Balance Banner */}
              <div className="rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-[#5B21B6]">
                    Available Owner Balance
                  </div>
                  <div className="text-xl font-extrabold text-[#4C1D95] tabular-nums mt-0.5">
                    {formatMoney(summary.availableProfitBalanceKobo)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] font-medium text-slate-500">Total Withdrawn</div>
                  <div className="text-sm font-bold text-slate-800 tabular-nums">
                    {formatMoney(summary.totalPayoutsKobo)}
                  </div>
                </div>
              </div>

              {payoutSuccessMsg && (
                <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" />
                  <span>{payoutSuccessMsg}</span>
                </div>
              )}

              {payoutError && (
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                  <span>{payoutError}</span>
                </div>
              )}

              {payoutStep === 'form' ? (
                <form onSubmit={handleProceedToConfirm} className="space-y-4">
                  {/* Bank Selector with Quick Filter */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-bold text-slate-700">
                        Destination Bank
                      </label>
                      {banksLoading && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6D28D9]">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          Loading banks...
                        </span>
                      )}
                    </div>

                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={bankSearch}
                        onChange={(e) => setBankSearch(e.target.value)}
                        placeholder="Filter banks (e.g. OPay, Moniepoint, GTBank, Kuda)..."
                        className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/30 focus:border-[#7C3AED]"
                      />
                    </div>

                    <select
                      required
                      value={selectedBankCode}
                      onChange={(e) => {
                        setSelectedBankCode(e.target.value);
                        setPayoutError(null);
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/30 focus:border-[#7C3AED]"
                    >
                      <option value="">
                        {banksLoading
                          ? 'Loading Nigerian banks...'
                          : `Select a Nigerian bank (${filteredBanks.length})`}
                      </option>
                      {filteredBanks.map((bank) => (
                        <option key={bank.code} value={bank.code}>
                          {bank.name}
                        </option>
                      ))}
                    </select>
                    {banksError && (
                      <p className="text-[11px] font-medium text-rose-600">{banksError}</p>
                    )}
                  </div>

                  {/* 10-Digit NUBAN Account Number */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-bold text-slate-700">
                        Account Number (10 digits)
                      </label>
                      <span
                        className={`text-[11px] font-mono font-bold ${
                          payoutAccountNumber.length === 10
                            ? 'text-emerald-600'
                            : 'text-slate-400'
                        }`}
                      >
                        {payoutAccountNumber.length}/10
                      </span>
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={10}
                      required
                      value={payoutAccountNumber}
                      onChange={(e) => {
                        const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 10);
                        setPayoutAccountNumber(digitsOnly);
                        setPayoutError(null);
                      }}
                      placeholder="Enter 10-digit account number"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono font-semibold tracking-wider focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/30 focus:border-[#7C3AED]"
                    />

                    {/* Automatic Paystack Account Name Verification State */}
                    {resolvingAccount && (
                      <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-600">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#7C3AED] shrink-0" />
                        <span>Verifying account name with Paystack...</span>
                      </div>
                    )}

                    {!resolvingAccount && resolvedAccountName && (
                      <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">
                        <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-[10px] uppercase tracking-wider text-emerald-600 font-semibold">
                            Verified Account Name
                          </div>
                          <div className="truncate text-sm font-extrabold text-emerald-900">
                            {resolvedAccountName}
                          </div>
                        </div>
                      </div>
                    )}

                    {!resolvingAccount && resolveError && payoutAccountNumber.length === 10 && (
                      <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                        <span>{resolveError}</span>
                      </div>
                    )}
                  </div>

                  {/* Withdrawal Amount (NGN) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-xs font-bold text-slate-700">
                        Amount to Withdraw (NGN)
                      </label>
                      {availableOwnerBalanceNgn >= 100 && (
                        <div className="flex items-center gap-1">
                          {[25, 50, 100].map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              onClick={() => {
                                const val = Math.floor((availableOwnerBalanceNgn * pct) / 100);
                                setPayoutAmountNgn(val >= 100 ? String(val) : '');
                                setPayoutError(null);
                              }}
                              className="px-2 py-0.5 rounded-lg bg-[#F5F3FF] hover:bg-[#EDE9FE] text-[#6D28D9] text-[10px] font-extrabold cursor-pointer transition-colors"
                            >
                              {pct === 100 ? 'MAX' : `${pct}%`}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-extrabold text-slate-400">
                        ₦
                      </span>
                      <input
                        type="number"
                        min={100}
                        max={availableOwnerBalanceNgn > 0 ? availableOwnerBalanceNgn : undefined}
                        step={1}
                        required
                        value={payoutAmountNgn}
                        onChange={(e) => {
                          setPayoutAmountNgn(e.target.value);
                          setPayoutError(null);
                        }}
                        placeholder="e.g. 25000"
                        className={`w-full pl-8 pr-3.5 py-2.5 rounded-xl border text-sm font-extrabold tabular-nums focus:outline-none focus:ring-2 ${
                          amountExceedsBalance
                            ? 'border-rose-300 text-rose-700 focus:ring-rose-200 focus:border-rose-500'
                            : 'border-slate-200 text-slate-900 focus:ring-[#7C3AED]/30 focus:border-[#7C3AED]'
                        }`}
                      />
                    </div>

                    {amountExceedsBalance ? (
                      <p className="text-[11px] font-semibold text-rose-600">
                        Amount exceeds your available owner balance of ₦
                        {availableOwnerBalanceNgn.toLocaleString()}.
                      </p>
                    ) : parsedPayoutAmountNgn >= 100 ? (
                      <div className="flex items-center justify-between text-[11px] text-slate-500 px-1">
                        <span>Estimated Paystack transfer fee</span>
                        <span className="font-bold text-slate-700 tabular-nums">
                          ₦{estimatedTransferFeeNgn.toLocaleString()}
                        </span>
                      </div>
                    ) : null}
                  </div>

                  {/* Optional Narration */}
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-700">
                      Transfer Narration (Optional)
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={payoutNote}
                      onChange={(e) => setPayoutNote(e.target.value)}
                      placeholder="Twele SMS Owner Withdrawal"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/30 focus:border-[#7C3AED]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={!canProceedToConfirm}
                    className="w-full py-3 rounded-2xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white font-extrabold text-sm shadow-sm transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    Review Transfer Summary
                  </button>
                </form>
              ) : (
                /* Step 2: Transfer Summary & Final Authorization */
                <div className="space-y-4">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/80 divide-y divide-slate-200/70 text-xs">
                    <div className="p-3.5 flex items-center justify-between gap-3">
                      <span className="text-slate-500 font-semibold">Account Name</span>
                      <span className="font-extrabold text-slate-900 text-right">
                        {resolvedAccountName}
                      </span>
                    </div>
                    <div className="p-3.5 flex items-center justify-between gap-3">
                      <span className="text-slate-500 font-semibold">Destination Bank</span>
                      <span className="font-bold text-slate-900 text-right">
                        {selectedBank?.name}
                      </span>
                    </div>
                    <div className="p-3.5 flex items-center justify-between gap-3">
                      <span className="text-slate-500 font-semibold">Account Number</span>
                      <span className="font-mono font-bold text-slate-900">
                        {payoutAccountNumber}
                      </span>
                    </div>
                    <div className="p-3.5 flex items-center justify-between gap-3">
                      <span className="text-slate-500 font-semibold">Withdrawal Amount</span>
                      <span className="text-base font-extrabold text-[#6D28D9] tabular-nums">
                        ₦{parsedPayoutAmountNgn.toLocaleString()}
                      </span>
                    </div>
                    <div className="p-3.5 flex items-center justify-between gap-3">
                      <span className="text-slate-500 font-semibold">Paystack Transfer Fee</span>
                      <span className="font-bold text-slate-800 tabular-nums">
                        ₦{estimatedTransferFeeNgn.toLocaleString()}
                      </span>
                    </div>
                    <div className="p-3.5 flex items-center justify-between gap-3">
                      <span className="text-slate-500 font-semibold">Narration</span>
                      <span className="font-semibold text-slate-700 text-right truncate max-w-[220px]">
                        {payoutNote.trim() || 'Twele SMS Owner Withdrawal'}
                      </span>
                    </div>
                    <div className="p-3.5 flex items-center justify-between gap-3 bg-white rounded-b-2xl">
                      <span className="text-slate-600 font-bold">Remaining Owner Balance</span>
                      <span className="font-extrabold text-emerald-700 tabular-nums">
                        ₦{Math.max(0, availableOwnerBalanceNgn - parsedPayoutAmountNgn).toLocaleString()}
                      </span>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-500 leading-relaxed px-1">
                    Funds will be sent from your Paystack balance to the verified NUBAN account
                    above. Your owner profit ledger is only deducted once Paystack confirms
                    transfer initiation.
                  </p>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={payoutSubmitting}
                      onClick={() => {
                        setPayoutStep('form');
                        setPayoutError(null);
                      }}
                      className="py-3 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-sm transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      disabled={payoutSubmitting}
                      onClick={() => void handleAuthorizeTransfer()}
                      className="py-3 rounded-2xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white font-extrabold text-sm shadow-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {payoutSubmitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Sending...</span>
                        </>
                      ) : (
                        <span>Authorize Transfer</span>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* Recent Withdrawals inside Modal */}
              {mergedPayoutRequests.length > 0 && payoutStep === 'form' && (
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <div className="text-xs font-bold text-slate-700">Recent Withdrawals</div>
                  <div className="space-y-2 max-h-44 overflow-y-auto">
                    {mergedPayoutRequests.slice(0, 6).map((p) => {
                      const badge = getPayoutStatusMeta(p.status);
                      return (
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
                          <div className="text-right shrink-0 space-y-1">
                            <div className="font-extrabold text-slate-900 tabular-nums">
                              {formatMoney(p.amountKobo)}
                            </div>
                            <span
                              className={`inline-block px-1.5 py-0.5 rounded border text-[9px] font-extrabold ${badge.badgeClass}`}
                            >
                              {badge.label}
                            </span>
                          </div>
                        </div>
                      );
                    })}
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
