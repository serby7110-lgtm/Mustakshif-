/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Multilingual Web Speech API Hook for Mustakshif
 * Supports ar (ar-SA), en (en-US), id (id-ID), and th (th-TH),
 * dynamic speed (0.7x - 1.3x) & pitch, per-language persisted voice/gender preferences,
 * async voiceschanged + retry polling, <=200-char sentence chunking + Chrome keep-alive,
 * break/verse/chapter pauses, pronunciation dictionaries, and sleep timer (15/30/60 min).
 */

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import type { AppLang } from '../i18n';
import type { StorySpeechQueueItem } from '../content/storyParser';
import {
  LANG_TO_BCP47,
  NARRATION_SETTINGS_EVENT,
  CHAPTER_PAUSE_MS,
  clampTtsPitch,
  clampTtsRate,
  doesVoiceMatchLanguage,
  loadNarrationSettings,
  saveNarrationSettings,
  selectBestVoice,
  splitTextIntoSentenceChunks,
  applyPronunciationDictionary,
  type LanguageNarrationSettings,
  type SleepTimerMinutes,
} from '../utils/ttsUtils';

export type SpeechReaderState = 'idle' | 'playing' | 'paused';
export type SpeechSpeed = number;

export interface SpeakOptions {
  langOverride?: AppLang;
  onComplete?: () => void;
}

export interface UseSpeechReaderResult {
  speak: (
    input: string | string[] | StorySpeechQueueItem[],
    startIndex?: number,
    langOverrideOrOptions?: AppLang | SpeakOptions
  ) => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  skipNext: () => void;
  skipPrev: () => void;
  skipTo: (index: number) => void;
  previewVoice: (voiceURI: string | null, sampleText: string, overrideLang?: AppLang) => void;
  stopPreview: () => void;
  previewingVoiceURI: string | null;
  state: SpeechReaderState;
  speed: SpeechSpeed;
  setSpeed: (speed: SpeechSpeed) => void;
  pitch: number;
  setPitch: (pitch: number) => void;
  settings: LanguageNarrationSettings;
  updateSettings: (partial: Partial<LanguageNarrationSettings>, targetLang?: AppLang) => void;
  voices: SpeechSynthesisVoice[];
  voicesForLang: SpeechSynthesisVoice[];
  voicesReady: boolean;
  isSupported: boolean;
  currentIndex: number;
  totalItems: number;
  activeBlockIndex: number;
  speechLang: string;
  sleepTimerMinutes: SleepTimerMinutes | null;
  sleepRemainingSeconds: number;
  setSleepTimer: (minutes: SleepTimerMinutes | null) => void;
}

function normalizeQueueInput(
  input: string | string[] | StorySpeechQueueItem[]
): StorySpeechQueueItem[] {
  if (!Array.isArray(input)) {
    const str = typeof input === 'string' ? input.trim() : '';
    if (!str) return [];
    return splitTextIntoSentenceChunks(str).map((chunk, idx, arr) => ({
      text: chunk,
      blockIndex: 0,
      kind: 'p' as const,
      rateMultiplier: 1,
      pauseAfterMs: idx === arr.length - 1 ? 200 : 0,
      isSilentPause: false,
    }));
  }

  if (input.length === 0) return [];

  const first = input[0];
  if (typeof first === 'object' && first !== null && 'kind' in first) {
    return (input as StorySpeechQueueItem[]).map((item) => ({ ...item }));
  }

  const out: StorySpeechQueueItem[] = [];
  (input as string[]).forEach((raw, pIdx) => {
    if (typeof raw !== 'string') return;
    const trimmed = raw.trim();
    if (!trimmed) return;
    const chunks = splitTextIntoSentenceChunks(trimmed);
    chunks.forEach((chunk, cIdx) => {
      out.push({
        text: chunk,
        blockIndex: pIdx,
        kind: 'p',
        rateMultiplier: 1,
        pauseAfterMs: cIdx === chunks.length - 1 ? 220 : 0,
        isSilentPause: false,
      });
    });
  });
  return out;
}

export function useSpeechReader(lang: AppLang): UseSpeechReaderResult {
  const isSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  const [state, setState] = useState<SpeechReaderState>('idle');
  const [settings, setSettings] = useState<LanguageNarrationSettings>(() => loadNarrationSettings(lang));
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [totalItems, setTotalItems] = useState<number>(0);
  const [activeBlockIndex, setActiveBlockIndex] = useState<number>(-1);
  const [playbackLangOverride, setPlaybackLangOverride] = useState<AppLang | null>(null);

  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voicesReady, setVoicesReady] = useState<boolean>(false);
  const [previewingVoiceURI, setPreviewingVoiceURI] = useState<string | null>(null);

  const [sleepTimerMinutes, setSleepTimerMinutesState] = useState<SleepTimerMinutes | null>(null);
  const [sleepRemainingSeconds, setSleepRemainingSeconds] = useState<number>(0);

  const queueRef = useRef<StorySpeechQueueItem[]>([]);
  const activeIndexRef = useRef<number>(0);
  const isPausedRef = useRef<boolean>(false);
  const isStoppedRef = useRef<boolean>(false);
  const settingsRef = useRef<LanguageNarrationSettings>(settings);
  const playbackLangRef = useRef<AppLang>(lang);
  const onCompleteRef = useRef<(() => void) | undefined>(undefined);

  const pauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keepAliveTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sleepIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const utteranceStartedAtRef = useRef<number>(0);

  useEffect(() => {
    const loaded = loadNarrationSettings(lang);
    settingsRef.current = loaded;
    setSettings(loaded);
    playbackLangRef.current = playbackLangOverride ?? lang;
  }, [lang, playbackLangOverride]);

  useEffect(() => {
    const onSettingsSync = (event: Event) => {
      const custom = event as CustomEvent<{ lang?: AppLang; settings?: LanguageNarrationSettings }>;
      const targetLang = custom.detail?.lang;
      if (!targetLang || targetLang === playbackLangRef.current || targetLang === lang) {
        const next = loadNarrationSettings(playbackLangRef.current);
        settingsRef.current = next;
        setSettings(loadNarrationSettings(lang));
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener(NARRATION_SETTINGS_EVENT, onSettingsSync);
      return () => window.removeEventListener(NARRATION_SETTINGS_EVENT, onSettingsSync);
    }
    return undefined;
  }, [lang]);

  // Async voiceschanged listener + retry polling until voices load
  useEffect(() => {
    if (!isSupported) return;
    let cancelled = false;
    let attempts = 0;

    const refreshVoices = () => {
      if (cancelled) return false;
      try {
        const list = window.speechSynthesis.getVoices() || [];
        setVoices(list);
        if (list.length > 0) {
          setVoicesReady(true);
          return true;
        }
      } catch {
        // ignore headless errors
      }
      return false;
    };

    const gotInitial = refreshVoices();
    const handleVoicesChanged = () => {
      refreshVoices();
    };

    try {
      window.speechSynthesis.addEventListener?.('voiceschanged', handleVoicesChanged);
    } catch {
      // ignore
    }

    let retryInterval: ReturnType<typeof setInterval> | null = null;
    if (!gotInitial) {
      retryInterval = setInterval(() => {
        attempts += 1;
        const found = refreshVoices();
        if (found || attempts >= 10) {
          setVoicesReady(true);
          if (retryInterval) {
            clearInterval(retryInterval);
            retryInterval = null;
          }
        }
      }, 150);
    }

    return () => {
      cancelled = true;
      if (retryInterval) clearInterval(retryInterval);
      try {
        window.speechSynthesis.removeEventListener?.('voiceschanged', handleVoicesChanged);
      } catch {
        // ignore
      }
    };
  }, [isSupported]);

  const voicesForLang = useMemo(
    () => voices.filter((v) => doesVoiceMatchLanguage(v.lang, lang)),
    [voices, lang]
  );

  const clearPlaybackTimers = useCallback(() => {
    if (pauseTimerRef.current) {
      clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
    if (fallbackTimerRef.current) {
      clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    if (keepAliveTimerRef.current) {
      clearInterval(keepAliveTimerRef.current);
      keepAliveTimerRef.current = null;
    }
  }, []);

  const stopPreview = useCallback(() => {
    setPreviewingVoiceURI(null);
    if (isSupported && state === 'idle') {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }, [isSupported, state]);

  const stop = useCallback(() => {
    isStoppedRef.current = true;
    isPausedRef.current = false;
    queueRef.current = [];
    activeIndexRef.current = 0;
    onCompleteRef.current = undefined;

    clearPlaybackTimers();

    if (isSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }

    setPlaybackLangOverride(null);
    setState('idle');
    setCurrentIndex(0);
    setTotalItems(0);
    setActiveBlockIndex(-1);
    setPreviewingVoiceURI(null);
  }, [isSupported, clearPlaybackTimers]);

  const pause = useCallback(() => {
    if (!isSupported) return;
    clearPlaybackTimers();
    try {
      window.speechSynthesis.pause();
    } catch {
      // ignore
    }
    isPausedRef.current = true;
    setState('paused');
  }, [isSupported, clearPlaybackTimers]);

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

  const startKeepAlive = useCallback(() => {
    if (!isSupported) return;
    if (keepAliveTimerRef.current) {
      clearInterval(keepAliveTimerRef.current);
    }
    utteranceStartedAtRef.current = Date.now();
    keepAliveTimerRef.current = setInterval(() => {
      if (isStoppedRef.current || isPausedRef.current) return;
      try {
        if (window.speechSynthesis.speaking && Date.now() - utteranceStartedAtRef.current >= 9000) {
          window.speechSynthesis.pause();
          window.speechSynthesis.resume();
          utteranceStartedAtRef.current = Date.now();
        }
      } catch {
        // ignore in unsupported browsers
      }
    }, 3000);
  }, [isSupported]);

  const speakIndex = useCallback(
    (index: number) => {
      if (!isSupported) {
        setState('idle');
        return;
      }

      const queue = queueRef.current;
      if (index < 0 || index >= queue.length) {
        const doneCb = onCompleteRef.current;
        if (doneCb) {
          onCompleteRef.current = undefined;
          clearPlaybackTimers();
          pauseTimerRef.current = setTimeout(() => {
            if (!isStoppedRef.current && !isPausedRef.current) {
              doneCb();
            }
          }, CHAPTER_PAUSE_MS);
          return;
        }
        setState('idle');
        setCurrentIndex(0);
        setActiveBlockIndex(-1);
        return;
      }

      const item = queue[index];
      activeIndexRef.current = index;
      setCurrentIndex(index);
      setActiveBlockIndex(item.blockIndex);
      clearPlaybackTimers();

      const advanceNext = () => {
        if (isStoppedRef.current || isPausedRef.current) return;
        const nextIdx = index + 1;
        if (nextIdx >= queueRef.current.length) {
          const doneCb = onCompleteRef.current;
          if (doneCb) {
            onCompleteRef.current = undefined;
            pauseTimerRef.current = setTimeout(() => {
              if (!isStoppedRef.current && !isPausedRef.current) {
                doneCb();
              }
            }, CHAPTER_PAUSE_MS);
          } else {
            setState('idle');
            setCurrentIndex(0);
            setActiveBlockIndex(-1);
          }
          return;
        }

        if (item.pauseAfterMs > 0) {
          pauseTimerRef.current = setTimeout(() => {
            if (!isStoppedRef.current && !isPausedRef.current) {
              speakIndex(nextIdx);
            }
          }, item.pauseAfterMs);
        } else {
          speakIndex(nextIdx);
        }
      };

      // Handle silent break / chapter pause items cleanly
      if (item.isSilentPause || !item.text.trim()) {
        pauseTimerRef.current = setTimeout(() => {
          if (!isStoppedRef.current && !isPausedRef.current) {
            const nextIdx = index + 1;
            if (nextIdx < queueRef.current.length) {
              speakIndex(nextIdx);
            } else {
              advanceNext();
            }
          }
        }, Math.max(250, item.pauseAfterMs || 600));
        return;
      }

      const targetLang = playbackLangRef.current;
      const activeSettings =
        targetLang === lang ? settingsRef.current : loadNarrationSettings(targetLang);
      const activeBcp47 = LANG_TO_BCP47[targetLang] ?? 'ar-SA';
      const spokenText = applyPronunciationDictionary(item.text, targetLang);

      const utterance = new SpeechSynthesisUtterance(spokenText);
      utterance.lang = activeBcp47;
      const baseRate = clampTtsRate(activeSettings.rate);
      const effectiveRate = Math.max(0.65, Math.min(1.3, baseRate * (item.rateMultiplier ?? 1)));
      utterance.rate = effectiveRate;
      utterance.pitch = clampTtsPitch(activeSettings.pitch);

      const currentVoices = window.speechSynthesis.getVoices?.() || voices;
      const pickedVoice = selectBestVoice(currentVoices, targetLang, activeSettings);
      if (pickedVoice) {
        try {
          utterance.voice = pickedVoice;
        } catch {
          // Ignore non-native voice objects in synthetic/mock environments
        }
      }

      utterance.onstart = () => {
        utteranceStartedAtRef.current = Date.now();
        if (!isStoppedRef.current && !isPausedRef.current) {
          setState('playing');
          startKeepAlive();
        }
      };

      utterance.onend = () => {
        clearPlaybackTimers();
        advanceNext();
      };

      utterance.onerror = (event) => {
        clearPlaybackTimers();
        if (event.error === 'interrupted' || event.error === 'canceled') {
          return;
        }
        if (isStoppedRef.current) return;

        // Headless fallback timing when OS speech synthesizer has no audio output device
        const baseMs = Math.min(Math.max(spokenText.length * 42, 1600), 5500);
        const duration = Math.round(baseMs / effectiveRate);
        fallbackTimerRef.current = setTimeout(() => {
          advanceNext();
        }, duration);
      };

      try {
        startKeepAlive();
        window.speechSynthesis.speak(utterance);
      } catch {
        clearPlaybackTimers();
        setState('idle');
      }
    },
    [isSupported, lang, voices, clearPlaybackTimers, startKeepAlive]
  );

  const speak = useCallback(
    (
      input: string | string[] | StorySpeechQueueItem[],
      startIndex: number = 0,
      langOverrideOrOptions?: AppLang | SpeakOptions
    ) => {
      if (!isSupported || input == null) return;

      const items = normalizeQueueInput(input);
      if (items.length === 0) {
        setState('idle');
        return;
      }

      const opts: SpeakOptions =
        typeof langOverrideOrOptions === 'string'
          ? { langOverride: langOverrideOrOptions }
          : langOverrideOrOptions ?? {};

      try {
        window.speechSynthesis.cancel();
      } catch {
        // noop
      }
      clearPlaybackTimers();
      setPreviewingVoiceURI(null);

      const resolvedLang = opts.langOverride ?? lang;
      playbackLangRef.current = resolvedLang;
      setPlaybackLangOverride(opts.langOverride ?? null);
      onCompleteRef.current = opts.onComplete;

      const clampedStart = Math.max(0, Math.min(items.length - 1, Math.round(startIndex)));
      isStoppedRef.current = false;
      isPausedRef.current = false;
      queueRef.current = items;
      activeIndexRef.current = clampedStart;
      setTotalItems(items.length);
      setActiveBlockIndex(items[clampedStart]?.blockIndex ?? -1);
      setState('playing');
      speakIndex(clampedStart);
    },
    [isSupported, lang, speakIndex, clearPlaybackTimers]
  );

  const skipTo = useCallback(
    (index: number) => {
      if (!isSupported || queueRef.current.length === 0) return;
      const clamped = Math.max(0, Math.min(queueRef.current.length - 1, Math.round(index)));
      clearPlaybackTimers();
      try {
        window.speechSynthesis.cancel();
      } catch {
        // noop
      }
      isStoppedRef.current = false;
      isPausedRef.current = false;
      setState('playing');
      speakIndex(clamped);
    },
    [isSupported, speakIndex, clearPlaybackTimers]
  );

  const skipNext = useCallback(() => {
    const queue = queueRef.current;
    if (queue.length === 0) return;
    const currIdx = activeIndexRef.current;
    const currBlock = queue[currIdx]?.blockIndex ?? -1;

    // Jump to the start of the next spoken block/paragraph rather than stepping tiny chunks
    let targetIdx = currIdx + 1;
    while (targetIdx < queue.length) {
      const candidate = queue[targetIdx];
      if (!candidate.isSilentPause && candidate.blockIndex !== currBlock) {
        break;
      }
      targetIdx += 1;
    }

    if (targetIdx < queue.length) {
      skipTo(targetIdx);
    } else if (onCompleteRef.current) {
      const cb = onCompleteRef.current;
      onCompleteRef.current = undefined;
      cb();
    } else {
      stop();
    }
  }, [skipTo, stop]);

  const skipPrev = useCallback(() => {
    const queue = queueRef.current;
    if (queue.length === 0) return;
    const currIdx = activeIndexRef.current;
    const currBlock = queue[currIdx]?.blockIndex ?? -1;

    // Jump to the first item of the previous spoken block/paragraph
    let scan = currIdx - 1;
    while (scan > 0 && (queue[scan].isSilentPause || queue[scan].blockIndex === currBlock)) {
      scan -= 1;
    }
    const targetBlock = queue[Math.max(0, scan)]?.blockIndex ?? -1;
    while (scan > 0 && queue[scan - 1]?.blockIndex === targetBlock && !queue[scan - 1]?.isSilentPause) {
      scan -= 1;
    }
    skipTo(Math.max(0, scan));
  }, [skipTo]);

  const resume = useCallback(() => {
    if (!isSupported) return;
    isPausedRef.current = false;
    setState('playing');
    try {
      window.speechSynthesis.resume();
      if (!window.speechSynthesis.speaking && activeIndexRef.current < queueRef.current.length) {
        speakIndex(activeIndexRef.current);
      } else {
        startKeepAlive();
      }
    } catch {
      if (activeIndexRef.current < queueRef.current.length) {
        speakIndex(activeIndexRef.current);
      }
    }
  }, [isSupported, speakIndex, startKeepAlive]);

  const updateSettings = useCallback(
    (partial: Partial<LanguageNarrationSettings>, targetLang: AppLang = lang) => {
      const base = targetLang === lang ? settingsRef.current : loadNarrationSettings(targetLang);
      const saved = saveNarrationSettings(targetLang, { ...base, ...partial });
      if (targetLang === lang) {
        settingsRef.current = saved;
        setSettings(saved);
      }
      if (state === 'playing' && queueRef.current.length > 0 && isSupported) {
        clearPlaybackTimers();
        try {
          window.speechSynthesis.cancel();
        } catch {
          // noop
        }
        speakIndex(activeIndexRef.current);
      }
    },
    [lang, state, isSupported, speakIndex, clearPlaybackTimers]
  );

  const setSpeed = useCallback(
    (nextSpeed: SpeechSpeed) => {
      updateSettings({ rate: clampTtsRate(nextSpeed) }, playbackLangRef.current);
    },
    [updateSettings]
  );

  const setPitch = useCallback(
    (nextPitch: number) => {
      updateSettings({ pitch: clampTtsPitch(nextPitch) }, playbackLangRef.current);
    },
    [updateSettings]
  );

  const previewVoice = useCallback(
    (voiceURI: string | null, sampleText: string, overrideLang?: AppLang) => {
      if (!isSupported || !sampleText.trim()) return;
      const targetLang = overrideLang ?? lang;
      const currentSettings = targetLang === lang ? settingsRef.current : loadNarrationSettings(targetLang);

      // Pause/cancel active story reading cleanly before previewing
      stop();
      setPreviewingVoiceURI(voiceURI || '__auto__');

      const spoken = applyPronunciationDictionary(sampleText.trim(), targetLang);
      const utterance = new SpeechSynthesisUtterance(spoken);
      utterance.lang = LANG_TO_BCP47[targetLang] ?? 'ar-SA';
      utterance.rate = clampTtsRate(currentSettings.rate);
      utterance.pitch = clampTtsPitch(currentSettings.pitch);

      const available = window.speechSynthesis.getVoices?.() || voices;
      const chosen = voiceURI
        ? available.find((v) => v.voiceURI === voiceURI || v.name === voiceURI)
        : selectBestVoice(available, targetLang, currentSettings);
      if (chosen) {
        try {
          utterance.voice = chosen;
        } catch {
          // Ignore non-native voice objects in synthetic/mock environments
        }
      }

      utterance.onend = () => {
        setPreviewingVoiceURI(null);
      };
      utterance.onerror = () => {
        setPreviewingVoiceURI(null);
      };

      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        setPreviewingVoiceURI(null);
      }
    },
    [isSupported, lang, voices, stop]
  );

  useEffect(() => {
    return () => {
      stop();
    };
  }, [stop, lang]);

  return {
    speak,
    pause,
    resume,
    stop,
    skipNext,
    skipPrev,
    skipTo,
    previewVoice,
    stopPreview,
    previewingVoiceURI,
    state,
    speed: settings.rate,
    setSpeed,
    pitch: settings.pitch,
    setPitch,
    settings,
    updateSettings,
    voices,
    voicesForLang,
    voicesReady,
    isSupported,
    currentIndex,
    totalItems,
    activeBlockIndex,
    speechLang: LANG_TO_BCP47[playbackLangOverride ?? lang] ?? 'ar-SA',
    sleepTimerMinutes,
    sleepRemainingSeconds,
    setSleepTimer,
  };
}
