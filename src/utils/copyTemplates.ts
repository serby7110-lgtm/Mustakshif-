/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Plain-text clipboard formatters for Mustakshif stories, chapters, and Azama entries.
 * Strictly preserves RTL text, Arabic diacritics, ﴿﴾, and «» without normalization,
 * and ensures locked chapter content is never included in any copied payload.
 */

import type { StoryBlock } from '../content/storyParser';

export const COPY_SIGNATURE = 'من تطبيق مستكشف — موسوعة الأساطير العربية';
export const LOCKED_CHAPTERS_NOTICE = '[الفصول التالية متاحة للمشتركين]';
export const COPY_TOAST_STORY = 'تم نسخ القصة ✓';
export const COPY_TOAST_CHAPTER = 'تم نسخ الفصل ✓';
export const COPY_TOAST_ENTRY = 'تم نسخ المدخل ✓';
export const COPY_TOAST_ERROR = 'تعذّر النسخ';

export interface CopyableChapterInput {
  index: number;
  title: string;
  text: string;
  evidenceLabel?: string;
  isUnlocked: boolean;
  isFree?: boolean;
}

export type CopySourceInput =
  | string
  | {
      title?: string;
      author?: string;
      year?: string;
    };

export interface CopyStoryInput {
  title: string;
  evidenceLabel?: string;
  evidenceLabels?: string[];
  chapters: CopyableChapterInput[];
  isPremium: boolean;
  isUnlocked: boolean;
  sourceKind: 'azama' | 'myth' | 'deepStory' | 'longForm';
  azamaPage?: number;
  sources?: CopySourceInput[];
  fallbackSource?: string;
}

export interface CopyChapterInput {
  chapterIndex: number;
  title: string;
  text: string;
  evidenceLabel?: string;
}

export interface CopyAzamaEntryInput {
  title: string;
  quote: string;
  note: string;
  page: number | string;
}

export function countCopyWords(text: string): number {
  const trimmed = (text ?? '').trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function formatStoryBlocksPlainText(blocks: StoryBlock[]): string {
  if (!Array.isArray(blocks) || blocks.length === 0) return '';
  return blocks
    .map((block) => {
      if (!block) return '';
      if (block.type === 'break') return '---';
      if (block.type === 'quran') {
        const verse = Array.isArray(block.lines) ? block.lines.join('\n') : '';
        if (!verse) return '';
        const ref = block.source ? ` (${block.source})` : '';
        return `﴿${verse}﴾${ref}`;
      }
      if (block.type === 'verse') {
        return Array.isArray(block.lines) ? block.lines.join('\n') : '';
      }
      if (block.type === 'note') {
        const noteText = (block.text ?? '').trim();
        return noteText ? `اختلاف الروايات:\n${noteText}` : '';
      }
      if (block.type === 'wisdom') {
        const wText = (block.text ?? '').trim();
        const label = block.label?.trim() || 'حكمة متخيَّلة';
        return wText ? `«${wText}» — ${label}` : '';
      }
      return block.text ?? '';
    })
    .filter((segment) => segment.length > 0)
    .join('\n\n');
}

export function formatChapterHeadingLine(chapterIndex: number, title: string): string {
  const safeTitle = (title ?? '').trim();
  return `— الفصل ${chapterIndex + 1}: ${safeTitle} —`;
}

function stripOuterGuillemets(text: string): string {
  const trimmed = (text ?? '').trim();
  if (trimmed.startsWith('«') && trimmed.endsWith('»') && trimmed.length >= 2) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function formatAzamaSourceLine(page: number | string): string {
  return `المصدر: كتاب العظمة — مخطوط الأزهر ٩٤٠٢٣، صفحة ${page}`;
}

export function formatStorySourceLine(input: Pick<CopyStoryInput, 'sourceKind' | 'azamaPage' | 'sources' | 'evidenceLabels' | 'evidenceLabel' | 'fallbackSource'>): string {
  if (input.sourceKind === 'azama') {
    return formatAzamaSourceLine(input.azamaPage ?? '');
  }

  if (input.sourceKind === 'longForm') {
    const labels = (input.evidenceLabels ?? [])
      .map((l) => (l ?? '').trim())
      .filter(Boolean);
    if (labels.length > 0) {
      return `تصنيف الأدلة: ${Array.from(new Set(labels)).join('، ')}`;
    }
    const single = (input.evidenceLabel ?? '').trim();
    return single ? `تصنيف الأدلة: ${single}` : 'تصنيف الأدلة: عمل روائي وتاريخي موثّق';
  }

  const formattedSources = (input.sources ?? [])
    .map((src) => {
      if (typeof src === 'string') return src.trim();
      const title = (src?.title ?? '').trim();
      const author = (src?.author ?? '').trim();
      if (!title) return '';
      return author ? `${title} — ${author}` : title;
    })
    .filter(Boolean);

  if (formattedSources.length > 0) {
    return `المصدر: ${formattedSources.join('، ')}`;
  }

  const fallback = (input.fallbackSource ?? '').trim();
  if (fallback) {
    return fallback.startsWith('المصدر') ? fallback : `المصدر: ${fallback}`;
  }

  const labels = (input.evidenceLabels ?? [])
    .map((l) => (l ?? '').trim())
    .filter(Boolean);
  if (labels.length > 0) {
    return `المصدر: ${Array.from(new Set(labels)).join('، ')}`;
  }

  return 'المصدر: الموروث العربي الموثّق';
}

export function formatChapterCopyText(input: CopyChapterInput): string {
  const heading = formatChapterHeadingLine(input.chapterIndex, input.title);
  const body = (input.text ?? '').trim();
  const evidence = (input.evidenceLabel ?? '').trim() || 'تراث مروي';

  return [
    heading,
    '',
    body,
    '',
    `[${evidence}]`,
    '',
    COPY_SIGNATURE,
  ].join('\n');
}

export function formatStoryCopyText(input: CopyStoryInput): string {
  const safeTitle = (input.title ?? '').trim();
  const primaryEvidence =
    (input.evidenceLabel ?? '').trim() ||
    (input.evidenceLabels ?? []).map((l) => l.trim()).find(Boolean) ||
    'تراث مروي';

  const isLockedPreviewOnly = Boolean(input.isPremium && !input.isUnlocked);

  // Strict paywall isolation: when locked, ONLY free teaser chapters are eligible
  const eligibleChapters = (Array.isArray(input.chapters) ? input.chapters : []).filter((ch, idx) => {
    const hasText = typeof ch?.text === 'string' && ch.text.trim().length > 0;
    if (!hasText) return false;
    if (isLockedPreviewOnly) {
      return ch.isFree === true || idx === 0 || ch.index === 0;
    }
    return ch.isUnlocked;
  });

  const chaptersToInclude = isLockedPreviewOnly ? eligibleChapters.slice(0, 1) : eligibleChapters;

  const chapterBlocks = chaptersToInclude.map((ch) => {
    const heading = formatChapterHeadingLine(ch.index, ch.title);
    return `${heading}\n${ch.text.trim()}`;
  });

  const parts: string[] = [
    safeTitle,
    '',
    `[${primaryEvidence}]`,
    '',
  ];

  if (chapterBlocks.length > 0) {
    parts.push(chapterBlocks.join('\n\n'));
  }

  if (isLockedPreviewOnly) {
    parts.push('');
    parts.push(LOCKED_CHAPTERS_NOTICE);
  }

  const sourceLine = formatStorySourceLine(input);

  parts.push('');
  parts.push(sourceLine);
  parts.push('');
  parts.push(COPY_SIGNATURE);

  return parts.join('\n');
}

export function formatAzamaEntryCopyText(input: CopyAzamaEntryInput): string {
  const safeTitle = (input.title ?? '').trim();
  const safeQuote = stripOuterGuillemets(input.quote ?? '');
  const safeNote = (input.note ?? '').trim();

  const parts: string[] = [
    safeTitle,
    '',
    `«${safeQuote}»`,
  ];

  if (safeNote.length > 0) {
    parts.push('');
    parts.push(safeNote);
  }

  parts.push('');
  parts.push(formatAzamaSourceLine(input.page));
  parts.push('');
  parts.push(COPY_SIGNATURE);

  return parts.join('\n');
}
