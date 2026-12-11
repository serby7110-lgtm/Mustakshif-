/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pre-generated Neural Audio Playlist Hook (<audio> element):
 * - Paragraph-by-paragraph HTML5 <audio> playback with next-paragraph preloading
 * - Offline Cache API Blob URL lookup for downloaded chapters
 * - Dynamic playbackRate (0.7x - 1.3x) & sleep timer (15/30/60m)
 * - Brief pause at scene breaks; strict skipping of Quran blocks
 * - Media Session API lock-screen metadata & controls (play/pause/next/prev/stop)
 * - Active block highlighting, tap-to-start, and clean Web Speech fallback trigger
 */

import { useState, useRef, useEffect, useCallback } from 'react';
import type { AppLang } from '../i18n';
import type { NeuralVoiceGender } from '../content/ttsConfig';
import type { SpeechReaderState } from './useSpeechReader';
import {
  clampTtsRate,
  loadNarrationSettings,
  saveNarrationSettings,
  type SleepTimerMinutes,
} from '../utils/ttsUtils';
import {
  loadPreferredNeuralVoice,
  savePreferredNeuralVoice,
  type NeuralPlaylistItem,
} from '../utils/neuralAudioUtils';
import { matchCachedAudioResponse } from '../utils/offlineAudioCache';

export interface NeuralPlayMetadata {
  storyTitle: string;
  chapterTitle: string;
  narratorLabel?: string;
}

export interface NeuralPlayOptions {
  startItemIndex?: number;
  metadata?: NeuralPlayMetadata;
  onComplete?: () => void;
  onFallbackToWebSpeech?: (failedBlockIndex: number) => void;
}

export interface UseNeuralAudioReaderResult {
  state: SpeechReaderState;
  speed: number;
  setSpeed: (next: number) => void;
  preferredVoice: NeuralVoiceGender;
  setPreferredVoice: (voice: NeuralVoiceGender) => void;
  currentIndex: number;
  totalItems: number;
  activeBlockIndex: number;
  sleepTimerMinutes: SleepTimerMinutes | null;
  sleepRemainingSeconds: number;
  setSleepTimer: (minutes: SleepTimerMinutes | null) => void;
  playPlaylist: (items: NeuralPlaylistItem[], opts?: NeuralPlayOptions) => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  skipNext: () => void;
  skipPrev: () => void;
  skipToItem: (itemIdx: number) => void;
}

export const NEURAL_VOICE_CHANGED_EVENT = 'mustakshif:neural-voice-changed';

export function useNeuralAudioReader(lang: AppLang): UseNeuralAudioReaderResult {
  const [state, setState] = useState<SpeechReaderState>('idle');
  const [speed, setSpeedState] = useState<number>(() => clampTtsRate(loadNarrationSettings(lang).rate));
  const [preferredVoice, setPreferredVoiceState] = useState<NeuralVoiceGender>(() =>
    loadPreferredNeuralVoice(lang)
  );
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [totalItems, setTotalItems] = useState<number>(0);
  const [activeBlockIndex, setActiveBlockIndex] = useState<number>(-1);
  const [sleepTimerMinutes, setSleepTimerMinutesState] = useState<SleepTimerMinutes | null>(null);
  const [sleepRemainingSeconds, setSleepRemainingSeconds] = useState<number>(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const preloadAudioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const itemsRef = useRef<NeuralPlaylistItem[]>([]);
  const activeIdxRef = useRef<number>(0);
  const speedRef = useRef<number>(speed);
  const pausedRef = useRef<boolean>(false);
  const stoppedRef = useRef<boolean>(true);
  const pauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sleepIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const onCompleteRef = useRef<(() => void) | undefined>(undefined);
  const onFallbackRef = useRef<((blockIndex: number) => void) | undefined>(undefined);
  const metadataRef = useRef<NeuralPlayMetadata>({ storyTitle: '', chapterTitle: '' });

  useEffect(() => {
    const loadedRate = clampTtsRate(loadNarrationSettings(lang).rate);
    speedRef.current = loadedRate;
    setSpeedState(loadedRate);
    setPreferredVoiceState(loadPreferredNeuralVoice(lang));
  }, [lang]);

  useEffect(() => {
    const onVoiceSync = (e: Event) => {
      const detail = (e as CustomEvent<{ lang?: AppLang; voice?: NeuralVoiceGender }>).detail;
      if (!detail?.lang || detail.lang === lang) {
        setPreferredVoiceState(loadPreferredNeuralVoice(lang));
      }
    };
    window.addEventListener(NEURAL_VOICE_CHANGED_EVENT, onVoiceSync);
    return () => window.removeEventListener(NEURAL_VOICE_CHANGED_EVENT, onVoiceSync);
  }, [lang]);

  const revokeActiveObjectUrl = useCallback(() => {
    if (objectUrlRef.current) {
      try {
        URL.revokeObjectURL(objectUrlRef.current);
      } catch {
        // ignore
      }
      objectUrlRef.current = null;
    }
  }, []);

  const clearTimers = useCallback(() => {
    if (pauseTimerRef.current) {
      clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
  }, []);

  const syncMediaSessionPlaybackState = useCallback((next: 'playing' | 'paused' | 'none') => {
    try {
      if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
        navigator.mediaSession.playbackState = next;
      }
    } catch {
      // Ignore browsers without MediaSession
    }
  }, []);

  const syncMediaSessionPosition = useCallback(() => {
    try {
      if (
        typeof navigator !== 'undefined' &&
        'mediaSession' in navigator &&
        typeof navigator.mediaSession.setPositionState === 'function' &&
        audioRef.current &&
        Number.isFinite(audioRef.current.duration) &&
        audioRef.current.duration > 0
      ) {
        navigator.mediaSession.setPositionState({
          duration: audioRef.current.duration,
          playbackRate: audioRef.current.playbackRate || 1,
          position: Math.min(audioRef.current.duration, Math.max(0, audioRef.current.currentTime)),
        });
      }
    } catch {
      // Ignore position sync failures
    }
  }, []);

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
          album: meta.narratorLabel || 'Mustakshif Audio',
          artwork: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          ],
        });
      }
    } catch {
      // Ignore MediaMetadata errors
    }
  }, []);

  const stop = useCallback(() => {
    stoppedRef.current = true;
    pausedRef.current = false;
    clearTimers();
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
        audioRef.current.load();
      } catch {
        // ignore
      }
    }
    if (preloadAudioRef.current) {
      try {
        preloadAudioRef.current.removeAttribute('src');
      } catch {
        // ignore
      }
    }
    revokeActiveObjectUrl();
    itemsRef.current = [];
    activeIdxRef.current = 0;
    onCompleteRef.current = undefined;
    onFallbackRef.current = undefined;
    setState('idle');
    setCurrentIndex(0);
    setTotalItems(0);
    setActiveBlockIndex(-1);
    syncMediaSessionPlaybackState('none');
  }, [clearTimers, revokeActiveObjectUrl, syncMediaSessionPlaybackState]);

  const pause = useCallback(() => {
    clearTimers();
    pausedRef.current = true;
    if (audioRef.current) {
      try {
        audioRef.current.pause();
      } catch {
        // ignore
      }
    }
    setState('paused');
    syncMediaSessionPlaybackState('paused');
    syncMediaSessionPosition();
  }, [clearTimers, syncMediaSessionPlaybackState, syncMediaSessionPosition]);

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

  const preloadNextTrack = useCallback((fromIdx: number) => {
    if (typeof Audio === 'undefined') return;
    const list = itemsRef.current;
    for (let i = fromIdx + 1; i < list.length; i++) {
      const candidate = list[i];
      if (candidate?.kind === 'track' && candidate.url) {
        if (!preloadAudioRef.current) {
          preloadAudioRef.current = new Audio();
        }
        preloadAudioRef.current.preload = 'auto';
        if (preloadAudioRef.current.src !== candidate.url) {
          preloadAudioRef.current.src = candidate.url;
        }
        break;
      }
    }
  }, []);

  const playItemAt = useCallback(
    async (index: number) => {
      const list = itemsRef.current;
      if (stoppedRef.current || pausedRef.current) return;

      if (index < 0 || index >= list.length) {
        const doneCb = onCompleteRef.current;
        if (doneCb) {
          onCompleteRef.current = undefined;
          clearTimers();
          pauseTimerRef.current = setTimeout(() => {
            if (!stoppedRef.current && !pausedRef.current) {
              doneCb();
            }
          }, 900);
          return;
        }
        stop();
        return;
      }

      const item = list[index];
      activeIdxRef.current = index;
      setCurrentIndex(index);
      setActiveBlockIndex(item.blockIndex);
      clearTimers();

      if (item.kind === 'break') {
        pauseTimerRef.current = setTimeout(() => {
          if (!stoppedRef.current && !pausedRef.current) {
            void playItemAt(index + 1);
          }
        }, Math.max(250, item.pauseAfterMs || 650));
        return;
      }

      if (typeof Audio === 'undefined') {
        stop();
        return;
      }

      if (!audioRef.current) {
        audioRef.current = new Audio();
      }
      const audioEl = audioRef.current;
      audioEl.preload = 'auto';

      revokeActiveObjectUrl();
      let resolvedSrc = item.url;
      const cachedResp = await matchCachedAudioResponse(item.url);
      if (stoppedRef.current || pausedRef.current || activeIdxRef.current !== index) {
        return;
      }
      if (cachedResp) {
        try {
          const blob = await cachedResp.blob();
          const objUrl = URL.createObjectURL(blob);
          objectUrlRef.current = objUrl;
          resolvedSrc = objUrl;
        } catch {
          resolvedSrc = item.url;
        }
      }

      audioEl.src = resolvedSrc;
      audioEl.playbackRate = speedRef.current;
      preloadNextTrack(index);
      updateMediaSessionMetadata();

      audioEl.onloadedmetadata = () => {
        audioEl.playbackRate = speedRef.current;
        syncMediaSessionPosition();
      };

      audioEl.onplay = () => {
        if (!stoppedRef.current && !pausedRef.current) {
          setState('playing');
          syncMediaSessionPlaybackState('playing');
          syncMediaSessionPosition();
        }
      };

      audioEl.onended = () => {
        if (stoppedRef.current || pausedRef.current) return;
        const nextIdx = index + 1;
        if (item.pauseAfterMs > 0 && nextIdx < itemsRef.current.length) {
          pauseTimerRef.current = setTimeout(() => {
            if (!stoppedRef.current && !pausedRef.current) {
              void playItemAt(nextIdx);
            }
          }, item.pauseAfterMs);
        } else {
          void playItemAt(nextIdx);
        }
      };

      audioEl.onerror = () => {
        if (stoppedRef.current) return;
        const fallbackCb = onFallbackRef.current;
        const failedBlock = item.blockIndex;
        stop();
        if (fallbackCb) {
          fallbackCb(Math.max(0, failedBlock));
        }
      };

      try {
        await audioEl.play();
        setState('playing');
        syncMediaSessionPlaybackState('playing');
      } catch {
        if (stoppedRef.current) return;
        const fallbackCb = onFallbackRef.current;
        const failedBlock = item.blockIndex;
        stop();
        if (fallbackCb) {
          fallbackCb(Math.max(0, failedBlock));
        }
      }
    },
    [
      clearTimers,
      preloadNextTrack,
      revokeActiveObjectUrl,
      stop,
      syncMediaSessionPlaybackState,
      syncMediaSessionPosition,
      updateMediaSessionMetadata,
    ]
  );

  const playPlaylist = useCallback(
    (items: NeuralPlaylistItem[], opts?: NeuralPlayOptions) => {
      if (!items || items.length === 0) {
        stop();
        return;
      }
      clearTimers();
      stoppedRef.current = false;
      pausedRef.current = false;
      itemsRef.current = items;
      onCompleteRef.current = opts?.onComplete;
      onFallbackRef.current = opts?.onFallbackToWebSpeech;
      if (opts?.metadata) {
        metadataRef.current = opts.metadata;
      }

      const startIdx = Math.max(0, Math.min(items.length - 1, opts?.startItemIndex ?? 0));
      setTotalItems(items.length);
      setCurrentIndex(startIdx);
      setActiveBlockIndex(items[startIdx]?.blockIndex ?? -1);
      setState('playing');
      void playItemAt(startIdx);
    },
    [clearTimers, playItemAt, stop]
  );

  const resume = useCallback(() => {
    if (itemsRef.current.length === 0) return;
    pausedRef.current = false;
    stoppedRef.current = false;
    setState('playing');
    if (audioRef.current && audioRef.current.src) {
      audioRef.current.playbackRate = speedRef.current;
      void audioRef.current
        .play()
        .then(() => {
          syncMediaSessionPlaybackState('playing');
          syncMediaSessionPosition();
        })
        .catch(() => {
          void playItemAt(activeIdxRef.current);
        });
    } else {
      void playItemAt(activeIdxRef.current);
    }
  }, [playItemAt, syncMediaSessionPlaybackState, syncMediaSessionPosition]);

  const skipToItem = useCallback(
    (itemIdx: number) => {
      const list = itemsRef.current;
      if (list.length === 0) return;
      const clamped = Math.max(0, Math.min(list.length - 1, itemIdx));
      stoppedRef.current = false;
      pausedRef.current = false;
      setState('playing');
      void playItemAt(clamped);
    },
    [playItemAt]
  );

  const skipNext = useCallback(() => {
    const list = itemsRef.current;
    if (list.length === 0) return;
    let nextIdx = activeIdxRef.current + 1;
    while (nextIdx < list.length && list[nextIdx]?.kind === 'break') {
      nextIdx += 1;
    }
    if (nextIdx < list.length) {
      skipToItem(nextIdx);
    } else if (onCompleteRef.current) {
      const cb = onCompleteRef.current;
      onCompleteRef.current = undefined;
      cb();
    } else {
      stop();
    }
  }, [skipToItem, stop]);

  const skipPrev = useCallback(() => {
    const list = itemsRef.current;
    if (list.length === 0) return;
    let prevIdx = activeIdxRef.current - 1;
    while (prevIdx > 0 && list[prevIdx]?.kind === 'break') {
      prevIdx -= 1;
    }
    skipToItem(Math.max(0, prevIdx));
  }, [skipToItem]);

  const setSpeed = useCallback(
    (next: number) => {
      const clamped = clampTtsRate(next);
      speedRef.current = clamped;
      setSpeedState(clamped);
      const current = loadNarrationSettings(lang);
      saveNarrationSettings(lang, { ...current, rate: clamped });
      if (audioRef.current) {
        audioRef.current.playbackRate = clamped;
        syncMediaSessionPosition();
      }
    },
    [lang, syncMediaSessionPosition]
  );

  const setPreferredVoice = useCallback(
    (voice: NeuralVoiceGender) => {
      const saved = savePreferredNeuralVoice(lang, voice);
      setPreferredVoiceState(saved);
      try {
        window.dispatchEvent(
          new CustomEvent(NEURAL_VOICE_CHANGED_EVENT, { detail: { lang, voice: saved } })
        );
      } catch {
        // noop
      }
    },
    [lang]
  );

  // Wire Media Session action handlers while neural playlist is active
  useEffect(() => {
    if (state === 'idle') return;
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;

    const ms = navigator.mediaSession;
    const safeSetHandler = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Ignore unsupported actions on specific platforms
      }
    };

    safeSetHandler('play', () => resume());
    safeSetHandler('pause', () => pause());
    safeSetHandler('previoustrack', () => skipPrev());
    safeSetHandler('nexttrack', () => skipNext());
    safeSetHandler('stop', () => stop());

    return () => {
      safeSetHandler('play', null);
      safeSetHandler('pause', null);
      safeSetHandler('previoustrack', null);
      safeSetHandler('nexttrack', null);
      safeSetHandler('stop', null);
    };
  }, [state, pause, resume, skipPrev, skipNext, stop]);

  useEffect(() => {
    return () => {
      stop();
    };
  }, [stop, lang]);

  return {
    state,
    speed,
    setSpeed,
    preferredVoice,
    setPreferredVoice,
    currentIndex,
    totalItems,
    activeBlockIndex,
    sleepTimerMinutes,
    sleepRemainingSeconds,
    setSleepTimer,
    playPlaylist,
    pause,
    resume,
    stop,
    skipNext,
    skipPrev,
    skipToItem,
  };
}
