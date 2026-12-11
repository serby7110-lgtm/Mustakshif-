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
import { getEntriesByCategory, getEntryById } from '../src/data/seed';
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

const SAMAWAL_DIR = path.resolve('src/content/stories/samawal');

test('samawal meta.json matches exact 4-chapter spec, story type, culture, sources, notice, and Tayma coords', async () => {
  assert.equal(isModularStoryId('samawal'), true);
  assert.equal(resolveCanonicalId('samawal'), 'samawal');

  const meta = await loadStoryMeta('samawal');
  assert.ok(meta);
  assert.equal(meta.id, 'samawal');
  assert.equal(meta.type, 'story');
  assert.equal(meta.culture, 'Arabic (Pre-Islamic Arabia, Tayma)');
  assert.deepEqual(meta.tags, ['loyalty', 'trust', 'honor', 'siege', 'pre-islamic']);
  assert.deepEqual(meta.titles, {
    ar: 'السموأل بن عادياء',
    en: "Samaw'al ibn Adiya",
    id: "Samau'al bin 'Adiya",
    th: 'สะมะวัล อิบน์ อะดียา',
  });
  assert.equal(
    meta.sources,
    'روايات من كتب الأدب والأخبار القديمة (تختلف في بعض التفاصيل)؛ وتيماء موقع أثري حقيقي في شمال الحجاز'
  );
  assert.deepEqual(meta.origin, {
    name: 'تيماء (موقع حقيقي)',
    lat: 27.628,
    lng: 38.544,
  });
  assert.equal(
    meta.notice?.ar,
    'حكاية من كتب الأدب والأخبار القديمة، وتختلف الروايات في بعض تفاصيلها.'
  );
  assert.ok(meta.notice?.en && meta.notice.en.length > 0);
  assert.ok(meta.notice?.id && meta.notice.id.length > 0);
  assert.ok(meta.notice?.th && meta.notice.th.length > 0);
  assert.equal(meta.isPremium, false);

  assert.deepEqual(meta.chapters, [
    {
      id: 'fortress-of-ablaq',
      order: 1,
      free: true,
      entityIds: ['tayma', 'al-ablaq-fortress', 'samawal-ibn-adiya'],
    },
    {
      id: 'the-trust',
      order: 2,
      free: true,
      entityIds: ['imru-al-qais', 'trusted-armor', 'samawal-ibn-adiya'],
    },
    {
      id: 'the-siege',
      order: 3,
      free: true,
      entityIds: ['al-harith-ibn-abi-shamir', 'al-ablaq-fortress', 'samawal-ibn-adiya'],
    },
    {
      id: 'faithful-one',
      order: 4,
      free: true,
      entityIds: ['samawal-ibn-adiya', 'trusted-armor'],
    },
  ]);
});

test('samawal ar.json preserves exact verbatim prose, Ch4 verse block, and empty language shells', async () => {
  assert.ok(fs.existsSync(path.join(SAMAWAL_DIR, 'ar.json')));
  const arFile = await loadStoryLanguageFile('samawal', 'ar');
  assert.ok(arFile);
  assert.equal(arFile.id, 'samawal');
  assert.equal(arFile.language, 'ar');

  const ch1 = arFile.chapters['fortress-of-ablaq'];
  const c1 = ch1.content!;
  assert.equal(ch1.title, 'الفصل الأول: حصن الأبلق');
  assert.equal(c1.length, 4);
  assert.equal(
    c1[0].type === 'p' &&
      c1[0].text.startsWith('في شمال جزيرة العرب، حيث تتحول الصحراء الواسعة إلى واحةٍ خضراء'),
    true
  );
  assert.equal(
    c1[3].type === 'p' &&
      c1[3].text.endsWith('قالوا: «يُترك عند السموأل».'),
    true
  );

  const ch2 = arFile.chapters['the-trust'];
  const c2 = ch2.content!;
  assert.equal(ch2.title, 'الفصل الثاني: الأمانة');
  assert.equal(c2.length, 7);
  assert.equal(
    c2[0].type === 'p' &&
      c2[0].text.includes('الأمير الشاعر من كِندة'),
    true
  );
  assert.equal(
    c2[6].type === 'p' &&
      c2[6].text === 'وبقيت الدروع في الأبلق، ينتظرها صاحبها الذي لن يأتي.',
    true
  );

  const ch3 = arFile.chapters['the-siege'];
  const c3 = ch3.content!;
  assert.equal(ch3.title, 'الفصل الثالث: الحصار');
  assert.equal(c3.length, 11);
  assert.equal(
    c3[0].type === 'p' &&
      c3[0].text.includes('الحارث بن أبي شمر الغسّاني'),
    true
  );
  assert.equal(
    c3[10].type === 'p' &&
      c3[10].text.endsWith('وغادر تيماء وفي صدره شيءٌ يشبه الخجل.'),
    true
  );

  const ch4 = arFile.chapters['faithful-one'];
  const c4 = ch4.content!;
  assert.equal(ch4.title, 'الفصل الرابع: الوفيّ');
  assert.equal(c4.length, 6);
  assert.deepEqual(c4[4], {
    type: 'verse',
    lines: [
      'إذا ما ضاقَ بالمرءِ الرجاءُ',
      'فليسَ له سوى الشرفِ العزاءُ',
      'وما الأموالُ إلا ما تبقّى',
      'من الذكرى إذا فنيَ البقاءُ',
    ],
  });
  assert.equal(
    c4[5].type === 'p' &&
      c4[5].text.endsWith('لأن صاحبها لا يرى غير ذلك.'),
    true
  );

  for (const lang of ['en', 'id', 'th'] as const) {
    const shell = await loadStoryLanguageFile('samawal', lang);
    assert.ok(shell);
    assert.equal(shell.id, 'samawal');
    assert.equal(shell.language, lang);
    assert.equal(Object.keys(shell.chapters).length, 4);
    assert.equal(shell.chapters['fortress-of-ablaq'].content!.length, 4);
    assert.equal(shell.chapters['the-trust'].content!.length, 7);
    assert.equal(shell.chapters['the-siege'].content!.length, 11);
    assert.equal(shell.chapters['faithful-one'].content!.length, 6);
    const verseBlock = shell.chapters['faithful-one'].content![4];
    assert.equal(verseBlock.type, 'verse');
    if (verseBlock.type === 'verse') {
      assert.equal(Array.isArray(verseBlock.originalLines), true);
      assert.equal(verseBlock.originalLines?.length, 4);
    }
  }
});

test('loadModularStory resolves samawal chapters across languages, valid TTS queues including verse, and copy formatting', async () => {
  const arStory = await loadModularStory('samawal', 'ar');
  assert.ok(arStory);
  assert.equal(arStory.chapters.length, 4);
  assert.equal(
    arStory.meta.notice?.ar,
    'حكاية من كتب الأدب والأخبار القديمة، وتختلف الروايات في بعض تفاصيلها.'
  );

  for (const ch of arStory.chapters) {
    assert.equal(ch.descriptor.free, true);
    assert.equal(ch.isMissingContent, false);
    assert.equal(ch.isArabicFallback, false);
  }

  // Chapter 4: title + sentence-split paragraph chunks + verse block
  const speechCh4 = buildStorySpeechQueue(arStory.chapters[3].content, arStory.chapters[3].title);
  assert.equal(speechCh4.queue.length, 12);
  assert.equal(speechCh4.queue.some((q) => q.includes('إذا ما ضاقَ بالمرءِ الرجاءُ')), true);

  const plainCh4 = formatStoryBlocksPlainText(arStory.chapters[3].content);
  assert.ok(plainCh4.includes('إذا ما ضاقَ بالمرءِ الرجاءُ'));

  for (const lang of ['en', 'id', 'th'] as const) {
    const localized = await loadModularStory('samawal', lang);
    assert.ok(localized);
    assert.equal(localized.chapters.length, 4);
    assert.equal(localized.chapters[0].isArabicFallback, false);
    assert.equal(localized.chapters[0].textDirection, 'ltr');
    assert.notEqual(localized.chapters[2].title, 'الفصل الثالث: الحصار');
  }
});

test('samawal integrates with catalog, filters (type: story, culture: Arabic), Story of the Day, and progress storage', () => {
  const catalogItem = getContentItemById('samawal');
  assert.ok(catalogItem);
  assert.equal(catalogItem.type, 'story');
  assert.equal(catalogItem.culture, 'Arabic (Pre-Islamic Arabia, Tayma)');
  assert.equal(catalogItem.isPublicDomain, true);
  assert.equal(Boolean(catalogItem.isPremium), false);
  assert.equal(catalogItem.image, '/images/stories/samawal.webp');
  assert.equal(catalogItem.region.lat, 27.628);
  assert.equal(catalogItem.region.lng, 38.544);

  const storyFiltered = filterContentItems(CONTENT_CATALOG, { type: 'story' });
  assert.equal(storyFiltered.some((item) => item.id === 'samawal'), true);

  const arabianFiltered = filterContentItems(CONTENT_CATALOG, { culture: 'arabian' });
  assert.equal(arabianFiltered.some((item) => item.id === 'samawal'), true);

  const exactCultureFiltered = filterContentItems(CONTENT_CATALOG, {
    culture: 'Arabic (Pre-Islamic Arabia, Tayma)',
  });
  assert.equal(exactCultureFiltered.some((item) => item.id === 'samawal'), true);

  const publicPool = CONTENT_CATALOG.filter((item) => item.isPublicDomain);
  assert.equal(publicPool.some((item) => item.id === 'samawal'), true);
  const sotdHits = Array.from({ length: publicPool.length }, (_, d) =>
    getStoryOfTheDay(CONTENT_CATALOG, new Date(Date.UTC(2026, 0, 1 + d)))?.id
  );
  assert.equal(sotdHits.includes('samawal'), true);

  const seedEntry = getEntryById('samawal');
  assert.ok(seedEntry);
  assert.equal(isEntryAvailable(seedEntry), true);

  const hitDays = Array.from({ length: 24 }, (_, d) =>
    getFeaturedMythOfTheDay(undefined, new Date(2026, 0, 1 + d))?.id
  );
  assert.equal(hitDays.includes('samawal'), true);

  storage.setLongFormChapterProgress(
    'samawal',
    'the-siege',
    2,
    'الفصل الثالث: الحصار',
    75,
    6
  );
  assert.equal(storage.getStoryParagraphIndex('samawal', 'the-siege'), 6);
  assert.equal(storage.getLongFormResumeState('samawal')?.lastChapterId, 'the-siege');
});

test('samawal entities deduplicate samawal-ibn-adiya -> al-samawal, preserve neutral cards, and pass validation', () => {
  assert.equal(resolveEntityId('samawal-ibn-adiya'), 'al-samawal');

  const allIds = new Set(ENTITIES.map((e) => e.id));
  assert.equal(allIds.has('samawal-ibn-adiya'), false);

  const existingSamawal = getEntityById('al-samawal');
  assert.ok(existingSamawal);
  assert.equal(existingSamawal.image, '/images/entities/al-samawal.webp');
  assert.equal(existingSamawal.aliases.ar.includes('السموأل بن عاديا'), true);
  assert.equal(existingSamawal.aliases.en.includes("Samaw'al ibn Adiya"), true);

  const newSpecs = [
    { id: 'tayma', type: 'place', ar: 'تيماء', en: 'Tayma', idName: 'Tayma', th: 'ไตมา', expectedImage: '' },
    { id: 'al-ablaq-fortress', type: 'place', ar: 'حصن الأبلق', en: 'The Fortress of al-Ablaq', idName: 'Benteng Al-Ablaq', th: 'ป้อมอัลอับลัก', expectedImage: '/images/entities/al-ablaq-fortress.webp' },
    { id: 'imru-al-qais', type: 'hero', ar: 'امرؤ القيس', en: "Imru' al-Qais", idName: "Imru' al-Qais", th: 'อิมรุอุลก็อยส์', expectedImage: '/images/entities/imru-al-qais.webp' },
    { id: 'al-harith-ibn-abi-shamir', type: 'hero', ar: 'الحارث بن أبي شمر الغسّاني', en: 'Al-Harith ibn Abi Shamir al-Ghassani', idName: 'Al-Harits bin Abi Syamir', th: 'อัล-ฮาริษ อิบน์ อบี ชะมิร', expectedImage: '/images/entities/al-harith-ibn-abi-shamir.webp' },
    { id: 'trusted-armor', type: 'object', ar: 'دروع الأمانة', en: 'The Entrusted Armor', idName: 'Baju Zirah Amanah', th: 'เกราะที่ฝากไว้', expectedImage: '/images/entities/trusted-armor.webp' },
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

  const storyEntities = getEntitiesForStory('samawal').map((e) => e.id);
  for (const id of [
    'tayma',
    'al-ablaq-fortress',
    'al-samawal',
    'imru-al-qais',
    'trusted-armor',
    'al-harith-ibn-abi-shamir',
  ]) {
    assert.equal(storyEntities.includes(id), true, `Expected ${id} in samawal entities`);
  }

  const report = validateEntitiesAndContent();
  assert.equal(report.hasErrors, false, `Validation errors: ${JSON.stringify(report)}`);
});

test('samawal map pin and al-Ablaq uncertainty note exist in all 4 locale files', () => {
  for (const lang of ['ar', 'en', 'id', 'th'] as const) {
    const raw = JSON.parse(fs.readFileSync(path.resolve(`src/locales/${lang}.json`), 'utf8'));
    assert.ok(raw.map?.pinRegions?.samawal, `Missing map pin for ${lang}`);
    assert.ok(raw.map?.pinNotes?.samawal, `Missing map pin note for ${lang}`);
  }
  const arLocale = JSON.parse(fs.readFileSync(path.resolve('src/locales/ar.json'), 'utf8'));
  assert.equal(arLocale.map.pinRegions.samawal, 'تيماء (موقع حقيقي)');
  assert.ok(arLocale.map.pinNotes.samawal.includes('الأبلق'));
});

test('samawal appears under Kings & Queens (kings) and consolidates legacy myth-al-samawal without duplicate cards', () => {
  assert.equal(resolveCanonicalId('myth-al-samawal'), 'samawal');
  assert.equal(getEntryById('myth-al-samawal')?.id, 'samawal');

  const kingsEntries = getEntriesByCategory('kings');
  assert.equal(kingsEntries.length, 6);
  assert.equal(kingsEntries.some((entry) => entry.id === 'samawal'), true);
  assert.equal(kingsEntries.some((entry) => entry.id === 'myth-al-samawal'), false);

  const personalitiesEntries = getEntriesByCategory('personalities');
  assert.equal(personalitiesEntries.some((entry) => entry.id === 'samawal'), false);

  const samawalEntry = getEntryById('samawal');
  assert.ok(samawalEntry);
  assert.equal(samawalEntry.category, 'kings');
  assert.equal(samawalEntry.related.includes('myth-al-samawal'), false);
  assert.equal(samawalEntry.related.includes('samawal'), false);
});

