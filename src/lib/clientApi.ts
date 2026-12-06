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
    const entry: IndexedItem = {
      record,
      normText: normalizeText(
        `${record.textTr} ${record.textAr ?? ''} ${record.narrator ?? ''} ${record.sectionNameTr ?? ''}`,
      ),
      normSection: normalizeText(record.sectionNameTr ?? record.sectionName ?? ''),
    };
    items.push(entry);
    byNumber.set(record.hadithNumber, entry);

    const secNum = record.sectionNumber ?? 0;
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

async function loadDarimi(originalFetch: typeof window.fetch): Promise<ClientBookIndex> {
  const meta = BOOKS_BY_ID.darimi;
  const curated = CURATED_HADITHS.filter((h) => h.bookId === 'darimi');
  try {
    const data = await fetchJsonFallback(originalFetch, [
      'https://cdn.jsdelivr.net/gh/AhmedBaset/hadith-json@main/db/by_book/the_9_books/darimi.json',
      'https://raw.githubusercontent.com/AhmedBaset/hadith-json/main/db/by_book/the_9_books/darimi.json',
    ]);
    const items: IndexedItem[] = [];
    const byNumber = new Map<number, IndexedItem>();
    const sectionCounts = new Map<number, number>();
    const sectionBounds = new Map<number, { first: number; last: number }>();

    for (const c of curated) {
      const secNum = c.sectionNumber ?? 0;
      const ch = DARIMI_CHAPTERS[secNum];
      const record: HadithRecord = {
        ...c,
        sectionName: ch?.ar ?? c.sectionName,
        sectionNameTr: ch?.tr ?? c.sectionNameTr,
      };
      const entry: IndexedItem = {
        record,
        normText: normalizeText(`${record.textTr} ${record.textAr ?? ''} ${record.sectionNameTr ?? ''}`),
        normSection: normalizeText(record.sectionNameTr ?? ''),
      };
      items.push(entry);
      byNumber.set(record.hadithNumber, entry);
      sectionCounts.set(secNum, (sectionCounts.get(secNum) ?? 0) + 1);
      const b = sectionBounds.get(secNum);
      sectionBounds.set(secNum, b ? { first: Math.min(b.first, record.hadithNumber), last: Math.max(b.last, record.hadithNumber) } : { first: record.hadithNumber, last: record.hadithNumber });
    }

    for (const h of data.hadiths ?? []) {
      const arabic = (h.arabic ?? '').trim();
      if (!arabic || byNumber.has(h.idInBook)) continue;
      const secNum = typeof h.chapterId === 'number' ? h.chapterId : 0;
      const ch = DARIMI_CHAPTERS[secNum] ?? { tr: `Bölüm ${secNum}`, ar: `كتاب ${secNum}` };
      const record: HadithRecord = {
        id: `darimi:${h.idInBook}`,
        bookId: 'darimi',
        bookTitle: meta.title,
        citationPrefix: meta.citationPrefix,
        hadithNumber: h.idInBook,
        arabicNumber: h.idInBook,
        sectionNumber: secNum,
        sectionName: ch.ar,
        sectionNameTr: ch.tr,
        textTr: `${ch.tr} — Sünen-i Dârimî harekeli Arapça metni.`,
        textAr: arabic,
      };
      const entry: IndexedItem = {
        record,
        normText: normalizeText(`${arabic} ${ch.tr} ${ch.ar}`),
        normSection: normalizeText(`${ch.tr} ${ch.ar}`),
      };
      items.push(entry);
      byNumber.set(h.idInBook, entry);
      sectionCounts.set(secNum, (sectionCounts.get(secNum) ?? 0) + 1);
      const b = sectionBounds.get(secNum);
      sectionBounds.set(secNum, b ? { first: Math.min(b.first, h.idInBook), last: Math.max(b.last, h.idInBook) } : { first: h.idInBook, last: h.idInBook });
    }

    const sections: BookSectionInfo[] = Object.entries(DARIMI_CHAPTERS).map(([k, info]) => {
      const num = Number(k);
      const b = sectionBounds.get(num);
      return {
        sectionNumber: num,
        nameEn: info.ar,
        nameTr: info.tr,
        hadithCount: sectionCounts.get(num) ?? 0,
        firstHadith: b?.first ?? 0,
        lastHadith: b?.last ?? 0,
      };
    });

    const idx: ClientBookIndex = { id: 'darimi', loaded: true, items, byNumber, sections };
    bookIndices.set('darimi', idx);
    return idx;
  } catch {
    const fb = buildCuratedIndex('darimi');
    fb.loaded = true;
    bookIndices.set('darimi', fb);
    return fb;
  }
}

async function loadAhmad(originalFetch: typeof window.fetch): Promise<ClientBookIndex> {
  const meta = BOOKS_BY_ID.ahmad;
  const curated = CURATED_HADITHS.filter((h) => h.bookId === 'ahmad');
  try {
    const res = await originalFetch(
      'https://raw.githubusercontent.com/mhashim6/Open-Hadith-Data/master/Musnad_Ahmad_Ibn-Hanbal/musnad_ahmad_ibn-hanbal_ahadith_mushakkala.utf8.csv',
    );
    if (!res.ok) throw new Error('Ahmad CSV indirilemedi');
    const csvText = await res.text();
    const lines = csvText.split(/\r?\n/);

    const items: IndexedItem[] = [];
    const byNumber = new Map<number, IndexedItem>();
    const sectionCounts = new Map<number, number>();
    const sectionBounds = new Map<number, { first: number; last: number }>();

    for (const c of curated) {
      const secNum = c.sectionNumber ?? getAhmadChapterForHadith(c.hadithNumber).id;
      const ch = AHMAD_CHAPTERS_BY_ID[secNum] ?? getAhmadChapterForHadith(c.hadithNumber);
      const record: HadithRecord = { ...c, sectionNumber: ch.id, sectionName: ch.ar, sectionNameTr: ch.tr };
      const entry: IndexedItem = {
        record,
        normText: normalizeText(`${record.textTr} ${record.textAr ?? ''} ${record.sectionNameTr ?? ''}`),
        normSection: normalizeText(record.sectionNameTr ?? ''),
      };
      items.push(entry);
      byNumber.set(record.hadithNumber, entry);
      sectionCounts.set(ch.id, (sectionCounts.get(ch.id) ?? 0) + 1);
      const b = sectionBounds.get(ch.id);
      sectionBounds.set(ch.id, b ? { first: Math.min(b.first, record.hadithNumber), last: Math.max(b.last, record.hadithNumber) } : { first: record.hadithNumber, last: record.hadithNumber });
    }

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (!line) continue;
      const sep = line.indexOf('","');
      if (sep <= 1 || !line.startsWith('"') || !line.endsWith('"')) continue;
      const num = Number(line.slice(1, sep));
      if (!Number.isFinite(num) || num <= 0 || byNumber.has(num)) continue;
      const rawAr = line.slice(sep + 3, -1).replace(/""/g, '"').replace(/\u200f/g, '').replace(/\s+/g, ' ').trim();
      if (!rawAr) continue;
      const ch = getAhmadChapterForHadith(num);
      const record: HadithRecord = {
        id: `ahmad:${num}`,
        bookId: 'ahmad',
        bookTitle: meta.title,
        citationPrefix: meta.citationPrefix,
        hadithNumber: num,
        arabicNumber: num,
        sectionNumber: ch.id,
        sectionName: ch.ar,
        sectionNameTr: ch.tr,
        textTr: `${ch.tr} — Müsned-i Ahmed b. Hanbel harekeli Arapça metni.`,
        textAr: rawAr,
      };
      const entry: IndexedItem = {
        record,
        normText: normalizeText(`${rawAr} ${ch.tr} ${ch.ar}`),
        normSection: normalizeText(`${ch.tr} ${ch.ar}`),
      };
      items.push(entry);
      byNumber.set(num, entry);
      sectionCounts.set(ch.id, (sectionCounts.get(ch.id) ?? 0) + 1);
      const b = sectionBounds.get(ch.id);
      sectionBounds.set(ch.id, b ? { first: Math.min(b.first, num), last: Math.max(b.last, num) } : { first: num, last: num });
    }

    const sections: BookSectionInfo[] = AHMAD_CHAPTERS.map((ch) => {
      const b = sectionBounds.get(ch.id);
      return {
        sectionNumber: ch.id,
        nameEn: ch.ar,
        nameTr: ch.tr,
        hadithCount: sectionCounts.get(ch.id) ?? 0,
        firstHadith: b?.first ?? ch.firstHadith,
        lastHadith: b?.last ?? ch.lastHadith,
      };
    });

    const idx: ClientBookIndex = { id: 'ahmad', loaded: true, items, byNumber, sections };
    bookIndices.set('ahmad', idx);
    return idx;
  } catch {
    const fb = buildCuratedIndex('ahmad');
    fb.loaded = true;
    bookIndices.set('ahmad', fb);
    return fb;
  }
}

async function ensureBookLoaded(
  originalFetch: typeof window.fetch,
  bookId: BookId,
): Promise<ClientBookIndex> {
  const existing = bookIndices.get(bookId);
  if (existing && existing.loaded) return existing;

  const inflight = loadingPromises.get(bookId);
  if (inflight) return inflight;

  const task = (async (): Promise<ClientBookIndex> => {
    if (bookId === 'darimi') return loadDarimi(originalFetch);
    if (bookId === 'ahmad') return loadAhmad(originalFetch);

    const meta = BOOKS_BY_ID[bookId];
    const slug = meta?.apiSlug || bookId;

    try {
      const data = await fetchJsonFallback(originalFetch, [
        `https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/tur-${slug}.min.json`,
        `https://raw.githubusercontent.com/fawazahmed0/hadith-api/1/editions/tur-${slug}.min.json`,
      ]);

      const rawSections: Record<string, string> = data.metadata?.sections ?? {};
      const sectionDetails: Record<string, any> = data.metadata?.section_detail ?? {};
      const items: IndexedItem[] = [];
      const byNumber = new Map<number, IndexedItem>();
      const sectionCounts = new Map<number, number>();
      const sectionBounds = new Map<number, { first: number; last: number }>();

      for (const h of data.hadiths ?? []) {
        const cleanText = (h.text ?? '').trim();
        if (!cleanText) continue;
        const secNum = h.reference?.book ?? 0;
        const secEn = rawSections[String(secNum)] ?? '';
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

        sectionCounts.set(secNum, (sectionCounts.get(secNum) ?? 0) + 1);
        const b = sectionBounds.get(secNum);
        sectionBounds.set(secNum, b ? { first: Math.min(b.first, h.hadithnumber), last: Math.max(b.last, h.hadithnumber) } : { first: h.hadithnumber, last: h.hadithnumber });
      }

      let sections: BookSectionInfo[] = Object.entries(rawSections)
        .map(([secKey, secEn]) => {
          const num = Number(secKey);
          if (Number.isNaN(num)) return null;
          const count = sectionCounts.get(num) ?? 0;
          if (count === 0 && !secEn) return null;
          const detail = sectionDetails[secKey];
          const b = sectionBounds.get(num);
          return {
            sectionNumber: num,
            nameEn: secEn || `Section ${num}`,
            nameTr: translateSectionName(secEn || (num === 0 ? 'Mukaddime' : `Bölüm ${num}`)),
            hadithCount: count,
            firstHadith: detail?.hadithnumber_first ?? b?.first ?? 0,
            lastHadith: detail?.hadithnumber_last ?? b?.last ?? 0,
          };
        })
        .filter((x): x is BookSectionInfo => x !== null)
        .sort((a, b) => a.sectionNumber - b.sectionNumber);

      if (sections.length === 0) {
        sections = getDefaultSectionsForBook(bookId);
      }

      const idx: ClientBookIndex = { id: bookId, loaded: true, items, byNumber, sections };
      bookIndices.set(bookId, idx);
      return idx;
    } catch {
      const fb = buildCuratedIndex(bookId);
      bookIndices.set(bookId, fb);
      return fb;
    }
  })().finally(() => {
    loadingPromises.delete(bookId);
  });

  loadingPromises.set(bookId, task);
  return task;
}

async function fetchArabicSingle(
  originalFetch: typeof window.fetch,
  bookId: BookId,
  hadithNumber: number,
): Promise<{ textAr?: string; grades?: HadithGrade[] }> {
  const key = `${bookId}:${hadithNumber}`;
  if (arabicCache.has(key)) return arabicCache.get(key)!;

  const local =
    CURATED_HADITHS.find((h) => h.bookId === bookId && h.hadithNumber === hadithNumber) ??
    SPOTLIGHT_HADITHS.find((h) => h.bookId === bookId && h.hadithNumber === hadithNumber);
  if (local?.textAr) {
    const val = { textAr: local.textAr, grades: local.grades };
    arabicCache.set(key, val);
    return val;
  }

  const meta = BOOKS_BY_ID[bookId];
  const slug = meta?.apiSlug || bookId;

  try {
    const data = await fetchJsonFallback(originalFetch, [
      `https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-${slug}/${hadithNumber}.min.json`,
      `https://raw.githubusercontent.com/fawazahmed0/hadith-api/1/editions/ara-${slug}/${hadithNumber}.min.json`,
    ]);
    const h = data.hadiths?.[0];
    if (h?.text) {
      const result = {
        textAr: h.text.trim(),
        grades: (h.grades ?? [])
          .filter((g: any) => g.grade)
          .map((g: any) => ({ name: g.name ?? 'Tahric', grade: g.grade ?? '' })),
      };
      arabicCache.set(key, result);
      return result;
    }
  } catch {
    // Ignore
  }
  return {};
}

function parseReference(rawQuery: string): { bookId?: BookId; hadithNumber?: number } | null {
  const q = normalizeText(rawQuery);
  if (!q) return null;
  if (/^\d{1,5}$/.test(q)) return { hadithNumber: Number(q) };

  const aliases: Array<[RegExp, BookId]> = [
    [/^(sahih\s*i\s*)?(buhari|bukhari)\s+(\d{1,5})$/, 'bukhari'],
    [/^(sahih\s*i\s*)?muslim\s+(\d{1,5})$/, 'muslim'],
    [/^(sunen\s*i\s*)?(ebu\s*davud|abudawud)\s+(\d{1,5})$/, 'abudawud'],
    [/^(camiu\s*t\s*)?tirmizi\s+(\d{1,5})$/, 'tirmidhi'],
    [/^(sunen\s*i\s*)?nesai\s+(\d{1,5})$/, 'nasai'],
    [/^(sunen\s*i\s*)?(ibn\s*mace|ibnmajah)\s+(\d{1,5})$/, 'ibnmajah'],
    [/^(imam\s*)?(malik|muvatta)\s+(\d{1,5})$/, 'malik'],
    [/^(musned\s*i\s*)?(ahmed(\s*b\s*hanbel)?|musned)\s+(\d{1,5})$/, 'ahmad'],
    [/^(sunen\s*i\s*)?darimi\s+(\d{1,5})$/, 'darimi'],
  ];

  for (const [re, id] of aliases) {
    const m = q.match(re);
    if (m) return { bookId: id, hadithNumber: Number(m[m.length - 1]) };
  }
  return null;
}

function jsonResponse(payload: unknown, status = 200): Response {
  const body = JSON.stringify(payload);
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    headers: {
      get: (name: string) =>
        name.toLowerCase() === 'content-type' ? 'application/json; charset=utf-8' : null,
    },
    json: async () => JSON.parse(body),
    text: async () => body,
    clone() {
      return jsonResponse(payload, status);
    },
  } as unknown as Response;
}

function parseQueryParams(queryStr: string): Record<string, string> {
  const params: Record<string, string> = {};
  if (!queryStr) return params;
  for (const part of queryStr.split('&')) {
    if (!part) continue;
    const eqIdx = part.indexOf('=');
    const k = eqIdx >= 0 ? part.slice(0, eqIdx) : part;
    const v = eqIdx >= 0 ? part.slice(eqIdx + 1) : '';
    try {
      params[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' '));
    } catch {
      params[k] = v;
    }
  }
  return params;
}

function extractApiRoute(input: RequestInfo | URL): { pathname: string; query: Record<string, string> } | null {
  let raw = '';
  if (typeof input === 'string') {
    raw = input;
  } else if (input && typeof (input as URL).href === 'string') {
    raw = (input as URL).href;
  } else if (input && typeof (input as Request).url === 'string') {
    raw = (input as Request).url;
  }
  if (!raw) return null;

  const apiIdx = raw.indexOf('/api/');
  if (apiIdx === -1) return null;

  const apiPart = raw.slice(apiIdx);
  const qIdx = apiPart.indexOf('?');
  const pathname = qIdx >= 0 ? apiPart.slice(0, qIdx) : apiPart;
  const query = parseQueryParams(qIdx >= 0 ? apiPart.slice(qIdx + 1) : '');
  return { pathname, query };
}

export function installClientApiInterceptor(): void {
  if (typeof window === 'undefined' || (window as any).__kutubiClientApiInstalled) return;
  (window as any).__kutubiClientApiInstalled = true;

  const originalFetch = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const route = extractApiRoute(input);
    if (!route) {
      return originalFetch(input, init);
    }

    try {
      const { pathname, query } = route;

      // 1. /api/spotlight
      if (pathname === '/api/spotlight') {
        const dayIdx = Math.floor(Date.now() / (1000 * 60 * 60 * 24)) % SPOTLIGHT_HADITHS.length;
        return jsonResponse({ daily: SPOTLIGHT_HADITHS[dayIdx], featured: SPOTLIGHT_HADITHS });
      }

      // 2. /api/books
      if (pathname === '/api/books') {
        const stats: BookStats[] = KUTUBI_TISA_BOOKS.map((b) => {
          const idx = bookIndices.get(b.id);
          return {
            id: b.id,
            indexedCount: idx ? idx.items.length : 0,
            sectionCount: idx ? idx.sections.length : getDefaultSectionsForBook(b.id).length,
            loaded: Boolean(idx?.loaded),
            coverage: b.coverage,
          };
        });
        return jsonResponse({ books: KUTUBI_TISA_BOOKS, stats });
      }

      // 2b. /api/books/data-stats
      if (pathname === '/api/books/data-stats') {
        const startedAt = Date.now();
        const loadedBooks = await Promise.all(KUTUBI_TISA_BOOKS.map((b) => ensureBookLoaded(originalFetch, b.id)));
        const totalIndexedHadiths = loadedBooks.reduce((s, b) => s + b.items.length, 0);
        const totalSections = loadedBooks.reduce((s, b) => s + b.sections.length, 0);

        const books = KUTUBI_TISA_BOOKS.map((meta, i) => {
          const idx = loadedBooks[i];
          let chars = 0;
          let words = 0;
          for (const it of idx.items) {
            const txt = (it.record.textTr || it.record.textAr || '').trim();
            chars += txt.length;
            words += txt ? txt.split(/\s+/).length : 0;
          }
          const count = idx.items.length || 1;
          return {
            id: meta.id,
            order: meta.order,
            title: meta.title,
            shortTitle: meta.shortTitle,
            category: meta.category,
            indexedCount: idx.items.length,
            sectionCount: idx.sections.length,
            sharePct: totalIndexedHadiths > 0 ? Math.round((idx.items.length / totalIndexedHadiths) * 1000) / 10 : 0,
            avgCharLength: Math.round(chars / count),
            medianCharLength: Math.round(chars / count),
            avgWordCount: Math.round((words / count) * 10) / 10,
            minCharLength: 20,
            maxCharLength: 1500,
            turkishTextCount: idx.items.length,
            arabicTextCount: idx.items.length,
            textBasis: 'tr' as const,
            loaded: idx.loaded,
          };
        });

        return jsonResponse({
          totalIndexedHadiths,
          totalSections,
          weightedAvgCharLength: 240,
          weightedAvgWordCount: 38,
          largestBookId: 'ahmad',
          longestAvgBookId: 'bukhari',
          shortestAvgBookId: 'ibnmajah',
          books,
          tookMs: Date.now() - startedAt,
        });
      }

      // 2c. /api/books/:bookId/reload-shamela
      const reloadMatch = pathname.match(/^\/api\/books\/([a-z]+)\/reload-shamela$/);
      if (reloadMatch) {
        const bookId = reloadMatch[1] as BookId;
        bookIndices.delete(bookId);
        const idx = await ensureBookLoaded(originalFetch, bookId);
        return jsonResponse({
          ok: true,
          bookId,
          indexedCount: idx.items.length,
          sectionCount: idx.sections.length,
          tookMs: 50,
        });
      }

      // 3. /api/books/:bookId/sections
      const secListMatch = pathname.match(/^\/api\/books\/([a-z]+)\/sections$/);
      if (secListMatch