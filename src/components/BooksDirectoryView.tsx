import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, BookOpen, ChevronRight, Loader2, RefreshCw, Search } from 'lucide-react';
import {
  AHMAD_CHAPTERS,
  BUKHARI_SHAMELA_CHAPTERS,
  DARIMI_CHAPTERS,
  KUTUBI_TISA_BOOKS,
  MUSLIM_SHAMELA_CHAPTERS,
} from '../data/booksMeta.ts';
import type {
  BookId,
  BooksDataStatsResponse,
  BookSectionInfo,
  BookStats,
  HadithRecord,
} from '../types/hadith.ts';
import { BooksDataStatsDashboard } from './BooksDataStatsDashboard.tsx';
import { HadithCard } from './HadithCard.tsx';

interface BooksDirectoryViewProps {
  bookStats: BookStats[];
  bookmarkedIds: Set<string>;
  onToggleBookmark: (hadith: HadithRecord) => void;
  onOpenDetail: (hadith: HadithRecord) => void;
  onOpenIsnad?: (hadith: HadithRecord) => void;
  onCompare?: (hadith: HadithRecord) => void;
  onShare?: (hadith: HadithRecord) => void;
  onSearchInBook: (bookId: BookId) => void;
}

const ARCHIVAL_IMAGE_SRC = '/src/assets/images/archival_manuscript_library_1795514363417.jpg';

function getBuiltinSections(bookId: BookId): BookSectionInfo[] {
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

export const BooksDirectoryView: React.FC<BooksDirectoryViewProps> = ({
  bookStats,
  bookmarkedIds,
  onToggleBookmark,
  onOpenDetail,
  onOpenIsnad,
  onCompare,
  onShare,
  onSearchInBook,
}) => {
  const [selectedBookId, setSelectedBookId] = useState<BookId | null>(null);
  const [sections, setSections] = useState<BookSectionInfo[]>([]);
  const [sectionsLoading, setSectionsLoading] = useState(false);
  const [sectionFilter, setSectionFilter] = useState('');

  const [selectedSection, setSelectedSection] = useState<BookSectionInfo | null>(null);
  const [sectionHadiths, setSectionHadiths] = useState<HadithRecord[]>([]);
  const [hadithsLoading, setHadithsLoading] = useState(false);
  const [sectionPage, setSectionPage] = useState(1);
  const [sectionTotalPages, setSectionTotalPages] = useState(1);
  const [sectionTotal, setSectionTotal] = useState(0);
  const [imageError, setImageError] = useState(false);
  const [reloadingShamela, setReloadingShamela] = useState(false);
  const [shamelaReloadNote, setShamelaReloadNote] = useState<string | null>(null);

  const [dataStats, setDataStats] = useState<BooksDataStatsResponse | null>(null);
  const [dataStatsLoading, setDataStatsLoading] = useState(false);
  const [dataStatsError, setDataStatsError] = useState<string | null>(null);

  const fetchDataStats = useCallback(async () => {
    setDataStatsLoading(true);
    setDataStatsError(null);
    try {
      const res = await fetch('/api/books/data-stats');
      if (!res.ok) throw new Error('Veri istatistikleri alınamadı.');
      const payload = await res.json();
      setDataStats(payload as BooksDataStatsResponse);
    } catch {
      setDataStatsError(null);
    } finally {
      setDataStatsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDataStats();
  }, [fetchDataStats]);

  const dataStatsByBook = useMemo(
    () => new Map((dataStats?.books ?? []).map((b) => [b.id, b])),
    [dataStats],
  );

  const selectedBook = KUTUBI_TISA_BOOKS.find((b) => b.id === selectedBookId) ?? null;

  const isShamelaBook = selectedBookId === 'muslim' || selectedBookId === 'bukhari';
  const shamelaBookMeta =
    selectedBookId === 'bukhari'
      ? { id: 1681, label: 'Shamela.ws · Kitap 1681 (et-Tab‘atü’s-Sultâniyye / Bûlâk)' }
      : selectedBookId === 'muslim'
        ? { id: 1727, label: 'Shamela.ws · Kitap 1727 (Tahkîk: Muhammed Fuâd Abdülbâkî)' }
        : null;

  const handleReloadShamela = async () => {
    if (!selectedBookId || (selectedBookId !== 'muslim' && selectedBookId !== 'bukhari')) return;
    setReloadingShamela(true);
    setShamelaReloadNote(null);
    try {
      const builtin = getBuiltinSections(selectedBookId);
      if (builtin.length > 0) setSections(builtin);
      const secRes = await fetch(`/api/books/${selectedBookId}/sections`);
      if (secRes.ok) {
        const secData = await secRes.json();
        if (Array.isArray(secData.sections) && secData.sections.length > 0) {
          setSections(secData.sections);
        }
      }
      setShamelaReloadNote(
        `${shamelaBookMeta?.label} fihristi güncellendi.`,
      );
    } catch {
      setSections(getBuiltinSections(selectedBookId));
    } finally {
      setReloadingShamela(false);
    }
  };

  useEffect(() => {
    if (!selectedBookId) {
      setSections([]);
      setSelectedSection(null);
      return;
    }
    let cancelled = false;
    setSectionFilter('');
    setSelectedSection(null);

    const builtin = getBuiltinSections(selectedBookId);
    if (builtin.length > 0) {
      setSections(builtin);
      setSectionsLoading(false);
    } else {
      setSectionsLoading(true);
    }

    fetch(`/api/books/${selectedBookId}/sections`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data && Array.isArray(data.sections) && data.sections.length > 0) {
          setSections(data.sections);
        }
        setSectionsLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setSectionsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedBookId]);

  useEffect(() => {
    if (!selectedBookId || !selectedSection) return;
    let cancelled = false;
    setHadithsLoading(true);

    fetch(
      `/api/books/${selectedBookId}/sections/${selectedSection.sectionNumber}?page=${sectionPage}&pageSize=15`,
    )
      .then((res) => (res.ok ? res.json() : { results: [] }))
      .then((data) => {
        if (cancelled) return;
        setSectionHadiths(data.results ?? []);
        setSectionTotalPages(data.totalPages ?? 1);
        setSectionTotal(data.total ?? 0);
        setHadithsLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setSectionHadiths([]);
        setHadithsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedBookId, selectedSection, sectionPage]);

  const statsMap = new Map(bookStats.map((s) => [s.id, s]));

  // View 3: Hadiths inside a selected Chapter / Kitab
  if (selectedBook && selectedSection) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-5 dark:border-stone-800">
          <div>
            <button
              type="button"
              onClick={() => setSelectedSection(null)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 transition-colors hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{selectedBook.title} · Bab Fihristine Dön</span>
            </button>
            <h2 className="font-display mt-2 text-3xl font-semibold text-stone-900 dark:text-stone-100">
              {selectedSection.sectionNumber > 0 ? `${selectedSection.sectionNumber}. ` : ''}
              {selectedSection.nameTr}
            </h2>
            <p className="mt-1 text-xs text-stone-500 dark:text-stone-400 tabular-nums">
              {selectedBook.title} · Toplam {sectionTotal} rivayet · Hadis {selectedSection.firstHadith}–{selectedSection.lastHadith}
            </p>
          </div>
        </div>

        {hadithsLoading ? (
          <div className="flex items-center justify-center gap-2 py-20 text-sm text-stone-500 dark:text-stone-400">
            <Loader2 className="h-4 w-4 animate-spin text-[#14532D] dark:text-emerald-400" />
            <span>Bölüm hadisleri yükleniyor…</span>
          </div>
        ) : sectionHadiths.length === 0 ? (
          <div className="border border-stone-200 bg-white p-8 text-center text-sm text-stone-600 dark:border-stone-800 dark:bg-[#1B1A17] dark:text-stone-400">
            Bu bölümün metin verisi indirilirken bir gecikme oluştu. Üstteki “Bu Kitapta Ara” butonuyla doğrudan hadis numarası veya kelime arayabilirsiniz.
          </div>
        ) : (
          <>
            <div className="space-y-4">
              {sectionHadiths.map((hadith) => (
                <HadithCard
                  key={hadith.id}
                  hadith={hadith}
                  isBookmarked={bookmarkedIds.has(hadith.id)}
                  onToggleBookmark={onToggleBookmark}
                  onOpenDetail={onOpenDetail}
                  onOpenIsnad={onOpenIsnad}
                  onCompare={onCompare}
                  onShare={onShare}
                />
              ))}
            </div>

            {sectionTotalPages > 1 ? (
              <div className="flex items-center justify-between border-t border-stone-200 pt-5 dark:border-stone-800">
                <span className="text-xs text-stone-500 tabular-nums dark:text-stone-400">
                  Sayfa {sectionPage} / {sectionTotalPages}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={sectionPage <= 1}
                    onClick={() => setSectionPage((p) => Math.max(1, p - 1))}
                    className="rounded-md border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-40 dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-200"
                  >
                    Önceki
                  </button>
                  <button
                    type="button"
                    disabled={sectionPage >= sectionTotalPages}
                    onClick={() => setSectionPage((p) => Math.min(sectionTotalPages, p + 1))}
                    className="rounded-md border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-40 dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-200"
                  >
                    Sonraki
                  </button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </div>
    );
  }

  // View 2: Chapter / Kitab Index of a selected Book
  if (selectedBook) {
    const filteredSections = sections.filter((sec) => {
      if (!sectionFilter.trim()) return true;
      const q = sectionFilter.toLowerCase();
      return (
        sec.nameTr.toLowerCase().includes(q) ||
        sec.nameEn.toLowerCase().includes(q) ||
        String(sec.sectionNumber).includes(q)
      );
    });

    return (
      <div className="space-y-6">
        <div className="border-b border-stone-200 pb-6 dark:border-stone-800">
          <button
            type="button"
            onClick={() => setSelectedBookId(null)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 transition-colors hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Tüm Dokuz Kitaba Dön</span>
          </button>

          <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-arabic text-xl text-[#854D0E] dark:text-amber-400">
                {selectedBook.arabicTitle}
              </p>
              <h2 className="font-display mt-1 text-4xl font-semibold text-stone-900 dark:text-stone-100">
                {selectedBook.title}
              </h2>
              <p className="mt-1.5 text-sm text-stone-600 dark:text-stone-400">
                {selectedBook.author} ({selectedBook.authorDeathHijri} / {selectedBook.authorDeathGregorian})
              </p>
              {shamelaBookMeta ? (
                <p className="mt-1.5 text-xs text-[#14532D] dark:text-emerald-400">
                  Kaynak Nüsha: {shamelaBookMeta.label}
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isShamelaBook ? (
                <button
                  type="button"
                  onClick={handleReloadShamela}
                  disabled={reloadingShamela}
                  className="inline-flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 transition-colors hover:border-[#14532D]/40 hover:text-[#14532D] disabled:opacity-60 dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-200 dark:hover:text-emerald-400"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${reloadingShamela ? 'animate-spin' : ''}`} />
                  <span>{reloadingShamela ? 'Yenileniyor…' : 'Fihristi Yenile'}</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => onSearchInBook(selectedBook.id)}
                className="inline-flex items-center gap-2 rounded-lg bg-[#14532D] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#166534] dark:bg-emerald-800 dark:hover:bg-emerald-700"
              >
                <Search className="h-3.5 w-3.5" />
                <span>Bu Kitapta Ara</span>
              </button>
            </div>
          </div>
          {isShamelaBook && shamelaReloadNote ? (
            <p className="mt-3 text-xs font-medium text-[#14532D] dark:text-emerald-400">
              {shamelaReloadNote}
            </p>
          ) : null}
        </div>

        {/* Section filter */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h3 className="font-display text-2xl font-semibold text-stone-900 dark:text-stone-100">
            Kitâb ve Bâb Fihristi ({filteredSections.length})
          </h3>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={sectionFilter}
              onChange={(e) => setSectionFilter(e.target.value)}
              placeholder="Bölüm veya bab ara…"
              className="w-full rounded-md border border-stone-200 bg-white py-2 pl-9 pr-3 text-xs text-stone-900 placeholder:text-stone-400 focus:border-[#14532D] focus:outline-none dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-100"
            />
          </div>
        </div>

        {sectionsLoading ? (
          <div className="flex items-center justify-center gap-2 py-20 text-sm text-stone-500 dark:text-stone-400">
            <Loader2 className="h-4 w-4 animate-spin text-[#14532D] dark:text-emerald-400" />
            <span>{selectedBook.title} fihristi hazırlanıyor…</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-px border border-stone-200 bg-stone-200 sm:grid-cols-2 dark:border-stone-800 dark:bg-stone-800">
            {filteredSections.map((sec) => (
              <button
                key={sec.sectionNumber}
                type="button"
                onClick={() => {
                  setSelectedSection(sec);
                  setSectionPage(1);
                }}
                className="group flex items-center justify-between gap-4 bg-white px-5 py-4 text-left transition-colors hover:bg-[#FAF8F4] dark:bg-[#1B1A17] dark:hover:bg-[#22201C]"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-stone-900 group-hover:text-[#14532D] dark:text-stone-100 dark:group-hover:text-emerald-400">
                    <span className="mr-2 tabular-nums text-stone-400 dark:text-stone-500">
                      {String(sec.sectionNumber).padStart(2, '0')}.
                    </span>
                    <span>{sec.nameTr}</span>
                  </p>
                  <p className="mt-1 text-xs tabular-nums text-stone-500 dark:text-stone-400">
                    {sec.hadithCount > 0
                      ? `${sec.hadithCount} hadis · No: ${sec.firstHadith}–${sec.lastHadith}`
                      : sec.nameEn}
                  </p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-stone-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#14532D] dark:group-hover:text-emerald-400" />
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  // View 1: All Nine Books Editorial Catalog
  return (
    <div className="space-y-10">
      <section className="grid grid-cols-1 items-stretch gap-8 border-b border-stone-200 pb-10 lg:grid-cols-12 dark:border-stone-800">
        <div className="flex flex-col justify-between lg:col-span-7">
          <div>
            <p className="text-xs font-medium tracking-widest uppercase text-stone-500 dark:text-stone-400">
              Hadis Külliyatı Kataloğu · Kütüb-i Tis’a
            </p>
            <h1 className="font-display mt-3 text-4xl font-semibold leading-[1.12] text-stone-900 [text-wrap:balance] sm:text-5xl dark:text-stone-100">
              İslam geleneğinin dokuz temel hadis kaynağı
            </h1>
            <p className="mt-4 max-w-[62ch] text-[15px] leading-[1.75] text-stone-600 dark:text-stone-400">
              Kütüb-i Sitte’yi oluşturan altı temel eser ile İmam Mâlik’in Muvatta’ı, İmam Ahmed b. Hanbel’in Müsned’i ve İmam Dârimî’nin Sünen’inden oluşan dokuz eserlik temel hadis arşivi. Herhangi bir eseri seçerek bâb fihristini inceleyebilir veya doğrudan o kitap içinde arama yapabilirsiniz.
            </p>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-stone-200/80 pt-4 text-xs text-stone-500 dark:border-stone-800 dark:text-stone-400">
            <span>Sahîhayn (Buhârî · Müslim)</span>
            <span aria-hidden="true">·</span>
            <span>Sünen-i Erbaa (Ebû Dâvûd · Tirmizî · Nesâî · İbn Mâce)</span>
            <span aria-hidden="true">·</span>
            <span>Muvatta’ · Müsned · Dârimî</span>
          </div>
        </div>

        <figure className="lg:col-span-5">
          <div className="relative h-60 w-full overflow-hidden border border-stone-200 bg-stone-100 lg:h-full dark:border-stone-800 dark:bg-stone-900">
            {!imageError ? (
              <img
                src={ARCHIVAL_IMAGE_SRC}
                alt="Klasik ciltli hadis yazmaları ve kütüphane okuma masası"
                referrerPolicy="no-referrer"
                onError={() => setImageError(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-stone-100 to-stone-200 p-6 text-center dark:from-stone-900 dark:to-stone-800">
                <BookOpen className="h-8 w-8 text-[#14532D] dark:text-emerald-400" />
                <p className="font-display mt-3 text-xl font-semibold text-stone-800 dark:text-stone-200">
                  Kütüb-i Tis’a Arşivi
                </p>
              </div>
            )}
          </div>
          <figcaption className="mt-2 font-display text-xs italic text-stone-500 dark:text-stone-400">
            Klasik hadis külliyatı — Sahîh-i Buhârî ve Sahîh-i Müslim nüshaları
          </figcaption>
        </figure>
      </section>

      <BooksDataStatsDashboard
        data={dataStats}
        loading={dataStatsLoading}
        error={dataStatsError}
        onRetry={fetchDataStats}
        onSelectBook={(id) => {
          setSelectedBookId(id);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      <section aria-label="Dokuz kitap listesi">
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-2xl font-semibold text-stone-900 dark:text-stone-100">
            Dokuz Temel Eser Kataloğu
          </h2>
          <span className="text-xs text-stone-500 dark:text-stone-400">
            Bâb fihristini açmak veya eser içinde arama yapmak için bir kaynak seçin
          </span>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {KUTUBI_TISA_BOOKS.map((book) => {
            const stat = statsMap.get(book.id);
            const detailedStat = dataStatsByBook.get(book.id);
            const indexedCount = detailedStat?.indexedCount ?? stat?.indexedCount ?? 0;

            return (
              <article
                key={book.id}
                className="flex flex-col justify-between border border-stone-200/90 bg-white p-6 transition-colors hover:border-stone-300 dark:border-stone-800 dark:bg-[#1B1A17] dark:hover:border-stone-700"
              >
                <div>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-xs font-medium tabular-nums text-stone-400 dark:text-stone-500">
                      0{book.order} · {book.category}
                    </span>
                    <span
                      lang="ar"
                      dir="rtl"
                      className="font-arabic text-base text-[#854D0E] dark:text-amber-400"
                    >
                      {book.arabicTitle}
                    </span>
                  </div>

                  <h2 className="font-display mt-2.5 text-2xl font-semibold text-stone-900 dark:text-stone-100">
                    {book.title}
                  </h2>

                  <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                    {book.author} · {book.authorDeathHijri}
                  </p>

                  <p className="mt-3.5 text-sm leading-relaxed text-stone-600 dark:text-stone-300">
                    {book.description}
                  </p>
                </div>

                <div className="mt-6 border-t border-stone-100 pt-4 dark:border-stone-800">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 tabular-nums dark:text-stone-400">
                    <span>
                      {indexedCount > 0
                        ? `${indexedCount.toLocaleString('tr-TR')} hadis`
                        : book.traditionalCount}
                      {detailedStat && detailedStat.avgCharLength > 0
                        ? ` · Ort. ${detailedStat.avgCharLength.toLocaleString('tr-TR')} karakter`
                        : ''}
                    </span>
                    <span>
                      {book.coverage === 'full' ? 'Tam Metin' : 'Seçkin Arşiv'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedBookId(book.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#14532D] hover:underline underline-offset-4 dark:text-emerald-400"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>Bab Fihristini Aç</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onSearchInBook(book.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 transition-colors hover:text-stone-950 dark:text-stone-400 dark:hover:text-stone-100"
                    >
                      <Search className="h-3.5 w-3.5" />
                      <span>İçinde Ara</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
};