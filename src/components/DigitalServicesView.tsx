import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  Gamepad2,
  Gift,
  Globe,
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
import { formatNaira } from '../lib/catalog';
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
  ESIM_BEGINNER_TIPS,
  TRAVEL_ESIM_DESTINATIONS,
  buildTravelEsimActivation,
  computeTravelEsimCostKobo,
  filterTravelEsimDestinations,
} from '../lib/travelEsim';
import type { UserProfile } from '../types';

export type DigitalServiceKind =
  | 'airtime-bills'
  | 'virtual-card'
  | 'game-topup'
  | 'gift-card'
  | 'travel-esim';

interface DigitalServicesViewProps {
  initialService: DigitalServiceKind;
  userProfile: UserProfile;
  exchangeRateNgn: number;
  markupNgn: number;
  onDeductWallet: (costCents: number) => Promise<void>;
  onOpenFund: () => void;
  onBackHome: () => void;
  onCopyToast: (msg: string) => void;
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
  };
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

const BILL_PROVIDERS = [
  { id: 'dstv', name: 'DSTV', category: 'Cable TV', placeholder: 'Enter 10-digit Smartcard / IUC', presets: [3600, 7900, 15700, 29500] },
  { id: 'gotv', name: 'GOtv', category: 'Cable TV', placeholder: 'Enter 10-digit IUC Number', presets: [2400, 4850, 7600, 12500] },
  { id: 'startimes', name: 'Startimes', category: 'Cable TV', placeholder: 'Enter Smartcard Number', presets: [1900, 3800, 6200, 9500] },
  { id: 'ekedc', name: 'EKEDC Prepaid', category: 'Electricity', placeholder: 'Enter 11-digit Meter Number', presets: [2000, 5000, 10000, 20000] },
  { id: 'ikedc', name: 'IKEDC Prepaid', category: 'Electricity', placeholder: 'Enter 11-digit Meter Number', presets: [2000, 5000, 10000, 20000] },
  { id: 'aedc', name: 'AEDC Prepaid', category: 'Electricity', placeholder: 'Enter 11-digit Meter Number', presets: [2000, 5000, 10000, 20000] },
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

function randomDigits(len: number): string {
  let out = '';
  for (let i = 0; i < len; i += 1) {
    out += String(Math.floor(Math.random() * 10));
  }
  return out;
}

function randomCodeBlock(len: number): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < len; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function formatMeterToken(): string {
  return [randomDigits(4), randomDigits(4), randomDigits(4), randomDigits(4), randomDigits(4)].join('-');
}

function generateVirtualCardNumber(isMastercard: boolean): string {
  const bin = isMastercard ? '5399' : '4532';
  return `${bin} ${randomDigits(4)} ${randomDigits(4)} ${randomDigits(4)}`;
}

export function DigitalServicesView({
  initialService,
  userProfile,
  exchangeRateNgn,
  markupNgn,
  onDeductWallet,
  onOpenFund,
  onBackHome,
  onCopyToast,
}: DigitalServicesViewProps) {
  const [activeService, setActiveService] = useState<DigitalServiceKind>(initialService);

  useEffect(() => {
    setActiveService(initialService);
    setError(null);
    setLatestReceipt(null);
    if (initialService === 'travel-esim') {
      setEsimDestId(null);
      setEsimSearch('');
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
  const [billMode, setBillMode] = useState<'airtime' | 'data' | 'bills' | 'betting'>('airtime');
  const [telco, setTelco] = useState('MTN');
  const [phoneInput, setPhoneInput] = useState('');
  const [airtimeNgn, setAirtimeNgn] = useState<number>(1000);
  const [selectedBundleId, setSelectedBundleId] = useState(DATA_BUNDLES[2].id);
  const [billProviderId, setBillProviderId] = useState(BILL_PROVIDERS[0].id);
  const [billAccountNumber, setBillAccountNumber] = useState('');
  const [billAmountNgn, setBillAmountNgn] = useState<number>(BILL_PROVIDERS[0].presets[1]);
  const [bettingProviderId, setBettingProviderId] = useState(BETTING_PROVIDERS[0].id);
  const [bettingCustomerId, setBettingCustomerId] = useState('');
  const [bettingAmountNgn, setBettingAmountNgn] = useState<number>(1000);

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

  // Travel eSIM state
  const [esimDestId, setEsimDestId] = useState<string | null>(null);
  const [esimSearch, setEsimSearch] = useState('');
  const [isEsimTipsOpen, setIsEsimTipsOpen] = useState(false);
  const [esimPlanIdx, setEsimPlanIdx] = useState<number>(0);
  const [esimDeviceType, setEsimDeviceType] = useState<'iPhone / iPad' | 'Android'>('iPhone / iPad');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latestReceipt, setLatestReceipt] = useState<DigitalPurchaseReceipt | null>(null);
  const [revealedCards, setRevealedCards] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const selectedBundle = DATA_BUNDLES.find((b) => b.id === selectedBundleId) || DATA_BUNDLES[0];
  const selectedBillProvider =
    BILL_PROVIDERS.find((p) => p.id === billProviderId) || BILL_PROVIDERS[0];
  const selectedBettingProvider = getBettingProvider(bettingProviderId);
  const selectedCardProduct =
    CARD_PRODUCTS.find((c) => c.id === cardProductId) || CARD_PRODUCTS[0];
  const selectedGame = GAME_TITLES.find((g) => g.id === selectedGameId) || GAME_TITLES[0];
  const selectedGamePackage = selectedGame.packages[gamePkgIdx] || selectedGame.packages[0];
  const selectedGiftBrand =
    GIFT_CARD_BRANDS.find((b) => b.id === giftBrandId) || GIFT_CARD_BRANDS[0];
  const selectedGiftRegion =
    GIFT_REGIONS.find((r) => r.id === giftRegion) || GIFT_REGIONS[0];
  const filteredEsimDestinations = filterTravelEsimDestinations(
    TRAVEL_ESIM_DESTINATIONS,
    esimSearch
  );
  const selectedEsimDest = esimDestId
    ? TRAVEL_ESIM_DESTINATIONS.find((d) => d.id === esimDestId) || null
    : null;
  const selectedEsimPlan = selectedEsimDest
    ? selectedEsimDest.plans[esimPlanIdx] || selectedEsimDest.plans[0]
    : null;

  const computeUsdToKobo = (usd: number) => {
    const rate = selectedGiftRegion.id === 'UK' && activeService === 'gift-card'
      ? Math.round(exchangeRateNgn * 1.24)
      : exchangeRateNgn;
    const ngn = Math.round(usd * rate + markupNgn);
    return ngn * 100;
  };

  let currentCostKobo = 0;
  if (activeService === 'airtime-bills') {
    if (billMode === 'airtime') {
      currentCostKobo = Math.max(0, Math.round(airtimeNgn || 0)) * 100;
    } else if (billMode === 'data') {
      currentCostKobo = selectedBundle.priceNgn * 100;
    } else if (billMode === 'betting') {
      currentCostKobo = computeBettingCostKobo(bettingAmountNgn);
    } else {
      currentCostKobo = Math.max(0, Math.round(billAmountNgn || 0)) * 100;
    }
  } else if (activeService === 'virtual-card') {
    const totalUsd = Math.max(1, cardUsdAmount || 0) + selectedCardProduct.feeUsd;
    currentCostKobo = Math.round(totalUsd * exchangeRateNgn + markupNgn) * 100;
  } else if (activeService === 'game-topup') {
    currentCostKobo = Math.round(selectedGamePackage.usd * exchangeRateNgn + markupNgn) * 100;
  } else if (activeService === 'gift-card') {
    currentCostKobo = computeUsdToKobo(giftAmountValue);
  } else if (activeService === 'travel-esim' && selectedEsimPlan) {
    currentCostKobo = computeTravelEsimCostKobo(
      selectedEsimPlan.usd,
      exchangeRateNgn,
      markupNgn
    );
  }

  const hasEnoughBalance = userProfile.balanceCents >= currentCostKobo && currentCostKobo > 0;

  const handleCopyText = (id: string, value: string, label: string) => {
    navigator.clipboard.writeText(value);
    setCopiedId(id);
    onCopyToast(`${label} copied`);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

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
        if (billAmountNgn < 500 || billAmountNgn > 200000) {
          setError('Bill amount must be between ₦500 and ₦200,000.');
          return;
        }
      }
    } else if (activeService === 'virtual-card') {
      if (!cardHolderName.trim()) {
        setError('Enter the cardholder name.');
        return;
      }
      if (cardUsdAmount < 5 || cardUsdAmount > 500) {
        setError('Card funding amount must be between $5 and $500.');
        return;
      }
    } else if (activeService === 'game-topup') {
      if (gamePlayerId.trim().length < 3) {
        setError(`Enter your ${selectedGame.idLabel}.`);
        return;
      }
    } else if (activeService === 'travel-esim') {
      if (!selectedEsimDest || !selectedEsimPlan) {
        setError('Tap a country to choose your Travel eSIM plan.');
        return;
      }
    }

    if (!hasEnoughBalance) {
      setError('Insufficient wallet balance. Tap Add Money to top up.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onDeductWallet(currentCostKobo);

      const nowIso = new Date().toISOString();
      const id = `dig_${Date.now().toString(36)}_${randomCodeBlock(4)}`;
      let newReceipt: DigitalPurchaseReceipt;

      if (activeService === 'airtime-bills') {
        if (billMode === 'airtime') {
          newReceipt = {
            id,
            kind: 'airtime-bills',
            title: `${telco} Airtime · ${formatNaira(currentCostKobo)}`,
            subtitle: 'Instant mobile recharge delivered',
            targetLabel: phoneInput.trim(),
            costCents: currentCostKobo,
            createdAt: nowIso,
            secretLabel: 'Recharge Reference',
            secretValue: `AIR-${randomCodeBlock(8)}`,
          };
        } else if (billMode === 'data') {
          newReceipt = {
            id,
            kind: 'airtime-bills',
            title: `${telco} Data · ${selectedBundle.label}`,
            subtitle: 'Mobile data bundle activated',
            targetLabel: phoneInput.trim(),
            costCents: currentCostKobo,
            createdAt: nowIso,
            secretLabel: 'Bundle Reference',
            secretValue: `DAT-${randomCodeBlock(8)}`,
          };
        } else if (billMode === 'betting') {
          newReceipt = {
            id,
            kind: 'airtime-bills',
            title: `${selectedBettingProvider.name} · ${formatNaira(currentCostKobo)}`,
            subtitle: 'Betting wallet funded instantly',
            targetLabel: `User ID: ${bettingCustomerId.trim()}`,
            costCents: currentCostKobo,
            createdAt: nowIso,
            secretLabel: 'Betting Reference',
            secretValue: `BET-${randomCodeBlock(8)}`,
          };
        } else {
          const isPower = selectedBillProvider.category === 'Electricity';
          newReceipt = {
            id,
            kind: 'airtime-bills',
            title: `${selectedBillProvider.name} · ${formatNaira(currentCostKobo)}`,
            subtitle: isPower ? 'Electricity token generated' : 'Cable TV subscription renewed',
            targetLabel: billAccountNumber.trim(),
            costCents: currentCostKobo,
            createdAt: nowIso,
            secretLabel: isPower ? 'Meter Token' : 'Renewal Receipt',
            secretValue: isPower ? formatMeterToken() : `TV-${randomCodeBlock(10)}`,
          };
        }
      } else if (activeService === 'virtual-card') {
        const isMc = selectedCardProduct.id === 'mc-usd' || selectedCardProduct.id === 'meta-ads';
        const cardNumber = generateVirtualCardNumber(isMc);
        const expMonth = String(Math.floor(1 + Math.random() * 12)).padStart(2, '0');
        const expYear = String((new Date().getFullYear() + 3) % 100);
        const cvv = randomDigits(3);

        newReceipt = {
          id,
          kind: 'virtual-card',
          title: `${selectedCardProduct.name} ($${cardUsdAmount})`,
          subtitle: selectedCardProduct.badge,
          targetLabel: cardHolderName.trim(),
          costCents: currentCostKobo,
          createdAt: nowIso,
          cardDetails: {
            brand: selectedCardProduct.name,
            holder: cardHolderName.trim().toUpperCase(),
            number: cardNumber,
            expiry: `${expMonth}/${expYear}`,
            cvv,
            usdValue: cardUsdAmount,
          },
        };
        setRevealedCards((prev) => ({ ...prev, [id]: true }));
      } else if (activeService === 'game-topup') {
        newReceipt = {
          id,
          kind: 'game-topup',
          title: `${selectedGame.name} · ${selectedGamePackage.label}`,
          subtitle: 'Instant game credit delivered',
          targetLabel: `${selectedGame.idLabel}: ${gamePlayerId.trim()}`,
          costCents: currentCostKobo,
          createdAt: nowIso,
          secretLabel: 'Order PIN / Ref',
          secretValue: `GAME-${randomCodeBlock(4)}-${randomCodeBlock(6)}`,
        };
      } else if (activeService === 'gift-card') {
        const code = `${selectedGiftBrand.prefix}-${randomCodeBlock(4)}-${randomCodeBlock(4)}-${randomCodeBlock(4)}`;
        newReceipt = {
          id,
          kind: 'gift-card',
          title: `${selectedGiftBrand.name} ${selectedGiftRegion.symbol}${giftAmountValue} Gift Card`,
          subtitle: `${selectedGiftRegion.label} · Instant Redeem Code`,
          targetLabel: `${selectedGiftBrand.name} Digital Voucher`,
          costCents: currentCostKobo,
          createdAt: nowIso,
          secretLabel: 'Gift Card Code',
          secretValue: code,
        };
      } else {
        if (!selectedEsimDest || !selectedEsimPlan) return;
        const esim = buildTravelEsimActivation(
          selectedEsimDest.id,
          randomCodeBlock(8),
          randomDigits(11)
        );
        newReceipt = {
          id,
          kind: 'travel-esim',
          title: `${selectedEsimDest.name} eSIM · ${selectedEsimPlan.label}`,
          subtitle: `${selectedEsimDest.network} · ${esimDeviceType}`,
          targetLabel: `${selectedEsimDest.coverage} · ICCID ${esim.iccid}`,
          costCents: currentCostKobo,
          createdAt: nowIso,
          secretLabel: 'LPA Activation Code',
          secretValue: esim.lpaString,
          esimDetails: {
            destination: selectedEsimDest.name,
            planLabel: selectedEsimPlan.label,
            network: selectedEsimDest.network,
            deviceType: esimDeviceType,
            iccid: esim.iccid,
            smdpAddress: esim.smdpAddress,
            activationCode: esim.activationCode,
            lpaString: esim.lpaString,
          },
        };
      }

      setLatestReceipt(newReceipt);
      setReceipts((prev) => [newReceipt, ...prev]);
      onCopyToast(`${newReceipt.title} completed`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete purchase.');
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
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-slate-900 font-display">{activeMeta.title}</h1>
          <p className="text-xs text-slate-500 mt-0.5">{activeMeta.subtitle}</p>
        </div>
      </div>

      {/* Latest Purchase Success Banner */}
      {latestReceipt && latestReceipt.kind === activeService && (
        <section className="bg-emerald-50 border border-emerald-200 rounded-3xl p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-emerald-950">{latestReceipt.title}</div>
              <div className="text-xs text-emerald-800">{latestReceipt.subtitle}</div>
              <div className="text-[11px] font-mono text-emerald-700 mt-0.5 truncate">
                {latestReceipt.targetLabel}
              </div>
            </div>
          </div>

          {latestReceipt.secretValue && (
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
                className="min-h-[44px] px-3 bg-[#E11D74] hover:bg-pink-700 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                {copiedId === `latest-${latestReceipt.id}` ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>Copy</span>
              </button>
            </div>
          )}

          {latestReceipt.cardDetails && (
            <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-pink-300">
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
            <div className="bg-white border border-emerald-200 rounded-2xl p-3.5 space-y-2 text-xs text-slate-700">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    SM-DP+ Address
                  </span>
                  <span className="font-mono font-semibold text-slate-900 break-all">
                    {latestReceipt.esimDetails.smdpAddress}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Activation Code
                  </span>
                  <span className="font-mono font-semibold text-slate-900 break-all">
                    {latestReceipt.esimDetails.activationCode}
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Install on {latestReceipt.esimDetails.deviceType}: open Settings → Cellular / SIMs →
                Add eSIM → Enter Details Manually, and paste the SM-DP+ Address and Activation Code.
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
                      active ? 'bg-white text-[#E11D74] shadow-xs' : 'text-slate-600'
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
                              ? 'border-[#E11D74] bg-pink-50 text-[#E11D74]'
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
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base text-slate-900 font-mono focus:outline-none focus:border-[#E11D74]"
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
                              ? 'bg-[#E11D74] text-white border-[#E11D74]'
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
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base text-slate-900 font-mono focus:outline-none focus:border-[#E11D74]"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                      Select Data Plan
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {DATA_BUNDLES.map((bundle) => {
                        const active = bundle.id === selectedBundleId;
                        return (
                          <button
                            key={bundle.id}
                            type="button"
                            onClick={() => setSelectedBundleId(bundle.id)}
                            className={`p-3 rounded-2xl border text-left transition-colors cursor-pointer ${
                              active
                                ? 'border-[#E11D74] bg-pink-50'
                                : 'border-slate-200 bg-slate-50 hover:border-pink-200'
                            }`}
                          >
                            <div className="text-xs font-bold text-slate-900">{bundle.label}</div>
                            <div className="text-xs font-mono font-bold text-[#E11D74] tabular-nums mt-0.5">
                              ₦{bundle.priceNgn.toLocaleString('en-NG')}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}

            {billMode === 'bills' && (
              <>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                    Select Biller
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
                            setBillAmountNgn(prov.presets[1]);
                          }}
                          className={`min-h-[44px] p-2.5 rounded-xl border text-left cursor-pointer ${
                            active
                              ? 'border-[#E11D74] bg-pink-50 text-[#E11D74]'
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

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                    {selectedBillProvider.category === 'Electricity'
                      ? 'Prepaid Meter Number'
                      : 'Smartcard / IUC Number'}
                  </label>
                  <input
                    type="text"
                    value={billAccountNumber}
                    onChange={(e) => setBillAccountNumber(e.target.value)}
                    placeholder={selectedBillProvider.placeholder}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base text-slate-900 font-mono focus:outline-none focus:border-[#E11D74]"
                  />
                </div>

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
                            ? 'bg-[#E11D74] text-white border-[#E11D74]'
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
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base text-slate-900 font-mono focus:outline-none focus:border-[#E11D74]"
                  />
                </div>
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
                              ? 'border-[#E11D74] bg-pink-50 text-[#E11D74]'
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-pink-200'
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
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base text-slate-900 font-mono focus:outline-none focus:border-[#E11D74]"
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
                            ? 'bg-[#E11D74] text-white border-[#E11D74]'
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
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base text-slate-900 font-mono focus:outline-none focus:border-[#E11D74]"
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
                          ? 'border-[#E11D74] bg-pink-50'
                          : 'border-slate-200 bg-slate-50 hover:border-pink-200'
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
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base text-slate-900 focus:outline-none focus:border-[#E11D74]"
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
                        ? 'bg-[#E11D74] text-white border-[#E11D74]'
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
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base text-slate-900 font-mono focus:outline-none focus:border-[#E11D74]"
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
                          ? 'border-[#E11D74] bg-pink-50'
                          : 'border-slate-200 bg-slate-50 hover:border-pink-200'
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
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base text-slate-900 font-mono focus:outline-none focus:border-[#E11D74]"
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
                          ? 'border-[#E11D74] bg-pink-50'
                          : 'border-slate-200 bg-slate-50 hover:border-pink-200'
                      }`}
                    >
                      <div className="text-xs font-bold text-slate-900">{pkg.label}</div>
                      <div className="text-xs font-mono font-bold text-[#E11D74] tabular-nums mt-0.5">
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
                          ? 'border-[#E11D74] bg-pink-50 text-[#E11D74]'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-pink-200'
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
                        ? 'border-[#E11D74] bg-pink-50 text-[#E11D74]'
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
                          ? 'border-[#E11D74] bg-pink-50'
                          : 'border-slate-200 bg-slate-50 hover:border-pink-200'
                      }`}
                    >
                      <div className="text-sm font-bold font-mono text-slate-900 tabular-nums">
                        {selectedGiftRegion.symbol}
                        {val}
                      </div>
                      <div className="text-[11px] font-mono font-semibold text-[#E11D74] tabular-nums mt-0.5">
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
            {/* Beginner eSIM Tips Accordion */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl overflow-hidden">
              <button
                type="button"
                aria-expanded={isEsimTipsOpen}
                onClick={() => setIsEsimTipsOpen((prev) => !prev)}
                className="w-full min-h-[46px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-100/70 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <Smartphone className="w-4 h-4 text-[#0891B2] shrink-0" />
                  <span>New to eSIM? Read this first</span>
                </span>
                {isEsimTipsOpen ? (
                  <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                )}
              </button>

              {isEsimTipsOpen && (
                <div className="px-3.5 pb-3.5 pt-1 space-y-2 border-t border-slate-200 bg-white">
                  {ESIM_BEGINNER_TIPS.map((tip) => (
                    <div
                      key={tip.title}
                      className="rounded-xl bg-slate-50 border border-slate-100 p-2.5 space-y-0.5"
                    >
                      <div className="text-xs font-bold text-slate-900">{tip.title}</div>
                      <p className="text-[11px] text-slate-600 leading-relaxed">{tip.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {!selectedEsimDest ? (
              <div className="space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={esimSearch}
                    onChange={(e) => setEsimSearch(e.target.value)}
                    placeholder="Search a country — United States, Nigeria..."
                    aria-label="Search a country for Travel eSIM"
                    className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#E11D74]"
                  />
                </div>

                {filteredEsimDestinations.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center space-y-2">
                    <p className="text-xs font-semibold text-slate-700">
                      No country matched &ldquo;{esimSearch.trim()}&rdquo;
                    </p>
                    <button
                      type="button"
                      onClick={() => setEsimSearch('')}
                      className="text-xs font-bold text-[#E11D74] hover:underline cursor-pointer"
                    >
                      Show all countries
                    </button>
                  </div>
                ) : (
                  <div className="max-h-[400px] overflow-y-auto space-y-2 pr-0.5">
                    {filteredEsimDestinations.map((dest) => {
                      const startingKobo = computeTravelEsimCostKobo(
                        dest.plans[0].usd,
                        exchangeRateNgn,
                        markupNgn
                      );
                      return (
                        <button
                          key={dest.id}
                          type="button"
                          onClick={() => {
                            setEsimDestId(dest.id);
                            setEsimPlanIdx(0);
                            setError(null);
                          }}
                          className="w-full min-h-[50px] px-4 py-3 bg-white hover:bg-pink-50/40 border border-slate-200 hover:border-pink-200 rounded-2xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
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
                    className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-pink-200 text-xs font-bold text-[#E11D74] shrink-0 cursor-pointer"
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
                            ? 'border-[#E11D74] bg-pink-50 text-[#E11D74]'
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
                      const priceKobo = computeTravelEsimCostKobo(
                        plan.usd,
                        exchangeRateNgn,
                        markupNgn
                      );
                      return (
                        <button
                          key={plan.id}
                          type="button"
                          onClick={() => setEsimPlanIdx(idx)}
                          className={`p-3 rounded-2xl border text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-[#E11D74] bg-pink-50'
                              : 'border-slate-200 bg-slate-50 hover:border-pink-200'
                          }`}
                        >
                          <div className="text-xs font-bold text-slate-900">{plan.label}</div>
                          <div className="text-xs font-mono font-bold text-[#E11D74] tabular-nums mt-0.5">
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

        {(activeService !== 'travel-esim' || Boolean(selectedEsimDest)) && (
          <>
            {/* Total Summary & Balance Check */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold text-slate-500">Total Payable</div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900">
                  {formatNaira(currentCostKobo)}
                </div>
              </div>
              {!hasEnoughBalance && (
                <button
                  type="button"
                  onClick={onOpenFund}
                  className="min-h-[44px] px-3.5 py-2 bg-[#FDF2F8] text-[#E11D74] border border-pink-200 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Money</span>
                </button>
              )}
            </div>

            {error && (
              <div className="px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-xl text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full min-h-[48px] py-3 px-4 bg-[#E11D74] hover:bg-pink-700 disabled:opacity-60 text-white text-sm font-bold rounded-2xl shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {isSubmitting
                  ? 'Processing...'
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

                  {item.secretValue && (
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
                        className="text-xs font-bold text-[#E11D74] hover:text-pink-700 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </button>
                    </div>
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
                            className="text-pink-300 font-sans font-bold cursor-pointer"
                          >
                            Copy
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
