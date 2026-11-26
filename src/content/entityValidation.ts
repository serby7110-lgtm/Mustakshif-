/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Development-only & CI validation across entities.json, story entityIds,
 * image uniqueness/hashes, place-vs-creature separation, and 4-language translations.
 */

import type { AppLang } from '../i18n';
import entitiesJson from './entities.json';
import imageHashesJson from './entityImageHashes.json';
import mythsJson from '../../app/src/main/assets/content/myths.json';
import longFormJson from '../../app/src/main/assets/content/longform.json';
import storiesJson from '../../app/src/main/assets/content/stories.json';
import civilizationsJson from '../data/civilizations.json';
import enContent from './en.json';
import idContent from './id.json';
import thContent from './th.json';
import { PUBLIC_DOMAIN_STORIES } from './publicDomainStories';
import type { EntityRecord, EntityType } from './entityCatalog';

export interface DuplicateImageIssue {
  kind: 'same-path' | 'same-hash' | 'place-creature-overlap';
  key: string;
  entityIds: string[];
}

export interface MissingStoryEntityIssue {
  storyId: string;
  entityId: string;
  source: 'stories' | 'longform' | 'publicDomain';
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

export interface EntityValidationReport {
  isHealthy: boolean;
  hasErrors: boolean;
  summary: {
    totalEntities: number;
    totalStoriesChecked: number;
    duplicateEntityIdsCount: number;
    duplicateImagesCount: number;
    missingStoryEntityIdsCount: number;
    entitiesWithoutImageCount: number;
    missingTranslationKeysCount: number;
  };
  duplicateEntityIds: string[];
  duplicateImages: DuplicateImageIssue[];
  missingStoryEntityIds: MissingStoryEntityIssue[];
  entitiesWithoutImage: EntityWithoutImageIssue[];
  missingTranslationKeys: MissingTranslationIssue[];
}

export interface ValidationInput {
  entities: EntityRecord[];
  imageHashes: Record<string, string>;
  stories: Record<string, { entityIds?: string[] }>;
  longForm: Array<{ id: string; entityIds?: string[] }>;
  publicDomainStories: Array<{ id: string; entityIds?: string[] }>;
  myths: Array<{ id: string; name?: string }>;
  civilizations: Array<{ id: string; name?: string }>;
  translations: Record<'en' | 'id' | 'th', {
    myths?: Record<string, Record<string, unknown>>;
    civilizations?: Record<string, Record<string, unknown>>;
  }>;
}

const LANGS: AppLang[] = ['ar', 'en', 'id', 'th'];
const NON_AR_LANGS: Array<'en' | 'id' | 'th'> = ['en', 'id', 'th'];

function normalizeImagePath(img: unknown): string {
  if (typeof img !== 'string') return '';
  const trimmed = img.trim();
  if (!trimmed) return '';
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

export function validateEntitiesAndContent(overrides?: Partial<ValidationInput>): EntityValidationReport {
  const entities = overrides?.entities ?? (entitiesJson as unknown as EntityRecord[]);
  const imageHashes = overrides?.imageHashes ?? (imageHashesJson as Record<string, string>);
  const stories = overrides?.stories ?? (storiesJson as unknown as Record<string, { entityIds?: string[] }>);
  const longForm = overrides?.longForm ?? (longFormJson as unknown as Array<{ id: string; entityIds?: string[] }>);
  const publicDomainStories =
    overrides?.publicDomainStories ??
    (PUBLIC_DOMAIN_STORIES as unknown as Array<{ id: string; entityIds?: string[] }>);
  const myths = overrides?.myths ?? (mythsJson as unknown as Array<{ id: string; name?: string }>);
  const civilizations =
    overrides?.civilizations ?? (civilizationsJson as unknown as Array<{ id: string; name?: string }>);
  const translations = overrides?.translations ?? {
    en: enContent as unknown as ValidationInput['translations']['en'],
    id: idContent as unknown as ValidationInput['translations']['id'],
    th: thContent as unknown as ValidationInput['translations']['th'],
  };

  // 1. Duplicate entity IDs
  const seenEntityIds = new Set<string>();
  const duplicateEntityIdSet = new Set<string>();
  for (const entity of entities) {
    const id = entity?.id?.trim();
    if (!id) continue;
    if (seenEntityIds.has(id)) {
      duplicateEntityIdSet.add(id);
    } else {
      seenEntityIds.add(id);
    }
  }
  const duplicateEntityIds = Array.from(duplicateEntityIdSet);

  // 2 & 4. Duplicate image paths / hashes, place-vs-creature separation, entities without image
  const pathGroups = new Map<string, EntityRecord[]>();
  const hashGroups = new Map<string, EntityRecord[]>();
  const entitiesWithoutImage: EntityWithoutImageIssue[] = [];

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

    const byPath = pathGroups.get(imgPath) ?? [];
    byPath.push(entity);
    pathGroups.set(imgPath, byPath);

    const hash = imageHashes[imgPath];
    if (hash) {
      const byHash = hashGroups.get(hash) ?? [];
      byHash.push(entity);
      hashGroups.set(hash, byHash);
    }
  }

  const duplicateImages: DuplicateImageIssue[] = [];
  for (const [imgPath, group] of pathGroups.entries()) {
    if (group.length > 1) {
      const hasPlace = group.some((e) => e.type === 'place');
      const hasCreature = group.some((e) => e.type === 'creature');
      duplicateImages.push({
        kind: hasPlace && hasCreature ? 'place-creature-overlap' : 'same-path',
        key: imgPath,
        entityIds: group.map((e) => e.id),
      });
    }
  }

  for (const [hash, group] of hashGroups.entries()) {
    if (group.length > 1) {
      const distinctPaths = new Set(group.map((e) => normalizeImagePath(e.image)));
      // Report hash duplicates (skip if identical set already flagged exclusively by same single path)
      if (distinctPaths.size > 1) {
        const hasPlace = group.some((e) => e.type === 'place');
        const hasCreature = group.some((e) => e.type === 'creature');
        duplicateImages.push({
          kind: hasPlace && hasCreature ? 'place-creature-overlap' : 'same-hash',
          key: hash,
          entityIds: group.map((e) => e.id),
        });
      }
    }
  }

  // 3. Missing / non-existent entityIds in stories
  const missingStoryEntityIds: MissingStoryEntityIssue[] = [];
  let totalStoriesChecked = 0;

  for (const [storyId, story] of Object.entries(stories)) {
    totalStoriesChecked += 1;
    for (const entityId of story?.entityIds ?? []) {
      if (!seenEntityIds.has(entityId)) {
        missingStoryEntityIds.push({ storyId, entityId, source: 'stories' });
      }
    }
  }

  for (const lf of longForm) {
    totalStoriesChecked += 1;
    for (const entityId of lf?.entityIds ?? []) {
      if (!seenEntityIds.has(entityId)) {
        missingStoryEntityIds.push({ storyId: lf.id, entityId, source: 'longform' });
      }
    }
  }

  for (const pd of publicDomainStories) {
    totalStoriesChecked += 1;
    for (const entityId of pd?.entityIds ?? []) {
      if (!seenEntityIds.has(entityId)) {
        missingStoryEntityIds.push({ storyId: pd.id, entityId, source: 'publicDomain' });
      }
    }
  }

  // 5. Missing translation keys per language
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

  const hasErrors =
    duplicateEntityIds.length > 0 ||
    duplicateImages.length > 0 ||
    missingStoryEntityIds.length > 0 ||
    missingTranslationKeys.length > 0;

  return {
    isHealthy: !hasErrors && entitiesWithoutImage.length === 0,
    hasErrors,
    summary: {
      totalEntities: entities.length,
      totalStoriesChecked,
      duplicateEntityIdsCount: duplicateEntityIds.length,
      duplicateImagesCount: duplicateImages.length,
      missingStoryEntityIdsCount: missingStoryEntityIds.length,
      entitiesWithoutImageCount: entitiesWithoutImage.length,
      missingTranslationKeysCount: missingTranslationKeys.length,
    },
    duplicateEntityIds,
    duplicateImages,
    missingStoryEntityIds,
    entitiesWithoutImage,
    missingTranslationKeys,
  };
}
