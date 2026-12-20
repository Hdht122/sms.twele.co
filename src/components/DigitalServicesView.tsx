import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  Gamepad2,
  Gift,
  HelpCircle,
  Loader2,
  Plane,
  Plus,
  Receipt,
  Search,
  ShieldCheck,
  Smartphone,
  Trophy,
  Tv,
  Wifi,
  Zap,
} from 'lucide-react';
import { auth } from '../firebase';
import { formatNaira } from '../lib/catalog';
import { authedFetchJson } from '../lib/authedFetch';
import { toUserFriendlyError } from '../lib/errorFormat';
import {
  BETTING_AMOUNT_PRESETS,
  BETTING_MAX_NGN,
  BETTING_MIN_NGN,
  BETTING_PROVIDERS,
  computeBettingCostKobo,
  getBettingProvider,
  validateBettingOrder,
} from '../lib/bettingProviders';
import {
  ESIM_HOW_IT_WORKS_GUIDE,
  ESIM_WHAT_IS_GUIDE,
  TRAVEL_ESIM_DESTINATIONS,
  computeTravelEsimCostKobo,
  filterTravelEsimDestinations,
} from '../lib/travelEsim';
import { playSuccessDing, primeNotificationAudio } from '../lib/soundEffects';
import {
  TransactionDetailsReceipt,
  type UnifiedTransactionReceiptData,
} from './OrderReceiptModal';
import type { UserProfile } from '../types';

export type DigitalServiceKind =
  | 'airtime-bills'
  | 'virtual-card'
  | 'game-topup'
  | 'gift-card'
  | 'travel-esim';

export type DigitalBillMode = 'airtime' | 'data' | 'bills' | 'betting';

interface DigitalServicesViewProps {
  initialService: DigitalServiceKind;
  initialBillMode?: DigitalBillMode;
  userProfile: UserProfile;
  isOwner?: boolean;
  exchangeRateNgn: number;
  markupNgn: number;
  airtimeMarkupPercent?: number;
  dataMarkupNgn?: number;
  billsFeeNgn?: number;
  onDeductWallet?: (costCents: number) => Promise<void>;
  onOpenFund: () => void;
  onBackHome: () => void;
  onCopyToast: (msg: string) => void;
  onReportIssue?: () => void;
  onOrderCompleted?: () => void;
  onBalanceUpdated?: (newBalanceKobo: number) => void;
}

interface DigitalServicesStatusResponse {
  utility_gateway?: {
    configured: boolean;
    status?: 'operational' | 'degraded' | 'down';
    operational?: boolean;
  };
  gift_card_gateway?: { configured: boolean; env: 'live' | 'sandbox' };
  virtual_card_gateway?: { configured: boolean };
  esim_gateway?: { configured: boolean };
  serviceAvailability?: Partial<Record<DigitalServiceKind, boolean>>;
  adminReady?: boolean;
  services?: {
    sms?: { operational: boolean; status: string; message: string | null };
    airtime?: { operational: boolean; status: string; message: string | null };
    data?: { operational: boolean; status: string; message: string | null };
  };
}

interface DigitalPurchaseReceipt {
  id: string;
  kind: DigitalServiceKind;
  title: string;
  subtitle: string;
  targetLabel: string;
  costCents: number;
  createdAt: string;
  secretLabel?: string;
  secretValue?: string;
  electricityDetails?: {
    discoName: string;
    meterNo: string;
    meterType: 'Prepaid' | 'Postpaid';
    token: string | null;
    units: string | null;
    providerRef: string;
    customerName?: string;
  };
  cardDetails?: {
    brand: string;
    holder: string;
    number: string;
    expiry: string;
    cvv: string;
    usdValue: number;
  };
  esimDetails?: {
    destination: string;
    planLabel: string;
    network: string;
    deviceType: string;
    iccid: string;
    smdpAddress: string;
    activationCode: string;
    lpaString: string;
    qrCodeUrl?: string | null;
  };
}

function formatMeterTokenDisplay(raw: string): string {
  const digits = raw.replace(/\s+/g, '');
  if (/^\d{12,24}$/.test(digits)) {
    return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
  }
  return raw;
}

const AIRTIME_NETWORKS = [
  { id: 'MTN', name: 'MTN Nigeria', accent: 'bg-amber-50 text-amber-700 border-amber-200' },
  { id: 'Airtel', name: 'Airtel', accent: 'bg-red-50 text-red-700 border-red-200' },
  { id: 'Glo', name: 'Glo', accent: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { id: '9mobile', name: '9mobile', accent: 'bg-lime-50 text-lime-700 border-lime-200' },
];

const DATA_BUNDLES = [
  { id: '500mb', label: '500MB · 30 Days', priceNgn: 220 },
  { id: '1gb', label: '1GB · 30 Days', priceNgn: 380 },
  { id: '2gb', label: '2GB · 30 Days', priceNgn: 740 },
  { id: '5gb', label: '5GB · 30 Days', priceNgn: 1750 },
  { id: '10gb', label: '10GB · 30 Days', priceNgn: 3400 },
  { id: '20gb', label: '20GB · 30 Days', priceNgn: 6500 },
];

const CABLE_PACKAGES: Record<string, Array<{ id: string; label: string; priceNgn: number }>> = {
  dstv: [
    { id: 'dstv-padi', label: 'DStv Padi', priceNgn: 3600 },
    { id: 'dstv-yanga', label: 'DStv Yanga', priceNgn: 5100 },
    { id: 'dstv-confam', label: 'DStv Confam', priceNgn: 9300 },
    { id: 'dstv-compact', label: 'DStv Compact', priceNgn: 15700 },
    { id: 'dstv-compact-plus', label: 'DStv Compact Plus', priceNgn: 25000 },
    { id: 'dstv-premium', label: 'DStv Premium', priceNgn: 37000 },
  ],
  gotv: [
    { id: 'gotv-smallie', label: 'GOtv Smallie', priceNgn: 1575 },
    { id: 'gotv-jinja', label: 'GOtv Jinja', priceNgn: 3300 },
    { id: 'gotv-jolli', label: 'GOtv Jolli', priceNgn: 4850 },
    { id: 'gotv-max', label: 'GOtv Max', priceNgn: 7200 },
    { id: 'gotv-supa', label: 'GOtv Supa', priceNgn: 9600 },
  ],
  startimes: [
    { id: 'nova', label: 'StarTimes Nova', priceNgn: 1900 },
    { id: 'basic', label: 'StarTimes Basic', priceNgn: 3800 },
    { id: 'smart', label: 'StarTimes Smart', priceNgn: 4700 },
    { id: 'classic', label: 'StarTimes Classic', priceNgn: 6200 },
    { id: 'super', label: 'StarTimes Super', priceNgn: 9500 },
  ],
};

const BILL_PROVIDERS = [
  { id: 'dstv', name: 'DSTV', category: 'Cable TV' as const, placeholder: 'Enter 10-digit Smartcard / IUC', presets: [3600, 5100, 9300, 15700] },
  { id: 'gotv', name: 'GOtv', category: 'Cable TV' as const, placeholder: 'Enter 10-digit IUC Number', presets: [1575, 3300, 4850, 7200] },
  { id: 'startimes', name: 'StarTimes', category: 'Cable TV' as const, placeholder: 'Enter Smartcard Number', presets: [1900, 3800, 6200, 9500] },
  { id: 'ekedc', name: 'Eko (EKEDC)', category: 'Electricity' as const, placeholder: 'Enter 11-digit Meter Number', presets: [2000, 5000, 10000, 20000] },
  { id: 'ikedc', name: 'Ikeja (IKEDC)', category: 'Electricity' as const, placeholder: 'Enter 11-digit Meter Number', presets: [2000, 5000, 10000, 20000] },
  { id: 'aedc', name: 'Abuja (AEDC)', category: 'Electricity' as const, placeholder: 'Enter 11-digit Meter Number', presets: [2000, 5000, 10000, 20000] },
  { id: 'kedco', name: 'Kano (KEDCO)', category: 'Electricity' as const, placeholder: 'Enter 11-digit Meter Number', presets: [2000, 5000, 10000, 20000] },
  { id: 'phed', name: 'Port Harcourt (PHED)', category: 'Electricity' as const, placeholder: 'Enter 11-digit Meter Number', presets: [2000, 5000, 10000, 20000] },
  { id: 'eedc', name: 'Enugu (EEDC)', category: 'Electricity' as const, placeholder: 'Enter 11-digit Meter Number', presets: [2000, 5000, 10000, 20000] },
  { id: 'ibedc', name: 'Ibadan (IBEDC)', category: 'Electricity' as const, placeholder: 'Enter 11-digit Meter Number', presets: [2000, 5000, 10000, 20000] },
];

const CARD_PRODUCTS = [
  { id: 'visa-usd', name: 'Virtual Visa USD', badge: 'Visa · Worldwide', feeUsd: 1 },
  { id: 'mc-usd', name: 'Virtual Mastercard USD', badge: 'Mastercard · Ads & SaaS', feeUsd: 1 },
  { id: 'apple-card', name: 'Apple & App Store Card', badge: 'Brand Card', feeUsd: 0 },
  { id: 'meta-ads', name: 'Meta & TikTok Ads Card', badge: 'Brand Card', feeUsd: 1 },
  { id: 'netflix-card', name: 'Netflix & Spotify Card', badge: 'Brand Card', feeUsd: 0 },
  { id: 'amazon-brand', name: 'Amazon Shopper Card', badge: 'Brand Card', feeUsd: 0 },
];

const GAME_TITLES = [
  {
    id: 'pubg',
    name: 'PUBG Mobile',
    unit: 'UC',
    idLabel: 'Character ID (UID)',
    packages: [
      { label: '60 UC', usd: 0.99 },
      { label: '325 UC', usd: 4.99 },
      { label: '660 UC', usd: 9.99 },
      { label: '1,800 UC', usd: 24.99 },
    ],
  },
  {
    id: 'freefire',
    name: 'Free Fire',
    unit: 'Diamonds',
    idLabel: 'Player ID',
    packages: [
      { label: '100 Diamonds', usd: 1.1 },
      { label: '310 Diamonds', usd: 3.1 },
      { label: '520 Diamonds', usd: 5.2 },
      { label: '1,060 Diamonds', usd: 10.2 },
    ],
  },
  {
    id: 'codm',
    name: 'Call of Duty Mobile',
    unit: 'CP',
    idLabel: 'OpenID / Player UID',
    packages: [
      { label: '80 CP', usd: 1.0 },
      { label: '420 CP', usd: 5.0 },
      { label: '880 CP', usd: 10.0 },
      { label: '2,400 CP', usd: 25.0 },
    ],
  },
  {
    id: 'mlbb',
    name: 'Mobile Legends',
    unit: 'Diamonds',
    idLabel: 'User ID (Zone ID)',
    packages: [
      { label: '86 Diamonds', usd: 1.5 },
      { label: '257 Diamonds', usd: 4.5 },
      { label: '706 Diamonds', usd: 11.5 },
      { label: '2,195 Diamonds', usd: 33.0 },
    ],
  },
  {
    id: 'roblox',
    name: 'Roblox',
    unit: 'Robux',
    idLabel: 'Roblox Username',
    packages: [
      { label: '400 Robux', usd: 4.99 },
      { label: '800 Robux', usd: 9.99 },
      { label: '1,700 Robux', usd: 19.99 },
      { label: '4,500 Robux', usd: 49.99 },
    ],
  },
  {
    id: 'valorant',
    name: 'Valorant',
    unit: 'VP',
    idLabel: 'Riot ID (Name#Tag)',
    packages: [
      { label: '475 VP', usd: 4.99 },
      { label: '1,000 VP', usd: 9.99 },
      { label: '2,050 VP', usd: 19.99 },
      { label: '5,350 VP', usd: 49.99 },
    ],
  },
];

const GIFT_CARD_BRANDS = [
  { id: 'amazon', name: 'Amazon', prefix: 'AMZN' },
  { id: 'apple', name: 'Apple / iTunes', prefix: 'APPL' },
  { id: 'steam', name: 'Steam Wallet', prefix: 'STEM' },
  { id: 'google-play', name: 'Google Play', prefix: 'GPLY' },
  { id: 'playstation', name: 'PlayStation Store', prefix: 'PSN' },
  { id: 'xbox', name: 'Xbox Live', prefix: 'XBOX' },
  { id: 'netflix', name: 'Netflix', prefix: 'NFLX' },
  { id: 'sephora', name: 'Sephora', prefix: 'SEPH' },
  { id: 'razer', name: 'Razer Gold', prefix: 'RAZR' },
  { id: 'uber', name: 'Uber / Eats', prefix: 'UBER' },
];

const GIFT_REGIONS = [
  { id: 'US', label: 'United States (USD)', symbol: '$' },
  { id: 'UK', label: 'United Kingdom (GBP)', symbol: '£' },
  { id: 'GLOBAL', label: 'Global (USD)', symbol: '$' },
];

const GIFT_VALUES = [10, 25, 50, 100];
const CARD_USD_PRESETS = [5, 10, 25, 50, 100];
const AIRTIME_PRESETS = [200, 500, 1000, 2000, 5000];

export function DigitalServicesView({
  initialService,
  initialBillMode = 'airtime',
  userProfile,
  isOwner = false,
  exchangeRateNgn,
  markupNgn,
  airtimeMarkupPercent = 0,
  dataMarkupNgn = 50,
  billsFeeNgn = 100,
  onOpenFund,
  onBackHome,
  onCopyToast,
  onReportIssue,
  onOrderCompleted,
  onBalanceUpdated,
}: DigitalServicesViewProps) {
  const [activeService, setActiveService] = useState<DigitalServiceKind>(initialService);
  const [servicesStatus, setServicesStatus] = useState<DigitalServicesStatusResponse | null>(null);
  const [activeReceiptModal, setActiveReceiptModal] = useState<DigitalPurchaseReceipt | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/services/status', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: DigitalServicesStatusResponse | null) => {
        if (active && data) setServicesStatus(data);
      })
      .catch(() => {
        // Non-fatal
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setActiveService(initialService);
    setError(null);
    setLatestReceipt(null);
    if (initialService === 'travel-esim') {
      setEsimDestId(null);
      setEsimSearch('');
      setActiveEsimGuide(null);
    }
  }, [initialService]);

  const storageKey = `twelesms_digital_orders_${userProfile.uid}`;
  const [receipts, setReceipts] = useState<DigitalPurchaseReceipt[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? (JSON.parse(raw) as DigitalPurchaseReceipt[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(receipts.slice(0, 25)));
    } catch {
      // Ignore storage quota errors
    }
  }, [receipts, storageKey]);

  // Airtime, Data, Bills & Betting state
  const [billMode, setBillMode] = useState<DigitalBillMode>(initialBillMode);

  useEffect(() => {
    if (initialService === 'airtime-bills') {
      setBillMode(initialBillMode);
    }
  }, [initialService, initialBillMode]);
  const [telco, setTelco] = useState('MTN');
  const [phoneInput, setPhoneInput] = useState('');
  const [airtimeNgn, setAirtimeNgn] = useState<number>(1000);
  const [selectedBundleId, setSelectedBundleId] = useState(DATA_BUNDLES[2].id);
  const [liveDataPlansByTelco, setLiveDataPlansByTelco] = useState<
    Record<string, Array<{ id: string; label: string; priceNgn: number; isDirect?: boolean }>>
  >({});
  const [isLoadingDataPlans, setIsLoadingDataPlans] = useState(false);
  const [billProviderId, setBillProviderId] = useState(BILL_PROVIDERS[0].id);
  const [billAccountNumber, setBillAccountNumber] = useState('');
  const [billMeterType, setBillMeterType] = useState<'01' | '02'>('01');
  const [cablePackageId, setCablePackageId] = useState(CABLE_PACKAGES.dstv[1].id);
  const [billAmountNgn, setBillAmountNgn] = useState<number>(CABLE_PACKAGES.dstv[1].priceNgn);
  const [bettingProviderId, setBettingProviderId] = useState(BETTING_PROVIDERS[0].id);
  const [bettingCustomerId, setBettingCustomerId] = useState('');
  const [bettingAmountNgn, setBettingAmountNgn] = useState<number>(1000);

  // Pre-payment account verification (Electricity & Cable TV)
  const [verifiedCustomerName, setVerifiedCustomerName] = useState<string | null>(null);
  const [isVerifyingAccount, setIsVerifyingAccount] = useState<boolean>(false);
  const [accountVerifyError, setAccountVerifyError] = useState<string | null>(null);

  // Virtual & Brand Card state
  const [cardProductId, setCardProductId] = useState(CARD_PRODUCTS[0].id);
  const [cardHolderName, setCardHolderName] = useState(userProfile.displayName);
  const [cardUsdAmount, setCardUsdAmount] = useState<number>(10);

  // Game Top Up state
  const [selectedGameId, setSelectedGameId] = useState(GAME_TITLES[0].id);
  const [gamePkgIdx, setGamePkgIdx] = useState<number>(1);
  const [gamePlayerId, setGamePlayerId] = useState('');

  // Gift Card state
  const [giftBrandId, setGiftBrandId] = useState(GIFT_CARD_BRANDS[0].id);
  const [giftRegion, setGiftRegion] = useState(GIFT_REGIONS[0].id);
  const [giftAmountValue, setGiftAmountValue] = useState<number>(25);

  // Travel eSIM state (uses live eSIM Access catalog once unlocked, falls back to preview list)
  const [liveEsimPackages, setLiveEsimPackages] = useState<
    Array<{
      packageCode: string;
      name: string;
      locationCode: string;
      locationName: string;
      dataGb: number;
      validityDays: number;
      priceUsd: number;
      priceKobo: number;
      speed: string;
    }>
  >([]);
  const [isLoadingLiveEsim, setIsLoadingLiveEsim] = useState(false);
  const [liveEsimError, setLiveEsimError] = useState<string | null>(null);
  const [liveEsimReloadTick, setLiveEsimReloadTick] = useState(0);
  const [esimDestId, setEsimDestId] = useState<string | null>(null);
  const [esimSearch, setEsimSearch] = useState('');
  const [activeEsimGuide, setActiveEsimGuide] = useState<'what' | 'how' | null>(null);
  const [esimPlanIdx, setEsimPlanIdx] = useState<number>(0);
  const [esimDeviceType, setEsimDeviceType] = useState<'iPhone / iPad' | 'Android'>('iPhone / iPad');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latestReceipt, setLatestReceipt] = useState<DigitalPurchaseReceipt | null>(null);
  const [revealedCards, setRevealedCards] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const dataPlansCacheKey = `${telco}::${dataMarkupNgn}`;

  useEffect(() => {
    if (activeService !== 'airtime-bills' || billMode !== 'data') return;
    const cached = liveDataPlansByTelco[dataPlansCacheKey];
    if (cached && cached.length > 0) {
      if (!cached.some((p) => p.id === selectedBundleId)) {
        setSelectedBundleId(cached[0].id);
      }
      return;
    }
    let active = true;
    setIsLoadingDataPlans(true);
    fetch(`/api/services/vtu/data-plans?telco=${encodeURIComponent(telco)}`, {
      cache: 'no-store',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            plans?: Array<{ id: string; label: string; priceNgn: number; isDirect?: boolean }>;
          } | null
        ) => {
          if (!active || !data || !Array.isArray(data.plans) || data.plans.length === 0) return;
          setLiveDataPlansByTelco((prev) => ({ ...prev, [dataPlansCacheKey]: data.plans! }));
          setSelectedBundleId((prevId) =>
            data.plans!.some((p) => p.id === prevId) ? prevId : data.plans![0].id
          );
        }
      )
      .catch(() => {
        // Keep fallback plans if offline
      })
      .finally(() => {
        if (active) setIsLoadingDataPlans(false);
      });
    return () => {
      active = false;
    };
  }, [activeService, billMode, telco, dataPlansCacheKey, liveDataPlansByTelco, selectedBundleId]);

  useEffect(() => {
    if (activeService !== 'travel-esim' || !servicesStatus?.esim_gateway?.configured) {
      return;
    }
    if (liveEsimPackages.length > 0 && liveEsimReloadTick === 0) return;
    let active = true;
    setIsLoadingLiveEsim(true);
    setLiveEsimError(null);
    fetch('/api/services/esim/packages', { cache: 'no-store' })
      .then(async (r) => {
        const data = (await r.json().catch(() => null)) as {
          configured?: boolean;
          packages?: typeof liveEsimPackages;
          error?: string;
        } | null;
        if (!active) return;
        if (!r.ok) {
          setLiveEsimError(
            data?.error || 'Unable to load live Travel eSIM plans right now. Please retry.'
          );
          return;
        }
        if (data?.configured && Array.isArray(data.packages) && data.packages.length > 0) {
          setLiveEsimPackages(data.packages);
          setLiveEsimError(null);
        } else if (data?.configured) {
          setLiveEsimError(
            data?.error || 'No live Travel eSIM data plans were returned by the provider.'
          );
        }
      })
      .catch(() => {
        if (active) {
          setLiveEsimError('Unable to reach the Travel eSIM catalog. Please check your connection and retry.');
        }
      })
      .finally(() => {
        if (active) setIsLoadingLiveEsim(false);
      });
    return () => {
      active = false;
    };
  }, [
    activeService,
    servicesStatus?.esim_gateway?.configured,
    liveEsimPackages.length,
    liveEsimReloadTick,
  ]);

  const selectedBillProvider =
    BILL_PROVIDERS.find((p) => p.id === billProviderId) || BILL_PROVIDERS[0];

  // Pre-payment account verification effect (Electricity & Cable TV)
  useEffect(() => {
    if (activeService !== 'airtime-bills' || billMode !== 'bills') {
      return;
    }
    const rawAcct = billAccountNumber.trim();
    if (rawAcct.length < 8) {
      setVerifiedCustomerName(null);
      setAccountVerifyError(null);
      return;
    }
    let active = true;
    const timer = window.setTimeout(async () => {
      setIsVerifyingAccount(true);
      setAccountVerifyError(null);
      try {
        const { res, data } = await authedFetchJson<{
          verified: boolean;
          customerName?: string;
          customerAddress?: string;
          error?: string;
        }>('/api/services/clubkonnect/verify-account', {
          method: 'POST',
          body: JSON.stringify({
            type: selectedBillProvider.category === 'Electricity' ? 'electricity' : 'cable',
            providerId: billProviderId,
            accountNumber: rawAcct,
            meterType: selectedBillProvider.category === 'Electricity' ? billMeterType : undefined,
          }),
        });
        if (!active) return;
        if (res.ok && data.verified && data.customerName) {
          setVerifiedCustomerName(data.customerName);
          setAccountVerifyError(null);
        } else {
          setVerifiedCustomerName(null);
          setAccountVerifyError(data.error || 'Unable to verify account details. Please check the digits.');
        }
      } catch {
        if (active) {
          setVerifiedCustomerName(null);
          setAccountVerifyError('Verification service is temporarily unavailable.');
        }
      } finally {
        if (active) setIsVerifyingAccount(false);
      }
    }, 550);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    activeService,
    billMode,
    billAccountNumber,
    billProviderId,
    billMeterType,
    selectedBillProvider.category,
  ]);

  const effectiveEsimDestinations = (() => {
    if (liveEsimPackages.length === 0) return TRAVEL_ESIM_DESTINATIONS;
    const grouped = new Map<
      string,
      {
        id: string;
        code: string;
        name: string;
        flag: string;
        coverage: string;
        network: string;
        plans: Array<{
          id: string;
          label: string;
          dataGb: number;
          validityDays: number;
          usd: number;
          priceKobo?: number;
        }>;
      }
    >();
    for (const pkg of liveEsimPackages) {
      const code = pkg.locationCode.toUpperCase();
      const matched = TRAVEL_ESIM_DESTINATIONS.find(
        (d) => d.code.toUpperCase() === code
      );
      const id = code.toLowerCase();
      if (!grouped.has(id)) {
        grouped.set(id, {
          id,
          code,
          name: matched?.name || pkg.locationName || code,
          flag: matched?.flag || '🌐',
          coverage: matched?.coverage || `${pkg.locationName || code} Data`,
          network: pkg.speed || matched?.network || '4G/5G Partner',
          plans: [],
        });
      }
      grouped.get(id)!.plans.push({
        id: pkg.packageCode,
        label: `${pkg.dataGb} GB · ${pkg.validityDays} Days`,
        dataGb: pkg.dataGb,
        validityDays: pkg.validityDays,
        usd: pkg.priceUsd,
        priceKobo: pkg.priceKobo,
      });
    }
    return Array.from(grouped.values())
      .map((dest) => ({
        ...dest,
        plans: dest.plans.sort((a, b) => a.usd - b.usd).slice(0, 8),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  })();

  const effectiveDataBundles =
    liveDataPlansByTelco[dataPlansCacheKey] && liveDataPlansByTelco[dataPlansCacheKey].length > 0
      ? liveDataPlansByTelco[dataPlansCacheKey]
      : DATA_BUNDLES.map((b) => ({ ...b, priceNgn: b.priceNgn + dataMarkupNgn }));
  const selectedBundle =
    effectiveDataBundles.find((b) => b.id === selectedBundleId) || effectiveDataBundles[0];
  const selectedBettingProvider = getBettingProvider(bettingProviderId);
  const selectedCardProduct =
    CARD_PRODUCTS.find((c) => c.id === cardProductId) || CARD_PRODUCTS[0];
  const selectedGame = GAME_TITLES.find((g) => g.id === selectedGameId) || GAME_TITLES[0];
  const selectedGamePackage = selectedGame.packages[gamePkgIdx] || selectedGame.packages[0];
  const selectedGiftRegion =
    GIFT_REGIONS.find((r) => r.id === giftRegion) || GIFT_REGIONS[0];
  const filteredEsimDestinations = filterTravelEsimDestinations(
    effectiveEsimDestinations,
    esimSearch
  );
  const selectedEsimDest = esimDestId
    ? effectiveEsimDestinations.find((d) => d.id === esimDestId) || null
    : null;
  const selectedEsimPlan = selectedEsimDest
    ? (selectedEsimDest.plans[esimPlanIdx] || selectedEsimDest.plans[0]) as
        | (typeof selectedEsimDest.plans[number] & { priceKobo?: number })
        | null
    : null;

  const computeUsdToKobo = (usd: number) => {
    const rate =
      selectedGiftRegion.id === 'UK' && activeService === 'gift-card'
        ? Math.round(exchangeRateNgn * 1.24)
        : exchangeRateNgn;
    const ngn = Math.round(usd * rate + markupNgn);
    return ngn * 100;
  };

  let currentCostKobo = 0;
  let pricingBreakdownNote: string | null = null;
  if (activeService === 'airtime-bills') {
    if (billMode === 'airtime') {
      const baseAirtimeNgn = Math.max(0, Math.round(airtimeNgn || 0));
      const retailAirtimeNgn =
        baseAirtimeNgn > 0
          ? Math.max(50, Math.round(baseAirtimeNgn * (1 + airtimeMarkupPercent / 100)))
          : 0;
      currentCostKobo = retailAirtimeNgn * 100;
      if (baseAirtimeNgn > 0 && airtimeMarkupPercent !== 0) {
        pricingBreakdownNote =
          airtimeMarkupPercent > 0
            ? `₦${baseAirtimeNgn.toLocaleString('en-NG')} airtime + ${airtimeMarkupPercent}% fee`
            : `₦${baseAirtimeNgn.toLocaleString('en-NG')} airtime (${Math.abs(airtimeMarkupPercent)}% discount)`;
      }
    } else if (billMode === 'data') {
      currentCostKobo = selectedBundle.priceNgn * 100;
    } else if (billMode === 'betting') {
      const baseBettingKobo = computeBettingCostKobo(bettingAmountNgn);
      currentCostKobo = baseBettingKobo > 0 ? baseBettingKobo + billsFeeNgn * 100 : 0;
      if (baseBettingKobo > 0 && billsFeeNgn > 0) {
        pricingBreakdownNote = `Includes ₦${billsFeeNgn.toLocaleString('en-NG')} service fee`;
      }
    } else {
      const baseBillNgn = Math.max(0, Math.round(billAmountNgn || 0));
      currentCostKobo = baseBillNgn > 0 ? (baseBillNgn + billsFeeNgn) * 100 : 0;
      if (baseBillNgn > 0 && billsFeeNgn > 0) {
        pricingBreakdownNote = `Includes ₦${billsFeeNgn.toLocaleString('en-NG')} convenience fee`;
      }
    }
  } else if (activeService === 'virtual-card') {
    const totalUsd = Math.max(1, cardUsdAmount || 0) + selectedCardProduct.feeUsd;
    currentCostKobo = Math.round(totalUsd * exchangeRateNgn + markupNgn) * 100;
  } else if (activeService === 'game-topup') {
    currentCostKobo = Math.round(selectedGamePackage.usd * exchangeRateNgn + markupNgn) * 100;
  } else if (activeService === 'gift-card') {
    currentCostKobo = computeUsdToKobo(giftAmountValue);
  } else if (activeService === 'travel-esim' && selectedEsimPlan) {
    currentCostKobo =
      typeof selectedEsimPlan.priceKobo === 'number' && selectedEsimPlan.priceKobo > 0
        ? selectedEsimPlan.priceKobo
        : computeTravelEsimCostKobo(
            selectedEsimPlan.usd,
            exchangeRateNgn,
            markupNgn
          );
  }

  const isComingSoonService = (() => {
    if (activeService === 'airtime-bills') return false;
    if (!servicesStatus) return false;
    const avail = servicesStatus.serviceAvailability;
    if (avail && typeof avail[activeService] === 'boolean') {
      return !avail[activeService];
    }
    if (activeService === 'game-topup' || activeService === 'gift-card') {
      return servicesStatus.gift_card_gateway?.configured !== true;
    }
    if (activeService === 'virtual-card') {
      return servicesStatus.virtual_card_gateway?.configured !== true;
    }
    if (activeService === 'travel-esim') {
      return servicesStatus.esim_gateway?.configured !== true;
    }
    return true;
  })();

  const isCurrentProviderDown = (() => {
    if (!servicesStatus) return false;
    if (activeService === 'airtime-bills') {
      return (
        servicesStatus.utility_gateway?.status === 'down' ||
        servicesStatus.utility_gateway?.operational === false ||
        servicesStatus.services?.airtime?.operational === false ||
        servicesStatus.services?.data?.operational === false
      );
    }
    return false;
  })();

  const providerMaintenanceNotice =
    servicesStatus?.services?.airtime?.message ||
    'Temporarily under provider maintenance; please check back shortly.';

  const isCurrentProviderConfigured = (() => {
    if (isComingSoonService) return false;
    if (!servicesStatus) return true; // Avoid premature lock while loading
    if (servicesStatus.adminReady === false) return false;
    if (activeService === 'airtime-bills') {
      return Boolean(servicesStatus.utility_gateway?.configured);
    }
    if (activeService === 'travel-esim') {
      return Boolean(servicesStatus.esim_gateway?.configured);
    }
    if (activeService === 'virtual-card') {
      return Boolean(servicesStatus.virtual_card_gateway?.configured);
    }
    return Boolean(servicesStatus.gift_card_gateway?.configured);
  })();

  const hasEnoughBalance = userProfile.balanceCents >= currentCostKobo && currentCostKobo > 0;

  const handleCopyText = (id: string, value: string, label: string) => {
    navigator.clipboard.writeText(value);
    setCopiedId(id);
    onCopyToast(`${label} copied`);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    primeNotificationAudio();
    setError(null);

    if (isComingSoonService) {
      setError('This service is coming soon and cannot be purchased yet.');
      return;
    }

    if (isCurrentProviderDown) {
      setError(providerMaintenanceNotice);
      return;
    }

    if (activeService === 'airtime-bills') {
      if (billMode === 'airtime' || billMode === 'data') {
        const digits = phoneInput.replace(/\D/g, '');
        if (digits.length < 10) {
          setError('Enter a valid Nigerian phone number (e.g. 08031234567).');
          return;
        }
        if (billMode === 'airtime' && (airtimeNgn < 50 || airtimeNgn > 50000)) {
          setError('Airtime amount must be between ₦50 and ₦50,000.');
          return;
        }
      } else if (billMode === 'betting') {
        const bettingErr = validateBettingOrder({
          providerId: bettingProviderId,
          customerId: bettingCustomerId,
          amountNgn: bettingAmountNgn,
        });
        if (bettingErr) {
          setError(bettingErr);
          return;
        }
      } else {
        if (billAccountNumber.trim().length < 8) {
          setError(`Enter a valid ${selectedBillProvider.name} meter or smartcard number.`);
          return;
        }
        if (!verifiedCustomerName) {
          setError(`Please enter a valid meter or smartcard number to verify customer name before paying.`);
          return;
        }
        if (billAmountNgn < 500 || billAmountNgn > 200000) {
          setError('Bill amount must be between ₦500 and ₦200,000.');
          return;
        }
      }
    } else if (activeService === 'game-topup') {
      if (gamePlayerId.trim().length < 3) {
        setError(`Enter your ${selectedGame.idLabel}.`);
        return;
      }
    }

    if (!hasEnoughBalance) {
      setError('Insufficient wallet balance. Tap Add Money to top up.');
      return;
    }

    const currentUser = auth.currentUser;
    if (!currentUser) {
      setError('Please sign in again to complete your purchase.');
      return;
    }

    setIsSubmitting(true);
    try {
      let endpoint = '';
      let payload: Record<string, unknown> = {};

      if (activeService === 'airtime-bills') {
        endpoint = '/api/services/vtu/purchase';
        payload = {
          mode: billMode,
          telco,
          bundleId: selectedBundle.id,
          phone: phoneInput.trim(),
          billProviderId,
          billAccountNumber: billAccountNumber.trim(),
          customerName: verifiedCustomerName || undefined,
          meterType: selectedBillProvider.category === 'Electricity' ? billMeterType : undefined,
          cablePackageId: selectedBillProvider.category === 'Cable TV' ? cablePackageId : undefined,
          bettingProviderId,
          bettingCustomerId: bettingCustomerId.trim(),
          amountNgn:
            billMode === 'airtime'
              ? airtimeNgn
              : billMode === 'data'
                ? selectedBundle.priceNgn
                : billMode === 'betting'
                  ? bettingAmountNgn
                  : billAmountNgn,
        };
      } else if (activeService === 'travel-esim') {
        if (!selectedEsimDest || !selectedEsimPlan) {
          setError('Please select a destination country and data plan first.');
          setIsSubmitting(false);
          return;
        }
        endpoint = '/api/services/esim/purchase';
        payload = {
          packageCode: selectedEsimPlan.id,
          deviceType: esimDeviceType,
        };
      } else if (activeService === 'game-topup') {
        endpoint = '/api/services/reloadly/order';
        payload = {
          kind: 'game-topup',
          gameId: selectedGameId,
          packageIndex: gamePkgIdx,
          playerId: gamePlayerId.trim(),
        };
      } else {
        endpoint = '/api/services/reloadly/order';
        payload = {
          kind: 'gift-card',
          brandId: giftBrandId,
          region: giftRegion,
          amountValue: giftAmountValue,
        };
      }

      const { res, data } = await authedFetchJson<{
        error?: string;
        orderId?: string;
        providerRef?: string;
        title?: string;
        subtitle?: string;
        targetLabel?: string;
        destination?: string;
        planLabel?: string;
        costKobo?: number;
        fulfillmentLabel?: string;
        fulfillmentCode?: string;
        isElectricity?: boolean;
        token?: string | null;
        meterToken?: string | null;
        units?: string | null;
        meterNo?: string | null;
        meterType?: string | null;
        discoName?: string | null;
        esimDetails?: {
          iccid: string;
          smdpAddress: string;
          activationCode: string;
          lpaString: string;
          qrCodeUrl?: string | null;
          deviceType: string;
        };
      }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        if (typeof (data as { newBalanceKobo?: number })?.newBalanceKobo === 'number') {
          onBalanceUpdated?.((data as { newBalanceKobo: number }).newBalanceKobo);
        }
        throw new Error(data.error || 'Unable to complete purchase right now.');
      }

      if (typeof (data as { newBalanceKobo?: number })?.newBalanceKobo === 'number') {
        onBalanceUpdated?.((data as { newBalanceKobo: number }).newBalanceKobo);
      }

      const resolvedToken = (data.meterToken || data.token || '').trim() || null;
      const isElectricityOrder = Boolean(data.isElectricity);

      const newReceipt: DigitalPurchaseReceipt = {
        id: data.orderId || `ord_${Date.now().toString(36)}`,
        kind: activeService,
        title: data.title || activeMeta.title,
        subtitle:
          data.esimDetails
            ? `${data.destination || selectedEsimDest?.name || 'Travel eSIM'} · ${data.planLabel || selectedEsimPlan?.label || ''}`
            : data.subtitle || 'Instant VTU delivery confirmed',
        targetLabel:
          data.targetLabel ||
          (data.esimDetails ? `${data.destination || selectedEsimDest?.name || ''} · ${esimDeviceType}` : ''),
        costCents: typeof data.costKobo === 'number' ? data.costKobo : currentCostKobo,
        createdAt: new Date().toISOString(),
        secretLabel:
          data.esimDetails
            ? 'eSIM Activation (LPA)'
            : data.fulfillmentLabel || 'Reference Code',
        secretValue:
          data.esimDetails?.lpaString ||
          resolvedToken ||
          data.fulfillmentCode ||
          data.orderId ||
          '',
        electricityDetails: isElectricityOrder
          ? {
              discoName: data.discoName || selectedBillProvider.name,
              meterNo: data.meterNo || billAccountNumber.trim(),
              meterType: data.meterType === '02' ? 'Postpaid' : 'Prepaid',
              token: resolvedToken,
              units: data.units || null,
              providerRef: data.providerRef || data.orderId || '',
              customerName: verifiedCustomerName || undefined,
            }
          : undefined,
        esimDetails: data.esimDetails
          ? {
              destination: data.destination || selectedEsimDest?.name || 'Travel eSIM',
              planLabel: data.planLabel || selectedEsimPlan?.label || '',
              network: selectedEsimDest?.network || '4G/5G Partner',
              deviceType: data.esimDetails.deviceType || esimDeviceType,
              iccid: data.esimDetails.iccid,
              smdpAddress: data.esimDetails.smdpAddress,
              activationCode: data.esimDetails.activationCode,
              lpaString: data.esimDetails.lpaString,
              qrCodeUrl: data.esimDetails.qrCodeUrl || null,
            }
          : undefined,
      };

      setLatestReceipt(newReceipt);
      setReceipts((prev) => [newReceipt, ...prev]);
      playSuccessDing();
      onOrderCompleted?.();
      try {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch {
        // Ignore scroll errors
      }
      onCopyToast(
        newReceipt.targetLabel
          ? `${newReceipt.title} delivered to ${newReceipt.targetLabel}`
          : `${newReceipt.title} delivered`
      );
    } catch (err) {
      setError(
        toUserFriendlyError(err, 'Unable to complete purchase right now. Please try again.')
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const metaByService: Record<
    DigitalServiceKind,
    { title: string; subtitle: string; icon: typeof Smartphone; tint: string }
  > = {
    'airtime-bills': {
      title: 'Airtime, Data & Bills',
      subtitle: 'Instant airtime, mobile data, cable TV, electricity & betting wallet top-up.',
      icon: Smartphone,
      tint: 'bg-[#FFF7ED] text-[#EA580C]',
    },
    'virtual-card': {
      title: 'Virtual & Brand Card',
      subtitle: 'Create instant USD virtual cards & brand cards for global payments.',
      icon: CreditCard,
      tint: 'bg-[#EFF6FF] text-[#2563EB]',
    },
    'game-topup': {
      title: 'Game Top Up',
      subtitle: 'Top up UC, Diamonds, CP, Robux & VP straight to your player ID.',
      icon: Gamepad2,
      tint: 'bg-[#FEF2F2] text-[#DC2626]',
    },
    'gift-card': {
      title: 'Gift Card',
      subtitle: 'Buy instant digital gift cards with redeemable PINs in seconds.',
      icon: Gift,
      tint: 'bg-[#FDF4FF] text-[#C026D3]',
    },
    'travel-esim': {
      title: 'Travel eSIM',
      subtitle: 'High-speed 4G/5G international travel data eSIMs with instant activation.',
      icon: Plane,
      tint: 'bg-[#ECFEFF] text-[#0891B2]',
    },
  };

  const activeMeta = metaByService[activeService];
  const ActiveIcon = activeMeta.icon;
  const filteredReceipts = receipts.filter((r) => r.kind === activeService);

  return (
    <div className="max-w-xl mx-auto px-4 py-4 space-y-5 pb-24">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 bg-white/90 hover:bg-white rounded-xl shadow-xs text-xs font-semibold text-slate-800 cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Home</span>
        </button>

        <div className="text-right bg-white/90 rounded-xl px-3.5 py-1.5 shadow-xs">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Wallet Balance
          </div>
          <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
            {formatNaira(userProfile.balanceCents)}
          </div>
        </div>
      </div>

      {/* Header Card */}
      <div className="bg-white border border-slate-100 rounded-3xl p-4 shadow-sm flex items-center gap-3.5">
        <div
          className={`w-12 h-12 rounded-2xl ${activeMeta.tint} flex items-center justify-center shrink-0`}
        >
          <ActiveIcon className="w-6 h-6" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-lg font-bold text-slate-900 font-display">{activeMeta.title}</h1>
            {isComingSoonService && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-200">
                <Clock className="w-3 h-3" />
                Coming Soon
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">{activeMeta.subtitle}</p>
        </div>
      </div>

      {/* Latest Purchase Delivery Notification Banner */}
      {latestReceipt && latestReceipt.kind === activeService && (
        <section className="bg-emerald-50 border border-emerald-200 rounded-3xl p-4 space-y-3 shadow-xs">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                Delivered Successfully · {formatNaira(latestReceipt.costCents)}
              </div>
              <div className="text-sm font-bold text-emerald-950 mt-0.5">{latestReceipt.title}</div>
              <div className="text-xs text-emerald-800">{latestReceipt.subtitle}</div>
              {latestReceipt.targetLabel && (
                <div className="text-[11px] font-mono text-emerald-700 mt-0.5 truncate">
                  Recipient: {latestReceipt.targetLabel}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setActiveReceiptModal(latestReceipt)}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shrink-0 cursor-pointer transition-colors"
            >
              View Receipt
            </button>
          </div>

          {latestReceipt.electricityDetails ? (
            <div className="bg-gradient-to-br from-[#1E1B4B] via-[#312E81] to-[#4C1D95] text-white rounded-2xl p-4 space-y-3 shadow-md">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  <Zap className="w-3.5 h-3.5" />
                  <span>
                    {latestReceipt.electricityDetails.meterType === 'Prepaid'
                      ? 'Prepaid Token'
                      : 'Electricity Receipt'}
                  </span>
                </span>
                {latestReceipt.electricityDetails.units && (
                  <span className="px-2 py-0.5 rounded-lg bg-white/15 text-[11px] font-mono font-bold text-emerald-200">
                    {latestReceipt.electricityDetails.units} Units
                  </span>
                )}
              </div>

              {latestReceipt.electricityDetails.token ? (
                <div className="bg-white/10 border border-white/20 rounded-xl p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-purple-200">
                      Enter on Meter Keypad
                    </div>
                    <div className="font-mono text-lg sm:text-xl font-extrabold tracking-widest text-white break-all mt-0.5">
                      {formatMeterTokenDisplay(latestReceipt.electricityDetails.token)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyText(
                        `token-${latestReceipt.id}`,
                        latestReceipt.electricityDetails?.token || '',
                        'Prepaid Token'
                      )
                    }
                    className="min-h-[44px] px-3.5 bg-white text-[#4C1D95] hover:bg-purple-50 text-xs font-extrabold rounded-xl inline-flex items-center gap-1.5 shrink-0 cursor-pointer shadow-xs"
                  >
                    {copiedId === `token-${latestReceipt.id}` ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedId === `token-${latestReceipt.id}` ? 'Copied' : 'Copy Token'}</span>
                  </button>
                </div>
              ) : (
                <div className="bg-white/10 border border-white/15 rounded-xl p-3 text-xs text-purple-100">
                  Payment received by {latestReceipt.electricityDetails.discoName}. Reference:{' '}
                  <span className="font-mono font-bold text-white">
                    {latestReceipt.electricityDetails.providerRef}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 text-[11px] text-purple-100/90 pt-1 border-t border-white/15">
                <div>
                  <span className="block text-purple-200/75 text-[10px] uppercase">Meter No.</span>
                  <span className="font-mono font-bold text-white">
                    {latestReceipt.electricityDetails.meterNo}
                  </span>
                </div>
                <div className="text-right">
                  <span className="block text-purple-200/75 text-[10px] uppercase">DISCO · Paid</span>
                  <span className="font-semibold text-white">
                    {latestReceipt.electricityDetails.discoName} ·{' '}
                    {formatNaira(latestReceipt.costCents)}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            latestReceipt.secretValue && (
              <div className="bg-white border border-emerald-200 rounded-2xl p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {latestReceipt.secretLabel}
                  </div>
                  <div className="font-mono font-bold text-sm text-slate-900 break-all">
                    {latestReceipt.secretValue}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyText(
                      `latest-${latestReceipt.id}`,
                      latestReceipt.secretValue || '',
                      latestReceipt.secretLabel || 'Code'
                    )
                  }
                  className="min-h-[44px] px-3 bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  {copiedId === `latest-${latestReceipt.id}` ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>Copy</span>
                </button>
              </div>
            )
          )}

          {latestReceipt.cardDetails && (
            <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-purple-300">
                  {latestReceipt.cardDetails.brand}
                </span>
                <span className="text-xs font-mono font-bold tabular-nums">
                  ${latestReceipt.cardDetails.usdValue}.00
                </span>
              </div>
              <div className="font-mono text-base font-bold tracking-wider tabular-nums">
                {latestReceipt.cardDetails.number}
              </div>
              <div className="flex items-center justify-between text-xs font-mono">
                <span>EXP {latestReceipt.cardDetails.expiry}</span>
                <span>CVV {latestReceipt.cardDetails.cvv}</span>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyText(
                      `card-${latestReceipt.id}`,
                      latestReceipt.cardDetails?.number.replace(/\s+/g, '') || '',
                      'Card number'
                    )
                  }
                  className="px-2.5 py-1 bg-white/15 hover:bg-white/25 rounded-lg text-[11px] font-sans font-bold cursor-pointer"
                >
                  Copy Card
                </button>
              </div>
            </div>
          )}
          {latestReceipt.esimDetails && (
            <div className="bg-white border border-emerald-200 rounded-2xl p-4 space-y-3 text-xs text-slate-700">
              {latestReceipt.esimDetails.qrCodeUrl && (
                <div className="flex flex-col items-center gap-1.5 bg-slate-50 border border-slate-200/80 rounded-xl p-3">
                  <img
                    src={latestReceipt.esimDetails.qrCodeUrl}
                    alt="Travel eSIM installation QR code"
                    referrerPolicy="no-referrer"
                    className="w-40 h-40 rounded-lg bg-white p-1.5 border border-slate-200 object-contain"
                  />
                  <span className="text-[11px] font-semibold text-slate-500">
                    Scan with your phone camera to install eSIM
                  </span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    handleCopyText(
                      `smdp-${latestReceipt.id}`,
                      latestReceipt.esimDetails?.smdpAddress || '',
                      'SM-DP+ Address'
                    )
                  }
                  className="text-left p-2.5 rounded-xl bg-slate-50 hover:bg-[#F5F3FF] border border-slate-200/80 cursor-pointer transition-colors"
                >
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    SM-DP+ Address (Tap to Copy)
                  </span>
                  <span className="font-mono font-semibold text-slate-900 break-all">
                    {latestReceipt.esimDetails.smdpAddress}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyText(
                      `ac-${latestReceipt.id}`,
                      latestReceipt.esimDetails?.activationCode || '',
                      'Activation Code'
                    )
                  }
                  className="text-left p-2.5 rounded-xl bg-slate-50 hover:bg-[#F5F3FF] border border-slate-200/80 cursor-pointer transition-colors"
                >
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Activation Code (Tap to Copy)
                  </span>
                  <span className="font-mono font-semibold text-slate-900 break-all">
                    {latestReceipt.esimDetails.activationCode}
                  </span>
                </button>
              </div>
              {latestReceipt.esimDetails.iccid && (
                <button
                  type="button"
                  onClick={() =>
                    handleCopyText(
                      `iccid-${latestReceipt.id}`,
                      latestReceipt.esimDetails?.iccid || '',
                      'ICCID'
                    )
                  }
                  className="w-full text-left p-2.5 rounded-xl bg-slate-50 hover:bg-[#F5F3FF] border border-slate-200/80 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <span className="text-[11px] font-semibold text-slate-500">ICCID</span>
                  <span className="font-mono font-bold text-slate-900 truncate">
                    {latestReceipt.esimDetails.iccid}
                  </span>
                </button>
              )}
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Install on {latestReceipt.esimDetails.deviceType}: open Settings → Cellular / SIMs →
                Add eSIM → scan QR code or enter SM-DP+ Address and Activation Code manually.
              </p>
            </div>
          )}
        </section>
      )}

      {/* Main Purchase Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-100 rounded-3xl p-4 sm:p-5 shadow-sm space-y-4"
      >
        {activeService === 'airtime-bills' && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-50 p-1 rounded-2xl border border-slate-100">
              {(
                [
                  { id: 'airtime', label: 'Airtime', icon: Smartphone },
                  { id: 'data', label: 'Data', icon: Wifi },
                  { id: 'bills', label: 'Bills & TV', icon: Tv },
                  { id: 'betting', label: 'Betting', icon: Trophy },
                ] as const
              ).map((m) => {
                const MIcon = m.icon;
                const active = billMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setBillMode(m.id);
                      setError(null);
                    }}
                    className={`min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      active ? 'bg-white text-[#7C3AED] shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    <MIcon className="w-3.5 h-3.5" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {(billMode === 'airtime' || billMode === 'data') && (
              <>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                    Select Network
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {AIRTIME_NETWORKS.map((net) => {
                      const active = telco === net.id;
                      return (
                        <button
                          key={net.id}
                          type="button"
                          onClick={() => setTelco(net.id)}
                          className={`min-h-[44px] rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                            active
                              ? 'border-[#7C3AED] bg-[#F5F3FF] text-[#6D28D9]'
                              : `${net.accent} opacity-85 hover:opacity-100`
                          }`}
                        >
                          {net.id}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="e.g. 0803 123 4567"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base text-slate-900 font-mono focus:outline-none focus:border-[#7C3AED]"
                  />
                </div>

                {billMode === 'airtime' ? (
                  <div className="space-y-2.5">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Amount (₦)
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {AIRTIME_PRESETS.map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setAirtimeNgn(amt)}
                          className={`min-h-[44px] px-3 rounded-xl border text-xs font-bold font-mono tabular-nums cursor-pointer ${
                            airtimeNgn === amt
                              ? 'bg-[#7C3AED] text-white border-[#7C3AED]'
                              : 'bg-slate-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          ₦{amt.toLocaleString('en-NG')}
                        </button>
                      ))}
                    </div>
                    <input
                      type="number"
                      min={50}
                      max={50000}
                      value={airtimeNgn || ''}
                      onChange={(e) => setAirtimeNgn(Number(e.target.value))}
                      placeholder="Custom amount"
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base text-slate-900 font-mono focus:outline-none focus:border-[#7C3AED]"
                    />
                  </div>
                ) : (
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Select Data Plan
                      </label>
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border ${
                          telco === 'MTN'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : telco === 'Airtel'
                              ? 'bg-red-50 text-red-700 border-red-200'
                              : telco === 'Glo'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-lime-50 text-lime-800 border-lime-200'
                        }`}
                      >
                        {telco} Direct Plan
                      </span>
                    </div>
                    {isLoadingDataPlans && !liveDataPlansByTelco[telco] ? (
                      <div className="grid grid-cols-2 gap-2">
                        {[0, 1, 2, 3].map((idx) => (
                          <div
                            key={idx}
                            className="h-[62px] rounded-2xl border border-slate-200 bg-slate-100 animate-pulse"
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2 max-h-[300px] overflow-y-auto pr-0.5">
                        {effectiveDataBundles.map((bundle) => {
                          const active = bundle.id === selectedBundle.id;
                          return (
                            <button
                              key={bundle.id}
                              type="button"
                              onClick={() => setSelectedBundleId(bundle.id)}
                              className={`p-3 rounded-2xl border text-left transition-colors cursor-pointer ${
                                active
                                  ? 'border-[#7C3AED] bg-[#F5F3FF]'
                                  : 'border-slate-200 bg-slate-50 hover:border-[#DDD6FE]'
                              }`}
                            >
                              <div className="text-xs font-bold text-slate-900 leading-snug">
                                {bundle.label}
                              </div>
                              <div className="text-xs font-mono font-bold text-[#7C3AED] tabular-nums mt-0.5">
                                ₦{bundle.priceNgn.toLocaleString('en-NG')}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {billMode === 'bills' && (
              <>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                    Select Biller (Cable TV &amp; Electricity DISCOs)
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {BILL_PROVIDERS.map((prov) => {
                      const active = prov.id === billProviderId;
                      return (
                        <button
                          key={prov.id}
                          type="button"
                          onClick={() => {
                            setBillProviderId(prov.id);
                            const pkgs = CABLE_PACKAGES[prov.id];
                            if (pkgs && pkgs.length > 0) {
                              setCablePackageId(pkgs[0].id);
                              setBillAmountNgn(pkgs[0].priceNgn);
                            } else {
                              setBillAmountNgn(prov.presets[1]);
                            }
                          }}
                          className={`min-h-[44px] p-2.5 rounded-xl border text-left cursor-pointer ${
                            active
                              ? 'border-[#7C3AED] bg-[#F5F3FF] text-[#6D28D9]'
                              : 'border-slate-200 bg-slate-50 text-slate-700'
                          }`}
                        >
                          <div className="text-xs font-bold flex items-center gap-1">
                            {prov.category === 'Electricity' ? (
                              <Zap className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <Tv className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span className="truncate">{prov.name}</span>
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5">{prov.category}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {selectedBillProvider.category === 'Electricity' && (
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                      Meter Type
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: '01', label: 'Prepaid (Instant Token)' },
                          { id: '02', label: 'Postpaid Bill' },
                        ] as const
                      ).map((mt) => (
                        <button
                          key={mt.id}
                          type="button"
                          onClick={() => setBillMeterType(mt.id)}
                          className={`min-h-[44px] px-3 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                            billMeterType === mt.id
                              ? 'border-[#7C3AED] bg-[#F5F3FF] text-[#6D28D9]'
                              : 'border-slate-200 bg-slate-50 text-slate-700'
                          }`}
                        >
                          {mt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {selectedBillProvider.category === 'Cable TV' &&
                  CABLE_PACKAGES[selectedBillProvider.id] && (
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                        Select {selectedBillProvider.name} Package
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {CABLE_PACKAGES[selectedBillProvider.id].map((pkg) => {
                          const active = cablePackageId === pkg.id;
                          return (
                            <button
                              key={pkg.id}
                              type="button"
                              onClick={() => {
                                setCablePackageId(pkg.id);
                                setBillAmountNgn(pkg.priceNgn);
                              }}
                              className={`p-3 rounded-2xl border text-left transition-colors cursor-pointer ${
                                active
                                  ? 'border-[#7C3AED] bg-[#F5F3FF]'
                                  : 'border-slate-200 bg-slate-50 hover:border-[#DDD6FE]'
                              }`}
                            >
                              <div className="text-xs font-bold text-slate-900 truncate">
                                {pkg.label}
                              </div>
                              <div className="text-xs font-mono font-bold text-[#7C3AED] tabular-nums mt-0.5">
                                ₦{pkg.priceNgn.toLocaleString('en-NG')}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      {selectedBillProvider.category === 'Electricity'
                        ? `${billMeterType === '01' ? 'Prepaid' : 'Postpaid'} Meter Number`
                        : 'Smartcard / IUC Number'}
                    </label>
                    {isVerifyingAccount && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7C3AED]">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>Verifying name...</span>
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={billAccountNumber}
                    onChange={(e) => {
                      setBillAccountNumber(e.target.value);
                      setVerifiedCustomerName(null);
                      setAccountVerifyError(null);
                    }}
                    placeholder={selectedBillProvider.placeholder}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base text-slate-900 font-mono focus:outline-none focus:border-[#7C3AED]"
                  />

                  {/* Registered Customer Name Preview */}
                  {verifiedCustomerName && (
                    <div className="mt-2 p-2.5 bg-emerald-50 border border-emerald-200/90 rounded-xl flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span className="text-xs font-bold text-emerald-800 truncate">
                          Verified Name: {verifiedCustomerName}
                        </span>
                      </div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full shrink-0">
                        Verified
                      </span>
                    </div>
                  )}

                  {accountVerifyError && !verifiedCustomerName && billAccountNumber.trim().length >= 8 && (
                    <div className="mt-2 p-2.5 bg-amber-50 border border-amber-200 rounded-xl flex items-center gap-2 text-xs font-medium text-amber-800">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>{accountVerifyError}</span>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                    Phone Number (Optional SMS Receipt)
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="e.g. 0803 123 4567"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base text-slate-900 font-mono focus:outline-none focus:border-[#7C3AED]"
                  />
                </div>

                {selectedBillProvider.category === 'Electricity' && (
                  <div className="space-y-2">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Bill Amount (₦)
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {selectedBillProvider.presets.map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setBillAmountNgn(amt)}
                          className={`min-h-[44px] px-3 rounded-xl border text-xs font-bold font-mono tabular-nums cursor-pointer ${
                            billAmountNgn === amt
                              ? 'bg-[#7C3AED] text-white border-[#7C3AED]'
                              : 'bg-slate-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          ₦{amt.toLocaleString('en-NG')}
                        </button>
                      ))}
                    </div>
                    <input
                      type="number"
                      min={500}
                      max={200000}
                      value={billAmountNgn || ''}
                      onChange={(e) => setBillAmountNgn(Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base text-slate-900 font-mono focus:outline-none focus:border-[#7C3AED]"
                    />
                  </div>
                )}
              </>
            )}

            {billMode === 'betting' && (
              <>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                    Select Betting Platform
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {BETTING_PROVIDERS.map((prov) => {
                      const active = prov.id === bettingProviderId;
                      return (
                        <button
                          key={prov.id}
                          type="button"
                          onClick={() => {
                            setBettingProviderId(prov.id);
                            setError(null);
                          }}
                          className={`min-h-[44px] p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-[#7C3AED] bg-[#F5F3FF] text-[#6D28D9]'
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-[#DDD6FE]'
                          }`}
                        >
                          <div className="text-xs font-bold flex items-center gap-1.5">
                            <Trophy className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{prov.name}</span>
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5">Instant Wallet Top-Up</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="betting-customer-id"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5"
                  >
                    {selectedBettingProvider.idLabel}
                  </label>
                  <input
                    id="betting-customer-id"
                    type="text"
                    value={bettingCustomerId}
                    onChange={(e) => setBettingCustomerId(e.target.value)}
                    placeholder={selectedBettingProvider.placeholder}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base text-slate-900 font-mono focus:outline-none focus:border-[#7C3AED]"
                  />
                </div>

                <div className="space-y-2.5">
                  <label
                    htmlFor="betting-amount-ngn"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
                  >
                    Amount (₦)
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {BETTING_AMOUNT_PRESETS.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setBettingAmountNgn(amt)}
                        className={`min-h-[44px] px-3 rounded-xl border text-xs font-bold font-mono tabular-nums cursor-pointer ${
                          bettingAmountNgn === amt
                            ? 'bg-[#7C3AED] text-white border-[#7C3AED]'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        ₦{amt.toLocaleString('en-NG')}
                      </button>
                    ))}
                  </div>
                  <input
                    id="betting-amount-ngn"
                    type="number"
                    min={BETTING_MIN_NGN}
                    max={BETTING_MAX_NGN}
                    value={bettingAmountNgn || ''}
                    onChange={(e) => setBettingAmountNgn(Number(e.target.value))}
                    placeholder={`₦${BETTING_MIN_NGN.toLocaleString('en-NG')} - ₦${BETTING_MAX_NGN.toLocaleString('en-NG')}`}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base text-slate-900 font-mono focus:outline-none focus:border-[#7C3AED]"
                  />
                </div>
              </>
            )}
          </>
        )}

        {activeService === 'virtual-card' && (
          <>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                Select Card Type
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {CARD_PRODUCTS.map((prod) => {
                  const active = prod.id === cardProductId;
                  return (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => setCardProductId(prod.id)}
                      className={`p-3 rounded-2xl border text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-[#7C3AED] bg-[#F5F3FF]'
                          : 'border-slate-200 bg-slate-50 hover:border-[#DDD6FE]'
                      }`}
                    >
                      <div className="text-xs font-bold text-slate-900">{prod.name}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {prod.badge}
                        {prod.feeUsd > 0 ? ` · $${prod.feeUsd} issuance fee` : ' · $0 fee'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                Cardholder Name
              </label>
              <input
                type="text"
                value={cardHolderName}
                onChange={(e) => setCardHolderName(e.target.value)}
                placeholder="Name on card"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base text-slate-900 focus:outline-none focus:border-[#7C3AED]"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Card Balance (USD)
              </label>
              <div className="flex flex-wrap gap-2">
                {CARD_USD_PRESETS.map((usd) => (
                  <button
                    key={usd}
                    type="button"
                    onClick={() => setCardUsdAmount(usd)}
                    className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-bold font-mono tabular-nums cursor-pointer ${
                      cardUsdAmount === usd
                        ? 'bg-[#7C3AED] text-white border-[#7C3AED]'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    ${usd}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={5}
                max={500}
                value={cardUsdAmount || ''}
                onChange={(e) => setCardUsdAmount(Number(e.target.value))}
                placeholder="Custom USD ($5 - $500)"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base text-slate-900 font-mono focus:outline-none focus:border-[#7C3AED]"
              />
            </div>
          </>
        )}

        {activeService === 'game-topup' && (
          <>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                Select Game
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {GAME_TITLES.map((game) => {
                  const active = game.id === selectedGameId;
                  return (
                    <button
                      key={game.id}
                      type="button"
                      onClick={() => {
                        setSelectedGameId(game.id);
                        setGamePkgIdx(0);
                      }}
                      className={`min-h-[44px] p-2.5 rounded-2xl border text-left cursor-pointer ${
                        active
                          ? 'border-[#7C3AED] bg-[#F5F3FF]'
                          : 'border-slate-200 bg-slate-50 hover:border-[#DDD6FE]'
                      }`}
                    >
                      <div className="text-xs font-bold text-slate-900 truncate">{game.name}</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">{game.unit}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                {selectedGame.idLabel}
              </label>
              <input
                type="text"
                value={gamePlayerId}
                onChange={(e) => setGamePlayerId(e.target.value)}
                placeholder={`Enter your ${selectedGame.idLabel}`}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base text-slate-900 font-mono focus:outline-none focus:border-[#7C3AED]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                Select Top Up Package
              </label>
              <div className="grid grid-cols-2 gap-2">
                {selectedGame.packages.map((pkg, idx) => {
                  const active = idx === gamePkgIdx;
                  const priceKobo = Math.round(pkg.usd * exchangeRateNgn + markupNgn) * 100;
                  return (
                    <button
                      key={pkg.label}
                      type="button"
                      onClick={() => setGamePkgIdx(idx)}
                      className={`p-3 rounded-2xl border text-left cursor-pointer ${
                        active
                          ? 'border-[#7C3AED] bg-[#F5F3FF]'
                          : 'border-slate-200 bg-slate-50 hover:border-[#DDD6FE]'
                      }`}
                    >
                      <div className="text-xs font-bold text-slate-900">{pkg.label}</div>
                      <div className="text-xs font-mono font-bold text-[#7C3AED] tabular-nums mt-0.5">
                        {formatNaira(priceKobo)}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {activeService === 'gift-card' && (
          <>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                Select Gift Card Brand
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {GIFT_CARD_BRANDS.map((brand) => {
                  const active = brand.id === giftBrandId;
                  return (
                    <button
                      key={brand.id}
                      type="button"
                      onClick={() => setGiftBrandId(brand.id)}
                      className={`min-h-[44px] px-3 py-2 rounded-2xl border text-xs font-bold text-left cursor-pointer ${
                        active
                          ? 'border-[#7C3AED] bg-[#F5F3FF] text-[#6D28D9]'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-[#DDD6FE]'
                      }`}
                    >
                      {brand.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                Card Region
              </label>
              <div className="grid grid-cols-3 gap-2">
                {GIFT_REGIONS.map((reg) => (
                  <button
                    key={reg.id}
                    type="button"
                    onClick={() => setGiftRegion(reg.id)}
                    className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                      giftRegion === reg.id
                        ? 'border-[#7C3AED] bg-[#F5F3FF] text-[#6D28D9]'
                        : 'border-slate-200 bg-slate-50 text-slate-700'
                    }`}
                  >
                    {reg.id} ({reg.symbol})
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                Card Value
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {GIFT_VALUES.map((val) => {
                  const priceKobo = computeUsdToKobo(val);
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setGiftAmountValue(val)}
                      className={`p-3 rounded-2xl border text-left cursor-pointer ${
                        giftAmountValue === val
                          ? 'border-[#7C3AED] bg-[#F5F3FF]'
                          : 'border-slate-200 bg-slate-50 hover:border-[#DDD6FE]'
                      }`}
                    >
                      <div className="text-sm font-bold font-mono text-slate-900 tabular-nums">
                        {selectedGiftRegion.symbol}
                        {val}
                      </div>
                      <div className="text-[11px] font-mono font-semibold text-[#7C3AED] tabular-nums mt-0.5">
                        {formatNaira(priceKobo)}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {activeService === 'travel-esim' && (
          <>
            {activeEsimGuide ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveEsimGuide(null)}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4 shrink-0" />
                    <span>Back to Travel eSIM</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setActiveEsimGuide((prev) => (prev === 'what' ? 'how' : 'what'))
                    }
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F5F3FF] hover:bg-purple-100 text-xs font-bold text-[#6D28D9] transition-colors cursor-pointer"
                  >
                    {activeEsimGuide === 'what' ? 'Read How eSIM Works' : 'Read What is eSIM?'}
                  </button>
                </div>

                {activeEsimGuide === 'what' ? (
                  <div className="space-y-3.5">
                    <div className="space-y-1">
                      <h2 className="text-lg font-extrabold text-slate-900 font-display tracking-tight">
                        {ESIM_WHAT_IS_GUIDE.title}
                      </h2>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        {ESIM_WHAT_IS_GUIDE.subtitle}
                      </p>
                    </div>

                    <div className="space-y-2.5">
                      {ESIM_WHAT_IS_GUIDE.sections.map((section, idx) => (
                        <div
                          key={section.heading}
                          className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-1"
                        >
                          <div className="text-xs font-bold text-slate-900">
                            0{idx + 1}. {section.heading}
                          </div>
                          <p className="text-xs text-slate-600 leading-relaxed">{section.body}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    <div className="space-y-1">
                      <h2 className="text-lg font-extrabold text-slate-900 font-display tracking-tight">
                        {ESIM_HOW_IT_WORKS_GUIDE.title}
                      </h2>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        {ESIM_HOW_IT_WORKS_GUIDE.subtitle}
                      </p>
                    </div>

                    <div className="space-y-2.5">
                      {ESIM_HOW_IT_WORKS_GUIDE.steps.map((item) => (
                        <div
                          key={item.step}
                          className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-1"
                        >
                          <div className="text-xs font-bold text-slate-900">
                            {item.step}. {item.title}
                          </div>
                          <p className="text-xs text-slate-600 leading-relaxed">{item.body}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setActiveEsimGuide(null)}
                  className="w-full min-h-[48px] py-3 px-4 bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm font-bold rounded-2xl shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                  <span>Back to Buy eSIM</span>
                </button>
              </div>
            ) : (
              <>
                {/* Top Two-Button eSIM Guide: What is eSIM? | How eSIM Works */}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setActiveEsimGuide('what')}
                    className="min-h-[68px] p-3 rounded-2xl bg-[#ECFEFF] hover:bg-cyan-100/70 border border-cyan-200/80 text-left flex items-start gap-2.5 transition-colors cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-xl bg-white text-[#0891B2] border border-cyan-200/70 flex items-center justify-center shrink-0">
                      <HelpCircle className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900 leading-snug">
                        What is eSIM?
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5 leading-tight">
                        Learn before you buy
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveEsimGuide('how')}
                    className="min-h-[68px] p-3 rounded-2xl bg-[#F5F3FF] hover:bg-purple-100/70 border border-purple-200/80 text-left flex items-start gap-2.5 transition-colors cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-xl bg-white text-[#7C3AED] border border-purple-200/70 flex items-center justify-center shrink-0">
                      <BookOpen className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900 leading-snug">
                        How eSIM Works
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5 leading-tight">
                        4 simple steps
                      </div>
                    </div>
                  </button>
                </div>

                {!selectedEsimDest ? (
                  <div className="space-y-3">
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="search"
                        value={esimSearch}
                        onChange={(e) => setEsimSearch(e.target.value)}
                        placeholder="Search a country — Nigeria, UK, Canada..."
                        aria-label="Search a country for Travel eSIM"
                        className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#7C3AED]"
                      />
                    </div>

                {isLoadingLiveEsim && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-purple-50 border border-purple-100 text-xs font-semibold text-[#6D28D9]">
                    Loading live Travel eSIM countries and data plans...
                  </div>
                )}

                {liveEsimError && !isLoadingLiveEsim && (
                  <div
                    role="alert"
                    className="px-3.5 py-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <span className="font-medium leading-snug">{liveEsimError}</span>
                    <button
                      type="button"
                      onClick={() => setLiveEsimReloadTick((n) => n + 1)}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-white hover:bg-amber-100/70 border border-amber-300 text-xs font-bold text-amber-900 shrink-0 cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {filteredEsimDestinations.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center space-y-2">
                    <p className="text-xs font-semibold text-slate-700">
                      No country matched &ldquo;{esimSearch.trim()}&rdquo;
                    </p>
                    <button
                      type="button"
                      onClick={() => setEsimSearch('')}
                      className="text-xs font-bold text-[#7C3AED] hover:underline cursor-pointer"
                    >
                      Show all countries
                    </button>
                  </div>
                ) : (
                  <div className="max-h-[400px] overflow-y-auto space-y-2 pr-0.5">
                    {filteredEsimDestinations.map((dest) => {
                      const firstPlan = dest.plans[0];
                      const startingKobo =
                        firstPlan.priceKobo && firstPlan.priceKobo > 0
                          ? firstPlan.priceKobo
                          : computeTravelEsimCostKobo(firstPlan.usd, exchangeRateNgn, markupNgn);
                      return (
                        <button
                          key={dest.id}
                          type="button"
                          onClick={() => {
                            setEsimDestId(dest.id);
                            setEsimPlanIdx(0);
                            setError(null);
                          }}
                          className="w-full min-h-[50px] px-4 py-3 bg-white hover:bg-[#F5F3FF] border border-slate-200 hover:border-[#DDD6FE] rounded-2xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <span className="text-base leading-none shrink-0" aria-hidden="true">
                              {dest.flag}
                            </span>
                            <span className="text-sm font-bold text-slate-900 truncate">
                              {dest.name}
                            </span>
                          </span>
                          <span className="text-xs font-semibold font-mono text-slate-600 tabular-nums shrink-0">
                            from {formatNaira(startingKobo)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-2xl p-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-xl leading-none shrink-0" aria-hidden="true">
                      {selectedEsimDest.flag}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate">
                        {selectedEsimDest.name}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {selectedEsimDest.coverage} · {selectedEsimDest.network}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEsimDestId(null);
                      setError(null);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-[#DDD6FE] text-xs font-bold text-[#7C3AED] shrink-0 cursor-pointer"
                  >
                    Change Country
                  </button>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                    Device Type
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['iPhone / iPad', 'Android'] as const).map((device) => (
                      <button
                        key={device}
                        type="button"
                        onClick={() => setEsimDeviceType(device)}
                        className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                          esimDeviceType === device
                            ? 'border-[#7C3AED] bg-[#F5F3FF] text-[#6D28D9]'
                            : 'border-slate-200 bg-slate-50 text-slate-700'
                        }`}
                      >
                        {device}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                    Select Data Plan · {selectedEsimDest.network}
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {selectedEsimDest.plans.map((plan, idx) => {
                      const active = idx === esimPlanIdx;
                      const priceKobo =
                        plan.priceKobo && plan.priceKobo > 0
                          ? plan.priceKobo
                          : computeTravelEsimCostKobo(plan.usd, exchangeRateNgn, markupNgn);
                      return (
                        <button
                          key={plan.id}
                          type="button"
                          onClick={() => setEsimPlanIdx(idx)}
                          className={`p-3 rounded-2xl border text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-[#7C3AED] bg-[#F5F3FF]'
                              : 'border-slate-200 bg-slate-50 hover:border-[#DDD6FE]'
                          }`}
                        >
                          <div className="text-xs font-bold text-slate-900">{plan.label}</div>
                          <div className="text-xs font-mono font-bold text-[#7C3AED] tabular-nums mt-0.5">
                            {formatNaira(priceKobo)}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
              </>
            )}
          </>
        )}

        {activeService === 'travel-esim' && activeEsimGuide ? null : isComingSoonService ? (
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-center space-y-2.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800">
              <Clock className="w-3.5 h-3.5" />
              <span>
                {activeService === 'travel-esim' && isOwner
                  ? 'Travel eSIM Standby · Key Not Active on This Server'
                  : 'Coming Soon · Checkout Paused'}
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {activeService === 'travel-esim' && isOwner
                ? 'This running server revision does not have ESIM_ACCESS_KEY active yet. Add ESIM_ACCESS_KEY and ESIM_ACCESS_SECRET in your live deployment environment, redeploy, and run Test Connection in Admin Dashboard.'
                : `${activeMeta.title} will unlock automatically as soon as our live partner integration goes live.`}
            </p>
            <button
              type="button"
              onClick={onBackHome}
              className="w-full min-h-[46px] py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
            >
              Back to Live Services
            </button>
          </div>
        ) : (
          <>
            {/* Total Summary & Balance Check */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold text-slate-500">Total Payable</div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900">
                  {formatNaira(currentCostKobo)}
                </div>
                {pricingBreakdownNote && (
                  <div className="text-[11px] font-medium text-slate-500 mt-0.5">
                    {pricingBreakdownNote}
                  </div>
                )}
              </div>
              {!hasEnoughBalance && (
                <button
                  type="button"
                  onClick={onOpenFund}
                  className="min-h-[44px] px-3.5 py-2 bg-[#F5F3FF] text-[#6D28D9] border border-[#DDD6FE] rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Money</span>
                </button>
              )}
            </div>

            {isCurrentProviderDown ? (
              <div
                role="status"
                className="px-3.5 py-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs font-semibold text-amber-900"
              >
                {providerMaintenanceNotice}
              </div>
            ) : (
              !isCurrentProviderConfigured && (
                <div className="px-3.5 py-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs font-medium text-amber-800">
                  {activeService === 'airtime-bills'
                    ? 'Nigerian VTU airtime, data & bill payment checkout is temporarily paused while live service credentials are being activated. Your wallet will not be charged.'
                    : activeService === 'travel-esim'
                      ? 'Travel eSIM checkout is temporarily paused while live eSIM credentials are being activated. Your wallet will not be charged.'
                      : 'Digital top-up & gift card checkout is temporarily paused while live service credentials are being activated. Your wallet will not be charged.'}
                </div>
              )
            )}

            {activeService === 'travel-esim' && liveEsimError && !isLoadingLiveEsim && (
              <div
                role="alert"
                className="px-3.5 py-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <span className="font-medium leading-snug">{liveEsimError}</span>
                <button
                  type="button"
                  onClick={() => setLiveEsimReloadTick((n) => n + 1)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-white hover:bg-amber-100/70 border border-amber-300 text-xs font-bold text-amber-900 shrink-0 cursor-pointer"
                >
                  Retry Loading Plans
                </button>
              </div>
            )}

            {error && (
              <div className="px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-xl text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={
                isSubmitting ||
                isVerifyingAccount ||
                !isCurrentProviderConfigured ||
                isCurrentProviderDown ||
                (activeService === 'airtime-bills' && billMode === 'bills' && !verifiedCustomerName) ||
                (activeService === 'travel-esim' &&
                  (isLoadingLiveEsim || liveEsimPackages.length === 0))
              }
              className="w-full min-h-[48px] py-3 px-4 bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-bold rounded-2xl shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {isSubmitting
                  ? activeService === 'travel-esim'
                    ? 'Issuing Travel eSIM...'
                    : 'Processing order...'
                  : isVerifyingAccount
                    ? 'Verifying account name...'
                    : activeService === 'airtime-bills' && billMode === 'bills' && !verifiedCustomerName
                      ? 'Verify Account to Pay'
                      : isCurrentProviderDown
                        ? 'Temporarily Under Maintenance'
                        : !isCurrentProviderConfigured
                          ? activeService === 'travel-esim'
                            ? 'Travel eSIM Standby'
                            : 'Service Gateway Standby'
                          : activeService === 'travel-esim' && isLoadingLiveEsim
                            ? 'Loading live eSIM plans...'
                            : activeService === 'travel-esim' && liveEsimPackages.length === 0
                              ? 'Live eSIM Plans Unavailable'
                              : `Pay ${formatNaira(currentCostKobo)}`}
              </span>
            </button>
          </>
        )}
      </form>

      {/* Saved Receipts / Issued Cards & Codes for this service */}
      {filteredReceipts.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-[#7C3AED]" />
            <h2 className="text-sm font-bold text-slate-900 font-display">
              Recent {activeMeta.title} Orders
            </h2>
          </div>

          <div className="space-y-2.5">
            {filteredReceipts.slice(0, 6).map((item) => {
              const isCardRevealed = !!revealedCards[item.id];
              return (
                <div
                  key={item.id}
                  className="bg-white border border-slate-100 rounded-2xl p-3.5 shadow-sm space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">{item.title}</div>
                      <div className="text-[11px] text-slate-500 truncate">{item.targetLabel}</div>
                    </div>
                    <div className="text-xs font-mono font-bold text-slate-900 tabular-nums shrink-0">
                      {formatNaira(item.costCents)}
                    </div>
                  </div>

                  {item.electricityDetails?.token ? (
                    <div className="bg-purple-50 border border-purple-200 rounded-xl px-3 py-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#6D28D9] inline-flex items-center gap-1">
                          <Zap className="w-3 h-3" />
                          <span>Prepaid Token</span>
                        </span>
                        {item.electricityDetails.units && (
                          <span className="text-[10px] font-mono font-bold text-emerald-700">
                            {item.electricityDetails.units} Units
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-extrabold tracking-wider text-[#1E1B4B] break-all">
                          {formatMeterTokenDisplay(item.electricityDetails.token)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyText(
                              item.id,
                              item.electricityDetails?.token || '',
                              'Prepaid Token'
                            )
                          }
                          className="text-xs font-bold text-[#6D28D9] hover:text-purple-900 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    item.secretValue && (
                      <div className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-slate-800 truncate">
                          {item.secretValue}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyText(
                              item.id,
                              item.secretValue || '',
                              item.secretLabel || 'Code'
                            )
                          }
                          className="text-xs font-bold text-[#7C3AED] hover:text-[#6D28D9] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </button>
                      </div>
                    )
                  )}

                  {item.cardDetails && (
                    <div className="bg-slate-900 text-white rounded-xl p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-bold tabular-nums">
                          {isCardRevealed
                            ? item.cardDetails.number
                            : `•••• •••• •••• ${item.cardDetails.number.slice(-4)}`}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedCards((prev) => ({
                              ...prev,
                              [item.id]: !prev[item.id],
                            }))
                          }
                          aria-label={isCardRevealed ? 'Hide card details' : 'Show card details'}
                          className="p-1 text-slate-300 hover:text-white cursor-pointer"
                        >
                          {isCardRevealed ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                      {isCardRevealed && (
                        <div className="flex items-center justify-between text-[11px] font-mono text-slate-300">
                          <span>EXP {item.cardDetails.expiry}</span>
                          <span>CVV {item.cardDetails.cvv}</span>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyText(
                                `hist-${item.id}`,
                                item.cardDetails?.number.replace(/\s+/g, '') || '',
                                'Card number'
                              )
                            }
                            className="text-purple-300 font-sans font-bold cursor-pointer"
                          >
                            Copy
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                  <div className="flex items-center justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => setActiveReceiptModal(item)}
                      className="text-[11px] font-bold text-[#7C3AED] hover:text-[#6D28D9] cursor-pointer"
                    >
                      View Receipt
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {activeReceiptModal && (() => {
        const extraRows: UnifiedTransactionReceiptData['extraRows'] = [];
        if (activeReceiptModal.targetLabel) {
          extraRows.push({
            label: activeReceiptModal.electricityDetails ? 'Meter / Account' : 'Recipient',
            value: activeReceiptModal.targetLabel,
            copyValue: activeReceiptModal.targetLabel,
            copyToast: 'Details copied',
          });
        }
        if (activeReceiptModal.electricityDetails?.token) {
          extraRows.push({
            label: 'Meter Token',
            value: formatMeterTokenDisplay(activeReceiptModal.electricityDetails.token),
            copyValue: activeReceiptModal.electricityDetails.token,
            copyToast: 'Prepaid token copied',
            highlight: true,
          });
        } else if (activeReceiptModal.secretValue) {
          extraRows.push({
            label: activeReceiptModal.secretLabel || 'Reference Code',
            value: activeReceiptModal.secretValue,
            copyValue: activeReceiptModal.secretValue,
            copyToast: `${activeReceiptModal.secretLabel || 'Code'} copied`,
            highlight: true,
          });
        }
        if (activeReceiptModal.electricityDetails?.units) {
          extraRows.push({
            label: 'Units',
            value: `${activeReceiptModal.electricityDetails.units} kWh`,
          });
        }
        const txType =
          activeReceiptModal.kind === 'airtime-bills'
            ? activeReceiptModal.electricityDetails
              ? 'Electricity Bill'
              : activeReceiptModal.title.toLowerCase().includes('data')
                ? 'Mobile Data'
                : activeReceiptModal.title.toLowerCase().includes('bet')
                  ? 'Betting Top-Up'
                  : activeReceiptModal.title.toLowerCase().includes('dstv') ||
                      activeReceiptModal.title.toLowerCase().includes('gotv') ||
                      activeReceiptModal.title.toLowerCase().includes('startimes')
                    ? 'Cable TV Subscription'
                    : 'Airtime'
            : activeMeta.title;

        const unified: UnifiedTransactionReceiptData = {
          id: activeReceiptModal.id,
          brandKey: `${activeReceiptModal.title} ${activeReceiptModal.subtitle}`,
          brandTitle: activeReceiptModal.title,
          amountKobo: activeReceiptModal.costCents,
          status: 'successful',
          statusLabel: 'Successful',
          transactionType: txType,
          paymentMethod: 'Twele Wallet',
          transactionNo:
            activeReceiptModal.electricityDetails?.providerRef || activeReceiptModal.id,
          createdAt: activeReceiptModal.createdAt,
          extraRows,
        };

        return (
          <TransactionDetailsReceipt
            receipt={unified}
            onClose={() => setActiveReceiptModal(null)}
            onCopyToast={onCopyToast}
            onReportIssue={onReportIssue}
          />
        );
      })()}
    </div>
  );
}
