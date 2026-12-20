import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LaunchSplashScreen } from './components/LaunchSplashScreen.tsx';
import './index.css';

declare global {
  interface Window {
    __TWELE_BOOTED__?: boolean;
  }
}

if (typeof window !== 'undefined') {
  // Signal the index.html boot watchdog immediately that our JS bundle loaded cleanly
  window.__TWELE_BOOTED__ = true;

  // Strip any one-time cache-recovery query parameter (? _r=...) so the address bar stays clean
  try {
    const currentUrl = new URL(window.location.href);
    if (currentUrl.searchParams.has('_r')) {
      currentUrl.searchParams.delete('_r');
      window.history.replaceState({}, '', currentUrl.pathname + currentUrl.search + currentUrl.hash);
    }
    // Reset recovery guard after a healthy boot so future deployments can also auto-recover if needed
    window.setTimeout(() => {
      try {
        sessionStorage.removeItem('twele_sw_reload_once_v2');
        sessionStorage.removeItem('twele_sw_reload_once');
      } catch {
        // Ignore storage restrictions
      }
    }, 4000);
  } catch {
    // Ignore history/URL restrictions
  }

  // Quietly wake/verify backend in the background without ever blocking initial render
  void fetch('/api/health', { method: 'GET', cache: 'no-store' }).catch(() => {});
}

// Defer Service Worker registration until after initial paint/load so it never competes with Safari startup
if (import.meta.env.PROD && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const registerLightweightSw = () => {
    try {
      registerSW({
        immediate: true,
        onRegisteredSW(_swUrl, registration) {
          if (!registration) return;
          const checkUpdate = () => {
            void registration.update().catch(() => {});
          };
          checkUpdate();
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
              checkUpdate();
            }
          });
        },
        onRegisterError() {
          // Ignore service worker registration errors in restricted iframe or private contexts
        },
      });
    } catch {
      // Ignore synchronous SW registration errors
    }
  };

  if (document.readyState === 'complete') {
    window.setTimeout(registerLightweightSw, 500);
  } else {
    window.addEventListener(
      'load',
      () => {
        window.setTimeout(registerLightweightSw, 500);
      },
      { once: true }
    );
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <LaunchSplashScreen />
      <App />
    </ErrorBoundary>
  </StrictMode>
);
