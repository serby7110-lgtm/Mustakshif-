/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Mustakshif Encyclopedia Thin Data Facade (Single Source of Truth -> ContentRepo)
 * All myth/story/longform/taxonomy data comes exclusively from app/src/main/assets/content/*.json
 * via ContentRepo and Public Domain literature modules.
 */

import {
  MythEntry,
  isEntryAvailable,
  resolveCanonicalId,
} from './types';
import {
  ALL_LONG_FORM_ENTRIES,
  LONG_FORM_ENTRIES,
  toLibraryMythEntry,
} from './longForm';
import { ContentRepo } from './contentRepo';
import { MODULAR_STORY_SUMMARIES } from '../content/catalog';
import { PUBLIC_DOMAIN_STORIES } from '../content/publicDomainStories';
import type { ContentItem } from '../content/catalogTypes';
import { CREATURES_CATALOG } from '../content/creaturesCatalog';

const contentItemToSeedMyth = (item: ContentItem): MythEntry => ({
  id: item.id,
  name: item.title.ar,
  latinName: item.title.en,
  category: item.legacyCategory ?? 'personalities',
  typeLabel:
    item.type === 'story'
      ? 'قصة'
      : item.type === 'myth'
      ? 'أسطورة'
      : item.type === 'cosmology'
      ? 'كوسمولوجيا'
      : 'فلكلور',
  heroImage: item.image,
  summary: item.summary.ar,
  body: item.text.ar,
  sources: [
    {
      title: item.source.title.ar,
      author: item.source.author.ar,
      year: item.source.year || '',
    },
  ],
  timeline: [
    {
      era: 'جاهلية',
      note: item.summary.ar,
    },
  ],
  region: item.region.label.ar,
  related: item.creatureIds
    ? item.creatureIds
        .map((cid) => CREATURES_CATALOG.find((c) => c.id === cid)?.legacyMythId)
        .filter((mid): mid is string => Boolean(mid && mid !== item.id))
    : [],
  tags: item.tags as MythEntry['tags'],
  entityIds: item.entityIds,
  status: 'COMPLETE',
  isAvailable: item.isAvailable ?? true,
  isPremium: Boolean(item.isPremium),
  requiredSubscription: item.requiredSubscription,
});

const PUBLIC_DOMAIN_MYTHS: MythEntry[] = PUBLIC_DOMAIN_STORIES
  .filter((item) => item.isAvailable !== false)
  .map(contentItemToSeedMyth);

const MODULAR_STORY_OVERRIDES: Record<
  string,
  Pick<MythEntry, 'sources' | 'timeline' | 'related'>
> = {
  sinbad: {
    sources: [
      {
        title: 'ألف ليلة وليلة — الليالي 536–566',
        author: 'التراث السردي العربي',
        year: 'العصر العباسي – المملوكي',
      },
      {
        title: 'أخبار الصين والهند',
        author: 'سليمان التاجر وأبو زيد السيرافي',
        year: 'القرن 3–4 هـ',
      },
      {
        title: 'عجائب الهند برّه وبحره وجزائره',
        author: 'بزرك بن شهريار',
        year: 'القرن 4 هـ',
      },
    ],
    timeline: [
      {
        era: 'العصر العباسي',
        note: 'تدوين حكايات البحارة العرب في المحيط الهندي وبلورة دورة الرحلات السبع.',
      },
      {
        era: 'العصر العباسي',
        note: 'انصهار دورة السندباد في متن ألف ليلة وليلة بوصفها ملحمة التاجر المغامر.',
      },
    ],
    related: [],
  },
  antarah: {
    sources: [
      {
        title: 'ديوان عنترة',
        author: 'عنترة (منسوب)',
        year: 'ما قبل الإسلام',
      },
      {
        title: 'سيرة عنترة',
        author: 'مجهول',
        year: 'العصور الوسطى',
      },
    ],
    timeline: [
      {
        era: 'الجاهلية',
        note: 'فارس وشاعر تاريخي.',
      },
      {
        era: 'صدر الإسلام',
        note: 'مثَل عربي في الشجاعة.',
      },
      {
        era: 'العصر العباسي',
        note: 'ميلاد السيرة الشعبية.',
      },
    ],
    related: ['myth-zir_salem', 'myth-abuzayd'],
  },
  'city-of-brass': {
    sources: [
      {
        title: 'حكاية من ألف ليلة وليلة (إعادة صياغة أصلية)',
        author: 'التراث الشعبي العربي',
        year: 'ألف ليلة وليلة',
      },
    ],
    timeline: [
      {
        era: 'صدر الإسلام',
        note: 'سياق الرحلة المروية في الحكاية: خروج والي إفريقية موسى بن نصير والشيخ عبد الصمد من القيروان نحو صحراء المغرب.',
      },
      {
        era: 'العصر العباسي',
        note: 'تدوين حكاية مدينة النحاس في مدونات ألف ليلة وليلة والأدب العجائبي بوصفها قصةً في الموعظة وزوال المُلك.',
      },
    ],
    related: ['myth-irm', 'myth-jinn'],
  },
  'zohra-and-the-ghoula': {
    sources: [
      {
        title: 'حكاية على روح الفلكلور المغاربي (صياغة أصلية)',
        author: 'صياغة تراثية مغاربية',
        year: 'عمل أدبي مستلهم',
      },
    ],
    timeline: [
      {
        era: 'الفلكلور المغاربي',
        note: 'مستلهمة من حكايات الغولة والماجل والألغاز الشعبية في الموروث التونسي والمغاربي.',
      },
    ],
    related: ['myth-ghul'],
  },
  'saba-marib': {
    sources: [
      {
        title: 'آيات سورة سبأ (15-16)، وروايات تراثية في كتب الأخبار (تختلف في تفاصيلها)؛ وسد مأرب موقع أثري حقيقي في اليمن',
        author: 'القرآن الكريم وكتب الأخبار التراثية',
        year: 'تراث تاريخي',
      },
    ],
    timeline: [
      {
        era: 'جاهلية',
        note: 'قيام مملكة سبأ وبناء سدّ مأرب العظيم بين جبلين وازدهار الجنّتين وقوافل التجارة.',
      },
      {
        era: 'صدر الإسلام',
        note: 'ورود قصة جنّتي سبأ وسيل العرم في سورة سبأ (15-16) بوصفها آيةً وعبرة في شكر النعمة.',
      },
    ],
    related: ['myth-tuba', 'myth-irm'],
  },
  samawal: {
    sources: [
      {
        title: 'روايات من كتب الأدب والأخبار القديمة (تختلف في بعض التفاصيل)؛ وتيماء موقع أثري حقيقي في شمال الحجاز',
        author: 'كتب الأدب والأخبار التراثية',
        year: 'تراث عربي قديم',
      },
    ],
    timeline: [
      {
        era: 'جاهلية',
        note: 'إقامة السموأل بن عاديا في حصن الأبلق بواحة تيماء وإيداع امرئ القيس دروعه أمانةً عنده، ثم حصار الحصن ووفاء السموأل بعهده.',
      },
      {
        era: 'عصر التدوين',
        note: 'تواتر المثل السائر «أوفى من السموأل» في كتب الأدب والأخبار والأمثال العربية.',
      },
    ],
    related: ['antarah', 'myth-jadhima'],
  },
  amr: {
    sources: [
      {
        title: 'سيرة ابن هشام، ومغازي الواقدي، وطبقات ابن سعد',
        author: 'كتب السيرة والمغازي',
        year: '5 هـ / 627 م',
      },
    ],
    timeline: [
      {
        era: 'الجاهلية',
        note: 'بروز عمرو بن عبد ودّ العامري بوصفه فارس قريش المعروف في الجاهلية.',
      },
      {
        era: 'صدر الإسلام',
        note: 'غزوة الخندق (الأحزاب) سنة خمس للهجرة ومشورة سلمان الفارسي ثم المبارزة عند الخندق في المدينة المنورة.',
      },
    ],
    related: ['antarah'],
  },
  'kulayb-wail': {
    sources: [
      {
        title: 'الكامل في التاريخ',
        author: 'ابن الأثير',
        year: 'ت 630 هـ',
      },
      {
        title: 'العقد الفريد',
        author: 'ابن عبد ربه',
        year: 'ت 328 هـ',
      },
      {
        title: 'الأغاني',
        author: 'أبو الفرج الأصفهاني',
        year: 'ت 356 هـ',
      },
      {
        title: 'مجمع الأمثال وكتب «أيام العرب في الجاهلية»',
        author: 'الميداني والرواة',
        year: 'أواخر القرن 5 م (تقريبي)',
      },
    ],
    timeline: [
      {
        era: 'جاهلية (أواخر القرن الخامس الميلادي تقريباً)',
        note: 'بروز كليب بن ربيعة التغلبي يوم خزاز، وقيام حماه ومصاهرته لبني شيبان عبر زواجه من جليلة بنت مرّة.',
      },
      {
        era: 'حرب البسوس',
        note: 'رمي ناقة سراب وطعن جسّاس لكليب، ثم قيام المهلهل (الزير سالم) بالثأر ومقتل همّام وبُجَير ودخول الحارث بن عُباد القتال.',
      },
    ],
    related: ['myth-kulayb', 'myth-zir_salem'],
  },
};

const HUBAL_MERGED_OVERRIDE = {
  sources: [
    {
      title: 'كتاب الأصنام',
      author: 'هشام بن محمد الكلبي',
      year: 'ت 204 هـ',
    },
    {
      title: 'السيرة النبوية',
      author: 'ابن هشام',
      year: 'ت 218 هـ',
    },
    {
      title: 'تاريخ الرسل والملوك',
      author: 'أبو جعفر الطبري',
      year: 'ت 310 هـ',
    },
    {
      title: 'صحيح البخاري',
      author: 'محمد بن إسماعيل البخاري',
      year: 'ت 256 هـ',
    },
  ],
  timeline: [
    {
      era: 'الجاهلية',
      note: 'رواية إدخال هُبل إلى جوف الكعبة في مكة، ونصب قداح الاستقسام السبعة عنده، وخبر نذر عبد المطلب وفداء عبد الله بالإبل.',
    },
    {
      era: 'صدر الإسلام (3 هـ – 8 هـ)',
      note: 'ورود ذكره في خبر يوم أُحد سنة 3 هـ، ثم إزالته وتحطيمه يوم فتح مكة سنة 8 هـ / 630 م.',
    },
  ],
  related: ['myth-allat', 'myth-aluzza', 'myth-wadd', 'myth-manat'],
};

const AL_LAT_MERGED_OVERRIDE = {
  sources: [
    {
      title: 'القرآن الكريم — سورة النجم (19–20)',
      author: 'نص قرآني',
      year: '',
    },
    {
      title: 'كتاب الأصنام',
      author: 'هشام بن محمد الكلبي',
      year: 'ت 204 هـ',
    },
    {
      title: 'السيرة النبوية',
      author: 'ابن هشام',
      year: 'ت 218 هـ',
    },
    {
      title: 'جامع البيان في تأويل القرآن',
      author: 'أبو جعفر الطبري',
      year: 'ت 310 هـ',
    },
  ],
  timeline: [
    {
      era: 'الجاهلية',
      note: 'ذكر اللات لثقيف في الطائف، وأخبار الصخرة البيضاء المربّعة والبيت والسدنة والوادي المحرّم، وحضورها في الأسماء والأيمان.',
    },
    {
      era: 'صدر الإسلام (9 هـ / 630 م)',
      note: 'وفد ثقيف والشرط الذي تفاوضوا عليه بألا يهدموا اللات بأيديهم، وإرسال المغيرة بن شعبة وأبي سفيان لهدمها وبناء مسجد الطائف في موضعها.',
    },
  ],
  related: ['myth-aluzza', 'myth-manat', 'myth-hubal'],
};

function enrichMergedMythEntry(entry: MythEntry): MythEntry {
  if (entry.id === 'myth-hubal') {
    return {
      ...entry,
      sources: HUBAL_MERGED_OVERRIDE.sources,
      timeline: HUBAL_MERGED_OVERRIDE.timeline,
      related: HUBAL_MERGED_OVERRIDE.related,
      heroImage: '/images/entities/hubal.webp',
      isLongForm: true,
      isModularStory: true,
      isHistorical: true,
      isPremium: false,
      entryType: 'تاريخ وأخبار العرب',
      typeLabel: 'تاريخ وأخبار العرب',
      evidenceLabels: ['كتب الأصنام', 'سيرة نبوية', 'كتب الأخبار'],
    };
  }
  if (entry.id === 'myth-allat') {
    return {
      ...entry,
      sources: AL_LAT_MERGED_OVERRIDE.sources,
      timeline: AL_LAT_MERGED_OVERRIDE.timeline,
      related: AL_LAT_MERGED_OVERRIDE.related,
      heroImage: '/images/entities/allat.webp',
      isLongForm: true,
      isModularStory: true,
      isHistorical: true,
      isPremium: false,
      entryType: 'معبود جاهلي',
      typeLabel: 'معبود جاهلي',
      evidenceLabels: ['نص قرآني', 'أخبار الكلبي', 'أقوال المفسرين', 'شعر منسوب'],
    };
  }
  return entry;
}

const MODULAR_STORY_MYTHS: MythEntry[] = MODULAR_STORY_SUMMARIES
  .filter((item) => item.isAvailable !== false)
  .map((item) => {
    const base = contentItemToSeedMyth(item);
    const override = MODULAR_STORY_OVERRIDES[item.id];
    const isAntarah = item.id === 'antarah';
    const isAmr = item.id === 'amr';
    const isKulaybWail = item.id === 'kulayb-wail';
    const isYarub = item.id === 'yarub-ibn-qahtan';
    return {
      ...base,
      ...(override
        ? {
            sources: override.sources,
            timeline: override.timeline,
            related: override.related.length > 0 ? override.related : base.related,
          }
        : {}),
      isLongForm: true,
      isModularStory: true,
      isHistorical: isAntarah || isAmr || isKulaybWail || isYarub,
      entryType: isAntarah
        ? 'سيرة بطولية'
        : isAmr
        ? 'فارس تاريخي'
        : isKulaybWail
        ? 'تاريخ وأخبار العرب'
        : isYarub
        ? 'ملحمة تاريخية'
        : undefined,
      typeLabel: isAntarah
        ? 'سيرة بطولية'
        : isAmr
        ? 'فارس تاريخي'
        : isKulaybWail
        ? 'تاريخ وأخبار العرب'
        : isYarub
        ? 'ملحمة تاريخية'
        : base.typeLabel,
      targetWords: isAntarah ? 15000 : isAmr ? 2400 : isKulaybWail ? 2600 : isYarub ? 106467 : undefined,
      evidenceLabels: isAntarah
        ? ['شعر موثّق', 'سيرة شعبية', 'إعادة تخيل أدبي']
        : isAmr
        ? ['سيرة نبوية', 'أثر تاريخي']
        : isKulaybWail
        ? ['كتب الأخبار', 'أيام العرب', 'صياغة أدبية']
        : isYarub
        ? ['الأخبار والأنساب', 'خلفية تاريخية', 'تخيّل أدبي']
        : undefined,
      entityId: undefined,
    };
  });

export const MYTH_ENTRIES: MythEntry[] = ContentRepo.getMyths();

export const getEntryById = (id: string): MythEntry | undefined => {
  if (!id) return undefined;

  const exactModularMatch = MODULAR_STORY_MYTHS.find((entry) => entry.id === id);
  if (exactModularMatch) return exactModularMatch;

  const canonical = resolveCanonicalId(id);

  const modularMatch = MODULAR_STORY_MYTHS.find((entry) => entry.id === canonical);
  if (modularMatch) return modularMatch;

  const pdMatch = PUBLIC_DOMAIN_MYTHS.find(
    (entry) => entry.id === id || entry.id === canonical
  );
  if (pdMatch) return pdMatch;

  const rawLongEntry = ALL_LONG_FORM_ENTRIES.find(
    (entry) => entry.id === id || entry.id === canonical
  );
  if (rawLongEntry) {
    const converted = toLibraryMythEntry(rawLongEntry);
    return isEntryAvailable(converted) ? converted : undefined;
  }

  const found = ContentRepo.getMythById(canonical);
  return found ? enrichMergedMythEntry(found) : undefined;
};

export const getEntriesByCategory = (category: string): MythEntry[] => {
  const map = new Map<string, MythEntry>();
  for (const entry of ContentRepo.getMythsByCategory(category)) {
    map.set(entry.id, enrichMergedMythEntry(entry));
  }
  const normalizedCategory =
    category === 'الشخصيات' || category === 'شخصيات' ? 'personalities' : category;
  for (const entry of PUBLIC_DOMAIN_MYTHS) {
    if (entry.category === normalizedCategory && isEntryAvailable(entry)) {
      if (!map.has(entry.id)) {
        map.set(entry.id, entry);
      }
    }
  }
  for (const entry of MODULAR_STORY_MYTHS) {
    if (entry.category === normalizedCategory && isEntryAvailable(entry)) {
      if (!map.has(entry.id)) {
        map.set(entry.id, entry);
      }
    }
  }
  return Array.from(map.values()).filter(isEntryAvailable);
};

export const getAllEntries = (): MythEntry[] => {
  const map = new Map<string, MythEntry>();
  for (const entry of ContentRepo.getMyths()) {
    map.set(entry.id, enrichMergedMythEntry(entry));
  }
  for (const entry of MODULAR_STORY_MYTHS) {
    if (!map.has(entry.id)) {
      map.set(entry.id, entry);
    }
  }
  for (const entry of PUBLIC_DOMAIN_MYTHS) {
    if (isEntryAvailable(entry) && !map.has(entry.id)) {
      map.set(entry.id, entry);
    }
  }
  for (const longEntry of LONG_FORM_ENTRIES) {
    const converted = toLibraryMythEntry(longEntry);
    if (isEntryAvailable(converted)) {
      map.set(converted.id, converted);
    }
  }
  return Array.from(map.values()).filter(isEntryAvailable);
};

export const getEntriesByTag = (tag: string): MythEntry[] => {
  return getAllEntries().filter((entry) => entry.tags.includes(tag as MythEntry['tags'][number]));
};
