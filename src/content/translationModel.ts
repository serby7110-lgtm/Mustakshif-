/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Shared model constant and types for the dev-only Translation Workbench.
 */

export const TRANSLATION_MODEL = 'gemini-4-hydrogen';
export const TRANSLATION_DAILY_QUOTA_ESTIMATE = 200;

export type WorkbenchTargetLang = 'en' | 'id' | 'th';
export const WORKBENCH_TARGET_LANGS: readonly WorkbenchTargetLang[] = ['en', 'id', 'th'];

export interface TranslationChunkInputItem {
  i: number;
  type: 'p' | 'note' | 'meta';
  text: string;
}

export interface TranslationGlossaryTerm {
  ar: string;
  en?: string;
  id?: string;
  th?: string;
  type?: string;
}

export interface TranslationPackOutput {
  packId: string;
  lang: WorkbenchTargetLang;
  status: 'needs-review';
  model: string;
  date: string;
  story: {
    title: string;
    banner: string;
  };
  chapters: Record<
    string,
    {
      title: string;
      parts: Record<
        string,
        {
          title: string;
          blocks: Array<string | null>;
        }
      >;
    }
  >;
  entities: Record<
    string,
    {
      name: string;
      summary: string;
    }
  >;
}
