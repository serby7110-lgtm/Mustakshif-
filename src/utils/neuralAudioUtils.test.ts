import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAudioStoragePath,
  buildNeuralAudioPlaylist,
  estimateChapterDryRun,
  extractSynthesizableParagraphs,
  formatByteSize,
  mergeAudioManifests,
  resolveChapterAudioAvailability,
  type AudioManifest,
} from './neuralAudioUtils';
import { GEMINI_TTS_MODEL, NARRATION_STYLE_PREFIX, TTS_VOICES } from '../content/ttsConfig';
import type { StoryBlock } from '../content/storyParser';

test('TTS config exposes single model constant, Mode A/B style prefixes, and 4-language voices', () => {
  assert.equal(GEMINI_TTS_MODEL, 'gemini-3.8-flash-lite-tts');
  assert.equal(NARRATION_STYLE_PREFIX.A, '');
  assert.equal(NARRATION_STYLE_PREFIX.B, 'Say in a calm, warm storytelling voice: ');
  for (const lang of ['ar', 'en', 'id', 'th'] as const) {
    assert.ok(TTS_VOICES[lang].male.length > 0);
    assert.ok(TTS_VOICES[lang].female.length > 0);
  }
});

test('buildAudioStoragePath matches audio/<storyId>/<lang>/<voice>/<chapterId>/<paragraphIndex>.mp3', () => {
  assert.equal(
    buildAudioStoragePath('saba-marib', 'ar', 'male', 'bilqis', 4),
    'audio/saba-marib/ar/male/bilqis/4.mp3'
  );
  assert.equal(
    buildAudioStoragePath('antarah', 'en', 'female', 'son-of-the-slave', 0),
    'audio/antarah/en/female/son-of-the-slave/0.mp3'
  );
});

test('extractSynthesizableParagraphs skips quran and breaks and applies pronunciation dictionary', () => {
  const blocks: StoryBlock[] = [
    { type: 'p', text: 'وقف السموأل في حصن الأبلق في تيماء.' },
    { type: 'quran', lines: ['لَقَدْ كَانَ لِسَبَإٍ فِي مَسْكَنِهِمْ آيَةٌ'], source: 'سورة سبأ' },
    { type: 'break' },
    { type: 'verse', lines: ['إذا المرء لم يدنس', 'من اللؤم عرضه'] },
  ];

  const out = extractSynthesizableParagraphs(blocks, 'samawal', 'ar', 'male', 'ch1');
  assert.equal(out.paragraphs.length, 2);
  assert.equal(out.skippedQuranCount, 1);
  assert.equal(out.breakCount, 1);
  assert.equal(out.paragraphs[0]?.blockIndex, 0);
  assert.equal(out.paragraphs[1]?.blockIndex, 3);
  assert.match(out.paragraphs[0]?.preparedText ?? '', /السَّمَوْءَل/);
  assert.match(out.paragraphs[0]?.preparedText ?? '', /الأَبْلَق/);
  assert.doesNotMatch(out.paragraphs.map((p) => p.preparedText).join(' '), /لَقَدْ كَانَ/);
});

test('resolveChapterAudioAvailability follows preferred voice -> alternate voice -> web-speech chain', () => {
  const manifest: AudioManifest = {
    version: 1,
    stories: {
      sinbad: {
        chapters: {
          'voyage-1': {
            ar: {
              male: { ready: true, paragraphs: [0, 1, 2] },
            },
          },
          'voyage-2': {
            ar: {
              noAudio: true,
            },
          },
        },
      },
    },
  };

  // Exact match
  const exact = resolveChapterAudioAvailability(manifest, 'sinbad', 'voyage-1', 'ar', 'male');
  assert.equal(exact.source, 'neural');
  assert.equal(exact.selectedVoice, 'male');
  assert.equal(exact.didFallbackVoice, false);

  // Preferred female missing -> falls back to male
  const fallbackOther = resolveChapterAudioAvailability(manifest, 'sinbad', 'voyage-1', 'ar', 'female');
  assert.equal(fallbackOther.source, 'neural');
  assert.equal(fallbackOther.selectedVoice, 'male');
  assert.equal(fallbackOther.didFallbackVoice, true);

  // Missing language -> falls back to web-speech
  const webSpeech = resolveChapterAudioAvailability(manifest, 'sinbad', 'voyage-1', 'en', 'male');
  assert.equal(webSpeech.source, 'web-speech');
  assert.equal(webSpeech.selectedVoice, null);

  // Marked no-audio -> falls back to web-speech
  const noAudio = resolveChapterAudioAvailability(manifest, 'sinbad', 'voyage-2', 'ar', 'male');
  assert.equal(noAudio.source, 'web-speech');
  assert.equal(noAudio.isNoAudioMarked, true);
});

test('buildNeuralAudioPlaylist skips quran blocks and inserts pause at breaks', () => {
  const blocks: StoryBlock[] = [
    { type: 'p', text: 'First paragraph.' },
    { type: 'quran', lines: ['بِسْمِ اللَّهِ'], source: 'Al-Fatihah' },
    { type: 'break' },
    { type: 'p', text: 'Second paragraph.' },
  ];

  const playlist = buildNeuralAudioPlaylist(blocks, 'saba-marib', 'en', 'female', 'ch1', [0, 3]);
  assert.equal(playlist.skippedQuranCount, 1);
  assert.equal(playlist.trackUrls.length, 2);
  assert.equal(playlist.items.length, 3);
  assert.equal(playlist.items[0]?.kind, 'track');
  assert.equal(playlist.items[0]?.blockIndex, 0);
  assert.equal(playlist.items[1]?.kind, 'break');
  assert.equal(playlist.items[2]?.kind, 'track');
  assert.equal(playlist.items[2]?.blockIndex, 3);
  assert.equal(playlist.blockToItemIndex[3], 2);
  assert.equal(playlist.blockToItemIndex[1], undefined);
});

test('mergeAudioManifests combines static and runtime manifests accurately', () => {
  const base: AudioManifest = {
    version: 1,
    stories: {
      sinbad: { chapters: {} },
    },
  };
  const overlay: Partial<AudioManifest> = {
    version: 1,
    stories: {
      sinbad: {
        chapters: {
          'voyage-1': {
            en: { female: { ready: true, paragraphs: [0, 1] } },
          },
        },
      },
    },
  };
  const merged = mergeAudioManifests(base, overlay);
  const res = resolveChapterAudioAvailability(merged, 'sinbad', 'voyage-1', 'en', 'female');
  assert.equal(res.source, 'neural');
  assert.deepEqual(res.paragraphs, [0, 1]);
});

test('estimateChapterDryRun calculates counts and USD estimate accurately', () => {
  const estimate = estimateChapterDryRun(
    [
      {
        id: 'ch1',
        blocks: [
          { type: 'p', text: 'In ancient times the caravan crossed the desert valley.' },
          { type: 'quran', lines: ['آية قرآنية'] },
          { type: 'break' },
        ],
      },
    ],
    'sinbad',
    'en',
    'male'
  );
  assert.equal(estimate.chapterCount, 1);
  assert.equal(estimate.paragraphCount, 1);
  assert.equal(estimate.skippedQuranCount, 1);
  assert.equal(estimate.breakCount, 1);
  assert.ok(estimate.estimatedUsdCost >= 0);
  assert.equal(formatByteSize(512), '512 B');
  assert.equal(formatByteSize(20480), '20 KB');
  assert.equal(formatByteSize(2 * 1024 * 1024), '2.0 MB');
});
