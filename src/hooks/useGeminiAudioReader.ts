/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Whole-Chapter Continuous Gemini TTS Audio Player Hook:
 * - Checks IndexedDB for single merged whole-chapter WAV first (instant native seek)
 * - Otherwise starts playing as soon as Chunk 0 resolves using ping-pong double-buffered
 *   HTMLAudioElements (Audio A / Audio B) while synthesizing next 2 chunks in background
 * - Once all chunks resolve, merges into ONE canonical .wav file in IndexedDB
 * - Inserts exact silence gaps (250ms boundary, 450ms note, 1500ms where Quran was skipped)
 * - Supports whole-chapter seeking, long-press "Start from paragraph", soft paragraph tracking,
 *   Follow Along toggle, Auto-play Next Chapter toggle (default OFF), speed (0.7x-1.3x),
 *   sleep timer (15/30/60m), and full Media Session lock-screen controls
 * - NEVER falls back to Web Speech API mid-chapter: pauses cleanly with Retry button on error
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppLang } from '../i18n';
import { GEMINI_TTS_MODEL, type NeuralVoiceGender } from '../content/ttsConfig';
import type { SpeechReaderState } from './useSpeechReader';
import {
  CHAPTER_PAUSE_MS,
  LANG_TO_BCP47,
  NARRATION_PLAYER_PREFS_EVENT,
  applyPronunciationDictionary,
  clampTtsRate,
  loadAutoPlayNextChapter,
  loadFollowAlong,
  loadNarrationSettings,
  loadNarrationStyleMode,
  saveAutoPlayNextChapter,
  saveFollowAlong,
  saveNarrationSettings,
  selectBestVoice,
  type SleepTimerMinutes,
} from '../utils/ttsUtils';
import {
  loadPreferredNeuralVoice,
  savePreferredNeuralVoice,
} from '../utils/neuralAudioUtils';
import {
  GeminiTtsError,
  buildChapterTtsPlan,
  computeChapterMergedCacheKey,
  estimateActiveBlockAtTime,
  estimateTimestampForBlock,
  estimateTotalChapterSeconds,
  resolveGeminiVoiceName,
  sharedGeminiTtsQueue,
  type ChapterTtsPlan,
  type ChunkTimingInfo,
  type GeminiQueueItem,
  type GeminiTtsErrorCode,
} from '../utils/geminiTtsUtils';
import { browserGeminiAudioCache } from '../utils/geminiAudioCache';
import {
  concatenateWavClipsToMergedWav,
  encodePcm16ToWavBytes,
  getWavDurationSeconds,
  uint8ArrayToBase64,
} from '../utils/wavAudioUtils';

export const GEMINI_VOICE_CHANGED_EVENT = 'mustakshif:neural-voice-changed';

export type GeminiFallbackNoticeKind = 'quota' | 'daily_limit' | 'error';

export interface GeminiFallbackNotice {
  kind: GeminiFallbackNoticeKind;
  nonce: number;
}

export interface GeminiPlaybackErrorState {
  code: GeminiTtsErrorCode;
  message: string;
  retryChunkIndex: number;
}

export interface GeminiPlayMetadata {
  storyTitle: string;
  chapterTitle: string;
  narratorLabel?: string;
}

export interface GeminiPlayOptions {
  startItemIndex?: number;
  startBlockIndex?: number;
  startTimeSeconds?: number;
  langOverride?: AppLang;
  metadata?: GeminiPlayMetadata;
  cacheKeyMeta?: {
    partId?: string;
    includeNotes?: boolean;
  };
  forceOnComplete?: boolean;
  completeDelayMs?: number;
  onComplete?: () => void;
}

export interface UseGeminiAudioReaderResult {
  state: SpeechReaderState;
  isPreparing: boolean;
  isMergedPlayback: boolean;
  errorState: GeminiPlaybackErrorState | null;
  clearError: () => void;
  retryFailedChunk: () => void;
  fallbackNotice: GeminiFallbackNotice | null;
  dismissFallbackNotice: () => void;
  speed: number;
  setSpeed: (next: number) => void;
  preferredVoice: NeuralVoiceGender;
  setPreferredVoice: (voice: NeuralVoiceGender) => void;
  followAlong: boolean;
  setFollowAlong: (enabled: boolean) => void;
  autoPlayNextChapter: boolean;
  setAutoPlayNextChapter: (enabled: boolean) => void;
  elapsedSeconds: number;
  totalEstimatedSeconds: number;
  readyChunksCount: number;
  currentIndex: number;
  totalItems: number;
  activeBlockIndex: number;
  sleepTimerMinutes: SleepTimerMinutes | null;
  sleepRemainingSeconds: number;
  setSleepTimer: (minutes: SleepTimerMinutes | null) => void;
  playChapter: (plan: ChapterTtsPlan, opts?: GeminiPlayOptions) => void;
  playQueue: (items: GeminiQueueItem[], opts?: GeminiPlayOptions) => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  seekToTime: (seconds: number) => void;
  seekToParagraph: (blockIndex: number) => void;
  skipNext: () => void;
  skipPrev: () => void;
  skipToItem: (itemIdx: number) => void;
  previewGeminiVoice: (
    gender: NeuralVoiceGender,
    sampleText: string,
    overrideLang?: AppLang
  ) => Promise<void>;
  stopPreview: () => void;
  previewingGender: NeuralVoiceGender | null;
  isPreviewPreparing: boolean;
}

/** Tiny 8ms silent PCM WAV used solely to unlock both ping-pong HTMLAudioElements inside user tap gesture */
const SILENT_UNLOCK_WAV_DATA_URI = (() => {
  const silentPcm = new Uint8Array(192 * 2);
  const wav = encodePcm16ToWavBytes(silentPcm, 24000, 1);
  return `data:audio/wav;base64,${uint8ArrayToBase64(wav)}`;
})();

function makeWavBlobUrl(wavBytes: Uint8Array): string {
  const copy = new Uint8Array(wavBytes.byteLength);
  copy.set(wavBytes);
  const blob = new Blob([copy.buffer], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

function legacyItemsToChapterPlan(items: readonly GeminiQueueItem[]): ChapterTtsPlan {
  const blocks = items
    .filter((i) => i.kind === 'speech' && i.rawText.trim().length > 0)
    .map((i) => ({ type: 'p' as const, text: i.rawText }));
  return buildChapterTtsPlan({ blocks });
}

export function useGeminiAudioReader(lang: AppLang): UseGeminiAudioReaderResult {
  const [state, setState] = useState<SpeechReaderState>('idle');
  const [isPreparing, setIsPreparing] = useState<boolean>(false);
  const [isMergedPlayback, setIsMergedPlayback] = useState<boolean>(false);
  const [errorState, setErrorState] = useState<GeminiPlaybackErrorState | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState<GeminiFallbackNotice | null>(null);
  const [speed, setSpeedState] = useState<number>(() =>
    clampTtsRate(loadNarrationSettings(lang).rate)
  );
  const [preferredVoice, setPreferredVoiceState] = useState<NeuralVoiceGender>(() =>
    loadPreferredNeuralVoice(lang)
  );
  const [followAlong, setFollowAlongState] = useState<boolean>(() => loadFollowAlong());
  const [autoPlayNextChapter, setAutoPlayNextChapterState] = useState<boolean>(() =>
    loadAutoPlayNextChapter()
  );
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [totalEstimatedSeconds, setTotalEstimatedSeconds] = useState<number>(0);
  const [readyChunksCount, setReadyChunksCount] = useState<number>(0);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [totalItems, setTotalItems] = useState<number>(0);
  const [activeBlockIndex, setActiveBlockIndex] = useState<number>(-1);
  const [sleepTimerMinutes, setSleepTimerMinutesState] =
    useState<SleepTimerMinutes | null>(null);
  const [sleepRemainingSeconds, setSleepRemainingSeconds] = useState<number>(0);
  const [previewingGender, setPreviewingGender] = useState<NeuralVoiceGender | null>(null);
  const [isPreviewPreparing, setIsPreviewPreparing] = useState<boolean>(false);

  // Double-buffered ping-pong audio elements ('A' and 'B')
  const audioARef = useRef<HTMLAudioElement | null>(null);
  const audioBRef = useRef<HTMLAudioElement | null>(null);
  const activeSlotRef = useRef<'A' | 'B'>('A');
  const slotUrlRef = useRef<{ A: string | null; B: string | null }>({ A: null, B: null });
  const preloadedChunkForSlotRef = useRef<{ A: number | null; B: number | null }>({
    A: null,
    B: null,
  });

  const planRef = useRef<ChapterTtsPlan | null>(null);
  const chunkWavsRef = useRef<Array<Uint8Array | undefined>>([]);
  const chunkTimingsRef = useRef<Array<ChunkTimingInfo | undefined>>([]);
  const chapterCacheKeyRef = useRef<string | null>(null);
  const mergedCachedSavedRef = useRef<boolean>(false);
  const isMergedModeRef = useRef<boolean>(false);

  const activeChunkIdxRef = useRef<number>(0);
  const playbackRunIdRef = useRef<number>(0);
  const playbackLangRef = useRef<AppLang>(lang);
  const preferredVoiceRef = useRef<NeuralVoiceGender>(preferredVoice);
  const speedRef = useRef<number>(speed);
  const autoPlayNextRef = useRef<boolean>(autoPlayNextChapter);
  const pausedRef = useRef<boolean>(false);
  const stoppedRef = useRef<boolean>(true);
  const pauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sleepIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const fallbackNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCompleteRef = useRef<(() => void) | undefined>(undefined);
  const forceOnCompleteRef = useRef<boolean>(false);
  const completeDelayMsRef = useRef<number | undefined>(undefined);
  const metadataRef = useRef<GeminiPlayMetadata>({ storyTitle: '', chapterTitle: '' });
  const audioUnlockedRef = useRef<boolean>(false);

  useEffect(() => {
    const loadedRate = clampTtsRate(loadNarrationSettings(lang).rate);
    speedRef.current = loadedRate;
    setSpeedState(loadedRate);
    const loadedVoice = loadPreferredNeuralVoice(lang);
    preferredVoiceRef.current = loadedVoice;
    setPreferredVoiceState(loadedVoice);
  }, [lang]);

  useEffect(() => {
    const onVoiceSync = (e: Event) => {
      const detail = (e as CustomEvent<{ lang?: AppLang }>).detail;
      if (!detail?.lang || detail.lang === lang) {
        const nextVoice = loadPreferredNeuralVoice(lang);
        preferredVoiceRef.current = nextVoice;
        setPreferredVoiceState(nextVoice);
      }
    };
    const onPrefsSync = () => {
      const nextFollow = loadFollowAlong();
      setFollowAlongState(nextFollow);
      const nextAuto = loadAutoPlayNextChapter();
      autoPlayNextRef.current = nextAuto;
      setAutoPlayNextChapterState(nextAuto);
    };
    window.addEventListener(GEMINI_VOICE_CHANGED_EVENT, onVoiceSync);
    window.addEventListener(NARRATION_PLAYER_PREFS_EVENT, onPrefsSync);
    return () => {
      window.removeEventListener(GEMINI_VOICE_CHANGED_EVENT, onVoiceSync);
      window.removeEventListener(NARRATION_PLAYER_PREFS_EVENT, onPrefsSync);
    };
  }, [lang]);

  const dismissFallbackNotice = useCallback(() => {
    if (fallbackNoticeTimerRef.current) {
      clearTimeout(fallbackNoticeTimerRef.current);
      fallbackNoticeTimerRef.current = null;
    }
    setFallbackNotice(null);
  }, []);

  const showFallbackNotice = useCallback((kind: GeminiFallbackNoticeKind) => {
    if (fallbackNoticeTimerRef.current) {
      clearTimeout(fallbackNoticeTimerRef.current);
    }
    setFallbackNotice({ kind, nonce: Date.now() });
    fallbackNoticeTimerRef.current = setTimeout(() => {
      setFallbackNotice(null);
      fallbackNoticeTimerRef.current = null;
    }, 6500);
  }, []);

  const clearError = useCallback(() => {
    setErrorState(null);
  }, []);

  const revokeSlotUrl = useCallback((slot: 'A' | 'B') => {
    const url = slotUrlRef.current[slot];
    if (url) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
      slotUrlRef.current[slot] = null;
    }
    preloadedChunkForSlotRef.current[slot] = null;
  }, []);

  const clearTimers = useCallback(() => {
    if (pauseTimerRef.current) {
      clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
    if (previewFallbackTimerRef.current) {
      clearTimeout(previewFallbackTimerRef.current);
      previewFallbackTimerRef.current = null;
    }
  }, []);

  const cancelWebSpeech = useCallback(() => {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore
    }
  }, []);

  const getSlotElement = useCallback((slot: 'A' | 'B'): HTMLAudioElement | null => {
    return slot === 'A' ? audioARef.current : audioBRef.current;
  }, []);

  const resetAudioElement = useCallback((el: HTMLAudioElement | null) => {
    if (!el) return;
    try {
      el.onended = null;
      el.onerror = null;
      el.onplay = null;
      el.ontimeupdate = null;
      el.onloadedmetadata = null;
      el.pause();
      el.removeAttribute('src');
      el.load();
    } catch {
      // ignore
    }
  }, []);

  /**
   * Synchronously initialize & unlock BOTH ping-pong HTMLAudioElements during user tap gesture.
   * Ensures Android Chrome allows `.play()` on subsequent chunks seamlessly.
   */
  const getAndPrimeAudioPair = useCallback((): {
    activeEl: HTMLAudioElement | null;
    standbyEl: HTMLAudioElement | null;
  } => {
    if (typeof Audio === 'undefined') {
      return { activeEl: null, standbyEl: null };
    }
    const ensureEl = (ref: React.MutableRefObject<HTMLAudioElement | null>): HTMLAudioElement => {
      if (!ref.current) {
        const el = new Audio();
        el.preload = 'auto';
        try {
          (el as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;
        } catch {
          // ignore
        }
        ref.current = el;
      }
      return ref.current;
    };

    const elA = ensureEl(audioARef);
    const elB = ensureEl(audioBRef);

    if (!audioUnlockedRef.current) {
      audioUnlockedRef.current = true;
      for (const el of [elA, elB]) {
        try {
          el.src = SILENT_UNLOCK_WAV_DATA_URI;
          const p = el.play();
          if (p && typeof p.then === 'function') {
            void p
              .then(() => {
                if (el.src === SILENT_UNLOCK_WAV_DATA_URI) {
                  el.pause();
                  el.currentTime = 0;
                }
              })
              .catch(() => undefined);
          }
        } catch {
          // ignore restricted/headless browser errors
        }
      }
    }

    return activeSlotRef.current === 'A'
      ? { activeEl: elA, standbyEl: elB }
      : { activeEl: elB, standbyEl: elA };
  }, []);

  const syncMediaSessionPlaybackState = useCallback((next: 'playing' | 'paused' | 'none') => {
    try {
      if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
        navigator.mediaSession.playbackState = next;
      }
    } catch {
      // ignore
    }
  }, []);

  const syncMediaSessionPosition = useCallback(
    (elapsed: number, total: number) => {
      try {
        if (
          typeof navigator !== 'undefined' &&
          'mediaSession' in navigator &&
          typeof navigator.mediaSession.setPositionState === 'function' &&
          Number.isFinite(total) &&
          total > 0
        ) {
          navigator.mediaSession.setPositionState({
            duration: total,
            playbackRate: speedRef.current || 1,
            position: Math.min(total, Math.max(0, elapsed)),
          });
        }
      } catch {
        // ignore
      }
    },
    []
  );

  const updateMediaSessionMetadata = useCallback(() => {
    try {
      if (
        typeof navigator !== 'undefined' &&
        'mediaSession' in navigator &&
        typeof MediaMetadata !== 'undefined'
      ) {
        const meta = metadataRef.current;
        navigator.mediaSession.metadata = new MediaMetadata({
          title: meta.chapterTitle || meta.storyTitle || 'Mustakshif',
          artist: meta.storyTitle || 'Mustakshif',
          album: meta.narratorLabel || 'Mustakshif Narration',
          artwork: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          ],
        });
      }
    } catch {
      // ignore
    }
  }, []);

  const refreshDurationAndCounts = useCallback(() => {
    const plan = planRef.current;
    if (!plan) return;
    const readyCount = chunkWavsRef.current.filter(Boolean).length;
    setReadyChunksCount(readyCount);

    if (isMergedModeRef.current) {
      const activeEl = getSlotElement(activeSlotRef.current);
      if (activeEl && Number.isFinite(activeEl.duration) && activeEl.duration > 0) {
        setTotalEstimatedSeconds(activeEl.duration);
        return;
      }
    }

    const est = estimateTotalChapterSeconds({
      plan,
      knownChunkTimings: chunkTimingsRef.current,
      lang: playbackLangRef.current,
    });
    setTotalEstimatedSeconds(est.totalSeconds);
  }, [getSlotElement]);

  const computeElapsedSecondsForChunkPosition = useCallback(
    (chunkIdx: number, localTimeSec: number): number => {
      const plan = planRef.current;
      if (!plan) return localTimeSec;
      if (isMergedModeRef.current) {
        return Math.max(0, localTimeSec);
      }

      const { avgCharsPerSecond } = estimateTotalChapterSeconds({
        plan,
        knownChunkTimings: chunkTimingsRef.current,
        lang: playbackLangRef.current,
      });

      let cursor = 0;
      for (let i = 0; i < chunkIdx && i < plan.chunks.length; i += 1) {
        const chunk = plan.chunks[i];
        const known = chunkTimingsRef.current[i];
        const audioDur =
          known && known.audioDurationSeconds > 0
            ? known.audioDurationSeconds
            : chunk.charLength / avgCharsPerSecond;
        const pauseSec = i < plan.chunks.length - 1 ? chunk.pauseAfterMs / 1000 : 0;
        cursor += audioDur + pauseSec;
      }
      return Math.max(0, cursor + Math.max(0, localTimeSec));
    },
    []
  );

  const tryMergeAndCacheWholeChapter = useCallback(async () => {
    const plan = planRef.current;
    const mergedKey = chapterCacheKeyRef.current;
    if (!plan || !mergedKey || mergedCachedSavedRef.current || plan.chunks.length === 0) {
      return;
    }

    const wavs = chunkWavsRef.current;
    if (wavs.length !== plan.chunks.length || wavs.some((w) => !w || w.byteLength <= 44)) {
      return;
    }

    mergedCachedSavedRef.current = true;
    try {
      const merged = concatenateWavClipsToMergedWav(
        plan.chunks.map((chunk, idx) => ({
          wavBytes: wavs[idx]!,
          pauseAfterMs: idx < plan.chunks.length - 1 ? chunk.pauseAfterMs : 0,
        }))
      );
      const voiceName = resolveGeminiVoiceName(
        playbackLangRef.current,
        preferredVoiceRef.current
      );
      const segments = plan.chunks.map((chunk, idx) => {
        const startSeconds = merged.chunkStartSeconds[idx] ?? 0;
        const audioDurationSeconds = merged.chunkDurationSeconds[idx] ?? 0;
        const pauseSec = idx < plan.chunks.length - 1 ? chunk.pauseAfterMs / 1000 : 0;
        chunkTimingsRef.current[idx] = {
          chunkIndex: idx,
          startSeconds,
          audioDurationSeconds,
          pauseAfterMs: chunk.pauseAfterMs,
        };
        return {
          chunkIndex: idx,
          startSeconds,
          endSeconds: startSeconds + audioDurationSeconds + pauseSec,
          audioDurationSeconds,
        };
      });

      await browserGeminiAudioCache.set(mergedKey, merged.wavBytes, {
        lang: playbackLangRef.current,
        voiceName,
        model: GEMINI_TTS_MODEL,
        segments,
      });

      setTotalEstimatedSeconds(merged.totalDurationSeconds);
    } catch {
      mergedCachedSavedRef.current = false;
    }
  }, []);

  const stopPreview = useCallback(() => {
    setPreviewingGender(null);
    setIsPreviewPreparing(false);
    if (stoppedRef.current) {
      resetAudioElement(audioARef.current);
      revokeSlotUrl('A');
      cancelWebSpeech();
    }
  }, [cancelWebSpeech, resetAudioElement, revokeSlotUrl]);

  const stop = useCallback(() => {
    playbackRunIdRef.current += 1;
    stoppedRef.current = true;
    pausedRef.current = false;
    clearTimers();
    cancelWebSpeech();
    setIsPreparing(false);
    setIsMergedPlayback(false);
    setErrorState(null);
    setPreviewingGender(null);
    setIsPreviewPreparing(false);

    resetAudioElement(audioARef.current);
    resetAudioElement(audioBRef.current);
    revokeSlotUrl('A');
    revokeSlotUrl('B');

    planRef.current = null;
    chunkWavsRef.current = [];
    chunkTimingsRef.current = [];
    chapterCacheKeyRef.current = null;
    mergedCachedSavedRef.current = false;
    isMergedModeRef.current = false;
    activeChunkIdxRef.current = 0;
    onCompleteRef.current = undefined;
    forceOnCompleteRef.current = false;
    completeDelayMsRef.current = undefined;

    setState('idle');
    setCurrentIndex(0);
    setTotalItems(0);
    setReadyChunksCount(0);
    setElapsedSeconds(0);
    setTotalEstimatedSeconds(0);
    setActiveBlockIndex(-1);
    syncMediaSessionPlaybackState('none');
  }, [cancelWebSpeech, clearTimers, resetAudioElement, revokeSlotUrl, syncMediaSessionPlaybackState]);

  const pause = useCallback(() => {
    clearTimers();
    pausedRef.current = true;
    setIsPreparing(false);
    try {
      audioARef.current?.pause();
      audioBRef.current?.pause();
    } catch {
      // ignore
    }
    setState('paused');
    syncMediaSessionPlaybackState('paused');
  }, [clearTimers, syncMediaSessionPlaybackState]);

  // Sleep timer interval
  useEffect(() => {
    if (sleepIntervalRef.current) {
      clearInterval(sleepIntervalRef.current);
      sleepIntervalRef.current = null;
    }
    if (!sleepTimerMinutes) {
      setSleepRemainingSeconds(0);
      return;
    }
    sleepIntervalRef.current = setInterval(() => {
      setSleepRemainingSeconds((prev) => {
        if (prev <= 1) {
          setSleepTimerMinutesState(null);
          pause();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (sleepIntervalRef.current) {
        clearInterval(sleepIntervalRef.current);
        sleepIntervalRef.current = null;
      }
    };
  }, [sleepTimerMinutes, pause]);

  const setSleepTimer = useCallback((minutes: SleepTimerMinutes | null) => {
    if (!minutes) {
      setSleepTimerMinutesState(null);
      setSleepRemainingSeconds(0);
      return;
    }
    setSleepTimerMinutesState(minutes);
    setSleepRemainingSeconds(minutes * 60);
  }, []);

  const preloadStandbyChunk = useCallback(
    async (nextChunkIdx: number, runId: number) => {
      const plan = planRef.current;
      if (!plan || nextChunkIdx < 0 || nextChunkIdx >= plan.chunks.length) return;
      if (stoppedRef.current || playbackRunIdRef.current !== runId || isMergedModeRef.current) {
        return;
      }

      const standbySlot: 'A' | 'B' = activeSlotRef.current === 'A' ? 'B' : 'A';
      if (preloadedChunkForSlotRef.current[standbySlot] === nextChunkIdx) return;

      const wav = chunkWavsRef.current[nextChunkIdx];
      if (!wav) return;

      const standbyEl = getSlotElement(standbySlot);
      if (!standbyEl) return;

      revokeSlotUrl(standbySlot);
      const url = makeWavBlobUrl(wav);
      slotUrlRef.current[standbySlot] = url;
      preloadedChunkForSlotRef.current[standbySlot] = nextChunkIdx;
      standbyEl.src = url;
      standbyEl.playbackRate = speedRef.current;
      standbyEl.load();
    },
    [getSlotElement, revokeSlotUrl]
  );

  const ensureLookAheadChunks = useCallback(
    async (fromChunkIdx: number, runId: number) => {
      const plan = planRef.current;
      if (!plan || isMergedModeRef.current) return;
      const targetLang = playbackLangRef.current;
      const targetVoice = preferredVoiceRef.current;
      const styleMode = loadNarrationStyleMode();

      const lookAheadIndices: number[] = [];
      for (let i = fromChunkIdx + 1; i < plan.chunks.length && lookAheadIndices.length < 2; i += 1) {
        lookAheadIndices.push(i);
      }

      for (const idx of lookAheadIndices) {
        if (stoppedRef.current || playbackRunIdRef.current !== runId) return;
        if (chunkWavsRef.current[idx]) {
          if (idx === fromChunkIdx + 1) {
            void preloadStandbyChunk(idx, runId);
          }
          continue;
        }
        try {
          const chunk = plan.chunks[idx];
          const res = await sharedGeminiTtsQueue.synthesizeChunk({
            rawText: chunk.rawText,
            lang: targetLang,
            voiceGender: targetVoice,
            styleMode,
          });
          if (stoppedRef.current || playbackRunIdRef.current !== runId) return;
          chunkWavsRef.current[idx] = res.wavBytes;
          const dur = getWavDurationSeconds(res.wavBytes, 'audio/wav');
          chunkTimingsRef.current[idx] = {
            chunkIndex: idx,
            startSeconds: 0,
            audioDurationSeconds: dur,
            pauseAfterMs: chunk.pauseAfterMs,
          };
          refreshDurationAndCounts();
          if (idx === activeChunkIdxRef.current + 1) {
            void preloadStandbyChunk(idx, runId);
          }
          if (chunkWavsRef.current.length === plan.chunks.length && chunkWavsRef.current.every(Boolean)) {
            void tryMergeAndCacheWholeChapter();
          }
        } catch (err) {
          if (
            err instanceof GeminiTtsError &&
            (err.code === 'QUOTA_EXCEEDED' || err.code === 'DAILY_LIMIT')
          ) {
            break;
          }
        }
      }
    },
    [preloadStandbyChunk, refreshDurationAndCounts, tryMergeAndCacheWholeChapter]
  );

  const finishChapterOrAdvance = useCallback(
    (runId: number) => {
      if (stoppedRef.current || pausedRef.current || playbackRunIdRef.current !== runId) {
        return;
      }
      const doneCb = onCompleteRef.current;
      const shouldAdvance = autoPlayNextRef.current || forceOnCompleteRef.current;
      const delayMs =
        typeof completeDelayMsRef.current === 'number' && completeDelayMsRef.current >= 0
          ? completeDelayMsRef.current
          : CHAPTER_PAUSE_MS;
      if (shouldAdvance && doneCb) {
        onCompleteRef.current = undefined;
        forceOnCompleteRef.current = false;
        completeDelayMsRef.current = undefined;
        clearTimers();
        pauseTimerRef.current = setTimeout(() => {
          if (!stoppedRef.current && !pausedRef.current && playbackRunIdRef.current === runId) {
            doneCb();
          }
        }, delayMs);
        return;
      }
      stop();
    },
    [clearTimers, stop]
  );

  const wireActiveElementEvents = useCallback(
    (params: {
      el: HTMLAudioElement;
      chunkIdx: number;
      runId: number;
      isMerged: boolean;
      onChunkEnded: () => void;
    }) => {
      const { el, chunkIdx, runId, isMerged, onChunkEnded } = params;

      el.onloadedmetadata = () => {
        if (playbackRunIdRef.current !== runId) return;
        el.playbackRate = speedRef.current;
        if (isMerged && Number.isFinite(el.duration) && el.duration > 0) {
          setTotalEstimatedSeconds(el.duration);
        }
      };

      el.ontimeupdate = () => {
        if (stoppedRef.current || playbackRunIdRef.current !== runId) return;
        const plan = planRef.current;
        if (!plan) return;
        const localTime = Number.isFinite(el.currentTime) ? el.currentTime : 0;
        const totalElapsed = isMerged
          ? localTime
          : computeElapsedSecondsForChunkPosition(chunkIdx, localTime);
        setElapsedSeconds(totalElapsed);

        const estBlock = estimateActiveBlockAtTime({
          plan,
          elapsedSeconds: totalElapsed,
          knownChunkTimings: chunkTimingsRef.current,
          lang: playbackLangRef.current,
        });
        if (estBlock >= 0) {
          setActiveBlockIndex(estBlock);
        }

        if (isMerged) {
          let activeChunk = 0;
          for (let i = 0; i < chunkTimingsRef.current.length; i += 1) {
            const t = chunkTimingsRef.current[i];
            if (t && localTime >= t.startSeconds) {
              activeChunk = i;
            }
          }
          if (activeChunkIdxRef.current !== activeChunk) {
            activeChunkIdxRef.current = activeChunk;
            setCurrentIndex(activeChunk);
          }
        }

        const totalDur =
          isMerged && Number.isFinite(el.duration) && el.duration > 0
            ? el.duration
            : estimateTotalChapterSeconds({
                plan,
                knownChunkTimings: chunkTimingsRef.current,
                lang: playbackLangRef.current,
              }).totalSeconds;
        syncMediaSessionPosition(totalElapsed, totalDur);
      };

      el.onplay = () => {
        if (stoppedRef.current || pausedRef.current || playbackRunIdRef.current !== runId) return;
        setIsPreparing(false);
        setErrorState(null);
        setState('playing');
        syncMediaSessionPlaybackState('playing');
      };

      el.onended = () => {
        if (stoppedRef.current || pausedRef.current || playbackRunIdRef.current !== runId) return;
        onChunkEnded();
      };

      el.onerror = () => {
        if (stoppedRef.current || playbackRunIdRef.current !== runId) return;
        setIsPreparing(false);
        pausedRef.current = true;
        setState('paused');
        setErrorState({
          code: 'API_ERROR',
          message: 'Audio playback error occurred.',
          retryChunkIndex: chunkIdx,
        });
        syncMediaSessionPlaybackState('paused');
      };
    },
    [computeElapsedSecondsForChunkPosition, syncMediaSessionPlaybackState, syncMediaSessionPosition]
  );

  const playChunkAt = useCallback(
    async (chunkIdx: number, runId: number, seekWithinChunkSec: number = 0) => {
      const plan = planRef.current;
      if (!plan || stoppedRef.current || pausedRef.current || playbackRunIdRef.current !== runId) {
        return;
      }

      if (chunkIdx < 0 || chunkIdx >= plan.chunks.length) {
        setIsPreparing(false);
        finishChapterOrAdvance(runId);
        return;
      }

      const chunk = plan.chunks[chunkIdx];
      activeChunkIdxRef.current = chunkIdx;
      setCurrentIndex(chunkIdx);
      if (chunk.blockIndices.length > 0) {
        setActiveBlockIndex(chunk.blockIndices[0]);
      }
      clearTimers();
      updateMediaSessionMetadata();

      let wavBytes = chunkWavsRef.current[chunkIdx];
      if (!wavBytes) {
        setIsPreparing(true);
        setErrorState(null);
        try {
          const res = await sharedGeminiTtsQueue.synthesizeChunk({
            rawText: chunk.rawText,
            lang: playbackLangRef.current,
            voiceGender: preferredVoiceRef.current,
            styleMode: loadNarrationStyleMode(),
          });
          if (stoppedRef.current || pausedRef.current || playbackRunIdRef.current !== runId) {
            return;
          }
          wavBytes = res.wavBytes;
          chunkWavsRef.current[chunkIdx] = wavBytes;
          const dur = getWavDurationSeconds(wavBytes, 'audio/wav');
          chunkTimingsRef.current[chunkIdx] = {
            chunkIndex: chunkIdx,
            startSeconds: 0,
            audioDurationSeconds: dur,
            pauseAfterMs: chunk.pauseAfterMs,
          };
          refreshDurationAndCounts();
          if (
            chunkWavsRef.current.length === plan.chunks.length &&
            chunkWavsRef.current.every(Boolean)
          ) {
            void tryMergeAndCacheWholeChapter();
          }
        } catch (err) {
          if (stoppedRef.current || playbackRunIdRef.current !== runId) return;
          setIsPreparing(false);
          pausedRef.current = true;
          setState('paused');
          syncMediaSessionPlaybackState('paused');
          const code: GeminiTtsErrorCode =
            err instanceof GeminiTtsError ? err.code : 'API_ERROR';
          setErrorState({
            code,
            message:
              err instanceof Error ? err.message : 'Failed to generate chapter audio chunk.',
            retryChunkIndex: chunkIdx,
          });
          return;
        }
      }

      const { activeEl, standbyEl } = getAndPrimeAudioPair();
      if (!activeEl || !standbyEl) {
        setIsPreparing(false);
        pausedRef.current = true;
        setState('paused');
        setErrorState({
          code: 'API_ERROR',
          message: 'HTMLAudio playback is unavailable in this environment.',
          retryChunkIndex: chunkIdx,
        });
        return;
      }

      // Check if standby already preloaded this exact chunk — swap ping-pong slots!
      const standbySlot: 'A' | 'B' = activeSlotRef.current === 'A' ? 'B' : 'A';
      let targetSlot: 'A' | 'B';
      let targetEl: HTMLAudioElement;

      if (preloadedChunkForSlotRef.current[standbySlot] === chunkIdx && standbyEl.src) {
        activeSlotRef.current = standbySlot;
        targetSlot = standbySlot;
        targetEl = standbyEl;
        resetAudioElement(activeEl);
        revokeSlotUrl(standbySlot === 'A' ? 'B' : 'A');
      } else {
        targetSlot = activeSlotRef.current;
        targetEl = activeEl;
        resetAudioElement(standbyEl);
        revokeSlotUrl(standbySlot);
        revokeSlotUrl(targetSlot);
        const blobUrl = makeWavBlobUrl(wavBytes);
        slotUrlRef.current[targetSlot] = blobUrl;
        preloadedChunkForSlotRef.current[targetSlot] = chunkIdx;
        targetEl.src = blobUrl;
      }

      targetEl.playbackRate = speedRef.current;

      const onChunkEnded = () => {
        const nextIdx = chunkIdx + 1;
        if (nextIdx >= plan.chunks.length) {
          finishChapterOrAdvance(runId);
          return;
        }
        const pauseMs = chunk.pauseAfterMs > 0 ? chunk.pauseAfterMs : 250;
        clearTimers();
        pauseTimerRef.current = setTimeout(() => {
          if (!stoppedRef.current && !pausedRef.current && playbackRunIdRef.current === runId) {
            void playChunkAt(nextIdx, runId, 0);
          }
        }, pauseMs);
      };

      wireActiveElementEvents({
        el: targetEl,
        chunkIdx,
        runId,
        isMerged: false,
        onChunkEnded,
      });

      if (seekWithinChunkSec > 0.05) {
        try {
          targetEl.currentTime = seekWithinChunkSec;
        } catch {
          // Will apply cleanly once metadata loads
          const applySeek = () => {
            try {
              targetEl.currentTime = seekWithinChunkSec;
            } catch {
              // ignore
            }
          };
          targetEl.addEventListener('loadedmetadata', applySeek, { once: true });
        }
      }

      // Start background look-ahead generation for next 2 chunks immediately
      void ensureLookAheadChunks(chunkIdx, runId);

      try {
        await targetEl.play();
        if (stoppedRef.current || pausedRef.current || playbackRunIdRef.current !== runId) {
          targetEl.pause();
          return;
        }
        setIsPreparing(false);
        setErrorState(null);
        setState('playing');
        syncMediaSessionPlaybackState('playing');
      } catch (err) {
        if (stoppedRef.current || playbackRunIdRef.current !== runId) return;
        setIsPreparing(false);
        pausedRef.current = true;
        setState('paused');
        setErrorState({
          code: 'API_ERROR',
          message: err instanceof Error ? err.message : 'Unable to start audio playback.',
          retryChunkIndex: chunkIdx,
        });
        syncMediaSessionPlaybackState('paused');
      }
    },
    [
      clearTimers,
      ensureLookAheadChunks,
      finishChapterOrAdvance,
      getAndPrimeAudioPair,
      refreshDurationAndCounts,
      resetAudioElement,
      revokeSlotUrl,
      syncMediaSessionPlaybackState,
      tryMergeAndCacheWholeChapter,
      updateMediaSessionMetadata,
      wireActiveElementEvents,
    ]
  );

  const playMergedWav = useCallback(
    async (
      wavBytes: Uint8Array,
      runId: number,
      startSeconds: number,
      segments?: Array<{
        chunkIndex: number;
        startSeconds: number;
        endSeconds: number;
        audioDurationSeconds: number;
      }>
    ) => {
      const plan = planRef.current;
      if (!plan || stoppedRef.current || pausedRef.current || playbackRunIdRef.current !== runId) {
        return;
      }

      isMergedModeRef.current = true;
      setIsMergedPlayback(true);
      setReadyChunksCount(plan.chunks.length);

      if (segments && segments.length === plan.chunks.length) {
        segments.forEach((seg, idx) => {
          chunkTimingsRef.current[idx] = {
            chunkIndex: idx,
            startSeconds: seg.startSeconds,
            audioDurationSeconds: seg.audioDurationSeconds,
            pauseAfterMs: plan.chunks[idx]?.pauseAfterMs ?? 0,
          };
        });
      }

      const dur = getWavDurationSeconds(wavBytes, 'audio/wav');
      if (dur > 0) {
        setTotalEstimatedSeconds(dur);
      }

      const { activeEl, standbyEl } = getAndPrimeAudioPair();
      if (!activeEl) return;

      resetAudioElement(standbyEl);
      revokeSlotUrl('A');
      revokeSlotUrl('B');

      const slot = activeSlotRef.current;
      const blobUrl = makeWavBlobUrl(wavBytes);
      slotUrlRef.current[slot] = blobUrl;
      activeEl.src = blobUrl;
      activeEl.playbackRate = speedRef.current;

      wireActiveElementEvents({
        el: activeEl,
        chunkIdx: 0,
        runId,
        isMerged: true,
        onChunkEnded: () => finishChapterOrAdvance(runId),
      });

      const clampedStart = Math.max(0, Math.min(Math.max(0, dur - 0.25), startSeconds));
      if (clampedStart > 0.05) {
        try {
          activeEl.currentTime = clampedStart;
        } catch {
          activeEl.addEventListener(
            'loadedmetadata',
            () => {
              try {
                activeEl.currentTime = clampedStart;
              } catch {
                // ignore
              }
            },
            { once: true }
          );
        }
      }

      updateMediaSessionMetadata();
      try {
        await activeEl.play();
        if (stoppedRef.current || pausedRef.current || playbackRunIdRef.current !== runId) {
          activeEl.pause();
          return;
        }
        setIsPreparing(false);
        setErrorState(null);
        setState('playing');
        syncMediaSessionPlaybackState('playing');
      } catch (err) {
        if (stoppedRef.current || playbackRunIdRef.current !== runId) return;
        setIsPreparing(false);
        pausedRef.current = true;
        setState('paused');
        setErrorState({
          code: 'API_ERROR',
          message: err instanceof Error ? err.message : 'Unable to start merged audio playback.',
          retryChunkIndex: 0,
        });
        syncMediaSessionPlaybackState('paused');
      }
    },
    [
      finishChapterOrAdvance,
      getAndPrimeAudioPair,
      resetAudioElement,
      revokeSlotUrl,
      syncMediaSessionPlaybackState,
      updateMediaSessionMetadata,
      wireActiveElementEvents,
    ]
  );

  const playChapter = useCallback(
    (plan: ChapterTtsPlan, opts?: GeminiPlayOptions) => {
      if (!plan || plan.chunks.length === 0) {
        stop();
        return;
      }

      // Unlock both HTMLAudioElements synchronously inside user gesture
      getAndPrimeAudioPair();

      clearTimers();
      cancelWebSpeech();
      resetAudioElement(audioARef.current);
      resetAudioElement(audioBRef.current);
      revokeSlotUrl('A');
      revokeSlotUrl('B');

      playbackRunIdRef.current += 1;
      const runId = playbackRunIdRef.current;

      stoppedRef.current = false;
      pausedRef.current = false;
      isMergedModeRef.current = false;
      mergedCachedSavedRef.current = false;
      setIsMergedPlayback(false);
      setErrorState(null);
      setPreviewingGender(null);
      setIsPreviewPreparing(false);

      const targetLang = opts?.langOverride ?? lang;
      playbackLangRef.current = targetLang;
      planRef.current = plan;
      chunkWavsRef.current = Array.from({ length: plan.chunks.length }, () => undefined);
      chunkTimingsRef.current = Array.from({ length: plan.chunks.length }, () => undefined);
      onCompleteRef.current = opts?.onComplete;
      forceOnCompleteRef.current = Boolean(opts?.forceOnComplete);
      completeDelayMsRef.current = opts?.completeDelayMs;
      if (opts?.metadata) {
        metadataRef.current = opts.metadata;
      }

      setTotalItems(plan.chunks.length);
      setReadyChunksCount(0);

      let initialChunkIdx = 0;
      let initialSeekSec = opts?.startTimeSeconds ?? 0;

      if (typeof opts?.startBlockIndex === 'number' && opts.startBlockIndex >= 0) {
        const est = estimateTimestampForBlock({
          plan,
          blockIndex: opts.startBlockIndex,
          knownChunkTimings: chunkTimingsRef.current,
          lang: targetLang,
        });
        initialChunkIdx = est.chunkIndex;
        initialSeekSec = est.startSeconds;
      } else if (typeof opts?.startItemIndex === 'number' && opts.startItemIndex >= 0) {
        initialChunkIdx = Math.max(0, Math.min(plan.chunks.length - 1, opts.startItemIndex));
      }

      const estTotal = estimateTotalChapterSeconds({
        plan,
        knownChunkTimings: chunkTimingsRef.current,
        lang: targetLang,
      }).totalSeconds;

      setTotalEstimatedSeconds(estTotal);
      setElapsedSeconds(initialSeekSec);
      setCurrentIndex(initialChunkIdx);
      setActiveBlockIndex(
        opts?.startBlockIndex ?? plan.chunks[initialChunkIdx]?.blockIndices[0] ?? -1
      );
      setState('playing');
      setIsPreparing(true);

      const voiceName = resolveGeminiVoiceName(targetLang, preferredVoiceRef.current);
      const styleMode = loadNarrationStyleMode();
      const cachePartId = opts?.cacheKeyMeta?.partId;
      const cacheIncludeNotes = opts?.cacheKeyMeta?.includeNotes;

      void (async () => {
        const mergedKey = await computeChapterMergedCacheKey({
          cleanedChapterText: plan.cleanedChapterText,
          lang: targetLang,
          voiceName,
          model: GEMINI_TTS_MODEL,
          styleMode,
          partId: cachePartId,
          includeNotes: cacheIncludeNotes,
        });
        if (stoppedRef.current || playbackRunIdRef.current !== runId) return;
        chapterCacheKeyRef.current = mergedKey;

        const mergedHit = await browserGeminiAudioCache.getWithMeta?.(mergedKey);
        if (stoppedRef.current || playbackRunIdRef.current !== runId) return;

        if (mergedHit && mergedHit.wavBytes.byteLength > 44) {
          mergedCachedSavedRef.current = true;
          await playMergedWav(
            mergedHit.wavBytes,
            runId,
            initialSeekSec,
            mergedHit.segments
          );
          return;
        }

        // Convert chapter-global seekSec to chunk-local offset when starting mid-chapter
        let offsetWithinChunk = 0;
        if (initialSeekSec > 0 && initialChunkIdx >= 0) {
          const chunkStart = computeElapsedSecondsForChunkPosition(initialChunkIdx, 0);
          offsetWithinChunk = Math.max(0, initialSeekSec - chunkStart);
        }
        await playChunkAt(initialChunkIdx, runId, offsetWithinChunk);
      })();
    },
    [
      cancelWebSpeech,
      clearTimers,
      computeElapsedSecondsForChunkPosition,
      getAndPrimeAudioPair,
      lang,
      playChunkAt,
      playMergedWav,
      resetAudioElement,
      revokeSlotUrl,
      stop,
    ]
  );

  const playQueue = useCallback(
    (items: GeminiQueueItem[], opts?: GeminiPlayOptions) => {
      const plan = legacyItemsToChapterPlan(items);
      playChapter(plan, opts);
    },
    [playChapter]
  );

  const retryFailedChunk = useCallback(() => {
    const plan = planRef.current;
    const retryIdx = errorState?.retryChunkIndex ?? activeChunkIdxRef.current;
    if (!plan) return;
    getAndPrimeAudioPair();
    clearTimers();
    setErrorState(null);
    pausedRef.current = false;
    stoppedRef.current = false;
    playbackRunIdRef.current += 1;
    const runId = playbackRunIdRef.current;
    setState('playing');
    void playChunkAt(Math.max(0, Math.min(plan.chunks.length - 1, retryIdx)), runId, 0);
  }, [clearTimers, errorState?.retryChunkIndex, getAndPrimeAudioPair, playChunkAt]);

  const resume = useCallback(() => {
    const plan = planRef.current;
    if (!plan || plan.chunks.length === 0) return;

    getAndPrimeAudioPair();
    setErrorState(null);
    pausedRef.current = false;
    stoppedRef.current = false;
    setState('playing');

    const activeEl = getSlotElement(activeSlotRef.current);
    if (
      activeEl &&
      activeEl.src &&
      activeEl.src !== SILENT_UNLOCK_WAV_DATA_URI &&
      !activeEl.ended
    ) {
      activeEl.playbackRate = speedRef.current;
      void activeEl
        .play()
        .then(() => {
          syncMediaSessionPlaybackState('playing');
        })
        .catch(() => {
          playbackRunIdRef.current += 1;
          void playChunkAt(activeChunkIdxRef.current, playbackRunIdRef.current, 0);
        });
      return;
    }

    playbackRunIdRef.current += 1;
    void playChunkAt(activeChunkIdxRef.current, playbackRunIdRef.current, 0);
  }, [getAndPrimeAudioPair, getSlotElement, playChunkAt, syncMediaSessionPlaybackState]);

  const seekToTime = useCallback(
    (rawTargetSeconds: number) => {
      const plan = planRef.current;
      if (!plan || plan.chunks.length === 0) return;
      getAndPrimeAudioPair();

      const targetSeconds = Math.max(0, rawTargetSeconds);
      setErrorState(null);
      setElapsedSeconds(targetSeconds);

      if (isMergedModeRef.current) {
        const activeEl = getSlotElement(activeSlotRef.current);
        if (activeEl && activeEl.src) {
          const maxDur = Number.isFinite(activeEl.duration) && activeEl.duration > 0
            ? activeEl.duration
            : totalEstimatedSeconds;
          const clamped = Math.min(Math.max(0, maxDur - 0.1), targetSeconds);
          activeEl.currentTime = clamped;
          const blockIdx = estimateActiveBlockAtTime({
            plan,
            elapsedSeconds: clamped,
            knownChunkTimings: chunkTimingsRef.current,
            lang: playbackLangRef.current,
          });
          if (blockIdx >= 0) setActiveBlockIndex(blockIdx);
          syncMediaSessionPosition(clamped, maxDur);
          if (pausedRef.current) {
            pausedRef.current = false;
            setState('playing');
            void activeEl.play().catch(() => undefined);
          }
          return;
        }
      }

      // Locate chunk & local offset within chunked playback
      const { avgCharsPerSecond } = estimateTotalChapterSeconds({
        plan,
        knownChunkTimings: chunkTimingsRef.current,
        lang: playbackLangRef.current,
      });

      let cursor = 0;
      let targetChunk = 0;
      let offsetInChunk = 0;
      for (let i = 0; i < plan.chunks.length; i += 1) {
        const chunk = plan.chunks[i];
        const known = chunkTimingsRef.current[i];
        const audioDur =
          known && known.audioDurationSeconds > 0
            ? known.audioDurationSeconds
            : chunk.charLength / avgCharsPerSecond;
        const pauseSec = i < plan.chunks.length - 1 ? chunk.pauseAfterMs / 1000 : 0;
        const end = cursor + audioDur + pauseSec;
        if (targetSeconds <= end || i === plan.chunks.length - 1) {
          targetChunk = i;
          offsetInChunk = Math.max(0, Math.min(Math.max(0, audioDur - 0.15), targetSeconds - cursor));
          break;
        }
        cursor = end;
      }

      clearTimers();
      playbackRunIdRef.current += 1;
      const runId = playbackRunIdRef.current;
      stoppedRef.current = false;
      pausedRef.current = false;
      setState('playing');

      if (targetChunk === activeChunkIdxRef.current) {
        const activeEl = getSlotElement(activeSlotRef.current);
        if (activeEl && activeEl.src && preloadedChunkForSlotRef.current[activeSlotRef.current] === targetChunk) {
          activeEl.currentTime = offsetInChunk;
          void activeEl.play().catch(() => {
            void playChunkAt(targetChunk, runId, offsetInChunk);
          });
          return;
        }
      }

      void playChunkAt(targetChunk, runId, offsetInChunk);
    },
    [
      clearTimers,
      getAndPrimeAudioPair,
      getSlotElement,
      playChunkAt,
      syncMediaSessionPosition,
      totalEstimatedSeconds,
    ]
  );

  const seekToParagraph = useCallback(
    (blockIndex: number) => {
      const plan = planRef.current;
      if (!plan) return;
      const est = estimateTimestampForBlock({
        plan,
        blockIndex,
        knownChunkTimings: chunkTimingsRef.current,
        lang: playbackLangRef.current,
      });
      setActiveBlockIndex(blockIndex);
      seekToTime(est.startSeconds);
    },
    [seekToTime]
  );

  const skipToItem = useCallback(
    (chunkIdx: number) => {
      const plan = planRef.current;
      if (!plan || plan.chunks.length === 0) return;
      const clamped = Math.max(0, Math.min(plan.chunks.length - 1, chunkIdx));
      const startSec = computeElapsedSecondsForChunkPosition(clamped, 0);
      seekToTime(startSec);
    },
    [computeElapsedSecondsForChunkPosition, seekToTime]
  );

  const skipNext = useCallback(() => {
    const plan = planRef.current;
    if (!plan) return;
    const nextIdx = activeChunkIdxRef.current + 1;
    if (nextIdx < plan.chunks.length) {
      skipToItem(nextIdx);
    } else if ((autoPlayNextRef.current || forceOnCompleteRef.current) && onCompleteRef.current) {
      const cb = onCompleteRef.current;
      onCompleteRef.current = undefined;
      forceOnCompleteRef.current = false;
      completeDelayMsRef.current = undefined;
      cb();
    } else {
      stop();
    }
  }, [skipToItem, stop]);

  const skipPrev = useCallback(() => {
    const prevIdx = Math.max(0, activeChunkIdxRef.current - 1);
    skipToItem(prevIdx);
  }, [skipToItem]);

  const setSpeed = useCallback((next: number) => {
    const clamped = clampTtsRate(next);
    speedRef.current = clamped;
    setSpeedState(clamped);
    const current = loadNarrationSettings(lang);
    saveNarrationSettings(lang, { ...current, rate: clamped });
    if (audioARef.current) audioARef.current.playbackRate = clamped;
    if (audioBRef.current) audioBRef.current.playbackRate = clamped;
  }, [lang]);

  const setPreferredVoice = useCallback(
    (voice: NeuralVoiceGender) => {
      const saved = savePreferredNeuralVoice(lang, voice);
      preferredVoiceRef.current = saved;
      setPreferredVoiceState(saved);
      try {
        window.dispatchEvent(
          new CustomEvent(GEMINI_VOICE_CHANGED_EVENT, { detail: { lang, voice: saved } })
        );
      } catch {
        // noop
      }
    },
    [lang]
  );

  const setFollowAlong = useCallback((enabled: boolean) => {
    const saved = saveFollowAlong(enabled);
    setFollowAlongState(saved);
  }, []);

  const setAutoPlayNextChapter = useCallback((enabled: boolean) => {
    const saved = saveAutoPlayNextChapter(enabled);
    autoPlayNextRef.current = saved;
    setAutoPlayNextChapterState(saved);
  }, []);

  /** Preview helper strictly for Settings Narrator sample button */
  const previewGeminiVoice = useCallback(
    async (gender: NeuralVoiceGender, sampleText: string, overrideLang?: AppLang) => {
      const cleanSample = (sampleText || '').trim();
      if (!cleanSample) return;

      const { activeEl } = getAndPrimeAudioPair();
      stop();
      const targetLang = overrideLang ?? lang;
      setPreferredVoice(gender);
      setPreviewingGender(gender);
      setIsPreviewPreparing(true);

      try {
        const res = await sharedGeminiTtsQueue.synthesizeChunk({
          rawText: cleanSample,
          lang: targetLang,
          voiceGender: gender,
        });
        setIsPreviewPreparing(false);

        if (activeEl) {
          const slot = activeSlotRef.current;
          revokeSlotUrl(slot);
          const blobUrl = makeWavBlobUrl(res.wavBytes);
          slotUrlRef.current[slot] = blobUrl;
          activeEl.src = blobUrl;
          activeEl.playbackRate = speedRef.current;
          activeEl.onended = () => {
            setPreviewingGender(null);
            revokeSlotUrl(slot);
          };
          activeEl.onerror = () => {
            setPreviewingGender(null);
            revokeSlotUrl(slot);
          };
          await activeEl.play();
          return;
        }
      } catch (err) {
        setIsPreviewPreparing(false);
        if (err instanceof GeminiTtsError) {
          if (err.code === 'QUOTA_EXCEEDED') showFallbackNotice('quota');
          else if (err.code === 'DAILY_LIMIT') showFallbackNotice('daily_limit');
          else showFallbackNotice('error');
        } else {
          showFallbackNotice('error');
        }
      }

      // Only the Settings single-sentence sample preview may fall back to Web Speech
      try {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          cancelWebSpeech();
          const utt = new SpeechSynthesisUtterance(
            applyPronunciationDictionary(cleanSample, targetLang)
          );
          utt.lang = LANG_TO_BCP47[targetLang] ?? 'ar-SA';
          const available = window.speechSynthesis.getVoices?.() || [];
          const picked = selectBestVoice(available, targetLang, {
            ...loadNarrationSettings(targetLang),
            gender: gender === 'female' ? 'woman' : 'man',
          });
          if (picked) utt.voice = picked;
          utt.onend = () => setPreviewingGender(null);
          utt.onerror = () => setPreviewingGender(null);
          window.speechSynthesis.speak(utt);
          return;
        }
      } catch {
        // ignore
      }
      setPreviewingGender(null);
    },
    [
      cancelWebSpeech,
      getAndPrimeAudioPair,
      lang,
      revokeSlotUrl,
      setPreferredVoice,
      showFallbackNotice,
      stop,
    ]
  );

  // Media Session handlers (play, pause, seekto, seekbackward, seekforward, previoustrack, nexttrack, stop)
  useEffect(() => {
    if (state === 'idle') return;
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;

    const ms = navigator.mediaSession;
    const safeSetHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // ignore unsupported actions
      }
    };

    safeSetHandler('play', () => resume());
    safeSetHandler('pause', () => pause());
    safeSetHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number') {
        seekToTime(details.seekTime);
      }
    });
    safeSetHandler('seekbackward', (details) => {
      const offset = typeof details.seekOffset === 'number' ? details.seekOffset : 15;
      seekToTime(Math.max(0, elapsedSeconds - offset));
    });
    safeSetHandler('seekforward', (details) => {
      const offset = typeof details.seekOffset === 'number' ? details.seekOffset : 15;
      seekToTime(elapsedSeconds + offset);
    });
    safeSetHandler('previoustrack', () => skipPrev());
    safeSetHandler('nexttrack', () => skipNext());
    safeSetHandler('stop', () => stop());

    return () => {
      safeSetHandler('play', null);
      safeSetHandler('pause', null);
      safeSetHandler('seekto', null);
      safeSetHandler('seekbackward', null);
      safeSetHandler('seekforward', null);
      safeSetHandler('previoustrack', null);
      safeSetHandler('nexttrack', null);
      safeSetHandler('stop', null);
    };
  }, [state, elapsedSeconds, pause, resume, seekToTime, skipPrev, skipNext, stop]);

  useEffect(() => {
    return () => {
      if (fallbackNoticeTimerRef.current) {
        clearTimeout(fallbackNoticeTimerRef.current);
      }
      stop();
    };
  }, [stop, lang]);

  return {
    state,
    isPreparing,
    isMergedPlayback,
    errorState,
    clearError,
    retryFailedChunk,
    fallbackNotice,
    dismissFallbackNotice,
    speed,
    setSpeed,
    preferredVoice,
    setPreferredVoice,
    followAlong,
    setFollowAlong,
    autoPlayNextChapter,
    setAutoPlayNextChapter,
    elapsedSeconds,
    totalEstimatedSeconds,
    readyChunksCount,
    currentIndex,
    totalItems,
    activeBlockIndex,
    sleepTimerMinutes,
    sleepRemainingSeconds,
    setSleepTimer,
    playChapter,
    playQueue,
    pause,
    resume,
    stop,
    seekToTime,
    seekToParagraph,
    skipNext,
    skipPrev,
    skipToItem,
    previewGeminiVoice,
    stopPreview,
    previewingGender,
    isPreviewPreparing,
  };
}
