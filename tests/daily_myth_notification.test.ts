import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DAILY_NOTIFICATION_HOUR,
  DAILY_NOTIFICATION_MINUTE,
  buildDailyMythNotificationPayload,
  buildMythDeepLinkUrl,
  computeNextNineAmTimestamp,
  formatLocalDateKey,
  getFeaturedMythOfTheDay,
  msUntilNextNineAm,
  resolveDeepLinkedMythId,
  shouldTriggerMissedNineAmCatchUp,
} from '../src/utils/dailyMythScheduler';
import { storage } from '../src/data/storage';
import { getAllEntries } from '../src/data/seed';
import { isEntryAvailable } from '../src/data/types';

test('Daily Myth Scheduler: computes next 9:00 AM local trigger accurately', () => {
  assert.equal(DAILY_NOTIFICATION_HOUR, 9);
  assert.equal(DAILY_NOTIFICATION_MINUTE, 0);

  // Before 9:00 AM same day -> schedules today at 09:00:00.000
  const morningBefore = new Date(2026, 2, 15, 7, 30, 0, 0);
  const nextFromBefore = new Date(computeNextNineAmTimestamp(morningBefore.getTime()));
  assert.equal(nextFromBefore.getFullYear(), 2026);
  assert.equal(nextFromBefore.getMonth(), 2);
  assert.equal(nextFromBefore.getDate(), 15);
  assert.equal(nextFromBefore.getHours(), 9);
  assert.equal(nextFromBefore.getMinutes(), 0);
  assert.equal(nextFromBefore.getSeconds(), 0);

  // Exactly 9:00:00.000 AM -> advances to next day at 09:00:00.000
  const exactNineAm = new Date(2026, 2, 15, 9, 0, 0, 0);
  const nextFromExact = new Date(computeNextNineAmTimestamp(exactNineAm.getTime()));
  assert.equal(nextFromExact.getDate(), 16);
  assert.equal(nextFromExact.getHours(), 9);
  assert.equal(nextFromExact.getMinutes(), 0);

  // After 9:00 AM -> advances to next day at 09:00:00.000
  const afternoon = new Date(2026, 2, 15, 16, 45, 0, 0);
  const nextFromAfternoon = new Date(computeNextNineAmTimestamp(afternoon.getTime()));
  assert.equal(nextFromAfternoon.getDate(), 16);
  assert.equal(nextFromAfternoon.getHours(), 9);

  // Year rollover (Dec 31 at 22:00 -> Jan 1 next year at 09:00)
  const newYearsEve = new Date(2025, 11, 31, 22, 0, 0, 0);
  const nextYearMorning = new Date(computeNextNineAmTimestamp(newYearsEve.getTime()));
  assert.equal(nextYearMorning.getFullYear(), 2026);
  assert.equal(nextYearMorning.getMonth(), 0);
  assert.equal(nextYearMorning.getDate(), 1);
  assert.equal(nextYearMorning.getHours(), 9);

  assert.equal(msUntilNextNineAm(morningBefore.getTime()), 90 * 60 * 1000);
});

test('Daily Myth Scheduler: catch-up trigger runs once after 9:00 AM when enabled', () => {
  const beforeNine = new Date(2026, 2, 15, 8, 59, 59).getTime();
  const afterNine = new Date(2026, 2, 15, 9, 15, 0);
  const todayKey = formatLocalDateKey(afterNine);

  assert.equal(shouldTriggerMissedNineAmCatchUp(beforeNine, null, true), false);
  assert.equal(shouldTriggerMissedNineAmCatchUp(afterNine.getTime(), null, true), true);
  assert.equal(shouldTriggerMissedNineAmCatchUp(afterNine.getTime(), '2026-03-14', true), true);
  assert.equal(shouldTriggerMissedNineAmCatchUp(afterNine.getTime(), todayKey, true), false);
  assert.equal(shouldTriggerMissedNineAmCatchUp(afterNine.getTime(), null, false), false);
});

test('Daily Myth Picker & Payload: picks safe public entry deterministically across languages', () => {
  const entries = getAllEntries();
  const dayOne = new Date(2026, 4, 10, 9, 0, 0);
  const dayTwo = new Date(2026, 4, 11, 9, 0, 0);

  const pick1a = getFeaturedMythOfTheDay(entries, dayOne);
  const pick1b = getFeaturedMythOfTheDay(entries, dayOne);
  const pick2 = getFeaturedMythOfTheDay(entries, dayTwo);

  assert.ok(pick1a, 'Must select a featured myth');
  assert.equal(pick1a!.id, pick1b!.id, 'Selection for same calendar day must be deterministic');
  assert.notEqual(pick1a!.id, pick2!.id, 'Selection must rotate across consecutive days');
  assert.equal(isEntryAvailable(pick1a!), true);
  assert.equal(Boolean(pick1a!.sensitive), false);
  assert.equal(Boolean(pick1a!.isPremium), false);

  for (const lang of ['ar', 'en', 'id', 'th'] as const) {
    const payload = buildDailyMythNotificationPayload(lang, { date: dayOne, entries });
    assert.ok(payload, `Payload must be generated for ${lang}`);
    assert.equal(payload!.scheduledHour, 9);
    assert.equal(payload!.scheduledMinute, 0);
    assert.equal(payload!.deepLinkUrl, `/?myth=${encodeURIComponent(pick1a!.id)}&autostart=1`);
    assert.ok(payload!.title.length > 0 && payload!.body.length > 0);
  }
});

test('Deep-Link Resolver: resolves query/hash myth IDs & aliases and rejects invalid or STRUCTURE entries', () => {
  assert.equal(buildMythDeepLinkUrl('anqa'), '/?myth=myth-anqa&autostart=1');
  assert.equal(resolveDeepLinkedMythId('?myth=anqa&autostart=1', ''), 'myth-anqa');
  assert.equal(resolveDeepLinkedMythId('?myth=myth-ghul', ''), 'myth-ghul');
  assert.equal(resolveDeepLinkedMythId('', '#/myth/irm'), 'myth-irm');
  assert.equal(resolveDeepLinkedMythId('?myth=dhul-qarnayn', ''), 'lf-dhul-qarnayn');

  // Completed entries resolve and non-existent entries return null
  assert.equal(resolveDeepLinkedMythId('?myth=lf-ibn-battuta', ''), 'lf-ibn-battuta');
  assert.equal(resolveDeepLinkedMythId('?myth=does-not-exist', ''), null);
  assert.equal(resolveDeepLinkedMythId('', ''), null);
});

test('Storage: daily 9:00 AM notification preference and last fired date persist', () => {
  assert.equal(storage.getDailyMythNotificationEnabled(), true);
  storage.setDailyMythNotificationEnabled(false);
  assert.equal(storage.getDailyMythNotificationEnabled(), false);
  storage.setDailyMythNotificationEnabled(true);
  assert.equal(storage.getDailyMythNotificationEnabled(), true);

  storage.setDailyMythLastFiredDate('2026-03-15');
  assert.equal(storage.getDailyMythLastFiredDate(), '2026-03-15');
});

test('Web Integration & Studio Removal: SW click, App deep-link banner, Profile toggle, and zero Creator Kit UI', () => {
  const swCode = fs.readFileSync(path.resolve('public/sw.js'), 'utf-8');
  const rootSwCode = fs.readFileSync(path.resolve('sw.js'), 'utf-8');
  assert.ok(swCode.includes('notificationclick'), 'public/sw.js must handle notificationclick');
  assert.ok(swCode.includes('OPEN_MYTH'), 'public/sw.js must post OPEN_MYTH deep-link message');
  assert.ok(rootSwCode.includes('notificationclick'), 'root sw.js must handle notificationclick');

  const appCode = fs.readFileSync(path.resolve('src/App.tsx'), 'utf-8');
  assert.ok(appCode.includes('dailyMythScheduler.start'), 'App.tsx must start dailyMythScheduler');
  assert.ok(appCode.includes('resolveDeepLinkedMythId'), 'App.tsx must resolve deep-linked myth IDs');
  assert.ok(appCode.includes('daily-myth-notification-banner'), 'App.tsx must render clickable notification banner');
  assert.ok(appCode.includes('daily-myth-notification-open'), 'App.tsx banner must deep-link to featured myth');

  const profileCode = fs.readFileSync(path.resolve('src/screens/ProfileScreen.tsx'), 'utf-8');
  assert.ok(profileCode.includes('daily-myth-notification-toggle'), 'ProfileScreen must provide 9 AM toggle');
  assert.ok(profileCode.includes('daily-myth-test-btn'), 'ProfileScreen must provide preview notification trigger');

  // Verify Studio & Creator Kit ("عدة المبدع") are removed across Web UI and locales
  assert.equal(fs.existsSync(path.resolve('src/screens/StudioScreen.tsx')), false, 'StudioScreen.tsx must be deleted');
  const libraryCode = fs.readFileSync(path.resolve('src/screens/LibraryScreen.tsx'), 'utf-8');
  assert.equal(libraryCode.includes('StudioScreen'), false, 'LibraryScreen must not import StudioScreen');
  assert.equal(libraryCode.includes('creatorTools'), false, 'LibraryScreen must not render أدوات المبدع toggle');

  const articleCode = fs.readFileSync(path.resolve('src/screens/ArticleScreen.tsx'), 'utf-8');
  const longFormReaderCode = fs.readFileSync(path.resolve('src/components/longform/LongFormReaderSection.tsx'), 'utf-8');
  assert.equal(articleCode.includes('article.creatorKit'), false, 'ArticleScreen must not render Creator Kit UI');
  assert.ok(longFormReaderCode.includes('dq-app-b'), 'LongFormReaderSection must filter out dq-app-b Creator Kit chapter');
});

test('Android Notification Scheduler & Studio Removal: 9:00 AM AlarmManager, API 21+ safety, zero STUDIO route', () => {
  const pickerKt = fs.readFileSync(
    path.resolve('app/src/main/java/com/mustakshif/app/notifications/DailyMythPicker.kt'),
    'utf-8'
  );
  const schedulerKt = fs.readFileSync(
    path.resolve('app/src/main/java/com/mustakshif/app/notifications/DailyMythScheduler.kt'),
    'utf-8'
  );
  const receiverKt = fs.readFileSync(
    path.resolve('app/src/main/java/com/mustakshif/app/notifications/DailyMythReceiver.kt'),
    'utf-8'
  );
  const manifestXml = fs.readFileSync(path.resolve('app/src/main/AndroidManifest.xml'), 'utf-8');
  const appKt = fs.readFileSync(
    path.resolve('app/src/main/java/com/mustakshif/app/MustakshifApplication.kt'),
    'utf-8'
  );
  const routesKt = fs.readFileSync(
    path.resolve('app/src/main/java/com/sink/mustakshif/ui/navigation/Routes.kt'),
    'utf-8'
  );
  const adConfigKt = fs.readFileSync(
    path.resolve('app/src/main/java/com/mustakshif/app/ads/AdConfig.kt'),
    'utf-8'
  );
  const screensKt = fs.readFileSync(
    path.resolve('app/src/main/java/com/mustakshif/app/ui/MustakshifScreens.kt'),
    'utf-8'
  );
  const mainKt = fs.readFileSync(
    path.resolve('app/src/main/java/com/mustakshif/app/MainActivity.kt'),
    'utf-8'
  );

  // 9:00 AM daily scheduling + API 21+ safety (no java.time)
  assert.ok(schedulerKt.includes('DAILY_HOUR = 9') && schedulerKt.includes('DAILY_MINUTE = 0'));
  assert.ok(schedulerKt.includes('AlarmManager') && schedulerKt.includes('PendingIntent.FLAG_IMMUTABLE'));
  assert.ok(schedulerKt.includes('Build.VERSION_CODES.S') && schedulerKt.includes('canScheduleExactAlarms'));
  assert.equal(schedulerKt.includes('java.time.'), false, 'Must use Calendar instead of API 26 java.time');
  assert.equal(pickerKt.includes('java.time.'), false, 'Must use Calendar instead of API 26 java.time');
  assert.ok(receiverKt.includes('NotificationHelper.showDailyMythNotification'));
  assert.ok(receiverKt.includes('DailyMythScheduler.scheduleNextNineAm'));

  // Manifest + Application wiring + Deep-link in MainActivity
  assert.ok(manifestXml.includes('android.permission.RECEIVE_BOOT_COMPLETED'));
  assert.ok(manifestXml.includes('.notifications.DailyMythReceiver'));
  assert.ok(appKt.includes('DailyMythScheduler.rescheduleIfEnabled(this)'));
  assert.ok(mainKt.includes('NotificationHelper.EXTRA_DEEP_LINK_MYTH_ID'));

  // Android Studio / Creator Kit removed
  assert.equal(routesKt.includes('STUDIO'), false, 'Routes.kt must not contain STUDIO');
  assert.equal(adConfigKt.includes('STUDIO'), false, 'AdConfig.kt must not contain STUDIO');
  assert.equal(screensKt.includes('MustakshifStudioScreen'), false, 'MustakshifScreens.kt must not contain MustakshifStudioScreen');
  assert.ok(screensKt.includes('dq-app-b'), 'MustakshifScreens.kt must filter Creator Kit chapter dq-app-b');
  assert.ok(screensKt.includes('profile_daily_myth_title'), 'MustakshifProfileScreen must expose 9:00 AM notification card');
});
