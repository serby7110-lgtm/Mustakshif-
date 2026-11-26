/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Structured Lazy-Loaded Story Reader (مستكشف)
 * Reads modular stories (e.g., Sinbad) from src/content/stories/<id>/*.json
 * with dynamic chunk loading, per-chapter & per-paragraph progress persistence,
 * Continue Reading jump, font-size & night mode controls, RTL Arabic fallback
 * handling, verse & scene-break rendering, Web Speech queue highlights, and
 * chapter entity cards with cross-cultural links.
 */

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Compass,
  Languages,
  Lock,
  Moon,
  Sun,
  Play,
  BookmarkCheck,
  Sparkles,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react';
import { Card } from '../primitives/Card';
import { EntityMedia } from '../primitives/EntityMedia';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/i18n';
import type { AppLang } from '../../i18n';
import { storage, LongFormResumeState } from '../../data/storage';
import {
  loadModularStory,
  ResolvedModularStory,
  ResolvedStoryChapter,
} from '../../content/storyLoader';
import { buildStorySpeechQueue, type StorySpeechQueue } from '../../content/storyParser';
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
  onOpenSubscription?: () => void;
  onPremiumChange?: (active: boolean) => void;
  onEntityClick?: (entity: EntityRecord) => void;
  onToast?: (msg: string) => void;
  ttsState: SpeechReaderState;
  ttsCurrentIndex: number;
  onPlaySpeechQueue: (queue: string[], startIndex: number, speechLangOverride?: AppLang) => void;
  onActiveChapterSync?: (chapter: ResolvedStoryChapter | null, speechQueue: StorySpeechQueue, speechLangOverride?: AppLang) => void;
}

export const StructuredStoryReader: React.FC<StructuredStoryReaderProps> = ({
  storyId,
  storyTitle,
  lang,
  effectivePremium,
  subDetails,
  bodyTextSizeClass,
  initialChapterIndex,
  initialParagraphIndex,
  onOpenSubscription,
  onPremiumChange,
  onEntityClick,
  onToast,
  ttsState,
  ttsCurrentIndex,
  onPlaySpeechQueue,
  onActiveChapterSync,
}) => {
  const { tokens, isDark, toggleTheme } = useTheme();
  const { t, dir } = useI18n();

  const [storyData, setStoryData] = useState<ResolvedModularStory | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [activeChapterIdx, setActiveChapterIdx] = useState<number>(() => {
    if (typeof initialChapterIndex === 'number' && Number.isFinite(initialChapterIndex) && initialChapterIndex >= 0) {
      return initialChapterIndex;
    }
    const savedResume = storage.getLongFormResumeState(storyId);
    if (savedResume && savedResume.lastChapterIndex >= 0) {
      return savedResume.lastChapterIndex;
    }
    return 0;
  });

  const [resumeState, setResumeState] = useState<LongFormResumeState | null>(() =>
    storage.getLongFormResumeState(storyId)
  );
  const [savedParagraphIdx, setSavedParagraphIdx] = useState<number>(0);
  const [pendingScrollParagraph, setPendingScrollParagraph] = useState<number | null>(() =>
    typeof initialParagraphIndex === 'number' && Number.isFinite(initialParagraphIndex) && initialParagraphIndex >= 0
      ? initialParagraphIndex
      : null
  );
  const [expandedEntityId, setExpandedEntityId] = useState<string | null>(null);

  const blockRefs = useRef<Record<number, HTMLElement | null>>({});
  const chapterContainerRef = useRef<HTMLDivElement | null>(null);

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

  // Clamp chapter index once story chapters resolve
  const chapters = storyData?.chapters ?? [];
  const safeChapterIdx =
    chapters.length > 0 ? Math.max(0, Math.min(chapters.length - 1, activeChapterIdx)) : 0;
  const activeChapter = chapters[safeChapterIdx] ?? null;

  // Sync saved paragraph index for the active chapter
  useEffect(() => {
    if (!activeChapter) return;
    const storedPara = storage.getStoryParagraphIndex(storyId, activeChapter.descriptor.id);
    setSavedParagraphIdx(storedPara);
  }, [storyId, activeChapter?.descriptor.id]);

  // Sync external initialChapterIndex
  useEffect(() => {
    if (typeof initialChapterIndex === 'number' && Number.isFinite(initialChapterIndex) && initialChapterIndex >= 0) {
      setActiveChapterIdx(initialChapterIndex);
      if (typeof initialParagraphIndex === 'number' && initialParagraphIndex >= 0) {
        setPendingScrollParagraph(initialParagraphIndex);
      }
    }
  }, [initialChapterIndex, initialParagraphIndex]);

  // Build paragraph-by-paragraph TTS queue skipping `{ type: 'break' }`
  const speechQueue = useMemo(() => {
    if (!activeChapter || (!activeChapter.descriptor.free && !effectivePremium)) {
      return { queue: [], queueToBlockIndex: [], blockToQueueIndex: {} };
    }
    return buildStorySpeechQueue(activeChapter.content, activeChapter.title);
  }, [activeChapter, effectivePremium]);

  const effectiveSpeechLang: AppLang = activeChapter?.isArabicFallback ? 'ar' : lang;

  useEffect(() => {
    onActiveChapterSync?.(activeChapter, speechQueue, effectiveSpeechLang);
  }, [activeChapter, speechQueue, effectiveSpeechLang, onActiveChapterSync]);

  const activeTtsBlockIndex =
    ttsState !== 'idle' && ttsCurrentIndex >= 0 && ttsCurrentIndex < speechQueue.queueToBlockIndex.length
      ? speechQueue.queueToBlockIndex[ttsCurrentIndex]
      : -1;

  // Scroll to a specific paragraph index inside the active chapter
  const scrollToParagraph = useCallback((paraIdx: number) => {
    const el = blockRefs.current[paraIdx];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (chapterContainerRef.current && typeof chapterContainerRef.current.scrollIntoView === 'function') {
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
      if (!activeChapter) return;
      const totalBlocks = Math.max(1, activeChapter.content.length);
      const pct = Math.min(100, Math.max(5, Math.round(((paragraphIdx + 1) / totalBlocks) * 100)));
      storage.setLongFormChapterProgress(
        storyId,
        activeChapter.descriptor.id,
        safeChapterIdx,
        activeChapter.title,
        pct,
        paragraphIdx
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
        timestamp: Date.now(),
      });
      setSavedParagraphIdx(paragraphIdx);
      setResumeState(storage.getLongFormResumeState(storyId));
    },
    [activeChapter, safeChapterIdx, storyId, storyTitle]
  );

  // Track visible paragraph automatically as the user reads
  useEffect(() => {
    if (!activeChapter || activeChapter.isMissingContent) return;
    if (!activeChapter.descriptor.free && !effectivePremium) return;
    if (typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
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
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [activeChapter, effectivePremium, persistChapterAndParagraph]);

  const handleSelectChapter = (idx: number) => {
    if (idx < 0 || idx >= chapters.length) return;
    const ch = chapters[idx];
    setActiveChapterIdx(idx);
    const savedPara = storage.getStoryParagraphIndex(storyId, ch.descriptor.id);
    setPendingScrollParagraph(savedPara > 0 ? savedPara : 0);
    if (ch && (ch.descriptor.free || effectivePremium)) {
      const pct = Math.max(5, Math.round(((savedPara + 1) / Math.max(1, ch.content.length)) * 100));
      storage.setLongFormChapterProgress(storyId, ch.descriptor.id, idx, ch.title, pct, savedPara);
      storage.setLastReadChapter({
        mythId: storyId,
        mythName: storyTitle,
        chapterIndex: idx,
        chapterTitle: ch.title,
        progressPercent: pct,
        paragraphIndex: savedPara,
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
    setActiveChapterIdx(targetChapterIdx);
    setPendingScrollParagraph(targetParaIdx);
    if (targetChapterIdx === safeChapterIdx) {
      scrollToParagraph(targetParaIdx);
    }
  };

  const chapterEntities = useMemo(() => {
    if (!activeChapter) return [];
    return getEntitiesForStory(storyId, activeChapter.descriptor.entityIds);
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

  if (isLoading) {
    return (
      <Card
        data-testid="structured-story-loading"
        variant="white"
        elevation="card"
        className="p-6 rounded-[22px] space-y-3 text-center"
      >
        <div
          style={{ backgroundColor: tokens.surface, color: tokens.deepAccent }}
          className="w-11 h-11 rounded-2xl mx-auto flex items-center justify-center animate-pulse"
        >
          <BookOpen size={20} />
        </div>
        <p style={{ color: tokens.textSecondary }} className="text-xs font-bold font-['Cairo',sans-serif]">
          {t('story.loading')}
        </p>
      </Card>
    );
  }

  if (!storyData || !activeChapter) {
    return null;
  }

  const isChapterLocked = !activeChapter.descriptor.free && !effectivePremium;
  const hasResumeCard = Boolean(
    resumeState &&
      (resumeState.lastChapterIndex > 0 || (resumeState.lastParagraphIndex ?? 0) > 0)
  );
  const expandedRelated = expandedEntityId ? getRelatedEntitiesAcrossCultures(expandedEntityId) : [];

  return (
    <section
      data-testid="structured-story-reader"
      aria-label={t('story.chapterList')}
      className="space-y-4 pt-1"
    >
      {/* 1. Reader Toolbar: Continue Reading + Night Mode + Chapter Count */}
      <div
        style={{
          backgroundColor: tokens.card,
          borderColor: tokens.border,
        }}
        className="p-3.5 rounded-[20px] border shadow-xs space-y-3"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <BookOpen size={17} style={{ color: tokens.deepAccent }} />
            <span style={{ color: tokens.deepAccent }} className="text-xs font-bold font-['Cairo',sans-serif]">
              {t('story.chapterProgressLabel', {
                current: safeChapterIdx + 1,
                total: chapters.length,
              })}
            </span>
          </div>

          <button
            type="button"
            data-testid="story-night-mode-toggle"
            onClick={toggleTheme}
            style={{
              backgroundColor: tokens.surface,
              borderColor: tokens.border,
              color: tokens.deepAccent,
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-bold cursor-pointer hover:opacity-90 min-h-[38px]"
            aria-label={isDark ? t('story.lightModeToggle') : t('story.nightModeToggle')}
          >
            {isDark ? <Sun size={14} /> : <Moon size={14} />}
            <span>{isDark ? t('story.lightModeToggle') : t('story.nightModeToggle')}</span>
          </button>
        </div>

        {/* Continue Reading Button */}
        {hasResumeCard && resumeState && (
          <button
            type="button"
            data-testid="story-continue-reading-btn"
            onClick={handleContinueReading}
            style={{
              backgroundColor: isDark ? 'rgba(127, 209, 174, 0.16)' : '#E8F7F0',
              borderColor: tokens.primaryMint,
              color: isDark ? '#9FE8CC' : '#0E5C4D',
            }}
            className="w-full p-3 rounded-2xl border flex items-center justify-between gap-2 text-start hover:opacity-90 transition-all cursor-pointer min-h-[48px]"
          >
            <div className="flex items-center gap-2 min-w-0">
              <BookmarkCheck size={17} className="shrink-0" />
              <div className="min-w-0">
                <span className="block text-xs font-bold">{t('story.continueReading')}</span>
                <span style={{ color: tokens.textSecondary }} className="block text-[11px] truncate">
                  {t('story.continueAtParagraph', {
                    chapter: resumeState.lastChapterTitle || storyTitle,
                    paragraph: (resumeState.lastParagraphIndex ?? 0) + 1,
                  })}
                </span>
              </div>
            </div>
            <ChevronLeft size={16} className={`shrink-0 ${dir === 'ltr' ? 'rotate-180' : ''}`} />
          </button>
        )}

        {/* Chapter List Selector */}
        <div className="space-y-1.5">
          <span style={{ color: tokens.textSecondary }} className="block text-[11px] font-bold">
            {t('story.chapterList')}
          </span>
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {chapters.map((ch, idx) => {
              const active = idx === safeChapterIdx;
              const locked = !ch.descriptor.free && !effectivePremium;
              return (
                <button
                  key={ch.descriptor.id}
                  type="button"
                  data-testid={`story-chapter-tab-${ch.descriptor.id}`}
                  onClick={() => handleSelectChapter(idx)}
                  style={{
                    backgroundColor: active ? tokens.primaryMint : tokens.surface,
                    color: active ? '#0E5C4D' : tokens.textPrimary,
                    borderColor: active ? tokens.deepAccent : tokens.borderSubtle,
                  }}
                  className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer min-h-[40px]"
                >
                  {locked && <Lock size={12} style={{ color: '#4A90D9' }} />}
                  <span className="truncate max-w-[200px]">{ch.title}</span>
                  {ch.descriptor.free && (
                    <span
                      style={{
                        backgroundColor: active ? 'rgba(14, 92, 77, 0.14)' : tokens.card,
                        color: active ? '#0E5C4D' : tokens.deepAccent,
                      }}
                      className="text-[10px] px-1.5 py-0.5 rounded-full font-bold"
                    >
                      {t('story.freeBadge')}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 2. Arabic Fallback Notice (when chapter is shown in Arabic in EN/ID/TH mode) */}
      {activeChapter.isArabicFallback && (
        <div
          data-testid="story-arabic-fallback-note"
          style={{
            backgroundColor: isDark ? 'rgba(74, 144, 217, 0.16)' : '#E8F1FB',
            borderColor: '#4A90D9',
            color: isDark ? '#DDF3EC' : '#0E5C4D',
          }}
          className="p-3 px-4 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-2 shadow-2xs"
        >
          <span>{t('story.arabicFallbackNote')}</span>
          <Languages size={16} className="shrink-0" style={{ color: '#4A90D9' }} />
        </div>
      )}

      {/* 3. Active Chapter Reader Card */}
      <div ref={chapterContainerRef}>
        <Card
          id={`chapter-${safeChapterIdx}`}
          data-testid={`story-chapter-card-${activeChapter.descriptor.id}`}
          variant="white"
          elevation="card"
          padded={false}
          className="rounded-[22px] px-4 sm:px-5 py-5 space-y-4 scroll-mt-20"
        >
          {/* Chapter Title Header */}
          <div
            dir={activeChapter.textDirection}
            lang={activeChapter.isArabicFallback ? 'ar' : lang}
            style={{ borderColor: tokens.borderSubtle }}
            className="border-b pb-3 flex items-center justify-between gap-3"
          >
            <h3
              style={{ color: tokens.deepAccent }}
              className="font-['Aref_Ruqaa',serif] text-xl sm:text-2xl font-bold leading-snug text-start"
            >
              {activeChapter.title}
            </h3>
            <span
              style={{
                backgroundColor: tokens.coolBlueTint,
                color: tokens.coolBlueAccent,
              }}
              className="text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full shrink-0"
            >
              #{safeChapterIdx + 1}
            </span>
          </div>

          {isChapterLocked ? (
            <div
              data-testid="story-locked-chapter-gate"
              style={{
                backgroundColor: isDark ? 'rgba(74, 144, 217, 0.14)' : '#E8F1FB',
                borderColor: '#4A90D9',
              }}
              className="p-4 sm:p-5 rounded-2xl border space-y-3 text-start"
            >
              <div className="flex items-center gap-2">
                <Lock size={18} style={{ color: '#4A90D9' }} />
                <span style={{ color: tokens.deepAccent }} className="text-sm font-bold">
                  {t('story.lockedChapterTitle')}
                </span>
              </div>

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
                {subDetails.price} / {subDetails.period}
              </p>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleSubscribe}
                  style={{ backgroundColor: '#4A90D9', color: '#FFFFFF' }}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold shadow-xs hover:opacity-90 cursor-pointer min-h-[44px]"
                >
                  {t('longForm.subscribeNow')}
                </button>
                <button
                  type="button"
                  onClick={handleRestore}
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
            </div>
          ) : activeChapter.isMissingContent ? (
            <div
              data-testid="story-missing-chapter-note"
              style={{
                backgroundColor: tokens.surface,
                borderColor: tokens.borderSubtle,
                color: tokens.textSecondary,
              }}
              className="p-5 rounded-2xl border text-center text-xs sm:text-sm font-['Cairo',sans-serif]"
            >
              {t('story.missingChapterNote')}
            </div>
          ) : (
            <div
              dir={activeChapter.textDirection}
              lang={activeChapter.isArabicFallback ? 'ar' : lang}
              className="space-y-4"
            >
              <p style={{ color: tokens.textSecondary }} className="text-[11px] font-['Cairo',sans-serif]">
                {t('story.tapParagraphHint')}
              </p>

              {activeChapter.content.map((block, blockIdx) => {
                if (block.type === 'break') {
                  return (
                    <div
                      key={`break-${blockIdx}`}
                      data-testid={`story-break-${blockIdx}`}
                      className="flex items-center justify-center my-4 gap-3 py-1"
                      aria-hidden="true"
                    >
                      <div
                        style={{
                          background: `linear-gradient(to left, transparent, ${tokens.borderSubtle}, transparent)`,
                        }}
                        className="h-px flex-1 max-w-[90px]"
                      />
                      <span
                        style={{ color: tokens.deepAccent }}
                        className="text-xs font-serif opacity-75 select-none"
                      >
                        ❖
                      </span>
                      <div
                        style={{
                          background: `linear-gradient(to right, transparent, ${tokens.borderSubtle}, transparent)`,
                        }}
                        className="h-px flex-1 max-w-[90px]"
                      />
                    </div>
                  );
                }

                const isActiveTts = activeTtsBlockIndex === blockIdx;
                const isSavedSpot = savedParagraphIdx === blockIdx && blockIdx > 0;
                const qIndex = speechQueue.blockToQueueIndex[blockIdx];

                if (block.type === 'verse') {
                  return (
                    <blockquote
                      key={`verse-${blockIdx}`}
                      ref={(el) => {
                        blockRefs.current[blockIdx] = el;
                      }}
                      data-block-index={blockIdx}
                      data-testid={`story-verse-${blockIdx}`}
                      onClick={() => {
                        persistChapterAndParagraph(blockIdx);
                        onToast?.(t('story.paragraphSaved'));
                      }}
                      style={{
                        backgroundColor: isActiveTts
                          ? isDark
                            ? 'rgba(127, 209, 174, 0.16)'
                            : '#E8F7F0'
                          : tokens.surface,
                        borderColor: isActiveTts ? tokens.primaryMint : tokens.borderSubtle,
                        borderInlineStartColor: tokens.deepAccent,
                        color: tokens.textPrimary,
                      }}
                      className={`p-4 rounded-2xl border border-s-4 font-['Amiri',serif] ${bodyTextSizeClass} space-y-1.5 text-center transition-all cursor-pointer`}
                    >
                      {block.lines.map((line, lIdx) => (
                        <p key={lIdx} className="leading-loose">
                          {line}
                        </p>
                      ))}
                      {typeof qIndex === 'number' && (
                        <div className="pt-1 flex justify-end">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              persistChapterAndParagraph(blockIdx);
                              onPlaySpeechQueue(speechQueue.queue, qIndex, effectiveSpeechLang);
                            }}
                            style={{ color: tokens.coolBlueAccent }}
                            className="inline-flex items-center gap-1 text-[10px] font-['Cairo',sans-serif] font-bold hover:underline cursor-pointer"
                            aria-label={t('story.listenFromHere')}
                          >
                            <Play size={11} />
                            <span>{t('story.listenFromHere')}</span>
                          </button>
                        </div>
                      )}
                    </blockquote>
                  );
                }

                return (
                  <div
                    key={`p-${blockIdx}`}
                    ref={(el) => {
                      blockRefs.current[blockIdx] = el;
                    }}
                    data-block-index={blockIdx}
                    data-testid={`story-paragraph-${blockIdx}`}
                    onClick={() => {
                      persistChapterAndParagraph(blockIdx);
                      onToast?.(t('story.paragraphSaved'));
                    }}
                    style={{
                      backgroundColor: isActiveTts
                        ? isDark
                          ? 'rgba(127, 209, 174, 0.16)'
                          : '#E8F7F0'
                        : isSavedSpot
                        ? isDark
                          ? 'rgba(74, 144, 217, 0.12)'
                          : '#F3F8FE'
                        : 'transparent',
                      borderColor: isActiveTts
                        ? tokens.primaryMint
                        : isSavedSpot
                        ? 'rgba(74, 144, 217, 0.35)'
                        : 'transparent',
                      color: tokens.textPrimary,
                    }}
                    className={`group rounded-2xl px-2.5 py-1.5 border transition-colors cursor-pointer`}
                  >
                    <p
                      className={`reader-body-text font-['Cairo',sans-serif] text-start leading-relaxed whitespace-pre-line ${bodyTextSizeClass}`}
                    >
                      {block.text}
                    </p>
                    <div className="mt-1 flex items-center justify-between gap-2 opacity-80 group-hover:opacity-100">
                      <span style={{ color: tokens.textSecondary }} className="text-[10px] font-mono">
                        {isSavedSpot ? `★ #${blockIdx + 1}` : `#${blockIdx + 1}`}
                      </span>
                      {typeof qIndex === 'number' && (
                        <button
                          type="button"
                          data-testid={`story-listen-block-${blockIdx}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            persistChapterAndParagraph(blockIdx);
                            onPlaySpeechQueue(speechQueue.queue, qIndex, effectiveSpeechLang);
                          }}
                          style={{ color: tokens.coolBlueAccent }}
                          className="inline-flex items-center gap-1 text-[10px] font-bold hover:underline cursor-pointer"
                          aria-label={t('story.listenFromHere')}
                        >
                          <Play size={11} />
                          <span>{t('story.listenFromHere')}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Previous / Next Chapter Navigation Footer */}
          <div
            style={{ borderColor: tokens.borderSubtle }}
            className="pt-4 border-t flex items-center justify-between gap-3"
          >
            <button
              type="button"
              data-testid="story-prev-chapter-btn"
              disabled={safeChapterIdx <= 0}
              onClick={() => handleSelectChapter(safeChapterIdx - 1)}
              style={{
                backgroundColor: tokens.surface,
                borderColor: tokens.border,
                color: tokens.deepAccent,
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-bold cursor-pointer disabled:opacity-40 disabled:cursor-default min-h-[44px]"
            >
              <ChevronRight size={15} className={dir === 'ltr' ? 'rotate-180' : ''} />
              <span>{t('story.previousChapter')}</span>
            </button>

            <button
              type="button"
              data-testid="story-next-chapter-btn"
              disabled={safeChapterIdx >= chapters.length - 1}
              onClick={() => handleSelectChapter(safeChapterIdx + 1)}
              style={{
                backgroundColor: tokens.primaryMint,
                color: '#0E5C4D',
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold shadow-xs cursor-pointer disabled:opacity-40 disabled:cursor-default min-h-[44px]"
            >
              <span>{t('story.nextChapter')}</span>
              <ChevronLeft size={15} className={dir === 'ltr' ? 'rotate-180' : ''} />
            </button>
          </div>
        </Card>
      </div>

      {/* 4. Entities in this Chapter (rendered with EntityMedia neutral gradient+icon fallback) */}
      {chapterEntities.length > 0 && (
        <div data-testid="story-chapter-entities" className="space-y-3 pt-1">
          <div className="flex items-center justify-between">
            <h4
              style={{ color: tokens.textPrimary }}
              className="font-['Aref_Ruqaa',serif] text-lg font-bold flex items-center gap-2"
            >
              <Sparkles size={17} style={{ color: tokens.deepAccent }} />
              <span>{t('story.chapterEntities')}</span>
            </h4>
            <span style={{ color: tokens.textSecondary }} className="text-[11px] font-mono">
              {chapterEntities.length}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {chapterEntities.map((entityItem) => {
              const related = getRelatedEntitiesAcrossCultures(entityItem.id);
              const isExpanded = expandedEntityId === entityItem.id;
              const cultureLabel = entityItem.cultures?.[0]
                ? getCultureLabel(entityItem.cultures[0], lang)
                : '';

              return (
                <button
                  key={entityItem.id}
                  type="button"
                  data-testid={`chapter-entity-card-${entityItem.id}`}
                  onClick={() => {
                    if (related.length > 0) {
                      setExpandedEntityId(isExpanded ? null : entityItem.id);
                    }
                    onEntityClick?.(entityItem);
                  }}
                  style={{
                    backgroundColor: tokens.card,
                    borderColor: isExpanded ? tokens.primaryMint : tokens.border,
                  }}
                  className="flex items-center gap-3 p-3 rounded-2xl border shadow-xs hover:opacity-90 transition-all cursor-pointer text-start min-h-[64px]"
                >
                  <div
                    style={{
                      backgroundColor: tokens.surface,
                      borderColor: tokens.borderSubtle,
                    }}
                    className="w-12 h-12 rounded-xl overflow-hidden shrink-0 border"
                  >
                    <EntityMedia
                      src={entityItem.image}
                      alt={getEntityDisplayName(entityItem, lang)}
                      entityType={entityItem.type}
                      compact
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-0.5">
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
                  </div>
                </button>
              );
            })}
          </div>

          {/* Inline Related Across Cultures tray when selecting a chapter entity with links */}
          {expandedEntityId && expandedRelated.length > 0 && (
            <div
              data-testid="chapter-entity-related-drawer"
              style={{
                backgroundColor: tokens.surface,
                borderColor: tokens.border,
              }}
              className="p-3.5 rounded-2xl border space-y-2.5"
            >
              <div className="flex items-center gap-1.5">
                <Compass size={15} style={{ color: tokens.deepAccent }} />
                <span style={{ color: tokens.deepAccent }} className="text-xs font-bold">
                  {t('story.relatedAcrossCultures')}
                </span>
              </div>
              <div className="flex items-center gap-2.5 overflow-x-auto pb-1 no-scrollbar">
                {expandedRelated.map((rel) => (
                  <button
                    key={rel.id}
                    type="button"
                    onClick={() => onEntityClick?.(rel)}
                    style={{
                      backgroundColor: tokens.card,
                      borderColor: tokens.borderSubtle,
                    }}
                    className="shrink-0 flex items-center gap-2.5 p-2 px-3 rounded-xl border text-start cursor-pointer hover:opacity-90"
                  >
                    <div className="w-9 h-9 rounded-lg overflow-hidden shrink-0">
                      <EntityMedia
                        src={rel.image}
                        alt={getEntityDisplayName(rel, lang)}
                        entityType={rel.type}
                        compact
                      />
                    </div>
                    <div className="min-w-0">
                      <span style={{ color: tokens.textPrimary }} className="block text-xs font-bold truncate max-w-[130px]">
                        {getEntityDisplayName(rel, lang)}
                      </span>
                      <span style={{ color: tokens.textSecondary }} className="block text-[10px]">
                        {t(`entityTypes.${rel.type}`) || rel.type}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

export default StructuredStoryReader;
