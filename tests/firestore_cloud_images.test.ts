/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Unit tests for Firestore cloud images pure helpers (validation bounds, base64 sizing,
 * catalog index versioning, missing-ID audit diff, and prophet/faceAllowed guard).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FIRESTORE_IMAGE_MAX_BASE64,
  FIRESTORE_IMAGE_MAX_BYTES,
  FIRESTORE_IMAGE_MAX_SIDE,
  FIRESTORE_THUMB_MAX_BASE64,
  FIRESTORE_THUMB_MAX_BYTES,
  FIRESTORE_THUMB_MAX_SIDE,
  buildCloudImageDoc,
  buildUpdatedImageIndexDoc,
  diffMissingCloudImageIds,
  estimateBase64ByteSize,
  isEntityEligibleForCloudImage,
  removeFromImageIndexDoc,
  sanitizeCloudImageId,
  stripDataUrlPrefix,
  toWebpDataUrl,
} from '../src/lib/firestoreImages.ts';

const VALID_B64 = 'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';

test('sanitizeCloudImageId produces Firestore-safe IDs up to 128 chars', () => {
  assert.equal(sanitizeCloudImageId('yarub hero/1?x'), 'yarub-hero-1-x');
  assert.equal(sanitizeCloudImageId('y41-yashjub:v2.0'), 'y41-yashjub-v2-0');
  assert.equal(sanitizeCloudImageId('Yarub_Hero!'), 'yarub-hero');
  assert.equal(sanitizeCloudImageId('a'.repeat(200)).length, 128);
});

test('isEntityEligibleForCloudImage blocks prophet and faceAllowed=false entities', () => {
  assert.equal(isEntityEligibleForCloudImage(undefined), true);
  assert.equal(isEntityEligibleForCloudImage({ prophet: false, faceAllowed: true }), true);
  assert.equal(isEntityEligibleForCloudImage({ prophet: true, faceAllowed: true }), false);
  assert.equal(isEntityEligibleForCloudImage({ prophet: false, faceAllowed: false }), false);
});

test('stripDataUrlPrefix, toWebpDataUrl, and estimateBase64ByteSize handle data URLs cleanly', () => {
  const url = toWebpDataUrl(VALID_B64);
  assert.ok(url.startsWith('data:image/webp;base64,'));
  assert.equal(stripDataUrlPrefix(url), VALID_B64);
  const bytes = estimateBase64ByteSize(url);
  assert.ok(bytes > 20 && bytes < 60);
  assert.equal(estimateBase64ByteSize(''), 0);
});

test('buildCloudImageDoc enforces strict full and thumb bounds matching firestore.rules', () => {
  const full = buildCloudImageDoc(
    {
      dataBase64: `data:image/webp;base64,${VALID_B64}`,
      width: 1200,
      height: 800,
      size: 123_456,
      version: 1,
      entityId: 'yarub-ibn-qahtan',
      chapterIds: Array.from({ length: 120 }, (_, i) => `ch-${i}`),
    },
    'full'
  );
  assert.equal(full.mime, 'image/webp');
  assert.equal(full.width, 1200);
  assert.equal(full.size, 123_456);
  assert.equal(full.chapterIds?.length, 100);
  assert.equal(full.dataBase64, VALID_B64);

  const pngFull = buildCloudImageDoc(
    {
      dataBase64: VALID_B64,
      mime: 'image/png',
      width: 800,
      height: 600,
      size: FIRESTORE_IMAGE_MAX_BYTES - 1,
      version: 1,
    },
    'full'
  );
  assert.equal(pngFull.mime, 'image/png');

  assert.throws(() =>
    buildCloudImageDoc(
      {
        dataBase64: VALID_B64,
        mime: 'image/jpeg' as unknown as 'image/webp',
        width: 100,
        height: 100,
        size: 100,
        version: 1,
      },
      'full'
    )
  );

  assert.throws(() =>
    buildCloudImageDoc(
      { dataBase64: VALID_B64, width: FIRESTORE_IMAGE_MAX_SIDE + 1, height: 100, size: 100, version: 1 },
      'full'
    )
  );
  assert.throws(() =>
    buildCloudImageDoc(
      { dataBase64: VALID_B64, width: 100, height: 100, size: FIRESTORE_IMAGE_MAX_BYTES, version: 1 },
      'full'
    )
  );
  assert.throws(() =>
    buildCloudImageDoc(
      { dataBase64: 'a'.repeat(FIRESTORE_IMAGE_MAX_BASE64 + 1), width: 100, height: 100, size: 100, version: 1 },
      'full'
    )
  );

  const thumb = buildCloudImageDoc(
    { dataBase64: VALID_B64, width: 320, height: 240, size: 18_000, version: 2 },
    'thumb'
  );
  assert.equal(thumb.width, 320);
  assert.equal(thumb.version, 2);

  assert.throws(() =>
    buildCloudImageDoc(
      { dataBase64: VALID_B64, width: FIRESTORE_THUMB_MAX_SIDE + 1, height: 200, size: 100, version: 1 },
      'thumb'
    )
  );
  assert.throws(() =>
    buildCloudImageDoc(
      { dataBase64: VALID_B64, width: 200, height: 200, size: FIRESTORE_THUMB_MAX_BYTES, version: 1 },
      'thumb'
    )
  );
  assert.throws(() =>
    buildCloudImageDoc(
      { dataBase64: 'b'.repeat(FIRESTORE_THUMB_MAX_BASE64 + 1), width: 200, height: 200, size: 100, version: 1 },
      'thumb'
    )
  );
});

test('imageIndex helpers increment versions, remove entries, and compute missing audit diff', () => {
  const entryA = {
    version: 1,
    size: 50_000,
    thumbSize: 10_000,
    width: 960,
    height: 1200,
    thumbWidth: 256,
    thumbHeight: 320,
    updatedAt: '2026-12-19T00:00:00.000Z',
    entityId: 'yarub-ibn-qahtan',
  };
  const idx1 = buildUpdatedImageIndexDoc(null, 'yarub-hero', entryA);
  assert.equal(idx1.version, 1);
  assert.ok(idx1.entries['yarub-hero']);

  const idx2 = buildUpdatedImageIndexDoc(idx1, 'y41-yashjub', { ...entryA, version: 1 });
  assert.equal(idx2.version, 2);

  const audit = diffMissingCloudImageIds(['yarub-hero', 'y41-yashjub', 'missing-1'], idx2);
  assert.deepEqual(audit.foundIds, ['yarub-hero', 'y41-yashjub']);
  assert.deepEqual(audit.missingIds, ['missing-1']);
  assert.equal(audit.indexVersion, 2);
  assert.equal(audit.totalCatalogEntries, 2);

  const idx3 = removeFromImageIndexDoc(idx2, 'y41-yashjub');
  assert.equal(idx3.version, 3);
  assert.equal(idx3.entries['y41-yashjub'], undefined);
  assert.ok(idx3.entries['yarub-hero']);
});
