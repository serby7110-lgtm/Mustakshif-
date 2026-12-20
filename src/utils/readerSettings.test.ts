import test from 'node:test';
import assert from 'node:assert/strict';
import {
  READER_THEMES,
  getStoryReaderTypography,
  segmentThaiText,
  splitVerseHemistichs,
  estimateChapterReadingMinutes,
  computeContrastRatio,
  clampChapterPercent,
} from './readerSettings';

test('Story reader defaults per language match exact px and line-height specs', () => {
  const arDefault = getStoryReaderTypography('ar', 'md', 'relaxed');
  assert.equal(arDefault.fontSizePx, 18);
  assert.equal(arDefault.lineHeight, 1.95);
  assert.equal(arDefault.textAlign, 'start');
  assert.equal(arDefault.hyphens, 'none');
  assert.equal(arDefault.openingStyle, 'none');
  assert.ok(arDefault.fontFamily.includes('Cairo'));

  const arNaskh = getStoryReaderTypography('ar', 'md', 'relaxed', 'naskh');
  assert.ok(arNaskh.fontFamily.includes('Noto Naskh Arabic'));

  const arSans = getStoryReaderTypography('ar', 'md', 'comfortable', 'sans');
  assert.equal(arSans.lineHeight, 1.75);
  assert.ok(arSans.fontFamily.includes('Cairo'));

  const en = getStoryReaderTypography('en', 'md', 'relaxed', 'naskh');
  assert.equal(en.fontSizePx, 18);
  assert.equal(en.lineHeight, 1.9);
  assert.equal(en.hyphens, 'auto');
  assert.equal(en.openingStyle, 'none');
  assert.ok(en.fontFamily.includes('Plus Jakarta Sans'));
  assert.ok(en.fontFamily.includes('Cairo'));
  assert.ok(en.headingFontFamily.includes('Plus Jakarta Sans'));
  assert.ok(en.verseFontFamily.includes('Plus Jakarta Sans'));

  const id = getStoryReaderTypography('id', 'md', 'relaxed', 'naskh');
  assert.equal(id.fontSizePx, 18);
  assert.equal(id.lineHeight, 1.9);
  assert.equal(id.hyphens, 'auto');
  assert.equal(id.openingStyle, 'none');
  assert.ok(id.fontFamily.includes('Plus Jakarta Sans'));
  assert.ok(id.fontFamily.includes('Cairo'));

  const th = getStoryReaderTypography('th', 'md', 'relaxed', 'naskh');
  assert.equal(th.fontSizePx, 19);
  assert.equal(th.lineHeight, 1.9);
  assert.ok(th.fontFamily.includes('Noto Sans Thai'));
  assert.ok(th.fontFamily.includes('Cairo'));
  assert.equal(th.wordBreak, 'normal');
  assert.equal(th.lineBreak, 'auto');
  assert.equal(th.openingStyle, 'none');
});

test('5 font-size steps scale monotonically in every language', () => {
  const steps = ['xs', 'sm', 'md', 'lg', 'xl'] as const;
  for (const lang of ['ar', 'en', 'id', 'th'] as const) {
    const pxList = steps.map((s) => getStoryReaderTypography(lang, s, 'relaxed', 'naskh').fontSizePx);
    for (let i = 1; i < pxList.length; i++) {
      assert.ok(pxList[i] > pxList[i - 1], `Expected monotonic increase for ${lang}`);
    }
  }
});

test('Light, Sepia, and Dark reader themes avoid pure #000/#FFF in dark and satisfy >= 4.5:1 contrast', () => {
  assert.notEqual(READER_THEMES.dark.bg.toUpperCase(), '#000000');
  assert.notEqual(READER_THEMES.dark.textPrimary.toUpperCase(), '#FFFFFF');

  for (const theme of Object.values(READER_THEMES)) {
    const primaryOnBg = computeContrastRatio(theme.textPrimary, theme.bg);
    const secondaryOnBg = computeContrastRatio(theme.textSecondary, theme.bg);
    const primaryOnSurface = computeContrastRatio(theme.textPrimary, theme.surface);
    const secondaryOnSurface = computeContrastRatio(theme.textSecondary, theme.surface);
    const primaryOnNote = computeContrastRatio(theme.textPrimary, theme.noteBg);
    const primaryOnQuran = computeContrastRatio(theme.textPrimary, theme.quranBg);
    const accentOnBg = computeContrastRatio(theme.accent, theme.bg);

    assert.ok(primaryOnBg >= 7, `${theme.id} primaryOnBg too low: ${primaryOnBg}`);
    assert.ok(secondaryOnBg >= 4.5, `${theme.id} secondaryOnBg too low: ${secondaryOnBg}`);
    assert.ok(primaryOnSurface >= 4.5, `${theme.id} primaryOnSurface too low: ${primaryOnSurface}`);
    assert.ok(secondaryOnSurface >= 4.5, `${theme.id} secondaryOnSurface too low: ${secondaryOnSurface}`);
    assert.ok(primaryOnNote >= 4.5, `${theme.id} primaryOnNote too low: ${primaryOnNote}`);
    assert.ok(primaryOnQuran >= 4.5, `${theme.id} primaryOnQuran too low: ${primaryOnQuran}`);
    assert.ok(accentOnBg >= 4.5, `${theme.id} accentOnBg too low: ${accentOnBg}`);
  }
});

test('segmentThaiText adds soft break points inside Thai text while leaving Arabic/English untouched', () => {
  const thaiSample = 'ซินแบดนักเดินเรือออกเดินทางจากเมืองบัสเราะฮ์';
  const segmented = segmentThaiText(thaiSample);
  assert.equal(segmented.replace(/\u200B/g, ''), thaiSample);
  if (typeof (Intl as unknown as { Segmenter?: unknown }).Segmenter === 'function') {
    assert.ok(segmented.includes('\u200B'), 'Expected zero-width space break opportunities in Thai');
  }

  const arabicSample = 'في بغداد في أيام هارون الرشيد';
  assert.equal(segmentThaiText(arabicSample), arabicSample);
});

test('splitVerseHemistichs pairs Arabic hemistichs cleanly and preserves odd counts', () => {
  const paired = splitVerseHemistichs([
    'إذا ما ضاقَ بالمرءِ الرجاءُ',
    'فليسَ له سوى الشرفِ العزاءُ',
    'وما الأموالُ إلا ما تبقّى',
    'من الذكرى إذا فنيَ البقاءُ',
  ]);
  assert.equal(paired.length, 2);
  assert.equal(paired[0].first, 'إذا ما ضاقَ بالمرءِ الرجاءُ');
  assert.equal(paired[0].second, 'فليسَ له سوى الشرفِ العزاءُ');

  const odd = splitVerseHemistichs(['Line 1', 'Line 2', 'Line 3']);
  assert.equal(odd.length, 3);
  assert.equal(odd[0].second, undefined);
});

test('estimateChapterReadingMinutes and clampChapterPercent handle edge cases cleanly', () => {
  assert.equal(estimateChapterReadingMinutes([]), 1);
  assert.equal(
    estimateChapterReadingMinutes([
      { type: 'p', text: Array(400).fill('كلمة').join(' ') },
      { type: 'break' },
    ], 'ar'),
    3
  );
  assert.equal(clampChapterPercent(-5), 0);
  assert.equal(clampChapterPercent(145), 100);
  assert.equal(clampChapterPercent(42.6), 43);
});
