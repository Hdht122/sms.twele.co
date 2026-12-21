import { useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  CreditCard,
  ExternalLink,
  RefreshCw,
  Server,
  X,
} from 'lucide-react';
import { formatNaira } from '../../lib/catalog';
import type {
  OwnerPayoutRequestRecord,
  ProviderHealthEntry,
  ProviderLowFundsAlert,
} from './adminTypes';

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
  onDismissLowFundsAlert: (provider: 'smspool' | 'clubkonnect' | 'esim_access' | 'smm_gateway') => Promise<void> | void;
  onOpenPaystackCryptoTopUp: () => void;
  onCopyText: (value: string, label: string) => void;
  onClose: () => void;
}

type ActiveProviderId = 'smspool' | 'clubkonnect' | 'esim_access' | 'smm_gateway';

const ACTIVE_PROVIDER_IDS: readonly ActiveProviderId[] = [
  'smspool',
  'clubkonnect',
  'esim_access',
  'smm_gateway',
];

const PROVIDER_META: Record<
  ActiveProviderId,
  {
    defaultLabel: string;
    serviceScope: string;
    fallbackPortalUrl: string | null;
    portalLabel: string;
  }
> = {
  smspool: {
    defaultLabel: 'SMSPool',
    serviceScope: 'Virtual SMS & OTP Numbers',
    fallbackPortalUrl: 'https://www.smspool.net/deposit',
    portalLabel: 'Top up SMSPool',
  },
  clubkonnect: {
    defaultLabel: 'Clubkonnect',
    serviceScope: 'Airtime, Data, Cable & Electricity',
    fallbackPortalUrl: 'https://www.nellobytesystems.com',
    portalLabel: 'Top up Clubkonnect',
  },
  esim_access: {
    defaultLabel: 'eSIM Access',
    serviceScope: 'Travel eSIM Data Plans',
    fallbackPortalUrl: 'https://console.esimaccess.com',
    portalLabel: 'Top up eSIM Access',
  },
  smm_gateway: {
    defaultLabel: 'Social Gateway',
    serviceScope: 'Social Boost & Engagement',
    fallbackPortalUrl: null,
    portalLabel: 'Top up Social Gateway',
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
  providers,
  lowFundsAlerts,
  isRefreshingProviders,
  onRefreshProviders,
  onDismissLowFundsAlert,
  onOpenPaystackCryptoTopUp,
  onClose,
}: OwnerReceiveTopUpModalProps) {
  const [dismissingProvider, setDismissingProvider] = useState<string | null>(null);

  if (!isOpen) return null;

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

        <div className="p-4 sm:p-5 space-y-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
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

          {/* Live Upstream Provider Balances */}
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
              {ACTIVE_PROVIDER_IDS.map((providerId) => {
                const entry = providers.find((p) => p.provider === providerId);
                const lowAlert = lowFundsAlerts.find((a) => a.provider === providerId);
                const meta = PROVIDER_META[providerId];
                const isLow = Boolean(lowAlert);
                const effectivePortalUrl = entry?.portalUrl || meta.fallbackPortalUrl;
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
                            {entry?.label || meta.defaultLabel}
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
                            : providerId === 'smm_gateway'
                              ? 'Add SMM_API_URL & SMM_API_KEY on host to connect'
                              : 'Add API key on host to monitor live balance'}
                      </span>
                      {effectivePortalUrl ? (
                        <a
                          href={effectivePortalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-[11px] font-bold shrink-0 whitespace-nowrap"
                        >
                          <span>{meta.portalLabel}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-200/80 text-slate-600 text-[11px] font-bold shrink-0 whitespace-nowrap">
                          Set SMM_API_URL
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Direct Paystack / Crypto Deposit CTA (Owner Bank Receive box removed per user request) */}
          <button
            type="button"
            onClick={onOpenPaystackCryptoTopUp}
            className="w-full min-h-[48px] py-3 px-4 rounded-2xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm font-bold shadow-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <CreditCard className="w-4 h-4" />
            <span>Deposit via Paystack or Crypto</span>
          </button>
        </div>
      </div>
    </div>
  );
}
