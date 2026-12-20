/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  buildPackValidationReport,
  convertPackBlockToStoryBlock,
  countPackStats,
  getPackRouteData,
  mapPackToResolvedStory,
  type StoryPack,
  type StoryPackIndexEntry,
} from '../src/content/storyPackLoader';
import { registerPackEntities } from '../src/content/entityCatalog';
import { buildStorySpeechQueue } from '../src/content/storyParser';

const ROOT = process.cwd();
const PACKS_DIR = path.join(ROOT, 'public/content/packs');

function readJson<T>(filePath: string): T {
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
}

describe('Story Pack Loader & 3 Imported Packs', () => {
  const index = readJson<StoryPackIndexEntry[]>(path.join(PACKS_DIR, 'index.json'));

  it('lists all four story packs (3 v1 + yarub-ibn-qahtan v2) in public/content/packs/index.json', () => {
    assert.deepEqual(
      index.map((e) => e.id).sort(),
      ['ibn-battuta-rihla', 'kulayb-wail', 'tubba-al-yamani', 'yarub-ibn-qahtan']
    );
  });

  it('validates exact chapters, words, blocks, mapPoints, and Quran blocks for every v1 pack', () => {
    const expected: Record<
      string,
      { chapters: number; words: number; blocks: number; mapPoints: number; quranRefs: string[] }
    > = {
      'ibn-battuta-rihla': { chapters: 13, words: 24213, blocks: 335, mapPoints: 78, quranRefs: [] },
      'kulayb-wail': { chapters: 6, words: 2786, blocks: 102, mapPoints: 1, quranRefs: [] },
      'tubba-al-yamani': {
        chapters: 8,
        words: 9429,
        blocks: 142,
        mapPoints: 14,
        quranRefs: ['44:37', '50:14'],
      },
    };

    for (const entry of index) {
      const pack = readJson<StoryPack>(path.join(PACKS_DIR, entry.file));
      assert.equal(pack.id, entry.id);

      if (entry.format === 'muk-pack-v2' || pack.format === 'muk-pack-v2') {
        assert.equal(pack.format, 'muk-pack-v2');
        assert.equal(pack.chapters.length, 48);
        continue;
      }

      assert.equal(pack.packVersion, 1, `${entry.id} packVersion must be 1`);
      const counted = countPackStats(pack);
      const exp = expected[entry.id];
      assert.equal(counted.chapters, exp.chapters, `${entry.id} chapters`);
      assert.equal(counted.words, exp.words, `${entry.id} words`);
      assert.equal(counted.blocks, exp.blocks, `${entry.id} blocks`);
      assert.equal(counted.mapPoints, exp.mapPoints, `${entry.id} mapPoints`);
      assert.deepEqual(
        counted.quranBlocks.map((q) => q.ref),
        exp.quranRefs,
        `${entry.id} quran refs`
      );

      // Ensure stats match declared pack.stats with zero mismatch
      const merge = registerPackEntities(pack.entities || []);
      const report = buildPackValidationReport(pack, merge);
      assert.equal(report.hasMismatch, false, `${entry.id} should not mismatch declared stats`);
    }
  });

  it('keeps tubba-al-yamani Quran blocks ref-only and skips them in TTS speech queue', () => {
    const pack = readJson<StoryPack>(path.join(PACKS_DIR, 'tubba-al-yamani.pack.json'));
    const resolved = mapPackToResolvedStory(pack, 'ar');
    const quranBlocks = resolved.chapters
      .flatMap((ch) => ch.parts?.flatMap((p) => p.content) ?? ch.content)
      .filter((b) => b.type === 'quran');

    assert.equal(quranBlocks.length, 2);
    assert.deepEqual(
      quranBlocks.map((b) => b.ref),
      ['44:37', '50:14']
    );
    for (const qb of quranBlocks) {
      assert.equal(qb.lines.length, 0, 'must not fabricate Quran verse text');
    }

    const chapterWithQuran = resolved.chapters.find((ch) =>
      ch.content.some((b) => b.type === 'quran')
    );
    assert.ok(chapterWithQuran);
    const queue = buildStorySpeechQueue(chapterWithQuran.content, chapterWithQuran.title, {
      includeNotes: false,
    });
    assert.ok(queue.skippedQuranBlockIndices.length > 0);
  });

  it('maps kulayb-wail with emotional+sira parts, disclaimerAuto on literary part, and legacy webp art', () => {
    const pack = readJson<StoryPack>(path.join(PACKS_DIR, 'kulayb-wail.pack.json'));
    const resolved = mapPackToResolvedStory(pack, 'ar');
    assert.deepEqual(
      resolved.chapters.map((c) => c.descriptor.id),
      ['kulayb-1', 'kulayb-2', 'kulayb-3', 'kulayb-muhalhil', 'kulayb-4', 'kulayb-5']
    );
    for (const ch of resolved.chapters) {
      assert.ok((ch.parts?.length ?? 0) >= 2, `${ch.descriptor.id} should have multiple parts`);
      const literary = ch.parts?.find((p) => p.type === 'literary');
      if (literary) {
        assert.equal(literary.disclaimerAuto, true);
      }
    }
    assert.ok(resolved.meta.chapterIllustrations?.['kulayb-1']?.length);
  });

  it('produces ordered route points and converts empty quran blocks safely', () => {
    const battuta = readJson<StoryPack>(path.join(PACKS_DIR, 'ibn-battuta-rihla.pack.json'));
    const route = getPackRouteData(battuta);
    assert.equal(route.points.length, 78);

    const converted = convertPackBlockToStoryBlock({ type: 'quran', ref: '44:37', text: null });
    assert.equal(converted.type, 'quran');
    if (converted.type === 'quran') {
      assert.equal(converted.ref, '44:37');
      assert.deepEqual(converted.lines, []);
    }
  });

  it('merges pronunciation.ar entries and resolves pack stories through catalog/seed aliases', async () => {
    const { applyPackRuntimeIntegrations } = await import('../src/content/storyPackLoader');
    const { getActivePronunciationDict } = await import('../src/utils/ttsUtils');
    const { isModularStoryId } = await import('../src/content/storyLoader');
    const { getEntryById } = await import('../src/data/seed');

    const tubba = readJson<StoryPack>(path.join(PACKS_DIR, 'tubba-al-yamani.pack.json'));
    applyPackRuntimeIntegrations(tubba);

    const dict = getActivePronunciationDict('ar');
    for (const [k, v] of Object.entries(tubba.pronunciation?.ar || {})) {
      assert.equal(dict[k], v, `Expected pronunciation entry for ${k}`);
    }

    assert.equal(isModularStoryId('ibn-battuta-rihla'), true);
    assert.equal(isModularStoryId('lf-ibn-battuta'), true);
    assert.equal(isModularStoryId('kulayb-wail'), true);
    assert.equal(isModularStoryId('tubba-al-yamani'), true);

    assert.ok(getEntryById('kulayb-wail'));
    assert.ok(getEntryById('tubba-al-yamani'));
    assert.ok(getEntryById('lf-ibn-battuta'));
  });
});
