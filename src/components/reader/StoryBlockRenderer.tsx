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
import { Bookmark, ChevronDown, Info, VolumeX } from 'lucide-react';
import type { StoryBlock } from '../../content/storyParser';
import {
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
  defaultNoteExpanded = false,
  blockRef,
  longPressHandlers = {},
  onQuickSaveSpot,
  labels,
}) => {
  const [noteExpanded, setNoteExpanded] = useState<boolean>(defaultNoteExpanded);
  const [showOriginalVerse, setShowOriginalVerse] = useState<boolean>(false);

  if (block.type === 'break') {
    return (
      <div
        data-testid={`story-break-${blockIndex}`}
        className="flex items-center justify-center my-6 gap-3 py-1 select-none"
        aria-hidden="true"
      >
        <div
          style={{
            background: `linear-gradient(to left, transparent, ${themeTokens.verseOrnament}, transparent)`,
          }}
          className="h-px flex-1 max-w-[84px]"
        />
        <span
          style={{ color: themeTokens.accent }}
          className="text-xs tracking-[0.35em] opacity-80 leading-none"
        >
          ✦ ❖ ✦
        </span>
        <div
          style={{
            background: `linear-gradient(to right, transparent, ${themeTokens.verseOrnament}, transparent)`,
          }}
          className="h-px flex-1 max-w-[84px]"
        />
      </div>
    );
  }

  if (block.type === 'quran') {
    const translationText = typeof block.translation === 'string' ? block.translation.trim() : '';
    const lines = Array.isArray(block.lines) ? block.lines : [];

    return (
      <blockquote
        ref={(el) => blockRef?.(el)}
        data-block-index={blockIndex}
        data-testid={`story-quran-block-${blockIndex}`}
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

        {/* Quranic Verse in Amiri Quran / Noto Naskh Arabic */}
        <div
          dir="rtl"
          lang="ar"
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

        {/* Optional verified translation ONLY if already present in project JSON; otherwise neutral notice for non-Arabic */}
        {translationText.length > 0 ? (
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
        )}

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
    const baits = splitVerseHemistichs(block.lines || []);
    const versePx = Math.max(14, Math.round(typography.fontSizePx * 0.92));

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
          lineHeight: typography.contentLang === 'ar' ? 1.95 : 1.7,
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
                    fontFamily: "'Noto Naskh Arabic', 'Amiri', serif",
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

        {isSavedSpot && (
          <div className="pt-2 flex justify-end">
            <button
              type="button"
              data-testid={`story-bookmark-block-${blockIndex}`}
              onClick={(e) => {
                e.stopPropagation();
                onQuickSaveSpot?.(blockIndex);
              }}
              style={{ color: themeTokens.accent }}
              className="inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer"
              aria-label={labels.savedSpot}
            >
              <Bookmark size={12} className="fill-current" />
              <span>#{blockIndex + 1}</span>
            </button>
          </div>
        )}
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
        aria-label={labels.noteToggle}
        {...longPressHandlers}
        style={{
          backgroundColor: isActiveTts ? themeTokens.ttsActiveBg : themeTokens.noteBg,
          borderColor: isActiveTts ? themeTokens.ttsActiveBorder : themeTokens.noteBorder,
          color: themeTokens.textPrimary,
        }}
        className="my-4 rounded-2xl border overflow-hidden transition-colors"
      >
        <button
          type="button"
          data-testid={`story-note-toggle-${blockIndex}`}
          aria-expanded={noteExpanded}
          onClick={(e) => {
            e.stopPropagation();
            setNoteExpanded((prev) => !prev);
          }}
          style={{ color: themeTokens.accent }}
          className="w-full min-h-[44px] px-4 py-2.5 flex items-center justify-between gap-2 text-start cursor-pointer hover:opacity-90"
        >
          <span className="inline-flex items-center gap-2 text-[13px] font-semibold">
            <Info size={16} className="shrink-0" />
            <span>{labels.noteToggle}</span>
          </span>
          <ChevronDown
            size={16}
            className={`shrink-0 transition-transform duration-150 ${noteExpanded ? 'rotate-180' : ''}`}
          />
        </button>

        {noteExpanded && (
          <div
            role="region"
            style={{
              borderColor: themeTokens.borderSubtle,
              color: themeTokens.textPrimary,
            }}
            className="px-4 pb-3.5 pt-2.5 border-t text-start select-text"
          >
            <p
              dir={textDir}
              lang={typography.contentLang}
              style={{
                fontFamily: typography.fontFamily,
                fontSize: `${Math.max(14, Math.round(typography.fontSizePx * 0.9))}px`,
                lineHeight: typography.lineHeight,
              }}
              className="m-0 whitespace-pre-line"
            >
              {displayNote}
            </p>
          </div>
        )}
      </aside>
    );
  }

  // Paragraph { type: 'p' }
  const rawParagraph = block.text ?? '';
  const displayParagraph =
    typography.contentLang === 'th' ? segmentThaiText(rawParagraph) : rawParagraph;
  const openingAttr = isFirstParagraph ? typography.openingStyle : undefined;

  return (
    <div
      ref={(el) => blockRef?.(el)}
      data-block-index={blockIndex}
      data-testid={`story-paragraph-${blockIndex}`}
      data-active-tts={isActiveTts ? 'true' : 'false'}
      data-story-opening={openingAttr}
      {...longPressHandlers}
      style={
        {
          backgroundColor: isActiveTts
            ? themeTokens.ttsActiveBg
            : isSavedSpot
            ? themeTokens.savedSpotBg
            : 'transparent',
          borderColor: isActiveTts
            ? themeTokens.ttsActiveBorder
            : isSavedSpot
            ? themeTokens.border
            : 'transparent',
          color: themeTokens.textPrimary,
          '--story-accent': themeTokens.accent,
        } as React.CSSProperties
      }
      className={`story-reader-paragraph rounded-xl px-2 py-1.5 border transition-colors select-text ${
        isActiveTts ? 'shadow-2xs' : ''
      }`}
    >
      <p
        dir={textDir}
        lang={typography.contentLang}
        style={{
          fontFamily: typography.fontFamily,
          fontSize: `${typography.fontSizePx}px`,
          lineHeight: typography.lineHeight,
          textAlign: typography.textAlign,
          hyphens: typography.hyphens,
          WebkitHyphens: typography.hyphens,
          wordBreak: typography.wordBreak,
          lineBreak: typography.lineBreak,
        }}
        className="story-reader-p-text m-0 whitespace-pre-line"
      >
        {displayParagraph}
      </p>

      {isSavedSpot && (
        <div className="mt-1 flex justify-end">
          <button
            type="button"
            data-testid={`story-bookmark-block-${blockIndex}`}
            onClick={(e) => {
              e.stopPropagation();
              onQuickSaveSpot?.(blockIndex);
            }}
            style={{ color: themeTokens.accent }}
            className="inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer"
            aria-label={labels.savedSpot}
          >
            <Bookmark size={12} className="fill-current" />
            <span>{labels.savedSpot}</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default StoryBlockRenderer;
