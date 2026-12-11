/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Shared service worker & Cache API cleanup utility.
 * Used during development startup (never keep stale SW/caches in dev)
 * and by ErrorBoundary recovery Reload actions.
 */

/**
 * Detects React hook / dispatcher / duplicate-React errors that warrant an immediate
 * friendly cache-clearing reload prompt.
 */
export function isHookOrDispatcherError(message?: string | null): boolean {
  if (!message || typeof message !== 'string') return false;
  return /useState|useRef|Invalid hook call|dispatcher/i.test(message);
}

export async function unregisterServiceWorkersAndClearCaches(): Promise<void> {
  if (typeof window === 'undefined') {
    return;
  }

  const tasks: Promise<unknown>[] = [];

  try {
    if ('serviceWorker' in navigator && typeof navigator.serviceWorker.getRegistrations === 'function') {
      tasks.push(
        navigator.serviceWorker
          .getRegistrations()
          .then((registrations) =>
            Promise.allSettled(registrations.map((registration) => registration.unregister()))
          )
          .catch(() => {})
      );
    }
  } catch {
    // Ignore service worker access failures
  }

  try {
    if ('caches' in window && typeof window.caches?.keys === 'function') {
      tasks.push(
        window.caches
          .keys()
          .then((keys) => Promise.allSettled(keys.map((key) => window.caches.delete(key))))
          .catch(() => {})
      );
    }
  } catch {
    // Ignore Cache API access failures
  }

  await Promise.allSettled(tasks);
}
