import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  Gamepad2,
  Globe,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  Share2,
  Smartphone,
  Wallet,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { AppBackground } from './AppBackground';
import { COUNTRY_OPTIONS } from '../lib/catalog';
import {
  exportAndShareReceipt,
  type ReceiptExportFormat,
} from '../lib/receiptExporter';
import type { OrderRecord, VerificationMessage, WalletTransactionRecord } from '../types';

export function ServiceBrandLogo({
  serviceName,
  size = 24,
  shape = 'rounded',
}: {
  serviceName: string;
  size?: number;
  shape?: 'rounded' | 'circle';
}) {
  const key = (serviceName || '').trim().toLowerCase();
  const radiusClass = shape === 'circle' ? 'rounded-full' : 'rounded-lg';

  // --- Nigerian Telecom Networks (Airtime & Data) ---
  if (key.includes('mtn')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#FFCC00] text-[#111827] shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <span
          className="px-1.5 py-[1px] rounded-full border-[1.6px] border-[#111827] font-black tracking-tight leading-none"
          style={{ fontSize: Math.max(8, Math.round(size * 0.24)) }}
        >
          MTN
        </span>
      </span>
    );
  }

  if (key.includes('airtel')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#E11D48] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <span
          className="font-extrabold italic tracking-tight leading-none"
          style={{ fontSize: Math.max(8, Math.round(size * 0.25)) }}
        >
          airtel
        </span>
      </span>
    );
  }

  if (key.includes('glo')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#16A34A] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <span
          className="font-black tracking-tight leading-none"
          style={{ fontSize: Math.max(9, Math.round(size * 0.34)) }}
        >
          glo
        </span>
      </span>
    );
  }

  if (key.includes('9mobile') || key.includes('etisalat')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#0F5132] text-[#A3E635] shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <span
          className="font-black tracking-tight leading-none"
          style={{ fontSize: Math.max(9, Math.round(size * 0.38)) }}
        >
          9m
        </span>
      </span>
    );
  }

  // --- Cable TV & Subscriptions ---
  if (key.includes('dstv')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#0072CE] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <span
          className="font-extrabold tracking-tight leading-none"
          style={{ fontSize: Math.max(8, Math.round(size * 0.26)) }}
        >
          DStv
        </span>
      </span>
    );
  }

  if (key.includes('gotv')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#16A34A] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <span
          className="font-extrabold tracking-tight leading-none"
          style={{ fontSize: Math.max(8, Math.round(size * 0.26)) }}
        >
          GOtv
        </span>
      </span>
    );
  }

  if (key.includes('startimes')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#F97316] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <span
          className="font-extrabold tracking-tight leading-none"
          style={{ fontSize: Math.max(8, Math.round(size * 0.27)) }}
        >
          ST
        </span>
      </span>
    );
  }

  // --- Electricity DISCOs ---
  if (
    key.includes('ekedc') ||
    key.includes('ikedc') ||
    key.includes('aedc') ||
    key.includes('kedco') ||
    key.includes('phed') ||
    key.includes('eedc') ||
    key.includes('ibedc') ||
    key.includes('electr') ||
    key.includes('power') ||
    key.includes('meter')
  ) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#F59E0B] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <Zap className="w-[54%] h-[54%] fill-white/90" />
      </span>
    );
  }

  // --- Betting Platforms ---
  if (key.includes('bet9ja')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#15803D] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <span
          className="font-black tracking-tight leading-none"
          style={{ fontSize: Math.max(8, Math.round(size * 0.24)) }}
        >
          B9ja
        </span>
      </span>
    );
  }

  if (key.includes('sportybet')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#DC2626] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <span
          className="font-black tracking-tight leading-none"
          style={{ fontSize: Math.max(8, Math.round(size * 0.28)) }}
        >
          SB
        </span>
      </span>
    );
  }

  if (key.includes('1xbet') || key.includes('betking') || key.includes('msport') || key.includes('betway') || key.includes('bet')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#1D4ED8] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <span
          className="font-black tracking-tight leading-none"
          style={{ fontSize: Math.max(8, Math.round(size * 0.26)) }}
        >
          BET
        </span>
      </span>
    );
  }

  // --- Cards, Payment Rails & Wallet Top-ups ---
  if (key.includes('visa')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#1A1F71] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <span
          className="font-black italic tracking-tight leading-none"
          style={{ fontSize: Math.max(8, Math.round(size * 0.26)) }}
        >
          VISA
        </span>
      </span>
    );
  }

  if (key.includes('mastercard')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#111827] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[68%] h-[68%]">
          <circle cx="9.2" cy="12" r="5.6" fill="#EB001B" />
          <circle cx="14.8" cy="12" r="5.6" fill="#F79E1B" fillOpacity="0.9" />
        </svg>
      </span>
    );
  }

  if (key.includes('momo') || key.includes('mobile money')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#FFCB05] text-[#111827] shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <span
          className="font-black tracking-tight leading-none"
          style={{ fontSize: Math.max(8, Math.round(size * 0.24)) }}
        >
          MoMo
        </span>
      </span>
    );
  }

  if (key.includes('paystack')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#00C3F7] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <Wallet className="w-[52%] h-[52%]" />
      </span>
    );
  }

  if (key.includes('moniepoint') || key.includes('monnify') || key.includes('bank transfer')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#0361F0] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <span
          className="font-black leading-none"
          style={{ fontSize: Math.max(9, Math.round(size * 0.36)) }}
        >
          M
        </span>
      </span>
    );
  }

  if (key.includes('usdc')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#2775CA] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <span
          className="font-black leading-none"
          style={{ fontSize: Math.max(10, Math.round(size * 0.42)) }}
        >
          $
        </span>
      </span>
    );
  }

  if (key === 'ltc' || key.includes('litecoin') || key.includes('ltc ')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#345D9D] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <span
          className="font-black italic leading-none"
          style={{ fontSize: Math.max(10, Math.round(size * 0.44)) }}
        >
          Ł
        </span>
      </span>
    );
  }

  if (key === 'btc' || key.includes('bitcoin')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#F7931A] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <span
          className="font-black leading-none"
          style={{ fontSize: Math.max(10, Math.round(size * 0.44)) }}
        >
          ₿
        </span>
      </span>
    );
  }

  if (key.includes('usdt') || key.includes('tether') || key.includes('crypto') || key.includes('nowpayments')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#26A17B] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[62%] h-[62%] fill-current">
          <path d="M13.2 10.6V8.2h4.6V5.5H6.2v2.7h4.6v2.4c-3.4.2-6 .9-6 1.8s2.6 1.6 6 1.8v4.3h2.4v-4.3c3.4-.2 6-.9 6-1.8s-2.6-1.6-6-1.8zm-1.2 2.9c-2.7 0-4.9-.5-4.9-1.1 0-.5 1.8-1 4.2-1.1v1.7h1.4v-1.7c2.4.1 4.2.6 4.2 1.1 0 .6-2.2 1.1-4.9 1.1z" />
        </svg>
      </span>
    );
  }

  if (key.includes('esim') || key.includes('travel')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#0891B2] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <Globe className="w-[54%] h-[54%]" />
      </span>
    );
  }

  if (
    key.includes('pubg') ||
    key.includes('free fire') ||
    key.includes('call of duty') ||
    key.includes('codm') ||
    key.includes('roblox') ||
    key.includes('valorant') ||
    key.includes('game')
  ) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#DC2626] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <Gamepad2 className="w-[54%] h-[54%]" />
      </span>
    );
  }

  if (key.includes('steam') || key.includes('playstation') || key.includes('xbox')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#1E293B] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <Gamepad2 className="w-[54%] h-[54%]" />
      </span>
    );
  }

  if (key.includes('netflix')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#E50914] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <span
          className="font-black leading-none"
          style={{ fontSize: Math.max(10, Math.round(size * 0.44)) }}
        >
          N
        </span>
      </span>
    );
  }

  if (key.includes('amazon')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#232F3E] text-[#FF9900] shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <span
          className="font-black leading-none"
          style={{ fontSize: Math.max(10, Math.round(size * 0.42)) }}
        >
          a
        </span>
      </span>
    );
  }

  // --- Social & OTP Platforms (Virtual Numbers) ---
  if (key.includes('whatsapp')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#25D366] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[58%] h-[58%]" fill="currentColor">
          <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2zm5.79 14.01c-.24.68-1.41 1.3-1.95 1.38-.5.07-1.14.1-1.84-.12-.43-.14-.98-.32-1.69-.63-2.97-1.28-4.91-4.27-5.06-4.47-.15-.2-1.21-1.61-1.21-3.07 0-1.46.77-2.18 1.04-2.48.27-.3.59-.37.79-.37.2 0 .4.01.57.01.18.01.43-.07.67.51.24.59.84 2.04.91 2.19.07.15.12.32.02.52-.1.2-.15.32-.3.5-.15.17-.31.39-.44.52-.15.15-.3.31-.13.61.17.3.77 1.27 1.65 2.06 1.13 1.01 2.09 1.32 2.39 1.47.3.15.47.12.64-.07.17-.2.74-.86.94-1.16.2-.3.4-.25.67-.15.27.1 1.73.82 2.03.97.3.15.5.22.57.34.07.12.07.72-.17 1.4z" />
        </svg>
      </span>
    );
  }

  if (key.includes('telegram')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#229ED9] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[58%] h-[58%]" fill="currentColor">
          <path d="M21.2 4.3c.6-.2 1.2.2 1.1.9l-2.9 14.2c-.2.9-.8 1.1-1.6.7l-4.5-3.3-2.2 2.1c-.2.2-.4.4-.9.4l.3-4.6 8.3-7.5c.4-.3-.1-.5-.6-.2l-10.3 6.5-4.4-1.4c-.9-.3-.9-.9.2-1.4L21.2 4.3z" />
        </svg>
      </span>
    );
  }

  if (key.includes('instagram')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[58%] h-[58%]" fill="none" stroke="currentColor" strokeWidth="2.1">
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
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#1877F2] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[58%] h-[58%]" fill="currentColor">
          <path d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.33-.04-1.56-.14-2.86-.14-2.71 0-4.64 1.66-4.64 4.7v2.8H7v4h3V22h4v-8.5z" />
        </svg>
      </span>
    );
  }

  if (key.includes('tiktok')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#0F172A] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[56%] h-[56%]" fill="currentColor">
          <path d="M16.6 5.8A4.8 4.8 0 0 1 15.2 2h-3.1v13.1a2.7 2.7 0 1 1-2.7-2.7c.3 0 .6.05.85.14V9.3A5.8 5.8 0 1 0 15.2 15V8.6a7.8 7.8 0 0 0 4.6 1.5V7a4.7 4.7 0 0 1-3.2-1.2z" />
        </svg>
      </span>
    );
  }

  if (key.includes('google') || key.includes('gmail') || key.includes('youtube')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-white border border-slate-200 shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[62%] h-[62%]">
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
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#0F172A] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[54%] h-[54%]" fill="currentColor">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      </span>
    );
  }

  if (key.includes('discord')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#5865F2] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[60%] h-[60%]" fill="currentColor">
          <path d="M19.3 5.3A16 16 0 0 0 15.3 4c-.2.3-.4.8-.5 1.1a14.8 14.8 0 0 0-5.6 0C9 4.8 8.8 4.3 8.7 4a16 16 0 0 0-4 1.3C2.2 9 1.5 12.6 1.8 16.2a16.2 16.2 0 0 0 4.9 2.5c.4-.5.7-1.1 1-1.7-.6-.2-1.1-.5-1.6-.8l.4-.3c3.1 1.4 6.5 1.4 9.6 0l.4.3c-.5.3-1 .6-1.6.8.3.6.6 1.2 1 1.7a16.2 16.2 0 0 0 4.9-2.5c.4-4.1-.7-7.7-2.5-10.9zM8.7 14c-1 0-1.7-.9-1.7-2s.8-2 1.7-2 1.8.9 1.7 2c0 1.1-.7 2-1.7 2zm6.6 0c-1 0-1.7-.9-1.7-2s.8-2 1.7-2 1.8.9 1.7 2c0 1.1-.7 2-1.7 2z" />
        </svg>
      </span>
    );
  }

  if (key.includes('apple')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#111827] text-white shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[56%] h-[56%]" fill="currentColor">
          <path d="M16.4 12.6c0-2.1 1.7-3.1 1.8-3.2-1-1.4-2.5-1.6-3-1.6-1.3-.1-2.5.8-3.1.8-.6 0-1.6-.8-2.7-.8-1.4 0-2.7.8-3.4 2-1.5 2.5-.4 6.3 1 8.4.7 1 1.5 2.1 2.6 2.1 1 0 1.4-.7 2.7-.7 1.2 0 1.6.7 2.7.7 1.1 0 1.8-1 2.5-2 .8-1.1 1.1-2.2 1.1-2.3-.1-.1-2.2-.9-2.2-3.4zM14.3 6.3c.6-.7 1-1.7.9-2.7-.9 0-1.9.6-2.5 1.3-.5.6-1 1.6-.9 2.6 1 .1 1.9-.5 2.5-1.2z" />
        </svg>
      </span>
    );
  }

  if (key.includes('cash app') || key.includes('cashapp')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#00D632] text-white font-black shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <span style={{ fontSize: Math.max(11, Math.round(size * 0.44)) }}>$</span>
      </span>
    );
  }

  if (key.includes('paypal')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#003087] text-white font-black shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <span style={{ fontSize: Math.max(11, Math.round(size * 0.42)) }}>P</span>
      </span>
    );
  }

  if (key.includes('binance')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#F3BA2F] text-[#0F172A] shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-[58%] h-[58%]" fill="currentColor">
          <path d="M12 3 7.8 7.2 9.9 9.3 12 7.2l2.1 2.1 2.1-2.1L12 3zm-6.3 6.3L3.6 11.4l2.1 2.1 2.1-2.1-2.1-2.1zm12.6 0-2.1 2.1 2.1 2.1 2.1-2.1-2.1-2.1zM12 9.9 9.9 12 12 14.1 14.1 12 12 9.9zm-2.1 4.8-2.1 2.1L12 21l4.2-4.2-2.1-2.1L12 16.8l-2.1-2.1z" />
        </svg>
      </span>
    );
  }

  if (key.includes('snapchat')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#FFFC00] text-[#0F172A] font-black shrink-0 border border-amber-300/80`}
        aria-hidden="true"
      >
        <span style={{ fontSize: Math.max(11, Math.round(size * 0.42)) }}>S</span>
      </span>
    );
  }

  if (key.includes('openai') || key.includes('chatgpt')) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex items-center justify-center ${radiusClass} bg-[#10A37F] text-white font-black shrink-0 shadow-2xs`}
        aria-hidden="true"
      >
        <span style={{ fontSize: Math.max(9, Math.round(size * 0.34)) }}>AI</span>
      </span>
    );
  }

  const initial = (serviceName || 'T').trim().charAt(0).toUpperCase() || 'T';
  return (
    <span
      style={{ width: size, height: size }}
      className={`inline-flex items-center justify-center ${radiusClass} bg-[#7C3AED] text-white font-extrabold shrink-0 shadow-2xs`}
      aria-hidden="true"
    >
      {initial ? (
        <span style={{ fontSize: Math.max(11, Math.round(size * 0.42)) }}>{initial}</span>
      ) : (
        <Smartphone className="w-[50%] h-[50%]" />
      )}
    </span>
  );
}

export interface TransactionDetailRow {
  label: string;
  value: string;
  copyValue?: string;
  copyToast?: string;
  highlight?: boolean;
}

export interface UnifiedTransactionReceiptData {
  id: string;
  brandKey: string;
  brandTitle: string;
  amountKobo: number;
  isFree?: boolean;
  status: 'successful' | 'pending' | 'refunded' | 'failed';
  statusLabel: string;
  transactionType: string;
  paymentMethod: string;
  transactionNo: string;
  createdAt: string;
  extraRows: TransactionDetailRow[];
  isElectricityPrepaid?: boolean;
  meterToken?: string | null;
  units?: string | null;
  meterNumber?: string | null;
  customerName?: string | null;
}

function formatMeterTokenDisplay(raw: string): string {
  const digits = raw.replace(/\s+/g, '');
  if (/^\d{12,24}$/.test(digits)) {
    return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
  }
  return raw;
}

function formatAmountNairaExact(amountKobo: number, isFree?: boolean): string {
  if (isFree || amountKobo === 0) return '₦0.00';
  const ngn = amountKobo / 100;
  return `₦${ngn.toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatOpayStyleDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Recent';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = d.getDate();
  const suffix =
    day % 10 === 1 && day !== 11
      ? 'st'
      : day % 10 === 2 && day !== 12
        ? 'nd'
        : day % 10 === 3 && day !== 13
          ? 'rd'
          : 'th';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${months[d.getMonth()]} ${day}${suffix}, ${d.getFullYear()} ${hh}:${mm}:${ss}`;
}

function detectWalletTransactionType(tx: WalletTransactionRecord): string {
  const text = `${tx.title} ${tx.subtitle}`.toLowerCase();
  if (tx.kind === 'deposit' || tx.direction === 'credit') return 'Wallet Deposit';
  if (text.includes('airtime')) return 'Airtime';
  if (text.includes('data')) return 'Mobile Data';
  if (text.includes('dstv') || text.includes('gotv') || text.includes('startimes') || text.includes('cable')) {
    return 'Cable TV';
  }
  if (
    text.includes('electr') ||
    text.includes('ekedc') ||
    text.includes('ikedc') ||
    text.includes('aedc') ||
    text.includes('kedco') ||
    text.includes('phed') ||
    text.includes('eedc') ||
    text.includes('ibedc')
  ) {
    return 'Electricity';
  }
  if (text.includes('bet')) return 'Betting Top-up';
  if (tx.serviceCategory === 'game-topup' || text.includes('pubg') || text.includes('free fire') || text.includes('roblox') || text.includes('valorant') || text.includes('game')) {
    return 'Game Top-Up';
  }
  if (tx.serviceCategory === 'gift-card' || text.includes('gift card') || text.includes('steam') || text.includes('playstation')) {
    return 'Gift Card';
  }
  if (tx.serviceKind === 'social-boost' || tx.serviceCategory === 'social-boost') {
    return 'Social Boost';
  }
  if (tx.serviceCategory === 'virtual-card' || text.includes('card')) return 'Virtual Card';
  if (tx.serviceCategory === 'travel-esim' || text.includes('esim')) return 'Travel eSIM';
  return 'Digital Service';
}

function detectBrandTitleFromWalletTx(tx: WalletTransactionRecord): string {
  if (tx.kind === 'deposit') {
    if (tx.coinSymbol) return `${tx.coinSymbol} Deposit`;
    if (tx.provider === 'nowpayments') return 'USDT Deposit';
    if (tx.provider === 'paystack_ghana_momo') return 'Ghana Mobile Money';
    if (tx.provider === 'monnify') return 'Moniepoint Transfer';
    if (tx.provider === 'paystack') return 'Paystack Deposit';
  }
  if (tx.serviceKind === 'social-boost' || tx.serviceCategory === 'social-boost') {
    const plat = (tx.socialPlatform || '').toLowerCase();
    if (plat === 'instagram') return 'Instagram Boost';
    if (plat === 'tiktok') return 'TikTok Boost';
    if (plat === 'youtube') return 'YouTube Boost';
    if (plat === 'telegram') return 'Telegram Boost';
    if (plat === 'facebook') return 'Facebook Boost';
    if (plat === 'x') return 'X (Twitter) Boost';
    return 'Social Boost';
  }
  const text = `${tx.title} ${tx.subtitle}`.toLowerCase();
  if (text.includes('mtn')) return 'MTN';
  if (text.includes('airtel')) return 'Airtel';
  if (text.includes('glo')) return 'Glo';
  if (text.includes('9mobile')) return '9mobile';
  if (text.includes('dstv')) return 'DStv';
  if (text.includes('gotv')) return 'GOtv';
  if (text.includes('startimes')) return 'StarTimes';
  if (text.includes('ekedc') || text.includes('eko')) return 'EKEDC';
  if (text.includes('ikedc') || text.includes('ikeja')) return 'IKEDC';
  if (text.includes('aedc') || text.includes('abuja')) return 'AEDC';
  if (text.includes('kedco') || text.includes('kano')) return 'KEDCO';
  if (text.includes('phed') || text.includes('port harcourt')) return 'PHED';
  if (text.includes('eedc') || text.includes('enugu')) return 'EEDC';
  if (text.includes('ibedc') || text.includes('ibadan')) return 'IBEDC';
  if (text.includes('bet9ja')) return 'Bet9ja';
  if (text.includes('sportybet')) return 'SportyBet';
  if (text.includes('1xbet')) return '1xBet';
  if (text.includes('betking')) return 'BetKing';
  if (text.includes('momo') || text.includes('mobile money')) return 'Ghana Mobile Money';
  if (text.includes('paystack')) return 'Paystack Deposit';
  if (text.includes('moniepoint') || text.includes('monnify')) return 'Moniepoint Transfer';
  if (text.includes('usdc')) return 'USDC Deposit';
  if (text.includes('litecoin') || text.includes('ltc')) return 'LTC Deposit';
  if (text.includes('crypto') || text.includes('usdt') || text.includes('nowpayments')) {
    return 'USDT Deposit';
  }
  return tx.title || 'Twele';
}

function extractRecipientFromSubtitle(subtitle: string): string | null {
  const phoneMatch = subtitle.match(/(?:\+?234|0)[789][01]\d{8}/);
  if (phoneMatch) return phoneMatch[0];
  const digitsMatch = subtitle.match(/\b\d{10,13}\b/);
  if (digitsMatch) return digitsMatch[0];
  return null;
}

export function buildWalletTransactionReceiptData(
  tx: WalletTransactionRecord
): UnifiedTransactionReceiptData {
  const normStatus = (tx.status || '').toLowerCase();
  const isCredit = tx.direction === 'credit';
  const isCryptoDeposit =
    tx.kind === 'deposit' && (tx.provider === 'nowpayments' || Boolean(tx.coinSymbol));

  const status: UnifiedTransactionReceiptData['status'] =
    normStatus === 'success' ||
    normStatus === 'completed' ||
    normStatus === 'credited' ||
    normStatus === 'finished' ||
    normStatus === 'confirmed'
      ? 'successful'
      : normStatus === 'refunded'
        ? 'refunded'
        : normStatus === 'failed' || normStatus === 'expired'
          ? 'failed'
          : 'pending';

  const statusLabel =
    status === 'successful'
      ? tx.serviceKind === 'social-boost' || tx.serviceCategory === 'social-boost'
        ? 'Completed'
        : isCredit
          ? 'Successful'
          : 'Successful'
      : status === 'refunded'
        ? 'Refunded'
        : status === 'failed'
          ? normStatus === 'expired'
            ? 'Expired'
            : 'Failed'
          : normStatus === 'processing'
            ? 'Processing'
            : normStatus === 'confirming' || normStatus === 'sending'
              ? 'Confirming'
              : 'Pending';

  const txType = isCryptoDeposit ? 'Crypto Deposit' : detectWalletTransactionType(tx);
  const brandTitle = detectBrandTitleFromWalletTx(tx);
  const recipient = extractRecipientFromSubtitle(tx.subtitle || '');

  const extraRows: TransactionDetailRow[] = [];

  if (isCryptoDeposit) {
    const coin = tx.coinSymbol || 'USDT';
    const network = tx.coinNetwork || 'TRC20';
    if (typeof tx.cryptoAmount === 'number' && tx.cryptoAmount > 0) {
      extraRows.push({
        label: 'Crypto Amount',
        value: `${Number(tx.cryptoAmount.toFixed(4))} ${coin}`,
        highlight: true,
      });
    } else if (typeof tx.amountUsd === 'number' && tx.amountUsd > 0) {
      extraRows.push({
        label: 'Crypto Amount',
        value: `${tx.amountUsd.toFixed(2)} ${coin}`,
        highlight: true,
      });
    }
    extraRows.push({
      label: 'Network',
      value: network,
    });
    if (typeof tx.amountUsd === 'number' && tx.amountUsd > 0) {
      extraRows.push({
        label: 'USD Equivalent',
        value: `$${tx.amountUsd.toFixed(2)}`,
      });
    }
    extraRows.push({
      label: status === 'successful' ? 'Naira Credited' : 'Naira to Credit',
      value: formatAmountNairaExact(tx.amountKobo),
    });
    if (tx.payAddress) {
      const compactAddr =
        tx.payAddress.length > 22
          ? `${tx.payAddress.slice(0, 10)}...${tx.payAddress.slice(-8)}`
          : tx.payAddress;
      extraRows.push({
        label: 'Deposit Address',
        value: compactAddr,
        copyValue: tx.payAddress,
        copyToast: 'Deposit address copied',
      });
    }
  } else if (tx.kind === 'deposit') {
    extraRows.push({
      label: 'Funding Method',
      value: tx.paymentChannel || tx.subtitle || 'Wallet Deposit',
    });
    extraRows.push({
      label: status === 'successful' ? 'Naira Credited' : 'Naira to Credit',
      value: formatAmountNairaExact(tx.amountKobo),
    });
  } else {
    const isElectricity = txType === 'Electricity' || Boolean(tx.meterToken);
    const meterToken = tx.meterToken || (isElectricity && tx.fulfillmentCode ? tx.fulfillmentCode : null);
    const isPrepaid = isElectricity && (Boolean(meterToken) || tx.title.toLowerCase().includes('prepaid'));

    if (isElectricity) {
      if (tx.meterNo || recipient) {
        extraRows.push({
          label: 'Meter Number',
          value: tx.meterNo || recipient || 'N/A',
          copyValue: tx.meterNo || recipient || undefined,
          copyToast: 'Meter number copied',
        });
      }
      if (tx.customerName) {
        extraRows.push({
          label: 'Customer Name',
          value: tx.customerName,
        });
      }
      if (tx.units) {
        extraRows.push({
          label: 'Units Purchased',
          value: `${tx.units} kWh`,
          highlight: true,
        });
      }
      if (tx.discoName) {
        extraRows.push({
          label: 'Provider (DISCO)',
          value: tx.discoName,
        });
      }
    } else if (txType === 'Airtime' || txType === 'Mobile Data') {
      const phone = tx.phone || recipient;
      if (phone) {
        extraRows.push({
          label: 'Phone Number',
          value: phone,
          copyValue: phone,
          copyToast: 'Phone number copied',
        });
      }
      extraRows.push({
        label: 'Network',
        value: tx.telco || brandTitle,
      });
      if (tx.planName) {
        extraRows.push({
          label: 'Plan Name',
          value: tx.planName,
        });
      }
    } else if (txType === 'Social Boost') {
      extraRows.push({
        label: 'Service',
        value: tx.title || 'Social Boost',
      });
      if (typeof tx.quantity === 'number' && tx.quantity > 0) {
        extraRows.push({
          label: 'Quantity',
          value: tx.quantity.toLocaleString('en-US'),
          highlight: true,
        });
      }
      const linkVal = tx.targetLink || tx.subtitle;
      if (linkVal) {
        const compactLink =
          linkVal.length > 34
            ? `${linkVal.replace(/^https?:\/\//i, '').slice(0, 22)}...${linkVal.slice(-8)}`
            : linkVal.replace(/^https?:\/\//i, '');
        extraRows.push({
          label: 'Target Link',
          value: compactLink,
          copyValue: linkVal,
          copyToast: 'Target link copied',
        });
      }
      extraRows.push({
        label: 'Network',
        value: 'Social Gateway',
      });
    } else {
      if (recipient) {
        extraRows.push({
          label: txType === 'Cable TV' ? 'Smartcard / IUC' : 'Recipient Mobile',
          value: recipient,
          copyValue: recipient,
          copyToast: 'Recipient copied',
        });
      } else if (tx.subtitle && tx.subtitle.trim()) {
        extraRows.push({
          label:
            txType === 'Game Top-Up'
              ? 'Player / Account'
              : txType === 'Travel eSIM'
                ? 'Destination Plan'
                : 'Details',
          value: tx.subtitle.trim(),
        });
      }
    }

    if (tx.fulfillmentCode && !isElectricity && txType !== 'Social Boost') {
      extraRows.push({
        label: tx.fulfillmentLabel || 'Token / PIN',
        value: tx.fulfillmentCode,
        copyValue: tx.fulfillmentCode,
        copyToast: 'Code copied',
        highlight: true,
      });
    }
  }

  const isElectricity = txType === 'Electricity' || Boolean(tx.meterToken);
  const resolvedToken = tx.meterToken || (isElectricity && tx.fulfillmentCode ? tx.fulfillmentCode : null);
  const isPrepaid = isElectricity && (Boolean(resolvedToken) || tx.title.toLowerCase().includes('prepaid'));

  const paymentMethodLabel = isCredit
    ? tx.paymentChannel ||
      (tx.provider === 'monnify'
        ? 'Moniepoint Transfer'
        : tx.provider === 'paystack_ghana_momo'
          ? 'Ghana Mobile Money'
          : tx.provider === 'nowpayments'
            ? `${tx.coinSymbol || 'USDT'} (${tx.coinNetwork || 'TRC20'})`
            : 'Paystack')
    : 'Twele Wallet';

  return {
    id: tx.id,
    brandKey: `${tx.coinSymbol || ''} ${tx.paymentChannel || ''} ${tx.title} ${tx.subtitle} ${tx.serviceCategory || ''}`.trim(),
    brandTitle,
    amountKobo: tx.amountKobo,
    status,
    statusLabel,
    transactionType: txType,
    paymentMethod: paymentMethodLabel,
    transactionNo: tx.reference || tx.id,
    createdAt: tx.createdAt,
    extraRows,
    isElectricityPrepaid: isPrepaid,
    meterToken: resolvedToken,
    units: tx.units || null,
    meterNumber: tx.meterNo || recipient || null,
    customerName: tx.customerName || null,
  };
}

export function buildSmsOrderReceiptData(
  order: OrderRecord,
  otpMessage?: VerificationMessage | null,
  otpCode?: string | null
): UnifiedTransactionReceiptData {
  const country = COUNTRY_OPTIONS.find((c) => c.code === order.region);
  const code = otpCode || otpMessage?.extractedCode || null;
  const isRefunded = order.status === 'refunded';
  const isSuccessful = order.status === 'completed' || Boolean(code);

  const status: UnifiedTransactionReceiptData['status'] = isRefunded
    ? 'refunded'
    : isSuccessful
      ? 'successful'
      : 'pending';

  const statusLabel = isRefunded
    ? 'Refunded'
    : isSuccessful
      ? 'Successful'
      : 'Waiting for SMS';

  const extraRows: TransactionDetailRow[] = [
    {
      label: 'Virtual Number',
      value: order.address,
      copyValue: order.address,
      copyToast: 'Phone number copied',
    },
    {
      label: 'SMS Code',
      value: code || (isRefunded ? 'Not received' : 'Waiting...'),
      copyValue: code || undefined,
      copyToast: code ? 'Verification code copied' : undefined,
      highlight: Boolean(code),
    },
    {
      label: 'Country',
      value: country ? `${country.flag} ${country.name}` : order.region,
    },
  ];

  return {
    id: order.id,
    brandKey: order.platformName,
    brandTitle: order.platformName,
    amountKobo: order.costCents,
    isFree: order.costCents === 0,
    status,
    statusLabel,
    transactionType: order.rentalMode === 'rental_30d' ? '30-Day Virtual Rental' : 'Virtual Number',
    paymentMethod: 'Twele Wallet',
    transactionNo: order.id,
    createdAt: order.createdAt,
    extraRows,
  };
}

interface TransactionDetailsReceiptProps {
  receipt: UnifiedTransactionReceiptData;
  onClose: () => void;
  onCopyToast: (msg: string) => void;
  onReportIssue?: () => void;
}

export function TransactionDetailsReceipt({
  receipt,
  onClose,
  onCopyToast,
  onReportIssue,
}: TransactionDetailsReceiptProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isShareSheetOpen, setIsShareSheetOpen] = useState(false);
  const [generatingFormat, setGeneratingFormat] = useState<ReceiptExportFormat | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isShareSheetOpen && !generatingFormat) {
        setIsShareSheetOpen(false);
        setExportError(null);
      } else if (!isShareSheetOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isShareSheetOpen, generatingFormat, onClose]);

  const handleCopy = (key: string, value: string, toastMsg: string) => {
    void navigator.clipboard.writeText(value);
    setCopiedKey(key);
    onCopyToast(toastMsg);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1600);
  };

  const handleExportReceipt = async (format: ReceiptExportFormat) => {
    if (generatingFormat) return;
    setGeneratingFormat(format);
    setExportError(null);
    try {
      const outcome = await exportAndShareReceipt(
        {
          brandTitle: receipt.brandTitle,
          amountFormatted: formatAmountNairaExact(receipt.amountKobo, receipt.isFree),
          status: receipt.status,
          statusLabel: receipt.statusLabel,
          transactionType: receipt.transactionType,
          paymentMethod: receipt.paymentMethod,
          transactionNo: receipt.transactionNo,
          transactionDate: formatOpayStyleDate(receipt.createdAt),
          extraRows: receipt.extraRows.map((row) => ({
            label: row.label,
            value: row.value,
            highlight: row.highlight,
          })),
        },
        format
      );
      if (outcome.status === 'shared') {
        setIsShareSheetOpen(false);
        onCopyToast(
          format === 'pdf' ? 'PDF receipt shared successfully' : 'Image receipt shared successfully'
        );
      } else if (outcome.status === 'downloaded') {
        setIsShareSheetOpen(false);
        onCopyToast(
          format === 'pdf'
            ? 'Official PDF receipt downloaded'
            : 'Official PNG receipt saved to device'
        );
      }
    } catch {
      setExportError(
        format === 'pdf'
          ? 'Could not generate the PDF receipt right now. Please try again.'
          : 'Could not generate the receipt image right now. Please try again.'
      );
    } finally {
      setGeneratingFormat(null);
    }
  };

  const statusTone =
    receipt.status === 'successful'
      ? { color: 'text-[#16A34A]', Icon: CheckCircle2 }
      : receipt.status === 'refunded'
        ? { color: 'text-[#6D28D9]', Icon: RotateCcw }
        : receipt.status === 'failed'
          ? { color: 'text-rose-600', Icon: XCircle }
          : { color: 'text-amber-600', Icon: Clock };

  const StatusIcon = statusTone.Icon;
  const formattedAmount = formatAmountNairaExact(receipt.amountKobo, receipt.isFree);

  const modalContent = (
    <div
      className="fixed inset-0 z-[90] bg-[#F7F6FB] flex flex-col text-slate-900 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Transaction Details"
    >
      {/* Signature inside website wavy white-and-lavender background */}
      <AppBackground />

      {/* Clean OPay-Style Header: Clear Back arrow + centered title (NO headset support icon) */}
      <header className="relative z-10 shrink-0 pt-[env(safe-area-inset-top)] bg-white/92 backdrop-blur-md border-b border-purple-100/80 shadow-[0_1px_10px_rgba(124,58,237,0.05)]">
        <div className="max-w-lg mx-auto px-3 h-14 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            aria-label="Go back"
            className="min-h-[44px] px-3 rounded-xl hover:bg-purple-50 active:bg-purple-100/70 text-slate-800 inline-flex items-center gap-1.5 text-sm font-bold cursor-pointer transition-colors shrink-0"
          >
            <ArrowLeft className="w-5 h-5 text-[#6D28D9]" />
            <span>Back</span>
          </button>
          <h2 className="text-[16px] font-bold text-slate-900 font-display tracking-tight truncate">
            Transaction Details
          </h2>
          <div className="w-[72px] shrink-0" aria-hidden="true" />
        </div>
      </header>

      {/* Scrollable Receipt Cards floating over the inside website background */}
      <div className="relative z-10 flex-1 overflow-y-auto px-4 pt-4 pb-8">
        <div className="max-w-lg mx-auto space-y-4">
          {/* Hero Summary Card with Overlapping Purchased Service/Network/Coin Logo (NO Bonus/Cashback row) */}
          <div className="relative bg-white/95 backdrop-blur-xs rounded-3xl px-5 pt-11 pb-6 mt-7 text-center shadow-[0_6px_24px_rgba(124,58,237,0.08)] border border-purple-100/80">
            <div className="absolute -top-7 left-1/2 -translate-x-1/2 w-14 h-14 rounded-full ring-4 ring-white shadow-md flex items-center justify-center bg-white overflow-hidden">
              <ServiceBrandLogo serviceName={receipt.brandKey} size={56} shape="circle" />
            </div>

            <div className="text-[15px] font-bold text-slate-800 font-display">
              {receipt.brandTitle}
            </div>

            <div className="mt-2 text-[32px] font-extrabold font-mono tabular-nums tracking-tight text-slate-900 leading-tight">
              {formattedAmount}
            </div>

            <div
              className={`mt-2.5 inline-flex items-center justify-center gap-1.5 text-sm font-bold ${statusTone.color}`}
            >
              <StatusIcon className="w-4 h-4 shrink-0" />
              <span>{receipt.statusLabel}</span>
            </div>
          </div>

          {/* Prominent Prepaid Electricity Token Box (20-digit token with 1-Tap Copy Token) */}
          {receipt.isElectricityPrepaid && receipt.meterToken && receipt.status === 'successful' && (
            <div className="bg-gradient-to-br from-[#7C3AED] via-[#6D28D9] to-[#5B21B6] text-white rounded-3xl p-5 shadow-[0_8px_30px_rgba(124,58,237,0.25)] space-y-3.5 border border-purple-400/30">
              <div className="flex items-center justify-between">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 text-purple-100 text-[11px] font-bold">
                  <Zap className="w-3.5 h-3.5 text-amber-300 fill-amber-300" />
                  <span>Prepaid Meter Token</span>
                </div>
                {receipt.units && (
                  <span className="text-xs font-mono font-bold text-emerald-300 bg-emerald-950/40 border border-emerald-500/30 px-2.5 py-1 rounded-full">
                    {receipt.units} kWh
                  </span>
                )}
              </div>

              <div className="bg-black/25 backdrop-blur-xs rounded-2xl p-4 text-center border border-white/15">
                <div className="text-xs font-medium text-purple-200 mb-1">20-Digit Recharge Token</div>
                <div className="text-xl sm:text-2xl font-mono font-black tracking-widest text-white select-all">
                  {formatMeterTokenDisplay(receipt.meterToken)}
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  handleCopy(
                    'prepaid-token',
                    receipt.meterToken!.replace(/\s+/g, ''),
                    'Meter token copied to clipboard'
                  )
                }
                className="w-full min-h-[46px] py-2.5 px-4 rounded-full bg-white hover:bg-purple-50 active:scale-[0.98] text-[#6D28D9] text-sm font-bold flex items-center justify-center gap-2 shadow-md cursor-pointer transition-all"
              >
                {copiedKey === 'prepaid-token' ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600" />
                    <span>Token Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>1-Tap Copy Token</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* Transaction Details Key-Value Breakdown Card */}
          <div className="bg-white/95 backdrop-blur-xs rounded-3xl p-5 shadow-[0_6px_24px_rgba(124,58,237,0.08)] border border-purple-100/80 space-y-4">
            <h3 className="text-[15px] font-bold text-slate-900 font-display">
              Transaction Details
            </h3>

            <div className="space-y-3.5 text-[13px]">
              {receipt.extraRows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-start justify-between gap-4 leading-snug"
                >
                  <span className="text-slate-500 font-medium shrink-0">{row.label}</span>
                  {row.copyValue ? (
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(
                          `row-${row.label}`,
                          row.copyValue!,
                          row.copyToast || `${row.label} copied`
                        )
                      }
                      className={`inline-flex items-center gap-1.5 text-right font-mono font-bold cursor-pointer break-all ${
                        row.highlight
                          ? 'px-2.5 py-1 rounded-lg bg-[#F5F3FF] border border-[#DDD6FE] text-[#6D28D9]'
                          : 'text-slate-900 hover:text-[#7C3AED]'
                      }`}
                    >
                      <span>{row.value}</span>
                      {copiedKey === `row-${row.label}` ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                    </button>
                  ) : (
                    <span className="text-slate-900 font-semibold text-right break-words">
                      {row.value}
                    </span>
                  )}
                </div>
              ))}

              <div className="flex items-center justify-between gap-4">
                <span className="text-slate-500 font-medium shrink-0">Transaction Type</span>
                <span className="text-slate-900 font-semibold text-right">
                  {receipt.transactionType}
                </span>
              </div>

              <div className="flex items-center justify-between gap-4">
                <span className="text-slate-500 font-medium shrink-0">Payment Method</span>
                <span className="text-slate-900 font-semibold text-right">
                  {receipt.paymentMethod}
                </span>
              </div>

              <div className="flex items-center justify-between gap-4">
                <span className="text-slate-500 font-medium shrink-0">Transaction No.</span>
                <button
                  type="button"
                  onClick={() =>
                    handleCopy('tx-no', receipt.transactionNo, 'Transaction number copied')
                  }
                  className="inline-flex items-center gap-1.5 font-mono font-semibold text-slate-900 hover:text-[#7C3AED] text-right min-w-0 cursor-pointer"
                >
                  <span className="truncate max-w-[180px] sm:max-w-[230px]">
                    {receipt.transactionNo}
                  </span>
                  {copiedKey === 'tx-no' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  )}
                </button>
              </div>

              <div className="flex items-center justify-between gap-4">
                <span className="text-slate-500 font-medium shrink-0">Transaction Date</span>
                <span className="text-slate-900 font-semibold font-mono text-[12px] text-right tabular-nums">
                  {formatOpayStyleDate(receipt.createdAt)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Two-Button Action Bar: Report Issue + Share Receipt */}
      <div className="relative z-10 shrink-0 bg-white/92 backdrop-blur-md border-t border-purple-100/80 px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="max-w-lg mx-auto grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              onClose();
              onReportIssue?.();
            }}
            className="min-h-[48px] py-3 px-4 rounded-full bg-[#EDE9FE] hover:bg-[#DDD6FE] text-[#6D28D9] text-sm font-bold cursor-pointer transition-colors"
          >
            Report Issue
          </button>
          <button
            type="button"
            onClick={() => {
              setExportError(null);
              setIsShareSheetOpen(true);
            }}
            className="min-h-[48px] py-3 px-4 rounded-full bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm font-bold shadow-sm inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <Share2 className="w-4 h-4" />
            <span>Share Receipt</span>
          </button>
        </div>
      </div>

      {/* OPay-Style Share Receipt Bottom Sheet: Share as Image (PNG) or Share as PDF */}
      {isShareSheetOpen && (
        <div
          className="fixed inset-0 z-[95] bg-slate-950/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => {
            if (!generatingFormat) {
              setIsShareSheetOpen(false);
              setExportError(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="share-receipt-sheet-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-purple-100 overflow-hidden pb-[max(1.25rem,env(safe-area-inset-bottom))]"
          >
            {/* Mobile Drag Handle */}
            <div className="pt-3 pb-1 flex justify-center sm:hidden" aria-hidden="true">
              <div className="w-10 h-1.5 rounded-full bg-slate-200" />
            </div>

            {/* Sheet Header */}
            <div className="px-5 pt-2 pb-3 flex items-center justify-between border-b border-slate-100">
              <div>
                <h3
                  id="share-receipt-sheet-title"
                  className="text-base font-bold text-slate-900 font-display"
                >
                  Share Receipt
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Choose an official non-editable receipt format
                </p>
              </div>
              <button
                type="button"
                disabled={Boolean(generatingFormat)}
                onClick={() => {
                  setIsShareSheetOpen(false);
                  setExportError(null);
                }}
                aria-label="Close share options"
                className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Official Receipt Mini-Preview */}
              <div className="rounded-2xl border border-purple-100 overflow-hidden bg-[#F8F7FD]">
                <div className="bg-gradient-to-r from-[#743DE3] to-[#5B21B6] px-4 py-2.5 flex items-center justify-between gap-2 text-white">
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src="/pwa-512x512.png"
                      alt="Twele"
                      width={24}
                      height={24}
                      referrerPolicy="no-referrer"
                      className="w-6 h-6 rounded-md object-cover ring-1 ring-white/25 shrink-0"
                    />
                    <span className="text-xs font-bold font-display tracking-tight truncate">
                      Twele
                    </span>
                  </div>
                  <span className="text-[11px] font-semibold text-purple-100 shrink-0">
                    Official E-Receipt
                  </span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between gap-3 bg-white">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-500 truncate">
                      {receipt.brandTitle}
                    </div>
                    <div className="text-lg font-extrabold font-mono tabular-nums text-slate-900 mt-0.5">
                      {formattedAmount}
                    </div>
                  </div>
                  <div
                    className={`inline-flex items-center gap-1 text-xs font-bold shrink-0 ${statusTone.color}`}
                  >
                    <StatusIcon className="w-3.5 h-3.5" />
                    <span>{receipt.statusLabel}</span>
                  </div>
                </div>
              </div>

              {exportError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700">
                  {exportError}
                </div>
              )}

              {/* OPay-Style Dual Format Actions: Share as PDF & Share as Image */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={Boolean(generatingFormat)}
                  onClick={() => void handleExportReceipt('image')}
                  className="min-h-[88px] p-4 rounded-2xl border border-purple-200 bg-[#F8F6FF] hover:bg-[#F1ECFE] active:scale-[0.98] text-left flex flex-col items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60"
                >
                  <div className="w-11 h-11 rounded-2xl bg-white border border-purple-100 shadow-2xs flex items-center justify-center text-[#7C3AED]">
                    {generatingFormat === 'image' ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <ImageIcon className="w-5 h-5" />
                    )}
                  </div>
                  <div className="text-center">
                    <div className="text-sm font-bold text-slate-900">
                      {generatingFormat === 'image' ? 'Generating...' : 'Share as Image'}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">PNG Receipt</div>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={Boolean(generatingFormat)}
                  onClick={() => void handleExportReceipt('pdf')}
                  className="min-h-[88px] p-4 rounded-2xl border border-[#7C3AED] bg-[#7C3AED] hover:bg-[#6D28D9] active:scale-[0.98] text-left flex flex-col items-center justify-center gap-2 shadow-sm transition-all cursor-pointer disabled:opacity-60"
                >
                  <div className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center text-white">
                    {generatingFormat === 'pdf' ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <FileText className="w-5 h-5" />
                    )}
                  </div>
                  <div className="text-center">
                    <div className="text-sm font-bold text-white">
                      {generatingFormat === 'pdf' ? 'Generating...' : 'Share as PDF'}
                    </div>
                    <div className="text-[11px] text-purple-100 mt-0.5">Official PDF</div>
                  </div>
                </button>
              </div>

              <button
                type="button"
                disabled={Boolean(generatingFormat)}
                onClick={() => {
                  setIsShareSheetOpen(false);
                  setExportError(null);
                }}
                className="w-full min-h-[46px] py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold cursor-pointer transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
}

interface OrderReceiptModalProps {
  order: OrderRecord;
  otpMessage?: VerificationMessage | null;
  otpCode?: string | null;
  onClose: () => void;
  onCopyToast: (msg: string) => void;
  onReportIssue?: () => void;
}

export function OrderReceiptModal({
  order,
  otpMessage,
  otpCode,
  onClose,
  onCopyToast,
  onReportIssue,
}: OrderReceiptModalProps) {
  const receipt = buildSmsOrderReceiptData(order, otpMessage, otpCode);
  return (
    <TransactionDetailsReceipt
      receipt={receipt}
      onClose={onClose}
      onCopyToast={onCopyToast}
      onReportIssue={onReportIssue}
    />
  );
}

interface WalletTransactionReceiptModalProps {
  transaction: WalletTransactionRecord;
  onClose: () => void;
  onCopyToast: (msg: string) => void;
  onReportIssue?: () => void;
}

export function WalletTransactionReceiptModal({
  transaction,
  onClose,
  onCopyToast,
  onReportIssue,
}: WalletTransactionReceiptModalProps) {
  const receipt = buildWalletTransactionReceiptData(transaction);
  return (
    <TransactionDetailsReceipt
      receipt={receipt}
      onClose={onClose}
      onCopyToast={onCopyToast}
      onReportIssue={onReportIssue}
    />
  );
}
