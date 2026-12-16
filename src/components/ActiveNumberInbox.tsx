import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Globe,
  MessageSquare,
  PhoneCall,
  PhoneForwarded,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { OrderReceiptModal } from './OrderReceiptModal';
import {
  COUNTRY_OPTIONS,
  RENTAL_TIER_OPTIONS,
  SERVICE_OPTIONS,
  calculate30DayRentalPrice,
  formatNaira,
} from '../lib/catalog';
import { formatRelativeTime } from '../lib/codeExtractor';
import { toUserFriendlyError } from '../lib/errorFormat';
import { isLiveSmsProvider } from '../lib/smsClient';
import type {
  Channel,
  ChannelType,
  OrderRecord,
  RentalMode,
  RentalTier,
  ServiceScope,
  UserProfile,
  VerificationMessage,
  VoiceRouting,
} from '../types';

interface ActiveNumberInboxProps {
  userProfile: UserProfile;
  channels: Channel[];
  orders: OrderRecord[];
  messages: VerificationMessage[];
  selectedChannelId: string | 'all';
  openedFromHistory: boolean;
  exchangeRateNgn: number;
  markupNgn: number;
  onSelectChannel: (channelId: string) => void;
  onSimulateOtp: (
    channel: Channel,
    order: OrderRecord | undefined,
    kind?: 'sms' | 'call'
  ) => Promise<void>;
  onCheckLiveOtp: (
    channel: Channel,
    order?: OrderRecord,
    silent?: boolean
  ) => Promise<boolean>;
  onCancelAndRefund: (order: OrderRecord, channel: Channel) => Promise<void>;
  onRent30DayNumber: (input: {
    type: ChannelType;
    region: string;
    platformName: string;
    rentalMode: RentalMode;
    costCents: number;
    rentalTier: RentalTier;
    serviceScope: ServiceScope;
    voiceRouting?: VoiceRouting;
    forwardingNumber?: string;
  }) => Promise<void>;
  onRenewChannel: (channel: Channel, renewCostCents: number) => Promise<void>;
  onUpdateVoiceRouting: (
    channelId: string,
    voiceRouting: VoiceRouting,
    forwardingNumber: string | null
  ) => Promise<void>;
  onOpenFund: () => void;
  onCopyToast: (msg: string) => void;
  onGoBuyNumber: () => void;
  initialSubTab?: 'active' | 'rent';
  onBackToMenu?: () => void;
}

const TWENTY_MIN_MS = 20 * 60 * 1000;
const POPULAR_RENTAL_COUNTRIES = ['US', 'UK', 'CA', 'NL', 'DE'];

function formatCountdown(msRemaining: number): string {
  const totalSec = Math.max(0, Math.floor(msRemaining / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatDaysRemaining(expiresAtMs: number | null | undefined, nowMs: number): string {
  if (!expiresAtMs) return '30d left';
  const diff = Math.max(0, expiresAtMs - nowMs);
  const days = Math.floor(diff / (24 * 60 * 60 * 1000));
  const hours = Math.floor((diff % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
  if (days > 0) return `${days}d ${hours}h left`;
  const mins = Math.floor((diff % (60 * 60 * 1000)) / 60000);
  return `${hours}h ${mins}m left`;
}

function tierDisplayName(tier: RentalTier | null | undefined): string {
  switch (tier) {
    case 'premium_sms':
      return 'Premium SMS · Unlimited';
    case 'voice':
      return 'Voice Number';
    case 'premium_voice':
      return 'Premium Voice · Unlimited SMS';
    case 'sms':
    default:
      return 'SMS Number · 30d';
  }
}

export function ActiveNumberInbox({
  userProfile,
  channels,
  orders,
  messages,
  selectedChannelId,
  openedFromHistory,
  exchangeRateNgn,
  markupNgn,
  onSelectChannel,
  onSimulateOtp,
  onCheckLiveOtp,
  onCancelAndRefund,
  onRent30DayNumber,
  onRenewChannel,
  onUpdateVoiceRouting,
  onOpenFund,
  onCopyToast,
  onGoBuyNumber,
  initialSubTab,
  onBackToMenu,
}: ActiveNumberInboxProps) {
  const activeChannels = useMemo(
    () => channels.filter((c) => c.status === 'active'),
    [channels]
  );

  const [subTab, setSubTab] = useState<'active' | 'rent'>(() =>
    initialSubTab || (activeChannels.length > 0 || openedFromHistory ? 'active' : 'rent')
  );
  const prevSelectedIdRef = useRef<string | 'all'>(selectedChannelId);

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  useEffect(() => {
    if (openedFromHistory) {
      setSubTab('active');
    } else if (
      selectedChannelId !== 'all' &&
      selectedChannelId !== prevSelectedIdRef.current &&
      activeChannels.some((c) => c.id === selectedChannelId)
    ) {
      setSubTab('active');
    }
    prevSelectedIdRef.current = selectedChannelId;
  }, [openedFromHistory, selectedChannelId, activeChannels]);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isSimulating, setIsSimulating] = useState(false);
  const [isCheckingLive, setIsCheckingLive] = useState(false);
  const [isSimulatingCall, setIsSimulatingCall] = useState(false);
  const [isRefunding, setIsRefunding] = useState(false);
  const [isRenewing, setIsRenewing] = useState(false);
  const [isSavingRouting, setIsSavingRouting] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const autoRefundedIdsRef = useRef<Set<string>>(new Set());

  // 30-day rental builder state
  const [rentalCountryCode, setRentalCountryCode] = useState('US');
  const [countryOpen, setCountryOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');
  const [selectedTierId, setSelectedTierId] = useState<RentalTier>('sms');
  const [serviceScope, setServiceScope] = useState<'single' | 'multiple'>('multiple');
  const [selectedServiceId, setSelectedServiceId] = useState('whatsapp');
  const [serviceOpen, setServiceOpen] = useState(false);
  const [serviceSearch, setServiceSearch] = useState('');
  const [voiceRouting, setVoiceRouting] = useState<VoiceRouting>('webphone');
  const [forwardingNumber, setForwardingNumber] = useState('');
  const [isRenting, setIsRenting] = useState(false);
  const [rentError, setRentError] = useState<string | null>(null);

  // Active voice routing editor state
  const [activeRoutingDraft, setActiveRoutingDraft] = useState<VoiceRouting>('webphone');
  const [activeForwardDraft, setActiveForwardDraft] = useState('');

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const visibleInboxChannels = useMemo(() => {
    if (openedFromHistory && selectedChannelId !== 'all') {
      const target = channels.find((c) => c.id === selectedChannelId);
      if (target && target.status !== 'active') {
        return [target, ...activeChannels];
      }
    }
    return activeChannels;
  }, [activeChannels, channels, openedFromHistory, selectedChannelId]);

  const activeChannel = useMemo(() => {
    if (selectedChannelId !== 'all') {
      const found = visibleInboxChannels.find((c) => c.id === selectedChannelId);
      if (found) return found;
    }
    return visibleInboxChannels[0] || null;
  }, [visibleInboxChannels, selectedChannelId]);

  useEffect(() => {
    if (activeChannel) {
      setActiveRoutingDraft(activeChannel.voiceRouting || 'webphone');
      setActiveForwardDraft(activeChannel.forwardingNumber || '');
    }
  }, [activeChannel]);

  const activeOrder = useMemo(() => {
    if (!activeChannel) return undefined;
    return orders.find((o) => o.channelId === activeChannel.id);
  }, [orders, activeChannel]);

  const channelMessages = useMemo(() => {
    if (!activeChannel) return [];
    return messages.filter((m) => m.channelId === activeChannel.id);
  }, [messages, activeChannel]);

  const latestOtpMessage = useMemo(
    () => channelMessages.find((m) => Boolean(m.extractedCode)) || channelMessages[0] || null,
    [channelMessages]
  );

  const countryInfo = useMemo(() => {
    if (!activeChannel) return null;
    return COUNTRY_OPTIONS.find((c) => c.code === activeChannel.region) || null;
  }, [activeChannel]);

  const is30DayRental = activeChannel?.rentalMode === 'rental_30d';

  const remainingMs = useMemo(() => {
    if (!activeChannel || is30DayRental) return 0;
    const deadline = new Date(activeChannel.createdAt).getTime() + TWENTY_MIN_MS;
    return Math.max(0, deadline - nowMs);
  }, [activeChannel, is30DayRental, nowMs]);

  const isWaitingForOtp =
    Boolean(activeChannel) &&
    !is30DayRental &&
    activeChannel?.status === 'active' &&
    !latestOtpMessage?.extractedCode &&
    activeOrder?.status === 'active';

  useEffect(() => {
    if (
      activeChannel &&
      activeOrder &&
      !is30DayRental &&
      isWaitingForOtp &&
      remainingMs === 0 &&
      !autoRefundedIdsRef.current.has(activeOrder.id)
    ) {
      autoRefundedIdsRef.current.add(activeOrder.id);
      void onCancelAndRefund(activeOrder, activeChannel);
    }
  }, [activeChannel, activeOrder, is30DayRental, isWaitingForOtp, remainingMs, onCancelAndRefund]);

  const rentalCountry = useMemo(
    () => COUNTRY_OPTIONS.find((c) => c.code === rentalCountryCode) || COUNTRY_OPTIONS[0],
    [rentalCountryCode]
  );

  const selectedTier = useMemo(
    () => RENTAL_TIER_OPTIONS.find((t) => t.id === selectedTierId) || RENTAL_TIER_OPTIONS[0],
    [selectedTierId]
  );

  const selectedService = useMemo(
    () => SERVICE_OPTIONS.find((s) => s.id === selectedServiceId) || SERVICE_OPTIONS[0],
    [selectedServiceId]
  );

  const effectiveScope: ServiceScope =
    selectedTier.id === 'sms' ? serviceScope : 'worldwide';

  const rentalPricing = useMemo(
    () =>
      calculate30DayRentalPrice(
        rentalCountry,
        selectedTier,
        effectiveScope,
        exchangeRateNgn,
        markupNgn
      ),
    [rentalCountry, selectedTier, effectiveScope, exchangeRateNgn, markupNgn]
  );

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

  const filteredServices = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    if (!q) return SERVICE_OPTIONS;
    return SERVICE_OPTIONS.filter(
      (s) => s.name.toLowerCase().includes(q) || s.category.toLowerCase().includes(q)
    );
  }, [serviceSearch]);

  const activeRenewalPricing = useMemo(() => {
    if (!activeChannel || !is30DayRental) return null;
    const chCountry =
      COUNTRY_OPTIONS.find((c) => c.code === activeChannel.region) || COUNTRY_OPTIONS[0];
    const chTier =
      RENTAL_TIER_OPTIONS.find((t) => t.id === activeChannel.rentalTier) || RENTAL_TIER_OPTIONS[0];
    const chScope: ServiceScope = activeChannel.serviceScope || 'multiple';
    return calculate30DayRentalPrice(chCountry, chTier, chScope, exchangeRateNgn, markupNgn);
  }, [activeChannel, is30DayRental, exchangeRateNgn, markupNgn]);

  const handleCopy = (key: string, value: string, label: string) => {
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    onCopyToast(label);
    setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1500);
  };

  const handleSimulate = async (kind: 'sms' | 'call' = 'sms') => {
    if (!activeChannel) return;
    if (kind === 'call') {
      setIsSimulatingCall(true);
    } else {
      setIsSimulating(true);
    }
    try {
      await onSimulateOtp(activeChannel, activeOrder, kind);
    } finally {
      setIsSimulating(false);
      setIsSimulatingCall(false);
    }
  };

  const handleCheckLive = async () => {
    if (!activeChannel) return;
    setIsCheckingLive(true);
    try {
      await onCheckLiveOtp(activeChannel, activeOrder, false);
    } finally {
      setIsCheckingLive(false);
    }
  };

  const isLiveChannel = Boolean(
    activeChannel &&
      isLiveSmsProvider(activeChannel.provider) &&
      activeChannel.providerOrderId
  );

  const handleRefund = async () => {
    if (!activeChannel || !activeOrder) return;
    setIsRefunding(true);
    try {
      await onCancelAndRefund(activeOrder, activeChannel);
    } finally {
      setIsRefunding(false);
    }
  };

  const handleRentSubmit = async () => {
    setRentError(null);
    if (selectedTier.supportsVoice && voiceRouting === 'forwarding' && !forwardingNumber.trim()) {
      setRentError('Enter a destination phone number for call forwarding.');
      return;
    }
    if (userProfile.balanceCents < rentalPricing.totalKobo) {
      setRentError('Insufficient wallet balance. Fund your Naira wallet to rent this 30-day number.');
      return;
    }

    setIsRenting(true);
    try {
      const platformName =
        selectedTier.id === 'sms'
          ? serviceScope === 'single'
            ? `${selectedService.name} (30d)`
            : 'Multiple Services (30d)'
          : selectedTier.id === 'premium_sms'
            ? 'Premium Worldwide SMS'
            : selectedTier.id === 'voice'
              ? 'Voice Calls (30d)'
              : 'Premium Voice + SMS';

      await onRent30DayNumber({
        type: selectedTier.channelType,
        region: rentalCountry.code,
        platformName,
        rentalMode: 'rental_30d',
        costCents: rentalPricing.totalKobo,
        rentalTier: selectedTier.id,
        serviceScope: effectiveScope,
        voiceRouting: selectedTier.supportsVoice ? voiceRouting : undefined,
        forwardingNumber:
          selectedTier.supportsVoice && voiceRouting === 'forwarding'
            ? forwardingNumber.trim()
            : undefined,
      });
      setSubTab('active');
    } catch (err) {
      setRentError(
        toUserFriendlyError(err, 'Unable to rent a 30-day number right now. Please try again.')
      );
    } finally {
      setIsRenting(false);
    }
  };

  const handleRenewSubmit = async () => {
    if (!activeChannel || !activeRenewalPricing) return;
    if (userProfile.balanceCents < activeRenewalPricing.totalKobo) {
      onOpenFund();
      return;
    }
    setIsRenewing(true);
    try {
      await onRenewChannel(activeChannel, activeRenewalPricing.totalKobo);
    } finally {
      setIsRenewing(false);
    }
  };

  const handleSaveRouting = async () => {
    if (!activeChannel) return;
    if (activeRoutingDraft === 'forwarding' && !activeForwardDraft.trim()) {
      onCopyToast('Enter a forwarding phone number first');
      return;
    }
    setIsSavingRouting(true);
    try {
      await onUpdateVoiceRouting(
        activeChannel.id,
        activeRoutingDraft,
        activeRoutingDraft === 'forwarding' ? activeForwardDraft.trim() : null
      );
      onCopyToast('Voice routing updated');
    } finally {
      setIsSavingRouting(false);
    }
  };

  const hasEnoughForRental = userProfile.balanceCents >= rentalPricing.totalKobo;

  const formattedCode =
    latestOtpMessage?.extractedCode && /^\d{6}$/.test(latestOtpMessage.extractedCode)
      ? `${latestOtpMessage.extractedCode.slice(0, 3)}-${latestOtpMessage.extractedCode.slice(3)}`
      : latestOtpMessage?.extractedCode || '';

  const supportsVoiceChannel =
    Boolean(activeChannel) &&
    (activeChannel?.type === 'voice' ||
      activeChannel?.rentalTier === 'voice' ||
      activeChannel?.rentalTier === 'premium_voice');

  const supportsSmsChannel =
    !activeChannel ||
    activeChannel.type !== 'voice' ||
    activeChannel.rentalTier === 'premium_voice';

  return (
    <div className="max-w-xl mx-auto px-4 py-5 space-y-4 pb-24">
      {onBackToMenu && (
        <button
          type="button"
          onClick={onBackToMenu}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 bg-white/90 hover:bg-white rounded-xl shadow-xs text-xs font-semibold text-slate-800 cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Home</span>
        </button>
      )}

      {/* Sub-navigation */}
      <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 border border-slate-200 rounded-xl">
        <button
          type="button"
          onClick={() => setSubTab('active')}
          className={`py-2.5 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-2 ${
            subTab === 'active'
              ? 'bg-[#7C3AED] text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <span>My Active Numbers</span>
          {activeChannels.length > 0 && (
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums ${
                subTab === 'active'
                  ? 'bg-white/20 text-white'
                  : 'bg-white text-[#7C3AED] border border-slate-200'
              }`}
            >
              {activeChannels.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab('rent')}
          className={`py-2.5 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
            subTab === 'rent'
              ? 'bg-[#7C3AED] text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <CalendarClock className="w-3.5 h-3.5" />
          <span>Rent 30-Day Number</span>
        </button>
      </div>

      {subTab === 'rent' ? (
        <div className="space-y-4">
          {/* Intro banner */}
          <section className="bg-white border border-slate-200 shadow-xs rounded-2xl p-4 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <h1 className="text-base font-bold text-slate-900 font-display">
                Rent a 30-Day Virtual Number
              </h1>
              <span className="px-2 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg">
                Renewable 30d
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Keep your own dedicated number for 30 days and renew anytime without using your
              personal or business line.
            </p>
          </section>

          {/* Step 1: Country Selection */}
          <section className="bg-white border border-slate-200 shadow-xs rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                1. Select Country
              </label>
              <span className="text-[11px] font-mono text-emerald-600 font-semibold">
                {rentalCountry.availableCount} lines ready
              </span>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {POPULAR_RENTAL_COUNTRIES.map((code) => {
                const c = COUNTRY_OPTIONS.find((item) => item.code === code);
                if (!c) return null;
                const active = c.code === rentalCountryCode;
                return (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => {
                      setRentalCountryCode(c.code);
                      setCountryOpen(false);
                    }}
                    className={`py-2 px-1 rounded-xl border text-center transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <div className="text-sm">{c.flag}</div>
                    <div className="text-[10px] font-semibold mt-0.5 truncate">{c.code}</div>
                  </button>
                );
              })}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setCountryOpen((prev) => !prev);
                  setServiceOpen(false);
                }}
                className="w-full flex items-center justify-between gap-3 px-3.5 py-3 bg-slate-50 border border-slate-200 hover:border-emerald-500 rounded-xl text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-xl leading-none shrink-0">{rentalCountry.flag}</span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {rentalCountry.name}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      Dial {rentalCountry.dialCode} · 30-day dedicated line
                    </div>
                  </div>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                    countryOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {countryOpen && (
                <div className="mt-2 bg-white border border-slate-200 rounded-xl p-2 space-y-2 shadow-lg">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={countrySearch}
                      onChange={(e) => setCountrySearch(e.target.value)}
                      placeholder="Search country or dial code..."
                      className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
                    {filteredCountries.map((c) => (
                      <button
                        key={c.code}
                        type="button"
                        onClick={() => {
                          setRentalCountryCode(c.code);
                          setCountryOpen(false);
                          setCountrySearch('');
                        }}
                        className="w-full flex items-center justify-between gap-2 px-2.5 py-2.5 text-left hover:bg-slate-50 rounded-lg cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-base">{c.flag}</span>
                          <span className="text-xs font-medium text-slate-900 truncate">
                            {c.name}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500">{c.dialCode}</span>
                        </div>
                        {c.code === rentalCountryCode && (
                          <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Step 2: Choose 30-Day Number Type */}
          <section className="bg-white border border-slate-200 shadow-xs rounded-2xl p-4 space-y-3">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
              2. Choose Number Type (30 Days)
            </label>

            <div className="grid grid-cols-1 gap-2.5">
              {RENTAL_TIER_OPTIONS.map((tier) => {
                const selected = tier.id === selectedTierId;
                const tierPrice = calculate30DayRentalPrice(
                  rentalCountry,
                  tier,
                  tier.id === 'sms' ? serviceScope : 'worldwide',
                  exchangeRateNgn,
                  markupNgn
                );
                const TierIcon =
                  tier.id === 'sms'
                    ? MessageSquare
                    : tier.id === 'premium_sms'
                      ? Globe
                      : tier.id === 'voice'
                        ? PhoneCall
                        : Shield;

                return (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => setSelectedTierId(tier.id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer space-y-1.5 ${
                      selected
                        ? 'bg-emerald-50/70 border-emerald-500'
                        : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div
                          className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                            selected
                              ? 'bg-emerald-600 text-white'
                              : 'bg-white border border-slate-200 text-emerald-600'
                          }`}
                        >
                          <TierIcon className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-sm font-bold text-slate-900">{tier.name}</div>
                          <div className="text-[11px] text-emerald-700 font-medium">
                            {tier.tagline}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-mono font-bold text-slate-900 tabular-nums">
                          ₦{tierPrice.totalNaira.toLocaleString('en-NG')}
                        </div>
                        <div className="text-[10px] text-slate-500">30 days</div>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">{tier.description}</p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Step 3: Tier-specific configuration */}
          {selectedTier.supportsScopeChoice && (
            <section className="bg-white border border-slate-200 shadow-xs rounded-2xl p-4 space-y-3">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                3. Service Coverage
              </label>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setServiceScope('single')}
                  className={`p-3 rounded-xl border text-left cursor-pointer transition-colors ${
                    serviceScope === 'single'
                      ? 'bg-emerald-50 border-emerald-500 text-slate-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <div className="text-xs font-bold">Single Service</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    SMS only for your chosen app (300/mo)
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setServiceScope('multiple')}
                  className={`p-3 rounded-xl border text-left cursor-pointer transition-colors ${
                    serviceScope === 'multiple'
                      ? 'bg-emerald-50 border-emerald-500 text-slate-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <div className="text-xs font-bold">Multiple Services</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Any of 600+ supported apps (300 each)
                  </div>
                </button>
              </div>

              {serviceScope === 'single' && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setServiceOpen((prev) => !prev);
                      setCountryOpen(false);
                    }}
                    className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50 border border-slate-200 hover:border-emerald-500 rounded-xl text-left cursor-pointer"
                  >
                    <div>
                      <div className="text-xs font-semibold text-slate-900">
                        {selectedService.name}
                      </div>
                      <div className="text-[11px] text-slate-500">{selectedService.category}</div>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-500 transition-transform ${
                        serviceOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {serviceOpen && (
                    <div className="mt-2 bg-white border border-slate-200 rounded-xl p-2 space-y-2 shadow-lg">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={serviceSearch}
                          onChange={(e) => setServiceSearch(e.target.value)}
                          placeholder={`Search ${SERVICE_OPTIONS.length.toLocaleString()} apps or services...`}
                          className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                      <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                        {(serviceSearch.trim() ? filteredServices : filteredServices.slice(0, 150)).map((svc) => (
                          <button
                            key={svc.id}
                            type="button"
                            onClick={() => {
                              setSelectedServiceId(svc.id);
                              setServiceOpen(false);
                              setServiceSearch('');
                            }}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left hover:bg-slate-50 rounded-lg cursor-pointer"
                          >
                            <span className="text-xs font-medium text-slate-900 truncate">
                              {svc.name}
                            </span>
                            <span className="flex items-center gap-2 shrink-0">
                              <span className="text-[10px] text-slate-400">{svc.category}</span>
                              {svc.id === selectedServiceId && (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              )}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {selectedTier.supportsVoice && (
            <section className="bg-white border border-slate-200 shadow-xs rounded-2xl p-4 space-y-3">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                3. Incoming Call Option
              </label>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setVoiceRouting('webphone')}
                  className={`p-3 rounded-xl border text-left cursor-pointer transition-colors ${
                    voiceRouting === 'webphone'
                      ? 'bg-emerald-50 border-emerald-500 text-slate-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <Volume2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>WebPhone</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Answer incoming calls directly in browser
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setVoiceRouting('forwarding')}
                  className={`p-3 rounded-xl border text-left cursor-pointer transition-colors ${
                    voiceRouting === 'forwarding'
                      ? 'bg-emerald-50 border-emerald-500 text-slate-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <PhoneForwarded className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Call Forwarding</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Forward incoming calls to your phone
                  </div>
                </button>
              </div>

              {voiceRouting === 'forwarding' && (
                <div className="space-y-1.5">
                  <input
                    type="tel"
                    value={forwardingNumber}
                    onChange={(e) => setForwardingNumber(e.target.value)}
                    placeholder="Forwarding number (e.g. +234 803 000 0000)"
                    className="w-full px-3.5 py-2.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                  />
                  <p className="text-[11px] text-slate-500">
                    Note: Forwarding calls incurs a small carrier charge per minute.
                  </p>
                </div>
              )}
            </section>
          )}

          {/* Checkout Summary */}
          <section className="bg-white border border-slate-200 shadow-xs rounded-2xl p-4 space-y-4">
            <div className="bg-[#F5F3FF] border border-[#DDD6FE] rounded-xl p-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-slate-900">30-Day Total</div>
                <div className="text-[11px] text-[#6D28D9] font-medium">
                  Dedicated line · Instant activation
                </div>
              </div>
              <span className="text-2xl font-bold font-mono text-[#6D28D9] tabular-nums">
                ₦{rentalPricing.totalNaira.toLocaleString('en-NG')}
              </span>
            </div>

            {rentError && (
              <div className="px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-center justify-between gap-2">
                <span>{rentError}</span>
                {!hasEnoughForRental && (
                  <button
                    type="button"
                    onClick={onOpenFund}
                    className="px-2.5 py-1 bg-[#7C3AED] hover:bg-[#6D28D9] text-white font-bold rounded-lg shrink-0 cursor-pointer"
                  >
                    + Fund
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handleRentSubmit}
              disabled={isRenting}
              className="w-full py-3.5 px-4 text-sm font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 rounded-xl cursor-pointer transition-colors"
            >
              {isRenting
                ? 'Renting Number...'
                : hasEnoughForRental
                  ? `Rent ${selectedTier.shortLabel} • ₦${rentalPricing.totalNaira.toLocaleString('en-NG')}`
                  : `Insufficient Balance (Need ₦${rentalPricing.totalNaira.toLocaleString('en-NG')})`}
            </button>
          </section>
        </div>
      ) : !activeChannel ? (
        <div className="bg-white border border-slate-200 shadow-xs rounded-2xl p-8 text-center space-y-4">
          <MessageSquare className="w-8 h-8 text-[#7C3AED] mx-auto" />
          <div className="space-y-1">
            <h1 className="text-lg font-bold text-slate-900 font-display">No Active Numbers</h1>
            <p className="text-xs text-slate-500 max-w-xs mx-auto">
              Rent a 30-day SMS or Voice number here, or get a quick 20-minute OTP number from Home.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setSubTab('rent')}
              className="px-4 py-2.5 text-xs font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl cursor-pointer transition-colors"
            >
              Rent 30-Day Number
            </button>
            <button
              type="button"
              onClick={onGoBuyNumber}
              className="px-4 py-2.5 text-xs font-bold text-[#6D28D9] bg-[#F5F3FF] hover:bg-purple-100 border border-[#DDD6FE] rounded-xl cursor-pointer transition-colors"
            >
              Buy 20-Min OTP
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-slate-900 font-display">
                {is30DayRental ? 'Rented Number' : 'Active Number'}
              </h1>
              <p className="text-xs text-slate-500">
                {countryInfo?.flag || '🌐'} {activeChannel.platformName} · {activeChannel.region}
                {is30DayRental ? ` · ${tierDisplayName(activeChannel.rentalTier)}` : ''}
              </p>
            </div>

            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-mono font-bold tabular-nums ${
                activeOrder?.status === 'refunded'
                  ? 'bg-[#F5F3FF] border-[#DDD6FE] text-[#6D28D9]'
                  : is30DayRental
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : latestOtpMessage?.extractedCode
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : 'bg-amber-50 border-amber-200 text-amber-700'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>
                {activeOrder?.status === 'refunded'
                  ? 'Refunded to Wallet'
                  : is30DayRental
                    ? formatDaysRemaining(activeChannel.expiresAtMs, nowMs)
                    : latestOtpMessage?.extractedCode
                      ? 'Successful'
                      : formatCountdown(remainingMs)}
              </span>
            </div>
          </div>

          {visibleInboxChannels.length > 1 && (
            <select
              value={activeChannel.id}
              onChange={(e) => onSelectChannel(e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs font-mono bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-emerald-500"
            >
              {visibleInboxChannels.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.address} — {ch.platformName} ({ch.region})
                </option>
              ))}
            </select>
          )}

          {/* Rented Virtual Number Card */}
          <section className="bg-white border border-slate-200 shadow-xs rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>
                {is30DayRental ? 'Your 30-Day Dedicated Number' : 'Your Virtual Phone Number'}
              </span>
              {activeOrder && activeOrder.costCents > 0 && (
                <span className="font-mono font-semibold text-slate-800">
                  {formatNaira(activeOrder.costCents)}
                </span>
              )}
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3 flex-wrap">
              <span className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 select-all">
                {activeChannel.address}
              </span>

              <button
                type="button"
                onClick={() =>
                  handleCopy('num', activeChannel.address, 'Phone number copied to clipboard')
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl cursor-pointer transition-colors"
              >
                {copiedKey === 'num' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Number</span>
                  </>
                )}
              </button>
            </div>

            {is30DayRental && activeRenewalPricing && activeChannel.status === 'active' && (
              <div className="flex items-center justify-between gap-3 pt-1 flex-wrap">
                <div className="text-[11px] text-slate-500">
                  {activeChannel.serviceScope === 'single'
                    ? 'Single service · 300 SMS/30d'
                    : activeChannel.serviceScope === 'multiple'
                      ? 'Multiple services · 300 SMS/service/30d'
                      : 'Any worldwide sender · Unlimited SMS'}
                </div>
                <button
                  type="button"
                  onClick={handleRenewSubmit}
                  disabled={isRenewing}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl cursor-pointer transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRenewing ? 'animate-spin' : ''}`} />
                  <span>
                    {isRenewing
                      ? 'Renewing...'
                      : `Renew +30 Days (₦${activeRenewalPricing.totalNaira.toLocaleString('en-NG')})`}
                  </span>
                </button>
              </div>
            )}
          </section>

          {/* Voice Routing Controls */}
          {supportsVoiceChannel && activeChannel.status === 'active' && (
            <section className="bg-white border border-slate-200 shadow-xs rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Voice Call Handling
                </div>
                <span className="text-[11px] text-emerald-600 font-semibold">
                  {activeChannel.voiceRouting === 'forwarding' ? 'Forwarding Active' : 'WebPhone Ready'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setActiveRoutingDraft('webphone')}
                  className={`p-2.5 rounded-xl border text-left text-xs font-semibold cursor-pointer ${
                    activeRoutingDraft === 'webphone'
                      ? 'bg-emerald-50 border-emerald-500 text-slate-900'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  WebPhone (Browser)
                </button>
                <button
                  type="button"
                  onClick={() => setActiveRoutingDraft('forwarding')}
                  className={`p-2.5 rounded-xl border text-left text-xs font-semibold cursor-pointer ${
                    activeRoutingDraft === 'forwarding'
                      ? 'bg-emerald-50 border-emerald-500 text-slate-900'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  Call Forwarding
                </button>
              </div>

              {activeRoutingDraft === 'forwarding' && (
                <input
                  type="tel"
                  value={activeForwardDraft}
                  onChange={(e) => setActiveForwardDraft(e.target.value)}
                  placeholder="+234 803 000 0000"
                  className="w-full px-3.5 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                />
              )}

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handleSaveRouting}
                  disabled={isSavingRouting}
                  className="px-3.5 py-2 text-xs font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl cursor-pointer transition-colors"
                >
                  {isSavingRouting ? 'Saving...' : 'Save Call Routing'}
                </button>

                <button
                  type="button"
                  onClick={() => handleSimulate('call')}
                  disabled={isSimulatingCall}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-xl cursor-pointer"
                >
                  <PhoneCall className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{isSimulatingCall ? 'Ringing...' : 'Simulate Incoming Call'}</span>
                </button>
              </div>
            </section>
          )}

          {/* SMS / Call Inbox Card */}
          <section className="bg-white border border-slate-200 shadow-xs rounded-2xl p-5 space-y-4">
            {activeOrder?.status === 'refunded' ? (
              <div className="bg-[#F5F3FF] border border-[#DDD6FE] rounded-xl p-5 text-center space-y-3">
                <div className="text-sm font-bold text-[#6D28D9]">Refunded to Wallet</div>
                <p className="text-xs text-slate-600">
                  {formatNaira(activeOrder.costCents)} has been automatically unlocked and returned to your Naira wallet.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowReceiptModal(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#6D28D9] bg-white hover:bg-purple-50 border border-[#DDD6FE] rounded-xl cursor-pointer transition-colors"
                  >
                    <ReceiptText className="w-3.5 h-3.5" />
                    <span>View Receipt</span>
                  </button>
                  <button
                    type="button"
                    onClick={onGoBuyNumber}
                    className="px-4 py-2 text-xs font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl cursor-pointer transition-colors"
                  >
                    Get Another Number
                  </button>
                </div>
              </div>
            ) : is30DayRental ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">
                    Live Inbox ({channelMessages.length})
                  </span>
                  {supportsSmsChannel &&
                    (isLiveChannel ? (
                      <button
                        type="button"
                        onClick={handleCheckLive}
                        disabled={isCheckingLive}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 rounded-xl cursor-pointer transition-colors"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isCheckingLive ? 'animate-spin' : ''}`} />
                        <span>{isCheckingLive ? 'Checking...' : 'Check for SMS'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleSimulate('sms')}
                        disabled={isSimulating}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl cursor-pointer transition-colors"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{isSimulating ? 'Receiving...' : 'Simulate Incoming SMS'}</span>
                      </button>
                    ))}
                </div>

                {channelMessages.length === 0 ? (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 text-center space-y-2">
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 animate-pulse" />
                      <span>
                        {activeChannel.type === 'voice' && activeChannel.rentalTier === 'voice'
                          ? 'Ready for incoming voice calls...'
                          : 'Waiting for incoming SMS or calls...'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 max-w-xs mx-auto">
                      Your 30-day number{' '}
                      <span className="font-mono font-semibold text-slate-900">
                        {activeChannel.address}
                      </span>{' '}
                      stays active all month and collects all messages here.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {channelMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-emerald-700">{msg.from}</span>
                          <span className="text-slate-500 font-mono">
                            {formatRelativeTime(msg.receivedAt)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700 leading-relaxed">{msg.body}</p>
                        {msg.extractedCode && (
                          <div className="flex items-center justify-between pt-1">
                            <span className="font-mono font-bold text-sm text-emerald-700">
                              Code: {msg.extractedCode}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleCopy(
                                  `msg-${msg.id}`,
                                  msg.extractedCode || '',
                                  'Verification code copied!'
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-white bg-emerald-600 rounded-lg cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                              <span>{copiedKey === `msg-${msg.id}` ? 'Copied' : 'Copy Code'}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : latestOtpMessage?.extractedCode ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-emerald-700">
                    SMS Received from {latestOtpMessage.from}
                  </span>
                  <span className="text-slate-500 font-mono">{latestOtpMessage.codePattern}</span>
                </div>

                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center justify-between gap-3 flex-wrap">
                  <span className="text-3xl font-bold font-mono tracking-[0.16em] text-emerald-700 tabular-nums select-all">
                    {formattedCode}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        'code',
                        latestOtpMessage.extractedCode || '',
                        'Verification code copied!'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl cursor-pointer transition-colors"
                  >
                    {copiedKey === 'code' ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>Code Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>Copy Code</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-700 leading-relaxed">
                  {latestOtpMessage.body}
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] text-slate-500">
                    Didn&apos;t use the first code or page reset?
                  </span>
                  <div className="flex items-center gap-2 flex-wrap">
                    {activeOrder && (
                      <button
                        type="button"
                        onClick={() => setShowReceiptModal(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#6D28D9] bg-white hover:bg-[#F5F3FF] border border-[#DDD6FE] rounded-xl cursor-pointer transition-colors"
                      >
                        <ReceiptText className="w-3.5 h-3.5" />
                        <span>View Receipt</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => (isLiveChannel ? handleCheckLive() : handleSimulate('sms'))}
                      disabled={isLiveChannel ? isCheckingLive : isSimulating}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#6D28D9] bg-[#F5F3FF] hover:bg-purple-100 border border-[#DDD6FE] disabled:opacity-60 rounded-xl cursor-pointer transition-colors"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${(isLiveChannel ? isCheckingLive : isSimulating) ? 'animate-spin' : ''}`}
                      />
                      <span>
                        {isLiveChannel
                          ? isCheckingLive
                            ? 'Checking...'
                            : 'Check for Another SMS'
                          : isSimulating
                            ? 'Requesting...'
                            : 'Get Another OTP'}
                      </span>
                    </button>
                  </div>
                </div>

                {channelMessages.length > 1 && (
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <div className="text-[11px] font-semibold text-slate-500">
                      Previous Codes ({channelMessages.length - 1})
                    </div>
                    <div className="space-y-1.5">
                      {channelMessages.slice(1).map((prevMsg) => (
                        <div
                          key={prevMsg.id}
                          className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-mono font-bold text-slate-800">
                              {prevMsg.extractedCode || 'SMS'}
                            </span>
                            <span className="text-slate-400 ml-2 text-[11px]">
                              {formatRelativeTime(prevMsg.receivedAt)}
                            </span>
                          </div>
                          {prevMsg.extractedCode && (
                            <button
                              type="button"
                              onClick={() =>
                                handleCopy(
                                  `prev-${prevMsg.id}`,
                                  prevMsg.extractedCode || '',
                                  'Verification code copied!'
                                )
                              }
                              className="text-[11px] font-semibold text-[#7C3AED] hover:text-[#6D28D9] cursor-pointer shrink-0"
                            >
                              {copiedKey === `prev-${prevMsg.id}` ? 'Copied' : 'Copy'}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 text-center space-y-3">
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 animate-pulse" />
                    <span>Waiting for incoming SMS...</span>
                  </div>
                  <p className="text-xs text-slate-600 max-w-xs mx-auto">
                    Paste{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      {activeChannel.address}
                    </span>{' '}
                    into {activeChannel.platformName}. Your code will appear automatically here. If no SMS arrives within 20 minutes, your wallet is automatically refunded.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {isLiveChannel ? (
                    <button
                      type="button"
                      onClick={handleCheckLive}
                      disabled={isCheckingLive}
                      className="inline-flex items-center justify-center gap-2 py-3 px-4 text-xs font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 rounded-xl cursor-pointer transition-colors"
                    >
                      <RefreshCw className={`w-4 h-4 ${isCheckingLive ? 'animate-spin' : ''}`} />
                      <span>{isCheckingLive ? 'Checking SMS...' : 'Check for SMS'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSimulate('sms')}
                      disabled={isSimulating}
                      className="inline-flex items-center justify-center gap-2 py-3 px-4 text-xs font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 rounded-xl cursor-pointer transition-colors"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>{isSimulating ? 'Receiving...' : 'OTP'}</span>
                    </button>
                  )}

                  {activeOrder && (
                    <button
                      type="button"
                      onClick={handleRefund}
                      disabled={isRefunding}
                      className="inline-flex items-center justify-center gap-2 py-3 px-4 text-xs font-bold text-red-600 border border-red-300 bg-red-50 hover:bg-red-100 disabled:opacity-60 rounded-xl cursor-pointer transition-colors"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>{isRefunding ? 'Refunding...' : 'Cancel & Refund'}</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {showReceiptModal && activeOrder && (
        <OrderReceiptModal
          order={activeOrder}
          otpCode={latestOtpMessage?.extractedCode || null}
          onClose={() => setShowReceiptModal(false)}
          onCopyToast={onCopyToast}
        />
      )}
    </div>
  );
}
