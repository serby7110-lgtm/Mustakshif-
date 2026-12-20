/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * /debug panel: "Firebase check"
 * Shows connection status, signed-in user (Google/Guest), offline/online state,
 * live Firestore R/W test, Security Rules probes (own doc allowed, other uid denied,
 * entitlement write denied), Storage images found/missing count, and Admin-only
 * image uploader (`images/{imageId}.jpg`, compressed <= 1600px JPEG).
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  Copy,
  Database,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Upload,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { Card } from '../primitives/Card';
import { useTheme } from '../../theme/ThemeContext';
import { FIREBASE_CONFIG } from '../../lib/firebase';
import { useFirebase } from '../../contexts/FirebaseContext';
import {
  runFirebaseDiagnosticsTest,
  type FirebaseDiagnosticsResult,
} from '../../lib/firebaseSync';
import {
  auditStorageImages,
  uploadImageToStorage,
  type StorageImagesAudit,
} from '../../lib/firebaseStorage';
import {
  auditCloudImages,
  uploadCloudImagePair,
  type CloudImagePairAudit,
} from '../../lib/firestoreImages';
import {
  YARUB_STORY_ID,
  normalizePackImagePrompts,
  type YarubPackLike,
} from '../../utils/yarubImageRules';
import { useYarubImagesSnapshot } from '../../utils/yarubImageStore';
import { copyTextSafely } from '../../utils/clipboard';

export interface FirebaseCheckPanelProps {
  onNotice?: (msg: string) => void;
}

export const FirebaseCheckPanel: React.FC<FirebaseCheckPanelProps> = ({ onNotice }) => {
  const { tokens, isDark } = useTheme();
  const {
    configured,
    authReady,
    user,
    isGuest,
    isAdmin,
    isOnline,
    connectionStatus,
    entitlement,
    syncStatus,
    lastSyncAt,
    signInWithGoogle,
    signInAsGuest,
    signOutKeepLocal,
    syncNow,
  } = useFirebase();
  const { images: localImages } = useYarubImagesSnapshot();

  const [promptIds, setPromptIds] = useState<string[]>([]);
  const [diag, setDiag] = useState<FirebaseDiagnosticsResult | null>(null);
  const [diagBusy, setDiagBusy] = useState(false);

  const [storageAudit, setStorageAudit] = useState<StorageImagesAudit | null>(null);
  const [auditBusy, setAuditBusy] = useState(false);

  const [cloudAudit, setCloudAudit] = useState<CloudImagePairAudit | null>(null);
  const [cloudAuditBusy, setCloudAuditBusy] = useState(false);

  const [uploadId, setUploadId] = useState('yarub-hero');
  const [uploading, setUploading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState<string | null>(null);
  const [lastUploadedUrl, setLastUploadedUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cloudUploadId, setCloudUploadId] = useState('yarub-hero');
  const [cloudUploading, setCloudUploading] = useState(false);
  const [cloudUploadMessage, setCloudUploadMessage] = useState<string | null>(null);
  const [lastCloudThumbUrl, setLastCloudThumbUrl] = useState<string | null>(null);
  const cloudFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetch(`/content/packs/${YARUB_STORY_ID}.pack.json`)
      .then(async (resp) => {
        if (!resp.ok) return;
        const json = (await resp.json()) as YarubPackLike;
        const ids = normalizePackImagePrompts(json).map((p) => p.id);
        if (!cancelled) {
          setPromptIds(ids);
        }
      })
      .catch(() => {
        // non-fatal
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const localReadyCount = useMemo(() => {
    if (promptIds.length === 0) return localImages.size;
    let count = 0;
    for (const id of promptIds) {
      if (localImages.has(id)) count++;
    }
    return count;
  }, [promptIds, localImages]);

  const handleRunDiagnostics = useCallback(async () => {
    setDiagBusy(true);
    try {
      const res = await runFirebaseDiagnosticsTest(user?.uid ?? null, isAdmin);
      setDiag(res);
      onNotice?.(res.connected ? 'Firebase check finished.' : 'Firebase server unreachable.');
    } catch (err) {
      onNotice?.(err instanceof Error ? err.message : 'Firebase check failed.');
    } finally {
      setDiagBusy(false);
    }
  }, [user?.uid, isAdmin, onNotice]);

  const handleAuditStorage = useCallback(async () => {
    if (promptIds.length === 0) return;
    setAuditBusy(true);
    try {
      const audit = await auditStorageImages(promptIds);
      setStorageAudit(audit);
      onNotice?.(
        audit.error
          ? `Storage audit error: ${audit.error}`
          : `Storage: ${audit.foundIds.length} found / ${audit.missingIds.length} missing`
      );
    } finally {
      setAuditBusy(false);
    }
  }, [promptIds, onNotice]);

  const handleAuditCloudImages = useCallback(async () => {
    if (promptIds.length === 0) return;
    setCloudAuditBusy(true);
    try {
      const audit = await auditCloudImages(promptIds);
      setCloudAudit(audit);
      onNotice?.(
        audit.error
          ? `Cloud images audit error: ${audit.error}`
          : `Firestore images: ${audit.foundIds.length} found / ${audit.missingIds.length} missing`
      );
    } finally {
      setCloudAuditBusy(false);
    }
  }, [promptIds, onNotice]);

  const handleAdminUpload = async (file: File) => {
    const targetId = uploadId.trim();
    if (!targetId) {
      setUploadMessage('Enter an imageId first (e.g. yarub-hero).');
      return;
    }
    setUploading(true);
    setUploadMessage(null);
    setLastUploadedUrl(null);
    try {
      const result = await uploadImageToStorage(targetId, file);
      setLastUploadedUrl(result.downloadUrl);
      setUploadMessage(
        `Uploaded ${result.path} (${result.width}x${result.height}, ${Math.round(result.sizeBytes / 1024)} KB)`
      );
      onNotice?.(`Uploaded ${result.path}`);
      if (promptIds.length > 0) {
        void auditStorageImages(promptIds).then(setStorageAudit);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setUploadMessage(`Upload failed: ${msg}`);
      onNotice?.(`Storage upload failed: ${msg}`);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCloudImageUpload = async (file: File) => {
    const targetId = cloudUploadId.trim();
    if (!targetId) {
      setCloudUploadMessage('Enter an imageId first (e.g. yarub-hero).');
      return;
    }
    setCloudUploading(true);
    setCloudUploadMessage(null);
    setLastCloudThumbUrl(null);
    try {
      const result = await uploadCloudImagePair(targetId, file);
      setLastCloudThumbUrl(result.thumbDataUrl);
      setCloudUploadMessage(
        `Saved ${result.imageId} v${result.version}: full ${result.width}x${result.height} (${Math.round(result.sizeBytes / 1024)} KB), thumb ${result.thumbWidth}x${result.thumbHeight} (${Math.round(result.thumbSizeBytes / 1024)} KB)`
      );
      onNotice?.(`Saved cloud image ${result.imageId} v${result.version}`);
      if (promptIds.length > 0) {
        void auditCloudImages(promptIds).then(setCloudAudit);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setCloudUploadMessage(`Upload failed: ${msg}`);
      onNotice?.(`Cloud image upload failed: ${msg}`);
    } finally {
      setCloudUploading(false);
      if (cloudFileInputRef.current) cloudFileInputRef.current.value = '';
    }
  };

  const renderStatusPill = (status: 'pass' | 'fail' | 'skipped' | 'neutral', text: string) => {
    const colors =
      status === 'pass'
        ? {
            bg: isDark ? 'rgba(127, 209, 174, 0.16)' : '#D6F4E7',
            fg: isDark ? '#7FD1AE' : '#0E5C4D',
            Icon: CheckCircle2,
          }
        : status === 'fail'
        ? {
            bg: isDark ? 'rgba(239, 68, 68, 0.18)' : '#FEE2E2',
            fg: isDark ? '#FCA5A5' : '#B91C1C',
            Icon: XCircle,
          }
        : {
            bg: tokens.surface,
            fg: tokens.textSecondary,
            Icon: Database,
          };
    const Icon = colors.Icon;
    return (
      <span
        style={{ backgroundColor: colors.bg, color: colors.fg }}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold"
      >
        <Icon size={11} />
        <span>{text}</span>
      </span>
    );
  };

  return (
    <Card
      variant="white"
      elevation="card"
      className="p-4 rounded-2xl border space-y-3 scroll-mt-20"
      data-testid="debug-firebase-check-panel"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Database size={17} style={{ color: tokens.deepAccent }} />
            <h2 style={{ color: tokens.deepAccent }} className="text-sm font-bold">
              Firebase check
            </h2>
          </div>
          <p dir="ltr" style={{ color: tokens.textSecondary }} className="text-[10px] font-mono break-all">
            {FIREBASE_CONFIG.projectId} • {FIREBASE_CONFIG.firestoreDatabaseId}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {renderStatusPill(
            configured && (diag?.connected ?? connectionStatus?.ok) ? 'pass' : 'neutral',
            configured
              ? (diag?.connected ?? connectionStatus?.ok)
                ? 'Connected'
                : 'Configured'
              : 'Not configured'
          )}
          <span
            style={{
              backgroundColor: isOnline
                ? isDark
                  ? 'rgba(127, 209, 174, 0.16)'
                  : '#D6F4E7'
                : isDark
                ? 'rgba(245, 158, 11, 0.2)'
                : '#FEF3C7',
              color: isOnline
                ? isDark
                  ? '#7FD1AE'
                  : '#0E5C4D'
                : isDark
                ? '#FCD34D'
                : '#92400E',
            }}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold"
          >
            {isOnline ? <Cloud size={11} /> : <CloudOff size={11} />}
            <span>{isOnline ? 'Online' : 'Offline'}</span>
          </span>
        </div>
      </div>

      {/* Signed-in user row */}
      <div
        style={{ backgroundColor: tokens.surface, borderColor: tokens.borderSubtle }}
        className="rounded-xl border p-3 space-y-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5 text-xs font-bold" style={{ color: tokens.textPrimary }}>
              <UserCheck size={14} style={{ color: tokens.deepAccent }} />
              <span>
                {!authReady
                  ? 'Auth initializing...'
                  : !user
                  ? 'Guest (local only — no login required)'
                  : user.isAnonymous
                  ? 'Anonymous Guest (Firebase Auth)'
                  : user.email || user.displayName || 'Signed-in User'}
              </span>
              {isAdmin && renderStatusPill('pass', 'ADMIN')}
            </div>
            {user && (
              <div className="flex items-center gap-1.5">
                <span
                  dir="ltr"
                  data-testid="firebase-user-uid"
                  style={{ color: tokens.textSecondary }}
                  className="text-[10px] font-mono break-all"
                >
                  uid: {user.uid}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyTextSafely(user.uid);
                    onNotice?.(ok ? 'UID copied' : 'Copy failed');
                  }}
                  style={{ color: tokens.deepAccent }}
                  className="p-0.5 cursor-pointer"
                  aria-label="Copy UID"
                >
                  <Copy size={11} />
                </button>
              </div>
            )}
            <div style={{ color: tokens.textSecondary }} className="text-[10px]">
              Sync: <strong className="font-mono">{syncStatus}</strong>
              {lastSyncAt ? ` • ${new Date(lastSyncAt).toLocaleTimeString()}` : ''}
              {' • '}Entitlement:{' '}
              <strong className="font-mono">
                {entitlement?.active ? `active (${entitlement.source})` : 'inactive (local cache)'}
              </strong>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {!user || isGuest ? (
              <>
                <button
                  type="button"
                  data-testid="firebase-google-signin-btn"
                  onClick={async () => {
                    const res = await signInWithGoogle();
                    onNotice?.(res.ok ? 'Signed in with Google.' : res.error || 'Sign-in failed.');
                  }}
                  style={{ backgroundColor: '#0E5C4D', color: '#FFFFFF' }}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <LogIn size={12} />
                  <span>Google</span>
                </button>
                {!user && (
                  <button
                    type="button"
                    data-testid="firebase-guest-signin-btn"
                    onClick={async () => {
                      const res = await signInAsGuest();
                      onNotice?.(
                        res.ok
                          ? 'Signed in as anonymous guest.'
                          : res.error || 'Anonymous auth disabled — staying local.'
                      );
                    }}
                    style={{
                      backgroundColor: tokens.card,
                      borderColor: tokens.borderSubtle,
                      color: tokens.textPrimary,
                    }}
                    className="px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer"
                  >
                    Guest Auth
                  </button>
                )}
              </>
            ) : null}
            {user && (
              <>
                <button
                  type="button"
                  onClick={() => void syncNow()}
                  style={{
                    backgroundColor: tokens.card,
                    borderColor: tokens.borderSubtle,
                    color: tokens.textPrimary,
                  }}
                  className="px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw size={11} />
                  <span>Sync</span>
                </button>
                <button
                  type="button"
                  data-testid="firebase-signout-btn"
                  onClick={async () => {
                    await signOutKeepLocal();
                    onNotice?.('Signed out (local cache kept).');
                  }}
                  style={{
                    backgroundColor: tokens.card,
                    borderColor: tokens.borderSubtle,
                    color: tokens.textSecondary,
                  }}
                  className="px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <LogOut size={11} />
                  <span>Sign out</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Diagnostic actions & results */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="firebase-run-check-btn"
          disabled={diagBusy}
          onClick={() => void handleRunDiagnostics()}
          style={{ backgroundColor: '#0E5C4D', color: '#FFFFFF' }}
          className="px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          {diagBusy ? <Loader2 size={12} className="animate-spin" /> : <ShieldCheck size={12} />}
          <span>Run Firebase check</span>
        </button>

        <button
          type="button"
          data-testid="firebase-audit-cloud-images-btn"
          disabled={cloudAuditBusy || promptIds.length === 0}
          onClick={() => void handleAuditCloudImages()}
          style={{
            backgroundColor: tokens.surface,
            borderColor: tokens.borderSubtle,
            color: tokens.textPrimary,
          }}
          className="px-3 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          {cloudAuditBusy ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
          <span>Check Cloud images</span>
        </button>

        <button
          type="button"
          data-testid="firebase-audit-storage-btn"
          disabled={auditBusy || promptIds.length === 0}
          onClick={() => void handleAuditStorage()}
          style={{
            backgroundColor: tokens.surface,
            borderColor: tokens.borderSubtle,
            color: tokens.textPrimary,
          }}
          className="px-3 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          {auditBusy ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
          <span>Check Storage images</span>
        </button>
      </div>

      {diag && (
        <div
          dir="ltr"
          data-testid="firebase-diagnostics-results"
          style={{ backgroundColor: tokens.surface, borderColor: tokens.borderSubtle }}
          className="rounded-xl border p-3 space-y-1.5 text-[11px]"
        >
          <div className="flex items-center justify-between gap-2">
            <span style={{ color: tokens.textPrimary }} className="font-semibold">
              Server connectivity ({diag.latencyMs}ms)
            </span>
            {renderStatusPill(diag.connected ? 'pass' : 'fail', diag.connected ? 'PASS' : 'FAIL')}
          </div>
          <div style={{ color: tokens.textSecondary }} className="text-[10px]">
            {diag.connectionDetail}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span style={{ color: tokens.textPrimary }} className="font-semibold">
              Read/Write test (test doc)
            </span>
            {renderStatusPill(diag.readWriteTest.status, diag.readWriteTest.status.toUpperCase())}
          </div>
          <div style={{ color: tokens.textSecondary }} className="text-[10px]">
            {diag.readWriteTest.detail}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span style={{ color: tokens.textPrimary }} className="font-semibold">
              Rules: own doc allowed
            </span>
            {renderStatusPill(diag.rulesOwnDoc.status, diag.rulesOwnDoc.status.toUpperCase())}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span style={{ color: tokens.textPrimary }} className="font-semibold">
              Rules: other UID denied
            </span>
            {renderStatusPill(
              diag.rulesOtherUidDenied.status,
              diag.rulesOtherUidDenied.status.toUpperCase()
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span style={{ color: tokens.textPrimary }} className="font-semibold">
              Rules: entitlement read-only for owner
            </span>
            {renderStatusPill(
              diag.rulesEntitlementWriteDenied.status,
              diag.rulesEntitlementWriteDenied.status.toUpperCase()
            )}
          </div>
          <div style={{ color: tokens.textSecondary }} className="text-[10px]">
            {diag.rulesEntitlementWriteDenied.detail}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span style={{ color: tokens.textPrimary }} className="font-semibold">
              Cloud image index (imageIndex/catalog)
            </span>
            {renderStatusPill(
              diag.cloudImagesIndex.status,
              diag.cloudImagesIndex.status.toUpperCase()
            )}
          </div>
          <div style={{ color: tokens.textSecondary }} className="text-[10px]">
            {diag.cloudImagesIndex.detail}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span style={{ color: tokens.textPrimary }} className="font-semibold">
              Rules: imageIndex admin-only write
            </span>
            {renderStatusPill(
              diag.rulesCloudImageWriteDenied.status,
              diag.rulesCloudImageWriteDenied.status.toUpperCase()
            )}
          </div>
          <div style={{ color: tokens.textSecondary }} className="text-[10px]">
            {diag.rulesCloudImageWriteDenied.detail}
            {diag.contentIndexVersion ? ` • content/index v${diag.contentIndexVersion}` : ''}
          </div>

          {diag.rulesSelfTest && diag.rulesSelfTest.length > 0 && (
            <div
              data-testid="firebase-rules-selftest"
              style={{ borderColor: tokens.borderSubtle, backgroundColor: tokens.card }}
              className="mt-2 rounded-lg border p-2.5 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: tokens.deepAccent }} className="text-[11px] font-bold">
                  Rules Self-Test
                </span>
                <span style={{ color: tokens.textSecondary }} className="text-[10px] font-mono">
                  {diag.rulesSelfTest.filter((c) => c.status === 'pass').length} pass /{' '}
                  {diag.rulesSelfTest.filter((c) => c.status === 'fail').length} fail /{' '}
                  {diag.rulesSelfTest.filter((c) => c.status === 'skipped').length} skipped
                </span>
              </div>
              {diag.rulesSelfTest.map((item) => (
                <div
                  key={item.id}
                  data-testid={`rules-selftest-${item.id}`}
                  style={{ borderColor: tokens.borderSubtle }}
                  className="border-t pt-1.5 first:border-t-0 first:pt-0 space-y-0.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                      <span
                        style={{ backgroundColor: tokens.surface, color: tokens.textSecondary }}
                        className="px-1.5 py-0.5 rounded text-[9px] font-mono uppercase"
                      >
                        {item.role}
                      </span>
                      <span style={{ color: tokens.textPrimary }} className="font-semibold text-[11px]">
                        {item.label}
                      </span>
                      <span style={{ color: tokens.textSecondary }} className="text-[10px] font-mono">
                        (expect {item.expected})
                      </span>
                    </div>
                    {renderStatusPill(item.status, item.status.toUpperCase())}
                  </div>
                  <div style={{ color: tokens.textSecondary }} className="text-[10px]">
                    {item.detail}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Images found / missing summary */}
      <div
        dir="ltr"
        style={{ backgroundColor: tokens.surface, borderColor: tokens.borderSubtle }}
        className="rounded-xl border p-3 text-[11px] space-y-1"
      >
        <div className="font-bold" style={{ color: tokens.textPrimary }}>
          Images count (Ya&apos;rub prompts: {promptIds.length})
        </div>
        <div style={{ color: tokens.textSecondary }} className="text-[10px] font-mono">
          Local IndexedDB: {localReadyCount} found / {Math.max(0, promptIds.length - localReadyCount)} missing
        </div>
        {cloudAudit && (
          <div
            data-testid="firebase-cloud-images-audit-summary"
            style={{ color: tokens.textSecondary }}
            className="text-[10px] font-mono"
          >
            {cloudAudit.error
              ? `Firestore cloud error: ${cloudAudit.error}`
              : `Firestore Cloud: ${cloudAudit.foundIds.length} found / ${cloudAudit.missingIds.length} missing${
                  cloudAudit.indexVersion ? ` (v${cloudAudit.indexVersion})` : ''
                }`}
          </div>
        )}
        {storageAudit && (
          <div style={{ color: tokens.textSecondary }} className="text-[10px] font-mono">
            {storageAudit.error
              ? `Storage error: ${storageAudit.error}`
              : `Firebase Storage: ${storageAudit.foundIds.length} found / ${storageAudit.missingIds.length} missing`}
          </div>
        )}
      </div>

      {/* Admin-only Storage Uploader (strictly hidden for non-admins) */}
      {isAdmin && (
        <div
          dir="ltr"
          data-testid="firebase-admin-storage-uploader"
          style={{
            backgroundColor: isDark ? 'rgba(14, 92, 77, 0.14)' : '#EFFAF5',
            borderColor: '#0E5C4D',
          }}
          className="rounded-xl border p-3 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold" style={{ color: tokens.deepAccent }}>
              Admin Storage Uploader (images/{'{imageId}'}.jpg)
            </span>
            {renderStatusPill('pass', 'Max 1600px JPEG')}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={uploadId}
              onChange={(e) => setUploadId(e.target.value)}
              placeholder="yarub-hero"
              style={{
                backgroundColor: tokens.card,
                borderColor: tokens.borderSubtle,
                color: tokens.textPrimary,
              }}
              className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg border text-xs font-mono"
            />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleAdminUpload(file);
              }}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              style={{ backgroundColor: '#0E5C4D', color: '#FFFFFF' }}
              className="px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {uploading ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
              <span>Upload / Replace</span>
            </button>
          </div>
          {storageAudit && storageAudit.missingIds.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {storageAudit.missingIds.slice(0, 8).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setUploadId(id)}
                  style={{
                    backgroundColor: tokens.card,
                    borderColor: tokens.borderSubtle,
                    color: tokens.textSecondary,
                  }}
                  className="px-1.5 py-0.5 rounded border text-[10px] font-mono cursor-pointer hover:opacity-80"
                >
                  {id}
                </button>
              ))}
              {storageAudit.missingIds.length > 8 && (
                <span style={{ color: tokens.textSecondary }} className="text-[10px] font-mono self-center">
                  +{storageAudit.missingIds.length - 8} more
                </span>
              )}
            </div>
          )}
          {uploadMessage && (
            <div style={{ color: tokens.textPrimary }} className="text-[10px] font-mono break-all">
              {uploadMessage}
            </div>
          )}
          {lastUploadedUrl && (
            <img
              src={lastUploadedUrl}
              alt={uploadId}
              className="w-24 h-24 object-cover rounded-lg border"
            />
          )}
        </div>
      )}

      {/* Admin-only Firestore Cloud Image Uploader (WebP full + 320px thumb + catalog index) */}
      {isAdmin && (
        <div
          dir="ltr"
          data-testid="firebase-admin-cloud-image-uploader"
          style={{
            backgroundColor: isDark ? 'rgba(14, 92, 77, 0.14)' : '#EFFAF5',
            borderColor: '#0E5C4D',
          }}
          className="rounded-xl border p-3 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold" style={{ color: tokens.deepAccent }}>
              Admin Firestore Cloud Image Uploader (WebP + 320px thumb)
            </span>
            {renderStatusPill('pass', '≤1200px / 900KB')}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={cloudUploadId}
              onChange={(e) => setCloudUploadId(e.target.value)}
              placeholder="yarub-hero"
              style={{
                backgroundColor: tokens.card,
                borderColor: tokens.borderSubtle,
                color: tokens.textPrimary,
              }}
              className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg border text-xs font-mono"
            />
            <input
              ref={cloudFileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleCloudImageUpload(file);
              }}
            />
            <button
              type="button"
              disabled={cloudUploading}
              onClick={() => cloudFileInputRef.current?.click()}
              style={{ backgroundColor: '#0E5C4D', color: '#FFFFFF' }}
              className="px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {cloudUploading ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
              <span>Upload WebP Pair</span>
            </button>
          </div>
          {cloudAudit && cloudAudit.missingIds.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {cloudAudit.missingIds.slice(0, 8).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setCloudUploadId(id)}
                  style={{
                    backgroundColor: tokens.card,
                    borderColor: tokens.borderSubtle,
                    color: tokens.textSecondary,
                  }}
                  className="px-1.5 py-0.5 rounded border text-[10px] font-mono cursor-pointer hover:opacity-80"
                >
                  {id}
                </button>
              ))}
              {cloudAudit.missingIds.length > 8 && (
                <span style={{ color: tokens.textSecondary }} className="text-[10px] font-mono self-center">
                  +{cloudAudit.missingIds.length - 8} more
                </span>
              )}
            </div>
          )}
          {cloudUploadMessage && (
            <div style={{ color: tokens.textPrimary }} className="text-[10px] font-mono break-all">
              {cloudUploadMessage}
            </div>
          )}
          {lastCloudThumbUrl && (
            <img
              src={lastCloudThumbUrl}
              alt={cloudUploadId}
              className="w-24 h-24 object-cover rounded-lg border"
            />
          )}
        </div>
      )}
    </Card>
  );
};

export default FirebaseCheckPanel;
