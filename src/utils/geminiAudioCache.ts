/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * IndexedDB persistent audio cache for Gemini TTS WAV clips & merged whole-chapter WAV files.
 */

export interface CachedAudioSegment {
  chunkIndex: number;
  startSeconds: number;
  endSeconds: number;
  audioDurationSeconds: number;
}

export interface CachedGeminiClipRecord {
  key: string;
  wavBuffer: ArrayBuffer;
  mimeType: 'audio/wav';
  lang: string;
  voiceName: string;
  model: string;
  sizeBytes: number;
  createdAt: number;
  segments?: CachedAudioSegment[];
}

export interface CachedGeminiClipWithMeta {
  wavBytes: Uint8Array;
  segments?: CachedAudioSegment[];
}

export interface GeminiAudioCacheAdapter {
  get: (key: string) => Promise<Uint8Array | null>;
  getWithMeta?: (key: string) => Promise<CachedGeminiClipWithMeta | null>;
  set: (
    key: string,
    wavBytes: Uint8Array,
    meta: { lang: string; voiceName: string; model: string; segments?: CachedAudioSegment[] }
  ) => Promise<void>;
  clear: () => Promise<void>;
  count: () => Promise<number>;
}

const DB_NAME = 'mustakshif_gemini_tts_v1';
const DB_VERSION = 1;
const STORE_NAME = 'clips';
const MAX_CACHED_CLIPS = 300;

const memoryClipMap = new Map<string, CachedGeminiClipWithMeta>();

function openClipsDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
          store.createIndex('createdAt', 'createdAt', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function pruneOldClipsIfNeeded(db: IDBDatabase): Promise<void> {
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const countReq = store.count();
    await new Promise<void>((resolve) => {
      countReq.onsuccess = () => {
        const total = countReq.result || 0;
        if (total <= MAX_CACHED_CLIPS) {
          resolve();
          return;
        }
        const toDelete = total - MAX_CACHED_CLIPS;
        let deleted = 0;
        const idx = store.index('createdAt');
        const cursorReq = idx.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (cursor && deleted < toDelete) {
            cursor.delete();
            deleted += 1;
            cursor.continue();
          } else {
            resolve();
          }
        };
        cursorReq.onerror = () => resolve();
      };
      countReq.onerror = () => resolve();
    });
  } catch {
    // ignore pruning errors
  }
}

export async function getGeminiCachedClipWithMeta(
  key: string
): Promise<CachedGeminiClipWithMeta | null> {
  if (!key) return null;
  const mem = memoryClipMap.get(key);
  if (mem) return mem;

  const db = await openClipsDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const rec = req.result as CachedGeminiClipRecord | undefined;
        if (rec && rec.wavBuffer) {
          const entry: CachedGeminiClipWithMeta = {
            wavBytes: new Uint8Array(rec.wavBuffer),
            segments: Array.isArray(rec.segments) ? rec.segments : undefined,
          };
          memoryClipMap.set(key, entry);
          resolve(entry);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getGeminiCachedClip(key: string): Promise<Uint8Array | null> {
  const hit = await getGeminiCachedClipWithMeta(key);
  return hit ? hit.wavBytes : null;
}

export async function putGeminiCachedClip(
  key: string,
  wavBytes: Uint8Array,
  meta: { lang: string; voiceName: string; model: string; segments?: CachedAudioSegment[] }
): Promise<void> {
  if (!key || !wavBytes || wavBytes.byteLength === 0) return;
  const copy = new Uint8Array(wavBytes.byteLength);
  copy.set(wavBytes);
  memoryClipMap.set(key, {
    wavBytes: copy,
    segments: meta.segments ? [...meta.segments] : undefined,
  });

  const db = await openClipsDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record: CachedGeminiClipRecord = {
        key,
        wavBuffer: copy.buffer,
        mimeType: 'audio/wav',
        lang: meta.lang,
        voiceName: meta.voiceName,
        model: meta.model,
        sizeBytes: copy.byteLength,
        createdAt: Date.now(),
        segments: meta.segments ? [...meta.segments] : undefined,
      };
      store.put(record);
      tx.oncomplete = () => {
        void pruneOldClipsIfNeeded(db).finally(() => resolve());
      };
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getGeminiCachedClipCount(): Promise<number> {
  const db = await openClipsDb();
  if (!db) return memoryClipMap.size;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).count();
      req.onsuccess = () => resolve(typeof req.result === 'number' ? req.result : memoryClipMap.size);
      req.onerror = () => resolve(memoryClipMap.size);
    } catch {
      resolve(memoryClipMap.size);
    }
  });
}

export async function clearGeminiAudioCache(): Promise<void> {
  memoryClipMap.clear();
  const db = await openClipsDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export const browserGeminiAudioCache: GeminiAudioCacheAdapter = {
  get: getGeminiCachedClip,
  getWithMeta: getGeminiCachedClipWithMeta,
  set: putGeminiCachedClip,
  clear: clearGeminiAudioCache,
  count: getGeminiCachedClipCount,
};
