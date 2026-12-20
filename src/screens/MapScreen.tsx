/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Regional Mini-Map Atlas Pager v2 (MAP-PROMPT-v2.md)
 * One independent hand-drawn parchment regional map per page (hijaz, sham, yemen, najd-iraq)
 * plus a final "أخرى" list sheet for story mapPoints outside those four regional bounds.
 * NO world map and NO Voronoi colored territories.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { registerReactInstance } from '../utils/cacheRecovery';

registerReactInstance(React);
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Compass,
  MapPin,
  Route,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { FeatureCollection, Geometry } from 'geojson';
import type { MythEntry } from '../data/types';
import { getEntryById } from '../data/seed';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/i18n';
import { loadAllPacks, loadPackBookFile, isPackV2, type StoryPack } from '../content/storyPackLoader';
import {
  getEntityById,
  getEntityDisplayName,
  type EntityRecord,
} from '../content/entityCatalog';
import {
  distributePackPoints,
  getLocalizedText,
  getOrderedRegions,
  type AtlasPin,
  type MapRegionsFile,
  type StoryMapPointRef,
} from '../utils/mapRegions';
import { RegionalAtlasPage } from '../components/map/RegionalAtlasPage';
import { HeroPortraitBadge } from '../components/reader/HeroPortraitBadge';
import { EntityMedia } from '../components/primitives/EntityMedia';

export interface MapScreenProps {
  onSelectEntry: (entry: MythEntry) => void;
  onSelectCivilization?: (civId: string) => void;
}

// Module-level cache for lazy 50m land geometry
let cachedLand50mPromise: Promise<FeatureCollection<Geometry> | null> | null = null;

function loadLand50mGeo(): Promise<FeatureCollection<Geometry> | null> {
  if (!cachedLand50mPromise) {
    cachedLand50mPromise = import('world-atlas/land-50m.json')
      .then((mod) => {
        const topo = (mod.default || mod) as unknown as Topology;
        if (topo?.objects?.land) {
          return feature(
            topo,
            topo.objects.land as GeometryCollection
          ) as unknown as FeatureCollection<Geometry>;
        }
        return null;
      })
      .catch(() => null);
  }
  return cachedLand50mPromise;
}

export const MapScreen: React.FC<MapScreenProps> = ({ onSelectEntry }) => {
  const { tokens, isDark } = useTheme();
  const { lang, dir } = useI18n();

  const [regionsFile, setRegionsFile] = useState<MapRegionsFile | null>(null);
  const [packs, setPacks] = useState<StoryPack[]>([]);
  const [landGeo, setLandGeo] = useState<FeatureCollection<Geometry> | null>(null);
  const [loading, setLoading] = useState(true);

  const [activePageIdx, setActivePageIdx] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPin, setSelectedPin] = useState<AtlasPin | null>(null);
  const [activeRoutePackIds, setActiveRoutePackIds] = useState<Set<string>>(() => new Set());
  const [focusCoord, setFocusCoord] = useState<{ lat: number; lng: number; seq: number } | null>(
    null
  );
  const focusSeqRef = useRef(0);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      fetch('/content/map-regions.json').then((r) =>
        r.ok ? (r.json() as Promise<MapRegionsFile>) : null
      ),
      loadAllPacks().catch(() => [] as StoryPack[]),
      loadLand50mGeo(),
    ])
      .then(([rf, loadedPacks, geo]) => {
        if (cancelled) return;
        setRegionsFile(rf);
        setPacks(loadedPacks);
        setLandGeo(geo);
        // Enable Ya'rub route by default when present so the reader sees the journey right away
        const defaults = new Set<string>();
        const yarub = loadedPacks.find((p) => p.id === 'yarub-ibn-qahtan');
        if (yarub) defaults.add(yarub.id);
        setActiveRoutePackIds(defaults);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const orderedRegions = useMemo(
    () => (regionsFile ? getOrderedRegions(regionsFile) : []),
    [regionsFile]
  );

  const distributed = useMemo(() => {
    if (!regionsFile) {
      return {
        pinsByRegion: {},
        overflowPoints: [] as StoryMapPointRef[],
        allStoryPoints: [] as StoryMapPointRef[],
        routeSegmentsByPack: {},
      };
    }
    return distributePackPoints(regionsFile, packs, lang);
  }, [regionsFile, packs, lang]);

  // Total pager pages: curated regions + 1 final "أخرى" overflow list sheet
  const pages = useMemo(() => {
    const list: Array<
      | { id: string; title: string; isOther: false; region: (typeof orderedRegions)[number] }
      | { id: string; title: string; isOther: true; region: null }
    > = orderedRegions.map((r) => ({
      id: r.id,
      title: getLocalizedText(r.name, lang),
      isOther: false as const,
      region: r,
    }));
    list.push({
      id: 'other',
      title: lang === 'ar' ? 'أخرى' : 'Other',
      isOther: true as const,
      region: null,
    });
    return list;
  }, [orderedRegions, lang]);

  const safePageIdx = Math.max(0, Math.min(pages.length - 1, activePageIdx));
  const currentPage = pages[safePageIdx];

  const routeCapablePacks = useMemo(() => {
    return packs.filter((p) => (distributed.routeSegmentsByPack[p.id]?.length ?? 0) > 0);
  }, [packs, distributed.routeSegmentsByPack]);

  const toggleRoutePack = (packId: string) => {
    setActiveRoutePackIds((prev) => {
      const next = new Set(prev);
      if (next.has(packId)) {
        next.delete(packId);
      } else {
        next.add(packId);
      }
      return next;
    });
  };

  const jumpToRegionId = (regionId: string) => {
    const idx = pages.findIndex((p) => p.id === regionId);
    if (idx >= 0) {
      setActivePageIdx(idx);
      setSelectedPin(null);
    }
  };

  // Search matching places, stories, or entities across ALL regions & overflow
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{
      id: string;
      label: string;
      subLabel: string;
      regionId: string;
      pin?: AtlasPin;
      storyRef?: StoryMapPointRef;
    }> = [];

    for (const r of orderedRegions) {
      const rPins = distributed.pinsByRegion[r.id] || [];
      for (const pin of rPins) {
        const hay = [
          pin.name.ar,
          pin.name.en || '',
          pin.name[lang] || '',
          ...pin.storyRefs.map((s) => `${s.packTitle.ar} ${s.packTitle.en || ''} ${s.chapterTitle.ar}`),
          ...pin.entityIds.map((eid) => {
            const e = getEntityById(eid);
            return e ? `${e.name?.ar || ''} ${e.name?.en || ''}` : eid;
          }),
        ]
          .join(' ')
          .toLowerCase();
        if (hay.includes(q)) {
          results.push({
            id: `${r.id}:${pin.id}`,
            label: pin.name.ar,
            subLabel: getLocalizedText(r.name, lang),
            regionId: r.id,
            pin,
          });
        }
      }
    }

    for (const ref of distributed.overflowPoints) {
      const hay = `${ref.name.ar} ${ref.name.en || ''} ${ref.packTitle.ar} ${ref.chapterTitle.ar}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: `other:${ref.id}`,
          label: ref.name.ar,
          subLabel: `${lang === 'ar' ? 'أخرى' : 'Other'} • ${ref.packTitle.ar}`,
          regionId: 'other',
          storyRef: ref,
        });
      }
    }

    return results.slice(0, 8);
  }, [searchQuery, orderedRegions, distributed, lang]);

  const handleSelectSearchResult = (res: (typeof searchResults)[number]) => {
    setSearchQuery('');
    jumpToRegionId(res.regionId);
    if (res.pin) {
      setSelectedPin(res.pin);
      focusSeqRef.current += 1;
      setFocusCoord({ lat: res.pin.lat, lng: res.pin.lng, seq: focusSeqRef.current });
    }
  };

  const handleOpenStoryRef = (ref: StoryMapPointRef) => {
    const entry = getEntryById(ref.packId);
    if (entry) {
      // Pre-warm only the single relevant v2 book file asynchronously on tap
      const pack = packs.find((p) => p.id === ref.packId);
      if (pack && isPackV2(pack)) {
        const ch = pack.chapters.find((c) => c.id === ref.chapterId);
        if (ch?.contentFile) void loadPackBookFile(ch.contentFile);
      }
      onSelectEntry(entry);
    }
  };

  // Swipe left/right handler for pager header/card edges (avoid interfering with map pan when zoomed)
  const handlePagerTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    swipeStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const handlePagerTouchEnd = (e: React.TouchEvent) => {
    if (!swipeStartRef.current || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - swipeStartRef.current.x;
    const dy = e.changedTouches[0].clientY - swipeStartRef.current.y;
    swipeStartRef.current = null;
    if (Math.abs(dx) < 55 || Math.abs(dy) > Math.abs(dx) * 0.7) return;
    const isRtl = dir === 'rtl';
    const goNext = isRtl ? dx > 0 : dx < 0;
    if (goNext && safePageIdx < pages.length - 1) {
      setActivePageIdx((i) => i + 1);
      setSelectedPin(null);
    } else if (!goNext && safePageIdx > 0) {
      setActivePageIdx((i) => i - 1);
      setSelectedPin(null);
    }
  };

  const pinEntities: EntityRecord[] = useMemo(() => {
    if (!selectedPin) return [];
    const seen = new Set<string>();
    const list: EntityRecord[] = [];
    for (const eid of selectedPin.entityIds) {
      if (seen.has(eid)) continue;
      seen.add(eid);
      const ent = getEntityById(eid);
      if (ent) list.push(ent);
    }
    return list.slice(0, 8);
  }, [selectedPin]);

  const pinHasYarub = Boolean(selectedPin?.storyRefs.some((r) => r.packId === 'yarub-ibn-qahtan'));

  return (
    <div
      data-testid="map-screen-v2"
      dir={dir}
      style={{ backgroundColor: tokens.background, color: tokens.textPrimary }}
      className="min-h-screen pb-24 px-3.5 sm:px-5 pt-3 space-y-3"
    >
      {/* Header */}
      <header className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1
            style={{ color: tokens.deepAccent }}
            className="font-['Aref_Ruqaa',serif] text-2xl font-bold flex items-center gap-2 leading-tight"
          >
            <Compass size={22} className="shrink-0" />
            <span>{lang === 'ar' ? 'أطلس الديار' : 'Regional Atlas'}</span>
          </h1>
          <p style={{ color: tokens.textSecondary }} className="text-[11px] m-0">
            {lang === 'ar'
              ? 'أربع خرائط إقليمية مستقلة بأسلوب المخطوطة، بدون خريطة عالم.'
              : 'Four independent hand-drawn regional maps.'}
          </p>
        </div>

        {/* Prev/Next page buttons */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={safePageIdx <= 0}
            onClick={() => {
              setActivePageIdx((i) => Math.max(0, i - 1));
              setSelectedPin(null);
            }}
            aria-label={lang === 'ar' ? 'المنطقة السابقة' : 'Previous region'}
            style={{
              backgroundColor: tokens.card,
              borderColor: tokens.border,
              color: tokens.textPrimary,
            }}
            className="w-9 h-9 rounded-xl border flex items-center justify-center disabled:opacity-35 cursor-pointer"
          >
            {dir === 'rtl' ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
          </button>
          <button
            type="button"
            disabled={safePageIdx >= pages.length - 1}
            onClick={() => {
              setActivePageIdx((i) => Math.min(pages.length - 1, i + 1));
              setSelectedPin(null);
            }}
            aria-label={lang === 'ar' ? 'المنطقة التالية' : 'Next region'}
            style={{
              backgroundColor: tokens.card,
              borderColor: tokens.border,
              color: tokens.textPrimary,
            }}
            className="w-9 h-9 rounded-xl border flex items-center justify-center disabled:opacity-35 cursor-pointer"
          >
            {dir === 'rtl' ? <ChevronLeft size={17} /> : <ChevronRight size={17} />}
          </button>
        </div>
      </header>

      {/* Search bar */}
      <div className="relative">
        <div
          style={{
            backgroundColor: tokens.card,
            borderColor: tokens.border,
          }}
          className="flex items-center gap-2 px-3 py-2 rounded-2xl border"
        >
          <Search size={16} style={{ color: tokens.textSecondary }} className="shrink-0" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            data-testid="atlas-search-input"
            placeholder={
              lang === 'ar'
                ? 'ابحث عن مكان أو قصة أو شخصية…'
                : 'Search places, stories, or figures…'
            }
            style={{ color: tokens.textPrimary }}
            className="flex-1 bg-transparent text-xs outline-none placeholder:opacity-60"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="مسح"
              style={{ color: tokens.textSecondary }}
              className="p-0.5 cursor-pointer"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {searchResults.length > 0 && (
          <div
            data-testid="atlas-search-results"
            style={{
              backgroundColor: tokens.card,
              borderColor: tokens.border,
            }}
            className="absolute inset-x-0 top-full mt-1.5 z-30 rounded-2xl border shadow-xl overflow-hidden divide-y"
          >
            {searchResults.map((res) => (
              <button
                key={res.id}
                type="button"
                onClick={() => handleSelectSearchResult(res)}
                style={{ borderColor: tokens.borderSubtle }}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-start hover:opacity-85 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate">{res.label}</div>
                  <div style={{ color: tokens.textSecondary }} className="text-[10px] truncate">
                    {res.subLabel}
                  </div>
                </div>
                <MapPin size={14} style={{ color: tokens.deepAccent }} className="shrink-0" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Region Tab Chips */}
      <div
        role="tablist"
        aria-label={lang === 'ar' ? 'الأقاليم' : 'Regions'}
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
        onTouchStart={handlePagerTouchStart}
        onTouchEnd={handlePagerTouchEnd}
      >
        {pages.map((pg, idx) => {
          const active = idx === safePageIdx;
          const count = pg.isOther
            ? distributed.overflowPoints.length
            : (distributed.pinsByRegion[pg.id]?.length ?? 0);
          return (
            <button
              key={pg.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`atlas-tab-${pg.id}`}
              onClick={() => {
                setActivePageIdx(idx);
                setSelectedPin(null);
              }}
              style={{
                backgroundColor: active ? tokens.deepAccent : tokens.card,
                borderColor: active ? tokens.deepAccent : tokens.border,
                color: active ? (isDark ? '#0B2B25' : '#FFFFFF') : tokens.textPrimary,
              }}
              className="shrink-0 min-h-[36px] px-3 py-1 rounded-full border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <span>{pg.title}</span>
              <span className="text-[10px] font-mono opacity-75">{count}</span>
            </button>
          );
        })}
      </div>

      {/* Per-Story Route Toggles ("إظهار المسار") */}
      {routeCapablePacks.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            style={{ color: tokens.textSecondary }}
            className="text-[11px] font-bold shrink-0 inline-flex items-center gap-1"
          >
            <Route size={13} />
            <span>{lang === 'ar' ? 'إظهار المسار:' : 'Routes:'}</span>
          </span>
          {routeCapablePacks.map((pack) => {
            const on = activeRoutePackIds.has(pack.id);
            const title = getLocalizedText(pack.title as { ar: string; en?: string }, lang);
            return (
              <button
                key={pack.id}
                type="button"
                data-testid={`atlas-route-toggle-${pack.id}`}
                onClick={() => toggleRoutePack(pack.id)}
                style={{
                  backgroundColor: on
                    ? isDark
                      ? 'rgba(201, 164, 90, 0.22)'
                      : '#FBF3DF'
                    : tokens.surface,
                  borderColor: on ? '#C9A45A' : tokens.borderSubtle,
                  color: on ? (isDark ? '#E6C37D' : '#8A6018') : tokens.textSecondary,
                }}
                className="shrink-0 px-2.5 py-1 rounded-full border text-[11px] font-bold cursor-pointer transition-colors"
              >
                {title}
              </button>
            );
          })}
        </div>
      )}

      {/* Main Atlas Page OR Final "أخرى" Overflow Sheet */}
      {loading ? (
        <div
          style={{ backgroundColor: tokens.card, borderColor: tokens.border }}
          className="aspect-[560/520] max-h-[60vh] rounded-[22px] border flex flex-col items-center justify-center gap-2 text-center"
        >
          <Compass size={26} className="animate-pulse" style={{ color: tokens.deepAccent }} />
          <p style={{ color: tokens.textSecondary }} className="text-xs font-bold m-0">
            {lang === 'ar' ? 'جارٍ رسم الأطلس الإقليمي…' : 'Drawing regional atlas…'}
          </p>
        </div>
      ) : currentPage?.isOther ? (
        <div
          data-testid="atlas-other-list-sheet"
          style={{ backgroundColor: tokens.card, borderColor: tokens.border }}
          className="rounded-[22px] border p-4 space-y-3 min-h-[340px]"
        >
          <div className="flex items-center justify-between">
            <div>
              <h2
                style={{ color: tokens.deepAccent }}
                className="font-['Aref_Ruqaa',serif] text-xl font-bold m-0"
              >
                {lang === 'ar' ? 'مواضع خارج الأقاليم الأربعة' : 'Other Regions & Distant Sites'}
              </h2>
              <p style={{ color: tokens.textSecondary }} className="text-[11px] m-0">
                {distributed.overflowPoints.length}{' '}
                {lang === 'ar' ? 'موضع في قصص أخرى حول العالم' : 'points outside bounds'}
              </p>
            </div>
          </div>

          {distributed.overflowPoints.length === 0 ? (
            <p style={{ color: tokens.textSecondary }} className="text-xs text-center py-8">
              {lang === 'ar' ? 'لا توجد نقاط خارج الأقاليم الأربعة.' : 'No out-of-bounds points.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[55vh] overflow-y-auto">
              {distributed.overflowPoints.map((ref) => (
                <button
                  key={ref.id}
                  type="button"
                  onClick={() => handleOpenStoryRef(ref)}
                  style={{
                    backgroundColor: tokens.surface,
                    borderColor: tokens.borderSubtle,
                  }}
                  className="p-3 rounded-xl border flex items-start justify-between gap-2 text-start cursor-pointer hover:opacity-90"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs font-bold truncate">{ref.name.ar}</div>
                    {ref.name.en && (
                      <div style={{ color: tokens.textSecondary }} className="text-[10px] truncate">
                        {ref.name.en}
                      </div>
                    )}
                    <div
                      style={{ color: tokens.deepAccent }}
                      className="text-[10px] font-semibold truncate flex items-center gap-1 pt-0.5"
                    >
                      <BookOpen size={10} />
                      <span>
                        {getLocalizedText(ref.packTitle, lang)} —{' '}
                        {getLocalizedText(ref.chapterTitle, lang)}
                      </span>
                    </div>
                  </div>
                  {ref.approximate && (
                    <span
                      style={{ color: '#9f7222', backgroundColor: 'rgba(201, 164, 90, 0.14)' }}
                      className="text-[9px] font-bold px-1.5 py-0.5 rounded shrink-0"
                    >
                      تقريبي
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : currentPage?.region ? (
        <RegionalAtlasPage
          region={currentPage.region}
          pins={distributed.pinsByRegion[currentPage.region.id] || []}
          routeSegments={Object.values(distributed.routeSegmentsByPack)
            .flat()
            .filter((seg) => seg.regionId === currentPage.region.id)}
          activeRoutePackIds={activeRoutePackIds}
          landGeo={landGeo}
          lang={lang}
          isDark={isDark}
          selectedPinId={selectedPin?.id ?? null}
          focusCoord={focusCoord}
          onSelectPin={(pin) => setSelectedPin(pin)}
          onJumpToRegion={jumpToRegionId}
        />
      ) : null}

      {/* Page Dots */}
      <div className="flex items-center justify-center gap-2 py-1" aria-hidden="true">
        {pages.map((pg, idx) => (
          <button
            key={pg.id}
            type="button"
            tabIndex={-1}
            onClick={() => {
              setActivePageIdx(idx);
              setSelectedPin(null);
            }}
            style={{
              backgroundColor:
                idx === safePageIdx
                  ? tokens.deepAccent
                  : isDark
                  ? 'rgba(201, 164, 90, 0.3)'
                  : 'rgba(109, 88, 63, 0.28)',
              width: idx === safePageIdx ? '20px' : '7px',
            }}
            className="h-[7px] rounded-full transition-all cursor-pointer"
          />
        ))}
      </div>

      {/* Bottom Sheet on Pin Tap */}
      {selectedPin && (
        <div
          data-testid="atlas-pin-bottom-sheet"
          onClick={() => setSelectedPin(null)}
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-end justify-center p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            dir={dir}
            style={{
              backgroundColor: tokens.card,
              borderColor: tokens.border,
              color: tokens.textPrimary,
            }}
            className="w-full max-w-lg rounded-t-[26px] sm:rounded-[24px] border shadow-2xl p-5 space-y-3.5 max-h-[78vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {pinHasYarub && (
                  <HeroPortraitBadge
                    variant="pinned"
                    heroPortraitId="yarub-hero"
                    label="يعرب بن قحطان"
                    placeholderText="صورة يعرب قريباً"
                  />
                )}
                <div className="min-w-0">
                  <h3
                    style={{ color: tokens.deepAccent }}
                    className="font-['Aref_Ruqaa',serif] text-xl font-bold leading-snug m-0"
                  >
                    {selectedPin.name.ar}
                  </h3>
                  {(selectedPin.name.en || selectedPin.name[lang]) && (
                    <p style={{ color: tokens.textSecondary }} className="text-xs m-0">
                      {lang === 'ar'
                        ? selectedPin.name.en
                        : selectedPin.name[lang] || selectedPin.name.en}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPin(null)}
                aria-label="إغلاق"
                style={{ color: tokens.textSecondary }}
                className="w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {selectedPin.approximate && (
              <div
                style={{
                  backgroundColor: isDark ? 'rgba(201, 164, 90, 0.14)' : '#FBF3DF',
                  borderColor: 'rgba(201, 164, 90, 0.45)',
                  color: isDark ? '#E6C37D' : '#8A6018',
                }}
                className="px-3 py-1.5 rounded-xl border text-[11px] font-semibold"
              >
                موقع تقريبي — الإحداثيات مسترشدة بالتقديرات الجغرافية والتراثية.
              </div>
            )}

            {/* Story / Chapter cards */}
            {selectedPin.storyRefs.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-bold flex items-center gap-1.5">
                  <BookOpen size={14} style={{ color: tokens.deepAccent }} />
                  <span>{lang === 'ar' ? 'القصص والفصول المرتبطة' : 'Linked Stories & Chapters'}</span>
                </div>
                <div className="space-y-1.5">
                  {selectedPin.storyRefs.slice(0, 8).map((ref) => (
                    <button
                      key={ref.id}
                      type="button"
                      onClick={() => handleOpenStoryRef(ref)}
                      style={{
                        backgroundColor: tokens.surface,
                        borderColor: tokens.borderSubtle,
                      }}
                      className="w-full p-2.5 rounded-xl border flex items-center justify-between gap-2 text-start cursor-pointer hover:opacity-90"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">
                          {getLocalizedText(ref.packTitle, lang)}
                        </div>
                        <div style={{ color: tokens.textSecondary }} className="text-[11px] truncate">
                          {getLocalizedText(ref.chapterTitle, lang)}
                        </div>
                      </div>
                      <ChevronLeft
                        size={15}
                        style={{ color: tokens.deepAccent }}
                        className={dir === 'ltr' ? 'rotate-180 shrink-0' : 'shrink-0'}
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Related entities */}
            {pinEntities.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-bold flex items-center gap-1.5">
                  <Sparkles size={14} style={{ color: tokens.deepAccent }} />
                  <span>{lang === 'ar' ? 'شخصيات ومعالم مرتبطة' : 'Related Figures & Sites'}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {pinEntities.map((ent) => {
                    const hideFace = ent.prophet === true || ent.faceAllowed === false;
                    return (
                      <div
                        key={ent.id}
                        style={{
                          backgroundColor: tokens.surface,
                          borderColor: tokens.borderSubtle,
                        }}
                        className="p-2 rounded-xl border flex items-center gap-2 min-w-0"
                      >
                        <div className="w-9 h-9 rounded-lg overflow-hidden shrink-0 border border-black/10">
                          <EntityMedia
                            src={hideFace ? '' : ent.image}
                            alt={getEntityDisplayName(ent, lang)}
                            entityId={ent.id}
                            entityType={ent.type}
                            compact
                            loading="lazy"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold truncate">
                            {getEntityDisplayName(ent, lang)}
                          </div>
                          {ent.fictional && (
                            <span
                              style={{ color: '#9f7222' }}
                              className="text-[9px] font-bold block"
                            >
                              شخصية متخيَّلة
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default MapScreen;
