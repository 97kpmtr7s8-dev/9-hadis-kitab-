import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Loader2,
  X,
} from 'lucide-react';
import { BOOKS_BY_ID, KUTUBI_TISA_BOOKS } from '../data/booksMeta.ts';
import type {
  BookId,
  HadithRecord,
  NarratorGroup,
  NarratorHadithsResponse,
  NarratorStatItem,
  NarratorStatsResponse,
} from '../types/hadith.ts';
import { HadithCard } from './HadithCard.tsx';

interface NarratorStatsViewProps {
  bookmarkedIds: Set<string>;
  onToggleBookmark: (hadith: HadithRecord) => void;
  onOpenDetail: (hadith: HadithRecord) => void;
  onOpenIsnad?: (hadith: HadithRecord) => void;
  onCompare?: (hadith: HadithRecord) => void;
  onShare?: (hadith: HadithRecord) => void;
}

const BOOK_BAR_COLORS: Record<BookId, string> = {
  bukhari: '#14532D',
  muslim: '#1F6E43',
  abudawud: '#854D0E',
  tirmidhi: '#B45309',
  nasai: '#1E3A8A',
  ibnmajah: '#475569',
  malik: '#4D7C0F',
  ahmad: '#9A3412',
  darimi: '#78716C',
};

const GROUP_LABELS: Record<NarratorGroup | 'all', string> = {
  all: 'Tümü',
  muksirun: 'Müksirûn (7)',
  hulefa: 'Hulefâ-i Râşidîn',
  hanim: 'Hanım Sahâbîler',
  diger: 'Diğer Sahâbîler',
};

function computeNiceMax(rawMax: number): number {
  if (rawMax <= 10) return 10;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const normalized = rawMax / magnitude;
  if (normalized <= 1.2) return Math.ceil(rawMax / (magnitude / 5)) * (magnitude / 5);
  if (normalized <= 2) return 2 * magnitude;
  if (normalized <= 3) return 3 * magnitude;
  if (normalized <= 5) return 5 * magnitude;
  if (normalized <= 8) return 8 * magnitude;
  return 10 * magnitude;
}

export const NarratorStatsView: React.FC<NarratorStatsViewProps> = ({
  bookmarkedIds,
  onToggleBookmark,
  onOpenDetail,
  onOpenIsnad,
  onCompare,
  onShare,
}) => {
  const [stats, setStats] = useState<NarratorStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Chart filters & presentation state
  const [selectedBook, setSelectedBook] = useState<BookId | 'all'>('all');
  const [groupFilter, setGroupFilter] = useState<NarratorGroup | 'all'>('all');
  const [chartMode, setChartMode] = useState<'stacked' | 'total'>('stacked');
  const [topLimit, setTopLimit] = useState<12 | 20 | 99>(12);
  const [hoveredNarratorId, setHoveredNarratorId] = useState<string | null>(null);

  // Drill-down state (clicking a bar or matrix row)
  const [activeNarratorId, setActiveNarratorId] = useState<string | null>(null);
  const [drillBook, setDrillBook] = useState<BookId | 'all'>('all');
  const [drillPage, setDrillPage] = useState(1);
  const [drillData, setDrillData] = useState<NarratorHadithsResponse | null>(null);
  const [drillLoading, setDrillLoading] = useState(false);
  const [drillError, setDrillError] = useState<string | null>(null);

  const drillRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch('/api/narrators/stats')
      .then(async (res) => {
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d.error || 'Râvî istatistikleri yüklenemedi.');
        }
        return (await res.json()) as NarratorStatsResponse;
      })
      .then((data) => {
        if (cancelled) return;
        setStats(data);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Veriler alınırken bir hata oluştu.');
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const fetchNarratorHadiths = useCallback(
    async (narratorId: string, book: BookId | 'all', page: number, signal?: AbortSignal) => {
      setDrillLoading(true);
      setDrillError(null);
      try {
        const params = new URLSearchParams({
          book,
          page: String(page),
          pageSize: '10',
        });
        const res = await fetch(
          `/api/narrators/${encodeURIComponent(narratorId)}/hadiths?${params.toString()}`,
          { signal },
        );
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d.error || 'Râvînin rivayetleri getirilemedi.');
        }
        const json = (await res.json()) as NarratorHadithsResponse;
        setDrillData(json);
        setDrillLoading(false);
      } catch (err) {
        if (signal?.aborted) return;
        setDrillError(err instanceof Error ? err.message : 'Hadisler yüklenirken hata oluştu.');
        setDrillLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!activeNarratorId) {
      setDrillData(null);
      return;
    }
    const controller = new AbortController();
    fetchNarratorHadiths(activeNarratorId, drillBook, drillPage, controller.signal);
    return () => controller.abort();
  }, [activeNarratorId, drillBook, drillPage, fetchNarratorHadiths]);

  // Filtered and dynamically re-ranked narrators for the active book & group
  const rankedNarrators = useMemo(() => {
    if (!stats) return [];
    const baseTotal =
      selectedBook === 'all'
        ? stats.totalAttributedHadiths
        : stats.bookAttributedTotals[selectedBook] || 1;

    return stats.narrators
      .filter((n) => (groupFilter === 'all' ? true : n.group === groupFilter))
      .map((n) => {
        const displayCount = selectedBook === 'all' ? n.totalCount : n.byBook[selectedBook] ?? 0;
        const displayShare =
          baseTotal > 0 ? Math.round((displayCount / baseTotal) * 1000) / 10 : 0;
        return {
          ...n,
          displayCount,
          displayShare,
        };
      })
      .filter((n) => n.displayCount > 0)
      .sort((a, b) => b.displayCount - a.displayCount);
  }, [stats, selectedBook, groupFilter]);

  const chartItems = useMemo(
    () => rankedNarrators.slice(0, topLimit),
    [rankedNarrators, topLimit],
  );

  const axisMax = useMemo(() => {
    const rawMax = chartItems[0]?.displayCount ?? 100;
    return computeNiceMax(rawMax);
  }, [chartItems]);

  const axisTicks = useMemo(
    () => [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(axisMax * f)),
    [axisMax],
  );

  const inspectedNarrator = useMemo(() => {
    if (hoveredNarratorId) {
      return rankedNarrators.find((n) => n.id === hoveredNarratorId) ?? null;
    }
    if (activeNarratorId) {
      return rankedNarrators.find((n) => n.id === activeNarratorId) ?? null;
    }
    return chartItems[0] ?? null;
  }, [hoveredNarratorId, activeNarratorId, rankedNarrators, chartItems]);

  const handleSelectNarrator = (narrator: NarratorStatItem, targetBook?: BookId | 'all') => {
    setActiveNarratorId(narrator.id);
    setDrillBook(targetBook ?? selectedBook);
    setDrillPage(1);
    setTimeout(() => {
      drillRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const topNarrator = rankedNarrators[0] ?? null;

  return (
    <div className="space-y-8">
      {/* Editorial Header */}
      <div className="border-b border-stone-200 pb-6 dark:border-stone-800">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <div>
            <p className="text-xs font-medium tracking-widest uppercase text-stone-500 dark:text-stone-400">
              İsnâd ve Râvî Analizi · Dokuz Temel Hadis Külliyatı
            </p>
            <h1 className="font-display mt-2 text-4xl font-semibold text-stone-900 [text-wrap:balance] dark:text-stone-100">
              Râvî İstatistikleri
            </h1>
            <p className="mt-2 max-w-[70ch] text-sm leading-relaxed text-stone-600 dark:text-stone-400">
              Kütüb-i Tis’a’daki dokuz temel hadis kitabında en çok rivayette bulunan sahâbî râvîlerin kitaplara göre dağılımını inceleyin. Herhangi bir çubuğa veya tablo hücresine tıklayarak o râvînin rivayetlerini doğrudan okuyabilirsiniz.
            </p>
          </div>
          <span
            lang="ar"
            dir="rtl"
            className="font-arabic text-2xl text-[#854D0E] dark:text-amber-400"
          >
            إحصاءات الرواة في الكتب التسعة
          </span>
        </div>

        {/* Quiet 4-Column Archival Metric Strip (Zero Pills) */}
        {stats ? (
          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-stone-200/80 pt-5 sm:grid-cols-4 dark:border-stone-800">
            <div>
              <dt className="text-xs text-stone-500 dark:text-stone-400">Taranan Toplam Rivayet</dt>
              <dd className="mt-1 font-display text-2xl font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                {(selectedBook === 'all'
                  ? stats.totalIndexedHadiths
                  : stats.bookTotals[selectedBook]
                ).toLocaleString('tr-TR')}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500 dark:text-stone-400">Râvîsi Eşleşen Kayıt</dt>
              <dd className="mt-1 font-display text-2xl font-semibold tabular-nums text-[#14532D] dark:text-emerald-400">
                {(selectedBook === 'all'
                  ? stats.totalAttributedHadiths
                  : stats.bookAttributedTotals[selectedBook]
                ).toLocaleString('tr-TR')}
                {selectedBook === 'all' ? (
                  <span className="ml-1.5 font-sans text-xs font-normal text-stone-500 dark:text-stone-400">
                    (%{stats.attributionCoveragePct})
                  </span>
                ) : null}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500 dark:text-stone-400">İzlenen Önde Gelen Râvî</dt>
              <dd className="mt-1 font-display text-2xl font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                {rankedNarrators.length}
                <span className="ml-1.5 font-sans text-xs font-normal text-stone-500 dark:text-stone-400">
                  sahâbî
                </span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500 dark:text-stone-400">İlk Sıradaki Râvî</dt>
              <dd className="mt-1 truncate font-display text-2xl font-semibold text-[#854D0E] dark:text-amber-400">
                {topNarrator ? topNarrator.nameTr : '—'}
              </dd>
            </div>
          </dl>
        ) : null}
      </div>

      {error ? (
        <div className="border border-red-200 bg-red-50/70 p-6 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      ) : loading ? (
        <div className="flex flex-col items-center justify-center gap-3 border border-stone-200 bg-white py-24 text-center dark:border-stone-800 dark:bg-[#1B1A17]">
          <Loader2 className="h-6 w-6 animate-spin text-[#14532D] dark:text-emerald-400" />
          <p className="text-sm font-medium text-stone-800 dark:text-stone-200">
            Dokuz hadis kitabındaki râvî dağılımı hesaplanıyor…
          </p>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Buhârî, Müslim, Sünenler, Muvatta’, Müsned-i Ahmed ve Dârimî birlikte taranıyor.
          </p>
        </div>
      ) : stats ? (
        <>
          {/* Interactive Controls Toolbar */}
          <section
            aria-label="Grafik filtreleri"
            className="flex flex-wrap items-center justify-between gap-4 border border-stone-200/90 bg-white px-5 py-4 dark:border-stone-800 dark:bg-[#1B1A17]"
          >
            <div className="flex flex-wrap items-center gap-3">
              {/* Book Scope Selector */}
              <div className="flex items-center gap-2">
                <label
                  htmlFor="narrator-book-filter"
                  className="text-xs font-medium text-stone-500 dark:text-stone-400"
                >
                  Kaynak:
                </label>
                <select
                  id="narrator-book-filter"
                  value={selectedBook}
                  onChange={(e) => setSelectedBook(e.target.value as BookId | 'all')}
                  className="h-9 rounded-md border border-stone-300 bg-[#FAF8F4] px-3 text-xs font-medium text-stone-900 focus:border-[#14532D] focus:outline-none dark:border-stone-700 dark:bg-[#141311] dark:text-stone-100"
                >
                  <option value="all">Tüm Kütüb-i Tis’a (9 Kitap)</option>
                  {KUTUBI_TISA_BOOKS.map((book) => (
                    <option key={book.id} value={book.id}>
                      {book.order}. {book.title}
                    </option>
                  ))}
                </select>
              </div>

              {/* Group Filter Segmented Buttons */}
              <div
                role="group"
                aria-label="Sahâbî grubu filtresi"
                className="flex flex-wrap items-center rounded-md border border-stone-200 bg-stone-50 p-0.5 dark:border-stone-700 dark:bg-stone-900"
              >
                {(['all', 'muksirun', 'hulefa', 'hanim'] as const).map((grp) => (
                  <button
                    key={grp}
                    type="button"
                    onClick={() => setGroupFilter(grp)}
                    className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      groupFilter === grp
                        ? 'bg-white text-stone-900 shadow-xs dark:bg-stone-700 dark:text-stone-100'
                        : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                    }`}
                  >
                    {GROUP_LABELS[grp]}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Stacked vs Total mode toggle (only relevant when viewing all 9 books) */}
              {selectedBook === 'all' ? (
                <div
                  role="group"
                  aria-label="Çubuk grafik modu"
                  className="inline-flex items-center rounded-md border border-stone-200 bg-stone-50 p-0.5 dark:border-stone-700 dark:bg-stone-900"
                >
                  <button
                    type="button"
                    onClick={() => setChartMode('stacked')}
                    className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      chartMode === 'stacked'
                        ? 'bg-white text-stone-900 shadow-xs dark:bg-stone-700 dark:text-stone-100'
                        : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                    }`}
                  >
                    9 Kitap Dağılımı
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartMode('total')}
                    className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      chartMode === 'total'
                        ? 'bg-white text-stone-900 shadow-xs dark:bg-stone-700 dark:text-stone-100'
                        : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                    }`}
                  >
                    Toplam Çubuk
                  </button>
                </div>
              ) : null}

              {/* Top N Limit */}
              <div
                role="group"
                aria-label="Gösterilecek râvî sayısı"
                className="inline-flex items-center rounded-md border border-stone-200 bg-stone-50 p-0.5 dark:border-stone-700 dark:bg-stone-900"
              >
                {(
                  [
                    [12, 'İlk 12'],
                    [20, 'İlk 20'],
                    [99, 'Tümü'],
                  ] as const
                ).map(([lim, label]) => (
                  <button
                    key={lim}
                    type="button"
                    onClick={() => setTopLimit(lim)}
                    className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      topLimit === lim
                        ? 'bg-white text-stone-900 shadow-xs dark:bg-stone-700 dark:text-stone-100'
                        : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Main Visual Anchor: Horizontal Bar Chart + Live Narrator Inspector */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Bar Chart Panel (8 cols) */}
            <section
              aria-label="En sık rivayette bulunan râvîler çubuk grafiği"
              className="border border-stone-200/90 bg-white p-6 lg:col-span-8 dark:border-stone-800 dark:bg-[#1B1A17]"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-stone-100 pb-4 dark:border-stone-800">
                <div className="flex items-center gap-2">
                  <BarChart3
                    className="h-4 w-4 text-[#14532D] dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <h2 className="font-display text-2xl font-semibold text-stone-900 dark:text-stone-100">
                    {selectedBook === 'all'
                      ? 'En Çok Hadis Rivayet Eden Sahâbîler'
                      : `${BOOKS_BY_ID[selectedBook].title} · Râvî Dağılımı`}
                  </h2>
                </div>
                <span className="text-xs text-stone-500 dark:text-stone-400">
                  Rivayetleri görmek için bir çubuğa tıklayın
                </span>
              </div>

              {/* Interactive 9-Book Color Legend (Stacked Mode) */}
              {selectedBook === 'all' && chartMode === 'stacked' ? (
                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-stone-100 pb-4 text-[11px] dark:border-stone-800">
                  {KUTUBI_TISA_BOOKS.map((book) => (
                    <button
                      key={book.id}
                      type="button"
                      onClick={() => setSelectedBook(book.id)}
                      title={`${book.title} özelinde filtrele`}
                      className="inline-flex items-center gap-1.5 text-stone-600 transition-colors hover:text-stone-950 dark:text-stone-400 dark:hover:text-stone-100"
                    >
                      <span
                        className="inline-block h-2.5 w-2.5 shrink-0 rounded-[2px]"
                        style={{ backgroundColor: BOOK_BAR_COLORS[book.id] }}
                        aria-hidden="true"
                      />
                      <span>{book.shortTitle}</span>
                    </button>
                  ))}
                </div>
              ) : null}

              {chartItems.length === 0 ? (
                <p className="py-12 text-center text-sm text-stone-500 dark:text-stone-400">
                  Seçilen filtreler için eşleşen râvî kaydı bulunamadı.
                </p>
              ) : (
                <div className="mt-5">
                  {/* X-Axis Tick Header */}
                  <div className="mb-2 hidden grid-cols-[175px_minmax(0,1fr)_82px] items-center gap-3 text-[11px] tabular-nums text-stone-400 sm:grid dark:text-stone-500">
                    <span>Râvî</span>
                    <div className="flex items-center justify-between">
                      {axisTicks.map((tick, idx) => (
                        <span key={idx}>{tick.toLocaleString('tr-TR')}</span>
                      ))}
                    </div>
                    <span className="text-right">Rivayet</span>
                  </div>

                  {/* Bar Rows with Calibrated Vertical Gridlines */}
                  <div className="relative space-y-2.5">
                    {chartItems.map((item, idx) => {
                      const pctWidth = Math.max(1.5, (item.displayCount / axisMax) * 100);
                      const isSelected = activeNarratorId === item.id;
                      const isHovered = hoveredNarratorId === item.id;

                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectNarrator(item)}
                          onMouseEnter={() => setHoveredNarratorId(item.id)}
                          onMouseLeave={() => setHoveredNarratorId(null)}
                          onFocus={() => setHoveredNarratorId(item.id)}
                          className={`group grid w-full grid-cols-1 items-center gap-1.5 rounded-sm px-2 py-1.5 text-left transition-colors sm:grid-cols-[175px_minmax(0,1fr)_82px] sm:gap-3 ${
                            isSelected
                              ? 'bg-[#14532D]/8 dark:bg-emerald-950/50'
                              : isHovered
                                ? 'bg-stone-50 dark:bg-stone-900/70'
                                : ''
                          }`}
                        >
                          {/* Narrator Label */}
                          <div className="flex items-baseline justify-between gap-2 sm:justify-start">
                            <div className="min-w-0 truncate">
                              <span className="mr-1.5 text-[11px] tabular-nums text-stone-400 dark:text-stone-500">
                                {String(idx + 1).padStart(2, '0')}
                              </span>
                              <span
                                className={`text-xs font-medium ${
                                  isSelected
                                    ? 'text-[#14532D] font-semibold dark:text-emerald-400'
                                    : 'text-stone-800 group-hover:text-[#14532D] dark:text-stone-200 dark:group-hover:text-emerald-400'
                                }`}
                              >
                                {item.nameTr}
                              </span>
                            </div>
                            <span className="text-xs font-semibold tabular-nums text-stone-700 sm:hidden dark:text-stone-300">
                              {item.displayCount.toLocaleString('tr-TR')}
                            </span>
                          </div>

                          {/* Horizontal Bar Track */}
                          <div className="relative h-6 w-full overflow-hidden rounded-[2px] bg-stone-100/90 dark:bg-stone-800/80">
                            {/* Subtle 25/50/75% reference gridlines */}
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-y-0 left-1/4 w-px bg-stone-200/70 dark:bg-stone-700/50"
                            />
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-stone-200/70 dark:bg-stone-700/50"
                            />
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-y-0 left-3/4 w-px bg-stone-200/70 dark:bg-stone-700/50"
                            />

                            {/* Stacked 9-Book Bar OR Single Solid Bar */}
                            {selectedBook === 'all' && chartMode === 'stacked' ? (
                              <div
                                className="relative flex h-full overflow-hidden rounded-[2px] transition-opacity"
                                style={{ width: `${pctWidth}%` }}
                              >
                                {KUTUBI_TISA_BOOKS.map((book) => {
                                  const count = item.byBook[book.id] ?? 0;
                                  if (count <= 0) return null;
                                  const segPct = (count / item.displayCount) * 100;
                                  return (
                                    <span
                                      key={book.id}
                                      title={`${book.shortTitle}: ${count.toLocaleString('tr-TR')}`}
                                      style={{
                                        width: `${segPct}%`,
                                        backgroundColor: BOOK_BAR_COLORS[book.id],
                                      }}
                                      className="h-full border-r border-white/15 last:border-r-0"
                                    />
                                  );
                                })}
                              </div>
                            ) : (
                              <div
                                className="relative h-full rounded-[2px] transition-opacity"
                                style={{
                                  width: `${pctWidth}%`,
                                  backgroundColor:
                                    selectedBook === 'all'
                                      ? '#14532D'
                                      : BOOK_BAR_COLORS[selectedBook],
                                }}
                              />
                            )}
                          </div>

                          {/* Exact Numeric Count & Share */}
                          <div className="hidden text-right sm:block">
                            <span className="block text-xs font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                              {item.displayCount.toLocaleString('tr-TR')}
                            </span>
                            <span className="block text-[10px] tabular-nums text-stone-400 dark:text-stone-500">
                              %{item.displayShare}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>

            {/* Right Live Inspector Card (4 cols) */}
            <aside
              aria-label="Seçili râvî özeti"
              className="flex flex-col justify-between border border-stone-200/90 bg-white p-6 lg:col-span-4 dark:border-stone-800 dark:bg-[#1B1A17]"
            >
              {inspectedNarrator ? (
                <div>
                  <div className="border-b border-stone-100 pb-4 dark:border-stone-800">
                    <p className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                      <span>{GROUP_LABELS[inspectedNarrator.group]}</span>
                      <span className="mx-1.5 text-stone-300 dark:text-stone-600">·</span>
                      <span>{inspectedNarrator.deathHijri}</span>
                    </p>
                    <h3 className="font-display mt-1 text-2xl font-semibold text-stone-900 dark:text-stone-100">
                      {inspectedNarrator.nameTr}
                    </h3>
                    <p
                      lang="ar"
                      dir="rtl"
                      className="font-arabic mt-1 text-right text-lg text-[#854D0E] dark:text-amber-400"
                    >
                      {inspectedNarrator.nameAr}
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                      {inspectedNarrator.roleNote}
                    </p>
                  </div>

                  {/* Per-Book Breakdown for Inspected Narrator */}
                  <div className="mt-4">
                    <div className="mb-2.5 flex items-baseline justify-between text-xs">
                      <span className="font-medium text-stone-700 dark:text-stone-300">
                        Dokuz Kitaba Göre Dağılım
                      </span>
                      <span className="tabular-nums font-semibold text-[#14532D] dark:text-emerald-400">
                        {inspectedNarrator.totalCount.toLocaleString('tr-TR')} rivayet
                      </span>
                    </div>

                    <div className="space-y-2">
                      {KUTUBI_TISA_BOOKS.map((book) => {
                        const count = inspectedNarrator.byBook[book.id] ?? 0;
                        const maxForNarrator = Math.max(
                          1,
                          ...KUTUBI_TISA_BOOKS.map((b) => inspectedNarrator.byBook[b.id] ?? 0),
                        );
                        const barW = count > 0 ? Math.max(3, (count / maxForNarrator) * 100) : 0;

                        return (
                          <button
                            key={book.id}
                            type="button"
                            disabled={count === 0}
                            onClick={() => handleSelectNarrator(inspectedNarrator, book.id)}
                            className="group grid w-full grid-cols-[118px_minmax(0,1fr)_52px] items-center gap-2 text-left text-xs disabled:opacity-40"
                          >
                            <span className="truncate text-stone-600 group-hover:text-stone-950 dark:text-stone-400 dark:group-hover:text-stone-100">
                              {book.shortTitle}
                            </span>
                            <div className="h-2 overflow-hidden rounded-[2px] bg-stone-100 dark:bg-stone-800">
                              <div
                                className="h-full rounded-[2px]"
                                style={{
                                  width: `${barW}%`,
                                  backgroundColor: BOOK_BAR_COLORS[book.id],
                                }}
                              />
                            </div>
                            <span className="text-right tabular-nums font-medium text-stone-700 dark:text-stone-300">
                              {count.toLocaleString('tr-TR')}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : null}

              {inspectedNarrator ? (
                <div className="mt-6 border-t border-stone-100 pt-4 dark:border-stone-800">
                  <button
                    type="button"
                    onClick={() => handleSelectNarrator(inspectedNarrator, selectedBook)}
                    className="w-full rounded-md bg-[#14532D] px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[#166534] dark:bg-emerald-800 dark:hover:bg-emerald-700"
                  >
                    {inspectedNarrator.nameTr} Rivayetlerini İncele
                  </button>
                </div>
              ) : null}
            </aside>
          </div>

          {/* Selected Narrator Live Hadiths Drill-Down Section */}
          {activeNarratorId ? (
            <section
              ref={drillRef}
              aria-label="Seçili râvînin hadisleri"
              className="space-y-5 border border-[#14532D]/30 bg-white p-6 dark:border-emerald-800/60 dark:bg-[#1B1A17]"
            >
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 pb-4 dark:border-stone-800">
                <div>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Seçili Râvînin Kütüb-i Tis’a Rivayetleri
                  </p>
                  <div className="mt-1 flex flex-wrap items-baseline gap-3">
                    <h2 className="font-display text-3xl font-semibold text-stone-900 dark:text-stone-100">
                      {drillData?.narrator.nameTr ??
                        stats.narrators.find((n) => n.id === activeNarratorId)?.nameTr}
                    </h2>
                    {drillData?.narrator.nameAr ? (
                      <span
                        lang="ar"
                        dir="rtl"
                        className="font-arabic text-xl text-[#854D0E] dark:text-amber-400"
                      >
                        {drillData.narrator.nameAr}
                      </span>
                    ) : null}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveNarratorId(null)}
                  className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-medium text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Listeyi Kapat</span>
                </button>
              </div>

              {/* Per-Book Filter Bar inside Drill-Down */}
              {drillData ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setDrillBook('all');
                      setDrillPage(1);
                    }}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium tabular-nums whitespace-nowrap transition-colors ${
                      drillBook === 'all'
                        ? 'border-[#14532D] bg-[#14532D] text-white dark:border-emerald-700 dark:bg-emerald-800'
                        : 'border-stone-200 bg-white text-stone-600 hover:border-stone-300 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300'
                    }`}
                  >
                    Tümü ({drillData.narrator.totalCount.toLocaleString('tr-TR')})
                  </button>
                  {KUTUBI_TISA_BOOKS.map((book) => {
                    const cnt = drillData.bookCounts[book.id] ?? 0;
                    if (cnt === 0) return null;
                    return (
                      <button
                        key={book.id}
                        type="button"
                        onClick={() => {
                          setDrillBook(book.id);
                          setDrillPage(1);
                        }}
                        className={`rounded-md border px-2.5 py-1 text-xs font-medium tabular-nums whitespace-nowrap transition-colors ${
                          drillBook === book.id
                            ? 'border-[#14532D] bg-[#14532D] text-white dark:border-emerald-700 dark:bg-emerald-800'
                            : 'border-stone-200 bg-white text-stone-600 hover:border-stone-300 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300'
                        }`}
                      >
                        {book.shortTitle} ({cnt.toLocaleString('tr-TR')})
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {drillError ? (
                <p className="text-xs text-red-700 dark:text-red-400">{drillError}</p>
              ) : drillLoading ? (
                <div className="flex items-center justify-center gap-2 py-12 text-xs text-stone-500 dark:text-stone-400">
                  <Loader2 className="h-4 w-4 animate-spin text-[#14532D] dark:text-emerald-400" />
                  <span>Rivayetler getiriliyor…</span>
                </div>
              ) : drillData && drillData.results.length > 0 ? (
                <>
                  <div className="space-y-4">
                    {drillData.results.map((hadith) => (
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

                  {drillData.totalPages > 1 ? (
                    <div className="flex items-center justify-between border-t border-stone-200 pt-4 dark:border-stone-800">
                      <button
                        type="button"
                        disabled={drillPage <= 1}
                        onClick={() => setDrillPage((p) => Math.max(1, p - 1))}
                        className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-40 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        <span>Önceki</span>
                      </button>

                      <span className="text-xs tabular-nums text-stone-500 dark:text-stone-400">
                        Sayfa {drillData.page} / {drillData.totalPages} (Toplam{' '}
                        {drillData.total.toLocaleString('tr-TR')} rivayet)
                      </span>

                      <button
                        type="button"
                        disabled={drillPage >= drillData.totalPages}
                        onClick={() => setDrillPage((p) => Math.min(drillData.totalPages, p + 1))}
                        className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-40 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300"
                      >
                        <span>Sonraki</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="py-6 text-xs text-stone-500 dark:text-stone-400">
                  Bu kitap filtresinde eşleşen rivayet bulunamadı.
                </p>
              )}
            </section>
          ) : null}

          {/* 9-Book Cross-Corpus Distribution Matrix Table */}
          <section
            aria-label="Dokuz kitap râvî dağılım tablosu"
            className="border border-stone-200/90 bg-white dark:border-stone-800 dark:bg-[#1B1A17]"
          >
            <div className="border-b border-stone-200/80 px-6 py-4 dark:border-stone-800">
              <h2 className="font-display text-2xl font-semibold text-stone-900 dark:text-stone-100">
                Dokuz Kitap Karşılaştırmalı Râvî Tablosu
              </h2>
              <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                Herhangi bir sayıya tıklayarak o râvînin ilgili eserdeki rivayetlerini doğrudan açabilirsiniz.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-stone-200 bg-[#FAF8F4] text-[11px] font-semibold text-stone-600 dark:border-stone-800 dark:bg-[#151412] dark:text-stone-400">
                    <th className="py-3 pl-6 pr-3">Râvî</th>
                    {KUTUBI_TISA_BOOKS.map((book) => (
                      <th key={book.id} className="px-2.5 py-3 text-right whitespace-nowrap">
                        {book.shortTitle.replace('Sünen-i ', '').replace('Sahîh-i ', '')}
                      </th>
                    ))}
                    <th className="py-3 pl-3 pr-6 text-right">Toplam</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80">
                  {rankedNarrators.slice(0, 20).map((item, idx) => (
                    <tr
                      key={item.id}
                      className="transition-colors hover:bg-[#FAF8F4]/80 dark:hover:bg-stone-900/50"
                    >
                      <td className="py-3 pl-6 pr-3">
                        <button
                          type="button"
                          onClick={() => handleSelectNarrator(item, 'all')}
                          className="text-left font-medium text-stone-900 hover:text-[#14532D] hover:underline underline-offset-4 dark:text-stone-100 dark:hover:text-emerald-400"
                        >
                          <span className="mr-2 text-[11px] tabular-nums text-stone-400">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          {item.nameTr}
                        </button>
                      </td>
                      {KUTUBI_TISA_BOOKS.map((book) => {
                        const count = item.byBook[book.id] ?? 0;
                        return (
                          <td key={book.id} className="px-2.5 py-3 text-right tabular-nums">
                            {count > 0 ? (
                              <button
                                type="button"
                                onClick={() => handleSelectNarrator(item, book.id)}
                                className="text-stone-700 transition-colors hover:font-semibold hover:text-[#14532D] hover:underline dark:text-stone-300 dark:hover:text-emerald-400"
                              >
                                {count.toLocaleString('tr-TR')}
                              </button>
                            ) : (
                              <span className="text-stone-300 dark:text-stone-700">—</span>
                            )}
                          </td>
                        );
                      })}
                      <td className="py-3 pl-3 pr-6 text-right font-semibold tabular-nums text-[#14532D] dark:text-emerald-400">
                        {item.totalCount.toLocaleString('tr-TR')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
};
