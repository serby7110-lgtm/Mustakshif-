/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Generic Story Pack Loader (packVersion 1)
 * Loads external story packs from /content/packs/<file> lazily with
 * in-memory + IndexedDB caching, runtime entity merging, pronunciation merging,
 * Quran ref placeholder handling, map points/routes, and /debug validation stats.
 *
 * Never inlines story text into TypeScript source.
 */

import type { AppLang } from '../i18n';
import type {
  StoryBlock,
  StoryChapterDescriptor,
  StoryChapterIllustration,
  StoryChapterPartDescriptor,
  StoryMeta,
} from './storyParser';
import type { ResolvedModularStory, ResolvedStoryChapter, ResolvedStoryChapterPart } from './storyLoader';
import { mergeRuntimePronunciationDict } from '../utils/ttsUtils';
import {
  registerPackEntities,
  registerPackStoryEntityIds,
  type PackEntityMergeReport,
  type StoryPackEntity,
} from './entityCatalog';

export interface StoryPackIndexEntry {
  id: string;
  file: string;
  format?: 'muk-pack-v2' | string;
  title: Record<AppLang, string>;
  type?: 'story' | 'myth' | 'cosmology' | 'folklore';
  culture?: string;
  region?: string;
  period?: string;
  tags?: string[];
  partsModel?: 'single' | 'emotional+sira' | 'flow' | string;
  chapters: number;
  words: number;
  blocks?: number;
  isPremium?: boolean;
  origin?: { lat: number; lng: number };
  translations?: Array<{ lang: AppLang; file: string }>;
}

export interface StoryPackMapPoint {
  name: { ar: string; en?: string; id?: string; th?: string };
  lat: number;
  lng: number;
  approximate?: boolean;
}

export type StoryPackBlock =
  | { type: 'p'; text: string }
  | { type: 'break' }
  | { type: 'note'; text: string; persistent?: boolean }
  | { type: 'wisdom'; text: string; label?: string }
  | { type: 'quran'; ref?: string; text?: string | null; textFromSource?: boolean; lines?: string[]; source?: string }
  | {
      type: 'verse';
      id?: string;
      lines: string[] | string[][] | null;
      originalLines?: string[];
      attribution?: { ar: string; en?: string; id?: string; th?: string };
      sourceHint?: { ar: string; en?: string; id?: string; th?: string };
      summary?: { ar: string; en?: string; id?: string; th?: string };
      source?: string;
      verified?: boolean;
      textFromSource?: boolean;
    };

export interface StoryPackPart {
  id: string;
  type: 'reports' | 'literary' | 'context';
  title: Record<AppLang, string> | string;
  disclaimerAuto?: boolean;
  blocks: StoryPackBlock[];
}

export interface StoryPackBookEntry {
  n: number;
  title: { ar: string; en?: string; id?: string; th?: string };
  file: string;
}

export interface StoryPackBookContent {
  book: number;
  bookTitle?: { ar: string; en?: string; id?: string; th?: string };
  chapters: Array<{
    id: string;
    order: number;
    title: Record<AppLang, string> | { ar: string; en?: string; id?: string; th?: string };
    parts: StoryPackPart[];
  }>;
}

export interface StoryPackDisplayConfig {
  mode?: 'flow' | 'standard';
  partRibbons?: boolean;
  pinnedEntity?: string;
  heroPortrait?: string;
  showHeroInLibrary?: boolean;
  showHeroInReader?: boolean;
}

export interface StoryPackChapter {
  id: string;
  order: number;
  book?: number;
  status?: 'written' | 'pending';
  contentFile?: string;
  words?: number;
  partWords?: Record<string, number>;
  placeImageIds?: string[];
  free: boolean;
  title: Record<AppLang, string> | { ar: string; en?: string; id?: string; th?: string };
  entityIds?: string[];
  optionalEntityIds?: string[];
  mapPoints?: StoryPackMapPoint[];
  parts?: StoryPackPart[];
  stats?: { words: number; blocks: number };
}

export interface StoryPackImagePrompt {
  target?: string;
  file?: string;
  id?: string;
  chapter?: string;
  kind?: string;
  name?: { ar: string; en?: string };
  title?: string;
  prompt: string;
}

export interface StoryPackVerifyItem {
  chapter: string;
  claim: string;
}

export interface StoryPack {
  packVersion?: number;
  format?: string;
  id: string;
  type: 'story' | 'myth' | 'cosmology' | 'folklore';
  culture: string;
  region?: string | { ar?: string; en?: string };
  period?: string | { ar?: string; en?: string };
  title: Record<AppLang, string> | { ar: string; en?: string; id?: string; th?: string };
  tags?: { ar?: string[]; en?: string[]; id?: string[]; th?: string[] } | string[];
  sources?: string[] | string;
  banner?: Partial<Record<AppLang, string>>;
  display?: StoryPackDisplayConfig;
  books?: StoryPackBookEntry[];
  partsModel?: 'single' | 'emotional+sira' | 'flow' | string;
  artStyleLine?: string;
  chapters: StoryPackChapter[];
  entities?: StoryPackEntity[];
  imagePrompts?: StoryPackImagePrompt[];
  pronunciation?: Partial<Record<AppLang, Record<string, string>>>;
  verify?: StoryPackVerifyItem[];
  stats: {
    chapters?: number;
    chaptersWritten?: number;
    chaptersPending?: string[];
    words: number;
    blocks?: number;
    wordsByType?: Record<string, number>;
    imagePrompts?: number;
  };
}

export interface StoryPackQuranCheck {
  chapterId: string;
  ref: string;
  hasText: boolean;
  filledFromSource: boolean;
}

export interface StoryPackValidationReport {
  id: string;
  format: string;
  title: string;
  expected: { chapters: number; words: number; blocks: number };
  loaded: { chapters: number; words: number; blocks: number };
  hasMismatch: boolean;
  mapPointsCount: number;
  quranBlocks: StoryPackQuranCheck[];
  entityMerge: PackEntityMergeReport;
  verifyByChapter: Array<{ chapter: string; claims: string[] }>;
}

export interface PackV2CheckReport {
  id: string;
  title: string;
  manifestValid: boolean;
  booksExpected: number;
  booksPresent: number;
  missingBooks: string[];
  chaptersDeclared: number;
  chaptersLoaded: number;
  chaptersPending: number;
  wordsDeclared: number;
  wordsLoaded: number;
  wordsByTypeDeclared: Record<string, number>;
  wordsByTypeLoaded: Record<string, number>;
  wordsMatch: boolean;
  entitiesDeclared: number;
  duplicateEntityIds: Array<{ id: string; firstName: string; secondName: string }>;
  resolvedEntityIds: number;
  unresolvedEntityIds: string[];
  imagePromptsDeclared: number;
  uploadedImageCount: number;
  missingImageCount: number;
  inlineQuranMarkers: Array<{ chapterId: string; ref: string }>;
  quranVerseTextFound: boolean;
  prophetFaceCount: number;
}

export interface PackRouteData {
  packId: string;
  title: Record<AppLang, string>;
  heroPortrait?: string;
  points: Array<{
    chapterId: string;
    chapterOrder: number;
    chapterTitle: string;
    name: { ar: string; en?: string; id?: string; th?: string };
    lat: number;
    lng: number;
    approximate: boolean;
  }>;
}

export const PACK_LITERARY_BANNER_AR =
  'هذا الجزء تخيّل أدبي مبني على إشارات في الأخبار، وليس نقلاً تاريخياً.';
export const PACK_CONTEXT_BANNER_AR =
  'خلفية تاريخية عامة تساعد القارئ على فهم زمن الحكاية وأمكنتها.';
export const PACK_QURAN_MISSING_TEXT_NOTE_AR = 'يُضاف نص الآية من مصحف موثوق';

const PACKS_INDEX_URL = '/content/packs/index.json';
const PACKS_BASE_URL = '/content/packs/';
const IDB_NAME = 'mustakshif_story_packs_v2';
const IDB_STORE = 'packs';
const IDB_BOOK_STORE = 'pack_books';
const IDB_VERSION = 2;

const BUILTIN_PACK_IDS = new Set<string>([
  'ibn-battuta-rihla',
  'kulayb-wail',
  'tubba-al-yamani',
  'yarub-ibn-qahtan',
]);

export function isPackV2(pack: Partial<StoryPack> | null | undefined): boolean {
  return Boolean(pack && pack.format === 'muk-pack-v2');
}

function resolveLocalizedString(
  val: string | { ar?: string; en?: string; id?: string; th?: string } | undefined,
  lang: AppLang,
  fallback = ''
): string {
  if (!val) return fallback;
  if (typeof val === 'string') return val;
  return val[lang] || val.ar || val.en || val.id || val.th || fallback;
}

function resolveTitleRecord(
  val: string | { ar?: string; en?: string; id?: string; th?: string } | undefined,
  fallback: string
): Record<AppLang, string> {
  if (typeof val === 'string') {
    const clean = val.trim() || fallback;
    return { ar: clean, en: clean, id: clean, th: clean };
  }
  const ar = val?.ar?.trim() || fallback;
  return {
    ar,
    en: val?.en?.trim() || ar,
    id: val?.id?.trim() || val?.en?.trim() || ar,
    th: val?.th?.trim() || val?.en?.trim() || ar,
  };
}

function extractPackTagsAr(tags: StoryPack['tags']): string[] {
  if (!tags) return [];
  if (Array.isArray(tags)) return tags.map((t) => String(t).replace(/^#/, ''));
  return (tags.ar || []).map((t) => String(t).replace(/^#/, ''));
}

function extractRegionText(val: StoryPack['region']): string | undefined {
  if (!val) return undefined;
  if (typeof val === 'string') return val;
  return val.ar || val.en;
}

// Existing legacy webp illustrations for kulayb-wail so replacing the text preserves its art.
const LEGACY_PACK_ILLUSTRATIONS: Record<string, Record<string, StoryChapterIllustration[]>> = {
  'kulayb-wail': {
    'kulayb-1': [
      {
        src: '/images/stories/kulayb-wail-ch1.webp',
        aspect: '16:9',
        afterBlock: -1,
        caption: { ar: 'سيّد معدّ في حماه بنجد عند الفجر' },
      },
      {
        src: '/images/stories/kulayb-wail-well.webp',
        aspect: '16:9',
        afterBlock: 2,
        partId: 'emotional',
        caption: { ar: 'كليب وجليلة عند البئر عند المغيب' },
      },
      {
        src: '/images/stories/kulayb-wail-hajras.webp',
        aspect: '16:9',
        afterBlock: 8,
        partId: 'emotional',
        caption: { ar: 'تسمية هجرس على باب الخيمة ليلاً' },
      },
    ],
    'kulayb-2': [
      {
        src: '/images/stories/kulayb-wail-ch2.webp',
        aspect: '16:9',
        afterBlock: -1,
        caption: { ar: 'عودة ناقة سراب جريحةً إلى خيمة البسوس عند الغسق' },
      },
      {
        src: '/images/stories/kulayb-wail-noblest.webp',
        aspect: '16:9',
        afterBlock: 3,
        partId: 'emotional',
        caption: { ar: 'من أعزّ العرب؟ — جلسة صمت حول النار' },
      },
    ],
    'kulayb-3': [
      {
        src: '/images/stories/kulayb-wail-ch3.webp',
        aspect: '16:9',
        afterBlock: -1,
        caption: { ar: 'رمح جسّاس على طرف الحمى عند المغيب' },
      },
      {
        src: '/images/stories/kulayb-wail-jalila-jassas.webp',
        aspect: '16:9',
        afterBlock: 2,
        partId: 'emotional',
        caption: { ar: 'جليلة وأخوها جسّاس في الليل داخل الخيمة' },
      },
    ],
    'kulayb-muhalhil': [
      {
        src: '/images/stories/kulayb-wail-muhalhil-before.webp',
        aspect: '16:9',
        afterBlock: -1,
        caption: { ar: 'مهلهل قبل الحرب — الفتى الشاعر ذو الشعر الطويل' },
      },
      {
        src: '/images/stories/kulayb-wail-muhalhil-after.webp',
        aspect: '16:9',
        afterBlock: 7,
        partId: 'emotional',
        caption: { ar: 'مهلهل بعد مقتل كليب — وقفة صمت عند القبر' },
      },
    ],
    'kulayb-4': [
      {
        src: '/images/stories/kulayb-wail-ch4.webp',
        aspect: '16:9',
        afterBlock: -1,
        caption: { ar: 'الحارث بن عُباد يعتزل القتال: لا ناقة لي فيها ولا جمل' },
      },
    ],
    'kulayb-5': [
      {
        src: '/images/stories/kulayb-wail-ch5.webp',
        aspect: '16:9',
        afterBlock: -1,
        caption: { ar: 'شسع نعل كليب واندلاع الغضب عند الغروب' },
      },
      {
        src: '/images/stories/kulayb-wail-jalila-grave.webp',
        aspect: '16:9',
        afterBlock: 2,
        partId: 'emotional',
        caption: { ar: 'جليلة عند قبر كليب عند الفجر' },
      },
    ],
  },
};

export interface VerseOverrideEntry {
  lines: string[][];
  source: string;
  verified: boolean;
}

export interface PackVerseSlotStatus {
  id: string;
  packId: string;
  storyTitle: string;
  chapterId: string;
  chapterTitle: string;
  partId: string;
  attributionAr: string;
  sourceHintAr: string;
  summaryAr: string;
  status: 'empty' | 'filled-unverified' | 'verified';
  lines: string[][];
  source: string;
  verified: boolean;
}

const VERSES_OVERRIDE_URL = '/content/verses.json';
let packIndexCache: StoryPackIndexEntry[] | null = null;
const packMemoryCache = new Map<string, StoryPack>();
const packBookMemoryCache = new Map<string, StoryPackBookContent>();
const packBookInflight = new Map<string, Promise<StoryPackBookContent | null>>();
const packEntityMergeReports = new Map<string, PackEntityMergeReport>();
const packPronunciationApplied = new Set<string>();
const packTranslationsCache = new Map<string, Record<string, {
  story?: { title?: string; banner?: string };
  chapters?: Record<string, { title?: string; parts?: Record<string, { title?: string; blocks?: Array<string | null> }> }>;
  entities?: Record<string, { name?: string; summary?: string }>;
}>>();
let versesOverrideCache: Record<string, VerseOverrideEntry> | null = null;
let versesOverrideLoaded = false;

export async function loadVersesOverrides(): Promise<Record<string, VerseOverrideEntry>> {
  if (versesOverrideLoaded && versesOverrideCache) return versesOverrideCache;
  versesOverrideLoaded = true;
  try {
    const resp = await fetch(VERSES_OVERRIDE_URL);
    const contentType = resp.headers.get('content-type') || '';
    if (resp.ok && contentType.includes('json')) {
      const data = (await resp.json()) as Record<string, VerseOverrideEntry>;
      if (data && typeof data === 'object') {
        versesOverrideCache = data;
        return data;
      }
    }
  } catch {
    // Optional file — missing verses.json simply leaves slots empty
  }
  versesOverrideCache = {};
  return versesOverrideCache;
}

export function setRuntimeVersesOverrides(overrides: Record<string, VerseOverrideEntry>): void {
  versesOverrideCache = overrides;
  versesOverrideLoaded = true;
}

export function normalizeVerseLinePairs(lines: string[] | string[][] | null | undefined): string[][] {
  if (!Array.isArray(lines)) return [];
  const pairs: string[][] = [];
  for (const row of lines) {
    if (Array.isArray(row)) {
      const a = typeof row[0] === 'string' ? row[0] : '';
      const b = typeof row[1] === 'string' ? row[1] : '';
      if (a.trim() || b.trim()) pairs.push([a, b]);
    } else if (typeof row === 'string' && row.trim()) {
      const parts = row.split('|');
      if (parts.length >= 2) {
        pairs.push([parts[0], parts.slice(1).join('|')]);
      } else {
        pairs.push([row, '']);
      }
    }
  }
  return pairs;
}

function versePairsToStrings(pairs: string[][]): string[] {
  return pairs
    .map(([a, b]) => (b && b.trim() ? `${a} | ${b}` : a))
    .filter((line) => line.trim().length > 0);
}

export function getAllVerseSlots(
  packs: StoryPack[],
  overrides?: Record<string, VerseOverrideEntry>
): PackVerseSlotStatus[] {
  const effectiveOverrides = overrides ?? versesOverrideCache ?? {};
  const slots: PackVerseSlotStatus[] = [];

  for (const pack of packs) {
    const sortedChapters = pack.chapters.slice().sort((a, b) => a.order - b.order);
    for (const ch of sortedChapters) {
      for (const part of ch.parts || []) {
        for (const b of part.blocks || []) {
          if (b.type !== 'verse' || !b.id) continue;
          const ov = effectiveOverrides[b.id];
          const pairs = ov ? normalizeVerseLinePairs(ov.lines) : normalizeVerseLinePairs(b.lines);
          const verified = ov ? ov.verified === true : b.verified === true;
          const source = ov ? ov.source || '' : b.source || '';
          const status: PackVerseSlotStatus['status'] =
            pairs.length === 0 ? 'empty' : verified ? 'verified' : 'filled-unverified';
          slots.push({
            id: b.id,
            packId: pack.id,
            storyTitle: pack.title?.ar || pack.title?.en || pack.id,
            chapterId: ch.id,
            chapterTitle: ch.title?.ar || ch.title?.en || ch.id,
            partId: part.id,
            attributionAr: b.attribution?.ar || '',
            sourceHintAr: b.sourceHint?.ar || '',
            summaryAr: b.summary?.ar || '',
            status,
            lines: pairs,
            source,
            verified,
          });
        }
      }
    }
  }

  return slots;
}

export function isPackStoryId(id?: string | null): boolean {
  if (!id) return false;
  if (BUILTIN_PACK_IDS.has(id)) return true;
  if (packMemoryCache.has(id)) return true;
  if (packIndexCache?.some((entry) => entry.id === id)) return true;
  return false;
}

export function getCachedPackIndex(): StoryPackIndexEntry[] {
  return packIndexCache ?? [];
}

function buildCacheKey(entry: Pick<StoryPackIndexEntry, 'id' | 'chapters' | 'words' | 'blocks'>): string {
  return `${entry.id}:${entry.chapters}:${entry.words}:${entry.blocks ?? 0}`;
}

function openPackDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        } else if (req.transaction) {
          req.transaction.objectStore(IDB_STORE).clear();
        }
        if (!db.objectStoreNames.contains(IDB_BOOK_STORE)) {
          db.createObjectStore(IDB_BOOK_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readPackFromIdb(cacheKey: string): Promise<StoryPack | null> {
  const db = await openPackDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(cacheKey);
      req.onsuccess = () => {
        const val = req.result as StoryPack | undefined;
        resolve(val && (val.packVersion === 1 || val.format === 'muk-pack-v2') ? val : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writePackToIdb(cacheKey: string, pack: StoryPack): Promise<void> {
  const db = await openPackDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(pack, cacheKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function readBookFromIdb(fileName: string): Promise<StoryPackBookContent | null> {
  const db = await openPackDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_BOOK_STORE, 'readonly');
      const req = tx.objectStore(IDB_BOOK_STORE).get(fileName);
      req.onsuccess = () => {
        const val = req.result as StoryPackBookContent | undefined;
        resolve(val && Array.isArray(val.chapters) ? val : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeBookToIdb(fileName: string, content: StoryPackBookContent): Promise<void> {
  const db = await openPackDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_BOOK_STORE, 'readwrite');
      tx.objectStore(IDB_BOOK_STORE).put(content, fileName);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadPackBookFile(fileName: string): Promise<StoryPackBookContent | null> {
  const cleanFile = (fileName || '').trim();
  if (!cleanFile) return null;
  const mem = packBookMemoryCache.get(cleanFile);
  if (mem) return mem;

  const existingPromise = packBookInflight.get(cleanFile);
  if (existingPromise) return existingPromise;

  const promise = (async () => {
    try {
      const cached = await readBookFromIdb(cleanFile);
      if (cached) {
        packBookMemoryCache.set(cleanFile, cached);
        return cached;
      }
      const url = cleanFile.startsWith('/') ? cleanFile : `${PACKS_BASE_URL}${cleanFile}`;
      const resp = await fetch(url);
      if (!resp.ok) return null;
      const data = (await resp.json()) as StoryPackBookContent;
      if (!data || !Array.isArray(data.chapters)) return null;
      packBookMemoryCache.set(cleanFile, data);
      void writeBookToIdb(cleanFile, data);
      return data;
    } catch (err) {
      console.warn(`[storyPackLoader] Failed to load book file "${cleanFile}":`, err);
      return null;
    } finally {
      packBookInflight.delete(cleanFile);
    }
  })();

  packBookInflight.set(cleanFile, promise);
  return promise;
}

export function getCachedPackBookFile(fileName?: string): StoryPackBookContent | undefined {
  if (!fileName) return undefined;
  return packBookMemoryCache.get(fileName.trim());
}

/** Lazily fetch parts for a specific v2 chapter by loading ONLY its contentFile. */
export async function loadPackV2ChapterParts(
  pack: StoryPack,
  chapterId: string,
  lang: AppLang = 'ar'
): Promise<ResolvedStoryChapterPart[] | null> {
  const chIndex = pack.chapters.find((c) => c.id === chapterId);
  if (!chIndex || chIndex.status === 'pending' || !chIndex.contentFile) return null;
  const book = await loadPackBookFile(chIndex.contentFile);
  if (!book) return null;
  const chContent = book.chapters.find((c) => c.id === chapterId);
  if (!chContent || !Array.isArray(chContent.parts)) return null;
  return chContent.parts.map((part) => {
    const partLabel = resolveLocalizedString(part.title, lang, part.id);
    const content = (part.blocks || []).map((blk) => convertPackBlockToStoryBlock(blk));
    const isArabicFallback = lang !== 'ar';
    return {
      id: part.id,
      type: part.type,
      label: partLabel,
      content,
      textDirection: 'rtl',
      isArabicFallback,
      isMissingContent: content.length === 0,
      disclaimerAuto: Boolean(part.disclaimerAuto || part.type === 'literary'),
    };
  });
}

export function countPackStats(pack: StoryPack): {
  chapters: number;
  words: number;
  blocks: number;
  mapPoints: number;
  quranBlocks: StoryPackQuranCheck[];
} {
  let words = 0;
  let blocks = 0;
  let mapPoints = 0;
  const quranBlocks: StoryPackQuranCheck[] = [];

  for (const ch of pack.chapters || []) {
    mapPoints += (ch.mapPoints || []).length;
    const bookData = ch.contentFile ? packBookMemoryCache.get(ch.contentFile) : undefined;
    const chParts = ch.parts && ch.parts.length > 0
      ? ch.parts
      : bookData?.chapters.find((c) => c.id === ch.id)?.parts ?? [];
    for (const part of chParts) {
      const partBlocks = part.blocks || [];
      blocks += partBlocks.length;
      for (const b of partBlocks) {
        if (b.type === 'quran') {
          const textStr =
            typeof b.text === 'string' && b.text.trim().length > 0
              ? b.text.trim()
              : Array.isArray(b.lines)
              ? b.lines.join(' ').trim()
              : '';
          quranBlocks.push({
            chapterId: ch.id,
            ref: b.ref || b.source || '',
            hasText: textStr.length > 0,
            filledFromSource: false,
          });
        }
        if ('text' in b && typeof b.text === 'string' && b.text.trim().length > 0) {
          words += b.text.trim().split(/\s+/).filter(Boolean).length;
        }
      }
    }
    if (chParts.length === 0 && typeof ch.words === 'number') {
      words += ch.words;
    }
  }

  return {
    chapters: (pack.chapters || []).length,
    words,
    blocks,
    mapPoints,
    quranBlocks,
  };
}

export function buildPackValidationReport(
  pack: StoryPack,
  entityMerge: PackEntityMergeReport
): StoryPackValidationReport {
  const counted = countPackStats(pack);
  const expectedChapters =
    pack.stats?.chapters ??
    ((pack.stats?.chaptersWritten ?? 0) + (pack.stats?.chaptersPending?.length ?? 0) || counted.chapters);
  const expected = {
    chapters: expectedChapters,
    words: pack.stats?.words ?? counted.words,
    blocks: pack.stats?.blocks ?? counted.blocks,
  };
  const loaded = {
    chapters: counted.chapters,
    words: counted.words,
    blocks: counted.blocks,
  };
  const hasMismatch =
    expected.chapters !== loaded.chapters ||
    expected.words !== loaded.words ||
    (!isPackV2(pack) && expected.blocks !== loaded.blocks);

  const verifyMap = new Map<string, string[]>();
  for (const item of pack.verify || []) {
    const list = verifyMap.get(item.chapter) ?? [];
    list.push(item.claim);
    verifyMap.set(item.chapter, list);
  }

  return {
    id: pack.id,
    format: pack.format || `v${pack.packVersion ?? 1}`,
    title: resolveLocalizedString(pack.title, 'ar', pack.id),
    expected,
    loaded,
    hasMismatch,
    mapPointsCount: counted.mapPoints,
    quranBlocks: counted.quranBlocks,
    entityMerge,
    verifyByChapter: Array.from(verifyMap.entries()).map(([chapter, claims]) => ({
      chapter,
      claims,
    })),
  };
}

export function validatePackV2(
  pack: StoryPack,
  booksByFile: Record<string, StoryPackBookContent | null>,
  availableImagePaths: Record<string, string>
): PackV2CheckReport {
  const books = pack.books || [];
  const missingBooks: string[] = [];
  for (const b of books) {
    if (!booksByFile[b.file]) missingBooks.push(b.file);
  }

  const chapterById = new Map<string, StoryPackBookContent['chapters'][number]>();
  for (const bookContent of Object.values(booksByFile)) {
    if (!bookContent?.chapters) continue;
    for (const ch of bookContent.chapters) {
      chapterById.set(ch.id, ch);
    }
  }

  let chaptersLoaded = 0;
  let chaptersPending = 0;
  let wordsLoaded = 0;
  const wordsByTypeLoaded: Record<string, number> = { reports: 0, context: 0, literary: 0 };
  const inlineQuranMarkers: Array<{ chapterId: string; ref: string }> = [];
  let quranVerseTextFound = false;

  for (const chIdx of pack.chapters || []) {
    if (chIdx.status === 'pending') {
      chaptersPending += 1;
      continue;
    }
    const chData = chapterById.get(chIdx.id);
    if (!chData) continue;
    chaptersLoaded += 1;
    for (const part of chData.parts || []) {
      let partWords = 0;
      for (const blk of part.blocks || []) {
        if (blk.type === 'quran') {
          const textStr =
            typeof blk.text === 'string' && blk.text.trim()
              ? blk.text.trim()
              : Array.isArray(blk.lines)
              ? blk.lines.join(' ').trim()
              : '';
          if (textStr.length > 0) quranVerseTextFound = true;
          inlineQuranMarkers.push({ chapterId: chIdx.id, ref: blk.ref || '' });
        }
        if ('text' in blk && typeof blk.text === 'string' && blk.text.trim()) {
          const w = blk.text.trim().split(/\s+/).filter(Boolean).length;
          partWords += w;
          const qMatches = blk.text.match(/\[QURAN[^\]]*\]/gi);
          if (qMatches) {
            for (const m of qMatches) {
              inlineQuranMarkers.push({ chapterId: chIdx.id, ref: m });
            }
          }
        }
      }
      wordsLoaded += partWords;
      wordsByTypeLoaded[part.type] = (wordsByTypeLoaded[part.type] || 0) + partWords;
    }
  }

  const entities = pack.entities || [];
  const seenEntityIds = new Map<string, string>();
  const duplicateEntityIds: PackV2CheckReport['duplicateEntityIds'] = [];
  let prophetFaceCount = 0;
  for (const e of entities) {
    const nm = e.name?.ar || e.names?.ar || e.id;
    if (seenEntityIds.has(e.id)) {
      duplicateEntityIds.push({ id: e.id, firstName: seenEntityIds.get(e.id) || e.id, secondName: nm });
    } else {
      seenEntityIds.set(e.id, nm);
    }
    if (e.prophet && e.faceAllowed) {
      prophetFaceCount += 1;
    }
  }

  const referencedIds = new Set<string>();
  for (const ch of pack.chapters || []) {
    for (const eid of ch.entityIds || []) referencedIds.add(eid);
  }
  const unresolvedEntityIds = Array.from(referencedIds).filter((id) => !seenEntityIds.has(id));
  const resolvedEntityIds = referencedIds.size - unresolvedEntityIds.length;

  const prompts = pack.imagePrompts || [];
  let uploadedImageCount = 0;
  for (const pr of prompts) {
    const pid = pr.id || pr.target || '';
    const candidatePaths = [
      `/images/entities/${pid}.webp`,
      `/images/stories/${pid}.webp`,
      pr.file ? (pr.file.startsWith('/') ? pr.file : `/${pr.file}`) : '',
    ].filter(Boolean);
    if (candidatePaths.some((p) => Boolean(availableImagePaths[p]))) {
      uploadedImageCount += 1;
    }
  }

  const manifestValid = Boolean(
    pack.format === 'muk-pack-v2' &&
      pack.id &&
      Array.isArray(pack.books) &&
      pack.books.length > 0 &&
      Array.isArray(pack.chapters) &&
      pack.chapters.length > 0 &&
      pack.stats
  );

  return {
    id: pack.id,
    title: resolveLocalizedString(pack.title, 'ar', pack.id),
    manifestValid,
    booksExpected: books.length,
    booksPresent: books.length - missingBooks.length,
    missingBooks,
    chaptersDeclared: pack.stats?.chaptersWritten ?? pack.chapters.length,
    chaptersLoaded,
    chaptersPending,
    wordsDeclared: pack.stats?.words ?? 0,
    wordsLoaded,
    wordsByTypeDeclared: pack.stats?.wordsByType ?? {},
    wordsByTypeLoaded,
    wordsMatch: (pack.stats?.words ?? wordsLoaded) === wordsLoaded,
    entitiesDeclared: entities.length,
    duplicateEntityIds,
    resolvedEntityIds,
    unresolvedEntityIds,
    imagePromptsDeclared: pack.stats?.imagePrompts ?? prompts.length,
    uploadedImageCount,
    missingImageCount: Math.max(0, prompts.length - uploadedImageCount),
    inlineQuranMarkers,
    quranVerseTextFound,
    prophetFaceCount,
  };
}

export function applyPackRuntimeIntegrations(pack: StoryPack): PackEntityMergeReport {
  if (!packPronunciationApplied.has(pack.id) && pack.pronunciation?.ar) {
    mergeRuntimePronunciationDict('ar', pack.pronunciation.ar);
    packPronunciationApplied.add(pack.id);
  }

  const existingReport = packEntityMergeReports.get(pack.id);
  if (existingReport) return existingReport;

  const mergeReport = registerPackEntities(pack.entities || []);
  const chapterEntityIds = (pack.chapters || []).flatMap((ch) => [
    ...(ch.entityIds || []).map((id) => mergeReport.idMap[id] ?? id),
    ...(ch.optionalEntityIds || [])
      .filter((id) => Boolean(mergeReport.idMap[id]))
      .map((id) => mergeReport.idMap[id]),
  ]);
  registerPackStoryEntityIds(pack.id, chapterEntityIds);
  packEntityMergeReports.set(pack.id, mergeReport);
  return mergeReport;
}

export function convertPackBlockToStoryBlock(block: StoryPackBlock): StoryBlock {
  if (block.type === 'break') {
    return { type: 'break' };
  }
  if (block.type === 'wisdom') {
    return {
      type: 'wisdom',
      text: block.text,
      label: block.label,
    };
  }
  if (block.type === 'note') {
    return {
      type: 'note',
      text: block.text,
      persistent: Boolean(block.persistent),
    };
  }
  if (block.type === 'quran') {
    const lines =
      typeof block.text === 'string' && block.text.trim().length > 0
        ? [block.text.trim()]
        : Array.isArray(block.lines)
        ? block.lines.filter((l) => typeof l === 'string' && l.trim().length > 0)
        : [];
    return {
      type: 'quran',
      lines,
      ref: block.ref,
      source: block.source || (block.ref ? `قرآن كريم — ${block.ref}` : undefined),
      textFromSource: Boolean(block.textFromSource),
    };
  }
  if (block.type === 'verse') {
    const ov = block.id ? (versesOverrideCache ?? {})[block.id] : undefined;
    const rawPairs = ov ? normalizeVerseLinePairs(ov.lines) : normalizeVerseLinePairs(block.lines);
    const verified = ov ? ov.verified === true : block.verified;
    return {
      type: 'verse',
      id: block.id,
      lines: versePairsToStrings(rawPairs),
      originalLines: block.originalLines,
      attribution: block.attribution,
      sourceHint: block.sourceHint,
      summary: block.summary,
      source: ov?.source || block.source,
      verified,
      textFromSource: Boolean(block.textFromSource),
    };
  }
  return { type: 'p', text: block.text };
}

export function mapPackToStoryMeta(
  pack: StoryPack,
  entityIdMap?: Record<string, string>
): StoryMeta {
  const firstMapPoint = pack.chapters.find((c) => c.mapPoints && c.mapPoints.length > 0)?.mapPoints?.[0];
  const origin = firstMapPoint
    ? { name: firstMapPoint.name.ar, lat: firstMapPoint.lat, lng: firstMapPoint.lng }
    : pack.id === 'kulayb-wail'
    ? { name: 'نجد وشبه الجزيرة العربية (تقريبي)', lat: 26.2, lng: 43.6 }
    : pack.id === 'yarub-ibn-qahtan'
    ? { name: 'أزال (صنعاء)', lat: 15.3694, lng: 44.191 }
    : { lat: 24.7136, lng: 46.6753 };

  const bookTitleByNum = new Map<number, { ar: string; en?: string; id?: string; th?: string }>();
  for (const b of pack.books || []) {
    bookTitleByNum.set(b.n, b.title);
  }

  const chapters: StoryChapterDescriptor[] = pack.chapters
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((ch) => {
      const resolvedEntityIds = (ch.entityIds || []).map((id) => entityIdMap?.[id] ?? id);
      const resolvedOptionalIds = (ch.optionalEntityIds || []).filter((id) =>
        Boolean(entityIdMap?.[id])
      );
      const partDescriptors: StoryChapterPartDescriptor[] = (ch.parts || []).map((p) => ({
        id: p.id,
        type: p.type,
        disclaimerAuto: Boolean(p.disclaimerAuto || p.type === 'literary'),
        title: resolveTitleRecord(p.title, p.id),
      }));

      return {
        id: ch.id,
        order: ch.order,
        free: ch.free,
        status: ch.status ?? 'written',
        book: ch.book,
        bookTitle: ch.book ? bookTitleByNum.get(ch.book) : undefined,
        words: ch.words,
        placeImageIds: ch.placeImageIds,
        entityIds: Array.from(new Set([...resolvedEntityIds, ...resolvedOptionalIds])),
        parts: partDescriptors.length > 0 ? partDescriptors : undefined,
        mapPoints: ch.mapPoints,
      };
    });

  const tags = extractPackTagsAr(pack.tags);
  const noticeAr = pack.banner?.ar?.trim();
  const titleRec = resolveTitleRecord(pack.title, pack.id);

  return {
    id: pack.id,
    packId: pack.id,
    format: pack.format,
    display: pack.display,
    books: pack.books,
    category: pack.id === 'kulayb-wail' ? 'personalities' : 'history',
    type: pack.type || 'story',
    culture: pack.culture || 'arabian',
    cultureKey: 'arabian',
    region: extractRegionText(pack.region),
    period: extractRegionText(pack.period),
    origin,
    tags,
    titles: titleRec,
    isPremium: pack.chapters.some((c) => !c.free),
    isHistorical: true,
    sources: Array.isArray(pack.sources)
      ? pack.sources.join('، ')
      : typeof pack.sources === 'string'
      ? pack.sources
      : '',
    notice: noticeAr ? { ar: noticeAr, en: noticeAr, id: noticeAr, th: noticeAr } : undefined,
    chapterIllustrations: LEGACY_PACK_ILLUSTRATIONS[pack.id],
    chapters,
  };
}

export function mapPackToResolvedStory(
  pack: StoryPack,
  lang: AppLang,
  entityIdMap?: Record<string, string>
): ResolvedModularStory {
  const meta = mapPackToStoryMeta(pack, entityIdMap);
  const transMap = packTranslationsCache.get(pack.id)?.[lang];
  const sortedPackChapters = pack.chapters.slice().sort((a, b) => a.order - b.order);
  let hasAnyArabicFallback = false;

  const chapters: ResolvedStoryChapter[] = sortedPackChapters.map((ch, idx) => {
    const descriptor = meta.chapters[idx];
    const chTrans = transMap?.chapters?.[ch.id];
    const localizedTitle = chTrans?.title?.trim() || (typeof ch.title === 'object' ? (ch.title as Record<string, string>)[lang]?.trim() : undefined);
    const arTitle = typeof ch.title === 'object' ? ch.title?.ar?.trim() : undefined;
    const title = localizedTitle || arTitle || ch.id;
    const isTitleFallback = lang !== 'ar' && !localizedTitle && Boolean(arTitle);

    const bookData = ch.contentFile ? packBookMemoryCache.get(ch.contentFile) : undefined;
    const rawParts =
      ch.parts && ch.parts.length > 0
        ? ch.parts
        : bookData?.chapters.find((c) => c.id === ch.id)?.parts ?? [];

    const resolvedParts: ResolvedStoryChapterPart[] = rawParts.map((part) => {
      const partTrans = chTrans?.parts?.[part.id];
      const partLabel =
        partTrans?.title?.trim() || resolveLocalizedString(part.title, lang, part.id);
      let partUsedArabicFallback = false;
      const content = (part.blocks || []).map((blk, bIdx) => {
        const baseBlock = convertPackBlockToStoryBlock(blk);
        if (lang !== 'ar' && (baseBlock.type === 'p' || baseBlock.type === 'note' || baseBlock.type === 'wisdom')) {
          const translatedText = partTrans?.blocks?.[bIdx];
          if (typeof translatedText === 'string' && translatedText.trim()) {
            return { ...baseBlock, text: translatedText };
          }
          partUsedArabicFallback = true;
        }
        return baseBlock;
      });
      const isArabicFallback = lang !== 'ar' && partUsedArabicFallback;
      if (isArabicFallback) hasAnyArabicFallback = true;

      return {
        id: part.id,
        type: part.type,
        label: partLabel,
        content,
        textDirection: lang === 'ar' || isArabicFallback ? 'rtl' : 'ltr',
        isArabicFallback,
        isMissingContent: content.length === 0,
        disclaimerAuto: Boolean(part.disclaimerAuto || part.type === 'literary'),
      };
    });

    const firstPart = resolvedParts[0];

    return {
      descriptor,
      title,
      content: firstPart?.content ?? [],
      parts: resolvedParts.length > 0 ? resolvedParts : undefined,
      textDirection: lang === 'ar' || firstPart?.isArabicFallback ? 'rtl' : 'ltr',
      isArabicFallback: isTitleFallback || (lang !== 'ar' && resolvedParts.some((p) => p.isArabicFallback)),
      isMissingContent:
        ch.status === 'pending'
          ? true
          : resolvedParts.length > 0
          ? resolvedParts.every((p) => p.isMissingContent)
          : !ch.contentFile,
    };
  });

  return {
    meta,
    chapters,
    hasAnyArabicFallback,
  };
}

export async function loadPackIndex(): Promise<StoryPackIndexEntry[]> {
  if (packIndexCache) return packIndexCache;
  try {
    const resp = await fetch(PACKS_INDEX_URL);
    if (!resp.ok) return [];
    const data = (await resp.json()) as StoryPackIndexEntry[];
    if (Array.isArray(data)) {
      packIndexCache = data;
      for (const entry of data) {
        if (entry?.id) BUILTIN_PACK_IDS.add(entry.id);
      }
      return data;
    }
  } catch (err) {
    console.warn('[storyPackLoader] Failed to load packs index:', err);
  }
  return [];
}

export async function loadPackById(id: string): Promise<StoryPack | null> {
  void loadVersesOverrides();
  const mem = packMemoryCache.get(id);
  if (mem) {
    applyPackRuntimeIntegrations(mem);
    return mem;
  }

  const index = await loadPackIndex();
  const entry = index.find((item) => item.id === id);
  const fileName = entry?.file || `${id}.pack.json`;
  const cacheKey = entry ? buildCacheKey(entry) : `${id}:0:0:0`;

  if (entry?.translations?.length && !packTranslationsCache.has(id)) {
    const mapByLang: Record<string, {
      story?: { title?: string; banner?: string };
      chapters?: Record<string, { title?: string; parts?: Record<string, { title?: string; blocks?: Array<string | null> }> }>;
      entities?: Record<string, { name?: string; summary?: string }>;
    }> = {};
    await Promise.all(
      entry.translations.map(async (tr) => {
        try {
          const r = await fetch(tr.file.startsWith('/') ? tr.file : `${PACKS_BASE_URL}${tr.file}`);
          if (r.ok) {
            mapByLang[tr.lang] = await r.json();
          }
        } catch {
          // Optional translation file
        }
      })
    );
    packTranslationsCache.set(id, mapByLang);
  }

  const cachedIdb = await readPackFromIdb(cacheKey);
  if (cachedIdb) {
    packMemoryCache.set(id, cachedIdb);
    applyPackRuntimeIntegrations(cachedIdb);
    return cachedIdb;
  }

  try {
    const resp = await fetch(`${PACKS_BASE_URL}${fileName}`);
    if (!resp.ok) return null;
    const pack = (await resp.json()) as StoryPack;
    if (!pack || (pack.packVersion !== 1 && pack.format !== 'muk-pack-v2') || pack.id !== id) {
      return null;
    }
    packMemoryCache.set(id, pack);
    applyPackRuntimeIntegrations(pack);
    void writePackToIdb(cacheKey, pack);
    return pack;
  } catch (err) {
    console.warn(`[storyPackLoader] Failed to load pack "${id}":`, err);
    return null;
  }
}

export async function loadAllPacks(): Promise<StoryPack[]> {
  await loadVersesOverrides();
  const index = await loadPackIndex();
  const loaded: StoryPack[] = [];
  for (const entry of index) {
    const pack = await loadPackById(entry.id);
    if (pack) loaded.push(pack);
  }
  return loaded;
}

export function getPackRouteData(pack: StoryPack): PackRouteData {
  const points: PackRouteData['points'] = [];
  const sortedChapters = pack.chapters.slice().sort((a, b) => a.order - b.order);
  for (const ch of sortedChapters) {
    for (const mp of ch.mapPoints || []) {
      if (typeof mp.lat !== 'number' || typeof mp.lng !== 'number') continue;
      points.push({
        chapterId: ch.id,
        chapterOrder: ch.order,
        chapterTitle: resolveLocalizedString(ch.title, 'ar', ch.id),
        name: mp.name,
        lat: mp.lat,
        lng: mp.lng,
        approximate: Boolean(mp.approximate),
      });
    }
  }
  return {
    packId: pack.id,
    title: resolveTitleRecord(pack.title, pack.id),
    heroPortrait: pack.display?.heroPortrait,
    points,
  };
}

export function getAllLoadedPackValidations(packs: StoryPack[]): StoryPackValidationReport[] {
  return packs.map((pack) => {
    const entityMerge = applyPackRuntimeIntegrations(pack);
    return buildPackValidationReport(pack, entityMerge);
  });
}

export function getPackEntityIdMap(packId: string): Record<string, string> {
  return packEntityMergeReports.get(packId)?.idMap ?? {};
}
