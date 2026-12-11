/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Deep Story & Lore Types for Mustakshif (مستكشف)
 * Deep-content layer for game developers and story writers.
 */

import storiesData from '../../app/src/main/assets/content/stories.json';
import longFormEntriesJson from '../../app/src/main/assets/content/longform.json';

export interface DeepChapter {
  title: string;
  text: string;
  evidenceLabel?: string;
  source?: string;
  isAppendix?: boolean;
  isFree?: boolean;
  wordCount?: number;
  estimatedReadingMinutes?: number;
}

export interface DeepQuote {
  text: string;
  source: string;
  type: string;
}

export interface DeepStory {
  title?: string;
  summary?: string;
  heroImage?: string;
  evidenceLabels?: string[];
  isPremium?: boolean;
  requiredSubscription?: string;
  status?: 'COMPLETE' | 'PARTIAL' | 'STRUCTURE';
  source?: string;
  entityIds?: string[];
  chapters?: DeepChapter[];
  chaptersCount?: number;
  totalWords?: number;
  estimatedReadingMinutes?: number;
  quotes?: { text: string; source: string; type: string }[];
  motifs?: string[];
  themes?: string[];
  cast?: string[];
  gameHooks?: string[];
  writingHooks?: string[];
  traits?: string[];
  storyHooks?: string[];
  gameRoles?: string[];
  scenes?: { title: string; text: string }[];
  decision?: string;
}

export type DeepStoriesMap = Record<string, DeepStory>;

interface RawLongFormChapter {
  title: string;
  evidenceLabel?: string;
  isAppendix?: boolean;
  wordCount?: number;
  estimatedReadingMinutes?: number;
  paragraphs?: string[];
}

interface RawLongFormItem {
  id: string;
  entityIds?: string[];
  chapters?: RawLongFormChapter[];
}

const rawStoriesMap = storiesData as unknown as DeepStoriesMap;
const rawLongFormList = longFormEntriesJson as unknown as RawLongFormItem[];

export const DEEP_STORIES: DeepStoriesMap = Object.entries(rawStoriesMap).reduce<DeepStoriesMap>(
  (acc, [storyId, story]) => {
    const lfMatch = rawLongFormList.find((item) => item.id === storyId);
    const hydratedChapters: DeepChapter[] | undefined =
      Array.isArray(story.chapters) && story.chapters.length > 0
        ? story.chapters
        : lfMatch && Array.isArray(lfMatch.chapters) && lfMatch.chapters.length > 0
        ? lfMatch.chapters.map((ch) => ({
            title: ch.title,
            text: Array.isArray(ch.paragraphs) ? ch.paragraphs.join('\n\n') : '',
            evidenceLabel: ch.evidenceLabel,
            isAppendix: ch.isAppendix,
            wordCount: ch.wordCount,
            estimatedReadingMinutes: ch.estimatedReadingMinutes,
          }))
        : undefined;

    acc[storyId] = {
      ...story,
      entityIds: story.entityIds ?? lfMatch?.entityIds,
      ...(hydratedChapters ? { chapters: hydratedChapters } : {}),
    };
    return acc;
  },
  {}
);

const ID_ALIASES: Record<string, string> = {
  ghul: 'myth-ghul',
  'al-ghul': 'myth-ghul',
  anqa: 'myth-anqa',
  'al-anqa': 'myth-anqa',
  irm: 'myth-irm',
  'iram-dhat-al-imad': 'myth-irm',
  jinn: 'myth-jinn',
  'al-jinn': 'myth-jinn',
  saqlaba: 'myth-saqlaba',
  'al-si-la': 'myth-saqlaba',
  hama: 'myth-hama',
  'al-hama': 'myth-hama',
  wad_abqar: 'myth-wad_abqar',
  'wadi-abqar': 'myth-wad_abqar',
  sulayk: 'myth-al-sulayk',
  'al-sulayk': 'myth-al-sulayk',
  'myth-sulayk': 'myth-al-sulayk',
  jadhima: 'myth-jadhima',
  'jadhima-al-abrash': 'myth-jadhima',
  'shiqq-satih': 'myth-shiqq-satih',
  'al-shiqq': 'myth-shiqq-satih',
  'kahana-arrafa': 'myth-shiqq-satih',
  nasanis: 'myth-nasanis',
  nasnas: 'myth-nasanis',
  'dhul-qarnayn': 'lf-dhul-qarnayn',
  sinbad: 'lf-sinbad',
  'sinbad-v1': 'lf-sinbad',
  'sinbad-v2': 'lf-sinbad',
  'sinbad-v3': 'lf-sinbad',
  'sinbad-v4': 'lf-sinbad',
  'sinbad-v5': 'lf-sinbad',
  'sinbad-v6': 'lf-sinbad',
  'sinbad-v7': 'lf-sinbad',
  antarah: 'myth-antarah',
  antara: 'myth-antarah',
  juha: 'myth-juha',
};

/**
 * Retrieve deep story by myth or longform ID (stories.json keys use canonical myth-* / lf-* ids)
 */
export function getDeepStory(id: string): DeepStory | undefined {
  if (!id) return undefined;
  if (DEEP_STORIES[id]) return DEEP_STORIES[id];
  if (ID_ALIASES[id] && DEEP_STORIES[ID_ALIASES[id]]) {
    return DEEP_STORIES[ID_ALIASES[id]];
  }
  const canonicalMyth = id.startsWith('myth-') ? id : `myth-${id}`;
  if (DEEP_STORIES[canonicalMyth]) return DEEP_STORIES[canonicalMyth];
  const canonicalLf = id.startsWith('lf-') ? id : `lf-${id}`;
  if (DEEP_STORIES[canonicalLf]) return DEEP_STORIES[canonicalLf];
  const stripped = id.replace(/^myth-/, '').replace(/^lf-/, '');
  if (ID_ALIASES[stripped] && DEEP_STORIES[ID_ALIASES[stripped]]) {
    return DEEP_STORIES[ID_ALIASES[stripped]];
  }
  return undefined;
}

/**
 * Check if a myth entry has a full deep story available (with chapters)
 */
export function hasDeepStory(id: string): boolean {
  const story = getDeepStory(id);
  return Boolean(story && story.chapters && story.chapters.length > 0);
}
