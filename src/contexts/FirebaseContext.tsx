/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Client-side React Context for Firebase Auth (Google + Anonymous Guest),
 * Firestore user sync (10s debounced writes, last-write-wins, guest-to-account merge),
 * online/offline status, admin status, and read-only entitlement cache.
 *
 * Reading free chapters NEVER requires sign-in. Sign-out keeps all local cache intact.
 */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  signOut,
  type User,
} from '@firebase/auth';
import {
  getFirebaseAuth,
  isFirebaseConfigured,
  isOfflineFirestoreError,
  syncFirestoreNetworkState,
  testConnection,
  type ConnectionCheckResult,
} from '../lib/firebase';
import {
  DebouncedFirestoreWriter,
  checkIsAdminInConfig,
  ensureUserProfileDoc,
  fetchUserEntitlement,
  fetchUserRemoteData,
  mergeGuestStateWithRemote,
  parseUpdatedAtMs,
  removeUserFavorite,
  writeUserBookmark,
  writeUserFavorite,
  writeUserProgress,
  writeUserSettings,
  type CloudBookmarkDoc,
  type CloudEntitlementDoc,
  type CloudProgressDoc,
  type CloudUserSettings,
  type LocalGuestSnapshot,
} from '../lib/firebaseSync';
import { storage, type FontSize } from '../data/storage';
import i18n, { normalizeLang } from '../i18n';

export interface FirebaseContextValue {
  configured: boolean;
  authReady: boolean;
  user: User | null;
  isGuest: boolean;
  isAdmin: boolean;
  isOnline: boolean;
  connectionStatus: ConnectionCheckResult | null;
  entitlement: CloudEntitlementDoc | null;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  lastSyncAt: string | null;
  lastError: string | null;
  signInWithGoogle: () => Promise<{ ok: boolean; error?: string }>;
  signInAsGuest: () => Promise<{ ok: boolean; error?: string }>;
  signOutKeepLocal: () => Promise<void>;
  syncNow: () => Promise<void>;
  queueFavoriteSync: (itemId: string, saved: boolean, kind?: 'story' | 'entity') => void;
  queueProgressSync: (progress: CloudProgressDoc) => void;
  queueBookmarkSync: (bookmark: CloudBookmarkDoc) => void;
  queueSettingsSync: (partial: Partial<CloudUserSettings>) => void;
  refreshEntitlement: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

function captureLocalGuestSnapshot(): LocalGuestSnapshot {
  const favorites = storage.getBookmarks();
  const progressMap = storage.getAllMythProgress();
  const lastRead = storage.getLastReadChapter();
  const now = new Date().toISOString();

  const progress: CloudProgressDoc[] = Object.entries(progressMap).map(([storyId, pct]) => {
    const resume = storage.getLongFormResumeState(storyId);
    const isLastRead = lastRead?.mythId === storyId;
    const chapterIndex =
      resume?.lastChapterIndex ?? (isLastRead ? lastRead.chapterIndex ?? 0 : 0);
    const scrollPos =
      resume?.lastParagraphIndex ?? (isLastRead ? lastRead.paragraphIndex ?? 0 : 0);
    const chapterTitle =
      resume?.lastChapterTitle ?? (isLastRead ? lastRead.chapterTitle : undefined);
    const chapterId = resume?.lastPartId
      ? `${resume.lastPartId}:${chapterIndex}`
      : resume?.lastChapterId || String(chapterIndex);
    const ts =
      resume?.updatedAt ??
      (isLastRead && lastRead.timestamp ? lastRead.timestamp : undefined);
    return {
      storyId,
      chapterId,
      scrollPos,
      chapterIndex,
      chapterTitle,
      progressPercent: Math.round(Number(pct) || 0),
      updatedAt: ts ? new Date(ts).toISOString() : now,
    };
  });

  const readerSettings = storage.getReaderSettings();
  const settings: CloudUserSettings = {
    language: normalizeLang(i18n.language),
    fontSize: storage.getFontSize(),
    ttsVoice: readerSettings.readNotesInTts ? 'notes' : 'default',
    filter: storage.getLibraryViewMode(),
    updatedAt: now,
  };

  return {
    favorites,
    progress,
    bookmarks: [],
    settings,
  };
}

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const configured = isFirebaseConfigured();
  const [authReady, setAuthReady] = useState(!configured);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [connectionStatus, setConnectionStatus] = useState<ConnectionCheckResult | null>(null);
  const [entitlement, setEntitlement] = useState<CloudEntitlementDoc | null>(null);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);

  const writerRef = useRef<DebouncedFirestoreWriter>(new DebouncedFirestoreWriter());
  const pendingMergeSnapshotRef = useRef<LocalGuestSnapshot | null>(null);
  const suppressSettingsEchoUntilRef = useRef<number>(0);

  // Track online/offline browser state and synchronize Firestore network mode
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;
    const handleOnline = () => {
      setIsOnline(true);
      if (configured) {
        void syncFirestoreNetworkState(true)
          .then(() => testConnection())
          .then((result) => {
            if (!cancelled) setConnectionStatus(result);
          });
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
      if (configured) {
        void syncFirestoreNetworkState(false);
      }
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [configured]);

  // Non-blocking startup Firestore connectivity check (per Firebase skill),
  // deferred while tab is hidden so backgrounded mobile tabs don't stall on handshake
  useEffect(() => {
    if (!configured || typeof window === 'undefined') return;
    let cancelled = false;
    const runProbe = () => {
      void testConnection().then((result) => {
        if (!cancelled) setConnectionStatus(result);
      });
    };

    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      const handleVisible = () => {
        if (document.visibilityState === 'visible') {
          document.removeEventListener('visibilitychange', handleVisible);
          runProbe();
        }
      };
      document.addEventListener('visibilitychange', handleVisible);
      return () => {
        cancelled = true;
        document.removeEventListener('visibilitychange', handleVisible);
      };
    }

    runProbe();
    return () => {
      cancelled = true;
    };
  }, [configured]);

  const mergeAndHydrateUser = useCallback(async (activeUser: User) => {
    setSyncStatus('syncing');
    setLastError(null);
    try {
      const localSnap = pendingMergeSnapshotRef.current ?? captureLocalGuestSnapshot();
      pendingMergeSnapshotRef.current = null;

      await ensureUserProfileDoc(activeUser.uid, {
        displayName: activeUser.displayName,
        email: activeUser.email,
        photoURL: activeUser.photoURL,
        isAnonymous: activeUser.isAnonymous,
        settings: localSnap.settings,
      });

      const remote = await fetchUserRemoteData(activeUser.uid);
      const merged = mergeGuestStateWithRemote(localSnap, remote);

      // Push any local favorites missing remotely
      const remoteFavSet = new Set(remote.favorites);
      for (const favId of merged.favorites) {
        if (!remoteFavSet.has(favId)) {
          await writeUserFavorite(activeUser.uid, favId, 'story');
        }
      }

      // Push newer local progress docs (both missing remotely and strictly newer locally)
      for (const p of localSnap.progress) {
        const remoteDoc = remote.progress[p.storyId];
        const isStrictlyNewer =
          !remoteDoc || parseUpdatedAtMs(p.updatedAt) > parseUpdatedAtMs(remoteDoc.updatedAt);
        if (merged.progress[p.storyId] === p && isStrictlyNewer) {
          await writeUserProgress(activeUser.uid, p);
        }
      }

      // Mirror merged favorites, progress, & newer remote settings back into localStorage
      storage.setBookmarks(merged.favorites);
      for (const prog of Object.values(merged.progress)) {
        if (typeof prog.progressPercent === 'number') {
          storage.setMythProgress(prog.storyId, prog.progressPercent);
        }
      }

      if (
        remote.settings &&
        parseUpdatedAtMs(remote.settings.updatedAt) > parseUpdatedAtMs(localSnap.settings.updatedAt)
      ) {
        const allowedFontSizes = new Set<FontSize>(['sm', 'md', 'lg', 'xl']);
        suppressSettingsEchoUntilRef.current = Date.now() + 2000;
        if (remote.settings.fontSize && allowedFontSizes.has(remote.settings.fontSize as FontSize)) {
          storage.setFontSize(remote.settings.fontSize as FontSize);
        }
        if (remote.settings.language) {
          const nextLang = normalizeLang(remote.settings.language);
          if (nextLang !== normalizeLang(i18n.language)) {
            void i18n.changeLanguage(nextLang);
          }
        }
      }

      setEntitlement(remote.entitlement);
      if (remote.entitlement?.active) {
        storage.setPremiumMonthly(true, {
          renewalDate: remote.entitlement.expiresAt ?? null,
        });
      }

      setLastSyncAt(new Date().toISOString());
      setSyncStatus('synced');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (isOfflineFirestoreError(err)) {
        setLastError('Offline — using local cache.');
        setSyncStatus('idle');
      } else {
        setLastError(msg);
        setSyncStatus('error');
      }
    }
  }, []);

  // Auth state observer + admin detection
  useEffect(() => {
    if (!configured) return;
    let cancelled = false;
    const auth = getFirebaseAuth();
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      if (cancelled) return;
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setIsAdmin(false);
        setEntitlement(null);
        return;
      }

      // Resolve admin status strictly from the Firestore admins/{uid} allowlist
      void (async () => {
        try {
          const isListedAdmin = await checkIsAdminInConfig(nextUser.uid);
          if (!cancelled) setIsAdmin(isListedAdmin);
        } catch {
          if (!cancelled) setIsAdmin(false);
        }
      })();

      // Non-blocking background sync/merge
      void mergeAndHydrateUser(nextUser);
    });

    return () => {
      cancelled = true;
      writerRef.current.cancelAll();
      unsub();
    };
  }, [configured, mergeAndHydrateUser]);

  const signInWithGoogle = useCallback(async () => {
    if (!configured) return { ok: false, error: 'Firebase is not configured.' };
    try {
      // Snapshot current guest/local data before signing in so zero data is lost
      pendingMergeSnapshotRef.current = captureLocalGuestSnapshot();
      const auth = getFirebaseAuth();
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
      return { ok: true };
    } catch (err) {
      pendingMergeSnapshotRef.current = null;
      const msg = err instanceof Error ? err.message : String(err);
      setLastError(msg);
      return { ok: false, error: msg };
    }
  }, [configured]);

  const signInAsGuest = useCallback(async () => {
    if (!configured) return { ok: false, error: 'Firebase is not configured.' };
    try {
      const auth = getFirebaseAuth();
      await signInAnonymously(auth);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLastError(msg);
      return { ok: false, error: msg };
    }
  }, [configured]);

  const signOutKeepLocal = useCallback(async () => {
    await writerRef.current.flushAll();
    if (!configured) return;
    try {
      await signOut(getFirebaseAuth());
      // Intentionally do NOT clear localStorage or IndexedDB so offline cache stays intact!
      setUser(null);
      setIsAdmin(false);
      setEntitlement(null);
      setSyncStatus('idle');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLastError(msg);
    }
  }, [configured]);

  const syncNow = useCallback(async () => {
    await writerRef.current.flushAll();
    if (user) {
      await mergeAndHydrateUser(user);
    }
  }, [user, mergeAndHydrateUser]);

  const queueFavoriteSync = useCallback(
    (itemId: string, saved: boolean, kind: 'story' | 'entity' = 'story') => {
      if (!user) return;
      const key = `fav:${user.uid}:${itemId}`;
      writerRef.current.schedule(key, { itemId, saved }, async () => {
        if (saved) {
          await writeUserFavorite(user.uid, itemId, kind);
        } else {
          await removeUserFavorite(user.uid, itemId);
        }
        setLastSyncAt(new Date().toISOString());
      });
    },
    [user]
  );

  const queueProgressSync = useCallback(
    (progress: CloudProgressDoc) => {
      if (!user) return;
      const key = `prog:${user.uid}:${progress.storyId}`;
      writerRef.current.schedule(key, progress, async () => {
        await writeUserProgress(user.uid, progress);
        setLastSyncAt(new Date().toISOString());
      });
    },
    [user]
  );

  const queueBookmarkSync = useCallback(
    (bookmark: CloudBookmarkDoc) => {
      if (!user) return;
      const key = `bm:${user.uid}:${bookmark.id}`;
      writerRef.current.schedule(key, bookmark, async () => {
        await writeUserBookmark(user.uid, bookmark);
        setLastSyncAt(new Date().toISOString());
      });
    },
    [user]
  );

  const queueSettingsSync = useCallback(
    (partial: Partial<CloudUserSettings>) => {
      if (!user) return;
      if (Date.now() < suppressSettingsEchoUntilRef.current) return;
      const key = `settings:${user.uid}`;
      const payload: CloudUserSettings = {
        ...partial,
        updatedAt: new Date().toISOString(),
      };
      writerRef.current.schedule(key, payload, async () => {
        await writeUserSettings(user.uid, payload);
        setLastSyncAt(new Date().toISOString());
      });
    },
    [user]
  );

  const refreshEntitlement = useCallback(async () => {
    if (!user) return;
    const next = await fetchUserEntitlement(user.uid);
    setEntitlement(next);
    if (next?.active) {
      storage.setPremiumMonthly(true, { renewalDate: next.expiresAt ?? null });
    }
  }, [user]);

  const value = useMemo<FirebaseContextValue>(
    () => ({
      configured,
      authReady,
      user,
      isGuest: !user || user.isAnonymous,
      isAdmin,
      isOnline,
      connectionStatus,
      entitlement,
      syncStatus,
      lastSyncAt,
      lastError,
      signInWithGoogle,
      signInAsGuest,
      signOutKeepLocal,
      syncNow,
      queueFavoriteSync,
      queueProgressSync,
      queueBookmarkSync,
      queueSettingsSync,
      refreshEntitlement,
    }),
    [
      configured,
      authReady,
      user,
      isAdmin,
      isOnline,
      connectionStatus,
      entitlement,
      syncStatus,
      lastSyncAt,
      lastError,
      signInWithGoogle,
      signInAsGuest,
      signOutKeepLocal,
      syncNow,
      queueFavoriteSync,
      queueProgressSync,
      queueBookmarkSync,
      queueSettingsSync,
      refreshEntitlement,
    ]
  );

  return <FirebaseContext.Provider value={value}>{children}</FirebaseContext.Provider>;
};

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    return {
      configured: false,
      authReady: true,
      user: null,
      isGuest: true,
      isAdmin: false,
      isOnline: typeof navigator === 'undefined' ? true : navigator.onLine,
      connectionStatus: null,
      entitlement: null,
      syncStatus: 'idle',
      lastSyncAt: null,
      lastError: null,
      signInWithGoogle: async () => ({ ok: false, error: 'FirebaseProvider not mounted.' }),
      signInAsGuest: async () => ({ ok: false, error: 'FirebaseProvider not mounted.' }),
      signOutKeepLocal: async () => {},
      syncNow: async () => {},
      queueFavoriteSync: () => {},
      queueProgressSync: () => {},
      queueBookmarkSync: () => {},
      queueSettingsSync: () => {},
      refreshEntitlement: async () => {},
    };
  }
  return ctx;
}
