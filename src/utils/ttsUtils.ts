/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pure TTS (Web Speech API) helper utilities:
 * - Per-language narration settings persistence (voiceURI, gender preference, speed, pitch)
 * - Voice filtering & gender inference for ar / en / id / th
 * - Sentence splitting (~200 chars max per utterance) to avoid Chromium cutoffs
 * - Pronunciation dictionary substitution applied right before speaking
 */

import type { AppLang } from '../i18n';
import arDict from '../content/pronunciation/ar.json';
import enDict from '../content/pronunciation/en.json';
import idDict from '../content/pronunciation/id.json';
import thDict from '../content/pronunciation/th.json';

export type NarrationGenderPref = 'auto' | 'man' | 'woman';
export type InferredVoiceGender = 'man' | 'woman' | 'unknown';

export interface VoiceLike {
  name: string;
  lang: string;
  voiceURI: string;
  localService?: boolean;
  default?: boolean;
}

export interface LabeledVoice<T extends VoiceLike = VoiceLike> {
  voice: T;
  gender: InferredVoiceGender;
  unknownIndex: number | null;
  displayLabel: string;
  genderBadge: 'man' | 'woman' | 'unknown';
}

export interface LanguageNarrationSettings {
  voiceURI: string | null;
  gender: NarrationGenderPref;
  rate: number;
  pitch: number;
}

export type SleepTimerMinutes = 15 | 30 | 60;

export const SLEEP_TIMER_OPTIONS: readonly SleepTimerMinutes[] = [15, 30, 60];

export const MIN_TTS_RATE = 0.7;
export const MAX_TTS_RATE = 1.3;
export const DEFAULT_TTS_RATE = 1.0;

export const MIN_TTS_PITCH = 0.7;
export const MAX_TTS_PITCH = 1.3;
export const DEFAULT_TTS_PITCH = 1.0;

export const TTS_CHUNK_MAX_CHARS = 200;
export const BREAK_PAUSE_MS = 650;
export const CHAPTER_PAUSE_MS = 1400;
export const VERSE_LINE_PAUSE_MS = 280;
export const VERSE_RATE_MULTIPLIER = 0.84;

export const NARRATION_SETTINGS_EVENT = 'mustakshif:narration-changed';

export const LANG_TO_BCP47: Record<AppLang, string> = {
  ar: 'ar-SA',
  en: 'en-US',
  id: 'id-ID',
  th: 'th-TH',
};

const PRONUNCIATION_DICTS: Record<AppLang, Record<string, string>> = {
  ar: { ...arDict },
  en: { ...enDict },
  id: { ...idDict },
  th: { ...thDict },
};

export function mergeRuntimePronunciationDict(
  lang: AppLang,
  entries: Record<string, string> | undefined | null
): number {
  if (!entries || typeof entries !== 'object') return 0;
  const target = PRONUNCIATION_DICTS[lang];
  if (!target) return 0;
  let added = 0;
  for (const [term, replacement] of Object.entries(entries)) {
    const cleanTerm = term.trim();
    const cleanVal = typeof replacement === 'string' ? replacement.trim() : '';
    if (!cleanTerm || !cleanVal) continue;
    if (!target[cleanTerm]) {
      target[cleanTerm] = cleanVal;
      added++;
    }
  }
  return added;
}

export function getActivePronunciationDict(lang: AppLang): Record<string, string> {
  return { ...(PRONUNCIATION_DICTS[lang] ?? {}) };
}

const STORAGE_KEY_PREFIX = 'mustakshif:narration:';
const memoryNarrationStore = new Map<string, string>();

const FEMALE_KEYWORDS = [
  'female',
  'woman',
  'girl',
  'lady',
  'feminine',
  'wanita',
  'perempuan',
  'salma',
  'leila',
  'layla',
  'mariam',
  'zeina',
  'zariyah',
  'rana',
  'fatima',
  'noura',
  'amira',
  'laila',
  'hana',
  'samantha',
  'victoria',
  'karen',
  'serena',
  'tessa',
  'moira',
  'fiona',
  'zira',
  'aria',
  'jenny',
  'emma',
  'ava',
  'allison',
  'susan',
  'kate',
  'siri female',
  'gadis',
  'damayanti',
  'siti',
  'premwadee',
  'achara',
  'kanya',
  'narisa',
];

const MALE_KEYWORDS = [
  'male',
  'man',
  'boy',
  'guy',
  'masculine',
  'pria',
  'laki',
  'tarik',
  'maged',
  'naayf',
  'hamed',
  'shakir',
  'hamdan',
  'fahed',
  'omar',
  'tariq',
  'bassel',
  'jamal',
  'david',
  'mark',
  'daniel',
  'alex',
  'fred',
  'george',
  'arthur',
  'oliver',
  'ryan',
  'liam',
  'siri male',
  'ardi',
  'andika',
  'niwat',
  'pattara',
  'somchai',
];

const DEFAULT_SETTINGS: LanguageNarrationSettings = {
  voiceURI: null,
  gender: 'auto',
  rate: DEFAULT_TTS_RATE,
  pitch: DEFAULT_TTS_PITCH,
};

export function clampTtsRate(val: unknown): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return DEFAULT_TTS_RATE;
  const clamped = Math.min(MAX_TTS_RATE, Math.max(MIN_TTS_RATE, num));
  return Math.round(clamped * 20) / 20;
}

export function clampTtsPitch(val: unknown): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return DEFAULT_TTS_PITCH;
  const clamped = Math.min(MAX_TTS_PITCH, Math.max(MIN_TTS_PITCH, num));
  return Math.round(clamped * 20) / 20;
}

export function normalizeGenderPref(val: unknown): NarrationGenderPref {
  if (val === 'man' || val === 'woman' || val === 'auto') {
    return val;
  }
  return 'auto';
}

export function loadNarrationSettings(lang: AppLang): LanguageNarrationSettings {
  const key = `${STORAGE_KEY_PREFIX}${lang}`;
  let raw: string | null = null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      raw = window.localStorage.getItem(key);
    } else {
      raw = memoryNarrationStore.get(key) ?? null;
    }
  } catch {
    raw = memoryNarrationStore.get(key) ?? null;
  }

  if (!raw) {
    return { ...DEFAULT_SETTINGS };
  }

  try {
    const parsed = JSON.parse(raw) as Partial<LanguageNarrationSettings>;
    return {
      voiceURI: typeof parsed?.voiceURI === 'string' && parsed.voiceURI.length > 0 ? parsed.voiceURI : null,
      gender: normalizeGenderPref(parsed?.gender),
      rate: clampTtsRate(parsed?.rate),
      pitch: clampTtsPitch(parsed?.pitch),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveNarrationSettings(lang: AppLang, settings: LanguageNarrationSettings): LanguageNarrationSettings {
  const normalized: LanguageNarrationSettings = {
    voiceURI: typeof settings.voiceURI === 'string' && settings.voiceURI.length > 0 ? settings.voiceURI : null,
    gender: normalizeGenderPref(settings.gender),
    rate: clampTtsRate(settings.rate),
    pitch: clampTtsPitch(settings.pitch),
  };
  const key = `${STORAGE_KEY_PREFIX}${lang}`;
  const serialized = JSON.stringify(normalized);
  memoryNarrationStore.set(key, serialized);

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, serialized);
    }
  } catch {
    // Fallback cleanly when localStorage is unavailable or full
  }

  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(NARRATION_SETTINGS_EVENT, { detail: { lang, settings: normalized } }));
    }
  } catch {
    // noop
  }

  return normalized;
}

function matchesKeywordToken(haystack: string, keyword: string): boolean {
  const idx = haystack.indexOf(keyword);
  if (idx === -1) return false;
  if (keyword.includes(' ')) return true;
  const before = idx > 0 ? haystack[idx - 1] : ' ';
  const after = idx + keyword.length < haystack.length ? haystack[idx + keyword.length] : ' ';
  const isWordChar = (ch: string) => /[a-z0-9]/i.test(ch);
  return !isWordChar(before) && !isWordChar(after);
}

/**
 * Infer voice gender from OS/engine voice name & URI when possible.
 * Returns 'unknown' when no clear hint is found so UI can label it Voice 1, Voice 2, etc.
 */
export function inferVoiceGender(voice: Pick<VoiceLike, 'name' | 'voiceURI'>): InferredVoiceGender {
  const combined = `${voice.name || ''} ${voice.voiceURI || ''}`.toLowerCase();
  if (!combined.trim()) return 'unknown';

  // Check Arabic keywords cleanly as well
  if (/(أنثى|نسائي|مرأة)/.test(combined)) return 'woman';
  if (/(ذكر|رجالي|رجل)/.test(combined)) return 'man';
  if (/(หญิง)/.test(combined)) return 'woman';
  if (/(ชาย)/.test(combined)) return 'man';

  for (const kw of FEMALE_KEYWORDS) {
    if (matchesKeywordToken(combined, kw)) return 'woman';
  }
  for (const kw of MALE_KEYWORDS) {
    if (matchesKeywordToken(combined, kw)) return 'man';
  }
  return 'unknown';
}

export function doesVoiceMatchLanguage(voiceLang: string, targetLang: AppLang): boolean {
  const normalized = (voiceLang || '').trim().toLowerCase().replace(/_/g, '-');
  if (!normalized) return false;
  const primary = normalized.split('-')[0];
  return primary === targetLang;
}

export function filterAndLabelVoicesForLang<T extends VoiceLike>(
  voices: readonly T[],
  lang: AppLang,
  labels: {
    unknownVoicePattern: (num: number) => string;
    manLabel: string;
    womanLabel: string;
  }
): LabeledVoice<T>[] {
  const matching = (Array.isArray(voices) ? voices : []).filter((v) =>
    doesVoiceMatchLanguage(v.lang, lang)
  );

  let unknownCounter = 0;
  return matching.map((voice) => {
    const gender = inferVoiceGender(voice);
    let unknownIndex: number | null = null;
    if (gender === 'unknown') {
      unknownCounter += 1;
      unknownIndex = unknownCounter;
    }

    const cleanName = (voice.name || voice.voiceURI || '').trim();
    const displayLabel =
      gender === 'unknown'
        ? unknownIndex !== null && cleanName
          ? `${labels.unknownVoicePattern(unknownIndex)} — ${cleanName}`
          : labels.unknownVoicePattern(unknownIndex ?? 1)
        : cleanName || (gender === 'man' ? labels.manLabel : labels.womanLabel);

    return {
      voice,
      gender,
      unknownIndex,
      displayLabel,
      genderBadge: gender,
    };
  });
}

export function selectBestVoice<T extends VoiceLike>(
  voices: readonly T[],
  lang: AppLang,
  settings: Pick<LanguageNarrationSettings, 'voiceURI' | 'gender'>
): T | null {
  const matching = (Array.isArray(voices) ? voices : []).filter((v) =>
    doesVoiceMatchLanguage(v.lang, lang)
  );
  if (matching.length === 0) return null;

  if (settings.voiceURI) {
    const exact = matching.find((v) => v.voiceURI === settings.voiceURI || v.name === settings.voiceURI);
    if (exact) return exact;
  }

  if (settings.gender === 'man' || settings.gender === 'woman') {
    const byGender = matching.find((v) => inferVoiceGender(v) === settings.gender);
    if (byGender) return byGender;
  }

  const exactLocale = LANG_TO_BCP47[lang].toLowerCase();
  return (
    matching.find((v) => v.lang.toLowerCase().replace(/_/g, '-') === exactLocale && v.default) ||
    matching.find((v) => v.default) ||
    matching.find((v) => v.lang.toLowerCase().replace(/_/g, '-') === exactLocale) ||
    matching[0]
  );
}

/**
 * Split a long paragraph into sentence-aligned chunks <= maxChars (default 200)
 * to prevent Chrome/Android Web Speech from cutting off long utterances.
 */
export function splitTextIntoSentenceChunks(
  rawText: string,
  maxChars: number = TTS_CHUNK_MAX_CHARS
): string[] {
  const cleaned = (rawText || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChars) return [cleaned];

  // 1. Split on sentence terminators while retaining punctuation
  const sentenceSegments: string[] = [];
  let cursor = 0;
  const sentenceEndRegex = /[.!?؟؛\n]+[\s"»”')\]}]*/g;
  let match: RegExpExecArray | null;
  while ((match = sentenceEndRegex.exec(cleaned)) !== null) {
    const endIdx = match.index + match[0].length;
    const slice = cleaned.slice(cursor, endIdx).trim();
    if (slice) sentenceSegments.push(slice);
    cursor = endIdx;
  }
  if (cursor < cleaned.length) {
    const tail = cleaned.slice(cursor).trim();
    if (tail) sentenceSegments.push(tail);
  }

  // 2. Sub-split any sentence > maxChars on commas/clauses, then whitespace
  const atomicPieces: string[] = [];
  for (const seg of sentenceSegments) {
    if (seg.length <= maxChars) {
      atomicPieces.push(seg);
      continue;
    }

    // Try clause boundaries first
    const clauses = seg.split(/(?<=[،,:—\-])\s+/).map((c) => c.trim()).filter(Boolean);
    for (const clause of clauses) {
      if (clause.length <= maxChars) {
        atomicPieces.push(clause);
        continue;
      }
      // Fall back to word boundaries
      const words = clause.split(/\s+/);
      let current = '';
      for (const word of words) {
        if (!current) {
          current = word;
        } else if (current.length + 1 + word.length <= maxChars) {
          current = `${current} ${word}`;
        } else {
          atomicPieces.push(current);
          current = word;
        }
      }
      if (current) atomicPieces.push(current);
    }
  }

  // 3. Re-merge short adjacent sentences up to maxChars for natural prosody
  const merged: string[] = [];
  let buffer = '';
  for (const piece of atomicPieces) {
    if (!buffer) {
      buffer = piece;
    } else if (buffer.length + 1 + piece.length <= maxChars) {
      buffer = `${buffer} ${piece}`;
    } else {
      merged.push(buffer);
      buffer = piece;
    }
  }
  if (buffer) merged.push(buffer);

  return merged;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Apply pronunciation dictionary substitutions strictly to outgoing TTS text
 * without modifying displayed or persisted story content.
 */
export function applyPronunciationDictionary(text: string, lang: AppLang): string {
  if (!text || typeof text !== 'string') return '';
  const dict = PRONUNCIATION_DICTS[lang];
  if (!dict) return text;

  const entries = Object.entries(dict)
    .filter(([k, v]) => k.trim().length > 0 && typeof v === 'string' && v.length > 0)
    .sort((a, b) => b[0].length - a[0].length);

  let result = text;
  for (const [term, replacement] of entries) {
    const escaped = escapeRegExp(term);
    if (lang === 'ar') {
      // Allow optional single-letter Arabic prefixes (و ف ب ك ل) when attached at start of a word
      const arPattern = new RegExp(`(?<![\\p{L}\\p{M}])([وفبكل])?${escaped}(?![\\p{L}\\p{M}])`, 'gu');
      result = result.replace(arPattern, (_m, prefix: string | undefined) =>
        prefix ? `${prefix}${replacement}` : replacement
      );
    } else if (lang === 'th') {
      const thPattern = new RegExp(escaped, 'g');
      result = result.replace(thPattern, replacement);
    } else {
      const latinPattern = new RegExp(`(?<![\\p{L}\\p{M}])${escaped}(?![\\p{L}\\p{M}])`, 'giu');
      result = result.replace(latinPattern, replacement);
    }
  }
  return result;
}

import {
  DEFAULT_NARRATION_STYLE_MODE,
  normalizeNarrationStyleMode,
  type NarrationStyleMode,
} from '../content/ttsModel.ts';

export const NARRATION_PLAYER_PREFS_EVENT = 'mustakshif:narration-player-prefs-changed';
const AUTO_PLAY_NEXT_KEY = 'mustakshif:narration-auto-play-next:v1';
const FOLLOW_ALONG_KEY = 'mustakshif:narration-follow-along:v1';
const STYLE_MODE_KEY = 'mustakshif:gemini-style-mode:v1';

const playerPrefMemory = new Map<string, string>();

function readPrefString(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // ignore
  }
  return playerPrefMemory.get(key) ?? null;
}

function writePrefString(key: string, val: string): void {
  playerPrefMemory.set(key, val);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, val);
    }
  } catch {
    // ignore
  }
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(NARRATION_PLAYER_PREFS_EVENT, { detail: { key, val } }));
    }
  } catch {
    // ignore
  }
}

export function loadAutoPlayNextChapter(): boolean {
  return readPrefString(AUTO_PLAY_NEXT_KEY) === 'true';
}

export function saveAutoPlayNextChapter(enabled: boolean): boolean {
  const normalized = Boolean(enabled);
  writePrefString(AUTO_PLAY_NEXT_KEY, normalized ? 'true' : 'false');
  return normalized;
}

export function loadFollowAlong(): boolean {
  const raw = readPrefString(FOLLOW_ALONG_KEY);
  return raw === null ? true : raw === 'true';
}

export function saveFollowAlong(enabled: boolean): boolean {
  const normalized = Boolean(enabled);
  writePrefString(FOLLOW_ALONG_KEY, normalized ? 'true' : 'false');
  return normalized;
}

export function loadNarrationStyleMode(): NarrationStyleMode {
  const raw = readPrefString(STYLE_MODE_KEY);
  if (!raw) return DEFAULT_NARRATION_STYLE_MODE;
  return normalizeNarrationStyleMode(raw);
}

export function saveNarrationStyleMode(mode: NarrationStyleMode): NarrationStyleMode {
  const normalized = normalizeNarrationStyleMode(mode);
  writePrefString(STYLE_MODE_KEY, normalized);
  return normalized;
}

