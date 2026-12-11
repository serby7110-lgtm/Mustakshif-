/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Daily "Myth of the Day" Local Notification Scheduler (9:00 AM local time)
 * + Deep-Link Resolver (?myth=<id> / #/myth/<id>).
 */

import { isEntryAvailable, MythEntry, resolveCanonicalId } from '../data/types';
import { getAllEntries, getEntryById } from '../data/seed';
import { storage } from '../data/storage';
import { getLocalizedEntry } from '../content';
import type { Language } from '../i18n/i18n';

export const DAILY_NOTIFICATION_HOUR = 9;
export const DAILY_NOTIFICATION_MINUTE = 0;

export const DAILY_MYTH_NOTIFICATION_EVENT = 'mustakshif:myth-notification';
export const OPEN_MYTH_DEEP_LINK_EVENT = 'mustakshif:open-myth';

const FEATURED_MYTH_ROTATION_IDS = [
  'myth-anqa',
  'myth-ghul',
  'myth-irm',
  'myth-zarqa-al-yamama',
  'myth-jinn',
  'myth-allat',
  'antarah',
  'myth-harut_marut',
  'myth-aluzza',
  'myth-hubal',
  'city-of-brass',
  'zohra-and-the-ghoula',
  'saba-marib',
  'samawal',
  'myth-city_copper',
  'myth-val_waqwaq',
] as const;

export interface DailyMythNotificationPayload {
  mythId: string;
  mythTitle: string;
  summary: string;
  heroImage: string;
  title: string;
  body: string;
  deepLinkUrl: string;
  scheduledHour: number;
  scheduledMinute: number;
  isPreview: boolean;
  triggeredAt: number;
}

export function formatLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns epoch milliseconds of the next occurrence of 09:00:00.000 local time.
 * If nowMs is strictly before today's 09:00:00.000, returns today 09:00:00.000.
 * If nowMs is at or after today's 09:00:00.000, returns tomorrow 09:00:00.000.
 */
export function computeNextNineAmTimestamp(nowMs: number = Date.now()): number {
  const now = new Date(nowMs);
  const target = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    DAILY_NOTIFICATION_HOUR,
    DAILY_NOTIFICATION_MINUTE,
    0,
    0
  );
  if (target.getTime() <= nowMs) {
    target.setDate(target.getDate() + 1);
  }
  return target.getTime();
}

export function msUntilNextNineAm(nowMs: number = Date.now()): number {
  return Math.max(0, computeNextNineAmTimestamp(nowMs) - nowMs);
}

/**
 * Returns true if notifications are enabled, local time is at or past 09:00 today,
 * and today's notification hasn't fired yet.
 */
export function shouldTriggerMissedNineAmCatchUp(
  nowMs: number,
  lastFiredDateKey: string | null,
  enabled: boolean
): boolean {
  if (!enabled) return false;
  const now = new Date(nowMs);
  const todayNineAm = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    DAILY_NOTIFICATION_HOUR,
    DAILY_NOTIFICATION_MINUTE,
    0,
    0
  ).getTime();
  if (nowMs < todayNineAm) return false;
  return lastFiredDateKey !== formatLocalDateKey(now);
}

/**
 * Deterministically picks the featured "Myth of the Day" for a calendar date.
 * Filters out STRUCTURE and sensitive or locked entries so notification taps always open cleanly.
 */
export function getFeaturedMythOfTheDay(
  entries: MythEntry[] = getAllEntries(),
  date: Date = new Date()
): MythEntry | undefined {
  const safePool = (Array.isArray(entries) ? entries : []).filter(
    (entry) => Boolean(entry?.id) && isEntryAvailable(entry) && !entry.sensitive && !entry.isPremium
  );
  if (safePool.length === 0) return undefined;

  const byId = new Map<string, MythEntry>();
  for (const item of safePool) {
    byId.set(resolveCanonicalId(item.id), item);
  }

  const curated = FEATURED_MYTH_ROTATION_IDS
    .map((id) => byId.get(id))
    .filter((item): item is MythEntry => Boolean(item));

  const pool = curated.length > 0 ? curated : safePool;
  const startOfYear = new Date(date.getFullYear(), 0, 0).getTime();
  const diffDays = Math.floor((date.getTime() - startOfYear) / (24 * 60 * 60 * 1000));
  const index = Math.abs(date.getFullYear() * 366 + diffDays) % pool.length;
  return pool[index];
}

export function buildMythDeepLinkUrl(mythId: string): string {
  const canonical = resolveCanonicalId(mythId);
  return `/?myth=${encodeURIComponent(canonical)}&autostart=1`;
}

/**
 * Extracts and validates a deep-linked myth ID from URL query (?myth=...) or hash (#/myth/...).
 * Returns canonical ID only if it resolves to an available encyclopedia entry.
 */
export function resolveDeepLinkedMythId(search: string = '', hash: string = ''): string | null {
  let rawId: string | null = null;

  if (search) {
    try {
      const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
      rawId = params.get('myth');
    } catch {
      rawId = null;
    }
  }

  if (!rawId && hash) {
    const cleanHash = hash.replace(/^#\/?/, '');
    if (cleanHash.startsWith('myth/')) {
      rawId = decodeURIComponent(cleanHash.slice('myth/'.length).split(/[?#]/)[0] || '');
    } else if (cleanHash.includes('myth=')) {
      const queryPart = cleanHash.includes('?') ? cleanHash.split('?')[1] : cleanHash;
      try {
        rawId = new URLSearchParams(queryPart).get('myth');
      } catch {
        rawId = null;
      }
    }
  }

  if (!rawId || !rawId.trim()) return null;
  const canonical = resolveCanonicalId(rawId.trim());
  const entry = getEntryById(canonical);
  if (!entry || !isEntryAvailable(entry)) return null;
  return entry.id;
}

const NOTIFICATION_COPY: Record<
  Language,
  {
    prefixTitle: (name: string) => string;
    fallbackBody: string;
  }
> = {
  ar: {
    prefixTitle: (name) => `أسطورة اليوم: ${name}`,
    fallbackBody: 'افتح البطاقة الصباحية واقرأ التفاصيل التراثية الموثقة.',
  },
  en: {
    prefixTitle: (name) => `Myth of the Day: ${name}`,
    fallbackBody: 'Tap to read today’s featured legend and historical sources.',
  },
  id: {
    prefixTitle: (name) => `Mitos Hari Ini: ${name}`,
    fallbackBody: 'Ketuk untuk membaca kisah pilihan pagi ini beserta sumbernya.',
  },
  th: {
    prefixTitle: (name) => `ตำนานวันนี้: ${name}`,
    fallbackBody: 'แตะเพื่ออ่านตำนานเด่นประจำเช้านี้พร้อมแหล่งอ้างอิง',
  },
};

export function buildDailyMythNotificationPayload(
  lang: Language = 'ar',
  options?: {
    date?: Date;
    entries?: MythEntry[];
    isPreview?: boolean;
  }
): DailyMythNotificationPayload | null {
  const date = options?.date ?? new Date();
  const rawEntry = getFeaturedMythOfTheDay(options?.entries ?? getAllEntries(), date);
  if (!rawEntry) return null;

  const localized = getLocalizedEntry(rawEntry, lang);
  const copy = NOTIFICATION_COPY[lang] ?? NOTIFICATION_COPY.ar;
  const title = copy.prefixTitle(localized.name);
  const summary = (localized.summary || '').trim();
  const body = summary.length > 0 ? summary : copy.fallbackBody;

  return {
    mythId: rawEntry.id,
    mythTitle: localized.name,
    summary,
    heroImage: rawEntry.heroImage || '',
    title,
    body,
    deepLinkUrl: buildMythDeepLinkUrl(rawEntry.id),
    scheduledHour: DAILY_NOTIFICATION_HOUR,
    scheduledMinute: DAILY_NOTIFICATION_MINUTE,
    isPreview: Boolean(options?.isPreview),
    triggeredAt: date.getTime(),
  };
}

class DailyMythNotificationManager {
  private timerId: number | null = null;
  private currentLang: Language = 'ar';

  public start(lang: Language = 'ar'): void {
    this.currentLang = lang;
    this.stop();
    if (typeof window === 'undefined') return;
    if (!storage.getDailyMythNotificationEnabled()) return;

    this.scheduleNextTick();
  }

  public stop(): void {
    if (this.timerId !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
  }

  public setLanguage(lang: Language): void {
    this.currentLang = lang;
  }

  public async setEnabled(
    enabled: boolean,
    lang: Language = this.currentLang
  ): Promise<{ enabled: boolean; permission: NotificationPermission | 'unsupported' }> {
    this.currentLang = lang;
    storage.setDailyMythNotificationEnabled(enabled);

    if (!enabled) {
      this.stop();
      return {
        enabled: false,
        permission: this.getBrowserPermission(),
      };
    }

    const permission = await this.requestBrowserPermissionIfNeeded();
    this.start(lang);
    return { enabled: true, permission };
  }

  public getBrowserPermission(): NotificationPermission | 'unsupported' {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return window.Notification.permission;
  }

  public async requestBrowserPermissionIfNeeded(): Promise<NotificationPermission | 'unsupported'> {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    if (window.Notification.permission === 'default') {
      try {
        return await window.Notification.requestPermission();
      } catch {
        return window.Notification.permission;
      }
    }
    return window.Notification.permission;
  }

  private scheduleNextTick(): void {
    if (typeof window === 'undefined') return;
    if (!storage.getDailyMythNotificationEnabled()) return;

    const nowMs = Date.now();
    const lastFiredDate = storage.getDailyMythLastFiredDate();

    // If the user opened the app after 9:00 AM today and today's alert hasn't fired, deliver catch-up once.
    if (shouldTriggerMissedNineAmCatchUp(nowMs, lastFiredDate, true)) {
      void this.deliverNotification(false);
    }

    const remainingMs = msUntilNextNineAm(Date.now());
    // Cap timeout at 24 days max (32-bit signed int safety)
    const MAX_TIMEOUT_MS = 0x7fffffff;
    const delay = Math.min(remainingMs, MAX_TIMEOUT_MS);

    this.timerId = window.setTimeout(() => {
      if (!storage.getDailyMythNotificationEnabled()) return;
      if (remainingMs > MAX_TIMEOUT_MS) {
        this.scheduleNextTick();
        return;
      }
      void this.deliverNotification(false).finally(() => {
        this.scheduleNextTick();
      });
    }, delay);
  }

  public async triggerNow(lang: Language = this.currentLang): Promise<DailyMythNotificationPayload | null> {
    this.currentLang = lang;
    return this.deliverNotification(true);
  }

  private async deliverNotification(isPreview: boolean): Promise<DailyMythNotificationPayload | null> {
    const payload = buildDailyMythNotificationPayload(this.currentLang, { isPreview });
    if (!payload) return null;

    if (!isPreview) {
      storage.setDailyMythLastFiredDate(formatLocalDateKey(new Date()));
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent<DailyMythNotificationPayload>(DAILY_MYTH_NOTIFICATION_EVENT, {
          detail: payload,
        })
      );
    }

    await this.showOsNotification(payload);
    return payload;
  }

  private async showOsNotification(payload: DailyMythNotificationPayload): Promise<void> {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (window.Notification.permission !== 'granted') return;

    const options: NotificationOptions = {
      body: payload.body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: 'mustakshif-daily-myth',
      data: {
        mythId: payload.mythId,
        url: payload.deepLinkUrl,
      },
    };

    try {
      if ('serviceWorker' in navigator) {
        const registration = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 500)),
        ]);
        if (registration && typeof registration.showNotification === 'function') {
          await registration.showNotification(payload.title, options);
          return;
        }
      }
    } catch {
      // Fall through to window.Notification fallback
    }

    try {
      const n = new window.Notification(payload.title, options);
      n.onclick = () => {
        try {
          window.focus();
        } catch {
          // Ignore focus restrictions
        }
        window.dispatchEvent(
          new CustomEvent(OPEN_MYTH_DEEP_LINK_EVENT, {
            detail: { mythId: payload.mythId },
          })
        );
        n.close();
      };
    } catch {
      // Ignore environments where window.Notification constructor throws
    }
  }
}

export const dailyMythScheduler = new DailyMythNotificationManager();
