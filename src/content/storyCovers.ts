/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Shared story cover path conventions, automatic cover resolution,
 * runtime upload reactivity, and cover completeness auditing.
 */

import imageHashesJson from './entityImageHashes.json';
import type { AppLang } from '../i18n';
import {
  STORY_COVERS_PUBLIC_DIR,
  STORY_COVERS_FULL_PUBLIC_DIR,
  STORY_COVERS_URL_PREFIX,
  STORY_COVERS_FULL_URL_PREFIX,
  STORY_COVER_CARD_MAX_WIDTH,
  STORY_COVER_FULL_MAX_WIDTH,
  getExpectedStoryCoverPaths,
  type StoryCoverExpectation,
} from './storyCoverPaths';

export {
  STORY_COVERS_PUBLIC_DIR,
  STORY_COVERS_FULL_PUBLIC_DIR,
  STORY_COVERS_URL_PREFIX,
  STORY_COVERS_FULL_URL_PREFIX,
  STORY_COVER_CARD_MAX_WIDTH,
  STORY_COVER_FULL_MAX_WIDTH,
  getExpectedStoryCoverPaths,
  type StoryCoverExpectation,
};

export const STORY_COVER_UPDATED_EVENT = 'mustakshif:story-cover-updated';
const RUNTIME_STORY_COVERS_STORAGE_KEY = 'mustakshif:runtime-story-covers';

export type StoryCoverStatusKind =
  | 'missing-cover'
  | 'legacy-entity-path'
  | 'missing-full'
  | 'complete';

export interface StoryCoverAuditEntry {
  id: string;
  title: Record<AppLang, string>;
  source: 'modular' | 'publicDomain';
  currentImage: string;
  expectedCardPath: string;
  expectedFullPath: string;
  expectedCardDiskPath: string;
  expectedFullDiskPath: string;
  hasAnyCover: boolean;
  hasDedicatedStoryCard: boolean;
  hasDedicatedStoryFull: boolean;
  status: StoryCoverStatusKind;
}

const KNOWN_IMAGE_HASHES = imageHashesJson as Record<string, string>;
const runtimeStoryCoverMap = new Map<string, string>();
let runtimeCoversHydrated = false;

function hydrateRuntimeStoryCovers(): void {
  if (runtimeCoversHydrated || typeof window === 'undefined') return;
  runtimeCoversHydrated = true;
  try {
    const raw = window.localStorage?.getItem(RUNTIME_STORY_COVERS_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return;
    for (const [id, url] of Object.entries(parsed)) {
      if (typeof id === 'string' && typeof url === 'string' && url.trim()) {
        runtimeStoryCoverMap.set(id, url.trim());
      }
    }
  } catch {
    // Ignore malformed storage values
  }
}

function persistRuntimeStoryCovers(): void {
  if (typeof window === 'undefined') return;
  try {
    const obj: Record<string, string> = {};
    for (const [id, url] of runtimeStoryCoverMap.entries()) {
      obj[id] = url;
    }
    window.localStorage?.setItem(RUNTIME_STORY_COVERS_STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // Ignore storage write errors
  }
}

/**
 * Resolves a story's card image URL automatically:
 * 1) If `/images/stories/<storyId>.webp` is present in `availableHashes` (or uploaded), return it.
 * 2) Otherwise fall back to the explicit `image` field (e.g. '' for neutral placeholder or legacy '/images/entities/<id>.webp').
 */
export function resolveStoryCoverImage(
  storyId: string,
  explicitImage?: string | null,
  availableHashes: Record<string, string> = KNOWN_IMAGE_HASHES
): string {
  const cleanId = (storyId ?? '').trim();
  if (!cleanId) return (explicitImage ?? '').trim();

  const { cardPath } = getExpectedStoryCoverPaths(cleanId);
  if (availableHashes[cardPath]) {
    return cardPath;
  }

  return typeof explicitImage === 'string' ? explicitImage.trim() : '';
}

export function getRuntimeStoryCoverOverride(storyId?: string | null): string {
  if (!storyId) return '';
  hydrateRuntimeStoryCovers();
  return runtimeStoryCoverMap.get(storyId.trim()) ?? '';
}

export function setRuntimeStoryCoverOverride(storyId: string, cardUrl: string): void {
  const cleanId = storyId.trim();
  const cleanUrl = cardUrl.trim();
  if (!cleanId || !cleanUrl) return;
  hydrateRuntimeStoryCovers();
  runtimeStoryCoverMap.set(cleanId, cleanUrl);
  persistRuntimeStoryCovers();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(STORY_COVER_UPDATED_EVENT, {
        detail: { storyId: cleanId, cardUrl: cleanUrl },
      })
    );
  }
}

export function clearRuntimeStoryCoverOverride(storyId?: string): void {
  hydrateRuntimeStoryCovers();
  if (storyId) {
    runtimeStoryCoverMap.delete(storyId.trim());
  } else {
    runtimeStoryCoverMap.clear();
  }
  persistRuntimeStoryCovers();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(STORY_COVER_UPDATED_EVENT, {
        detail: { storyId: storyId?.trim() ?? null, cardUrl: '' },
      })
    );
  }
}

export function subscribeStoryCoverUpdates(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => listener();
  window.addEventListener(STORY_COVER_UPDATED_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(STORY_COVER_UPDATED_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

export interface ServerStoryCoverStatusDto {
  storyId: string;
  expectedCardPath: string;
  expectedFullPath: string;
  cardExists: boolean;
  fullExists: boolean;
  cardWidth: number | null;
  fullWidth: number | null;
  cardHashed: boolean;
  fullHashed: boolean;
}

export async function syncLiveStoryCoversFromServer(): Promise<ServerStoryCoverStatusDto[]> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return [];
  try {
    const res = await fetch('/api/debug/story-covers', { cache: 'no-store' });
    if (!res.ok) return [];
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('application/json')) return [];
    const data = (await res.json()) as { ok?: boolean; covers?: ServerStoryCoverStatusDto[] };
    if (!data?.ok || !Array.isArray(data.covers)) return [];

    for (const item of data.covers) {
      if (!item?.storyId) continue;
      if (item.cardExists) {
        if (!KNOWN_IMAGE_HASHES[item.expectedCardPath]) {
          setRuntimeStoryCoverOverride(item.storyId, item.expectedCardPath);
        }
      } else if (getRuntimeStoryCoverOverride(item.storyId)) {
        clearRuntimeStoryCoverOverride(item.storyId);
      }
    }
    return data.covers;
  } catch {
    return [];
  }
}

export interface AuditStoryCoverInput {
  id: string;
  title?: Partial<Record<AppLang, string>>;
  source: 'modular' | 'publicDomain';
  image?: string | null;
}

export function auditStoryCovers(
  stories: AuditStoryCoverInput[],
  availableHashes: Record<string, string> = KNOWN_IMAGE_HASHES,
  runtimeOverrides?: Map<string, string>
): StoryCoverAuditEntry[] {
  return stories.map((story) => {
    const expected = getExpectedStoryCoverPaths(story.id);
    const runtimeSrc = runtimeOverrides?.get(story.id) ?? '';
    const effectiveSrc =
      runtimeSrc || resolveStoryCoverImage(story.id, story.image, availableHashes);
    const cleanPathOnly = effectiveSrc.split('?')[0]?.split('#')[0] ?? '';

    const hasHashForCurrent =
      Boolean(cleanPathOnly) &&
      (Boolean(availableHashes[cleanPathOnly]) || Boolean(runtimeSrc) || Object.keys(availableHashes).length === 0);

    const hasAnyCover = Boolean(cleanPathOnly) && hasHashForCurrent;
    const hasDedicatedStoryCard =
      cleanPathOnly === expected.cardPath &&
      (Boolean(availableHashes[expected.cardPath]) || Boolean(runtimeSrc));
    const hasDedicatedStoryFull =
      Boolean(availableHashes[expected.fullPath]) || Boolean(runtimeSrc);

    let status: StoryCoverStatusKind = 'complete';
    if (!hasAnyCover) {
      status = 'missing-cover';
    } else if (!hasDedicatedStoryCard) {
      status = 'legacy-entity-path';
    } else if (!hasDedicatedStoryFull) {
      status = 'missing-full';
    }

    return {
      id: story.id,
      title: {
        ar: story.title?.ar || story.id,
        en: story.title?.en || story.title?.ar || story.id,
        id: story.title?.id || story.title?.en || story.title?.ar || story.id,
        th: story.title?.th || story.title?.en || story.title?.ar || story.id,
      },
      source: story.source,
      currentImage: effectiveSrc,
      expectedCardPath: expected.cardPath,
      expectedFullPath: expected.fullPath,
      expectedCardDiskPath: expected.cardDiskPath,
      expectedFullDiskPath: expected.fullDiskPath,
      hasAnyCover,
      hasDedicatedStoryCard,
      hasDedicatedStoryFull,
      status,
    };
  });
}
