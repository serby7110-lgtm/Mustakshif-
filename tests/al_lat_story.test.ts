import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { getEntryById } from '../src/data/seed';
import { isModularStoryId, resolveModularStoryKey, loadModularStory } from '../src/content/storyLoader';
import { buildStorySpeechQueue, type StoryBlock } from '../src/content/storyParser';
import { getEntityById } from '../src/content/entityCatalog';
import { validateEntitiesAndContent } from '../src/content/entityValidation';
import { getModularStoryChapterOutlines } from '../src/content/catalog';

test('al-lat merges directly into myth-allat with 8 free historical chapters and zero literary parts', async () => {
  assert.equal(isModularStoryId('myth-allat'), true);
  assert.equal(resolveModularStoryKey('myth-allat'), 'al-lat');

  const entry = getEntryById('myth-allat');
  assert.ok(entry);
  assert.equal(entry.isModularStory, true);
  assert.equal(entry.isHistorical, true);
  assert.equal(entry.isPremium, false);
  assert.equal(entry.entryType, 'معبود جاهلي');

  const story = await loadModularStory('myth-allat', 'ar');
  assert.ok(story);
  assert.equal(story.meta.id, 'al-lat');
  assert.equal(story.meta.category, 'ancients');
  assert.equal(story.meta.noticePersistent, true);
  assert.equal(story.chapters.length, 8);
  assert.deepEqual(
    story.chapters.map((c) => c.descriptor.id),
    [
      'the-stone',
      'the-name',
      'the-keepers',
      'the-quran',
      'the-oaths',
      'the-delegation',
      'the-demolition',
      'after-and-method',
    ]
  );

  for (const ch of story.chapters) {
    assert.equal(ch.descriptor.free, true);
    assert.equal(ch.parts, undefined);
    assert.ok(ch.content.length >= 10);
  }

  // English falls back cleanly to exact Arabic source text
  const enStory = await loadModularStory('myth-allat', 'en');
  assert.ok(enStory);
  assert.equal(enStory.hasAnyArabicFallback, true);
  assert.equal(enStory.chapters.length, 8);

  const outlines = getModularStoryChapterOutlines('myth-allat');
  assert.equal(outlines.length, 8);
});

test('all تنبيه منهجي blocks are persistent non-dismissible notes and TTS skips Quran verse cleanly', () => {
  const ar = JSON.parse(fs.readFileSync('src/content/stories/al-lat/ar.json', 'utf8')) as {
    chapters: Record<string, { title: string; content: StoryBlock[] }>;
  };

  let methodNoteCount = 0;
  let quranCount = 0;
  for (const [chId, ch] of Object.entries(ar.chapters)) {
    const speech = buildStorySpeechQueue(ch.content, ch.title);
    assert.ok(speech.queue.length > 0, `Expected TTS queue for ${chId}`);
    ch.content.forEach((blk, idx) => {
      if (blk.type === 'note' && blk.text.startsWith('تنبيه منهجي')) {
        methodNoteCount += 1;
        assert.equal(blk.persistent, true, `Expected persistent: true on note in ${chId}`);
      }
      if (blk.type === 'quran') {
        quranCount += 1;
        assert.ok(
          speech.skippedQuranBlockIndices.includes(idx),
          `Expected Quran block ${idx} in ${chId} to be skipped by TTS`
        );
      }
    });
  }
  assert.equal(methodNoteCount, 9);
  assert.equal(quranCount, 1);
});

test('Al-Lat entities reuse existing deities and add 5 new imageless entities with zero validation errors', () => {
  const allat = getEntityById('allat');
  assert.ok(allat);
  assert.ok(allat.aliases.ar.includes('ربّة ثقيف'));
  assert.ok(allat.aliases.en.includes('Allat'));
  assert.ok(allat.aliases.en.includes('Al-Lat'));
  assert.equal(getEntityById('aluzza')?.id, 'aluzza');
  assert.equal(getEntityById('manat')?.id, 'manat');

  for (const [id, expectedType] of [
    ['thaqif', 'tribe'],
    ['banu-mutattib', 'tribe'],
    ['taif', 'place'],
    ['al-mughira-ibn-shuba', 'character'],
    ['abu-sufyan-ibn-harb', 'character'],
  ] as const) {
    const ent = getEntityById(id);
    assert.ok(ent, `Missing entity ${id}`);
    assert.equal(ent.type, expectedType);
    assert.equal(ent.image, '');
  }

  const report = validateEntitiesAndContent();
  assert.equal(report.hasErrors, false);
});
