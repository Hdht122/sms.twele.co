import { useState } from 'react';
import { Server, Settings2, X } from 'lucide-react';

export interface AdminPricingConfig {
  exchangeRateNgn: number;
  markupNgn: number;
  bankName: 'Wema Bank' | 'Moniepoint';
  smsProvider: '5sim' | 'SMS-Activate' | 'Live Relay';
}

interface AdminSettingsModalProps {
  isOpen: boolean;
  config: AdminPricingConfig;
  onClose: () => void;
  onSave: (next: AdminPricingConfig) => void;
}

export function AdminSettingsModal({
  isOpen,
  config,
  onClose,
  onSave,
}: AdminSettingsModalProps) {
  const [exchangeRateNgn, setExchangeRateNgn] = useState(String(config.exchangeRateNgn));
  const [markupNgn, setMarkupNgn] = useState(String(config.markupNgn));
  const [bankName, setBankName] = useState<'Wema Bank' | 'Moniepoint'>(config.bankName);
  const [smsProvider, setSmsProvider] = useState<'5sim' | 'SMS-Activate' | 'Live Relay'>(
    config.smsProvider
  );

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const rate = Math.max(100, Math.min(10000, Number(exchangeRateNgn) || 1650));
    const markup = Math.max(0, Math.min(50000, Number(markupNgn) || 350));
    onSave({
      exchangeRateNgn: rate,
      markupNgn: markup,
      bankName,
      smsProvider,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
      <div
        className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden text-slate-900"
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-settings-title"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-emerald-600" />
            <h2 id="admin-settings-title" className="text-base font-bold font-display text-slate-900">
              Admin Settings &amp; NGN Pricing
            </h2>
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

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="admin-exchange-rate"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                NGN / $1 Rate (₦)
              </label>
              <input
                id="admin-exchange-rate"
                type="number"
                min={100}
                max={10000}
                value={exchangeRateNgn}
                onChange={(e) => setExchangeRateNgn(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label
                htmlFor="admin-profit-markup"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Profit Markup (₦)
              </label>
              <input
                id="admin-profit-markup"
                type="number"
                min={0}
                max={50000}
                value={markupNgn}
                onChange={(e) => setMarkupNgn(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="admin-sms-provider"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                SMS Provider
              </label>
              <select
                id="admin-sms-provider"
                value={smsProvider}
                onChange={(e) =>
                  setSmsProvider(e.target.value as '5sim' | 'SMS-Activate' | 'Live Relay')
                }
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-emerald-500"
              >
                <option value="5sim">5sim</option>
                <option value="SMS-Activate">SMS-Activate</option>
                <option value="Live Relay">Live Relay</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="admin-bank-partner"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Default Bank
              </label>
              <select
                id="admin-bank-partner"
                value={bankName}
                onChange={(e) => setBankName(e.target.value as 'Wema Bank' | 'Moniepoint')}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-emerald-500"
              >
                <option value="Wema Bank">Wema Bank</option>
                <option value="Moniepoint">Moniepoint</option>
              </select>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1.5 text-xs">
            <div className="flex items-center gap-2 font-semibold text-slate-800">
              <Server className="w-3.5 h-3.5 text-emerald-600" />
              <span>Server Environment Keys (.env)</span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Wholesale provider keys (<code className="text-slate-900 font-semibold">SMS_API_KEY</code>) and
              payment keys (<code className="text-slate-900 font-semibold">PAYSTACK_PUBLIC_KEY</code>,{' '}
              <code className="text-slate-900 font-semibold">MONNIFY_API_KEY</code>) are configured securely on
              the server via environment secrets.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 hover:bg-slate-200 rounded-xl cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl cursor-pointer transition-colors"
            >
              Save Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
