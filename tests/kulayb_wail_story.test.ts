import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  isModularStoryId,
  loadStoryMeta,
  loadModularStory,
} from '../src/content/storyLoader';
import {
  applyPackRuntimeIntegrations,
  countPackStats,
  mapPackToResolvedStory,
  type StoryPack,
} from '../src/content/storyPackLoader';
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
import { buildStorySpeechQueue } from '../src/content/storyParser';
import { searchEntries } from '../src/utils/arabicSearch';
import { filterContentItems } from '../src/utils/catalogFilters';
import pronunciationAr from '../src/content/pronunciation/ar.json';
import mythsJson from '../app/src/main/assets/content/myths.json';

const KULAYB_PACK_PATH = path.resolve('public/content/packs/kulayb-wail.pack.json');

function readKulaybPack(): StoryPack {
  return JSON.parse(fs.readFileSync(KULAYB_PACK_PATH, 'utf8')) as StoryPack;
}

test('kulayb-wail story pack is installed with exact stats, chapter IDs, parts model, and disclaimer', () => {
  assert.equal(isModularStoryId('kulayb-wail'), true);
  assert.equal(resolveCanonicalId('kulayb-wail'), 'kulayb-wail');
  assert.equal(resolveCanonicalId('kulayb'), 'myth-kulayb');
  assert.equal(fs.existsSync(path.resolve('src/content/stories/kulayb-wail')), false);
  assert.equal(fs.existsSync(KULAYB_PACK_PATH), true);

  const pack = readKulaybPack();
  assert.equal(pack.packVersion, 1);
  assert.equal(pack.id, 'kulayb-wail');
  assert.equal(pack.partsModel, 'emotional+sira');

  const stats = countPackStats(pack);
  assert.equal(stats.chapters, 6);
  assert.equal(stats.words, 2786);
  assert.equal(stats.blocks, 102);
  assert.equal(stats.mapPoints, 1);

  const merge = applyPackRuntimeIntegrations(pack);
  assert.equal(merge.added.length, 0);
  assert.equal(merge.reused.length, 12);

  const resolvedAr = mapPackToResolvedStory(pack, 'ar', merge.idMap);
  assert.equal(resolvedAr.meta.isPremium, true);
  assert.equal(resolvedAr.meta.isHistorical, true);
  assert.deepEqual(
    resolvedAr.chapters.map((c) => ({
      id: c.descriptor.id,
      order: c.descriptor.order,
      free: c.descriptor.free,
    })),
    [
      { id: 'kulayb-1', order: 1, free: true },
      { id: 'kulayb-2', order: 2, free: true },
      { id: 'kulayb-3', order: 3, free: false },
      { id: 'kulayb-muhalhil', order: 4, free: false },
      { id: 'kulayb-4', order: 5, free: false },
      { id: 'kulayb-5', order: 6, free: false },
    ]
  );

  for (const ch of resolvedAr.chapters) {
    assert.ok((ch.parts?.length ?? 0) >= 2);
    for (const part of ch.parts ?? []) {
      if (part.type === 'literary') {
        assert.equal(part.disclaimerAuto, true);
      }
      const speech = buildStorySpeechQueue(part.content, ch.title, { includeNotes: false });
      assert.ok(speech.queue.length > 0);
    }
  }

  for (const lang of ['en', 'id', 'th'] as const) {
    const resolved = mapPackToResolvedStory(pack, lang, merge.idMap);
    assert.equal(resolved.chapters.length, 6);
    assert.equal(resolved.hasAnyArabicFallback, true);
    assert.equal(resolved.chapters[0].isArabicFallback, true);
  }

  for (const tag of ['الكبرياء', 'الجوار', 'الثأر', 'حرب_البسوس', 'تغلب_وبكر']) {
    const tagMeta = getTagMeta(tag);
    assert.notEqual(tagMeta.label.en, tag);
  }

  // Ensure loader functions also exist cleanly in runtime interface
  assert.equal(typeof loadStoryMeta, 'function');
  assert.equal(typeof loadModularStory, 'function');
});

test('entity deduplication reuses myth-kulayb & myth-zir_salem without doubling كليب بن ربيعة in kings', () => {
  const pack = readKulaybPack();
  applyPackRuntimeIntegrations(pack);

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

  const expectedEntityIds = [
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
  for (const id of expectedEntityIds) {
    assert.equal(allEntityIds.has(id), true, `Expected entity ${id}`);
  }

  const storyEntities = getEntitiesForStory('kulayb-wail');
  assert.ok(storyEntities.length >= 12);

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
  assert.deepEqual(catalogItem.text.ar, [], 'pack text must not be inlined in catalog.ts');

  const seedEntry = getEntryById('kulayb-wail');
  assert.ok(seedEntry);
  assert.equal(isEntryAvailable(seedEntry), true);
  assert.equal(seedEntry.isPremium, true);
  assert.equal(seedEntry.isHistorical, true);
  assert.equal(getAllEntries().some((e) => e.id === 'kulayb-wail'), true);

  const localizedEn = getLocalizedEntry(seedEntry, 'en');
  assert.equal(localizedEn.name, "Kulayb Wa'il and the War of al-Basus");
  assert.equal(localizedEn.hasMissingTranslation, false);

  for (const term of ['كليب وائل', 'ناقة سراب']) {
    const entryMatches = searchEntries([seedEntry], term);
    assert.equal(entryMatches.some((m) => m.entry.id === 'kulayb-wail'), true);
    const catalogMatches = filterContentItems([catalogItem], { query: term });
    assert.equal(catalogMatches.some((c) => c.id === 'kulayb-wail'), true);
  }
});

test('pronunciation dictionary, legacy webp art, and entityValidation pass cleanly', () => {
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

  // Only al-lat (pre-existing) / tubba-al-yamani / yarub-ibn-qahtan (awaiting yarub-hero cover art) may appear in missingStoryCovers
  const unexpectedMissing = entityReport.missingStoryCovers.filter(
    (item) => item.id !== 'tubba-al-yamani' && item.id !== 'al-lat' && item.id !== 'yarub-ibn-qahtan'
  );
  assert.equal(unexpectedMissing.length, 0);

  const expectedSlugs = [
    'kulayb-wail',
    'kulayb-wail-ch1',
    'kulayb-wail-ch2',
    'kulayb-wail-ch3',
    'kulayb-wail-ch4',
    'kulayb-wail-ch5',
    'kulayb-wail-muhalhil-before',
    'kulayb-wail-muhalhil-after',
    'kulayb-wail-well',
    'kulayb-wail-hajras',
    'kulayb-wail-noblest',
    'kulayb-wail-jalila-jassas',
    'kulayb-wail-jalila-grave',
  ];
  for (const slug of expectedSlugs) {
    assert.equal(fs.existsSync(path.resolve(`public/images/stories/${slug}.webp`)), true, `Missing ${slug}.webp`);
    assert.equal(fs.existsSync(path.resolve(`public/images/stories/full/${slug}.webp`)), true, `Missing full/${slug}.webp`);
  }
});
