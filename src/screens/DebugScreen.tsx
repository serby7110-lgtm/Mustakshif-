/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Mustakshif Hidden Diagnostics & Error Log Screen (/debug)
 * Accessible via `/debug`, `#/debug`, or 5 taps on the app logo.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getReactCopyCount, registerReactInstance } from '../utils/cacheRecovery';
import { groupProseRuns } from '../utils/proseFlow';

registerReactInstance(React);
import {
  ArrowRight,
  Bug,
  CheckCircle2,
  Copy,
  FileCode2,
  Globe,
  Monitor,
  Clock,
  Trash2,
  History,
  Tag,
  AlertCircle,
  ShieldCheck,
  Headphones,
  Play,
  Square,
  Loader2,
  Volume2,
  X,
  ChevronLeft,
  BookOpen,
  Image as ImageIcon,
  Upload,
} from 'lucide-react';
import { Card } from '../components/primitives/Card';
import { EntityMedia } from '../components/primitives/EntityMedia';
import { YarubImagesPanel } from '../components/debug/YarubImagesPanel';
import { FirebaseCheckPanel } from '../components/debug/FirebaseCheckPanel';
import { StoryBlockRenderer } from '../components/reader/StoryBlockRenderer';
import {
  FONT_SIZE_ORDER,
  READER_THEMES,
  getStoryReaderTypography,
  type ReaderThemeId,
} from '../utils/readerSettings';
import type { FontSize } from '../data/storage';
import type { AppLang } from '../i18n';
import type { StoryBlock } from '../content/storyParser';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/i18n';
import { copyTextSafely } from '../utils/clipboard';
import {
  getRuntimeDuplicateSectionWarnings,
  RUNTIME_SECTION_WARNING_EVENT,
  RuntimeDuplicateSectionIssue,
  validateEntitiesAndContent,
} from '../content/entityValidation';
import {
  TARGET_TRANSLATION_LANGS,
  validateAllModularStoryTranslations,
} from '../content/translationValidation';
import { MODULAR_STORY_SUMMARIES } from '../content/catalog';
import { PUBLIC_DOMAIN_STORIES } from '../content/publicDomainStories';
import {
  auditStoryCovers,
  getRuntimeStoryCoverOverride,
  setRuntimeStoryCoverOverride,
  subscribeStoryCoverUpdates,
  syncLiveStoryCoversFromServer,
  type ServerStoryCoverStatusDto,
  type StoryCoverAuditEntry,
} from '../content/storyCovers';
import {
  getAllLoadedPackValidations,
  getAllVerseSlots,
  isPackV2,
  loadAllPacks,
  loadPackBookFile,
  validatePackV2,
  type PackV2CheckReport,
  type PackVerseSlotStatus,
  type StoryPackBookContent,
  type StoryPackValidationReport,
} from '../content/storyPackLoader';
import entityImageHashesJson from '../content/entityImageHashes.json';
import entitiesRegistryJson from '../content/entities.json';
import {
  checkStoryEntityDescriptions,
  type EntityDescriptionsCheckReport,
  type PackEntityDescInput,
  type RegistryEntityDescInput,
} from '../utils/entityDescriptionsCheck';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { FeatureCollection, Geometry } from 'geojson';
import {
  computeMapRegionsValidationReport,
  createRegionProjection,
  getOrderedRegions,
  type MapRegionsFile,
  type MapRegionsValidationReport,
} from '../utils/mapRegions';
import {
  DEBUG_TEST_NARRATION_SAMPLES,
  GEMINI_TTS_STATS_EVENT,
  buildGeminiPreparedTextAndPrompt,
  getGeminiTtsStats,
  resolveGeminiVoiceName,
  sharedGeminiTtsQueue,
  type GeminiAudioTelemetryStats,
} from '../utils/geminiTtsUtils';
import {
  DEFAULT_NARRATION_STYLE_MODE,
  NARRATION_STYLE_PREFIX,
  type NarrationStyleMode,
  type NeuralVoiceGender,
} from '../content/ttsConfig';
import { loadNarrationStyleMode, saveNarrationStyleMode } from '../utils/ttsUtils';
import { loadPreferredNeuralVoice } from '../utils/neuralAudioUtils';
import { getWavDurationSeconds } from '../utils/wavAudioUtils';
import {
  categorizeErrorLogsIntoSlots,
  clearErrorLogs,
  clearOldErrorLogs,
  ERROR_LOG_EVENT,
  ERROR_LOG_SOURCE_SLOTS,
  ErrorLogEntry,
  ErrorLogSource,
  formatErrorLogsForCopy,
  getAppBuildId,
  getErrorLogs,
  isOldErrorEntry,
  MAX_ERROR_LOGS,
} from '../logger';

export interface DebugScreenProps {
  onBack: () => void;
}

export const DebugScreen: React.FC<DebugScreenProps> = ({ onBack }) => {
  const { tokens, isDark } = useTheme();
  const { t, dir, lang } = useI18n();
  const [logs, setLogs] = useState<ErrorLogEntry[]>(() => getErrorLogs());
  const [runtimeSectionWarnings, setRuntimeSectionWarnings] = useState<RuntimeDuplicateSectionIssue[]>(() =>
    getRuntimeDuplicateSectionWarnings()
  );
  const [ttsStats, setTtsStats] = useState<GeminiAudioTelemetryStats>(() => getGeminiTtsStats());
  const [styleMode, setStyleMode] = useState<NarrationStyleMode>(() =>
    loadNarrationStyleMode() ?? DEFAULT_NARRATION_STYLE_MODE
  );
  const [testVoiceGender, setTestVoiceGender] = useState<NeuralVoiceGender>(() =>
    loadPreferredNeuralVoice(lang)
  );
  const [isTestingNarration, setIsTestingNarration] = useState(false);
  const [isTestPlaying, setIsTestPlaying] = useState(false);
  const [testNarrationResult, setTestNarrationResult] = useState<{
    mode: NarrationStyleMode;
    voiceName: string;
    promptSent: string;
    generationMs: number;
    durationSeconds: number;
    error?: string;
  } | null>(null);
  const testAudioRef = useRef<HTMLAudioElement | null>(null);
  const testAudioUrlRef = useRef<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [selectedValidationSlot, setSelectedValidationSlot] = useState<string | null>(null);
  const [selectedErrorSlot, setSelectedErrorSlot] = useState<'all' | ErrorLogSource>('all');
  const [inspectedError, setInspectedError] = useState<ErrorLogEntry | null>(null);
  const [previewTheme, setPreviewTheme] = useState<ReaderThemeId>('sepia');
  const [previewLang, setPreviewLang] = useState<AppLang>(lang);
  const [previewFontSize, setPreviewFontSize] = useState<FontSize>('md');
  const [storyCoverTick, setStoryCoverTick] = useState(0);
  const [serverCoverStatuses, setServerCoverStatuses] = useState<
    Record<string, ServerStoryCoverStatusDto>
  >({});
  const [uploadingCoverStoryId, setUploadingCoverStoryId] = useState<string | null>(null);
  const [uploadCoverError, setUploadCoverError] = useState<string | null>(null);
  const [packReports, setPackReports] = useState<StoryPackValidationReport[]>([]);
  const [packImages, setPackImages] = useState<
    Array<{
      packId: string;
      target: string;
      title: string;
      file: string;
      status: 'found' | 'missing';
      prompt: string;
      artStyleLine: string;
    }>
  >([]);
  const [packLoadError, setPackLoadError] = useState<string | null>(null);
  const [verseSlots, setVerseSlots] = useState<PackVerseSlotStatus[]>([]);
  const [packV2Reports, setPackV2Reports] = useState<PackV2CheckReport[]>([]);
  const [entityDescReport, setEntityDescReport] =
    useState<EntityDescriptionsCheckReport | null>(null);
  const [mapCheckReport, setMapCheckReport] = useState<MapRegionsValidationReport | null>(null);
  const [expandedVerifyPackId, setExpandedVerifyPackId] = useState<string | null>(null);
  const [packImageFilter, setPackImageFilter] = useState<'all' | 'missing' | 'found'>('all');
  const devToolsEnabled = useMemo(() => {
    if (import.meta.env.DEV) return true;
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('mustakshif_dev_tools') === '1';
    } catch {
      return false;
    }
  }, []);
  const validationReport = useMemo(() => validateEntitiesAndContent(), []);
  const currentBuildId = useMemo(() => getAppBuildId(), []);
  const oldLogsCount = useMemo(
    () => logs.filter((entry) => isOldErrorEntry(entry, { currentVersion: currentBuildId })).length,
    [logs, currentBuildId]
  );
  const categorizedLogs = useMemo(() => categorizeErrorLogsIntoSlots(logs), [logs]);
  const filteredLogs = useMemo(
    () => (selectedErrorSlot === 'all' ? logs : categorizedLogs[selectedErrorSlot]),
    [logs, categorizedLogs, selectedErrorSlot]
  );

  const stopTestAudio = useCallback(() => {
    if (testAudioRef.current) {
      try {
        testAudioRef.current.pause();
        testAudioRef.current.removeAttribute('src');
        testAudioRef.current.load();
      } catch {
        // ignore
      }
    }
    if (testAudioUrlRef.current) {
      try {
        URL.revokeObjectURL(testAudioUrlRef.current);
      } catch {
        // ignore
      }
      testAudioUrlRef.current = null;
    }
    setIsTestPlaying(false);
  }, []);

  const refreshLogs = useCallback(() => {
    setLogs(getErrorLogs());
    setRuntimeSectionWarnings(getRuntimeDuplicateSectionWarnings());
    setTtsStats(getGeminiTtsStats());
  }, []);

  useEffect(() => {
    setTestVoiceGender(loadPreferredNeuralVoice(lang));
  }, [lang]);

  const scrollToImageStudio = useCallback(() => {
    const el = document.getElementById('image-studio');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const path = window.location.pathname.replace(/\/+$/, '');
    const hash = window.location.hash;
    const params = new URLSearchParams(window.location.search);
    const wantsImages =
      path === '/debug/images' ||
      hash === '#/debug/images' ||
      hash === '#image-studio' ||
      params.get('section') === 'image-studio';
    if (!wantsImages) return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById('image-studio');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 250);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        clearTimeout(toastTimerRef.current);
      }
      stopTestAudio();
    };
  }, [stopTestAudio]);

  useEffect(() => {
    refreshLogs();
    if (typeof window === 'undefined') return;
    const handleUpdate = () => refreshLogs();
    window.addEventListener(ERROR_LOG_EVENT, handleUpdate);
    window.addEventListener(RUNTIME_SECTION_WARNING_EVENT, handleUpdate);
    window.addEventListener(GEMINI_TTS_STATS_EVENT, handleUpdate);
    window.addEventListener('storage', handleUpdate);
    const unsubCovers = subscribeStoryCoverUpdates(() => {
      setStoryCoverTick((tVal) => tVal + 1);
    });
    let cancelled = false;
    void syncLiveStoryCoversFromServer().then((items) => {
      if (cancelled || items.length === 0) return;
      const mapped: Record<string, ServerStoryCoverStatusDto> = {};
      for (const item of items) {
        if (item?.storyId) mapped[item.storyId] = item;
      }
      setServerCoverStatuses(mapped);
    });
    void loadAllPacks()
      .then(async (packs) => {
        if (cancelled) return;
        setPackReports(getAllLoadedPackValidations(packs));
        setVerseSlots(getAllVerseSlots(packs));

        // Run Pack v2 deep checks (loads all declared book files on /debug only)
        const v2Checks: PackV2CheckReport[] = [];
        for (const pack of packs) {
          if (!isPackV2(pack)) continue;
          const loadedBooks: Record<string, StoryPackBookContent | null> = {};
          for (const book of pack.books || []) {
            loadedBooks[book.file] = await loadPackBookFile(book.file);
          }
          v2Checks.push(
            validatePackV2(pack, loadedBooks, entityImageHashesJson as Record<string, string>)
          );
        }
        if (!cancelled) setPackV2Reports(v2Checks);

        const yarubPack = packs.find((p) => p.id === 'yarub-ibn-qahtan');
        if (yarubPack && !cancelled) {
          setEntityDescReport(
            checkStoryEntityDescriptions(
              (yarubPack.entities || []) as unknown as PackEntityDescInput[],
              entitiesRegistryJson as unknown as RegistryEntityDescInput[]
            )
          );
        }

        // Run Map v2 checks against /content/map-regions.json & world-atlas 50m land
        try {
          const [regionsResp, landMod] = await Promise.all([
            fetch('/content/map-regions.json'),
            import('world-atlas/land-50m.json'),
          ]);
          const regionsFile = regionsResp.ok
            ? ((await regionsResp.json()) as MapRegionsFile)
            : null;
          const topo = (landMod.default || landMod) as unknown as Topology;
          const landGeo = topo?.objects?.land
            ? (feature(
                topo,
                topo.objects.land as GeometryCollection
              ) as unknown as FeatureCollection<Geometry>)
            : null;
          const renderMsByRegion: Record<string, number> = {};
          if (regionsFile) {
            for (const r of getOrderedRegions(regionsFile)) {
              const t0 = performance.now();
              createRegionProjection(r.bounds, 560, 520, 28);
              renderMsByRegion[r.id] = Number((performance.now() - t0).toFixed(2));
            }
          }
          if (!cancelled) {
            setMapCheckReport(
              computeMapRegionsValidationReport(regionsFile, packs, landGeo, renderMsByRegion)
            );
          }
        } catch {
          // Non-fatal if map files are unavailable
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setPackLoadError(err instanceof Error ? err.message : 'Failed to load story packs.');
      });
    void fetch('/api/debug/pack-images')
      .then(async (resp) => {
        if (!resp.ok) return;
        const data = (await resp.json()) as {
          ok?: boolean;
          images?: Array<{
            packId: string;
            target: string;
            title: string;
            file: string;
            status: 'found' | 'missing';
            prompt: string;
            artStyleLine: string;
          }>;
        };
        if (!cancelled && Array.isArray(data.images)) {
          setPackImages(data.images);
        }
      })
      .catch(() => {
        // Non-fatal in static builds without server route
      });
    return () => {
      cancelled = true;
      unsubCovers();
      window.removeEventListener(ERROR_LOG_EVENT, handleUpdate);
      window.removeEventListener(RUNTIME_SECTION_WARNING_EVENT, handleUpdate);
      window.removeEventListener(GEMINI_TTS_STATS_EVENT, handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, [refreshLogs]);

  const showNotice = (msg: string) => {
    if (toastTimerRef.current !== null) {
      clearTimeout(toastTimerRef.current);
    }
    setToast(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
      toastTimerRef.current = null;
    }, 2600);
  };

  const handleCopyAll = async () => {
    if (logs.length === 0) return;
    const payload = formatErrorLogsForCopy(logs);
    const copied = await copyTextSafely(payload);
    if (copied) {
      showNotice(t('debug.copiedToast') || 'تم نسخ جميع الأخطاء المسجلة');
    } else {
      showNotice(t('common.copyError') || 'تعذر النسخ تلقائياً، يرجى النسخ يدوياً');
    }
  };

  const handleCopySingle = async (entry: ErrorLogEntry) => {
    const payload = formatErrorLogsForCopy([entry]);
    const copied = await copyTextSafely(payload);
    if (copied) {
      showNotice(t('debug.copiedSingleToast') || 'تم نسخ تفاصيل الخطأ');
    } else {
      showNotice(t('common.copyError') || 'تعذر النسخ تلقائياً، يرجى النسخ يدوياً');
    }
  };

  const handleClearOld = () => {
    const { removedCount, remaining } = clearOldErrorLogs({ currentVersion: currentBuildId });
    setLogs(remaining);
    if (removedCount > 0) {
      showNotice(
        t('debug.clearedOldToast', { count: removedCount }) || `تم مسح ${removedCount} من الأخطاء القديمة`
      );
    } else {
      showNotice(t('debug.noOldToast') || 'لا توجد أخطاء قديمة لمسحها');
    }
  };

  const handleClear = () => {
    clearErrorLogs();
    setLogs([]);
    setInspectedError(null);
    showNotice(t('debug.clearedToast') || 'تم مسح سجل الأخطاء');
  };

  useEffect(() => {
    if (!inspectedError || typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setInspectedError(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inspectedError]);

  const getErrorSlotLabel = (slot: 'all' | ErrorLogSource): string => {
    switch (slot) {
      case 'all':
        return t('debug.errorSlotsAll') || 'كل الخانات';
      case 'window.error':
        return t('debug.errorSlotWindow') || 'أخطاء التشغيل';
      case 'unhandledrejection':
        return t('debug.errorSlotPromise') || 'الوعود غير المعالجة';
      case 'errorBoundary':
        return t('debug.errorSlotBoundary') || 'واجهة التطبيق';
      case 'manual':
        return t('debug.errorSlotManual') || 'تقارير يدوية';
    }
  };

  const validationSlots = useMemo(() => {
    const typeCounts: Record<string, number> = {};
    for (const ent of validationReport.entitiesWithoutImage) {
      typeCounts[ent.type] = (typeCounts[ent.type] || 0) + 1;
    }
    return [
      {
        testId: 'check-duplicate-ids',
        label: t('debug.checkDuplicateIds') || 'Duplicate IDs',
        count: validationReport.summary.duplicateEntityIdsCount,
        isWarnOnly: false,
        details: validationReport.duplicateEntityIds.map((id) => `duplicateEntityId: ${id}`),
      },
      {
        testId: 'check-duplicate-names',
        label: t('debug.checkDuplicateNames') || 'Duplicate Names',
        count: validationReport.summary.duplicateNameAliasesCount,
        isWarnOnly: false,
        details: validationReport.duplicateNameAliases.map(
          (dn) => `[${dn.type}] "${dn.normalizedName}": ${dn.entityIds.join(', ')}`
        ),
      },
      {
        testId: 'check-redirect-collisions',
        label: t('debug.checkRedirectCollisions') || 'Redirect Collisions',
        count: validationReport.summary.redirectCollisionsCount,
        isWarnOnly: false,
        details: validationReport.redirectCollisions.map(
          (rc) => `${rc.id} -> ${rc.redirectsTo}`
        ),
      },
      {
        testId: 'check-duplicate-images',
        label: t('debug.checkDuplicateImages') || 'Duplicate Images / Hashes',
        count: validationReport.summary.duplicateImagesCount,
        isWarnOnly: false,
        details: validationReport.duplicateImages.map(
          (dup) => `[${dup.kind}] ${dup.key}: ${dup.entityIds.join(', ')}`
        ),
      },
      {
        testId: 'check-missing-images',
        label: t('debug.checkMissingImages') || 'Missing Image Files',
        count: validationReport.summary.missingImageFilesCount,
        isWarnOnly: false,
        details: validationReport.missingImageFiles.map(
          (mi) => `[${mi.source}] ${mi.id} -> ${mi.image}`
        ),
      },
      {
        testId: 'check-missing-story-entities',
        label: t('debug.checkMissingStoryEntities') || 'Missing Story entityIds',
        count: validationReport.summary.missingStoryEntityIdsCount,
        isWarnOnly: false,
        details: validationReport.missingStoryEntityIds.map(
          (m) => `[${m.source}] ${m.storyId} -> ${m.entityId}`
        ),
      },
      {
        testId: 'check-missing-translations',
        label: t('debug.checkMissingTranslations') || 'Missing Translations',
        count: validationReport.summary.missingTranslationKeysCount,
        isWarnOnly: false,
        details: validationReport.missingTranslationKeys.map(
          (mt) => `[${mt.lang}] ${mt.source}:${mt.id} (${mt.missingFields.join(', ')})`
        ),
      },
      {
        testId: 'check-near-identical-texts',
        label: t('debug.checkNearIdenticalTexts') || 'Near-Identical Texts',
        count: validationReport.summary.nearIdenticalTextsCount,
        isWarnOnly: true,
        details: validationReport.nearIdenticalTexts.map(
          (nt) => `[sim:${nt.similarity}] ${nt.sourceA}:${nt.idA} <-> ${nt.sourceB}:${nt.idB} — ${nt.preview}`
        ),
      },
      {
        testId: 'check-unreplaced-keys',
        label: t('debug.checkUnreplacedKeys') || 'Unreplaced Keys',
        count: validationReport.summary.unreplacedKeysCount,
        isWarnOnly: true,
        details: validationReport.unreplacedKeys.map(
          (uk) => `[${uk.reason}] ${uk.source}:${uk.key} (${uk.sample})`
        ),
      },
      {
        testId: 'check-glossary-mismatches',
        label: t('debug.checkGlossaryMismatches') || 'Glossary Mismatches',
        count: validationReport.summary.glossaryMismatchesCount,
        isWarnOnly: true,
        details: validationReport.glossaryMismatches.map(
          (gm) => `[${gm.lang}] ${gm.source}:${gm.id} "${gm.current}" -> "${gm.canonical}"`
        ),
      },
      {
        testId: 'check-story-translations',
        label: t('debug.checkStoryTranslations') || 'Incomplete Story Translations',
        count: validationReport.summary.storyTranslationWarningsCount,
        isWarnOnly: true,
        details: validationReport.storyTranslationWarnings.map(
          (sw) => `[${sw.lang}] ${sw.storyId}: ${sw.detail}`
        ),
      },
      {
        testId: 'check-duplicate-story-sections',
        label: t('debug.checkDuplicateStorySections') || 'Duplicate Story Sections',
        count: validationReport.summary.duplicateStorySectionsCount,
        isWarnOnly: true,
        details: validationReport.duplicateStorySections.map(
          (ds) => `[${ds.kind}:${ds.lang}] ${ds.storyId} (${ds.sections.join(' <-> ')}) — ${ds.preview}`
        ),
      },
      {
        testId: 'check-runtime-duplicate-sections',
        label: t('debug.checkRuntimeDuplicateSections') || 'Duplicate Rendered Section Titles',
        count: runtimeSectionWarnings.length,
        isWarnOnly: true,
        details: runtimeSectionWarnings.map(
          (rw) => `[rendered:${rw.lang}] ${rw.entryId} -> ${rw.duplicateTitles.join(', ')}`
        ),
      },
      {
        testId: 'check-entities-without-image',
        label: t('debug.checkEntitiesWithoutImage') || 'Entities Without Image',
        count: validationReport.summary.entitiesWithoutImageCount,
        isWarnOnly: true,
        details: validationReport.entitiesWithoutImage.map((item) => `[${item.type}] ${item.id}`),
      },
      {
        testId: 'check-missing-full-images',
        label: t('debug.checkMissingFullImages') || 'Missing Full-Res Images',
        count: validationReport.summary.missingFullImageFilesCount,
        isWarnOnly: true,
        details: validationReport.missingFullImageFiles.map((item) => `${item.id} -> ${item.image}`),
      },
      {
        testId: 'check-missing-story-covers',
        label: t('debug.checkMissingStoryCovers') || 'Stories Without Cover',
        count: validationReport.summary.missingStoryCoversCount,
        isWarnOnly: true,
        details: validationReport.missingStoryCovers.map(
          (mc) =>
            `[${mc.source}] ${mc.id} (${mc.title}) — expected ${mc.expectedCardPath} (800px) & ${mc.expectedFullPath} (1600px)`
        ),
      },
      {
        testId: 'check-entities-total',
        label: t('debug.checkEntitiesTotal') || 'Total Entities',
        count: validationReport.summary.totalEntities,
        isWarnOnly: true,
        details: [
          `Total catalog entities: ${validationReport.summary.totalEntities}`,
          `With artwork: ${validationReport.summary.totalEntities - validationReport.summary.entitiesWithoutImageCount}`,
          `Neutral placeholder cards: ${validationReport.summary.entitiesWithoutImageCount} (${Object.entries(typeCounts)
            .map(([k, v]) => `${k}:${v}`)
            .join(', ')})`,
        ],
      },
    ];
  }, [t, validationReport, runtimeSectionWarnings]);

  const activeValidationSlot = useMemo(
    () => validationSlots.find((s) => s.testId === selectedValidationSlot) ?? null,
    [validationSlots, selectedValidationSlot]
  );

  const translationReport = useMemo(() => validateAllModularStoryTranslations(), []);

  const storyCoverAuditList: StoryCoverAuditEntry[] = useMemo(() => {
    const inputs = [
      ...MODULAR_STORY_SUMMARIES.map((s) => ({
        id: s.id,
        title: s.title,
        source: 'modular' as const,
        image: s.image,
      })),
      ...PUBLIC_DOMAIN_STORIES.map((s) => ({
        id: s.id,
        title: s.title,
        source: 'publicDomain' as const,
        image: s.image,
      })),
    ];
    const runtimeOverrides = new Map<string, string>();
    for (const item of inputs) {
      const ov = getRuntimeStoryCoverOverride(item.id);
      if (ov) runtimeOverrides.set(item.id, ov);
    }
    const base = auditStoryCovers(inputs, undefined, runtimeOverrides);
    const merged = base.map((entry) => {
      const live = serverCoverStatuses[entry.id];
      if (!live) return entry;
      const hasDedicatedCard = entry.hasDedicatedStoryCard || live.cardExists;
      const hasDedicatedFull = entry.hasDedicatedStoryFull || live.fullExists;
      const hasAnyCover = entry.hasAnyCover || live.cardExists;
      const status = !hasAnyCover
        ? 'missing-cover'
        : !hasDedicatedCard
        ? 'legacy-entity-path'
        : !hasDedicatedFull
        ? 'missing-full'
        : 'complete';
      return {
        ...entry,
        currentImage:
          runtimeOverrides.get(entry.id) ||
          (live.cardExists ? entry.expectedCardPath : entry.currentImage),
        hasAnyCover,
        hasDedicatedStoryCard: hasDedicatedCard,
        hasDedicatedStoryFull: hasDedicatedFull,
        status,
      } satisfies StoryCoverAuditEntry;
    });
    const order: Record<StoryCoverAuditEntry['status'], number> = {
      'missing-cover': 0,
      'legacy-entity-path': 1,
      'missing-full': 2,
      complete: 3,
    };
    return merged.sort((a, b) => order[a.status] - order[b.status]);
  }, [storyCoverTick, serverCoverStatuses]);

  const missingCoverEntries = useMemo(
    () => storyCoverAuditList.filter((item) => !item.hasAnyCover),
    [storyCoverAuditList]
  );

  const handleUploadStoryCover = async (storyId: string, file: File) => {
    setUploadCoverError(null);
    setUploadingCoverStoryId(storyId);
    try {
      const buf = await file.arrayBuffer();
      const res = await fetch(
        `/api/debug/story-cover?storyId=${encodeURIComponent(storyId)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: buf,
        }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        storyId?: string;
        cardPath?: string;
        fullPath?: string;
        cardWidth?: number;
        fullWidth?: number;
        cardHash?: string;
        fullHash?: string;
      };
      if (!res.ok || !data?.ok || !data.cardPath) {
        throw new Error(data?.error || t('debug.storyCoversUploadError'));
      }
      const cacheBustedUrl = `${data.cardPath}?v=${Date.now()}`;
      setRuntimeStoryCoverOverride(storyId, cacheBustedUrl);
      setServerCoverStatuses((prev) => ({
        ...prev,
        [storyId]: {
          storyId,
          expectedCardPath: data.cardPath!,
          expectedFullPath: data.fullPath || prev[storyId]?.expectedFullPath || '',
          cardExists: true,
          fullExists: true,
          cardWidth: data.cardWidth ?? 800,
          fullWidth: data.fullWidth ?? 1600,
          cardHashed: true,
          fullHashed: true,
        },
      }));
      showNotice(
        t('debug.storyCoversUploadSuccess', {
          id: storyId,
          cardWidth: data.cardWidth ?? 800,
          fullWidth: data.fullWidth ?? 1600,
        }) || `Converted ${storyId} cover to WebP (${data.cardWidth}px + ${data.fullWidth}px)`
      );
    } catch (err) {
      setUploadCoverError(
        err instanceof Error ? err.message : t('debug.storyCoversUploadError')
      );
    } finally {
      setUploadingCoverStoryId(null);
    }
  };

  const handleSelectStyleMode = (nextMode: NarrationStyleMode) => {
    const saved = saveNarrationStyleMode(nextMode);
    setStyleMode(saved);
  };

  const handleTestNarration = async () => {
    if (isTestPlaying) {
      stopTestAudio();
      return;
    }
    const sampleRaw = DEBUG_TEST_NARRATION_SAMPLES[lang] || DEBUG_TEST_NARRATION_SAMPLES.ar;
    const { promptText } = buildGeminiPreparedTextAndPrompt(sampleRaw, lang, styleMode);
    const voiceName = resolveGeminiVoiceName(lang, testVoiceGender);

    stopTestAudio();
    setIsTestingNarration(true);
    setTestNarrationResult(null);

    try {
      const res = await sharedGeminiTtsQueue.synthesizeChunk({
        rawText: sampleRaw,
        lang,
        voiceGender: testVoiceGender,
        styleMode,
        bypassCache: true,
      });
      const durationSeconds = getWavDurationSeconds(res.wavBytes, 'audio/wav');
      setTestNarrationResult({
        mode: styleMode,
        voiceName: res.voiceName,
        promptSent: promptText,
        generationMs: res.generationMs,
        durationSeconds,
      });
      refreshLogs();

      if (typeof Audio !== 'undefined') {
        const copy = new Uint8Array(res.wavBytes.byteLength);
        copy.set(res.wavBytes);
        const blobUrl = URL.createObjectURL(new Blob([copy.buffer], { type: 'audio/wav' }));
        testAudioUrlRef.current = blobUrl;
        const audio = new Audio(blobUrl);
        testAudioRef.current = audio;
        audio.onended = () => stopTestAudio();
        audio.onerror = () => stopTestAudio();
        setIsTestPlaying(true);
        await audio.play().catch(() => {
          setIsTestPlaying(false);
        });
      }
    } catch (err) {
      setTestNarrationResult({
        mode: styleMode,
        voiceName,
        promptSent: promptText,
        generationMs: 0,
        durationSeconds: 0,
        error: err instanceof Error ? err.message : 'Test narration failed',
      });
      refreshLogs();
    } finally {
      setIsTestingNarration(false);
    }
  };

  const formatTimestamp = (iso: string): string => {
    try {
      const date = new Date(iso);
      if (Number.isNaN(date.getTime())) return iso;
      return date.toLocaleString(lang === 'ar' ? 'ar-EG' : lang, {
        dateStyle: 'short',
        timeStyle: 'medium',
      });
    } catch {
      return iso;
    }
  };

  const previewSamplesByLang: Record<AppLang, { title: string; blocks: StoryBlock[] }> = useMemo(
    () => ({
      ar: {
        title: 'نموذج عرض القارئ — عربي',
        blocks: [
          {
            type: 'p',
            text: 'انطلقت السفينة من مرسى البصرة مع الفجر، والريح تدفع أشرعتها البيضاء نحو الخليج بينما يراقب البحارة خط الأفق البعيد في صمت وخشوع.',
          },
          {
            type: 'p',
            text: 'وهذه فقرة ثانية توضّح المسافة المريحة بين الفقرات دون حشو ولا كتل فراغية ثقيلة، مع محاذاة طبيعية لبداية السطر.',
          },
          {
            type: 'verse',
            lines: [
              'سَرَيْنا وَضَوْءُ البَدْرِ يَهْدِي سَفِينَنَا',
              'عَلَى لُجَّةٍ تَطْوِي المَدَى وَالمَرَاسِيَا',
            ],
          },
          {
            type: 'quran',
            lines: ['لَقَدْ كَانَ لِسَبَإٍ فِي مَسْكَنِهِمْ آيَةٌ جَنَّتَانِ عَن يَمِينٍ وَشِمَالٍ'],
            source: 'سورة سبأ: 15',
          },
          {
            type: 'note',
            text: 'ملاحظة توثيقية مطوية افتراضياً: تختلف الروايات التراثية في ترتيب بعض المحطات البحرية، ويُفتح هذا الصندوق عند النقر فقط.',
          },
          { type: 'break' },
        ],
      },
      en: {
        title: 'Reader Typography Sample — English',
        blocks: [
          {
            type: 'p',
            text: 'From the quays of Basra the merchant vessel slipped into open water at dawn, carrying spices, linen, and tales whispered by seasoned navigators.',
          },
          {
            type: 'p',
            text: 'A second paragraph illustrates balanced measure width, subtle hyphenation, and crisp contrast across Light, Sepia, and Dark themes.',
          },
          {
            type: 'verse',
            lines: [
              'Across dark waters where no landmark stands,',
              'The steady stars still guide our distant hands.',
            ],
          },
          {
            type: 'quran',
            lines: ['لَقَدْ كَانَ لِسَبَإٍ فِي مَسْكَنِهِمْ آيَةٌ جَنَّتَانِ عَن يَمِينٍ وَشِمَالٍ'],
            source: 'سورة سبأ: 15',
          },
          {
            type: 'note',
            text: 'Collapsible scholarly note: sources preserve several variants of this itinerary across early manuscripts.',
          },
          { type: 'break' },
        ],
      },
      id: {
        title: 'Pratinjau Tipografi Pembaca — Indonesia',
        blocks: [
          {
            type: 'p',
            text: 'Dari dermaga Basrah kapal dagang bertolak saat fajar menyingsing, membawa rempah-rempah dan kisah para pelaut ulung melintasi cakrawala.',
          },
          {
            type: 'p',
            text: 'Paragraf kedua memperlihatkan jarak antarparagraf yang lega, tanda hubung otomatis, serta kontras warna yang nyaman di mata.',
          },
          {
            type: 'verse',
            lines: [
              'Di tengah ombak malam yang membentang luas,',
              'Bintang utara tetap menuntun arah pulang.',
            ],
          },
          {
            type: 'quran',
            lines: ['لَقَدْ كَانَ لِسَبَإٍ فِي مَسْكَنِهِمْ آيَةٌ جَنَّتَانِ عَن يَمِينٍ وَشِمَالٍ'],
            source: 'سورة سبأ: 15',
          },
          {
            type: 'note',
            text: 'Catatan naskah terlipat secara default: riwayat klasik mencatat beberapa variasi urutan perjalanan.',
          },
          { type: 'break' },
        ],
      },
      th: {
        title: 'ตัวอย่างการจัดหน้าผู้อ่าน — ภาษาไทย',
        blocks: [
          {
            type: 'p',
            text: 'เรือสินค้าออกเดินทางจากท่าเรือเมืองบัสราตั้งแต่รุ่งสาง แล่นผ่านผืนน้ำกว้างใหญ่ท่ามกลางสายลมทะเลและดวงดาวนำทางในยามค่ำคืน',
          },
          {
            type: 'p',
            text: 'ย่อหน้าที่สองนี้แสดงการตัดคำภาษาไทยอย่างเป็นธรรมชาติด้วย Noto Sans Thai และระยะห่างระหว่างย่อหน้าที่อ่านสบายตาบนหน้าจอมือถือ',
          },
          {
            type: 'verse',
            lines: [
              'ท่ามกลางคลื่นลมทะเลอันเวิ้งว้างไกล',
              'ดวงดาวยังส่องแสงนำทางสู่ฝั่งฝัน',
            ],
          },
          {
            type: 'quran',
            lines: ['لَقَدْ كَانَ لِسَبَإٍ فِي مَسْكَنِهِمْ آيَةٌ جَنَّتَانِ عَن يَمِينٍ وَشِمَالٍ'],
            source: 'سورة سبأ: 15',
          },
          {
            type: 'note',
            text: 'หมายเหตุเชิงอรรถแบบพับเก็บเริ่มต้น: ต้นฉบับโบราณบันทึกสำนวนและรายละเอียดบางตอนแตกต่างกันเล็กน้อย',
          },
          { type: 'break' },
        ],
      },
    }),
    []
  );

  const previewThemeTokens = READER_THEMES[previewTheme];
  const previewTextDir: 'rtl' | 'ltr' = previewLang === 'ar' ? 'rtl' : 'ltr';
  const previewTypography = getStoryReaderTypography(previewLang, previewFontSize, 'relaxed', 'naskh');
  const previewSample = previewSamplesByLang[previewLang];

  return (
    <div
      dir={dir}
      lang={lang}
      style={{
        backgroundColor: tokens.background,
        color: tokens.textPrimary,
      }}
      className="min-h-screen flex justify-center font-['Cairo',sans-serif] transition-colors"
    >
      <div
        style={{
          backgroundColor: tokens.surface,
          borderColor: tokens.border,
        }}
        className="w-full max-w-md min-h-screen flex flex-col border-x shadow-[0_0_40px_-10px_rgba(14,92,77,0.08)]"
      >
        {/* Sticky Top Bar */}
        <header
          style={{
            backgroundColor: isDark ? 'rgba(18, 51, 45, 0.95)' : 'rgba(255, 255, 255, 0.94)',
            borderColor: tokens.border,
          }}
          className="sticky top-0 z-30 backdrop-blur-md border-b px-4 py-3 flex items-center justify-between gap-2"
        >
          <button
            type="button"
            onClick={onBack}
            data-testid="debug-back-btn"
            style={{
              backgroundColor: tokens.card,
              color: tokens.deepAccent,
              borderColor: tokens.border,
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold border shadow-xs hover:opacity-90 cursor-pointer min-h-[44px]"
            aria-label={t('common.back') || 'العودة'}
          >
            <ArrowRight size={16} className={dir === 'ltr' ? 'rotate-180' : ''} />
            <span>{t('common.back') || 'العودة'}</span>
          </button>

          <div
            style={{
              backgroundColor: isDark ? 'rgba(127, 209, 174, 0.16)' : '#D6F4E7',
              borderColor: isDark ? 'rgba(127, 209, 174, 0.35)' : '#8EDBC0',
              color: isDark ? '#7FD1AE' : '#0E5C4D',
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border"
            data-testid="debug-log-count"
          >
            <Bug size={14} />
            <span>
              {logs.length} / {MAX_ERROR_LOGS}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 space-y-4 overflow-y-auto pb-12">
          {/* Header & Controls */}
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h1
                style={{ color: tokens.deepAccent }}
                className="font-['Aref_Ruqaa',serif] text-2xl font-bold"
              >
                {t('debug.title') || 'سجل الأخطاء والتشخيص'}
              </h1>
              <span
                data-testid="debug-current-build-id"
                dir="ltr"
                style={{
                  backgroundColor: tokens.surface,
                  borderColor: tokens.borderSubtle,
                  color: tokens.textSecondary,
                }}
                className="px-2.5 py-0.5 rounded-full border text-[10px] font-mono font-semibold"
              >
                {currentBuildId}
              </span>
            </div>
            <p style={{ color: tokens.textSecondary }} className="text-xs leading-relaxed">
              {t('debug.subtitle', { max: MAX_ERROR_LOGS }) ||
                `آخر ${MAX_ERROR_LOGS} خطأ مسجلاً محلياً على هذا الجهاز`}
            </p>
            {(() => {
              const reactCopies = getReactCopyCount();
              const isSingle = reactCopies === 1;
              return (
                <p
                  data-testid="debug-react-copies"
                  dir="ltr"
                  style={{
                    color: isSingle ? (isDark ? '#7CE0C3' : '#0E5C4D') : '#DC2626',
                  }}
                  className="text-xs font-mono font-semibold"
                >
                  {`React copies: ${reactCopies}`}
                </p>
              );
            })()}
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyAll}
              disabled={logs.length === 0}
              data-testid="debug-copy-all-btn"
              style={{
                backgroundColor: tokens.primaryMint,
                color: '#0E5C4D',
              }}
              className="flex-1 min-w-[120px] px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center justify-center gap-2 shadow-xs hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer min-h-[44px]"
            >
              <Copy size={15} />
              <span>{t('debug.copyAll') || 'نسخ الكل'}</span>
            </button>

            <button
              type="button"
              onClick={handleClearOld}
              disabled={oldLogsCount === 0}
              data-testid="debug-clear-old-btn"
              style={{
                backgroundColor: isDark ? 'rgba(245, 158, 11, 0.16)' : '#FFFBEB',
                borderColor: isDark ? 'rgba(245, 158, 11, 0.35)' : '#FDE68A',
                color: isDark ? '#FCD34D' : '#92400E',
              }}
              className="px-3.5 py-2.5 rounded-2xl text-xs font-bold border flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer min-h-[44px]"
            >
              <History size={15} />
              <span>{t('debug.clearOld') || 'مسح الأخطاء القديمة'}</span>
            </button>

            <button
              type="button"
              onClick={handleClear}
              disabled={logs.length === 0}
              data-testid="debug-clear-btn"
              style={{
                backgroundColor: isDark ? 'rgba(239, 68, 68, 0.16)' : '#FEF2F2',
                borderColor: isDark ? 'rgba(239, 68, 68, 0.35)' : '#FECACA',
                color: isDark ? '#FCA5A5' : '#B91C1C',
              }}
              className="px-4 py-2.5 rounded-2xl text-xs font-bold border flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer min-h-[44px]"
            >
              <Trash2 size={15} />
              <span>{t('debug.clear') || 'مسح'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={scrollToImageStudio}
            data-testid="debug-open-image-studio-btn"
            style={{
              backgroundColor: tokens.card,
              borderColor: tokens.deepAccent,
              color: tokens.deepAccent,
            }}
            className="w-full px-4 py-3 rounded-2xl border-2 text-xs font-bold flex items-center justify-between gap-2 shadow-xs hover:opacity-90 cursor-pointer min-h-[44px]"
          >
            <span className="inline-flex items-center gap-2">
              <ImageIcon size={16} />
              <span>استوديو الصور — Image Studio (البرومبتات، النسخ، والاعتماد)</span>
            </span>
            <ChevronLeft size={16} className={dir === 'ltr' ? 'rotate-180' : ''} />
          </button>

          {toast && (
            <div
              role="status"
              data-testid="debug-toast"
              style={{
                backgroundColor: isDark ? 'rgba(127, 209, 174, 0.18)' : '#D6F4E7',
                borderColor: isDark ? 'rgba(127, 209, 174, 0.4)' : '#8EDBC0',
                color: isDark ? '#A7E5C8' : '#0E5C4D',
              }}
              className="px-3.5 py-2.5 rounded-2xl border text-xs font-bold flex items-center gap-2"
            >
              <CheckCircle2 size={15} className="shrink-0" />
              <span>{toast}</span>
            </div>
          )}

          {/* Image Studio: Generation, Approval, Upload, Review & Check Panel */}
          <YarubImagesPanel onNotice={showNotice} />

          {/* Gemini TTS Telemetry & Cache Counters */}
          <Card
            variant="white"
            elevation="card"
            className="p-4 rounded-2xl border space-y-3"
            data-testid="debug-gemini-tts-stats"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Headphones size={17} style={{ color: tokens.deepAccent }} className="shrink-0" />
                <h2 style={{ color: tokens.deepAccent }} className="text-sm font-bold truncate">
                  {t('debug.geminiTtsTitle') || 'Gemini TTS Telemetry & Cache'}
                </h2>
              </div>
              <span
                data-testid="debug-gemini-daily-usage"
                style={{
                  backgroundColor: tokens.coolBlueTint,
                  color: tokens.coolBlueAccent,
                }}
                className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold shrink-0"
              >
                {ttsStats.dailyGeneratedCount} / {ttsStats.dailyLimit}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              {[
                {
                  testId: 'debug-gemini-generated',
                  label: t('debug.geminiGeneratedChunks') || 'Generated Chunks',
                  value: ttsStats.generatedChunks,
                  isAlert: false,
                },
                {
                  testId: 'debug-gemini-cache-hits',
                  label: t('debug.geminiCacheHits') || 'Cache Hits',
                  value: ttsStats.cacheHits,
                  isAlert: false,
                },
                {
                  testId: 'debug-gemini-last-gen-ms',
                  label: t('debug.geminiLastGenMs') || 'Last Chunk Gen',
                  value: `${ttsStats.lastChunkGenMs} ms`,
                  isAlert: false,
                },
                {
                  testId: 'debug-gemini-avg-gen-ms',
                  label: t('debug.geminiAvgGenMs') || 'Avg Chunk Gen',
                  value: `${ttsStats.avgChunkGenMs} ms`,
                  isAlert: false,
                },
                {
                  testId: 'debug-gemini-failures',
                  label: t('debug.geminiFailures') || 'Failures',
                  value: ttsStats.failures,
                  isAlert: ttsStats.failures > 0,
                },
                {
                  testId: 'debug-gemini-quota-errors',
                  label: t('debug.geminiQuotaErrors') || 'Quota Errors',
                  value: ttsStats.quotaErrors,
                  isAlert: ttsStats.quotaErrors > 0,
                },
              ].map((statRow) => (
                <div
                  key={statRow.testId}
                  data-testid={statRow.testId}
                  style={{
                    backgroundColor: tokens.surface,
                    borderColor: tokens.borderSubtle,
                  }}
                  className="p-2.5 rounded-xl border flex items-center justify-between gap-2"
                >
                  <span style={{ color: tokens.textSecondary }} className="font-semibold truncate">
                    {statRow.label}
                  </span>
                  <span
                    style={{ color: statRow.isAlert ? '#D97706' : tokens.deepAccent }}
                    className="font-mono font-bold shrink-0"
                  >
                    {statRow.value}
                  </span>
                </div>
              ))}
            </div>

            {/* Interactive Narration Style Mode Tester (Mode A vs Mode B) */}
            <div
              data-testid="debug-test-narration-panel"
              className="pt-3 border-t space-y-2.5"
              style={{ borderColor: tokens.borderSubtle }}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <Volume2 size={15} style={{ color: tokens.deepAccent }} />
                  <span style={{ color: tokens.deepAccent }} className="text-xs font-bold">
                    {t('debug.testNarrationTitle') || 'Test Narration (Mode A / Mode B)'}
                  </span>
                </div>
                <span
                  style={{ color: tokens.textSecondary }}
                  className="text-[10px] font-mono uppercase"
                >
                  {lang} • {resolveGeminiVoiceName(lang, testVoiceGender)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {(['A', 'B'] as const).map((modeOpt) => {
                  const selected = styleMode === modeOpt;
                  return (
                    <button
                      key={modeOpt}
                      type="button"
                      data-testid={`debug-style-mode-${modeOpt.toLowerCase()}`}
                      onClick={() => handleSelectStyleMode(modeOpt)}
                      aria-pressed={selected}
                      style={{
                        backgroundColor: selected ? tokens.deepAccent : tokens.surface,
                        color: selected ? (isDark ? '#0B2420' : '#FFFFFF') : tokens.textPrimary,
                        borderColor: selected ? tokens.deepAccent : tokens.borderSubtle,
                      }}
                      className="p-2 rounded-xl border text-[11px] font-bold text-start transition-all cursor-pointer min-h-[42px]"
                    >
                      <div>
                        {modeOpt === 'A'
                          ? t('debug.styleModeA') || 'Mode A (No prefix)'
                          : t('debug.styleModeB') || 'Mode B (Colon prefix)'}
                      </div>
                      <div
                        dir="ltr"
                        className="text-[9px] font-mono opacity-80 truncate mt-0.5"
                      >
                        {modeOpt === 'A' ? '"" (clean text)' : `"${NARRATION_STYLE_PREFIX.B}"`}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1">
                  {(['male', 'female'] as const).map((g) => {
                    const active = testVoiceGender === g;
                    return (
                      <button
                        key={g}
                        type="button"
                        data-testid={`debug-test-voice-${g}`}
                        onClick={() => setTestVoiceGender(g)}
                        style={{
                          backgroundColor: active ? tokens.primaryMint : tokens.surface,
                          color: active ? '#0E5C4D' : tokens.textSecondary,
                          borderColor: active ? tokens.deepAccent : tokens.borderSubtle,
                        }}
                        className="px-2.5 py-2 rounded-xl border text-[11px] font-bold cursor-pointer min-h-[40px]"
                      >
                        {g === 'male' ? t('speech.genderMan') : t('speech.genderWoman')}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  data-testid="debug-test-narration-btn"
                  onClick={() => void handleTestNarration()}
                  disabled={isTestingNarration}
                  style={{
                    backgroundColor: tokens.primaryMint,
                    color: '#0E5C4D',
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold shadow-xs hover:opacity-90 disabled:opacity-50 cursor-pointer min-h-[40px]"
                >
                  {isTestingNarration ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : isTestPlaying ? (
                    <Square size={14} />
                  ) : (
                    <Play size={14} />
                  )}
                  <span>
                    {isTestingNarration
                      ? t('debug.testNarrationRunning') || 'Generating…'
                      : isTestPlaying
                      ? t('speech.stop')
                      : t('debug.testNarrationBtn') || 'Test narration'}
                  </span>
                </button>
              </div>

              {testNarrationResult && (
                <div
                  data-testid="debug-test-narration-result"
                  style={{
                    backgroundColor: tokens.surface,
                    borderColor: testNarrationResult.error ? '#D9534F' : tokens.borderSubtle,
                  }}
                  className="p-2.5 rounded-xl border text-[11px] space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 font-mono text-[10px]" dir="ltr">
                    <span style={{ color: tokens.deepAccent }} className="font-bold">
                      Mode {testNarrationResult.mode} • {testNarrationResult.voiceName}
                    </span>
                    {!testNarrationResult.error && (
                      <span style={{ color: tokens.textSecondary }}>
                        {testNarrationResult.generationMs} ms • {testNarrationResult.durationSeconds.toFixed(1)}s
                      </span>
                    )}
                  </div>
                  <div
                    dir="auto"
                    style={{ color: tokens.textSecondary }}
                    className="text-[11px] leading-relaxed break-words"
                  >
                    {testNarrationResult.promptSent}
                  </div>
                  {testNarrationResult.error && (
                    <div className="text-red-600 dark:text-red-400 font-bold" dir="ltr">
                      {testNarrationResult.error}
                    </div>
                  )}
                </div>
              )}
            </div>
          </Card>

          {/* Entity & Content Validation Summary */}
          <Card
            variant="white"
            elevation="card"
            className="p-4 rounded-2xl border space-y-3"
            data-testid="debug-entity-validation"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck size={17} style={{ color: tokens.deepAccent }} className="shrink-0" />
                <div className="min-w-0">
                  <h2 style={{ color: tokens.deepAccent }} className="text-sm font-bold truncate">
                    {t('debug.entityValidationTitle') || 'Entity & Asset Validation'}
                  </h2>
                  <p style={{ color: tokens.textSecondary }} className="text-[10px] truncate">
                    {t('debug.slotHint') || 'اضغط على أي خانة لعرض تفاصيلها الكاملة'}
                  </p>
                </div>
              </div>
              <span
                data-testid="debug-validation-status"
                style={{
                  backgroundColor: validationReport.hasErrors
                    ? isDark
                      ? 'rgba(239, 68, 68, 0.2)'
                      : '#FEE2E2'
                    : isDark
                    ? 'rgba(127, 209, 174, 0.18)'
                    : '#D6F4E7',
                  color: validationReport.hasErrors
                    ? isDark
                      ? '#FCA5A5'
                      : '#991B1B'
                    : tokens.deepAccent,
                }}
                className="px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0"
              >
                {validationReport.hasErrors
                  ? t('debug.validationIssuesFound') || 'Issues Detected'
                  : t('debug.validationPass') || 'All Checks Passed'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              {validationSlots.map((row) => {
                const isSelected = selectedValidationSlot === row.testId;
                const isErr = !row.isWarnOnly && row.count > 0;
                const isWarn =
                  row.isWarnOnly &&
                  row.count > 0 &&
                  row.testId !== 'check-entities-total' &&
                  row.testId !== 'check-entities-without-image';
                return (
                  <button
                    key={row.testId}
                    type="button"
                    data-testid={row.testId}
                    aria-pressed={isSelected}
                    onClick={() =>
                      setSelectedValidationSlot((prev) => (prev === row.testId ? null : row.testId))
                    }
                    style={{
                      backgroundColor: isSelected
                        ? isDark
                          ? 'rgba(127, 209, 174, 0.16)'
                          : '#E8F7F0'
                        : tokens.surface,
                      borderColor: isSelected
                        ? tokens.deepAccent
                        : isErr
                        ? '#DC2626'
                        : isWarn
                        ? '#D97706'
                        : tokens.borderSubtle,
                    }}
                    className="p-2.5 rounded-xl border flex items-center justify-between gap-2 text-start transition-all cursor-pointer hover:opacity-90 min-h-[42px]"
                  >
                    <span style={{ color: tokens.textSecondary }} className="font-semibold truncate">
                      {row.label}
                    </span>
                    <span
                      style={{
                        color: isErr ? '#DC2626' : isWarn ? '#D97706' : tokens.deepAccent,
                      }}
                      className="font-mono font-bold shrink-0"
                    >
                      {row.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {activeValidationSlot && (
              <div
                data-testid="debug-validation-slot-detail"
                style={{
                  backgroundColor: tokens.surface,
                  borderColor: tokens.deepAccent,
                }}
                className="p-3 rounded-xl border space-y-2 text-[11px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span style={{ color: tokens.deepAccent }} className="font-bold truncate">
                      {activeValidationSlot.label}
                    </span>
                    <span
                      style={{
                        backgroundColor: tokens.coolBlueTint,
                        color: tokens.coolBlueAccent,
                      }}
                      className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold shrink-0"
                    >
                      {activeValidationSlot.count}
                    </span>
                  </div>
                  <button
                    type="button"
                    data-testid="debug-validation-slot-close"
                    onClick={() => setSelectedValidationSlot(null)}
                    style={{ color: tokens.textSecondary }}
                    className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-lg hover:opacity-80 cursor-pointer"
                  >
                    <X size={12} />
                    <span>{t('debug.slotClose') || 'إغلاق'}</span>
                  </button>
                </div>

                {activeValidationSlot.details.length === 0 ? (
                  <div
                    style={{ color: tokens.deepAccent }}
                    className="flex items-center gap-1.5 font-semibold"
                  >
                    <CheckCircle2 size={14} className="shrink-0" />
                    <span>{t('debug.slotHealthy') || 'هذه الخانة سليمة ولا توجد بها أي ملاحظات.'}</span>
                  </div>
                ) : (
                  <div
                    dir="ltr"
                    style={{ color: tokens.textSecondary, borderColor: tokens.borderSubtle }}
                    className="max-h-56 overflow-y-auto pt-1.5 border-t font-mono text-[10px] space-y-1 break-words"
                  >
                    {activeValidationSlot.details.map((line, idx) => (
                      <div key={idx} className="leading-relaxed">
                        {line}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Card>

          {/* Story Covers Audit & Auto-WebP Uploader (800px card + 1600px full) */}
          <Card
            variant="white"
            elevation="card"
            className="p-4 rounded-2xl border space-y-3"
            data-testid="debug-story-covers-panel"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ImageIcon size={17} style={{ color: tokens.deepAccent }} className="shrink-0" />
                <div className="min-w-0">
                  <h2 style={{ color: tokens.deepAccent }} className="text-sm font-bold truncate">
                    {t('debug.storyCoversTitle') || 'Story Covers Check & Auto-WebP Upload'}
                  </h2>
                  <p style={{ color: tokens.textSecondary }} className="text-[10px] leading-snug">
                    {t('debug.storyCoversDesc')}
                  </p>
                </div>
              </div>
              <span
                data-testid="debug-story-covers-summary-badge"
                style={{
                  backgroundColor:
                    missingCoverEntries.length > 0
                      ? isDark
                        ? 'rgba(245, 158, 11, 0.18)'
                        : '#FEF3C7'
                      : isDark
                      ? 'rgba(127, 209, 174, 0.18)'
                      : '#D6F4E7',
                  color:
                    missingCoverEntries.length > 0
                      ? isDark
                        ? '#FCD34D'
                        : '#92400E'
                      : tokens.deepAccent,
                }}
                className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold shrink-0"
              >
                {storyCoverAuditList.length - missingCoverEntries.length}/{storyCoverAuditList.length}
              </span>
            </div>

            {missingCoverEntries.length > 0 ? (
              <div
                data-testid="debug-story-covers-missing-alert"
                style={{
                  backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : '#FFFBEB',
                  borderColor: isDark ? 'rgba(245, 158, 11, 0.35)' : '#FDE68A',
                  color: isDark ? '#FCD34D' : '#92400E',
                }}
                className="p-2.5 rounded-xl border text-[11px] space-y-1"
              >
                <div className="font-bold">
                  {t('debug.storyCoversMissingSummary')}: {missingCoverEntries.length}
                </div>
                <div className="font-mono text-[10px]" dir="ltr">
                  {missingCoverEntries
                    .map((m) => `${m.id} (${m.title.ar}) -> ${m.expectedCardDiskPath}`)
                    .join(' | ')}
                </div>
              </div>
            ) : (
              <div
                style={{
                  backgroundColor: isDark ? 'rgba(127, 209, 174, 0.12)' : '#ECFDF5',
                  borderColor: isDark ? 'rgba(127, 209, 174, 0.35)' : '#A7F3D0',
                  color: tokens.deepAccent,
                }}
                className="p-2.5 rounded-xl border text-[11px] font-bold flex items-center gap-1.5"
              >
                <CheckCircle2 size={14} className="shrink-0" />
                <span>{t('debug.storyCoversAllCovered')}</span>
              </div>
            )}

            {uploadCoverError && (
              <div
                data-testid="debug-story-covers-error"
                className="p-2.5 rounded-xl border border-red-400/50 bg-red-500/10 text-[11px] text-red-600 dark:text-red-300 font-semibold"
              >
                {uploadCoverError}
              </div>
            )}

            <div className="space-y-2 max-h-96 overflow-y-auto pe-0.5">
              {storyCoverAuditList.map((st) => {
                const isUploading = uploadingCoverStoryId === st.id;
                const badgeStyle =
                  st.status === 'missing-cover'
                    ? {
                        bg: isDark ? 'rgba(239, 68, 68, 0.2)' : '#FEE2E2',
                        fg: isDark ? '#FCA5A5' : '#991B1B',
                        label: t('debug.storyCoverMissingBadge'),
                      }
                    : st.status === 'legacy-entity-path'
                    ? {
                        bg: isDark ? 'rgba(245, 158, 11, 0.18)' : '#FEF3C7',
                        fg: isDark ? '#FCD34D' : '#92400E',
                        label: t('debug.storyCoverLegacyBadge'),
                      }
                    : st.status === 'missing-full'
                    ? {
                        bg: tokens.coolBlueTint,
                        fg: tokens.coolBlueAccent,
                        label: t('debug.storyCoverMissingFullBadge'),
                      }
                    : {
                        bg: isDark ? 'rgba(127, 209, 174, 0.18)' : '#D6F4E7',
                        fg: tokens.deepAccent,
                        label: t('debug.storyCoverCompleteBadge'),
                      };

                return (
                  <div
                    key={st.id}
                    data-testid={`debug-story-cover-row-${st.id}`}
                    style={{
                      backgroundColor: tokens.surface,
                      borderColor:
                        st.status === 'missing-cover' ? '#DC2626' : tokens.borderSubtle,
                    }}
                    className="p-2.5 rounded-xl border flex items-start gap-2.5"
                  >
                    <div
                      style={{
                        borderColor: tokens.borderSubtle,
                        backgroundColor: tokens.card,
                      }}
                      className="w-12 h-12 rounded-lg overflow-hidden border shrink-0"
                    >
                      <EntityMedia
                        src={st.currentImage}
                        alt={st.title[lang] || st.title.ar}
                        entityId={st.id}
                        entityType="hero"
                        compact
                        viewerEnabled={false}
                      />
                    </div>

                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-1.5 flex-wrap">
                        <span
                          style={{ color: tokens.textPrimary }}
                          className="text-xs font-bold truncate"
                        >
                          {st.title[lang] || st.title.ar}
                        </span>
                        <span
                          style={{
                            backgroundColor: badgeStyle.bg,
                            color: badgeStyle.fg,
                          }}
                          className="px-2 py-0.5 rounded-full text-[9px] font-bold shrink-0"
                        >
                          {badgeStyle.label}
                        </span>
                      </div>

                      <div
                        dir="ltr"
                        style={{ color: tokens.textSecondary }}
                        className="text-[10px] font-mono leading-snug break-words space-y-0.5"
                      >
                        <div>
                          id: <strong style={{ color: tokens.textPrimary }}>{st.id}</strong>
                        </div>
                        <div>
                          800px: {st.expectedCardDiskPath}
                        </div>
                        <div>
                          1600px: {st.expectedFullDiskPath}
                        </div>
                        {st.currentImage && st.currentImage !== st.expectedCardPath && (
                          <div>
                            {t('debug.storyCoverCurrentPath')}: {st.currentImage}
                          </div>
                        )}
                      </div>

                      <div className="pt-1">
                        <label
                          data-testid={`story-cover-upload-btn-${st.id}`}
                          style={{
                            backgroundColor:
                              st.status === 'missing-cover'
                                ? tokens.primaryMint
                                : tokens.card,
                            color:
                              st.status === 'missing-cover'
                                ? '#0E5C4D'
                                : tokens.deepAccent,
                            borderColor: tokens.border,
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[10px] font-bold cursor-pointer hover:opacity-90"
                        >
                          {isUploading ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            <Upload size={12} />
                          )}
                          <span>
                            {isUploading
                              ? t('debug.storyCoversUploading')
                              : st.status === 'missing-cover'
                              ? t('debug.storyCoversUploadBtn')
                              : t('debug.storyCoversReplaceBtn')}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={Boolean(uploadingCoverStoryId)}
                            data-testid={`story-cover-upload-input-${st.id}`}
                            className="sr-only"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (file) {
                                void handleUploadStoryCover(st.id, file);
                              }
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Story Packs Validation Panel */}
          <Card
            variant="white"
            elevation="card"
            className="p-4 rounded-2xl border space-y-3"
            data-testid="debug-packs-panel"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <BookOpen size={17} style={{ color: tokens.deepAccent }} className="shrink-0" />
                <div className="min-w-0">
                  <h2 style={{ color: tokens.deepAccent }} className="text-sm font-bold truncate">
                    Packs
                  </h2>
                  <p style={{ color: tokens.textSecondary }} className="text-[10px] truncate">
                    Declared vs loaded stats, entity reuse, map points, Quran refs & verify checklists.
                  </p>
                </div>
              </div>
              <span
                data-testid="debug-packs-count-badge"
                style={{
                  backgroundColor: packReports.some((r) => r.hasMismatch)
                    ? isDark
                      ? 'rgba(239, 68, 68, 0.2)'
                      : '#FEE2E2'
                    : isDark
                    ? 'rgba(127, 209, 174, 0.18)'
                    : '#D6F4E7',
                  color: packReports.some((r) => r.hasMismatch)
                    ? isDark
                      ? '#FCA5A5'
                      : '#B91C1C'
                    : isDark
                    ? '#7FD1AE'
                    : '#0E5C4D',
                }}
                className="px-2.5 py-1 rounded-full text-[11px] font-bold font-mono shrink-0"
              >
                {packReports.length} packs
              </span>
            </div>

            {packLoadError && (
              <div className="p-2.5 rounded-xl border border-red-400/50 bg-red-500/10 text-red-600 dark:text-red-300 text-xs">
                {packLoadError}
              </div>
            )}

            <div className="space-y-2.5">
              {packReports.map((rep) => {
                const verifyOpen = expandedVerifyPackId === rep.id;
                const totalVerify = rep.verifyByChapter.reduce(
                  (acc, g) => acc + g.claims.length,
                  0
                );
                return (
                  <div
                    key={rep.id}
                    data-testid={`debug-pack-row-${rep.id}`}
                    style={{
                      borderColor: rep.hasMismatch ? '#EF4444' : tokens.borderSubtle,
                      backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(14,92,77,0.03)',
                    }}
                    className="rounded-xl border p-3 space-y-2 text-[11px]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span style={{ color: tokens.deepAccent }} className="font-bold">
                          {rep.title}
                        </span>{' '}
                        <span style={{ color: tokens.textSecondary }} className="font-mono text-[10px]">
                          ({rep.id})
                        </span>
                      </div>
                      <span
                        data-testid={`debug-pack-status-${rep.id}`}
                        style={{
                          backgroundColor: rep.hasMismatch ? '#FEE2E2' : '#D6F4E7',
                          color: rep.hasMismatch ? '#B91C1C' : '#0E5C4D',
                        }}
                        className="px-2 py-0.5 rounded-full font-bold text-[10px]"
                      >
                        {rep.hasMismatch ? 'MISMATCH' : 'OK'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[10px]">
                      <div>
                        <span style={{ color: tokens.textSecondary }}>Chapters: </span>
                        <span className={rep.expected.chapters !== rep.loaded.chapters ? 'text-red-500 font-bold' : ''}>
                          {rep.loaded.chapters}/{rep.expected.chapters}
                        </span>
                      </div>
                      <div>
                        <span style={{ color: tokens.textSecondary }}>Words: </span>
                        <span className={rep.expected.words !== rep.loaded.words ? 'text-red-500 font-bold' : ''}>
                          {rep.loaded.words}/{rep.expected.words}
                        </span>
                      </div>
                      <div>
                        <span style={{ color: tokens.textSecondary }}>Blocks: </span>
                        <span className={rep.expected.blocks !== rep.loaded.blocks ? 'text-red-500 font-bold' : ''}>
                          {rep.loaded.blocks}/{rep.expected.blocks}
                        </span>
                      </div>
                      <div>
                        <span style={{ color: tokens.textSecondary }}>Map pts: </span>
                        <span>{rep.mapPointsCount}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px]">
                      <span>
                        <span style={{ color: tokens.textSecondary }}>Entities: </span>
                        <strong className="font-mono">{rep.entityMerge.added.length}</strong> added,{' '}
                        <strong className="font-mono">{rep.entityMerge.reused.length}</strong> reused
                      </span>
                      {rep.quranBlocks.length > 0 && (
                        <span>
                          <span style={{ color: tokens.textSecondary }}>Quran blocks: </span>
                          {rep.quranBlocks
                            .map((q) => `${q.ref} (${q.hasText ? 'text' : 'ref-only'})`)
                            .join(', ')}
                        </span>
                      )}
                    </div>

                    {totalVerify > 0 && (
                      <div>
                        <button
                          type="button"
                          onClick={() => setExpandedVerifyPackId(verifyOpen ? null : rep.id)}
                          style={{ color: tokens.deepAccent }}
                          className="text-[10px] font-bold underline cursor-pointer"
                        >
                          {verifyOpen ? 'Hide' : 'Show'} verify checklist ({totalVerify} claims)
                        </button>
                        {verifyOpen && (
                          <div className="mt-2 space-y-2 max-h-56 overflow-y-auto pe-1">
                            {rep.verifyByChapter.map((group) => (
                              <div key={`${rep.id}-${group.chapter}`} className="space-y-0.5">
                                <div style={{ color: tokens.deepAccent }} className="font-mono font-bold text-[10px]">
                                  {group.chapter}
                                </div>
                                <ul className="list-disc ps-4 space-y-0.5" style={{ color: tokens.textSecondary }}>
                                  {group.claims.map((claim, cIdx) => (
                                    <li key={cIdx} dir="rtl" className="text-start">
                                      {claim}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Pack Images Table */}
          <Card
            variant="white"
            elevation="card"
            className="p-4 rounded-2xl border space-y-3"
            data-testid="debug-pack-images-panel"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ImageIcon size={17} style={{ color: tokens.deepAccent }} className="shrink-0" />
                <div className="min-w-0">
                  <h2 style={{ color: tokens.deepAccent }} className="text-sm font-bold truncate">
                    Pack images
                  </h2>
                  <p style={{ color: tokens.textSecondary }} className="text-[10px] truncate">
                    {packImages.filter((i) => i.status === 'found').length} found •{' '}
                    {packImages.filter((i) => i.status === 'missing').length} missing •{' '}
                    {packImages.length} total
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                {(['all', 'missing', 'found'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setPackImageFilter(f)}
                    style={{
                      backgroundColor: packImageFilter === f ? tokens.deepAccent : 'transparent',
                      color: packImageFilter === f ? '#FFFFFF' : tokens.textSecondary,
                      borderColor: tokens.borderSubtle,
                    }}
                    className="px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer capitalize"
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto max-h-80 overflow-y-auto">
              <table className="w-full text-[10px] border-collapse">
                <thead>
                  <tr style={{ borderColor: tokens.borderSubtle }} className="border-b text-start">
                    <th className="py-1.5 px-2 text-start">Pack</th>
                    <th className="py-1.5 px-2 text-start">File</th>
                    <th className="py-1.5 px-2 text-start">Status</th>
                    <th className="py-1.5 px-2 text-end">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {packImages
                    .filter((img) => packImageFilter === 'all' || img.status === packImageFilter)
                    .map((img, idx) => (
                      <tr
                        key={`${img.packId}-${img.file}-${idx}`}
                        style={{ borderColor: tokens.borderSubtle }}
                        className="border-b"
                      >
                        <td className="py-1.5 px-2 font-mono whitespace-nowrap">{img.packId}</td>
                        <td className="py-1.5 px-2 font-mono break-all" title={img.title}>
                          {img.file}
                        </td>
                        <td className="py-1.5 px-2 whitespace-nowrap">
                          <span
                            style={{
                              backgroundColor: img.status === 'found' ? '#D6F4E7' : '#FEE2E2',
                              color: img.status === 'found' ? '#0E5C4D' : '#B91C1C',
                            }}
                            className="px-1.5 py-0.5 rounded-full font-bold"
                          >
                            {img.status}
                          </span>
                        </td>
                        <td className="py-1.5 px-2 text-end whitespace-nowrap">
                          <button
                            type="button"
                            onClick={async () => {
                              const payload = img.artStyleLine
                                ? `${img.prompt}\n\n${img.artStyleLine}`
                                : img.prompt;
                              const ok = await copyTextSafely(payload);
                              showNotice(ok ? 'Prompt copied' : 'Failed to copy prompt');
                            }}
                            style={{ color: tokens.deepAccent, borderColor: tokens.borderSubtle }}
                            className="px-2 py-1 rounded-lg border font-bold inline-flex items-center gap-1 cursor-pointer hover:opacity-80"
                          >
                            <Copy size={11} />
                            <span>Copy prompt</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
              {packImages.length === 0 && (
                <p style={{ color: tokens.textSecondary }} className="text-[11px] py-3 text-center">
                  No pack image prompts loaded (requires server route /api/debug/pack-images).
                </p>
              )}
            </div>
          </Card>

          {/* Firebase Connectivity, Auth, Rules & Admin Storage Uploader */}
          <FirebaseCheckPanel onNotice={showNotice} />

          {/* Verse Slots Panel */}
          <Card
            variant="white"
            elevation="card"
            className="p-4 rounded-2xl border space-y-3"
            data-testid="debug-verse-slots-panel"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 style={{ color: tokens.deepAccent }} className="text-sm font-bold truncate">
                  Verse slots
                </h2>
                <p style={{ color: tokens.textSecondary }} className="text-[10px]">
                  {verseSlots.filter((v) => v.status === 'verified').length} verified •{' '}
                  {verseSlots.filter((v) => v.status === 'filled-unverified').length} unverified •{' '}
                  {verseSlots.filter((v) => v.status === 'empty').length} empty ({verseSlots.length} total)
                </p>
              </div>
              {devToolsEnabled && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      window.history.pushState(null, '', '/debug/verses');
                      window.dispatchEvent(new PopStateEvent('popstate'));
                    }}
                    style={{ backgroundColor: '#0E5C4D', color: '#FFFFFF' }}
                    className="px-2.5 py-1.5 rounded-xl text-[10px] font-bold cursor-pointer"
                  >
                    Open Verse Editor
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      window.history.pushState(null, '', '/debug/translate');
                      window.dispatchEvent(new PopStateEvent('popstate'));
                    }}
                    style={{ backgroundColor: tokens.primaryMint, color: '#0E5C4D' }}
                    className="px-2.5 py-1.5 rounded-xl text-[10px] font-bold cursor-pointer"
                  >
                    Translation Workbench
                  </button>
                </div>
              )}
            </div>

            <div className="overflow-x-auto max-h-60 overflow-y-auto">
              <table className="w-full text-[10px] border-collapse">
                <thead>
                  <tr style={{ borderColor: tokens.borderSubtle }} className="border-b text-start">
                    <th className="py-1.5 px-2 text-start">ID</th>
                    <th className="py-1.5 px-2 text-start">Story</th>
                    <th className="py-1.5 px-2 text-start">Chapter</th>
                    <th className="py-1.5 px-2 text-end">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {verseSlots.map((slot) => (
                    <tr key={slot.id} style={{ borderColor: tokens.borderSubtle }} className="border-b">
                      <td className="py-1.5 px-2 font-mono">{slot.id}</td>
                      <td className="py-1.5 px-2">{slot.packId}</td>
                      <td className="py-1.5 px-2 font-mono">{slot.chapterId}</td>
                      <td className="py-1.5 px-2 text-end">
                        <span
                          style={{
                            backgroundColor:
                              slot.status === 'verified'
                                ? '#D6F4E7'
                                : slot.status === 'filled-unverified'
                                ? '#FEF3C7'
                                : '#FEE2E2',
                            color:
                              slot.status === 'verified'
                                ? '#0E5C4D'
                                : slot.status === 'filled-unverified'
                                ? '#B45309'
                                : '#B91C1C',
                          }}
                          className="px-2 py-0.5 rounded-full font-bold"
                        >
                          {slot.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {verseSlots.length === 0 && (
                <p style={{ color: tokens.textSecondary }} className="text-[11px] py-2 text-center">
                  No verse slots detected in loaded packs.
                </p>
              )}
            </div>
          </Card>

          {/* Entity Descriptions Check Panel */}
          {entityDescReport && (
            <Card
              variant="white"
              elevation="card"
              className="p-4 rounded-2xl border space-y-3"
              data-testid="debug-entity-descriptions-check"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 style={{ color: tokens.deepAccent }} className="text-sm font-bold truncate">
                    Entity descriptions check
                  </h2>
                  <p style={{ color: tokens.textSecondary }} className="text-[10px]">
                    Story &ldquo;يعرب بن قحطان&rdquo;: total entities, described, still empty (must be 0), and Arabic duplicate check.
                  </p>
                </div>
                <span
                  data-testid="debug-entity-desc-status"
                  style={{
                    backgroundColor: entityDescReport.passed ? '#D6F4E7' : '#FEE2E2',
                    color: entityDescReport.passed ? '#0E5C4D' : '#B91C1C',
                  }}
                  className="px-2.5 py-0.5 rounded-full text-[10px] font-bold font-mono shrink-0"
                >
                  {entityDescReport.passed ? 'PASS' : 'FAIL'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px]">
                <div
                  style={{ backgroundColor: tokens.surface, borderColor: tokens.borderSubtle }}
                  className="p-2.5 rounded-xl border"
                >
                  <div style={{ color: tokens.textSecondary }} className="text-[10px]">Entities</div>
                  <div data-testid="debug-entity-desc-total" style={{ color: tokens.textPrimary }} className="font-bold text-sm">
                    {entityDescReport.totalEntities}
                  </div>
                </div>
                <div
                  style={{ backgroundColor: tokens.surface, borderColor: tokens.borderSubtle }}
                  className="p-2.5 rounded-xl border"
                >
                  <div style={{ color: tokens.textSecondary }} className="text-[10px]">With description</div>
                  <div data-testid="debug-entity-desc-filled" style={{ color: '#0E5C4D' }} className="font-bold text-sm">
                    {entityDescReport.withDescription}
                  </div>
                </div>
                <div
                  style={{ backgroundColor: tokens.surface, borderColor: tokens.borderSubtle }}
                  className="p-2.5 rounded-xl border"
                >
                  <div style={{ color: tokens.textSecondary }} className="text-[10px]">Still empty</div>
                  <div
                    data-testid="debug-entity-desc-empty"
                    style={{ color: entityDescReport.emptyCount === 0 ? '#0E5C4D' : '#B91C1C' }}
                    className="font-bold text-sm"
                  >
                    {entityDescReport.emptyCount}
                  </div>
                </div>
                <div
                  style={{ backgroundColor: tokens.surface, borderColor: tokens.borderSubtle }}
                  className="p-2.5 rounded-xl border"
                >
                  <div style={{ color: tokens.textSecondary }} className="text-[10px]">Added / Kept</div>
                  <div style={{ color: tokens.textPrimary }} className="font-bold text-sm">
                    {entityDescReport.addedFromPack} / {entityDescReport.reusedFromRegistry}
                  </div>
                </div>
              </div>

              <div style={{ color: tokens.textSecondary }} className="text-[10px] font-mono">
                Duplicate Arabic names: {entityDescReport.duplicateNames.length} • Missing fictional prefix: {entityDescReport.missingFictionalPrefixIds.length}
              </div>

              {entityDescReport.emptyIds.length > 0 && (
                <div className="p-2 rounded-lg bg-red-500/10 border border-red-400/40 text-red-600 text-[10px] font-mono">
                  Empty: {entityDescReport.emptyIds.join(', ')}
                </div>
              )}
              {entityDescReport.duplicateNames.length > 0 && (
                <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-400/40 text-amber-700 text-[10px] font-mono">
                  Duplicates: {entityDescReport.duplicateNames.join(', ')}
                </div>
              )}
              {entityDescReport.missingFictionalPrefixIds.length > 0 && (
                <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-400/40 text-amber-700 text-[10px] font-mono">
                  Missing fictional prefix: {entityDescReport.missingFictionalPrefixIds.join(', ')}
                </div>
              )}
            </Card>
          )}

          {/* Pack v2 Check Panel */}
          {packV2Reports.length > 0 && (
            <Card
              variant="white"
              elevation="card"
              className="p-4 rounded-2xl border space-y-3"
              data-testid="debug-pack-v2-check-panel"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 style={{ color: tokens.deepAccent }} className="text-sm font-bold truncate">
                    Pack v2 check
                  </h2>
                  <p style={{ color: tokens.textSecondary }} className="text-[10px]">
                    Manifest integrity, 6 book files, word/chapter counts, entity duplicate IDs, images, Quran & prophet rules.
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-emerald-100 text-emerald-800 shrink-0">
                  {packV2Reports.length} v2
                </span>
              </div>

              {packV2Reports.map((rep) => {
                const ok =
                  rep.manifestValid &&
                  rep.missingBooks.length === 0 &&
                  !rep.quranVerseTextFound &&
                  rep.prophetFaceCount === 0;
                return (
                  <div
                    key={rep.id}
                    data-testid={`debug-pack-v2-row-${rep.id}`}
                    style={{ borderColor: tokens.borderSubtle }}
                    className="rounded-xl border p-3 space-y-2 text-[10px] font-mono"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span style={{ color: tokens.deepAccent }} className="font-bold text-[11px]">
                        {rep.title} ({rep.id})
                      </span>
                      <span
                        style={{
                          backgroundColor: ok ? '#D6F4E7' : '#FEE2E2',
                          color: ok ? '#0E5C4D' : '#B91C1C',
                        }}
                        className="px-2 py-0.5 rounded-full font-bold"
                      >
                        {ok ? 'VALID' : 'CHECK'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      <div>Books: {rep.booksPresent}/{rep.booksExpected}</div>
                      <div>Chapters: {rep.chaptersLoaded}/{rep.chaptersDeclared}</div>
                      <div>Words: {rep.wordsLoaded.toLocaleString()}/{rep.wordsDeclared.toLocaleString()}</div>
                      <div>Pending ch: {rep.chaptersPending}</div>
                      <div>Resolved entities: {rep.resolvedEntityIds}</div>
                      <div>Images: {rep.uploadedImageCount}/{rep.imagePromptsDeclared} ({rep.missingImageCount} missing)</div>
                      <div>Entities: {rep.entitiesDeclared}</div>
                      <div>Quran markers: {rep.inlineQuranMarkers.length}</div>
                      <div>Quran verse text: {rep.quranVerseTextFound ? 'YES!' : '0'}</div>
                      <div>Prophet faces: {rep.prophetFaceCount}</div>
                      <div>Unresolved refs: {rep.unresolvedEntityIds.length}</div>
                      <div className={rep.duplicateEntityIds.length > 0 ? 'text-amber-600 font-bold' : ''}>
                        Dup entity IDs: {rep.duplicateEntityIds.length}
                      </div>
                    </div>

                    {Object.keys(rep.wordsByTypeLoaded || {}).length > 0 && (
                      <div style={{ color: tokens.textSecondary }}>
                        wordsByType: {Object.entries(rep.wordsByTypeLoaded).map(([k, v]) => `${k}=${v}`).join(' • ')}
                      </div>
                    )}

                    {rep.duplicateEntityIds.length > 0 && (
                      <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 space-y-0.5">
                        <div className="font-bold">Flagged duplicate IDs in source manifest:</div>
                        {rep.duplicateEntityIds.map((dup) => (
                          <div key={dup.id}>
                            • {dup.id}: {dup.firstName} / {dup.secondName}
                          </div>
                        ))}
                      </div>
                    )}

                    {rep.inlineQuranMarkers.length > 0 && (
                      <div style={{ color: tokens.textSecondary }}>
                        Inline Quran markers (no verse text):{' '}
                        {rep.inlineQuranMarkers.map((m) => `${m.chapterId} ${m.ref}`).join(', ')}
                      </div>
                    )}
                  </div>
                );
              })}
            </Card>
          )}

          {/* Map Checks Panel (v2 regional atlas) */}
          <Card
            variant="white"
            elevation="card"
            className="p-4 rounded-2xl border space-y-3"
            data-testid="debug-map-checks-panel"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 style={{ color: tokens.deepAccent }} className="text-sm font-bold truncate">
                  Map checks
                </h2>
                {mapCheckReport ? (
                  <p style={{ color: tokens.textSecondary }} className="text-[10px]">
                    v{mapCheckReport.version} • {mapCheckReport.totalRegions} regions •{' '}
                    {mapCheckReport.totalCuratedPlaces} curated • {mapCheckReport.totalStoryPoints} story mapPoints •{' '}
                    {mapCheckReport.insideBoundsCount} inside / {mapCheckReport.outsideBoundsCount} outside •{' '}
                    {mapCheckReport.seaNonPortCount} sea-non-port •{' '}
                    {mapCheckReport.duplicateCoordsCount} dup •{' '}
                    {mapCheckReport.missingNamesCount} missing names
                  </p>
                ) : (
                  <p style={{ color: tokens.textSecondary }} className="text-[10px]">
                    Loading map-regions.json validation...
                  </p>
                )}
              </div>
              {mapCheckReport && (
                <div className="flex flex-wrap gap-1.5 text-[10px] font-mono">
                  {Object.entries(mapCheckReport.renderMsByRegion).map(([regId, ms]) => (
                    <span
                      key={regId}
                      style={{ backgroundColor: tokens.surface, borderColor: tokens.borderSubtle }}
                      className="px-2 py-0.5 rounded-full border"
                    >
                      {regId}: {ms}ms ({mapCheckReport.perRegionCounts[regId]?.totalPins ?? 0})
                    </span>
                  ))}
                  <span
                    style={{ backgroundColor: tokens.surface, borderColor: tokens.borderSubtle }}
                    className="px-2 py-0.5 rounded-full border"
                  >
                    other: {mapCheckReport.perRegionCounts.other?.totalPins ?? 0}
                  </span>
                </div>
              )}
            </div>

            {mapCheckReport && (
              <div className="overflow-x-auto max-h-60 overflow-y-auto">
                <table className="w-full text-[10px] border-collapse">
                  <thead>
                    <tr style={{ borderColor: tokens.borderSubtle }} className="border-b text-start">
                      <th className="py-1.5 px-2 text-start">Region / Source</th>
                      <th className="py-1.5 px-2 text-start">Point</th>
                      <th className="py-1.5 px-2 text-start">Bounds</th>
                      <th className="py-1.5 px-2 text-end">Flags</th>
                    </tr>
                  </thead>
                  <tbody>
                    {mapCheckReport.flagged.slice(0, 60).map((p, idx) => (
                      <tr key={`${p.id}-${idx}`} style={{ borderColor: tokens.borderSubtle }} className="border-b">
                        <td className="py-1.5 px-2 font-mono">{p.regionId} ({p.source})</td>
                        <td className="py-1.5 px-2">{p.nameAr}</td>
                        <td className="py-1.5 px-2 font-bold">
                          {p.insideBounds ? 'inside-bounds' : 'outside'}
                        </td>
                        <td className="py-1.5 px-2 text-end font-mono text-amber-600">
                          {[
                            !p.onLand && !p.isCoastalOrPort ? 'SEA' : '',
                            p.duplicateWith.length > 0 ? 'dup' : '',
                            p.missingUiNames.length > 0 ? `missing:${p.missingUiNames.join(',')}` : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {mapCheckReport.flagged.length === 0 && (
                  <p style={{ color: tokens.deepAccent }} className="text-[11px] font-bold py-2 text-center">
                    All regional places & story mapPoints passed bounds, land/port, duplicate, and name checks.
                  </p>
                )}
              </div>
            )}
          </Card>

          {/* Story Translation Progress & Structural Validation */}
          <Card
            variant="white"
            elevation="card"
            className="p-4 rounded-2xl border space-y-3"
            data-testid="debug-translation-progress"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Globe size={17} style={{ color: tokens.deepAccent }} className="shrink-0" />
                <div className="min-w-0">
                  <h2 style={{ color: tokens.deepAccent }} className="text-sm font-bold truncate">
                    {t('debug.translationProgressTitle') || 'Translation progress'}
                  </h2>
                  <p style={{ color: tokens.textSecondary }} className="text-[10px] truncate">
                    {t('debug.translationProgressDesc') ||
                      'Story chapter translations compared against Arabic sources and glossary.'}
                  </p>
                </div>
              </div>
              <span
                data-testid="debug-translation-status-badge"
                style={{
                  backgroundColor: !translationReport.isValid
                    ? isDark
                      ? 'rgba(239, 68, 68, 0.2)'
                      : '#FEE2E2'
                    : isDark
                    ? 'rgba(127, 209, 174, 0.18)'
                    : '#D6F4E7',
                  color: !translationReport.isValid
                    ? isDark
                      ? '#FCA5A5'
                      : '#991B1B'
                    : tokens.deepAccent,
                }}
                className="px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0"
              >
                {!translationReport.isValid
                  ? t('debug.validationIssuesFound') || 'Issues Detected'
                  : t('debug.translationValidBadge') || 'Structure verified'}
              </span>
            </div>

            {/* Per-Language Aggregate Pills */}
            <div className="grid grid-cols-3 gap-2 text-[11px]">
              {TARGET_TRANSLATION_LANGS.map((tLang) => {
                const stat = translationReport.totalsByLang[tLang];
                const translatedCount = stat.done + stat.needsReview;
                return (
                  <div
                    key={tLang}
                    data-testid={`debug-translation-lang-${tLang}`}
                    style={{
                      backgroundColor: tokens.surface,
                      borderColor: stat.errors > 0 ? '#DC2626' : tokens.borderSubtle,
                    }}
                    className="p-2.5 rounded-xl border space-y-1"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        style={{ color: tokens.deepAccent }}
                        className="font-mono font-bold uppercase"
                      >
                        {tLang}
                      </span>
                      <span
                        style={{ color: tokens.textPrimary }}
                        className="font-mono font-bold"
                      >
                        {translatedCount}/{translationReport.totalChaptersWithArabicSource}
                      </span>
                    </div>
                    <div
                      style={{ color: tokens.textSecondary }}
                      className="text-[10px] flex flex-wrap gap-x-2"
                    >
                      <span>{t('debug.statusNeedsReview')}: {stat.needsReview}</span>
                      <span>{t('debug.statusMissing')}: {stat.missing}</span>
                      {stat.done > 0 && <span>{t('debug.statusDone')}: {stat.done}</span>}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Per-Story Matrix */}
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] border-collapse">
                <thead>
                  <tr
                    style={{
                      color: tokens.textSecondary,
                      borderColor: tokens.borderSubtle,
                    }}
                    className="border-b text-start"
                  >
                    <th className="py-1.5 pe-2 text-start font-semibold">Story</th>
                    <th className="py-1.5 px-1.5 text-center font-mono">EN</th>
                    <th className="py-1.5 px-1.5 text-center font-mono">ID</th>
                    <th className="py-1.5 ps-1.5 text-center font-mono">TH</th>
                  </tr>
                </thead>
                <tbody>
                  {translationReport.stories.map((st) => {
                    const storyLabel = st.titles[lang] || st.titles.en || st.storyId;
                    return (
                      <tr
                        key={st.storyId}
                        data-testid={`debug-translation-story-${st.storyId}`}
                        style={{ borderColor: tokens.borderSubtle }}
                        className="border-b last:border-b-0"
                      >
                        <td className="py-1.5 pe-2 font-semibold truncate max-w-[150px]">
                          <div>{storyLabel}</div>
                          {st.totalChapters > st.chaptersWithArabicSource && (
                            <div
                              style={{ color: tokens.textSecondary }}
                              className="text-[9px] font-normal"
                            >
                              {st.totalChapters - st.chaptersWithArabicSource} {t('debug.noArabicSourceLabel')}
                            </div>
                          )}
                        </td>
                        {TARGET_TRANSLATION_LANGS.map((tLang) => {
                          const cell = st.byLang[tLang];
                          const ready = cell.done + cell.needsReview;
                          const allReady = ready === st.chaptersWithArabicSource && cell.errors === 0;
                          return (
                            <td
                              key={tLang}
                              className="py-1.5 px-1.5 text-center font-mono font-bold"
                              style={{
                                color:
                                  cell.errors > 0
                                    ? '#DC2626'
                                    : allReady
                                    ? tokens.deepAccent
                                    : '#D97706',
                              }}
                            >
                              {ready}/{st.chaptersWithArabicSource}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {translationReport.issues.length > 0 && (
              <div
                data-testid="debug-translation-issues"
                style={{
                  backgroundColor: tokens.surface,
                  borderColor: tokens.borderSubtle,
                }}
                className="p-2.5 rounded-xl border space-y-1.5 max-h-48 overflow-y-auto"
              >
                <div style={{ color: tokens.deepAccent }} className="text-[11px] font-bold">
                  {t('debug.translationErrorsTitle')} ({translationReport.issues.length})
                </div>
                {translationReport.issues.slice(0, 25).map((issue, idx) => (
                  <div
                    key={`${issue.storyId}-${issue.chapterId}-${issue.lang}-${idx}`}
                    dir="ltr"
                    style={{
                      color: issue.severity === 'error' ? '#DC2626' : '#D97706',
                    }}
                    className="font-mono text-[10px] leading-snug break-words"
                  >
                    [{issue.severity.toUpperCase()}] {issue.storyId}/{issue.chapterId} ({issue.lang}): {issue.detail}
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Reader Preview Card: exercises p, verse, quran, note, break across 4 langs, 3 themes, 5 sizes */}
          <Card
            variant="white"
            elevation="card"
            className="p-4 rounded-2xl border space-y-3"
            data-testid="debug-reader-preview"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <BookOpen size={17} style={{ color: tokens.deepAccent }} className="shrink-0" />
                <h2 style={{ color: tokens.deepAccent }} className="text-sm font-bold">
                  {t('debug.readerPreviewTitle') || 'Reader preview'}
                </h2>
              </div>
              <p style={{ color: tokens.textSecondary }} className="text-[11px] leading-relaxed">
                {t('debug.readerPreviewDesc') ||
                  'Live sample of all 5 story block types (prose, verse, Quran, note, break).'}
              </p>
            </div>

            {/* Preview Controls: Language + Theme + Font Step */}
            <div className="space-y-2">
              <div className="grid grid-cols-4 gap-1.5">
                {(['ar', 'en', 'id', 'th'] as AppLang[]).map((l) => {
                  const active = previewLang === l;
                  return (
                    <button
                      key={l}
                      type="button"
                      data-testid={`debug-preview-lang-${l}`}
                      aria-pressed={active}
                      onClick={() => setPreviewLang(l)}
                      style={{
                        backgroundColor: active ? tokens.deepAccent : tokens.surface,
                        color: active ? (isDark ? '#0B2420' : '#FFFFFF') : tokens.textPrimary,
                        borderColor: active ? tokens.deepAccent : tokens.borderSubtle,
                      }}
                      className="min-h-[38px] rounded-xl border text-[11px] font-mono font-bold uppercase cursor-pointer"
                    >
                      {l}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(['light', 'sepia', 'dark'] as ReaderThemeId[]).map((th) => {
                  const active = previewTheme === th;
                  const palette = READER_THEMES[th];
                  return (
                    <button
                      key={th}
                      type="button"
                      data-testid={`debug-preview-theme-${th}`}
                      aria-pressed={active}
                      onClick={() => setPreviewTheme(th)}
                      style={{
                        backgroundColor: palette.bg,
                        color: palette.textPrimary,
                        borderColor: active ? palette.accent : palette.border,
                        boxShadow: active ? `0 0 0 2px ${palette.accent}` : undefined,
                      }}
                      className="min-h-[40px] rounded-xl border text-[11px] font-bold cursor-pointer"
                    >
                      {t(`readerSettings.theme_${th}`)}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-5 gap-1">
                {FONT_SIZE_ORDER.map((sz, idx) => {
                  const active = previewFontSize === sz;
                  return (
                    <button
                      key={sz}
                      type="button"
                      data-testid={`debug-preview-size-${sz}`}
                      aria-pressed={active}
                      onClick={() => setPreviewFontSize(sz)}
                      style={{
                        backgroundColor: active ? tokens.primaryMint : tokens.surface,
                        color: active ? '#0E5C4D' : tokens.textPrimary,
                        borderColor: active ? tokens.deepAccent : tokens.borderSubtle,
                      }}
                      className="min-h-[36px] rounded-xl border text-[11px] font-mono font-bold cursor-pointer"
                    >
                      {idx === 0 ? 'S' : idx === 1 ? 'S+' : idx === 2 ? 'M' : idx === 3 ? 'L' : 'XL'}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Rendered Preview Surface */}
            <div
              data-testid="debug-reader-preview-surface"
              data-reader-theme={previewTheme}
              dir={previewTextDir}
              lang={previewLang}
              style={{
                backgroundColor: previewThemeTokens.bg,
                color: previewThemeTokens.textPrimary,
                borderColor: previewThemeTokens.border,
              }}
              className="rounded-2xl border overflow-hidden"
            >
              <div className="story-reader-measure py-4">
                <div
                  style={{ color: previewThemeTokens.accent, borderColor: previewThemeTokens.borderSubtle }}
                  className="text-xs font-bold text-center pb-3 mb-3 border-b"
                >
                  {previewSample.title} ({previewTypography.fontSizePx}px / {previewTypography.lineHeight})
                </div>
                <div className="story-reader-prose">
                  {groupProseRuns(previewSample.blocks, (blk) => blk.type === 'p').map((group, gIdx) => {
                    if (group.kind === 'prose') {
                      return (
                        <p
                          key={`preview-prose-${gIdx}`}
                          dir={previewTextDir}
                          lang={previewTypography.contentLang}
                          style={{
                            color: previewThemeTokens.textPrimary,
                            fontFamily: previewTypography.fontFamily,
                          }}
                          className={`prose-flow${gIdx === 0 ? ' prose-flow-first' : ''}`}
                        >
                          {group.items.map(({ item: blk, index: bIdx }, segIdx) => (
                            <React.Fragment key={bIdx}>
                              {segIdx > 0 && ' '}
                              <StoryBlockRenderer
                                block={blk}
                                blockIndex={bIdx}
                                textDir={previewTextDir}
                                themeTokens={previewThemeTokens}
                                typography={previewTypography}
                                isFirstParagraph={bIdx === 0}
                                inline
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
                      );
                    }
                    const { item: blk, index: bIdx } = group;
                    return (
                      <StoryBlockRenderer
                        key={bIdx}
                        block={blk}
                        blockIndex={bIdx}
                        textDir={previewTextDir}
                        themeTokens={previewThemeTokens}
                        typography={previewTypography}
                        isFirstParagraph={bIdx === 0}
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
              </div>
            </div>
          </Card>

          {/* Runtime Error Slots Header */}
          <div className="space-y-2" data-testid="debug-error-slots">
            <div className="flex items-center justify-between gap-2">
              <h2 style={{ color: tokens.deepAccent }} className="text-xs font-bold">
                {t('debug.errorSlotsTitle') || 'تصنيف الأخطاء حسب الخانة'}
              </h2>
              <span style={{ color: tokens.textSecondary }} className="text-[10px]">
                {t('debug.clickForDetails') || 'اضغط لعرض التفاصيل الكاملة'}
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(['all', ...ERROR_LOG_SOURCE_SLOTS] as const).map((slotKey) => {
                const count = slotKey === 'all' ? logs.length : categorizedLogs[slotKey].length;
                const active = selectedErrorSlot === slotKey;
                return (
                  <button
                    key={slotKey}
                    type="button"
                    data-testid={`debug-error-slot-${slotKey}`}
                    aria-pressed={active}
                    onClick={() => setSelectedErrorSlot(slotKey)}
                    style={{
                      backgroundColor: active ? tokens.deepAccent : tokens.card,
                      color: active ? (isDark ? '#0B2420' : '#FFFFFF') : tokens.textSecondary,
                      borderColor: active ? tokens.deepAccent : tokens.borderSubtle,
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition-all cursor-pointer min-h-[36px]"
                  >
                    <span>{getErrorSlotLabel(slotKey)}</span>
                    <span
                      style={{
                        backgroundColor: active
                          ? isDark
                            ? 'rgba(11, 36, 32, 0.18)'
                            : 'rgba(255,255,255,0.22)'
                          : tokens.surface,
                        color: active ? (isDark ? '#0B2420' : '#FFFFFF') : tokens.deepAccent,
                      }}
                      className="px-1.5 py-0.5 rounded-full text-[10px] font-mono"
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Error List / Empty State */}
          {filteredLogs.length === 0 ? (
            <Card
              variant="white"
              elevation="card"
              className="p-8 rounded-3xl text-center space-y-3"
              data-testid="debug-empty-state"
            >
              <div
                style={{
                  backgroundColor: isDark ? 'rgba(127, 209, 174, 0.14)' : '#E8F7F0',
                  color: tokens.deepAccent,
                }}
                className="w-12 h-12 mx-auto rounded-2xl flex items-center justify-center"
              >
                <CheckCircle2 size={24} />
              </div>
              <p style={{ color: tokens.textSecondary }} className="text-sm font-medium leading-relaxed">
                {t('debug.empty') || 'لا توجد أخطاء مسجلة حالياً — التطبيق يعمل بثبات.'}
              </p>
            </Card>
          ) : (
            <div className="space-y-2.5" data-testid="debug-logs-list">
              {filteredLogs.map((entry, idx) => {
                const isOldEntry = isOldErrorEntry(entry, { currentVersion: currentBuildId });
                return (
                  <button
                    key={entry.id}
                    type="button"
                    data-testid={`debug-error-item-${entry.id}`}
                    onClick={() => setInspectedError(entry)}
                    style={{
                      backgroundColor: tokens.card,
                      borderColor: tokens.borderSubtle,
                    }}
                    className="w-full text-start p-3.5 rounded-2xl space-y-2 border shadow-xs hover:opacity-95 transition-all cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                        <AlertCircle size={15} className="text-red-500 shrink-0" />
                        <span
                          style={{
                            backgroundColor: isDark ? 'rgba(239, 68, 68, 0.18)' : '#FEE2E2',
                            color: isDark ? '#FCA5A5' : '#991B1B',
                          }}
                          className="px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0"
                        >
                          #{idx + 1} • {getErrorSlotLabel(entry.source)}
                        </span>
                        {entry.count > 1 && (
                          <span
                            data-testid="debug-log-count-badge"
                            dir="ltr"
                            style={{
                              backgroundColor: isDark ? 'rgba(127, 209, 174, 0.18)' : '#D6F4E7',
                              color: isDark ? '#7FD1AE' : '#0E5C4D',
                            }}
                            className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold shrink-0"
                          >
                            ×{entry.count}
                          </span>
                        )}
                        {isOldEntry && (
                          <span
                            data-testid="debug-old-build-badge"
                            style={{
                              backgroundColor: isDark ? 'rgba(245, 158, 11, 0.18)' : '#FEF3C7',
                              color: isDark ? '#FCD34D' : '#92400E',
                            }}
                            className="px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0"
                          >
                            {t('debug.oldBuildBadge') || 'قديم'}
                          </span>
                        )}
                      </div>
                      <span
                        style={{ color: tokens.textSecondary }}
                        className="text-[11px] flex items-center gap-1 shrink-0"
                        title={entry.lastTimestamp || entry.timestamp}
                      >
                        <Clock size={11} />
                        <span>{formatTimestamp(entry.lastTimestamp || entry.timestamp)}</span>
                      </span>
                    </div>

                    <p
                      style={{ color: tokens.textPrimary }}
                      className="text-xs font-bold leading-relaxed break-words line-clamp-2"
                      dir="auto"
                    >
                      {entry.message}
                    </p>

                    {entry.message.includes("reading 'useState'") && (
                      <p
                        data-testid="debug-duplicate-react-hint"
                        dir="ltr"
                        style={{
                          backgroundColor: isDark ? 'rgba(245, 158, 11, 0.16)' : '#FFFBEB',
                          borderColor: isDark ? 'rgba(245, 158, 11, 0.35)' : '#FDE68A',
                          color: isDark ? '#FCD34D' : '#92400E',
                        }}
                        className="px-2.5 py-1.5 rounded-xl border text-[11px] font-mono font-bold"
                      >
                        Probably duplicate React copies
                      </p>
                    )}

                    <div
                      style={{ color: tokens.deepAccent }}
                      className="flex items-center justify-between gap-2 text-[10px] font-bold pt-1"
                    >
                      <span dir="ltr" className="font-mono truncate opacity-80">
                        {entry.file || entry.source}
                        {entry.line != null ? `:${entry.line}` : ''}
                      </span>
                      <span className="inline-flex items-center gap-1 shrink-0">
                        <span>{t('debug.clickForDetails') || 'التفاصيل'}</span>
                        <ChevronLeft size={12} className={dir === 'ltr' ? 'rotate-180' : ''} />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </main>
      </div>

      {/* Full Error Detail Inspector Modal */}
      {inspectedError && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="debug-error-detail-panel"
          onClick={() => setInspectedError(null)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: tokens.surface,
              borderColor: tokens.border,
              color: tokens.textPrimary,
            }}
            className="w-full max-w-md max-h-[85vh] rounded-3xl border shadow-2xl flex flex-col overflow-hidden"
          >
            <div
              style={{ borderColor: tokens.borderSubtle }}
              className="px-4 py-3 border-b flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle size={18} className="text-red-500 shrink-0" />
                <div className="min-w-0">
                  <h3 style={{ color: tokens.deepAccent }} className="text-sm font-bold truncate">
                    {t('debug.errorDetailsTitle') || 'تفاصيل الخطأ الكاملة'}
                  </h3>
                  <div className="text-[10px] font-mono" style={{ color: tokens.textSecondary }} dir="ltr">
                    {inspectedError.source}
                    {inspectedError.count > 1 ? ` • ×${inspectedError.count}` : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                data-testid="debug-error-detail-close"
                onClick={() => setInspectedError(null)}
                style={{
                  backgroundColor: tokens.card,
                  color: tokens.textSecondary,
                  borderColor: tokens.borderSubtle,
                }}
                className="p-2 rounded-full border hover:opacity-80 cursor-pointer"
                aria-label={t('common.close') || 'إغلاق'}
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-4 space-y-3 overflow-y-auto text-xs">
              <div
                data-testid="debug-error-detail-message"
                dir="auto"
                style={{
                  backgroundColor: tokens.card,
                  borderColor: tokens.borderSubtle,
                }}
                className="p-3 rounded-2xl border font-bold leading-relaxed break-words"
              >
                {inspectedError.message}
              </div>

              {inspectedError.message.includes("reading 'useState'") && (
                <p
                  dir="ltr"
                  style={{
                    backgroundColor: isDark ? 'rgba(245, 158, 11, 0.16)' : '#FFFBEB',
                    borderColor: isDark ? 'rgba(245, 158, 11, 0.35)' : '#FDE68A',
                    color: isDark ? '#FCD34D' : '#92400E',
                  }}
                  className="px-3 py-2 rounded-xl border text-[11px] font-mono font-bold"
                >
                  Probably duplicate React copies
                </p>
              )}

              <div
                style={{
                  backgroundColor: tokens.card,
                  borderColor: tokens.borderSubtle,
                  color: tokens.textSecondary,
                }}
                className="p-3 rounded-2xl border grid grid-cols-2 gap-2.5 text-[11px]"
              >
                <div className="col-span-2 flex items-start gap-1.5">
                  <FileCode2 size={13} className="shrink-0 mt-0.5 opacity-80" />
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold">{t('debug.fileLabel') || 'الملف'}: </span>
                    <span dir="ltr" className="font-mono break-all" style={{ color: tokens.textPrimary }}>
                      {inspectedError.file || '—'}
                      {inspectedError.line != null ? `:${inspectedError.line}` : ''}
                      {inspectedError.column != null ? `:${inspectedError.column}` : ''}
                    </span>
                  </div>
                </div>

                <div>
                  <span className="font-semibold">{t('debug.firstSeenLabel') || 'أول ظهور'}: </span>
                  <span>{formatTimestamp(inspectedError.firstTimestamp || inspectedError.timestamp)}</span>
                </div>

                <div>
                  <span className="font-semibold">{t('debug.lastSeenLabel') || 'آخر ظهور'}: </span>
                  <span>{formatTimestamp(inspectedError.lastTimestamp || inspectedError.timestamp)}</span>
                </div>

                <div>
                  <span className="font-semibold">{t('debug.occurrences') || 'التكرار'}: </span>
                  <span dir="ltr" className="font-mono font-bold">
                    {inspectedError.count}
                  </span>
                </div>

                <div>
                  <span className="font-semibold">{t('debug.langLabel') || 'اللغة'}: </span>
                  <span>{inspectedError.lang}</span>
                </div>

                <div>
                  <span className="font-semibold">{t('debug.screenLabel') || 'الشاشة'}: </span>
                  <span dir="ltr" className="font-mono">
                    {inspectedError.screenSize}
                  </span>
                </div>

                <div>
                  <span className="font-semibold">{t('debug.versionLabel') || 'البناء'}: </span>
                  <span dir="ltr" className="font-mono">
                    {inspectedError.appVersion}
                  </span>
                </div>
              </div>

              {inspectedError.stack && (
                <div className="space-y-1">
                  <div style={{ color: tokens.deepAccent }} className="text-[11px] font-bold">
                    {t('debug.stackTraceLabel') || 'Stack Trace'}
                  </div>
                  <pre
                    data-testid="debug-error-detail-stack"
                    dir="ltr"
                    style={{
                      backgroundColor: tokens.card,
                      borderColor: tokens.borderSubtle,
                      color: tokens.textSecondary,
                    }}
                    className="p-3 rounded-2xl border text-[10px] font-mono overflow-x-auto whitespace-pre-wrap break-all max-h-56 overflow-y-auto"
                  >
                    {inspectedError.stack}
                  </pre>
                </div>
              )}
            </div>

            <div
              style={{ borderColor: tokens.borderSubtle }}
              className="p-3 border-t flex items-center gap-2"
            >
              <button
                type="button"
                data-testid="debug-copy-single-btn"
                onClick={() => void handleCopySingle(inspectedError)}
                style={{
                  backgroundColor: tokens.primaryMint,
                  color: '#0E5C4D',
                }}
                className="flex-1 py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer min-h-[42px]"
              >
                <Copy size={14} />
                <span>{t('debug.copySingleError') || 'نسخ هذا الخطأ'}</span>
              </button>
              <button
                type="button"
                onClick={() => setInspectedError(null)}
                style={{
                  backgroundColor: tokens.card,
                  color: tokens.textPrimary,
                  borderColor: tokens.borderSubtle,
                }}
                className="py-2.5 px-4 rounded-xl border text-xs font-bold cursor-pointer min-h-[42px]"
              >
                {t('common.close') || 'إغلاق'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DebugScreen;
