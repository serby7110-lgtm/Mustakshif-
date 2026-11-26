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

  // Development: unregister any existing service workers and clear all caches on startup
  navigator.serviceWorker
    .getRegistrations()
    .then((registrations) => Promise.all(registrations.map((reg) => reg.unregister())))
    .catch(() => {});

  if ('caches' in window) {
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
      .catch(() => {});
  }
}

registerServiceWorker();

export {};
