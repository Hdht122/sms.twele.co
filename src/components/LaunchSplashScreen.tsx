import { useState } from 'react';

interface LaunchSplashScreenProps {
  isExiting: boolean;
}

const LAUNCH_BG_SRC = '/assets/aistudio/IMG_6704_4867999e.jpeg';
const PRIMARY_LOGO_SRC = '/pwa-512x512.png';
const FALLBACK_LOGO_SRC = '/email-logo.png';

export function LaunchSplashScreen({ isExiting }: LaunchSplashScreenProps) {
  const [logoSrc, setLogoSrc] = useState<string>(PRIMARY_LOGO_SRC);
  const [logoFailed, setLogoFailed] = useState<boolean>(false);

  return (
    <div
      role="status"
      aria-label="Launching Twele SMS"
      className={`fixed inset-0 z-[100] h-[100dvh] w-full overflow-hidden flex flex-col items-center justify-between bg-[#743DE3] text-white select-none transition-opacity duration-200 ease-out ${
        isExiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Full-bleed vibrant purple launch background matching the user's attached swatch */}
      <img
        src={LAUNCH_BG_SRC}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="absolute inset-0 h-full w-full object-cover pointer-events-none"
      />

      {/* Top safe-area balance spacer */}
      <div
        aria-hidden="true"
        className="relative z-10 w-full shrink-0 pt-[max(2.5rem,env(safe-area-inset-top))]"
      />

      {/* Centered approved Twele SMS logo */}
      <div className="relative z-10 flex items-center justify-center px-6">
        <div className="animate-launch-logo w-28 h-28 sm:w-32 sm:h-32 rounded-[28px] overflow-hidden bg-[#5B21B6] shadow-[0_20px_50px_rgba(32,10,84,0.38)] ring-1 ring-white/25 flex items-center justify-center">
          {!logoFailed ? (
            <img
              src={logoSrc}
              alt="Twele SMS logo"
              referrerPolicy="no-referrer"
              onError={() => {
                if (logoSrc === PRIMARY_LOGO_SRC) {
                  setLogoSrc(FALLBACK_LOGO_SRC);
                } else {
                  setLogoFailed(true);
                }
              }}
              className="h-full w-full object-cover"
            />
          ) : (
            <span className="font-display text-2xl font-bold tracking-tight text-white">
              Twele
            </span>
          )}
        </div>
      </div>

      {/* Bottom brand title + tagline anchored above the home indicator */}
      <div className="relative z-10 w-full text-center px-6 pb-[max(2.5rem,calc(env(safe-area-inset-bottom)+1.5rem))]">
        <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-[-0.02em] text-white leading-tight">
          Twele SMS
        </h1>
        <p className="mt-1.5 text-[13px] sm:text-sm font-medium tracking-[0.01em] text-white/90">
          Instant Virtual Numbers &amp; SMS Verification
        </p>
      </div>
    </div>
  );
}
