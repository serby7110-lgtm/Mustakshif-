import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  COPY_SIGNATURE,
  LOCKED_CHAPTERS_NOTICE,
  COPY_TOAST_STORY,
  COPY_TOAST_CHAPTER,
  COPY_TOAST_ENTRY,
  COPY_TOAST_ERROR,
  formatStoryCopyText,
  formatChapterCopyText,
  formatAzamaEntryCopyText,
  formatStoryBlocksPlainText,
  countCopyWords,
} from '../src/utils/copyTemplates';
import { MYTH_ENTRIES } from '../src/data/seed';
import { getDeepStory } from '../src/data/storyTypes';
import { getLongFormEntryById } from '../src/data/longForm';
import { getAllAzamaEntries } from '../src/utils/azama';

const ROOT = process.cwd();
const readRel = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('Copy-to-clipboard formatters & paywall isolation', () => {
  it('formats a deep story (myth-ghul) in the exact required order and preserves Arabic diacritics', () => {
    const ghul = MYTH_ENTRIES.find((m) => m.id === 'myth-ghul');
    const deep = getDeepStory('myth-ghul');
    assert.ok(ghul && deep && deep.chapters && deep.chapters.length > 0);

    const output = formatStoryCopyText({
      title: ghul.name,
      evidenceLabels: deep.evidenceLabels ?? ghul.evidenceLabels,
      chapters: deep.chapters.map((ch, idx) => ({
        index: idx,
        title: ch.title,
        text: ch.text,
        evidenceLabel: ch.evidenceLabel,
        isUnlocked: true,
        isFree: true,
      })),
      isPremium: Boolean(ghul.isPremium || deep.isPremium),
      isUnlocked: true,
      sourceKind: 'deepStory',
      sources: ghul.sources,
      fallbackSource: deep.source,
    });

    const expectedSources = ghul.sources
      .map((s) => `${s.title} — ${s.author}`)
      .join('، ');

    assert.ok(output.startsWith(`${ghul.name}\n\n[`), 'Must start with title, blank line, evidence pill');
    assert.ok(output.includes(`— الفصل 1: ${deep.chapters[0].title} —`), 'Must include Chapter 1 heading');
    assert.ok(output.includes(`— الفصل 2: ${deep.chapters[1].title} —`), 'Must include Chapter 2 heading');
    assert.ok(output.includes(`المصدر: ${expectedSources}`), 'Must join sources with Arabic comma');
    assert.ok(output.endsWith(`\n\n${COPY_SIGNATURE}`), 'Must end with signature line');
    assert.ok(!output.includes(LOCKED_CHAPTERS_NOTICE), 'Free deep story must not have locked notice');
  });

  it('strictly copies ONLY Chapter 1 + locked notice for locked long-form story (lf-dhul-qarnayn), leaking zero chapter 2+ text', () => {
    const dqMyth = MYTH_ENTRIES.find((m) => m.id === 'lf-dhul-qarnayn');
    const dqLong = getLongFormEntryById('lf-dhul-qarnayn');
    assert.ok(dqMyth && dqLong && dqLong.chapters.length >= 2);

    const lockedOutput = formatStoryCopyText({
      title: dqLong.name,
      evidenceLabels: dqLong.evidenceLabels,
      chapters: dqLong.chapters.map((ch, idx) => ({
        index: ch.index ?? idx,
        title: ch.title,
        // Deliberately pass locked chapter text to prove formatStoryCopyText drops it
        text: ch.paragraphs.join('\n\n'),
        evidenceLabel: ch.evidenceLabel,
        isUnlocked: idx === 0,
        isFree: idx === 0 || ch.isFree,
      })),
      isPremium: true,
      isUnlocked: false,
      sourceKind: 'longForm',
    });

    const ch1 = dqLong.chapters[0];
    assert.ok(lockedOutput.startsWith(`${dqLong.name}\n\n[`), 'Starts with title and evidence label');
    assert.ok(lockedOutput.includes(`— الفصل 1: ${ch1.title} —`), 'Includes Chapter 1 heading');
    assert.ok(lockedOutput.includes(ch1.paragraphs[0]), 'Includes Chapter 1 text verbatim');
    assert.ok(lockedOutput.includes('﴿'), 'Preserves Quranic brackets ﴿﴾ verbatim');
    assert.ok(lockedOutput.includes(LOCKED_CHAPTERS_NOTICE), 'Appends locked notice');
    assert.ok(lockedOutput.includes('تصنيف الأدلة:'), 'Includes evidenceLabels note for long-form');
    assert.ok(lockedOutput.endsWith(`\n\n${COPY_SIGNATURE}`), 'Ends with signature line');

    const ch1Joined = ch1.paragraphs.join('\n\n');
    // Assert NO locked chapter title or body leaks
    for (let i = 1; i < dqLong.chapters.length; i++) {
      const lockedCh = dqLong.chapters[i];
      assert.ok(
        !lockedOutput.includes(lockedCh.title),
        `Locked chapter ${i + 1} title must NOT appear in clipboard payload`
      );
      for (const para of lockedCh.paragraphs) {
        const trimmedPara = para.trim();
        if (trimmedPara.length > 10 && !ch1Joined.includes(trimmedPara)) {
          assert.ok(
            !lockedOutput.includes(trimmedPara),
            `Locked chapter ${i + 1} paragraph leaked into clipboard payload`
          );
        }
        const uniqueSlice = trimmedPara.slice(0, 80).trim();
        if (uniqueSlice.length > 20 && !ch1Joined.includes(uniqueSlice)) {
          assert.ok(
            !lockedOutput.includes(uniqueSlice),
            `Locked chapter ${i + 1} text snippet "${uniqueSlice}" leaked into clipboard payload`
          );
        }
      }
    }
  });

  it('copies ONLY Chapter 1 + locked notice for modular premium story (antarah) when unsubscribed', () => {
    const meta = JSON.parse(readRel('src/content/stories/antarah/meta.json'));
    const arBundle = JSON.parse(readRel('src/content/stories/antarah/ar.json'));

    const ch1Id = meta.chapters[0].id;
    const ch1 = arBundle.chapters[ch1Id];
    const ch1Plain = formatStoryBlocksPlainText(ch1.content);

    const output = formatStoryCopyText({
      title: 'عنترة بن شدّاد',
      evidenceLabels: meta.evidenceLabels,
      chapters: meta.chapters.map((desc: { id: string; order: number; free: boolean }, idx: number) => {
        const chData = arBundle.chapters[desc.id];
        return {
          index: idx,
          title: chData?.title ?? `الفصل ${idx + 1}`,
          text: chData ? formatStoryBlocksPlainText(chData.content) : 'نَصّ مُغْلَق لِلاخْتِبَار',
          evidenceLabel: meta.evidenceLabels?.[0],
          isUnlocked: desc.free,
          isFree: desc.free,
        };
      }),
      isPremium: Boolean(meta.isPremium),
      isUnlocked: false,
      sourceKind: 'longForm',
    });

    assert.ok(output.includes(ch1.title), 'Includes free Chapter 1 title');
    assert.ok(output.includes(ch1Plain.slice(0, 60)), 'Includes free Chapter 1 text');
    assert.ok(output.includes(LOCKED_CHAPTERS_NOTICE), 'Includes locked notice');
    assert.ok(!output.includes('نَصّ مُغْلَق لِلاخْتِبَار'), 'Must never include locked chapters 2+');
  });

  it('formats chapter-level copy output cleanly with exact heading, text, evidence, and signature', () => {
    const sample = formatChapterCopyText({
      chapterIndex: 0,
      title: 'الفصل الأول: ابن الأَمة',
      text: 'في مجالس بني عبس، كان الشيوخ يروون حكايةً لا تُشبه الحكايات.',
      evidenceLabel: 'شعر موثّق',
    });

    assert.equal(
      sample,
      [
        '— الفصل 1: الفصل الأول: ابن الأَمة —',
        '',
        'في مجالس بني عبس، كان الشيوخ يروون حكايةً لا تُشبه الحكايات.',
        '',
        '[شعر موثّق]',
        '',
        COPY_SIGNATURE,
      ].join('\n')
    );
  });

  it('formats an Azama entry (az-w01) with «quote», note, Azhar 94023 source line, and signature', () => {
    const azEntries = getAllAzamaEntries();
    const azEntry = azEntries.find((a) => a.id === 'az-w01') ?? azEntries[0];
    assert.ok(azEntry);

    const output = formatAzamaEntryCopyText({
      title: azEntry.title,
      quote: azEntry.quote,
      note: azEntry.note,
      page: azEntry.page,
    });

    assert.equal(
      output,
      [
        azEntry.title,
        '',
        `«${azEntry.quote}»`,
        '',
        azEntry.note,
        '',
        `المصدر: كتاب العظمة — مخطوط الأزهر ٩٤٠٢٣، صفحة ${azEntry.page}`,
        '',
        COPY_SIGNATURE,
      ].join('\n')
    );
    assert.ok(output.includes(azEntry.quote), 'Preserves exact quote diacritics');
  });

  it('verifies exact Arabic toast & constant labels and word counting', () => {
    assert.equal(COPY_TOAST_STORY, 'تم نسخ القصة ✓');
    assert.equal(COPY_TOAST_CHAPTER, 'تم نسخ الفصل ✓');
    assert.equal(COPY_TOAST_ENTRY, 'تم نسخ المدخل ✓');
    assert.equal(COPY_TOAST_ERROR, 'تعذّر النسخ');
    assert.equal(COPY_SIGNATURE, 'من تطبيق مستكشف — موسوعة الأساطير العربية');
    assert.equal(LOCKED_CHAPTERS_NOTICE, '[الفصول التالية متاحة للمشتركين]');
    assert.equal(countCopyWords('أهلاً وسهلاً بكم في مستكشف'), 5);
  });

  it('verifies Web & Android implementation files include required APIs, analytics events, and accessibility labels', () => {
    const articleTsx = readRel('src/screens/ArticleScreen.tsx');
    const structuredTsx = readRel('src/components/reader/StructuredStoryReader.tsx');
    const longFormTsx = readRel('src/components/longform/LongFormReaderSection.tsx');
    const azamaTsx = readRel('src/screens/AzamaDetailScreen.tsx');

    assert.ok(articleTsx.includes('article-copy-story-btn'));
    assert.ok(articleTsx.includes('strokeWidth={1.9}'));
    assert.ok(articleTsx.includes("logAnalyticsEvent('copy_story'"));
    assert.ok(articleTsx.includes("logAnalyticsEvent('copy_chapter'"));
    assert.ok(structuredTsx.includes('story-copy-chapter-btn-'));
    assert.ok(structuredTsx.includes("logAnalyticsEvent('copy_chapter'"));
    assert.ok(longFormTsx.includes('long-copy-chapter-btn-'));
    assert.ok(longFormTsx.includes("logAnalyticsEvent('copy_chapter'"));
    assert.ok(azamaTsx.includes('azama-copy-quote-btn'));
    assert.ok(azamaTsx.includes('azama-copy-entry-btn'));
    assert.ok(azamaTsx.includes("logAnalyticsEvent('copy_entry'"));

    const copyManagerKt = readRel('app/src/main/java/com/mustakshif/app/utils/CopyManager.kt');
    const analyticsKt = readRel('app/src/main/java/com/mustakshif/app/firebase/AnalyticsManager.kt');
    const stringsXml = readRel('app/src/main/res/values/strings.xml');
    const screensKt = readRel('app/src/main/java/com/mustakshif/app/ui/MustakshifScreens.kt');
    const longFormKt = readRel('app/src/main/java/com/mustakshif/app/ui/LongFormReaderComponents.kt');

    assert.ok(copyManagerKt.includes('android.content.ClipboardManager'));
    assert.ok(copyManagerKt.includes('ClipData.newPlainText'));
    assert.ok(copyManagerKt.includes('Dispatchers.Default'));
    assert.ok(copyManagerKt.includes('Dispatchers.Main'));
    assert.ok(copyManagerKt.includes('catch (_: Throwable)'));
    assert.ok(copyManagerKt.includes(LOCKED_CHAPTERS_NOTICE));
    assert.ok(copyManagerKt.includes(COPY_SIGNATURE));

    assert.ok(analyticsKt.includes('fun logCopyStory('));
    assert.ok(analyticsKt.includes('fun logCopyChapter('));
    assert.ok(analyticsKt.includes('fun logCopyEntry('));

    assert.ok(stringsXml.includes('نسخ القصة كاملة'));
    assert.ok(stringsXml.includes('نسخ الفصل'));
    assert.ok(stringsXml.includes('نسخ المدخل'));
    assert.ok(stringsXml.includes('تم نسخ القصة ✓'));
    assert.ok(stringsXml.includes('تم نسخ الفصل ✓'));
    assert.ok(stringsXml.includes('تم نسخ المدخل ✓'));
    assert.ok(stringsXml.includes('تعذّر النسخ'));

    assert.ok(screensKt.includes('contentDescription = stringResource(R.string.copy_full_story)'));
    assert.ok(screensKt.includes('contentDescription = stringResource(R.string.copy_entry)'));
    assert.ok(screensKt.includes('contentDescription = stringResource(R.string.copy_quote)'));
    assert.ok(longFormKt.includes('contentDescription = stringResource(R.string.copy_chapter)'));
  });
});
