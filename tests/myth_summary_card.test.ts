import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildMythCardPayload,
  getCardDimensions,
  sanitizeCardFilename,
  truncateCardSummary,
  wrapCanvasText,
  type MythCardInput,
} from '../src/utils/mythSummaryCard';

const baseInput: MythCardInput = {
  id: 'myth-ghul',
  name: 'الغول',
  latinName: 'Al-Ghul',
  typeLabel: 'كائن أسطوري',
  region: 'الجزيرة العربية',
  period: 'الجاهلية',
  summary: 'مخلوق الصحراء المرعب الذي يتشبّه بالمسافرين ليُضلّهم عن الطريق في ليالي القفر الطويلة.',
  sourceTitle: 'كتاب الأصنام',
  sourceAuthor: 'هشام الكلبي',
  sourceYear: 'القرن 2 هـ',
  tags: ['رعب', 'خرافي', 'صحراء', 'زائد'],
  heroImageUrl: '/images/entities/ghul.webp',
  imageRestricted: false,
  brandTitle: 'مُسْتَكْشِف',
  brandSubtitle: 'موسوعة الأساطير العربية',
  sourcePrefix: 'المصدر:',
  dir: 'rtl',
  lang: 'ar',
};

test('getCardDimensions returns expected social-media aspect ratios', () => {
  assert.deepEqual(getCardDimensions('portrait'), { width: 1080, height: 1350, aspectRatio: '4 / 5' });
  assert.deepEqual(getCardDimensions('story'), { width: 1080, height: 1920, aspectRatio: '9 / 16' });
  assert.deepEqual(getCardDimensions('square'), { width: 1080, height: 1080, aspectRatio: '1 / 1' });
});

test('sanitizeCardFilename produces clean PNG filenames across scripts', () => {
  assert.equal(sanitizeCardFilename('myth-ghul', 'الغول', 'portrait'), 'mustakshif-myth-ghul-portrait.png');
  assert.equal(sanitizeCardFilename('', 'Al-Ghul / Desert?', 'square'), 'mustakshif-al-ghul-desert-square.png');
  assert.equal(sanitizeCardFilename('', '!!!', 'story'), 'mustakshif-myth-card-story.png');
});

test('truncateCardSummary preserves short text and trims long text at word boundary', () => {
  assert.equal(truncateCardSummary('Short summary.', 100), 'Short summary.');
  const longText = 'This is a long mythological summary sentence that keeps flowing across many words without stopping early.';
  const truncated = truncateCardSummary(longText, 50);
  assert.ok(truncated.endsWith('…'));
  assert.ok(truncated.length <= 51);
});

test('wrapCanvasText wraps lines within maxWidth and clamps to maxLines with ellipsis', () => {
  const measure = (s: string) => s.length * 10;
  const lines = wrapCanvasText('one two three four five six seven eight nine ten', 120, measure, 3);
  assert.equal(lines.length, 3);
  assert.ok(lines[2].endsWith('…'));
  for (const line of lines) {
    assert.ok(measure(line) <= 120, `line too wide: ${line}`);
  }
});

test('buildMythCardPayload respects toggles and suppresses restricted images', () => {
  const full = buildMythCardPayload(baseInput, {
    format: 'portrait',
    theme: 'manuscript',
    showSource: true,
    showTags: true,
  } as { format: 'portrait'; showSource: boolean; showTags: boolean });

  assert.equal(full.title, 'الغول');
  assert.equal(full.latinName, 'Al-Ghul');
  assert.equal(full.metaLine, 'كائن أسطوري · الجزيرة العربية · الجاهلية');
  assert.equal(full.tags.length, 3);
  assert.ok(full.sourceLine.includes('كتاب الأصنام'));
  assert.equal(full.heroImageUrl, '/images/entities/ghul.webp');

  const restricted = buildMythCardPayload(
    { ...baseInput, imageRestricted: true },
    { format: 'square', showSource: false, showTags: false }
  );
  assert.equal(restricted.heroImageUrl, '');
  assert.equal(restricted.sourceLine, '');
  assert.deepEqual(restricted.tags, []);

  const englishIncluded = buildMythCardPayload(
    { ...baseInput, name: 'Al-Ghul (The Ghoul)', latinName: 'Al-Ghul' },
    { format: 'portrait', showSource: true, showTags: true }
  );
  assert.equal(englishIncluded.latinName, '');
});

test('locale files contain all summary card export translation keys', () => {
  const requiredKeys = [
    'cardExportAction',
    'cardExportTitle',
    'cardFormatPortrait',
    'cardFormatStory',
    'cardFormatSquare',
    'cardThemeManuscript',
    'cardThemeParchment',
    'cardThemeEmerald',
    'cardDownloadBtn',
    'cardShareBtn',
    'cardCopyBtn',
    'cardExportDownloaded',
    'cardExportError',
  ];
  for (const file of ['ar.json', 'en.json', 'id.json', 'th.json']) {
    const data = JSON.parse(fs.readFileSync(`src/locales/${file}`, 'utf8'));
    for (const key of requiredKeys) {
      assert.equal(typeof data.article?.[key], 'string', `Missing article.${key} in ${file}`);
      assert.ok(data.article[key].trim().length > 0, `Empty article.${key} in ${file}`);
    }
  }
});
