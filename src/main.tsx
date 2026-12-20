import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LaunchSplashScreen } from './components/LaunchSplashScreen.tsx';
import './index.css';

if (typeof window !== 'undefined') {
  // Quietly wake/verify backend in the background while the cached PWA shell paints instantaneously
  void fetch('/api/health', { method: 'GET', cache: 'no-store' }).catch(() => {});
}

if (import.meta.env.PROD && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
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
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <LaunchSplashScreen />
      <App />
    </ErrorBoundary>
  </StrictMode>
);
