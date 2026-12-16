import { useState } from 'react';
import { Check, CheckCircle2, Clock, Copy, RotateCcw, Smartphone } from 'lucide-react';
import { COUNTRY_OPTIONS, formatNaira } from '../lib/catalog';
import type { OrderRecord, VerificationMessage } from '../types';

export function ServiceBrandLogo({
  serviceName,
  size = 24,
}: {
  serviceName: string;
  size?: number;
}) {
  const key = (serviceName || '').trim().toLowerCase();

  if (key.includes('whatsapp')) {
    return (
      <span
        style={{ width: size, height: size }}
        className="inline-flex items-center justify-center rounded-lg bg-[#25D366] text-white shrink-0 shadow-2xs"
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[62%] h-[62%]" fill="currentColor">
          <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2zm5.79 14.01c-.24.68-1.41 1.3-1.95 1.38-.5.07-1.14.1-1.84-.12-.43-.14-.98-.32-1.69-.63-2.97-1.28-4.91-4.27-5.06-4.47-.15-.2-1.21-1.61-1.21-3.07 0-1.46.77-2.18 1.04-2.48.27-.3.59-.37.79-.37.2 0 .4.01.57.01.18.01.43-.07.67.51.24.59.84 2.04.91 2.19.07.15.12.32.02.52-.1.2-.15.32-.3.5-.15.17-.31.39-.44.52-.15.15-.3.31-.13.61.17.3.77 1.27 1.65 2.06 1.13 1.01 2.09 1.32 2.39 1.47.3.15.47.12.64-.07.17-.2.74-.86.94-1.16.2-.3.4-.25.67-.15.27.1 1.73.82 2.03.97.3.15.5.22.57.34.07.12.07.72-.17 1.4z" />
        </svg>
      </span>
    );
  }

  if (key.includes('telegram')) {
    return (
      <span
        style={{ width: size, height: size }}
        className="inline-flex items-center justify-center rounded-lg bg-[#229ED9] text-white shrink-0 shadow-2xs"
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[62%] h-[62%]" fill="currentColor">
          <path d="M21.2 4.3c.6-.2 1.2.2 1.1.9l-2.9 14.2c-.2.9-.8 1.1-1.6.7l-4.5-3.3-2.2 2.1c-.2.2-.4.4-.9.4l.3-4.6 8.3-7.5c.4-.3-.1-.5-.6-.2l-10.3 6.5-4.4-1.4c-.9-.3-.9-.9.2-1.4L21.2 4.3z" />
        </svg>
      </span>
    );
  }

  if (key.includes('instagram')) {
    return (
      <span
        style={{ width: size, height: size }}
        className="inline-flex items-center justify-center rounded-lg bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] text-white shrink-0 shadow-2xs"
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[62%] h-[62%]" fill="none" stroke="currentColor" strokeWidth="2.1">
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.5" cy="6.5" r="1.2" fill="currentColor" stroke="none" />
        </svg>
      </span>
    );
  }

  if (key.includes('facebook') || key.includes('meta')) {
    return (
      <span
        style={{ width: size, height: size }}
        className="inline-flex items-center justify-center rounded-lg bg-[#1877F2] text-white shrink-0 shadow-2xs"
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[60%] h-[60%]" fill="currentColor">
          <path d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.33-.04-1.56-.14-2.86-.14-2.71 0-4.64 1.66-4.64 4.7v2.8H7v4h3V22h4v-8.5z" />
        </svg>
      </span>
    );
  }

  if (key.includes('tiktok')) {
    return (
      <span
        style={{ width: size, height: size }}
        className="inline-flex items-center justify-center rounded-lg bg-[#0F172A] text-white shrink-0 shadow-2xs"
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[60%] h-[60%]" fill="currentColor">
          <path d="M16.6 5.8A4.8 4.8 0 0 1 15.2 2h-3.1v13.1a2.7 2.7 0 1 1-2.7-2.7c.3 0 .6.05.85.14V9.3A5.8 5.8 0 1 0 15.2 15V8.6a7.8 7.8 0 0 0 4.6 1.5V7a4.7 4.7 0 0 1-3.2-1.2z" />
        </svg>
      </span>
    );
  }

  if (key.includes('google') || key.includes('gmail') || key.includes('youtube')) {
    return (
      <span
        style={{ width: size, height: size }}
        className="inline-flex items-center justify-center rounded-lg bg-white border border-slate-200 shrink-0 shadow-2xs"
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[68%] h-[68%]">
          <path fill="#4285F4" d="M21.8 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.5c-.2 1.2-.9 2.3-2 3v2.5h3.2c1.9-1.7 3.1-4.3 3.1-7.3z" />
          <path fill="#34A853" d="M12 22c2.7 0 5-.9 6.7-2.5l-3.2-2.5c-.9.6-2.1 1-3.5 1-2.7 0-5-1.8-5.8-4.3H2.9v2.6C4.6 19.7 8 22 12 22z" />
          <path fill="#FBBC05" d="M6.2 13.7c-.2-.6-.3-1.2-.3-1.7s.1-1.1.3-1.7V7.7H2.9A9.9 9.9 0 0 0 2 12c0 1.6.4 3.1 1 4.3l3.2-2.6z" />
          <path fill="#EA4335" d="M12 6c1.5 0 2.8.5 3.9 1.5l2.9-2.9C17 2.9 14.7 2 12 2 8 2 4.6 4.3 2.9 7.7l3.3 2.6C7 7.8 9.3 6 12 6z" />
        </svg>
      </span>
    );
  }

  if (key.includes('twitter') || key === 'x' || key.startsWith('x ') || key.includes('(x)')) {
    return (
      <span
        style={{ width: size, height: size }}
        className="inline-flex items-center justify-center rounded-lg bg-[#0F172A] text-white shrink-0 shadow-2xs"
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[58%] h-[58%]" fill="currentColor">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      </span>
    );
  }

  if (key.includes('discord')) {
    return (
      <span
        style={{ width: size, height: size }}
        className="inline-flex items-center justify-center rounded-lg bg-[#5865F2] text-white shrink-0 shadow-2xs"
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[64%] h-[64%]" fill="currentColor">
          <path d="M19.3 5.3A16 16 0 0 0 15.3 4c-.2.3-.4.8-.5 1.1a14.8 14.8 0 0 0-5.6 0C9 4.8 8.8 4.3 8.7 4a16 16 0 0 0-4 1.3C2.2 9 1.5 12.6 1.8 16.2a16.2 16.2 0 0 0 4.9 2.5c.4-.5.7-1.1 1-1.7-.6-.2-1.1-.5-1.6-.8l.4-.3c3.1 1.4 6.5 1.4 9.6 0l.4.3c-.5.3-1 .6-1.6.8.3.6.6 1.2 1 1.7a16.2 16.2 0 0 0 4.9-2.5c.4-4.1-.7-7.7-2.5-10.9zM8.7 14c-1 0-1.7-.9-1.7-2s.8-2 1.7-2 1.8.9 1.7 2c0 1.1-.7 2-1.7 2zm6.6 0c-1 0-1.7-.9-1.7-2s.8-2 1.7-2 1.8.9 1.7 2c0 1.1-.7 2-1.7 2z" />
        </svg>
      </span>
    );
  }

  if (key.includes('apple')) {
    return (
      <span
        style={{ width: size, height: size }}
        className="inline-flex items-center justify-center rounded-lg bg-[#111827] text-white shrink-0 shadow-2xs"
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[60%] h-[60%]" fill="currentColor">
          <path d="M16.4 12.6c0-2.1 1.7-3.1 1.8-3.2-1-1.4-2.5-1.6-3-1.6-1.3-.1-2.5.8-3.1.8-.6 0-1.6-.8-2.7-.8-1.4 0-2.7.8-3.4 2-1.5 2.5-.4 6.3 1 8.4.7 1 1.5 2.1 2.6 2.1 1 0 1.4-.7 2.7-.7 1.2 0 1.6.7 2.7.7 1.1 0 1.8-1 2.5-2 .8-1.1 1.1-2.2 1.1-2.3-.1-.1-2.2-.9-2.2-3.4zM14.3 6.3c.6-.7 1-1.7.9-2.7-.9 0-1.9.6-2.5 1.3-.5.6-1 1.6-.9 2.6 1 .1 1.9-.5 2.5-1.2z" />
        </svg>
      </span>
    );
  }

  if (key.includes('cash app') || key.includes('cashapp')) {
    return (
      <span
        style={{ width: size, height: size }}
        className="inline-flex items-center justify-center rounded-lg bg-[#00D632] text-white font-black text-xs shrink-0 shadow-2xs"
        aria-hidden="true"
      >
        $
      </span>
    );
  }

  if (key.includes('paypal')) {
    return (
      <span
        style={{ width: size, height: size }}
        className="inline-flex items-center justify-center rounded-lg bg-[#003087] text-white font-black text-xs shrink-0 shadow-2xs"
        aria-hidden="true"
      >
        P
      </span>
    );
  }

  if (key.includes('binance')) {
    return (
      <span
        style={{ width: size, height: size }}
        className="inline-flex items-center justify-center rounded-lg bg-[#F3BA2F] text-[#0F172A] shrink-0 shadow-2xs"
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[62%] h-[62%]" fill="currentColor">
          <path d="M12 3 7.8 7.2 9.9 9.3 12 7.2l2.1 2.1 2.1-2.1L12 3zm-6.3 6.3L3.6 11.4l2.1 2.1 2.1-2.1-2.1-2.1zm12.6 0-2.1 2.1 2.1 2.1 2.1-2.1-2.1-2.1zM12 9.9 9.9 12 12 14.1 14.1 12 12 9.9zm-2.1 4.8-2.1 2.1L12 21l4.2-4.2-2.1-2.1L12 16.8l-2.1-2.1z" />
        </svg>
      </span>
    );
  }

  if (key.includes('snapchat')) {
    return (
      <span
        style={{ width: size, height: size }}
        className="inline-flex items-center justify-center rounded-lg bg-[#FFFC00] text-[#0F172A] font-black text-xs shrink-0 border border-amber-300/80"
        aria-hidden="true"
      >
        S
      </span>
    );
  }

  if (key.includes('openai') || key.includes('chatgpt')) {
    return (
      <span
        style={{ width: size, height: size }}
        className="inline-flex items-center justify-center rounded-lg bg-[#10A37F] text-white font-black text-[10px] shrink-0 shadow-2xs"
        aria-hidden="true"
      >
        AI
      </span>
    );
  }

  const initial = (serviceName || 'T').trim().charAt(0).toUpperCase() || 'T';
  return (
    <span
      style={{ width: size, height: size }}
      className="inline-flex items-center justify-center rounded-lg bg-[#F5F3FF] border border-[#DDD6FE] text-[#6D28D9] font-extrabold text-xs shrink-0"
      aria-hidden="true"
    >
      {initial || <Smartphone className="w-3.5 h-3.5" />}
    </span>
  );
}

interface OrderReceiptModalProps {
  order: OrderRecord;
  otpMessage?: VerificationMessage | null;
  otpCode?: string | null;
  onClose: () => void;
  onCopyToast: (msg: string) => void;
}

function formatReceiptDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Recent';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function OrderReceiptModal({
  order,
  otpMessage,
  otpCode,
  onClose,
  onCopyToast,
}: OrderReceiptModalProps) {
  const [copiedKey, setCopiedKey] = useState<'code' | 'phone' | null>(null);

  const country = COUNTRY_OPTIONS.find((c) => c.code === order.region);
  const code = otpCode || otpMessage?.extractedCode || null;
  const isRefunded = order.status === 'refunded';
  const isSuccessful = order.status === 'completed' || Boolean(code);

  const statusBadge = isRefunded
    ? {
        label: 'Refunded to Wallet',
        className: 'bg-[#F5F3FF] text-[#6D28D9] border-[#DDD6FE]',
        Icon: RotateCcw,
      }
    : isSuccessful
      ? {
          label: 'Successful',
          className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
          Icon: CheckCircle2,
        }
      : {
          label: 'Waiting for SMS',
          className: 'bg-amber-50 text-amber-800 border-amber-200',
          Icon: Clock,
        };

  const StatusIcon = statusBadge.Icon;

  const handleCopy = (key: 'code' | 'phone', value: string, toastMsg: string) => {
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    onCopyToast(toastMsg);
    setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1500);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Order Receipt"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm bg-white border border-purple-100 rounded-3xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Purple Accent Bar */}
        <div className="h-1.5 bg-[#7C3AED]" />

        {/* Receipt Header: TweleSMS Logo + Status Badge + Service Name with Official Logo */}
        <div className="px-6 pt-6 pb-5 text-center border-b border-dashed border-slate-200 space-y-3.5">
          <div className="inline-flex items-center justify-center gap-2.5">
            <div className="w-9 h-9 rounded-[10px] overflow-hidden shadow-xs shrink-0">
              <img
                src="/email-logo.png"
                alt="TweleSMS"
                className="w-full h-full object-contain"
              />
            </div>
            <span className="text-lg font-extrabold tracking-tight font-display text-slate-900">
              Twele<span className="text-[#7C3AED]">SMS</span>
            </span>
          </div>

          <div>
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-bold ${statusBadge.className}`}
            >
              <StatusIcon className="w-3.5 h-3.5" />
              <span>{statusBadge.label}</span>
            </span>
          </div>

          <div className="pt-0.5 space-y-1">
            <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900">
              {order.costCents === 0 ? 'Free' : formatNaira(order.costCents)}
            </div>
            <div className="inline-flex items-center justify-center gap-2 pt-1">
              <ServiceBrandLogo serviceName={order.platformName} size={24} />
              <span className="text-sm font-bold text-slate-800">{order.platformName}</span>
            </div>
          </div>
        </div>

        {/* Receipt Body Details */}
        <div className="px-6 py-5 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-3">
            <span className="text-slate-500 font-medium">Phone Number</span>
            <button
              type="button"
              onClick={() => handleCopy('phone', order.address, 'Phone number copied')}
              className="inline-flex items-center gap-1.5 font-mono font-bold text-slate-900 hover:text-[#7C3AED] transition-colors cursor-pointer"
              title="Copy phone number"
            >
              <span>{order.address}</span>
              {copiedKey === 'phone' ? (
                <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              )}
            </button>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-slate-500 font-medium">SMS Verification Code</span>
            {code ? (
              <button
                type="button"
                onClick={() => handleCopy('code', code, 'Verification code copied')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F5F3FF] border border-[#DDD6FE] text-[#6D28D9] font-mono font-extrabold text-sm tracking-wider hover:bg-purple-100 transition-colors cursor-pointer"
                aria-label="Copy SMS verification code"
              >
                <span>{code}</span>
                {copiedKey === 'code' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#7C3AED] shrink-0" />
                )}
              </button>
            ) : (
              <span className="font-medium text-slate-400">
                {isRefunded ? 'Not received (Refunded)' : 'Waiting...'}
              </span>
            )}
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-slate-500 font-medium">Total Paid</span>
            <span className="font-mono font-bold text-slate-900 tabular-nums">
              {order.costCents === 0 ? 'Free' : formatNaira(order.costCents)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-slate-500 font-medium">Country</span>
            <span className="font-semibold text-slate-800">
              {country ? `${country.flag} ${country.name}` : order.region}
            </span>
          </div>

          <div className="pt-2.5 border-t border-slate-100 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 font-medium shrink-0">Order Reference</span>
              <span className="font-mono font-semibold text-slate-700 truncate max-w-[180px]">
                {order.id}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 font-medium shrink-0">Date &amp; Time</span>
              <span className="font-medium text-slate-700 text-right">
                {formatReceiptDateTime(order.createdAt)}
              </span>
            </div>
          </div>
        </div>

        {/* Bottom of Receipt: Clean Close Button ONLY */}
        <div className="px-6 pb-6 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[46px] py-3 px-4 rounded-2xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm font-bold transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
