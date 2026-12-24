import {
  CalendarClock,
  CreditCard,
  Download,
  FileText,
  Gamepad2,
  Gift,
  Headphones,
  LayoutGrid,
  MessageSquareText,
  Plane,
  PlaySquare,
  Receipt,
  Smartphone,
  TrendingUp,
  User,
  X,
} from 'lucide-react';
import type { DigitalServiceKind } from './DigitalServicesView';
import { TweleBrandLogo } from './TweleBrandLogo';

interface SideDrawerMenuProps {
  isOpen: boolean;
  activeNumbersCount: number;
  showGetApp?: boolean;
  isOwner?: boolean;
  serviceAvailability?: Partial<Record<DigitalServiceKind, boolean>>;
  onClose: () => void;
  onGoHome: () => void;
  onGoBuyNumber: () => void;
  onOpenRent30Day: () => void;
  onOpenActiveInbox: () => void;
  onGoHistory: () => void;
  onGoTutorial: () => void;
  onGoSupport: () => void;
  onGoProfile: () => void;
  onOpenDigitalService: (service: DigitalServiceKind) => void;
  onOpenSocialBoost: () => void;
  onGetApp?: () => void;
}

export function SideDrawerMenu({
  isOpen,
  activeNumbersCount,
  showGetApp = false,
  isOwner = false,
  serviceAvailability,
  onClose,
  onGoHome,
  onGoBuyNumber,
  onOpenRent30Day,
  onOpenActiveInbox,
  onGoHistory,
  onGoTutorial,
  onGoSupport,
  onGoProfile,
  onOpenDigitalService,
  onOpenSocialBoost,
  onGetApp,
}: SideDrawerMenuProps) {
  if (!isOpen) return null;

  const navItem = (
    label: string,
    Icon: typeof LayoutGrid,
    onClick: () => void,
    badge?: number,
    tag?: string
  ) => (
    <button
      key={label}
      type="button"
      onClick={() => {
        onClick();
        onClose();
      }}
      className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-slate-700 hover:bg-[#F5F3FF] hover:text-[#6D28D9] transition-colors cursor-pointer"
    >
      <span className="flex items-center gap-3">
        <Icon className="w-4 h-4 shrink-0" />
        <span>{label}</span>
      </span>
      {badge !== undefined && badge > 0 && (
        <span className="px-2 py-0.5 text-[10px] font-mono font-bold bg-[#7C3AED] text-white rounded-full">
          {badge}
        </span>
      )}
      {tag && (
        <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide bg-amber-100 text-amber-800 rounded-md">
          {tag}
        </span>
      )}
    </button>
  );

  return (
    <div className="fixed inset-0 min-h-lvh z-50 flex">
      <div
        className="fixed inset-0 min-h-lvh bg-transparent md:bg-slate-900/20"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full md:max-w-xl md:mx-auto h-full min-h-lvh flex pointer-events-none">
        <div className="pointer-events-auto relative w-72 max-w-[85vw] h-full min-h-lvh bg-white shadow-2xl border-r border-slate-200 flex flex-col after:content-[''] after:absolute after:top-full after:left-0 after:right-0 after:h-[120px] after:bg-white after:border-r after:border-slate-200 after:pointer-events-none">
          <aside
            aria-label="Navigation menu"
            className="w-full h-full flex flex-col overflow-y-auto overscroll-contain"
          >
            <div className="px-4 pt-[max(1rem,calc(env(safe-area-inset-top,0px)+10px))] pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-3">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-purple-100/80">
            <button
              type="button"
              onClick={() => {
                onGoHome();
                onClose();
              }}
              className="flex flex-col items-start min-w-0 text-left cursor-pointer"
            >
              <TweleBrandLogo variant="header" />
              <div className="text-[10px] font-semibold text-slate-500 truncate mt-1">
                Numbers • Data • Bills • Social Boost
              </div>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close menu"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-500 hover:text-slate-900 bg-slate-100 rounded-xl shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Navigation Links — Verified Active Services Only */}
          <div className="space-y-1">
            {navItem('Dashboard', LayoutGrid, onGoHome)}
            {navItem('Buy Number', MessageSquareText, onGoBuyNumber)}
            {navItem('Rent 30-Day Number', CalendarClock, onOpenRent30Day)}
            {navItem('Active Inbox', Smartphone, onOpenActiveInbox, activeNumbersCount)}
            {navItem('Airtime, Data & Bills', Receipt, () => onOpenDigitalService('airtime-bills'))}
            {navItem('Social Boost', TrendingUp, onOpenSocialBoost)}
            {serviceAvailability?.['virtual-card'] &&
              navItem('Virtual Cards', CreditCard, () => onOpenDigitalService('virtual-card'))}
            {serviceAvailability?.['game-topup'] &&
              navItem('Game Top-Up', Gamepad2, () => onOpenDigitalService('game-topup'))}
            {serviceAvailability?.['gift-card'] &&
              navItem('Gift Cards', Gift, () => onOpenDigitalService('gift-card'))}
            {(serviceAvailability?.['travel-esim'] || isOwner) &&
              navItem('Travel eSIM', Plane, () => onOpenDigitalService('travel-esim'))}
            {navItem('History', FileText, onGoHistory)}
            {navItem('Tutorial', PlaySquare, onGoTutorial)}
            {navItem('Support', Headphones, onGoSupport)}
            {navItem('Profile', User, onGoProfile)}
            {showGetApp && onGetApp && navItem('Get App', Download, onGetApp)}
          </div>
          </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
