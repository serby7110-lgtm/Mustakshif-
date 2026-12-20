/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Comfortable Long-Reading Story Reader (مستكشف)
 * Multilingual (ar, en, id, th) & RTL/LTR aware reader with:
 * - "Aa" Reading Settings Sheet (5 font sizes, Comfortable/Relaxed line height,
 *   Arabic Naskh/Sans font, Light/Sepia/Dark themes, Keep-screen-on Wake Lock)
 * - Thin top progress bar + "x% of chapter" live readout & resume-position banner
 * - Tap-to-toggle Focus Mode (hides top & bottom reader chrome cleanly)
 * - Calm ~38em reading measure centered on desktop with 18px mobile side padding
 * - Chapter header with number, title, thin ornamental divider, reading time
 * - Shared StoryBlockRenderer for p, verse, quran, note (collapsed default), break
 * - Persisted collapsible folklore disclaimer banner
 * - Long-press paragraph menu (Bookmark, Copy with source, Share, Listen from here)
 * - End-of-chapter Prev/Next navigation & accessible Chapter List with lock CTA
 */

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Archive,
  BookOpen,
  Bookmark,
  BookmarkCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  Headphones,
  Info,
  Languages,
  List,
  Lock,
  RotateCcw,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import { Card } from '../primitives/Card';
import { EntityMedia } from '../primitives/EntityMedia';
import { useI18n } from '../../i18n/i18n';
import type { AppLang } from '../../i18n';
import { groupProseRuns } from '../../utils/proseFlow';
import {
  READER_SETTINGS_EVENT,
  storage,
  type LongFormResumeState,
  type ReaderSettings,
} from '../../data/storage';
import {
  loadModularStory,
  type ResolvedModularStory,
  type ResolvedStoryChapter,
  type ResolvedStoryChapterPart,
} from '../../content/storyLoader';
import {
  loadPackById,
  loadPackV2ChapterParts,
  isPackV2,
  PACK_CONTEXT_BANNER_AR,
  PACK_LITERARY_BANNER_AR,
} from '../../content/storyPackLoader';
import { setActiveStoryChapterAvailability } from '../../content/chapterLangState';
import {
  buildStorySpeechQueue,
  resolveChapterIllustrations,
  type StoryBlock,
  type StoryChapterIllustration,
  type StoryPartId,
  type StorySpeechQueue,
  type StorySpeechQueueItem,
} from '../../content/storyParser';
import {
  getEntitiesForStory,
  getEntityDisplayName,
  getRelatedEntitiesAcrossCultures,
  type EntityRecord,
} from '../../content/entityCatalog';
import { getCultureLabel } from '../../content/catalog';
import {
  SUBSCRIPTION_BENEFITS,
  startPremiumSubscriptionPurchase,
  restorePremiumPurchases,
} from '../../services/subscription';
import type { SpeechReaderState } from '../../hooks/useSpeechReader';
import { copyFormattedTextAsync, copyTextSafely } from '../../utils/clipboard';
import {
  formatChapterCopyText,
  formatStoryBlocksPlainText,
  countCopyWords,
} from '../../utils/copyTemplates';
import { logAnalyticsEvent } from '../../lib/firebase';
import { dedupeGalleryItems, type ImageViewerItem } from '../../utils/imageViewerUtils';
import { FONT_SETTINGS_EVENT } from '../../utils/typography';
import { formatReadingTime } from '../../utils/readingTime';
import {
  READER_THEMES,
  clampChapterPercent,
  estimateChapterReadingMinutes,
  getStoryReaderTypography,
} from '../../utils/readerSettings';
import { StoryBlockRenderer } from './StoryBlockRenderer';
import { ReaderSettingsSheet } from './ReaderSettingsSheet';
import { HeroPortraitBadge } from './HeroPortraitBadge';
import {
  YARUB_STORY_ID,
  resolveChapterPlaceImages,
  resolveEntityFirstReadyImage,
} from '../../utils/yarubImageRules';
import {
  exportYarubImagesAsZip,
  useYarubImagesSnapshot,
} from '../../utils/yarubImageStore';
import { useFirebase } from '../../contexts/FirebaseContext';

interface WakeLockSentinelLike {
  released?: boolean;
  release?: () => Promise<void>;
}

export interface StructuredStoryReaderProps {
  storyId: string;
  storyTitle: string;
  lang: AppLang;
  effectivePremium: boolean;
  subDetails: {
    price: string;
    period: string;
  };
  bodyTextSizeClass: string;
  initialChapterIndex?: number;
  initialParagraphIndex?: number;
  initialPartId?: StoryPartId;
  onOpenSubscription?: () => void;
  onPremiumChange?: (active: boolean) => void;
  onEntityClick?: (entity: EntityRecord) => void;
  onToast?: (msg: string) => void;
  onFocusModeChange?: (focused: boolean) => void;
  ttsState: SpeechReaderState;
  ttsCurrentIndex: number;
  ttsActiveBlockIndex?: number;
  followAlong?: boolean;
  chapterPlayerBar?: React.ReactNode;
  onStartFromBlock?: (blockIndex: number) => void;
  onManualChapterChange?: () => void;
  onPlaySpeechQueue: (
    queue: StorySpeechQueueItem[] | string[],
    startIndex: number,
    speechLangOverride?: AppLang,
    onChapterComplete?: () => void
  ) => void;
  onActiveChapterSync?: (
    chapter: ResolvedStoryChapter | null,
    speechQueue: StorySpeechQueue,
    speechLangOverride?: AppLang,
    chapterIdx?: number,
    onChapterComplete?: () => void,
    activePartState?: {
      id: StoryPartId;
      label: string;
      hasTwoParts: boolean;
      switchPart: (partId: StoryPartId) => void;
    }
  ) => void;
  storyGalleryItems?: ImageViewerItem[];
}

function getBlockPlainCopyText(block: StoryBlock): string {
  if (!block) return '';
  if (block.type === 'quran') {
    const body = (block.lines || []).join('\n');
    const src = block.source ? ` (${block.source})` : '';
    return body ? `﴿${body}﴾${src}` : '';
  }
  if (block.type === 'verse') {
    return (block.lines || []).join('\n');
  }
  if (block.type === 'wisdom') {
    return block.text ?? '';
  }
  if (block.type === 'note') {
    return block.text ?? '';
  }
  if (block.type === 'p') {
    return block.text ?? '';
  }
  return '';
}

type ReaderPartFilter = 'all' | 'reports' | 'context' | 'literary';
const PART_FILTER_STORAGE_KEY = 'mustakshif:reader-part-filter';

function loadSavedPartFilter(): ReaderPartFilter {
  if (typeof window === 'undefined') return 'all';
  try {
    const val = window.localStorage.getItem(PART_FILTER_STORAGE_KEY);
    if (val === 'reports' || val === 'context' || val === 'literary') return val;
  } catch {
    // ignore storage failures
  }
  return 'all';
}

const EMPTY_CHAPTER_PARTS: ResolvedStoryChapterPart[] = [];
const EMPTY_BLOCKS: StoryBlock[] = [];
const EMPTY_FLOW_SEQUENCE: Array<{
  part: ResolvedStoryChapterPart;
  blockOffset: number;
  blocks: StoryBlock[];
}> = [];
const EMPTY_SPEECH_QUEUE: StorySpeechQueue = {
  queue: [],
  items: [],
  queueToBlockIndex: [],
  blockToQueueIndex: {},
  skippedQuranBlockIndices: [],
};

export const StructuredStoryReader: React.FC<StructuredStoryReaderProps> = ({
  storyId,
  storyTitle,
  lang,
  effectivePremium,
  subDetails,
  initialChapterIndex,
  initialParagraphIndex,
  initialPartId,
  onOpenSubscription,
  onPremiumChange,
  onEntityClick,
  onToast,
  onFocusModeChange,
  ttsState,
  ttsCurrentIndex,
  ttsActiveBlockIndex,
  followAlong = true,
  chapterPlayerBar,
  onStartFromBlock,
  onManualChapterChange,
  onPlaySpeechQueue,
  onActiveChapterSync,
  storyGalleryItems = [],
}) => {
  const { t, dir } = useI18n();
  const { images: yarubImages, version: yarubImagesVersion } = useYarubImagesSnapshot();
  const { queueProgressSync } = useFirebase();
  const [isExportingZip, setIsExportingZip] = useState<boolean>(false);

  const [readerSettings, setReaderSettings] = useState<ReaderSettings>(() =>
    storage.getReaderSettings()
  );
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [isChaptersOpen, setIsChaptersOpen] = useState<boolean>(false);
  const [focusMode, setFocusMode] = useState<boolean>(false);
  const [wakeLockActive, setWakeLockActive] = useState<boolean>(false);

  const [storyData, setStoryData] = useState<ResolvedModularStory | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [activeChapterIdx, setActiveChapterIdx] = useState<number>(() => {
    if (
      typeof initialChapterIndex === 'number' &&
      Number.isFinite(initialChapterIndex) &&
      initialChapterIndex >= 0
    ) {
      return initialChapterIndex;
    }
    const savedResume = storage.getLongFormResumeState(storyId);
    if (savedResume && savedResume.lastChapterIndex >= 0) {
      return savedResume.lastChapterIndex;
    }
    return 0;
  });

  const [activePartId, setActivePartId] = useState<StoryPartId>(() => {
    if (typeof initialPartId === 'string' && initialPartId.trim().length > 0) {
      return initialPartId;
    }
    const savedPart = storage.getStoryActivePart(storyId);
    if (savedPart) return savedPart;
    const savedResume = storage.getLongFormResumeState(storyId);
    if (savedResume?.lastPartId) return savedResume.lastPartId;
    return '';
  });
  const [dismissedEmotionalBannerChapters, setDismissedEmotionalBannerChapters] = useState<
    Record<string, boolean>
  >({});
  const [partFilter, setPartFilter] = useState<ReaderPartFilter>(() => loadSavedPartFilter());
  const [v2ChapterParts, setV2ChapterParts] = useState<Record<string, ResolvedStoryChapterPart[]>>({});
  const [isLoadingV2Chapter, setIsLoadingV2Chapter] = useState<boolean>(false);
  const attemptedV2KeysRef = useRef<Set<string>>(new Set());

  const [resumeState, setResumeState] = useState<LongFormResumeState | null>(() =>
    storage.getLongFormResumeState(storyId)
  );
  const [savedParagraphIdx, setSavedParagraphIdx] = useState<number>(0);
  const [chapterPercent, setChapterPercent] = useState<number>(0);
  const [pendingScrollParagraph, setPendingScrollParagraph] = useState<number | null>(() =>
    typeof initialParagraphIndex === 'number' &&
    Number.isFinite(initialParagraphIndex) &&
    initialParagraphIndex >= 0
      ? initialParagraphIndex
      : null
  );
  const [expandedEntityId, setExpandedEntityId] = useState<string | null>(null);
  const [copiedChapterId, setCopiedChapterId] = useState<string | null>(null);
  const [paragraphMenu, setParagraphMenu] = useState<{
    blockIndex: number;
    x: number;
    y: number;
  } | null>(null);

  const copyTimerRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const pressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const blockRefs = useRef<Record<number, HTMLElement | null>>({});
  const chapterContainerRef = useRef<HTMLDivElement | null>(null);
  const proseSurfaceRef = useRef<HTMLDivElement | null>(null);
  const lastAutoScrolledBlockRef = useRef<number>(-1);
  const pendingAutoPlayChapterIdxRef = useRef<number | null>(null);
  const wakeLockSentinelRef = useRef<WakeLockSentinelLike | null>(null);

  const wakeLockSupported =
    typeof navigator !== 'undefined' &&
    'wakeLock' in navigator &&
    typeof (navigator as unknown as { wakeLock?: { request?: unknown } }).wakeLock?.request ===
      'function';

  // Keep reader settings synchronized with storage & ArticleScreen's A-/A+ controls
  useEffect(() => {
    const syncAll = () => {
      setReaderSettings(storage.getReaderSettings());
    };
    window.addEventListener(READER_SETTINGS_EVENT, syncAll);
    window.addEventListener(FONT_SETTINGS_EVENT, syncAll);
    return () => {
      window.removeEventListener(READER_SETTINGS_EVENT, syncAll);
      window.removeEventListener(FONT_SETTINGS_EVENT, syncAll);
    };
  }, []);

  const updateReaderSettings = useCallback((partial: Partial<ReaderSettings>) => {
    const next = storage.setReaderSettings(partial);
    setReaderSettings(next);
  }, []);

  // Wake Lock API management for "Keep screen on"
  useEffect(() => {
    let cancelled = false;

    const releaseLock = async () => {
      const current = wakeLockSentinelRef.current;
      wakeLockSentinelRef.current = null;
      if (current && typeof current.release === 'function' && !current.released) {
        try {
          await current.release();
        } catch {
          // Safe ignore on release
        }
      }
      if (!cancelled) setWakeLockActive(false);
    };

    const requestLock = async () => {
      if (!readerSettings.keepScreenOn || !wakeLockSupported) {
        await releaseLock();
        return;
      }
      try {
        const nav = navigator as unknown as {
          wakeLock: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
        };
        const sentinel = await nav.wakeLock.request('screen');
        if (cancelled) {
          await sentinel?.release?.();
          return;
        }
        wakeLockSentinelRef.current = sentinel;
        setWakeLockActive(true);
      } catch {
        if (!cancelled) setWakeLockActive(false);
      }
    };

    void requestLock();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && readerSettings.keepScreenOn) {
        void requestLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      void releaseLock();
    };
  }, [readerSettings.keepScreenOn, wakeLockSupported]);

  useEffect(() => {
    onFocusModeChange?.(focusMode);
  }, [focusMode, onFocusModeChange]);

  useEffect(() => {
    return () => {
      onFocusModeChange?.(false);
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
      if (longPressTimerRef.current !== null) clearTimeout(longPressTimerRef.current);
    };
  }, [onFocusModeChange]);

  // Lazy-load story files only when reader mounts or storyId / lang changes
  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    loadModularStory(storyId, lang)
      .then((resolved) => {
        if (cancelled) return;
        setStoryData(resolved);
        setIsLoading(false);
      })
      .catch((err) => {
        console.warn('[StructuredStoryReader] Failed to lazy-load modular story:', err);
        if (!cancelled) {
          setIsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [storyId, lang]);

  const chapters = storyData?.chapters ?? [];
  const safeChapterIdx =
    chapters.length > 0 ? Math.max(0, Math.min(chapters.length - 1, activeChapterIdx)) : 0;
  const activeChapter = chapters[safeChapterIdx] ?? null;
  const isV2Story = storyData?.meta.format === 'muk-pack-v2';

  // Lazily load ONLY the active chapter's book content file for muk-pack-v2 stories
  useEffect(() => {
    if (!isV2Story || !activeChapter || activeChapter.descriptor.status === 'pending') return;
    const chId = activeChapter.descriptor.id;
    const cacheKey = `${storyId}:${chId}:${lang}`;
    if (activeChapter.parts && activeChapter.parts.length > 0) return;
    if (v2ChapterParts[cacheKey]) return;
    if (attemptedV2KeysRef.current.has(cacheKey)) return;
    attemptedV2KeysRef.current.add(cacheKey);

    let cancelled = false;
    setIsLoadingV2Chapter(true);
    loadPackById(storyId)
      .then((pack) => {
        if (cancelled || !pack || !isPackV2(pack)) {
          if (!cancelled) setIsLoadingV2Chapter(false);
          return null;
        }
        return loadPackV2ChapterParts(pack, chId, lang);
      })
      .then((parts) => {
        if (cancelled) return;
        if (parts && parts.length > 0) {
          setV2ChapterParts((prev) => ({ ...prev, [cacheKey]: parts }));
        }
        setIsLoadingV2Chapter(false);
      })
      .catch(() => {
        if (!cancelled) setIsLoadingV2Chapter(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isV2Story, storyId, activeChapter, lang, v2ChapterParts]);

  const activeChapterParts = useMemo<ResolvedStoryChapterPart[]>(() => {
    if (!activeChapter) return EMPTY_CHAPTER_PARTS;
    if (activeChapter.parts && activeChapter.parts.length > 0) {
      return activeChapter.parts;
    }
    if (isV2Story) {
      const cacheKey = `${storyId}:${activeChapter.descriptor.id}:${lang}`;
      return v2ChapterParts[cacheKey] ?? EMPTY_CHAPTER_PARTS;
    }
    return EMPTY_CHAPTER_PARTS;
  }, [activeChapter, isV2Story, storyId, lang, v2ChapterParts]);

  const isFlowMode = useMemo(() => {
    if (!storyData) return false;
    return Boolean(
      storyData.meta.display?.mode === 'flow' ||
        storyData.meta.format === 'muk-pack-v2' ||
        activeChapterParts.length > 2 ||
        activeChapterParts.some((p) => p.type === 'context')
    );
  }, [storyData, activeChapterParts]);

  const hasTwoParts = !isFlowMode && activeChapterParts.length > 1;
  const activePart = useMemo(() => {
    if (!activeChapterParts || activeChapterParts.length === 0) return null;
    if (isFlowMode) return activeChapterParts[0];
    return activeChapterParts.find((p) => p.id === activePartId) ?? activeChapterParts[0];
  }, [activeChapterParts, activePartId, isFlowMode]);

  const visibleFlowParts = useMemo(() => {
    if (!isFlowMode || activeChapterParts.length === 0) return EMPTY_CHAPTER_PARTS;
    if (partFilter === 'all') return activeChapterParts;
    const filtered = activeChapterParts.filter((p) => p.type === partFilter);
    return filtered.length > 0 ? filtered : EMPTY_CHAPTER_PARTS;
  }, [isFlowMode, activeChapterParts, partFilter]);

  const flowSequence = useMemo(() => {
    if (!isFlowMode || visibleFlowParts.length === 0) return EMPTY_FLOW_SEQUENCE;
    let offset = 0;
    return visibleFlowParts.map((part) => {
      const entry = {
        part,
        blockOffset: offset,
        blocks: part.content ?? EMPTY_BLOCKS,
      };
      offset += entry.blocks.length;
      return entry;
    });
  }, [isFlowMode, visibleFlowParts]);

  const effectiveContent = useMemo(() => {
    if (isFlowMode) {
      if (flowSequence.length === 0) return EMPTY_BLOCKS;
      return flowSequence.flatMap((seg) => seg.blocks);
    }
    return activePart ? activePart.content : activeChapter?.content ?? EMPTY_BLOCKS;
  }, [isFlowMode, flowSequence, activePart, activeChapter?.content]);

  const effectiveTextDirection = activePart
    ? activePart.textDirection
    : activeChapter?.textDirection ?? 'rtl';
  const effectiveIsArabicFallback = activePart
    ? activePart.isArabicFallback
    : Boolean(activeChapter?.isArabicFallback);
  const effectiveIsMissingContent = isFlowMode
    ? !isLoadingV2Chapter && activeChapterParts.length === 0
    : activePart
    ? activePart.isMissingContent
    : Boolean(activeChapter?.isMissingContent);
  const partStorageKey = activeChapter
    ? isFlowMode
      ? `${activeChapter.descriptor.id}::flow`
      : activePart
      ? `${activeChapter.descriptor.id}::${activePart.id}`
      : activeChapter.descriptor.id
    : '';

  const handleSelectPartFilter = useCallback((next: ReaderPartFilter) => {
    setPartFilter(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(PART_FILTER_STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
    }
  }, []);

  const activeChapterIllustrations = useMemo(
    () =>
      resolveChapterIllustrations(
        storyData?.meta,
        activeChapter?.descriptor.id,
        activeChapter?.title,
        activePart?.id ?? null
      ),
    [storyData?.meta, activeChapter?.descriptor.id, activeChapter?.title, activePart?.id]
  );

  // Sync saved paragraph index & progress percentage when chapter or active part changes
  useEffect(() => {
    if (!activeChapter || !partStorageKey) return;
    const storedPara = storage.getStoryParagraphIndex(storyId, partStorageKey);
    setSavedParagraphIdx(storedPara);
    const chProgressMap = storage.getLongFormChapterProgressMap();
    const savedPct = chProgressMap[`${storyId}:${partStorageKey}`];
    if (typeof savedPct === 'number' && savedPct > 0) {
      setChapterPercent(clampChapterPercent(savedPct));
    } else if (storedPara > 0 && effectiveContent.length > 0) {
      setChapterPercent(
        clampChapterPercent(((storedPara + 1) / effectiveContent.length) * 100)
      );
    } else {
      setChapterPercent(0);
    }
  }, [storyId, activeChapter, partStorageKey, effectiveContent.length]);

  // Publish per-language translation availability for the active chapter to AppShell switcher
  useEffect(() => {
    if (storyId && activeChapter?.descriptor.id) {
      setActiveStoryChapterAvailability(storyId, activeChapter.descriptor.id);
    }
  }, [storyId, activeChapter?.descriptor.id]);

  useEffect(() => {
    return () => {
      setActiveStoryChapterAvailability(null, null);
    };
  }, []);

  // Sync external initialChapterIndex and initialPartId
  useEffect(() => {
    if (
      typeof initialChapterIndex === 'number' &&
      Number.isFinite(initialChapterIndex) &&
      initialChapterIndex >= 0
    ) {
      setActiveChapterIdx(initialChapterIndex);
      if (typeof initialParagraphIndex === 'number' && initialParagraphIndex >= 0) {
        setPendingScrollParagraph(initialParagraphIndex);
      }
    }
    if (typeof initialPartId === 'string' && initialPartId.trim().length > 0) {
      setActivePartId(initialPartId);
      storage.setStoryActivePart(storyId, initialPartId);
    }
  }, [storyId, initialChapterIndex, initialParagraphIndex, initialPartId]);

  const switchPartProgrammatic = useCallback(
    (nextPartId: StoryPartId) => {
      setActivePartId(nextPartId);
      storage.setStoryActivePart(storyId, nextPartId);
    },
    [storyId]
  );

  // Build paragraph-by-paragraph TTS queue skipping `{ type: 'quran' }`, pausing at `{ type: 'break' }`, and respecting readNotesInTts
  const speechQueue = useMemo(() => {
    if (!activeChapter || (!activeChapter.descriptor.free && !effectivePremium)) {
      return EMPTY_SPEECH_QUEUE;
    }
    if (effectiveContent.length === 0) {
      return EMPTY_SPEECH_QUEUE;
    }
    return buildStorySpeechQueue(effectiveContent, activeChapter.title, {
      includeNotes: readerSettings.readNotesInTts,
      includeVerses: readerSettings.readVersesInTts !== false,
    });
  }, [
    activeChapter,
    effectiveContent,
    effectivePremium,
    readerSettings.readNotesInTts,
    readerSettings.readVersesInTts,
  ]);

  const effectiveSpeechLang: AppLang = effectiveIsArabicFallback ? 'ar' : lang;

  const syncedChapterForParent = useMemo<ResolvedStoryChapter | null>(() => {
    if (!activeChapter) return null;
    return {
      ...activeChapter,
      content: effectiveContent,
      textDirection: effectiveTextDirection,
      isArabicFallback: effectiveIsArabicFallback,
      isMissingContent: effectiveIsMissingContent,
    };
  }, [
    activeChapter,
    effectiveContent,
    effectiveTextDirection,
    effectiveIsArabicFallback,
    effectiveIsMissingContent,
  ]);

  const handleChapterCompletePlayback = useCallback(() => {
    const nextIdx = safeChapterIdx + 1;
    if (nextIdx >= chapters.length) return;
    const nextCh = chapters[nextIdx];
    const nextMissing =
      nextCh?.parts && nextCh.parts.length > 0
        ? (nextCh.parts.find((p) => p.id === activePartId) ?? nextCh.parts[0]).isMissingContent
        : nextCh?.isMissingContent;
    if (!nextCh || (!nextCh.descriptor.free && !effectivePremium) || nextMissing) {
      return;
    }
    pendingAutoPlayChapterIdxRef.current = nextIdx;
    setActiveChapterIdx(nextIdx);
    setPendingScrollParagraph(0);
  }, [safeChapterIdx, chapters, effectivePremium, activePartId]);

  useEffect(() => {
    const activePartState = activePart
      ? {
          id: activePart.id,
          label: activePart.label,
          hasTwoParts,
          switchPart: switchPartProgrammatic,
        }
      : undefined;
    onActiveChapterSync?.(
      syncedChapterForParent,
      speechQueue,
      effectiveSpeechLang,
      safeChapterIdx,
      handleChapterCompletePlayback,
      activePartState
    );
  }, [
    syncedChapterForParent,
    speechQueue,
    effectiveSpeechLang,
    safeChapterIdx,
    handleChapterCompletePlayback,
    onActiveChapterSync,
    activePart,
    hasTwoParts,
    switchPartProgrammatic,
  ]);

  useEffect(() => {
    if (pendingAutoPlayChapterIdxRef.current !== safeChapterIdx) return;
    if (!activeChapter || speechQueue.items.length === 0) return;
    pendingAutoPlayChapterIdxRef.current = null;
    onPlaySpeechQueue(
      speechQueue.items,
      0,
      effectiveSpeechLang,
      handleChapterCompletePlayback
    );
  }, [
    safeChapterIdx,
    activeChapter,
    speechQueue,
    effectiveSpeechLang,
    handleChapterCompletePlayback,
    onPlaySpeechQueue,
  ]);

  const derivedTtsBlockIndex =
    ttsState !== 'idle' &&
    ttsCurrentIndex >= 0 &&
    ttsCurrentIndex < speechQueue.queueToBlockIndex.length
      ? speechQueue.queueToBlockIndex[ttsCurrentIndex]
      : -1;
  const activeTtsBlockIndex =
    ttsState !== 'idle' && typeof ttsActiveBlockIndex === 'number' && ttsActiveBlockIndex >= 0
      ? ttsActiveBlockIndex
      : derivedTtsBlockIndex;

  const scrollToParagraph = useCallback((paraIdx: number) => {
    const el = blockRefs.current[paraIdx];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (
      chapterContainerRef.current &&
      typeof chapterContainerRef.current.scrollIntoView === 'function'
    ) {
      chapterContainerRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  useEffect(() => {
    if (pendingScrollParagraph === null || isLoading || !activeChapter) return;
    const timer = window.setTimeout(() => {
      scrollToParagraph(pendingScrollParagraph);
      setPendingScrollParagraph(null);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [pendingScrollParagraph, isLoading, activeChapter, scrollToParagraph]);

  const persistChapterAndParagraph = useCallback(
    (paragraphIdx: number) => {
      if (!activeChapter || !partStorageKey) return;
      const totalBlocks = Math.max(1, effectiveContent.length);
      const pct = clampChapterPercent(((paragraphIdx + 1) / totalBlocks) * 100);
      storage.setLongFormChapterProgress(
        storyId,
        partStorageKey,
        safeChapterIdx,
        activeChapter.title,
        pct,
        paragraphIdx,
        activePart?.id
      );
      storage.markChapterRead(`${storyId}_${safeChapterIdx}`);
      storage.setMythProgress(storyId, pct);
      storage.setLastReadChapter({
        mythId: storyId,
        mythName: storyTitle,
        chapterIndex: safeChapterIdx,
        chapterTitle: activeChapter.title,
        progressPercent: pct,
        paragraphIndex: paragraphIdx,
        lastPartId: activePart?.id,
        timestamp: Date.now(),
      });
      queueProgressSync({
        storyId,
        chapterId: activePart?.id ? `${activePart.id}:${safeChapterIdx}` : String(safeChapterIdx),
        scrollPos: Math.max(0, Math.round(paragraphIdx)),
        chapterIndex: safeChapterIdx,
        chapterTitle: activeChapter.title,
        progressPercent: pct,
        updatedAt: new Date().toISOString(),
      });
      setSavedParagraphIdx(paragraphIdx);
      setChapterPercent((prev) => Math.max(prev, pct));
      setResumeState(storage.getLongFormResumeState(storyId));
    },
    [
      activeChapter,
      activePart?.id,
      effectiveContent.length,
      partStorageKey,
      queueProgressSync,
      safeChapterIdx,
      storyId,
      storyTitle,
    ]
  );

  // Follow-along TTS scroll
  useEffect(() => {
    if (ttsState !== 'playing') {
      if (ttsState === 'idle') {
        lastAutoScrolledBlockRef.current = -1;
      }
      return;
    }
    if (activeTtsBlockIndex < 0) return;
    if (lastAutoScrolledBlockRef.current !== activeTtsBlockIndex) {
      lastAutoScrolledBlockRef.current = activeTtsBlockIndex;
      if (followAlong) {
        scrollToParagraph(activeTtsBlockIndex);
      }
      persistChapterAndParagraph(activeTtsBlockIndex);
    }
  }, [ttsState, activeTtsBlockIndex, followAlong, scrollToParagraph, persistChapterAndParagraph]);

  // Live chapter reading percentage via scroll + visible block observer
  useEffect(() => {
    if (!activeChapter || effectiveIsMissingContent) return;
    if (!activeChapter.descriptor.free && !effectivePremium) return;

    const updateFromScroll = () => {
      const container = proseSurfaceRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const viewportH = window.innerHeight || document.documentElement.clientHeight || 800;
      const totalDist = Math.max(1, rect.height - viewportH * 0.45);
      const traveled = Math.max(0, viewportH * 0.55 - rect.top);
      const pct = clampChapterPercent((traveled / totalDist) * 100);
      setChapterPercent(pct);
    };

    const mainEl = document.querySelector('main');
    window.addEventListener('scroll', updateFromScroll, { passive: true });
    if (mainEl) mainEl.addEventListener('scroll', updateFromScroll, { passive: true });

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          let bestIdx = -1;
          for (const entry of entries) {
            if (entry.isIntersecting) {
              const rawIdx = (entry.target as HTMLElement).dataset.blockIndex;
              const parsed = rawIdx ? Number.parseInt(rawIdx, 10) : Number.NaN;
              if (Number.isFinite(parsed) && parsed > bestIdx) {
                bestIdx = parsed;
              }
            }
          }
          if (bestIdx >= 0) {
            persistChapterAndParagraph(bestIdx);
          }
        },
        { threshold: 0.45, rootMargin: '-15% 0px -35% 0px' }
      );
      Object.values(blockRefs.current).forEach((el) => {
        if (el) observer?.observe(el);
      });
    }

    return () => {
      window.removeEventListener('scroll', updateFromScroll);
      if (mainEl) mainEl.removeEventListener('scroll', updateFromScroll);
      observer?.disconnect();
    };
  }, [activeChapter, effectiveIsMissingContent, effectivePremium, persistChapterAndParagraph]);

  const handleSelectChapter = (idx: number, overridePartId?: StoryPartId) => {
    if (idx < 0 || idx >= chapters.length) return;
    const ch = chapters[idx];
    const targetPartId = overridePartId ?? activePartId;
    if (idx !== safeChapterIdx || (overridePartId && overridePartId !== activePartId)) {
      onManualChapterChange?.();
    }
    setParagraphMenu(null);
    setIsChaptersOpen(false);
    setActiveChapterIdx(idx);
    const targetPart =
      ch?.parts && ch.parts.length > 0
        ? ch.parts.find((p) => p.id === targetPartId) ?? ch.parts[0]
        : null;
    if (overridePartId && targetPart) {
      setActivePartId(targetPart.id);
      storage.setStoryActivePart(storyId, targetPart.id);
    }
    const targetStorageKey = targetPart ? `${ch.descriptor.id}::${targetPart.id}` : ch.descriptor.id;
    const targetContent = targetPart ? targetPart.content : ch.content;
    const savedPara = storage.getStoryParagraphIndex(storyId, targetStorageKey);
    setPendingScrollParagraph(savedPara > 0 ? savedPara : 0);
    if (ch && (ch.descriptor.free || effectivePremium)) {
      const pct = clampChapterPercent(((savedPara + 1) / Math.max(1, targetContent.length)) * 100);
      storage.setLongFormChapterProgress(
        storyId,
        targetStorageKey,
        idx,
        ch.title,
        pct,
        savedPara,
        targetPart?.id
      );
      storage.setLastReadChapter({
        mythId: storyId,
        mythName: storyTitle,
        chapterIndex: idx,
        chapterTitle: ch.title,
        progressPercent: pct,
        paragraphIndex: savedPara,
        lastPartId: targetPart?.id,
        timestamp: Date.now(),
      });
      setResumeState(storage.getLongFormResumeState(storyId));
    }
  };

  const handleSelectPart = (nextPartId: StoryPartId) => {
    if (!activeChapter || !hasTwoParts) return;
    if (nextPartId === (activePart?.id ?? activePartId)) return;
    onManualChapterChange?.();
    setParagraphMenu(null);
    setActivePartId(nextPartId);
    storage.setStoryActivePart(storyId, nextPartId);
    const nextPart = activeChapterParts.find((p) => p.id === nextPartId) ?? activeChapterParts[0];
    if (!nextPart) return;
    const nextStorageKey = `${activeChapter.descriptor.id}::${nextPart.id}`;
    const savedPara = storage.getStoryParagraphIndex(storyId, nextStorageKey);
    setPendingScrollParagraph(savedPara > 0 ? savedPara : 0);
    if (activeChapter.descriptor.free || effectivePremium) {
      const pct = clampChapterPercent(
        ((savedPara + 1) / Math.max(1, nextPart.content.length)) * 100
      );
      storage.setLongFormChapterProgress(
        storyId,
        nextStorageKey,
        safeChapterIdx,
        activeChapter.title,
        pct,
        savedPara,
        nextPart.id
      );
      storage.setLastReadChapter({
        mythId: storyId,
        mythName: storyTitle,
        chapterIndex: safeChapterIdx,
        chapterTitle: activeChapter.title,
        progressPercent: pct,
        paragraphIndex: savedPara,
        lastPartId: nextPart.id,
        timestamp: Date.now(),
      });
      setResumeState(storage.getLongFormResumeState(storyId));
    }
  };

  const handleContinueReading = () => {
    const latest = storage.getLongFormResumeState(storyId);
    if (!latest) return;
    const targetChapterIdx = Math.max(0, Math.min(chapters.length - 1, latest.lastChapterIndex));
    const targetParaIdx = Math.max(0, latest.lastParagraphIndex ?? 0);
    if (latest.lastPartId) {
      setActivePartId(latest.lastPartId);
      storage.setStoryActivePart(storyId, latest.lastPartId);
    }
    setActiveChapterIdx(targetChapterIdx);
    setPendingScrollParagraph(targetParaIdx);
    if (targetChapterIdx === safeChapterIdx) {
      scrollToParagraph(targetParaIdx);
    }
  };

  const chapterEntities = useMemo(() => {
    if (!activeChapter) return [];
    const list = getEntitiesForStory(storyId, activeChapter.descriptor.entityIds);
    // Avoid repeating the story's sole title hero in every single chapter list
    // (shown once in the story header banner instead).
    if (storyId === 'ibn-battuta-rihla' || storyId === 'lf-ibn-battuta') {
      return list.filter((e) => e.id !== 'ibn-battuta');
    }
    return list;
  }, [storyId, activeChapter]);

  const handleSubscribe = () => {
    const res = startPremiumSubscriptionPurchase(storyId);
    onToast?.(res.message);
    if (res.success) {
      onPremiumChange?.(true);
    } else if (onOpenSubscription) {
      onOpenSubscription();
    }
  };

  const handleRestore = () => {
    const res = restorePremiumPurchases();
    onToast?.(res.message);
    onPremiumChange?.(storage.hasPremiumMonthly());
  };

  const clearLongPress = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pressOriginRef.current = null;
  }, []);

  const openParagraphMenuAt = useCallback((blockIdx: number, clientX: number, clientY: number) => {
    setParagraphMenu({
      blockIndex: blockIdx,
      x: clientX,
      y: clientY,
    });
  }, []);

  const makeLongPressHandlers = useCallback(
    (blockIdx: number) => ({
      onPointerDown: (e: React.PointerEvent) => {
        if (e.button === 2) return;
        clearLongPress();
        pressOriginRef.current = { x: e.clientX, y: e.clientY };
        const x = e.clientX;
        const y = e.clientY;
        longPressTimerRef.current = window.setTimeout(() => {
          openParagraphMenuAt(blockIdx, x, y);
          longPressTimerRef.current = null;
        }, 480);
      },
      onPointerMove: (e: React.PointerEvent) => {
        if (!pressOriginRef.current || longPressTimerRef.current === null) return;
        const dx = Math.abs(e.clientX - pressOriginRef.current.x);
        const dy = Math.abs(e.clientY - pressOriginRef.current.y);
        if (dx > 10 || dy > 10) {
          clearLongPress();
        }
      },
      onPointerUp: () => clearLongPress(),
      onPointerCancel: () => clearLongPress(),
      onContextMenu: (e: React.MouseEvent) => {
        e.preventDefault();
        clearLongPress();
        openParagraphMenuAt(blockIdx, e.clientX, e.clientY);
      },
    }),
    [clearLongPress, openParagraphMenuAt]
  );

  // Tap middle of reading surface toggles Focus Mode cleanly without interfering with controls or selection
  const handleProseSurfaceTap = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (
      target.closest(
        'button, a, input, select, textarea, [role="button"], [data-testid^="story-note-"]'
      )
    ) {
      return;
    }
    const sel = typeof window !== 'undefined' ? window.getSelection()?.toString().trim() : '';
    if (sel && sel.length > 0) return;

    setFocusMode((prev) => !prev);
  };

  const activeThemeTokens = READER_THEMES[readerSettings.theme];

  if (isLoading) {
    return (
      <Card
        data-testid="structured-story-loading"
        variant="white"
        elevation="card"
        className="p-6 rounded-[22px] space-y-3 text-center mx-4"
      >
        <div
          style={{
            backgroundColor: activeThemeTokens.surface,
            color: activeThemeTokens.accent,
          }}
          className="w-11 h-11 rounded-2xl mx-auto flex items-center justify-center animate-pulse"
        >
          <BookOpen size={20} />
        </div>
        <p style={{ color: activeThemeTokens.textSecondary }} className="text-xs font-bold">
          {t('story.loading')}
        </p>
      </Card>
    );
  }

  if (!storyData || !activeChapter) {
    return null;
  }

  const contentLang: AppLang = effectiveIsArabicFallback ? 'ar' : lang;
  const typography = getStoryReaderTypography(
    contentLang,
    readerSettings.fontSize,
    readerSettings.lineHeight,
    readerSettings.arabicFont
  );
  const isChapterLocked = !activeChapter.descriptor.free && !effectivePremium;
  const firstParagraphIdx = effectiveContent.findIndex((blk) => blk?.type === 'p');
  const chapterMinutes = estimateChapterReadingMinutes(effectiveContent, contentLang);

  const handleCopyActiveChapter = async () => {
    if (isChapterLocked || effectiveIsMissingContent) return;
    const chapterId = activeChapter.descriptor.id;
    let copiedWords = 0;
    const ok = await copyFormattedTextAsync(() => {
      const chapterText = formatStoryBlocksPlainText(effectiveContent);
      copiedWords = countCopyWords(chapterText);
      return formatChapterCopyText({
        chapterIndex: safeChapterIdx,
        title: activePart ? `${activeChapter.title} — ${activePart.label}` : activeChapter.title,
        text: chapterText,
        evidenceLabel: storyData.meta.evidenceLabels?.[0] || 'تراث مروي',
      });
    });

    if (ok) {
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
      setCopiedChapterId(chapterId);
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedChapterId(null);
        copyTimerRef.current = null;
      }, 2000);
      onToast?.(t('article.copiedChapterToast'));
      logAnalyticsEvent('copy_chapter', {
        entry_id: storyId,
        chapter_index: safeChapterIdx,
        words: copiedWords,
      });
    } else {
      onToast?.(t('article.copyErrorToast'));
    }
  };

  const handleCopyBlockWithSource = async (blockIdx: number) => {
    const block = effectiveContent[blockIdx];
    const plain = getBlockPlainCopyText(block);
    if (!plain) return;
    const sourceLine = `${storyTitle} — ${activeChapter.title}`;
    const payload = `${plain}\n\n— ${sourceLine}`;
    const ok = await copyTextSafely(payload);
    if (ok) {
      onToast?.(t('readerMenu.copiedWithSourceToast'));
    } else {
      onToast?.(t('common.copyError'));
    }
  };

  const handleShareBlock = async (blockIdx: number) => {
    const block = effectiveContent[blockIdx];
    const plain = getBlockPlainCopyText(block);
    if (!plain) return;
    const sourceLine = `${storyTitle} — ${activeChapter.title}`;
    const shareText = `${plain}\n\n— ${sourceLine}`;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: sourceLine,
          text: shareText,
        });
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
      }
    }
    const ok = await copyTextSafely(shareText);
    onToast?.(ok ? t('readerMenu.copiedWithSourceToast') : t('common.copyError'));
  };

  const handleListenFromBlock = (blockIdx: number) => {
    persistChapterAndParagraph(blockIdx);
    if (onStartFromBlock) {
      onStartFromBlock(blockIdx);
      return;
    }
    const qIndex = speechQueue.blockToQueueIndex[blockIdx];
    if (typeof qIndex === 'number') {
      onPlaySpeechQueue(
        speechQueue.items,
        qIndex,
        effectiveSpeechLang,
        handleChapterCompletePlayback
      );
    } else {
      onToast?.(t('story.paragraphSaved'));
    }
  };

  const hasResumeCard = Boolean(
    resumeState &&
      (resumeState.lastChapterIndex > 0 || (resumeState.lastParagraphIndex ?? 0) > 0)
  );
  const expandedRelated = expandedEntityId ? getRelatedEntitiesAcrossCultures(expandedEntityId) : [];
  const noticeText = storyData.meta.notice?.[lang] || storyData.meta.notice?.ar;
  const chapterProgressMap = storage.getLongFormChapterProgressMap();

  return (
    <section
      data-testid="structured-story-reader"
      data-reader-theme={readerSettings.theme}
      data-focus-mode={focusMode ? 'true' : 'false'}
      aria-label={t('story.chapterList')}
      style={{
        backgroundColor: activeThemeTokens.bg,
        color: activeThemeTokens.textPrimary,
      }}
      className="story-reader-surface rounded-[24px] sm:rounded-[28px] overflow-x-clip transition-colors"
    >
      {/* Top Thin Chapter Progress Bar (always visible, unobtrusive in focus mode) */}
      <div
        role="progressbar"
        aria-label={t('readerProgress.barAria')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={chapterPercent}
        data-testid="story-chapter-progress-bar"
        style={{ backgroundColor: activeThemeTokens.borderSubtle }}
        className="sticky top-0 z-30 h-[3px] w-full overflow-hidden"
      >
        <div
          data-testid="story-chapter-progress-fill"
          style={{
            width: `${chapterPercent}%`,
            backgroundColor: activeThemeTokens.accent,
          }}
          className="h-full transition-[width] duration-150 ease-out"
        />
      </div>

      {/* Top Reader Controls Chrome (toggled smoothly by Focus Mode) */}
      {!focusMode && (
        <div
          data-testid="story-reader-top-bar"
          dir={dir}
          style={{
            backgroundColor: activeThemeTokens.chromeBg,
            borderColor: activeThemeTokens.borderSubtle,
          }}
          className="story-reader-chrome sticky top-[3px] z-20 backdrop-blur-md border-b px-3 sm:px-5 py-2 flex items-center justify-between gap-2"
        >
          {/* Start: optional pinned hero portrait + % of chapter + chapter fraction */}
          <div className="flex items-center gap-2.5 min-w-0">
            {storyData.meta.display?.showHeroInReader && storyData.meta.display?.heroPortrait && (
              <HeroPortraitBadge
                variant="pinned"
                heroPortraitId={storyData.meta.display.heroPortrait}
                label={storyTitle}
                placeholderText="صورة يعرب قريباً"
              />
            )}
            <div className="flex flex-col min-w-0 leading-tight">
              <span
                data-testid="story-chapter-percent-label"
                style={{ color: activeThemeTokens.accent }}
                className="text-xs font-semibold tabular-nums truncate"
              >
                {t('readerProgress.percentOfChapter', { percent: chapterPercent })}
              </span>
              <span
                style={{ color: activeThemeTokens.textSecondary }}
                className="text-[11px] font-mono shrink-0"
              >
                {safeChapterIdx + 1}/{chapters.length}
              </span>
            </div>
          </div>

          {/* End: Pin spot button + Chapters Drawer + Prominent Aa Settings Button */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="story-pin-reading-spot-btn"
              onClick={() => {
                persistChapterAndParagraph(Math.max(0, savedParagraphIdx));
                onToast?.(t('story.paragraphSaved') || 'تم تثبيت موضع القراءة');
              }}
              aria-label="ثبّت موضع القراءة"
              title="ثبّت موضع القراءة"
              style={{
                backgroundColor: activeThemeTokens.surface,
                borderColor: activeThemeTokens.border,
                color: activeThemeTokens.accent,
              }}
              className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-90"
            >
              <Bookmark size={15} />
              <span className="hidden sm:inline">ثبّت موضع القراءة</span>
            </button>

            <button
              type="button"
              data-testid="story-chapters-drawer-btn"
              onClick={() => setIsChaptersOpen(true)}
              aria-label={t('story.chapterList')}
              style={{
                backgroundColor: activeThemeTokens.surface,
                borderColor: activeThemeTokens.border,
                color: activeThemeTokens.textPrimary,
              }}
              className="min-h-[44px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90"
            >
              <List size={15} />
              <span className="hidden min-[380px]:inline">{t('story.chapterList')}</span>
            </button>

            <button
              type="button"
              data-testid="reader-settings-trigger"
              onClick={() => setIsSettingsOpen(true)}
              aria-label={t('readerSettings.title')}
              title={t('readerSettings.title')}
              style={{
                backgroundColor: activeThemeTokens.surface,
                borderColor: activeThemeTokens.border,
                color: activeThemeTokens.accent,
              }}
              className="min-w-[44px] min-h-[44px] px-3 rounded-xl border font-serif text-sm font-bold inline-flex items-center justify-center cursor-pointer hover:opacity-90"
            >
              Aa
            </button>
          </div>
        </div>
      )}

      {/* Calm Reading Body Column (max 38em centered, 18px mobile side padding) */}
      <div ref={chapterContainerRef} className="story-reader-measure py-5 space-y-5">
        {/* Story-Level Notice Banner (persistent & non-dismissible when noticePersistent is true) */}
        {noticeText && !focusMode && (
          storyData.meta.noticePersistent ? (
            <div
              data-testid="story-notice-box"
              data-persistent="true"
              role="note"
              dir={dir}
              style={{
                backgroundColor: '#E8F1FB',
                borderColor: '#4A90D9',
                color: '#0E5C4D',
              }}
              className="rounded-2xl border px-4 py-3 flex items-start gap-2.5 text-start"
            >
              <Info
                size={17}
                style={{ color: '#4A90D9' }}
                className="shrink-0 mt-0.5"
              />
              <p
                style={{ color: '#0E5C4D' }}
                className="m-0 text-xs sm:text-[13px] font-medium leading-relaxed"
              >
                {noticeText}
              </p>
            </div>
          ) : !readerSettings.disclaimerCollapsed ? (
            <div
              data-testid="story-notice-box"
              role="note"
              dir={dir}
              style={{
                backgroundColor: activeThemeTokens.noteBg,
                borderColor: activeThemeTokens.noteBorder,
                color: activeThemeTokens.textPrimary,
              }}
              className="rounded-2xl border px-3.5 py-2.5 flex items-start justify-between gap-2.5 text-start"
            >
              <div className="flex items-start gap-2 min-w-0 pt-0.5">
                <Info
                  size={16}
                  style={{ color: activeThemeTokens.accent }}
                  className="shrink-0 mt-0.5"
                />
                <p
                  style={{ color: activeThemeTokens.textSecondary }}
                  className="m-0 text-xs leading-relaxed"
                >
                  {noticeText}
                </p>
              </div>
              <button
                type="button"
                data-testid="story-notice-dismiss"
                onClick={() => updateReaderSettings({ disclaimerCollapsed: true })}
                aria-label={t('story.dismissNotice')}
                style={{ color: activeThemeTokens.accent }}
                className="min-w-[44px] min-h-[44px] -my-1 -me-1 rounded-xl flex items-center justify-center shrink-0 cursor-pointer hover:opacity-80"
              >
                <X size={16} />
              </button>
            </div>
          ) : (
            <div className="flex justify-center">
              <button
                type="button"
                data-testid="story-notice-reopen"
                onClick={() => updateReaderSettings({ disclaimerCollapsed: false })}
                style={{ color: activeThemeTokens.textSecondary }}
                className="min-h-[44px] px-3 text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer hover:underline"
              >
                <Info size={13} />
                <span>{t('readerSettings.showNotice')}</span>
                <ChevronDown size={13} />
              </button>
            </div>
          )
        )}

        {/* Continue Reading Resume Prompt */}
        {!focusMode && hasResumeCard && resumeState && (
          <button
            type="button"
            data-testid="story-continue-reading-btn"
            onClick={handleContinueReading}
            style={{
              backgroundColor: activeThemeTokens.surface,
              borderColor: activeThemeTokens.border,
              color: activeThemeTokens.textPrimary,
            }}
            className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border flex items-center justify-between gap-3 text-start hover:opacity-90 transition-opacity cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <BookmarkCheck
                size={18}
                style={{ color: activeThemeTokens.accent }}
                className="shrink-0"
              />
              <div className="min-w-0">
                <span
                  style={{ color: activeThemeTokens.accent }}
                  className="block text-xs font-bold"
                >
                  {t('story.continueReading')}
                </span>
                <span
                  style={{ color: activeThemeTokens.textSecondary }}
                  className="block text-[11px] truncate"
                >
                  {t('story.continueAtParagraph', {
                    chapter: resumeState.lastChapterTitle || storyTitle,
                    paragraph: (resumeState.lastParagraphIndex ?? 0) + 1,
                  })}
                </span>
              </div>
            </div>
            <ChevronLeft
              size={16}
              style={{ color: activeThemeTokens.accent }}
              className={`shrink-0 ${dir === 'ltr' ? 'rotate-180' : ''}`}
            />
          </button>
        )}

        {/* Arabic Fallback Notice when active part/chapter text is Arabic in EN/ID/TH */}
        {!focusMode && effectiveIsArabicFallback && (
          <div
            data-testid="story-arabic-fallback-note"
            style={{
              backgroundColor: activeThemeTokens.noteBg,
              borderColor: activeThemeTokens.noteBorder,
              color: activeThemeTokens.textSecondary,
            }}
            className="px-4 py-2.5 rounded-2xl border text-xs font-medium flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span
                data-testid="story-not-translated-badge"
                style={{
                  backgroundColor: activeThemeTokens.surface,
                  borderColor: activeThemeTokens.border,
                  color: activeThemeTokens.accent,
                }}
                className="px-2 py-0.5 rounded-full border text-[10px] font-bold shrink-0"
              >
                {t('story.notTranslatedYetBadge')}
              </span>
              <span>{t('story.arabicFallbackNote')}</span>
            </div>
            <Languages size={16} style={{ color: activeThemeTokens.accent }} className="shrink-0" />
          </div>
        )}

        {/* Active Chapter Header: Number, Title, Thin Ornamental Divider, Reading Time */}
        <header
          id={`chapter-${safeChapterIdx}`}
          data-testid={`story-chapter-card-${activeChapter.descriptor.id}`}
          dir={effectiveTextDirection}
          lang={contentLang}
          className="text-center space-y-2.5 pt-2 pb-1 scroll-mt-16"
        >
          <div className="flex items-center justify-center gap-2 flex-wrap">
            <span
              style={{ color: activeThemeTokens.accent }}
              className="text-xs font-semibold tracking-wider uppercase"
            >
              {t('story.chapterProgressLabel', {
                current: safeChapterIdx + 1,
                total: chapters.length,
              })}
            </span>
            {!isFlowMode && (activePart?.type === 'literary' || activePart?.disclaimerAuto) && (
              <span
                data-testid="story-literary-imagination-badge"
                style={{
                  backgroundColor: activeThemeTokens.noteBg,
                  borderColor: activeThemeTokens.noteBorder,
                  color: activeThemeTokens.accent,
                }}
                className="px-2.5 py-0.5 rounded-full border text-[11px] font-bold"
              >
                {lang === 'ar' ? 'تخيّل أدبي' : t('story.literaryImaginationBadge')}
              </span>
            )}
          </div>

          <h2
            style={{
              color: activeThemeTokens.textPrimary,
              fontFamily: typography.headingFontFamily,
            }}
            className="text-2xl sm:text-[28px] font-bold leading-snug"
          >
            {activeChapter.title}
          </h2>

          {/* Thin Ornamental Divider */}
          <div className="flex items-center justify-center gap-3 py-1" aria-hidden="true">
            <span
              style={{ backgroundColor: activeThemeTokens.verseOrnament }}
              className="h-px w-12"
            />
            <span style={{ color: activeThemeTokens.accent }} className="text-xs leading-none">
              ✦
            </span>
            <span
              style={{ backgroundColor: activeThemeTokens.verseOrnament }}
              className="h-px w-12"
            />
          </div>

          {/* Reading Time + Discreet Copy Chapter */}
          <div className="flex items-center justify-center gap-3">
            <span style={{ color: activeThemeTokens.textSecondary }} className="text-xs font-medium">
              {formatReadingTime(chapterMinutes, lang)}
            </span>
            {!isChapterLocked && !effectiveIsMissingContent && (
              <button
                type="button"
                data-testid={`story-copy-chapter-btn-${activeChapter.descriptor.id}`}
                onClick={handleCopyActiveChapter}
                aria-label={t('article.copyChapter')}
                title={t('article.copyChapter')}
                style={{
                  color: activeThemeTokens.accent,
                  borderColor: activeThemeTokens.borderSubtle,
                }}
                className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl border inline-flex items-center justify-center gap-1 text-xs font-medium cursor-pointer hover:opacity-80"
              >
                {copiedChapterId === activeChapter.descriptor.id ? (
                  <Check size={14} />
                ) : (
                  <Copy size={14} />
                )}
                <span>{t('common.copy')}</span>
              </button>
            )}
          </div>
        </header>

        {/* Two-Part Segmented Switcher (الجانب الوجداني | السيرة والأخبار) */}
        {hasTwoParts && (
          <div className="space-y-2.5" dir={dir}>
            <div
              role="tablist"
              aria-label={t('story.partsCount')}
              data-testid="story-part-switcher"
              style={{
                backgroundColor: activeThemeTokens.surface,
                borderColor: activeThemeTokens.border,
              }}
              className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl border"
            >
              {activeChapterParts.map((part) => {
                const isSelected = activePart?.id === part.id;
                return (
                  <button
                    key={part.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    data-testid={`story-part-tab-${part.id}`}
                    onClick={() => handleSelectPart(part.id)}
                    style={{
                      backgroundColor: isSelected ? activeThemeTokens.accentFill : 'transparent',
                      color: isSelected
                        ? activeThemeTokens.accentTextOnFill
                        : activeThemeTokens.textPrimary,
                    }}
                    className="min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <span>
                      {storyData.meta.packId
                        ? part.label
                        : part.id === 'emotional'
                        ? t('story.partEmotional')
                        : part.id === 'sira'
                        ? t('story.partSira')
                        : part.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {(activePart?.id === 'emotional' ||
              activePart?.type === 'literary' ||
              activePart?.disclaimerAuto) &&
              !isChapterLocked &&
              !effectiveIsMissingContent &&
              !dismissedEmotionalBannerChapters[activeChapter.descriptor.id] && (
                <div
                  data-testid="story-emotional-notice"
                  role="note"
                  style={{
                    backgroundColor: activeThemeTokens.noteBg,
                    borderColor: activeThemeTokens.noteBorder,
                    color: activeThemeTokens.textPrimary,
                  }}
                  className="rounded-2xl border px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-start"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <Sparkles
                      size={15}
                      style={{ color: activeThemeTokens.accent }}
                      className="shrink-0 mt-0.5"
                    />
                    <p
                      style={{ color: activeThemeTokens.textSecondary }}
                      className="m-0 text-xs leading-relaxed"
                    >
                      {activePart?.disclaimerAuto || activePart?.type === 'literary'
                        ? 'هذا الجزء تخيّل أدبي مبني على إشارات في الأخبار، وليس نقلاً تاريخياً.'
                        : t('story.emotionalPartNotice')}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="story-emotional-notice-dismiss"
                    onClick={() =>
                      setDismissedEmotionalBannerChapters((prev) => ({
                        ...prev,
                        [activeChapter.descriptor.id]: true,
                      }))
                    }
                    style={{
                      backgroundColor: activeThemeTokens.surface,
                      borderColor: activeThemeTokens.border,
                      color: activeThemeTokens.accent,
                    }}
                    className="shrink-0 min-h-[36px] px-2.5 py-1 rounded-xl border text-[11px] font-bold cursor-pointer hover:opacity-85"
                  >
                    {t('story.emotionalPartNoticeDismiss')}
                  </button>
                </div>
              )}
          </div>
        )}

        {/* Flow Mode Filter Chip Row (الكل | الأخبار | الخلفية | الأدبي) */}
        {isFlowMode && !focusMode && (
          <div
            data-testid="story-part-filter-row"
            dir={dir}
            className="flex items-center justify-center gap-1.5 flex-wrap pt-1"
            role="tablist"
            aria-label="تصفية أجزاء الفصل"
          >
            {(
              [
                { id: 'all', label: 'الكل' },
                { id: 'reports', label: 'الأخبار' },
                { id: 'context', label: 'الخلفية' },
                { id: 'literary', label: 'الأدبي' },
              ] as const
            ).map((chip) => {
              const selected = partFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  data-testid={`story-filter-chip-${chip.id}`}
                  onClick={() => handleSelectPartFilter(chip.id)}
                  style={{
                    backgroundColor: selected
                      ? activeThemeTokens.accentFill
                      : activeThemeTokens.surface,
                    borderColor: selected
                      ? activeThemeTokens.accent
                      : activeThemeTokens.borderSubtle,
                    color: selected
                      ? activeThemeTokens.accentTextOnFill
                      : activeThemeTokens.textPrimary,
                  }}
                  className="min-h-[34px] px-3.5 py-1 rounded-full border text-xs font-bold cursor-pointer transition-colors hover:opacity-90"
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Standalone Literary Disclaimer Banner when single-part non-flow chapter is literary */}
        {!hasTwoParts &&
          !isFlowMode &&
          (activePart?.type === 'literary' || activePart?.disclaimerAuto) &&
          !isChapterLocked &&
          !effectiveIsMissingContent &&
          !dismissedEmotionalBannerChapters[activeChapter.descriptor.id] && (
            <div
              data-testid="story-emotional-notice"
              role="note"
              style={{
                backgroundColor: activeThemeTokens.noteBg,
                borderColor: activeThemeTokens.noteBorder,
                color: activeThemeTokens.textPrimary,
              }}
              className="rounded-2xl border px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-start"
            >
              <div className="flex items-start gap-2 min-w-0">
                <Sparkles
                  size={15}
                  style={{ color: activeThemeTokens.accent }}
                  className="shrink-0 mt-0.5"
                />
                <p
                  style={{ color: activeThemeTokens.textSecondary }}
                  className="m-0 text-xs leading-relaxed"
                >
                  هذا الجزء تخيّل أدبي مبني على إشارات في الأخبار، وليس نقلاً تاريخياً.
                </p>
              </div>
              <button
                type="button"
                data-testid="story-emotional-notice-dismiss"
                onClick={() =>
                  setDismissedEmotionalBannerChapters((prev) => ({
                    ...prev,
                    [activeChapter.descriptor.id]: true,
                  }))
                }
                style={{
                  backgroundColor: activeThemeTokens.surface,
                  borderColor: activeThemeTokens.border,
                  color: activeThemeTokens.accent,
                }}
                className="shrink-0 min-h-[36px] px-2.5 py-1 rounded-xl border text-[11px] font-bold cursor-pointer hover:opacity-85"
              >
                {t('story.emotionalPartNoticeDismiss')}
              </button>
            </div>
          )}

        {/* Mini Audio Player Slot (hidden in Focus Mode so screen stays pure prose) */}
        {!focusMode && !isChapterLocked && !effectiveIsMissingContent && chapterPlayerBar && (
          <div data-testid="story-chapter-player-slot">{chapterPlayerBar}</div>
        )}

        {/* Top Chapter Illustrations */}
        {!isChapterLocked &&
          activeChapterIllustrations.top.map((ill: StoryChapterIllustration, illIdx: number) => {
            const captionText =
              ill.caption?.[lang] || ill.caption?.ar || ill.caption?.en || activeChapter.title;
            const isLandscape = ill.aspect === '16:9';
            return (
              <figure
                key={`${activeChapter.descriptor.id}-top-${illIdx}`}
                data-testid={
                  illIdx === 0
                    ? `story-chapter-illustration-${activeChapter.descriptor.id}`
                    : `story-chapter-illustration-${activeChapter.descriptor.id}-${illIdx}`
                }
                className={`${isLandscape ? 'w-full' : 'w-full max-w-sm'} mx-auto space-y-1.5`}
              >
                <div
                  style={{
                    borderColor: activeThemeTokens.borderSubtle,
                    backgroundColor: activeThemeTokens.surface,
                  }}
                  className={`${
                    isLandscape ? 'aspect-[16/9]' : 'aspect-[3/4]'
                  } w-full rounded-2xl overflow-hidden border`}
                >
                  <EntityMedia
                    src={ill.src}
                    alt={captionText}
                    entityId={`${storyId}-${activeChapter.descriptor.id}-${illIdx}`}
                    entityType="place"
                    className="w-full h-full object-cover"
                    loading="eager"
                    viewerCaption={captionText}
                    galleryItems={dedupeGalleryItems([
                      ...storyGalleryItems,
                      ...activeChapterIllustrations.all.map((item, gIdx) => ({
                        id: `${storyId}-${activeChapter.descriptor.id}-${gIdx}`,
                        src: item.src,
                        caption:
                          item.caption?.[lang] ||
                          item.caption?.ar ||
                          item.caption?.en ||
                          activeChapter.title,
                      })),
                    ])}
                  />
                </div>
                {captionText && captionText !== activeChapter.title && (
                  <figcaption
                    style={{ color: activeThemeTokens.textSecondary }}
                    className="text-center text-xs"
                  >
                    {captionText}
                  </figcaption>
                )}
              </figure>
            );
          })}

        {/* Chapter Body / Locked Gate / Missing Note */}
        {isChapterLocked ? (
          <div
            data-testid="story-locked-chapter-gate"
            style={{
              backgroundColor: activeThemeTokens.surface,
              borderColor: activeThemeTokens.border,
              color: activeThemeTokens.textPrimary,
            }}
            className="p-5 rounded-2xl border space-y-3 text-start"
          >
            <div className="flex items-center gap-2">
              <Lock size={18} style={{ color: activeThemeTokens.accent }} />
              <span style={{ color: activeThemeTokens.accent }} className="text-sm font-bold">
                {t('story.lockedChapterTitle')}
              </span>
            </div>

            <ul className="space-y-1.5">
              {SUBSCRIPTION_BENEFITS.map((benefit, bIdx) => (
                <li key={benefit} className="flex items-center gap-2 text-xs font-medium">
                  <CheckCircle2
                    size={15}
                    style={{ color: activeThemeTokens.accent }}
                    className="shrink-0"
                  />
                  <span>
                    {bIdx === 0
                      ? t('longForm.benefit1', { defaultValue: benefit })
                      : t('longForm.benefit2', { defaultValue: benefit })}
                  </span>
                </li>
              ))}
            </ul>

            <p style={{ color: activeThemeTokens.textSecondary }} className="text-xs font-mono font-bold">
              {subDetails.price} / {subDetails.period}
            </p>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                data-testid="story-locked-subscribe-btn"
                onClick={handleSubscribe}
                style={{
                  backgroundColor: activeThemeTokens.accentFill,
                  color: activeThemeTokens.accentTextOnFill,
                }}
                className="px-4 py-2.5 rounded-xl text-xs font-bold hover:opacity-90 cursor-pointer min-h-[44px]"
              >
                {t('longForm.subscribeNow')}
              </button>
              <button
                type="button"
                data-testid="story-locked-restore-btn"
                onClick={handleRestore}
                style={{
                  backgroundColor: activeThemeTokens.card,
                  borderColor: activeThemeTokens.border,
                  color: activeThemeTokens.textPrimary,
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border text-xs font-bold hover:opacity-90 cursor-pointer min-h-[44px]"
              >
                <RotateCcw size={14} />
                <span>{t('longForm.restorePurchases')}</span>
              </button>
            </div>
          </div>
        ) : isFlowMode && isLoadingV2Chapter ? (
          <div
            data-testid="story-v2-chapter-loading"
            style={{
              backgroundColor: activeThemeTokens.surface,
              borderColor: activeThemeTokens.borderSubtle,
              color: activeThemeTokens.textSecondary,
            }}
            className="p-8 rounded-2xl border text-center space-y-2.5"
          >
            <BookOpen size={22} className="mx-auto animate-pulse" style={{ color: activeThemeTokens.accent }} />
            <p className="m-0 text-xs font-bold">{t('story.loading') || 'جارٍ تحميل الفصل…'}</p>
          </div>
        ) : effectiveIsMissingContent ? (
          <div
            data-testid="story-missing-chapter-note"
            style={{
              backgroundColor: activeThemeTokens.surface,
              borderColor: activeThemeTokens.borderSubtle,
              color: activeThemeTokens.textSecondary,
            }}
            className="p-5 rounded-2xl border text-center space-y-2 text-sm"
          >
            {lang !== 'ar' && (
              <div>
                <span
                  data-testid="story-not-translated-badge"
                  style={{
                    backgroundColor: activeThemeTokens.noteBg,
                    borderColor: activeThemeTokens.noteBorder,
                    color: activeThemeTokens.accent,
                  }}
                  className="inline-block px-2.5 py-0.5 rounded-full border text-[11px] font-bold"
                >
                  {t('story.notTranslatedYetBadge')}
                </span>
              </div>
            )}
            <p className="m-0">{t('story.missingChapterNote')}</p>
          </div>
        ) : isFlowMode ? (
          <div
            ref={proseSurfaceRef}
            data-testid="story-prose-surface"
            data-flow-mode="true"
            dir={effectiveTextDirection}
            lang={contentLang}
            onClick={handleProseSurfaceTap}
            style={
              {
                '--story-font-family': typography.fontFamily,
                '--story-font-size': `${typography.fontSizePx}px`,
                '--story-line-height': String(typography.lineHeight),
              } as React.CSSProperties
            }
            className="story-reader-prose max-w-[680px] mx-auto pt-1 cursor-text space-y-1"
          >
            {flowSequence.length === 0 ? (
              <p
                style={{ color: activeThemeTokens.textSecondary }}
                className="text-center text-xs py-8"
              >
                لا توجد مقاطع من هذا النوع في هذا الفصل.
              </p>
            ) : (
              flowSequence.map(({ part, blocks, blockOffset }, segIdx) => {
                const ribbonClass =
                  part.type === 'reports'
                    ? 'flow-part-ribbon flow-part-ribbon-reports'
                    : part.type === 'context'
                    ? 'flow-part-ribbon flow-part-ribbon-context'
                    : 'flow-part-ribbon flow-part-ribbon-literary';
                const partTypeBadge =
                  part.type === 'reports'
                    ? 'الأخبار والأنساب'
                    : part.type === 'context'
                    ? 'خلفية تاريخية'
                    : 'تخيّل أدبي';
                const disclaimerLine =
                  part.disclaimerAuto && part.type === 'literary'
                    ? PACK_LITERARY_BANNER_AR
                    : part.disclaimerAuto && part.type === 'context'
                    ? PACK_CONTEXT_BANNER_AR
                    : '';
                const firstPInPart = blocks.findIndex((b) => b?.type === 'p');

                return (
                  <section
                    key={`${activeChapter.descriptor.id}-flow-part-${part.id}-${segIdx}`}
                    data-testid={`flow-part-${part.id}`}
                    data-part-type={part.type}
                    className={segIdx > 0 ? 'pt-4' : 'pt-1'}
                  >
                    <div className={ribbonClass}>
                      <span className="font-bold">{part.label}</span>
                      <span className="opacity-75 text-[11px]">{partTypeBadge}</span>
                    </div>
                    {disclaimerLine && (
                      <p className="flow-part-disclaimer m-0">{disclaimerLine}</p>
                    )}

                    <div>
                      {blocks.map((block, localIdx) => {
                        const globalBlockIdx = blockOffset + localIdx;
                        return (
                          <StoryBlockRenderer
                            key={`${activeChapter.descriptor.id}-${part.id}-${localIdx}`}
                            block={block}
                            blockIndex={globalBlockIdx}
                            isFirstParagraph={localIdx === firstPInPart}
                            textDir={part.textDirection || effectiveTextDirection}
                            typography={typography}
                            themeTokens={activeThemeTokens}
                            isActiveTts={activeTtsBlockIndex === globalBlockIdx}
                            isSavedSpot={false}
                            inline={false}
                            blockRef={(el) => {
                              blockRefs.current[globalBlockIdx] = el;
                            }}
                            longPressHandlers={
                              block.type === 'p' ||
                              block.type === 'verse' ||
                              block.type === 'note' ||
                              block.type === 'wisdom'
                                ? makeLongPressHandlers(globalBlockIdx)
                                : undefined
                            }
                            onQuickSaveSpot={(idx) => {
                              persistChapterAndParagraph(idx);
                              onToast?.(t('story.paragraphSaved'));
                            }}
                            labels={{
                              noteToggle: t('readerSettings.noteToggle'),
                              quranLabel: t('story.quranVerseLabel'),
                              quranAudioSkipped: t('story.quranAudioSkipped'),
                              quranTranslationNotIncluded: t('story.quranTranslationNotIncluded'),
                              verseLabel: t('story.verseLabel'),
                              showOriginalArabicVerse: t('story.showOriginalArabicVerse'),
                              hideOriginalArabicVerse: t('story.hideOriginalArabicVerse'),
                              savedSpot: t('story.saveReadingSpot'),
                            }}
                          />
                        );
                      })}
                    </div>
                  </section>
                );
              })
            )}
          </div>
        ) : (
          <div
            ref={proseSurfaceRef}
            data-testid="story-prose-surface"
            dir={effectiveTextDirection}
            lang={contentLang}
            onClick={handleProseSurfaceTap}
            style={
              {
                '--story-font-family': typography.fontFamily,
                '--story-font-size': `${typography.fontSizePx}px`,
                '--story-line-height': String(typography.lineHeight),
              } as React.CSSProperties
            }
            className="story-reader-prose pt-1 cursor-text"
          >
            {groupProseRuns(
              effectiveContent,
              (blk) => blk.type === 'p',
              (_blk, idx) => (activeChapterIllustrations.byAfterBlock.get(idx)?.length ?? 0) > 0
            ).map((group, groupIdx) => {
              const renderIllustrationsAfter = (afterBlockIdx: number) => {
                const afterBlockIllustrations =
                  activeChapterIllustrations.byAfterBlock.get(afterBlockIdx) ?? [];
                return afterBlockIllustrations.map((ill, illIdx) => {
                  const captionText =
                    ill.caption?.[lang] ||
                    ill.caption?.ar ||
                    ill.caption?.en ||
                    activeChapter.title;
                  const isLandscape = ill.aspect === '16:9';
                  return (
                    <figure
                      key={`${activeChapter.descriptor.id}-after-${afterBlockIdx}-${illIdx}`}
                      data-testid={`story-chapter-inline-illustration-${activeChapter.descriptor.id}-${afterBlockIdx}-${illIdx}`}
                      className={`${isLandscape ? 'w-full' : 'w-full max-w-sm'} mx-auto my-5 space-y-1.5`}
                    >
                      <div
                        style={{
                          borderColor: activeThemeTokens.borderSubtle,
                          backgroundColor: activeThemeTokens.surface,
                        }}
                        className={`${
                          isLandscape ? 'aspect-[16/9]' : 'aspect-[3/4]'
                        } w-full rounded-2xl overflow-hidden border`}
                      >
                        <EntityMedia
                          src={ill.src}
                          alt={captionText}
                          entityId={`${storyId}-${activeChapter.descriptor.id}-b${afterBlockIdx}-${illIdx}`}
                          entityType="place"
                          className="w-full h-full object-cover"
                          loading="lazy"
                          viewerCaption={captionText}
                          galleryItems={dedupeGalleryItems([
                            ...storyGalleryItems,
                            ...activeChapterIllustrations.all.map((item, gIdx) => ({
                              id: `${storyId}-${activeChapter.descriptor.id}-${gIdx}`,
                              src: item.src,
                              caption:
                                item.caption?.[lang] ||
                                item.caption?.ar ||
                                item.caption?.en ||
                                activeChapter.title,
                            })),
                          ])}
                        />
                      </div>
                      {captionText && (
                        <figcaption
                          style={{ color: activeThemeTokens.textSecondary }}
                          className="text-center text-xs"
                        >
                          {captionText}
                        </figcaption>
                      )}
                    </figure>
                  );
                });
              };

              if (group.kind === 'prose') {
                const lastIdx = group.items[group.items.length - 1].index;
                const firstIdx = group.items[0].index;
                const isFirstRun = firstIdx === firstParagraphIdx;
                return (
                  <React.Fragment key={`${activePart?.id ?? 'ch'}-prose-${groupIdx}`}>
                    <p
                      dir={effectiveTextDirection}
                      lang={typography.contentLang}
                      style={{
                        color: activeThemeTokens.textPrimary,
                        fontFamily: typography.fontFamily,
                      }}
                      className={`prose-flow${isFirstRun ? ' prose-flow-first' : ''}`}
                    >
                      {group.items.map(({ item: block, index: blockIdx }, segIdx) => (
                        <React.Fragment key={`${activePart?.id ?? 'ch'}-blk-${blockIdx}`}>
                          {segIdx > 0 && ' '}
                          <StoryBlockRenderer
                            block={block}
                            blockIndex={blockIdx}
                            isFirstParagraph={blockIdx === firstParagraphIdx}
                            textDir={effectiveTextDirection}
                            typography={typography}
                            themeTokens={activeThemeTokens}
                            isActiveTts={activeTtsBlockIndex === blockIdx}
                            isSavedSpot={false}
                            inline
                            blockRef={(el) => {
                              blockRefs.current[blockIdx] = el;
                            }}
                            longPressHandlers={makeLongPressHandlers(blockIdx)}
                            onQuickSaveSpot={(idx) => {
                              persistChapterAndParagraph(idx);
                              onToast?.(t('story.paragraphSaved'));
                            }}
                            labels={{
                              noteToggle: t('readerSettings.noteToggle'),
                              quranLabel: t('story.quranVerseLabel'),
                              quranAudioSkipped: t('story.quranAudioSkipped'),
                              quranTranslationNotIncluded: t('story.quranTranslationNotIncluded'),
                              verseLabel: t('story.verseLabel'),
                              showOriginalArabicVerse: t('story.showOriginalArabicVerse'),
                              hideOriginalArabicVerse: t('story.hideOriginalArabicVerse'),
                              savedSpot: t('story.saveReadingSpot'),
                            }}
                          />
                        </React.Fragment>
                      ))}
                    </p>
                    {renderIllustrationsAfter(lastIdx)}
                  </React.Fragment>
                );
              }

              const { item: block, index: blockIdx } = group;
              return (
                <React.Fragment key={`${activePart?.id ?? 'ch'}-blk-${blockIdx}`}>
                  <StoryBlockRenderer
                    block={block}
                    blockIndex={blockIdx}
                    isFirstParagraph={blockIdx === firstParagraphIdx}
                    textDir={effectiveTextDirection}
                    typography={typography}
                    themeTokens={activeThemeTokens}
                    isActiveTts={activeTtsBlockIndex === blockIdx}
                    isSavedSpot={false}
                    blockRef={(el) => {
                      blockRefs.current[blockIdx] = el;
                    }}
                    longPressHandlers={
                      block.type === 'p' || block.type === 'verse' || block.type === 'note'
                        ? makeLongPressHandlers(blockIdx)
                        : undefined
                    }
                    onQuickSaveSpot={(idx) => {
                      persistChapterAndParagraph(idx);
                      onToast?.(t('story.paragraphSaved'));
                    }}
                    labels={{
                      noteToggle: t('readerSettings.noteToggle'),
                      quranLabel: t('story.quranVerseLabel'),
                      quranAudioSkipped: t('story.quranAudioSkipped'),
                      quranTranslationNotIncluded: t('story.quranTranslationNotIncluded'),
                      verseLabel: t('story.verseLabel'),
                      showOriginalArabicVerse: t('story.showOriginalArabicVerse'),
                      hideOriginalArabicVerse: t('story.hideOriginalArabicVerse'),
                      savedSpot: t('story.saveReadingSpot'),
                    }}
                  />
                  {renderIllustrationsAfter(blockIdx)}
                </React.Fragment>
              );
            })}
          </div>
        )}

        {/* Focus Mode subtle exit hint bar when chrome is hidden */}
        {focusMode && (
          <div className="pt-2 flex justify-center">
            <button
              type="button"
              data-testid="reader-exit-focus-btn"
              onClick={() => setFocusMode(false)}
              style={{
                backgroundColor: activeThemeTokens.surface,
                borderColor: activeThemeTokens.border,
                color: activeThemeTokens.textSecondary,
              }}
              className="min-h-[44px] px-4 rounded-full border text-xs font-medium cursor-pointer"
            >
              {t('readerSettings.showControls')}
            </button>
          </div>
        )}

        {/* End-of-Chapter Navigation Bar (Previous / Chapter List / Next) */}
        {!focusMode && (
          <nav
            dir={dir}
            aria-label={t('story.chapterList')}
            style={{ borderColor: activeThemeTokens.borderSubtle }}
            className="story-reader-chrome pt-5 border-t flex items-center justify-between gap-2.5"
          >
            <button
              type="button"
              data-testid="story-prev-chapter-btn"
              disabled={safeChapterIdx <= 0}
              onClick={() => handleSelectChapter(safeChapterIdx - 1)}
              style={{
                backgroundColor: activeThemeTokens.surface,
                borderColor: activeThemeTokens.border,
                color: activeThemeTokens.textPrimary,
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-bold cursor-pointer disabled:opacity-40 disabled:cursor-default min-h-[44px]"
            >
              <ChevronRight size={15} className="arrow-prev" />
              <span>{t('story.previousChapter')}</span>
            </button>

            <button
              type="button"
              data-testid="story-end-chapters-btn"
              onClick={() => setIsChaptersOpen(true)}
              aria-label={t('story.chapterList')}
              style={{
                backgroundColor: activeThemeTokens.surface,
                borderColor: activeThemeTokens.border,
                color: activeThemeTokens.accent,
              }}
              className="min-w-[44px] min-h-[44px] px-3 rounded-xl border inline-flex items-center justify-center cursor-pointer"
            >
              <List size={16} />
            </button>

            <button
              type="button"
              data-testid="story-next-chapter-btn"
              disabled={safeChapterIdx >= chapters.length - 1}
              onClick={() => handleSelectChapter(safeChapterIdx + 1)}
              style={{
                backgroundColor: activeThemeTokens.accentFill,
                color: activeThemeTokens.accentTextOnFill,
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-40 disabled:cursor-default min-h-[44px]"
            >
              <span>{t('story.nextChapter')}</span>
              <ChevronLeft size={15} className="arrow-next" />
            </button>
          </nav>
        )}

        {/* Ready Chapter Place Images (linked via chapters[].placeImageIds) */}
        {!focusMode && storyId === YARUB_STORY_ID && (() => {
          void yarubImagesVersion;
          const placeImgs = resolveChapterPlaceImages(
            activeChapter?.descriptor.placeImageIds,
            yarubImages
          );
          if (placeImgs.length === 0) return null;
          const placeGallery: ImageViewerItem[] = placeImgs.map((p) => ({
            id: p.id,
            src: p.dataUrl,
            fullSrc: p.dataUrl,
            caption: p.id,
            alt: p.id,
          }));
          return (
            <div data-testid="story-chapter-place-images" className="space-y-2.5 pt-3">
              <div className="flex items-center justify-between gap-2">
                <h4
                  style={{ color: activeThemeTokens.textPrimary }}
                  className="text-sm font-bold"
                >
                  أماكن الفصل
                </h4>
                <span style={{ color: activeThemeTokens.textSecondary }} className="text-xs font-mono">
                  {placeImgs.length}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {placeImgs.map((placeRec) => (
                  <div
                    key={placeRec.id}
                    className="rounded-2xl overflow-hidden border aspect-[16/9]"
                    style={{
                      borderColor: activeThemeTokens.borderSubtle,
                      backgroundColor: activeThemeTokens.surface,
                    }}
                  >
                    <EntityMedia
                      src={placeRec.dataUrl}
                      alt={placeRec.id}
                      entityId={placeRec.id}
                      entityType="place"
                      loading="lazy"
                      galleryItems={placeGallery}
                    />
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

        {/* Entities in this Chapter */}
        {!focusMode && chapterEntities.length > 0 && (
          <div data-testid="story-chapter-entities" className="space-y-3 pt-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h4
                style={{ color: activeThemeTokens.textPrimary }}
                className="text-base font-bold flex items-center gap-2"
              >
                <Sparkles size={16} style={{ color: activeThemeTokens.accent }} />
                <span>{t('story.chapterEntities')}</span>
              </h4>
              <div className="flex items-center gap-2">
                {storyId === YARUB_STORY_ID && yarubImages.size > 0 && (
                  <button
                    type="button"
                    data-testid="story-download-all-zip"
                    disabled={isExportingZip}
                    onClick={async () => {
                      setIsExportingZip(true);
                      try {
                        const count = await exportYarubImagesAsZip(yarubImages);
                        onToast?.(`تم تنزيل ${count} صورة في ملف ZIP`);
                      } catch {
                        onToast?.('تعذر تجهيز ملف ZIP');
                      } finally {
                        setIsExportingZip(false);
                      }
                    }}
                    style={{
                      borderColor: activeThemeTokens.border,
                      color: activeThemeTokens.accent,
                      backgroundColor: activeThemeTokens.surface,
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer disabled:opacity-45"
                  >
                    <Archive size={13} />
                    <span>Download all as ZIP</span>
                  </button>
                )}
                <span style={{ color: activeThemeTokens.textSecondary }} className="text-xs font-mono">
                  {chapterEntities.length}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {chapterEntities.map((entityItem) => {
                const related = getRelatedEntitiesAcrossCultures(entityItem.id);
                const isExpanded = expandedEntityId === entityItem.id;
                const cultureLabel = entityItem.cultures?.[0]
                  ? getCultureLabel(entityItem.cultures[0], lang)
                  : '';
                const isRestricted =
                  entityItem.prophet === true || entityItem.faceAllowed === false;
                const liveEntityRec =
                  storyId === YARUB_STORY_ID && !isRestricted
                    ? resolveEntityFirstReadyImage(entityItem, yarubImages)
                    : null;
                const resolvedEntityImg = isRestricted
                  ? ''
                  : liveEntityRec?.dataUrl || entityItem.image;

                const chapterGalleryItems = dedupeGalleryItems([
                  ...storyGalleryItems,
                  ...chapterEntities.map((e) => {
                    const eRestricted = e.prophet === true || e.faceAllowed === false;
                    if (eRestricted) return null;
                    const eLive =
                      storyId === YARUB_STORY_ID
                        ? resolveEntityFirstReadyImage(e, yarubImages)
                        : null;
                    const eSrc = eLive?.dataUrl || e.image;
                    return eSrc
                      ? { id: eLive?.id || e.id, src: eSrc, fullSrc: eSrc, caption: getEntityDisplayName(e, lang) }
                      : null;
                  }),
                  ...expandedRelated.map((r) =>
                    r.image
                      ? { id: r.id, src: r.image, caption: getEntityDisplayName(r, lang) }
                      : null
                  ),
                ]);

                const activateEntityCard = () => {
                  if (related.length > 0) {
                    setExpandedEntityId(isExpanded ? null : entityItem.id);
                  }
                  onEntityClick?.(entityItem);
                };

                const entityNote = entityItem.note?.[lang] || entityItem.note?.ar;

                return (
                  <div
                    key={entityItem.id}
                    role="button"
                    tabIndex={0}
                    data-testid={`chapter-entity-card-${entityItem.id}`}
                    onClick={activateEntityCard}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        activateEntityCard();
                      }
                    }}
                    style={{
                      backgroundColor: activeThemeTokens.card,
                      borderColor: isExpanded
                        ? activeThemeTokens.accent
                        : activeThemeTokens.borderSubtle,
                    }}
                    className="flex items-start gap-3 p-3 rounded-2xl border hover:opacity-90 transition-opacity cursor-pointer text-start min-h-[84px]"
                  >
                    <div
                      style={{
                        backgroundColor: activeThemeTokens.surface,
                        borderColor: activeThemeTokens.borderSubtle,
                      }}
                      className="w-14 aspect-[4/5] rounded-xl overflow-hidden shrink-0 border"
                    >
                      <EntityMedia
                        src={resolvedEntityImg}
                        alt={getEntityDisplayName(entityItem, lang)}
                        entityId={liveEntityRec?.id || entityItem.id}
                        entityType={entityItem.type}
                        className="w-full h-full block object-cover object-top"
                        compact
                        loading="lazy"
                        galleryItems={isRestricted ? [] : chapterGalleryItems}
                      />
                    </div>
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          style={{ color: activeThemeTokens.textPrimary }}
                          className="text-sm font-bold truncate"
                        >
                          {getEntityDisplayName(entityItem, lang)}
                        </span>
                        <span
                          style={{ color: activeThemeTokens.textSecondary }}
                          className="text-[11px] font-medium"
                        >
                          • {t(`entityTypes.${entityItem.type}`) || entityItem.type}
                        </span>
                        {entityItem.fictional && (
                          <span
                            data-testid={`entity-fictional-tag-${entityItem.id}`}
                            style={{
                              color: '#9f7222',
                              backgroundColor: 'rgba(201, 164, 90, 0.14)',
                            }}
                            className="text-[10px] font-bold px-1.5 py-0.5 rounded"
                          >
                            شخصية متخيَّلة
                          </span>
                        )}
                      </div>
                      {cultureLabel && (
                        <p
                          style={{ color: activeThemeTokens.textSecondary }}
                          className="text-[11px] truncate"
                        >
                          {cultureLabel}
                        </p>
                      )}
                      {entityNote && (
                        <p
                          data-testid={`chapter-entity-note-${entityItem.id}`}
                          style={{ color: activeThemeTokens.textPrimary }}
                          className="text-xs font-['Cairo',sans-serif] opacity-85 line-clamp-2 leading-relaxed"
                        >
                          {entityNote}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {expandedEntityId && expandedRelated.length > 0 && (
              <div
                data-testid="chapter-entity-related-drawer"
                style={{
                  backgroundColor: activeThemeTokens.surface,
                  borderColor: activeThemeTokens.border,
                }}
                className="p-3.5 rounded-2xl border space-y-2.5"
              >
                <div className="flex items-center gap-1.5">
                  <Compass size={15} style={{ color: activeThemeTokens.accent }} />
                  <span style={{ color: activeThemeTokens.accent }} className="text-xs font-bold">
                    {t('story.relatedAcrossCultures')}
                  </span>
                </div>
                <div className="flex items-center gap-2.5 overflow-x-auto pb-1 no-scrollbar">
                  {expandedRelated.map((rel) => (
                    <div
                      key={rel.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => onEntityClick?.(rel)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onEntityClick?.(rel);
                        }
                      }}
                      style={{
                        backgroundColor: activeThemeTokens.card,
                        borderColor: activeThemeTokens.borderSubtle,
                      }}
                      className="shrink-0 flex items-center gap-2.5 p-2 px-3 rounded-xl border text-start cursor-pointer min-h-[48px]"
                    >
                      <div className="w-10 aspect-[4/5] rounded-lg overflow-hidden shrink-0">
                        <EntityMedia
                          src={rel.image}
                          alt={getEntityDisplayName(rel, lang)}
                          entityId={rel.id}
                          entityType={rel.type}
                          className="w-full h-full block object-cover object-top"
                          compact
                          loading="lazy"
                        />
                      </div>
                      <div className="min-w-0">
                        <span
                          style={{ color: activeThemeTokens.textPrimary }}
                          className="block text-xs font-bold truncate max-w-[130px]"
                        >
                          {getEntityDisplayName(rel, lang)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Long-Press Paragraph Action Sheet (Bookmark, Copy with source, Share, Listen from here) */}
      {paragraphMenu !== null && (
        <div
          data-testid="story-paragraph-menu-backdrop"
          onClick={() => setParagraphMenu(null)}
          className="fixed inset-0 z-50 bg-black/35 flex items-end sm:items-center justify-center p-4"
        >
          <div
            data-testid="story-paragraph-menu"
            dir={dir}
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: activeThemeTokens.bg,
              borderColor: activeThemeTokens.border,
              color: activeThemeTokens.textPrimary,
            }}
            className="w-full max-w-xs rounded-2xl border shadow-2xl p-2.5 space-y-1.5"
          >
            {typeof speechQueue.blockToQueueIndex[paragraphMenu.blockIndex] === 'number' && (
              <button
                type="button"
                data-testid="story-menu-listen-from-here"
                onClick={() => {
                  const idx = paragraphMenu.blockIndex;
                  setParagraphMenu(null);
                  handleListenFromBlock(idx);
                }}
                style={{
                  backgroundColor: activeThemeTokens.accentFill,
                  color: activeThemeTokens.accentTextOnFill,
                }}
                className="w-full px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer min-h-[44px]"
              >
                <Headphones size={15} />
                <span>{t('story.startListeningFromHere')}</span>
              </button>
            )}

            <button
              type="button"
              data-testid="story-menu-save-spot"
              onClick={() => {
                const idx = paragraphMenu.blockIndex;
                setParagraphMenu(null);
                persistChapterAndParagraph(idx);
                onToast?.(t('story.paragraphSaved'));
              }}
              style={{
                backgroundColor: activeThemeTokens.surface,
                color: activeThemeTokens.accent,
              }}
              className="w-full px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer min-h-[44px]"
            >
              <Bookmark size={15} />
              <span>{t('story.saveReadingSpot')}</span>
            </button>

            <button
              type="button"
              data-testid="story-menu-copy-with-source"
              onClick={() => {
                const idx = paragraphMenu.blockIndex;
                setParagraphMenu(null);
                void handleCopyBlockWithSource(idx);
              }}
              style={{
                backgroundColor: activeThemeTokens.surface,
                color: activeThemeTokens.textPrimary,
              }}
              className="w-full px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer min-h-[44px]"
            >
              <Copy size={15} />
              <span>{t('readerMenu.copyWithSource')}</span>
            </button>

            <button
              type="button"
              data-testid="story-menu-share-excerpt"
              onClick={() => {
                const idx = paragraphMenu.blockIndex;
                setParagraphMenu(null);
                void handleShareBlock(idx);
              }}
              style={{
                backgroundColor: activeThemeTokens.surface,
                color: activeThemeTokens.textPrimary,
              }}
              className="w-full px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer min-h-[44px]"
            >
              <Share2 size={15} />
              <span>{t('readerMenu.share')}</span>
            </button>
          </div>
        </div>
      )}

      {/* Chapters List Drawer / Modal */}
      {isChaptersOpen && (
        <div
          data-testid="story-chapters-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={t('story.chapterList')}
          dir={dir}
          onClick={() => setIsChaptersOpen(false)}
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            data-testid="story-chapters-sheet"
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: activeThemeTokens.bg,
              borderColor: activeThemeTokens.border,
              color: activeThemeTokens.textPrimary,
            }}
            className="w-full max-w-md rounded-t-[26px] sm:rounded-[24px] border shadow-2xl p-5 space-y-3 max-h-[82vh] overflow-y-auto text-start"
          >
            <div
              style={{ borderColor: activeThemeTokens.borderSubtle }}
              className="flex items-center justify-between pb-3 border-b"
            >
              <div className="flex items-center gap-2">
                <BookOpen size={18} style={{ color: activeThemeTokens.accent }} />
                <h3 className="text-base font-bold">{t('story.chapterList')}</h3>
              </div>
              <button
                type="button"
                data-testid="story-chapters-sheet-close"
                onClick={() => setIsChaptersOpen(false)}
                aria-label={t('common.close')}
                style={{ color: activeThemeTokens.textSecondary }}
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-2">
              {chapters.map((ch, idx) => {
                const active = idx === safeChapterIdx;
                const isPending = ch.descriptor.status === 'pending';
                const locked = !isPending && !ch.descriptor.free && !effectivePremium;
                const chParts = ch.parts ?? [];
                const chHasTwoParts = !isFlowMode && chParts.length > 1;
                const chPct = chHasTwoParts
                  ? Math.max(
                      0,
                      ...chParts.map(
                        (p) => chapterProgressMap[`${storyId}:${ch.descriptor.id}::${p.id}`] ?? 0
                      )
                    )
                  : chapterProgressMap[`${storyId}:${ch.descriptor.id}${isFlowMode ? '::flow' : ''}`] ?? 0;

                const prevBook = idx > 0 ? chapters[idx - 1].descriptor.book : undefined;
                const showBookHeading =
                  typeof ch.descriptor.book === 'number' && ch.descriptor.book !== prevBook;

                return (
                  <React.Fragment key={ch.descriptor.id}>
                    {showBookHeading && (
                      <div
                        data-testid={`story-book-heading-${ch.descriptor.book}`}
                        style={{
                          color: activeThemeTokens.accent,
                          borderColor: activeThemeTokens.borderSubtle,
                        }}
                        className={`text-xs font-bold pt-2.5 pb-1 border-b ${idx === 0 ? 'pt-0' : ''}`}
                      >
                        {typeof ch.descriptor.bookTitle === 'string'
                          ? ch.descriptor.bookTitle
                          : ch.descriptor.bookTitle?.[lang] ||
                            ch.descriptor.bookTitle?.ar ||
                            `الكتاب ${ch.descriptor.book}`}
                      </div>
                    )}
                    <div
                      style={{
                        backgroundColor: active
                          ? activeThemeTokens.surface
                          : activeThemeTokens.card,
                        borderColor: active
                          ? activeThemeTokens.accent
                          : activeThemeTokens.borderSubtle,
                        opacity: isPending ? 0.65 : 1,
                      }}
                      className="rounded-2xl border p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2.5">
                        <button
                          type="button"
                          disabled={isPending}
                          data-testid={`story-chapter-tab-${ch.descriptor.id}`}
                          onClick={() => {
                            if (!isPending) handleSelectChapter(idx);
                          }}
                          className={`flex-1 min-h-[44px] flex items-center gap-3 text-start min-w-0 ${
                            isPending ? 'cursor-not-allowed' : 'cursor-pointer'
                          }`}
                        >
                          <span
                            style={{
                              color: active
                                ? activeThemeTokens.accent
                                : activeThemeTokens.textSecondary,
                            }}
                            className="text-xs font-mono font-bold shrink-0 w-6"
                          >
                            {idx + 1}
                          </span>
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-bold truncate">{ch.title}</div>
                            <div
                              style={{ color: activeThemeTokens.textSecondary }}
                              className="text-[11px] flex items-center gap-2"
                            >
                              {isPending ? (
                                <span>قريباً</span>
                              ) : locked ? (
                                <span>{t('story.lockedChapterTitle')}</span>
                              ) : chPct > 0 ? (
                                <span>
                                  {t('readerProgress.percentOfChapter', { percent: chPct })}
                                </span>
                              ) : (
                                <span>{t('story.freeBadge')}</span>
                              )}
                            </div>
                          </div>
                        </button>

                        {isPending ? (
                          <span
                            style={{
                              backgroundColor: activeThemeTokens.noteBg,
                              color: activeThemeTokens.textSecondary,
                            }}
                            className="px-2.5 py-1 rounded-full text-[10px] font-bold shrink-0"
                          >
                            قريباً
                          </span>
                        ) : locked ? (
                          <button
                            type="button"
                            data-testid={`story-chapter-unlock-${ch.descriptor.id}`}
                            onClick={handleSubscribe}
                            style={{
                              backgroundColor: activeThemeTokens.accentFill,
                              color: activeThemeTokens.accentTextOnFill,
                            }}
                            className="min-h-[44px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                          >
                            <Lock size={13} />
                            <span>{t('longForm.subscribeNow')}</span>
                          </button>
                        ) : active ? (
                          <Check size={16} style={{ color: activeThemeTokens.accent }} className="shrink-0" />
                        ) : null}
                      </div>

                      {chHasTwoParts && (
                        <div className="ps-9 flex flex-wrap gap-1.5">
                        {chParts.map((part) => {
                          const isPartActive = active && activePart?.id === part.id;
                          const partPct =
                            chapterProgressMap[`${storyId}:${ch.descriptor.id}::${part.id}`] ?? 0;
                          return (
                            <button
                              key={`${ch.descriptor.id}-${part.id}`}
                              type="button"
                              data-testid={`story-drawer-part-${ch.descriptor.id}-${part.id}`}
                              onClick={() => handleSelectChapter(idx, part.id)}
                              style={{
                                backgroundColor: isPartActive
                                  ? activeThemeTokens.accentFill
                                  : activeThemeTokens.noteBg,
                                borderColor: isPartActive
                                  ? activeThemeTokens.accent
                                  : activeThemeTokens.borderSubtle,
                                color: isPartActive
                                  ? activeThemeTokens.accentTextOnFill
                                  : activeThemeTokens.textPrimary,
                              }}
                              className="min-h-[36px] px-2.5 py-1 rounded-xl border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90"
                            >
                              <span>
                                {storyData.meta.packId
                                  ? part.label
                                  : part.id === 'emotional'
                                  ? t('story.partEmotional')
                                  : part.id === 'sira'
                                  ? t('story.partSira')
                                  : part.label}
                              </span>
                              {part.type === 'literary' && !isPartActive && (
                                <span
                                  style={{ color: activeThemeTokens.accent }}
                                  className="text-[10px] font-bold"
                                >
                                  • {t('story.literaryImaginationBadge')}
                                </span>
                              )}
                              {partPct > 0 && (
                                <span className="text-[10px] opacity-80 font-mono">
                                  ({partPct}%)
                                </span>
                              )}
                            </button>
                          );
                        })}
                        </div>
                      )}
                    </div>
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* "Aa" Reading Settings Sheet */}
      <ReaderSettingsSheet
        open={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={readerSettings}
        contentLang={contentLang}
        wakeLockSupported={wakeLockSupported}
        wakeLockActive={wakeLockActive}
        onUpdateSettings={updateReaderSettings}
      />
    </section>
  );
};

export default StructuredStoryReader;
