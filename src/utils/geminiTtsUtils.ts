/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Whole-chapter Gemini TTS pipeline utilities:
 * - Sanitizes UI artifacts & markdown before synthesis (sanitizeTtsText)
 * - Groups chapters into chunks up to CHUNK_CHARS (2000) ending at paragraph boundaries
 * - Strictly skips `{ type: 'quran' }` blocks, inserting 1500ms pauses at skip points
 * - Applies pronunciation dictionary + Mode A (clean) / Mode B (style colon prefix)
 * - Deterministic SHA-256 cache keys for both individual chunks and merged chapter WAVs
 * - Daily chunk limit (DAILY_GEMINI_TTS_LIMIT = 40), timing telemetry, & concurrency-limited queue
 */

import type { AppLang } from '../i18n';
import type { StoryBlock } from '../content/storyParser';
import {
  CHUNK_BOUNDARY_PAUSE_MS,
  CHUNK_CHARS,
  DAILY_GEMINI_TTS_LIMIT,
  DEFAULT_NARRATION_STYLE_MODE,
  GEMINI_TTS_MAX_CONCURRENT,
  GEMINI_TTS_MODEL,
  GEMINI_TTS_PRICING,
  NOTE_PAUSE_MS,
  QURAN_SKIP_PAUSE_MS,
  TTS_VOICES,
  formatGeminiStylePrompt,
  normalizeNarrationStyleMode,
  type NarrationStyleMode,
  type NeuralVoiceGender,
} from '../content/ttsConfig.ts';
import {
  BREAK_PAUSE_MS,
  applyPronunciationDictionary,
  loadNarrationStyleMode,
  splitTextIntoSentenceChunks,
} from './ttsUtils.ts';
import {
  base64ToUint8Array,
  normalizeGeminiAudioToWavBytes,
} from './wavAudioUtils.ts';
import {
  browserGeminiAudioCache,
  type GeminiAudioCacheAdapter,
} from './geminiAudioCache.ts';

export type GeminiTtsErrorCode =
  | 'QUOTA_EXCEEDED'
  | 'DAILY_LIMIT'
  | 'API_ERROR'
  | 'MISSING_API_KEY';

export class GeminiTtsError extends Error {
  readonly code: GeminiTtsErrorCode;
  readonly status?: number;

  constructor(code: GeminiTtsErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'GeminiTtsError';
    this.code = code;
    this.status = status;
  }
}

export interface GeminiQueueItem {
  kind: 'speech' | 'break';
  blockIndex: number;
  rawText: string;
  pauseAfterMs: number;
  isVerse?: boolean;
}

export interface ChapterTtsChunk {
  chunkIndex: number;
  rawText: string;
  charLength: number;
  pauseAfterMs: number;
  blockIndices: number[];
  containsVerse: boolean;
  containsNote: boolean;
}

export interface BlockCharLocation {
  blockIndex: number;
  chunkIndex: number;
  startCharInChunk: number;
  endCharInChunk: number;
  globalStartChar: number;
  globalEndChar: number;
}

export interface ChapterTtsPlan {
  chunks: ChapterTtsChunk[];
  blockLocations: Record<number, BlockCharLocation>;
  orderedBlocks: BlockCharLocation[];
  totalChars: number;
  skippedQuranCount: number;
  cleanedChapterText: string;
}

export interface ChunkTimingInfo {
  chunkIndex: number;
  startSeconds: number;
  audioDurationSeconds: number;
  pauseAfterMs: number;
}

export interface GeminiAudioTelemetryStats {
  generatedChunks: number;
  generatedParagraphs: number;
  cacheHits: number;
  failures: number;
  quotaErrors: number;
  lastChunkGenMs: number;
  avgChunkGenMs: number;
  totalGenMs: number;
  dailyDate: string;
  dailyGeneratedCount: number;
  dailyLimit: number;
}

export interface GeminiTtsFetchResult {
  audioBase64: string;
  mimeType?: string;
  cached?: boolean;
}

export type GeminiTtsFetcher = (payload: {
  text: string;
  lang: AppLang;
  voiceGender: NeuralVoiceGender;
  voiceName: string;
  model: string;
  styleMode?: NarrationStyleMode;
}) => Promise<GeminiTtsFetchResult>;

export const GEMINI_TTS_STATS_EVENT = 'mustakshif:gemini-tts-stats-changed';
const STATS_STORAGE_KEY = 'mustakshif:gemini-tts-stats:v2';

export function getLocalDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function createDefaultStats(dateKey: string = getLocalDateKey()): GeminiAudioTelemetryStats {
  return {
    generatedChunks: 0,
    generatedParagraphs: 0,
    cacheHits: 0,
    failures: 0,
    quotaErrors: 0,
    lastChunkGenMs: 0,
    avgChunkGenMs: 0,
    totalGenMs: 0,
    dailyDate: dateKey,
    dailyGeneratedCount: 0,
    dailyLimit: DAILY_GEMINI_TTS_LIMIT,
  };
}

let memoryStats: GeminiAudioTelemetryStats = createDefaultStats();

function emitStatsChanged(stats: GeminiAudioTelemetryStats): void {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(GEMINI_TTS_STATS_EVENT, { detail: stats }));
    }
  } catch {
    // ignore in headless/non-DOM tests
  }
}

export function getGeminiTtsStats(now: Date = new Date()): GeminiAudioTelemetryStats {
  const today = getLocalDateKey(now);
  let loaded: GeminiAudioTelemetryStats = { ...memoryStats };

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(STATS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<GeminiAudioTelemetryStats>;
        const chunks = Number(parsed?.generatedChunks ?? parsed?.generatedParagraphs) || 0;
        const totalGenMs = Math.max(0, Number(parsed?.totalGenMs) || 0);
        const lastGenMs = Math.max(0, Number(parsed?.lastChunkGenMs) || 0);
        const avgGenMs =
          Number(parsed?.avgChunkGenMs) > 0
            ? Math.round(Number(parsed.avgChunkGenMs))
            : chunks > 0 && totalGenMs > 0
            ? Math.round(totalGenMs / chunks)
            : 0;
        loaded = {
          generatedChunks: chunks,
          generatedParagraphs: chunks,
          cacheHits: Number(parsed?.cacheHits) || 0,
          failures: Number(parsed?.failures) || 0,
          quotaErrors: Number(parsed?.quotaErrors) || 0,
          lastChunkGenMs: Math.round(lastGenMs),
          avgChunkGenMs: avgGenMs,
          totalGenMs: Math.round(totalGenMs),
          dailyDate: typeof parsed?.dailyDate === 'string' ? parsed.dailyDate : today,
          dailyGeneratedCount: Number(parsed?.dailyGeneratedCount) || 0,
          dailyLimit: DAILY_GEMINI_TTS_LIMIT,
        };
      }
    }
  } catch {
    // fall back to in-memory stats
  }

  if (loaded.dailyDate !== today) {
    loaded = {
      ...loaded,
      dailyDate: today,
      dailyGeneratedCount: 0,
      dailyLimit: DAILY_GEMINI_TTS_LIMIT,
    };
  }
  loaded.dailyLimit = DAILY_GEMINI_TTS_LIMIT;
  loaded.generatedParagraphs = loaded.generatedChunks;
  memoryStats = loaded;
  return { ...loaded };
}

function saveGeminiTtsStats(next: GeminiAudioTelemetryStats): GeminiAudioTelemetryStats {
  const generatedChunks = Math.max(0, Math.round(next.generatedChunks));
  const totalGenMs = Math.max(0, Math.round(next.totalGenMs));
  const avgChunkGenMs =
    generatedChunks > 0 && totalGenMs > 0
      ? Math.round(totalGenMs / generatedChunks)
      : Math.max(0, Math.round(next.avgChunkGenMs));

  const normalized: GeminiAudioTelemetryStats = {
    generatedChunks,
    generatedParagraphs: generatedChunks,
    cacheHits: Math.max(0, Math.round(next.cacheHits)),
    failures: Math.max(0, Math.round(next.failures)),
    quotaErrors: Math.max(0, Math.round(next.quotaErrors)),
    lastChunkGenMs: Math.max(0, Math.round(next.lastChunkGenMs)),
    avgChunkGenMs,
    totalGenMs,
    dailyDate: next.dailyDate || getLocalDateKey(),
    dailyGeneratedCount: Math.max(0, Math.round(next.dailyGeneratedCount)),
    dailyLimit: DAILY_GEMINI_TTS_LIMIT,
  };
  memoryStats = normalized;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(normalized));
    }
  } catch {
    // ignore storage quota errors
  }
  emitStatsChanged(normalized);
  return { ...normalized };
}

export function canGenerateGeminiTtsWithinDailyLimit(now: Date = new Date()): boolean {
  const stats = getGeminiTtsStats(now);
  return stats.dailyGeneratedCount < DAILY_GEMINI_TTS_LIMIT;
}

export function recordGeminiTtsGenerated(
  now: Date = new Date(),
  generationMs: number = 0
): GeminiAudioTelemetryStats {
  const current = getGeminiTtsStats(now);
  const safeGenMs = Math.max(0, Math.round(Number(generationMs) || 0));
  const nextChunks = current.generatedChunks + 1;
  const nextTotalMs = current.totalGenMs + safeGenMs;
  return saveGeminiTtsStats({
    ...current,
    generatedChunks: nextChunks,
    generatedParagraphs: nextChunks,
    lastChunkGenMs: safeGenMs > 0 ? safeGenMs : current.lastChunkGenMs,
    totalGenMs: nextTotalMs,
    avgChunkGenMs: nextChunks > 0 && nextTotalMs > 0 ? Math.round(nextTotalMs / nextChunks) : current.avgChunkGenMs,
    dailyGeneratedCount: current.dailyGeneratedCount + 1,
  });
}

export function recordGeminiTtsCacheHit(now: Date = new Date()): GeminiAudioTelemetryStats {
  const current = getGeminiTtsStats(now);
  return saveGeminiTtsStats({
    ...current,
    cacheHits: current.cacheHits + 1,
  });
}

export function recordGeminiTtsFailure(
  isQuota: boolean,
  now: Date = new Date()
): GeminiAudioTelemetryStats {
  const current = getGeminiTtsStats(now);
  return saveGeminiTtsStats({
    ...current,
    failures: current.failures + 1,
    quotaErrors: isQuota ? current.quotaErrors + 1 : current.quotaErrors,
  });
}

export function resetGeminiTtsStats(now: Date = new Date()): GeminiAudioTelemetryStats {
  return saveGeminiTtsStats(createDefaultStats(getLocalDateKey(now)));
}

/** Resolve prebuilt Gemini voice name for (lang, gender) from ttsVoices.json */
export function resolveGeminiVoiceName(
  lang: AppLang,
  gender: NeuralVoiceGender
): string {
  const pair = TTS_VOICES[lang] ?? TTS_VOICES.ar;
  return gender === 'female' ? pair.female : pair.male;
}

/**
 * Clean UI artifacts, emojis, paragraph numbers, action labels, and markdown syntax
 * before sending text to Gemini TTS. Only pure story prose or verse remains.
 */
export function sanitizeTtsText(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  let text = raw;

  // Strip known UI labels / reader controls / scene dividers
  text = text.replace(
    /\b(?:Listen from here|Tap any paragraph to listen|Differing Narrations|Dengarkan dari sini)\b[:：]?/gi,
    ' '
  );
  text = text.replace(
    /(?:ابدأ الاستماع من هنا|استمع من هنا|اختلاف الروايات|لا يُتلى بالقراءة الآلية|نص قرآني)[:：]?/g,
    ' '
  );

  // Strip bookmark stars & standalone paragraph badges (#1, ★ #12)
  text = text.replace(/★\s*#?\d+/g, ' ');
  text = text.replace(/(?:^|\s)#\d+(?=\s|$)/g, ' ');
  text = text.replace(/[★☆❖•]/g, ' ');

  // Strip emojis / pictographs
  try {
    text = text.replace(/\p{Extended_Pictographic}/gu, '');
  } catch {
    // ignore engines without Unicode property escapes
  }

  // Strip markdown formatting markers while keeping inner text
  text = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(^|\s)[*_]([^\s*_](?:[^*_]*[^\s*_])?)[*_](?=\s|$)/g, '$1$2')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*---+\s*$/gm, ' ');

  // Normalize line whitespace cleanly
  return text
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}

/**
 * Split paragraphs longer than maxChars (default CHUNK_CHARS = 2000) at sentence boundaries.
 * Short paragraphs (<= maxChars) stay intact.
 */
export function splitParagraphForGeminiTts(
  rawText: string,
  maxChars: number = CHUNK_CHARS
): string[] {
  return splitTextIntoSentenceChunks(sanitizeTtsText(rawText), maxChars);
}

/**
 * Prepare outgoing text for Gemini TTS:
 * 1) Sanitize UI/markdown artifacts
 * 2) Apply pronunciation dictionary substitutions without altering displayed story text
 * 3) Format with Mode A (no prefix, default) or Mode B ("Say in a calm, warm storytelling voice: <text>")
 */
export function buildGeminiPreparedTextAndPrompt(
  rawChunkText: string,
  lang: AppLang,
  styleMode: NarrationStyleMode = DEFAULT_NARRATION_STYLE_MODE
): { preparedText: string; promptText: string; styleMode: NarrationStyleMode } {
  const mode = normalizeNarrationStyleMode(styleMode);
  const cleaned = sanitizeTtsText(rawChunkText);
  const preparedText = applyPronunciationDictionary(cleaned, lang);
  const promptText = formatGeminiStylePrompt(preparedText, mode);
  return { preparedText, promptText, styleMode: mode };
}

async function sha256OrFallback(canonical: string): Promise<string> {
  try {
    if (typeof globalThis.crypto?.subtle?.digest === 'function') {
      const encoded = new TextEncoder().encode(canonical);
      const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // fall through to deterministic pure JS hash
  }

  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < canonical.length; i += 1) {
    const code = canonical.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code * 31;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `fnv_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

/** Compute deterministic cache key from (promptText + lang + voiceName + model + styleMode) */
export async function computeGeminiAudioCacheKey(params: {
  promptText: string;
  lang: AppLang;
  voiceName: string;
  model?: string;
  styleMode?: NarrationStyleMode;
}): Promise<string> {
  const model = params.model ?? GEMINI_TTS_MODEL;
  const styleMode = normalizeNarrationStyleMode(params.styleMode);
  const canonical = `${model}\n${params.lang}\n${params.voiceName}\n${styleMode}\n${params.promptText}`;
  return sha256OrFallback(canonical);
}

/** Compute deterministic cache key for a whole-chapter (or chapter-part) merged WAV file */
export async function computeChapterMergedCacheKey(params: {
  cleanedChapterText: string;
  lang: AppLang;
  voiceName: string;
  model?: string;
  styleMode?: NarrationStyleMode;
  partId?: string;
  includeNotes?: boolean;
}): Promise<string> {
  const model = params.model ?? GEMINI_TTS_MODEL;
  const styleMode = normalizeNarrationStyleMode(params.styleMode);
  const partSegment = params.partId ?? '';
  const notesSegment = params.includeNotes ? 'notes:1' : 'notes:0';
  const canonical = `CHAPTER_WAV_V3\n${model}\n${params.lang}\n${params.voiceName}\n${styleMode}\n${partSegment}\n${notesSegment}\n${params.cleanedChapterText}`;
  return sha256OrFallback(canonical);
}

interface CandidateParagraph {
  blockIndex: number;
  text: string;
  isVerse: boolean;
  isNote: boolean;
  hadBreakBefore: boolean;
  hadQuranBefore: boolean;
}

function finalizeChapterChunksFromCandidates(
  candidates: CandidateParagraph[],
  skippedQuranCount: number,
  chunkChars: number
): ChapterTtsPlan {
  const safeMax = Math.max(300, Math.round(chunkChars || CHUNK_CHARS));
  const chunks: ChapterTtsChunk[] = [];
  const blockLocations: Record<number, BlockCharLocation> = {};
  const orderedBlocks: BlockCharLocation[] = [];

  let currentText = '';
  let currentBlockIndices: number[] = [];
  let currentContainsVerse = false;
  let currentContainsNote = false;
  let pendingEntriesInCurrent: Array<{
    blockIndex: number;
    startInChunk: number;
    endInChunk: number;
  }> = [];
  let globalOffset = 0;

  const flushCurrent = (pauseAfterMs: number) => {
    if (!currentText) return;
    const chunkIndex = chunks.length;
    const chunkLen = currentText.length;

    chunks.push({
      chunkIndex,
      rawText: currentText,
      charLength: chunkLen,
      pauseAfterMs,
      blockIndices: [...currentBlockIndices],
      containsVerse: currentContainsVerse,
      containsNote: currentContainsNote,
    });

    for (const entry of pendingEntriesInCurrent) {
      if (entry.blockIndex >= 0) {
        const loc: BlockCharLocation = {
          blockIndex: entry.blockIndex,
          chunkIndex,
          startCharInChunk: entry.startInChunk,
          endCharInChunk: entry.endInChunk,
          globalStartChar: globalOffset + entry.startInChunk,
          globalEndChar: globalOffset + entry.endInChunk,
        };
        if (!blockLocations[entry.blockIndex]) {
          blockLocations[entry.blockIndex] = loc;
          orderedBlocks.push(loc);
        } else {
          blockLocations[entry.blockIndex].globalEndChar = loc.globalEndChar;
        }
      }
    }

    globalOffset += chunkLen;
    currentText = '';
    currentBlockIndices = [];
    currentContainsVerse = false;
    currentContainsNote = false;
    pendingEntriesInCurrent = [];
  };

  for (const cand of candidates) {
    const separator = '\n\n';
    const transitionPause = cand.hadQuranBefore
      ? QURAN_SKIP_PAUSE_MS
      : cand.hadBreakBefore
      ? BREAK_PAUSE_MS
      : cand.isNote
      ? NOTE_PAUSE_MS
      : CHUNK_BOUNDARY_PAUSE_MS;

    // Single paragraph exceeding chunkChars -> split cleanly at sentence boundaries
    if (cand.text.length > safeMax) {
      if (currentText) {
        flushCurrent(transitionPause);
      }
      const subParts = splitTextIntoSentenceChunks(cand.text, safeMax);
      subParts.forEach((part, pIdx) => {
        currentText = part;
        if (cand.blockIndex >= 0) {
          currentBlockIndices = [cand.blockIndex];
        }
        currentContainsVerse = cand.isVerse;
        currentContainsNote = cand.isNote;
        pendingEntriesInCurrent = [
          {
            blockIndex: cand.blockIndex,
            startInChunk: 0,
            endInChunk: part.length,
          },
        ];
        const isLastSub = pIdx === subParts.length - 1;
        flushCurrent(isLastSub ? CHUNK_BOUNDARY_PAUSE_MS : 120);
      });
      continue;
    }

    // Force chunk boundary whenever Quran was skipped right before this block
    // so the 1500ms silent pause sits strictly at the Quran skip position.
    if (currentText && cand.hadQuranBefore) {
      flushCurrent(QURAN_SKIP_PAUSE_MS);
    } else if (currentText && currentText.length + separator.length + cand.text.length > safeMax) {
      flushCurrent(transitionPause);
    }

    const startInChunk = currentText ? currentText.length + separator.length : 0;
    currentText = currentText ? `${currentText}${separator}${cand.text}` : cand.text;
    const endInChunk = currentText.length;

    if (cand.blockIndex >= 0 && !currentBlockIndices.includes(cand.blockIndex)) {
      currentBlockIndices.push(cand.blockIndex);
    }
    if (cand.isVerse) currentContainsVerse = true;
    if (cand.isNote) currentContainsNote = true;

    pendingEntriesInCurrent.push({
      blockIndex: cand.blockIndex,
      startInChunk,
      endInChunk,
    });
  }

  flushCurrent(0);

  return {
    chunks,
    blockLocations,
    orderedBlocks,
    totalChars: globalOffset,
    skippedQuranCount,
    cleanedChapterText: chunks.map((c) => c.rawText).join('\n\n'),
  };
}

/**
 * Group a modular story chapter into chunks up to CHUNK_CHARS (2000),
 * always ending at paragraph boundaries (never mid-sentence), skipping `{ type: 'quran' }`
 * and recording a 1500ms pause where Quran blocks were skipped.
 */
export function buildChapterTtsPlan(params: {
  blocks: readonly StoryBlock[];
  chapterTitle?: string;
  chunkChars?: number;
  includeNotes?: boolean;
  includeVerses?: boolean;
}): ChapterTtsPlan {
  const includeNotes = Boolean(params.includeNotes);
  const includeVerses = params.includeVerses !== false;
  const candidates: CandidateParagraph[] = [];
  let skippedQuranCount = 0;

  const cleanTitle = sanitizeTtsText(params.chapterTitle || '');
  if (cleanTitle) {
    candidates.push({
      blockIndex: -1,
      text: cleanTitle,
      isVerse: false,
      isNote: false,
      hadBreakBefore: false,
      hadQuranBefore: false,
    });
  }

  let pendingBreak = false;
  let pendingQuran = false;

  params.blocks.forEach((block, blockIndex) => {
    if (block.type === 'quran') {
      skippedQuranCount += 1;
      pendingQuran = true;
      return;
    }

    if (block.type === 'note' && !includeNotes) {
      return;
    }

    if (block.type === 'break') {
      pendingBreak = true;
      return;
    }

    if (block.type === 'verse') {
      const hasLines = Array.isArray(block.lines) && block.lines.some((l) => typeof l === 'string' && l.trim().length > 0);
      const isAllowedSlot = block.id !== undefined || block.verified === false ? block.verified === true : true;
      if (!includeVerses || !hasLines || !isAllowedSlot) {
        return;
      }
    }

    const raw =
      block.type === 'verse'
        ? block.lines.map((l) => l.trim()).filter(Boolean).join('\n')
        : block.text
            .replace(/\[QURAN[^\]]*\]/gi, ' ')
            .replace(/\[NOTE\]/gi, ' ');
    const cleaned = sanitizeTtsText(raw);
    if (!cleaned) return;

    candidates.push({
      blockIndex,
      text: cleaned,
      isVerse: block.type === 'verse',
      isNote: block.type === 'note',
      hadBreakBefore: pendingBreak,
      hadQuranBefore: pendingQuran,
    });

    pendingBreak = false;
    pendingQuran = false;
  });

  return finalizeChapterChunksFromCandidates(
    candidates,
    skippedQuranCount,
    params.chunkChars ?? CHUNK_CHARS
  );
}

/** Build a whole-chapter chunked TTS plan for non-modular articles */
export function buildArticleTtsPlan(params: {
  paragraphs: readonly string[];
  blocks?: ReadonlyArray<{ type: 'p' | 'note' | 'verse'; text?: string; lines?: string[] }>;
  introSegments?: readonly string[];
  chunkChars?: number;
  includeNotes?: boolean;
}): ChapterTtsPlan {
  const includeNotes = Boolean(params.includeNotes);
  const candidates: CandidateParagraph[] = [];

  for (const intro of params.introSegments ?? []) {
    const cleaned = sanitizeTtsText(intro || '');
    if (!cleaned) continue;
    candidates.push({
      blockIndex: -1,
      text: cleaned,
      isVerse: false,
      isNote: false,
      hadBreakBefore: false,
      hadQuranBefore: false,
    });
  }

  if (Array.isArray(params.blocks) && params.blocks.length > 0) {
    params.blocks.forEach((blk, idx) => {
      if (blk.type === 'note' && !includeNotes) return;
      const raw =
        blk.type === 'verse' && Array.isArray(blk.lines)
          ? blk.lines.map((l: string) => l.trim()).filter(Boolean).join('\n')
          : blk.text ?? '';
      const cleaned = sanitizeTtsText(raw);
      if (!cleaned) return;
      candidates.push({
        blockIndex: idx,
        text: cleaned,
        isVerse: blk.type === 'verse',
        isNote: blk.type === 'note',
        hadBreakBefore: blk.type === 'note',
        hadQuranBefore: false,
      });
    });
  } else {
    params.paragraphs.forEach((para, idx) => {
      const cleaned = sanitizeTtsText(para || '');
      if (!cleaned) return;
      candidates.push({
        blockIndex: idx,
        text: cleaned,
        isVerse: false,
        isNote: false,
        hadBreakBefore: false,
        hadQuranBefore: false,
      });
    });
  }

  return finalizeChapterChunksFromCandidates(
    candidates,
    0,
    params.chunkChars ?? CHUNK_CHARS
  );
}

/** Estimate total chapter duration in seconds using known chunk WAV durations + char-rate estimates for remaining chunks */
export function estimateTotalChapterSeconds(params: {
  plan: ChapterTtsPlan;
  knownChunkTimings: ReadonlyArray<ChunkTimingInfo | undefined>;
  lang: AppLang;
}): {
  totalSeconds: number;
  knownSeconds: number;
  avgCharsPerSecond: number;
  isFullyResolved: boolean;
} {
  const { plan, knownChunkTimings, lang } = params;
  const fallbackRate = lang === 'ar' ? 12.8 : GEMINI_TTS_PRICING.avgCharsPerSecond;

  let resolvedChars = 0;
  let resolvedAudioSecs = 0;
  let totalKnownWithPause = 0;
  let remainingChars = 0;
  let remainingPausesSecs = 0;
  let resolvedCount = 0;

  plan.chunks.forEach((chunk, idx) => {
    const timing = knownChunkTimings[idx];
    const pauseSec = idx < plan.chunks.length - 1 ? chunk.pauseAfterMs / 1000 : 0;
    if (timing && timing.audioDurationSeconds > 0) {
      resolvedCount += 1;
      resolvedChars += chunk.charLength;
      resolvedAudioSecs += timing.audioDurationSeconds;
      totalKnownWithPause += timing.audioDurationSeconds + pauseSec;
    } else {
      remainingChars += chunk.charLength;
      remainingPausesSecs += pauseSec;
    }
  });

  const observedRate =
    resolvedAudioSecs > 1 && resolvedChars > 60
      ? Math.min(22, Math.max(8, resolvedChars / resolvedAudioSecs))
      : fallbackRate;

  const estimatedRemaining = remainingChars > 0 ? remainingChars / observedRate + remainingPausesSecs : 0;
  return {
    totalSeconds: Math.max(0, totalKnownWithPause + estimatedRemaining),
    knownSeconds: Math.max(0, totalKnownWithPause),
    avgCharsPerSecond: observedRate,
    isFullyResolved: plan.chunks.length > 0 && resolvedCount === plan.chunks.length,
  };
}

/** Estimate the chapter timestamp (seconds) and chunk index corresponding to a paragraph blockIndex */
export function estimateTimestampForBlock(params: {
  plan: ChapterTtsPlan;
  blockIndex: number;
  knownChunkTimings: ReadonlyArray<ChunkTimingInfo | undefined>;
  lang: AppLang;
}): { startSeconds: number; chunkIndex: number } {
  const loc = params.plan.blockLocations[params.blockIndex];
  if (!loc) return { startSeconds: 0, chunkIndex: 0 };

  const { avgCharsPerSecond } = estimateTotalChapterSeconds({
    plan: params.plan,
    knownChunkTimings: params.knownChunkTimings,
    lang: params.lang,
  });

  let cursorSeconds = 0;
  for (let i = 0; i < params.plan.chunks.length; i += 1) {
    const chunk = params.plan.chunks[i];
    const known = params.knownChunkTimings[i];
    const chunkAudioDur =
      known && known.audioDurationSeconds > 0
        ? known.audioDurationSeconds
        : chunk.charLength / avgCharsPerSecond;

    if (i === loc.chunkIndex) {
      const ratio = chunk.charLength > 0 ? loc.startCharInChunk / chunk.charLength : 0;
      return {
        startSeconds: Math.max(0, cursorSeconds + ratio * chunkAudioDur),
        chunkIndex: i,
      };
    }

    const pauseSec = i < params.plan.chunks.length - 1 ? chunk.pauseAfterMs / 1000 : 0;
    cursorSeconds += chunkAudioDur + pauseSec;
  }

  return { startSeconds: 0, chunkIndex: loc.chunkIndex };
}

/** Estimate which paragraph blockIndex is currently being read at `elapsedSeconds` */
export function estimateActiveBlockAtTime(params: {
  plan: ChapterTtsPlan;
  elapsedSeconds: number;
  knownChunkTimings: ReadonlyArray<ChunkTimingInfo | undefined>;
  lang: AppLang;
}): number {
  const { plan, elapsedSeconds, knownChunkTimings, lang } = params;
  if (plan.chunks.length === 0) return -1;

  const { avgCharsPerSecond } = estimateTotalChapterSeconds({
    plan,
    knownChunkTimings,
    lang,
  });

  let cursor = 0;
  for (let i = 0; i < plan.chunks.length; i += 1) {
    const chunk = plan.chunks[i];
    const known = knownChunkTimings[i];
    const audioDur =
      known && known.audioDurationSeconds > 0
        ? known.audioDurationSeconds
        : chunk.charLength / avgCharsPerSecond;
    const pauseSec = i < plan.chunks.length - 1 ? chunk.pauseAfterMs / 1000 : 0;
    const spanEnd = cursor + audioDur + pauseSec;

    if (elapsedSeconds <= spanEnd || i === plan.chunks.length - 1) {
      const localRatio = audioDur > 0 ? Math.min(1, Math.max(0, (elapsedSeconds - cursor) / audioDur)) : 0;
      const targetCharInChunk = localRatio * chunk.charLength;
      let candidateBlock = chunk.blockIndices[0] ?? -1;
      for (const bIdx of chunk.blockIndices) {
        const loc = plan.blockLocations[bIdx];
        if (loc && loc.chunkIndex === i && targetCharInChunk >= loc.startCharInChunk) {
          candidateBlock = bIdx;
        }
      }
      return candidateBlock;
    }

    cursor = spanEnd;
  }

  return -1;
}

/**
 * Legacy paragraph-level queue builder retained for backwards-compatible tests (e.g. tests/amr_story.test.ts).
 * Whole-chapter synthesis/playback uses `buildChapterTtsPlan`.
 */
export function buildGeminiStoryQueue(
  blocks: readonly StoryBlock[],
  chapterTitle?: string
): { items: GeminiQueueItem[]; blockToItemIndex: Record<number, number>; skippedQuranCount: number } {
  const items: GeminiQueueItem[] = [];
  const blockToItemIndex: Record<number, number> = {};
  let skippedQuranCount = 0;

  const cleanTitle = sanitizeTtsText(chapterTitle || '');
  if (cleanTitle) {
    const titleChunks = splitParagraphForGeminiTts(cleanTitle, 600);
    titleChunks.forEach((chunk, idx) => {
      items.push({
        kind: 'speech',
        blockIndex: -1,
        rawText: chunk,
        pauseAfterMs: idx === titleChunks.length - 1 ? 240 : 0,
      });
    });
  }

  blocks.forEach((block, blockIndex) => {
    if (block.type === 'quran') {
      skippedQuranCount += 1;
      return;
    }

    if (block.type === 'break') {
      if (items.length > 0 && items[items.length - 1]?.kind !== 'break') {
        items.push({
          kind: 'break',
          blockIndex: -1,
          rawText: '',
          pauseAfterMs: BREAK_PAUSE_MS,
        });
      }
      return;
    }

    const rawText = sanitizeTtsText(
      block.type === 'verse'
        ? block.lines.map((l) => l.trim()).filter(Boolean).join('\n')
        : block.text
            .replace(/\[QURAN[^\]]*\]/gi, ' ')
            .replace(/\[NOTE\]/gi, ' ')
            .trim()
    );
    if (!rawText) return;

    if (block.type === 'note' && items.length > 0 && items[items.length - 1]?.kind !== 'break') {
      items.push({
        kind: 'break',
        blockIndex: -1,
        rawText: '',
        pauseAfterMs: NOTE_PAUSE_MS,
      });
    }

    const chunks = splitParagraphForGeminiTts(rawText, 600);
    chunks.forEach((chunk, cIdx) => {
      if (cIdx === 0) {
        blockToItemIndex[blockIndex] = items.length;
      }
      items.push({
        kind: 'speech',
        blockIndex,
        rawText: chunk,
        pauseAfterMs:
          cIdx === chunks.length - 1
            ? block.type === 'verse'
              ? 320
              : block.type === 'note'
              ? 240
              : 180
            : 0,
        isVerse: block.type === 'verse',
      });
    });
  });

  return { items, blockToItemIndex, skippedQuranCount };
}

/** Legacy article queue builder retained for compatibility */
export function buildGeminiArticleQueue(
  paragraphs: readonly string[],
  introSegments: readonly string[] = []
): { items: GeminiQueueItem[]; blockToItemIndex: Record<number, number> } {
  const items: GeminiQueueItem[] = [];
  const blockToItemIndex: Record<number, number> = {};

  for (const intro of introSegments) {
    const trimmed = sanitizeTtsText(intro || '');
    if (!trimmed) continue;
    const chunks = splitParagraphForGeminiTts(trimmed, 600);
    chunks.forEach((chunk, idx) => {
      items.push({
        kind: 'speech',
        blockIndex: -1,
        rawText: chunk,
        pauseAfterMs: idx === chunks.length - 1 ? 220 : 0,
      });
    });
  }

  paragraphs.forEach((para, blockIndex) => {
    const trimmed = sanitizeTtsText(para || '');
    if (!trimmed) return;
    const chunks = splitParagraphForGeminiTts(trimmed, 600);
    chunks.forEach((chunk, cIdx) => {
      if (cIdx === 0) {
        blockToItemIndex[blockIndex] = items.length;
      }
      items.push({
        kind: 'speech',
        blockIndex,
        rawText: chunk,
        pauseAfterMs: cIdx === chunks.length - 1 ? 180 : 0,
      });
    });
  });

  return { items, blockToItemIndex };
}

class HttpStatusError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly retryAfterSeconds?: number;
  constructor(status: number, message: string, code?: string, retryAfterSeconds?: number) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export async function defaultGeminiTtsFetcher(payload: {
  text: string;
  lang: AppLang;
  voiceGender: NeuralVoiceGender;
  voiceName: string;
  model: string;
  styleMode?: NarrationStyleMode;
}): Promise<GeminiTtsFetchResult> {
  const res = await fetch('/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  let body: Record<string, unknown> | null = null;
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    body = null;
  }

  if (!res.ok) {
    const msg =
      typeof body?.error === 'string' && body.error
        ? body.error
        : `TTS request failed with HTTP ${res.status}`;
    const code = typeof body?.code === 'string' ? body.code : undefined;
    const headerRetry = Number(res.headers?.get?.('Retry-After') ?? '');
    const bodyRetry =
      typeof body?.retryAfterSeconds === 'number' ? body.retryAfterSeconds : NaN;
    const retryAfterSeconds =
      Number.isFinite(bodyRetry) && bodyRetry > 0
        ? bodyRetry
        : Number.isFinite(headerRetry) && headerRetry > 0
        ? headerRetry
        : undefined;
    throw new HttpStatusError(res.status, msg, code, retryAfterSeconds);
  }

  const audioBase64 = typeof body?.audioBase64 === 'string' ? body.audioBase64 : '';
  if (!audioBase64) {
    throw new HttpStatusError(502, 'TTS server returned empty audio payload');
  }
  return {
    audioBase64,
    mimeType: typeof body?.mimeType === 'string' ? body.mimeType : 'audio/wav',
    cached: Boolean(body?.cached),
  };
}

function isQuotaError(err: unknown): boolean {
  if (err instanceof HttpStatusError) {
    if (err.status === 429 || err.code === 'QUOTA_EXCEEDED') return true;
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /429|quota|resource_exhausted|rate limit/i.test(msg);
}

function isRetryableError(err: unknown): boolean {
  if (err instanceof HttpStatusError) {
    if (err.code === 'MISSING_API_KEY') return false;
    if (err.status === 429 || err.code === 'QUOTA_EXCEEDED') return false;
    return err.status >= 500;
  }
  if (err instanceof TypeError) return true;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (/429|quota|resource_exhausted|rate limit/i.test(msg)) return false;
  return /5\d\d|network|timeout|econnreset/i.test(msg);
}

export interface GeminiTtsSynthesizeResult {
  wavBytes: Uint8Array;
  fromCache: boolean;
  cacheKey: string;
  voiceName: string;
  generationMs: number;
}

export interface GeminiTtsQueueOptions {
  fetcher?: GeminiTtsFetcher;
  cache?: GeminiAudioCacheAdapter;
  maxConcurrent?: number;
  maxRetries?: number;
  baseBackoffMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
  measureNowMs?: () => number;
}

export class GeminiTtsQueueManager {
  private readonly fetcher: GeminiTtsFetcher;
  private readonly cache: GeminiAudioCacheAdapter;
  private readonly maxConcurrent: number;
  private readonly maxRetries: number;
  private readonly baseBackoffMs: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => Date;
  private readonly measureNowMs: () => number;

  private activeCount = 0;
  private pendingTasks: Array<() => void> = [];
  private inFlightByKey = new Map<string, Promise<GeminiTtsSynthesizeResult>>();
  private rateLimitedUntilMs = 0;

  constructor(opts: GeminiTtsQueueOptions = {}) {
    this.fetcher = opts.fetcher ?? defaultGeminiTtsFetcher;
    this.cache = opts.cache ?? browserGeminiAudioCache;
    this.maxConcurrent = Math.max(1, opts.maxConcurrent ?? GEMINI_TTS_MAX_CONCURRENT);
    this.maxRetries = Math.max(0, opts.maxRetries ?? 2);
    this.baseBackoffMs = Math.max(0, opts.baseBackoffMs ?? 450);
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.now = opts.now ?? (() => new Date());
    this.measureNowMs = opts.measureNowMs ?? (() => Date.now());
  }

  private runWithConcurrency<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const execute = () => {
        this.activeCount += 1;
        task()
          .then(resolve, reject)
          .finally(() => {
            this.activeCount = Math.max(0, this.activeCount - 1);
            const next = this.pendingTasks.shift();
            if (next) next();
          });
      };

      if (this.activeCount < this.maxConcurrent) {
        execute();
      } else {
        this.pendingTasks.push(execute);
      }
    });
  }

  isRateLimitedNow(): boolean {
    return this.now().getTime() < this.rateLimitedUntilMs;
  }

  async synthesizeChunk(params: {
    rawText: string;
    lang: AppLang;
    voiceGender: NeuralVoiceGender;
    styleMode?: NarrationStyleMode;
    bypassCache?: boolean;
  }): Promise<GeminiTtsSynthesizeResult> {
    const activeStyleMode = params.styleMode ?? loadNarrationStyleMode();
    const voiceName = resolveGeminiVoiceName(params.lang, params.voiceGender);
    const { preparedText, promptText, styleMode } = buildGeminiPreparedTextAndPrompt(
      params.rawText,
      params.lang,
      activeStyleMode
    );
    const cacheKey = await computeGeminiAudioCacheKey({
      promptText,
      lang: params.lang,
      voiceName,
      model: GEMINI_TTS_MODEL,
      styleMode,
    });

    if (!params.bypassCache) {
      const cached = await this.cache.get(cacheKey);
      if (cached && cached.byteLength > 44) {
        recordGeminiTtsCacheHit(this.now());
        return { wavBytes: cached, fromCache: true, cacheKey, voiceName, generationMs: 0 };
      }
    }

    const existingInFlight = this.inFlightByKey.get(cacheKey);
    if (existingInFlight && !params.bypassCache) {
      return existingInFlight;
    }

    const nowMs = this.now().getTime();
    if (nowMs < this.rateLimitedUntilMs) {
      const waitSec = Math.max(1, Math.ceil((this.rateLimitedUntilMs - nowMs) / 1000));
      throw new GeminiTtsError(
        'QUOTA_EXCEEDED',
        `Rate limit cooldown active (${waitSec}s remaining)`,
        429
      );
    }

    if (!canGenerateGeminiTtsWithinDailyLimit(this.now())) {
      throw new GeminiTtsError(
        'DAILY_LIMIT',
        `Daily Gemini TTS limit of ${DAILY_GEMINI_TTS_LIMIT} reached`,
        429
      );
    }

    const workPromise = this.runWithConcurrency(async (): Promise<GeminiTtsSynthesizeResult> => {
      if (!params.bypassCache) {
        const cachedLater = await this.cache.get(cacheKey);
        if (cachedLater && cachedLater.byteLength > 44) {
          recordGeminiTtsCacheHit(this.now());
          return { wavBytes: cachedLater, fromCache: true, cacheKey, voiceName, generationMs: 0 };
        }
      }

      const queuedNowMs = this.now().getTime();
      if (queuedNowMs < this.rateLimitedUntilMs) {
        const waitSec = Math.max(1, Math.ceil((this.rateLimitedUntilMs - queuedNowMs) / 1000));
        throw new GeminiTtsError(
          'QUOTA_EXCEEDED',
          `Rate limit cooldown active (${waitSec}s remaining)`,
          429
        );
      }

      if (!canGenerateGeminiTtsWithinDailyLimit(this.now())) {
        throw new GeminiTtsError(
          'DAILY_LIMIT',
          `Daily Gemini TTS limit of ${DAILY_GEMINI_TTS_LIMIT} reached`,
          429
        );
      }

      let lastErr: unknown = null;
      const startedAt = this.measureNowMs();
      for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
        try {
          const response = await this.fetcher({
            text: preparedText,
            lang: params.lang,
            voiceGender: params.voiceGender,
            voiceName,
            model: GEMINI_TTS_MODEL,
            styleMode,
          });
          const generationMs = Math.max(1, Math.round(this.measureNowMs() - startedAt));
          const rawBytes = base64ToUint8Array(response.audioBase64);
          const { wavBytes } = normalizeGeminiAudioToWavBytes(rawBytes, response.mimeType);

          recordGeminiTtsGenerated(this.now(), generationMs);
          if (!params.bypassCache) {
            await this.cache.set(cacheKey, wavBytes, {
              lang: params.lang,
              voiceName,
              model: GEMINI_TTS_MODEL,
            });
          }
          return { wavBytes, fromCache: false, cacheKey, voiceName, generationMs };
        } catch (err) {
          lastErr = err;
          if (attempt < this.maxRetries && isRetryableError(err)) {
            const delayMs = this.baseBackoffMs * Math.pow(2, attempt);
            if (delayMs > 0) {
              await this.sleep(delayMs);
            }
            continue;
          }
          break;
        }
      }

      if (lastErr instanceof HttpStatusError && lastErr.code === 'MISSING_API_KEY') {
        recordGeminiTtsFailure(false, this.now());
        throw new GeminiTtsError('MISSING_API_KEY', lastErr.message, lastErr.status);
      }

      const quota = isQuotaError(lastErr);
      if (quota) {
        const retrySec =
          lastErr instanceof HttpStatusError && lastErr.retryAfterSeconds
            ? lastErr.retryAfterSeconds
            : 15;
        this.rateLimitedUntilMs = Math.max(
          this.rateLimitedUntilMs,
          this.now().getTime() + Math.min(60, Math.max(3, retrySec)) * 1000
        );
      }
      recordGeminiTtsFailure(quota, this.now());
      const status = lastErr instanceof HttpStatusError ? lastErr.status : undefined;
      throw new GeminiTtsError(
        quota ? 'QUOTA_EXCEEDED' : 'API_ERROR',
        lastErr instanceof Error ? lastErr.message : 'Gemini TTS synthesis failed',
        status
      );
    }).finally(() => {
      if (!params.bypassCache) {
        this.inFlightByKey.delete(cacheKey);
      }
    });

    if (!params.bypassCache) {
      this.inFlightByKey.set(cacheKey, workPromise);
    }
    return workPromise;
  }

  /**
   * Prefetch upcoming chapter chunks (default next 2 chunks) sequentially in background.
   * Stops immediately on quota / rate limit errors or daily limit so playback isn't disrupted.
   */
  async prefetchChapterChunks(
    chunks: readonly ChapterTtsChunk[],
    currentChunkIndex: number,
    lang: AppLang,
    voiceGender: NeuralVoiceGender,
    lookAheadCount: number = 2,
    styleMode?: NarrationStyleMode
  ): Promise<void> {
    if (!Array.isArray(chunks) || chunks.length === 0) return;
    if (!canGenerateGeminiTtsWithinDailyLimit(this.now())) return;
    if (this.isRateLimitedNow()) return;

    const upcoming: ChapterTtsChunk[] = [];
    for (
      let i = currentChunkIndex + 1;
      i < chunks.length && upcoming.length < lookAheadCount;
      i += 1
    ) {
      const candidate = chunks[i];
      if (candidate && candidate.rawText.trim()) {
        upcoming.push(candidate);
      }
    }

    for (const chunk of upcoming) {
      if (this.isRateLimitedNow() || !canGenerateGeminiTtsWithinDailyLimit(this.now())) {
        break;
      }
      try {
        await this.synthesizeChunk({
          rawText: chunk.rawText,
          lang,
          voiceGender,
          styleMode,
        });
      } catch (err) {
        if (err instanceof GeminiTtsError && (err.code === 'QUOTA_EXCEEDED' || err.code === 'DAILY_LIMIT')) {
          break;
        }
      }
    }
  }

  /** Legacy helper retained for compatibility with queue-based tests */
  async prefetchUpcoming(
    items: readonly GeminiQueueItem[],
    currentIndex: number,
    lang: AppLang,
    voiceGender: NeuralVoiceGender,
    lookAheadCount: number = 2
  ): Promise<void> {
    if (!Array.isArray(items) || items.length === 0) return;
    if (!canGenerateGeminiTtsWithinDailyLimit(this.now())) return;
    if (this.isRateLimitedNow()) return;

    const upcoming: GeminiQueueItem[] = [];
    for (let i = currentIndex + 1; i < items.length && upcoming.length < lookAheadCount; i += 1) {
      const candidate = items[i];
      if (candidate && candidate.kind === 'speech' && candidate.rawText.trim()) {
        upcoming.push(candidate);
      }
    }

    for (const item of upcoming) {
      if (this.isRateLimitedNow() || !canGenerateGeminiTtsWithinDailyLimit(this.now())) {
        break;
      }
      try {
        await this.synthesizeChunk({
          rawText: item.rawText,
          lang,
          voiceGender,
        });
      } catch (err) {
        if (err instanceof GeminiTtsError && (err.code === 'QUOTA_EXCEEDED' || err.code === 'DAILY_LIMIT')) {
          break;
        }
      }
    }
  }
}

export const sharedGeminiTtsQueue = new GeminiTtsQueueManager();

export const DEBUG_TEST_NARRATION_SAMPLES: Record<AppLang, string> = {
  ar: 'كان السندباد يقف على الميناء ينظر إلى الأفق البعيد. ثم ركب السفينة ومضى نحو الجزر المجهولة.',
  en: 'Sinbad stood upon the busy quay of Basra watching the sails rise. Soon his vessel turned toward uncharted eastern seas.',
  id: 'Sinbad berdiri di dermaga Basra memandangi layar-layar yang mulai terkembang. Tak lama kemudian kapalnya berlayar menuju lautan timur yang penuh misteri.',
  th: 'ซินแบดยืนอยู่บนท่าเรือเมืองบัสรา เหม่อมองใบเรือที่กำลังกางออกสู่ท้องทะเล แล้วเรือของเขาก็แล่นมุ่งหน้าไปยังหมู่เกาะอันลึกลับทางทิศตะวันออก',
};
