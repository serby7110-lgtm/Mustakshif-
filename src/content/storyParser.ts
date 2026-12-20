/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pure parser and block utilities for structured modular stories.
 * Splits chapter text on blank lines into paragraph ({ type: 'p' }),
 * verse ({ type: 'verse', lines }), and scene break ({ type: 'break' }) blocks.
 */

import {
  BREAK_PAUSE_MS,
  VERSE_LINE_PAUSE_MS,
  VERSE_RATE_MULTIPLIER,
  splitTextIntoSentenceChunks,
} from '../utils/ttsUtils';

export type StoryBlock =
  | { type: 'p'; text: string }
  | { type: 'note'; text: string; persistent?: boolean }
  | {
      type: 'verse';
      id?: string;
      lines: string[];
      originalLines?: string[];
      attribution?: { ar: string; en?: string; id?: string; th?: string };
      sourceHint?: { ar: string; en?: string; id?: string; th?: string };
      summary?: { ar: string; en?: string; id?: string; th?: string };
      source?: string;
      verified?: boolean;
      textFromSource?: boolean;
    }
  | {
      type: 'quran';
      lines: string[];
      source?: string;
      translation?: string;
      ref?: string;
      textFromSource?: boolean;
    }
  | { type: 'break' }
  | { type: 'wisdom'; text: string; label?: string };

export type StoryPartId = string;
export type StoryPartType = 'literary' | 'reports' | 'context';

export interface StoryChapterPartDescriptor {
  id: StoryPartId;
  type: StoryPartType;
  disclaimerAuto?: boolean;
  title: Record<'ar' | 'en' | 'id' | 'th', string>;
}

export interface StoryChapterPartContent {
  title: string;
  content: StoryBlock[];
}

export interface StoryChapterMapPoint {
  name: { ar: string; en?: string; id?: string; th?: string };
  lat: number;
  lng: number;
  approximate?: boolean;
}

export interface StoryChapterContent {
  title: string;
  content?: StoryBlock[];
  parts?: Partial<Record<StoryPartId, StoryChapterPartContent>>;
}

export interface StoryChapterDescriptor {
  id: string;
  order: number;
  free: boolean;
  status?: 'written' | 'pending';
  book?: number;
  bookTitle?: { ar: string; en?: string; id?: string; th?: string };
  words?: number;
  placeImageIds?: string[];
  entityIds: string[];
  parts?: StoryChapterPartDescriptor[];
  mapPoints?: StoryChapterMapPoint[];
}

export interface StoryChapterIllustration {
  src: string;
  aspect?: '16:9' | '3:4';
  afterBlock?: number;
  partId?: StoryPartId;
  caption?: Partial<Record<'ar' | 'en' | 'id' | 'th', string>>;
}

export interface StoryDisplayConfig {
  mode?: 'flow' | 'standard';
  partRibbons?: boolean;
  pinnedEntity?: string;
  heroPortrait?: string;
  showHeroInLibrary?: boolean;
  showHeroInReader?: boolean;
}

export interface StoryMeta {
  id: string;
  packId?: string;
  format?: string;
  display?: StoryDisplayConfig;
  books?: Array<{ n: number; title: { ar: string; en?: string; id?: string; th?: string }; file: string }>;
  category?: string;
  type: 'story' | 'myth' | 'cosmology' | 'folklore';
  culture: string;
  cultureKey?: string;
  region?: string;
  period?: string;
  origin: {
    name?: string;
    lat: number;
    lng: number;
  };
  tags: string[];
  titles: Record<'ar' | 'en' | 'id' | 'th', string>;
  isPremium?: boolean;
  isHistorical?: boolean;
  requiredSubscription?: string;
  entryType?: string;
  targetWords?: number;
  evidenceLabels?: string[];
  sources?: string;
  notice?: Partial<Record<'ar' | 'en' | 'id' | 'th', string>>;
  noticePersistent?: boolean;
  chapterImages?: Record<string, string>;
  chapterIllustrations?: Record<string, StoryChapterIllustration[]>;
  chapters: StoryChapterDescriptor[];
}

export interface StoryLanguageFile {
  id: string;
  language: 'ar' | 'en' | 'id' | 'th';
  chapters: Record<string, StoryChapterContent>;
}

/**
 * Parse raw chapter prose with `> ` verse lines and `---` scene breaks
 * separated by blank lines into structured StoryBlock[] records.
 */
export function parseStoryChapterMarkdown(raw: string): StoryBlock[] {
  if (!raw || typeof raw !== 'string') return [];

  const normalized = raw.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const rawChunks = normalized.split(/\n\s*\n+/);
  const blocks: StoryBlock[] = [];

  for (const chunk of rawChunks) {
    const lines = chunk
      .split('\n')
      .map((line) => line.replace(/\s+$/g, ''))
      .filter((line) => line.trim().length > 0);

    if (lines.length === 0) continue;

    if (lines.length === 1 && lines[0].trim() === '---') {
      blocks.push({ type: 'break' });
      continue;
    }

    // Support both pure verse stanzas and mixed lines safely
    let currentVerse: string[] = [];
    let currentParagraph: string[] = [];

    const flushVerse = () => {
      if (currentVerse.length > 0) {
        blocks.push({ type: 'verse', lines: currentVerse });
        currentVerse = [];
      }
    };

    const flushParagraph = () => {
      if (currentParagraph.length > 0) {
        blocks.push({ type: 'p', text: currentParagraph.join('\n') });
        currentParagraph = [];
      }
    };

    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed === '---') {
        flushVerse();
        flushParagraph();
        blocks.push({ type: 'break' });
      } else if (trimmed.startsWith('> ')) {
        flushParagraph();
        currentVerse.push(trimmed.slice(2).trim());
      } else if (trimmed === '>') {
        flushParagraph();
      } else {
        flushVerse();
        currentParagraph.push(line.trim());
      }
    }

    flushVerse();
    flushParagraph();
  }

  return blocks;
}

export interface StorySpeechQueueItem {
  text: string;
  blockIndex: number;
  kind: 'title' | 'p' | 'verse' | 'note' | 'break' | 'chapter-pause';
  rateMultiplier: number;
  pauseAfterMs: number;
  isSilentPause: boolean;
}

export interface StorySpeechQueue {
  queue: string[];
  items: StorySpeechQueueItem[];
  queueToBlockIndex: number[];
  blockToQueueIndex: Record<number, number>;
  skippedQuranBlockIndices: number[];
}

/**
 * Build Web Speech API queue:
 * - Skips all `{ type: 'quran' }` blocks completely (never spoken aloud)
 * - Emits a short pause at every `{ type: 'break' }`
 * - Emits verse lines slowly line-by-line with short pauses
 * - Splits paragraphs into sentence-aligned chunks <= 200 chars sharing `blockIndex`
 */
/** Returns true when a verse block has non-empty lines and is verified (or is a legacy inline verse without slot metadata). */
export function isRenderableVerseBlock(block: Extract<StoryBlock, { type: 'verse' }>): boolean {
  const cleanLines = Array.isArray(block.lines)
    ? block.lines.filter((l) => typeof l === 'string' && l.trim().length > 0)
    : [];
  if (cleanLines.length === 0) return false;
  if (block.id !== undefined || block.verified === false) {
    return block.verified === true;
  }
  return true;
}

export function buildStorySpeechQueue(
  blocks: StoryBlock[],
  chapterTitle?: string,
  options?: { includeNotes?: boolean; includeVerses?: boolean }
): StorySpeechQueue {
  const includeNotes = Boolean(options?.includeNotes);
  const includeVerses = options?.includeVerses !== false;
  const queue: string[] = [];
  const items: StorySpeechQueueItem[] = [];
  const queueToBlockIndex: number[] = [];
  const blockToQueueIndex: Record<number, number> = {};
  const skippedQuranBlockIndices: number[] = [];

  const pushItem = (item: StorySpeechQueueItem) => {
    const idx = items.length;
    items.push(item);
    queue.push(item.text);
    queueToBlockIndex.push(item.blockIndex);
    if (item.blockIndex >= 0 && blockToQueueIndex[item.blockIndex] === undefined && !item.isSilentPause) {
      blockToQueueIndex[item.blockIndex] = idx;
    }
  };

  if (chapterTitle && chapterTitle.trim().length > 0) {
    const titleChunks = splitTextIntoSentenceChunks(chapterTitle.trim());
    for (const chunk of titleChunks) {
      pushItem({
        text: chunk,
        blockIndex: -1,
        kind: 'title',
        rateMultiplier: 1,
        pauseAfterMs: 320,
        isSilentPause: false,
      });
    }
  }

  blocks.forEach((block, blockIndex) => {
    if (block.type === 'quran') {
      skippedQuranBlockIndices.push(blockIndex);
      return;
    }

    if (block.type === 'note' && !includeNotes) {
      return;
    }

    if (block.type === 'break') {
      pushItem({
        text: '',
        blockIndex: -1,
        kind: 'break',
        rateMultiplier: 1,
        pauseAfterMs: BREAK_PAUSE_MS,
        isSilentPause: true,
      });
      return;
    }

    if (block.type === 'verse') {
      if (!includeVerses || !isRenderableVerseBlock(block)) return;
      const cleanLines = block.lines.map((l) => l.trim()).filter(Boolean);
      cleanLines.forEach((line, lIdx) => {
        const lineChunks = splitTextIntoSentenceChunks(line);
        lineChunks.forEach((chunk, cIdx) => {
          const isLastOfLine = cIdx === lineChunks.length - 1;
          const isLastLine = lIdx === cleanLines.length - 1;
          pushItem({
            text: chunk,
            blockIndex,
            kind: 'verse',
            rateMultiplier: VERSE_RATE_MULTIPLIER,
            pauseAfterMs: isLastOfLine ? (isLastLine ? 380 : VERSE_LINE_PAUSE_MS) : 0,
            isSilentPause: false,
          });
        });
      });
      return;
    }

    const rawText = block.text ?? '';
    const cleanedForSpeech = rawText
      .replace(/\[QURAN[^\]]*\]/gi, ' ')
      .replace(/\[NOTE\]/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleanedForSpeech) return;

    const isNoteBlock = block.type === 'note';
    const isWisdomBlock = block.type === 'wisdom';
    if ((isNoteBlock || isWisdomBlock) && items.length > 0 && !items[items.length - 1]?.isSilentPause) {
      pushItem({
        text: '',
        blockIndex: -1,
        kind: 'break',
        rateMultiplier: 1,
        pauseAfterMs: isWisdomBlock ? 380 : 450,
        isSilentPause: true,
      });
    }

    const chunks = splitTextIntoSentenceChunks(cleanedForSpeech);
    chunks.forEach((chunk, cIdx) => {
      const isLastChunk = cIdx === chunks.length - 1;
      pushItem({
        text: chunk,
        blockIndex,
        kind: isNoteBlock ? 'note' : 'p',
        rateMultiplier: isWisdomBlock ? 0.94 : 1,
        pauseAfterMs: isLastChunk ? (isWisdomBlock ? 380 : isNoteBlock ? 260 : 220) : 0,
        isSilentPause: false,
      });
    });
  });

  return { queue, items, queueToBlockIndex, blockToQueueIndex, skippedQuranBlockIndices };
}

export interface ResolvedChapterIllustrations {
  top: StoryChapterIllustration[];
  byAfterBlock: Map<number, StoryChapterIllustration[]>;
  all: StoryChapterIllustration[];
}

export function resolveChapterIllustrations(
  meta: Pick<StoryMeta, 'chapterImages' | 'chapterIllustrations'> | null | undefined,
  chapterId?: string | null,
  fallbackCaption?: string,
  partId?: StoryPartId | null
): ResolvedChapterIllustrations {
  const top: StoryChapterIllustration[] = [];
  const byAfterBlock = new Map<number, StoryChapterIllustration[]>();
  const all: StoryChapterIllustration[] = [];

  if (!meta || !chapterId) {
    return { top, byAfterBlock, all };
  }

  const richList = meta.chapterIllustrations?.[chapterId];
  if (Array.isArray(richList) && richList.length > 0) {
    for (const item of richList) {
      if (!item || typeof item.src !== 'string' || !item.src.trim()) continue;
      if (item.partId && partId && item.partId !== partId) continue;
      const normalized: StoryChapterIllustration = {
        src: item.src.trim(),
        aspect: item.aspect === '16:9' ? '16:9' : '3:4',
        afterBlock: typeof item.afterBlock === 'number' ? item.afterBlock : -1,
        partId: item.partId,
        caption: item.caption,
      };
      all.push(normalized);
      if (normalized.afterBlock !== undefined && normalized.afterBlock >= 0) {
        const bucket = byAfterBlock.get(normalized.afterBlock) ?? [];
        bucket.push(normalized);
        byAfterBlock.set(normalized.afterBlock, bucket);
      } else {
        top.push(normalized);
      }
    }
    return { top, byAfterBlock, all };
  }

  const legacySrc = meta.chapterImages?.[chapterId];
  if (typeof legacySrc === 'string' && legacySrc.trim()) {
    const legacyItem: StoryChapterIllustration = {
      src: legacySrc.trim(),
      aspect: '3:4',
      afterBlock: -1,
      caption: fallbackCaption ? { ar: fallbackCaption, en: fallbackCaption } : undefined,
    };
    top.push(legacyItem);
    all.push(legacyItem);
  }

  return { top, byAfterBlock, all };
}
