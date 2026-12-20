/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Mustakshif Storage & Preferences Service (مستكشف)
 * Local persistence for bookmarks, reading history, dark-teal theme, and onboarding.
 * Equivalent to AsyncStorage/SQLite on mobile platforms with graceful fallback
 * and runtime type guards against corrupted or malformed stored values.
 */

import {
  FontSize,
  ArabicFontId,
  EnglishFontId,
  FONT_SETTINGS_EVENT,
  normalizeFontSize,
  normalizeArabicFont,
  normalizeEnglishFont,
  applyTypographyToDocument,
} from '../utils/typography';
import {
  DEFAULT_READER_SETTINGS,
  type ReaderArabicFontId,
  type ReaderLineHeightId,
  type ReaderSettings,
  type ReaderThemeId,
  normalizeReaderArabicFont,
  normalizeReaderLineHeight,
  normalizeReaderTheme,
} from '../utils/readerSettings';

export type {
  FontSize,
  ArabicFontId,
  EnglishFontId,
  ReaderSettings,
  ReaderThemeId,
  ReaderLineHeightId,
  ReaderArabicFontId,
};
export const READER_SETTINGS_EVENT = 'mustakshif:reader-settings-changed';
import { resolveCanonicalId } from './types';

const STORAGE_KEYS = {
  BOOKMARKS: 'mustakshif_saved_ids_v1',
  HISTORY: 'mustakshif_history_ids_v1',
  THEME_MODE: 'mustakshif_theme_mode_v1',
  FONT_SIZE: 'mustakshif_font_size_v1',
  ARABIC_FONT: 'mustakshif_ar_font_v2',
  ENGLISH_FONT: 'mustakshif_en_font_v2',
  ONBOARDING: 'mustakshif_onboarding_v1',
  LAST_READ: 'mustakshif_last_read_v1',
  STUDIO_FAVORITES: 'mustakshif_studio_favorites_v1',
  MYTH_PROGRESS: 'mustakshif_myth_progress_v2',
  LIBRARY_VIEW_MODE: 'mustakshif_library_view_v2',
  AZAMA_VIEW_MODE: 'mustakshif_azama_view_v1',
  MAP_SHEETS_COUNT: 'mustakshif_map_sheets_v2',
  DARK_READING_MINUTES: 'mustakshif_dark_minutes_v2',
  READ_CHAPTERS: 'mustakshif_read_chapters_v2',
  FAVORITE_QUOTES: 'mustakshif_favorite_quotes_v1',
  CIV_SEGMENT: 'mustakshif_civ_segment_v1',
  DUAL_NARRATIVE_VIEW: 'mustakshif_dual_narrative_view_v1',
  MYTH_DUAL_NARRATIVE_VIEW: 'mustakshif_myth_dual_narrative_view_v1',
  SENT_MESSAGES_COUNT: 'mustakshif_sent_messages_count',
  AUTO_DARK_MODE: 'mustakshif_auto_dark_mode_v1',
  DAILY_MYTH_NOTIFICATION_ENABLED: 'mustakshif_daily_myth_notif_enabled_v1',
  DAILY_MYTH_LAST_FIRED_DATE: 'mustakshif_daily_myth_last_fired_date_v1',
  STORY_PARAGRAPH_PROGRESS: 'mustakshif_story_paragraph_progress_v1',
  READER_THEME: 'mustakshif_reader_theme_v1',
  READER_LINE_HEIGHT: 'mustakshif_reader_line_height_v1',
  READER_ARABIC_FONT: 'mustakshif_reader_arabic_font_v2',
  READER_KEEP_SCREEN_ON: 'mustakshif_reader_keep_screen_on_v1',
  READER_DISCLAIMER_COLLAPSED: 'mustakshif_reader_disclaimer_collapsed_v1',
  READER_READ_NOTES_IN_TTS: 'mustakshif_reader_read_notes_tts_v1',
  READER_READ_VERSES_IN_TTS: 'mustakshif_reader_read_verses_tts_v1',
  STORY_ACTIVE_PART: 'mustakshif_story_active_part_v1',
} as const;

export type ThemeMode = 'light' | 'dark' | 'darkTeal';
export type StoredStoryPartId = string;

export interface LastReadChapter {
  mythId: string;
  mythName: string;
  chapterIndex: number;
  chapterTitle: string;
  progressPercent: number;
  paragraphIndex?: number;
  lastPartId?: StoredStoryPartId;
  timestamp?: number;
}

export interface LongFormResumeState {
  entryId: string;
  lastChapterIndex: number;
  lastChapterId: string;
  lastChapterTitle: string;
  chapterProgressPercent: number;
  lastParagraphIndex?: number;
  lastPartId?: StoredStoryPartId;
  updatedAt: number;
}

const DEFAULT_BOOKMARKS = ['myth-anqa', 'myth-ghul', 'myth-irm'];
const DEFAULT_HISTORY = ['myth-anqa', 'myth-ghul', 'myth-jinn', 'myth-allat'];
const DEFAULT_FAVORITE_QUOTES = ['myth-ghul_quote_0', 'myth-anqa_quote_1'];
const DEFAULT_READ_CHAPTERS = ['myth-ghul_0', 'myth-ghul_1', 'myth-irm_0', 'myth-anqa_0'];
const DELETED_ENTITY_IDS = new Set(['dihya-al-kahina', 'myth-dihya-al-kahina']);

function isDeletedEntityId(id: string): boolean {
  return DELETED_ENTITY_IDS.has(id);
}

function getCompoundPrefix(key: string, separator: string): string {
  const idx = key.indexOf(separator);
  return idx > 0 ? key.slice(0, idx) : key;
}
const DEFAULT_MYTH_PROGRESS: Record<string, number> = {
  'myth-ghul': 65,
  'myth-anqa': 100,
  'myth-irm': 40,
  'myth-jinn': 100,
  'myth-allat': 100,
  'myth-hubal': 100,
};

function warnStorage(context: string, err: unknown): void {
  console.warn(`[Storage] ${context}:`, err);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseStringArray(raw: string | null, fallback: string[], label: string): string[] {
  if (!raw) return [...fallback];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      warnStorage(`Expected array for ${label}, falling back to default`, parsed);
      return [...fallback];
    }
    return parsed.filter((item): item is string => typeof item === 'string' && item.length > 0);
  } catch (err) {
    warnStorage(`Failed to parse ${label}`, err);
    return [...fallback];
  }
}

function parsePlainObject<T extends Record<string, unknown>>(
  raw: string | null,
  fallback: T,
  label: string
): T {
  if (!raw) return { ...fallback };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) {
      warnStorage(`Expected object for ${label}, falling back to default`, parsed);
      return { ...fallback };
    }
    return parsed as T;
  } catch (err) {
    warnStorage(`Failed to parse ${label}`, err);
    return { ...fallback };
  }
}

function parseNumberMap(
  raw: string | null,
  fallback: Record<string, number>,
  label: string
): Record<string, number> {
  const obj = parsePlainObject<Record<string, unknown>>(raw, fallback, label);
  const sanitized: Record<string, number> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      sanitized[k] = v;
    }
  }
  return Object.keys(sanitized).length > 0 || raw ? sanitized : { ...fallback };
}

function parseNonNegInt(raw: string | null, fallback: number, label: string): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    warnStorage(`Invalid non-negative integer for ${label}: "${raw}"`, parsed);
    return fallback;
  }
  return parsed;
}

function normalizeCompoundKey(key: string, separator: string): string {
  const idx = key.indexOf(separator);
  if (idx <= 0) return key;
  const prefix = key.slice(0, idx);
  const rest = key.slice(idx);
  return `${resolveCanonicalId(prefix)}${rest}`;
}

// In-memory fallback for environments without window.localStorage (e.g. Node tests, SSR)
const memoryStore = new Map<string, string>();

const safeStorage = {
  getItem: (key: string): string | null => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage.getItem(key);
      }
      return memoryStore.get(key) ?? null;
    } catch (err) {
      warnStorage(`getItem(${key}) failed, using memoryStore`, err);
      return memoryStore.get(key) ?? null;
    }
  },
  setItem: (key: string, value: string): void => {
    memoryStore.set(key, value);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(key, value);
      }
    } catch (err) {
      warnStorage(`setItem(${key}) failed, stored in memoryStore only`, err);
    }
  },
};

export const storage = {
  getBookmarks: (): string[] => {
    const data = safeStorage.getItem(STORAGE_KEYS.BOOKMARKS);
    const list = parseStringArray(data, DEFAULT_BOOKMARKS, STORAGE_KEYS.BOOKMARKS);
    return Array.from(
      new Set(
        list
          .filter((id) => !isDeletedEntityId(id))
          .map((id) => resolveCanonicalId(id))
          .filter((id) => !isDeletedEntityId(id))
      )
    );
  },

  setBookmarks: (ids: string[]) => {
    try {
      const safeIds = Array.isArray(ids)
        ? Array.from(
            new Set(
              ids
                .filter((id): id is string => typeof id === 'string' && id.trim().length > 0 && !isDeletedEntityId(id))
                .map((id) => resolveCanonicalId(id))
                .filter((id) => !isDeletedEntityId(id))
            )
          )
        : [];
      safeStorage.setItem(STORAGE_KEYS.BOOKMARKS, JSON.stringify(safeIds));
    } catch (err) {
      warnStorage('setBookmarks failed', err);
    }
  },

  getHistory: (): string[] => {
    const data = safeStorage.getItem(STORAGE_KEYS.HISTORY);
    const list = parseStringArray(data, DEFAULT_HISTORY, STORAGE_KEYS.HISTORY);
    return Array.from(
      new Set(
        list
          .filter((id) => !isDeletedEntityId(id))
          .map((id) => resolveCanonicalId(id))
          .filter((id) => !isDeletedEntityId(id))
      )
    );
  },

  setHistory: (ids: string[]) => {
    try {
      const safeIds = Array.isArray(ids)
        ? Array.from(new Set(ids.filter((id): id is string => typeof id === 'string' && id.trim().length > 0).map((id) => resolveCanonicalId(id))))
        : [];
      safeStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(safeIds));
    } catch (err) {
      warnStorage('setHistory failed', err);
    }
  },

  getThemeMode: (): ThemeMode => {
    try {
      const mode = safeStorage.getItem(STORAGE_KEYS.THEME_MODE);
      return mode === 'dark' || mode === 'darkTeal' ? 'dark' : 'light';
    } catch (err) {
      warnStorage('getThemeMode failed', err);
      return 'light';
    }
  },

  setThemeMode: (mode: ThemeMode) => {
    try {
      safeStorage.setItem(STORAGE_KEYS.THEME_MODE, mode);
    } catch (err) {
      warnStorage('setThemeMode failed', err);
    }
  },

  getAutoDarkMode: (): boolean => {
    try {
      return safeStorage.getItem(STORAGE_KEYS.AUTO_DARK_MODE) === 'true';
    } catch (err) {
      warnStorage('getAutoDarkMode failed', err);
      return false;
    }
  },

  setAutoDarkMode: (enabled: boolean) => {
    try {
      safeStorage.setItem(STORAGE_KEYS.AUTO_DARK_MODE, enabled ? 'true' : 'false');
    } catch (err) {
      warnStorage('setAutoDarkMode failed', err);
    }
  },

  getFontSize: (): FontSize => {
    try {
      const size = safeStorage.getItem(STORAGE_KEYS.FONT_SIZE);
      return normalizeFontSize(size);
    } catch (err) {
      warnStorage('getFontSize failed', err);
      return 'md';
    }
  },

  setFontSize: (size: FontSize) => {
    try {
      const normalized = normalizeFontSize(size);
      safeStorage.setItem(STORAGE_KEYS.FONT_SIZE, normalized);
      applyTypographyToDocument({ fontSize: normalized });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(FONT_SETTINGS_EVENT, { detail: { fontSize: normalized } }));
      }
    } catch (err) {
      warnStorage('setFontSize failed', err);
    }
  },

  getArabicFont: (): ArabicFontId => {
    try {
      return normalizeArabicFont(safeStorage.getItem(STORAGE_KEYS.ARABIC_FONT));
    } catch (err) {
      warnStorage('getArabicFont failed', err);
      return 'cairo';
    }
  },

  setArabicFont: (font: ArabicFontId) => {
    try {
      const normalized = normalizeArabicFont(font);
      safeStorage.setItem(STORAGE_KEYS.ARABIC_FONT, normalized);
      applyTypographyToDocument({ arabicFont: normalized });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(FONT_SETTINGS_EVENT, { detail: { arabicFont: normalized } }));
      }
    } catch (err) {
      warnStorage('setArabicFont failed', err);
    }
  },

  getEnglishFont: (): EnglishFontId => {
    try {
      return normalizeEnglishFont(safeStorage.getItem(STORAGE_KEYS.ENGLISH_FONT));
    } catch (err) {
      warnStorage('getEnglishFont failed', err);
      return 'jakarta';
    }
  },

  setEnglishFont: (font: EnglishFontId) => {
    try {
      const normalized = normalizeEnglishFont(font);
      safeStorage.setItem(STORAGE_KEYS.ENGLISH_FONT, normalized);
      applyTypographyToDocument({ englishFont: normalized });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(FONT_SETTINGS_EVENT, { detail: { englishFont: normalized } }));
      }
    } catch (err) {
      warnStorage('setEnglishFont failed', err);
    }
  },

  getHasCompletedOnboarding: (): boolean => {
    try {
      return safeStorage.getItem(STORAGE_KEYS.ONBOARDING) === 'true';
    } catch (err) {
      warnStorage('getHasCompletedOnboarding failed', err);
      return false;
    }
  },

  setHasCompletedOnboarding: (completed: boolean) => {
    try {
      safeStorage.setItem(STORAGE_KEYS.ONBOARDING, completed ? 'true' : 'false');
    } catch (err) {
      warnStorage('setHasCompletedOnboarding failed', err);
    }
  },

  getLastReadChapter: (): LastReadChapter | null => {
    const data = safeStorage.getItem(STORAGE_KEYS.LAST_READ);
    if (!data) return null;
    try {
      const parsed: unknown = JSON.parse(data);
      if (
        isPlainObject(parsed) &&
        typeof parsed.mythId === 'string' &&
        typeof parsed.chapterIndex === 'number' &&
        Number.isFinite(parsed.chapterIndex)
      ) {
        if (isDeletedEntityId(parsed.mythId)) {
          return null;
        }
        const canonicalMythId = resolveCanonicalId(parsed.mythId);
        if (isDeletedEntityId(canonicalMythId)) {
          return null;
        }
        return {
          mythId: canonicalMythId,
          mythName: typeof parsed.mythName === 'string' ? parsed.mythName : '',
          chapterIndex: parsed.chapterIndex,
          chapterTitle: typeof parsed.chapterTitle === 'string' ? parsed.chapterTitle : '',
          progressPercent:
            typeof parsed.progressPercent === 'number' && Number.isFinite(parsed.progressPercent)
              ? parsed.progressPercent
              : 0,
          paragraphIndex:
            typeof parsed.paragraphIndex === 'number' && Number.isFinite(parsed.paragraphIndex)
              ? Math.max(0, Math.round(parsed.paragraphIndex))
              : undefined,
          lastPartId:
            parsed.lastPartId === 'emotional' || parsed.lastPartId === 'sira'
              ? parsed.lastPartId
              : undefined,
          timestamp: typeof parsed.timestamp === 'number' ? parsed.timestamp : undefined,
        };
      }
      warnStorage('Invalid lastReadChapter shape, ignoring stored value', parsed);
      return null;
    } catch (err) {
      warnStorage('getLastReadChapter parse failed', err);
      return null;
    }
  },

  setLastReadChapter: (data: LastReadChapter) => {
    try {
      const normalized = {
        ...data,
        mythId: resolveCanonicalId(data.mythId) || data.mythId,
      };
      safeStorage.setItem(STORAGE_KEYS.LAST_READ, JSON.stringify(normalized));
    } catch (err) {
      warnStorage('setLastReadChapter failed', err);
    }
  },

  clearLastReadChapter: () => {
    try {
      safeStorage.setItem(STORAGE_KEYS.LAST_READ, '');
    } catch (err) {
      warnStorage('clearLastReadChapter failed', err);
    }
  },

  getFavoriteHooks: (): string[] => {
    const data = safeStorage.getItem(STORAGE_KEYS.STUDIO_FAVORITES);
    const list = parseStringArray(data, [], STORAGE_KEYS.STUDIO_FAVORITES);
    return Array.from(
      new Set(
        list
          .filter((id) => !isDeletedEntityId(getCompoundPrefix(id, '_')))
          .map((id) => normalizeCompoundKey(id, '_'))
          .filter((id) => !isDeletedEntityId(getCompoundPrefix(id, '_')))
      )
    );
  },

  setFavoriteHooks: (ids: string[]) => {
    try {
      const safeIds = Array.isArray(ids)
        ? Array.from(
            new Set(
              ids
                .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
                .map((id) => normalizeCompoundKey(id, '_'))
            )
          )
        : [];
      safeStorage.setItem(STORAGE_KEYS.STUDIO_FAVORITES, JSON.stringify(safeIds));
    } catch (err) {
      warnStorage('setFavoriteHooks failed', err);
    }
  },

  getFavoriteQuotes: (): string[] => {
    const data = safeStorage.getItem(STORAGE_KEYS.FAVORITE_QUOTES);
    const list = parseStringArray(data, DEFAULT_FAVORITE_QUOTES, STORAGE_KEYS.FAVORITE_QUOTES);
    return Array.from(
      new Set(
        list
          .filter((id) => !isDeletedEntityId(getCompoundPrefix(id, '_quote_')))
          .map((id) => normalizeCompoundKey(id, '_quote_'))
          .filter((id) => !isDeletedEntityId(getCompoundPrefix(id, '_quote_')))
      )
    );
  },

  setFavoriteQuotes: (ids: string[]) => {
    try {
      const safeIds = Array.isArray(ids)
        ? Array.from(
            new Set(
              ids
                .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
                .map((id) => normalizeCompoundKey(id, '_quote_'))
            )
          )
        : [];
      safeStorage.setItem(STORAGE_KEYS.FAVORITE_QUOTES, JSON.stringify(safeIds));
    } catch (err) {
      warnStorage('setFavoriteQuotes failed', err);
    }
  },

  getAllMythProgress: (): Record<string, number> => {
    const data = safeStorage.getItem(STORAGE_KEYS.MYTH_PROGRESS);
    const map = parseNumberMap(data, DEFAULT_MYTH_PROGRESS, STORAGE_KEYS.MYTH_PROGRESS);
    const normalized: Record<string, number> = {};
    for (const [k, v] of Object.entries(map)) {
      if (isDeletedEntityId(k)) continue;
      const canonical = resolveCanonicalId(k);
      if (isDeletedEntityId(canonical)) continue;
      normalized[canonical] = Math.max(normalized[canonical] ?? 0, v);
      normalized[k] = v;
    }
    return normalized;
  },

  setMythProgress: (mythId: string, progress: number) => {
    if (!mythId) return;
    try {
      const canonical = resolveCanonicalId(mythId);
      const safeProgress = Number.isFinite(progress) ? progress : 0;
      const rawData = safeStorage.getItem(STORAGE_KEYS.MYTH_PROGRESS);
      const current = parseNumberMap(rawData, DEFAULT_MYTH_PROGRESS, STORAGE_KEYS.MYTH_PROGRESS);
      const clamped = Math.min(100, Math.max(0, Math.round(safeProgress)));
      current[canonical] = clamped;
      safeStorage.setItem(STORAGE_KEYS.MYTH_PROGRESS, JSON.stringify(current));
    } catch (err) {
      warnStorage('setMythProgress failed', err);
    }
  },

  getLibraryViewMode: (): 'grid' | 'list' => {
    try {
      const mode = safeStorage.getItem(STORAGE_KEYS.LIBRARY_VIEW_MODE);
      return mode === 'list' ? 'list' : 'grid';
    } catch (err) {
      warnStorage('getLibraryViewMode failed', err);
      return 'grid';
    }
  },

  setLibraryViewMode: (mode: 'grid' | 'list') => {
    try {
      safeStorage.setItem(STORAGE_KEYS.LIBRARY_VIEW_MODE, mode);
    } catch (err) {
      warnStorage('setLibraryViewMode failed', err);
    }
  },

  getAzamaViewMode: (): 'grid' | 'list' => {
    try {
      const mode = safeStorage.getItem(STORAGE_KEYS.AZAMA_VIEW_MODE);
      return mode === 'list' ? 'list' : 'grid';
    } catch (err) {
      warnStorage('getAzamaViewMode failed', err);
      return 'grid';
    }
  },

  setAzamaViewMode: (mode: 'grid' | 'list') => {
    try {
      safeStorage.setItem(STORAGE_KEYS.AZAMA_VIEW_MODE, mode);
    } catch (err) {
      warnStorage('setAzamaViewMode failed', err);
    }
  },

  getMapSheetsCount: (): number => {
    const val = safeStorage.getItem(STORAGE_KEYS.MAP_SHEETS_COUNT);
    return parseNonNegInt(val, 10, STORAGE_KEYS.MAP_SHEETS_COUNT);
  },

  incrementMapSheetsCount: () => {
    try {
      const current = storage.getMapSheetsCount();
      safeStorage.setItem(STORAGE_KEYS.MAP_SHEETS_COUNT, String(current + 1));
    } catch (err) {
      warnStorage('incrementMapSheetsCount failed', err);
    }
  },

  getDarkReadingMinutes: (): number => {
    const val = safeStorage.getItem(STORAGE_KEYS.DARK_READING_MINUTES);
    return parseNonNegInt(val, 32, STORAGE_KEYS.DARK_READING_MINUTES);
  },

  addDarkReadingMinutes: (minutes: number = 1) => {
    try {
      const delta = Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : 0;
      const current = storage.getDarkReadingMinutes();
      safeStorage.setItem(STORAGE_KEYS.DARK_READING_MINUTES, String(current + delta));
    } catch (err) {
      warnStorage('addDarkReadingMinutes failed', err);
    }
  },

  getReadChapters: (): string[] => {
    const data = safeStorage.getItem(STORAGE_KEYS.READ_CHAPTERS);
    const list = parseStringArray(data, DEFAULT_READ_CHAPTERS, STORAGE_KEYS.READ_CHAPTERS);
    return Array.from(
      new Set(
        list
          .filter((key) => !isDeletedEntityId(getCompoundPrefix(key, '_')))
          .map((key) => normalizeCompoundKey(key, '_'))
          .filter((key) => !isDeletedEntityId(getCompoundPrefix(key, '_')))
      )
    );
  },

  markChapterRead: (chapterKey: string) => {
    if (!chapterKey) return;
    try {
      const canonicalKey = normalizeCompoundKey(chapterKey, '_');
      const current = storage.getReadChapters();
      if (!current.includes(canonicalKey)) {
        current.push(canonicalKey);
        safeStorage.setItem(STORAGE_KEYS.READ_CHAPTERS, JSON.stringify(current));
      }
    } catch (err) {
      warnStorage('markChapterRead failed', err);
    }
  },

  getCivSegment: (): 'list' | 'timeline' => {
    try {
      const val = safeStorage.getItem(STORAGE_KEYS.CIV_SEGMENT);
      return val === 'timeline' ? 'timeline' : 'list';
    } catch (err) {
      warnStorage('getCivSegment failed', err);
      return 'list';
    }
  },

  setCivSegment: (segment: 'list' | 'timeline') => {
    try {
      safeStorage.setItem(STORAGE_KEYS.CIV_SEGMENT, segment);
    } catch (err) {
      warnStorage('setCivSegment failed', err);
    }
  },

  getDualNarrativeView: (): 'tradition' | 'archaeology' => {
    try {
      const val = safeStorage.getItem(STORAGE_KEYS.DUAL_NARRATIVE_VIEW);
      return val === 'archaeology' ? 'archaeology' : 'tradition';
    } catch (err) {
      warnStorage('getDualNarrativeView failed', err);
      return 'tradition';
    }
  },

  setDualNarrativeView: (view: 'tradition' | 'archaeology') => {
    try {
      safeStorage.setItem(STORAGE_KEYS.DUAL_NARRATIVE_VIEW, view);
    } catch (err) {
      warnStorage('setDualNarrativeView failed', err);
    }
  },

  getMythDualNarrativeView: (): 'tradition' | 'analysis' => {
    try {
      const val = safeStorage.getItem(STORAGE_KEYS.MYTH_DUAL_NARRATIVE_VIEW);
      return val === 'analysis' ? 'analysis' : 'tradition';
    } catch (err) {
      warnStorage('getMythDualNarrativeView failed', err);
      return 'tradition';
    }
  },

  setMythDualNarrativeView: (view: 'tradition' | 'analysis') => {
    try {
      safeStorage.setItem(STORAGE_KEYS.MYTH_DUAL_NARRATIVE_VIEW, view);
    } catch (err) {
      warnStorage('setMythDualNarrativeView failed', err);
    }
  },

  getSentMessagesCount: (): number => {
    const val = safeStorage.getItem(STORAGE_KEYS.SENT_MESSAGES_COUNT);
    return parseNonNegInt(val, 0, STORAGE_KEYS.SENT_MESSAGES_COUNT);
  },

  incrementSentMessagesCount: (): number => {
    try {
      const current = storage.getSentMessagesCount();
      const next = current + 1;
      safeStorage.setItem(STORAGE_KEYS.SENT_MESSAGES_COUNT, String(next));
      return next;
    } catch (err) {
      warnStorage('incrementSentMessagesCount failed', err);
      return 1;
    }
  },

  setSentMessagesCount: (count: number): void => {
    try {
      const safeCount = Number.isFinite(count) ? Math.max(0, Math.round(count)) : 0;
      safeStorage.setItem(STORAGE_KEYS.SENT_MESSAGES_COUNT, String(safeCount));
    } catch (err) {
      warnStorage('setSentMessagesCount failed', err);
    }
  },

  getDailyMythNotificationEnabled: (): boolean => {
    try {
      const val = safeStorage.getItem(STORAGE_KEYS.DAILY_MYTH_NOTIFICATION_ENABLED);
      return val === null ? true : val === 'true';
    } catch (err) {
      warnStorage('getDailyMythNotificationEnabled failed', err);
      return true;
    }
  },

  setDailyMythNotificationEnabled: (enabled: boolean): void => {
    try {
      safeStorage.setItem(
        STORAGE_KEYS.DAILY_MYTH_NOTIFICATION_ENABLED,
        enabled ? 'true' : 'false'
      );
    } catch (err) {
      warnStorage('setDailyMythNotificationEnabled failed', err);
    }
  },

  getDailyMythLastFiredDate: (): string | null => {
    try {
      const val = safeStorage.getItem(STORAGE_KEYS.DAILY_MYTH_LAST_FIRED_DATE);
      return val && /^\d{4}-\d{2}-\d{2}$/.test(val) ? val : null;
    } catch (err) {
      warnStorage('getDailyMythLastFiredDate failed', err);
      return null;
    }
  },

  setDailyMythLastFiredDate: (dateKey: string | null): void => {
    try {
      safeStorage.setItem(STORAGE_KEYS.DAILY_MYTH_LAST_FIRED_DATE, dateKey ?? '');
    } catch (err) {
      warnStorage('setDailyMythLastFiredDate failed', err);
    }
  },

  hasPremiumMonthly: (): boolean => {
    try {
      const active = safeStorage.getItem('mustakshif_premium_monthly_v1') === 'true';
      if (!active) return false;
      const verifiedAtRaw = safeStorage.getItem('mustakshif_premium_verified_at_v1');
      if (!verifiedAtRaw) return true;
      const verifiedAt = Number.parseInt(verifiedAtRaw, 10);
      const OFFLINE_GRACE_MS = 7 * 24 * 60 * 60 * 1000;
      return Number.isFinite(verifiedAt) && Date.now() - verifiedAt <= OFFLINE_GRACE_MS;
    } catch (err) {
      warnStorage('hasPremiumMonthly failed', err);
      return false;
    }
  },

  setPremiumMonthly: (active: boolean, meta?: { renewalDate?: string | null; price?: string; period?: string }): void => {
    try {
      safeStorage.setItem('mustakshif_premium_monthly_v1', active ? 'true' : 'false');
      if (active) {
        safeStorage.setItem('mustakshif_premium_verified_at_v1', String(Date.now()));
        const nextMonth = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
        const defaultRenewal = nextMonth.toLocaleDateString('ar-SA', {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        });
        safeStorage.setItem('mustakshif_premium_renewal_v1', meta?.renewalDate || defaultRenewal);
      } else {
        safeStorage.setItem('mustakshif_premium_verified_at_v1', '');
        safeStorage.setItem('mustakshif_premium_renewal_v1', '');
      }
      if (meta?.price) safeStorage.setItem('mustakshif_premium_price_v1', meta.price);
      if (meta?.period) safeStorage.setItem('mustakshif_premium_period_v1', meta.period);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('mustakshif:entitlement-changed', { detail: { active } }));
      }
    } catch (err) {
      warnStorage('setPremiumMonthly failed', err);
    }
  },

  getSubscriptionDetails: (): {
    active: boolean;
    renewalDate: string | null;
    price: string;
    period: string;
    productId: 'premium_monthly';
    isBillingAvailable: boolean;
  } => {
    const active = storage.hasPremiumMonthly();
    const renewalRaw = safeStorage.getItem('mustakshif_premium_renewal_v1');
    const price = safeStorage.getItem('mustakshif_premium_price_v1') || '١٤٫٩٩ ر.س';
    const period = safeStorage.getItem('mustakshif_premium_period_v1') || 'شهرياً';

    let isBillingAvailable = true;
    try {
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        if (params.get('billing') === 'unavailable' || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
          isBillingAvailable = false;
        }
        const bridge = (window as unknown as { MustakshifBilling?: { isAvailable?: () => boolean } }).MustakshifBilling;
        if (bridge && typeof bridge.isAvailable === 'function') {
          isBillingAvailable = Boolean(bridge.isAvailable());
        }
      }
    } catch (err) {
      warnStorage('getSubscriptionDetails billing check failed', err);
      isBillingAvailable = true;
    }

    return {
      active,
      renewalDate: active && renewalRaw ? renewalRaw : null,
      price,
      period,
      productId: 'premium_monthly',
      isBillingAvailable,
    };
  },

  getLongFormChapterProgressMap: (): Record<string, number> => {
    const raw = safeStorage.getItem('mustakshif_long_form_chapter_progress_v1');
    const map = parseNumberMap(raw, {}, 'mustakshif_long_form_chapter_progress_v1');
    const normalized: Record<string, number> = {};
    for (const [k, v] of Object.entries(map)) {
      const canonicalKey = normalizeCompoundKey(k, ':');
      normalized[canonicalKey] = Math.max(normalized[canonicalKey] ?? 0, v);
      if (canonicalKey !== k) {
        normalized[k] = v;
      }
    }
    return normalized;
  },

  getStoryParagraphIndex: (entryId: string, chapterId: string): number => {
    if (!entryId || !chapterId) return 0;
    const raw = safeStorage.getItem(STORAGE_KEYS.STORY_PARAGRAPH_PROGRESS);
    const map = parseNumberMap(raw, {}, STORAGE_KEYS.STORY_PARAGRAPH_PROGRESS);
    const canonicalEntry = resolveCanonicalId(entryId);
    const val = map[`${canonicalEntry}:${chapterId}`] ?? map[`${entryId}:${chapterId}`];
    return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? Math.round(val) : 0;
  },

  setLongFormChapterProgress: (
    entryId: string,
    chapterId: string,
    chapterIndex: number,
    chapterTitle: string,
    progressPercent: number,
    paragraphIndex?: number,
    partId?: StoredStoryPartId
  ): void => {
    if (!entryId || !chapterId) return;
    try {
      const canonicalEntry = resolveCanonicalId(entryId) || entryId;
      const safePercent = Number.isFinite(progressPercent) ? progressPercent : 0;
      const safeIndex = Number.isFinite(chapterIndex) && chapterIndex >= 0 ? Math.round(chapterIndex) : 0;
      const safeParagraph =
        typeof paragraphIndex === 'number' && Number.isFinite(paragraphIndex) && paragraphIndex >= 0
          ? Math.round(paragraphIndex)
          : undefined;
      const clamped = Math.min(100, Math.max(0, Math.round(safePercent)));
      const map = storage.getLongFormChapterProgressMap();
      const key = `${canonicalEntry}:${chapterId}`;
      map[key] = Math.max(map[key] || 0, clamped);
      safeStorage.setItem('mustakshif_long_form_chapter_progress_v1', JSON.stringify(map));

      if (safeParagraph !== undefined) {
        const paraRaw = safeStorage.getItem(STORAGE_KEYS.STORY_PARAGRAPH_PROGRESS);
        const paraMap = parseNumberMap(paraRaw, {}, STORAGE_KEYS.STORY_PARAGRAPH_PROGRESS);
        paraMap[key] = safeParagraph;
        safeStorage.setItem(STORAGE_KEYS.STORY_PARAGRAPH_PROGRESS, JSON.stringify(paraMap));
      }

      const resumeRaw = safeStorage.getItem('mustakshif_long_form_resume_v1');
      const resumeMap = parsePlainObject<Record<string, unknown>>(
        resumeRaw,
        {},
        'mustakshif_long_form_resume_v1'
      );
      resumeMap[canonicalEntry] = {
        entryId: canonicalEntry,
        lastChapterIndex: safeIndex,
        lastChapterId: chapterId,
        lastChapterTitle: chapterTitle || '',
        chapterProgressPercent: clamped,
        lastParagraphIndex: safeParagraph ?? 0,
        lastPartId: partId,
        updatedAt: Date.now(),
      };
      safeStorage.setItem('mustakshif_long_form_resume_v1', JSON.stringify(resumeMap));
    } catch (err) {
      warnStorage('setLongFormChapterProgress failed', err);
    }
  },

  getLongFormResumeState: (entryId: string): LongFormResumeState | null => {
    if (!entryId) return null;
    const raw = safeStorage.getItem('mustakshif_long_form_resume_v1');
    if (!raw) return null;
    const map = parsePlainObject<Record<string, unknown>>(raw, {}, 'mustakshif_long_form_resume_v1');
    const canonicalEntry = resolveCanonicalId(entryId);
    const candidate = map[canonicalEntry] ?? map[entryId];
    if (
      isPlainObject(candidate) &&
      typeof candidate.lastChapterIndex === 'number' &&
      Number.isFinite(candidate.lastChapterIndex) &&
      typeof candidate.lastChapterId === 'string'
    ) {
      return {
        entryId: typeof candidate.entryId === 'string' ? resolveCanonicalId(candidate.entryId) || candidate.entryId : canonicalEntry,
        lastChapterIndex: candidate.lastChapterIndex,
        lastChapterId: candidate.lastChapterId,
        lastChapterTitle: typeof candidate.lastChapterTitle === 'string' ? candidate.lastChapterTitle : '',
        chapterProgressPercent:
          typeof candidate.chapterProgressPercent === 'number' && Number.isFinite(candidate.chapterProgressPercent)
            ? candidate.chapterProgressPercent
            : 0,
        lastParagraphIndex:
          typeof candidate.lastParagraphIndex === 'number' && Number.isFinite(candidate.lastParagraphIndex)
            ? Math.max(0, Math.round(candidate.lastParagraphIndex))
            : 0,
        lastPartId:
          typeof candidate.lastPartId === 'string' && candidate.lastPartId.trim().length > 0
            ? candidate.lastPartId
            : undefined,
        updatedAt:
          typeof candidate.updatedAt === 'number' && Number.isFinite(candidate.updatedAt)
            ? candidate.updatedAt
            : 0,
      };
    }
    return null;
  },

  getStoryActivePart: (storyId: string): StoredStoryPartId | null => {
    if (!storyId) return null;
    try {
      const raw = safeStorage.getItem(STORAGE_KEYS.STORY_ACTIVE_PART);
      const map = parsePlainObject<Record<string, unknown>>(raw, {}, STORAGE_KEYS.STORY_ACTIVE_PART);
      const canonical = resolveCanonicalId(storyId) || storyId;
      const val = map[canonical] ?? map[storyId];
      return typeof val === 'string' && val.trim().length > 0 ? val : null;
    } catch (err) {
      warnStorage('getStoryActivePart failed', err);
      return null;
    }
  },

  setStoryActivePart: (storyId: string, partId: StoredStoryPartId): void => {
    if (!storyId) return;
    try {
      const raw = safeStorage.getItem(STORAGE_KEYS.STORY_ACTIVE_PART);
      const map = parsePlainObject<Record<string, unknown>>(raw, {}, STORAGE_KEYS.STORY_ACTIVE_PART);
      const canonical = resolveCanonicalId(storyId) || storyId;
      map[canonical] = partId;
      safeStorage.setItem(STORAGE_KEYS.STORY_ACTIVE_PART, JSON.stringify(map));
    } catch (err) {
      warnStorage('setStoryActivePart failed', err);
    }
  },

  getReaderSettings: (): ReaderSettings => {
    try {
      const globalIsDark = storage.getThemeMode() === 'dark';
      const rawTheme = safeStorage.getItem(STORAGE_KEYS.READER_THEME);
      const rawLineHeight = safeStorage.getItem(STORAGE_KEYS.READER_LINE_HEIGHT);
      const rawArFont = safeStorage.getItem(STORAGE_KEYS.READER_ARABIC_FONT);
      const rawKeepOn = safeStorage.getItem(STORAGE_KEYS.READER_KEEP_SCREEN_ON);
      const rawDisclaimer = safeStorage.getItem(STORAGE_KEYS.READER_DISCLAIMER_COLLAPSED);
      const rawReadNotesTts = safeStorage.getItem(STORAGE_KEYS.READER_READ_NOTES_IN_TTS);
      const rawReadVersesTts = safeStorage.getItem(STORAGE_KEYS.READER_READ_VERSES_IN_TTS);

      return {
        fontSize: storage.getFontSize(),
        lineHeight: normalizeReaderLineHeight(rawLineHeight),
        arabicFont: normalizeReaderArabicFont(rawArFont),
        theme: normalizeReaderTheme(rawTheme, globalIsDark),
        keepScreenOn: rawKeepOn === 'true',
        disclaimerCollapsed: rawDisclaimer === 'true',
        readNotesInTts: rawReadNotesTts === 'true',
        readVersesInTts: rawReadVersesTts === null ? true : rawReadVersesTts !== 'false',
      };
    } catch (err) {
      warnStorage('getReaderSettings failed', err);
      return { ...DEFAULT_READER_SETTINGS };
    }
  },

  setReaderSettings: (partial: Partial<ReaderSettings>): ReaderSettings => {
    const current = storage.getReaderSettings();
    const next: ReaderSettings = {
      fontSize: partial.fontSize !== undefined ? normalizeFontSize(partial.fontSize) : current.fontSize,
      lineHeight:
        partial.lineHeight !== undefined
          ? normalizeReaderLineHeight(partial.lineHeight)
          : current.lineHeight,
      arabicFont:
        partial.arabicFont !== undefined
          ? normalizeReaderArabicFont(partial.arabicFont)
          : current.arabicFont,
      theme: partial.theme !== undefined ? normalizeReaderTheme(partial.theme) : current.theme,
      keepScreenOn:
        typeof partial.keepScreenOn === 'boolean' ? partial.keepScreenOn : current.keepScreenOn,
      disclaimerCollapsed:
        typeof partial.disclaimerCollapsed === 'boolean'
          ? partial.disclaimerCollapsed
          : current.disclaimerCollapsed,
      readNotesInTts:
        typeof partial.readNotesInTts === 'boolean'
          ? partial.readNotesInTts
          : current.readNotesInTts,
      readVersesInTts:
        typeof partial.readVersesInTts === 'boolean'
          ? partial.readVersesInTts
          : current.readVersesInTts,
    };

    try {
      if (partial.fontSize !== undefined) {
        storage.setFontSize(next.fontSize);
      }
      safeStorage.setItem(STORAGE_KEYS.READER_THEME, next.theme);
      safeStorage.setItem(STORAGE_KEYS.READER_LINE_HEIGHT, next.lineHeight);
      safeStorage.setItem(STORAGE_KEYS.READER_ARABIC_FONT, next.arabicFont);
      safeStorage.setItem(STORAGE_KEYS.READER_KEEP_SCREEN_ON, next.keepScreenOn ? 'true' : 'false');
      safeStorage.setItem(
        STORAGE_KEYS.READER_DISCLAIMER_COLLAPSED,
        next.disclaimerCollapsed ? 'true' : 'false'
      );
      safeStorage.setItem(
        STORAGE_KEYS.READER_READ_NOTES_IN_TTS,
        next.readNotesInTts ? 'true' : 'false'
      );
      safeStorage.setItem(
        STORAGE_KEYS.READER_READ_VERSES_IN_TTS,
        next.readVersesInTts ? 'true' : 'false'
      );
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(READER_SETTINGS_EVENT, { detail: next }));
      }
    } catch (err) {
      warnStorage('setReaderSettings failed', err);
    }

    return next;
  },
};
