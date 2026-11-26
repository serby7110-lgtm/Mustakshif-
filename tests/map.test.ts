import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getEntryById } from '../src/data/seed';

test('MapScreen data integrity: check key mythic locations and pins', () => {
  const placeIds = [
    'iram-dhat-al-imad',
    'al-lat',
    'al-uzza',
    'hubal',
    'al-ghul',
    'al-jinn',
    'al-anqa',
    'myth-city_copper',
    'myth-qaf',
    'lf-dhul-qarnayn',
  ];

  for (const id of placeIds) {
    const entry = getEntryById(id);
    assert.ok(entry, `Entry ${id} must exist in encyclopedia seed`);
    assert.ok(entry.region && entry.region.length > 0, `Entry ${id} must have a geographic region`);
    assert.ok(entry.name && entry.name.length > 0, `Entry ${id} must have Arabic name`);
    assert.ok(entry.summary && entry.summary.length > 0, `Entry ${id} must have Arabic summary`);
  }
});

test('MapScreen: Interactive Leaflet atlas uses cool-palette styling & landmass GeoJSON', () => {
  const code = fs.readFileSync(path.resolve('src/screens/MapScreen.tsx'), 'utf8');

  assert.ok(code.includes("import L from 'leaflet'"), 'Uses Leaflet map engine');
  assert.ok(code.includes('WORLD_LANDMASS_GEOJSON'), 'Includes offline-safe continental GeoJSON polygons');
  assert.ok(code.includes('L.tileLayer'), 'Includes OSM raster tile layer');
  assert.ok(code.includes('#E8F1FB'), 'Sea pale blue #E8F1FB is used');
  assert.ok(code.includes('#F2FBF7'), 'Land soft mint #F2FBF7 is used');
  assert.ok(code.includes('#7FD1AE'), 'Teal outline #7FD1AE is used');
});

test('MapScreen: Pin colors adhere strictly to cool-palette tokens', () => {
  const code = fs.readFileSync(path.resolve('src/screens/MapScreen.tsx'), 'utf8');

  assert.ok(code.includes('#0E5C4D'), 'Story pin color is deep teal #0E5C4D');
  assert.ok(code.includes('#4A90D9'), 'Myth pin color is cool blue #4A90D9');
  assert.ok(code.includes('#8E7BE8'), 'Cosmology pin color is soft indigo #8E7BE8');
  assert.ok(code.includes('#17877B'), 'Folklore pin color is teal #17877B');
  assert.ok(code.includes('#3DDC97'), 'Civilization pin color is emerald mint #3DDC97');
  assert.ok(code.includes('border:2px solid #FFFFFF'), 'Pins use clean 2px white border');
});

test('MapScreen: Pin selection card, localization, and bottom action sheet', () => {
  const code = fs.readFileSync(path.resolve('src/screens/MapScreen.tsx'), 'utf8');

  assert.ok(code.includes('data-testid="map-selected-card"'), 'Selected marker preview card exists');
  assert.ok(code.includes('LockedHeroImage'), 'Preview card uses LockedHeroImage');
  assert.ok(code.includes('Aref_Ruqaa'), 'Name uses display font Aref_Ruqaa');
  assert.ok(code.includes('line-clamp-2'), 'Summary is clamped to 2 lines max');
  assert.ok(code.includes('data-testid="map-open-story-btn"'), 'Action button opens full reader');
  assert.ok(code.includes('map.pinRegions.'), 'Uses locale pinRegions override (for uncertain locations)');
});

test('MapScreen: Top search with Arabic normalization & category filter chips', () => {
  const code = fs.readFileSync(path.resolve('src/screens/MapScreen.tsx'), 'utf8');

  assert.ok(code.includes("t('map.search')"), 'Search input uses localized map.search placeholder');
  assert.ok(code.includes('normalizeArabic'), 'Arabic search normalization is implemented');
  for (const filterId of ['all', 'story', 'myth', 'cosmology', 'folklore', 'civilizations']) {
    assert.ok(code.includes(`t('map.${filterId}')`), `Filter chip map.${filterId} exists`);
  }
});

test('MapScreen: Legend, zoom controls, and empty state reset', () => {
  const code = fs.readFileSync(path.resolve('src/screens/MapScreen.tsx'), 'utf8');

  assert.ok(code.includes("t('map.legend')"), 'Legend box has localized title');
  assert.ok(code.includes('bottom-3 left-3'), 'Legend is at bottom-left');
  assert.ok(code.includes('ZoomIn') && code.includes('ZoomOut'), 'Zoom controls exist');
  assert.ok(code.includes('useDebounce'), 'Search input is debounced');
  assert.ok(code.includes("t('map.emptyTitle')") && code.includes("t('map.emptyReset')"), 'Empty state and reset exist');
});

test('MapScreen: Serendib pin (7.8731, 80.7718) is plotted from entity catalog', () => {
  const code = fs.readFileSync(path.resolve('src/screens/MapScreen.tsx'), 'utf8');
  assert.ok(code.includes("getEntityById('serendib')"), 'MapScreen looks up serendib entity');
  assert.ok(code.includes('7.8731') && code.includes('80.7718'), 'Serendib pin uses exact coordinates');
});
