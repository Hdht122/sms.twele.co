import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LaunchSplashScreen } from './components/LaunchSplashScreen.tsx';
import './index.css';

if (import.meta.env.PROD && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  try {
    registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, registration) {
        if (registration) {
          void registration.update().catch(() => {});
        }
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
