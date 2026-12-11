import { useState } from 'react';
import { ExternalLink, Loader2, ShieldCheck, X } from 'lucide-react';
import { auth } from '../firebase';
import { formatNaira } from '../lib/catalog';

interface FundWalletModalProps {
  isOpen: boolean;
  userName: string;
  currentBalanceKobo: number;
  bankName: 'Wema Bank' | 'Moniepoint';
  onClose: () => void;
  onGoSupport?: () => void;
}

type PaymentGateway = 'paystack' | 'flutterwave';

const QUICK_DEPOSIT_CHIPS = [1000, 2000, 5000, 10000];

export function FundWalletModal({
  isOpen,
  userName,
  currentBalanceKobo,
  onClose,
  onGoSupport,
}: FundWalletModalProps) {
  const [gateway, setGateway] = useState<PaymentGateway>('paystack');
  const [amountNaira, setAmountNaira] = useState<string>('5000');
  const [isInitiating, setIsInitiating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const parsedNaira = Math.round(Number(amountNaira));
  const isValidAmount = Number.isFinite(parsedNaira) && parsedNaira >= 100 && parsedNaira <= 500_000;

  const handleCheckout = async () => {
    if (!isValidAmount || isInitiating) return;
    setErrorMessage(null);
    setIsInitiating(true);

    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        throw new Error('Your session expired. Please sign in again.');
      }

      if (gateway === 'paystack') {
        const res = await fetch('/api/paystack/initialize', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            amount: parsedNaira,
          }),
        });

        const data = (await res.json().catch(() => null)) as {
          authorization_url?: string;
          error?: string;
        } | null;

        if (!res.ok || !data?.authorization_url) {
          throw new Error(data?.error || 'Unable to start Paystack checkout right now.');
        }

        const checkoutUrl = new URL(data.authorization_url);
        if (checkoutUrl.protocol !== 'https:') {
          throw new Error('Received an invalid Paystack checkout URL.');
        }

        window.location.assign(checkoutUrl.toString());
        return;
      }

      const res = await fetch('/api/payments/flutterwave/initiate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          amountNaira: parsedNaira,
          name: userName,
        }),
      });

      const data = (await res.json().catch(() => null)) as {
        link?: string;
        error?: string;
      } | null;

      if (!res.ok || !data?.link) {
        throw new Error(data?.error || 'Unable to start Flutterwave checkout right now.');
      }

      const checkoutUrl = new URL(data.link);
      if (checkoutUrl.protocol !== 'https:') {
        throw new Error('Received an invalid payment checkout URL.');
      }

      window.location.assign(checkoutUrl.toString());
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : `Unable to connect to ${gateway === 'paystack' ? 'Paystack' : 'Flutterwave'} right now.`
      );
      setIsInitiating(false);
    }
  };

  const gatewayLabel = gateway === 'paystack' ? 'Paystack' : 'Flutterwave';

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
            disabled={isInitiating}
            aria-label="Close modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Payment Gateway Selector */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-2">
              Payment Gateway
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isInitiating}
                onClick={() => {
                  setErrorMessage(null);
                  setGateway('paystack');
                }}
                className={`py-2.5 px-3 text-xs font-bold rounded-xl border transition-colors cursor-pointer ${
                  gateway === 'paystack'
                    ? 'bg-[#7C3AED] border-[#7C3AED] text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                }`}
              >
                Paystack
              </button>
              <button
                type="button"
                disabled={isInitiating}
                onClick={() => {
                  setErrorMessage(null);
                  setGateway('flutterwave');
                }}
                className={`py-2.5 px-3 text-xs font-bold rounded-xl border transition-colors cursor-pointer ${
                  gateway === 'flutterwave'
                    ? 'bg-[#7C3AED] border-[#7C3AED] text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                }`}
              >
                Flutterwave
              </button>
            </div>
          </div>

          {/* Quick Deposit Chips */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-2">
              Select Deposit Amount (₦)
            </label>
            <div className="grid grid-cols-4 gap-2">
              {QUICK_DEPOSIT_CHIPS.map((amt) => {
                const active = parsedNaira === amt;
                return (
                  <button
                    key={amt}
                    type="button"
                    disabled={isInitiating}
                    onClick={() => {
                      setErrorMessage(null);
                      setAmountNaira(String(amt));
                    }}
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
              Custom Amount (₦100 – ₦500,000)
            </label>
            <input
              id="custom-ngn-input"
              type="number"
              min={100}
              max={500000}
              step={50}
              disabled={isInitiating}
              value={amountNaira}
              onChange={(e) => {
                setErrorMessage(null);
                setAmountNaira(e.target.value);
              }}
              className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#7C3AED]"
            />
          </div>

          {/* Instant Gateway Verification Notice */}
          <div className="bg-purple-50/70 border border-purple-200/80 rounded-xl p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[#7C3AED]">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Verified {gatewayLabel} Checkout</span>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">
              Pay securely via Bank Transfer, Card, or USSD through {gatewayLabel}. Your wallet for{' '}
              <span className="font-semibold text-slate-900">{userName}</span> is credited
              automatically once the verified server webhook confirms your payment.
            </p>
            <div className="pt-1 flex items-center justify-between text-xs border-t border-purple-200/60">
              <span className="text-slate-500">Deposit amount</span>
              <span className="font-mono font-bold text-slate-900 tabular-nums">
                ₦{isValidAmount ? parsedNaira.toLocaleString('en-NG') : '0'}
              </span>
            </div>
          </div>

          {errorMessage && (
            <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl">
              {errorMessage}
            </div>
          )}

          <div className="space-y-2">
            <button
              type="button"
              disabled={!isValidAmount || isInitiating}
              onClick={() => void handleCheckout()}
              className="w-full py-3.5 px-4 text-sm font-bold text-white bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 disabled:opacity-60 rounded-xl shadow-md shadow-purple-500/20 flex items-center justify-center gap-2 cursor-pointer transition-opacity"
            >
              {isInitiating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Opening {gatewayLabel}...</span>
                </>
              ) : (
                <>
                  <span>
                    Pay ₦{isValidAmount ? parsedNaira.toLocaleString('en-NG') : '0'} with{' '}
                    {gatewayLabel}
                  </span>
                  <ExternalLink className="w-4 h-4" />
                </>
              )}
            </button>

            <div className="flex items-center gap-2">
              {onGoSupport && (
                <button
                  type="button"
                  disabled={isInitiating}
                  onClick={() => {
                    onClose();
                    onGoSupport();
                  }}
                  className="flex-1 py-2.5 px-4 text-xs font-bold text-[#7C3AED] bg-purple-50 hover:bg-purple-100 rounded-xl cursor-pointer transition-colors"
                >
                  Need Help?
                </button>
              )}
              <button
                type="button"
                disabled={isInitiating}
                onClick={onClose}
                className="flex-1 py-2.5 px-4 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
