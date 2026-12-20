interface TweleBrandLogoProps {
  variant?: 'header' | 'splash' | 'auth';
  className?: string;
}

/**
 * Displays the authentic Twele brand logo (with "SMS" removed).
 */
export function TweleBrandLogo({ variant = 'header', className = '' }: TweleBrandLogoProps) {
  if (variant === 'splash') {
    return (
      <div className={`flex flex-col items-center justify-center ${className}`}>
        <img
          src="/pwa-512x512.png"
          alt="Twele"
          width={128}
          height={128}
          decoding="sync"
          fetchPriority="high"
          referrerPolicy="no-referrer"
          className="w-28 h-28 sm:w-32 sm:h-32 rounded-[26px] object-contain shadow-2xl shadow-purple-950/45 select-none"
        />
      </div>
    );
  }

  if (variant === 'auth') {
    return (
      <div className={`flex flex-col items-center text-center gap-2.5 ${className}`}>
        <img
          src="/pwa-512x512.png"
          alt="Twele"
          width={72}
          height={72}
          referrerPolicy="no-referrer"
          className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-2xl object-contain shadow-lg shadow-purple-900/25 select-none"
        />
        <span className="text-2xl sm:text-3xl font-extrabold tracking-tight font-display text-[#5B11ED]">
          Twele
        </span>
      </div>
    );
  }

  // Compact centered header logo using the authentic Twele icon
  return (
    <div className={`inline-flex items-center justify-center gap-2 ${className}`}>
      <img
        src="/pwa-192x192.png"
        alt="Twele"
        width={36}
        height={36}
        referrerPolicy="no-referrer"
        className="w-9 h-9 rounded-xl object-contain shadow-sm shadow-purple-900/20 shrink-0 select-none"
      />
      <span className="text-[20px] font-extrabold tracking-tight font-display text-[#5B11ED] leading-none">
        Twele
      </span>
    </div>
  );
}
