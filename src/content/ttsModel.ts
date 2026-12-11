/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Single source-of-truth constants and style prompt formatter for Gemini TTS.
 * Imported safely by both Node server (server.ts) and client config (ttsConfig.ts).
 */

export const GEMINI_TTS_MODEL = 'gemini-3.8-flash-lite-tts' as const;

export const TTS_LANGUAGE_NAMES: Record<'ar' | 'en' | 'id' | 'th', string> = {
  ar: 'Arabic',
  en: 'English',
  id: 'Indonesian',
  th: 'Thai',
};

export type NarrationStyleMode = 'A' | 'B';

export const DEFAULT_NARRATION_STYLE_MODE: NarrationStyleMode = 'A';

/**
 * Short style prefix configurations tested for Gemini TTS:
 * - Mode A (default): No prefix at all — clean story text only (prebuilt voice sets the tone).
 * - Mode B: Documented Gemini TTS colon style instruction format.
 */
export const NARRATION_STYLE_PREFIX: Record<NarrationStyleMode, string> = {
  A: '',
  B: 'Say in a calm, warm storytelling voice: ',
};

export function normalizeNarrationStyleMode(value: unknown): NarrationStyleMode {
  return value === 'B' ? 'B' : 'A';
}

export function formatGeminiStylePrompt(
  cleanText: string,
  mode: NarrationStyleMode = DEFAULT_NARRATION_STYLE_MODE
): string {
  const trimmed = (cleanText || '').trim();
  if (!trimmed) return '';
  const prefix = NARRATION_STYLE_PREFIX[mode] ?? '';
  return prefix ? `${prefix}${trimmed}` : trimmed;
}
