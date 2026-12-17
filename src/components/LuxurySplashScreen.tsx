interface LuxurySplashScreenProps {
  fadingOut?: boolean;
}

export function LuxurySplashScreen({ fadingOut = false }: LuxurySplashScreenProps) {
  return (
    <div
      role="status"
      aria-label="Loading Twele SMS"
      aria-hidden={fadingOut}
      className={`fixed inset-0 z-[100] h-[100dvh] w-full overflow-hidden flex flex-col items-center justify-between bg-gradient-to-b from-[#5B11ED] to-[#3E06A5] px-6 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(2.75rem,env(safe-area-inset-bottom))] select-none transition-opacity duration-300 ease-out ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Top spacer for exact vertical centering of the emblem */}
      <div className="h-12 shrink-0" aria-hidden="true" />

      {/* Center: Crisp pure white Twele woven knot emblem (no box, no drop shadow) */}
      <div className="flex-1 flex items-center justify-center">
        <svg
          width="88"
          height="88"
          viewBox="0 0 96 96"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className="w-20 h-20 sm:w-22 sm:h-22"
        >
          <g
            transform="rotate(45 48 48)"
            stroke="#FFFFFF"
            strokeWidth="7.5"
            strokeLinecap="butt"
            strokeLinejoin="round"
          >
            <path d="M 38 31.5 L 38 28 A 10 10 0 1 0 28 38 L 51.5 38" />
            <path
              d="M 38 31.5 L 38 28 A 10 10 0 1 0 28 38 L 51.5 38"
              transform="rotate(90 48 48)"
            />
            <path
              d="M 38 31.5 L 38 28 A 10 10 0 1 0 28 38 L 51.5 38"
              transform="rotate(180 48 48)"
            />
            <path
              d="M 38 31.5 L 38 28 A 10 10 0 1 0 28 38 L 51.5 38"
              transform="rotate(270 48 48)"
            />
          </g>
        </svg>
      </div>

      {/* Bottom: Bold white wordmark & clean tagline */}
      <div className="text-center space-y-1 shrink-0">
        <div className="text-[22px] sm:text-2xl font-bold tracking-[-0.02em] text-white font-display leading-tight">
          Twele SMS
        </div>
        <p className="text-xs sm:text-[13px] font-medium text-white/80 tracking-[0.01em] leading-snug">
          Instant Virtual Numbers &amp; SMS Verification
        </p>
      </div>
    </div>
  );
}
