import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { buildStorySpeechQueue, resolveChapterIllustrations } from '../src/content/storyParser';
import {
  isModularStoryId,
  loadStoryMeta,
  loadStoryLanguageFile,
  loadModularStory,
} from '../src/content/storyLoader';
import { CONTENT_CATALOG, getContentItemById } from '../src/content/catalog';
import { getAllEntries, getEntryById } from '../src/data/seed';
import { isEntryAvailable, resolveCanonicalId } from '../src/data/types';
import { getEntityById, ENTITIES, resolveEntityId } from '../src/content/entityCatalog';
import { validateEntitiesAndContent } from '../src/content/entityValidation';
import { filterContentItems, getStoryOfTheDay } from '../src/utils/catalogFilters';
import { getFeaturedMythOfTheDay } from '../src/utils/dailyMythScheduler';
import { storage } from '../src/data/storage';

const ZOHRA_DIR = path.resolve('src/content/stories/zohra-and-the-ghoula');

test('zohra-and-the-ghoula meta.json matches exact 3-chapter spec, folklore type, culture, sources, notice, and coords', async () => {
  assert.equal(isModularStoryId('zohra-and-the-ghoula'), true);
  assert.equal(resolveCanonicalId('zohra-and-the-ghoula'), 'zohra-and-the-ghoula');

  const meta = await loadStoryMeta('zohra-and-the-ghoula');
  assert.ok(meta);
  assert.equal(meta.id, 'zohra-and-the-ghoula');
  assert.equal(meta.type, 'folklore');
  assert.equal(meta.culture, 'Maghrebi (Tunisia)');
  assert.deepEqual(meta.tags, ['ghoul', 'cistern', 'riddles', 'drought', 'courage']);
  assert.deepEqual(meta.titles, {
    ar: 'زهرة والغولة',
    en: 'Zohra and the Ghoula',
    id: 'Zohra dan Sang Ghoula',
    th: 'ซอห์ราและกูลาห์',
  });
  assert.equal(meta.sources, 'حكاية على روح الفلكلور المغاربي (صياغة أصلية)');
  assert.deepEqual(meta.origin, {
    name: 'قرية خيالية على الساحل التونسي',
    lat: 34.74,
    lng: 10.76,
  });
  assert.equal(
    meta.notice?.ar,
    'حكاية على روح الفلكلور المغاربي، من صياغة أصلية.'
  );
  assert.ok(meta.notice?.en && meta.notice.en.length > 0);
  assert.ok(meta.notice?.id && meta.notice.id.length > 0);
  assert.ok(meta.notice?.th && meta.notice.th.length > 0);
  assert.equal(meta.isPremium, false);

  assert.deepEqual(meta.chapters, [
    {
      id: 'the-cistern',
      order: 1,
      free: true,
      entityIds: ['umm-al-zaytoun-village', 'old-cistern', 'zohra'],
    },
    {
      id: 'below-the-water',
      order: 2,
      free: true,
      entityIds: ['old-cistern', 'ghoula', 'jars-of-names', 'zohra'],
    },
    {
      id: 'three-riddles',
      order: 3,
      free: true,
      entityIds: ['ghoula', 'jars-of-names', 'zohra'],
    },
  ]);

  // All 4 non-cover artwork pieces live inside the chapters of zohra-and-the-ghoula
  const ch1Ill = resolveChapterIllustrations(meta, 'the-cistern');
  assert.equal(ch1Ill.top.length, 1);
  assert.equal(ch1Ill.top[0].src, '/images/entities/umm-al-zaytoun-village.webp');
  assert.equal(ch1Ill.top[0].aspect, '16:9');
  assert.equal(ch1Ill.byAfterBlock.get(5)?.length, 1);
  assert.equal(ch1Ill.byAfterBlock.get(5)?.[0].src, '/images/entities/old-cistern.webp');
  assert.equal(ch1Ill.byAfterBlock.get(5)?.[0].aspect, '16:9');

  const ch2Ill = resolveChapterIllustrations(meta, 'below-the-water');
  assert.equal(ch2Ill.top.length, 1);
  assert.equal(ch2Ill.top[0].src, '/images/entities/zohra.webp');
  assert.equal(ch2Ill.top[0].aspect, '3:4');

  const ch3Ill = resolveChapterIllustrations(meta, 'three-riddles');
  assert.equal(ch3Ill.top.length, 1);
  assert.equal(ch3Ill.top[0].src, '/images/entities/ghoula.webp');
  assert.equal(ch3Ill.top[0].aspect, '3:4');
  assert.equal(ch3Ill.byAfterBlock.get(20)?.length, 1);
  assert.equal(ch3Ill.byAfterBlock.get(20)?.[0].src, '/images/stories/zahra-luminous-tale.webp');
  assert.equal(ch3Ill.byAfterBlock.get(20)?.[0].aspect, '16:9');
  assert.equal(ch3Ill.byAfterBlock.get(23)?.length, 1);
  assert.equal(ch3Ill.byAfterBlock.get(23)?.[0].src, '/images/stories/zahra-salim-return.webp');
  assert.equal(ch3Ill.byAfterBlock.get(23)?.[0].aspect, '16:9');

  // Legacy chapterImages format (e.g. amr) continues resolving cleanly
  const legacyIll = resolveChapterIllustrations(
    { chapterImages: { 'the-duel': '/images/stories/amr-the-duel.webp' } },
    'the-duel',
    'المبارزة'
  );
  assert.equal(legacyIll.top.length, 1);
  assert.equal(legacyIll.top[0].aspect, '3:4');
});

test('zohra-and-the-ghoula ar.json preserves exact verbatim prose, Chapter 1 break block, and empty language shells', async () => {
  assert.ok(fs.existsSync(path.join(ZOHRA_DIR, 'ar.json')));
  const arFile = await loadStoryLanguageFile('zohra-and-the-ghoula', 'ar');
  assert.ok(arFile);
  assert.equal(arFile.id, 'zohra-and-the-ghoula');
  assert.equal(arFile.language, 'ar');

  const ch1 = arFile.chapters['the-cistern'];
  const c1 = ch1.content!;
  assert.equal(ch1.title, 'الفصل الأول: الماجل');
  assert.equal(c1.length, 16);
  assert.equal(
    c1[0].type === 'p' &&
      c1[0].text.startsWith('كان يا ما كان، في قديم الزمان وسالف العصر والأوان، قريةٌ صغيرة قرب البحر'),
    true
  );
  assert.deepEqual(c1[5], { type: 'break' });
  assert.equal(
    c1[15].type === 'p' &&
      c1[15].text === 'أخذتهما زهرة، وقبّلت يد العجوز، وخرجت في وقت الغروب.',
    true
  );

  const ch2 = arFile.chapters['below-the-water'];
  const c2 = ch2.content!;
  assert.equal(ch2.title, 'الفصل الثاني: تحت الماء');
  assert.equal(c2.length, 16);
  assert.equal(
    c2[0].type === 'p' &&
      c2[0].text.startsWith('وقفت زهرة عند فم الماجل والشمس تنطفئ خلفها.'),
    true
  );
  assert.equal(
    c2[15].type === 'p' &&
      c2[15].text === 'أحسّت زهرة بأن قدميها تتجمّدان، لكنها قالت: «اسألي».',
    true
  );

  const ch3 = arFile.chapters['three-riddles'];
  const c3 = ch3.content!;
  assert.equal(ch3.title, 'الفصل الثالث: ثلاثة ألغاز');
  assert.equal(c3.length, 25);
  assert.equal(
    c3[11].type === 'p' &&
      c3[11].text.includes('كنتُ امرأةً من هذه الأرض، واسمي ضاوية.'),
    true
  );
  assert.equal(
    c3[24].type === 'p' &&
      c3[24].text ===
        'وانتهت الحكاية، ولكل حكايةٍ نهاية، إلا ما كان فيها من حزنٍ لا يُجيب أحدٌ نداءه.',
    true
  );

  for (const lang of ['en', 'id', 'th'] as const) {
    const shell = await loadStoryLanguageFile('zohra-and-the-ghoula', lang);
    assert.ok(shell);
    assert.equal(shell.id, 'zohra-and-the-ghoula');
    assert.equal(shell.language, lang);
    assert.equal(Object.keys(shell.chapters).length, 3);
    assert.equal(shell.chapters['the-cistern'].content!.length, 16);
    assert.deepEqual(shell.chapters['the-cistern'].content![5], { type: 'break' });
    assert.equal(shell.chapters['below-the-water'].content!.length, 16);
    assert.equal(shell.chapters['three-riddles'].content!.length, 25);
  }
});

test('loadModularStory resolves all 3 chapters with Arabic fallback and valid TTS queues', async () => {
  const arStory = await loadModularStory('zohra-and-the-ghoula', 'ar');
  assert.ok(arStory);
  assert.equal(arStory.chapters.length, 3);
  assert.equal(arStory.meta.notice?.ar, 'حكاية على روح الفلكلور المغاربي، من صياغة أصلية.');
  assert.equal(arStory.meta.sources, 'حكاية على روح الفلكلور المغاربي (صياغة أصلية)');

  for (const ch of arStory.chapters) {
    assert.equal(ch.descriptor.free, true);
    assert.equal(ch.isMissingContent, false);
    assert.equal(ch.isArabicFallback, false);
  }

  // Chapter 1 splits paragraphs into <=200-char sentence chunks + preserves break pause
  const speechCh1 = buildStorySpeechQueue(arStory.chapters[0].content, arStory.chapters[0].title);
  assert.ok(speechCh1.queue.length >= 16);
  assert.equal(
    speechCh1.items.some((item) => item.isSilentPause && item.kind === 'break'),
    true
  );

  const speechCh3 = buildStorySpeechQueue(arStory.chapters[2].content, arStory.chapters[2].title);
  assert.ok(speechCh3.queue.length >= 26);

  for (const lang of ['en', 'id', 'th'] as const) {
    const localized = await loadModularStory('zohra-and-the-ghoula', lang);
    assert.ok(localized);
    assert.equal(localized.chapters.length, 3);
    assert.equal(localized.chapters[0].isArabicFallback, false);
    assert.equal(localized.chapters[0].textDirection, 'ltr');
    assert.notEqual(localized.chapters[2].title, 'الفصل الثالث: ثلاثة ألغاز');
  }
});

test('zohra-and-the-ghoula integrates with catalog, filters, Story of the Day, and progress storage', () => {
  const catalogItem = getContentItemById('zohra-and-the-ghoula');
  assert.ok(catalogItem);
  assert.equal(catalogItem.type, 'folklore');
  assert.equal(catalogItem.culture, 'Maghrebi (Tunisia)');
  assert.equal(catalogItem.isPublicDomain, true);
  assert.equal(Boolean(catalogItem.isPremium), false);
  assert.equal(catalogItem.image, '/images/stories/zohra-and-the-ghoula.webp');
  assert.deepEqual(catalogItem.region.lat, 34.74);
  assert.deepEqual(catalogItem.region.lng, 10.76);

  const folkloreFiltered = filterContentItems(CONTENT_CATALOG, { type: 'folklore' });
  assert.equal(folkloreFiltered.some((item) => item.id === 'zohra-and-the-ghoula'), true);

  const maghrebiFiltered = filterContentItems(CONTENT_CATALOG, { culture: 'Maghrebi' });
  assert.equal(maghrebiFiltered.some((item) => item.id === 'zohra-and-the-ghoula'), true);

  const exactCultureFiltered = filterContentItems(CONTENT_CATALOG, {
    culture: 'Maghrebi (Tunisia)',
  });
  assert.equal(exactCultureFiltered.some((item) => item.id === 'zohra-and-the-ghoula'), true);

  const publicPool = CONTENT_CATALOG.filter((item) => item.isPublicDomain);
  assert.equal(publicPool.some((item) => item.id === 'zohra-and-the-ghoula'), true);
  const sotdHits = Array.from({ length: publicPool.length }, (_, d) =>
    getStoryOfTheDay(CONTENT_CATALOG, new Date(Date.UTC(2026, 0, 1 + d)))?.id
  );
  assert.equal(sotdHits.includes('zohra-and-the-ghoula'), true);

  const seedEntry = getEntryById('zohra-and-the-ghoula');
  assert.ok(seedEntry);
  assert.equal(isEntryAvailable(seedEntry), true);

  const hitDays = Array.from({ length: 16 }, (_, d) =>
    getFeaturedMythOfTheDay(undefined, new Date(2026, 0, 1 + d))?.id
  );
  assert.equal(hitDays.includes('zohra-and-the-ghoula'), true);

  storage.setLongFormChapterProgress(
    'zohra-and-the-ghoula',
    'three-riddles',
    2,
    'الفصل الثالث: ثلاثة ألغاز',
    25,
    10
  );
  assert.equal(storage.getStoryParagraphIndex('zohra-and-the-ghoula', 'three-riddles'), 10);
  assert.equal(storage.getLongFormResumeState('zohra-and-the-ghoula')?.lastChapterId, 'three-riddles');

  // Ensure none of the 5 illustration IDs were added as standalone stories
  const forbiddenStandaloneStoryIds = new Set([
    'zahra-ghoula-cover',
    'umm-al-zaytoun-village',
    'old-majel',
    'old-cistern',
    'zahra',
    'zohra',
    'al-ghoula',
    'ghoula',
    'zahra-luminous-tale',
    'zahra-salim-return',
  ]);
  for (const item of CONTENT_CATALOG) {
    assert.equal(forbiddenStandaloneStoryIds.has(item.id), false, `Unexpected standalone catalog story: ${item.id}`);
  }
  for (const entry of getAllEntries()) {
    assert.equal(forbiddenStandaloneStoryIds.has(entry.id), false, `Unexpected standalone entry: ${entry.id}`);
  }
});

test('zohra-and-the-ghoula entities enforce no-duplicates, unique WebP images, ghoul links, and pass validation', () => {
  const specs = [
    { id: 'umm-al-zaytoun-village', type: 'place', ar: 'قرية أمّ الزيتون', en: 'Umm al-Zaytun Village', idName: 'Desa Umm al-Zaitun', th: 'หมู่บ้านอุมมุซซัยตูน', expectedImage: '/images/entities/umm-al-zaytoun-village.webp' },
    { id: 'ghoula', type: 'creature', ar: 'الغولة', en: 'The Ghoula', idName: 'Ghoula (Hantu Maghribi)', th: 'กูลาห์', expectedImage: '/images/entities/ghoula.webp' },
    { id: 'old-cistern', type: 'place', ar: 'الماجل القديم', en: 'The Old Cistern (Majel)', idName: 'Majel (Waduk Kuno)', th: 'บ่อเก็บน้ำโบราณ (มาเจล)', expectedImage: '/images/entities/old-cistern.webp' },
    { id: 'jars-of-names', type: 'object', ar: 'جرار الأسماء', en: 'The Jars of Names', idName: 'Guci Nama', th: 'โถเก็บชื่อ', expectedImage: '/images/entities/jars-of-names.webp' },
    { id: 'zohra', type: 'hero', ar: 'زهرة', en: 'Zohra', idName: 'Zohra', th: 'ซอห์รา', expectedImage: '/images/entities/zohra.webp' },
  ] as const;

  for (const spec of specs) {
    const ent = getEntityById(spec.id);
    assert.ok(ent, `Missing entity ${spec.id}`);
    assert.equal(ent.type, spec.type);
    assert.equal(ent.name.ar, spec.ar);
    assert.equal(ent.name.en, spec.en);
    assert.equal(ent.name.id, spec.idName);
    assert.equal(ent.name.th, spec.th);
    assert.equal(ent.image, spec.expectedImage);
  }

  const ghoula = getEntityById('ghoula');
  assert.ok(ghoula);
  assert.equal(ghoula.related.includes('ghul'), true);
  assert.equal(ghoula.related.includes('saqlaba'), true);
  assert.equal(ghoula.related.includes('umm-duwais'), true);

  const ghul = getEntityById('ghul');
  assert.ok(ghul);
  assert.notEqual(ghul.id, ghoula.id);
  assert.equal(ghul.related.includes('ghoula'), true);

  const allIds = new Set(ENTITIES.map((e) => e.id));
  assert.equal(allIds.has('ghoula'), true);
  assert.equal(allIds.has('ghul'), true);

  assert.equal(resolveEntityId('old-majel'), 'old-cistern');
  assert.equal(resolveEntityId('zahra'), 'zohra');
  assert.equal(resolveEntityId('al-ghoula'), 'ghoula');

  const webpFiles = [
    'public/images/stories/zohra-and-the-ghoula.webp',
    'public/images/stories/full/zohra-and-the-ghoula.webp',
    'public/images/entities/umm-al-zaytoun-village.webp',
    'public/images/entities/full/umm-al-zaytoun-village.webp',
    'public/images/entities/old-cistern.webp',
    'public/images/entities/full/old-cistern.webp',
    'public/images/entities/zohra.webp',
    'public/images/entities/full/zohra.webp',
    'public/images/entities/ghoula.webp',
    'public/images/entities/full/ghoula.webp',
    'public/images/stories/zahra-luminous-tale.webp',
    'public/images/stories/full/zahra-luminous-tale.webp',
    'public/images/stories/zahra-salim-return.webp',
    'public/images/stories/full/zahra-salim-return.webp',
  ];
  for (const rel of webpFiles) {
    assert.equal(fs.existsSync(path.resolve(rel)), true, `Missing WebP file: ${rel}`);
  }

  const report = validateEntitiesAndContent();
  assert.equal(report.hasErrors, false, `Validation errors: ${JSON.stringify(report)}`);
});

test('zohra-and-the-ghoula map pin label exists in all 4 locale files', () => {
  for (const lang of ['ar', 'en', 'id', 'th'] as const) {
    const raw = JSON.parse(fs.readFileSync(path.resolve(`src/locales/${lang}.json`), 'utf8'));
    assert.ok(raw.map?.pinRegions?.['zohra-and-the-ghoula']);
  }
  const arLocale = JSON.parse(fs.readFileSync(path.resolve('src/locales/ar.json'), 'utf8'));
  assert.equal(arLocale.map.pinRegions['zohra-and-the-ghoula'], 'قرية خيالية على الساحل التونسي');
});
