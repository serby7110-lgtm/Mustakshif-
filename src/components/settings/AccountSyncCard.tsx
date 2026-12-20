/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Compact optional Account & Cloud Sync card for ProfileScreen.
 * Guests can read all free chapters offline without signing in.
 * Signing in with Google merges local guest data into users/{uid}.
 * Signing out keeps the entire local cache intact.
 */

import React, { useState } from 'react';
import { Cloud, CloudOff, Copy, Image as ImageIcon, Loader2, LogIn, LogOut, RefreshCw, Wrench } from 'lucide-react';
import { Card } from '../primitives/Card';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/i18n';
import { useFirebase } from '../../contexts/FirebaseContext';
import { copyTextSafely } from '../../utils/clipboard';

export interface AccountSyncCardProps {
  onNotice?: (message: string) => void;
  onOpenImageStudio?: () => void;
  onOpenDebug?: () => void;
}

export const AccountSyncCard: React.FC<AccountSyncCardProps> = ({
  onNotice,
  onOpenImageStudio,
  onOpenDebug,
}) => {
  const { tokens, isDark } = useTheme();
  const { lang } = useI18n();
  const {
    configured,
    user,
    isGuest,
    isAdmin,
    isOnline,
    syncStatus,
    lastSyncAt,
    signInWithGoogle,
    signOutKeepLocal,
    syncNow,
  } = useFirebase();
  const [busy, setBusy] = useState(false);

  if (!configured) return null;

  const isAr = lang === 'ar';

  const handleGoogleSignIn = async () => {
    setBusy(true);
    try {
      const res = await signInWithGoogle();
      onNotice?.(
        res.ok
          ? isAr
            ? 'تم تسجيل الدخول ومزامنة بياناتك المحلية'
            : 'Signed in and merged your local data'
          : res.error || (isAr ? 'تعذر تسجيل الدخول' : 'Sign-in failed')
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    try {
      await signOutKeepLocal();
      onNotice?.(
        isAr
          ? 'تم تسجيل الخروج مع الاحتفاظ بالبيانات المحلية'
          : 'Signed out — local cache kept'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSync = async () => {
    setBusy(true);
    try {
      await syncNow();
      onNotice?.(isAr ? 'تمت المزامنة' : 'Synced');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      variant="white"
      data-testid="profile-account-sync-card"
      className="p-4 shadow-xs space-y-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            style={{
              backgroundColor: isDark ? 'rgba(127, 209, 174, 0.16)' : 'rgba(14, 92, 77, 0.1)',
              color: tokens.deepAccent,
            }}
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
          >
            {isOnline ? <Cloud size={18} /> : <CloudOff size={18} />}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3
                style={{ color: tokens.textPrimary }}
                className="text-sm font-bold leading-snug"
              >
                {user && !isGuest
                  ? user.displayName || user.email || (isAr ? 'حساب متصل' : 'Connected Account')
                  : isAr
                  ? 'وضع الضيف (دون تسجيل)'
                  : 'Guest mode (no login needed)'}
              </h3>
              {isAdmin && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                  ADMIN
                </span>
              )}
            </div>
            <p style={{ color: tokens.textSecondary }} className="text-[11px] leading-snug mt-0.5">
              {user && !isGuest
                ? `${user.email || ''} • ${isOnline ? (isAr ? 'متصل' : 'Online') : isAr ? 'غير متصل' : 'Offline'}${
                    lastSyncAt
                      ? ` • ${new Date(lastSyncAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}`
                      : ''
                  }`
                : isAr
                ? 'بياناتك محفوظة محلياً. سجّل بـ Google لحفظ تقدمك عبر الأجهزة.'
                : 'Data is saved locally. Sign in with Google to sync across devices.'}
            </p>
            {user && (
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyTextSafely(user.uid);
                  onNotice?.(ok ? (isAr ? 'تم نسخ المعرف UID' : 'UID copied') : 'Copy failed');
                }}
                style={{ color: tokens.textSecondary }}
                className="mt-1 inline-flex items-center gap-1 text-[10px] font-mono cursor-pointer hover:opacity-80"
                dir="ltr"
              >
                <span>uid: {user.uid.slice(0, 14)}…</span>
                <Copy size={10} />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {!user || isGuest ? (
          <button
            type="button"
            disabled={busy}
            data-testid="profile-google-signin-btn"
            onClick={() => void handleGoogleSignIn()}
            style={{ backgroundColor: '#0E5C4D', color: '#FFFFFF' }}
            className="flex-1 min-h-[40px] px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <LogIn size={14} />}
            <span>{isAr ? 'تسجيل الدخول بـ Google' : 'Sign in with Google'}</span>
          </button>
        ) : (
          <>
            <button
              type="button"
              disabled={busy || syncStatus === 'syncing'}
              onClick={() => void handleSync()}
              style={{
                backgroundColor: tokens.surface,
                borderColor: tokens.border,
                color: tokens.textPrimary,
              }}
              className="flex-1 min-h-[40px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                size={13}
                className={syncStatus === 'syncing' ? 'animate-spin' : ''}
              />
              <span>{isAr ? 'مزامنة الآن' : 'Sync now'}</span>
            </button>
            <button
              type="button"
              disabled={busy}
              data-testid="profile-signout-btn"
              onClick={() => void handleSignOut()}
              style={{
                backgroundColor: tokens.card,
                borderColor: tokens.borderSubtle,
                color: tokens.textSecondary,
              }}
              className="min-h-[40px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <LogOut size={13} />
              <span>{isAr ? 'خروج' : 'Sign out'}</span>
            </button>
          </>
        )}
      </div>

      {(isAdmin || import.meta.env.DEV) && (onOpenImageStudio || onOpenDebug) && (
        <div
          className="pt-2.5 border-t flex flex-wrap items-center gap-2"
          style={{ borderColor: tokens.borderSubtle }}
        >
          {onOpenImageStudio && (
            <button
              type="button"
              data-testid="profile-open-image-studio-btn"
              onClick={onOpenImageStudio}
              style={{
                backgroundColor: tokens.primaryMint,
                color: '#0E5C4D',
              }}
              className="flex-1 min-h-[40px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ImageIcon size={14} />
              <span>{isAr ? 'استوديو الصور' : 'Image Studio'}</span>
            </button>
          )}
          {onOpenDebug && (
            <button
              type="button"
              data-testid="profile-open-debug-btn"
              onClick={onOpenDebug}
              style={{
                backgroundColor: tokens.surface,
                borderColor: tokens.borderSubtle,
                color: tokens.deepAccent,
              }}
              className="min-h-[40px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Wrench size={14} />
              <span>{isAr ? 'لوحة المطورين' : 'Developer /debug'}</span>
            </button>
          )}
        </div>
      )}
    </Card>
  );
};

export default AccountSyncCard;
