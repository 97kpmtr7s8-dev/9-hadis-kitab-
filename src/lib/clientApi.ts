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
        if (t.startsWith('"1"')) return t;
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
      const line = lines[i];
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
export async function getBookSectionsDirect(bookId: BookId) {
  const idx = await loadBook(window.fetch.bind(window), bookId);
  return { sections: idx.sections, totalHadiths: idx.items.length };
}

export async function getSectionHadithsDirect(bookId: BookId, sectionNumber: number, page = 1, pageSize = 15) {
  const idx = await loadBook(window.fetch.bind(window), bookId);
  let all: HadithRecord[];
  if (bookId === 'ahmad') {
    const ch = AHMAD_CHAPTERS.find((c) => c.id === sectionNumber);
    all = ch
      ? idx.items
          .filter((it) => it.record.hadithNumber >= ch.firstHadith && it.record.hadithNumber <= ch.lastHadith)
          .map((it) => ({ ...it.record, sectionNumber: ch.id, sectionName: ch.ar, sectionNameTr: ch.tr }))
      : [];
  } else {
    all = idx.items.filter((it) => (it.record.sectionNumber ?? 0) === sectionNumber).map((it) => it.record);
  }
  const total = all.length, totalPages = Math.max(1, Math.ceil(total / pageSize)), safePage = Math.min(page, totalPages);
  return { results: all.slice((safePage - 1) * pageSize, safePage * pageSize), total, totalPages };
}export async function getCategoriesDirect() {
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
    totalIndexedHadiths: tot, totalClassifiedHadiths: cls,
    categories: HADITH_TAXONOMY.map((m) => ({
      id: m.id, order: m.order, title: m.title, arabicTitle: m.arabicTitle, description: m.description, count: mc.get(m.id) ?? 0,
      subCategories: m.subCategories.map((s) => ({ id: s.id, parentId: s.parentId, title: s.title, arabicTitle: s.arabicTitle, description: s.description, count: sc.get(s.id) ?? 0 })),
    })),
  };
}

export async function getCategoryHadithsDirect(params: { categoryId: string; subId?: string; bookFilter?: string; page?: number; pageSize?: number }) {
  const origFetch = window.fetch.bind(window);
  const mainDef = MAIN_CATEGORIES_BY_ID[params.categoryId];
  if (!mainDef) throw new Error('Kategori bulunamadı.');
  const subDef = params.subId ? SUBCATEGORIES_BY_ID[params.subId] : undefined;
  await Promise.all(ALL_BOOKS.map((id) => loadBook(origFetch, id)));
  const matched: any[] = [], bookCounts: Record<string, number> = {};
  for (const b of KUTUBI_TISA_BOOKS) {
    bookCounts[b.id] = 0;
    for (const it of bookIndices.get(b.id)?.items ?? []) {
      const hits = classifyHadithRecord(it.record, it.normText, b.id === 'ahmad' ? '' : it.normSection);
      const rel = subDef ? hits.filter((h) => h.subCategoryId === subDef.id) : hits.filter((h) => h.mainCategoryId === mainDef.id);
      if (!rel.length) continue;
      bookCounts[b.id] += 1;
      if (!params.bookFilter || params.bookFilter === 'all' || params.bookFilter === b.id) {
        matched.push({ ...it.record, classificationScore: Math.max(...rel.map((r) => r.score)), matchedBy: rel[0].matchedBy, matchedSubCategories: hits.map((h) => h.subCategoryId) });
      }
    }
  }
  const page = Math.max(1, params.page ?? 1), pageSize = Math.min(40, Math.max(5, params.pageSize ?? 15));
  const total = matched.length, totalPages = Math.max(1, Math.ceil(total / pageSize)), safePage = Math.min(page, totalPages);
  return { category: mainDef, subCategory: subDef, total, page: safePage, pageSize, totalPages, tookMs: 5, bookCounts, results: matched.slice((safePage - 1) * pageSize, safePage * pageSize) };
}

export async function getHadithDetailDirect(bookId: BookId, num: number) {
  const origFetch = window.fetch.bind(window);
  const idx = await loadBook(origFetch, bookId);
  const found = idx.byNumber.get(num);
  if (!found) throw new Error('Hadis bulunamadı.');
  let textAr = found.record.textAr;
  if (!textAr) {
    const slug = BOOKS_BY_ID[bookId]?.apiSlug || bookId, k = `${bookId}:${num}`;
    if (arabicCache.has(k)) textAr = arabicCache.get(k)!.textAr;
    else {
      try {
        const d = await getJson(origFetch, [`https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-${slug}/${num}.min.json`]);
        textAr = d.hadiths?.[0]?.text?.trim();
        if (textAr) arabicCache.set(k, { textAr });
      } catch { /* ignore */ }
    }
  }
  const pos = idx.items.findIndex((it) => it.record.hadithNumber === num);
  return { hadith: { ...found.record, textAr }, book: BOOKS_BY_ID[bookId], prevNumber: pos > 0 ? idx.items[pos - 1].record.hadithNumber : null, nextNumber: pos >= 0 && pos < idx.items.length - 1 ? idx.items[pos + 1].record.hadithNumber : null };
}export async function searchHadithsDirect(
  rawQ: string,
  page = 1,
  pageSize = 15,
  booksParam = 'all',
  options?: { mode?: 'all' | 'exact' | 'number'; sort?: 'relevance' | 'number'; narrator?: string; topic?: string; perBookLimit?: number },
) {
  const startedAt = Date.now(), origFetch = window.fetch.bind(window);
  const activeBooks: BookId[] = booksParam === 'all' || !booksParam ? ALL_BOOKS : (booksParam.split(',').filter((id) => id in BOOKS_BY_ID) as BookId[]);
  const nq = norm(rawQ);
  const refMatch = nq.match(/^(?:sahih\s*i\s*|sunen\s*i\s*|camiu\s*t\s*|musned\s*i\s*|imam\s*)?(buhari|bukhari|muslim|ebu\s*davud|abudawud|tirmizi|nesai|ibn\s*mace|ibnmajah|malik|muvatta|ahmed|musned|darimi)\s+(\d{1,5})$/);
  const aliasMap: Record<string, BookId> = {
    buhari: 'bukhari', bukhari: 'bukhari', muslim: 'muslim', 'ebu davud': 'abudawud', abudawud: 'abudawud',
    tirmizi: 'tirmidhi', nesai: 'nasai', 'ibn mace': 'ibnmajah', ibnmajah: 'ibnmajah',
    malik: 'malik', muvatta: 'malik', ahmed: 'ahmad', musned: 'ahmad', darimi: 'darimi',
  };
  const parsedBook = refMatch ? aliasMap[refMatch[1].replace(/\s+/g, ' ')] : undefined;
  const parsedNum = refMatch ? Number(refMatch[2]) : /^\d{1,5}$/.test(nq) ? Number(nq) : undefined;
  const targetBooks = parsedBook ? [parsedBook] : activeBooks;
  const loaded = await Promise.all(targetBooks.map((id) => loadBook(origFetch, id)));

  const mode = options?.mode ?? 'all', sort = options?.sort ?? 'relevance', perBookLimit = options?.perBookLimit ?? 5;
  const normNar = norm(options?.narrator ?? ''), topicId = (options?.topic ?? '').trim();
  const tokens = nq.split(' ').filter((t) => t.length >= 2);
  const bookCounts: Record<string, number> = {};
  for (const b of KUTUBI_TISA_BOOKS) bookCounts[b.id] = 0;

  const allScored: Array<{ record: HadithRecord; score: number }> = [], groupedBySource: any[] = [];
  for (const idx of loaded) {
    const meta = BOOKS_BY_ID[idx.id], matches: Array<{ record: HadithRecord; score: number }> = [];
    for (const it of idx.items) {
      if (normNar && !it.normText.includes(normNar)) continue;
      if (topicId) {
        const hits = classifyHadithRecord(it.record, it.normText, idx.id === 'ahmad' ? '' : it.normSection);
        if (!hits.some((h) => h.mainCategoryId === topicId || h.subCategoryId === topicId)) continue;
      }
      let score = 0;
      if (!nq) score = 1;
      else if (mode === 'number' || parsedNum !== undefined) {
        const tNum = parsedNum ?? Number(nq);
        if (it.record.hadithNumber === tNum || Number(it.record.arabicNumber) === tNum) score = 100;
      } else if (mode === 'exact') {
        if (it.normText.includes(nq)) score = 50;
      } else if (tokens.length > 0) {
        let cnt = 0;
        for (const t of tokens) if (it.normText.includes(t)) cnt += 1;
        if (cnt === tokens.length) score = 20 + cnt * 5 + (it.normText.includes(nq) ? 15 : 0);
      }
      if (score > 0) matches.push({ record: it.record, score });
    }
    if (sort === 'number') matches.sort((a, b) => a.record.hadithNumber - b.record.hadithNumber);
    else matches.sort((a, b) => b.score - a.score || a.record.hadithNumber - b.record.hadithNumber);
    bookCounts[idx.id] = matches.length;
    if (matches.length > 0) {
      allScored.push(...matches);
      groupedBySource.push({ bookId: idx.id, bookTitle: meta.title, citationPrefix: meta.citationPrefix, totalMatches: matches.length, results: matches.slice(0, perBookLimit).map((m) => m.record) });
    }
  }
  if (sort === 'number') allScored.sort((a, b) => BOOKS_BY_ID[a.record.bookId].order - BOOKS_BY_ID[b.record.bookId].order || a.record.hadithNumber - b.record.hadithNumber);
  else allScored.sort((a, b) => b.score - a.score || BOOKS_BY_ID[a.record.bookId].order - BOOKS_BY_ID[b.record.bookId].order);

  const total = allScored.length, totalPages = Math.max(1, Math.ceil(total / pageSize)), safePage = Math.min(page, totalPages);
  return {
    query: rawQ, total, page: safePage, pageSize, totalPages, tookMs: Date.now() - startedAt, bookCounts, groupedBySource,
    results: allScored.slice((safePage - 1) * pageSize, safePage * pageSize).map((m) => m.record),
    appliedFilters: { resolvedNarratorName: options?.narrator || undefined, resolvedTopicTitle: topicId ? (MAIN_CATEGORIES_BY_ID[topicId]?.title ?? SUBCATEGORIES_BY_ID[topicId]?.title) : undefined },
  };
}const STOP_WORDS = new Set(['ve', 'ile', 'bir', 'bu', 'su', 'o', 'da', 'de', 'ki', 'mi', 'mu', 'icin', 'gibi', 'kadar', 'daha', 'en', 'her', 'hic', 'cok', 'az', 'var', 'yok', 'olan', 'olarak', 'oldu', 'olur', 'dedi', 'buyurdu', 'resulullah', 'allah', 'hz', 'rivayet', 'gore', 'bize', 'onun', 'ona', 'onu']);

export async function getHadithVariantsDirect(bookId: BookId, hadithNumber: number, includeSameBook = false) {
  const startedAt = Date.now(), origFetch = window.fetch.bind(window);
  await Promise.all(ALL_BOOKS.map((id) => loadBook(origFetch, id)));
  const srcItem = bookIndices.get(bookId)?.byNumber.get(hadithNumber);
  if (!srcItem) throw new Error('Referans hadis bulunamadı.');
  const srcTerms = Array.from(new Set(srcItem.normText.split(' ').filter((w) => w.length >= 4 && !STOP_WORDS.has(w) && !/^\d+$/.test(w))));
  const srcSet = new Set(srcTerms);
  const variants: any[] = [], bookCounts: Record<string, number> = {};
  for (const b of KUTUBI_TISA_BOOKS) {
    bookCounts[b.id] = 0;
    if (!includeSameBook && b.id === bookId) continue;
    for (const it of bookIndices.get(b.id)?.items ?? []) {
      if (b.id === bookId && it.record.hadithNumber === hadithNumber) continue;
      const candTerms = Array.from(new Set(it.normText.split(' ').filter((w) => w.length >= 4 && !STOP_WORDS.has(w) && !/^\d+$/.test(w))));
      const shared = candTerms.filter((t) => srcSet.has(t));
      if (shared.length < 2) continue;
      const sim = Math.min(99, Math.round((shared.length / (new Set([...srcTerms, ...candTerms]).size || 1)) * 180));
      if (sim < 22) continue;
      bookCounts[b.id] += 1;
      variants.push({ hadith: it.record, similarityPct: sim, matchType: sim >= 48 ? 'lafzi' : 'manevi', sharedTerms: shared.slice(0, 8) });
    }
  }
  variants.sort((a, b) => b.similarityPct - a.similarityPct);
  const top = variants.slice(0, 40);
  return { sourceHadith: srcItem.record, totalVariants: top.length, tookMs: Date.now() - startedAt, bookCounts, variants: top };
}

const TOP_NARRATORS = [
  { id: 'abu-hurayrah', nameTr: 'Ebû Hüreyre (r.a.)', nameAr: 'أبو هريرة رضي الله عنه', group: 'muksirun', deathHijri: 'v. 58', roleNote: 'En çok hadis rivayet eden sahâbî; Suffe ashabından.', aliases: ['ebu hureyre', 'abu hurayrah', 'أبو هريرة', 'ابي هريرة'] },
  { id: 'ibn-umar', nameTr: 'Abdullah b. Ömer (r.a.)', nameAr: 'عبد الله بن عمر رضي الله عنهما', group: 'muksirun', deathHijri: 'v. 73', roleNote: 'Medine fıkhının ve sünnete bağlılığın öncü sahâbîsi.', aliases: ['ibn omer', 'abdullah b omer', 'ibn umar', 'ابن عمر', 'عبد الله بن عمر'] },
  { id: 'anas', nameTr: 'Enes b. Mâlik (r.a.)', nameAr: 'أنس بن مالك رضي الله عنه', group: 'muksirun', deathHijri: 'v. 93', roleNote: 'On yıl boyunca Hz. Peygamber’in hizmetinde bulunan sahâbî.', aliases: ['enes b malik', 'enes', 'anas', 'أنس بن مالك', 'أنس'] },
  { id: 'aisha', nameTr: 'Hz. Âişe (r.anhâ)', nameAr: 'عائشة أم المؤمنين رضي الله عنها', group: 'muksirun', deathHijri: 'v. 58', roleNote: 'Müminlerin annesi; fıkıh ve ev içi sünnetin en büyük râvîsi.', aliases: ['aise', 'aisha', 'عائشة'] },
  { id: 'ibn-abbas', nameTr: 'Abdullah b. Abbâs (r.a.)', nameAr: 'عبد الله بن عباس رضي الله عنهما', group: 'muksirun', deathHijri: 'v. 68', roleNote: 'Tercümânü’l-Kur’ân ve Hibrü’l-Ümme lakaplı sahâbî.', aliases: ['ibn abbas', 'abdullah b abbas', 'ابن عباس', 'عبد الله بن عباس'] },
  { id: 'jabir', nameTr: 'Câbir b. Abdullah (r.a.)', nameAr: 'جابر بن عبد الله رضي الله عنهما', group: 'muksirun', deathHijri: 'v. 78', roleNote: 'Mescid-i Nebevî’de ilim halkası kuran Medineli sahâbî.', aliases: ['cabir b abdullah', 'cabir', 'jabir', 'جابر بن عبد الله', 'جابر'] },
  { id: 'abu-said', nameTr: 'Ebû Saîd el-Hudrî (r.a.)', nameAr: 'أبو سعيد الخدري رضي الله عنه', group: 'muksirun', deathHijri: 'v. 74', roleNote: 'Ensâr’ın önde gelen fakih ve müftü sahâbîlerinden.', aliases: ['ebu said', 'abu said', 'أبو سعيد', 'أبي سعيد'] },
  { id: 'ibn-masud', nameTr: 'Abdullah b. Mes‘ûd (r.a.)', nameAr: 'عبد الله بن مسعود رضي الله عنه', group: 'diger', deathHijri: 'v. 32', roleNote: 'Kûfe fıkıh ve kıraat ekolünün kurucu sahâbîsi.', aliases: ['ibn mesud', 'abdullah b mesud', 'ibn masud', 'ابن مسعود', 'عبد الله بن مسعود'] },
  { id: 'ali', nameTr: 'Ali b. Ebî Tâlib (r.a.)', nameAr: 'علي بن أبي طالب رضي الله عنه', group: 'hulefa', deathHijri: 'v. 40', roleNote: 'Dördüncü halife; yargı ve ilim derinliğiyle meşhur.', aliases: ['ali b ebi talib', 'hz ali', 'ali ibn abi talib', 'علي بن أبي طالب'] },
  { id: 'umar', nameTr: 'Ömer b. el-Hattâb (r.a.)', nameAr: 'عمر بن الخطاب رضي الله عنه', group: 'hulefa', deathHijri: 'v. 23', roleNote: 'İkinci halife; niyet hadisi ve devlet hukuku rivayetleri.', aliases: ['omer b hattab', 'hz omer', 'umar ibn al khattab', 'عمر بن الخطاب'] },
  { id: 'abu-bakr', nameTr: 'Ebû Bekir es-Sıddîk (r.a.)', nameAr: 'أبو بكر الصديق رضي الله عنه', group: 'hulefa', deathHijri: 'v. 13', roleNote: 'İlk halife; rivayette titizliğiyle tanınan sıddîk sahâbî.', aliases: ['ebu bekir', 'abu bakr', 'أبو بكر', 'أبي بكر'] },
  { id: 'uthman', nameTr: 'Osmân b. Affân (r.a.)', nameAr: 'عثمان بن عفان رضي الله عنه', group: 'hulefa', deathHijri: 'v. 35', roleNote: 'Üçüncü halife; abdest ve Kur’ân hizmetleriyle meşhur.', aliases: ['osman b affan', 'hz osman', 'uthman', 'عثمان بن عفان'] },
  { id: 'umm-salamah', nameTr: 'Ümmü Seleme (r.anhâ)', nameAr: 'أم سلمة رضي الله عنها', group: 'hanim', deathHijri: 'v. 62', roleNote: 'Müminlerin annesi; aile ve ibadet ahkâmında önemli râvî.', aliases: ['ummu seleme', 'umm salamah', 'أم سلمة'] },
  { id: 'abu-musa', nameTr: 'Ebû Mûsâ el-Eş‘arî (r.a.)', nameAr: 'أبو موسى الأشعري رضي الله عنه', group: 'diger', deathHijri: 'v. 44', roleNote: 'Basra ve Kûfe’de ilim yayan kıraat ve fıkıh âlimi sahâbî.', aliases: ['ebu musa', 'abu musa', 'أبو موسى', 'أبي موسى'] },
  { id: 'bara', nameTr: 'Berâ b. Âzib (r.a.)', nameAr: 'البراء بن عازب رضي الله عنهما', group: 'diger', deathHijri: 'v. 72', roleNote: 'Namaz ve gazveler hakkında çok sayıda rivayeti bulunan sahâbî.', aliases: ['bera b azib', 'bara', 'البراء بن عازب'] },
  { id: 'abu-dharr', nameTr: 'Ebû Zer el-Gıfârî (r.a.)', nameAr: 'أبو ذر الغفاري رضي الله عنه', group: 'diger', deathHijri: 'v. 32', roleNote: 'Zühd, ahlak ve tevhid rivayetleriyle tanınan sahâbî.', aliases: ['ebu zer', 'abu dharr', 'أبو ذر', 'أبي ذر'] },
];export async function getNarratorStatsDirect() {
  const origFetch = window.fetch.bind(window);
  await Promise.all(ALL_BOOKS.map((id) => loadBook(origFetch, id)));
  const bookTotals: Record<string, number> = {}, bookAttributedTotals: Record<string, number> = {};
  for (const b of KUTUBI_TISA_BOOKS) { bookTotals[b.id] = 0; bookAttributedTotals[b.id] = 0; }
  const countsByNarrator = new Map<string, Record<string, number>>();
  for (const n of TOP_NARRATORS) {
    const rec: Record<string, number> = {};
    for (const b of KUTUBI_TISA_BOOKS) rec[b.id] = 0;
    countsByNarrator.set(n.id, rec);
  }
  let totalIndexedHadiths = 0, totalAttributedHadiths = 0;
  for (const b of KUTUBI_TISA_BOOKS) {
    const items = bookIndices.get(b.id)?.items ?? [];
    bookTotals[b.id] = items.length;
    totalIndexedHadiths += items.length;
    for (const it of items) {
      let matchedAny = false;
      for (const n of TOP_NARRATORS) {
        if (n.aliases.some((al) => it.normText.includes(al) || (it.record.textAr ?? '').includes(al))) {
          countsByNarrator.get(n.id)![b.id] += 1;
          matchedAny = true;
        }
      }
      if (matchedAny) { bookAttributedTotals[b.id] += 1; totalAttributedHadiths += 1; }
    }
  }
  const narrators = TOP_NARRATORS.map((n) => {
    const byBook = countsByNarrator.get(n.id)!;
    return { ...n, totalCount: Object.values(byBook).reduce((a, b) => a + b, 0), byBook };
  }).sort((a, b) => b.totalCount - a.totalCount);
  return { totalIndexedHadiths, totalAttributedHadiths, attributionCoveragePct: totalIndexedHadiths > 0 ? Math.round((totalAttributedHadiths / totalIndexedHadiths) * 1000) / 10 : 0, bookTotals, bookAttributedTotals, narrators };
}

export async function getNarratorHadithsDirect(narratorId: string, bookFilter: BookId | 'all' = 'all', page = 1, pageSize = 10) {
  const origFetch = window.fetch.bind(window);
  await Promise.all(ALL_BOOKS.map((id) => loadBook(origFetch, id)));
  const def = TOP_NARRATORS.find((n) => n.id === narratorId) ?? TOP_NARRATORS[0];
  const bookCounts: Record<string, number> = {}, allMatched: HadithRecord[] = [];
  for (const b of KUTUBI_TISA_BOOKS) {
    bookCounts[b.id] = 0;
    for (const it of bookIndices.get(b.id)?.items ?? []) {
      if (!def.aliases.some((al) => it.normText.includes(al) || (it.record.textAr ?? '').includes(al))) continue;
      bookCounts[b.id] += 1;
      if (bookFilter === 'all' || bookFilter === b.id) allMatched.push(it.record);
    }
  }
  const totalCount = Object.values(bookCounts).reduce((a, b) => a + b, 0), total = allMatched.length, totalPages = Math.max(1, Math.ceil(total / pageSize)), safePage = Math.min(page, totalPages);
  return { narrator: { ...def, totalCount, byBook: bookCounts }, bookCounts, total, page: safePage, pageSize, totalPages, results: allMatched.slice((safePage - 1) * pageSize, safePage * pageSize) };
}

export async function getQuizQuestionDirect(mode: 'mixed' | 'book' | 'narrator' = 'mixed', excludeIds: string[] = []) {
  const origFetch = window.fetch.bind(window);
  await Promise.all(ALL_BOOKS.map((id) => loadBook(origFetch, id)));
  const excludeSet = new Set(excludeIds);
  const allPool: HadithRecord[] = [];
  for (const b of KUTUBI_TISA_BOOKS) {
    for (const it of bookIndices.get(b.id)?.items ?? []) {
      if (!excludeSet.has(it.record.id) && it.record.textTr && it.record.textTr.length >= 25) allPool.push(it.record);
    }
  }
  const pool = allPool.length > 0 ? allPool : CURATED_HADITHS;
  const findNarrator = (h: HadithRecord) => {
    const low = norm(`${h.textTr} ${h.narrator ?? ''}`);
    return TOP_NARRATORS.find((n) => n.aliases.some((al) => low.includes(al) || (h.textAr ?? '').includes(al)));
  };
  let qType: 'book' | 'narrator' = mode === 'mixed' ? (Math.random() < 0.5 ? 'book' : 'narrator') : mode;
  let chosen = pool[Math.floor(Math.random() * pool.length)];
  let matchedNar = findNarrator(chosen);
  if (qType === 'narrator' && !matchedNar) {
    const narPool = pool.filter((h) => Boolean(findNarrator(h)));
    if (narPool.length > 0) { chosen = narPool[Math.floor(Math.random() * narPool.length)]; matchedNar = findNarrator(chosen); }
    else qType = 'book';
  }
  const bookMeta = BOOKS_BY_ID[chosen.bookId];
  let promptTitle = '', promptTextTr = chosen.textTr, matnWasTrimmed = false, hintText = '', correctChoiceId = '';
  let choices: Array<{ id: string; label: string; arabicLabel?: string; sublabel?: string }> = [];
  if (qType === 'book') {
    promptTitle = 'Bu hadis Kütüb-i Tis’a’nın hangi temel kaynağında yer almaktadır?';
    hintText = `Müellifi ${bookMeta.author} (${bookMeta.authorDeathHijri}) olan "${bookMeta.category}" grubundaki eserlerden biridir.`;
    correctChoiceId = chosen.bookId;
    const others = KUTUBI_TISA_BOOKS.filter((b) => b.id !== chosen.bookId).sort(() => Math.random() - 0.5).slice(0, 3);
    choices = [bookMeta, ...others].sort(() => Math.random() - 0.5).map((b) => ({ id: b.id, label: b.title, arabicLabel: b.arabicTitle, sublabel: `${b.author} · ${b.category}` }));
  } else {
    const nar = matchedNar!;
    promptTitle = 'Bu rivayeti Hz. Peygamber’den (s.a.v.) nakleden sahâbî râvî kimdir?';
    hintText = `Vefatı ${nar.deathHijri}. ${nar.roleNote}`;
    correctChoiceId = nar.id;
    const colonIdx = chosen.textTr.indexOf(':');
    if (colonIdx > 0 && colonIdx < 90) { promptTextTr = chosen.textTr.slice(colonIdx + 1).trim(); matnWasTrimmed = true; }
    const others = TOP_NARRATORS.filter((n) => n.id !== nar.id).sort(() => Math.random() - 0.5).slice(0, 3);
    choices = [nar, ...others].sort(() => Math.random() - 0.5).map((n) => ({ id: n.id, label: n.nameTr, arabicLabel: n.nameAr, sublabel: `Vefat: ${n.deathHijri}` }));
  }
  return {
    questionId: `${chosen.id}:${Date.now()}`, type: qType, promptTitle, promptTextTr,
    promptTextAr: qType === 'book' ? chosen.textAr : undefined, hintText, correctChoiceId, choices, hadith: chosen,
    explanation: { citation: `${bookMeta.citationPrefix}, Hadis No: ${chosen.hadithNumber}`, narratorNameTr: matchedNar?.nameTr, fullTextTr: chosen.textTr, matnWasTrimmed },
  };
}

export function installClientApiInterceptor(): void {
  if (typeof window === 'undefined' || (window as any).__kutubiApiReady) return;
  (window as any).__kutubiApiReady = true;
}
