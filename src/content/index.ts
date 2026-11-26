import type { AppLang } from '../i18n';
import type { MythChapter, MythEntry, MythSource, MythTimelinePoint } from '../data/types';
import type { Civilization, CivilizationChapter } from '../data/civTypes';
import type { DeepStory, DeepQuote, DeepChapter } from '../data/storyTypes';
import type { LongFormEntryData } from '../data/longForm';
import { PUBLIC_DOMAIN_STORIES } from './publicDomainStories';

import arContent from './ar.json';
import enContent from './en.json';
import idContent from './id.json';
import thContent from './th.json';

export interface LocalizedChapterTranslation {
  id?: string;
  title?: string;
  evidenceLabel?: string;
  paragraphs?: string[];
}

export interface LocalizedMythTranslation {
  name?: string;
  typeLabel?: string;
  entryType?: string;
  region?: string;
  summary?: string;
  body?: string[];
  sources?: MythSource[];
  timeline?: MythTimelinePoint[];
  mythTradition?: string;
  mythAnalysis?: string;
  evidenceLabels?: string[];
  chapters?: LocalizedChapterTranslation[];
}

export interface LocalizedCivilizationTranslation {
  name?: string;
  era?: string;
  region?: string;
  cities?: string[];
  economy?: string;
  society?: string;
  religion?: string;
  prophet?: string;
  quranRefs?: string[];
  archaeology?: string[];
  historianNote?: string;
  traditionView?: string;
  archaeologyView?: string;
  legacy?: string;
  chapters?: CivilizationChapter[];
}

export interface LocalizedContentBundle {
  myths: Record<string, LocalizedMythTranslation>;
  civilizations: Record<string, LocalizedCivilizationTranslation>;
  stories: Record<string, DeepStory>;
}

const CONTENT_BY_LANG: Record<AppLang, LocalizedContentBundle> = {
  ar: arContent as unknown as LocalizedContentBundle,
  en: enContent as unknown as LocalizedContentBundle,
  id: idContent as unknown as LocalizedContentBundle,
  th: thContent as unknown as LocalizedContentBundle,
};

import { resolveCanonicalId } from '../data/types';

const STORY_ID_ALIASES: Record<string, string> = {
  'al-ghul': 'myth-ghul',
  ghul: 'myth-ghul',
  'al-anqa': 'myth-anqa',
  anqa: 'myth-anqa',
  'iram-dhat-al-imad': 'myth-irm',
  irm: 'myth-irm',
  'al-si-la': 'myth-saqlaba',
  saqlaba: 'myth-saqlaba',
  'al-hama': 'myth-hama',
  hama: 'myth-hama',
  'wadi-abqar': 'myth-wad_abqar',
  wad_abqar: 'myth-wad_abqar',
  'al-sulayk': 'myth-al-sulayk',
  sulayk: 'myth-al-sulayk',
  'jadhima-al-abrash': 'myth-jadhima',
  jadhima: 'myth-jadhima',
  'al-shiqq': 'myth-shiqq-satih',
  'kahana-arrafa': 'myth-shiqq-satih',
  nasnas: 'myth-nasanis',
  nasanis: 'myth-nasanis',
  'dhul-qarnayn': 'lf-dhul-qarnayn',
  juha: 'myth-juha',
};

const TAG_MAP: Record<string, Record<AppLang, string>> = {
  'رعب': { ar: 'رعب', en: 'Horror', id: 'Horor', th: 'สยองขวัญ' },
  'تاريخ': { ar: 'تاريخ', en: 'History', id: 'Sejarah', th: 'ประวัติศาสตร์' },
  'خرافي': { ar: 'خرافي', en: 'Mythical', id: 'Mitologis', th: 'ตำนาน' },
  sacred_forest: { ar: 'الغابة والحصاد', en: 'Sacred Nature', id: 'Alam & Kesuburan', th: 'ป่าศักดิ์สิทธิ์และผืนดิน' },
  hero_quest: { ar: 'رحلة البطل', en: 'Hero’s Quest', id: 'Perjalanan Pahlawan', th: 'การเดินทางของวีรบุรุษ' },
  sky_water: { ar: 'السماء والماء', en: 'Sky & Water', id: 'Langit & Air', th: 'ฟากฟ้าและสายน้ำ' },
  cosmos_order: { ar: 'نظام الكون', en: 'Cosmic Order', id: 'Tatanan Kosmos', th: 'ระเบียบแห่งจักรวาล' },
  sacred_light: { ar: 'النور والبروج', en: 'Celestial Light', id: 'Cahaya Langit', th: 'แสงแห่งดวงดาว' },
  wisdom_wit: { ar: 'الحكمة والطرافة', en: 'Wisdom & Wit', id: 'Hikmah & Kecerdikan', th: 'ปัญญาและคติสอนใจ' },
  night_journey: { ar: 'مسرى الليل', en: 'Night Journey', id: 'Pengembaraan Malam', th: 'การเดินทางยามราตรี' },
  voyage: { ar: 'رحلة بحرية', en: 'Voyage', id: 'Pelayaran', th: 'การเดินเรือ' },
  sea: { ar: 'البحر', en: 'Sea', id: 'Lautan', th: 'ท้องทะเล' },
  adventure: { ar: 'مغامرة', en: 'Adventure', id: 'Petualangan', th: 'การผจญภัย' },
  monsters: { ar: 'وحوش وعجائب', en: 'Monsters', id: 'Monster & Keajaiban', th: 'อสุรกายและความอัศจรรย์' },
};

const ERA_MAP: Record<string, Record<AppLang, string>> = {
  'جاهلية': { ar: 'جاهلية', en: 'Pre-Islamic Era', id: 'Era Pra-Islam', th: 'ยุคก่อนอิสลาม' },
  'الجاهلية': { ar: 'الجاهلية', en: 'Pre-Islamic Era', id: 'Era Pra-Islam', th: 'ยุคก่อนอิสลาม' },
  'صدر الإسلام': { ar: 'صدر الإسلام', en: 'Early Islam', id: 'Awal Islam', th: 'ยุคต้นอิสลาม' },
  'العصر العباسي': { ar: 'العصر العباسي', en: 'Abbasid Era', id: 'Era Abbasiyah', th: 'ยุคอับบาซียะฮ์' },
};

const EVIDENCE_LABEL_MAP: Record<string, Record<AppLang, string>> = {
  'نص قرآني': { ar: 'نص قرآني', en: 'Quranic Text', id: 'Teks Al-Quran', th: 'โองการอัลกุรอาน' },
  'نص ديني': { ar: 'نص ديني', en: 'Scriptural Text', id: 'Teks Keagamaan', th: 'คัมภีร์ศาสนา' },
  'أقوال المفسرين': { ar: 'أقوال المفسرين', en: 'Classical Exegesis', id: 'Tafsir Klasik', th: 'อรรถาธิบายนักตัฟซีร' },
  'إعادة تخيل أدبي': { ar: 'إعادة تخيل أدبي', en: 'Literary Reimagining', id: 'Rekonstruksi Sastra', th: 'จินตนาการเชิงวรรณกรรม' },
  'خيال أدبي': { ar: 'خيال أدبي', en: 'Literary Fiction', id: 'Fiksi Sastra', th: 'วรรณกรรมจินตนาการ' },
  'موثق تاريخياً': { ar: 'موثق تاريخياً', en: 'Historically Documented', id: 'Terdokumentasi Secara Sejarah', th: 'มีหลักฐานทางประวัติศาสตร์' },
  'من عجائب روايته': { ar: 'من عجائب روايته', en: 'Marvels of His Account', id: 'Keajaiban Kisahnya', th: 'สิ่งอัศจรรย์ในบันทึก' },
  'نص حرفي': { ar: 'نص حرفي', en: 'Verbatim Text', id: 'Teks Harfiah', th: 'ตัวบทต้นฉบับ' },
  'بأسلوب المصدر': { ar: 'بأسلوب المصدر', en: 'Classical Tone', id: 'Gaya Sumber Klasik', th: 'ตามสำนวนคัมภีร์เก่า' },
  'نص قرآني + أقوال المفسرين': {
    ar: 'نص قرآني + أقوال المفسرين',
    en: 'Quranic Text + Classical Exegesis',
    id: 'Teks Al-Quran + Tafsir Klasik',
    th: 'โองการอัลกุรอาน + อรรถาธิบายนักตัฟซีร',
  },
  'أقوال المفسرين + تحليل تاريخي': {
    ar: 'أقوال المفسرين + تحليل تاريخي',
    en: 'Classical Exegesis + Historical Analysis',
    id: 'Tafsir Klasik + Analisis Sejarah',
    th: 'อรรถาธิบายนักตัฟซีร + การวิเคราะห์ทางประวัติศาสตร์',
  },
  'تراث شعبي': {
    ar: 'تراث شعبي',
    en: 'Folk Heritage',
    id: 'Warisan Rakyat',
    th: 'มุขปาฐะและคติชน',
  },
  'نص قرآني + حديث + أقوال المفسرين': {
    ar: 'نص قرآني + حديث + أقوال المفسرين',
    en: 'Quranic Text + Hadith + Classical Exegesis',
    id: 'Teks Al-Quran + Hadis + Tafsir Klasik',
    th: 'โองการอัลกุรอาน + ฮะดีษ + อรรถาธิบาย',
  },
  'نصوص ومقتطفات': {
    ar: 'نصوص ومقتطفات',
    en: 'Primary Texts & Excerpts',
    id: 'Teks & Kutipan Primer',
    th: 'ตัวบทและข้อความคัดสรร',
  },
  'أدوات إبداعية': {
    ar: 'أدوات إبداعية',
    en: 'Creative Tools',
    id: 'Perangkat Kreatif',
    th: 'เครื่องมือสร้างสรรค์',
  },
};

const nonEmptyStr = (candidate: unknown, fallback: string, onMissing?: () => void): string => {
  if (typeof candidate === 'string' && candidate.trim().length > 0) {
    return candidate;
  }
  onMissing?.();
  return fallback;
};

const mergeStringArray = (
  candidate: string[] | undefined,
  fallback: string[] | undefined,
  onMissing?: () => void
): string[] => {
  const base = Array.isArray(fallback) ? fallback : [];
  const cleaned = Array.isArray(candidate)
    ? candidate.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    : [];
  if (cleaned.length > 0) {
    return cleaned;
  }
  if (base.length > 0) onMissing?.();
  return base;
};

export function localizeTag(tag: string, lang: AppLang): string {
  return TAG_MAP[tag]?.[lang] ?? tag;
}

export function localizeEra(era: string, lang: AppLang): string {
  return ERA_MAP[era]?.[lang] ?? era;
}

export function localizeEvidenceLabel(label: string, lang: AppLang): string {
  return EVIDENCE_LABEL_MAP[label]?.[lang] ?? label;
}

export function isDocumentedEvidenceLabel(label: string): boolean {
  return (
    label.includes('موثق تاريخياً') ||
    label.includes('نص قرآني') ||
    label.includes('نص ديني') ||
    label.includes('حديث') ||
    label.includes('نصوص ومقتطفات') ||
    label === EVIDENCE_LABEL_MAP['موثق تاريخياً'].en ||
    label === EVIDENCE_LABEL_MAP['موثق تاريخياً'].id ||
    label === EVIDENCE_LABEL_MAP['موثق تاريخياً'].th ||
    label === EVIDENCE_LABEL_MAP['نص قرآني'].en ||
    label === EVIDENCE_LABEL_MAP['نص قرآني'].id ||
    label === EVIDENCE_LABEL_MAP['نص قرآني'].th ||
    label === EVIDENCE_LABEL_MAP['نص ديني'].en ||
    label === EVIDENCE_LABEL_MAP['نص ديني'].id ||
    label === EVIDENCE_LABEL_MAP['نص ديني'].th
  );
}

export type LocalizedMythEntry = MythEntry & { hasMissingTranslation?: boolean };
export type LocalizedLongFormEntry = LongFormEntryData & { hasMissingTranslation?: boolean };
export type LocalizedCivilization = Civilization & { hasMissingTranslation?: boolean };
export type LocalizedDeepStory = DeepStory & { hasMissingTranslation?: boolean };

export function getLocalizedEntry(entry: MythEntry, lang: AppLang): LocalizedMythEntry {
  if (!entry) return entry;

  const pdItem = PUBLIC_DOMAIN_STORIES.find((item) => item.id === entry.id);
  if (pdItem) {
    const typeLabels: Record<string, Record<AppLang, string>> = {
      story: { ar: 'قصة', en: 'Story', id: 'Kisah', th: 'นิทาน' },
      myth: { ar: 'أسطورة', en: 'Myth', id: 'Mitologi', th: 'ตำนาน' },
      cosmology: { ar: 'كوسمولوجيا', en: 'Cosmology', id: 'Kosmologi', th: 'จักรวาลวิทยา' },
      folklore: { ar: 'فلكلور', en: 'Folklore', id: 'Cerita Rakyat', th: 'คติชน' },
    };
    const localizedType = typeLabels[pdItem.type]?.[lang] ?? entry.typeLabel;
    return {
      ...entry,
      name: pdItem.title[lang] || entry.name,
      typeLabel: localizedType,
      entryType: localizedType,
      region: pdItem.region.label[lang] || entry.region,
      summary: pdItem.summary[lang] || entry.summary,
      body: pdItem.text[lang]?.length ? pdItem.text[lang] : entry.body,
      sources: [
        {
          title: pdItem.source.title[lang] || pdItem.source.title.ar,
          author: pdItem.source.author[lang] || pdItem.source.author.ar,
          year: pdItem.source.year || '',
        },
      ],
      hasMissingTranslation: false,
    };
  }

  if (entry.id === 'sinbad') {
    const titles: Record<AppLang, string> = {
      ar: 'السندباد البحري',
      en: 'Sinbad the Sailor',
      id: 'Sindbad si Pelaut',
      th: 'สินแบดนักเดินเรือ',
    };
    const regions: Record<AppLang, string> = {
      ar: 'البصرة وبغداد — الخليج العربي',
      en: 'Basra & Baghdad',
      id: 'Basra & Baghdad',
      th: 'บัสราและแบกแดด',
    };
    const summaries: Record<AppLang, string> = {
      ar: 'السندباد الحمّال يلتقي السندباد البحري في بغداد، وتبدأ الرحلة الأولى من البصرة نحو الجزيرة التي كانت حوتاً ومملكة مِهرجان.',
      en: 'Sinbad the Porter meets Sinbad the Sailor in Baghdad, opening the first voyage from Basra to the whale-island and the Kingdom of Mihrajan.',
      id: 'Sindbad si Pengangkut bertemu Sindbad si Pelaut di Baghdad, membuka pelayaran pertama dari Basra menuju pulau paus dan Kerajaan Mihrajan.',
      th: 'สินแบดคนหาบของพบสินแบดนักเดินเรือในแบกแดด เปิดฉากการเดินทางแรกจากบัสราสู่เกาะปลาวาฬและอาณาจักรมิหราจัน',
    };
    const storyTypeLabels: Record<AppLang, string> = {
      ar: 'قصة',
      en: 'Story',
      id: 'Kisah',
      th: 'นิทาน',
    };
    const sourceTitles: Record<AppLang, string> = {
      ar: 'ألف ليلة وليلة — حكايات السندباد البحري',
      en: 'One Thousand and One Nights — Voyages of Sinbad',
      id: 'Seribu Satu Malam — Pelayaran Sindbad',
      th: 'อาหรับราตรี — การเดินทางของสินแบด',
    };
    const sourceAuthors: Record<AppLang, string> = {
      ar: 'التراث العربي الكلاسيكي',
      en: 'Classical Arabic Heritage',
      id: 'Warisan Arab Klasik',
      th: 'มรดกวรรณกรรมอาหรับคลาสสิก',
    };
    return {
      ...entry,
      name: titles[lang] || entry.name,
      typeLabel: storyTypeLabels[lang] || entry.typeLabel,
      entryType: storyTypeLabels[lang] || entry.typeLabel,
      region: regions[lang] || entry.region,
      summary: summaries[lang] || entry.summary,
      timeline: (entry.timeline ?? []).map((pt, idx) => ({
        ...pt,
        note: idx === 0 ? (summaries[lang] || pt.note) : pt.note,
      })),
      sources: [
        {
          title: sourceTitles[lang] || sourceTitles.ar,
          author: sourceAuthors[lang] || sourceAuthors.ar,
          year: '9th–10th CE',
        },
      ],
      hasMissingTranslation: false,
    };
  }

  if (entry.id === 'antarah') {
    const titles: Record<AppLang, string> = {
      ar: 'عنترة بن شدّاد',
      en: 'Antarah ibn Shaddad',
      id: 'Antarah bin Syaddad',
      th: 'อันทาราห์ อิบน์ ชัดดาด',
    };
    const regions: Record<AppLang, string> = {
      ar: 'ديار بني عبس — نجد',
      en: 'Lands of Banu Abs (Najd)',
      id: 'Tanah Bani Abs (Najd)',
      th: 'ดินแดนบนูอับส์ (นัจญด์)',
    };
    const summaries: Record<AppLang, string> = {
      ar: 'سيرة الفارس والشاعر عنترة بن شدّاد العبسي: من العبودية ورعي الإبل في ديار بني عبس إلى الحرية والمجد وحب عبلة.',
      en: 'The heroic saga of Antarah ibn Shaddad al-Absi: from bondage and tending camels in Banu Abs to freedom, chivalry, and Abla.',
      id: 'Kisah kepahlawanan Antarah bin Syaddad al-Absi: dari perbudakan di tanah Bani Abs menuju kemerdekaan, kehormatan, dan Abla.',
      th: 'มหากาพย์วีรบุรุษแห่งอันทาราห์ อิบน์ ชัดดาด: จากทาสผู้เลี้ยงอูฐสู่เสรีภาพ เกียรติยศ และความรักต่ออับลา',
    };
    const typeLabels: Record<AppLang, string> = {
      ar: 'سيرة بطولية',
      en: 'Heroic Biography',
      id: 'Biografi Kepahlawanan',
      th: 'ชีวประวัติวีรบุรุษ',
    };
    const sourceTitles: Record<AppLang, string> = {
      ar: 'سيرة عنترة بن شدّاد وديوانه',
      en: 'Sirat Antarah & Diwan',
      id: 'Sirat Antarah & Diwan',
      th: 'ซีเราะฮ์อันทาราห์และดีวาน',
    };
    const sourceAuthors: Record<AppLang, string> = {
      ar: 'شعر موثّق وسيرة شعبية',
      en: 'Classical Arabic Heritage',
      id: 'Warisan Arab Klasik',
      th: 'มรดกวรรณกรรมอาหรับคลาสสิก',
    };
    return {
      ...entry,
      name: titles[lang] || entry.name,
      typeLabel: typeLabels[lang] || entry.typeLabel,
      entryType: typeLabels[lang] || entry.entryType,
      region: regions[lang] || entry.region,
      summary: summaries[lang] || entry.summary,
      timeline: (entry.timeline ?? []).map((pt, idx) => ({
        ...pt,
        note: idx === 0 ? (summaries[lang] || pt.note) : pt.note,
      })),
      sources: [
        {
          title: sourceTitles[lang] || sourceTitles.ar,
          author: sourceAuthors[lang] || sourceAuthors.ar,
          year: '6th CE',
        },
      ],
      hasMissingTranslation: false,
    };
  }

  if (lang === 'ar') return entry;

  const canonicalId = resolveCanonicalId(entry.id);
  const bundle = CONTENT_BY_LANG[lang] ?? CONTENT_BY_LANG.en;
  const tr = bundle.myths?.[entry.id] ?? bundle.myths?.[canonicalId];

  if (!tr) {
    return {
      ...entry,
      hasMissingTranslation: true,
    };
  }

  let missing = false;
  const markMissing = () => {
    missing = true;
  };

  const rawSources = Array.isArray(entry.sources) ? entry.sources : [];
  const mergedSources: MythSource[] =
    Array.isArray(tr.sources) && tr.sources.length > 0
      ? tr.sources.map((trSrc, idx) => {
          const fbSrc = rawSources[idx] ?? { title: '', author: '', year: '' };
          return {
            title: nonEmptyStr(trSrc?.title, fbSrc?.title ?? '', markMissing),
            author: nonEmptyStr(trSrc?.author, fbSrc?.author ?? '', markMissing),
            year: nonEmptyStr(trSrc?.year, fbSrc?.year ?? '', markMissing),
          };
        })
      : rawSources.map((src) => {
          if (rawSources.length > 0) markMissing();
          return {
            title: src?.title ?? '',
            author: src?.author ?? '',
            year: src?.year ?? '',
          };
        });

  const rawTimeline = Array.isArray(entry.timeline) ? entry.timeline : [];
  const mergedTimeline: MythTimelinePoint[] =
    Array.isArray(tr.timeline) && tr.timeline.length > 0
      ? tr.timeline.map((trPt, idx) => {
          const fbPt = rawTimeline[idx] ?? { era: '', note: '' };
          return {
            era: nonEmptyStr(trPt?.era, localizeEra(fbPt?.era ?? '', lang)),
            note: nonEmptyStr(trPt?.note, fbPt?.note ?? '', markMissing),
          };
        })
      : rawTimeline.map((pt) => {
          if (rawTimeline.length > 0) markMissing();
          return {
            era: localizeEra(pt?.era ?? '', lang),
            note: pt?.note ?? '',
          };
        });

  const mergedChapters: MythChapter[] | undefined = Array.isArray(entry.chapters)
    ? entry.chapters.map((ch, idx) => {
        const trCh =
          (ch?.id ? tr.chapters?.find((c) => c?.id === ch.id) : undefined) ??
          tr.chapters?.[idx];
        return {
          ...ch,
          title: nonEmptyStr(trCh?.title, ch?.title ?? '', markMissing),
          evidenceLabel: nonEmptyStr(
            trCh?.evidenceLabel,
            localizeEvidenceLabel(ch?.evidenceLabel ?? '', lang)
          ),
          paragraphs: mergeStringArray(trCh?.paragraphs, ch?.paragraphs, markMissing),
        };
      })
    : undefined;

  return {
    ...entry,
    name: nonEmptyStr(tr.name, entry.name, markMissing),
    typeLabel: nonEmptyStr(tr.typeLabel, entry.typeLabel, markMissing),
    entryType: entry.entryType
      ? nonEmptyStr(tr.entryType ?? tr.typeLabel, entry.entryType, markMissing)
      : undefined,
    region: nonEmptyStr(tr.region, entry.region, markMissing),
    summary: nonEmptyStr(tr.summary, entry.summary, markMissing),
    body: mergeStringArray(tr.body, entry.body, markMissing),
    sources: mergedSources,
    timeline: mergedTimeline,
    mythTradition: entry.mythTradition
      ? nonEmptyStr(tr.mythTradition, entry.mythTradition, markMissing)
      : undefined,
    mythAnalysis: entry.mythAnalysis
      ? nonEmptyStr(tr.mythAnalysis, entry.mythAnalysis, markMissing)
      : undefined,
    evidenceLabels: entry.evidenceLabels
      ? (tr.evidenceLabels && tr.evidenceLabels.length > 0
          ? tr.evidenceLabels
          : entry.evidenceLabels.map((lbl) => localizeEvidenceLabel(lbl, lang)))
      : undefined,
    chapters: mergedChapters,
    hasMissingTranslation: missing,
  };
}

export function getLocalizedLongFormEntry(
  entry: LongFormEntryData,
  lang: AppLang
): LocalizedLongFormEntry {
  const localized = getLocalizedEntry(entry as unknown as MythEntry, lang);
  return {
    ...entry,
    name: localized.name,
    typeLabel: localized.typeLabel,
    entryType: localized.entryType || localized.typeLabel,
    region: localized.region,
    summary: localized.summary,
    body: localized.body,
    sources: localized.sources,
    timeline: localized.timeline,
    evidenceLabels: localized.evidenceLabels || entry.evidenceLabels,
    chapters: (localized.chapters || entry.chapters) as LongFormEntryData['chapters'],
    hasMissingTranslation: localized.hasMissingTranslation,
  };
}

export function getLocalizedCivilization(
  civ: Civilization,
  lang: AppLang
): LocalizedCivilization {
  if (!civ || lang === 'ar') return civ;

  const bundle = CONTENT_BY_LANG[lang] ?? CONTENT_BY_LANG.en;
  const tr = bundle.civilizations?.[civ.id];

  if (!tr) {
    return {
      ...civ,
      hasMissingTranslation: true,
    };
  }

  let missing = false;
  const markMissing = () => {
    missing = true;
  };

  const mergedChapters: CivilizationChapter[] = (Array.isArray(civ.chapters) ? civ.chapters : []).map((ch, idx) => {
    const trCh = tr.chapters?.[idx];
    return {
      title: nonEmptyStr(trCh?.title, ch?.title ?? '', markMissing),
      text: nonEmptyStr(trCh?.text, ch?.text ?? '', markMissing),
    };
  });

  return {
    ...civ,
    name: nonEmptyStr(tr.name, civ.name, markMissing),
    era: nonEmptyStr(tr.era, civ.era, markMissing),
    region: nonEmptyStr(tr.region, civ.region, markMissing),
    cities: mergeStringArray(tr.cities, civ.cities, markMissing),
    economy: nonEmptyStr(tr.economy, civ.economy, markMissing),
    society: nonEmptyStr(tr.society, civ.society, markMissing),
    religion: nonEmptyStr(tr.religion, civ.religion, markMissing),
    prophet: nonEmptyStr(tr.prophet, civ.prophet, markMissing),
    quranRefs: mergeStringArray(tr.quranRefs, civ.quranRefs, markMissing),
    archaeology: mergeStringArray(tr.archaeology, civ.archaeology, markMissing),
    historianNote: civ.historianNote
      ? nonEmptyStr(tr.historianNote, civ.historianNote, markMissing)
      : undefined,
    traditionView: civ.traditionView
      ? nonEmptyStr(tr.traditionView, civ.traditionView, markMissing)
      : undefined,
    archaeologyView: civ.archaeologyView
      ? nonEmptyStr(tr.archaeologyView, civ.archaeologyView, markMissing)
      : undefined,
    legacy: nonEmptyStr(tr.legacy, civ.legacy, markMissing),
    chapters: mergedChapters,
    hasMissingTranslation: missing,
  };
}

function resolveStoryKey(storiesMap: Record<string, DeepStory>, mythId: string): string | undefined {
  if (!mythId) return undefined;
  if (storiesMap[mythId]) return mythId;
  if (STORY_ID_ALIASES[mythId] && storiesMap[STORY_ID_ALIASES[mythId]]) {
    return STORY_ID_ALIASES[mythId];
  }
  const canonicalMyth = resolveCanonicalId(mythId);
  if (storiesMap[canonicalMyth]) return canonicalMyth;
  const withLf = mythId.startsWith('lf-') ? mythId : `lf-${mythId}`;
  if (storiesMap[withLf]) return withLf;
  return undefined;
}

export function getLocalizedDeepStory(
  baseStory: DeepStory | undefined,
  mythId: string,
  lang: AppLang
): LocalizedDeepStory | undefined {
  if (!baseStory) return undefined;
  if (lang === 'ar') return baseStory;

  const bundle = CONTENT_BY_LANG[lang] ?? CONTENT_BY_LANG.en;
  const storyKey = resolveStoryKey(bundle.stories ?? {}, mythId);
  const tr = storyKey ? bundle.stories?.[storyKey] : undefined;

  if (!tr) {
    return {
      ...baseStory,
      hasMissingTranslation: true,
    };
  }

  let missing = false;
  const markMissing = () => {
    missing = true;
  };

  const chapters: DeepChapter[] | undefined = baseStory.chapters
    ? baseStory.chapters.map((ch, idx) => ({
        ...ch,
        title: nonEmptyStr(tr.chapters?.[idx]?.title, ch.title, markMissing),
        text: nonEmptyStr(tr.chapters?.[idx]?.text, ch.text, markMissing),
        evidenceLabel: ch.evidenceLabel
          ? nonEmptyStr(tr.chapters?.[idx]?.evidenceLabel, localizeEvidenceLabel(ch.evidenceLabel, lang))
          : undefined,
      }))
    : undefined;

  const baseQuotes = Array.isArray(baseStory.quotes) ? baseStory.quotes : undefined;
  const quotes: DeepQuote[] | undefined = baseQuotes
    ? Array.isArray(tr.quotes) && tr.quotes.length > 0
      ? tr.quotes.map((trQ, idx) => {
          const fbQ = baseQuotes[idx] ?? baseQuotes[0];
          return {
            text: nonEmptyStr(trQ?.text, fbQ?.text ?? '', markMissing),
            source: nonEmptyStr(trQ?.source, fbQ?.source ?? '', markMissing),
            type: nonEmptyStr(trQ?.type, localizeEvidenceLabel(fbQ?.type ?? 'نص حرفي', lang)),
          };
        })
      : (() => {
          if (baseQuotes.length > 0) markMissing();
          return baseQuotes.map((q) => ({
            ...q,
            type: localizeEvidenceLabel(q.type, lang),
          }));
        })()
    : undefined;

  const scenes: DeepChapter[] | undefined = baseStory.scenes
    ? baseStory.scenes.map((sc, idx) => ({
        title: nonEmptyStr(tr.scenes?.[idx]?.title, sc.title, markMissing),
        text: nonEmptyStr(tr.scenes?.[idx]?.text, sc.text, markMissing),
      }))
    : undefined;

  return {
    ...baseStory,
    title: baseStory.title ? nonEmptyStr(tr.title, baseStory.title, markMissing) : undefined,
    summary: baseStory.summary ? nonEmptyStr(tr.summary, baseStory.summary, markMissing) : undefined,
    chapters,
    quotes,
    motifs: baseStory.motifs ? mergeStringArray(tr.motifs, baseStory.motifs, markMissing) : undefined,
    themes: baseStory.themes ? mergeStringArray(tr.themes, baseStory.themes, markMissing) : undefined,
    cast: baseStory.cast ? mergeStringArray(tr.cast, baseStory.cast, markMissing) : undefined,
    gameHooks: baseStory.gameHooks ? mergeStringArray(tr.gameHooks, baseStory.gameHooks, markMissing) : undefined,
    writingHooks: baseStory.writingHooks
      ? mergeStringArray(tr.writingHooks, baseStory.writingHooks, markMissing)
      : undefined,
    traits: baseStory.traits ? mergeStringArray(tr.traits, baseStory.traits, markMissing) : undefined,
    storyHooks: baseStory.storyHooks ? mergeStringArray(tr.storyHooks, baseStory.storyHooks, markMissing) : undefined,
    gameRoles: baseStory.gameRoles ? mergeStringArray(tr.gameRoles, baseStory.gameRoles, markMissing) : undefined,
    scenes,
    decision: baseStory.decision ? nonEmptyStr(tr.decision, baseStory.decision, markMissing) : undefined,
    hasMissingTranslation: missing,
  };
}
