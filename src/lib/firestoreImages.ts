/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Firestore-backed cloud images system matching firestore.rules & firebase-blueprint.json:
 * - `/images/{imageId}`      : full-size WebP (<= 1200px, <= 900KB, <= 1.3M base64 chars)
 * - `/imageThumbs/{imageId}` : thumbnail WebP (<= 320px, <= 200KB, <= 275k base64 chars)
 * - `/imageIndex/catalog`    : single compact version catalog (<= 500 entries)
 *
 * Quota & offline strategy:
 * - Single-read catalog check cached in memory + localStorage (5 min TTL)
 * - Zero per-image Firestore reads for IDs absent from the catalog
 * - Cached WebP data URLs persisted locally in IndexedDB keyed by imageId + version
 * - Strictly blocks entities flagged `prophet: true` or `faceAllowed: false`
 */

import { deleteDoc, doc, getDoc, setDoc, type Firestore } from '@firebase/firestore';
import {
  OperationType,
  getFirebaseDb,
  handleFirestoreError,
  isFirebaseConfigured,
} from './firebase';

export const FIRESTORE_IMAGE_MAX_SIDE = 1200;
export const FIRESTORE_IMAGE_MAX_BYTES = 921_600; // strictly < 900 KB
export const FIRESTORE_IMAGE_MAX_BASE64 = 950_000;

export const FIRESTORE_THUMB_MAX_SIDE = 320;
export const FIRESTORE_THUMB_MAX_BYTES = 204_800; // strictly < 200 KB
export const FIRESTORE_THUMB_MAX_BASE64 = 273_068;

export const FIRESTORE_INDEX_MAX_ENTRIES = 500;
export const FIRESTORE_INDEX_CACHE_TTL_MS = 5 * 60 * 1000;

const INDEX_CACHE_KEY = 'mustakshif_fs_image_index_v1';
const IDB_NAME = 'mustakshif_cloud_images_v1';
const IDB_VERSION = 1;
const IDB_STORE_FULL = 'full';
const IDB_STORE_THUMB = 'thumb';

export const CLOUD_IMAGES_UPDATED_EVENT = 'mustakshif:cloud-images-updated';

export type CloudImageMime = 'image/webp' | 'image/png';

export interface CloudImageDocPayload {
  dataBase64: string;
  mime: CloudImageMime;
  width: number;
  height: number;
  size: number;
  version: number;
  updatedAt: string;
  entityId?: string;
  chapterIds?: string[];
}

export interface CloudImageIndexEntry {
  version: number;
  size: number;
  thumbSize: number;
  width: number;
  height: number;
  thumbWidth: number;
  thumbHeight: number;
  updatedAt: string;
  entityId?: string;
}

export interface CloudImageIndexDoc {
  version: number;
  updatedAt: string;
  entries: Record<string, CloudImageIndexEntry>;
}

export interface CloudImagePairAudit {
  totalPromptIds: number;
  foundIds: string[];
  missingIds: string[];
  indexVersion: number | null;
  totalCatalogEntries: number;
  error?: string;
}

export interface CloudImageUploadResult {
  imageId: string;
  version: number;
  width: number;
  height: number;
  sizeBytes: number;
  thumbWidth: number;
  thumbHeight: number;
  thumbSizeBytes: number;
  thumbDataUrl: string;
  fullDataUrl: string;
}

export interface EncodedWebpAsset {
  dataBase64: string;
  dataUrl: string;
  mime: 'image/webp';
  width: number;
  height: number;
  sizeBytes: number;
}

// --- Pure helpers (unit-testable in Node) ---

export function sanitizeCloudImageId(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned.slice(0, 128);
}

export function isEntityEligibleForCloudImage(
  entity?: { prophet?: boolean; faceAllowed?: boolean } | null
): boolean {
  if (!entity) return true;
  if (entity.prophet === true || entity.faceAllowed === false) return false;
  return true;
}

export function stripDataUrlPrefix(input: string): string {
  const idx = input.indexOf(',');
  return idx >= 0 ? input.slice(idx + 1).trim() : input.trim();
}

export function toWebpDataUrl(dataBase64: string): string {
  const clean = stripDataUrlPrefix(dataBase64);
  return `data:image/webp;base64,${clean}`;
}

export function estimateBase64ByteSize(base64: string): number {
  const clean = stripDataUrlPrefix(base64).replace(/\s+/g, '');
  if (!clean) return 0;
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

export function buildCloudImageDoc(
  input: {
    dataBase64: string;
    mime?: CloudImageMime;
    width: number;
    height: number;
    size: number;
    version: number;
    updatedAt?: string;
    entityId?: string | null;
    chapterIds?: string[];
  },
  kind: 'full' | 'thumb'
): CloudImageDocPayload {
  const maxSide = kind === 'thumb' ? FIRESTORE_THUMB_MAX_SIDE : FIRESTORE_IMAGE_MAX_SIDE;
  const maxBytes = kind === 'thumb' ? FIRESTORE_THUMB_MAX_BYTES : FIRESTORE_IMAGE_MAX_BYTES;
  const maxBase64 = kind === 'thumb' ? FIRESTORE_THUMB_MAX_BASE64 : FIRESTORE_IMAGE_MAX_BASE64;

  const mime: CloudImageMime = input.mime ?? 'image/webp';
  if (mime !== 'image/webp' && mime !== 'image/png') {
    throw new Error(`Cloud ${kind} mime (${String(mime)}) must be image/webp or image/png.`);
  }

  const dataBase64 = stripDataUrlPrefix(input.dataBase64);
  if (dataBase64.length < 16) {
    throw new Error(`Cloud ${kind} image payload is too short.`);
  }
  if (dataBase64.length > maxBase64) {
    throw new Error(
      `Cloud ${kind} base64 length (${dataBase64.length}) exceeds limit (${maxBase64}).`
    );
  }

  const width = Math.round(input.width);
  const height = Math.round(input.height);
  if (!Number.isFinite(width) || width < 1 || width > maxSide) {
    throw new Error(`Cloud ${kind} width (${width}) must be between 1 and ${maxSide}.`);
  }
  if (!Number.isFinite(height) || height < 1 || height > maxSide) {
    throw new Error(`Cloud ${kind} height (${height}) must be between 1 and ${maxSide}.`);
  }

  const size = Math.round(input.size);
  if (!Number.isFinite(size) || size < 1 || size >= maxBytes) {
    throw new Error(
      `Cloud ${kind} byte size (${size}) must be under ${maxBytes} bytes.`
    );
  }

  const version = Math.max(1, Math.round(input.version));
  const updatedAt = (input.updatedAt?.trim() || new Date().toISOString()).slice(0, 64);

  const payload: CloudImageDocPayload = {
    dataBase64,
    mime,
    width,
    height,
    size,
    version,
    updatedAt,
  };

  if (typeof input.entityId === 'string' && input.entityId.trim().length > 0) {
    payload.entityId = input.entityId.trim().slice(0, 128);
  }

  if (Array.isArray(input.chapterIds) && input.chapterIds.length > 0) {
    const cleanChapters = input.chapterIds
      .map((c) => (typeof c === 'string' ? c.trim().slice(0, 64) : ''))
      .filter(Boolean)
      .slice(0, 100);
    if (cleanChapters.length > 0) {
      payload.chapterIds = cleanChapters;
    }
  }

  return payload;
}

export function buildUpdatedImageIndexDoc(
  current: CloudImageIndexDoc | null,
  imageId: string,
  entry: CloudImageIndexEntry
): CloudImageIndexDoc {
  const cleanId = sanitizeCloudImageId(imageId);
  if (!cleanId) throw new Error('Invalid imageId for catalog index.');

  const nextEntries: Record<string, CloudImageIndexEntry> = {
    ...(current?.entries ?? {}),
    [cleanId]: entry,
  };

  if (Object.keys(nextEntries).length > FIRESTORE_INDEX_MAX_ENTRIES) {
    throw new Error(`Image index cannot exceed ${FIRESTORE_INDEX_MAX_ENTRIES} entries.`);
  }

  const nextVersion = Math.max(1, (current?.version ?? 0) + 1);
  return {
    version: nextVersion,
    updatedAt: entry.updatedAt.slice(0, 64),
    entries: nextEntries,
  };
}

export function removeFromImageIndexDoc(
  current: CloudImageIndexDoc | null,
  imageId: string
): CloudImageIndexDoc {
  const cleanId = sanitizeCloudImageId(imageId);
  const nextEntries: Record<string, CloudImageIndexEntry> = {
    ...(current?.entries ?? {}),
  };
  delete nextEntries[cleanId];
  return {
    version: Math.max(1, (current?.version ?? 0) + 1),
    updatedAt: new Date().toISOString(),
    entries: nextEntries,
  };
}

export function diffMissingCloudImageIds(
  expectedIds: string[],
  indexDoc: CloudImageIndexDoc | null
): CloudImagePairAudit {
  const entries = indexDoc?.entries ?? {};
  const foundIds: string[] = [];
  const missingIds: string[] = [];
  for (const id of expectedIds) {
    const clean = sanitizeCloudImageId(id);
    if (clean && entries[clean]) {
      foundIds.push(clean);
    } else if (clean) {
      missingIds.push(clean);
    }
  }
  return {
    totalPromptIds: expectedIds.length,
    foundIds,
    missingIds,
    indexVersion: indexDoc?.version ?? null,
    totalCatalogEntries: Object.keys(entries).length,
  };
}

// --- Client-side memory & IndexedDB cache ---

interface CachedImageRecord {
  id: string;
  version: number;
  dataUrl: string;
}

const memoryThumbCache = new Map<string, CachedImageRecord>();
const memoryFullCache = new Map<string, CachedImageRecord>();
const inflightThumbs = new Map<string, Promise<string | null>>();
const inflightFull = new Map<string, Promise<string | null>>();

let cachedIndex: CloudImageIndexDoc | null = null;
let cachedIndexFetchedAt = 0;
let inflightIndexFetch: Promise<CloudImageIndexDoc | null> | null = null;
let indexHydrated = false;
let idbPromise: Promise<IDBDatabase | null> | null = null;

function notifyCloudImagesUpdated(imageId?: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(CLOUD_IMAGES_UPDATED_EVENT, { detail: { imageId: imageId ?? null } })
  );
}

export function subscribeCloudImagesUpdated(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => listener();
  window.addEventListener(CLOUD_IMAGES_UPDATED_EVENT, handler);
  return () => window.removeEventListener(CLOUD_IMAGES_UPDATED_EVENT, handler);
}

function hydrateIndexFromStorage(): void {
  if (indexHydrated || typeof window === 'undefined') return;
  indexHydrated = true;
  try {
    const raw = window.localStorage.getItem(INDEX_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { fetchedAt?: number; doc?: CloudImageIndexDoc };
    if (parsed?.doc && typeof parsed.doc === 'object' && parsed.doc.entries) {
      cachedIndex = parsed.doc;
      cachedIndexFetchedAt = typeof parsed.fetchedAt === 'number' ? parsed.fetchedAt : 0;
    }
  } catch {
    // Ignore corrupt cache
  }
}

function persistIndexToStorage(docData: CloudImageIndexDoc | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!docData) {
      window.localStorage.removeItem(INDEX_CACHE_KEY);
      return;
    }
    window.localStorage.setItem(
      INDEX_CACHE_KEY,
      JSON.stringify({ fetchedAt: cachedIndexFetchedAt, doc: docData })
    );
  } catch {
    // Ignore quota errors
  }
}

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (idbPromise) return idbPromise;

  idbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE_FULL)) {
          db.createObjectStore(IDB_STORE_FULL, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(IDB_STORE_THUMB)) {
          db.createObjectStore(IDB_STORE_THUMB, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return idbPromise;
}

async function idbGet(
  storeName: typeof IDB_STORE_FULL | typeof IDB_STORE_THUMB,
  id: string
): Promise<CachedImageRecord | null> {
  const db = await openCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(id);
      req.onsuccess = () => resolve((req.result as CachedImageRecord) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPut(
  storeName: typeof IDB_STORE_FULL | typeof IDB_STORE_THUMB,
  record: CachedImageRecord
): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbDelete(
  storeName: typeof IDB_STORE_FULL | typeof IDB_STORE_THUMB,
  id: string
): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

// --- Catalog index & lookup ---

export async function fetchCloudImageIndex(
  forceRefresh = false,
  db: Firestore = getFirebaseDb()
): Promise<CloudImageIndexDoc | null> {
  if (!isFirebaseConfigured()) return null;
  hydrateIndexFromStorage();

  const fresh =
    !forceRefresh &&
    cachedIndex !== null &&
    Date.now() - cachedIndexFetchedAt < FIRESTORE_INDEX_CACHE_TTL_MS;
  if (fresh) return cachedIndex;

  if (inflightIndexFetch && !forceRefresh) return inflightIndexFetch;

  const task = (async () => {
    const path = 'imageIndex/catalog';
    try {
      const snap = await getDoc(doc(db, 'imageIndex', 'catalog'));
      cachedIndexFetchedAt = Date.now();
      if (!snap.exists()) {
        cachedIndex = null;
        persistIndexToStorage(null);
        return null;
      }
      const data = snap.data() as CloudImageIndexDoc;
      if (!data || typeof data.entries !== 'object') {
        cachedIndex = null;
        persistIndexToStorage(null);
        return null;
      }
      cachedIndex = data;
      persistIndexToStorage(data);
      notifyCloudImagesUpdated();
      return data;
    } catch (err) {
      // Soft fallback to cached index when offline; rethrow non-offline unexpected errors only on audit
      if (cachedIndex) return cachedIndex;
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch {
        return null;
      }
      return null;
    } finally {
      inflightIndexFetch = null;
    }
  })();

  inflightIndexFetch = task;
  return task;
}

export function getCachedCloudThumbUrl(imageId?: string | null): string {
  if (!imageId) return '';
  const cleanId = sanitizeCloudImageId(imageId);
  return memoryThumbCache.get(cleanId)?.dataUrl ?? '';
}

export function getCachedCloudFullUrl(imageId?: string | null): string {
  if (!imageId) return '';
  const cleanId = sanitizeCloudImageId(imageId);
  return memoryFullCache.get(cleanId)?.dataUrl ?? '';
}

export function isImageInCachedCatalog(imageId?: string | null): boolean {
  if (!imageId) return false;
  hydrateIndexFromStorage();
  const cleanId = sanitizeCloudImageId(imageId);
  return Boolean(cachedIndex?.entries?.[cleanId]);
}

async function resolveCloudImageVariant(
  imageId: string,
  variant: 'thumb' | 'full',
  db: Firestore = getFirebaseDb()
): Promise<string | null> {
  const cleanId = sanitizeCloudImageId(imageId);
  if (!cleanId || !isFirebaseConfigured()) return null;

  const memCache = variant === 'thumb' ? memoryThumbCache : memoryFullCache;
  const inflightMap = variant === 'thumb' ? inflightThumbs : inflightFull;
  const storeName = variant === 'thumb' ? IDB_STORE_THUMB : IDB_STORE_FULL;
  const collectionName = variant === 'thumb' ? 'imageThumbs' : 'images';

  const indexDoc = await fetchCloudImageIndex(false, db);
  const meta = indexDoc?.entries?.[cleanId];
  const expectedVersion = meta?.version ?? 0;

  // Serve from memory if version matches (or no catalog yet, still check cache)
  const memHit = memCache.get(cleanId);
  if (memHit && (expectedVersion === 0 || memHit.version === expectedVersion)) {
    return memHit.dataUrl;
  }

  // Serve from IndexedDB if version matches
  const idbHit = await idbGet(storeName, cleanId);
  if (idbHit && idbHit.dataUrl && (expectedVersion === 0 || idbHit.version === expectedVersion)) {
    memCache.set(cleanId, idbHit);
    return idbHit.dataUrl;
  }

  // Zero wasted Firestore reads when the compact index says the image does not exist
  if (!meta) return null;

  const existingPromise = inflightMap.get(cleanId);
  if (existingPromise) return existingPromise;

  const promise = (async () => {
    const path = `${collectionName}/${cleanId}`;
    try {
      const snap = await getDoc(doc(db, collectionName, cleanId));
      if (!snap.exists()) return null;
      const data = snap.data() as CloudImageDocPayload;
      if (!data?.dataBase64 || (data.mime !== 'image/webp' && data.mime !== 'image/png')) return null;
      const mimeType = data.mime;
      const record: CachedImageRecord = {
        id: cleanId,
        version: data.version || expectedVersion || 1,
        dataUrl: `data:${mimeType};base64,${stripDataUrlPrefix(data.dataBase64)}`,
      };
      memCache.set(cleanId, record);
      void idbPut(storeName, record);
      notifyCloudImagesUpdated(cleanId);
      return record.dataUrl;
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch {
        return null;
      }
      return null;
    } finally {
      inflightMap.delete(cleanId);
    }
  })();

  inflightMap.set(cleanId, promise);
  return promise;
}

export function resolveCloudImageThumb(imageId: string): Promise<string | null> {
  return resolveCloudImageVariant(imageId, 'thumb');
}

export function resolveCloudImageFull(imageId: string): Promise<string | null> {
  return resolveCloudImageVariant(imageId, 'full');
}

// --- Browser WebP compression ---

async function encodeCanvasToWebpUnderCap(
  img: HTMLImageElement,
  maxSide: number,
  maxBytes: number,
  maxBase64: number
): Promise<EncodedWebpAsset> {
  const srcW = img.naturalWidth || img.width || 1;
  const srcH = img.naturalHeight || img.height || 1;
  const longest = Math.max(srcW, srcH);
  let scale = longest > maxSide ? maxSide / longest : 1;

  const qualities = [0.84, 0.74, 0.64, 0.54, 0.44, 0.34];

  for (let pass = 0; pass < 3; pass++) {
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context is unavailable.');
    ctx.drawImage(img, 0, 0, width, height);

    for (const q of qualities) {
      const dataUrl = canvas.toDataURL('image/webp', q);
      if (!dataUrl.startsWith('data:image/webp;base64,')) {
        throw new Error('Browser does not support WebP canvas encoding.');
      }
      const dataBase64 = stripDataUrlPrefix(dataUrl);
      const sizeBytes = estimateBase64ByteSize(dataBase64);
      if (sizeBytes < maxBytes && dataBase64.length <= maxBase64) {
        return {
          dataBase64,
          dataUrl,
          mime: 'image/webp',
          width,
          height,
          sizeBytes,
        };
      }
    }
    scale *= 0.8;
  }

  throw new Error(`Could not compress image under ${Math.round(maxBytes / 1024)} KB WebP cap.`);
}

export async function compressImageToCloudPair(
  file: Blob | File
): Promise<{ full: EncodedWebpAsset; thumb: EncodedWebpAsset }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode selected image.'));
      el.src = objectUrl;
    });

    const full = await encodeCanvasToWebpUnderCap(
      img,
      FIRESTORE_IMAGE_MAX_SIDE,
      FIRESTORE_IMAGE_MAX_BYTES,
      FIRESTORE_IMAGE_MAX_BASE64
    );
    const thumb = await encodeCanvasToWebpUnderCap(
      img,
      FIRESTORE_THUMB_MAX_SIDE,
      FIRESTORE_THUMB_MAX_BYTES,
      FIRESTORE_THUMB_MAX_BASE64
    );
    return { full, thumb };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

// --- Admin upload, delete & audit ---

export async function uploadCloudImagePair(
  imageId: string,
  file: Blob | File,
  meta?: {
    entityId?: string | null;
    chapterIds?: string[];
    entityGuard?: { prophet?: boolean; faceAllowed?: boolean } | null;
  },
  db: Firestore = getFirebaseDb()
): Promise<CloudImageUploadResult> {
  const cleanId = sanitizeCloudImageId(imageId);
  if (!cleanId) throw new Error('Invalid imageId.');
  if (!isEntityEligibleForCloudImage(meta?.entityGuard)) {
    throw new Error('This entity is restricted from displaying portraits/cloud images.');
  }
  if (!isFirebaseConfigured()) {
    throw new Error('Firebase is not configured.');
  }

  const { full, thumb } = await compressImageToCloudPair(file);
  const currentIndex = await fetchCloudImageIndex(true, db);
  const prevVersion = currentIndex?.entries?.[cleanId]?.version ?? 0;
  const nextVersion = prevVersion + 1;
  const now = new Date().toISOString();

  const fullDoc = buildCloudImageDoc(
    {
      dataBase64: full.dataBase64,
      width: full.width,
      height: full.height,
      size: full.sizeBytes,
      version: nextVersion,
      updatedAt: now,
      entityId: meta?.entityId,
      chapterIds: meta?.chapterIds,
    },
    'full'
  );

  const thumbDoc = buildCloudImageDoc(
    {
      dataBase64: thumb.dataBase64,
      width: thumb.width,
      height: thumb.height,
      size: thumb.sizeBytes,
      version: nextVersion,
      updatedAt: now,
      entityId: meta?.entityId,
      chapterIds: meta?.chapterIds,
    },
    'thumb'
  );

  const indexEntry: CloudImageIndexEntry = {
    version: nextVersion,
    size: full.sizeBytes,
    thumbSize: thumb.sizeBytes,
    width: full.width,
    height: full.height,
    thumbWidth: thumb.width,
    thumbHeight: thumb.height,
    updatedAt: now,
    ...(fullDoc.entityId ? { entityId: fullDoc.entityId } : {}),
  };

  const nextIndex = buildUpdatedImageIndexDoc(currentIndex, cleanId, indexEntry);

  try {
    await setDoc(doc(db, 'images', cleanId), fullDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `images/${cleanId}`);
  }

  try {
    await setDoc(doc(db, 'imageThumbs', cleanId), thumbDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `imageThumbs/${cleanId}`);
  }

  try {
    await setDoc(doc(db, 'imageIndex', 'catalog'), nextIndex);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'imageIndex/catalog');
  }

  // Update caches immediately
  cachedIndex = nextIndex;
  cachedIndexFetchedAt = Date.now();
  persistIndexToStorage(nextIndex);

  const fullRec: CachedImageRecord = { id: cleanId, version: nextVersion, dataUrl: full.dataUrl };
  const thumbRec: CachedImageRecord = { id: cleanId, version: nextVersion, dataUrl: thumb.dataUrl };
  memoryFullCache.set(cleanId, fullRec);
  memoryThumbCache.set(cleanId, thumbRec);
  await Promise.all([idbPut(IDB_STORE_FULL, fullRec), idbPut(IDB_STORE_THUMB, thumbRec)]);
  notifyCloudImagesUpdated(cleanId);

  return {
    imageId: cleanId,
    version: nextVersion,
    width: full.width,
    height: full.height,
    sizeBytes: full.sizeBytes,
    thumbWidth: thumb.width,
    thumbHeight: thumb.height,
    thumbSizeBytes: thumb.sizeBytes,
    thumbDataUrl: thumb.dataUrl,
    fullDataUrl: full.dataUrl,
  };
}

export async function deleteCloudImagePair(
  imageId: string,
  db: Firestore = getFirebaseDb()
): Promise<void> {
  const cleanId = sanitizeCloudImageId(imageId);
  if (!cleanId || !isFirebaseConfigured()) return;

  try {
    await deleteDoc(doc(db, 'images', cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `images/${cleanId}`);
  }

  try {
    await deleteDoc(doc(db, 'imageThumbs', cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `imageThumbs/${cleanId}`);
  }

  const currentIndex = await fetchCloudImageIndex(true, db);
  if (currentIndex?.entries?.[cleanId]) {
    const nextIndex = removeFromImageIndexDoc(currentIndex, cleanId);
    try {
      await setDoc(doc(db, 'imageIndex', 'catalog'), nextIndex);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'imageIndex/catalog');
    }
    cachedIndex = nextIndex;
    cachedIndexFetchedAt = Date.now();
    persistIndexToStorage(nextIndex);
  }

  memoryFullCache.delete(cleanId);
  memoryThumbCache.delete(cleanId);
  await Promise.all([idbDelete(IDB_STORE_FULL, cleanId), idbDelete(IDB_STORE_THUMB, cleanId)]);
  notifyCloudImagesUpdated(cleanId);
}

export async function auditCloudImages(expectedIds: string[]): Promise<CloudImagePairAudit> {
  if (!isFirebaseConfigured()) {
    return {
      totalPromptIds: expectedIds.length,
      foundIds: [],
      missingIds: [...expectedIds],
      indexVersion: null,
      totalCatalogEntries: 0,
      error: 'Firebase is not configured.',
    };
  }
  try {
    const indexDoc = await fetchCloudImageIndex(true);
    return diffMissingCloudImageIds(expectedIds, indexDoc);
  } catch (err) {
    return {
      totalPromptIds: expectedIds.length,
      foundIds: [],
      missingIds: [...expectedIds],
      indexVersion: null,
      totalCatalogEntries: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
