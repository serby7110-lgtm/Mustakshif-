import longFormEntriesJson from '../../app/src/main/assets/content/longform.json';
import { PUBLIC_DOMAIN_STORIES } from '../content/publicDomainStories';
import { getDeepStory } from './storyTypes';
import {
  resolveCanonicalId,
  type ContentStatus,
  type MythCategory,
  type MythEntry,
  type MythMetadata,
} from './types';

export interface LongFormChapter {
  id: string;
  index: number;
  title: string;
  evidenceLabel: string;
  isAppendix: boolean;
  isFree: boolean;
  estimatedWords: number;
  contentPending: boolean;
  paragraphs: string[];
  wordCount?: number;
  estimatedReadingMinutes?: number;
}

export interface LongFormEntryData extends Omit<MythEntry, 'category'> {
  category: string;
  categoryKey: MythCategory;
  entryType: string;
  isAvailable?: boolean;
  status?: ContentStatus;
  caution?: string;
  sensitive?: boolean;
  isLongForm: boolean;
  isPremium: boolean;
  isHistorical: boolean;
  requiredSubscription: 'premium_monthly';
  evidenceLabels: string[];
  targetWords: number;
  chapters: LongFormChapter[];
  metadata?: MythMetadata;
}

const isPlaceholderText = (text: unknown): boolean => {
  if (typeof text !== 'string') return true;
  const trimmed = text.trim();
  return trimmed.length === 0 || trimmed === 'contentPending' || trimmed.includes('contentPending');
};

export function isLongFormChapterComplete(ch: LongFormChapter | null | undefined): boolean {
  if (!ch || ch.contentPending) return false;
  if (isPlaceholderText(ch.title)) return false;
  if (!Array.isArray(ch.paragraphs) || ch.paragraphs.length === 0) return false;
  return !ch.paragraphs.some((p) => isPlaceholderText(p));
}

export function hasPendingOrEmptyChapter(entry: Pick<LongFormEntryData, 'chapters' | 'body' | 'summary'> | null | undefined): boolean {
  if (!entry) return true;
  if (typeof entry.summary === 'string' && entry.summary.includes('contentPending')) return true;
  if (Array.isArray(entry.chapters) && entry.chapters.length > 0) {
    return entry.chapters.some((ch) => !isLongFormChapterComplete(ch));
  }
  if (Array.isArray(entry.body) && entry.body.length > 0) {
    return entry.body.some((p) => isPlaceholderText(p));
  }
  return true;
}

/**
 * PART D:
 * - STRUCTURE -> hidden (false)
 * - PARTIAL (lf-sinbad) -> visible in catalog/Library/Search/Category counts (true), as long as at least 1 chapter has real Arabic text
 * - COMPLETE (lf-dhul-qarnayn) -> visible (true)
 */
export function isLongFormEntryAvailable(entry: LongFormEntryData | null | undefined): boolean {
  if (!entry) return false;
  if (entry.status === 'STRUCTURE') return false;
  if (entry.isAvailable === false && entry.status !== 'PARTIAL') return false;
  if (typeof entry.summary === 'string' && entry.summary.includes('contentPending')) return false;
  if (Array.isArray(entry.chapters) && entry.chapters.length > 0) {
    const filledCount = entry.chapters.filter((ch) => isLongFormChapterComplete(ch)).length;
    if (entry.status === 'PARTIAL') {
      return filledCount > 0;
    }
    return filledCount === entry.chapters.length;
  }
  return !hasPendingOrEmptyChapter(entry);
}

export const ALL_LONG_FORM_ENTRIES: LongFormEntryData[] =
  longFormEntriesJson as unknown as LongFormEntryData[];

export const LONG_FORM_ENTRIES: LongFormEntryData[] =
  ALL_LONG_FORM_ENTRIES.filter(isLongFormEntryAvailable);

export function getHiddenLongFormEntries(): LongFormEntryData[] {
  return ALL_LONG_FORM_ENTRIES.filter((entry) => !isLongFormEntryAvailable(entry));
}

export function getLongFormEntryById(id: string): LongFormEntryData | undefined {
  if (!id) return undefined;
  const canonical = resolveCanonicalId(id);
  return LONG_FORM_ENTRIES.find((entry) => entry.id === id || entry.id === canonical);
}

export function isLongFormEntry(id: string): boolean {
  if (!id) return false;
  const canonical = resolveCanonicalId(id);
  return LONG_FORM_ENTRIES.some((entry) => entry.id === id || entry.id === canonical);
}

/**
 * PART D2/D3:
 * Strictly blocks purchasing a PARTIAL or STRUCTURE entry (e.g. lf-sinbad, lf-ibn-battuta).
 * Only COMPLETE entries with zero pending chapters can trigger a purchase.
 */
export function canPurchasePremium(targetEntryId?: string): boolean {
  if (targetEntryId) {
    const canonical = resolveCanonicalId(targetEntryId);
    const rawLongForm = ALL_LONG_FORM_ENTRIES.find(
      (e) => e.id === targetEntryId || e.id === canonical
    );
    if (rawLongForm) {
      return (
        rawLongForm.status !== 'STRUCTURE' &&
        rawLongForm.status !== 'PARTIAL' &&
        rawLongForm.isAvailable !== false &&
        !hasPendingOrEmptyChapter(rawLongForm)
      );
    }
    const deepStory = getDeepStory(canonical) ?? getDeepStory(targetEntryId);
    if (deepStory && deepStory.isPremium) {
      const chapters = Array.isArray(deepStory.chapters) ? deepStory.chapters : [];
      return (
        deepStory.status !== 'STRUCTURE' &&
        deepStory.status !== 'PARTIAL' &&
        chapters.length > 0 &&
        chapters.every((ch) => !isPlaceholderText(ch?.title) && !isPlaceholderText(ch?.text))
      );
    }
    const pdStory = PUBLIC_DOMAIN_STORIES.find(
      (s) => s.id === targetEntryId || s.id === canonical
    );
    if (pdStory) {
      return (
        pdStory.isAvailable !== false &&
        Array.isArray(pdStory.text?.ar) &&
        pdStory.text.ar.length > 0 &&
        pdStory.text.ar.every((p) => !isPlaceholderText(p))
      );
    }
  }
  return LONG_FORM_ENTRIES.some(
    (entry) => entry.status !== 'PARTIAL' && !hasPendingOrEmptyChapter(entry)
  );
}

export function toLibraryMythEntry(entry: LongFormEntryData): MythEntry {
  return {
    id: entry.id,
    name: entry.name,
    latinName: entry.latinName,
    category: entry.categoryKey || 'personalities',
    typeLabel: entry.entryType,
    heroImage:
      typeof entry?.heroImage === 'string' && entry.heroImage.trim()
        ? entry.heroImage.startsWith('/')
          ? entry.heroImage
          : `/${entry.heroImage}`
        : '',
    summary: entry.summary,
    body: entry.body || [],
    sources: entry.sources || [],
    timeline: entry.timeline || [],
    region: entry.region,
    related: entry.related || [],
    tags: entry.tags || [],
    approxYear: entry.approxYear,
    isAvailable: entry.isAvailable ?? isLongFormEntryAvailable(entry),
    status: entry.status ?? (hasPendingOrEmptyChapter(entry) ? 'PARTIAL' : 'COMPLETE'),
    caution: entry.caution,
    sensitive: entry.sensitive,
    isLongForm: entry.isLongForm,
    isPremium: entry.isPremium,
    isHistorical: entry.isHistorical,
    entryType: entry.entryType,
    evidenceLabels: entry.evidenceLabels || [],
    targetWords: entry.targetWords,
    requiredSubscription: entry.requiredSubscription,
    entityId: entry.entityId,
    entityIds: entry.entityIds,
    chapters: entry.chapters || [],
    metadata: entry.metadata,
  };
}

export function isChapterUnlocked(
  entry: LongFormEntryData | null | undefined,
  chapterIndex: number,
  hasPremiumMonthly: boolean
): boolean {
  if (!entry || !Array.isArray(entry.chapters)) return false;
  const ch = entry.chapters[chapterIndex];
  if (!ch || !isLongFormChapterComplete(ch)) return false;
  return ch.index === 0 || Boolean(ch.isFree) || !entry.isPremium || hasPremiumMonthly;
}
