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
import type { BookId, BookSectionInfo, BookStats, HadithGrade, HadithRecord } from '../types/hadith.ts';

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
const arabicCache = new Map<string, { textAr?: string; grades?: HadithGrade[] }>();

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
}

async function loadBook(origFetch: typeof window.fetch, id: BookId): Promise<ClientBookIndex> {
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
        byNumber