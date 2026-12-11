/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pure validator and status reporter for modular story translations
 * (en, id, th) against Arabic source-of-truth bundles, glossary.json,
 * and translation-status.json.
 */

import type { AppLang } from '../i18n';
import type { StoryBlock, StoryLanguageFile, StoryMeta, StoryPartId } from './storyParser';
import glossaryJson from './glossary.json';
import translationStatusJson from './translation-status.json';

import sinbadMetaJson from './stories/sinbad/meta.json';
import sinbadArJson from './stories/sinbad/ar.json';
import sinbadEnJson from './stories/sinbad/en.json';
import sinbadIdJson from './stories/sinbad/id.json';
import sinbadThJson from './stories/sinbad/th.json';

import antarahMetaJson from './stories/antarah/meta.json';
import antarahArJson from './stories/antarah/ar.json';
import antarahEnJson from './stories/antarah/en.json';
import antarahIdJson from './stories/antarah/id.json';
import antarahThJson from './stories/antarah/th.json';

import cityOfBrassMetaJson from './stories/city-of-brass/meta.json';
import cityOfBrassArJson from './stories/city-of-brass/ar.json';
import cityOfBrassEnJson from './stories/city-of-brass/en.json';
import cityOfBrassIdJson from './stories/city-of-brass/id.json';
import cityOfBrassThJson from './stories/city-of-brass/th.json';

import zohraMetaJson from './stories/zohra-and-the-ghoula/meta.json';
import zohraArJson from './stories/zohra-and-the-ghoula/ar.json';
import zohraEnJson from './stories/zohra-and-the-ghoula/en.json';
import zohraIdJson from './stories/zohra-and-the-ghoula/id.json';
import zohraThJson from './stories/zohra-and-the-ghoula/th.json';

import sabaMaribMetaJson from './stories/saba-marib/meta.json';
import sabaMaribArJson from './stories/saba-marib/ar.json';
import sabaMaribEnJson from './stories/saba-marib/en.json';
import sabaMaribIdJson from './stories/saba-marib/id.json';
import sabaMaribThJson from './stories/saba-marib/th.json';

import samawalMetaJson from './stories/samawal/meta.json';
import samawalArJson from './stories/samawal/ar.json';
import samawalEnJson from './stories/samawal/en.json';
import samawalIdJson from './stories/samawal/id.json';
import samawalThJson from './stories/samawal/th.json';

import amrMetaJson from './stories/amr/meta.json';
import amrArJson from './stories/amr/ar.json';
import amrEnJson from './stories/amr/en.json';
import amrIdJson from './stories/amr/id.json';
import amrThJson from './stories/amr/th.json';

import kulaybWailMetaJson from './stories/kulayb-wail/meta.json';
import kulaybWailArJson from './stories/kulayb-wail/ar.json';
import kulaybWailEnJson from './stories/kulayb-wail/en.json';
import kulaybWailIdJson from './stories/kulayb-wail/id.json';
import kulaybWailThJson from './stories/kulayb-wail/th.json';

export type TranslationTargetLang = 'en' | 'id' | 'th';
export type ChapterTranslationState = 'missing' | 'done' | 'needs-review';

export const TARGET_TRANSLATION_LANGS: readonly TranslationTargetLang[] = ['en', 'id', 'th'];

export interface TranslationStatusPartRecord {
  statuses: Record<TranslationTargetLang, ChapterTranslationState>;
}

export interface TranslationStatusChapterRecord {
  id: string;
  order: number;
  free: boolean;
  hasArabicSource: boolean;
  statuses: Record<TranslationTargetLang, ChapterTranslationState>;
  parts?: Partial<Record<StoryPartId, TranslationStatusPartRecord>>;
}

export interface TranslationStatusFile {
  sourceLanguage: 'ar';
  targetLanguages: TranslationTargetLang[];
  notes?: Record<string, string>;
  stories: Record<
    string,
    {
      title: Record<AppLang, string>;
      chapters: Record<
        string,
        {
          order: number;
          free: boolean;
          hasArabicSource: boolean;
          statuses: Record<TranslationTargetLang, ChapterTranslationState>;
          parts?: Partial<Record<StoryPartId, TranslationStatusPartRecord>>;
        }
      >;
    }
  >;
}

export interface TranslationGlossaryTerm {
  id: string;
  canonical: Record<AppLang, string>;
  disallowedPrimaryVariants?: Partial<Record<AppLang, string[]>>;
}

export interface TranslationValidationIssue {
  storyId: string;
  chapterId: string;
  lang: TranslationTargetLang;
  severity: 'error' | 'warning';
  code:
    | 'missing-chapter'
    | 'empty-title'
    | 'block-count-mismatch'
    | 'block-type-mismatch'
    | 'empty-block-text'
    | 'quran-modified'
    | 'quran-ai-translated'
    | 'leftover-arabic'
    | 'glossary-deviation'
    | 'status-mismatch';
  detail: string;
}

export interface StoryLanguageProgressSummary {
  storyId: string;
  titles: Record<AppLang, string>;
  totalChapters: number;
  chaptersWithArabicSource: number;
  byLang: Record<
    TranslationTargetLang,
    {
      done: number;
      needsReview: number;
      missing: number;
      noArabicSource: number;
      errors: number;
      warnings: number;
    }
  >;
}

export interface TranslationValidationReport {
  isValid: boolean;
  totalChaptersWithArabicSource: number;
  totalChaptersMissingArabicSource: number;
  totalsByLang: Record<
    TranslationTargetLang,
    {
      done: number;
      needsReview: number;
      missing: number;
      noArabicSource: number;
      errors: number;
      warnings: number;
    }
  >;
  stories: StoryLanguageProgressSummary[];
  issues: TranslationValidationIssue[];
}

export interface ModularStoryBundleSet {
  meta: StoryMeta;
  ar: StoryLanguageFile;
  en: StoryLanguageFile;
  id: StoryLanguageFile;
  th: StoryLanguageFile;
}

const DEFAULT_STORY_BUNDLES: ModularStoryBundleSet[] = [
  {
    meta: samawalMetaJson as StoryMeta,
    ar: samawalArJson as StoryLanguageFile,
    en: samawalEnJson as StoryLanguageFile,
    id: samawalIdJson as StoryLanguageFile,
    th: samawalThJson as StoryLanguageFile,
  },
  {
    meta: sabaMaribMetaJson as StoryMeta,
    ar: sabaMaribArJson as StoryLanguageFile,
    en: sabaMaribEnJson as StoryLanguageFile,
    id: sabaMaribIdJson as StoryLanguageFile,
    th: sabaMaribThJson as StoryLanguageFile,
  },
  {
    meta: zohraMetaJson as StoryMeta,
    ar: zohraArJson as StoryLanguageFile,
    en: zohraEnJson as StoryLanguageFile,
    id: zohraIdJson as StoryLanguageFile,
    th: zohraThJson as StoryLanguageFile,
  },
  {
    meta: cityOfBrassMetaJson as StoryMeta,
    ar: cityOfBrassArJson as StoryLanguageFile,
    en: cityOfBrassEnJson as StoryLanguageFile,
    id: cityOfBrassIdJson as StoryLanguageFile,
    th: cityOfBrassThJson as StoryLanguageFile,
  },
  {
    meta: amrMetaJson as StoryMeta,
    ar: amrArJson as StoryLanguageFile,
    en: amrEnJson as StoryLanguageFile,
    id: amrIdJson as StoryLanguageFile,
    th: amrThJson as StoryLanguageFile,
  },
  {
    meta: sinbadMetaJson as StoryMeta,
    ar: sinbadArJson as StoryLanguageFile,
    en: sinbadEnJson as StoryLanguageFile,
    id: sinbadIdJson as StoryLanguageFile,
    th: sinbadThJson as StoryLanguageFile,
  },
  {
    meta: antarahMetaJson as StoryMeta,
    ar: antarahArJson as StoryLanguageFile,
    en: antarahEnJson as StoryLanguageFile,
    id: antarahIdJson as StoryLanguageFile,
    th: antarahThJson as StoryLanguageFile,
  },
  {
    meta: kulaybWailMetaJson as StoryMeta,
    ar: kulaybWailArJson as StoryLanguageFile,
    en: kulaybWailEnJson as StoryLanguageFile,
    id: kulaybWailIdJson as StoryLanguageFile,
    th: kulaybWailThJson as StoryLanguageFile,
  },
];

const ARABIC_SCRIPT_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;

function escapeRegExp(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function textMatchesDisallowedVariant(
  text: string,
  variant: string,
  lang: TranslationTargetLang
): boolean {
  const cleanVariant = variant.trim();
  if (!cleanVariant) return false;
  if (lang === 'th') {
    return text.includes(cleanVariant);
  }
  const flags = /^\p{Lu}/u.test(cleanVariant) ? 'u' : 'iu';
  const re = new RegExp(
    `(?:^|[^\\p{L}\\p{N}])${escapeRegExp(cleanVariant)}(?:$|[^\\p{L}\\p{N}])`,
    flags
  );
  return re.test(text);
}

function findGlossaryDeviationsInText(
  text: string,
  lang: TranslationTargetLang,
  terms: TranslationGlossaryTerm[]
): Array<{ variant: string; canonical: string }> {
  if (!text || !text.trim()) return [];
  const hits: Array<{ variant: string; canonical: string }> = [];
  for (const term of terms) {
    const disallowed = term.disallowedPrimaryVariants?.[lang] ?? [];
    for (const variant of disallowed) {
      if (textMatchesDisallowedVariant(text, variant, lang)) {
        hits.push({
          variant,
          canonical: term.canonical[lang],
        });
      }
    }
  }
  return hits;
}

export function validateChapterTranslation(params: {
  storyId: string;
  chapterId: string;
  lang: TranslationTargetLang;
  arBlocks: StoryBlock[];
  translatedChapter:
    | {
        title?: string;
        content?: StoryBlock[];
      }
    | undefined;
  glossaryTerms?: TranslationGlossaryTerm[];
}): TranslationValidationIssue[] {
  const {
    storyId,
    chapterId,
    lang,
    arBlocks,
    translatedChapter,
    glossaryTerms = (glossaryJson.terms as TranslationGlossaryTerm[]) ?? [],
  } = params;

  const issues: TranslationValidationIssue[] = [];

  if (
    !translatedChapter ||
    !Array.isArray(translatedChapter.content) ||
    translatedChapter.content.length === 0
  ) {
    issues.push({
      storyId,
      chapterId,
      lang,
      severity: 'error',
      code: 'missing-chapter',
      detail: 'Chapter translation is missing or has no content blocks.',
    });
    return issues;
  }

  const title = typeof translatedChapter.title === 'string' ? translatedChapter.title.trim() : '';
  if (!title) {
    issues.push({
      storyId,
      chapterId,
      lang,
      severity: 'error',
      code: 'empty-title',
      detail: 'Chapter title is empty.',
    });
  } else {
    if (ARABIC_SCRIPT_RE.test(title)) {
      issues.push({
        storyId,
        chapterId,
        lang,
        severity: 'error',
        code: 'leftover-arabic',
        detail: `Chapter title still contains Arabic script: "${title}"`,
      });
    }
    for (const hit of findGlossaryDeviationsInText(title, lang, glossaryTerms)) {
      issues.push({
        storyId,
        chapterId,
        lang,
        severity: 'warning',
        code: 'glossary-deviation',
        detail: `Title uses "${hit.variant}" instead of canonical "${hit.canonical}".`,
      });
    }
  }

  const trBlocks = translatedChapter.content;
  if (trBlocks.length !== arBlocks.length) {
    issues.push({
      storyId,
      chapterId,
      lang,
      severity: 'error',
      code: 'block-count-mismatch',
      detail: `Expected ${arBlocks.length} blocks matching ar.json, found ${trBlocks.length}.`,
    });
    return issues;
  }

  for (let i = 0; i < arBlocks.length; i += 1) {
    const arBlock = arBlocks[i];
    const trBlock = trBlocks[i];
    if (!trBlock || trBlock.type !== arBlock.type) {
      issues.push({
        storyId,
        chapterId,
        lang,
        severity: 'error',
        code: 'block-type-mismatch',
        detail: `Block[${i}] type "${trBlock?.type ?? 'missing'}" does not match ar.json "${arBlock.type}".`,
      });
      continue;
    }

    if (arBlock.type === 'break') {
      continue;
    }

    if (arBlock.type === 'quran') {
      const trQuran = trBlock as Extract<StoryBlock, { type: 'quran' }>;
      const arLines = JSON.stringify(arBlock.lines ?? []);
      const trLines = JSON.stringify(trQuran.lines ?? []);
      const arSrc = (arBlock.source ?? '').trim();
      const trSrc = (trQuran.source ?? '').trim();
      if (arLines !== trLines || arSrc !== trSrc) {
        issues.push({
          storyId,
          chapterId,
          lang,
          severity: 'error',
          code: 'quran-modified',
          detail: `Quran block[${i}] lines or source differ from ar.json.`,
        });
      }
      const allowedExistingTranslation = (arBlock.translation ?? '').trim();
      const gotTranslation = (trQuran.translation ?? '').trim();
      if (gotTranslation.length > 0 && gotTranslation !== allowedExistingTranslation) {
        issues.push({
          storyId,
          chapterId,
          lang,
          severity: 'error',
          code: 'quran-ai-translated',
          detail: `Quran block[${i}] must preserve empty translation instead of machine/AI translation.`,
        });
      }
      continue;
    }

    if (arBlock.type === 'verse') {
      const trVerse = trBlock as Extract<StoryBlock, { type: 'verse' }>;
      const lines = Array.isArray(trVerse.lines)
        ? trVerse.lines.map((l) => (typeof l === 'string' ? l.trim() : '')).filter(Boolean)
        : [];
      if (lines.length === 0) {
        issues.push({
          storyId,
          chapterId,
          lang,
          severity: 'error',
          code: 'empty-block-text',
          detail: `Verse block[${i}] has no translated lines.`,
        });
      } else {
        const joined = lines.join(' ');
        if (ARABIC_SCRIPT_RE.test(joined)) {
          issues.push({
            storyId,
            chapterId,
            lang,
            severity: 'error',
            code: 'leftover-arabic',
            detail: `Verse block[${i}] contains untranslated Arabic script in main lines.`,
          });
        }
        for (const hit of findGlossaryDeviationsInText(joined, lang, glossaryTerms)) {
          issues.push({
            storyId,
            chapterId,
            lang,
            severity: 'warning',
            code: 'glossary-deviation',
            detail: `Verse block[${i}] uses "${hit.variant}" instead of canonical "${hit.canonical}".`,
          });
        }
      }
      continue;
    }

    // Paragraph ('p') or 'note'
    const trText = typeof (trBlock as { text?: unknown }).text === 'string'
      ? (trBlock as { text: string }).text.trim()
      : '';
    if (!trText) {
      issues.push({
        storyId,
        chapterId,
        lang,
        severity: 'error',
        code: 'empty-block-text',
        detail: `Block[${i}] (${arBlock.type}) is empty.`,
      });
      continue;
    }

    if (ARABIC_SCRIPT_RE.test(trText)) {
      issues.push({
        storyId,
        chapterId,
        lang,
        severity: 'error',
        code: 'leftover-arabic',
        detail: `Block[${i}] (${arBlock.type}) contains untranslated Arabic characters.`,
      });
    }

    for (const hit of findGlossaryDeviationsInText(trText, lang, glossaryTerms)) {
      issues.push({
        storyId,
        chapterId,
        lang,
        severity: 'warning',
        code: 'glossary-deviation',
        detail: `Block[${i}] uses "${hit.variant}" instead of canonical "${hit.canonical}".`,
      });
    }
  }

  return issues;
}

export function validateAllModularStoryTranslations(overrides?: {
  bundles?: ModularStoryBundleSet[];
  statusFile?: TranslationStatusFile;
  glossaryTerms?: TranslationGlossaryTerm[];
}): TranslationValidationReport {
  const bundles = overrides?.bundles ?? DEFAULT_STORY_BUNDLES;
  const statusFile = overrides?.statusFile ?? (translationStatusJson as TranslationStatusFile);
  const glossaryTerms =
    overrides?.glossaryTerms ?? ((glossaryJson.terms as TranslationGlossaryTerm[]) ?? []);

  const issues: TranslationValidationIssue[] = [];
  const stories: StoryLanguageProgressSummary[] = [];

  const totalsByLang: TranslationValidationReport['totalsByLang'] = {
    en: { done: 0, needsReview: 0, missing: 0, noArabicSource: 0, errors: 0, warnings: 0 },
    id: { done: 0, needsReview: 0, missing: 0, noArabicSource: 0, errors: 0, warnings: 0 },
    th: { done: 0, needsReview: 0, missing: 0, noArabicSource: 0, errors: 0, warnings: 0 },
  };

  let totalChaptersWithArabicSource = 0;
  let totalChaptersMissingArabicSource = 0;

  for (const bundle of bundles) {
    const storyId = bundle.meta.id;
    const descriptors = [...(bundle.meta.chapters ?? [])].sort((a, b) => a.order - b.order);
    const arChapters = bundle.ar?.chapters ?? {};

    const byLang: StoryLanguageProgressSummary['byLang'] = {
      en: { done: 0, needsReview: 0, missing: 0, noArabicSource: 0, errors: 0, warnings: 0 },
      id: { done: 0, needsReview: 0, missing: 0, noArabicSource: 0, errors: 0, warnings: 0 },
      th: { done: 0, needsReview: 0, missing: 0, noArabicSource: 0, errors: 0, warnings: 0 },
    };

    let chaptersWithArabicSource = 0;

    for (const desc of descriptors) {
      const arChapter = arChapters[desc.id];
      const partIds: StoryPartId[] = ['emotional', 'sira'];
      const arPartEntries = arChapter?.parts
        ? partIds
            .map((pid) => ({ partId: pid, part: arChapter.parts?.[pid] }))
            .filter(
              (entry): entry is { partId: StoryPartId; part: NonNullable<typeof entry.part> } =>
                Boolean(entry.part && Array.isArray(entry.part.content) && entry.part.content.length > 0)
            )
        : [];
      const isMultiPart = arPartEntries.length > 0;
      const arBlocks = Array.isArray(arChapter?.content) ? arChapter.content : [];
      const hasArabicSource = isMultiPart ? arPartEntries.length > 0 : arBlocks.length > 0;

      if (hasArabicSource) {
        chaptersWithArabicSource += 1;
        totalChaptersWithArabicSource += 1;
      } else {
        totalChaptersMissingArabicSource += 1;
      }

      const statusEntry = statusFile?.stories?.[storyId]?.chapters?.[desc.id];

      for (const lang of TARGET_TRANSLATION_LANGS) {
        if (!hasArabicSource) {
          byLang[lang].noArabicSource += 1;
          totalsByLang[lang].noArabicSource += 1;
          continue;
        }

        const langChapters = bundle[lang]?.chapters ?? {};
        const trChapter = langChapters[desc.id];

        if (isMultiPart) {
          const partStates: ChapterTranslationState[] = [];
          for (const { partId, part } of arPartEntries) {
            const trPart = trChapter?.parts?.[partId];
            const declaredStatus: ChapterTranslationState =
              statusEntry?.parts?.[partId]?.statuses?.[lang] ??
              statusEntry?.statuses?.[lang] ??
              'missing';
            const partIssues = validateChapterTranslation({
              storyId,
              chapterId: `${desc.id}:${partId}`,
              lang,
              arBlocks: part.content,
              translatedChapter: trPart,
              glossaryTerms,
            });
            const hasPresentPart = Boolean(
              trPart && Array.isArray(trPart.content) && trPart.content.length > 0
            );
            if (!hasPresentPart) {
              partStates.push('missing');
              if (declaredStatus !== 'missing') {
                issues.push({
                  storyId,
                  chapterId: `${desc.id}:${partId}`,
                  lang,
                  severity: 'error',
                  code: 'status-mismatch',
                  detail: `translation-status.json marks "${declaredStatus}" but part "${partId}" is empty/missing.`,
                });
                byLang[lang].errors += 1;
                totalsByLang[lang].errors += 1;
              }
              continue;
            }

            const blockingErrors = partIssues.filter((it) => it.severity === 'error');
            const warnings = partIssues.filter((it) => it.severity === 'warning');
            if (blockingErrors.length > 0 && declaredStatus !== 'missing') {
              issues.push(...partIssues);
              byLang[lang].errors += blockingErrors.length;
              totalsByLang[lang].errors += blockingErrors.length;
              byLang[lang].warnings += warnings.length;
              totalsByLang[lang].warnings += warnings.length;
            } else if (blockingErrors.length > 0 && declaredStatus === 'missing') {
              partStates.push('missing');
              for (const err of blockingErrors) {
                issues.push({ ...err, severity: 'warning' });
                byLang[lang].warnings += 1;
                totalsByLang[lang].warnings += 1;
              }
              continue;
            } else {
              issues.push(...warnings);
              byLang[lang].warnings += warnings.length;
              totalsByLang[lang].warnings += warnings.length;
            }
            partStates.push(declaredStatus);
          }

          if (partStates.length > 0 && partStates.every((s) => s === 'done')) {
            byLang[lang].done += 1;
            totalsByLang[lang].done += 1;
          } else if (partStates.some((s) => s === 'missing')) {
            byLang[lang].missing += 1;
            totalsByLang[lang].missing += 1;
          } else {
            byLang[lang].needsReview += 1;
            totalsByLang[lang].needsReview += 1;
          }
          continue;
        }

        const declaredStatus: ChapterTranslationState =
          statusEntry?.statuses?.[lang] ?? 'missing';

        const chIssues = validateChapterTranslation({
          storyId,
          chapterId: desc.id,
          lang,
          arBlocks,
          translatedChapter: trChapter,
          glossaryTerms,
        });

        // Distinguish truly missing chapters (expected when still in progress) from structural errors on present translations
        const hasPresentTranslation = Boolean(
          trChapter && Array.isArray(trChapter.content) && trChapter.content.length > 0
        );

        if (!hasPresentTranslation) {
          byLang[lang].missing += 1;
          totalsByLang[lang].missing += 1;
          if (declaredStatus !== 'missing') {
            const mismatchIssue: TranslationValidationIssue = {
              storyId,
              chapterId: desc.id,
              lang,
              severity: 'error',
              code: 'status-mismatch',
              detail: `translation-status.json marks "${declaredStatus}" but chapter is empty/missing.`,
            };
            issues.push(mismatchIssue);
            byLang[lang].errors += 1;
            totalsByLang[lang].errors += 1;
          }
          continue;
        }

        const blockingErrors = chIssues.filter((it) => it.severity === 'error');
        const warnings = chIssues.filter((it) => it.severity === 'warning');

        if (blockingErrors.length > 0 && declaredStatus !== 'missing') {
          issues.push(...chIssues);
          byLang[lang].errors += blockingErrors.length;
          totalsByLang[lang].errors += blockingErrors.length;
          byLang[lang].warnings += warnings.length;
          totalsByLang[lang].warnings += warnings.length;
        } else if (blockingErrors.length > 0 && declaredStatus === 'missing') {
          // Unrepaired legacy/summary shell marked "missing" until full 1-to-1 translation is written
          byLang[lang].missing += 1;
          totalsByLang[lang].missing += 1;
          for (const err of blockingErrors) {
            issues.push({ ...err, severity: 'warning' });
            byLang[lang].warnings += 1;
            totalsByLang[lang].warnings += 1;
          }
          continue;
        } else {
          issues.push(...warnings);
          byLang[lang].warnings += warnings.length;
          totalsByLang[lang].warnings += warnings.length;
        }

        if (declaredStatus === 'done') {
          byLang[lang].done += 1;
          totalsByLang[lang].done += 1;
        } else if (declaredStatus === 'needs-review') {
          byLang[lang].needsReview += 1;
          totalsByLang[lang].needsReview += 1;
        } else {
          byLang[lang].missing += 1;
          totalsByLang[lang].missing += 1;
        }
      }
    }

    stories.push({
      storyId,
      titles: bundle.meta.titles,
      totalChapters: descriptors.length,
      chaptersWithArabicSource,
      byLang,
    });
  }

  const hasBlockingErrors = issues.some((it) => it.severity === 'error');

  return {
    isValid: !hasBlockingErrors,
    totalChaptersWithArabicSource,
    totalChaptersMissingArabicSource,
    totalsByLang,
    stories,
    issues,
  };
}

export type ChapterLanguageAvailabilityState =
  | 'translated'
  | 'fallback'
  | 'missing';

export type ChapterLanguageAvailabilityMap = Record<
  AppLang,
  ChapterLanguageAvailabilityState
>;

export function getStoryChapterLanguageAvailability(
  storyId: string,
  chapterId: string
): ChapterLanguageAvailabilityMap {
  const bundle = DEFAULT_STORY_BUNDLES.find((b) => b.meta.id === storyId);
  if (!bundle) {
    return {
      ar: 'missing',
      en: 'missing',
      id: 'missing',
      th: 'missing',
    };
  }

  const chapterHasContent = (ch: StoryLanguageFile['chapters'][string] | undefined): boolean => {
    if (!ch || typeof ch.title !== 'string' || !ch.title.trim()) return false;
    if (Array.isArray(ch.content) && ch.content.length > 0) return true;
    if (ch.parts) {
      return Object.values(ch.parts).some(
        (part) => Boolean(part && Array.isArray(part.content) && part.content.length > 0)
      );
    }
    return false;
  };

  const arCh = bundle.ar?.chapters?.[chapterId];
  const hasAr = chapterHasContent(arCh);

  const checkTarget = (l: TranslationTargetLang): ChapterLanguageAvailabilityState => {
    const ch = bundle[l]?.chapters?.[chapterId];
    if (chapterHasContent(ch)) return 'translated';
    return hasAr ? 'fallback' : 'missing';
  };

  return {
    ar: hasAr ? 'translated' : 'missing',
    en: checkTarget('en'),
    id: checkTarget('id'),
    th: checkTarget('th'),
  };
}
