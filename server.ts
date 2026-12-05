import express from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  AHMAD_CHAPTERS,
  AHMAD_CHAPTERS_BY_ID,
  BOOKS_BY_ID,
  BUKHARI_SHAMELA_CHAPTERS,
  DARIMI_CHAPTERS,
  KUTUBI_TISA_BOOKS,
  MUSLIM_SHAMELA_CHAPTERS,
  getAhmadChapterForHadith,
  getBukhariShamelaChapterForPage,
  getMuslimShamelaChapterForPage,
  translateSectionName,
} from './src/data/booksMeta.ts';
import { CURATED_HADITHS, SPOTLIGHT_HADITHS } from './src/data/curatedHadiths.ts';
import {
  HADITH_TAXONOMY,
  MAIN_CATEGORIES_BY_ID,
  SUBCATEGORIES_BY_ID,
  classifyHadithRecord,
} from './src/data/hadithTaxonomy.ts';
import {
  ALLOWED_SHARH_BOOK_IDS,
  fetchShamelaSharhPage,
  findShamelaSharhForHadith,
} from './src/server/shamelaSharh.ts';
import {
  NARRATORS_BY_ID,
  buildOrGetNarratorIndex,
  queryNarratorHadiths,
} from './src/server/narratorStats.ts';
import { generateQuizQuestion } from './src/server/quizGenerator.ts';
import { buildHadithIsnadNetwork } from './src/server/isnadNetwork.ts';
import { buildComparisonMap } from './src/server/comparisonMap.ts';
import {
  searchKutubiTisaDatabase,
  type KutubiTisaSearchMode,
  type KutubiTisaSortMode,
} from './src/server/kutubiTisaSearch.ts';
import type {
  BookDataStatItem,
  BookId,
  BookSectionInfo,
  BookStats,
  BookTextBasis,
  BooksDataStatsResponse,
  CategoriesTreeResponse,
  CategoryHadithsResponse,
  ClassificationMatchSource,
  ClassifiedHadithRecord,
  HadithGrade,
  HadithRecord,
  HadithVariantMatch,
  HadithVariantsResponse,
  MainCategoryStats,
  QuizModeFilter,
  SearchResponse,
  VariantMatchType,
} from './src/types/hadith.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CACHE_DIR = path.join(os.tmpdir(), 'kutubi-tisa-cache-v1');
try {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
} catch {
  // Ignore cache dir creation errors; memory cache will still work
}

interface RawApiHadith {
  hadithnumber: number;
  arabicnumber?: number | string;
  text: string;
  grades?: Array<{ name?: string; grade?: string }>;
  reference?: { book?: number; hadith?: number };
}

interface RawApiEdition {
  metadata?: {
    name?: string;
    sections?: Record<string, string>;
    section_detail?: Record<
      string,
      {
        hadithnumber_first?: number;
        hadithnumber_last?: number;
        arabicnumber_first?: number;
        arabicnumber_last?: number;
      }
    >;
  };
  hadiths?: RawApiHadith[];
}

interface IndexedHadith {
  record: HadithRecord;
  normText: string; // Turkish lowercased + folded for tolerant search
  normSection: string;
}

interface BookIndex {
  id: BookId;
  loaded: boolean;
  items: IndexedHadith[];
  byNumber: Map<number, IndexedHadith>;
  sections: BookSectionInfo[];
}

const API_BOOK_IDS: BookId[] = [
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

const bookIndices = new Map<BookId, BookIndex>();
const loadingPromises = new Map<BookId, Promise<BookIndex>>();
const arabicCache = new Map<string, { textAr: string; grades?: HadithGrade[] }>();
const muslimByAbdulbaqi = new Map<number, IndexedHadith>();

/**
 * Normalizes Turkish & Arabic text for forgiving, diacritic-insensitive search:
 * handles İ/i/I/ı, ş/ğ/ü/ö/ç, circumflexes â/î/û, and Arabic harakat/alif forms.
 */
function normalizeText(input: string): string {
  return input
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLowerCase()
    .replace(/[âàá]/g, 'a')
    .replace(/[îìí]/g, 'i')
    .replace(/[ûùúü]/g, 'u')
    .replace(/[ö]/g, 'o')
    .replace(/[ş]/g, 's')
    .replace(/[ğ]/g, 'g')
    .replace(/[ç]/g, 'c')
    .replace(/[ı]/g, 'i')
    .replace(/[’'`‘"“”«».,;:!?()[\]{}\-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildCuratedIndex(bookId: BookId): BookIndex {
  const curated = CURATED_HADITHS.filter((h) => h.bookId === bookId);
  const items: IndexedHadith[] = [];
  const byNumber = new Map<number, IndexedHadith>();
  const sectionMap = new Map<number, BookSectionInfo>();

  for (const record of curated) {
    const combined = `${record.textTr} ${record.textAr ?? ''} ${record.narrator ?? ''} ${record.sectionNameTr ?? ''} ${(record.topics ?? []).join(' ')}`;
    const entry: IndexedHadith = {
      record,
      normText: normalizeText(combined),
      normSection: normalizeText(record.sectionNameTr ?? record.sectionName ?? ''),
    };
    items.push(entry);
    byNumber.set(record.hadithNumber, entry);

    const secNum = record.sectionNumber ?? 0;
    const existing = sectionMap.get(secNum);
    if (!existing) {
      sectionMap.set(secNum, {
        sectionNumber: secNum,
        nameEn: record.sectionName ?? 'Selected Chapters',
        nameTr: record.sectionNameTr ?? 'Seçkin Bablar',
        hadithCount: 1,
        firstHadith: record.hadithNumber,
        lastHadith: record.hadithNumber,
      });
    } else {
      existing.hadithCount += 1;
      existing.firstHadith = Math.min(existing.firstHadith, record.hadithNumber);
      existing.lastHadith = Math.max(existing.lastHadith, record.hadithNumber);
    }
  }

  return {
    id: bookId,
    loaded: false,
    items,
    byNumber,
    sections: Array.from(sectionMap.values()).sort((a, b) => a.sectionNumber - b.sectionNumber),
  };
}

// Initialize curated books immediately at boot (0ms latency)
bookIndices.set('ahmad', buildCuratedIndex('ahmad'));
bookIndices.set('darimi', buildCuratedIndex('darimi'));

interface RawDarimiFile {
  chapters?: Array<{ id: number; arabic?: string; english?: string }>;
  hadiths?: Array<{
    id?: number;
    idInBook: number;
    chapterId: number;
    arabic?: string;
    english?: { narrator?: string; text?: string };
  }>;
}

async function fetchDarimiFullJson(): Promise<RawDarimiFile> {
  const cachePath = path.join(CACHE_DIR, 'darimi-full.json');
  try {
    if (fs.existsSync(cachePath)) {
      const stat = fs.statSync(cachePath);
      if (stat.size > 10000) {
        return JSON.parse(fs.readFileSync(cachePath, 'utf8')) as RawDarimiFile;
      }
    }
  } catch {
    // Ignore corrupt cache
  }

  const urls = [
    'https://cdn.jsdelivr.net/gh/AhmedBaset/hadith-json@main/db/by_book/the_9_books/darimi.json',
    'https://raw.githubusercontent.com/AhmedBaset/hadith-json/main/db/by_book/the_9_books/darimi.json',
  ];

  let lastError: unknown;
  for (const url of urls) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 25000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      const text = await res.text();
      if (!text.startsWith('{')) throw new Error(`Unexpected payload for ${url}`);
      const parsed = JSON.parse(text) as RawDarimiFile;
      try {
        fs.writeFileSync(cachePath, text, 'utf8');
      } catch {
        // Optional disk cache
      }
      return parsed;
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Failed to fetch darimi.json');
}

async function loadDarimiFullIndex(): Promise<BookIndex> {
  const meta = BOOKS_BY_ID.darimi;
  const curatedDarimi = CURATED_HADITHS.filter((h) => h.bookId === 'darimi');

  try {
    const data = await fetchDarimiFullJson();
    const rawHadiths = data.hadiths ?? [];

    const items: IndexedHadith[] = [];
    const byNumber = new Map<number, IndexedHadith>();
    const sectionCounts = new Map<number, number>();
    const sectionBounds = new Map<number, { first: number; last: number }>();

    // First, index verified Turkish+Arabic curated flagship hadiths so every chapter opens with Turkish translations
    for (const curated of curatedDarimi) {
      const secNum = curated.sectionNumber ?? 0;
      const chapterInfo = DARIMI_CHAPTERS[secNum];
      const record: HadithRecord = {
        ...curated,
        sectionName: chapterInfo?.ar ?? curated.sectionName,
        sectionNameTr: chapterInfo?.tr ?? curated.sectionNameTr,
      };
      const entry: IndexedHadith = {
        record,
        normText: normalizeText(
          `${record.textTr} ${record.textAr ?? ''} ${record.narrator ?? ''} ${record.sectionNameTr ?? ''} ${(record.topics ?? []).join(' ')}`,
        ),
        normSection: normalizeText(record.sectionNameTr ?? ''),
      };
      items.push(entry);
      byNumber.set(record.hadithNumber, entry);
      sectionCounts.set(secNum, (sectionCounts.get(secNum) ?? 0) + 1);
      const b = sectionBounds.get(secNum);
      if (!b) {
        sectionBounds.set(secNum, { first: record.hadithNumber, last: record.hadithNumber });
      } else {
        b.first = Math.min(b.first, record.hadithNumber);
        b.last = Math.max(b.last, record.hadithNumber);
      }
    }

    // Next, append all remaining 3,406 vocalized Arabic rivayets across all 24 chapters
    for (const h of rawHadiths) {
      const arabic = (h.arabic ?? '').trim();
      if (!arabic) continue;
      if (byNumber.has(h.idInBook)) continue;

      const secNum = typeof h.chapterId === 'number' ? h.chapterId : 0;
      const chapterInfo = DARIMI_CHAPTERS[secNum] ?? {
        tr: `Bölüm ${secNum}`,
        ar: `كتاب ${secNum}`,
      };

      const record: HadithRecord = {
        id: `darimi:${h.idInBook}`,
        bookId: 'darimi',
        bookTitle: meta.title,
        citationPrefix: meta.citationPrefix,
        hadithNumber: h.idInBook,
        arabicNumber: h.idInBook,
        sectionNumber: secNum,
        sectionName: chapterInfo.ar,
        sectionNameTr: chapterInfo.tr,
        textTr: `${chapterInfo.tr} — Bu rivayet Sünen-i Dârimî’nin harekeli Arapça aslıyla arşivlenmiştir.`,
        textAr: arabic,
      };

      const entry: IndexedHadith = {
        record,
        normText: normalizeText(`${arabic} ${chapterInfo.tr} ${chapterInfo.ar}`),
        normSection: normalizeText(`${chapterInfo.tr} ${chapterInfo.ar}`),
      };

      items.push(entry);
      byNumber.set(h.idInBook, entry);

      sectionCounts.set(secNum, (sectionCounts.get(secNum) ?? 0) + 1);
      const b = sectionBounds.get(secNum);
      if (!b) {
        sectionBounds.set(secNum, { first: h.idInBook, last: h.idInBook });
      } else {
        b.first = Math.min(b.first, h.idInBook);
        b.last = Math.max(b.last, h.idInBook);
      }
    }

    const sections: BookSectionInfo[] = Object.entries(DARIMI_CHAPTERS)
      .map(([k, info]) => {
        const num = Number(k);
        const bounds = sectionBounds.get(num);
        return {
          sectionNumber: num,
          nameEn: info.ar,
          nameTr: info.tr,
          hadithCount: sectionCounts.get(num) ?? 0,
          firstHadith: bounds?.first ?? 0,
          lastHadith: bounds?.last ?? 0,
        };
      })
      .sort((a, b) => a.sectionNumber - b.sectionNumber);

    const idx: BookIndex = {
      id: 'darimi',
      loaded: true,
      items,
      byNumber,
      sections,
    };
    bookIndices.set('darimi', idx);
    return idx;
  } catch (err) {
    console.error('Failed loading full Sünen-i Dârimî archive, using 24-chapter curated index:', err);
    const fallback = buildCuratedIndex('darimi');
    fallback.loaded = true;
    bookIndices.set('darimi', fallback);
    return fallback;
  }
}

async function fetchAhmadFullCsv(): Promise<string> {
  const cachePath = path.join(CACHE_DIR, 'ahmad-full.csv');
  try {
    if (fs.existsSync(cachePath)) {
      const stat = fs.statSync(cachePath);
      if (stat.size > 1_000_000) {
        return fs.readFileSync(cachePath, 'utf8');
      }
    }
  } catch {
    // Ignore corrupt cache
  }

  const urls = [
    'https://raw.githubusercontent.com/mhashim6/Open-Hadith-Data/master/Musnad_Ahmad_Ibn-Hanbal/musnad_ahmad_ibn-hanbal_ahadith_mushakkala.utf8.csv',
    'https://raw.githubusercontent.com/mhashim6/Open-Hadith-Data/master/Musnad_Ahmad_Ibn-Hanbal/musnad_ahmad_ibn-hanbal_ahadith.utf8.csv',
  ];

  let lastError: unknown;
  for (const url of urls) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 45000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      const text = await res.text();
      if (!text.startsWith('"1"')) throw new Error(`Unexpected CSV payload for ${url}`);
      try {
        fs.writeFileSync(cachePath, text, 'utf8');
      } catch {
        // Optional disk cache
      }
      return text;
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Failed to fetch Musnad Ahmad CSV');
}

async function loadAhmadFullIndex(): Promise<BookIndex> {
  const meta = BOOKS_BY_ID.ahmad;
  const curatedAhmad = CURATED_HADITHS.filter((h) => h.bookId === 'ahmad');

  try {
    const csvText = await fetchAhmadFullCsv();
    const lines = csvText.split(/\r?\n/);

    const items: IndexedHadith[] = [];
    const byNumber = new Map<number, IndexedHadith>();
    const sectionCounts = new Map<number, number>();
    const sectionBounds = new Map<number, { first: number; last: number }>();

    // First, index verified Turkish+Arabic curated flagship hadiths so every one of the 28 Müsned chapters opens with Turkish translations
    for (const curated of curatedAhmad) {
      const secNum = curated.sectionNumber ?? getAhmadChapterForHadith(curated.hadithNumber).id;
      const chapterInfo = AHMAD_CHAPTERS_BY_ID[secNum] ?? getAhmadChapterForHadith(curated.hadithNumber);
      const record: HadithRecord = {
        ...curated,
        sectionNumber: chapterInfo.id,
        sectionName: chapterInfo.ar,
        sectionNameTr: chapterInfo.tr,
      };
      const entry: IndexedHadith = {
        record,
        normText: normalizeText(
          `${record.textTr} ${record.textAr ?? ''} ${record.narrator ?? ''} ${record.sectionNameTr ?? ''} ${(record.topics ?? []).join(' ')}`,
        ),
        normSection: normalizeText(record.sectionNameTr ?? ''),
      };
      items.push(entry);
      byNumber.set(record.hadithNumber, entry);
      sectionCounts.set(chapterInfo.id, (sectionCounts.get(chapterInfo.id) ?? 0) + 1);
      const b = sectionBounds.get(chapterInfo.id);
      if (!b) {
        sectionBounds.set(chapterInfo.id, { first: record.hadithNumber, last: record.hadithNumber });
      } else {
        b.first = Math.min(b.first, record.hadithNumber);
        b.last = Math.max(b.last, record.hadithNumber);
      }
    }

    // Next, append all remaining vocalized Arabic rivayets from the complete 26,363-hadith corpus
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (!line) continue;
      const sep = line.indexOf('","');
      if (sep <= 1 || !line.startsWith('"') || !line.endsWith('"')) continue;
      const num = Number(line.slice(1, sep));
      if (!Number.isFinite(num) || num <= 0) continue;
      if (byNumber.has(num)) continue;

      const rawAr = line
        .slice(sep + 3, -1)
        .replace(/""/g, '"')
        .replace(/\u200f/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (!rawAr) continue;

      const chapterInfo = getAhmadChapterForHadith(num);
      const record: HadithRecord = {
        id: `ahmad:${num}`,
        bookId: 'ahmad',
        bookTitle: meta.title,
        citationPrefix: meta.citationPrefix,
        hadithNumber: num,
        arabicNumber: num,
        sectionNumber: chapterInfo.id,
        sectionName: chapterInfo.ar,
        sectionNameTr: chapterInfo.tr,
        textTr: `${chapterInfo.tr} — Bu rivayet Müsned-i Ahmed b. Hanbel’in harekeli Arapça aslıyla arşivlenmiştir.`,
        textAr: rawAr,
      };

      const entry: IndexedHadith = {
        record,
        normText: normalizeText(`${rawAr} ${chapterInfo.tr} ${chapterInfo.ar}`),
        normSection: normalizeText(`${chapterInfo.tr} ${chapterInfo.ar}`),
      };

      items.push(entry);
      byNumber.set(num, entry);
      sectionCounts.set(chapterInfo.id, (sectionCounts.get(chapterInfo.id) ?? 0) + 1);
      const b = sectionBounds.get(chapterInfo.id);
      if (!b) {
        sectionBounds.set(chapterInfo.id, { first: num, last: num });
      } else {
        b.first = Math.min(b.first, num);
        b.last = Math.max(b.last, num);
      }
    }

    const sections: BookSectionInfo[] = AHMAD_CHAPTERS.map((ch) => {
      const bounds = sectionBounds.get(ch.id);
      return {
        sectionNumber: ch.id,
        nameEn: ch.ar,
        nameTr: ch.tr,
        hadithCount: sectionCounts.get(ch.id) ?? 0,
        firstHadith: bounds?.first ?? ch.firstHadith,
        lastHadith: bounds?.last ?? ch.lastHadith,
      };
    });

    const idx: BookIndex = {
      id: 'ahmad',
      loaded: true,
      items,
      byNumber,
      sections,
    };
    bookIndices.set('ahmad', idx);
    return idx;
  } catch (err) {
    console.error('Failed loading full Müsned-i Ahmed archive, using 28-chapter curated index:', err);
    const fallback = buildCuratedIndex('ahmad');
    fallback.loaded = true;
    bookIndices.set('ahmad', fallback);
    return fallback;
  }
}

async function fetchJsonWithFallback(slug: string): Promise<RawApiEdition> {
  const cachePath = path.join(CACHE_DIR, `${slug}.min.json`);
  try {
    if (fs.existsSync(cachePath)) {
      const stat = fs.statSync(cachePath);
      if (stat.size > 1024) {
        const raw = fs.readFileSync(cachePath, 'utf8');
        return JSON.parse(raw) as RawApiEdition;
      }
    }
  } catch {
    // Ignore stale/corrupt disk cache and refetch
  }

  const urls = [
    `https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/${slug}.min.json`,
    `https://raw.githubusercontent.com/fawazahmed0/hadith-api/1/editions/${slug}.min.json`,
  ];

  let lastError: unknown;
  for (const url of urls) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 25000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} for ${url}`);
      }
      const text = await res.text();
      if (!text.startsWith('{')) {
        throw new Error(`Unexpected payload for ${url}`);
      }
      const parsed = JSON.parse(text) as RawApiEdition;
      try {
        fs.writeFileSync(cachePath, text, 'utf8');
      } catch {
        // Disk cache optional
      }
      return parsed;
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error(`Failed to fetch ${slug}`);
}

interface RawShamelaPage {
  vol?: string | number;
  page?: number;
  text?: string;
}

interface RawShamelaHeading {
  title: string;
  level: number;
  page: number;
}

interface RawShamelaBookFile {
  pages?: RawShamelaPage[];
  ['ٙ']?: {
    ['ٛ']?: RawShamelaHeading[];
    numbers?: Record<string, number>;
    number_max?: number;
  };
}

const SHAMELA_BUKHARI_BOOK_ID = 1681;
const SHAMELA_MUSLIM_BOOK_ID = 1727;

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');
}

function arabicIndicToAscii(input: string): string {
  return input.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

function asciiToArabicIndic(num: number): string {
  return String(num).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}

function cleanShamelaHtmlText(rawHtml: string): {
  mainText: string;
  footnote?: string;
  extractedBab?: string;
} {
  let extractedBab: string | undefined;
  const titleMatches = [...rawHtml.matchAll(/<span[^>]*data-type="title"[^>]*>([\s\S]*?)<\/span>/gi)];
  for (const m of titleMatches) {
    const tag = m[0];
    const text = decodeHtmlEntities(m[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (!text) continue;
    // Level 2 titles are Bâb headings inside a Kitâb
    if (!/data-level="1"/i.test(tag) && (/باب|بَاب/i.test(text) || /^\(/.test(text))) {
      extractedBab = text;
    }
  }

  const [mainPart, ...footParts] = rawHtml.split(/<hr\s*\/?>/i);
  const mainText = decodeHtmlEntities(
    mainPart
      .replace(/<span[^>]*data-type="title"[^>]*>[\s\S]*?<\/span>/gi, '')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\u200f/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s،؛:]+/, '')
    .trim();

  const rawFoot = footParts.join(' ');
  const footnote = rawFoot
    ? decodeHtmlEntities(rawFoot.replace(/<[^>]+>/g, ' '))
        .replace(/\u200f/g, '')
        .replace(/\s+/g, ' ')
        .trim()
    : undefined;

  return { mainText, footnote: footnote || undefined, extractedBab };
}

/**
 * Fetches a single page directly from live shamela.ws/book/{bookId}/{page}
 * for real-time verification/refresh of vocalized text and editorial footnotes.
 */
async function fetchShamelaLivePage(
  shamelaBookId: number,
  shamelaPage: number,
): Promise<{
  textAr?: string;
  footnoteAr?: string;
}> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(`https://shamela.ws/book/${shamelaBookId}/${shamelaPage}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KutubiTisaArchive/1.0)' },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) return {};
    const html = await res.text();
    const nassMatch = html.match(/<div class=["']nass[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    if (!nassMatch) return {};
    const cleanedHtml = nassMatch[1].replace(/<a[^>]*class=["']btn_tag[^>]*>[\s\S]*?<\/a>/gi, '');
    const { mainText, footnote } = cleanShamelaHtmlText(cleanedHtml);
    return {
      textAr: mainText || undefined,
      footnoteAr: footnote,
    };
  } catch {
    return {};
  }
}

async function fetchShamelaBookJson(
  shamelaBookId: number,
  cachePrefix: string,
  forceRefresh = false,
): Promise<RawShamelaBookFile> {
  const cachePath = path.join(CACHE_DIR, `shamela-${cachePrefix}-${shamelaBookId}.json`);
  if (!forceRefresh) {
    try {
      if (fs.existsSync(cachePath)) {
        const stat = fs.statSync(cachePath);
        if (stat.size > 1_000_000) {
          return JSON.parse(fs.readFileSync(cachePath, 'utf8')) as RawShamelaBookFile;
        }
      }
    } catch {
      // Ignore corrupt cache and refetch
    }
  } else {
    try {
      if (fs.existsSync(cachePath)) fs.unlinkSync(cachePath);
    } catch {
      // Ignore unlink error
    }
  }

  const urls = [`https://files.turath.io/books-v3/${shamelaBookId}.json`];

  let lastError: unknown;
  for (const url of urls) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 45000);
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KutubiTisaArchive/1.0)' },
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      const text = await res.text();
      if (!text.startsWith('{')) throw new Error(`Unexpected payload for ${url}`);
      const parsed = JSON.parse(text) as RawShamelaBookFile;
      if (!Array.isArray(parsed.pages) || parsed.pages.length < 1000) {
        throw new Error(`Incomplete Shamela book #${shamelaBookId} payload`);
      }
      try {
        fs.writeFileSync(cachePath, text, 'utf8');
      } catch {
        // Disk cache optional
      }
      return parsed;
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`Failed to fetch Shamela.ws book #${shamelaBookId}`);
}

/**
 * Extracts a single hadith's Arabic matn from a Shamela.ws Book #1681 page.
 * When a Shamela page contains multiple numbered hadiths:
 * - Independent narrations (starting with حدثنا / أخبرنا / وقال / قال / عن) are split cleanly.
 * - Multi-clause continuations sharing one isnâd (e.g. #299/#300/#301) retain the full page matn
 *   so the narrator chain is never severed.
 */
function extractBukhariHadithFromPage(
  fullPageText: string,
  targetNum: number,
  pageNums: number[],
): string {
  if (pageNums.length <= 1) return fullPageText;
  const idx = pageNums.indexOf(targetNum);
  if (idx === -1) return fullPageText;

  const targetMarker = `${asciiToArabicIndic(targetNum)} -`;
  const startPos = fullPageText.indexOf(targetMarker);
  if (startPos === -1) return fullPageText;

  let endPos = fullPageText.length;
  if (idx < pageNums.length - 1) {
    const nextMarker = `${asciiToArabicIndic(pageNums[idx + 1])} -`;
    const nextPos = fullPageText.indexOf(nextMarker, startPos + targetMarker.length);
    if (nextPos !== -1) {
      endPos = nextPos;
    }
  }

  const slice = fullPageText.slice(startPos, endPos).trim();
  const afterMarker = slice
    .slice(targetMarker.length)
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .trim();

  // Keep independent slice if it's the first hadith on the page OR begins with its own narration cue
  const isIndependentNarration =
    idx === 0 ||
    /^(?:و?حدثنا|و?حدثني|و?اخبرنا|و?اخبرني|و?أخبرنا|و?أخبرني|و?قال|قالت|و?عن|و?تابعه|و?رواه)/.test(
      afterMarker,
    );

  if (isIndependentNarration && slice.length >= 36) {
    return slice;
  }
  return fullPageText;
}

async function loadBukhariFromShamela(forceRefresh = false): Promise<BookIndex> {
  const meta = BOOKS_BY_ID.bukhari;

  try {
    // Load Shamela Book #1681 (et-Tab'atü's-Sultâniyye) AND Turkish translation alignment in parallel
    const [shamelaBook, turEdition] = await Promise.all([
      fetchShamelaBookJson(SHAMELA_BUKHARI_BOOK_ID, 'bukhari', forceRefresh),
      fetchJsonWithFallback('tur-bukhari').catch(() => null),
    ]);

    const turByNum = new Map<number, string>();
    if (turEdition?.hadiths) {
      for (const h of turEdition.hadiths) {
        const txt = (h.text ?? '').trim();
        if (txt.length >= 8 && !turByNum.has(h.hadithnumber)) {
          turByNum.set(h.hadithnumber, txt);
        }
      }
    }

    const pages = shamelaBook.pages ?? [];
    const embeddedIndex = shamelaBook['ٙ'];
    const numbersMap = embeddedIndex?.numbers ?? {};
    const rawHeadings = embeddedIndex?.['ٛ'] ?? [];

    // Precompute active Arabic Bâb title (level >= 2) for every Shamela page (1..pages.length)
    const babByPage = new Array<string | undefined>(pages.length + 1);
    const sortedHeadings = [...rawHeadings].sort((a, b) => a.page - b.page);
    let hCursor = 0;
    let currentBab: string | undefined;
    for (let p = 1; p <= pages.length; p += 1) {
      while (hCursor < sortedHeadings.length && sortedHeadings[hCursor].page <= p) {
        const h = sortedHeadings[hCursor];
        if (h.level === 1) {
          currentBab = undefined;
        } else if (h.title && h.title.trim()) {
          currentBab = h.title.trim();
        }
        hCursor += 1;
      }
      babByPage[p] = currentBab;
    }

    // Group canonical hadith numbers (1..7563) by Shamela page so multi-hadith pages split cleanly
    const pageToNums = new Map<number, number[]>();
    const maxNum = Math.max(7563, embeddedIndex?.number_max ?? 7563);
    for (let num = 1; num <= maxNum; num += 1) {
      const pNum = numbersMap[String(num)];
      if (!pNum || pNum < 1 || pNum > pages.length) continue;
      let arr = pageToNums.get(pNum);
      if (!arr) {
        arr = [];
        pageToNums.set(pNum, arr);
      }
      arr.push(num);
    }

    // Cache cleaned page text per page number
    const cleanedPages = new Map<number, { mainText: string; footnote?: string }>();

    const items: IndexedHadith[] = [];
    const byNumber = new Map<number, IndexedHadith>();
    const sectionCounts = new Map<number, number>();
    const sectionBounds = new Map<number, { first: number; last: number }>();

    for (let num = 1; num <= maxNum; num += 1) {
      const pNum = numbersMap[String(num)];
      if (!pNum || pNum < 1 || pNum > pages.length) continue;

      const rawPage = pages[pNum - 1];
      let cleaned = cleanedPages.get(pNum);
      if (!cleaned) {
        const res = cleanShamelaHtmlText(rawPage.text ?? '');
        cleaned = { mainText: res.mainText, footnote: res.footnote };
        cleanedPages.set(pNum, cleaned);
      }
      if (!cleaned.mainText) continue;

      const pageNums = pageToNums.get(pNum) ?? [num];
      const textAr = extractBukhariHadithFromPage(cleaned.mainText, num, pageNums);
      const chapter = getBukhariShamelaChapterForPage(pNum);
      const babNameAr = babByPage[pNum];

      const textTr =
        turByNum.get(num) ??
        `${chapter.tr} — Bu rivayet Shamela.ws (Kitap ${SHAMELA_BUKHARI_BOOK_ID} · et-Tab‘atü’s-Sultâniyye) harekeli Arapça aslıyla arşivlenmiştir.`;

      const volLabel = rawPage.vol ? `Cilt ${rawPage.vol}` : '';
      const printPageLabel = rawPage.page ? `s. ${rawPage.page}` : '';
      const locSuffix = [volLabel, printPageLabel].filter(Boolean).join(', ');

      const record: HadithRecord = {
        id: `bukhari:${num}`,
        bookId: 'bukhari',
        bookTitle: meta.title,
        citationPrefix: meta.citationPrefix,
        hadithNumber: num,
        arabicNumber: num,
        sectionNumber: chapter.id,
        sectionName: chapter.ar,
        sectionNameTr: chapter.tr,
        babNameAr,
        textTr,
        textAr,
        footnoteAr: cleaned.footnote,
        grades: [{ name: 'Sahîh-i Buhârî', grade: 'Sahîh (Buhârî şartı)' }],
        sourceUrl: `https://shamela.ws/book/${SHAMELA_BUKHARI_BOOK_ID}/${pNum}`,
        sourceNote: `Shamela.ws · Kitap ${SHAMELA_BUKHARI_BOOK_ID} (et-Tab‘atü’s-Sultâniyye / Bûlâk)${locSuffix ? ` · ${locSuffix}` : ''}`,
      };

      const entry: IndexedHadith = {
        record,
        normText: normalizeText(`${textTr} ${textAr} ${chapter.tr} ${babNameAr ?? ''}`),
        normSection: normalizeText(`${chapter.tr} ${chapter.ar}`),
      };

      items.push(entry);
      byNumber.set(num, entry);

      sectionCounts.set(chapter.id, (sectionCounts.get(chapter.id) ?? 0) + 1);
      const b = sectionBounds.get(chapter.id);
      if (!b) {
        sectionBounds.set(chapter.id, { first: num, last: num });
      } else {
        b.first = Math.min(b.first, num);
        b.last = Math.max(b.last, num);
      }
    }

    const sections: BookSectionInfo[] = BUKHARI_SHAMELA_CHAPTERS.map((ch) => {
      const bounds = sectionBounds.get(ch.id);
      return {
        sectionNumber: ch.id,
        nameEn: ch.ar,
        nameTr: ch.tr,
        hadithCount: sectionCounts.get(ch.id) ?? 0,
        firstHadith: bounds?.first ?? 0,
        lastHadith: bounds?.last ?? 0,
      };
    }).filter((s) => s.hadithCount > 0);

    const idx: BookIndex = {
      id: 'bukhari',
      loaded: true,
      items,
      byNumber,
      sections,
    };
    bookIndices.set('bukhari', idx);
    cachedCategoryIndex = null;
    return idx;
  } catch (err) {
    console.error('Failed loading Sahîh-i Buhârî from Shamela.ws (1681):', err);
    throw err;
  }
}

// Verified Turkish translations for Sahîh-i Müslim's famous Mukaddime hadiths (1–7),
// avoiding the OCR commentary corruption present in older Turkish dumps.
const MUSLIM_MUKADDIME_TR: Record<number, string> = {
  1: 'Ebû Hüreyre (r.a.)’den rivayet edildiğine göre Resûlullah (s.a.v.) şöyle buyurmuştur: “Kim benim söylemediğim bir sözü bana isnat ederek kasten yalan uydurursa, cehennemdeki yerine hazırlansın.”',
  2: 'Enes b. Mâlik (r.a.) şöyle demiştir: Size pek çok hadis rivayet etmeme engel olan şey, Resûlullah (s.a.v.)’in şu buyruğudur: “Kim benim adıma bilerek yalan söylerse cehennemdeki yerine hazırlansın.”',
  3: 'Hz. Ali (r.a.)’den rivayet edildiğine göre Resûlullah (s.a.v.) şöyle buyurmuştur: “Benim adıma yalan söylemeyin. Çünkü benim adıma yalan uyduran kimse cehenneme girer.”',
  4: 'Muğîre b. Şu‘be (r.a.)’den rivayet edildiğine göre Resûlullah (s.a.v.) şöyle buyurmuştur: “Şüphesiz benim adıma yalan söylemek, başka bir kimsenin adına yalan söylemek gibi değildir. Kim benim adıma bilerek yalan uydurursa cehennemdeki yerine hazırlansın.”',
  5: 'Ebû Hüreyre (r.a.)’den rivayet edildiğine göre Resûlullah (s.a.v.) şöyle buyurmuştur: “Kişiye yalan olarak, her duyduğunu anlatması yeter.”',
  6: 'Semüre b. Cündeb ve Muğîre b. Şu‘be (r.a.)’den rivayet edildiğine göre Resûlullah (s.a.v.) şöyle buyurmuştur: “Kim yalan olduğunu bile bile benden bir hadis rivayet ederse, o da yalancılardan biridir.”',
  7: 'Ebû Hüreyre (r.a.)’den rivayet edildiğine göre Resûlullah (s.a.v.) şöyle buyurmuştur: “Ahir zamanda bir takım deccâller ve yalancılar çıkacak; size ne sizin ne de atalarınızın duymadığı sözler getireceklerdir. Onlardan sakının; sizi saptırmasınlar ve fitneye düşürmesinler.”',
};

async function loadMuslimFromShamela(forceRefresh = false): Promise<BookIndex> {
  const meta = BOOKS_BY_ID.muslim;

  try {
    // Load Shamela Book #1727 primary archive AND secondary Turkish alignment map in parallel
    const [shamelaBook, turEdition] = await Promise.all([
      fetchShamelaBookJson(SHAMELA_MUSLIM_BOOK_ID, 'muslim', forceRefresh),
      fetchJsonWithFallback('tur-muslim').catch(() => null),
    ]);

    // Build clean Turkish translation lookup keyed by Fuâd Abdülbâkî arabicnumber (skip corrupted book:0 Mukaddime OCR)
    const turByExact = new Map<string, string>();
    const turByInt = new Map<string, string[]>();
    if (turEdition?.hadiths) {
      for (const h of turEdition.hadiths) {
        if ((h.reference?.book ?? 0) === 0) continue;
        const txt = (h.text ?? '').trim();
        if (!txt || txt.length < 10) continue;
        const arKey = String(h.arabicnumber ?? '').trim();
        if (!arKey) continue;
        if (!turByExact.has(arKey)) turByExact.set(arKey, txt);
        const intKey = arKey.split('.')[0];
        let bucket = turByInt.get(intKey);
        if (!bucket) {
          bucket = [];
          turByInt.set(intKey, bucket);
        }
        bucket.push(txt);
      }
    }

    const pages = shamelaBook.pages ?? [];
    const items: IndexedHadith[] = [];
    const byNumber = new Map<number, IndexedHadith>();
    const sectionCounts = new Map<number, number>();
    const sectionBounds = new Map<number, { first: number; last: number }>();
    const abOccCount = new Map<number, number>();

    muslimByAbdulbaqi.clear();

    let seqNum = 0;
    let currentBabAr: string | undefined;
    let lastChapterId = -1;

    for (let i = 0; i < pages.length; i += 1) {
      const pNum = i + 1;
      if (pNum < 3) continue; // Skip editor's preface (pages 1–2)

      const rawPage = pages[i];
      const rawHtml = rawPage.text ?? '';
      const chapter = getMuslimShamelaChapterForPage(pNum);
      if (chapter.id !== lastChapterId) {
        currentBabAr = undefined;
        lastChapterId = chapter.id;
      }

      const { mainText, footnote, extractedBab } = cleanShamelaHtmlText(rawHtml);
      if (extractedBab) {
        currentBabAr = extractedBab;
      }

      if (mainText.length < 20) continue;
      const ascii = arabicIndicToAscii(mainText);

      // Parse Fuâd Abdülbâkî canonical number (e.g., "١ - (٨)", "٣٤ - م - (٣٠٣٣)", plus known print typos)
      let abNum: number | null = null;
      const m1 = ascii.match(/^(?:.{0,80}?)(?:\d+\s*-\s*(?:م\s*-\s*)?)?\((\d{1,4})\)/);
      if (m1 && Number(m1[1]) >= 1 && Number(m1[1]) <= 3033) {
        abNum = Number(m1[1]);
      } else if (pNum >= 60 && /^(?:\d+\s*-\s*0?(\d{3,4})\)|\d+\s*-\s*\((\d{3,4})|وح?دثن)/.test(ascii)) {
        const m2 = ascii.match(/^\d+\s*-\s*(?:0|\()(\d{3,4})/);
        if (m2) {
          const parsed = Number(m2[1]);
          abNum = parsed <= 3033 ? parsed : Number(m2[1].slice(0, 3));
        } else {
          abNum = -1; // Unnumbered tarîk/mütâbaat narration
        }
      }

      if (abNum === null) continue;

      seqNum += 1;

      let arabicNumberLabel: string | number = seqNum;
      let textTr = '';

      if (abNum > 0) {
        const occ = (abOccCount.get(abNum) ?? 0) + 1;
        abOccCount.set(abNum, occ);

        const exactDecimalKey = `${abNum}.${String(occ).padStart(2, '0')}`;
        const exactIntKey = String(abNum);
        const bucket = turByInt.get(exactIntKey) ?? [];

        if (abNum <= 7 && MUSLIM_MUKADDIME_TR[abNum] && occ === 1) {
          textTr = MUSLIM_MUKADDIME_TR[abNum];
          arabicNumberLabel = abNum;
        } else if (occ === 1 && turByExact.has(exactIntKey)) {
          textTr = turByExact.get(exactIntKey)!;
          arabicNumberLabel = abNum;
        } else if (turByExact.has(exactDecimalKey)) {
          textTr = turByExact.get(exactDecimalKey)!;
          arabicNumberLabel = exactDecimalKey;
        } else if (bucket[occ - 1]) {
          textTr = bucket[occ - 1];
          arabicNumberLabel = occ === 1 && bucket.length === 1 ? abNum : exactDecimalKey;
        } else {
          arabicNumberLabel = occ === 1 ? abNum : exactDecimalKey;
        }
      }

      if (!textTr) {
        textTr = `${chapter.tr} — Bu rivayet Shamela.ws (Kitap ${SHAMELA_MUSLIM_BOOK_ID} · M. Fuâd Abdülbâkî tahkîki) harekeli Arapça aslıyla arşivlenmiştir.`;
      }

      const volLabel = rawPage.vol ? `Cilt ${rawPage.vol}` : '';
      const printPageLabel = rawPage.page ? `s. ${rawPage.page}` : '';
      const locSuffix = [volLabel, printPageLabel].filter(Boolean).join(', ');

      const record: HadithRecord = {
        id: `muslim:${seqNum}`,
        bookId: 'muslim',
        bookTitle: meta.title,
        citationPrefix: meta.citationPrefix,
        hadithNumber: seqNum,
        arabicNumber: arabicNumberLabel,
        sectionNumber: chapter.id,
        sectionName: chapter.ar,
        sectionNameTr: chapter.tr,
        babNameAr: currentBabAr,
        textTr,
        textAr: mainText,
        footnoteAr: footnote,
        grades: [{ name: 'Sahîh-i Müslim', grade: 'Sahîh (Müttefekun / Müslim şartı)' }],
        sourceUrl: `https://shamela.ws/book/${SHAMELA_MUSLIM_BOOK_ID}/${pNum}`,
        sourceNote: `Shamela.ws · Kitap ${SHAMELA_MUSLIM_BOOK_ID} (Tahkîk: M. Fuâd Abdülbâkî)${locSuffix ? ` · ${locSuffix}` : ''}`,
      };

      const entry: IndexedHadith = {
        record,
        normText: normalizeText(`${textTr} ${mainText} ${chapter.tr} ${currentBabAr ?? ''}`),
        normSection: normalizeText(`${chapter.tr} ${chapter.ar}`),
      };

      items.push(entry);
      byNumber.set(seqNum, entry);
      if (abNum > 0 && !muslimByAbdulbaqi.has(abNum)) {
        muslimByAbdulbaqi.set(abNum, entry);
      }

      sectionCounts.set(chapter.id, (sectionCounts.get(chapter.id) ?? 0) + 1);
      const b = sectionBounds.get(chapter.id);
      if (!b) {
        sectionBounds.set(chapter.id, { first: seqNum, last: seqNum });
      } else {
        b.first = Math.min(b.first, seqNum);
        b.last = Math.max(b.last, seqNum);
      }
    }

    const sections: BookSectionInfo[] = MUSLIM_SHAMELA_CHAPTERS.map((ch) => {
      const bounds = sectionBounds.get(ch.id);
      return {
        sectionNumber: ch.id,
        nameEn: ch.ar,
        nameTr: ch.tr,
        hadithCount: sectionCounts.get(ch.id) ?? 0,
        firstHadith: bounds?.first ?? 0,
        lastHadith: bounds?.last ?? 0,
      };
    }).filter((s) => s.hadithCount > 0);

    const idx: BookIndex = {
      id: 'muslim',
      loaded: true,
      items,
      byNumber,
      sections,
    };
    bookIndices.set('muslim', idx);
    cachedCategoryIndex = null;
    return idx;
  } catch (err) {
    console.error('Failed loading Sahîh-i Müslim from Shamela.ws (1727):', err);
    throw err;
  }
}

async function ensureBookLoaded(bookId: BookId): Promise<BookIndex> {
  const existing = bookIndices.get(bookId);
  if (existing && existing.loaded) {
    return existing;
  }

  const inFlight = loadingPromises.get(bookId);
  if (inFlight) {
    return inFlight;
  }

  if (bookId === 'bukhari') {
    const p = loadBukhariFromShamela(false).finally(() => {
      loadingPromises.delete('bukhari');
    });
    loadingPromises.set('bukhari', p);
    return p;
  }

  if (bookId === 'muslim') {
    const p = loadMuslimFromShamela(false).finally(() => {
      loadingPromises.delete('muslim');
    });
    loadingPromises.set('muslim', p);
    return p;
  }

  if (bookId === 'darimi') {
    const p = loadDarimiFullIndex().finally(() => {
      loadingPromises.delete('darimi');
    });
    loadingPromises.set('darimi', p);
    return p;
  }

  if (bookId === 'ahmad') {
    const p = loadAhmadFullIndex().finally(() => {
      loadingPromises.delete('ahmad');
    });
    loadingPromises.set('ahmad', p);
    return p;
  }

  const meta = BOOKS_BY_ID[bookId];
  if (!meta || !meta.apiSlug) {
    return buildCuratedIndex(bookId);
  }

  const promise = (async (): Promise<BookIndex> => {
    try {
      const data = await fetchJsonWithFallback(`tur-${meta.apiSlug}`);
      const rawSections = data.metadata?.sections ?? {};
      const sectionDetails = data.metadata?.section_detail ?? {};
      const rawHadiths = data.hadiths ?? [];

      const items: IndexedHadith[] = [];
      const byNumber = new Map<number, IndexedHadith>();
      const sectionCounts = new Map<number, number>();
      const sectionBounds = new Map<number, { first: number; last: number }>();

      for (const h of rawHadiths) {
        const cleanText = (h.text ?? '').trim();
        if (!cleanText) continue;

        const secNum = h.reference?.book ?? 0;
        const secEn = rawSections[String(secNum)] ?? '';
        const secTr = translateSectionName(secEn);
        const grades: HadithGrade[] = (h.grades ?? [])
          .filter((g) => g.grade)
          .map((g) => ({
            name: g.name ?? 'Tahric',
            grade: g.grade ?? '',
          }));

        const record: HadithRecord = {
          id: `${bookId}:${h.hadithnumber}`,
          bookId,
          bookTitle: meta.title,
          citationPrefix: meta.citationPrefix,
          hadithNumber: h.hadithnumber,
          arabicNumber: h.arabicnumber,
          sectionNumber: secNum,
          sectionName: secEn || undefined,
          sectionNameTr: secTr,
          textTr: cleanText,
          grades: grades.length > 0 ? grades : undefined,
        };

        const indexed: IndexedHadith = {
          record,
          normText: normalizeText(`${cleanText} ${secTr}`),
          normSection: normalizeText(secTr),
        };

        items.push(indexed);
        if (!byNumber.has(h.hadithnumber)) {
          byNumber.set(h.hadithnumber, indexed);
        }

        sectionCounts.set(secNum, (sectionCounts.get(secNum) ?? 0) + 1);
        const b = sectionBounds.get(secNum);
        if (!b) {
          sectionBounds.set(secNum, { first: h.hadithnumber, last: h.hadithnumber });
        } else {
          b.first = Math.min(b.first, h.hadithnumber);
          b.last = Math.max(b.last, h.hadithnumber);
        }
      }

      const sections: BookSectionInfo[] = [];
      for (const [secKey, secEn] of Object.entries(rawSections)) {
        const num = Number(secKey);
        if (Number.isNaN(num)) continue;
        const count = sectionCounts.get(num) ?? 0;
        if (count === 0 && !secEn) continue;
        const detail = sectionDetails[secKey];
        const bounds = sectionBounds.get(num);
        sections.push({
          sectionNumber: num,
          nameEn: secEn || `Section ${num}`,
          nameTr: translateSectionName(secEn || (num === 0 ? 'Introduction' : `Bölüm ${num}`)),
          hadithCount: count,
          firstHadith: detail?.hadithnumber_first ?? bounds?.first ?? 0,
          lastHadith: detail?.hadithnumber_last ?? bounds?.last ?? 0,
        });
      }
      sections.sort((a, b) => a.sectionNumber - b.sectionNumber);

      const idx: BookIndex = {
        id: bookId,
        loaded: true,
        items,
        byNumber,
        sections,
      };
      bookIndices.set(bookId, idx);
      return idx;
    } catch (err) {
      console.error(`Failed loading ${bookId}, falling back to spotlight entries:`, err);
      const fallback = SPOTLIGHT_HADITHS.filter((h) => h.bookId === bookId);
      const items = fallback.map((record) => ({
        record,
        normText: normalizeText(`${record.textTr} ${record.sectionNameTr ?? ''}`),
        normSection: normalizeText(record.sectionNameTr ?? ''),
      }));
      const byNumber = new Map<number, IndexedHadith>();
      for (const it of items) {
        byNumber.set(it.record.hadithNumber, it);
      }
      const fallbackIndex: BookIndex = {
        id: bookId,
        loaded: false,
        items,
        byNumber,
        sections: [],
      };
      bookIndices.set(bookId, fallbackIndex);
      return fallbackIndex;
    } finally {
      loadingPromises.delete(bookId);
    }
  })();

  loadingPromises.set(bookId, promise);
  return promise;
}

async function fetchArabicText(
  bookId: BookId,
  hadithNumber: number,
): Promise<{ textAr?: string; grades?: HadithGrade[] }> {
  const key = `${bookId}:${hadithNumber}`;
  const cached = arabicCache.get(key);
  if (cached) {
    return cached;
  }

  // Check curated/spotlight first
  const localMatch =
    CURATED_HADITHS.find((h) => h.bookId === bookId && h.hadithNumber === hadithNumber) ??
    SPOTLIGHT_HADITHS.find((h) => h.bookId === bookId && h.hadithNumber === hadithNumber);
  if (localMatch?.textAr) {
    const val = { textAr: localMatch.textAr, grades: localMatch.grades };
    arabicCache.set(key, val);
    return val;
  }

  const meta = BOOKS_BY_ID[bookId];
  if (!meta?.apiSlug) {
    return {};
  }

  const urls = [
    `https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-${meta.apiSlug}/${hadithNumber}.min.json`,
    `https://raw.githubusercontent.com/fawazahmed0/hadith-api/1/editions/ara-${meta.apiSlug}/${hadithNumber}.min.json`,
  ];

  for (const url of urls) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);
      if (!res.ok) continue;
      const text = await res.text();
      if (!text.startsWith('{')) continue;
      const data = JSON.parse(text) as { hadiths?: RawApiHadith[] };
      const hadith = data.hadiths?.[0];
      if (hadith?.text) {
        const grades: HadithGrade[] = (hadith.grades ?? [])
          .filter((g) => g.grade)
          .map((g) => ({
            name: g.name ?? 'Tahric',
            grade: g.grade ?? '',
          }));
        const result = {
          textAr: hadith.text.trim(),
          grades: grades.length > 0 ? grades : undefined,
        };
        arabicCache.set(key, result);
        return result;
      }
    } catch {
      // Try next fallback URL
    }
  }

  return {};
}

/**
 * Recognizes direct reference queries such as "Buhari 1", "Müslim 2588", "Tirmizi 1924", "1".
 */
function parseSmartReference(rawQuery: string): { bookId?: BookId; hadithNumber?: number } | null {
  const q = normalizeText(rawQuery);
  if (!q) return null;

  // Pure numeric query
  if (/^\d{1,5}$/.test(q)) {
    return { hadithNumber: Number(q) };
  }

  const bookAliases: Array<[RegExp, BookId]> = [
    [/^(sahih\s*i\s*)?buhari\s+(\d{1,5})$/, 'bukhari'],
    [/^(sahih\s*i\s*)?bukhari\s+(\d{1,5})$/, 'bukhari'],
    [/^(sahih\s*i\s*)?muslim\s+(\d{1,5})$/, 'muslim'],
    [/^(sunen\s*i\s*)?ebu\s*davud\s+(\d{1,5})$/, 'abudawud'],
    [/^abudawud\s+(\d{1,5})$/, 'abudawud'],
    [/^(camiu\s*t\s*)?tirmizi\s+(\d{1,5})$/, 'tirmidhi'],
    [/^(sunen\s*i\s*)?nesai\s+(\d{1,5})$/, 'nasai'],
    [/^(sunen\s*i\s*)?ibn\s*mace\s+(\d{1,5})$/, 'ibnmajah'],
    [/^ibnmajah\s+(\d{1,5})$/, 'ibnmajah'],
    [/^(imam\s*)?(malik|muvatta)\s+(\d{1,5})$/, 'malik'],
    [/^(musned\s*i\s*)?(ahmed(\s*b\s*hanbel)?|musned)\s+(\d{1,5})$/, 'ahmad'],
    [/^(sunen\s*i\s*)?darimi\s+(\d{1,5})$/, 'darimi'],
  ];

  for (const [regex, bookId] of bookAliases) {
    const match = q.match(regex);
    if (match) {
      const numStr = match[match.length - 1];
      return { bookId, hadithNumber: Number(numStr) };
    }
  }

  return null;
}

interface CategoryPosting {
  record: HadithRecord;
  score: number;
  matchedBy: ClassificationMatchSource;
  matchedSubCategories: string[];
}

interface InvertedCategoryIndex {
  signature: string;
  totalIndexedHadiths: number;
  totalClassifiedHadiths: number;
  byMain: Map<string, CategoryPosting[]>;
  bySub: Map<string, CategoryPosting[]>;
  tree: MainCategoryStats[];
}

let cachedCategoryIndex: InvertedCategoryIndex | null = null;
let categoryIndexPromise: Promise<InvertedCategoryIndex> | null = null;

async function getOrBuildCategoryIndex(): Promise<InvertedCategoryIndex> {
  // Ensure all 9 books are loaded so taxonomy counts reflect the entire Kütüb-i Tis'a corpus
  await Promise.all(API_BOOK_IDS.map((id) => ensureBookLoaded(id)));

  const signature = KUTUBI_TISA_BOOKS.map((b) => {
    const idx = bookIndices.get(b.id);
    return `${b.id}:${idx?.items.length ?? 0}`;
  }).join('|');

  if (cachedCategoryIndex && cachedCategoryIndex.signature === signature) {
    return cachedCategoryIndex;
  }

  if (categoryIndexPromise) {
    return categoryIndexPromise;
  }

  categoryIndexPromise = Promise.resolve().then(() => {
    const byMain = new Map<string, CategoryPosting[]>();
    const bySub = new Map<string, CategoryPosting[]>();

    for (const main of HADITH_TAXONOMY) {
      byMain.set(main.id, []);
      for (const sub of main.subCategories) {
        bySub.set(sub.id, []);
      }
    }

    let totalIndexedHadiths = 0;
    let totalClassifiedHadiths = 0;

    for (const book of KUTUBI_TISA_BOOKS) {
      const idx = bookIndices.get(book.id);
      if (!idx) continue;

      for (const item of idx.items) {
        totalIndexedHadiths += 1;

        // Müsned-i Ahmed is structured by Sahâbî rather than thematic Kitâbs,
        // so classify it purely by its actual matn (Arabic or curated Turkish) rather than Musnad chapter name.
        let contentNorm = item.normText;
        let sectionNorm = item.normSection;
        if (book.id === 'ahmad') {
          sectionNorm = '';
          const isArabicOnlyStub = item.record.textTr.includes('harekeli Arapça aslıyla arşivlenmiştir');
          if (isArabicOnlyStub && item.record.textAr) {
            contentNorm = normalizeText(item.record.textAr);
          }
        }

        const hits = classifyHadithRecord(item.record, contentNorm, sectionNorm);
        if (hits.length === 0) continue;
        totalClassifiedHadiths += 1;

        const allMatchedSubIds = hits.map((h) => h.subCategoryId);
        const bestByMain = new Map<string, { score: number; matchedBy: ClassificationMatchSource; subs: string[] }>();

        for (const hit of hits) {
          bySub.get(hit.subCategoryId)?.push({
            record: item.record,
            score: hit.score,
            matchedBy: hit.matchedBy,
            matchedSubCategories: allMatchedSubIds,
          });

          const prev = bestByMain.get(hit.mainCategoryId);
          if (!prev) {
            bestByMain.set(hit.mainCategoryId, {
              score: hit.score,
              matchedBy: hit.matchedBy,
              subs: [hit.subCategoryId],
            });
          } else {
            prev.subs.push(hit.subCategoryId);
            if (hit.score > prev.score) {
              prev.score = hit.score;
              prev.matchedBy = hit.matchedBy;
            }
          }
        }

        for (const [mainId, info] of bestByMain.entries()) {
          byMain.get(mainId)?.push({
            record: item.record,
            score: info.score,
            matchedBy: info.matchedBy,
            matchedSubCategories: info.subs,
          });
        }
      }
    }

    const sortPostings = (arr: CategoryPosting[]) => {
      arr.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        // Prefer full Turkish translations ahead of Arabic-only archival stubs on tie
        const aIsStub = a.record.textTr.includes('harekeli Arapça aslıyla arşivlenmiştir') ? 1 : 0;
        const bIsStub = b.record.textTr.includes('harekeli Arapça aslıyla arşivlenmiştir') ? 1 : 0;
        if (aIsStub !== bIsStub) return aIsStub - bIsStub;
        const orderDiff = BOOKS_BY_ID[a.record.bookId].order - BOOKS_BY_ID[b.record.bookId].order;
        if (orderDiff !== 0) return orderDiff;
        return a.record.hadithNumber - b.record.hadithNumber;
      });
    };

    for (const arr of byMain.values()) sortPostings(arr);
    for (const arr of bySub.values()) sortPostings(arr);

    const tree: MainCategoryStats[] = HADITH_TAXONOMY.map((main) => ({
      id: main.id,
      order: main.order,
      title: main.title,
      arabicTitle: main.arabicTitle,
      description: main.description,
      count: byMain.get(main.id)?.length ?? 0,
      subCategories: main.subCategories.map((sub) => ({
        id: sub.id,
        parentId: sub.parentId,
        title: sub.title,
        arabicTitle: sub.arabicTitle,
        description: sub.description,
        count: bySub.get(sub.id)?.length ?? 0,
      })),
    }));

    const built: InvertedCategoryIndex = {
      signature,
      totalIndexedHadiths,
      totalClassifiedHadiths,
      byMain,
      bySub,
      tree,
    };
    cachedCategoryIndex = built;
    return built;
  }).finally(() => {
    categoryIndexPromise = null;
  });

  return categoryIndexPromise;
}

// Gentle background warm-up so searches and taxonomy browsing are instantaneous
function startBackgroundWarmup(): void {
  setTimeout(async () => {
    for (const bookId of API_BOOK_IDS) {
      try {
        await ensureBookLoaded(bookId);
      } catch {
        // Ignore individual warmup errors
      }
    }
    try {
      await getOrBuildCategoryIndex();
    } catch {
      // Ignore background taxonomy warmup errors
    }
  }, 400);
}

async function createServer() {
  const app = express();
  app.use(express.json());

  // 1. Book catalog & live indexing stats
  app.get('/api/books', (_req, res) => {
    const stats: BookStats[] = KUTUBI_TISA_BOOKS.map((book) => {
      const idx = bookIndices.get(book.id);
      return {
        id: book.id,
        indexedCount: idx ? idx.items.length : 0,
        sectionCount: idx ? idx.sections.length : 0,
        loaded: Boolean(idx?.loaded),
        coverage: book.coverage,
      };
    });
    res.json({ books: KUTUBI_TISA_BOOKS, stats });
  });

  // 1b. Detailed Data Statistics (Veri İstatistikleri) per book: counts & average text lengths
  let cachedBooksDataStats: { signature: string; payload: Omit<BooksDataStatsResponse, 'tookMs'> } | null = null;

  app.get('/api/books/data-stats', async (_req, res) => {
    const startedAt = Date.now();
    try {
      const loadedBooks = await Promise.all(
        KUTUBI_TISA_BOOKS.map((book) => ensureBookLoaded(book.id)),
      );

      const signature = loadedBooks.map((b) => `${b.id}:${b.items.length}:${b.sections.length}`).join('|');
      if (cachedBooksDataStats && cachedBooksDataStats.signature === signature) {
        res.json({
          ...cachedBooksDataStats.payload,
          tookMs: Date.now() - startedAt,
        } satisfies BooksDataStatsResponse);
        return;
      }

      const totalIndexedHadiths = loadedBooks.reduce((sum, b) => sum + b.items.length, 0);
      const totalSections = loadedBooks.reduce((sum, b) => sum + b.sections.length, 0);

      let grandTotalChars = 0;
      let grandTotalWords = 0;
      let grandMeasuredCount = 0;

      const books: BookDataStatItem[] = KUTUBI_TISA_BOOKS.map((meta, index) => {
        const bookIdx = loadedBooks[index];
        const items = bookIdx.items;
        const lengths: number[] = [];
        let totalChars = 0;
        let totalWords = 0;
        let turkishTextCount = 0;
        let arabicTextCount = 0;

        for (const item of items) {
          const rawTr = (item.record.textTr ?? '').trim();
          const rawAr = (item.record.textAr ?? '').trim();
          const isArabicStub =
            rawTr.length === 0 ||
            rawTr.includes('harekeli Arapça aslıyla arşivlenmiştir');

          let primaryText = '';
          if (!isArabicStub) {
            primaryText = rawTr;
            turkishTextCount += 1;
          } else if (rawAr.length > 0) {
            // Strip Arabic harakat/diacritics so character counts reflect base letters comparably
            primaryText = rawAr.replace(/[\u064B-\u065F\u0670\u0640]/g, '').trim();
            arabicTextCount += 1;
          } else if (rawTr.length > 0) {
            primaryText = rawTr;
            turkishTextCount += 1;
          }

          if (!primaryText) continue;
          const normalizedWhitespace = primaryText.replace(/\s+/g, ' ').trim();
          const charLen = normalizedWhitespace.length;
          const wordLen = normalizedWhitespace ? normalizedWhitespace.split(' ').length : 0;

          lengths.push(charLen);
          totalChars += charLen;
          totalWords += wordLen;
        }

        lengths.sort((a, b) => a - b);
        const measured = lengths.length;
        const avgCharLength = measured > 0 ? Math.round(totalChars / measured) : 0;
        const avgWordCount = measured > 0 ? Math.round((totalWords / measured) * 10) / 10 : 0;
        const medianCharLength =
          measured === 0
            ? 0
            : measured % 2 === 1
              ? lengths[Math.floor(measured / 2)]
              : Math.round((lengths[measured / 2 - 1] + lengths[measured / 2]) / 2);
        const minCharLength = measured > 0 ? lengths[0] : 0;
        const maxCharLength = measured > 0 ? lengths[measured - 1] : 0;

        grandTotalChars += totalChars;
        grandTotalWords += totalWords;
        grandMeasuredCount += measured;

        let textBasis: BookTextBasis = 'tr';
        if (arabicTextCount > 0 && turkishTextCount === 0) {
          textBasis = 'ar';
        } else if (arabicTextCount > 0 && turkishTextCount > 0) {
          textBasis = arabicTextCount >= turkishTextCount * 4 ? 'ar' : turkishTextCount >= arabicTextCount * 4 ? 'tr' : 'mixed';
        }

        const sharePct =
          totalIndexedHadiths > 0
            ? Math.round((items.length / totalIndexedHadiths) * 1000) / 10
            : 0;

        return {
          id: meta.id,
          order: meta.order,
          title: meta.title,
          shortTitle: meta.shortTitle,
          category: meta.category,
          indexedCount: items.length,
          sectionCount: bookIdx.sections.length,
          sharePct,
          avgCharLength,
          medianCharLength,
          avgWordCount,
          minCharLength,
          maxCharLength,
          turkishTextCount,
          arabicTextCount,
          textBasis,
          loaded: bookIdx.loaded,
        };
      });

      const byCount = [...books].sort((a, b) => b.indexedCount - a.indexedCount);
      const byAvgLen = [...books]
        .filter((b) => b.avgCharLength > 0)
        .sort((a, b) => b.avgCharLength - a.avgCharLength);

      const basePayload: Omit<BooksDataStatsResponse, 'tookMs'> = {
        totalIndexedHadiths,
        totalSections,
        weightedAvgCharLength:
          grandMeasuredCount > 0 ? Math.round(grandTotalChars / grandMeasuredCount) : 0,
        weightedAvgWordCount:
          grandMeasuredCount > 0
            ? Math.round((grandTotalWords / grandMeasuredCount) * 10) / 10
            : 0,
        largestBookId: byCount[0]?.id ?? 'ahmad',
        longestAvgBookId: byAvgLen[0]?.id ?? 'bukhari',
        shortestAvgBookId: byAvgLen[byAvgLen.length - 1]?.id ?? 'ibnmajah',
        books,
      };

      cachedBooksDataStats = { signature, payload: basePayload };

      res.json({
        ...basePayload,
        tookMs: Date.now() - startedAt,
      } satisfies BooksDataStatsResponse);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Veri istatistikleri hesaplanırken bir hata oluştu.',
      });
    }
  });

  // 2. Spotlight & Daily Hadith
  app.get('/api/spotlight', (_req, res) => {
    const dayIndex = Math.floor(Date.now() / (1000 * 60 * 60 * 24)) % SPOTLIGHT_HADITHS.length;
    res.json({
      daily: SPOTLIGHT_HADITHS[dayIndex],
      featured: SPOTLIGHT_HADITHS,
    });
  });

  // 2b. Thematic taxonomy tree & live classified hadith counts
  app.get('/api/categories', async (_req, res) => {
    const catIdx = await getOrBuildCategoryIndex();
    const payload: CategoriesTreeResponse = {
      totalIndexedHadiths: catIdx.totalIndexedHadiths,
      totalClassifiedHadiths: catIdx.totalClassifiedHadiths,
      categories: catIdx.tree,
    };
    res.json(payload);
  });

  // 2c. List classified hadiths for a main category or sub-category
  app.get('/api/categories/:categoryId/hadiths', async (req, res) => {
    const startedAt = Date.now();
    const categoryId = String(req.params.categoryId ?? '').trim();
    const subId = String(req.query.sub ?? '').trim();
    const bookFilter = String(req.query.book ?? 'all').trim();
    const sort = String(req.query.sort ?? 'relevance'); // 'relevance' | 'number'
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const pageSize = Math.min(40, Math.max(5, Number(req.query.pageSize ?? 15) || 15));

    const mainDef = MAIN_CATEGORIES_BY_ID[categoryId];
    if (!mainDef) {
      res.status(404).json({ error: 'Kategori bulunamadı.' });
      return;
    }

    const subDef = subId ? SUBCATEGORIES_BY_ID[subId] : undefined;
    if (subId && (!subDef || subDef.parentId !== mainDef.id)) {
      res.status(404).json({ error: 'Alt kategori bulunamadı.' });
      return;
    }

    const catIdx = await getOrBuildCategoryIndex();
    const sourceList = subDef
      ? (catIdx.bySub.get(subDef.id) ?? [])
      : (catIdx.byMain.get(mainDef.id) ?? []);

    const bookCounts: Record<string, number> = {};
    for (const b of KUTUBI_TISA_BOOKS) {
      bookCounts[b.id] = 0;
    }
    for (const p of sourceList) {
      bookCounts[p.record.bookId] = (bookCounts[p.record.bookId] ?? 0) + 1;
    }

    const filtered =
      bookFilter && bookFilter !== 'all' && bookFilter in BOOKS_BY_ID
        ? sourceList.filter((p) => p.record.bookId === bookFilter)
        : sourceList;

    const ordered =
      sort === 'number'
        ? [...filtered].sort((a, b) => {
            if (a.record.bookId !== b.record.bookId) {
              return BOOKS_BY_ID[a.record.bookId].order - BOOKS_BY_ID[b.record.bookId].order;
            }
            return a.record.hadithNumber - b.record.hadithNumber;
          })
        : filtered;

    const total = ordered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;

    const results: ClassifiedHadithRecord[] = ordered.slice(start, start + pageSize).map((p) => ({
      ...p.record,
      classificationScore: p.score,
      matchedBy: p.matchedBy,
      matchedSubCategories: p.matchedSubCategories,
    }));

    const payload: CategoryHadithsResponse = {
      category: {
        id: mainDef.id,
        title: mainDef.title,
        arabicTitle: mainDef.arabicTitle,
        description: mainDef.description,
      },
      subCategory: subDef
        ? {
            id: subDef.id,
            title: subDef.title,
            arabicTitle: subDef.arabicTitle,
            description: subDef.description,
          }
        : undefined,
      total,
      page: safePage,
      pageSize,
      totalPages,
      tookMs: Date.now() - startedAt,
      bookCounts,
      results,
    };

    res.json(payload);
  });

  // 3. Full-corpus Kütüb-i Tis'a multi-filter & source-grouped search
  app.get('/api/search', async (req, res) => {
    const rawQ = String(req.query.q ?? req.query.keywords ?? '').trim();
    const rawNarrator = String(req.query.narrator ?? '').trim();
    const rawTopic = String(req.query.topic ?? '').trim();
    const booksParam = String(req.query.books ?? 'all').trim();
    const rawMode = String(req.query.mode ?? 'all');
    const mode: KutubiTisaSearchMode =
      rawMode === 'exact' || rawMode === 'number' ? rawMode : 'all';
    const sort: KutubiTisaSortMode =
      String(req.query.sort ?? 'relevance') === 'number' ? 'number' : 'relevance';
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const pageSize = Math.min(40, Math.max(5, Number(req.query.pageSize ?? 15) || 15));
    const perBookLimit = Math.min(20, Math.max(2, Number(req.query.perBookLimit ?? 5) || 5));

    const requestedBooks: BookId[] =
      booksParam === 'all' || !booksParam
        ? KUTUBI_TISA_BOOKS.map((b) => b.id)
        : (booksParam.split(',').filter((id) => id in BOOKS_BY_ID) as BookId[]);

    const activeBooks: BookId[] =
      requestedBooks.length > 0 ? requestedBooks : KUTUBI_TISA_BOOKS.map((b) => b.id);

    const parsedLookup = parseSmartReference(rawQ);
    const booksToLoad: BookId[] = parsedLookup?.bookId ? [parsedLookup.bookId] : activeBooks;

    // Load all targeted books in parallel
    const indices = await Promise.all(booksToLoad.map((id) => ensureBookLoaded(id)));

    // Only build narrator or category indices when those filters are actively used
    let narratorIndex = null;
    if (rawNarrator) {
      const allLoaded =
        booksToLoad.length === KUTUBI_TISA_BOOKS.length
          ? indices
          : await Promise.all(KUTUBI_TISA_BOOKS.map((b) => ensureBookLoaded(b.id)));
      const recordsByBook = new Map<BookId, HadithRecord[]>();
      allLoaded.forEach((bIdx) => {
        recordsByBook.set(
          bIdx.id,
          bIdx.items.map((it) => it.record),
        );
      });
      narratorIndex = buildOrGetNarratorIndex(recordsByBook);
    }

    const categoryIndex = rawTopic ? await getOrBuildCategoryIndex() : null;

    const loadedBooks = Array.from(bookIndices.entries())
      .filter(([, idx]) => idx.loaded)
      .map(([id]) => id);

    const payload: SearchResponse = searchKutubiTisaDatabase({
      keywords: rawQ,
      narrator: rawNarrator,
      topic: rawTopic,
      books: indices,
      loadedBooks,
      mode,
      sort,
      page,
      pageSize,
      perBookLimit,
      parsedLookup,
      muslimByAbdulbaqi,
      narratorIndex,
      categoryIndex,
    });

    res.json(payload);
  });

  // 4. Book sections (Kitâb / Bâb Fihristi)
  app.get('/api/books/:bookId/sections', async (req, res) => {
    const bookId = req.params.bookId as BookId;
    if (!(bookId in BOOKS_BY_ID)) {
      res.status(404).json({ error: 'Kitap bulunamadı.' });
      return;
    }
    const idx = await ensureBookLoaded(bookId);
    res.json({
      book: BOOKS_BY_ID[bookId],
      totalHadiths: idx.items.length,
      sections: idx.sections,
    });
  });

  // 5. Hadiths inside a specific section
  app.get('/api/books/:bookId/sections/:sectionNumber', async (req, res) => {
    const bookId = req.params.bookId as BookId;
    const sectionNumber = Number(req.params.sectionNumber);
    if (!(bookId in BOOKS_BY_ID) || Number.isNaN(sectionNumber)) {
      res.status(400).json({ error: 'Geçersiz kitap veya bölüm.' });
      return;
    }

    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const pageSize = Math.min(50, Math.max(5, Number(req.query.pageSize ?? 20) || 20));
    const idx = await ensureBookLoaded(bookId);

    const sectionItems = idx.items
      .filter((it) => (it.record.sectionNumber ?? 0) === sectionNumber)
      .map((it) => it.record);

    const total = sectionItems.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;

    const sectionInfo = idx.sections.find((s) => s.sectionNumber === sectionNumber);

    res.json({
      book: BOOKS_BY_ID[bookId],
      section: sectionInfo ?? {
        sectionNumber,
        nameEn: `Section ${sectionNumber}`,
        nameTr: `Bölüm ${sectionNumber}`,
        hadithCount: total,
        firstHadith: sectionItems[0]?.hadithNumber ?? 0,
        lastHadith: sectionItems[sectionItems.length - 1]?.hadithNumber ?? 0,
      },
      total,
      page: safePage,
      pageSize,
      totalPages,
      results: sectionItems.slice(start, start + pageSize),
    });
  });

  // 5b. Force-reload Sahîh-i Buhârî directly from Shamela.ws Book #1681
  app.post('/api/books/bukhari/reload-shamela', async (_req, res) => {
    const startedAt = Date.now();
    try {
      bookIndices.delete('bukhari');
      loadingPromises.delete('bukhari');
      for (const key of Array.from(arabicCache.keys())) {
        if (key.startsWith('bukhari:')) arabicCache.delete(key);
      }
      const idx = await loadBukhariFromShamela(true);
      res.json({
        ok: true,
        bookId: 'bukhari',
        source: `https://shamela.ws/book/${SHAMELA_BUKHARI_BOOK_ID}`,
        edition: 'Sahîh-i Buhârî — et-Tab‘atü’s-Sultâniyye / Bûlâk (Shamela.ws Kitap 1681)',
        indexedCount: idx.items.length,
        sectionCount: idx.sections.length,
        tookMs: Date.now() - startedAt,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Shamela.ws üzerinden Sahîh-i Buhârî yeniden yüklenemedi.',
      });
    }
  });

  // 5c. Force-reload Sahîh-i Müslim directly from Shamela.ws Book #1727
  app.post('/api/books/muslim/reload-shamela', async (_req, res) => {
    const startedAt = Date.now();
    try {
      bookIndices.delete('muslim');
      loadingPromises.delete('muslim');
      for (const key of Array.from(arabicCache.keys())) {
        if (key.startsWith('muslim:')) arabicCache.delete(key);
      }
      const idx = await loadMuslimFromShamela(true);
      res.json({
        ok: true,
        bookId: 'muslim',
        source: `https://shamela.ws/book/${SHAMELA_MUSLIM_BOOK_ID}`,
        edition: 'Sahîh-i Müslim — Tahkîk: Muhammed Fuâd Abdülbâkî (Shamela.ws Kitap 1727)',
        indexedCount: idx.items.length,
        sectionCount: idx.sections.length,
        tookMs: Date.now() - startedAt,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Shamela.ws üzerinden Sahîh-i Müslim yeniden yüklenemedi.',
      });
    }
  });

  // 6. Single hadith detail + vocalized Arabic matn + prev/next navigation
  app.get('/api/hadith/:bookId/:hadithNumber', async (req, res) => {
    const bookId = req.params.bookId as BookId;
    const hadithNumber = Number(req.params.hadithNumber);
    const byMode = String(req.query.by ?? '');
    const refreshLiveShamela = String(req.query.refresh ?? '') === 'shamela';

    if (!(bookId in BOOKS_BY_ID) || Number.isNaN(hadithNumber)) {
      res.status(400).json({ error: 'Geçersiz hadis referansı.' });
      return;
    }

    const idx = await ensureBookLoaded(bookId);
    const found =
      bookId === 'muslim' && byMode === 'abdulbaqi'
        ? muslimByAbdulbaqi.get(hadithNumber) ?? idx.byNumber.get(hadithNumber)
        : idx.byNumber.get(hadithNumber);

    if (!found) {
      res.status(404).json({
        error: `${BOOKS_BY_ID[bookId].title} içerisinde ${hadithNumber} numaralı hadis bulunamadı.`,
      });
      return;
    }

    let liveShamela: { textAr?: string; footnoteAr?: string } = {};
    if ((bookId === 'muslim' || bookId === 'bukhari') && refreshLiveShamela && found.record.sourceUrl) {
      const m = found.record.sourceUrl.match(/\/book\/(\d+)\/(\d+)$/);
      if (m) {
        liveShamela = await fetchShamelaLivePage(Number(m[1]), Number(m[2]));
      }
    }

    const arabic = found.record.textAr
      ? { textAr: found.record.textAr, grades: found.record.grades }
      : await fetchArabicText(bookId, found.record.hadithNumber);

    const position = idx.items.findIndex((it) => it.record.hadithNumber === found.record.hadithNumber);
    const prevNumber = position > 0 ? idx.items[position - 1].record.hadithNumber : null;
    const nextNumber =
      position >= 0 && position < idx.items.length - 1
        ? idx.items[position + 1].record.hadithNumber
        : null;

    const merged: HadithRecord = {
      ...found.record,
      textAr: liveShamela.textAr ?? found.record.textAr ?? arabic.textAr,
      footnoteAr: liveShamela.footnoteAr ?? found.record.footnoteAr,
      grades:
        found.record.grades && found.record.grades.length > 0
          ? found.record.grades
          : arabic.grades,
    };

    res.json({
      hadith: merged,
      book: BOOKS_BY_ID[bookId],
      prevNumber,
      nextNumber,
    });
  });

  // 6b. Cross-corpus variant & parallel hadith finder (Karşılaştırma Modu)
  const TR_VARIANT_STOPWORDS = new Set([
    'bir', 'bu', 'su', 've', 'ile', 'de', 'da', 'ki', 'icin', 'gibi', 'dedi', 'buyurdu', 'buyurmustur',
    'rivayet', 'rivayete', 'edildi', 'edildigine', 'edilmistir', 'gore', 'resulullah', 'rasulullah', 'sallallahu',
    'aleyhi', 'sellem', 'vesellem', 'peygamber', 'peygamberimiz', 'efendimiz', 'allah', 'allaha', 'allahin', 'rasulu',
    'resulu', 'nebi', 'radiyallahu', 'anh', 'anha', 'anhuma', 'anhum', 'soyle', 'boyle', 'ibn', 'ibnu',
    'ebu', 'hazreti', 'kimse', 'kisi', 'insan', 'insanlar', 'bana', 'sana', 'ona', 'onun', 'onlar',
    'olarak', 'olan', 'oldu', 'olur', 'olsun', 'etti', 'eder', 'sonra', 'once', 'uzere', 'uzerine',
    'kadar', 'hakkinda', 'bundan', 'baska', 'degil', 'fakat', 'eger', 'veya', 'daha', 'hic', 'butun',
    'ise', 'idi', 'ben', 'sen', 'biz', 'siz', 'bunun', 'bunu', 'buna', 'anlatiyor', 'nakledildi',
    'nakledilmistir', 'isittim', 'duydum', 'sordu', 'demistir', 'soyledi', 'soyledigi', 'soyledigini',
    'dedigini', 'sunlari', 'buyurdugu', 'buyururken', 'dinledim', 'anlatmistir', 'haber', 'tahdis',
    'geldi', 'gitti', 'verdi', 'aldi', 'gordu', 'yapti', 'zaman', 'ancak', 'cunku', 'hatta', 'simdi',
    'evet', 'hayir', 'size', 'sizin', 'bize', 'bizim', 'kendi', 'kendisi', 'kendisine', 'oldugu',
    'oldugunu', 'ettigi', 'etmis', 'etmistir', 'vardir', 'yoktur', 'biri', 'birisi', 'onlari', 'onlara',
    'omer', 'hureyre', 'aise', 'enes', 'cabir', 'abbas', 'mesud', 'malik', 'bekir', 'bekr', 'osman', 'ali',
    'abdullah', 'said', 'hattab', 'vakkas', 'alkame', 'leysi', 'affan', 'sehl', 'seybe', 'yahya', 'sufyan',
    'muhammed', 'ahmed', 'amr', 'musned', 'kitab', 'bab', 'hadis', 'turkce', 'arapca', 'asliyla', 'arsivlenmistir',
  ]);

  const AR_VARIANT_STOPWORDS = new Set([
    'حدثنا', 'اخبرنا', 'انبانا', 'ثنا', 'انا', 'عن', 'قال', 'قالت', 'سمعت', 'رسول', 'الله', 'صلي',
    'عليه', 'وسلم', 'النبي', 'رضي', 'عنه', 'عنها', 'عنهما', 'عنهم', 'ابن', 'ابي', 'ابو', 'بن', 'عبد',
    'الرحمن', 'محمد', 'احمد', 'عمر', 'علي', 'هريره', 'عائشه', 'انس', 'جابر', 'عباس', 'سعيد', 'مسعود',
    'مالك', 'كان', 'كانت', 'يكون', 'ان', 'من', 'في', 'الي', 'ما', 'لا', 'لم', 'لن', 'قد', 'ثم', 'او',
    'هو', 'هي', 'هم', 'هذا', 'هذه', 'ذلك', 'تلك', 'التي', 'الذي', 'الذين', 'اذا', 'حين', 'لما', 'يوم',
    'يا', 'ايها', 'انما', 'انه', 'انها', 'فقال', 'فقالت', 'يقول', 'تقول', 'قلت', 'قالوا', 'سئل', 'حتي',
    'فان', 'وان', 'ولم', 'فقد', 'وقد', 'عند', 'بعد', 'قبل', 'بين', 'غير', 'مثل', 'كل', 'بعض', 'احد',
    'شيء', 'رجل', 'الناس', 'بكر', 'عثمان', 'زيد', 'عمرو', 'يعني', 'حدثني', 'اخبرني', 'سمع', 'رايت',
    'ابيه', 'جده', 'موسي', 'سفيان', 'شعبه', 'وكيع', 'هشيم', 'الزهري', 'قتاده', 'نافع', 'عطاء', 'مجاهد',
  ]);

  function extractTurkishTerms(rawTr: string): {
    stems: Array<{ stem: string; display: string; weight: number }>;
    bigrams: string[];
    matnLength: number;
  } {
    const isStub = rawTr.includes('harekeli Arapça aslıyla arşivlenmiştir');
    if (isStub) return { stems: [], bigrams: [], matnLength: 0 };

    let norm = normalizeText(rawTr);

    // Strip leading Turkish isnâd / narrator chain to focus on the prophetic matn
    const trCues = [
      'soyledigini isittim',
      'soyle buyurdu',
      'soyle buyurmustur',
      'soyle dedi',
      'buyurdu ki',
      'sallallahu aleyhi ve sellem',
      'sallallahu aleyhi vesellem',
      's a v',
    ];
    let bestCut = -1;
    for (const cue of trCues) {
      const idx = norm.lastIndexOf(cue);
      if (idx !== -1) {
        const after = idx + cue.length;
        if (norm.length - after >= 28 && after > bestCut) {
          bestCut = after;
        }
      }
    }
    if (bestCut > 0) {
      norm = norm.slice(bestCut).trim();
    }

    const words = norm.split(' ').filter((w) => w.length >= 4 && !TR_VARIANT_STOPWORDS.has(w) && !/^\d+$/.test(w));

    const seenStems = new Set<string>();
    const stems: Array<{ stem: string; display: string; weight: number }> = [];
    const orderedStems: string[] = [];

    for (const w of words) {
      const stem = w.length >= 6 ? w.slice(0, 5) : w;
      orderedStems.push(stem);
      if (seenStems.has(stem)) continue;
      seenStems.add(stem);
      const weight = w.length >= 7 ? 3 : w.length >= 5 ? 2 : 1.5;
      stems.push({ stem, display: w, weight });
      if (stems.length >= 24) break;
    }

    const bigramSet = new Set<string>();
    for (let i = 0; i < orderedStems.length - 1 && bigramSet.size < 18; i += 1) {
      if (orderedStems[i] !== orderedStems[i + 1]) {
        bigramSet.add(`${orderedStems[i]} ${orderedStems[i + 1]}`);
      }
    }

    return { stems, bigrams: Array.from(bigramSet), matnLength: norm.length };
  }

  function extractArabicMatnTerms(rawAr?: string): {
    terms: Array<{ token: string; weight: number }>;
    bigrams: string[];
  } {
    if (!rawAr) return { terms: [], bigrams: [] };
    let norm = normalizeText(rawAr);

    // Focus on the actual prophetic matn after the isnâd salawat when substantial text follows
    const salawatMarker = 'صلي الله عليه وسلم';
    const lastMarkerIdx = norm.lastIndexOf(salawatMarker);
    if (lastMarkerIdx !== -1 && norm.length - (lastMarkerIdx + salawatMarker.length) >= 24) {
      norm = norm.slice(lastMarkerIdx + salawatMarker.length).trim();
    }

    const words = norm.split(' ').filter((w) => w.length >= 3 && /[\u0621-\u064A]/.test(w) && !AR_VARIANT_STOPWORDS.has(w));
    const seen = new Set<string>();
    const terms: Array<{ token: string; weight: number }> = [];
    const ordered: string[] = [];

    for (const w of words) {
      ordered.push(w);
      if (seen.has(w)) continue;
      seen.add(w);
      const weight = w.length >= 5 ? 3 : w.length >= 4 ? 2.2 : 1.5;
      terms.push({ token: w, weight });
      if (terms.length >= 24) break;
    }

    const bigramSet = new Set<string>();
    for (let i = 0; i < ordered.length - 1 && bigramSet.size < 18; i += 1) {
      if (ordered[i] !== ordered[i + 1]) {
        bigramSet.add(`${ordered[i]} ${ordered[i + 1]}`);
      }
    }

    return { terms, bigrams: Array.from(bigramSet) };
  }

  app.get('/api/hadith/:bookId/:hadithNumber/variants', async (req, res) => {
    const startedAt = Date.now();
    const bookId = req.params.bookId as BookId;
    const hadithNumber = Number(req.params.hadithNumber);
    const includeSameBook = String(req.query.includeSameBook ?? 'false') === 'true';

    if (!(bookId in BOOKS_BY_ID) || Number.isNaN(hadithNumber)) {
      res.status(400).json({ error: 'Geçersiz hadis referansı.' });
      return;
    }

    await Promise.all(API_BOOK_IDS.map((id) => ensureBookLoaded(id)));
    const sourceIdx = bookIndices.get(bookId);
    const sourceItem = sourceIdx?.byNumber.get(hadithNumber);

    if (!sourceItem) {
      res.status(404).json({
        error: `${BOOKS_BY_ID[bookId].title} içerisinde ${hadithNumber} numaralı hadis bulunamadı.`,
      });
      return;
    }

    // Ensure source hadith has vocalized Arabic matn for cross-lingual matching with Ahmed & Dârimî
    const fetchedAr = sourceItem.record.textAr
      ? { textAr: sourceItem.record.textAr, grades: sourceItem.record.grades }
      : await fetchArabicText(bookId, hadithNumber);

    const sourceHadith: HadithRecord = {
      ...sourceItem.record,
      textAr: sourceItem.record.textAr ?? fetchedAr.textAr,
      grades:
        sourceItem.record.grades && sourceItem.record.grades.length > 0
          ? sourceItem.record.grades
          : fetchedAr.grades,
    };

    const trExtract = extractTurkishTerms(sourceHadith.textTr);
    const arExtract = extractArabicMatnTerms(sourceHadith.textAr);

    const trMaxWeight = trExtract.stems.reduce((s, t) => s + t.weight, 0) || 1;
    const arMaxWeight = arExtract.terms.reduce((s, t) => s + t.weight, 0) || 1;

    // Identify source thematic sub-categories to boost same-topic variants
    const sourceHits = classifyHadithRecord(
      sourceHadith,
      bookId === 'ahmad' && sourceHadith.textAr ? normalizeText(sourceHadith.textAr) : sourceItem.normText,
      bookId === 'ahmad' ? '' : sourceItem.normSection,
    );
    const sourceSectionNorm = bookId === 'ahmad' ? '' : sourceItem.normSection;
    const sourcePrimarySub = sourceHits[0]?.subCategoryId;

    const perBookBest = new Map<BookId, HadithVariantMatch[]>();
    const bookCounts: Record<string, number> = {};
    for (const b of KUTUBI_TISA_BOOKS) {
      bookCounts[b.id] = 0;
    }

    for (const book of KUTUBI_TISA_BOOKS) {
      if (!includeSameBook && book.id === bookId) continue;
      const idx = bookIndices.get(book.id);
      if (!idx) continue;

      const candidates: HadithVariantMatch[] = [];

      for (const cand of idx.items) {
        if (cand.record.bookId === bookId && cand.record.hadithNumber === hadithNumber) continue;

        const isArabicStub = cand.record.textTr.includes('harekeli Arapça aslıyla arşivlenmiştir');
        const candNorm = cand.normText;
        const paddedCand = ` ${candNorm} `;

        let trMatchedWeight = 0;
        let trHitCount = 0;
        let trBigramHits = 0;
        const sharedTr: string[] = [];

        if (!isArabicStub && trExtract.stems.length > 0) {
          for (const st of trExtract.stems) {
            if (paddedCand.includes(` ${st.stem}`)) {
              trMatchedWeight += st.weight;
              trHitCount += 1;
              if (sharedTr.length < 6) sharedTr.push(st.display);
            }
          }
          if (trHitCount >= 2) {
            for (const bg of trExtract.bigrams) {
              const [a, b] = bg.split(' ');
              const idxA = paddedCand.indexOf(` ${a}`);
              if (idxA !== -1) {
                const window = paddedCand.slice(idxA, idxA + 45);
                if (window.includes(` ${b}`)) {
                  trBigramHits += 1;
                }
              }
            }
          }
        }

        let arMatchedWeight = 0;
        let arHitCount = 0;
        let arBigramHits = 0;
        const sharedAr: string[] = [];

        if (arExtract.terms.length > 0 && (book.id === 'ahmad' || book.id === 'darimi' || cand.record.textAr)) {
          const arHaystack =
            cand.record.textAr && !candNorm.includes(' ')
              ? ` ${normalizeText(cand.record.textAr)} `
              : paddedCand;

          for (const term of arExtract.terms) {
            if (arHaystack.includes(` ${term.token} `)) {
              arMatchedWeight += term.weight;
              arHitCount += 1;
              if (sharedAr.length < 6) sharedAr.push(term.token);
            }
          }
          if (arHitCount >= 2) {
            for (const bg of arExtract.bigrams) {
              if (arHaystack.includes(bg)) {
                arBigramHits += 1;
              }
            }
          }
        }

        // Minimum lexical evidence required so we never surface unrelated narrations
        const minTrRequired = trExtract.stems.length <= 4 ? 2 : 3;
        const minArRequired = arExtract.terms.length <= 4 ? 2 : 3;
        const passesTr = trHitCount >= minTrRequired;
        const passesAr = arHitCount >= minArRequired;

        if (!passesTr && !passesAr) continue;

        // Penalize long multi-paragraph narrations that only match scattered words without any phrase proximity
        const isScatteredLongTr =
          passesTr &&
          trBigramHits === 0 &&
          candNorm.length > Math.max(550, trExtract.matnLength * 3.5);
        const isScatteredLongAr =
          passesAr &&
          arBigramHits === 0 &&
          candNorm.length > 900;

        const trLengthFactor = isScatteredLongTr ? 0.52 : 1;
        const arLengthFactor = isScatteredLongAr ? 0.55 : 1;

        const trRatio = passesTr ? Math.min(1, trMatchedWeight / Math.min(trMaxWeight, 22)) : 0;
        const arRatio = passesAr ? Math.min(1, arMatchedWeight / Math.min(arMaxWeight, 22)) : 0;

        let sectionBonus = 0;
        if (sourceSectionNorm && cand.normSection && book.id !== 'ahmad') {
          if (cand.normSection === sourceSectionNorm) {
            sectionBonus = 10;
          } else if (sourcePrimarySub) {
            const sharedTopicWord = sourceSectionNorm
              .split(' ')
              .find((w) => w.length >= 5 && cand.normSection.includes(w));
            if (sharedTopicWord) sectionBonus = 6;
          }
        }

        const trScore = passesTr ? (trRatio * 68 + Math.min(28, trBigramHits * 9)) * trLengthFactor : 0;
        const arScore = passesAr ? (arRatio * 68 + Math.min(28, arBigramHits * 9)) * arLengthFactor : 0;
        const bestChannelScore = Math.max(trScore, arScore);
        const dualBonus = passesTr && passesAr ? 12 : 0;

        const rawScore = Math.round(bestChannelScore + dualBonus + sectionBonus);
        if (rawScore < 34) continue;

        const similarityPct = Math.min(99, Math.max(36, Math.round(rawScore * 0.95)));
        const hasPhraseProximity = trBigramHits >= 1 || arBigramHits >= 1;
        const isLafzi =
          (hasPhraseProximity && (similarityPct >= 58 || trBigramHits >= 2 || arBigramHits >= 2)) ||
          trHitCount >= 6 ||
          arHitCount >= 6;

        const matchType: VariantMatchType = isLafzi ? 'lafzi' : 'manevi';
        const matchedVia: 'tr' | 'ar' | 'both' =
          passesTr && passesAr ? 'both' : passesTr ? 'tr' : 'ar';

        candidates.push({
          hadith: cand.record,
          similarityScore: rawScore,
          similarityPct,
          matchType,
          sharedTerms: sharedTr.length > 0 ? sharedTr : sharedAr,
          matchedVia,
        });
      }

      if (candidates.length > 0) {
        candidates.sort((a, b) => {
          if (b.similarityScore !== a.similarityScore) return b.similarityScore - a.similarityScore;
          return a.hadith.hadithNumber - b.hadith.hadithNumber;
        });
        const topForBook = candidates.slice(0, 4);
        perBookBest.set(book.id, topForBook);
        bookCounts[book.id] = topForBook.length;
      }
    }

    const allVariants = Array.from(perBookBest.values())
      .flat()
      .sort((a, b) => {
        if (b.similarityScore !== a.similarityScore) return b.similarityScore - a.similarityScore;
        return BOOKS_BY_ID[a.hadith.bookId].order - BOOKS_BY_ID[b.hadith.bookId].order;
      })
      .slice(0, 28);

    const payload: HadithVariantsResponse = {
      sourceHadith,
      tookMs: Date.now() - startedAt,
      totalVariants: allVariants.length,
      bookCounts,
      variants: allVariants,
    };

    res.json(payload);
  });

  // 6c. Classical Hadith Commentary (Şerh) lookup from Shamela.ws
  app.get('/api/hadith/:bookId/:hadithNumber/sharh', async (req, res) => {
    const bookId = req.params.bookId as BookId;
    const hadithNumber = Number(req.params.hadithNumber);
    const rawSharhId = req.query.sharhBookId;
    const forceLiveShamela = String(req.query.refresh ?? '') === 'shamela';

    if (!(bookId in BOOKS_BY_ID) || !Number.isInteger(hadithNumber) || hadithNumber < 1) {
      res.status(400).json({ error: 'Geçersiz hadis referansı.' });
      return;
    }

    let requestedSharhBookId: number | undefined;
    if (rawSharhId !== undefined && String(rawSharhId).trim() !== '') {
      const parsed = Number(rawSharhId);
      if (!Number.isInteger(parsed) || !ALLOWED_SHARH_BOOK_IDS.has(parsed)) {
        res.status(400).json({ error: 'Geçersiz Shamela.ws şerh kitabı kimliği.' });
        return;
      }
      requestedSharhBookId = parsed;
    }

    try {
      const idx = await ensureBookLoaded(bookId);
      const found = idx.byNumber.get(hadithNumber);
      if (!found) {
        res.status(404).json({
          error: `${BOOKS_BY_ID[bookId].title} içerisinde ${hadithNumber} numaralı hadis bulunamadı.`,
        });
        return;
      }

      const arabic = found.record.textAr
        ? { textAr: found.record.textAr, grades: found.record.grades }
        : await fetchArabicText(bookId, found.record.hadithNumber);

      const mergedHadith: HadithRecord = {
        ...found.record,
        textAr: found.record.textAr ?? arabic.textAr,
      };

      const sharhResult = await findShamelaSharhForHadith({
        hadith: mergedHadith,
        requestedSharhBookId,
        forceLiveShamela,
      });

      res.json(sharhResult);
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : 'Shamela.ws üzerinden şerh bilgisi getirilirken bir hata oluştu.',
      });
    }
  });

  // 6c-2. Interactive D3 Isnad Network Graph (narrator chain + Kütüb-i Tis'a frequencies)
  app.get('/api/hadith/:bookId/:hadithNumber/isnad-network', async (req, res) => {
    const bookId = req.params.bookId as BookId;
    const hadithNumber = Number(req.params.hadithNumber);

    if (!(bookId in BOOKS_BY_ID) || !Number.isInteger(hadithNumber) || hadithNumber < 1) {
      res.status(400).json({ error: 'Geçersiz hadis referansı.' });
      return;
    }

    try {
      const [loadedBooks, targetArabic] = await Promise.all([
        Promise.all(KUTUBI_TISA_BOOKS.map((book) => ensureBookLoaded(book.id))),
        fetchArabicText(bookId, hadithNumber).catch(() => ({} as { textAr?: string; grades?: HadithGrade[] })),
      ]);

      const targetIdx = loadedBooks[KUTUBI_TISA_BOOKS.findIndex((b) => b.id === bookId)];
      const found = targetIdx?.byNumber.get(hadithNumber);
      if (!found) {
        res.status(404).json({
          error: `${BOOKS_BY_ID[bookId].title} içerisinde ${hadithNumber} numaralı hadis bulunamadı.`,
        });
        return;
      }

      const recordsByBook = new Map<BookId, HadithRecord[]>();
      loadedBooks.forEach((bookIdx, idx) => {
        const bId = KUTUBI_TISA_BOOKS[idx].id;
        recordsByBook.set(
          bId,
          bookIdx.items.map((it) => it.record),
        );
      });

      const mergedHadith: HadithRecord = {
        ...found.record,
        textAr: found.record.textAr ?? targetArabic.textAr,
      };

      const narratorIndex = buildOrGetNarratorIndex(recordsByBook);
      const network = buildHadithIsnadNetwork({
        hadith: mergedHadith,
        recordsByBook,
        narratorIndex,
      });

      res.json(network);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'İsnâd ağı oluşturulurken bir hata oluştu.',
      });
    }
  });

  // 6d. Direct Shamela.ws Sharh page reader (for multi-page continuation & live refresh)
  app.get('/api/sharh/:shamelaBookId/page/:pageId', async (req, res) => {
    const shamelaBookId = Number(req.params.shamelaBookId);
    const pageId = Number(req.params.pageId);
    const preferLive = String(req.query.live ?? '') === '1';

    if (!Number.isInteger(shamelaBookId) || !ALLOWED_SHARH_BOOK_IDS.has(shamelaBookId)) {
      res.status(400).json({ error: 'Desteklenmeyen Shamela.ws şerh kitabı.' });
      return;
    }
    if (!Number.isInteger(pageId) || pageId < 1 || pageId > 50000) {
      res.status(400).json({ error: 'Geçersiz Shamela.ws sayfa numarası.' });
      return;
    }

    try {
      const page = await fetchShamelaSharhPage(shamelaBookId, pageId, preferLive);
      if (!page) {
        res.status(404).json({ error: 'İstenen Shamela.ws şerh sayfası bulunamadı.' });
        return;
      }
      res.json({ page });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : 'Shamela.ws sayfası getirilirken bir hata oluştu.',
      });
    }
  });

  // 7. Râvî İstatistikleri (Narrator Statistics across the Nine Books)
  app.get('/api/narrators/stats', async (_req, res) => {
    try {
      const loadedBooks = await Promise.all(
        KUTUBI_TISA_BOOKS.map((book) => ensureBookLoaded(book.id)),
      );
      const recordsByBook = new Map<BookId, HadithRecord[]>();
      loadedBooks.forEach((bookIdx, idx) => {
        const bookId = KUTUBI_TISA_BOOKS[idx].id;
        recordsByBook.set(
          bookId,
          bookIdx.items.map((it) => it.record),
        );
      });

      const narratorIndex = buildOrGetNarratorIndex(recordsByBook);
      res.json(narratorIndex.stats);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Râvî istatistikleri hesaplanırken bir hata oluştu.',
      });
    }
  });

  // 7b. Paginated hadiths narrated by a specific companion (filterable by book)
  app.get('/api/narrators/:narratorId/hadiths', async (req, res) => {
    const narratorId = String(req.params.narratorId ?? '').trim();
    const rawBook = String(req.query.book ?? 'all').trim();
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const pageSize = Math.min(30, Math.max(5, Number(req.query.pageSize ?? 12) || 12));

    if (!NARRATORS_BY_ID.has(narratorId)) {
      res.status(404).json({ error: 'Seçilen râvî kaydı bulunamadı.' });
      return;
    }

    if (rawBook !== 'all' && !(rawBook in BOOKS_BY_ID)) {
      res.status(400).json({ error: 'Geçersiz kitap filtresi.' });
      return;
    }

    try {
      const loadedBooks = await Promise.all(
        KUTUBI_TISA_BOOKS.map((book) => ensureBookLoaded(book.id)),
      );
      const recordsByBook = new Map<BookId, HadithRecord[]>();
      loadedBooks.forEach((bookIdx, idx) => {
        const bookId = KUTUBI_TISA_BOOKS[idx].id;
        recordsByBook.set(
          bookId,
          bookIdx.items.map((it) => it.record),
        );
      });

      const narratorIndex = buildOrGetNarratorIndex(recordsByBook);
      const payload = queryNarratorHadiths({
        index: narratorIndex,
        narratorId,
        bookFilter: rawBook as BookId | 'all',
        page,
        pageSize,
      });

      if (!payload) {
        res.status(404).json({ error: 'Bu râvî için hadis kaydı bulunamadı.' });
        return;
      }

      res.json(payload);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Râvînin rivayetleri getirilirken bir hata oluştu.',
      });
    }
  });

  // 8. Interactive Hadith Quiz Mode question generator (Source Book or Companion Narrator)
  app.get('/api/quiz/question', async (req, res) => {
    const rawMode = String(req.query.mode ?? 'mixed').trim();
    const allowedModes = new Set<QuizModeFilter>(['mixed', 'book', 'narrator']);
    if (!allowedModes.has(rawMode as QuizModeFilter)) {
      res.status(400).json({ error: 'Geçersiz quiz modu seçimi.' });
      return;
    }

    const rawExclude = String(req.query.exclude ?? '').trim();
    const excludeIds = rawExclude
      ? rawExclude
          .split(',')
          .map((s) => s.trim())
          .filter((s) => /^[a-z]+:\d+$/.test(s))
          .slice(0, 100)
      : [];

    try {
      const loadedBooks = await Promise.all(
        KUTUBI_TISA_BOOKS.map((book) => ensureBookLoaded(book.id)),
      );
      const recordsByBook = new Map<BookId, HadithRecord[]>();
      loadedBooks.forEach((bookIdx, idx) => {
        const bookId = KUTUBI_TISA_BOOKS[idx].id;
        recordsByBook.set(
          bookId,
          bookIdx.items.map((it) => it.record),
        );
      });

      const narratorIndex = buildOrGetNarratorIndex(recordsByBook);
      const question = generateQuizQuestion({
        recordsByBook,
        narratorIndex,
        mode: rawMode as QuizModeFilter,
        excludeIds,
      });

      if (!question) {
        res.status(503).json({
          error: 'Şu anda uygun quiz sorusu oluşturulamadı. Lütfen tekrar deneyin.',
        });
        return;
      }

      res.json(question);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Quiz sorusu oluşturulurken bir hata oluştu.',
      });
    }
  });

  // 9. Multi-Hadith Visual Comparison Map (Text Similarity + Topic Matching)
  app.get('/api/compare/map', async (req, res) => {
    const rawIds = String(req.query.ids ?? '').trim();
    if (!rawIds) {
      res.status(400).json({
        error: 'Karşılaştırma haritası için en az iki hadis seçilmelidir.',
      });
      return;
    }

    const parsedRefs: Array<{ id: string; bookId: BookId; hadithNumber: number }> = [];
    const seen = new Set<string>();

    for (const token of rawIds.split(',')) {
      const cleaned = token.trim();
      const match = cleaned.match(/^([a-z]+):(\d+)$/);
      if (!match) continue;
      const bookId = match[1] as BookId;
      const hadithNumber = Number(match[2]);
      if (!(bookId in BOOKS_BY_ID) || !Number.isInteger(hadithNumber) || hadithNumber < 1) {
        continue;
      }
      const canonicalId = `${bookId}:${hadithNumber}`;
      if (seen.has(canonicalId)) continue;
      seen.add(canonicalId);
      parsedRefs.push({ id: canonicalId, bookId, hadithNumber });
      if (parsedRefs.length >= 6) break;
    }

    if (parsedRefs.length < 2) {
      res.status(400).json({
        error: 'Karşılaştırma haritası için en az 2, en fazla 6 geçerli hadis gereklidir.',
      });
      return;
    }

    try {
      const uniqueBooks = Array.from(new Set(parsedRefs.map((ref) => ref.bookId)));
      await Promise.all(uniqueBooks.map((bookId) => ensureBookLoaded(bookId)));

      const resolvedRecords = await Promise.all(
        parsedRefs.map(async (ref) => {
          const idx = bookIndices.get(ref.bookId);
          const item = idx?.byNumber.get(ref.hadithNumber);
          if (!item) return null;

          const base = item.record;
          if (base.textAr && base.textAr.trim().length > 0) {
            return base;
          }

          const fetchedAr = await fetchArabicText(ref.bookId, ref.hadithNumber);
          return {
            ...base,
            textAr: fetchedAr?.textAr ?? base.textAr,
            grades: fetchedAr?.grades?.length ? fetchedAr.grades : base.grades,
          } as HadithRecord;
        }),
      );

      const validRecords = resolvedRecords.filter((r): r is HadithRecord => r !== null);
      if (validRecords.length < 2) {
        res.status(404).json({
          error: 'Seçilen hadislerin en az ikisi kaynak veritabanında bulunamadı.',
        });
        return;
      }

      const payload = buildComparisonMap(validRecords);
      res.json(payload);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Karşılaştırma haritası oluşturulurken bir hata oluştu.',
      });
    }
  });

  const httpServer = http.createServer(app);

  // Frontend serving (Vite dev middleware in dev, dist in prod)
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
      },
      appType: 'spa',
    });

    // Guard Vite client HMR WebSocket connection in proxied HTTPS preview environments
    // so closed WebSockets never surface as unhandled runtime errors while CSS/module helpers keep working.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) {
          next();
          return;
        }
        const safeCode = result.code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* WebSocket HMR connection guarded in proxied preview */',
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.send(safeCode);
      } catch {
        next();
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT ?? 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Kütüb-i Tis'a server running at http://0.0.0.0:${port}`);
    startBackgroundWarmup();
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
