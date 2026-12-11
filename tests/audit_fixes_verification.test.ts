import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALL_LONG_FORM_ENTRIES,
  LONG_FORM_ENTRIES,
  getHiddenLongFormEntries,
  canPurchasePremium,
} from '../src/data/longForm';
import { getAllEntries, getEntriesByCategory, getEntryById } from '../src/data/seed';
import { CATEGORY_META, isEntryAvailable } from '../src/data/types';
import { CONTENT_CATALOG } from '../src/content/catalog';
import { PUBLIC_DOMAIN_STORIES } from '../src/content/publicDomainStories';
import { startPremiumSubscriptionPurchase } from '../src/services/subscription';
import { storage } from '../src/data/storage';
import { searchEntries } from '../src/utils/arabicSearch';
import {
  getAllAzamaEntries,
  getAzamaCategoryCounts,
  getAzamaPreviewEntries,
  getAzamaCardSnippets,
} from '../src/utils/azama';
import { ContentRepo } from '../src/data/contentRepo';

const ROOT = process.cwd();

describe('Mustakshif Post-Audit Verification Suite', () => {
  it('1. Enforces single source of truth for long-form entries', () => {
    const androidPath = path.join(ROOT, 'app/src/main/assets/content/longform.json');
    const duplicateOldAndroidPath = path.join(ROOT, 'app/src/main/assets/long_form_entries.json');
    const duplicateWebPath = path.join(ROOT, 'src/data/longFormEntries.json');
    assert.equal(fs.existsSync(androidPath), true);
    assert.equal(fs.existsSync(duplicateOldAndroidPath), false);
    assert.equal(fs.existsSync(duplicateWebPath), false);

    const parsed = JSON.parse(fs.readFileSync(androidPath, 'utf-8'));
    assert.equal(Array.isArray(parsed), true);
    assert.equal(parsed.length, 3);
    assert.equal(ALL_LONG_FORM_ENTRIES.length, 3);
    assert.equal(LONG_FORM_ENTRIES.length, 2);
    assert.deepEqual(
      LONG_FORM_ENTRIES.map((e) => e.id).sort(),
      ['lf-dhul-qarnayn', 'lf-sinbad']
    );
  });

  it('2. Hides STRUCTURE entries (lf-ibn-battuta) everywhere, keeps PARTIAL (lf-sinbad) visible with Ch 1, and blocks purchasing PARTIAL/STRUCTURE entries', () => {
    const hidden = getHiddenLongFormEntries().map((e) => e.id).sort();
    assert.deepEqual(hidden, ['lf-ibn-battuta']);

    for (const id of hidden) {
      assert.equal(getEntryById(id), undefined, `${id} must not resolve from getEntryById`);
      assert.equal(
        getAllEntries().some((e) => e.id === id),
        false,
        `${id} must not appear in getAllEntries`
      );
      assert.equal(
        CONTENT_CATALOG.some((e) => e.id === id),
        false,
        `${id} must not appear in CONTENT_CATALOG`
      );
      assert.equal(canPurchasePremium(id), false, `${id} must fail purchase eligibility`);

      storage.setPremiumMonthly(false);
      const purchaseResult = startPremiumSubscriptionPurchase(id);
      assert.equal(purchaseResult.success, false);
      assert.equal(storage.hasPremiumMonthly(), false);
    }

    // PARTIAL entry (lf-sinbad) stays visible in Library/Search/Catalog, but cannot be purchased until complete
    const sinbad = getEntryById('lf-sinbad');
    assert.ok(sinbad, 'PARTIAL entry lf-sinbad must remain visible');
    assert.equal(sinbad.status, 'PARTIAL');
    assert.equal(canPurchasePremium('lf-sinbad'), false, 'PARTIAL entry lf-sinbad must not be purchasable');
    storage.setPremiumMonthly(false);
    assert.equal(startPremiumSubscriptionPurchase('lf-sinbad').success, false);
    assert.equal(searchEntries(getAllEntries(), 'السندباد').some((r) => r.entry.id === 'lf-sinbad'), true);
    assert.equal(searchEntries(getAllEntries(), 'بطوطة').some((r) => r.entry.id === 'lf-ibn-battuta'), false);
  });

  it('3. Verifies Juha moon-well story moved into stories.json["myth-juha"] with hasDeepStory=true and Ch 1 free + Ch 2+ gated behind premium_monthly', () => {
    assert.equal(
      PUBLIC_DOMAIN_STORIES.some((s) => (s.id as string) === 'myth-pd-juha-moon-well'),
      false,
      'myth-pd-juha-moon-well must be removed from publicDomainStories.ts'
    );

    const storiesJson = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'app/src/main/assets/content/stories.json'), 'utf-8')
    );
    const juhaStory = storiesJson['myth-juha'];
    assert.ok(juhaStory, 'stories.json must contain myth-juha');
    assert.equal(juhaStory.title, 'جحا والقمر الساقط في البئر');
    assert.equal(juhaStory.isPremium, true);
    assert.equal(juhaStory.requiredSubscription, 'premium_monthly');
    assert.equal(juhaStory.chapters.length, 3);
    assert.equal(juhaStory.totalWords, 101);
    assert.equal(juhaStory.chapters[0].isFree, true);
    assert.equal(juhaStory.chapters[1].isFree, false);
    assert.equal(juhaStory.chapters[2].isFree, false);
    assert.equal(juhaStory.chapters[0].wordCount, 36);
    assert.equal(juhaStory.chapters[1].wordCount, 33);
    assert.equal(juhaStory.chapters[2].wordCount, 32);

    const entry = getEntryById('myth-juha');
    assert.ok(entry);
    assert.equal(isEntryAvailable(entry), true);
    assert.equal(entry.hasDeepStory, true);
    assert.equal(canPurchasePremium('myth-juha'), true);

    const androidMyths = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'app/src/main/assets/content/myths.json'), 'utf-8')
    );
    const androidPd = androidMyths.find((m: { id: string }) => m.id === 'myth-pd-juha-moon-well');
    assert.equal(androidPd, undefined, 'myth-pd-juha-moon-well must be removed from Android myths.json');
    const androidJuha = androidMyths.find((m: { id: string }) => m.id === 'myth-juha');
    assert.ok(androidJuha, 'myth-juha must exist in Android myths.json');
    assert.equal(androidJuha.hasDeepStory, true);

    const personalities = getEntriesByCategory('personalities');
    assert.equal(personalities.length, 7);
    assert.equal(CATEGORY_META.personalities.countLabel, '7 شخصيات');
  });

  it('4. Unifies "جزر الواق الواق" spelling across myths, seed, locales, and content', () => {
    const typoPattern = /جزر الوقواق|جزيرة واقواق|جزيرة الواقواق|«واقواق»|كانت واقواق/;
    const filesToCheck = [
      'app/src/main/assets/content/myths.json',
      'src/data/seed.ts',
      'src/content/ar.json',
      'src/locales/ar.json',
      'src/i18n/legacyAr.ts',
    ];
    for (const rel of filesToCheck) {
      const text = fs.readFileSync(path.join(ROOT, rel), 'utf-8');
      assert.doesNotMatch(text, typoPattern, `Found ununified Waqwaq spelling in ${rel}`);
    }
  });

  it('5. Confirms Android MainActivity.kt wires every Routes route', () => {
    const mainKt = fs.readFileSync(
      path.join(ROOT, 'app/src/main/java/com/mustakshif/app/MainActivity.kt'),
      'utf-8'
    );
    const routes = ['HOME', 'ARTICLE', 'MAP', 'LIBRARY', 'PROFILE', 'AZAMA', 'AZAMA_DETAIL', 'SUBSCRIPTION'];
    for (const r of routes) {
      assert.match(mainKt, new RegExp(`Routes\\.${r}\\s*->`));
    }
    assert.doesNotMatch(mainKt, /Routes\.STUDIO/);
    assert.match(mainKt, /MustakshifBottomBar/);
    assert.match(mainKt, /repository\.isEntryAvailable/);
  });

  it('6. Confirms live Azama counts and caution isolation for makh & ashrat entries', () => {
    const allAzama = getAllAzamaEntries();
    const counts = getAzamaCategoryCounts(allAzama);
    const sum = Object.values(counts).reduce((a, b) => a + b, 0);
    assert.equal(allAzama.length, 103);
    assert.equal(sum, 103);
    assert.deepEqual(counts, {
      tabaqat: 20,
      mawadd: 12,
      malaika: 8,
      nar: 20,
      janna: 10,
      bad: 9,
      ashrat: 13,
      makh: 5,
      hashr: 6,
    });

    const previews = new Set(getAzamaPreviewEntries(allAzama).map((e) => e.id));
    const cautionIds = [
      'az-k06',
      'az-k07',
      'az-s09',
      'az-s10',
      'az-s11',
      'az-s12',
      'az-s13',
      'az-s14',
      'az-s15',
      'az-s16',
      'az-s17',
      'az-s18',
      'az-s19',
    ];
    for (const id of cautionIds) {
      const entry = allAzama.find((e) => e.id === id);
      assert.ok(entry, `Missing new entry ${id}`);
      assert.ok(entry.caution && entry.caution.trim().length > 0, `${id} should carry caution`);
      assert.equal(previews.has(id), false, `${id} with caution must be excluded from Home previews`);
      assert.deepEqual(getAzamaCardSnippets(entry), { quote: '', note: '' });
      const hits = ContentRepo.search(entry.title, ['AZAMA']);
      const selfHit = hits.find((h) => h.id === id);
      assert.ok(selfHit, `Expected title search match for ${id}`);
      assert.equal(selfHit.snippet, undefined, `${id} search hit must suppress snippet`);
    }
    for (const nonCautionId of ['az-k05', 'az-k08', 'az-k09', 'az-s20', 'az-s21']) {
      assert.equal(previews.has(nonCautionId), true, `${nonCautionId} without caution stays eligible for previews`);
    }
  });

  it('7. Verifies ContentRepo unified APIs, derived Counts, ReadingTime, AccessPolicy, and sensitive/caution snippet suppression', () => {
    assert.equal(ContentRepo.all('AZAMA').length, 103);
    assert.equal(ContentRepo.getStoriesCount(), 18);
    assert.equal(ContentRepo.getTileCount('MYTHS', 'personalities'), 7);
    assert.equal(ContentRepo.getDocumentedCount('personalities'), 7);

    // Aliases & canonical prefixed IDs resolve consistently
    assert.equal(ContentRepo.byId('az-hut')?.id, 'az-w25');
    assert.equal(ContentRepo.byId('az-jasad')?.id, 'az-w26');
    assert.equal(ContentRepo.byId('az-ghashi')?.id, 'az-w27');
    assert.equal(ContentRepo.byId('dhul-qarnayn')?.id, 'lf-dhul-qarnayn');
    assert.equal(ContentRepo.byId('juha')?.id, 'myth-juha');
    assert.deepEqual(
      ContentRepo.resolveAccess(ContentRepo.byId('myth-juha'), false, true),
      { type: 'Teaser', freeChapters: 1, caution: undefined }
    );

    // ReadingTime >= 1 and 180 WPM ceiling
    assert.ok(ContentRepo.getReadingTimeMinutes('lf-dhul-qarnayn') >= 30);
    assert.ok(ContentRepo.getReadingTimeMinutes('myth-ghul') >= 1);

    // AccessPolicy resolution
    assert.deepEqual(
      ContentRepo.resolveAccess({ sensitive: true, status: 'COMPLETE', collection: 'AZAMA', caution: 'تنبيه' }, false, false),
      { type: 'Blocked', reason: 'محتوى نصّي حسّاس' }
    );
    assert.deepEqual(
      ContentRepo.resolveAccess({ sensitive: true, status: 'COMPLETE', collection: 'AZAMA', caution: 'تنبيه' }, false, true),
      { type: 'Open', caution: 'تنبيه' }
    );
    assert.deepEqual(
      ContentRepo.resolveAccess({ sensitive: false, status: 'STRUCTURE', collection: 'LONGFORM' }, true, true),
      { type: 'Hidden' }
    );
    assert.deepEqual(
      ContentRepo.resolveAccess({ sensitive: false, status: 'PARTIAL', collection: 'LONGFORM' }, false, true),
      { type: 'Teaser', freeChapters: 1, caution: undefined }
    );

    // Search hides STRUCTURE items and strips snippets on sensitive/caution Azama items
    const searchBattuta = ContentRepo.search('بطوطة');
    assert.equal(searchBattuta.some((r) => r.id === 'lf-ibn-battuta'), false);
    const searchRestricted = ContentRepo.search('الحوت');
    const hutHit = searchRestricted.find((r) => r.id === 'az-w25');
    if (hutHit && (hutHit.sensitive || hutHit.caution)) {
      assert.equal(hutHit.snippet, undefined);
    }
  });
});
