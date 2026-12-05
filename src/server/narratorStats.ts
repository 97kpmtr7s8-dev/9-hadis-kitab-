import type {
  BookId,
  HadithRecord,
  NarratorGroup,
  NarratorHadithsResponse,
  NarratorStatItem,
  NarratorStatsResponse,
} from '../types/hadith.ts';

interface NarratorDefinition {
  id: string;
  nameTr: string;
  nameAr: string;
  deathHijri: string;
  group: NarratorGroup;
  roleNote: string;
  /** Turkish normalized regexes (matched against lowercased diacritic-folded isnâd / narrator) */
  trPatterns: RegExp[];
  /** Arabic normalized regexes (matched against harakat-stripped companion segment of isnâd) */
  arPatterns: RegExp[];
  /** Section heading regexes for Müsned-i Ahmed chapters */
  ahmadSectionPatterns?: RegExp[];
}

const ALL_BOOK_IDS: BookId[] = [
  'bukhari',
  'muslim',
  'abudawud',
  'tirmidhi',
  'nasai',
  'ibnmajah',
  'malik',
  'ahmad',
  'darimi',
];

function emptyBookCounts(): Record<BookId, number> {
  return {
    bukhari: 0,
    muslim: 0,
    abudawud: 0,
    tirmidhi: 0,
    nasai: 0,
    ibnmajah: 0,
    malik: 0,
    ahmad: 0,
    darimi: 0,
  };
}

/**
 * 36 canonical Sahâbî narrators ordered carefully so compound / specific names
 * (e.g. Abdullah b. Ömer, Ebû Bekre) are always evaluated before shorter names
 * (e.g. Ömer b. el-Hattâb, Ebû Bekir es-Sıddîk).
 */
export const CANONICAL_NARRATORS: NarratorDefinition[] = [
  // ==================== MÜKSİRÛN (7 MOST PROLIFIC NARRATORS) ====================
  {
    id: 'ebu-hureyre',
    nameTr: 'Ebû Hüreyre',
    nameAr: 'أبو هريرة الدوسي',
    deathHijri: 'ö. 58/678',
    group: 'muksirun',
    roleNote: 'Müksirûn (En çok hadis rivayet eden sahâbî)',
    trPatterns: [/\bebu\s+hureyre\b/, /\bebi\s+hureyre\b/],
    arPatterns: [/اب[وي]\s+هريره/],
    ahmadSectionPatterns: [/ebi\s+hureyre/, /ebu\s+hureyre/],
  },
  {
    id: 'ibn-omer',
    nameTr: 'Abdullah b. Ömer',
    nameAr: 'عبد الله بن عمر بن الخطاب',
    deathHijri: 'ö. 73/693',
    group: 'muksirun',
    roleNote: 'Müksirûn · Medine fıkhının önde gelen râvîsi',
    trPatterns: [
      /\babdullah\s+(?:b\.|bin|ibn|ibni)\s+omer\b/,
      /\bibn(?:i|u)?\s+omer\b/,
    ],
    arPatterns: [/عبد\s+الله\s+بن\s+عمر/, /بن\s+عمر\b/],
    ahmadSectionPatterns: [/abdullah\s+b\.\s*omer/, /ibn\s+omer/],
  },
  {
    id: 'enes-b-malik',
    nameTr: 'Enes b. Mâlik',
    nameAr: 'أنس بن مالك الأنصاري',
    deathHijri: 'ö. 93/711-12',
    group: 'muksirun',
    roleNote: 'Müksirûn · Resûlullah’ın (s.a.v.) on yıl hizmetkârı',
    trPatterns: [
      /\benes\s+(?:b\.|bin|ibn|ibni)\s+malik\b/,
      /\benes(?:ten|den)?\s*(?:\(|r\.a|radiyallahu|rivayet|soyle|dedi|anlatiyor)/,
      /^enes\b/,
    ],
    arPatterns: [/انس\s+بن\s+مالك/, /(?:عن|سمعت|حدثنا)\s+انس\b(?!\s+بن\s+عياض)/],
    ahmadSectionPatterns: [/enes\s+b\.\s*malik/],
  },
  {
    id: 'hz-aise',
    nameTr: 'Hz. Âişe (r.anhâ)',
    nameAr: 'أم المؤمنين عائشة بنت أبي بكر',
    deathHijri: 'ö. 58/678',
    group: 'muksirun',
    roleNote: 'Müksirûn · Müminlerin Annesi ve fakîh sahâbî',
    trPatterns: [/\baise\b/, /\bayse\b/],
    arPatterns: [/عايشه/],
    ahmadSectionPatterns: [/aise/],
  },
  {
    id: 'ibn-abbas',
    nameTr: 'Abdullah b. Abbâs',
    nameAr: 'عبد الله بن عباس',
    deathHijri: 'ö. 68/687-88',
    group: 'muksirun',
    roleNote: 'Müksirûn · Tercümânü’l-Kur’ân',
    trPatterns: [
      /\babdullah\s+(?:b\.|bin|ibn|ibni)\s+abbas\b/,
      /\bibn(?:i|u)?\s+abbas\b/,
    ],
    arPatterns: [/عبد\s+الله\s+بن\s+عباس/, /بن\s+عباس\b/],
    ahmadSectionPatterns: [/abdullah\s+b\.\s*abbas/, /ibn\s+abbas/],
  },
  {
    id: 'cabir-b-abdullah',
    nameTr: 'Câbir b. Abdullah',
    nameAr: 'جابر بن عبد الله الأنصاري',
    deathHijri: 'ö. 78/697',
    group: 'muksirun',
    roleNote: 'Müksirûn · Ensâr’ın en çok rivayette bulunan râvîsi',
    trPatterns: [
      /\bcabir\s+(?:b\.|bin|ibn|ibni)\s+abd(?:ullah|illah)\b/,
      /\bcabir(?:den|ten)?\s*(?:\(|r\.a|radiyallahu|rivayet|soyle|dedi|anlatiyor)(?!\s*(?:b\.|bin)\s*semure)/,
      /^cabir\b(?!\s*(?:b\.|bin)\s*semure)/,
    ],
    arPatterns: [
      /جابر\s+بن\s+عبد\s+الله/,
      /(?:عن|سمعت)\s+جابر\b(?!\s+بن\s+سمره)/,
    ],
    ahmadSectionPatterns: [/cabir\s+b\.\s*abdullah/],
  },
  {
    id: 'ebu-said-hudri',
    nameTr: 'Ebû Saîd el-Hudrî',
    nameAr: 'أبو سعيد الخدري',
    deathHijri: 'ö. 74/693',
    group: 'muksirun',
    roleNote: 'Müksirûn · Medine’nin önde gelen müftü sahâbîlerinden',
    trPatterns: [/\bebu\s+said\b/, /\bebi\s+said\b/, /\bel[\s-]?hudri\b/],
    arPatterns: [/اب[وي]\s+سعيد(?:\s+الخدري)?/],
    ahmadSectionPatterns: [/ebi\s+said/, /ebu\s+said/],
  },

  // ==================== COMPOUND NAMES (BEFORE SHORT NAMES) ====================
  {
    id: 'ibn-mesud',
    nameTr: 'Abdullah b. Mes‘ûd',
    nameAr: 'عبد الله بن مسعود',
    deathHijri: 'ö. 32/652-53',
    group: 'diger',
    roleNote: 'Kûfe fıkıh ve hadis mektebinin kurucusu',
    trPatterns: [
      /\babdullah\s+(?:b\.|bin|ibn|ibni)\s+mesud\b/,
      /\bibn(?:i|u)?\s+mesud\b/,
    ],
    arPatterns: [/عبد\s+الله\s+بن\s+مسعود/, /بن\s+مسعود\b/],
    ahmadSectionPatterns: [/abdullah\s+b\.\s*mesud/, /ibn\s+mesud/],
  },
  {
    id: 'abdullah-b-amr',
    nameTr: 'Abdullah b. Amr b. el-Âs',
    nameAr: 'عبد الله بن عمرو بن العاص',
    deathHijri: 'ö. 65/684-85',
    group: 'diger',
    roleNote: 'es-Sahîfetü’s-Sâdıka’nın müellifi',
    trPatterns: [
      /\babdullah\s+(?:b\.|bin|ibn|ibni)\s+amr\b/,
      /\bibn(?:i|u)?\s+amr\b/,
    ],
    arPatterns: [/عبد\s+الله\s+بن\s+عمرو/, /بن\s+عمرو\s+بن\s+العاص/],
    ahmadSectionPatterns: [/abdullah\s+b\.\s*amr/],
  },
  {
    id: 'ebu-bekre',
    nameTr: 'Ebû Bekre (Nüfey‘ b. el-Hâris)',
    nameAr: 'أبو بكرة نفيع بن الحارث',
    deathHijri: 'ö. 51/671',
    group: 'diger',
    roleNote: 'Basra’da hadis rivayetiyle tanınan sahâbî',
    trPatterns: [/\bebu\s+bekre\b/, /\bebi\s+bekre\b/],
    arPatterns: [/اب[وي]\s+بكره/],
    ahmadSectionPatterns: [/ebu\s+bekre/, /ebi\s+bekre/],
  },

  // ==================== HULEFÂ-İ RÂŞİDÎN ====================
  {
    id: 'omer-b-hattab',
    nameTr: 'Ömer b. el-Hattâb',
    nameAr: 'عمر بن الخطاب',
    deathHijri: 'ö. 23/644',
    group: 'hulefa',
    roleNote: 'Hulefâ-i Râşidîn · İkinci Halîfe',
    trPatterns: [
      /\bomer\s+(?:b\.|bin|ibn|ibnu|ibni)\s*(?:el[\s-]?)?hattab\b/,
      /\bhz\.?\s*omer\b/,
      /^omer\s*(?:\(|r\.a|radiyallahu|minber|dedi|soyle)/,
    ],
    arPatterns: [/عمر\s+بن\s+الخطاب/, /سمعت\s+عمر\b(?!\s+بن\s+عبد)/, /عن\s+عمر\b(?!\s+بن\s+عبد)/],
    ahmadSectionPatterns: [/omer\s+b\.\s*el-hattab/, /hz\.\s*omer/],
  },
  {
    id: 'ali-b-ebi-talib',
    nameTr: 'Ali b. Ebî Tâlib',
    nameAr: 'علي بن أبي طالب',
    deathHijri: 'ö. 40/661',
    group: 'hulefa',
    roleNote: 'Hulefâ-i Râşidîn · Dördüncü Halîfe',
    trPatterns: [
      /\bali\s+(?:b\.|bin|ibn)\s+ebi\s+talib\b/,
      /\bhz\.?\s*ali\b/,
      /^ali\s*(?:\(|r\.a|radiyallahu|den|dan|soyle|dedi)/,
    ],
    arPatterns: [/علي\s+بن\s+ابي\s+طالب/, /(?:عن|سمعت)\s+علي[ا]?\b(?!\s+بن\s+(?:محمد|حجر|المديني|زيد|الحسين|عبد))/],
    ahmadSectionPatterns: [/ali\s+b\.\s*ebi\s+talib/],
  },
  {
    id: 'osman-b-affan',
    nameTr: 'Osman b. Affân',
    nameAr: 'عثمان بن عفان',
    deathHijri: 'ö. 35/656',
    group: 'hulefa',
    roleNote: 'Hulefâ-i Râşidîn · Üçüncü Halîfe',
    trPatterns: [
      /\bosman\s+(?:b\.|bin|ibn)\s+affan\b/,
      /\bhz\.?\s*osman\b/,
      /^osman\s*(?:\(|r\.a|radiyallahu|dan|den)/,
    ],
    arPatterns: [/عثمان\s+بن\s+عفان/, /عن\s+عثمان\b(?!\s+بن\s+(?:ابي|حكيم|موهب|عروه))/],
    ahmadSectionPatterns: [/osman\s+b\.\s*affan/],
  },
  {
    id: 'ebu-bekir-siddik',
    nameTr: 'Ebû Bekir es-Sıddîk',
    nameAr: 'أبو بكر الصديق',
    deathHijri: 'ö. 13/634',
    group: 'hulefa',
    roleNote: 'Hulefâ-i Râşidîn · İlk Halîfe',
    trPatterns: [
      /\bebu\s+bek(?:ir|r)\s+(?:es[\s-]?)?siddik\b/,
      /\bhz\.?\s*ebu\s+bek(?:ir|r)\b/,
      /^ebu\s+bek(?:ir|r)\s*(?:\(|r\.a|radiyallahu|den|ten)(?!\s*(?:b\.|bin)\s*ebi\s*seybe)/,
    ],
    arPatterns: [
      /اب[وي]\s+بكر\s+الصديق/,
      /(?:عن|قال)\s+اب[وي]\s+بكر\b(?!\s+بن\s+(?:ابي|محمد|عمرو|حزم|عبد|سليمان))/,
    ],
    ahmadSectionPatterns: [/ebi\s+bekr/, /ebu\s+bekir/],
  },

  // ==================== HANIM SAHÂBÎLER ====================
  {
    id: 'ummu-seleme',
    nameTr: 'Ümmü Seleme (r.anhâ)',
    nameAr: 'أم سلمة هند بنت أبي أمية',
    deathHijri: 'ö. 62/681',
    group: 'hanim',
    roleNote: 'Müminlerin Annesi · En çok hadis rivayet eden ikinci hanım sahâbî',
    trPatterns: [/\bummu\s+seleme\b/, /\bummi\s+seleme\b/],
    arPatterns: [/ام\s+سلمه/],
    ahmadSectionPatterns: [/ummu\s+seleme/],
  },
  {
    id: 'meymune',
    nameTr: 'Meymûne (r.anhâ)',
    nameAr: 'أم المؤمنين ميمونة بنت الحارث',
    deathHijri: 'ö. 51/671',
    group: 'hanim',
    roleNote: 'Müminlerin Annesi · Fıkıh ve ibadet rivayetleriyle tanınır',
    trPatterns: [/\bmeymune\b/],
    arPatterns: [/ميمونه/],
    ahmadSectionPatterns: [/meymune/],
  },
  {
    id: 'ummu-habibe',
    nameTr: 'Ümmü Habîbe (r.anhâ)',
    nameAr: 'أم حبيبة رملة بنت أبي سفيان',
    deathHijri: 'ö. 44/664',
    group: 'hanim',
    roleNote: 'Müminlerin Annesi · Nâfile ibadet rivayetleriyle bilinir',
    trPatterns: [/\bummu\s+habibe\b/, /\bummi\s+habibe\b/],
    arPatterns: [/ام\s+حبيبه/],
    ahmadSectionPatterns: [/ummu\s+habibe/],
  },
  {
    id: 'hafsa',
    nameTr: 'Hafsa bint Ömer (r.anhâ)',
    nameAr: 'حفصة بنت عمر بن الخطاب',
    deathHijri: 'ö. 45/665',
    group: 'hanim',
    roleNote: 'Müminlerin Annesi · Kur’ân nüshasının muhafızı',
    trPatterns: [/\bhafsa\b(?!\s+(?:b\.|bin))/],
    arPatterns: [/عن\s+حفصه\b/],
    ahmadSectionPatterns: [/hafsa/],
  },
  {
    id: 'ummu-atiyye',
    nameTr: 'Ümmü Atıyye el-Ensâriyye (r.anhâ)',
    nameAr: 'أم عطية الأنصارية',
    deathHijri: 'ö. 70/689',
    group: 'hanim',
    roleNote: 'Basra’da fıkıh ve cenaze hükümlerinde otorite sahâbîye',
    trPatterns: [/\bummu\s+atiyye\b/, /\bummu\s+atiye\b/],
    arPatterns: [/ام\s+عطيه/],
    ahmadSectionPatterns: [/ummu\s+atiyye/],
  },

  // ==================== DİĞER ÖNDE GELEN SAHÂBÎLER ====================
  {
    id: 'ebu-musa-esari',
    nameTr: 'Ebû Mûsâ el-Eş‘arî',
    nameAr: 'أبو موسى الأشعري',
    deathHijri: 'ö. 42/662-63',
    group: 'diger',
    roleNote: 'Kur’ân kıraati ve kadılığıyla meşhur sahâbî',
    trPatterns: [/\bebu\s+musa\b/, /\bebi\s+musa\b/],
    arPatterns: [/اب[وي]\s+موسي/],
    ahmadSectionPatterns: [/ebu\s+musa/, /ebi\s+musa/],
  },
  {
    id: 'bera-b-azib',
    nameTr: 'Berâ b. Âzib',
    nameAr: 'البراء بن عازب',
    deathHijri: 'ö. 71/690',
    group: 'diger',
    roleNote: 'Ensâr’dan Kûfe’de ilim yayan önemli râvî',
    trPatterns: [/\bbera\s+(?:b\.|bin|ibn)\s+azib\b/, /\bbera\s*(?:\(|r\.a|dan|den)/],
    arPatterns: [/البراء(?:\s+بن\s+عازب)?/],
    ahmadSectionPatterns: [/bera\s+b\.\s*azib/],
  },
  {
    id: 'ebu-zerr-gifari',
    nameTr: 'Ebû Zerr el-Gıfârî',
    nameAr: 'أبو ذر الغفاري',
    deathHijri: 'ö. 32/652',
    group: 'diger',
    roleNote: 'Zühd ve kudsî hadis rivayetleriyle öne çıkan sahâbî',
    trPatterns: [/\bebu\s+zerr?\b/, /\bebi\s+zerr?\b/],
    arPatterns: [/اب[وي]\s+ذر/],
    ahmadSectionPatterns: [/ebu\s+zer/, /ebi\s+zer/],
  },
  {
    id: 'sad-b-ebi-vakkas',
    nameTr: 'Sa‘d b. Ebî Vakkâs',
    nameAr: 'سعد بن أبي وقاص',
    deathHijri: 'ö. 55/675',
    group: 'diger',
    roleNote: 'Aşere-i Mübeşşere · İlk Müslümanlardan',
    trPatterns: [/\bsad\s+(?:b\.|bin|ibn)\s+ebi\s+vakkas\b/, /\bsa['’]d\s+(?:b\.|bin)\s+ebi\s+vakkas\b/],
    arPatterns: [/سعد\s+بن\s+ابي\s+وقاص/, /عن\s+سعد\b(?!\s+بن\s+(?:ابراهيم|عباده|معاذ|عبيد))/],
    ahmadSectionPatterns: [/sad\s+b\.\s*ebi\s+vakkas/],
  },
  {
    id: 'sehl-b-sad',
    nameTr: 'Sehl b. Sa‘d es-Sâidî',
    nameAr: 'سهل بن سعد الساعدي',
    deathHijri: 'ö. 88/707',
    group: 'diger',
    roleNote: 'Medine’de en son vefat eden sahâbîlerden',
    trPatterns: [/\bsehl\s+(?:b\.|bin|ibn)\s+sa['’]?d\b/],
    arPatterns: [/سهل\s+بن\s+سعد/],
    ahmadSectionPatterns: [/sehl\s+b\.\s*sad/],
  },
  {
    id: 'huzeyfe-b-yeman',
    nameTr: 'Huzeyfe b. el-Yemân',
    nameAr: 'حذيفة بن اليمان',
    deathHijri: 'ö. 36/656',
    group: 'diger',
    roleNote: 'Sırdaş sahâbî · Fiten ve melâhim rivayetlerinin baş râvîsi',
    trPatterns: [/\bhuzeyfe\b/],
    arPatterns: [/حذيفه/],
    ahmadSectionPatterns: [/huzeyfe/],
  },
  {
    id: 'ebu-katade',
    nameTr: 'Ebû Katâde el-Ensârî',
    nameAr: 'أبو قتادة الأنصاري',
    deathHijri: 'ö. 54/674',
    group: 'diger',
    roleNote: 'Namaz ve oruç ahkâmında önemli râvî',
    trPatterns: [/\bebu\s+katade\b/, /\bebi\s+katade\b/],
    arPatterns: [/اب[وي]\s+قتاده/],
    ahmadSectionPatterns: [/ebu\s+katade/, /ebi\s+katade/],
  },
  {
    id: 'mugire-b-sube',
    nameTr: 'Muğîre b. Şu‘be',
    nameAr: 'المغيرة بن شعبة',
    deathHijri: 'ö. 50/670',
    group: 'diger',
    roleNote: 'Mestler üzerine mesh ve ahkâm rivayetleriyle tanınır',
    trPatterns: [/\bmugire\s+(?:b\.|bin|ibn)\s+su['’]?be\b/, /\bel[\s-]?mugire\b/],
    arPatterns: [/المغيره(?:\s+بن\s+شعبه)?/],
    ahmadSectionPatterns: [/mugire/],
  },
  {
    id: 'ebud-derda',
    nameTr: 'Ebü’d-Derdâ',
    nameAr: 'أبو الدرداء عويمر الأنصاري',
    deathHijri: 'ö. 32/652',
    group: 'diger',
    roleNote: 'Şam’ın hakîmi · İlim ve zühd rivayetleriyle meşhur',
    trPatterns: [/\bebu['’]?d[\s-]?derda\b/, /\bebi['’]?d[\s-]?derda\b/, /\bebu\s+derda\b/],
    arPatterns: [/اب[وي]\s+الدرداء/],
    ahmadSectionPatterns: [/derda/],
  },
  {
    id: 'muaz-b-cebel',
    nameTr: 'Muâz b. Cebel',
    nameAr: 'معاذ بن جبل',
    deathHijri: 'ö. 18/639',
    group: 'diger',
    roleNote: 'Helal ve haramı en iyi bilen sahâbî',
    trPatterns: [/\bmuaz\s+(?:b\.|bin|ibn)\s+cebel\b/, /^muaz\s*(?:\(|r\.a|dan|tan)/],
    arPatterns: [/معاذ\s+بن\s+جبل/],
    ahmadSectionPatterns: [/muaz\s+b\.\s*cebel/],
  },
  {
    id: 'imran-b-husayn',
    nameTr: 'İmrân b. Husayn',
    nameAr: 'عمران بن حصين',
    deathHijri: 'ö. 52/672',
    group: 'diger',
    roleNote: 'Basra kadısı ve fakîh sahâbî',
    trPatterns: [/\bimran\s+(?:b\.|bin|ibn)\s+husayn\b/],
    arPatterns: [/عمران\s+بن\s+حصين/],
    ahmadSectionPatterns: [/imran\s+b\.\s*husayn/],
  },
  {
    id: 'sevban',
    nameTr: 'Sevbân (r.a.)',
    nameAr: 'ثوبان مولى رسول الله ﷺ',
    deathHijri: 'ö. 54/674',
    group: 'diger',
    roleNote: 'Resûlullah’ın (s.a.v.) âzatlısı ve yakın hizmetkârı',
    trPatterns: [/\bsevban\b/],
    arPatterns: [/ثوبان/],
    ahmadSectionPatterns: [/sevban/],
  },
  {
    id: 'semure-b-cundeb',
    nameTr: 'Semüre b. Cündeb',
    nameAr: 'سمرة بن جندب',
    deathHijri: 'ö. 60/680',
    group: 'diger',
    roleNote: 'Basra’da rivayetleriyle tanınan sahâbî',
    trPatterns: [/\bsemure\s+(?:b\.|bin|ibn)\s+cundeb\b/, /\bsemure\s*(?:\(|r\.a|den|ten)/],
    arPatterns: [/سمره\s+بن\s+جندب/],
    ahmadSectionPatterns: [/semure/],
  },
  {
    id: 'ebu-eyyub',
    nameTr: 'Ebû Eyyûb el-Ensârî',
    nameAr: 'أبو أيوب الأنصاري',
    deathHijri: 'ö. 52/672',
    group: 'diger',
    roleNote: 'Mihmandâr-ı Nebî · İstanbul surlarında medfun',
    trPatterns: [/\bebu\s+eyyub\b/, /\bebi\s+eyyub\b/, /\bebu\s+eyup\b/],
    arPatterns: [/اب[وي]\s+ايوب/],
    ahmadSectionPatterns: [/eyyub/],
  },
  {
    id: 'ubade-b-samit',
    nameTr: 'Ubâde b. es-Sâmit',
    nameAr: 'عبادة بن الصامت',
    deathHijri: 'ö. 34/654',
    group: 'diger',
    roleNote: 'Akabe biatı nakîbi · Filistin’in ilk kadısı',
    trPatterns: [/\bubade\s+(?:b\.|bin|ibn)\s*(?:es[\s-]?)?samit\b/],
    arPatterns: [/عباده\s+بن\s+الصامت/],
    ahmadSectionPatterns: [/ubade/],
  },
  {
    id: 'numan-b-besir',
    nameTr: 'Nu‘mân b. Beşîr',
    nameAr: 'النعمان بن بشير',
    deathHijri: 'ö. 65/684',
    group: 'diger',
    roleNote: 'Helal-haram ve kalp hadisinin meşhur râvîsi',
    trPatterns: [/\bnuman\s+(?:b\.|bin|ibn)\s+besir\b/, /\bnu['’]man\s+(?:b\.|bin)\s+besir\b/],
    arPatterns: [/النعمان\s+بن\s+بشير/],
    ahmadSectionPatterns: [/numan\s+b\.\s*besir/],
  },
  {
    id: 'ebu-umame',
    nameTr: 'Ebû Ümâme el-Bâhilî',
    nameAr: 'أبو أمامة الباهلي',
    deathHijri: 'ö. 86/705',
    group: 'diger',
    roleNote: 'Şam bölgesinde en son vefat eden sahâbîlerden',
    trPatterns: [/\bebu\s+umame\b/, /\bebi\s+umame\b/],
    arPatterns: [/اب[وي]\s+امامه/],
    ahmadSectionPatterns: [/umame/],
  },
  {
    id: 'cerir-b-abdullah',
    nameTr: 'Cerîr b. Abdullah el-Becelî',
    nameAr: 'جرير بن عبد الله البجلي',
    deathHijri: 'ö. 51/671',
    group: 'diger',
    roleNote: 'Becîle kabilesinin reisi ve seçkin râvî',
    trPatterns: [/\bcerir\s+(?:b\.|bin|ibn)\s+abd(?:ullah|illah)\b/],
    arPatterns: [/جرير\s+بن\s+عبد\s+الله/],
    ahmadSectionPatterns: [/cerir/],
  },
  {
    id: 'zeyd-b-erkam',
    nameTr: 'Zeyd b. Erkam',
    nameAr: 'زيد بن أرقم',
    deathHijri: 'ö. 68/687',
    group: 'diger',
    roleNote: 'Ensâr’dan seçkin sahâbî râvî',
    trPatterns: [/\bzeyd\s+(?:b\.|bin|ibn)\s+erkam\b/],
    arPatterns: [/زيد\s+بن\s+ارقم/],
    ahmadSectionPatterns: [/zeyd\s+b\.\s*erkam/],
  },
  {
    id: 'zeyd-b-sabit',
    nameTr: 'Zeyd b. Sâbit',
    nameAr: 'زيد بن ثابت الأنصاري',
    deathHijri: 'ö. 45/665',
    group: 'diger',
    roleNote: 'Vahiy kâtibi · Ferâiz ilminin önderi',
    trPatterns: [/\bzeyd\s+(?:b\.|bin|ibn)\s+sabit\b/],
    arPatterns: [/زيد\s+بن\s+ثابت/],
    ahmadSectionPatterns: [/zeyd\s+b\.\s*sabit/],
  },
  {
    id: 'ubey-b-kab',
    nameTr: 'Übey b. Kâ‘b',
    nameAr: 'أبي بن كعب الأنصاري',
    deathHijri: 'ö. 30/650',
    group: 'diger',
    roleNote: 'Seyyidü’l-Kurrâ · Vahiy kâtibi',
    trPatterns: [/\bubeyy?\s+(?:b\.|bin|ibn)\s+ka['’]?b\b/],
    arPatterns: [/ابي\s+بن\s+كعب/],
    ahmadSectionPatterns: [/ubey/],
  },
];

export const NARRATORS_BY_ID = new Map<string, NarratorDefinition>(
  CANONICAL_NARRATORS.map((n) => [n.id, n]),
);

function normalizeTurkishForNarrator(input: string): string {
  return input
    .toLocaleLowerCase('tr-TR')
    .replace(/[âàá]/g, 'a')
    .replace(/[îìíı]/g, 'i')
    .replace(/[ûùúü]/g, 'u')
    .replace(/[öôòó]/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ç/g, 'c')
    .replace(/[‘’`´'ʻʾʿ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeArabicForNarrator(input: string): string {
  return input
    .replace(/[\u064B-\u065F\u0670\u0640\u06D6-\u06ED]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/[ىئ]/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ﷺ/g, ' النبي ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts the opening isnâd window of a Turkish hadith before the prophetic matn begins.
 */
function extractTurkishIsnadWindow(rawTr: string): string {
  if (!rawTr || rawTr.includes('harekeli Arapça aslıyla arşivlenmiştir')) return '';
  const head = rawTr.slice(0, 230);
  const norm = normalizeTurkishForNarrator(head);

  const cutCues = [
    'soyle buyurdu',
    'soyle buyurmustur',
    'buyurdu ki',
    'buyurmustur ki',
    'soyle dedi:',
    'dedi ki:',
    'resulullah',
    'rasulullah',
    'peygamber',
    'nebi ',
  ];

  let cutPos = norm.length;
  for (const cue of cutCues) {
    const idx = norm.indexOf(cue);
    if (idx >= 12 && idx < cutPos) {
      cutPos = idx;
    }
  }
  return norm.slice(0, Math.max(cutPos, Math.min(norm.length, 65))).trim();
}

/**
 * Extracts the Companion segment of an Arabic isnâd (the final ~120 chars right
 * before the prophetic marker "رسول الله" / "النبي") to avoid matching compilers' teachers.
 */
function extractArabicCompanionWindow(rawAr: string): string {
  if (!rawAr) return '';
  const norm = normalizeArabicForNarrator(rawAr.slice(0, 420));
  const cues = ['قال رسول الله', 'عن النبي', 'ان النبي', 'ان رسول الله', 'سمعت رسول الله', 'سمعت النبي', 'النبي', 'رسول الله'];
  let cutPos = -1;
  for (const cue of cues) {
    const idx = norm.indexOf(cue);
    if (idx > 8 && (cutPos === -1 || idx < cutPos)) {
      cutPos = idx;
    }
  }
  if (cutPos > 0) {
    const start = Math.max(0, cutPos - 125);
    return norm.slice(start, cutPos).trim();
  }
  return norm.slice(0, 140).trim();
}

/**
 * Attributes a HadithRecord to one of our canonical Sahâbî narrators (or null if
 * narrated by a lesser-known companion / mürsel / unattributed).
 */
export function detectCanonicalNarratorId(hadith: HadithRecord): string | null {
  // 1. Explicit curated narrator field
  if (hadith.narrator) {
    const normNar = normalizeTurkishForNarrator(hadith.narrator);
    for (const def of CANONICAL_NARRATORS) {
      if (def.trPatterns.some((re) => re.test(normNar))) {
        return def.id;
      }
    }
  }

  // 2. Müsned-i Ahmed is organized by Companion chapter (highest precision!)
  if (hadith.bookId === 'ahmad' && hadith.sectionNameTr) {
    const normSec = normalizeTurkishForNarrator(hadith.sectionNameTr);
    for (const def of CANONICAL_NARRATORS) {
      if (def.ahmadSectionPatterns?.some((re) => re.test(normSec))) {
        return def.id;
      }
    }
  }

  // 3. Turkish isnâd opening window (works across all Turkish translations)
  const trWindow = extractTurkishIsnadWindow(hadith.textTr);
  if (trWindow) {
    for (const def of CANONICAL_NARRATORS) {
      if (def.trPatterns.some((re) => re.test(trWindow))) {
        return def.id;
      }
    }
  }

  // 4. Arabic companion window (vital for full Bukhari, Muslim, Ahmad, Darimi)
  if (hadith.textAr) {
    const arWindow = extractArabicCompanionWindow(hadith.textAr);
    if (arWindow) {
      for (const def of CANONICAL_NARRATORS) {
        if (def.arPatterns.some((re) => re.test(arWindow))) {
          return def.id;
        }
      }
    }
  }

  return null;
}

export interface CachedNarratorIndex {
  signature: string;
  stats: NarratorStatsResponse;
  byNarrator: Map<string, HadithRecord[]>;
}

let cachedIndex: CachedNarratorIndex | null = null;

export function buildOrGetNarratorIndex(
  recordsByBook: Map<BookId, HadithRecord[]>,
): CachedNarratorIndex {
  const sig = ALL_BOOK_IDS.map((b) => `${b}:${recordsByBook.get(b)?.length ?? 0}`).join('|');
  if (cachedIndex && cachedIndex.signature === sig) {
    return cachedIndex;
  }

  const startedAt = Date.now();
  const bookTotals = emptyBookCounts();
  const bookAttributedTotals = emptyBookCounts();
  const byNarrator = new Map<string, HadithRecord[]>();
  const perNarratorBook = new Map<string, Record<BookId, number>>();

  for (const def of CANONICAL_NARRATORS) {
    byNarrator.set(def.id, []);
    perNarratorBook.set(def.id, emptyBookCounts());
  }

  let totalIndexedHadiths = 0;
  let totalAttributedHadiths = 0;

  for (const bookId of ALL_BOOK_IDS) {
    const records = recordsByBook.get(bookId) ?? [];
    bookTotals[bookId] = records.length;
    totalIndexedHadiths += records.length;

    for (const rec of records) {
      const narratorId = detectCanonicalNarratorId(rec);
      if (!narratorId) continue;

      totalAttributedHadiths++;
      bookAttributedTotals[bookId]++;
      byNarrator.get(narratorId)!.push(rec);
      perNarratorBook.get(narratorId)![bookId]++;
    }
  }

  const narrators: NarratorStatItem[] = CANONICAL_NARRATORS.map((def) => {
    const byBook = perNarratorBook.get(def.id)!;
    const totalCount = byNarrator.get(def.id)!.length;
    const booksCovered = ALL_BOOK_IDS.filter((b) => byBook[b] > 0).length;
    const sharePct =
      totalAttributedHadiths > 0
        ? Math.round((totalCount / totalAttributedHadiths) * 1000) / 10
        : 0;

    return {
      id: def.id,
      nameTr: def.nameTr,
      nameAr: def.nameAr,
      deathHijri: def.deathHijri,
      group: def.group,
      roleNote: def.roleNote,
      totalCount,
      sharePct,
      byBook,
      booksCovered,
    };
  })
    .filter((item) => item.totalCount > 0)
    .sort((a, b) => b.totalCount - a.totalCount);

  const stats: NarratorStatsResponse = {
    totalIndexedHadiths,
    totalAttributedHadiths,
    attributionCoveragePct:
      totalIndexedHadiths > 0
        ? Math.round((totalAttributedHadiths / totalIndexedHadiths) * 1000) / 10
        : 0,
    totalTrackedNarrators: narrators.length,
    bookTotals,
    bookAttributedTotals,
    narrators,
    tookMs: Date.now() - startedAt,
  };

  cachedIndex = { signature: sig, stats, byNarrator };
  return cachedIndex;
}

export function queryNarratorHadiths(params: {
  index: CachedNarratorIndex;
  narratorId: string;
  bookFilter: BookId | 'all';
  page: number;
  pageSize: number;
}): NarratorHadithsResponse | null {
  const startedAt = Date.now();
  const { index, narratorId, bookFilter, page, pageSize } = params;
  const narratorMeta = index.stats.narrators.find((n) => n.id === narratorId);
  if (!narratorMeta) return null;

  const allRecords = index.byNarrator.get(narratorId) ?? [];
  const filtered =
    bookFilter === 'all' ? allRecords : allRecords.filter((h) => h.bookId === bookFilter);

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;

  return {
    narrator: narratorMeta,
    total,
    page: safePage,
    pageSize,
    totalPages,
    bookCounts: narratorMeta.byBook,
    results: filtered.slice(start, start + pageSize),
    tookMs: Date.now() - startedAt,
  };
}
