/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Kitab al-Azama (Al-Azhar Manuscript 94023) Types & Category Registry
 */

import taxonomyJson from '../../app/src/main/assets/content/taxonomy.json';

export type AzamaCategory =
  | 'tabaqat'
  | 'mawadd'
  | 'malaika'
  | 'nar'
  | 'janna'
  | 'bad'
  | 'ashrat'
  | 'makh'
  | 'hashr';

export type AzamaTag = 'مروي' | 'متخيَّل' | 'مخطوط';

export interface AzamaEntry {
  id: string;
  title: string;
  cat: AzamaCategory;
  world: number;
  page: number;
  quote: string;
  note: string;
  tag: AzamaTag | string;
  related: string[];
  sensitive?: boolean;
  caution?: string;
}

export interface AzamaCategoryMeta {
  id: AzamaCategory;
  label: string;
  color: string;
}

export const AZAMA_CATEGORIES: readonly AzamaCategoryMeta[] =
  taxonomyJson.azamaCategories as unknown as readonly AzamaCategoryMeta[];

export const AZAMA_CATEGORY_MAP: Record<AzamaCategory, AzamaCategoryMeta> =
  AZAMA_CATEGORIES.reduce((acc, item) => {
    acc[item.id] = item;
    return acc;
  }, {} as Record<AzamaCategory, AzamaCategoryMeta>);
