/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Mustakshif Article / Entry Detail Screen (مستكشف)
 * Full RTL mythological reader screen with classical typography,
 * corner-ornamented hero framing, 3-node historical era slider,
 * sources list, related entities scroll, and text-to-speech (TTS) with play/pause.
 * All colors read strictly from theme tokens.
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { registerReactInstance } from '../utils/cacheRecovery';

registerReactInstance(React);
import {
  ChevronRight,
  Share2,
  Bookmark,
  Volume2,
  Headphones,
  Play,
  Pause,
  BookOpen,
  Check,
  Sparkles,
  MapPin,
  Clock,
  Compass,
  Scroll,
  Copy,
  X,
  Landmark,
  ArrowLeft,
  Info,
  Lock,
  Type,
  Languages,
  CheckCircle2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Eye,
  Moon,
  Sun,
  ImageDown,
} from 'lucide-react';

import { Card } from '../components/primitives/Card';
import { groupProseRuns } from '../utils/proseFlow';
import {
  KNOWN_MYTH_ERAS,
  getEligibleTimelineEras,
  normalizeKnownMythEra,
  shouldShowEvolutionTimeline,
} from '../utils/timelineEligibility';
import { Tag, TagVariant } from '../components/primitives/Tag';
import { IconButton } from '../components/primitives/IconButton';
import { EntityMedia } from '../components/primitives/EntityMedia';
import { PartialPill } from '../components/primitives/LockedMediaBadges';
import { MythEntry, MythEra, isEntryAvailable } from '../data/types';
import { MYTH_ENTRIES, getEntryById } from '../data/seed';
import { canPurchasePremium, getLongFormEntryById } from '../data/longForm';
import { ContentRepo } from '../data/contentRepo';
import { LongFormReaderSection } from '../components/longform/LongFormReaderSection';
import { StructuredStoryReader } from '../components/reader/StructuredStoryReader';
import { HeroPortraitBadge, resolveHeroPortraitSrc } from '../components/reader/HeroPortraitBadge';
import { MythSummaryCardModal } from '../components/reader/MythSummaryCardModal';
import { isModularStoryId, loadModularStory, resolveModularStoryKey, type ResolvedStoryChapter } from '../content/storyLoader';
import type { StoryPartId, StorySpeechQueue } from '../content/storyParser';
import { getDeepStory } from '../data/storyTypes';
import {
  READER_SETTINGS_EVENT,
  storage,
  FontSize,
  ArabicFontId,
  EnglishFontId,
} from '../data/storage';
import { logAnalyticsEvent } from '../lib/firebase';
import {
  SUBSCRIPTION_BENEFITS,
  startPremiumSubscriptionPurchase,
  restorePremiumPurchases,
} from '../services/subscription';
import {
  ARABIC_FONT_OPTIONS,
  ENGLISH_FONT_OPTIONS,
  FONT_SIZE_META,
  FONT_SIZE_ORDER,
  FONT_SETTINGS_EVENT,
  canEnlargeFontSize,
  canShrinkFontSize,
  getBodyTextSizeClass,
  stepFontSize,
} from '../utils/typography';
import { countWords, getEstimatedReadingTime, formatReadingTime } from '../utils/readingTime';
import {
  resolveScrollMetrics,
  calculateReadingProgress,
  computePersistableProgress,
} from '../utils/readingProgress';
import { useTheme } from '../theme/ThemeContext';
import { useSpeechReader, SpeechReaderState } from '../hooks/useSpeechReader';
import { useGeminiAudioReader } from '../hooks/useGeminiAudioReader';
import { SpeechReaderBar } from '../components/reader/SpeechReaderBar';
import type { StorySpeechQueueItem } from '../content/storyParser';
import {
  buildArticleTtsPlan,
  buildChapterTtsPlan,
  type ChapterTtsPlan,
} from '../utils/geminiTtsUtils';
import type { NeuralVoiceGender } from '../content/ttsConfig';
import {
  getCreatureCatalogIdForEntity,
  getEntitiesForStory,
  getEntityById,
  getEntityDisplayName,
  getNavigationTargetForEntity,
  getRelatedEntitiesAcrossCultures,
  type EntityRecord,
} from '../content/entityCatalog';
import { resolveEntityFirstReadyImage, isRecordApproved } from '../utils/yarubImageRules';
import { useYarubImagesSnapshot } from '../utils/yarubImageStore';
import { useFirebase } from '../contexts/FirebaseContext';
import { CONTENT_CATALOG, getCultureLabel, getTagLabel } from '../content/catalog';
import { getCivByRelatedMythId } from '../data/civTypes';
import { MethodologyScreen } from './MethodologyScreen';
import { useI18n } from '../i18n/i18n';
import type { AppLang } from '../i18n';
import { resolveHeroImageUrl } from '../utils/assets';
import { dedupeGalleryItems, type ImageViewerItem } from '../utils/imageViewerUtils';
import { copyTextSafely, copyFormattedTextAsync } from '../utils/clipboard';
import {
  formatStoryCopyText,
  formatChapterCopyText,
  formatStoryBlocksPlainText,
  countCopyWords,
} from '../utils/copyTemplates';
import {
  getLocalizedEntry,
  getLocalizedLongFormEntry,
  getLocalizedCivilization,
  getLocalizedDeepStory,
  localizeEra,
  localizeEvidenceLabel,
} from '../content';
import {
  clearRuntimeDuplicateSectionWarning,
  findDuplicateSectionTitles,
  recordRuntimeDuplicateSectionWarning,
} from '../content/entityValidation';
export interface ArticleScreenProps {
  entryId: string;
  onBack: () => void;
  onSelectRelated: (entry: MythEntry) => void;
  isSaved?: boolean;
  onToggleSave?: (id: string) => void;
  initialChapterIndex?: number;
  initialParagraphIndex?: number;
  initialPartId?: StoryPartId;
  onSelectCivilization?: (civId: string) => void;
  onOpenMethodology?: () => void;
  isPremiumActive?: boolean;
  onPremiumChange?: (active: boolean) => void;
  onOpenSubscription?: () => void;
  onOpenTag?: (tagKey: string) => void;
  onOpenCreature?: (creatureId: string) => void;
}

export type TtsState = SpeechReaderState;

export const ArticleScreen: React.FC<ArticleScreenProps> = ({
  entryId,
  onBack,
  onSelectRelated,
  isSaved = false,
  onToggleSave,
  initialChapterIndex,
  initialParagraphIndex,
  initialPartId,
  onSelectCivilization,
  onOpenMethodology,
  isPremiumActive,
  onPremiumChange,
  onOpenSubscription,
  onOpenTag,
  onOpenCreature,
}) => {
  const { t, lang, dir } = useI18n();
  const { tokens, isDark, toggleTheme } = useTheme();
  const { images: yarubImages } = useYarubImagesSnapshot();
  const { queueProgressSync } = useFirebase();

  const resolveArticleEntityImg = (ent?: EntityRecord | null): string => {
    if (!ent) return '';
    if (ent.prophet === true || ent.faceAllowed === false) return '';
    const live = resolveEntityFirstReadyImage(ent, yarubImages);
    return live?.dataUrl || ent.image || '';
  };

  const [isMethodologyOpen, setIsMethodologyOpen] = useState(false);

  // Resolve raw and localized entry from seed.ts / content by route param id
  const rawEntry = useMemo(() => {
    return entryId ? getEntryById(entryId) : MYTH_ENTRIES[0];
  }, [entryId]);

  const entry = useMemo(() => {
    return rawEntry ? getLocalizedEntry(rawEntry, lang) : undefined;
  }, [rawEntry, lang]);

  const resolvedEntryId = entry?.id ?? '';
  const isModularStory = isModularStoryId(resolvedEntryId);
  const [sensitiveConfirmed, setSensitiveConfirmed] = useState(false);
  const [selectedEntityModal, setSelectedEntityModal] = useState<EntityRecord | null>(null);
  const [isSummaryCardOpen, setIsSummaryCardOpen] = useState(false);
  useEffect(() => {
    setSensitiveConfirmed(false);
    setSelectedEntityModal(null);
    setIsSummaryCardOpen(false);
  }, [resolvedEntryId]);

  // Long-form premium entry data (Chapter 1 free teaser + locked Chapters 2+)
  const longFormEntry = useMemo(() => {
    if (!resolvedEntryId || isModularStory) return undefined;
    const raw = getLongFormEntryById(resolvedEntryId);
    return raw ? getLocalizedLongFormEntry(raw, lang) : undefined;
  }, [resolvedEntryId, isModularStory, lang]);

  // Deep Story content for game developers and story writers
  const deepStory = useMemo(() => {
    if (!resolvedEntryId || isModularStory) return undefined;
    const raw = getDeepStory(resolvedEntryId);
    return getLocalizedDeepStory(raw, resolvedEntryId, lang);
  }, [resolvedEntryId, isModularStory, lang]);

  // Cross-link: check if current myth belongs to any civilization's relatedMyths
  const relatedCivilization = useMemo(() => {
    if (!resolvedEntryId) return undefined;
    const raw = getCivByRelatedMythId(resolvedEntryId);
    return raw ? getLocalizedCivilization(raw, lang) : undefined;
  }, [resolvedEntryId, lang]);

  // Unified Entity Record, Story Entity Links (via entityIds), and Related Across Cultures
  const currentEntity = useMemo(() => {
    return resolvedEntryId ? getEntityById(rawEntry?.entityId ?? resolvedEntryId) : undefined;
  }, [rawEntry?.entityId, resolvedEntryId]);

  const relatedAcrossCultures = useMemo(() => {
    const primaryId = currentEntity?.id ?? resolvedEntryId;
    if (!primaryId) return [];
    return getRelatedEntitiesAcrossCultures(primaryId);
  }, [currentEntity?.id, resolvedEntryId]);

  const handleOpenEntityRecord = (entityItem: EntityRecord) => {
    const target = getNavigationTargetForEntity(entityItem.id);
    const shouldOpenModal =
      !target ||
      (resolvedEntryId === 'city-of-brass' && entityItem.id === 'city-of-brass') ||
      (resolvedEntryId === 'samawal' && entityItem.id === 'al-samawal');
    if (shouldOpenModal) {
      setSelectedEntityModal(entityItem);
      return;
    }
    if (target.kind === 'civilization') {
      onSelectCivilization?.(target.targetId);
      return;
    }
    if (target.kind === 'myth') {
      const myth = getEntryById(target.targetId);
      if (myth) {
        onSelectRelated(myth);
        return;
      }
    }
    if (target.kind === 'creature') {
      onOpenCreature?.(target.targetId);
    }
  };

  const [localHasPremiumMonthly, setLocalHasPremiumMonthly] = useState<boolean>(() =>
    storage.hasPremiumMonthly()
  );
  const [subDetails, setSubDetails] = useState(() => storage.getSubscriptionDetails());
  const effectivePremium = isPremiumActive ?? localHasPremiumMonthly;

  useEffect(() => {
    const syncEntitlement = () => {
      setLocalHasPremiumMonthly(storage.hasPremiumMonthly());
      setSubDetails(storage.getSubscriptionDetails());
    };
    window.addEventListener('mustakshif:entitlement-changed', syncEntitlement);
    return () => window.removeEventListener('mustakshif:entitlement-changed', syncEntitlement);
  }, []);

  // Reading progress state (bar pinned at top of ArticleScreen)
  const [readingProgress, setReadingProgress] = useState(0);
  const [isReaderFocusMode, setIsReaderFocusMode] = useState(false);
  const articleRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setIsReaderFocusMode(false);
  }, [resolvedEntryId, isModularStory]);

  // Active chapter tracking for sticky chapter chips & per-chapter progress
  const [activeChapterIndex, setActiveChapterIndex] = useState(0);
  const chapterChipRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const [deepChapterProgressMap, setDeepChapterProgressMap] = useState<Record<string, number>>(() =>
    storage.getLongFormChapterProgressMap()
  );
  const [deepResumeState, setDeepResumeState] = useState(() =>
    resolvedEntryId ? storage.getLongFormResumeState(resolvedEntryId) : null
  );

  useEffect(() => {
    setDeepChapterProgressMap(storage.getLongFormChapterProgressMap());
    setDeepResumeState(resolvedEntryId ? storage.getLongFormResumeState(resolvedEntryId) : null);
  }, [resolvedEntryId]);

  const isDeepStoryPremiumGate = Boolean(entry?.isPremium || deepStory?.isPremium);
  useEffect(() => {
    if (
      resolvedEntryId &&
      !isModularStory &&
      deepStory?.chapters &&
      deepStory.chapters.length > 1 &&
      isDeepStoryPremiumGate &&
      !effectivePremium
    ) {
      logAnalyticsEvent('paywall_view', { source: `deep_story:${resolvedEntryId}` });
    }
  }, [resolvedEntryId, isModularStory, deepStory?.chapters?.length, isDeepStoryPremiumGate, effectivePremium]);

  // Font size & typeface state (A- / A+ & Arabic/English fonts): persisted & synced across screens
  const [fontSize, setFontSizeState] = useState<FontSize>(() => storage.getFontSize());
  const [arabicFont, setArabicFontState] = useState<ArabicFontId>(() => storage.getArabicFont());
  const [englishFont, setEnglishFontState] = useState<EnglishFontId>(() => storage.getEnglishFont());
  const [isFontPickerOpen, setIsFontPickerOpen] = useState(false);

  useEffect(() => {
    const syncFonts = () => {
      setFontSizeState(storage.getFontSize());
      setArabicFontState(storage.getArabicFont());
      setEnglishFontState(storage.getEnglishFont());
    };
    window.addEventListener(FONT_SETTINGS_EVENT, syncFonts);
    return () => window.removeEventListener(FONT_SETTINGS_EVENT, syncFonts);
  }, []);

  // Quote & story copy state
  const [copiedQuoteIdx, setCopiedQuoteIdx] = useState<number | null>(null);
  const [copiedStory, setCopiedStory] = useState(false);
  const [copiedDeepChapterIdx, setCopiedDeepChapterIdx] = useState<number | null>(null);
  const quoteTimerRef = useRef<number | null>(null);
  const shareTimerRef = useRef<number | null>(null);
  const storyCopyTimerRef = useRef<number | null>(null);
  const deepChapterCopyTimerRef = useRef<number | null>(null);
  const lastSavedScrollRef = useRef<{ entryId: string; progress: number; chapterIdx: number } | null>(null);

  useEffect(() => {
    return () => {
      if (quoteTimerRef.current !== null) clearTimeout(quoteTimerRef.current);
      if (shareTimerRef.current !== null) clearTimeout(shareTimerRef.current);
      if (storyCopyTimerRef.current !== null) clearTimeout(storyCopyTimerRef.current);
      if (deepChapterCopyTimerRef.current !== null) clearTimeout(deepChapterCopyTimerRef.current);
    };
  }, []);

  // Timeline era slider state: only shown when entry has >= 2 distinct recognized eras with notes
  const eras: readonly MythEra[] = KNOWN_MYTH_ERAS;
  const eligibleTimelineEras = useMemo(
    () => getEligibleTimelineEras(entry?.timeline),
    [entry?.timeline]
  );
  const showEvolutionTimeline = useMemo(
    () => shouldShowEvolutionTimeline(entry?.timeline),
    [entry?.timeline]
  );
  const [activeEra, setActiveEra] = useState<MythEra>('جاهلية');
  const activeEraIndex = Math.max(0, eras.indexOf(activeEra));

  // Myth Dual-narrative mode (mythTradition vs mythAnalysis)
  const [mythNarrativeView, setMythNarrativeView] = useState<'tradition' | 'analysis'>(() => {
    return storage.getMythDualNarrativeView();
  });

  const handleSelectMythNarrative = (view: 'tradition' | 'analysis') => {
    setMythNarrativeView(view);
    storage.setMythDualNarrativeView(view);
  };

  const hasMythTradition = Boolean(entry?.mythTradition && entry.mythTradition.trim().length > 0);
  const hasMythAnalysis = Boolean(entry?.mythAnalysis && entry.mythAnalysis.trim().length > 0);
  const showMythDualSection = hasMythTradition || hasMythAnalysis;

  const effectiveMythNarrativeView: 'tradition' | 'analysis' =
    hasMythTradition && hasMythAnalysis
      ? mythNarrativeView
      : hasMythTradition
      ? 'tradition'
      : 'analysis';

  const currentMythNarrativeText =
    effectiveMythNarrativeView === 'tradition'
      ? (entry?.mythTradition ?? '')
      : (entry?.mythAnalysis ?? '');

  const renderDualNarrativeSection = () => {
    if (!showMythDualSection) return null;

    return (
      <section
        data-testid="article-historical-reading"
        aria-label={t('article.historicalReading') || 'القراءة التاريخية'}
        className="space-y-3 pt-1"
      >
        <div className="flex items-center justify-between pb-0.5">
          <div className="flex items-center gap-2">
            <h3
              style={{ color: tokens.textPrimary }}
              className="font-['Aref_Ruqaa',serif] text-xl font-bold flex items-center gap-2"
            >
              <Scroll size={20} style={{ color: tokens.deepAccent }} />
              <span>{t('article.historicalReading') || 'القراءة التاريخية'}</span>
            </h3>
            <button
              type="button"
              onClick={() => {
                if (onOpenMethodology) {
                  onOpenMethodology();
                } else {
                  setIsMethodologyOpen(true);
                }
              }}
              title={t('method.title')}
              aria-label={t('method.title')}
              style={{
                backgroundColor: tokens.surface,
                borderColor: tokens.border,
                color: tokens.textSecondary,
              }}
              className="p-1 rounded-full border hover:text-[#7FD1AE] hover:border-[#7FD1AE] transition-all cursor-pointer inline-flex items-center justify-center min-w-[26px] min-h-[26px]"
            >
              <Info size={14} />
            </button>
          </div>
          {hasMythTradition && hasMythAnalysis && (
            <span
              style={{ color: tokens.textSecondary }}
              className="text-xs font-['Cairo',sans-serif] opacity-80"
            >
              {t('article.twoPerspectives')}
            </span>
          )}
        </div>

        {/* Toggle buttons: "الرواية الشعبية" (mint) / "التحليل التاريخي" (blue) */}
        {hasMythTradition && hasMythAnalysis && (
          <div
            style={{
              backgroundColor: tokens.surface,
              borderColor: tokens.border,
            }}
            className="flex items-center gap-2 p-1 rounded-2xl border"
            role="tablist"
            aria-label={t('article.historicalReading')}
          >
            <button
              type="button"
              role="tab"
              aria-selected={effectiveMythNarrativeView === 'tradition'}
              onClick={() => handleSelectMythNarrative('tradition')}
              style={{
                backgroundColor: effectiveMythNarrativeView === 'tradition'
                  ? (isDark ? 'rgba(127, 209, 174, 0.22)' : tokens.primaryMint)
                  : 'transparent',
                color: effectiveMythNarrativeView === 'tradition'
                  ? (isDark ? '#7FD1AE' : '#0B483B')
                  : tokens.textSecondary,
                borderColor: effectiveMythNarrativeView === 'tradition'
                  ? (isDark ? '#7FD1AE' : '#64C19A')
                  : 'transparent',
              }}
              className={`flex-1 py-2 px-3 rounded-xl text-xs sm:text-sm font-bold border transition-all duration-150 inline-flex items-center justify-center gap-1.5 cursor-pointer font-['Cairo',sans-serif] ${
                effectiveMythNarrativeView === 'tradition' ? 'shadow-xs scale-[1.01]' : 'hover:opacity-80'
              }`}
            >
              <Scroll size={14} />
              <span>{t('method.folk')}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={effectiveMythNarrativeView === 'analysis'}
              onClick={() => handleSelectMythNarrative('analysis')}
              style={{
                backgroundColor: effectiveMythNarrativeView === 'analysis'
                  ? (isDark ? 'rgba(74, 144, 217, 0.24)' : '#DCEBFB')
                  : 'transparent',
                color: effectiveMythNarrativeView === 'analysis'
                  ? (isDark ? '#8ABDF8' : '#1A4D7C')
                  : tokens.textSecondary,
                borderColor: effectiveMythNarrativeView === 'analysis'
                  ? (isDark ? '#4A90D9' : '#85B6EA')
                  : 'transparent',
              }}
              className={`flex-1 py-2 px-3 rounded-xl text-xs sm:text-sm font-bold border transition-all duration-150 inline-flex items-center justify-center gap-1.5 cursor-pointer font-['Cairo',sans-serif] ${
                effectiveMythNarrativeView === 'analysis' ? 'shadow-xs scale-[1.01]' : 'hover:opacity-80'
              }`}
            >
              <BookOpen size={14} />
              <span>{t('method.analysis')}</span>
            </button>
          </div>
        )}

        {/* Selected view text card */}
        <div
          style={{
            backgroundColor: tokens.card,
            borderColor: isDark
              ? (effectiveMythNarrativeView === 'tradition' ? 'rgba(127, 209, 174, 0.35)' : 'rgba(74, 144, 217, 0.35)')
              : (effectiveMythNarrativeView === 'tradition' ? '#C0E9DA' : '#CADFF8'),
          }}
          className="px-4 py-5 rounded-2xl border shadow-xs transition-colors duration-200 space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <span
              style={{
                backgroundColor: effectiveMythNarrativeView === 'tradition'
                  ? (isDark ? 'rgba(127, 209, 174, 0.18)' : '#E8F8F2')
                  : (isDark ? 'rgba(74, 144, 217, 0.18)' : '#EBF3FC'),
                color: effectiveMythNarrativeView === 'tradition'
                  ? (isDark ? '#7FD1AE' : '#0B5344')
                  : (isDark ? '#8ABDF8' : '#184F82'),
                borderColor: effectiveMythNarrativeView === 'tradition'
                  ? (isDark ? 'rgba(127, 209, 174, 0.4)' : '#BDE7D7')
                  : (isDark ? 'rgba(74, 144, 217, 0.4)' : '#C3DAF7'),
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border"
            >
              {effectiveMythNarrativeView === 'tradition' ? (
                <>
                  <Scroll size={12} />
                  <span>{t('method.folk')}</span>
                </>
              ) : (
                <>
                  <BookOpen size={12} />
                  <span>{t('method.analysis')}</span>
                </>
              )}
            </span>

            <span
              style={{ color: tokens.textSecondary }}
              className="text-[11px] font-['Cairo',sans-serif]"
            >
              {effectiveMythNarrativeView === 'tradition'
                ? t('article.folkPerspective')
                : t('article.criticalPerspective')}
            </span>
          </div>

          <p
            style={{ color: tokens.textPrimary }}
            className={`reader-body-text font-['Cairo',sans-serif] ${bodyTextSizeClass} text-start pt-1`}
          >
            {currentMythNarrativeText}
          </p>
        </div>
      </section>
    );
  };

  // Smooth scroll handler for chapter navigation
  const handleScrollToChapter = (idx: number) => {
    setActiveChapterIndex(idx);
    const chList = Array.isArray(deepStory?.chapters) ? deepStory.chapters : [];
    const targetCh = chList[idx];
    const targetLocked =
      Boolean(entry?.isPremium || deepStory?.isPremium) &&
      idx > 0 &&
      targetCh?.isFree !== true &&
      !effectivePremium;
    if (resolvedEntryId && targetCh && !targetLocked) {
      const key = `${resolvedEntryId}:deep-${idx}`;
      const existingPct = deepChapterProgressMap[key] || 0;
      const nextPct = Math.max(existingPct, 25);
      storage.setLongFormChapterProgress(resolvedEntryId, `deep-${idx}`, idx, targetCh.title ?? '', nextPct);
      setDeepChapterProgressMap(storage.getLongFormChapterProgressMap());
      setDeepResumeState(storage.getLongFormResumeState(resolvedEntryId));
      storage.setLastReadChapter({
        mythId: resolvedEntryId,
        mythName: entry?.name ?? '',
        chapterIndex: idx,
        chapterTitle: targetCh.title ?? '',
        progressPercent: nextPct,
      });
    }
    const chipEl = chapterChipRefs.current[idx];
    if (chipEl) {
      chipEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
    const targetEl = document.getElementById(`chapter-${idx}`);
    if (!targetEl) return;

    // Support both scroll inside <main> and window scroll
    const scrollContainer = targetEl.closest('main') || document.documentElement;
    if (scrollContainer && scrollContainer !== document.documentElement) {
      const parentRect = scrollContainer.getBoundingClientRect();
      const elRect = targetEl.getBoundingClientRect();
      // 75px offset accommodates sticky chapter chips bar & padding
      const targetScrollTop = scrollContainer.scrollTop + (elRect.top - parentRect.top) - 75;
      scrollContainer.scrollTo({
        top: Math.max(0, targetScrollTop),
        behavior: 'smooth',
      });
    } else {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // Development-only guard: warn if any section title is rendered more than once on the same story page
  useEffect(() => {
    if (!import.meta.env?.DEV || !resolvedEntryId) return;
    const rafId = window.requestAnimationFrame(() => {
      const container = articleRef.current;
      if (!container) return;
      const headingEls = Array.from(container.querySelectorAll('h2, h3')).filter(
        (el) => !el.closest('[role="dialog"]')
      );
      const titles = headingEls
        .map((el) => el.textContent?.trim() ?? '')
        .filter((text) => text.length > 0);
      const duplicateTitles = findDuplicateSectionTitles(titles);
      if (duplicateTitles.length > 0) {
        console.warn('[Mustakshif Story Section Guard]', {
          entryId: resolvedEntryId,
          lang,
          duplicateTitles,
        });
        recordRuntimeDuplicateSectionWarning({
          entryId: resolvedEntryId,
          lang,
          duplicateTitles,
        });
      } else {
        clearRuntimeDuplicateSectionWarning(resolvedEntryId, lang);
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [
    resolvedEntryId,
    lang,
    sensitiveConfirmed,
    effectivePremium,
    isModularStory,
    showMythDualSection,
    isMethodologyOpen,
  ]);

  // Reset scroll position cleanly when navigating to a different article
  useEffect(() => {
    lastSavedScrollRef.current = null;
    setReadingProgress(0);
    setActiveChapterIndex(0);
    const mainEl = document.querySelector('main');
    if (mainEl && typeof mainEl.scrollTo === 'function') {
      mainEl.scrollTo({ top: 0, behavior: 'auto' });
    }
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [entryId]);

  // Track window or main scroll & layout resizes for reading progress bar & chapter tracking
  useEffect(() => {
    const handleScroll = () => {
      const mainEl = document.querySelector('main');
      const metrics = resolveScrollMetrics({
        mainScrollHeight: mainEl?.scrollHeight ?? 0,
        mainClientHeight: mainEl?.clientHeight ?? 0,
        mainScrollTop: mainEl?.scrollTop ?? 0,
        docScrollHeight: document.documentElement?.scrollHeight ?? 0,
        viewportHeight: window.innerHeight || document.documentElement?.clientHeight || 0,
        windowScrollY: window.scrollY ?? 0,
      });

      const progress = calculateReadingProgress(metrics.scrollTop, metrics.scrollableHeight);
      setReadingProgress(progress);

      if (!entry?.id) return;
      const roundedProgress = computePersistableProgress(progress);

      // Check active chapter if deepStory exists
      let currIdx = 0;
      const chapters = deepStory?.chapters;
      if (chapters && chapters.length > 0) {
        for (let i = 0; i < chapters.length; i++) {
          const el = document.getElementById(`chapter-${i}`);
          if (el) {
            const rect = el.getBoundingClientRect();
            if (rect.top <= 220) {
              currIdx = i;
            }
          }
        }
        setActiveChapterIndex(currIdx);
      }

      const prevSaved = lastSavedScrollRef.current;
      const progressChanged =
        !prevSaved || prevSaved.entryId !== entry.id || prevSaved.progress !== roundedProgress;
      const chapterChanged =
        !prevSaved || prevSaved.entryId !== entry.id || prevSaved.chapterIdx !== currIdx;

      if (roundedProgress > 0 && progressChanged) {
        storage.setMythProgress(entry.id, roundedProgress);
      }

      if (chapters && chapters.length > 0 && (progressChanged || chapterChanged)) {
        storage.markChapterRead(`${entry.id}_${currIdx}`);
        storage.setLastReadChapter({
          mythId: entry.id,
          mythName: entry.name ?? '',
          chapterIndex: currIdx,
          chapterTitle: chapters[currIdx]?.title ?? '',
          progressPercent: roundedProgress,
        });
      } else if (!isModularStory && progressChanged && roundedProgress > 0) {
        storage.setLastReadChapter({
          mythId: entry.id,
          mythName: entry.name ?? '',
          chapterIndex: 0,
          chapterTitle: entry.typeLabel ?? '',
          progressPercent: roundedProgress,
        });
      }

      if (!isModularStory && roundedProgress > 0 && (progressChanged || chapterChanged)) {
        queueProgressSync({
          storyId: entry.id,
          chapterId: String(currIdx),
          scrollPos: Math.max(0, Math.round(metrics.scrollTop)),
          chapterIndex: currIdx,
          chapterTitle: chapters?.[currIdx]?.title ?? entry.typeLabel ?? '',
          progressPercent: roundedProgress,
          updatedAt: new Date().toISOString(),
        });
      }

      lastSavedScrollRef.current = {
        entryId: entry.id,
        progress: roundedProgress,
        chapterIdx: currIdx,
      };
    };

    const mainEl = document.querySelector('main');
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll, { passive: true });
    if (mainEl) {
      mainEl.addEventListener('scroll', handleScroll, { passive: true });
    }

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => handleScroll());
      if (articleRef.current) resizeObserver.observe(articleRef.current);
      if (mainEl) resizeObserver.observe(mainEl);
    }

    handleScroll();
    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
      if (mainEl) {
        mainEl.removeEventListener('scroll', handleScroll);
      }
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
    };
  }, [deepStory, entry, isModularStory, queueProgressSync]);

  // Deep-link to chapter if initialChapterIndex is provided with smooth scrolling
  useEffect(() => {
    if (isModularStory) return;
    if (typeof initialChapterIndex === 'number' && Number.isFinite(initialChapterIndex) && initialChapterIndex >= 0) {
      const chaptersLen = deepStory?.chapters?.length ?? 0;
      const safeIdx = chaptersLen > 0 ? Math.min(initialChapterIndex, chaptersLen - 1) : initialChapterIndex;
      const timer = setTimeout(() => {
        handleScrollToChapter(safeIdx);
      }, 250);
      return () => clearTimeout(timer);
    }
  }, [initialChapterIndex, deepStory?.chapters?.length]);

  // Font size change handler (5 distinct steps: xs -> sm -> md -> lg -> xl)
  const handleFontSizeChange = (direction: 'up' | 'down') => {
    const nextSize = stepFontSize(fontSize, direction);
    setFontSizeState(nextSize);
    storage.setFontSize(nextSize);
  };

  // Font size typography classes applied to body paragraphs, chapters, dual narratives, and quotes
  const bodyTextSizeClass = useMemo(() => {
    return getBodyTextSizeClass(fontSize);
  }, [fontSize]);

  // Copy quote handler: copies text + " — " + source
  const handleCopyQuote = async (quoteText: string, quoteSource: string, idx: number) => {
    const textToCopy = `${quoteText} — ${quoteSource}`;
    const copied = await copyTextSafely(textToCopy);
    if (copied) {
      if (quoteTimerRef.current !== null) clearTimeout(quoteTimerRef.current);
      setCopiedQuoteIdx(idx);
      quoteTimerRef.current = window.setTimeout(() => {
        setCopiedQuoteIdx(null);
        quoteTimerRef.current = null;
      }, 2000);
    } else {
      showToast(t('common.copyError'));
    }
  };

  // Multilingual Web Speech API hook: ar-SA | en-US | id-ID | th-TH
  const {
    speak,
    pause,
    resume,
    stop,
    skipNext,
    skipPrev,
    state: ttsState,
    speed: speechSpeed,
    setSpeed: setSpeechSpeed,
    isSupported,
    currentIndex: ttsCurrentIndex,
    totalItems: ttsTotalItems,
    activeBlockIndex: ttsActiveBlockIndex,
    speechLang,
    sleepTimerMinutes,
    sleepRemainingSeconds,
    setSleepTimer,
  } = useSpeechReader(lang);

  const geminiReader = useGeminiAudioReader(lang);

  const bodyParagraphRefs = useRef<Record<number, HTMLElement | null>>({});
  const lastScrolledBodyParaRef = useRef<number>(-1);
  const [articleParagraphMenu, setArticleParagraphMenu] = useState<{
    blockIndex: number;
  } | null>(null);
  const articleLongPressTimerRef = useRef<number | null>(null);
  const articlePressOriginRef = useRef<{ x: number; y: number } | null>(null);

  const [readNotesInTts, setReadNotesInTts] = useState<boolean>(() =>
    Boolean(storage.getReaderSettings().readNotesInTts)
  );
  const [readVersesInTts, setReadVersesInTts] = useState<boolean>(
    () => storage.getReaderSettings().readVersesInTts !== false
  );

  useEffect(() => {
    const syncReaderTtsPrefs = () => {
      const s = storage.getReaderSettings();
      setReadNotesInTts(Boolean(s.readNotesInTts));
      setReadVersesInTts(s.readVersesInTts !== false);
    };
    window.addEventListener(READER_SETTINGS_EVENT, syncReaderTtsPrefs);
    return () => {
      window.removeEventListener(READER_SETTINGS_EVENT, syncReaderTtsPrefs);
    };
  }, []);

  const [activeModularChapterState, setActiveModularChapterState] = useState<{
    chapter: ResolvedStoryChapter | null;
    speechQueue: StorySpeechQueue;
    langOverride?: AppLang;
    onChapterComplete?: () => void;
    activePart?: {
      id: StoryPartId;
      label: string;
      hasTwoParts: boolean;
      switchPart: (partId: StoryPartId) => void;
    };
  }>({
    chapter: null,
    speechQueue: {
      queue: [],
      items: [],
      queueToBlockIndex: [],
      blockToQueueIndex: {},
      skippedQuranBlockIndices: [],
    },
  });

  const modularSpeechRef = useRef<{
    queue: string[];
    items: StorySpeechQueueItem[];
    blockToQueueIndex: Record<number, number>;
    chapterId?: string;
    langOverride?: AppLang;
    onChapterComplete?: () => void;
    activePart?: {
      id: StoryPartId;
      label: string;
      hasTwoParts: boolean;
      switchPart: (partId: StoryPartId) => void;
    };
  }>({ queue: [], items: [], blockToQueueIndex: {} });

  const handleSyncModularChapter = React.useCallback(
    (
      chapter: ResolvedStoryChapter | null,
      sq: StorySpeechQueue,
      speechLangOverride?: AppLang,
      _chapterIdx?: number,
      onChapterComplete?: () => void,
      activePartState?: {
        id: StoryPartId;
        label: string;
        hasTwoParts: boolean;
        switchPart: (partId: StoryPartId) => void;
      }
    ) => {
      modularSpeechRef.current = {
        queue: sq.queue,
        items: sq.items,
        blockToQueueIndex: sq.blockToQueueIndex,
        chapterId: chapter?.descriptor.id,
        langOverride: speechLangOverride,
        onChapterComplete,
        activePart: activePartState,
      };
      setActiveModularChapterState((prev) => {
        const sameChapter =
          prev.chapter === chapter ||
          (prev.chapter?.descriptor.id === chapter?.descriptor.id &&
            prev.chapter?.content === chapter?.content &&
            prev.chapter?.isMissingContent === chapter?.isMissingContent &&
            prev.chapter?.textDirection === chapter?.textDirection);
        const sameQueue =
          prev.speechQueue === sq ||
          (prev.speechQueue.items.length === 0 && sq.items.length === 0);
        if (
          sameChapter &&
          sameQueue &&
          prev.langOverride === speechLangOverride &&
          prev.onChapterComplete === onChapterComplete &&
          prev.activePart?.id === activePartState?.id &&
          prev.activePart?.label === activePartState?.label &&
          prev.activePart?.hasTwoParts === activePartState?.hasTwoParts
        ) {
          return prev;
        }
        return {
          chapter,
          speechQueue: sq,
          langOverride: speechLangOverride,
          onChapterComplete,
          activePart: activePartState,
        };
      });
    },
    []
  );

  useEffect(() => {
    setActiveModularChapterState({
      chapter: null,
      speechQueue: {
        queue: [],
        items: [],
        queueToBlockIndex: [],
        blockToQueueIndex: {},
        skippedQuranBlockIndices: [],
      },
    });
  }, [resolvedEntryId]);

  const modularSpeechLang: AppLang =
    activeModularChapterState.langOverride ??
    (activeModularChapterState.chapter?.isArabicFallback ? 'ar' : lang);

  const isWebSpeechActiveNow = ttsState !== 'idle';
  const isGeminiActiveNow = !isWebSpeechActiveNow && geminiReader.state !== 'idle';
  const playerMode: 'neural' | 'web-speech' = isWebSpeechActiveNow ? 'web-speech' : 'neural';

  const activeSpeechState: SpeechReaderState = isWebSpeechActiveNow
    ? ttsState
    : geminiReader.state;
  const activeSpeechSpeed = playerMode === 'neural' ? geminiReader.speed : speechSpeed;
  const activeCurrentIndex = isWebSpeechActiveNow
    ? ttsCurrentIndex
    : geminiReader.currentIndex;
  const activeTotalItems = isWebSpeechActiveNow
    ? ttsTotalItems
    : geminiReader.totalItems;
  const activeBlockIdx = isWebSpeechActiveNow
    ? ttsActiveBlockIndex
    : geminiReader.activeBlockIndex;
  const activeSleepTimerMinutes =
    playerMode === 'neural' ? geminiReader.sleepTimerMinutes : sleepTimerMinutes;
  const activeSleepRemainingSeconds =
    playerMode === 'neural' ? geminiReader.sleepRemainingSeconds : sleepRemainingSeconds;

  const [copiedShare, setCopiedShare] = useState(false);

  // Initialize active era based on first eligible recognized timeline era if available
  useEffect(() => {
    if (eligibleTimelineEras.length > 0) {
      setActiveEra(eligibleTimelineEras[0]);
    }
  }, [eligibleTimelineEras]);

  // Stop speech & Gemini readers when navigating away or switching entry
  useEffect(() => {
    return () => {
      stop();
      geminiReader.stop();
    };
  }, [stop, geminiReader.stop, entryId]);

  const buildStandardArticleTtsPlan = React.useCallback(
    (includeIntro: boolean): ChapterTtsPlan => {
      if (!entry) {
        return buildArticleTtsPlan({ paragraphs: [], introSegments: [] });
      }
      const hasChapters =
        (Array.isArray(deepStory?.chapters) && deepStory.chapters.length > 0) ||
        (Array.isArray(longFormEntry?.chapters) && longFormEntry.chapters.length > 0);
      const isSingleBodyLockedNow =
        Boolean(rawEntry?.isPremium) && !effectivePremium && !hasChapters && (entry.body?.length ?? 0) > 1;
      const rawBlocks = Array.isArray(entry.blocks) && entry.blocks.length > 0 ? entry.blocks : undefined;
      const rawParagraphs = Array.isArray(entry.body)
        ? entry.body.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
        : [];
      const bodyParagraphs = isSingleBodyLockedNow ? rawParagraphs.slice(0, 1) : rawParagraphs;

      const chapterParagraphs = Array.isArray(deepStory?.chapters)
        ? deepStory.chapters
            .filter(
              (ch, idx) =>
                Boolean(ch?.text) &&
                (!isDeepStoryPremiumGate || ch?.isFree === true || idx === 0 || effectivePremium)
            )
            .map((ch) => `${ch.title ?? ''}. ${ch.text ?? ''}`)
        : [];

      const introSegments = includeIntro ? [entry.name ?? '', entry.summary ?? ''] : [];
      if (rawBlocks && chapterParagraphs.length === 0) {
        return buildArticleTtsPlan({
          paragraphs: bodyParagraphs,
          blocks: isSingleBodyLockedNow ? rawBlocks.slice(0, 1) : rawBlocks,
          introSegments,
        });
      }
      return buildArticleTtsPlan({
        paragraphs: [...bodyParagraphs, ...chapterParagraphs],
        introSegments,
      });
    },
    [entry, deepStory?.chapters, longFormEntry?.chapters, rawEntry?.isPremium, effectivePremium, isDeepStoryPremiumGate]
  );

  // Auto-scroll (only when Follow Along is ON) and save paragraph position during standard article playback
  useEffect(() => {
    if (isModularStory) return;
    if (activeSpeechState !== 'playing') {
      if (activeSpeechState === 'idle') lastScrolledBodyParaRef.current = -1;
      return;
    }
    if (activeBlockIdx < 0) return;
    if (lastScrolledBodyParaRef.current !== activeBlockIdx) {
      lastScrolledBodyParaRef.current = activeBlockIdx;
      const el = bodyParagraphRefs.current[activeBlockIdx];
      if (geminiReader.followAlong && el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      if (entry?.id) {
        storage.setLastReadChapter({
          mythId: entry.id,
          mythName: entry.name ?? '',
          chapterIndex: 0,
          chapterTitle: entry.typeLabel ?? '',
          progressPercent: Math.round(readingProgress),
          paragraphIndex: activeBlockIdx,
          timestamp: Date.now(),
        });
      }
    }
  }, [
    isModularStory,
    activeSpeechState,
    activeBlockIdx,
    geminiReader.followAlong,
    entry?.id,
    entry?.name,
    entry?.typeLabel,
    readingProgress,
  ]);

  const startModularGeminiFromBlock = React.useCallback(
    (blockIndex: number, voiceOverride?: NeuralVoiceGender): boolean => {
      const ch = activeModularChapterState.chapter;
      if (!ch || ch.isMissingContent || (!ch.descriptor.free && !effectivePremium)) {
        return false;
      }
      const plan = buildChapterTtsPlan({
        blocks: ch.content,
        chapterTitle: ch.title,
        includeNotes: readNotesInTts,
        includeVerses: readVersesInTts,
      });
      if (plan.chunks.length === 0) return false;

      stop();
      const chosenVoice = voiceOverride ?? geminiReader.preferredVoice;
      const activePartState = activeModularChapterState.activePart;

      geminiReader.playChapter(plan, {
        startBlockIndex: blockIndex >= 0 ? blockIndex : undefined,
        langOverride: modularSpeechLang,
        cacheKeyMeta: {
          partId: activePartState?.id,
          includeNotes: readNotesInTts,
        },
        metadata: {
          storyTitle: entry?.name ?? '',
          chapterTitle: activePartState?.hasTwoParts
            ? `${ch.title} — ${activePartState.label}`
            : ch.title,
          narratorLabel: chosenVoice === 'female' ? t('speech.genderWoman') : t('speech.genderMan'),
        },
        onComplete: activeModularChapterState.onChapterComplete,
      });
      return true;
    },
    [
      activeModularChapterState.activePart,
      activeModularChapterState.chapter,
      activeModularChapterState.onChapterComplete,
      effectivePremium,
      entry?.name,
      geminiReader,
      modularSpeechLang,
      readNotesInTts,
      readVersesInTts,
      stop,
      t,
    ]
  );

  const handleListenBothParts = React.useCallback(() => {
    const ch = activeModularChapterState.chapter;
    const activePartState = activeModularChapterState.activePart;
    if (!ch || !activePartState?.hasTwoParts) return;
    if (!ch.descriptor.free && !effectivePremium) return;

    const emotionalPart = ch.parts?.find((p) => p.id === 'emotional');
    const siraPart = ch.parts?.find((p) => p.id === 'sira');
    if (!emotionalPart || !siraPart) return;
    if (emotionalPart.isMissingContent || siraPart.isMissingContent) return;

    const chosenVoice = geminiReader.preferredVoice;
    const narratorLabel =
      chosenVoice === 'female' ? t('speech.genderWoman') : t('speech.genderMan');

    const emotionalPlan = buildChapterTtsPlan({
      blocks: emotionalPart.content,
      chapterTitle: ch.title,
      includeNotes: readNotesInTts,
      includeVerses: readVersesInTts,
    });
    const siraPlan = buildChapterTtsPlan({
      blocks: siraPart.content,
      chapterTitle: ch.title,
      includeNotes: readNotesInTts,
      includeVerses: readVersesInTts,
    });
    if (emotionalPlan.chunks.length === 0 || siraPlan.chunks.length === 0) return;

    const emotionalLang: AppLang = emotionalPart.isArabicFallback ? 'ar' : lang;
    const siraLang: AppLang = siraPart.isArabicFallback ? 'ar' : lang;

    stop();
    activePartState.switchPart('emotional');

    geminiReader.playChapter(emotionalPlan, {
      langOverride: emotionalLang,
      cacheKeyMeta: { partId: 'emotional', includeNotes: readNotesInTts },
      metadata: {
        storyTitle: entry?.name ?? '',
        chapterTitle: `${ch.title} — ${emotionalPart.label}`,
        narratorLabel,
      },
      forceOnComplete: true,
      completeDelayMs: 1500,
      onComplete: () => {
        activePartState.switchPart('sira');
        geminiReader.playChapter(siraPlan, {
          langOverride: siraLang,
          cacheKeyMeta: { partId: 'sira', includeNotes: readNotesInTts },
          metadata: {
            storyTitle: entry?.name ?? '',
            chapterTitle: `${ch.title} — ${siraPart.label}`,
            narratorLabel,
          },
          onComplete: activeModularChapterState.onChapterComplete,
        });
      },
    });
  }, [
    activeModularChapterState.activePart,
    activeModularChapterState.chapter,
    activeModularChapterState.onChapterComplete,
    effectivePremium,
    entry?.name,
    geminiReader,
    lang,
    readNotesInTts,
    readVersesInTts,
    stop,
    t,
  ]);

  const handleStartModularFromBlock = React.useCallback(
    (blockIndex: number) => {
      if (!isWebSpeechActiveNow && geminiReader.state !== 'idle') {
        geminiReader.seekToParagraph(blockIndex);
        return;
      }
      startModularGeminiFromBlock(blockIndex);
    },
    [geminiReader, isWebSpeechActiveNow, startModularGeminiFromBlock]
  );

  const handleToggleSpeech = () => {
    if (!entry) return;

    if (isGeminiActiveNow) {
      if (geminiReader.state === 'playing') {
        geminiReader.pause();
      } else if (geminiReader.state === 'paused') {
        geminiReader.resume();
      }
      return;
    }

    if (isWebSpeechActiveNow) {
      if (ttsState === 'playing') {
        pause();
      } else if (ttsState === 'paused') {
        resume();
      }
      return;
    }

    if (isModularStory && activeModularChapterState.chapter) {
      if (startModularGeminiFromBlock(-1)) {
        return;
      }
    }

    const plan = buildStandardArticleTtsPlan(true);
    if (plan.chunks.length === 0) return;

    geminiReader.playChapter(plan, {
      langOverride: entry.hasMissingTranslation ? 'ar' : lang,
      metadata: {
        storyTitle: entry.name ?? '',
        chapterTitle: entry.typeLabel ?? '',
        narratorLabel:
          geminiReader.preferredVoice === 'female' ? t('speech.genderWoman') : t('speech.genderMan'),
      },
    });
  };

  const handleStopAudio = () => {
    geminiReader.stop();
    stop();
  };

  const handleSkipPrevAudio = () => {
    if (isGeminiActiveNow) {
      geminiReader.skipPrev();
    } else {
      skipPrev();
    }
  };

  const handleSkipNextAudio = () => {
    if (isGeminiActiveNow) {
      geminiReader.skipNext();
    } else {
      skipNext();
    }
  };

  const handleChangeSpeedAudio = (nextSpeed: number) => {
    geminiReader.setSpeed(nextSpeed);
    setSpeechSpeed(nextSpeed);
  };

  const handleChangeSleepTimerAudio = (mins: typeof sleepTimerMinutes) => {
    if (playerMode === 'neural') {
      geminiReader.setSleepTimer(mins);
    } else {
      setSleepTimer(mins);
    }
  };

  const handleChangeGeminiVoice = (nextVoice: NeuralVoiceGender) => {
    const resumeBlock = activeBlockIdx >= 0 ? activeBlockIdx : 0;
    const wasActive = isGeminiActiveNow || isWebSpeechActiveNow;
    geminiReader.setPreferredVoice(nextVoice);

    if (!wasActive) {
      return;
    }

    geminiReader.stop();
    stop();

    if (isModularStory && activeModularChapterState.chapter) {
      startModularGeminiFromBlock(resumeBlock, nextVoice);
      return;
    }

    if (entry) {
      const plan = buildStandardArticleTtsPlan(false);
      if (plan.chunks.length > 0) {
        geminiReader.playChapter(plan, {
          startBlockIndex: resumeBlock,
          langOverride: entry.hasMissingTranslation ? 'ar' : lang,
          metadata: {
            storyTitle: entry.name ?? '',
            chapterTitle: entry.typeLabel ?? '',
            narratorLabel: nextVoice === 'female' ? t('speech.genderWoman') : t('speech.genderMan'),
          },
        });
      }
    }
  };

  const handlePlayModularSpeechQueue = React.useCallback(
    (
      queueOrItems: StorySpeechQueueItem[] | string[],
      startIdx: number,
      langOverride?: AppLang,
      _onChapterComplete?: () => void
    ) => {
      const blockFromItem =
        typeof queueOrItems[startIdx] === 'object'
          ? (queueOrItems[startIdx] as StorySpeechQueueItem).blockIndex
          : 0;
      if (startModularGeminiFromBlock(Math.max(0, blockFromItem))) {
        return;
      }
      geminiReader.stop();
      speak(queueOrItems, startIdx, {
        langOverride: langOverride ?? modularSpeechLang,
        onComplete: _onChapterComplete,
      });
    },
    [geminiReader, modularSpeechLang, speak, startModularGeminiFromBlock]
  );

  const clearArticleLongPress = React.useCallback(() => {
    if (articleLongPressTimerRef.current !== null) {
      clearTimeout(articleLongPressTimerRef.current);
      articleLongPressTimerRef.current = null;
    }
    articlePressOriginRef.current = null;
  }, []);

  const makeArticleLongPressHandlers = React.useCallback(
    (blockIdx: number) => ({
      onPointerDown: (e: React.PointerEvent) => {
        if (e.button === 2) return;
        clearArticleLongPress();
        articlePressOriginRef.current = { x: e.clientX, y: e.clientY };
        articleLongPressTimerRef.current = window.setTimeout(() => {
          setArticleParagraphMenu({ blockIndex: blockIdx });
          articleLongPressTimerRef.current = null;
        }, 480);
      },
      onPointerMove: (e: React.PointerEvent) => {
        if (!articlePressOriginRef.current || articleLongPressTimerRef.current === null) return;
        const dx = Math.abs(e.clientX - articlePressOriginRef.current.x);
        const dy = Math.abs(e.clientY - articlePressOriginRef.current.y);
        if (dx > 10 || dy > 10) {
          clearArticleLongPress();
        }
      },
      onPointerUp: () => clearArticleLongPress(),
      onPointerCancel: () => clearArticleLongPress(),
      onContextMenu: (e: React.MouseEvent) => {
        e.preventDefault();
        clearArticleLongPress();
        setArticleParagraphMenu({ blockIndex: blockIdx });
      },
    }),
    [clearArticleLongPress]
  );

  const handleShare = async () => {
    if (!entry) return;
    const shareUrl = typeof window !== 'undefined' ? window.location.href : '';
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${t('app.title')} | ${entry.name ?? ''}`,
          text: entry.summary ?? '',
          url: shareUrl,
        });
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') {
          return;
        }
        console.warn('[ArticleScreen] navigator.share failed, falling back to clipboard:', err);
      }
    }

    const copied = await copyTextSafely(shareUrl || (entry.name ?? ''));
    if (copied) {
      if (shareTimerRef.current !== null) clearTimeout(shareTimerRef.current);
      setCopiedShare(true);
      shareTimerRef.current = window.setTimeout(() => {
        setCopiedShare(false);
        shareTimerRef.current = null;
      }, 2000);
    } else {
      showToast(t('common.copyError'));
    }
  };

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 2500);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
  };

  const activeTimelineNote = useMemo(() => {
    const timelineList = Array.isArray(entry?.timeline) ? entry.timeline : [];
    const found = timelineList.find((tl) => normalizeKnownMythEra(tl?.era) === activeEra);
    return found?.note?.trim() || '';
  }, [entry, activeEra]);

  const getTagVariant = (tag: string): TagVariant => {
    if (tag === 'رعب') return 'horror';
    if (tag === 'تاريخ') return 'history';
    if (tag === 'خرافي') return 'supernatural';
    return 'neutral';
  };

  if (isMethodologyOpen) {
    return <MethodologyScreen onBack={() => setIsMethodologyOpen(false)} />;
  }

  if (!rawEntry || !entry || !isEntryAvailable(rawEntry)) {
    return (
      <article className="space-y-6 pb-12 animate-in fade-in duration-200" dir={dir}>
        <nav className="flex items-center justify-end pt-1">
          <button
            type="button"
            onClick={onBack}
            aria-label={t('article.back')}
            style={{
              backgroundColor: tokens.card,
              borderColor: tokens.border,
              color: tokens.deepAccent,
            }}
            className="flex items-center justify-center w-11 h-11 rounded-2xl border shadow-sm cursor-pointer min-h-[44px] min-w-[44px]"
          >
            <ChevronRight size={22} className={`stroke-[2.5] ${dir === 'ltr' ? 'rotate-180' : ''}`} />
          </button>
        </nav>
        <Card variant="white" elevation="subtle" className="p-8 text-center space-y-3 rounded-[20px]">
          <BookOpen size={32} className="mx-auto" style={{ color: tokens.textSecondary }} />
          <p style={{ color: tokens.textPrimary }} className="font-['Aref_Ruqaa',serif] text-lg font-bold">
            {t('article.entryNotFound')}
          </p>
          <button
            type="button"
            onClick={onBack}
            style={{
              backgroundColor: tokens.surface,
              borderColor: tokens.border,
              color: tokens.deepAccent,
            }}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-full border text-xs font-bold cursor-pointer min-h-[44px]"
          >
            {t('article.backHome')}
          </button>
        </Card>
      </article>
    );
  }

  const heroImageUrl = resolveHeroImageUrl(entry.heroImage);
  const safeBody = Array.isArray(entry.body) ? entry.body : [];
  const isCreatorKitChapter = (ch?: { id?: string; title?: string }) => {
    const title = (ch?.title ?? '').trim();
    return Boolean(ch && (ch.id === 'dq-app-b' || title === 'عدّة المبدع' || title === 'عدة المبدع' || title === 'Creator Kit'));
  };
  const safeDeepChapters = Array.isArray(deepStory?.chapters)
    ? deepStory.chapters.filter((ch) => Boolean(ch) && !isCreatorKitChapter(ch))
    : [];
  const hasLongFormChapters = Array.isArray(longFormEntry?.chapters)
    ? longFormEntry.chapters.some((ch) => !isCreatorKitChapter(ch))
    : false;
  const useLongFormPartialReader = Boolean(longFormEntry && rawEntry.status === 'PARTIAL');
  const visibleDeepChapters = useLongFormPartialReader ? [] : safeDeepChapters;
  const isDeepStoryPremium = Boolean(entry.isPremium || deepStory?.isPremium);
  const deepTotalWords =
    deepStory?.totalWords ??
    visibleDeepChapters.reduce((sum, ch) => sum + (ch.wordCount ?? countWords(ch.text)), 0);
  const deepTotalMinutes =
    deepStory?.estimatedReadingMinutes ?? Math.max(1, Math.ceil(deepTotalWords / 180));
  const overallDeepProgress =
    resolvedEntryId && visibleDeepChapters.length > 0
      ? Math.round(
          visibleDeepChapters.reduce(
            (sum, _ch, idx) => sum + (deepChapterProgressMap[`${resolvedEntryId}:deep-${idx}`] || 0),
            0
          ) / visibleDeepChapters.length
        )
      : 0;
  const handleMarkDeepChapterProgress = (idx: number, title: string, percent: number) => {
    if (!resolvedEntryId) return;
    storage.setLongFormChapterProgress(resolvedEntryId, `deep-${idx}`, idx, title, percent);
    setDeepChapterProgressMap(storage.getLongFormChapterProgressMap());
    setDeepResumeState(storage.getLongFormResumeState(resolvedEntryId));
    setActiveChapterIndex(idx);
    storage.setLastReadChapter({
      mythId: resolvedEntryId,
      mythName: entry.name ?? '',
      chapterIndex: idx,
      chapterTitle: title,
      progressPercent: percent,
    });
  };
  const isSingleBodyLocked =
    Boolean(rawEntry?.isPremium) &&
    !effectivePremium &&
    !hasLongFormChapters &&
    safeDeepChapters.length === 0 &&
    safeBody.length > 1;
  const safeSources = Array.isArray(entry.sources) ? entry.sources : [];
  const safeRelatedIds = Array.isArray(entry.related) ? entry.related : [];
  const effectiveRelatedIds =
    resolvedEntryId === 'myth-kulayb' && !safeRelatedIds.includes('kulayb-wail')
      ? ['kulayb-wail', ...safeRelatedIds]
      : safeRelatedIds;
  const shownCrossCultureIds = new Set(relatedAcrossCultures.map((item) => item.id));
  const storyEntities = useMemo(() => {
    if (!resolvedEntryId) return [];
    const crossCultureIds = new Set(relatedAcrossCultures.map((item) => item.id));
    const explicit =
      rawEntry?.entityIds && rawEntry.entityIds.length > 0
        ? rawEntry.entityIds
        : deepStory?.entityIds;
    const baseEntities = getEntitiesForStory(resolvedEntryId, explicit);
    const packKey = isModularStory ? resolveModularStoryKey(resolvedEntryId) : '';
    const packEntities =
      isModularStory && packKey && activeModularChapterState.chapter
        ? getEntitiesForStory(packKey)
        : [];
    const seen = new Set<string>();
    const combined: EntityRecord[] = [];
    for (const item of [...baseEntities, ...packEntities]) {
      if (seen.has(item.id)) continue;
      if (item.id !== currentEntity?.id && crossCultureIds.has(item.id)) continue;
      seen.add(item.id);
      combined.push(item);
    }
    return combined;
  }, [
    resolvedEntryId,
    rawEntry?.entityIds,
    deepStory?.entityIds,
    isModularStory,
    activeModularChapterState.chapter,
    relatedAcrossCultures,
    currentEntity?.id,
  ]);
  const extraRelatedIds = effectiveRelatedIds.filter((relId) => {
    const rawRel = getEntryById(relId);
    if (!rawRel) return false;
    if (relId === 'kulayb-wail') return true;
    const relEntity = getEntityById(rawRel.entityId ?? rawRel.id);
    return !relEntity || !shownCrossCultureIds.has(relEntity.id);
  });

  const articleGalleryItems: ImageViewerItem[] = dedupeGalleryItems([
    heroImageUrl
      ? {
          id: currentEntity?.id ?? resolvedEntryId,
          src: heroImageUrl,
          caption: entry.name ?? '',
        }
      : null,
    ...storyEntities.map((e) => {
      const src = resolveArticleEntityImg(e);
      return src
        ? {
            id: e.id,
            src,
            fullSrc: src,
            caption: getEntityDisplayName(e, lang),
          }
        : null;
    }),
    ...relatedAcrossCultures.map((relEntity) => {
      const src = resolveArticleEntityImg(relEntity);
      return src
        ? {
            id: relEntity.id,
            src,
            fullSrc: src,
            caption: getEntityDisplayName(relEntity, lang),
          }
        : null;
    }),
    ...extraRelatedIds.map((relId) => {
      const rawRel = getEntryById(relId);
      if (!rawRel) return null;
      const rel = getLocalizedEntry(rawRel, lang);
      const relUrl = resolveHeroImageUrl(rel.heroImage);
      return relUrl
        ? {
            id: rawRel.entityId ?? rel.id,
            src: relUrl,
            caption: rel.name ?? '',
          }
        : null;
    }),
  ]);

  const handleActivateSingleBodyPremium = () => {
    logAnalyticsEvent('paywall_view', { source: `entry:${resolvedEntryId}` });
    const res = startPremiumSubscriptionPurchase(resolvedEntryId);
    showToast(res.message);
    if (res.success) {
      setLocalHasPremiumMonthly(true);
      setSubDetails(storage.getSubscriptionDetails());
      onPremiumChange?.(true);
    }
  };

  const handleRestoreSingleBodyPurchases = () => {
    const res = restorePremiumPurchases();
    showToast(res.message);
    const activeNow = storage.hasPremiumMonthly();
    setLocalHasPremiumMonthly(activeNow);
    setSubDetails(storage.getSubscriptionDetails());
    onPremiumChange?.(activeNow);
  };

  const handleCopyFullStory = async () => {
    let copiedWords = 0;
    const ok = await copyFormattedTextAsync(async () => {
      if (isModularStory) {
        const modular = await loadModularStory(resolvedEntryId, lang);
        const storyIsPremium = Boolean(
          modular?.meta?.isPremium || rawEntry.isPremium || entry.isPremium
        );
        const modularChapters = (modular?.chapters ?? []).map((ch, idx) => {
          const isUnlockedChapter = ch.descriptor.free || !storyIsPremium || effectivePremium;
          const plain =
            isUnlockedChapter && !ch.isMissingContent
              ? formatStoryBlocksPlainText(ch.content)
              : '';
          copiedWords += countCopyWords(plain);
          return {
            index: idx,
            title: ch.title,
            text: plain,
            evidenceLabel: modular?.meta?.evidenceLabels?.[0] || entry.evidenceLabels?.[0] || '',
            isUnlocked: isUnlockedChapter,
            isFree: ch.descriptor.free,
          };
        });

        return formatStoryCopyText({
          title: entry.name ?? '',
          evidenceLabels: modular?.meta?.evidenceLabels ?? entry.evidenceLabels,
          chapters: modularChapters,
          isPremium: storyIsPremium,
          isUnlocked: effectivePremium,
          sourceKind: 'longForm',
        });
      }

      if (useLongFormPartialReader || (longFormEntry && visibleDeepChapters.length === 0)) {
        const lf = longFormEntry!;
        const lfChaptersAll = (Array.isArray(lf.chapters) ? lf.chapters : []).filter(
          (ch) => !isCreatorKitChapter(ch)
        );
        const lfChapters = lfChaptersAll.map((ch, idx) => {
          const chIndex = ch.index ?? idx;
          const isUnlockedChapter = !lf.isPremium || chIndex === 0 || ch.isFree === true || effectivePremium;
          const paragraphs =
            isUnlockedChapter && Array.isArray(ch.paragraphs)
              ? ch.paragraphs.filter((p) => typeof p === 'string' && p.trim().length > 0 && !p.includes('contentPending'))
              : [];
          const text = paragraphs.join('\n\n');
          copiedWords += countCopyWords(text);
          return {
            index: chIndex,
            title: ch.title ?? '',
            text,
            evidenceLabel: ch.evidenceLabel,
            isUnlocked: isUnlockedChapter,
            isFree: ch.isFree || chIndex === 0,
          };
        });

        return formatStoryCopyText({
          title: entry.name ?? lf.name ?? '',
          evidenceLabels: lf.evidenceLabels ?? entry.evidenceLabels,
          chapters: lfChapters,
          isPremium: Boolean(lf.isPremium),
          isUnlocked: effectivePremium,
          sourceKind: 'longForm',
        });
      }

      if (visibleDeepChapters.length > 0) {
        const isLongFormSourceKind = Boolean(rawEntry.isLongForm || longFormEntry);
        const chaptersInput = visibleDeepChapters.map((ch, idx) => {
          const isUnlockedChapter =
            !isDeepStoryPremium || idx === 0 || ch.isFree === true || effectivePremium;
          const text = isUnlockedChapter ? (ch.text ?? '') : '';
          copiedWords += countCopyWords(text);
          return {
            index: idx,
            title: ch.title ?? '',
            text,
            evidenceLabel: ch.evidenceLabel,
            isUnlocked: isUnlockedChapter,
            isFree: ch.isFree || idx === 0,
          };
        });

        return formatStoryCopyText({
          title: entry.name ?? '',
          evidenceLabels: deepStory?.evidenceLabels ?? entry.evidenceLabels,
          chapters: chaptersInput,
          isPremium: isDeepStoryPremium,
          isUnlocked: effectivePremium,
          sourceKind: isLongFormSourceKind ? 'longForm' : 'deepStory',
          sources: safeSources,
          fallbackSource: deepStory?.source,
        });
      }

      const bodyParagraphs = (isSingleBodyLocked ? safeBody.slice(0, 1) : safeBody).filter(
        (p): p is string => typeof p === 'string' && p.trim().length > 0
      );
      const bodyText = bodyParagraphs.join('\n\n');
      copiedWords += countCopyWords(bodyText);

      return formatStoryCopyText({
        title: entry.name ?? '',
        evidenceLabels: entry.evidenceLabels,
        chapters: [
          {
            index: 0,
            title: entry.typeLabel || t('article.narrativeTitle'),
            text: bodyText,
            evidenceLabel: entry.evidenceLabels?.[0],
            isUnlocked: true,
            isFree: true,
          },
        ],
        isPremium: Boolean(rawEntry?.isPremium),
        isUnlocked: effectivePremium,
        sourceKind: 'myth',
        sources: safeSources,
      });
    });

    if (ok) {
      if (storyCopyTimerRef.current !== null) clearTimeout(storyCopyTimerRef.current);
      setCopiedStory(true);
      storyCopyTimerRef.current = window.setTimeout(() => {
        setCopiedStory(false);
        storyCopyTimerRef.current = null;
      }, 2000);
      showToast(t('article.copiedStoryToast'));
      logAnalyticsEvent('copy_story', { entry_id: resolvedEntryId, words: copiedWords });
    } else {
      showToast(t('article.copyErrorToast'));
    }
  };

  const handleCopyDeepChapter = async (
    chapter: { title?: string; text?: string; evidenceLabel?: string },
    idx: number,
    chEvLabel: string,
    isChapterLocked: boolean
  ) => {
    if (isChapterLocked) return;
    let copiedWords = 0;
    const ok = await copyFormattedTextAsync(() => {
      const chText = chapter.text ?? '';
      copiedWords = countCopyWords(chText);
      return formatChapterCopyText({
        chapterIndex: idx,
        title: chapter.title ?? '',
        text: chText,
        evidenceLabel: chEvLabel || deepStory?.evidenceLabels?.[0] || entry.evidenceLabels?.[0],
      });
    });

    if (ok) {
      if (deepChapterCopyTimerRef.current !== null) clearTimeout(deepChapterCopyTimerRef.current);
      setCopiedDeepChapterIdx(idx);
      deepChapterCopyTimerRef.current = window.setTimeout(() => {
        setCopiedDeepChapterIdx(null);
        deepChapterCopyTimerRef.current = null;
      }, 2000);
      showToast(t('article.copiedChapterToast'));
      logAnalyticsEvent('copy_chapter', {
        entry_id: resolvedEntryId,
        chapter_index: idx,
        words: copiedWords,
      });
    } else {
      showToast(t('article.copyErrorToast'));
    }
  };

  return (
    <article ref={articleRef} className="space-y-6 pb-12 animate-in fade-in duration-200" dir={dir}>
      {/* Show notice banner ONLY if current non-Arabic entry has partially missing translation */}
      {lang !== 'ar' &&
        Boolean(
          entry.hasMissingTranslation ||
            longFormEntry?.hasMissingTranslation ||
            deepStory?.hasMissingTranslation
        ) && (
        <div
          style={{
            backgroundColor: isDark ? 'rgba(127, 209, 174, 0.12)' : '#E8F7F0',
            borderColor: tokens.primaryMint,
            color: tokens.deepAccent,
          }}
          className="p-2.5 px-4 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 shadow-2xs"
        >
          <span>{t('article.fallbackArabicNotice')}</span>
          <Languages size={16} className="shrink-0" style={{ color: tokens.deepAccent }} />
        </div>
      )}

      {/* Reading-progress bar fixed at top of ArticleScreen (modular stories render their own chapter bar) */}
      <div
        role="progressbar"
        aria-label={t('article.readingProgressLabel')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(readingProgress)}
        data-testid="article-reading-progress"
        dir={dir}
        className={
          isModularStory
            ? 'hidden fixed top-0 left-1/2 -translate-x-1/2 w-full max-w-md z-50 pointer-events-none'
            : 'fixed top-0 left-1/2 -translate-x-1/2 w-full max-w-md z-50 pointer-events-none'
        }
      >
        <div
          className="h-1.5 w-full overflow-hidden backdrop-blur-xs"
          style={{
            backgroundColor: isDark ? 'rgba(11, 36, 32, 0.88)' : 'rgba(221, 238, 230, 0.92)',
          }}
        >
          <div
            data-testid="article-reading-progress-fill"
            className="h-full transition-[width] duration-150 ease-out rounded-e-full"
            style={{
              width: `${readingProgress}%`,
              background: `linear-gradient(to ${dir === 'rtl' ? 'left' : 'right'}, ${tokens.deepAccent}, ${tokens.primaryMint})`,
              backgroundColor: tokens.primaryMint,
            }}
          />
        </div>
      </div>

      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          style={{
            backgroundColor: tokens.card,
            borderColor: tokens.border,
            color: tokens.textPrimary,
          }}
          className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-2xl border shadow-xl flex items-center gap-2.5 backdrop-blur-md animate-in slide-in-from-top-2"
        >
          <div
            style={{ backgroundColor: isDark ? 'rgba(127, 209, 174, 0.2)' : 'rgba(127, 209, 174, 0.3)' }}
            className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
          >
            <Check size={14} style={{ color: tokens.deepAccent }} />
          </div>
          <span className="text-xs font-semibold">{toastMessage}</span>
        </div>
      )}

      {/* 1. Top Bar (hidden cleanly when modular reader enters Focus Mode) */}
      {!(isModularStory && isReaderFocusMode) && (
      <nav
        aria-label={t('article.narrativeTitle')}
        className="flex flex-col gap-2.5 pt-1"
      >
        {/* Row 1: Back arrow at start + core article actions at end */}
        <div className="flex items-center justify-between gap-2 w-full">
          <button
            type="button"
            onClick={onBack}
            aria-label={t('article.back')}
            title={t('article.back')}
            style={{
              backgroundColor: tokens.card,
              borderColor: tokens.border,
              color: tokens.deepAccent,
            }}
            className="flex items-center justify-center w-11 h-11 rounded-2xl border shadow-sm transition-all duration-150 active:scale-95 cursor-pointer min-h-[44px] min-w-[44px] shrink-0"
          >
            <ChevronRight size={22} className={`stroke-[2.5] ${dir === 'ltr' ? 'rotate-180' : ''}`} />
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <IconButton
              icon={copiedShare ? <Check size={18} style={{ color: tokens.deepAccent }} /> : <Share2 size={18} />}
              label={copiedShare ? t('article.shareSuccess') : t('article.share')}
              variant="surface"
              size="md"
              onClick={handleShare}
            />

            {(!rawEntry.sensitive || sensitiveConfirmed) && (
              <IconButton
                data-testid="article-export-card-btn"
                icon={<ImageDown size={18} />}
                label={t('article.cardExportAction')}
                variant="surface"
                size="md"
                onClick={() => setIsSummaryCardOpen(true)}
              />
            )}

            <IconButton
              icon={<Bookmark size={18} className={isSaved ? 'fill-current' : ''} style={{ color: isSaved ? tokens.deepAccent : undefined }} />}
              label={isSaved ? t('article.bookmarkRemove') : t('article.bookmarkAdd')}
              variant="surface"
              size="md"
              onClick={() => onToggleSave?.(entry.id)}
            />

            {(!rawEntry.sensitive || sensitiveConfirmed) && (
              <IconButton
                data-testid="article-copy-story-btn"
                icon={
                  copiedStory ? (
                    <Check size={18} strokeWidth={1.9} style={{ color: tokens.deepAccent }} />
                  ) : (
                    <Copy size={18} strokeWidth={1.9} />
                  )
                }
                label={t('article.copyFullStory')}
                variant="surface"
                size="md"
                onClick={handleCopyFullStory}
              />
            )}

            {(isSupported || playerMode === 'neural') && (
              <IconButton
                icon={
                  activeSpeechState === 'playing' ? (
                    <Pause size={18} className="animate-pulse" />
                  ) : activeSpeechState === 'paused' ? (
                    <Play size={18} />
                  ) : (
                    <Volume2 size={18} />
                  )
                }
                label={
                  activeSpeechState === 'playing'
                    ? t('article.audioPause')
                    : activeSpeechState === 'paused'
                    ? t('article.audioResume')
                    : t('article.audioPlay')
                }
                variant={activeSpeechState !== 'idle' ? 'primary' : 'surface'}
                size="md"
                onClick={handleToggleSpeech}
              />
            )}
          </div>
        </div>

        {/* Row 2: Font-size control (A- / A+) & typeface picker */}
        <div className="flex items-center justify-between gap-2 w-full flex-wrap">
          <div
            style={{
              backgroundColor: tokens.card,
              borderColor: tokens.border,
            }}
            className="flex items-center rounded-2xl border px-1 py-0.5 shadow-2xs shrink-0"
            role="group"
            aria-label={t('article.fontSizeBadge')}
          >
            <button
              type="button"
              data-testid="article-font-shrink"
              onClick={() => handleFontSizeChange('down')}
              disabled={!canShrinkFontSize(fontSize)}
              aria-label={t('article.fontShrinkAria')}
              title={`${t('article.fontShrinkAria')} (A-)`}
              style={{
                color: !canShrinkFontSize(fontSize) ? tokens.borderSubtle : tokens.textPrimary,
              }}
              className="px-2 py-1 text-xs font-bold hover:opacity-80 transition-colors disabled:opacity-40 cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center font-serif"
            >
              A-
            </button>
            <span
              data-testid="article-font-size-value"
              style={{
                color: tokens.deepAccent,
                borderColor: tokens.borderSubtle,
              }}
              className="px-2 text-[11px] font-mono font-bold border-x leading-none py-1 select-none"
            >
              {FONT_SIZE_META[fontSize]?.mobilePx ?? 17}px
            </span>
            <button
              type="button"
              data-testid="article-font-enlarge"
              onClick={() => handleFontSizeChange('up')}
              disabled={!canEnlargeFontSize(fontSize)}
              aria-label={t('article.fontEnlargeAria')}
              title={`${t('article.fontEnlargeAria')} (A+)`}
              style={{
                color: !canEnlargeFontSize(fontSize) ? tokens.borderSubtle : tokens.textPrimary,
              }}
              className="px-2 py-1 text-sm font-bold hover:opacity-80 transition-colors disabled:opacity-40 cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center font-serif"
            >
              A+
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="article-night-mode-toggle"
              onClick={toggleTheme}
              aria-label={isDark ? t('story.lightModeToggle') : t('story.nightModeToggle')}
              title={isDark ? t('story.lightModeToggle') : t('story.nightModeToggle')}
              style={{
                backgroundColor: tokens.card,
                borderColor: tokens.border,
                color: tokens.deepAccent,
              }}
              className="flex items-center justify-center w-11 h-11 min-w-[44px] min-h-[44px] rounded-2xl border shadow-2xs hover:opacity-90 active:scale-95 transition-all cursor-pointer"
            >
              {isDark ? <Sun size={17} /> : <Moon size={17} />}
            </button>

            <button
              type="button"
              data-testid="article-font-picker-btn"
              onClick={() => setIsFontPickerOpen(true)}
              aria-label={t('profile.fontSize')}
              title={t('profile.fontSize')}
              style={{
                backgroundColor: tokens.card,
                borderColor: tokens.border,
                color: tokens.deepAccent,
              }}
              className="flex items-center gap-1.5 px-3.5 h-11 min-w-[44px] min-h-[44px] rounded-2xl border shadow-2xs hover:opacity-90 active:scale-95 transition-all cursor-pointer text-xs font-bold whitespace-nowrap shrink-0"
            >
              <Type size={16} className="shrink-0" />
              <span>{t('profile.fontSize')}</span>
            </button>
          </div>
        </div>
      </nav>
      )}

      {/* Whole-Chapter Mini Player (modular stories place it inside each chapter header) */}
      {(() => {
        const readerBarElement = (
          <SpeechReaderBar
            mode={playerMode}
            state={activeSpeechState}
            isPreparing={geminiReader.isPreparing}
            isMergedPlayback={geminiReader.isMergedPlayback}
            errorState={geminiReader.errorState}
            onRetryChunk={geminiReader.retryFailedChunk}
            onDismissError={geminiReader.clearError}
            fallbackNotice={geminiReader.fallbackNotice}
            onDismissFallbackNotice={geminiReader.dismissFallbackNotice}
            speed={activeSpeechSpeed}
            speechLang={isModularStory ? modularSpeechLang : speechLang}
            isSupported={isSupported || playerMode === 'neural'}
            elapsedSeconds={geminiReader.elapsedSeconds}
            totalEstimatedSeconds={geminiReader.totalEstimatedSeconds}
            readyChunksCount={geminiReader.readyChunksCount}
            currentIndex={activeCurrentIndex}
            totalItems={activeTotalItems}
            onSeekToTime={playerMode === 'neural' ? geminiReader.seekToTime : undefined}
            followAlong={geminiReader.followAlong}
            onToggleFollowAlong={geminiReader.setFollowAlong}
            autoPlayNextChapter={geminiReader.autoPlayNextChapter}
            onToggleAutoPlayNextChapter={geminiReader.setAutoPlayNextChapter}
            showAutoPlayNext={isModularStory}
            sleepTimerMinutes={activeSleepTimerMinutes}
            sleepRemainingSeconds={activeSleepRemainingSeconds}
            preferredVoice={geminiReader.preferredVoice}
            onChangeVoice={handleChangeGeminiVoice}
            onPlayPause={handleToggleSpeech}
            onStop={handleStopAudio}
            onSkipPrev={handleSkipPrevAudio}
            onSkipNext={handleSkipNextAudio}
            onChangeSpeed={handleChangeSpeedAudio}
            onChangeSleepTimer={handleChangeSleepTimerAudio}
          />
        );
        return !isModularStory ? readerBarElement : null;
      })()}

      {/* 2. Hero Image Framed */}
      <div
        style={{
          backgroundColor: tokens.card,
          borderColor: tokens.border,
        }}
        className={`relative p-2.5 rounded-[24px] border shadow-sm ${
          resolvedEntryId === 'myth-hubal' ? 'max-w-sm mx-auto w-full' : ''
        }`}
      >
        {/* Classical Arabesque Corner Ornaments */}
        <div
          style={{ borderColor: tokens.deepAccent }}
          className="absolute top-1.5 right-1.5 w-4 h-4 border-t-2 border-r-2 rounded-tr-md pointer-events-none opacity-80"
        />
        <div
          style={{ backgroundColor: tokens.primaryMint }}
          className="absolute top-2.5 right-2.5 w-1 h-1 rounded-full pointer-events-none"
        />

        <div
          style={{ borderColor: tokens.deepAccent }}
          className="absolute top-1.5 left-1.5 w-4 h-4 border-t-2 border-l-2 rounded-tl-md pointer-events-none opacity-80"
        />
        <div
          style={{ backgroundColor: tokens.primaryMint }}
          className="absolute top-2.5 left-2.5 w-1 h-1 rounded-full pointer-events-none"
        />

        <div
          style={{ borderColor: tokens.deepAccent }}
          className="absolute bottom-1.5 right-1.5 w-4 h-4 border-b-2 border-r-2 rounded-br-md pointer-events-none opacity-80"
        />
        <div
          style={{ backgroundColor: tokens.primaryMint }}
          className="absolute bottom-2.5 right-2.5 w-1 h-1 rounded-full pointer-events-none"
        />

        <div
          style={{ borderColor: tokens.deepAccent }}
          className="absolute bottom-1.5 left-1.5 w-4 h-4 border-b-2 border-l-2 rounded-bl-md pointer-events-none opacity-80"
        />
        <div
          style={{ backgroundColor: tokens.primaryMint }}
          className="absolute bottom-2.5 left-2.5 w-1 h-1 rounded-full pointer-events-none"
        />

        {/* Inner Framed Image */}
        <div
          style={{ backgroundColor: tokens.surface }}
          className={`relative w-full rounded-[18px] overflow-hidden ${
            resolvedEntryId === 'myth-hubal' ? 'aspect-[3/4]' : 'h-60 sm:h-72'
          }`}
        >
          {resolvedEntryId === 'yarub-ibn-qahtan' ? (
            <HeroPortraitBadge
              variant="banner"
              heroPortraitId="yarub-hero"
              label={entry.name ?? 'يعرب بن قحطان'}
              placeholderText="صورة يعرب قريباً"
              className="w-full h-full rounded-[18px] border-0"
            />
          ) : (
            <EntityMedia
              src={heroImageUrl}
              alt={entry.name ?? ''}
              entityId={currentEntity?.id ?? resolvedEntryId}
              entityType={currentEntity?.type ?? (isModularStory ? 'hero' : 'creature')}
              className="w-full h-full object-cover object-center"
              loading="lazy"
              galleryItems={articleGalleryItems}
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent pointer-events-none" />

          {/* Region Badge */}
          <div className="absolute bottom-3 right-3 left-3 flex items-center justify-between text-xs text-white pointer-events-none">
            <span className="flex items-center gap-1 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-full text-[11px] font-medium border border-white/20">
              <MapPin size={12} style={{ color: tokens.primaryMint }} />
              <span>{entry.region ?? ''}</span>
            </span>
            {entry.latinName && (
              <span className="text-[11px] font-mono text-white/90 bg-black/50 backdrop-blur-xs px-2 py-0.5 rounded-md">
                {entry.latinName}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 3. Big Display-Font Arabic Title Centered with Mint Pill */}
      <div className="text-center space-y-2.5 pt-1">
        <h1
          style={{ color: tokens.deepAccent }}
          className="font-['Aref_Ruqaa',serif] text-3xl sm:text-4xl font-bold leading-tight tracking-wide"
        >
          {entry.name ?? ''}
        </h1>

        {/* Small progress hint text under the title while playing */}
        {activeSpeechState === 'playing' && (
          <p
            dir={dir}
            style={{ color: tokens.textSecondary }}
            className="text-xs sm:text-sm font-['Cairo',sans-serif] animate-pulse flex items-center justify-center gap-1.5"
          >
            <span>{t('article.audioNarrating') || 'يتم السرد الآن…'}</span>
          </p>
        )}

        <div className="flex items-center justify-center gap-2 flex-wrap">
          <span
            style={{
              backgroundColor: isDark ? 'rgba(127, 209, 174, 0.2)' : 'rgba(127, 209, 174, 0.25)',
              borderColor: tokens.border,
              color: tokens.deepAccent,
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs font-bold font-['Cairo',sans-serif] shadow-xs min-h-[32px]"
          >
            <Sparkles size={13} style={{ color: tokens.deepAccent }} />
            <span>{entry.typeLabel ?? ''}</span>
          </span>

          {rawEntry.status === 'PARTIAL' && <PartialPill className="py-1 px-3 text-xs" />}

          {entry.reliability && (
            <span
              data-testid={`article-reliability-${entry.reliability}`}
              style={{
                backgroundColor:
                  entry.reliability === 'historical'
                    ? isDark
                      ? 'rgba(127, 209, 174, 0.2)'
                      : '#E6F8F0'
                    : entry.reliability === 'reported-in-sources'
                    ? isDark
                      ? 'rgba(74, 144, 217, 0.2)'
                      : '#E8F1FB'
                    : isDark
                    ? 'rgba(142, 123, 232, 0.2)'
                    : '#F2EDFC',
                borderColor: tokens.border,
                color:
                  entry.reliability === 'historical'
                    ? tokens.deepAccent
                    : entry.reliability === 'reported-in-sources'
                    ? tokens.coolBlueAccent
                    : isDark
                    ? '#D2C6FA'
                    : '#5B459E',
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-bold font-['Cairo',sans-serif] shadow-xs min-h-[32px]"
            >
              <ShieldCheck size={13} />
              <span>
                {entry.reliability === 'historical'
                  ? t('article.reliabilityHistorical')
                  : entry.reliability === 'reported-in-sources'
                  ? t('article.reliabilityReported')
                  : t('article.reliabilityLegendary')}
              </span>
            </span>
          )}

          {entry.period && (
            <span
              data-testid="article-period-badge"
              style={{
                backgroundColor: tokens.surface,
                borderColor: tokens.borderSubtle,
                color: tokens.textSecondary,
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold font-['Cairo',sans-serif] shadow-2xs min-h-[32px]"
            >
              <span>
                {t('article.periodLabel')}: {entry.period}
              </span>
            </span>
          )}

          <span
            style={{
              backgroundColor: tokens.coolBlueTint,
              borderColor: tokens.border,
              color: tokens.coolBlueAccent,
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-mono font-bold shadow-xs min-h-[32px]"
          >
            <Clock size={13} style={{ color: tokens.coolBlueAccent }} />
            <span>{formatReadingTime(getEstimatedReadingTime(rawEntry), lang)}</span>
          </span>

          <span
            data-testid="article-reading-progress-text"
            style={{
              backgroundColor: isDark ? 'rgba(127, 209, 174, 0.14)' : 'rgba(127, 209, 174, 0.22)',
              borderColor: tokens.border,
              color: tokens.deepAccent,
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border text-xs font-mono font-bold shadow-xs min-h-[32px]"
          >
            <span>{t('article.readingProgressValue', { percent: Math.round(readingProgress) })}</span>
          </span>

          {(Array.isArray(rawEntry.tags) && rawEntry.tags.length > 0
            ? rawEntry.tags
            : CONTENT_CATALOG.find((c) => c.id === resolvedEntryId)?.tags ?? []
          ).map((tagKey: string) => (
            <button
              key={tagKey}
              type="button"
              data-testid={`article-tag-${tagKey}`}
              onClick={() => onOpenTag?.(tagKey)}
              title={t('article.clickTagHint')}
              aria-label={`${getTagLabel(tagKey, lang)} — ${t('article.clickTagHint')}`}
              className="cursor-pointer hover:opacity-85 active:scale-95 transition-transform inline-flex items-center min-h-[36px]"
            >
              <Tag variant={getTagVariant(tagKey)} size="sm">
                #{getTagLabel(tagKey, lang)}
              </Tag>
            </button>
          ))}
        </div>

        {/* Traits chips row after typeLabel pill */}
        {deepStory?.traits && deepStory.traits.length > 0 && (
          <div className="flex items-center justify-center gap-1.5 flex-wrap pt-0.5">
            <span style={{ color: tokens.textSecondary }} className="text-xs font-bold">
              {t('article.traits')}:
            </span>
            {deepStory.traits.map((trait, idx) => (
              <span
                key={idx}
                style={{
                  backgroundColor: isDark ? 'rgba(127, 209, 174, 0.15)' : 'rgba(14, 92, 77, 0.08)',
                  borderColor: tokens.border,
                  color: tokens.deepAccent,
                }}
                className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border shadow-2xs"
              >
                ✦ {trait}
              </span>
            ))}
          </div>
        )}

        <p
          style={{ color: tokens.textSecondary }}
          className="text-xs sm:text-sm max-w-sm mx-auto leading-relaxed font-['Cairo',sans-serif] px-2"
        >
          {entry.summary}
        </p>

        {/* Direct jump CTA from character/myth article into its Deep Story ("الحكاية الكاملة") */}
        {!isModularStory && visibleDeepChapters.length > 0 && (
          <div className="pt-1.5 px-1 max-w-md mx-auto">
            <button
              type="button"
              data-testid="article-jump-deep-story-btn"
              onClick={() => {
                const target = document.getElementById('deep-story-section');
                if (target) {
                  target.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
              }}
              style={{
                backgroundColor: isDark ? 'rgba(127, 209, 174, 0.16)' : '#E8F8F2',
                borderColor: isDark ? 'rgba(127, 209, 174, 0.4)' : '#9FE8CC',
                color: tokens.deepAccent,
              }}
              className="w-full p-3 rounded-2xl border shadow-2xs hover:opacity-95 transition-all cursor-pointer flex items-center justify-between gap-2.5 text-start"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  style={{ backgroundColor: tokens.primaryMint, color: '#0E5C4D' }}
                  className="px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 inline-flex items-center gap-1"
                >
                  <Sparkles size={10} />
                  <span>{t('library.fullStory') || 'حكاية عميقة'}</span>
                </span>
                <span className="text-xs sm:text-sm font-bold truncate font-['Cairo',sans-serif]">
                  {deepStory?.title || t('article.chapters') || 'الحكاية الكاملة'}
                </span>
              </div>
              <span className="text-[11px] font-bold shrink-0 inline-flex items-center gap-1">
                <span>{t('article.fullReadAction') || 'قراءة كاملة'}</span>
                <BookOpen size={13} />
              </span>
            </button>
          </div>
        )}

        {/* Direct link CTA from existing Kulayb entity page to the full modular story */}
        {resolvedEntryId === 'myth-kulayb' && (() => {
          const fullKulaybStory = getEntryById('kulayb-wail');
          if (!fullKulaybStory) return null;
          const localizedFullStory = getLocalizedEntry(fullKulaybStory, lang);
          return (
            <div className="pt-1.5 px-1 max-w-md mx-auto">
              <button
                type="button"
                data-testid="article-read-full-story-btn"
                onClick={() => onSelectRelated(fullKulaybStory)}
                style={{
                  backgroundColor: isDark ? 'rgba(127, 209, 174, 0.16)' : '#E8F8F2',
                  borderColor: isDark ? 'rgba(127, 209, 174, 0.4)' : '#9FE8CC',
                  color: tokens.deepAccent,
                }}
                className="w-full p-3 rounded-2xl border shadow-2xs hover:opacity-95 transition-all cursor-pointer flex items-center justify-between gap-2.5 text-start"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    style={{ backgroundColor: tokens.primaryMint, color: '#0E5C4D' }}
                    className="px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 inline-flex items-center gap-1"
                  >
                    <BookOpen size={10} />
                    <span>{localizedFullStory.typeLabel || 'قصة'}</span>
                  </span>
                  <span className="text-xs sm:text-sm font-bold truncate font-['Cairo',sans-serif]">
                    {localizedFullStory.name}
                  </span>
                </div>
                <span className="text-[11px] font-bold shrink-0 inline-flex items-center gap-1">
                  <span>{t('map.readFullStory') || 'اقرأ القصة الكاملة'}</span>
                  <ArrowLeft size={13} />
                </span>
              </button>
            </div>
          );
        })()}

        {/* Cross-link: Mint banner card under the summary */}
        {relatedCivilization && (
          <div className="pt-2 px-1 max-w-md mx-auto">
            <button
              type="button"
              onClick={() => onSelectCivilization && onSelectCivilization(relatedCivilization.id)}
              style={{
                backgroundColor: isDark ? 'rgba(127, 209, 174, 0.15)' : '#E6F8F0',
                borderColor: isDark ? 'rgba(127, 209, 174, 0.4)' : '#A7E5C8',
                color: isDark ? '#A7E5C8' : '#0B5545',
              }}
              className="w-full p-3 sm:p-3.5 rounded-2xl border shadow-xs hover:scale-[1.01] active:scale-98 transition-all cursor-pointer flex items-center justify-between gap-3 text-start group"
              aria-label={`${t('article.relatedCivLabel')}: ${relatedCivilization.name}`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  style={{
                    backgroundColor: isDark ? 'rgba(127, 209, 174, 0.25)' : '#D0F3E4',
                    color: tokens.deepAccent,
                  }}
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border border-current/20"
                >
                  <Landmark size={18} />
                </div>
                <div className="text-start min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold font-['Cairo',sans-serif]">
                      {t('article.relatedCivLabel')}
                    </span>
                    <span
                      style={{ color: tokens.deepAccent }}
                      className="text-xs font-bold font-['Aref_Ruqaa',serif] truncate"
                    >
                      {relatedCivilization.name}
                    </span>
                  </div>
                  <span
                    style={{ color: tokens.textSecondary }}
                    className="text-[11px] block truncate opacity-85"
                  >
                    {relatedCivilization.era || t('common.undated')} • {relatedCivilization.region ?? ''}
                  </span>
                </div>
              </div>

              <div
                style={{ color: tokens.deepAccent }}
                className={`transform transition-transform shrink-0 p-1 ${
                  dir === 'ltr' ? 'group-hover:translate-x-1' : 'group-hover:-translate-x-1'
                }`}
              >
                <ArrowLeft size={16} className={dir === 'ltr' ? 'rotate-180' : ''} />
              </div>
            </button>
          </div>
        )}
      </div>

      {/* 4. AccessPolicy Gate / Caution Bar + Body Narrative Card */}
      {(() => {
        const accessState = ContentRepo.resolveAccess(
          {
            sensitive: Boolean(rawEntry.sensitive),
            status: rawEntry.status ?? 'COMPLETE',
            collection: rawEntry.isLongForm ? 'LONGFORM' : 'MYTHS',
            access: isDeepStoryPremium ? 'PREMIUM_TEASER' : rawEntry.isPremium ? 'PREMIUM' : 'FREE',
            caution: rawEntry.caution,
          },
          effectivePremium,
          sensitiveConfirmed
        );
        const cautionText = typeof rawEntry.caution === 'string' ? rawEntry.caution.trim() : '';

        if (accessState.type === 'Blocked') {
          return (
            <Card
              data-testid="article-sensitive-gate"
              variant="white"
              elevation="subtle"
              className="p-5 sm:p-6 rounded-[22px] border-2 space-y-4 text-center"
              style={{
                backgroundColor: isDark ? 'rgba(142, 123, 232, 0.12)' : '#F5F2FD',
                borderColor: isDark ? 'rgba(142, 123, 232, 0.45)' : 'rgba(142, 123, 232, 0.4)',
              }}
            >
              <div
                style={{
                  backgroundColor: isDark ? 'rgba(142, 123, 232, 0.25)' : '#FFFFFF',
                  color: isDark ? '#D5C8F7' : '#583696',
                }}
                className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center border border-black/5 shadow-2xs"
              >
                <ShieldAlert size={24} />
              </div>
              <div className="space-y-1.5">
                <h2
                  style={{ color: isDark ? '#E9E1FC' : '#3B2269' }}
                  className="font-['Aref_Ruqaa',serif] text-lg font-bold"
                >
                  {accessState.reason}
                </h2>
                <p
                  style={{ color: tokens.textSecondary }}
                  className="text-xs font-['Cairo',sans-serif] leading-relaxed max-w-md mx-auto"
                >
                  {t('azama.sensitiveGateHint')}
                </p>
              </div>
              <button
                type="button"
                data-testid="article-sensitive-confirm"
                onClick={() => setSensitiveConfirmed(true)}
                style={{
                  backgroundColor: tokens.deepAccent,
                  color: isDark ? '#0B2420' : '#FFFFFF',
                }}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-xs sm:text-sm font-bold shadow-xs hover:opacity-90 active:scale-95 transition-all cursor-pointer min-h-[44px]"
              >
                <Eye size={16} />
                <span>{t('azama.sensitiveGate')}</span>
              </button>
            </Card>
          );
        }

        return (
          <>
            {cautionText && (
              <div
                data-testid="article-caution-bar"
                role="note"
                style={{
                  backgroundColor: isDark ? 'rgba(74, 144, 217, 0.16)' : '#E8F1FB',
                  borderColor: '#4A90D9',
                  color: isDark ? '#DDF3EC' : '#0E5C4D',
                }}
                className="p-3.5 rounded-[18px] border-2 flex items-start gap-2.5 text-start shadow-2xs"
              >
                <Info size={18} strokeWidth={2.1} style={{ color: '#4A90D9' }} className="shrink-0 mt-0.5" />
                <p className="text-xs sm:text-sm font-bold leading-relaxed font-['Cairo',sans-serif]">
                  {cautionText}
                </p>
              </div>
            )}

      {isModularStory ? (
        <StructuredStoryReader
          storyId={resolvedEntryId}
          storyTitle={entry.name ?? ''}
          lang={lang}
          effectivePremium={effectivePremium}
          subDetails={{
            price: subDetails?.price || '$2.99',
            period: subDetails?.period || t('subscription.monthly'),
          }}
          bodyTextSizeClass={bodyTextSizeClass}
          initialChapterIndex={initialChapterIndex}
          initialParagraphIndex={initialParagraphIndex}
          initialPartId={initialPartId}
          onOpenSubscription={onOpenSubscription}
          onPremiumChange={(active) => {
            setLocalHasPremiumMonthly(active);
            setSubDetails(storage.getSubscriptionDetails());
            onPremiumChange?.(active);
          }}
          onEntityClick={handleOpenEntityRecord}
          onToast={showToast}
          onFocusModeChange={setIsReaderFocusMode}
          ttsState={activeSpeechState}
          ttsCurrentIndex={activeCurrentIndex}
          ttsActiveBlockIndex={activeBlockIdx}
          followAlong={geminiReader.followAlong}
          chapterPlayerBar={
            <SpeechReaderBar
              mode={playerMode}
              state={activeSpeechState}
              isPreparing={geminiReader.isPreparing}
              isMergedPlayback={geminiReader.isMergedPlayback}
              errorState={geminiReader.errorState}
              onRetryChunk={geminiReader.retryFailedChunk}
              onDismissError={geminiReader.clearError}
              fallbackNotice={geminiReader.fallbackNotice}
              onDismissFallbackNotice={geminiReader.dismissFallbackNotice}
              speed={activeSpeechSpeed}
              speechLang={modularSpeechLang}
              isSupported={isSupported || playerMode === 'neural'}
              elapsedSeconds={geminiReader.elapsedSeconds}
              totalEstimatedSeconds={geminiReader.totalEstimatedSeconds}
              readyChunksCount={geminiReader.readyChunksCount}
              currentIndex={activeCurrentIndex}
              totalItems={activeTotalItems}
              onSeekToTime={playerMode === 'neural' ? geminiReader.seekToTime : undefined}
              followAlong={geminiReader.followAlong}
              onToggleFollowAlong={geminiReader.setFollowAlong}
              autoPlayNextChapter={geminiReader.autoPlayNextChapter}
              onToggleAutoPlayNextChapter={geminiReader.setAutoPlayNextChapter}
              showAutoPlayNext
              sleepTimerMinutes={activeSleepTimerMinutes}
              sleepRemainingSeconds={activeSleepRemainingSeconds}
              preferredVoice={geminiReader.preferredVoice}
              onChangeVoice={handleChangeGeminiVoice}
              onPlayPause={handleToggleSpeech}
              onStop={handleStopAudio}
              onSkipPrev={handleSkipPrevAudio}
              onSkipNext={handleSkipNextAudio}
              onChangeSpeed={handleChangeSpeedAudio}
              onChangeSleepTimer={handleChangeSleepTimerAudio}
              activePartLabel={
                activeModularChapterState.activePart?.hasTwoParts
                  ? activeModularChapterState.activePart.label
                  : undefined
              }
              showListenBothParts={Boolean(activeModularChapterState.activePart?.hasTwoParts)}
              onListenBothParts={handleListenBothParts}
            />
          }
          onStartFromBlock={handleStartModularFromBlock}
          onManualChapterChange={handleStopAudio}
          onPlaySpeechQueue={handlePlayModularSpeechQueue}
          onActiveChapterSync={handleSyncModularChapter}
          storyGalleryItems={articleGalleryItems}
        />
      ) : (
      <Card
        variant="white"
        elevation="card"
        padded={false}
        className="rounded-[20px] px-4 py-5 space-y-4 text-start"
      >
        <div
          style={{ borderColor: tokens.borderSubtle }}
          className="border-b pb-3"
        >
          <h2
            style={{ color: tokens.deepAccent }}
            className="font-['Aref_Ruqaa',serif] text-xl font-bold m-0"
          >
            {t('article.narrativeTitle')}
          </h2>
        </div>

        {(Array.isArray(entry.blocks) && entry.blocks.length > 0) || safeBody.length > 0 ? (
          <div
            style={{ color: tokens.textPrimary }}
            className="prose-chapter-body reader-body-text font-['Cairo',sans-serif]"
          >
            {Array.isArray(entry.blocks) && entry.blocks.length > 0
              ? groupProseRuns(
                  isSingleBodyLocked ? entry.blocks.slice(0, 1) : entry.blocks,
                  (blk) => blk.type !== 'note' && blk.type !== 'verse'
                ).map((group, groupIdx) => {
                  if (group.kind === 'prose') {
                    const isFirstRun = groupIdx === 0;
                    return (
                      <p
                        key={`prose-${groupIdx}`}
                        style={{ color: tokens.textPrimary }}
                        className={`prose-flow${isFirstRun ? ' prose-flow-first' : ''}`}
                      >
                        {group.items.map(({ item: blk, index }, segIdx) => {
                          const isActiveTts = activeSpeechState !== 'idle' && activeBlockIdx === index;
                          return (
                            <React.Fragment key={index}>
                              {segIdx > 0 && ' '}
                              <span
                                ref={(el) => {
                                  bodyParagraphRefs.current[index] = el;
                                }}
                                data-testid={`article-body-paragraph-${index}`}
                                data-block-type="p"
                                data-active-tts={isActiveTts ? 'true' : 'false'}
                                {...makeArticleLongPressHandlers(index)}
                                style={
                                  isActiveTts
                                    ? {
                                        color: tokens.textPrimary,
                                        backgroundColor: isDark ? 'rgba(127, 209, 174, 0.24)' : '#DCF5EA',
                                      }
                                    : { color: tokens.textPrimary }
                                }
                                className={
                                  isActiveTts
                                    ? 'prose-inline-segment prose-inline-tts-active select-text'
                                    : 'prose-inline-segment select-text'
                                }
                              >
                                {blk.text ?? ''}
                              </span>
                            </React.Fragment>
                          );
                        })}
                      </p>
                    );
                  }

                  const { item: blk, index } = group;
                  const isActiveTts = activeSpeechState !== 'idle' && activeBlockIdx === index;
                  if (blk.type === 'note') {
                    return (
                      <div
                        role="note"
                        key={index}
                        ref={(el) => {
                          bodyParagraphRefs.current[index] = el;
                        }}
                        data-testid={`article-body-paragraph-${index}`}
                        data-block-type="note"
                        data-active-tts={isActiveTts ? 'true' : 'false'}
                        {...makeArticleLongPressHandlers(index)}
                        style={{
                          marginBottom: '1.15em',
                          backgroundColor: isActiveTts
                            ? isDark
                              ? 'rgba(74, 144, 217, 0.24)'
                              : '#D9EAFB'
                            : isDark
                            ? 'rgba(74, 144, 217, 0.1)'
                            : '#F2F7FD',
                          borderColor: isActiveTts
                            ? tokens.coolBlueAccent
                            : isDark
                            ? 'rgba(74, 144, 217, 0.36)'
                            : 'rgba(74, 144, 217, 0.35)',
                        }}
                        className={`rounded-2xl p-3.5 sm:p-4 border transition-all select-text space-y-1.5 ${
                          isActiveTts ? 'ring-2 ring-[#7FD1AE]/70 shadow-2xs' : ''
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <Info size={14} style={{ color: tokens.coolBlueAccent }} className="shrink-0" />
                          <span
                            style={{ color: tokens.coolBlueAccent }}
                            className="text-xs font-bold font-['Cairo',sans-serif]"
                          >
                            {t('story.narrationDifferenceLabel') || 'اختلاف الروايات'}
                          </span>
                        </div>
                        <p className={`text-start ${bodyTextSizeClass}`}>
                          {blk.text ?? ''}
                        </p>
                      </div>
                    );
                  }
                  const verseLines = Array.isArray(blk.lines) && blk.lines.length > 0 ? blk.lines : [blk.text ?? ''];
                  return (
                    <div
                      key={index}
                      ref={(el) => {
                        bodyParagraphRefs.current[index] = el;
                      }}
                      data-testid={`article-body-paragraph-${index}`}
                      data-block-type="verse"
                      data-active-tts={isActiveTts ? 'true' : 'false'}
                      {...makeArticleLongPressHandlers(index)}
                      style={{
                        marginBottom: '1.15em',
                        backgroundColor: isActiveTts
                          ? isDark
                            ? 'rgba(127, 209, 174, 0.22)'
                            : '#DCF5EA'
                          : isDark
                          ? 'rgba(127, 209, 174, 0.08)'
                          : '#F6FBF9',
                        borderColor: isActiveTts ? tokens.deepAccent : tokens.borderSubtle,
                      }}
                      className={`rounded-2xl p-3.5 border text-center space-y-1 transition-all select-text ${
                        isActiveTts ? 'ring-2 ring-[#7FD1AE]/70 shadow-2xs' : ''
                      }`}
                    >
                      {verseLines.map((line, lIdx) => (
                        <p key={lIdx} className={`font-['Cairo',sans-serif] ${bodyTextSizeClass}`}>
                          {line}
                        </p>
                      ))}
                    </div>
                  );
                })
              : (
                  <p style={{ color: tokens.textPrimary }} className="prose-flow prose-flow-first">
                    {(isSingleBodyLocked ? safeBody.slice(0, 1) : safeBody).map((paragraph, index) => {
                      const isActiveTts = activeSpeechState !== 'idle' && activeBlockIdx === index;
                      return (
                        <React.Fragment key={index}>
                          {index > 0 && ' '}
                          <span
                            ref={(el) => {
                              bodyParagraphRefs.current[index] = el;
                            }}
                            data-testid={`article-body-paragraph-${index}`}
                            data-block-type="p"
                            data-active-tts={isActiveTts ? 'true' : 'false'}
                            {...makeArticleLongPressHandlers(index)}
                            style={
                              isActiveTts
                                ? {
                                    color: tokens.textPrimary,
                                    backgroundColor: isDark ? 'rgba(127, 209, 174, 0.24)' : '#DCF5EA',
                                  }
                                : { color: tokens.textPrimary }
                            }
                            className={
                              isActiveTts
                                ? 'prose-inline-segment prose-inline-tts-active select-text'
                                : 'prose-inline-segment select-text'
                            }
                          >
                            {paragraph ?? ''}
                          </span>
                        </React.Fragment>
                      );
                    })}
                  </p>
                )}

            {articleParagraphMenu !== null && (
              <div
                data-testid="article-paragraph-menu-backdrop"
                onClick={() => setArticleParagraphMenu(null)}
                className="fixed inset-0 z-50 bg-black/25 flex items-end sm:items-center justify-center p-4"
              >
                <div
                  data-testid="article-paragraph-menu"
                  dir={dir}
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    backgroundColor: tokens.card,
                    borderColor: tokens.border,
                    color: tokens.textPrimary,
                  }}
                  className="w-full max-w-xs rounded-2xl border shadow-xl p-2 space-y-1.5"
                >
                  <button
                    type="button"
                    data-testid="article-menu-listen-from-here"
                    onClick={() => {
                      const idx = articleParagraphMenu.blockIndex;
                      setArticleParagraphMenu(null);
                      storage.setLastReadChapter({
                        mythId: entry.id,
                        mythName: entry.name ?? '',
                        chapterIndex: 0,
                        chapterTitle: entry.typeLabel ?? '',
                        progressPercent: Math.round(readingProgress),
                        paragraphIndex: idx,
                        timestamp: Date.now(),
                      });
                      if (!isWebSpeechActiveNow && geminiReader.state !== 'idle') {
                        geminiReader.seekToParagraph(idx);
                        return;
                      }
                      const plan = buildStandardArticleTtsPlan(false);
                      if (plan.chunks.length === 0) return;
                      geminiReader.playChapter(plan, {
                        startBlockIndex: idx,
                        langOverride: lang,
                        metadata: {
                          storyTitle: entry.name ?? '',
                          chapterTitle: entry.typeLabel ?? '',
                          narratorLabel:
                            geminiReader.preferredVoice === 'female'
                              ? t('speech.genderWoman')
                              : t('speech.genderMan'),
                        },
                      });
                    }}
                    style={{
                      backgroundColor: tokens.primaryMint,
                      color: '#0E5C4D',
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer min-h-[44px]"
                  >
                    <Headphones size={15} />
                    <span>{t('story.startListeningFromHere')}</span>
                  </button>

                  <button
                    type="button"
                    data-testid="article-menu-save-spot"
                    onClick={() => {
                      const idx = articleParagraphMenu.blockIndex;
                      setArticleParagraphMenu(null);
                      storage.setLastReadChapter({
                        mythId: entry.id,
                        mythName: entry.name ?? '',
                        chapterIndex: 0,
                        chapterTitle: entry.typeLabel ?? '',
                        progressPercent: Math.round(readingProgress),
                        paragraphIndex: idx,
                        timestamp: Date.now(),
                      });
                      showToast(t('story.paragraphSaved'));
                    }}
                    style={{
                      backgroundColor: tokens.surface,
                      color: tokens.deepAccent,
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer min-h-[44px]"
                  >
                    <Bookmark size={15} />
                    <span>{t('story.saveReadingSpot')}</span>
                  </button>
                </div>
              </div>
            )}

            {isSingleBodyLocked && (
              <div
                data-testid="single-body-paywall-card"
                style={{
                  backgroundColor: isDark ? 'rgba(74, 144, 217, 0.14)' : '#E8F1FB',
                  borderColor: '#4A90D9',
                }}
                className="p-4 sm:p-5 rounded-2xl border space-y-3 text-start mt-2"
              >
                <div className="flex items-start gap-2.5">
                  <Lock size={20} style={{ color: '#4A90D9' }} className="shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        style={{ backgroundColor: '#4A90D9', color: '#FFFFFF' }}
                        className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                      >
                        Premium
                      </span>
                      <span
                        style={{ color: isDark ? '#9FE8CC' : '#0E5C4D' }}
                        className="text-xs font-bold"
                      >
                        {t('longForm.freeParagraphBadge')}
                      </span>
                    </div>
                    <p
                      style={{ color: isDark ? '#9FE8CC' : '#0E5C4D' }}
                      className="font-bold text-sm"
                    >
                      {t('longForm.remainingParagraphsLocked', { count: safeBody.length - 1 })}
                    </p>
                  </div>
                </div>

                {canPurchasePremium(resolvedEntryId) ? (
                  <>
                    <ul className="space-y-1.5">
                      {SUBSCRIPTION_BENEFITS.map((benefit, bIdx) => (
                        <li
                          key={benefit}
                          style={{ color: tokens.textPrimary }}
                          className="flex items-center gap-2 text-xs font-semibold"
                        >
                          <CheckCircle2 size={15} style={{ color: '#3DDC97' }} className="shrink-0" />
                          <span>
                            {bIdx === 0
                              ? t('longForm.benefit1', { defaultValue: benefit })
                              : t('longForm.benefit2', { defaultValue: benefit })}
                          </span>
                        </li>
                      ))}
                    </ul>

                    <p style={{ color: tokens.coolBlueAccent }} className="text-xs font-bold font-mono">
                      {subDetails?.price || '$2.99'} / {subDetails?.period || t('subscription.monthly')}
                    </p>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        data-testid="single-body-subscribe-btn"
                        onClick={handleActivateSingleBodyPremium}
                        style={{
                          backgroundColor: '#4A90D9',
                          color: '#FFFFFF',
                        }}
                        className="px-4 py-2.5 rounded-xl text-xs font-bold shadow-xs hover:opacity-90 cursor-pointer min-h-[44px]"
                      >
                        {t('longForm.subscribeNow')}
                      </button>
                      <button
                        type="button"
                        data-testid="single-body-restore-btn"
                        onClick={handleRestoreSingleBodyPurchases}
                        style={{
                          backgroundColor: tokens.card,
                          borderColor: tokens.border,
                          color: tokens.deepAccent,
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border text-xs font-bold hover:opacity-90 cursor-pointer min-h-[44px]"
                      >
                        <RotateCcw size={14} />
                        <span>{t('longForm.restorePurchases')}</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <p style={{ color: tokens.textSecondary }} className="text-xs leading-relaxed">
                    هذا العمل قيد الإكمال — الشراء غير متاح حتى اكتمال جميع الفصول.
                  </p>
                )}
              </div>
            )}
          </div>
        ) : (
          <div
            style={{
              backgroundColor: tokens.surface,
              borderColor: tokens.borderSubtle,
              color: tokens.textSecondary,
            }}
            className="p-4 rounded-2xl border text-xs sm:text-sm font-['Cairo',sans-serif]"
          >
            {t('article.noStoryYet')}
          </div>
        )}
      </Card>
      )}

      {/* 4.2. Long-Form Premium Chapters, Evidence Pills & Resume Reader (for PARTIAL works or entries without full deepStory chapters) */}
      {!isModularStory && longFormEntry && (useLongFormPartialReader || !(deepStory?.chapters && deepStory.chapters.length > 0)) && (
        <LongFormReaderSection
          entry={longFormEntry}
          bodyTextSizeClass={bodyTextSizeClass}
          isPremiumActive={isPremiumActive}
          onPremiumChange={onPremiumChange}
          onOpenSubscription={onOpenSubscription}
        />
      )}
          </>
        );
      })()}

      {/* 4.5. Deep Story Content for Game Developers & Writers */}
      {deepStory && (!rawEntry.sensitive || sensitiveConfirmed) && (
        <section
          id="deep-story-section"
          data-testid="deep-story-section"
          aria-label={t('article.chapters')}
          className="space-y-6 pt-1 text-start scroll-mt-16"
        >
          {/* Chapters */}
          {visibleDeepChapters.length > 0 ? (
            <div className="space-y-3.5">
              {/* Sticky horizontal chapter chips with word count & reading time */}
              <div
                style={{
                  backgroundColor: isDark ? 'rgba(11, 36, 32, 0.94)' : 'rgba(242, 251, 247, 0.95)',
                  borderColor: tokens.borderSubtle,
                }}
                className="sticky top-1.5 z-30 py-2.5 backdrop-blur-md -mx-4 border-b"
              >
                <div className="relative">
                  {/* Soft fade masks on overflow edges */}
                  <div
                    aria-hidden="true"
                    style={{
                      background: `linear-gradient(to ${dir === 'rtl' ? 'left' : 'right'}, ${isDark ? '#0B2420' : '#F2FBF7'}, transparent)`,
                    }}
                    className="pointer-events-none absolute inset-y-0 start-0 w-4 z-10"
                  />
                  <div
                    aria-hidden="true"
                    style={{
                      background: `linear-gradient(to ${dir === 'rtl' ? 'right' : 'left'}, ${isDark ? '#0B2420' : '#F2FBF7'}, transparent)`,
                    }}
                    className="pointer-events-none absolute inset-y-0 end-0 w-6 z-10"
                  />

                  <div
                    data-testid="deep-story-chapter-navigator"
                    style={{ paddingInline: '16px', scrollPaddingInline: '16px' }}
                    className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1"
                  >
                    <span
                      style={{ color: tokens.textSecondary }}
                      className="text-[11px] font-bold shrink-0 pe-1"
                    >
                      {t('article.chapters')}:
                    </span>
                    {visibleDeepChapters.map((ch, idx) => {
                      const isActive = activeChapterIndex === idx;
                      const chWords = ch.wordCount ?? countWords(ch.text);
                      const chMins = ch.estimatedReadingMinutes ?? Math.max(1, Math.ceil(chWords / 180));
                      const chLocked = isDeepStoryPremium && idx > 0 && ch.isFree !== true && !effectivePremium;
                      const chPct = deepChapterProgressMap[`${resolvedEntryId}:deep-${idx}`] || 0;
                      return (
                        <button
                          key={idx}
                          ref={(el) => {
                            chapterChipRefs.current[idx] = el;
                          }}
                          type="button"
                          data-testid={`deep-chapter-chip-${idx}`}
                          onClick={(e) => {
                            e.currentTarget.scrollIntoView({
                              behavior: 'smooth',
                              block: 'nearest',
                              inline: 'center',
                            });
                            handleScrollToChapter(idx);
                          }}
                          style={{
                            backgroundColor: isActive ? tokens.primaryMint : tokens.card,
                            color: isActive ? '#0E5C4D' : tokens.textSecondary,
                            borderColor: isActive ? 'rgba(14, 92, 77, 0.35)' : tokens.border,
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border shadow-2xs whitespace-nowrap transition-all duration-200 cursor-pointer shrink-0 min-h-[36px]"
                        >
                          <span className="text-[10px] opacity-75">#{idx + 1}</span>
                          <span>{ch.title ?? ''}</span>
                          <span className="text-[10px] font-mono opacity-80">
                            ({t('article.wordsCount', { count: chWords })} • {formatReadingTime(chMins, lang)})
                          </span>
                          {chLocked ? (
                            <Lock size={11} style={{ color: '#4A90D9' }} />
                          ) : chPct >= 100 ? (
                            <CheckCircle2 size={11} style={{ color: '#0E5C4D' }} />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pb-1 flex-wrap">
                <div>
                  <h3
                    style={{ color: tokens.textPrimary }}
                    className="font-['Aref_Ruqaa',serif] text-xl font-bold flex items-center gap-2"
                  >
                    <BookOpen size={20} style={{ color: tokens.primaryMint }} />
                    <span>{t('article.chapters') || 'الحكاية الكاملة'}</span>
                  </h3>
                  {deepStory.title && deepStory.title !== entry.name && (
                    <p
                      data-testid="deep-story-title"
                      style={{ color: tokens.deepAccent }}
                      className="text-sm font-bold font-['Aref_Ruqaa',serif] mt-0.5"
                    >
                      {deepStory.title}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    style={{
                      backgroundColor: tokens.coolBlueTint,
                      color: tokens.coolBlueAccent,
                    }}
                    className="text-[11px] font-bold px-2.5 py-0.5 rounded-full"
                  >
                    {t('article.chaptersCount', { count: visibleDeepChapters.length })}
                  </span>
                  <span
                    style={{
                      backgroundColor: tokens.surface,
                      color: tokens.deepAccent,
                      borderColor: tokens.borderSubtle,
                    }}
                    className="text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full border"
                  >
                    {t('article.wordsCount', { count: deepTotalWords })} • {formatReadingTime(deepTotalMinutes, lang)}
                  </span>
                </div>
              </div>

              {/* Deep Story Progress + Resume Position Card */}
              <Card
                variant="white"
                elevation="subtle"
                padded="md"
                data-testid="deep-story-resume-card"
                className="rounded-[18px] space-y-2.5"
              >
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      style={{
                        backgroundColor: tokens.primaryMint,
                        color: '#0E5C4D',
                      }}
                      className="px-2.5 py-0.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <Sparkles size={11} />
                      <span>{t('library.fullStory') || 'حكاية عميقة'}</span>
                    </span>
                    {isDeepStoryPremium && (
                      <span
                        style={{
                          backgroundColor: '#4A90D9',
                          color: '#FFFFFF',
                        }}
                        className="px-2.5 py-0.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        <span>{t('longForm.premiumPill')}</span>
                      </span>
                    )}
                  </div>
                  <span style={{ color: tokens.deepAccent }} className="text-xs font-bold font-mono">
                    {overallDeepProgress}%
                  </span>
                </div>

                <div
                  style={{ backgroundColor: tokens.borderSubtle }}
                  className="w-full h-1.5 rounded-full overflow-hidden"
                >
                  <div
                    style={{
                      width: `${overallDeepProgress}%`,
                      backgroundColor: tokens.deepAccent,
                    }}
                    className="h-full transition-all duration-300 rounded-full"
                  />
                </div>

                <div className="flex items-center justify-between flex-wrap gap-2 pt-0.5">
                  <div className="text-xs" style={{ color: tokens.textSecondary }}>
                    {deepResumeState ? (
                      <span>
                        {t('longForm.lastPosition')}{' '}
                        <strong style={{ color: tokens.textPrimary }}>
                          {visibleDeepChapters[deepResumeState.lastChapterIndex]?.title ??
                            deepResumeState.lastChapterTitle ??
                            ''}
                        </strong>{' '}
                        ({Number.isFinite(deepResumeState.chapterProgressPercent)
                          ? deepResumeState.chapterProgressPercent
                          : 0}
                        %)
                      </span>
                    ) : (
                      <span>
                        {isDeepStoryPremium
                          ? t('longForm.freeChapterNote')
                          : t('article.chaptersSubtitle')}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    data-testid="deep-story-resume-btn"
                    onClick={() => handleScrollToChapter(deepResumeState?.lastChapterIndex ?? 0)}
                    style={{
                      backgroundColor: tokens.deepAccent,
                      color: isDark ? '#0B2420' : '#FFFFFF',
                    }}
                    className="px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 min-h-[36px]"
                  >
                    <Play size={12} />
                    <span>
                      {deepResumeState
                        ? t('longForm.resume')
                        : isDeepStoryPremium
                        ? t('longForm.startFree')
                        : t('article.fullReadAction')}
                    </span>
                  </button>
                </div>
              </Card>

              <div className="space-y-4">
                {visibleDeepChapters.map((chapter, idx) => {
                  const isChapterLocked =
                    isDeepStoryPremium && idx > 0 && chapter.isFree !== true && !effectivePremium;
                  const chText = chapter.text ?? '';
                  const chEvLabel = chapter.evidenceLabel || deepStory.evidenceLabels?.[0] || '';
                  const chWords = chapter.wordCount ?? countWords(chText);
                  const chMins = chapter.estimatedReadingMinutes ?? Math.max(1, Math.ceil(chWords / 180));
                  const chProgress = deepChapterProgressMap[`${resolvedEntryId}:deep-${idx}`] || 0;

                  return (
                    <React.Fragment key={idx}>
                      <div className="space-y-1.5">
                        {(chEvLabel || chWords > 0) && (
                          <div className="flex items-center justify-between gap-2 px-1">
                            {chEvLabel ? (
                              <span
                                data-testid={`deep-chapter-evidence-${idx}`}
                                style={{
                                  backgroundColor:
                                    chEvLabel.includes('نص قرآني') || chEvLabel.includes('حديث')
                                      ? isDark
                                        ? 'rgba(127, 209, 174, 0.2)'
                                        : 'rgba(127, 209, 174, 0.28)'
                                      : tokens.coolBlueTint,
                                  color:
                                    chEvLabel.includes('نص قرآني') || chEvLabel.includes('حديث')
                                      ? isDark
                                        ? '#9FE8CC'
                                        : '#0E5C4D'
                                      : tokens.coolBlueAccent,
                                  borderColor: tokens.border,
                                }}
                                className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border shadow-2xs"
                              >
                                {localizeEvidenceLabel(chEvLabel, lang)}
                              </span>
                            ) : (
                              <span />
                            )}
                            {chWords > 0 && (
                              <span
                                style={{ color: tokens.textSecondary }}
                                className="text-[11px] font-mono"
                              >
                                {t('article.wordsCount', { count: chWords })} • {formatReadingTime(chMins, lang)}
                              </span>
                            )}
                          </div>
                        )}

                        <Card
                          id={`chapter-${idx}`}
                          variant="white"
                          elevation="card"
                          padded={false}
                          className="rounded-[20px] px-4 py-5 space-y-3.5 text-start scroll-mt-24 transition-all duration-300"
                        >
                          <div
                            style={{ borderColor: tokens.borderSubtle }}
                            className="border-b pb-2 flex items-center justify-between gap-2 flex-wrap"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                style={{ color: tokens.textSecondary }}
                                className="text-[11px] font-mono shrink-0"
                              >
                                #{idx + 1}
                              </span>
                              {isChapterLocked ? (
                                <Lock
                                  size={14}
                                  strokeWidth={1.9}
                                  style={{ color: '#4A90D9' }}
                                  className="shrink-0"
                                  aria-label={t('longForm.lockedBadge')}
                                />
                              ) : (
                                <button
                                  type="button"
                                  data-testid={`deep-copy-chapter-btn-${idx}`}
                                  onClick={() =>
                                    handleCopyDeepChapter(chapter, idx, chEvLabel, isChapterLocked)
                                  }
                                  aria-label={t('article.copyChapter')}
                                  title={t('article.copyChapter')}
                                  style={{
                                    backgroundColor: tokens.surface,
                                    borderColor: tokens.border,
                                    color: tokens.deepAccent,
                                  }}
                                  className="inline-flex items-center justify-center w-8 h-8 rounded-xl border shadow-2xs hover:opacity-85 active:scale-95 transition-all cursor-pointer shrink-0"
                                >
                                  {copiedDeepChapterIdx === idx ? (
                                    <Check size={15} strokeWidth={1.9} style={{ color: tokens.deepAccent }} />
                                  ) : (
                                    <Copy size={15} strokeWidth={1.9} />
                                  )}
                                </button>
                              )}
                              <h4
                                style={{ color: tokens.deepAccent }}
                                className="font-['Aref_Ruqaa',serif] text-lg sm:text-xl font-bold leading-snug"
                              >
                                {chapter.title ?? ''}
                              </h4>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {isDeepStoryPremium && (
                                <span
                                  style={{
                                    backgroundColor:
                                      idx === 0 || chapter.isFree === true
                                        ? 'rgba(127, 209, 174, 0.25)'
                                        : '#4A90D9',
                                    color:
                                      idx === 0 || chapter.isFree === true
                                        ? tokens.deepAccent
                                        : '#FFFFFF',
                                  }}
                                  className="px-2.5 py-0.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1"
                                >
                                  {idx === 0 || chapter.isFree === true ? (
                                    <>
                                      <Sparkles size={11} />
                                      <span>{t('longForm.freeChapterBadge')}</span>
                                    </>
                                  ) : !isChapterLocked ? (
                                    <>
                                      <CheckCircle2 size={11} />
                                      <span>{t('longForm.unlockedBadge')}</span>
                                    </>
                                  ) : (
                                    <>
                                      <Lock size={11} strokeWidth={1.9} />
                                      <span>{t('longForm.lockedBadge')}</span>
                                    </>
                                  )}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Per-chapter progress bar */}
                          {!isChapterLocked && chProgress > 0 && (
                            <div className="space-y-1">
                              <div
                                className="flex items-center justify-between text-[11px]"
                                style={{ color: tokens.textSecondary }}
                              >
                                <span>{t('longForm.chapterProgress')}</span>
                                <span className="font-mono font-bold">{chProgress}%</span>
                              </div>
                              <div
                                style={{ backgroundColor: tokens.borderSubtle }}
                                className="w-full h-1.5 rounded-full overflow-hidden"
                              >
                                <div
                                  style={{
                                    width: `${chProgress}%`,
                                    backgroundColor: tokens.primaryMint,
                                  }}
                                  className="h-full rounded-full transition-all"
                                />
                              </div>
                            </div>
                          )}

                          {isChapterLocked ? (
                            <div
                              data-testid={`deep-chapter-paywall-${idx}`}
                              style={{
                                backgroundColor: isDark ? 'rgba(74, 144, 217, 0.14)' : '#E8F1FB',
                                borderColor: '#4A90D9',
                              }}
                              className="p-4 rounded-2xl border space-y-3"
                            >
                              <div
                                className="flex items-center gap-2 text-xs sm:text-sm font-bold"
                                style={{ color: tokens.textPrimary }}
                              >
                                <Lock size={16} strokeWidth={1.9} style={{ color: '#4A90D9' }} />
                                <span>{t('longForm.chapter2LockTitle')}</span>
                              </div>
                              {canPurchasePremium(resolvedEntryId) ? (
                                <>
                                  <ul className="space-y-1.5">
                                    {SUBSCRIPTION_BENEFITS.map((benefit, bIdx) => (
                                      <li
                                        key={benefit}
                                        style={{ color: tokens.textPrimary }}
                                        className="flex items-center gap-2 text-xs font-medium"
                                      >
                                        <CheckCircle2
                                          size={14}
                                          style={{ color: '#3DDC97' }}
                                          className="shrink-0"
                                        />
                                        <span>
                                          {t(`longForm.benefit${bIdx + 1}`, { defaultValue: benefit })}
                                        </span>
                                      </li>
                                    ))}
                                  </ul>

                                  <div
                                    className="text-xs font-bold font-mono"
                                    style={{ color: '#4A90D9' }}
                                  >
                                    {subDetails?.price || '$2.99'} / {t('subscription.monthly')} (
                                    {subDetails?.productId ?? 'premium_monthly'})
                                  </div>

                                  <div className="flex items-center gap-2 flex-wrap">
                                    <button
                                      type="button"
                                      data-testid={`deep-chapter-subscribe-btn-${idx}`}
                                      onClick={handleActivateSingleBodyPremium}
                                      style={{ backgroundColor: '#4A90D9', color: '#FFFFFF' }}
                                      className="flex-1 px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer hover:opacity-90 min-h-[42px]"
                                    >
                                      {t('longForm.subscribeNow') || 'اشترك الآن'}
                                    </button>
                                    <button
                                      type="button"
                                      data-testid={`deep-chapter-restore-btn-${idx}`}
                                      onClick={handleRestoreSingleBodyPurchases}
                                      style={{
                                        backgroundColor: tokens.card,
                                        color: isDark ? '#7FB2E8' : '#4A90D9',
                                        borderColor: '#4A90D9',
                                      }}
                                      className="flex-1 px-4 py-2.5 rounded-xl border text-xs font-bold cursor-pointer hover:opacity-90 min-h-[42px] inline-flex items-center justify-center gap-1.5"
                                    >
                                      <RotateCcw size={13} />
                                      <span>{t('longForm.restorePurchases') || 'استعادة المشتريات'}</span>
                                    </button>
                                  </div>
                                </>
                              ) : (
                                <span
                                  style={{ color: tokens.textSecondary }}
                                  className="text-[11px] font-semibold"
                                >
                                  غير متاح للشراء حتى اكتمال العمل
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="space-y-3">
                              <div
                                style={{ color: tokens.textPrimary }}
                                className="prose-chapter-body reader-body-text font-['Cairo',sans-serif]"
                              >
                                {chText.includes('[إعادة تخيل أدبي]') ? (
                                  <>
                                    <p style={{ color: tokens.textPrimary }} className="prose-flow prose-flow-first">
                                      {chText.split('[إعادة تخيل أدبي]')[0].trimEnd()}
                                    </p>
                                    <div
                                      style={{
                                        backgroundColor: tokens.coolBlueTint,
                                        borderColor: tokens.border,
                                      }}
                                      className="p-3.5 rounded-2xl border space-y-1.5"
                                    >
                                      <span
                                        style={{ color: tokens.coolBlueAccent }}
                                        className="inline-block text-[11px] font-bold"
                                      >
                                        [إعادة تخيل أدبي]
                                      </span>
                                      <p style={{ color: tokens.textPrimary }} className="prose-flow">
                                        {chText
                                          .split('[إعادة تخيل أدبي]')
                                          .slice(1)
                                          .join('[إعادة تخيل أدبي]')
                                          .trim()}
                                      </p>
                                    </div>
                                  </>
                                ) : (
                                  <p style={{ color: tokens.textPrimary }} className="prose-flow prose-flow-first">
                                    {chText || t('article.noStoryYet')}
                                  </p>
                                )}
                              </div>

                              <div className="flex items-center justify-end gap-2 pt-1">
                                <button
                                  type="button"
                                  data-testid={`deep-chapter-complete-btn-${idx}`}
                                  onClick={() =>
                                    handleMarkDeepChapterProgress(idx, chapter.title ?? '', 100)
                                  }
                                  style={{
                                    backgroundColor:
                                      chProgress >= 100 ? tokens.primaryMint : tokens.surface,
                                    color: tokens.deepAccent,
                                    borderColor: tokens.border,
                                  }}
                                  className="px-3.5 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <CheckCircle2 size={13} />
                                  <span>
                                    {chProgress >= 100
                                      ? t('longForm.completed100')
                                      : t('longForm.markComplete')}
                                  </span>
                                </button>
                              </div>
                            </div>
                          )}

                          {!isChapterLocked && chapter.source && (
                            <div
                              style={{
                                borderColor: tokens.borderSubtle,
                                color: tokens.textSecondary,
                              }}
                              className="pt-2.5 border-t text-[11px] font-['Cairo',sans-serif] flex items-center justify-between gap-2"
                            >
                              <span>
                                {t('article.sourceLabel')}{' '}
                                <strong style={{ color: tokens.deepAccent }}>{chapter.source}</strong>
                              </span>
                            </div>
                          )}
                        </Card>
                      </div>

                      {/* Ornamental divider between chapters */}
                      {idx < visibleDeepChapters.length - 1 && (
                      <div className="flex items-center justify-center my-3 gap-3" aria-hidden="true">
                        <div
                          style={{
                            background: `linear-gradient(to left, transparent, ${tokens.borderSubtle}, transparent)`,
                          }}
                          className="h-px flex-1 max-w-[80px]"
                        />
                        <div className="flex items-center gap-1.5 opacity-80" style={{ color: tokens.deepAccent }}>
                          <span style={{ backgroundColor: tokens.primaryMint }} className="w-1 h-1 rounded-full" />
                          <span className="text-xs font-serif inline-block">❦</span>
                          <span style={{ backgroundColor: tokens.primaryMint }} className="w-1 h-1 rounded-full" />
                        </div>
                        <div
                          style={{
                            background: `linear-gradient(to right, transparent, ${tokens.borderSubtle}, transparent)`,
                          }}
                          className="h-px flex-1 max-w-[80px]"
                        />
                      </div>
                    )}
                  </React.Fragment>
                  );
                })}
              </div>
            </div>
          ) : !hasLongFormChapters && (
            <Card
              variant="white"
              elevation="subtle"
              className="p-4 rounded-[20px] text-xs font-['Cairo',sans-serif]"
            >
              <span style={{ color: tokens.textSecondary }}>{t('civ.noChaptersYet')}</span>
            </Card>
          )}

          {/* Section "من المصادر" */}
          {Array.isArray(deepStory.quotes) && deepStory.quotes.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between pb-1">
                <h3
                  style={{ color: tokens.textPrimary }}
                  className="font-['Aref_Ruqaa',serif] text-xl font-bold flex items-center gap-2"
                >
                  <Scroll size={20} style={{ color: tokens.coolBlueAccent }} />
                  <span>{t('article.quotes') || 'من المصادر'}</span>
                </h3>
                <span
                  style={{ color: tokens.textSecondary }}
                  className="text-[11px]"
                >
                  {t('article.quotesSubtitle')}
                </span>
              </div>

              <div className="space-y-3">
                {deepStory.quotes.map((quote, idx) => {
                  const qType = quote?.type || 'نص حرفي';
                  const qText = quote?.text ?? '';
                  const qSource = quote?.source || t('common.unknownAuthor');
                  const isLiteral =
                    qType === 'نص حرفي' ||
                    qType === localizeEvidenceLabel('نص حرفي', lang);
                  return (
                    <Card
                      key={idx}
                      variant="white"
                      elevation="subtle"
                      padded={false}
                      className="rounded-[18px] px-4 py-4 space-y-3 relative overflow-hidden"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          style={{
                            backgroundColor: isLiteral ? (isDark ? 'rgba(127, 209, 174, 0.2)' : 'rgba(127, 209, 174, 0.25)') : tokens.coolBlueTint,
                            color: isLiteral ? (isDark ? tokens.deepAccent : '#0E5C4D') : tokens.coolBlueAccent,
                            borderColor: isLiteral ? 'rgba(127, 209, 174, 0.4)' : tokens.border,
                          }}
                          className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border shadow-2xs"
                        >
                          {localizeEvidenceLabel(qType, lang)}
                        </span>

                        {/* Copy button that copies: quote text + " — " + source */}
                        <button
                          type="button"
                          onClick={() => handleCopyQuote(qText, qSource, idx)}
                          style={{
                            backgroundColor: tokens.surface,
                            borderColor: tokens.border,
                            color: copiedQuoteIdx === idx ? tokens.deepAccent : tokens.textSecondary,
                          }}
                          className="p-1 px-2.5 rounded-lg border text-xs flex items-center gap-1 hover:opacity-80 transition-colors cursor-pointer min-h-[32px]"
                          title={t('article.copyQuote')}
                          aria-label={t('article.copyQuote')}
                        >
                          {copiedQuoteIdx === idx ? (
                            <>
                              <Check size={13} style={{ color: tokens.deepAccent }} />
                              <span className="text-[11px] font-bold">{t('article.copiedBadge')}</span>
                            </>
                          ) : (
                            <>
                              <Copy size={13} />
                              <span className="text-[11px]">{t('common.copy')}</span>
                            </>
                          )}
                        </button>
                      </div>

                      <blockquote
                        style={{
                          color: tokens.textPrimary,
                          borderInlineStartColor: isLiteral ? tokens.primaryMint : tokens.coolBlueAccent,
                        }}
                        className={`ps-3.5 border-s-2 reader-body-text font-['Cairo',sans-serif] ${bodyTextSizeClass} text-start font-normal`}
                      >
                        {qText}
                      </blockquote>

                      <div
                        style={{
                          borderColor: tokens.borderSubtle,
                          color: tokens.textSecondary,
                        }}
                        className="pt-2 border-t flex items-center justify-between text-xs"
                      >
                        <span className="font-['Cairo',sans-serif] font-medium">
                          {t('article.sourceLabel')} <strong style={{ color: tokens.deepAccent }}>{qSource}</strong>
                        </span>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Dual-narrative mode (after story content & quotes, before timeline/sources/related entities) */}
      {(!rawEntry.sensitive || sensitiveConfirmed) && renderDualNarrativeSection()}

      {showEvolutionTimeline && (
      <>
      {/* 5. Decorative Divider */}
      <div className="flex items-center justify-center my-6 gap-3" aria-hidden="true">
        <div
          style={{
            background: `linear-gradient(to left, transparent, ${tokens.primaryMint}, ${tokens.deepAccent})`,
          }}
          className="h-px flex-1 max-w-[90px] opacity-60"
        />
        <div className="flex items-center gap-1.5" style={{ color: tokens.deepAccent }}>
          <span style={{ backgroundColor: tokens.primaryMint }} className="w-1.5 h-1.5 rounded-full" />
          <span className="text-sm font-serif inline-block">◆</span>
          <span style={{ backgroundColor: tokens.primaryMint }} className="w-1.5 h-1.5 rounded-full" />
        </div>
        <div
          style={{
            background: `linear-gradient(to right, transparent, ${tokens.primaryMint}, ${tokens.deepAccent})`,
          }}
          className="h-px flex-1 max-w-[90px] opacity-60"
        />
      </div>

      {/* 6. Timeline: 3-Node Slider (only rendered when >= 2 distinct verified eras exist) */}
      <div data-testid="article-evolution-timeline" className="space-y-3">
        <div className="flex items-center justify-between">
          <h3
            style={{ color: tokens.textPrimary }}
            className="font-['Aref_Ruqaa',serif] text-lg font-bold flex items-center gap-2"
          >
            <Clock size={18} style={{ color: tokens.coolBlueAccent }} />
            <span>{t('article.timeline')}</span>
          </h3>
          <span style={{ color: tokens.textSecondary }} className="text-[11px]">
            {t('article.timelineSub')}
          </span>
        </div>

        <div
          style={{
            backgroundColor: tokens.card,
            borderColor: tokens.border,
          }}
          className="px-4 py-4 rounded-[18px] border shadow-xs space-y-4"
        >
          <div className="relative grid grid-cols-3 items-start">
            {/* Inactive remainder track (#DDEEE6) */}
            <div
              style={{
                backgroundColor: isDark ? 'rgba(221, 238, 230, 0.2)' : '#DDEEE6',
                right: '16.6667%',
                left: '16.6667%',
                top: '18px',
              }}
              className="absolute h-1 rounded-full z-0"
            />

            {/* Filled active connector segment up to active node (#4A90D9) */}
            <div
              className="absolute h-1 rounded-full transition-all duration-200 z-0"
              style={{
                backgroundColor: '#4A90D9',
                top: '18px',
                ...(dir === 'rtl' ? { right: '16.6667%' } : { left: '16.6667%' }),
                width: activeEraIndex === 0 ? '0%' : activeEraIndex === 1 ? '33.3333%' : '66.6667%',
              }}
            />

            {eras.map((era) => {
              const isActive = activeEra === era;
              const nodeNum =
                lang === 'ar'
                  ? era === 'جاهلية'
                    ? '١'
                    : era === 'صدر الإسلام'
                    ? '٢'
                    : '٣'
                  : era === 'جاهلية'
                  ? '1'
                  : era === 'صدر الإسلام'
                  ? '2'
                  : '3';

              return (
                <button
                  key={era}
                  type="button"
                  onClick={() => setActiveEra(era)}
                  aria-pressed={isActive}
                  className="relative z-10 flex flex-col items-center group cursor-pointer focus:outline-none min-h-[48px]"
                >
                  <div
                    style={{
                      backgroundColor: isActive ? '#4A90D9' : (isDark ? tokens.card : '#FFFFFF'),
                      color: isActive ? '#FFFFFF' : tokens.textSecondary,
                      borderColor: isActive ? '#4A90D9' : (isDark ? tokens.borderSubtle : '#DDEEE6'),
                    }}
                    className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-xs transition-all duration-200 border-2 shadow-sm ${
                      isActive ? 'ring-4 ring-[#4A90D9]/25' : ''
                    }`}
                  >
                    {nodeNum}
                  </div>
                  <span
                    style={{
                      color: isActive ? '#4A90D9' : tokens.textSecondary,
                      fontWeight: isActive ? 700 : 500,
                    }}
                    className="text-xs mt-1.5 font-['Cairo',sans-serif] transition-colors duration-200 leading-none text-center"
                  >
                    {localizeEra(era, lang)}
                  </span>
                </button>
              );
            })}
          </div>

          {activeTimelineNote && (
            <div
              style={{
                backgroundColor: tokens.surface,
                borderColor: tokens.border,
              }}
              className="p-3.5 rounded-xl border text-start transition-all"
            >
              <div
                style={{ color: tokens.coolBlueAccent }}
                className="flex items-center gap-1.5 mb-1 text-xs font-bold"
              >
                <span>{t('article.eraNoteLabel', { era: localizeEra(activeEra, lang) })}</span>
              </div>
              <p
                style={{ color: tokens.textPrimary }}
                className="text-xs sm:text-[13px] leading-relaxed font-['Cairo',sans-serif]"
              >
                {activeTimelineNote}
              </p>
            </div>
          )}
        </div>
      </div>
      </>
      )}

      {/* 7. Sources Section */}
      <div className="space-y-3">
        <h3
          style={{ color: tokens.textPrimary }}
          className="font-['Aref_Ruqaa',serif] text-lg font-bold flex items-center gap-2"
        >
          <BookOpen size={18} style={{ color: tokens.coolBlueAccent }} />
          <span>{t('article.sources')}</span>
        </h3>

        <div className="space-y-2.5">
          {safeSources.length > 0 ? (
            safeSources.map((src, index) => (
              <div
                key={index}
                style={{
                  backgroundColor: tokens.card,
                  borderColor: tokens.border,
                }}
                className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border shadow-xs text-start min-h-[48px]"
              >
                <div className="flex items-center gap-3">
                  <div
                    style={{
                      backgroundColor: tokens.coolBlueTint,
                      color: tokens.coolBlueAccent,
                      borderColor: tokens.borderSubtle,
                    }}
                    className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border"
                  >
                    <BookOpen size={19} strokeWidth={2} />
                  </div>

                  <div className="text-start">
                    <h4
                      style={{ color: tokens.textPrimary }}
                      className="font-bold text-sm font-['Cairo',sans-serif] leading-tight"
                    >
                      {src?.title || entry.name || ''}
                    </h4>
                    <p
                      style={{ color: tokens.textSecondary }}
                      className="text-xs mt-0.5"
                    >
                      {t('article.authorPrefix')} {src?.author || t('common.unknownAuthor')}
                    </p>
                  </div>
                </div>

                <span
                  style={{
                    color: tokens.coolBlueAccent,
                    backgroundColor: tokens.coolBlueTint,
                  }}
                  className="text-[11px] font-mono px-2.5 py-1 rounded-lg shrink-0 font-medium"
                >
                  {src?.year || t('common.undated')}
                </span>
              </div>
            ))
          ) : (
            <div
              style={{
                backgroundColor: tokens.surface,
                borderColor: tokens.borderSubtle,
                color: tokens.textSecondary,
              }}
              className="p-3.5 rounded-2xl border text-xs text-start"
            >
              {t('article.noSourcesYet')}
            </div>
          )}
        </div>
      </div>

      {/* 7.5. Story Entities (resolved strictly via entityIds) */}
      {storyEntities.length > 0 && (
        <section
          data-testid="article-linked-creatures"
          aria-label={t('article.storyEntities') || t('article.linkedCreatures')}
          className="space-y-3 pt-1"
        >
          <div className="flex items-center justify-between gap-2">
            <h3
              style={{ color: tokens.textPrimary }}
              className="font-['Aref_Ruqaa',serif] text-lg font-bold flex items-center gap-2"
            >
              <Sparkles size={18} style={{ color: tokens.deepAccent }} />
              <span>{t('article.storyEntities') || t('article.linkedCreatures')}</span>
            </h3>
            <span style={{ color: tokens.textSecondary }} className="text-[11px]">
              {t('article.storyEntitiesSub') || t('article.linkedCreaturesSub')}
            </span>
          </div>

          <div data-testid="story-linked-entities" className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {storyEntities.map((entityItem) => {
              const legacyCreatureId = getCreatureCatalogIdForEntity(entityItem.id);
              const cultureLabel = entityItem.cultures?.[0]
                ? getCultureLabel(entityItem.cultures[0], lang)
                : '';
              const entityNote = entityItem.note?.[lang] || entityItem.note?.ar;
              return (
                <div
                  key={entityItem.id}
                  role="button"
                  tabIndex={0}
                  data-testid={
                    legacyCreatureId
                      ? `article-creature-${legacyCreatureId}`
                      : `story-entity-${entityItem.id}`
                  }
                  onClick={() => handleOpenEntityRecord(entityItem)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleOpenEntityRecord(entityItem);
                    }
                  }}
                  style={{
                    backgroundColor: tokens.card,
                    borderColor: tokens.border,
                  }}
                  className="flex items-start gap-3 p-3 rounded-2xl border shadow-xs hover:opacity-90 active:scale-[0.99] transition-all cursor-pointer text-start min-h-[84px]"
                >
                  <div
                    style={{
                      backgroundColor: tokens.surface,
                      borderColor: tokens.borderSubtle,
                    }}
                    className="w-16 aspect-[4/5] rounded-xl overflow-hidden shrink-0 border"
                  >
                    <EntityMedia
                      src={resolveArticleEntityImg(entityItem)}
                      alt={getEntityDisplayName(entityItem, lang)}
                      entityId={entityItem.id}
                      entityType={entityItem.type}
                      className="w-full h-full block object-cover object-top"
                      compact
                      loading="lazy"
                      galleryItems={
                        entityItem.prophet === true || entityItem.faceAllowed === false
                          ? []
                          : articleGalleryItems
                      }
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        style={{ color: tokens.textPrimary }}
                        className="font-['Aref_Ruqaa',serif] text-sm font-bold truncate"
                      >
                        {getEntityDisplayName(entityItem, lang)}
                      </span>
                      <span
                        style={{
                          backgroundColor: tokens.coolBlueTint,
                          color: tokens.coolBlueAccent,
                        }}
                        className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                      >
                        {t(`entityTypes.${entityItem.type}`) || entityItem.type}
                      </span>
                    </div>
                    {cultureLabel && (
                      <p style={{ color: tokens.textSecondary }} className="text-[11px] truncate">
                        {cultureLabel}
                      </p>
                    )}
                    {entityNote && (
                      <p
                        style={{ color: tokens.textPrimary }}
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
        </section>
      )}

      {/* 7.8. Related across cultures (built from entities.json related field) */}
      {relatedAcrossCultures.length > 0 && (
        <section
          data-testid="related-across-cultures"
          aria-label={t('article.relatedAcrossCultures') || 'Related across cultures'}
          className="space-y-3 pt-1"
        >
          <div className="flex items-center justify-between gap-2">
            <h3
              style={{ color: tokens.textPrimary }}
              className="font-['Aref_Ruqaa',serif] text-lg font-bold flex items-center gap-2"
            >
              <Compass size={18} style={{ color: tokens.deepAccent }} />
              <span>{t('article.relatedAcrossCultures') || 'Related across cultures'}</span>
            </h3>
            <span style={{ color: tokens.textSecondary }} className="text-[11px]">
              {t('article.relatedAcrossCulturesSub') || `${relatedAcrossCultures.length}`}
            </span>
          </div>

          <div className="flex items-center gap-3 overflow-x-auto pb-2 pt-1 no-scrollbar -mx-1 px-1">
            {relatedAcrossCultures.map((relEntity) => {
              const cultureLabel = relEntity.cultures?.[0]
                ? getCultureLabel(relEntity.cultures[0], lang)
                : '';
              return (
                <div
                  key={relEntity.id}
                  role="button"
                  tabIndex={0}
                  data-testid={`related-entity-${relEntity.id}`}
                  onClick={() => handleOpenEntityRecord(relEntity)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleOpenEntityRecord(relEntity);
                    }
                  }}
                  style={{
                    backgroundColor: tokens.card,
                    borderColor: tokens.border,
                  }}
                  className="flex items-center gap-3 p-2.5 px-3 rounded-2xl border shadow-xs transition-all duration-200 cursor-pointer shrink-0 text-start group min-h-[56px]"
                >
                  <div
                    style={{
                      backgroundColor: tokens.surface,
                      borderColor: tokens.borderSubtle,
                    }}
                    className="w-12 aspect-[4/5] rounded-xl overflow-hidden shrink-0 border"
                  >
                    <EntityMedia
                      src={resolveArticleEntityImg(relEntity)}
                      alt={getEntityDisplayName(relEntity, lang)}
                      entityId={relEntity.id}
                      entityType={relEntity.type}
                      compact
                      loading="lazy"
                      galleryItems={
                        relEntity.prophet === true || relEntity.faceAllowed === false
                          ? []
                          : articleGalleryItems
                      }
                      className="w-full h-full block object-cover object-top group-hover:scale-110 transition-transform duration-300"
                    />
                  </div>
                  <div className="text-start">
                    <span
                      style={{ color: tokens.textPrimary }}
                      className="font-['Aref_Ruqaa',serif] text-sm font-bold block truncate max-w-[140px]"
                    >
                      {getEntityDisplayName(relEntity, lang)}
                    </span>
                    <span
                      style={{ color: tokens.textSecondary }}
                      className="text-[11px] block truncate max-w-[140px]"
                    >
                      {cultureLabel}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 8. Related Entities */}
      {extraRelatedIds.length > 0 && (
        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-between">
            <h3
              style={{ color: tokens.textPrimary }}
              className="font-['Aref_Ruqaa',serif] text-lg font-bold flex items-center gap-2"
            >
              <Compass size={18} style={{ color: tokens.deepAccent }} />
              <span>{t('article.related')}</span>
            </h3>
            <span style={{ color: tokens.textSecondary }} className="text-[11px]">
              {t('article.relatedSub')}
            </span>
          </div>

          <div className="flex items-center gap-3 overflow-x-auto pb-2 pt-1 no-scrollbar -mx-1 px-1">
            {extraRelatedIds.map((relId) => {
              const rawRel = getEntryById(relId);
              if (!rawRel) return null;
              const rel = getLocalizedEntry(rawRel, lang);
              const relHeroUrl = resolveHeroImageUrl(rel.heroImage);

              return (
                <div
                  key={rel.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectRelated(rawRel)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectRelated(rawRel);
                    }
                  }}
                  style={{
                    backgroundColor: tokens.card,
                    borderColor: tokens.border,
                  }}
                  className="flex items-center gap-3 p-2.5 px-3 rounded-2xl border shadow-xs transition-all duration-200 cursor-pointer shrink-0 text-start group min-h-[52px]"
                >
                  <div
                    style={{
                      backgroundColor: tokens.surface,
                      borderColor: tokens.borderSubtle,
                    }}
                    className="w-12 aspect-[4/5] rounded-xl overflow-hidden shrink-0 border"
                  >
                    <EntityMedia
                      src={relHeroUrl}
                      alt={rel.name ?? ''}
                      entityId={rawRel.entityId ?? rel.id}
                      entityType={getEntityById(rawRel.entityId ?? rel.id)?.type ?? 'creature'}
                      compact
                      loading="lazy"
                      galleryItems={articleGalleryItems}
                      className="w-full h-full block object-cover object-top group-hover:scale-110 transition-transform duration-300"
                    />
                  </div>

                  <div className="text-start">
                    <span
                      style={{ color: tokens.textPrimary }}
                      className="font-['Aref_Ruqaa',serif] text-sm font-bold block truncate max-w-[130px]"
                    >
                      {rel.name ?? ''}
                    </span>
                    <span
                      style={{ color: tokens.textSecondary }}
                      className="text-[11px] block truncate max-w-[130px]"
                    >
                      {rel.typeLabel ?? ''}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* End of article actions */}
      <div className="pt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
        <button
          type="button"
          onClick={onBack}
          style={{
            backgroundColor: tokens.surface,
            borderColor: tokens.border,
            color: tokens.deepAccent,
          }}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-3 rounded-full border text-xs font-bold hover:opacity-90 transition-colors cursor-pointer min-h-[48px]"
        >
          <span>{dir === 'rtl' ? '←' : '→'} {t('article.backHome')}</span>
        </button>
      </div>

      {/* Modal: Entity Detail Sheet (neutral cards, Qayrawan origin note & cross-cultural links) */}
      {selectedEntityModal && (() => {
        const modalAliases =
          selectedEntityModal.aliases?.[lang]?.length
            ? selectedEntityModal.aliases[lang]
            : selectedEntityModal.aliases?.ar ?? [];
        const modalNote = selectedEntityModal.note?.[lang] || selectedEntityModal.note?.ar;
        const modalRelated = getRelatedEntitiesAcrossCultures(selectedEntityModal.id);
        const modalNavTarget = getNavigationTargetForEntity(selectedEntityModal.id);
        const modalMainImg = resolveArticleEntityImg(selectedEntityModal);
        const modalGalleryItems: ImageViewerItem[] = dedupeGalleryItems([
          modalMainImg
            ? {
                id: selectedEntityModal.id,
                src: modalMainImg,
                fullSrc: modalMainImg,
                caption: getEntityDisplayName(selectedEntityModal, lang),
              }
            : null,
          ...modalRelated.map((rel) => {
            const relSrc = resolveArticleEntityImg(rel);
            return relSrc
              ? {
                  id: rel.id,
                  src: relSrc,
                  fullSrc: relSrc,
                  caption: getEntityDisplayName(rel, lang),
                }
              : null;
          }),
        ]);

        return (
          <div
            data-testid="entity-detail-modal"
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
            dir={dir}
            onClick={() => setSelectedEntityModal(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                backgroundColor: tokens.card,
                borderColor: tokens.border,
              }}
              className="w-full max-w-md max-h-[88vh] overflow-y-auto rounded-t-[28px] sm:rounded-[26px] p-5 sm:p-6 shadow-2xl border space-y-4 animate-in slide-in-from-bottom-4 text-start"
            >
              <div
                style={{ borderColor: tokens.borderSubtle }}
                className="flex items-start justify-between gap-3 pb-3 border-b"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    style={{
                      backgroundColor: tokens.surface,
                      borderColor: tokens.borderSubtle,
                    }}
                    className="w-24 aspect-[4/5] rounded-2xl overflow-hidden shrink-0 border"
                  >
                    <EntityMedia
                      src={modalMainImg}
                      alt={getEntityDisplayName(selectedEntityModal, lang)}
                      entityId={selectedEntityModal.id}
                      entityType={selectedEntityModal.type}
                      className="w-full h-full block object-cover object-top"
                      compact
                      loading="lazy"
                      galleryItems={
                        selectedEntityModal.prophet === true ||
                        selectedEntityModal.faceAllowed === false
                          ? []
                          : modalGalleryItems
                      }
                    />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <h3
                      style={{ color: tokens.deepAccent }}
                      className="font-['Aref_Ruqaa',serif] text-xl font-bold leading-snug"
                    >
                      {getEntityDisplayName(selectedEntityModal, lang)}
                    </h3>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        style={{
                          backgroundColor: tokens.coolBlueTint,
                          color: tokens.coolBlueAccent,
                        }}
                        className="text-[10px] font-bold px-2.5 py-0.5 rounded-full"
                      >
                        {t(`entityTypes.${selectedEntityModal.type}`) || selectedEntityModal.type}
                      </span>
                      {selectedEntityModal.fictional && (
                        <span
                          data-testid="entity-detail-fictional-tag"
                          style={{
                            backgroundColor: isDark ? 'rgba(201, 164, 90, 0.16)' : '#FBF3DF',
                            borderColor: isDark ? 'rgba(201, 164, 90, 0.45)' : '#D8B467',
                            color: isDark ? '#E6C37D' : '#8A6018',
                          }}
                          className="text-[10px] font-bold px-2.5 py-0.5 rounded-full border"
                        >
                          شخصية متخيَّلة
                        </span>
                      )}
                      {selectedEntityModal.reliability && (
                        <span
                          data-testid="entity-detail-reliability"
                          style={{
                            backgroundColor: isDark ? 'rgba(127, 209, 174, 0.16)' : '#F2FBF7',
                            borderColor: tokens.primaryMint,
                            color: tokens.deepAccent,
                          }}
                          className="text-[10px] font-bold px-2.5 py-0.5 rounded-full border"
                        >
                          {t('story.entityReliabilityLabel')}:{' '}
                          {t(`entityReliability.${selectedEntityModal.reliability}`)}
                        </span>
                      )}
                      {selectedEntityModal.cultures?.map((cult) => (
                        <span
                          key={cult}
                          style={{
                            backgroundColor: tokens.surface,
                            borderColor: tokens.borderSubtle,
                            color: tokens.textSecondary,
                          }}
                          className="text-[10px] font-semibold px-2 py-0.5 rounded-full border"
                        >
                          {getCultureLabel(cult, lang)}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="entity-detail-close"
                  onClick={() => setSelectedEntityModal(null)}
                  style={{ color: tokens.textSecondary }}
                  aria-label={t('common.close')}
                  className="p-2 rounded-xl hover:opacity-80 cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0"
                >
                  <X size={18} />
                </button>
              </div>

              {modalNote && (
                <div
                  data-testid="entity-detail-note"
                  style={{
                    backgroundColor: isDark ? 'rgba(127, 209, 174, 0.14)' : '#F2FBF7',
                    borderColor: tokens.primaryMint,
                  }}
                  className="p-3.5 rounded-2xl border space-y-1"
                >
                  <span style={{ color: tokens.deepAccent }} className="block text-[11px] font-bold">
                    {t('story.entityNoteLabel')}
                  </span>
                  <p style={{ color: tokens.textPrimary }} className="text-xs sm:text-sm leading-relaxed font-['Cairo',sans-serif]">
                    {modalNote}
                  </p>
                </div>
              )}

              {Array.isArray(selectedEntityModal.sources) && selectedEntityModal.sources.length > 0 && (
                <div
                  data-testid="entity-detail-sources"
                  style={{
                    backgroundColor: tokens.surface,
                    borderColor: tokens.borderSubtle,
                  }}
                  className="p-3 rounded-2xl border space-y-1"
                >
                  <span style={{ color: tokens.textSecondary }} className="block text-[11px] font-bold">
                    {t('story.entitySourcesLabel')}
                  </span>
                  <p style={{ color: tokens.textPrimary }} className="text-xs leading-relaxed">
                    {selectedEntityModal.sources.join('، ')}
                  </p>
                </div>
              )}

              {modalAliases.length > 0 && (
                <div className="space-y-1.5">
                  <span style={{ color: tokens.textSecondary }} className="block text-[11px] font-bold">
                    {t('story.entityAliasesLabel')}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {modalAliases.map((alias) => (
                      <span
                        key={alias}
                        style={{
                          backgroundColor: tokens.surface,
                          borderColor: tokens.borderSubtle,
                          color: tokens.textPrimary,
                        }}
                        className="text-xs px-2.5 py-1 rounded-full border font-medium"
                      >
                        {alias}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {modalRelated.length > 0 && (
                <div className="space-y-2 pt-1">
                  <span style={{ color: tokens.textSecondary }} className="block text-[11px] font-bold">
                    {t('article.related')}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {modalRelated.map((rel) => (
                      <button
                        key={rel.id}
                        type="button"
                        onClick={() => handleOpenEntityRecord(rel)}
                        style={{
                          backgroundColor: tokens.surface,
                          borderColor: tokens.border,
                          color: tokens.textPrimary,
                        }}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold hover:opacity-90 cursor-pointer"
                      >
                        <span>{getEntityDisplayName(rel, lang)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {modalNavTarget && modalNavTarget.targetId !== resolvedEntryId && (
                <button
                  type="button"
                  onClick={() => {
                    const current = selectedEntityModal;
                    setSelectedEntityModal(null);
                    if (modalNavTarget.kind === 'civilization') {
                      onSelectCivilization?.(modalNavTarget.targetId);
                    } else if (modalNavTarget.kind === 'myth') {
                      const myth = getEntryById(modalNavTarget.targetId);
                      if (myth) onSelectRelated(myth);
                    } else if (modalNavTarget.kind === 'creature') {
                      onOpenCreature?.(modalNavTarget.targetId);
                    } else {
                      setSelectedEntityModal(current);
                    }
                  }}
                  style={{
                    backgroundColor: tokens.primaryMint,
                    color: '#0E5C4D',
                  }}
                  className="w-full py-2.5 px-4 rounded-xl text-xs font-bold shadow-xs hover:opacity-90 cursor-pointer min-h-[44px]"
                >
                  {t('story.entityOpenEntry')}
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {/* Modal: Reader Font Size & Arabic / English Typefaces */}
      {isFontPickerOpen && (
        <div
          data-testid="article-font-picker-modal"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
          dir={dir}
          onClick={() => setIsFontPickerOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: tokens.card,
              borderColor: tokens.border,
            }}
            className="w-full max-w-md max-h-[88vh] overflow-y-auto rounded-t-[28px] sm:rounded-[26px] p-5 sm:p-6 shadow-2xl border space-y-5 animate-in slide-in-from-bottom-4 text-start"
          >
            <div
              style={{ borderColor: tokens.borderSubtle }}
              className="flex items-center justify-between pb-3 border-b"
            >
              <div className="flex items-center gap-2">
                <Type size={18} style={{ color: tokens.deepAccent }} />
                <h3
                  style={{ color: tokens.deepAccent }}
                  className="font-['Aref_Ruqaa',serif] text-xl font-bold"
                >
                  {t('profile.fontSize')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsFontPickerOpen(false)}
                style={{ color: tokens.textSecondary }}
                aria-label={t('common.close')}
                className="p-2 rounded-xl hover:opacity-80 cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
              >
                <X size={18} />
              </button>
            </div>

            {/* 5 Font Sizes Strip */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span style={{ color: tokens.deepAccent }} className="text-xs font-bold">
                  {t('article.fontSizeBadge')}
                </span>
                <span style={{ color: tokens.textSecondary }} className="text-xs font-mono font-bold">
                  {FONT_SIZE_META[fontSize]?.mobilePx ?? 17}px
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {FONT_SIZE_ORDER.map((sizeId) => {
                  const active = fontSize === sizeId;
                  return (
                    <button
                      key={sizeId}
                      type="button"
                      data-testid={`article-font-step-${sizeId}`}
                      onClick={() => {
                        setFontSizeState(sizeId);
                        storage.setFontSize(sizeId);
                      }}
                      style={{
                        backgroundColor: active ? tokens.primaryMint : tokens.surface,
                        borderColor: active ? tokens.deepAccent : tokens.borderSubtle,
                        color: active ? '#0E5C4D' : tokens.textPrimary,
                      }}
                      className="py-2 rounded-xl border text-center font-mono text-xs font-bold cursor-pointer min-h-[44px] flex items-center justify-center transition-all"
                    >
                      {FONT_SIZE_META[sizeId].mobilePx}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Arabic Fonts (Cairo + 2 Added Reading Fonts) */}
            <div className="space-y-2 pt-2 border-t" style={{ borderColor: tokens.borderSubtle }}>
              <h4 style={{ color: tokens.deepAccent }} className="text-xs font-bold">
                {t('profile.arabicFontTitle')}
              </h4>
              <div className="space-y-2">
                {ARABIC_FONT_OPTIONS.map((opt) => {
                  const selected = arabicFont === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`article-ar-font-${opt.id}`}
                      onClick={() => {
                        setArabicFontState(opt.id);
                        storage.setArabicFont(opt.id);
                      }}
                      style={{
                        backgroundColor: selected ? tokens.surface : tokens.card,
                        borderColor: selected ? tokens.deepAccent : tokens.borderSubtle,
                      }}
                      className="w-full p-3 rounded-2xl border text-start transition-all flex items-center justify-between gap-3 cursor-pointer min-h-[54px]"
                    >
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="text-xs font-bold" style={{ color: tokens.textPrimary }}>
                          {t(`profile.arabicFonts.${opt.id}.name`)}
                        </div>
                        <div
                          dir="rtl"
                          style={{
                            color: tokens.textSecondary,
                            fontFamily: opt.cssFamily,
                          }}
                          className="text-sm leading-relaxed text-right"
                        >
                          {opt.sampleText}
                        </div>
                      </div>
                      {selected && <Check size={16} style={{ color: tokens.deepAccent }} className="shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3 English Fonts */}
            <div className="space-y-2 pt-2 border-t" style={{ borderColor: tokens.borderSubtle }}>
              <h4 style={{ color: tokens.deepAccent }} className="text-xs font-bold">
                {t('profile.englishFontTitle')}
              </h4>
              <div className="space-y-2">
                {ENGLISH_FONT_OPTIONS.map((opt) => {
                  const selected = englishFont === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`article-en-font-${opt.id}`}
                      onClick={() => {
                        setEnglishFontState(opt.id);
                        storage.setEnglishFont(opt.id);
                      }}
                      style={{
                        backgroundColor: selected ? tokens.surface : tokens.card,
                        borderColor: selected ? tokens.deepAccent : tokens.borderSubtle,
                      }}
                      className="w-full p-3 rounded-2xl border text-start transition-all flex items-center justify-between gap-3 cursor-pointer min-h-[54px]"
                    >
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="text-xs font-bold" style={{ color: tokens.textPrimary }}>
                          {t(`profile.englishFonts.${opt.id}.name`)}
                        </div>
                        <div
                          dir="ltr"
                          style={{
                            color: tokens.textSecondary,
                            fontFamily: opt.cssFamily,
                          }}
                          className="text-xs leading-relaxed text-left"
                        >
                          {opt.sampleText}
                        </div>
                      </div>
                      {selected && <Check size={16} style={{ color: tokens.deepAccent }} className="shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Shareable Myth Summary Card Export Modal */}
      {isSummaryCardOpen && (() => {
        const firstSource = Array.isArray(entry.sources) && entry.sources.length > 0 ? entry.sources[0] : undefined;
        const localizedTags = Array.isArray(entry.tags)
          ? entry.tags.map((tg) => getTagLabel(tg, lang) || tg).filter(Boolean)
          : [];
        const reliabilityLabel =
          entry.reliability === 'historical'
            ? t('article.reliabilityHistorical')
            : entry.reliability === 'reported-in-sources'
            ? t('article.reliabilityReported')
            : entry.reliability === 'legendary'
            ? t('article.reliabilityLegendary')
            : undefined;
        const liveYarubHero =
          resolvedEntryId === 'yarub-ibn-qahtan' ? yarubImages.get('yarub-hero') : undefined;
        const approvedYarubHeroUrl =
          liveYarubHero && isRecordApproved(liveYarubHero)
            ? liveYarubHero.dataUrl
            : resolvedEntryId === 'yarub-ibn-qahtan'
            ? resolveHeroPortraitSrc('yarub-hero')
            : '';
        const cardHeroUrl = approvedYarubHeroUrl || heroImageUrl;
        const imageRestricted =
          currentEntity?.prophet === true || currentEntity?.faceAllowed === false;

        return (
          <MythSummaryCardModal
            isOpen={isSummaryCardOpen}
            onClose={() => setIsSummaryCardOpen(false)}
            cardInput={{
              id: entry.id,
              name: entry.name ?? '',
              latinName: entry.latinName,
              typeLabel: entry.typeLabel,
              region: entry.region,
              period: entry.period,
              reliabilityLabel,
              summary: entry.summary,
              firstParagraph: safeBody[0],
              sourceTitle: firstSource?.title,
              sourceAuthor: firstSource?.author,
              sourceYear: firstSource?.year,
              tags: localizedTags,
              heroImageUrl: cardHeroUrl,
              imageRestricted,
              brandTitle: t('app.title'),
              brandSubtitle: t('app.subtitle'),
              sourcePrefix: t('article.sourceLabel'),
              dir: dir === 'ltr' ? 'ltr' : 'rtl',
              lang,
            }}
          />
        );
      })()}
    </article>
  );
};

export default ArticleScreen;
