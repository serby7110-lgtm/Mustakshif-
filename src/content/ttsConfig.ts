/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Single source of truth for Gemini TTS model, daily chunk limit,
 * chapter chunking constants, pause timings, and prebuilt voices.
 */

import ttsVoicesJson from './ttsVoices.json';
import type { AppLang } from '../i18n';
import {
  DEFAULT_NARRATION_STYLE_MODE,
  GEMINI_TTS_MODEL,
  NARRATION_STYLE_PREFIX,
  TTS_LANGUAGE_NAMES,
  formatGeminiStylePrompt,
  normalizeNarrationStyleMode,
  type NarrationStyleMode,
} from './ttsModel.ts';

export {
  DEFAULT_NARRATION_STYLE_MODE,
  GEMINI_TTS_MODEL,
  NARRATION_STYLE_PREFIX,
  TTS_LANGUAGE_NAMES,
  formatGeminiStylePrompt,
  normalizeNarrationStyleMode,
  type NarrationStyleMode,
};

export type NeuralVoiceGender = 'male' | 'female';

/** Max clean characters per chapter synthesis chunk (~1000 input tokens / ~140s audio, well below 8k/16k model caps) */
export const CHUNK_CHARS = 2000 as const;

/** Alias retained for compatibility */
export const GEMINI_TTS_CHUNK_MAX_CHARS = CHUNK_CHARS;

/** Daily per-user generation limit (40 chunks synthesized via API per local day) */
export const DAILY_GEMINI_TTS_LIMIT = 40 as const;

/** Max concurrent /api/tts synthesis requests (active playback + look-ahead prefetch) */
export const GEMINI_TTS_MAX_CONCURRENT = 2 as const;

/** Inter-chunk silence durations (ms) baked into merged WAV & ping-pong playback */
export const CHUNK_BOUNDARY_PAUSE_MS = 250 as const;
export const NOTE_PAUSE_MS = 450 as const;
export const QURAN_SKIP_PAUSE_MS = 1500 as const;

export const AUDIO_ENCODING_KBPS = 40 as const;
export const AUDIO_SAMPLE_RATE_HZ = 24000 as const;
export const AUDIO_CHANNELS = 1 as const;

export const GEMINI_TTS_PRICING = {
  inputTextUsdPerMillion: 0.5,
  outputAudioUsdPerMillion: 6.0,
  audioTokensPerSecond: 25,
  avgCharsPerSecond: 14.5,
  arabicCharsPerInputToken: 2.5,
  latinCharsPerInputToken: 3.8,
} as const;

export const TTS_VOICES: Record<AppLang, Record<NeuralVoiceGender, string>> = ttsVoicesJson;

/** Allowed prebuilt Gemini TTS voice names across all supported languages */
export const ALLOWED_GEMINI_PREBUILT_VOICES = Array.from(
  new Set(Object.values(TTS_VOICES).flatMap((pair) => [pair.male, pair.female]))
);

/** Legacy admin constant retained for backwards-compatible test assertions */
export const ALLOWED_ADMIN_EMAIL = 'serby7110@gmail.com';
