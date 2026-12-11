/**
 * Single source of truth for Cloud Functions Gemini TTS settings.
 * Mirrors src/content/ttsConfig.ts and loads voices from ../content/ttsVoices.json.
 */

import ttsVoicesJson from '../content/ttsVoices.json';

export type AppLang = 'ar' | 'en' | 'id' | 'th';
export type NeuralVoiceGender = 'male' | 'female';

/** Single config constant for Gemini API TTS model */
export const GEMINI_TTS_MODEL = 'gemini-3.8-flash-lite-tts' as const;

export const STORYTELLER_STYLE_INSTRUCTION =
  'Read as a warm, slow, expressive storyteller with natural pauses. Pronounce proper names carefully.';

export const ALLOWED_ADMIN_EMAIL = 'serby7110@gmail.com';
export const AUDIO_BITRATE_KBPS = 40;
export const DEFAULT_SAMPLE_RATE_HZ = 24000;

export const TTS_VOICES: Record<AppLang, Record<NeuralVoiceGender, string>> = ttsVoicesJson;

export const GEMINI_TTS_PRICING = {
  inputTextUsdPerMillion: 0.5,
  outputAudioUsdPerMillion: 6.0,
  audioTokensPerSecond: 25,
  avgCharsPerSecond: 14.5,
  arabicCharsPerInputToken: 2.5,
  latinCharsPerInputToken: 3.8,
} as const;
