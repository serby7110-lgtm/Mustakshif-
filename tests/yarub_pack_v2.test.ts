/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  mapPackToResolvedStory,
  mapPackToStoryMeta,
  validatePackV2,
  type StoryPack,
  type StoryPackBookContent,
} from '../src/content/storyPackLoader';
import { buildStorySpeechQueue } from '../src/content/storyParser';
import { buildChapterTtsPlan } from '../src/utils/geminiTtsUtils';
import imageHashesJson from '../src/content/entityImageHashes.json';

const PACKS_DIR = path.join(process.cwd(), 'public/content/packs');

function readJson<T>(filePath: string): T {
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
}

describe("Ya'rub ibn Qahtan Pack v2 (muk-pack-v2)", () => {
  const pack = readJson<StoryPack>(path.join(PACKS_DIR, 'yarub-ibn-qahtan.pack.json'));
  const booksByFile: Record<string, StoryPackBookContent | null> = {};
  for (const book of pack.books || []) {
    booksByFile[book.file] = readJson<StoryPackBookContent>(path.join(PACKS_DIR, book.file));
  }

  it('passes full Pack v2 validation across all 6 books and 48 chapters', () => {
    const rep = validatePackV2(pack, booksByFile, imageHashesJson as Record<string, string>);
    assert.equal(rep.manifestValid, true);
    assert.equal(rep.booksExpected, 6);
    assert.equal(rep.booksPresent, 6);
    assert.equal(rep.missingBooks.length, 0);
    assert.equal(rep.chaptersDeclared, 48);
    assert.equal(rep.chaptersLoaded, 48);
    assert.equal(rep.chaptersPending, 0);
    assert.equal(rep.wordsLoaded, 106467);
    assert.equal(rep.wordsDeclared, 106467);
    assert.equal(rep.wordsMatch, true);
    assert.equal(rep.imagePromptsDeclared, 177);
    assert.equal(rep.quranVerseTextFound, false);
    assert.equal(rep.prophetFaceCount, 0);
    assert.ok(rep.inlineQuranMarkers.length >= 1, 'Expected inline [QURAN 46:21] marker');
    assert.equal(
      rep.inlineQuranMarkers.some((m) => m.ref.includes('46:21')),
      true
    );
  });

  it('has zero duplicate entity IDs and zero unresolved entity refs in the updated manifest', () => {
    const rep = validatePackV2(pack, booksByFile, imageHashesJson as Record<string, string>);
    assert.equal(rep.entitiesDeclared, 55);
    assert.equal(rep.duplicateEntityIds.length, 0);
    assert.equal(rep.unresolvedEntityIds.length, 0);
  });

  it('strips inline [QURAN ...] and [NOTE] markers in TTS and speaks wisdom text without label', () => {
    const blocks = [
      { type: 'p' as const, text: 'وفي هذا الموضع ورد ذكر الآية [QURAN 46:21] عند أهل الأخبار.' },
      { type: 'wisdom' as const, label: 'حكمة متخيَّلة', text: 'من حفظ لسانه حفظ داره.' },
      { type: 'p' as const, text: '[NOTE] إشارة توثيقية موجزة.' },
    ];
    const sq = buildStorySpeechQueue(blocks, 'فصل تجريبي');
    const joined = sq.queue.join(' ');
    assert.equal(joined.includes('[QURAN'), false);
    assert.equal(joined.includes('46:21'), false);
    assert.equal(joined.includes('[NOTE]'), false);
    assert.equal(joined.includes('من حفظ لسانه حفظ داره.'), true);
    assert.equal(joined.includes('حكمة متخيَّلة'), false);

    const plan = buildChapterTtsPlan({ blocks, chapterTitle: 'فصل تجريبي' });
    const planText = plan.chunks.map((c) => c.rawText).join(' ');
    assert.equal(planText.includes('[QURAN'), false);
    assert.equal(planText.includes('[NOTE]'), false);
  });

  it('maps Pack v2 metadata and resolved story without crashing on string sources', () => {
    const meta = mapPackToStoryMeta(pack);
    assert.equal(meta.format, 'muk-pack-v2');
    assert.equal(meta.chapters.length, 48);
    assert.ok((meta.sources ?? '').length > 10, 'Expected non-empty sources string');
    const resolved = mapPackToResolvedStory(pack, 'ar');
    assert.equal(resolved.chapters.length, 48);
  });
});
