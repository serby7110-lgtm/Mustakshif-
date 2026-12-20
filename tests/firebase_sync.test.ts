/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Unit tests for Firebase sync pure helpers, 10s debouncer, guest-to-account merge,
 * Storage path helper, and subscription verifyPurchase() stub.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DebouncedFirestoreWriter,
  MIN_WRITE_INTERVAL_MS,
  buildBookmarkDoc,
  buildProgressDoc,
  mergeGuestStateWithRemote,
  pickNewerByUpdatedAt,
  sanitizeDocId,
  sanitizeSettingsMap,
} from '../src/lib/firebaseSync.ts';
import { getStorageImagePath, sanitizeStorageImageId } from '../src/lib/firebaseStorage.ts';
import { verifyPurchase } from '../src/services/subscription.ts';

test('MIN_WRITE_INTERVAL_MS enforces max 1 write per 10s per document', () => {
  assert.equal(MIN_WRITE_INTERVAL_MS, 10_000);
});

test('pickNewerByUpdatedAt applies last-write-wins strictly by updatedAt', () => {
  const older = { storyId: 'yarub', updatedAt: '2026-01-01T00:00:00.000Z', scrollPos: 10 };
  const newer = { storyId: 'yarub', updatedAt: '2026-01-02T00:00:00.000Z', scrollPos: 40 };
  assert.equal(pickNewerByUpdatedAt(older, newer), newer);
  assert.equal(pickNewerByUpdatedAt(newer, older), newer);
  assert.equal(pickNewerByUpdatedAt(older, undefined), older);
  assert.equal(pickNewerByUpdatedAt(undefined, newer), newer);
});

test('mergeGuestStateWithRemote preserves all guest favorites and applies LWW for progress/bookmarks/settings', () => {
  const merged = mergeGuestStateWithRemote(
    {
      favorites: ['yarub-ibn-qahtan', 'myth-ghul'],
      progress: [
        {
          storyId: 'yarub-ibn-qahtan',
          chapterId: 'ch-2',
          scrollPos: 120,
          updatedAt: '2026-05-02T10:00:00.000Z',
        },
        {
          storyId: 'myth-irm',
          chapterId: 'ch-1',
          scrollPos: 30,
          updatedAt: '2026-05-01T10:00:00.000Z',
        },
      ],
      bookmarks: [
        {
          id: 'bm-local',
          storyId: 'yarub-ibn-qahtan',
          chapterId: 'ch-1',
          blockIndex: 4,
          note: 'Local note',
          createdAt: '2026-05-01T00:00:00.000Z',
          updatedAt: '2026-05-01T00:00:00.000Z',
        },
      ],
      settings: {
        language: 'ar',
        fontSize: 'lg',
        updatedAt: '2026-05-03T00:00:00.000Z',
      },
    },
    {
      favorites: ['myth-anqa', 'myth-ghul'],
      progress: {
        'yarub-ibn-qahtan': {
          storyId: 'yarub-ibn-qahtan',
          chapterId: 'ch-1',
          scrollPos: 10,
          updatedAt: '2026-05-01T00:00:00.000Z',
        },
        'myth-anqa': {
          storyId: 'myth-anqa',
          chapterId: 'ch-3',
          scrollPos: 99,
          updatedAt: '2026-05-02T00:00:00.000Z',
        },
      },
      bookmarks: {
        'bm-remote': {
          id: 'bm-remote',
          storyId: 'myth-anqa',
          chapterId: 'ch-2',
          blockIndex: 1,
          createdAt: '2026-05-01T00:00:00.000Z',
          updatedAt: '2026-05-01T00:00:00.000Z',
        },
      },
      settings: {
        language: 'en',
        fontSize: 'md',
        updatedAt: '2026-05-01T00:00:00.000Z',
      },
    }
  );

  assert.deepEqual(
    new Set(merged.favorites),
    new Set(['myth-anqa', 'myth-ghul', 'yarub-ibn-qahtan'])
  );
  assert.equal(merged.progress['yarub-ibn-qahtan'].chapterId, 'ch-2');
  assert.equal(merged.progress['myth-irm'].scrollPos, 30);
  assert.equal(merged.progress['myth-anqa'].scrollPos, 99);
  assert.ok(merged.bookmarks['bm-local']);
  assert.ok(merged.bookmarks['bm-remote']);
  assert.equal(merged.settings.language, 'ar');
  assert.equal(merged.settings.fontSize, 'lg');
});

test('DebouncedFirestoreWriter limits writes to once per 10s per doc and skips no-op duplicates', async () => {
  let fakeNow = 1000;
  let calls = 0;
  const writer = new DebouncedFirestoreWriter(10_000, () => fakeNow);

  const first = writer.schedule('prog:u1:yarub', { scrollPos: 1 }, async () => {
    calls++;
  });
  assert.equal(first, true);
  await Promise.resolve();
  assert.equal(calls, 1);

  // Identical payload should be skipped as no-op
  const dup = writer.schedule('prog:u1:yarub', { scrollPos: 1 }, async () => {
    calls++;
  });
  assert.equal(dup, false);
  assert.equal(calls, 1);

  // Changed payload within 10s should be queued, not immediately executed
  fakeNow = 2000;
  const queued = writer.schedule('prog:u1:yarub', { scrollPos: 5 }, async () => {
    calls++;
  });
  assert.equal(queued, true);
  assert.equal(calls, 1);
  assert.equal(writer.getPendingCount(), 1);

  await writer.flushAll();
  assert.equal(calls, 2);
  assert.equal(writer.getPendingCount(), 0);
});

test('sanitizers enforce blueprint field bounds and safe IDs', () => {
  assert.equal(sanitizeDocId('../evil/path?x=1'), '..-evil-path-x-1');
  assert.equal(sanitizeStorageImageId('yarub hero!'), 'yarub-hero-');
  assert.equal(getStorageImagePath('yarub-hero'), 'images/yarub-hero.jpg');

  const prog = buildProgressDoc({
    storyId: 's'.repeat(100),
    chapterId: 'ch-1',
    scrollPos: -10,
    progressPercent: 140,
    updatedAt: '2026-05-01T00:00:00.000Z',
  });
  assert.equal(prog.storyId.length, 64);
  assert.equal(prog.scrollPos, 0);
  assert.equal(prog.progressPercent, 100);

  const bm = buildBookmarkDoc({
    id: 'bm-1',
    storyId: 'yarub-ibn-qahtan',
    chapterId: 'ch-1',
    blockIndex: -3,
    note: 'n'.repeat(1500),
    createdAt: '2026-05-01T00:00:00.000Z',
  });
  assert.equal(bm.blockIndex, 0);
  assert.equal(bm.note?.length, 1000);

  const settings = sanitizeSettingsMap({
    language: 'ar',
    fontSize: 'lg',
    ttsVoice: 'male',
    filter: 'all',
  });
  assert.equal(settings.language, 'ar');
  assert.ok(settings.updatedAt);
});

test('verifyPurchase stub explicitly reports non-verified stub status', async () => {
  const emptyRes = await verifyPurchase('');
  assert.equal(emptyRes.verified, false);
  assert.equal(emptyRes.source, 'stub');

  const tokenRes = await verifyPurchase('sample-play-token', 'premium_monthly');
  assert.equal(tokenRes.verified, false);
  assert.equal(tokenRes.source, 'stub');
  assert.match(tokenRes.note, /Blaze plan/i);
});

test('isOfflineFirestoreError detects 10s backend timeout and offline messages cleanly', async () => {
  const { isOfflineFirestoreError } = await import('../src/lib/firebase.ts');
  assert.equal(
    isOfflineFirestoreError(
      new Error(
        "@firebase/firestore: Firestore (13.2.0): Could not reach Cloud Firestore backend. Backend didn't respond within 10 seconds."
      )
    ),
    true
  );
  assert.equal(
    isOfflineFirestoreError(new Error('Failed to get document because the client is offline.')),
    true
  );
  assert.equal(
    isOfflineFirestoreError(new Error('Firestore backend connection timed out.')),
    true
  );
  assert.equal(
    isOfflineFirestoreError(new Error('Missing or insufficient permissions.')),
    false
  );
});

