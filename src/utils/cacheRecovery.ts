/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Shared service worker & Cache API cleanup utility.
 * Used during development startup (never keep stale SW/caches in dev)
 * and by ErrorBoundary recovery Reload actions.
 */

import React from 'react';

export const HOOK_ERROR_RELOAD_GUARD_KEY = 'mustakshif_hook_error_reload_attempted_v1';
export const LAZY_IMPORT_RELOAD_GUARD_KEY = 'mustakshif_lazy_import_reload_attempted_v1';

/**
 * Detects React hook / dispatcher / duplicate-React errors that warrant an immediate
 * friendly cache-clearing reload prompt.
 */
export function isHookOrDispatcherError(message?: string | null): boolean {
  if (!message || typeof message !== 'string') return false;
  return /useState|useRef|useEffect|useMemo|useCallback|useContext|useReducer|Invalid hook call|dispatcher/i.test(
    message
  );
}

const ERROR_BOUNDARY_SESSION_FLAG = '__MUSTAKSHIF_ERROR_BOUNDARY_CAUGHT__';

export function markErrorBoundaryTriggered(): void {
  try {
    (globalThis as Record<string, unknown>)[ERROR_BOUNDARY_SESSION_FLAG] = true;
  } catch {
    // Ignore globalThis write failures
  }
}

export function hasErrorBoundaryTriggeredInSession(): boolean {
  try {
    return Boolean((globalThis as Record<string, unknown>)[ERROR_BOUNDARY_SESSION_FLAG]);
  } catch {
    return false;
  }
}

function getSessionStorageSafe(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    // Ignore restricted sessionStorage environments
  }
  return null;
}

export function hasAttemptedHookErrorReload(): boolean {
  try {
    return getSessionStorageSafe()?.getItem(HOOK_ERROR_RELOAD_GUARD_KEY) === '1';
  } catch {
    return false;
  }
}

export function markHookErrorReloadAttempted(): void {
  try {
    getSessionStorageSafe()?.setItem(HOOK_ERROR_RELOAD_GUARD_KEY, '1');
  } catch {
    // Ignore storage write errors
  }
}

export function clearHookErrorReloadAttempt(): void {
  try {
    getSessionStorageSafe()?.removeItem(HOOK_ERROR_RELOAD_GUARD_KEY);
  } catch {
    // Ignore storage remove errors
  }
}

export function clearLazyReloadGuard(): void {
  try {
    getSessionStorageSafe()?.removeItem(LAZY_IMPORT_RELOAD_GUARD_KEY);
  } catch {
    // Ignore storage remove errors
  }
}

export interface LazyLoadGuardDeps {
  getCopyCount?: () => number;
  reload?: () => void;
  clearCaches?: () => Promise<void>;
}

/**
 * Resolves a lazy module importer with:
 * 1) Single retry on transient chunk network failure
 * 2) Pre-render duplicate React detection (catches stale-tab Vite `?v=` hash mismatches
 *    before React invokes hooks on a mismatched instance)
 * 3) Single sessionStorage-guarded cache-clearing page reload
 */
export async function loadLazyModuleWithGuard<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  label = 'module',
  deps?: LazyLoadGuardDeps
): Promise<{ default: T }> {
  const readCopyCount = deps?.getCopyCount ?? getReactCopyCount;
  const performReload =
    deps?.reload ??
    (() => {
      if (typeof window !== 'undefined') {
        window.location.reload();
      }
    });
  const performCacheCleanup = deps?.clearCaches ?? unregisterServiceWorkersAndClearCaches;

  const triggerSingleReload = async (): Promise<boolean> => {
    const storage = getSessionStorageSafe();
    const alreadyReloaded = storage?.getItem(LAZY_IMPORT_RELOAD_GUARD_KEY) === '1';
    if (typeof window === 'undefined' || alreadyReloaded) {
      return false;
    }
    try {
      storage?.setItem(LAZY_IMPORT_RELOAD_GUARD_KEY, '1');
    } catch {
      // Ignore storage write errors
    }
    console.warn(`[lazyWithRetry] Reloading once to sync module versions: ${label}`);
    try {
      await Promise.race([
        performCacheCleanup(),
        new Promise<void>((resolve) => {
          setTimeout(resolve, 400);
        }),
      ]);
    } catch {
      // Proceed to reload even if cache cleanup fails
    }
    performReload();
    return true;
  };

  let mod: { default: T };
  try {
    mod = await importer();
  } catch (firstError) {
    try {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 250);
      });
      mod = await importer();
    } catch (secondError) {
      const reloaded = await triggerSingleReload();
      if (reloaded) {
        return new Promise<{ default: T }>(() => {});
      }
      throw secondError ?? firstError;
    }
  }

  if (readCopyCount() > 1) {
    const reloaded = await triggerSingleReload();
    if (reloaded) {
      return new Promise<{ default: T }>(() => {});
    }
    throw new Error(
      `Invalid hook call: duplicate React runtime instance detected while loading ${label} (reading 'useState')`
    );
  }

  if (!hasErrorBoundaryTriggeredInSession()) {
    clearLazyReloadGuard();
  }
  return mod;
}

/**
 * Wraps React.lazy with a single retry and a single sessionStorage-guarded page reload
 * when a dynamically imported screen chunk fails or introduces a second Vite React copy.
 */
export function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  label = 'module'
): React.LazyExoticComponent<T> {
  return React.lazy(() => loadLazyModuleWithGuard(importer, label));
}

const REACT_INSTANCES_KEY = '__MUSTAKSHIF_REACT_INSTANCES__';

function getReactInstanceRegistry(): Set<unknown> {
  const host = globalThis as unknown as Record<string, Set<unknown> | undefined>;
  if (!host[REACT_INSTANCES_KEY]) {
    host[REACT_INSTANCES_KEY] = new Set<unknown>();
  }
  return host[REACT_INSTANCES_KEY]!;
}

/**
 * Records a module's React import object in a global Set so /debug and lazyWithRetry
 * can verify there is only a single React runtime instance across lazy chunks.
 */
export function registerReactInstance(reactModule: unknown): number {
  if (reactModule && (typeof reactModule === 'object' || typeof reactModule === 'function')) {
    getReactInstanceRegistry().add(reactModule);
  }
  return getReactInstanceRegistry().size;
}

export function getReactCopyCount(): number {
  const registry = getReactInstanceRegistry();
  if (registry.size === 0) {
    registry.add(React);
  }
  return registry.size;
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
