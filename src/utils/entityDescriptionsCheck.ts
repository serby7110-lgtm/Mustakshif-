/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pure checker for story pack entity descriptions ("Entity descriptions check" in /debug).
 * Matches entities by normalized Arabic name (ignoring diacritics) and verifies zero empty
 * descriptions, no duplicates, and required fictional-character prefix compliance.
 */

export const FICTIONAL_DESCRIPTION_PREFIX = 'شخصية متخيَّلة في الجانب الأدبي —';

export interface PackEntityDescInput {
  id: string;
  name?: { ar?: string; en?: string; id?: string; th?: string };
  names?: { ar?: string; en?: string; id?: string; th?: string };
  fictional?: boolean;
  summary?: { ar?: string; en?: string; id?: string; th?: string };
}

export interface RegistryEntityDescInput {
  id: string;
  name?: { ar?: string };
  aliases?: { ar?: string[] };
  note?: { ar?: string; en?: string; id?: string; th?: string };
}

export interface EntityDescriptionsCheckReport {
  totalEntities: number;
  withDescription: number;
  addedFromPack: number;
  reusedFromRegistry: number;
  emptyCount: number;
  emptyIds: string[];
  duplicateNames: string[];
  missingFictionalPrefixIds: string[];
  passed: boolean;
}

export function normalizeArabicEntityName(value: string): string {
  return (value || '')
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function checkStoryEntityDescriptions(
  packEntities: PackEntityDescInput[],
  registryEntities: RegistryEntityDescInput[]
): EntityDescriptionsCheckReport {
  const regById = new Map<string, RegistryEntityDescInput>();
  const regByNameAr = new Map<string, RegistryEntityDescInput>();

  for (const r of registryEntities) {
    if (r?.id) regById.set(r.id, r);
    const primary = normalizeArabicEntityName(r?.name?.ar || '');
    if (primary && !regByNameAr.has(primary)) regByNameAr.set(primary, r);
    for (const alias of r?.aliases?.ar || []) {
      const norm = normalizeArabicEntityName(alias);
      if (norm && !regByNameAr.has(norm)) regByNameAr.set(norm, r);
    }
  }

  const seenNames = new Set<string>();
  const duplicateNames: string[] = [];
  const emptyIds: string[] = [];
  const missingFictionalPrefixIds: string[] = [];
  let addedFromPack = 0;
  let reusedFromRegistry = 0;

  for (const e of packEntities) {
    const arName = (e.name?.ar ?? e.names?.ar ?? '').trim();
    const normName = normalizeArabicEntityName(arName || e.id);
    if (seenNames.has(normName)) {
      duplicateNames.push(`${e.id} (${arName})`);
      continue;
    }
    seenNames.add(normName);

    const regMatch = regById.get(e.id) ?? (arName ? regByNameAr.get(normName) : undefined);
    const regNote = (regMatch?.note?.ar ?? '').trim();
    const packDesc = (e.summary?.ar ?? '').trim();

    if (regNote) {
      reusedFromRegistry++;
      continue;
    }
    if (packDesc) {
      addedFromPack++;
      if (e.fictional === true && !packDesc.startsWith(FICTIONAL_DESCRIPTION_PREFIX)) {
        missingFictionalPrefixIds.push(e.id);
      }
      continue;
    }
    emptyIds.push(e.id);
  }

  const withDescription = addedFromPack + reusedFromRegistry;
  const emptyCount = emptyIds.length;
  const totalEntities = seenNames.size;

  return {
    totalEntities,
    withDescription,
    addedFromPack,
    reusedFromRegistry,
    emptyCount,
    emptyIds,
    duplicateNames,
    missingFictionalPrefixIds,
    passed:
      emptyCount === 0 &&
      duplicateNames.length === 0 &&
      missingFictionalPrefixIds.length === 0,
  };
}
