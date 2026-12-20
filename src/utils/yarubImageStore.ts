/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Client-side IndexedDB store, WebP compression (max 1600px, quality 0.85 on Approve),
 * reactive React snapshot hook, queue/override persistence, single download,
 * and ZIP export/import (JSZip) for pack story illustrations.
 */

import { useEffect, useState } from 'react';
import JSZip from 'jszip';
import yarubBundledManifestJson from '../content/yarubBundledManifest.json';
import {
  YARUB_IMAGE_MODEL,
  YARUB_STORY_ID,
  YARUB_WEBP_MAX_SIDE,
  YARUB_WEBP_QUALITY,
  findChaptersForPromptId,
  findEntityForPromptId,
  isRecordApproved,
  resolveRecordStatus,
  type ImageStudioStatus,
  type YarubImageKind,
  type YarubImagePromptEntry,
  type YarubPackLike,
  type YarubStoredImageRecord,
} from './yarubImageRules';

const IDB_NAME = 'mustakshif-yarub-images-v1';
const IDB_VERSION = 1;
const IDB_STORE = 'images';
export const YARUB_IMAGES_UPDATED_EVENT = 'mustakshif:yarub-images-updated';

const QUEUE_STORAGE_KEY = 'mustakshif:image-studio-queue-v1';
const OVERRIDES_STORAGE_KEY = 'mustakshif:image-studio-overrides-v1';
const MODEL_STORAGE_KEY = 'mustakshif:image-studio-model-v1';
const DELETED_BUNDLED_STORAGE_KEY = 'mustakshif:image-studio-deleted-bundled-v1';
const BUNDLED_MANIFEST_URL = '/images/yarub/manifest.json';

function loadDeletedBundledIds(): Set<string> {
  if (typeof localStorage === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(DELETED_BUNDLED_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown[]) : [];
    return new Set(parsed.filter((x): x is string => typeof x === 'string'));
  } catch {
    return new Set();
  }
}

function saveDeletedBundledIds(ids: Set<string>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(DELETED_BUNDLED_STORAGE_KEY, JSON.stringify(Array.from(ids)));
  } catch {
    // ignore
  }
}

export interface ImageStudioQueueState {
  packId: string;
  pendingIds: string[];
  doneIds: string[];
  total: number;
  paused: boolean;
  quotaExhausted: boolean;
  quotaMessage?: string;
  model: string;
  updatedAt: string;
}

let memoryCache: Map<string, YarubStoredImageRecord> | null = null;
let loadPromise: Promise<Map<string, YarubStoredImageRecord>> | null = null;

function notifyYarubImagesUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(YARUB_IMAGES_UPDATED_EVENT));
  }
}

function openImagesDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this browser.'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open Image Studio DB.'));
  });
}

function normalizeLoadedRecord(row: YarubStoredImageRecord): YarubStoredImageRecord {
  const status = resolveRecordStatus(row);
  return {
    ...row,
    status,
    approved: status === 'approved',
  };
}

export async function loadAllYarubImages(): Promise<Map<string, YarubStoredImageRecord>> {
  if (memoryCache) return memoryCache;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    const map = new Map<string, YarubStoredImageRecord>();
    const deletedBundled = loadDeletedBundledIds();

    // 1. Hydrate pre-generated static bundled pack images first (approved static WebP assets)
    const hydrateBundledItems = (
      items?: Array<Partial<YarubStoredImageRecord> & { file?: string; url?: string }>
    ) => {
      for (const item of items || []) {
        if (!item?.id || deletedBundled.has(item.id)) continue;
        const srcUrl =
          item.url ||
          item.dataUrl ||
          (item.file ? `/images/yarub/${item.file}` : `/images/yarub/${item.id}.webp`);
        map.set(
          item.id,
          normalizeLoadedRecord({
            id: item.id,
            packId: item.packId || YARUB_STORY_ID,
            kind: (item.kind as YarubImageKind) || 'person',
            dataUrl: srcUrl,
            mimeType: item.mimeType || 'image/webp',
            width: typeof item.width === 'number' ? item.width : 896,
            height: typeof item.height === 'number' ? item.height : 1120,
            sizeBytes: typeof item.sizeBytes === 'number' ? item.sizeBytes : 0,
            hasPeopleFlag: Boolean(item.hasPeopleFlag),
            peopleNote: item.peopleNote,
            approved: item.approved ?? true,
            status: item.status ?? 'approved',
            model: item.model,
            refUsedId: item.refUsedId ?? null,
            source: item.source ?? 'generated',
            createdAt: item.createdAt || new Date().toISOString(),
          })
        );
      }
    };

    const staticManifest = yarubBundledManifestJson as {
      items?: Array<Partial<YarubStoredImageRecord> & { file?: string; url?: string }>;
    };
    hydrateBundledItems(staticManifest?.items);

    if (typeof fetch !== 'undefined' && typeof window !== 'undefined') {
      try {
        const resp = await fetch(BUNDLED_MANIFEST_URL, { cache: 'no-store' });
        const ct = resp.headers.get('content-type') || '';
        if (resp.ok && ct.includes('json')) {
          const manifest = (await resp.json()) as {
            items?: Array<Partial<YarubStoredImageRecord> & { file?: string; url?: string }>;
          };
          hydrateBundledItems(manifest.items);
        }
      } catch {
        // Non-fatal if static manifest fetch is unavailable
      }
    }

    // 2. Overlay any local IndexedDB edits/uploads/approvals/generations
    try {
      const db = await openImagesDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const store = tx.objectStore(IDB_STORE);
        const req = store.getAll();
        req.onsuccess = () => {
          const rows = (req.result || []) as YarubStoredImageRecord[];
          for (const row of rows) {
            if (row?.id && row?.dataUrl) {
              map.set(row.id, normalizeLoadedRecord(row));
            }
          }
          resolve();
        };
        req.onerror = () => reject(req.error);
      });
      db.close();
    } catch {
      // Non-fatal fallback to in-memory/bundled map
    }
    memoryCache = map;
    notifyYarubImagesUpdated();
    return map;
  })();

  try {
    return await loadPromise;
  } finally {
    loadPromise = null;
  }
}

const EMPTY_YARUB_IMAGE_MAP: ReadonlyMap<string, YarubStoredImageRecord> = new Map();

export function getYarubImagesSnapshotSync(): ReadonlyMap<string, YarubStoredImageRecord> {
  return memoryCache ?? EMPTY_YARUB_IMAGE_MAP;
}

export function getYarubImageSync(id?: string | null): YarubStoredImageRecord | null {
  if (!id || !memoryCache) return null;
  return memoryCache.get(id.trim()) ?? null;
}

export async function saveYarubImage(record: YarubStoredImageRecord): Promise<void> {
  const normalized = normalizeLoadedRecord(record);
  const deleted = loadDeletedBundledIds();
  if (deleted.delete(normalized.id)) {
    saveDeletedBundledIds(deleted);
  }
  const map = await loadAllYarubImages();
  map.set(normalized.id, normalized);
  try {
    const db = await openImagesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(normalized);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Keep in-memory copy alive even if IndexedDB quota is tight
  }
  notifyYarubImagesUpdated();
}

export async function deleteYarubImage(id: string): Promise<void> {
  const deleted = loadDeletedBundledIds();
  deleted.add(id);
  saveDeletedBundledIds(deleted);
  const map = await loadAllYarubImages();
  map.delete(id);
  try {
    const db = await openImagesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
  notifyYarubImagesUpdated();
}

export async function setYarubImageStatus(
  id: string,
  status: ImageStudioStatus
): Promise<YarubStoredImageRecord | null> {
  const map = await loadAllYarubImages();
  const existing = map.get(id);
  if (!existing) return null;
  const approved = status === 'approved';
  let nextData = {
    dataUrl: existing.dataUrl,
    mimeType: existing.mimeType,
    width: existing.width,
    height: existing.height,
    sizeBytes: existing.sizeBytes,
  };
  if (approved && typeof document !== 'undefined') {
    try {
      const compressed = await compressImageToWebp(
        existing.dataUrl,
        YARUB_WEBP_MAX_SIDE,
        YARUB_WEBP_QUALITY
      );
      nextData = compressed;
    } catch {
      // Keep existing image bytes if canvas re-compression is unavailable
    }
  }
  const updated: YarubStoredImageRecord = {
    ...existing,
    ...nextData,
    status,
    approved,
  };
  await saveYarubImage(updated);
  return updated;
}

export async function setYarubImageApproved(
  id: string,
  approved: boolean
): Promise<YarubStoredImageRecord | null> {
  return setYarubImageStatus(id, approved ? 'approved' : 'generated');
}

export function subscribeYarubImages(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => listener();
  window.addEventListener(YARUB_IMAGES_UPDATED_EVENT, handler);
  return () => window.removeEventListener(YARUB_IMAGES_UPDATED_EVENT, handler);
}

/**
 * React hook returning a live snapshot of all stored pack images.
 * Automatically hydrates from IndexedDB on first mount and updates across screens.
 */
export function useYarubImagesSnapshot(): {
  images: ReadonlyMap<string, YarubStoredImageRecord>;
  version: number;
  loaded: boolean;
} {
  const [version, setVersion] = useState(0);
  const [loaded, setLoaded] = useState(Boolean(memoryCache));

  useEffect(() => {
    let cancelled = false;
    const unsub = subscribeYarubImages(() => {
      if (!cancelled) {
        setVersion((v) => v + 1);
        setLoaded(true);
      }
    });
    if (!memoryCache) {
      void loadAllYarubImages();
    }
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  return {
    images: memoryCache ?? EMPTY_YARUB_IMAGE_MAP,
    version,
    loaded,
  };
}

// ---------- Persistent Queue, Prompt Overrides, and Model Preference ----------

export function loadImageStudioQueueState(): ImageStudioQueueState | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ImageStudioQueueState>;
    if (!parsed || typeof parsed.packId !== 'string' || !Array.isArray(parsed.pendingIds)) {
      return null;
    }
    return {
      packId: parsed.packId,
      pendingIds: parsed.pendingIds.filter((x): x is string => typeof x === 'string'),
      doneIds: Array.isArray(parsed.doneIds)
        ? parsed.doneIds.filter((x): x is string => typeof x === 'string')
        : [],
      total: typeof parsed.total === 'number' ? parsed.total : parsed.pendingIds.length,
      paused: Boolean(parsed.paused),
      quotaExhausted: Boolean(parsed.quotaExhausted),
      quotaMessage: typeof parsed.quotaMessage === 'string' ? parsed.quotaMessage : undefined,
      model: typeof parsed.model === 'string' && parsed.model ? parsed.model : YARUB_IMAGE_MODEL,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveImageStudioQueueState(state: ImageStudioQueueState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function clearImageStudioQueueState(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(QUEUE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function loadImageStudioPromptOverrides(): Record<string, string> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed || {})) {
      if (typeof v === 'string' && v.trim()) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveImageStudioPromptOverrides(overrides: Record<string, string>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(OVERRIDES_STORAGE_KEY, JSON.stringify(overrides));
  } catch {
    // ignore
  }
}

export function loadImageStudioModel(): string {
  if (typeof localStorage === 'undefined') return YARUB_IMAGE_MODEL;
  try {
    const v = localStorage.getItem(MODEL_STORAGE_KEY);
    return v && v.trim() ? v.trim() : YARUB_IMAGE_MODEL;
  } catch {
    return YARUB_IMAGE_MODEL;
  }
}

export function saveImageStudioModel(model: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(MODEL_STORAGE_KEY, model.trim() || YARUB_IMAGE_MODEL);
  } catch {
    // ignore
  }
}

// ---------- Image Encoding & Download Helpers ----------

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

async function loadImageElementFromDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image.'));
    img.src = dataUrl;
  });
}

async function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Failed to read image blob.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Compresses any uploaded or generated image into WebP with long side <= 1600px and quality 0.85.
 */
export async function compressImageToWebp(
  source: Blob | File | string,
  maxSide: number = YARUB_WEBP_MAX_SIDE,
  quality: number = YARUB_WEBP_QUALITY
): Promise<{
  dataUrl: string;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
}> {
  const rawDataUrl = typeof source === 'string' ? source : await readBlobAsDataUrl(source);
  const img = await loadImageElementFromDataUrl(rawDataUrl);
  const srcW = img.naturalWidth || img.width || 1;
  const srcH = img.naturalHeight || img.height || 1;
  const longest = Math.max(srcW, srcH);
  const scale = longest > maxSide ? maxSide / longest : 1;
  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable.');
  }
  ctx.drawImage(img, 0, 0, width, height);

  let dataUrl = canvas.toDataURL('image/webp', quality);
  let mimeType = 'image/webp';
  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = canvas.toDataURL('image/jpeg', quality);
    mimeType = 'image/jpeg';
  }

  return {
    dataUrl,
    mimeType,
    width,
    height,
    sizeBytes: estimateDataUrlBytes(dataUrl),
  };
}

export function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function downloadSingleYarubImage(record: YarubStoredImageRecord): void {
  const ext = record.mimeType === 'image/jpeg' ? 'jpg' : 'webp';
  const a = document.createElement('a');
  a.href = record.dataUrl;
  a.download = `${record.id}.${ext}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

interface ZipManifestItem {
  id: string;
  packId?: string;
  kind: YarubImageKind;
  width: number;
  height: number;
  sizeBytes: number;
  approved: boolean;
  status: ImageStudioStatus;
  hasPeopleFlag: boolean;
  peopleNote?: string;
  model?: string;
  seed?: number;
  promptOverride?: string;
  refUsedId?: string | null;
  entityId?: string | null;
  chapterIds?: string[];
  source: 'generated' | 'uploaded';
  createdAt: string;
  file: string;
}

export interface ExportZipOptions {
  pack?: YarubPackLike | null;
  approvedOnly?: boolean;
  filename?: string;
}

async function recordBytesForZip(dataUrlOrUrl: string): Promise<Uint8Array> {
  if (dataUrlOrUrl.startsWith('data:')) {
    return dataUrlToUint8Array(dataUrlOrUrl);
  }
  const resp = await fetch(dataUrlOrUrl);
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return new Uint8Array(await resp.arrayBuffer());
}

export async function exportYarubImagesAsZip(
  recordsMap?: ReadonlyMap<string, YarubStoredImageRecord>,
  filenameOrOptions: string | ExportZipOptions = 'yarub-ibn-qahtan-images.zip'
): Promise<number> {
  const options: ExportZipOptions =
    typeof filenameOrOptions === 'string'
      ? { filename: filenameOrOptions, approvedOnly: false }
      : filenameOrOptions;
  const pack = options.pack ?? null;
  const approvedOnly = Boolean(options.approvedOnly);
  const packId = pack?.id || YARUB_STORY_ID;
  const filename = options.filename || `${packId}-approved-images.zip`;

  const map = recordsMap ?? (await loadAllYarubImages());
  const selected: YarubStoredImageRecord[] = [];
  for (const rec of map.values()) {
    if (approvedOnly && !isRecordApproved(rec)) continue;
    selected.push(rec);
  }
  if (selected.length === 0) return 0;

  const zip = new JSZip();
  const manifest: ZipManifestItem[] = [];

  for (const rec of selected) {
    const ext = rec.mimeType === 'image/jpeg' ? 'jpg' : 'webp';
    const fileName = `${rec.id}.${ext}`;
    const bytes = await recordBytesForZip(rec.dataUrl);
    zip.file(fileName, bytes);
    const entity = pack ? findEntityForPromptId(pack.entities, rec.id) : null;
    const chapters = pack ? findChaptersForPromptId(pack.chapters, rec.id) : [];
    manifest.push({
      id: rec.id,
      packId: rec.packId || packId,
      kind: rec.kind,
      width: rec.width,
      height: rec.height,
      sizeBytes: rec.sizeBytes,
      approved: isRecordApproved(rec),
      status: resolveRecordStatus(rec),
      hasPeopleFlag: rec.hasPeopleFlag,
      peopleNote: rec.peopleNote,
      model: rec.model,
      seed: rec.seed,
      promptOverride: rec.promptOverride,
      refUsedId: rec.refUsedId,
      entityId: entity?.id ?? null,
      chapterIds: chapters.map((c) => c.id),
      source: rec.source,
      createdAt: rec.createdAt,
      file: fileName,
    });
  }

  zip.file(
    'manifest.json',
    JSON.stringify(
      {
        storyId: packId,
        approvedOnly,
        exportedAt: new Date().toISOString(),
        count: manifest.length,
        items: manifest,
      },
      null,
      2
    )
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  return manifest.length;
}

export async function importYarubImagesFromZip(
  file: File,
  promptMap: ReadonlyMap<string, YarubImagePromptEntry>,
  packId: string = YARUB_STORY_ID
): Promise<{ imported: number; orphans: number; skipped: number; overridesRestored: number }> {
  const zip = await JSZip.loadAsync(file);
  const manifestById = new Map<string, Partial<ZipManifestItem>>();

  const manifestEntry = zip.file('manifest.json');
  if (manifestEntry) {
    try {
      const text = await manifestEntry.async('string');
      const parsed = JSON.parse(text) as { items?: ZipManifestItem[] };
      for (const item of parsed.items || []) {
        if (item?.id) manifestById.set(item.id, item);
      }
    } catch {
      // Ignore malformed manifest
    }
  }

  let imported = 0;
  let orphans = 0;
  let skipped = 0;
  let overridesRestored = 0;
  const overrides = loadImageStudioPromptOverrides();

  const entries = Object.values(zip.files).filter(
    (entry) =>
      !entry.dir && /\.(webp|png|jpe?g)$/i.test(entry.name) && !entry.name.startsWith('__MACOSX/')
  );

  for (const entry of entries) {
    const base = entry.name.split('/').pop() || '';
    const id = base.replace(/\.(webp|png|jpe?g)$/i, '').trim();
    if (!id) {
      skipped++;
      continue;
    }

    try {
      const blob = await entry.async('blob');
      const compressed = await compressImageToWebp(blob, YARUB_WEBP_MAX_SIDE, YARUB_WEBP_QUALITY);
      const prompt = promptMap.get(id);
      const meta = manifestById.get(id);
      if (!prompt) orphans++;

      const status: ImageStudioStatus =
        meta?.status ?? (meta?.approved ? 'approved' : 'generated');

      const rec: YarubStoredImageRecord = {
        id,
        packId: meta?.packId || packId,
        kind: prompt?.kind ?? meta?.kind ?? 'person',
        dataUrl: compressed.dataUrl,
        mimeType: compressed.mimeType,
        width: compressed.width,
        height: compressed.height,
        sizeBytes: compressed.sizeBytes,
        hasPeopleFlag: Boolean(meta?.hasPeopleFlag),
        peopleNote: meta?.peopleNote,
        approved: status === 'approved',
        status,
        model: meta?.model,
        seed: typeof meta?.seed === 'number' ? meta.seed : undefined,
        promptOverride: typeof meta?.promptOverride === 'string' ? meta.promptOverride : undefined,
        refUsedId: meta?.refUsedId ?? null,
        source: meta?.source ?? 'uploaded',
        createdAt: meta?.createdAt ?? new Date().toISOString(),
      };
      await saveYarubImage(rec);
      if (rec.promptOverride) {
        overrides[`${rec.packId || packId}:${id}`] = rec.promptOverride;
        overridesRestored++;
      }
      imported++;
    } catch {
      skipped++;
    }
  }

  if (overridesRestored > 0) {
    saveImageStudioPromptOverrides(overrides);
  }

  return { imported, orphans, skipped, overridesRestored };
}
