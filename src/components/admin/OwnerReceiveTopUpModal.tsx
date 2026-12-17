import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  Landmark,
  Loader2,
  RefreshCw,
  Server,
  Wallet,
  X,
} from 'lucide-react';
import { authedFetchJson } from '../../lib/authedFetch';
import { formatNaira } from '../../lib/catalog';
import type {
  OwnerPayoutRequestRecord,
  ProviderHealthEntry,
  ProviderLowFundsAlert,
} from './adminTypes';

interface MoniepointAccountInfo {
  accountNumber: string;
  accountName: string;
  bankName: string;
  accountReference: string;
}

interface OwnerReceiveTopUpModalProps {
  isOpen: boolean;
  ownerBalanceKobo: number;
  ownerName: string;
  ownerEmail: string;
  bankNamePreference: 'Wema Bank' | 'Moniepoint';
  providers: ProviderHealthEntry[];
  lowFundsAlerts: ProviderLowFundsAlert[];
  isRefreshingProviders: boolean;
  recentPayouts?: OwnerPayoutRequestRecord[];
  onRefreshProviders: () => Promise<void> | void;
  onDismissLowFundsAlert: (provider: 'smspool' | 'clubkonnect') => Promise<void> | void;
  onOpenPaystackCryptoTopUp: () => void;
  onCopyText: (value: string, label: string) => void;
  onClose: () => void;
}

const PROVIDER_META: Record<
  'smspool' | 'clubkonnect',
  {
    serviceScope: string;
    portalUrl: string;
    portalLabel: string;
  }
> = {
  smspool: {
    serviceScope: 'Virtual SMS & OTP Numbers',
    portalUrl: 'https://www.smspool.net/deposit',
    portalLabel: 'Top up SMSPool',
  },
  clubkonnect: {
    serviceScope: 'Airtime, Data, Cable & Electricity',
    portalUrl: 'https://www.nellobytesystems.com',
    portalLabel: 'Top up Clubkonnect',
  },
};

function formatShortTime(iso: string | null): string {
  if (!iso) return 'Not checked yet';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Just now';
  return parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function OwnerReceiveTopUpModal({
  isOpen,
  ownerBalanceKobo,
  ownerName,
  ownerEmail,
  bankNamePreference,
  providers,
  lowFundsAlerts,
  isRefreshingProviders,
  recentPayouts = [],
  onRefreshProviders,
  onDismissLowFundsAlert,
  onOpenPaystackCryptoTopUp,
  onCopyText,
  onClose,
}: OwnerReceiveTopUpModalProps) {
  const [receiveAccount, setReceiveAccount] = useState<MoniepointAccountInfo | null>(null);
  const [monnifyConfigured, setMonnifyConfigured] = useState(true);
  const [isLoadingBank, setIsLoadingBank] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [dismissingProvider, setDismissingProvider] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setIsLoadingBank(true);
    void authedFetchJson<{
      configured?: boolean;
      account?: MoniepointAccountInfo | null;
    }>('/api/monnify/account')
      .then(({ res, data }) => {
        if (!active) return;
        if (res.ok) {
          setMonnifyConfigured(data.configured !== false);
          setReceiveAccount(data.account || null);
        }
      })
      .catch(() => {
        if (active) setReceiveAccount(null);
      })
      .finally(() => {
        if (active) setIsLoadingBank(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const latestPayoutBank = recentPayouts.find(
    (p) => p.accountNumber && p.bankName && p.accountName
  );

  const handleCopy = (key: string, value: string, label: string) => {
    onCopyText(value, label);
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/45"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="owner-receive-topup-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-[#F7F6FB] border border-purple-100 rounded-t-3xl sm:rounded-3xl shadow-2xl text-slate-900"
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 py-4 border-b border-purple-100 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-2xl bg-[#F5F3FF] border border-purple-200/70 text-[#6D28D9] flex items-center justify-center shrink-0">
              <ArrowDownLeft className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2
                id="owner-receive-topup-title"
                className="text-base font-extrabold font-display text-slate-900 truncate"
              >
                Receive &amp; Provider Top-up
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Owner Profit Balance:{' '}
                <span className="font-mono font-bold text-emerald-700 tabular-nums">
                  {formatNaira(ownerBalanceKobo)}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-5">
          {/* Active Low-Funds Urgent Banners */}
          {lowFundsAlerts.length > 0 && (
            <section className="space-y-2.5">
              {lowFundsAlerts.map((alert) => (
                <div
                  key={alert.id}
                  className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-rose-900">
                          {alert.label} Low Provider Funds
                        </div>
                        <p className="text-[11px] text-rose-800 leading-relaxed mt-0.5 break-words">
                          Failed on <strong>{alert.serviceName}</strong> ({alert.occurrences}x):{' '}
                          {alert.errorMessage}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={dismissingProvider === alert.provider}
                      onClick={async () => {
                        setDismissingProvider(alert.provider);
                        try {
                          await onDismissLowFundsAlert(alert.provider);
                        } finally {
                          setDismissingProvider(null);
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 hover:bg-rose-100 text-[11px] font-bold text-rose-800 shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      {dismissingProvider === alert.provider ? '...' : 'Dismiss'}
                    </button>
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* SECTION 1: Live Upstream Provider Balances */}
          <section className="bg-white border border-purple-100/90 rounded-3xl p-4 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Server className="w-4 h-4 text-[#7C3AED] shrink-0" />
                <h3 className="text-sm font-extrabold text-slate-900 font-display truncate">
                  Provider Balances
                </h3>
              </div>
              <button
                type="button"
                disabled={isRefreshingProviders}
                onClick={() => void onRefreshProviders()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F5F3FF] hover:bg-purple-100 text-[#6D28D9] text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isRefreshingProviders ? 'animate-spin' : ''}`}
                />
                <span>{isRefreshingProviders ? 'Checking...' : 'Refresh'}</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {(['smspool', 'clubkonnect'] as const).map((providerId) => {
                const entry = providers.find((p) => p.provider === providerId);
                const lowAlert = lowFundsAlerts.find((a) => a.provider === providerId);
                const meta = PROVIDER_META[providerId];
                const isLow = Boolean(lowAlert);
                const statusLabel = isLow
                  ? 'Low Funds'
                  : !entry?.configured
                    ? 'Not Configured'
                    : entry.status === 'down'
                      ? 'Offline'
                      : entry.status === 'degraded'
                        ? 'Degraded'
                        : 'Operational';

                const badgeTone = isLow
                  ? 'bg-rose-100 text-rose-800 border-rose-200'
                  : !entry?.configured
                    ? 'bg-slate-100 text-slate-600 border-slate-200'
                    : entry.status === 'down'
                      ? 'bg-rose-100 text-rose-800 border-rose-200'
                      : entry.status === 'degraded'
                        ? 'bg-amber-100 text-amber-800 border-amber-200'
                        : 'bg-emerald-100 text-emerald-800 border-emerald-200';

                return (
                  <div
                    key={providerId}
                    className={`rounded-2xl border p-3.5 space-y-2.5 ${
                      isLow
                        ? 'bg-rose-50/50 border-rose-200'
                        : 'bg-slate-50/75 border-slate-200/80'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-extrabold text-slate-900">
                            {entry?.label || (providerId === 'smspool' ? 'SMSPool' : 'Clubkonnect')}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeTone}`}
                          >
                            {statusLabel}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">{meta.serviceScope}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-base font-extrabold font-mono tabular-nums text-slate-900">
                          {entry?.balanceFormatted || (entry?.configured ? '—' : 'Unlinked')}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Checked: {formatShortTime(entry?.lastCheckedAt ?? null)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70">
                      <span className="text-[11px] text-slate-500 truncate">
                        {entry?.lastError
                          ? entry.lastError
                          : entry?.configured
                            ? 'Live upstream balance connected'
                            : 'Add API key on host to monitor live balance'}
                      </span>
                      <a
                        href={meta.portalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-[11px] font-bold shrink-0"
                      >
                        <span>{meta.portalLabel}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* SECTION 2: Owner Bank Receive Details */}
          <section className="bg-white border border-purple-100/90 rounded-3xl p-4 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Landmark className="w-4 h-4 text-[#7C3AED] shrink-0" />
                <h3 className="text-sm font-extrabold text-slate-900 font-display truncate">
                  Owner Bank Receive Details
                </h3>
              </div>
              <span className="px-2 py-0.5 rounded-lg bg-purple-50 text-[#6D28D9] text-[10px] font-bold">
                {bankNamePreference}
              </span>
            </div>

            {isLoadingBank ? (
              <div className="py-5 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-[#7C3AED]" />
                <span>Loading Owner bank receive account...</span>
              </div>
            ) : receiveAccount ? (
              <div className="rounded-2xl bg-[#F8F7FD] border border-purple-200/80 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Dedicated Bank
                    </div>
                    <div className="text-sm font-extrabold text-slate-900">
                      {receiveAccount.bankName}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                    Auto-Credit
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 bg-white border border-purple-100 rounded-xl px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold text-slate-500">Account Number</div>
                    <div className="text-base font-extrabold font-mono tracking-wider text-[#6D28D9] tabular-nums">
                      {receiveAccount.accountNumber}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy('monnify-acct', receiveAccount.accountNumber, 'Account number')
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-bold shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'monnify-acct' ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500">Account Name</span>
                  <span className="font-bold text-slate-900 truncate">
                    {receiveAccount.accountName || ownerName}
                  </span>
                </div>
              </div>
            ) : latestPayoutBank ? (
              <div className="rounded-2xl bg-[#F8F7FD] border border-purple-200/80 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Owner Linked Bank
                    </div>
                    <div className="text-sm font-extrabold text-slate-900">
                      {latestPayoutBank.bankName}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-purple-100 text-[#6D28D9] text-[10px] font-bold">
                    Verified
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 bg-white border border-purple-100 rounded-xl px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold text-slate-500">Account Number</div>
                    <div className="text-base font-extrabold font-mono tracking-wider text-[#6D28D9] tabular-nums">
                      {latestPayoutBank.accountNumber}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        'payout-acct',
                        latestPayoutBank.accountNumber,
                        'Owner account number'
                      )
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-bold shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'payout-acct' ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500">Account Name</span>
                  <span className="font-bold text-slate-900 truncate">
                    {latestPayoutBank.accountName}
                  </span>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                  <Wallet className="w-4 h-4 text-[#7C3AED]" />
                  <span>
                    {monnifyConfigured
                      ? 'No dedicated bank account generated yet'
                      : 'Moniepoint virtual account not yet configured on host'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Owner account ({ownerEmail}) can receive instant NGN deposits via Paystack or
                  Crypto below, or generate a Moniepoint bank account once Monnify keys are live.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={onOpenPaystackCryptoTopUp}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-2xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs sm:text-sm font-bold shadow-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <CreditCard className="w-4 h-4" />
              <span>Deposit via Paystack or Crypto</span>
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
