/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Guarded Entity Registry & Duplicate Prevention API (src/content/entities.ts).
 * - Normalizes names/aliases across ar/en/id/th
 * - Enforces unique IDs, no collisions with retired id-redirects.json keys,
 *   no same-type name/alias collisions across languages, and unique image paths/hashes
 * - Provides production-safe loader getSafeEntities() that logs & skips duplicates without crashing
 */

import type { AppLang } from '../i18n';
import entitiesJson from './entities.json';
import idRedirectsJson from './id-redirects.json';
import imageHashesJson from './entityImageHashes.json';

export type EntityType =
  | 'creature'
  | 'deity'
  | 'hero'
  | 'place'
  | 'object'
  | 'concept'
  | 'tribe'
  | 'character';
export type EntityReliability = 'reported-in-sources' | 'popular-epic' | 'literary';

export interface EntityRecord {
  id: string;
  type: EntityType;
  name: Record<AppLang, string>;
  aliases: Record<AppLang, string[]>;
  cultures: string[];
  image: string;
  related: string[];
  note?: Partial<Record<AppLang, string>>;
  reliability?: EntityReliability;
  sources?: Partial<Record<AppLang, string>>;
  fictional?: boolean;
  faceAllowed?: boolean;
  prophet?: boolean;
  heroPortrait?: string;
  alwaysShow?: boolean;
  images?: string[];
}

export const ID_REDIRECTS: Record<string, string> = idRedirectsJson as Record<string, string>;

const LANGS: AppLang[] = ['ar', 'en', 'id', 'th'];

export function normalizeImagePath(img: unknown): string {
  if (typeof img !== 'string') return '';
  const trimmed = img.trim();
  if (!trimmed) return '';
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

/**
 * Normalizes Arabic & Latin/Southeast-Asian names for reliable duplicate detection:
 * - strips Arabic diacritics & tatweel
 * - normalizes alef/teh-marbuta/alef-maksura/hamza forms
 * - lowercases & collapses whitespace
 */
export function normalizeEntityName(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/\u0640/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/['’`ʻʿ"()[\]{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function collectNormalizedNames(entity: Pick<EntityRecord, 'name' | 'aliases'>): string[] {
  const seen = new Set<string>();
  for (const lang of LANGS) {
    const primary = normalizeEntityName(entity.name?.[lang]);
    if (primary) seen.add(primary);
    const aliases = Array.isArray(entity.aliases?.[lang]) ? entity.aliases[lang] : [];
    for (const alias of aliases) {
      const norm = normalizeEntityName(alias);
      if (norm) seen.add(norm);
    }
  }
  return Array.from(seen);
}

export interface AddEntityOptions {
  existingEntities?: EntityRecord[];
  imageHashes?: Record<string, string>;
  redirects?: Record<string, string>;
  mutate?: boolean;
}

/**
 * Validates and registers a new EntityRecord.
 * Throws a descriptive Error if:
 * 1. The entity ID already exists or collides with a retired ID in id-redirects.json
 * 2. Any normalized name or alias (in ar/en/id/th) matches an existing entity of the same type
 * 3. Its non-empty image path or SHA-256 hash is already used by another entity
 */
export function addEntity(
  record: EntityRecord,
  options: AddEntityOptions = {}
): EntityRecord[] {
  const existing = options.existingEntities ?? (entitiesJson as unknown as EntityRecord[]);
  const imageHashes = options.imageHashes ?? (imageHashesJson as Record<string, string>);
  const redirects = options.redirects ?? ID_REDIRECTS;
  const id = typeof record?.id === 'string' ? record.id.trim() : '';

  if (!id) {
    throw new Error('addEntity rejected: entity record must have a non-empty "id".');
  }

  if (existing.some((e) => e.id === id)) {
    throw new Error(`addEntity rejected: duplicate entity id "${id}".`);
  }

  if (Object.prototype.hasOwnProperty.call(redirects, id)) {
    throw new Error(
      `addEntity rejected: id "${id}" is retired in id-redirects.json (redirects to "${redirects[id]}").`
    );
  }

  const candidateNames = new Set(collectNormalizedNames(record));
  if (candidateNames.size === 0) {
    throw new Error(`addEntity rejected: entity "${id}" must define at least one localized name.`);
  }

  for (const other of existing) {
    if (other.type !== record.type) continue;
    const otherNames = collectNormalizedNames(other);
    for (const normName of otherNames) {
      if (candidateNames.has(normName)) {
        throw new Error(
          `addEntity rejected: entity "${id}" (${record.type}) duplicates name/alias "${normName}" already used by "${other.id}".`
        );
      }
    }
  }

  const candidateImg = normalizeImagePath(record.image);
  if (candidateImg) {
    const candidateHash = imageHashes[candidateImg];
    for (const other of existing) {
      const otherImg = normalizeImagePath(other.image);
      if (!otherImg) continue;
      if (otherImg === candidateImg) {
        throw new Error(
          `addEntity rejected: entity "${id}" shares image path "${candidateImg}" with "${other.id}".`
        );
      }
      const otherHash = imageHashes[otherImg];
      if (candidateHash && otherHash && candidateHash === otherHash) {
        throw new Error(
          `addEntity rejected: entity "${id}" shares image SHA-256 hash (${candidateHash}) with "${other.id}".`
        );
      }
    }
  }

  const normalizedRecord: EntityRecord = {
    ...record,
    id,
    image: candidateImg,
  };

  if (options.mutate) {
    existing.push(normalizedRecord);
    return existing;
  }

  return [...existing, normalizedRecord];
}

export interface RemoveEntityOptions {
  existingEntities?: EntityRecord[];
  mutate?: boolean;
  allowMissing?: boolean;
}

export interface RemoveEntityResult {
  entities: EntityRecord[];
  removed: EntityRecord | null;
  cleanedRelatedRefs: number;
}

/**
 * Removes an entity by ID from the registry and strips any stale `related`
 * references pointing to it, without creating a redirect entry.
 */
export function removeEntity(
  entityId: string,
  options: RemoveEntityOptions = {}
): RemoveEntityResult {
  const existing = options.existingEntities ?? (entitiesJson as unknown as EntityRecord[]);
  const id = typeof entityId === 'string' ? entityId.trim() : '';

  if (!id) {
    throw new Error('removeEntity rejected: entityId must be a non-empty string.');
  }

  const targetIndex = existing.findIndex((e) => e.id === id);
  if (targetIndex < 0) {
    if (options.allowMissing) {
      return { entities: options.mutate ? existing : [...existing], removed: null, cleanedRelatedRefs: 0 };
    }
    throw new Error(`removeEntity rejected: entity "${id}" was not found.`);
  }

  const removed = existing[targetIndex];
  let cleanedRelatedRefs = 0;

  if (options.mutate) {
    existing.splice(targetIndex, 1);
    for (const item of existing) {
      if (Array.isArray(item.related) && item.related.includes(id)) {
        const before = item.related.length;
        item.related = item.related.filter((relId) => relId !== id);
        cleanedRelatedRefs += before - item.related.length;
      }
    }
    return { entities: existing, removed, cleanedRelatedRefs };
  }

  const remaining = existing
    .filter((_, idx) => idx !== targetIndex)
    .map((item) => {
      if (Array.isArray(item.related) && item.related.includes(id)) {
        const filtered = item.related.filter((relId) => relId !== id);
        cleanedRelatedRefs += item.related.length - filtered.length;
        return { ...item, related: filtered };
      }
      return item;
    });

  return { entities: remaining, removed, cleanedRelatedRefs };
}

/**
 * Loads entities safely across dev & prod:
 * - In production (isDev = false), logs errors and skips duplicate/colliding records instead of crashing.
 * - In dev, logs warnings for any colliding record while preserving a consistent registry.
 */
export function getSafeEntities(
  rawEntities: EntityRecord[] = entitiesJson as unknown as EntityRecord[],
  imageHashes: Record<string, string> = imageHashesJson as Record<string, string>,
  isDev: boolean = false
): EntityRecord[] {
  const safe: EntityRecord[] = [];
  for (const record of rawEntities) {
    try {
      addEntity(record, {
        existingEntities: safe,
        imageHashes,
        redirects: ID_REDIRECTS,
        mutate: true,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (isDev) {
        console.warn(`[EntityRegistry] ${message}`);
      } else {
        console.error(`[EntityRegistry] Skipped invalid/duplicate entity in production: ${message}`);
      }
    }
  }
  return safe;
}
