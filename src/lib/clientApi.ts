import {
  AHMAD_CHAPTERS,
  AHMAD_CHAPTERS_BY_ID,
  BOOKS_BY_ID,
  BUKHARI_SHAMELA_CHAPTERS,
  DARIMI_CHAPTERS,
  KUTUBI_TISA_BOOKS,
  MUSLIM_SHAMELA_CHAPTERS,
  getAhmadChapterForHadith,
  translateSectionName,
} from '../data/booksMeta.ts';
import { CURATED_HADITHS, SPOTLIGHT_HADITHS } from '../data/curatedHadiths.ts';
import {
  HADITH_TAXONOMY,
  MAIN_CATEGORIES_BY_ID,
  SUBCATEGORIES_BY_ID,
  classifyHadithRecord,
} from '../data/hadithTaxonomy.ts';
import type {
  BookId,
  BookSectionInfo,
  BookStats,
  HadithGrade,
  HadithRecord,
} from '../types/hadith.ts';

interface IndexedItem {
  record: HadithRecord;
  normText: string;
  normSection: string;
}

interface ClientBookIndex {
  id: BookId;
  loaded: boolean;
  items: IndexedItem[];
  byNumber: Map<number, IndexedItem>;
  sections: BookSectionInfo[];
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

const bookIndices = new Map<BookId, ClientBookIndex>();
const loadingPromises = new Map<BookId, Promise<ClientBookIndex>>();
const arabicCache = new Map<string, { textAr?: string; grades?: HadithGrade[] }>();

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

function getDefaultSectionsForBook(bookId: BookId): BookSectionInfo[] {
  if (bookId === 'bukhari') {
    return BUKHARI_SHAMELA_CHAPTERS.map((c) => ({
      sectionNumber: c.id,
      nameEn: c.ar,
      nameTr: c.tr,
      hadithCount: 0,
      firstHadith: 1,
      lastHadith: 7563,
    }));
  }
  if (bookId === 'muslim') {
    return MUSLIM_SHAMELA_CHAPTERS.map((c) => ({
      sectionNumber: c.id,
      nameEn: c.ar,
      nameTr: c.tr,
      hadithCount: 0,
      firstHadith: 1,
      lastHadith: 7385,
    }));
  }
  if (bookId === 'darimi') {
    return Object.entries(DARIMI_CHAPTERS).map(([k, info]) => ({
      sectionNumber: Number(k),
      nameEn: info.ar,
      nameTr: info.tr,
      hadithCount: 0,
      firstHadith: 1,
      lastHadith: 3406,
    }));
  }
  if (bookId === 'ahmad') {
    return AHMAD_CHAPTERS.map((c) => ({
      sectionNumber: c.id,
      nameEn: c.ar,
      nameTr: c.tr,
      hadithCount: c.lastHadith - c.firstHadith + 1,
      firstHadith: c.firstHadith,
      lastHadith: c.lastHadith,
    }));
  }
  return [];
}

function buildCuratedIndex(bookId: BookId): ClientBookIndex {
  const curated = CURATED_HADITHS.filter((h) => h.bookId === bookId);
  const items: IndexedItem[] = [];
  const byNumber = new Map<number, IndexedItem>();
  const sectionMap = new Map<number, BookSectionInfo>();

  for (const defSec of getDefaultSectionsForBook(bookId)) {
    sectionMap.set(defSec.sectionNumber, { ...defSec });
  }

  for (const record of curated) {
    const secNum = record.sectionNumber ?? 1;
    const normalizedRecord: HadithRecord = { ...record, sectionNumber: secNum };
    const entry: IndexedItem = {
      record: normalizedRecord,
      normText: normalizeText(
        `${record.textTr} ${record.textAr ?? ''} ${record.narrator ?? ''} ${record.sectionNameTr ?? ''}`,
      ),
      normSection: normalizeText(record.sectionNameTr ?? record.sectionName ?? ''),
    };
    items.push(entry);
    byNumber.set(record.hadithNumber, entry);

    const existing = sectionMap.get(secNum);
    if (!existing) {
      sectionMap.set(secNum, {
        sectionNumber: secNum,
        nameEn: record.sectionName ?? 'Seçkin Bablar',
        nameTr: record.sectionNameTr ?? 'Seçkin Bablar',
        hadithCount: 1,
        firstHadith: record.hadithNumber,
        lastHadith: record.hadithNumber,
      });
    } else {
      existing.hadithCount += 1;
      existing.firstHadith = Math.min(existing.firstHadith || record.hadithNumber, record.hadithNumber);
      existing.lastHadith = Math.max(existing.lastHadith || record.hadithNumber, record.hadithNumber);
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

async function fetchJsonFallback(originalFetch: typeof window.fetch, urls: string[]): Promise<any> {
  let lastErr: unknown;
  for (const url of urls) {
    try {
      const res = await originalFetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr ?? new Error('Veri indirilemedi');
}

const AHMED_BASET_BOOK_FILE: Record<BookId, string> = {
  bukhari: 'bukhari.json',
  muslim: 'muslim.json',
  abudawud: 'abudawud.json',
  tirmidhi: 'tirmidhi.json',
  nasai: 'nasai.json',
  ibnmajah: 'ibnmajah.json',
  malik: 'malik.json',
  ahmad: 'ahmed.json',
  darimi: 'darimi.json',
};

async function loadFromAhmedBasetJson(
  originalFetch: typeof window.fetch,
  bookId: BookId,
): Promise<ClientBookIndex> {
  const meta = BOOKS_BY_ID[bookId];
  const fileName = AHMED_BASET_BOOK_FILE[bookId];
  const data = await fetchJsonFallback(originalFetch, [
    `https://cdn.jsdelivr.net/gh/AhmedBaset/hadith-json@main/db/by_book/the_9_books/${fileName}`,
    `https://raw.githubusercontent.com/AhmedBaset/hadith-json/main/db/by_book/the_9_books/${fileName}`,
  ]);

  const curated = CURATED_HADITHS.filter((h) => h.bookId === bookId);
  const curatedByNum = new Map<number, HadithRecord>(curated.map((c) => [c.hadithNumber, c]));

  const chapterTitleMap = new Map<number, { tr: string; ar: string }>();
  for (const ch of data.chapters ?? []) {
    const id = Number(ch.id);
    if (!Number.isFinite(id)) continue;
    const tr =
      bookId === 'darimi' && DARIMI_CHAPTERS[id]
        ? DARIMI_CHAPTERS[id].tr
        : translateSectionName(ch.english || ch.arabic || `Bölüm ${id}`);
    chapterTitleMap.set(id,