interface TweleBrandLogoProps {
  variant?: 'header' | 'splash' | 'auth';
  className?: string;
}

/**
 * Clean purple & gold Twele brand emblem + wordmark (no "SMS" suffix).
 */
export function TweleBrandLogo({ variant = 'header', className = '' }: TweleBrandLogoProps) {
  if (variant === 'splash') {
    return (
      <div className={`flex flex-col items-center justify-center ${className}`}>
        <div className="relative w-28 h-28 rounded-[30px] bg-white/14 border border-white/25 shadow-2xl shadow-black/25 flex items-center justify-center backdrop-blur-xs">
          {/* Subtle golden halo glow */}
          <div
            aria-hidden="true"
            className="absolute -inset-1 rounded-[32px] bg-gradient-to-tr from-[#F59E0B]/35 via-transparent to-[#FDE68A]/35 blur-md pointer-events-none"
          />
          <svg
            viewBox="0 0 88 88"
            fill="none"
            className="relative w-20 h-20"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="twele-gold-splash" x1="14" y1="14" x2="74" y2="74" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FDE68A" />
                <stop offset="50%" stopColor="#F59E0B" />
                <stop offset="100%" stopColor="#D97706" />
              </linearGradient>
              <linearGradient id="twele-swoosh-splash" x1="12" y1="62" x2="78" y2="30" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FDE68A" />
                <stop offset="55%" stopColor="#F59E0B" />
                <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.9" />
              </linearGradient>
            </defs>
            {/* Signal waves top-right in gold */}
            <path
              d="M58 18C64.5 18 70 23.5 70 30"
              stroke="url(#twele-gold-splash)"
              strokeWidth="4.5"
              strokeLinecap="round"
            />
            <path
              d="M58 26C60.5 26 62.5 28 62.5 30.5"
              stroke="url(#twele-gold-splash)"
              strokeWidth="4.2"
              strokeLinecap="round"
            />
            {/* Main crisp white emblem bubble */}
            <path
              d="M20 34C20 26.268 26.268 20 34 20H50C57.732 20 64 26.268 64 34V46C64 53.732 57.732 60 50 60H44L51 70L34 60C26.268 60 20 53.732 20 46V34Z"
              fill="#FFFFFF"
            />
            {/* Styled bold T monogram in purple & gold inside bubble */}
            <path
              d="M31 32.5H53"
              stroke="#5B11ED"
              strokeWidth="5.5"
              strokeLinecap="round"
            />
            <path
              d="M42 32.5V50.5"
              stroke="#5B11ED"
              strokeWidth="5.5"
              strokeLinecap="round"
            />
            <circle cx="52.5" cy="48.5" r="3.4" fill="url(#twele-gold-splash)" />
            {/* Gold orbital swoosh */}
            <path
              d="M12 52C18 66 47 64 76 42"
              stroke="url(#twele-swoosh-splash)"
              strokeWidth="4"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>
    );
  }

  if (variant === 'auth') {
    return (
      <div className={`flex flex-col items-center text-center gap-2.5 ${className}`}>
        <div className="relative w-16 h-16 rounded-2xl bg-gradient-to-br from-[#5B11ED] via-[#6D28D9] to-[#430BB8] shadow-lg shadow-[#5B11ED]/25 flex items-center justify-center ring-2 ring-[#F59E0B]/40">
          <svg viewBox="0 0 64 64" fill="none" className="w-12 h-12" aria-hidden="true">
            <defs>
              <linearGradient id="twele-gold-auth" x1="10" y1="10" x2="54" y2="54" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FDE68A" />
                <stop offset="55%" stopColor="#F59E0B" />
                <stop offset="100%" stopColor="#D97706" />
              </linearGradient>
            </defs>
            <path d="M43 13C48 13 52 17 52 22" stroke="url(#twele-gold-auth)" strokeWidth="3.5" strokeLinecap="round" />
            <path
              d="M14 25C14 19.477 18.477 15 24 15H37C42.523 15 47 19.477 47 25V34C47 39.523 42.523 44 37 44H33L38 51L25 44H24C18.477 44 14 39.523 14 34V25Z"
              fill="#FFFFFF"
            />
            <path d="M22.5 24.5H38.5" stroke="#5B11ED" strokeWidth="4.2" strokeLinecap="round" />
            <path d="M30.5 24.5V37.5" stroke="#5B11ED" strokeWidth="4.2" strokeLinecap="round" />
            <circle cx="38.5" cy="36" r="2.6" fill="url(#twele-gold-auth)" />
            <path d="M9 39C14 49 35 48 55 32" stroke="url(#twele-gold-auth)" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
        <div className="flex items-center gap-1">
          <span className="text-2xl sm:text-3xl font-extrabold tracking-tight font-display bg-gradient-to-r from-[#5B11ED] via-[#6D28D9] to-[#4C1D95] bg-clip-text text-transparent">
            Twele
          </span>
          <span className="w-2 h-2 rounded-full bg-gradient-to-tr from-[#D97706] to-[#FDE68A] mb-3 shadow-xs" />
        </div>
      </div>
    );
  }

  // Compact centered purple & gold header logo
  return (
    <div className={`inline-flex items-center justify-center gap-2 ${className}`}>
      <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#5B11ED] via-[#6D28D9] to-[#430BB8] shadow-sm shadow-[#5B11ED]/25 ring-1 ring-[#F59E0B]/45 flex items-center justify-center shrink-0">
        <svg viewBox="0 0 64 64" fill="none" className="w-6 h-6" aria-hidden="true">
          <defs>
            <linearGradient id="twele-gold-hdr" x1="10" y1="10" x2="54" y2="54" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FDE68A" />
              <stop offset="55%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#D97706" />
            </linearGradient>
          </defs>
          <path d="M43 13C48 13 52 17 52 22" stroke="url(#twele-gold-hdr)" strokeWidth="4" strokeLinecap="round" />
          <path
            d="M14 25C14 19.477 18.477 15 24 15H37C42.523 15 47 19.477 47 25V34C47 39.523 42.523 44 37 44H33L38 51L25 44H24C18.477 44 14 39.523 14 34V25Z"
            fill="#FFFFFF"
          />
          <path d="M22.5 24.5H38.5" stroke="#5B11ED" strokeWidth="4.6" strokeLinecap="round" />
          <path d="M30.5 24.5V37.5" stroke="#5B11ED" strokeWidth="4.6" strokeLinecap="round" />
          <circle cx="38.5" cy="36" r="2.8" fill="url(#twele-gold-hdr)" />
          <path d="M9 39C14 49 35 48 55 32" stroke="url(#twele-gold-hdr)" strokeWidth="3.2" strokeLinecap="round" />
        </svg>
      </span>
      <span className="inline-flex items-baseline gap-0.5 leading-none">
        <span className="text-[20px] font-extrabold tracking-tight font-display text-[#5B11ED]">
          Twele
        </span>
        <span
          aria-hidden="true"
          className="inline-block w-1.5 h-1.5 rounded-full bg-gradient-to-tr from-[#D97706] via-[#F59E0B] to-[#FDE68A]"
        />
      </span>
    </div>
  );
}
