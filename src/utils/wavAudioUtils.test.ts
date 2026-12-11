import test from 'node:test';
import assert from 'node:assert/strict';
import {
  base64AudioToWavBlob,
  base64ToUint8Array,
  concatenateWavClipsToMergedWav,
  encodePcm16ToWavBytes,
  extractPcm16FromWavOrRaw,
  getWavDurationSeconds,
  hasRiffWavHeader,
  normalizeGeminiAudioToWavBytes,
  parseSampleRateFromMimeType,
  trimLeadingSilenceAndRampPcm16,
  uint8ArrayToBase64,
} from './wavAudioUtils.ts';

function makePcm16(samples: number[]): Uint8Array {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  samples.forEach((s, idx) => view.setInt16(idx * 2, s, true));
  return bytes;
}

test('encodePcm16ToWavBytes creates a valid 44-byte mono 24kHz RIFF PCM WAV header', () => {
  const pcm = makePcm16([0, 1200, -1200, 3500]);
  const wav = encodePcm16ToWavBytes(pcm, 24000, 1);

  assert.equal(hasRiffWavHeader(wav), true);
  assert.equal(wav.byteLength, 44 + pcm.byteLength);
  const view = new DataView(wav.buffer);
  assert.equal(view.getUint32(4, true), 36 + pcm.byteLength);
  assert.equal(view.getUint16(20, true), 1); // PCM
  assert.equal(view.getUint16(22, true), 1); // mono
  assert.equal(view.getUint32(24, true), 24000); // sampleRate
  assert.equal(view.getUint32(28, true), 48000); // byteRate
  assert.equal(view.getUint16(32, true), 2); // blockAlign
  assert.equal(view.getUint16(34, true), 16); // bitsPerSample
  assert.equal(view.getUint32(40, true), pcm.byteLength); // data size
});

test('normalizeGeminiAudioToWavBytes never adds duplicate RIFF headers when input already has WAV header', () => {
  const pcm = makePcm16(Array.from({ length: 400 }, (_, i) => (i < 10 ? 0 : 1800)));
  const alreadyWav = encodePcm16ToWavBytes(pcm, 24000, 1);

  const normalized = normalizeGeminiAudioToWavBytes(alreadyWav, 'audio/wav');
  assert.equal(hasRiffWavHeader(normalized.wavBytes), true);
  // Ensure inner payload does NOT begin with a second "RIFF"
  assert.equal(hasRiffWavHeader(normalized.wavBytes.subarray(44)), false);

  const reExtracted = extractPcm16FromWavOrRaw(normalized.wavBytes, 'audio/wav');
  assert.equal(reExtracted.hadWavHeader, true);
  assert.equal(reExtracted.sampleRate, 24000);
  assert.equal(reExtracted.channels, 1);
});

test('trimLeadingSilenceAndRampPcm16 removes long leading silence & isolated startup clicks and smooths onset', () => {
  // 2400 silent/noise frames (100ms at 24kHz) + 1 isolated click at idx 5 + 300 active speech frames
  const samples: number[] = Array(2400).fill(15);
  samples[5] = 4000; // isolated single-sample pop inside silence
  for (let i = 0; i < 300; i += 1) {
    samples.push(2500);
  }

  const trimmed = trimLeadingSilenceAndRampPcm16(makePcm16(samples), 24000, 1);
  const trimmedFrames = trimmed.byteLength / 2;

  // Should have removed ~100ms leading silence, keeping ~1.5ms pre-roll + 300 active frames
  assert.ok(trimmedFrames < 400, `Expected < 400 frames after trimming silence, got ${trimmedFrames}`);
  assert.ok(trimmedFrames >= 300);

  // First sample ramped to 0 to eliminate clicks
  const view = new DataView(trimmed.buffer, trimmed.byteOffset, trimmed.byteLength);
  assert.equal(view.getInt16(0, true), 0);
});

test('parseSampleRateFromMimeType extracts L16 rate and falls back cleanly', () => {
  assert.equal(parseSampleRateFromMimeType('audio/L16;codec=pcm;rate=24000'), 24000);
  assert.equal(parseSampleRateFromMimeType('audio/L16;rate=16000'), 16000);
  assert.equal(parseSampleRateFromMimeType('audio/pcm'), 24000);
  assert.equal(parseSampleRateFromMimeType(undefined), 24000);
});

test('base64 round-trip and Blob conversion produce playable audio/wav Blob', async () => {
  const pcm = makePcm16(Array.from({ length: 200 }, () => 1500));
  const b64 = uint8ArrayToBase64(pcm);
  assert.deepEqual(base64ToUint8Array(b64), pcm);

  const blob = base64AudioToWavBlob(b64, 'audio/L16;rate=24000');
  assert.equal(blob.type, 'audio/wav');
  const buf = new Uint8Array(await blob.arrayBuffer());
  assert.equal(hasRiffWavHeader(buf), true);
});

test('getWavDurationSeconds and concatenateWavClipsToMergedWav merge clips into ONE canonical WAV with silence pauses', () => {
  // 24000 frames = 1.0s at 24kHz mono; 12000 frames = 0.5s
  const wav1 = encodePcm16ToWavBytes(makePcm16(Array(24000).fill(1800)), 24000, 1);
  const wav2 = encodePcm16ToWavBytes(makePcm16(Array(12000).fill(-1800)), 24000, 1);

  assert.equal(getWavDurationSeconds(wav1, 'audio/wav'), 1.0);
  assert.equal(getWavDurationSeconds(wav2, 'audio/wav'), 0.5);

  const merged = concatenateWavClipsToMergedWav([
    { wavBytes: wav1, pauseAfterMs: 1500 },
    { wavBytes: wav2, pauseAfterMs: 250 }, // trailing pause ignored on final chunk
  ]);

  assert.equal(hasRiffWavHeader(merged.wavBytes), true);
  assert.equal(hasRiffWavHeader(merged.wavBytes.subarray(44)), false);
  assert.deepEqual(merged.chunkDurationSeconds, [1.0, 0.5]);
  assert.deepEqual(merged.chunkStartSeconds, [0, 2.5]);
  // Total = 1.0s + 1.5s silence + 0.5s = 3.0s
  assert.equal(merged.totalDurationSeconds, 3.0);
  assert.equal(getWavDurationSeconds(merged.wavBytes, 'audio/wav'), 3.0);
});
