import { unregisterServiceWorkersAndClearCaches } from './utils/cacheRecovery';

export function registerServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    const win = window as unknown as { __mustakshifSwRegistered?: boolean };
    if (win.__mustakshifSwRegistered) {
      return;
    }
    win.__mustakshifSwRegistered = true;

    const doRegister = () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then((registration) => {
          console.log('service worker registered', registration.scope);
          registration.update().catch(() => {});
        })
        .catch((err) => {
          console.warn('[PWA] Service worker registration failed:', err);
        });
    };

    if (document.readyState === 'complete') {
      doRegister();
    } else {
      window.addEventListener('load', doRegister, { once: true });
    }
    return;
  }

  // Development: never register SW; unregister any existing service workers and clear all caches once at startup
  const win = window as unknown as { __mustakshifDevSwCleaned?: boolean };
  if (win.__mustakshifDevSwCleaned) {
    return;
  }
  win.__mustakshifDevSwCleaned = true;
  void unregisterServiceWorkersAndClearCaches();
}

registerServiceWorker();

export {};
