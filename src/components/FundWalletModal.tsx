import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Coins,
  Copy,
  ExternalLink,
  HelpCircle,
  Landmark,
  Loader2,
  RefreshCw,
  Share2,
  ShieldCheck,
  Smartphone,
  Wand2,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import { formatNaira } from '../lib/catalog';
import { authedFetchJson } from '../lib/authedFetch';
import { toUserFriendlyError } from '../lib/errorFormat';
import { playSuccessDing, primeNotificationAudio } from '../lib/soundEffects';

interface FundWalletModalProps {
  isOpen: boolean;
  userName: string;
  currentBalanceKobo: number;
  bankName: 'Wema Bank' | 'Moniepoint';
  exchangeRateNgn?: number;
  titleOverride?: string;
  balanceLabel?: string;
  ownerMode?: boolean;
  onClose: () => void;
  onGoSupport?: () => void;
  onDepositActivity?: () => void;
}

interface MoniepointAccount {
  accountNumber: string;
  accountName: string;
  bankName: string;
  accountReference: string;
}

type FundingMethod = 'select' | 'moniepoint' | 'crypto' | 'momo';
type CryptoCoinId = 'usdc' | 'usdt' | 'ltc';
type UsdcNetworkId = 'usdcbsc' | 'usdcsol';
type UsdtNetworkId = 'usdtbsc' | 'usdttrc20';

interface GeneratedCryptoDeposit {
  paymentId: string;
  orderId: string;
  payAddress: string;
  payAmount: number;
  payCurrency: string;
  coin: CryptoCoinId;
  networkLabel: string;
  amountUsd: number;
  creditAmountNaira: number;
  paymentStatus: string;
  credited?: boolean;
  expiresAt: string | null;
}

const QUICK_NGN_CHIPS = [1000, 2000, 5000, 10000];
const QUICK_CRYPTO_NGN_CHIPS = [5000, 10000, 25000, 50000];
const QUICK_GHS_CHIPS = [20, 50, 100, 200];

export function FundWalletModal({
  isOpen,
  userName,
  currentBalanceKobo,
  exchangeRateNgn = 1650,
  titleOverride,
  balanceLabel,
  ownerMode = false,
  onClose,
  onGoSupport,
  onDepositActivity,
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
  const [paystackChannel, setPaystackChannel] = useState<'bank_transfer' | 'card'>('bank_transfer');
  const [amountNaira, setAmountNaira] = useState<string>('5000');
  const [isInitiatingPaystack, setIsInitiatingPaystack] = useState(false);
  const [paystackError, setPaystackError] = useState<string | null>(null);
  const [directBankTransfer, setDirectBankTransfer] = useState<{
    reference: string;
    amount: number;
    bankName: string;
    accountNumber: string;
    accountName: string;
    expiresAt: string | null;
  } | null>(null);
  const [copiedDirectBankAccount, setCopiedDirectBankAccount] = useState(false);
  const [isVerifyingBankTransfer, setIsVerifyingBankTransfer] = useState(false);
  const [isBankTransferCredited, setIsBankTransferCredited] = useState(false);
  const [bankTransferStatus, setBankTransferStatus] = useState<{
    tone: 'info' | 'success' | 'error';
    text: string;
  } | null>(null);

  // Crypto Transfer (Global • 24/7 • Instant) — Strictly 3 verified coins: USDC, USDT, LTC (BTC removed)
  const [selectedCryptoCoin, setSelectedCryptoCoin] = useState<CryptoCoinId>('usdc');
  const [usdcNetwork, setUsdcNetwork] = useState<UsdcNetworkId>('usdcbsc');
  const [usdtNetwork, setUsdtNetwork] = useState<UsdtNetworkId>('usdtbsc');
  const [cryptoAmountNaira, setCryptoAmountNaira] = useState<string>('10000');
  const [isInitiatingCrypto, setIsInitiatingCrypto] = useState(false);
  const [cryptoError, setCryptoError] = useState<string | null>(null);
  const [generatedDeposit, setGeneratedDeposit] = useState<GeneratedCryptoDeposit | null>(null);
  const [cryptoQrDataUrl, setCryptoQrDataUrl] = useState<string | null>(null);
  const [copiedCryptoAddress, setCopiedCryptoAddress] = useState(false);
  const [copiedCryptoAmount, setCopiedCryptoAmount] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [isCheckingCryptoStatus, setIsCheckingCryptoStatus] = useState(false);
  const [openSafetyPanel, setOpenSafetyPanel] = useState<'networks' | 'fees' | null>('networks');

  // Mobile Money (For Ghana • 24/7 • Instant)
  const [amountGhs, setAmountGhs] = useState<string>('50');
  const [isInitiatingMomo, setIsInitiatingMomo] = useState(false);
  const [momoError, setMomoError] = useState<string | null>(null);

  useEffect(() => {
    setFullName(userName);
  }, [userName]);

  useEffect(() => {
    if (!generatedDeposit?.payAddress) {
      setCryptoQrDataUrl(null);
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(generatedDeposit.payAddress, {
      width: 240,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setCryptoQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setCryptoQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [generatedDeposit?.payAddress]);

  useEffect(() => {
    if (!isOpen) {
      setMethod('select');
      setAccountError(null);
      setPaystackError(null);
      setDirectBankTransfer(null);
      setCopiedDirectBankAccount(false);
      setIsBankTransferCredited(false);
      setBankTransferStatus(null);
      setCryptoError(null);
      setGeneratedDeposit(null);
      setCryptoQrDataUrl(null);
      setShareFeedback(null);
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

  // Auto-check Paystack Bank Transfer every 5 seconds & immediately when user returns from bank app
  useEffect(() => {
    if (!isOpen || !directBankTransfer?.reference || isBankTransferCredited) return;

    let cancelled = false;
    let inFlight = false;
    const ref = directBankTransfer.reference;
    const expectedAmount = directBankTransfer.amount;

    const checkTransfer = async () => {
      if (cancelled || inFlight) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      inFlight = true;
      try {
        const { res, data } = await authedFetchJson<{
          credited?: boolean;
          amount?: number;
          message?: string;
        }>('/api/paystack/verify', {
          method: 'POST',
          body: JSON.stringify({ reference: ref }),
        });

        if (!cancelled && res.ok && data?.credited) {
          setIsBankTransferCredited(true);
          playSuccessDing();
          const amt = Number(data.amount ?? expectedAmount);
          setBankTransferStatus({
            tone: 'success',
            text:
              data.message ||
              `₦${amt.toLocaleString('en-NG')} has been confirmed and credited to your wallet!`,
          });
          onDepositActivity?.();
        }
      } catch {
        // Silent retry on next tick or user return
      } finally {
        inFlight = false;
      }
    };

    const intervalId = window.setInterval(() => {
      void checkTransfer();
    }, 5_000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void checkTransfer();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [
    isOpen,
    directBankTransfer?.reference,
    directBankTransfer?.amount,
    isBankTransferCredited,
    onDepositActivity,
  ]);

  if (!isOpen) return null;

  const isBusy = isGenerating || isInitiatingPaystack || isInitiatingCrypto || isInitiatingMomo;

  const parsedNaira = Math.round(Number(amountNaira));
  const isValidNaira = Number.isFinite(parsedNaira) && parsedNaira >= 100 && parsedNaira <= 500_000;

  const minCryptoNaira = Math.ceil(2 * exchangeRateNgn);
  const maxCryptoNaira = Math.floor(1_000 * exchangeRateNgn);
  const parsedCryptoNaira = Math.round(Number(cryptoAmountNaira));
  const estCryptoUsd =
    Number.isFinite(parsedCryptoNaira) && parsedCryptoNaira > 0
      ? Math.round((parsedCryptoNaira / exchangeRateNgn) * 100) / 100
      : 0;
  const isValidCryptoNaira =
    Number.isFinite(parsedCryptoNaira) &&
    parsedCryptoNaira >= minCryptoNaira &&
    parsedCryptoNaira <= maxCryptoNaira;

  const activePayCurrency =
    selectedCryptoCoin === 'usdc'
      ? usdcNetwork
      : selectedCryptoCoin === 'usdt'
        ? usdtNetwork
        : 'ltc';

  const activeNetworkName =
    selectedCryptoCoin === 'usdc'
      ? usdcNetwork === 'usdcbsc'
        ? 'BEP20'
        : 'Solana'
      : selectedCryptoCoin === 'usdt'
        ? usdtNetwork === 'usdtbsc'
          ? 'BEP20'
          : 'TRC20'
        : 'Litecoin';

  const activeCryptoLabel =
    selectedCryptoCoin === 'usdc'
      ? `USDC (${activeNetworkName})`
      : selectedCryptoCoin === 'usdt'
        ? `USDT (${activeNetworkName})`
        : 'LTC (Litecoin)';

  const supportedNetworksText =
    selectedCryptoCoin === 'usdc'
      ? 'BEP20 (BNB Smart Chain) and Solana'
      : selectedCryptoCoin === 'usdt'
        ? 'BEP20 (BNB Smart Chain) and TRC20 (TRON)'
        : 'Litecoin (LTC)';

  const getDepositInstructionText = (coin: CryptoCoinId, networkLabel: string): string => {
    if (coin === 'usdc') {
      return `Only send USDC on the ${networkLabel} network to this address. Your deposit will appear in your USDC wallet within minutes`;
    }
    if (coin === 'usdt') {
      return `Only send USDT on the ${networkLabel} network to this address. Your deposit will appear in your USDT wallet within minutes`;
    }
    return 'Only send LTC on the Litecoin network to this address. Your deposit will appear in your wallet within minutes';
  };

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

  const handlePaystackCheckout = async (channelOverride?: 'bank_transfer' | 'card') => {
    if (!isValidNaira || isInitiatingPaystack) return;
    const selectedChannel = channelOverride ?? paystackChannel;
    primeNotificationAudio();
    setPaystackError(null);
    setBankTransferStatus(null);
    setIsInitiatingPaystack(true);

    try {
      const { res, data } = await authedFetchJson<{
        mode?: 'bank_transfer' | 'checkout';
        authorization_url?: string;
        reference?: string;
        amount?: number;
        bankName?: string;
        accountNumber?: string;
        accountName?: string;
        expiresAt?: string | null;
        error?: string;
      }>('/api/paystack/initialize', {
        method: 'POST',
        body: JSON.stringify({
          amount: parsedNaira,
          channels: [selectedChannel],
          paymentMethod: selectedChannel,
        }),
      });

      if (!res.ok || !data) {
        throw new Error(data?.error || 'Unable to start instant deposit right now.');
      }

      if (data.mode === 'bank_transfer' && data.accountNumber && data.reference) {
        setIsBankTransferCredited(false);
        setDirectBankTransfer({
          reference: data.reference,
          amount: Number(data.amount ?? parsedNaira),
          bankName: data.bankName || 'Wema Bank',
          accountNumber: data.accountNumber,
          accountName: data.accountName || 'Paystack - Twele SMS',
          expiresAt: data.expiresAt ?? null,
        });
        setIsInitiatingPaystack(false);
        onDepositActivity?.();
        return;
      }

      if (!data.authorization_url) {
        throw new Error(data.error || 'Unable to start instant deposit right now.');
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

  const handleCopyDirectBankAccount = async () => {
    if (!directBankTransfer?.accountNumber) return;
    try {
      await navigator.clipboard.writeText(directBankTransfer.accountNumber);
      setCopiedDirectBankAccount(true);
      window.setTimeout(() => setCopiedDirectBankAccount(false), 2000);
    } catch {
      // Ignore clipboard restrictions
    }
  };

  const handleConfirmBankTransferSent = async () => {
    if (!directBankTransfer?.reference || isVerifyingBankTransfer) return;
    setIsVerifyingBankTransfer(true);
    setBankTransferStatus(null);

    try {
      const { res, data } = await authedFetchJson<{
        credited?: boolean;
        alreadyProcessed?: boolean;
        amount?: number;
        message?: string;
        error?: string;
      }>('/api/paystack/verify', {
        method: 'POST',
        body: JSON.stringify({ reference: directBankTransfer.reference }),
      });

      if (!res.ok) {
        throw new Error(data?.error || 'Unable to verify your transfer right now.');
      }

      if (data?.credited) {
        setIsBankTransferCredited(true);
        playSuccessDing();
        setBankTransferStatus({
          tone: 'success',
          text:
            data.message ||
            `₦${directBankTransfer.amount.toLocaleString('en-NG')} has been credited to your wallet!`,
        });
        onDepositActivity?.();
      } else {
        setBankTransferStatus({
          tone: 'info',
          text:
            data?.message ||
            'We have not received confirmation from your bank yet. Please wait 30–60 seconds and tap again.',
        });
      }
    } catch (err) {
      setBankTransferStatus({
        tone: 'error',
        text: toUserFriendlyError(
          err,
          'Unable to check transfer confirmation right now. Please try again.'
        ),
      });
    } finally {
      setIsVerifyingBankTransfer(false);
    }
  };

  const handleGenerateCryptoDeposit = async (override?: {
    coin?: CryptoCoinId;
    payCurrency?: string;
    networkLabel?: string;
  }) => {
    if (!isValidCryptoNaira || isInitiatingCrypto) return;
    const coin = override?.coin ?? selectedCryptoCoin;
    const payCurrency = override?.payCurrency ?? activePayCurrency;
    const networkLabel = override?.networkLabel ?? activeNetworkName;

    setCryptoError(null);
    setShareFeedback(null);
    setIsInitiatingCrypto(true);

    try {
      const { res, data } = await authedFetchJson<{
        paymentId?: string;
        orderId?: string;
        payAddress?: string;
        payAmount?: number;
        payCurrency?: string;
        network?: string;
        paymentStatus?: string;
        amountUsd?: number;
        creditAmountNaira?: number;
        expiresAt?: string | null;
        error?: string;
      }>('/api/crypto/initialize', {
        method: 'POST',
        body: JSON.stringify({
          amountNaira: parsedCryptoNaira,
          payCurrency,
        }),
      });

      if (!res.ok || !data?.payAddress || !data?.paymentId || !data?.orderId) {
        throw new Error(data?.error || 'Unable to generate crypto deposit address right now.');
      }

      setGeneratedDeposit({
        paymentId: data.paymentId,
        orderId: data.orderId,
        payAddress: data.payAddress,
        payAmount: Number(data.payAmount ?? estCryptoUsd),
        payCurrency: data.payCurrency || payCurrency,
        coin,
        networkLabel,
        amountUsd: Number(data.amountUsd ?? estCryptoUsd),
        creditAmountNaira: Number(data.creditAmountNaira ?? parsedCryptoNaira),
        paymentStatus: data.paymentStatus || 'waiting',
        credited: false,
        expiresAt: data.expiresAt ?? null,
      });
      onDepositActivity?.();
    } catch (err) {
      setCryptoError(
        toUserFriendlyError(err, 'Unable to connect to NOWPayments gateway right now.')
      );
    } finally {
      setIsInitiatingCrypto(false);
    }
  };

  const handleCopyCryptoAddress = async () => {
    if (!generatedDeposit?.payAddress) return;
    try {
      await navigator.clipboard.writeText(generatedDeposit.payAddress);
      setCopiedCryptoAddress(true);
      window.setTimeout(() => setCopiedCryptoAddress(false), 2000);
    } catch {
      // Ignore clipboard restrictions
    }
  };

  const handleCopyCryptoAmount = async () => {
    if (!generatedDeposit) return;
    try {
      await navigator.clipboard.writeText(String(generatedDeposit.payAmount));
      setCopiedCryptoAmount(true);
      window.setTimeout(() => setCopiedCryptoAmount(false), 2000);
    } catch {
      // Ignore clipboard restrictions
    }
  };

  const handleShareCryptoAddress = async () => {
    if (!generatedDeposit) return;
    const coinSymbol = generatedDeposit.coin.toUpperCase();
    const shareText = `TweleSMS ${coinSymbol} (${generatedDeposit.networkLabel}) Deposit\nAmount: ${generatedDeposit.payAmount} ${coinSymbol}\nAddress: ${generatedDeposit.payAddress}`;
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({
          title: `${coinSymbol} (${generatedDeposit.networkLabel}) Deposit Address`,
          text: shareText,
        });
        setShareFeedback('Shared');
        window.setTimeout(() => setShareFeedback(null), 2000);
        return;
      }
      await navigator.clipboard.writeText(shareText);
      setShareFeedback('Copied details to share');
      window.setTimeout(() => setShareFeedback(null), 2200);
    } catch {
      try {
        await navigator.clipboard.writeText(shareText);
        setShareFeedback('Copied details to share');
        window.setTimeout(() => setShareFeedback(null), 2200);
      } catch {
        // Ignore user cancel
      }
    }
  };

  const handleCheckCryptoStatus = async () => {
    if (!generatedDeposit || isCheckingCryptoStatus) return;
    primeNotificationAudio();
    const wasCredited = Boolean(generatedDeposit.credited);
    setIsCheckingCryptoStatus(true);
    setCryptoError(null);
    try {
      const { res, data } = await authedFetchJson<{
        paymentStatus?: string;
        credited?: boolean;
        error?: string;
      }>(`/api/crypto/payment/${encodeURIComponent(generatedDeposit.paymentId)}`);
      if (!res.ok) {
        throw new Error(data?.error || 'Unable to check payment status right now.');
      }
      if (!wasCredited && data.credited) {
        playSuccessDing();
        onDepositActivity?.();
      }
      setGeneratedDeposit((prev) =>
        prev
          ? {
              ...prev,
              paymentStatus: data.paymentStatus || prev.paymentStatus,
              credited: Boolean(data.credited),
            }
          : null
      );
    } catch (err) {
      setCryptoError(toUserFriendlyError(err, 'Unable to check payment status right now.'));
    } finally {
      setIsCheckingCryptoStatus(false);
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
  const showDirectPaystack = ownerMode || isMoniepointComingSoon;

  const headerTitle =
    method === 'moniepoint'
      ? ownerMode
        ? 'Paystack Instant Deposit'
        : isMoniepointComingSoon
          ? 'Nigeria Instant Deposit'
          : 'Moniepoint Bank Transfer'
      : method === 'crypto'
        ? 'Crypto Transfer'
        : method === 'momo'
          ? 'Mobile Money (Ghana)'
          : titleOverride || 'Add Money';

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
            <button
              type="button"
              disabled={isBusy}
              onClick={() => (method !== 'select' ? setMethod('select') : onClose())}
              aria-label={method !== 'select' ? 'Back to funding methods' : 'Back to home'}
              className="w-9 h-9 rounded-xl bg-purple-50 hover:bg-purple-100 text-[#7C3AED] flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h2
                id="fund-wallet-title"
                className="text-base font-bold font-display text-slate-900 truncate"
              >
                {headerTitle}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {balanceLabel || 'Wallet Balance'}:{' '}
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
          {/* STEP 1: Choose Funding Method */}
          {method === 'select' && (
            <>
              <p className="text-xs font-medium text-slate-500 px-1">
                {ownerMode
                  ? 'Deposit funds via Paystack (NGN) or Crypto (USDC, USDT, LTC):'
                  : 'Choose how you want to fund your Twele SMS wallet:'}
              </p>

              {/* Option 1: Nigeria Bank & Paystack (with Moniepoint status) */}
              <button
                type="button"
                onClick={() => {
                  if (showDirectPaystack) {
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
                      {ownerMode
                        ? 'Paystack Instant Deposit'
                        : isMoniepointComingSoon
                          ? 'Nigeria Instant Deposit'
                          : 'Moniepoint Bank Transfer'}
                    </div>
                    <div className="text-[11px] font-semibold text-[#7C3AED] mt-0.5">
                      {showDirectPaystack
                        ? 'Card, Bank Transfer & USSD · Instant'
                        : 'Nigeria • 24/7 • Automated'}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {ownerMode
                        ? 'Fund balance instantly via Paystack NGN checkout'
                        : moniepointAccount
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
                  <div className="w-12 h-12 rounded-2xl bg-purple-50 border border-purple-200/70 text-[#7C3AED] flex items-center justify-center shrink-0">
                    <Coins className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 font-display">
                      Crypto Transfer
                    </div>
                    <div className="text-[11px] font-semibold text-[#7C3AED] mt-0.5">
                      Global • 24/7 • Instant
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      USDC (BEP20/Solana), USDT (BEP20/TRC20), LTC
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-[#7C3AED] shrink-0 transition-colors" />
              </button>

              {/* Option 3: Mobile Money (For Ghana — customer wallets) */}
              {!ownerMode && (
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
              )}
            </>
          )}

          {/* METHOD 1: Nigeria Deposit — Paystack Live + Moniepoint Automated Funding */}
          {method === 'moniepoint' && (
            <>
              {showDirectPaystack ? (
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

                    {directBankTransfer ? (
                      <div className="space-y-3.5">
                        <div className="bg-gradient-to-br from-[#4C1D95] via-[#6D28D9] to-[#7C3AED] rounded-2xl p-4 text-white space-y-3.5 shadow-md shadow-purple-500/20">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <span className="text-[10px] font-bold uppercase tracking-wider text-purple-200 block">
                                Bank Name
                              </span>
                              <span className="text-sm font-bold text-white">
                                {directBankTransfer.bankName}
                              </span>
                            </div>
                            <span className="px-2.5 py-1 rounded-lg bg-white/15 text-[11px] font-bold text-white">
                              Bank Transfer
                            </span>
                          </div>

                          <div className="bg-white/10 rounded-xl p-3 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-purple-200 block">
                                Account Number
                              </span>
                              <div className="font-mono text-2xl font-bold tracking-wider tabular-nums text-white">
                                {directBankTransfer.accountNumber}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleCopyDirectBankAccount()}
                              className="min-h-[40px] px-3 py-2 rounded-xl bg-white text-[#6D28D9] text-xs font-bold flex items-center gap-1.5 shrink-0 hover:bg-purple-50 cursor-pointer transition-colors"
                            >
                              {copiedDirectBankAccount ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>Copy Account Number</span>
                                </>
                              )}
                            </button>
                          </div>

                          <div className="pt-2 border-t border-white/15 space-y-1.5 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-purple-100">Account Name</span>
                              <span className="font-semibold text-right truncate max-w-[65%]">
                                {directBankTransfer.accountName}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-purple-100">Exact Amount</span>
                              <span className="font-mono font-bold text-sm tabular-nums text-white">
                                ₦{directBankTransfer.amount.toLocaleString('en-NG')}
                              </span>
                            </div>
                          </div>
                        </div>

                        <p className="text-[11px] text-slate-600 leading-relaxed text-center">
                          Transfer exactly{' '}
                          <span className="font-bold text-slate-900">
                            ₦{directBankTransfer.amount.toLocaleString('en-NG')}
                          </span>{' '}
                          from your bank app to the account above, then tap the button below.
                        </p>

                        {!isBankTransferCredited && (
                          <div className="flex items-center justify-center gap-2 text-[11px] font-medium text-[#6D28D9] bg-purple-50/80 border border-purple-200/70 rounded-xl px-3 py-2">
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                            <span>
                              Listening for your transfer — wallet credits automatically once
                              confirmed
                            </span>
                          </div>
                        )}

                        {bankTransferStatus && (
                          <div
                            className={`p-3 rounded-xl text-xs font-medium border ${
                              bankTransferStatus.tone === 'success'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                : bankTransferStatus.tone === 'error'
                                  ? 'bg-red-50 border-red-200 text-red-700'
                                  : 'bg-amber-50 border-amber-200 text-amber-900'
                            }`}
                          >
                            {bankTransferStatus.text}
                          </div>
                        )}

                        {isBankTransferCredited ? (
                          <button
                            type="button"
                            onClick={onClose}
                            className="w-full min-h-[48px] py-3.5 px-4 text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-2xl shadow-md shadow-emerald-500/20 flex items-center justify-center gap-2 cursor-pointer transition-colors"
                          >
                            <Check className="w-4 h-4" />
                            <span>Deposit Credited — Done</span>
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={isVerifyingBankTransfer}
                              onClick={() => void handleConfirmBankTransferSent()}
                              className="w-full min-h-[48px] py-3.5 px-4 text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-2xl shadow-md shadow-emerald-500/20 flex items-center justify-center gap-2 cursor-pointer transition-colors"
                            >
                              {isVerifyingBankTransfer ? (
                                <>
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                  <span>Checking Transfer...</span>
                                </>
                              ) : (
                                <>
                                  <Check className="w-4 h-4" />
                                  <span>I have sent the money</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              disabled={isVerifyingBankTransfer}
                              onClick={() => {
                                setDirectBankTransfer(null);
                                setIsBankTransferCredited(false);
                                setBankTransferStatus(null);
                                setPaystackError(null);
                              }}
                              className="w-full py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                            >
                              Change amount or payment method
                            </button>
                          </>
                        )}
                      </div>
                    ) : (
                      <>
                        {/* Payment Channel Selector */}
                        <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                          <button
                            type="button"
                            disabled={isInitiatingPaystack}
                            onClick={() => {
                              setPaystackChannel('bank_transfer');
                              setPaystackError(null);
                            }}
                            className={`min-h-[40px] px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                              paystackChannel === 'bank_transfer'
                                ? 'bg-white text-[#7C3AED] shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <Landmark className="w-3.5 h-3.5 shrink-0" />
                            <span>Bank Transfer</span>
                          </button>
                          <button
                            type="button"
                            disabled={isInitiatingPaystack}
                            onClick={() => {
                              setPaystackChannel('card');
                              setPaystackError(null);
                            }}
                            className={`min-h-[40px] px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                              paystackChannel === 'card'
                                ? 'bg-white text-[#7C3AED] shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                            <span>Card</span>
                          </button>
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
                          onClick={() => void handlePaystackCheckout(paystackChannel)}
                          className="w-full min-h-[48px] py-3.5 px-4 text-sm font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 rounded-2xl shadow-md shadow-purple-500/20 flex items-center justify-center gap-2 cursor-pointer transition-colors"
                        >
                          {isInitiatingPaystack ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>
                                {paystackChannel === 'bank_transfer'
                                  ? 'Generating Bank Details...'
                                  : 'Opening Checkout...'}
                              </span>
                            </>
                          ) : paystackChannel === 'bank_transfer' ? (
                            <>
                              <Landmark className="w-4 h-4" />
                              <span>
                                Pay ₦{isValidNaira ? parsedNaira.toLocaleString('en-NG') : '0'} by
                                Bank Transfer
                              </span>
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
                      </>
                    )}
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
                          <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#7C3AED] mt-0.5">
                            AUTOMATED FUNDING
                          </p>
                        </div>
                      </div>
                      <div className="w-10 h-10 rounded-full bg-[#F5F3FF] text-[#7C3AED] flex items-center justify-center shrink-0">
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
                        <div className="bg-gradient-to-br from-[#4C1D95] via-[#6D28D9] to-[#7C3AED] rounded-2xl p-4 text-white space-y-3 shadow-md shadow-purple-500/20">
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
                          className="w-full py-3.5 px-4 rounded-2xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md shadow-purple-500/20 cursor-pointer transition-colors"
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
                            className="flex-1 py-3 px-4 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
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
                      <HelpCircle className="w-4 h-4 text-[#7C3AED]" />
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
                          <span className="w-6 h-6 rounded-lg bg-[#F5F3FF] text-[#6D28D9] text-xs font-bold flex items-center justify-center shrink-0">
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
                        {directBankTransfer ? (
                          <div className="space-y-3">
                            <div className="bg-gradient-to-br from-[#4C1D95] via-[#6D28D9] to-[#7C3AED] rounded-2xl p-4 text-white space-y-3 shadow-md shadow-purple-500/20">
                              <div className="flex items-center justify-between gap-2">
                                <div>
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-purple-200 block">
                                    Bank Name
                                  </span>
                                  <span className="text-sm font-bold text-white">
                                    {directBankTransfer.bankName}
                                  </span>
                                </div>
                                <span className="px-2 py-0.5 rounded-md bg-white/15 text-[10px] font-bold text-white">
                                  Bank Transfer
                                </span>
                              </div>

                              <div className="bg-white/10 rounded-xl p-3 flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-purple-200 block">
                                    Account Number
                                  </span>
                                  <div className="font-mono text-xl font-bold tracking-wider tabular-nums text-white">
                                    {directBankTransfer.accountNumber}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => void handleCopyDirectBankAccount()}
                                  className="px-3 py-1.5 rounded-xl bg-white text-[#6D28D9] text-xs font-bold flex items-center gap-1.5 shrink-0 hover:bg-purple-50 cursor-pointer transition-colors"
                                >
                                  {copiedDirectBankAccount ? (
                                    <>
                                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                                      <span>Copied</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3.5 h-3.5" />
                                      <span>Copy Account Number</span>
                                    </>
                                  )}
                                </button>
                              </div>

                              <div className="pt-2 border-t border-white/15 space-y-1 text-xs">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-purple-100">Account Name</span>
                                  <span className="font-semibold text-right truncate max-w-[65%]">
                                    {directBankTransfer.accountName}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-purple-100">Exact Amount</span>
                                  <span className="font-mono font-bold tabular-nums text-white">
                                    ₦{directBankTransfer.amount.toLocaleString('en-NG')}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {!isBankTransferCredited && (
                              <div className="flex items-center justify-center gap-2 text-[11px] font-medium text-[#6D28D9] bg-purple-50/80 border border-purple-200/70 rounded-xl px-3 py-2">
                                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                                <span>Checking automatically — credits as soon as confirmed</span>
                              </div>
                            )}

                            {bankTransferStatus && (
                              <div
                                className={`p-2.5 rounded-xl text-xs font-medium border ${
                                  bankTransferStatus.tone === 'success'
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                    : bankTransferStatus.tone === 'error'
                                      ? 'bg-red-50 border-red-200 text-red-700'
                                      : 'bg-amber-50 border-amber-200 text-amber-900'
                                }`}
                              >
                                {bankTransferStatus.text}
                              </div>
                            )}

                            {isBankTransferCredited ? (
                              <button
                                type="button"
                                onClick={onClose}
                                className="w-full py-3 px-4 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-colors"
                              >
                                <Check className="w-4 h-4" />
                                <span>Deposit Credited — Done</span>
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={isVerifyingBankTransfer}
                                  onClick={() => void handleConfirmBankTransferSent()}
                                  className="w-full py-3 px-4 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-colors"
                                >
                                  {isVerifyingBankTransfer ? (
                                    <>
                                      <Loader2 className="w-4 h-4 animate-spin" />
                                      <span>Checking Transfer...</span>
                                    </>
                                  ) : (
                                    <>
                                      <Check className="w-4 h-4" />
                                      <span>I have sent the money</span>
                                    </>
                                  )}
                                </button>

                                <button
                                  type="button"
                                  disabled={isVerifyingBankTransfer}
                                  onClick={() => {
                                    setDirectBankTransfer(null);
                                    setIsBankTransferCredited(false);
                                    setBankTransferStatus(null);
                                    setPaystackError(null);
                                  }}
                                  className="w-full py-1.5 text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                                >
                                  Change amount or payment method
                                </button>
                              </>
                            )}
                          </div>
                        ) : (
                          <>
                            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                              <button
                                type="button"
                                disabled={isInitiatingPaystack}
                                onClick={() => {
                                  setPaystackChannel('bank_transfer');
                                  setPaystackError(null);
                                }}
                                className={`py-2 px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                                  paystackChannel === 'bank_transfer'
                                    ? 'bg-white text-[#7C3AED] shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                <Landmark className="w-3.5 h-3.5 shrink-0" />
                                <span>Bank Transfer</span>
                              </button>
                              <button
                                type="button"
                                disabled={isInitiatingPaystack}
                                onClick={() => {
                                  setPaystackChannel('card');
                                  setPaystackError(null);
                                }}
                                className={`py-2 px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                                  paystackChannel === 'card'
                                    ? 'bg-white text-[#7C3AED] shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                                <span>Card</span>
                              </button>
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
                              onClick={() => void handlePaystackCheckout(paystackChannel)}
                              className="w-full py-3 px-4 text-xs font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-colors"
                            >
                              {isInitiatingPaystack ? (
                                <>
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                  <span>
                                    {paystackChannel === 'bank_transfer'
                                      ? 'Generating Bank Details...'
                                      : 'Opening Checkout...'}
                                  </span>
                                </>
                              ) : paystackChannel === 'bank_transfer' ? (
                                <>
                                  <Landmark className="w-4 h-4" />
                                  <span>
                                    Pay ₦{isValidNaira ? parsedNaira.toLocaleString('en-NG') : '0'}{' '}
                                    by Bank Transfer
                                  </span>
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
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}
            </>
          )}

          {/* METHOD 2: Crypto Transfer (Global • 24/7 • Instant) — Strictly USDC, USDT, LTC */}
          {method === 'crypto' && (
            <div className="space-y-3.5">
              <div className="bg-white border border-purple-100 rounded-3xl p-5 shadow-xs space-y-4">
                {/* Coin Selector: Strictly USDC, USDT, LTC */}
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Select Cryptocurrency
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'usdc', label: 'USDC', sub: 'USD Coin' },
                        { id: 'usdt', label: 'USDT', sub: 'Tether' },
                        { id: 'ltc', label: 'LTC', sub: 'Litecoin' },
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
                            if (generatedDeposit && generatedDeposit.coin !== coin.id) {
                              setGeneratedDeposit(null);
                            }
                          }}
                          className={`min-h-[50px] py-2 px-2 rounded-2xl border text-center transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#F5F3FF] border-[#7C3AED] text-[#6D28D9] shadow-xs'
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
                </div>

                {/* Network Selector Tabs */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">Select Network</span>
                    <span className="text-[11px] font-mono font-semibold text-[#7C3AED]">
                      {activeCryptoLabel}
                    </span>
                  </div>

                  {selectedCryptoCoin === 'usdc' && (
                    <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-100 border border-slate-200">
                      {(
                        [
                          { id: 'usdcbsc', label: 'BEP20' },
                          { id: 'usdcsol', label: 'Solana' },
                        ] as const
                      ).map((net) => {
                        const active = usdcNetwork === net.id;
                        return (
                          <button
                            key={net.id}
                            type="button"
                            disabled={isInitiatingCrypto}
                            onClick={() => {
                              setCryptoError(null);
                              setUsdcNetwork(net.id);
                              if (generatedDeposit && generatedDeposit.payCurrency !== net.id) {
                                setGeneratedDeposit(null);
                              }
                            }}
                            className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                              active
                                ? 'bg-white text-[#7C3AED] shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {net.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {selectedCryptoCoin === 'usdt' && (
                    <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-100 border border-slate-200">
                      {(
                        [
                          { id: 'usdtbsc', label: 'BEP20' },
                          { id: 'usdttrc20', label: 'TRC20' },
                        ] as const
                      ).map((net) => {
                        const active = usdtNetwork === net.id;
                        return (
                          <button
                            key={net.id}
                            type="button"
                            disabled={isInitiatingCrypto}
                            onClick={() => {
                              setCryptoError(null);
                              setUsdtNetwork(net.id);
                              if (generatedDeposit && generatedDeposit.payCurrency !== net.id) {
                                setGeneratedDeposit(null);
                              }
                            }}
                            className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                              active
                                ? 'bg-white text-[#7C3AED] shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {net.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {selectedCryptoCoin === 'ltc' && (
                    <div className="px-3.5 py-2.5 rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] flex items-center justify-between text-xs">
                      <span className="font-bold text-[#6D28D9]">Litecoin (LTC)</span>
                      <span className="text-[11px] font-medium text-[#7C3AED]">Native Network</span>
                    </div>
                  )}
                </div>

                {/* Either Step A: NGN Amount Entry OR Step B: Generated QR & Deposit Address */}
                {!generatedDeposit ? (
                  <>
                    <div className="space-y-2">
                      <label className="block text-xs font-semibold text-slate-700">
                        Amount to Fund (NGN)
                      </label>
                      <div className="grid grid-cols-4 gap-2">
                        {QUICK_CRYPTO_NGN_CHIPS.map((amt) => {
                          const active = parsedCryptoNaira === amt;
                          return (
                            <button
                              key={amt}
                              type="button"
                              disabled={isInitiatingCrypto}
                              onClick={() => {
                                setCryptoError(null);
                                setCryptoAmountNaira(String(amt));
                              }}
                              className={`min-h-[42px] py-2 px-1 text-[11px] font-mono font-bold tabular-nums rounded-xl border transition-colors cursor-pointer ${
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

                    <div>
                      <label
                        htmlFor="crypto-ngn-input"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Custom Naira Amount (₦{minCryptoNaira.toLocaleString('en-NG')} – ₦
                        {maxCryptoNaira.toLocaleString('en-NG')})
                      </label>
                      <input
                        id="crypto-ngn-input"
                        type="number"
                        min={minCryptoNaira}
                        max={maxCryptoNaira}
                        step={500}
                        disabled={isInitiatingCrypto}
                        value={cryptoAmountNaira}
                        onChange={(e) => {
                          setCryptoError(null);
                          setCryptoAmountNaira(e.target.value);
                        }}
                        className="w-full px-3.5 py-2.5 text-base sm:text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#7C3AED]"
                      />
                    </div>

                    <div className="bg-[#F5F3FF] border border-[#DDD6FE] rounded-2xl p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-600">Wallet Credit</span>
                        <span className="font-mono font-bold text-emerald-700 tabular-nums">
                          ₦{isValidCryptoNaira ? parsedCryptoNaira.toLocaleString('en-NG') : '0'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs pt-1 border-t border-purple-200/70">
                        <span className="text-slate-600">Approx. Crypto Equivalent</span>
                        <span className="font-mono font-bold text-slate-900 tabular-nums">
                          ≈ ${estCryptoUsd.toFixed(2)} ({activeCryptoLabel})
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
                      disabled={!isValidCryptoNaira || isInitiatingCrypto}
                      onClick={() => void handleGenerateCryptoDeposit()}
                      className="w-full min-h-[48px] py-3.5 px-4 text-sm font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 rounded-2xl shadow-md shadow-purple-500/20 flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      {isInitiatingCrypto ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Generating {activeCryptoLabel} Address...</span>
                        </>
                      ) : (
                        <span>
                          Generate {selectedCryptoCoin.toUpperCase()} Deposit Address
                        </span>
                      )}
                    </button>
                  </>
                ) : (
                  /* Step B: Generated NOWPayments Deposit Address & QR Code */
                  <div className="space-y-4 pt-1">
                    {/* Exact Amount & NGN Credit Summary */}
                    <div className="bg-[#F5F3FF] border border-[#DDD6FE] rounded-2xl p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-semibold text-slate-500">
                            Exact Amount to Send
                          </div>
                          <div className="text-lg font-bold font-mono text-slate-900 tabular-nums">
                            {generatedDeposit.payAmount} {generatedDeposit.coin.toUpperCase()}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopyCryptoAmount()}
                          className="px-2.5 py-1.5 rounded-xl bg-white border border-purple-200 text-[#6D28D9] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-purple-50"
                        >
                          {copiedCryptoAmount ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy Amount</span>
                            </>
                          )}
                        </button>
                      </div>
                      <div className="pt-1.5 border-t border-purple-200/70 flex items-center justify-between text-xs">
                        <span className="text-slate-600">NGN Wallet Credit</span>
                        <span className="font-mono font-bold text-emerald-700 tabular-nums">
                          ₦{generatedDeposit.creditAmountNaira.toLocaleString('en-NG')}
                        </span>
                      </div>
                    </div>

                    {/* Scannable QR Code Card */}
                    <div className="flex flex-col items-center text-center space-y-3">
                      <div className="p-3.5 bg-white border-2 border-purple-100 rounded-3xl shadow-sm inline-flex flex-col items-center gap-2">
                        {cryptoQrDataUrl ? (
                          <img
                            src={cryptoQrDataUrl}
                            alt={`${generatedDeposit.coin.toUpperCase()} ${generatedDeposit.networkLabel} deposit QR code`}
                            className="w-48 h-48 rounded-xl"
                          />
                        ) : (
                          <div className="w-48 h-48 rounded-xl bg-slate-50 flex items-center justify-center">
                            <Loader2 className="w-6 h-6 animate-spin text-[#7C3AED]" />
                          </div>
                        )}
                        <span className="px-2.5 py-0.5 rounded-full bg-[#F5F3FF] border border-[#DDD6FE] text-[11px] font-bold text-[#6D28D9]">
                          {generatedDeposit.coin.toUpperCase()} · {generatedDeposit.networkLabel}
                        </span>
                      </div>

                      {/* Prominent Network-Specific Deposit Instruction */}
                      <p className="text-xs font-medium text-slate-700 leading-relaxed max-w-xs">
                        {getDepositInstructionText(
                          generatedDeposit.coin,
                          generatedDeposit.networkLabel
                        )}
                      </p>
                    </div>

                    {/* Deposit Address Box */}
                    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                        <span>
                          {generatedDeposit.coin.toUpperCase()} Deposit Address (
                          {generatedDeposit.networkLabel})
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">
                          Ref #{generatedDeposit.paymentId}
                        </span>
                      </div>
                      <div className="font-mono text-xs font-bold text-slate-900 break-all select-all leading-relaxed bg-white border border-slate-200 rounded-xl px-3 py-2.5">
                        {generatedDeposit.payAddress}
                      </div>

                      {/* Working Copy & Share Buttons Directly Beneath Address */}
                      <div className="grid grid-cols-2 gap-2.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => void handleCopyCryptoAddress()}
                          className="min-h-[42px] py-2.5 px-3 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                        >
                          {copiedCryptoAddress ? (
                            <>
                              <Check className="w-4 h-4" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-4 h-4" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleShareCryptoAddress()}
                          className="min-h-[42px] py-2.5 px-3 rounded-xl bg-white hover:bg-purple-50 text-[#6D28D9] border border-[#DDD6FE] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Share2 className="w-4 h-4" />
                          <span>{shareFeedback || 'Share'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Live Payment Status + Refresh */}
                    <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-2xl px-3.5 py-2.5">
                      <div className="flex items-center gap-2 text-xs">
                        <span
                          className={`w-2.5 h-2.5 rounded-full ${
                            generatedDeposit.credited || generatedDeposit.paymentStatus === 'finished'
                              ? 'bg-emerald-500'
                              : 'bg-amber-500 animate-pulse'
                          }`}
                        />
                        <span className="font-semibold text-slate-800">
                          {generatedDeposit.credited || generatedDeposit.paymentStatus === 'finished'
                            ? 'Deposit Confirmed & Credited!'
                            : generatedDeposit.paymentStatus === 'confirming' ||
                                generatedDeposit.paymentStatus === 'confirmed'
                              ? 'Confirming on blockchain...'
                              : 'Waiting for deposit...'}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={isCheckingCryptoStatus}
                        onClick={() => void handleCheckCryptoStatus()}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-[#7C3AED] text-[11px] font-bold text-slate-700 cursor-pointer disabled:opacity-60"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${isCheckingCryptoStatus ? 'animate-spin' : ''}`}
                        />
                        <span>{isCheckingCryptoStatus ? 'Checking...' : 'Check Status'}</span>
                      </button>
                    </div>

                    {cryptoError && (
                      <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl">
                        {cryptoError}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setGeneratedDeposit(null);
                        setCryptoError(null);
                      }}
                      className="w-full py-2.5 px-3 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer transition-colors"
                    >
                      Change Amount or Network
                    </button>
                  </div>
                )}
              </div>

              {/* Anti-Loss Safety Information Accordion & Warnings */}
              <div className="bg-white border border-purple-100 rounded-3xl overflow-hidden shadow-xs divide-y divide-slate-100">
                {/* Unsupported Networks Warning (Always Visible) */}
                <div className="p-3.5 bg-amber-50/70 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <p className="text-[11px] font-medium text-amber-900 leading-relaxed">
                    Sending any other token, or using an unsupported network, may result in
                    permanent loss of funds.
                  </p>
                </div>

                {/* Supported Networks Accordion */}
                <div>
                  <button
                    type="button"
                    onClick={() =>
                      setOpenSafetyPanel((prev) => (prev === 'networks' ? null : 'networks'))
                    }
                    className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                      <ShieldCheck className="w-4 h-4 text-[#7C3AED]" />
                      <span>Supported Networks</span>
                    </div>
                    {openSafetyPanel === 'networks' ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </button>
                  {openSafetyPanel === 'networks' && (
                    <div className="px-4 pb-3.5 text-xs text-slate-600 space-y-1.5">
                      <p>
                        Valid for{' '}
                        <span className="font-bold text-slate-900">
                          {selectedCryptoCoin.toUpperCase()}
                        </span>
                        : <span className="font-semibold text-[#6D28D9]">{supportedNetworksText}</span>.
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Supported crypto assets on Twele SMS: USDC (BEP20, Solana), USDT (BEP20,
                        TRC20), and LTC (Litecoin).
                      </p>
                    </div>
                  )}
                </div>

                {/* Fees & Timelines Accordion */}
                <div>
                  <button
                    type="button"
                    onClick={() =>
                      setOpenSafetyPanel((prev) => (prev === 'fees' ? null : 'fees'))
                    }
                    className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                      <Clock className="w-4 h-4 text-[#7C3AED]" />
                      <span>Fees &amp; Timelines</span>
                    </div>
                    {openSafetyPanel === 'fees' ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </button>
                  {openSafetyPanel === 'fees' && (
                    <div className="px-4 pb-3.5 text-xs text-slate-600 space-y-1">
                      <p>
                        Deposits credit automatically to your Naira wallet once{' '}
                        <span className="font-semibold text-slate-900">
                          1–3 network confirmations
                        </span>{' '}
                        are completed (typically 1–5 minutes).
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Standard blockchain gas fees are handled by your sending wallet. Send the
                        exact amount shown above so automatic confirmation succeeds immediately.
                      </p>
                    </div>
                  )}
                </div>
              </div>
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
                className="w-full py-3.5 px-4 text-sm font-bold text-white bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 rounded-2xl shadow-md shadow-purple-500/20 flex items-center justify-center gap-2 cursor-pointer transition-colors"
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
