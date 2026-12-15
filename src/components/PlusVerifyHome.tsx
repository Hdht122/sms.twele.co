import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  Clock,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  FilePlus2,
  Gamepad2,
  Gift,
  LayoutGrid,
  MessageSquareText,
  Plane,
  Plus,
  ReceiptText,
  Smartphone,
} from 'lucide-react';
import { formatNaira } from '../lib/catalog';
import type { Channel, UserProfile } from '../types';
import type { DigitalServiceKind } from './DigitalServicesView';

interface PlusVerifyHomeProps {
  userProfile: UserProfile;
  activeChannels: Channel[];
  showGetApp?: boolean;
  onOpenFund: () => void;
  onGoBuyNumber: () => void;
  onOpenRent30Day: () => void;
  onGoHistory: () => void;
  onOpenActiveInbox: (channelId?: string) => void;
  onOpenDigitalService: (service: DigitalServiceKind) => void;
  onGetApp: () => void;
}

export function PlusVerifyHome({
  userProfile,
  activeChannels,
  showGetApp = true,
  onOpenFund,
  onGoBuyNumber,
  onOpenRent30Day,
  onGoHistory,
  onOpenActiveInbox,
  onOpenDigitalService,
  onGetApp,
}: PlusVerifyHomeProps) {
  const [hideBalance, setHideBalance] = useState(false);
  const [reloadlyConfigured, setReloadlyConfigured] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    fetch('/api/services/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { reloadly?: { configured?: boolean } } | null) => {
        if (active && data?.reloadly) {
          setReloadlyConfigured(Boolean(data.reloadly.configured));
        }
      })
      .catch(() => {
        // Keep safe default (Coming Soon) if status check fails
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const snapTop = () => {
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    };
    snapTop();
    const rafId = window.requestAnimationFrame(snapTop);
    const t1 = window.setTimeout(snapTop, 180);
    const t2 = window.setTimeout(snapTop, 380);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  return (
    <div className="max-w-xl mx-auto px-4 pt-5 pb-24 space-y-6">
      {/* Purple Gradient Wallet Balance Card */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#7C3AED] via-[#6D28D9] to-[#4C1D95] p-5 text-white shadow-xl shadow-purple-700/20">
        <img
          src="/assets/aistudio/IMG_6166_94f4c00a.jpeg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center scale-105 opacity-75 mix-blend-lighten"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#7C3AED]/45 via-[#6D28D9]/35 to-[#3B0764]/55"
        />

        <div className="relative space-y-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-white/95">
                Total Balance
              </span>
              <button
                type="button"
                onClick={() => setHideBalance((prev) => !prev)}
                aria-label={hideBalance ? 'Show balance' : 'Hide balance'}
                className="w-7 h-7 rounded-full bg-purple-950/45 hover:bg-purple-950/65 text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                {hideBalance ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
            <div className="text-3xl sm:text-4xl font-bold font-mono tabular-nums tracking-tight text-white drop-shadow-xs">
              {hideBalance ? '₦••••••••' : formatNaira(userProfile.balanceCents)}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={onOpenFund}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-bold text-[#5B21B6] bg-white hover:bg-purple-50 rounded-2xl shadow-sm cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Add Money</span>
            </button>
            <button
              type="button"
              onClick={onGoHistory}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-bold text-white bg-purple-950/55 hover:bg-purple-950/75 border border-white/20 rounded-2xl cursor-pointer transition-colors"
            >
              <ReceiptText className="w-4 h-4" />
              <span>Transactions</span>
            </button>
          </div>
        </div>
      </section>

      {/* Quick Services */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <LayoutGrid className="w-5 h-5 text-[#7C3AED]" />
          <h2 className="text-base font-bold text-slate-900 font-display">
            Quick Services
          </h2>
        </div>

        <div className="bg-white border border-slate-100 rounded-3xl p-3.5 shadow-sm grid grid-cols-3 sm:grid-cols-4 gap-2">
          <button
            type="button"
            onClick={onGoBuyNumber}
            className="flex flex-col items-center text-center gap-2 p-2.5 rounded-2xl hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#FDF2F8] text-[#E11D74] flex items-center justify-center">
              <MessageSquareText className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-semibold text-slate-800 leading-tight">
              Buy Number
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenRent30Day}
            className="flex flex-col items-center text-center gap-2 p-2.5 rounded-2xl hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#F5F3FF] text-[#7C3AED] flex items-center justify-center">
              <CalendarClock className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-semibold text-slate-800 leading-tight">
              Rent Number
            </span>
          </button>

          <button
            type="button"
            onClick={onGoHistory}
            className="flex flex-col items-center text-center gap-2 p-2.5 rounded-2xl hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#ECFDF5] text-[#059669] flex items-center justify-center">
              <FilePlus2 className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-semibold text-slate-800 leading-tight">
              Number History
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenDigitalService('airtime-bills')}
            className="flex flex-col items-center text-center gap-2 p-2.5 rounded-2xl hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#FFF7ED] text-[#EA580C] flex items-center justify-center">
              <Smartphone className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-semibold text-slate-800 leading-tight">
              Airtime, Data &amp; Bills
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenDigitalService('virtual-card')}
            className="relative flex flex-col items-center text-center gap-2 p-2.5 rounded-2xl hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer"
          >
            <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wide bg-amber-100 text-amber-800">
              Soon
            </span>
            <div className="w-12 h-12 rounded-2xl bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center">
              <CreditCard className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-semibold text-slate-800 leading-tight">
              Virtual &amp; Brand Card
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenDigitalService('game-topup')}
            className="relative flex flex-col items-center text-center gap-2 p-2.5 rounded-2xl hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer"
          >
            {!reloadlyConfigured && (
              <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wide bg-amber-100 text-amber-800">
                Soon
              </span>
            )}
            <div className="w-12 h-12 rounded-2xl bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center">
              <Gamepad2 className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-semibold text-slate-800 leading-tight">
              Game Top Up
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenDigitalService('gift-card')}
            className="relative flex flex-col items-center text-center gap-2 p-2.5 rounded-2xl hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer"
          >
            {!reloadlyConfigured && (
              <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wide bg-amber-100 text-amber-800">
                Soon
              </span>
            )}
            <div className="w-12 h-12 rounded-2xl bg-[#FDF4FF] text-[#C026D3] flex items-center justify-center">
              <Gift className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-semibold text-slate-800 leading-tight">
              Gift Card
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenDigitalService('travel-esim')}
            className="relative flex flex-col items-center text-center gap-2 p-2.5 rounded-2xl hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer"
          >
            <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wide bg-amber-100 text-amber-800">
              Soon
            </span>
            <div className="w-12 h-12 rounded-2xl bg-[#ECFEFF] text-[#0891B2] flex items-center justify-center">
              <Plane className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-semibold text-slate-800 leading-tight">
              Travel eSIM
            </span>
          </button>

          {showGetApp && (
            <button
              type="button"
              onClick={onGetApp}
              className="flex flex-col items-center text-center gap-2 p-2.5 rounded-2xl hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer"
            >
              <div className="w-12 h-12 rounded-2xl bg-[#EEF2FF] text-[#4F46E5] flex items-center justify-center">
                <Download className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-semibold text-slate-800 leading-tight">
                Get App
              </span>
            </button>
          )}
        </div>
      </section>

      {/* Active Numbers Quick Access (when active numbers exist) */}
      {activeChannels.length > 0 && (
        <section className="bg-white border border-pink-100 rounded-3xl p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[#E11D74]" />
              <span className="text-xs font-bold text-slate-900">
                Active Numbers ({activeChannels.length})
              </span>
            </div>
            <button
              type="button"
              onClick={() => onOpenActiveInbox()}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#E11D74] hover:text-pink-700 cursor-pointer"
            >
              <span>Open Inbox</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-2">
            {activeChannels.slice(0, 2).map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => onOpenActiveInbox(ch.id)}
                className="w-full bg-slate-50 hover:bg-pink-50/40 border border-slate-200 rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
              >
                <div className="min-w-0">
                  <div className="font-mono font-bold text-sm text-slate-900 truncate">
                    {ch.address}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {ch.platformName} · {ch.region}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-bold bg-pink-50 text-[#E11D74] border border-pink-200 rounded-full shrink-0">
                  <Clock className="w-3 h-3" />
                  <span>{ch.rentalMode === 'rental_30d' ? '30d Rental' : 'Live OTP'}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
