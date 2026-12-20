import test from 'node:test';
import assert from 'node:assert/strict';

import {
  validateChapterTranslation,
  validateAllModularStoryTranslations,
  getStoryChapterLanguageAvailability,
  type ModularStoryBundleSet,
  type TranslationStatusFile,
} from './translationValidation';
import type { StoryBlock } from './storyParser';

const SAMPLE_AR_BLOCKS: StoryBlock[] = [
  { type: 'p', text: 'في قديم الزمان عند حصن الأبلق في تيماء.' },
  { type: 'break' },
  {
    type: 'verse',
    lines: ['إذا ما ضاق بالمرء الرجاء', 'فليس له سوى الشرف العزاء'],
  },
  {
    type: 'quran',
    lines: ['لَقَدْ كَانَ لِسَبَإٍ فِي مَسْكَنِهِمْ آيَةٌ'],
    source: 'سورة سبأ: 15',
    translation: '',
  },
  { type: 'note', text: 'تختلف الروايات في بعض التفاصيل.' },
];

test('validateChapterTranslation passes clean 1-to-1 translation and flags structural, Quran, Arabic, and glossary issues', () => {
  const cleanIssues = validateChapterTranslation({
    storyId: 'sample',
    chapterId: 'ch1',
    lang: 'en',
    arBlocks: SAMPLE_AR_BLOCKS,
    translatedChapter: {
      title: 'Chapter One: Fortress of Al-Ablaq',
      content: [
        { type: 'p', text: 'In ancient times at the Fortress of Al-Ablaq in Tayma.' },
        { type: 'break' },
        {
          type: 'verse',
          lines: [
            'Whenever hope grows narrow for a person,',
            'nothing remains for comfort except honor.',
          ],
          originalLines: ['إذا ما ضاق بالمرء الرجاء', 'فليس له سوى الشرف العزاء'],
        },
        {
          type: 'quran',
          lines: ['لَقَدْ كَانَ لِسَبَإٍ فِي مَسْكَنِهِمْ آيَةٌ'],
          source: 'سورة سبأ: 15',
          translation: '',
        },
        { type: 'note', text: 'Classical reports differ on a few details.' },
      ],
    },
  });
  assert.equal(cleanIssues.length, 0);

  const countMismatch = validateChapterTranslation({
    storyId: 'sample',
    chapterId: 'ch1',
    lang: 'en',
    arBlocks: SAMPLE_AR_BLOCKS,
    translatedChapter: {
      title: 'Chapter One',
      content: [{ type: 'p', text: 'Too short.' }],
    },
  });
  assert.equal(countMismatch.some((i) => i.code === 'block-count-mismatch'), true);

  const quranAiTranslated = validateChapterTranslation({
    storyId: 'sample',
    chapterId: 'ch1',
    lang: 'en',
    arBlocks: SAMPLE_AR_BLOCKS,
    translatedChapter: {
      title: 'Chapter One',
      content: [
        { type: 'p', text: 'Paragraph.' },
        { type: 'break' },
        { type: 'verse', lines: ['Line 1', 'Line 2'] },
        {
          type: 'quran',
          lines: ['لَقَدْ كَانَ لِسَبَإٍ فِي مَسْكَنِهِمْ آيَةٌ'],
          source: 'سورة سبأ: 15',
          translation: 'There was for Saba in their dwelling place a sign.',
        },
        { type: 'note', text: 'Note text.' },
      ],
    },
  });
  assert.equal(quranAiTranslated.some((i) => i.code === 'quran-ai-translated'), true);

  const leftoverArabicAndGlossary = validateChapterTranslation({
    storyId: 'sample',
    chapterId: 'ch1',
    lang: 'en',
    arBlocks: SAMPLE_AR_BLOCKS,
    translatedChapter: {
      title: 'Chapter One: Antara in Baghdad',
      content: [
        { type: 'p', text: 'Contains Arabic كلمة غير مترجمة inside English prose.' },
        { type: 'break' },
        { type: 'verse', lines: ['Line 1', 'Line 2'] },
        {
          type: 'quran',
          lines: ['لَقَدْ كَانَ لِسَبَإٍ فِي مَسْكَنِهِمْ آيَةٌ'],
          source: 'سورة سبأ: 15',
          translation: '',
        },
        { type: 'note', text: 'Another note about Djinn and Joha.' },
      ],
    },
  });
  assert.equal(leftoverArabicAndGlossary.some((i) => i.code === 'leftover-arabic'), true);
  assert.equal(leftoverArabicAndGlossary.some((i) => i.code === 'glossary-deviation'), true);

  const indonesianBetweenCheck = validateChapterTranslation({
    storyId: 'sample',
    chapterId: 'ch1',
    lang: 'id',
    arBlocks: SAMPLE_AR_BLOCKS,
    translatedChapter: {
      title: 'Bab Satu: Benteng Al-Ablaq',
      content: [
        { type: 'p', text: 'Benteng itu berdiri di antara dua gunung yang tinggi.' },
        { type: 'break' },
        { type: 'verse', lines: ['Baris pertama', 'Baris kedua'] },
        {
          type: 'quran',
          lines: ['لَقَدْ كَانَ لِسَبَإٍ فِي مَسْكَنِهِمْ آيَةٌ'],
          source: 'سورة سبأ: 15',
          translation: '',
        },
        { type: 'note', text: 'Riwayat berbeda di antara para perawi.' },
      ],
    },
  });
  assert.equal(indonesianBetweenCheck.some((i) => i.code === 'glossary-deviation'), false);

  const indonesianCapitalizedTypo = validateChapterTranslation({
    storyId: 'sample',
    chapterId: 'ch1',
    lang: 'id',
    arBlocks: SAMPLE_AR_BLOCKS,
    translatedChapter: {
      title: 'Bab Satu',
      content: [
        { type: 'p', text: 'Kisah tentang Antara bin Syaddad.' },
        { type: 'break' },
        { type: 'verse', lines: ['Baris pertama', 'Baris kedua'] },
        {
          type: 'quran',
          lines: ['لَقَدْ كَانَ لِسَبَإٍ فِي مَسْكَنِهِمْ آيَةٌ'],
          source: 'سورة سبأ: 15',
          translation: '',
        },
        { type: 'note', text: 'Catatan.' },
      ],
    },
  });
  assert.equal(indonesianCapitalizedTypo.some((i) => i.code === 'glossary-deviation'), true);
});

test('validateAllModularStoryTranslations aggregates counts and status mismatches accurately', () => {
  const syntheticBundle: ModularStoryBundleSet = {
    meta: {
      id: 'demo',
      type: 'story',
      culture: 'Arabic',
      origin: { lat: 24, lng: 45 },
      tags: ['heritage'],
      titles: { ar: 'تجربة', en: 'Demo', id: 'Demo', th: 'ตัวอย่าง' },
      chapters: [
        { id: 'c1', order: 1, free: true, entityIds: [] },
        { id: 'c2', order: 2, free: false, entityIds: [] },
      ],
    },
    ar: {
      id: 'demo',
      language: 'ar',
      chapters: {
        c1: { title: 'الأول', content: [{ type: 'p', text: 'نص عربي' }] },
      },
    },
    en: {
      id: 'demo',
      language: 'en',
      chapters: {
        c1: { title: 'First', content: [{ type: 'p', text: 'Arabic text' }] },
      },
    },
    id: { id: 'demo', language: 'id', chapters: {} },
    th: { id: 'demo', language: 'th', chapters: {} },
  };

  const syntheticStatus: TranslationStatusFile = {
    sourceLanguage: 'ar',
    targetLanguages: ['en', 'id', 'th'],
    stories: {
      demo: {
        title: { ar: 'تجربة', en: 'Demo', id: 'Demo', th: 'ตัวอย่าง' },
        chapters: {
          c1: {
            order: 1,
            free: true,
            hasArabicSource: true,
            statuses: { en: 'needs-review', id: 'needs-review', th: 'missing' },
          },
          c2: {
            order: 2,
            free: false,
            hasArabicSource: false,
            statuses: { en: 'missing', id: 'missing', th: 'missing' },
          },
        },
      },
    },
  };

  const report = validateAllModularStoryTranslations({
    bundles: [syntheticBundle],
    statusFile: syntheticStatus,
  });

  assert.equal(report.totalChaptersWithArabicSource, 1);
  assert.equal(report.totalChaptersMissingArabicSource, 1);
  assert.equal(report.totalsByLang.en.needsReview, 1);
  assert.equal(report.totalsByLang.en.noArabicSource, 1);
  assert.equal(report.totalsByLang.th.missing, 1);
  assert.equal(report.totalsByLang.id.errors, 1);
  assert.equal(report.isValid, false);
  assert.equal(
    report.issues.some((i) => i.lang === 'id' && i.code === 'status-mismatch'),
    true
  );

  const avail = getStoryChapterLanguageAvailability('antarah', 'abla');
  assert.equal(avail.ar, 'translated');
  assert.equal(avail.en, 'translated');
  assert.equal(avail.id, 'translated');
  assert.equal(avail.th, 'translated');

  const liveReport = validateAllModularStoryTranslations();
  assert.equal(liveReport.isValid, true);
  assert.equal(liveReport.issues.filter((i) => i.storyId === 'antarah').length, 0);
});
