/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Determines whether a story/entry has legitimate multi-era timeline data
 * (>= 2 distinct recognized historical eras with non-empty notes).
 * Unknown eras (e.g. 14th-century Marinid/Mamluk dates) return null instead
 * of silently defaulting to 'جاهلية'.
 */

import type { MythEra } from '../data/types';

export interface TimelineItemLike {
  era?: string;
  note?: string;
}

export const KNOWN_MYTH_ERAS: readonly MythEra[] = ['جاهلية', 'صدر الإسلام', 'العصر العباسي'];

export function normalizeKnownMythEra(raw?: string): MythEra | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (
    trimmed === 'الجاهلية' ||
    trimmed === 'جاهلية' ||
    /^pre-islamic/i.test(trimmed) ||
    /^jahiliyya/i.test(trimmed) ||
    /^pra-islam/i.test(trimmed)
  ) {
    return 'جاهلية';
  }

  if (
    trimmed === 'صدر الإسلام' ||
    trimmed === 'Early Islam' ||
    trimmed === 'Awal Islam' ||
    trimmed === 'ยุคต้นอิสลาม' ||
    /^early islam/i.test(trimmed)
  ) {
    return 'صدر الإسلام';
  }

  if (
    trimmed === 'العصر العباسي' ||
    trimmed === 'Abbasid Era' ||
    trimmed === 'Era Abbasiyah' ||
    trimmed === 'ยุคอับบาซียะฮ์' ||
    /abbasid|abbasiyah|อับบาซียะฮ์/i.test(trimmed)
  ) {
    return 'العصر العباسي';
  }

  return null;
}

export function getEligibleTimelineEras(
  timeline?: ReadonlyArray<TimelineItemLike> | null
): MythEra[] {
  if (!Array.isArray(timeline) || timeline.length === 0) return [];
  const seen = new Set<MythEra>();
  for (const item of timeline) {
    if (!item || typeof item.note !== 'string' || item.note.trim().length === 0) continue;
    const normalized = normalizeKnownMythEra(item.era);
    if (normalized) {
      seen.add(normalized);
    }
  }
  return KNOWN_MYTH_ERAS.filter((era) => seen.has(era));
}

export function shouldShowEvolutionTimeline(
  timeline?: ReadonlyArray<TimelineItemLike> | null
): boolean {
  return getEligibleTimelineEras(timeline).length >= 2;
}
