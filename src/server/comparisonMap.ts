import { BOOKS_BY_ID } from '../data/booksMeta.ts';
import {
  MAIN_CATEGORIES_BY_ID,
  SUBCATEGORIES_BY_ID,
  classifyHadithRecord,
  normalizeForClassification,
} from '../data/hadithTaxonomy.ts';
import type {
  ClassificationMatchSource,
  ComparisonMapHadithNode,
  ComparisonMapMatchType,
  ComparisonMapPair,
  ComparisonMapResponse,
  ComparisonMapSharedTerm,
  ComparisonMapTopicCluster,
  ComparisonMapTopicHit,
  HadithRecord,
} from '../types/hadith.ts';

const TR_COMPARE_STOPWORDS = new Set([
  've',
  'veya',
  'ile',
  'icin',
  'için',
  'gibi',
  'kadar',
  'daha',
  'cok',
  'çok',
  'olan',
  'olarak',
  'oldu',
  'olur',
  'olsa',
  'olsun',
  'oldugu',
  'oldugunu',
  'oldugunda',
  'bir',
  'iki',
  'uc',
  'her',
  'hic',
  'hiç',
  'tum',
  'tüm',
  'butun',
  'bütün',
  'bazi',
  'bazı',
  'kendi',
  'sonra',
  'once',
  'önce',
  'uzere',
  'üzere',
  'uzerine',
  'üzerine',
  'icin',
  'diye',
  'gore',
  'göre',
  'karsi',
  'karşı',
  'bunun',
  'bunlar',
  'sunlar',
  'onun',
  'onlar',
  'onlara',
  'onlardan',
  'bana',
  'sana',
  'bize',
  'size',
  'beni',
  'seni',
  'bizi',
  'sizi',
  'benim',
  'senin',
  'bizim',
  'sizin',
  'kimse',
  'kisi',
  'kişi',
  'sey',
  'şey',
  'seyi',
  'seyler',
  'zaman',
  'vakit',
  'ancak',
  'fakat',
  'lakin',
  'cunku',
  'çünkü',
  'eger',
  'eğer',
  'ise',
  'degil',
  'değil',
  'vardir',
  'vardır',
  'yoktur',
  'etti',
  'eder',
  'etme',
  'etmek',
  'edildi',
  'edildigine',
  'edilir',
  'edilen',
  'dedi',
  'dediler',
  'derdi',
  'sordu',
  'soyledi',
  'söyledi',
  'soyle',
  'şöyle',
  'boyle',
  'böyle',
  'buyurdu',
  'buyurdular',
  'buyurmustur',
  'anlatiyor',
  'anlatıyor',
  'anlattigina',
  'naklettigine',
  'haber',
  'verdi',
  'verdigine',
  'rivayet',
  'rivayete',
  'rivayetle',
  'rivayetinde',
  'radiyallahu',
  'radıyallahu',
  'anh',
  'anha',
  'anhuma',
  'anhum',
  'sallallahu',
  'aleyhi',
  'vesellem',
  'selleme',
  'sav',
  'resulullah',
  'rasulullah',
  'resulu',
  'resulunun',
  'peygamber',
  'peygamberimiz',
  'peygamberin',
  'nebi',
  'efendimiz',
  'hazreti',
  'ey',
  'ya',
  'ki',
  'da',
  'de',
  'mi',
  'mu',
  'ne',
  'bu',
  'su',
  'şu',
  'o',
  'ben',
  'sen',
  'biz',
  'siz',
  'hem',
  'ama',
  'yine',
  'artik',
  'artık',
  'hemen',
  'oraya',
  'burada',
  'orada',
  'nasil',
  'nasıl',
  'neden',
  'nicin',
  'niçin',
  'hangi',
  'kim',
  'kime',
  'kimi',
  'biri',
  'birisi',
  'birini',
  'birine',
  'birinin',
  'geldi',
  'gitti',
  'aldi',
  'aldı',
  'yapti',
  'yaptı',
  'yapar',
  'yapan',
  'yapmak',
  'gordu',
  'gördü',
  'isitti',
  'işitti',
  'isittim',
  'işittim',
  'duydum',
  'baktim',
  'gelip',
  'gidip',
  'allahin',
  'allaha',
  'allah',
  'ebul',
  'ebu',
  'ibn',
  'ibni',
  'bin',
  'binti',
  'hureyre',
  'hüreyre',
  'omer',
  'ömer',
  'aise',
  'aişe',
  'ayse',
  'ayşe',
  'enes',
  'abbas',
  'mesud',
  'cabir',
  'said',
  'hudri',
  'malik',
  'hattab',
  'bekir',
  'osman',
  'ali',
  'demistir',
  'demiştir',
  'soyledigini',
  'söylediğini',
  'soylemistir',
  'söylemiştir',
  'buyurmustur',
  'buyurmuştur',
  'hadis',
  'hadisi',
  'hadisin',
  'hadiste',
  'buhari',
  'buhârî',
  'muslim',
  'müslim',
  'tirmizi',
  'tirmizî',
  'nesai',
  'davud',
  'mace',
  'malik',
  'ahmed',
  'darimi',
  'diger',
  'diğer',
  'baska',
  'başka',
  'kimseden',
  'kimseler',
  'kimseye',
  'leyse',
  'leysi',
  'el-leysi',
]);

const AR_COMPARE_STOPWORDS = new Set([
  'من',
  'في',
  'على',
  'الي',
  'إلى',
  'عن',
  'ان',
  'إن',
  'انها',
  'انه',
  'كان',
  'كانت',
  'يكون',
  'قال',
  'قالت',
  'قالوا',
  'يقول',
  'حدثنا',
  'حدثني',
  'اخبرنا',
  'أخبرنا',
  'اخبرني',
  'انبانا',
  'سمعت',
  'سمع',
  'رسول',
  'الله',
  'صلي',
  'صلى',
  'عليه',
  'وسلم',
  'سلم',
  'النبي',
  'نبي',
  'رضي',
  'عنه',
  'عنها',
  'عنهم',
  'عنهما',
  'ابن',
  'بن',
  'ابي',
  'أبي',
  'ابو',
  'أبو',
  'عبد',
  'هذا',
  'هذه',
  'ذلك',
  'تلك',
  'الذي',
  'التي',
  'الذين',
  'التي',
  'ما',
  'لا',
  'لم',
  'لن',
  'قد',
  'ثم',
  'او',
  'أو',
  'بل',
  'هل',
  'هو',
  'هي',
  'هم',
  'انت',
  'انا',
  'نحن',
  'له',
  'لها',
  'لهم',
  'بها',
  'به',
  'بهم',
  'فيه',
  'فيها',
  'فيهم',
  'منه',
  'منها',
  'منهم',
  'عند',
  'مع',
  'بين',
  'حتي',
  'حتى',
  'اذا',
  'إذا',
  'اذ',
  'إذ',
  'كل',
  'بعض',
  'غير',
  'فان',
  'فإن',
  'فقال',
  'فقالت',
  'فكان',
  'وقد',
  'ولم',
  'ولا',
  'وما',
  'وهو',
  'وهي',
  'اني',
  'إني',
  'انه',
  'يا',
  'ايها',
  'أيها',
  'يوم',
  'رجل',
  'قيل',
]);

function normalizeTurkishBasic(text: string): string {
  return text
    .toLocaleLowerCase('tr-TR')
    .replace(/[âàá]/g, 'a')
    .replace(/[îìí]/g, 'i')
    .replace(/[ûùú]/g, 'u')
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/['’`"“”«»()[\]{},.;:!?…—–\-\/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeArabicBasic(text: string): string {
  return text
    .replace(/[\uFD40-\uFD4F\uFDF0-\uFDFF]/g, ' ')
    .replace(/[\u064B-\u065F\u0670\u0640\u06D6-\u06ED]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\u0621-\u064A\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTurkishIsnadPrefix(rawTr: string): string {
  const lower = rawTr.toLocaleLowerCase('tr-TR');
  const cues = [
    'şöyle buyurdu:',
    'şöyle buyurdu;',
    'şöyle buyurmuştur:',
    'şöyle buyurdu',
    'şöyle dedi:',
    'buyurdu ki:',
    'dedi ki:',
    'buyurmuştur:',
    'buyurdu:',
    'anlattığına göre',
    'rivayet edildiğine göre',
    'naklettiğine göre',
    'haber verdiğine göre',
  ];

  let bestCut = -1;
  for (const cue of cues) {
    const idx = lower.lastIndexOf(cue);
    if (idx !== -1) {
      const after = idx + cue.length;
      if (rawTr.length - after >= 28 && after > bestCut) {
        bestCut = after;
      }
    }
  }

  return bestCut > 0 ? rawTr.slice(bestCut).trim() : rawTr.trim();
}

function stripArabicIsnadPrefix(rawAr: string): string {
  const norm = normalizeArabicBasic(rawAr);
  const markers = ['صلي الله عليه وسلم', 'رسول الله', 'النبي'];
  let bestCut = -1;
  for (const marker of markers) {
    const idx = norm.lastIndexOf(marker);
    if (idx !== -1) {
      const after = idx + marker.length;
      if (norm.length - after >= 20 && after > bestCut) {
        bestCut = after;
      }
    }
  }
  return bestCut > 0 ? norm.slice(bestCut).trim() : norm;
}

function stemTurkishToken(normToken: string): string {
  if (normToken.length >= 7) return normToken.slice(0, 5);
  if (normToken.length >= 5) return normToken.slice(0, 4);
  return normToken;
}

function cleanTurkishDisplayWord(rawWord: string): string {
  // Preserve Arabic loanword hamza/ayn apostrophes like Kur'ân, mü'min, ma'rûf while stripping Turkish case suffixes
  const parts = rawWord.split(/['’]/);
  if (parts.length === 1) return rawWord;
  if (parts.length >= 3) {
    // e.g. Kur'ân'ı -> Kur'ân
    return parts.slice(0, -1).join('');
  }
  const [left, right] = parts;
  // If right part looks like a Turkish case suffix (short vowel/consonant ending) and left >= 4, drop suffix
  if (left.length >= 4 && right.length <= 4 && /^[aıeiouüöydnltcsşkz]+$/i.test(right)) {
    return left;
  }
  // Otherwise join internal hamza/ayn (e.g. Kur'ân -> Kurân, mü'min -> mümin)
  return `${left}${right}`;
}

interface ExtractedHadithProfile {
  node: ComparisonMapHadithNode;
  trStemMap: Map<string, { display: string; weight: number }>;
  trBigrams: Set<string>;
  trBigramDisplay: Map<string, string>;
  arTokenMap: Map<string, number>;
  arBigrams: Set<string>;
  topicWeightMap: Map<string, number>;
  mainCatWeightMap: Map<string, number>;
}

function extractHadithProfile(record: HadithRecord, index: number): ExtractedHadithProfile {
  const book = BOOKS_BY_ID[record.bookId];
  const shortTitle = book?.shortTitle ?? record.bookTitle;
  const citation = `${record.citationPrefix || shortTitle}, #${record.hadithNumber}`;
  const shortLabel = `${shortTitle} #${record.hadithNumber}`;

  const rawTr = (record.textTr ?? '').trim();
  const rawAr = (record.textAr ?? '').trim();

  const wordCountTr = rawTr ? rawTr.split(/\s+/).filter(Boolean).length : 0;
  const wordCountAr = rawAr ? rawAr.split(/\s+/).filter(Boolean).length : 0;

  // 1. Turkish matn extraction (preserve display casing for nice UI chips/highlights)
  const trMatn = stripTurkishIsnadPrefix(rawTr);
  const rawTrWords = trMatn
    .replace(/["“”«»()[\]{},.;:!?…—–\/\\]/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^['’\-]+|['’\-]+$/g, ''))
    .filter(Boolean);

  const trStemMap = new Map<string, { display: string; weight: number }>();
  const orderedTrStems: Array<{ stem: string; display: string }> = [];

  for (const originalWord of rawTrWords) {
    const cleanOrig = cleanTurkishDisplayWord(originalWord);
    const norm = normalizeTurkishBasic(cleanOrig);
    if (norm.length < 3 || /^\d+$/.test(norm)) continue;
    if (TR_COMPARE_STOPWORDS.has(norm) || TR_COMPARE_STOPWORDS.has(cleanOrig.toLocaleLowerCase('tr-TR'))) {
      continue;
    }
    const stem = stemTurkishToken(norm);
    const display = cleanOrig.toLocaleLowerCase('tr-TR');
    orderedTrStems.push({ stem, display });

    const existing = trStemMap.get(stem);
    const weight = norm.length >= 7 ? 2.6 : norm.length >= 5 ? 1.9 : 1.3;
    if (!existing) {
      trStemMap.set(stem, { display, weight });
    } else if (display.length < existing.display.length && display.length >= 4) {
      // Prefer cleaner/shorter root form for display
      trStemMap.set(stem, { display, weight: Math.max(existing.weight, weight) });
    }
  }

  const trBigrams = new Set<string>();
  const trBigramDisplay = new Map<string, string>();
  for (let i = 0; i < orderedTrStems.length - 1; i += 1) {
    const a = orderedTrStems[i];
    const b = orderedTrStems[i + 1];
    if (a.stem === b.stem) continue;
    const key = `${a.stem} ${b.stem}`;
    if (!trBigrams.has(key)) {
      trBigrams.add(key);
      trBigramDisplay.set(key, `${a.display} ${b.display}`);
    }
  }

  // 2. Arabic matn extraction
  const arMatn = rawAr ? stripArabicIsnadPrefix(rawAr) : '';
  const arTokens = arMatn
    .split(' ')
    .filter((w) => w.length >= 3 && /[\u0621-\u064A]/.test(w) && !AR_COMPARE_STOPWORDS.has(w));

  const arTokenMap = new Map<string, number>();
  const orderedArTokens: string[] = [];
  for (const tok of arTokens) {
    // Strip common definite article 'ال' for better root alignment
    const normalizedTok = tok.startsWith('ال') && tok.length >= 5 ? tok.slice(2) : tok;
    if (AR_COMPARE_STOPWORDS.has(normalizedTok)) continue;
    orderedArTokens.push(normalizedTok);
    const weight = normalizedTok.length >= 5 ? 2.5 : normalizedTok.length >= 4 ? 1.8 : 1.3;
    if (!arTokenMap.has(normalizedTok)) {
      arTokenMap.set(normalizedTok, weight);
    }
  }

  const arBigrams = new Set<string>();
  for (let i = 0; i < orderedArTokens.length - 1; i += 1) {
    if (orderedArTokens[i] !== orderedArTokens[i + 1]) {
      arBigrams.add(`${orderedArTokens[i]} ${orderedArTokens[i + 1]}`);
    }
  }

  // 3. Topic classification using Kütüb-i Tis'a canonical taxonomy
  const normTextForClassify = normalizeForClassification(
    [record.textTr ?? '', record.textAr ?? '', (record.topics ?? []).join(' ')].join(' '),
  );
  const normSectionForClassify = normalizeForClassification(
    [record.sectionNameTr ?? '', record.sectionName ?? '', record.babNameAr ?? ''].join(' '),
  );
  const rawHits = classifyHadithRecord(record, normTextForClassify, normSectionForClassify).slice(0, 6);

  const topics: ComparisonMapTopicHit[] = [];
  const topicWeightMap = new Map<string, number>();
  const mainCatWeightMap = new Map<string, number>();
  const mainCatIdsSet = new Set<string>();

  for (const hit of rawHits) {
    const subDef = SUBCATEGORIES_BY_ID[hit.subCategoryId];
    const mainDef = MAIN_CATEGORIES_BY_ID[hit.mainCategoryId];
    if (!subDef || !mainDef) continue;

    topics.push({
      mainCategoryId: mainDef.id,
      mainCategoryTitle: mainDef.title,
      subCategoryId: subDef.id,
      subCategoryTitle: subDef.title,
      arabicTitle: subDef.arabicTitle,
      score: hit.score,
      matchedBy: hit.matchedBy,
    });

    topicWeightMap.set(subDef.id, Math.max(topicWeightMap.get(subDef.id) ?? 0, hit.score));
    mainCatWeightMap.set(mainDef.id, Math.max(mainCatWeightMap.get(mainDef.id) ?? 0, hit.score));
    mainCatIdsSet.add(mainDef.id);
  }

  const mainCategoryIds = Array.from(mainCatIdsSet);
  const mainCategoryTitles = mainCategoryIds
    .map((id) => MAIN_CATEGORIES_BY_ID[id]?.title)
    .filter((t): t is string => Boolean(t));

  const keywordsTr = Array.from(trStemMap.values())
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 10)
    .map((item) => item.display);

  const keywordsAr = Array.from(arTokenMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([tok]) => tok);

  const node: ComparisonMapHadithNode = {
    id: record.id,
    index,
    shortLabel,
    citation,
    bookId: record.bookId,
    bookShortTitle: shortTitle,
    hadithNumber: record.hadithNumber,
    hadith: record,
    wordCountTr,
    wordCountAr,
    topics,
    mainCategoryIds,
    mainCategoryTitles,
    keywordsTr,
    keywordsAr,
  };

  return {
    node,
    trStemMap,
    trBigrams,
    trBigramDisplay,
    arTokenMap,
    arBigrams,
    topicWeightMap,
    mainCatWeightMap,
  };
}

function computeWeightedDice(
  mapA: Map<string, number>,
  mapB: Map<string, number>,
): { score: number; sharedKeys: string[] } {
  if (mapA.size === 0 || mapB.size === 0) {
    return { score: 0, sharedKeys: [] };
  }

  let totalA = 0;
  let totalB = 0;
  let sharedWeight = 0;
  const sharedKeys: string[] = [];

  for (const w of mapA.values()) totalA += w;
  for (const w of mapB.values()) totalB += w;

  for (const [key, wA] of mapA.entries()) {
    const wB = mapB.get(key);
    if (wB !== undefined) {
      sharedWeight += Math.min(wA, wB);
      sharedKeys.push(key);
    }
  }

  if (totalA + totalB === 0) return { score: 0, sharedKeys: [] };
  // Use blend of Dice (balanced) and Overlap coefficient (handles short vs long variant narrations well)
  const dice = (2 * sharedWeight) / (totalA + totalB);
  const overlap = sharedWeight / Math.min(totalA, totalB);
  const blended = dice * 0.65 + overlap * 0.35;
  return { score: Math.min(1, blended), sharedKeys };
}

function computePairAnalysis(
  a: ExtractedHadithProfile,
  b: ExtractedHadithProfile,
): ComparisonMapPair {
  // 1. Turkish Text Similarity
  const trWeightA = new Map<string, number>();
  for (const [k, v] of a.trStemMap.entries()) trWeightA.set(k, v.weight);
  const trWeightB = new Map<string, number>();
  for (const [k, v] of b.trStemMap.entries()) trWeightB.set(k, v.weight);

  const trDice = computeWeightedDice(trWeightA, trWeightB);
  const sharedPhrasesTr: string[] = [];
  for (const bg of a.trBigrams) {
    if (b.trBigrams.has(bg)) {
      const disp = a.trBigramDisplay.get(bg) ?? bg;
      if (sharedPhrasesTr.length < 8) sharedPhrasesTr.push(disp);
    }
  }
  const trBigramBoost = Math.min(0.24, sharedPhrasesTr.length * 0.06);
  const trRaw = trDice.sharedKeys.length === 0 ? 0 : Math.min(0.99, trDice.score + trBigramBoost);
  const textSimilarityTrPct = Math.round(trRaw * 100);

  const sharedTermsTr = trDice.sharedKeys
    .sort((k1, k2) => (trWeightA.get(k2) ?? 0) - (trWeightA.get(k1) ?? 0))
    .slice(0, 14)
    .map((stem) => a.trStemMap.get(stem)?.display ?? b.trStemMap.get(stem)?.display ?? stem);

  // 2. Arabic Text Similarity
  const arDice = computeWeightedDice(a.arTokenMap, b.arTokenMap);
  let arBigramCount = 0;
  for (const bg of a.arBigrams) {
    if (b.arBigrams.has(bg)) arBigramCount += 1;
  }
  const arBigramBoost = Math.min(0.24, arBigramCount * 0.06);
  const arRaw = arDice.sharedKeys.length === 0 ? 0 : Math.min(0.99, arDice.score + arBigramBoost);
  const textSimilarityArPct = Math.round(arRaw * 100);

  const sharedTermsAr = arDice.sharedKeys
    .sort((k1, k2) => (a.arTokenMap.get(k2) ?? 0) - (a.arTokenMap.get(k1) ?? 0))
    .slice(0, 10);

  // Combine TR and AR text similarity
  const hasTrBoth = a.trStemMap.size >= 2 && b.trStemMap.size >= 2;
  const hasArBoth = a.arTokenMap.size >= 2 && b.arTokenMap.size >= 2;

  let textSimilarityPct = 0;
  if (hasTrBoth && hasArBoth) {
    // Reward cross-lingual corroboration while trusting the stronger signal
    const higher = Math.max(textSimilarityTrPct, textSimilarityArPct);
    const lower = Math.min(textSimilarityTrPct, textSimilarityArPct);
    textSimilarityPct = Math.min(99, Math.round(higher * 0.72 + lower * 0.28));
  } else if (hasTrBoth) {
    textSimilarityPct = textSimilarityTrPct;
  } else if (hasArBoth) {
    textSimilarityPct = textSimilarityArPct;
  }

  // 3. Topic Similarity (subcategory weighted overlap + main-category affinity)
  const subTopicOverlap = computeWeightedDice(a.topicWeightMap, b.topicWeightMap);
  const mainCatOverlap = computeWeightedDice(a.mainCatWeightMap, b.mainCatWeightMap);

  const sharedTopicIds = subTopicOverlap.sharedKeys;
  const sharedTopicTitles = sharedTopicIds
    .map((id) => SUBCATEGORIES_BY_ID[id]?.title)
    .filter((t): t is string => Boolean(t));

  const sharedMainCategoryTitles = mainCatOverlap.sharedKeys
    .map((id) => MAIN_CATEGORIES_BY_ID[id]?.title)
    .filter((t): t is string => Boolean(t));

  let topicSimilarityPct = 0;
  if (a.topicWeightMap.size > 0 && b.topicWeightMap.size > 0) {
    const rawTopic = subTopicOverlap.score * 0.72 + mainCatOverlap.score * 0.28;
    topicSimilarityPct = Math.min(100, Math.round(rawTopic * 100));
  }

  // 4. Combined Score & Match Classification
  const combinedScorePct = Math.min(
    100,
    Math.round(textSimilarityPct * 0.6 + topicSimilarityPct * 0.4),
  );

  let matchType: ComparisonMapMatchType = 'ayri';
  if (
    textSimilarityPct >= 44 ||
    (textSimilarityPct >= 34 && (sharedPhrasesTr.length >= 2 || arBigramCount >= 2))
  ) {
    matchType = 'lafzi';
  } else if (
    textSimilarityPct >= 20 ||
    (textSimilarityPct >= 14 && topicSimilarityPct >= 45)
  ) {
    matchType = 'manevi';
  } else if (topicSimilarityPct >= 28 || sharedTopicIds.length >= 1) {
    matchType = 'ortak-konu';
  }

  return {
    id: `${a.node.id}__${b.node.id}`,
    sourceId: a.node.id,
    targetId: b.node.id,
    textSimilarityPct,
    textSimilarityTrPct,
    textSimilarityArPct,
    topicSimilarityPct,
    combinedScorePct,
    matchType,
    sharedTermsTr,
    sharedTermsAr,
    sharedPhrasesTr,
    sharedTopicIds,
    sharedTopicTitles,
    sharedMainCategoryTitles,
  };
}

export function buildComparisonMap(records: HadithRecord[]): ComparisonMapResponse {
  const startedAt = Date.now();
  const profiles = records.map((rec, idx) => extractHadithProfile(rec, idx));
  const hadiths = profiles.map((p) => p.node);

  // Pairwise comparison matrix (all unordered pairs i < j)
  const pairs: ComparisonMapPair[] = [];
  for (let i = 0; i < profiles.length; i += 1) {
    for (let j = i + 1; j < profiles.length; j += 1) {
      pairs.push(computePairAnalysis(profiles[i], profiles[j]));
    }
  }

  // Topic clusters across all selected hadiths
  const topicMap = new Map<
    string,
    {
      topicId: string;
      title: string;
      arabicTitle: string;
      mainCategoryId: string;
      mainCategoryTitle: string;
      hadithIds: Set<string>;
      matchDetails: Record<string, { score: number; matchedBy: ClassificationMatchSource }>;
      totalScore: number;
    }
  >();

  for (const profile of profiles) {
    for (const hit of profile.node.topics) {
      const existing = topicMap.get(hit.subCategoryId);
      if (!existing) {
        topicMap.set(hit.subCategoryId, {
          topicId: hit.subCategoryId,
          title: hit.subCategoryTitle,
          arabicTitle: hit.arabicTitle,
          mainCategoryId: hit.mainCategoryId,
          mainCategoryTitle: hit.mainCategoryTitle,
          hadithIds: new Set([profile.node.id]),
          matchDetails: {
            [profile.node.id]: { score: hit.score, matchedBy: hit.matchedBy },
          },
          totalScore: hit.score,
        });
      } else {
        existing.hadithIds.add(profile.node.id);
        existing.matchDetails[profile.node.id] = {
          score: hit.score,
          matchedBy: hit.matchedBy,
        };
        existing.totalScore += hit.score;
      }
    }
  }

  const hadithCount = Math.max(1, hadiths.length);
  const topicClusters: ComparisonMapTopicCluster[] = Array.from(topicMap.values())
    .sort((a, b) => {
      if (b.hadithIds.size !== a.hadithIds.size) return b.hadithIds.size - a.hadithIds.size;
      return b.totalScore - a.totalScore;
    })
    .map((cluster) => ({
      topicId: cluster.topicId,
      title: cluster.title,
      arabicTitle: cluster.arabicTitle,
      mainCategoryId: cluster.mainCategoryId,
      mainCategoryTitle: cluster.mainCategoryTitle,
      hadithIds: Array.from(cluster.hadithIds),
      matchDetails: cluster.matchDetails,
      coveragePct: Math.round((cluster.hadithIds.size / hadithCount) * 100),
    }));

  // Shared Turkish & Arabic concepts appearing in 2+ hadiths
  const trTermCoverage = new Map<string, { display: string; hadithIds: Set<string> }>();
  for (const profile of profiles) {
    for (const [stem, info] of profile.trStemMap.entries()) {
      const existing = trTermCoverage.get(stem);
      if (!existing) {
        trTermCoverage.set(stem, {
          display: info.display,
          hadithIds: new Set([profile.node.id]),
        });
      } else {
        existing.hadithIds.add(profile.node.id);
        if (info.display.length < existing.display.length && info.display.length >= 4) {
          existing.display = info.display;
        }
      }
    }
  }

  const arTermCoverage = new Map<string, Set<string>>();
  for (const profile of profiles) {
    for (const tok of profile.arTokenMap.keys()) {
      const existing = arTermCoverage.get(tok);
      if (!existing) {
        arTermCoverage.set(tok, new Set([profile.node.id]));
      } else {
        existing.add(profile.node.id);
      }
    }
  }

  const sharedTermsTrList: ComparisonMapSharedTerm[] = Array.from(trTermCoverage.values())
    .filter((entry) => entry.hadithIds.size >= 2)
    .sort((a, b) => {
      if (b.hadithIds.size !== a.hadithIds.size) return b.hadithIds.size - a.hadithIds.size;
      return b.display.length - a.display.length;
    })
    .slice(0, 24)
    .map((entry) => ({
      term: entry.display,
      lang: 'tr',
      hadithIds: Array.from(entry.hadithIds),
    }));

  const sharedTermsArList: ComparisonMapSharedTerm[] = Array.from(arTermCoverage.entries())
    .filter(([, ids]) => ids.size >= 2)
    .sort((a, b) => {
      if (b[1].size !== a[1].size) return b[1].size - a[1].size;
      return b[0].length - a[0].length;
    })
    .slice(0, 14)
    .map(([term, ids]) => ({
      term,
      lang: 'ar',
      hadithIds: Array.from(ids),
    }));

  const sharedTerms = [...sharedTermsTrList, ...sharedTermsArList];

  // Executive summary
  const pairCount = pairs.length;
  const avgTextSimilarityPct =
    pairCount > 0
      ? Math.round(pairs.reduce((acc, p) => acc + p.textSimilarityPct, 0) / pairCount)
      : 0;
  const avgTopicSimilarityPct =
    pairCount > 0
      ? Math.round(pairs.reduce((acc, p) => acc + p.topicSimilarityPct, 0) / pairCount)
      : 0;

  let strongestTextPair: ComparisonMapPair | null = null;
  let strongestTopicPair: ComparisonMapPair | null = null;
  for (const pair of pairs) {
    if (!strongestTextPair || pair.textSimilarityPct > strongestTextPair.textSimilarityPct) {
      strongestTextPair = pair;
    }
    if (!strongestTopicPair || pair.topicSimilarityPct > strongestTopicPair.topicSimilarityPct) {
      strongestTopicPair = pair;
    }
  }

  const commonTopicsCount = topicClusters.filter((c) => c.hadithIds.length >= 2).length;

  return {
    hadiths,
    pairs,
    topicClusters,
    sharedTerms,
    summary: {
      hadithCount: hadiths.length,
      pairCount,
      avgTextSimilarityPct,
      avgTopicSimilarityPct,
      strongestTextPairId: strongestTextPair?.id ?? null,
      strongestTopicPairId: strongestTopicPair?.id ?? null,
      commonTopicsCount,
      totalTopicsCount: topicClusters.length,
      sharedTermsCount: sharedTerms.length,
    },
    tookMs: Date.now() - startedAt,
  };
}
