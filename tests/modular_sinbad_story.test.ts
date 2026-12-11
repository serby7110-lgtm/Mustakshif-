import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  parseStoryChapterMarkdown,
  buildStorySpeechQueue,
  type StoryBlock,
} from '../src/content/storyParser';
import {
  isModularStoryId,
  loadStoryMeta,
  loadStoryLanguageFile,
  loadModularStory,
} from '../src/content/storyLoader';
import { CONTENT_CATALOG, getContentItemById } from '../src/content/catalog';
import { getEntryById } from '../src/data/seed';
import { isEntryAvailable, resolveCanonicalId } from '../src/data/types';
import { filterContentItems } from '../src/utils/catalogFilters';
import { getEntityById, getRelatedEntitiesAcrossCultures } from '../src/content/entityCatalog';
import { storage } from '../src/data/storage';

const SINBAD_DIR = path.resolve('src/content/stories/sinbad');

test('parseStoryChapterMarkdown splits blank lines, groups > verse lines, and preserves --- scene breaks', () => {
  const sample = [
    'الفقرة الأولى من الحكاية.',
    '',
    '> هذا يبيتُ على الحريرِ منعَّماً',
    '> وأنا أبيتُ على الترابِ مُسهَّدا',
    '',
    '---',
    '',
    'الفقرة الثانية بعد الفاصل.',
  ].join('\n');

  const blocks = parseStoryChapterMarkdown(sample);
  assert.deepEqual(blocks, [
    { type: 'p', text: 'الفقرة الأولى من الحكاية.' },
    {
      type: 'verse',
      lines: [
        'هذا يبيتُ على الحريرِ منعَّماً',
        'وأنا أبيتُ على الترابِ مُسهَّدا',
      ],
    },
    { type: 'break' },
    { type: 'p', text: 'الفقرة الثانية بعد الفاصل.' },
  ]);
});

test('buildStorySpeechQueue skips scene breaks and maintains accurate queue-to-block indices', () => {
  const blocks: StoryBlock[] = [
    { type: 'p', text: 'فقرة افتتاحية' },
    { type: 'break' },
    { type: 'verse', lines: ['صدر البيت', 'عجز البيت'] },
    { type: 'break' },
    { type: 'p', text: 'فقرة ختامية' },
  ];

  const sq = buildStorySpeechQueue(blocks, 'المقدمة');
  assert.deepEqual(sq.queue, [
    'المقدمة',
    'فقرة افتتاحية',
    '',
    'صدر البيت',
    'عجز البيت',
    '',
    'فقرة ختامية',
  ]);
  assert.deepEqual(sq.queueToBlockIndex, [-1, 0, -1, 2, 2, -1, 4]);
  assert.equal(sq.blockToQueueIndex[0], 1);
  assert.equal(sq.blockToQueueIndex[1], undefined);
  assert.equal(sq.blockToQueueIndex[2], 3);
  assert.equal(sq.blockToQueueIndex[3], undefined);
  assert.equal(sq.blockToQueueIndex[4], 6);
});

test('sinbad modular story metadata and restored chapters across ar, en, id, and th follow exact 9-chapter specification', async () => {
  assert.equal(isModularStoryId('sinbad'), true);
  assert.equal(isModularStoryId('lf-sinbad'), false);
  assert.equal(resolveCanonicalId('sinbad'), 'sinbad');

  const meta = await loadStoryMeta('sinbad');
  assert.ok(meta);
  assert.equal(meta.id, 'sinbad');
  assert.equal(meta.type, 'story');
  assert.equal(meta.culture, 'Arabic / One Thousand and One Nights');
  assert.equal(meta.origin.lat, 30.5085);
  assert.equal(meta.origin.lng, 47.7804);
  assert.deepEqual(meta.tags, ['voyage', 'sea', 'adventure', 'monsters']);
  assert.deepEqual(meta.titles, {
    ar: 'السندباد البحري',
    en: 'Sinbad the Sailor',
    id: 'Sinbad si Pelaut',
    th: 'ซินแบดนักเดินเรือ',
  });
  assert.deepEqual(meta.chapters, [
    { id: 'prologue', order: 0, free: true, entityIds: ['sinbad', 'baghdad'] },
    {
      id: 'voyage-1',
      order: 1,
      free: true,
      entityIds: ['whale-island', 'sea-stallion', 'mihrajan-kingdom', 'basra'],
    },
    {
      id: 'voyage-2',
      order: 2,
      free: true,
      entityIds: ['rukh', 'valley-of-diamonds', 'valley-serpents', 'baghdad'],
    },
    {
      id: 'voyage-3',
      order: 3,
      free: true,
      entityIds: ['island-of-the-hairy-ones', 'hairy-dwarfs', 'island-ogre', 'island-serpent', 'baghdad'],
    },
    {
      id: 'voyage-4',
      order: 4,
      free: true,
      entityIds: ['island-of-the-green-paste', 'city-of-the-burial-law', 'burial-cavern', 'baghdad'],
    },
    {
      id: 'voyage-5',
      order: 5,
      free: true,
      entityIds: ['rukh', 'old-man-of-the-sea', 'island-of-the-old-man', 'island-of-the-coconut-apes', 'baghdad'],
    },
    {
      id: 'voyage-6',
      order: 6,
      free: true,
      entityIds: ['mountain-of-wrecks', 'underground-river', 'serendib', 'king-of-serendib', 'baghdad'],
    },
    {
      id: 'voyage-7',
      order: 7,
      free: true,
      entityIds: ['serendib', 'king-of-serendib', 'elephant-graveyard', 'baghdad'],
    },
    {
      id: 'epilogue',
      order: 8,
      free: true,
      entityIds: ['baghdad'],
    },
  ]);

  assert.ok(fs.existsSync(path.join(SINBAD_DIR, 'ar.json')));
  const resolvedAr = await loadModularStory('sinbad', 'ar');
  assert.ok(resolvedAr);
  assert.equal(resolvedAr.chapters.length, 9);
  assert.equal(resolvedAr.chapters.every((ch) => ch.isMissingContent === false), true);
  assert.equal(resolvedAr.chapters[0].descriptor.id, 'prologue');
  assert.equal(resolvedAr.chapters[0].title, 'الإطار: السندباد الفقير والسندباد الغني');
  assert.equal(resolvedAr.chapters[0].content.filter((b) => b.type === 'p').length, 6);
  assert.equal(resolvedAr.chapters[1].descriptor.id, 'voyage-1');
  assert.equal(resolvedAr.chapters[1].title, 'الرحلة الأولى: جزيرة الحوت والملك والبحر');
  assert.equal(resolvedAr.chapters[1].content.filter((b) => b.type === 'p').length, 7);

  for (const lang of ['en', 'id', 'th'] as const) {
    const file = await loadStoryLanguageFile('sinbad', lang);
    assert.ok(file);
    assert.equal(file.id, 'sinbad');
    assert.equal(file.language, lang);
    for (const chId of ['prologue', 'voyage-1', 'voyage-2', 'voyage-3', 'voyage-4', 'voyage-5', 'voyage-6', 'voyage-7', 'epilogue']) {
      assert.ok(file.chapters[chId], `Expected ${chId} in sinbad/${lang}.json`);
    }

    const resolved = await loadModularStory('sinbad', lang);
    assert.ok(resolved);
    assert.equal(resolved.chapters.length, 9);
    assert.equal(resolved.chapters.every((ch) => ch.isMissingContent === false), true);
    assert.equal(resolved.chapters.every((ch) => ch.isArabicFallback === false), true);
    assert.equal(resolved.chapters.every((ch) => ch.textDirection === 'ltr'), true);
  }

  const resolvedEn = await loadModularStory('sinbad', 'en');
  assert.ok(resolvedEn);
  assert.equal(resolvedEn.chapters[0].title, 'Frame Tale: Sinbad the Porter and Sinbad the Sailor');
  assert.equal(resolvedEn.chapters[1].title, 'The First Voyage: Whale Island, the King, and the Sea');
  assert.equal(resolvedEn.chapters[2].descriptor.id, 'voyage-2');
  assert.equal(resolvedEn.chapters[2].title, 'The Second Voyage: Al-Rukh and the Valley of Diamonds');
  assert.equal(resolvedEn.chapters[2].isArabicFallback, false);
  assert.equal(resolvedEn.chapters[2].textDirection, 'ltr');
  assert.equal(resolvedEn.chapters[2].isMissingContent, false);
  assert.equal(resolvedEn.chapters[2].content.filter((b) => b.type === 'break').length, 4);
  assert.equal(resolvedEn.chapters[2].content.filter((b) => b.type === 'p').length, 26);

  assert.equal(resolvedEn.chapters[3].descriptor.id, 'voyage-3');
  assert.equal(resolvedEn.chapters[3].title, 'The Third Voyage: Island of the Red-Haired Ones');
  assert.equal(resolvedEn.chapters[3].isArabicFallback, false);
  assert.equal(resolvedEn.chapters[3].textDirection, 'ltr');
  assert.equal(resolvedEn.chapters[3].isMissingContent, false);
  assert.equal(resolvedEn.chapters[3].content.filter((b) => b.type === 'break').length, 4);
  assert.equal(resolvedEn.chapters[3].content.filter((b) => b.type === 'p').length, 20);

  assert.equal(resolvedEn.chapters[4].descriptor.id, 'voyage-4');
  assert.equal(resolvedEn.chapters[4].title, 'The Fourth Voyage: The Law of Burial');
  assert.equal(resolvedEn.chapters[4].isArabicFallback, false);
  assert.equal(resolvedEn.chapters[4].textDirection, 'ltr');
  assert.equal(resolvedEn.chapters[4].isMissingContent, false);
  assert.equal(resolvedEn.chapters[4].content.filter((b) => b.type === 'break').length, 5);
  assert.equal(resolvedEn.chapters[4].content.filter((b) => b.type === 'p').length, 24);

  assert.equal(resolvedEn.chapters[5].descriptor.id, 'voyage-5');
  assert.equal(resolvedEn.chapters[5].title, 'The Fifth Voyage: The Old Man of the Sea');
  assert.equal(resolvedEn.chapters[5].isArabicFallback, false);
  assert.equal(resolvedEn.chapters[5].textDirection, 'ltr');
  assert.equal(resolvedEn.chapters[5].isMissingContent, false);
  assert.equal(resolvedEn.chapters[5].content.filter((b) => b.type === 'break').length, 5);
  assert.equal(resolvedEn.chapters[5].content.filter((b) => b.type === 'p').length, 22);

  assert.equal(resolvedEn.chapters[6].descriptor.id, 'voyage-6');
  assert.equal(resolvedEn.chapters[6].title, 'The Sixth Voyage: The River Beneath the Mountain');
  assert.equal(resolvedEn.chapters[6].isArabicFallback, false);
  assert.equal(resolvedEn.chapters[6].textDirection, 'ltr');
  assert.equal(resolvedEn.chapters[6].isMissingContent, false);
  assert.equal(resolvedEn.chapters[6].content.filter((b) => b.type === 'break').length, 5);
  assert.equal(resolvedEn.chapters[6].content.filter((b) => b.type === 'p').length, 21);

  assert.equal(resolvedEn.chapters[7].descriptor.id, 'voyage-7');
  assert.equal(resolvedEn.chapters[7].title, 'The Seventh Voyage: The Elephant Graveyard');
  assert.equal(resolvedEn.chapters[7].isMissingContent, false);
  assert.equal(resolvedEn.chapters[7].content.filter((b) => b.type === 'break').length, 4);
  assert.equal(resolvedEn.chapters[7].content.filter((b) => b.type === 'p').length, 20);

  assert.equal(resolvedEn.chapters[8].descriptor.id, 'epilogue');
  assert.equal(resolvedEn.chapters[8].title, 'Epilogue: What We Carried');
  assert.equal(resolvedEn.chapters[8].isMissingContent, false);
  assert.equal(resolvedEn.chapters[8].content.filter((b) => b.type === 'p').length, 6);

  const v2Queue = buildStorySpeechQueue(resolvedEn.chapters[2].content, resolvedEn.chapters[2].title);
  assert.equal(v2Queue.queue.length, 62);
  assert.equal(resolvedEn.chapters[2].content[7]?.type, 'break');
  assert.equal(v2Queue.blockToQueueIndex[7], undefined);

  const v3Queue = buildStorySpeechQueue(resolvedEn.chapters[3].content, resolvedEn.chapters[3].title);
  assert.equal(v3Queue.queue.length, 54);
  assert.equal(resolvedEn.chapters[3].content[6]?.type, 'break');
  assert.equal(v3Queue.blockToQueueIndex[6], undefined);

  const v4Queue = buildStorySpeechQueue(resolvedEn.chapters[4].content, resolvedEn.chapters[4].title);
  assert.equal(v4Queue.queue.length, 58);
  assert.equal(resolvedEn.chapters[4].content[4]?.type, 'break');
  assert.equal(v4Queue.blockToQueueIndex[4], undefined);

  const v5Queue = buildStorySpeechQueue(resolvedEn.chapters[5].content, resolvedEn.chapters[5].title);
  assert.equal(v5Queue.queue.length, 51);
  assert.equal(resolvedEn.chapters[5].content[5]?.type, 'break');
  assert.equal(v5Queue.blockToQueueIndex[5], undefined);

  const v6Queue = buildStorySpeechQueue(resolvedEn.chapters[6].content, resolvedEn.chapters[6].title);
  assert.equal(v6Queue.queue.length, 50);
  assert.equal(resolvedEn.chapters[6].content[5]?.type, 'break');
  assert.equal(v6Queue.blockToQueueIndex[5], undefined);
});

test('sinbad is integrated into catalog, filters, Story of the Day pool, seed with classical sources/timeline, and Basra map coords', () => {
  const catalogItem = getContentItemById('sinbad');
  assert.ok(catalogItem);
  assert.equal(catalogItem.id, 'sinbad');
  assert.equal(catalogItem.type, 'story');
  assert.equal(catalogItem.culture, 'Arabic / One Thousand and One Nights');
  assert.equal(catalogItem.region.lat, 30.5085);
  assert.equal(catalogItem.region.lng, 47.7804);
  assert.equal(catalogItem.isPublicDomain, true);
  assert.equal(catalogItem.image, '/images/entities/sinbad.webp');

  const seedEntry = getEntryById('sinbad');
  assert.ok(seedEntry);
  assert.equal(seedEntry.id, 'sinbad');
  assert.equal(seedEntry.heroImage, '/images/entities/sinbad.webp');
  assert.equal(isEntryAvailable(seedEntry), true);
  assert.equal(seedEntry.sources.length, 3);
  assert.equal(seedEntry.timeline.length, 2);
  assert.equal(seedEntry.timeline[0].era, 'العصر العباسي');

  const antarahEntry = getEntryById('antarah');
  assert.ok(antarahEntry);
  assert.equal(antarahEntry.sources.length, 2);
  assert.equal(antarahEntry.timeline.length, 3);
  assert.deepEqual(antarahEntry.related, ['myth-zir_salem', 'myth-abuzayd']);

  const storyOfDayPool = CONTENT_CATALOG.filter((i) => i.isPublicDomain);
  assert.ok(storyOfDayPool.some((i) => i.id === 'sinbad'));

  const byArabicCulture = filterContentItems(CONTENT_CATALOG, {
    type: 'story',
    culture: 'Arabic / One Thousand and One Nights',
  });
  assert.ok(byArabicCulture.some((i) => i.id === 'sinbad'));

  const byArabianAlias = filterContentItems(CONTENT_CATALOG, {
    type: 'story',
    culture: 'arabian',
  });
  assert.ok(byArabianAlias.some((i) => i.id === 'sinbad'));

  for (const tag of ['voyage', 'sea', 'adventure', 'monsters']) {
    const byTag = filterContentItems(CONTENT_CATALOG, { tag });
    assert.ok(byTag.some((i) => i.id === 'sinbad'), `Tag "${tag}" should return sinbad`);
  }
});

test('sinbad entities exist in entities.json without duplicates or reused images', () => {
  const required = [
    { id: 'whale-island', type: 'creature', ar: 'حوت الجزيرة', en: 'The Island-Whale', image: '/images/entities/whale-island.webp' },
    { id: 'sea-stallion', type: 'creature', ar: 'حصان البحر', en: 'Sea Stallion', image: '/images/entities/sea-stallion.webp' },
    { id: 'mihrajan-kingdom', type: 'place', ar: 'مملكة مِهرجان', en: 'Kingdom of Mihrajan', image: '/images/entities/mihrajan-kingdom.webp' },
    { id: 'basra', type: 'place', ar: 'البصرة', en: 'Basra', image: '/images/entities/basra.webp' },
    { id: 'baghdad', type: 'place', ar: 'بغداد', en: 'Baghdad', image: '/images/entities/baghdad.webp' },
    { id: 'valley-of-diamonds', type: 'place', ar: 'وادي الماس', en: 'Valley of Diamonds', image: '/images/entities/valley-of-diamonds.webp' },
    { id: 'valley-serpents', type: 'creature', ar: 'أفاعي الوادي', en: 'The Valley Serpents', image: '/images/entities/valley-serpents.webp' },
    { id: 'island-of-the-hairy-ones', type: 'place', ar: 'جزيرة الشعر الأحمر', en: 'Island of the Red-Haired Ones', image: '' },
    { id: 'hairy-dwarfs', type: 'creature', ar: 'أقزام الشعر الأحمر', en: 'The Red-Haired Dwarfs', image: '/images/entities/hairy-dwarfs.webp' },
    { id: 'island-ogre', type: 'creature', ar: 'عملاق الجزيرة ذو العين الواحدة', en: 'The One-Eyed Ogre of the Island', image: '/images/entities/island-ogre.webp' },
    { id: 'island-serpent', type: 'creature', ar: 'أفعى الجزيرة', en: 'The Island Serpent', image: '/images/entities/island-serpent.webp' },
    { id: 'island-of-the-green-paste', type: 'place', ar: 'جزيرة الطعام الأخضر', en: 'Island of the Green Feast', image: '/images/entities/island-of-the-green-paste.webp' },
    { id: 'city-of-the-burial-law', type: 'place', ar: 'مدينة سنّة الدفن', en: 'The City of the Burial Law', image: '/images/entities/city-of-the-burial-law.webp' },
    { id: 'burial-cavern', type: 'place', ar: 'مغارة الدفن', en: 'The Burial Cavern', image: '/images/entities/burial-cavern.webp' },
    { id: 'old-man-of-the-sea', type: 'creature', ar: 'شيخ البحر', en: 'The Old Man of the Sea', image: '/images/entities/old-man-of-the-sea.webp' },
    { id: 'island-of-the-old-man', type: 'place', ar: 'جزيرة شيخ البحر', en: 'Island of the Old Man of the Sea', image: '/images/entities/island-of-the-old-man.webp' },
    { id: 'island-of-the-coconut-apes', type: 'place', ar: 'جزيرة القرود وجوز الهند', en: 'Island of the Coconut Apes', image: '/images/entities/island-of-the-coconut-apes.webp' },
    { id: 'mountain-of-wrecks', type: 'place', ar: 'جبل حطام السفن', en: 'The Mountain of Wrecks', image: '/images/entities/mountain-of-wrecks.webp' },
    { id: 'underground-river', type: 'place', ar: 'النهر تحت الجبل', en: 'The River Beneath the Mountain', image: '/images/entities/underground-river.webp' },
    { id: 'serendib', type: 'place', ar: 'سرنديب', en: 'Serendib', image: '/images/entities/serendib.webp' },
    { id: 'king-of-serendib', type: 'hero', ar: 'ملك سرنديب', en: 'The King of Serendib', image: '/images/entities/king-of-serendib.webp' },
    { id: 'elephant-graveyard', type: 'place', ar: 'مقبرة الأفيال', en: 'The Elephant Graveyard', image: '/images/entities/elephant-graveyard.webp' },
  ] as const;

  for (const spec of required) {
    const ent = getEntityById(spec.id);
    assert.ok(ent, `Missing entity "${spec.id}"`);
    assert.equal(ent.type, spec.type);
    assert.equal(ent.name.ar, spec.ar);
    assert.equal(ent.name.en, spec.en);
    assert.equal(ent.image, spec.image);
  }

  // "roc" resolves cleanly to deduplicated "rukh" giant-bird record linked across cultures
  const rocEntity = getEntityById('roc');
  assert.ok(rocEntity);
  assert.equal(rocEntity.id, 'rukh');
  assert.equal(rocEntity.image, '/images/entities/rukh.webp');
  const rocRelated = getRelatedEntitiesAcrossCultures('roc').map((e) => e.id);
  for (const birdId of ['anqa', 'phoenix', 'simurgh', 'bennu']) {
    assert.ok(rocRelated.includes(birdId), `roc/rukh should link across cultures to ${birdId}`);
  }

  const serpentRelated = getRelatedEntitiesAcrossCultures('island-serpent').map((e) => e.id);
  assert.ok(serpentRelated.includes('valley-serpents'));

  const whaleRelated = getRelatedEntitiesAcrossCultures('whale-island').map((e) => e.id);
  assert.ok(whaleRelated.includes('water-naga'));
  assert.ok(whaleRelated.includes('sea-stallion'));
});

test('storage saves and retrieves per-chapter and per-paragraph progress accurately', () => {
  storage.setLongFormChapterProgress('sinbad', 'voyage-1', 1, 'الرحلة الأولى', 60, 4);
  assert.equal(storage.getStoryParagraphIndex('sinbad', 'voyage-1'), 4);

  const resume = storage.getLongFormResumeState('sinbad');
  assert.ok(resume);
  assert.equal(resume.lastChapterId, 'voyage-1');
  assert.equal(resume.lastChapterIndex, 1);
  assert.equal(resume.lastParagraphIndex, 4);

  storage.setLastReadChapter({
    mythId: 'sinbad',
    mythName: 'السندباد البحري',
    chapterIndex: 1,
    chapterTitle: 'الرحلة الأولى',
    progressPercent: 60,
    paragraphIndex: 4,
  });
  const lastRead = storage.getLastReadChapter();
  assert.ok(lastRead);
  assert.equal(lastRead.mythId, 'sinbad');
  assert.equal(lastRead.chapterIndex, 1);
  assert.equal(lastRead.paragraphIndex, 4);
});
