/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Hidden Admin Audio Studio (/admin/audio) — NEVER linked in public navigation.
 * Protected by Firebase Auth Google Sign-In strictly checking serby7110@gmail.com.
 * Supports story/lang/voice/chapter selection, pre-generation Dry-Run cost estimate,
 * live NDJSON generation progress, skip-existing files, retry failed paragraphs,
 * inline audio preview, explicit "no-audio" marking, and manifest export.
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ShieldCheck,
  LogOut,
  Play,
  Square,
  RefreshCw,
  DollarSign,
  Download,
  AlertTriangle,
  CheckCircle2,
  Ban,
  ChevronRight,
  Mic,
} from 'lucide-react';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/i18n';
import type { AppLang } from '../i18n';
import { MODULAR_STORY_IDS, loadModularStory, type ResolvedModularStory } from '../content/storyLoader';
import {
  ALLOWED_ADMIN_EMAIL,
  GEMINI_TTS_MODEL,
  TTS_VOICES,
  type NeuralVoiceGender,
} from '../content/ttsConfig';
import {
  buildAudioStreamUrl,
  estimateChapterDryRun,
  type DryRunEstimate,
} from '../utils/neuralAudioUtils';
import { setRuntimeAudioManifest, useAudioManifest } from '../utils/audioManifestRuntime';
import {
  getAdminBearerToken,
  signInAdminWithGoogle,
  signOutAdmin,
  subscribeAdminAuth,
  type AdminAuthSession,
} from '../lib/adminAuth';

export interface AdminAudioScreenProps {
  onBack: () => void;
}

type ParagraphJobStatus = 'pending' | 'generating' | 'done' | 'skipped' | 'error';

interface ParagraphProgressItem {
  key: string;
  chapterId: string;
  blockIndex: number;
  previewText: string;
  storagePath: string;
  status: ParagraphJobStatus;
  error?: string;
}

function getGenerateAudioEndpoint(): string {
  const envUrl =
    typeof import.meta !== 'undefined'
      ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_GENERATE_AUDIO_URL
      : undefined;
  if (envUrl && envUrl.trim()) {
    return envUrl.trim().replace(/\/+$/, '');
  }
  return 'https://us-central1-uplifted-cipher-wcxst.cloudfunctions.net/generateAudio';
}

export const AdminAudioScreen: React.FC<AdminAudioScreenProps> = ({ onBack }) => {
  const { tokens, isDark } = useTheme();
  const { t, dir } = useI18n();
  const manifest = useAudioManifest();

  const [authSession, setAuthSession] = useState<AdminAuthSession>({
    user: null,
    isAuthorized: false,
    email: null,
  });
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [storyId, setStoryId] = useState<string>(MODULAR_STORY_IDS[0]);
  const [targetLang, setTargetLang] = useState<AppLang>('ar');
  const [voice, setVoice] = useState<NeuralVoiceGender>('male');
  const [chapterId, setChapterId] = useState<string>('');
  const [skipExisting, setSkipExisting] = useState<boolean>(true);

  const [loadedStory, setLoadedStory] = useState<ResolvedModularStory | null>(null);
  const [dryRunResult, setDryRunResult] = useState<DryRunEstimate | null>(null);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [progressRows, setProgressRows] = useState<ParagraphProgressItem[]>([]);
  const [completedCount, setCompletedCount] = useState<number>(0);

  const [previewUrlPlaying, setPreviewUrlPlaying] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewObjectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    const unsub = subscribeAdminAuth((session) => {
      setAuthSession(session);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    let cancelled = false;
    setDryRunResult(null);
    setProgressRows([]);
    loadModularStory(storyId, targetLang)
      .then((res) => {
        if (!cancelled) {
          setLoadedStory(res);
          setChapterId('');
        }
      })
      .catch(() => {
        if (!cancelled) setLoadedStory(null);
      });
    return () => {
      cancelled = true;
    };
  }, [storyId, targetLang]);

  useEffect(() => {
    return () => {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      if (previewObjectUrlRef.current) {
        URL.revokeObjectURL(previewObjectUrlRef.current);
      }
    };
  }, []);

  const chaptersList = useMemo(() => loadedStory?.chapters ?? [], [loadedStory]);

  const computeDryRun = (): DryRunEstimate | null => {
    if (!loadedStory) return null;
    const estimate = estimateChapterDryRun(
      loadedStory.chapters.map((c) => ({ id: c.descriptor.id, blocks: c.content })),
      storyId,
      targetLang,
      voice,
      chapterId || undefined
    );
    setDryRunResult(estimate);
    setProgressRows(
      estimate.paragraphs.map((p) => ({
        key: `${p.chapterId}::${p.blockIndex}`,
        chapterId: p.chapterId,
        blockIndex: p.blockIndex,
        previewText: p.preparedText.slice(0, 90),
        storagePath: p.storagePath,
        status: 'pending',
      }))
    );
    setCompletedCount(0);
    return estimate;
  };

  const handleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const session = await signInAdminWithGoogle();
      setAuthSession(session);
      if (session.user && !session.isAuthorized) {
        setAuthError(
          t('adminAudio.unauthorizedEmail', {
            email: session.email || '',
            allowed: ALLOWED_ADMIN_EMAIL,
          })
        );
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setAuthBusy(false);
    }
  };

  const runGeneration = async (onlyParagraphs?: Array<{ chapterId: string; blockIndex: number }>) => {
    if (!authSession.isAuthorized || isGenerating) return;
    if (!dryRunResult && !onlyParagraphs) {
      computeDryRun();
    }

    const token = await getAdminBearerToken();
    if (!token) {
      setAuthError('Unable to retrieve verified admin token.');
      return;
    }

    setIsGenerating(true);
    setStatusMessage(null);
    setCompletedCount(0);

    try {
      const response = await fetch(getGenerateAudioEndpoint(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          storyId,
          lang: targetLang,
          voice,
          chapterId: chapterId || undefined,
          skipExisting: onlyParagraphs ? false : skipExisting,
          onlyParagraphs,
        }),
      });

      if (!response.ok || !response.body) {
        const errText = await response.text().catch(() => '');
        throw new Error(errText || `HTTP ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;
          try {
            const evt = JSON.parse(line) as {
              type: string;
              chapterId?: string;
              blockIndex?: number;
              error?: string;
              manifest?: unknown;
              succeededCount?: number;
            };
            const rowKey =
              evt.chapterId && typeof evt.blockIndex === 'number'
                ? `${evt.chapterId}::${evt.blockIndex}`
                : '';

            if (evt.type === 'progress' && rowKey) {
              setCompletedCount((c) => c + 1);
              setProgressRows((prev) =>
                prev.map((row) => (row.key === rowKey ? { ...row, status: 'done', error: undefined } : row))
              );
            } else if (evt.type === 'skip' && rowKey) {
              setCompletedCount((c) => c + 1);
              setProgressRows((prev) =>
                prev.map((row) => (row.key === rowKey ? { ...row, status: 'skipped', error: undefined } : row))
              );
            } else if (evt.type === 'error' && rowKey) {
              setCompletedCount((c) => c + 1);
              setProgressRows((prev) =>
                prev.map((row) => (row.key === rowKey ? { ...row, status: 'error', error: evt.error } : row))
              );
            } else if (evt.type === 'complete') {
              if (evt.manifest && typeof evt.manifest === 'object') {
                setRuntimeAudioManifest(evt.manifest as Record<string, unknown>);
              }
              setStatusMessage(
                t('adminAudio.completedSummary', { count: evt.succeededCount ?? 0 })
              );
            }
          } catch {
            // Skip malformed progress line
          }
        }
      }
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Generation failed');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleMarkChapterNoAudio = async () => {
    if (!chapterId || !authSession.isAuthorized) return;
    const token = await getAdminBearerToken();
    if (!token) return;
    try {
      const res = await fetch(getGenerateAudioEndpoint(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          storyId,
          lang: targetLang,
          voice,
          chapterId,
          markNoAudio: true,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { manifest?: Record<string, unknown> };
        if (data.manifest) {
          setRuntimeAudioManifest(data.manifest);
        }
        setStatusMessage(t('adminAudio.markedNoAudio'));
      }
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed');
    }
  };

  const handlePreviewParagraph = async (chId: string, blockIdx: number) => {
    const url = buildAudioStreamUrl(storyId, targetLang, voice, chId, blockIdx);
    if (previewUrlPlaying === `${chId}::${blockIdx}`) {
      previewAudioRef.current?.pause();
      setPreviewUrlPlaying(null);
      return;
    }

    const token = await getAdminBearerToken();
    if (!token) return;

    try {
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setStatusMessage(`Preview HTTP ${res.status}`);
        return;
      }
      const blob = await res.blob();
      if (previewObjectUrlRef.current) {
        URL.revokeObjectURL(previewObjectUrlRef.current);
      }
      const objUrl = URL.createObjectURL(blob);
      previewObjectUrlRef.current = objUrl;
      if (!previewAudioRef.current) {
        previewAudioRef.current = new Audio();
      }
      previewAudioRef.current.src = objUrl;
      previewAudioRef.current.onended = () => setPreviewUrlPlaying(null);
      setPreviewUrlPlaying(`${chId}::${blockIdx}`);
      await previewAudioRef.current.play();
    } catch (err) {
      setPreviewUrlPlaying(null);
      setStatusMessage(err instanceof Error ? err.message : 'Preview playback failed');
    }
  };

  const handleDownloadManifestJson = () => {
    const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'audio-manifest.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const failedRows = useMemo(() => progressRows.filter((r) => r.status === 'error'), [progressRows]);

  return (
    <div
      data-testid="admin-audio-screen"
      dir={dir}
      style={{ backgroundColor: tokens.background, color: tokens.textPrimary }}
      className="min-h-screen px-4 py-6"
    >
      <div className="max-w-3xl mx-auto space-y-5">
        <header className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            style={{
              backgroundColor: tokens.card,
              borderColor: tokens.border,
              color: tokens.deepAccent,
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer min-h-[42px]"
          >
            <ChevronRight size={16} className={dir === 'ltr' ? 'rotate-180' : ''} />
            <span>{t('common.close')}</span>
          </button>

          <div className="flex items-center gap-2">
            <Mic size={18} style={{ color: tokens.deepAccent }} />
            <h1 className="font-['Aref_Ruqaa',serif] text-xl font-bold">{t('adminAudio.title')}</h1>
          </div>

          {authSession.user && (
            <button
              type="button"
              onClick={() => void signOutAdmin()}
              style={{
                backgroundColor: tokens.surface,
                borderColor: tokens.border,
                color: tokens.textSecondary,
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer"
            >
              <LogOut size={14} />
              <span>{t('adminAudio.signOut')}</span>
            </button>
          )}
        </header>

        {!authSession.isAuthorized ? (
          <section
            data-testid="admin-audio-auth-gate"
            style={{ backgroundColor: tokens.card, borderColor: tokens.border }}
            className="p-6 rounded-[24px] border shadow-sm space-y-4 text-center"
          >
            <div
              style={{
                backgroundColor: isDark ? 'rgba(127, 209, 174, 0.16)' : '#E5F7EF',
                color: tokens.deepAccent,
              }}
              className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
            >
              <ShieldCheck size={24} />
            </div>

            <div className="space-y-1">
              <h2 className="text-lg font-bold">{t('adminAudio.authTitle')}</h2>
              <p style={{ color: tokens.textSecondary }} className="text-xs max-w-md mx-auto">
                {t('adminAudio.authSubtitle', { email: ALLOWED_ADMIN_EMAIL })}
              </p>
            </div>

            {(authError || (authSession.user && !authSession.isAuthorized)) && (
              <div
                style={{
                  backgroundColor: isDark ? 'rgba(217, 83, 79, 0.14)' : '#FDECEC',
                  borderColor: '#D9534F',
                  color: '#D9534F',
                }}
                className="p-3 rounded-xl border text-xs font-bold"
              >
                {authError ||
                  t('adminAudio.unauthorizedEmail', {
                    email: authSession.email || '',
                    allowed: ALLOWED_ADMIN_EMAIL,
                  })}
              </div>
            )}

            <button
              type="button"
              data-testid="admin-audio-signin-btn"
              onClick={() => void handleSignIn()}
              disabled={authBusy}
              style={{ backgroundColor: tokens.primaryMint, color: '#0E5C4D' }}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-bold cursor-pointer disabled:opacity-60 min-h-[46px]"
            >
              <ShieldCheck size={16} />
              <span>{authBusy ? t('common.loading') : t('adminAudio.signInGoogle')}</span>
            </button>
          </section>
        ) : (
          <div className="space-y-4">
            {/* Configuration & Target Selection */}
            <section
              style={{ backgroundColor: tokens.card, borderColor: tokens.border }}
              className="p-5 rounded-[24px] border shadow-xs space-y-4"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="text-xs font-bold" style={{ color: tokens.deepAccent }}>
                  {t('adminAudio.signedInAs', { email: authSession.email || ALLOWED_ADMIN_EMAIL })}
                </div>
                <span
                  style={{ backgroundColor: tokens.surface, color: tokens.coolBlueAccent }}
                  className="text-[11px] font-mono px-2.5 py-1 rounded-full"
                >
                  {GEMINI_TTS_MODEL} • {TTS_VOICES[targetLang][voice]}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 text-xs font-bold">
                  <span>{t('adminAudio.storyLabel')}</span>
                  <select
                    data-testid="admin-audio-story-select"
                    value={storyId}
                    onChange={(e) => setStoryId(e.target.value)}
                    style={{
                      backgroundColor: tokens.surface,
                      borderColor: tokens.border,
                      color: tokens.textPrimary,
                    }}
                    className="w-full p-2.5 rounded-xl border text-xs"
                  >
                    {MODULAR_STORY_IDS.map((id) => (
                      <option key={id} value={id}>
                        {id}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 text-xs font-bold">
                  <span>{t('adminAudio.languageLabel')}</span>
                  <select
                    data-testid="admin-audio-lang-select"
                    value={targetLang}
                    onChange={(e) => setTargetLang(e.target.value as AppLang)}
                    style={{
                      backgroundColor: tokens.surface,
                      borderColor: tokens.border,
                      color: tokens.textPrimary,
                    }}
                    className="w-full p-2.5 rounded-xl border text-xs"
                  >
                    <option value="ar">ar</option>
                    <option value="en">en</option>
                    <option value="id">id</option>
                    <option value="th">th</option>
                  </select>
                </label>

                <label className="space-y-1 text-xs font-bold">
                  <span>{t('adminAudio.voiceLabel')}</span>
                  <select
                    data-testid="admin-audio-voice-select"
                    value={voice}
                    onChange={(e) => setVoice(e.target.value as NeuralVoiceGender)}
                    style={{
                      backgroundColor: tokens.surface,
                      borderColor: tokens.border,
                      color: tokens.textPrimary,
                    }}
                    className="w-full p-2.5 rounded-xl border text-xs"
                  >
                    <option value="male">
                      {t('speech.genderMan')} ({TTS_VOICES[targetLang].male})
                    </option>
                    <option value="female">
                      {t('speech.genderWoman')} ({TTS_VOICES[targetLang].female})
                    </option>
                  </select>
                </label>

                <label className="space-y-1 text-xs font-bold">
                  <span>{t('adminAudio.chapterLabel')}</span>
                  <select
                    data-testid="admin-audio-chapter-select"
                    value={chapterId}
                    onChange={(e) => setChapterId(e.target.value)}
                    style={{
                      backgroundColor: tokens.surface,
                      borderColor: tokens.border,
                      color: tokens.textPrimary,
                    }}
                    className="w-full p-2.5 rounded-xl border text-xs"
                  >
                    <option value="">{t('adminAudio.allChapters')}</option>
                    {chaptersList.map((ch) => (
                      <option key={ch.descriptor.id} value={ch.descriptor.id}>
                        {ch.descriptor.id} — {ch.title}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={skipExisting}
                  onChange={(e) => setSkipExisting(e.target.checked)}
                />
                <span>{t('adminAudio.skipExisting')}</span>
              </label>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  data-testid="admin-audio-dry-run-btn"
                  onClick={computeDryRun}
                  disabled={isGenerating || !loadedStory}
                  style={{
                    backgroundColor: tokens.surface,
                    borderColor: tokens.border,
                    color: tokens.deepAccent,
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border text-xs font-bold cursor-pointer min-h-[42px]"
                >
                  <DollarSign size={14} />
                  <span>{t('adminAudio.dryRunBtn')}</span>
                </button>

                <button
                  type="button"
                  data-testid="admin-audio-generate-btn"
                  onClick={() => void runGeneration()}
                  disabled={isGenerating || !loadedStory}
                  style={{ backgroundColor: tokens.primaryMint, color: '#0E5C4D' }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 min-h-[42px]"
                >
                  <Play size={14} />
                  <span>
                    {isGenerating ? t('adminAudio.generating') : t('adminAudio.generateBtn')}
                  </span>
                </button>

                {failedRows.length > 0 && (
                  <button
                    type="button"
                    data-testid="admin-audio-retry-btn"
                    onClick={() =>
                      void runGeneration(
                        failedRows.map((r) => ({ chapterId: r.chapterId, blockIndex: r.blockIndex }))
                      )
                    }
                    disabled={isGenerating}
                    style={{
                      backgroundColor: '#FFF3CD',
                      borderColor: '#E0A800',
                      color: '#664D03',
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border text-xs font-bold cursor-pointer min-h-[42px]"
                  >
                    <RefreshCw size={14} />
                    <span>{t('adminAudio.retryFailed', { count: failedRows.length })}</span>
                  </button>
                )}

                {chapterId && (
                  <button
                    type="button"
                    onClick={() => void handleMarkChapterNoAudio()}
                    disabled={isGenerating}
                    style={{
                      backgroundColor: tokens.surface,
                      borderColor: tokens.borderSubtle,
                      color: tokens.textSecondary,
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-bold cursor-pointer min-h-[42px]"
                  >
                    <Ban size={14} />
                    <span>{t('adminAudio.markNoAudio')}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleDownloadManifestJson}
                  style={{
                    backgroundColor: tokens.surface,
                    borderColor: tokens.borderSubtle,
                    color: tokens.deepAccent,
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-bold cursor-pointer min-h-[42px]"
                >
                  <Download size={14} />
                  <span>{t('adminAudio.exportManifest')}</span>
                </button>
              </div>

              {statusMessage && (
                <div
                  style={{ backgroundColor: tokens.surface, borderColor: tokens.borderSubtle }}
                  className="p-3 rounded-xl border text-xs font-bold"
                >
                  {statusMessage}
                </div>
              )}
            </section>

            {/* Dry-Run Cost & Paragraph Summary */}
            {dryRunResult && (
              <section
                data-testid="admin-audio-dry-run-panel"
                style={{ backgroundColor: tokens.card, borderColor: tokens.border }}
                className="p-4 rounded-[22px] border grid grid-cols-2 sm:grid-cols-4 gap-3 text-center"
              >
                <div className="p-2.5 rounded-xl" style={{ backgroundColor: tokens.surface }}>
                  <div className="text-[11px]" style={{ color: tokens.textSecondary }}>
                    {t('adminAudio.paragraphsCount')}
                  </div>
                  <div className="text-base font-mono font-bold" style={{ color: tokens.deepAccent }}>
                    {dryRunResult.paragraphCount}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl" style={{ backgroundColor: tokens.surface }}>
                  <div className="text-[11px]" style={{ color: tokens.textSecondary }}>
                    {t('adminAudio.skippedQuranCount')}
                  </div>
                  <div className="text-base font-mono font-bold" style={{ color: tokens.deepAccent }}>
                    {dryRunResult.skippedQuranCount}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl" style={{ backgroundColor: tokens.surface }}>
                  <div className="text-[11px]" style={{ color: tokens.textSecondary }}>
                    {t('adminAudio.estDuration')}
                  </div>
                  <div className="text-base font-mono font-bold" style={{ color: tokens.deepAccent }}>
                    ~{Math.max(1, Math.round(dryRunResult.estimatedAudioSeconds / 60))}m
                  </div>
                </div>
                <div className="p-2.5 rounded-xl" style={{ backgroundColor: tokens.surface }}>
                  <div className="text-[11px]" style={{ color: tokens.textSecondary }}>
                    {t('adminAudio.estUsdCost')}
                  </div>
                  <div className="text-base font-mono font-bold" style={{ color: tokens.coolBlueAccent }}>
                    ${dryRunResult.estimatedUsdCost.toFixed(4)}
                  </div>
                </div>
              </section>
            )}

            {/* Progress & Paragraph Rows */}
            {progressRows.length > 0 && (
              <section
                style={{ backgroundColor: tokens.card, borderColor: tokens.border }}
                className="p-4 rounded-[22px] border space-y-3"
              >
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>{t('adminAudio.progressLabel')}</span>
                  <span className="font-mono">
                    {completedCount}/{progressRows.length}
                  </span>
                </div>

                <div className="w-full h-2 rounded-full overflow-hidden" style={{ backgroundColor: tokens.surface }}>
                  <div
                    className="h-full transition-all"
                    style={{
                      width: `${Math.round((completedCount / Math.max(1, progressRows.length)) * 100)}%`,
                      backgroundColor: tokens.primaryMint,
                    }}
                  />
                </div>

                <div className="space-y-2 max-h-[380px] overflow-y-auto">
                  {progressRows.map((row) => {
                    const isPlayingPreview = previewUrlPlaying === row.key;
                    return (
                      <div
                        key={row.key}
                        style={{ backgroundColor: tokens.surface, borderColor: tokens.borderSubtle }}
                        className="p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5 font-mono text-[11px]">
                            {row.status === 'done' || row.status === 'skipped' ? (
                              <CheckCircle2 size={13} style={{ color: tokens.deepAccent }} />
                            ) : row.status === 'error' ? (
                              <AlertTriangle size={13} style={{ color: '#D9534F' }} />
                            ) : null}
                            <span className="font-bold">
                              {row.chapterId} #{row.blockIndex}
                            </span>
                            <span style={{ color: tokens.textSecondary }}>({row.status})</span>
                          </div>
                          <p className="truncate text-[11px]" style={{ color: tokens.textSecondary }}>
                            {row.error || row.previewText}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => void handlePreviewParagraph(row.chapterId, row.blockIndex)}
                          style={{
                            backgroundColor: tokens.card,
                            borderColor: tokens.border,
                            color: tokens.deepAccent,
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer shrink-0"
                        >
                          {isPlayingPreview ? <Square size={11} /> : <Play size={11} />}
                          <span>{t('speech.preview')}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminAudioScreen;
