import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import test from 'node:test';

import { MODULAR_STORY_SUMMARIES } from '../src/content/catalog.ts';
import { PUBLIC_DOMAIN_STORIES } from '../src/content/publicDomainStories.ts';
import { validateEntitiesAndContent } from '../src/content/entityValidation.ts';
import {
  auditStoryCovers,
  getExpectedStoryCoverPaths,
  resolveStoryCoverImage,
} from '../src/content/storyCovers.ts';
import {
  convertImageBufferToStoryWebp,
  getLiveStoryCoverStatuses,
  getWebpWidthFromBuffer,
  validateUploadableStoryId,
} from '../src/server/storyCoverService.ts';

const execFileAsync = promisify(execFile);
const ROOT = process.cwd();

test('1. saba-marib has both 800px card WebP and 1600px full WebP on disk and catalog resolves automatically', () => {
  const saba = MODULAR_STORY_SUMMARIES.find((s) => s.id === 'saba-marib');
  assert.ok(saba, 'saba-marib must exist in MODULAR_STORY_SUMMARIES');
  assert.equal(saba.image, '/images/stories/saba-marib.webp');

  const expected = getExpectedStoryCoverPaths('saba-marib');
  assert.equal(expected.cardPath, '/images/stories/saba-marib.webp');
  assert.equal(expected.fullPath, '/images/stories/full/saba-marib.webp');

  const cardDisk = path.join(ROOT, expected.cardDiskPath);
  const fullDisk = path.join(ROOT, expected.fullDiskPath);
  assert.equal(fs.existsSync(cardDisk), true, 'public/images/stories/saba-marib.webp must exist');
  assert.equal(fs.existsSync(fullDisk), true, 'public/images/stories/full/saba-marib.webp must exist');

  const cardWidth = getWebpWidthFromBuffer(fs.readFileSync(cardDisk));
  const fullWidth = getWebpWidthFromBuffer(fs.readFileSync(fullDisk));
  assert.ok(cardWidth > 0 && cardWidth <= 800, `Card WebP width ${cardWidth} must be <= 800`);
  assert.ok(fullWidth > 800 && fullWidth <= 1600, `Full WebP width ${fullWidth} must be 801..1600`);
});

test('2. resolveStoryCoverImage automatically upgrades to /images/stories/<id>.webp once hashed', () => {
  assert.equal(resolveStoryCoverImage('unhashed-story', '', {}), '');
  assert.equal(
    resolveStoryCoverImage('saba-marib', '', {
      '/images/stories/saba-marib.webp': 'abc123',
    }),
    '/images/stories/saba-marib.webp'
  );
  assert.equal(resolveStoryCoverImage('sinbad', '/images/entities/sinbad.webp'), '/images/entities/sinbad.webp');
});

test('3. auditStoryCovers accurately classifies live stories and flags any synthetic missing story cover', () => {
  const inputs = [
    ...MODULAR_STORY_SUMMARIES.map((s) => ({
      id: s.id,
      title: s.title,
      source: 'modular' as const,
      image: s.image,
    })),
    ...PUBLIC_DOMAIN_STORIES.map((s) => ({
      id: s.id,
      title: s.title,
      source: 'publicDomain' as const,
      image: s.image,
    })),
  ];

  const liveReport = auditStoryCovers(inputs);
  const byId = new Map(liveReport.map((r) => [r.id, r]));

  assert.equal(byId.get('saba-marib')?.status, 'complete');
  assert.equal(byId.get('zohra-and-the-ghoula')?.status, 'complete');
  assert.equal(byId.get('amr')?.status, 'complete');
  assert.equal(byId.get('kulayb-wail')?.status, 'complete');
  assert.equal(byId.get('samawal')?.status, 'missing-full');
  assert.equal(byId.get('sinbad')?.status, 'legacy-entity-path');
  assert.equal(byId.get('antarah')?.status, 'legacy-entity-path');
  assert.equal(byId.get('city-of-brass')?.status, 'legacy-entity-path');
  assert.equal(liveReport.filter((r) => !r.hasAnyCover).length, 0);

  // Synthetic story without cover must be flagged as missing-cover
  const synthetic = auditStoryCovers([
    {
      id: 'missing-test-story',
      title: { ar: 'قصة بلا غلاف', en: 'Missing Cover Story' },
      source: 'modular',
      image: '',
    },
  ]);
  assert.equal(synthetic[0]?.status, 'missing-cover');
  assert.equal(synthetic[0]?.hasAnyCover, false);
});

test('4. validateEntitiesAndContent reports 0 missing covers on live repo and detects synthetic missing story covers without breaking hasErrors', () => {
  const liveReport = validateEntitiesAndContent();
  assert.equal(liveReport.hasErrors, false);
  assert.equal(liveReport.summary.missingStoryCoversCount, 0);

  const syntheticReport = validateEntitiesAndContent({
    entities: [],
    idRedirects: {},
    imageHashes: {},
    glossary: { terms: [] },
    stories: {},
    longForm: [],
    publicDomainStories: [],
    modularStories: [
      {
        id: 'synthetic-no-cover',
        image: '',
        titles: { ar: 'قصة بلا غلاف', en: 'Story Without Cover', id: 'Kisah Tanpa Sampul', th: 'เรื่องไร้ปก' },
        chapters: [],
        bundles: {},
      },
    ],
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

  assert.equal(syntheticReport.hasErrors, false);
  assert.equal(syntheticReport.hasWarnings, true);
  assert.equal(syntheticReport.summary.missingStoryCoversCount, 1);
  assert.equal(syntheticReport.missingStoryCovers[0]?.id, 'synthetic-no-cover');
  assert.equal(syntheticReport.missingStoryCovers[0]?.expectedCardPath, '/images/stories/synthetic-no-cover.webp');
  assert.equal(syntheticReport.missingStoryCovers[0]?.expectedFullPath, '/images/stories/full/synthetic-no-cover.webp');
});

test('5. convertImageBufferToStoryWebp creates 800px card + 1600px full WebP and updates hashes in isolated tmpDir', async () => {
  assert.throws(() => validateUploadableStoryId('../evil'));
  assert.throws(() => validateUploadableStoryId('not-a-story'));
  assert.equal(validateUploadableStoryId('saba-marib'), 'saba-marib');

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mustakshif-story-cover-test-'));
  try {
    fs.mkdirSync(path.join(tmpRoot, 'src/content'), { recursive: true });
    fs.writeFileSync(path.join(tmpRoot, 'src/content/entityImageHashes.json'), '{}\n', 'utf8');

    const samplePng = path.join(tmpRoot, 'source-2000.png');
    await execFileAsync('convert', ['-size', '2000x1200', 'xc:#c28b3b', samplePng]);
    const inputBuffer = fs.readFileSync(samplePng);

    const result = await convertImageBufferToStoryWebp({
      storyId: 'saba-marib',
      inputBuffer,
      rootDir: tmpRoot,
      updateHashesFile: true,
    });

    assert.equal(result.ok, true);
    assert.equal(result.cardPath, '/images/stories/saba-marib.webp');
    assert.equal(result.fullPath, '/images/stories/full/saba-marib.webp');
    assert.equal(result.cardWidth, 800);
    assert.equal(result.fullWidth, 1600);

    const cardDisk = path.join(tmpRoot, result.cardDiskPath);
    const fullDisk = path.join(tmpRoot, result.fullDiskPath);
    assert.ok(fs.existsSync(cardDisk), '800px card WebP must be written');
    assert.ok(fs.existsSync(fullDisk), '1600px full WebP must be written');

    assert.equal(getWebpWidthFromBuffer(fs.readFileSync(cardDisk)), 800);
    assert.equal(getWebpWidthFromBuffer(fs.readFileSync(fullDisk)), 1600);

    const updatedHashes = JSON.parse(
      fs.readFileSync(path.join(tmpRoot, 'src/content/entityImageHashes.json'), 'utf8')
    ) as Record<string, string>;
    assert.equal(updatedHashes['/images/stories/saba-marib.webp'], result.cardHash);
    assert.equal(updatedHashes['/images/stories/full/saba-marib.webp'], result.fullHash);

    const liveStatuses = getLiveStoryCoverStatuses(tmpRoot);
    const sabaStatus = liveStatuses.find((s) => s.storyId === 'saba-marib');
    assert.equal(sabaStatus?.cardExists, true);
    assert.equal(sabaStatus?.fullExists, true);
    assert.equal(sabaStatus?.cardWidth, 800);
    assert.equal(sabaStatus?.fullWidth, 1600);
    assert.equal(sabaStatus?.cardHashed, true);
    assert.equal(sabaStatus?.fullHashed, true);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('6. DebugScreen exposes check-missing-story-covers slot and Story Covers upload panel', () => {
  const debugSource = fs.readFileSync(path.join(ROOT, 'src/screens/DebugScreen.tsx'), 'utf8');
  assert.ok(debugSource.includes("testId: 'check-missing-story-covers'"));
  assert.ok(debugSource.includes('data-testid="debug-story-covers-panel"'));
  assert.ok(debugSource.includes('/api/debug/story-cover?storyId='));
});
