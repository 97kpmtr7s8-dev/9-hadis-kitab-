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