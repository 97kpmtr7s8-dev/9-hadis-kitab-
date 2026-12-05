import type {
  BookId,
  HadithRecord,
  HadithSharhResponse,
  SharhBookMeta,
  SharhMatchLocation,
  SharhPageContent,
} from '../types/hadith.ts';

interface SharhBookInternal extends SharhBookMeta {
  estimatedPages: number;
}

const SHARH_CATALOG: Record<number, SharhBookInternal> = {
  1673: {
    shamelaBookId: 1673,
    titleTr: 'Fethu’l-Bârî bi-Şerhi Sahîhi’l-Buhârî',
    titleAr: 'فتح الباري بشرح البخاري',
    authorTr: 'İbn Hacer el-Askalânî',
    authorAr: 'الحافظ ابن حجر العسقلاني',
    authorDeath: 'ö. 852/1449',
    editionNote: 'Tab‘atü’s-Selefiyye (13 Cilt)',
    shamelaBookUrl: 'https://shamela.ws/book/1673',
    estimatedPages: 8400,
  },
  5756: {
    shamelaBookId: 5756,
    titleTr: 'Umdetü’l-Kârî Şerhu Sahîhi’l-Buhârî',
    titleAr: 'عمدة القاري شرح صحيح البخاري',
    authorTr: 'Bedrüddin el-Aynî',
    authorAr: 'بدر الدين العيني',
    authorDeath: 'ö. 855/1451',
    editionNote: 'Dâru İhyâi’t-Türâsi’l-Arabî (25 Cilt)',
    shamelaBookUrl: 'https://shamela.ws/book/5756',
    estimatedPages: 9800,
  },
  1711: {
    shamelaBookId: 1711,
    titleTr: 'el-Minhâc Şerhu Sahîhi Müslim',
    titleAr: 'المنهاج شرح صحيح مسلم بن الحجاج',
    authorTr: 'İmam en-Nevevî',
    authorAr: 'الإمام يحيى بن شرف النووي',
    authorDeath: 'ö. 676/1277',
    editionNote: 'Dâru İhyâi’t-Türâsi’l-Arabî (18 Cilt)',
    shamelaBookUrl: 'https://shamela.ws/book/1711',
    estimatedPages: 4100,
  },
  122406: {
    shamelaBookId: 122406,
    titleTr: 'İkmâlü’l-Mu‘lim bi-Fevâidi Müslim',
    titleAr: 'إكمال المعلم بفوائد مسلم',
    authorTr: 'Kâdî İyâz',
    authorAr: 'القاضي عياض بن موسى اليحصبي',
    authorDeath: 'ö. 544/1149',
    editionNote: 'Dâru’l-Vefâ (8 Cilt)',
    shamelaBookUrl: 'https://shamela.ws/book/122406',
    estimatedPages: 4800,
  },
  1712: {
    shamelaBookId: 1712,
    titleTr: 'ed-Dîbâc alâ Sahîhi Müslim',
    titleAr: 'الديباج على صحيح مسلم بن الحجاج',
    authorTr: 'Celâleddin es-Süyûtî',
    authorAr: 'جلال الدين السيوطي',
    authorDeath: 'ö. 911/1505',
    editionNote: 'Dâru İbn Affân (6 Cilt)',
    shamelaBookUrl: 'https://shamela.ws/book/1712',
    estimatedPages: 1900,
  },
  5760: {
    shamelaBookId: 5760,
    titleTr: 'Avnü’l-Ma‘bûd ve Hâşiyetü İbni’l-Kayyim',
    titleAr: 'عون المعبود وحاشية ابن القيم',
    authorTr: 'Şemsülhak el-Azîmâbâdî',
    authorAr: 'محمد شمس الحق العظيم آبادي',
    authorDeath: 'ö. 1329/1911',
    editionNote: 'Dâru’l-Kütübi’l-İlmiyye (14 Cilt)',
    shamelaBookUrl: 'https://shamela.ws/book/5760',
    estimatedPages: 4700,
  },
  1442: {
    shamelaBookId: 1442,
    titleTr: 'Meâlimü’s-Sünen (Şerhu Süneni Ebî Dâvûd)',
    titleAr: 'معالم السنن',
    authorTr: 'İmam el-Hattâbî',
    authorAr: 'أبو سليمان الخطابي',
    authorDeath: 'ö. 388/998',
    editionNote: 'el-Matbaatü’l-İlmiyye (4 Cilt)',
    shamelaBookUrl: 'https://shamela.ws/book/1442',
    estimatedPages: 1450,
  },
  21662: {
    shamelaBookId: 21662,
    titleTr: 'Tuhfetü’l-Ahvezî bi-Şerhi Câmii’t-Tirmizî',
    titleAr: 'تحفة الأحوذي بشرح جامع الترمذي',
    authorTr: 'Abdurrahman el-Mübârekfûrî',
    authorAr: 'أبو العلا محمد عبد الرحمن المباركفوري',
    authorDeath: 'ö. 1353/1935',
    editionNote: 'Dâru’l-Kütübi’l-İlmiyye (10 Cilt)',
    shamelaBookUrl: 'https://shamela.ws/book/21662',
    estimatedPages: 4900,
  },
  119: {
    shamelaBookId: 119,
    titleTr: 'el-Arfü’ş-Şezî Şerhu Süneni’t-Tirmizî',
    titleAr: 'العرف الشذي شرح سنن الترمذي',
    authorTr: 'Enver Şah el-Keşmîrî',
    authorAr: 'محمد أنور شاه الكشميري',
    authorDeath: 'ö. 1352/1933',
    editionNote: 'Dâru’t-Türâsi’l-Arabî (4 Cilt)',
    shamelaBookUrl: 'https://shamela.ws/book/119',
    estimatedPages: 1900,
  },
  360: {
    shamelaBookId: 360,
    titleTr: 'Zehru’r-Rubâ (Hâşiyetü’s-Süyûtî ale’n-Nesâî)',
    titleAr: 'حاشية السيوطي على سنن النسائي',
    authorTr: 'Celâleddin es-Süyûtî',
    authorAr: 'جلال الدين السيوطي',
    authorDeath: 'ö. 911/1505',
    editionNote: 'Mektebü’l-Matbûâti’l-İslâmiyye (8 Cilt)',
    shamelaBookUrl: 'https://shamela.ws/book/360',
    estimatedPages: 2100,
  },
  522: {
    shamelaBookId: 522,
    titleTr: 'Hâşiyetü’s-Sindî alâ Süneni’n-Nesâî',
    titleAr: 'حاشية السندي على سنن النسائي',
    authorTr: 'Nûreddin es-Sindî',
    authorAr: 'نور الدين أبو الحسن السندي',
    authorDeath: 'ö. 1138/1726',
    editionNote: 'Mektebü’l-Matbûâti’l-İslâmiyye (8 Cilt)',
    shamelaBookUrl: 'https://shamela.ws/book/522',
    estimatedPages: 2100,
  },
  9810: {
    shamelaBookId: 9810,
    titleTr: 'Hâşiyetü’s-Sindî (Kifâyetü’l-Hâce alâ İbn Mâce)',
    titleAr: 'حاشية السندي على سنن ابن ماجه',
    authorTr: 'Nûreddin es-Sindî',
    authorAr: 'نور الدين أبو الحسن السندي',
    authorDeath: 'ö. 1138/1726',
    editionNote: 'Dâru’l-Cîl (2 Cilt)',
    shamelaBookUrl: 'https://shamela.ws/book/9810',
    estimatedPages: 1200,
  },
  791: {
    shamelaBookId: 791,
    titleTr: 'Şerhu Süneni İbn Mâce (Misbâhu’z-Zücâce vb.)',
    titleAr: 'شرح سنن ابن ماجه للسيوطي وغيره',
    authorTr: 'es-Süyûtî, es-Sindî ve el-Hâfız el-Mizzî',
    authorAr: 'السيوطي وعبد الغني الدهلوي وغيرهما',
    authorDeath: 'ö. 911/1505',
    editionNote: 'Kadîmî Kütübkhâne',
    shamelaBookUrl: 'https://shamela.ws/book/791',
    estimatedPages: 450,
  },
  551: {
    shamelaBookId: 551,
    titleTr: 'Şerhu’z-Zürkânî ale’l-Muvatta’',
    titleAr: 'شرح الزرقاني على موطأ الإمام مالك',
    authorTr: 'Muhammed ez-Zürkânî',
    authorAr: 'محمد بن عبد الباقي الزرقاني',
    authorDeath: 'ö. 1122/1710',
    editionNote: 'Mektebetü’s-Sekâfeti’d-Dîniyye (4 Cilt)',
    shamelaBookUrl: 'https://shamela.ws/book/551',
    estimatedPages: 2150,
  },
  6684: {
    shamelaBookId: 6684,
    titleTr: 'el-Müntekâ Şerhu’l-Muvatta’',
    titleAr: 'المنتقى شرح الموطإ',
    authorTr: 'Ebü’l-Velîd el-Bâcî',
    authorAr: 'أبو الوليد سليمان بن خلف الباجي',
    authorDeath: 'ö. 474/1081',
    editionNote: 'Matbaatü’s-Saâde (7 Cilt)',
    shamelaBookUrl: 'https://shamela.ws/book/6684',
    estimatedPages: 2200,
  },
  124910: {
    shamelaBookId: 124910,
    titleTr: 'el-Fethu’r-Rabbânî ve Bülûğu’l-Emânî',
    titleAr: 'الفتح الرباني لترتيب مسند الإمام أحمد ومعه بلوغ الأماني',
    authorTr: 'Ahmed el-Bennâ es-Sââtî',
    authorAr: 'أحمد بن عبد الرحمن البنا الساعاتي',
    authorDeath: 'ö. 1378/1958',
    editionNote: 'Dâru İhyâi’t-Türâsi’l-Arabî (24 Cilt)',
    shamelaBookUrl: 'https://shamela.ws/book/124910',
    estimatedPages: 7200,
  },
  25794: {
    shamelaBookId: 25794,
    titleTr: 'Müsned-i Ahmed Tahkîk ve Şerhi (er-Risâle)',
    titleAr: 'مسند الإمام أحمد بن حنبل - ط الرسالة',
    authorTr: 'Şuayb el-Arnaût ve Tahkîk Heyeti',
    authorAr: 'تحقيق شعيب الأرنؤوط وآخرين',
    authorDeath: 'ö. 1438/2016',
    editionNote: 'Müessesetü’r-Risâle (50 Cilt)',
    shamelaBookUrl: 'https://shamela.ws/book/25794',
    estimatedPages: 22000,
  },
  912: {
    shamelaBookId: 912,
    titleTr: 'Şerhu Müsnedi’d-Dârimî',
    titleAr: 'شرح مسند الدارمي',
    authorTr: 'Merzûk b. Heyyâs ez-Zehrânî',
    authorAr: 'د. مرزوق بن هياس آل مرزوق الزهراني',
    authorDeath: 'Muâsır',
    editionNote: 'Ümmü’l-Kurâ Üniversitesi',
    shamelaBookUrl: 'https://shamela.ws/book/912',
    estimatedPages: 2800,
  },
};

const SHARH_IDS_BY_CORPUS: Record<BookId, { primary: number[]; crossBook: number[] }> = {
  bukhari: { primary: [1673, 5756], crossBook: [1711] },
  muslim: { primary: [1711, 122406, 1712], crossBook: [1673] },
  abudawud: { primary: [5760, 1442], crossBook: [1673, 1711] },
  tirmidhi: { primary: [21662, 119], crossBook: [1673, 1711] },
  nasai: { primary: [360, 522], crossBook: [1673, 1711] },
  ibnmajah: { primary: [9810, 791], crossBook: [1673, 21662] },
  malik: { primary: [551, 6684], crossBook: [1673, 1711] },
  ahmad: { primary: [124910, 25794], crossBook: [1673, 1711] },
  darimi: { primary: [912], crossBook: [1673, 1711, 5760] },
};

const ESTIMATED_TOTAL_HADITHS: Record<BookId, number> = {
  bukhari: 7563,
  muslim: 7563,
  abudawud: 5274,
  tirmidhi: 3956,
  nasai: 5761,
  ibnmajah: 4341,
  malik: 1850,
  ahmad: 27647,
  darimi: 3503,
};

export const ALLOWED_SHARH_BOOK_IDS = new Set<number>(Object.keys(SHARH_CATALOG).map(Number));

export function getSharhBooksForCorpus(bookId: BookId): SharhBookMeta[] {
  const cfg = SHARH_IDS_BY_CORPUS[bookId];
  const result: SharhBookMeta[] = [];
  cfg.primary.forEach((id, idx) => {
    const item = SHARH_CATALOG[id];
    if (item) {
      const { estimatedPages: _ep, ...meta } = item;
      result.push({ ...meta, isPrimary: idx === 0, isCrossBook: false });
    }
  });
  cfg.crossBook.forEach((id) => {
    const item = SHARH_CATALOG[id];
    if (item) {
      const { estimatedPages: _ep, ...meta } = item;
      result.push({ ...meta, isPrimary: false, isCrossBook: true });
    }
  });
  return result;
}

const AR_SHARH_STOPWORDS = new Set([
  'حدثنا', 'اخبرنا', 'انبانا', 'ثنا', 'انا', 'حدثني', 'اخبرني', 'عن', 'قال', 'قالت', 'قالوا',
  'فقال', 'فقالت', 'يقول', 'تقول', 'سمعت', 'سمع', 'رايت', 'ان', 'انه', 'انها', 'انما',
  'رسول', 'الله', 'صلي', 'عليه', 'وسلم', 'النبي', 'رضي', 'عنه', 'عنها', 'عنهما', 'عنهم',
  'تعالي', 'عز', 'وجل', 'سبحانه', 'ابن', 'ابي', 'ابو', 'بن', 'عبد', 'الرحمن', 'كان', 'كانت',
  'يكون', 'في', 'من', 'الي', 'علي', 'ما', 'لا', 'لم', 'لن', 'قد', 'ثم', 'او', 'هو', 'هي',
  'هم', 'هذا', 'هذه', 'ذلك', 'تلك', 'التي', 'الذي', 'الذين', 'اذا', 'حين', 'لما', 'يا', 'ايها',
  'فان', 'وان', 'ولم', 'فقد', 'وقد', 'عند', 'بعد', 'قبل', 'بين', 'غير', 'مثل', 'كل', 'بعض',
  'احد', 'رجل', 'الناس', 'يعني', 'ابيه', 'جده', 'يوم', 'ليله', 'شيء', 'حتي', 'مع', 'له', 'لها',
  'لهم', 'به', 'بها', 'بهم', 'فيه', 'فيها', 'منه', 'منها', 'عليه', 'عليها', 'اليه', 'اليها',
]);

function decodeEntities(raw: string): string {
  return raw
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&laquo;/gi, '«')
    .replace(/&raquo;/gi, '»')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n > 0 && n < 0x10ffff ? String.fromCodePoint(n) : '';
    });
}

function normalizeArabicForMatch(text: string): string {
  return text
    .replace(/[\u064B-\u065F\u0670\u0640\u06D6-\u06ED]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/[ىئ]/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ﷺ/g, ' ')
    .replace(/[«»""''()\[\]{}﴿﴾،؛:.!?؟\-–—/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function asciiToArabicIndic(num: number): string {
  return String(num).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}

function stripHonorificsFromArabic(raw: string): string {
  return raw
    .replace(/صلى الله عليه وسلم/g, ' ')
    .replace(/صلي الله عليه وسلم/g, ' ')
    .replace(/رضي الله عنه[ما]*/g, ' ')
    .replace(/عليه السلام/g, ' ')
    .replace(/عز وجل/g, ' ')
    .replace(/تبارك وتعالي/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Strips leading isnâd chain from an Arabic hadith to isolate the prophetic matn.
 */
function extractArabicMatnCore(rawAr: string): string {
  // First check for explicit prophetic quotation after "رسول الله" / "النبي" (common in Shamela & Sunnah editions)
  const quoteMatch = rawAr.match(
    /(?:رَسُولُ\s*اللَّهِ|رسول\s*الله|النَّبِيُّ|النبي)[\s\S]{0,60}?["«]([^"»]{12,})["»]/,
  );
  if (quoteMatch && quoteMatch[1]) {
    const quoted = stripHonorificsFromArabic(normalizeArabicForMatch(quoteMatch[1]));
    if (quoted.length >= 10) return quoted;
  }

  const norm = stripHonorificsFromArabic(normalizeArabicForMatch(rawAr));
  if (!norm) return '';

  // Remove leading hadith numbering like "1 - " or "١٢٣ - "
  const cleaned = norm.replace(/^[0-9٠-٩]+\s+/, '').trim();

  // Common matn boundary triggers after narrator chain
  const matnCues = [
    'سمعت رسول الله يقول',
    'سمعت النبي يقول',
    'ان رسول الله قال',
    'ان النبي قال',
    'قال رسول الله',
    'قال النبي',
    'عن النبي قال',
    'عن رسول الله قال',
    'كان رسول الله',
    'كان النبي',
    'نهي رسول الله',
    'نهي النبي',
    'امر رسول الله',
    'امر النبي',
    'سئل رسول الله',
    'سئل النبي',
    'رسول الله يقول',
    'النبي يقول',
    'رسول الله',
    'النبي',
  ];

  let bestAfter = -1;
  for (const cue of matnCues) {
    const idx = cleaned.indexOf(cue);
    if (idx !== -1) {
      const after = idx + cue.length;
      if (cleaned.length - after >= 12 && after > bestAfter && idx < cleaned.length * 0.92) {
        bestAfter = after;
      }
    }
  }

  let matn = bestAfter > 0 ? cleaned.slice(bestAfter).trim() : cleaned;
  // Trim leading transition words ("قال", "يقول", "انه", "ان")
  matn = matn.replace(/^(?:قال|قالت|فقال|فقالت|يقول|تقول|انه|انها|ان|في)\s+/g, '').trim();
  matn = matn.replace(/^(?:قال|قالت|فقال|فقالت|يقول|تقول|انه|انها|ان)\s+/g, '').trim();
  return matn || cleaned;
}

/**
 * Builds progressive Arabic search queries ordered from most specific matn clause
 * to shorter distinctive glosses, number-assisted Hâşiye lookups, and Bâb heading fallback.
 */
function buildSharhQueries(
  hadith: HadithRecord,
  isCrossBook: boolean,
): {
  queries: string[];
  matnTokens: string[];
  matnBigrams: string[];
} {
  const rawAr = hadith.textAr ?? '';
  const matn = extractArabicMatnCore(rawAr);
  const allWords = matn
    .split(' ')
    .filter((w) => w.length >= 2 && !/^[0-9٠-٩]+$/.test(w));

  const contentWords = allWords.filter((w) => w.length >= 3 && !AR_SHARH_STOPWORDS.has(w));
  const uniqueContent = Array.from(new Set(contentWords));

  const matnBigrams: string[] = [];
  for (let i = 0; i < Math.min(allWords.length - 1, 24); i++) {
    const a = allWords[i];
    const b = allWords[i + 1];
    if (!AR_SHARH_STOPWORDS.has(a) || !AR_SHARH_STOPWORDS.has(b)) {
      matnBigrams.push(`${a} ${b}`);
    }
  }

  const queries: string[] = [];
  const pushQuery = (q: string) => {
    const trimmed = q.replace(/\s+/g, ' ').trim();
    if (trimmed.length >= 4 && !queries.includes(trimmed)) {
      queries.push(trimmed);
    }
  };

  // Query 1: Opening 5-6 words of the matn (exact classical quote match)
  if (allWords.length >= 4) {
    pushQuery(allWords.slice(0, Math.min(6, allWords.length)).join(' '));
  }

  // Query 2: Compact 3-4 distinctive content words from opening matn
  if (uniqueContent.length >= 3) {
    pushQuery(uniqueContent.slice(0, Math.min(4, uniqueContent.length)).join(' '));
  }

  // Query 3: Short 2-3 word gloss (handles concise Hâşiyes like Süyûtî & Sindî)
  if (uniqueContent.length >= 2) {
    pushQuery(uniqueContent.slice(0, 2).join(' '));
  } else if (allWords.length >= 2) {
    pushQuery(allWords.slice(0, 3).join(' '));
  }

  // Query 4: Mid-matn or rarest distinctive words
  if (uniqueContent.length >= 5) {
    pushQuery(uniqueContent.slice(2, 5).join(' '));
  } else if (uniqueContent.length >= 2) {
    const rarest = [...uniqueContent].sort((a, b) => b.length - a.length).slice(0, 3);
    pushQuery(rarest.join(' '));
  }

  // Query 5: Number-assisted Hâşiye query (e.g. "٧٥ الاعمال" for Süyûtî/Sindî numbered glosses)
  if (!isCrossBook && hadith.hadithNumber > 0 && uniqueContent.length >= 1) {
    pushQuery(`${asciiToArabicIndic(hadith.hadithNumber)} ${uniqueContent[0]}`);
  }

  // Query 6: Bâb heading fallback (when available)
  if (hadith.babNameAr) {
    const normBab = stripHonorificsFromArabic(normalizeArabicForMatch(hadith.babNameAr))
      .replace(/^[0-9٠-٩]+\s+/, '')
      .replace(/^باب\s+/, '')
      .trim();
    const babWords = normBab.split(' ').filter((w) => w.length >= 2).slice(0, 5);
    if (babWords.length >= 2) {
      pushQuery(babWords.join(' '));
    }
  }

  return {
    queries: queries.slice(0, 6),
    matnTokens: uniqueContent.slice(0, 18),
    matnBigrams: Array.from(new Set(matnBigrams)).slice(0, 16),
  };
}

interface TurathSearchHit {
  book_id: number;
  meta: string;
  snip: string;
  text: string;
}

interface ParsedTurathMeta {
  headings?: string[];
  page_id?: number;
  page?: number;
  vol?: string | number;
  book_name?: string;
  author_name?: string;
}

function parseMetaSafe(rawMeta: string | ParsedTurathMeta | undefined): ParsedTurathMeta {
  if (!rawMeta) return {};
  if (typeof rawMeta === 'object') return rawMeta;
  try {
    return JSON.parse(rawMeta) as ParsedTurathMeta;
  } catch {
    return {};
  }
}

/**
 * Strips all HTML tags safely on the server and segments classical Arabic sharh text
 * into clean paragraphs + separated footnote text.
 */
function parseSharhHtmlToPlain(rawHtmlOrText: string): {
  paragraphs: string[];
  footnote?: string;
} {
  if (!rawHtmlOrText) return { paragraphs: [] };

  // Remove Shamela interactive tag anchors if present
  const noBtnTags = rawHtmlOrText.replace(/<a[^>]*class=["']btn_tag[^>]*>[\s\S]*?<\/a>/gi, '');

  // Separate footnote block on <hr> or Shamela horizontal rule separators
  let mainRaw = noBtnTags;
  let footRaw = '';
  const hrSplit = noBtnTags.split(/<hr\s*\/?>/i);
  if (hrSplit.length > 1) {
    mainRaw = hrSplit[0];
    footRaw = hrSplit.slice(1).join('\n');
  } else {
    const ruleSplit = noBtnTags.split(/\n\s*[─_=═\-]{5,}\s*\n/);
    if (ruleSplit.length > 1) {
      mainRaw = ruleSplit[0];
      footRaw = ruleSplit.slice(1).join('\n');
    }
  }

  const convertBlockBreaks = (input: string): string => {
    return decodeEntities(
      input
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
        .replace(/<[^>]+>/g, ''),
    )
      .replace(/\u200f|\u200e/g, '')
      .replace(/\r/g, '');
  };

  const mainClean = convertBlockBreaks(mainRaw);
  const paragraphs = mainClean
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length > 0 && !/^[─_=═\-]+$/.test(line));

  const footClean = footRaw
    ? convertBlockBreaks(footRaw)
        .split(/\n+/)
        .map((line) => line.replace(/\s+/g, ' ').trim())
        .filter((line) => line.length > 0)
        .join('\n')
    : '';

  return {
    paragraphs,
    footnote: footClean || undefined,
  };
}

function cleanSnippet(snipHtml: string): string {
  return decodeEntities(snipHtml.replace(/<[^>]+>/g, ' '))
    .replace(/\u200f|\u200e/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

function scoreCandidateHit(params: {
  hit: TurathSearchHit;
  meta: ParsedTurathMeta;
  hadith: HadithRecord;
  matnTokens: string[];
  matnBigrams: string[];
  sharhBook: SharhBookInternal;
  isCrossBook: boolean;
}): number {
  const { hit, meta, hadith, matnTokens, matnBigrams, sharhBook, isCrossBook } = params;
  const pageNorm = normalizeArabicForMatch(
    decodeEntities((hit.text ?? '').replace(/<[^>]+>/g, ' ')),
  );
  const snipNorm = normalizeArabicForMatch(
    decodeEntities((hit.snip ?? '').replace(/<[^>]+>/g, ' ')),
  );
  const headingsNorm = (meta.headings ?? []).map((h) => normalizeArabicForMatch(h));
  const headingsJoined = headingsNorm.join(' ');

  let score = 0;

  // 1. Matn content token overlap
  let matchedTokens = 0;
  for (const tok of matnTokens) {
    if (pageNorm.includes(tok)) {
      matchedTokens++;
      score += tok.length >= 5 ? 6 : 4;
    }
  }
  const coverage = matnTokens.length > 0 ? matchedTokens / matnTokens.length : 0;
  score += coverage * 35;

  // 2. Contiguous bigram match (strong signal of exact matn quotation)
  let bigramHits = 0;
  for (const bg of matnBigrams) {
    if (pageNorm.includes(bg)) {
      bigramHits++;
      score += 11;
    }
  }

  // 3. Classical commentary lemma markers ("قوله:", "(...)", "باب", "الشرح")
  if (/قوله\s*:?\s*\(?/.test(snipNorm) || /قوله\s*:/.test(pageNorm.slice(0, 600))) {
    score += 14;
  }
  if (/\([^)]{6,80}\)/.test(hit.snip ?? '')) {
    score += 7;
  }

  // 4. Bâb heading alignment (critical for repeated hadiths in Bukhari/Muslim!)
  if (hadith.babNameAr && headingsJoined) {
    const babTokens = normalizeArabicForMatch(hadith.babNameAr)
      .split(' ')
      .filter((w) => w.length >= 3 && !AR_SHARH_STOPWORDS.has(w) && w !== 'باب');
    if (babTokens.length > 0) {
      let babMatches = 0;
      for (const bt of babTokens) {
        if (headingsJoined.includes(bt)) babMatches++;
      }
      const babRatio = babMatches / babTokens.length;
      if (babRatio >= 0.4) {
        score += 34 * babRatio;
      }
    }
  }

  // 5. Kitâb / Section number alignment in headings (e.g., "٢ - كتاب الإيمان")
  if (!isCrossBook && hadith.sectionNumber && hadith.sectionNumber > 0 && headingsNorm.length > 0) {
    const secAscii = String(hadith.sectionNumber);
    const secAr = asciiToArabicIndic(hadith.sectionNumber);
    const firstHeading = meta.headings?.[0] ?? '';
    if (
      firstHeading.includes(`${secAr} -`) ||
      firstHeading.includes(`${secAscii} -`) ||
      firstHeading.includes(`(${secAr})`) ||
      firstHeading.includes(`[${secAr}]`)
    ) {
      score += 26;
    }
  }

  // 6. Explicit hadith number appearance in page or headings
  let hadithNumMatched = false;
  if (!isCrossBook) {
    const candidateNumbers = new Set<number>([hadith.hadithNumber]);
    const arNumParsed = Number(hadith.arabicNumber);
    if (Number.isInteger(arNumParsed) && arNumParsed > 0) {
      candidateNumbers.add(arNumParsed);
    }
    const rawPageText = hit.text ?? '';
    const rawHeadings = (meta.headings ?? []).join(' ');
    for (const num of candidateNumbers) {
      const arNum = asciiToArabicIndic(num);
      const markers = [
        `[${arNum}]`,
        `(${arNum})`,
        `${arNum} -`,
        `[${num}]`,
        `(${num})`,
        `${num} -`,
      ];
      if (markers.some((m) => rawHeadings.includes(m))) {
        score += 46;
        hadithNumMatched = true;
        break;
      }
      if (markers.some((m) => rawPageText.includes(m))) {
        score += 30;
        hadithNumMatched = true;
        break;
      }
    }
  }

  // 7. Sequential positional alignment for same-book sharhs (breaks ties for repeated hadiths)
  const pageId = Number(meta.page_id ?? 0);
  if (!isCrossBook && pageId > 0 && sharhBook.estimatedPages > 0) {
    const totalInBook = ESTIMATED_TOTAL_HADITHS[hadith.bookId] || 5000;
    const expectedRatio = Math.min(1, Math.max(0, hadith.hadithNumber / totalInBook));
    const actualRatio = Math.min(1, Math.max(0, pageId / sharhBook.estimatedPages));
    const dist = Math.abs(expectedRatio - actualRatio);
    score += Math.max(0, 34 * (1 - dist * 1.45));
  }

  // Require at least minimal overlap when matnTokens exist (unless exact hadith number matched in a concise Hâşiye)
  if (matnTokens.length >= 3 && matchedTokens === 0 && bigramHits === 0 && !hadithNumMatched) {
    score = Math.min(score, 5);
  }

  return Math.round(score * 10) / 10;
}

// Bounded in-memory caches
const sharhLookupCache = new Map<string, HadithSharhResponse>();
const sharhPageCache = new Map<string, SharhPageContent>();
const MAX_LOOKUP_CACHE = 350;
const MAX_PAGE_CACHE = 500;

function setBoundedCache<K, V>(map: Map<K, V>, key: K, value: V, maxSize: number) {
  if (map.size >= maxSize) {
    const firstKey = map.keys().next().value;
    if (firstKey !== undefined) map.delete(firstKey);
  }
  map.set(key, value);
}

async function fetchTurathSearch(
  shamelaBookId: number,
  query: string,
): Promise<TurathSearchHit[]> {
  if (!ALLOWED_SHARH_BOOK_IDS.has(shamelaBookId)) {
    throw new Error('Geçersiz Shamela şerh kitabı kimliği.');
  }
  const url = `https://api.turath.io/search?q=${encodeURIComponent(query)}&book=${shamelaBookId}&ver=3`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KutubiTisaArchive/1.0)' },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { data?: TurathSearchHit[] };
    return Array.isArray(data.data) ? data.data : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Fetches a single Shamela.ws sharh page either from Shamela's Turath page index
 * or directly from live https://shamela.ws/book/{bookId}/{pageId}.
 */
export async function fetchShamelaSharhPage(
  shamelaBookId: number,
  pageId: number,
  preferLiveShamela = false,
): Promise<SharhPageContent | null> {
  if (!ALLOWED_SHARH_BOOK_IDS.has(shamelaBookId)) {
    throw new Error('İzin verilmeyen şerh kaynağı.');
  }
  if (!Number.isInteger(pageId) || pageId < 1 || pageId > 50000) {
    throw new Error('Geçersiz Shamela sayfa numarası.');
  }

  const cacheKey = `${shamelaBookId}:${pageId}:${preferLiveShamela ? 'live' : 'idx'}`;
  const cached = sharhPageCache.get(cacheKey);
  if (cached) return cached;

  const shamelaUrl = `https://shamela.ws/book/${shamelaBookId}/${pageId}`;

  // Fetch Turath metadata (vol, printed page, headings) in parallel or first
  const fetchTurathPage = async (): Promise<SharhPageContent | null> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch(
        `https://api.turath.io/page?book_id=${shamelaBookId}&pg=${pageId}&ver=3`,
        {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KutubiTisaArchive/1.0)' },
          signal: controller.signal,
        },
      );
      if (!res.ok) return null;
      const data = (await res.json()) as { meta?: string; text?: string };
      if (!data.text) return null;
      const meta = parseMetaSafe(data.meta);
      const { paragraphs, footnote } = parseSharhHtmlToPlain(data.text);
      if (paragraphs.length === 0) return null;
      return {
        shamelaBookId,
        pageId,
        vol: String(meta.vol ?? '1'),
        printedPage: Number(meta.page ?? pageId),
        headings: Array.isArray(meta.headings) ? meta.headings : [],
        paragraphs,
        footnote,
        shamelaUrl,
        source: 'shamela-index',
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  };

  const fetchLiveShamelaHtml = async (
    fallbackMeta?: Pick<SharhPageContent, 'vol' | 'printedPage' | 'headings'>,
  ): Promise<SharhPageContent | null> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 11000);
    try {
      const res = await fetch(shamelaUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KutubiTisaArchive/1.0)' },
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const html = await res.text();
      const nassMatch = html.match(/<div class=["']nass[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
      if (!nassMatch) return null;
      const { paragraphs, footnote } = parseSharhHtmlToPlain(nassMatch[1]);
      if (paragraphs.length === 0) return null;

      // Extract printed page / vol if shown in Shamela breadcrumb/header
      let vol = fallbackMeta?.vol ?? '';
      let printedPage = fallbackMeta?.printedPage ?? pageId;
      const partMatch = html.match(/الجزء\s*[:：]?\s*([0-9٠-٩]+)/);
      if (!vol && partMatch) vol = partMatch[1];
      const pgMatch = html.match(/صفحة\s*[:：]?\s*([0-9٠-٩]+)/);
      if (!fallbackMeta && pgMatch) {
        const ascii = pgMatch[1].replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
        if (Number(ascii) > 0) printedPage = Number(ascii);
      }

      return {
        shamelaBookId,
        pageId,
        vol: vol || '1',
        printedPage,
        headings: fallbackMeta?.headings ?? [],
        paragraphs,
        footnote,
        shamelaUrl,
        source: 'shamela-live',
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  };

  let result: SharhPageContent | null = null;
  if (preferLiveShamela) {
    const idxData = await fetchTurathPage();
    const liveData = await fetchLiveShamelaHtml(
      idxData
        ? { vol: idxData.vol, printedPage: idxData.printedPage, headings: idxData.headings }
        : undefined,
    );
    result = liveData ?? idxData;
  } else {
    result = (await fetchTurathPage()) ?? (await fetchLiveShamelaHtml());
  }

  if (result) {
    setBoundedCache(sharhPageCache, cacheKey, result, MAX_PAGE_CACHE);
  }
  return result;
}

/**
 * Finds and ranks the classical commentary (şerh) for a given hadith on Shamela.ws.
 */
export async function findShamelaSharhForHadith(params: {
  hadith: HadithRecord;
  requestedSharhBookId?: number;
  forceLiveShamela?: boolean;
}): Promise<HadithSharhResponse> {
  const startedAt = Date.now();
  const { hadith, requestedSharhBookId, forceLiveShamela = false } = params;
  const availableSharhs = getSharhBooksForCorpus(hadith.bookId);

  let activeSharhMeta = availableSharhs[0];
  if (requestedSharhBookId !== undefined) {
    if (!ALLOWED_SHARH_BOOK_IDS.has(requestedSharhBookId)) {
      throw new Error('Seçilen şerh kaynağı desteklenen Shamela listesinde değil.');
    }
    const foundInList = availableSharhs.find((s) => s.shamelaBookId === requestedSharhBookId);
    if (foundInList) {
      activeSharhMeta = foundInList;
    } else {
      const cat = SHARH_CATALOG[requestedSharhBookId];
      const { estimatedPages: _ep, ...meta } = cat;
      activeSharhMeta = { ...meta, isPrimary: false, isCrossBook: true };
    }
  }

  const cacheKey = `${hadith.bookId}:${hadith.hadithNumber}:${activeSharhMeta.shamelaBookId}`;
  if (!forceLiveShamela) {
    const cached = sharhLookupCache.get(cacheKey);
    if (cached) {
      return { ...cached, tookMs: Date.now() - startedAt };
    }
  }

  if (!hadith.textAr || hadith.textAr.trim().length < 6) {
    return {
      bookId: hadith.bookId,
      hadithNumber: hadith.hadithNumber,
      availableSharhs,
      activeSharh: activeSharhMeta,
      matched: false,
      confidence: 'none',
      otherLocations: [],
      tookMs: Date.now() - startedAt,
      message: 'Bu rivayetin Arapça metni bulunamadığı için Shamela.ws üzerinde şerh eşleştirmesi yapılamadı.',
    };
  }

  const sharhInternal = SHARH_CATALOG[activeSharhMeta.shamelaBookId];
  const { queries, matnTokens, matnBigrams } = buildSharhQueries(
    hadith,
    Boolean(activeSharhMeta.isCrossBook),
  );

  // Deduplicated candidate map by pageId
  const candidates = new Map<
    number,
    {
      hit: TurathSearchHit;
      meta: ParsedTurathMeta;
      score: number;
      matchedQuery: string;
    }
  >();

  let usedQuery = queries[0] ?? '';

  for (let qi = 0; qi < queries.length; qi++) {
    const q = queries[qi];
    const hits = await fetchTurathSearch(activeSharhMeta.shamelaBookId, q);
    if (hits.length === 0) continue;

    usedQuery = q;
    for (const hit of hits.slice(0, 15)) {
      const meta = parseMetaSafe(hit.meta);
      const pageId = Number(meta.page_id ?? 0);
      if (!pageId) continue;

      const score = scoreCandidateHit({
        hit,
        meta,
        hadith,
        matnTokens,
        matnBigrams,
        sharhBook: sharhInternal,
        isCrossBook: Boolean(activeSharhMeta.isCrossBook),
      });

      const prev = candidates.get(pageId);
      if (!prev || score > prev.score) {
        candidates.set(pageId, { hit, meta, score, matchedQuery: q });
      }
    }

    // Stop early if we already have a strong confident match
    const bestSoFar = Math.max(...Array.from(candidates.values()).map((c) => c.score), 0);
    if (bestSoFar >= 55 || (qi >= 1 && candidates.size >= 3)) {
      break;
    }
  }

  const ranked = Array.from(candidates.values()).sort((a, b) => b.score - a.score);

  if (ranked.length === 0 || ranked[0].score < 12) {
    const emptyResponse: HadithSharhResponse = {
      bookId: hadith.bookId,
      hadithNumber: hadith.hadithNumber,
      availableSharhs,
      activeSharh: activeSharhMeta,
      matched: false,
      confidence: 'none',
      matchedQuery: usedQuery || undefined,
      otherLocations: [],
      tookMs: Date.now() - startedAt,
      message: `${activeSharhMeta.titleTr} içinde bu rivayete ait doğrudan şerh kaydı bulunamadı. Yukarıdaki diğer klasik şerh kaynaklarını deneyebilirsiniz.`,
    };
    setBoundedCache(sharhLookupCache, cacheKey, emptyResponse, MAX_LOOKUP_CACHE);
    return emptyResponse;
  }

  const best = ranked[0];
  const bestPageId = Number(best.meta.page_id ?? 0);

  // Build page content (optionally pulling live HTML straight from shamela.ws when requested)
  let pageContent: SharhPageContent | null = null;
  if (forceLiveShamela) {
    pageContent = await fetchShamelaSharhPage(activeSharhMeta.shamelaBookId, bestPageId, true);
  }
  if (!pageContent) {
    const { paragraphs, footnote } = parseSharhHtmlToPlain(best.hit.text ?? '');
    if (paragraphs.length > 0) {
      pageContent = {
        shamelaBookId: activeSharhMeta.shamelaBookId,
        pageId: bestPageId,
        vol: String(best.meta.vol ?? '1'),
        printedPage: Number(best.meta.page ?? bestPageId),
        headings: Array.isArray(best.meta.headings) ? best.meta.headings : [],
        paragraphs,
        footnote,
        shamelaUrl: `https://shamela.ws/book/${activeSharhMeta.shamelaBookId}/${bestPageId}`,
        source: 'shamela-index',
      };
    } else {
      pageContent = await fetchShamelaSharhPage(activeSharhMeta.shamelaBookId, bestPageId, false);
    }
  }

  const otherLocations: SharhMatchLocation[] = ranked.slice(0, 6).map((entry) => {
    const pid = Number(entry.meta.page_id ?? 0);
    return {
      pageId: pid,
      vol: String(entry.meta.vol ?? '1'),
      printedPage: Number(entry.meta.page ?? pid),
      headings: Array.isArray(entry.meta.headings) ? entry.meta.headings : [],
      snippet: cleanSnippet(entry.hit.snip ?? ''),
      score: entry.score,
      shamelaUrl: `https://shamela.ws/book/${activeSharhMeta.shamelaBookId}/${pid}`,
    };
  });

  const confidence: HadithSharhResponse['confidence'] =
    best.score >= 62 ? 'high' : best.score >= 32 ? 'medium' : 'broad';

  const response: HadithSharhResponse = {
    bookId: hadith.bookId,
    hadithNumber: hadith.hadithNumber,
    availableSharhs,
    activeSharh: activeSharhMeta,
    matched: Boolean(pageContent),
    confidence: pageContent ? confidence : 'none',
    matchedQuery: best.matchedQuery,
    page: pageContent ?? undefined,
    otherLocations,
    tookMs: Date.now() - startedAt,
  };

  setBoundedCache(sharhLookupCache, cacheKey, response, MAX_LOOKUP_CACHE);
  return response;
}
