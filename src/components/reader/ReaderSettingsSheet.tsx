/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Reader Settings Sheet (triggered by "Aa" button at top of story reader).
 * Provides live 5-step font size, Comfortable/Relaxed line height,
 * Arabic font (Naskh / Sans), Light/Sepia/Dark theme swatches, and
 * Keep Screen On (Wake Lock API) toggle.
 */

import React from 'react';
import { Check, FileText, Minus, Plus, Smartphone, X } from 'lucide-react';
import type { AppLang } from '../../i18n';
import { FONT_SIZE_ORDER, type FontSize } from '../../utils/typography';
import {
  READER_FONT_PX_BY_LANG,
  READER_THEMES,
  type ReaderArabicFontId,
  type ReaderLineHeightId,
  type ReaderSettings,
  type ReaderThemeId,
} from '../../utils/readerSettings';
import { useI18n } from '../../i18n/i18n';

export interface ReaderSettingsSheetProps {
  open: boolean;
  onClose: () => void;
  settings: ReaderSettings;
  contentLang: AppLang;
  wakeLockSupported: boolean;
  wakeLockActive: boolean;
  onUpdateSettings: (partial: Partial<ReaderSettings>) => void;
}

export const ReaderSettingsSheet: React.FC<ReaderSettingsSheetProps> = ({
  open,
  onClose,
  settings,
  contentLang,
  wakeLockSupported,
  wakeLockActive,
  onUpdateSettings,
}) => {
  const { t, dir } = useI18n();
  if (!open) return null;

  const activeTheme = READER_THEMES[settings.theme];
  const currentPx = READER_FONT_PX_BY_LANG[contentLang]?.[settings.fontSize] ?? 20;
  const currentIdx = FONT_SIZE_ORDER.indexOf(settings.fontSize);

  const stepDown = () => {
    if (currentIdx > 0) {
      onUpdateSettings({ fontSize: FONT_SIZE_ORDER[currentIdx - 1] });
    }
  };
  const stepUp = () => {
    if (currentIdx < FONT_SIZE_ORDER.length - 1) {
      onUpdateSettings({ fontSize: FONT_SIZE_ORDER[currentIdx + 1] });
    }
  };

  return (
    <div
      data-testid="reader-settings-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t('readerSettings.title')}
      dir={dir}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        data-testid="reader-settings-sheet"
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: activeTheme.bg,
          borderColor: activeTheme.border,
          color: activeTheme.textPrimary,
        }}
        className="w-full max-w-md rounded-t-[26px] sm:rounded-[24px] border shadow-2xl p-5 space-y-5 max-h-[88vh] overflow-y-auto text-start"
      >
        {/* Header */}
        <div
          style={{ borderColor: activeTheme.borderSubtle }}
          className="flex items-center justify-between pb-3 border-b"
        >
          <div className="flex items-center gap-2.5">
            <span
              style={{
                backgroundColor: activeTheme.surface,
                color: activeTheme.accent,
                borderColor: activeTheme.border,
              }}
              className="w-9 h-9 rounded-xl border flex items-center justify-center font-serif font-bold text-sm"
            >
              Aa
            </span>
            <h3 className="text-base font-bold">{t('readerSettings.title')}</h3>
          </div>
          <button
            type="button"
            data-testid="reader-settings-close"
            onClick={onClose}
            aria-label={t('common.close')}
            style={{ color: activeTheme.textSecondary }}
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center cursor-pointer hover:opacity-80"
          >
            <X size={20} />
          </button>
        </div>

        {/* 1. Theme Swatches: Light / Sepia / Dark */}
        <div className="space-y-2">
          <span
            style={{ color: activeTheme.textSecondary }}
            className="block text-xs font-semibold"
          >
            {t('readerSettings.themeLabel')}
          </span>
          <div className="grid grid-cols-3 gap-2">
            {(['light', 'sepia', 'dark'] as ReaderThemeId[]).map((themeId) => {
              const palette = READER_THEMES[themeId];
              const selected = settings.theme === themeId;
              return (
                <button
                  key={themeId}
                  type="button"
                  data-testid={`reader-theme-${themeId}`}
                  aria-pressed={selected}
                  onClick={() => onUpdateSettings({ theme: themeId })}
                  style={{
                    backgroundColor: palette.bg,
                    color: palette.textPrimary,
                    borderColor: selected ? palette.accent : palette.border,
                    boxShadow: selected ? `0 0 0 2px ${palette.accent}` : undefined,
                  }}
                  className="min-h-[52px] px-3 py-2 rounded-2xl border flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-all"
                >
                  <span className="text-sm font-serif font-bold">Aa</span>
                  <span className="text-[11px] font-semibold">
                    {t(`readerSettings.theme_${themeId}`)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Font Size (5 Steps) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span style={{ color: activeTheme.textSecondary }} className="text-xs font-semibold">
              {t('readerSettings.fontSizeLabel')}
            </span>
            <span
              data-testid="reader-settings-px-value"
              style={{ color: activeTheme.accent }}
              className="text-xs font-mono font-bold"
            >
              {currentPx}px
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="reader-font-step-down"
              onClick={stepDown}
              disabled={currentIdx <= 0}
              aria-label={t('article.fontShrinkAria')}
              style={{
                backgroundColor: activeTheme.surface,
                borderColor: activeTheme.border,
                color: activeTheme.textPrimary,
              }}
              className="min-w-[44px] min-h-[44px] rounded-xl border flex items-center justify-center cursor-pointer disabled:opacity-40"
            >
              <Minus size={16} />
            </button>

            <div className="grid grid-cols-5 gap-1.5 flex-1">
              {FONT_SIZE_ORDER.map((stepId: FontSize, idx: number) => {
                const selected = settings.fontSize === stepId;
                const stepPx = READER_FONT_PX_BY_LANG[contentLang]?.[stepId] ?? 18;
                return (
                  <button
                    key={stepId}
                    type="button"
                    data-testid={`reader-font-step-${stepId}`}
                    aria-pressed={selected}
                    onClick={() => onUpdateSettings({ fontSize: stepId })}
                    style={{
                      backgroundColor: selected ? activeTheme.accentFill : activeTheme.surface,
                      borderColor: selected ? activeTheme.accent : activeTheme.borderSubtle,
                      color: selected ? activeTheme.accentTextOnFill : activeTheme.textPrimary,
                    }}
                    className="min-h-[44px] rounded-xl border text-xs font-mono font-bold flex items-center justify-center cursor-pointer transition-colors"
                  >
                    {idx === 0 ? 'S' : idx === 1 ? 'S+' : idx === 2 ? 'M' : idx === 3 ? 'L' : 'XL'}
                    <span className="sr-only">{stepPx}px</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              data-testid="reader-font-step-up"
              onClick={stepUp}
              disabled={currentIdx >= FONT_SIZE_ORDER.length - 1}
              aria-label={t('article.fontEnlargeAria')}
              style={{
                backgroundColor: activeTheme.surface,
                borderColor: activeTheme.border,
                color: activeTheme.textPrimary,
              }}
              className="min-w-[44px] min-h-[44px] rounded-xl border flex items-center justify-center cursor-pointer disabled:opacity-40"
            >
              <Plus size={16} />
            </button>
          </div>
        </div>

        {/* 3. Line Height: Comfortable / Relaxed */}
        <div className="space-y-2">
          <span
            style={{ color: activeTheme.textSecondary }}
            className="block text-xs font-semibold"
          >
            {t('readerSettings.lineHeightLabel')}
          </span>
          <div className="grid grid-cols-2 gap-2">
            {(['comfortable', 'relaxed'] as ReaderLineHeightId[]).map((mode) => {
              const selected = settings.lineHeight === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  data-testid={`reader-line-height-${mode}`}
                  aria-pressed={selected}
                  onClick={() => onUpdateSettings({ lineHeight: mode })}
                  style={{
                    backgroundColor: selected ? activeTheme.accentFill : activeTheme.surface,
                    borderColor: selected ? activeTheme.accent : activeTheme.borderSubtle,
                    color: selected ? activeTheme.accentTextOnFill : activeTheme.textPrimary,
                  }}
                  className="min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {selected && <Check size={14} />}
                  <span>{t(`readerSettings.lineHeight_${mode}`)}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 4. Arabic Font: Naskh vs Clean Sans */}
        <div className="space-y-2">
          <span
            style={{ color: activeTheme.textSecondary }}
            className="block text-xs font-semibold"
          >
            {t('readerSettings.arabicFontLabel')}
          </span>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                {
                  id: 'naskh' as ReaderArabicFontId,
                  fontFamily: "'Noto Naskh Arabic', 'Amiri', serif",
                },
                {
                  id: 'sans' as ReaderArabicFontId,
                  fontFamily: "'Cairo', 'Tajawal', sans-serif",
                },
              ] as const
            ).map((opt) => {
              const selected = settings.arabicFont === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`reader-arabic-font-${opt.id}`}
                  aria-pressed={selected}
                  onClick={() => onUpdateSettings({ arabicFont: opt.id })}
                  style={{
                    backgroundColor: selected ? activeTheme.accentFill : activeTheme.surface,
                    borderColor: selected ? activeTheme.accent : activeTheme.borderSubtle,
                    color: selected ? activeTheme.accentTextOnFill : activeTheme.textPrimary,
                  }}
                  className="min-h-[52px] px-3 py-2 rounded-xl border flex flex-col items-center justify-center gap-0.5 cursor-pointer"
                >
                  <span style={{ fontFamily: opt.fontFamily }} className="text-sm font-bold">
                    {t(`readerSettings.arabicFont_${opt.id}`)}
                  </span>
                  <span
                    dir="rtl"
                    lang="ar"
                    style={{ fontFamily: opt.fontFamily }}
                    className="text-[11px] opacity-85"
                  >
                    سندباد والبحر
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 5. Keep Screen On (Wake Lock API) */}
        <div
          style={{
            backgroundColor: activeTheme.surface,
            borderColor: activeTheme.borderSubtle,
          }}
          className="rounded-2xl border p-3.5 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Smartphone size={18} style={{ color: activeTheme.accent }} className="shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-bold">{t('readerSettings.keepScreenOn')}</div>
              <div style={{ color: activeTheme.textSecondary }} className="text-[11px] leading-snug">
                {!wakeLockSupported
                  ? t('readerSettings.keepScreenOnUnsupported')
                  : settings.keepScreenOn && wakeLockActive
                  ? t('readerSettings.keepScreenOnActive')
                  : t('readerSettings.keepScreenOnHint')}
              </div>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings.keepScreenOn}
            aria-label={t('readerSettings.keepScreenOn')}
            data-testid="reader-keep-screen-on-toggle"
            onClick={() => onUpdateSettings({ keepScreenOn: !settings.keepScreenOn })}
            className="min-h-[44px] min-w-[48px] flex items-center justify-center cursor-pointer shrink-0 bg-transparent"
          >
            <span
              style={{
                backgroundColor: settings.keepScreenOn ? activeTheme.accent : activeTheme.card,
                borderColor: settings.keepScreenOn ? activeTheme.accent : activeTheme.textSecondary,
              }}
              className="w-11 h-6 rounded-full border flex items-center px-0.5 transition-colors"
            >
              <span
                style={{
                  backgroundColor: settings.keepScreenOn
                    ? activeTheme.accentTextOnFill
                    : activeTheme.textSecondary,
                }}
                className={`w-4.5 h-4.5 rounded-full shadow-xs transition-transform ${
                  settings.keepScreenOn
                    ? dir === 'rtl'
                      ? '-translate-x-5'
                      : 'translate-x-5'
                    : 'translate-x-0'
                }`}
              />
            </span>
          </button>
        </div>

        {/* 6. Read Notes During Listening (TTS) */}
        <div
          style={{
            backgroundColor: activeTheme.surface,
            borderColor: activeTheme.borderSubtle,
          }}
          className="rounded-2xl border p-3.5 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText size={18} style={{ color: activeTheme.accent }} className="shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-bold">{t('readerSettings.readNotesInTts')}</div>
              <div style={{ color: activeTheme.textSecondary }} className="text-[11px] leading-snug">
                {t('readerSettings.readNotesInTtsHint')}
              </div>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings.readNotesInTts}
            aria-label={t('readerSettings.readNotesInTts')}
            data-testid="reader-read-notes-tts-toggle"
            onClick={() => onUpdateSettings({ readNotesInTts: !settings.readNotesInTts })}
            className="min-h-[44px] min-w-[48px] flex items-center justify-center cursor-pointer shrink-0 bg-transparent"
          >
            <span
              style={{
                backgroundColor: settings.readNotesInTts ? activeTheme.accent : activeTheme.card,
                borderColor: settings.readNotesInTts ? activeTheme.accent : activeTheme.textSecondary,
              }}
              className="w-11 h-6 rounded-full border flex items-center px-0.5 transition-colors"
            >
              <span
                style={{
                  backgroundColor: settings.readNotesInTts
                    ? activeTheme.accentTextOnFill
                    : activeTheme.textSecondary,
                }}
                className={`w-4.5 h-4.5 rounded-full shadow-xs transition-transform ${
                  settings.readNotesInTts
                    ? dir === 'rtl'
                      ? '-translate-x-5'
                      : 'translate-x-5'
                    : 'translate-x-0'
                }`}
              />
            </span>
          </button>
        </div>

        {/* Read verses in TTS (default on) */}
        <div
          style={{
            backgroundColor: activeTheme.surface,
            borderColor: activeTheme.borderSubtle,
          }}
          className="rounded-2xl border p-3.5 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText size={18} style={{ color: activeTheme.accent }} className="shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-bold">
                {dir === 'rtl' ? 'قراءة الأبيات الشعرية' : 'Read verses'}
              </div>
              <div style={{ color: activeTheme.textSecondary }} className="text-[11px] leading-snug">
                {dir === 'rtl'
                  ? 'قراءة الأبيات الموثّقة بوتيرة هادئة أثناء السرد الصوتي'
                  : 'Narrate verified poetry verses at a slightly slower pace'}
              </div>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings.readVersesInTts !== false}
            aria-label={dir === 'rtl' ? 'قراءة الأبيات الشعرية' : 'Read verses'}
            data-testid="reader-read-verses-tts-toggle"
            onClick={() => onUpdateSettings({ readVersesInTts: settings.readVersesInTts === false })}
            className="min-h-[44px] min-w-[48px] flex items-center justify-center cursor-pointer shrink-0 bg-transparent"
          >
            <span
              style={{
                backgroundColor: settings.readVersesInTts !== false ? activeTheme.accent : activeTheme.card,
                borderColor: settings.readVersesInTts !== false ? activeTheme.accent : activeTheme.textSecondary,
              }}
              className="w-11 h-6 rounded-full border flex items-center px-0.5 transition-colors"
            >
              <span
                style={{
                  backgroundColor:
                    settings.readVersesInTts !== false
                      ? activeTheme.accentTextOnFill
                      : activeTheme.textSecondary,
                }}
                className={`w-4.5 h-4.5 rounded-full shadow-xs transition-transform ${
                  settings.readVersesInTts !== false
                    ? dir === 'rtl'
                      ? '-translate-x-5'
                      : 'translate-x-5'
                    : 'translate-x-0'
                }`}
              />
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default ReaderSettingsSheet;
