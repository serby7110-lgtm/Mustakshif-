/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Offline Chapter Audio Cache Manager using the browser Cache API.
 * Stores all MP3 paragraph files for a chapter + voice in `mustakshif-offline-audio-v1`,
 * computes exact stored size (KB/MB), resolves cached audio responses offline,
 * and supports one-tap chapter deletion.
 */

import type { AppLang } from '../i18n';
import type { NeuralVoiceGender } from '../content/ttsConfig';
import { formatByteSize } from './neuralAudioUtils';

export const OFFLINE_AUDIO_CACHE_NAME = 'mustakshif-offline-audio-v1';
const OFFLINE_AUDIO_INDEX_KEY = 'mustakshif:offline-audio-index:v1';
export const OFFLINE_AUDIO_CHANGED_EVENT = 'mustakshif:offline-audio-changed';

export interface OfflineChapterAudioRecord {
  key: string;
  storyId: string;
  chapterId: string;
  lang: AppLang;
  voice: NeuralVoiceGender;
  urls: string[];
  byteSize: number;
  downloadedAt: string;
}

const memoryIndex = new Map<string, OfflineChapterAudioRecord>();

export function buildOfflineChapterKey(
  storyId: string,
  chapterId: string,
  lang: AppLang,
  voice: NeuralVoiceGender
): string {
  return `${storyId}::${chapterId}::${lang}::${voice}`;
}

export function isOfflineCacheSupported(): boolean {
  return typeof window !== 'undefined' && 'caches' in window;
}

function readIndex(): Record<string, OfflineChapterAudioRecord> {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(OFFLINE_AUDIO_INDEX_KEY);
      if (raw) {
        return JSON.parse(raw) as Record<string, OfflineChapterAudioRecord>;
      }
    }
  } catch {
    // Fallback to in-memory map
  }
  const out: Record<string, OfflineChapterAudioRecord> = {};
  for (const [k, v] of memoryIndex.entries()) {
    out[k] = v;
  }
  return out;
}

function writeIndex(index: Record<string, OfflineChapterAudioRecord>): void {
  memoryIndex.clear();
  for (const [k, v] of Object.entries(index)) {
    memoryIndex.set(k, v);
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(OFFLINE_AUDIO_INDEX_KEY, JSON.stringify(index));
    }
  } catch {
    // Ignore storage quota errors
  }
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(OFFLINE_AUDIO_CHANGED_EVENT));
    }
  } catch {
    // noop
  }
}

export function getOfflineChapterRecord(
  storyId: string,
  chapterId: string,
  lang: AppLang,
  voice: NeuralVoiceGender
): OfflineChapterAudioRecord | null {
  const key = buildOfflineChapterKey(storyId, chapterId, lang, voice);
  const index = readIndex();
  return index[key] ?? null;
}

export function formatOfflineChapterSize(record: OfflineChapterAudioRecord | null): string {
  if (!record || record.byteSize <= 0) return '';
  return formatByteSize(record.byteSize);
}

export async function downloadChapterAudioForOffline(params: {
  storyId: string;
  chapterId: string;
  lang: AppLang;
  voice: NeuralVoiceGender;
  urls: string[];
  onProgress?: (completed: number, total: number) => void;
  cacheStorage?: CacheStorage;
  fetcher?: typeof fetch;
}): Promise<OfflineChapterAudioRecord> {
  const {
    storyId,
    chapterId,
    lang,
    voice,
    urls,
    onProgress,
    cacheStorage = typeof window !== 'undefined' ? window.caches : undefined,
    fetcher = typeof fetch !== 'undefined' ? fetch : undefined,
  } = params;

  if (!cacheStorage || !fetcher || urls.length === 0) {
    throw new Error('Offline audio cache is unavailable or chapter has no tracks');
  }

  const cache = await cacheStorage.open(OFFLINE_AUDIO_CACHE_NAME);
  let totalBytes = 0;

  for (let i = 0; i < urls.length; i++) {
    const url = urls[i];
    const response = await fetcher(url);
    if (!response.ok) {
      throw new Error(`Failed to cache track ${i + 1} (${response.status})`);
    }
    const cloneForSize = response.clone();
    const buf = await cloneForSize.arrayBuffer();
    totalBytes += buf.byteLength;
    await cache.put(url, response);
    onProgress?.(i + 1, urls.length);
  }

  const key = buildOfflineChapterKey(storyId, chapterId, lang, voice);
  const record: OfflineChapterAudioRecord = {
    key,
    storyId,
    chapterId,
    lang,
    voice,
    urls: [...urls],
    byteSize: totalBytes,
    downloadedAt: new Date().toISOString(),
  };

  const index = readIndex();
  index[key] = record;
  writeIndex(index);
  return record;
}

export async function deleteOfflineChapterAudio(params: {
  storyId: string;
  chapterId: string;
  lang: AppLang;
  voice: NeuralVoiceGender;
  cacheStorage?: CacheStorage;
}): Promise<void> {
  const {
    storyId,
    chapterId,
    lang,
    voice,
    cacheStorage = typeof window !== 'undefined' ? window.caches : undefined,
  } = params;

  const key = buildOfflineChapterKey(storyId, chapterId, lang, voice);
  const index = readIndex();
  const record = index[key];

  if (cacheStorage && record?.urls?.length) {
    try {
      const cache = await cacheStorage.open(OFFLINE_AUDIO_CACHE_NAME);
      await Promise.all(record.urls.map((url) => cache.delete(url)));
    } catch {
      // Best-effort cleanup
    }
  }

  delete index[key];
  writeIndex(index);
}

export async function matchCachedAudioResponse(
  url: string,
  cacheStorage: CacheStorage | undefined = typeof window !== 'undefined' ? window.caches : undefined
): Promise<Response | null> {
  if (!cacheStorage || !url) return null;
  try {
    const cache = await cacheStorage.open(OFFLINE_AUDIO_CACHE_NAME);
    const matched = await cache.match(url);
    return matched ?? null;
  } catch {
    return null;
  }
}
