/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Unified Encyclopedia Catalog bridging public-domain cross-cultural stories
 * (story | myth | cosmology | folklore) with the classical Mustakshif archive
 * and the Creatures / Beings directory.
 */

import type { AppLang } from '../i18n';
import type { MythCategory, MythEntry, MythSource } from '../data/types';
import { myths as legacyMyths, isEntryAvailable, resolveCanonicalId } from '../data/types';
import type { ContentItem, ContentType, LocalizedText } from './catalogTypes';
import { PUBLIC_DOMAIN_STORIES } from './publicDomainStories';
import { CREATURES_CATALOG } from './creaturesCatalog';
import { getLocalizedEntry } from './index';
import { resolveStoryCoverImage } from './storyCovers';
import sinbadMetaJson from './stories/sinbad/meta.json';
import sinbadArJson from './stories/sinbad/ar.json';
import antarahMetaJson from './stories/antarah/meta.json';
import antarahArJson from './stories/antarah/ar.json';
import cityOfBrassMetaJson from './stories/city-of-brass/meta.json';
import cityOfBrassArJson from './stories/city-of-brass/ar.json';
import zohraMetaJson from './stories/zohra-and-the-ghoula/meta.json';
import zohraArJson from './stories/zohra-and-the-ghoula/ar.json';
import sabaMaribMetaJson from './stories/saba-marib/meta.json';
import sabaMaribArJson from './stories/saba-marib/ar.json';
import samawalMetaJson from './stories/samawal/meta.json';
import samawalArJson from './stories/samawal/ar.json';
import amrMetaJson from './stories/amr/meta.json';
import amrArJson from './stories/amr/ar.json';
import hubalStoryMetaJson from './stories/hubal-story/meta.json';
import hubalStoryArJson from './stories/hubal-story/ar.json';
import alLatMetaJson from './stories/al-lat/meta.json';
import alLatArJson from './stories/al-lat/ar.json';

type RawStoryBlock = { type?: string; text?: string; lines?: string[] };
type RawStoryChapter = {
  title?: string;
  content?: RawStoryBlock[];
  parts?: Record<string, { title?: string; content?: RawStoryBlock[] }>;
};

function collectBlockTexts(blocks: RawStoryBlock[] | undefined, out: string[]) {
  for (const block of blocks ?? []) {
    if (typeof block?.text === 'string' && block.text.trim()) {
      out.push(block.text.trim());
    }
    if (Array.isArray(block?.lines)) {
      const joined = block.lines.filter(Boolean).join(' ').trim();
      if (joined) out.push(joined);
    }
  }
}

function extractModularStorySearchTexts(storyJson: {
  chapters?: Record<string, RawStoryChapter>;
}): string[] {
  const out: string[] = [];
  const chapters = storyJson?.chapters ?? {};
  for (const ch of Object.values(chapters)) {
    if (ch?.title?.trim()) out.push(ch.title.trim());
    collectBlockTexts(ch?.content, out);
    if (ch?.parts) {
      for (const part of Object.values(ch.parts)) {
        if (part?.title?.trim()) out.push(part.title.trim());
        collectBlockTexts(part?.content, out);
      }
    }
  }
  return out;
}

const SINBAD_SEARCH_PARAGRAPHS = extractModularStorySearchTexts(sinbadArJson as { chapters?: Record<string, RawStoryChapter> });
const ANTARAH_SEARCH_PARAGRAPHS = extractModularStorySearchTexts(antarahArJson as { chapters?: Record<string, RawStoryChapter> });
const CITY_OF_BRASS_SEARCH_PARAGRAPHS = extractModularStorySearchTexts(cityOfBrassArJson as { chapters?: Record<string, RawStoryChapter> });
const ZOHRA_SEARCH_PARAGRAPHS = extractModularStorySearchTexts(zohraArJson as { chapters?: Record<string, RawStoryChapter> });
const SABA_MARIB_SEARCH_PARAGRAPHS = extractModularStorySearchTexts(sabaMaribArJson as { chapters?: Record<string, RawStoryChapter> });
const SAMAWAL_SEARCH_PARAGRAPHS = extractModularStorySearchTexts(samawalArJson as { chapters?: Record<string, RawStoryChapter> });
const AMR_SEARCH_PARAGRAPHS = extractModularStorySearchTexts(amrArJson as { chapters?: Record<string, RawStoryChapter> });
const HUBAL_STORY_SEARCH_PARAGRAPHS = extractModularStorySearchTexts(hubalStoryArJson as { chapters?: Record<string, RawStoryChapter> });
const AL_LAT_SEARCH_PARAGRAPHS = extractModularStorySearchTexts(alLatArJson as { chapters?: Record<string, RawStoryChapter> });

export interface StoryChapterOutlinePart {
  id: 'emotional' | 'sira';
  type: 'literary' | 'reports';
  title: Record<AppLang, string>;
  searchTexts: string[];
}

export interface StoryChapterOutline {
  id: string;
  order: number;
  chapterIndex: number;
  free: boolean;
  title: string;
  parts: StoryChapterOutlinePart[];
}

type RawMetaDescriptor = {
  id: string;
  order: number;
  free?: boolean;
  parts?: Array<{
    id: string;
    type: string;
    title: Record<string, string>;
  }>;
};

function buildModularChapterOutlines(
  metaJson: { chapters?: RawMetaDescriptor[] },
  arJson: { chapters?: Record<string, RawStoryChapter> }
): StoryChapterOutline[] {
  return [...(metaJson.chapters ?? [])]
    .sort((a, b) => a.order - b.order)
    .map((desc, chapterIndex) => {
      const arCh = arJson.chapters?.[desc.id];
      const parts: StoryChapterOutlinePart[] = (desc.parts ?? []).map((p) => {
        const partId = p.id as 'emotional' | 'sira';
        const partTexts: string[] = [];
        const partData = arCh?.parts?.[partId];
        if (partData?.title) partTexts.push(partData.title);
        collectBlockTexts(partData?.content, partTexts);
        return {
          id: partId,
          type: p.type as 'literary' | 'reports',
          title: p.title as Record<AppLang, string>,
          searchTexts: partTexts,
        };
      });
      return {
        id: desc.id,
        order: desc.order,
        chapterIndex,
        free: Boolean(desc.free),
        title: arCh?.title || desc.id,
        parts,
      };
    });
}

const MODULAR_STORY_OUTLINES: Record<string, StoryChapterOutline[]> = {
  sinbad: buildModularChapterOutlines(sinbadMetaJson as { chapters?: RawMetaDescriptor[] }, sinbadArJson as { chapters?: Record<string, RawStoryChapter> }),
  antarah: buildModularChapterOutlines(antarahMetaJson as { chapters?: RawMetaDescriptor[] }, antarahArJson as { chapters?: Record<string, RawStoryChapter> }),
  'city-of-brass': buildModularChapterOutlines(cityOfBrassMetaJson as { chapters?: RawMetaDescriptor[] }, cityOfBrassArJson as { chapters?: Record<string, RawStoryChapter> }),
  'zohra-and-the-ghoula': buildModularChapterOutlines(zohraMetaJson as { chapters?: RawMetaDescriptor[] }, zohraArJson as { chapters?: Record<string, RawStoryChapter> }),
  'saba-marib': buildModularChapterOutlines(sabaMaribMetaJson as { chapters?: RawMetaDescriptor[] }, sabaMaribArJson as { chapters?: Record<string, RawStoryChapter> }),
  samawal: buildModularChapterOutlines(samawalMetaJson as { chapters?: RawMetaDescriptor[] }, samawalArJson as { chapters?: Record<string, RawStoryChapter> }),
  amr: buildModularChapterOutlines(amrMetaJson as { chapters?: RawMetaDescriptor[] }, amrArJson as { chapters?: Record<string, RawStoryChapter> }),
  'myth-hubal': buildModularChapterOutlines(hubalStoryMetaJson as { chapters?: RawMetaDescriptor[] }, hubalStoryArJson as { chapters?: Record<string, RawStoryChapter> }),
  'myth-allat': buildModularChapterOutlines(alLatMetaJson as { chapters?: RawMetaDescriptor[] }, alLatArJson as { chapters?: Record<string, RawStoryChapter> }),
};

export function getModularStoryChapterOutlines(storyId: string): StoryChapterOutline[] {
  return MODULAR_STORY_OUTLINES[storyId] ?? MODULAR_STORY_OUTLINES[resolveCanonicalId(storyId)] ?? [];
}

export const CONTENT_TYPE_META: Record<ContentType, { label: LocalizedText; accent: string; tint: string }> = {
  story: {
    label: {
      ar: 'قصة',
      en: 'Story',
      id: 'Kisah',
      th: 'นิทาน',
    },
    accent: '#0E5C4D',
    tint: '#F2FBF7',
  },
  myth: {
    label: {
      ar: 'أسطورة',
      en: 'Myth',
      id: 'Mitologi',
      th: 'ตำนาน',
    },
    accent: '#4A90D9',
    tint: '#E8F1FB',
  },
  cosmology: {
    label: {
      ar: 'كوسمولوجيا',
      en: 'Cosmology',
      id: 'Kosmologi',
      th: 'จักรวาลวิทยา',
    },
    accent: '#8E7BE8',
    tint: '#ECE7F8',
  },
  folklore: {
    label: {
      ar: 'فلكلور',
      en: 'Folklore',
      id: 'Cerita Rakyat',
      th: 'คติชน',
    },
    accent: '#17877B',
    tint: '#E6F8F0',
  },
};

export const CULTURE_META: Record<string, LocalizedText> = {
  arabian: {
    ar: 'التراث العربي',
    en: 'Arabian Heritage',
    id: 'Warisan Arab',
    th: 'มรดกอาหรับ',
  },
  mesopotamian: {
    ar: 'بلاد الرافدين',
    en: 'Mesopotamian',
    id: 'Mesopotamia',
    th: 'เมโสโปเตเมีย',
  },
  babylonian_arabian: {
    ar: 'البابلي والعربي',
    en: 'Babylonian & Arabian',
    id: 'Babilonia & Arab',
    th: 'บาบิโลนและอาหรับ',
  },
  indonesian: {
    ar: 'الأرخبيل الإندونيسي',
    en: 'Indonesian',
    id: 'Nusantara / Indonesia',
    th: 'อินโดนีเซีย',
  },
  thai: {
    ar: 'التراث التايلاندي',
    en: 'Thai Heritage',
    id: 'Warisan Thailand',
    th: 'วัฒนธรรมไทย',
  },
  persian: {
    ar: 'التراث الفارسي',
    en: 'Persian Heritage',
    id: 'Warisan Persia',
    th: 'มรดกเปอร์เซีย',
  },
  egyptian: {
    ar: 'مصر القديمة',
    en: 'Ancient Egypt',
    id: 'Mesir Kuno',
    th: 'อียิปต์โบราณ',
  },
  greek: {
    ar: 'الإغريقي والمتوسطي',
    en: 'Greek & Mediterranean',
    id: 'Yunani & Mediterania',
    th: 'กรีกและเมดิเตอร์เรเนียน',
  },
  mediterranean: {
    ar: 'حوض المتوسط',
    en: 'Mediterranean',
    id: 'Mediterania',
    th: 'เมดิเตอร์เรเนียน',
  },
  southeast_asian: {
    ar: 'جنوب شرق آسيا',
    en: 'Southeast Asia',
    id: 'Asia Tenggara',
    th: 'เอเชียตะวันออกเฉียงใต้',
  },
  indian_ocean: {
    ar: 'المحيط الهندي',
    en: 'Indian Ocean',
    id: 'Samudra Hindia',
    th: 'มหาสมุทรอินเดีย',
  },
  'Arabic / One Thousand and One Nights': {
    ar: 'العربية / ألف ليلة وليلة',
    en: 'Arabic / One Thousand and One Nights',
    id: 'Arab / Seribu Satu Malam',
    th: 'อาหรับ / พันหนึ่งราตรี',
  },
  'Arabic (One Thousand and One Nights)': {
    ar: 'العربية (ألف ليلة وليلة)',
    en: 'Arabic (One Thousand and One Nights)',
    id: 'Arab (Seribu Satu Malam)',
    th: 'อาหรับ (พันหนึ่งราตรี)',
  },
  maghrebi_arabian: {
    ar: 'التراث العربي المغاربي',
    en: 'Maghrebi Arab Heritage',
    id: 'Warisan Arab Maghribi',
    th: 'มรดกอาหรับมัฆริบ',
  },
  'Maghrebi (Tunisia)': {
    ar: 'المغاربي (تونس)',
    en: 'Maghrebi (Tunisia)',
    id: 'Maghribi (Tunisia)',
    th: 'มัฆริบ (ตูนิเซีย)',
  },
  'Arabic (South Arabia)': {
    ar: 'العربية (جنوب الجزيرة العربية)',
    en: 'Arabic (South Arabia)',
    id: 'Arab (Arab Selatan)',
    th: 'อาหรับ (อาระเบียใต้)',
  },
  'Arabic (Pre-Islamic Arabia, Tayma)': {
    ar: 'العربية (شمال الجزيرة، تيماء)',
    en: 'Arabic (Pre-Islamic Arabia, Tayma)',
    id: 'Arab (Pra-Islam, Tayma)',
    th: 'อาหรับ (ยุคก่อนอิสลาม, ไตมา)',
  },
  mongol_turkic: {
    ar: 'التراث المغولي والتركي',
    en: 'Mongol & Turkic Heritage',
    id: 'Warisan Mongol & Turki',
    th: 'มรดกมองโกลและเติร์ก',
  },
  west_african: {
    ar: 'غرب إفريقيا',
    en: 'West African',
    id: 'Afrika Barat',
    th: 'แอฟริกาตะวันตก',
  },
  east_african: {
    ar: 'شرق إفريقيا',
    en: 'East African',
    id: 'Afrika Timur',
    th: 'แอฟริกาตะวันออก',
  },
  south_asian: {
    ar: 'جنوب آسيا',
    en: 'South Asian',
    id: 'Asia Selatan',
    th: 'เอเชียใต้',
  },
  chinese: {
    ar: 'التراث الصيني',
    en: 'Chinese Heritage',
    id: 'Warisan Tiongkok',
    th: 'มรดกจีน',
  },
};

export interface TagMeta {
  key: string;
  label: LocalizedText;
  description: LocalizedText;
}

export const STORY_TAG_META: Record<string, TagMeta> = {
  sacred_forest: {
    key: 'sacred_forest',
    label: {
      ar: 'الغابة والحصاد',
      en: 'Sacred Nature',
      id: 'Alam & Kesuburan',
      th: 'ป่าศักดิ์สิทธิ์และผืนดิน',
    },
    description: {
      ar: 'مقارنة رمزية العلاقة بين الإنسان والغابة والمياه الحية عبر الحضارات.',
      en: 'How different cultures symbolize human stewardship of sacred groves, mountain springs, and living soil.',
      id: 'Perbandingan simbolik hubungan manusia dengan hutan suci, mata air pegunungan, dan kesuburan bumi.',
      th: 'เปรียบเทียบสัญลักษณ์ความสัมพันธ์ระหว่างมนุษย์กับผืนป่า สายน้ำ และผืนดินข้ามวัฒนธรรม',
    },
  },
  hero_quest: {
    key: 'hero_quest',
    label: {
      ar: 'رحلة البطل',
      en: 'Hero’s Quest',
      id: 'Perjalanan Pahlawan',
      th: 'การเดินทางของวีรบุรุษ',
    },
    description: {
      ar: 'تأمل مقارنة كيف تتشابه اختبارات الشجاعة والصبر عبر الملاحم الشرقية والآسيوية.',
      en: 'Cross-cultural trials of resolve, friendship, and endurance across ancient epics and folk quests.',
      id: 'Perbandingan ujian keberanian, kesetiaan, dan keteguhan hati dalam berbagai tradisi cerita.',
      th: 'เปรียบเทียบบททดสอบความกล้าหาญ มิตรภาพ และความเพียรในวรรณกรรมต่างวัฒนธรรม',
    },
  },
  sky_water: {
    key: 'sky_water',
    label: {
      ar: 'السماء والماء',
      en: 'Sky & Water',
      id: 'Langit & Air',
      th: 'ฟากฟ้าและสายน้ำ',
    },
    description: {
      ar: 'حين يلتقي الماء بمرآة السماء: من بحار الأفلاك إلى بئر القرية وغابات الضباب.',
      en: 'Celestial reflections and sacred waters bridging ancient stargazing, wells, and river legends.',
      id: 'Pertemuan simbol langit dan air dalam kosmologi bintang, sumur desa, dan kisah rakyat.',
      th: 'จุดบรรจบของฟากฟ้าและผืนน้ำ ตั้งแต่ดวงดาว บ่อน้ำ ไปจนถึงสายน้ำแห่งตำนาน',
    },
  },
  cosmos_order: {
    key: 'cosmos_order',
    label: {
      ar: 'نظام الكون',
      en: 'Cosmic Order',
      id: 'Tatanan Kosmos',
      th: 'ระเบียบแห่งจักรวาล',
    },
    description: {
      ar: 'كيف تصورت الثقافات توازن الأفلاك والطبيعة بين الحساب الفلكي وتوزيع الخيرات.',
      en: 'Visions of balance across celestial spheres and earthly seasons in classical lore.',
      id: 'Pandangan lintas budaya tentang keteraturan langit dan keseimbangan alam.',
      th: 'มุมมองข้ามวัฒนธรรมว่าด้วยความสมดุลของวงโคจรดวงดาวและฤดูกาลบนโลก',
    },
  },
  sacred_light: {
    key: 'sacred_light',
    label: {
      ar: 'النور والبروج',
      en: 'Celestial Light',
      id: 'Cahaya Langit',
      th: 'แสงแห่งดวงดาว',
    },
    description: {
      ar: 'رمز النور السماوي والكواكب الهادية في الأساطير والمدونات القديمة.',
      en: 'Motifs of guiding starlight and translucent heavens in Mediterranean, Arabian, and Asian lore.',
      id: 'Motif cahaya bintang dan lapisan cakrawala dalam khazanah kuno.',
      th: 'สัญลักษณ์ของแสงดาวและฟากฟ้าใสในตำนานตะวันออกและเอเชีย',
    },
  },
  wisdom_wit: {
    key: 'wisdom_wit',
    label: {
      ar: 'الحكمة والطرافة',
      en: 'Wisdom & Wit',
      id: 'Hikmah & Kecerdikan',
      th: 'ปัญญาและคติสอนใจ',
    },
    description: {
      ar: 'حكايات تجمع الفطنة الشعبية بالعبرة الأخلاقية في المجالس الشرقية.',
      en: 'Where folk humor, quiet ethics, and sharp reflection illuminate daily wisdom across cultures.',
      id: 'Kisah lintas budaya yang memadukan kecerdikan rakyat dengan pelajaran moral.',
      th: 'นิทานที่ผสานไหวพริบชาวบ้านเข้ากับคติสอนใจข้ามวัฒนธรรม',
    },
  },
  night_journey: {
    key: 'night_journey',
    label: {
      ar: 'مسرى الليل',
      en: 'Night Journey',
      id: 'Pengembaraan Malam',
      th: 'การเดินทางยามราตรี',
    },
    description: {
      ar: 'حكايات الترحال تحت القمر والعبور الليلي في الأساطير والفلكلور.',
      en: 'Moonlit voyages and nocturnal thresholds across Middle Eastern and Southeast Asian storytelling.',
      id: 'Kisah perjalanan di bawah cahaya bulan melintasi gurun, sumur, dan danau.',
      th: 'เรื่องราวการเดินทางใต้แสงจันทร์และการก้าวข้ามพรมแดนยามค่ำคืน',
    },
  },
  'رعب': {
    key: 'رعب',
    label: { ar: 'رعب', en: 'Horror', id: 'Horor', th: 'สยองขวัญ' },
    description: {
      ar: 'كائنات الفلوات والقصص الليلية المخيفة في الذاكرة التراثية.',
      en: 'Desert apparitions and nocturnal terrors across classical folklore.',
      id: 'Sosok misterius malam dan gurun dalam cerita rakyat klasik.',
      th: 'เรื่องราวลี้ลับและสิ่งมีชีวิตยามค่ำคืนในคติชนโบราณ',
    },
  },
  'تاريخ': {
    key: 'تاريخ',
    label: { ar: 'تاريخ', en: 'History', id: 'Sejarah', th: 'ประวัติศาสตร์' },
    description: {
      ar: 'مواضع موثقة في النقوش والمدونات التاريخية والرحلات.',
      en: 'Accounts anchored in inscriptions, chronicles, and classical travelogues.',
      id: 'Catatan yang berakar pada prasasti, kronik, dan kisah perjalanan klasik.',
      th: 'เรื่องราวที่เชื่อมโยงกับจารึก พงศาวดาร และบันทึกการเดินทาง',
    },
  },
  'خرافي': {
    key: 'خرافي',
    label: { ar: 'خرافي', en: 'Mythical', id: 'Mitologis', th: 'ตำนานอัศจรรย์' },
    description: {
      ar: 'عجائب الجزر النائية والكائنات والأفلاك في المخيال الجمعي.',
      en: 'Marvels of distant islands, mythic creatures, and cosmic geography.',
      id: 'Keajaiban pulau jauh, makhluk mitologi, dan geografi imajinatif.',
      th: 'สิ่งมหัศจรรย์แห่งเกาะลึกลับ สัตว์ในตำนาน และภูมิศาสตร์เชิงจินตนาการ',
    },
  },
  voyage: {
    key: 'voyage',
    label: { ar: 'رحلة بحرية', en: 'Voyage', id: 'Pelayaran', th: 'การเดินเรือ' },
    description: {
      ar: 'أسفار الموانئ القديمة والأساطيل التي عبرت البحار السبعة.',
      en: 'Maritime expeditions departing ancient harbors across distant seas.',
      id: 'Ekspedisi bahari dari pelabuhan klasik melintasi tujuh samudra.',
      th: 'การเดินทางทางทะเลจากท่าเรือโบราณข้ามน่านน้ำทั้งเจ็ด',
    },
  },
  sea: {
    key: 'sea',
    label: { ar: 'البحر', en: 'Sea', id: 'Lautan', th: 'ท้องทะเล' },
    description: {
      ar: 'عالم المحيطات والجزر المجهولة وأهوال الأمواج.',
      en: 'Deep waters, uncharted islands, and perils of the open ocean.',
      id: 'Samudra luas, pulau tak bertuan, dan bahaya gelombang.',
      th: 'ห้วงมหาสมุทร เกาะลึกลับ และภัยกลางท้องทะเล',
    },
  },
  adventure: {
    key: 'adventure',
    label: { ar: 'مغامرة', en: 'Adventure', id: 'Petualangan', th: 'การผจญภัย' },
    description: {
      ar: 'حكايات المخاطرة والنجاة والاكتشاف في المدونات التراثية.',
      en: 'Tales of peril, resourcefulness, and discovery across classical lore.',
      id: 'Kisah keteguhan hati, siasat bertahan hidup, dan penjelajahan.',
      th: 'เรื่องราวการเสี่ยงภัย ไหวพริบ และการเอาชีวิตรอดในวรรณกรรมคลาสสิก',
    },
  },
  monsters: {
    key: 'monsters',
    label: { ar: 'وحوش وعجائب', en: 'Monsters', id: 'Monster & Keajaiban', th: 'อสุรกายและความอัศจรรย์' },
    description: {
      ar: 'مخلوقات البحار والجزر العملاقة في الأدب العجائبي.',
      en: 'Leviathans, sea steeds, and wondrous beasts of classical travel lore.',
      id: 'Makhluk raksasa lautan dan keajaiban fauna dalam kisah pelayaran.',
      th: 'อสุรกายใต้ทะเลลึกและสัตว์มหัศจรรย์ในบันทึกการเดินทางโบราณ',
    },
  },
  'lost-city': {
    key: 'lost-city',
    label: { ar: 'مدينة مفقودة', en: 'Lost City', id: 'Kota Hilang', th: 'นครที่สาบสูญ' },
    description: {
      ar: 'حواضر غابرة ومدن أسطورية تطويها الصحارى في المخيال التراثي.',
      en: 'Vanished capitals and legendary cities veiled by shifting sands.',
      id: 'Kota-kota legendaris yang hilang dan tersembunyi di balik padang pasir.',
      th: 'นครในตำนานที่สาบสูญและถูกซ่อนไว้กลางผืนทะเลทราย',
    },
  },
  desert: {
    key: 'desert',
    label: { ar: 'الصحراء', en: 'Desert', id: 'Gurun', th: 'ทะเลทราย' },
    description: {
      ar: 'مسالك الفلوات والقفار ومواضع الاختبار والرحيل.',
      en: 'Vast wildernesses, caravans, and silent desert horizons.',
      id: 'Bentangan padang pasir luas, jalur kafilah, dan pengembaraan.',
      th: 'ผืนทะเลทรายอันกว้างใหญ่ เส้นทางคาราวาน และการเดินทางอันเงียบงัน',
    },
  },
  jinn: {
    key: 'jinn',
    label: { ar: 'الجن والعفاريت', en: 'Jinn & Spirits', id: 'Jin & Roh', th: 'ญินและวิญญาณ' },
    description: {
      ar: 'حكايات الجن والمردة والعوالم الخفية في المرويات الشعبية.',
      en: 'Accounts of jinn, trapped spirits, and unseen realms in classical lore.',
      id: 'Kisah tentang jin, marid, dan alam gaib dalam cerita rakyat klasik.',
      th: 'เรื่องราวของญินและโลกเร้นลับในคติชนโบราณ',
    },
  },
  treasure: {
    key: 'treasure',
    label: { ar: 'الكنوز', en: 'Treasure', id: 'Harta Karun', th: 'ขุมทรัพย์' },
    description: {
      ar: 'ذخائر الممالك القديمة وما تتركه من عبرة بعد رحيل أصحابها.',
      en: 'Fabled hoards of ancient kings that outlast mortal ambition.',
      id: 'Harta kerajaan masa lampau yang menjadi cermin kefanaan.',
      th: 'ทรัพย์สมบัติแห่งกษัตริย์โบราณที่เป็นบทเรียนเรื่องความไม่จีรัง',
    },
  },
  warning: {
    key: 'warning',
    label: { ar: 'عبرة وموعظة', en: 'Warning & Reflection', id: 'Peringatan & Hikmah', th: 'คติเตือนใจ' },
    description: {
      ar: 'نقوش وألواح تذكّر بعاقبة الغرور وزوال الملك.',
      en: 'Inscribed warnings reflecting on mortality, humility, and passing empires.',
      id: 'Prasasti peringatan tentang kesombongan, kefanaan, dan keruntuhan takhta.',
      th: 'จารึกเตือนสติถึงความไม่เที่ยงแห่งอำนาจและความเย่อหยิ่ง',
    },
  },
  ghoul: {
    key: 'ghoul',
    label: { ar: 'الغول والغولة', en: 'Ghoul & Ghoula', id: 'Ghul & Ghoula', th: 'ฆูลและกูลาห์' },
    description: {
      ar: 'حكايات الكائنات الليلية بين المشرق والمغرب وعلاقتها بالنداء والوحدة.',
      en: 'Desert and cistern-dwelling night creatures across Mashriqi and Maghrebi folklore.',
      id: 'Makhluk malam dalam cerita rakyat Arab dan Maghribi yang memanggil lewat suara akrab.',
      th: 'อมนุษย์ยามค่ำคืนในคติชนอาหรับและมัฆริบที่ล่อลวงด้วยเสียงเรียก',
    },
  },
  cistern: {
    key: 'cistern',
    label: { ar: 'الماجل والبئر', en: 'Cistern & Well', id: 'Waduk & Sumur', th: 'บ่อเก็บน้ำโบราณ' },
    description: {
      ar: 'خزانات المياه القديمة والماجل المغاربي بوصفها عتباتٍ للأسرار.',
      en: 'Ancient subterranean water cisterns (Majel) and wells where memory and myth endure.',
      id: 'Waduk batu bawah tanah (Majel) dan sumur tua sebagai ruang kisah rakyat.',
      th: 'บ่อเก็บน้ำหินโบราณและบ่อน้ำลึกอันเป็นประตูสู่โลกแห่งตำนาน',
    },
  },
  riddles: {
    key: 'riddles',
    label: { ar: 'الألغاز والذكاء', en: 'Riddles', id: 'Teka-Teki', th: 'ปริศนาคำทาย' },
    description: {
      ar: 'اختبارات الفطنة والبديهة الشعبية التي تحلّ العقد في الحكايات.',
      en: 'Folk riddles testing clarity of mind, empathy, and quick wit.',
      id: 'Ujian kecerdikan dan teka-teki rakyat yang membuka jalan keselamatan.',
      th: 'ปริศนาพื้นบ้านที่ทดสอบไหวพริบและความเข้าใจชีวิต',
    },
  },
  drought: {
    key: 'drought',
    label: { ar: 'سنة الجفاف', en: 'Drought', id: 'Kemarau', th: 'ภัยแล้ง' },
    description: {
      ar: 'أزمنة القحط والجدب التي تختبر تضامن القرى والذاكرة الجماعية.',
      en: 'Years of scarcity and parched soil that test community solidarity and compassion.',
      id: 'Masa kekeringan yang menguji solidaritas warga dan ingatan kolektif.',
      th: 'ปีแห่งความแห้งแล้งที่ทดสอบน้ำใจและความสามัคคีของชุมชน',
    },
  },
  courage: {
    key: 'courage',
    label: { ar: 'الشجاعة', en: 'Courage', id: 'Keberanian', th: 'ความกล้าหาญ' },
    description: {
      ar: 'مواجهة الخوف بثبات القلب والوفاء بالوعد.',
      en: 'Steadfast bravery grounded in empathy, honesty, and keeping one’s word.',
      id: 'Keberanian tenang yang bertumpu pada kasih sayang dan kesetiaan pada janji.',
      th: 'ความกล้าหาญที่ตั้งมั่นบนความเมตตาและการรักษาคำมั่นสัญญา',
    },
  },
  dam: {
    key: 'dam',
    label: { ar: 'السدّ والعمارة', en: 'Dam & Engineering', id: 'Bendungan', th: 'เขื่อนและชลประทาน' },
    description: {
      ar: 'هندسة المياه القديمة وحفظ السيول في الذاكرة العربية واليمنية.',
      en: 'Ancient waterworks and stone dams that turned desert valleys into gardens.',
      id: 'Rekayasa air dan bendungan kuno yang menyuburkan lembah gurun.',
      th: 'วิศวกรรมชลประทานโบราณและเขื่อนหินที่เปลี่ยนหุบเขาแห้งแล้งให้เป็นสวนอุดมสมบูรณ์',
    },
  },
  flood: {
    key: 'flood',
    label: { ar: 'الطوفان والسيل', en: 'Flood', id: 'Banjir Besar', th: 'มหาอุทกภัย' },
    description: {
      ar: 'حكايات السيول العارمة وتحوّل الديار بعد انهيار السدود.',
      en: 'Narratives of sudden deluges and landscapes transformed after water barriers break.',
      id: 'Kisah banjir bah yang mengubah wajah negeri setelah jebolnya penahan air.',
      th: 'เรื่องเล่าแห่งสายน้ำหลากที่เปลี่ยนแปลงชะตากรรมของบ้านเมืองหลังเขื่อนพังทลาย',
    },
  },
  gratitude: {
    key: 'gratitude',
    label: { ar: 'الشكر والنعمة', en: 'Gratitude', id: 'Syukur & Nikmat', th: 'ความกตัญญูและคุณค่า' },
    description: {
      ar: 'الوعي بحفظ النعم ورعايتها قبل زوالها في التراث الحكائي.',
      en: 'Reflections on stewardship, gratitude, and caring for blessings before they pass.',
      id: 'Renungan tentang rasa syukur dan menjaga nikmat sebelum sirna.',
      th: 'คติเตือนใจเรื่องการรู้คุณและการดูแลรักษาสิ่งล้ำค่าก่อนจะสูญหาย',
    },
  },
  migration: {
    key: 'migration',
    label: { ar: 'الهجرة والتفرّق', en: 'Migration', id: 'Migrasi & Diaspora', th: 'การอพยพพลัดถิ่น' },
    description: {
      ar: 'ارتحال القبائل وتفرّق الشعوب في الآفاق بحثاً عن أرضٍ جديدة.',
      en: 'Tribal migrations and historic dispersions across regions in search of new homes.',
      id: 'Perpindahan kabilah dan penyebaran kaum ke berbagai penjuru negeri.',
      th: 'การอพยพของชนเผ่าและการเดินทางสู่ดินแดนใหม่ในประวัติศาสตร์',
    },
  },
  loyalty: {
    key: 'loyalty',
    label: { ar: 'الوفاء', en: 'Loyalty', id: 'Kesetiaan', th: 'ความซื่อสัตย์' },
    description: {
      ar: 'حكايات الثبات على العهد وحفظ الذمام رغم الشدائد.',
      en: 'Accounts of unwavering fidelity and keeping one’s pledge under trial.',
      id: 'Kisah keteguhan memegang janji di tengah ujian berat.',
      th: 'เรื่องราวการรักษาคำมั่นสัญญาอย่างมั่นคงท่ามกลางบททดสอบ',
    },
  },
  trust: {
    key: 'trust',
    label: { ar: 'الأمانة', en: 'Trust', id: 'Amanah', th: 'การรักษาสัญญา' },
    description: {
      ar: 'صون الودائع والعهود في القيم العربية القديمة.',
      en: 'Safeguarding entrusted possessions and sacred pledges in classical lore.',
      id: 'Menjaga titipan dan kepercayaan dalam tradisi Arab klasik.',
      th: 'การปกป้องสิ่งที่ได้รับฝากไว้และความไว้วางใจในตำนานอาหรับโบราณ',
    },
  },
  honor: {
    key: 'honor',
    label: { ar: 'المروءة والشرف', en: 'Honor', id: 'Kehormatan', th: 'เกียรติยศ' },
    description: {
      ar: 'مكارم الأخلاق وحفظ الكرامة في المرويات التراثية.',
      en: 'Chivalry, noble conduct, and moral steadfastness across heritage tales.',
      id: 'Kemuliaan akhlak dan keteguhan kehormatan dalam kisah warisan.',
      th: 'คุณธรรมอันสูงส่งและเกียรติยศในเรื่องเล่าโบราณ',
    },
  },
  siege: {
    key: 'siege',
    label: { ar: 'الحصار', en: 'Siege', id: 'Pengepungan', th: 'การปิดล้อม' },
    description: {
      ar: 'مواقف الصمود في الحصون والقلاع المحاصَرة.',
      en: 'Moments of resilience behind besieged fortress walls.',
      id: 'Ketangguhan di balik dinding benteng yang terkepung.',
      th: 'การยืนหยัดหลังกำแพงป้อมปราการที่ถูกปิดล้อม',
    },
  },
  'pre-islamic': {
    key: 'pre-islamic',
    label: { ar: 'الجاهلية', en: 'Pre-Islamic Arabia', id: 'Arab Pra-Islam', th: 'ยุคก่อนอิสลาม' },
    description: {
      ar: 'أخبار العرب وشعرهم وأيامهم قبل الإسلام.',
      en: 'Traditions, poetry, and accounts of pre-Islamic Arabia.',
      id: 'Kisah, syair, dan tradisi Jazirah Arab pra-Islam.',
      th: 'เรื่องราว บทกวี และเหตุการณ์ในคาบสมุทรอาหรับยุคก่อนอิสลาม',
    },
  },
  الكبرياء: {
    key: 'الكبرياء',
    label: { ar: 'الكبرياء', en: 'Pride', id: 'Keangkuhan & Harga Diri', th: 'ความหยิ่งทระนง' },
    description: {
      ar: 'حين يختلط العزّ بالكبرياء فيبدّل مجرى القبائل والعلاقات.',
      en: 'When dignity turns into unbending pride and reshapes tribal destiny.',
      id: 'Ketika kehormatan berubah menjadi kesombongan yang memicu pertikaian.',
      th: 'เมื่อศักดิ์ศรีแปรเปลี่ยนเป็นความหยิ่งทระนงและจุดชนวนความขัดแย้ง',
    },
  },
  الجوار: {
    key: 'الجوار',
    label: { ar: 'الجوار', en: 'Protection Covenant', id: 'Jaminan Perlindungan', th: 'พันธะการคุ้มครอง' },
    description: {
      ar: 'حرمة الجار والمستجير في أعراف العرب قبل الإسلام.',
      en: 'The sacred bond of sanctuary and protection in pre-Islamic Arab custom.',
      id: 'Kehormatan melindungi tamu dan tetangga dalam adat Arab klasik.',
      th: 'พันธะศักดิ์สิทธิ์ในการคุ้มครองแขกและผู้มาขอพึ่งพิงในประเพณีอาหรับโบราณ',
    },
  },
  الثأر: {
    key: 'الثأر',
    label: { ar: 'الثأر', en: 'Vengeance', id: 'Balas Dendam', th: 'การล้างแค้น' },
    description: {
      ar: 'سلسلة الثأر المتواصل التي حوّلت خصومةً واحدة إلى حرب طويلة.',
      en: 'Cycles of blood vengeance turning a single wound into decades of strife.',
      id: 'Lingkaran pembalasan dendam yang memperpanjang konflik antarkabilah.',
      th: 'วังวนแห่งการล้างแค้นที่แปรเปลี่ยนบาดแผลหนึ่งให้เป็นสงครามยาวนาน',
    },
  },
  حرب_البسوس: {
    key: 'حرب_البسوس',
    label: { ar: 'حرب البسوس', en: 'War of al-Basus', id: 'Perang Al-Basus', th: 'สงครามอัลบะซูส' },
    description: {
      ar: 'أشهر أيام العرب وحروبهم في الجاهلية بين تغلب وبكر بن وائل.',
      en: 'The famed prolonged conflict between Taghlib and Bakr ibn Wa’il.',
      id: 'Perang berkepanjangan paling terkenal antara Taghlib dan Bakr bin Wail.',
      th: 'สงครามระหว่างเผ่าตะฆลิบและบักร์ อิบน์ วาอิล ที่ยืดเยื้อยาวนานที่สุดเรื่องหนึ่ง',
    },
  },
  تغلب_وبكر: {
    key: 'تغلب_وبكر',
    label: { ar: 'تغلب وبكر', en: 'Taghlib & Bakr', id: 'Taghlib & Bakr', th: 'ตะฆลิบและบักร์' },
    description: {
      ar: 'أبناء وائل الذين جمعتهم القرابة وفرّقتهم وقائع حرب البسوس.',
      en: 'Sister tribes of Banu Wa’il torn apart by the War of al-Basus.',
      id: 'Dua kabilah serumpun Bani Wail yang terpecah oleh Perang Al-Basus.',
      th: 'สองเผ่าพี่น้องแห่งบนูวาอิลที่แตกแยกกันในสงครามอัลบะซูส',
    },
  },
};

const LEGACY_LAT_LNG: Record<string, { lat: number; lng: number }> = {
  'myth-ghul': { lat: 24.71, lng: 46.67 },
  'myth-anqa': { lat: 29.5, lng: 51.0 },
  'myth-irm': { lat: 18.25, lng: 53.65 },
  'myth-allat': { lat: 21.2703, lng: 40.4154 },
  'myth-jinn': { lat: 26.15, lng: 43.95 },
  'myth-aluzza': { lat: 21.62, lng: 40.15 },
  'myth-manat': { lat: 22.38, lng: 39.15 },
  'myth-hubal': { lat: 21.42, lng: 39.83 },
  'myth-wadd': { lat: 29.81, lng: 39.87 },
  'myth-suwa': { lat: 21.95, lng: 40.05 },
  'myth-yaghuth': { lat: 15.65, lng: 44.32 },
  'myth-yauq': { lat: 15.88, lng: 43.92 },
  'myth-nasr': { lat: 14.35, lng: 44.65 },
  'myth-saqlaba': { lat: 23.1, lng: 45.2 },
  'myth-nasanis': { lat: 23.8, lng: 46.1 },
  'myth-marid': { lat: 20.5, lng: 38.2 },
  'myth-ifrit': { lat: 16.5, lng: 45.8 },
  'myth-qutrub': { lat: 30.3, lng: 35.4 },
  'myth-hama': { lat: 25.4, lng: 45.5 },
  'myth-sad': { lat: 25.9, lng: 44.1 },
  'myth-val_waqwaq': { lat: 6.2, lng: 73.1 },
  'myth-qaf': { lat: 36.1, lng: 52.1 },
  'myth-city_copper': { lat: 31.1, lng: -4.0 },
  'myth-zarqa-al-yamama': { lat: 24.15, lng: 47.3 },
  'myth-khanafir-al-himyari': { lat: 14.2, lng: 44.4 },
  'myth-al-afa-al-jurhumi': { lat: 17.49, lng: 44.13 },
  'myth-arraf-al-yamama': { lat: 24.12, lng: 47.25 },
  'myth-arraf-najd': { lat: 25.3, lng: 44.8 },
  'myth-sawad-ibn-qarib': { lat: 19.95, lng: 41.45 },
  'myth-sajah-bint-al-harith': { lat: 34.4, lng: 43.8 },
  'myth-fatima-bint-murr': { lat: 21.42, lng: 39.83 },
  'myth-musaylima-ibn-habib': { lat: 24.63, lng: 46.71 },
  'myth-tulayha-ibn-khuwaylid': { lat: 26.48, lng: 42.12 },
  'myth-al-aswad-al-ansi': { lat: 15.37, lng: 44.19 },
  'myth-amr-ibn-barraq': { lat: 16.9, lng: 43.9 },
  'myth-abu-khirash-al-hudhali': { lat: 21.15, lng: 40.35 },
  'myth-malik-ibn-al-rayb': { lat: 25.8, lng: 45.4 },
  'myth-hajiz-al-azdi': { lat: 19.8, lng: 41.5 },
  'myth-qays-ibn-al-haddadiyya': { lat: 21.35, lng: 39.95 },
  'myth-sakhr-al-ghayy-al-hudhali': { lat: 21.2, lng: 40.45 },
  'lf-dhul-qarnayn': { lat: 38.5, lng: 48.2 },
  'lf-sinbad': { lat: 30.51, lng: 47.82 },
  'lf-ibn-battuta': { lat: 35.76, lng: -5.83 },
  'myth-juha': { lat: 33.31, lng: 44.36 },
  'myth-harut_marut': { lat: 32.54, lng: 44.42 },
  'myth-malik': { lat: 32.0, lng: 45.1 },
  'myth-kahana': { lat: 31.9, lng: 44.3 },
  'myth-wad_abqar': { lat: 25.1, lng: 42.9 },
};

function inferRegionCoords(myth: MythEntry): { lat: number; lng: number } {
  const direct = LEGACY_LAT_LNG[myth.id] ?? LEGACY_LAT_LNG[resolveCanonicalId(myth.id)];
  if (direct) return direct;
  const r = `${myth.region ?? ''} ${myth.name ?? ''}`;
  if (r.includes('اليمن') || r.includes('مأرب') || r.includes('حضرموت')) return { lat: 15.5, lng: 44.5 };
  if (r.includes('مكة') || r.includes('الحجاز') || r.includes('الطائف')) return { lat: 21.45, lng: 39.85 };
  if (r.includes('بابل') || r.includes('العراق') || r.includes('بغداد')) return { lat: 33.1, lng: 44.4 };
  if (r.includes('الشام') || r.includes('تدمر') || r.includes('البتراء')) return { lat: 33.5, lng: 36.3 };
  if (r.includes('المغرب') || r.includes('طنجة') || r.includes('الأندلس')) return { lat: 34.0, lng: -5.0 };
  if (r.includes('مصر')) return { lat: 30.04, lng: 31.23 };
  // Slight deterministic spread within Arabian Peninsula
  let hash = 0;
  for (let i = 0; i < myth.id.length; i += 1) {
    hash = (hash * 31 + myth.id.charCodeAt(i)) % 1000;
  }
  return {
    lat: 18 + (hash % 12),
    lng: 39 + ((hash >> 3) % 14),
  };
}

function inferContentType(myth: MythEntry): ContentType {
  const id = myth.id;
  if (
    id.includes('qaf') ||
    id.includes('faluk') ||
    id.includes('zuhal') ||
    id.includes('suhayl') ||
    id.includes('thurayya') ||
    id.includes('anwaa') ||
    id.includes('bahr_zulumat')
  ) {
    return 'cosmology';
  }
  if (myth.category === 'gods' || myth.category === 'creatures' || myth.category === 'seers') {
    return 'myth';
  }
  if (myth.category === 'rituals' || myth.category === 'places') {
    return 'folklore';
  }
  if (myth.category === 'heroes' || myth.category === 'sa3aleek' || myth.category === 'kings' || myth.category === 'personalities') {
    return 'story';
  }
  return 'myth';
}

function buildLocalizedLegacyItem(rawMyth: MythEntry): ContentItem {
  const arLoc = getLocalizedEntry(rawMyth, 'ar');
  const enLoc = getLocalizedEntry(rawMyth, 'en');
  const idLoc = getLocalizedEntry(rawMyth, 'id');
  const thLoc = getLocalizedEntry(rawMyth, 'th');

  const coords = inferRegionCoords(rawMyth);
  const firstSource: MythSource | undefined = rawMyth.sources?.[0];
  const enSource: MythSource | undefined = enLoc.sources?.[0];
  const idSource: MythSource | undefined = idLoc.sources?.[0];
  const thSource: MythSource | undefined = thLoc.sources?.[0];

  const linkedCreatures = CREATURES_CATALOG.filter(
    (c) => c.storyIds.includes(rawMyth.id) || c.legacyMythId === rawMyth.id
  ).map((c) => c.id);

  const normalizedImage =
    typeof rawMyth.heroImage === 'string' && rawMyth.heroImage.trim()
      ? rawMyth.heroImage.startsWith('/')
        ? rawMyth.heroImage
        : `/${rawMyth.heroImage}`
      : '';

  return {
    id: rawMyth.id,
    type: inferContentType(rawMyth),
    culture: 'arabian',
    region: {
      lat: coords.lat,
      lng: coords.lng,
      label: {
        ar: arLoc.region || 'شبه الجزيرة العربية',
        en: enLoc.region || arLoc.region || 'Arabian Peninsula',
        id: idLoc.region || enLoc.region || arLoc.region || 'Jazirah Arab',
        th: thLoc.region || enLoc.region || arLoc.region || 'คาบสมุทรอาหรับ',
      },
    },
    tags: [
      ...(Array.isArray(rawMyth.tags) && rawMyth.tags.length > 0 ? rawMyth.tags : ['خرافي']),
      ...(rawMyth.id === 'myth-juha' ? ['wisdom_wit', 'sky_water'] : []),
    ],
    title: {
      ar: arLoc.name,
      en: enLoc.name || arLoc.name,
      id: idLoc.name || enLoc.name || arLoc.name,
      th: thLoc.name || enLoc.name || arLoc.name,
    },
    summary: {
      ar: arLoc.summary || '',
      en: enLoc.summary || arLoc.summary || '',
      id: idLoc.summary || enLoc.summary || arLoc.summary || '',
      th: thLoc.summary || enLoc.summary || arLoc.summary || '',
    },
    text: {
      ar: Array.isArray(arLoc.body) ? arLoc.body : [],
      en: Array.isArray(enLoc.body) && enLoc.body.length > 0 ? enLoc.body : arLoc.body || [],
      id: Array.isArray(idLoc.body) && idLoc.body.length > 0 ? idLoc.body : arLoc.body || [],
      th: Array.isArray(thLoc.body) && thLoc.body.length > 0 ? thLoc.body : arLoc.body || [],
    },
    source: {
      title: {
        ar: firstSource?.title || 'مصادر التراث العربي الكلاسيكي',
        en: enSource?.title || firstSource?.title || 'Classical Arabic Heritage Sources',
        id: idSource?.title || enSource?.title || firstSource?.title || 'Sumber Warisan Arab Klasik',
        th: thSource?.title || enSource?.title || firstSource?.title || 'เอกสารมรดกอาหรับคลาสสิก',
      },
      author: {
        ar: firstSource?.author || 'مؤرخو الأدب والتراث',
        en: enSource?.author || firstSource?.author || 'Classical Chroniclers',
        id: idSource?.author || enSource?.author || firstSource?.author || 'Sejarawan Klasik',
        th: thSource?.author || enSource?.author || firstSource?.author || 'นักประวัติศาสตร์คลาสสิก',
      },
      year: firstSource?.year,
    },
    image: normalizedImage,
    entityIds:
      Array.isArray(rawMyth.entityIds) && rawMyth.entityIds.length > 0
        ? rawMyth.entityIds
        : rawMyth.entityId
        ? [rawMyth.entityId]
        : undefined,
    creatureIds: linkedCreatures.length > 0 ? linkedCreatures : undefined,
    legacyCategory: rawMyth.category,
    isPublicDomain: false,
    isPremium: Boolean(rawMyth.isPremium),
    requiredSubscription: rawMyth.requiredSubscription,
    isAvailable: rawMyth.isAvailable ?? true,
  };
}

const RAW_MODULAR_STORY_SUMMARIES: ContentItem[] = [
  {
    id: 'sinbad',
    type: 'story',
    culture: 'Arabic / One Thousand and One Nights',
    region: {
      lat: 30.5085,
      lng: 47.7804,
      label: {
        ar: 'البصرة وبغداد — الخليج العربي',
        en: 'Basra & Baghdad',
        id: 'Basra & Baghdad',
        th: 'บัสราและแบกแดด',
      },
    },
    tags: ['voyage', 'sea', 'adventure', 'monsters'],
    title: {
      ar: 'السندباد البحري',
      en: 'Sinbad the Sailor',
      id: 'Sinbad si Pelaut',
      th: 'ซินแบดนักเดินเรือ',
    },
    summary: {
      ar: 'السندباد الحمّال يلتقي السندباد البحري في بغداد، وتبدأ الرحلة الأولى من البصرة نحو الجزيرة التي كانت حوتاً ومملكة مِهرجان.',
      en: 'Sinbad the Porter meets Sinbad the Sailor in Baghdad, opening the first voyage from Basra to the whale-island and the Kingdom of Mihrajan.',
      id: 'Sinbad si Pengangkut bertemu Sinbad si Pelaut di Baghdad, membuka pelayaran pertama dari Basra menuju pulau paus dan Kerajaan Mihrajan.',
      th: 'ซินแบดคนหาบของพบซินแบดนักเดินเรือในแบกแดด เปิดฉากการเดินทางแรกจากบัสราสู่เกาะปลาวาฬและอาณาจักรมิหราจัน',
    },
    text: {
      ar: SINBAD_SEARCH_PARAGRAPHS,
      en: [],
      id: [],
      th: [],
    },
    source: {
      title: {
        ar: 'ألف ليلة وليلة — حكايات السندباد البحري',
        en: 'One Thousand and One Nights — Voyages of Sinbad',
        id: 'Seribu Satu Malam — Pelayaran Sinbad',
        th: 'อาหรับราตรี — การเดินทางของซินแบด',
      },
      author: {
        ar: 'التراث العربي الكلاسيكي',
        en: 'Classical Arabic Heritage',
        id: 'Warisan Arab Klasik',
        th: 'มรดกวรรณกรรมอาหรับคลาสสิก',
      },
      year: '9th–10th CE',
    },
    image: '/images/entities/sinbad.webp',
    entityIds: [
      'sinbad',
      'rukh',
      'baghdad',
      'whale-island',
      'sea-stallion',
      'mihrajan-kingdom',
      'basra',
      'valley-of-diamonds',
      'valley-serpents',
      'old-man-of-the-sea',
      'serendib',
    ],
    legacyCategory: 'heroes',
    isPublicDomain: true,
    isAvailable: true,
  },
  {
    id: 'antarah',
    type: 'story',
    culture: 'arabian',
    region: {
      lat: 27.5,
      lng: 41.7,
      label: {
        ar: 'ديار بني عبس — نجد',
        en: 'Lands of Banu Abs (Najd)',
        id: 'Tanah Bani Abs (Najd)',
        th: 'ดินแดนบนูอับส์ (นัจญด์)',
      },
    },
    tags: ['تاريخ', 'خرافي'],
    title: {
      ar: 'عنترة بن شدّاد',
      en: 'Antarah ibn Shaddad',
      id: 'Antarah bin Syaddad',
      th: 'อันตะเราะฮ์ อิบน์ ชัดดาด',
    },
    summary: {
      ar: 'سيرة الفارس والشاعر عنترة بن شدّاد العبسي: من العبودية ورعي الإبل في ديار بني عبس إلى الحرية والمجد وحب عبلة.',
      en: 'The heroic saga of Antarah ibn Shaddad al-Absi: from bondage and tending camels in Banu Abs to freedom, chivalry, and Abla.',
      id: 'Kisah kepahlawanan Antarah bin Syaddad al-Absi: dari perbudakan di tanah Bani Abs menuju kemerdekaan, kehormatan, dan Abla.',
      th: 'มหากาพย์วีรบุรุษแห่งอันตะเราะฮ์ อิบน์ ชัดดาด: จากทาสผู้เลี้ยงอูฐสู่เสรีภาพ เกียรติยศ และความรักต่ออับลา',
    },
    text: {
      ar: ANTARAH_SEARCH_PARAGRAPHS,
      en: [],
      id: [],
      th: [],
    },
    source: {
      title: {
        ar: 'سيرة عنترة بن شدّاد وديوانه',
        en: 'Sirat Antarah & Diwan',
        id: 'Sirat Antarah & Diwan',
        th: 'ซีเราะฮ์อันตะเราะฮ์และดีวาน',
      },
      author: {
        ar: 'شعر موثّق وسيرة شعبية',
        en: 'Classical Arabic Heritage',
        id: 'Warisan Arab Klasik',
        th: 'มรดกวรรณกรรมอาหรับคลาสสิก',
      },
      year: '6th CE',
    },
    image: '/images/entities/antarah.webp',
    entityIds: [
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
    ],
    legacyCategory: 'heroes',
    isPublicDomain: true,
    isPremium: true,
    requiredSubscription: 'premium_monthly',
    isAvailable: true,
  },
  {
    id: 'city-of-brass',
    type: 'folklore',
    culture: 'Arabic (One Thousand and One Nights)',
    region: {
      lat: 25.0,
      lng: -5.0,
      label: {
        ar: 'موقع أسطوري تقريبي',
        en: 'Approximate Legendary Location',
        id: 'Lokasi Legendaris Perkiraan',
        th: 'ตำแหน่งในตำนานโดยประมาณ',
      },
    },
    tags: ['lost-city', 'desert', 'jinn', 'treasure', 'warning'],
    title: {
      ar: 'مدينة النحاس',
      en: 'The City of Brass',
      id: 'Kota Tembaga',
      th: 'เมืองทองเหลือง',
    },
    summary: {
      ar: 'رحلة موسى بن نصير والشيخ عبد الصمد من القيروان عبر الصحراء الكبرى: من الفارس الحجري والجنّي المحبوس في العمود الأسود إلى أسوار مدينة النحاس الصامتة ولوح الملكة تدمر.',
      en: 'Musa ibn Nusayr and Sheikh Abd al-Samad journey from Qayrawan across the Sahara—past the Stone Horseman and the Jinni in the black pillar to the silent walls of brass and Queen Tadmur’s tablet.',
      id: 'Ekspedisi Musa bin Nusayr dan Syekh Abdus Samad dari Qairawan melintasi gurun—melewati Penunggang Kuda Batu dan Jin di tiang hitam menuju Kota Tembaga dan prasasti Ratu Tadmur.',
      th: 'การเดินทางของมูซา อิบน์ นุศ็อยร์ และชัยค์ อับดุลซอมาดจากกอยร็อวานข้ามทะเลทราย—ผ่านอัศวินหินและญินในเสาดำสู่กำแพงทองเหลืองอันเงียบงันและแผ่นจารึกของราชินีทัดมูร์',
    },
    text: {
      ar: CITY_OF_BRASS_SEARCH_PARAGRAPHS,
      en: [],
      id: [],
      th: [],
    },
    source: {
      title: {
        ar: 'حكاية من ألف ليلة وليلة (إعادة صياغة أصلية)',
        en: 'A Tale from One Thousand and One Nights (Original Retelling)',
        id: 'Kisah dari Seribu Satu Malam (Penulisan Ulang Asli)',
        th: 'นิทานจากพันหนึ่งราตรี (เรียบเรียงใหม่ฉบับดั้งเดิม)',
      },
      author: {
        ar: 'التراث الشعبي العربي',
        en: 'Classical Arabic Folklore',
        id: 'Cerita Rakyat Arab Klasik',
        th: 'คติชนอาหรับคลาสสิก',
      },
      year: '9th–10th CE',
    },
    image: '/images/entities/city-of-brass.webp',
    entityIds: [
      'musa-ibn-nusayr',
      'sheikh-abd-al-samad',
      'stone-horseman',
      'pillar-jinn',
      'city-of-brass',
      'queen-tadmur',
    ],
    legacyCategory: 'places',
    isPublicDomain: true,
    isAvailable: true,
  },
  {
    id: 'zohra-and-the-ghoula',
    type: 'folklore',
    culture: 'Maghrebi (Tunisia)',
    region: {
      lat: 34.74,
      lng: 10.76,
      label: {
        ar: 'قرية خيالية على الساحل التونسي',
        en: 'Fictional village on the Tunisian coast',
        id: 'Desa fiktif di pesisir Tunisia',
        th: 'หมู่บ้านสมมติบนชายฝั่งตูนิเซีย',
      },
    },
    tags: ['ghoul', 'cistern', 'riddles', 'drought', 'courage'],
    title: {
      ar: 'زهرة والغولة',
      en: 'Zohra and the Ghoula',
      id: 'Zohra dan Sang Ghoula',
      th: 'ซอห์ราและกูลาห์',
    },
    summary: {
      ar: 'في قرية أمّ الزيتون زمن الجفاف، تنزل زهرة إلى الماجل القديم لاسترداد اسم أخيها سليم من الغولة، فتواجه ثلاثة ألغاز وتكتشف حكاية ضاوية.',
      en: 'In the olive-grove village of Umm al-Zaytun during a bitter drought, twelve-year-old Zohra descends into the old stone cistern to reclaim her little brother’s stolen name from the Ghoula through three riddles and quiet compassion.',
      id: 'Di desa pesisir Umm al-Zaitun saat kemarau panjang, Zohra menuruni waduk batu tua (Majel) demi merebut kembali nama adiknya dari Sang Ghoula melalui tiga teka-teki dan janji yang setia.',
      th: 'ในหมู่บ้านริมชายฝั่งอุมมุซซัยตูนยามแห้งแล้ง ซอห์ราไต่ลงสู่บ่อเก็บน้ำโบราณเพื่อทวงคืนชื่อของน้องชายจากกูลาห์ด้วยปริศนาสามข้อและความเห็นใจ',
    },
    text: {
      ar: ZOHRA_SEARCH_PARAGRAPHS,
      en: [],
      id: [],
      th: [],
    },
    source: {
      title: {
        ar: 'حكاية على روح الفلكلور المغاربي (صياغة أصلية)',
        en: 'A Tale in the Spirit of Maghrebi Folklore (Original Composition)',
        id: 'Kisah Bergaya Cerita Rakyat Maghribi (Karya Asli)',
        th: 'นิทานตามจิตวิญญาณคติชนมัฆริบ (ประพันธ์ขึ้นใหม่)',
      },
      author: {
        ar: 'صياغة تراثية مغاربية',
        en: 'Maghrebi Folklore Inspiration',
        id: 'Inspirasi Cerita Rakyat Maghribi',
        th: 'แรงบันดาลใจจากคติชนมัฆริบ',
      },
      year: '2026',
    },
    image: '/images/stories/zohra-and-the-ghoula.webp',
    entityIds: ['umm-al-zaytoun-village', 'old-cistern', 'ghoula', 'jars-of-names', 'zohra'],
    legacyCategory: 'creatures',
    isPublicDomain: true,
    isAvailable: true,
  },
  {
    id: 'saba-marib',
    type: 'folklore',
    culture: 'Arabic (South Arabia)',
    region: {
      lat: 15.4682,
      lng: 45.3256,
      label: {
        ar: 'مأرب (موقع حقيقي)',
        en: 'Marib (Real Historical Site)',
        id: 'Marib (Situs Bersejarah Asli)',
        th: 'มาริบ (สถานที่จริงทางประวัติศาสตร์)',
      },
    },
    tags: ['lost-city', 'dam', 'flood', 'gratitude', 'migration'],
    title: {
      ar: 'سبأ ومأرب',
      en: 'Saba and the Marib Dam',
      id: 'Saba dan Bendungan Marib',
      th: 'สะบะอ์และเขื่อนมาริบ',
    },
    summary: {
      ar: 'قصة مملكة سبأ وجنّتيها في مأرب، ونبوءة طريفة الكاهنة برؤية عمرو بن عامر للجرذ في السدّ، ثم سيل العرم وتفرّق القبائل أيدي سبأ.',
      en: 'The chronicle of Saba and its two lush gardens at Marib: Tarifa the Seeress’s warning, Amr ibn Amir spotting the rat in the dam wall, the Flood of al-Arim, and the dispersion of the tribes.',
      id: 'Kisah Kerajaan Saba dan dua kebun subur di Marib: mimpi Tarifah sang Peramal, Amr bin Amir melihat tikus bendungan, banjir Al-‘Arim, hingga berpencarnya suku-suku Saba.',
      th: 'เรื่องเล่าแห่งอาณาจักรสะบะอ์และสวนสองฝั่งที่มาริบ คำทำนายของตะรีฟะฮ์ อัมร์ บิน อามิรกับหนูแห่งเขื่อน อุทกภัยอัลอะริม และการกระจัดกระจายของชนเผ่า',
    },
    text: {
      ar: SABA_MARIB_SEARCH_PARAGRAPHS,
      en: [],
      id: [],
      th: [],
    },
    source: {
      title: {
        ar: 'آيات سورة سبأ (15-16)، وروايات تراثية في كتب الأخبار (تختلف في تفاصيلها)؛ وسد مأرب موقع أثري حقيقي في اليمن',
        en: 'Verses from Surah Saba (34:15–16) and traditional chronicles (varying in detail); the Marib Dam is a real archaeological site in Yemen',
        id: 'Ayat Surah Saba’ (15–16) dan riwayat tradisi dalam kitab akhbar; Bendungan Marib adalah situs arkeologi nyata di Yaman',
        th: 'โองการจากซูเราะฮ์สะบะอ์ (15-16) และบันทึกทางประวัติศาสตร์ (มีรายละเอียดต่างกัน) โดยเขื่อนมาริบเป็นโบราณสถานจริงในเยเมน',
      },
      author: {
        ar: 'القرآن الكريم وكتب الأخبار التراثية',
        en: 'Noble Qur’an & Classical Arabic Chronicles',
        id: 'Al-Qur’an & Kitab Akhbar Klasik',
        th: 'อัลกุรอานและบันทึกประวัติศาสตร์อาหรับ',
      },
      year: 'Classical Heritage',
    },
    image: '/images/stories/saba-marib.webp',
    entityIds: [
      'civ-saba',
      'marib-dam',
      'balqis',
      'awwam-temple',
      'incense-road',
      'amr-ibn-muzayqiya',
      'tarifa-the-seeress',
      'the-dam-rat',
      'great-flood-of-arim',
      'saba-dispersal',
    ],
    legacyCategory: 'places',
    isPublicDomain: true,
    isAvailable: true,
  },
  {
    id: 'samawal',
    type: 'story',
    culture: 'Arabic (Pre-Islamic Arabia, Tayma)',
    region: {
      lat: 27.628,
      lng: 38.544,
      label: {
        ar: 'تيماء (موقع حقيقي)',
        en: 'Tayma (Real Historical Site)',
        id: 'Tayma (Situs Bersejarah Asli)',
        th: 'ไตมา (สถานที่จริงทางประวัติศาสตร์)',
      },
    },
    tags: ['loyalty', 'trust', 'honor', 'siege', 'pre-islamic'],
    title: {
      ar: 'السموأل بن عادياء',
      en: "Samaw'al ibn Adiya",
      id: "Samau'al bin 'Adiya",
      th: 'สะมะวัล อิบน์ อะดียา',
    },
    summary: {
      ar: 'قصة السموأل بن عاديا في حصن الأبلق بتيماء وحفظه لأمانة دروع امرئ القيس أمام حصار الحارث بن أبي شمر الغسّاني حتى صار مثلاً في الوفاء. (ملاحظة: تيماء موقع حقيقي، أما الموضع الدقيق لحصن الأبلق فغير محدد على وجه اليقين).',
      en: "The story of Samaw'al ibn Adiya at the Fortress of al-Ablaq in Tayma, guarding Imru' al-Qais's entrusted armor through siege. (Note: Tayma is a real oasis, while the exact spot of al-Ablaq is uncertain.)",
      id: "Kisah Samau'al bin 'Adiya di Benteng Al-Ablaq, Tayma, yang menjaga baju zirah amanah Imru' al-Qais meski dikepung. (Catatan: Tayma situs nyata, sedangkan lokasi pasti Al-Ablaq belum dipastikan.)",
      th: 'เรื่องราวของสะมะวัล อิบน์ อะดียา ณ ป้อมอัลอับลักในไตมา ผู้รักษาเกราะที่อิมรุอุลก็อยส์ฝากไว้จนเป็นตำนานแห่งความซื่อสัตย์ (หมายเหตุ: ไตมาเป็นสถานที่จริง แต่ตำแหน่งแน่ชัดของป้อมอัลอับลักยังไม่เป็นที่ยืนยัน)',
    },
    text: {
      ar: SAMAWAL_SEARCH_PARAGRAPHS,
      en: [],
      id: [],
      th: [],
    },
    source: {
      title: {
        ar: 'روايات من كتب الأدب والأخبار القديمة (تختلف في بعض التفاصيل)؛ وتيماء موقع أثري حقيقي في شمال الحجاز',
        en: 'Accounts from classical Arabic literature and chronicles (varying in some details); Tayma is a real archaeological site in northern Hijaz',
        id: 'Riwayat dari kitab sastra dan sejarah Arab klasik (berbeda dalam sejumlah rincian); Tayma adalah situs arkeologi nyata di Hijaz utara',
        th: 'เรื่องเล่าจากวรรณกรรมและบันทึกประวัติศาสตร์อาหรับโบราณ (แตกต่างกันในบางรายละเอียด) โดยไตมาเป็นโบราณสถานจริงในฮิญาซตอนเหนือ',
      },
      author: {
        ar: 'كتب الأدب والأخبار التراثية',
        en: 'Classical Arabic Literature & Chronicles',
        id: 'Sastra & Kitab Akhbar Klasik',
        th: 'วรรณกรรมและพงศาวดารอาหรับโบราณ',
      },
      year: 'Pre-Islamic Heritage',
    },
    image: '/images/stories/samawal.webp',
    entityIds: [
      'tayma',
      'al-ablaq-fortress',
      'al-samawal',
      'imru-al-qais',
      'trusted-armor',
      'al-harith-ibn-abi-shamir',
    ],
    legacyCategory: 'kings',
    isPublicDomain: true,
    isAvailable: true,
  },
  {
    id: 'amr',
    type: 'story',
    culture: 'arabian',
    region: {
      lat: 24.487,
      lng: 39.596,
      label: {
        ar: 'الخندق — المدينة المنورة',
        en: 'The Trench — Madinah',
        id: 'Khandaq — Madinah',
        th: 'สนามเพลาะคานดัก — มะดีนะฮ์',
      },
    },
    tags: ['تاريخ'],
    title: {
      ar: 'عمرو بن عبد ودّ',
      en: 'Amr ibn Abd Wudd',
      id: 'Amr bin Abd Wudd',
      th: 'อัมร์ อิบน์ อับด์วุดด',
    },
    summary: {
      ar: 'قصة عمرو بن عبد ودّ العامري يوم الخندق: حفر الخندق بمشورة سلمان الفارسي، واقتحام فرسان قريش، ومبارزة عليّ بن أبي طالب.',
      en: 'The historical account of Amr ibn Abd Wudd at the Battle of the Trench: Salman al-Farisi’s defensive trench, the cavalry breach, and the duel with Ali ibn Abi Talib.',
      id: 'Kisah sejarah Amr bin Abd Wudd pada Perang Khandaq: strategi parit Salman al-Farisi, penyeberangan kavaleri Quraisy, dan duel melawan Ali bin Abi Thalib.',
      th: 'เรื่องราวทางประวัติศาสตร์ของอัมร์ อิบน์ อับด์วุดด ในสงครามสนามเพลาะ กลยุทธ์การขุดสนามเพลาะของซัลมาน อัลฟาริซี และการดวลกับอะลี อิบน์ อะบีฏอลิบ',
    },
    text: {
      ar: AMR_SEARCH_PARAGRAPHS,
      en: [],
      id: [],
      th: [],
    },
    source: {
      title: {
        ar: 'كتب السيرة والمغازي (ابن هشام، الواقدي، ابن سعد)',
        en: 'Classical Sirah & Maghazi Chronicles (Ibn Hisham, al-Waqidi, Ibn Sa‘d)',
        id: 'Kitab Sirah & Maghazi Klasik (Ibnu Hisyam, al-Waqidi, Ibnu Sa‘d)',
        th: 'บันทึกซีเราะฮ์และมะฆอซีคลาสสิก (อิบน์ ฮิชาม, อัลวาดี, อิบน์ สะอด์)',
      },
      author: {
        ar: 'كتب السيرة النبوية والتاريخ',
        en: 'Classical Sirah & Historical Chronicles',
        id: 'Sumber Sirah & Sejarah Klasik',
        th: 'แหล่งข้อมูลซีเราะฮ์และประวัติศาสตร์คลาสสิก',
      },
      year: '5 AH / 627 CE',
    },
    image: '/images/stories/amr.webp',
    entityIds: [
      'amr-ibn-abd-wudd',
      'khandaq',
      'salman-al-farisi',
      'ali-ibn-abi-talib',
      'dhu-al-fiqar',
      'hind-bint-athatha',
    ],
    legacyCategory: 'heroes',
    isPublicDomain: true,
    isPremium: false,
    isAvailable: true,
  },
  {
    id: 'kulayb-wail',
    type: 'story',
    culture: 'arabian',
    region: {
      lat: 26.2,
      lng: 43.6,
      label: {
        ar: 'نجد وشبه الجزيرة العربية (تقريبي)',
        en: 'Najd and the Arabian Peninsula (approximate)',
        id: 'Najd dan Jazirah Arab (perkiraan)',
        th: 'นัจญด์และคาบสมุทรอาหรับ (โดยประมาณ)',
      },
    },
    tags: ['الكبرياء', 'الجوار', 'الثأر', 'حرب_البسوس', 'تغلب_وبكر'],
    title: {
      ar: 'كليب وائل وحرب البسوس',
      en: "Kulayb Wa'il and the War of al-Basus",
      id: 'Kulaib Wail dan Perang Al-Basus',
      th: 'คุลัยบ์ วาอิล และสงครามอัลบะซูส',
    },
    summary: {
      ar: 'قصة كليب بن ربيعة التغلبي وحماه وناقة سراب وطعنة جسّاس بن مرّة التي أشعلت حرب البسوس بين تغلب وبكر بن وائل.',
      en: "The story of Kulayb ibn Rabi'ah, his protected pasture, the camel Sarab, and Jassas ibn Murra's spear that ignited the War of al-Basus between Taghlib and Bakr.",
      id: "Kisah Kulaib bin Rabi'ah, padang lindungannya, unta Sarab, dan tombak Jassas bin Murrah yang menyulut Perang Al-Basus antara Taghlib dan Bakr.",
      th: 'เรื่องราวของคุลัยบ์ อิบน์ เราะบีอะฮ์ ทุ่งหญ้าหวงห้าม อูฐซะรอบ และหอกของญัสซาส อิบน์ มุรเราะฮ์ ที่จุดชนวนสงครามอัลบะซูสระหว่างเผ่าตะฆลิบและบักร์',
    },
    text: {
      ar: [],
      en: [],
      id: [],
      th: [],
    },
    source: {
      title: {
        ar: 'ابن الأثير «الكامل في التاريخ»، ابن عبد ربه «العقد الفريد»، الأصفهاني «الأغاني»، الميداني «مجمع الأمثال»، كتب «أيام العرب في الجاهلية»',
        en: "Ibn al-Athir (al-Kamil), Ibn Abd Rabbih (al-Iqd al-Farid), al-Isfahani (al-Aghani), al-Maydani (Majma al-Amthal), and Ayyam al-Arab chronicles",
        id: 'Ibnu al-Atsir (al-Kamil), Ibnu Abd Rabbih (al-Iqd al-Farid), al-Isfahani (al-Aghani), al-Maidani (Majma al-Amtsal), dan kitab Ayyam al-Arab',
        th: 'อิบน์ อัลอะซีร์, อิบน์ อับด์ ร็อบบิฮ์, อัลอิศฟะฮานี, อัลมัยดานี และบันทึกอัยยามุลอะร็อบ',
      },
      author: {
        ar: 'كتب الأدب وأخبار العرب في الجاهلية',
        en: 'Classical Arabic Akhbar & Ayyam al-Arab Chronicles',
        id: 'Kitab Akhbar & Ayyam al-Arab Klasik',
        th: 'บันทึกอัคบารและอัยยามุลอะร็อบคลาสสิก',
      },
      year: 'Late 5th century CE (approximate; sources differ)',
    },
    image: '/images/stories/kulayb-wail.webp',
    entityIds: [
      'kulayb',
      'jalila-bint-murra',
      'yamama-bint-kulayb',
      'hajras-ibn-kulayb',
      'zir-salem',
      'taghlib',
      'al-basus-bint-munqidh',
      'jassas-ibn-murra',
      'hammam-ibn-murra',
      'imru-al-qais',
      'al-harith-ibn-abbad',
      'bakr-shayban',
      'bujayr-ibn-al-harith',
    ],
    legacyCategory: 'personalities',
    isPublicDomain: true,
    isPremium: true,
    requiredSubscription: 'premium_monthly',
    isAvailable: true,
  },
  {
    id: 'tubba-al-yamani',
    type: 'story',
    culture: 'Arabic (South Arabia)',
    region: {
      lat: 14.2,
      lng: 44.4,
      label: {
        ar: 'اليمن وشبه الجزيرة العربية (تقريبي)',
        en: 'Yemen and the Arabian Peninsula (approximate)',
        id: 'Yaman dan Jazirah Arab (perkiraan)',
        th: 'เยเมนและคาบสมุทรอาหรับ (โดยประมาณ)',
      },
    },
    tags: ['تاريخ', 'حمير', 'اليمن', 'التبابعة', 'يثرب', 'الكعبة'],
    title: {
      ar: 'التبّع اليماني',
      en: "Tubba' al-Yamani, the Himyarite King",
      id: "Tubba' dari Yaman",
      th: 'ตุบบะอ์แห่งเยเมน',
    },
    summary: {
      ar: 'ملفٌّ سرديّ وتاريخيّ حول التبّع اليماني وملوك حمير في الذاكرة العربية والإسلامية، يُحمَّل عند الطلب من حزمة القصة الخارجية.',
      en: "A narrative and historical dossier on Tubba' al-Yamani and the Himyarite kings in Arabian memory, lazy-loaded from its story pack.",
      id: "Kisah dan catatan sejarah tentang Tubba' al-Yamani dan para raja Himyar dalam tradisi Arab, dimuat dari paket cerita.",
      th: 'เรื่องราวและบันทึกทางประวัติศาสตร์เกี่ยวกับตุบบะอ์แห่งเยเมนและกษัตริย์ฮิมยัร โหลดแบบไดนามิกจากแพ็กเนื้อเรื่อง',
    },
    text: {
      ar: [],
      en: [],
      id: [],
      th: [],
    },
    source: {
      title: {
        ar: 'حزمة قصة التبّع اليماني (تُحمَّل عند الطلب)',
        en: "Tubba' al-Yamani Story Pack (lazy-loaded)",
        id: "Paket Cerita Tubba' al-Yamani (dimuat saat dibuka)",
        th: 'แพ็กเนื้อเรื่องตุบบะอ์แห่งเยเมน (โหลดเมื่อเปิดอ่าน)',
      },
      author: {
        ar: 'المصادر الكلاسيكية والنقوش الحميرية',
        en: 'Classical Chronicles & Himyarite Inscriptions',
        id: 'Kronik Klasik & Prasasti Himyar',
        th: 'บันทึกคลาสสิกและจารึกฮิมยัร',
      },
      year: '3rd–6th centuries CE (approximate)',
    },
    image: '',
    entityIds: ['zarqa-al-yamama', 'civ-tasm-jadis'],
    legacyCategory: 'kings',
    isPublicDomain: true,
    isPremium: false,
    isAvailable: true,
  },
  {
    id: 'yarub-ibn-qahtan',
    type: 'story',
    culture: 'arabian',
    region: {
      lat: 15.3694,
      lng: 44.191,
      label: {
        ar: 'اليمن والحجاز والشام والعراق (تقريبي)',
        en: 'Yemen, Hijaz, Levant & Mesopotamia (approximate)',
        id: 'Yaman, Hijaz, Syam & Mesopotamia (perkiraan)',
        th: 'เยเมน ฮิญาซ เลแวนต์ และเมโสโปเตเมีย (โดยประมาณ)',
      },
    },
    tags: ['يعرب', 'قحطان', 'اليمن', 'العرب_العاربة', 'اللسان_العربي'],
    title: {
      ar: 'يعرب بن قحطان',
      en: "Ya'rub ibn Qahtan",
      id: "Ya'rub bin Qahthan",
      th: 'ยะอ์รุบ อิบน์ กอห์ฏอน',
    },
    summary: {
      ar: 'ملحمة سردية وتاريخية من ستة أسفار وثمانية وأربعين فصلاً تتتبّع سيرة يعرب بن قحطان بين أخبار النسابين والخلفية التاريخية والتخيّل الأدبي.',
      en: "A six-book, 48-chapter narrative and historical epic following Ya'rub ibn Qahtan across classical genealogical reports, historical context, and literary imagination.",
      id: "Epik enam buku dan 48 bab yang mengikuti kisah Ya'rub bin Qahthan dalam riwayat nasab klasik, latar sejarah, dan imajinasi sastra.",
      th: 'มหากาพย์ 6 เล่ม 48 บทที่ถ่ายทอดเรื่องราวของยะอ์รุบ อิบน์ กอห์ฏอน ผ่านบันทึกพงศาวดาร บริบทประวัติศาสตร์ และจินตนาการเชิงวรรณศิลป์',
    },
    text: {
      ar: [],
      en: [],
      id: [],
      th: [],
    },
    source: {
      title: {
        ar: 'حزمة قصة يعرب بن قحطان (6 أسفار — تُحمَّل عند الطلب)',
        en: "Ya'rub ibn Qahtan Story Pack v2 (6 books — lazy-loaded)",
        id: "Paket Cerita Ya'rub bin Qahthan v2 (6 buku — dimuat saat dibuka)",
        th: 'แพ็กเนื้อเรื่องยะอ์รุบ อิบน์ กอห์ฏอน v2 (6 เล่ม — โหลดเมื่อเปิดอ่าน)',
      },
      author: {
        ar: 'كتب الأنساب والأخبار والتراث اليمني والعربي',
        en: 'Classical Arab Genealogists & South Arabian Heritage',
        id: 'Ahli Nasab & Tradisi Arab Selatan Klasik',
        th: 'บันทึกพงศาวดารและมรดกอาหรับใต้คลาสสิก',
      },
      year: 'Ancient tradition (approximate)',
    },
    image: '',
    entityIds: ['yarub'],
    legacyCategory: 'kings',
    isPublicDomain: true,
    isPremium: true,
    requiredSubscription: 'premium_monthly',
    isAvailable: true,
  },
];

export const MODULAR_STORY_SUMMARIES: ContentItem[] = RAW_MODULAR_STORY_SUMMARIES.map((story) => ({
  ...story,
  image: resolveStoryCoverImage(story.id, story.image),
}));

const publicIds = new Set([
  ...PUBLIC_DOMAIN_STORIES.map((s) => s.id),
  ...MODULAR_STORY_SUMMARIES.map((s) => s.id),
]);

export const CONTENT_CATALOG: ContentItem[] = [
  ...MODULAR_STORY_SUMMARIES.filter((s) => s.isAvailable !== false),
  ...PUBLIC_DOMAIN_STORIES.filter((s) => s.isAvailable !== false),
  ...legacyMyths
    .filter((m) => m && isEntryAvailable(m) && !publicIds.has(m.id))
    .map((m) => {
      const item = buildLocalizedLegacyItem(m);
      if (item.id === 'myth-hubal') {
        return {
          ...item,
          text: {
            ...item.text,
            ar: [...(item.text.ar ?? []), ...HUBAL_STORY_SEARCH_PARAGRAPHS],
          },
          entityIds: Array.from(new Set([...(item.entityIds ?? []), 'hubal', 'civ-mecca', 'allat', 'aluzza', 'manat', 'wadd', 'kahana'])),
        };
      }
      if (item.id === 'myth-allat') {
        return {
          ...item,
          region: {
            ...item.region,
            lat: 21.2703,
            lng: 40.4154,
          },
          text: {
            ...item.text,
            ar: [...(item.text.ar ?? []), ...AL_LAT_SEARCH_PARAGRAPHS],
          },
          entityIds: Array.from(
            new Set([
              ...(item.entityIds ?? []),
              'allat',
              'aluzza',
              'manat',
              'taif',
              'thaqif',
              'banu-mutattib',
              'al-mughira-ibn-shuba',
              'abu-sufyan-ibn-harb',
            ])
          ),
        };
      }
      return item;
    }),
];

const catalogByIdMap = new Map<string, ContentItem>(CONTENT_CATALOG.map((item) => [item.id, item]));

export function getContentItemById(id: string): ContentItem | undefined {
  if (!id) return undefined;
  return catalogByIdMap.get(id) ?? catalogByIdMap.get(resolveCanonicalId(id));
}

export function getTypeLabel(type: ContentType, lang: AppLang): string {
  return CONTENT_TYPE_META[type]?.label[lang] ?? CONTENT_TYPE_META[type]?.label.ar ?? type;
}

export function getCultureLabel(culture: string, lang: AppLang): string {
  return CULTURE_META[culture]?.[lang] ?? CULTURE_META[culture]?.ar ?? culture;
}

export function getTagLabel(tagKey: string, lang: AppLang): string {
  return STORY_TAG_META[tagKey]?.label[lang] ?? STORY_TAG_META[tagKey]?.label.ar ?? tagKey;
}

export function getTagMeta(tagKey: string): TagMeta {
  return (
    STORY_TAG_META[tagKey] ?? {
      key: tagKey,
      label: { ar: tagKey, en: tagKey, id: tagKey, th: tagKey },
      description: {
        ar: `استكشف ومقارنة جميع القصص المرتبطة بوسم «${tagKey}» عبر الثقافات.`,
        en: `Compare all stories sharing the “${tagKey}” theme across cultures.`,
        id: `Bandingkan seluruh kisah bertagar “${tagKey}” lintas budaya.`,
        th: `เปรียบเทียบเรื่องราวที่ใช้แท็ก “${tagKey}” ข้ามวัฒนธรรม`,
      },
    }
  );
}

const CONTENT_TYPE_TO_MYTH_CAT: Record<ContentType, MythCategory> = {
  story: 'personalities',
  myth: 'creatures',
  cosmology: 'places',
  folklore: 'rituals',
};

export function toMythEntry(item: ContentItem, lang: AppLang = 'ar'): MythEntry {
  const typeLabel = getTypeLabel(item.type, lang);
  const safeCategory = item.legacyCategory ?? CONTENT_TYPE_TO_MYTH_CAT[item.type] ?? 'personalities';
  return {
    id: item.id,
    name: item.title[lang] || item.title.ar,
    latinName: item.title.en || item.id,
    category: safeCategory,
    typeLabel,
    entryType: typeLabel,
    heroImage: item.image,
    summary: item.summary[lang] || item.summary.ar,
    body: item.text[lang]?.length ? item.text[lang] : item.text.ar,
    sources: [
      {
        title: item.source.title[lang] || item.source.title.ar,
        author: item.source.author[lang] || item.source.author.ar,
        year: item.source.year || '',
      },
    ],
    timeline: [
      {
        era: lang === 'ar' ? 'الأصل التراثي' : lang === 'en' ? 'Classical Roots' : lang === 'id' ? 'Akar Klasik' : 'รากเหง้าคลาสสิก',
        note: `${getCultureLabel(item.culture, lang)} • ${item.region.label[lang] || item.region.label.ar}`,
      },
    ],
    region: item.region.label[lang] || item.region.label.ar,
    related: item.creatureIds
      ? item.creatureIds
          .map((cid) => CREATURES_CATALOG.find((c) => c.id === cid)?.legacyMythId)
          .filter((mid): mid is string => Boolean(mid && mid !== item.id))
      : [],
    tags: item.tags as MythEntry['tags'],
    isAvailable: item.isAvailable ?? true,
    isPremium: Boolean(item.isPremium),
    requiredSubscription: item.requiredSubscription,
  };
}
