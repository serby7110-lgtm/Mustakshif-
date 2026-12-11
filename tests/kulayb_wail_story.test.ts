import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  isModularStoryId,
  loadStoryMeta,
  loadStoryLanguageFile,
  loadModularStory,
} from '../src/content/storyLoader';
import { CONTENT_CATALOG, getContentItemById, getTagMeta } from '../src/content/catalog';
import { getAllEntries, getEntriesByCategory, getEntryById } from '../src/data/seed';
import { isEntryAvailable, resolveCanonicalId } from '../src/data/types';
import {
  ENTITIES,
  getEntitiesForStory,
  getEntityById,
  resolveEntityId,
} from '../src/content/entityCatalog';
import { getLocalizedEntry } from '../src/content/index';
import { validateEntitiesAndContent } from '../src/content/entityValidation';
import { validateAllModularStoryTranslations } from '../src/content/translationValidation';
import {
  buildStorySpeechQueue,
  type StoryBlock,
  type StoryChapterContent,
  type StoryChapterPartContent,
} from '../src/content/storyParser';
import { searchEntries } from '../src/utils/arabicSearch';
import { filterContentItems } from '../src/utils/catalogFilters';
import pronunciationAr from '../src/content/pronunciation/ar.json';
import mythsJson from '../app/src/main/assets/content/myths.json';

const KULAYB_DIR = path.resolve('src/content/stories/kulayb-wail');

test('kulayb-wail story package has meta, 4 languages, VERIFY.md, and proper gating/disclaimer', async () => {
  assert.equal(isModularStoryId('kulayb-wail'), true);
  assert.equal(resolveCanonicalId('kulayb-wail'), 'kulayb-wail');
  assert.equal(resolveCanonicalId('kulayb'), 'myth-kulayb');

  assert.equal(fs.existsSync(path.join(KULAYB_DIR, 'VERIFY.md')), true);
  const verifyMd = fs.readFileSync(path.join(KULAYB_DIR, 'VERIFY.md'), 'utf8');
  assert.equal(verifyMd.includes('يوم خزاز'), true);
  assert.equal(verifyMd.includes('النعامة'), true);

  const meta = await loadStoryMeta('kulayb-wail');
  assert.ok(meta);
  assert.equal(meta.id, 'kulayb-wail');
  assert.equal(meta.type, 'story');
  assert.equal(meta.isPremium, true);
  assert.equal(meta.isHistorical, true);
  assert.equal(meta.entryType, 'تاريخ وأخبار العرب');
  assert.ok(meta.notice?.ar && meta.notice.ar.includes('كتب الأخبار') && meta.notice.ar.includes('أيام العرب'));
  assert.ok(meta.sources && meta.sources.includes('ابن الأثير'));
  assert.deepEqual(meta.tags, ['الكبرياء', 'الجوار', 'الثأر', 'حرب_البسوس', 'تغلب_وبكر']);

  assert.deepEqual(
    meta.chapters.map((c) => ({ id: c.id, order: c.order, free: c.free, parts: c.parts?.map((p) => p.id) })),
    [
      { id: 'kulayb-1', order: 1, free: true, parts: ['emotional', 'sira'] },
      { id: 'kulayb-2', order: 2, free: true, parts: ['emotional', 'sira'] },
      { id: 'kulayb-3', order: 3, free: false, parts: ['emotional', 'sira'] },
      { id: 'kulayb-muhalhil', order: 4, free: false, parts: ['emotional', 'sira'] },
      { id: 'kulayb-4', order: 5, free: false, parts: ['emotional', 'sira'] },
      { id: 'kulayb-5', order: 6, free: false, parts: ['emotional', 'sira'] },
    ]
  );

  for (const tag of meta.tags) {
    const tagMeta = getTagMeta(tag);
    assert.notEqual(tagMeta.label.en, tag);
  }
});

test('kulayb-wail ar.json preserves verbatim sira parts alongside emotional parts across 6 chapters', async () => {
  const arFile = await loadStoryLanguageFile('kulayb-wail', 'ar');
  assert.ok(arFile);
  assert.equal(arFile.id, 'kulayb-wail');
  assert.equal(arFile.language, 'ar');

  const expectedCounts: Record<string, { title: string; emotionalTotal: number; siraTotal: number }> = {
    'kulayb-1': { title: 'سيّد معدّ', emotionalTotal: 10, siraTotal: 9 },
    'kulayb-2': { title: 'ناقة سراب', emotionalTotal: 6, siraTotal: 11 },
    'kulayb-3': { title: 'رمح جسّاس', emotionalTotal: 9, siraTotal: 12 },
    'kulayb-muhalhil': { title: 'مهلهل: الفتى ذو الشعر الطويل', emotionalTotal: 10, siraTotal: 6 },
    'kulayb-4': { title: 'لا ناقة لي فيها ولا جمل', emotionalTotal: 4, siraTotal: 8 },
    'kulayb-5': { title: 'بؤ بشسع نعل كليب', emotionalTotal: 4, siraTotal: 9 },
  };

  for (const [chId, expected] of Object.entries(expectedCounts)) {
    const ch: StoryChapterContent | undefined = arFile.chapters[chId];
    assert.ok(ch, `Missing chapter ${chId}`);
    assert.equal(ch.title, expected.title);
    const emotional: StoryChapterPartContent | undefined = ch.parts?.emotional;
    const sira: StoryChapterPartContent | undefined = ch.parts?.sira;
    if (!emotional || !sira) {
      throw new Error(`Missing emotional/sira part in ${chId}`);
    }
    assert.equal(emotional.content.length, expected.emotionalTotal);
    assert.equal(sira.content.length, expected.siraTotal);
    assert.equal(emotional.content.some((b: StoryBlock) => b.type === 'quran' || b.type === 'verse'), false);
    assert.equal(sira.content.some((b: StoryBlock) => b.type === 'quran' || b.type === 'verse'), false);
    if (chId !== 'kulayb-muhalhil') {
      assert.equal(
        sira.content.some((b: StoryBlock) => b.type === 'note' && b.text.startsWith('ملاحظة:')),
        true,
        `Expected note block in sira part of ${chId}`
      );
    }
  }

  for (const lang of ['en', 'id', 'th'] as const) {
    const shell = await loadStoryLanguageFile('kulayb-wail', lang);
    assert.ok(shell);
    assert.equal(shell.id, 'kulayb-wail');
    assert.equal(shell.language, lang);
    assert.deepEqual(shell.chapters, {});

    const resolved = await loadModularStory('kulayb-wail', lang);
    assert.ok(resolved);
    assert.equal(resolved.chapters.length, 6);
    assert.equal(resolved.hasAnyArabicFallback, true);
    assert.equal(resolved.chapters[0].isArabicFallback, true);
    assert.equal(resolved.chapters[0].parts?.length, 2);
  }

  const arStory = await loadModularStory('kulayb-wail', 'ar');
  assert.ok(arStory);
  assert.equal(arStory.chapters.length, 6);
  for (const ch of arStory.chapters) {
    for (const part of ch.parts ?? []) {
      const speech = buildStorySpeechQueue(part.content, ch.title);
      assert.ok(speech.queue.length > 0, `Expected non-empty speech queue for ${ch.descriptor.id}/${part.id}`);
    }
  }
});

test('entity deduplication reuses myth-kulayb & myth-zir_salem without doubling كليب بن ربيعة in kings', () => {
  assert.equal(resolveEntityId('kulayb-wail'), 'kulayb');
  assert.equal(resolveEntityId('muhalhil'), 'zir-salem');
  assert.equal(resolveEntityId('adi-ibn-rabiah'), 'zir-salem');

  const kulaybEntity = getEntityById('kulayb');
  assert.ok(kulaybEntity);
  assert.equal(kulaybEntity.image, '/images/entities/kulayb.webp');
  assert.equal(kulaybEntity.aliases.ar.includes('كليب وائل'), true);

  const zirEntity = getEntityById('zir-salem');
  assert.ok(zirEntity);
  assert.equal(zirEntity.aliases.ar.includes('مهلهل'), true);

  const newEntityIds = [
    'jassas-ibn-murra',
    'al-basus-bint-munqidh',
    'jalila-bint-murra',
    'hammam-ibn-murra',
    'al-harith-ibn-abbad',
    'bujayr-ibn-al-harith',
    'taghlib',
    'bakr-shayban',
    'yamama-bint-kulayb',
    'hajras-ibn-kulayb',
  ];
  const allEntityIds = new Set(ENTITIES.map((e) => e.id));
  for (const id of newEntityIds) {
    assert.equal(allEntityIds.has(id), true, `Expected new entity ${id}`);
    const entity = getEntityById(id);
    assert.ok(entity);
    assert.equal(entity.image, '');
  }

  const storyEntities = getEntitiesForStory('kulayb-wail');
  assert.equal(storyEntities.length, 13);
  for (const expectedId of ['kulayb', 'zir-salem', 'imru-al-qais', ...newEntityIds]) {
    assert.equal(
      storyEntities.some((e) => e.id === expectedId),
      true,
      `Expected ${expectedId} in story entities`
    );
  }

  // Ensure existing Kulayb myth entry in myths.json is untouched & kings count has no duplicate Kulayb
  const rawKulaybMyth = (mythsJson as Array<{ id: string; category: string }>).find(
    (m) => m.id === 'myth-kulayb'
  );
  assert.ok(rawKulaybMyth);
  assert.equal(rawKulaybMyth.category, 'kings');

  const kingsEntries = getEntriesByCategory('kings');
  const kulaybInKings = kingsEntries.filter(
    (e) => e.id === 'myth-kulayb' || e.name.includes('كليب')
  );
  assert.equal(kulaybInKings.length, 1);
  assert.equal(kulaybInKings[0].id, 'myth-kulayb');

  // Ensure kulayb-wail itself is accessible via catalog, seed, search, and localized helper
  const catalogItem = getContentItemById('kulayb-wail');
  assert.ok(catalogItem);
  assert.equal(CONTENT_CATALOG.some((c) => c.id === 'kulayb-wail'), true);

  const seedEntry = getEntryById('kulayb-wail');
  assert.ok(seedEntry);
  assert.equal(isEntryAvailable(seedEntry), true);
  assert.equal(seedEntry.isPremium, true);
  assert.equal(seedEntry.isHistorical, true);
  assert.equal(getAllEntries().some((e) => e.id === 'kulayb-wail'), true);

  const localizedEn = getLocalizedEntry(seedEntry, 'en');
  assert.equal(localizedEn.name, "Kulayb Wa'il and the War of al-Basus");
  assert.equal(localizedEn.hasMissingTranslation, false);

  for (const term of ['كليب وائل', 'ناقة سراب', 'لا ناقة لي فيها ولا جمل']) {
    const entryMatches = searchEntries([seedEntry], term);
    assert.equal(entryMatches.some((m) => m.entry.id === 'kulayb-wail'), true);
    const catalogMatches = filterContentItems([catalogItem], { query: term });
    assert.equal(catalogMatches.some((c) => c.id === 'kulayb-wail'), true);
  }
});

test('pronunciation dictionary, entityValidation, and translationValidation all pass with zero blocking errors', () => {
  const dict = pronunciationAr as Record<string, string>;
  for (const term of [
    'كليب وائل',
    'جسّاس',
    'البسوس',
    'جليلة',
    'مهلهل',
    'همّام',
    'الحارث بن عُباد',
    'بُجَير',
    'بكر',
    'شيبان',
    'سراب',
    'الذنائب',
    'واردات',
  ]) {
    assert.ok(dict[term], `Expected pronunciation entry for ${term}`);
  }

  const entityReport = validateEntitiesAndContent();
  assert.equal(
    entityReport.hasErrors,
    false,
    `Unexpected entity validation errors: ${JSON.stringify(entityReport)}`
  );
  assert.equal(entityReport.missingStoryCovers.length, 0);

  const expectedSlugs = [
    'kulayb-wail',
    'kulayb-wail-ch1',
    'kulayb-wail-ch2',
    'kulayb-wail-ch3',
    'kulayb-wail-ch4',
    'kulayb-wail-ch5',
  ];
  for (const slug of expectedSlugs) {
    assert.equal(fs.existsSync(path.resolve(`public/images/stories/${slug}.webp`)), true, `Missing ${slug}.webp`);
    assert.equal(fs.existsSync(path.resolve(`public/images/stories/full/${slug}.webp`)), true, `Missing full/${slug}.webp`);
  }

  const trReport = validateAllModularStoryTranslations();
  assert.equal(trReport.isValid, true);
  assert.equal(
    trReport.stories.some((s) => s.storyId === 'kulayb-wail' && s.chaptersWithArabicSource === 6),
    true
  );
});
