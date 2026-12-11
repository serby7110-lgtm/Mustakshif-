/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pure utilities for the full-screen <ImageViewer> lightbox, two-size image resolution,
 * RTL-aware swipe math, pinch/double-tap zoom bounds, and safe download filenames.
 */

import { resolveHeroImageUrl } from './imageUrl';

export interface ImageViewerItem {
  /** Entity or story ID used for download filename (<id>.webp) */
  id?: string;
  /** Regular resolution image URL (max 800px) */
  src: string;
  /** Optional explicit full-resolution image URL (max 1600px) */
  fullSrc?: string;
  /** Bottom caption in current UI language (entity or story name) */
  caption: string;
  /** Accessible alt text (defaults to caption) */
  alt?: string;
}

export const FULL_RESOLUTION_IMAGE_PREFIXES = [
  '/images/entities/full/',
  '/images/stories/full/',
] as const;

export const IMAGE_VIEWER_RUNTIME_CACHE = 'mustakshif-runtime-v1';

/**
 * Checks whether a URL pathname points to a full-resolution asset under `/full/`.
 */
export function isFullResolutionAssetUrl(urlOrPath?: string | null): boolean {
  if (!urlOrPath || typeof urlOrPath !== 'string') return false;
  const pathname = urlOrPath.split('?')[0]?.split('#')[0] ?? '';
  return /^\/images\/(?:entities|stories)\/full\/[^/]+$/i.test(pathname);
}

/**
 * Derives the full-resolution URL for an entity or story asset (`<dir>/full/<file>`).
 * Returns empty string if the source is empty, external, or already outside entity/story dirs.
 */
export function toFullResolutionImageUrl(src?: string | null): string {
  const normalized = resolveHeroImageUrl(src);
  if (!normalized || normalized.startsWith('http://') || normalized.startsWith('https://') || normalized.startsWith('data:')) {
    return '';
  }

  const [pathOnly, queryAndHash = ''] = normalized.split(/(?=[?#])/);
  if (isFullResolutionAssetUrl(pathOnly)) {
    return normalized;
  }

  const match = pathOnly.match(/^(\/images\/(?:entities|stories))\/([^/]+)$/);
  if (!match) {
    return '';
  }

  return `${match[1]}/full/${match[2]}${queryAndHash}`;
}

/**
 * Produces `<id>.webp` download filename from explicit entity/story ID or image URL basename.
 */
export function deriveDownloadFilename(id?: string | null, src?: string | null): string {
  const sanitizeStem = (raw: string): string =>
    raw
      .trim()
      .replace(/\.[a-z0-9]{2,5}$/i, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '');

  if (typeof id === 'string' && id.trim()) {
    const clean = sanitizeStem(id);
    if (clean) return `${clean}.webp`;
  }

  const normalized = resolveHeroImageUrl(src);
  if (normalized) {
    const cleanPath = normalized.split('?')[0]?.split('#')[0] ?? '';
    const lastSegment = cleanPath.split('/').pop() ?? '';
    const clean = sanitizeStem(lastSegment);
    if (clean) return `${clean}.webp`;
  }

  return 'mustakshif-image.webp';
}

export function clampScale(scale: number, minScale = 1, maxScale = 4): number {
  if (!Number.isFinite(scale)) return minScale;
  return Math.min(maxScale, Math.max(minScale, scale));
}

export function toggleDoubleTapScale(currentScale: number, targetZoom = 2.4): number {
  return currentScale > 1.05 ? 1 : clampScale(targetZoom);
}

export function clampPanOffset(
  x: number,
  y: number,
  scale: number,
  viewportWidth: number,
  viewportHeight: number,
  renderedWidth: number,
  renderedHeight: number
): { x: number; y: number } {
  if (!Number.isFinite(scale) || scale <= 1.01) {
    return { x: 0, y: 0 };
  }

  const safeW = renderedWidth > 0 ? renderedWidth : viewportWidth;
  const safeH = renderedHeight > 0 ? renderedHeight : viewportHeight;
  const maxX = Math.max(0, (safeW * scale - viewportWidth) / 2);
  const maxY = Math.max(0, (safeH * scale - viewportHeight) / 2);

  return {
    x: Math.min(maxX, Math.max(-maxX, Number.isFinite(x) ? x : 0)),
    y: Math.min(maxY, Math.max(-maxY, Number.isFinite(y) ? y : 0)),
  };
}

/**
 * Resolves horizontal swipe gesture respecting RTL vs LTR direction.
 * - LTR: swipe left (deltaX <= -threshold) -> 'next', swipe right -> 'prev'
 * - RTL: swipe right (deltaX >= threshold) -> 'next', swipe left -> 'prev'
 */
export function resolveHorizontalSwipeAction(
  deltaX: number,
  thresholdPx = 56,
  isRtl = false
): 'next' | 'prev' | null {
  if (!Number.isFinite(deltaX)) return null;
  if (Math.abs(deltaX) < thresholdPx) return null;

  if (isRtl) {
    return deltaX > 0 ? 'next' : 'prev';
  }
  return deltaX < 0 ? 'next' : 'prev';
}

/**
 * Resolves downward swipe gesture to dismiss the viewer (only when not zoomed in).
 */
export function shouldDismissVerticalSwipe(
  deltaY: number,
  scale: number,
  thresholdPx = 88
): boolean {
  if (!Number.isFinite(deltaY) || !Number.isFinite(scale)) return false;
  if (scale > 1.05) return false;
  return deltaY >= thresholdPx;
}

/**
 * Returns deduplicated adjacent gallery indices `[prev, next]` for preloading.
 */
export function getAdjacentGalleryIndices(index: number, total: number): number[] {
  if (total <= 1) return [];
  const candidates = [index - 1, index + 1].filter(
    (idx) => idx >= 0 && idx < total && idx !== index
  );
  return Array.from(new Set(candidates));
}

/**
 * Sanitizes and deduplicates gallery items by normalized regular `src`, preserving order.
 */
export function dedupeGalleryItems(items: Array<ImageViewerItem | null | undefined>): ImageViewerItem[] {
  const seen = new Set<string>();
  const out: ImageViewerItem[] = [];

  for (const item of items) {
    if (!item) continue;
    const resolved = resolveHeroImageUrl(item.src);
    if (!resolved) continue;
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    out.push({
      id: item.id,
      src: resolved,
      fullSrc: item.fullSrc ? resolveHeroImageUrl(item.fullSrc) : toFullResolutionImageUrl(resolved),
      caption: item.caption ?? '',
      alt: item.alt ?? item.caption ?? '',
    });
  }

  return out;
}

/**
 * Detects whether `<a download>` is reliably supported (false on iOS/iPadOS Safari or Android TWA
 * custom tabs where programmatic `<a download>` can be ignored or blocked).
 */
export function isAnchorDownloadLikelySupported(
  userAgent?: string,
  hasDownloadAttr?: boolean
): boolean {
  const ua = (userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '')).toLowerCase();
  const supportsAttr =
    hasDownloadAttr ??
    (typeof document !== 'undefined' && 'download' in HTMLAnchorElement.prototype);

  if (!supportsAttr) return false;
  // iOS / iPadOS WebKit ignores download attribute for local blobs/images in many versions
  if (/iphone|ipad|ipod/.test(ua)) return false;
  return true;
}
