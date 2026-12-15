import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bitcoin,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  ExternalLink,
  HelpCircle,
  Landmark,
  Loader2,
  ShieldCheck,
  Smartphone,
  Wand2,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import { formatNaira } from '../lib/catalog';
import { authedFetchJson } from '../lib/authedFetch';
import { toUserFriendlyError } from '../lib/errorFormat';

interface FundWalletModalProps {
  isOpen: boolean;
  userName: string;
  currentBalanceKobo: number;
  bankName: 'Wema Bank' | 'Moniepoint';
  exchangeRateNgn?: number;
  onClose: () => void;
  onGoSupport?: () => void;
}

interface MoniepointAccount {
  accountNumber: string;
  accountName: string;
  bankName: string;
  accountReference: string;
}

type FundingMethod = 'select' | 'moniepoint' | 'crypto' | 'momo';

const QUICK_NGN_CHIPS = [1000, 2000, 5000, 10000];
const QUICK_USD_CHIPS = [5, 10, 25, 50];
const QUICK_GHS_CHIPS = [20, 50, 100, 200];

export function FundWalletModal({
  isOpen,
  userName,
  currentBalanceKobo,
  exchangeRateNgn = 1650,
  onClose,
  onGoSupport,
}: FundWalletModalProps) {
  const [method, setMethod] = useState<FundingMethod>('select');

  // Moniepoint Automated Funding state
  const [monnifyConfigured, setMonnifyConfigured] = useState<boolean>(true);
  const [moniepointAccount, setMoniepointAccount] = useState<MoniepointAccount | null>(null);
  const [isLoadingAccount, setIsLoadingAccount] = useState(false);
  const [showGenerateForm, setShowGenerateForm] = useState(false);
  const [fullName, setFullName] = useState(userName);
  const [idType, setIdType] = useState<'nin' | 'bvn'>('nin');
  const [idNumber, setIdNumber] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [copiedAccount, setCopiedAccount] = useState(false);

  // Paystack NGN Instant checkout inside Nigeria deposit view
  const [showPaystack, setShowPaystack] = useState(false);
  const [amountNaira, setAmountNaira] = useState<string>('5000');
  const [isInitiatingPaystack, setIsInitiatingPaystack] = useState(false);
  const [paystackError, setPaystackError] = useState<string | null>(null);

  // Crypto Transfer (Global • 24/7 • Instant) — Strictly 3 verified coins: USDT (default), LTC, BTC
  const [selectedCryptoCoin, setSelectedCryptoCoin] = useState<'usdt' | 'ltc' | 'btc'>('usdt');
  const [usdtNetwork, setUsdtNetwork] = useState<'usdttrc20' | 'usdtbep20'>('usdttrc20');
  const [amountUsd, setAmountUsd] = useState<string>('10');
  const [isInitiatingCrypto, setIsInitiatingCrypto] = useState(false);
  const [cryptoError, setCryptoError] = useState<string | null>(null);

  // Mobile Money (For Ghana • 24/7 • Instant)
  const [amountGhs, setAmountGhs] = useState<string>('50');
  const [isInitiatingMomo, setIsInitiatingMomo] = useState(false);
  const [momoError, setMomoError] = useState<string | null>(null);

  useEffect(() => {
    setFullName(userName);
  }, [userName]);

  useEffect(() => {
    if (!isOpen) {
      setMethod('select');
      setAccountError(null);
      setPaystackError(null);
      setCryptoError(null);
      setMomoError(null);
      return;
    }

    let active = true;
    setIsLoadingAccount(true);

    (async () => {
      try {
        if (!auth.currentUser || !active) return;
        const { res, data } = await authedFetchJson<{
          configured?: boolean;
          account?: MoniepointAccount | null;
        }>('/api/monnify/virtual-account');
        if (active && res.ok && data) {
          const isMonnifyLive = Boolean(data.configured);
          setMonnifyConfigured(isMonnifyLive);
          if (!isMonnifyLive) {
            setShowPaystack(true);
            setShowGenerateForm(false);
          }
          if (data.account) {
            setMoniepointAccount(data.account);
            setShowGenerateForm(false);
          }
        }
      } catch {
        // Allow retry when user opens Moniepoint card
      } finally {
        if (active) {
          setIsLoadingAccount(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isBusy = isGenerating || isInitiatingPaystack || isInitiatingCrypto || isInitiatingMomo;

  const parsedNaira = Math.round(Number(amountNaira));
  const isValidNaira = Number.isFinite(parsedNaira) && parsedNaira >= 100 && parsedNaira <= 500_000;

  const parsedUsd = Math.round(Number(amountUsd) * 100) / 100;
  const isValidUsd = Number.isFinite(parsedUsd) && parsedUsd >= 2 && parsedUsd <= 1_000;
  const estCryptoNaira = isValidUsd ? Math.round(parsedUsd * exchangeRateNgn) : 0;
  const activePayCurrency = selectedCryptoCoin === 'usdt' ? usdtNetwork : selectedCryptoCoin;
  const activeCryptoLabel =
    selectedCryptoCoin === 'usdt'
      ? usdtNetwork === 'usdttrc20'
        ? 'USDT (TRC20)'
        : 'USDT (BEP20)'
      : selectedCryptoCoin === 'ltc'
        ? 'LTC'
        : 'BTC';

  const parsedGhs = Math.round(Number(amountGhs) * 100) / 100;
  const isValidGhs = Number.isFinite(parsedGhs) && parsedGhs >= 10 && parsedGhs <= 5_000;
  const estMomoNaira = isValidGhs ? Math.round(parsedGhs * 110) : 0;

  const cleanIdDigits = idNumber.replace(/\D/g, '').slice(0, 11);

  const handleCopyAccountNumber = async () => {
    if (!moniepointAccount?.accountNumber) return;
    try {
      await navigator.clipboard.writeText(moniepointAccount.accountNumber);
      setCopiedAccount(true);
      window.setTimeout(() => setCopiedAccount(false), 2000);
    } catch {
      // Ignore clipboard restrictions
    }
  };

  const handleGenerateMoniepointAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGenerating) return;
    setAccountError(null);

    if (fullName.trim().length < 2) {
      setAccountError('Please enter your full name.');
      return;
    }
    if (cleanIdDigits.length !== 11) {
      setAccountError(`Please enter a valid 11-digit ${idType.toUpperCase()}.`);
      return;
    }

    setIsGenerating(true);
    try {
      const { res, data } = await authedFetchJson<{
        account?: MoniepointAccount;
        error?: string;
      }>('/api/monnify/virtual-account', {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName.trim(),
          idType,
          idNumber: cleanIdDigits,
        }),
      });

      if (!res.ok || !data?.account) {
        throw new Error(data?.error || 'Unable to generate your Moniepoint account right now.');
      }

      setMoniepointAccount(data.account);
      setShowGenerateForm(false);
      setIdNumber('');
    } catch (err) {
      setAccountError(
        toUserFriendlyError(err, 'Unable to generate your Moniepoint account right now.')
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handlePaystackCheckout = async () => {
    if (!isValidNaira || isInitiatingPaystack) return;
    setPaystackError(null);
    setIsInitiatingPaystack(true);

    try {
      const { res, data } = await authedFetchJson<{
        authorization_url?: string;
        error?: string;
      }>('/api/paystack/initialize', {
        method: 'POST',
        body: JSON.stringify({ amount: parsedNaira }),
      });

      if (!res.ok || !data?.authorization_url) {
        throw new Error(data?.error || 'Unable to start instant deposit right now.');
      }

      const checkoutUrl = new URL(data.authorization_url);
      if (checkoutUrl.protocol !== 'https:') {
        throw new Error('Received an invalid checkout URL.');
      }

      window.location.assign(checkoutUrl.toString());
    } catch (err) {
      setPaystackError(
        toUserFriendlyError(err, 'Unable to connect to instant checkout right now.')
      );
      setIsInitiatingPaystack(false);
    }
  };

  const handleCryptoCheckout = async () => {
    if (!isValidUsd || isInitiatingCrypto) return;
    setCryptoError(null);
    setIsInitiatingCrypto(true);

    try {
      const { res, data } = await authedFetchJson<{
        invoice_url?: string;
        error?: string;
      }>('/api/crypto/initialize', {
        method: 'POST',
        body: JSON.stringify({
          amountUsd: parsedUsd,
          payCurrency: activePayCurrency,
        }),
      });

      if (!res.ok || !data?.invoice_url) {
        throw new Error(data?.error || 'Unable to start Crypto Transfer checkout right now.');
      }

      const invoiceUrl = new URL(data.invoice_url);
      if (invoiceUrl.protocol !== 'https:') {
        throw new Error('Received an invalid crypto checkout URL.');
      }

      window.location.assign(invoiceUrl.toString());
    } catch (err) {
      setCryptoError(
        toUserFriendlyError(err, 'Unable to connect to crypto gateway right now.')
      );
      setIsInitiatingCrypto(false);
    }
  };

  const handleGhanaMomoCheckout = async () => {
    if (!isValidGhs || isInitiatingMomo) return;
    setMomoError(null);
    setIsInitiatingMomo(true);

    try {
      const { res, data } = await authedFetchJson<{
        authorization_url?: string;
        error?: string;
      }>('/api/paystack/momo/initialize', {
        method: 'POST',
        body: JSON.stringify({ amountGhs: parsedGhs }),
      });

      if (!res.ok || !data?.authorization_url) {
        throw new Error(data?.error || 'Unable to start Ghana Mobile Money checkout right now.');
      }

      const checkoutUrl = new URL(data.authorization_url);
      if (checkoutUrl.protocol !== 'https:') {
        throw new Error('Received an invalid Mobile Money checkout URL.');
      }

      window.location.assign(checkoutUrl.toString());
    } catch (err) {
      setMomoError(
        toUserFriendlyError(err, 'Unable to connect to Mobile Money right now.')
      );
      setIsInitiatingMomo(false);
    }
  };

  const isMoniepointComingSoon = !monnifyConfigured && !moniepointAccount;

  const headerTitle =
    method === 'moniepoint'
      ? isMoniepointComingSoon
        ? 'Nigeria Instant Deposit'
        : 'Moniepoint Bank Transfer'
      : method === 'crypto'
        ? 'Crypto Transfer'
        : method === 'momo'
          ? 'Mobile Money (Ghana)'
          : 'Add Money';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/55 backdrop-blur-xs"
      onClick={() => {
        if (!isBusy) onClose();
      }}
    >
      <div
        className="w-full max-w-md max-h-[92vh] overflow-y-auto bg-[#F7F6FB] border border-purple-100 rounded-t-3xl sm:rounded-3xl shadow-2xl text-slate-900"
        role="dialog"
        aria-modal="true"
        aria-labelledby="fund-wallet-title"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 px-5 py-4 border-b border-purple-100 bg-white/95 backdrop-blur-md">
          <div className="flex items-center gap-2.5 min-w-0">
            {method !== 'select' && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setMethod('select')}
                aria-label="Back to funding methods"
                className="w-9 h-9 rounded-xl bg-purple-50 hover:bg-purple-100 text-[#7C3AED] flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="min-w-0">
              <h2
                id="fund-wallet-title"
                className="text-base font-bold font-display text-slate-900 truncate"
              >
                {headerTitle}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Wallet Balance:{' '}
                <span className="font-mono font-bold text-emerald-600 tabular-nums">
                  {formatNaira(currentBalanceKobo)}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            aria-label="Cancel and return to home"
            className="px-3 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
          >
            <X className="w-3.5 h-3.5" />
            <span>Cancel</span>
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-3.5">
          {/* STEP 1: Choose from 3 Funding Methods */}
          {method === 'select' && (
            <>
              <p className="text-xs font-medium text-slate-500 px-1">
                Choose how you want to fund your Twele SMS wallet:
              </p>

              {/* Option 1: Nigeria Bank & Paystack (with Moniepoint status) */}
              <button
                type="button"
                onClick={() => {
                  if (isMoniepointComingSoon) {
                    setShowPaystack(true);
                  }
                  setMethod('moniepoint');
                }}
                className="w-full text-left bg-white hover:border-[#7C3AED]/50 border border-purple-100 rounded-3xl p-4 shadow-xs transition-all cursor-pointer flex items-center justify-between gap-3 group"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-[#0357EE]/10 border border-[#0357EE]/20 text-[#0357EE] flex items-center justify-center shrink-0">
                    <Landmark className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 font-display">
                      {isMoniepointComingSoon ? 'Nigeria Instant Deposit' : 'Moniepoint Bank Transfer'}
                    </div>
                    <div className="text-[11px] font-semibold text-[#7C3AED] mt-0.5">
                      {isMoniepointComingSoon
                        ? 'Card, Bank Transfer & USSD · Instant'
                        : 'Nigeria • 24/7 • Automated'}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {moniepointAccount
                        ? `Acct: ${moniepointAccount.accountNumber}`
                        : isMoniepointComingSoon
                          ? 'Instant automated wallet credit'
                          : 'Personal account number + Instant Deposit'}
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-[#7C3AED] shrink-0 transition-colors" />
              </button>

              {/* Option 2: Crypto Transfer (Global) */}
              <button
                type="button"
                onClick={() => setMethod('crypto')}
                className="w-full text-left bg-white hover:border-[#7C3AED]/50 border border-purple-100 rounded-3xl p-4 shadow-xs transition-all cursor-pointer flex items-center justify-between gap-3 group"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200/70 text-amber-600 flex items-center justify-center shrink-0">
                    <Bitcoin className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 font-display">
                      Crypto Transfer
                    </div>
                    <div className="text-[11px] font-semibold text-amber-600 mt-0.5">
                      Global • 24/7 • Instant
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      USDT (TRC20/BEP20), LTC, BTC
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-[#7C3AED] shrink-0 transition-colors" />
              </button>

              {/* Option 3: Mobile Money (For Ghana) */}
              <button
                type="button"
                onClick={() => setMethod('momo')}
                className="w-full text-left bg-white hover:border-[#7C3AED]/50 border border-purple-100 rounded-3xl p-4 shadow-xs transition-all cursor-pointer flex items-center justify-between gap-3 group"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200/70 text-emerald-600 flex items-center justify-center shrink-0">
                    <Smartphone className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 font-display">
                      Mobile Money
                    </div>
                    <div className="text-[11px] font-semibold text-emerald-600 mt-0.5">
                      For Ghana • 24/7 • Instant
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      MTN MoMo, Telecel Cash & AirtelTigo
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-[#7C3AED] shrink-0 transition-colors" />
              </button>
            </>
          )}

          {/* METHOD 1: Nigeria Deposit — Paystack Live + Moniepoint Automated Funding */}
          {method === 'moniepoint' && (
            <>
              {isMoniepointComingSoon ? (
                <>
                  {/* Primary Live Option: Instant Naira Deposit */}
                  <div className="bg-white border border-purple-100 rounded-3xl p-5 shadow-xs space-y-4">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-2xl bg-purple-50 border border-purple-200/70 text-[#7C3AED] flex items-center justify-center shrink-0">
                        <ShieldCheck className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-base font-bold text-slate-900 font-display leading-tight">
                          Instant Naira Deposit
                        </h3>
                        <p className="text-[11px] font-semibold text-[#7C3AED] mt-0.5">
                          Card, Bank Transfer &amp; USSD · Credits automatically
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2">
                      {QUICK_NGN_CHIPS.map((amt) => {
                        const active = parsedNaira === amt;
                        return (
                          <button
                            key={amt}
                            type="button"
                            disabled={isInitiatingPaystack}
                            onClick={() => {
                              setPaystackError(null);
                              setAmountNaira(String(amt));
                            }}
                            className={`min-h-[44px] py-2 px-1.5 text-xs font-mono font-bold tabular-nums rounded-xl border transition-colors cursor-pointer ${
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

                    <div>
                      <label
                        htmlFor="custom-ngn-input-primary"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Custom Amount (₦100 – ₦500,000)
                      </label>
                      <input
                        id="custom-ngn-input-primary"
                        type="number"
                        min={100}
                        max={500000}
                        step={50}
                        disabled={isInitiatingPaystack}
                        value={amountNaira}
                        onChange={(e) => {
                          setPaystackError(null);
                          setAmountNaira(e.target.value);
                        }}
                        className="w-full px-3.5 py-2.5 text-base sm:text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#7C3AED]"
                      />
                    </div>

                    {paystackError && (
                      <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl">
                        {paystackError}
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={!isValidNaira || isInitiatingPaystack}
                      onClick={() => void handlePaystackCheckout()}
                      className="w-full min-h-[48px] py-3.5 px-4 text-sm font-bold text-white bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 disabled:opacity-60 rounded-2xl shadow-md shadow-purple-500/20 flex items-center justify-center gap-2 cursor-pointer transition-opacity"
                    >
                      {isInitiatingPaystack ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Opening Checkout...</span>
                        </>
                      ) : (
                        <>
                          <span>
                            Deposit ₦{isValidNaira ? parsedNaira.toLocaleString('en-NG') : '0'}
                          </span>
                          <ExternalLink className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="bg-white border border-purple-100 rounded-3xl p-5 shadow-xs space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-2xl bg-[#0357EE]/10 border border-[#0357EE]/20 flex items-center justify-center shrink-0">
                          <span className="text-xs font-extrabold tracking-tight text-[#0357EE] font-display">
                            MP
                          </span>
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-base font-bold text-slate-900 font-display leading-tight">
                            Moniepoint Bank
                          </h3>
                          <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#E11D74] mt-0.5">
                            AUTOMATED FUNDING
                          </p>
                        </div>
                      </div>
                      <div className="w-10 h-10 rounded-full bg-pink-50 text-[#E11D74] flex items-center justify-center shrink-0">
                        <Landmark className="w-4 h-4" />
                      </div>
                    </div>

                    {isLoadingAccount ? (
                      <div className="py-5 flex items-center justify-center gap-2 text-xs text-slate-500">
                        <Loader2 className="w-4 h-4 animate-spin text-[#7C3AED]" />
                        <span>Checking your Moniepoint account...</span>
                      </div>
                    ) : moniepointAccount ? (
                      <div className="space-y-3">
                        <div className="bg-gradient-to-br from-[#5B21B6] via-[#7C3AED] to-[#E11D74] rounded-2xl p-4 text-white space-y-3 shadow-md shadow-purple-500/20">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-purple-100">
                              {moniepointAccount.bankName}
                            </span>
                            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-white/15 text-white">
                              Active
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <div className="font-mono text-2xl font-bold tracking-wider tabular-nums">
                              {moniepointAccount.accountNumber}
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleCopyAccountNumber()}
                              className="px-3 py-1.5 rounded-xl bg-white text-[#6D28D9] text-xs font-bold flex items-center gap-1.5 shrink-0 hover:bg-purple-50 cursor-pointer transition-colors"
                            >
                              {copiedAccount ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </div>

                          <div className="pt-2 border-t border-white/15 flex items-center justify-between text-xs">
                            <span className="text-purple-100">Account Name</span>
                            <span className="font-semibold truncate max-w-[65%]">
                              {moniepointAccount.accountName}
                            </span>
                          </div>
                        </div>

                        <p className="text-[11px] text-slate-500 text-center">
                          Transfer any amount to this account—your wallet credits automatically.
                        </p>
                      </div>
                    ) : !showGenerateForm ? (
                      <div className="space-y-3">
                        <button
                          type="button"
                          onClick={() => {
                            setAccountError(null);
                            setShowGenerateForm(true);
                          }}
                          className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#7C1D5F] to-[#9D174D] hover:opacity-95 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md shadow-pink-900/15 cursor-pointer transition-opacity"
                        >
                          <Wand2 className="w-4 h-4" />
                          <span>Generate Account</span>
                        </button>
                        <p className="text-[11px] text-slate-500 text-center">
                          Create your permanent Moniepoint account number in your name for instant
                          transfers.
                        </p>
                      </div>
                    ) : (
                      <form onSubmit={handleGenerateMoniepointAccount} className="space-y-3 pt-1">
                        <div className="space-y-1">
                          <label
                            htmlFor="moniepoint-fullname"
                            className="block text-[11px] font-bold uppercase tracking-wider text-slate-600"
                          >
                            Account Full Name
                          </label>
                          <input
                            id="moniepoint-fullname"
                            type="text"
                            required
                            disabled={isGenerating}
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            placeholder="Enter your full legal name"
                            className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#7C3AED]"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <label
                              htmlFor="moniepoint-kyc-id"
                              className="block text-[11px] font-bold uppercase tracking-wider text-slate-600"
                            >
                              Verification ID (CBN Requirement)
                            </label>
                            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-bold">
                              <button
                                type="button"
                                disabled={isGenerating}
                                onClick={() => setIdType('nin')}
                                className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                                  idType === 'nin'
                                    ? 'bg-white text-[#7C3AED] shadow-xs'
                                    : 'text-slate-500'
                                }`}
                              >
                                NIN
                              </button>
                              <button
                                type="button"
                                disabled={isGenerating}
                                onClick={() => setIdType('bvn')}
                                className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                                  idType === 'bvn'
                                    ? 'bg-white text-[#7C3AED] shadow-xs'
                                    : 'text-slate-500'
                                }`}
                              >
                                BVN
                              </button>
                            </div>
                          </div>
                          <input
                            id="moniepoint-kyc-id"
                            type="text"
                            inputMode="numeric"
                            maxLength={11}
                            required
                            disabled={isGenerating}
                            value={cleanIdDigits}
                            onChange={(e) =>
                              setIdNumber(e.target.value.replace(/\D/g, '').slice(0, 11))
                            }
                            placeholder={`Enter 11-digit ${idType.toUpperCase()}`}
                            className="w-full px-3.5 py-2.5 text-base sm:text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#7C3AED]"
                          />
                          <p className="text-[11px] text-slate-500 leading-snug">
                            Required once by CBN/Monnify to issue your personal Moniepoint account.
                            Never stored on our servers.
                          </p>
                        </div>

                        {accountError && (
                          <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl">
                            {accountError}
                          </div>
                        )}

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isGenerating}
                            onClick={() => {
                              setShowGenerateForm(false);
                              setAccountError(null);
                            }}
                            className="px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                          >
                            Back
                          </button>
                          <button
                            type="submit"
                            disabled={isGenerating}
                            className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-[#7C1D5F] to-[#9D174D] hover:opacity-95 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                          >
                            {isGenerating ? (
                              <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>Generating...</span>
                              </>
                            ) : (
                              <>
                                <Wand2 className="w-4 h-4" />
                                <span>Create Moniepoint Account</span>
                              </>
                            )}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>

                  {/* How to Fund Your Wallet */}
                  <div className="space-y-2 pt-0.5">
                    <div className="flex items-center gap-2 px-1">
                      <HelpCircle className="w-4 h-4 text-[#E11D74]" />
                      <h4 className="text-sm font-bold text-slate-900 font-display">
                        How to Fund Your Wallet
                      </h4>
                    </div>
                    <div className="space-y-2">
                      {[
                        'Generate & copy your dedicated Moniepoint account number above.',
                        'Transfer any amount from any Nigerian bank app (OPay, Kuda, GTBank, PalmPay, etc.).',
                        'Your Twele SMS balance updates automatically within seconds.',
                      ].map((step, idx) => (
                        <div
                          key={step}
                          className="bg-white border border-purple-100/80 rounded-2xl px-3.5 py-2.5 flex items-start gap-3"
                        >
                          <span className="w-6 h-6 rounded-lg bg-pink-50 text-[#E11D74] text-xs font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <p className="text-xs text-slate-600 leading-relaxed">{step}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Collapsible Paystack NGN Instant Checkout */}
                  <div className="bg-white border border-purple-100 rounded-2xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowPaystack((prev) => !prev)}
                      className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-purple-50/40 cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-2.5">
                        <ShieldCheck className="w-4 h-4 text-[#7C3AED] shrink-0" />
                        <div>
                          <div className="text-xs font-bold text-slate-900">
                            Or Deposit Instantly
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Card, USSD, or one-time Naira transfer
                          </div>
                        </div>
                      </div>
                      {showPaystack ? (
                        <ChevronUp className="w-4 h-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-400" />
                      )}
                    </button>

                    {showPaystack && (
                      <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-3">
                        <div className="grid grid-cols-4 gap-2">
                          {QUICK_NGN_CHIPS.map((amt) => {
                            const active = parsedNaira === amt;
                            return (
                              <button
                                key={amt}
                                type="button"
                                disabled={isInitiatingPaystack}
                                onClick={() => {
                                  setPaystackError(null);
                                  setAmountNaira(String(amt));
                                }}
                                className={`py-2 px-1.5 text-xs font-mono font-bold rounded-xl border transition-colors cursor-pointer ${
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

                        <div>
                          <label
                            htmlFor="custom-ngn-input"
                            className="block text-[11px] font-medium text-slate-600 mb-1"
                          >
                            Custom Amount (₦100 – ₦500,000)
                          </label>
                          <input
                            id="custom-ngn-input"
                            type="number"
                            min={100}
                            max={500000}
                            step={50}
                            disabled={isInitiatingPaystack}
                            value={amountNaira}
                            onChange={(e) => {
                              setPaystackError(null);
                              setAmountNaira(e.target.value);
                            }}
                            className="w-full px-3.5 py-2.5 text-base sm:text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#7C3AED]"
                          />
                        </div>

                        {paystackError && (
                          <div className="p-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl">
                            {paystackError}
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={!isValidNaira || isInitiatingPaystack}
                          onClick={() => void handlePaystackCheckout()}
                          className="w-full py-3 px-4 text-xs font-bold text-white bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 disabled:opacity-60 rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                        >
                          {isInitiatingPaystack ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>Opening Checkout...</span>
                            </>
                          ) : (
                            <>
                              <span>
                                Deposit ₦{isValidNaira ? parsedNaira.toLocaleString('en-NG') : '0'}
                              </span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </>
          )}

          {/* METHOD 2: Crypto Transfer (Global • 24/7 • Instant) */}
          {method === 'crypto' && (
            <div className="bg-white border border-purple-100 rounded-3xl p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200/70 text-amber-600 flex items-center justify-center shrink-0">
                    <Bitcoin className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900 font-display leading-tight">
                      Crypto Transfer
                    </h3>
                    <p className="text-[11px] font-bold text-amber-600 mt-0.5">
                      Global • 24/7 • Instant
                    </p>
                  </div>
                </div>
              </div>

              {/* Strictly 3 Verified Coins: USDT (Default), LTC, BTC */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700">
                  Select Cryptocurrency
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'usdt', label: 'USDT', sub: 'Default' },
                      { id: 'ltc', label: 'LTC', sub: 'Litecoin' },
                      { id: 'btc', label: 'BTC', sub: 'Bitcoin' },
                    ] as const
                  ).map((coin) => {
                    const active = selectedCryptoCoin === coin.id;
                    return (
                      <button
                        key={coin.id}
                        type="button"
                        disabled={isInitiatingCrypto}
                        onClick={() => {
                          setCryptoError(null);
                          setSelectedCryptoCoin(coin.id);
                        }}
                        className={`min-h-[48px] py-2 px-2 rounded-xl border text-center transition-colors cursor-pointer ${
                          active
                            ? 'bg-purple-50 border-[#7C3AED] text-[#7C3AED] shadow-xs'
                            : 'bg-slate-50 border-slate-200 text-slate-800 hover:border-slate-300'
                        }`}
                      >
                        <div className="text-xs font-bold font-mono">{coin.label}</div>
                        <div
                          className={`text-[10px] font-medium ${
                            active ? 'text-[#7C3AED]' : 'text-slate-500'
                          }`}
                        >
                          {coin.sub}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {selectedCryptoCoin === 'usdt' && (
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200">
                    <button
                      type="button"
                      disabled={isInitiatingCrypto}
                      onClick={() => {
                        setCryptoError(null);
                        setUsdtNetwork('usdttrc20');
                      }}
                      className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                        usdtNetwork === 'usdttrc20'
                          ? 'bg-white text-[#7C3AED] shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      TRC20 (Default)
                    </button>
                    <button
                      type="button"
                      disabled={isInitiatingCrypto}
                      onClick={() => {
                        setCryptoError(null);
                        setUsdtNetwork('usdtbep20');
                      }}
                      className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                        usdtNetwork === 'usdtbep20'
                          ? 'bg-white text-[#7C3AED] shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      BEP20 (BSC)
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-2">
                  Select Deposit Amount (USD)
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {QUICK_USD_CHIPS.map((usd) => {
                    const active = parsedUsd === usd;
                    return (
                      <button
                        key={usd}
                        type="button"
                        disabled={isInitiatingCrypto}
                        onClick={() => {
                          setCryptoError(null);
                          setAmountUsd(String(usd));
                        }}
                        className={`min-h-[44px] py-2 px-2 text-xs font-mono font-bold rounded-xl border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#7C3AED] border-[#7C3AED] text-white'
                            : 'bg-slate-50 border-slate-200 text-slate-800 hover:border-slate-300'
                        }`}
                      >
                        ${usd}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="custom-usd-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Custom Amount ($2 – $1,000 USD)
                </label>
                <input
                  id="custom-usd-input"
                  type="number"
                  min={2}
                  max={1000}
                  step={1}
                  disabled={isInitiatingCrypto}
                  value={amountUsd}
                  onChange={(e) => {
                    setCryptoError(null);
                    setAmountUsd(e.target.value);
                  }}
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#7C3AED]"
                />
              </div>

              <div className="bg-amber-50/70 border border-amber-200/80 rounded-2xl p-3.5 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600">Selected Coin</span>
                  <span className="font-bold text-slate-900">{activeCryptoLabel}</span>
                </div>
                <div className="flex items-center justify-between text-xs pt-1 border-t border-amber-200/60">
                  <span className="text-slate-600">Estimated Wallet Credit</span>
                  <span className="font-mono font-bold text-emerald-700 tabular-nums">
                    ₦{estCryptoNaira.toLocaleString('en-NG')}
                  </span>
                </div>
              </div>

              {cryptoError && (
                <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl">
                  {cryptoError}
                </div>
              )}

              <button
                type="button"
                disabled={!isValidUsd || isInitiatingCrypto}
                onClick={() => void handleCryptoCheckout()}
                className="w-full min-h-[48px] py-3.5 px-4 text-sm font-bold text-white bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 disabled:opacity-60 rounded-2xl shadow-md shadow-purple-500/20 flex items-center justify-center gap-2 cursor-pointer transition-opacity"
              >
                {isInitiatingCrypto ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Creating {selectedCryptoCoin.toUpperCase()} Invoice...</span>
                  </>
                ) : (
                  <>
                    <span>
                      Pay ${isValidUsd ? parsedUsd : 0} with {activeCryptoLabel}
                    </span>
                    <ExternalLink className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          )}

          {/* METHOD 3: Mobile Money (For Ghana • 24/7 • Instant) */}
          {method === 'momo' && (
            <div className="bg-white border border-purple-100 rounded-3xl p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200/70 text-emerald-600 flex items-center justify-center shrink-0">
                    <Smartphone className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900 font-display leading-tight">
                      Mobile Money
                    </h3>
                    <p className="text-[11px] font-bold text-emerald-600 mt-0.5">
                      For Ghana • 24/7 • Instant
                    </p>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-2">
                  Select Deposit Amount (GH₵)
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {QUICK_GHS_CHIPS.map((ghs) => {
                    const active = parsedGhs === ghs;
                    return (
                      <button
                        key={ghs}
                        type="button"
                        disabled={isInitiatingMomo}
                        onClick={() => {
                          setMomoError(null);
                          setAmountGhs(String(ghs));
                        }}
                        className={`py-2 px-1.5 text-xs font-mono font-bold rounded-xl border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#7C3AED] border-[#7C3AED] text-white'
                            : 'bg-slate-50 border-slate-200 text-slate-800 hover:border-slate-300'
                        }`}
                      >
                        GH₵{ghs}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="custom-ghs-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Custom Amount (GH₵10 – GH₵5,000)
                </label>
                <input
                  id="custom-ghs-input"
                  type="number"
                  min={10}
                  max={5000}
                  step={5}
                  disabled={isInitiatingMomo}
                  value={amountGhs}
                  onChange={(e) => {
                    setMomoError(null);
                    setAmountGhs(e.target.value);
                  }}
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#7C3AED]"
                />
              </div>

              <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-3.5 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600">Networks Supported</span>
                  <span className="font-bold text-slate-900">MTN, Telecel, AT Money</span>
                </div>
                <div className="flex items-center justify-between text-xs pt-1 border-t border-emerald-200/60">
                  <span className="text-slate-600">Estimated Wallet Credit</span>
                  <span className="font-mono font-bold text-emerald-700 tabular-nums">
                    ₦{estMomoNaira.toLocaleString('en-NG')}
                  </span>
                </div>
              </div>

              {momoError && (
                <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl">
                  {momoError}
                </div>
              )}

              <button
                type="button"
                disabled={!isValidGhs || isInitiatingMomo}
                onClick={() => void handleGhanaMomoCheckout()}
                className="w-full py-3.5 px-4 text-sm font-bold text-white bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 disabled:opacity-60 rounded-2xl shadow-md shadow-purple-500/20 flex items-center justify-center gap-2 cursor-pointer transition-opacity"
              >
                {isInitiatingMomo ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Opening Mobile Money...</span>
                  </>
                ) : (
                  <>
                    <span>Pay GH₵{isValidGhs ? parsedGhs : 0} with Mobile Money</span>
                    <ExternalLink className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          )}

          <div className="space-y-2 pt-1">
            {onGoSupport && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  onClose();
                  onGoSupport();
                }}
                className="w-full py-2.5 px-4 text-xs font-bold text-[#7C3AED] bg-white border border-purple-100 hover:bg-purple-50 rounded-xl cursor-pointer transition-colors disabled:opacity-50"
              >
                Need Help With Funding? Contact Support
              </button>
            )}

            <button
              type="button"
              disabled={isBusy}
              onClick={onClose}
              className="w-full py-3 px-4 text-xs font-bold text-slate-700 bg-slate-200/80 hover:bg-slate-200 rounded-xl cursor-pointer transition-colors disabled:opacity-50"
            >
              Cancel &amp; Back to Home
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
