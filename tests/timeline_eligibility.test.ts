import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getEligibleTimelineEras,
  normalizeKnownMythEra,
  shouldShowEvolutionTimeline,
} from '../src/utils/timelineEligibility';

test('does not coerce unknown 14th-century Marinid/Mamluk eras to جاهلية', () => {
  assert.equal(normalizeKnownMythEra('القرن 8 هـ (١٣٢٥م)'), null);
  assert.equal(normalizeKnownMythEra('14th Century CE (1325)'), null);
  assert.equal(normalizeKnownMythEra(''), null);
  assert.equal(normalizeKnownMythEra('جاهلية'), 'جاهلية');
  assert.equal(normalizeKnownMythEra('صدر الإسلام'), 'صدر الإسلام');
  assert.equal(normalizeKnownMythEra('العصر العباسي'), 'العصر العباسي');
});

test('hides timeline for single-era stories like Ibn Battuta and Sinbad', () => {
  const ibnBattutaTimeline = [
    { era: 'القرن 8 هـ (١٣٢٥م)', note: 'الخروج من طنجة عبر المغرب الأوسط...' },
    { era: 'القرن 8 هـ (١٣٣٣–١٣٤٧م)', note: 'القضاء في سلطنة دلهي...' },
    { era: 'القرن 8 هـ (١٣٥٥م)', note: 'الاستقرار في فاس وإملاء الرحلة...' },
  ];
  assert.equal(shouldShowEvolutionTimeline(ibnBattutaTimeline), false);
  assert.deepEqual(getEligibleTimelineEras(ibnBattutaTimeline), []);

  const sinbadTimeline = [
    { era: 'العصر العباسي', note: 'رحلة أولى' },
    { era: 'العصر العباسي', note: 'رحلة ثانية' },
  ];
  assert.equal(shouldShowEvolutionTimeline(sinbadTimeline), false);
  assert.deepEqual(getEligibleTimelineEras(sinbadTimeline), ['العصر العباسي']);
});

test('shows timeline when >= 2 distinct recognized eras have notes', () => {
  const multiEra = [
    { era: 'جاهلية', note: 'خبر قديم' },
    { era: 'صدر الإسلام', note: 'أثر إسلامي' },
    { era: 'العصر العباسي', note: 'تدوين عباسي' },
  ];
  assert.equal(shouldShowEvolutionTimeline(multiEra), true);
  assert.deepEqual(getEligibleTimelineEras(multiEra), [
    'جاهلية',
    'صدر الإسلام',
    'العصر العباسي',
  ]);

  const missingNotes = [
    { era: 'جاهلية', note: 'خبر قديم' },
    { era: 'صدر الإسلام', note: '   ' },
  ];
  assert.equal(shouldShowEvolutionTimeline(missingNotes), false);
});
