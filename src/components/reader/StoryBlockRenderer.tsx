/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Shared structured StoryBlock renderer for StructuredStoryReader and /debug Reader Preview.
 * Handles p (with LTR drop-cap / Arabic first-line & Thai Intl.Segmenter), verse (centered
 * hemistichs + thin side ornament), quran (Amiri Quran framed card + source below),
 * note (collapsed by default toggle box), and break (three-ornament divider).
 */

import React, { useState } from 'react';
import { ChevronDown, VolumeX } from 'lucide-react';
import { isRenderableVerseBlock, type StoryBlock } from '../../content/storyParser';
import {
  READER_FONT_PX_BY_LANG,
  READER_LINE_HEIGHT_BY_LANG,
  type ReaderThemeTokens,
  type ResolvedStoryReaderTypography,
  segmentThaiText,
  splitVerseHemistichs,
} from '../../utils/readerSettings';

export interface StoryBlockRendererProps {
  block: StoryBlock;
  blockIndex: number;
  isFirstParagraph?: boolean;
  textDir: 'rtl' | 'ltr';
  typography: ResolvedStoryReaderTypography;
  themeTokens: ReaderThemeTokens;
  isActiveTts?: boolean;
  isSavedSpot?: boolean;
  inline?: boolean;
  defaultNoteExpanded?: boolean;
  blockRef?: (el: HTMLElement | null) => void;
  longPressHandlers?: Record<string, unknown>;
  onQuickSaveSpot?: (blockIndex: number) => void;
  labels: {
    noteToggle: string;
    quranLabel: string;
    quranAudioSkipped: string;
    quranTranslationNotIncluded?: string;
    verseLabel: string;
    showOriginalArabicVerse?: string;
    hideOriginalArabicVerse?: string;
    savedSpot: string;
  };
}

export const StoryBlockRenderer: React.FC<StoryBlockRendererProps> = ({
  block,
  blockIndex,
  isFirstParagraph = false,
  textDir,
  typography,
  themeTokens,
  isActiveTts = false,
  isSavedSpot = false,
  inline = false,
  defaultNoteExpanded = false,
  blockRef,
  longPressHandlers = {},
  onQuickSaveSpot,
  labels,
}) => {
  const [showOriginalVerse, setShowOriginalVerse] = useState<boolean>(false);

  if (block.type === 'break') {
    return (
      <div
        data-testid={`story-break-${blockIndex}`}
        className="flex items-center justify-center my-7 select-none"
        aria-hidden="true"
      >
        <span
          style={{ color: themeTokens.accent }}
          className="text-sm opacity-75 leading-none"
        >
          ✦
        </span>
      </div>
    );
  }

  if (block.type === 'quran') {
    const translationText = typeof block.translation === 'string' ? block.translation.trim() : '';
    const lines = Array.isArray(block.lines)
      ? block.lines.filter((l) => typeof l === 'string' && l.trim().length > 0)
      : [];
    const hasText = lines.length > 0;
    const refLabel = block.ref?.trim() || '';

    return (
      <blockquote
        ref={(el) => blockRef?.(el)}
        data-block-index={blockIndex}
        data-testid={`story-quran-block-${blockIndex}`}
        data-quran-ref={refLabel || undefined}
        data-quran-has-text={hasText ? 'true' : 'false'}
        dir="rtl"
        lang="ar"
        style={{
          backgroundColor: themeTokens.quranBg,
          borderColor: themeTokens.quranBorder,
          color: themeTokens.textPrimary,
        }}
        className="my-5 rounded-2xl border px-4 py-4 sm:px-6 sm:py-5 space-y-3 transition-colors"
      >
        {/* Top corner-line ornamental header */}
        <div dir={textDir} className="flex flex-wrap items-center justify-between gap-2">
          <span
            style={{ color: themeTokens.accent }}
            className="text-[11px] font-semibold tracking-wide whitespace-nowrap"
          >
            {labels.quranLabel}
          </span>
          <span
            data-testid={`story-quran-audio-skipped-${blockIndex}`}
            style={{ color: themeTokens.textSecondary }}
            className="inline-flex items-center gap-1 text-[11px]"
            title={labels.quranAudioSkipped}
          >
            <VolumeX size={13} className="shrink-0" />
            <span>{labels.quranAudioSkipped}</span>
          </span>
        </div>

        {/* Quranic Verse in Amiri Quran / Noto Naskh Arabic, or reference-only card when text is not bundled */}
        {hasText ? (
          <div
            dir="rtl"
            lang="ar"
            data-quran-verse="true"
            style={{
              fontFamily: typography.quranFontFamily,
              fontSize: `${Math.round(typography.fontSizePx * 1.05)}px`,
              lineHeight: 2.1,
              color: themeTokens.textPrimary,
            }}
            className="text-center space-y-2 py-1 select-text"
          >
            {lines.map((line, lIdx) => (
              <p key={lIdx} className="m-0">
                ﴿ {line} ﴾
              </p>
            ))}
          </div>
        ) : (
          <div
            dir="rtl"
            lang="ar"
            data-testid={`story-quran-placeholder-${blockIndex}`}
            className="text-center space-y-2 py-1.5"
          >
            {refLabel && (
              <p
                style={{
                  color: themeTokens.accent,
                  fontFamily: typography.quranFontFamily,
                }}
                className="m-0 text-base font-bold tracking-wide"
              >
                ﴿ {refLabel} ﴾
              </p>
            )}
            <p
              style={{
                color: themeTokens.textSecondary,
                fontFamily: typography.fontFamily,
              }}
              className="m-0 text-xs font-medium"
            >
              يُضاف نص الآية من مصحف موثوق
            </p>
          </div>
        )}

        {/* Optional verified translation ONLY if already present in project JSON; otherwise neutral notice for non-Arabic */}
        {hasText &&
          (translationText.length > 0 ? (
            <p
              dir={textDir}
              lang={typography.contentLang}
              style={{
                color: themeTokens.textSecondary,
                borderColor: themeTokens.borderSubtle,
              }}
              className="pt-2.5 border-t text-sm leading-relaxed text-start"
            >
              {translationText}
            </p>
          ) : (
            typography.contentLang !== 'ar' && (
              <p
                dir={textDir}
                lang={typography.contentLang}
                data-testid={`story-quran-no-translation-${blockIndex}`}
                style={{
                  color: themeTokens.textSecondary,
                  borderColor: themeTokens.borderSubtle,
                }}
                className="pt-2.5 border-t text-xs text-center m-0"
              >
                {labels.quranTranslationNotIncluded || 'Translation not included'}
              </p>
            )
          ))}

        {/* Source attribution (surah:ayah) below */}
        {block.source && (
          <footer
            dir="rtl"
            lang="ar"
            style={{ color: themeTokens.textSecondary }}
            className="text-center text-xs font-medium pt-0.5"
          >
            — {block.source} —
          </footer>
        )}
      </blockquote>
    );
  }

  if (block.type === 'verse') {
    if (!isRenderableVerseBlock(block)) {
      return null;
    }
    const baits = splitVerseHemistichs(block.lines || []);
    const versePx = Math.max(14, Math.round(typography.fontSizePx * 0.92));
    const attributionText = block.attribution?.ar?.trim() || '';

    return (
      <blockquote
        ref={(el) => blockRef?.(el)}
        data-block-index={blockIndex}
        data-testid={`story-verse-${blockIndex}`}
        data-active-tts={isActiveTts ? 'true' : 'false'}
        aria-label={labels.verseLabel}
        {...longPressHandlers}
        style={{
          backgroundColor: isActiveTts ? themeTokens.ttsActiveBg : themeTokens.verseBg,
          borderColor: isActiveTts ? themeTokens.ttsActiveBorder : themeTokens.borderSubtle,
          color: themeTokens.textPrimary,
          fontFamily: typography.verseFontFamily,
          fontSize: `${versePx}px`,
          lineHeight: typography.contentLang === 'ar' ? 1.95 : 1.85,
        }}
        className="relative my-5 rounded-2xl border px-6 py-4 transition-colors select-text"
      >
        {/* Delicate symmetrical side ornaments */}
        <span
          aria-hidden="true"
          style={{ backgroundColor: themeTokens.verseOrnament }}
          className="absolute top-3.5 bottom-3.5 inset-s-2.5 w-px rounded-full"
        />
        <span
          aria-hidden="true"
          style={{ backgroundColor: themeTokens.verseOrnament }}
          className="absolute top-3.5 bottom-3.5 inset-e-2.5 w-px rounded-full"
        />

        <div className="space-y-2.5 text-center">
          {baits.map((bait, bIdx) => {
            const firstText =
              typography.contentLang === 'th' ? segmentThaiText(bait.first) : bait.first;
            const secondText =
              bait.second && typography.contentLang === 'th'
                ? segmentThaiText(bait.second)
                : bait.second;

            return secondText ? (
              <div
                key={bIdx}
                className="flex flex-col min-[400px]:flex-row min-[400px]:items-baseline min-[400px]:justify-center min-[400px]:gap-7 gap-0.5"
              >
                <span className="inline-block">{firstText}</span>
                <span className="inline-block">{secondText}</span>
              </div>
            ) : (
              <p key={bIdx} className="m-0">
                {firstText}
              </p>
            );
          })}
        </div>

        {attributionText && (
          <footer
            dir="rtl"
            lang="ar"
            data-testid={`story-verse-attribution-${blockIndex}`}
            style={{ color: themeTokens.textSecondary }}
            className="mt-3 text-center text-[11px] font-medium"
          >
            ينسب إلى: {attributionText}
            {block.source ? ` — ${block.source}` : ''}
          </footer>
        )}

        {Array.isArray(block.originalLines) &&
          block.originalLines.length > 0 &&
          typography.contentLang !== 'ar' && (
            <div
              className="pt-3 mt-3 border-t text-center space-y-2"
              style={{ borderColor: themeTokens.borderSubtle }}
            >
              <button
                type="button"
                data-testid={`story-verse-original-toggle-${blockIndex}`}
                aria-expanded={showOriginalVerse}
                onClick={(e) => {
                  e.stopPropagation();
                  setShowOriginalVerse((prev) => !prev);
                }}
                style={{ color: themeTokens.accent }}
                className="min-h-[44px] px-3 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-85"
              >
                <span>
                  {showOriginalVerse
                    ? labels.hideOriginalArabicVerse || 'Hide original Arabic'
                    : labels.showOriginalArabicVerse || 'Show original Arabic verse'}
                </span>
                <ChevronDown
                  size={14}
                  className={`shrink-0 transition-transform duration-150 ${showOriginalVerse ? 'rotate-180' : ''}`}
                />
              </button>

              {showOriginalVerse && (
                <div
                  dir="rtl"
                  lang="ar"
                  data-testid={`story-verse-original-lines-${blockIndex}`}
                  style={{
                    color: themeTokens.textSecondary,
                    fontFamily: typography.fontFamily,
                  }}
                  className="space-y-1.5 pt-1 text-base leading-relaxed"
                >
                  {block.originalLines.map((origLine, oIdx) => (
                    <p key={oIdx} className="m-0">
                      {origLine}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}

      </blockquote>
    );
  }

  if (block.type === 'wisdom') {
    const rawWisdom = (block.text ?? '').trim();
    const displayWisdom =
      typography.contentLang === 'th' ? segmentThaiText(rawWisdom) : rawWisdom;
    const labelText = block.label?.trim() || 'حكمة متخيَّلة';
    return (
      <blockquote
        ref={(el) => blockRef?.(el)}
        data-block-index={blockIndex}
        data-block-type="wisdom"
        data-testid={`story-wisdom-block-${blockIndex}`}
        data-active-tts={isActiveTts ? 'true' : 'false'}
        dir={textDir}
        lang={typography.contentLang}
        {...longPressHandlers}
        style={{
          backgroundColor: isActiveTts ? themeTokens.ttsActiveBg : 'transparent',
          color: themeTokens.textPrimary,
          fontFamily: typography.verseFontFamily,
        }}
        className="flow-wisdom-quote select-text rounded-sm transition-colors"
      >
        <span
          style={{ color: '#9f7222' }}
          className="block text-[11px] font-bold mb-1 tracking-wide opacity-90"
        >
          {labelText}
        </span>
        <p
          style={{
            fontSize: `${Math.max(15, Math.round(typography.fontSizePx * 0.98))}px`,
            lineHeight: 1.95,
          }}
          className="m-0 whitespace-pre-line"
        >
          «{displayWisdom}»
        </p>
      </blockquote>
    );
  }

  if (block.type === 'note') {
    const rawNote = block.text ?? '';
    const displayNote =
      typography.contentLang === 'th' ? segmentThaiText(rawNote) : rawNote;

    return (
      <aside
        ref={(el) => blockRef?.(el)}
        data-block-index={blockIndex}
        data-testid={`story-note-block-${blockIndex}`}
        data-active-tts={isActiveTts ? 'true' : 'false'}
        role="note"
        dir={textDir}
        lang={typography.contentLang}
        {...longPressHandlers}
        style={{
          backgroundColor: isActiveTts ? themeTokens.ttsActiveBg : 'transparent',
          color: themeTokens.textSecondary,
          fontFamily: typography.fontFamily,
        }}
        className="flow-footnote select-text transition-colors text-start"
      >
        <p className="m-0 whitespace-pre-line">
          {displayNote}
        </p>
      </aside>
    );
  }

  // Paragraph { type: 'p' } — preserve inline [QURAN ...] as a quiet marker chip without fabricating verse text
  const rawParagraph = block.text ?? '';
  const displayParagraph =
    typography.contentLang === 'th' ? segmentThaiText(rawParagraph) : rawParagraph;

  const renderParagraphNodes = (text: string): React.ReactNode => {
    if (!text.includes('[QURAN') && !text.includes('[NOTE]')) {
      return text;
    }
    const parts = text.split(/(\[QURAN[^\]]*\]|\[NOTE\])/gi);
    return parts.map((segment, idx) => {
      if (/^\[QURAN\s+([^\]]+)\]$/i.test(segment)) {
        const refMatch = segment.replace(/^\[QURAN\s+|\]$/gi, '').trim();
        return (
          <span
            key={idx}
            data-quran-inline-ref={refMatch}
            title="يُضاف نص الآية من مصحف موثوق"
            style={{
              color: themeTokens.accent,
              backgroundColor: themeTokens.noteBg,
              borderColor: themeTokens.noteBorder,
            }}
            className="inline-flex items-center px-1.5 py-0.5 mx-1 rounded border text-[0.78em] font-semibold align-baseline"
          >
            ﴿ {refMatch} ﴾
          </span>
        );
      }
      if (/^\[NOTE\]$/i.test(segment)) {
        return (
          <span
            key={idx}
            style={{ color: themeTokens.textSecondary }}
            className="inline-block text-[0.78em] font-bold mx-1 opacity-80"
          >
            ملاحظة:
          </span>
        );
      }
      return segment;
    });
  };

  const openingAttr = isFirstParagraph ? typography.openingStyle : undefined;
  const proseClass = isFirstParagraph ? 'prose-p prose-p-first' : 'prose-p';
  const defaultFontPx = READER_FONT_PX_BY_LANG[typography.contentLang].md;
  const defaultLineHeight = READER_LINE_HEIGHT_BY_LANG[typography.contentLang].relaxed;
  const customFontSize =
    typography.fontSizePx !== defaultFontPx ? `${typography.fontSizePx}px` : undefined;
  const customLineHeight =
    typography.lineHeight !== defaultLineHeight ? typography.lineHeight : undefined;

  if (inline) {
    const inlineClass = isActiveTts
      ? 'prose-inline-segment prose-inline-tts-active select-text'
      : 'prose-inline-segment select-text';

    return (
      <span
        ref={(el) => blockRef?.(el)}
        data-block-index={blockIndex}
        data-block-type="p"
        data-testid={`story-paragraph-${blockIndex}`}
        data-active-tts={isActiveTts ? 'true' : 'false'}
        data-story-opening={openingAttr}
        dir={textDir}
        lang={typography.contentLang}
        {...longPressHandlers}
        style={{
          color: themeTokens.textPrimary,
          fontFamily: typography.fontFamily,
          ...(customFontSize ? { fontSize: customFontSize } : {}),
          ...(customLineHeight ? { lineHeight: customLineHeight } : {}),
          hyphens: typography.hyphens,
          WebkitHyphens: typography.hyphens,
          wordBreak: typography.wordBreak,
          lineBreak: typography.lineBreak,
        }}
        className={inlineClass}
      >
        {renderParagraphNodes(displayParagraph)}
      </span>
    );
  }

  return (
    <p
      ref={(el) => blockRef?.(el)}
      data-block-index={blockIndex}
      data-block-type="p"
      data-testid={`story-paragraph-${blockIndex}`}
      data-active-tts={isActiveTts ? 'true' : 'false'}
      data-story-opening={openingAttr}
      dir={textDir}
      lang={typography.contentLang}
      {...longPressHandlers}
      style={{
        backgroundColor: isActiveTts ? themeTokens.ttsActiveBg : 'transparent',
        borderRadius: isActiveTts ? '4px' : undefined,
        color: themeTokens.textPrimary,
        fontFamily: typography.fontFamily,
        ...(customFontSize ? { fontSize: customFontSize } : {}),
        ...(customLineHeight ? { lineHeight: customLineHeight } : {}),
        hyphens: typography.hyphens,
        WebkitHyphens: typography.hyphens,
        wordBreak: typography.wordBreak,
        lineBreak: typography.lineBreak,
      }}
      className={`${proseClass} select-text transition-colors`}
    >
      {renderParagraphNodes(displayParagraph)}
    </p>
  );
};

export default StoryBlockRenderer;
