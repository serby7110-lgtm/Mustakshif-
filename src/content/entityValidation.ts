/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Development-only & CI validation across entities.json, id-redirects.json,
 * glossary.json, story entityIds, image uniqueness/hashes, place-vs-creature
 * separation, near-identical text detection, unreplaced keys, and 4-language translations.
 */

import type { AppLang } from '../i18n';
import entitiesJson from './entities.json';
import idRedirectsJson from './id-redirects.json';
import imageHashesJson from './entityImageHashes.json';
import glossaryJson from './glossary.json';
import mythsJson from '../../app/src/main/assets/content/myths.json';
import longFormJson from '../../app/src/main/assets/content/longform.json';
import storiesJson from '../../app/src/main/assets/content/stories.json';
import azamaJson from '../../app/src/main/assets/content/azama.json';
import civilizationsJson from '../data/civilizations.json';
import enContent from './en.json';
import idContent from './id.json';
import thContent from './th.json';
import arLocale from '../locales/ar.json';
import enLocale from '../locales/en.json';
import idLocale from '../locales/id.json';
import thLocale from '../locales/th.json';
import sinbadMetaJson from './stories/sinbad/meta.json';
import sinbadArJson from './stories/sinbad/ar.json';
import sinbadEnJson from './stories/sinbad/en.json';
import sinbadIdJson from './stories/sinbad/id.json';
import sinbadThJson from './stories/sinbad/th.json';
import antarahMetaJson from './stories/antarah/meta.json';
import antarahArJson from './stories/antarah/ar.json';
import antarahEnJson from './stories/antarah/en.json';
import antarahIdJson from './stories/antarah/id.json';
import antarahThJson from './stories/antarah/th.json';
import cityOfBrassMetaJson from './stories/city-of-brass/meta.json';
import cityOfBrassArJson from './stories/city-of-brass/ar.json';
import cityOfBrassEnJson from './stories/city-of-brass/en.json';
import cityOfBrassIdJson from './stories/city-of-brass/id.json';
import cityOfBrassThJson from './stories/city-of-brass/th.json';
import zohraMetaJson from './stories/zohra-and-the-ghoula/meta.json';
import zohraArJson from './stories/zohra-and-the-ghoula/ar.json';
import zohraEnJson from './stories/zohra-and-the-ghoula/en.json';
import zohraIdJson from './stories/zohra-and-the-ghoula/id.json';
import zohraThJson from './stories/zohra-and-the-ghoula/th.json';
import sabaMaribMetaJson from './stories/saba-marib/meta.json';
import sabaMaribArJson from './stories/saba-marib/ar.json';
import sabaMaribEnJson from './stories/saba-marib/en.json';
import sabaMaribIdJson from './stories/saba-marib/id.json';
import sabaMaribThJson from './stories/saba-marib/th.json';
import samawalMetaJson from './stories/samawal/meta.json';
import samawalArJson from './stories/samawal/ar.json';
import samawalEnJson from './stories/samawal/en.json';
import samawalIdJson from './stories/samawal/id.json';
import samawalThJson from './stories/samawal/th.json';
import amrMetaJson from './stories/amr/meta.json';
import amrArJson from './stories/amr/ar.json';
import amrEnJson from './stories/amr/en.json';
import amrIdJson from './stories/amr/id.json';
import amrThJson from './stories/amr/th.json';
import hubalStoryMetaJson from './stories/hubal-story/meta.json';
import hubalStoryArJson from './stories/hubal-story/ar.json';
import hubalStoryEnJson from './stories/hubal-story/en.json';
import hubalStoryIdJson from './stories/hubal-story/id.json';
import hubalStoryThJson from './stories/hubal-story/th.json';
import alLatMetaJson from './stories/al-lat/meta.json';
import alLatArJson from './stories/al-lat/ar.json';
import alLatEnJson from './stories/al-lat/en.json';
import alLatIdJson from './stories/al-lat/id.json';
import alLatThJson from './stories/al-lat/th.json';
import { PUBLIC_DOMAIN_STORIES } from './publicDomainStories';
import { CREATURES_CATALOG } from './creaturesCatalog';
import {
  collectNormalizedNames,
  normalizeEntityName,
  normalizeImagePath,
  type EntityRecord,
  type EntityType,
} from './entities';
import { resolveStoryCoverImage, getExpectedStoryCoverPaths } from './storyCovers';
import { toFullResolutionImageUrl } from '../utils/imageViewerUtils';

export interface DuplicateImageIssue {
  kind: 'same-path' | 'same-hash' | 'place-creature-overlap';
  key: string;
  entityIds: string[];
}

export interface RedirectCollisionIssue {
  id: string;
  redirectsTo: string;
}

export interface DuplicateNameAliasIssue {
  type: EntityType;
  normalizedName: string;
  entityIds: string[];
}

export interface MissingImageFileIssue {
  source: 'entity' | 'publicDomain';
  id: string;
  image: string;
}

export interface MissingStoryCoverIssue {
  id: string;
  title: string;
  source: 'modular' | 'publicDomain' | 'myth';
  expectedCardPath: string;
  expectedFullPath: string;
  reason: 'missing-cover' | 'missing-file';
}

export interface MissingStoryEntityIssue {
  storyId: string;
  entityId: string;
  source: 'stories' | 'longform' | 'publicDomain' | 'modularStory';
}

export interface EntityWithoutImageIssue {
  id: string;
  type: EntityType;
  name: string;
}

export interface MissingTranslationIssue {
  source: 'entity' | 'myth' | 'civilization';
  id: string;
  lang: AppLang;
  missingFields: string[];
}

export interface NearIdenticalTextIssue {
  sourceA: string;
  idA: string;
  sourceB: string;
  idB: string;
  similarity: number;
  preview: string;
}

export interface UnreplacedKeyIssue {
  source: string;
  key: string;
  sample: string;
  reason: 'template-placeholder' | 'dotted-key' | 'unbalanced-braces';
}

export interface GlossaryMismatchIssue {
  source: string;
  id: string;
  lang: AppLang;
  current: string;
  disallowedVariant: string;
  canonical: string;
}

export interface StoryTranslationWarningIssue {
  source: 'modular-chapter' | 'identical-to-arabic';
  storyId: string;
  lang: AppLang;
  detail: string;
}

export interface DuplicateStorySectionIssue {
  storyId: string;
  lang: AppLang;
  kind: 'duplicate-section-title' | 'duplicate-section-text';
  sections: [string, string];
  preview: string;
}

export interface RuntimeDuplicateSectionIssue {
  entryId: string;
  lang: AppLang;
  duplicateTitles: string[];
  detectedAt: string;
}

export interface EntityValidationReport {
  isHealthy: boolean;
  hasErrors: boolean;
  hasWarnings: boolean;
  summary: {
    totalEntities: number;
    totalStoriesChecked: number;
    duplicateEntityIdsCount: number;
    redirectCollisionsCount: number;
    duplicateNameAliasesCount: number;
    duplicateImagesCount: number;
    missingImageFilesCount: number;
    missingFullImageFilesCount: number;
    missingStoryCoversCount: number;
    missingStoryEntityIdsCount: number;
    entitiesWithoutImageCount: number;
    missingTranslationKeysCount: number;
    nearIdenticalTextsCount: number;
    unreplacedKeysCount: number;
    glossaryMismatchesCount: number;
    storyTranslationWarningsCount: number;
    duplicateStorySectionsCount: number;
  };
  duplicateEntityIds: string[];
  redirectCollisions: RedirectCollisionIssue[];
  duplicateNameAliases: DuplicateNameAliasIssue[];
  duplicateImages: DuplicateImageIssue[];
  missingImageFiles: MissingImageFileIssue[];
  missingFullImageFiles: MissingImageFileIssue[];
  missingStoryCovers: MissingStoryCoverIssue[];
  missingStoryEntityIds: MissingStoryEntityIssue[];
  entitiesWithoutImage: EntityWithoutImageIssue[];
  missingTranslationKeys: MissingTranslationIssue[];
  nearIdenticalTexts: NearIdenticalTextIssue[];
  unreplacedKeys: UnreplacedKeyIssue[];
  glossaryMismatches: GlossaryMismatchIssue[];
  storyTranslationWarnings: StoryTranslationWarningIssue[];
  duplicateStorySections: DuplicateStorySectionIssue[];
}

export interface GlossaryTerm {
  id: string;
  canonical: Record<AppLang, string>;
  disallowedPrimaryVariants?: Partial<Record<AppLang, string[]>>;
}

export interface ValidationInput {
  entities: EntityRecord[];
  idRedirects: Record<string, string>;
  imageHashes: Record<string, string>;
  glossary: { terms: GlossaryTerm[] };
  stories: Record<string, { entityIds?: string[]; chapters?: Array<{ title?: string; text?: string }> }>;
  longForm: Array<{
    id: string;
    entityIds?: string[];
    mergedInto?: string;
    chapters?: Array<{ id?: string; title?: string; paragraphs?: string[] }>;
  }>;
  publicDomainStories: Array<{
    id: string;
    image?: string;
    entityIds?: string[];
    title?: Partial<Record<AppLang, string>>;
    summary?: Partial<Record<AppLang, string>>;
    text?: Partial<Record<AppLang, string[]>>;
  }>;
  modularStories: Array<{
    id: string;
    image?: string;
    titles?: Partial<Record<AppLang, string>>;
    chapters?: Array<{ id: string; entityIds?: string[] }>;
    bundles?: Partial<Record<AppLang, { chapters?: Record<string, { title?: string; content?: Array<{ text?: string }> }> }>>;
  }>;
  myths: Array<{
    id: string;
    name?: string;
    heroImage?: string;
    summary?: string;
    body?: string[];
    mythTradition?: string;
    mythAnalysis?: string;
    mergedInto?: string;
  }>;
  civilizations: Array<{
    id: string;
    name?: string;
    historianNote?: string;
    traditionView?: string;
    archaeologyView?: string;
    chapters?: Array<{ title?: string; text?: string }>;
  }>;
  azama: Array<{ id: string; title?: string; quote?: string; note?: string }>;
  translations: Record<
    'en' | 'id' | 'th',
    {
      myths?: Record<string, Record<string, unknown>>;
      civilizations?: Record<string, Record<string, unknown>>;
      stories?: Record<string, Record<string, unknown>>;
    }
  >;
  locales: Record<AppLang, Record<string, unknown>>;
  skipHeavyTextChecks?: boolean;
}

export const RUNTIME_SECTION_WARNING_EVENT = 'mustakshif:section-warning';
const RUNTIME_SECTION_WARNING_STORAGE_KEY = 'mustakshif:runtime-section-warnings';
const runtimeSectionWarningsMap = new Map<string, RuntimeDuplicateSectionIssue>();

export function findDuplicateSectionTitles(titles: string[]): string[] {
  const counts = new Map<string, { label: string; count: number }>();
  for (const rawTitle of titles) {
    const cleaned = rawTitle.replace(/\s+/g, ' ').trim();
    if (!cleaned) continue;
    const norm = normalizeEntityName(cleaned);
    if (!norm) continue;
    const entry = counts.get(norm);
    if (entry) {
      entry.count += 1;
    } else {
      counts.set(norm, { label: cleaned, count: 1 });
    }
  }
  return Array.from(counts.values())
    .filter((item) => item.count > 1)
    .map((item) => item.label);
}

function syncRuntimeWarningsToSessionStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const list = Array.from(runtimeSectionWarningsMap.values());
    window.sessionStorage?.setItem(RUNTIME_SECTION_WARNING_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
  window.dispatchEvent(new CustomEvent(RUNTIME_SECTION_WARNING_EVENT));
}

export function recordRuntimeDuplicateSectionWarning(
  issue: Omit<RuntimeDuplicateSectionIssue, 'detectedAt'>
): void {
  const key = `${issue.entryId}::${issue.lang}`;
  runtimeSectionWarningsMap.set(key, {
    ...issue,
    detectedAt: new Date().toISOString(),
  });
  syncRuntimeWarningsToSessionStorage();
}

export function clearRuntimeDuplicateSectionWarning(entryId: string, lang?: AppLang): void {
  let removed = false;
  if (lang) {
    removed = runtimeSectionWarningsMap.delete(`${entryId}::${lang}`);
  } else {
    for (const key of Array.from(runtimeSectionWarningsMap.keys())) {
      if (key.startsWith(`${entryId}::`)) {
        runtimeSectionWarningsMap.delete(key);
        removed = true;
      }
    }
  }
  if (removed) {
    syncRuntimeWarningsToSessionStorage();
  }
}

export function getRuntimeDuplicateSectionWarnings(): RuntimeDuplicateSectionIssue[] {
  if (runtimeSectionWarningsMap.size === 0 && typeof window !== 'undefined') {
    try {
      const raw = window.sessionStorage?.getItem(RUNTIME_SECTION_WARNING_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as RuntimeDuplicateSectionIssue[];
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (item?.entryId && item?.lang && Array.isArray(item.duplicateTitles)) {
              runtimeSectionWarningsMap.set(`${item.entryId}::${item.lang}`, item);
            }
          }
        }
      }
    } catch {
      // Ignore malformed sessionStorage
    }
  }
  return Array.from(runtimeSectionWarningsMap.values());
}

const LANGS: AppLang[] = ['ar', 'en', 'id', 'th'];
const NON_AR_LANGS: Array<'en' | 'id' | 'th'> = ['en', 'id', 'th'];

function normalizeTextForComparison(text: string): string {
  return normalizeEntityName(
    text
      .replace(/[.,،؛:!?؟«»"\-—–()[\]{}]/g, ' ')
      .replace(/\s+/g, ' ')
  );
}

function makeShingles(normalizedText: string): Set<string> {
  const words = normalizedText.split(/\s+/).filter(Boolean);
  const shingles = new Set<string>();
  if (words.length < 3) {
    if (normalizedText) shingles.add(normalizedText);
    return shingles;
  }
  for (let i = 0; i <= words.length - 3; i += 1) {
    shingles.add(`${words[i]} ${words[i + 1]} ${words[i + 2]}`);
  }
  return shingles;
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  const [smaller, larger] = a.size <= b.size ? [a, b] : [b, a];
  for (const item of smaller) {
    if (larger.has(item)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesDisallowedVariant(text: string, variant: string, lang: AppLang): boolean {
  const trimmedText = text.trim();
  const trimmedVariant = variant.trim();
  if (!trimmedText || !trimmedVariant) return false;
  if (lang === 'th' || lang === 'ar') {
    return trimmedText.includes(trimmedVariant);
  }
  const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegExp(trimmedVariant.toLowerCase())}($|[^a-z0-9])`, 'i');
  return pattern.test(trimmedText.toLowerCase());
}

function inspectStringsForUnreplacedKeys(
  node: unknown,
  source: string,
  pathPrefix: string,
  allowTemplateVars: boolean,
  out: UnreplacedKeyIssue[]
): void {
  if (typeof node === 'string') {
    const val = node.trim();
    if (!val) return;
    const openCount = (val.match(/\{\{/g) ?? []).length;
    const closeCount = (val.match(/\}\}/g) ?? []).length;
    if (openCount !== closeCount) {
      out.push({
        source,
        key: pathPrefix,
        sample: val.slice(0, 80),
        reason: 'unbalanced-braces',
      });
      return;
    }
    if (!allowTemplateVars && /\{\{[^}]+\}\}/.test(val)) {
      out.push({
        source,
        key: pathPrefix,
        sample: val.slice(0, 80),
        reason: 'template-placeholder',
      });
      return;
    }
    if (/^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9_-]*)+$/.test(val)) {
      out.push({
        source,
        key: pathPrefix,
        sample: val.slice(0, 80),
        reason: 'dotted-key',
      });
    }
    return;
  }
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i += 1) {
      inspectStringsForUnreplacedKeys(node[i], source, `${pathPrefix}[${i}]`, allowTemplateVars, out);
    }
    return;
  }
  if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      inspectStringsForUnreplacedKeys(v, source, pathPrefix ? `${pathPrefix}.${k}` : k, allowTemplateVars, out);
    }
  }
}

export function validateEntitiesAndContent(overrides?: Partial<ValidationInput>): EntityValidationReport {
  const isSyntheticOverride = Boolean(overrides && Object.keys(overrides).length > 0);

  const entities = overrides?.entities ?? (entitiesJson as unknown as EntityRecord[]);
  const idRedirects = overrides?.idRedirects ?? (idRedirectsJson as Record<string, string>);
  const imageHashes = overrides?.imageHashes ?? (imageHashesJson as Record<string, string>);
  const glossary = overrides?.glossary ?? (glossaryJson as unknown as { terms: GlossaryTerm[] });
  const stories =
    overrides?.stories ??
    (storiesJson as unknown as ValidationInput['stories']);
  const longForm =
    overrides?.longForm ??
    (longFormJson as unknown as ValidationInput['longForm']);
  const publicDomainStories =
    overrides?.publicDomainStories ??
    (PUBLIC_DOMAIN_STORIES as unknown as ValidationInput['publicDomainStories']);
  const modularStories: ValidationInput['modularStories'] =
    overrides?.modularStories ?? [
      {
        id: 'sinbad',
        image: resolveStoryCoverImage('sinbad', '/images/entities/sinbad.webp', imageHashes),
        titles: (sinbadMetaJson as { titles?: Partial<Record<AppLang, string>> }).titles,
        chapters: (sinbadMetaJson as { chapters?: Array<{ id: string; entityIds?: string[] }> }).chapters,
        bundles: {
          ar: sinbadArJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string }> }> },
          en: sinbadEnJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string }> }> },
          id: sinbadIdJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string }> }> },
          th: sinbadThJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string }> }> },
        },
      },
      {
        id: 'antarah',
        image: resolveStoryCoverImage('antarah', '/images/entities/antarah.webp', imageHashes),
        titles: (antarahMetaJson as { titles?: Partial<Record<AppLang, string>> }).titles,
        chapters: (antarahMetaJson as { chapters?: Array<{ id: string; entityIds?: string[] }> }).chapters,
        bundles: {
          ar: antarahArJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string }> }> },
          en: antarahEnJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string }> }> },
          id: antarahIdJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string }> }> },
          th: antarahThJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string }> }> },
        },
      },
      {
        id: 'city-of-brass',
        image: resolveStoryCoverImage('city-of-brass', '/images/entities/city-of-brass.webp', imageHashes),
        titles: (cityOfBrassMetaJson as { titles?: Partial<Record<AppLang, string>> }).titles,
        chapters: (cityOfBrassMetaJson as { chapters?: Array<{ id: string; entityIds?: string[] }> }).chapters,
        bundles: {
          ar: cityOfBrassArJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string }> }> },
          en: cityOfBrassEnJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string }> }> },
          id: cityOfBrassIdJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string }> }> },
          th: cityOfBrassThJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string }> }> },
        },
      },
      {
        id: 'zohra-and-the-ghoula',
        image: resolveStoryCoverImage('zohra-and-the-ghoula', '/images/stories/zohra-and-the-ghoula.webp', imageHashes),
        titles: (zohraMetaJson as { titles?: Partial<Record<AppLang, string>> }).titles,
        chapters: (zohraMetaJson as { chapters?: Array<{ id: string; entityIds?: string[] }> }).chapters,
        bundles: {
          ar: zohraArJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string }> }> },
          en: zohraEnJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string }> }> },
          id: zohraIdJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string }> }> },
          th: zohraThJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string }> }> },
        },
      },
      {
        id: 'saba-marib',
        image: resolveStoryCoverImage('saba-marib', '', imageHashes),
        titles: (sabaMaribMetaJson as { titles?: Partial<Record<AppLang, string>> }).titles,
        chapters: (sabaMaribMetaJson as { chapters?: Array<{ id: string; entityIds?: string[] }> }).chapters,
        bundles: {
          ar: sabaMaribArJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string; lines?: string[] }> }> },
          en: sabaMaribEnJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string; lines?: string[] }> }> },
          id: sabaMaribIdJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string; lines?: string[] }> }> },
          th: sabaMaribThJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string; lines?: string[] }> }> },
        },
      },
      {
        id: 'samawal',
        image: resolveStoryCoverImage('samawal', '/images/stories/samawal.webp', imageHashes),
        titles: (samawalMetaJson as { titles?: Partial<Record<AppLang, string>> }).titles,
        chapters: (samawalMetaJson as { chapters?: Array<{ id: string; entityIds?: string[] }> }).chapters,
        bundles: {
          ar: samawalArJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string; lines?: string[] }> }> },
          en: samawalEnJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string; lines?: string[] }> }> },
          id: samawalIdJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string; lines?: string[] }> }> },
          th: samawalThJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string; lines?: string[] }> }> },
        },
      },
      {
        id: 'amr',
        image: resolveStoryCoverImage('amr', '/images/stories/amr.webp', imageHashes),
        titles: (amrMetaJson as { titles?: Partial<Record<AppLang, string>> }).titles,
        chapters: (amrMetaJson as { chapters?: Array<{ id: string; entityIds?: string[] }> }).chapters,
        bundles: {
          ar: amrArJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string; lines?: string[] }> }> },
          en: amrEnJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string; lines?: string[] }> }> },
          id: amrIdJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string; lines?: string[] }> }> },
          th: amrThJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string; lines?: string[] }> }> },
        },
      },
      {
        id: 'hubal-story',
        image: resolveStoryCoverImage('hubal-story', '/images/stories/hubal-story.webp', imageHashes),
        titles: (hubalStoryMetaJson as { titles?: Partial<Record<AppLang, string>> }).titles,
        chapters: (hubalStoryMetaJson as { chapters?: Array<{ id: string; entityIds?: string[] }> }).chapters,
        bundles: {
          ar: hubalStoryArJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string; lines?: string[] }> }> },
          en: hubalStoryEnJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string; lines?: string[] }> }> },
          id: hubalStoryIdJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string; lines?: string[] }> }> },
          th: hubalStoryThJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string; lines?: string[] }> }> },
        },
      },
      {
        id: 'al-lat',
        image: '',
        titles: (alLatMetaJson as { titles?: Partial<Record<AppLang, string>> }).titles,
        chapters: (alLatMetaJson as { chapters?: Array<{ id: string; entityIds?: string[] }> }).chapters,
        bundles: {
          ar: alLatArJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string; lines?: string[] }> }> },
          en: alLatEnJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string; lines?: string[] }> }> },
          id: alLatIdJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string; lines?: string[] }> }> },
          th: alLatThJson as unknown as { chapters?: Record<string, { title?: string; content?: Array<{ text?: string; lines?: string[] }> }> },
        },
      },
    ];
  const myths = overrides?.myths ?? (mythsJson as unknown as ValidationInput['myths']);
  const civilizations =
    overrides?.civilizations ?? (civilizationsJson as unknown as ValidationInput['civilizations']);
  const azama = overrides?.azama ?? (azamaJson as unknown as ValidationInput['azama']);
  const translations = overrides?.translations ?? {
    en: enContent as unknown as ValidationInput['translations']['en'],
    id: idContent as unknown as ValidationInput['translations']['id'],
    th: thContent as unknown as ValidationInput['translations']['th'],
  };
  const locales = overrides?.locales ?? {
    ar: arLocale as unknown as Record<string, unknown>,
    en: enLocale as unknown as Record<string, unknown>,
    id: idLocale as unknown as Record<string, unknown>,
    th: thLocale as unknown as Record<string, unknown>,
  };

  // 1. Duplicate entity IDs & redirect collisions
  const seenEntityIds = new Set<string>();
  const duplicateEntityIdSet = new Set<string>();
  const redirectCollisions: RedirectCollisionIssue[] = [];

  for (const entity of entities) {
    const id = entity?.id?.trim();
    if (!id) continue;
    if (seenEntityIds.has(id)) {
      duplicateEntityIdSet.add(id);
    } else {
      seenEntityIds.add(id);
    }
    if (Object.prototype.hasOwnProperty.call(idRedirects, id)) {
      redirectCollisions.push({ id, redirectsTo: idRedirects[id] });
    }
  }
  const duplicateEntityIds = Array.from(duplicateEntityIdSet);

  // 1b. Same-type normalized name/alias collisions across languages
  const nameKeyMap = new Map<string, { type: EntityType; normalizedName: string; ids: Set<string> }>();
  for (const entity of entities) {
    if (!entity?.id) continue;
    for (const normName of collectNormalizedNames(entity)) {
      const compositeKey = `${entity.type}::${normName}`;
      const bucket = nameKeyMap.get(compositeKey);
      if (bucket) {
        bucket.ids.add(entity.id);
      } else {
        nameKeyMap.set(compositeKey, {
          type: entity.type,
          normalizedName: normName,
          ids: new Set([entity.id]),
        });
      }
    }
  }
  const duplicateNameAliases: DuplicateNameAliasIssue[] = [];
  for (const bucket of nameKeyMap.values()) {
    if (bucket.ids.size > 1) {
      duplicateNameAliases.push({
        type: bucket.type,
        normalizedName: bucket.normalizedName,
        entityIds: Array.from(bucket.ids),
      });
    }
  }

  // 2. Duplicate image paths / hashes, place-vs-creature separation, missing image files, imageless entities
  interface ImageHolder {
    id: string;
    kind: EntityType | 'story';
    image: string;
  }
  const pathGroups = new Map<string, ImageHolder[]>();
  const hashGroups = new Map<string, ImageHolder[]>();
  const entitiesWithoutImage: EntityWithoutImageIssue[] = [];
  const missingImageFiles: MissingImageFileIssue[] = [];
  const missingFullImageFiles: MissingImageFileIssue[] = [];
  const knownImageKeys = Object.keys(imageHashes);
  const shouldCheckImageHashes = knownImageKeys.length > 0 && (!isSyntheticOverride || Boolean(overrides?.imageHashes));

  for (const entity of entities) {
    const imgPath = normalizeImagePath(entity.image);
    if (!imgPath) {
      entitiesWithoutImage.push({
        id: entity.id,
        type: entity.type,
        name: entity.name?.en || entity.name?.ar || entity.id,
      });
      continue;
    }

    if (knownImageKeys.length > 0 && !isSyntheticOverride && !imageHashes[imgPath]) {
      missingImageFiles.push({ source: 'entity', id: entity.id, image: imgPath });
    }

    if (shouldCheckImageHashes) {
      const fullImgPath = toFullResolutionImageUrl(imgPath);
      if (fullImgPath && !imageHashes[fullImgPath]) {
        missingFullImageFiles.push({ source: 'entity', id: entity.id, image: fullImgPath });
      }
    }

    const holder: ImageHolder = { id: entity.id, kind: entity.type, image: imgPath };
    const byPath = pathGroups.get(imgPath) ?? [];
    byPath.push(holder);
    pathGroups.set(imgPath, byPath);

    const hash = imageHashes[imgPath];
    if (hash) {
      const byHash = hashGroups.get(hash) ?? [];
      byHash.push(holder);
      hashGroups.set(hash, byHash);
    }
  }

  const missingStoryCovers: MissingStoryCoverIssue[] = [];

  for (const mod of modularStories) {
    const expected = getExpectedStoryCoverPaths(mod.id);
    const imgPath = normalizeImagePath(mod.image ?? '');
    const title = mod.titles?.ar || mod.titles?.en || mod.id;
    if (!imgPath) {
      missingStoryCovers.push({
        id: mod.id,
        title,
        source: 'modular',
        expectedCardPath: expected.cardPath,
        expectedFullPath: expected.fullPath,
        reason: 'missing-cover',
      });
      continue;
    }
    if (knownImageKeys.length > 0 && !isSyntheticOverride && !imageHashes[imgPath]) {
      missingStoryCovers.push({
        id: mod.id,
        title,
        source: 'modular',
        expectedCardPath: expected.cardPath,
        expectedFullPath: expected.fullPath,
        reason: 'missing-file',
      });
    }
  }

  for (const pd of publicDomainStories) {
    const expected = getExpectedStoryCoverPaths(pd.id);
    const imgPath = normalizeImagePath(pd.image);
    const title = pd.title?.ar || pd.title?.en || pd.id;
    if (!imgPath) {
      missingStoryCovers.push({
        id: pd.id,
        title,
        source: 'publicDomain',
        expectedCardPath: expected.cardPath,
        expectedFullPath: expected.fullPath,
        reason: 'missing-cover',
      });
      continue;
    }
    if (knownImageKeys.length > 0 && !isSyntheticOverride && !imageHashes[imgPath]) {
      missingImageFiles.push({ source: 'publicDomain', id: pd.id, image: imgPath });
      missingStoryCovers.push({
        id: pd.id,
        title,
        source: 'publicDomain',
        expectedCardPath: expected.cardPath,
        expectedFullPath: expected.fullPath,
        reason: 'missing-file',
      });
    }
    const holder: ImageHolder = { id: pd.id, kind: 'story', image: imgPath };
    const byPath = pathGroups.get(imgPath) ?? [];
    byPath.push(holder);
    pathGroups.set(imgPath, byPath);

    const hash = imageHashes[imgPath];
    if (hash) {
      const byHash = hashGroups.get(hash) ?? [];
      byHash.push(holder);
      hashGroups.set(hash, byHash);
    }
  }

  if (!isSyntheticOverride) {
    for (const myth of myths) {
      if (myth.mergedInto) continue;
      const imgPath = normalizeImagePath(myth.heroImage);
      if (!imgPath) {
        const expected = getExpectedStoryCoverPaths(myth.id);
        missingStoryCovers.push({
          id: myth.id,
          title: myth.name || myth.id,
          source: 'myth',
          expectedCardPath: expected.cardPath,
          expectedFullPath: expected.fullPath,
          reason: 'missing-cover',
        });
      }
    }
  }

  const duplicateImages: DuplicateImageIssue[] = [];
  for (const [imgPath, group] of pathGroups.entries()) {
    if (group.length > 1) {
      const hasPlace = group.some((e) => e.kind === 'place');
      const hasCreature = group.some((e) => e.kind === 'creature');
      duplicateImages.push({
        kind: hasPlace && hasCreature ? 'place-creature-overlap' : 'same-path',
        key: imgPath,
        entityIds: group.map((e) => e.id),
      });
    }
  }

  for (const [hash, group] of hashGroups.entries()) {
    if (group.length > 1) {
      const distinctPaths = new Set(group.map((e) => e.image));
      if (distinctPaths.size > 1) {
        const hasPlace = group.some((e) => e.kind === 'place');
        const hasCreature = group.some((e) => e.kind === 'creature');
        duplicateImages.push({
          kind: hasPlace && hasCreature ? 'place-creature-overlap' : 'same-hash',
          key: hash,
          entityIds: group.map((e) => e.id),
        });
      }
    }
  }

  // 3. Missing / non-existent entityIds in stories (legacy, longform, public-domain, modular)
  const missingStoryEntityIds: MissingStoryEntityIssue[] = [];
  let totalStoriesChecked = 0;

  for (const [storyId, story] of Object.entries(stories)) {
    totalStoriesChecked += 1;
    for (const entityId of story?.entityIds ?? []) {
      const resolvedId = idRedirects[entityId] ?? entityId;
      if (!seenEntityIds.has(entityId) && !seenEntityIds.has(resolvedId)) {
        missingStoryEntityIds.push({ storyId, entityId, source: 'stories' });
      }
    }
  }

  for (const lf of longForm) {
    totalStoriesChecked += 1;
    for (const entityId of lf?.entityIds ?? []) {
      const resolvedId = idRedirects[entityId] ?? entityId;
      if (!seenEntityIds.has(entityId) && !seenEntityIds.has(resolvedId)) {
        missingStoryEntityIds.push({ storyId: lf.id, entityId, source: 'longform' });
      }
    }
  }

  for (const pd of publicDomainStories) {
    totalStoriesChecked += 1;
    for (const entityId of pd?.entityIds ?? []) {
      const resolvedId = idRedirects[entityId] ?? entityId;
      if (!seenEntityIds.has(entityId) && !seenEntityIds.has(resolvedId)) {
        missingStoryEntityIds.push({ storyId: pd.id, entityId, source: 'publicDomain' });
      }
    }
  }

  for (const mod of modularStories) {
    totalStoriesChecked += 1;
    for (const ch of mod.chapters ?? []) {
      for (const entityId of ch.entityIds ?? []) {
        const resolvedId = idRedirects[entityId] ?? entityId;
        if (!seenEntityIds.has(entityId) && !seenEntityIds.has(resolvedId)) {
          missingStoryEntityIds.push({ storyId: `${mod.id}:${ch.id}`, entityId, source: 'modularStory' });
        }
      }
    }
  }

  // 4. Missing translation keys per language
  const missingTranslationKeys: MissingTranslationIssue[] = [];

  for (const entity of entities) {
    for (const lang of LANGS) {
      const val = entity.name?.[lang];
      if (typeof val !== 'string' || val.trim().length === 0) {
        missingTranslationKeys.push({
          source: 'entity',
          id: entity.id,
          lang,
          missingFields: ['name'],
        });
      }
    }
  }

  const publicDomainIds = new Set(publicDomainStories.map((s) => s.id));
  for (const lang of NON_AR_LANGS) {
    const trBundle = translations[lang];
    const mythTrMap = trBundle?.myths ?? {};
    const civTrMap = trBundle?.civilizations ?? {};

    for (const myth of myths) {
      if (publicDomainIds.has(myth.id)) continue;
      const tr = mythTrMap[myth.id];
      const missingFields: string[] = [];
      if (!tr) {
        missingFields.push('entry');
      } else {
        if (typeof tr.name !== 'string' || !tr.name.trim()) missingFields.push('name');
        if (typeof tr.summary !== 'string' || !tr.summary.trim()) missingFields.push('summary');
      }
      if (missingFields.length > 0) {
        missingTranslationKeys.push({
          source: 'myth',
          id: myth.id,
          lang,
          missingFields,
        });
      }
    }

    for (const civ of civilizations) {
      const tr = civTrMap[civ.id];
      const missingFields: string[] = [];
      if (!tr) {
        missingFields.push('entry');
      } else {
        if (typeof tr.name !== 'string' || !tr.name.trim()) missingFields.push('name');
      }
      if (missingFields.length > 0) {
        missingTranslationKeys.push({
          source: 'civilization',
          id: civ.id,
          lang,
          missingFields,
        });
      }
    }
  }

  // 5. Advisory: near-identical text blocks across different entries
  const nearIdenticalTexts: NearIdenticalTextIssue[] = [];
  if (!overrides?.skipHeavyTextChecks) {
    interface TextSample {
      source: string;
      id: string;
      canonicalGroup: string;
      raw: string;
      norm: string;
      shingles: Set<string>;
    }
    const samples: TextSample[] = [];
    const pushSample = (source: string, id: string, raw: unknown) => {
      if (typeof raw !== 'string') return;
      const norm = normalizeTextForComparison(raw);
      if (norm.length < 70) return;
      samples.push({
        source,
        id,
        canonicalGroup: idRedirects[id] ?? id,
        raw: raw.trim(),
        norm,
        shingles: makeShingles(norm),
      });
    };

    for (const myth of myths) {
      if (myth.mergedInto) continue;
      pushSample('myths', myth.id, `${myth.summary ?? ''} ${(myth.body ?? []).join(' ')}`);
    }
    for (const lf of longForm) {
      if (lf.mergedInto) continue;
      for (const ch of lf.chapters ?? []) {
        pushSample('longform', `${lf.id}#${ch.id ?? ''}`, (ch.paragraphs ?? []).join(' '));
      }
    }
    for (const pd of publicDomainStories) {
      pushSample('publicDomain', pd.id, (pd.text?.ar ?? []).join(' '));
    }
    for (const az of azama) {
      pushSample('azama', az.id, az.note ?? '');
      pushSample('azama-quote', az.id, az.quote ?? '');
    }
    for (const civ of civilizations) {
      pushSample('civilizations', civ.id, civ.historianNote ?? '');
    }

    // Compare samples with exact hash map + pairwise shingle Jaccard within same source or across sources
    const exactMap = new Map<string, TextSample>();
    const reportedPairs = new Set<string>();
    for (const s of samples) {
      const existing = exactMap.get(s.norm);
      if (existing && existing.canonicalGroup !== s.canonicalGroup && existing.id !== s.id) {
        const pairKey = [existing.id, s.id].sort().join('::');
        if (!reportedPairs.has(pairKey)) {
          reportedPairs.add(pairKey);
          nearIdenticalTexts.push({
            sourceA: existing.source,
            idA: existing.id,
            sourceB: s.source,
            idB: s.id,
            similarity: 1,
            preview: s.raw.slice(0, 80),
          });
        }
      } else if (!existing) {
        exactMap.set(s.norm, s);
      }
    }

    for (let i = 0; i < samples.length; i += 1) {
      for (let j = i + 1; j < samples.length; j += 1) {
        const a = samples[i];
        const b = samples[j];
        if (a.canonicalGroup === b.canonicalGroup || a.id === b.id) continue;
        // Skip fast if lengths differ dramatically
        const lenRatio = Math.min(a.norm.length, b.norm.length) / Math.max(a.norm.length, b.norm.length);
        if (lenRatio < 0.7) continue;
        const pairKey = [a.id, b.id].sort().join('::');
        if (reportedPairs.has(pairKey)) continue;
        const sim = jaccardSimilarity(a.shingles, b.shingles);
        if (sim >= 0.82) {
          reportedPairs.add(pairKey);
          nearIdenticalTexts.push({
            sourceA: a.source,
            idA: a.id,
            sourceB: b.source,
            idB: b.id,
            similarity: Number(sim.toFixed(2)),
            preview: a.raw.slice(0, 80),
          });
        }
      }
    }
  }

  // 6. Advisory: unreplaced keys / unbalanced braces / stray template placeholders
  const unreplacedKeys: UnreplacedKeyIssue[] = [];
  for (const lang of LANGS) {
    inspectStringsForUnreplacedKeys(locales[lang], `locales/${lang}.json`, '', true, unreplacedKeys);
  }
  for (const lang of NON_AR_LANGS) {
    inspectStringsForUnreplacedKeys(translations[lang], `content/${lang}.json`, '', false, unreplacedKeys);
  }
  inspectStringsForUnreplacedKeys(myths, 'myths.json', '', false, unreplacedKeys);
  inspectStringsForUnreplacedKeys(azama, 'azama.json', '', false, unreplacedKeys);
  inspectStringsForUnreplacedKeys(civilizations, 'civilizations.json', '', false, unreplacedKeys);

  // 7. Advisory: glossary mismatches across primary names/titles
  const glossaryMismatches: GlossaryMismatchIssue[] = [];
  const checkGlossaryText = (source: string, id: string, lang: AppLang, text: unknown) => {
    if (typeof text !== 'string' || !text.trim()) return;
    for (const term of glossary?.terms ?? []) {
      const disallowed = term.disallowedPrimaryVariants?.[lang] ?? [];
      for (const variant of disallowed) {
        if (matchesDisallowedVariant(text, variant, lang)) {
          glossaryMismatches.push({
            source,
            id,
            lang,
            current: text.slice(0, 80),
            disallowedVariant: variant,
            canonical: term.canonical[lang],
          });
        }
      }
    }
  };

  for (const entity of entities) {
    for (const lang of LANGS) {
      checkGlossaryText('entities.json', entity.id, lang, entity.name?.[lang]);
    }
  }
  for (const mod of modularStories) {
    for (const lang of LANGS) {
      checkGlossaryText(`stories/${mod.id}/meta.json`, mod.id, lang, mod.titles?.[lang]);
    }
  }
  for (const pd of publicDomainStories) {
    for (const lang of LANGS) {
      checkGlossaryText('publicDomainStories.ts', pd.id, lang, pd.title?.[lang]);
    }
  }
  if (!isSyntheticOverride) {
    for (const creature of CREATURES_CATALOG) {
      for (const lang of LANGS) {
        checkGlossaryText('creaturesCatalog.ts', creature.id, lang, creature.name?.[lang]);
      }
    }
  }
  for (const lang of NON_AR_LANGS) {
    const trBundle = translations[lang];
    for (const [mid, item] of Object.entries(trBundle?.myths ?? {})) {
      checkGlossaryText(`content/${lang}.json`, mid, lang, item?.name);
    }
    for (const [sid, item] of Object.entries(trBundle?.stories ?? {})) {
      checkGlossaryText(`content/${lang}.json#stories`, sid, lang, item?.title);
    }
  }

  // 8. Advisory: modular story chapters missing translations or non-AR fields identical to Arabic
  const storyTranslationWarnings: StoryTranslationWarningIssue[] = [];
  for (const mod of modularStories) {
    const arChapters = mod.bundles?.ar?.chapters ?? {};
    const expectedChapterIds = (mod.chapters ?? []).map((c) => c.id);
    const chapterHasBlocks = (ch: { title?: string; content?: unknown[]; parts?: Record<string, { content?: unknown[] }> } | undefined) =>
      Boolean(
        ch &&
          ch.title?.trim() &&
          ((Array.isArray(ch.content) && ch.content.length > 0) ||
            (ch.parts &&
              Object.values(ch.parts).some(
                (p) => Boolean(p && Array.isArray(p.content) && p.content.length > 0)
              )))
      );
    for (const lang of NON_AR_LANGS) {
      const langChapters = mod.bundles?.[lang]?.chapters ?? {};
      const missingCount = expectedChapterIds.filter((cid) => {
        const hasAr = Boolean(arChapters[cid]);
        return hasAr && !chapterHasBlocks(langChapters[cid]);
      }).length;
      if (missingCount > 0) {
        storyTranslationWarnings.push({
          source: 'modular-chapter',
          storyId: mod.id,
          lang,
          detail: `${missingCount}/${expectedChapterIds.length} chapters fall back to Arabic`,
        });
      }
    }
  }

  const mythById = new Map(myths.map((m) => [m.id, m]));
  for (const lang of NON_AR_LANGS) {
    const trMyths = translations[lang]?.myths ?? {};
    for (const [mid, tr] of Object.entries(trMyths)) {
      const base = mythById.get(mid);
      if (!base) continue;
      if (typeof tr?.name === 'string' && base.name && tr.name.trim() === base.name.trim()) {
        storyTranslationWarnings.push({
          source: 'identical-to-arabic',
          storyId: mid,
          lang,
          detail: 'name identical to Arabic source',
        });
      }
    }
  }

  // 9. Advisory: duplicate section titles or duplicated section text inside the same story (all 4 languages)
  const duplicateStorySections: DuplicateStorySectionIssue[] = [];
  const inspectWithinStorySections = (
    storyId: string,
    lang: AppLang,
    titles: Array<{ label: string; title: unknown }>,
    textBlocks: Array<{ label: string; raw: unknown }>
  ) => {
    const titleBuckets = new Map<string, { firstLabel: string; rawTitle: string }>();
    for (const item of titles) {
      if (typeof item.title !== 'string') continue;
      const cleaned = item.title.replace(/\s+/g, ' ').trim();
      const norm = normalizeEntityName(cleaned);
      if (!norm) continue;
      const existing = titleBuckets.get(norm);
      if (existing) {
        duplicateStorySections.push({
          storyId,
          lang,
          kind: 'duplicate-section-title',
          sections: [existing.firstLabel, item.label],
          preview: cleaned.slice(0, 80),
        });
      } else {
        titleBuckets.set(norm, { firstLabel: item.label, rawTitle: cleaned });
      }
    }

    const normalizedBlocks: Array<{
      label: string;
      raw: string;
      norm: string;
      shingles: Set<string>;
    }> = [];
    for (const block of textBlocks) {
      if (typeof block.raw !== 'string') continue;
      const trimmed = block.raw.trim();
      const norm = normalizeTextForComparison(trimmed);
      if (norm.length < 40) continue;
      normalizedBlocks.push({
        label: block.label,
        raw: trimmed,
        norm,
        shingles: makeShingles(norm),
      });
    }

    for (let i = 0; i < normalizedBlocks.length; i += 1) {
      for (let j = i + 1; j < normalizedBlocks.length; j += 1) {
        const a = normalizedBlocks[i];
        const b = normalizedBlocks[j];
        const exact = a.norm === b.norm;
        let isNearDup = exact;
        if (!isNearDup) {
          const lenRatio = Math.min(a.norm.length, b.norm.length) / Math.max(a.norm.length, b.norm.length);
          if (lenRatio >= 0.8) {
            isNearDup = jaccardSimilarity(a.shingles, b.shingles) >= 0.9;
          }
        }
        if (isNearDup) {
          duplicateStorySections.push({
            storyId,
            lang,
            kind: 'duplicate-section-text',
            sections: [a.label, b.label],
            preview: a.raw.slice(0, 80),
          });
        }
      }
    }
  };

  for (const myth of myths) {
    if (myth.mergedInto) continue;
    inspectWithinStorySections(
      myth.id,
      'ar',
      [],
      [
        { label: 'summary', raw: myth.summary ?? '' },
        { label: 'body', raw: Array.isArray(myth.body) ? myth.body.join(' ') : '' },
        { label: 'mythTradition', raw: myth.mythTradition ?? '' },
        { label: 'mythAnalysis', raw: myth.mythAnalysis ?? '' },
      ]
    );
    for (const lang of NON_AR_LANGS) {
      const tr = translations[lang]?.myths?.[myth.id];
      if (!tr) continue;
      const trChapters = Array.isArray(tr.chapters)
        ? (tr.chapters as Array<{ id?: string; title?: string; paragraphs?: string[] }>)
        : [];
      inspectWithinStorySections(
        myth.id,
        lang,
        trChapters.map((ch, idx) => ({ label: `chapter[${idx}]`, title: ch?.title })),
        [
          { label: 'summary', raw: tr.summary ?? '' },
          { label: 'body', raw: Array.isArray(tr.body) ? (tr.body as string[]).join(' ') : '' },
          { label: 'mythTradition', raw: tr.mythTradition ?? '' },
          { label: 'mythAnalysis', raw: tr.mythAnalysis ?? '' },
          ...trChapters.map((ch, idx) => ({
            label: `chapter[${idx}]`,
            raw: Array.isArray(ch?.paragraphs) ? ch.paragraphs.join(' ') : '',
          })),
        ]
      );
    }
  }

  for (const lf of longForm) {
    if (lf.mergedInto) continue;
    const chapters = lf.chapters ?? [];
    inspectWithinStorySections(
      lf.id,
      'ar',
      chapters.map((ch, idx) => ({ label: `chapter[${idx}]`, title: ch?.title })),
      chapters.map((ch, idx) => ({
        label: `chapter[${idx}]`,
        raw: Array.isArray(ch?.paragraphs) ? ch.paragraphs.join(' ') : '',
      }))
    );
  }

  for (const [storyId, story] of Object.entries(stories)) {
    const chapters = story?.chapters ?? [];
    inspectWithinStorySections(
      storyId,
      'ar',
      chapters.map((ch, idx) => ({ label: `chapter[${idx}]`, title: ch?.title })),
      chapters.map((ch, idx) => ({ label: `chapter[${idx}]`, raw: ch?.text ?? '' }))
    );
    for (const lang of NON_AR_LANGS) {
      const trStory = translations[lang]?.stories?.[storyId];
      if (!trStory) continue;
      const trChapters = Array.isArray(trStory.chapters)
        ? (trStory.chapters as Array<{ title?: string; text?: string }>)
        : [];
      inspectWithinStorySections(
        storyId,
        lang,
        trChapters.map((ch, idx) => ({ label: `chapter[${idx}]`, title: ch?.title })),
        trChapters.map((ch, idx) => ({ label: `chapter[${idx}]`, raw: ch?.text ?? '' }))
      );
    }
  }

  for (const pd of publicDomainStories) {
    for (const lang of LANGS) {
      inspectWithinStorySections(
        pd.id,
        lang,
        [],
        [
          { label: 'summary', raw: pd.summary?.[lang] ?? '' },
          { label: 'text', raw: Array.isArray(pd.text?.[lang]) ? pd.text[lang]!.join(' ') : '' },
        ]
      );
    }
  }

  const flattenBlocksToText = (blocks: Array<{ text?: unknown; lines?: unknown }> | undefined): string =>
    Array.isArray(blocks)
      ? blocks
          .map((b) =>
            typeof b?.text === 'string'
              ? b.text
              : Array.isArray(b?.lines)
              ? (b.lines as unknown[]).filter((l): l is string => typeof l === 'string').join(' ')
              : ''
          )
          .join(' ')
      : '';

  for (const mod of modularStories) {
    for (const lang of LANGS) {
      const chMap = mod.bundles?.[lang]?.chapters ?? {};
      const entries = Object.entries(chMap) as Array<
        [
          string,
          {
            title?: string;
            content?: Array<{ text?: unknown; lines?: unknown }>;
            parts?: Record<string, { title?: string; content?: Array<{ text?: unknown; lines?: unknown }> }>;
          },
        ]
      >;
      const textBlocks: Array<{ label: string; raw: string }> = [];
      for (const [cid, ch] of entries) {
        if (Array.isArray(ch?.content) && ch.content.length > 0) {
          textBlocks.push({ label: `chapter:${cid}`, raw: flattenBlocksToText(ch.content) });
        } else if (ch?.parts) {
          for (const [pid, part] of Object.entries(ch.parts)) {
            textBlocks.push({
              label: `chapter:${cid}:${pid}`,
              raw: flattenBlocksToText(part?.content),
            });
          }
        }
      }
      inspectWithinStorySections(
        mod.id,
        lang,
        entries.map(([cid, ch]) => ({ label: `chapter:${cid}`, title: ch?.title })),
        textBlocks
      );
    }
  }

  for (const civ of civilizations) {
    const chapters = civ.chapters ?? [];
    inspectWithinStorySections(
      civ.id,
      'ar',
      chapters.map((ch, idx) => ({ label: `chapter[${idx}]`, title: ch?.title })),
      [
        { label: 'historianNote', raw: civ.historianNote ?? '' },
        { label: 'traditionView', raw: civ.traditionView ?? '' },
        { label: 'archaeologyView', raw: civ.archaeologyView ?? '' },
        ...chapters.map((ch, idx) => ({ label: `chapter[${idx}]`, raw: ch?.text ?? '' })),
      ]
    );
  }

  const hasErrors =
    duplicateEntityIds.length > 0 ||
    redirectCollisions.length > 0 ||
    duplicateNameAliases.length > 0 ||
    duplicateImages.length > 0 ||
    missingImageFiles.length > 0 ||
    missingStoryEntityIds.length > 0 ||
    missingTranslationKeys.length > 0;

  const hasWarnings =
    entitiesWithoutImage.length > 0 ||
    missingFullImageFiles.length > 0 ||
    missingStoryCovers.length > 0 ||
    nearIdenticalTexts.length > 0 ||
    unreplacedKeys.length > 0 ||
    glossaryMismatches.length > 0 ||
    storyTranslationWarnings.length > 0 ||
    duplicateStorySections.length > 0;

  return {
    isHealthy: !hasErrors && !hasWarnings,
    hasErrors,
    hasWarnings,
    summary: {
      totalEntities: entities.length,
      totalStoriesChecked,
      duplicateEntityIdsCount: duplicateEntityIds.length,
      redirectCollisionsCount: redirectCollisions.length,
      duplicateNameAliasesCount: duplicateNameAliases.length,
      duplicateImagesCount: duplicateImages.length,
      missingImageFilesCount: missingImageFiles.length,
      missingFullImageFilesCount: missingFullImageFiles.length,
      missingStoryCoversCount: missingStoryCovers.length,
      missingStoryEntityIdsCount: missingStoryEntityIds.length,
      entitiesWithoutImageCount: entitiesWithoutImage.length,
      missingTranslationKeysCount: missingTranslationKeys.length,
      nearIdenticalTextsCount: nearIdenticalTexts.length,
      unreplacedKeysCount: unreplacedKeys.length,
      glossaryMismatchesCount: glossaryMismatches.length,
      storyTranslationWarningsCount: storyTranslationWarnings.length,
      duplicateStorySectionsCount: duplicateStorySections.length,
    },
    duplicateEntityIds,
    redirectCollisions,
    duplicateNameAliases,
    duplicateImages,
    missingImageFiles,
    missingFullImageFiles,
    missingStoryCovers,
    missingStoryEntityIds,
    entitiesWithoutImage,
    missingTranslationKeys,
    nearIdenticalTexts,
    unreplacedKeys,
    glossaryMismatches,
    storyTranslationWarnings,
    duplicateStorySections,
  };
}
