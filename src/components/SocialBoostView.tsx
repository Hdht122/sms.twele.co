import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Hash,
  Link2,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { auth } from '../firebase';
import { formatNaira } from '../lib/catalog';
import type { PublicSocialServiceItem, SocialPlatformId, UserProfile } from '../types';

interface SocialBoostViewProps {
  userProfile: UserProfile;
  exchangeRateNgn?: number;
  socialMarkupPercent?: number;
  onOpenFund: () => void;
  onBackHome: () => void;
  onCopyToast: (msg: string) => void;
  onOrderCompleted: () => void;
  onBalanceUpdated: (newBalanceKobo: number) => void;
  onGoHistory: () => void;
}

interface PlatformMeta {
  id: SocialPlatformId;
  label: string;
  shortLabel: string;
  placeholder: string;
  helper: string;
  accentBg: string;
  accentText: string;
  activeRing: string;
}

const PLATFORMS: PlatformMeta[] = [
  {
    id: 'instagram',
    label: 'Instagram',
    shortLabel: 'Instagram',
    placeholder: 'https://instagram.com/yourusername',
    helper: 'Public Instagram profile, post, or Reel link',
    accentBg: 'bg-gradient-to-br from-pink-500 via-rose-500 to-amber-500',
    accentText: 'text-rose-600',
    activeRing: 'border-rose-400 bg-rose-50/70 shadow-sm',
  },
  {
    id: 'tiktok',
    label: 'TikTok',
    shortLabel: 'TikTok',
    placeholder: 'https://vt.tiktok.com/... or https://tiktok.com/@you',
    helper: 'Public TikTok profile or video link',
    accentBg: 'bg-slate-900',
    accentText: 'text-slate-900',
    activeRing: 'border-slate-800 bg-slate-100/80 shadow-sm',
  },
  {
    id: 'youtube',
    label: 'YouTube',
    shortLabel: 'YouTube',
    placeholder: 'https://youtube.com/@yourchannel or video URL',
    helper: 'Public YouTube channel, video, or Shorts link',
    accentBg: 'bg-red-600',
    accentText: 'text-red-600',
    activeRing: 'border-red-400 bg-red-50/70 shadow-sm',
  },
  {
    id: 'telegram',
    label: 'Telegram',
    shortLabel: 'Telegram',
    placeholder: 'https://t.me/yourchannel',
    helper: 'Public Telegram channel, group, or post link',
    accentBg: 'bg-sky-500',
    accentText: 'text-sky-600',
    activeRing: 'border-sky-400 bg-sky-50/70 shadow-sm',
  },
  {
    id: 'facebook',
    label: 'Facebook',
    shortLabel: 'Facebook',
    placeholder: 'https://facebook.com/yourpage',
    helper: 'Public Facebook page, profile, or post link',
    accentBg: 'bg-blue-600',
    accentText: 'text-blue-600',
    activeRing: 'border-blue-400 bg-blue-50/70 shadow-sm',
  },
  {
    id: 'x',
    label: 'X (Twitter)',
    shortLabel: 'X (Twitter)',
    placeholder: 'https://x.com/yourusername',
    helper: 'Public X profile or post link',
    accentBg: 'bg-zinc-900',
    accentText: 'text-zinc-900',
    activeRing: 'border-zinc-700 bg-zinc-100/80 shadow-sm',
  },
];

function PlatformBrandIcon({ platform, className = 'w-4 h-4' }: { platform: SocialPlatformId; className?: string }) {
  switch (platform) {
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V8.94a6.33 6.33 0 0 0-.79-.05A6.34 6.34 0 0 0 3.15 15.2a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.81a8.28 8.28 0 0 0 4.77 1.52V6.89a4.85 4.85 0 0 1-1.01-.2z" />
        </svg>
      );
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M23.5 6.2a3.01 3.01 0 0 0-2.12-2.13C19.5 3.55 12 3.55 12 3.55s-7.5 0-9.38.52A3.01 3.01 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3.01 3.01 0 0 0 2.12 2.13c1.88.52 9.38.52 9.38.52s7.5 0 9.38-.52a3.01 3.01 0 0 0 2.12-2.13A31.4 31.4 0 0 0 24 12a31.4 31.4 0 0 0-.5-5.8zM9.6 15.6V8.4l6.2 3.6-6.2 3.6z" />
        </svg>
      );
    case 'telegram':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M21.93 3.43a1.38 1.38 0 0 0-1.46-.22L2.63 10.1a1.3 1.3 0 0 0 .06 2.44l4.46 1.46 1.72 5.4c.17.53.83.72 1.24.35l2.53-2.29 4.54 3.35a1.34 1.34 0 0 0 2.11-.8l2.9-15.27a1.36 1.36 0 0 0-.26-1.31zM9.75 16.57l-.34 2.42-1.15-3.7 9.9-6.52-8.41 7.8z" />
        </svg>
      );
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M22 12a10 10 0 1 0-11.56 9.88v-6.99H7.9V12h2.54V9.8c0-2.51 1.49-3.89 3.78-3.89 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56V12h2.78l-.44 2.89h-2.34v6.99A10 10 0 0 0 22 12z" />
        </svg>
      );
    case 'x':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      );
  }
}

interface PlacedOrderSummary {
  orderId: string;
  title: string;
  platform: SocialPlatformId;
  serviceName: string;
  targetLink: string;
  quantity: number;
  retailPriceNgn: number;
  costKobo: number;
  status: string;
  createdAt: string;
}

const MIN_ORDER_RETAIL_NGN = 100;

function computeRetailNgn(retailNgnPer1000: number, quantity: number): number {
  if (!Number.isFinite(quantity) || quantity <= 0) return 0;
  return Math.max(MIN_ORDER_RETAIL_NGN, Math.ceil((retailNgnPer1000 * quantity) / 1000));
}

export function SocialBoostView({
  userProfile,
  exchangeRateNgn,
  socialMarkupPercent,
  onOpenFund,
  onBackHome,
  onCopyToast,
  onOrderCompleted,
  onBalanceUpdated,
  onGoHistory,
}: SocialBoostViewProps) {
  const [services, setServices] = useState<PublicSocialServiceItem[]>([]);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [selectedPlatform, setSelectedPlatform] = useState<SocialPlatformId>('instagram');
  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [targetLink, setTargetLink] = useState('');
  const [quantityInput, setQuantityInput] = useState('1000');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [placedOrder, setPlacedOrder] = useState<PlacedOrderSummary | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);

  const loadCatalog = useCallback(async () => {
    setIsLoadingCatalog(true);
    setCatalogError(null);
    try {
      const res = await fetch('/api/social/services', { cache: 'no-store' });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        services?: PublicSocialServiceItem[];
        error?: string;
      };
      if (!res.ok || !Array.isArray(data.services)) {
        throw new Error(
          data.error || 'Unable to load Social Boost services right now. Please tap Retry.'
        );
      }
      setServices(data.services);
    } catch (err) {
      setCatalogError(
        err instanceof Error
          ? err.message
          : 'Unable to load Social Boost services right now. Please tap Retry.'
      );
    } finally {
      setIsLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
    void loadCatalog();
  }, [loadCatalog, exchangeRateNgn, socialMarkupPercent]);

  const platformMeta = useMemo(
    () => PLATFORMS.find((p) => p.id === selectedPlatform) || PLATFORMS[0],
    [selectedPlatform]
  );

  const platformServices = useMemo(
    () => services.filter((s) => s.platform === selectedPlatform),
    [services, selectedPlatform]
  );

  useEffect(() => {
    if (platformServices.length === 0) {
      setSelectedServiceId('');
      return;
    }
    const stillValid = platformServices.some((s) => s.id === selectedServiceId);
    if (!stillValid) {
      const first = platformServices[0];
      setSelectedServiceId(first.id);
      const defaultQty = Math.min(first.max, Math.max(first.min, 1000));
      setQuantityInput(String(defaultQty));
    }
  }, [platformServices, selectedServiceId]);

  const selectedService = useMemo(
    () => platformServices.find((s) => s.id === selectedServiceId) || platformServices[0] || null,
    [platformServices, selectedServiceId]
  );

  const parsedQuantity = useMemo(() => {
    const cleaned = quantityInput.replace(/[^0-9]/g, '');
    if (!cleaned) return 0;
    const num = Number.parseInt(cleaned, 10);
    return Number.isFinite(num) ? num : 0;
  }, [quantityInput]);

  const quantityValidationError = useMemo(() => {
    if (!selectedService) return null;
    if (!quantityInput.trim()) return 'Enter a quantity to calculate your total.';
    if (parsedQuantity < selectedService.min) {
      return `Minimum quantity for this service is ${selectedService.min.toLocaleString('en-US')}.`;
    }
    if (parsedQuantity > selectedService.max) {
      return `Maximum quantity for this service is ${selectedService.max.toLocaleString('en-US')}.`;
    }
    return null;
  }, [selectedService, quantityInput, parsedQuantity]);

  const totalNgn = useMemo(() => {
    if (!selectedService || parsedQuantity <= 0) return 0;
    return computeRetailNgn(selectedService.retailNgnPer1000, parsedQuantity);
  }, [selectedService, parsedQuantity]);

  const totalKobo = totalNgn * 100;
  const hasEnoughBalance = totalKobo > 0 && userProfile.balanceCents >= totalKobo;
  const shortfallKobo = Math.max(0, totalKobo - userProfile.balanceCents);

  const quickQuantities = useMemo(() => {
    if (!selectedService) return [100, 500, 1000, 5000];
    const presets = [100, 500, 1000, 2500, 5000, 10000].filter(
      (q) => q >= selectedService.min && q <= selectedService.max
    );
    if (!presets.includes(selectedService.min)) {
      presets.unshift(selectedService.min);
    }
    return presets.slice(0, 4);
  }, [selectedService]);

  const handleServiceChange = (nextId: string) => {
    setSelectedServiceId(nextId);
    setSubmitError(null);
    const nextSvc = platformServices.find((s) => s.id === nextId);
    if (nextSvc) {
      if (parsedQuantity < nextSvc.min || parsedQuantity > nextSvc.max) {
        const clamped = Math.min(nextSvc.max, Math.max(nextSvc.min, 1000));
        setQuantityInput(String(clamped));
      }
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!selectedService) {
      setSubmitError('Please choose a service first.');
      return;
    }

    const cleanLink = targetLink.trim();
    if (!cleanLink) {
      setSubmitError('Please enter your public profile or post link.');
      return;
    }

    if (quantityValidationError) {
      setSubmitError(quantityValidationError);
      return;
    }

    if (!hasEnoughBalance) {
      setSubmitError('Insufficient wallet balance. Please tap Add Money to top up.');
      return;
    }

    const currentUser = auth.currentUser;
    if (!currentUser) {
      setSubmitError('Your session expired. Please sign in again.');
      return;
    }

    setIsSubmitting(true);
    try {
      const idToken = await currentUser.getIdToken();
      const res = await fetch('/api/social/order', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          serviceId: selectedService.id,
          link: cleanLink,
          quantity: parsedQuantity,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        orderId?: string;
        title?: string;
        platform?: SocialPlatformId;
        serviceName?: string;
        targetLink?: string;
        quantity?: number;
        retailPriceNgn?: number;
        costKobo?: number;
        status?: string;
        newBalanceKobo?: number;
        createdAt?: string;
        error?: string;
      };

      if (typeof data.newBalanceKobo === 'number') {
        onBalanceUpdated(data.newBalanceKobo);
      }

      if (!res.ok || !data.ok || !data.orderId) {
        setSubmitError(
          data.error || 'Order could not be processed at this time. Your wallet has not been charged.'
        );
        return;
      }

      setPlacedOrder({
        orderId: data.orderId,
        title: data.title || `${platformMeta.label} ${selectedService.serviceType}`,
        platform: data.platform || selectedPlatform,
        serviceName: data.serviceName || selectedService.name,
        targetLink: data.targetLink || cleanLink,
        quantity: data.quantity || parsedQuantity,
        retailPriceNgn: data.retailPriceNgn || totalNgn,
        costKobo: data.costKobo || totalKobo,
        status: data.status || 'processing',
        createdAt: data.createdAt || new Date().toISOString(),
      });
      setTargetLink('');
      onOrderCompleted();
      onCopyToast('Social Boost order submitted!');
    } catch {
      setSubmitError('Order could not be processed at this time. Your wallet has not been charged.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyRef = (ref: string) => {
    navigator.clipboard.writeText(ref);
    setCopiedRef(true);
    onCopyToast('Order reference copied');
    setTimeout(() => setCopiedRef(false), 1800);
  };

  return (
    <div className="max-w-xl mx-auto px-4 pt-5 pb-24 space-y-5">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-700 bg-white hover:bg-purple-50 hover:text-[#6D28D9] border border-slate-200 rounded-xl shadow-xs cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Home</span>
        </button>

        <div className="flex items-center gap-2">
          <div className="px-3 py-1.5 rounded-xl bg-white border border-purple-100 shadow-xs flex items-center gap-1.5">
            <Wallet className="w-3.5 h-3.5 text-[#7C3AED]" />
            <span className="text-xs font-bold font-mono tabular-nums text-slate-900">
              {formatNaira(userProfile.balanceCents)}
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenFund}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl shadow-xs cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Money</span>
          </button>
        </div>
      </div>

      {/* Header Title Card */}
      <section className="rounded-3xl bg-gradient-to-br from-[#7C3AED] via-[#6D28D9] to-[#4C1D95] p-5 text-white shadow-lg shadow-purple-700/15">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-purple-100">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Growth Network</span>
            </div>
            <h1 className="text-xl font-extrabold font-display tracking-tight">
              Social Media Boost
            </h1>
            <p className="text-xs text-purple-100/90 leading-relaxed">
              Grow your followers, likes, views, subscribers, and community members fast — billed directly from your Naira wallet.
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5 text-white" />
          </div>
        </div>
      </section>

      {/* Top Safety Reassurance Badge */}
      <div className="rounded-2xl bg-emerald-50 border border-emerald-200/90 px-4 py-3 flex items-start gap-3 shadow-xs">
        <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 mt-0.5">
          <ShieldCheck className="w-4 h-4" />
        </div>
        <p className="text-xs font-semibold text-emerald-950 leading-relaxed">
          🔒 Safe &amp; Secure: Only your public profile or post link is required. We will NEVER ask for your password or account login.
        </p>
      </div>

      {/* Order Placed Success View */}
      {placedOrder ? (
        <section className="bg-white border border-emerald-200 rounded-3xl p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide bg-amber-50 text-amber-700 border border-amber-200 rounded-full">
                Processing
              </span>
              <h2 className="text-base font-extrabold text-slate-900 mt-1">
                Boost Order Submitted!
              </h2>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
              <span className="text-slate-500 font-medium">Order Reference</span>
              <div className="flex items-center gap-1.5">
                <span className="font-mono font-bold text-slate-900">{placedOrder.orderId}</span>
                <button
                  type="button"
                  onClick={() => handleCopyRef(placedOrder.orderId)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-[#6D28D9] bg-purple-50 hover:bg-purple-100 rounded-lg cursor-pointer transition-colors"
                >
                  {copiedRef ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedRef ? 'Copied' : 'Copy Ref'}</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 font-medium">Service</span>
              <span className="font-bold text-slate-900 text-right">{placedOrder.title}</span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 font-medium">Quantity</span>
              <span className="font-mono font-bold text-slate-900">
                {placedOrder.quantity.toLocaleString('en-US')}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 font-medium">Target Link</span>
              <a
                href={placedOrder.targetLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-[#6D28D9] hover:underline truncate max-w-[200px]"
              >
                <span className="truncate">{placedOrder.targetLink.replace(/^https?:\/\//i, '')}</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/80">
              <span className="text-slate-500 font-medium">Amount Paid</span>
              <span className="font-mono font-extrabold text-sm text-slate-900">
                {formatNaira(placedOrder.costKobo)}
              </span>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed">
            Your order is now queued with our Social Gateway. You can track live progress or check completion anytime in your History tab.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={onGoHistory}
              className="py-3 px-4 rounded-2xl text-xs font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] cursor-pointer transition-colors shadow-sm"
            >
              Track in History
            </button>
            <button
              type="button"
              onClick={() => setPlacedOrder(null)}
              className="py-3 px-4 rounded-2xl text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 cursor-pointer transition-colors"
            >
              Boost Another
            </button>
          </div>
        </section>
      ) : (
        <form
          onSubmit={handleSubmitOrder}
          className="bg-white border border-slate-100 rounded-3xl p-4 sm:p-5 shadow-sm space-y-5"
        >
          {/* Step 1: Platform Selector */}
          <div className="space-y-2.5">
            <label className="block text-xs font-bold text-slate-800 uppercase tracking-wide">
              1. Choose Platform
            </label>
            <div className="grid grid-cols-3 gap-2">
              {PLATFORMS.map((platform) => {
                const isSelected = platform.id === selectedPlatform;
                return (
                  <button
                    key={platform.id}
                    type="button"
                    onClick={() => {
                      setSelectedPlatform(platform.id);
                      setSubmitError(null);
                    }}
                    className={`flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-2xl border transition-all cursor-pointer ${
                      isSelected
                        ? `${platform.activeRing} scale-[1.01]`
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl ${platform.accentBg} text-white flex items-center justify-center shadow-xs`}
                    >
                      <PlatformBrandIcon platform={platform.id} className="w-4 h-4" />
                    </div>
                    <span
                      className={`text-[11px] font-bold leading-tight text-center ${
                        isSelected ? 'text-slate-900' : 'text-slate-600'
                      }`}
                    >
                      {platform.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Service Dropdown */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="social-service-select"
                className="block text-xs font-bold text-slate-800 uppercase tracking-wide"
              >
                2. Select {platformMeta.label} Service
              </label>
              {catalogError && (
                <button
                  type="button"
                  onClick={() => void loadCatalog()}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#7C3AED] hover:underline cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              )}
            </div>

            {isLoadingCatalog ? (
              <div className="h-12 rounded-2xl bg-slate-100 animate-pulse flex items-center px-4 text-xs text-slate-400">
                Loading {platformMeta.label} services...
              </div>
            ) : platformServices.length === 0 ? (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3.5 py-3 text-xs text-amber-800">
                {catalogError || `No ${platformMeta.label} boost packages available right now. Please try another platform.`}
              </div>
            ) : (
              <select
                id="social-service-select"
                value={selectedService?.id || ''}
                onChange={(e) => handleServiceChange(e.target.value)}
                className="w-full h-12 px-3.5 rounded-2xl bg-slate-50 border border-slate-200 focus:border-[#7C3AED] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/15 text-sm font-semibold text-slate-900"
              >
                {platformServices.map((svc) => (
                  <option key={svc.id} value={svc.id}>
                    {svc.name} — ₦{svc.retailNgnPer1000.toLocaleString('en-NG')} / 1,000
                  </option>
                ))}
              </select>
            )}

            {selectedService && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-500">
                <span className="font-medium">
                  Category: <strong className="text-slate-700">{selectedService.serviceType}</strong>
                </span>
                <span className="font-mono font-semibold text-[#6D28D9]">
                  ₦{selectedService.retailNgnPer1000.toLocaleString('en-NG')} per 1,000
                </span>
              </div>
            )}
          </div>

          {/* Step 3: Target Link Input */}
          <div className="space-y-1.5">
            <label
              htmlFor="social-target-link"
              className="block text-xs font-bold text-slate-800 uppercase tracking-wide"
            >
              3. Public Profile or Post Link
            </label>
            <div className="relative">
              <Link2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="social-target-link"
                type="url"
                inputMode="url"
                autoComplete="off"
                placeholder={platformMeta.placeholder}
                value={targetLink}
                onChange={(e) => {
                  setTargetLink(e.target.value);
                  setSubmitError(null);
                }}
                className="w-full h-12 pl-10 pr-3.5 rounded-2xl bg-slate-50 border border-slate-200 focus:border-[#7C3AED] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/15 text-sm text-slate-900 placeholder:text-slate-400"
              />
            </div>
            <p className="text-[11px] text-slate-500 px-1">
              {platformMeta.helper}. Make sure the account is set to <strong>Public</strong>.
            </p>
          </div>

          {/* Step 4: Quantity Input */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="social-quantity-input"
                className="block text-xs font-bold text-slate-800 uppercase tracking-wide"
              >
                4. Quantity
              </label>
              {selectedService && (
                <span className="text-[11px] font-mono text-slate-500">
                  Min: <strong className="text-slate-700">{selectedService.min.toLocaleString('en-US')}</strong> · Max:{' '}
                  <strong className="text-slate-700">{selectedService.max.toLocaleString('en-US')}</strong>
                </span>
              )}
            </div>

            <div className="relative">
              <Hash className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="social-quantity-input"
                type="number"
                inputMode="numeric"
                min={selectedService?.min ?? 100}
                max={selectedService?.max ?? 100000}
                step={10}
                value={quantityInput}
                onChange={(e) => {
                  setQuantityInput(e.target.value);
                  setSubmitError(null);
                }}
                placeholder="e.g. 1000"
                className="w-full h-12 pl-10 pr-4 rounded-2xl bg-slate-50 border border-slate-200 focus:border-[#7C3AED] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/15 text-sm font-mono font-bold text-slate-900"
              />
            </div>

            {/* Quick quantity selectors */}
            <div className="grid grid-cols-4 gap-2">
              {quickQuantities.map((preset) => {
                const isSelected = parsedQuantity === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setQuantityInput(String(preset));
                      setSubmitError(null);
                    }}
                    className={`py-2 rounded-xl text-xs font-mono font-bold border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#F5F3FF] border-[#7C3AED] text-[#6D28D9]'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {preset.toLocaleString('en-US')}
                  </button>
                );
              })}
            </div>

            {quantityValidationError && (
              <p className="text-[11px] font-semibold text-amber-700 px-1">
                {quantityValidationError}
              </p>
            )}
          </div>

          {/* Live Naira Total Box */}
          <div className="rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] p-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#6D28D9]">
                Total to Pay
              </div>
              <div className="text-[11px] text-slate-600 mt-0.5">
                {selectedService && parsedQuantity > 0
                  ? `${parsedQuantity.toLocaleString('en-US')} ${selectedService.serviceType} · Instant Naira billing`
                  : 'Enter quantity to view live total'}
              </div>
            </div>
            <div className="text-right">
              <div className="text-2xl font-extrabold font-mono tabular-nums text-[#5B21B6]">
                {totalKobo > 0 ? formatNaira(totalKobo) : '₦0'}
              </div>
            </div>
          </div>

          {/* Insufficient Balance Banner */}
          {totalKobo > 0 && !hasEnoughBalance && !quantityValidationError && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 flex items-center justify-between gap-3">
              <div className="text-xs text-amber-900 leading-snug">
                <span className="font-bold">Insufficient balance.</span> You need{' '}
                <strong className="font-mono">{formatNaira(shortfallKobo)}</strong> more to place this order.
              </div>
              <button
                type="button"
                onClick={onOpenFund}
                className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
              >
                Add Money
              </button>
            </div>
          )}

          {/* Error Notice */}
          {submitError && (
            <div className="rounded-2xl bg-rose-50 border border-rose-200 px-3.5 py-3 flex items-start gap-2.5 text-xs text-rose-800">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span className="font-medium leading-relaxed">{submitError}</span>
            </div>
          )}

          {/* Submit Action */}
          <button
            type="submit"
            disabled={
              isSubmitting ||
              isLoadingCatalog ||
              !selectedService ||
              !targetLink.trim() ||
              Boolean(quantityValidationError) ||
              !hasEnoughBalance
            }
            className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#6D28D9] hover:from-[#6D28D9] hover:to-[#5B21B6] disabled:opacity-50 disabled:cursor-not-allowed text-white font-extrabold text-sm shadow-lg shadow-purple-700/20 flex items-center justify-center gap-2 cursor-pointer transition-all"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Processing Order...</span>
              </>
            ) : (
              <>
                <Lock className="w-4 h-4" />
                <span>
                  {totalKobo > 0
                    ? `Pay ${formatNaira(totalKobo)} from Wallet`
                    : 'Pay from Wallet'}
                </span>
              </>
            )}
          </button>
        </form>
      )}
    </div>
  );
}
