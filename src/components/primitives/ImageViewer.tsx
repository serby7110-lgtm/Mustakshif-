/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Reusable full-screen <ImageViewer> lightbox + <ImageViewerProvider>.
 * Features:
 * - Smooth open/close transition, dark backdrop, fitted image + bottom caption
 * - Two-size progressive load (blurred regular image -> full-res WebP on open)
 * - Preloads adjacent gallery images in background; caches opened full-res image selectively
 * - Mobile-first pinch-to-zoom, double-tap zoom, pan when zoomed, swipe down to close,
 *   RTL-mirrored swipe left/right + prev/next arrows, Escape & Android Back (popstate) close
 * - <a download="<id>.webp"> Save, navigator.share with files when supported, and silent fallback
 * - Full focus trap, aria-modal, proper alt & accessible icon labels
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Share2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useI18n } from '../../i18n/i18n';
import { recordError } from '../../logger';
import {
  IMAGE_VIEWER_RUNTIME_CACHE,
  clampPanOffset,
  clampScale,
  dedupeGalleryItems,
  deriveDownloadFilename,
  getAdjacentGalleryIndices,
  isAnchorDownloadLikelySupported,
  resolveHorizontalSwipeAction,
  shouldDismissVerticalSwipe,
  toFullResolutionImageUrl,
  toggleDoubleTapScale,
  type ImageViewerItem,
} from '../../utils/imageViewerUtils';
import { resolveHeroImageUrl } from '../../utils/imageUrl';

export type { ImageViewerItem };

export interface ImageViewerProps {
  isOpen: boolean;
  items: ImageViewerItem[];
  initialIndex?: number;
  onClose: () => void;
}

interface ImageViewerContextValue {
  openImage: (
    item: ImageViewerItem,
    gallery?: Array<ImageViewerItem | null | undefined>
  ) => void;
  closeImage: () => void;
  isOpen: boolean;
}

const ImageViewerContext = createContext<ImageViewerContextValue | null>(null);

export function useImageViewer(): ImageViewerContextValue | null {
  return useContext(ImageViewerContext);
}

async function fetchValidImageBlob(url: string): Promise<Blob | null> {
  if (!url) return null;
  const response = await fetch(url, { cache: 'default' });
  if (!response.ok) return null;
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType && !contentType.startsWith('image/')) {
    return null;
  }
  const blob = await response.blob();
  if (!blob || blob.size === 0) return null;
  return blob;
}

async function cacheOpenedFullImage(fullUrl: string): Promise<void> {
  if (!fullUrl || typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const cache = await window.caches.open(IMAGE_VIEWER_RUNTIME_CACHE);
    const existing = await cache.match(fullUrl);
    if (existing) return;
    const response = await fetch(fullUrl, { cache: 'default' });
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (response.ok && (!contentType || contentType.startsWith('image/'))) {
      await cache.put(fullUrl, response.clone());
    }
  } catch {
    // Cache Storage is best-effort; never interrupt viewing
  }
}

function openImageInNewTabFallback(url: string): void {
  if (!url || typeof document === 'undefined') return;
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function detectFileShareSupport(): boolean {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof navigator.canShare !== 'function' ||
    typeof File === 'undefined'
  ) {
    return false;
  }
  try {
    const probeFile = new File([''], 'probe.webp', { type: 'image/webp' });
    return navigator.canShare({ files: [probeFile] });
  } catch {
    return false;
  }
}

export const ImageViewer: React.FC<ImageViewerProps> = ({
  isOpen,
  items,
  initialIndex = 0,
  onClose,
}) => {
  const { t, dir } = useI18n();
  const isRtl = dir === 'rtl';

  const normalizedItems = useMemo(() => dedupeGalleryItems(items), [items]);
  const [currentIndex, setCurrentIndex] = useState<number>(() =>
    Math.min(Math.max(0, initialIndex), Math.max(0, normalizedItems.length - 1))
  );

  // Sync initial index whenever viewer opens or items list resets
  useEffect(() => {
    if (isOpen) {
      setCurrentIndex(
        Math.min(Math.max(0, initialIndex), Math.max(0, normalizedItems.length - 1))
      );
    }
  }, [isOpen, initialIndex, normalizedItems.length]);

  const activeItem = normalizedItems[currentIndex] ?? null;
  const regularSrc = activeItem?.src ?? '';
  const fullSrc = activeItem
    ? activeItem.fullSrc || toFullResolutionImageUrl(activeItem.src)
    : '';

  const [fullStatus, setFullStatus] = useState<'idle' | 'loading' | 'loaded' | 'fallback'>('idle');
  const [scale, setScale] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [showLongPressHint, setShowLongPressHint] = useState<boolean>(false);
  const [visibleAnim, setVisibleAnim] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const canShareFiles = useMemo(() => detectFileShareSupport(), []);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousActiveElementRef = useRef<HTMLElement | null>(null);

  // History state tracking for Android back button close
  const pushedHistoryRef = useRef<boolean>(false);
  const ignoreNextPopRef = useRef<boolean>(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Pointer/gesture tracking refs
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; scale: number } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number }>({
    time: 0,
    x: 0,
    y: 0,
  });
  const dragStartRef = useRef<{
    x: number;
    y: number;
    panX: number;
    panY: number;
    axis: 'horizontal' | 'vertical' | 'pan' | null;
  } | null>(null);

  const handleRequestClose = useCallback(() => {
    setVisibleAnim(false);
    if (
      typeof window !== 'undefined' &&
      pushedHistoryRef.current &&
      (window.history.state as { mustakshifImageViewer?: boolean } | null)?.mustakshifImageViewer
    ) {
      pushedHistoryRef.current = false;
      ignoreNextPopRef.current = true;
      window.history.back();
      window.setTimeout(() => {
        ignoreNextPopRef.current = false;
      }, 300);
    } else {
      pushedHistoryRef.current = false;
    }
    onCloseRef.current();
  }, []);

  // Reset transform & resolve full-res asset when active slide changes while open
  useEffect(() => {
    if (!isOpen || !activeItem) return;
    setScale(1);
    setPan({ x: 0, y: 0 });
    setDragOffset({ x: 0, y: 0 });
    setShowLongPressHint(false);
    pointersRef.current.clear();
    pinchStartRef.current = null;
    dragStartRef.current = null;

    if (!fullSrc) {
      setFullStatus('fallback');
      return;
    }

    let cancelled = false;
    setFullStatus('loading');

    const loader = new Image();
    loader.decoding = 'async';
    loader.onload = () => {
      if (cancelled) return;
      if (loader.naturalWidth > 0) {
        setFullStatus('loaded');
        void cacheOpenedFullImage(fullSrc);
      } else {
        setFullStatus('fallback');
      }
    };
    loader.onerror = () => {
      if (cancelled) return;
      setFullStatus('fallback');
    };
    loader.src = fullSrc;

    return () => {
      cancelled = true;
    };
  }, [isOpen, activeItem, fullSrc]);

  // Preload previous/next full-resolution gallery items ONLY while viewer is open
  // Note: /public/sw.js skips auto-caching /full/ requests; only opened items are cached above.
  useEffect(() => {
    if (!isOpen || normalizedItems.length <= 1) return;
    const adjIndices = getAdjacentGalleryIndices(currentIndex, normalizedItems.length);
    const preloaders: HTMLImageElement[] = [];

    for (const idx of adjIndices) {
      const neighbor = normalizedItems[idx];
      if (!neighbor) continue;
      const neighborFull = neighbor.fullSrc || toFullResolutionImageUrl(neighbor.src);
      const urlToPreload = neighborFull || neighbor.src;
      if (!urlToPreload) continue;
      const img = new Image();
      img.decoding = 'async';
      img.src = urlToPreload;
      preloaders.push(img);
    }

    return () => {
      for (const img of preloaders) {
        img.src = '';
      }
    };
  }, [isOpen, currentIndex, normalizedItems]);

  // Focus trap, body scroll lock, animation entrance, Escape + Android Back (popstate)
  useEffect(() => {
    if (!isOpen) {
      setVisibleAnim(false);
      return;
    }

    previousActiveElementRef.current =
      typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;

    const prevOverflow = typeof document !== 'undefined' ? document.body.style.overflow : '';
    if (typeof document !== 'undefined') {
      document.body.style.overflow = 'hidden';
    }

    const animFrame = window.requestAnimationFrame(() => {
      setVisibleAnim(true);
      closeBtnRef.current?.focus({ preventScroll: true });
    });

    if (typeof window !== 'undefined' && !pushedHistoryRef.current) {
      try {
        const nextState = {
          ...(typeof window.history.state === 'object' && window.history.state !== null
            ? window.history.state
            : {}),
          mustakshifImageViewer: true,
        };
        window.history.pushState(nextState, '');
        pushedHistoryRef.current = true;
      } catch {
        // Ignore sandboxed history errors
      }
    }

    const onPopState = () => {
      if (ignoreNextPopRef.current) {
        ignoreNextPopRef.current = false;
        return;
      }
      if (pushedHistoryRef.current) {
        pushedHistoryRef.current = false;
        setVisibleAnim(false);
        onCloseRef.current();
      }
    };

    window.addEventListener('popstate', onPopState);

    return () => {
      window.cancelAnimationFrame(animFrame);
      window.removeEventListener('popstate', onPopState);
      if (typeof document !== 'undefined') {
        document.body.style.overflow = prevOverflow;
      }
      previousActiveElementRef.current?.focus?.({ preventScroll: true });
    };
  }, [isOpen]);

  const goPrev = useCallback(() => {
    if (normalizedItems.length <= 1) return;
    setCurrentIndex((prev) => (prev > 0 ? prev - 1 : prev));
  }, [normalizedItems.length]);

  const goNext = useCallback(() => {
    if (normalizedItems.length <= 1) return;
    setCurrentIndex((prev) => (prev < normalizedItems.length - 1 ? prev + 1 : prev));
  }, [normalizedItems.length]);

  // Keyboard handling (Escape, RTL-aware ArrowLeft/Right, Focus Trap Tab/Shift+Tab)
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        handleRequestClose();
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (isRtl) {
          goNext();
        } else {
          goPrev();
        }
        return;
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (isRtl) {
          goPrev();
        } else {
          goNext();
        }
        return;
      }

      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);

        if (focusable.length === 0) {
          e.preventDefault();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (e.shiftKey) {
          if (!active || active === first || !dialogRef.current.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (!active || active === last || !dialogRef.current.contains(active)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, isRtl, goNext, goPrev, handleRequestClose]);

  const getStageMetrics = () => {
    const stageRect = stageRef.current?.getBoundingClientRect();
    const imgRect = imgRef.current?.getBoundingClientRect();
    const viewportWidth = stageRect?.width || window.innerWidth || 390;
    const viewportHeight = stageRect?.height || window.innerHeight || 600;
    const renderedWidth = imgRect ? imgRect.width / Math.max(1, scale) : viewportWidth;
    const renderedHeight = imgRect ? imgRect.height / Math.max(1, scale) : viewportHeight;
    return { viewportWidth, viewportHeight, renderedWidth, renderedHeight };
  };

  const applyZoom = (nextScale: number, nextPan?: { x: number; y: number }) => {
    const clamped = clampScale(nextScale);
    setScale(clamped);
    if (clamped <= 1.05) {
      setPan({ x: 0, y: 0 });
    } else {
      const m = getStageMetrics();
      const targetPan = nextPan ?? pan;
      setPan(
        clampPanOffset(
          targetPan.x,
          targetPan.y,
          clamped,
          m.viewportWidth,
          m.viewportHeight,
          m.renderedWidth,
          m.renderedHeight
        )
      );
    }
  };

  const handleToggleZoom = () => {
    const next = toggleDoubleTapScale(scale);
    applyZoom(next, { x: 0, y: 0 });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if ((e.target as HTMLElement | null)?.closest('button')) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors on synthetic pointers
    }

    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchStartRef.current = { dist: Math.max(10, dist), scale };
      dragStartRef.current = null;
      return;
    }

    if (pointersRef.current.size === 1) {
      const now = Date.now();
      const elapsed = now - lastTapRef.current.time;
      const dist = Math.hypot(e.clientX - lastTapRef.current.x, e.clientY - lastTapRef.current.y);
      if (elapsed > 0 && elapsed < 300 && dist < 34) {
        lastTapRef.current = { time: 0, x: 0, y: 0 };
        dragStartRef.current = null;
        handleToggleZoom();
        return;
      }

      lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
      dragStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        panX: pan.x,
        panY: pan.y,
        axis: scale > 1.05 ? 'pan' : null,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const nextScale = clampScale(pinchStartRef.current.scale * (dist / pinchStartRef.current.dist));
      applyZoom(nextScale);
      return;
    }

    const start = dragStartRef.current;
    if (!start || pointersRef.current.size !== 1) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (scale > 1.05) {
      const m = getStageMetrics();
      setPan(
        clampPanOffset(
          start.panX + dx,
          start.panY + dy,
          scale,
          m.viewportWidth,
          m.viewportHeight,
          m.renderedWidth,
          m.renderedHeight
        )
      );
      return;
    }

    if (!start.axis && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
      if (Math.abs(dx) > Math.abs(dy) && normalizedItems.length > 1) {
        start.axis = 'horizontal';
      } else if (dy > 0 && Math.abs(dy) >= Math.abs(dx)) {
        start.axis = 'vertical';
      }
    }

    if (start.axis === 'horizontal') {
      setDragOffset({ x: dx, y: 0 });
    } else if (start.axis === 'vertical') {
      setDragOffset({ x: 0, y: Math.max(0, dy) });
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    if (pointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }

    const start = dragStartRef.current;
    if (pointersRef.current.size === 0 && start) {
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;

      if (start.axis === 'vertical' && shouldDismissVerticalSwipe(dy, scale, 88)) {
        dragStartRef.current = null;
        setDragOffset({ x: 0, y: 0 });
        handleRequestClose();
        return;
      }

      if (start.axis === 'horizontal') {
        const action = resolveHorizontalSwipeAction(dx, 56, isRtl);
        if (action === 'next') goNext();
        else if (action === 'prev') goPrev();
      }

      setDragOffset({ x: 0, y: 0 });
      dragStartRef.current = null;
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (Math.abs(e.deltaY) < 1) return;
    const factor = e.deltaY < 0 ? 1.18 : 0.85;
    applyZoom(scale * factor);
  };

  const activeDisplaySrc =
    fullStatus === 'loaded' && fullSrc ? fullSrc : regularSrc;

  const triggerDownloadFallback = (targetUrl: string) => {
    try {
      openImageInNewTabFallback(targetUrl);
    } catch (tabErr) {
      recordError({
        message: tabErr instanceof Error ? tabErr.message : String(tabErr),
        file: 'src/components/primitives/ImageViewer.tsx',
        source: 'manual',
        stack: tabErr instanceof Error ? tabErr.stack : undefined,
      });
    }
    setShowLongPressHint(true);
  };

  const handleSave = async () => {
    if (!activeItem || isSaving) return;
    setIsSaving(true);
    const filename = deriveDownloadFilename(activeItem.id, activeItem.src);
    const preferredUrl = fullStatus === 'loaded' && fullSrc ? fullSrc : fullSrc || regularSrc;

    try {
      if (!isAnchorDownloadLikelySupported()) {
        triggerDownloadFallback(
          fullStatus === 'loaded' && fullSrc ? fullSrc : regularSrc
        );
        return;
      }

      let blob: Blob | null = null;
      let resolvedUrl = regularSrc;

      if (preferredUrl && preferredUrl !== regularSrc && fullStatus !== 'fallback') {
        blob = await fetchValidImageBlob(preferredUrl);
        if (blob) resolvedUrl = preferredUrl;
      }
      if (!blob && regularSrc) {
        blob = await fetchValidImageBlob(regularSrc);
        if (blob) resolvedUrl = regularSrc;
      }

      if (!blob) {
        throw new Error(`Unable to fetch downloadable image blob for ${resolvedUrl}`);
      }

      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = filename;
      anchor.rel = 'noopener noreferrer';
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } catch (err) {
      recordError({
        message: `Image save failed (${filename}): ${err instanceof Error ? err.message : String(err)}`,
        file: 'src/components/primitives/ImageViewer.tsx',
        source: 'manual',
        stack: err instanceof Error ? err.stack : undefined,
      });
      triggerDownloadFallback(fullStatus === 'loaded' && fullSrc ? fullSrc : regularSrc);
    } finally {
      setIsSaving(false);
    }
  };

  const handleShare = async () => {
    if (!activeItem || !canShareFiles) return;
    const filename = deriveDownloadFilename(activeItem.id, activeItem.src);
    const preferredUrl = fullStatus === 'loaded' && fullSrc ? fullSrc : regularSrc;

    try {
      const blob =
        (preferredUrl ? await fetchValidImageBlob(preferredUrl) : null) ??
        (regularSrc ? await fetchValidImageBlob(regularSrc) : null);

      if (!blob) {
        throw new Error(`Unable to fetch shareable image blob for ${filename}`);
      }

      const file = new File([blob], filename, {
        type: blob.type || 'image/webp',
      });

      if (navigator.canShare && !navigator.canShare({ files: [file] })) {
        triggerDownloadFallback(preferredUrl || regularSrc);
        return;
      }

      await navigator.share({
        files: [file],
        title: activeItem.caption || filename,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      recordError({
        message: `Image share failed (${filename}): ${err instanceof Error ? err.message : String(err)}`,
        file: 'src/components/primitives/ImageViewer.tsx',
        source: 'manual',
        stack: err instanceof Error ? err.stack : undefined,
      });
    }
  };

  if (!isOpen || !activeItem) {
    return null;
  }

  const dismissOpacity = Math.max(0.35, 1 - Math.abs(dragOffset.y) / 360);
  const showBlurredPlaceholder = fullStatus === 'loading' && Boolean(fullSrc);

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={activeItem.caption || t('imageViewer.dialogLabel')}
      data-testid="image-viewer-dialog"
      dir={dir}
      tabIndex={-1}
      style={{ opacity: visibleAnim ? dismissOpacity : 0 }}
      className="fixed inset-0 z-[100] bg-black/95 backdrop-blur-md flex flex-col justify-between select-none transition-opacity duration-200"
    >
      {/* Top Toolbar: Close + Counter + Share / Save */}
      <header className="relative z-20 flex items-center justify-between gap-2 px-3 py-3 sm:px-5 sm:py-4 bg-gradient-to-b from-black/75 via-black/40 to-transparent">
        <div className="flex items-center gap-2">
          <button
            ref={closeBtnRef}
            type="button"
            data-testid="image-viewer-close"
            onClick={handleRequestClose}
            aria-label={t('common.close')}
            className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-white/15 hover:bg-white/25 active:scale-95 text-white flex items-center justify-center border border-white/20 backdrop-blur-sm transition-all cursor-pointer"
          >
            <X size={20} />
          </button>

          <button
            type="button"
            data-testid="image-viewer-zoom-toggle"
            onClick={handleToggleZoom}
            aria-label={scale > 1.05 ? t('imageViewer.zoomOut') : t('imageViewer.zoomIn')}
            className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-white/15 hover:bg-white/25 active:scale-95 text-white flex items-center justify-center border border-white/20 backdrop-blur-sm transition-all cursor-pointer"
          >
            {scale > 1.05 ? <ZoomOut size={18} /> : <ZoomIn size={18} />}
          </button>
        </div>

        {normalizedItems.length > 1 && (
          <div
            data-testid="image-viewer-counter"
            dir="ltr"
            className="px-3 py-1 rounded-full bg-black/60 border border-white/20 text-white text-xs font-mono font-bold tracking-wide"
          >
            {currentIndex + 1} / {normalizedItems.length}
          </div>
        )}

        <div className="flex items-center gap-2">
          {canShareFiles && (
            <button
              type="button"
              data-testid="image-viewer-share"
              onClick={handleShare}
              aria-label={t('common.share')}
              className="inline-flex items-center gap-1.5 px-3.5 h-11 min-h-[44px] min-w-[44px] rounded-full bg-white/15 hover:bg-white/25 active:scale-95 text-white text-xs font-bold border border-white/20 backdrop-blur-sm transition-all cursor-pointer"
            >
              <Share2 size={16} />
              <span className="hidden xs:inline sm:inline">{t('common.share')}</span>
            </button>
          )}

          <button
            type="button"
            data-testid="image-viewer-save"
            onClick={handleSave}
            disabled={isSaving}
            aria-label={t('common.save')}
            className="inline-flex items-center gap-1.5 px-3.5 h-11 min-h-[44px] min-w-[44px] rounded-full bg-[#7FD1AE] hover:bg-[#6ec39f] active:scale-95 text-[#0B2420] text-xs font-bold shadow-md transition-all cursor-pointer disabled:opacity-70"
          >
            <Download size={16} />
            <span>{t('common.save')}</span>
          </button>
        </div>
      </header>

      {/* Center Stage (Pinch / Double-tap / Pan / Swipe) */}
      <div
        ref={stageRef}
        data-testid="image-viewer-stage"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onWheel={handleWheel}
        onDoubleClick={handleToggleZoom}
        onClick={(e) => {
          // Tap outside the image on empty stage backdrop closes viewer smoothly when at 1x zoom
          if (e.target === e.currentTarget && scale <= 1.05 && Math.abs(dragOffset.x) < 4 && Math.abs(dragOffset.y) < 4) {
            handleRequestClose();
          }
        }}
        className="relative flex-1 flex items-center justify-center overflow-hidden touch-none px-3 sm:px-10"
      >
        {/* Previous Arrow */}
        {normalizedItems.length > 1 && (
          <button
            type="button"
            data-testid="image-viewer-prev"
            disabled={currentIndex <= 0}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            aria-label={t('imageViewer.prev')}
            className="absolute start-2.5 sm:start-4 top-1/2 -translate-y-1/2 z-20 w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-black/55 hover:bg-black/75 text-white border border-white/25 flex items-center justify-center backdrop-blur-sm transition-all cursor-pointer disabled:opacity-25 disabled:cursor-default"
          >
            {isRtl ? <ChevronRight size={22} /> : <ChevronLeft size={22} />}
          </button>
        )}

        {/* Next Arrow */}
        {normalizedItems.length > 1 && (
          <button
            type="button"
            data-testid="image-viewer-next"
            disabled={currentIndex >= normalizedItems.length - 1}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            aria-label={t('imageViewer.next')}
            className="absolute end-2.5 sm:end-4 top-1/2 -translate-y-1/2 z-20 w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-black/55 hover:bg-black/75 text-white border border-white/25 flex items-center justify-center backdrop-blur-sm transition-all cursor-pointer disabled:opacity-25 disabled:cursor-default"
          >
            {isRtl ? <ChevronLeft size={22} /> : <ChevronRight size={22} />}
          </button>
        )}

        {/* Image Transform Frame */}
        <div
          style={{
            transform: `translate3d(${pan.x + dragOffset.x}px, ${pan.y + dragOffset.y}px, 0) scale(${
              visibleAnim ? scale : 0.94
            })`,
            transition: dragStartRef.current || pinchStartRef.current
              ? 'none'
              : 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          className="relative max-w-full max-h-full flex items-center justify-center pointer-events-none"
        >
          <img
            ref={imgRef}
            data-testid="image-viewer-img"
            src={activeDisplaySrc}
            alt={activeItem.alt || activeItem.caption || ''}
            decoding="async"
            draggable={false}
            className={`max-h-[75vh] max-w-[92vw] w-auto h-auto object-contain rounded-xl shadow-2xl pointer-events-auto transition-all duration-300 ${
              showBlurredPlaceholder ? 'blur-md scale-[1.015] opacity-90' : 'blur-0 scale-100 opacity-100'
            }`}
          />

          {showBlurredPlaceholder && (
            <div
              aria-hidden="true"
              className="absolute inset-0 flex items-center justify-center pointer-events-none"
            >
              <span className="w-8 h-8 rounded-full border-2 border-[#7FD1AE]/40 border-t-[#7FD1AE] animate-spin bg-black/35" />
            </div>
          )}
        </div>
      </div>

      {/* Bottom Caption & Fallback Long-Press Hint */}
      <footer className="relative z-20 px-4 py-4 sm:py-5 bg-gradient-to-t from-black/85 via-black/45 to-transparent text-center space-y-2">
        {showLongPressHint && (
          <div
            role="status"
            aria-live="polite"
            data-testid="image-viewer-save-hint"
            className="inline-block px-3.5 py-1.5 rounded-full bg-white/15 border border-white/25 text-white text-xs font-semibold backdrop-blur-sm animate-in fade-in duration-150"
          >
            {t('imageViewer.longPressHint')}
          </div>
        )}

        <p
          data-testid="image-viewer-caption"
          className="text-white text-sm sm:text-base font-['Aref_Ruqaa',serif] font-bold drop-shadow-sm max-w-xl mx-auto leading-snug"
        >
          {activeItem.caption}
        </p>
      </footer>
    </div>
  );
};

export const ImageViewerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [viewerState, setViewerState] = useState<{
    isOpen: boolean;
    items: ImageViewerItem[];
    initialIndex: number;
  }>({
    isOpen: false,
    items: [],
    initialIndex: 0,
  });

  const openImage = useCallback(
    (item: ImageViewerItem, gallery?: Array<ImageViewerItem | null | undefined>) => {
      const targetSrc = resolveHeroImageUrl(item?.src);
      if (!targetSrc) return;

      const rawGallery = gallery && gallery.length > 0 ? [item, ...gallery] : [item];
      // Preserve supplied gallery order when item already appears inside gallery
      const normalizedItemSrc = targetSrc;
      const galleryAlreadyContains =
        Array.isArray(gallery) &&
        gallery.some((g) => g && resolveHeroImageUrl(g.src) === normalizedItemSrc);

      const deduped = dedupeGalleryItems(
        galleryAlreadyContains ? (gallery as Array<ImageViewerItem | null | undefined>) : rawGallery
      );
      if (deduped.length === 0) return;

      const idx = Math.max(
        0,
        deduped.findIndex((g) => g.src === normalizedItemSrc)
      );

      setViewerState({
        isOpen: true,
        items: deduped,
        initialIndex: idx,
      });
    },
    []
  );

  const closeImage = useCallback(() => {
    setViewerState((prev) => ({
      ...prev,
      isOpen: false,
    }));
  }, []);

  const contextValue = useMemo<ImageViewerContextValue>(
    () => ({
      openImage,
      closeImage,
      isOpen: viewerState.isOpen,
    }),
    [openImage, closeImage, viewerState.isOpen]
  );

  return (
    <ImageViewerContext.Provider value={contextValue}>
      {children}
      <ImageViewer
        isOpen={viewerState.isOpen}
        items={viewerState.items}
        initialIndex={viewerState.initialIndex}
        onClose={closeImage}
      />
    </ImageViewerContext.Provider>
  );
};

export default ImageViewer;
