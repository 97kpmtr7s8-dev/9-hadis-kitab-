import {
  ALL_SUBCATEGORIES,
  HADITH_TAXONOMY,
  MAIN_CATEGORIES_BY_ID,
  SUBCATEGORIES_BY_ID,
  normalizeForClassification,
  type SubCategoryRule,
} from '../data/hadithTaxonomy.ts';
import type { BookId } from '../types/hadith.ts';

const RECENT_SEARCHES_STORAGE_KEY = 'kutubi_tisa_recent_searches_v1';
const MAX_RECENT_SEARCHES = 15;

export interface RecentSearchEntry {
  query: string;
  searchedAt: string;
  bookId?: BookId | 'all';
  matchedSections?: string[];
  resultCount?: number;
}

export interface SuggestedTopicCard {
  mainId: string;
  subId: string;
  mainTitle: string;
  title: string;
  arabicTitle: string;
  description: string;
  searchQuery: string;
  score: number;
  matchedQueries: string[];
  reasonText: string;
  isRelatedNeighbor: boolean;
  hadithCount?: number;
}

export interface TopicRecommendationResult {
  isPersonalized: boolean;
  analyzedQueries: string[];
  suggestions: SuggestedTopicCard[];
}

/**
 * Curated default search query for each of the 28 taxonomy sub-categories
 * when a user prefers running a direct search in the main view.
 */
const SUBCATEGORY_DEFAULT_QUERY: Record<string, string> = {
  'akaid-iman': 'iman ihlas',
  'akaid-kader': 'kader tevekkül',
  'akaid-gayb': 'melek yaratılış',
  'akaid-ahiret': 'cennet kıyamet',
  'ibadat-taharet': 'abdest temizlik',
  'ibadat-namaz': 'namaz cemaat',
  'ibadat-zekat': 'sadaka zekat',
  'ibadat-oruc': 'oruç ramazan',
  'ibadat-hac': 'hac umre',
  'ibadat-cenaiz': 'cenaze kabir',
  'muamelat-ticaret': 'ticaret helal kazanç',
  'muamelat-aile': 'nikah aile',
  'muamelat-miras': 'miras vasiyet',
  'muamelat-ceza': 'adalet şahitlik',
  'muamelat-siyaset': 'adalet yönetim',
  'muamelat-helal': 'helal haram yiyecek',
  'ahlak-birr': 'anne baba komşu',
  'ahlak-edeb': 'güzel ahlak selam',
  'ahlak-rikak': 'sabır şükür zühd',
  'ahlak-dua': 'dua zikir tövbe',
  'tefsir-vahiy': 'vahiy niyet',
  'tefsir-sureler': 'tefsir sure',
  'tefsir-fezail': 'kuran tilavet',
  'siyer-peygamber': 'peygamber mucize',
  'siyer-megazi': 'hicret bedir',
  'siyer-sahabe': 'sahabe ensar',
  'ilim-talep': 'ilim hikmet',
  'ilim-sunnet': 'sünnet',
  'hayat-tib': 'şifa hastalık',
  'hayat-ruya': 'rüya',
  'hayat-libas': 'giyim koku',
};

/**
 * Expanded Turkish/Arabic concept lexicon mapping everyday user search terms
 * to canonical taxonomy sub-categories with domain relevance weights.
 */
const CONCEPT_LEXICON: Array<{
  terms: string[];
  targets: Array<{ subId: string; weight: number }>;
}> = [
  {
    terms: ['niyet', 'ihlas', 'samimiyet', 'amel', 'ameller', 'kalp niyet'],
    targets: [
      { subId: 'akaid-iman', weight: 32 },
      { subId: 'ahlak-rikak', weight: 22 },
      { subId: 'tefsir-vahiy', weight: 18 },
    ],
  },
  {
    terms: ['merhamet', 'sefkat', 'acimak', 'sevmek', 'sevgi', 'muhabbet', 'hosgoru'],
    targets: [
      { subId: 'ahlak-birr', weight: 30 },
      { subId: 'ahlak-edeb', weight: 26 },
      { subId: 'ahlak-rikak', weight: 16 },
    ],
  },
  {
    terms: ['komsu', 'komsuluk', 'misafir', 'ikram', 'kardes', 'kardeslik', 'dost'],
    targets: [
      { subId: 'ahlak-birr', weight: 34 },
      { subId: 'ahlak-edeb', weight: 24 },
    ],
  },
  {
    terms: ['anne', 'baba', 'valide', 'ebeveyn', 'akraba', 'sila', 'evlat', 'cocuk', 'yetim'],
    targets: [
      { subId: 'ahlak-birr', weight: 36 },
      { subId: 'muamelat-aile', weight: 22 },
      { subId: 'ibadat-zekat', weight: 14 },
    ],
  },
  {
    terms: ['sadaka', 'zekat', 'infak', 'yardim', 'fakir', 'yoksul', 'comert', 'comertlik', 'fitre'],
    targets: [
      { subId: 'ibadat-zekat', weight: 36 },
      { subId: 'ahlak-birr', weight: 18 },
      { subId: 'muamelat-ticaret', weight: 12 },
    ],
  },
  {
    terms: ['namaz', 'secde', 'ruku', 'ezan', 'cami', 'mescid', 'cemaat', 'cuma', 'sabah namazi', 'yatsi', 'vitir', 'teheccud', 'kible'],
    targets: [
      { subId: 'ibadat-namaz', weight: 38 },
      { subId: 'ibadat-taharet', weight: 18 },
      { subId: 'ahlak-dua', weight: 12 },
    ],
  },
  {
    terms: ['abdest', 'gusul', 'temizlik', 'taharet', 'teyemmum', 'misvak', 'su'],
    targets: [
      { subId: 'ibadat-taharet', weight: 38 },
      { subId: 'ibadat-namaz', weight: 18 },
    ],
  },
  {
    terms: ['oruc', 'ramazan', 'sahur', 'iftar', 'kadir', 'teravih', 'itikaf', 'asure'],
    targets: [
      { subId: 'ibadat-oruc', weight: 38 },
      { subId: 'ahlak-dua', weight: 16 },
      { subId: 'tefsir-fezail', weight: 14 },
    ],
  },
  {
    terms: ['hac', 'umre', 'kabe', 'mekke', 'medine', 'tavaf', 'arafat', 'ihram', 'kurban', 'bayram'],
    targets: [
      { subId: 'ibadat-hac', weight: 38 },
      { subId: 'siyer-megazi', weight: 12 },
    ],
  },
  {
    terms: ['sabir', 'sukur', 'imtihan', 'musibet', 'bela', 'kanaat', 'zuhd', 'dunya', 'tevazu', 'kibir', 'takva', 'huzun'],
    targets: [
      { subId: 'ahlak-rikak', weight: 36 },
      { subId: 'akaid-kader', weight: 20 },
      { subId: 'ahlak-dua', weight: 14 },
    ],
  },
  {
    terms: ['guzel ahlak', 'ahlak', 'edep', 'edeb', 'haya', 'utanma', 'giybet', 'dedikodu', 'yalan', 'dogruluk', 'durustluk', 'ofke', 'kizginlik', 'selam', 'tebessum', 'nezaket', 'dil'],
    targets: [
      { subId: 'ahlak-edeb', weight: 36 },
      { subId: 'ahlak-rikak', weight: 18 },
      { subId: 'ahlak-birr', weight: 14 },
    ],
  },
  {
    terms: ['dua', 'zikir', 'tesbih', 'tovbe', 'istigfar', 'affet', 'magfiret', 'salavat', 'subhanallah', 'elhamdulillah'],
    targets: [
      { subId: 'ahlak-dua', weight: 38 },
      { subId: 'ahlak-rikak', weight: 18 },
      { subId: 'akaid-iman', weight: 12 },
    ],
  },
  {
    terms: ['ticaret', 'alisveris', 'faiz', 'riba', 'borc', 'helal', 'kazanc', 'rizik', 'para', 'mal', 'kira', 'vakif', 'hibe', 'emanet'],
    targets: [
      { subId: 'muamelat-ticaret', weight: 36 },
      { subId: 'muamelat-helal', weight: 20 },
      { subId: 'ibadat-zekat', weight: 12 },
    ],
  },
  {
    terms: ['nikah', 'evlilik', 'evlenmek', 'es', 'kadin', 'hanim', 'aile', 'bosanma', 'talak', 'mehir', 'nafaka'],
    targets: [
      { subId: 'muamelat-aile', weight: 36 },
      { subId: 'ahlak-birr', weight: 20 },
      { subId: 'ahlak-edeb', weight: 12 },
    ],
  },
  {
    terms: ['kuran', 'kur an', 'ayet', 'sure', 'fatiha', 'bakara', 'ihlas suresi', 'tefsir', 'tilavet', 'kiraat', 'hafiz', 'hatim', 'vahiy'],
    targets: [
      { subId: 'tefsir-fezail', weight: 34 },
      { subId: 'tefsir-sureler', weight: 28 },
      { subId: 'tefsir-vahiy', weight: 20 },
    ],
  },
  {
    terms: ['ilim', 'alim', 'bilgi', 'okumak', 'ogrenmek', 'ogretmek', 'hikmet', 'fetva', 'sunnet', 'hadis', 'bidat'],
    targets: [
      { subId: 'ilim-talep', weight: 36 },
      { subId: 'ilim-sunnet', weight: 28 },
    ],
  },
  {
    terms: ['cennet', 'cehennem', 'kiyamet', 'ahiret', 'hesap', 'mizan', 'sirat', 'sefaat', 'fitne', 'deccal', 'olum', 'kabir', 'cenaze'],
    targets: [
      { subId: 'akaid-ahiret', weight: 36 },
      { subId: 'ibadat-cenaiz', weight: 24 },
      { subId: 'ahlak-rikak', weight: 14 },
    ],
  },
  {
    terms: ['sifa', 'hastalik', 'hasta', 'tedavi', 'hacamat', 'bal', 'corek otu', 'nazar', 'rukye', 'saglik', 'veba', 'salgin'],
    targets: [
      { subId: 'hayat-tib', weight: 38 },
      { subId: 'ibadat-cenaiz', weight: 16 },
      { subId: 'ahlak-dua', weight: 14 },
    ],
  },
  {
    terms: ['ruya', 'uyku', 'tabir', 'kabus'],
    targets: [
      { subId: 'hayat-ruya', weight: 38 },
      { subId: 'ahlak-dua', weight: 14 },
    ],
  },
  {
    terms: ['giyim', 'elbise', 'ipek', 'altin', 'yuzuk', 'koku', 'sakal', 'sac', 'fitrat', 'sus'],
    targets: [
      { subId: 'hayat-libas', weight: 36 },
      { subId: 'ahlak-edeb', weight: 16 },
    ],
  },
  {
    terms: ['yiyecek', 'icecek', 'yemek', 'su icmek', 'sofra', 'icki', 'sarap', 'av', 'yemin', 'adak', 'keffaret', 'haram'],
    targets: [
      { subId: 'muamelat-helal', weight: 36 },
      { subId: 'ahlak-edeb', weight: 14 },
    ],
  },
  {
    terms: ['sahabe', 'ashab', 'ebu bekir', 'omer', 'osman', 'ali', 'aise', 'fatima', 'hasan', 'huseyin', 'ensar', 'muhacir', 'bedir', 'uhud', 'hendek', 'hicret', 'peygamber', 'mirac', 'mucize'],
    targets: [
      { subId: 'siyer-sahabe', weight: 32 },
      { subId: 'siyer-megazi', weight: 24 },
      { subId: 'siyer-peygamber', weight: 24 },
    ],
  },
  {
    terms: ['adalet', 'zulm', 'zulum', 'hak', 'hukuk', 'mahkeme', 'sahit', 'kadi', 'yonetim', 'devlet', 'cihad', 'sehit', 'miras', 'vasiyet'],
    targets: [
      { subId: 'muamelat-ceza', weight: 28 },
      { subId: 'muamelat-siyaset', weight: 26 },
      { subId: 'muamelat-miras', weight: 20 },
    ],
  },
];

/**
 * Conceptual neighbor map so recommendations surface closely related thematic
 * collections even beyond literal keyword overlaps.
 */
const SUBCATEGORY_AFFINITY: Record<string, string[]> = {
  'akaid-iman': ['ahlak-rikak', 'akaid-kader', 'ilim-sunnet'],
  'akaid-kader': ['ahlak-rikak', 'akaid-iman', 'ahlak-dua'],
  'akaid-gayb': ['akaid-ahiret', 'siyer-peygamber', 'akaid-iman'],
  'akaid-ahiret': ['ibadat-cenaiz', 'ahlak-rikak', 'akaid-iman'],
  'ibadat-taharet': ['ibadat-namaz', 'hayat-libas'],
  'ibadat-namaz': ['ibadat-taharet', 'ahlak-dua', 'ibadat-oruc'],
  'ibadat-zekat': ['ahlak-birr', 'muamelat-ticaret', 'ibadat-oruc'],
  'ibadat-oruc': ['ahlak-dua', 'tefsir-fezail', 'ibadat-zekat'],
  'ibadat-hac': ['ibadat-namaz', 'ahlak-dua', 'siyer-megazi'],
  'ibadat-cenaiz': ['akaid-ahiret', 'hayat-tib', 'ahlak-rikak'],
  'muamelat-ticaret': ['muamelat-helal', 'ibadat-zekat', 'ahlak-edeb'],
  'muamelat-aile': ['ahlak-birr', 'ahlak-edeb', 'muamelat-miras'],
  'muamelat-miras': ['muamelat-aile', 'muamelat-ceza'],
  'muamelat-ceza': ['muamelat-siyaset', 'muamelat-ticaret'],
  'muamelat-siyaset': ['muamelat-ceza', 'siyer-megazi'],
  'muamelat-helal': ['muamelat-ticaret', 'hayat-tib', 'ahlak-edeb'],
  'ahlak-birr': ['ahlak-edeb', 'muamelat-aile', 'ibadat-zekat'],
  'ahlak-edeb': ['ahlak-birr', 'ahlak-rikak', 'hayat-libas'],
  'ahlak-rikak': ['ahlak-dua', 'akaid-ahiret', 'ahlak-edeb'],
  'ahlak-dua': ['ahlak-rikak', 'ibadat-namaz', 'tefsir-fezail'],
  'tefsir-vahiy': ['tefsir-sureler', 'tefsir-fezail', 'siyer-peygamber'],
  'tefsir-sureler': ['tefsir-fezail', 'tefsir-vahiy', 'ilim-talep'],
  'tefsir-fezail': ['tefsir-sureler', 'ahlak-dua', 'ilim-talep'],
  'siyer-peygamber': ['siyer-megazi', 'siyer-sahabe', 'tefsir-vahiy'],
  'siyer-megazi': ['siyer-sahabe', 'siyer-peygamber', 'muamelat-siyaset'],
  'siyer-sahabe': ['siyer-megazi', 'siyer-peygamber', 'ilim-sunnet'],
  'ilim-talep': ['ilim-sunnet', 'tefsir-fezail', 'ahlak-edeb'],
  'ilim-sunnet': ['ilim-talep', 'akaid-iman', 'siyer-sahabe'],
  'hayat-tib': ['ibadat-cenaiz', 'ahlak-dua', 'muamelat-helal'],
  'hayat-ruya': ['ahlak-dua', 'siyer-peygamber'],
  'hayat-libas': ['ahlak-edeb', 'ibadat-taharet'],
};

const STARTER_SUBCATEGORY_IDS = [
  'ahlak-edeb',
  'ibadat-namaz',
  'ahlak-birr',
  'ahlak-dua',
];

export function loadRecentSearches(): RecentSearchEntry[] {
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RecentSearchEntry =>
          Boolean(item) && typeof item.query === 'string' && item.query.trim().length > 0,
      )
      .slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

export function persistRecentSearches(entries: RecentSearchEntry[]): void {
  try {
    window.localStorage.setItem(
      RECENT_SEARCHES_STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_RECENT_SEARCHES)),
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function addRecentSearchEntry(
  prev: RecentSearchEntry[],
  query: string,
  bookId: BookId | 'all' = 'all',
): RecentSearchEntry[] {
  const cleaned = query.trim().replace(/\s+/g, ' ');
  if (cleaned.length < 2) return prev;

  const normNew = normalizeForClassification(cleaned);
  const existing = prev.find((e) => normalizeForClassification(e.query) === normNew);
  const filtered = prev.filter((e) => normalizeForClassification(e.query) !== normNew);

  const nextEntry: RecentSearchEntry = {
    query: cleaned,
    searchedAt: new Date().toISOString(),
    bookId,
    matchedSections: existing?.matchedSections,
    resultCount: existing?.resultCount,
  };

  const next = [nextEntry, ...filtered].slice(0, MAX_RECENT_SEARCHES);
  persistRecentSearches(next);
  return next;
}

export function enrichRecentSearchEntry(
  prev: RecentSearchEntry[],
  query: string,
  matchedSections: string[],
  resultCount: number,
): RecentSearchEntry[] {
  const normTarget = normalizeForClassification(query);
  if (!normTarget) return prev;

  const uniqueSections = Array.from(
    new Set(
      matchedSections
        .map((s) => s.trim())
        .filter((s) => s.length >= 3 && !/^müsnedü/i.test(s)),
    ),
  ).slice(0, 6);

  let changed = false;
  const next = prev.map((entry) => {
    if (normalizeForClassification(entry.query) !== normTarget) return entry;
    changed = true;
    return {
      ...entry,
      matchedSections: uniqueSections.length > 0 ? uniqueSections : entry.matchedSections,
      resultCount,
    };
  });

  if (changed) {
    persistRecentSearches(next);
  }
  return next;
}

export function removeRecentSearchEntry(
  prev: RecentSearchEntry[],
  query: string,
): RecentSearchEntry[] {
  const normTarget = normalizeForClassification(query);
  const next = prev.filter((e) => normalizeForClassification(e.query) !== normTarget);
  persistRecentSearches(next);
  return next;
}

export function clearAllRecentSearches(): RecentSearchEntry[] {
  persistRecentSearches([]);
  return [];
}

function scoreSubCategoryForText(
  sub: SubCategoryRule,
  normText: string,
  tokens: string[],
): number {
  let score = 0;
  const padded = ` ${normText} `;

  // 1. Section regex patterns
  for (const pattern of sub.sectionPatterns) {
    if (pattern.test(normText)) {
      score += 24;
      break;
    }
  }

  // 2. Sub-category Turkish & Arabic keywords
  let kwHits = 0;
  for (const kw of sub.keywordsTr) {
    if (padded.includes(` ${kw}`) || normText.includes(kw)) {
      kwHits += 1;
      score += kw.includes(' ') ? 24 : 18;
    }
  }
  for (const kw of sub.keywordsAr) {
    if (normText.includes(kw)) {
      kwHits += 1;
      score += 20;
    }
  }

  // 3. Token overlap with title & description
  const titleNorm = normalizeForClassification(sub.title);
  const descNorm = normalizeForClassification(sub.description);
  for (const tok of tokens) {
    if (tok.length < 3) continue;
    const stem = tok.length >= 6 ? tok.slice(0, 5) : tok;
    if (titleNorm.includes(stem)) {
      score += 16;
    } else if (descNorm.includes(stem)) {
      score += 8;
    }
  }

  // Gentle bonus for multi-keyword semantic alignment
  if (kwHits >= 2) {
    score += 8;
  }

  return score;
}

function buildReasonText(matchedQueries: string[], isRelatedNeighbor: boolean): string {
  if (matchedQueries.length === 0) {
    return 'Kütüb-i Tis’a temel konu başlıklarından seçkin derleme';
  }
  const unique = matchedQueries.slice(0, 2);
  if (unique.length === 1) {
    return isRelatedNeighbor
      ? `“${unique[0]}” aramanızla bağlantılı komşu konu`
      : `“${unique[0]}” aramanızla doğrudan ilgili`;
  }
  return isRelatedNeighbor
    ? `“${unique[0]}” ve “${unique[1]}” aramalarınızla bağlantılı`
    : `“${unique[0]}” ve “${unique[1]}” aramalarınızla ilgili`;
}

/**
 * Analyzes recent search history (plus optional active query and live category counts)
 * to produce ranked, explained thematic topic cards for quick discovery.
 */
export function analyzeRecentSearchesForTopics(
  recentSearches: RecentSearchEntry[],
  options?: {
    activeQuery?: string;
    limit?: number;
    categoryCounts?: Map<string, number>;
  },
): TopicRecommendationResult {
  const limit = options?.limit ?? 6;
  const categoryCounts = options?.categoryCounts;

  // Build ordered query window: activeQuery (if any) first, then recent history
  const entriesToAnalyze: RecentSearchEntry[] = [];
  const seenNorm = new Set<string>();

  if (options?.activeQuery && options.activeQuery.trim().length >= 2) {
    const activeNorm = normalizeForClassification(options.activeQuery);
    if (activeNorm) {
      seenNorm.add(activeNorm);
      const matchingExisting = recentSearches.find(
        (e) => normalizeForClassification(e.query) === activeNorm,
      );
      entriesToAnalyze.push(
        matchingExisting ?? {
          query: options.activeQuery.trim(),
          searchedAt: new Date().toISOString(),
        },
      );
    }
  }

  for (const entry of recentSearches) {
    const norm = normalizeForClassification(entry.query);
    if (!norm || seenNorm.has(norm)) continue;
    seenNorm.add(norm);
    entriesToAnalyze.push(entry);
    if (entriesToAnalyze.length >= 10) break;
  }

  // Cold start: no searches yet -> return curated starter topic cards
  if (entriesToAnalyze.length === 0) {
    const starterCards: SuggestedTopicCard[] = STARTER_SUBCATEGORY_IDS.map((subId) => {
      const sub = SUBCATEGORIES_BY_ID[subId];
      const main = MAIN_CATEGORIES_BY_ID[sub.parentId];
      return {
        mainId: main.id,
        subId: sub.id,
        mainTitle: main.title,
        title: sub.title,
        arabicTitle: sub.arabicTitle,
        description: sub.description,
        searchQuery: SUBCATEGORY_DEFAULT_QUERY[sub.id] ?? sub.keywordsTr[0] ?? sub.title,
        score: 0,
        matchedQueries: [],
        reasonText: 'Arama yaptıkça bu alan son sorgularınıza göre kişiselleşir',
        isRelatedNeighbor: false,
        hadithCount: categoryCounts?.get(sub.id),
      };
    });

    return {
      isPersonalized: false,
      analyzedQueries: [],
      suggestions: starterCards.slice(0, limit),
    };
  }

  const directScores = new Map<string, number>();
  const directQueryMatches = new Map<string, string[]>();

  const addDirectScore = (subId: string, points: number, queryLabel: string) => {
    if (points <= 0 || !SUBCATEGORIES_BY_ID[subId]) return;
    directScores.set(subId, (directScores.get(subId) ?? 0) + points);
    const list = directQueryMatches.get(subId) ?? [];
    if (!list.includes(queryLabel)) {
      list.push(queryLabel);
      directQueryMatches.set(subId, list);
    }
  };

  entriesToAnalyze.forEach((entry, idx) => {
    // Recency decay: latest search has highest weight (1.0), tapering smoothly
    const recencyWeight = Math.pow(0.84, idx);
    const normQuery = normalizeForClassification(entry.query);
    const queryTokens = normQuery.split(' ').filter((t) => t.length >= 2 && !/^\d+$/.test(t));

    // Signal 1: Direct taxonomy lexical/pattern match on query text
    if (queryTokens.length > 0) {
      for (const sub of ALL_SUBCATEGORIES) {
        const rawScore = scoreSubCategoryForText(sub, normQuery, queryTokens);
        if (rawScore > 0) {
          addDirectScore(sub.id, rawScore * recencyWeight, entry.query);
        }
      }

      // Signal 2: Expanded Turkish/Arabic concept lexicon
      const paddedQuery = ` ${normQuery} `;
      for (const lex of CONCEPT_LEXICON) {
        let hit = false;
        for (const term of lex.terms) {
          if (
            paddedQuery.includes(` ${term} `) ||
            paddedQuery.includes(` ${term}`) ||
            (term.length >= 4 && normQuery.includes(term))
          ) {
            hit = true;
            break;
          }
        }
        if (hit) {
          for (const target of lex.targets) {
            addDirectScore(target.subId, target.weight * recencyWeight, entry.query);
          }
        }
      }
    }

    // Signal 3: Enriched section headings returned from search results (helps numeric lookups like "Buhârî 1")
    if (entry.matchedSections && entry.matchedSections.length > 0) {
      for (const sec of entry.matchedSections) {
        const normSec = normalizeForClassification(sec);
        if (!normSec) continue;
        const secTokens = normSec.split(' ').filter((t) => t.length >= 3);
        for (const sub of ALL_SUBCATEGORIES) {
          const secScore = scoreSubCategoryForText(sub, normSec, secTokens);
          if (secScore >= 16) {
            addDirectScore(sub.id, secScore * 0.55 * recencyWeight, entry.query);
          }
        }
      }
    }
  });

  // Signal 4: Propagate thematic affinity to neighboring sub-categories for discovery breadth
  const totalScores = new Map<string, number>(directScores);
  const neighborAttribution = new Map<string, string[]>();

  const sortedDirect = Array.from(directScores.entries()).sort((a, b) => b[1] - a[1]);
  for (const [subId, score] of sortedDirect.slice(0, 5)) {
    const neighbors = SUBCATEGORY_AFFINITY[subId] ?? [];
    const sourceQueries = directQueryMatches.get(subId) ?? [];
    neighbors.forEach((neighborId, nIdx) => {
      const decay = nIdx === 0 ? 0.38 : nIdx === 1 ? 0.26 : 0.18;
      const boost = score * decay;
      totalScores.set(neighborId, (totalScores.get(neighborId) ?? 0) + boost);
      if (!directQueryMatches.has(neighborId)) {
        const existing = neighborAttribution.get(neighborId) ?? [];
        for (const q of sourceQueries) {
          if (!existing.includes(q)) existing.push(q);
        }
        neighborAttribution.set(neighborId, existing);
      }
    });
  }

  // Rank all scored sub-categories with gentle diversity (avoid >2 from the same main discipline unless needed)
  const rankedCandidates = Array.from(totalScores.entries())
    .filter(([, score]) => score >= 6)
    .sort((a, b) => b[1] - a[1]);

  const selectedIds: string[] = [];
  const mainCount = new Map<string, number>();

  for (const [subId] of rankedCandidates) {
    const sub = SUBCATEGORIES_BY_ID[subId];
    if (!sub) continue;
    const currentInMain = mainCount.get(sub.parentId) ?? 0;
    if (currentInMain >= 2 && rankedCandidates.length > limit) continue;
    selectedIds.push(subId);
    mainCount.set(sub.parentId, currentInMain + 1);
    if (selectedIds.length >= limit) break;
  }

  // Second pass if diversity cap left empty slots
  if (selectedIds.length < Math.min(limit, rankedCandidates.length)) {
    for (const [subId] of rankedCandidates) {
      if (selectedIds.includes(subId)) continue;
      selectedIds.push(subId);
      if (selectedIds.length >= limit) break;
    }
  }

  // Fallback if queries were completely unrecognized (e.g., obscure single word with 0 results)
  if (selectedIds.length === 0) {
    for (const fallbackId of STARTER_SUBCATEGORY_IDS) {
      if (selectedIds.length >= limit) break;
      selectedIds.push(fallbackId);
    }
  }

  const suggestions: SuggestedTopicCard[] = selectedIds.map((subId) => {
    const sub = SUBCATEGORIES_BY_ID[subId];
    const main = MAIN_CATEGORIES_BY_ID[sub.parentId] ?? HADITH_TAXONOMY[0];
    const isDirect = (directScores.get(subId) ?? 0) > 0;
    const matchedQueries = isDirect
      ? (directQueryMatches.get(subId) ?? [])
      : (neighborAttribution.get(subId) ?? []);

    return {
      mainId: main.id,
      subId: sub.id,
      mainTitle: main.title,
      title: sub.title,
      arabicTitle: sub.arabicTitle,
      description: sub.description,
      searchQuery: SUBCATEGORY_DEFAULT_QUERY[sub.id] ?? sub.keywordsTr[0] ?? sub.title,
      score: Math.round(totalScores.get(subId) ?? 0),
      matchedQueries,
      reasonText: buildReasonText(matchedQueries, !isDirect && matchedQueries.length > 0),
      isRelatedNeighbor: !isDirect && matchedQueries.length > 0,
      hadithCount: categoryCounts?.get(sub.id),
    };
  });

  return {
    isPersonalized: rankedCandidates.length > 0,
    analyzedQueries: entriesToAnalyze.map((e) => e.query),
    suggestions,
  };
}
