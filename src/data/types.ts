/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Mustakshif Encyclopedia Data Models (مستكشف)
 */

import taxonomyJson from '../../app/src/main/assets/content/taxonomy.json';
import mythsJson from '../../app/src/main/assets/content/myths.json';
import longFormEntriesJson from '../../app/src/main/assets/content/longform.json';

export type ContentStatus = 'COMPLETE' | 'PARTIAL' | 'STRUCTURE';
export type ContentCollection = 'MYTHS' | 'AZAMA' | 'LONGFORM';
export type ContentAccess = 'FREE' | 'PREMIUM_TEASER' | 'PREMIUM';

export type MythCategory =
  | 'gods'
  | 'creatures'
  | 'places'
  | 'heroes'
  | 'rituals'
  | 'personalities'
  | 'sa3aleek'
  | 'kings'
  | 'seers';
export type MythTag = 'رعب' | 'تاريخ' | 'خرافي';
export type MythEra = 'جاهلية' | 'صدر الإسلام' | 'العصر العباسي' | string;
export type MythSource = { title: string; author: string; year: string };
export type MythTimelinePoint = { era: string; note: string };

export interface MythChapter {
  id: string;
  index: number;
  title: string;
  evidenceLabel: string;
  isAppendix: boolean;
  isFree: boolean;
  estimatedWords: number;
  contentPending: boolean;
  paragraphs: string[];
  wordCount?: number;
  estimatedReadingMinutes?: number;
}

export interface MythMetadata {
  chaptersCount?: number;
  totalWords?: number;
  estimatedReadingMinutes?: number;
  quotes?: { text: string; source: string; type: string }[];
  motifs?: string[];
  themes?: string[];
  cast?: string[];
  gameHooks: string[];
  writingHooks: string[];
}

export interface CategoryMetaItem {
  key: MythCategory;
  label: string;
  shortLabel: string;
  icon: 'runner' | 'crown' | 'crystal-ball' | 'sparkles' | 'landmark' | 'flame' | 'users' | 'sword';
  tileTint: string;
  accentHex: string;
  subLabel?: string;
  countLabel?: string;
}

export type MythReliability = 'historical' | 'reported-in-sources' | 'legendary';

export interface MythContentBlock {
  type: 'p' | 'note' | 'verse';
  text?: string;
  lines?: string[];
}

export interface MythEntry {
  id: string;
  name: string;
  latinName: string;
  category: MythCategory;
  subGroup?: string;
  typeLabel: string;
  heroImage: string;
  reliability?: MythReliability;
  period?: string;
  summary: string;
  body: string[];
  blocks?: MythContentBlock[];
  sources: { title: string; author: string; year: string }[];
  timeline: { era: string; note: string }[];
  region: string;
  related: string[];
  tags: ('رعب' | 'تاريخ' | 'خرافي')[];
  approxYear?: number;
  mythTradition?: string;
  mythAnalysis?: string;
  isAvailable?: boolean;
  status?: ContentStatus;
  caution?: string;
  sensitive?: boolean;
  wordCount?: number;
  isLongForm?: boolean;
  isModularStory?: boolean;
  hasDeepStory?: boolean;
  isPremium?: boolean;
  isHistorical?: boolean;
  entryType?: string;
  evidenceLabels?: string[];
  targetWords?: number;
  requiredSubscription?: string;
  entityId?: string;
  entityIds?: string[];
  chapters?: MythChapter[];
  metadata?: MythMetadata;
}

const CANONICAL_ID_ALIASES: Record<string, string> = {
  ghul: 'myth-ghul',
  'al-ghul': 'myth-ghul',
  anqa: 'myth-anqa',
  'al-anqa': 'myth-anqa',
  irm: 'myth-irm',
  'iram-dhat-al-imad': 'myth-irm',
  allat: 'myth-allat',
  'al-lat': 'myth-allat',
  jinn: 'myth-jinn',
  'al-jinn': 'myth-jinn',
  aluzza: 'myth-aluzza',
  'al-uzza': 'myth-aluzza',
  manat: 'myth-manat',
  hubal: 'myth-hubal',
  'hubal-story': 'myth-hubal',
  wadd: 'myth-wadd',
  suwa: 'myth-suwa',
  yaghuth: 'myth-yaghuth',
  yauq: 'myth-yauq',
  nasr: 'myth-nasr',
  saqlaba: 'myth-saqlaba',
  'al-si-la': 'myth-saqlaba',
  qutrub: 'myth-qutrub',
  umm_duwais: 'myth-umm_duwais',
  nasanis: 'myth-nasanis',
  nasnas: 'myth-nasanis',
  hama: 'myth-hama',
  'al-hama': 'myth-hama',
  ifrit: 'myth-ifrit',
  'al-ifrit': 'myth-ifrit',
  marid: 'myth-marid',
  'al-marid': 'myth-marid',
  wad_abqar: 'myth-wad_abqar',
  'wadi-abqar': 'myth-wad_abqar',
  qaf: 'myth-qaf',
  'jabal-qaf': 'myth-qaf',
  val_waqwaq: 'myth-val_waqwaq',
  'waq-waq': 'myth-val_waqwaq',
  zir_salem: 'myth-zir_salem',
  'al-zeer-salem': 'myth-zir_salem',
  sayf: 'myth-sayf',
  'sayf-dhi-yazan': 'myth-sayf',
  sulayk: 'myth-al-sulayk',
  'al-sulayk': 'myth-al-sulayk',
  jadhima: 'myth-jadhima',
  'jadhima-al-abrash': 'myth-jadhima',
  'shiqq-satih': 'myth-shiqq-satih',
  'al-shiqq': 'myth-shiqq-satih',
  'kahana-arrafa': 'myth-kahana',
  sad: 'myth-sad',
  'al-sada': 'myth-sad',
  'dhul-qarnayn': 'lf-dhul-qarnayn',
  'ibn-battuta': 'lf-ibn-battuta',
  'lf-sinbad': 'sinbad',
  'sinbad-v1': 'sinbad',
  'sinbad-v2': 'sinbad',
  'sinbad-v3': 'sinbad',
  'sinbad-v4': 'sinbad',
  'sinbad-v5': 'sinbad',
  'sinbad-v6': 'sinbad',
  'sinbad-v7': 'sinbad',
  'myth-antarah': 'antarah',
  antara: 'antarah',
  'myth-al-samawal': 'samawal',
  'al-samawal': 'samawal',
  'myth-amr': 'amr',
  'people-of-aad': 'myth-sad',
  'people-of-thamud': 'myth-samud',
  roc: 'myth-anqa',
  rukh: 'sinbad',
  'az-hut': 'az-w25',
  'az-jasad': 'az-w26',
  'az-ghashi': 'az-w27',
};

export function resolveCanonicalId(id?: string | null): string {
  if (!id || typeof id !== 'string') return '';
  const trimmed = id.trim();
  if (!trimmed) return '';
  if (CANONICAL_ID_ALIASES[trimmed]) return CANONICAL_ID_ALIASES[trimmed];
  if (
    trimmed === 'sinbad' ||
    trimmed === 'antarah' ||
    trimmed === 'city-of-brass' ||
    trimmed === 'zohra-and-the-ghoula' ||
    trimmed === 'saba-marib' ||
    trimmed === 'samawal' ||
    trimmed === 'amr' ||
    trimmed === 'kulayb-wail' ||
    trimmed === 'ibn-battuta-rihla' ||
    trimmed === 'tubba-al-yamani' ||
    trimmed === 'yarub-ibn-qahtan' ||
    trimmed.startsWith('myth-') ||
    trimmed.startsWith('lf-') ||
    trimmed.startsWith('az-') ||
    trimmed.startsWith('civ-') ||
    trimmed.startsWith('pd-')
  ) {
    return trimmed;
  }
  return `myth-${trimmed}`;
}

const isPlaceholderText = (text: unknown): boolean => {
  if (typeof text !== 'string') return true;
  const trimmed = text.trim();
  return trimmed.length === 0 || trimmed === 'contentPending' || trimmed.includes('contentPending');
};

export function isEntryAvailable(entry: Partial<MythEntry> | null | undefined): boolean {
  if (!entry) return false;
  if (entry.status === 'STRUCTURE') return false;
  if (entry.isAvailable === false && entry.status !== 'PARTIAL') return false;
  if (
    entry.isModularStory ||
    entry.id === 'sinbad' ||
    entry.id === 'antarah' ||
    entry.id === 'city-of-brass' ||
    entry.id === 'zohra-and-the-ghoula' ||
    entry.id === 'saba-marib' ||
    entry.id === 'samawal' ||
    entry.id === 'amr' ||
    entry.id === 'kulayb-wail' ||
    entry.id === 'ibn-battuta-rihla' ||
    entry.id === 'tubba-al-yamani' ||
    entry.id === 'yarub-ibn-qahtan'
  ) {
    return true;
  }
  if (typeof entry.summary === 'string' && entry.summary.includes('contentPending')) return false;
  if (Array.isArray(entry.chapters) && entry.chapters.length > 0) {
    const filledChapters = entry.chapters.filter(
      (ch) =>
        Boolean(ch) &&
        !ch.contentPending &&
        !isPlaceholderText(ch.title) &&
        Array.isArray(ch.paragraphs) &&
        ch.paragraphs.length > 0 &&
        !ch.paragraphs.some((p) => isPlaceholderText(p))
    );
    if (entry.status === 'PARTIAL') {
      return filledChapters.length > 0;
    }
    return filledChapters.length === entry.chapters.length;
  }
  if (!Array.isArray(entry.body) || entry.body.length === 0) return false;
  if (entry.body.some((p) => isPlaceholderText(p))) return false;
  return true;
}

const baseMyths: MythEntry[] = (mythsJson as unknown as MythEntry[]).map((entry) => ({
  ...entry,
  status: entry.status ?? 'COMPLETE',
}));

interface RawLongFormJson extends Omit<MythEntry, 'category'> {
  category: string;
  categoryKey?: MythCategory;
  entryType: string;
  isAvailable?: boolean;
  status?: ContentStatus;
  isLongForm: boolean;
  isPremium: boolean;
  isHistorical: boolean;
  requiredSubscription: string;
  evidenceLabels: string[];
  targetWords: number;
  chapters: MythChapter[];
  metadata?: MythMetadata;
}

const normalizedLongFormMyths: MythEntry[] = (longFormEntriesJson as unknown as RawLongFormJson[]).map(
  (entry) => ({
    id: entry.id,
    name: entry.name,
    latinName: entry.latinName,
    category: entry.categoryKey || 'personalities',
    typeLabel: entry.entryType || entry.typeLabel,
    heroImage:
      typeof entry?.heroImage === 'string' && entry.heroImage.trim()
        ? entry.heroImage.startsWith('/')
          ? entry.heroImage
          : `/${entry.heroImage}`
        : '',
    summary: entry.summary,
    body: entry.body || [],
    sources: entry.sources || [],
    timeline: entry.timeline || [],
    region: entry.region,
    related: entry.related || [],
    tags: entry.tags || [],
    approxYear: entry.approxYear,
    isAvailable: entry.isAvailable,
    status: entry.status ?? 'COMPLETE',
    caution: entry.caution,
    sensitive: entry.sensitive,
    isLongForm: entry.isLongForm,
    isPremium: entry.isPremium,
    isHistorical: entry.isHistorical,
    entryType: entry.entryType,
    evidenceLabels: entry.evidenceLabels || [],
    targetWords: entry.targetWords,
    requiredSubscription: entry.requiredSubscription,
    entityId: entry.entityId,
    entityIds: entry.entityIds,
    chapters: entry.chapters || [],
    metadata: entry.metadata,
  })
);

const mergedMap = new Map<string, MythEntry>();
for (const entry of baseMyths) {
  mergedMap.set(entry.id, entry);
}
for (const entry of normalizedLongFormMyths) {
  mergedMap.set(entry.id, entry);
}

export const myths: MythEntry[] = Array.from(mergedMap.values()).filter(isEntryAvailable);

const countFor = (cat: MythCategory): number =>
  myths.filter((m) => m.category === cat).length;

interface RawTaxonomyCategory {
  key: MythCategory;
  label: string;
  shortLabel: string;
  subLabel: string;
  countSuffix: string;
  icon: CategoryMetaItem['icon'];
  tileTint: string;
  accentHex: string;
}

const taxonomyCategories = taxonomyJson.mythCategories as unknown as RawTaxonomyCategory[];

export const CATEGORY_META: Record<MythCategory, CategoryMetaItem> = taxonomyCategories.reduce(
  (acc, item) => {
    acc[item.key] = {
      key: item.key,
      label: item.label,
      shortLabel: item.shortLabel,
      icon: item.icon,
      tileTint: item.tileTint,
      accentHex: item.accentHex,
      subLabel: item.subLabel,
      countLabel: `${countFor(item.key)} ${item.countSuffix}`,
    };
    return acc;
  },
  {} as Record<MythCategory, CategoryMetaItem>
);

export const CATEGORY_LABELS: Record<MythCategory, string> = taxonomyCategories.reduce(
  (acc, item) => {
    acc[item.key] = item.label;
    return acc;
  },
  {} as Record<MythCategory, string>
);

export const TAXONOMY_COLLECTIONS = taxonomyJson.collections;

/**
 * Helper: Find a myth by ID (accepts canonical IDs and legacy aliases)
 */
export function getMythById(id: string, dataset: MythEntry[] = myths): MythEntry | undefined {
  if (!id) return undefined;
  const direct = dataset.find((m) => m.id === id);
  if (direct) return direct;
  const canonical = resolveCanonicalId(id);
  return dataset.find((m) => m.id === canonical);
}

/**
 * Helper: Filter myths by category
 */
export function byCategory(c: MythEntry['category'], dataset: MythEntry[] = myths): MythEntry[] {
  return dataset.filter((m) => m.category === c);
}

/**
 * Helper: Get related myth entries for a given myth entry
 */
export function getRelated(entry: MythEntry, dataset: MythEntry[] = myths): MythEntry[] {
  if (!entry || !entry.related) return [];
  const relatedSet = new Set(entry.related.map((r) => resolveCanonicalId(r)));
  return dataset.filter((m) => relatedSet.has(m.id) || entry.related.includes(m.id));
}
