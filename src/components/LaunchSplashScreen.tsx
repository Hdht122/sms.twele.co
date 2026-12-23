import { useEffect, useState } from 'react';
import { TweleBrandLogo } from './TweleBrandLogo';

let splashCompletedForLoad = false;

/**
 * Strictly ~1-second non-blocking launch splash overlay.
 * Keeps meta[name="theme-color"] locked to #5b11ed until the splash fade
 * completes so iOS Safari/PWA never shows a frosted white blur at the top,
 * while displaying a smooth 1-second loading bar and brand footer at the bottom.
 */
export function LaunchSplashScreen() {
  const [phase, setPhase] = useState<'visible' | 'fading' | 'done'>(() =>
    splashCompletedForLoad ? 'done' : 'visible'
  );

  useEffect(() => {
    const applyChromeSurface = (isSplashActive: boolean) => {
      try {
        const color = isSplashActive ? '#5b11ed' : '#F7F6FB';
        if (isSplashActive) {
          document.documentElement.setAttribute('data-twele-splash', 'active');
        } else {
          document.documentElement.removeAttribute('data-twele-splash');
        }
        let meta = document.querySelector('meta[name="theme-color"]');
        if (!meta) {
          meta = document.createElement('meta');
          meta.setAttribute('name', 'theme-color');
          document.head.appendChild(meta);
        }
        meta.setAttribute('content', color);
      } catch {
        // Ignore DOM errors
      }
    };

    if (splashCompletedForLoad) {
      applyChromeSurface(false);
      setPhase('done');
      return;
    }

    applyChromeSurface(true);

    const fadeTimer = window.setTimeout(() => {
      setPhase('fading');
    }, 880);

    const doneTimer = window.setTimeout(() => {
      splashCompletedForLoad = true;
      applyChromeSurface(false);
      setPhase('done');
    }, 1080);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
      applyChromeSurface(false);
    };
  }, []);

  if (phase === 'done') return null;

  return (
    <div
      role="presentation"
      aria-hidden={phase === 'fading'}
      className={`fixed inset-0 z-[100] bg-[#5b11ed] text-white flex flex-col items-center justify-between px-6 pt-[max(24px,env(safe-area-inset-top))] pb-[max(28px,env(safe-area-inset-bottom))] select-none transition-opacity duration-200 ease-out ${
        phase === 'fading' ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Top spacer for balanced vertical centering */}
      <div className="h-8 shrink-0" aria-hidden="true" />

      {/* Center Authentic Twele Logo with subtle entrance motion */}
      <div className="relative flex flex-col items-center justify-center">
        <div
          aria-hidden="true"
          className="absolute w-40 h-40 rounded-full bg-white/15 blur-2xl pointer-events-none"
        />
        <div className="relative animate-[twele-splash-logo_900ms_ease-out_forwards]">
          <TweleBrandLogo variant="splash" />
        </div>
      </div>

      {/* Bottom 1-Second Animated Loading Bar & Brand Footer */}
      <div className="pb-4 flex flex-col items-center text-center gap-2.5 max-w-xs w-full">
        <div
          aria-hidden="true"
          className="w-36 h-1 rounded-full bg-white/25 overflow-hidden"
        >
          <div className="h-full w-full rounded-full bg-white origin-left animate-[twele-splash-progress_900ms_cubic-bezier(0.22,1,0.36,1)_forwards]" />
        </div>
        <div className="flex flex-col items-center gap-1">
          <span className="text-2xl sm:text-3xl font-extrabold tracking-tight font-display text-white leading-none">
            Twele
          </span>
          <p className="text-xs sm:text-sm font-medium text-purple-100/95 leading-snug">
            Virtual Numbers &bull; Data &bull; Bills &bull; Social Boost
          </p>
        </div>
      </div>
    </div>
  );
}
