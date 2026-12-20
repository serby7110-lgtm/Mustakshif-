/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Interactive modal for previewing, customizing, downloading, copying,
 * and sharing a formatted social-media summary card for any myth entry.
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { X, Download, Share2, Copy, Check, Loader2 } from 'lucide-react';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/i18n';
import {
  CARD_DIMENSIONS,
  canvasToPngBlob,
  renderMythSummaryCardToCanvas,
  sanitizeCardFilename,
  type CardFormat,
  type CardTheme,
  type MythCardInput,
} from '../../utils/mythSummaryCard';

export interface MythSummaryCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  cardInput: MythCardInput;
}

const FORMAT_OPTIONS: CardFormat[] = ['portrait', 'story', 'square'];
const THEME_OPTIONS: CardTheme[] = ['manuscript', 'parchment', 'emerald'];

const THEME_SWATCHES: Record<CardTheme, { bg: string; border: string; dot: string }> = {
  manuscript: { bg: '#101A2C', border: '#DFB971', dot: '#DFB971' },
  parchment: { bg: '#F3EEE3', border: '#76582A', dot: '#0E5C4D' },
  emerald: { bg: '#0D2923', border: '#7FD1AE', dot: '#7FD1AE' },
};

export const MythSummaryCardModal: React.FC<MythSummaryCardModalProps> = ({
  isOpen,
  onClose,
  cardInput,
}) => {
  const { tokens, isDark } = useTheme();
  const { t, dir } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [format, setFormat] = useState<CardFormat>('portrait');
  const [theme, setTheme] = useState<CardTheme>('manuscript');
  const [showSource, setShowSource] = useState<boolean>(true);
  const [showTags, setShowTags] = useState<boolean>(true);
  const [isRendering, setIsRendering] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedImage, setCopiedImage] = useState<boolean>(false);

  const feedbackTimerRef = useRef<number | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  const showFeedback = useCallback((msg: string) => {
    setFeedback(msg);
    if (feedbackTimerRef.current !== null) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null);
      feedbackTimerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) clearTimeout(feedbackTimerRef.current);
      if (copiedTimerRef.current !== null) clearTimeout(copiedTimerRef.current);
    };
  }, []);

  // Close cleanly on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  // Render preview whenever options or entry change
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    const runRender = async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      setIsRendering(true);
      setRenderError(null);
      try {
        await renderMythSummaryCardToCanvas(canvas, cardInput, {
          format,
          theme,
          showSource,
          showTags,
        });
      } catch (err) {
        if (!cancelled) {
          console.warn('[MythSummaryCardModal] Render failed:', err);
          setRenderError(t('article.cardExportError'));
        }
      } finally {
        if (!cancelled) {
          setIsRendering(false);
        }
      }
    };

    runRender();
    return () => {
      cancelled = true;
    };
  }, [isOpen, cardInput, format, theme, showSource, showTags, t]);

  if (!isOpen) return null;

  const canShareFiles =
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof File !== 'undefined';

  const canCopyImage =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.clipboard) &&
    typeof navigator.clipboard.write === 'function' &&
    typeof ClipboardItem !== 'undefined';

  const filename = sanitizeCardFilename(cardInput.id, cardInput.name, format);
  const dims = CARD_DIMENSIONS[format];

  const triggerDownload = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleDownload = async () => {
    const canvas = canvasRef.current;
    if (!canvas || isExporting) return;
    setIsExporting(true);
    try {
      const blob = await canvasToPngBlob(canvas);
      triggerDownload(blob);
      showFeedback(t('article.cardExportDownloaded'));
    } catch (err) {
      console.warn('[MythSummaryCardModal] Download failed:', err);
      setRenderError(t('article.cardExportError'));
    } finally {
      setIsExporting(false);
    }
  };

  const handleShare = async () => {
    const canvas = canvasRef.current;
    if (!canvas || isExporting) return;
    setIsExporting(true);
    try {
      const blob = await canvasToPngBlob(canvas);
      if (canShareFiles) {
        const file = new File([blob], filename, { type: 'image/png' });
        const canShareThis =
          typeof navigator.canShare === 'function'
            ? navigator.canShare({ files: [file] })
            : true;
        if (canShareThis) {
          await navigator.share({
            title: cardInput.name,
            text: cardInput.summary || cardInput.name,
            files: [file],
          });
          showFeedback(t('article.cardExportShared'));
          return;
        }
      }
      // Graceful fallback when native file share is unavailable
      triggerDownload(blob);
      showFeedback(t('article.cardExportDownloaded'));
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      console.warn('[MythSummaryCardModal] Share failed:', err);
      try {
        const blob = await canvasToPngBlob(canvas);
        triggerDownload(blob);
        showFeedback(t('article.cardExportDownloaded'));
      } catch {
        setRenderError(t('article.cardExportError'));
      }
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyImage = async () => {
    const canvas = canvasRef.current;
    if (!canvas || isExporting || !canCopyImage) return;
    setIsExporting(true);
    try {
      const blob = await canvasToPngBlob(canvas);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setCopiedImage(true);
      showFeedback(t('article.cardExportCopied'));
      if (copiedTimerRef.current !== null) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => {
        setCopiedImage(false);
        copiedTimerRef.current = null;
      }, 2000);
    } catch (err) {
      console.warn('[MythSummaryCardModal] Copy image failed:', err);
      setRenderError(t('article.cardExportCopyError'));
    } finally {
      setIsExporting(false);
    }
  };

  const formatLabels: Record<CardFormat, string> = {
    portrait: t('article.cardFormatPortrait'),
    story: t('article.cardFormatStory'),
    square: t('article.cardFormatSquare'),
  };

  const themeLabels: Record<CardTheme, string> = {
    manuscript: t('article.cardThemeManuscript'),
    parchment: t('article.cardThemeParchment'),
    emerald: t('article.cardThemeEmerald'),
  };

  const hasSource = Boolean(cardInput.sourceTitle?.trim());
  const hasTags = Boolean(cardInput.tags && cardInput.tags.length > 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="myth-summary-card-title"
      data-testid="myth-summary-card-modal"
      dir={dir}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: tokens.card,
          borderColor: tokens.border,
          color: tokens.textPrimary,
        }}
        className="w-full max-w-4xl rounded-3xl border shadow-2xl overflow-hidden my-auto max-h-[94vh] flex flex-col"
      >
        {/* Header */}
        <div
          style={{ borderColor: tokens.borderSubtle }}
          className="flex items-center justify-between gap-4 px-5 py-4 border-b shrink-0"
        >
          <div className="min-w-0">
            <h2
              id="myth-summary-card-title"
              style={{ color: tokens.deepAccent }}
              className="text-lg sm:text-xl font-bold truncate font-['Cairo',sans-serif]"
            >
              {t('article.cardExportTitle')}
            </h2>
            <p
              style={{ color: tokens.textSecondary }}
              className="text-xs sm:text-sm leading-snug mt-0.5 font-['Cairo',sans-serif]"
            >
              {t('article.cardExportSubtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            style={{
              backgroundColor: tokens.surface,
              borderColor: tokens.border,
              color: tokens.textPrimary,
            }}
            className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-2xl border flex items-center justify-center cursor-pointer transition-opacity hover:opacity-80 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7FD1AE]"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body: gallery preview + clean controls */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-[minmax(0,1.15fr)_minmax(260px,0.85fr)] items-stretch">
          {/* Preview Mat */}
          <div
            style={{
              backgroundColor: isDark ? 'rgba(8, 22, 19, 0.72)' : '#ECF4F0',
              borderColor: tokens.borderSubtle,
            }}
            className="p-5 sm:p-7 flex flex-col items-center justify-center gap-3 md:border-ie border-b md:border-b-0"
          >
            <div className="relative flex items-center justify-center w-full max-w-[380px]">
              <canvas
                ref={canvasRef}
                data-testid="myth-summary-card-canvas"
                aria-label={cardInput.name}
                style={{
                  aspectRatio: dims.aspectRatio,
                  maxHeight: format === 'story' ? '56vh' : '50vh',
                }}
                className="w-auto max-w-full rounded-xl shadow-xl block bg-[#0D1524]"
              />
              {isRendering && (
                <div className="absolute inset-0 rounded-xl bg-black/30 backdrop-blur-[1px] flex items-center justify-center">
                  <Loader2 size={24} className="animate-spin text-white" />
                </div>
              )}
            </div>

            <div
              style={{ color: tokens.textSecondary }}
              className="text-xs font-mono tabular-nums flex items-center gap-2"
            >
              <span>{dims.width} × {dims.height} px</span>
              <span aria-hidden="true">·</span>
              <span>PNG</span>
            </div>
          </div>

          {/* Controls Panel */}
          <div className="p-5 sm:p-6 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              {/* Format Selector */}
              <div className="space-y-2">
                <span
                  style={{ color: tokens.textPrimary }}
                  className="block text-sm font-bold font-['Cairo',sans-serif]"
                >
                  {t('article.cardFormatLabel')}
                </span>
                <div
                  role="radiogroup"
                  aria-label={t('article.cardFormatLabel')}
                  style={{
                    backgroundColor: tokens.surface,
                    borderColor: tokens.borderSubtle,
                  }}
                  className="grid grid-cols-3 gap-1 p-1 rounded-xl border"
                >
                  {FORMAT_OPTIONS.map((opt) => {
                    const active = format === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        data-testid={`card-format-${opt}`}
                        onClick={() => setFormat(opt)}
                        style={{
                          backgroundColor: active ? tokens.card : 'transparent',
                          color: active ? tokens.deepAccent : tokens.textSecondary,
                          borderColor: active ? tokens.border : 'transparent',
                        }}
                        className={`py-2 px-2 rounded-lg text-xs font-bold border transition-all cursor-pointer whitespace-nowrap truncate min-h-[40px] ${
                          active ? 'shadow-xs' : 'hover:opacity-80'
                        }`}
                      >
                        {formatLabels[opt]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Theme Selector */}
              <div className="space-y-2">
                <span
                  style={{ color: tokens.textPrimary }}
                  className="block text-sm font-bold font-['Cairo',sans-serif]"
                >
                  {t('article.cardThemeLabel')}
                </span>
                <div
                  role="radiogroup"
                  aria-label={t('article.cardThemeLabel')}
                  className="grid grid-cols-3 gap-2"
                >
                  {THEME_OPTIONS.map((opt) => {
                    const active = theme === opt;
                    const swatch = THEME_SWATCHES[opt];
                    return (
                      <button
                        key={opt}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        data-testid={`card-theme-${opt}`}
                        onClick={() => setTheme(opt)}
                        style={{
                          backgroundColor: active ? tokens.surface : 'transparent',
                          borderColor: active ? tokens.deepAccent : tokens.borderSubtle,
                          color: active ? tokens.textPrimary : tokens.textSecondary,
                        }}
                        className="flex flex-col items-center gap-1.5 py-2.5 px-2 rounded-xl border cursor-pointer transition-all hover:opacity-90 min-h-[44px]"
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            backgroundColor: swatch.bg,
                            borderColor: swatch.border,
                          }}
                          className="w-7 h-7 rounded-full border-2 flex items-center justify-center shrink-0"
                        >
                          <span
                            style={{ backgroundColor: swatch.dot }}
                            className="w-2.5 h-2.5 rounded-full"
                          />
                        </span>
                        <span className="text-[11px] font-bold whitespace-nowrap truncate max-w-full">
                          {themeLabels[opt]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Content Toggles */}
              {(hasSource || hasTags) && (
                <div
                  style={{ borderColor: tokens.borderSubtle }}
                  className="space-y-2.5 pt-3 border-t"
                >
                  {hasSource && (
                    <label className="flex items-center justify-between gap-3 cursor-pointer min-h-[40px]">
                      <span
                        style={{ color: tokens.textPrimary }}
                        className="text-sm font-medium font-['Cairo',sans-serif]"
                      >
                        {t('article.cardOptionSource')}
                      </span>
                      <input
                        type="checkbox"
                        checked={showSource}
                        onChange={(e) => setShowSource(e.target.checked)}
                        className="w-4 h-4 accent-[#0E5C4D] cursor-pointer"
                      />
                    </label>
                  )}
                  {hasTags && (
                    <label className="flex items-center justify-between gap-3 cursor-pointer min-h-[40px]">
                      <span
                        style={{ color: tokens.textPrimary }}
                        className="text-sm font-medium font-['Cairo',sans-serif]"
                      >
                        {t('article.cardOptionTags')}
                      </span>
                      <input
                        type="checkbox"
                        checked={showTags}
                        onChange={(e) => setShowTags(e.target.checked)}
                        className="w-4 h-4 accent-[#0E5C4D] cursor-pointer"
                      />
                    </label>
                  )}
                </div>
              )}

              {/* Inline error / feedback */}
              {renderError && (
                <p
                  role="alert"
                  className="text-xs font-semibold text-[#A63333] bg-[#F08A8A]/15 border border-[#F08A8A]/40 rounded-xl px-3 py-2"
                >
                  {renderError}
                </p>
              )}
              {feedback && !renderError && (
                <p
                  role="status"
                  style={{
                    color: tokens.deepAccent,
                    backgroundColor: isDark ? 'rgba(127, 209, 174, 0.14)' : '#E8F8F2',
                    borderColor: tokens.border,
                  }}
                  className="text-xs font-semibold border rounded-xl px-3 py-2 flex items-center gap-2"
                >
                  <Check size={14} />
                  <span>{feedback}</span>
                </p>
              )}
            </div>

            {/* Action buttons */}
            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                data-testid="card-download-btn"
                onClick={handleDownload}
                disabled={isRendering || isExporting}
                style={{
                  backgroundColor: isDark ? '#7FD1AE' : '#0E5C4D',
                  color: isDark ? '#0B2420' : '#FFFFFF',
                }}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {isExporting ? <Loader2 size={17} className="animate-spin" /> : <Download size={17} />}
                <span>{t('article.cardDownloadBtn')}</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="card-share-btn"
                  onClick={handleShare}
                  disabled={isRendering || isExporting}
                  style={{
                    backgroundColor: tokens.surface,
                    borderColor: tokens.border,
                    color: tokens.deepAccent,
                  }}
                  className="min-h-[44px] px-3 py-2 rounded-xl border font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer transition-opacity hover:opacity-85 disabled:opacity-50 whitespace-nowrap"
                >
                  <Share2 size={15} />
                  <span>{t('article.cardShareBtn')}</span>
                </button>

                <button
                  type="button"
                  data-testid="card-copy-btn"
                  onClick={handleCopyImage}
                  disabled={!canCopyImage || isRendering || isExporting}
                  style={{
                    backgroundColor: tokens.surface,
                    borderColor: tokens.border,
                    color: tokens.textPrimary,
                  }}
                  className="min-h-[44px] px-3 py-2 rounded-xl border font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer transition-opacity hover:opacity-85 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  {copiedImage ? <Check size={15} style={{ color: tokens.deepAccent }} /> : <Copy size={15} />}
                  <span>{copiedImage ? t('article.copiedBadge') : t('article.cardCopyBtn')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MythSummaryCardModal;
