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
import {
  ENTITIES,
  getEntitiesForStory,
  getEntityById,
  resolveEntityId,
} from '../src/content/entityCatalog';
import { validateEntitiesAndContent } from '../src/content/entityValidation';
import { filterContentItems, getStoryOfTheDay } from '../src/utils/catalogFilters';
import { getFeaturedMythOfTheDay } from '../src/utils/dailyMythScheduler';
import { formatStoryBlocksPlainText } from '../src/utils/copyTemplates';
import { storage } from '../src/data/storage';

const SABA_DIR = path.resolve('src/content/stories/saba-marib');

test('saba-marib meta.json matches exact 4-chapter spec, folklore type, culture, sources, notice, and Marib coords', async () => {
  assert.equal(isModularStoryId('saba-marib'), true);
  assert.equal(resolveCanonicalId('saba-marib'), 'saba-marib');

  const meta = await loadStoryMeta('saba-marib');
  assert.ok(meta);
  assert.equal(meta.id, 'saba-marib');
  assert.equal(meta.type, 'folklore');
  assert.equal(meta.culture, 'Arabic (South Arabia)');
  assert.deepEqual(meta.tags, ['lost-city', 'dam', 'flood', 'gratitude', 'migration']);
  assert.deepEqual(meta.titles, {
    ar: 'سبأ ومأرب',
    en: 'Saba and the Marib Dam',
    id: 'Saba dan Bendungan Marib',
    th: 'สะบะอ์และเขื่อนมาริบ',
  });
  assert.equal(
    meta.sources,
    'آيات سورة سبأ (15-16)، وروايات تراثية في كتب الأخبار (تختلف في تفاصيلها)؛ وسد مأرب موقع أثري حقيقي في اليمن'
  );
  assert.deepEqual(meta.origin, {
    name: 'مأرب (موقع حقيقي)',
    lat: 15.4682,
    lng: 45.3256,
  });
  assert.equal(
    meta.notice?.ar,
    'الآيات من القرآن الكريم؛ أما تفاصيل الحكاية فروايات تراثية متداولة، وليست نصاً شرعياً.'
  );
  assert.ok(meta.notice?.en && meta.notice.en.length > 0);
  assert.ok(meta.notice?.id && meta.notice.id.length > 0);
  assert.ok(meta.notice?.th && meta.notice.th.length > 0);
  assert.equal(meta.isPremium, false);

  assert.deepEqual(meta.chapters, [
    {
      id: 'two-gardens',
      order: 1,
      free: true,
      entityIds: ['kingdom-of-saba', 'marib-dam', 'queen-bilqis', 'awwam-temple', 'incense-road'],
    },
    {
      id: 'rat-and-seeress',
      order: 2,
      free: true,
      entityIds: ['amr-ibn-amir', 'tarifa-the-seeress', 'the-dam-rat', 'marib-dam'],
    },
    {
      id: 'flood-of-arim',
      order: 3,
      free: true,
      entityIds: ['great-flood-of-arim', 'marib-dam', 'kingdom-of-saba'],
    },
    {
      id: 'scattered-hands',
      order: 4,
      free: true,
      entityIds: ['kingdom-of-saba', 'amr-ibn-amir', 'saba-dispersal'],
    },
  ]);
});

test('saba-marib ar.json preserves exact verbatim prose, distinct Quran blocks with empty translation, Ch2 break, and empty language shells', async () => {
  assert.ok(fs.existsSync(path.join(SABA_DIR, 'ar.json')));
  const arFile = await loadStoryLanguageFile('saba-marib', 'ar');
  assert.ok(arFile);
  assert.equal(arFile.id, 'saba-marib');
  assert.equal(arFile.language, 'ar');

  const ch1 = arFile.chapters['two-gardens'];
  const c1 = ch1.content!;
  assert.equal(ch1.title, 'الفصل الأول: جنّتان عن يمين وشمال');
  assert.equal(c1.length, 7);
  assert.equal(
    c1[0].type === 'p' &&
      c1[0].text.startsWith('في جنوب جزيرة العرب، حيث تتعانق الجبال الحمراء مع الصحراء الصفراء'),
    true
  );
  assert.deepEqual(c1[5], {
    type: 'quran',
    lines: [
      'لَقَدْ كَانَ لِسَبَإٍ فِي مَسْكَنِهِمْ آيَةٌ ۖ جَنَّتَانِ عَن يَمِينٍ وَشِمَالٍ ۖ كُلُوا مِن رِّزْقِ رَبِّكُمْ وَاشْكُرُوا لَهُ ۚ بَلْدَةٌ طَيِّبَةٌ وَرَبٌّ غَفُورٌ',
    ],
    source: 'سورة سبأ: 15',
    translation: '',
  });
  assert.equal(
    c1[6].type === 'p' &&
      c1[6].text === 'عاش الناس في نعمةٍ طويلة، حتى اعتادوا عليها كما يعتاد المرء على الهواء، فلا يذكره إلا حين ينقطع.',
    true
  );

  const ch2 = arFile.chapters['rat-and-seeress'];
  const c2 = ch2.content!;
  assert.equal(ch2.title, 'الفصل الثاني: الجرذ والكاهنة');
  assert.equal(c2.length, 12);
  assert.deepEqual(c2[7], { type: 'break' });
  assert.equal(
    c2[11].type === 'p' &&
      c2[11].text.endsWith('والجرذ في الركن البعيد لا يتوقف.'),
    true
  );

  const ch3 = arFile.chapters['flood-of-arim'];
  const c3 = ch3.content!;
  assert.equal(ch3.title, 'الفصل الثالث: سيل العرم');
  assert.equal(c3.length, 8);
  assert.deepEqual(c3[6], {
    type: 'quran',
    lines: ['فَأَعْرَضُوا فَأَرْسَلْنَا عَلَيْهِمْ سَيْلَ الْعَرِمِ'],
    source: 'سورة سبأ: 16',
    translation: '',
  });
  assert.equal(
    c3[7].type === 'p' &&
      c3[7].text.endsWith('صار يأكل حبّاً مُرّاً لا يُشبع.'),
    true
  );

  const ch4 = arFile.chapters['scattered-hands'];
  const c4 = ch4.content!;
  assert.equal(ch4.title, 'الفصل الرابع: أيدي سبأ');
  assert.equal(c4.length, 7);
  assert.equal(
    c4[1].type === 'p' &&
      c4[1].text.includes('سارت غسّان إلى الشام') &&
      c4[1].text.includes('الأوس والخزرج') &&
      c4[1].text.includes('لخم') &&
      c4[1].text.includes('الأزد') &&
      c4[1].text.includes('خزاعة'),
    true
  );
  assert.equal(
    c4[6].type === 'p' &&
      c4[6].text === 'وما زال السدّ في الوادي شاهداً بين الجبلين، ليقول لمن مرّ به: كل ما بُني قد يزول، وكل ما رُزق قد يُسحب، وما أقصر الطريق بين الخضرة والرمل.',
    true
  );

  for (const lang of ['en', 'id', 'th'] as const) {
    const shell = await loadStoryLanguageFile('saba-marib', lang);
    assert.ok(shell);
    assert.equal(shell.id, 'saba-marib');
    assert.equal(shell.language, lang);
    assert.equal(Object.keys(shell.chapters).length, 4);
    assert.equal(shell.chapters['two-gardens'].content!.length, 7);
    assert.equal(shell.chapters['rat-and-seeress'].content!.length, 12);
    assert.equal(shell.chapters['flood-of-arim'].content!.length, 8);
    assert.equal(shell.chapters['scattered-hands'].content!.length, 7);
    const ch1Q = shell.chapters['two-gardens'].content![5];
    assert.equal(ch1Q.type, 'quran');
    if (ch1Q.type === 'quran') {
      assert.equal(ch1Q.translation, '');
    }
  }
});

test('loadModularStory resolves all 4 chapters with Arabic fallback, valid TTS queues including Quran verses, and plain-text copy formatting', async () => {
  const arStory = await loadModularStory('saba-marib', 'ar');
  assert.ok(arStory);
  assert.equal(arStory.chapters.length, 4);
  assert.equal(
    arStory.meta.notice?.ar,
    'الآيات من القرآن الكريم؛ أما تفاصيل الحكاية فروايات تراثية متداولة، وليست نصاً شرعياً.'
  );

  for (const ch of arStory.chapters) {
    assert.equal(ch.descriptor.free, true);
    assert.equal(ch.isMissingContent, false);
    assert.equal(ch.isArabicFallback, false);
  }

  // Chapter 1: skips quran block at index 5 and emits sentence-aligned speech chunks
  const speechCh1 = buildStorySpeechQueue(arStory.chapters[0].content, arStory.chapters[0].title);
  assert.deepEqual(speechCh1.skippedQuranBlockIndices, [5]);
  assert.equal(speechCh1.blockToQueueIndex[5], undefined);
  assert.equal(
    speechCh1.queue.some((q) => q.includes('لَقَدْ كَانَ لِسَبَإٍ')),
    false
  );
  assert.ok(speechCh1.queue.length >= 7);

  // Chapter 2: skips break at index 7 as a silent pause item
  const speechCh2 = buildStorySpeechQueue(arStory.chapters[1].content, arStory.chapters[1].title);
  assert.ok(speechCh2.items.some((item) => item.isSilentPause && item.kind === 'break'));

  // Chapter 3: skips quran block at index 6
  const speechCh3 = buildStorySpeechQueue(arStory.chapters[2].content, arStory.chapters[2].title);
  assert.deepEqual(speechCh3.skippedQuranBlockIndices, [6]);
  assert.equal(
    speechCh3.queue.some((q) => q.includes('سَيْلَ الْعَرِمِ')),
    false
  );

  const plainCh1 = formatStoryBlocksPlainText(arStory.chapters[0].content);
  assert.ok(plainCh1.includes('﴿لَقَدْ كَانَ لِسَبَإٍ'));
  assert.ok(plainCh1.includes('(سورة سبأ: 15)'));

  for (const lang of ['en', 'id', 'th'] as const) {
    const localized = await loadModularStory('saba-marib', lang);
    assert.ok(localized);
    assert.equal(localized.chapters.length, 4);
    assert.equal(localized.chapters[0].isArabicFallback, false);
    assert.equal(localized.chapters[0].textDirection, 'ltr');
    assert.notEqual(localized.chapters[2].title, 'الفصل الثالث: سيل العرم');
  }
});

test('saba-marib integrates with catalog, filters, Story of the Day, and progress storage', () => {
  const catalogItem = getContentItemById('saba-marib');
  assert.ok(catalogItem);
  assert.equal(catalogItem.type, 'folklore');
  assert.equal(catalogItem.culture, 'Arabic (South Arabia)');
  assert.equal(catalogItem.isPublicDomain, true);
  assert.equal(Boolean(catalogItem.isPremium), false);
  assert.equal(catalogItem.image, '/images/stories/saba-marib.webp');
  assert.equal(catalogItem.region.lat, 15.4682);
  assert.equal(catalogItem.region.lng, 45.3256);

  const folkloreFiltered = filterContentItems(CONTENT_CATALOG, { type: 'folklore' });
  assert.equal(folkloreFiltered.some((item) => item.id === 'saba-marib'), true);

  const arabianFiltered = filterContentItems(CONTENT_CATALOG, { culture: 'arabian' });
  assert.equal(arabianFiltered.some((item) => item.id === 'saba-marib'), true);

  const exactCultureFiltered = filterContentItems(CONTENT_CATALOG, {
    culture: 'Arabic (South Arabia)',
  });
  assert.equal(exactCultureFiltered.some((item) => item.id === 'saba-marib'), true);

  const publicPool = CONTENT_CATALOG.filter((item) => item.isPublicDomain);
  assert.equal(publicPool.some((item) => item.id === 'saba-marib'), true);
  const sotdHits = Array.from({ length: publicPool.length }, (_, d) =>
    getStoryOfTheDay(CONTENT_CATALOG, new Date(Date.UTC(2026, 0, 1 + d)))?.id
  );
  assert.equal(sotdHits.includes('saba-marib'), true);

  const seedEntry = getEntryById('saba-marib');
  assert.ok(seedEntry);
  assert.equal(isEntryAvailable(seedEntry), true);

  const hitDays = Array.from({ length: 20 }, (_, d) =>
    getFeaturedMythOfTheDay(undefined, new Date(2026, 0, 1 + d))?.id
  );
  assert.equal(hitDays.includes('saba-marib'), true);

  storage.setLongFormChapterProgress(
    'saba-marib',
    'flood-of-arim',
    2,
    'الفصل الثالث: سيل العرم',
    8,
    3
  );
  assert.equal(storage.getStoryParagraphIndex('saba-marib', 'flood-of-arim'), 3);
  assert.equal(storage.getLongFormResumeState('saba-marib')?.lastChapterId, 'flood-of-arim');
});

test('saba-marib entities deduplicate via aliases + id-redirects, preserve neutral cards, record tribe notes, and pass validation', () => {
  // Aliases redirect to canonical records without duplicating entities
  assert.equal(resolveEntityId('kingdom-of-saba'), 'civ-saba');
  assert.equal(resolveEntityId('amr-ibn-amir'), 'amr-ibn-muzayqiya');
  assert.equal(resolveEntityId('queen-bilqis'), 'balqis');

  const allIds = new Set(ENTITIES.map((e) => e.id));
  assert.equal(allIds.has('kingdom-of-saba'), false);
  assert.equal(allIds.has('amr-ibn-amir'), false);
  assert.equal(allIds.has('queen-bilqis'), false);

  // Truly new entities (marib-dam with dedicated artwork; others neutral card)
  const newSpecs = [
    { id: 'marib-dam', type: 'place', ar: 'سدّ مأرب', en: 'The Marib Dam', idName: 'Bendungan Marib', th: 'เขื่อนมาริบ', expectedImage: '/images/entities/marib-dam.webp' },
    { id: 'great-flood-of-arim', type: 'concept', ar: 'سيل العرم', en: 'The Flood of al-Arim', idName: "Banjir Al-'Arim", th: 'อุทกภัยอัลอะริม', expectedImage: '/images/entities/great-flood-of-arim.webp' },
    { id: 'the-dam-rat', type: 'creature', ar: 'جرذ السدّ', en: 'The Rat of the Dam', idName: 'Tikus Bendungan', th: 'หนูแห่งเขื่อน', expectedImage: '/images/entities/the-dam-rat.webp' },
    { id: 'tarifa-the-seeress', type: 'hero', ar: 'طريفة الكاهنة', en: 'Tarifa the Seeress', idName: 'Tarifah sang Peramal', th: 'ตะรีฟะฮ์ ผู้ทำนาย', expectedImage: '/images/entities/tarifa-the-seeress.webp' },
    { id: 'awwam-temple', type: 'place', ar: 'معبد أوام (محرم بلقيس)', en: 'Awwam Temple (Mahram Bilqis)', idName: 'Kuil Awwam (Mahram Bilqis)', th: 'วิหารเอาวัม (มะฮ์ร็อม บิลกิส)', expectedImage: '/images/entities/awwam-temple.webp' },
    { id: 'incense-road', type: 'place', ar: 'طريق البخور', en: 'The Incense Road', idName: 'Jalur Kemenyan', th: 'เส้นทางเครื่องหอม', expectedImage: '/images/entities/incense-road.webp' },
    { id: 'saba-dispersal', type: 'concept', ar: 'تفرّق سبأ', en: 'Dispersion of Saba', idName: "Tersebarnya Kaum Saba'", th: 'การกระจัดกระจายของชาวสะบะอ์', expectedImage: '/images/entities/saba-dispersal.webp' },
  ] as const;

  for (const spec of newSpecs) {
    const ent = getEntityById(spec.id);
    assert.ok(ent, `Missing entity ${spec.id}`);
    assert.equal(ent.type, spec.type);
    assert.equal(ent.name.ar, spec.ar);
    assert.equal(ent.name.en, spec.en);
    assert.equal(ent.name.id, spec.idName);
    assert.equal(ent.name.th, spec.th);
    assert.equal(ent.image, spec.expectedImage);
  }

  for (const artId of ['balqis', 'awwam-temple', 'incense-road', 'saba-dispersal']) {
    assert.ok(
      fs.existsSync(path.resolve(`public/images/entities/${artId}.webp`)),
      `Missing regular WebP for ${artId}`
    );
    assert.ok(
      fs.existsSync(path.resolve(`public/images/entities/full/${artId}.webp`)),
      `Missing full-res WebP for ${artId}`
    );
  }

  // Story entity lookup resolves redirected + new entities seamlessly
  const storyEntities = getEntitiesForStory('saba-marib').map((e) => e.id);
  for (const id of [
    'civ-saba',
    'marib-dam',
    'balqis',
    'awwam-temple',
    'incense-road',
    'amr-ibn-muzayqiya',
    'tarifa-the-seeress',
    'the-dam-rat',
    'great-flood-of-arim',
    'saba-dispersal',
  ]) {
    assert.equal(storyEntities.includes(id), true, `Expected ${id} in saba-marib entities`);
  }

  // Tribe migration notes documented as plain text on existing entities (no separate tribe entities)
  const amr = getEntityById('amr-ibn-muzayqiya');
  const saba = getEntityById('civ-saba');
  const ghassan = getEntityById('civ-ghassan');
  const lakhm = getEntityById('civ-lakhm');
  assert.ok(amr?.note?.ar && amr.note.ar.includes('الأزد') && amr.note.ar.includes('الأوس والخزرج') && amr.note.ar.includes('خزاعة'));
  assert.ok(saba?.note?.ar && saba.note.ar.includes('غسّان') && saba.note.ar.includes('لخم'));
  assert.ok(ghassan?.note?.ar && ghassan.note.ar.includes('سبأ'));
  assert.ok(lakhm?.note?.ar && lakhm.note.ar.includes('سبأ'));

  const report = validateEntitiesAndContent();
  assert.equal(report.hasErrors, false, `Validation errors: ${JSON.stringify(report)}`);
});

test('saba-marib map pin and quranVerseLabel exist in all 4 locale files', () => {
  for (const lang of ['ar', 'en', 'id', 'th'] as const) {
    const raw = JSON.parse(fs.readFileSync(path.resolve(`src/locales/${lang}.json`), 'utf8'));
    assert.ok(raw.map?.pinRegions?.['saba-marib'], `Missing map pin for ${lang}`);
    assert.ok(raw.story?.quranVerseLabel, `Missing story.quranVerseLabel for ${lang}`);
  }
  const arLocale = JSON.parse(fs.readFileSync(path.resolve('src/locales/ar.json'), 'utf8'));
  assert.equal(arLocale.map.pinRegions['saba-marib'], 'مأرب (موقع حقيقي)');
});
