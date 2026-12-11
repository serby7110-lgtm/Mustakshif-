import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function readLocale(lang: string): Record<string, any> {
  return JSON.parse(fs.readFileSync(path.resolve(`src/locales/${lang}.json`), 'utf-8'));
}

test('Story Reader Redesign: all 4 locales provide matching readerSettings, readerProgress, readerMenu, and debug preview keys', () => {
  const langs = ['ar', 'en', 'id', 'th'];
  const baseline = readLocale('ar');

  const requiredSections = ['readerSettings', 'readerProgress', 'readerMenu'] as const;
  for (const section of requiredSections) {
    assert.ok(baseline[section] && typeof baseline[section] === 'object', `ar missing ${section}`);
    const baseKeys = Object.keys(baseline[section]).sort();
    for (const l of langs) {
      const loc = readLocale(l);
      assert.ok(loc[section] && typeof loc[section] === 'object', `${l} missing ${section}`);
      assert.deepEqual(
        Object.keys(loc[section]).sort(),
        baseKeys,
        `${l}.${section} keys must match ar.${section}`
      );
      for (const k of baseKeys) {
        const val = loc[section][k];
        assert.equal(typeof val, 'string');
        assert.ok(val.trim().length > 0, `${l}.${section}.${k} must be non-empty`);
      }
    }
  }

  for (const l of langs) {
    const loc = readLocale(l);
    assert.ok(loc.debug?.readerPreviewTitle?.trim().length > 0, `${l}.debug.readerPreviewTitle required`);
    assert.ok(loc.debug?.readerPreviewDesc?.trim().length > 0, `${l}.debug.readerPreviewDesc required`);
  }
});

test('Story Reader Redesign: StoryBlockRenderer handles all 5 block types without forbidden translation or emojis', () => {
  const blockCode = fs.readFileSync(path.resolve('src/components/reader/StoryBlockRenderer.tsx'), 'utf-8');

  assert.ok(blockCode.includes("block.type === 'quran'"), 'Handles quran blocks');
  assert.ok(blockCode.includes("block.type === 'verse'"), 'Handles verse blocks');
  assert.ok(blockCode.includes("block.type === 'note'"), 'Handles note blocks');
  assert.ok(blockCode.includes("block.type === 'break'"), 'Handles break blocks');
  assert.ok(blockCode.includes('Amiri Quran'), 'Uses Amiri Quran font for quran blocks');
  assert.ok(blockCode.includes('splitVerseHemistichs'), 'Renders centered paired verse hemistichs');
  assert.ok(blockCode.includes('segmentThaiText'), 'Uses Intl.Segmenter word breaking helper for Thai');
  assert.ok(blockCode.includes('aria-expanded={noteExpanded}'), 'Note box has accessible expanded state');
  assert.ok(blockCode.includes('min-h-[44px]'), 'Interactive note toggle enforces >= 44px touch target');
  assert.equal(/[\u{1F300}-\u{1FAFF}]/u.test(blockCode), false, 'Must contain zero emojis');
});

test('Story Reader Redesign: ReaderSettingsSheet, StructuredStoryReader, ArticleScreen, and DebugScreen wiring', () => {
  const sheetCode = fs.readFileSync(path.resolve('src/components/reader/ReaderSettingsSheet.tsx'), 'utf-8');
  const readerCode = fs.readFileSync(path.resolve('src/components/reader/StructuredStoryReader.tsx'), 'utf-8');
  const articleCode = fs.readFileSync(path.resolve('src/screens/ArticleScreen.tsx'), 'utf-8');
  const debugCode = fs.readFileSync(path.resolve('src/screens/DebugScreen.tsx'), 'utf-8');
  const cssCode = fs.readFileSync(path.resolve('src/index.css'), 'utf-8');

  // Settings sheet
  assert.ok(sheetCode.includes("role=\"switch\""), 'Keep-screen-on uses accessible switch');
  assert.ok(sheetCode.includes('min-h-[44px]'), 'Controls enforce >= 44px touch targets');
  assert.ok(sheetCode.includes('Noto Naskh Arabic'), 'Includes Naskh Arabic font preview');
  assert.equal(/[\u{1F300}-\u{1FAFF}]/u.test(sheetCode), false, 'ReaderSettingsSheet must have zero emojis');

  // StructuredStoryReader
  assert.ok(readerCode.includes('wakeLock'), 'Integrates Wake Lock API');
  assert.ok(readerCode.includes('onFocusModeChange'), 'Notifies parent ArticleScreen on Focus Mode toggle');
  assert.ok(readerCode.includes('story-chapter-progress-bar'), 'Includes thin chapter progress bar');
  assert.ok(readerCode.includes('reader-settings-trigger'), 'Includes Aa settings trigger button');
  assert.ok(readerCode.includes('disclaimerCollapsed'), 'Persists collapsed disclaimer banner');
  assert.ok(readerCode.includes('navigator.share'), 'Supports navigator.share with clipboard fallback');
  assert.ok(readerCode.includes('handleCopyBlockWithSource'), 'Supports Copy text with source line');
  assert.ok(readerCode.includes('story-menu-listen-from-here'), 'Supports Start listening from here menu item');
  assert.equal(/[\u{1F300}-\u{1FAFF}]/u.test(readerCode), false, 'StructuredStoryReader must have zero emojis');

  // ArticleScreen & DebugScreen
  assert.ok(articleCode.includes('isReaderFocusMode'), 'ArticleScreen tracks reader Focus Mode');
  assert.ok(debugCode.includes('debug-reader-preview'), 'DebugScreen includes Reader Preview card');
  assert.ok(debugCode.includes('StoryBlockRenderer'), 'DebugScreen renders preview using StoryBlockRenderer');

  // CSS rules
  assert.ok(cssCode.includes('max-width: 38em'), 'Reader measure caps width around 38em');
  assert.ok(cssCode.includes('padding-inline: 18px'), 'Phone reading surface uses 18px side padding');
  assert.ok(cssCode.includes('text-align: start'), 'Prose uses text-align: start');
  assert.ok(cssCode.includes('prefers-reduced-motion: reduce'), 'Respects prefers-reduced-motion');
});
