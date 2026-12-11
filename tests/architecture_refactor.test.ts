import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import taxonomyJson from '../app/src/main/assets/content/taxonomy.json';
import mythsJson from '../app/src/main/assets/content/myths.json';
import storiesJson from '../app/src/main/assets/content/stories.json';
import longformJson from '../app/src/main/assets/content/longform.json';
import azamaJson from '../app/src/main/assets/content/azama.json';
import { CATEGORY_META } from '../src/data/types';
import { AZAMA_CATEGORIES } from '../src/data/azamaTypes';

const ROOT = process.cwd();

describe('Mustakshif Single-Source & Modular Architecture Refactor', () => {
  it('1. Consolidates all 5 content JSONs under app/src/main/assets/content/ and deletes duplicate JSONs', () => {
    const requiredAssets = [
      'app/src/main/assets/content/taxonomy.json',
      'app/src/main/assets/content/myths.json',
      'app/src/main/assets/content/stories.json',
      'app/src/main/assets/content/longform.json',
      'app/src/main/assets/content/azama.json',
    ];
    for (const rel of requiredAssets) {
      assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing single-source asset: ${rel}`);
    }

    const removedDuplicates = [
      'app/src/main/assets/myths.json',
      'app/src/main/assets/long_form_entries.json',
      'src/data/myths.json',
      'src/data/stories.json',
      'src/data/azama.json',
      'src/data/longFormEntries.json',
    ];
    for (const rel of removedDuplicates) {
      assert.equal(fs.existsSync(path.join(ROOT, rel)), false, `Duplicate asset still exists: ${rel}`);
    }

    assert.equal((mythsJson as unknown[]).length, 78);
    assert.equal(Object.keys(storiesJson as Record<string, unknown>).length, 18);
    assert.equal((longformJson as unknown[]).length, 3);
    assert.equal((azamaJson as unknown[]).length, 103);
  });

  it('2. Creates every module in app/src/main/java/com/sink/mustakshif/ matching the clean layered architecture', () => {
    const requiredKotlinFiles = [
      'app/src/main/java/com/sink/mustakshif/data/ContentLoader.kt',
      'app/src/main/java/com/sink/mustakshif/data/LocalStore.kt',
      'app/src/main/java/com/sink/mustakshif/data/model/ContentModels.kt',
      'app/src/main/java/com/sink/mustakshif/data/model/TaxonomyModels.kt',
      'app/src/main/java/com/sink/mustakshif/data/model/MythModels.kt',
      'app/src/main/java/com/sink/mustakshif/data/model/StoryModels.kt',
      'app/src/main/java/com/sink/mustakshif/data/model/LongFormModels.kt',
      'app/src/main/java/com/sink/mustakshif/data/model/AzamaModels.kt',
      'app/src/main/java/com/sink/mustakshif/data/model/UserStateModels.kt',
      'app/src/main/java/com/sink/mustakshif/data/model/SearchModels.kt',
      'app/src/main/java/com/sink/mustakshif/data/repo/ContentRepo.kt',
      'app/src/main/java/com/sink/mustakshif/data/repo/ProgressRepo.kt',
      'app/src/main/java/com/sink/mustakshif/data/repo/EntitlementRepo.kt',
      'app/src/main/java/com/sink/mustakshif/data/search/ArabicNormalizer.kt',
      'app/src/main/java/com/sink/mustakshif/data/search/SearchIndex.kt',
      'app/src/main/java/com/sink/mustakshif/domain/Counts.kt',
      'app/src/main/java/com/sink/mustakshif/domain/AccessPolicy.kt',
      'app/src/main/java/com/sink/mustakshif/domain/ReadingTime.kt',
      'app/src/main/java/com/sink/mustakshif/domain/Badges.kt',
      'app/src/main/java/com/sink/mustakshif/monetization/BillingManager.kt',
      'app/src/main/java/com/sink/mustakshif/monetization/AdManager.kt',
      'app/src/main/java/com/sink/mustakshif/monetization/ConsentManager.kt',
      'app/src/main/java/com/sink/mustakshif/ui/navigation/Routes.kt',
    ];
    for (const rel of requiredKotlinFiles) {
      assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing Kotlin module: ${rel}`);
    }
  });

  it('3. Parity: Web CATEGORY_META and AZAMA_CATEGORIES derive cleanly from taxonomy.json with zero warm/gold colors', () => {
    const taxCats = taxonomyJson.mythCategories;
    assert.equal(taxCats.length, 9);
    for (const cat of taxCats) {
      const meta = CATEGORY_META[cat.key as keyof typeof CATEGORY_META];
      assert.ok(meta, `CATEGORY_META missing key: ${cat.key}`);
      assert.equal(meta.label, cat.label);
      assert.equal(meta.shortLabel, cat.shortLabel);
      assert.equal(meta.accentHex, cat.accentHex);
      assert.doesNotMatch(cat.accentHex, /#F2A93B|#FDE7DA|#C24514|#F6EBD2|#9C6F1E/i);
    }

    assert.equal(taxonomyJson.collections.myths.label, 'الأساطير');
    assert.deepEqual(taxonomyJson.collections.myths.categories, {
      creatures: { label: 'كائنات أسطورية', hex: '#4A90D9' },
      gods: { label: 'أرباب قديمة', hex: '#147F6E' },
      places: { label: 'أماكن وممالك', hex: '#2FD8E8' },
      heroes: { label: 'أبطال وملحم', hex: '#8E7BE8' },
      characters: { label: 'الشخصيات', hex: '#4A90D9' },
      rituals: { label: 'مقتنيات وطقوس', hex: '#147F6E' },
    });

    assert.equal(taxonomyJson.collections.azama.label, 'الطبقات والأكوان');
    assert.deepEqual(taxonomyJson.collections.azama.categories, {
      tabaqat: { label: 'الطبقات والعوالم', hex: '#2FD8E8' },
      mawadd: { label: 'بحارٌ وأراضٍ ومواد', hex: '#8E7BE8' },
      malaika: { label: 'ملائكة وخلائق', hex: '#C6F24E' },
      nar: { label: 'النار وأوديتها', hex: '#E0446B' },
      janna: { label: 'الجنة ودرجاتها', hex: '#3DDC97' },
      bad: { label: 'بدء الخلق', hex: '#4A90D9' },
      ashrat: { label: 'الأشراط والملحم', hex: '#4A90D9' },
      hashr: { label: 'الحشر والموقف', hex: '#8E7BE8' },
      makh: { label: 'المخطوط والسند', hex: '#5C7B75' },
    });

    assert.equal(taxonomyJson.azamaCategories.length, 9);
    assert.deepEqual(
      AZAMA_CATEGORIES.map((c) => ({ id: c.id, label: c.label, color: c.color })),
      taxonomyJson.azamaCategories
    );
    const ashrat = taxonomyJson.azamaCategories.find((c) => c.id === 'ashrat');
    assert.equal(ashrat?.color, '#4A90D9');

    const taxModelsKt = fs.readFileSync(
      path.join(ROOT, 'app/src/main/java/com/sink/mustakshif/data/model/TaxonomyModels.kt'),
      'utf-8'
    );
    assert.match(taxModelsKt, /data class CategoryMeta/);
    assert.match(taxModelsKt, /data class CollectionTaxonomy/);
    assert.match(taxModelsKt, /val collections: Map<String, CollectionTaxonomy>/);
  });

  it('4. Enforces clean delegation from com.mustakshif.app entry points & facades to com.sink.mustakshif.*', () => {
    const appKt = fs.readFileSync(
      path.join(ROOT, 'app/src/main/java/com/mustakshif/app/MustakshifApplication.kt'),
      'utf-8'
    );
    assert.match(appKt, /ContentLoader\.preload\(this\)/);
    assert.match(appKt, /ProgressRepo\.init\(this\)/);
    assert.match(appKt, /BillingManager\.init\(this\)/);

    const repoFacadeKt = fs.readFileSync(
      path.join(ROOT, 'app/src/main/java/com/mustakshif/app/data/MythRepository.kt'),
      'utf-8'
    );
    assert.match(repoFacadeKt, /DefaultContentRepo/);
    assert.doesNotMatch(repoFacadeKt, /context\.assets\.open\(/);

    const entitlementFacadeKt = fs.readFileSync(
      path.join(ROOT, 'app/src/main/java/com/mustakshif/app/data/EntitlementManager.kt'),
      'utf-8'
    );
    assert.match(entitlementFacadeKt, /EntitlementRepo/);
    assert.match(entitlementFacadeKt, /BillingManager/);
    assert.doesNotMatch(entitlementFacadeKt, /BillingClient\.newBuilder/);

    const progressFacadeKt = fs.readFileSync(
      path.join(ROOT, 'app/src/main/java/com/mustakshif/app/storage/LongFormProgressStore.kt'),
      'utf-8'
    );
    assert.match(progressFacadeKt, /ProgressRepo/);
    assert.doesNotMatch(progressFacadeKt, /getSharedPreferences/);

    const proguard = fs.readFileSync(path.join(ROOT, 'app/proguard-rules.pro'), 'utf-8');
    assert.match(proguard, /-keep class com\.sink\.mustakshif\.\*\*/);
  });

  it('5. Enforces single unified SearchIndex, Routes table, ContentLoader cache, and DataStore LocalStore', () => {
    const contentLoaderKt = fs.readFileSync(
      path.join(ROOT, 'app/src/main/java/com/sink/mustakshif/data/ContentLoader.kt'),
      'utf-8'
    );
    assert.match(contentLoaderKt, /@Volatile/);
    assert.match(contentLoaderKt, /CONTENT_DIR\s*=\s*"content"/);
    assert.match(contentLoaderKt, /\$CONTENT_DIR\/taxonomy\.json/);
    assert.match(contentLoaderKt, /\$CONTENT_DIR\/myths\.json/);
    assert.match(contentLoaderKt, /\$CONTENT_DIR\/stories\.json/);
    assert.match(contentLoaderKt, /\$CONTENT_DIR\/longform\.json/);
    assert.match(contentLoaderKt, /\$CONTENT_DIR\/azama\.json/);

    const searchIndexKt = fs.readFileSync(
      path.join(ROOT, 'app/src/main/java/com/sink/mustakshif/data/search/SearchIndex.kt'),
      'utf-8'
    );
    assert.match(searchIndexKt, /SearchCollection\.MYTH/);
    assert.match(searchIndexKt, /SearchCollection\.STORY/);
    assert.match(searchIndexKt, /SearchCollection\.LONG_FORM/);
    assert.match(searchIndexKt, /SearchCollection\.AZAMA/);
    assert.match(searchIndexKt, /AccessPolicy\.isAzamaRestricted/);

    const localStoreKt = fs.readFileSync(
      path.join(ROOT, 'app/src/main/java/com/sink/mustakshif/data/LocalStore.kt'),
      'utf-8'
    );
    assert.match(localStoreKt, /preferencesDataStore/);

    const routesKt = fs.readFileSync(
      path.join(ROOT, 'app/src/main/java/com/sink/mustakshif/ui/navigation/Routes.kt'),
      'utf-8'
    );
    assert.match(routesKt, /BANNER_ALLOWED_ROUTES/);
    assert.match(routesKt, /BOTTOM_TABS/);
    assert.match(routesKt, /AZAMA_DETAIL/);
  });

  it('6. Enforces unified sealed ContentItem hierarchy, Evidence/Collection/Status/Access enums, and typed data classes', () => {
    const contentModelsKt = fs.readFileSync(
      path.join(ROOT, 'app/src/main/java/com/sink/mustakshif/data/model/ContentModels.kt'),
      'utf-8'
    );
    assert.match(contentModelsKt, /enum class Evidence\(val label: String, val hex: String\)/);
    for (const ev of ['QURAN', 'HADITH_SAHIH', 'NARRATED', 'EXEGETES', 'HISTORICAL', 'REPORTED_MARVEL', 'LITERARY', 'IMAGINED', 'MANUSCRIPT']) {
      assert.match(contentModelsKt, new RegExp(`\\b${ev}\\(`));
    }
    assert.match(contentModelsKt, /enum class Collection\(val label: String\)/);
    assert.match(contentModelsKt, /MYTHS\("الأساطير"\)/);
    assert.match(contentModelsKt, /AZAMA\("الطبقات والأكوان"\)/);
    assert.match(contentModelsKt, /LONGFORM\("القصص الطويلة"\)/);
    assert.match(contentModelsKt, /enum class Status \{ COMPLETE, PARTIAL, STRUCTURE \}/);
    assert.match(contentModelsKt, /enum class Access \{ FREE, PREMIUM_TEASER, PREMIUM \}/);
    assert.match(contentModelsKt, /sealed interface ContentItem/);
    assert.match(contentModelsKt, /sealed interface AccessState/);
    assert.match(contentModelsKt, /data class Blocked\(val reason: String\) : AccessState/);
    assert.match(contentModelsKt, /object Hidden : AccessState/);
    assert.match(contentModelsKt, /data class Teaser\(val freeChapters: Int, val caution: String\? = null\) : AccessState/);
    assert.match(contentModelsKt, /data class Open\(val caution: String\? = null\) : AccessState/);

    const mythModelsKt = fs.readFileSync(
      path.join(ROOT, 'app/src/main/java/com/sink/mustakshif/data/model/MythModels.kt'),
      'utf-8'
    );
    assert.match(mythModelsKt, /data class Source/);
    assert.match(mythModelsKt, /data class EraNote/);
    assert.match(mythModelsKt, /data class Myth\(/);
    assert.match(mythModelsKt, /override val collection = Collection\.MYTHS/);

    const azamaModelsKt = fs.readFileSync(
      path.join(ROOT, 'app/src/main/java/com/sink/mustakshif/data/model/AzamaModels.kt'),
      'utf-8'
    );
    assert.match(azamaModelsKt, /data class AzamaEntry\(/);
    assert.match(azamaModelsKt, /override val collection = Collection\.AZAMA/);

    const longFormModelsKt = fs.readFileSync(
      path.join(ROOT, 'app/src/main/java/com/sink/mustakshif/data/model/LongFormModels.kt'),
      'utf-8'
    );
    assert.match(longFormModelsKt, /data class Chapter\(/);
    assert.match(longFormModelsKt, /data class Appendix\(/);
    assert.match(longFormModelsKt, /data class LongForm\(/);
    assert.match(longFormModelsKt, /override val collection = Collection\.LONGFORM/);

    const storyModelsKt = fs.readFileSync(
      path.join(ROOT, 'app/src/main/java/com/sink/mustakshif/data/model/StoryModels.kt'),
      'utf-8'
    );
    assert.match(storyModelsKt, /data class Quote\(/);
    assert.match(storyModelsKt, /val literal: Boolean/);

    const accessPolicyKt = fs.readFileSync(
      path.join(ROOT, 'app/src/main/java/com/sink/mustakshif/domain/AccessPolicy.kt'),
      'utf-8'
    );
    assert.match(accessPolicyKt, /Status\.STRUCTURE -> AccessState\.Hidden/);
    assert.match(accessPolicyKt, /fun resolve\(item: ContentItem, premium: Boolean, confirmed: Boolean\): AccessState/);
    assert.match(accessPolicyKt, /fun isAvailable\(item: ContentItem\?\)/);
    assert.match(accessPolicyKt, /fun accessFor\(item: ContentItem/);

    const countsKt = fs.readFileSync(
      path.join(ROOT, 'app/src/main/java/com/sink/mustakshif/domain/Counts.kt'),
      'utf-8'
    );
    assert.match(countsKt, /fun tile\(repo: ContentRepo, collection: Collection, categoryId: String\): Int/);
    assert.match(countsKt, /fun documented\(repo: ContentRepo, categoryId: String\): Int/);

    const contentRepoKt = fs.readFileSync(
      path.join(ROOT, 'app/src/main/java/com/sink/mustakshif/data/repo/ContentRepo.kt'),
      'utf-8'
    );
    assert.match(contentRepoKt, /fun all\(collection: Collection\): List<ContentItem>/);
    assert.match(contentRepoKt, /Counts\.tile\(/);
    assert.match(contentRepoKt, /Counts\.documented\(/);
  });
});
