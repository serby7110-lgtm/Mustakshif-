import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALL_LONG_FORM_ENTRIES,
  LONG_FORM_ENTRIES,
  getHiddenLongFormEntries,
  getLongFormEntryById,
  isLongFormEntry,
  toLibraryMythEntry,
  isChapterUnlocked,
  canPurchasePremium,
  type LongFormChapter,
} from '../src/data/longForm';
import { getEntryById, getAllEntries, getEntriesByCategory } from '../src/data/seed';
import { CATEGORY_META } from '../src/data/types';
import { storage } from '../src/data/storage';

const ROOT = process.cwd();

describe('Mustakshif Long-Form & Single Source of Truth', () => {
  it('uses app/src/main/assets/content/longform.json as the single source of truth and removes duplicate long-form files', () => {
    assert.ok(fs.existsSync(path.join(ROOT, 'app/src/main/assets/content/longform.json')));
    assert.equal(fs.existsSync(path.join(ROOT, 'src/data/longFormEntries.json')), false);
    assert.equal(fs.existsSync(path.join(ROOT, 'app/src/main/assets/long_form_entries.json')), false);

    const longFormTs = fs.readFileSync(path.join(ROOT, 'src/data/longForm.ts'), 'utf-8');
    const typesTs = fs.readFileSync(path.join(ROOT, 'src/data/types.ts'), 'utf-8');
    assert.match(longFormTs, /app\/src\/main\/assets\/content\/longform\.json/);
    assert.match(typesTs, /app\/src\/main\/assets\/content\/longform\.json/);

    assert.equal(ALL_LONG_FORM_ENTRIES.length, 3);
    assert.deepEqual(
      LONG_FORM_ENTRIES.map((e) => e.id).sort(),
      ['lf-dhul-qarnayn', 'lf-ibn-battuta']
    );
    assert.deepEqual(
      getHiddenLongFormEntries().map((e) => e.id).sort(),
      ['lf-sinbad']
    );
  });

  it('registers dhul-qarnayn with all 10 complete chapters (8 + 2 appendices) and zero pending text', () => {
    const dq = getLongFormEntryById('dhul-qarnayn');
    assert.ok(dq, 'dhul-qarnayn should be available');
    assert.equal(dq.name, 'ذو القرنين');
    assert.equal(dq.category, 'الشخصيات');
    assert.equal(dq.categoryKey, 'personalities');
    assert.equal(dq.entryType, 'شخصية قرآنية');
    assert.equal(dq.isPremium, true);
    assert.equal(dq.isAvailable, true);
    assert.equal(dq.isHistorical, false);
    assert.equal(dq.heroImage, 'images/entities/dhul-qarnayn.webp');
    assert.deepEqual(dq.evidenceLabels, [
      'نص قرآني',
      'أقوال المفسرين',
      'إعادة تخيل أدبي',
      'نص قرآني + أقوال المفسرين',
      'أقوال المفسرين + تحليل تاريخي',
      'تراث شعبي',
      'نص قرآني + حديث + أقوال المفسرين',
      'نصوص ومقتطفات',
      'أدوات إبداعية',
    ]);
    assert.equal(dq.targetWords, 8000);
    assert.equal(dq.requiredSubscription, 'premium_monthly');
    assert.equal(dq.chapters.length, 10);
    assert.equal(dq.chapters.filter((ch) => !ch.isAppendix).length, 8);
    assert.equal(dq.chapters.filter((ch) => ch.isAppendix).length, 2);

    const ch1 = dq.chapters[0];
    assert.equal(ch1.index, 0);
    assert.equal(ch1.isFree, true);
    assert.equal(isChapterUnlocked(dq, 0, false), true);

    const chapters: LongFormChapter[] = dq!.chapters;
    for (let i = 1; i < chapters.length; i++) {
      const ch: LongFormChapter = chapters[i];
      assert.equal(ch.isFree, false);
      assert.equal(ch.contentPending, false);
      assert.ok(ch.paragraphs.length > 0, `Chapter ${ch.id} must have real text`);
      assert.ok(
        ch.paragraphs.every((p: string) => p.trim() !== 'contentPending' && p.trim().length > 0),
        `Chapter ${ch.id} must not contain contentPending`
      );
      assert.equal(isChapterUnlocked(dq!, i, false), false);
      assert.equal(isChapterUnlocked(dq!, i, true), true);
    }

    assert.equal(canPurchasePremium('dhul-qarnayn'), true);
  });

  it('exposes COMPLETE entries (lf-ibn-battuta) everywhere while hiding retired STRUCTURE entry (lf-sinbad)', () => {
    const battuta = getLongFormEntryById('lf-ibn-battuta');
    assert.ok(battuta, 'COMPLETE entry lf-ibn-battuta must be visible');
    assert.equal(battuta.status, 'COMPLETE');
    assert.equal(battuta.chapters.length, 14);
    assert.equal(battuta.chapters.every((ch) => !ch.contentPending && ch.paragraphs.length > 0), true);
    assert.ok(getEntryById('lf-ibn-battuta'));
    assert.equal(isLongFormEntry('lf-ibn-battuta'), true);
    assert.equal(canPurchasePremium('lf-ibn-battuta'), true);

    assert.equal(getLongFormEntryById('lf-sinbad'), undefined);
    assert.equal(getEntryById('lf-sinbad')?.id, 'sinbad');
    assert.equal(isLongFormEntry('lf-sinbad'), false);
    assert.equal(canPurchasePremium('lf-sinbad'), false);

    const all = getAllEntries();
    assert.equal(all.some((m) => m.id === 'lf-ibn-battuta'), true);
    assert.equal(all.some((m) => m.id === 'lf-sinbad'), false);
  });

  it('bundles hero images locally for both Android assets and Web public/images', () => {
    for (const entry of ALL_LONG_FORM_ENTRIES) {
      const androidImg = path.join(ROOT, 'app/src/main/assets', entry.heroImage);
      const webImg = path.join(ROOT, 'public', entry.heroImage);
      assert.ok(fs.existsSync(androidImg), `Missing Android hero image: ${androidImg}`);
      assert.ok(fs.existsSync(webImg), `Missing Web hero image: ${webImg}`);
      assert.ok(fs.statSync(androidImg).size > 1024);
      assert.ok(fs.statSync(webImg).size > 1024);
    }
  });

  it('keeps الشخصيات live count consistent with completed long-form and kulayb-wail entries', () => {
    const personalities = getEntriesByCategory('personalities');
    assert.equal(personalities.length, 8);
    assert.equal(CATEGORY_META.personalities.countLabel, '7 شخصيات');
    assert.ok(personalities.some((m) => m.id === 'lf-dhul-qarnayn' && m.isPremium));
    assert.ok(personalities.some((m) => m.id === 'lf-ibn-battuta' && m.isPremium && m.status === 'COMPLETE'));
    assert.ok(personalities.some((m) => m.id === 'myth-juha' && m.hasDeepStory));
    assert.equal(personalities.some((m) => m.id === 'myth-pd-juha-moon-well'), false);
    assert.equal(personalities.some((m) => m.id === 'lf-sinbad'), false);

    const homeTsx = fs.readFileSync(path.join(ROOT, 'src/screens/HomeScreen.tsx'), 'utf-8');
    assert.match(homeTsx, /getEntriesByCategory\(cat\.key\)\.length/);
    assert.match(homeTsx, /taxonomyCategories/);
    assert.match(homeTsx, /#E8F1FB/);
    assert.match(homeTsx, /#4A90D9/);
    assert.match(homeTsx, /#0E5C4D/);
    assert.doesNotMatch(homeTsx, /#FDE7DA|#C24514|#F6EBD2|#9C6F1E/);

    const appTsx = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');
    assert.match(appTsx, /documentedCount/);
    assert.match(appTsx, /sources\.length > 0/);
    assert.match(appTsx, /evidenceLabels\.length > 0/);
    assert.match(appTsx, /طويلة/);
    assert.match(appTsx, /Premium/);

    const lib = toLibraryMythEntry(getLongFormEntryById('dhul-qarnayn')!);
    assert.equal(lib.heroImage, '/images/entities/dhul-qarnayn.webp');
  });

  it('persists per-chapter progress and resume state + premium_monthly entitlement safely', () => {
    storage.setPremiumMonthly(false);
    assert.equal(storage.hasPremiumMonthly(), false);

    storage.setLongFormChapterProgress('dhul-qarnayn', 'dq-ch-1', 0, 'الفصل الأول', 75);
    const resume = storage.getLongFormResumeState('dhul-qarnayn');
    assert.ok(resume);
    assert.equal(resume.lastChapterId, 'dq-ch-1');
    assert.equal(resume.lastChapterIndex, 0);
    assert.equal(resume.chapterProgressPercent, 75);

    const map = storage.getLongFormChapterProgressMap();
    assert.equal(map['dhul-qarnayn:dq-ch-1'], 75);

    storage.setPremiumMonthly(true);
    assert.equal(storage.hasPremiumMonthly(), true);
    storage.setPremiumMonthly(false);
  });

  it('wires Android native long-form components, availability gating, EntitlementManager, and MainActivity routes', () => {
    const requiredAndroidFiles = [
      'app/src/main/java/com/mustakshif/app/data/LongFormModels.kt',
      'app/src/main/java/com/mustakshif/app/data/EntitlementManager.kt',
      'app/src/main/java/com/mustakshif/app/storage/LongFormProgressStore.kt',
      'app/src/main/java/com/mustakshif/app/data/MythRepository.kt',
      'app/src/main/java/com/mustakshif/app/ui/LongFormReaderComponents.kt',
      'app/src/main/java/com/mustakshif/app/ui/MustakshifScreens.kt',
      'app/src/main/java/com/mustakshif/app/MainActivity.kt',
      'app/src/main/res/values/strings.xml',
    ];
    for (const rel of requiredAndroidFiles) {
      assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing ${rel}`);
    }

    const repoKt = fs.readFileSync(
      path.join(ROOT, 'app/src/main/java/com/mustakshif/app/data/MythRepository.kt'),
      'utf-8'
    );
    assert.match(repoKt, /DefaultContentRepo/);
    assert.match(repoKt, /canPurchasePremiumForEntry/);

    const accessPolicyKt = fs.readFileSync(
      path.join(ROOT, 'app/src/main/java/com/sink/mustakshif/domain/AccessPolicy.kt'),
      'utf-8'
    );
    assert.match(accessPolicyKt, /fun isAvailable\(/);

    const mainKt = fs.readFileSync(
      path.join(ROOT, 'app/src/main/java/com/mustakshif/app/MainActivity.kt'),
      'utf-8'
    );
    for (const screen of ['HOME', 'ARTICLE', 'MAP', 'LIBRARY', 'PROFILE', 'AZAMA', 'AZAMA_DETAIL', 'SUBSCRIPTION']) {
      assert.match(mainKt, new RegExp(`Routes\\.${screen}`), `MainActivity missing Routes.${screen}`);
    }
    assert.doesNotMatch(mainKt, /Routes\.STUDIO/, 'MainActivity must not reference removed Routes.STUDIO');
  });
});
