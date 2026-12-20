/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Mustakshif ErrorBoundary Component (مستكشف)
 * Catches rendering errors in the application & screens and shows friendly fallback:
 * - For React hook / stale-bundle errors ("useState", "useRef", "Invalid hook call", "dispatcher"),
 *   immediately displays the friendly recovery screen with a "Reload" button that unregisters
 *   service workers, clears all caches, and reloads the page cleanly.
 */

import React, { Component, ErrorInfo, ReactNode } from 'react';
import { RotateCcw, RefreshCw, AlertTriangle } from 'lucide-react';
import i18n from '../../i18n';
import { recordError } from '../../logger';
import {
  hasAttemptedHookErrorReload,
  isHookOrDispatcherError,
  markErrorBoundaryTriggered,
  markHookErrorReloadAttempted,
  unregisterServiceWorkersAndClearCaches,
} from '../../utils/cacheRecovery';

export { isHookOrDispatcherError };

export interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackMessage?: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error?: Error;
  isReloading: boolean;
}

function safeT(key: string, fallback: string): string {
  try {
    if (i18n && typeof i18n.t === 'function') {
      const translated = i18n.t(key, { defaultValue: fallback });
      if (typeof translated === 'string' && translated.trim() && translated !== key) {
        return translated;
      }
    }
  } catch {
    // Fallback cleanly if i18n is not ready
  }
  return fallback;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, isReloading: false };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error, isReloading: false };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    markErrorBoundaryTriggered();
    console.error('[ErrorBoundary] Caught error:', error, errorInfo);
    const msg = error?.message || String(error || 'React rendering error');
    const combinedStack = [error?.stack, errorInfo?.componentStack].filter(Boolean).join('\n');
    recordError({
      message: msg,
      stack: combinedStack || undefined,
      source: 'errorBoundary',
    });
    if (
      typeof window !== 'undefined' &&
      isHookOrDispatcherError(msg) &&
      !hasAttemptedHookErrorReload()
    ) {
      void this.handleReload(msg);
    }
  }

  handleReset = (): void => {
    this.setState({ hasError: false, error: undefined, isReloading: false });
    this.props.onReset?.();
  };

  handleReload = async (overrideMessage?: string): Promise<void> => {
    if (this.state.isReloading) return;
    const errorMessage = overrideMessage ?? this.state.error?.message ?? '';
    const isHookMismatch = isHookOrDispatcherError(errorMessage);
    if (isHookMismatch && hasAttemptedHookErrorReload()) {
      return;
    }
    this.setState({ isReloading: true });
    if (isHookMismatch) {
      markHookErrorReloadAttempted();
    }
    try {
      await unregisterServiceWorkersAndClearCaches();
    } catch {
      // Proceed to reload even if cache cleanup throws
    }
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render(): ReactNode {
    if (this.state.hasError) {
      const currentDir =
        typeof document !== 'undefined'
          ? document.documentElement.dir || i18n.dir() || 'rtl'
          : i18n.dir() || 'rtl';

      const errorMessage = this.state.error?.message || '';
      const isHookMismatch = isHookOrDispatcherError(errorMessage);
      const isDuplicateReactMsg = errorMessage.includes("reading 'useState'");
      const reloadAlreadyAttempted = isHookMismatch && hasAttemptedHookErrorReload();

      const titleText = isHookMismatch
        ? safeT('common.hookErrorTitle', 'تحديث التطبيق')
        : safeT('common.errorBoundaryTitle', 'حدث خطأ — أعد التحميل');
      const descText =
        this.props.fallbackMessage ||
        (isHookMismatch
          ? reloadAlreadyAttempted
            ? safeT(
                'common.hookErrorAlreadyReloaded',
                'تم مسح الذاكرة المؤقتة وإعادة التحميل مرة واحدة بالفعل. أغلق التبويب وافتح التطبيق من جديد لتفادي حلقة إعادة التحميل.'
              )
            : safeT(
                'common.hookErrorDesc',
                'يبدو أن ملفات التطبيق المخزنة مؤقتاً بحاجة إلى تحديث. اضغط على «إعادة التحميل» لمسح الذاكرة المؤقتة وفتح النسخة الأحدث.'
              )
          : safeT(
              'debug.friendlyDesc',
              'نعتذر عن هذا الخلل غير المتوقع. تم تسجيل تفاصيل الخطأ محلياً ويمكنك إعادة المحاولة أو تحديث التطبيق.'
            ));
      const retryText = safeT('common.retry', 'إعادة المحاولة');
      const reloadText = this.state.isReloading
        ? safeT('common.reloading', 'جاري مسح الذاكرة المؤقتة وإعادة التحميل...')
        : isHookMismatch
        ? safeT('common.reload', 'إعادة التحميل')
        : safeT('common.reloadPage', 'إعادة تحميل التطبيق');

      return (
        <div
          dir={currentDir}
          role="alert"
          aria-live="assertive"
          data-testid="error-boundary-fallback"
          data-hook-error={isHookMismatch ? 'true' : 'false'}
          data-reload-guarded={reloadAlreadyAttempted ? 'true' : 'false'}
          className="min-h-[300px] w-full flex flex-col items-center justify-center p-6 text-center select-none"
        >
          <div className="max-w-md w-full bg-white dark:bg-[#12332D] border border-red-200 dark:border-red-900/50 rounded-3xl p-6 shadow-md space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 flex items-center justify-center">
              <AlertTriangle size={24} />
            </div>

            <h3 className="font-['Aref_Ruqaa',serif] text-xl font-bold text-[#0E5C4D] dark:text-[#7FD1AE]">
              {titleText}
            </h3>

            <p className="font-['Cairo',sans-serif] text-xs text-[#6B7C78] dark:text-[#A7E5C8]/80 leading-relaxed">
              {descText}
            </p>

            {(isDuplicateReactMsg || isHookMismatch) && (
              <p
                data-testid="duplicate-react-hint"
                dir="ltr"
                className="font-mono text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl px-3 py-2 break-words"
              >
                {isDuplicateReactMsg
                  ? 'Probably duplicate React copies'
                  : errorMessage}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {isHookMismatch ? (
                reloadAlreadyAttempted ? (
                  <button
                    type="button"
                    onClick={this.handleReset}
                    data-testid="error-boundary-retry-btn"
                    className="px-5 py-2.5 rounded-xl bg-[#7FD1AE] text-[#0E5C4D] font-bold text-xs flex items-center gap-1.5 shadow-sm hover:opacity-90 cursor-pointer min-h-[44px] min-w-[44px]"
                  >
                    <RotateCcw size={14} />
                    <span>{retryText}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void this.handleReload()}
                    disabled={this.state.isReloading}
                    data-testid="error-boundary-reload-btn"
                    className="px-6 py-2.5 rounded-xl bg-[#7FD1AE] text-[#0E5C4D] font-bold text-xs flex items-center gap-2 shadow-sm hover:opacity-90 disabled:opacity-60 cursor-pointer min-h-[44px] min-w-[44px]"
                  >
                    <RefreshCw size={15} className={this.state.isReloading ? 'animate-spin' : ''} />
                    <span>{reloadText}</span>
                  </button>
                )
              ) : (
                <>
                  <button
                    type="button"
                    onClick={this.handleReset}
                    data-testid="error-boundary-retry-btn"
                    className="px-5 py-2.5 rounded-xl bg-[#7FD1AE] text-[#0E5C4D] font-bold text-xs flex items-center gap-1.5 shadow-sm hover:opacity-90 cursor-pointer min-h-[44px] min-w-[44px]"
                  >
                    <RotateCcw size={14} />
                    <span>{retryText}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void this.handleReload()}
                    disabled={this.state.isReloading}
                    data-testid="error-boundary-reload-btn"
                    className="px-5 py-2.5 rounded-xl border border-[#0E5C4D]/30 dark:border-[#7FD1AE]/30 text-[#0E5C4D] dark:text-[#7FD1AE] font-bold text-xs flex items-center gap-1.5 shadow-xs hover:opacity-90 disabled:opacity-60 cursor-pointer min-h-[44px] min-w-[44px]"
                  >
                    <RefreshCw size={14} className={this.state.isReloading ? 'animate-spin' : ''} />
                    <span>{reloadText}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
