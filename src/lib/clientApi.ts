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
    const sec = r.sectionNumber ?? 1;
    const rec: HadithRecord = { ...r, sectionNumber: sec };
    const it: IndexedItem = { record: rec, normText: norm(`${rec.textTr} ${rec.textAr ?? ''}`), normSection: norm(rec.sectionNameTr ?? '') };
    items.push(it);
    byNumber.set(rec.hadithNumber, it);
    const ex = secMap.get(sec);
    if (ex) ex.hadithCount += 1;
    else secMap.set(sec, { sectionNumber: sec, nameEn: rec.sectionName ?? '', nameTr: rec.sectionNameTr ?? 'Seçkin', hadithCount: 1, firstHadith: rec.hadithNumber, lastHadith: rec.hadithNumber });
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
}async function loadBook(origFetch: typeof window.fetch, id: BookId): Promise<ClientBookIndex> {
  const cached = bookIndices.get(id);
  if (cached?.loaded) return cached;
  const inflight = loadingMap.get(id);
  if (inflight) return inflight;

  const p = (async (): Promise<ClientBookIndex> => {
    const meta = BOOKS_BY_ID[id];
    const slug = meta?.apiSlug || id;
    if (id !== 'darimi' && id !== 'ahmad') {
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
}function jsonRes(payload: unknown, status = 200): Response {
  const body = JSON.stringify(payload);
  return {
    ok: status >= 200 && status < 300, status, statusText: status === 200 ? 'OK' : 'Error',
    headers: { get: (n: string) => (n.toLowerCase() === 'content-type' ? 'application/json' : null) },
    json: async () => JSON.parse(body), text: async () => body, clone: () => jsonRes(payload, status),
  } as unknown as Response;
}

export async function getBookSectionsDirect(bookId: BookId) {
  const idx = await loadBook(window.fetch.bind(window), bookId);
  return { sections: idx.sections, totalHadiths: idx.items.length };
}

export async function getSectionHadithsDirect(bookId: BookId, sectionNumber: number, page = 1, pageSize = 15) {
  const idx = await loadBook(window.fetch.bind(window), bookId);
  const all = idx.items.filter((it) => (it.record.sectionNumber ?? 0) === sectionNumber).map((it) => it.record);
  const total = all.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;
  return { results: all.slice(start, start + pageSize), total, totalPages };
}

export function installClientApiInterceptor(): void {
  if (typeof window === 'undefined' || (window as any).__kutubiApiReady) return;
  (window as any).__kutubiApiReady = true;
  const origFetch = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const raw = typeof input === 'string' ? input : (input as any)?.url || (input as any)?.href || '';
    const apiIdx = raw.indexOf('/api/');
    if (apiIdx === -1) return origFetch(input, init);
    const part = raw.slice(apiIdx);
    const qIdx = part.indexOf('?');
    const pathname = qIdx >= 0 ? part.slice(0, qIdx) : part;
    const query: Record<string, string> = {};
    if (qIdx >= 0) {
      for (const p of part.slice(qIdx + 1).split('&')) {
        const eq = p.indexOf('=');
        if (eq > 0) query[decodeURIComponent(p.slice(0, eq))] = decodeURIComponent(p.slice(eq + 1).replace(/\+/g, ' '));
      }
    }
    try {
      if (pathname === '/api/spotlight') {
        const i = Math.floor(Date.now() / 86400000) % SPOTLIGHT_HADITHS.length;
        return jsonRes({ daily: SPOTLIGHT_HADITHS[i], featured: SPOTLIGHT_HADITHS });
      }
      if (pathname === '/api/books') {
        const stats: BookStats[] = KUTUBI_TISA_BOOKS.map((b) => {
          const idx = bookIndices.get(b.id);
          return { id: b.id, indexedCount: idx?.items.length ?? 0, sectionCount: idx?.sections.length ?? defaultSections(b.id).length, loaded: Boolean(idx?.loaded), coverage: b.coverage };
        });
        return jsonRes({ books: KUTUBI_TISA_BOOKS, stats });
      }
      const hm = pathname.match(/^\/api\/hadith\/([a-z]+)\/(\d+)$/);
      if (hm) {
        const bid = hm[1] as BookId;
        const num = Number(hm[2]);
        const idx = await loadBook(origFetch, bid);
        const found = idx.byNumber.get(num);
        if (!found) return jsonRes({ error: 'Hadis bulunamadı.' }, 404);
        let textAr = found.record.textAr;
        if (!textAr) {
          const slug = BOOKS_BY_ID[bid]?.apiSlug || bid;
          const k = `${bid}:${num}`;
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
        return jsonRes({
          hadith: { ...found.record, textAr }, book: BOOKS_BY_ID[bid],
          prevNumber: pos > 0 ? idx.items[pos - 1].record.hadithNumber : null,
          nextNumber: pos >= 0 && pos < idx.items.length - 1 ? idx.items[pos + 1].record.hadithNumber : null,
        });
      }
      if (pathname === '/api/categories') {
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
        return jsonRes({
          totalIndexedHadiths: tot, totalClassifiedHadiths: cls,
          categories: HADITH_TAXONOMY.map((m) => ({
            id: m.id, order: m.order, title: m.title, arabicTitle: m.arabicTitle, description: m.description, count: mc.get(m.id) ?? 0,
            subCategories: m.subCategories.map((s) => ({ id: s.id, parentId: s.parentId, title: s.title, arabicTitle: s.arabicTitle, description: s.description, count: sc.get(s.id) ?? 0 })),
          })),
        });
      }
      const cm = pathname.match(/^\/api\/categories\/([^/]+)\/hadiths$/);
      if (cm) {
        const mainDef = MAIN_CATEGORIES_BY_ID[decodeURIComponent(cm[1])];
        if (!mainDef) return jsonRes({ error: 'Kategori bulunamadı.' }, 404);
        const subDef = query.sub ? SUBCATEGORIES_BY_ID[query.sub] : undefined;
        await Promise.all(ALL_BOOKS.map((id) => loadBook(origFetch, id)));
        const matched: HadithRecord[] = [];
        const bookCounts: Record<string, number> = {};
        for (const b of KUTUBI_TISA_BOOKS) {
          bookCounts[b.id] = 0;
          for (const it of bookIndices.get(b.id)?.items ?? []) {
            const hits = classifyHadithRecord(it.record, it.normText, b.id === 'ahmad' ? '' : it.normSection);
            const ok = subDef ? hits.some((h) => h.subCategoryId === subDef.id) : hits.some((h) => h.mainCategoryId === mainDef.id);
            if (!ok) continue;
            bookCounts[b.id] += 1;
            if (!query.book || query.book === 'all' || query.book === b.id) matched.push(it.record);
          }
        }
        const page = Math.max(1, Number(query.page ?? 1)), pageSize = Math.min(40, Math.max(5, Number(query.pageSize ?? 15)));
        const total = matched.length, totalPages = Math.max(1, Math.ceil(total / pageSize)), safePage = Math.min(page, totalPages);
        return jsonRes({ category: mainDef, subCategory: subDef, total, page: safePage, pageSize, totalPages, tookMs: 5, bookCounts, results: matched.slice((safePage - 1) * pageSize, safePage * pageSize) });
      }
      if (pathname === '/api/search') {
        const rawQ = (query.q ?? '').trim(), booksParam = (query.books ?? 'all').trim();
        const activeBooks: BookId[] = booksParam === 'all' || !booksParam ? ALL_BOOKS : (booksParam.split(',').filter((id) => id in BOOKS_BY_ID) as BookId[]);
        const loaded = await Promise.all(activeBooks.map((id) => loadBook(origFetch, id)));
        const nq = norm(rawQ), tokens = nq.split(' ').filter((t) => t.length >= 2), isNum = /^\d{1,5}$/.test(nq);
        const bookCounts: Record<string, number> = {}, allScored: HadithRecord[] = [], groupedBySource: any[] = [];
        for (const idx of loaded) {
          const meta = BOOKS_BY_ID[idx.id], hits: HadithRecord[] = [];
          for (const it of idx.items) {
            if (!nq) hits.push(it.record);
            else if (isNum && (it.record.hadithNumber === Number(nq) || Number(it.record.arabicNumber) === Number(nq))) hits.push(it.record);
            else if (tokens.length > 0 && tokens.every((t) => it.normText.includes(t))) hits.push(it.record);
          }
          bookCounts[idx.id] = hits.length;
          if (hits.length > 0) {
            allScored.push(...hits);
            groupedBySource.push({ bookId: idx.id, bookTitle: meta.title, citationPrefix: meta.citationPrefix, totalMatches: hits.length, results: hits.slice(0, 5) });
          }
        }
        const page = Math.max(1, Number(query.page ?? 1)), pageSize = Math.min(40, Math.max(5, Number(query.pageSize ?? 15)));
        const total = allScored.length, totalPages = Math.max(1, Math.ceil(total / pageSize)), safePage = Math.min(page, totalPages);
        return jsonRes({ query: rawQ, total, page: safePage, pageSize, totalPages, tookMs: 5, bookCounts, groupedBySource, results: allScored.slice((safePage - 1) * pageSize, safePage * pageSize) });
      }
      return jsonRes({ error: 'Desteklenmeyen istek.' }, 501);
    } catch (e) {
      return jsonRes({ error: e instanceof Error ? e.message : 'Hata' }, 500);
    }
  };
}
export async function getCategoriesDirect() {
  const origFetch = window.fetch.bind(window);
  await Promise.all(ALL_BOOKS.map((id) => loadBook(origFetch, id)));
  const mc = new Map<string, number>();
  const sc = new Map<string, number>();
  let tot = 0;
  let cls = 0;

  for (const b of KUTUBI_TISA_BOOKS) {
    for (const it of bookIndices.get(b.id)?.items ?? []) {
      tot += 1;
      const hits = classifyHadithRecord(
        it.record,
        it.normText,
        b.id === 'ahmad' ? '' : it.normSection,
      );
      if (!hits.length) continue;
      cls += 1;
      const seen = new Set<string>();
      for (const h of hits) {
        sc.set(h.subCategoryId, (sc.get(h.subCategoryId) ?? 0) + 1);
        if (!seen.has(h.mainCategoryId)) {
          seen.add(h.mainCategoryId);
          mc.set(h.mainCategoryId, (mc.get(h.mainCategoryId) ?? 0) + 1);
        }
      }
    }
  }

  return {
    totalIndexedHadiths: tot,
    totalClassifiedHadiths: cls,
    categories: HADITH_TAXONOMY.map((m) => ({
      id: m.id,
      order: m.order,
      title: m.title,
      arabicTitle: m.arabicTitle,
      description: m.description,
      count: mc.get(m.id) ?? 0,
      subCategories: m.subCategories.map((s) => ({
        id: s.id,
        parentId: s.parentId,
        title: s.title,
        arabicTitle: s.arabicTitle,
        description: s.description,
        count: sc.get(s.id) ?? 0,
      })),
    })),
  };
}

export async function getCategoryHadithsDirect(params: {
  categoryId: string;
  subId?: string;
  bookFilter?: string;
  page?: number;
  pageSize?: number;
}) {
  const origFetch = window.fetch.bind(window);
  const mainDef = MAIN_CATEGORIES_BY_ID[params.categoryId];
  if (!mainDef) throw new Error('Kategori bulunamadı.');
  const subDef = params.subId ? SUBCATEGORIES_BY_ID[params.subId] : undefined;

  await Promise.all(ALL_BOOKS.map((id) => loadBook(origFetch, id)));
  const matched: Array<{
    record: HadithRecord;
    score: number;
    matchedBy: any;
    subs: string[];
  }> = [];
  const bookCounts: Record<string, number> = {};

  for (const b of KUTUBI_TISA_BOOKS) {
    bookCounts[b.id] = 0;
    for (const it of bookIndices.get(b.id)?.items ?? []) {
      const hits = classifyHadithRecord(
        it.record,
        it.normText,
        b.id === 'ahmad' ? '' : it.normSection,
      );
      const rel = subDef
        ? hits.filter((h) => h.subCategoryId === subDef.id)
        : hits.filter((h) => h.mainCategoryId === mainDef.id);
      if (!rel.length) continue;
      bookCounts[b.id] += 1;
      if (!params.bookFilter || params.bookFilter === 'all' || params.bookFilter === b.id) {
        matched.push({
          record: it.record,
          score: Math.max(...rel.map((r) => r.score)),
          matchedBy: rel[0].matchedBy,
          subs: hits.map((h) => h.subCategoryId),
        });
      }
    }
  }

  matched.sort((a, b) => b.score - a.score);
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(40, Math.max(5, params.pageSize ?? 15));
  const total = matched.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);

  return {
    category: mainDef,
    subCategory: subDef,
    total,
    page: safePage,
    pageSize,
    totalPages,
    tookMs: 5,
    bookCounts,
    results: matched
      .slice((safePage - 1) * pageSize, safePage * pageSize)
      .map((m) => ({
        ...m.record,
        classificationScore: m.score,
        matchedBy: m.matchedBy,
        matchedSubCategories: m.subs,
      })),
  };
}
export async function getCategoriesDirect() {
  const origFetch = window.fetch.bind(window);
  await Promise.all(ALL_BOOKS.map((id) => loadBook(origFetch, id)));
  const mc = new Map<string, number>();
  const sc = new Map<string, number>();
  let tot = 0;
  let cls = 0;

  for (const b of KUTUBI_TISA_BOOKS) {
    for (const it of bookIndices.get(b.id)?.items ?? []) {
      tot += 1;
      const hits = classifyHadithRecord(
        it.record,
        it.normText,
        b.id === 'ahmad' ? '' : it.normSection,
      );
      if (!hits.length) continue;
      cls += 1;
      const seen = new Set<string>();
      for (const h of hits) {
        sc.set(h.subCategoryId, (sc.get(h.subCategoryId) ?? 0) + 1);
        if (!seen.has(h.mainCategoryId)) {
          seen.add(h.mainCategoryId);
          mc.set(h.mainCategoryId, (mc.get(h.mainCategoryId) ?? 0) + 1);
        }
      }
    }
  }

  return {
    totalIndexedHadiths: tot,
    totalClassifiedHadiths: cls,
    categories: HADITH_TAXONOMY.map((m) => ({
      id: m.id,
      order: m.order,
      title: m.title,
      arabicTitle: m.arabicTitle,
      description: m.description,
      count: mc.get(m.id) ?? 0,
      subCategories: m.subCategories.map((s) => ({
        id: s.id,
        parentId: s.parentId,
        title: s.title,
        arabicTitle: s.arabicTitle,
        description: s.description,
        count: sc.get(s.id) ?? 0,
      })),
    })),
  };
}

export async function getCategoryHadithsDirect(params: {
  categoryId: string;
  subId?: string;
  bookFilter?: string;
  page?: number;
  pageSize?: number;
}) {
  const origFetch = window.fetch.bind(window);
  const mainDef = MAIN_CATEGORIES_BY_ID[params.categoryId];
  if (!mainDef) throw new Error('Kategori bulunamadı.');
  const subDef = params.subId ? SUBCATEGORIES_BY_ID[params.subId] : undefined;

  await Promise.all(ALL_BOOKS.map((id) => loadBook(origFetch, id)));
  const matched: Array<{
    record: HadithRecord;
    score: number;
    matchedBy: any;
    subs: string[];
  }> = [];
  const bookCounts: Record<string, number> = {};

  for (const b of KUTUBI_TISA_BOOKS) {
    bookCounts[b.id] = 0;
    for (const it of bookIndices.get(b.id)?.items ?? []) {
      const hits = classifyHadithRecord(
        it.record,
        it.normText,
        b.id === 'ahmad' ? '' : it.normSection,
      );
      const rel = subDef
        ? hits.filter((h) => h.subCategoryId === subDef.id)
        : hits.filter((h) => h.mainCategoryId === mainDef.id);
      if (!rel.length) continue;
      bookCounts[b.id] += 1;
      if (!params.bookFilter || params.bookFilter === 'all' || params.bookFilter === b.id) {
        matched.push({
          record: it.record,
          score: Math.max(...rel.map((r) => r.score)),
          matchedBy: rel[0].matchedBy,
          subs: hits.map((h) => h.subCategoryId),
        });
      }
    }
  }

  matched.sort((a, b) => b.score - a.score);
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(40, Math.max(5, params.pageSize ?? 15));
  const total = matched.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);

  return {
    category: mainDef,
    subCategory: subDef,
    total,
    page: safePage,
    pageSize,
    totalPages,
    tookMs: 5,
    bookCounts,
    results: matched
      .slice((safePage - 1) * pageSize, safePage * pageSize)
      .map((m) => ({
        ...m.record,
        classificationScore: m.score,
        matchedBy: m.matchedBy,
        matchedSubCategories: m.subs,
      })),
  };
}