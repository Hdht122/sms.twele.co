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
  ShieldCheck,
  Smartphone,
  User,
  X,
} from 'lucide-react';
import type { AdminRole } from '../types';
import type { DigitalServiceKind } from './DigitalServicesView';

interface SideDrawerMenuProps {
  isOpen: boolean;
  activeNumbersCount: number;
  adminRole?: AdminRole | null;
  showGetApp?: boolean;
  onClose: () => void;
  onGoHome: () => void;
  onGoBuyNumber: () => void;
  onOpenRent30Day: () => void;
  onOpenActiveInbox: () => void;
  onGoHistory: () => void;
  onGoTutorial: () => void;
  onGoSupport: () => void;
  onGoProfile: () => void;
  onGoAdmin?: () => void;
  onOpenDigitalService: (service: DigitalServiceKind) => void;
  onGetApp?: () => void;
}

export function SideDrawerMenu({
  isOpen,
  activeNumbersCount,
  adminRole = null,
  showGetApp = false,
  onClose,
  onGoHome,
  onGoBuyNumber,
  onOpenRent30Day,
  onOpenActiveInbox,
  onGoHistory,
  onGoTutorial,
  onGoSupport,
  onGoProfile,
  onGoAdmin,
  onOpenDigitalService,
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
      className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-slate-700 hover:bg-pink-50 hover:text-[#E11D74] transition-colors cursor-pointer"
    >
      <span className="flex items-center gap-3">
        <Icon className="w-4 h-4 shrink-0" />
        <span>{label}</span>
      </span>
      {badge !== undefined && badge > 0 && (
        <span className="px-2 py-0.5 text-[10px] font-mono font-bold bg-[#E11D74] text-white rounded-full">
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
    <div className="fixed inset-0 z-50 flex">
      <div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        aria-label="Navigation menu"
        className="relative z-10 w-72 max-w-[85vw] bg-white h-full shadow-2xl border-r border-slate-200 flex flex-col justify-between overflow-y-auto"
      >
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close menu"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-500 hover:text-slate-900 bg-slate-100 rounded-xl cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Navigation Links */}
          <div className="space-y-1">
            {navItem('Dashboard', LayoutGrid, onGoHome)}
            {navItem('Buy Number', MessageSquareText, onGoBuyNumber)}
            {navItem('Rent 30-Day Number', CalendarClock, onOpenRent30Day)}
            {navItem('Active Inbox', Smartphone, onOpenActiveInbox, activeNumbersCount)}
            {navItem('Airtime, Data & Bills', Receipt, () => onOpenDigitalService('airtime-bills'))}
            {navItem('Virtual & Brand Card', CreditCard, () => onOpenDigitalService('virtual-card'), undefined, 'Soon')}
            {navItem('Game Top Up', Gamepad2, () => onOpenDigitalService('game-topup'))}
            {navItem('Gift Card', Gift, () => onOpenDigitalService('gift-card'))}
            {navItem('Travel eSIM', Plane, () => onOpenDigitalService('travel-esim'), undefined, 'Soon')}
            {navItem('Number History', FileText, onGoHistory)}
            {navItem('Tutorial', PlaySquare, onGoTutorial)}
            {navItem('Support', Headphones, onGoSupport)}
            {navItem('Profile', User, onGoProfile)}
            {showGetApp && onGetApp && navItem('Get App', Download, onGetApp)}
          </div>
        </div>

        {adminRole && onGoAdmin && (
          <div className="p-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                onGoAdmin();
                onClose();
              }}
              className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 shadow-sm transition-opacity cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>{adminRole === 'owner' ? 'Admin Dashboard' : 'Staff Dashboard'}</span>
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
