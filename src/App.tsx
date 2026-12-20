/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, Suspense } from 'react';
import {
  Bell,
  Bookmark,
  X,
  ChevronLeft,
  Sparkles,
} from 'lucide-react';

import { AppShell } from './components/layout/AppShell';
import { TabId } from './components/layout/TabBar';
import { Tag, TagVariant } from './components/primitives/Tag';
import { IconButton } from './components/primitives/IconButton';
import { MYTH_ENTRIES, getAllEntries, getEntriesByCategory, getEntryById } from './data/seed';
import { hasDeepStory } from './data/storyTypes';
import { MythEntry, MythCategory, CATEGORY_LABELS, isEntryAvailable } from './data/types';
import { AzamaEntry, AzamaCategory } from './data/azamaTypes';
import { storage, FontSize } from './data/storage';
import { ThemeProvider, useTheme } from './theme/ThemeContext';
import { I18nProvider, useI18n } from './i18n/i18n';
import { getLocalizedEntry, localizeTag } from './content';
import type { StoryPartId } from './content/storyParser';
import { syncLiveStoryCoversFromServer } from './content/storyCovers';
import { applyTypographyToDocument, FONT_SETTINGS_EVENT } from './utils/typography';

import { HomeScreen } from './screens/HomeScreen';
import { OnboardingScreen } from './screens/OnboardingScreen';
import { SplashScreen } from './screens/SplashScreen';
import { LockedHeroImage, PartialPill, PremiumPill } from './components/primitives/LockedMediaBadges';
import { ImageViewerProvider } from './components/primitives/ImageViewer';
import { logAnalyticsEvent } from './lib/firebase';
import { FirebaseProvider, useFirebase } from './contexts/FirebaseContext';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import {
  dailyMythScheduler,
  DAILY_MYTH_NOTIFICATION_EVENT,
  OPEN_MYTH_DEEP_LINK_EVENT,
  resolveDeepLinkedMythId,
  DailyMythNotificationPayload,
} from './utils/dailyMythScheduler';

import { lazyWithRetry, registerReactInstance } from './utils/cacheRecovery';

registerReactInstance(React);

const ArticleScreen = lazyWithRetry(() => import('./screens/ArticleScreen'), 'ArticleScreen');
const AzamaDetailScreen = lazyWithRetry(
  () => import('./screens/AzamaDetailScreen').then((m) => ({ default: m.AzamaDetailScreen })),
  'AzamaDetailScreen'
);
const CivilizationsScreen = lazyWithRetry(
  () => import('./screens/CivilizationsScreen').then((m) => ({ default: m.CivilizationsScreen })),
  'CivilizationsScreen'
);
const MapScreen = lazyWithRetry(() => import('./screens/MapScreen'), 'MapScreen');
const LibraryScreen = lazyWithRetry(() => import('./screens/LibraryScreen'), 'LibraryScreen');
const ProfileScreen = lazyWithRetry(() => import('./screens/ProfileScreen'), 'ProfileScreen');
const MethodologyScreen = lazyWithRetry(() => import('./screens/MethodologyScreen'), 'MethodologyScreen');
const SubscriptionScreen = lazyWithRetry(() => import('./screens/SubscriptionScreen'), 'SubscriptionScreen');
const DebugScreen = lazyWithRetry(() => import('./screens/DebugScreen'), 'DebugScreen');
const AdminAudioScreen = lazyWithRetry(() => import('./screens/AdminAudioScreen'), 'AdminAudioScreen');
const VerseEditorScreen = lazyWithRetry(() => import('./screens/VerseEditorScreen'), 'VerseEditorScreen');
const TranslationWorkbenchScreen = lazyWithRetry(
  () => import('./screens/TranslationWorkbenchScreen'),
  'TranslationWorkbenchScreen'
);
const TagScreen = lazyWithRetry(
  () => import('./screens/TagScreen').then((m) => ({ default: m.TagScreen })),
  'TagScreen'
);
const CreaturesScreen = lazyWithRetry(
  () => import('./screens/CreaturesScreen').then((m) => ({ default: m.CreaturesScreen })),
  'CreaturesScreen'
);

function isDevToolsEnabled(): boolean {
  if (import.meta.env.DEV) return true;
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem('mustakshif_dev_tools') === '1';
  } catch {
    return false;
  }
}

function isDebugLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.replace(/\/+$/, '');
  const hash = window.location.hash;
  return (
    path === '/debug' ||
    path === '/debug/images' ||
    hash === '#/debug' ||
    hash === '#/debug/images' ||
    hash.startsWith('#/debug?')
  );
}

function isDebugVersesLocation(): boolean {
  if (!isDevToolsEnabled() || typeof window === 'undefined') return false;
  const path = window.location.pathname.replace(/\/+$/, '');
  return path === '/debug/verses' || window.location.hash === '#/debug/verses';
}

function isDebugTranslateLocation(): boolean {
  if (!isDevToolsEnabled() || typeof window === 'undefined') return false;
  const path = window.location.pathname.replace(/\/+$/, '');
  return path === '/debug/translate' || window.location.hash === '#/debug/translate';
}

function isAdminAudioLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.replace(/\/+$/, '');
  return path === '/admin/audio' || window.location.hash === '#/admin/audio';
}

function AppContent() {
  const { theme, isDark, toggleTheme, tokens } = useTheme();
  const { t, lang, dir } = useI18n();
  const { queueFavoriteSync, queueSettingsSync } = useFirebase();

  const initialDeepLinkedEntryRef = useRef<MythEntry | null>(null);
  if (initialDeepLinkedEntryRef.current === null && typeof window !== 'undefined') {
    const deepId = resolveDeepLinkedMythId(window.location.search, window.location.hash);
    if (deepId) {
      const resolved = getEntryById(deepId);
      if (resolved && isEntryAvailable(resolved)) {
        initialDeepLinkedEntryRef.current = resolved;
      }
    }
  }

  // Splash Screen shown for ~1.5s on app start (skipped when deep-linking or autostarting)
  const [showSplash, setShowSplash] = useState<boolean>(() => {
    if (initialDeepLinkedEntryRef.current) return false;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1' || params.get('nosplash') === '1') {
        return false;
      }
    }
    return true;
  });

  // Persistent States from storage (Bookmarks, History, FontSize, Onboarding)
  const [savedIds, setSavedIds] = useState<string[]>(() => storage.getBookmarks() ?? []);
  const [historyIds, setHistoryIds] = useState<string[]>(() => storage.getHistory() ?? []);
  const [fontSize, setFontSize] = useState<FontSize>(() => storage.getFontSize());
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState<boolean>(() => {
    if (initialDeepLinkedEntryRef.current) return true;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') return true;
    }
    return storage.getHasCompletedOnboarding();
  });

  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [selectedEntry, setSelectedEntry] = useState<MythEntry | null>(() => initialDeepLinkedEntryRef.current);
  const [targetChapterIndex, setTargetChapterIndex] = useState<number | undefined>(undefined);
  const [targetParagraphIndex, setTargetParagraphIndex] = useState<number | undefined>(undefined);
  const [targetPartId, setTargetPartId] = useState<StoryPartId | undefined>(undefined);
  const [entryStack, setEntryStack] = useState<MythEntry[]>(() =>
    initialDeepLinkedEntryRef.current ? [initialDeepLinkedEntryRef.current] : []
  );
  const [selectedAzamaEntry, setSelectedAzamaEntry] = useState<AzamaEntry | null>(null);
  const [azamaStack, setAzamaStack] = useState<AzamaEntry[]>([]);
  const [civSegmentOverride, setCivSegmentOverride] = useState<{
    segment: 'list' | 'timeline' | 'azama';
    azamaCategory?: AzamaCategory | 'all';
    nonce: number;
  } | null>(null);
  const [categoryFilterModal, setCategoryFilterModal] = useState<MythCategory | null>(null);
  const [categorySubgroupFilter, setCategorySubgroupFilter] = useState<'all' | 'diviners' | 'claimants-of-prophecy'>('all');
  const [selectedCivId, setSelectedCivId] = useState<string | null>(null);
  const [showMethodology, setShowMethodology] = useState<boolean>(false);
  const [showSubscription, setShowSubscription] = useState<boolean>(false);
  const [showDebug, setShowDebug] = useState<boolean>(() => isDebugLocation());
  const [showDebugVerses, setShowDebugVerses] = useState<boolean>(() => isDebugVersesLocation());
  const [showDebugTranslate, setShowDebugTranslate] = useState<boolean>(() => isDebugTranslateLocation());
  const [showAdminAudio, setShowAdminAudio] = useState<boolean>(() => isAdminAudioLocation());
  const [activeTagKey, setActiveTagKey] = useState<string | null>(null);
  const [showCreatures, setShowCreatures] = useState<boolean>(false);
  const [selectedCreatureId, setSelectedCreatureId] = useState<string | null>(null);
  const [isPremiumActive, setIsPremiumActive] = useState<boolean>(() => storage.hasPremiumMonthly());
  const [activeNotificationBanner, setActiveNotificationBanner] =
    useState<DailyMythNotificationPayload | null>(null);
  const logoTapCountRef = useRef<number>(0);
  const logoTapTimerRef = useRef<number | null>(null);

  useEffect(() => {
    applyTypographyToDocument({
      fontSize: storage.getFontSize(),
      arabicFont: storage.getArabicFont(),
      englishFont: storage.getEnglishFont(),
    });
    const syncEntitlement = () => {
      setIsPremiumActive(storage.hasPremiumMonthly());
    };
    const syncDebugRoute = () => {
      setShowDebug(isDebugLocation());
      setShowDebugVerses(isDebugVersesLocation());
      setShowDebugTranslate(isDebugTranslateLocation());
      setShowAdminAudio(isAdminAudioLocation());
    };
    const syncFontSettings = () => {
      setFontSize(storage.getFontSize());
    };
    void syncLiveStoryCoversFromServer();
    window.addEventListener('mustakshif:entitlement-changed', syncEntitlement);
    window.addEventListener('popstate', syncDebugRoute);
    window.addEventListener('hashchange', syncDebugRoute);
    window.addEventListener(FONT_SETTINGS_EVENT, syncFontSettings);
    return () => {
      window.removeEventListener('mustakshif:entitlement-changed', syncEntitlement);
      window.removeEventListener('popstate', syncDebugRoute);
      window.removeEventListener('hashchange', syncDebugRoute);
      window.removeEventListener(FONT_SETTINGS_EVENT, syncFontSettings);
      if (logoTapTimerRef.current != null) {
        window.clearTimeout(logoTapTimerRef.current);
      }
    };
  }, []);

  // Persist bookmarks
  useEffect(() => {
    storage.setBookmarks(savedIds);
  }, [savedIds]);

  // Persist reading history
  useEffect(() => {
    storage.setHistory(historyIds);
  }, [historyIds]);

  // Persist font size
  useEffect(() => {
    storage.setFontSize(fontSize);
    queueSettingsSync({ language: lang, fontSize });
  }, [fontSize, lang, queueSettingsSync]);

  const toggleSave = (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setSavedIds((prev) => {
      const list = prev ?? [];
      const isCurrentlySaved = list.includes(id);
      queueFavoriteSync(id, !isCurrentlySaved, 'story');
      return isCurrentlySaved ? list.filter((item) => item !== id) : [id, ...list];
    });
  };

  const handleOpenEntry = (
    entry: MythEntry,
    chapterIndex?: number,
    paragraphIndex?: number,
    partId?: StoryPartId
  ) => {
    if (!entry || !isEntryAvailable(entry)) return;
    setActiveNotificationBanner(null);
    setActiveTagKey(null);
    setShowCreatures(false);
    setSelectedCreatureId(null);
    setShowSubscription(false);
    setShowMethodology(false);
    setCategoryFilterModal(null);
    setSelectedAzamaEntry(null);
    setAzamaStack([]);
    if (entry.isPremium && !isPremiumActive) {
      logAnalyticsEvent('locked_entry_tap', { entry_id: entry.id });
    }
    setHistoryIds((prev) => {
      const list = prev ?? [];
      return [entry.id, ...list.filter((id) => id !== entry.id)];
    });
    setEntryStack([entry]);
    setSelectedEntry(entry);
    setTargetChapterIndex(chapterIndex);
    setTargetParagraphIndex(paragraphIndex);
    setTargetPartId(partId);
  };

  const openDeepLinkedMythId = (rawId: string | null | undefined) => {
    if (!rawId) return;
    const resolved = getEntryById(rawId);
    if (resolved && isEntryAvailable(resolved)) {
      setShowSplash(false);
      setHasCompletedOnboarding(true);
      storage.setHasCompletedOnboarding(true);
      handleOpenEntry(resolved);
    }
  };

  useEffect(() => {
    dailyMythScheduler.setLanguage(lang);
  }, [lang]);

  useEffect(() => {
    dailyMythScheduler.start(lang);

    const onDailyMythNotification = (event: Event) => {
      const detail = (event as CustomEvent<DailyMythNotificationPayload>).detail;
      if (detail && detail.mythId) {
        setActiveNotificationBanner(detail);
      }
    };

    const onOpenMythDeepLink = (event: Event) => {
      const detail = (event as CustomEvent<{ mythId?: string }>).detail;
      openDeepLinkedMythId(detail?.mythId);
    };

    const onRouteDeepLinkChange = () => {
      const id = resolveDeepLinkedMythId(window.location.search, window.location.hash);
      if (id) {
        openDeepLinkedMythId(id);
      }
    };

    const onServiceWorkerMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === 'OPEN_MYTH' && typeof event.data.mythId === 'string') {
        openDeepLinkedMythId(event.data.mythId);
      }
    };

    window.addEventListener(DAILY_MYTH_NOTIFICATION_EVENT, onDailyMythNotification);
    window.addEventListener(OPEN_MYTH_DEEP_LINK_EVENT, onOpenMythDeepLink);
    window.addEventListener('popstate', onRouteDeepLinkChange);
    window.addEventListener('hashchange', onRouteDeepLinkChange);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onServiceWorkerMessage);
    }

    return () => {
      dailyMythScheduler.stop();
      window.removeEventListener(DAILY_MYTH_NOTIFICATION_EVENT, onDailyMythNotification);
      window.removeEventListener(OPEN_MYTH_DEEP_LINK_EVENT, onOpenMythDeepLink);
      window.removeEventListener('popstate', onRouteDeepLinkChange);
      window.removeEventListener('hashchange', onRouteDeepLinkChange);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onServiceWorkerMessage);
      }
    };
  }, []);

  const handleOpenTag = (tagKey: string) => {
    if (!tagKey) return;
    setShowCreatures(false);
    setSelectedCreatureId(null);
    setActiveTagKey(tagKey);
  };

  const handleOpenCreatures = (creatureId?: string) => {
    setActiveTagKey(null);
    setSelectedCreatureId(creatureId ?? null);
    setShowCreatures(true);
  };

  const handleOpenStoryById = (storyId: string) => {
    const resolved = getEntryById(storyId);
    if (resolved) {
      handleOpenEntry(resolved);
    }
  };

  const handleSelectRelated = (rel: MythEntry) => {
    if (!rel) return;
    setHistoryIds((prev) => {
      const list = prev ?? [];
      return [rel.id, ...list.filter((id) => id !== rel.id)];
    });
    setEntryStack((prev) => {
      const list = prev ?? [];
      if (list.length > 0 && list[list.length - 1]?.id === rel.id) {
        return list;
      }
      const existingIdx = list.findIndex((item) => item.id === rel.id);
      if (existingIdx !== -1) {
        return list.slice(0, existingIdx + 1);
      }
      return [...list, rel];
    });
    setSelectedEntry(rel);
    setTargetChapterIndex(undefined);
    setTargetParagraphIndex(undefined);
    setTargetPartId(undefined);
  };

  const handleBackFromArticle = () => {
    setTargetChapterIndex(undefined);
    setTargetParagraphIndex(undefined);
    setTargetPartId(undefined);
    if (entryStack.length > 1) {
      const nextStack = entryStack.slice(0, -1);
      const prevEntry = nextStack[nextStack.length - 1];
      setEntryStack(nextStack);
      setSelectedEntry(prevEntry);
    } else {
      setEntryStack([]);
      setSelectedEntry(null);
    }
  };

  const handleOpenAzamaEntry = (entry: AzamaEntry) => {
    if (!entry) return;
    setAzamaStack([entry]);
    setSelectedAzamaEntry(entry);
  };

  const handleSelectRelatedAzama = (rel: AzamaEntry) => {
    if (!rel) return;
    setAzamaStack((prev) => {
      const list = prev ?? [];
      if (list.length > 0 && list[list.length - 1]?.id === rel.id) {
        return list;
      }
      const existingIdx = list.findIndex((item) => item.id === rel.id);
      if (existingIdx !== -1) {
        return list.slice(0, existingIdx + 1);
      }
      return [...list, rel];
    });
    setSelectedAzamaEntry(rel);
  };

  const handleBackFromAzama = () => {
    if (azamaStack.length > 1) {
      const nextStack = azamaStack.slice(0, -1);
      const prevEntry = nextStack[nextStack.length - 1];
      setAzamaStack(nextStack);
      setSelectedAzamaEntry(prevEntry);
    } else {
      setAzamaStack([]);
      setSelectedAzamaEntry(null);
    }
  };

  const handleClearHistory = () => {
    setHistoryIds([]);
    storage.setHistory([]);
  };

  const handleFinishOnboarding = () => {
    setHasCompletedOnboarding(true);
    storage.setHasCompletedOnboarding(true);
  };

  const getTagVariant = (tag: string): TagVariant => {
    if (tag === 'رعب') return 'horror';
    if (tag === 'تاريخ') return 'history';
    if (tag === 'خرافي') return 'supernatural';
    return 'neutral';
  };

  const handleLogoTap = () => {
    if (logoTapTimerRef.current != null) {
      window.clearTimeout(logoTapTimerRef.current);
    }
    logoTapCountRef.current += 1;
    if (logoTapCountRef.current >= 5) {
      logoTapCountRef.current = 0;
      logoTapTimerRef.current = null;
      setShowDebug(true);
      return;
    }
    logoTapTimerRef.current = window.setTimeout(() => {
      logoTapCountRef.current = 0;
      logoTapTimerRef.current = null;
    }, 2500);
  };

  const handleCloseDebug = () => {
    setShowDebug(false);
    if (typeof window !== 'undefined' && isDebugLocation()) {
      const nextUrl = `/${window.location.search || ''}`;
      window.history.replaceState(null, '', nextUrl);
    }
  };

  const handleCloseAdminAudio = () => {
    setShowAdminAudio(false);
    if (typeof window !== 'undefined' && isAdminAudioLocation()) {
      const nextUrl = `/${window.location.search || ''}`;
      window.history.replaceState(null, '', nextUrl);
    }
  };

  // Hidden Admin Audio Studio (/admin/audio — never linked in public nav)
  if (showAdminAudio) {
    return (
      <div className={isDark ? 'dark dark-teal' : ''}>
        <ErrorBoundary>
          <Suspense
            fallback={
              <div className="min-h-screen flex items-center justify-center p-6 text-sm font-bold opacity-75">
                {t('common.loading')}
              </div>
            }
          >
            <AdminAudioScreen onBack={handleCloseAdminAudio} />
          </Suspense>
        </ErrorBoundary>
      </div>
    );
  }

  // Dev-only Verse Editor (/debug/verses)
  if (showDebugVerses) {
    return (
      <div className={isDark ? 'dark dark-teal' : ''}>
        <ErrorBoundary>
          <Suspense
            fallback={
              <div className="min-h-screen flex items-center justify-center p-6 text-sm font-bold opacity-75">
                {t('common.loading')}
              </div>
            }
          >
            <VerseEditorScreen
              onBack={() => {
                setShowDebugVerses(false);
                if (typeof window !== 'undefined') {
                  window.history.replaceState(null, '', '/debug');
                  setShowDebug(true);
                }
              }}
            />
          </Suspense>
        </ErrorBoundary>
      </div>
    );
  }

  // Dev-only Translation Workbench (/debug/translate)
  if (showDebugTranslate) {
    return (
      <div className={isDark ? 'dark dark-teal' : ''}>
        <ErrorBoundary>
          <Suspense
            fallback={
              <div className="min-h-screen flex items-center justify-center p-6 text-sm font-bold opacity-75">
                {t('common.loading')}
              </div>
            }
          >
            <TranslationWorkbenchScreen
              onBack={() => {
                setShowDebugTranslate(false);
                if (typeof window !== 'undefined') {
                  window.history.replaceState(null, '', '/debug');
                  setShowDebug(true);
                }
              }}
            />
          </Suspense>
        </ErrorBoundary>
      </div>
    );
  }

  // 0. Hidden Diagnostics / Error Log page (/debug or 5 taps on the logo)
  if (showDebug) {
    return (
      <div className={isDark ? 'dark dark-teal' : ''}>
        <ErrorBoundary>
          <Suspense
            fallback={
              <div className="min-h-screen flex items-center justify-center p-6 text-sm font-bold opacity-75">
                {t('common.loading')}
              </div>
            }
          >
            <DebugScreen onBack={handleCloseDebug} />
          </Suspense>
        </ErrorBoundary>
      </div>
    );
  }

  // 1. Splash screen shown for ~1.5s on app start
  if (showSplash) {
    return (
      <ErrorBoundary>
        <SplashScreen onFinish={() => setShowSplash(false)} durationMs={1500} />
      </ErrorBoundary>
    );
  }

  // 2. If onboarding hasn't been completed yet, display the 3-slide RTL intro
  if (!hasCompletedOnboarding) {
    return (
      <ErrorBoundary>
        <OnboardingScreen onComplete={handleFinishOnboarding} />
      </ErrorBoundary>
    );
  }

  const localizedSelected = selectedEntry ? getLocalizedEntry(selectedEntry, lang) : null;

  return (
    <div className={isDark ? 'dark dark-teal' : ''}>
      <AppShell
        activeTab={activeTab}
        onTabChange={(tab) => {
          setSelectedEntry(null);
          setEntryStack([]);
          setTargetChapterIndex(undefined);
          setTargetParagraphIndex(undefined);
          setTargetPartId(undefined);
          setSelectedAzamaEntry(null);
          setAzamaStack([]);
          setSelectedCivId(null);
          setCivSegmentOverride(null);
          setCategoryFilterModal(null);
          setShowMethodology(false);
          setShowSubscription(false);
          setActiveTagKey(null);
          setShowCreatures(false);
          setSelectedCreatureId(null);
          setActiveTab(tab);
        }}
        hideTabBar={Boolean(
          selectedEntry ||
            selectedAzamaEntry ||
            showMethodology ||
            showSubscription ||
            activeTagKey ||
            showCreatures
        )}
        hideHeader={Boolean(
          selectedEntry ||
            selectedAzamaEntry ||
            showMethodology ||
            showSubscription ||
            activeTagKey ||
            showCreatures
        )}
        wideReader={Boolean(selectedEntry)}
        onLogoTap={handleLogoTap}
        headerTitle={selectedAzamaEntry?.title || localizedSelected?.name || t('app.title')}
        headerSubtitle={localizedSelected?.typeLabel || t('app.subtitle')}
        headerTrailing={
          <div className="flex items-center gap-1.5">
            <IconButton
              icon={<Bookmark size={18} className={(savedIds ?? []).length > 0 ? 'fill-current' : ''} />}
              label={t('nav.library')}
              variant="surface"
              size="md"
              onClick={() => {
                setSelectedEntry(null);
                setActiveTab('library');
              }}
            />
          </div>
        }
      >
        {/* Daily 9:00 AM Myth of the Day Notification Banner (Deep-links directly to featured entry) */}
        {activeNotificationBanner && (
          <div
            data-testid="daily-myth-notification-banner"
            style={{
              backgroundColor: tokens.card,
              borderColor: tokens.coolBlueAccent,
            }}
            className="fixed top-3 inset-x-3 z-50 mx-auto max-w-lg rounded-[20px] border-2 p-3.5 shadow-2xl animate-in fade-in slide-in-from-top-3 duration-200"
          >
            <div className="flex items-start gap-3">
              <div
                style={{
                  backgroundColor: tokens.primaryMint,
                  color: isDark ? tokens.background : tokens.deepAccent,
                }}
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
              >
                <Bell size={18} />
              </div>

              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span
                    style={{ color: tokens.deepAccent }}
                    className="text-[11px] font-bold"
                  >
                    {t('notifications.dailyMythBannerTag')}
                  </span>
                  <button
                    type="button"
                    data-testid="daily-myth-notification-dismiss"
                    onClick={() => setActiveNotificationBanner(null)}
                    style={{ color: tokens.textSecondary }}
                    className="p-1 rounded-lg hover:opacity-80 cursor-pointer"
                    aria-label={t('common.close')}
                  >
                    <X size={16} />
                  </button>
                </div>

                <h4
                  style={{ color: tokens.textPrimary }}
                  className="font-['Aref_Ruqaa',serif] text-base font-bold leading-snug"
                >
                  {activeNotificationBanner.title}
                </h4>

                <p
                  style={{ color: tokens.textSecondary }}
                  className="text-xs line-clamp-2 leading-relaxed"
                >
                  {activeNotificationBanner.body}
                </p>

                <div className="pt-1">
                  <button
                    type="button"
                    data-testid="daily-myth-notification-open"
                    onClick={() => {
                      const entry = getEntryById(activeNotificationBanner.mythId);
                      setActiveNotificationBanner(null);
                      if (entry) {
                        handleOpenEntry(entry);
                      }
                    }}
                    style={{
                      backgroundColor: tokens.deepAccent,
                      color: isDark ? tokens.background : '#FFFFFF',
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold shadow-xs cursor-pointer min-h-[38px]"
                  >
                    <span>{t('notifications.dailyMythReadNow')}</span>
                    <ChevronLeft size={14} className={dir === 'ltr' ? 'rotate-180' : ''} />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Category Filter Modal / Bottom Sheet */}
        {categoryFilterModal && (() => {
          const modalEntries = (getEntriesByCategory(categoryFilterModal) ?? []).filter(Boolean);
          const hasClaimantsSubgroup = modalEntries.some((e) => e?.subGroup === 'claimants-of-prophecy');
          const visibleModalEntries = hasClaimantsSubgroup
            ? modalEntries.filter((e) => {
                if (categorySubgroupFilter === 'claimants-of-prophecy') {
                  return e?.subGroup === 'claimants-of-prophecy';
                }
                if (categorySubgroupFilter === 'diviners') {
                  return e?.subGroup !== 'claimants-of-prophecy';
                }
                return true;
              })
            : modalEntries;
          const divinersCount = modalEntries.filter((e) => e?.subGroup !== 'claimants-of-prophecy').length;
          const claimantsCount = modalEntries.filter((e) => e?.subGroup === 'claimants-of-prophecy').length;
          const documentedCount = modalEntries.filter(
            (e) =>
              (Array.isArray(e?.sources) && e.sources.length > 0) ||
              hasDeepStory(e?.id ?? '') ||
              (Array.isArray(e?.evidenceLabels) && e.evidenceLabels.length > 0)
          ).length;

          return (
            <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 animate-in fade-in duration-200">
              <div
                style={{
                  backgroundColor: tokens.card,
                  borderColor: tokens.border,
                }}
                className="w-full max-w-md rounded-[24px] p-5 shadow-2xl border animate-in slide-in-from-bottom-4 space-y-4 max-h-[85vh] overflow-y-auto"
              >
                <div
                  style={{ borderColor: tokens.borderSubtle }}
                  className="flex items-center justify-between pb-3 border-b"
                >
                  <div>
                    <h3
                      style={{ color: tokens.deepAccent }}
                      className="font-['Aref_Ruqaa',serif] text-xl font-bold"
                    >
                      {lang === 'ar'
                        ? CATEGORY_LABELS[categoryFilterModal]
                        : t(`cat.${categoryFilterModal}`, { defaultValue: CATEGORY_LABELS[categoryFilterModal] })}
                    </h3>
                    <p
                      data-testid="category-modal-documented-count"
                      style={{ color: tokens.textSecondary }}
                      className="text-xs"
                    >
                      {t('home.documentedCount', { count: documentedCount })}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCategoryFilterModal(null);
                      setCategorySubgroupFilter('all');
                    }}
                    style={{ color: tokens.textSecondary }}
                    className="p-2 rounded-xl hover:opacity-80 cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
                    aria-label={t('common.close')}
                  >
                    <X size={20} />
                  </button>
                </div>

                {hasClaimantsSubgroup && (
                  <div
                    data-testid="category-subgroup-filters"
                    className="flex items-center gap-1.5 flex-wrap"
                  >
                    {(
                      [
                        {
                          key: 'all' as const,
                          testId: 'category-subgroup-filter-all',
                          label: `${t('cat.seersFilterAll')} (${modalEntries.length})`,
                        },
                        {
                          key: 'diviners' as const,
                          testId: 'category-subgroup-filter-diviners',
                          label: `${t('cat.seersFilterDiviners')} (${divinersCount})`,
                        },
                        {
                          key: 'claimants-of-prophecy' as const,
                          testId: 'category-subgroup-filter-claimants',
                          label: `${t('cat.seersFilterClaimants')} (${claimantsCount})`,
                        },
                      ]
                    ).map((opt) => {
                      const active = categorySubgroupFilter === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          data-testid={opt.testId}
                          aria-pressed={active}
                          onClick={() => setCategorySubgroupFilter(opt.key)}
                          style={{
                            backgroundColor: active ? tokens.deepAccent : tokens.surface,
                            color: active ? (isDark ? '#0B2420' : '#FFFFFF') : tokens.textPrimary,
                            borderColor: active ? tokens.deepAccent : tokens.borderSubtle,
                          }}
                          className="px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer min-h-[36px]"
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="space-y-2.5">
                  {visibleModalEntries.map((rawItem) => {
                    const item = getLocalizedEntry(rawItem, lang);
                    const isLocked = Boolean(item?.isPremium) && !isPremiumActive;
                    const isClaimant = rawItem?.subGroup === 'claimants-of-prophecy';
                    return (
                      <div
                        key={rawItem.id}
                        data-testid={`category-modal-entry-${rawItem.id}`}
                        onClick={() => {
                          setCategoryFilterModal(null);
                          setCategorySubgroupFilter('all');
                          handleOpenEntry(rawItem);
                        }}
                        style={{
                          backgroundColor: tokens.surface,
                          borderColor: tokens.border,
                        }}
                        className="p-3.5 rounded-2xl hover:opacity-90 transition-all border flex items-center justify-between gap-3 cursor-pointer group min-h-[52px]"
                      >
                        <div className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 border" style={{ borderColor: tokens.borderSubtle }}>
                          <LockedHeroImage
                            src={item?.heroImage}
                            alt={item?.name ?? ''}
                            entityId={rawItem.id}
                            isLocked={isLocked}
                            compact
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap mb-1">
                            <span
                              style={{ color: tokens.textPrimary }}
                              className="font-['Aref_Ruqaa',serif] text-base font-bold group-hover:opacity-90"
                            >
                              {item?.name ?? ''}
                            </span>
                            {isClaimant && (
                              <span
                                data-testid={`claimant-subgroup-badge-${rawItem.id}`}
                                style={{
                                  backgroundColor: isDark ? 'rgba(74, 144, 217, 0.2)' : '#E8F1FB',
                                  color: tokens.coolBlueAccent,
                                }}
                                className="px-2 py-0.5 rounded-lg text-[10px] font-bold"
                              >
                                {t('cat.seersFilterClaimants')}
                              </span>
                            )}
                            {item?.isLongForm && (
                              <span
                                style={{
                                  backgroundColor: tokens.primaryMint,
                                  color: '#0E5C4D',
                                }}
                                className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                              >
                                {t('longForm.longPill') || 'طويلة'}
                              </span>
                            )}
                            {!item?.isLongForm && (rawItem?.hasDeepStory || hasDeepStory(rawItem.id)) && (
                              <span
                                data-testid={`deep-story-badge-${rawItem.id}`}
                                style={{
                                  backgroundColor: tokens.primaryMint,
                                  color: '#0E5C4D',
                                }}
                                className="px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-0.5"
                              >
                                <Sparkles size={10} style={{ color: '#0E5C4D' }} />
                                <span>{t('library.fullStory') || 'حكاية عميقة'}</span>
                              </span>
                            )}
                            {item?.isPremium && <PremiumPill />}
                            {rawItem?.status === 'PARTIAL' && <PartialPill />}
                            {Array.isArray(item?.tags) && item.tags[0] && (
                              <Tag variant={getTagVariant(item.tags[0])} size="sm">
                                {localizeTag(item.tags[0], lang)}
                              </Tag>
                            )}
                          </div>
                          <p
                            style={{ color: tokens.textSecondary }}
                            className="text-xs line-clamp-1"
                          >
                            {item?.summary ?? ''}
                          </p>
                        </div>
                        <ChevronLeft
                          size={16}
                          style={{ color: tokens.deepAccent }}
                          className={`shrink-0 ${dir === 'ltr' ? 'rotate-180' : ''}`}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })()}

        {/* When subscription screen is requested */}
        <Suspense
          fallback={
            <div className="flex items-center justify-center py-16 text-sm font-bold opacity-70">
              {t('common.loading')}
            </div>
          }
        >
        {showSubscription ? (
          <ErrorBoundary>
            <SubscriptionScreen
              onBack={() => setShowSubscription(false)}
              isPremiumActive={isPremiumActive}
              onEntitlementUpdated={(active) => setIsPremiumActive(active)}
            />
          </ErrorBoundary>
        ) : showMethodology ? (
          <ErrorBoundary>
            <MethodologyScreen onBack={() => setShowMethodology(false)} />
          </ErrorBoundary>
        ) : activeTagKey ? (
          <ErrorBoundary>
            <TagScreen
              tagKey={activeTagKey}
              onBack={() => setActiveTagKey(null)}
              onSelectStoryById={handleOpenStoryById}
            />
          </ErrorBoundary>
        ) : showCreatures ? (
          <ErrorBoundary>
            <CreaturesScreen
              initialCreatureId={selectedCreatureId}
              onBack={() => {
                setShowCreatures(false);
                setSelectedCreatureId(null);
              }}
              onSelectStoryById={handleOpenStoryById}
              onSelectEntry={(entry) => handleOpenEntry(entry)}
            />
          </ErrorBoundary>
        ) : selectedEntry ? (
          /* When an article is selected, display ArticleScreen with loop-safe stack */
          <ErrorBoundary>
            <ArticleScreen
              entryId={selectedEntry.id}
              onBack={handleBackFromArticle}
              onSelectRelated={handleSelectRelated}
              isSaved={(savedIds ?? []).includes(selectedEntry.id)}
              onToggleSave={(id) => toggleSave(id)}
              initialChapterIndex={targetChapterIndex}
              initialParagraphIndex={targetParagraphIndex}
              initialPartId={targetPartId}
              onSelectCivilization={(civId) => {
                setSelectedEntry(null);
                setSelectedCivId(civId);
                setCivSegmentOverride({ segment: 'list', nonce: Date.now() });
                setActiveTab('civilizations');
              }}
              onOpenMethodology={() => setShowMethodology(true)}
              isPremiumActive={isPremiumActive}
              onPremiumChange={(active) => setIsPremiumActive(active)}
              onOpenSubscription={() => {
                setSelectedEntry(null);
                setShowSubscription(true);
              }}
              onOpenTag={handleOpenTag}
              onOpenCreature={handleOpenCreatures}
            />
          </ErrorBoundary>
        ) : selectedAzamaEntry ? (
          <ErrorBoundary>
            <AzamaDetailScreen
              entry={selectedAzamaEntry}
              onBack={handleBackFromAzama}
              onSelectRelated={handleSelectRelatedAzama}
            />
          </ErrorBoundary>
        ) : (
          <>
            {/* TAB 1: الرئيسية (Home Screen) */}
            {activeTab === 'home' && (
              <ErrorBoundary>
                <HomeScreen
                  onSelectEntry={(entry, chIdx, pIdx, partId) =>
                    handleOpenEntry(entry, chIdx, pIdx, partId)
                  }
                  onOpenProfile={() => setActiveTab('profile')}
                  onSelectCategoryFilter={(cat) => setCategoryFilterModal(cat)}
                  savedIds={savedIds}
                  onToggleSave={toggleSave}
                  onSelectCivilization={(civId) => {
                    setSelectedCivId(civId);
                    setCivSegmentOverride({ segment: 'list', nonce: Date.now() });
                    setActiveTab('civilizations');
                  }}
                  onExploreCivilizations={() => {
                    setSelectedCivId(null);
                    setCivSegmentOverride({ segment: 'list', nonce: Date.now() });
                    setActiveTab('civilizations');
                  }}
                  onOpenAzama={() => {
                    setSelectedCivId(null);
                    setCivSegmentOverride({ segment: 'azama', azamaCategory: 'all', nonce: Date.now() });
                    setActiveTab('civilizations');
                  }}
                  isPremiumActive={isPremiumActive}
                  onOpenSubscription={() => setShowSubscription(true)}
                  onOpenTag={handleOpenTag}
                  onOpenCreatures={() => handleOpenCreatures()}
                />
              </ErrorBoundary>
            )}

            {/* TAB 2: الحضارات (Civilizations Tab) */}
            {activeTab === 'civilizations' && (
              <ErrorBoundary>
                <CivilizationsScreen
                  selectedCivId={selectedCivId}
                  onClearSelectedCiv={() => setSelectedCivId(null)}
                  onSelectMythId={(mythId: string) => {
                    const entry = getEntryById(mythId);
                    if (entry) {
                      handleOpenEntry(entry);
                    }
                  }}
                  onOpenMethodology={() => setShowMethodology(true)}
                  initialSegment={civSegmentOverride?.segment}
                  initialAzamaCategory={civSegmentOverride?.azamaCategory}
                  segmentTriggerNonce={civSegmentOverride?.nonce}
                  onSelectAzamaEntry={handleOpenAzamaEntry}
                />
              </ErrorBoundary>
            )}

            {/* TAB 3: الخريطة (Stylized Map Tab) */}
            {activeTab === 'map' && (
              <ErrorBoundary>
                <MapScreen
                  onSelectEntry={(entry) => handleOpenEntry(entry)}
                  onSelectCivilization={(civId) => {
                    setSelectedEntry(null);
                    setSelectedCivId(civId);
                    setCivSegmentOverride({ segment: 'list', nonce: Date.now() });
                    setActiveTab('civilizations');
                  }}
                />
              </ErrorBoundary>
            )}

            {/* TAB 4: المكتبة (Library Tab) */}
            {activeTab === 'library' && (
              <ErrorBoundary>
                <LibraryScreen
                  savedIds={savedIds}
                  historyIds={historyIds}
                  onSelectEntry={(entry, chIdx, pIdx, partId) =>
                    handleOpenEntry(entry, chIdx, pIdx, partId)
                  }
                  onToggleSave={toggleSave}
                  onClearHistory={handleClearHistory}
                  onExploreClick={() => setActiveTab('home')}
                  isPremiumActive={isPremiumActive}
                />
              </ErrorBoundary>
            )}

            {/* TAB 5: حسابي (Profile & Settings Tab) */}
            {activeTab === 'profile' && (
              <ErrorBoundary>
                <ProfileScreen
                  themeMode={theme}
                  onToggleTheme={toggleTheme}
                  fontSize={fontSize}
                  onChangeFontSize={setFontSize}
                  savedCount={(savedIds ?? []).length}
                  historyCount={(historyIds ?? []).length}
                  totalMythCount={(getAllEntries() ?? []).length}
                  onReplayOnboarding={() => setHasCompletedOnboarding(false)}
                  onOpenMethodology={() => setShowMethodology(true)}
                  isPremiumActive={isPremiumActive}
                  onOpenSubscription={() => setShowSubscription(true)}
                  onOpenDebug={(section) => {
                    if (typeof window !== 'undefined') {
                      window.location.hash =
                        section === 'image-studio' ? '#/debug/images' : '#/debug';
                    }
                    setShowDebug(true);
                  }}
                />
              </ErrorBoundary>
            )}
          </>
        )}
        </Suspense>
      </AppShell>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <I18nProvider>
          <FirebaseProvider>
            <ImageViewerProvider>
              <AppContent />
            </ImageViewerProvider>
          </FirebaseProvider>
        </I18nProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
