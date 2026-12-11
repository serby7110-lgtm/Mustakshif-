/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  inferVoiceGender,
  filterAndLabelVoicesForLang,
  selectBestVoice,
  splitTextIntoSentenceChunks,
  applyPronunciationDictionary,
  clampTtsRate,
  clampTtsPitch,
  loadNarrationSettings,
  saveNarrationSettings,
  TTS_CHUNK_MAX_CHARS,
  BREAK_PAUSE_MS,
  VERSE_RATE_MULTIPLIER,
} from './ttsUtils.ts';
import { buildStorySpeechQueue, type StoryBlock } from '../content/storyParser.ts';

describe('TTS utilities & story speech queue', () => {
  test('inferVoiceGender recognizes male/female voice names and returns unknown when ambiguous', () => {
    assert.equal(inferVoiceGender({ name: 'Microsoft Hamed Online (Natural)', voiceURI: 'hamed' }), 'man');
    assert.equal(inferVoiceGender({ name: 'Salma Arabic Female', voiceURI: 'salma' }), 'woman');
    assert.equal(inferVoiceGender({ name: 'Google Indonesian', voiceURI: 'google-id' }), 'unknown');
    assert.equal(inferVoiceGender({ name: 'Samsung TTS Engine 1', voiceURI: 'samsung-th' }), 'unknown');
  });

  test('filterAndLabelVoicesForLang filters by active language and numbers unknown voices sequentially', () => {
    const sampleVoices = [
      { name: 'Tarik', lang: 'ar-SA', voiceURI: 'tarik' },
      { name: 'Google Arabic', lang: 'ar_EG', voiceURI: 'google-ar-1' },
      { name: 'Samsung Arabic', lang: 'ar-SA', voiceURI: 'samsung-ar-2' },
      { name: 'Samantha', lang: 'en-US', voiceURI: 'samantha' },
      { name: 'Andika', lang: 'id-ID', voiceURI: 'andika' },
    ];

    const labeled = filterAndLabelVoicesForLang(sampleVoices, 'ar', {
      unknownVoicePattern: (num) => `Voice ${num}`,
      manLabel: 'Man',
      womanLabel: 'Woman',
    });

    assert.equal(labeled.length, 3);
    assert.equal(labeled[0].gender, 'man');
    assert.equal(labeled[1].gender, 'unknown');
    assert.equal(labeled[1].unknownIndex, 1);
    assert.ok(labeled[1].displayLabel.startsWith('Voice 1'));
    assert.equal(labeled[2].unknownIndex, 2);
    assert.ok(labeled[2].displayLabel.startsWith('Voice 2'));
  });

  test('selectBestVoice honors explicit voiceURI, then gender preference, then locale default', () => {
    const voices = [
      { name: 'Google Arabic', lang: 'ar-EG', voiceURI: 'g-ar', default: false },
      { name: 'Salma', lang: 'ar-SA', voiceURI: 'salma-uri', default: true },
      { name: 'Tarik', lang: 'ar-SA', voiceURI: 'tarik-uri', default: false },
    ];

    const exact = selectBestVoice(voices, 'ar', { voiceURI: 'g-ar', gender: 'man' });
    assert.equal(exact?.voiceURI, 'g-ar');

    const manPick = selectBestVoice(voices, 'ar', { voiceURI: null, gender: 'man' });
    assert.equal(manPick?.voiceURI, 'tarik-uri');

    const womanPick = selectBestVoice(voices, 'ar', { voiceURI: null, gender: 'woman' });
    assert.equal(womanPick?.voiceURI, 'salma-uri');
  });

  test('splitTextIntoSentenceChunks keeps every utterance <= 200 characters', () => {
    const longParagraph =
      'كان السموأل بن عادياء يقف على سور حصن الأبلق في تيماء ينظر إلى الأفق البعيد. ' +
      'وفي تلك الليلة وصلت قافلة تحمل الدروع والأمانة من امرئ القيس الكندي الذي كان يستعد لرحلة طويلة نحو الشمال. ' +
      'فلما علم الحارث بن أبي شمر بمكان الدروع زحف بجيشه نحو الحصن الحصين وحاصره أياماً متوالية دون أن يستطيع دخوله. ' +
      'ولم تضعف عزيمة السموأل لحظة واحدة رغم قسوة الحصار وشدة البلاء لأن العهد عنده أغلى من الحياة كلها.';

    const chunks = splitTextIntoSentenceChunks(longParagraph, TTS_CHUNK_MAX_CHARS);
    assert.ok(chunks.length >= 2);
    for (const chunk of chunks) {
      assert.ok(chunk.length <= TTS_CHUNK_MAX_CHARS, `Chunk too long (${chunk.length}): ${chunk}`);
    }
    assert.ok(chunks.join(' ').includes('السموأل'));
  });

  test('applyPronunciationDictionary replaces required Arabic and English names accurately', () => {
    const arInput =
      'حفظ السموأل دروع امرؤ القيس في الأبلق بتيماء، وبعث الحارث جيشه، كما في مأرب وبلقيس وطريفة وسرنديب والرخّ ومِهرجان.';
    const arSpoken = applyPronunciationDictionary(arInput, 'ar');
    assert.ok(arSpoken.includes('السَّمَوْءَل'));
    assert.ok(arSpoken.includes('امْرُؤُ الْقَيْس'));
    assert.ok(arSpoken.includes('الأَبْلَق'));
    assert.ok(arSpoken.includes('تَيْمَاء'));
    assert.ok(arSpoken.includes('الْحَارِث'));
    assert.ok(arSpoken.includes('مَأْرِب'));
    assert.ok(arSpoken.includes('بِلْقِيس'));
    assert.ok(arSpoken.includes('طَرِيفَة'));
    assert.ok(arSpoken.includes('سَرَنْدِيب'));
    assert.ok(arSpoken.includes('الرُّخّ'));
    assert.ok(arSpoken.includes('مِهْرَجَان'));

    const enInput = "At Al-Ablaq in Tayma, Samaw'al guarded the armor of Imru' al-Qais.";
    const enSpoken = applyPronunciationDictionary(enInput, 'en');
    assert.ok(enSpoken.includes('Al-Ab-laq'));
    assert.ok(enSpoken.includes('Tay-maa'));
    assert.ok(enSpoken.includes('As-Samaw-al'));
    assert.ok(enSpoken.includes('Im-ru al-Qays'));
  });

  test('clampTtsRate and clampTtsPitch constrain values cleanly to 0.7..1.3 and persist per language', () => {
    assert.equal(clampTtsRate(0.2), 0.7);
    assert.equal(clampTtsRate(1.9), 1.3);
    assert.equal(clampTtsPitch(0.1), 0.7);
    assert.equal(clampTtsPitch(2.5), 1.3);

    saveNarrationSettings('ar', { voiceURI: 'v-ar', gender: 'man', rate: 0.85, pitch: 1.15 });
    saveNarrationSettings('en', { voiceURI: 'v-en', gender: 'woman', rate: 1.25, pitch: 0.9 });

    const arSaved = loadNarrationSettings('ar');
    const enSaved = loadNarrationSettings('en');
    assert.equal(arSaved.voiceURI, 'v-ar');
    assert.equal(arSaved.gender, 'man');
    assert.equal(arSaved.rate, 0.85);
    assert.equal(enSaved.voiceURI, 'v-en');
    assert.equal(enSaved.gender, 'woman');
    assert.equal(enSaved.rate, 1.25);
  });

  test('buildStorySpeechQueue skips quran blocks completely, pauses on breaks, and slows down verses', () => {
    const blocks: StoryBlock[] = [
      { type: 'p', text: 'هذه فقرة أولى طويلة قليلاً تمهد لأحداث الحكاية.' },
      { type: 'quran', lines: ['لَقَدْ كَانَ لِسَبَإٍ فِي مَسْكَنِهِمْ آيَةٌ'], source: 'سورة سبأ: ١٥' },
      { type: 'break' },
      { type: 'verse', lines: ['إذا المرء لم يدنس من اللؤم عرضه', 'فكل رداء يرتديه جميل'] },
    ];

    const sq = buildStorySpeechQueue(blocks, 'الفصل الأول');

    // Quran block MUST NOT appear anywhere in queue or items
    assert.deepEqual(sq.skippedQuranBlockIndices, [1]);
    assert.equal(sq.blockToQueueIndex[1], undefined);
    for (const item of sq.items) {
      assert.ok(!item.text.includes('لِسَبَإٍ'), 'Quran text must never be queued for TTS');
    }

    // Break block produces a silent pause item
    const breakItem = sq.items.find((it) => it.kind === 'break');
    assert.ok(breakItem);
    assert.equal(breakItem.isSilentPause, true);
    assert.equal(breakItem.pauseAfterMs, BREAK_PAUSE_MS);

    // Verse lines are queued with slower rateMultiplier and mapped to blockIndex 3
    const verseItems = sq.items.filter((it) => it.kind === 'verse');
    assert.equal(verseItems.length, 2);
    assert.equal(verseItems[0].blockIndex, 3);
    assert.equal(verseItems[0].rateMultiplier, VERSE_RATE_MULTIPLIER);
    assert.equal(verseItems[1].blockIndex, 3);
  });
});
