/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Mustakshif Firebase Modular SDK (v9+) Integration:
 * - App, Analytics, Auth (Google + Anonymous Guest), Firestore (IndexedDB offline persistence), Storage
 * - Config loaded from firebase-applet-config.json with optional VITE_FIREBASE_* overrides (no secrets)
 * - Structured error handler (OperationType / FirestoreErrorInfo / handleFirestoreError)
 */

import { initializeApp, getApps, type FirebaseApp, type FirebaseOptions } from '@firebase/app';
import {
  getAnalytics,
  isSupported as isAnalyticsSupported,
  logEvent as firebaseLogEvent,
  type Analytics,
} from '@firebase/analytics';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  getAuth,
  initializeAuth,
  type Auth,
} from '@firebase/auth';
import {
  disableNetwork,
  doc,
  enableNetwork,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  setLogLevel,
  type Firestore,
} from '@firebase/firestore';
import { getStorage, type FirebaseStorage } from '@firebase/storage';
import appletConfig from '../../firebase-applet-config.json';

export interface MustakshifFirebaseConfig extends FirebaseOptions {
  firestoreDatabaseId: string;
  storageBucket: string;
  projectId: string;
}

function readEnv(key: string): string | undefined {
  try {
    const meta = import.meta as unknown as { env?: Record<string, string | undefined> };
    const val = meta?.env?.[key];
    return typeof val === 'string' && val.trim().length > 0 ? val.trim() : undefined;
  } catch {
    return undefined;
  }
}

export const FIREBASE_CONFIG: MustakshifFirebaseConfig = {
  apiKey: readEnv('VITE_FIREBASE_API_KEY') ?? appletConfig.apiKey,
  authDomain: readEnv('VITE_FIREBASE_AUTH_DOMAIN') ?? appletConfig.authDomain,
  projectId: readEnv('VITE_FIREBASE_PROJECT_ID') ?? appletConfig.projectId,
  storageBucket: readEnv('VITE_FIREBASE_STORAGE_BUCKET') ?? appletConfig.storageBucket,
  messagingSenderId:
    readEnv('VITE_FIREBASE_MESSAGING_SENDER_ID') ?? appletConfig.messagingSenderId,
  appId: readEnv('VITE_FIREBASE_APP_ID') ?? appletConfig.appId,
  measurementId: appletConfig.measurementId || undefined,
  firestoreDatabaseId:
    readEnv('VITE_FIREBASE_FIRESTORE_DATABASE_ID') ?? appletConfig.firestoreDatabaseId,
};

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let storageInstance: FirebaseStorage | null = null;
let analyticsInstance: Analytics | null = null;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

let firestoreLogLevelConfigured = false;

export function isOfflineFirestoreError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  const lower = msg.toLowerCase();
  return (
    lower.includes('client is offline') ||
    lower.includes('unavailable') ||
    lower.includes('failed to get document') ||
    lower.includes("backend didn't respond") ||
    lower.includes('could not reach cloud firestore backend') ||
    lower.includes('connection timed out') ||
    lower.includes('network-request-failed')
  );
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const user = authInstance?.currentUser ?? null;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: user?.uid ?? null,
      email: user?.email ?? null,
      emailVerified: user?.emailVerified ?? null,
      isAnonymous: user?.isAnonymous ?? null,
      tenantId: user?.tenantId ?? null,
      providerInfo:
        user?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  if (isOfflineFirestoreError(error)) {
    console.warn('Firestore Offline Notice: ', JSON.stringify(errInfo));
  } else {
    console.error('Firestore Error: ', JSON.stringify(errInfo));
  }
  throw new Error(JSON.stringify(errInfo));
}

export type MustakshifAnalyticsEvent =
  | 'premium_banner_view'
  | 'locked_entry_tap'
  | 'paywall_view'
  | 'subscribe_start'
  | 'subscribe_success'
  | 'restore_purchases'
  | 'manage_subscription'
  | 'tip_purchase'
  | 'copy_story'
  | 'copy_chapter'
  | 'copy_entry';

export function isFirebaseConfigured(): boolean {
  return Boolean(
    FIREBASE_CONFIG.apiKey &&
      FIREBASE_CONFIG.projectId &&
      FIREBASE_CONFIG.firestoreDatabaseId
  );
}

export function getFirebaseApp(): FirebaseApp {
  if (!appInstance) {
    appInstance = getApps().length > 0 ? getApps()[0] : initializeApp(FIREBASE_CONFIG);
  }
  return appInstance;
}

export function getFirebaseAuth(): Auth {
  if (authInstance) return authInstance;
  const app = getFirebaseApp();
  if (typeof window === 'undefined') {
    authInstance = getAuth(app);
    return authInstance;
  }
  try {
    authInstance = initializeAuth(app, {
      persistence: browserLocalPersistence,
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    authInstance = getAuth(app);
  }
  return authInstance;
}

export function getFirebaseDb(): Firestore {
  if (dbInstance) return dbInstance;
  if (!firestoreLogLevelConfigured) {
    firestoreLogLevelConfigured = true;
    try {
      // Suppress noisy internal 10s OnlineStateTracker console.error logs when mobile/offline;
      // real failures still surface via handleFirestoreError and testConnection().
      setLogLevel('silent');
    } catch {
      // Ignore in mocked/test environments
    }
  }
  const app = getFirebaseApp();
  const dbId = FIREBASE_CONFIG.firestoreDatabaseId;
  if (typeof window !== 'undefined') {
    try {
      dbInstance = initializeFirestore(
        app,
        {
          // Force HTTP long-polling with an 8s polling window so proxied/iframe/mobile
          // networks don't stall WebChannel or hanging GET sockets.
          experimentalForceLongPolling: true,
          experimentalLongPollingOptions: { timeoutSeconds: 8 },
          ignoreUndefinedProperties: true,
          localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
        },
        dbId
      );
    } catch {
      // Retry with in-memory cache when IndexedDB/locks are unavailable
      try {
        dbInstance = initializeFirestore(
          app,
          {
            experimentalForceLongPolling: true,
            experimentalLongPollingOptions: { timeoutSeconds: 8 },
            ignoreUndefinedProperties: true,
            localCache: memoryLocalCache(),
          },
          dbId
        );
      } catch {
        dbInstance = getFirestore(app, dbId);
      }
    }
  } else {
    dbInstance = getFirestore(app, dbId);
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    void disableNetwork(dbInstance).catch(() => {
      // Ignore offline toggle failures
    });
  }
  return dbInstance;
}

export async function syncFirestoreNetworkState(online: boolean): Promise<void> {
  if (!isFirebaseConfigured()) return;
  try {
    const db = getFirebaseDb();
    if (online) {
      await enableNetwork(db);
    } else {
      await disableNetwork(db);
    }
  } catch {
    // Non-fatal network state toggle error
  }
}

export function getFirebaseStorage(): FirebaseStorage {
  if (storageInstance) return storageInstance;
  const app = getFirebaseApp();
  storageInstance = getStorage(app, `gs://${FIREBASE_CONFIG.storageBucket}`);
  return storageInstance;
}

export interface ConnectionCheckResult {
  ok: boolean;
  offline: boolean;
  latencyMs: number;
  detail: string;
}

export const DEFAULT_CONNECTION_TIMEOUT_MS = 8000;

/**
 * Non-blocking startup / diagnostic connectivity probe using getDocFromServer.
 * Note: permission-denied still proves the client reached Firestore servers cleanly!
 */
export async function testConnection(
  timeoutMs: number = DEFAULT_CONNECTION_TIMEOUT_MS
): Promise<ConnectionCheckResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      offline: true,
      latencyMs: 0,
      detail: 'Device is offline — operating from local cache.',
    };
  }

  const started = Date.now();
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const db = getFirebaseDb();
    await Promise.race([
      getDocFromServer(doc(db, 'test', 'connection')),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error('Firestore backend connection timed out.'));
        }, timeoutMs);
      }),
    ]);
    return {
      ok: true,
      offline: false,
      latencyMs: Date.now() - started,
      detail: 'Connected to Firestore server.',
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    const lower = msg.toLowerCase();
    const isOffline = isOfflineFirestoreError(error);
    const reachedServerDenied =
      lower.includes('permission-denied') ||
      lower.includes('missing or insufficient permissions');

    if (reachedServerDenied) {
      return {
        ok: true,
        offline: false,
        latencyMs: Date.now() - started,
        detail: 'Server reachable (default-deny active on test/connection).',
      };
    }

    if (isOffline) {
      console.warn(
        '[Firebase] Firestore unreachable — operating offline from local cache until connection resumes.'
      );
    }

    return {
      ok: false,
      offline: isOffline,
      latencyMs: Date.now() - started,
      detail: isOffline
        ? 'Firestore backend unreachable — operating offline from local cache.'
        : msg,
    };
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
}

export async function initFirebaseAnalytics(): Promise<Analytics | null> {
  if (analyticsInstance) return analyticsInstance;
  if (typeof window === 'undefined') return null;

  try {
    const supported = await isAnalyticsSupported();
    if (!supported) return null;
    analyticsInstance = getAnalytics(getFirebaseApp());
    return analyticsInstance;
  } catch {
    return null;
  }
}

export function logAnalyticsEvent(
  eventName: MustakshifAnalyticsEvent,
  params?: Record<string, string | number | boolean>
): void {
  if (typeof window === 'undefined') return;
  try {
    if (analyticsInstance) {
      firebaseLogEvent(analyticsInstance, eventName, params);
      return;
    }
    void initFirebaseAnalytics().then((instance) => {
      if (instance) {
        try {
          firebaseLogEvent(instance, eventName, params);
        } catch {
          // Ignore analytics errors offline
        }
      }
    });
  } catch {
    // Graceful no-op in tests or offline contexts
  }
}
