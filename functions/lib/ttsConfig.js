"use strict";
/**
 * Single source of truth for Cloud Functions Gemini TTS settings.
 * Mirrors src/content/ttsConfig.ts and loads voices from ../content/ttsVoices.json.
 */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.GEMINI_TTS_PRICING = exports.TTS_VOICES = exports.DEFAULT_SAMPLE_RATE_HZ = exports.AUDIO_BITRATE_KBPS = exports.ALLOWED_ADMIN_EMAIL = exports.STORYTELLER_STYLE_INSTRUCTION = exports.GEMINI_TTS_MODEL = void 0;
const ttsVoices_json_1 = __importDefault(require("../content/ttsVoices.json"));
/** Single config constant for Gemini API TTS model */
exports.GEMINI_TTS_MODEL = 'gemini-3.8-flash-lite-tts';
exports.STORYTELLER_STYLE_INSTRUCTION = 'Read as a warm, slow, expressive storyteller with natural pauses. Pronounce proper names carefully.';
exports.ALLOWED_ADMIN_EMAIL = 'serby7110@gmail.com';
exports.AUDIO_BITRATE_KBPS = 40;
exports.DEFAULT_SAMPLE_RATE_HZ = 24000;
exports.TTS_VOICES = ttsVoices_json_1.default;
exports.GEMINI_TTS_PRICING = {
    inputTextUsdPerMillion: 0.5,
    outputAudioUsdPerMillion: 6.0,
    audioTokensPerSecond: 25,
    avgCharsPerSecond: 14.5,
    arabicCharsPerInputToken: 2.5,
    latinCharsPerInputToken: 3.8,
};
