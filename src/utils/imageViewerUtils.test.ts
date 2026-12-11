import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  clampPanOffset,
  clampScale,
  dedupeGalleryItems,
  deriveDownloadFilename,
  getAdjacentGalleryIndices,
  isAnchorDownloadLikelySupported,
  isFullResolutionAssetUrl,
  resolveHorizontalSwipeAction,
  shouldDismissVerticalSwipe,
  toFullResolutionImageUrl,
  toggleDoubleTapScale,
} from './imageViewerUtils';

describe('ImageViewer utilities', () => {
  it('1. Maps entity and story images to /full/ resolution paths safely', () => {
    assert.equal(
      toFullResolutionImageUrl('/images/entities/al-ablaq-fortress.webp'),
      '/images/entities/full/al-ablaq-fortress.webp'
    );
    assert.equal(
      toFullResolutionImageUrl('images/stories/samawal.webp'),
      '/images/stories/full/samawal.webp'
    );
    assert.equal(
      toFullResolutionImageUrl('/images/entities/full/rukh.webp'),
      '/images/entities/full/rukh.webp'
    );
    assert.equal(toFullResolutionImageUrl('https://example.com/a.webp'), '');
    assert.equal(toFullResolutionImageUrl(''), '');
    assert.equal(isFullResolutionAssetUrl('/images/entities/full/anqa.webp'), true);
    assert.equal(isFullResolutionAssetUrl('/images/stories/full/samawal.webp'), true);
    assert.equal(isFullResolutionAssetUrl('/images/entities/anqa.webp'), false);
  });

  it('2. Derives <id>.webp filenames cleanly', () => {
    assert.equal(deriveDownloadFilename('al-ablaq-fortress', '/images/entities/foo.webp'), 'al-ablaq-fortress.webp');
    assert.equal(deriveDownloadFilename(undefined, '/images/entities/imru-al-qais.webp'), 'imru-al-qais.webp');
    assert.equal(deriveDownloadFilename('anqa.webp', ''), 'anqa.webp');
    assert.equal(deriveDownloadFilename('', ''), 'mustakshif-image.webp');
  });

  it('3. Clamps scale, double-tap toggle, and pan offsets within bounds', () => {
    assert.equal(clampScale(0.3), 1);
    assert.equal(clampScale(6.2), 4);
    assert.equal(toggleDoubleTapScale(1), 2.4);
    assert.equal(toggleDoubleTapScale(2.4), 1);

    assert.deepEqual(clampPanOffset(120, -80, 1, 390, 600, 390, 520), { x: 0, y: 0 });
    const bounded = clampPanOffset(500, -500, 2, 390, 600, 390, 520);
    assert.equal(bounded.x, 195);
    assert.equal(bounded.y, -220);
  });

  it('4. Mirrors horizontal swipe direction properly in RTL vs LTR and validates vertical swipe dismiss', () => {
    // LTR: swipe left -> next, swipe right -> prev
    assert.equal(resolveHorizontalSwipeAction(-70, 56, false), 'next');
    assert.equal(resolveHorizontalSwipeAction(70, 56, false), 'prev');
    assert.equal(resolveHorizontalSwipeAction(30, 56, false), null);

    // RTL: swipe right -> next, swipe left -> prev
    assert.equal(resolveHorizontalSwipeAction(70, 56, true), 'next');
    assert.equal(resolveHorizontalSwipeAction(-70, 56, true), 'prev');

    // Vertical dismiss only at 1x scale
    assert.equal(shouldDismissVerticalSwipe(110, 1), true);
    assert.equal(shouldDismissVerticalSwipe(40, 1), false);
    assert.equal(shouldDismissVerticalSwipe(140, 2.0), false);
  });

  it('5. Deduplicates gallery items and computes adjacent preload indices', () => {
    const items = dedupeGalleryItems([
      { id: 'a', src: 'images/entities/a.webp', caption: 'A' },
      { id: 'a-dup', src: '/images/entities/a.webp', caption: 'A dup' },
      { id: 'empty', src: '', caption: 'Empty' },
      { id: 'b', src: '/images/entities/b.webp', caption: 'B' },
      { id: 'c', src: '/images/stories/c.webp', caption: 'C' },
    ]);
    assert.equal(items.length, 3);
    assert.equal(items[0].fullSrc, '/images/entities/full/a.webp');
    assert.equal(items[2].fullSrc, '/images/stories/full/c.webp');

    assert.deepEqual(getAdjacentGalleryIndices(0, 3), [1]);
    assert.deepEqual(getAdjacentGalleryIndices(1, 3), [0, 2]);
    assert.deepEqual(getAdjacentGalleryIndices(2, 3), [1]);
    assert.deepEqual(getAdjacentGalleryIndices(0, 1), []);
  });

  it('6. Detects download attribute fallback heuristics and verifies SW excludes auto-caching /full/', () => {
    assert.equal(isAnchorDownloadLikelySupported('Mozilla/5.0 Chrome/124.0', true), true);
    assert.equal(isAnchorDownloadLikelySupported('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)', true), false);
    assert.equal(isAnchorDownloadLikelySupported('Mozilla/5.0', false), false);

    const swCode = fs.readFileSync(path.join(process.cwd(), 'public/sw.js'), 'utf8');
    const fullGuardIdx = swCode.indexOf('/images/entities/full/');
    const storiesFullGuardIdx = swCode.indexOf('/images/stories/full/');
    const staticAssetCallIdx = swCode.indexOf('event.respondWith(handleStaticAssetRequest(request))');
    assert.ok(fullGuardIdx > 0 && storiesFullGuardIdx > 0 && staticAssetCallIdx > fullGuardIdx);
    const guardSnippet = swCode.slice(fullGuardIdx, staticAssetCallIdx);
    assert.equal(guardSnippet.includes('handleStaticAssetRequest'), false);
    assert.equal(guardSnippet.includes('runtimeCache.put'), false);
  });
});
