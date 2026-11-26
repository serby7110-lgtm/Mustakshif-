/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Studio Hooks Extraction, Filter, and Export Utilities
 * For story writers and researchers exploring Arab mythology.
 */

import { DeepStoriesMap } from '../data/storyTypes';
import { MythEntry, resolveCanonicalId } from '../data/types';

export type HookType = 'writing';

export interface AggregatedHook {
  id: string;
  text: string;
  type: HookType;
  mythId: string;
  mythName: string;
  mythCategory: string;
  themes: string[];
}

export interface CategoryFilterOption {
  id: string;
  label: string;
}

export const STUDIO_CATEGORY_OPTIONS: CategoryFilterOption[] = [
  { id: 'all', label: 'الكل' },
  { id: 'creatures', label: 'كائنات' },
  { id: 'places', label: 'أماكن' },
  { id: 'gods', label: 'آلهة' },
  { id: 'heroes', label: 'أبطال' },
  { id: 'personalities', label: 'شخصيات' },
  { id: 'rituals', label: 'طقوس' },
  { id: 'sa3aleek', label: 'صعاليك' },
  { id: 'kings', label: 'ملوك' },
  { id: 'seers', label: 'عرافون' },
];

/**
 * Resolves a myth entry for a given story key (e.g. 'ghul', 'irm', 'al-ghul')
 */
export function resolveMythForStoryKey(
  storyKey: string,
  mythEntries: MythEntry[] = []
): MythEntry | undefined {
  if (!storyKey || !Array.isArray(mythEntries)) return undefined;
  const safeEntries = mythEntries.filter(Boolean);

  // Direct ID match
  const exact = safeEntries.find((m) => m.id === storyKey);
  if (exact) return exact;

  // Canonical prefixed ID match (e.g., sulayk -> myth-al-sulayk, ghul -> myth-ghul, dhul-qarnayn -> lf-dhul-qarnayn)
  const canonical = resolveCanonicalId(storyKey);
  const byCanonical = safeEntries.find(
    (m) => m.id === canonical || resolveCanonicalId(m.id) === canonical
  );
  if (byCanonical) return byCanonical;

  // Stripped myth-/lf-/al- fallback
  const bare = storyKey.replace(/^myth-/, '').replace(/^lf-/, '').replace(/^al-/, '');
  const byBare = safeEntries.find((m) => {
    const mCanon = resolveCanonicalId(m.id);
    return (
      m.id === `myth-${bare}` ||
      m.id === `myth-al-${bare}` ||
      m.id === `lf-${bare}` ||
      m.id === bare ||
      mCanon === `myth-${bare}` ||
      mCanon === `myth-al-${bare}` ||
      mCanon === `lf-${bare}`
    );
  });
  if (byBare) return byBare;

  // Name substring fallback
  const byName = safeEntries.find(
    (m) =>
      (m.name ?? '').includes(storyKey) ||
      (m.latinName && m.latinName.toLowerCase().includes(storyKey.toLowerCase()))
  );
  if (byName) return byName;

  return undefined;
}

/**
 * Extracts and aggregates all writingHooks from stories
 */
export function getAggregatedHooks(
  stories: DeepStoriesMap = {},
  mythEntries: MythEntry[] = []
): AggregatedHook[] {
  if (!stories || typeof stories !== 'object') return [];
  const safeEntries = Array.isArray(mythEntries) ? mythEntries : [];
  const result: AggregatedHook[] = [];

  for (const [storyKey, story] of Object.entries(stories)) {
    if (!story) continue;

    const matchedMyth = resolveMythForStoryKey(storyKey, safeEntries);
    const mythId = matchedMyth?.id ?? storyKey;
    const mythName = matchedMyth?.name ?? storyKey;
    const mythCategory = matchedMyth?.category ?? 'other';
    const themes = Array.isArray(story.themes) ? story.themes : [];

    // Writing hooks
    if (Array.isArray(story.writingHooks)) {
      story.writingHooks.forEach((hookText, index) => {
        if (!hookText || typeof hookText !== 'string') return;
        result.push({
          id: `${storyKey}_writing_${index}`,
          text: hookText.trim(),
          type: 'writing',
          mythId,
          mythName,
          mythCategory,
          themes,
        });
      });
    }
  }

  return result;
}

/**
 * Returns the unique union of all themes across all stories
 */
export function extractAllThemes(stories: DeepStoriesMap = {}): string[] {
  if (!stories || typeof stories !== 'object') return [];
  const set = new Set<string>();
  for (const story of Object.values(stories)) {
    if (!story || !Array.isArray(story.themes)) continue;
    for (const theme of story.themes) {
      if (theme && typeof theme === 'string') {
        const trimmed = theme.trim();
        if (trimmed) set.add(trimmed);
      }
    }
  }
  return Array.from(set);
}

/**
 * Filters hooks by selected category and theme
 */
export function filterHooks(
  hooks: AggregatedHook[] = [],
  selectedCategory: string,
  selectedTheme: string
): AggregatedHook[] {
  if (!Array.isArray(hooks)) return [];
  return hooks.filter((hook) => {
    if (!hook) return false;
    // Category match
    if (selectedCategory && selectedCategory !== 'all') {
      if (hook.mythCategory !== selectedCategory) {
        return false;
      }
    }

    // Theme match
    if (selectedTheme && selectedTheme !== 'all') {
      if (!Array.isArray(hook.themes) || !hook.themes.includes(selectedTheme)) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Formats a list of hooks into a clean plain-text list for clipboard/export:
 * "${hookText} — ${mythName}"
 */
export function formatHooksForExport(hooks: AggregatedHook[]): string {
  if (!hooks || hooks.length === 0) return '';
  return hooks.map((h) => `${h.text} — ${h.mythName}`).join('\n\n');
}

export interface AggregatedQuote {
  id: string;
  text: string;
  source: string;
  type: 'نص حرفي' | 'بأسلوب المصدر' | string;
  mythId: string;
  mythName: string;
}

/**
 * Extracts and aggregates all quotes from stories.json
 */
export function getAggregatedQuotes(
  stories: DeepStoriesMap = {},
  mythEntries: MythEntry[] = []
): AggregatedQuote[] {
  if (!stories || typeof stories !== 'object') return [];
  const safeEntries = Array.isArray(mythEntries) ? mythEntries : [];
  const result: AggregatedQuote[] = [];

  for (const [storyKey, story] of Object.entries(stories)) {
    if (!story || !Array.isArray(story.quotes)) continue;

    const matchedMyth = resolveMythForStoryKey(storyKey, safeEntries);
    const mythId = matchedMyth?.id ?? storyKey;
    const mythName = matchedMyth?.name ?? storyKey;

    story.quotes.forEach((q, index) => {
      if (!q || typeof q.text !== 'string' || !q.text.trim()) return;
      result.push({
        id: `${storyKey}_quote_${index}`,
        text: q.text.trim(),
        source: (q.source ?? '').trim(),
        type: (q.type ?? 'نص حرفي').trim(),
        mythId,
        mythName,
      });
    });
  }

  return result;
}

/**
 * Filters quotes by type (الكل / نص حرفي / بأسلوب المصدر) and search input
 * with Arabic normalization (alef/hamza/taa-marbuta folding).
 */
export function filterQuotes(
  quotes: AggregatedQuote[] = [],
  typeFilter: string,
  searchQuery: string,
  normalizer?: (t: string) => string
): AggregatedQuote[] {
  if (!Array.isArray(quotes)) return [];
  const normalize = normalizer || ((t: string) => (t ?? '').trim().toLowerCase());
  const normQuery = searchQuery ? normalize(searchQuery) : '';

  return quotes.filter((quote) => {
    if (!quote) return false;
    // Type filter
    if (typeFilter && typeFilter !== 'all' && typeFilter !== 'الكل') {
      if (quote.type !== typeFilter) {
        return false;
      }
    }

    // Search filter across text, source, and mythName
    if (normQuery) {
      const normText = normalize(quote.text ?? '');
      const normSource = normalize(quote.source ?? '');
      const normMyth = normalize(quote.mythName ?? '');

      if (
        !normText.includes(normQuery) &&
        !normSource.includes(normQuery) &&
        !normMyth.includes(normQuery)
      ) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Formats quote for copy: text + " — " + source
 */
export function formatQuoteForCopy(quote?: AggregatedQuote | null): string {
  if (!quote) return '';
  return `${quote.text ?? ''} — ${quote.source ?? ''}`;
}

