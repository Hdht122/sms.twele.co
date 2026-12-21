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
  TrendingUp,
} from 'lucide-react';
import { formatNaira } from '../lib/catalog';
import type { Channel, UserProfile } from '../types';
import type { DigitalServiceKind } from './DigitalServicesView';

interface PlusVerifyHomeProps {
  userProfile: UserProfile;
  activeChannels: Channel[];
  isLoadingBalance?: boolean;
  showGetApp?: boolean;
  isOwner?: boolean;
  serviceAvailability?: Partial<Record<DigitalServiceKind, boolean>>;
  onOpenFund: () => void;
  onGoBuyNumber: () => void;
  onOpenRent30Day: () => void;
  onGoHistory: () => void;
  onOpenActiveInbox: (channelId?: string) => void;
  onOpenDigitalService: (service: DigitalServiceKind) => void;
  onOpenSocialBoost: () => void;
  onGetApp: () => void;
}

export function PlusVerifyHome({
  userProfile,
  activeChannels,
  isLoadingBalance = false,
  showGetApp = true,
  isOwner = false,
  serviceAvailability,
  onOpenFund,
  onGoBuyNumber,
  onOpenRent30Day,
  onGoHistory,
  onOpenActiveInbox,
  onOpenDigitalService,
  onOpenSocialBoost,
  onGetApp,
}: PlusVerifyHomeProps) {
  const [hideBalance, setHideBalance] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <div className="max-w-xl mx-auto px-4 pt-5 pb-24 space-y-6 short:px-3 short:pt-2.5 short:pb-16 short:space-y-3.5">
      {/* Purple Gradient Wallet Balance Card */}
      <section className="relative overflow-hidden min-h-[168px] short:min-h-0 rounded-3xl short:rounded-2xl bg-gradient-to-br from-[#7C3AED] via-[#6D28D9] to-[#4C1D95] p-5 short:p-3.5 text-white shadow-xl shadow-purple-700/20">
        <img
          src="/wallet-card-bg.jpeg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center scale-105 opacity-75 mix-blend-lighten"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#7C3AED]/45 via-[#6D28D9]/35 to-[#3B0764]/55"
        />

        <div className="relative space-y-5 short:space-y-2.5">
          <div className="space-y-1.5 short:space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="text-[11px] short:text-[10px] font-semibold uppercase tracking-wider text-white/95">
                Total Balance
              </span>
              <button
                type="button"
                onClick={() => setHideBalance((prev) => !prev)}
                aria-label={hideBalance ? 'Show balance' : 'Hide balance'}
                className="w-7 h-7 short:w-6 short:h-6 rounded-full bg-purple-950/45 hover:bg-purple-950/65 text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                {hideBalance ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
            <div className="min-h-[36px] sm:min-h-[40px] short:min-h-[28px] flex items-center text-3xl sm:text-4xl short:text-2xl font-bold font-mono tabular-nums tracking-tight text-white drop-shadow-xs">
              {hideBalance ? (
                '₦••••••••'
              ) : isLoadingBalance ? (
                <span
                  aria-label="Syncing wallet balance"
                  className="inline-block h-8 sm:h-9 short:h-6 w-44 rounded-xl bg-white/25 animate-pulse"
                />
              ) : (
                formatNaira(userProfile.balanceCents)
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 short:gap-2">
            <button
              type="button"
              onClick={onOpenFund}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 short:py-2 short:px-3 text-xs short:text-[11px] font-bold text-[#5B21B6] bg-white hover:bg-purple-50 rounded-2xl short:rounded-xl shadow-sm cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4 short:w-3.5 short:h-3.5" />
              <span>Add Money</span>
            </button>
            <button
              type="button"
              onClick={onGoHistory}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 short:py-2 short:px-3 text-xs short:text-[11px] font-bold text-white bg-purple-950/55 hover:bg-purple-950/75 border border-white/20 rounded-2xl short:rounded-xl cursor-pointer transition-colors"
            >
              <ReceiptText className="w-4 h-4 short:w-3.5 short:h-3.5" />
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
            <div className="w-12 h-12 rounded-2xl bg-[#F5F3FF] text-[#7C3AED] flex items-center justify-center">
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
            onClick={onOpenSocialBoost}
            className="flex flex-col items-center text-center gap-2 p-2.5 rounded-2xl hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#FDF2F8] text-[#DB2777] flex items-center justify-center">
              <TrendingUp className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-semibold text-slate-800 leading-tight">
              Social Boost
            </span>
          </button>

          {(
            [
              {
                id: 'virtual-card' as const,
                label: 'Virtual Cards',
                Icon: CreditCard,
                tint: 'bg-[#EFF6FF] text-[#2563EB]',
              },
              {
                id: 'game-topup' as const,
                label: 'Game Top-Up',
                Icon: Gamepad2,
                tint: 'bg-[#FEF2F2] text-[#DC2626]',
              },
              {
                id: 'gift-card' as const,
                label: 'Gift Cards',
                Icon: Gift,
                tint: 'bg-[#FDF4FF] text-[#C026D3]',
              },
              {
                id: 'travel-esim' as const,
                label: 'eSIM',
                Icon: Plane,
                tint: 'bg-[#ECFEFF] text-[#0891B2]',
              },
            ] as const
          ).map(({ id, label, Icon, tint }) => {
            const isLive = Boolean(serviceAvailability?.[id]);
            const isUnlocked = isLive || (id === 'travel-esim' && isOwner);
            if (isUnlocked) {
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onOpenDigitalService(id)}
                  className="flex flex-col items-center text-center gap-2 p-2.5 rounded-2xl hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer"
                >
                  <div className={`w-12 h-12 rounded-2xl ${tint} flex items-center justify-center`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] font-semibold text-slate-800 leading-tight">
                    {label}
                  </span>
                  {!isLive && (
                    <span className="text-[10px] font-medium text-amber-700 leading-none">
                      Standby
                    </span>
                  )}
                </button>
              );
            }
            return (
              <div
                key={id}
                aria-disabled="true"
                className="relative flex flex-col items-center text-center gap-2 p-2.5 rounded-2xl opacity-50 grayscale cursor-not-allowed select-none"
              >
                <span className="absolute top-1 right-1 px-1.5 py-0.5 rounded-md text-[8px] font-bold uppercase tracking-wide bg-slate-200 text-slate-600">
                  Coming Soon
                </span>
                <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-semibold text-slate-500 leading-tight">
                  {label}
                </span>
              </div>
            );
          })}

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
        <section className="bg-white border border-[#DDD6FE] rounded-3xl p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[#7C3AED]" />
              <span className="text-xs font-bold text-slate-900">
                Active Numbers ({activeChannels.length})
              </span>
            </div>
            <button
              type="button"
              onClick={() => onOpenActiveInbox()}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#7C3AED] hover:text-[#6D28D9] cursor-pointer"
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
                className="w-full bg-slate-50 hover:bg-[#F5F3FF] border border-slate-200 hover:border-[#DDD6FE] rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
              >
                <div className="min-w-0">
                  <div className="font-mono font-bold text-sm text-slate-900 truncate">
                    {ch.address}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {ch.platformName} · {ch.region}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-bold bg-[#F5F3FF] text-[#6D28D9] border border-[#DDD6FE] rounded-full shrink-0">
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
