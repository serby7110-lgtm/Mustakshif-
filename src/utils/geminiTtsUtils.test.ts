import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHUNK_CHARS,
  DAILY_GEMINI_TTS_LIMIT,
  DEFAULT_NARRATION_STYLE_MODE,
  GEMINI_TTS_MODEL,
  NARRATION_STYLE_PREFIX,
  QURAN_SKIP_PAUSE_MS,
  TTS_VOICES,
  formatGeminiStylePrompt,
} from '../content/ttsConfig.ts';
import type { StoryBlock } from '../content/storyParser.ts';
import {
  GeminiTtsError,
  GeminiTtsQueueManager,
  buildChapterTtsPlan,
  buildGeminiPreparedTextAndPrompt,
  buildGeminiStoryQueue,
  computeChapterMergedCacheKey,
  computeGeminiAudioCacheKey,
  estimateActiveBlockAtTime,
  estimateTimestampForBlock,
  estimateTotalChapterSeconds,
  getGeminiTtsStats,
  recordGeminiTtsGenerated,
  resetGeminiTtsStats,
  resolveGeminiVoiceName,
  sanitizeTtsText,
  splitParagraphForGeminiTts,
} from './geminiTtsUtils.ts';
import type { GeminiAudioCacheAdapter } from './geminiAudioCache.ts';
import { encodePcm16ToWavBytes, uint8ArrayToBase64 } from './wavAudioUtils.ts';

function makeFakeWavBase64(frames: number = 1200): string {
  const pcm = new Uint8Array(frames * 2);
  const view = new DataView(pcm.buffer);
  for (let i = 0; i < frames; i += 1) {
    view.setInt16(i * 2, 1600, true);
  }
  return uint8ArrayToBase64(encodePcm16ToWavBytes(pcm, 24000, 1));
}

function makeMemoryCache(): GeminiAudioCacheAdapter {
  const store = new Map<string, Uint8Array>();
  return {
    get: async (k) => store.get(k) ?? null,
    set: async (k, bytes) => {
      store.set(k, bytes);
    },
    clear: async () => store.clear(),
    count: async () => store.size,
  };
}

test('ttsConfig uses documented prebuilt voices, CHUNK_CHARS=2000, DAILY_GEMINI_TTS_LIMIT=40, and Mode A/B style prefixes', () => {
  assert.equal(GEMINI_TTS_MODEL, 'gemini-3.8-flash-lite-tts');
  assert.equal(CHUNK_CHARS, 2000);
  assert.equal(DAILY_GEMINI_TTS_LIMIT, 40);
  assert.equal(QURAN_SKIP_PAUSE_MS, 1500);
  assert.equal(DEFAULT_NARRATION_STYLE_MODE, 'A');
  assert.equal(NARRATION_STYLE_PREFIX.A, '');
  assert.equal(NARRATION_STYLE_PREFIX.B, 'Say in a calm, warm storytelling voice: ');

  for (const lang of ['ar', 'en', 'id', 'th'] as const) {
    assert.ok(['Charon', 'Orus'].includes(TTS_VOICES[lang].male));
    assert.ok(['Kore', 'Aoede'].includes(TTS_VOICES[lang].female));
  }

  assert.equal(formatGeminiStylePrompt('Hello world.', 'A'), 'Hello world.');
  assert.equal(
    formatGeminiStylePrompt('Hello world.', 'B'),
    'Say in a calm, warm storytelling voice: Hello world.'
  );
});

test('sanitizeTtsText strips UI artifacts, paragraph badges, markdown, and emojis while keeping pure prose', () => {
  const dirty =
    '★ #12 **استمع من هنا** #3 اختلاف الروايات: قال **السندباد** في *رحلته* ✨: `انطلقنا` نحو البحر.';
  const clean = sanitizeTtsText(dirty);
  assert.ok(!clean.includes('#12'));
  assert.ok(!clean.includes('#3'));
  assert.ok(!clean.includes('★'));
  assert.ok(!clean.includes('استمع من هنا'));
  assert.ok(!clean.includes('اختلاف الروايات'));
  assert.ok(!clean.includes('**'));
  assert.ok(!clean.includes('*'));
  assert.ok(!clean.includes('`'));
  assert.ok(!clean.includes('✨'));
  assert.ok(clean.includes('قال السندباد في رحلته : انطلقنا نحو البحر.') || clean.includes('قال السندباد في رحلته'));
});

test('buildGeminiPreparedTextAndPrompt applies pronunciation dictionary without long English instructions', () => {
  const raw = 'أبحر السندباد من البصرة نحو الواق واق.';
  const modeA = buildGeminiPreparedTextAndPrompt(raw, 'ar', 'A');
  assert.notEqual(modeA.preparedText, raw);
  assert.equal(modeA.promptText, modeA.preparedText);
  assert.ok(!/read the following text/i.test(modeA.promptText));
  assert.ok(!/arabic/i.test(modeA.promptText));

  const modeB = buildGeminiPreparedTextAndPrompt(raw, 'ar', 'B');
  assert.equal(modeB.promptText, `${NARRATION_STYLE_PREFIX.B}${modeB.preparedText}`);
});

test('splitParagraphForGeminiTts keeps <=2000 char paragraphs single and splits >2000 char paragraphs cleanly', () => {
  const shortText = 'هذه فقرة قصيرة تتحدث عن رحلة السندباد الأولى في البحر الواسع.';
  assert.deepEqual(splitParagraphForGeminiTts(shortText), [shortText]);

  const sentence = 'This ancient caravan crossed the endless golden dunes under silent stars. ';
  const longText = sentence.repeat(32).trim(); // ~2336 chars
  assert.ok(longText.length > CHUNK_CHARS);
  const chunks = splitParagraphForGeminiTts(longText);
  assert.ok(chunks.length >= 2);
  chunks.forEach((c) => assert.ok(c.length <= CHUNK_CHARS));
});

test('buildChapterTtsPlan groups paragraphs up to CHUNK_CHARS, skips Quran with 1500ms pause, and tracks timestamps', () => {
  const paraA = 'الفقرة الأولى القصيرة عن بغداد وميناء البصرة القديم. '.repeat(12).trim();
  const paraB = 'ثم أبحرت السفن عبر الخليج نحو الجزر المجهولة. '.repeat(14).trim();
  const paraC = 'وبعد مرور أيام ظهر البر من بعيد وسط الضباب البحري. '.repeat(8).trim();
  const blocks: StoryBlock[] = [
    { type: 'p', text: paraA },
    { type: 'quran', lines: ['وَتَرَى الْجِبَالَ تَحْسَبُهَا جَامِدَةً'], source: 'النمل: 88' },
    { type: 'p', text: paraB },
    { type: 'break' },
    { type: 'note', text: 'اختلف الرواة في اسم الجزيرة التي رسوا عليها.' },
    { type: 'p', text: paraC },
  ];

  const planDefault = buildChapterTtsPlan({
    blocks,
    chapterTitle: 'الرحلة الثانية',
    chunkChars: CHUNK_CHARS,
  });

  assert.equal(planDefault.skippedQuranCount, 1);
  assert.ok(planDefault.chunks.length >= 2);
  assert.ok(!planDefault.chunks.some((c) => c.rawText.includes('تَحْسَبُهَا')));
  assert.ok(!planDefault.chunks.some((c) => c.rawText.includes('اختلف الرواة')));
  assert.equal(planDefault.blockLocations[1], undefined);
  assert.equal(planDefault.blockLocations[4], undefined);
  assert.equal(planDefault.chunks[0].pauseAfterMs, QURAN_SKIP_PAUSE_MS);
  planDefault.chunks.forEach((c) => assert.ok(c.charLength <= CHUNK_CHARS));

  const plan = buildChapterTtsPlan({
    blocks,
    chapterTitle: 'الرحلة الثانية',
    chunkChars: CHUNK_CHARS,
    includeNotes: true,
  });

  assert.equal(plan.skippedQuranCount, 1);
  assert.ok(plan.chunks.some((c) => c.rawText.includes('اختلف الرواة')));
  // Quran block at index 1 must still be excluded from blockLocations
  assert.equal(plan.blockLocations[1], undefined);

  const totalEst = estimateTotalChapterSeconds({
    plan,
    knownChunkTimings: [],
    lang: 'ar',
  });
  assert.ok(totalEst.totalSeconds > 10);

  const block4Est = estimateTimestampForBlock({
    plan,
    blockIndex: 4,
    knownChunkTimings: [],
    lang: 'ar',
  });
  assert.ok(block4Est.startSeconds > 0);
  const guessedBlock = estimateActiveBlockAtTime({
    plan,
    elapsedSeconds: block4Est.startSeconds + 0.2,
    knownChunkTimings: [],
    lang: 'ar',
  });
  assert.equal(guessedBlock, 4);
});

test('buildGeminiStoryQueue preserves legacy Quran skip & break behavior for story validation tests', () => {
  const longPara = 'جملة طويلة عن تاريخ العرب القديم في البحار والمحيطات الواسعة. '.repeat(14).trim();
  const blocks: StoryBlock[] = [
    { type: 'p', text: 'الفقرة الأولى القصيرة.' },
    { type: 'quran', lines: ['وَتَرَى الْجِبَالَ تَحْسَبُهَا جَامِدَةً'], source: 'النمل: 88' },
    { type: 'break' },
    { type: 'p', text: longPara },
    { type: 'verse', lines: ['ألا كل شيء ما خلا الله باطل'] },
  ];

  const q = buildGeminiStoryQueue(blocks, 'الفصل الأول');
  assert.equal(q.skippedQuranCount, 1);
  assert.ok(!q.items.some((i) => i.rawText.includes('تَحْسَبُهَا')));
  assert.ok(q.items.some((i) => i.kind === 'break'));
  assert.equal(typeof q.blockToItemIndex[0], 'number');
  assert.equal(q.blockToItemIndex[1], undefined);
  assert.equal(typeof q.blockToItemIndex[3], 'number');
  assert.equal(typeof q.blockToItemIndex[4], 'number');
});

test('GeminiTtsQueueManager caches clips locally, tracks timing telemetry, and enforces maxConcurrent=2', async () => {
  resetGeminiTtsStats();
  const cache = makeMemoryCache();
  let apiCalls = 0;
  let inFlightNow = 0;
  let maxObservedConcurrent = 0;
  let fakeNowMs = 1000;

  const queue = new GeminiTtsQueueManager({
    cache,
    maxConcurrent: 2,
    baseBackoffMs: 0,
    sleep: async () => {},
    measureNowMs: () => fakeNowMs,
    fetcher: async () => {
      apiCalls += 1;
      inFlightNow += 1;
      maxObservedConcurrent = Math.max(maxObservedConcurrent, inFlightNow);
      await new Promise((r) => setTimeout(r, 20));
      fakeNowMs += 250;
      inFlightNow -= 1;
      return { audioBase64: makeFakeWavBase64(), mimeType: 'audio/wav' };
    },
  });

  const results = await Promise.all([
    queue.synthesizeChunk({ rawText: 'Chunk one.', lang: 'en', voiceGender: 'male', styleMode: 'A' }),
    queue.synthesizeChunk({ rawText: 'Chunk one.', lang: 'en', voiceGender: 'male', styleMode: 'A' }), // deduped
    queue.synthesizeChunk({ rawText: 'Chunk two.', lang: 'en', voiceGender: 'male', styleMode: 'A' }),
    queue.synthesizeChunk({ rawText: 'Chunk three.', lang: 'en', voiceGender: 'male', styleMode: 'A' }),
  ]);

  assert.equal(apiCalls, 3);
  assert.ok(maxObservedConcurrent <= 2, `Expected <=2 concurrent calls, got ${maxObservedConcurrent}`);
  assert.equal(results[0].fromCache, false);

  const hit = await queue.synthesizeChunk({
    rawText: 'Chunk one.',
    lang: 'en',
    voiceGender: 'male',
    styleMode: 'A',
  });
  assert.equal(hit.fromCache, true);
  assert.equal(apiCalls, 3);

  const stats = getGeminiTtsStats();
  assert.equal(stats.generatedChunks, 3);
  assert.equal(stats.cacheHits, 1);
  assert.equal(stats.failures, 0);
  assert.ok(stats.lastChunkGenMs > 0);
  assert.ok(stats.avgChunkGenMs > 0);
});

test('GeminiTtsQueueManager retries transient 5xx with backoff and classifies exhausted quota errors', async () => {
  resetGeminiTtsStats();
  const cache = makeMemoryCache();
  let attempts = 0;
  const delays: number[] = [];

  const recoveringQueue = new GeminiTtsQueueManager({
    cache,
    maxRetries: 2,
    baseBackoffMs: 100,
    sleep: async (ms) => {
      delays.push(ms);
    },
    fetcher: async () => {
      attempts += 1;
      if (attempts < 3) {
        throw new Error('HTTP 503 overloaded');
      }
      return { audioBase64: makeFakeWavBase64(), mimeType: 'audio/wav' };
    },
  });

  const ok = await recoveringQueue.synthesizeChunk({
    rawText: 'Retry test chunk.',
    lang: 'en',
    voiceGender: 'female',
  });
  assert.equal(ok.fromCache, false);
  assert.equal(attempts, 3);
  assert.deepEqual(delays, [100, 200]);

  const quotaQueue = new GeminiTtsQueueManager({
    cache: makeMemoryCache(),
    maxRetries: 1,
    baseBackoffMs: 10,
    sleep: async () => {},
    fetcher: async () => {
      throw new Error('429 RESOURCE_EXHAUSTED quota exceeded');
    },
  });

  await assert.rejects(
    () =>
      quotaQueue.synthesizeChunk({
        rawText: 'Quota exhausted chunk.',
        lang: 'en',
        voiceGender: 'male',
      }),
    (err: unknown) => err instanceof GeminiTtsError && err.code === 'QUOTA_EXCEEDED'
  );

  const stats = getGeminiTtsStats();
  assert.equal(stats.failures, 1);
  assert.equal(stats.quotaErrors, 1);
});

test('GeminiTtsQueueManager enforces DAILY_GEMINI_TTS_LIMIT (40) while still serving cached clips & merged keys', async () => {
  resetGeminiTtsStats();
  const cache = makeMemoryCache();
  const voiceName = resolveGeminiVoiceName('en', 'male');
  const { promptText } = buildGeminiPreparedTextAndPrompt('Cached clip text', 'en', 'A');
  const cachedKey = await computeGeminiAudioCacheKey({
    promptText,
    lang: 'en',
    voiceName,
    model: GEMINI_TTS_MODEL,
    styleMode: 'A',
  });
  await cache.set(cachedKey, new Uint8Array(200), { lang: 'en', voiceName, model: GEMINI_TTS_MODEL });

  const mergedKeyA = await computeChapterMergedCacheKey({
    cleanedChapterText: 'Chapter full text',
    lang: 'ar',
    voiceName: 'Charon',
    styleMode: 'A',
  });
  const mergedKeyB = await computeChapterMergedCacheKey({
    cleanedChapterText: 'Chapter full text',
    lang: 'ar',
    voiceName: 'Charon',
    styleMode: 'B',
  });
  assert.notEqual(mergedKeyA, mergedKeyB);

  for (let i = 0; i < DAILY_GEMINI_TTS_LIMIT; i += 1) {
    recordGeminiTtsGenerated();
  }

  let apiCalled = false;
  const queue = new GeminiTtsQueueManager({
    cache,
    fetcher: async () => {
      apiCalled = true;
      return { audioBase64: makeFakeWavBase64(), mimeType: 'audio/wav' };
    },
  });

  await assert.rejects(
    () => queue.synthesizeChunk({ rawText: 'Uncached new text', lang: 'en', voiceGender: 'male' }),
    (err: unknown) => err instanceof GeminiTtsError && err.code === 'DAILY_LIMIT'
  );
  assert.equal(apiCalled, false);

  const cachedHit = await queue.synthesizeChunk({
    rawText: 'Cached clip text',
    lang: 'en',
    voiceGender: 'male',
    styleMode: 'A',
  });
  assert.equal(cachedHit.fromCache, true);
});

test('GeminiTtsQueueManager short-circuits during 429 cooldown and stops sequential chapter prefetch immediately', async () => {
  resetGeminiTtsStats();
  let nowMs = 1_000_000;
  let calls = 0;

  const queue = new GeminiTtsQueueManager({
    cache: makeMemoryCache(),
    now: () => new Date(nowMs),
    maxRetries: 2,
    baseBackoffMs: 10,
    fetcher: async () => {
      calls += 1;
      throw new Error('429 RESOURCE_EXHAUSTED limit: 3');
    },
  });

  await assert.rejects(
    () => queue.synthesizeChunk({ rawText: 'Chunk 1', lang: 'en', voiceGender: 'male' }),
    (err: unknown) => err instanceof GeminiTtsError && err.code === 'QUOTA_EXCEEDED'
  );
  assert.equal(calls, 1);
  assert.equal(queue.isRateLimitedNow(), true);

  await queue.prefetchChapterChunks(
    [
      {
        chunkIndex: 0,
        rawText: 'Chunk 1',
        charLength: 7,
        pauseAfterMs: 250,
        blockIndices: [0],
        containsVerse: false,
        containsNote: false,
      },
      {
        chunkIndex: 1,
        rawText: 'Chunk 2',
        charLength: 7,
        pauseAfterMs: 0,
        blockIndices: [1],
        containsVerse: false,
        containsNote: false,
      },
    ],
    0,
    'en',
    'male',
    2
  );
  assert.equal(calls, 1);

  nowMs += 20_000;
  assert.equal(queue.isRateLimitedNow(), false);
});
