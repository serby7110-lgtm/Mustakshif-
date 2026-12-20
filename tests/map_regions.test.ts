/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { FeatureCollection, Geometry } from 'geojson';
import {
  avoidLabelCollisions,
  clampPanOffset,
  computeMapRegionsValidationReport,
  createRegionProjection,
  distributePackPoints,
  getOrderedRegions,
  isPointInBounds,
  type MapRegionsFile,
} from '../src/utils/mapRegions';
import type { StoryPack, StoryPackIndexEntry } from '../src/content/storyPackLoader';

const ROOT = process.cwd();
const PACKS_DIR = path.join(ROOT, 'public/content/packs');

function readJson<T>(filePath: string): T {
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
}

describe('Regional Mini-Map Atlas v2 (map-regions.json)', () => {
  const regionsFile = readJson<MapRegionsFile>(path.join(ROOT, 'public/content/map-regions.json'));
  const index = readJson<StoryPackIndexEntry[]>(path.join(PACKS_DIR, 'index.json'));
  const packs = index.map((e) => readJson<StoryPack>(path.join(PACKS_DIR, e.file)));

  it('orders the four independent regional pages cleanly', () => {
    const ordered = getOrderedRegions(regionsFile);
    assert.deepEqual(
      ordered.map((r) => r.id),
      ['hijaz', 'sham', 'yemen', 'najd-iraq']
    );
  });

  it('distributes story mapPoints into regions and puts distant points in overflow other list', () => {
    const dist = distributePackPoints(regionsFile, packs, 'ar');
    assert.ok(dist.allStoryPoints.length >= 100, 'Expected story mapPoints across all 4 packs');
    assert.ok(dist.pinsByRegion.yemen.length >= 13, 'Expected Yemen curated + story pins');
    assert.ok(dist.overflowPoints.length > 0, 'Expected Ibn Battuta distant points in other sheet');
    const yarubSegs = dist.routeSegmentsByPack['yarub-ibn-qahtan'];
    assert.ok(Array.isArray(yarubSegs) && yarubSegs.length >= 1, 'Expected Ya\'rub route segments');
    assert.equal(yarubSegs.some((s) => s.isRouteStart), true);
  });

  it('validates bounds, land/port checks, duplicates, and missing UI names', () => {
    const topo = readJson<Topology>(path.join(ROOT, 'node_modules/world-atlas/land-50m.json'));
    const landGeo = feature(
      topo,
      topo.objects.land as GeometryCollection
    ) as unknown as FeatureCollection<Geometry>;
    const rep = computeMapRegionsValidationReport(regionsFile, packs, landGeo, {
      hijaz: 0.4,
      sham: 0.3,
      yemen: 0.5,
      'najd-iraq': 0.35,
    });
    assert.equal(rep.totalRegions, 4);
    assert.equal(rep.totalCuratedPlaces, 35);
    assert.equal(rep.insideBoundsCount + rep.outsideBoundsCount, rep.entries.length);
    assert.equal(
      isPointInBounds(21.3891, 39.8579, regionsFile.regions[0].bounds),
      true,
      'Mecca must be inside Hijaz bounds'
    );
  });

  it('clamps pan offset within bounds + 10% and avoids overlapping labels', () => {
    const clamped = clampPanOffset(9999, -9999, 1, 560, 520, 0.1);
    assert.equal(clamped.tx, 56);
    assert.equal(clamped.ty, -52);

    const visible = avoidLabelCollisions([
      { id: 'high', x: 100, y: 100, width: 60, height: 20, priority: 100 },
      { id: 'low-overlap', x: 110, y: 105, width: 60, height: 20, priority: 10 },
      { id: 'far', x: 250, y: 200, width: 60, height: 20, priority: 5 },
    ]);
    assert.equal(visible.has('high'), true);
    assert.equal(visible.has('low-overlap'), false);
    assert.equal(visible.has('far'), true);
  });

  it('fits projection tightly to each regional bounding box (never world map)', () => {
    const hijaz = regionsFile.regions.find((r) => r.id === 'hijaz')!;
    const projH = createRegionProjection(hijaz.bounds, 560, 520, 24);
    const mecca = projH([39.8579, 21.3891])!;
    const dumat = projH([39.87, 29.81])!;
    assert.ok(
      Math.abs(mecca[1] - dumat[1]) > 260,
      `Expected Hijaz span > 260px, got ${Math.abs(mecca[1] - dumat[1]).toFixed(1)}px`
    );

    const yemen = regionsFile.regions.find((r) => r.id === 'yemen')!;
    const projY = createRegionProjection(yemen.bounds, 560, 520, 24);
    const mandab = projY([43.3333, 12.6667])!;
    const dhofar = projY([54.0924, 17.0151])!;
    assert.ok(
      Math.abs(dhofar[0] - mandab[0]) > 280,
      `Expected Yemen span > 280px, got ${Math.abs(dhofar[0] - mandab[0]).toFixed(1)}px`
    );
  });
});
