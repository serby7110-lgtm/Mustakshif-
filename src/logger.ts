/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Mustakshif Client Error Logger (مستكشف)
 * Captures global window errors, unhandled promise rejections, and React ErrorBoundary crashes,
 * ignoring @vite/client HMR noise, grouping identical errors with count and first/last timestamps,
 * tagging every entry with the build/app version, and persisting up to 50 entries in localStorage.
 */

export const ERROR_LOG_STORAGE_KEY = 'mustakshif_error_logs_v1';
export const ERROR_LOG_RESET_VERSION_KEY = 'mustakshif_error_logs_reset_v2';
export const MAX_ERROR_LOGS = 50;
export const ERROR_LOG_EVENT = 'mustakshif:error-logged';
export const OLD_ERROR_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type ErrorLogSource = 'window.error' | 'unhandledrejection' | 'errorBoundary' | 'manual';

export const ERROR_LOG_SOURCE_SLOTS: readonly ErrorLogSource[] = [
  'window.error',
  'unhandledrejection',
  'errorBoundary',
  'manual',
] as const;

export interface ErrorLogEntry {
  id: string;
  message: string;
  file: string;
  line: number | null;
  column?: number | null;
  timestamp: string;
  firstTimestamp: string;
  lastTimestamp: string;
  count: number;
  appVersion: string;
  lang: string;
  screenSize: string;
  source: ErrorLogSource;
  stack?: string;
}

export interface RecordErrorInput {
  message: string;
  file?: string | null;
  line?: number | null;
  column?: number | null;
  source?: ErrorLogSource;
  stack?: string;
  lang?: string;
  screenSize?: string;
  timestamp?: string;
  appVersion?: string;
}

export function getAppBuildId(): string {
  try {
    if (typeof __APP_BUILD_ID__ === 'string' && __APP_BUILD_ID__.trim()) {
      return __APP_BUILD_ID__.trim();
    }
  } catch {
    // Fallback when running in Node/tsx unit tests outside Vite define replacement
  }
  try {
    if (typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim()) {
      return __APP_VERSION__.trim();
    }
  } catch {
    // Ignore
  }
  return 'dev-local';
}

export function shouldIgnoreError(input: {
  message?: string | null;
  file?: string | null;
  stack?: string | null;
}): boolean {
  const message = (input.message || '').trim();
  const file = (input.file || '').trim();
  const stack = (input.stack || '').trim();

  if (/@vite\/client/i.test(file) || /@vite\/client/i.test(stack)) {
    return true;
  }

  if (/WebSocket closed without opened/i.test(message)) {
    return true;
  }

  if (/WebSocket connection to ['"]?wss?:\/\//i.test(message)) {
    return true;
  }

  if (/failed to connect to websocket/i.test(message)) {
    return true;
  }

  if (
    /ERR_CONNECTION_REFUSED/i.test(message) &&
    /websocket|wss?:\/\/|24678|@vite|hmr/i.test(`${message} ${file} ${stack}`)
  ) {
    return true;
  }

  if (/\[vite\]\s*(?:failed to connect|connecting|server connection lost)/i.test(message)) {
    return true;
  }

  return false;
}

function getLocalStorageSafe(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
  return null;
}

export function getCurrentLangSafe(): string {
  try {
    const ls = getLocalStorageSafe();
    const stored = ls?.getItem('mustakshif:lang');
    if (stored && stored.trim()) return stored.trim();
    if (typeof document !== 'undefined' && document.documentElement?.lang) {
      return document.documentElement.lang;
    }
    if (typeof navigator !== 'undefined' && navigator.language) {
      return navigator.language.split(/[-_]/)[0] || 'ar';
    }
  } catch {
    // Fallback below
  }
  return 'ar';
}

export function getScreenSizeSafe(): string {
  try {
    if (typeof window !== 'undefined' && typeof window.innerWidth === 'number' && typeof window.innerHeight === 'number') {
      return `${window.innerWidth}x${window.innerHeight}`;
    }
  } catch {
    // Fallback below
  }
  return '0x0';
}

export function parseStackLocation(stack?: string | null): {
  file: string;
  line: number | null;
  column: number | null;
} {
  if (!stack || typeof stack !== 'string') {
    return { file: '', line: null, column: null };
  }

  const lines = stack.split('\n');
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    // Matches JS stack frames like "at fn (https://.../file.tsx:12:34)" or "at https://.../file.ts:12:34" or "fn@http://.../file.js:12:34"
    const match = trimmed.match(/(?:https?:\/\/[^\s)]+|\/[^\s):]+|[^\s(@:]+\.[a-zA-Z0-9]+):(\d+):(\d+)/);
    if (match) {
      const fullFrame = match[0];
      const lineNum = Number.parseInt(match[1], 10);
      const colNum = Number.parseInt(match[2], 10);
      const filePart = fullFrame.replace(/:\d+:\d+$/, '');
      return {
        file: filePart,
        line: Number.isFinite(lineNum) ? lineNum : null,
        column: Number.isFinite(colNum) ? colNum : null,
      };
    }
  }

  return { file: '', line: null, column: null };
}

function sanitizeEntry(raw: unknown): ErrorLogEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const message = typeof obj.message === 'string' ? obj.message : '';
  if (!message) return null;

  const fallbackTs = typeof obj.timestamp === 'string' && obj.timestamp ? obj.timestamp : new Date().toISOString();
  const firstTimestamp =
    typeof obj.firstTimestamp === 'string' && obj.firstTimestamp ? obj.firstTimestamp : fallbackTs;
  const lastTimestamp =
    typeof obj.lastTimestamp === 'string' && obj.lastTimestamp ? obj.lastTimestamp : fallbackTs;
  const count =
    typeof obj.count === 'number' && Number.isFinite(obj.count) && obj.count >= 1
      ? Math.floor(obj.count)
      : 1;

  return {
    id: typeof obj.id === 'string' && obj.id ? obj.id : `err_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    message,
    file: typeof obj.file === 'string' ? obj.file : '',
    line: typeof obj.line === 'number' && Number.isFinite(obj.line) ? obj.line : null,
    column: typeof obj.column === 'number' && Number.isFinite(obj.column) ? obj.column : null,
    timestamp: lastTimestamp,
    firstTimestamp,
    lastTimestamp,
    count,
    appVersion: typeof obj.appVersion === 'string' && obj.appVersion.trim() ? obj.appVersion.trim() : 'legacy',
    lang: typeof obj.lang === 'string' && obj.lang ? obj.lang : 'ar',
    screenSize: typeof obj.screenSize === 'string' && obj.screenSize ? obj.screenSize : '0x0',
    source:
      obj.source === 'window.error' ||
      obj.source === 'unhandledrejection' ||
      obj.source === 'errorBoundary' ||
      obj.source === 'manual'
        ? obj.source
        : 'manual',
    stack: typeof obj.stack === 'string' && obj.stack ? obj.stack : undefined,
  };
}

function normalizeFileForGroup(file: string): string {
  return file.trim().replace(/[?&](?:t|v)=\d+/g, '').replace(/\?$/, '');
}

function getErrorFingerprint(entry: Pick<ErrorLogEntry, 'message' | 'file' | 'line' | 'column'>): string {
  return [
    entry.message.trim(),
    normalizeFileForGroup(entry.file),
    entry.line ?? '',
    entry.column ?? '',
  ].join('::');
}

function pickEarlierIso(a: string, b: string): string {
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (Number.isNaN(ta)) return b;
  if (Number.isNaN(tb)) return a;
  return ta <= tb ? a : b;
}

function pickLaterIso(a: string, b: string): string {
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (Number.isNaN(ta)) return b;
  if (Number.isNaN(tb)) return a;
  return ta >= tb ? a : b;
}

export function getErrorLogs(): ErrorLogEntry[] {
  const ls = getLocalStorageSafe();
  if (!ls) return [];

  try {
    const raw = ls.getItem(ERROR_LOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(sanitizeEntry)
      .filter((item): item is ErrorLogEntry => item !== null)
      .slice(0, MAX_ERROR_LOGS);
  } catch {
    return [];
  }
}

function emitLogUpdate(entry?: ErrorLogEntry): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent(ERROR_LOG_EVENT, { detail: entry ?? null }));
    }
  } catch {
    // Ignore event dispatch failures
  }
}

export function recordError(input: RecordErrorInput): ErrorLogEntry | null {
  const parsedStack = parseStackLocation(input.stack);
  const resolvedMessage = (input.message || 'Unknown error').trim() || 'Unknown error';
  const resolvedFile = (input.file ?? parsedStack.file ?? '').trim();

  if (
    shouldIgnoreError({
      message: resolvedMessage,
      file: resolvedFile,
      stack: input.stack,
    })
  ) {
    return null;
  }

  const occurrenceTs = input.timestamp || new Date().toISOString();
  const buildId = (input.appVersion || getAppBuildId()).trim() || 'dev-local';

  const entry: ErrorLogEntry = {
    id: `err_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    message: resolvedMessage,
    file: resolvedFile,
    line:
      typeof input.line === 'number' && Number.isFinite(input.line) && input.line > 0
        ? input.line
        : parsedStack.line,
    column:
      typeof input.column === 'number' && Number.isFinite(input.column) && input.column > 0
        ? input.column
        : parsedStack.column,
    timestamp: occurrenceTs,
    firstTimestamp: occurrenceTs,
    lastTimestamp: occurrenceTs,
    count: 1,
    appVersion: buildId,
    lang: input.lang || getCurrentLangSafe(),
    screenSize: input.screenSize || getScreenSizeSafe(),
    source: input.source || 'manual',
    stack: input.stack ? input.stack.slice(0, 2000) : undefined,
  };

  let persistedEntry = entry;
  const ls = getLocalStorageSafe();
  if (ls) {
    try {
      const existing = getErrorLogs();
      const fingerprint = getErrorFingerprint(entry);
      const matchIndex = existing.findIndex((item) => getErrorFingerprint(item) === fingerprint);

      let next: ErrorLogEntry[];
      if (matchIndex >= 0) {
        const matched = existing[matchIndex];
        const firstTimestamp = pickEarlierIso(matched.firstTimestamp || matched.timestamp, entry.firstTimestamp);
        const lastTimestamp = pickLaterIso(matched.lastTimestamp || matched.timestamp, entry.lastTimestamp);
        persistedEntry = {
          ...matched,
          count: (matched.count || 1) + 1,
          firstTimestamp,
          lastTimestamp,
          timestamp: lastTimestamp,
          appVersion: entry.appVersion,
          lang: entry.lang,
          screenSize: entry.screenSize,
          source: entry.source,
          stack: entry.stack || matched.stack,
        };
        const remaining = existing.filter((_, idx) => idx !== matchIndex);
        next = [persistedEntry, ...remaining].slice(0, MAX_ERROR_LOGS);
      } else {
        next = [entry, ...existing].slice(0, MAX_ERROR_LOGS);
      }

      ls.setItem(ERROR_LOG_STORAGE_KEY, JSON.stringify(next));
    } catch (err) {
      console.warn('[logger] Failed to persist error log:', err);
    }
  }

  emitLogUpdate(persistedEntry);
  return persistedEntry;
}

export interface ClearOldErrorsOptions {
  currentVersion?: string;
  maxAgeMs?: number;
  nowMs?: number;
}

export function isOldErrorEntry(entry: ErrorLogEntry, options?: ClearOldErrorsOptions): boolean {
  const currentVersion = (options?.currentVersion ?? getAppBuildId()).trim();
  const maxAgeMs = options?.maxAgeMs ?? OLD_ERROR_MAX_AGE_MS;
  const nowMs = options?.nowMs ?? Date.now();

  if (entry.appVersion !== currentVersion) {
    return true;
  }

  const tsMs = Date.parse(entry.lastTimestamp || entry.timestamp);
  if (Number.isNaN(tsMs)) {
    return true;
  }

  return nowMs - tsMs > maxAgeMs;
}

export function clearOldErrorLogs(options?: ClearOldErrorsOptions): {
  removedCount: number;
  remaining: ErrorLogEntry[];
} {
  const existing = getErrorLogs();
  if (existing.length === 0) {
    return { removedCount: 0, remaining: [] };
  }

  const remaining = existing.filter((entry) => !isOldErrorEntry(entry, options));
  const removedCount = existing.length - remaining.length;

  const ls = getLocalStorageSafe();
  if (ls && removedCount > 0) {
    try {
      if (remaining.length === 0) {
        ls.removeItem(ERROR_LOG_STORAGE_KEY);
      } else {
        ls.setItem(ERROR_LOG_STORAGE_KEY, JSON.stringify(remaining));
      }
    } catch (err) {
      console.warn('[logger] Failed to clear old error logs:', err);
    }
    emitLogUpdate();
  }

  return { removedCount, remaining };
}

export function categorizeErrorLogsIntoSlots(
  logs: readonly ErrorLogEntry[]
): Record<ErrorLogSource, ErrorLogEntry[]> {
  const slots: Record<ErrorLogSource, ErrorLogEntry[]> = {
    'window.error': [],
    unhandledrejection: [],
    errorBoundary: [],
    manual: [],
  };
  for (const entry of logs) {
    if (entry.source in slots) {
      slots[entry.source].push(entry);
    } else {
      slots.manual.push(entry);
    }
  }
  return slots;
}

export function resetLegacyErrorLogsIfNeeded(): boolean {
  const ls = getLocalStorageSafe();
  if (!ls) return false;

  try {
    if (ls.getItem(ERROR_LOG_RESET_VERSION_KEY) === '1') {
      return false;
    }
    ls.removeItem(ERROR_LOG_STORAGE_KEY);
    ls.setItem(ERROR_LOG_RESET_VERSION_KEY, '1');
    emitLogUpdate();
    return true;
  } catch (err) {
    console.warn('[logger] Failed to reset legacy error logs:', err);
    return false;
  }
}

export function clearErrorLogs(): void {
  const ls = getLocalStorageSafe();
  if (ls) {
    try {
      ls.removeItem(ERROR_LOG_STORAGE_KEY);
    } catch (err) {
      console.warn('[logger] Failed to clear error logs:', err);
    }
  }
  emitLogUpdate();
}

export function formatErrorLogsForCopy(logs?: ErrorLogEntry[]): string {
  const entries = Array.isArray(logs) ? logs : getErrorLogs();
  if (entries.length === 0) return '';

  return entries
    .map((entry, idx) => {
      const location = entry.file
        ? `${entry.file}${entry.line != null ? `:${entry.line}${entry.column != null ? `:${entry.column}` : ''}` : ''}`
        : '—';
      const countPart = entry.count > 1 ? ` (x${entry.count})` : '';
      const timeRangePart =
        entry.count > 1 && entry.firstTimestamp !== entry.lastTimestamp
          ? `First: ${entry.firstTimestamp} | Last: ${entry.lastTimestamp}`
          : null;
      return [
        `#${idx + 1} [${entry.source}]${countPart} ${entry.timestamp}`,
        `Message: ${entry.message}`,
        `Location: ${location}`,
        timeRangePart,
        `Build: ${entry.appVersion} | Lang: ${entry.lang} | Screen: ${entry.screenSize}`,
        entry.stack ? `Stack:\n${entry.stack}` : null,
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n\n---\n\n');
}

function formatRejectionReason(reason: unknown): {
  message: string;
  stack?: string;
} {
  if (reason instanceof Error) {
    return {
      message: reason.message || reason.name || 'Unhandled promise rejection',
      stack: reason.stack,
    };
  }
  if (typeof reason === 'string') {
    return { message: reason || 'Unhandled promise rejection' };
  }
  if (reason && typeof reason === 'object') {
    const maybeMessage = (reason as { message?: unknown }).message;
    if (typeof maybeMessage === 'string' && maybeMessage.trim()) {
      return {
        message: maybeMessage,
        stack: typeof (reason as { stack?: unknown }).stack === 'string'
          ? (reason as { stack?: string }).stack
          : undefined,
      };
    }
    try {
      return { message: JSON.stringify(reason) };
    } catch {
      return { message: String(reason) };
    }
  }
  return { message: reason == null ? 'Unhandled promise rejection' : String(reason) };
}

let isInitialized = false;

function handleWindowError(event: Event): void {
  const errEvent = event as ErrorEvent;
  const errObj = errEvent?.error instanceof Error ? errEvent.error : undefined;
  const message =
    errEvent?.message ||
    errObj?.message ||
    'Uncaught runtime error';
  const stack = errObj?.stack;
  const parsed = parseStackLocation(stack);
  const file = errEvent?.filename || parsed.file || '';
  const line =
    typeof errEvent?.lineno === 'number' && errEvent.lineno > 0
      ? errEvent.lineno
      : parsed.line;
  const column =
    typeof errEvent?.colno === 'number' && errEvent.colno > 0
      ? errEvent.colno
      : parsed.column;

  recordError({
    message,
    file,
    line,
    column,
    stack,
    source: 'window.error',
  });
}

function handleUnhandledRejection(event: Event): void {
  const rejEvent = event as PromiseRejectionEvent;
  const { message, stack } = formatRejectionReason(rejEvent?.reason);
  const parsed = parseStackLocation(stack);

  recordError({
    message,
    file: parsed.file,
    line: parsed.line,
    column: parsed.column,
    stack,
    source: 'unhandledrejection',
  });
}

export function initErrorLogger(): void {
  resetLegacyErrorLogsIfNeeded();
  if (isInitialized || typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
    return;
  }
  window.addEventListener('error', handleWindowError);
  window.addEventListener('unhandledrejection', handleUnhandledRejection);
  isInitialized = true;
}

export function teardownErrorLoggerForTests(): void {
  if (!isInitialized || typeof window === 'undefined' || typeof window.removeEventListener !== 'function') {
    isInitialized = false;
    return;
  }
  window.removeEventListener('error', handleWindowError);
  window.removeEventListener('unhandledrejection', handleUnhandledRejection);
  isInitialized = false;
}
