import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { buildStorySpeechQueue } from '../src/content/storyParser';
import {
  isModularStoryId,
  loadStoryMeta,
  loadStoryLanguageFile,
  loadModularStory,
} from '../src/content/storyLoader';
import { CONTENT_CATALOG, getContentItemById } from '../src/content/catalog';
import { getEntryById } from '../src/data/seed';
import { isEntryAvailable, resolveCanonicalId } from '../src/data/types';
import { getEntityById, ENTITIES } from '../src/content/entityCatalog';
import { validateEntitiesAndContent } from '../src/content/entityValidation';
import { filterContentItems, getStoryOfTheDay } from '../src/utils/catalogFilters';
import { getFeaturedMythOfTheDay } from '../src/utils/dailyMythScheduler';
import { storage } from '../src/data/storage';

const CITY_OF_BRASS_DIR = path.resolve('src/content/stories/city-of-brass');

test('city-of-brass meta.json matches exact 4-chapter specification, folklore type, culture, sources, notice, and coords', async () => {
  assert.equal(isModularStoryId('city-of-brass'), true);
  assert.equal(resolveCanonicalId('city-of-brass'), 'city-of-brass');

  const meta = await loadStoryMeta('city-of-brass');
  assert.ok(meta);
  assert.equal(meta.id, 'city-of-brass');
  assert.equal(meta.type, 'folklore');
  assert.equal(meta.culture, 'Arabic (One Thousand and One Nights)');
  assert.deepEqual(meta.tags, ['lost-city', 'desert', 'jinn', 'treasure', 'warning']);
  assert.deepEqual(meta.titles, {
    ar: 'مدينة النحاس',
    en: 'The City of Brass',
    id: 'Kota Tembaga',
    th: 'เมืองทองเหลือง',
  });
  assert.equal(meta.sources, 'حكاية من ألف ليلة وليلة (إعادة صياغة أصلية)');
  assert.deepEqual(meta.origin, {
    name: 'موقع أسطوري تقريبي',
    lat: 25.0,
    lng: -5.0,
  });
  assert.equal(
    meta.notice?.ar,
    'هذه حكاية من التراث الشعبي (ألف ليلة وليلة)، وليست نصاً شرعياً.'
  );
  assert.ok(meta.notice?.en && meta.notice.en.length > 0);
  assert.ok(meta.notice?.id && meta.notice.id.length > 0);
  assert.ok(meta.notice?.th && meta.notice.th.length > 0);
  assert.equal(meta.isPremium, false);

  assert.deepEqual(meta.chapters, [
    {
      id: 'caliphs-order',
      order: 1,
      free: true,
      entityIds: ['musa-ibn-nusayr', 'sheikh-abd-al-samad'],
    },
    {
      id: 'stone-horseman',
      order: 2,
      free: true,
      entityIds: ['stone-horseman', 'pillar-jinn', 'sheikh-abd-al-samad'],
    },
    {
      id: 'walls-of-brass',
      order: 3,
      free: true,
      entityIds: ['city-of-brass', 'musa-ibn-nusayr'],
    },
    {
      id: 'queens-tablet',
      order: 4,
      free: true,
      entityIds: ['city-of-brass', 'queen-tadmur', 'musa-ibn-nusayr'],
    },
  ]);
});

test('city-of-brass ar.json preserves exact verbatim prose, verse block, and empty language shells', async () => {
  assert.ok(fs.existsSync(path.join(CITY_OF_BRASS_DIR, 'ar.json')));
  const arFile = await loadStoryLanguageFile('city-of-brass', 'ar');
  assert.ok(arFile);
  assert.equal(arFile.id, 'city-of-brass');
  assert.equal(arFile.language, 'ar');

  const ch1 = arFile.chapters['caliphs-order'];
  const c1 = ch1.content!;
  assert.equal(ch1.title, 'الفصل الأول: أمر الخليفة');
  assert.equal(c1.length, 6);
  assert.equal(
    c1[0].type === 'p' &&
      c1[0].text.startsWith('في زمن الخليفة عبد الملك بن مروان'),
    true
  );
  assert.equal(
    c1[5].type === 'p' &&
      c1[5].text.includes('وخرجوا من القيروان في صباحٍ باردٍ من أيام الشتاء'),
    true
  );

  const ch2 = arFile.chapters['stone-horseman'];
  const c2 = ch2.content!;
  assert.equal(ch2.title, 'الفصل الثاني: الفارس الحجري');
  assert.equal(c2.length, 10);
  assert.equal(
    c2[2].type === 'p' &&
      c2[2].text ===
        '«أنا الفارس. من مرّ بي فليتبع ما يشير إليه رمحي. فمن حاد عنه ضلّ، ومن مضى إليه رأى مدينة النحاس، ولا يغرّه ما يرى».'
  , true);
  assert.equal(
    c2[9].type === 'p' &&
      c2[9].text === 'تركوه ومضوا، والبكاء يتبعهم حتى ابتلعه الليل.'
  , true);

  const ch3 = arFile.chapters['walls-of-brass'];
  const c3 = ch3.content!;
  assert.equal(ch3.title, 'الفصل الثالث: أسوار النحاس');
  assert.equal(c3.length, 10);
  assert.equal(
    c3[9].type === 'p' &&
      c3[9].text ===
        'دخل موسى وفرسانه من الباب، وكانوا يمشون وهم يضعون أيديهم على أعينهم أولاً، حتى لا يخدعهم ما تحمله المدينة من سحر.'
  , true);

  const ch4 = arFile.chapters['queens-tablet'];
  const c4 = ch4.content!;
  assert.equal(ch4.title, 'الفصل الرابع: لوح الملكة');
  assert.equal(c4.length, 13);
  const verseBlock = c4.find((block) => block.type === 'verse');
  assert.deepEqual(verseBlock, {
    type: 'verse',
    lines: [
      'جمعتُ الذهبَ حتى ضاقَ قصري',
      'فما أغنى عن الجوعِ المآلُ',
      'وكنتُ أظنُّ أنَّ المُلكَ يبقى',
      'فبادَ المُلكُ وانقضتِ الرجالُ',
    ],
  });
  assert.equal(
    c4[12].type === 'p' &&
      c4[12].text ===
        'وقيل إن الخليفة أمر بعد ذلك أن يوزَّع من المال على المحتاجين أكثر مما فعل في كل سنينه السابقة.'
  , true);

  for (const lang of ['en', 'id', 'th'] as const) {
    const shell = await loadStoryLanguageFile('city-of-brass', lang);
    assert.ok(shell);
    assert.equal(shell.id, 'city-of-brass');
    assert.equal(shell.language, lang);
    assert.equal(Object.keys(shell.chapters).length, 4);
    assert.equal(shell.chapters['caliphs-order'].content!.length, 6);
    assert.equal(shell.chapters['stone-horseman'].content!.length, 10);
    assert.equal(shell.chapters['walls-of-brass'].content!.length, 10);
    assert.equal(shell.chapters['queens-tablet'].content!.length, 13);
    const translatedVerse = shell.chapters['queens-tablet'].content!.find((b) => b.type === 'verse');
    assert.ok(translatedVerse && translatedVerse.type === 'verse');
    assert.equal(translatedVerse.originalLines?.length, 4);
  }
});

test('loadModularStory resolves all 4 chapters cleanly with Arabic fallback and valid TTS queues', async () => {
  const arStory = await loadModularStory('city-of-brass', 'ar');
  assert.ok(arStory);
  assert.equal(arStory.chapters.length, 4);
  assert.equal(arStory.meta.notice?.ar, 'هذه حكاية من التراث الشعبي (ألف ليلة وليلة)، وليست نصاً شرعياً.');
  assert.equal(arStory.meta.sources, 'حكاية من ألف ليلة وليلة (إعادة صياغة أصلية)');

  for (const ch of arStory.chapters) {
    assert.equal(ch.descriptor.free, true);
    assert.equal(ch.isMissingContent, false);
    assert.equal(ch.isArabicFallback, false);
  }

  const speechCh4 = buildStorySpeechQueue(arStory.chapters[3].content, arStory.chapters[3].title);
  // title + sentence-split paragraph chunks + joined verse block = 23 speech items
  assert.equal(speechCh4.queue.length, 23);
  assert.equal(speechCh4.queue.some((item) => item.includes('جمعتُ الذهبَ حتى ضاقَ قصري')), true);

  for (const lang of ['en', 'id', 'th'] as const) {
    const localized = await loadModularStory('city-of-brass', lang);
    assert.ok(localized);
    assert.equal(localized.chapters.length, 4);
    assert.equal(localized.chapters[0].isArabicFallback, false);
    assert.equal(localized.chapters[0].textDirection, 'ltr');
    assert.notEqual(localized.chapters[3].title, 'الفصل الرابع: لوح الملكة');
  }
});

test('city-of-brass integrates with catalog, filters, Story of the Day, progress storage, and keeps legacy myth-city_copper intact', () => {
  const catalogItem = getContentItemById('city-of-brass');
  assert.ok(catalogItem);
  assert.equal(catalogItem.type, 'folklore');
  assert.equal(catalogItem.culture, 'Arabic (One Thousand and One Nights)');
  assert.equal(catalogItem.isPublicDomain, true);
  assert.equal(Boolean(catalogItem.isPremium), false);
  assert.deepEqual(catalogItem.region.lat, 25.0);
  assert.deepEqual(catalogItem.region.lng, -5.0);

  const folkloreFiltered = filterContentItems(CONTENT_CATALOG, { type: 'folklore' });
  assert.equal(folkloreFiltered.some((item) => item.id === 'city-of-brass'), true);

  const arabianFiltered = filterContentItems(CONTENT_CATALOG, { culture: 'arabian' });
  assert.equal(arabianFiltered.some((item) => item.id === 'city-of-brass'), true);

  const exactCultureFiltered = filterContentItems(CONTENT_CATALOG, {
    culture: 'Arabic (One Thousand and One Nights)',
  });
  assert.equal(exactCultureFiltered.some((item) => item.id === 'city-of-brass'), true);

  // Included in Story of the Day pool across calendar dates
  const publicPool = CONTENT_CATALOG.filter((item) => item.isPublicDomain);
  assert.equal(publicPool.some((item) => item.id === 'city-of-brass'), true);
  const sotdHits = Array.from({ length: publicPool.length }, (_, d) =>
    getStoryOfTheDay(CONTENT_CATALOG, new Date(Date.UTC(2026, 0, 1 + d)))?.id
  );
  assert.equal(sotdHits.includes('city-of-brass'), true);

  // Included in dailyMythScheduler featured rotation pool
  const seedEntry = getEntryById('city-of-brass');
  assert.ok(seedEntry);
  assert.equal(isEntryAvailable(seedEntry), true);
  const legacyEntry = getEntryById('myth-city_copper');
  assert.ok(legacyEntry);
  assert.equal(legacyEntry.id, 'myth-city_copper');

  const hitDays = Array.from({ length: 15 }, (_, d) => getFeaturedMythOfTheDay(undefined, new Date(2026, 0, 1 + d))?.id);
  assert.equal(hitDays.includes('city-of-brass'), true);

  // Progress persistence check
  storage.setLongFormChapterProgress('city-of-brass', 'queens-tablet', 3, 'الفصل الرابع: لوح الملكة', 14, 5);
  assert.equal(storage.getStoryParagraphIndex('city-of-brass', 'queens-tablet'), 5);
  assert.equal(storage.getLongFormResumeState('city-of-brass')?.lastChapterId, 'queens-tablet');
});

test('city-of-brass entities enforce no-duplicate / no-reused-image / no-historical-face / Qayrawan note and pass catalog validation', () => {
  const existingCity = getEntityById('city-of-brass');
  assert.ok(existingCity);
  assert.equal(existingCity.type, 'place');
  assert.equal(existingCity.image, '/images/entities/city-of-brass.webp');

  const stoneHorseman = getEntityById('stone-horseman');
  assert.ok(stoneHorseman);
  assert.equal(stoneHorseman.type, 'object');
  assert.equal(stoneHorseman.name.ar, 'الفارس الحجري');
  assert.equal(stoneHorseman.image, '/images/entities/stone-horseman.webp');

  const pillarJinn = getEntityById('pillar-jinn');
  assert.ok(pillarJinn);
  assert.equal(pillarJinn.type, 'creature');
  assert.equal(pillarJinn.name.ar, 'الجنّي في العمود الأسود');
  assert.equal(pillarJinn.image, '/images/entities/pillar-jinn.webp');

  const queenTadmur = getEntityById('queen-tadmur');
  assert.ok(queenTadmur);
  assert.equal(queenTadmur.type, 'hero');
  assert.equal(queenTadmur.name.ar, 'الملكة تدمر');
  assert.equal(queenTadmur.image, '/images/entities/queen-tadmur.webp');

  const imagelessNewIds = [
    { id: 'sheikh-abd-al-samad', type: 'hero', ar: 'الشيخ عبد الصمد' },
    { id: 'musa-ibn-nusayr', type: 'hero', ar: 'موسى بن نصير' },
  ] as const;

  for (const spec of imagelessNewIds) {
    const ent = getEntityById(spec.id);
    assert.ok(ent, `Missing entity ${spec.id}`);
    assert.equal(ent.type, spec.type);
    assert.equal(ent.name.ar, spec.ar);
    assert.equal(ent.image, '');
  }

  assert.equal(pillarJinn.related.includes('jinn'), true);
  assert.equal(pillarJinn.related.includes('marid'), true);
  assert.equal(pillarJinn.related.includes('ifrit'), true);

  const musa = getEntityById('musa-ibn-nusayr');
  assert.ok(musa?.note);
  assert.equal(musa.note.ar?.includes('القيروان'), true);
  assert.equal(musa.note.en?.includes('Qayrawan'), true);
  assert.equal(musa.note.id?.includes('Qairawan'), true);
  assert.equal(musa.note.th?.includes('กอยร็อวาน'), true);

  // Confirm no standalone Qayrawan entity was created and al-zabba remains distinct
  const allIds = new Set(ENTITIES.map((e) => e.id));
  assert.equal(allIds.has('qayrawan'), false);
  assert.equal(allIds.has('kairouan'), false);
  assert.equal(allIds.has('al-zabba'), true);

  const report = validateEntitiesAndContent();
  assert.equal(report.hasErrors, false);
});

test('city-of-brass map pin label and UI notice strings exist in all 4 locale files', () => {
  for (const lang of ['ar', 'en', 'id', 'th'] as const) {
    const raw = JSON.parse(fs.readFileSync(path.resolve(`src/locales/${lang}.json`), 'utf8'));
    assert.ok(raw.map?.pinRegions?.['city-of-brass']);
    assert.ok(raw.story?.dismissNotice);
    assert.ok(raw.story?.entityNoteLabel);
    assert.ok(raw.story?.entityAliasesLabel);
    assert.ok(raw.story?.entityOpenEntry);
  }
  const arLocale = JSON.parse(fs.readFileSync(path.resolve('src/locales/ar.json'), 'utf8'));
  assert.equal(arLocale.map.pinRegions['city-of-brass'], 'موقع أسطوري تقريبي');
});
