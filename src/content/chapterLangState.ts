/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Tracks the currently open modular story chapter's per-language availability
 * so the header language switcher can indicate which translations exist.
 */

import { useEffect, useState } from 'react';
import {
  getStoryChapterLanguageAvailability,
  type ChapterLanguageAvailabilityMap,
} from './translationValidation';

export interface ActiveStoryChapterAvailability {
  storyId: string;
  chapterId: string;
  availability: ChapterLanguageAvailabilityMap;
}

export const CHAPTER_LANG_AVAILABILITY_EVENT = 'mustakshif:chapter-lang-availability';

let currentChapterAvailability: ActiveStoryChapterAvailability | null = null;

export function getActiveStoryChapterAvailability(): ActiveStoryChapterAvailability | null {
  return currentChapterAvailability;
}

export function setActiveStoryChapterAvailability(
  storyId: string | null,
  chapterId: string | null
): void {
  if (!storyId || !chapterId) {
    currentChapterAvailability = null;
  } else {
    currentChapterAvailability = {
      storyId,
      chapterId,
      availability: getStoryChapterLanguageAvailability(storyId, chapterId),
    };
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CHAPTER_LANG_AVAILABILITY_EVENT));
  }
}

export function useActiveStoryChapterAvailability(): ActiveStoryChapterAvailability | null {
  const [state, setState] = useState<ActiveStoryChapterAvailability | null>(() =>
    getActiveStoryChapterAvailability()
  );

  useEffect(() => {
    const sync = () => {
      setState(getActiveStoryChapterAvailability());
    };
    window.addEventListener(CHAPTER_LANG_AVAILABILITY_EVENT, sync);
    sync();
    return () => {
      window.removeEventListener(CHAPTER_LANG_AVAILABILITY_EVENT, sync);
    };
  }, []);

  return state;
}
