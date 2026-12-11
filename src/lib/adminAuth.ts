/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Isolated Firebase Auth helper strictly for the hidden /admin/audio route.
 * Never imported by public app screens or bundled into main.js.
 */

import { getApps, initializeApp } from '@firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  getAuth,
  initializeAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from '@firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { ALLOWED_ADMIN_EMAIL } from '../content/ttsConfig';

export interface AdminAuthSession {
  user: User | null;
  isAuthorized: boolean;
  email: string | null;
}

const ADMIN_APP_NAME = 'mustakshif-admin';
let cachedAdminAuth: Auth | null = null;

function getAdminAuthInstance(): Auth {
  if (cachedAdminAuth) return cachedAdminAuth;

  const existing = getApps().find((app) => app.name === ADMIN_APP_NAME);
  const adminApp = existing ?? initializeApp(firebaseConfig, ADMIN_APP_NAME);

  try {
    cachedAdminAuth = initializeAuth(adminApp, {
      persistence: browserLocalPersistence,
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    cachedAdminAuth = getAuth(adminApp);
  }

  return cachedAdminAuth;
}

export function isAuthorizedAdminUser(user: User | null | undefined): boolean {
  return Boolean(
    user &&
      typeof user.email === 'string' &&
      user.email.toLowerCase() === ALLOWED_ADMIN_EMAIL.toLowerCase() &&
      user.emailVerified
  );
}

export function subscribeAdminAuth(cb: (session: AdminAuthSession) => void): () => void {
  const auth = getAdminAuthInstance();
  return onAuthStateChanged(auth, (user) => {
    cb({
      user,
      isAuthorized: isAuthorizedAdminUser(user),
      email: user?.email ?? null,
    });
  });
}

export async function signInAdminWithGoogle(): Promise<AdminAuthSession> {
  const auth = getAdminAuthInstance();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  return {
    user: cred.user,
    isAuthorized: isAuthorizedAdminUser(cred.user),
    email: cred.user?.email ?? null,
  };
}

export async function signOutAdmin(): Promise<void> {
  const auth = getAdminAuthInstance();
  await signOut(auth);
}

export async function getAdminBearerToken(): Promise<string | null> {
  const auth = getAdminAuthInstance();
  const user = auth.currentUser;
  if (!isAuthorizedAdminUser(user) || !user) return null;
  return user.getIdToken();
}
