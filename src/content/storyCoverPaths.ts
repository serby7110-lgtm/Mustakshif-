/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pure story cover path conventions shared between Node server and browser bundle.
 */

export const STORY_COVERS_PUBLIC_DIR = 'public/images/stories';
export const STORY_COVERS_FULL_PUBLIC_DIR = 'public/images/stories/full';
export const STORY_COVERS_URL_PREFIX = '/images/stories';
export const STORY_COVERS_FULL_URL_PREFIX = '/images/stories/full';
export const STORY_COVER_CARD_MAX_WIDTH = 800;
export const STORY_COVER_FULL_MAX_WIDTH = 1600;

export interface StoryCoverExpectation {
  cardPath: string;
  fullPath: string;
  cardDiskPath: string;
  fullDiskPath: string;
}

export function getExpectedStoryCoverPaths(storyId: string): StoryCoverExpectation {
  const cleanId = storyId.trim();
  return {
    cardPath: `${STORY_COVERS_URL_PREFIX}/${cleanId}.webp`,
    fullPath: `${STORY_COVERS_FULL_URL_PREFIX}/${cleanId}.webp`,
    cardDiskPath: `${STORY_COVERS_PUBLIC_DIR}/${cleanId}.webp`,
    fullDiskPath: `${STORY_COVERS_FULL_PUBLIC_DIR}/${cleanId}.webp`,
  };
}
