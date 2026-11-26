import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

import { validateEntitiesAndContent } from './entityValidation';
import {
  ENTITIES,
  getEntityById,
  getRelatedEntitiesAcrossCultures,
  getEntitiesForStory,
  getNavigationTargetForEntity,
} from './entityCatalog';
import { getDeepStory } from '../data/storyTypes';
import longFormJson from '../../app/src/main/assets/content/longform.json';
import storiesJson from '../../app/src/main/assets/content/stories.json';

const ROOT = process.cwd();

describe('Entity Catalog, Deduplication, WebP Assets & Validation', () => {
  it('1. Live validateEntitiesAndContent() passes with 0 errors and reports exact imageless entities', () => {
    const report = validateEntitiesAndContent();
    assert.equal(report.hasErrors, false, `Unexpected validation errors: ${JSON.stringify(report)}`);
    assert.equal(report.summary.totalEntities, 116);
    assert.equal(report.summary.duplicateEntityIdsCount, 0);
    assert.equal(report.summary.duplicateImagesCount, 0);
    assert.equal(report.summary.missingStoryEntityIdsCount, 0);
    assert.equal(report.summary.missingTranslationKeysCount, 0);
    assert.deepEqual(
      report.entitiesWithoutImage.map((e) => e.id).sort(),
      [
        'abla',
        'al-abjar',
        'amr-bn-madikarib',
        'basra',
        'bennu',
        'diyar-abs',
        'island-of-the-hairy-ones',
        'jabal-tayy',
        'mihrajan-kingdom',
        'sea-stallion',
        'shaddad',
        'simurgh',
        'souq-ukaz',
        'wadi-al-khayl',
        'whale-island',
        'wizr-bn-jabir',
        'zabibah',
      ]
    );
  });

  it('2. Every entity with an image points to an existing unique WebP file under public/images/entities/<id>.webp with max width <= 800px', () => {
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

      // Parse RIFF/WEBP dimensions (VP8X / VP8L / VP8)
      assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF');
      assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP');
      const chunk = buf.subarray(12, 16).toString('ascii');
      let width = 0;
      if (chunk === 'VP8X') {
        width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      } else if (chunk === 'VP8 ') {
        width = buf.readUInt16LE(26) & 0x3fff;
      } else if (chunk === 'VP8L') {
        const b = buf.readUInt32LE(21);
        width = (b & 0x3fff) + 1;
      }
      assert.ok(width > 0 && width <= 800, `WebP width ${width}px must be <= 800px for ${entity.id}`);
    }
  });

  it('3. Synthetic validation catches duplicate IDs, duplicate paths/hashes, place-vs-creature overlap, missing entityIds, missing translations, and imageless entities', () => {
    const report = validateEntitiesAndContent({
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
          name: { ar: 'طائر', en: '', id: 'Burung', th: 'นก' },
          aliases: { ar: [], en: [], id: [], th: [] },
          cultures: ['arabian'],
          image: '/images/entities/val-waqwaq.webp',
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
          name: { ar: 'بطل ب', en: 'Hero B', id: 'Pahlawan B', th: 'วีรบุรุษ ข' },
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
      myths: [{ id: 'myth-1', name: 'Test' }],
      civilizations: [{ id: 'civ-1', name: 'Civ' }],
      translations: {
        en: { myths: {}, civilizations: {} },
        id: { myths: { 'myth-1': { name: 'A', summary: 'B' } }, civilizations: { 'civ-1': { name: 'C' } } },
        th: { myths: { 'myth-1': { name: 'A', summary: 'B' } }, civilizations: { 'civ-1': { name: 'C' } } },
      },
    });

    assert.equal(report.hasErrors, true);
    assert.deepEqual(report.duplicateEntityIds, ['dup-id']);
    assert.ok(report.duplicateImages.some((d) => d.kind === 'place-creature-overlap'));
    assert.ok(report.duplicateImages.some((d) => d.kind === 'same-hash'));
    assert.equal(report.missingStoryEntityIds.length, 3);
    assert.deepEqual(report.entitiesWithoutImage.map((e) => e.id), ['no-img']);
    assert.ok(report.missingTranslationKeys.some((m) => m.source === 'entity' && m.id === 'dup-id' && m.lang === 'en'));
    assert.ok(report.missingTranslationKeys.some((m) => m.source === 'myth' && m.id === 'myth-1' && m.lang === 'en'));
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

  it('5. Resolves cross-cultural links (anqa <-> phoenix/simurgh/bennu/rukh), Waq-Waq distinct place asset, and story entities', () => {
    const relatedToAnqa = getRelatedEntitiesAcrossCultures('anqa').map((e) => e.id);
    for (const expectedId of ['phoenix', 'simurgh', 'bennu', 'rukh', 'kinnari']) {
      assert.ok(relatedToAnqa.includes(expectedId), `anqa must link across cultures to ${expectedId}`);
    }
    assert.equal(relatedToAnqa.includes('anqa'), false, 'related list must exclude self');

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
});
