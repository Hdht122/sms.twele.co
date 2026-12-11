import { useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { formatNaira } from '../lib/catalog';

interface FundWalletModalProps {
  isOpen: boolean;
  userName: string;
  currentBalanceKobo: number;
  bankName: 'Wema Bank' | 'Moniepoint';
  onClose: () => void;
  onGoSupport?: () => void;
}

const QUICK_DEPOSIT_CHIPS = [1000, 2000, 5000, 10000];

export function FundWalletModal({
  isOpen,
  userName,
  currentBalanceKobo,
  bankName,
  onClose,
  onGoSupport,
}: FundWalletModalProps) {
  const [amountNaira, setAmountNaira] = useState<string>('5000');

  if (!isOpen) return null;

  const parsedNaira = Number(amountNaira);
  const isValidAmount = Number.isFinite(parsedNaira) && parsedNaira >= 100 && parsedNaira <= 500000;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
      <div
        className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden text-slate-900"
        role="dialog"
        aria-modal="true"
        aria-labelledby="fund-wallet-title"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50">
          <div>
            <h2 id="fund-wallet-title" className="text-base font-bold font-display text-slate-900">
              Fund Naira Wallet (₦)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Balance:{' '}
              <span className="font-mono font-bold text-emerald-600 tabular-nums">
                {formatNaira(currentBalanceKobo)}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Quick Deposit Chips */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-2">
              Select Deposit Amount (₦)
            </label>
            <div className="grid grid-cols-4 gap-2">
              {QUICK_DEPOSIT_CHIPS.map((amt) => {
                const active = Number(amountNaira) === amt;
                return (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setAmountNaira(String(amt))}
                    className={`py-2 px-2 text-xs font-mono font-bold rounded-xl border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#7C3AED] border-[#7C3AED] text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-800 hover:border-slate-300'
                    }`}
                  >
                    ₦{amt.toLocaleString('en-NG')}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Amount */}
          <div>
            <label htmlFor="custom-ngn-input" className="block text-xs font-medium text-slate-700 mb-1">
              Custom Amount (₦)
            </label>
            <input
              id="custom-ngn-input"
              type="number"
              min={100}
              max={500000}
              step={50}
              value={amountNaira}
              onChange={(e) => setAmountNaira(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#7C3AED]"
            />
          </div>

          {/* Verified Payment Gateway Notice */}
          <div className="bg-purple-50/70 border border-purple-200/80 rounded-xl p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[#7C3AED]">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Verified Payment Gateway Required</span>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">
              For strict financial integrity, wallets for{' '}
              <span className="font-semibold text-slate-900">{userName}</span> can only be credited
              automatically after a verified {bankName} / Paystack / Monnify / Flutterwave gateway
              payment is confirmed.
            </p>
            <div className="pt-1 flex items-center justify-between text-xs border-t border-purple-200/60">
              <span className="text-slate-500">Selected deposit</span>
              <span className="font-mono font-bold text-slate-900 tabular-nums">
                ₦{isValidAmount ? parsedNaira.toLocaleString('en-NG') : '0'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onGoSupport && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoSupport();
                }}
                className="flex-1 py-3 px-4 text-xs font-bold text-[#7C3AED] bg-purple-50 hover:bg-purple-100 rounded-xl cursor-pointer transition-colors"
              >
                Need Help?
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-3 px-4 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl cursor-pointer transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
