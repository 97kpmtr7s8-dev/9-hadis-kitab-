import { BOOKS_BY_ID, KUTUBI_TISA_BOOKS } from '../data/booksMeta.ts';
import {
  HADITH_TAXONOMY,
  MAIN_CATEGORIES_BY_ID,
  SUBCATEGORIES_BY_ID,
  normalizeForClassification,
} from '../data/hadithTaxonomy.ts';
import type {
  BookId,
  HadithRecord,
  SearchAppliedFilters,
  SearchResponse,
  SourceGroupedSearchBucket,
} from '../types/hadith.ts';
import {
  CANONICAL_NARRATORS,
  type CachedNarratorIndex,
} from './narratorStats.ts';

export interface SearchableHadithEntry {
  record: HadithRecord;
  normText: string;
  normSection: string;
}

export interface SearchableBookCorpus {
  id: BookId;
  loaded: boolean;
  items: SearchableHadithEntry[];
  byNumber: Map<number, SearchableHadithEntry>;
}

export interface SearchCategoryIndexRef {
  byMain: Map<string, Array<{ record: HadithRecord }>>;
  bySub: Map<string, Array<{ record: HadithRecord }>>;
}

export interface ParsedLookupRef {
  bookId?: BookId;
  hadithNumber?: number;
}

export type KutubiTisaSearchMode = 'all' | 'exact' | 'number';
export type KutubiTisaSortMode = 'relevance' | 'number';

export interface KutubiTisaSearchParams {
  /** Anahtar kelimeler, tam ifade veya akıllı referans (örn. "niyet", "Buhârî 1") */
  keywords?: string;
  /** Râvî ismi veya kanonik râvî kimliği (örn. "Ebû Hüreyre", "hz-aise", "Zührî") */
  narrator?: string;
  /** Hadis konusu: kategori ID'si (örn. "ibadet", "ibadet-namaz") veya serbest konu kelimesi */
  topic?: string;
  /** Arama kapsamındaki kaynak kitaplar */
  books: SearchableBookCorpus[];
  /** Tüm yüklü kitapların ID listesi */
  loadedBooks: BookId[];
  /** Arama kipi */
  mode?: KutubiTisaSearchMode;
  /** Sıralama kipi */
  sort?: KutubiTisaSortMode;
  /** Düz liste sayfa numarası */
  page?: number;
  /** Düz liste sayfa boyutu */
  pageSize?: number;
  /** Kaynak bazlı gruplamada her kitap altında döndürülecek azami hadis sayısı */
  perBookLimit?: number;
  /** Akıllı referans çözümleme sonucu (varsa) */
  parsedLookup?: ParsedLookupRef | null;
  /** Müslim Abdülbâkî numara eşleştirmesi (varsa) */
  muslimByAbdulbaqi?: Map<number, SearchableHadithEntry>;
  /** Önceden derlenmiş kanonik râvî indeksi (opsiyonel) */
  narratorIndex?: CachedNarratorIndex | null;
  /** Önceden derlenmiş tematik kategori indeksi (opsiyonel) */
  categoryIndex?: SearchCategoryIndexRef | null;
}

/**
 * Resolves a narrator filter string to either a canonical Sahâbî ID (fast index lookup)
 * or a normalized multi-token narrator query for matching against Turkish/Arabic isnâds.
 */
function resolveNarratorFilter(
  rawNarrator: string,
  narratorIndex?: CachedNarratorIndex | null,
): {
  allowedIds: Set<string> | null;
  resolvedName?: string;
  normQuery: string;
  tokens: string[];
} {
  const trimmed = rawNarrator.trim();
  if (!trimmed) {
    return { allowedIds: null, normQuery: '', tokens: [] };
  }

  const normQuery = normalizeForClassification(trimmed);
  const tokens = normQuery.split(' ').filter((t) => t.length >= 2);

  // 1. Direct canonical narrator ID match
  let matchedDef = CANONICAL_NARRATORS.find((n) => n.id === trimmed.toLowerCase());

  // 2. Match against canonical Turkish/Arabic names or canonical regex patterns
  if (!matchedDef && normQuery.length >= 3) {
    matchedDef = CANONICAL_NARRATORS.find((n) => {
      const normNameTr = normalizeForClassification(n.nameTr);
      const normNameAr = normalizeForClassification(n.nameAr);
      if (normNameTr === normQuery || normNameAr === normQuery) return true;
      if (normNameTr.includes(normQuery) && normQuery.length >= 4) return true;
      if (n.trPatterns.some((re) => re.test(normQuery))) return true;
      if (n.arPatterns.some((re) => re.test(normQuery))) return true;
      return false;
    });
  }

  if (matchedDef && narratorIndex) {
    const recs = narratorIndex.byNarrator.get(matchedDef.id) ?? [];
    return {
      allowedIds: new Set(recs.map((r) => r.id)),
      resolvedName: matchedDef.nameTr,
      normQuery,
      tokens,
    };
  }

  return {
    allowedIds: null,
    resolvedName: matchedDef?.nameTr,
    normQuery,
    tokens,
  };
}

/**
 * Checks if a single hadith record matches a free-text narrator query
 * (checks explicit narrator field, Turkish opening isnâd, and Arabic isnâd prefix).
 */
function matchesFreeTextNarrator(
  record: HadithRecord,
  normQuery: string,
  tokens: string[],
): boolean {
  if (!normQuery) return true;

  const narratorField = record.narrator ?? '';
  const turkishOpening = record.textTr ? record.textTr.slice(0, 220) : '';
  const arabicIsnad = record.textAr ? record.textAr.slice(0, 320) : '';
  const haystack = normalizeForClassification(`${narratorField} ${turkishOpening} ${arabicIsnad}`);

  if (haystack.includes(normQuery)) return true;
  if (tokens.length > 1 && tokens.every((tok) => haystack.includes(tok))) {
    return true;
  }
  return false;
}

/**
 * Resolves a topic filter string to either a taxonomy main/sub-category ID set
 * or a normalized free-text topic/section matcher.
 */
function resolveTopicFilter(
  rawTopic: string,
  categoryIndex?: SearchCategoryIndexRef | null,
): {
  allowedIds: Set<string> | null;
  resolvedTitle?: string;
  normQuery: string;
  tokens: string[];
  extraKeywords: string[];
} {
  const trimmed = rawTopic.trim();
  if (!trimmed) {
    return { allowedIds: null, normQuery: '', tokens: [], extraKeywords: [] };
  }

  // 1. Exact subcategory ID
  const subById = SUBCATEGORIES_BY_ID[trimmed];
  if (subById && categoryIndex) {
    const recs = categoryIndex.bySub.get(subById.id) ?? [];
    return {
      allowedIds: new Set(recs.map((r) => r.record.id)),
      resolvedTitle: subById.title,
      normQuery: normalizeForClassification(subById.title),
      tokens: [],
      extraKeywords: [],
    };
  }

  // 2. Exact main category ID
  const mainById = MAIN_CATEGORIES_BY_ID[trimmed];
  if (mainById && categoryIndex) {
    const recs = categoryIndex.byMain.get(mainById.id) ?? [];
    return {
      allowedIds: new Set(recs.map((r) => r.record.id)),
      resolvedTitle: mainById.title,
      normQuery: normalizeForClassification(mainById.title),
      tokens: [],
      extraKeywords: [],
    };
  }

  const normQuery = normalizeForClassification(trimmed);
  const tokens = normQuery.split(' ').filter((t) => t.length >= 2);

  // 3. Fuzzy title match against 31 subcategories / 8 main categories
  if (categoryIndex && normQuery.length >= 3) {
    for (const main of HADITH_TAXONOMY) {
      for (const sub of main.subCategories) {
        const normSubTitle = normalizeForClassification(sub.title);
        if (normSubTitle === normQuery || normSubTitle.includes(normQuery)) {
          const recs = categoryIndex.bySub.get(sub.id) ?? [];
          return {
            allowedIds: new Set(recs.map((r) => r.record.id)),
            resolvedTitle: sub.title,
            normQuery,
            tokens,
            extraKeywords: sub.keywordsTr,
          };
        }
      }
      const normMainTitle = normalizeForClassification(main.title);
      if (normMainTitle === normQuery || normMainTitle.includes(normQuery)) {
        const recs = categoryIndex.byMain.get(main.id) ?? [];
        return {
          allowedIds: new Set(recs.map((r) => r.record.id)),
          resolvedTitle: main.title,
          normQuery,
          tokens,
          extraKeywords: [],
        };
      }
    }
  }

  return {
    allowedIds: null,
    normQuery,
    tokens,
    extraKeywords: [],
  };
}

/**
 * Checks whether a hadith matches a free-text topic string against
 * section title (Kitâb/Bâb), curated topics, and text body.
 */
function matchesFreeTextTopic(
  entry: SearchableHadithEntry,
  normQuery: string,
  tokens: string[],
): { matched: boolean; boost: number } {
  if (!normQuery) return { matched: true, boost: 0 };

  const topicMeta = normalizeForClassification(
    `${entry.record.sectionNameTr ?? ''} ${entry.record.sectionName ?? ''} ${entry.record.babNameAr ?? ''} ${(entry.record.topics ?? []).join(' ')}`,
  );

  if (topicMeta.includes(normQuery)) {
    return { matched: true, boost: 35 };
  }
  if (tokens.length > 1 && tokens.every((t) => topicMeta.includes(t))) {
    return { matched: true, boost: 28 };
  }
  if (entry.normText.includes(normQuery)) {
    return { matched: true, boost: 12 };
  }
  if (tokens.length > 1 && tokens.every((t) => entry.normText.includes(t))) {
    return { matched: true, boost: 8 };
  }

  return { matched: false, boost: 0 };
}

/**
 * Kütüb-i Tis'a Çok Boyutlu Arama ve Kaynak Bazlı Gruplama Motoru.
 *
 * Kullanıcının girdiği:
 *  - Anahtar kelimelere (tam ifade, tüm kelimeler veya hadis numarası),
 *  - Râvî ismine (36 kanonik sahâbî indeksi veya serbest Arapça/Türkçe isnâd eşleşmesi),
 *  - Hadis konusuna (8 ana disiplin / 31 alt kategori taksonomisi veya serbest konu araması)
 * göre tüm dokuz kitapta filtreleme yapar ve sonuçları hem düz sayfalı liste hem de
 * kaynak eser (Buhârî, Müslim, Ebû Dâvûd, Tirmizî, Nesâî, İbn Mâce, Muvatta, Ahmed, Dârimî)
 * bazında gruplandırılmış kümeler hâlinde döndürür.
 */
export function searchKutubiTisaDatabase(params: KutubiTisaSearchParams): SearchResponse {
  const startedAt = Date.now();
  const rawKeywords = (params.keywords ?? '').trim();
  const rawNarrator = (params.narrator ?? '').trim();
  const rawTopic = (params.topic ?? '').trim();
  const mode: KutubiTisaSearchMode = params.mode ?? 'all';
  const sort: KutubiTisaSortMode = params.sort ?? 'relevance';
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(40, Math.max(5, params.pageSize ?? 15));
  const perBookLimit = Math.min(20, Math.max(2, params.perBookLimit ?? 5));

  const narratorFilter = resolveNarratorFilter(rawNarrator, params.narratorIndex);
  const topicFilter = resolveTopicFilter(rawTopic, params.categoryIndex);

  const hasKeywords = rawKeywords.length > 0;
  const hasNarrator = rawNarrator.length > 0;
  const hasTopic = rawTopic.length > 0;

  const bookCounts: Record<string, number> = {};
  for (const b of KUTUBI_TISA_BOOKS) {
    bookCounts[b.id] = 0;
  }

  const matchedByBook = new Map<BookId, Array<{ score: number; record: HadithRecord }>>();
  for (const b of KUTUBI_TISA_BOOKS) {
    matchedByBook.set(b.id, []);
  }

  const allMatched: Array<{ score: number; record: HadithRecord }> = [];

  const passesSecondaryFilters = (entry: SearchableHadithEntry): { ok: boolean; boost: number } => {
    let boost = 0;

    if (hasNarrator) {
      if (narratorFilter.allowedIds) {
        if (!narratorFilter.allowedIds.has(entry.record.id)) {
          return { ok: false, boost: 0 };
        }
        boost += 20;
      } else if (!matchesFreeTextNarrator(entry.record, narratorFilter.normQuery, narratorFilter.tokens)) {
        return { ok: false, boost: 0 };
      } else {
        boost += 15;
      }
    }

    if (hasTopic) {
      if (topicFilter.allowedIds) {
        if (!topicFilter.allowedIds.has(entry.record.id)) {
          return { ok: false, boost: 0 };
        }
        boost += 22;
      } else {
        const tMatch = matchesFreeTextTopic(entry, topicFilter.normQuery, topicFilter.tokens);
        if (!tMatch.matched) {
          return { ok: false, boost: 0 };
        }
        boost += tMatch.boost;
      }
    }

    return { ok: true, boost };
  };

  const pushHit = (bookId: BookId, score: number, record: HadithRecord) => {
    const hit = { score, record };
    allMatched.push(hit);
    matchedByBook.get(bookId)?.push(hit);
  };

  const parsedLookup = params.parsedLookup ?? null;

  if (!hasKeywords && !hasNarrator && !hasTopic) {
    // No criteria entered: return opening curated/indexed slice per requested book
    for (const idx of params.books) {
      const subset = idx.items.slice(0, 12);
      bookCounts[idx.id] = idx.items.length;
      for (const it of subset) {
        pushHit(idx.id, 10, it.record);
      }
    }
  } else if (
    hasKeywords &&
    parsedLookup?.hadithNumber &&
    (mode === 'number' || parsedLookup.bookId || /^\d+$/.test(rawKeywords))
  ) {
    for (const idx of params.books) {
      const addedIds = new Set<string>();

      if (idx.id === 'muslim' && params.muslimByAbdulbaqi) {
        const abMatch = params.muslimByAbdulbaqi.get(parsedLookup.hadithNumber);
        if (abMatch) {
          const sec = passesSecondaryFilters(abMatch);
          if (sec.ok) {
            addedIds.add(abMatch.record.id);
            pushHit(idx.id, 1050 + sec.boost, abMatch.record);
          }
        }
      }

      const exact = idx.byNumber.get(parsedLookup.hadithNumber);
      if (exact && !addedIds.has(exact.record.id)) {
        const sec = passesSecondaryFilters(exact);
        if (sec.ok) {
          addedIds.add(exact.record.id);
          pushHit(idx.id, 1000 + sec.boost, exact.record);
        }
      }

      bookCounts[idx.id] = addedIds.size;
    }
  } else {
    const strippedQuotes = rawKeywords.replace(/^["“”']+|["“”']+$/g, '').trim();
    const forceExact =
      mode === 'exact' || (rawKeywords.startsWith('"') && rawKeywords.endsWith('"'));
    const normQuery = hasKeywords ? normalizeForClassification(strippedQuotes) : '';
    const tokens = normQuery ? normQuery.split(' ').filter((t) => t.length >= 2) : [];

    for (const idx of params.books) {
      let countForBook = 0;

      for (const item of idx.items) {
        // Apply fast Set-based narrator/topic pre-filters before scanning text
        const secondary = passesSecondaryFilters(item);
        if (!secondary.ok) continue;

        if (!normQuery) {
          // Pure narrator and/or topic filter search
          countForBook += 1;
          let score = 60 + secondary.boost;
          if (
            item.record.textTr &&
            !item.record.textTr.includes('harekeli Arapça aslıyla arşivlenmiştir')
          ) {
            score += 20;
          }
          if (item.record.textTr.length < 460) {
            score += 8;
          }
          pushHit(idx.id, score, item.record);
          continue;
        }

        if (forceExact || tokens.length <= 1) {
          const pos = item.normText.indexOf(normQuery);
          if (pos !== -1) {
            countForBook += 1;
            let score = 100 + secondary.boost;
            if (
              item.normText.includes(` ${normQuery} `) ||
              item.normText.startsWith(`${normQuery} `)
            ) {
              score += 45;
            }
            if (item.normSection.includes(normQuery)) {
              score += 25;
            }
            if (item.record.textTr.length < 420) {
              score += 12;
            }
            score -= Math.min(20, Math.floor(pos / 60));
            pushHit(idx.id, score, item.record);
          }
        } else {
          let allFound = true;
          let firstPos = Number.MAX_SAFE_INTEGER;
          let wholeWordHits = 0;

          for (const tok of tokens) {
            const pos = item.normText.indexOf(tok);
            if (pos === -1) {
              allFound = false;
              break;
            }
            if (pos < firstPos) firstPos = pos;
            if (
              item.normText.includes(` ${tok} `) ||
              item.normText.startsWith(`${tok} `) ||
              item.normText.endsWith(` ${tok}`)
            ) {
              wholeWordHits += 1;
            }
          }

          if (allFound) {
            countForBook += 1;
            let score = 80 + wholeWordHits * 15 + secondary.boost;
            if (item.normText.includes(normQuery)) {
              score += 80;
            }
            if (item.record.textTr.length < 480) {
              score += 10;
            }
            score -= Math.min(18, Math.floor(firstPos / 80));
            pushHit(idx.id, score, item.record);
          }
        }
      }

      bookCounts[idx.id] = countForBook;
    }
  }

  const sortHits = (list: Array<{ score: number; record: HadithRecord }>) => {
    if (sort === 'number') {
      list.sort((a, b) => {
        if (a.record.bookId !== b.record.bookId) {
          return BOOKS_BY_ID[a.record.bookId].order - BOOKS_BY_ID[b.record.bookId].order;
        }
        return a.record.hadithNumber - b.record.hadithNumber;
      });
    } else {
      list.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return BOOKS_BY_ID[a.record.bookId].order - BOOKS_BY_ID[b.record.bookId].order;
      });
    }
  };

  sortHits(allMatched);

  // Build source-grouped buckets in canonical Kütüb-i Tis'a order
  const groupedBySource: SourceGroupedSearchBucket[] = [];
  for (const bookMeta of KUTUBI_TISA_BOOKS) {
    const bookHits = matchedByBook.get(bookMeta.id) ?? [];
    if (bookHits.length === 0) continue;
    sortHits(bookHits);

    const totalForBook =
      !hasKeywords && !hasNarrator && !hasTopic ? bookCounts[bookMeta.id] : bookHits.length;

    groupedBySource.push({
      bookId: bookMeta.id,
      order: bookMeta.order,
      bookTitle: bookMeta.title,
      bookShortTitle: bookMeta.shortTitle,
      arabicTitle: bookMeta.arabicTitle,
      author: bookMeta.author,
      category: bookMeta.category,
      totalCount: totalForBook,
      items: bookHits.slice(0, perBookLimit).map((h) => h.record),
      hasMore: totalForBook > perBookLimit,
    });
  }

  const total = allMatched.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;
  const results = allMatched.slice(start, start + pageSize).map((m) => m.record);

  const appliedFilters: SearchAppliedFilters = {
    keywords: rawKeywords,
    narrator: rawNarrator,
    resolvedNarratorName: narratorFilter.resolvedName,
    topic: rawTopic,
    resolvedTopicTitle: topicFilter.resolvedTitle,
  };

  return {
    query: rawKeywords,
    total,
    page: safePage,
    pageSize,
    totalPages,
    tookMs: Date.now() - startedAt,
    bookCounts,
    results,
    groupedBySource,
    appliedFilters,
    loadedBooks: params.loadedBooks,
    parsedLookup: parsedLookup ?? undefined,
  };
}
