/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pure sync helpers, 10s per-document write debouncer, last-write-wins merge logic,
 * and Firestore read/write helpers for Mustakshif user data under users/{uid}.
 *
 * Story prose and packs NEVER live in Firestore (static JSON only).
 */

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  type Firestore,
} from '@firebase/firestore';
import {
  OperationType,
  getFirebaseDb,
  handleFirestoreError,
  testConnection,
} from './firebase';

export const MIN_WRITE_INTERVAL_MS = 10_000;

export interface CloudUserSettings {
  language?: string;
  fontSize?: string;
  ttsVoice?: string;
  filter?: string;
  updatedAt?: string;
}

export interface CloudProgressDoc {
  storyId: string;
  chapterId: string;
  scrollPos: number;
  chapterIndex?: number;
  chapterTitle?: string;
  progressPercent?: number;
  updatedAt: string;
}

export interface CloudBookmarkDoc {
  id: string;
  storyId: string;
  chapterId: string;
  blockIndex: number;
  note?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface CloudFavoriteDoc {
  id: string;
  kind?: 'story' | 'entity';
  createdAt: string;
  updatedAt?: string;
}

export interface CloudEntitlementDoc {
  active: boolean;
  plan?: string;
  expiresAt?: string | null;
  source: 'play' | 'manual';
  updatedAt: string;
}

export interface CloudContentIndexDoc {
  version: string;
  packs: Array<{ id: string; version?: string; title?: string }>;
  updatedAt: string;
}

export interface LocalGuestSnapshot {
  favorites: string[];
  progress: CloudProgressDoc[];
  bookmarks: CloudBookmarkDoc[];
  settings: CloudUserSettings;
}

export interface MergedUserState {
  favorites: string[];
  progress: Record<string, CloudProgressDoc>;
  bookmarks: Record<string, CloudBookmarkDoc>;
  settings: CloudUserSettings;
}

function clampString(val: string | undefined, maxLen: number): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

export function sanitizeDocId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_\-:.]/g, '-');
  return cleaned.slice(0, 128) || 'item';
}

export function parseUpdatedAtMs(value?: string | number | null): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

/**
 * Last-write-wins comparator based on updatedAt timestamp.
 */
export function pickNewerByUpdatedAt<T extends { updatedAt?: string }>(
  localItem: T | undefined,
  remoteItem: T | undefined
): T | undefined {
  if (!localItem) return remoteItem;
  if (!remoteItem) return localItem;
  const localMs = parseUpdatedAtMs(localItem.updatedAt);
  const remoteMs = parseUpdatedAtMs(remoteItem.updatedAt);
  return localMs >= remoteMs ? localItem : remoteItem;
}

export function sanitizeSettingsMap(input: CloudUserSettings): CloudUserSettings {
  const out: CloudUserSettings = {};
  const language = clampString(input.language, 16);
  const fontSize = clampString(input.fontSize, 16);
  const ttsVoice = clampString(input.ttsVoice, 32);
  const filter = clampString(input.filter, 64);
  const updatedAt = clampString(input.updatedAt, 64) ?? new Date().toISOString();
  if (language) out.language = language;
  if (fontSize) out.fontSize = fontSize;
  if (ttsVoice) out.ttsVoice = ttsVoice;
  if (filter) out.filter = filter;
  out.updatedAt = updatedAt;
  return out;
}

export function buildProgressDoc(input: CloudProgressDoc): CloudProgressDoc {
  const safeScroll = Number.isFinite(input.scrollPos) && input.scrollPos >= 0 ? input.scrollPos : 0;
  const docOut: CloudProgressDoc = {
    storyId: clampString(input.storyId, 64) || 'unknown',
    chapterId: clampString(input.chapterId, 128) || '0',
    scrollPos: Math.round(safeScroll * 100) / 100,
    updatedAt: clampString(input.updatedAt, 64) || new Date().toISOString(),
  };
  if (typeof input.chapterIndex === 'number' && Number.isFinite(input.chapterIndex) && input.chapterIndex >= 0) {
    docOut.chapterIndex = Math.round(input.chapterIndex);
  }
  const title = clampString(input.chapterTitle, 160);
  if (title) docOut.chapterTitle = title;
  if (
    typeof input.progressPercent === 'number' &&
    Number.isFinite(input.progressPercent)
  ) {
    docOut.progressPercent = Math.min(100, Math.max(0, Math.round(input.progressPercent)));
  }
  return docOut;
}

export function buildBookmarkDoc(input: CloudBookmarkDoc): CloudBookmarkDoc {
  const now = new Date().toISOString();
  const out: CloudBookmarkDoc = {
    id: sanitizeDocId(input.id),
    storyId: clampString(input.storyId, 64) || 'unknown',
    chapterId: clampString(input.chapterId, 128) || '0',
    blockIndex:
      typeof input.blockIndex === 'number' && Number.isFinite(input.blockIndex) && input.blockIndex >= 0
        ? Math.round(input.blockIndex)
        : 0,
    createdAt: clampString(input.createdAt, 64) || now,
    updatedAt: clampString(input.updatedAt, 64) || now,
  };
  const note = clampString(input.note, 1000);
  if (note) out.note = note;
  return out;
}

export function buildFavoriteDoc(
  id: string,
  kind: 'story' | 'entity' = 'story',
  createdAt?: string
): CloudFavoriteDoc {
  const now = new Date().toISOString();
  return {
    id: sanitizeDocId(id),
    kind,
    createdAt: clampString(createdAt, 64) || now,
    updatedAt: now,
  };
}

/**
 * Merges local guest data with remote account state without data loss.
 * - Favorites: union (deduplicated)
 * - Progress: last-write-wins by updatedAt
 * - Bookmarks: union, last-write-wins per id
 * - Settings: last-write-wins by updatedAt
 */
export function mergeGuestStateWithRemote(
  local: LocalGuestSnapshot,
  remote: {
    favorites: string[];
    progress: Record<string, CloudProgressDoc>;
    bookmarks: Record<string, CloudBookmarkDoc>;
    settings?: CloudUserSettings;
  }
): MergedUserState {
  const favSet = new Set<string>();
  for (const id of remote.favorites) {
    if (id?.trim()) favSet.add(id.trim());
  }
  for (const id of local.favorites) {
    if (id?.trim()) favSet.add(id.trim());
  }

  const progress: Record<string, CloudProgressDoc> = { ...remote.progress };
  for (const p of local.progress) {
    const winner = pickNewerByUpdatedAt(p, progress[p.storyId]);
    if (winner) progress[p.storyId] = winner;
  }

  const bookmarks: Record<string, CloudBookmarkDoc> = { ...remote.bookmarks };
  for (const b of local.bookmarks) {
    const winner = pickNewerByUpdatedAt(b, bookmarks[b.id]);
    if (winner) bookmarks[b.id] = winner;
  }

  const settings = pickNewerByUpdatedAt(local.settings, remote.settings) ?? {};

  return {
    favorites: Array.from(favSet),
    progress,
    bookmarks,
    settings,
  };
}

interface PendingWrite {
  serialized: string;
  run: () => Promise<void>;
  timer: ReturnType<typeof setTimeout> | null;
}

/**
 * Guarantees at most 1 Firestore write per `minIntervalMs` (default 10s) per document key,
 * and skips identical consecutive payloads (no-op suppression).
 */
export class DebouncedFirestoreWriter {
  private readonly minIntervalMs: number;
  private readonly lastWrittenAt = new Map<string, number>();
  private readonly lastWrittenPayload = new Map<string, string>();
  private readonly pending = new Map<string, PendingWrite>();
  private readonly nowFn: () => number;

  constructor(minIntervalMs = MIN_WRITE_INTERVAL_MS, nowFn: () => number = () => Date.now()) {
    this.minIntervalMs = minIntervalMs;
    this.nowFn = nowFn;
  }

  schedule(docKey: string, payload: unknown, executor: () => Promise<void>): boolean {
    const serialized = JSON.stringify(payload);
    if (this.lastWrittenPayload.get(docKey) === serialized && !this.pending.has(docKey)) {
      return false;
    }

    const existing = this.pending.get(docKey);
    if (existing?.timer) {
      clearTimeout(existing.timer);
    }

    const lastAt = this.lastWrittenAt.get(docKey) ?? 0;
    const elapsed = this.nowFn() - lastAt;
    const waitMs = lastAt === 0 || elapsed >= this.minIntervalMs ? 0 : this.minIntervalMs - elapsed;

    const entry: PendingWrite = {
      serialized,
      run: async () => {
        this.pending.delete(docKey);
        this.lastWrittenAt.set(docKey, this.nowFn());
        this.lastWrittenPayload.set(docKey, serialized);
        await executor();
      },
      timer: null,
    };

    this.pending.set(docKey, entry);

    if (waitMs === 0) {
      void entry.run().catch((err) => {
        console.warn(`[FirebaseSync] Write failed for ${docKey}:`, err);
      });
    } else {
      entry.timer = setTimeout(() => {
        void entry.run().catch((err) => {
          console.warn(`[FirebaseSync] Delayed write failed for ${docKey}:`, err);
        });
      }, waitMs);
    }
    return true;
  }

  getPendingCount(): number {
    return this.pending.size;
  }

  async flushAll(): Promise<void> {
    const items = Array.from(this.pending.values());
    for (const item of items) {
      if (item.timer) clearTimeout(item.timer);
      item.timer = null;
    }
    this.pending.clear();
    await Promise.allSettled(items.map((item) => item.run()));
  }

  cancelAll(): void {
    for (const item of this.pending.values()) {
      if (item.timer) clearTimeout(item.timer);
    }
    this.pending.clear();
  }
}

export async function checkIsAdminInConfig(uid: string): Promise<boolean> {
  if (!uid) return false;
  try {
    const db = getFirebaseDb();
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function ensureUserProfileDoc(
  uid: string,
  meta: {
    displayName?: string | null;
    email?: string | null;
    photoURL?: string | null;
    isAnonymous?: boolean;
    settings?: CloudUserSettings;
  },
  db: Firestore = getFirebaseDb()
): Promise<CloudUserSettings | undefined> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const now = new Date().toISOString();
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      const payload: Record<string, unknown> = {
        uid,
        isAnonymous: Boolean(meta.isAnonymous),
        createdAt: now,
        updatedAt: now,
      };
      const dn = clampString(meta.displayName ?? undefined, 100);
      const em = clampString(meta.email ?? undefined, 150);
      const pu = clampString(meta.photoURL ?? undefined, 500);
      if (dn) payload.displayName = dn;
      if (em) payload.email = em;
      if (pu) payload.photoURL = pu;
      if (meta.settings) payload.settings = sanitizeSettingsMap(meta.settings);
      await setDoc(ref, payload);
      return meta.settings;
    }

    const existingData = existing.data() as {
      createdAt?: string;
      settings?: CloudUserSettings;
    };
    const updatePayload: Record<string, unknown> = {
      uid,
      isAnonymous: Boolean(meta.isAnonymous),
      createdAt: existingData.createdAt || now,
      updatedAt: now,
    };
    const dn = clampString(meta.displayName ?? undefined, 100);
    const em = clampString(meta.email ?? undefined, 150);
    const pu = clampString(meta.photoURL ?? undefined, 500);
    if (dn) updatePayload.displayName = dn;
    if (em) updatePayload.email = em;
    if (pu) updatePayload.photoURL = pu;
    const mergedSettings = meta.settings
      ? pickNewerByUpdatedAt(sanitizeSettingsMap(meta.settings), existingData.settings)
      : existingData.settings;
    if (mergedSettings) {
      updatePayload.settings = sanitizeSettingsMap(mergedSettings);
    }
    await setDoc(ref, updatePayload, { merge: true });
    return mergedSettings;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchUserRemoteData(
  uid: string,
  db: Firestore = getFirebaseDb()
): Promise<{
  favorites: string[];
  progress: Record<string, CloudProgressDoc>;
  bookmarks: Record<string, CloudBookmarkDoc>;
  settings?: CloudUserSettings;
  entitlement: CloudEntitlementDoc | null;
}> {
  const favorites: string[] = [];
  const progress: Record<string, CloudProgressDoc> = {};
  const bookmarks: Record<string, CloudBookmarkDoc> = {};
  let settings: CloudUserSettings | undefined;
  let entitlement: CloudEntitlementDoc | null = null;

  try {
    const profileSnap = await getDoc(doc(db, 'users', uid));
    if (profileSnap.exists()) {
      settings = profileSnap.data()?.settings as CloudUserSettings | undefined;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }

  try {
    const favSnap = await getDocs(queryLimit(collection(db, 'users', uid, 'favorites'), 500));
    favSnap.forEach((d) => {
      const data = d.data() as CloudFavoriteDoc;
      if (data?.id) favorites.push(data.id);
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/favorites`);
  }

  try {
    const progSnap = await getDocs(queryLimit(collection(db, 'users', uid, 'progress'), 200));
    progSnap.forEach((d) => {
      const data = d.data() as CloudProgressDoc;
      if (data?.storyId) progress[data.storyId] = data;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/progress`);
  }

  try {
    const bmSnap = await getDocs(queryLimit(collection(db, 'users', uid, 'bookmarks'), 300));
    bmSnap.forEach((d) => {
      const data = d.data() as CloudBookmarkDoc;
      if (d.id) bookmarks[d.id] = { ...data, id: data.id || d.id };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/bookmarks`);
  }

  entitlement = await fetchUserEntitlement(uid, db);

  return { favorites, progress, bookmarks, settings, entitlement };
}

function queryLimit(ref: ReturnType<typeof collection>, max: number) {
  return query(ref, limit(max));
}

export async function writeUserProgress(
  uid: string,
  input: CloudProgressDoc,
  db: Firestore = getFirebaseDb()
): Promise<void> {
  const clean = buildProgressDoc(input);
  const path = `users/${uid}/progress/${clean.storyId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'progress', sanitizeDocId(clean.storyId)), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function writeUserFavorite(
  uid: string,
  itemId: string,
  kind: 'story' | 'entity' = 'story',
  db: Firestore = getFirebaseDb()
): Promise<void> {
  const safeId = sanitizeDocId(itemId);
  const path = `users/${uid}/favorites/${safeId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'favorites', safeId), buildFavoriteDoc(safeId, kind));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function removeUserFavorite(
  uid: string,
  itemId: string,
  db: Firestore = getFirebaseDb()
): Promise<void> {
  const safeId = sanitizeDocId(itemId);
  const path = `users/${uid}/favorites/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'favorites', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function writeUserBookmark(
  uid: string,
  input: CloudBookmarkDoc,
  db: Firestore = getFirebaseDb()
): Promise<void> {
  const clean = buildBookmarkDoc(input);
  const path = `users/${uid}/bookmarks/${clean.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'bookmarks', clean.id), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function removeUserBookmark(
  uid: string,
  bookmarkId: string,
  db: Firestore = getFirebaseDb()
): Promise<void> {
  const safeId = sanitizeDocId(bookmarkId);
  const path = `users/${uid}/bookmarks/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'bookmarks', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function writeUserSettings(
  uid: string,
  settings: CloudUserSettings,
  db: Firestore = getFirebaseDb()
): Promise<void> {
  const path = `users/${uid}`;
  const clean = sanitizeSettingsMap(settings);
  try {
    await setDoc(
      doc(db, 'users', uid),
      {
        uid,
        settings: clean,
        updatedAt: clean.updatedAt || new Date().toISOString(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

/**
 * Fetches owner read-only entitlement cache (written only by admin/server).
 */
export async function fetchUserEntitlement(
  uid: string,
  db: Firestore = getFirebaseDb()
): Promise<CloudEntitlementDoc | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'entitlement', 'current'));
    if (!snap.exists()) return null;
    return snap.data() as CloudEntitlementDoc;
  } catch {
    return null;
  }
}

/**
 * Optional read-only pack version index check (never stores story text).
 */
export async function checkContentIndexVersion(
  db: Firestore = getFirebaseDb()
): Promise<CloudContentIndexDoc | null> {
  try {
    const snap = await getDoc(doc(db, 'content', 'index'));
    if (!snap.exists()) return null;
    return snap.data() as CloudContentIndexDoc;
  } catch {
    return null;
  }
}

export interface RulesSelfTestCase {
  id: string;
  role: 'signed-out' | 'user' | 'admin';
  label: string;
  expected: 'allow' | 'deny';
  status: 'pass' | 'fail' | 'skipped';
  detail: string;
}

export interface FirebaseDiagnosticsResult {
  connected: boolean;
  connectionDetail: string;
  latencyMs: number;
  readWriteTest: {
    status: 'pass' | 'fail' | 'skipped';
    detail: string;
  };
  rulesOwnDoc: {
    status: 'pass' | 'fail' | 'skipped';
    detail: string;
  };
  rulesOtherUidDenied: {
    status: 'pass' | 'fail' | 'skipped';
    detail: string;
  };
  rulesEntitlementWriteDenied: {
    status: 'pass' | 'fail' | 'skipped';
    detail: string;
  };
  rulesCloudImageWriteDenied: {
    status: 'pass' | 'fail' | 'skipped';
    detail: string;
  };
  cloudImagesIndex: {
    status: 'pass' | 'fail' | 'skipped';
    version: number | null;
    count: number;
    detail: string;
  };
  rulesSelfTest: RulesSelfTestCase[];
  contentIndexVersion: string | null;
}

function makeSelfTestImageDoc() {
  return {
    dataBase64: 'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
    mime: 'image/webp' as const,
    width: 1,
    height: 1,
    size: 42,
    version: 1,
    updatedAt: new Date().toISOString(),
  };
}

function isPermissionDeniedMsg(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /permission|insufficient/i.test(msg);
}

/**
 * Runs the /debug "Firebase check" test suite & role-aware Rules Self-Test live against Firestore.
 */
export async function runFirebaseDiagnosticsTest(
  uid: string | null,
  isAdmin: boolean
): Promise<FirebaseDiagnosticsResult> {
  const conn = await testConnection();
  const contentIndex = await checkContentIndexVersion().catch(() => null);
  const db = getFirebaseDb();
  const rulesSelfTest: RulesSelfTestCase[] = [];

  // Public single-read probe of /imageIndex/catalog
  let cloudImagesIndex: FirebaseDiagnosticsResult['cloudImagesIndex'] = {
    status: 'skipped',
    version: null,
    count: 0,
    detail: 'Not checked',
  };
  try {
    const idxSnap = await getDoc(doc(db, 'imageIndex', 'catalog'));
    if (idxSnap.exists()) {
      const data = idxSnap.data() as { version?: number; entries?: Record<string, unknown> };
      const count =
        data?.entries && typeof data.entries === 'object' ? Object.keys(data.entries).length : 0;
      const version = typeof data?.version === 'number' ? data.version : 1;
      cloudImagesIndex = {
        status: 'pass',
        version,
        count,
        detail: `imageIndex/catalog v${version} (${count} cloud images).`,
      };
    } else {
      cloudImagesIndex = {
        status: 'pass',
        version: null,
        count: 0,
        detail: 'imageIndex/catalog empty (no cloud images uploaded yet).',
      };
    }
  } catch (err) {
    cloudImagesIndex = {
      status: 'fail',
      version: null,
      count: 0,
      detail: err instanceof Error ? err.message : String(err),
    };
  }

  // Case 1: Signed-out visitor reads imageIndex/catalog (should succeed)
  if (!uid) {
    rulesSelfTest.push({
      id: 'signed-out-read-catalog',
      role: 'signed-out',
      label: 'Read imageIndex/catalog',
      expected: 'allow',
      status: cloudImagesIndex.status,
      detail:
        cloudImagesIndex.status === 'pass'
          ? 'Allowed as expected.'
          : cloudImagesIndex.detail,
    });

    // Case 2: Signed-out visitor tries to write images/selftest-probe (should fail)
    try {
      await setDoc(doc(db, 'images', 'selftest-probe'), makeSelfTestImageDoc());
      rulesSelfTest.push({
        id: 'signed-out-write-image',
        role: 'signed-out',
        label: 'Write images/selftest-probe',
        expected: 'deny',
        status: 'fail',
        detail: 'SECURITY FAIL: Signed-out write succeeded!',
      });
    } catch (err) {
      rulesSelfTest.push({
        id: 'signed-out-write-image',
        role: 'signed-out',
        label: 'Write images/selftest-probe',
        expected: 'deny',
        status: isPermissionDeniedMsg(err) ? 'pass' : 'fail',
        detail: isPermissionDeniedMsg(err)
          ? 'Denied as expected (permission-denied).'
          : err instanceof Error ? err.message : String(err),
      });
    }

    // Case 3: Signed-out visitor tries to read another user's users/{uid} (should fail)
    let otherUidDeniedStatus: 'pass' | 'fail' = 'fail';
    let otherUidDeniedDetail = 'SECURITY FAIL: Signed-out read succeeded!';
    try {
      await getDoc(doc(db, 'users', 'selftest-other-uid'));
    } catch (err) {
      if (isPermissionDeniedMsg(err)) {
        otherUidDeniedStatus = 'pass';
        otherUidDeniedDetail = 'Denied as expected (permission-denied).';
      } else {
        otherUidDeniedDetail = err instanceof Error ? err.message : String(err);
      }
    }
    rulesSelfTest.push({
      id: 'signed-out-read-user',
      role: 'signed-out',
      label: 'Read users/selftest-other-uid',
      expected: 'deny',
      status: otherUidDeniedStatus,
      detail: otherUidDeniedDetail,
    });

    // Remaining cases require sign-in
    rulesSelfTest.push(
      {
        id: 'user-write-own',
        role: 'user',
        label: 'Write own users/{uid}',
        expected: 'allow',
        status: 'skipped',
        detail: 'Sign in as a normal user to run.',
      },
      {
        id: 'user-write-image',
        role: 'user',
        label: 'Write images/selftest-probe',
        expected: 'deny',
        status: 'skipped',
        detail: 'Sign in as a normal user to run.',
      },
      {
        id: 'admin-write-image',
        role: 'admin',
        label: 'Write images/selftest-admin-probe',
        expected: 'allow',
        status: 'skipped',
        detail: 'Sign in with an UID in admins/{uid} to run.',
      }
    );

    return {
      connected: conn.ok,
      connectionDetail: conn.detail,
      latencyMs: conn.latencyMs,
      readWriteTest: { status: 'skipped', detail: 'Sign in (Google or Guest) to test R/W.' },
      rulesOwnDoc: { status: 'skipped', detail: 'Sign in required.' },
      rulesOtherUidDenied: { status: otherUidDeniedStatus, detail: otherUidDeniedDetail },
      rulesEntitlementWriteDenied: { status: 'skipped', detail: 'Sign in required.' },
      rulesCloudImageWriteDenied: { status: 'skipped', detail: 'Sign in required.' },
      cloudImagesIndex,
      rulesSelfTest,
      contentIndexVersion: contentIndex?.version ?? null,
    };
  }

  let readWriteTest: FirebaseDiagnosticsResult['readWriteTest'] = {
    status: 'fail',
    detail: 'Not run',
  };
  let rulesOwnDoc: FirebaseDiagnosticsResult['rulesOwnDoc'] = {
    status: 'fail',
    detail: 'Not run',
  };
  let rulesOtherUidDenied: FirebaseDiagnosticsResult['rulesOtherUidDenied'] = {
    status: 'fail',
    detail: 'Not run',
  };
  let rulesEntitlementWriteDenied: FirebaseDiagnosticsResult['rulesEntitlementWriteDenied'] = {
    status: 'skipped',
    detail: isAdmin ? 'Skipped (signed in as admin).' : 'Not run',
  };
  let rulesCloudImageWriteDenied: FirebaseDiagnosticsResult['rulesCloudImageWriteDenied'] = {
    status: 'skipped',
    detail: isAdmin ? 'Skipped (signed in as admin).' : 'Not run',
  };

  // Signed-out cases marked skipped while signed in
  rulesSelfTest.push(
    {
      id: 'signed-out-read-catalog',
      role: 'signed-out',
      label: 'Read imageIndex/catalog',
      expected: 'allow',
      status: cloudImagesIndex.status,
      detail:
        cloudImagesIndex.status === 'pass'
          ? 'Allowed (sign out to test as anonymous visitor).'
          : cloudImagesIndex.detail,
    },
    {
      id: 'signed-out-write-image',
      role: 'signed-out',
      label: 'Write images/selftest-probe',
      expected: 'deny',
      status: 'skipped',
      detail: 'Sign out to run signed-out check.',
    },
    {
      id: 'signed-out-read-user',
      role: 'signed-out',
      label: 'Read users/selftest-other-uid',
      expected: 'deny',
      status: 'skipped',
      detail: 'Sign out to run signed-out check.',
    }
  );

  // 1. Own doc read/write test (users/{uid}/_syncTest/ping)
  try {
    const marker = `ping-${Date.now()}`;
    const testRef = doc(db, 'users', uid, '_syncTest', 'ping');
    await setDoc(testRef, { value: marker, updatedAt: new Date().toISOString() });
    const snap = await getDoc(testRef);
    const val = snap.exists() ? (snap.data()?.value as string) : null;
    if (val === marker) {
      readWriteTest = { status: 'pass', detail: `Write & read matched (${marker}).` };
      rulesOwnDoc = { status: 'pass', detail: `users/${uid}/_syncTest/ping allowed.` };
    } else {
      readWriteTest = { status: 'fail', detail: 'Read back mismatch.' };
      rulesOwnDoc = { status: 'fail', detail: 'Read back mismatch.' };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    readWriteTest = { status: 'fail', detail: msg };
    rulesOwnDoc = { status: 'fail', detail: msg };
  }

  // 2. Other UID denied check (users/__other_uid_probe__/_syncTest/ping)
  try {
    await getDoc(doc(db, 'users', '__other_uid_probe__', '_syncTest', 'ping'));
    rulesOtherUidDenied = {
      status: 'fail',
      detail: 'SECURITY WARNING: Reading another UID succeeded!',
    };
  } catch (err) {
    if (isPermissionDeniedMsg(err)) {
      rulesOtherUidDenied = { status: 'pass', detail: 'Denied as expected (permission-denied).' };
    } else {
      rulesOtherUidDenied = {
        status: 'fail',
        detail: `Unexpected error: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  // 3. Normal user vs admin cases
  if (!isAdmin) {
    // Owner entitlement write denied check
    try {
      await setDoc(doc(db, 'users', uid, 'entitlement', 'current'), {
        active: true,
        source: 'manual',
        updatedAt: new Date().toISOString(),
      });
      rulesEntitlementWriteDenied = {
        status: 'fail',
        detail: 'SECURITY WARNING: Non-admin write to entitlement succeeded!',
      };
    } catch (err) {
      if (isPermissionDeniedMsg(err)) {
        rulesEntitlementWriteDenied = {
          status: 'pass',
          detail: 'Owner write denied as expected (read-only).',
        };
      } else {
        rulesEntitlementWriteDenied = {
          status: 'fail',
          detail: `Unexpected error: ${err instanceof Error ? err.message : String(err)}`,
        };
      }
    }

    // Non-admin write to /images/selftest-probe (should fail)
    try {
      await setDoc(doc(db, 'images', 'selftest-probe'), makeSelfTestImageDoc());
      rulesCloudImageWriteDenied = {
        status: 'fail',
        detail: 'SECURITY WARNING: Non-admin write to images succeeded!',
      };
    } catch (err) {
      if (isPermissionDeniedMsg(err)) {
        rulesCloudImageWriteDenied = {
          status: 'pass',
          detail: 'Non-admin write denied as expected (admin-only).',
        };
      } else {
        rulesCloudImageWriteDenied = {
          status: 'fail',
          detail: `Unexpected error: ${err instanceof Error ? err.message : String(err)}`,
        };
      }
    }

    rulesSelfTest.push(
      {
        id: 'user-write-own',
        role: 'user',
        label: 'Write own users/{uid}',
        expected: 'allow',
        status: rulesOwnDoc.status,
        detail: rulesOwnDoc.detail,
      },
      {
        id: 'user-write-image',
        role: 'user',
        label: 'Write images/selftest-probe',
        expected: 'deny',
        status: rulesCloudImageWriteDenied.status,
        detail: rulesCloudImageWriteDenied.detail,
      },
      {
        id: 'admin-write-image',
        role: 'admin',
        label: 'Write images/selftest-admin-probe',
        expected: 'allow',
        status: 'skipped',
        detail: 'Sign in with an UID in admins/{uid} to run.',
      }
    );
  } else {
    // Admin write test (writes & immediately deletes images/selftest-admin-probe)
    let adminWriteStatus: 'pass' | 'fail' = 'fail';
    let adminWriteDetail = 'Not run';
    try {
      const probeRef = doc(db, 'images', 'selftest-admin-probe');
      await setDoc(probeRef, makeSelfTestImageDoc());
      await deleteDoc(probeRef);
      adminWriteStatus = 'pass';
      adminWriteDetail = 'Admin write + cleanup succeeded on images/selftest-admin-probe.';
    } catch (err) {
      adminWriteStatus = 'fail';
      adminWriteDetail = err instanceof Error ? err.message : String(err);
    }

    rulesSelfTest.push(
      {
        id: 'user-write-own',
        role: 'user',
        label: 'Write own users/{uid}',
        expected: 'allow',
        status: rulesOwnDoc.status,
        detail: `${rulesOwnDoc.detail} (running as admin session)`,
      },
      {
        id: 'user-write-image',
        role: 'user',
        label: 'Write images/selftest-probe',
        expected: 'deny',
        status: 'skipped',
        detail: 'Sign in as a non-admin user to verify denial.',
      },
      {
        id: 'admin-write-image',
        role: 'admin',
        label: 'Write images/selftest-admin-probe',
        expected: 'allow',
        status: adminWriteStatus,
        detail: adminWriteDetail,
      }
    );
  }

  return {
    connected: conn.ok,
    connectionDetail: conn.detail,
    latencyMs: conn.latencyMs,
    readWriteTest,
    rulesOwnDoc,
    rulesOtherUidDenied,
    rulesEntitlementWriteDenied,
    rulesCloudImageWriteDenied,
    cloudImagesIndex,
    rulesSelfTest,
    contentIndexVersion: contentIndex?.version ?? null,
  };
}
