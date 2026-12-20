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
import {
  computeSceneVoronoiCells,
  createBaseProjection,
  isCoordOnLand,
  validateMapData,
  type MapScenesFile,
} from '../src/utils/mapGeometry';
import {
  convertPackBlockToStoryBlock,
  getAllVerseSlots,
  setRuntimeVersesOverrides,
  type StoryPack,
} from '../src/content/storyPackLoader';
import { isRenderableVerseBlock } from '../src/content/storyParser';

const ROOT = process.cwd();

describe('Stylized Map Geometry & Verse Slots', () => {
  it('builds Voronoi provinces and validates map-scenes.json against land-110m.json', () => {
    const scenesFile = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'public/content/map-scenes.json'), 'utf8')
    ) as MapScenesFile;
    const topo = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'public/content/geo/land-110m.json'), 'utf8')
    ) as Topology;
    const landGeo = feature(topo, topo.objects.land as GeometryCollection);
    const kulayb = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'public/content/packs/kulayb-wail.pack.json'), 'utf8')
    ) as StoryPack;

    assert.equal(scenesFile.scenes.length, 2);
    const proj = createBaseProjection();
    const renderMsByScene: Record<string, number> = {};
    for (const sc of scenesFile.scenes) {
      const { cells, buildMs } = computeSceneVoronoiCells(sc, scenesFile.palette, proj);
      assert.equal(cells.length, sc.provinces.length);
      assert.ok(cells.every((c) => c.pathD.startsWith('M') && c.pathD.endsWith('Z')));
      renderMsByScene[sc.id] = buildMs;
    }

    assert.equal(isCoordOnLand(24.7136, 46.6753, landGeo), true);
    assert.equal(isCoordOnLand(0.0, -30.0, landGeo), false);

    const report = validateMapData(scenesFile, [kulayb], landGeo, renderMsByScene);
    assert.equal(report.totalChecked, 17 + 30 + 1);
  });

  it('hides empty/unverified verse slots and renders verified overrides verbatim', () => {
    const kulayb = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'public/content/packs/kulayb-wail.pack.json'), 'utf8')
    ) as StoryPack;

    setRuntimeVersesOverrides({});
    const slots = getAllVerseSlots([kulayb]);
    assert.equal(slots.length, 3);
    assert.ok(slots.every((s) => s.status === 'empty'));

    const emptyBlk = convertPackBlockToStoryBlock({
      type: 'verse',
      id: slots[0].id,
      lines: null,
      verified: false,
    });
    assert.equal(emptyBlk.type, 'verse');
    if (emptyBlk.type === 'verse') {
      assert.equal(isRenderableVerseBlock(emptyBlk), false);
    }

    setRuntimeVersesOverrides({
      [slots[0].id]: {
        lines: [['شَطْرٌ أَوَّلُ', 'شَطْرٌ ثَانٍ']],
        source: 'Test Source',
        verified: true,
      },
    });
    const filledBlk = convertPackBlockToStoryBlock({
      type: 'verse',
      id: slots[0].id,
      lines: null,
      verified: false,
    });
    assert.equal(filledBlk.type, 'verse');
    if (filledBlk.type === 'verse') {
      assert.equal(isRenderableVerseBlock(filledBlk), true);
      assert.deepEqual(filledBlk.lines, ['شَطْرٌ أَوَّلُ | شَطْرٌ ثَانٍ']);
    }
    setRuntimeVersesOverrides({});
  });
});
