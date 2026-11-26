/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Single Source of Truth Entity Catalog (src/content/entities.json)
 * Resolves entity records, cross-cultural related links, and story entityIds.
 */

import type { AppLang } from '../i18n';
import entitiesJson from './entities.json';
import mythsJson from '../../app/src/main/assets/content/myths.json';
import longFormJson from '../../app/src/main/assets/content/longform.json';
import storiesJson from '../../app/src/main/assets/content/stories.json';
import { PUBLIC_DOMAIN_STORIES } from './publicDomainStories';

export type EntityType = 'creature' | 'deity' | 'hero' | 'place' | 'object' | 'concept';

export interface EntityRecord {
  id: string;
  type: EntityType;
  name: Record<AppLang, string>;
  aliases: Record<AppLang, string[]>;
  cultures: string[];
  image: string;
  related: string[];
}

export const ENTITIES: EntityRecord[] = entitiesJson as unknown as EntityRecord[];

export const ENTITY_BY_ID = new Map<string, EntityRecord>(ENTITIES.map((e) => [e.id, e]));

interface RawMythRef {
  id: string;
  entityId?: string;
  entityIds?: string[];
}

const RAW_MYTHS = mythsJson as unknown as RawMythRef[];
const RAW_LONGFORM = longFormJson as unknown as RawMythRef[];
const RAW_STORIES = storiesJson as unknown as Record<string, { entityIds?: string[] }>;

const DIRECT_ENTITY_ALIASES: Record<string, string> = {
  // Creature catalog ids
  'being-allat': 'allat',
  'being-hubal': 'hubal',
  'being-dewi-sri': 'dewi-sri',
  'being-wadd': 'wadd',
  'being-jinn': 'jinn',
  'being-kinnari': 'kinnari',
  'being-malik': 'celestial-spheres-keeper',
  'being-hama': 'hama',
  'being-anqa': 'anqa',
  'being-ghul': 'ghul',
  'being-humbaba': 'humbaba',
  'being-naga-air': 'water-naga',
  'being-phoenix': 'phoenix',
  'being-simurgh': 'simurgh',
  'being-bennu': 'bennu',
  'being-rukh': 'rukh',
  'roc': 'rukh',
  // Legacy myth / story aliases
  'al-ghul': 'ghul',
  'al-anqa': 'anqa',
  'iram-dhat-al-imad': 'irm',
  'al-lat': 'allat',
  'al-jinn': 'jinn',
  'al-uzza': 'aluzza',
  'myth-al-uzza': 'aluzza',
  'al-si-la': 'saqlaba',
  'al-sila': 'saqlaba',
  'nasnas': 'nasanis',
  'al-hama': 'hama',
  'al-ifrit': 'ifrit',
  'al-marid': 'marid',
  'myth-umm_duwais': 'umm-duwais',
  'umm_duwais': 'umm-duwais',
  'myth-wad_abqar': 'wad-abqar',
  'wad_abqar': 'wad-abqar',
  'wadi-abqar': 'wad-abqar',
  'myth-qaf': 'jabal-qaf',
  'qaf': 'jabal-qaf',
  'myth-city_copper': 'city-of-brass',
  'myth-city-of-brass': 'city-of-brass',
  'city_copper': 'city-of-brass',
  'myth-bahr_rih': 'bahr-rih',
  'bahr_rih': 'bahr-rih',
  'myth-val_waqwaq': 'val-waqwaq',
  'val_waqwaq': 'val-waqwaq',
  'waq-waq': 'val-waqwaq',
  'myth-zir_salem': 'zir-salem',
  'zir_salem': 'zir-salem',
  'al-zeer-salem': 'zir-salem',
  'sayf-dhi-yazan': 'sayf',
  'myth-harut_marut': 'harut-marut',
  'harut_marut': 'harut-marut',
  'myth-iyafa': 'iyafa',
  'myth-al-iyafa-wa-al-zajar': 'iyafa',
  'kahana-arrafa': 'kahana',
  'myth-qamar_saba': 'qamar-saba',
  'qamar_saba': 'qamar-saba',
  'myth-ain_zumurrud': 'ain-zumurrud',
  'ain_zumurrud': 'ain-zumurrud',
  'myth-samud': 'people-of-thamud',
  'samud': 'people-of-thamud',
  'myth-sad': 'people-of-aad',
  'sad': 'people-of-aad',
  'al-sada': 'people-of-aad',
  'myth-bahr_zulumat': 'bahr-zulumat',
  'bahr_zulumat': 'bahr-zulumat',
  'sulayk': 'al-sulayk',
  'myth-sulayk': 'al-sulayk',
  'jadhima-al-abrash': 'jadhima',
  'al-shiqq': 'shiqq-satih',
  'pd-cedar-forest': 'humbaba',
  'pd-celestial-spheres': 'seven-spheres',
  'pd-dewi-sri': 'dewi-sri',
  'pd-manohara-kinnari': 'kinnari',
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
  if (DIRECT_ENTITY_ALIASES[trimmed] && ENTITY_BY_ID.has(DIRECT_ENTITY_ALIASES[trimmed])) {
    return DIRECT_ENTITY_ALIASES[trimmed];
  }
  if (MYTH_ID_TO_ENTITY_ID.has(trimmed)) {
    return MYTH_ID_TO_ENTITY_ID.get(trimmed);
  }
  const stripped = trimmed.replace(/^(myth-|lf-|being-)/, '');
  if (ENTITY_BY_ID.has(stripped)) return stripped;
  const kebab = stripped.replace(/_/g, '-');
  if (ENTITY_BY_ID.has(kebab)) return kebab;
  if (DIRECT_ENTITY_ALIASES[stripped]) return DIRECT_ENTITY_ALIASES[stripped];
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
  if (Array.isArray(explicitEntityIds) && explicitEntityIds.length > 0) {
    ids.push(...explicitEntityIds);
  } else {
    const pd = PUBLIC_DOMAIN_STORIES.find((s) => s.id === storyId);
    if (pd?.entityIds?.length) {
      ids.push(...pd.entityIds);
    }
    const deep = RAW_STORIES[storyId];
    if (deep?.entityIds?.length) {
      ids.push(...deep.entityIds);
    }
    const lf = RAW_LONGFORM.find((item) => item.id === storyId);
    if (lf?.entityIds?.length) {
      ids.push(...lf.entityIds);
    }
    const myth = RAW_MYTHS.find((item) => item.id === storyId);
    if (myth?.entityIds?.length) {
      ids.push(...myth.entityIds);
    } else if (myth?.entityId) {
      ids.push(myth.entityId);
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
