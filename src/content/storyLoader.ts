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
  StoryChapterPartDescriptor,
  StoryLanguageFile,
  StoryMeta,
  StoryPartId,
  StoryPartType,
} from './storyParser';

export const MODULAR_STORY_IDS = [
  'sinbad',
  'antarah',
  'city-of-brass',
  'zohra-and-the-ghoula',
  'saba-marib',
  'samawal',
  'amr',
  'kulayb-wail',
] as const;

export function isModularStoryId(id?: string | null): boolean {
  if (!id) return false;
  return (MODULAR_STORY_IDS as readonly string[]).includes(id);
}

const META_LOADERS: Record<string, () => Promise<{ default: StoryMeta }>> = {
  sinbad: () => import('./stories/sinbad/meta.json') as Promise<{ default: StoryMeta }>,
  antarah: () => import('./stories/antarah/meta.json') as Promise<{ default: StoryMeta }>,
  'city-of-brass': () => import('./stories/city-of-brass/meta.json') as Promise<{ default: StoryMeta }>,
  'zohra-and-the-ghoula': () => import('./stories/zohra-and-the-ghoula/meta.json') as Promise<{ default: StoryMeta }>,
  'saba-marib': () => import('./stories/saba-marib/meta.json') as Promise<{ default: StoryMeta }>,
  samawal: () => import('./stories/samawal/meta.json') as Promise<{ default: StoryMeta }>,
  amr: () => import('./stories/amr/meta.json') as Promise<{ default: StoryMeta }>,
  'kulayb-wail': () => import('./stories/kulayb-wail/meta.json') as Promise<{ default: StoryMeta }>,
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
  'city-of-brass': {
    ar: () => import('./stories/city-of-brass/ar.json') as Promise<{ default: StoryLanguageFile }>,
    en: () => import('./stories/city-of-brass/en.json') as Promise<{ default: StoryLanguageFile }>,
    id: () => import('./stories/city-of-brass/id.json') as Promise<{ default: StoryLanguageFile }>,
    th: () => import('./stories/city-of-brass/th.json') as Promise<{ default: StoryLanguageFile }>,
  },
  'zohra-and-the-ghoula': {
    ar: () => import('./stories/zohra-and-the-ghoula/ar.json') as Promise<{ default: StoryLanguageFile }>,
    en: () => import('./stories/zohra-and-the-ghoula/en.json') as Promise<{ default: StoryLanguageFile }>,
    id: () => import('./stories/zohra-and-the-ghoula/id.json') as Promise<{ default: StoryLanguageFile }>,
    th: () => import('./stories/zohra-and-the-ghoula/th.json') as Promise<{ default: StoryLanguageFile }>,
  },
  'saba-marib': {
    ar: () => import('./stories/saba-marib/ar.json') as Promise<{ default: StoryLanguageFile }>,
    en: () => import('./stories/saba-marib/en.json') as Promise<{ default: StoryLanguageFile }>,
    id: () => import('./stories/saba-marib/id.json') as Promise<{ default: StoryLanguageFile }>,
    th: () => import('./stories/saba-marib/th.json') as Promise<{ default: StoryLanguageFile }>,
  },
  samawal: {
    ar: () => import('./stories/samawal/ar.json') as Promise<{ default: StoryLanguageFile }>,
    en: () => import('./stories/samawal/en.json') as Promise<{ default: StoryLanguageFile }>,
    id: () => import('./stories/samawal/id.json') as Promise<{ default: StoryLanguageFile }>,
    th: () => import('./stories/samawal/th.json') as Promise<{ default: StoryLanguageFile }>,
  },
  amr: {
    ar: () => import('./stories/amr/ar.json') as Promise<{ default: StoryLanguageFile }>,
    en: () => import('./stories/amr/en.json') as Promise<{ default: StoryLanguageFile }>,
    id: () => import('./stories/amr/id.json') as Promise<{ default: StoryLanguageFile }>,
    th: () => import('./stories/amr/th.json') as Promise<{ default: StoryLanguageFile }>,
  },
  'kulayb-wail': {
    ar: () => import('./stories/kulayb-wail/ar.json') as Promise<{ default: StoryLanguageFile }>,
    en: () => import('./stories/kulayb-wail/en.json') as Promise<{ default: StoryLanguageFile }>,
    id: () => import('./stories/kulayb-wail/id.json') as Promise<{ default: StoryLanguageFile }>,
    th: () => import('./stories/kulayb-wail/th.json') as Promise<{ default: StoryLanguageFile }>,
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

export interface ResolvedStoryChapterPart {
  id: StoryPartId;
  type: StoryPartType;
  label: string;
  content: StoryBlock[];
  textDirection: 'rtl' | 'ltr';
  isArabicFallback: boolean;
  isMissingContent: boolean;
}

export interface ResolvedStoryChapter {
  descriptor: StoryChapterDescriptor;
  title: string;
  content: StoryBlock[];
  parts?: ResolvedStoryChapterPart[];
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

function resolvePartsForChapter(
  descriptor: StoryChapterDescriptor,
  primaryCh: StoryChapterContent | undefined,
  arCh: StoryChapterContent | undefined,
  lang: AppLang
): ResolvedStoryChapterPart[] | undefined {
  const partDescriptors: StoryChapterPartDescriptor[] = Array.isArray(descriptor.parts)
    ? descriptor.parts
    : [];
  if (partDescriptors.length === 0) return undefined;

  return partDescriptors.map((partDesc) => {
    const primaryPart = primaryCh?.parts?.[partDesc.id];
    if (primaryPart && Array.isArray(primaryPart.content) && primaryPart.content.length > 0) {
      return {
        id: partDesc.id,
        type: partDesc.type,
        label: primaryPart.title || partDesc.title[lang] || partDesc.title.ar,
        content: primaryPart.content,
        textDirection: lang === 'ar' ? 'rtl' : 'ltr',
        isArabicFallback: false,
        isMissingContent: false,
      };
    }

    const arPart = arCh?.parts?.[partDesc.id];
    if (arPart && Array.isArray(arPart.content) && arPart.content.length > 0) {
      return {
        id: partDesc.id,
        type: partDesc.type,
        label: partDesc.title[lang] || arPart.title || partDesc.title.ar,
        content: arPart.content,
        textDirection: 'rtl',
        isArabicFallback: lang !== 'ar',
        isMissingContent: false,
      };
    }

    return {
      id: partDesc.id,
      type: partDesc.type,
      label: partDesc.title[lang] || partDesc.title.ar,
      content: [],
      textDirection: lang === 'ar' ? 'rtl' : 'ltr',
      isArabicFallback: false,
      isMissingContent: true,
    };
  });
}

function hasValidChapterContent(
  ch: StoryChapterContent | undefined
): ch is StoryChapterContent & { content: StoryBlock[] } {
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
 * to Arabic (`ar.json`) per chapter (or per part) when a localized chapter is missing or empty.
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
    const arCh = arBundle?.chapters?.[descriptor.id];

    const resolvedParts = resolvePartsForChapter(descriptor, primaryCh, arCh, lang);
    if (resolvedParts && resolvedParts.length > 0) {
      const firstAvailable = resolvedParts.find((p) => !p.isMissingContent);
      const anyPartFallback = resolvedParts.some((p) => p.isArabicFallback);
      const allAvailableArabic = resolvedParts
        .filter((p) => !p.isMissingContent)
        .every((p) => p.isArabicFallback);
      if (anyPartFallback) {
        hasAnyArabicFallback = true;
      }
      const primaryTitle =
        typeof primaryCh?.title === 'string' && primaryCh.title.trim() ? primaryCh.title : '';
      const arTitle = typeof arCh?.title === 'string' && arCh.title.trim() ? arCh.title : '';
      const title =
        primaryTitle || arTitle || formatFallbackChapterTitle(descriptor, lang, zeroIndexedOrder);
      const isMissingContent = resolvedParts.every((p) => p.isMissingContent);

      return {
        descriptor,
        title,
        content: firstAvailable?.content ?? [],
        parts: resolvedParts,
        textDirection: lang === 'ar' || (anyPartFallback && allAvailableArabic) ? 'rtl' : 'ltr',
        isArabicFallback: lang !== 'ar' && anyPartFallback,
        isMissingContent,
      };
    }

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
