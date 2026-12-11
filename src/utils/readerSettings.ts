/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pure Story Reader typography, 3-theme palette tokens, Thai word-break
 * segmentation (Intl.Segmenter), Arabic hemistich splitting, and WCAG
 * contrast verification helpers.
 */

import type { AppLang } from '../i18n';
import type { StoryBlock } from '../content/storyParser';
import { FONT_SIZE_ORDER, type FontSize, normalizeFontSize } from './typography';

export type ReaderThemeId = 'light' | 'sepia' | 'dark';
export type ReaderLineHeightId = 'comfortable' | 'relaxed';
export type ReaderArabicFontId = 'naskh' | 'sans';

export interface ReaderSettings {
  fontSize: FontSize;
  lineHeight: ReaderLineHeightId;
  arabicFont: ReaderArabicFontId;
  theme: ReaderThemeId;
  keepScreenOn: boolean;
  disclaimerCollapsed: boolean;
  readNotesInTts: boolean;
}

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  fontSize: 'md',
  lineHeight: 'relaxed',
  arabicFont: 'naskh',
  theme: 'light',
  keepScreenOn: false,
  disclaimerCollapsed: false,
  readNotesInTts: false,
};

export interface ReaderThemeTokens {
  id: ReaderThemeId;
  bg: string;
  surface: string;
  card: string;
  quranBg: string;
  quranBorder: string;
  noteBg: string;
  noteBorder: string;
  verseBg: string;
  verseOrnament: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  accentTextOnFill: string;
  accentFill: string;
  border: string;
  borderSubtle: string;
  ttsActiveBg: string;
  ttsActiveBorder: string;
  savedSpotBg: string;
  chromeBg: string;
}

export const READER_THEMES: Record<ReaderThemeId, ReaderThemeTokens> = {
  light: {
    id: 'light',
    bg: '#FCFBF7',
    surface: '#F2F6F4',
    card: '#FFFFFF',
    quranBg: '#F3FAF7',
    quranBorder: 'rgba(14, 92, 77, 0.28)',
    noteBg: '#EEF5F2',
    noteBorder: 'rgba(14, 92, 77, 0.22)',
    verseBg: 'rgba(242, 246, 244, 0.55)',
    verseOrnament: 'rgba(14, 92, 77, 0.36)',
    textPrimary: '#162924',
    textSecondary: '#475D57',
    accent: '#0E5C4D',
    accentTextOnFill: '#0B463A',
    accentFill: '#7FD1AE',
    border: 'rgba(22, 41, 36, 0.16)',
    borderSubtle: 'rgba(22, 41, 36, 0.10)',
    ttsActiveBg: '#DCF5EA',
    ttsActiveBorder: '#0E5C4D',
    savedSpotBg: '#EDF4FC',
    chromeBg: 'rgba(252, 251, 247, 0.94)',
  },
  sepia: {
    id: 'sepia',
    bg: '#F5EDD9',
    surface: '#ECE0C6',
    card: '#F8F1E1',
    quranBg: '#EFE4CB',
    quranBorder: 'rgba(109, 73, 27, 0.30)',
    noteBg: '#EAE0C8',
    noteBorder: 'rgba(109, 73, 27, 0.24)',
    verseBg: 'rgba(236, 224, 198, 0.55)',
    verseOrnament: 'rgba(109, 73, 27, 0.40)',
    textPrimary: '#2F2316',
    textSecondary: '#5A4831',
    accent: '#6D491B',
    accentTextOnFill: '#2F2316',
    accentFill: '#D4B47D',
    border: 'rgba(74, 54, 29, 0.20)',
    borderSubtle: 'rgba(74, 54, 29, 0.13)',
    ttsActiveBg: '#E3D1AD',
    ttsActiveBorder: '#6D491B',
    savedSpotBg: '#E7D8BA',
    chromeBg: 'rgba(245, 237, 217, 0.94)',
  },
  dark: {
    id: 'dark',
    bg: '#151E1C',
    surface: '#1C2825',
    card: '#192320',
    quranBg: '#192A25',
    quranBorder: 'rgba(138, 216, 184, 0.28)',
    noteBg: '#1E2B28',
    noteBorder: 'rgba(138, 216, 184, 0.22)',
    verseBg: 'rgba(28, 40, 37, 0.55)',
    verseOrnament: 'rgba(138, 216, 184, 0.38)',
    textPrimary: '#DCE6E2',
    textSecondary: '#9DB4AC',
    accent: '#8AD8B8',
    accentTextOnFill: '#102620',
    accentFill: '#7FD1AE',
    border: 'rgba(162, 198, 185, 0.20)',
    borderSubtle: 'rgba(162, 198, 185, 0.12)',
    ttsActiveBg: 'rgba(127, 209, 174, 0.20)',
    ttsActiveBorder: '#8AD8B8',
    savedSpotBg: 'rgba(74, 144, 217, 0.16)',
    chromeBg: 'rgba(21, 30, 28, 0.94)',
  },
};

export const READER_FONT_PX_BY_LANG: Record<AppLang, Record<FontSize, number>> = {
  ar: { xs: 16, sm: 18, md: 20, lg: 23, xl: 26 },
  en: { xs: 15, sm: 16, md: 18, lg: 20, xl: 22 },
  id: { xs: 15, sm: 16, md: 18, lg: 20, xl: 22 },
  th: { xs: 16, sm: 17, md: 19, lg: 21, xl: 24 },
};

export const READER_LINE_HEIGHT_BY_LANG: Record<AppLang, Record<ReaderLineHeightId, number>> = {
  ar: { comfortable: 1.75, relaxed: 2.0 },
  en: { comfortable: 1.5, relaxed: 1.7 },
  id: { comfortable: 1.5, relaxed: 1.7 },
  th: { comfortable: 1.7, relaxed: 1.9 },
};

export interface ResolvedStoryReaderTypography {
  contentLang: AppLang;
  fontSizePx: number;
  lineHeight: number;
  fontFamily: string;
  quranFontFamily: string;
  verseFontFamily: string;
  headingFontFamily: string;
  textAlign: 'start';
  hyphens: 'auto' | 'none';
  wordBreak: 'normal';
  lineBreak: 'auto';
  openingStyle: 'drop-cap' | 'first-line' | 'none';
}

export function normalizeReaderTheme(raw: unknown, fallbackDark = false): ReaderThemeId {
  if (raw === 'light' || raw === 'sepia' || raw === 'dark') {
    return raw;
  }
  return fallbackDark ? 'dark' : 'light';
}

export function normalizeReaderLineHeight(raw: unknown): ReaderLineHeightId {
  if (raw === 'comfortable' || raw === 'relaxed') {
    return raw;
  }
  return 'relaxed';
}

export function normalizeReaderArabicFont(raw: unknown): ReaderArabicFontId {
  if (raw === 'naskh' || raw === 'sans') {
    return raw;
  }
  return 'naskh';
}

export function getStoryReaderTypography(
  contentLang: AppLang,
  fontSize: FontSize = 'md',
  lineHeight: ReaderLineHeightId = 'relaxed',
  arabicFont: ReaderArabicFontId = 'naskh'
): ResolvedStoryReaderTypography {
  const safeSize = normalizeFontSize(fontSize);
  const safeLineHeight = normalizeReaderLineHeight(lineHeight);
  const safeArFont = normalizeReaderArabicFont(arabicFont);
  const langKey: AppLang =
    contentLang === 'en' || contentLang === 'id' || contentLang === 'th' ? contentLang : 'ar';

  const fontSizePx = READER_FONT_PX_BY_LANG[langKey][safeSize];
  const resolvedLineHeight = READER_LINE_HEIGHT_BY_LANG[langKey][safeLineHeight];

  let fontFamily: string;
  if (langKey === 'ar') {
    fontFamily =
      safeArFont === 'sans'
        ? "'Cairo', 'Tajawal', 'Noto Sans Arabic', system-ui, sans-serif"
        : "'Noto Naskh Arabic', 'Amiri', 'Traditional Arabic', serif";
  } else if (langKey === 'th') {
    fontFamily = "'Noto Sans Thai', 'Plus Jakarta Sans', system-ui, sans-serif";
  } else {
    fontFamily = "'Merriweather', 'EB Garamond', Georgia, serif";
  }

  const headingFontFamily =
    langKey === 'ar'
      ? "'Aref Ruqaa', 'Amiri', serif"
      : langKey === 'th'
      ? "'Noto Sans Thai', system-ui, sans-serif"
      : "'EB Garamond', 'Merriweather', Georgia, serif";

  const openingStyle: ResolvedStoryReaderTypography['openingStyle'] =
    langKey === 'ar' ? 'first-line' : langKey === 'th' ? 'none' : 'drop-cap';

  return {
    contentLang: langKey,
    fontSizePx,
    lineHeight: resolvedLineHeight,
    fontFamily,
    quranFontFamily: "'Amiri Quran', 'Amiri', 'Noto Naskh Arabic', serif",
    verseFontFamily:
      langKey === 'ar'
        ? "'Amiri', 'Noto Naskh Arabic', serif"
        : langKey === 'th'
        ? "'Noto Sans Thai', serif"
        : "'EB Garamond', 'Merriweather', Georgia, serif",
    headingFontFamily,
    textAlign: 'start',
    hyphens: langKey === 'en' || langKey === 'id' ? 'auto' : 'none',
    wordBreak: 'normal',
    lineBreak: 'auto',
    openingStyle,
  };
}

/**
 * Uses Intl.Segmenter('th', { granularity: 'word' }) to insert soft break
 * opportunities (\u200B zero-width space) cleanly for Thai prose without
 * altering non-Thai text or throwing in older runtimes.
 */
export function segmentThaiText(text: string): string {
  if (!text || typeof text !== 'string') return '';
  if (!/[\u0E00-\u0E7F]/.test(text)) return text;

  try {
    const intlWithSegmenter = Intl as unknown as {
      Segmenter?: new (
        locales?: string | string[],
        options?: { granularity?: 'grapheme' | 'word' | 'sentence' }
      ) => {
        segment(input: string): Iterable<{ segment: string; isWordLike?: boolean }>;
      };
    };
    if (typeof intlWithSegmenter?.Segmenter !== 'function') {
      return text;
    }

    const segmenter = new intlWithSegmenter.Segmenter('th', { granularity: 'word' });
    const parts: string[] = [];
    for (const part of segmenter.segment(text)) {
      parts.push(part.segment);
    }
    if (parts.length <= 1) return text;

    let out = '';
    for (let i = 0; i < parts.length; i++) {
      const curr = parts[i];
      const prev = i > 0 ? parts[i - 1] : '';
      const currIsThaiWord = /^[\u0E00-\u0E7F]+$/.test(curr);
      const prevEndsThai = /[\u0E00-\u0E7F]$/.test(prev);
      if (
        i > 0 &&
        currIsThaiWord &&
        prevEndsThai &&
        !curr.startsWith('\u200B') &&
        !prev.endsWith('\u200B')
      ) {
        out += '\u200B';
      }
      out += curr;
    }
    return out;
  } catch {
    return text;
  }
}

export interface VerseBait {
  first: string;
  second?: string;
}

/**
 * Formats verse lines into centered two-hemistich couplets (صدر وعجز)
 * when lines contain an explicit separator or come in even hemistich pairs.
 */
export function splitVerseHemistichs(lines: string[]): VerseBait[] {
  if (!Array.isArray(lines) || lines.length === 0) return [];
  const cleaned = lines.map((l) => (typeof l === 'string' ? l.trim() : '')).filter(Boolean);
  if (cleaned.length === 0) return [];

  const explicitSeparator = /\s*(?:\*\*\*|\t|\u2014| {3,})\s*/;
  if (cleaned.some((l) => explicitSeparator.test(l))) {
    return cleaned.map((line) => {
      const split = line.split(explicitSeparator).map((s) => s.trim()).filter(Boolean);
      if (split.length >= 2) {
        return { first: split[0], second: split.slice(1).join(' ') };
      }
      return { first: line };
    });
  }

  const looksLikeHemistichPairs =
    cleaned.length >= 2 &&
    cleaned.length % 2 === 0 &&
    cleaned.every((line) => line.length <= 64);

  if (looksLikeHemistichPairs) {
    const baits: VerseBait[] = [];
    for (let i = 0; i < cleaned.length; i += 2) {
      baits.push({
        first: cleaned[i],
        second: cleaned[i + 1],
      });
    }
    return baits;
  }

  return cleaned.map((line) => ({ first: line }));
}

export function estimateChapterReadingMinutes(
  blocks: StoryBlock[],
  contentLang: AppLang = 'ar'
): number {
  if (!Array.isArray(blocks) || blocks.length === 0) return 1;
  let totalWords = 0;
  let totalThaiChars = 0;

  for (const block of blocks) {
    if (!block || block.type === 'break') continue;
    const text =
      block.type === 'verse' || block.type === 'quran'
        ? (block.lines || []).join(' ')
        : block.text || '';
    const trimmed = text.trim();
    if (!trimmed) continue;

    if (contentLang === 'th') {
      totalThaiChars += trimmed.replace(/\s+/g, '').length;
    } else {
      totalWords += trimmed.split(/\s+/).filter(Boolean).length;
    }
  }

  if (contentLang === 'th') {
    // ~750 Thai characters per minute comfortable reading speed
    return Math.max(1, Math.ceil(totalThaiChars / 750));
  }
  const wpm = contentLang === 'ar' ? 170 : 200;
  return Math.max(1, Math.ceil(totalWords / wpm));
}

export function clampChapterPercent(percent: number): number {
  if (!Number.isFinite(percent)) return 0;
  return Math.min(100, Math.max(0, Math.round(percent)));
}

export function parseHexColor(hex: string): [number, number, number] | null {
  const normalized = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) return null;
  const r = Number.parseInt(normalized.slice(0, 2), 16);
  const g = Number.parseInt(normalized.slice(2, 4), 16);
  const b = Number.parseInt(normalized.slice(4, 6), 16);
  return [r, g, b];
}

export function relativeLuminance([r, g, b]: [number, number, number]): number {
  const convert = (channel: number) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * convert(r) + 0.7152 * convert(g) + 0.0722 * convert(b);
}

export function computeContrastRatio(foregroundHex: string, backgroundHex: string): number {
  const fg = parseHexColor(foregroundHex);
  const bg = parseHexColor(backgroundHex);
  if (!fg || !bg) return 0;
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export { FONT_SIZE_ORDER };
