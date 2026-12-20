import type { AppLang } from '../i18n';
import type { MythChapter, MythContentBlock, MythEntry, MythSource, MythTimelinePoint } from '../data/types';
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
  period?: string;
  region?: string;
  summary?: string;
  body?: string[];
  blocks?: MythContentBlock[];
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
  'lost-city': { ar: 'مدينة مفقودة', en: 'Lost City', id: 'Kota Hilang', th: 'นครที่สาบสูญ' },
  desert: { ar: 'الصحراء', en: 'Desert', id: 'Gurun', th: 'ทะเลทราย' },
  jinn: { ar: 'الجن والعفاريت', en: 'Jinn & Spirits', id: 'Jin & Roh', th: 'ญินและวิญญาณ' },
  treasure: { ar: 'الكنوز', en: 'Treasure', id: 'Harta Karun', th: 'ขุมทรัพย์' },
  warning: { ar: 'عبرة وموعظة', en: 'Warning & Reflection', id: 'Peringatan & Hikmah', th: 'คติเตือนใจ' },
  ghoul: { ar: 'الغول والغولة', en: 'Ghoul & Ghoula', id: 'Ghul & Ghoula', th: 'ฆูลและกูลาห์' },
  cistern: { ar: 'الماجل والبئر', en: 'Cistern & Well', id: 'Waduk & Sumur', th: 'บ่อเก็บน้ำโบราณ' },
  riddles: { ar: 'الألغاز والذكاء', en: 'Riddles', id: 'Teka-Teki', th: 'ปริศนาคำทาย' },
  drought: { ar: 'سنة الجفاف', en: 'Drought', id: 'Kemarau', th: 'ภัยแล้ง' },
  courage: { ar: 'الشجاعة', en: 'Courage', id: 'Keberanian', th: 'ความกล้าหาญ' },
  dam: { ar: 'السدّ والعمارة', en: 'Dam & Engineering', id: 'Bendungan', th: 'เขื่อนและชลประทาน' },
  flood: { ar: 'الطوفان والسيل', en: 'Flood', id: 'Banjir Besar', th: 'มหาอุทกภัย' },
  gratitude: { ar: 'الشكر والنعمة', en: 'Gratitude', id: 'Syukur & Nikmat', th: 'ความกตัญญูและคุณค่า' },
  migration: { ar: 'الهجرة والتفرّق', en: 'Migration', id: 'Migrasi & Diaspora', th: 'การอพยพพลัดถิ่น' },
  loyalty: { ar: 'الوفاء', en: 'Loyalty', id: 'Kesetiaan', th: 'ความซื่อสัตย์' },
  trust: { ar: 'الأمانة', en: 'Trust', id: 'Amanah', th: 'การรักษาสัญญา' },
  honor: { ar: 'المروءة والشرف', en: 'Honor', id: 'Kehormatan', th: 'เกียรติยศ' },
  siege: { ar: 'الحصار', en: 'Siege', id: 'Pengepungan', th: 'การปิดล้อม' },
  'pre-islamic': { ar: 'الجاهلية', en: 'Pre-Islamic Arabia', id: 'Arab Pra-Islam', th: 'ยุคก่อนอิสลาม' },
};

const ERA_MAP: Record<string, Record<AppLang, string>> = {
  'جاهلية': { ar: 'جاهلية', en: 'Pre-Islamic Era', id: 'Era Pra-Islam', th: 'ยุคก่อนอิสลาม' },
  'الجاهلية': { ar: 'الجاهلية', en: 'Pre-Islamic Era', id: 'Era Pra-Islam', th: 'ยุคก่อนอิสลาม' },
  'صدر الإسلام': { ar: 'صدر الإسلام', en: 'Early Islam', id: 'Awal Islam', th: 'ยุคต้นอิสลาม' },
  'العصر العباسي': { ar: 'العصر العباسي', en: 'Abbasid Era', id: 'Era Abbasiyah', th: 'ยุคอับบาซียะฮ์' },
  'عصر التدوين': { ar: 'عصر التدوين', en: 'Classical Compilation Era', id: 'Era Kodifikasi Klasik', th: 'ยุคบันทึกวรรณกรรมคลาสสิก' },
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
  'سيرة نبوية': {
    ar: 'سيرة نبوية',
    en: 'Prophetic Biography (Sirah)',
    id: 'Sirah Nabawiyah',
    th: 'ซีเราะฮ์ (ชีวประวัติท่านศาสดา)',
  },
  'أثر تاريخي': {
    ar: 'أثر تاريخي',
    en: 'Historical Chronicle',
    id: 'Catatan Sejarah',
    th: 'บันทึกประวัติศาสตร์',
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
      id: 'Sinbad si Pelaut',
      th: 'ซินแบดนักเดินเรือ',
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
      id: 'Sinbad si Pengangkut bertemu Sinbad si Pelaut di Baghdad, membuka pelayaran pertama dari Basra menuju pulau paus dan Kerajaan Mihrajan.',
      th: 'ซินแบดคนหาบของพบซินแบดนักเดินเรือในแบกแดด เปิดฉากการเดินทางแรกจากบัสราสู่เกาะปลาวาฬและอาณาจักรมิหราจัน',
    };
    const storyTypeLabels: Record<AppLang, string> = {
      ar: 'قصة',
      en: 'Story',
      id: 'Kisah',
      th: 'นิทาน',
    };
    if (lang === 'ar') {
      return {
        ...entry,
        name: titles.ar,
        typeLabel: storyTypeLabels.ar,
        entryType: storyTypeLabels.ar,
        region: regions.ar,
        summary: summaries.ar,
        hasMissingTranslation: false,
      };
    }
    const bundle = CONTENT_BY_LANG[lang] ?? CONTENT_BY_LANG.en;
    const legacyLf = bundle.myths?.['lf-sinbad'];
    const localizedSources: MythSource[] =
      Array.isArray(legacyLf?.sources) && legacyLf.sources.length > 0
        ? legacyLf.sources
        : entry.sources;
    const localizedTimeline: MythTimelinePoint[] =
      Array.isArray(legacyLf?.timeline) && legacyLf.timeline.length > 0
        ? legacyLf.timeline
        : entry.timeline;
    return {
      ...entry,
      name: titles[lang] || entry.name,
      typeLabel: storyTypeLabels[lang] || entry.typeLabel,
      entryType: storyTypeLabels[lang] || entry.typeLabel,
      region: regions[lang] || entry.region,
      summary: summaries[lang] || entry.summary,
      timeline: localizedTimeline,
      sources: localizedSources,
      hasMissingTranslation: false,
    };
  }

  if (entry.id === 'antarah') {
    const titles: Record<AppLang, string> = {
      ar: 'عنترة بن شدّاد',
      en: 'Antarah ibn Shaddad',
      id: 'Antarah bin Syaddad',
      th: 'อันตะเราะฮ์ อิบน์ ชัดดาด',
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
      th: 'มหากาพย์วีรบุรุษแห่งอันตะเราะฮ์ อิบน์ ชัดดาด: จากทาสผู้เลี้ยงอูฐสู่เสรีภาพ เกียรติยศ และความรักต่ออับลา',
    };
    const typeLabels: Record<AppLang, string> = {
      ar: 'سيرة بطولية',
      en: 'Heroic Biography',
      id: 'Biografi Kepahlawanan',
      th: 'ชีวประวัติวีรบุรุษ',
    };
    if (lang === 'ar') {
      return {
        ...entry,
        name: titles.ar,
        typeLabel: typeLabels.ar,
        entryType: typeLabels.ar,
        region: regions.ar,
        summary: summaries.ar,
        hasMissingTranslation: false,
      };
    }
    const bundle = CONTENT_BY_LANG[lang] ?? CONTENT_BY_LANG.en;
    const legacyAntarah = bundle.myths?.['myth-antarah'];
    const localizedSources: MythSource[] =
      Array.isArray(legacyAntarah?.sources) && legacyAntarah.sources.length > 0
        ? legacyAntarah.sources
        : entry.sources;
    const localizedTimeline: MythTimelinePoint[] =
      Array.isArray(legacyAntarah?.timeline) && legacyAntarah.timeline.length > 0
        ? legacyAntarah.timeline
        : entry.timeline;
    return {
      ...entry,
      name: titles[lang] || entry.name,
      typeLabel: typeLabels[lang] || entry.typeLabel,
      entryType: typeLabels[lang] || entry.entryType,
      region: regions[lang] || entry.region,
      summary: summaries[lang] || entry.summary,
      timeline: localizedTimeline,
      sources: localizedSources,
      hasMissingTranslation: false,
    };
  }

  if (entry.id === 'city-of-brass') {
    const titles: Record<AppLang, string> = {
      ar: 'مدينة النحاس',
      en: 'The City of Brass',
      id: 'Kota Tembaga',
      th: 'เมืองทองเหลือง',
    };
    const regions: Record<AppLang, string> = {
      ar: 'موقع أسطوري تقريبي',
      en: 'Approximate Legendary Location',
      id: 'Lokasi Legendaris Perkiraan',
      th: 'ตำแหน่งในตำนานโดยประมาณ',
    };
    const summaries: Record<AppLang, string> = {
      ar: 'رحلة موسى بن نصير والشيخ عبد الصمد من القيروان عبر الصحراء الكبرى: من الفارس الحجري والجنّي المحبوس في العمود الأسود إلى أسوار مدينة النحاس الصامتة ولوح الملكة تدمر.',
      en: 'Musa ibn Nusayr and Sheikh Abd al-Samad journey from Qayrawan across the Sahara—past the Stone Horseman and the Jinni in the black pillar to the silent walls of brass and Queen Tadmur’s tablet.',
      id: 'Ekspedisi Musa bin Nusayr dan Syekh Abdus Samad dari Qairawan melintasi gurun—melewati Penunggang Kuda Batu dan Jin di tiang hitam menuju Kota Tembaga dan prasasti Ratu Tadmur.',
      th: 'การเดินทางของมูซา อิบน์ นุศ็อยร์ และชัยค์ อับดุลซอมาดจากกอยร็อวานข้ามทะเลทราย—ผ่านอัศวินหินและญินในเสาดำสู่กำแพงทองเหลืองอันเงียบงันและแผ่นจารึกของราชินีทัดมูร์',
    };
    const typeLabels: Record<AppLang, string> = {
      ar: 'فلكلور',
      en: 'Folklore',
      id: 'Cerita Rakyat',
      th: 'คติชน',
    };
    const localizedSourcesByLang: Record<AppLang, MythSource[]> = {
      ar: entry.sources,
      en: [
        {
          title: 'حكاية من ألف ليلة وليلة (إعادة صياغة أصلية) — Tale from One Thousand and One Nights',
          author: 'Classical Arabic Folklore',
          year: '9th–10th CE',
        },
      ],
      id: [
        {
          title: 'حكاية من ألف ليلة وليلة (إعادة صياغة أصلية) — Kisah dari Seribu Satu Malam',
          author: 'Cerita Rakyat Arab Klasik',
          year: 'Abad ke-9–10 M',
        },
      ],
      th: [
        {
          title: 'حكاية من ألف ليلة وليلة (إعادة صياغة أصلية) — นิทานจากพันหนึ่งราตรี',
          author: 'คติชนอาหรับคลาสสิก',
          year: 'คริสต์ศตวรรษที่ 9–10',
        },
      ],
    };
    const localizedTimelineByLang: Record<AppLang, MythTimelinePoint[]> = {
      ar: entry.timeline,
      en: [
        {
          era: 'صدر الإسلام',
          note: 'Literary setting: Governor Musa ibn Nusayr and Sheikh Abd al-Samad depart from Qayrawan toward the western Sahara.',
        },
        {
          era: 'العصر العباسي',
          note: 'Recorded in One Thousand and One Nights as a reflective desert parable on vanity and mortality.',
        },
      ],
      id: [
        {
          era: 'صدر الإسلام',
          note: 'Latar kisah: Musa bin Nusayr dan Syekh Abdus Samad bertolak dari Qairawan menuju gurun barat.',
        },
        {
          era: 'العصر العباسي',
          note: 'Dibukukan dalam Seribu Satu Malam sebagai hikayat perenungan tentang kefanaan dunia.',
        },
      ],
      th: [
        {
          era: 'صدر الإسلام',
          note: 'ฉากหลังในเรื่องเล่า: มูซา อิบน์ นุศ็อยร์ และชัยค์ อับดุลซอมาดออกเดินทางจากเมืองกอยร็อวานสู่ทะเลทรายตะวันตก',
        },
        {
          era: 'العصر العباسي',
          note: 'บันทึกไว้ในนิทานพันหนึ่งราตรีในฐานะอุทาหรณ์ว่าด้วยความไม่จีรังของอำนาจและทรัพย์สมบัติ',
        },
      ],
    };
    return {
      ...entry,
      name: titles[lang] || entry.name,
      typeLabel: typeLabels[lang] || entry.typeLabel,
      entryType: typeLabels[lang] || entry.entryType,
      region: regions[lang] || entry.region,
      summary: summaries[lang] || entry.summary,
      timeline: localizedTimelineByLang[lang] || entry.timeline,
      sources: localizedSourcesByLang[lang] || entry.sources,
      hasMissingTranslation: false,
    };
  }

  if (entry.id === 'zohra-and-the-ghoula') {
    const titles: Record<AppLang, string> = {
      ar: 'زهرة والغولة',
      en: 'Zohra and the Ghoula',
      id: 'Zohra dan Sang Ghoula',
      th: 'ซอห์ราและกูลาห์',
    };
    const regions: Record<AppLang, string> = {
      ar: 'قرية خيالية على الساحل التونسي',
      en: 'Fictional village on the Tunisian coast',
      id: 'Desa fiktif di pesisir Tunisia',
      th: 'หมู่บ้านสมมติบนชายฝั่งตูนิเซีย',
    };
    const summaries: Record<AppLang, string> = {
      ar: 'في قرية أمّ الزيتون زمن الجفاف، تنزل زهرة إلى الماجل القديم لاسترداد اسم أخيها سليم من الغولة، فتواجه ثلاثة ألغاز وتكتشف حكاية ضاوية.',
      en: 'In the olive-grove village of Umm al-Zaytun during a bitter drought, twelve-year-old Zohra descends into the old stone cistern to reclaim her little brother’s stolen name from the Ghoula through three riddles and quiet compassion.',
      id: 'Di desa pesisir Umm al-Zaitun saat kemarau panjang, Zohra menuruni waduk batu tua (Majel) demi merebut kembali nama adiknya dari Sang Ghoula melalui tiga teka-teki dan janji yang setia.',
      th: 'ในหมู่บ้านริมชายฝั่งอุมมุซซัยตูนยามแห้งแล้ง ซอห์ราไต่ลงสู่บ่อเก็บน้ำโบราณเพื่อทวงคืนชื่อของน้องชายจากกูลาห์ด้วยปริศนาสามข้อและความเห็นใจ',
    };
    const typeLabels: Record<AppLang, string> = {
      ar: 'فلكلور',
      en: 'Folklore',
      id: 'Cerita Rakyat',
      th: 'คติชน',
    };
    const localizedSourcesByLang: Record<AppLang, MythSource[]> = {
      ar: entry.sources,
      en: [
        {
          title: 'حكاية على روح الفلكلور المغاربي (صياغة أصلية) — Original Maghrebi Folklore Tale',
          author: 'Maghrebi Folklore Inspiration',
          year: 'Original Composition',
        },
      ],
      id: [
        {
          title: 'حكاية على روح الفلكلور المغاربي (صياغة أصلية) — Kisah Cerita Rakyat Maghribi',
          author: 'Inspirasi Cerita Rakyat Maghribi',
          year: 'Karya Asli',
        },
      ],
      th: [
        {
          title: 'حكاية على روح الفلكلور المغاربي (صياغة أصلية) — นิทานพื้นบ้านมัฆริบ',
          author: 'แรงบันดาลใจจากคติชนมัฆริบ',
          year: 'ประพันธ์ขึ้นใหม่',
        },
      ],
    };
    const localizedTimelineByLang: Record<AppLang, MythTimelinePoint[]> = {
      ar: entry.timeline,
      en: [
        {
          era: 'Maghrebi Folklore',
          note: 'Inspired by Tunisian and Maghrebi oral tales of the Ghoula, subterranean cisterns (Majel), and folk riddles.',
        },
      ],
      id: [
        {
          era: 'Cerita Rakyat Maghribi',
          note: 'Terinspirasi dari tradisi lisan Tunisia dan Maghribi tentang Ghoula, waduk batu Majel, dan teka-teki rakyat.',
        },
      ],
      th: [
        {
          era: 'คติชนมัฆริบ',
          note: 'ได้รับแรงบันดาลใจจากนิทานมุขปาฐะของตูนิเซียและมัฆริบว่าด้วยกูลาห์ บ่อเก็บน้ำมาเจล และปริศนาพื้นบ้าน',
        },
      ],
    };
    return {
      ...entry,
      name: titles[lang] || entry.name,
      typeLabel: typeLabels[lang] || entry.typeLabel,
      entryType: typeLabels[lang] || entry.entryType,
      region: regions[lang] || entry.region,
      summary: summaries[lang] || entry.summary,
      timeline: localizedTimelineByLang[lang] || entry.timeline,
      sources: localizedSourcesByLang[lang] || entry.sources,
      hasMissingTranslation: false,
    };
  }

  if (entry.id === 'saba-marib') {
    const titles: Record<AppLang, string> = {
      ar: 'سبأ ومأرب',
      en: 'Saba and the Marib Dam',
      id: 'Saba dan Bendungan Marib',
      th: 'สะบะอ์และเขื่อนมาริบ',
    };
    const regions: Record<AppLang, string> = {
      ar: 'مأرب (موقع حقيقي)',
      en: 'Marib (Real Historical Site)',
      id: 'Marib (Situs Bersejarah Asli)',
      th: 'มาริบ (สถานที่จริงทางประวัติศาสตร์)',
    };
    const summaries: Record<AppLang, string> = {
      ar: 'قصة مملكة سبأ وجنّتيها في مأرب، ونبوءة طريفة الكاهنة برؤية عمرو بن عامر للجرذ في السدّ، ثم سيل العرم وتفرّق القبائل أيدي سبأ.',
      en: 'The chronicle of Saba and its two lush gardens at Marib: Tarifa the Seeress’s warning, Amr ibn Amir spotting the rat in the dam wall, the Flood of al-Arim, and the dispersion of the tribes.',
      id: 'Kisah Kerajaan Saba dan dua kebun subur di Marib: mimpi Tarifah sang Peramal, Amr bin Amir melihat tikus bendungan, banjir Al-‘Arim, hingga berpencarnya suku-suku Saba.',
      th: 'เรื่องเล่าแห่งอาณาจักรสะบะอ์และสวนสองฝั่งที่มาริบ คำทำนายของตะรีฟะฮ์ อัมร์ บิน อามิรกับหนูแห่งเขื่อน อุทกภัยอัลอะริม และการกระจัดกระจายของชนเผ่า',
    };
    const typeLabels: Record<AppLang, string> = {
      ar: 'فلكلور',
      en: 'Folklore',
      id: 'Cerita Rakyat',
      th: 'คติชน',
    };
    const localizedSourcesByLang: Record<AppLang, MythSource[]> = {
      ar: entry.sources,
      en: [
        {
          title: 'Verses from Surah Saba (34:15–16) & traditional chronicles; the Marib Dam is a real archaeological site in Yemen',
          author: 'Noble Qur’an & Classical Arabic Chronicles',
          year: 'Historical Heritage',
        },
      ],
      id: [
        {
          title: 'Ayat Surah Saba’ (15–16) & riwayat kitab akhbar; Bendungan Marib adalah situs arkeologi nyata di Yaman',
          author: 'Al-Qur’an & Kitab Akhbar Klasik',
          year: 'Warisan Sejarah',
        },
      ],
      th: [
        {
          title: 'โองการซูเราะฮ์สะบะอ์ (15-16) และบันทึกทางประวัติศาสตร์ โดยเขื่อนมาริบเป็นโบราณสถานจริงในเยเมน',
          author: 'อัลกุรอานและบันทึกประวัติศาสตร์อาหรับ',
          year: 'มรดกทางประวัติศาสตร์',
        },
      ],
    };
    const localizedTimelineByLang: Record<AppLang, MythTimelinePoint[]> = {
      ar: entry.timeline,
      en: [
        {
          era: 'جاهلية',
          note: 'Rise of the Kingdom of Saba at Marib, Queen Bilqis’s era of counsel, and construction of the Great Dam between two mountains.',
        },
        {
          era: 'صدر الإسلام',
          note: 'Recalled in Surah Saba (34:15–16) as a lasting historical sign of gratitude, stewardship, and the dispersion after the Flood of al-Arim.',
        },
      ],
      id: [
        {
          era: 'جاهلية',
          note: 'Kejayaan Kerajaan Saba di Marib, kepemimpinan Ratu Bilqis, dan pembangunan Bendungan Marib di antara dua gunung.',
        },
        {
          era: 'صدر الإسلام',
          note: 'Diabadikan dalam Surah Saba’ (15–16) sebagai pelajaran tentang syukur, amanah, dan berpencarnya kaum setelah banjir Al-‘Arim.',
        },
      ],
      th: [
        {
          era: 'جاهلية',
          note: 'ยุคเรืองอำนาจของอาณาจักรสะบะอ์ที่มาริบ รัชสมัยราชินีบิลกีส และการสร้างเขื่อนยักษ์ระหว่างหุบเขา',
        },
        {
          era: 'صدر الإسلام',
          note: 'ถูกกล่าวถึงในซูเราะฮ์สะบะอ์ (15-16) เป็นอุทาหรณ์เรื่องความกตัญญูและมหาอุทกภัยอัลอะริม',
        },
      ],
    };
    return {
      ...entry,
      name: titles[lang] || entry.name,
      typeLabel: typeLabels[lang] || entry.typeLabel,
      entryType: typeLabels[lang] || entry.entryType,
      region: regions[lang] || entry.region,
      summary: summaries[lang] || entry.summary,
      timeline: localizedTimelineByLang[lang] || entry.timeline,
      sources: localizedSourcesByLang[lang] || entry.sources,
      hasMissingTranslation: false,
    };
  }

  if (entry.id === 'samawal') {
    const titles: Record<AppLang, string> = {
      ar: 'السموأل بن عادياء',
      en: "Samaw'al ibn Adiya",
      id: "Samau'al bin 'Adiya",
      th: 'สะมะวัล อิบน์ อะดียา',
    };
    const regions: Record<AppLang, string> = {
      ar: 'تيماء (موقع حقيقي)',
      en: 'Tayma (Real Historical Site)',
      id: 'Tayma (Situs Bersejarah Asli)',
      th: 'ไตมา (สถานที่จริงทางประวัติศาสตร์)',
    };
    const summaries: Record<AppLang, string> = {
      ar: 'قصة السموأل بن عاديا في حصن الأبلق بتيماء وحفظه لأمانة دروع امرئ القيس أمام حصار الحارث بن أبي شمر الغسّاني حتى صار مثلاً في الوفاء. (ملاحظة: تيماء موقع حقيقي، أما الموضع الدقيق لحصن الأبلق فغير محدد على وجه اليقين).',
      en: "The story of Samaw'al ibn Adiya at the Fortress of al-Ablaq in Tayma, guarding Imru' al-Qais's entrusted armor through siege. (Note: Tayma is a real oasis, while the exact spot of al-Ablaq is uncertain.)",
      id: "Kisah Samau'al bin 'Adiya di Benteng Al-Ablaq, Tayma, yang menjaga baju zirah amanah Imru' al-Qais meski dikepung. (Catatan: Tayma situs nyata, sedangkan lokasi pasti Al-Ablaq belum dipastikan.)",
      th: 'เรื่องราวของสะมะวัล อิบน์ อะดียา ณ ป้อมอัลอับลักในไตมา ผู้รักษาเกราะที่อิมรุอุลก็อยส์ฝากไว้จนเป็นตำนานแห่งความซื่อสัตย์ (หมายเหตุ: ไตมาเป็นสถานที่จริง แต่ตำแหน่งแน่ชัดของป้อมอัลอับลักยังไม่เป็นที่ยืนยัน)',
    };
    const typeLabels: Record<AppLang, string> = {
      ar: 'قصة',
      en: 'Story',
      id: 'Kisah',
      th: 'นิทาน',
    };
    const localizedSourcesByLang: Record<AppLang, MythSource[]> = {
      ar: entry.sources,
      en: [
        {
          title: 'Accounts from classical Arabic literature and chronicles (varying in some details); Tayma is a real archaeological site in northern Hijaz',
          author: 'Classical Arabic Literature & Chronicles',
          year: 'Pre-Islamic Heritage',
        },
      ],
      id: [
        {
          title: 'Riwayat dari kitab sastra dan sejarah Arab klasik (berbeda dalam sejumlah rincian); Tayma adalah situs arkeologi nyata di Hijaz utara',
          author: 'Sastra & Kitab Akhbar Klasik',
          year: 'Warisan Pra-Islam',
        },
      ],
      th: [
        {
          title: 'เรื่องเล่าจากวรรณกรรมและบันทึกประวัติศาสตร์อาหรับโบราณ (แตกต่างกันในบางรายละเอียด) โดยไตมาเป็นโบราณสถานจริงในฮิญาซตอนเหนือ',
          author: 'วรรณกรรมและพงศาวดารอาหรับโบราณ',
          year: 'มรดกก่อนอิสลาม',
        },
      ],
    };
    const localizedTimelineByLang: Record<AppLang, MythTimelinePoint[]> = {
      ar: entry.timeline,
      en: [
        {
          era: 'جاهلية',
          note: "Samaw'al ibn Adiya holds the Fortress of al-Ablaq in Tayma, receives Imru' al-Qais's entrusted armor, and endures siege without breaking his oath.",
        },
        {
          era: 'عصر التدوين',
          note: 'The proverb "More faithful than Samaw’al" enters classical Arabic literature and chronicles.',
        },
      ],
      id: [
        {
          era: 'جاهلية',
          note: "Samau'al bin 'Adiya menjaga Benteng Al-Ablaq di Tayma, menerima amanah baju zirah Imru' al-Qais, dan bertahan dalam pengepungan demi memegang janji.",
        },
        {
          era: 'عصر التدوين',
          note: "Peribahasa Arab 'Lebih setia daripada Samau'al' dicatat luas dalam kitab sastra klasik.",
        },
      ],
      th: [
        {
          era: 'جاهلية',
          note: 'สะมะวัล อิบน์ อะดียา ครองป้อมอัลอับลักในไตมา รับฝากเกราะจากอิมรุอุลก็อยส์ และยืนหยัดรักษาคำมั่นระหว่างถูกปิดล้อม',
        },
        {
          era: 'عصر التدوين',
          note: 'สำนวน "ซื่อสัตย์ยิ่งกว่าสะมะวัล" ถูกบันทึกไว้ในวรรณกรรมอาหรับคลาสสิก',
        },
      ],
    };
    return {
      ...entry,
      name: titles[lang] || entry.name,
      typeLabel: typeLabels[lang] || entry.typeLabel,
      entryType: typeLabels[lang] || entry.entryType,
      region: regions[lang] || entry.region,
      summary: summaries[lang] || entry.summary,
      timeline: localizedTimelineByLang[lang] || entry.timeline,
      sources: localizedSourcesByLang[lang] || entry.sources,
      hasMissingTranslation: false,
    };
  }

  if (entry.id === 'amr') {
    const titles: Record<AppLang, string> = {
      ar: 'عمرو بن عبد ودّ',
      en: 'Amr ibn Abd Wudd',
      id: 'Amr bin Abd Wudd',
      th: 'อัมร์ อิบน์ อับด์วุดด',
    };
    const regions: Record<AppLang, string> = {
      ar: 'الخندق — المدينة المنورة',
      en: 'The Trench — Madinah',
      id: 'Khandaq — Madinah',
      th: 'สนามเพลาะคานดัก — มะดีนะฮ์',
    };
    const summaries: Record<AppLang, string> = {
      ar: 'قصة عمرو بن عبد ودّ العامري يوم الخندق: حفر الخندق بمشورة سلمان الفارسي، واقتحام فرسان قريش، ومبارزة عليّ بن أبي طالب.',
      en: 'The historical account of Amr ibn Abd Wudd at the Battle of the Trench: Salman al-Farisi’s defensive trench, the cavalry breach, and the duel with Ali ibn Abi Talib.',
      id: 'Kisah sejarah Amr bin Abd Wudd pada Perang Khandaq: strategi parit Salman al-Farisi, penyeberangan kavaleri Quraisy, dan duel melawan Ali bin Abi Thalib.',
      th: 'เรื่องราวทางประวัติศาสตร์ของอัมร์ อิบน์ อับด์วุดด ในสงครามสนามเพลาะ กลยุทธ์การขุดสนามเพลาะของซัลมาน อัลฟาริซี และการดวลกับอะลี อิบน์ อะบีฏอลิบ',
    };
    const typeLabels: Record<AppLang, string> = {
      ar: 'فارس تاريخي',
      en: 'Historical Knight',
      id: 'Kesatria Sejarah',
      th: 'นักรบในประวัติศาสตร์',
    };
    const localizedSourcesByLang: Record<AppLang, MythSource[]> = {
      ar: entry.sources,
      en: [
        {
          title: 'Classical Sirah & Maghazi Chronicles (Ibn Hisham, al-Waqidi, Ibn Sa‘d)',
          author: 'Classical Historical Sources',
          year: '5 AH / 627 CE',
        },
      ],
      id: [
        {
          title: 'Kitab Sirah & Maghazi Klasik (Ibnu Hisyam, al-Waqidi, Ibnu Sa‘d)',
          author: 'Sumber Sejarah Klasik',
          year: '5 H / 627 M',
        },
      ],
      th: [
        {
          title: 'บันทึกซีเราะฮ์และมะฆอซีคลาสสิก (อิบน์ ฮิชาม, อัลวาดี, อิบน์ สะอด์)',
          author: 'แหล่งข้อมูลประวัติศาสตร์คลาสสิก',
          year: 'ฮ.ศ. 5 / ค.ศ. 627',
        },
      ],
    };
    const localizedTimelineByLang: Record<AppLang, MythTimelinePoint[]> = {
      ar: entry.timeline,
      en: [
        {
          era: 'الجاهلية',
          note: 'Amr ibn Abd Wudd al-Amiri gains renown as a veteran champion of Quraysh.',
        },
        {
          era: 'صدر الإسلام',
          note: 'Battle of the Trench (5 AH) in Madinah: Salman al-Farisi counsels digging the trench, followed by the duel between Amr and Ali ibn Abi Talib.',
        },
      ],
      id: [
        {
          era: 'الجاهلية',
          note: 'Amr bin Abd Wudd al-Amiri dikenal luas sebagai salah satu kesatria utama Quraisy.',
        },
        {
          era: 'صدر الإسلام',
          note: 'Perang Khandaq (5 H) di Madinah: usulan parit Salman al-Farisi diikuti duel antara Amr dan Ali bin Abi Thalib.',
        },
      ],
      th: [
        {
          era: 'الجاهلية',
          note: 'อัมร์ อิบน์ อับด์วุดด แห่งบนูอามิรเป็นที่เลื่องลือในฐานะยอดนักรบแห่งกุร็อยช์',
        },
        {
          era: 'صدر الإسلام',
          note: 'สงครามสนามเพลาะ (ฮ.ศ. 5) ที่มะดีนะฮ์ การขุดสนามเพลาะตามคำแนะนำของซัลมาน อัลฟาริซี และการดวลกับอะลี อิบน์ อะบีฏอลิบ',
        },
      ],
    };
    return {
      ...entry,
      name: titles[lang] || entry.name,
      typeLabel: typeLabels[lang] || entry.typeLabel,
      entryType: typeLabels[lang] || entry.entryType,
      region: regions[lang] || entry.region,
      summary: summaries[lang] || entry.summary,
      timeline: localizedTimelineByLang[lang] || entry.timeline,
      sources: localizedSourcesByLang[lang] || entry.sources,
      hasMissingTranslation: false,
    };
  }

  if (entry.id === 'kulayb-wail') {
    const titles: Record<AppLang, string> = {
      ar: 'كليب وائل وحرب البسوس',
      en: "Kulayb Wa'il and the War of al-Basus",
      id: 'Kulaib Wail dan Perang Al-Basus',
      th: 'คุลัยบ์ วาอิล และสงครามอัลบะซูส',
    };
    const regions: Record<AppLang, string> = {
      ar: 'نجد وشبه الجزيرة العربية (تقريبي)',
      en: 'Najd and the Arabian Peninsula (approximate)',
      id: 'Najd dan Jazirah Arab (perkiraan)',
      th: 'นัจญด์และคาบสมุทรอาหรับ (โดยประมาณ)',
    };
    const summaries: Record<AppLang, string> = {
      ar: 'قصة كليب بن ربيعة التغلبي وحماه وناقة سراب وطعنة جسّاس بن مرّة التي أشعلت حرب البسوس بين تغلب وبكر بن وائل.',
      en: "The story of Kulayb ibn Rabi'ah, his protected pasture, the camel Sarab, and Jassas ibn Murra's spear that ignited the War of al-Basus between Taghlib and Bakr.",
      id: "Kisah Kulaib bin Rabi'ah, padang lindungannya, unta Sarab, dan tombak Jassas bin Murrah yang menyulut Perang Al-Basus antara Taghlib dan Bakr.",
      th: 'เรื่องราวของคุลัยบ์ อิบน์ เราะบีอะฮ์ ทุ่งหญ้าหวงห้าม อูฐซะรอบ และหอกของญัสซาส อิบน์ มุรเราะฮ์ ที่จุดชนวนสงครามอัลบะซูสระหว่างเผ่าตะฆลิบและบักร์',
    };
    const typeLabels: Record<AppLang, string> = {
      ar: 'تاريخ وأخبار العرب',
      en: 'Arab History & Akhbar',
      id: 'Sejarah & Akhbar Arab',
      th: 'ประวัติศาสตร์และบันทึกอัคบารอาหรับ',
    };
    const localizedSourcesByLang: Record<AppLang, MythSource[]> = {
      ar: entry.sources,
      en: [
        {
          title: 'Al-Kamil fi al-Tarikh',
          author: 'Ibn al-Athir',
          year: 'd. 630 AH',
        },
        {
          title: 'Al-Iqd al-Farid & Kitab al-Aghani',
          author: 'Ibn Abd Rabbih & Abu al-Faraj al-Isfahani',
          year: '4th century AH',
        },
        {
          title: "Majma' al-Amthal & Ayyam al-Arab Chronicles",
          author: 'Al-Maydani & Classical Chroniclers',
          year: 'Late 5th century CE (approximate)',
        },
      ],
      id: [
        {
          title: 'Al-Kamil fi al-Tarikh',
          author: 'Ibnu al-Atsir',
          year: 'w. 630 H',
        },
        {
          title: 'Al-Iqd al-Farid & Kitab al-Aghani',
          author: 'Ibnu Abd Rabbih & Abu al-Faraj al-Isfahani',
          year: 'Abad ke-4 H',
        },
        {
          title: "Majma' al-Amtsal & Kitab Ayyam al-Arab",
          author: 'Al-Maidani & Para Penutur Klasik',
          year: 'Akhir abad ke-5 M (perkiraan)',
        },
      ],
      th: [
        {
          title: 'อัลกามิล ฟิ อัตตารีค',
          author: 'อิบน์ อัลอะซีร์',
          year: 'ฮ.ศ. 630',
        },
        {
          title: 'อัลอิกด์ อัลฟะรีด และ กิตาบ อัลอะฆอนี',
          author: 'อิบน์ อับด์ ร็อบบิฮ์ และ อัลอิศฟะฮานี',
          year: 'ศตวรรษที่ 4 ฮ.ศ.',
        },
        {
          title: 'มัจมะอ์ อัลอัมซาล และบันทึกอัยยามุลอะร็อบ',
          author: 'อัลมัยดานี และนักประวัติศาสตร์คลาสสิก',
          year: 'ปลายศตวรรษที่ 5 (โดยประมาณ)',
        },
      ],
    };
    const localizedTimelineByLang: Record<AppLang, MythTimelinePoint[]> = {
      ar: entry.timeline,
      en: [
        {
          era: 'جاهلية',
          note: "Kulayb ibn Rabi'ah rises as leader of Taghlib after the Day of Khazaz, protects his hima pasture, and weds Jalila bint Murra of Bakr.",
        },
        {
          era: 'حرب البسوس',
          note: "The shooting of Sarab and Jassas's spear spark forty years of conflict between Taghlib and Bakr, drawing in al-Zir Salem and al-Harith ibn Abbad.",
        },
      ],
      id: [
        {
          era: 'جاهلية',
          note: "Kulaib bin Rabi'ah memimpin Taghlib setelah Hari Khazaz, menjaga tanah larangannya, dan menikahi Jalilah binti Murrah dari Bakr.",
        },
        {
          era: 'حرب البسوس',
          note: 'Panah terhadap unta Sarab dan tombak Jassas menyulut perang puluhan tahun antara Taghlib dan Bakr yang melibatkan Muhalhil dan al-Harits bin Abbad.',
        },
      ],
      th: [
        {
          era: 'جاهلية',
          note: 'คุลัยบ์ อิบน์ เราะบีอะฮ์ ขึ้นเป็นผู้นำเผ่าตะฆลิบหลังศึกค็อซซาซและสมรสกับญะลีละฮ์ บินต์ มุรเราะฮ์ แห่งบักร์',
        },
        {
          era: 'حرب البسوس',
          note: 'เหตุการณ์ยิงอูฐซะรอบและหอกของญัสซาสจุดชนวนสงครามอัลบะซูสอันยาวนานระหว่างตะฆลิบและบักร์',
        },
      ],
    };
    return {
      ...entry,
      name: titles[lang] || entry.name,
      typeLabel: typeLabels[lang] || entry.typeLabel,
      entryType: typeLabels[lang] || entry.entryType,
      region: regions[lang] || entry.region,
      summary: summaries[lang] || entry.summary,
      timeline: localizedTimelineByLang[lang] || entry.timeline,
      sources: localizedSourcesByLang[lang] || entry.sources,
      hasMissingTranslation: false,
    };
  }

  if (entry.id === 'hubal-story') {
    const titles: Record<AppLang, string> = {
      ar: 'هُبل: أخبار الصنم الأعظم في الكعبة',
      en: 'Hubal: Reports of the Chief Idol of the Kaaba',
      id: "Hubal: Riwayat Berhala Utama di Ka'bah",
      th: 'ฮุบัล: บันทึกเรื่องราวเทวรูปสำคัญแห่งกะอ์บะฮ์',
    };
    const regions: Record<AppLang, string> = {
      ar: 'مكة المكرمة وشبه الجزيرة العربية',
      en: 'Makkah and the Arabian Peninsula',
      id: 'Makkah dan Jazirah Arab',
      th: 'มักกะฮ์และคาบสมุทรอาหรับ',
    };
    const summaries: Record<AppLang, string> = {
      ar: 'أخبار هُبل كما وردت في كتب الأصنام والسيرة والتاريخ، من رواية مجيئه إلى الكعبة وقداح الاستقسام ونذر عبد المطلب إلى يوم أُحد ويوم فتح مكة، دون تخيّل أدبي.',
      en: 'Classical reports of Hubal as recorded in Kitab al-Asnam, the Sirah, and early histories: its placement in the Kaaba, divining arrows, Abd al-Muttalib’s vow, Uhud, and the Conquest of Makkah.',
      id: "Riwayat klasik tentang Hubal dalam Kitab al-Asnam, Sirah, dan tarikh: penempatannya di Ka'bah, anak panah undian, nazar Abdul Muthalib, Perang Uhud, hingga Penaklukan Makkah.",
      th: 'บันทึกคลาสสิกเกี่ยวกับฮุบัลในกิตาบ อัลอัศนาม ซีเราะฮ์ และประวัติศาสตร์ยุคต้น ตั้งแต่เรื่องเล่าการตั้งไว้ในกะอ์บะฮ์ ลูกธนูเสี่ยงทาย คำบนบานของอับดุลมุฏเฏาะลิบ ศึกอุฮุด จนถึงวันพิชิตมักกะฮ์',
    };
    const typeLabels: Record<AppLang, string> = {
      ar: 'تاريخ وأخبار العرب',
      en: 'Arab History & Akhbar',
      id: 'Sejarah & Akhbar Arab',
      th: 'ประวัติศาสตร์และบันทึกอัคบารอาหรับ',
    };
    const localizedSourcesByLang: Record<AppLang, MythSource[]> = {
      ar: entry.sources,
      en: [
        { title: 'Kitab al-Asnam (Book of Idols)', author: 'Hisham ibn al-Kalbi', year: 'd. 204 AH' },
        { title: 'Al-Sirah al-Nabawiyyah', author: 'Ibn Hisham', year: 'd. 218 AH' },
        { title: 'Tarikh al-Rusul wa al-Muluk', author: 'Abu Ja‘far al-Tabari', year: 'd. 310 AH' },
        { title: 'Sahih al-Bukhari', author: 'Muhammad ibn Isma‘il al-Bukhari', year: 'd. 256 AH' },
      ],
      id: [
        { title: 'Kitab al-Asnam', author: 'Hisyam bin al-Kalbi', year: 'w. 204 H' },
        { title: 'Al-Sirah al-Nabawiyyah', author: 'Ibnu Hisyam', year: 'w. 218 H' },
        { title: 'Tarikh al-Rusul wa al-Muluk', author: 'Abu Ja‘far al-Tabari', year: 'w. 310 H' },
        { title: 'Shahih al-Bukhari', author: 'Muhammad bin Isma‘il al-Bukhari', year: 'w. 256 H' },
      ],
      th: [
        { title: 'กิตาบ อัลอัศนาม', author: 'ฮิชาม อิบน์ อัลกัลบี', year: 'ฮ.ศ. 204' },
        { title: 'อัสซีเราะฮ์ อันนะบะวียะฮ์', author: 'อิบน์ ฮิชาม', year: 'ฮ.ศ. 218' },
        { title: 'ตารีค อัรเราะซูล วัลมุลูค', author: 'อัฏเฏาะบะรี', year: 'ฮ.ศ. 310' },
        { title: 'เศาะฮีฮ์ อัลบุคอรี', author: 'อัลบุคอรี', year: 'ฮ.ศ. 256' },
      ],
    };
    const localizedTimelineByLang: Record<AppLang, MythTimelinePoint[]> = {
      ar: entry.timeline,
      en: [
        {
          era: 'جاهلية',
          note: 'Reports of Hubal being placed inside the Kaaba in Makkah, the seven divining arrows (azlam), and Abd al-Muttalib’s vow concerning Abdullah.',
        },
        {
          era: 'صدر الإسلام (3 هـ – 8 هـ)',
          note: 'Mentioned in accounts of the Battle of Uhud (3 AH) and removed during the Conquest of Makkah (8 AH / 630 CE).',
        },
      ],
      id: [
        {
          era: 'جاهلية',
          note: "Riwayat penempatan Hubal di dalam Ka'bah di Makkah, tujuh anak panah undian (azlam), dan nazar Abdul Muthalib tentang Abdullah.",
        },
        {
          era: 'صدر الإسلام (3 هـ – 8 هـ)',
          note: 'Disebut dalam riwayat Perang Uhud (3 H) dan dihancurkan pada Penaklukan Makkah (8 H / 630 M).',
        },
      ],
      th: [
        {
          era: 'جاهلية',
          note: 'รายงานการตั้งฮุบัลไว้ในกะอ์บะฮ์ ลูกธนูเสี่ยงทายทั้งเจ็ด (อัซลาม) และคำบนบานของอับดุลมุฏเฏาะลิบเกี่ยวกับอับดุลลอฮ์',
        },
        {
          era: 'صدر الإسلام (3 هـ – 8 هـ)',
          note: 'ปรากฏชื่อในรายงานศึกอุฮุด (ฮ.ศ. 3) และถูกทำลายในวันพิชิตมักกะฮ์ (ฮ.ศ. 8 / ค.ศ. 630)',
        },
      ],
    };
    return {
      ...entry,
      name: titles[lang] || entry.name,
      typeLabel: typeLabels[lang] || entry.typeLabel,
      entryType: typeLabels[lang] || entry.entryType,
      region: regions[lang] || entry.region,
      summary: summaries[lang] || entry.summary,
      timeline: localizedTimelineByLang[lang] || entry.timeline,
      sources: localizedSourcesByLang[lang] || entry.sources,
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

  const mergedBlocks: MythContentBlock[] | undefined = Array.isArray(entry.blocks)
    ? entry.blocks.map((blk, idx) => {
        const trBlk = Array.isArray(tr.blocks) ? tr.blocks[idx] : undefined;
        if (!trBlk) {
          markMissing();
          return blk;
        }
        return {
          ...blk,
          text: blk.text ? nonEmptyStr(trBlk.text, blk.text, markMissing) : blk.text,
          lines: Array.isArray(blk.lines)
            ? mergeStringArray(trBlk.lines, blk.lines, markMissing)
            : blk.lines,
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
    period: entry.period ? nonEmptyStr(tr.period, entry.period, markMissing) : undefined,
    region: nonEmptyStr(tr.region, entry.region, markMissing),
    summary: nonEmptyStr(tr.summary, entry.summary, markMissing),
    body: mergeStringArray(tr.body, entry.body, markMissing),
    blocks: mergedBlocks,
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
