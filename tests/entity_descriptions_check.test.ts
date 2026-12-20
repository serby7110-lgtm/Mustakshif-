/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Unit tests verifying all entities in the Ya'rub ibn Qahtan pack have grounded
 * Modern Standard Arabic descriptions (25-45 words, 2-3 sentences), fictional
 * prefixes, localized translations (en/id/th), zero empties, and zero duplicates.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  FICTIONAL_DESCRIPTION_PREFIX,
  checkStoryEntityDescriptions,
  type PackEntityDescInput,
  type RegistryEntityDescInput,
} from '../src/utils/entityDescriptionsCheck.ts';

const pack = JSON.parse(
  fs.readFileSync('public/content/packs/yarub-ibn-qahtan.pack.json', 'utf8')
) as { entities: Array<PackEntityDescInput & { summary?: Record<string, string> }> };

const registry = JSON.parse(
  fs.readFileSync('src/content/entities.json', 'utf8')
) as RegistryEntityDescInput[];

test('yarub-ibn-qahtan passes Entity descriptions check with 0 empty and 0 duplicates', () => {
  const report = checkStoryEntityDescriptions(pack.entities, registry);
  assert.equal(report.totalEntities, 55);
  assert.equal(report.withDescription, 55);
  assert.equal(report.addedFromPack, 54);
  assert.equal(report.reusedFromRegistry, 1);
  assert.equal(report.emptyCount, 0);
  assert.deepEqual(report.emptyIds, []);
  assert.deepEqual(report.duplicateNames, []);
  assert.deepEqual(report.missingFictionalPrefixIds, []);
  assert.equal(report.passed, true);
});

test('every newly added description obeys length, sentence, prefix, and translation rules', () => {
  const added = pack.entities.filter((e) => e.id !== 'e-saba');
  assert.equal(added.length, 54);

  for (const e of added) {
    const ar = (e.summary?.ar || '').trim();
    assert.ok(ar.length > 0, `Missing ar description for ${e.id}`);
    const words = ar.split(/\s+/).filter(Boolean);
    const sentences = ar.split(/[.؟!]/).map((s) => s.trim()).filter(Boolean);
    assert.ok(
      words.length >= 25 && words.length <= 45,
      `${e.id} word count ${words.length} outside [25, 45]`
    );
    assert.ok(
      sentences.length >= 2 && sentences.length <= 3,
      `${e.id} sentence count ${sentences.length} outside [2, 3]`
    );
    if (e.fictional === true) {
      assert.ok(
        ar.startsWith(FICTIONAL_DESCRIPTION_PREFIX),
        `${e.id} missing required fictional prefix`
      );
    }
    for (const lang of ['en', 'id', 'th']) {
      assert.ok(
        typeof e.summary?.[lang] === 'string' && e.summary[lang].trim().length > 15,
        `${e.id} missing ${lang} translation`
      );
    }
  }
});

test('genealogical and Ya’rub caution rules hold strictly', () => {
  const byId = new Map(pack.entities.map((e) => [e.id, e]));
  const yarub = byId.get('yarub')?.summary?.ar || '';
  assert.ok(yarub.includes('لا يُنسب إليه حديثٌ ولا سندٌ'));
  assert.ok(yarub.includes('حكمةٌ متخيَّلة'));

  const qahtan = byId.get('e-qahtan')?.summary?.ar || '';
  assert.ok(qahtan.includes('هود'));
  assert.ok(qahtan.includes('قبر'));
  assert.ok(qahtan.includes('التخيّل الأدبي'));

  // e-saba must NOT overwrite existing civ-saba registry entry
  assert.equal(byId.get('e-saba')?.summary?.ar, undefined);
  const civSaba = registry.find((r) => r.id === 'civ-saba');
  assert.ok((civSaba?.note?.ar || '').startsWith('بعد انهيار سدّ مأرب'));
});
