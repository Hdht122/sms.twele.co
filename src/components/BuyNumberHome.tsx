import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  CalendarClock,
  Camera,
  Check,
  ChevronDown,
  CreditCard,
  Globe,
  Mail,
  MessageCircle,
  Music2,
  Search,
  Send,
  Share2,
  ShoppingBag,
  Smartphone,
  Wallet,
} from 'lucide-react';
import {
  COUNTRY_OPTIONS,
  SERVICE_OPTIONS,
  calculateDynamicNairaPrice,
  formatNaira,
} from '../lib/catalog';
import { toUserFriendlyError } from '../lib/errorFormat';
import type { ChannelType, RentalMode, UserProfile } from '../types';

interface BuyNumberHomeProps {
  userProfile: UserProfile;
  exchangeRateNgn: number;
  markupNgn: number;
  onOpenFund: () => void;
  onGetNumber: (input: {
    type: ChannelType;
    region: string;
    platformName: string;
    rentalMode: RentalMode;
    costCents: number;
  }) => Promise<void>;
  onBackHome?: () => void;
  onOpenRent30Day?: () => void;
}

const SERVICE_ICONS: Record<string, typeof MessageCircle> = {
  whatsapp: MessageCircle,
  telegram: Send,
  tiktok: Music2,
  instagram: Camera,
  google: Mail,
  facebook: Share2,
  twitter: Globe,
  openai: Bot,
  paypal: CreditCard,
  amazon: ShoppingBag,
};

export function BuyNumberHome({
  userProfile,
  exchangeRateNgn,
  markupNgn,
  onOpenFund,
  onGetNumber,
  onBackHome,
  onOpenRent30Day,
}: BuyNumberHomeProps) {
  const [serviceSearch, setServiceSearch] = useState('');
  const [showAllServices, setShowAllServices] = useState(false);
  const [selectedServiceId, setSelectedServiceId] = useState('whatsapp');
  const [customAppName, setCustomAppName] = useState('');
  const [isServiceOpen, setIsServiceOpen] = useState(false);

  const [countrySearch, setCountrySearch] = useState('');
  const [selectedCountryCode, setSelectedCountryCode] = useState('US');
  const [isCountryOpen, setIsCountryOpen] = useState(false);

  const [isPurchasing, setIsPurchasing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [smsProviderDown, setSmsProviderDown] = useState(false);
  const [smsMaintenanceMessage, setSmsMaintenanceMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/services/status')
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            smspool?: { status?: string; operational?: boolean };
            services?: { sms?: { operational?: boolean; status?: string; message?: string | null } };
          } | null
        ) => {
          if (!active || !data) return;
          const isDown =
            data.services?.sms?.operational === false ||
            data.services?.sms?.status === 'down' ||
            data.smspool?.operational === false ||
            data.smspool?.status === 'down';
          setSmsProviderDown(isDown);
          setSmsMaintenanceMessage(
            isDown
              ? data.services?.sms?.message ||
                  'Temporarily under provider maintenance; please check back shortly.'
              : null
          );
        }
      )
      .catch(() => {
        // Non-fatal
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredServices = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    if (!q) return SERVICE_OPTIONS;
    return SERVICE_OPTIONS.filter(
      (s) => s.name.toLowerCase().includes(q) || s.category.toLowerCase().includes(q)
    );
  }, [serviceSearch]);

  const displayedServices = useMemo(() => {
    if (showAllServices || serviceSearch.trim()) {
      return filteredServices;
    }
    return filteredServices.slice(0, 150);
  }, [filteredServices, showAllServices, serviceSearch]);

  const filteredCountries = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return COUNTRY_OPTIONS;
    return COUNTRY_OPTIONS.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.dialCode.includes(q) ||
        c.code.toLowerCase().includes(q)
    );
  }, [countrySearch]);

  const activeService = useMemo(
    () => SERVICE_OPTIONS.find((s) => s.id === selectedServiceId) || SERVICE_OPTIONS[0],
    [selectedServiceId]
  );

  const activeCountry = useMemo(
    () => COUNTRY_OPTIONS.find((c) => c.code === selectedCountryCode) || COUNTRY_OPTIONS[0],
    [selectedCountryCode]
  );

  const pricing = useMemo(
    () =>
      calculateDynamicNairaPrice(activeCountry, activeService, exchangeRateNgn, markupNgn),
    [activeCountry, activeService, exchangeRateNgn, markupNgn]
  );

  const hasEnoughBalance = userProfile.balanceCents >= pricing.totalKobo;
  const ActiveServiceIcon = SERVICE_ICONS[activeService.id] || Smartphone;

  const handleGetNumber = async () => {
    if (smsProviderDown) {
      setError(
        smsMaintenanceMessage ||
          'Temporarily under provider maintenance; please check back shortly.'
      );
      return;
    }
    if (!hasEnoughBalance) {
      onOpenFund();
      return;
    }

    const platformLabel =
      selectedServiceId === 'custom' && customAppName.trim()
        ? customAppName.trim()
        : activeService.name;

    setIsPurchasing(true);
    setError(null);
    try {
      await onGetNumber({
        type: 'sms',
        region: activeCountry.code,
        platformName: platformLabel,
        rentalMode: 'one_time',
        costCents: pricing.totalKobo,
      });
    } catch (err) {
      setError(toUserFriendlyError(err, 'Unable to buy number right now. Please try again.'));
    } finally {
      setIsPurchasing(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto px-4 py-5 space-y-5 pb-24">
      {(onBackHome || onOpenRent30Day) && (
        <div className="flex items-center justify-between gap-2">
          {onBackHome ? (
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 bg-white/90 hover:bg-white rounded-xl shadow-xs text-xs font-semibold text-slate-800 cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Home</span>
            </button>
          ) : (
            <span />
          )}

          {onOpenRent30Day && (
            <button
              type="button"
              onClick={onOpenRent30Day}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-bold text-[#E11D74] bg-white/95 hover:bg-white rounded-xl shadow-xs cursor-pointer transition-colors"
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span>Rent 30-Day Number</span>
            </button>
          )}
        </div>
      )}

      {/* Country Selector Card (Step 1) */}
      <section className="bg-white border border-slate-200 shadow-xs rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
            1. Select Country ({COUNTRY_OPTIONS.length})
          </label>
        </div>

        <button
          type="button"
          onClick={() => {
            setIsCountryOpen((v) => !v);
            setIsServiceOpen(false);
          }}
          className="w-full flex items-center justify-between gap-3 px-3.5 py-3 bg-slate-50 border border-slate-200 hover:border-[#E11D74] rounded-xl text-left cursor-pointer transition-colors"
        >
          <span className="flex items-center gap-3 min-w-0">
            <span className="text-2xl leading-none shrink-0" aria-hidden="true">
              {activeCountry.flag}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-slate-900 truncate">
                {activeCountry.name}
              </span>
              <span className="block text-[11px] font-mono text-slate-500">
                Dial code {activeCountry.dialCode}
              </span>
            </span>
          </span>
          <ChevronDown
            className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
              isCountryOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {isCountryOpen && (
          <div className="bg-white border border-slate-200 rounded-xl p-2.5 space-y-2 shadow-md">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={countrySearch}
                onChange={(e) => setCountrySearch(e.target.value)}
                placeholder="Search USA, UK, Nigeria, +44, +234..."
                className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#E11D74]"
              />
            </div>
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
              {filteredCountries.length === 0 ? (
                <div className="p-3 text-xs text-slate-500 text-center">No matching country.</div>
              ) : (
                filteredCountries.map((c) => {
                  const selected = c.code === selectedCountryCode;
                  return (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => {
                        setSelectedCountryCode(c.code);
                        setIsCountryOpen(false);
                      }}
                      className="w-full flex items-center justify-between gap-3 px-2.5 py-2.5 hover:bg-slate-50 rounded-lg text-left cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span className="text-lg leading-none shrink-0">{c.flag}</span>
                        <span className="text-xs font-medium text-slate-900 truncate">
                          {c.name}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500 shrink-0">
                          {c.dialCode}
                        </span>
                      </span>
                      {selected && <Check className="w-4 h-4 text-[#E11D74] shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Featured Countries */}
        <div className="flex flex-wrap gap-1.5">
          {COUNTRY_OPTIONS.filter((c) => ['US', 'UK', 'CA', 'NL', 'DE'].includes(c.code)).map(
            (c) => {
              const active = c.code === selectedCountryCode;
              return (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => setSelectedCountryCode(c.code)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'bg-pink-50 border-[#E11D74] text-[#E11D74]'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <span>{c.flag}</span>
                  <span>{c.code}</span>
                  <span className="font-mono text-[10px] opacity-75">{c.dialCode}</span>
                </button>
              );
            }
          )}
        </div>
      </section>

      {/* Service Selector Card (Step 2) */}
      <section className="bg-white border border-slate-200 shadow-xs rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
            2. Select Service / App
          </label>
        </div>

        <button
          type="button"
          onClick={() => {
            setIsServiceOpen((v) => !v);
            setIsCountryOpen(false);
          }}
          className="w-full flex items-center justify-between gap-3 px-3.5 py-3 bg-slate-50 border border-slate-200 hover:border-[#E11D74] rounded-xl text-left cursor-pointer transition-colors"
        >
          <span className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-pink-50 border border-pink-200 text-[#E11D74] flex items-center justify-center shrink-0">
              <ActiveServiceIcon className="w-4 h-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-slate-900 truncate">
                {activeService.name}
              </span>
              <span className="block text-[11px] text-slate-500">{activeService.category}</span>
            </span>
          </span>
          <ChevronDown
            className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
              isServiceOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {isServiceOpen && (
          <div className="bg-white border border-slate-200 rounded-xl p-2.5 space-y-2.5 shadow-md">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={serviceSearch}
                onChange={(e) => setServiceSearch(e.target.value)}
                placeholder={`Search ${SERVICE_OPTIONS.length.toLocaleString()} apps (WhatsApp, Cash App, Binance...)`}
                className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#E11D74]"
              />
            </div>

            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
              {displayedServices.length === 0 ? (
                <div className="p-3 text-center space-y-2">
                  <div className="text-xs text-slate-500">
                    No exact match for &ldquo;{serviceSearch}&rdquo;.
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomAppName(serviceSearch.trim());
                      setSelectedServiceId('custom');
                      setIsServiceOpen(false);
                    }}
                    className="px-3 py-1.5 text-xs font-bold text-[#E11D74] bg-pink-50 border border-pink-200 rounded-lg cursor-pointer"
                  >
                    Use &ldquo;{serviceSearch.trim() || 'Custom App'}&rdquo;
                  </button>
                </div>
              ) : (
                <>
                  {displayedServices.map((s) => {
                    const Icon = SERVICE_ICONS[s.id] || Smartphone;
                    const selected = s.id === selectedServiceId;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setSelectedServiceId(s.id);
                          setIsServiceOpen(false);
                        }}
                        className="w-full flex items-center justify-between gap-3 px-2.5 py-2.5 hover:bg-slate-50 rounded-lg text-left cursor-pointer"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon className="w-4 h-4 text-[#E11D74] shrink-0" />
                          <span className="text-xs font-medium text-slate-900 truncate">
                            {s.name}
                          </span>
                        </span>
                        <span className="flex items-center gap-2 shrink-0">
                          <span className="text-[10px] text-slate-400">{s.category}</span>
                          {selected && <Check className="w-4 h-4 text-[#E11D74]" />}
                        </span>
                      </button>
                    );
                  })}

                  {filteredServices.length > displayedServices.length && (
                    <button
                      type="button"
                      onClick={() => setShowAllServices(true)}
                      className="w-full py-2.5 text-xs font-bold text-[#E11D74] hover:bg-pink-50 rounded-lg cursor-pointer text-center"
                    >
                      Show all {filteredServices.length.toLocaleString()} apps
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* Quick App Chips */}
        <div className="flex flex-wrap gap-1.5">
          {SERVICE_OPTIONS.slice(0, 7).map((s) => {
            const Icon = SERVICE_ICONS[s.id] || Smartphone;
            const active = s.id === selectedServiceId;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedServiceId(s.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                  active
                    ? 'bg-pink-50 border-[#E11D74] text-[#E11D74]'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{s.name.split(' / ')[0]}</span>
              </button>
            );
          })}
        </div>

        {selectedServiceId === 'custom' && (
          <input
            type="text"
            value={customAppName}
            onChange={(e) => setCustomAppName(e.target.value)}
            placeholder="Enter app or website name (e.g. OPay, Kuda, Binance)"
            className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#E11D74]"
          />
        )}
      </section>

      {/* Dynamic Price Card */}
      <section className="bg-white border border-slate-200 shadow-xs rounded-2xl p-4 space-y-4">
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2 text-xs">
          <div className="flex items-center justify-between text-slate-600">
            <span>
              Base Rate (${pricing.wholesaleUsd.toFixed(2)} × ₦{exchangeRateNgn.toLocaleString('en-NG')})
            </span>
            <span className="font-mono tabular-nums text-slate-900 font-semibold">
              ₦{pricing.wholesaleNaira.toLocaleString('en-NG')}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-600">
            <span>Service Margin</span>
            <span className="font-mono tabular-nums text-slate-900 font-semibold">
              +₦{pricing.markupNaira.toLocaleString('en-NG')}
            </span>
          </div>
          <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-900">Total Price</span>
            <span className="text-2xl font-bold font-mono tabular-nums text-[#E11D74]">
              {formatNaira(pricing.totalKobo)}
            </span>
          </div>
        </div>

        {smsProviderDown && (
          <div
            role="status"
            className="p-3 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              {smsMaintenanceMessage ||
                'Temporarily under provider maintenance; please check back shortly.'}
            </span>
          </div>
        )}

        {error && (
          <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl">
            {error}
          </div>
        )}

        {hasEnoughBalance ? (
          <button
            type="button"
            onClick={handleGetNumber}
            disabled={isPurchasing || smsProviderDown}
            className="w-full py-3.5 px-4 text-sm font-bold text-white bg-[#E11D74] hover:bg-pink-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl transition-colors cursor-pointer"
          >
            {isPurchasing
              ? 'Buying Number...'
              : smsProviderDown
                ? 'Service Under Maintenance'
                : `Buy Number • ${formatNaira(pricing.totalKobo)}`}
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenFund}
            disabled={smsProviderDown}
            className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-4 text-sm font-bold text-white bg-[#E11D74] hover:bg-pink-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl transition-colors cursor-pointer"
          >
            <Wallet className="w-4 h-4" />
            <span>
              {smsProviderDown
                ? 'Service Under Maintenance'
                : `Fund Wallet (${formatNaira(pricing.totalKobo)} required)`}
            </span>
          </button>
        )}
      </section>
    </div>
  );
}
