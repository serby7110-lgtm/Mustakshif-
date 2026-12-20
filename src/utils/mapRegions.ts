/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pure regional mini-map atlas utilities (v2 — MAP-PROMPT-v2.md).
 * Decoupled from React/DOM so unit tests can run via node:test / tsx.
 */

import { geoContains, geoMercator, type GeoProjection } from 'd3-geo';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import type { AppLang } from '../i18n';
import type { StoryPack } from '../content/storyPackLoader';

export interface MapRegionBounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface MapRegionPlace {
  id: string;
  name: { ar: string; en?: string; id?: string; th?: string };
  lat: number;
  lng: number;
  approximate?: boolean;
  isPort?: boolean;
}

export interface MapRegionDef {
  id: string;
  name: { ar: string; en?: string; id?: string; th?: string };
  bounds: MapRegionBounds;
  places: MapRegionPlace[];
}

export interface MapRegionsFile {
  version: number;
  note?: string;
  pagesOrder: string[];
  regions: MapRegionDef[];
}

export interface StoryMapPointRef {
  id: string;
  packId: string;
  packTitle: { ar: string; en?: string; id?: string; th?: string };
  chapterId: string;
  chapterOrder: number;
  chapterTitle: { ar: string; en?: string; id?: string; th?: string };
  name: { ar: string; en?: string; id?: string; th?: string };
  lat: number;
  lng: number;
  approximate: boolean;
  regionId: string; // region id or 'other'
  entityIds: string[];
  heroPortrait?: string;
}

export interface AtlasPin {
  id: string;
  kind: 'curated' | 'story' | 'combined';
  name: { ar: string; en?: string; id?: string; th?: string };
  lat: number;
  lng: number;
  approximate: boolean;
  regionId: string;
  storyRefs: StoryMapPointRef[];
  entityIds: string[];
  hasStory: boolean;
}

export interface RoutePointNode {
  id: string;
  chapterId: string;
  chapterOrder: number;
  chapterTitle: string;
  nameAr: string;
  nameUi: string;
  lat: number;
  lng: number;
  regionId: string;
  approximate: boolean;
}

export interface RegionRouteSegment {
  packId: string;
  packTitle: string;
  heroPortrait?: string;
  regionId: string;
  points: RoutePointNode[];
  isRouteStart: boolean;
  nextRegionId?: string;
  nextRegionName?: string;
  prevRegionId?: string;
  prevRegionName?: string;
}

export interface LabelBoxInput {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  priority: number;
}

export interface MapRegionCheckEntry {
  id: string;
  source: string;
  regionId: string;
  nameAr: string;
  nameEn: string;
  lat: number;
  lng: number;
  insideBounds: boolean;
  onLand: boolean;
  isCoastalOrPort: boolean;
  duplicateWith: string[];
  missingUiNames: string[];
}

export interface MapRegionsValidationReport {
  version: number;
  totalRegions: number;
  totalCuratedPlaces: number;
  totalStoryPoints: number;
  insideBoundsCount: number;
  outsideBoundsCount: number;
  seaNonPortCount: number;
  duplicateCoordsCount: number;
  missingNamesCount: number;
  renderMsByRegion: Record<string, number>;
  entries: MapRegionCheckEntry[];
  flagged: MapRegionCheckEntry[];
  perRegionCounts: Record<string, { curated: number; storyPoints: number; totalPins: number }>;
}

const KNOWN_PORT_KEYWORDS = [
  'عدن',
  'باب المندب',
  'تهامة',
  'الحديدة',
  'ظفار',
  'هجر',
  'البحرين',
  'جدة',
  'ينبع',
  'الإسكندرية',
  'طنجة',
  'غزة',
  'عكا',
  'صور',
  'بيروت',
  'زيلع',
  'مقديشو',
  'كلوة',
  'المالديف',
  'تشوانتشو',
  'زايتون',
  'هرمز',
  'سيراف',
  'صحار',
  'مسقط',
  'قلهات',
  'البصرة',
  'دمياط',
  'القسطنطينية',
  'aden',
  'mandab',
  'tihama',
  'dhofar',
  'hajar',
  'bahrain',
  'jeddah',
  'alexandria',
  'tangier',
  'gaza',
  'acre',
  'tyre',
  'kilwa',
  'maldives',
  'zaytoun',
  'quanzhou',
  'hormuz',
  'muscat',
  'basra',
  'constantinople',
  'coastal',
  'port',
  'harbor',
  'island',
  'جزيرة',
  'ساحل',
  'ميناء',
  'بحر',
  'شاطئ',
  'خليج',
  'مضيق',
];

export function isLikelyPortOrCoastal(nameAr: string, nameEn?: string): boolean {
  const combined = `${nameAr} ${nameEn || ''}`.toLowerCase();
  return KNOWN_PORT_KEYWORDS.some((kw) => combined.includes(kw.toLowerCase()));
}

export function isPointInBounds(lat: number, lng: number, bounds: MapRegionBounds): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= bounds.south &&
    lat <= bounds.north &&
    lng >= bounds.west &&
    lng <= bounds.east
  );
}

export function getOrderedRegions(file: MapRegionsFile): MapRegionDef[] {
  const byId = new Map<string, MapRegionDef>();
  for (const r of file.regions || []) {
    byId.set(r.id, r);
  }
  const ordered: MapRegionDef[] = [];
  for (const id of file.pagesOrder || []) {
    const found = byId.get(id);
    if (found) ordered.push(found);
  }
  for (const r of file.regions || []) {
    if (!ordered.some((o) => o.id === r.id)) ordered.push(r);
  }
  return ordered;
}

export function findRegionForPoint(
  lat: number,
  lng: number,
  regions: MapRegionDef[]
): string {
  for (const r of regions) {
    if (isPointInBounds(lat, lng, r.bounds)) {
      return r.id;
    }
  }
  return 'other';
}

export function getLocalizedText(
  text: { ar: string; en?: string; id?: string; th?: string } | undefined,
  lang: AppLang
): string {
  if (!text) return '';
  if (lang === 'ar') return text.ar || text.en || '';
  return text[lang] || text.en || text.ar || '';
}

function getSecondaryUiText(
  text: { ar: string; en?: string; id?: string; th?: string } | undefined,
  lang: AppLang
): string {
  if (!text) return '';
  if (lang === 'ar') return text.en || '';
  return text[lang] || text.en || '';
}

export function normalizeCoordKey(lat: number, lng: number): string {
  return `${lat.toFixed(2)},${lng.toFixed(2)}`;
}

export function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashStringSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createRegionProjection(
  bounds: MapRegionBounds,
  width: number,
  height: number,
  padding = 24
): GeoProjection {
  const midLng = (bounds.west + bounds.east) / 2;
  const midLat = (bounds.south + bounds.north) / 2;
  const boundsGeo: Feature<Geometry> = {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'MultiPoint',
      coordinates: [
        [bounds.west, bounds.south],
        [midLng, bounds.south],
        [bounds.east, bounds.south],
        [bounds.east, midLat],
        [bounds.east, bounds.north],
        [midLng, bounds.north],
        [bounds.west, bounds.north],
        [bounds.west, midLat],
      ],
    },
  };
  return geoMercator().fitExtent(
    [
      [padding, padding],
      [Math.max(padding + 10, width - padding), Math.max(padding + 10, height - padding)],
    ],
    boundsGeo
  );
}

/**
 * Clamp pan translation so viewport cannot drift beyond region bounds + 10% margin.
 */
export function clampPanOffset(
  tx: number,
  ty: number,
  zoom: number,
  width: number,
  height: number,
  marginFraction = 0.1
): { tx: number; ty: number } {
  const safeZoom = Math.max(1, Math.min(4, zoom));
  const scaledW = width * safeZoom;
  const scaledH = height * safeZoom;
  const maxDriftX = Math.max(0, (scaledW - width) / 2) + width * marginFraction;
  const maxDriftY = Math.max(0, (scaledH - height) / 2) + height * marginFraction;
  return {
    tx: Math.max(-maxDriftX, Math.min(maxDriftX, tx)),
    ty: Math.max(-maxDriftY, Math.min(maxDriftY, ty)),
  };
}

/**
 * Deterministic collision avoidance for map pin labels.
 * Higher priority labels keep their slot; overlapping lower priority labels are hidden.
 */
export function avoidLabelCollisions(items: LabelBoxInput[], pad = 4): Set<string> {
  const sorted = [...items].sort((a, b) => b.priority - a.priority);
  const placed: Array<{ left: number; right: number; top: number; bottom: number }> = [];
  const visible = new Set<string>();

  for (const item of sorted) {
    const box = {
      left: item.x - item.width / 2 - pad,
      right: item.x + item.width / 2 + pad,
      top: item.y - pad,
      bottom: item.y + item.height + pad,
    };
    const collides = placed.some(
      (p) =>
        box.left < p.right &&
        box.right > p.left &&
        box.top < p.bottom &&
        box.bottom > p.top
    );
    if (!collides) {
      placed.push(box);
      visible.add(item.id);
    }
  }
  return visible;
}

export interface DistributedMapData {
  pinsByRegion: Record<string, AtlasPin[]>;
  overflowPoints: StoryMapPointRef[];
  allStoryPoints: StoryMapPointRef[];
  routeSegmentsByPack: Record<string, RegionRouteSegment[]>;
}

function getPackTitleObj(pack: StoryPack): { ar: string; en?: string; id?: string; th?: string } {
  const t = pack.title as { ar?: string; en?: string; id?: string; th?: string } | undefined;
  return {
    ar: t?.ar || pack.id,
    en: t?.en,
    id: t?.id,
    th: t?.th,
  };
}

function getChapterTitleObj(
  title: { ar?: string; en?: string; id?: string; th?: string } | undefined,
  fallback: string
): { ar: string; en?: string; id?: string; th?: string } {
  return {
    ar: title?.ar || fallback,
    en: title?.en,
    id: title?.id,
    th: title?.th,
  };
}

/**
 * Distribute curated region places and all pack `mapPoints` into their matching region pages
 * plus an `"other"` overflow list for points outside all declared region bounds.
 */
export function distributePackPoints(
  mapRegionsFile: MapRegionsFile,
  packs: StoryPack[],
  lang: AppLang = 'ar'
): DistributedMapData {
  const orderedRegions = getOrderedRegions(mapRegionsFile);
  const regionNameMap = new Map<string, MapRegionDef['name']>();
  const pinsByRegion: Record<string, AtlasPin[]> = {};
  const mergedMapByRegion = new Map<string, Map<string, AtlasPin>>();

  for (const r of orderedRegions) {
    regionNameMap.set(r.id, r.name);
    const localMap = new Map<string, AtlasPin>();
    for (const pl of r.places || []) {
      const pin: AtlasPin = {
        id: pl.id,
        kind: 'curated',
        name: { ...pl.name },
        lat: pl.lat,
        lng: pl.lng,
        approximate: Boolean(pl.approximate),
        regionId: r.id,
        storyRefs: [],
        entityIds: [],
        hasStory: false,
      };
      localMap.set(pl.id, pin);
    }
    mergedMapByRegion.set(r.id, localMap);
  }

  const allStoryPoints: StoryMapPointRef[] = [];
  const overflowPoints: StoryMapPointRef[] = [];
  const routeSegmentsByPack: Record<string, RegionRouteSegment[]> = {};

  for (const pack of packs) {
    const packTitle = getPackTitleObj(pack);
    const heroPortrait = pack.display?.heroPortrait;
    const sortedChapters = [...(pack.chapters || [])].sort(
      (a, b) => (a.order ?? 0) - (b.order ?? 0)
    );
    const packNodes: RoutePointNode[] = [];

    for (const ch of sortedChapters) {
      const chTitle = getChapterTitleObj(ch.title, ch.id);
      const pts = ch.mapPoints || [];
      pts.forEach((pt, idx) => {
        if (!Number.isFinite(pt.lat) || !Number.isFinite(pt.lng)) return;
        const regionId = findRegionForPoint(pt.lat, pt.lng, orderedRegions);
        const ref: StoryMapPointRef = {
          id: `${pack.id}:${ch.id}:${idx}`,
          packId: pack.id,
          packTitle,
          chapterId: ch.id,
          chapterOrder: ch.order ?? 0,
          chapterTitle: chTitle,
          name: {
            ar: pt.name?.ar || '',
            en: pt.name?.en,
            id: pt.name?.id,
            th: pt.name?.th,
          },
          lat: pt.lat,
          lng: pt.lng,
          approximate: Boolean(pt.approximate),
          regionId,
          entityIds: [...(ch.entityIds || [])],
          heroPortrait,
        };
        allStoryPoints.push(ref);
        packNodes.push({
          id: ref.id,
          chapterId: ref.chapterId,
          chapterOrder: ref.chapterOrder,
          chapterTitle: getLocalizedText(ref.chapterTitle, lang),
          nameAr: ref.name.ar,
          nameUi: getSecondaryUiText(ref.name, lang),
          lat: ref.lat,
          lng: ref.lng,
          regionId,
          approximate: ref.approximate,
        });

        if (regionId === 'other') {
          overflowPoints.push(ref);
          return;
        }

        const localMap = mergedMapByRegion.get(regionId);
        if (!localMap) return;

        // Merge into an existing curated/story pin if within ~0.2° (~20km) or same Arabic name
        let matchedPin: AtlasPin | undefined;
        for (const existing of localMap.values()) {
          const sameName =
            existing.name.ar.trim() !== '' &&
            existing.name.ar.trim() === ref.name.ar.trim();
          const closeDist =
            Math.abs(existing.lat - ref.lat) <= 0.18 &&
            Math.abs(existing.lng - ref.lng) <= 0.18;
          if (sameName || closeDist) {
            matchedPin = existing;
            break;
          }
        }

        if (matchedPin) {
          matchedPin.kind = matchedPin.kind === 'curated' ? 'combined' : matchedPin.kind;
          matchedPin.hasStory = true;
          matchedPin.approximate = matchedPin.approximate || ref.approximate;
          matchedPin.storyRefs.push(ref);
          for (const eid of ref.entityIds) {
            if (!matchedPin.entityIds.includes(eid)) matchedPin.entityIds.push(eid);
          }
          if (!matchedPin.name.en && ref.name.en) matchedPin.name.en = ref.name.en;
        } else {
          const pinKey = `story-${pack.id}-${normalizeCoordKey(ref.lat, ref.lng)}`;
          localMap.set(pinKey, {
            id: pinKey,
            kind: 'story',
            name: { ...ref.name },
            lat: ref.lat,
            lng: ref.lng,
            approximate: ref.approximate,
            regionId,
            storyRefs: [ref],
            entityIds: [...ref.entityIds],
            hasStory: true,
          });
        }
      });
    }

    // Build contiguous route segments split by region (only inside known regions)
    if (packNodes.length >= 2) {
      const segments: RegionRouteSegment[] = [];
      let currentSeg: RegionRouteSegment | null = null;
      let sawFirstNode = false;

      for (const node of packNodes) {
        if (node.regionId === 'other') {
          if (currentSeg) {
            currentSeg.nextRegionId = 'other';
            currentSeg.nextRegionName = lang === 'ar' ? 'أخرى' : 'Other';
            segments.push(currentSeg);
            currentSeg = null;
          }
          sawFirstNode = true;
          continue;
        }
        if (!currentSeg || currentSeg.regionId !== node.regionId) {
          if (currentSeg) {
            currentSeg.nextRegionId = node.regionId;
            currentSeg.nextRegionName = getLocalizedText(regionNameMap.get(node.regionId), lang);
            segments.push(currentSeg);
          }
          const prevSeg = segments[segments.length - 1];
          currentSeg = {
            packId: pack.id,
            packTitle: getLocalizedText(packTitle, lang),
            heroPortrait,
            regionId: node.regionId,
            points: [node],
            isRouteStart: !sawFirstNode,
            prevRegionId: prevSeg?.regionId,
            prevRegionName: prevSeg
              ? getLocalizedText(regionNameMap.get(prevSeg.regionId), lang)
              : undefined,
          };
        } else {
          // Dedupe consecutive identical coords inside same segment
          const last = currentSeg.points[currentSeg.points.length - 1];
          if (
            Math.abs(last.lat - node.lat) > 0.01 ||
            Math.abs(last.lng - node.lng) > 0.01
          ) {
            currentSeg.points.push(node);
          }
        }
        sawFirstNode = true;
      }
      if (currentSeg) {
        segments.push(currentSeg);
      }
      routeSegmentsByPack[pack.id] = segments;
    }
  }

  for (const r of orderedRegions) {
    pinsByRegion[r.id] = Array.from(mergedMapByRegion.get(r.id)?.values() ?? []);
  }

  return {
    pinsByRegion,
    overflowPoints,
    allStoryPoints,
    routeSegmentsByPack,
  };
}

/**
 * Generates a lightweight parchment grain texture data URL on an offscreen canvas ONCE.
 * Avoids expensive live SVG feTurbulence filters during pan/zoom.
 */
let cachedParchmentLight: string | null = null;
let cachedParchmentDark: string | null = null;

export function getParchmentGrainDataUrl(isDark: boolean): string {
  if (typeof document === 'undefined') return '';
  if (isDark && cachedParchmentDark) return cachedParchmentDark;
  if (!isDark && cachedParchmentLight) return cachedParchmentLight;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const img = ctx.createImageData(size, size);
  const rng = createSeededRng(isDark ? 98765 : 12345);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rng() - 0.5) * 18;
    if (isDark) {
      img.data[i] = Math.max(0, Math.min(255, 28 + n));
      img.data[i + 1] = Math.max(0, Math.min(255, 34 + n));
      img.data[i + 2] = Math.max(0, Math.min(255, 30 + n));
      img.data[i + 3] = 28;
    } else {
      img.data[i] = Math.max(0, Math.min(255, 165 + n));
      img.data[i + 1] = Math.max(0, Math.min(255, 138 + n));
      img.data[i + 2] = Math.max(0, Math.min(255, 96 + n));
      img.data[i + 3] = 22;
    }
  }
  ctx.putImageData(img, 0, 0);
  const url = canvas.toDataURL('image/png');
  if (isDark) {
    cachedParchmentDark = url;
  } else {
    cachedParchmentLight = url;
  }
  return url;
}

/**
 * Full /debug validation for Map v2 (`map-regions.json` + all pack `mapPoints`).
 */
export function computeMapRegionsValidationReport(
  mapRegionsFile: MapRegionsFile | null,
  packs: StoryPack[],
  landGeo: FeatureCollection<Geometry> | Feature<Geometry> | null,
  renderMsByRegion: Record<string, number> = {}
): MapRegionsValidationReport {
  const empty: MapRegionsValidationReport = {
    version: mapRegionsFile?.version ?? 0,
    totalRegions: 0,
    totalCuratedPlaces: 0,
    totalStoryPoints: 0,
    insideBoundsCount: 0,
    outsideBoundsCount: 0,
    seaNonPortCount: 0,
    duplicateCoordsCount: 0,
    missingNamesCount: 0,
    renderMsByRegion,
    entries: [],
    flagged: [],
    perRegionCounts: {},
  };
  if (!mapRegionsFile) return empty;

  const orderedRegions = getOrderedRegions(mapRegionsFile);
  const distributed = distributePackPoints(mapRegionsFile, packs, 'ar');
  const entries: MapRegionCheckEntry[] = [];
  const coordBuckets = new Map<string, string[]>();

  const registerCheck = (item: Omit<MapRegionCheckEntry, 'duplicateWith'>) => {
    const key = normalizeCoordKey(item.lat, item.lng);
    const list = coordBuckets.get(key) ?? [];
    list.push(`${item.source}:${item.nameAr}`);
    coordBuckets.set(key, list);
    entries.push({ ...item, duplicateWith: [] });
  };

  let totalCuratedPlaces = 0;
  for (const r of orderedRegions) {
    for (const pl of r.places || []) {
      totalCuratedPlaces += 1;
      const missingUiNames: string[] = [];
      if (!pl.name?.ar?.trim()) missingUiNames.push('ar');
      if (!pl.name?.en?.trim()) missingUiNames.push('en');
      const onLand = landGeo ? geoContains(landGeo, [pl.lng, pl.lat]) : true;
      const isCoastalOrPort = Boolean(pl.isPort) || isLikelyPortOrCoastal(pl.name?.ar || '', pl.name?.en);
      registerCheck({
        id: pl.id,
        source: `region:${r.id}`,
        regionId: r.id,
        nameAr: pl.name?.ar || '',
        nameEn: pl.name?.en || '',
        lat: pl.lat,
        lng: pl.lng,
        insideBounds: isPointInBounds(pl.lat, pl.lng, r.bounds),
        onLand,
        isCoastalOrPort,
        missingUiNames,
      });
    }
  }

  for (const ref of distributed.allStoryPoints) {
    const missingUiNames: string[] = [];
    if (!ref.name?.ar?.trim()) missingUiNames.push('ar');
    if (!ref.name?.en?.trim()) missingUiNames.push('en');
    const onLand = landGeo ? geoContains(landGeo, [ref.lng, ref.lat]) : true;
    const isCoastalOrPort = isLikelyPortOrCoastal(ref.name?.ar || '', ref.name?.en);
    registerCheck({
      id: ref.id,
      source: `pack:${ref.packId}`,
      regionId: ref.regionId,
      nameAr: ref.name?.ar || '',
      nameEn: ref.name?.en || '',
      lat: ref.lat,
      lng: ref.lng,
      insideBounds: ref.regionId !== 'other',
      onLand,
      isCoastalOrPort,
      missingUiNames,
    });
  }

  // Flag duplicates within ~0.02 deg bucket
  for (const entry of entries) {
    const key = normalizeCoordKey(entry.lat, entry.lng);
    const matches = (coordBuckets.get(key) ?? []).filter(
      (label) => label !== `${entry.source}:${entry.nameAr}`
    );
    entry.duplicateWith = matches;
  }

  const perRegionCounts: Record<string, { curated: number; storyPoints: number; totalPins: number }> = {};
  for (const r of orderedRegions) {
    const pins = distributed.pinsByRegion[r.id] || [];
    const storyPoints = distributed.allStoryPoints.filter((p) => p.regionId === r.id).length;
    perRegionCounts[r.id] = {
      curated: r.places?.length || 0,
      storyPoints,
      totalPins: pins.length,
    };
  }
  perRegionCounts.other = {
    curated: 0,
    storyPoints: distributed.overflowPoints.length,
    totalPins: distributed.overflowPoints.length,
  };

  const insideBoundsCount = entries.filter((e) => e.insideBounds).length;
  const outsideBoundsCount = entries.filter((e) => !e.insideBounds).length;
  const seaNonPortCount = entries.filter((e) => !e.onLand && !e.isCoastalOrPort).length;
  const duplicateCoordsCount = entries.filter((e) => e.duplicateWith.length > 0).length;
  const missingNamesCount = entries.filter((e) => e.missingUiNames.length > 0).length;
  const flagged = entries.filter(
    (e) =>
      !e.insideBounds ||
      (!e.onLand && !e.isCoastalOrPort) ||
      e.duplicateWith.length > 0 ||
      e.missingUiNames.length > 0
  );

  return {
    version: mapRegionsFile.version,
    totalRegions: orderedRegions.length,
    totalCuratedPlaces,
    totalStoryPoints: distributed.allStoryPoints.length,
    insideBoundsCount,
    outsideBoundsCount,
    seaNonPortCount,
    duplicateCoordsCount,
    missingNamesCount,
    renderMsByRegion,
    entries,
    flagged,
    perRegionCounts,
  };
}
