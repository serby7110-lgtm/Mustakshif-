/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Lazy Story Loader for modular stories under src/content/stories/<id>/.
 * Uses Vite dynamic import() so story JSON files are never bundled into main.js.
 */

import type { AppLang } from '../i18n';
import type {
  StoryBlock,
  StoryChapterContent,
  StoryChapterDescriptor,
  StoryLanguageFile,
  StoryMeta,
} from './storyParser';

export const MODULAR_STORY_IDS = ['sinbad', 'antarah'] as const;

export function isModularStoryId(id?: string | null): boolean {
  if (!id) return false;
  return (MODULAR_STORY_IDS as readonly string[]).includes(id);
}

const META_LOADERS: Record<string, () => Promise<{ default: StoryMeta }>> = {
  sinbad: () => import('./stories/sinbad/meta.json') as Promise<{ default: StoryMeta }>,
  antarah: () => import('./stories/antarah/meta.json') as Promise<{ default: StoryMeta }>,
};

const LANG_LOADERS: Record<string, Record<AppLang, () => Promise<{ default: StoryLanguageFile }>>> = {
  sinbad: {
    ar: () => import('./stories/sinbad/ar.json') as Promise<{ default: StoryLanguageFile }>,
    en: () => import('./stories/sinbad/en.json') as Promise<{ default: StoryLanguageFile }>,
    id: () => import('./stories/sinbad/id.json') as Promise<{ default: StoryLanguageFile }>,
    th: () => import('./stories/sinbad/th.json') as Promise<{ default: StoryLanguageFile }>,
  },
  antarah: {
    ar: () => import('./stories/antarah/ar.json') as Promise<{ default: StoryLanguageFile }>,
    en: () => import('./stories/antarah/en.json') as Promise<{ default: StoryLanguageFile }>,
    id: () => import('./stories/antarah/id.json') as Promise<{ default: StoryLanguageFile }>,
    th: () => import('./stories/antarah/th.json') as Promise<{ default: StoryLanguageFile }>,
  },
};

const metaCache = new Map<string, StoryMeta>();
const langCache = new Map<string, StoryLanguageFile>();

export async function loadStoryMeta(storyId: string): Promise<StoryMeta | null> {
  if (!isModularStoryId(storyId)) return null;
  const cached = metaCache.get(storyId);
  if (cached) return cached;
  const loader = META_LOADERS[storyId];
  if (!loader) return null;
  const mod = await loader();
  metaCache.set(storyId, mod.default);
  return mod.default;
}

export async function loadStoryLanguageFile(
  storyId: string,
  lang: AppLang
): Promise<StoryLanguageFile | null> {
  if (!isModularStoryId(storyId)) return null;
  const cacheKey = `${storyId}:${lang}`;
  const cached = langCache.get(cacheKey);
  if (cached) return cached;
  const loader = LANG_LOADERS[storyId]?.[lang];
  if (!loader) return null;
  const mod = await loader();
  langCache.set(cacheKey, mod.default);
  return mod.default;
}

export interface ResolvedStoryChapter {
  descriptor: StoryChapterDescriptor;
  title: string;
  content: StoryBlock[];
  textDirection: 'rtl' | 'ltr';
  isArabicFallback: boolean;
  isMissingContent: boolean;
}

export interface ResolvedModularStory {
  meta: StoryMeta;
  chapters: ResolvedStoryChapter[];
  hasAnyArabicFallback: boolean;
}

function formatFallbackChapterTitle(
  descriptor: StoryChapterDescriptor,
  lang: AppLang,
  zeroIndexedOrder = false
): string {
  const id = descriptor.id;
  if (id === 'prologue') {
    if (lang === 'ar') return 'المقدّمة';
    if (lang === 'id') return 'Prolog';
    if (lang === 'th') return 'บทนำ';
    return 'Prologue';
  }
  const voyageMatch = /^voyage-(\d+)$/i.exec(id);
  if (voyageMatch) {
    const num = Number.parseInt(voyageMatch[1], 10);
    if (lang === 'ar') return `الرحلة ${num}`;
    if (lang === 'id') return `Pelayaran ${num}`;
    if (lang === 'th') return `การเดินทาง ${num}`;
    return `Voyage ${num}`;
  }
  if (id === 'epilogue') {
    if (lang === 'ar') return 'الخاتمة';
    if (lang === 'id') return 'Epilog';
    if (lang === 'th') return 'บทส่งท้าย';
    return 'Epilogue';
  }
  const num = zeroIndexedOrder ? descriptor.order + 1 : descriptor.order;
  if (lang === 'ar') return `الفصل ${num}`;
  if (lang === 'id') return `Bab ${num}`;
  if (lang === 'th') return `บทที่ ${num}`;
  return `Chapter ${num}`;
}

function hasValidChapterContent(ch: StoryChapterContent | undefined): ch is StoryChapterContent {
  return Boolean(
    ch &&
      typeof ch.title === 'string' &&
      ch.title.trim().length > 0 &&
      Array.isArray(ch.content) &&
      ch.content.length > 0
  );
}

/**
 * Lazy-load story metadata + requested language chapters, seamlessly falling back
 * to Arabic (`ar.json`) per chapter when a localized chapter is missing or empty.
 */
export async function loadModularStory(
  storyId: string,
  lang: AppLang
): Promise<ResolvedModularStory | null> {
  const meta = await loadStoryMeta(storyId);
  if (!meta) return null;

  const primaryBundle = await loadStoryLanguageFile(storyId, lang);
  const arBundle =
    lang === 'ar' ? primaryBundle : await loadStoryLanguageFile(storyId, 'ar');

  const sortedDescriptors = [...(meta.chapters || [])].sort((a, b) => a.order - b.order);
  const zeroIndexedOrder = sortedDescriptors[0]?.order === 0;
  let hasAnyArabicFallback = false;

  const chapters: ResolvedStoryChapter[] = sortedDescriptors.map((descriptor) => {
    const primaryCh = primaryBundle?.chapters?.[descriptor.id];
    if (hasValidChapterContent(primaryCh)) {
      return {
        descriptor,
        title: primaryCh.title,
        content: primaryCh.content,
        textDirection: lang === 'ar' ? 'rtl' : 'ltr',
        isArabicFallback: false,
        isMissingContent: false,
      };
    }

    const arCh = arBundle?.chapters?.[descriptor.id];
    if (hasValidChapterContent(arCh)) {
      if (lang !== 'ar') {
        hasAnyArabicFallback = true;
      }
      return {
        descriptor,
        title: arCh.title,
        content: arCh.content,
        textDirection: 'rtl',
        isArabicFallback: lang !== 'ar',
        isMissingContent: false,
      };
    }

    return {
      descriptor,
      title: formatFallbackChapterTitle(descriptor, lang, zeroIndexedOrder),
      content: [],
      textDirection: lang === 'ar' ? 'rtl' : 'ltr',
      isArabicFallback: false,
      isMissingContent: true,
    };
  });

  return {
    meta,
    chapters,
    hasAnyArabicFallback,
  };
}
