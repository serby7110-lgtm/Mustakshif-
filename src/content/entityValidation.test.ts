import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

import { findDuplicateSectionTitles, validateEntitiesAndContent } from './entityValidation';
import { addEntity, getSafeEntities, normalizeEntityName } from './entities';
import {
  ENTITIES,
  getEntityById,
  getRelatedEntitiesAcrossCultures,
  getEntitiesForStory,
  getNavigationTargetForEntity,
  resolveEntityId,
} from './entityCatalog';
import { PUBLIC_DOMAIN_STORIES } from './publicDomainStories';
import { getDeepStory } from '../data/storyTypes';
import { getEntryById } from '../data/seed';
import { resolveCanonicalId } from '../data/types';
import { storage } from '../data/storage';
import longFormJson from '../../app/src/main/assets/content/longform.json';
import storiesJson from '../../app/src/main/assets/content/stories.json';

const ROOT = process.cwd();

function getWebpWidth(buf: Buffer): number {
  assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP');
  const chunk = buf.subarray(12, 16).toString('ascii');
  if (chunk === 'VP8X') {
    return 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
  }
  if (chunk === 'VP8 ') {
    return buf.readUInt16LE(26) & 0x3fff;
  }
  if (chunk === 'VP8L') {
    const b = buf.readUInt32LE(21);
    return (b & 0x3fff) + 1;
  }
  return 0;
}

describe('Entity Catalog, Deduplication, WebP Assets & Validation', () => {
  it('1. Live validateEntitiesAndContent() passes with 0 blocking errors and reports exact imageless entities', () => {
    const report = validateEntitiesAndContent();
    assert.equal(report.hasErrors, false, `Unexpected validation errors: ${JSON.stringify(report)}`);
    assert.equal(report.summary.totalEntities, 169);
    assert.equal(report.summary.duplicateEntityIdsCount, 0);
    assert.equal(report.summary.redirectCollisionsCount, 0);
    assert.equal(report.summary.duplicateNameAliasesCount, 0);
    assert.equal(report.summary.duplicateImagesCount, 0);
    assert.equal(report.summary.missingImageFilesCount, 0);
    assert.equal(report.summary.missingStoryEntityIdsCount, 0);
    assert.equal(report.summary.missingTranslationKeysCount, 0);
    assert.equal(report.summary.unreplacedKeysCount, 0, `Unreplaced keys: ${JSON.stringify(report.unreplacedKeys)}`);
    const elephantGraveyard = getEntityById('elephant-graveyard');
    assert.ok(elephantGraveyard);
    assert.equal(elephantGraveyard.type, 'place');
    assert.equal(elephantGraveyard.image, '/images/entities/elephant-graveyard.webp');
    const whaleIsland = getEntityById('whale-island');
    assert.ok(whaleIsland);
    assert.equal(whaleIsland.image, '/images/entities/whale-island.webp');
    const seaStallion = getEntityById('sea-stallion');
    assert.ok(seaStallion);
    assert.equal(seaStallion.image, '/images/entities/sea-stallion.webp');
    const mihrajanKingdom = getEntityById('mihrajan-kingdom');
    assert.ok(mihrajanKingdom);
    assert.equal(mihrajanKingdom.image, '/images/entities/mihrajan-kingdom.webp');
    const basra = getEntityById('basra');
    assert.ok(basra);
    assert.equal(basra.image, '/images/entities/basra.webp');
    const dhuAlFiqar = getEntityById('dhu-al-fiqar');
    assert.ok(dhuAlFiqar);
    assert.equal(dhuAlFiqar.image, '/images/entities/dhu-al-fiqar.webp');
    assert.deepEqual(
      report.entitiesWithoutImage.map((e) => e.id).sort(),
      [
        'al-basus-bint-munqidh',
        'al-harith-ibn-abbad',
        'ali-ibn-abi-talib',
        'amr-ibn-abd-wudd',
        'bakr-shayban',
        'bennu',
        'bujayr-ibn-al-harith',
        'hajras-ibn-kulayb',
        'hammam-ibn-murra',
        'hind-bint-athatha',
        'island-of-the-hairy-ones',
        'jalila-bint-murra',
        'jassas-ibn-murra',
        'musa-ibn-nusayr',
        'salman-al-farisi',
        'sheikh-abd-al-samad',
        'simurgh',
        'taghlib',
        'tayma',
        'yamama-bint-kulayb',
      ]
    );
  });

  it('2. Every entity and public-domain story image points to an existing unique WebP file <= 800px wide with distinct SHA-256', () => {
    const seenHashes = new Set<string>();
    const seenPaths = new Set<string>();

    for (const entity of ENTITIES) {
      if (!entity.image) continue;
      const expectedPath = `/images/entities/${entity.id}.webp`;
      assert.equal(entity.image, expectedPath, `Image path must match entity id for ${entity.id}`);
      assert.equal(seenPaths.has(expectedPath), false, `Duplicate image path ${expectedPath}`);
      seenPaths.add(expectedPath);

      const diskPath = path.join(ROOT, 'public', expectedPath.replace(/^\//, ''));
      assert.ok(fs.existsSync(diskPath), `Missing WebP image file on disk: ${diskPath}`);

      const buf = fs.readFileSync(diskPath);
      const hash = crypto.createHash('sha256').update(buf).digest('hex');
      assert.equal(seenHashes.has(hash), false, `Duplicate SHA-256 image hash for ${entity.id}`);
      seenHashes.add(hash);

      const width = getWebpWidth(buf);
      assert.ok(width > 0 && width <= 800, `WebP width ${width}px must be <= 800px for ${entity.id}`);
    }

    for (const story of PUBLIC_DOMAIN_STORIES) {
      const expectedPath = `/images/stories/${story.id}.webp`;
      assert.equal(story.image, expectedPath, `Story image path must match story id for ${story.id}`);
      assert.equal(seenPaths.has(expectedPath), false, `Story shares image path with entity: ${expectedPath}`);
      seenPaths.add(expectedPath);

      const diskPath = path.join(ROOT, 'public', expectedPath.replace(/^\//, ''));
      assert.ok(fs.existsSync(diskPath), `Missing story WebP file on disk: ${diskPath}`);

      const buf = fs.readFileSync(diskPath);
      const hash = crypto.createHash('sha256').update(buf).digest('hex');
      assert.equal(seenHashes.has(hash), false, `Duplicate SHA-256 story image hash for ${story.id}`);
      seenHashes.add(hash);

      const width = getWebpWidth(buf);
      assert.ok(width > 0 && width <= 800, `Story WebP width ${width}px must be <= 800px for ${story.id}`);
    }
  });

  it('3. Synthetic validation catches duplicate IDs, redirects, same-type names, images, near-identical texts, unreplaced keys, and glossary mismatches', () => {
    const report = validateEntitiesAndContent({
      idRedirects: { 'retired-id': 'hero-a' },
      glossary: {
        terms: [
          {
            id: 'rukh',
            canonical: { ar: 'طائر الرُخ', en: 'Al-Rukh', id: 'Al-Rukh', th: 'นกรุคห์' },
            disallowedPrimaryVariants: { en: ['Roc'], id: ['Rokh'], th: [] },
          },
        ],
      },
      entities: [
        {
          id: 'dup-id',
          type: 'place',
          name: { ar: 'جزيرة', en: 'Island', id: 'Pulau', th: 'เกาะ' },
          aliases: { ar: [], en: [], id: [], th: [] },
          cultures: ['arabian'],
          image: '/images/entities/val-waqwaq.webp',
          related: [],
        },
        {
          id: 'dup-id',
          type: 'creature',
          name: { ar: 'طائر الرخ', en: '', id: 'Burung', th: 'นก' },
          aliases: { ar: [], en: [], id: [], th: [] },
          cultures: ['arabian'],
          image: '/images/entities/val-waqwaq.webp',
          related: [],
        },
        {
          id: 'retired-id',
          type: 'creature',
          name: { ar: 'طائر رخ', en: 'Roc', id: 'Rokh', th: 'นกยักษ์' },
          aliases: { ar: [], en: [], id: [], th: [] },
          cultures: ['arabian'],
          image: '',
          related: [],
        },
        {
          id: 'hero-a',
          type: 'hero',
          name: { ar: 'بطل أ', en: 'Hero A', id: 'Pahlawan A', th: 'วีรบุรุษ ก' },
          aliases: { ar: [], en: [], id: [], th: [] },
          cultures: ['arabian'],
          image: '/images/entities/hero-a.webp',
          related: [],
        },
        {
          id: 'hero-b',
          type: 'hero',
          name: { ar: 'بطل ب', en: 'Hero A', id: 'Pahlawan B', th: 'วีรบุรุษ ข' },
          aliases: { ar: [], en: [], id: [], th: [] },
          cultures: ['arabian'],
          image: '/images/entities/hero-b.webp',
          related: [],
        },
        {
          id: 'no-img',
          type: 'concept',
          name: { ar: 'مفهوم', en: 'Concept', id: 'Konsep', th: 'แนวคิด' },
          aliases: { ar: [], en: [], id: [], th: [] },
          cultures: ['arabian'],
          image: '',
          related: [],
        },
      ],
      imageHashes: {
        '/images/entities/hero-a.webp': 'same-sha',
        '/images/entities/hero-b.webp': 'same-sha',
      },
      stories: { 'story-1': { entityIds: ['does-not-exist'] } },
      longForm: [{ id: 'lf-1', entityIds: ['missing-lf-entity'] }],
      publicDomainStories: [{ id: 'pd-1', entityIds: ['missing-pd-entity'] }],
      modularStories: [],
      myths: [
        {
          id: 'myth-1',
          name: 'Test {{unreplaced}}',
          summary:
            'This is a sufficiently long synthetic description written to test near-identical text matching across two myth records accurately.',
          body: [],
        },
        {
          id: 'myth-2',
          name: 'Test 2',
          summary:
            'This is a sufficiently long synthetic description written to test near-identical text matching across two myth records accurately.',
          body: [],
        },
      ],
      civilizations: [{ id: 'civ-1', name: 'Civ' }],
      azama: [],
      translations: {
        en: { myths: {}, civilizations: {} },
        id: {
          myths: {
            'myth-1': { name: 'A', summary: 'B' },
            'myth-2': { name: 'A2', summary: 'B2' },
          },
          civilizations: { 'civ-1': { name: 'C' } },
        },
        th: {
          myths: {
            'myth-1': { name: 'A', summary: 'B' },
            'myth-2': { name: 'A2', summary: 'B2' },
          },
          civilizations: { 'civ-1': { name: 'C' } },
        },
      },
      locales: {
        ar: { home: { title: 'home.title' } },
        en: { home: { title: 'Home' } },
        id: { home: { title: 'Beranda' } },
        th: { home: { title: 'หน้าแรก' } },
      },
    });

    assert.equal(report.hasErrors, true);
    assert.equal(report.hasWarnings, true);
    assert.deepEqual(report.duplicateEntityIds, ['dup-id']);
    assert.ok(report.redirectCollisions.some((r) => r.id === 'retired-id'));
    assert.ok(report.duplicateNameAliases.some((d) => d.type === 'hero' && d.normalizedName === 'hero a'));
    assert.ok(report.duplicateImages.some((d) => d.kind === 'place-creature-overlap'));
    assert.ok(report.duplicateImages.some((d) => d.kind === 'same-hash'));
    assert.equal(report.missingStoryEntityIds.length, 3);
    assert.deepEqual(report.entitiesWithoutImage.map((e) => e.id), ['retired-id', 'no-img']);
    assert.ok(report.missingTranslationKeys.some((m) => m.source === 'entity' && m.id === 'dup-id' && m.lang === 'en'));
    assert.ok(report.missingTranslationKeys.some((m) => m.source === 'myth' && m.id === 'myth-1' && m.lang === 'en'));
    assert.ok(report.nearIdenticalTexts.some((n) => n.idA === 'myth-1' && n.idB === 'myth-2'));
    assert.ok(report.unreplacedKeys.some((u) => u.reason === 'template-placeholder'));
    assert.ok(report.unreplacedKeys.some((u) => u.reason === 'dotted-key'));
    assert.ok(report.glossaryMismatches.some((g) => g.id === 'retired-id' && g.disallowedVariant === 'Roc'));
  });

  it('4. Hydrates lf-dhul-qarnayn chapters dynamically from longform.json without duplicating chapters in stories.json', () => {
    const rawStories = storiesJson as Record<string, { chapters?: unknown[]; entityIds?: string[] }>;
    assert.equal(rawStories['lf-dhul-qarnayn'].chapters, undefined, 'stories.json must not duplicate lf-dhul-qarnayn chapters');
    assert.ok((rawStories['lf-dhul-qarnayn'].entityIds ?? []).length > 0);

    const hydrated = getDeepStory('lf-dhul-qarnayn');
    const rawLf = (longFormJson as Array<{ id: string; chapters?: unknown[] }>).find((e) => e.id === 'lf-dhul-qarnayn');
    assert.ok(hydrated && rawLf);
    assert.equal(hydrated.chapters?.length, rawLf.chapters?.length);
    assert.equal(hydrated.chapters?.length, 10);
  });

  it('5. Resolves cross-cultural links, consolidated IDs via id-redirects.json, and story entities', () => {
    const relatedToAnqa = getRelatedEntitiesAcrossCultures('anqa').map((e) => e.id);
    for (const expectedId of ['phoenix', 'simurgh', 'bennu', 'rukh', 'kinnari']) {
      assert.ok(relatedToAnqa.includes(expectedId), `anqa must link across cultures to ${expectedId}`);
    }
    assert.equal(relatedToAnqa.includes('anqa'), false, 'related list must exclude self');

    assert.equal(resolveEntityId('people-of-aad'), 'civ-aad');
    assert.equal(resolveEntityId('people-of-thamud'), 'civ-thamud');
    assert.equal(resolveEntityId('roc'), 'rukh');
    assert.equal(resolveCanonicalId('lf-sinbad'), 'sinbad');
    assert.equal(resolveCanonicalId('myth-antarah'), 'antarah');
    assert.equal(getEntryById('lf-sinbad')?.id, 'sinbad');
    assert.equal(getEntryById('myth-antarah')?.id, 'antarah');

    const waqwaq = getEntityById('myth-val_waqwaq');
    const anqa = getEntityById('myth-anqa');
    assert.ok(waqwaq && anqa);
    assert.equal(waqwaq.type, 'place');
    assert.equal(anqa.type, 'creature');
    assert.notEqual(waqwaq.image, anqa.image);

    const sinbadEntities = getEntitiesForStory('lf-sinbad');
    assert.ok(sinbadEntities.some((e) => e.id === 'sinbad'));
    assert.ok(sinbadEntities.some((e) => e.id === 'rukh'));

    const phoenixTarget = getNavigationTargetForEntity('phoenix');
    assert.deepEqual(phoenixTarget, { kind: 'creature', targetId: 'being-phoenix' });
  });

  it('6. UI code eliminates fallback images (/images/anqa.jpg and /icons/icon.svg) and renders neutral placeholders', () => {
    const filesToCheck = [
      'src/content/catalog.ts',
      'src/utils/assets.ts',
      'src/screens/LibraryScreen.tsx',
      'src/screens/ArticleScreen.tsx',
      'src/screens/CreaturesScreen.tsx',
      'src/screens/HomeScreen.tsx',
      'src/screens/CivilizationsScreen.tsx',
      'src/screens/CivilizationPage.tsx',
      'src/components/primitives/EntityMedia.tsx',
      'src/components/primitives/LockedMediaBadges.tsx',
    ];
    for (const rel of filesToCheck) {
      const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      assert.equal(code.includes('/icons/icon.svg'), false, `${rel} must not fall back to /icons/icon.svg`);
      if (rel !== 'src/content/catalog.ts') {
        assert.equal(code.includes('/images/anqa.jpg'), false, `${rel} must not use anqa.jpg fallback`);
      }
      assert.equal(code.includes("'/images/anqa.jpg'"), false, `${rel} must not reference /images/anqa.jpg`);
    }

    const mediaCode = fs.readFileSync(path.join(ROOT, 'src/components/primitives/EntityMedia.tsx'), 'utf8');
    assert.match(mediaCode, /entity-neutral-placeholder/);
  });

  it('7. addEntity() rejects duplicate IDs, retired redirect IDs, same-type Arabic/Latin name duplicates, and shared images; getSafeEntities() skips safely in prod', () => {
    assert.equal(normalizeEntityName('أَبُو زَيدٍ الهلاليّ'), 'ابو زيد الهلالي');

    const base = [...ENTITIES];

    // Reject retired ID in id-redirects.json
    assert.throws(
      () =>
        addEntity(
          {
            id: 'people-of-aad',
            type: 'concept',
            name: { ar: 'اختبار', en: 'Test', id: 'Tes', th: 'ทดสอบ' },
            aliases: { ar: [], en: [], id: [], th: [] },
            cultures: ['arabian'],
            image: '',
            related: [],
          },
          { existingEntities: base }
        ),
      /retired in id-redirects\.json/
    );

    // Reject duplicate ID
    assert.throws(
      () =>
        addEntity(
          {
            id: 'rukh',
            type: 'creature',
            name: { ar: 'طائر آخر', en: 'Other Bird', id: 'Burung Lain', th: 'นกอื่น' },
            aliases: { ar: [], en: [], id: [], th: [] },
            cultures: ['arabian'],
            image: '',
            related: [],
          },
          { existingEntities: base }
        ),
      /duplicate entity id/
    );

    // Reject same-type Arabic normalized name collision
    assert.throws(
      () =>
        addEntity(
          {
            id: 'new-ghoul-copy',
            type: 'creature',
            name: { ar: 'الغُول', en: 'New Desert Creature', id: 'Makhluk Baru', th: 'สัตว์ใหม่' },
            aliases: { ar: [], en: [], id: [], th: [] },
            cultures: ['arabian'],
            image: '',
            related: [],
          },
          { existingEntities: base }
        ),
      /duplicates name\/alias/
    );

    // Reject duplicate image path
    assert.throws(
      () =>
        addEntity(
          {
            id: 'new-unique-creature',
            type: 'creature',
            name: { ar: 'كائن فريد', en: 'Unique Creature', id: 'Makhluk Unik', th: 'สัตว์เฉพาะ' },
            aliases: { ar: [], en: [], id: [], th: [] },
            cultures: ['arabian'],
            image: '/images/entities/anqa.webp',
            related: [],
          },
          { existingEntities: base }
        ),
      /shares image path/
    );

    // Production getSafeEntities() logs & skips duplicates without throwing
    const origErr = console.error;
    const errors: string[] = [];
    console.error = (...args: unknown[]) => {
      errors.push(args.map(String).join(' '));
    };
    try {
      const safe = getSafeEntities(
        [
          ...base.slice(0, 3),
          base[0], // duplicate
        ],
        {},
        false
      );
      assert.equal(safe.length, 3);
      assert.ok(errors.some((e) => e.includes('Skipped invalid/duplicate entity in production')));
    } finally {
      console.error = origErr;
    }

    // Storage normalizes legacy IDs automatically
    storage.setBookmarks(['lf-sinbad', 'myth-antarah']);
    assert.deepEqual(storage.getBookmarks(), ['sinbad', 'antarah']);
    storage.setLastReadChapter({
      mythId: 'myth-antarah',
      mythName: 'عنترة',
      chapterIndex: 0,
      chapterTitle: 'الفصل الأول',
      progressPercent: 40,
    });
    assert.equal(storage.getLastReadChapter()?.mythId, 'antarah');
  });

  it('8. Story pages render Historical Reading once and validator catches duplicate section titles/texts within a story', () => {
    const liveReport = validateEntitiesAndContent();
    assert.equal(
      liveReport.summary.duplicateStorySectionsCount,
      0,
      `Unexpected duplicate story sections: ${JSON.stringify(liveReport.duplicateStorySections)}`
    );

    // ArticleScreen.tsx calls renderDualNarrativeSection() exactly once (after deep-story-section)
    const articleCode = fs.readFileSync(path.join(ROOT, 'src/screens/ArticleScreen.tsx'), 'utf8');
    const calls = articleCode.match(/\brenderDualNarrativeSection\s*\(\s*\)/g) ?? [];
    assert.equal(calls.length, 1, `Expected 1 call to renderDualNarrativeSection(), found ${calls.length}`);

    const deepEndIdx = articleCode.indexOf('id="deep-story-section"');
    const callIdx = articleCode.indexOf('renderDualNarrativeSection()');
    const timelineIdx = articleCode.indexOf("t('article.timeline')");
    assert.ok(deepEndIdx > 0 && callIdx > deepEndIdx && timelineIdx > callIdx);

    // Pure section-title duplicate check
    assert.deepEqual(
      findDuplicateSectionTitles(['النص التراثي', 'القراءة التاريخية', 'القِراءة التّاريخيّة', 'المصادر الموثقة']),
      ['القراءة التاريخية']
    );
    assert.deepEqual(
      findDuplicateSectionTitles(['Historical Reading', 'Timeline', 'Sources', 'Related Entities']),
      []
    );

    // Synthetic same-story duplicate section text & title detection across languages
    const dupSectionReport = validateEntitiesAndContent({
      entities: [],
      idRedirects: {},
      imageHashes: {},
      glossary: { terms: [] },
      stories: {},
      longForm: [],
      publicDomainStories: [],
      modularStories: [],
      civilizations: [],
      azama: [],
      myths: [
        {
          id: 'dup-sec-myth',
          name: 'قصة اختبارية',
          summary: 'ملخص قصير.',
          body: [],
          mythTradition: 'هذا النص التراثي المكرر كتب لاختبار رصد تكرار النص داخل نفس القصة عبر اللغات المختلفة.',
          mythAnalysis: 'هذا النص التراثي المكرر كتب لاختبار رصد تكرار النص داخل نفس القصة عبر اللغات المختلفة.',
        },
      ],
      translations: {
        en: {
          myths: {
            'dup-sec-myth': {
              name: 'Test Story',
              summary: 'Summary',
              mythTradition: 'Identical analytical prose repeated in both historical reading fields for testing purposes.',
              mythAnalysis: 'Identical analytical prose repeated in both historical reading fields for testing purposes.',
            },
          },
          civilizations: {},
        },
        id: { myths: { 'dup-sec-myth': { name: 'Uji', summary: 'Ringkasan' } }, civilizations: {} },
        th: { myths: { 'dup-sec-myth': { name: 'ทดสอบ', summary: 'สรุป' } }, civilizations: {} },
      },
      locales: { ar: {}, en: {}, id: {}, th: {} },
      skipHeavyTextChecks: true,
    });

    assert.equal(dupSectionReport.hasWarnings, true);
    assert.ok(
      dupSectionReport.duplicateStorySections.some(
        (d) => d.storyId === 'dup-sec-myth' && d.lang === 'ar' && d.kind === 'duplicate-section-text'
      )
    );
    assert.ok(
      dupSectionReport.duplicateStorySections.some(
        (d) => d.storyId === 'dup-sec-myth' && d.lang === 'en' && d.kind === 'duplicate-section-text'
      )
    );
  });

  it('9. Warns (without failing) when /full/ images are missing and passes when /full/ hashes exist', () => {
    const liveReport = validateEntitiesAndContent();
    assert.equal(liveReport.hasErrors, false);
    assert.equal(liveReport.summary.missingFullImageFilesCount, liveReport.missingFullImageFiles.length);

    // Synthetic check: missing /full/ hash triggers warning only, not error
    const missingFullReport = validateEntitiesAndContent({
      entities: [
        {
          id: 'hero-x',
          type: 'hero',
          name: { ar: 'بطل س', en: 'Hero X', id: 'Pahlawan X', th: 'วีรบุรุษ X' },
          aliases: { ar: [], en: [], id: [], th: [] },
          cultures: ['arabian'],
          image: '/images/entities/hero-x.webp',
          related: [],
        },
      ],
      idRedirects: {},
      imageHashes: {
        '/images/entities/hero-x.webp': 'hash-reg',
      },
      glossary: { terms: [] },
      stories: {},
      longForm: [],
      publicDomainStories: [],
      modularStories: [],
      myths: [],
      civilizations: [],
      azama: [],
      translations: {
        en: { myths: {}, civilizations: {} },
        id: { myths: {}, civilizations: {} },
        th: { myths: {}, civilizations: {} },
      },
      locales: { ar: {}, en: {}, id: {}, th: {} },
      skipHeavyTextChecks: true,
    });
    assert.equal(missingFullReport.hasErrors, false);
    assert.equal(missingFullReport.hasWarnings, true);
    assert.equal(missingFullReport.summary.missingFullImageFilesCount, 1);
    assert.equal(missingFullReport.missingFullImageFiles[0].image, '/images/entities/full/hero-x.webp');

    // Synthetic check: present /full/ hash clears the warning
    const fullPresentReport = validateEntitiesAndContent({
      entities: [
        {
          id: 'hero-x',
          type: 'hero',
          name: { ar: 'بطل س', en: 'Hero X', id: 'Pahlawan X', th: 'วีรบุรุษ X' },
          aliases: { ar: [], en: [], id: [], th: [] },
          cultures: ['arabian'],
          image: '/images/entities/hero-x.webp',
          related: [],
        },
      ],
      idRedirects: {},
      imageHashes: {
        '/images/entities/hero-x.webp': 'hash-reg',
        '/images/entities/full/hero-x.webp': 'hash-full',
      },
      glossary: { terms: [] },
      stories: {},
      longForm: [],
      publicDomainStories: [],
      modularStories: [],
      myths: [],
      civilizations: [],
      azama: [],
      translations: {
        en: { myths: {}, civilizations: {} },
        id: { myths: {}, civilizations: {} },
        th: { myths: {}, civilizations: {} },
      },
      locales: { ar: {}, en: {}, id: {}, th: {} },
      skipHeavyTextChecks: true,
    });
    assert.equal(fullPresentReport.hasErrors, false);
    assert.equal(fullPresentReport.hasWarnings, false);
    assert.equal(fullPresentReport.summary.missingFullImageFilesCount, 0);

    // Check EntityMedia keeps neutral placeholders non-clickable while enabling viewer on real images
    const mediaCode = fs.readFileSync(path.join(ROOT, 'src/components/primitives/EntityMedia.tsx'), 'utf8');
    assert.ok(mediaCode.includes('entity-neutral-placeholder'));
    assert.ok(mediaCode.includes('entity-media-trigger'));
  });
});
