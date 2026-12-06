import {
  AHMAD_CHAPTERS,
  BOOKS_BY_ID,
  BUKHARI_SHAMELA_CHAPTERS,
  DARIMI_CHAPTERS,
  KUTUBI_TISA_BOOKS,
  MUSLIM_SHAMELA_CHAPTERS,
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

const AHMED_BASET_FILE: Record<BookId, string> = {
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

function getDefaultSections(bookId: BookId): BookSectionInfo[] {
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
  const secMap = new Map<number, BookSectionInfo>();

  for (const s of getDefaultSections(bookId)) {
    secMap.set(s.sectionNumber, { ...s });
  }

  for (const rec of curated) {
    const secNum = rec.sectionNumber ?? 1;
    const record: HadithRecord = { ...rec, sectionNumber: secNum };
    const entry: IndexedItem = {
      record,
      normText: normalizeText(`${record.textTr} ${record.textAr ?? ''} ${record.sectionNameTr ?? ''}`),
      normSection: normalizeText(record.sectionNameTr ?? ''),
    };
    items.push(entry);
    byNumber.set(record.hadithNumber, entry);

    const ex = secMap.get(secNum);
    if (!ex) {
      secMap.set(secNum, {
        sectionNumber: secNum,
        nameEn: record.sectionName ?? 'Seçkin Bablar',
        nameTr: record.sectionNameTr ?? 'Seçkin Bablar',
        hadithCount: 1,
        firstHadith: record.hadithNumber,
        lastHadith: record.hadithNumber,
      });
    } else {
      ex.hadithCount += 1;
    }
  }

  return {
    id: bookId,
    loaded: false,
    items,
    byNumber,
    sections: Array.from(secMap.values()).sort((a, b) => a.sectionNumber - b.sectionNumber),
  };
}

async function fetchJsonFallback(origFetch: typeof window.fetch, urls: string[]): Promise<any> {
  let lastErr: unknown;
  for (const url of urls) {
    try {
      const res = await origFetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr ?? new Error('Veri indirilemedi');
}

async function loadFromAhmedBaset(
  origFetch: typeof window.fetch,
  bookId: BookId,
): Promise<ClientBookIndex> {
  const meta = BOOKS_BY_ID[bookId];
  const file = AHMED_BASET_FILE[bookId];
  const data = await fetchJsonFallback(origFetch, [
    `https://cdn.jsdelivr.net/gh/AhmedBaset/hadith-json@main/db/by_book/the_9_books/${file}`,
    `https://raw.githubusercontent.com/AhmedBaset/hadith-json/main/db/by_book/the_9_books/${file}`,
  ]);

  const curated = CURATED_HADITHS.filter((h) => h.bookId === bookId);
  const curatedMap = new Map<number, HadithRecord>(curated.map((c) => [c.hadithNumber, c]));
  const chMap = new Map<number, { tr: string; ar: string }>();

  for (const ch of data.chapters ?? []) {
    const id = Number(ch.id);
    if (!Number.isFinite(id)) continue;
    const tr =
      bookId === 'darimi' && DARIMI_CHAPTERS[id]
        ? DARIMI_CHAPTERS[id].tr
        : translateSectionName(ch.english || ch.arabic || `Bölüm ${id}`);
    chMap.set(id, { tr, ar: ch.arabic || ch.english || `كتاب ${id}` });
  }

  const items: IndexedItem[] = [];
  const byNumber = new Map<number, IndexedItem>();
  const secCounts = new Map<number, number>();
  const secBounds = new Map<number, { first: number; last: number }>();

  for (const h of data.hadiths ?? []) {
    const num = Number(h.idInBook ?? h.id);
    if (!Number.isFinite(num) || num <= 0 || byNumber.has(num)) continue;
    const secNum = typeof h.chapterId === 'number' ? h.chapterId : 1;
    const info = chMap.get(secNum) ?? { tr: `Bölüm ${secNum}`, ar: `كتاب ${secNum}` };
    const cur = curatedMap.get(num);
    const ar = (h.arabic ?? cur?.textAr ?? '').trim();
    const en = (h.english?.text ?? '').trim();
    const nar = (h.english?.narrator ?? cur?.narrator ?? '').trim();
    const textTr = cur?.textTr ?? (en ? `${nar ? nar + ' ' : ''}${en}` : `${info.tr} — Arapça metin.`);

    const record: HadithRecord = {
      id: `${bookId}:${num}`,
      bookId,
      bookTitle: meta.title,
      citationPrefix: meta.citationPrefix,
      hadithNumber: num,
      arabicNumber: num,
      sectionNumber: secNum,
      sectionName: info.ar,
      sectionNameTr: info.tr,
      narrator: nar || undefined,
      textTr,
      textAr: ar || undefined,
      grades: cur?.grades,
    };

    const entry: IndexedItem = {
      record,
      normText: normalizeText(`${textTr} ${ar} ${nar} ${info.tr}`),
      normSection: normalizeText(info.tr),
    };
    items.push(entry);
    byNumber.set(num, entry);
    secCounts.set(secNum, (secCounts.get(secNum) ?? 0) + 1);
    const b = secBounds.get(secNum);
    secBounds.set(
      secNum,
      b ? { first: Math.min(b.first, num), last: Math.max(b.last, num) } : { first: num, last: num },
    );
  }

  const sections: BookSectionInfo[] = Array.from(chMap.entries())
    .map(([num, info]) => {
      const b = secBounds.get(num);
      return {
        sectionNumber: num,
        nameEn: info.ar,
        nameTr: info.tr,
        hadithCount: secCounts.get(num) ?? 0,
        firstHadith: b?.first ?? 0,
        lastHadith: b?.last ?? 0,
      };
    })
    .filter((s) => s.hadithCount > 0 || s.nameTr)
    .sort((a, b) => a.sectionNumber - b.sectionNumber);

  const idx: ClientBookIndex = {
    id: bookId,
    loaded: true,
    items,
    byNumber,
    sections: sections.length > 0 ? sections : getDefaultSections(bookId),
  };
  bookIndices.set(bookId, idx);
  return idx;
}

async function ensureBookLoaded(
  origFetch: typeof window.fetch,
  bookId: BookId,
): Promise<ClientBookIndex> {
  const existing = bookIndices.get(bookId);
  if (existing && existing.loaded) return existing;

  const inflight = loadingPromises.get(bookId);
  if (inflight) return inflight;

  const task = (async (): Promise<ClientBookIndex> => {
    const meta = BOOKS_BY_ID[bookId];
    const slug = meta?.apiSlug || bookId;

    if (bookId !== 'darimi' && bookId !== 'ahmad') {
      try {
        const data = await fetchJsonFallback(origFetch, [
          `https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/tur-${slug}.min.json`,
          `https://raw.githubusercontent.com/fawazahmed0/hadith-api/1/editions/tur-${slug}.min.json`,
        ]);

        const rawSec: Record<string, string> = data.metadata?.sections ?? {};
        const secDet: Record<string, any> = data.metadata?.section_detail ?? {};
        const items: IndexedItem[] = [];
        const byNumber = new Map<number, IndexedItem>();
        const secCounts = new Map<number, number>();
        const secBounds = new Map<number, { first: number; last: number }>();

        for (const h of data.hadiths ?? []) {
          const cleanText = (h.text ?? '').trim();
          if (!cleanText) continue;
          const secNum = h.reference?.book ?? 1;
          const secEn = rawSec[String(secNum)] ?? '';
          const secTr = translateSectionName(secEn);
          const grades: HadithGrade[] = (h.grades ?? [])
            .filter((g: any) => g.grade)
            .map((g: any) => ({ name: g.name ?? 'Tahric', grade: g.grade ?? '' }));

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

          const indexed: IndexedItem = {
            record,
            normText: normalizeText(`${cleanText} ${secTr}`),
            normSection: normalizeText(secTr),
          };
          items.push(indexed);
          if (!byNumber.has(h.hadithnumber)) byNumber.set(h.hadithnumber, indexed);
          secCounts.set(secNum, (secCounts.get(secNum) ?? 0) + 1);
          const b = secBounds.get(secNum);
          secBounds.set(
            secNum,
            b
              ? { first: Math.min(b.first, h.hadithnumber), last: Math.max(b.last, h.hadithnumber) }
              : { first: h.hadithnumber, last: h.hadithnumber },
          );
        }

        if (items.length > 0) {
          let sections: BookSectionInfo[] = Object.entries(rawSec)
            .map(([k, en]) => {
              const num = Number(k);
              if (Number.isNaN(num)) return null;
              const count = secCounts.get(num) ?? 0;
              if (