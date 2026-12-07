import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Layers,
  Loader2,
  SlidersHorizontal,
} from 'lucide-react';
import { KUTUBI_TISA_BOOKS } from '../data/booksMeta.ts';
import type {
  BookId,
  CategoriesTreeResponse,
  CategoryHadithsResponse,
  ClassificationMatchSource,
  HadithRecord,
  MainCategoryStats,
} from '../types/hadith.ts';
import { HadithCard } from './HadithCard.tsx';

interface TopicsViewProps {
  bookmarkedIds: Set<string>;
  onToggleBookmark: (hadith: HadithRecord) => void;
  onOpenDetail: (hadith: HadithRecord) => void;
  onOpenIsnad?: (hadith: HadithRecord) => void;
  onCompare?: (hadith: HadithRecord) => void;
  onShare?: (hadith: HadithRecord) => void;
  onSelectTopic: (query: string) => void;
  initialSelection?: { mainId: string; subId: string | null } | null;
  onConsumeInitialSelection?: () => void;
}

const MATCH_SOURCE_LABEL: Record<ClassificationMatchSource, string> = {
  karma: 'Bâb + Metin Eşleşmesi',
  bab: 'Kitâb / Bâb Tasnifi',
  metin: 'Metin ve Terim Analizi',
};

export const TopicsView: React.FC<TopicsViewProps> = ({
  bookmarkedIds,
  onToggleBookmark,
  onOpenDetail,
  onOpenIsnad,
  onCompare,
  onShare,
  initialSelection,
  onConsumeInitialSelection,
}) => {
  const [treeData, setTreeData] = useState<CategoriesTreeResponse | null>(null);
  const [loadingTree, setLoadingTree] = useState(true);
  const [treeError, setTreeError] = useState<string | null>(null);

  const [selectedMainId, setSelectedMainId] = useState<string | null>(
    initialSelection?.mainId ?? null,
  );
  const [selectedSubId, setSelectedSubId] = useState<string | null>(
    initialSelection?.subId ?? null,
  );
  const [selectedBook, setSelectedBook] = useState<BookId | 'all'>('all');
  const [sortMode, setSortMode] = useState<'relevance' | 'number'>('relevance');
  const [page, setPage] = useState(1);

  const [hadithData, setHadithData] = useState<CategoryHadithsResponse | null>(null);
  const [loadingHadiths, setLoadingHadiths] = useState(false);
  const [hadithError, setHadithError] = useState<string | null>(null);

  const [showAlgorithm, setShowAlgorithm] = useState(false);

  useEffect(() => {
    if (!initialSelection) return;
    setSelectedMainId(initialSelection.mainId);
    setSelectedSubId(initialSelection.subId);
    setSelectedBook('all');
    setSortMode('relevance');
    setPage(1);
    onConsumeInitialSelection?.();
  }, [initialSelection, onConsumeInitialSelection]);

  // Load 8-discipline × 31-subcategory taxonomy tree with live Kütüb-i Tis'a counts
  useEffect(() => {
    let cancelled = false;
    setLoadingTree(true);
    setTreeError(null);

    fetch('/api/categories')
      .then((res) => {
        if (!res.ok) throw new Error('Kategori ağacı yüklenemedi.');
        return res.json() as Promise<CategoriesTreeResponse>;
      })
      .then((data) => {
        if (!cancelled) {
          setTreeData(data);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setTreeError(err instanceof Error ? err.message : 'Kategori dizini yüklenemedi.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingTree(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const fetchCategoryHadiths = useCallback(
    async (
      mainId: string,
      subId: string | null,
      book: BookId | 'all',
      sort: 'relevance' | 'number',
      targetPage: number,
    ) => {
      setLoadingHadiths(true);
      setHadithError(null);

      try {
        const params = new URLSearchParams({
          page: String(targetPage),
          pageSize: '15',
          sort,
        });
        if (subId) params.set('sub', subId);
        if (book !== 'all') params.set('book', book);

        const res = await fetch(
          `/api/categories/${encodeURIComponent(mainId)}/hadiths?${params.toString()}`,
        );
        if (!res.ok) {
          throw new Error('Kategori hadisleri yüklenemedi.');
        }
        const data = (await res.json()) as CategoryHadithsResponse;
        setHadithData(data);
      } catch (err) {
        setHadithError(err instanceof Error ? err.message : 'Hadisler alınırken hata oluştu.');
      } finally {
        setLoadingHadiths(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!selectedMainId) return;
    fetchCategoryHadiths(selectedMainId, selectedSubId, selectedBook, sortMode, page);
  }, [selectedMainId, selectedSubId, selectedBook, sortMode, page, fetchCategoryHadiths]);

  const handleOpenCategory = (mainId: string, subId: string | null = null) => {
    setSelectedMainId(mainId);
    setSelectedSubId(subId);
    setSelectedBook('all');
    setSortMode('relevance');
    setPage(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleChangeSub = (subId: string | null) => {
    setSelectedSubId(subId);
    setSelectedBook('all');
    setPage(1);
  };

  const handleChangeBook = (book: BookId | 'all') => {
    setSelectedBook(book);
    setPage(1);
  };

  const activeMain: MainCategoryStats | undefined = treeData?.categories.find(
    (c) => c.id === selectedMainId,
  );

  // ==================== EXPLORER MODE (SELECTED CATEGORY) ====================
  if (selectedMainId && activeMain) {
    const activeSub = activeMain.subCategories.find((s) => s.id === selectedSubId);

    return (
      <div className="space-y-7">
        {/* Top return & breadcrumb bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-5 dark:border-stone-800">
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => {
                setSelectedMainId(null);
                setSelectedSubId(null);
                setHadithData(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 transition-colors hover:text-[#14532D] dark:text-stone-400 dark:hover:text-emerald-400"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tüm İlim Dallarına Dön</span>
            </button>

            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h1 className="font-display text-3xl font-semibold text-stone-900 dark:text-stone-100 sm:text-4xl">
                {activeSub ? activeSub.title : activeMain.title}
              </h1>
              <span
                lang="ar"
                dir="rtl"
                className="font-arabic text-xl text-[#854D0E] dark:text-amber-400"
              >
                {activeSub ? activeSub.arabicTitle : activeMain.arabicTitle}
              </span>
            </div>

            <p className="max-w-[68ch] text-sm leading-relaxed text-stone-600 dark:text-stone-400">
              {activeSub ? activeSub.description : activeMain.description}
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs text-stone-500 dark:text-stone-400">
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <label htmlFor="category-sort" className="sr-only">
              Sıralama ölçütü
            </label>
            <select
              id="category-sort"
              value={sortMode}
              onChange={(e) => {
                setSortMode(e.target.value as 'relevance' | 'number');
                setPage(1);
              }}
              className="h-9 border border-stone-300 bg-white px-3 text-xs font-medium text-stone-800 focus:border-[#14532D] focus:outline-none dark:border-stone-700 dark:bg-[#1B1A17] dark:text-stone-200"
            >
              <option value="relevance">Sınıflandırma Güvenine Göre</option>
              <option value="number">Kitap ve Hadis Numarasına Göre</option>
            </select>
          </div>
        </div>

        {/* 2-Column Archival Workspace */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[285px_minmax(0,1fr)]">
          {/* Left Sticky Index Rail */}
          <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
            {/* Sub-Categories Panel */}
            <div className="border border-stone-200/90 bg-white p-5 dark:border-stone-800 dark:bg-[#1B1A17]">
              <p className="text-[11px] font-semibold tracking-widest uppercase text-stone-500 dark:text-stone-400">
                Alt Başlıklar · {activeMain.title}
              </p>

              <nav className="mt-3 divide-y divide-stone-100 dark:divide-stone-800/80">
                <button
                  type="button"
                  onClick={() => handleChangeSub(null)}
                  className={`flex w-full items-center justify-between gap-2 py-2.5 text-left text-xs transition-colors ${
                    selectedSubId === null
                      ? 'font-semibold text-[#14532D] dark:text-emerald-400'
                      : 'text-stone-700 hover:text-stone-950 dark:text-stone-300 dark:hover:text-stone-100'
                  }`}
                >
                  <span>Tüm Alt Başlıklar</span>
                  <span className="tabular-nums text-[11px] text-stone-400 dark:text-stone-500">
                    {activeMain.count.toLocaleString('tr-TR')}
                  </span>
                </button>

                {activeMain.subCategories.map((sub) => {
                  const isActive = selectedSubId === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => handleChangeSub(sub.id)}
                      className={`flex w-full items-center justify-between gap-2 py-2.5 text-left text-xs transition-colors ${
                        isActive
                          ? 'font-semibold text-[#14532D] dark:text-emerald-400'
                          : 'text-stone-700 hover:text-stone-950 dark:text-stone-300 dark:hover:text-stone-100'
                      }`}
                    >
                      <span className="leading-snug">{sub.title}</span>
                      <span className="shrink-0 tabular-nums text-[11px] text-stone-400 dark:text-stone-500">
                        {sub.count.toLocaleString('tr-TR')}
                      </span>
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Book Filter Panel */}
            <div className="border border-stone-200/90 bg-white p-5 dark:border-stone-800 dark:bg-[#1B1A17]">
              <p className="text-[11px] font-semibold tracking-widest uppercase text-stone-500 dark:text-stone-400">
                Kaynak Kitap Filtresi
              </p>

              <div className="mt-3 divide-y divide-stone-100 dark:divide-stone-800/80">
                <button
                  type="button"
                  onClick={() => handleChangeBook('all')}
                  className={`flex w-full items-center justify-between gap-2 py-2 text-left text-xs transition-colors ${
                    selectedBook === 'all'
                      ? 'font-semibold text-[#14532D] dark:text-emerald-400'
                      : 'text-stone-700 hover:text-stone-950 dark:text-stone-300 dark:hover:text-stone-100'
                  }`}
                >
                  <span>Tüm Kütüb-i Tis’a (9 Kitap)</span>
                  <span className="tabular-nums text-[11px] text-stone-400 dark:text-stone-500">
                    {(
                      Object.values(hadithData?.bookCounts ?? {}).reduce((a, b) => a + b, 0) ||
                      activeSub?.count ||
                      activeMain.count
                    ).toLocaleString('tr-TR')}
                  </span>
                </button>

                {KUTUBI_TISA_BOOKS.map((book) => {
                  const count = hadithData?.bookCounts?.[book.id] ?? 0;
                  const isActive = selectedBook === book.id;
                  return (
                    <button
                      key={book.id}
                      type="button"
                      disabled={count === 0 && !loadingHadiths}
                      onClick={() => handleChangeBook(book.id)}
                      className={`flex w-full items-center justify-between gap-2 py-2 text-left text-xs transition-colors disabled:opacity-40 ${
                        isActive
                          ? 'font-semibold text-[#14532D] dark:text-emerald-400'
                          : 'text-stone-700 hover:text-stone-950 dark:text-stone-300 dark:hover:text-stone-100'
                      }`}
                    >
                      <span>{book.shortTitle}</span>
                      <span className="tabular-nums text-[11px] text-stone-400 dark:text-stone-500">
                        {count.toLocaleString('tr-TR')}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Main Discipline Switcher */}
            <div className="border border-stone-200/90 bg-white p-5 dark:border-stone-800 dark:bg-[#1B1A17]">
              <p className="text-[11px] font-semibold tracking-widest uppercase text-stone-500 dark:text-stone-400">
                Diğer İlim Dalları
              </p>
              <div className="mt-3 space-y-1.5">
                {treeData?.categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => handleOpenCategory(cat.id, null)}
                    className={`flex w-full items-center justify-between gap-2 py-1 text-left text-xs transition-colors ${
                      cat.id === selectedMainId
                        ? 'font-semibold text-[#14532D] dark:text-emerald-400'
                        : 'text-stone-600 hover:text-stone-950 dark:text-stone-400 dark:hover:text-stone-100'
                    }`}
                  >
                    <span>
                      {String(cat.order).padStart(2, '0')} · {cat.title}
                    </span>
                    <span className="tabular-nums text-[11px] text-stone-400 dark:text-stone-500">
                      {cat.count.toLocaleString('tr-TR')}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </aside>

          {/* Right Classified Hadiths Column */}
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3 text-xs text-stone-500 dark:border-stone-800 dark:text-stone-400">
              <span>
                {loadingHadiths ? (
                  'Rivayetler listeleniyor…'
                ) : (
                  <>
                    <strong className="font-semibold tabular-nums text-stone-800 dark:text-stone-200">
                      {(hadithData?.total ?? 0).toLocaleString('tr-TR')}
                    </strong>{' '}
                    sınıflandırılmış rivayet bulundu
                    {hadithData?.tookMs !== undefined ? ` (${hadithData.tookMs} ms)` : ''}
                  </>
                )}
              </span>
              {hadithData && hadithData.totalPages > 1 ? (
                <span className="tabular-nums">
                  Sayfa {hadithData.page} / {hadithData.totalPages}
                </span>
              ) : null}
            </div>

            {hadithError ? (
              <div className="border border-red-200 bg-red-50/70 p-6 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                {hadithError}
              </div>
            ) : loadingHadiths ? (
              <div className="flex items-center justify-center gap-2.5 border border-stone-200 bg-white py-20 text-sm text-stone-500 dark:border-stone-800 dark:bg-[#1B1A17] dark:text-stone-400">
                <Loader2 className="h-4 w-4 animate-spin text-[#14532D] dark:text-emerald-400" />
                <span>Seçili ilim dalındaki rivayetler derleniyor…</span>
              </div>
            ) : hadithData && hadithData.results.length === 0 ? (
              <div className="border border-stone-200 bg-white p-10 text-center text-sm text-stone-500 dark:border-stone-800 dark:bg-[#1B1A17] dark:text-stone-400">
                Seçilen kaynak kitap filtresinde bu kategoriye ait rivayet bulunamadı.
              </div>
            ) : (
              <div className="space-y-4">
                {hadithData?.results.map((hadith) => (
                  <div key={hadith.id} className="space-y-1">
                    {hadith.matchedBy ? (
                      <div className="flex items-center justify-between px-1 text-[11px] text-stone-500 dark:text-stone-400">
                        <span>
                          Tasnif Kaynağı:{' '}
                          <span className="font-medium text-stone-700 dark:text-stone-300">
                            {MATCH_SOURCE_LABEL[hadith.matchedBy]}
                          </span>
                        </span>
                        {hadith.classificationScore ? (
                          <span className="tabular-nums text-stone-400 dark:text-stone-500">
                            Güven Puanı: {hadith.classificationScore}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                    <HadithCard
                      hadith={hadith}
                      isBookmarked={bookmarkedIds.has(hadith.id)}
                      onToggleBookmark={onToggleBookmark}
                      onOpenDetail={onOpenDetail}
                      onOpenIsnad={onOpenIsnad}
                      onCompare={onCompare}
                      onShare={onShare}
                    />
                  </div>
                ))}
              </div>
            )}

            {/* Pagination */}
            {hadithData && hadithData.totalPages > 1 ? (
              <div className="flex items-center justify-between border-t border-stone-200 pt-5 dark:border-stone-800">
                <button
                  type="button"
                  disabled={page <= 1 || loadingHadiths}
                  onClick={() => {
                    setPage((p) => Math.max(1, p - 1));
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="inline-flex h-9 items-center gap-1.5 border border-stone-300 bg-white px-3.5 text-xs font-medium text-stone-700 transition-colors hover:border-stone-400 hover:text-stone-950 disabled:opacity-40 dark:border-stone-700 dark:bg-[#1B1A17] dark:text-stone-300"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Önceki</span>
                </button>

                <span className="text-xs tabular-nums text-stone-500 dark:text-stone-400">
                  Sayfa {hadithData.page} / {hadithData.totalPages}
                </span>

                <button
                  type="button"
                  disabled={page >= hadithData.totalPages || loadingHadiths}
                  onClick={() => {
                    setPage((p) => Math.min(hadithData.totalPages, p + 1));
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="inline-flex h-9 items-center gap-1.5 border border-stone-300 bg-white px-3.5 text-xs font-medium text-stone-700 transition-colors hover:border-stone-400 hover:text-stone-950 disabled:opacity-40 dark:border-stone-700 dark:bg-[#1B1A17] dark:text-stone-300"
                >
                  <span>Sonraki</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  // ==================== OVERVIEW MODE (8-DISCIPLINE TAXONOMY TREE) ====================
  return (
    <div className="space-y-8">
      <div className="border-b border-stone-200 pb-6 dark:border-stone-800">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium tracking-widest uppercase text-stone-500 dark:text-stone-400">
              Mevzûî Tasnif · 8 Ana İlim Dalı ve 31 Alt Kategori
            </p>
            <h1 className="font-display mt-2 text-4xl font-semibold text-stone-900 [text-wrap:balance] dark:text-stone-100">
              İslami İlimlere Göre Kütüb-i Tis’a Tasnifi
            </h1>
            <p className="mt-2.5 max-w-[68ch] text-sm leading-relaxed text-stone-600 dark:text-stone-400">
              Dokuz temel hadis kitabındaki rivayetler; klasik Kitâb/Bâb yapısı ile Türkçe ve harekeli Arapça metin analizi birlikte işletilerek akaid, ibadet, muâmelât, ahlak, tefsir, siyer ve ilim başlıkları altında sistematik olarak sınıflandırılmıştır.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowAlgorithm((v) => !v)}
            className="inline-flex h-9 items-center gap-2 border border-stone-300 bg-white px-3.5 text-xs font-medium text-stone-700 transition-colors hover:border-[#14532D] hover:text-[#14532D] dark:border-stone-700 dark:bg-[#1B1A17] dark:text-stone-300 dark:hover:border-emerald-500 dark:hover:text-emerald-400"
          >
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sınıflandırma Algoritması</span>
            {showAlgorithm ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        {treeData ? (
          <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-stone-500 dark:text-stone-400">
            <span>
              Taranan Külliyat:{' '}
              <strong className="font-semibold tabular-nums text-stone-800 dark:text-stone-200">
                {treeData.totalIndexedHadiths.toLocaleString('tr-TR')} hadis
              </strong>
            </span>
            <span aria-hidden="true" className="text-stone-300 dark:text-stone-700">
              ·
            </span>
            <span>
              Kategorize Edilen:{' '}
              <strong className="font-semibold tabular-nums text-[#14532D] dark:text-emerald-400">
                {treeData.totalClassifiedHadiths.toLocaleString('tr-TR')} rivayet
              </strong>
            </span>
            <span aria-hidden="true" className="text-stone-300 dark:text-stone-700">
              ·
            </span>
            <span>Çoklu Etiketli (Multi-Label) Ters İndeks</span>
          </div>
        ) : null}

        {/* Collapsible Algorithm Specification Panel */}
        {showAlgorithm ? (
          <div className="mt-6 border border-stone-200 bg-[#F4F1EA]/70 p-6 dark:border-stone-800 dark:bg-[#161512]">
            <h2 className="font-display text-xl font-semibold text-stone-900 dark:text-stone-100">
              Çok Sinyalli Hadis Sınıflandırma ve Listeleme Algoritması
            </h2>
            <p className="mt-1.5 max-w-[76ch] text-xs leading-relaxed text-stone-600 dark:text-stone-400">
              Kütüb-i Tis’a’da Buhârî, Müslim, Sünenler, Muvatta’ ve Dârimî konu (bâb) esaslı; Müsned-i Ahmed b. Hanbel ise sahâbî (müsned) esaslı tasnif edildiğinden algoritma her iki yapı için karma bir puanlama boru hattı uygular:
            </p>

            <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-3">
              <div className="border-t border-stone-300/80 pt-3 dark:border-stone-700">
                <p className="text-[11px] font-semibold tracking-wider uppercase text-[#14532D] dark:text-emerald-400">
                  1. Aşama · Yapısal Bâb Sinyali (+60)
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                  Konulu eserlerde hadisin Kitâb/Bâb başlığı normalize edilir ve 31 alt kategorinin klasik bâb kurallarıyla eşleştirilir. Müsned-i Ahmed’de sahâbî adları konu sinyali yerine kullanılmaz.
                </p>
              </div>

              <div className="border-t border-stone-300/80 pt-3 dark:border-stone-700">
                <p className="text-[11px] font-semibold tracking-wider uppercase text-[#14532D] dark:text-emerald-400">
                  2. Aşama · Türkçe & Arapça Metin (+14/terim)
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                  Türkçe tercüme ve harekelerden arındırılmış Arapça metin üzerinde her ilim dalının çekirdek terim sözlüğü taranır; seçkin etiketler (+45) eklenir ve eşik değeri (≥24) aşan tüm alt başlıklar atanır.
                </p>
              </div>

              <div className="border-t border-stone-300/80 pt-3 dark:border-stone-700">
                <p className="text-[11px] font-semibold tracking-wider uppercase text-[#14532D] dark:text-emerald-400">
                  3. Aşama · Ters İndeks ve Sıralama
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                  Her ana ve alt kategori için ön-hesaplanmış ters indeks oluşturulur. Listeleme sırası: <span className="font-medium text-stone-800 dark:text-stone-200">(Güven Puanı ↓, Kitap Sırası ↑, Hadis No ↑)</span> kuralıyla milisaniyeler içinde sayfalanır.
                </p>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {treeError ? (
        <div className="border border-red-200 bg-red-50/70 p-6 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          {treeError}
        </div>
      ) : loadingTree ? (
        <div className="flex items-center justify-center gap-2.5 border border-stone-200 bg-white py-24 text-sm text-stone-500 dark:border-stone-800 dark:bg-[#1B1A17] dark:text-stone-400">
          <Loader2 className="h-4 w-4 animate-spin text-[#14532D] dark:text-emerald-400" />
          <span>Kütüb-i Tis’a kategorileri ve rivayet dağılımı hesaplanıyor…</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {treeData?.categories.map((cat) => (
            <section
              key={cat.id}
              className="flex flex-col justify-between border border-stone-200/90 bg-white p-6 transition-colors hover:border-stone-300 dark:border-stone-800 dark:bg-[#1B1A17] dark:hover:border-stone-700"
            >
              <div>
                <div className="flex items-baseline justify-between gap-3">
                  <div className="flex items-baseline gap-2.5">
                    <span className="text-xs font-medium tabular-nums text-stone-400 dark:text-stone-500">
                      {String(cat.order).padStart(2, '0')}
                    </span>
                    <span className="text-xs tabular-nums text-[#14532D] font-medium dark:text-emerald-400">
                      {cat.count.toLocaleString('tr-TR')} rivayet
                    </span>
                  </div>
                  <span
                    lang="ar"
                    dir="rtl"
                    className="font-arabic text-lg text-[#854D0E] dark:text-amber-400"
                  >
                    {cat.arabicTitle}
                  </span>
                </div>

                <h2 className="font-display mt-2 text-2xl font-semibold text-stone-900 dark:text-stone-100">
                  {cat.title}
                </h2>

                <p className="mt-1.5 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
                  {cat.description}
                </p>

                {/* Sub-categories index list */}
                <div className="mt-5 divide-y divide-stone-100 border-t border-stone-100 dark:divide-stone-800/80 dark:border-stone-800/80">
                  {cat.subCategories.map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => handleOpenCategory(cat.id, sub.id)}
                      className="group flex w-full items-center justify-between gap-3 py-2.5 text-left transition-colors hover:text-[#14532D] dark:hover:text-emerald-400"
                    >
                      <span className="text-[13px] font-medium text-stone-800 group-hover:text-[#14532D] dark:text-stone-200 dark:group-hover:text-emerald-400">
                        {sub.title}
                      </span>
                      <span className="shrink-0 text-xs tabular-nums text-stone-400 group-hover:text-[#14532D] dark:text-stone-500 dark:group-hover:text-emerald-400">
                        {sub.count.toLocaleString('tr-TR')}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-stone-100 pt-4 dark:border-stone-800">
                <span className="text-[11px] text-stone-400 dark:text-stone-500">
                  {cat.subCategories.length} alt kategori
                </span>
                <button
                  type="button"
                  onClick={() => handleOpenCategory(cat.id, null)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#14532D] transition-colors hover:text-[#166534] dark:text-emerald-400 dark:hover:text-emerald-300"
                >
                  <span>Ana Başlıktaki Tüm Hadisleri Listele</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
