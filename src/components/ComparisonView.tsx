import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  Bookmark,
  Check,
  Columns2,
  Copy,
  Loader2,
  Network,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { BOOKS_BY_ID, KUTUBI_TISA_BOOKS } from '../data/booksMeta.ts';
import type {
  BookId,
  HadithRecord,
  HadithVariantMatch,
  HadithVariantsResponse,
  SearchResponse,
  VariantMatchType,
} from '../types/hadith.ts';
import { formatAcademicCitation } from '../utils/formatters.ts';
import { CURATED_MAP_BUNDLES, ComparisonMapPanel } from './ComparisonMapPanel.tsx';

export interface ComparisonAnchor {
  bookId: BookId;
  hadithNumber: number;
  initialHadith?: HadithRecord;
}

interface ComparisonViewProps {
  anchor: ComparisonAnchor | null;
  onSelectAnchor: (anchor: ComparisonAnchor) => void;
  bookmarkedIds: Set<string>;
  onToggleBookmark: (hadith: HadithRecord) => void;
  onOpenDetail: (hadith: HadithRecord) => void;
}

const LANDMARK_COMPARISONS: Array<{
  bookId: BookId;
  hadithNumber: number;
  title: string;
  subtitle: string;
}> = [
  {
    bookId: 'bukhari',
    hadithNumber: 1,
    title: 'Ameller niyetlere göredir',
    subtitle: 'Buhârî 1 · Müttefekun Aleyh',
  },
  {
    bookId: 'tirmidhi',
    hadithNumber: 1924,
    title: 'Merhamet edenlere Rahmân merhamet eder',
    subtitle: 'Tirmizî 1924 · Birr ve Sıla',
  },
  {
    bookId: 'ahmad',
    hadithNumber: 8952,
    title: 'Güzel ahlakı tamamlamak için gönderildim',
    subtitle: 'Ahmed b. Hanbel 8952 · Müsned',
  },
  {
    bookId: 'bukhari',
    hadithNumber: 13,
    title: 'Kardeşi için istediğini istemedikçe',
    subtitle: 'Buhârî 13 · İman ve Kardeşlik',
  },
  {
    bookId: 'ahmad',
    hadithNumber: 205,
    title: 'Allah’a gereği gibi tevekkül etseydiniz',
    subtitle: 'Ahmed b. Hanbel 205 · Tevekkül',
  },
  {
    bookId: 'darimi',
    hadithNumber: 3337,
    title: 'En hayırlınız Kur’ân’ı öğrenen ve öğretendir',
    subtitle: 'Dârimî 3337 · Fezâilü’l-Kur’ân',
  },
];

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function renderHighlightedTerms(text: string, terms: string[], enabled: boolean): React.ReactNode {
  if (!enabled || terms.length === 0) return text;
  const cleanTerms = terms
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !/[\u0621-\u064A]/.test(t));
  if (cleanTerms.length === 0) return text;

  // Match Turkish inflections using 5-char stem prefix when word is >= 6 chars
  const patterns = cleanTerms.map((t) => {
    const stem = t.length >= 6 ? t.slice(0, 5) : t;
    return `${escapeRegex(stem)}[a-zA-ZçÇğĞıİöÖşŞüÜâîûÂÎÛ']*`;
  });

  const regex = new RegExp(`(${patterns.join('|')})`, 'gi');
  const parts = text.split(regex);
  if (parts.length <= 1) return text;

  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <mark
        key={i}
        className="rounded-xs bg-[#14532D]/14 px-0.5 font-medium text-stone-950 dark:bg-emerald-500/25 dark:text-emerald-100"
      >
        {part}
      </mark>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    ),
  );
}

export const ComparisonView: React.FC<ComparisonViewProps> = ({
  anchor,
  onSelectAnchor,
  bookmarkedIds,
  onToggleBookmark,
  onOpenDetail,
}) => {
  const [variantsData, setVariantsData] = useState<HadithVariantsResponse | null>(null);
  const [loadingVariants, setLoadingVariants] = useState(false);
  const [variantsError, setVariantsError] = useState<string | null>(null);

  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [enrichedRightHadith, setEnrichedRightHadith] = useState<HadithRecord | null>(null);
  const [loadingRightDetail, setLoadingRightDetail] = useState(false);

  const [bookFilter, setBookFilter] = useState<BookId | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<VariantMatchType | 'all'>('all');
  const [includeSameBook, setIncludeSameBook] = useState(false);
  const [highlightShared, setHighlightShared] = useState(true);
  const [showArabic, setShowArabic] = useState(true);

  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Workspace mode: Yan Yana Mukâyese vs Karşılaştırma Haritası
  const [workspaceMode, setWorkspaceMode] = useState<'side-by-side' | 'map'>('side-by-side');
  const [mapSelectedIds, setMapSelectedIds] = useState<string[]>(CURATED_MAP_BUNDLES[0].ids);
  const [mapCustomized, setMapCustomized] = useState(false);

  // Anchor picker search modal/inline bar state
  const [showPicker, setShowPicker] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerResults, setPickerResults] = useState<HadithRecord[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);

  // Load variants whenever anchor or includeSameBook changes
  useEffect(() => {
    if (!anchor) {
      setVariantsData(null);
      setSelectedVariantId(null);
      setEnrichedRightHadith(null);
      return;
    }

    let cancelled = false;
    setLoadingVariants(true);
    setVariantsError(null);
    setBookFilter('all');
    setTypeFilter('all');

    const url = `/api/hadith/${encodeURIComponent(anchor.bookId)}/${anchor.hadithNumber}/variants?includeSameBook=${includeSameBook ? 'true' : 'false'}`;

    fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error('Varyant taraması tamamlanamadı.');
        return res.json() as Promise<HadithVariantsResponse>;
      })
      .then((data) => {
        if (cancelled) return;
        setVariantsData(data);
        setSelectedVariantId(data.variants[0]?.hadith.id ?? null);
      })
      .catch((err) => {
        if (cancelled) return;
        setVariantsError(err instanceof Error ? err.message : 'Varyantlar getirilirken hata oluştu.');
      })
      .finally(() => {
        if (!cancelled) setLoadingVariants(false);
      });

    return () => {
      cancelled = true;
    };
  }, [anchor?.bookId, anchor?.hadithNumber, includeSameBook]);

  const filteredVariants = useMemo(() => {
    const list = variantsData?.variants ?? [];
    return list.filter((v) => {
      if (bookFilter !== 'all' && v.hadith.bookId !== bookFilter) return false;
      if (typeFilter !== 'all' && v.matchType !== typeFilter) return false;
      return true;
    });
  }, [variantsData, bookFilter, typeFilter]);

  const activeVariant: HadithVariantMatch | null = useMemo(() => {
    if (filteredVariants.length === 0) return null;
    return (
      filteredVariants.find((v) => v.hadith.id === selectedVariantId) ?? filteredVariants[0]
    );
  }, [filteredVariants, selectedVariantId]);

  // Fetch full detail (vocalized Arabic matn + grades) for the selected right-hand variant
  useEffect(() => {
    if (!activeVariant) {
      setEnrichedRightHadith(null);
      return;
    }

    const base = activeVariant.hadith;
    setEnrichedRightHadith(base);

    if (base.textAr) {
      setLoadingRightDetail(false);
      return;
    }

    let cancelled = false;
    setLoadingRightDetail(true);

    fetch(`/api/hadith/${encodeURIComponent(base.bookId)}/${base.hadithNumber}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { hadith?: HadithRecord } | null) => {
        if (!cancelled && data?.hadith) {
          setEnrichedRightHadith(data.hadith);
        }
      })
      .catch(() => {
        // Keep base record on network error
      })
      .finally(() => {
        if (!cancelled) setLoadingRightDetail(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeVariant?.hadith.id]);

  const handlePickerSearch = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    const q = pickerQuery.trim();
    if (!q) return;
    setPickerLoading(true);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}&pageSize=8`);
      if (res.ok) {
        const data = (await res.json()) as SearchResponse;
        setPickerResults(data.results);
      }
    } finally {
      setPickerLoading(false);
    }
  }, [pickerQuery]);

  const handleCopy = async (hadith: HadithRecord) => {
    const citation = formatAcademicCitation(hadith);
    try {
      await navigator.clipboard.writeText(`"${hadith.textTr}" (${citation})`);
      setCopiedId(hadith.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const chooseNewAnchor = (h: HadithRecord) => {
    onSelectAnchor({ bookId: h.bookId, hadithNumber: h.hadithNumber, initialHadith: h });
    setMapCustomized(false);
    setShowPicker(false);
    setPickerQuery('');
    setPickerResults([]);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Build quick-load map IDs from active anchor + top 3 variants when available
  const anchorQuickLoadIds = useMemo(() => {
    if (!anchor) return undefined;
    const anchorId = `${anchor.bookId}:${anchor.hadithNumber}`;
    const variantIds = (variantsData?.variants ?? []).slice(0, 3).map((v) => v.hadith.id);
    const merged = Array.from(new Set([anchorId, ...variantIds]));
    return merged.length >= 2 ? merged : undefined;
  }, [anchor, variantsData]);

  // Auto-seed map IDs from active anchor + top variants unless user already customized the map
  useEffect(() => {
    if (!mapCustomized && anchorQuickLoadIds && anchorQuickLoadIds.length >= 2) {
      setMapSelectedIds(anchorQuickLoadIds);
    }
  }, [anchorQuickLoadIds, mapCustomized]);

  const handleOpenMapMode = () => {
    if (!mapCustomized && anchorQuickLoadIds && anchorQuickLoadIds.length >= 2) {
      setMapSelectedIds(anchorQuickLoadIds);
    }
    setWorkspaceMode('map');
  };

  const handleChangeMapIds = (nextIds: string[]) => {
    setMapCustomized(true);
    setMapSelectedIds(nextIds);
  };

  const handleToggleVariantInMap = (variantId: string) => {
    const anchorId = anchor ? `${anchor.bookId}:${anchor.hadithNumber}` : null;
    setMapCustomized(true);
    setMapSelectedIds((prev) => {
      if (prev.includes(variantId)) {
        if (prev.length <= 2) return prev;
        return prev.filter((id) => id !== variantId);
      }
      const base = anchorId && !prev.includes(anchorId) ? [anchorId, ...prev] : prev;
      if (base.length >= 6) return base;
      return [...base, variantId];
    });
  };

  const renderModeSwitcher = () => (
    <div className="inline-flex shrink-0 items-center border border-stone-300 bg-white dark:border-stone-700 dark:bg-[#1B1A17]">
      <button
        type="button"
        onClick={() => setWorkspaceMode('side-by-side')}
        aria-pressed={workspaceMode === 'side-by-side'}
        className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3.5 py-2 text-xs font-semibold transition-colors ${
          workspaceMode === 'side-by-side'
            ? 'bg-[#14532D] text-[#FAF8F4] dark:bg-emerald-600 dark:text-stone-950'
            : 'text-stone-600 hover:text-stone-950 dark:text-stone-300 dark:hover:text-stone-100'
        }`}
      >
        <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Yan Yana Mukâyese</span>
      </button>
      <button
        type="button"
        onClick={handleOpenMapMode}
        aria-pressed={workspaceMode === 'map'}
        className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-l border-stone-300 px-3.5 py-2 text-xs font-semibold transition-colors dark:border-stone-700 ${
          workspaceMode === 'map'
            ? 'bg-[#14532D] text-[#FAF8F4] dark:bg-emerald-600 dark:text-stone-950'
            : 'text-stone-600 hover:text-stone-950 dark:text-stone-300 dark:hover:text-stone-100'
        }`}
      >
        <Network className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Karşılaştırma Haritası</span>
        <span
          className={`tabular-nums text-[11px] ${
            workspaceMode === 'map'
              ? 'text-[#FAF8F4]/80 dark:text-stone-950/75'
              : 'text-stone-400 dark:text-stone-500'
          }`}
        >
          ({mapSelectedIds.length})
        </span>
      </button>
    </div>
  );

  // ==================== VISUAL COMPARISON MAP MODE ====================
  if (workspaceMode === 'map') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-stone-200 pb-5 dark:border-stone-800">
          <div>
            <p className="text-xs font-medium tracking-widest uppercase text-stone-500 dark:text-stone-400">
              Tahrîc ve Mukâyese · Görsel Karşılaştırma Haritası
            </p>
            <h1 className="font-display mt-1.5 text-3xl font-semibold text-stone-900 [text-wrap:balance] dark:text-stone-100 sm:text-4xl">
              Hadis Metin Benzerliği ve Konu Eşleşme Haritası
            </h1>
          </div>
          {renderModeSwitcher()}
        </div>

        <ComparisonMapPanel
          selectedIds={mapSelectedIds}
          onChangeSelectedIds={handleChangeMapIds}
          onOpenDetail={onOpenDetail}
          anchorQuickLoadIds={anchorQuickLoadIds}
          anchorQuickLoadLabel={
            anchor
              ? `${BOOKS_BY_ID[anchor.bookId].shortTitle} #${anchor.hadithNumber} + Varyantları Yükle`
              : undefined
          }
        />
      </div>
    );
  }

  // ==================== EMPTY / ANCHOR PICKER STATE ====================
  if (!anchor) {
    return (
      <div className="space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-stone-200 pb-6 dark:border-stone-800">
          <div>
            <p className="text-xs font-medium tracking-widest uppercase text-stone-500 dark:text-stone-400">
              Tahrîc ve Mukâyese · Karşılaştırma Modu
            </p>
            <h1 className="font-display mt-2 text-4xl font-semibold text-stone-900 [text-wrap:balance] dark:text-stone-100">
              Farklı külliyatlardaki aynı konulu hadisleri yan yana inceleyin
            </h1>
            <p className="mt-2.5 max-w-[68ch] text-sm leading-relaxed text-stone-600 dark:text-stone-400">
              Bir referans hadis seçerek yan yana varyant taraması yapabilir veya iki ila altı hadisi aynı anda kıyaslayan{' '}
              <button
                type="button"
                onClick={handleOpenMapMode}
                className="font-semibold text-[#14532D] underline underline-offset-4 hover:text-[#166534] dark:text-emerald-400"
              >
                Karşılaştırma Haritası
              </button>{' '}
              görünümüne geçebilirsiniz.
            </p>
          </div>
          {renderModeSwitcher()}
        </div>

        {/* Anchor Search Form */}
        <section className="border border-stone-200/90 bg-white p-6 dark:border-stone-800 dark:bg-[#1B1A17]">
          <form onSubmit={handlePickerSearch} className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={pickerQuery}
                onChange={(e) => setPickerQuery(e.target.value)}
                placeholder="Referans hadis arayın: örn. “Buhârî 1”, “merhamet”, “niyet”, “Müslim 2588”…"
                className="h-11 w-full border border-stone-300 bg-[#FAF8F4] pl-10 pr-4 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#14532D] focus:bg-white focus:outline-none dark:border-stone-700 dark:bg-[#141311] dark:text-stone-100 dark:placeholder:text-stone-500"
              />
            </div>
            <button
              type="submit"
              disabled={pickerLoading}
              className="inline-flex h-11 items-center justify-center gap-2 bg-[#14532D] px-6 text-xs font-semibold text-white transition-colors hover:bg-[#166534] disabled:opacity-60 dark:bg-emerald-800 dark:hover:bg-emerald-700"
            >
              {pickerLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Columns2 className="h-4 w-4" aria-hidden="true" />
              )}
              <span>Hadis Seç</span>
            </button>
          </form>

          {pickerResults.length > 0 ? (
            <div className="mt-5 divide-y divide-stone-100 border-t border-stone-200 dark:divide-stone-800 dark:border-stone-800">
              {pickerResults.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => chooseNewAnchor(h)}
                  className="flex w-full items-start justify-between gap-4 py-3.5 text-left transition-colors hover:bg-stone-50/80 dark:hover:bg-stone-900/50"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-semibold text-[#14532D] dark:text-emerald-400">
                      {h.bookTitle} · Hadis No: {h.hadithNumber}
                      {h.sectionNameTr ? (
                        <span className="font-normal text-stone-500 dark:text-stone-400">
                          {' '}
                          · {h.sectionNameTr}
                        </span>
                      ) : null}
                    </p>
                    <p className="line-clamp-2 text-sm text-stone-700 dark:text-stone-300">
                      {h.textTr}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs font-semibold text-[#14532D] dark:text-emerald-400">
                    Karşılaştır →
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </section>

        {/* Landmark Quick-Start Comparisons */}
        <section className="space-y-4">
          <p className="text-xs font-medium tracking-widest uppercase text-stone-500 dark:text-stone-400">
            Örnek Mukâyese Başlangıçları (Çok Kaynaklı Meşhur Rivayetler)
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {LANDMARK_COMPARISONS.map((item) => (
              <button
                key={`${item.bookId}:${item.hadithNumber}`}
                type="button"
                onClick={() =>
                  onSelectAnchor({ bookId: item.bookId, hadithNumber: item.hadithNumber })
                }
                className="flex flex-col justify-between border border-stone-200/90 bg-white p-5 text-left transition-colors hover:border-[#14532D] dark:border-stone-800 dark:bg-[#1B1A17] dark:hover:border-emerald-600"
              >
                <div>
                  <p className="text-xs font-medium text-[#14532D] dark:text-emerald-400">
                    {item.subtitle}
                  </p>
                  <h2 className="font-display mt-1.5 text-xl font-semibold text-stone-900 dark:text-stone-100">
                    {item.title}
                  </h2>
                </div>
                <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 dark:text-stone-400">
                  <Columns2 className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
                  <span>Varyantları Yan Yana Aç</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
    );
  }

  // ==================== ACTIVE SIDE-BY-SIDE COMPARISON MODE ====================
  const leftHadith = variantsData?.sourceHadith ?? anchor.initialHadith;
  const rightHadith = enrichedRightHadith ?? activeVariant?.hadith ?? null;
  const sharedTerms = activeVariant?.sharedTerms ?? [];

  const matchedBookIds = KUTUBI_TISA_BOOKS.filter(
    (b) => (variantsData?.bookCounts?.[b.id] ?? 0) > 0,
  );

  return (
    <div className="space-y-7">
      {/* Top Comparison Bar */}
      <div className="border-b border-stone-200 pb-5 dark:border-stone-800">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium tracking-widest uppercase text-stone-500 dark:text-stone-400">
              Tahrîc ve Mukâyese Masası · Yan Yana Karşılaştırma
            </p>
            <h1 className="font-display mt-1.5 text-3xl font-semibold text-stone-900 dark:text-stone-100 sm:text-4xl">
              {BOOKS_BY_ID[anchor.bookId].title} #{anchor.hadithNumber}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {renderModeSwitcher()}

            <button
              type="button"
              onClick={() => setShowPicker((v) => !v)}
              className="inline-flex h-9 items-center gap-1.5 border border-stone-300 bg-white px-3.5 text-xs font-medium text-stone-700 transition-colors hover:border-[#14532D] hover:text-[#14532D] dark:border-stone-700 dark:bg-[#1B1A17] dark:text-stone-300 dark:hover:border-emerald-500"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Referans Hadisi Değiştir</span>
            </button>

            <button
              type="button"
              onClick={() => setHighlightShared((v) => !v)}
              aria-pressed={highlightShared}
              className={`inline-flex h-9 items-center gap-1.5 border px-3 text-xs font-medium transition-colors ${
                highlightShared
                  ? 'border-[#14532D] bg-[#14532D]/8 text-[#14532D] dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'border-stone-300 bg-white text-stone-600 dark:border-stone-700 dark:bg-[#1B1A17] dark:text-stone-400'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ortak Kelimeleri Vurgula</span>
            </button>

            <button
              type="button"
              onClick={() => setShowArabic((v) => !v)}
              aria-pressed={showArabic}
              className={`inline-flex h-9 items-center gap-1.5 border px-3 text-xs font-medium transition-colors ${
                showArabic
                  ? 'border-stone-800 bg-stone-900 text-white dark:border-stone-300 dark:bg-stone-200 dark:text-stone-900'
                  : 'border-stone-300 bg-white text-stone-600 dark:border-stone-700 dark:bg-[#1B1A17] dark:text-stone-400'
              }`}
            >
              <span>Arapça Metin</span>
            </button>
          </div>
        </div>

        {/* Collapsible Anchor Switcher */}
        {showPicker ? (
          <div className="mt-5 border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1B1A17]">
            <div className="flex items-center justify-between gap-2 pb-3">
              <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                Yeni Referans Hadis Seçin
              </span>
              <button
                type="button"
                onClick={() => setShowPicker(false)}
                className="text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handlePickerSearch} className="flex flex-col gap-2.5 sm:flex-row">
              <input
                type="search"
                value={pickerQuery}
                onChange={(e) => setPickerQuery(e.target.value)}
                placeholder="Kitap ve numara (örn. Müslim 2588) veya kelime arayın…"
                className="h-10 flex-1 border border-stone-300 bg-[#FAF8F4] px-3.5 text-sm text-stone-900 focus:border-[#14532D] focus:bg-white focus:outline-none dark:border-stone-700 dark:bg-[#141311] dark:text-stone-100"
              />
              <button
                type="submit"
                disabled={pickerLoading}
                className="inline-flex h-10 items-center justify-center gap-1.5 bg-[#14532D] px-5 text-xs font-semibold text-white hover:bg-[#166534] dark:bg-emerald-800"
              >
                {pickerLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Ara'}
              </button>
            </form>
            {pickerResults.length > 0 ? (
              <div className="mt-3 max-h-64 divide-y divide-stone-100 overflow-y-auto border-t border-stone-200 dark:divide-stone-800 dark:border-stone-800">
                {pickerResults.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => chooseNewAnchor(h)}
                    className="flex w-full items-start justify-between gap-3 py-2.5 text-left hover:bg-stone-50 dark:hover:bg-stone-900/50"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#14532D] dark:text-emerald-400">
                        {h.bookTitle} #{h.hadithNumber}
                      </p>
                      <p className="line-clamp-1 text-xs text-stone-600 dark:text-stone-300">
                        {h.textTr}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs font-medium text-[#14532D] dark:text-emerald-400">
                      Seç
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* ==================== SIDE-BY-SIDE TWO-COLUMN COMPARISON TABLE ==================== */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* LEFT PANE: SOURCE / ANCHOR HADITH */}
        <section
          aria-label="Seçili referans hadis"
          className="flex flex-col justify-between border border-stone-300/90 bg-white dark:border-stone-700 dark:bg-[#1B1A17]"
        >
          <div>
            <div className="border-b border-stone-200 bg-[#F4F1EA]/70 px-6 py-4 dark:border-stone-800 dark:bg-[#161512]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-widest uppercase text-[#14532D] dark:text-emerald-400">
                  Referans Rivayet (Sol Sütun)
                </span>
                {leftHadith?.grades?.[0]?.grade ? (
                  <span className="text-xs font-medium text-[#854D0E] dark:text-amber-400">
                    {leftHadith.grades[0].grade}
                  </span>
                ) : null}
              </div>
              <h2 className="font-display mt-1 text-2xl font-semibold text-stone-900 dark:text-stone-100">
                {leftHadith?.bookTitle ?? BOOKS_BY_ID[anchor.bookId].title}
              </h2>
              <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                <span>{leftHadith?.sectionNameTr || 'Genel Bölüm'}</span>
                <span className="mx-2 text-stone-300 dark:text-stone-600">·</span>
                <span className="tabular-nums font-medium text-stone-700 dark:text-stone-300">
                  Hadis No: {anchor.hadithNumber}
                </span>
              </p>
            </div>

            <div className="space-y-5 p-6">
              {showArabic && leftHadith?.textAr ? (
                <p
                  lang="ar"
                  dir="rtl"
                  className="font-arabic border-b border-stone-100 pb-5 text-right text-xl leading-[2.1] text-stone-800 dark:border-stone-800 dark:text-stone-200"
                >
                  {leftHadith.textAr}
                </p>
              ) : null}

              <div className="text-[15.5px] leading-[1.85] text-stone-800 dark:text-stone-200">
                {leftHadith
                  ? renderHighlightedTerms(leftHadith.textTr, sharedTerms, highlightShared)
                  : 'Referans hadis yükleniyor…'}
              </div>
            </div>
          </div>

          {leftHadith ? (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 px-6 py-3.5 text-xs dark:border-stone-800">
              <span className="text-stone-500 dark:text-stone-400">
                {formatAcademicCitation(leftHadith)}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy(leftHadith)}
                  className="inline-flex items-center gap-1 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
                >
                  {copiedId === leftHadith.id ? (
                    <Check className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedId === leftHadith.id ? 'Kopyalandı' : 'Alıntıla'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleBookmark(leftHadith)}
                  className="inline-flex items-center gap-1 text-stone-500 hover:text-[#14532D] dark:text-stone-400 dark:hover:text-emerald-400"
                >
                  <Bookmark
                    className="h-3.5 w-3.5"
                    fill={bookmarkedIds.has(leftHadith.id) ? 'currentColor' : 'none'}
                  />
                  <span>{bookmarkedIds.has(leftHadith.id) ? 'Kayıtlı' : 'Kaydet'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenDetail(leftHadith)}
                  className="inline-flex items-center gap-1 font-semibold text-[#14532D] hover:underline dark:text-emerald-400"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>Detay</span>
                </button>
              </div>
            </div>
          ) : null}
        </section>

        {/* RIGHT PANE: SELECTED VARIANT FROM ANOTHER COLLECTION */}
        <section
          aria-label="Karşılaştırılan varyant hadis"
          className="flex flex-col justify-between border border-stone-200/90 bg-white dark:border-stone-800 dark:bg-[#1B1A17]"
        >
          {loadingVariants ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 py-24 text-sm text-stone-500 dark:text-stone-400">
              <Loader2 className="h-5 w-5 animate-spin text-[#14532D] dark:text-emerald-400" />
              <span>Kütüb-i Tis’a’nın diğer kitaplarında varyantlar taranıyor…</span>
            </div>
          ) : variantsError ? (
            <div className="p-6 text-sm text-red-700 dark:text-red-300">{variantsError}</div>
          ) : !activeVariant || !rightHadith ? (
            <div className="flex flex-1 flex-col items-center justify-center p-10 text-center">
              <Columns2 className="h-8 w-8 text-stone-300 dark:text-stone-600" aria-hidden="true" />
              <p className="font-display mt-3 text-xl font-semibold text-stone-800 dark:text-stone-200">
                Diğer külliyatlarda doğrudan varyant bulunamadı
              </p>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-stone-500 dark:text-stone-400">
                Bu rivayet mevcut kaynaklarda tekil (ferd) olabilir veya farklı bir ifade biçimiyle nakledilmiş olabilir. İsterseniz aynı kitap içindeki diğer tarikleri dahil ederek taramayı genişletebilirsiniz.
              </p>
              {!includeSameBook ? (
                <button
                  type="button"
                  onClick={() => setIncludeSameBook(true)}
                  className="mt-4 border border-[#14532D] px-4 py-2 text-xs font-semibold text-[#14532D] transition-colors hover:bg-[#14532D] hover:text-white dark:border-emerald-500 dark:text-emerald-400"
                >
                  Aynı Kitaptaki Tarikleri de Tara
                </button>
              ) : null}
            </div>
          ) : (
            <>
              <div>
                <div className="border-b border-stone-200 bg-[#FAF8F4] px-6 py-4 dark:border-stone-800 dark:bg-[#161512]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold tracking-widest uppercase text-[#854D0E] dark:text-amber-400">
                      {activeVariant.matchType === 'lafzi'
                        ? 'Güçlü Varyant · Lafzî Yakınlık'
                        : 'Aynı Konu · Mânevî Paralel'}
                      {' · '}
                      <span className="tabular-nums">%{activeVariant.similarityPct}</span>
                    </span>

                    <button
                      type="button"
                      onClick={() => chooseNewAnchor(rightHadith)}
                      title="Bu rivayeti sol sütundaki referans hadis yap"
                      className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 transition-colors hover:text-[#14532D] dark:text-stone-400 dark:hover:text-emerald-400"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Referans Yap</span>
                    </button>
                  </div>

                  <h2 className="font-display mt-1 text-2xl font-semibold text-stone-900 dark:text-stone-100">
                    {rightHadith.bookTitle}
                  </h2>
                  <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                    <span>{rightHadith.sectionNameTr || 'Genel Bölüm'}</span>
                    <span className="mx-2 text-stone-300 dark:text-stone-600">·</span>
                    <span className="tabular-nums font-medium text-stone-700 dark:text-stone-300">
                      Hadis No: {rightHadith.hadithNumber}
                    </span>
                    {rightHadith.grades?.[0]?.grade ? (
                      <>
                        <span className="mx-2 text-stone-300 dark:text-stone-600">·</span>
                        <span className="text-[#854D0E] dark:text-amber-400">
                          {rightHadith.grades[0].grade}
                        </span>
                      </>
                    ) : null}
                  </p>

                  {sharedTerms.length > 0 ? (
                    <p className="mt-2 text-[11px] text-stone-500 dark:text-stone-400">
                      Ortak kavramlar:{' '}
                      <span className="font-medium text-stone-700 dark:text-stone-300">
                        {sharedTerms.join(' · ')}
                      </span>
                    </p>
                  ) : null}
                </div>

                <div className="space-y-5 p-6">
                  {showArabic ? (
                    loadingRightDetail && !rightHadith.textAr ? (
                      <div className="flex items-center gap-2 border-b border-stone-100 pb-4 text-xs text-stone-400 dark:border-stone-800">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#14532D] dark:text-emerald-400" />
                        <span>Harekeli Arapça metin getiriliyor…</span>
                      </div>
                    ) : rightHadith.textAr ? (
                      <p
                        lang="ar"
                        dir="rtl"
                        className="font-arabic border-b border-stone-100 pb-5 text-right text-xl leading-[2.1] text-stone-800 dark:border-stone-800 dark:text-stone-200"
                      >
                        {rightHadith.textAr}
                      </p>
                    ) : null
                  ) : null}

                  <div className="text-[15.5px] leading-[1.85] text-stone-800 dark:text-stone-200">
                    {renderHighlightedTerms(rightHadith.textTr, sharedTerms, highlightShared)}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 px-6 py-3.5 text-xs dark:border-stone-800">
                <span className="text-stone-500 dark:text-stone-400">
                  {formatAcademicCitation(rightHadith)}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopy(rightHadith)}
                    className="inline-flex items-center gap-1 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
                  >
                    {copiedId === rightHadith.id ? (
                      <Check className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedId === rightHadith.id ? 'Kopyalandı' : 'Alıntıla'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleBookmark(rightHadith)}
                    className="inline-flex items-center gap-1 text-stone-500 hover:text-[#14532D] dark:text-stone-400 dark:hover:text-emerald-400"
                  >
                    <Bookmark
                      className="h-3.5 w-3.5"
                      fill={bookmarkedIds.has(rightHadith.id) ? 'currentColor' : 'none'}
                    />
                    <span>{bookmarkedIds.has(rightHadith.id) ? 'Kayıtlı' : 'Kaydet'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenDetail(rightHadith)}
                    className="inline-flex items-center gap-1 font-semibold text-[#14532D] hover:underline dark:text-emerald-400"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>Detay</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      {/* ==================== CROSS-CORPUS VARIANTS DIRECTORY ==================== */}
      <section className="space-y-4 border-t border-stone-200 pt-7 dark:border-stone-800">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-stone-900 dark:text-stone-100">
              Diğer Külliyatlardaki Varyantlar ve Paralel Rivayetler
            </h2>
            <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
              {loadingVariants ? (
                'Kütüb-i Tis’a taranıyor…'
              ) : (
                <>
                  <strong className="font-semibold tabular-nums text-stone-800 dark:text-stone-200">
                    {variantsData?.totalVariants ?? 0}
                  </strong>{' '}
                  varyant tespit edildi
                  {variantsData?.tookMs !== undefined ? ` (${variantsData.tookMs} ms)` : ''} ·
                  Sağ sütunda karşılaştırmak için bir rivayet seçin.
                </>
              )}
            </p>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-stone-600 dark:text-stone-400">
            <input
              type="checkbox"
              checked={includeSameBook}
              onChange={(e) => setIncludeSameBook(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#14532D]"
            />
            <span>Aynı kitaptaki diğer tarikleri de dahil et</span>
          </label>
        </div>

        {/* Source Book & Match Type Filter Bar */}
        {!loadingVariants && (variantsData?.totalVariants ?? 0) > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-3.5 dark:border-stone-800">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
              <button
                type="button"
                onClick={() => setBookFilter('all')}
                className={`pb-0.5 transition-colors ${
                  bookFilter === 'all'
                    ? 'border-b-2 border-[#14532D] font-semibold text-[#14532D] dark:border-emerald-400 dark:text-emerald-400'
                    : 'text-stone-600 hover:text-stone-950 dark:text-stone-400 dark:hover:text-stone-200'
                }`}
              >
                Tümü ({variantsData?.totalVariants ?? 0})
              </button>

              {matchedBookIds.map((book) => {
                const count = variantsData?.bookCounts?.[book.id] ?? 0;
                const isActive = bookFilter === book.id;
                return (
                  <button
                    key={book.id}
                    type="button"
                    onClick={() => setBookFilter(book.id)}
                    className={`pb-0.5 transition-colors ${
                      isActive
                        ? 'border-b-2 border-[#14532D] font-semibold text-[#14532D] dark:border-emerald-400 dark:text-emerald-400'
                        : 'text-stone-600 hover:text-stone-950 dark:text-stone-400 dark:hover:text-stone-200'
                    }`}
                  >
                    {book.shortTitle}{' '}
                    <span className="tabular-nums text-stone-400 dark:text-stone-500">
                      ({count})
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-3 text-xs">
              {(
                [
                  ['all', 'Tüm Yakınlıklar'],
                  ['lafzi', 'Güçlü Varyant'],
                  ['manevi', 'Aynı Konu'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setTypeFilter(val)}
                  className={`transition-colors ${
                    typeFilter === val
                      ? 'font-semibold text-[#14532D] underline underline-offset-4 dark:text-emerald-400'
                      : 'text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {/* Variant List Rows */}
        {!loadingVariants && filteredVariants.length > 0 ? (
          <div className="divide-y divide-stone-200/80 border border-stone-200/90 bg-white dark:divide-stone-800 dark:border-stone-800 dark:bg-[#1B1A17]">
            {filteredVariants.map((item) => {
              const isSelected = activeVariant?.hadith.id === item.hadith.id;
              const isInMap = mapSelectedIds.includes(item.hadith.id);
              return (
                <div
                  key={item.hadith.id}
                  className={`relative flex w-full flex-col gap-3 px-5 py-4 transition-colors sm:flex-row sm:items-start sm:justify-between ${
                    isSelected
                      ? 'bg-[#14532D]/[0.05] dark:bg-emerald-950/35'
                      : 'hover:bg-stone-50/80 dark:hover:bg-stone-900/40'
                  }`}
                >
                  {isSelected ? (
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-0 left-0 w-[3px] bg-[#14532D] dark:bg-emerald-400"
                    />
                  ) : null}

                  <button
                    type="button"
                    onClick={() => setSelectedVariantId(item.hadith.id)}
                    className="min-w-0 flex-1 space-y-1 text-left"
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-semibold text-[#14532D] dark:text-emerald-400">
                        {item.hadith.bookTitle}
                      </span>
                      <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">
                        ·
                      </span>
                      <span className="tabular-nums font-medium text-stone-700 dark:text-stone-300">
                        Hadis No: {item.hadith.hadithNumber}
                      </span>
                      {item.hadith.sectionNameTr ? (
                        <>
                          <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">
                            ·
                          </span>
                          <span className="text-stone-500 dark:text-stone-400">
                            {item.hadith.sectionNameTr}
                          </span>
                        </>
                      ) : null}
                    </div>

                    <p className="line-clamp-2 text-sm leading-relaxed text-stone-700 dark:text-stone-300">
                      {item.hadith.textTr}
                    </p>

                    {item.sharedTerms.length > 0 ? (
                      <p className="text-[11px] text-stone-500 dark:text-stone-400">
                        Ortak kelimeler: {item.sharedTerms.join(' · ')}
                      </p>
                    ) : null}
                  </button>

                  <div className="flex shrink-0 flex-wrap items-center gap-3 sm:flex-col sm:items-end sm:gap-1.5">
                    <span
                      className={`text-xs font-semibold tabular-nums ${
                        item.matchType === 'lafzi'
                          ? 'text-[#14532D] dark:text-emerald-400'
                          : 'text-[#854D0E] dark:text-amber-400'
                      }`}
                    >
                      %{item.similarityPct} ·{' '}
                      {item.matchType === 'lafzi' ? 'Güçlü Varyant' : 'Aynı Konu'}
                    </span>
                    <div className="flex items-center gap-3 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setSelectedVariantId(item.hadith.id)}
                        className="text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200"
                      >
                        {isSelected ? 'Sağ sütunda açık' : 'Yan yana aç'}
                      </button>
                      <span aria-hidden="true" className="text-stone-300 dark:text-stone-700">
                        ·
                      </span>
                      <button
                        type="button"
                        onClick={() => handleToggleVariantInMap(item.hadith.id)}
                        disabled={!isInMap && mapSelectedIds.length >= 6}
                        className={`inline-flex items-center gap-1 font-medium transition-colors disabled:opacity-45 ${
                          isInMap
                            ? 'text-[#14532D] dark:text-emerald-400'
                            : 'text-stone-600 hover:text-[#14532D] dark:text-stone-400 dark:hover:text-emerald-300'
                        }`}
                      >
                        {isInMap ? (
                          <>
                            <Check className="h-3 w-3" />
                            <span>Haritada</span>
                          </>
                        ) : (
                          <>
                            <Plus className="h-3 w-3" />
                            <span>Haritaya ekle</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </section>
    </div>
  );
};
