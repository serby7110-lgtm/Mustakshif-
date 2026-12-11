/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pure utilities for pre-generated neural narration:
 * - Storage path formatting: audio/<storyId>/<lang>/<voice>/<chapterId>/<paragraphIndex>.mp3
 * - Manifest lookup & Male <-> Female <-> Web Speech fallback resolution
 * - Playlist construction strictly skipping `{ type: 'quran' }` & pausing at `{ type: 'break' }`
 * - Per-language Man/Woman narrator preference synced with localStorage
 * - Dry-run token & USD cost estimation + KB/MB formatting
 */

import type { AppLang } from '../i18n';
import type { StoryBlock } from '../content/storyParser';
import staticAudioManifest from '../content/audio-manifest.json';
import { GEMINI_TTS_PRICING, type NeuralVoiceGender } from '../content/ttsConfig';
import {
  BREAK_PAUSE_MS,
  applyPronunciationDictionary,
  loadNarrationSettings,
  saveNarrationSettings,
} from './ttsUtils';

export interface VoiceChapterAudioEntry {
  ready: boolean;
  paragraphs: number[];
  status?: 'ready' | 'no-audio';
  updatedAt?: string;
  voiceName?: string;
}

export type ChapterLanguageAudioMap = Partial<Record<NeuralVoiceGender, VoiceChapterAudioEntry>> & {
  noAudio?: boolean;
};

export interface AudioManifest {
  version: number;
  updatedAt?: string;
  stories: Record<
    string,
    {
      chapters: Record<string, Partial<Record<AppLang, ChapterLanguageAudioMap>>>;
    }
  >;
}

export interface ChapterAudioResolution {
  source: 'neural' | 'web-speech';
  selectedVoice: NeuralVoiceGender | null;
  preferredVoice: NeuralVoiceGender;
  didFallbackVoice: boolean;
  availableVoices: NeuralVoiceGender[];
  paragraphs: number[];
  isNoAudioMarked: boolean;
}

export interface NeuralPlaylistItem {
  kind: 'track' | 'break';
  blockIndex: number;
  paragraphIndex: number;
  storagePath: string;
  url: string;
  pauseAfterMs: number;
}

export interface NeuralAudioPlaylist {
  items: NeuralPlaylistItem[];
  blockToItemIndex: Record<number, number>;
  trackUrls: string[];
  skippedQuranCount: number;
}

export interface DryRunParagraphItem {
  blockIndex: number;
  rawText: string;
  preparedText: string;
  charCount: number;
  storagePath: string;
}

export interface DryRunEstimate {
  storyId: string;
  lang: AppLang;
  voice: NeuralVoiceGender;
  chapterId?: string;
  chapterCount: number;
  paragraphCount: number;
  skippedQuranCount: number;
  breakCount: number;
  totalChars: number;
  estimatedInputTokens: number;
  estimatedAudioSeconds: number;
  estimatedOutputTokens: number;
  estimatedUsdCost: number;
  paragraphs: Array<{ chapterId: string } & DryRunParagraphItem>;
}

const NEURAL_VOICE_KEY_PREFIX = 'mustakshif:neural-voice:';
const memoryNeuralVoiceStore = new Map<string, NeuralVoiceGender>();

export function buildAudioStoragePath(
  storyId: string,
  lang: AppLang,
  voice: NeuralVoiceGender,
  chapterId: string,
  paragraphIndex: number
): string {
  return `audio/${storyId}/${lang}/${voice}/${chapterId}/${paragraphIndex}.mp3`;
}

export function getAudioServeEndpoint(): string {
  const envEndpoint =
    typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_SERVE_AUDIO_URL;
  if (envEndpoint && envEndpoint.trim()) {
    return envEndpoint.trim().replace(/\/+$/, '');
  }
  return 'https://us-central1-uplifted-cipher-wcxst.cloudfunctions.net/serveAudio';
}

export function buildAudioStreamUrl(
  storyId: string,
  lang: AppLang,
  voice: NeuralVoiceGender,
  chapterId: string,
  paragraphIndex: number,
  opts?: { endpointBase?: string; subscriptionToken?: string | null }
): string {
  const base = (opts?.endpointBase ?? getAudioServeEndpoint()).replace(/\/+$/, '');
  const params = new URLSearchParams({
    storyId,
    lang,
    voice,
    chapterId,
    paragraphIndex: String(paragraphIndex),
  });
  if (opts?.subscriptionToken) {
    params.set('token', opts.subscriptionToken);
  }
  return `${base}?${params.toString()}`;
}

export function getStaticAudioManifest(): AudioManifest {
  return staticAudioManifest as unknown as AudioManifest;
}

export function mergeAudioManifests(base: AudioManifest, overlay?: Partial<AudioManifest> | null): AudioManifest {
  if (!overlay || !overlay.stories) return base;
  const mergedStories: AudioManifest['stories'] = { ...base.stories };

  for (const [storyId, storyData] of Object.entries(overlay.stories)) {
    const existingStory = mergedStories[storyId]?.chapters ?? {};
    const nextChapters: Record<string, Partial<Record<AppLang, ChapterLanguageAudioMap>>> = {
      ...existingStory,
    };

    for (const [chapterId, langMap] of Object.entries(storyData?.chapters ?? {})) {
      const existingLangMap = nextChapters[chapterId] ?? {};
      const nextLangMap: Partial<Record<AppLang, ChapterLanguageAudioMap>> = {
        ...existingLangMap,
      };
      for (const [langKey, voiceMap] of Object.entries(langMap ?? {}) as Array<
        [AppLang, ChapterLanguageAudioMap | undefined]
      >) {
        if (!voiceMap) continue;
        nextLangMap[langKey] = {
          ...(existingLangMap[langKey] ?? {}),
          ...voiceMap,
        };
      }
      nextChapters[chapterId] = nextLangMap;
    }

    mergedStories[storyId] = { chapters: nextChapters };
  }

  return {
    version: Math.max(base.version || 1, overlay.version || 1),
    updatedAt: overlay.updatedAt || base.updatedAt,
    stories: mergedStories,
  };
}

export function loadPreferredNeuralVoice(lang: AppLang): NeuralVoiceGender {
  const key = `${NEURAL_VOICE_KEY_PREFIX}${lang}`;
  try {
    const ls = typeof window !== 'undefined' ? window.localStorage : null;
    const raw = ls ? ls.getItem(key) : memoryNeuralVoiceStore.get(key) ?? null;
    if (raw === 'male' || raw === 'female') return raw;
  } catch {
    const mem = memoryNeuralVoiceStore.get(key);
    if (mem) return mem;
  }

  const narration = loadNarrationSettings(lang);
  if (narration.gender === 'woman') return 'female';
  return 'male';
}

export function savePreferredNeuralVoice(lang: AppLang, voice: NeuralVoiceGender): NeuralVoiceGender {
  const normalized: NeuralVoiceGender = voice === 'female' ? 'female' : 'male';
  const key = `${NEURAL_VOICE_KEY_PREFIX}${lang}`;
  memoryNeuralVoiceStore.set(key, normalized);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, normalized);
    }
  } catch {
    // Ignore storage quota errors
  }

  const existing = loadNarrationSettings(lang);
  saveNarrationSettings(lang, {
    ...existing,
    gender: normalized === 'female' ? 'woman' : 'man',
  });
  return normalized;
}

function isVoiceEntryPlayable(entry?: VoiceChapterAudioEntry | null): entry is VoiceChapterAudioEntry {
  return Boolean(
    entry &&
      entry.ready === true &&
      entry.status !== 'no-audio' &&
      Array.isArray(entry.paragraphs) &&
      entry.paragraphs.length > 0
  );
}

/**
 * Resolve playback strategy for a chapter:
 * 1) Preferred voice ('male' or 'female') if ready in manifest
 * 2) Alternate voice ('female' <-> 'male') if ready
 * 3) Fallback to Web Speech API
 */
export function resolveChapterAudioAvailability(
  manifest: AudioManifest,
  storyId: string,
  chapterId: string | null | undefined,
  lang: AppLang,
  preferredVoice: NeuralVoiceGender
): ChapterAudioResolution {
  if (!storyId || !chapterId) {
    return {
      source: 'web-speech',
      selectedVoice: null,
      preferredVoice,
      didFallbackVoice: false,
      availableVoices: [],
      paragraphs: [],
      isNoAudioMarked: false,
    };
  }

  const chapterLangMap = manifest?.stories?.[storyId]?.chapters?.[chapterId]?.[lang];
  if (!chapterLangMap || chapterLangMap.noAudio) {
    return {
      source: 'web-speech',
      selectedVoice: null,
      preferredVoice,
      didFallbackVoice: false,
      availableVoices: [],
      paragraphs: [],
      isNoAudioMarked: Boolean(chapterLangMap?.noAudio),
    };
  }

  const availableVoices: NeuralVoiceGender[] = [];
  if (isVoiceEntryPlayable(chapterLangMap.male)) availableVoices.push('male');
  if (isVoiceEntryPlayable(chapterLangMap.female)) availableVoices.push('female');

  const preferredEntry = chapterLangMap[preferredVoice];
  if (isVoiceEntryPlayable(preferredEntry)) {
    return {
      source: 'neural',
      selectedVoice: preferredVoice,
      preferredVoice,
      didFallbackVoice: false,
      availableVoices,
      paragraphs: [...preferredEntry.paragraphs].sort((a, b) => a - b),
      isNoAudioMarked: false,
    };
  }

  const alternateVoice: NeuralVoiceGender = preferredVoice === 'male' ? 'female' : 'male';
  const alternateEntry = chapterLangMap[alternateVoice];
  if (isVoiceEntryPlayable(alternateEntry)) {
    return {
      source: 'neural',
      selectedVoice: alternateVoice,
      preferredVoice,
      didFallbackVoice: true,
      availableVoices,
      paragraphs: [...alternateEntry.paragraphs].sort((a, b) => a - b),
      isNoAudioMarked: false,
    };
  }

  return {
    source: 'web-speech',
    selectedVoice: null,
    preferredVoice,
    didFallbackVoice: false,
    availableVoices,
    paragraphs: [],
    isNoAudioMarked: false,
  };
}

export function extractSynthesizableParagraphs(
  blocks: readonly StoryBlock[],
  storyId: string,
  lang: AppLang,
  voice: NeuralVoiceGender,
  chapterId: string
): {
  paragraphs: DryRunParagraphItem[];
  skippedQuranCount: number;
  breakCount: number;
} {
  const paragraphs: DryRunParagraphItem[] = [];
  let skippedQuranCount = 0;
  let breakCount = 0;

  blocks.forEach((block, blockIndex) => {
    if (block.type === 'quran') {
      skippedQuranCount += 1;
      return;
    }
    if (block.type === 'break') {
      breakCount += 1;
      return;
    }

    const rawText =
      block.type === 'verse'
        ? block.lines
            .map((l) => l.trim())
            .filter(Boolean)
            .join('\n')
        : block.text.trim();

    if (!rawText) return;

    const preparedText = applyPronunciationDictionary(rawText, lang);
    paragraphs.push({
      blockIndex,
      rawText,
      preparedText,
      charCount: preparedText.length,
      storagePath: buildAudioStoragePath(storyId, lang, voice, chapterId, blockIndex),
    });
  });

  return { paragraphs, skippedQuranCount, breakCount };
}

export function buildNeuralAudioPlaylist(
  blocks: readonly StoryBlock[],
  storyId: string,
  lang: AppLang,
  voice: NeuralVoiceGender,
  chapterId: string,
  availableParagraphIndices: readonly number[],
  opts?: { endpointBase?: string; subscriptionToken?: string | null }
): NeuralAudioPlaylist {
  const allowedSet = new Set(availableParagraphIndices);
  const items: NeuralPlaylistItem[] = [];
  const blockToItemIndex: Record<number, number> = {};
  const trackUrls: string[] = [];
  let skippedQuranCount = 0;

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
          paragraphIndex: -1,
          storagePath: '',
          url: '',
          pauseAfterMs: BREAK_PAUSE_MS,
        });
      }
      return;
    }

    if (!allowedSet.has(blockIndex)) {
      return;
    }

    if (block.type === 'note' && items.length > 0 && items[items.length - 1]?.kind !== 'break') {
      items.push({
        kind: 'break',
        blockIndex: -1,
        paragraphIndex: -1,
        storagePath: '',
        url: '',
        pauseAfterMs: 450,
      });
    }

    const storagePath = buildAudioStoragePath(storyId, lang, voice, chapterId, blockIndex);
    const url = buildAudioStreamUrl(storyId, lang, voice, chapterId, blockIndex, opts);
    const idx = items.length;

    items.push({
      kind: 'track',
      blockIndex,
      paragraphIndex: blockIndex,
      storagePath,
      url,
      pauseAfterMs: block.type === 'verse' ? 320 : block.type === 'note' ? 240 : 180,
    });
    blockToItemIndex[blockIndex] = idx;
    trackUrls.push(url);
  });

  return {
    items,
    blockToItemIndex,
    trackUrls,
    skippedQuranCount,
  };
}

export function estimateChapterDryRun(
  chapters: Array<{ id: string; blocks: readonly StoryBlock[] }>,
  storyId: string,
  lang: AppLang,
  voice: NeuralVoiceGender,
  chapterId?: string
): DryRunEstimate {
  const targetChapters = chapterId
    ? chapters.filter((c) => c.id === chapterId)
    : chapters;

  const allParagraphs: Array<{ chapterId: string } & DryRunParagraphItem> = [];
  let skippedQuranCount = 0;
  let breakCount = 0;

  for (const ch of targetChapters) {
    const extracted = extractSynthesizableParagraphs(ch.blocks, storyId, lang, voice, ch.id);
    skippedQuranCount += extracted.skippedQuranCount;
    breakCount += extracted.breakCount;
    for (const p of extracted.paragraphs) {
      allParagraphs.push({ chapterId: ch.id, ...p });
    }
  }

  const totalChars = allParagraphs.reduce((sum, p) => sum + p.charCount, 0);
  const charsPerToken =
    lang === 'ar'
      ? GEMINI_TTS_PRICING.arabicCharsPerInputToken
      : GEMINI_TTS_PRICING.latinCharsPerInputToken;
  const estimatedInputTokens = Math.ceil(totalChars / charsPerToken);
  const estimatedAudioSeconds = Math.ceil(totalChars / GEMINI_TTS_PRICING.avgCharsPerSecond);
  const estimatedOutputTokens = estimatedAudioSeconds * GEMINI_TTS_PRICING.audioTokensPerSecond;

  const inputCost = (estimatedInputTokens / 1_000_000) * GEMINI_TTS_PRICING.inputTextUsdPerMillion;
  const outputCost = (estimatedOutputTokens / 1_000_000) * GEMINI_TTS_PRICING.outputAudioUsdPerMillion;
  const estimatedUsdCost = Math.round((inputCost + outputCost) * 10000) / 10000;

  return {
    storyId,
    lang,
    voice,
    chapterId,
    chapterCount: targetChapters.length,
    paragraphCount: allParagraphs.length,
    skippedQuranCount,
    breakCount,
    totalChars,
    estimatedInputTokens,
    estimatedAudioSeconds,
    estimatedOutputTokens,
    estimatedUsdCost,
    paragraphs: allParagraphs,
  };
}

export function formatByteSize(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (safe < 1024) {
    return `${Math.round(safe)} B`;
  }
  if (safe < 1024 * 1024) {
    return `${Math.round(safe / 1024)} KB`;
  }
  return `${(safe / (1024 * 1024)).toFixed(1)} MB`;
}
