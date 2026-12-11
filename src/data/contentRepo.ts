/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Unified Web ContentRepo (Single Source of Truth for Mustakshif)
 * Reads once from app/src/main/assets/content/{taxonomy,myths,stories,longform,azama}.json
 * and enforces canonical IDs, derived Counts, ReadingTime, and AccessPolicy.
 */

import taxonomyJson from '../../app/src/main/assets/content/taxonomy.json';
import mythsJson from '../../app/src/main/assets/content/myths.json';
import longFormJson from '../../app/src/main/assets/content/longform.json';
import azamaJson from '../../app/src/main/assets/content/azama.json';
import storiesJson from '../../app/src/main/assets/content/stories.json';
import {
  type ContentAccess,
  type ContentCollection,
  type ContentStatus,
  type MythCategory,
  type MythEntry,
  isEntryAvailable,
  resolveCanonicalId,
} from './types';
import {
  type LongFormEntryData,
  canPurchasePremium,
  isLongFormEntryAvailable,
  toLibraryMythEntry,
} from './longForm';
import { type AzamaCategory, type AzamaEntry } from './azamaTypes';
import { type DeepStory, getDeepStory, hasDeepStory } from './storyTypes';
import { countWords, getEstimatedReadingTime } from '../utils/readingTime';
import { normalizeArabic, stripDefiniteArticle } from '../utils/arabicSearch';

export type AccessState =
  | { type: 'Blocked'; reason: string }
  | { type: 'Hidden' }
  | { type: 'Teaser'; freeChapters: number; caution?: string }
  | { type: 'Open'; caution?: string };

export interface RepoSearchResult {
  id: string;
  title: string;
  collection: ContentCollection;
  categoryId: string;
  status: ContentStatus;
  snippet?: string;
  sensitive: boolean;
  caution?: string;
  score: number;
}

export interface UnifiedContentItem {
  id: string;
  title: string;
  collection: ContentCollection;
  categoryId: string;
  status: ContentStatus;
  caution?: string;
  sensitive: boolean;
  wordCount: number;
  access: ContentAccess;
  isPremium?: boolean;
  myth?: MythEntry;
  longForm?: LongFormEntryData;
  azama?: AzamaEntry;
}

const normalizeCategoryKey = (category?: string): string => {
  if (!category) return '';
  if (category === 'الشخصيات' || category === 'شخصيات' || category === 'characters') {
    return 'personalities';
  }
  return category;
};

const rawMyths: MythEntry[] = (Array.isArray(mythsJson) ? mythsJson : []).map((m) => ({
  ...(m as unknown as MythEntry),
  status: ((m as unknown as MythEntry).status ?? 'COMPLETE') as ContentStatus,
}));

const rawLongForms: LongFormEntryData[] = (Array.isArray(longFormJson) ? longFormJson : []).map(
  (lf) => ({
    ...(lf as unknown as LongFormEntryData),
    status: ((lf as unknown as LongFormEntryData).status ?? 'COMPLETE') as ContentStatus,
  })
);

const rawAzama: AzamaEntry[] = (Array.isArray(azamaJson) ? azamaJson : []).map((az) => ({
  ...(az as unknown as AzamaEntry),
}));

const mythCatalog: MythEntry[] = (() => {
  const map = new Map<string, MythEntry>();
  for (const m of rawMyths) {
    if (isEntryAvailable(m)) map.set(m.id, m);
  }
  for (const lf of rawLongForms) {
    if (isLongFormEntryAvailable(lf)) {
      const lib = toLibraryMythEntry(lf);
      if (isEntryAvailable(lib)) map.set(lib.id, lib);
    }
  }
  return Array.from(map.values());
})();

const byIdIndex = new Map<string, UnifiedContentItem>();

const countTextWords = (parts: Array<string | undefined>): number =>
  parts.reduce((acc, part) => acc + countWords(part), 0);

const buildUnifiedItems = () => {
  if (byIdIndex.size > 0) return;

  for (const m of rawMyths) {
    const deep = getDeepStory(m.id);
    const storyIsPremium = Boolean(deep?.isPremium);
    const words =
      countTextWords([m.name, m.summary, ...(m.body || [])]) +
      (deep?.chapters?.reduce((a, ch) => a + countWords(ch.title) + countWords(ch.text), 0) ?? 0);
    const item: UnifiedContentItem = {
      id: m.id,
      title: m.name,
      collection: 'MYTHS',
      categoryId: m.category,
      status: m.status ?? 'COMPLETE',
      caution: m.caution,
      sensitive: Boolean(m.sensitive),
      wordCount: words,
      access: m.isPremium ? 'PREMIUM' : storyIsPremium ? 'PREMIUM_TEASER' : 'FREE',
      isPremium: Boolean(m.isPremium),
      myth: m,
    };
    byIdIndex.set(m.id, item);
  }

  for (const lf of rawLongForms) {
    const words =
      countTextWords([lf.name, lf.summary, ...(lf.body || [])]) +
      (lf.chapters?.reduce(
        (a, ch) => a + countWords(ch.title) + (ch.paragraphs || []).reduce((p, t) => p + countWords(t), 0),
        0
      ) ?? 0);
    const lib = toLibraryMythEntry(lf);
    const item: UnifiedContentItem = {
      id: lf.id,
      title: lf.name,
      collection: 'LONGFORM',
      categoryId: lf.categoryKey || 'personalities',
      status: lf.status ?? 'COMPLETE',
      caution: lf.caution,
      sensitive: Boolean(lf.sensitive),
      wordCount: words,
      access: lf.isPremium ? 'PREMIUM_TEASER' : 'FREE',
      isPremium: Boolean(lf.isPremium),
      myth: lib,
      longForm: lf,
    };
    byIdIndex.set(lf.id, item);
  }

  for (const az of rawAzama) {
    const words = countTextWords([az.title, az.quote, az.note, az.caution]);
    const item: UnifiedContentItem = {
      id: az.id,
      title: az.title,
      collection: 'AZAMA',
      categoryId: az.cat,
      status: ((az as unknown as { status?: ContentStatus }).status ?? 'COMPLETE') as ContentStatus,
      caution: az.caution,
      sensitive: Boolean(az.sensitive),
      wordCount: words,
      access: 'FREE',
      azama: az,
    };
    byIdIndex.set(az.id, item);
  }
};

buildUnifiedItems();

export const ContentRepo = {
  taxonomy: taxonomyJson,

  all(collection?: ContentCollection): UnifiedContentItem[] {
    const items = Array.from(byIdIndex.values());
    if (!collection) return items;
    if (collection === 'MYTHS') {
      // MYTHS catalog includes standard myths + visible longform entries (unless filtered elsewhere)
      return items.filter(
        (item) =>
          (item.collection === 'MYTHS' || item.collection === 'LONGFORM') &&
          item.status !== 'STRUCTURE'
      );
    }
    return items.filter(
      (item) => item.collection === collection && item.status !== 'STRUCTURE'
    );
  },

  allRaw(collection?: ContentCollection): UnifiedContentItem[] {
    const items = Array.from(byIdIndex.values());
    return collection ? items.filter((item) => item.collection === collection) : items;
  },

  byId(id: string): UnifiedContentItem | undefined {
    if (!id) return undefined;
    const direct = byIdIndex.get(id);
    if (direct) return direct;
    const canonical = resolveCanonicalId(id);
    return byIdIndex.get(canonical);
  },

  byCategory(collection: ContentCollection, categoryId: string): UnifiedContentItem[] {
    const normCat = normalizeCategoryKey(categoryId);
    return ContentRepo.all(collection).filter(
      (item) => normalizeCategoryKey(item.categoryId) === normCat
    );
  },

  getMyths(): MythEntry[] {
    return mythCatalog;
  },

  getMythById(id: string): MythEntry | undefined {
    if (!id) return undefined;
    const canonical = resolveCanonicalId(id);
    return mythCatalog.find((m) => m.id === id || m.id === canonical);
  },

  getMythsByCategory(category: MythCategory | string): MythEntry[] {
    const normCat = normalizeCategoryKey(category);
    return mythCatalog.filter((m) => normalizeCategoryKey(m.category) === normCat);
  },

  getAzamaEntries(): AzamaEntry[] {
    return rawAzama;
  },

  getLongForms(): LongFormEntryData[] {
    return rawLongForms.filter((lf) => lf.status !== 'STRUCTURE');
  },

  getDeepStory(id: string): DeepStory | undefined {
    return getDeepStory(id);
  },

  hasDeepStory(id: string): boolean {
    return hasDeepStory(id);
  },

  getTileCount(collection: ContentCollection, categoryId: string): number {
    return ContentRepo.byCategory(collection, categoryId).filter(
      (item) => item.status !== 'STRUCTURE'
    ).length;
  },

  getDocumentedCount(categoryId: string): number {
    return ContentRepo.getMythsByCategory(categoryId).filter(
      (m) =>
        (Array.isArray(m.sources) && m.sources.length > 0) ||
        hasDeepStory(m.id) ||
        (Array.isArray(m.evidenceLabels) && m.evidenceLabels.length > 0)
    ).length;
  },

  getReadingTimeMinutes(id: string): number {
    const myth = ContentRepo.getMythById(id);
    if (myth) return getEstimatedReadingTime(myth);
    const item = ContentRepo.byId(id);
    return item ? Math.max(1, Math.ceil(item.wordCount / 180)) : 1;
  },

  resolveAccess(
    item: (Pick<UnifiedContentItem, 'sensitive' | 'status' | 'collection' | 'caution'> & { access?: ContentAccess }) | null | undefined,
    premium: boolean,
    confirmed: boolean
  ): AccessState {
    if (!item) return { type: 'Hidden' };
    if (item.sensitive && !confirmed) {
      return { type: 'Blocked', reason: 'محتوى نصّي حسّاس' };
    }
    if (item.status === 'STRUCTURE') {
      return { type: 'Hidden' };
    }
    if ((item.collection === 'LONGFORM' || item.access === 'PREMIUM_TEASER') && !premium) {
      return { type: 'Teaser', freeChapters: 1, caution: item.caution };
    }
    return { type: 'Open', caution: item.caution };
  },

  canPurchasePremium(targetEntryId?: string): boolean {
    return canPurchasePremium(targetEntryId);
  },

  search(rawQuery: string, collections?: ContentCollection[]): RepoSearchResult[] {
    const trimmed = (rawQuery ?? '').trim();
    if (!trimmed) return [];

    const normQuery = normalizeArabic(trimmed);
    const bareQuery = stripDefiniteArticle(trimmed);
    const tokens = normQuery.split(/\s+/).filter(Boolean);
    const allowed = collections ? new Set(collections) : null;

    const results: RepoSearchResult[] = [];
    for (const item of byIdIndex.values()) {
      if (item.status === 'STRUCTURE') continue;
      if (allowed && !allowed.has(item.collection)) continue;

      const isRestricted = item.sensitive || Boolean(item.caution && item.caution.trim().length > 0);
      const normTitle = normalizeArabic(item.title);
      const bareTitle = stripDefiniteArticle(item.title);

      let bodyText = '';
      if (!isRestricted) {
        if (item.myth) {
          const blockTexts = Array.isArray(item.myth.blocks)
            ? item.myth.blocks
                .map((b) => (Array.isArray(b.lines) ? b.lines.join(' ') : b.text || ''))
                .join(' ')
            : '';
          bodyText = `${item.myth.summary ?? ''} ${(item.myth.body || []).join(' ')} ${blockTexts} ${item.myth.region ?? ''}`;
        } else if (item.azama) {
          bodyText = `${item.azama.quote ?? ''} ${item.azama.note ?? ''}`;
        }
      }
      const normBody = normalizeArabic(bodyText);

      let score = 0;
      if (normTitle === normQuery || bareTitle === bareQuery) {
        score += 100;
      } else if (normTitle.includes(normQuery) || (bareQuery.length > 1 && bareTitle.includes(bareQuery))) {
        score += 60;
      } else if (!isRestricted && (normBody.includes(normQuery) || (bareQuery.length > 2 && normBody.includes(bareQuery)))) {
        score += 20;
      } else if (tokens.length > 1 && tokens.every((t) => normTitle.includes(t) || (!isRestricted && normBody.includes(t)))) {
        score += 15;
      }

      if (score > 0) {
        const snippet = isRestricted
          ? undefined
          : item.myth?.summary || item.azama?.note || item.azama?.quote;
        results.push({
          id: item.id,
          title: item.title,
          collection: item.collection,
          categoryId: item.categoryId,
          status: item.status,
          snippet,
          sensitive: item.sensitive,
          caution: item.caution,
          score,
        });
      }
    }

    return results.sort((a, b) => b.score - a.score);
  },

  getTaxonomyMythCategories() {
    return taxonomyJson.mythCategories;
  },

  getTaxonomyCollections() {
    return taxonomyJson.collections;
  },

  getStoriesCount(): number {
    return Object.keys(storiesJson || {}).length;
  },

  getBadges() {
    return taxonomyJson.badges;
  },
};
