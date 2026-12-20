import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isModularStoryId, loadModularStory } from '../src/content/storyLoader';
import { resolveChapterIllustrations } from '../src/content/storyParser';
import { validateEntitiesAndContent } from '../src/content/entityValidation';
import { validateAllModularStoryTranslations } from '../src/content/translationValidation';
import { getEntriesByCategory, getEntryById } from '../src/data/seed';
import { resolveCanonicalId } from '../src/data/types';
import { getLocalizedEntry } from '../src/content/index';
import { CONTENT_CATALOG } from '../src/content/catalog';

const ROOT = process.cwd();

test('hubal-story merges directly into myth-hubal with 4 pure historical chapters and zero literary re-imagining', async () => {
  assert.equal(resolveCanonicalId('hubal-story'), 'myth-hubal');
  assert.equal(resolveCanonicalId('hubal'), 'myth-hubal');
  assert.equal(isModularStoryId('myth-hubal'), true);

  const story = await loadModularStory('myth-hubal', 'ar');
  assert.ok(story, 'Expected myth-hubal modular story to load');
  assert.equal(story.chapters.length, 4);

  const ch1Illustrations = resolveChapterIllustrations(story.meta, 'hubal-1');
  assert.equal(ch1Illustrations.all.length, 1);
  assert.equal(ch1Illustrations.all[0].src, '/images/stories/hubal-story.webp');
  assert.equal(ch1Illustrations.all[0].aspect, '16:9');

  for (const ch of story.chapters) {
    assert.ok(!ch.descriptor.parts || ch.descriptor.parts.length === 0, `Chapter ${ch.descriptor.id} must not have split emotional/sira parts`);
    assert.ok(ch.content.length >= 4, `Chapter ${ch.descriptor.id} should have content blocks`);
    const joined = JSON.stringify(ch.content);
    assert.equal(joined.includes('تخيّل أدبي'), false);
    assert.equal(joined.includes('الجانب الوجداني'), false);
    assert.equal(joined.includes('"emotional"'), false);
  }
});

test('gods category and catalog show strictly one unified Hubal entry using the new 3:4 idol image', () => {
  const rawEntities = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/content/entities.json'), 'utf8'));
  const entityList: Array<{ id: string }> = Array.isArray(rawEntities)
    ? rawEntities
    : rawEntities.entities;
  const hubalEntities = entityList.filter((e) => e.id === 'hubal' || e.id.includes('hubal'));
  assert.equal(hubalEntities.length, 1);
  assert.equal(hubalEntities[0].id, 'hubal');

  const gods = getEntriesByCategory('gods');
  const allHubalInGods = gods.filter((g) => g.id.includes('hubal'));
  assert.equal(allHubalInGods.length, 1);
  assert.equal(allHubalInGods[0].id, 'myth-hubal');

  const catalogHubals = CONTENT_CATALOG.filter((c) => c.id.includes('hubal'));
  assert.equal(catalogHubals.length, 1);
  assert.equal(catalogHubals[0].id, 'myth-hubal');

  const entry = getEntryById('myth-hubal');
  assert.ok(entry);
  assert.equal(entry.isHistorical, true);
  assert.equal(entry.isModularStory, true);
  assert.equal(entry.entryType, 'تاريخ وأخبار العرب');
  assert.equal(entry.typeLabel, 'تاريخ وأخبار العرب');
  assert.equal(entry.heroImage, '/images/entities/hubal.webp');
  assert.ok(fs.existsSync(path.join(ROOT, 'public/images/entities/hubal.webp')));
  assert.ok(fs.existsSync(path.join(ROOT, 'public/images/entities/full/hubal.webp')));
  assert.ok(fs.existsSync(path.join(ROOT, 'public/images/stories/hubal-story.webp')));

  for (const lang of ['ar', 'en', 'id', 'th'] as const) {
    const localized = getLocalizedEntry(entry, lang);
    assert.ok(localized.name && localized.name.length > 0);
  }
});

test('entityValidation and translationValidation pass with zero errors after merge', () => {
  const val = validateEntitiesAndContent();
  assert.equal(val.hasErrors, false, `entityValidation errors: ${JSON.stringify(val)}`);

  const tval = validateAllModularStoryTranslations();
  assert.equal(tval.isValid, true, `translationValidation issues: ${JSON.stringify(tval.issues)}`);
  assert.ok(tval.stories.some((s) => s.storyId === 'hubal-story' && s.chaptersWithArabicSource === 4));
});
