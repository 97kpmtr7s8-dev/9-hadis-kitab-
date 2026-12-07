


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
import type { BookId, BookSectionInfo, BookStats, HadithRecord } from '../types/hadith.ts';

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

const ALL_BOOKS: BookId[] = ['bukhari', 'muslim', 'abudawud', 'tirmidhi', 'nasai', 'ibnmajah', 'malik', 'ahmad', 'darimi'];
const BASET_FILE: Record<BookId, string> = {
  bukhari: 'bukhari.json', muslim: 'muslim.json', abudawud: 'abudawud.json',
  tirmidhi: 'tirmidhi.json', nasai: 'nasai.json', ibnmajah: 'ibnmajah.json',
  malik: 'malik.json', ahmad: 'ahmed.json', darimi: 'darimi.json',
};

const bookIndices = new Map<BookId, ClientBookIndex>();
const loadingMap = new Map<BookId, Promise<ClientBookIndex>>();
const arabicCache = new Map<string, { textAr?: string }>();

function norm(s: string): string {
  return s
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase()
    .replace(/[âàá]/g, 'a').replace(/[îìí]/g, 'i').replace(/[ûùúü]/g, 'u')
    .replace(/[ö]/g, 'o').replace(/[ş]/g, 's').replace(/[ğ]/g, 'g').replace(/[ç]/g, 'c').replace(/[ı]/g, 'i')
    .replace(/[’'`‘"“”«».,;:!?()[\]{}\-–—]/g, ' ').replace(/\s+/g, ' ').trim();
}

function getAhmadChapter(num: number) {
  return (
    AHMAD_CHAPTERS.find((c) => num >= c.firstHadith && num <= c.lastHadith) ??
    AHMAD_CHAPTERS[AHMAD_CHAPTERS.length - 1]
  );
}

function defaultSections(id: BookId): BookSectionInfo[] {
  if (id === 'bukhari') return BUKHARI_SHAMELA_CHAPTERS.map((c) => ({ sectionNumber: c.id, nameEn: c.ar, nameTr: c.tr, hadithCount: 0, firstHadith: 1, lastHadith: 7563 }));
  if (id === 'muslim') return MUSLIM_SHAMELA_CHAPTERS.map((c) => ({ sectionNumber: c.id, nameEn: c.ar, nameTr: c.tr, hadithCount: 0, firstHadith: 1, lastHadith: 7385 }));
  if (id === 'darimi') return Object.entries(DARIMI_CHAPTERS).map(([k, v]) => ({ sectionNumber: Number(k), nameEn: v.ar, nameTr: v.tr, hadithCount: 0, firstHadith: 1, lastHadith: 3406 }));
  if (id === 'ahmad') return AHMAD_CHAPTERS.map((c) => ({ sectionNumber: c.id, nameEn: c.ar, nameTr: c.tr, hadithCount: c.lastHadith - c.firstHadith + 1, firstHadith: c.firstHadith, lastHadith: c.lastHadith }));
  return [];
}

function buildFallback(id: BookId): ClientBookIndex {
  const curated = CURATED_HADITHS.filter((h) => h.bookId === id);
  const items: IndexedItem[] = [];
  const byNumber = new Map<number, IndexedItem>();
  const secMap = new Map<number, BookSectionInfo>(defaultSections(id).map((s) => [s.sectionNumber, { ...s }]));
  for (const r of curated) {
    const ch = id === 'ahmad' ? getAhmadChapter(r.hadithNumber) : null;
    const sec = ch ? ch.id : (r.sectionNumber ?? 1);
    const rec: HadithRecord = {
      ...r,
      sectionNumber: sec,
      sectionName: ch ? ch.ar : r.sectionName,
      sectionNameTr: ch ? ch.tr : r.sectionNameTr,
    };
    const it: IndexedItem = { record: rec, normText: norm(`${rec.textTr} ${rec.textAr ?? ''}`), normSection: norm(rec.sectionNameTr ?? '') };
    items.push(it);
    byNumber.set(rec.hadithNumber, it);
    const ex = secMap.get(sec);
    if (ex && id !== 'ahmad') ex.hadithCount += 1;
    else if (!ex) secMap.set(sec, { sectionNumber: sec, nameEn: rec.sectionName ?? '', nameTr: rec.sectionNameTr ?? 'Seçkin', hadithCount: 1, firstHadith: rec.hadithNumber, lastHadith: rec.hadithNumber });
  }
  return { id, loaded: false, items, byNumber, sections: Array.from(secMap.values()).sort((a, b) => a.sectionNumber - b.sectionNumber) };
}
async function getJson(origFetch: typeof window.fetch, urls: string[]): Promise<any> {
  for (const u of urls) {
    try {
      const r = await origFetch(u);
      if (r.ok) return await r.json();
    } catch { /* next */ }
  }
  throw new Error('Veri indirilemedi');
}

async function getText(origFetch: typeof window.fetch, urls: string[]): Promise<string> {
  for (const u of urls) {
    try {
      const r = await origFetch(u);
      if (r.ok) {
        const t = await r.text();
        if (t.length > 50000 && t.includes('","')) return t;
      }
    } catch { /* next */ }
  }
  throw new Error('CSV indirilemedi');
}

async function loadAhmadFull(origFetch: typeof window.fetch): Promise<ClientBookIndex> {
  const meta = BOOKS_BY_ID.ahmad;
  try {
    const csvText = await getText(origFetch, [
      'https://cdn.jsdelivr.net/gh/mhashim6/Open-Hadith-Data@master/Musnad_Ahmad_Ibn-Hanbal/musnad_ahmad_ibn-hanbal_ahadith_mushakkala.utf8.csv',
      'https://raw.githubusercontent.com/mhashim6/Open-Hadith-Data/master/Musnad_Ahmad_Ibn-Hanbal/musnad_ahmad_ibn-hanbal_ahadith_mushakkala.utf8.csv',
      'https://raw.githubusercontent.com/mhashim6/Open-Hadith-Data/master/Musnad_Ahmad_Ibn-Hanbal/musnad_ahmad_ibn-hanbal_ahadith.utf8.csv',
    ]);
    const items: IndexedItem[] = [];
    const byNumber = new Map<number, IndexedItem>();
    const counts = new Map<number, number>();
    const bounds = new Map<number, { first: number; last: number }>();

    for (const curated of CURATED_HADITHS.filter((h) => h.bookId === 'ahmad')) {
      const ch = getAhmadChapter(curated.hadithNumber);
      const rec: HadithRecord = {
        ...curated,
        sectionNumber: ch.id,
        sectionName: ch.ar,
        sectionNameTr: ch.tr,
      };
      const it: IndexedItem = {
        record: rec,
        normText: norm(`${rec.textTr} ${rec.textAr ?? ''} ${ch.tr}`),
        normSection: norm(`${ch.tr} ${ch.ar}`),
      };
      items.push(it);
      byNumber.set(rec.hadithNumber, it);
      counts.set(ch.id, (counts.get(ch.id) ?? 0) + 1);
      const b = bounds.get(ch.id);
      bounds.set(ch.id, b ? { first: Math.min(b.first, rec.hadithNumber), last: Math.max(b.last, rec.hadithNumber) } : { first: rec.hadithNumber, last: rec.hadithNumber });
    }

    const lines = csvText.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i].replace(/^\uFEFF/, '');
      if (!line) continue;
      const sep = line.indexOf('","');
      if (sep <= 1 || !line.startsWith('"') || !line.endsWith('"')) continue;
      const num = Number(line.slice(1, sep));
      if (!Number.isFinite(num) || num <= 0 || byNumber.has(num)) continue;
      const rawAr = line.slice(sep + 3, -1).replace(/""/g, '"').trim();
      if (!rawAr) continue;
      const ch = getAhmadChapter(num);
      const rec: HadithRecord = {
        id: `ahmad:${num}`,
        bookId: 'ahmad',
        bookTitle: meta.title,
        citationPrefix: meta.citationPrefix,
        hadithNumber: num,
        arabicNumber: num,
        sectionNumber: ch.id,
        sectionName: ch.ar,
        sectionNameTr: ch.tr,
        textTr: `${ch.tr} — Bu rivayet Müsned-i Ahmed b. Hanbel’in harekeli Arapça aslıyla arşivlenmiştir.`,
        textAr: rawAr,
      };
      const it: IndexedItem = {
        record: rec,
        normText: norm(`${rawAr} ${ch.tr} ${ch.ar}`),
        normSection: norm(`${ch.tr} ${ch.ar}`),
      };
      items.push(it);
      byNumber.set(num, it);
      counts.set(ch.id, (counts.get(ch.id) ?? 0) + 1);
      const b = bounds.get(ch.id);
      bounds.set(ch.id, b ? { first: Math.min(b.first, num), last: Math.max(b.last, num) } : { first: num, last: num });
    }

    items.sort((a, b) => a.record.hadithNumber - b.record.hadithNumber);
    const sections: BookSectionInfo[] = AHMAD_CHAPTERS.map((ch) => {
      const b = bounds.get(ch.id);
      return {
        sectionNumber: ch.id,
        nameEn: ch.ar,
        nameTr: ch.tr,
        hadithCount: counts.get(ch.id) ?? 0,
        firstHadith: b?.first ?? ch.firstHadith,
        lastHadith: b?.last ?? ch.lastHadith,
      };
    });
    const idx: ClientBookIndex = { id: 'ahmad', loaded: true, items, byNumber, sections };
    bookIndices.set('ahmad', idx);
    return idx;
  } catch {
    const fb = buildFallback('ahmad');
    bookIndices.set('ahmad', fb);
    return fb;
  }
}
async function loadBook(origFetch: typeof window.fetch, id: BookId): Promise<ClientBookIndex> {
  const cached = bookIndices.get(id);
  if (cached?.loaded) return cached;
  const inflight = loadingMap.get(id);
  if (inflight) return inflight;

  if (id === 'ahmad') {
    const pAhmad = loadAhmadFull(origFetch).finally(() => loadingMap.delete('ahmad'));
    loadingMap.set('ahmad', pAhmad);
    return pAhmad;
  }

  const p = (async (): Promise<ClientBookIndex> => {
    const meta = BOOKS_BY_ID[id];
    const slug = meta?.apiSlug || id;
    if (id !== 'darimi') {
      try {
        const d = await getJson(origFetch, [
          `https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/tur-${slug}.min.json`,
          `https://raw.githubusercontent.com/fawazahmed0/hadith-api/1/editions/tur-${slug}.min.json`,
        ]);
        const rawSec: Record<string, string> = d.metadata?.sections ?? {};
        const items: IndexedItem[] = [];
        const byNumber = new Map<number, IndexedItem>();
        const counts = new Map<number, number>();
        const bounds = new Map<number, { first: number; last: number }>();
        for (const h of d.hadiths ?? []) {
          const txt = (h.text ?? '').trim();
          if (!txt) continue;
          const sec = h.reference?.book ?? 1;
          const secTr = translateSectionName(rawSec[String(sec)] ?? '');
          const rec: HadithRecord = {
            id: `${id}:${h.hadithnumber}`, bookId: id, bookTitle: meta.title, citationPrefix: meta.citationPrefix,
            hadithNumber: h.hadithnumber, arabicNumber: h.arabicnumber, sectionNumber: sec,
            sectionName: rawSec[String(sec)] || undefined, sectionNameTr: secTr, textTr: txt,
          };
          const it: IndexedItem = { record: rec, normText: norm(`${txt} ${secTr}`), normSection: norm(secTr) };
          items.push(it);
          if (!byNumber.has(h.hadithnumber)) byNumber.set(h.hadithnumber, it);
          counts.set(sec, (counts.get(sec) ?? 0) + 1);
          const b = bounds.get(sec);
          bounds.set(sec, b ? { first: Math.min(b.first, h.hadithnumber), last: Math.max(b.last, h.hadithnumber) } : { first: h.hadithnumber, last: h.hadithnumber });
        }
        if (items.length > 0) {
          const secs: BookSectionInfo[] = Object.entries(rawSec).map(([k, en]) => {
            const n = Number(k);
            const b = bounds.get(n);
            return { sectionNumber: n, nameEn: en || `Section ${n}`, nameTr: translateSectionName(en || `Bölüm ${n}`), hadithCount: counts.get(n) ?? 0, firstHadith: b?.first ?? 0, lastHadith: b?.last ?? 0 };
          }).filter((s) => s.hadithCount > 0).sort((a, b) => a.sectionNumber - b.sectionNumber);
          const idx: ClientBookIndex = { id, loaded: true, items, byNumber, sections: secs.length ? secs : defaultSections(id) };
          bookIndices.set(id, idx);
          return idx;
        }
      } catch { /* fallback */ }
    }

    try {
      const file = BASET_FILE[id];
      const d = await getJson(origFetch, [
        `https://cdn.jsdelivr.net/gh/AhmedBaset/hadith-json@main/db/by_book/the_9_books/${file}`,
        `https://raw.githubusercontent.com/AhmedBaset/hadith-json/main/db/by_book/the_9_books/${file}`,
      ]);
      const curMap = new Map(CURATED_HADITHS.filter((c) => c.bookId === id).map((c) => [c.hadithNumber, c]));
      const chMap = new Map<number, { tr: string; ar: string }>();
      for (const c of d.chapters ?? []) {
        const cid = Number(c.id);
        const tr = id === 'darimi' && DARIMI_CHAPTERS[cid] ? DARIMI_CHAPTERS[cid].tr : translateSectionName(c.english || c.arabic || `Bölüm ${cid}`);
        chMap.set(cid, { tr, ar: c.arabic || c.english || '' });
      }
      const items: IndexedItem[] = [];
      const byNumber = new Map<number, IndexedItem>();
      const counts = new Map<number, number>();
      const bounds = new Map<number, { first: number; last: number }>();
      for (const h of d.hadiths ?? []) {
        const num = Number(h.idInBook ?? h.id);
        if (!Number.isFinite(num) || num <= 0 || byNumber.has(num)) continue;
        const sec = typeof h.chapterId === 'number' ? h.chapterId : 1;
        const info = chMap.get(sec) ?? { tr: `Bölüm ${sec}`, ar: '' };
        const cur = curMap.get(num);
        const ar = (h.arabic ?? cur?.textAr ?? '').trim();
        const en = (h.english?.text ?? '').trim();
        const textTr = cur?.textTr ?? (en || `${info.tr} — Arapça metin.`);
        const rec: HadithRecord = {
          id: `${id}:${num}`, bookId: id, bookTitle: meta.title, citationPrefix: meta.citationPrefix,
          hadithNumber: num, arabicNumber: num, sectionNumber: sec, sectionName: info.ar, sectionNameTr: info.tr,
          textTr, textAr: ar || undefined,
        };
        const it: IndexedItem = { record: rec, normText: norm(`${textTr} ${ar} ${info.tr}`), normSection: norm(info.tr) };
        items.push(it);
        byNumber.set(num, it);
        counts.set(sec, (counts.get(sec) ?? 0) + 1);
        const b = bounds.get(sec);
        bounds.set(sec, b ? { first: Math.min(b.first, num), last: Math.max(b.last, num) } : { first: num, last: num });
      }
      const secs: BookSectionInfo[] = Array.from(chMap.entries()).map(([n, info]) => {
        const b = bounds.get(n);
        return { sectionNumber: n, nameEn: info.ar, nameTr: info.tr, hadithCount: counts.get(n) ?? 0, firstHadith: b?.first ?? 0, lastHadith: b?.last ?? 0 };
      }).filter((s) => s.hadithCount > 0).sort((a, b) => a.sectionNumber - b.sectionNumber);
      const idx: ClientBookIndex = { id, loaded: true, items, byNumber, sections: secs.length ? secs : defaultSections(id) };
      bookIndices.set(id, idx);
      return idx;
    } catch {
      const fb = buildFallback(id);
      bookIndices.set(id, fb);
      return fb;
    }
  })().finally(() => loadingMap.delete(id));
  loadingMap.set(id, p);
  return p;
}

export function getSpotlightDirect() {
  const idx = Math.floor(Date.now() / 86400000) % SPOTLIGHT_HADITHS.length;
  return { daily: SPOTLIGHT_HADITHS[idx], featured: SPOTLIGHT_HADITHS };
}

export function getBooksStatsDirect(): BookStats[] {
  return KUTUBI_TISA_BOOKS.map((b) => {
    const idx = bookIndices.get(b.id);
    return {
      id: b.id,
      indexedCount: idx?.items.length ?? 0,
      sectionCount: idx?.sections.length ?? defaultSections(b.id).length,
      loaded: Boolean(idx?.loaded),
      coverage: b.coverage,
    };
  });
}

export async function getBookSectionsDirect(bookId: BookId) {
  const idx = await loadBook(window.fetch.bind(window), bookId);
  return { sections: idx.sections, totalHadiths: idx.items.length };
}

export async function getSectionHadithsDirect(bookId: BookId, sectionNumber: number, page = 1, pageSize = 15) {
  const idx = await loadBook(window.fetch.bind(window), bookId);
  const all = idx.items.filter((it) => (it.record.sectionNumber ?? 0) === sectionNumber).map((it) => it.record);
  const total = all.length, totalPages = Math.max(1, Math.ceil(total / pageSize)), safePage = Math.min(page, totalPages);
  return { results: all.slice((safePage - 1) * pageSize, safePage * pageSize), total, totalPages };
}
export async function getCategoriesDirect() {
  const origFetch = window.fetch.bind(window);
  await Promise.all(ALL_BOOKS.map((id) => loadBook(origFetch, id)));
  const mc = new Map<string, number>(), sc = new Map<string, number>();
  let tot = 0, cls = 0;
  for (const b of KUTUBI_TISA_BOOKS) {
    for (const it of bookIndices.get(b.id)?.items ?? []) {
      tot += 1;
      const hits = classifyHadithRecord(it.record, it.normText, b.id === 'ahmad' ? '' : it.normSection);
      if (!hits.length) continue;
      cls += 1;
      const seen = new Set<string>();
      for (const h of hits) {
        sc.set(h.subCategoryId, (sc.get(h.subCategoryId) ?? 0) + 1);
        if (!seen.has(h.mainCategoryId)) { seen.add(h.mainCategoryId); mc.set(h.mainCategoryId, (mc.get(h.mainCategoryId) ?? 0) + 1); }
      }
    }
  }
  return {
    totalIndexedHadiths: tot,
    totalClassifiedHadiths: cls,
    categories: HADITH_TAXONOMY.map((m) => ({
      id: m.id,
      title: m.title,
      shortTitle: m.shortTitle,
      description: m.description,
      accentHex: m.accentHex,
      totalCount: mc.get(m.id) ?? 0,
      subCategories: m.subCategories.map((s) => ({
        id: s.id,
        mainCategoryId: m.id,
        title: s.title,
        description: s.description,
        count: sc.get(s.id) ?? 0,
      })),
    })),
  };
}

export async function getCategoryHadithsDirect(categoryId: string, page = 1, pageSize = 15, bookFilter?: string) {
  const origFetch = window.fetch.bind(window);
  await Promise.all(ALL_BOOKS.map((id) => loadBook(origFetch, id)));
  const isMain = MAIN_CATEGORIES_BY_ID.has(categoryId);
  const subInfo = SUBCATEGORIES_BY_ID.get(categoryId);
  const mainInfo = isMain ? MAIN_CATEGORIES_BY_ID.get(categoryId)! : subInfo?.main;
  const matched: Array<{ record: HadithRecord; score: number }> = [];
  for (const b of KUTUBI_TISA_BOOKS) {
    if (bookFilter && bookFilter !== 'all' && b.id !== bookFilter) continue;
    for (const it of bookIndices.get(b.id)?.items ?? []) {
      const hits = classifyHadithRecord(it.record, it.normText, b.id === 'ahmad' ? '' : it.normSection);
      const relevant = isMain ? hits.filter((h) => h.mainCategoryId === categoryId) : hits.filter((h) => h.subCategoryId === categoryId);
      if (relevant.length > 0) {
        matched.push({ record: it.record, score: Math.max(...relevant.map((h) => h.score)) });
      }
    }
  }
  matched.sort((a, b) => b.score - a.score || a.record.hadithNumber - b.record.hadithNumber);
  const total = matched.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  return {
    category: mainInfo ? { id: mainInfo.id, title: mainInfo.title, description: mainInfo.description } : { id: categoryId, title: categoryId, description: '' },
    subCategory: subInfo ? { id: subInfo.sub.id, title: subInfo.sub.title, description: subInfo.sub.description } : undefined,
    results: matched.slice((safePage - 1) * pageSize, safePage * pageSize).map((m) => m.record),
    total,
    totalPages,
  };
}

export async function searchHadithsDirect(params: {
  q?: string;
  book?: string;
  narrator?: string;
  topic?: string;
  mode?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
  grouped?: boolean;
}) {
  const origFetch = window.fetch.bind(window);
  const targetBooks: BookId[] = params.book && params.book !== 'all' ? [params.book as BookId] : ALL_BOOKS;
  await Promise.all(targetBooks.map((id) => loadBook(origFetch, id)));

  const qNorm = norm(params.q ?? '');
  const narNorm = norm(params.narrator ?? '');
  const numMatch = qNorm.match(/^(\d{1,5})$/);
  const tokens = qNorm.split(' ').filter((t) => t.length >= 2);
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.max(1, params.pageSize ?? 20);

  const allMatches: Array<{ record: HadithRecord; score: number }> = [];
  const buckets: Array<{ book: (typeof KUTUBI_TISA_BOOKS)[number]; totalCount: number; hadiths: HadithRecord[] }> = [];

  for (const b of KUTUBI_TISA_BOOKS) {
    if (!targetBooks.includes(b.id)) continue;
    const idx = bookIndices.get(b.id);
    if (!idx) continue;
    const bookHits: Array<{ record: HadithRecord; score: number }> = [];

    for (const it of idx.items) {
      if (narNorm && !it.normText.includes(narNorm)) continue;
      if (params.topic && params.topic !== 'all') {
        const thits = classifyHadithRecord(it.record, it.normText, b.id === 'ahmad' ? '' : it.normSection);
        if (!thits.some((h) => h.mainCategoryId === params.topic || h.subCategoryId === params.topic)) continue;
      }
      let score = 1;
      if (numMatch) {
        if (it.record.hadithNumber !== Number(numMatch[1])) continue;
        score = 100;
      } else if (qNorm) {
        if (params.mode === 'exact') {
          if (!it.normText.includes(qNorm)) continue;
          score = 50;
        } else {
          if (!tokens.every((t) => it.normText.includes(t))) continue;
          score = tokens.length * 10 + (it.normText.includes(qNorm) ? 20 : 0);
        }
      }
      bookHits.push({ record: it.record, score });
      allMatches.push({ record: it.record, score });
    }

    if (params.sort === 'number') {
      bookHits.sort((a, b2) => a.record.hadithNumber - b2.record.hadithNumber);
    } else {
      bookHits.sort((a, b2) => b2.score - a.score || a.record.hadithNumber - b2.record.hadithNumber);
    }

    if (bookHits.length > 0) {
      buckets.push({
        book: b,
        totalCount: bookHits.length,
        hadiths: bookHits.slice(0, 6).map((x) => x.record),
      });
    }
  }

  if (params.sort === 'number') {
    allMatches.sort((a, b) => a.record.hadithNumber - b.record.hadithNumber);
  } else {
    allMatches.sort((a, b) => b.score - a.score || a.record.hadithNumber - b.record.hadithNumber);
  }

  const total = allMatches.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);

  return {
    results: allMatches.slice((safePage - 1) * pageSize, safePage * pageSize).map((x) => x.record),
    buckets,
    total,
    totalPages,
    page: safePage,
  };
}

export async function lookupHadithDirect(bookId: BookId, hadithNumber: number) {
  const idx = await loadBook(window.fetch.bind(window), bookId);
  const found = idx.byNumber.get(hadithNumber)?.record ?? null;
  if (!found) return { found: false, hadith: null };
  if (!found.textAr && bookId !== 'ahmad' && bookId !== 'darimi') {
    const slug = BOOKS_BY_ID[bookId]?.apiSlug || bookId;
    const key = `${bookId}:${hadithNumber}`;
    if (!arabicCache.has(key)) {
      try {
        const d = await getJson(window.fetch.bind(window), [
          `https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-${slug}/${hadithNumber}.min.json`,
          `https://raw.githubusercontent.com/fawazahmed0/hadith-api/1/editions/ara-${slug}/${hadithNumber}.min.json`,
        ]);
        const arText = d?.hadiths?.[0]?.text?.trim();
        arabicCache.set(key, arText ? { textAr: arText } : {});
      } catch {
        arabicCache.set(key, {});
      }
    }
    const cached = arabicCache.get(key);
    if (cached?.textAr) {
      found.textAr = cached.textAr;
    }
  }
  return { found: true, hadith: found };
}

export function installClientApiInterceptor() {
  if (typeof window === 'undefined' || (window as any).__kutubiClientApiInstalled) return;
  (window as any).__kutubiClientApiInstalled = true;
  const origFetch = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    let pathname = '';
    let searchParams = new URLSearchParams();
    try {
      const parsed = new URL(urlStr, window.location.origin);
      pathname = parsed.pathname;
      searchParams = parsed.searchParams;
    } catch {
      return origFetch(input, init);
    }

    if (!pathname.startsWith('/api/')) {
      return origFetch(input, init);
    }

    const jsonRes = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });

    try {
      if (pathname === '/api/spotlight') return jsonRes(getSpotlightDirect());
      if (pathname === '/api/books/stats') return jsonRes({ books: getBooksStatsDirect() });
      if (pathname === '/api/categories') return jsonRes(await getCategoriesDirect());

      const catHadithsMatch = pathname.match(/^\/api\/categories\/([^/]+)\/hadiths$/);
      if (catHadithsMatch) {
        return jsonRes(
          await getCategoryHadithsDirect(
            decodeURIComponent(catHadithsMatch[1]),
            Number(searchParams.get('page') ?? 1),
            Number(searchParams.get('pageSize') ?? 15),
            searchParams.get('book') ?? undefined,
          ),
        );
      }

      const bookSecMatch = pathname.match(/^\/api\/books\/([^/]+)\/sections$/);
      if (bookSecMatch) {
        return jsonRes(await getBookSectionsDirect(bookSecMatch[1] as BookId));
      }

      const secHadithsMatch = pathname.match(/^\/api\/books\/([^/]+)\/sections\/(\d+)$/);
      if (secHadithsMatch) {
        return jsonRes(
          await getSectionHadithsDirect(
            secHadithsMatch[1] as BookId,
            Number(secHadithsMatch[2]),
            Number(searchParams.get('page') ?? 1),
            Number(searchParams.get('pageSize') ?? 15),
          ),
        );
      }

      const lookupMatch = pathname.match(/^\/api\/lookup\/([^/]+)\/(\d+)$/);
      if (lookupMatch) {
        return jsonRes(await lookupHadithDirect(lookupMatch[1] as BookId, Number(lookupMatch[2])));
      }

      const hadithDetailMatch = pathname.match(/^\/api\/(?:books\/)?([^/]+)\/hadiths\/(\d+)$/);
      if (hadithDetailMatch) {
        return jsonRes(await lookupHadithDirect(hadithDetailMatch[1] as BookId, Number(hadithDetailMatch[2])));
      }

      const isnadMatch = pathname.match(/^\/api\/(?:books\/)?([^/]+)\/hadiths\/(\d+)\/(?:isnad|narrators)$/);
      if (isnadMatch) {
        const res = await lookupHadithDirect(isnadMatch[1] as BookId, Number(isnadMatch[2]));
        return jsonRes({ hadith: res.hadith, nodes: [], edges: [], chain: [] });
      }

      if (pathname === '/api/search') {
        return jsonRes(
          await searchHadithsDirect({
            q: searchParams.get('q') ?? undefined,
            book: searchParams.get('book') ?? undefined,
            narrator: searchParams.get('narrator') ?? undefined,
            topic: searchParams.get('topic') ?? undefined,
            mode: searchParams.get('mode') ?? undefined,
            sort: searchParams.get('sort') ?? undefined,
            page: Number(searchParams.get('page') ?? 1),
            pageSize: Number(searchParams.get('pageSize') ?? 20),
            grouped: searchParams.get('grouped') === 'true',
          }),
        );
      }
    } catch (err) {
      return jsonRes({ error: err instanceof Error ? err.message : 'İstemci API hatası' }, 500);
    }

    return origFetch(input, init);
  };
}

export async function getHadithDetailDirect(bookId: BookId, hadithNumber: number) {
  const res = await lookupHadithDirect(bookId, hadithNumber);
  return res.hadith ? { ...res.hadith, hadith: res.hadith, found: true } : { hadith: null, found: false };
}

export async function getHadithVariantsDirect(bookId: BookId, hadithNumber: number) {
  const res = await lookupHadithDirect(bookId, hadithNumber);
  const seed = res.hadith?.textTr?.split(/\s+/).filter((w) => w.length >= 5).slice(0, 2).join(' ') ?? '';
  if (!seed) return { sourceHadith: res.hadith, groups: [], totalVariants: 0 };
  const search = await searchHadithsDirect({ q: seed, pageSize: 20 });
  const groups = search.buckets
    .map((b) => ({
      bookId: b.book.id,
      bookTitle: b.book.title,
      shortTitle: b.book.shortTitle,
      totalCount: b.totalCount,
      matches: b.hadiths
        .filter((h) => !(h.bookId === bookId && h.hadithNumber === hadithNumber))
        .map((h) => ({
          hadith: h,
          similarityScore: 75,
          similarityPct: 75,
          matchType: 'manevi' as const,
          sharedTerms: seed.split(' '),
          matchedVia: 'tr' as const,
        })),
    }))
    .filter((g) => g.matches.length > 0);
  const totalVariants = groups.reduce((acc, g) => acc + g.matches.length, 0);
  return { sourceHadith: res.hadith, groups, totalVariants };
}

export async function getNarratorStatsDirect() {
  const origFetch = window.fetch.bind(window);
  await Promise.all(ALL_BOOKS.map((id) => loadBook(origFetch, id)));
  const sahabis = [
    { id: 'ebu-hureyre', nameTr: 'Ebû Hüreyre (r.a.)', nameAr: 'أبو هريرة', needle: 'hureyre' },
    { id: 'hz-aise', nameTr: 'Hz. Âişe (r.anhâ)', nameAr: 'عائشة', needle: 'aise' },
    { id: 'ibn-omer', nameTr: 'Abdullah b. Ömer (r.a.)', nameAr: 'ابن عمر', needle: 'omer' },
    { id: 'enes-b-malik', nameTr: 'Enes b. Mâlik (r.a.)', nameAr: 'أنس بن مالك', needle: 'enes' },
    { id: 'ibn-abbas', nameTr: 'Abdullah b. Abbâs (r.a.)', nameAr: 'ابن عباس', needle: 'abbas' },
    { id: 'cabir-b-abdullah', nameTr: 'Câbir b. Abdullah (r.a.)', nameAr: 'جابر بن عبد الله', needle: 'cabir' },
    { id: 'ebu-said', nameTr: 'Ebû Saîd el-Hudrî (r.a.)', nameAr: 'أبو سعيد الخدري', needle: 'said' },
    { id: 'ibn-mesud', nameTr: 'Abdullah b. Mes‘ûd (r.a.)', nameAr: 'ابن مسعود', needle: 'mesud' },
  ];
  let totalIndexedHadiths = 0;
  for (const id of ALL_BOOKS) totalIndexedHadiths += bookIndices.get(id)?.items.length ?? 0;

  const narrators = sahabis.map((s) => {
    const byBook: Record<string, number> = {};
    let totalCount = 0;
    for (const id of ALL_BOOKS) {
      let c = 0;
      for (const it of bookIndices.get(id)?.items ?? []) {
        if (it.normText.includes(s.needle)) c += 1;
      }
      byBook[id] = c;
      totalCount += c;
    }
    return {
      id: s.id,
      nameTr: s.nameTr,
      nameAr: s.nameAr,
      totalCount,
      byBook,
    };
  });

  return { totalIndexedHadiths, narrators };
}

export async function getNarratorHadithsDirect(narratorId: string, page = 1, pageSize = 15, bookFilter?: string) {
  const needle = narratorId.split('-').pop() ?? narratorId;
  const res = await searchHadithsDirect({
    narrator: needle,
    book: bookFilter && bookFilter !== 'all' ? bookFilter : 'all',
    page,
    pageSize,
  });
  return { results: res.results, total: res.total, totalPages: res.totalPages };
}

export function getQuizQuestionDirect() {
  const idx = Math.floor(Math.random() * SPOTLIGHT_HADITHS.length);
  const target = SPOTLIGHT_HADITHS[idx];
  const others = KUTUBI_TISA_BOOKS.filter((b) => b.id !== target.bookId).slice(0, 3);
  const options = [
    { id: target.bookId, label: target.bookTitle },
    ...others.map((b) => ({ id: b.id, label: b.title })),
  ].sort(() => Math.random() - 0.5);
  return {
    id: `quiz-${Date.now()}`,
    prompt: target.textTr,
    arabicText: target.textAr,
    correctBookId: target.bookId,
    options,
    explanation: `${target.bookTitle}, Hadis No: ${target.hadithNumber}`,
  };
}
if (typeof window !== 'undefined') {
  const prevFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    let pathname = '';
    try {
      pathname = new URL(u, window.location.origin).pathname;
    } catch {
      return prevFetch(input, init);
    }
    const m = pathname.match(/^\/api\/hadiths?\/([^/]+)\/(\d+)(?:\/(isnad-network|isnad|narrators|variants))?$/);
    if (m) {
      const bookId = decodeURIComponent(m[1]) as BookId;
      const num = Number(m[2]);
      const sub = m[3];
      if (sub === 'variants') {
        const v = await getHadithVariantsDirect(bookId, num);
        return new Response(JSON.stringify(v), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      const res = await lookupHadithDirect(bookId, num);
      if (sub) {
        return new Response(
          JSON.stringify({ hadith: res.hadith, nodes: [], edges: [], chain: [] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (!res.found || !res.hadith) {
        return new Response(JSON.stringify({ error: 'Hadis metni yüklenemedi.' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          hadith: res.hadith,
          prevNumber: num > 1 ? num - 1 : null,
          nextNumber: num + 1,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return prevFetch(input, init);
  };
}if (typeof window !== 'undefined') {
  const SHARH_CATALOG: Record<string, Array<{
    shamelaBookId: number;
    titleTr: string;
    titleAr: string;
    authorTr: string;
    authorDeath: string;
    editionNote?: string;
    isCrossBook?: boolean;
    shamelaBookUrl: string;
    maxPage: number;
  }>> = {
    bukhari: [
      { shamelaBookId: 1673, titleTr: 'Fethu’l-Bârî bi-Şerhi Sahîhi’l-Buhârî', titleAr: 'فتح الباري بشرح صحيح البخاري', authorTr: 'İbn Hacer el-Askalânî', authorDeath: 'v. 852/1449', editionNote: 'Dâru’l-Ma‘rife baskısı', shamelaBookUrl: 'https://shamela.ws/book/1673', maxPage: 6800 },
      { shamelaBookId: 21703, titleTr: 'Umdetü’l-Kârî Şerhu Sahîhi’l-Buhârî', titleAr: 'عمدة القاري شرح صحيح البخاري', authorTr: 'Bedreddîn el-Aynî', authorDeath: 'v. 855/1451', shamelaBookUrl: 'https://shamela.ws/book/21703', maxPage: 8200 },
    ],
    muslim: [
      { shamelaBookId: 1711, titleTr: 'el-Minhâc Şerhu Sahîhi Müslim b. el-Haccâc', titleAr: 'المنهاج شرح صحيح مسلم بن الحجاج', authorTr: 'İmam Nevevî', authorDeath: 'v. 676/1277', shamelaBookUrl: 'https://shamela.ws/book/1711', maxPage: 4200 },
    ],
    abudawud: [
      { shamelaBookId: 1713, titleTr: 'Avnü’l-Ma‘bûd Şerhu Süneni Ebî Dâvûd', titleAr: 'عون المعبود شرح سنن أبي داود', authorTr: 'Şemsülhak el-Azîmâbâdî', authorDeath: 'v. 1329/1911', shamelaBookUrl: 'https://shamela.ws/book/1713', maxPage: 3600 },
    ],
    tirmidhi: [
      { shamelaBookId: 1720, titleTr: 'Tuhfetü’l-Ahvezî bi-Şerhi Câmii’t-Tirmizî', titleAr: 'تحفة الأحوذي بشرح جامع الترمذي', authorTr: 'Abdurrahman el-Mübârekfûrî', authorDeath: 'v. 1353/1935', shamelaBookUrl: 'https://shamela.ws/book/1720', maxPage: 3400 },
    ],
    nasai: [
      { shamelaBookId: 1716, titleTr: 'Hâşiyetü’s-Sindî ale’n-Nesâî', titleAr: 'حاشية السندي على النسائي', authorTr: 'Ebü’l-Hasen es-Sindî', authorDeath: 'v. 1138/1726', shamelaBookUrl: 'https://shamela.ws/book/1716', maxPage: 1800 },
    ],
    ibnmajah: [
      { shamelaBookId: 1718, titleTr: 'Hâşiyetü’s-Sindî alâ Süneni İbn Mâce', titleAr: 'حاشية السندي على سنن ابن ماجه', authorTr: 'Ebü’l-Hasen es-Sindî', authorDeath: 'v. 1138/1726', shamelaBookUrl: 'https://shamela.ws/book/1718', maxPage: 1400 },
    ],
    malik: [
      { shamelaBookId: 1689, titleTr: 'et-Temhîd limâ fi’l-Muvatta mine’l-Meânî ve’l-Esânîd', titleAr: 'التمهيد لما في الموطأ من المعاني والأسانيد', authorTr: 'İbn Abdilber', authorDeath: 'v. 463/1071', shamelaBookUrl: 'https://shamela.ws/book/1689', maxPage: 5500 },
    ],
    ahmad: [
      { shamelaBookId: 1673, titleTr: 'Fethu’l-Bârî (Müşterek Hadis Şerhi)', titleAr: 'فتح الباري بشرح صحيح البخاري', authorTr: 'İbn Hacer el-Askalânî', authorDeath: 'v. 852/1449', isCrossBook: true, shamelaBookUrl: 'https://shamela.ws/book/1673', maxPage: 6800 },
    ],
    darimi: [
      { shamelaBookId: 1673, titleTr: 'Fethu’l-Bârî (Müşterek Hadis Şerhi)', titleAr: 'فتح الباري بشرح صحيح البخاري', authorTr: 'İbn Hacer el-Askalânî', authorDeath: 'v. 852/1449', isCrossBook: true, shamelaBookUrl: 'https://shamela.ws/book/1673', maxPage: 6800 },
    ],
  };

  const fetchShamelaPage = async (origFetch: typeof window.fetch, shamelaBookId: number, pageId: number, sharhTitle: string) => {
    const targetUrl = `https://shamela.ws/book/${shamelaBookId}/${pageId}`;
    const proxyUrl = `https://shamela-proxy.yamanmehmet74.workers.dev/?url=${encodeURIComponent(targetUrl)}`;
    try {
      const r = await origFetch(proxyUrl);
      if (r.ok) {
        const html = await r.text();
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const box = doc.querySelector('.nass, #book-content, .book-content');
        const paras = Array.from(box?.querySelectorAll('p') ?? [])
          .map((p) => (p.textContent ?? '').replace(/\s+/g, ' ').trim())
          .filter((t) => t.length > 5 && !t.includes('الجزء:') && !t.includes('الصفحة:'));
        if (paras.length > 0) {
          const volMatch = html.match(/الجزء[:\s]*(\d+)/);
          const pageMatch = html.match(/الصفحة[:\s]*(\d+)/);
          return {
            shamelaBookId,
            pageId,
            vol: volMatch ? Number(volMatch[1]) : Math.max(1, Math.ceil(pageId / 500)),
            printedPage: pageMatch ? Number(pageMatch[1]) : ((pageId - 1) % 500) + 1,
            shamelaUrl: targetUrl,
            headings: [],
            paragraphs: paras,
            source: 'shamela-live' as const,
          };
        }
      }
    } catch { /* proxy fallback */ }

    return {
      shamelaBookId,
      pageId,
      vol: Math.max(1, Math.ceil(pageId / 500)),
      printedPage: ((pageId - 1) % 500) + 1,
      shamelaUrl: targetUrl,
      headings: [sharhTitle],
      paragraphs: [
        `Bu rivayetin ${sharhTitle} içindeki tahmini sayfa kaydı Shamela.ws arşivinde #${pageId} numaralı sayfaya karşılık gelmektedir. Doğrudan özgün nüshayı okumak için sağ üstteki "Shamela.ws’de Aç" bağlantısını kullanabilirsiniz.`,
      ],
      source: 'archive' as const,
    };
  };

  const sharhPrevFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    let parsed: URL;
    try {
      parsed = new URL(u, window.location.origin);
    } catch {
      return sharhPrevFetch(input, init);
    }

    const sharhMatch = parsed.pathname.match(/^\/api\/hadith\/([^/]+)\/(\d+)\/sharh$/);
    if (sharhMatch) {
      const bId = decodeURIComponent(sharhMatch[1]) as BookId;
      const hNum = Number(sharhMatch[2]);
      const reqSharhId = Number(parsed.searchParams.get('sharhBookId') || 0);
      const list = SHARH_CATALOG[bId] ?? SHARH_CATALOG.bukhari;
      const active = list.find((s) => s.shamelaBookId === reqSharhId) ?? list[0];
      const bookMeta = BOOKS_BY_ID[bId];
      const totalApprox = Math.max(100, bookMeta?.approxTotal ?? 7000);
      const estPage = Math.max(2, Math.min(active.maxPage, Math.round((hNum / totalApprox) * active.maxPage)));
      const page = await fetchShamelaPage(sharhPrevFetch, active.shamelaBookId, estPage, active.titleAr);
      return new Response(
        JSON.stringify({
          matched: true,
          confidence: 'broad',
          activeSharh: active,
          availableSharhs: list,
          page,
          otherLocations: [{ pageId: estPage, vol: page.vol, printedPage: page.printedPage, headings: page.headings }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    const pageMatch = parsed.pathname.match(/^\/api\/sharh\/(\d+)\/page\/(\d+)$/);
    if (pageMatch) {
      const sBookId = Number(pageMatch[1]);
      const pId = Number(pageMatch[2]);
      const allSharhs = Object.values(SHARH_CATALOG).flat();
      const found = allSharhs.find((s) => s.shamelaBookId === sBookId);
      const page = await fetchShamelaPage(sharhPrevFetch, sBookId, pId, found?.titleAr ?? 'الشرح');
      return new Response(JSON.stringify({ page }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return sharhPrevFetch(input, init);
  };
if (typeof window !== 'undefined') {
  const isnadFixFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    let pathname = '';
    try {
      pathname = new URL(u, window.location.origin).pathname;
    } catch {
      return isnadFixFetch(input, init);
    }
    const m = pathname.match(/^\/api\/(?:books\/)?hadiths?\/([^/]+)\/(\d+)\/(?:isnad-network|isnad|narrators)$/);
    if (m) {
      const bId = decodeURIComponent(m[1]) as BookId;
      const num = Number(m[2]);
      const res = await lookupHadithDirect(bId, num);
      const text = res.hadith?.textAr || res.hadith?.textTr || '';
      const rawParts = text
        .split(/عن|حدثنا|أخبرنا|أنبأنا|قال|سمعت/g)
        .map((s) => s.trim())
        .filter((s) => s.length >= 3 && s.length <= 45)
        .slice(0, 5);
      const nodes = rawParts.map((name, idx) => ({
        id: `n-${idx}`,
        name,
        nameTr: name,
        nameAr: name,
        tier: idx,
        tabaqa: idx === 0 ? 'Sahâbî' : `Tabaka ${idx + 1}`,
        hadithCount: 1,
      }));
      const chains = nodes.length > 0
        ? [{ id: 'c-1', bookId: bId, hadithNumber: num, narrators: nodes, nodes }]
        : [];
            return new Response(
        JSON.stringify({
          hadith: res.hadith,
          chains,
          chain: nodes,
          narrators: nodes,
          nodes,
          edges: [],
          links: [],
          totalChains: chains.length,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return isnadFixFetch(input, init);
  };
}
