/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pure geographic geometry, Voronoi province construction, land-containment checks,
 * seeded decorative prop generation, and /debug map validation helpers for the
 * stylized painted territory map.
 */

import {
  geoContains,
  geoMercator,
  geoPath,
  type GeoPermissibleObjects,
  type GeoProjection,
} from 'd3-geo';
import { Delaunay } from 'd3-delaunay';
import type { StoryPack } from '../content/storyPackLoader';

export interface LocalizedMapName {
  ar: string;
  en?: string;
  id?: string;
  th?: string;
}

export interface MapProvince {
  id: string;
  name: LocalizedMapName;
  capital: {
    name: LocalizedMapName;
    lat: number;
    lng: number;
  };
  approximate?: boolean;
  storyIds?: string[];
  chapterIds?: string[];
  hero?: boolean;
  isPort?: boolean;
}

export interface MapSceneRouteConfig {
  id: string;
  storyId: string;
  source: string;
  orderBy?: string;
  style?: string;
}

export interface MapScene {
  id: string;
  name: LocalizedMapName;
  defaultView: {
    lat: number;
    lng: number;
    zoom: number;
  };
  provinces: MapProvince[];
  routes?: MapSceneRouteConfig[];
}

export interface MapScenesFile {
  version: number;
  note?: string;
  palette: string[];
  scenes: MapScene[];
}

export interface ProjectedProvinceCell {
  province: MapProvince;
  color: string;
  darkBorderColor: string;
  capitalX: number;
  capitalY: number;
  pathD: string;
  centroidX: number;
  centroidY: number;
  isHero: boolean;
}

export interface MapDecorationProp {
  id: string;
  kind: 'mountain' | 'tree';
  x: number;
  y: number;
  scale: number;
}

export interface MapCheckPointResult {
  sceneOrPack: string;
  kind: 'province-capital' | 'pack-mapPoint';
  id: string;
  nameAr: string;
  lat: number;
  lng: number;
  onLand: boolean;
  approximate: boolean;
  duplicateWith?: string[];
  missingNames: string[];
}

export interface MapValidationReport {
  totalChecked: number;
  offLandCount: number;
  duplicateCount: number;
  missingNameCount: number;
  renderMsByScene: Record<string, number>;
  points: MapCheckPointResult[];
}

export const MAP_WORLD_W = 1200;
export const MAP_WORLD_H = 760;

/** Base Mercator projection used for Voronoi computation and world-atlas clipping. */
export function createBaseProjection(): GeoProjection {
  return geoMercator()
    .center([45, 24])
    .scale(260)
    .translate([MAP_WORLD_W / 2, MAP_WORLD_H / 2]);
}

function darkenHex(hex: string, amount = 0.25): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#3b2f24';
  const r = Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * (1 - amount)));
  const g = Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * (1 - amount)));
  const b = Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * (1 - amount)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function computeSceneVoronoiCells(
  scene: MapScene,
  palette: string[],
  projection: GeoProjection
): { cells: ProjectedProvinceCell[]; buildMs: number } {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const safePalette = palette.length > 0 ? palette : ['#c9a66b', '#8fa98a', '#b98a7a', '#7f9bb3'];
  const projectedPts: Array<[number, number]> = [];
  const validProvinces: MapProvince[] = [];

  for (const prov of scene.provinces) {
    const pt = projection([prov.capital.lng, prov.capital.lat]);
    if (pt && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) {
      projectedPts.push([pt[0], pt[1]]);
      validProvinces.push(prov);
    }
  }

  if (projectedPts.length === 0) {
    return { cells: [], buildMs: 0 };
  }

  const delaunay = Delaunay.from(projectedPts);
  const voronoi = delaunay.voronoi([-400, -400, MAP_WORLD_W + 400, MAP_WORLD_H + 400]);

  // Assign distinct muted colors avoiding immediate neighbor clashes where possible
  const colorIndices: number[] = new Array(validProvinces.length).fill(-1);
  for (let i = 0; i < validProvinces.length; i++) {
    const used = new Set<number>();
    for (const nb of delaunay.neighbors(i)) {
      if (colorIndices[nb] >= 0) used.add(colorIndices[nb]);
    }
    let pick = i % safePalette.length;
    for (let c = 0; c < safePalette.length; c++) {
      const candidate = (i + c) % safePalette.length;
      if (!used.has(candidate)) {
        pick = candidate;
        break;
      }
    }
    colorIndices[i] = pick;
  }

  const cells: ProjectedProvinceCell[] = validProvinces.map((prov, idx) => {
    const poly = voronoi.cellPolygon(idx);
    let pathD = '';
    let cx = projectedPts[idx][0];
    let cy = projectedPts[idx][1];
    if (poly && poly.length >= 3) {
      pathD =
        poly
          .map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`)
          .join(' ') + ' Z';
      let sx = 0;
      let sy = 0;
      for (let i = 0; i < poly.length - 1; i++) {
        sx += poly[i][0];
        sy += poly[i][1];
      }
      const n = Math.max(1, poly.length - 1);
      cx = sx / n;
      cy = sy / n;
    }
    const color = safePalette[colorIndices[idx]];
    return {
      province: prov,
      color,
      darkBorderColor: darkenHex(color, 0.42),
      capitalX: projectedPts[idx][0],
      capitalY: projectedPts[idx][1],
      pathD,
      centroidX: cx,
      centroidY: cy,
      isHero: Boolean(
        prov.hero ||
          (prov.storyIds && prov.storyIds.length > 0) ||
          (prov.chapterIds && prov.chapterIds.length >= 2)
      ),
    };
  });

  const buildMs =
    Math.round(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) * 100) /
    100;
  return { cells, buildMs };
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Deterministic hand-drawn mountains & trees scattered lightly away from capitals. */
export function buildSeededMapDecorations(
  scene: MapScene,
  projection: GeoProjection
): MapDecorationProp[] {
  const hash = scene.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0) * 31, 17);
  const rand = seededRandom(hash);
  const capitals = scene.provinces
    .map((p) => projection([p.capital.lng, p.capital.lat]))
    .filter((pt): pt is [number, number] => Boolean(pt));

  const props: MapDecorationProp[] = [];
  for (let i = 0; i < capitals.length; i++) {
    const [cx, cy] = capitals[i];
    for (let k = 0; k < 2; k++) {
      const angle = rand() * Math.PI * 2;
      const dist = 22 + rand() * 34;
      const px = cx + Math.cos(angle) * dist;
      const py = cy + Math.sin(angle) * dist;
      const tooClose = capitals.some(([ox, oy]) => Math.hypot(px - ox, py - oy) < 16);
      if (tooClose) continue;
      props.push({
        id: `${scene.id}-${i}-${k}`,
        kind: k === 0 ? 'mountain' : 'tree',
        x: Math.round(px * 10) / 10,
        y: Math.round(py * 10) / 10,
        scale: 0.72 + rand() * 0.42,
      });
    }
  }
  return props;
}

export function buildLandPathD(landGeoJson: GeoPermissibleObjects, projection: GeoProjection): string {
  const pathGen = geoPath(projection).digits(1);
  return pathGen(landGeoJson) || '';
}

export function isCoordOnLand(
  lat: number,
  lng: number,
  landGeoJson: GeoPermissibleObjects | null
): boolean {
  if (!landGeoJson) return true;
  try {
    return geoContains(landGeoJson, [lng, lat]);
  } catch {
    return true;
  }
}

export function validateMapData(
  scenesFile: MapScenesFile | null,
  packs: StoryPack[],
  landGeoJson: GeoPermissibleObjects | null,
  renderMsByScene: Record<string, number> = {}
): MapValidationReport {
  const rawPoints: MapCheckPointResult[] = [];

  for (const scene of scenesFile?.scenes || []) {
    for (const prov of scene.provinces || []) {
      const missingNames: string[] = [];
      if (!prov.name?.ar?.trim()) missingNames.push('name.ar');
      if (!prov.name?.en?.trim()) missingNames.push('name.en');
      if (!prov.capital?.name?.ar?.trim()) missingNames.push('capital.ar');
      if (!prov.capital?.name?.en?.trim()) missingNames.push('capital.en');

      rawPoints.push({
        sceneOrPack: scene.id,
        kind: 'province-capital',
        id: `${scene.id}:${prov.id}`,
        nameAr: prov.capital?.name?.ar || prov.name?.ar || prov.id,
        lat: prov.capital.lat,
        lng: prov.capital.lng,
        onLand: isCoordOnLand(prov.capital.lat, prov.capital.lng, landGeoJson),
        approximate: Boolean(prov.approximate),
        missingNames,
      });
    }
  }

  for (const pack of packs) {
    const sortedChapters = pack.chapters.slice().sort((a, b) => a.order - b.order);
    for (const ch of sortedChapters) {
      for (const mp of ch.mapPoints || []) {
        const missingNames: string[] = [];
        if (!mp.name?.ar?.trim()) missingNames.push('ar');
        if (!mp.name?.en?.trim()) missingNames.push('en');
        rawPoints.push({
          sceneOrPack: pack.id,
          kind: 'pack-mapPoint',
          id: `${pack.id}:${ch.id}:${mp.lat.toFixed(2)},${mp.lng.toFixed(2)}`,
          nameAr: mp.name?.ar || mp.name?.en || ch.id,
          lat: mp.lat,
          lng: mp.lng,
          onLand: isCoordOnLand(mp.lat, mp.lng, landGeoJson),
          approximate: Boolean(mp.approximate),
          missingNames,
        });
      }
    }
  }

  // Flag duplicate coordinates (rounded to 3 decimal places) within same scene/pack
  const coordBuckets = new Map<string, MapCheckPointResult[]>();
  for (const pt of rawPoints) {
    const key = `${pt.sceneOrPack}|${pt.lat.toFixed(3)},${pt.lng.toFixed(3)}`;
    const bucket = coordBuckets.get(key) ?? [];
    bucket.push(pt);
    coordBuckets.set(key, bucket);
  }
  let duplicateCount = 0;
  for (const bucket of coordBuckets.values()) {
    if (bucket.length > 1) {
      duplicateCount += bucket.length;
      for (const pt of bucket) {
        pt.duplicateWith = bucket.filter((o) => o !== pt).map((o) => o.id);
      }
    }
  }

  const offLandCount = rawPoints.filter((p) => !p.onLand).length;
  const missingNameCount = rawPoints.filter((p) => p.missingNames.length > 0).length;

  return {
    totalChecked: rawPoints.length,
    offLandCount,
    duplicateCount,
    missingNameCount,
    renderMsByScene,
    points: rawPoints,
  };
}
