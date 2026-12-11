import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  buildStorySpeechQueue,
  type StoryBlock,
  type StoryChapterContent,
} from '../src/content/storyParser';
import {
  isModularStoryId,
  loadStoryMeta,
  loadStoryLanguageFile,
  loadModularStory,
} from '../src/content/storyLoader';
import { CONTENT_CATALOG, getContentItemById } from '../src/content/catalog';
import { getEntriesByCategory, getEntryById } from '../src/data/seed';
import { isEntryAvailable, resolveCanonicalId } from '../src/data/types';
import {
  ENTITIES,
  getEntitiesForStory,
  getEntityById,
  resolveEntityId,
} from '../src/content/entityCatalog';
import { validateEntitiesAndContent } from '../src/content/entityValidation';
import { storage } from '../src/data/storage';
import { searchEntries } from '../src/utils/arabicSearch';
import { filterContentItems } from '../src/utils/catalogFilters';
import { buildGeminiStoryQueue } from '../src/utils/geminiTtsUtils';
import { formatStoryBlocksPlainText } from '../src/utils/copyTemplates';
import audioManifest from '../src/content/audio-manifest.json';
import pronunciationAr from '../src/content/pronunciation/ar.json';

const AMR_DIR = path.resolve('src/content/stories/amr');
const AMR_BACKUP_DIR = path.resolve('src/content/_backup/amr');

test('amr backup preserves original 3-chapter snapshot and VERIFY.md documents all 6 chapters', () => {
  assert.equal(fs.existsSync(path.join(AMR_BACKUP_DIR, 'ar.json')), true);
  assert.equal(fs.existsSync(path.join(AMR_BACKUP_DIR, 'meta.json')), true);

  const backupMeta = JSON.parse(fs.readFileSync(path.join(AMR_BACKUP_DIR, 'meta.json'), 'utf8')) as {
    chapters: Array<{ id: string }>;
  };
  assert.deepEqual(
    backupMeta.chapters.map((c) => c.id),
    ['the-knight-and-trench', 'the-duel', 'after-the-blade']
  );

  const verifyPath = path.join(AMR_DIR, 'VERIFY.md');
  assert.equal(fs.existsSync(verifyPath), true);
  const verifyMd = fs.readFileSync(verifyPath, 'utf8');
  for (const chId of [
    'the-knight-and-trench',
    'the-duel',
    'after-the-blade',
    'what-the-invaders-did',
    'breaking-of-the-siege',
    'what-remains',
  ]) {
    assert.equal(verifyMd.includes(chId), true, `VERIFY.md must cover chapter ${chId}`);
  }
});

test('amr meta.json defines 6 free chapters, targetWords 2400, and unique WebP + full images', async () => {
  assert.equal(isModularStoryId('amr'), true);
  assert.equal(resolveCanonicalId('amr'), 'amr');

  const meta = await loadStoryMeta('amr');
  assert.ok(meta);
  assert.equal(meta.id, 'amr');
  assert.equal(meta.category, 'heroes');
  assert.equal(meta.isPremium, false);
  assert.equal(meta.isHistorical, true);
  assert.equal(meta.entryType, 'فارس تاريخي');
  assert.equal(meta.targetWords, 2400);
  assert.deepEqual(meta.evidenceLabels, ['سيرة نبوية', 'أثر تاريخي']);
  assert.equal(meta.evidenceLabels.includes('إعادة تخيل أدبي'), false);

  const expectedChapterImages: Record<string, string> = {
    'the-knight-and-trench': '/images/stories/amr-knight-and-trench.webp',
    'the-duel': '/images/stories/amr-the-duel.webp',
    'what-the-invaders-did': '/images/stories/amr-what-invaders-did.webp',
    'breaking-of-the-siege': '/images/stories/amr-siege-broken.webp',
    'what-remains': '/images/stories/amr-what-remains.webp',
  };
  assert.deepEqual(meta.chapterImages, expectedChapterImages);

  for (const imgPath of Object.values(expectedChapterImages)) {
    const rel = imgPath.replace(/^\//, '');
    const fullRel = rel.replace(/^images\/stories\//, 'images/stories/full/');
    assert.equal(fs.existsSync(path.resolve('public', rel)), true, `Missing ${rel}`);
    assert.equal(fs.existsSync(path.resolve('public', fullRel)), true, `Missing ${fullRel}`);
  }

  assert.deepEqual(meta.chapters, [
    {
      id: 'the-knight-and-trench',
      order: 1,
      free: true,
      entityIds: ['amr-ibn-abd-wudd', 'khandaq', 'salman-al-farisi'],
    },
    {
      id: 'the-duel',
      order: 2,
      free: true,
      entityIds: ['ali-ibn-abi-talib', 'dhu-al-fiqar'],
    },
    {
      id: 'after-the-blade',
      order: 3,
      free: true,
      entityIds: ['hind-bint-athatha', 'khandaq'],
    },
    {
      id: 'what-the-invaders-did',
      order: 4,
      free: true,
      entityIds: ['amr-ibn-abd-wudd', 'khandaq'],
    },
    {
      id: 'breaking-of-the-siege',
      order: 5,
      free: true,
      entityIds: ['khandaq', 'salman-al-farisi'],
    },
    {
      id: 'what-remains',
      order: 6,
      free: true,
      entityIds: ['amr-ibn-abd-wudd', 'ali-ibn-abi-talib', 'khandaq'],
    },
  ]);
});

test('amr ar.json preserves 6 refined Arabic chapters with note blocks for differing narrations and zero unverified quran blocks', async () => {
  assert.ok(fs.existsSync(path.join(AMR_DIR, 'ar.json')));
  const rawAr = fs.readFileSync(path.join(AMR_DIR, 'ar.json'), 'utf8');
  assert.equal(rawAr.includes('إعادة تخيل أدبي'), false);

  const arFile = await loadStoryLanguageFile('amr', 'ar');
  assert.ok(arFile);
  assert.equal(arFile.id, 'amr');
  assert.equal(arFile.language, 'ar');

  const expectedTitles: Record<string, string> = {
    'the-knight-and-trench': 'الفارس والخندق',
    'the-duel': 'المبارزة',
    'after-the-blade': 'ما بعد الضربة',
    'what-the-invaders-did': 'ما فعله الغزاة',
    'breaking-of-the-siege': 'انكسار الحصار',
    'what-remains': 'ما يبقى من الحكاية',
  };

  for (const [id, title] of Object.entries(expectedTitles)) {
    const ch: StoryChapterContent | undefined = arFile.chapters[id];
    assert.ok(ch, `Missing chapter ${id}`);
    assert.equal(ch.title, title);
    const chapterContent: StoryBlock[] = ch.content!;
    assert.equal(chapterContent.some((b) => b.type === 'quran'), false, `Unexpected unverified quran block in ${id}`);
    assert.ok(chapterContent.some((b) => b.type === 'p'), `Expected narrative paragraphs in ${id}`);
  }

  for (const idWithNotes of [
    'the-knight-and-trench',
    'the-duel',
    'after-the-blade',
    'what-the-invaders-did',
    'breaking-of-the-siege',
  ]) {
    const notes = arFile.chapters[idWithNotes].content!.filter((b) => b.type === 'note');
    assert.ok(notes.length >= 1, `Expected narration-difference note block(s) in ${idWithNotes}`);
  }

  // Spot check key prose and note content across existing and new chapters
  const ch1 = arFile.chapters['the-knight-and-trench'].content!;
  assert.equal(
    ch1[0].type === 'p' &&
      ch1[0].text.startsWith('عمرو بن عبد ودّ بن أبي قيس العامري، من بني عامر بن لؤي.'),
    true
  );
  const ch2 = arFile.chapters['the-duel'].content!;
  assert.equal(
    ch2.some((b) => b.type === 'note' && b.text.includes('بصق في وجه عليّ رضي الله عنه')),
    true
  );
  assert.equal(
    ch2.some((b) => b.type === 'note' && b.text.includes('أنا الذي سمّتني أمي حيدرة')),
    true
  );
  const ch4 = arFile.chapters['what-the-invaders-did'].content!;
  assert.equal(
    ch4.some((b) => b.type === 'note' && b.text.includes('استرجاع الجثمان وبذل الفداء')),
    true
  );
  const ch5 = arFile.chapters['breaking-of-the-siege'].content!;
  assert.equal(
    ch5.some((b) => b.type === 'p' && b.text.includes('سورة الأحزاب')),
    true
  );

  for (const lang of ['en', 'id', 'th'] as const) {
    const shell = await loadStoryLanguageFile('amr', lang);
    assert.ok(shell);
    assert.equal(shell.id, 'amr');
    assert.equal(shell.language, lang);
    assert.equal(Object.keys(shell.chapters).length, 6);
    assert.equal(shell.chapters['the-knight-and-trench'].content!.length, 13);
    assert.equal(shell.chapters['the-duel'].content!.length, 11);
    assert.equal(shell.chapters['after-the-blade'].content!.length, 8);
    assert.equal(shell.chapters['what-the-invaders-did'].content!.length, 7);
    assert.equal(shell.chapters['breaking-of-the-siege'].content!.length, 8);
    assert.equal(shell.chapters['what-remains'].content!.length, 4);
  }
});

test('note blocks integrate cleanly with TTS queues (silent pause before note), copy formatting, search, catalog, seed, and storage', async () => {
  const arStory = await loadModularStory('amr', 'ar');
  assert.ok(arStory);
  assert.equal(arStory.chapters.length, 6);

  for (const ch of arStory.chapters) {
    assert.equal(ch.descriptor.free, true);
    assert.equal(ch.isMissingContent, false);
    assert.equal(ch.isArabicFallback, false);
    const speech = buildStorySpeechQueue(ch.content, ch.title);
    assert.ok(speech.queue.length > 0, `Expected non-empty TTS queue for ${ch.descriptor.id}`);
  }

  // Verify default skips note blocks and { includeNotes: true } places silent pause before every 'note' block
  const duelChapter = arStory.chapters[1];
  const speechDefault = buildStorySpeechQueue(duelChapter.content!, duelChapter.title);
  assert.equal(speechDefault.items.some((item) => item.kind === 'note'), false);

  const speech = buildStorySpeechQueue(duelChapter.content!, duelChapter.title, { includeNotes: true });
  const noteIdx = speech.items.findIndex((item) => item.kind === 'note');
  assert.ok(noteIdx > 0);
  const beforeNote = speech.items[noteIdx - 1];
  assert.equal(beforeNote.isSilentPause, true);
  assert.equal(beforeNote.pauseAfterMs, 450);

  const geminiQueue = buildGeminiStoryQueue(duelChapter.content!, duelChapter.title);
  const firstNoteBlockIdx = duelChapter.content!.findIndex((b) => b.type === 'note');
  const mappedGeminiIdx = geminiQueue.blockToItemIndex[firstNoteBlockIdx];
  assert.ok(mappedGeminiIdx > 0);
  assert.equal(geminiQueue.items[mappedGeminiIdx - 1]?.kind, 'break');
  assert.equal(geminiQueue.items[mappedGeminiIdx - 1]?.pauseAfterMs, 450);
  assert.equal(geminiQueue.items[mappedGeminiIdx]?.kind, 'speech');

  // Verify copy formatting preserves 'اختلاف الروايات:' heading for note blocks
  const copiedText = formatStoryBlocksPlainText(duelChapter.content);
  assert.equal(copiedText.includes('اختلاف الروايات:\n'), true);

  for (const lang of ['en', 'id', 'th'] as const) {
    const localized = await loadModularStory('amr', lang);
    assert.ok(localized);
    assert.equal(localized.chapters.length, 6);
    assert.equal(localized.chapters[0].isArabicFallback, false);
    assert.equal(localized.chapters[0].textDirection, 'ltr');
  }

  const catalogItem = getContentItemById('amr');
  assert.ok(catalogItem);
  assert.equal(catalogItem.image, '/images/stories/amr.webp');
  assert.equal(fs.existsSync(path.resolve('public/images/stories/amr.webp')), true);
  assert.equal(fs.existsSync(path.resolve('public/images/stories/full/amr.webp')), true);
  assert.equal(Boolean(catalogItem.isPremium), false);
  assert.equal(CONTENT_CATALOG.some((c) => c.id === 'amr'), true);

  const seedEntry = getEntryById('amr');
  assert.ok(seedEntry);
  assert.equal(seedEntry.heroImage, '/images/stories/amr.webp');
  assert.equal(isEntryAvailable(seedEntry), true);
  assert.equal(seedEntry.category, 'heroes');
  assert.equal(seedEntry.entryType, 'فارس تاريخي');
  assert.equal(seedEntry.targetWords, 2400);
  assert.deepEqual(seedEntry.evidenceLabels, ['سيرة نبوية', 'أثر تاريخي']);
  assert.equal(getEntriesByCategory('heroes').some((e) => e.id === 'amr'), true);

  // Verify search matches content inside Ch 4-6 and 'note' blocks across both searchEntries & filterContentItems
  for (const term of ['البصق', 'استرجاع الجثمان', 'أبو سفيان', 'أمانة الرواية']) {
    const entryMatches = searchEntries([seedEntry], term);
    assert.equal(entryMatches.some((m) => m.entry.id === 'amr'), true, `searchEntries must find "${term}"`);
    const catalogMatches = filterContentItems([catalogItem], { query: term });
    assert.equal(catalogMatches.some((c) => c.id === 'amr'), true, `filterContentItems must find "${term}"`);
  }

  storage.setLongFormChapterProgress('amr', 'what-the-invaders-did', 3, 'ما فعله الغزاة', 66, 2);
  assert.equal(storage.getStoryParagraphIndex('amr', 'what-the-invaders-did'), 2);
  assert.equal(storage.getLongFormResumeState('amr')?.lastChapterId, 'what-the-invaders-did');
});

test('amr entities (including Dhul-Fiqar artwork, Companions imageless, khandaq pin), pronunciation, audio manifest, and entityValidation pass cleanly', () => {
  const expectedIds = [
    'amr-ibn-abd-wudd',
    'ali-ibn-abi-talib',
    'khandaq',
    'salman-al-farisi',
    'dhu-al-fiqar',
    'hind-bint-athatha',
  ];

  assert.equal(resolveEntityId('the-trench'), 'khandaq');

  const allIds = new Set(ENTITIES.map((e) => e.id));
  for (const id of expectedIds) {
    assert.equal(allIds.has(id), true, `Missing entity ${id}`);
    const ent = getEntityById(id);
    assert.ok(ent);
    if (id === 'khandaq') {
      assert.equal(ent.image, '/images/entities/khandaq.webp');
      assert.equal(fs.existsSync(path.resolve('public/images/entities/khandaq.webp')), true);
      assert.equal(fs.existsSync(path.resolve('public/images/entities/full/khandaq.webp')), true);
    } else if (id === 'dhu-al-fiqar') {
      assert.equal(ent.image, '/images/entities/dhu-al-fiqar.webp');
      assert.equal(fs.existsSync(path.resolve('public/images/entities/dhu-al-fiqar.webp')), true);
      assert.equal(fs.existsSync(path.resolve('public/images/entities/full/dhu-al-fiqar.webp')), true);
    } else {
      assert.equal(ent.image, '');
    }
  }

  const storyEntityIds = getEntitiesForStory('amr').map((e) => e.id);
  for (const id of expectedIds) {
    assert.equal(storyEntityIds.includes(id), true, `Expected ${id} in amr story entities`);
  }

  const mapSource = fs.readFileSync(path.resolve('src/screens/MapScreen.tsx'), 'utf8');
  assert.match(mapSource, /getEntityById\('khandaq'\)[\s\S]*?lat:\s*24\.487[\s\S]*?lng:\s*39\.596/);

  const dict = pronunciationAr as Record<string, string>;
  for (const term of ['أبو سفيان بن حرب', 'نُعيم بن مسعود الغطفاني', 'عكرمة بن أبي جهل', 'سورة الأحزاب']) {
    assert.ok(dict[term], `Expected pronunciation entry for ${term}`);
  }

  assert.ok((audioManifest as { stories: Record<string, unknown> }).stories.amr);

  const report = validateEntitiesAndContent();
  assert.equal(report.hasErrors, false, `Validation errors: ${JSON.stringify(report)}`);
});
