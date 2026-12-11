/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pure WAV / PCM-16 audio utilities for Gemini TTS output:
 * - Detects RIFF/WAVE headers cleanly so unary WAV responses are NEVER double-wrapped
 * - Extracts 16-bit PCM frames from either RIFF WAV or headerless audio/L16 streams
 * - Trims leading digital silence / zero frames and applies a brief 4ms fade-in ramp
 *   to prevent startup silence, clicks, or pops on Android Chrome
 * - Encodes canonical 44-byte RIFF/WAVE PCM headers
 */

export const DEFAULT_PCM_SAMPLE_RATE = 24000;
export const DEFAULT_PCM_CHANNELS = 1;
export const DEFAULT_PCM_BITS_PER_SAMPLE = 16;

export interface ExtractedPcm16 {
  pcmBytes: Uint8Array;
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  hadWavHeader: boolean;
}

/** Convert base64 string cleanly to Uint8Array in both browser and Node */
export function base64ToUint8Array(base64: string): Uint8Array {
  const cleaned = (base64 || '').replace(/\s+/g, '');
  if (!cleaned) return new Uint8Array(0);
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(cleaned, 'base64'));
  }
  const binary = atob(cleaned);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

/** Convert Uint8Array cleanly to base64 string in both browser and Node */
export function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (!bytes || bytes.length === 0) return '';
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/** Check whether byte array starts with ASCII "RIFF....WAVE" */
export function hasRiffWavHeader(bytes: Uint8Array): boolean {
  if (!bytes || bytes.length < 12) return false;
  return (
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x41 && // A
    bytes[10] === 0x56 && // V
    bytes[11] === 0x45 // E
  );
}

/** Parse rate parameter from mimeType like "audio/L16;codec=pcm;rate=24000" */
export function parseSampleRateFromMimeType(
  mimeType?: string,
  fallbackRate: number = DEFAULT_PCM_SAMPLE_RATE
): number {
  if (!mimeType || typeof mimeType !== 'string') return fallbackRate;
  const match = /rate=(\d+)/i.exec(mimeType);
  if (!match) return fallbackRate;
  const parsed = Number.parseInt(match[1], 10);
  if (!Number.isFinite(parsed) || parsed < 8000 || parsed > 192000) {
    return fallbackRate;
  }
  return parsed;
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += String.fromCharCode(bytes[offset + i] ?? 0);
  }
  return out;
}

/** Extract raw PCM bytes + metadata from either a RIFF WAV buffer or raw L16 PCM bytes */
export function extractPcm16FromWavOrRaw(
  bytes: Uint8Array,
  mimeType?: string
): ExtractedPcm16 {
  const defaultRate = parseSampleRateFromMimeType(mimeType, DEFAULT_PCM_SAMPLE_RATE);
  if (!bytes || bytes.length === 0) {
    return {
      pcmBytes: new Uint8Array(0),
      sampleRate: defaultRate,
      channels: DEFAULT_PCM_CHANNELS,
      bitsPerSample: DEFAULT_PCM_BITS_PER_SAMPLE,
      hadWavHeader: false,
    };
  }

  if (!hasRiffWavHeader(bytes)) {
    const evenLength = bytes.length - (bytes.length % 2);
    return {
      pcmBytes: evenLength === bytes.length ? bytes : bytes.subarray(0, evenLength),
      sampleRate: defaultRate,
      channels: DEFAULT_PCM_CHANNELS,
      bitsPerSample: DEFAULT_PCM_BITS_PER_SAMPLE,
      hadWavHeader: false,
    };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let channels = DEFAULT_PCM_CHANNELS;
  let sampleRate = defaultRate;
  let bitsPerSample = DEFAULT_PCM_BITS_PER_SAMPLE;
  let dataStart = 44;
  let dataLength = Math.max(0, bytes.length - 44);
  let foundData = false;

  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const chunkId = readAscii(bytes, offset, 4);
    const chunkSize = view.getUint32(offset + 4, true);
    const bodyStart = offset + 8;

    if (chunkId === 'fmt ' && bodyStart + 16 <= bytes.length) {
      channels = view.getUint16(bodyStart + 2, true) || DEFAULT_PCM_CHANNELS;
      sampleRate = view.getUint32(bodyStart + 4, true) || defaultRate;
      bitsPerSample = view.getUint16(bodyStart + 14, true) || DEFAULT_PCM_BITS_PER_SAMPLE;
    } else if (chunkId === 'data') {
      dataStart = bodyStart;
      dataLength = Math.min(chunkSize, Math.max(0, bytes.length - bodyStart));
      foundData = true;
      break;
    }

    const paddedSize = chunkSize + (chunkSize % 2);
    const nextOffset = bodyStart + paddedSize;
    if (nextOffset <= offset) break;
    offset = nextOffset;
  }

  const rawSlice = foundData
    ? bytes.subarray(dataStart, dataStart + dataLength)
    : bytes.subarray(Math.min(44, bytes.length));
  const evenLen = rawSlice.length - (rawSlice.length % 2);

  return {
    pcmBytes: evenLen === rawSlice.length ? rawSlice : rawSlice.subarray(0, evenLen),
    sampleRate,
    channels,
    bitsPerSample,
    hadWavHeader: true,
  };
}

/**
 * Trim leading digital silence or isolated single-sample startup clicks,
 * keeping a tiny 1ms pre-roll and applying a smooth 4ms onset ramp.
 */
export function trimLeadingSilenceAndRampPcm16(
  pcmBytes: Uint8Array,
  sampleRate: number = DEFAULT_PCM_SAMPLE_RATE,
  channels: number = DEFAULT_PCM_CHANNELS
): Uint8Array {
  if (!pcmBytes || pcmBytes.length < 4) return pcmBytes;

  const bytesPerSample = 2;
  const frameStride = Math.max(1, channels) * bytesPerSample;
  const totalFrames = Math.floor(pcmBytes.length / frameStride);
  if (totalFrames === 0) return new Uint8Array(0);

  const view = new DataView(pcmBytes.buffer, pcmBytes.byteOffset, totalFrames * frameStride);
  const windowFrames = Math.max(12, Math.round(sampleRate * 0.005)); // 5ms window
  const silenceAmplitudeThreshold = 110; // ~ -49 dBFS

  // Find first 5ms window with at least 2 frames exceeding threshold (ignores isolated pop)
  let firstActiveFrame = 0;
  let foundSpeechOnset = false;
  for (let start = 0; start < totalFrames; start += windowFrames) {
    const end = Math.min(totalFrames, start + windowFrames);
    let strongCount = 0;
    let firstStrongInWin = start;
    for (let f = start; f < end; f += 1) {
      let maxCh = 0;
      for (let ch = 0; ch < channels; ch += 1) {
        const sample = Math.abs(view.getInt16(f * frameStride + ch * 2, true));
        if (sample > maxCh) maxCh = sample;
      }
      if (maxCh > silenceAmplitudeThreshold) {
        if (strongCount === 0) firstStrongInWin = f;
        strongCount += 1;
      }
    }
    if (strongCount >= 2 || (totalFrames <= windowFrames * 2 && strongCount >= 1)) {
      firstActiveFrame = firstStrongInWin;
      foundSpeechOnset = true;
      break;
    }
  }

  // If entire clip is silence/ultra-quiet, keep minimal frames unchanged
  if (!foundSpeechOnset) {
    return new Uint8Array(pcmBytes.subarray(0, totalFrames * frameStride));
  }

  // Keep a small 1.5ms lead-in margin before first active speech frame
  const leadMarginFrames = Math.round(sampleRate * 0.0015);
  const startFrame = Math.max(0, firstActiveFrame - leadMarginFrames);
  const outFrames = totalFrames - startFrame;
  const outBytes = new Uint8Array(outFrames * frameStride);
  outBytes.set(pcmBytes.subarray(startFrame * frameStride, totalFrames * frameStride));

  // Apply gentle 4ms onset ramp (cosine-like) to prevent digital click at t=0
  const rampFrames = Math.min(outFrames, Math.max(16, Math.round(sampleRate * 0.004)));
  const outView = new DataView(outBytes.buffer, outBytes.byteOffset, outBytes.byteLength);
  for (let f = 0; f < rampFrames; f += 1) {
    const gain = f / rampFrames;
    for (let ch = 0; ch < channels; ch += 1) {
      const bytePos = f * frameStride + ch * 2;
      const sample = outView.getInt16(bytePos, true);
      outView.setInt16(bytePos, Math.round(sample * gain), true);
    }
  }

  return outBytes;
}

/** Prepend canonical 44-byte RIFF/WAVE PCM header to raw 16-bit PCM bytes */
export function encodePcm16ToWavBytes(
  pcmBytes: Uint8Array,
  sampleRate: number = DEFAULT_PCM_SAMPLE_RATE,
  channels: number = DEFAULT_PCM_CHANNELS
): Uint8Array {
  const safeChannels = Math.max(1, Math.round(channels));
  const safeRate = Math.max(8000, Math.round(sampleRate));
  const bitsPerSample = 16;
  const dataLength = pcmBytes.byteLength;
  const wavBytes = new Uint8Array(44 + dataLength);
  const view = new DataView(wavBytes.buffer);

  // "RIFF"
  wavBytes[0] = 0x52;
  wavBytes[1] = 0x49;
  wavBytes[2] = 0x46;
  wavBytes[3] = 0x46;
  view.setUint32(4, 36 + dataLength, true);
  // "WAVE"
  wavBytes[8] = 0x57;
  wavBytes[9] = 0x41;
  wavBytes[10] = 0x56;
  wavBytes[11] = 0x45;
  // "fmt "
  wavBytes[12] = 0x66;
  wavBytes[13] = 0x6d;
  wavBytes[14] = 0x74;
  wavBytes[15] = 0x20;
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // AudioFormat = PCM (1)
  view.setUint16(22, safeChannels, true);
  view.setUint32(24, safeRate, true);
  const byteRate = safeRate * safeChannels * (bitsPerSample / 8);
  view.setUint32(28, byteRate, true);
  const blockAlign = safeChannels * (bitsPerSample / 8);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  // "data"
  wavBytes[36] = 0x64;
  wavBytes[37] = 0x61;
  wavBytes[38] = 0x74;
  wavBytes[39] = 0x61;
  view.setUint32(40, dataLength, true);

  wavBytes.set(pcmBytes, 44);
  return wavBytes;
}

/**
 * Normalize either raw Gemini PCM or unary RIFF WAV bytes into a clean,
 * trimmed 16-bit WAV container with a single valid 44-byte RIFF header.
 */
export function normalizeGeminiAudioToWavBytes(
  rawBytes: Uint8Array,
  mimeType?: string
): { wavBytes: Uint8Array; sampleRate: number; channels: number } {
  const extracted = extractPcm16FromWavOrRaw(rawBytes, mimeType);
  const trimmedPcm = trimLeadingSilenceAndRampPcm16(
    extracted.pcmBytes,
    extracted.sampleRate,
    extracted.channels
  );
  const wavBytes = encodePcm16ToWavBytes(
    trimmedPcm,
    extracted.sampleRate,
    extracted.channels
  );
  return {
    wavBytes,
    sampleRate: extracted.sampleRate,
    channels: extracted.channels,
  };
}

/** Convert base64 audio (already-normalized WAV or raw PCM) directly to a Blob */
export function base64AudioToWavBlob(base64: string, mimeType?: string): Blob {
  const bytes = base64ToUint8Array(base64);
  const wavBytes = hasRiffWavHeader(bytes)
    ? bytes
    : normalizeGeminiAudioToWavBytes(bytes, mimeType).wavBytes;
  const copy = new Uint8Array(wavBytes.byteLength);
  copy.set(wavBytes);
  return new Blob([copy.buffer], { type: 'audio/wav' });
}

/** Return exact audio duration in seconds for a RIFF WAV or 24kHz mono PCM-16 buffer */
export function getWavDurationSeconds(wavBytes: Uint8Array, mimeType?: string): number {
  if (!wavBytes || wavBytes.byteLength === 0) return 0;
  const extracted = extractPcm16FromWavOrRaw(wavBytes, mimeType);
  const bytesPerSecond = Math.max(1, extracted.sampleRate * extracted.channels * 2);
  return extracted.pcmBytes.byteLength / bytesPerSecond;
}

export interface MergedWavResult {
  wavBytes: Uint8Array;
  chunkStartSeconds: number[];
  chunkDurationSeconds: number[];
  totalDurationSeconds: number;
  sampleRate: number;
  channels: number;
}

/**
 * Merge multiple normalized WAV clips into ONE canonical RIFF/WAVE file,
 * inserting exact zero-PCM silence gaps between chunks (e.g. 250ms boundary or 1500ms after skipped Quran).
 */
export function concatenateWavClipsToMergedWav(
  clips: ReadonlyArray<{ wavBytes: Uint8Array; pauseAfterMs?: number }>
): MergedWavResult {
  if (!Array.isArray(clips) || clips.length === 0) {
    return {
      wavBytes: encodePcm16ToWavBytes(new Uint8Array(0), DEFAULT_PCM_SAMPLE_RATE, DEFAULT_PCM_CHANNELS),
      chunkStartSeconds: [],
      chunkDurationSeconds: [],
      totalDurationSeconds: 0,
      sampleRate: DEFAULT_PCM_SAMPLE_RATE,
      channels: DEFAULT_PCM_CHANNELS,
    };
  }

  const extractedList = clips.map((clip) => ({
    extracted: extractPcm16FromWavOrRaw(clip.wavBytes, 'audio/wav'),
    pauseAfterMs: Math.max(0, Number(clip.pauseAfterMs) || 0),
  }));

  const firstNonEmpty = extractedList.find((item) => item.extracted.pcmBytes.byteLength > 0);
  const sampleRate = firstNonEmpty?.extracted.sampleRate ?? DEFAULT_PCM_SAMPLE_RATE;
  const channels = firstNonEmpty?.extracted.channels ?? DEFAULT_PCM_CHANNELS;
  const frameStride = Math.max(1, channels) * 2;
  const bytesPerSecond = sampleRate * frameStride;

  let totalBytes = 0;
  const chunkStartSeconds: number[] = [];
  const chunkDurationSeconds: number[] = [];
  const gapBytesPerChunk: number[] = [];

  extractedList.forEach((item, idx) => {
    chunkStartSeconds.push(totalBytes / bytesPerSecond);
    const pcmLen = item.extracted.pcmBytes.byteLength;
    chunkDurationSeconds.push(pcmLen / bytesPerSecond);
    totalBytes += pcmLen;

    const pauseMs = idx < extractedList.length - 1 ? item.pauseAfterMs : 0;
    const silenceFrames = pauseMs > 0 ? Math.round((sampleRate * pauseMs) / 1000) : 0;
    const silenceBytes = silenceFrames * frameStride;
    gapBytesPerChunk.push(silenceBytes);
    totalBytes += silenceBytes;
  });

  const mergedPcm = new Uint8Array(totalBytes);
  let writeOffset = 0;
  extractedList.forEach((item, idx) => {
    const pcm = item.extracted.pcmBytes;
    if (pcm.byteLength > 0) {
      mergedPcm.set(pcm, writeOffset);
      writeOffset += pcm.byteLength;
    }
    writeOffset += gapBytesPerChunk[idx] ?? 0;
  });

  const wavBytes = encodePcm16ToWavBytes(mergedPcm, sampleRate, channels);
  return {
    wavBytes,
    chunkStartSeconds,
    chunkDurationSeconds,
    totalDurationSeconds: totalBytes / bytesPerSecond,
    sampleRate,
    channels,
  };
}

