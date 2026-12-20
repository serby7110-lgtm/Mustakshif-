import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  clearErrorLogs,
  clearOldErrorLogs,
  ERROR_LOG_STORAGE_KEY,
  formatErrorLogsForCopy,
  getAppBuildId,
  getErrorLogs,
  initErrorLogger,
  MAX_ERROR_LOGS,
  OLD_ERROR_MAX_AGE_MS,
  parseStackLocation,
  recordError,
  shouldIgnoreError,
  teardownErrorLoggerForTests,
} from '../src/logger';
import { createMissingKeyHandler } from '../src/i18n';
import {
  clearHookErrorReloadAttempt,
  clearLazyReloadGuard,
  hasAttemptedHookErrorReload,
  HOOK_ERROR_RELOAD_GUARD_KEY,
  isHookOrDispatcherError,
  LAZY_IMPORT_RELOAD_GUARD_KEY,
  loadLazyModuleWithGuard,
  markHookErrorReloadAttempted,
  unregisterServiceWorkersAndClearCaches,
} from '../src/utils/cacheRecovery';

function installMockWindow() {
  const store = new Map<string, string>();
  const listeners = new Map<string, Array<(event: Event) => void>>();

  const mockStorage = {
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
    removeItem(key: string) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    get length() {
      return store.size;
    },
  };

  const mockWindow = {
    localStorage: mockStorage,
    innerWidth: 390,
    innerHeight: 844,
    addEventListener(type: string, handler: (event: Event) => void) {
      const list = listeners.get(type) ?? [];
      list.push(handler);
      listeners.set(type, list);
    },
    removeEventListener(type: string, handler: (event: Event) => void) {
      const list = listeners.get(type) ?? [];
      listeners.set(
        type,
        list.filter((fn) => fn !== handler)
      );
    },
    dispatchEvent(event: Event) {
      const list = listeners.get(event.type) ?? [];
      for (const fn of list) {
        fn(event);
      }
      return true;
    },
  };

  (globalThis as Record<string, unknown>).window = mockWindow;
  (globalThis as Record<string, unknown>).document = {
    documentElement: {
      lang: 'ar',
      dir: 'rtl',
      setAttribute() {},
    },
  };

  return { mockWindow, store };
}

test('logger records error fields and caps stored entries at 50', () => {
  const { store } = installMockWindow();
  store.set('mustakshif:lang', 'en');

  for (let i = 1; i <= 60; i++) {
    recordError({
      message: `Error #${i}`,
      file: `src/file_${i}.ts`,
      line: i * 10,
      source: 'manual',
    });
  }

  const logs = getErrorLogs();
  assert.equal(logs.length, MAX_ERROR_LOGS);
  assert.equal(MAX_ERROR_LOGS, 50);
  assert.equal(logs[0].message, 'Error #60');
  assert.equal(logs[0].file, 'src/file_60.ts');
  assert.equal(logs[0].line, 600);
  assert.equal(logs[0].lang, 'en');
  assert.equal(logs[0].screenSize, '390x844');
  assert.equal(logs[0].count, 1);
  assert.equal(logs[0].appVersion, getAppBuildId());
  assert.ok(Date.parse(logs[0].timestamp) > 0);
  assert.equal(logs[49].message, 'Error #11');

  const formatted = formatErrorLogsForCopy(logs.slice(0, 2));
  assert.ok(formatted.includes('Error #60'));
  assert.ok(formatted.includes('src/file_60.ts:600'));
  assert.ok(formatted.includes('Screen: 390x844'));
  assert.ok(formatted.includes(`Build: ${getAppBuildId()}`));

  clearErrorLogs();
  assert.equal(getErrorLogs().length, 0);
  assert.equal(store.get(ERROR_LOG_STORAGE_KEY), undefined);
});

test('logger ignores @vite/client and WebSocket HMR noise', () => {
  installMockWindow();
  clearErrorLogs();
  teardownErrorLoggerForTests();
  initErrorLogger();

  try {
    assert.equal(shouldIgnoreError({ message: 'WebSocket closed without opened', file: '' }), true);
    assert.equal(
      shouldIgnoreError({
        message: "WebSocket connection to 'ws://localhost:24678/?token=abc' failed: Error in connection establishment: net::ERR_CONNECTION_REFUSED",
        file: '',
      }),
      true
    );
    assert.equal(
      shouldIgnoreError({
        message: 'failed to connect to websocket (Error: WebSocket closed without opened.)',
        file: '',
      }),
      true
    );
    assert.equal(
      shouldIgnoreError({
        message: 'Uncaught runtime error',
        file: 'http://localhost:3000/@vite/client',
      }),
      true
    );

    const ignoredManual = recordError({
      message: 'WebSocket closed without opened',
      file: 'http://localhost:3000/@vite/client',
      line: 12,
    });
    assert.equal(ignoredManual, null);

    window.dispatchEvent({
      type: 'error',
      message: 'WebSocket closed without opened',
      filename: 'http://localhost:3000/@vite/client',
      lineno: 55,
    } as unknown as Event);

    assert.equal(getErrorLogs().length, 0);
  } finally {
    teardownErrorLoggerForTests();
    clearErrorLogs();
  }
});

test('logger groups identical errors with count and first/last timestamps', () => {
  installMockWindow();
  clearErrorLogs();

  recordError({
    message: 'Repeated failure',
    file: 'http://localhost:3000/src/screens/HomeScreen.tsx?t=100',
    line: 42,
    column: 9,
    timestamp: '2026-12-04T08:00:00.000Z',
    source: 'window.error',
  });

  recordError({
    message: 'Other failure',
    file: 'src/other.ts',
    line: 5,
    timestamp: '2026-12-04T08:01:00.000Z',
  });

  const grouped = recordError({
    message: 'Repeated failure',
    file: 'http://localhost:3000/src/screens/HomeScreen.tsx?t=200',
    line: 42,
    column: 9,
    timestamp: '2026-12-04T08:05:00.000Z',
    source: 'window.error',
  });

  const logs = getErrorLogs();
  assert.equal(logs.length, 2);
  assert.ok(grouped);
  assert.equal(logs[0].message, 'Repeated failure');
  assert.equal(logs[0].count, 2);
  assert.equal(logs[0].firstTimestamp, '2026-12-04T08:00:00.000Z');
  assert.equal(logs[0].lastTimestamp, '2026-12-04T08:05:00.000Z');
  assert.equal(logs[0].timestamp, '2026-12-04T08:05:00.000Z');

  const formatted = formatErrorLogsForCopy(logs);
  assert.ok(formatted.includes('(x2)'));
  assert.ok(formatted.includes('First: 2026-12-04T08:00:00.000Z'));

  clearErrorLogs();
});

test('clearOldErrorLogs removes entries from previous builds OR older than 24 hours', () => {
  installMockWindow();
  clearErrorLogs();

  const nowIso = '2026-12-04T12:00:00.000Z';
  const nowMs = Date.parse(nowIso);
  const currentVersion = '1.0.0+buildB';

  // Previous build, recent
  recordError({
    message: 'Old build error',
    file: 'src/a.ts',
    line: 1,
    timestamp: '2026-12-04T11:30:00.000Z',
    appVersion: '1.0.0+buildA',
  });

  // Current build, older than 24h
  recordError({
    message: 'Expired current build error',
    file: 'src/b.ts',
    line: 2,
    timestamp: new Date(nowMs - OLD_ERROR_MAX_AGE_MS - 60_000).toISOString(),
    appVersion: currentVersion,
  });

  // Current build, within 24h
  recordError({
    message: 'Fresh current build error',
    file: 'src/c.ts',
    line: 3,
    timestamp: '2026-12-04T11:45:00.000Z',
    appVersion: currentVersion,
  });

  const { removedCount, remaining } = clearOldErrorLogs({
    currentVersion,
    nowMs,
  });

  assert.equal(removedCount, 2);
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].message, 'Fresh current build error');
  assert.equal(getErrorLogs().length, 1);

  clearErrorLogs();
});

test('initErrorLogger captures window error and unhandledrejection events cleanly', () => {
  const { mockWindow } = installMockWindow();
  clearErrorLogs();
  teardownErrorLoggerForTests();
  initErrorLogger();

  try {
    const errEvent = {
      type: 'error',
      message: 'Boom in window error',
      filename: 'http://localhost:3000/src/App.tsx',
      lineno: 42,
      colno: 7,
      error: new Error('Boom in window error'),
    } as unknown as Event;

    mockWindow.dispatchEvent(errEvent);

    const rejectionError = new Error('Rejected promise failure');
    rejectionError.stack = 'Error: Rejected promise failure\n    at testFn (http://localhost:3000/src/utils/foo.ts:88:12)';
    const rejEvent = {
      type: 'unhandledrejection',
      reason: rejectionError,
    } as unknown as Event;

    mockWindow.dispatchEvent(rejEvent);

    const logs = getErrorLogs();
    assert.equal(logs.length, 2);
    assert.equal(logs[0].source, 'unhandledrejection');
    assert.equal(logs[0].message, 'Rejected promise failure');
    assert.equal(logs[0].file, 'http://localhost:3000/src/utils/foo.ts');
    assert.equal(logs[0].line, 88);

    assert.equal(logs[1].source, 'window.error');
    assert.equal(logs[1].message, 'Boom in window error');
    assert.equal(logs[1].file, 'http://localhost:3000/src/App.tsx');
    assert.equal(logs[1].line, 42);
  } finally {
    teardownErrorLoggerForTests();
    clearErrorLogs();
  }
});

test('parseStackLocation extracts file and line from V8/browser stack traces', () => {
  const loc = parseStackLocation('Error: test\n    at renderCard (http://localhost:3000/src/screens/HomeScreen.tsx:123:19)');
  assert.equal(loc.file, 'http://localhost:3000/src/screens/HomeScreen.tsx');
  assert.equal(loc.line, 123);
  assert.equal(loc.column, 19);
});

test('i18n missingKeyHandler logs warning only in development mode', () => {
  const originalWarn = console.warn;
  const warnings: unknown[][] = [];
  console.warn = (...args: unknown[]) => {
    warnings.push(args);
  };

  try {
    const prodHandler = createMissingKeyHandler(false);
    prodHandler(['ar'], 'translation', 'missing.prod.key', '');
    assert.equal(warnings.length, 0);

    const devHandler = createMissingKeyHandler(true);
    devHandler(['ar'], 'translation', 'missing.dev.key', 'fallback');
    assert.equal(warnings.length, 1);
    assert.ok(String(warnings[0][0]).includes('missing.dev.key'));
  } finally {
    console.warn = originalWarn;
  }
});

test('locales, ErrorBoundary recovery, and hidden debug UI contract exist across ar, en, id, th', () => {
  for (const code of ['ar', 'en', 'id', 'th']) {
    const data = JSON.parse(fs.readFileSync(`src/locales/${code}.json`, 'utf8'));
    assert.ok(data.debug, `debug section missing in ${code}.json`);
    assert.ok(data.debug.title, `debug.title missing in ${code}.json`);
    assert.ok(data.debug.copyAll, `debug.copyAll missing in ${code}.json`);
    assert.ok(data.debug.clearOld, `debug.clearOld missing in ${code}.json`);
    assert.ok(data.debug.clear, `debug.clear missing in ${code}.json`);
    assert.ok(data.debug.empty, `debug.empty missing in ${code}.json`);
    assert.ok(data.debug.friendlyDesc, `debug.friendlyDesc missing in ${code}.json`);
    assert.ok(data.common?.reload, `common.reload missing in ${code}.json`);
    assert.ok(data.common?.hookErrorTitle, `common.hookErrorTitle missing in ${code}.json`);
    assert.ok(data.common?.hookErrorDesc, `common.hookErrorDesc missing in ${code}.json`);
    assert.ok(data.common?.hookErrorAlreadyReloaded, `common.hookErrorAlreadyReloaded missing in ${code}.json`);
  }

  const ar = JSON.parse(fs.readFileSync('src/locales/ar.json', 'utf8'));
  assert.equal(ar.debug.copyAll, 'نسخ الكل');
  assert.equal(ar.debug.clear, 'مسح');
  assert.equal(ar.common.hookErrorTitle, 'تحديث التطبيق');

  const appCode = fs.readFileSync('src/App.tsx', 'utf8');
  assert.ok(appCode.includes('DebugScreen'));
  assert.ok(appCode.includes("'/debug'") || appCode.includes('"/debug"'));
  assert.ok(appCode.includes('>= 5'));

  const ebCode = fs.readFileSync('src/components/common/ErrorBoundary.tsx', 'utf8');
  assert.ok(ebCode.includes("reading 'useState'"));
  assert.ok(ebCode.includes('useRef'));
  assert.ok(ebCode.includes('Invalid hook call'));
  assert.ok(ebCode.includes('dispatcher'));
  assert.ok(ebCode.includes('unregisterServiceWorkersAndClearCaches'));
  assert.ok(ebCode.includes('hasAttemptedHookErrorReload'));
  assert.ok(ebCode.includes('markHookErrorReloadAttempted'));
  assert.ok(ebCode.includes('Probably duplicate React copies'));
  assert.ok(ebCode.includes('تحديث التطبيق'));

  const debugCode = fs.readFileSync('src/screens/DebugScreen.tsx', 'utf8');
  assert.ok(debugCode.includes("reading 'useState'"));
  assert.ok(debugCode.includes('Probably duplicate React copies'));
  assert.ok(debugCode.includes('clearOldErrorLogs'));
  assert.ok(debugCode.includes('debug-clear-old-btn'));

  const mainCode = fs.readFileSync('src/main.tsx', 'utf8');
  assert.ok(mainCode.includes('React.version'));
});

test('isHookOrDispatcherError detects useState, useRef, Invalid hook call, and dispatcher errors', () => {
  assert.equal(isHookOrDispatcherError("Cannot read properties of null (reading 'useState')"), true);
  assert.equal(isHookOrDispatcherError("Cannot read properties of null (reading 'useRef')"), true);
  assert.equal(isHookOrDispatcherError('Invalid hook call. Hooks can only be called inside of the body of a function component.'), true);
  assert.equal(isHookOrDispatcherError('ReactCurrentDispatcher.current is null in dispatcher'), true);
  assert.equal(isHookOrDispatcherError('Network request failed'), false);
  assert.equal(isHookOrDispatcherError(''), false);
  assert.equal(isHookOrDispatcherError(null), false);
});

test('unregisterServiceWorkersAndClearCaches unregisters all service workers and deletes all caches', async () => {
  const { mockWindow } = installMockWindow();
  let unregisteredCount = 0;
  const deletedCaches: string[] = [];

  const originalNavigatorDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      serviceWorker: {
        async getRegistrations() {
          return [
            { async unregister() { unregisteredCount += 1; return true; } },
            { async unregister() { unregisteredCount += 1; return true; } },
          ];
        },
      },
    },
  });

  (mockWindow as Record<string, unknown>).caches = {
    async keys() {
      return ['pwabuilder-page-v1', 'mustakshif-runtime-v1'];
    },
    async delete(key: string) {
      deletedCaches.push(key);
      return true;
    },
  };

  try {
    await unregisterServiceWorkersAndClearCaches();
    assert.equal(unregisteredCount, 2);
    assert.deepEqual(deletedCaches, ['pwabuilder-page-v1', 'mustakshif-runtime-v1']);
  } finally {
    if (originalNavigatorDesc) {
      Object.defineProperty(globalThis, 'navigator', originalNavigatorDesc);
    } else {
      delete (globalThis as Record<string, unknown>).navigator;
    }
  }
});

test('hook error reload loop guard persists and clears in sessionStorage', () => {
  const { mockWindow } = installMockWindow();
  const sStore = new Map<string, string>();
  (mockWindow as Record<string, unknown>).sessionStorage = {
    getItem: (k: string) => (sStore.has(k) ? sStore.get(k)! : null),
    setItem: (k: string, v: string) => {
      sStore.set(k, String(v));
    },
    removeItem: (k: string) => {
      sStore.delete(k);
    },
  };

  assert.equal(hasAttemptedHookErrorReload(), false);
  markHookErrorReloadAttempted();
  assert.equal(sStore.get(HOOK_ERROR_RELOAD_GUARD_KEY), '1');
  assert.equal(hasAttemptedHookErrorReload(), true);
  clearHookErrorReloadAttempt();
  assert.equal(hasAttemptedHookErrorReload(), false);
});

test('loadLazyModuleWithGuard catches duplicate React copy pre-render, reloads once, and never loops', async () => {
  const { mockWindow } = installMockWindow();
  const sStore = new Map<string, string>();
  (mockWindow as Record<string, unknown>).sessionStorage = {
    getItem: (k: string) => (sStore.has(k) ? sStore.get(k)! : null),
    setItem: (k: string, v: string) => {
      sStore.set(k, String(v));
    },
    removeItem: (k: string) => {
      sStore.delete(k);
    },
  };

  const DummyComponent = (() => null) as unknown as import('react').ComponentType<unknown>;

  // 1. Single React copy -> resolves immediately without reload
  let reloadCount = 0;
  let clearedCaches = false;
  const okResult = await loadLazyModuleWithGuard(
    async () => ({ default: DummyComponent }),
    'DebugScreen',
    {
      getCopyCount: () => 1,
      reload: () => {
        reloadCount += 1;
      },
      clearCaches: async () => {
        clearedCaches = true;
      },
    }
  );
  assert.equal(okResult.default, DummyComponent);
  assert.equal(reloadCount, 0);
  assert.equal(clearedCaches, false);

  // 2. Duplicate React copy before guard is set -> clears caches, marks guard, reloads once
  const raceResult = await Promise.race([
    loadLazyModuleWithGuard(async () => ({ default: DummyComponent }), 'DebugScreen', {
      getCopyCount: () => 2,
      reload: () => {
        reloadCount += 1;
      },
      clearCaches: async () => {
        clearedCaches = true;
      },
    }).then(() => 'resolved'),
    new Promise<string>((resolve) => setTimeout(() => resolve('pending_for_reload'), 40)),
  ]);
  assert.equal(raceResult, 'pending_for_reload');
  assert.equal(reloadCount, 1);
  assert.equal(clearedCaches, true);
  assert.equal(sStore.get(LAZY_IMPORT_RELOAD_GUARD_KEY), '1');

  // 3. Duplicate React copy when guard is ALREADY set -> throws cleanly instead of looping
  await assert.rejects(
    () =>
      loadLazyModuleWithGuard(async () => ({ default: DummyComponent }), 'DebugScreen', {
        getCopyCount: () => 2,
        reload: () => {
          reloadCount += 1;
        },
        clearCaches: async () => {},
      }),
    /Invalid hook call: duplicate React runtime instance detected/
  );
  assert.equal(reloadCount, 1);
  clearLazyReloadGuard();

  // 4. ErrorBoundary triggers automatic single-shot recovery in componentDidCatch
  const ebCode = fs.readFileSync('src/components/common/ErrorBoundary.tsx', 'utf8');
  assert.ok(ebCode.includes('markErrorBoundaryTriggered()'));
  assert.ok(ebCode.includes('void this.handleReload(msg)'));
});

