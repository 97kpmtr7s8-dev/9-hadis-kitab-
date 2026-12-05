import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BarChart3,
  Loader2,
  RefreshCw,
  Table2,
} from 'lucide-react';
import type {
  BookDataStatItem,
  BookId,
  BooksDataStatsResponse,
  BookTextBasis,
} from '../types/hadith.ts';

interface BooksDataStatsDashboardProps {
  data: BooksDataStatsResponse | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onSelectBook: (bookId: BookId) => void;
}

type ViewMode = 'both' | 'chart' | 'table';
type LengthUnit = 'chars' | 'words';
type SortKey =
  | 'order'
  | 'indexedCount'
  | 'sectionCount'
  | 'avgCharLength'
  | 'avgWordCount'
  | 'medianCharLength';

function computeNiceMax(value: number): number {
  if (value <= 0) return 10;
  const magnitude = Math.pow(10, Math.floor(Math.log10(value)));
  const normalized = value / magnitude;
  let niceNormalized: number;
  if (normalized <= 1.2) niceNormalized = 1.2;
  else if (normalized <= 1.5) niceNormalized = 1.5;
  else if (normalized <= 2) niceNormalized = 2;
  else if (normalized <= 2.5) niceNormalized = 2.5;
  else if (normalized <= 3) niceNormalized = 3;
  else if (normalized <= 4) niceNormalized = 4;
  else if (normalized <= 5) niceNormalized = 5;
  else if (normalized <= 6) niceNormalized = 6;
  else if (normalized <= 8) niceNormalized = 8;
  else niceNormalized = 10;
  return Math.ceil(niceNormalized * magnitude);
}

function formatAxisTick(value: number): string {
  if (value >= 10000) return `${(value / 1000).toFixed(0)} B`;
  if (value >= 1000) {
    const k = value / 1000;
    return Number.isInteger(k) ? `${k} B` : `${k.toFixed(1).replace('.', ',')} B`;
  }
  return value.toLocaleString('tr-TR');
}

function formatTextBasis(basis: BookTextBasis): string {
  if (basis === 'ar') return 'Arapça asıl metin';
  if (basis === 'mixed') return 'Türkçe ve Arapça';
  return 'Türkçe tercüme';
}

export const BooksDataStatsDashboard: React.FC<BooksDataStatsDashboardProps> = ({
  data,
  loading,
  error,
  onRetry,
  onSelectBook,
}) => {
  const [viewMode, setViewMode] = useState<ViewMode>('both');
  const [lengthUnit, setLengthUnit] = useState<LengthUnit>('chars');
  const [sortKey, setSortKey] = useState<SortKey>('order');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [hoveredBookId, setHoveredBookId] = useState<BookId | null>(null);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'order' ? 'asc' : 'desc');
    }
  };

  const sortedBooks = useMemo<BookDataStatItem[]>(() => {
    if (!data) return [];
    const list = [...data.books];
    list.sort((a, b) => {
      const diff = a[sortKey] - b[sortKey];
      return sortDir === 'asc' ? diff : -diff;
    });
    return list;
  }, [data, sortKey, sortDir]);

  const countSortedBooks = useMemo<BookDataStatItem[]>(() => {
    if (!data) return [];
    return [...data.books].sort((a, b) => b.indexedCount - a.indexedCount);
  }, [data]);

  const lengthSortedBooks = useMemo<BookDataStatItem[]>(() => {
    if (!data) return [];
    return [...data.books].sort((a, b) => {
      const va = lengthUnit === 'chars' ? a.avgCharLength : a.avgWordCount;
      const vb = lengthUnit === 'chars' ? b.avgCharLength : b.avgWordCount;
      return vb - va;
    });
  }, [data, lengthUnit]);

  const countAxisMax = useMemo(() => {
    const rawMax = countSortedBooks[0]?.indexedCount ?? 0;
    return computeNiceMax(rawMax);
  }, [countSortedBooks]);

  const lengthAxisMax = useMemo(() => {
    const first = lengthSortedBooks[0];
    const rawMax = first
      ? lengthUnit === 'chars'
        ? first.avgCharLength
        : first.avgWordCount
      : 0;
    return computeNiceMax(rawMax);
  }, [lengthSortedBooks, lengthUnit]);

  const countTicks = useMemo(
    () => [0, 0.25, 0.5, 0.75, 1].map((r) => Math.round(countAxisMax * r)),
    [countAxisMax],
  );

  const lengthTicks = useMemo(
    () => [0, 0.25, 0.5, 0.75, 1].map((r) => Math.round(lengthAxisMax * r)),
    [lengthAxisMax],
  );

  const booksById = useMemo(() => {
    const map = new Map<BookId, BookDataStatItem>();
    data?.books.forEach((b) => map.set(b.id, b));
    return map;
  }, [data]);

  const largestBook = data ? booksById.get(data.largestBookId) : undefined;
  const longestAvgBook = data ? booksById.get(data.longestAvgBookId) : undefined;

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="h-3 w-3 opacity-45" aria-hidden="true" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
    ) : (
      <ArrowDown className="h-3 w-3 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
    );
  };

  return (
    <section
      aria-labelledby="veri-istatistikleri-baslik"
      className="border border-stone-200/90 bg-white dark:border-stone-800 dark:bg-[#1B1A17]"
    >
      {/* Dashboard Header & Controls */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-stone-200/90 px-6 py-5 dark:border-stone-800">
        <div>
          <p className="text-xs font-medium tracking-widest uppercase text-stone-500 dark:text-stone-400">
            Külliyat Özeti · Dokuz Kaynak Analizi
          </p>
          <h2
            id="veri-istatistikleri-baslik"
            className="font-display mt-1.5 text-3xl font-semibold leading-tight text-stone-900 dark:text-stone-100"
          >
            Veri İstatistikleri
          </h2>
          <p className="mt-1 max-w-[65ch] text-xs leading-relaxed text-stone-600 dark:text-stone-400">
            Her bir hadis kaynağındaki dizinlenmiş rivayet sayısını ve ortalama hadis metni uzunluğunu karşılaştırmalı olarak inceleyin. Bir kaynağa tıklayarak bâb fihristini açabilirsiniz.
          </p>
        </div>

        {/* Interactive Toolbar Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          {viewMode !== 'table' ? (
            <div
              role="group"
              aria-label="Uzunluk birimi"
              className="inline-flex items-center rounded-md border border-stone-200 bg-stone-100/80 p-0.5 dark:border-stone-700 dark:bg-[#141311]"
            >
              <button
                type="button"
                onClick={() => setLengthUnit('chars')}
                className={`rounded px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  lengthUnit === 'chars'
                    ? 'bg-white text-stone-900 shadow-xs dark:bg-stone-800 dark:text-stone-100'
                    : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                }`}
              >
                Karakter
              </button>
              <button
                type="button"
                onClick={() => setLengthUnit('words')}
                className={`rounded px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  lengthUnit === 'words'
                    ? 'bg-white text-stone-900 shadow-xs dark:bg-stone-800 dark:text-stone-100'
                    : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                }`}
              >
                Kelime
              </button>
            </div>
          ) : null}

          <div
            role="group"
            aria-label="Görünüm kipi"
            className="inline-flex items-center rounded-md border border-stone-200 bg-stone-100/80 p-0.5 dark:border-stone-700 dark:bg-[#141311]"
          >
            <button
              type="button"
              onClick={() => setViewMode('both')}
              className={`rounded px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                viewMode === 'both'
                  ? 'bg-white text-stone-900 shadow-xs dark:bg-stone-800 dark:text-stone-100'
                  : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
              }`}
            >
              Grafik ve Tablo
            </button>
            <button
              type="button"
              onClick={() => setViewMode('chart')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                viewMode === 'chart'
                  ? 'bg-white text-stone-900 shadow-xs dark:bg-stone-800 dark:text-stone-100'
                  : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Grafik</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                viewMode === 'table'
                  ? 'bg-white text-stone-900 shadow-xs dark:bg-stone-800 dark:text-stone-100'
                  : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tablo</span>
            </button>
          </div>
        </div>
      </div>

      {/* Loading State */}
      {loading && !data ? (
        <div className="flex flex-col items-center justify-center gap-2.5 px-6 py-14 text-center">
          <Loader2 className="h-5 w-5 animate-spin text-[#14532D] dark:text-emerald-400" />
          <p className="text-sm font-medium text-stone-800 dark:text-stone-200">
            Dokuz kitabın veri istatistikleri hesaplanıyor…
          </p>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Tüm kaynak eserlerdeki dizinlenen hadis sayıları ve metin uzunlukları taranıyor.
          </p>
        </div>
      ) : error && !data ? (
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-8">
          <div>
            <p className="text-sm font-medium text-red-800 dark:text-red-300">
              Veri istatistikleri yüklenemedi
            </p>
            <p className="mt-0.5 text-xs text-stone-600 dark:text-stone-400">{error}</p>
          </div>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Tekrar Dene</span>
          </button>
        </div>
      ) : data ? (
        <div>
          {/* 4-Metric Hairline Summary Strip (Zero Pills, Strict Tabular Numerals) */}
          <dl className="grid grid-cols-2 divide-y divide-stone-200/80 border-b border-stone-200/90 sm:grid-cols-4 sm:divide-x sm:divide-y-0 dark:divide-stone-800 dark:border-stone-800">
            <div className="px-6 py-4">
              <dt className="text-xs text-stone-500 dark:text-stone-400">Toplam Dizinlenen</dt>
              <dd className="font-display mt-1 text-2xl font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                {data.totalIndexedHadiths.toLocaleString('tr-TR')}
              </dd>
              <p className="mt-0.5 text-[11px] tabular-nums text-stone-500 dark:text-stone-400">
                9 eser · {data.totalSections.toLocaleString('tr-TR')} kitâb / bâb
              </p>
            </div>

            <div className="px-6 py-4">
              <dt className="text-xs text-stone-500 dark:text-stone-400">
                Külliyat Ortalama Uzunluk
              </dt>
              <dd className="font-display mt-1 text-2xl font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                {data.weightedAvgCharLength.toLocaleString('tr-TR')}{' '}
                <span className="font-sans text-xs font-normal text-stone-500 dark:text-stone-400">
                  karakter
                </span>
              </dd>
              <p className="mt-0.5 text-[11px] tabular-nums text-stone-500 dark:text-stone-400">
                Ortalama {data.weightedAvgWordCount.toLocaleString('tr-TR')} kelime / hadis
              </p>
            </div>

            <div className="px-6 py-4">
              <dt className="text-xs text-stone-500 dark:text-stone-400">En Geniş Kaynak</dt>
              <dd className="font-display mt-1 truncate text-2xl font-semibold text-stone-900 dark:text-stone-100">
                {largestBook?.shortTitle ?? '—'}
              </dd>
              <p className="mt-0.5 text-[11px] tabular-nums text-stone-500 dark:text-stone-400">
                {largestBook
                  ? `${largestBook.indexedCount.toLocaleString('tr-TR')} hadis (%${largestBook.sharePct.toLocaleString('tr-TR')})`
                  : '—'}
              </p>
            </div>

            <div className="px-6 py-4">
              <dt className="text-xs text-stone-500 dark:text-stone-400">
                En Uzun Ortalama Metin
              </dt>
              <dd className="font-display mt-1 truncate text-2xl font-semibold text-stone-900 dark:text-stone-100">
                {longestAvgBook?.shortTitle ?? '—'}
              </dd>
              <p className="mt-0.5 text-[11px] tabular-nums text-stone-500 dark:text-stone-400">
                {longestAvgBook
                  ? `${longestAvgBook.avgCharLength.toLocaleString('tr-TR')} karakter · ${longestAvgBook.avgWordCount.toLocaleString('tr-TR')} kelime`
                  : '—'}
              </p>
            </div>
          </dl>

          {/* Dual Comparative Bar Charts */}
          {viewMode === 'both' || viewMode === 'chart' ? (
            <div className="grid grid-cols-1 divide-y divide-stone-200/80 border-b border-stone-200/90 lg:grid-cols-2 lg:divide-x lg:divide-y-0 dark:divide-stone-800 dark:border-stone-800">
              {/* Chart 1: Indexed Hadith Count per Book */}
              <div className="p-6">
                <div className="mb-4 flex items-baseline justify-between gap-2">
                  <div>
                    <h3 className="font-display text-xl font-semibold text-stone-900 dark:text-stone-100">
                      Kaynaklara Göre Dizinlenen Hadis Sayısı
                    </h3>
                    <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                      Kayıt hacmine göre büyükten küçüğe sıralı
                    </p>
                  </div>
                  <span className="text-[11px] tabular-nums text-stone-400 dark:text-stone-500">
                    Adet
                  </span>
                </div>

                <div className="relative space-y-2.5">
                  {countSortedBooks.map((book) => {
                    const widthPct =
                      countAxisMax > 0
                        ? Math.max(1.5, (book.indexedCount / countAxisMax) * 100)
                        : 0;
                    const isHighlighted = hoveredBookId === book.id;

                    return (
                      <button
                        key={book.id}
                        type="button"
                        onClick={() => onSelectBook(book.id)}
                        onMouseEnter={() => setHoveredBookId(book.id)}
                        onMouseLeave={() => setHoveredBookId(null)}
                        onFocus={() => setHoveredBookId(book.id)}
                        onBlur={() => setHoveredBookId(null)}
                        className={`group grid w-full grid-cols-[118px_1fr_76px] items-center gap-3 rounded px-1.5 py-1 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] ${
                          isHighlighted
                            ? 'bg-[#FAF8F4] dark:bg-[#24221E]'
                            : 'hover:bg-[#FAF8F4]/80 dark:hover:bg-[#24221E]/70'
                        }`}
                      >
                        <span className="truncate text-xs font-medium text-stone-800 group-hover:text-[#14532D] dark:text-stone-200 dark:group-hover:text-emerald-400">
                          {book.shortTitle}
                        </span>

                        <div className="relative h-5 w-full bg-stone-100 dark:bg-stone-800/80">
                          {/* Subtle vertical gridlines */}
                          {[25, 50, 75].map((pct) => (
                            <span
                              key={pct}
                              aria-hidden="true"
                              style={{ left: `${pct}%` }}
                              className="pointer-events-none absolute inset-y-0 w-px bg-stone-200/70 dark:bg-stone-700/50"
                            />
                          ))}
                          <div
                            style={{ width: `${widthPct}%` }}
                            className={`relative h-full transition-opacity ${
                              hoveredBookId && !isHighlighted
                                ? 'bg-[#14532D]/50 dark:bg-emerald-700/50'
                                : 'bg-[#14532D] dark:bg-emerald-600'
                            }`}
                          />
                        </div>

                        <span className="text-right text-xs font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                          {book.indexedCount.toLocaleString('tr-TR')}
                        </span>
                      </button>
                    );
                  })}

                  {/* X-axis ticks */}
                  <div className="grid grid-cols-[118px_1fr_76px] items-center gap-3 px-1.5 pt-1">
                    <span />
                    <div className="flex items-center justify-between border-t border-stone-200 pt-1.5 text-[10px] tabular-nums text-stone-400 dark:border-stone-800 dark:text-stone-500">
                      {countTicks.map((tick, idx) => (
                        <span key={idx}>{formatAxisTick(tick)}</span>
                      ))}
                    </div>
                    <span />
                  </div>
                </div>
              </div>

              {/* Chart 2: Average Hadith Text Length per Book */}
              <div className="p-6">
                <div className="mb-4 flex items-baseline justify-between gap-2">
                  <div>
                    <h3 className="font-display text-xl font-semibold text-stone-900 dark:text-stone-100">
                      Ortalama Hadis Metni Uzunluğu
                    </h3>
                    <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                      {lengthUnit === 'chars'
                        ? 'Rivayet başına ortalama karakter sayısı (uzundan kısaya)'
                        : 'Rivayet başına ortalama kelime sayısı (uzundan kısaya)'}
                    </p>
                  </div>
                  <span className="text-[11px] tabular-nums text-stone-400 dark:text-stone-500">
                    {lengthUnit === 'chars' ? 'Karakter' : 'Kelime'}
                  </span>
                </div>

                <div className="relative space-y-2.5">
                  {lengthSortedBooks.map((book) => {
                    const metricValue =
                      lengthUnit === 'chars' ? book.avgCharLength : book.avgWordCount;
                    const widthPct =
                      lengthAxisMax > 0
                        ? Math.max(1.5, (metricValue / lengthAxisMax) * 100)
                        : 0;
                    const isHighlighted = hoveredBookId === book.id;

                    return (
                      <button
                        key={book.id}
                        type="button"
                        onClick={() => onSelectBook(book.id)}
                        onMouseEnter={() => setHoveredBookId(book.id)}
                        onMouseLeave={() => setHoveredBookId(null)}
                        onFocus={() => setHoveredBookId(book.id)}
                        onBlur={() => setHoveredBookId(null)}
                        className={`group grid w-full grid-cols-[118px_1fr_76px] items-center gap-3 rounded px-1.5 py-1 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#854D0E] ${
                          isHighlighted
                            ? 'bg-[#FAF8F4] dark:bg-[#24221E]'
                            : 'hover:bg-[#FAF8F4]/80 dark:hover:bg-[#24221E]/70'
                        }`}
                      >
                        <span className="truncate text-xs font-medium text-stone-800 group-hover:text-[#854D0E] dark:text-stone-200 dark:group-hover:text-amber-400">
                          {book.shortTitle}
                        </span>

                        <div className="relative h-5 w-full bg-stone-100 dark:bg-stone-800/80">
                          {[25, 50, 75].map((pct) => (
                            <span
                              key={pct}
                              aria-hidden="true"
                              style={{ left: `${pct}%` }}
                              className="pointer-events-none absolute inset-y-0 w-px bg-stone-200/70 dark:bg-stone-700/50"
                            />
                          ))}
                          <div
                            style={{ width: `${widthPct}%` }}
                            className={`relative h-full transition-opacity ${
                              hoveredBookId && !isHighlighted
                                ? 'bg-[#854D0E]/45 dark:bg-amber-600/45'
                                : 'bg-[#854D0E] dark:bg-amber-600'
                            }`}
                          />
                        </div>

                        <span className="text-right text-xs font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                          {metricValue.toLocaleString('tr-TR')}
                        </span>
                      </button>
                    );
                  })}

                  {/* X-axis ticks */}
                  <div className="grid grid-cols-[118px_1fr_76px] items-center gap-3 px-1.5 pt-1">
                    <span />
                    <div className="flex items-center justify-between border-t border-stone-200 pt-1.5 text-[10px] tabular-nums text-stone-400 dark:border-stone-800 dark:text-stone-500">
                      {lengthTicks.map((tick, idx) => (
                        <span key={idx}>{tick.toLocaleString('tr-TR')}</span>
                      ))}
                    </div>
                    <span />
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {/* Sortable Archival Data Table */}
          {viewMode === 'both' || viewMode === 'table' ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[740px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-stone-200 bg-[#FAF8F4]/70 text-stone-500 dark:border-stone-800 dark:bg-[#161513] dark:text-stone-400">
                    <th scope="col" className="px-6 py-3 font-medium">
                      <button
                        type="button"
                        onClick={() => handleSort('order')}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap hover:text-stone-900 dark:hover:text-stone-100"
                      >
                        <span>Kaynak Eser</span>
                        {renderSortIcon('order')}
                      </button>
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">
                      <button
                        type="button"
                        onClick={() => handleSort('indexedCount')}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap hover:text-stone-900 dark:hover:text-stone-100"
                      >
                        <span>Dizinlenen Hadis</span>
                        {renderSortIcon('indexedCount')}
                      </button>
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium whitespace-nowrap">
                      Külliyat Payı
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">
                      <button
                        type="button"
                        onClick={() => handleSort('sectionCount')}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap hover:text-stone-900 dark:hover:text-stone-100"
                      >
                        <span>Bâb Sayısı</span>
                        {renderSortIcon('sectionCount')}
                      </button>
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">
                      <button
                        type="button"
                        onClick={() => handleSort('avgCharLength')}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap hover:text-stone-900 dark:hover:text-stone-100"
                      >
                        <span>Ort. Uzunluk (Karakter)</span>
                        {renderSortIcon('avgCharLength')}
                      </button>
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">
                      <button
                        type="button"
                        onClick={() => handleSort('avgWordCount')}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap hover:text-stone-900 dark:hover:text-stone-100"
                      >
                        <span>Ort. Kelime</span>
                        {renderSortIcon('avgWordCount')}
                      </button>
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">
                      <button
                        type="button"
                        onClick={() => handleSort('medianCharLength')}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap hover:text-stone-900 dark:hover:text-stone-100"
                      >
                        <span>Medyan</span>
                        {renderSortIcon('medianCharLength')}
                      </button>
                    </th>
                    <th scope="col" className="px-6 py-3 text-right font-medium whitespace-nowrap">
                      Ölçülen Metin
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80">
                  {sortedBooks.map((book) => {
                    const isHighlighted = hoveredBookId === book.id;
                    return (
                      <tr
                        key={book.id}
                        onMouseEnter={() => setHoveredBookId(book.id)}
                        onMouseLeave={() => setHoveredBookId(null)}
                        className={`transition-colors ${
                          isHighlighted
                            ? 'bg-[#FAF8F4] dark:bg-[#22201C]'
                            : 'hover:bg-[#FAF8F4]/70 dark:hover:bg-[#22201C]/60'
                        }`}
                      >
                        <td className="px-6 py-3">
                          <button
                            type="button"
                            onClick={() => onSelectBook(book.id)}
                            className="text-left font-medium text-stone-900 transition-colors hover:text-[#14532D] hover:underline underline-offset-4 dark:text-stone-100 dark:hover:text-emerald-400"
                          >
                            <span className="mr-2 tabular-nums text-stone-400 dark:text-stone-500">
                              0{book.order}
                            </span>
                            <span>{book.title}</span>
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                          {book.indexedCount.toLocaleString('tr-TR')}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-stone-600 dark:text-stone-400">
                          %{book.sharePct.toLocaleString('tr-TR')}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-stone-600 dark:text-stone-400">
                          {book.sectionCount.toLocaleString('tr-TR')}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-[#854D0E] dark:text-amber-400">
                          {book.avgCharLength.toLocaleString('tr-TR')}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-stone-700 dark:text-stone-300">
                          {book.avgWordCount.toLocaleString('tr-TR')}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-stone-500 dark:text-stone-400">
                          {book.medianCharLength.toLocaleString('tr-TR')}
                        </td>
                        <td className="px-6 py-3 text-right text-[11px] text-stone-500 dark:text-stone-400 whitespace-nowrap">
                          {formatTextBasis(book.textBasis)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-stone-200 bg-[#FAF8F4]/70 font-semibold text-stone-900 dark:border-stone-800 dark:bg-[#161513] dark:text-stone-100">
                    <td className="px-6 py-3">Toplam / Külliyat Ağırlıklı Ortalaması</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {data.totalIndexedHadiths.toLocaleString('tr-TR')}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">%100</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {data.totalSections.toLocaleString('tr-TR')}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[#854D0E] dark:text-amber-400">
                      {data.weightedAvgCharLength.toLocaleString('tr-TR')}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {data.weightedAvgWordCount.toLocaleString('tr-TR')}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-stone-400 dark:text-stone-500">
                      —
                    </td>
                    <td className="px-6 py-3 text-right text-[11px] font-normal text-stone-500 dark:text-stone-400">
                      9 kaynak eser
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : null}

          {/* Methodological footnote (editorial archive discipline) */}
          <div className="border-t border-stone-200/80 px-6 py-3 text-[11px] leading-relaxed text-stone-500 dark:border-stone-800 dark:text-stone-400">
            Not: Karakter uzunlukları Türkçe tercümesi bulunan eserlerde tercüme metni üzerinden; Müsned-i Ahmed ve Sünen-i Dârimî gibi Arapça aslıyla arşivlenen kayıtlarda ise harekeler arındırılmış Arapça asıl metin üzerinden hesaplanmıştır.
          </div>
        </div>
      ) : null}
    </section>
  );
};
