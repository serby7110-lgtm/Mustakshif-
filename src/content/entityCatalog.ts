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
import kulaybWailMetaJson from './stories/kulayb-wail/meta.json';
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
  kulaybWailMetaJson as unknown as RawModularMeta,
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
