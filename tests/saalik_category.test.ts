import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { addEntity } from '../src/content/entities';
import { ENTITIES } from '../src/content/entityCatalog';
import { validateEntitiesAndContent } from '../src/content/entityValidation';
import { getEntriesByCategory, getEntryById } from '../src/data/seed';
import entitiesJson from '../src/content/entities.json';
import mythsJson from '../app/src/main/assets/content/myths.json';
import enContent from '../src/content/en.json';
import idContent from '../src/content/id.json';
import thContent from '../src/content/th.json';

const NEW_SAALIK_IDS = [
  'amr-ibn-barraq',
  'abu-khirash-al-hudhali',
  'malik-ibn-al-rayb',
  'hajiz-al-azdi',
  'qays-ibn-al-haddadiyya',
  'sakhr-al-ghayy-al-hudhali',
] as const;

test('Saalik category contains 10 unique entries with no duplicate entity-category assignments', () => {
  const saalikEntries = getEntriesByCategory('sa3aleek');
  assert.equal(saalikEntries.length, 10);

  for (const id of ['myth-taabbata-sharran', 'myth-al-shanfara', 'myth-urwa-ibn-al-ward', 'myth-al-sulayk']) {
    assert.ok(saalikEntries.some((entry) => entry.id === id), `Existing entry ${id} missing from sa3aleek`);
  }

  for (const id of NEW_SAALIK_IDS) {
    const expectedImg = `/images/entities/${id}.webp`;
    const myth = getEntryById(`myth-${id}`);
    assert.ok(myth, `Missing myth-${id}`);
    assert.equal(myth.category, 'sa3aleek');
    assert.equal(myth.heroImage, expectedImg, `Expected wired heroImage for ${id}`);

    const entity = ENTITIES.find((e) => e.id === id);
    assert.ok(entity, `Missing entity ${id}`);
    assert.equal(entity.image, expectedImg);
    assert.ok(fs.existsSync(path.resolve('public', `images/entities/${id}.webp`)));
    assert.ok(fs.existsSync(path.resolve('public', `images/entities/full/${id}.webp`)));
    const rawEntity = (entitiesJson as Array<{ id: string; category?: string }>).find((e) => e.id === id);
    assert.equal(rawEntity?.category, 'sa3aleek');
  }

  const entityIdToCategories = new Map<string, Set<string>>();
  for (const myth of mythsJson as Array<{ entityId?: string; category: string }>) {
    if (!myth.entityId) continue;
    if (!entityIdToCategories.has(myth.entityId)) {
      entityIdToCategories.set(myth.entityId, new Set());
    }
    entityIdToCategories.get(myth.entityId)!.add(myth.category);
  }
  for (const [eid, cats] of entityIdToCategories.entries()) {
    assert.equal(cats.size, 1, `Entity ${eid} appears in multiple categories: ${[...cats].join(', ')}`);
  }
});

test('addEntity() rejects duplicate Al-Sulayk ibn al-Sulaka and validation passes with 0 blocking errors', () => {
  assert.throws(
    () =>
      addEntity({
        id: 'al-sulayk-duplicate-check',
        type: 'hero',
        name: {
          ar: 'السليك بن السلكة',
          en: 'Al-Sulayk ibn al-Sulaka',
          id: 'As-Sulaik bin as-Sulakah',
          th: 'อัซซุลัยก์',
        },
        aliases: { ar: [], en: [], id: [], th: [] },
        cultures: ['arabian'],
        image: '',
        related: [],
      }),
    /duplicates name\/alias/
  );

  const report = validateEntitiesAndContent();
  assert.equal(report.hasErrors, false, JSON.stringify(report));
  assert.equal(report.summary.missingTranslationKeysCount, 0);
  assert.equal(report.summary.unreplacedKeysCount, 0);
});

test('Special scholarly annotations, historical status, and image/verse rules are satisfied for new Saalik entries', () => {
  const abuKhirash = getEntryById('myth-abu-khirash-al-hudhali');
  assert.ok(abuKhirash);
  assert.equal(abuKhirash.reliability, 'reported-in-sources');
  assert.ok(abuKhirash.blocks?.some((b) => b.type === 'note' && b.text?.includes('الإصابة')));
  assert.ok(
    (enContent.myths['myth-abu-khirash-al-hudhali']?.blocks ?? []).some(
      (b: { text?: string }) => b.text?.toLowerCase().includes('differs between sources')
    )
  );

  const malik = getEntryById('myth-malik-ibn-al-rayb');
  assert.ok(malik);
  assert.equal(malik.reliability, 'historical');

  const hajiz = getEntryById('myth-hajiz-al-azdi');
  assert.ok(hajiz);
  assert.ok(hajiz.blocks?.some((b) => b.type === 'note' && b.text?.includes('قلة المصادر')));

  const sakhr = getEntryById('myth-sakhr-al-ghayy-al-hudhali');
  assert.ok(sakhr);
  assert.ok(sakhr.blocks?.some((b) => b.type === 'note' && b.text?.includes('يحتاج إلى مراجعة')));

  for (const id of NEW_SAALIK_IDS) {
    const mythId = `myth-${id}`;
    const myth = getEntryById(mythId);
    assert.ok(myth);
    for (const blk of myth.blocks ?? []) {
      assert.notEqual(blk.type, 'verse', `${mythId} must not embed unverified verses`);
      assert.notEqual((blk as { type: string }).type, 'quran', `${mythId} must not quote Quran`);
    }
    assert.ok((enContent.myths as Record<string, unknown>)[mythId], `Missing en translation for ${mythId}`);
    assert.ok((idContent.myths as Record<string, unknown>)[mythId], `Missing id translation for ${mythId}`);
    assert.ok((thContent.myths as Record<string, unknown>)[mythId], `Missing th translation for ${mythId}`);
  }
});

test('HomeScreen computes dynamic count and subtitle for sa3aleek and VERIFY.md / image-prompts-saalik.md document all 6 figures', () => {
  const homeCode = fs.readFileSync(path.resolve('src/screens/HomeScreen.tsx'), 'utf8');
  assert.match(homeCode, /cat\.key === 'seers' \|\| cat\.key === 'sa3aleek'/);

  const verifyMd = fs.readFileSync(path.resolve('VERIFY.md'), 'utf8');
  const promptsMd = fs.readFileSync(path.resolve('image-prompts-saalik.md'), 'utf8');
  for (const id of NEW_SAALIK_IDS) {
    assert.ok(verifyMd.includes(id), `VERIFY.md missing ${id}`);
    assert.ok(promptsMd.includes(id), `image-prompts-saalik.md missing ${id}`);
  }
});
