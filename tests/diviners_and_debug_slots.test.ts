import test from 'node:test';
import assert from 'node:assert/strict';

import { validateEntitiesAndContent } from '../src/content/entityValidation';
import { addEntity, removeEntity } from '../src/content/entities';
import { ENTITIES, getEntityById } from '../src/content/entityCatalog';
import idRedirectsJson from '../src/content/id-redirects.json';
import { getEntriesByCategory, getEntryById } from '../src/data/seed';
import { storage } from '../src/data/storage';
import { searchEntries } from '../src/utils/arabicSearch';
import { ContentRepo } from '../src/data/contentRepo';
import { buildArticleTtsPlan } from '../src/utils/geminiTtsUtils';
import {
  categorizeErrorLogsIntoSlots,
  clearErrorLogs,
  ERROR_LOG_RESET_VERSION_KEY,
  ERROR_LOG_STORAGE_KEY,
  ErrorLogEntry,
  getErrorLogs,
  initErrorLogger,
  recordError,
  resetLegacyErrorLogsIfNeeded,
  teardownErrorLoggerForTests,
} from '../src/logger';

function installMockWindow() {
  const store = new Map<string, string>();
  const listeners = new Map<string, Array<(event: Event) => void>>();

  const mockStorage = {
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
    removeItem(key: string) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    get length() {
      return store.size;
    },
  };

  const mockWindow = {
    localStorage: mockStorage,
    innerWidth: 390,
    innerHeight: 844,
    addEventListener(type: string, handler: (event: Event) => void) {
      const list = listeners.get(type) ?? [];
      list.push(handler);
      listeners.set(type, list);
    },
    removeEventListener(type: string, handler: (event: Event) => void) {
      const list = listeners.get(type) ?? [];
      listeners.set(
        type,
        list.filter((fn) => fn !== handler)
      );
    },
    dispatchEvent(event: Event) {
      const list = listeners.get(event.type) ?? [];
      for (const fn of list) {
        fn(event);
      }
      return true;
    },
  };

  (globalThis as Record<string, unknown>).window = mockWindow;
  return { store };
}

test('Validation passes cleanly, seers category has 12 entries with 3 prophecy claimants, Dihya is completely purged without redirect, and 4 diviners have artwork', () => {
  const report = validateEntitiesAndContent();
  assert.equal(report.hasErrors, false);
  assert.equal(report.summary.missingTranslationKeysCount, 0);
  assert.equal(report.summary.unreplacedKeysCount, 0);

  const seers = getEntriesByCategory('seers');
  assert.equal(seers.length, 12);
  assert.equal(getEntityById('dihya-al-kahina'), undefined);
  assert.equal(getEntryById('dihya-al-kahina'), undefined);
  assert.equal(getEntryById('myth-dihya-al-kahina'), undefined);
  assert.equal('dihya-al-kahina' in (idRedirectsJson as Record<string, string>), false);
  assert.equal('myth-dihya-al-kahina' in (idRedirectsJson as Record<string, string>), false);
  assert.equal(searchEntries(seers, 'ديهيا').length, 0);

  const missingFullIds = new Set(report.missingFullImageFiles.map((item) => item.id));
  for (const id of [
    'tarifa-the-seeress',
    'khanafir-al-himyari',
    'al-afa-al-jurhumi',
    'arraf-al-yamama',
    'arraf-najd',
    'sawad-ibn-qarib',
    'sajah-bint-al-harith',
    'fatima-bint-murr',
    'musaylima-ibn-habib',
    'tulayha-ibn-khuwaylid',
    'al-aswad-al-ansi',
  ]) {
    const entity = getEntityById(id);
    assert.ok(entity);
    assert.equal(entity.image, `/images/entities/${id}.webp`);
    assert.equal(missingFullIds.has(id), false, `${id} must have a /full/ WebP image hash registered`);
  }

  const claimants = seers.filter((entry) => entry.subGroup === 'claimants-of-prophecy');
  assert.deepEqual(
    claimants.map((c) => c.id).sort(),
    ['myth-al-aswad-al-ansi', 'myth-musaylima-ibn-habib', 'myth-tulayha-ibn-khuwaylid']
  );

  // removeEntity strips matching entity and cleans stale related refs
  const sampleEntities = [
    { ...ENTITIES[0], id: 'target-to-remove', related: [] },
    { ...ENTITIES[1], id: 'ref-holder', related: ['target-to-remove', ENTITIES[0].id] },
  ];
  const removal = removeEntity('target-to-remove', { existingEntities: sampleEntities });
  assert.equal(removal.removed?.id, 'target-to-remove');
  assert.equal(removal.cleanedRelatedRefs, 1);
  assert.equal(removal.entities.length, 1);
  assert.deepEqual(removal.entities[0].related, [ENTITIES[0].id]);

  // Storage filters deleted IDs from bookmarks/history/progress
  storage.setBookmarks(['dihya-al-kahina', 'myth-dihya-al-kahina', 'myth-anqa']);
  assert.deepEqual(storage.getBookmarks(), ['myth-anqa']);

  assert.throws(
    () =>
      addEntity(
        {
          id: 'tarifa-the-seeress',
          type: 'hero',
          name: { ar: 'طريفة الكاهنة', en: 'Tarifa the Seeress', id: 'Tarifa', th: 'ฏอรีฟะฮ์' },
          aliases: { ar: [], en: [], id: [], th: [] },
          cultures: ['arabian'],
          image: '',
          related: [],
        },
        { existingEntities: ENTITIES }
      ),
    /duplicate entity id/
  );
});

test('Sawad ibn Qarib (RA) enforces dignified rules, note about unverified verses, and no verse blocks', () => {
  const sawad = getEntryById('sawad-ibn-qarib');
  assert.ok(sawad);
  assert.ok(sawad.name.includes('رضي الله عنه'));
  assert.equal(sawad.reliability, 'reported-in-sources');
  assert.equal(sawad.heroImage, '/images/entities/sawad-ibn-qarib.webp');
  assert.ok(sawad.blocks && sawad.blocks.length > 0);
  assert.ok(
    sawad.blocks.some(
      (b) => b.type === 'note' && typeof b.text === 'string' && b.text.includes('الأبيات تُنقل من كتب الصحابة')
    )
  );
  assert.equal(sawad.blocks.some((b) => b.type === 'verse'), false);
});

test('Sajah bint al-Harith and claimants-of-prophecy subgroup maintain neutral tone, notes, and zero quran blocks', () => {
  const sajah = getEntryById('sajah-bint-al-harith');
  assert.ok(sajah);
  assert.equal(sajah.reliability, 'historical');
  assert.ok(sajah.blocks?.some((b) => b.type === 'note'));
  assert.equal(sajah.blocks?.some((b) => (b as { type: string }).type === 'quran'), false);

  for (const id of ['musaylima-ibn-habib', 'tulayha-ibn-khuwaylid', 'al-aswad-al-ansi']) {
    const entry = getEntryById(id);
    assert.ok(entry);
    assert.equal(entry.subGroup, 'claimants-of-prophecy');
    assert.equal(entry.reliability, 'historical');
    assert.ok(entry.blocks?.some((b) => b.type === 'note'));
    assert.equal(entry.blocks?.some((b) => (b as { type: string }).type === 'quran'), false);
  }
});

test('Search indexes note blocks inside structured blocks and ContentRepo.search finds matches', () => {
  const arabicMatches = searchEntries(getEntriesByCategory('seers'), 'رباح بن عجلة');
  assert.ok(arabicMatches.some((r) => r.entry.id === 'myth-arraf-al-yamama'));

  const sawadNoteSearch = searchEntries(getEntriesByCategory('seers'), 'الأبيات تُنقل');
  assert.ok(sawadNoteSearch.some((r) => r.entry.id === 'myth-sawad-ibn-qarib'));

  const repoResults = ContentRepo.search('الأبيات تُنقل');
  assert.ok(repoResults.some((item) => item.id === 'myth-sawad-ibn-qarib'));
});

test('buildArticleTtsPlan handles note and verse blocks accurately', () => {
  const sawad = getEntryById('sawad-ibn-qarib');
  assert.ok(sawad);
  const plan = buildArticleTtsPlan({
    paragraphs: sawad.body,
    blocks: sawad.blocks,
  });
  assert.ok(plan.chunks.some((c) => c.containsNote));
  assert.ok(plan.chunks.some((c) => c.blockIndices.length > 0));
});

test('categorizeErrorLogsIntoSlots and one-time legacy error log reset work cleanly', () => {
  const { store } = installMockWindow();
  clearErrorLogs();
  teardownErrorLoggerForTests();

  const sampleLogs: ErrorLogEntry[] = [
    {
      id: '1',
      message: 'Window crash',
      file: 'a.ts',
      line: 10,
      timestamp: '2026-12-06T00:00:00.000Z',
      firstTimestamp: '2026-12-06T00:00:00.000Z',
      lastTimestamp: '2026-12-06T00:00:00.000Z',
      count: 1,
      appVersion: 'v1',
      lang: 'ar',
      screenSize: '390x844',
      source: 'window.error',
    },
    {
      id: '2',
      message: 'Rejected promise',
      file: 'b.ts',
      line: 20,
      timestamp: '2026-12-06T00:00:00.000Z',
      firstTimestamp: '2026-12-06T00:00:00.000Z',
      lastTimestamp: '2026-12-06T00:00:00.000Z',
      count: 1,
      appVersion: 'v1',
      lang: 'ar',
      screenSize: '390x844',
      source: 'unhandledrejection',
    },
    {
      id: '3',
      message: 'Boundary error',
      file: 'c.ts',
      line: 30,
      timestamp: '2026-12-06T00:00:00.000Z',
      firstTimestamp: '2026-12-06T00:00:00.000Z',
      lastTimestamp: '2026-12-06T00:00:00.000Z',
      count: 1,
      appVersion: 'v1',
      lang: 'ar',
      screenSize: '390x844',
      source: 'errorBoundary',
    },
  ];

  const slots = categorizeErrorLogsIntoSlots(sampleLogs);
  assert.equal(slots['window.error'].length, 1);
  assert.equal(slots.unhandledrejection.length, 1);
  assert.equal(slots.errorBoundary.length, 1);
  assert.equal(slots.manual.length, 0);

  // Seed legacy old mistakes without reset marker
  store.set(ERROR_LOG_STORAGE_KEY, JSON.stringify(sampleLogs));
  assert.equal(getErrorLogs().length, 3);

  // initErrorLogger() wipes legacy logs once and sets marker
  initErrorLogger();
  assert.equal(getErrorLogs().length, 0);
  assert.equal(store.get(ERROR_LOG_RESET_VERSION_KEY), '1');

  // Subsequent new errors are kept across reset checks
  recordError({ message: 'Fresh runtime issue', file: 'd.ts', line: 5, source: 'manual' });
  assert.equal(resetLegacyErrorLogsIfNeeded(), false);
  assert.equal(getErrorLogs().length, 1);

  teardownErrorLoggerForTests();
  clearErrorLogs();
});
