/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Firebase Storage helper for Mustakshif images under `images/{imageId}.jpg`.
 * - Compresses uploaded images to max 1600px long side (JPEG q0.84) before upload
 * - Caches resolved download URLs in memory + localStorage for instant offline-friendly lookup
 * - Admin-only upload/replace (enforced in storage.rules)
 * - Public-read lookup with clean fallback to null (caller renders placeholder card)
 */

import {
  deleteObject,
  getDownloadURL,
  listAll,
  ref,
  uploadBytes,
} from '@firebase/storage';
import { getFirebaseStorage, isFirebaseConfigured } from './firebase';

export const STORAGE_IMAGE_MAX_SIDE = 1600;
export const STORAGE_IMAGE_QUALITY = 0.84;
const URL_CACHE_STORAGE_KEY = 'mustakshif_fb_image_url_cache_v1';
export const STORAGE_IMAGES_UPDATED_EVENT = 'mustakshif:storage-images-updated';

const memoryUrlCache = new Map<string, string>();
const sessionMissingIds = new Set<string>();
let cacheHydrated = false;

export function sanitizeStorageImageId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_\-]/g, '-');
  return cleaned.slice(0, 128);
}

export function getStorageImagePath(imageId: string): string {
  return `images/${sanitizeStorageImageId(imageId)}.jpg`;
}

function hydrateUrlCache(): void {
  if (cacheHydrated || typeof window === 'undefined') return;
  cacheHydrated = true;
  try {
    const raw = window.localStorage.getItem(URL_CACHE_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object') {
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string' && v.startsWith('https://')) {
          memoryUrlCache.set(k, v);
        }
      }
    }
  } catch {
    // ignore corrupt cache
  }
}

function persistUrlCache(): void {
  if (typeof window === 'undefined') return;
  try {
    const obj: Record<string, string> = {};
    for (const [k, v] of memoryUrlCache.entries()) {
      obj[k] = v;
    }
    window.localStorage.setItem(URL_CACHE_STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // ignore quota errors
  }
}

function notifyStorageImagesUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(STORAGE_IMAGES_UPDATED_EVENT));
  }
}

export function getCachedStorageImageUrl(imageId?: string | null): string {
  if (!imageId) return '';
  hydrateUrlCache();
  return memoryUrlCache.get(sanitizeStorageImageId(imageId)) ?? '';
}

export async function resolveStorageImageUrl(imageId: string): Promise<string | null> {
  const cleanId = sanitizeStorageImageId(imageId);
  if (!cleanId || !isFirebaseConfigured()) return null;
  hydrateUrlCache();

  const cached = memoryUrlCache.get(cleanId);
  if (cached) return cached;
  if (sessionMissingIds.has(cleanId)) return null;

  try {
    const storage = getFirebaseStorage();
    const url = await getDownloadURL(ref(storage, getStorageImagePath(cleanId)));
    memoryUrlCache.set(cleanId, url);
    sessionMissingIds.delete(cleanId);
    persistUrlCache();
    notifyStorageImagesUpdated();
    return url;
  } catch {
    sessionMissingIds.add(cleanId);
    return null;
  }
}

/**
 * Compresses any image File/Blob to max 1600px longest side (JPEG quality 0.84).
 */
export async function compressImageForStorage(
  file: Blob | File,
  maxSide: number = STORAGE_IMAGE_MAX_SIDE,
  quality: number = STORAGE_IMAGE_QUALITY
): Promise<{ blob: Blob; width: number; height: number; mimeType: string; sizeBytes: number }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode selected image.'));
      el.src = objectUrl;
    });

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
    if (!ctx) throw new Error('Canvas 2D context is unavailable.');
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode compressed JPEG.'))),
        'image/jpeg',
        quality
      );
    });

    return {
      blob,
      width,
      height,
      mimeType: blob.type || 'image/jpeg',
      sizeBytes: blob.size,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export interface StorageUploadResult {
  imageId: string;
  path: string;
  downloadUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
}

/**
 * Admin-only upload/replace of `images/{imageId}.jpg` in Firebase Storage.
 */
export async function uploadImageToStorage(
  imageId: string,
  file: Blob | File
): Promise<StorageUploadResult> {
  const cleanId = sanitizeStorageImageId(imageId);
  if (!cleanId) throw new Error('Invalid image id.');
  if (!isFirebaseConfigured()) throw new Error('Firebase Storage is not configured.');

  const compressed = await compressImageForStorage(file);
  const path = getStorageImagePath(cleanId);
  const storage = getFirebaseStorage();
  const objectRef = ref(storage, path);

  await uploadBytes(objectRef, compressed.blob, {
    contentType: 'image/jpeg',
    cacheControl: 'public, max-age=86400',
  });

  const downloadUrl = await getDownloadURL(objectRef);
  memoryUrlCache.set(cleanId, downloadUrl);
  sessionMissingIds.delete(cleanId);
  persistUrlCache();
  notifyStorageImagesUpdated();

  return {
    imageId: cleanId,
    path,
    downloadUrl,
    width: compressed.width,
    height: compressed.height,
    sizeBytes: compressed.sizeBytes,
  };
}

export async function deleteImageFromStorage(imageId: string): Promise<void> {
  const cleanId = sanitizeStorageImageId(imageId);
  if (!cleanId || !isFirebaseConfigured()) return;
  const storage = getFirebaseStorage();
  await deleteObject(ref(storage, getStorageImagePath(cleanId)));
  memoryUrlCache.delete(cleanId);
  sessionMissingIds.add(cleanId);
  persistUrlCache();
  notifyStorageImagesUpdated();
}

export interface StorageImagesAudit {
  totalPromptIds: number;
  foundIds: string[];
  missingIds: string[];
  error?: string;
}

/**
 * Lists files under `images/` in Storage and compares them with expected image prompt IDs.
 */
export async function auditStorageImages(expectedIds: string[]): Promise<StorageImagesAudit> {
  if (!isFirebaseConfigured()) {
    return {
      totalPromptIds: expectedIds.length,
      foundIds: [],
      missingIds: [...expectedIds],
      error: 'Firebase Storage is not configured.',
    };
  }
  try {
    const storage = getFirebaseStorage();
    const res = await listAll(ref(storage, 'images'));
    const presentSet = new Set<string>();
    for (const item of res.items) {
      const base = item.name.replace(/\.(jpg|jpeg|webp|png)$/i, '');
      if (base) presentSet.add(base);
    }
    const foundIds: string[] = [];
    const missingIds: string[] = [];
    for (const id of expectedIds) {
      const clean = sanitizeStorageImageId(id);
      if (presentSet.has(clean)) {
        foundIds.push(clean);
      } else {
        missingIds.push(clean);
      }
    }
    return {
      totalPromptIds: expectedIds.length,
      foundIds,
      missingIds,
    };
  } catch (err) {
    return {
      totalPromptIds: expectedIds.length,
      foundIds: [],
      missingIds: [...expectedIds],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
