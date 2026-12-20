import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  buildStorySpeechQueue,
} from '../src/content/storyParser';
import {
  isModularStoryId,
  loadStoryMeta,
  loadStoryLanguageFile,
  loadModularStory,
} from '../src/content/storyLoader';
import { getContentItemById, getModularStoryChapterOutlines } from '../src/content/catalog';
import { getEntriesByCategory, getEntryById } from '../src/data/seed';
import { isEntryAvailable, resolveCanonicalId } from '../src/data/types';
import { getEntityById } from '../src/content/entityCatalog';
import { storage } from '../src/data/storage';
import { getEstimatedReadingTime } from '../src/utils/readingTime';
import { searchEntries } from '../src/utils/arabicSearch';

const ANTARAH_DIR = path.resolve('src/content/stories/antarah');

test('antarah meta.json matches exact 7-chapter specification, category, premium flags, and entityIds', async () => {
  assert.equal(isModularStoryId('antarah'), true);
  assert.equal(resolveCanonicalId('antarah'), 'antarah');

  const meta = await loadStoryMeta('antarah');
  assert.ok(meta);
  assert.equal(meta.id, 'antarah');
  assert.equal(meta.category, 'أبطال و ملحم ');
  assert.equal(meta.isPremium, true);
  assert.equal(meta.isHistorical, true);
  assert.equal(meta.requiredSubscription, 'premium_monthly');
  assert.equal(meta.entryType, 'سيرة بطولية');
  assert.equal(meta.targetWords, 15000);
  assert.deepEqual(meta.evidenceLabels, ['شعر موثّق', 'سيرة شعبية', 'إعادة تخيل أدبي']);

  assert.deepEqual(meta.chapters, [
    {
      id: 'son-of-the-slave',
      order: 1,
      free: true,
      entityIds: ['antarah', 'shaddad', 'zabibah', 'diyar-abs'],
    },
    {
      id: 'abla',
      order: 2,
      free: false,
      entityIds: ['abla', 'diyar-abs'],
    },
    {
      id: 'abjar',
      order: 3,
      free: false,
      entityIds: ['al-abjar', 'jabal-tayy'],
    },
    {
      id: 'ukaz',
      order: 4,
      free: false,
      entityIds: ['souq-ukaz', 'antarah'],
    },
    {
      id: 'the-knights',
      order: 5,
      free: false,
      entityIds: ['amr-bn-madikarib', 'jabal-tayy'],
    },
    {
      id: 'the-dowry',
      order: 6,
      free: false,
      entityIds: ['abla', 'al-abjar', 'diyar-abs'],
    },
    {
      id: 'the-arrow',
      order: 7,
      free: false,
      entityIds: ['wizr-bn-jabir', 'wadi-al-khayl'],
    },
  ]);
});

test('antarah ar.json preserves verbatim Chapter 1 Arabic text and --- scene breaks', async () => {
  assert.ok(fs.existsSync(path.join(ANTARAH_DIR, 'ar.json')));
  const arFile = await loadStoryLanguageFile('antarah', 'ar');
  assert.ok(arFile);
  assert.equal(arFile.id, 'antarah');
  assert.equal(arFile.language, 'ar');

  const ch1 = arFile.chapters['son-of-the-slave'];
  assert.ok(ch1 && ch1.content);
  assert.equal(ch1.title, 'الفصل الأول: ابن الأَمة');

  const breaks = ch1.content.filter((b) => b.type === 'break');
  const paragraphs = ch1.content.filter((b) => b.type === 'p');
  assert.equal(breaks.length, 9);
  assert.equal(paragraphs.length, 63);

  // Verify exact verbatim wording including original spelling/punctuation
  assert.equal(paragraphs[1].type === 'p' && paragraphs[1].text, 'اسمعوا الآن كيفبدأ الأمر، فإن أوّل الحكاية أخشنُها.');
  assert.equal(
    paragraphs.some((b) => b.type === 'p' && b.text.includes('قال: «ومن يكسرني يا أمّاه؟ قالت: «قومك».')),
    true
  );
  assert.equal(
    paragraphs.some((b) => b.type === 'p' && b.text === '«أريد عبلة».'),
    true
  );
  assert.equal(
    paragraphs[paragraphs.length - 1].type === 'p' && paragraphs[paragraphs.length - 1].text,
    'وهي عندي أثقل من كل ما جاء بعدها.'
  );

  // Translated Chapters 1..7 exist cleanly for en, id, th with exact 1-to-1 block structure
  const expectedIds = [
    'son-of-the-slave',
    'abla',
    'abjar',
    'ukaz',
    'the-knights',
    'the-dowry',
    'the-arrow',
  ];
  assert.deepEqual(Object.keys(arFile.chapters), expectedIds);

  for (const lang of ['en', 'id', 'th'] as const) {
    const langFile = await loadStoryLanguageFile('antarah', lang);
    assert.ok(langFile);
    assert.equal(langFile.id, 'antarah');
    assert.equal(langFile.language, lang);
    assert.deepEqual(Object.keys(langFile.chapters), expectedIds);
    for (const chId of expectedIds) {
      const arCh: { content?: Array<{ type: string }> } | undefined = arFile.chapters[chId];
      const trCh: { content?: Array<{ type: string }> } | undefined = langFile.chapters[chId];
      assert.ok(arCh?.content && trCh?.content);
      assert.equal(trCh.content.length, arCh.content.length, `${lang}:${chId} block length`);
      assert.deepEqual(
        trCh.content.map((b: { type: string }) => b.type),
        arCh.content.map((b: { type: string }) => b.type),
        `${lang}:${chId} 1-to-1 block types`
      );
    }
  }
});

test('loadModularStory resolves all 7 Antarah chapters in all languages with real titles and TTS queue', async () => {
  const arStory = await loadModularStory('antarah', 'ar');
  assert.ok(arStory);
  assert.equal(arStory.chapters.length, 7);
  assert.equal(arStory.chapters[0].title, 'الفصل الأول: ابن الأَمة');
  assert.equal(arStory.chapters[0].descriptor.free, true);
  assert.equal(arStory.chapters[0].isMissingContent, false);

  const expectedArTitles = [
    'الفصل الأول: ابن الأَمة',
    'الفصل الثاني: مهر عبلة',
    'الفصل الثالث: الفرس الأبجر',
    'الفصل الرابع: سوق عكاظ والمعلّقة',
    'الفصل الخامس: أيام الفرسان',
    'الفصل السادس: العودة بالمهر',
    'الفصل السابع: السهم في الظلام',
  ];
  for (let idx = 1; idx < 7; idx += 1) {
    assert.equal(arStory.chapters[idx].descriptor.free, false);
    assert.equal(arStory.chapters[idx].title, expectedArTitles[idx]);
    assert.equal(arStory.chapters[idx].isMissingContent, false);
  }

  for (const lang of ['en', 'id', 'th'] as const) {
    const story = await loadModularStory('antarah', lang);
    assert.ok(story);
    for (let idx = 0; idx < 7; idx += 1) {
      assert.equal(story.chapters[idx].isArabicFallback, false);
      assert.equal(story.chapters[idx].textDirection, 'ltr');
      assert.equal(story.chapters[idx].isMissingContent, false);
    }
  }

  const enStory = await loadModularStory('antarah', 'en');
  assert.ok(enStory);
  assert.equal(enStory.chapters[0].title, 'Chapter 1: Son of the Bondwoman');
  assert.equal(enStory.chapters[1].title, 'Chapter 2: The Dowry of Abla');
  assert.equal(enStory.chapters[6].title, 'Chapter 7: The Arrow in the Dark');

  const speech = buildStorySpeechQueue(arStory.chapters[0].content, arStory.chapters[0].title);
  assert.equal(speech.queue.length, 90);
  assert.equal(arStory.chapters[0].content[2]?.type, 'break');
  assert.equal(speech.blockToQueueIndex[2], undefined);
});

test('antarah catalog, seed entry, heroes category, and premium_monthly gating + progress storage work end-to-end', () => {
  const catalogItem = getContentItemById('antarah');
  assert.ok(catalogItem);
  assert.equal(catalogItem.isPremium, true);
  assert.equal(catalogItem.requiredSubscription, 'premium_monthly');
  assert.equal(catalogItem.image, '/images/entities/antarah.webp');

  const seedEntry = getEntryById('antarah');
  assert.ok(seedEntry);
  assert.equal(seedEntry.category, 'heroes');
  assert.equal(seedEntry.isPremium, true);
  assert.equal(seedEntry.isHistorical, true);
  assert.equal(seedEntry.entryType, 'سيرة بطولية');
  assert.equal(seedEntry.targetWords, 15000);
  assert.deepEqual(seedEntry.evidenceLabels, ['شعر موثّق', 'سيرة شعبية', 'إعادة تخيل أدبي']);
  assert.equal(isEntryAvailable(seedEntry), true);

  const outlines = getModularStoryChapterOutlines('antarah');
  assert.equal(outlines.length, 7);
  assert.equal(outlines[0].chapterIndex, 0);
  assert.equal(outlines[1].title, 'الفصل الثاني: مهر عبلة');
  assert.equal(outlines[6].chapterIndex, 6);
  assert.equal(outlines[6].title, 'الفصل السابع: السهم في الظلام');

  const sinbadOutlines = getModularStoryChapterOutlines('sinbad');
  assert.equal(sinbadOutlines.length, 9);
  assert.equal(sinbadOutlines[0].order, 0);
  assert.equal(sinbadOutlines[0].chapterIndex, 0);

  assert.ok(getEstimatedReadingTime(seedEntry) >= 15);
  assert.equal(searchEntries([seedEntry], 'النوق العصافير').length, 1);
  assert.equal(searchEntries([seedEntry], 'عمرو بن معد يكرب').length, 1);

  const heroEntries = getEntriesByCategory('heroes');
  assert.ok(heroEntries.some((e) => e.id === 'antarah'));

  // Progress persistence & premium gating state
  storage.setPremiumMonthly(false);
  assert.equal(storage.hasPremiumMonthly(), false);
  storage.setPremiumMonthly(true);
  assert.equal(storage.hasPremiumMonthly(), true);
  storage.setPremiumMonthly(false);

  storage.setLongFormChapterProgress('antarah', 'son-of-the-slave', 0, 'الفصل الأول: ابن الأَمة', 14, 3);
  assert.equal(storage.getStoryParagraphIndex('antarah', 'son-of-the-slave'), 3);
  const resume = storage.getLongFormResumeState('antarah');
  assert.ok(resume);
  assert.equal(resume.lastChapterId, 'son-of-the-slave');
  assert.equal(resume.lastParagraphIndex, 3);
});

test('antarah entities reuse existing antarah record without duplicates and leave missing images neutral', () => {
  const antarah = getEntityById('antarah');
  assert.ok(antarah);
  assert.equal(antarah.id, 'antarah');
  assert.equal(antarah.type, 'hero');
  assert.equal(antarah.name.ar, 'عنترة بن شدّاد');
  assert.equal(antarah.name.en, 'Antarah ibn Shaddad');
  assert.equal(antarah.name.id, 'Antarah bin Syaddad');
  assert.equal(antarah.name.th, 'อันตะเราะฮ์ อิบน์ ชัดดาด');
  assert.equal(antarah.image, '/images/entities/antarah.webp');
  for (const alias of ['عنترة', 'Antara', 'Antarah', 'عنترة العبسي']) {
    assert.ok(
      antarah.aliases.ar.includes(alias) || antarah.aliases.en.includes(alias),
      `Expected alias "${alias}" on antarah entity`
    );
  }

  const newEntities = [
    { id: 'shaddad', type: 'hero', ar: 'شدّاد بن قراد', en: 'Shaddad ibn Qarad' },
    { id: 'zabibah', type: 'hero', ar: 'زبيبة', en: 'Zabibah' },
    { id: 'diyar-abs', type: 'place', ar: 'ديار بني عبس', en: 'The Lands of Banu Abs' },
    { id: 'abla', type: 'hero', ar: 'عبلة بنت مالك', en: 'Abla bint Malik' },
    { id: 'al-abjar', type: 'creature', ar: 'أبجر', en: 'Abjar the Horse' },
    { id: 'souq-ukaz', type: 'place', ar: 'سوق عكاظ', en: 'The Market of Ukaz' },
    { id: 'jabal-tayy', type: 'place', ar: 'جبل طيء', en: 'The Mountain of Tayy' },
    { id: 'amr-bn-madikarib', type: 'hero', ar: 'عمرو بن معد يكرب', en: "Amr ibn Ma'dikarib" },
    { id: 'wizr-bn-jabir', type: 'hero', ar: 'وزر بن جابر', en: 'Wizr ibn Jabir' },
    { id: 'wadi-al-khayl', type: 'place', ar: 'وادي الخيل', en: 'The Valley of Horses' },
  ] as const;

  const illustratedEntities = new Set([
    'shaddad',
    'zabibah',
    'diyar-abs',
    'abla',
    'al-abjar',
    'souq-ukaz',
    'jabal-tayy',
    'amr-bn-madikarib',
    'wizr-bn-jabir',
    'wadi-al-khayl',
  ]);
  for (const artId of [
    'antarah',
    'shaddad',
    'zabibah',
    'diyar-abs',
    'abla',
    'al-abjar',
    'souq-ukaz',
    'jabal-tayy',
    'amr-bn-madikarib',
    'wizr-bn-jabir',
    'wadi-al-khayl',
  ]) {
    assert.ok(fs.existsSync(path.resolve(`public/images/entities/${artId}.webp`)), `Missing regular WebP for ${artId}`);
    assert.ok(fs.existsSync(path.resolve(`public/images/entities/full/${artId}.webp`)), `Missing full WebP for ${artId}`);
  }

  for (const spec of newEntities) {
    const ent = getEntityById(spec.id);
    assert.ok(ent, `Missing entity "${spec.id}"`);
    assert.equal(ent.type, spec.type);
    assert.equal(ent.name.ar, spec.ar);
    assert.equal(ent.name.en, spec.en);
    const expectedImg = illustratedEntities.has(spec.id) ? `/images/entities/${spec.id}.webp` : '';
    assert.equal(ent.image, expectedImg);
  }
});

test('MapScreen registers all 4 Antarah geographic pins with exact coordinates', () => {
  const mapSource = fs.readFileSync(path.resolve('src/screens/MapScreen.tsx'), 'utf8');
  assert.match(mapSource, /id:\s*'diyar-abs'[\s\S]*?lat:\s*27\.5,\s*lng:\s*41\.7/);
  assert.match(mapSource, /id:\s*'souq-ukaz'[\s\S]*?lat:\s*21\.45,\s*lng:\s*40\.55/);
  assert.match(mapSource, /id:\s*'jabal-tayy'[\s\S]*?lat:\s*27\.5114,\s*lng:\s*41\.69/);
  assert.match(mapSource, /id:\s*'wadi-al-khayl'[\s\S]*?lat:\s*26\.9,\s*lng:\s*42\.2/);
});
