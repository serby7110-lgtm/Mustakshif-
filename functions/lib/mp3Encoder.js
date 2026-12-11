"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseWavToMonoPcm = parseWavToMonoPcm;
exports.encodeWavBufferToMonoMp3 = encodeWavBufferToMonoMp3;
const ttsConfig_1 = require("./ttsConfig");
const nativeImport = new Function('specifier', 'return import(specifier)');
let cachedLame = null;
async function getLameModule() {
    if (!cachedLame) {
        cachedLame = await nativeImport('@breezystack/lamejs');
    }
    return cachedLame;
}
/**
 * Parse a RIFF WAVE buffer (24kHz mono 16-bit PCM returned by Gemini TTS)
 * and extract Int16 mono PCM samples safely.
 */
function parseWavToMonoPcm(wavBuffer) {
    if (wavBuffer.length < 44) {
        throw new Error(`Invalid WAV buffer (length=${wavBuffer.length})`);
    }
    const riff = wavBuffer.toString('ascii', 0, 4);
    const wave = wavBuffer.toString('ascii', 8, 12);
    // If Gemini returns headerless linear PCM16LE, treat entire buffer as 24kHz mono 16-bit PCM
    if (riff !== 'RIFF' || wave !== 'WAVE') {
        const sampleCount = Math.floor(wavBuffer.length / 2);
        const samples = new Int16Array(sampleCount);
        for (let i = 0; i < sampleCount; i++) {
            samples[i] = wavBuffer.readInt16LE(i * 2);
        }
        return {
            sampleRate: ttsConfig_1.DEFAULT_SAMPLE_RATE_HZ,
            channels: 1,
            bitsPerSample: 16,
            samples,
        };
    }
    let sampleRate = ttsConfig_1.DEFAULT_SAMPLE_RATE_HZ;
    let channels = 1;
    let bitsPerSample = 16;
    let dataStart = 44;
    let dataLength = wavBuffer.length - 44;
    let offset = 12;
    while (offset + 8 <= wavBuffer.length) {
        const chunkId = wavBuffer.toString('ascii', offset, offset + 4);
        const chunkSize = wavBuffer.readUInt32LE(offset + 4);
        const chunkDataOffset = offset + 8;
        if (chunkId === 'fmt ' && chunkSize >= 16 && chunkDataOffset + 16 <= wavBuffer.length) {
            channels = wavBuffer.readUInt16LE(chunkDataOffset + 2);
            sampleRate = wavBuffer.readUInt32LE(chunkDataOffset + 4);
            bitsPerSample = wavBuffer.readUInt16LE(chunkDataOffset + 14);
        }
        else if (chunkId === 'data') {
            dataStart = chunkDataOffset;
            dataLength = Math.min(chunkSize, wavBuffer.length - chunkDataOffset);
            break;
        }
        offset = chunkDataOffset + chunkSize + (chunkSize % 2);
    }
    const bytesPerSample = Math.max(1, Math.floor(bitsPerSample / 8));
    const totalFrames = Math.floor(dataLength / (bytesPerSample * Math.max(1, channels)));
    const mono = new Int16Array(totalFrames);
    for (let frame = 0; frame < totalFrames; frame++) {
        let sum = 0;
        for (let ch = 0; ch < channels; ch++) {
            const pos = dataStart + (frame * channels + ch) * bytesPerSample;
            if (pos + 2 <= wavBuffer.length) {
                sum += wavBuffer.readInt16LE(pos);
            }
        }
        mono[frame] = Math.round(sum / Math.max(1, channels));
    }
    return {
        sampleRate,
        channels: 1,
        bitsPerSample: 16,
        samples: mono,
    };
}
/**
 * Encode mono 16-bit PCM to mono 40 kbps MP3 using pure-JS @breezystack/lamejs
 * (zero native OS ffmpeg dependency required in Cloud Functions).
 */
async function encodeWavBufferToMonoMp3(wavBuffer, kbps = ttsConfig_1.AUDIO_BITRATE_KBPS) {
    const { Mp3Encoder } = await getLameModule();
    const { sampleRate, samples } = parseWavToMonoPcm(wavBuffer);
    const encoder = new Mp3Encoder(1, sampleRate, kbps);
    const frameSize = 1152;
    const mp3Chunks = [];
    for (let i = 0; i < samples.length; i += frameSize) {
        const chunk = samples.subarray(i, Math.min(i + frameSize, samples.length));
        const encoded = encoder.encodeBuffer(chunk);
        if (encoded.length > 0) {
            mp3Chunks.push(Buffer.from(encoded));
        }
    }
    const tail = encoder.flush();
    if (tail.length > 0) {
        mp3Chunks.push(Buffer.from(tail));
    }
    return Buffer.concat(mp3Chunks);
}
