import { useEffect, useState } from 'react';
import { TweleBrandLogo } from './TweleBrandLogo';

let splashCompletedForLoad = false;

/**
 * Strictly 1-second non-blocking launch splash overlay.
 * Never awaits backend API calls or auth hydration — starts fading at 750ms
 * and unmounts cleanly at 1000ms so the underlying app/biometric prompt is
 * ready immediately with zero layout shift.
 */
export function LaunchSplashScreen() {
  const [phase, setPhase] = useState<'visible' | 'fading' | 'done'>(() =>
    splashCompletedForLoad ? 'done' : 'visible'
  );

  useEffect(() => {
    if (splashCompletedForLoad) {
      setPhase('done');
      return;
    }

    const fadeTimer = window.setTimeout(() => {
      setPhase('fading');
    }, 750);

    const doneTimer = window.setTimeout(() => {
      splashCompletedForLoad = true;
      setPhase('done');
    }, 1000);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, []);

  if (phase === 'done') return null;

  return (
    <div
      role="presentation"
      aria-hidden={phase === 'fading'}
      style={{
        paddingTop: 'env(safe-area-inset-top, 16px)',
        paddingBottom: 'env(safe-area-inset-bottom, 24px)',
      }}
      className={`fixed inset-0 z-[100] bg-[#5b11ed] text-white flex flex-col items-center justify-between px-6 select-none transition-opacity duration-250 ease-out ${
        phase === 'fading' ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Top spacer for exact visual centering */}
      <div className="h-8 shrink-0" aria-hidden="true" />

      {/* Center Twele Purple & Gold Emblem */}
      <div className="flex flex-col items-center justify-center gap-5">
        <TweleBrandLogo variant="splash" />
      </div>

      {/* Bottom Clean Brand Name & Subtitle */}
      <div className="pb-6 flex flex-col items-center text-center gap-1.5 max-w-xs">
        <div className="inline-flex items-baseline gap-1">
          <span className="text-3xl font-extrabold tracking-tight font-display text-white">
            Twele
          </span>
          <span
            aria-hidden="true"
            className="inline-block w-2 h-2 rounded-full bg-gradient-to-tr from-[#F59E0B] to-[#FDE68A]"
          />
        </div>
        <p className="text-xs sm:text-sm font-medium text-purple-100/95 leading-snug">
          Virtual Numbers, Cheap Data, Bills &amp; Social Boost
        </p>
      </div>
    </div>
  );
}
