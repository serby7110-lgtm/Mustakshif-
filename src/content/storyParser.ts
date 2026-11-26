/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pure parser and block utilities for structured modular stories.
 * Splits chapter text on blank lines into paragraph ({ type: 'p' }),
 * verse ({ type: 'verse', lines }), and scene break ({ type: 'break' }) blocks.
 */

export type StoryBlock =
  | { type: 'p'; text: string }
  | { type: 'verse'; lines: string[] }
  | { type: 'break' };

export interface StoryChapterContent {
  title: string;
  content: StoryBlock[];
}

export interface StoryChapterDescriptor {
  id: string;
  order: number;
  free: boolean;
  entityIds: string[];
}

export interface StoryMeta {
  id: string;
  category?: string;
  type: 'story' | 'myth' | 'cosmology' | 'folklore';
  culture: string;
  cultureKey?: string;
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

export interface StorySpeechQueue {
  queue: string[];
  queueToBlockIndex: number[];
  blockToQueueIndex: Record<number, number>;
}

/**
 * Build Web Speech API queue skipping scene breaks (`{ type: 'break' }`).
 * Maps queue positions to rendered block indices for active-paragraph highlight and progress tracking.
 */
export function buildStorySpeechQueue(
  blocks: StoryBlock[],
  chapterTitle?: string
): StorySpeechQueue {
  const queue: string[] = [];
  const queueToBlockIndex: number[] = [];
  const blockToQueueIndex: Record<number, number> = {};

  if (chapterTitle && chapterTitle.trim().length > 0) {
    queue.push(chapterTitle.trim());
    queueToBlockIndex.push(-1);
  }

  blocks.forEach((block, blockIndex) => {
    if (block.type === 'break') {
      return;
    }
    const text =
      block.type === 'verse'
        ? block.lines.map((l) => l.trim()).filter(Boolean).join(' — ')
        : block.text.trim();

    if (!text) return;

    const qIdx = queue.length;
    queue.push(text);
    queueToBlockIndex.push(blockIndex);
    blockToQueueIndex[blockIndex] = qIdx;
  });

  return { queue, queueToBlockIndex, blockToQueueIndex };
}
