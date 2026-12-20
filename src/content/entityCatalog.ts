/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Single Source of Truth Entity Catalog (src/content/entities.json)
 * Resolves entity records, cross-cultural related links, and story entityIds.
 */

import type { AppLang } from '../i18n';
import entitiesJson from './entities.json';
import imageHashesJson from './entityImageHashes.json';
import mythsJson from '../../app/src/main/assets/content/myths.json';
import longFormJson from '../../app/src/main/assets/content/longform.json';
import storiesJson from '../../app/src/main/assets/content/stories.json';
import sinbadMetaJson from './stories/sinbad/meta.json';
import antarahMetaJson from './stories/antarah/meta.json';
import cityOfBrassMetaJson from './stories/city-of-brass/meta.json';
import zohraMetaJson from './stories/zohra-and-the-ghoula/meta.json';
import sabaMaribMetaJson from './stories/saba-marib/meta.json';
import samawalMetaJson from './stories/samawal/meta.json';
import amrMetaJson from './stories/amr/meta.json';
import { PUBLIC_DOMAIN_STORIES } from './publicDomainStories';
import {
  getSafeEntities,
  ID_REDIRECTS,
  type EntityRecord,
  type EntityType,
} from './entities';

export type { EntityRecord, EntityType };
export { ID_REDIRECTS };

const isDevEnv = Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV);

export const ENTITIES: EntityRecord[] = getSafeEntities(
  entitiesJson as unknown as EntityRecord[],
  imageHashesJson as Record<string, string>,
  isDevEnv
);

export const ENTITY_BY_ID = new Map<string, EntityRecord>(ENTITIES.map((e) => [e.id, e]));

interface RawMythRef {
  id: string;
  entityId?: string;
  entityIds?: string[];
}

interface RawModularMeta {
  id: string;
  chapters?: Array<{ entityIds?: string[] }>;
}

const RAW_MYTHS = mythsJson as unknown as RawMythRef[];
const RAW_LONGFORM = longFormJson as unknown as RawMythRef[];
const RAW_STORIES = storiesJson as unknown as Record<string, { entityIds?: string[] }>;
const MODULAR_METAS: RawModularMeta[] = [
  sinbadMetaJson as unknown as RawModularMeta,
  antarahMetaJson as unknown as RawModularMeta,
  cityOfBrassMetaJson as unknown as RawModularMeta,
  zohraMetaJson as unknown as RawModularMeta,
  sabaMaribMetaJson as unknown as RawModularMeta,
  samawalMetaJson as unknown as RawModularMeta,
  amrMetaJson as unknown as RawModularMeta,
];

const DIRECT_ENTITY_ALIASES: Record<string, string> = {
  ...ID_REDIRECTS,
};

const MYTH_ID_TO_ENTITY_ID = new Map<string, string>();
const ENTITY_ID_TO_MYTH_ID = new Map<string, string>();

for (const m of RAW_MYTHS) {
  if (m.entityId && ENTITY_BY_ID.has(m.entityId)) {
    MYTH_ID_TO_ENTITY_ID.set(m.id, m.entityId);
    if (!ENTITY_ID_TO_MYTH_ID.has(m.entityId)) {
      ENTITY_ID_TO_MYTH_ID.set(m.entityId, m.id);
    }
  }
}
for (const lf of RAW_LONGFORM) {
  if (lf.entityId && ENTITY_BY_ID.has(lf.entityId)) {
    MYTH_ID_TO_ENTITY_ID.set(lf.id, lf.entityId);
    if (!ENTITY_ID_TO_MYTH_ID.has(lf.entityId)) {
      ENTITY_ID_TO_MYTH_ID.set(lf.entityId, lf.id);
    }
  }
}

export function resolveEntityId(idOrAlias?: string | null): string | undefined {
  if (!idOrAlias || typeof idOrAlias !== 'string') return undefined;
  const trimmed = idOrAlias.trim();
  if (!trimmed) return undefined;
  if (ENTITY_BY_ID.has(trimmed)) return trimmed;

  const redirected = DIRECT_ENTITY_ALIASES[trimmed];
  if (redirected) {
    if (ENTITY_BY_ID.has(redirected)) return redirected;
    const chained = DIRECT_ENTITY_ALIASES[redirected];
    if (chained && ENTITY_BY_ID.has(chained)) return chained;
  }

  if (MYTH_ID_TO_ENTITY_ID.has(trimmed)) {
    return MYTH_ID_TO_ENTITY_ID.get(trimmed);
  }
  const stripped = trimmed.replace(/^(myth-|lf-|being-)/, '');
  if (ENTITY_BY_ID.has(stripped)) return stripped;
  const kebab = stripped.replace(/_/g, '-');
  if (ENTITY_BY_ID.has(kebab)) return kebab;
  if (DIRECT_ENTITY_ALIASES[stripped] && ENTITY_BY_ID.has(DIRECT_ENTITY_ALIASES[stripped])) {
    return DIRECT_ENTITY_ALIASES[stripped];
  }
  if (DIRECT_ENTITY_ALIASES[kebab] && ENTITY_BY_ID.has(DIRECT_ENTITY_ALIASES[kebab])) {
    return DIRECT_ENTITY_ALIASES[kebab];
  }
  return undefined;
}

export function getEntityById(idOrAlias?: string | null): EntityRecord | undefined {
  const id = resolveEntityId(idOrAlias);
  return id ? ENTITY_BY_ID.get(id) : undefined;
}

export function getEntityDisplayName(entity: EntityRecord, lang: AppLang): string {
  return entity.name[lang] || entity.name.ar || entity.name.en || entity.id;
}

export function getRelatedEntitiesAcrossCultures(idOrAlias?: string | null): EntityRecord[] {
  const entity = getEntityById(idOrAlias);
  if (!entity || !Array.isArray(entity.related)) return [];
  const seen = new Set<string>();
  const results: EntityRecord[] = [];
  for (const relId of entity.related) {
    const resolved = getEntityById(relId);
    if (resolved && resolved.id !== entity.id && !seen.has(resolved.id)) {
      seen.add(resolved.id);
      results.push(resolved);
    }
  }
  return results;
}

export function getEntitiesForStory(
  storyId: string,
  explicitEntityIds?: string[]
): EntityRecord[] {
  const ids: string[] = [];
  const redirectedStoryId = ID_REDIRECTS[storyId] ?? storyId;
  const candidateStoryIds = Array.from(new Set([storyId, redirectedStoryId]));

  if (Array.isArray(explicitEntityIds) && explicitEntityIds.length > 0) {
    ids.push(...explicitEntityIds);
  } else {
    for (const sid of candidateStoryIds) {
      const pd = PUBLIC_DOMAIN_STORIES.find((s) => s.id === sid);
      if (pd?.entityIds?.length) {
        ids.push(...pd.entityIds);
      }
      const modMeta = MODULAR_METAS.find((m) => m.id === sid);
      if (modMeta?.chapters?.length) {
        for (const ch of modMeta.chapters) {
          if (ch.entityIds?.length) ids.push(...ch.entityIds);
        }
      }
      const packEntityIds = RUNTIME_PACK_STORY_ENTITIES.get(sid);
      if (packEntityIds?.length) {
        ids.push(...packEntityIds);
      }
      const deep = RAW_STORIES[sid];
      if (deep?.entityIds?.length) {
        ids.push(...deep.entityIds);
      }
      const lf = RAW_LONGFORM.find((item) => item.id === sid);
      if (lf?.entityIds?.length) {
        ids.push(...lf.entityIds);
      }
      const myth = RAW_MYTHS.find((item) => item.id === sid);
      if (myth?.entityIds?.length) {
        ids.push(...myth.entityIds);
      } else if (myth?.entityId) {
        ids.push(myth.entityId);
      }
    }
  }

  const seen = new Set<string>();
  const resolved: EntityRecord[] = [];
  for (const candidate of ids) {
    const entity = getEntityById(candidate);
    if (entity && !seen.has(entity.id)) {
      seen.add(entity.id);
      resolved.push(entity);
    }
  }
  return resolved;
}

const CREATURE_DIRECTORY_ENTITY_IDS = new Set([
  'allat',
  'hubal',
  'dewi-sri',
  'wadd',
  'jinn',
  'kinnari',
  'celestial-spheres-keeper',
  'hama',
  'anqa',
  'ghul',
  'humbaba',
  'water-naga',
  'phoenix',
  'simurgh',
  'bennu',
  'rukh',
]);

const ENTITY_TO_CREATURE_ID: Record<string, string> = {
  'celestial-spheres-keeper': 'being-malik',
  'water-naga': 'being-naga-air',
};

export function getCreatureCatalogIdForEntity(entityId: string): string | undefined {
  if (ENTITY_TO_CREATURE_ID[entityId]) return ENTITY_TO_CREATURE_ID[entityId];
  if (CREATURE_DIRECTORY_ENTITY_IDS.has(entityId)) return `being-${entityId}`;
  return undefined;
}

export type EntityNavigationTarget =
  | { kind: 'civilization'; targetId: string }
  | { kind: 'myth'; targetId: string }
  | { kind: 'creature'; targetId: string };

export function getNavigationTargetForEntity(entityId: string): EntityNavigationTarget | undefined {
  const canonical = resolveEntityId(entityId) ?? entityId;
  if (canonical.startsWith('civ-')) {
    return { kind: 'civilization', targetId: canonical };
  }
  const mythOrLfId = ENTITY_ID_TO_MYTH_ID.get(canonical);
  if (mythOrLfId) {
    return { kind: 'myth', targetId: mythOrLfId };
  }
  const creatureId = getCreatureCatalogIdForEntity(canonical);
  if (creatureId) {
    return { kind: 'creature', targetId: creatureId };
  }
  return undefined;
}

const RUNTIME_PACK_STORY_ENTITIES = new Map<string, string[]>();

export function registerPackStoryEntityIds(storyId: string, entityIds: string[]): void {
  if (!storyId) return;
  const cleaned = Array.from(new Set(entityIds.map((id) => id.trim()).filter(Boolean)));
  RUNTIME_PACK_STORY_ENTITIES.set(storyId, cleaned);
}

export interface StoryPackEntity {
  id: string;
  categoryHint?: string;
  type?: string;
  names?: { ar: string; en?: string; id?: string; th?: string };
  name?: { ar: string; en?: string; id?: string; th?: string };
  aliases?: string[];
  summary?: { ar?: string; en?: string; id?: string; th?: string };
  reliability?: string;
  sources?: string[];
  imagePrompt?: string;
  imageFile?: string;
  images?: string[];
  existing?: boolean;
  matchNames?: string[];
  culture?: string;
  cultures?: string[];
  fictional?: boolean;
  faceAllowed?: boolean;
  prophet?: boolean;
  heroPortrait?: string;
  alwaysShow?: boolean;
}

export interface PackEntityMergeReport {
  added: string[];
  reused: Array<{ packId: string; existingId: string; reason: string }>;
  duplicateIds: Array<{ id: string; firstName: string; secondName: string }>;
  idMap: Record<string, string>;
}

function getPackEntityNames(pe: StoryPackEntity): { ar: string; en?: string; id?: string; th?: string } {
  return pe.names ?? pe.name ?? { ar: pe.id };
}

export function normalizeArabicForEntityMatch(input: string): string {
  return (input || '')
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function mapPackCategoryHintToEntityType(hint?: string): EntityType {
  switch ((hint || '').toLowerCase()) {
    case 'place':
    case 'civilization':
      return 'place';
    case 'people':
    case 'group':
      return 'tribe';
    case 'deity':
      return 'deity';
    case 'creature':
      return 'creature';
    case 'object':
      return 'object';
    case 'hero':
      return 'hero';
    case 'king':
    case 'person':
      return 'character';
    default:
      return 'character';
  }
}

function findMatchingExistingEntity(pe: StoryPackEntity): { entity: EntityRecord; reason: string } | null {
  const byDirectId = ENTITY_BY_ID.get(pe.id);
  if (byDirectId) return { entity: byDirectId, reason: 'exact-id' };

  const names = getPackEntityNames(pe);
  const candidates = Array.from(
    new Set(
      [
        ...(pe.matchNames || []),
        names.ar || '',
        names.en || '',
        names.id || '',
        names.th || '',
        ...(pe.aliases || []),
      ]
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
  const normCandidates = new Set(candidates.map(normalizeArabicForEntityMatch).filter(Boolean));

  for (const existing of ENTITIES) {
    const existingNames = [
      existing.name.ar,
      existing.name.en,
      existing.name.id,
      existing.name.th,
      ...(existing.aliases.ar || []),
      ...(existing.aliases.en || []),
      ...(existing.aliases.id || []),
      ...(existing.aliases.th || []),
    ].filter(Boolean);

    for (const nm of existingNames) {
      if (normCandidates.has(normalizeArabicForEntityMatch(nm))) {
        return {
          entity: existing,
          reason: pe.existing ? `existing-match:${nm}` : `duplicate-name:${nm}`,
        };
      }
    }
  }
  return null;
}

/**
 * Merge story pack entities into the runtime registry safely:
 * - Supports both v1 (`names`, `categoryHint`) and v2 (`name`, `type`, `fictional`, `faceAllowed`, `prophet`, `alwaysShow`, `heroPortrait`).
 * - For `existing: true` or normalized name matches, links to existing record without duplicating.
 * - Flags duplicate IDs within the same pack instead of overwriting silently.
 * - Missing images keep `image: ""` (never reusing another entity's image or generating prophet faces).
 */
export function registerPackEntities(packEntities: StoryPackEntity[]): PackEntityMergeReport {
  const added: string[] = [];
  const reused: PackEntityMergeReport['reused'] = [];
  const duplicateIds: PackEntityMergeReport['duplicateIds'] = [];
  const idMap: Record<string, string> = {};
  const seenInPack = new Map<string, string>();

  for (const pe of packEntities) {
    if (!pe || !pe.id) continue;
    const names = getPackEntityNames(pe);
    const labelAr = names.ar || pe.id;

    if (seenInPack.has(pe.id)) {
      const firstName = seenInPack.get(pe.id) || pe.id;
      duplicateIds.push({ id: pe.id, firstName, secondName: labelAr });
      continue;
    }
    seenInPack.set(pe.id, labelAr);

    const match = findMatchingExistingEntity(pe);

    if (match) {
      const target = match.entity;
      const incomingArAliases = [
        names.ar,
        ...(pe.aliases || []),
        ...(pe.matchNames || []),
      ]
        .map((s) => (s || '').trim())
        .filter(Boolean);
      for (const alias of incomingArAliases) {
        const normAlias = normalizeArabicForEntityMatch(alias);
        const alreadyPresent =
          normalizeArabicForEntityMatch(target.name.ar) === normAlias ||
          target.aliases.ar.some((a) => normalizeArabicForEntityMatch(a) === normAlias);
        if (!alreadyPresent) {
          target.aliases.ar.push(alias);
        }
      }
      if (names.en) {
        const normEn = normalizeArabicForEntityMatch(names.en);
        const hasEn =
          normalizeArabicForEntityMatch(target.name.en) === normEn ||
          target.aliases.en.some((a) => normalizeArabicForEntityMatch(a) === normEn);
        if (!hasEn) {
          target.aliases.en.push(names.en);
        }
      }
      if (pe.prophet === true) target.prophet = true;
      if (pe.faceAllowed !== undefined && target.faceAllowed === undefined) {
        target.faceAllowed = pe.prophet ? false : pe.faceAllowed;
      }
      if (pe.fictional !== undefined && target.fictional === undefined) {
        target.fictional = pe.fictional;
      }
      if (pe.alwaysShow === true) target.alwaysShow = true;
      if (pe.heroPortrait && !target.heroPortrait) target.heroPortrait = pe.heroPortrait;
      if (Array.isArray(pe.images) && pe.images.length > 0 && !target.images?.length) {
        target.images = pe.images.slice();
      }
      if (pe.sources && pe.sources.length > 0) {
        const existingAr = (target.sources?.ar || '').trim();
        const existingParts = existingAr
          ? existingAr.split(/\s*[،,]\s*/).map((s) => s.trim()).filter(Boolean)
          : [];
        const normSet = new Set(existingParts.map((s) => normalizeArabicForEntityMatch(s)));
        for (const src of pe.sources) {
          const clean = (src || '').trim();
          if (!clean) continue;
          const norm = normalizeArabicForEntityMatch(clean);
          if (!normSet.has(norm)) {
            existingParts.push(clean);
            normSet.add(norm);
          }
        }
        if (existingParts.length > 0) {
          target.sources = {
            ...(target.sources || {}),
            ar: existingParts.join('، '),
          };
        }
      }
      idMap[pe.id] = target.id;
      DIRECT_ENTITY_ALIASES[pe.id] = target.id;
      reused.push({ packId: pe.id, existingId: target.id, reason: match.reason });
      continue;
    }

    const hashes = imageHashesJson as Record<string, string>;
    const candidateImagePath = pe.imageFile
      ? pe.imageFile.replace(/^\/?public(?=\/)/, '').replace(/^(?!\/)/, '/')
      : pe.heroPortrait
      ? `/images/entities/${pe.heroPortrait}.webp`
      : `/images/entities/${pe.id}.webp`;
    // Never resolve a portrait image for prophet entities
    const resolvedImage = pe.prophet ? '' : hashes[candidateImagePath] ? candidateImagePath : '';

    const record: EntityRecord = {
      id: pe.id,
      type: mapPackCategoryHintToEntityType(pe.categoryHint ?? pe.type),
      name: {
        ar: names.ar,
        en: names.en || names.ar,
        id: names.id || names.en || names.ar,
        th: names.th || names.en || names.ar,
      },
      aliases: {
        ar: Array.from(new Set((pe.aliases || []).filter(Boolean))),
        en: [],
        id: [],
        th: [],
      },
      // Leave image empty until verified present in entityImageHashes.json so neutral card renders cleanly.
      image: resolvedImage,
      cultures:
        Array.isArray(pe.cultures) && pe.cultures.length > 0
          ? pe.cultures
          : pe.culture
          ? [pe.culture]
          : ['arabian'],
      related: [],
      note: pe.summary?.ar
        ? {
            ar: pe.summary.ar,
            en: pe.summary.en || pe.summary.ar,
            id: pe.summary.id || pe.summary.ar,
            th: pe.summary.th || pe.summary.ar,
          }
        : undefined,
      sources:
        pe.sources && pe.sources.length > 0
          ? { ar: pe.sources.join('، ') }
          : undefined,
      fictional: pe.fictional,
      faceAllowed: pe.prophet ? false : pe.faceAllowed,
      prophet: pe.prophet,
      heroPortrait: pe.heroPortrait,
      alwaysShow: pe.alwaysShow,
      images: Array.isArray(pe.images) ? pe.images.slice() : undefined,
    };

    ENTITIES.push(record);
    ENTITY_BY_ID.set(record.id, record);
    idMap[pe.id] = record.id;
    added.push(record.id);
  }

  return { added, reused, duplicateIds, idMap };
}
