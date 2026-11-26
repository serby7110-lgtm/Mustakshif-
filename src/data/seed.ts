/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Mustakshif Encyclopedia Thin Data Facade (Single Source of Truth -> ContentRepo)
 * All myth/story/longform/taxonomy data comes exclusively from app/src/main/assets/content/*.json
 * via ContentRepo and Public Domain literature modules.
 */

import {
  MythEntry,
  isEntryAvailable,
  resolveCanonicalId,
} from './types';
import {
  ALL_LONG_FORM_ENTRIES,
  LONG_FORM_ENTRIES,
  toLibraryMythEntry,
} from './longForm';
import { ContentRepo } from './contentRepo';
import { MODULAR_STORY_SUMMARIES } from '../content/catalog';
import { PUBLIC_DOMAIN_STORIES } from '../content/publicDomainStories';
import type { ContentItem } from '../content/catalogTypes';
import { CREATURES_CATALOG } from '../content/creaturesCatalog';

const contentItemToSeedMyth = (item: ContentItem): MythEntry => ({
  id: item.id,
  name: item.title.ar,
  latinName: item.title.en,
  category: item.legacyCategory ?? 'personalities',
  typeLabel:
    item.type === 'story'
      ? 'قصة'
      : item.type === 'myth'
      ? 'أسطورة'
      : item.type === 'cosmology'
      ? 'كوسمولوجيا'
      : 'فلكلور',
  heroImage: item.image,
  summary: item.summary.ar,
  body: item.text.ar,
  sources: [
    {
      title: item.source.title.ar,
      author: item.source.author.ar,
      year: item.source.year || '',
    },
  ],
  timeline: [
    {
      era: 'جاهلية',
      note: item.summary.ar,
    },
  ],
  region: item.region.label.ar,
  related: item.creatureIds
    ? item.creatureIds
        .map((cid) => CREATURES_CATALOG.find((c) => c.id === cid)?.legacyMythId)
        .filter((mid): mid is string => Boolean(mid && mid !== item.id))
    : [],
  tags: item.tags as MythEntry['tags'],
  entityIds: item.entityIds,
  status: 'COMPLETE',
  isAvailable: item.isAvailable ?? true,
  isPremium: Boolean(item.isPremium),
  requiredSubscription: item.requiredSubscription,
});

const PUBLIC_DOMAIN_MYTHS: MythEntry[] = PUBLIC_DOMAIN_STORIES
  .filter((item) => item.isAvailable !== false)
  .map(contentItemToSeedMyth);

const MODULAR_STORY_MYTHS: MythEntry[] = MODULAR_STORY_SUMMARIES
  .filter((item) => item.isAvailable !== false)
  .map((item) => ({
    ...contentItemToSeedMyth(item),
    isLongForm: true,
    isModularStory: true,
    isHistorical: item.id === 'antarah',
    entryType: item.id === 'antarah' ? 'سيرة بطولية' : undefined,
    typeLabel: item.id === 'antarah' ? 'سيرة بطولية' : contentItemToSeedMyth(item).typeLabel,
    targetWords: item.id === 'antarah' ? 15000 : undefined,
    evidenceLabels:
      item.id === 'antarah' ? ['شعر موثّق', 'سيرة شعبية', 'إعادة تخيل أدبي'] : undefined,
    entityId: undefined,
  }));

export const MYTH_ENTRIES: MythEntry[] = ContentRepo.getMyths();

export const getEntryById = (id: string): MythEntry | undefined => {
  if (!id) return undefined;

  const exactModularMatch = MODULAR_STORY_MYTHS.find((entry) => entry.id === id);
  if (exactModularMatch) return exactModularMatch;

  const canonical = resolveCanonicalId(id);

  const modularMatch = MODULAR_STORY_MYTHS.find((entry) => entry.id === canonical);
  if (modularMatch) return modularMatch;

  const pdMatch = PUBLIC_DOMAIN_MYTHS.find(
    (entry) => entry.id === id || entry.id === canonical
  );
  if (pdMatch) return pdMatch;

  const rawLongEntry = ALL_LONG_FORM_ENTRIES.find(
    (entry) => entry.id === id || entry.id === canonical
  );
  if (rawLongEntry) {
    const converted = toLibraryMythEntry(rawLongEntry);
    return isEntryAvailable(converted) ? converted : undefined;
  }

  return ContentRepo.getMythById(canonical);
};

export const getEntriesByCategory = (category: string): MythEntry[] => {
  const map = new Map<string, MythEntry>();
  for (const entry of ContentRepo.getMythsByCategory(category)) {
    map.set(entry.id, entry);
  }
  const normalizedCategory =
    category === 'الشخصيات' || category === 'شخصيات' ? 'personalities' : category;
  for (const entry of PUBLIC_DOMAIN_MYTHS) {
    if (entry.category === normalizedCategory && isEntryAvailable(entry)) {
      if (!map.has(entry.id)) {
        map.set(entry.id, entry);
      }
    }
  }
  for (const entry of MODULAR_STORY_MYTHS) {
    if (entry.category === normalizedCategory && isEntryAvailable(entry)) {
      if (!map.has(entry.id)) {
        map.set(entry.id, entry);
      }
    }
  }
  return Array.from(map.values()).filter(isEntryAvailable);
};

export const getAllEntries = (): MythEntry[] => {
  const map = new Map<string, MythEntry>();
  for (const entry of ContentRepo.getMyths()) {
    map.set(entry.id, entry);
  }
  for (const entry of MODULAR_STORY_MYTHS) {
    if (!map.has(entry.id)) {
      map.set(entry.id, entry);
    }
  }
  for (const entry of PUBLIC_DOMAIN_MYTHS) {
    if (isEntryAvailable(entry) && !map.has(entry.id)) {
      map.set(entry.id, entry);
    }
  }
  for (const longEntry of LONG_FORM_ENTRIES) {
    const converted = toLibraryMythEntry(longEntry);
    if (isEntryAvailable(converted)) {
      map.set(converted.id, converted);
    }
  }
  return Array.from(map.values()).filter(isEntryAvailable);
};

export const getEntriesByTag = (tag: string): MythEntry[] => {
  return getAllEntries().filter((entry) => entry.tags.includes(tag as MythEntry['tags'][number]));
};
