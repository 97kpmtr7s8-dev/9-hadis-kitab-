import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  EyeOff,
  Layers,
  List,
  Loader2,
  Moon,
  Network,
  Search,
  Share2,
  Sun,
  Tag,
  User,
  X,
} from 'lucide-react';
import { MemorizationProvider, useMemorization } from './context/MemorizationContext.tsx';
import { BookmarksView } from './components/BookmarksView.tsx';
import { BooksDirectoryView } from './components/BooksDirectoryView.tsx';
import { ComparisonView, type ComparisonAnchor } from './components/ComparisonView.tsx';
import { GlossaryAnnotatedText } from './components/GlossaryAnnotatedText.tsx';
import { GlossaryTooltipHost } from './components/GlossaryTooltipPopover.tsx';
import { HadithCard } from './components/HadithCard.tsx';
import { HadithDetailModal } from './components/HadithDetailModal.tsx';
import { HadithShareModal } from './components/HadithShareModal.tsx';
import { Header, type ActiveTab } from './components/Header.tsx';
import { NarratorStatsView } from './components/NarratorStatsView.tsx';
import { QuickLookupModal } from './components/QuickLookupModal.tsx';
import { QuizView } from './components/QuizView.tsx';
import { RecommendedTopicsSection } from './components/RecommendedTopicsSection.tsx';
import { SourceGroupedSearchResults } from './components/SourceGroupedSearchResults.tsx';
import { TopicsView } from './components/TopicsView.tsx';
import { BOOKS_BY_ID, KUTUBI_TISA_BOOKS, TOPIC_GATEWAYS } from './data/booksMeta.ts';
import { SPOTLIGHT_HADITHS } from './data/curatedHadiths.ts';
import { HADITH_TAXONOMY } from './data/hadithTaxonomy.ts';
import {
  getBooksStatsDirect,
  getCategoriesDirect,
  getSpotlightDirect,
  searchHadithsDirect,
} from './lib/clientApi.ts';
import type {
  BookId,
  BookStats,
  HadithRecord,
  SavedHadithEntry,
  SearchResponse,
} from './types/hadith.ts';
import {
  formatAcademicCitation,
  loadSavedHadiths,
  persistSavedHadiths,
} from './utils/formatters.ts';
import {
  addRecentSearchEntry,
  analyzeRecentSearchesForTopics,
  clearAllRecentSearches,
  enrichRecentSearchEntry,
  loadRecentSearches,
  removeRecentSearchEntry,
  type RecentSearchEntry,
} from './utils/searchRecommendations.ts';

type SearchMode = 'all' | 'exact' | 'number';
type SortMode = 'relevance' | 'number';
type ResultLayoutMode = 'grouped' | 'flat';

const SAMPLE_QUERIES = [
  'niyet',
  'merhamet',
  'komşu',
  'anne baba',
  'sadaka',
  'güzel ahlak',
  'Buhârî 1',
  'Müslim 2588',
];

const NARRATOR_SUGGESTIONS = [
  'Ebû Hüreyre',
  'Abdullah b. Ömer',
  'Enes b. Mâlik',
  'Hz. Âişe',
  'Abdullah b. Abbâs',
  'Câbir b. Abdullah',
  'Ebû Saîd el-Hudrî',
  'Abdullah b. Mes‘ûd',
  'Ömer b. el-Hattâb',
  'Ali b. Ebî Tâlib',
  'Ebû Mûsâ el-Eş‘arî',
  'İbn Şihâb ez-Zührî',
  'Nâfi‘',
  'Urve b. ez-Zübeyr',
];

function KutubiTisaApp() {
  const {
    globalMemorizationMode,
    toggleGlobalMemorizationMode,
    totalCompletedHadiths,
  } = useMemorization();
  const [activeTab, setActiveTab] = useState<ActiveTab>('search');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('kutubi_tisa_theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [queryInput, setQueryInput] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [narratorInput, setNarratorInput] = useState('');
  const [submittedNarrator, setSubmittedNarrator] = useState('');
  const [selectedTopic, setSelectedTopic] = useState('');
  const [selectedBook, setSelectedBook] = useState<BookId | 'all'>('all');
  const [searchMode, setSearchMode] = useState<SearchMode>('all');
  const [sortMode, setSortMode] = useState<SortMode>('relevance');
  const [resultLayout, setResultLayout] = useState<ResultLayoutMode>('grouped');
  const [page, setPage] = useState(1);

  const [searchData, setSearchData] = useState<SearchResponse | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [bookStats, setBookStats] = useState<BookStats[]>([]);
  const [dailyHadith, setDailyHadith] = useState<HadithRecord>(SPOTLIGHT_HADITHS[0]);
  const [featuredHadiths, setFeaturedHadiths] = useState<HadithRecord[]>(SPOTLIGHT_HADITHS);

  const [detailTarget, setDetailTarget] = useState<{
    bookId: BookId;
    hadithNumber: number;
    initialHadith?: HadithRecord;
    focusSection?: 'isnad' | 'sharh';
  } | null>(null);
  const [comparisonAnchor, setComparisonAnchor] = useState<ComparisonAnchor | null>(null);
  const [quickLookupOpen, setQuickLookupOpen] = useState(false);
  const [shareTarget, setShareTarget] = useState<HadithRecord | null>(null);

  const handleCompareHadith = useCallback((hadith: HadithRecord) => {
    setComparisonAnchor({
      bookId: hadith.bookId,
      hadithNumber: hadith.hadithNumber,
      initialHadith: hadith,
    });
    setActiveTab('compare');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const [savedEntries, setSavedEntries] = useState<SavedHadithEntry[]>(() => loadSavedHadiths());
  const [recentSearches, setRecentSearches] = useState<RecentSearchEntry[]>(() =>
    loadRecentSearches(),
  );
  const [categoryCountMap, setCategoryCountMap] = useState>(
    () => new Map(),
  );
  const [topicInitialSelection, setTopicInitialSelection] = useState<{
    mainId: string;
    subId: string | null;
  } | null>(null);

  const handleOpenRecommendedTopic = useCallback((mainId: string, subId: string) => {
    setTopicInitialSelection({ mainId, subId });
    setActiveTab('topics');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleConsumeTopicSelection = useCallback(() => {
    setTopicInitialSelection(null);
  }, []);

  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      window.localStorage.setItem('kutubi_tisa_theme', darkMode ? 'dark' : 'light');
    } catch {}
  }, [darkMode]);

  useEffect(() => {
    const spot = getSpotlightDirect();
    if (spot?.daily) setDailyHadith(spot.daily);
    if (Array.isArray(spot?.featured) && spot.featured.length > 0) {
      setFeaturedHadiths(spot.featured);
    }

    setBookStats(getBooksStatsDirect());
    const timer = setTimeout(() => setBookStats(getBooksStatsDirect()), 4500);

    getCategoriesDirect()
      .then((data) => {
        if (!data?.categories) return;
        const map = new Map<string, number>();
        for (const cat of data.categories) {
          map.set(cat.id, cat.count);
          for (const sub of cat.subCategories) {
            map.set(sub.id, sub.count);
          }
        }
        setCategoryCountMap(map);
      })
      .catch(() => {});

    return () => clearTimeout(timer);
  }, []);

  const hasActiveSearchCriteria = Boolean(
    submittedQuery || submittedNarrator || selectedTopic || selectedBook !== 'all',
  );

  useEffect(() => {
    if (!hasActiveSearchCriteria) {
      setSearchData(null);
      setSearchError(null);
      return;
    }

    let cancelled = false;
    setSearching(true);
    setSearchError(null);

    searchHadithsDirect(submittedQuery, page, 15, selectedBook, {
      mode: searchMode,
      sort: sortMode,
      narrator: submittedNarrator || undefined,
      topic: selectedTopic || undefined,
      perBookLimit: 5,
    })
      .then((data) => {
        if (cancelled) return;
        setSearchData(data as SearchResponse);
        setSearching(false);

        if (submittedQuery.trim().length >= 2) {
          const matchedSections = data.results
            .map((r) => r.sectionNameTr ?? r.sectionName ?? '')
            .filter(Boolean);
          setRecentSearches((prev) =>
            enrichRecentSearchEntry(prev, submittedQuery, matchedSections, data.total),
          );
        }
        setBookStats(getBooksStatsDirect());
      })
      .catch((err) => {
        if (cancelled) return;
        setSearchError(err instanceof Error ? err.message : 'Arama tamamlanamadı.');
        setSearching(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    hasActiveSearchCriteria,
    submittedQuery,
    submittedNarrator,
    selectedTopic,
    selectedBook,
    searchMode,
    sortMode,
    page,
  ]);

  const bookmarkedIds = useMemo(
    () => new Set(savedEntries.map((entry) => entry.hadith.id)),
    [savedEntries],
  );

  const handleToggleBookmark = useCallback((hadith: HadithRecord) => {
    setSavedEntries((prev) => {
      const exists = prev.some((e) => e.hadith.id === hadith.id);
      const next = exists
        ? prev.filter((e) => e.hadith.id !== hadith.id)
        : [{ hadith, savedAt: new Date().toISOString(), note: '' }, ...prev];
      persistSavedHadiths(next);
      return next;
    });
  }, []);

  const handleSaveNote = useCallback((hadith: HadithRecord, note: string) => {
    setSavedEntries((prev) => {
      const idx = prev.findIndex((e) => e.hadith.id === hadith.id);
      const next =
        idx >= 0
          ? prev.map((e, i) => (i === idx ? { ...e, hadith, note } : e))
          : [{ hadith, savedAt: new Date().toISOString(), note }, ...prev];
      persistSavedHadiths(next);
      return next;
    });
  }, []);

  const handleRemoveBookmark = useCallback((hadithId: string) => {
    setSavedEntries((prev) => {
      const next = prev.filter((e) => e.hadith.id !== hadithId);
      persistSavedHadiths(next);
      return next;
    });
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = queryInput.trim();
    const cleanedNarrator = narratorInput.trim();
    setPage(1);
    setSubmittedQuery(cleaned);
    setSubmittedNarrator(cleanedNarrator);
    if (cleaned.length >= 2) {
      setRecentSearches((prev) => addRecentSearchEntry(prev, cleaned, selectedBook));
    }
  };

  const triggerQuery = (q: string, book: BookId | 'all' = 'all') => {
    const cleaned = q.trim();
    setActiveTab('search');
    setSelectedBook(book);
    setQueryInput(cleaned);
    setSubmittedQuery(cleaned);
    setPage(1);
    if (cleaned.length >= 2) {
      setRecentSearches((prev) => addRecentSearchEntry(prev, cleaned, book));
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRemoveRecentSearch = useCallback((query: string) => {
    setRecentSearches((prev) => removeRecentSearchEntry(prev, query));
  }, []);

  const handleClearRecentSearches = useCallback(() => {
    setRecentSearches(clearAllRecentSearches());
  }, []);

  const handleSearchInBook = (bookId: BookId) => {
    setActiveTab('search');
    setSelectedBook(bookId);
    setPage(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => searchInputRef.current?.focus(), 100);
  };

  const handleInspectBookAll = useCallback((bookId: BookId) => {
    setSelectedBook(bookId);
    setResultLayout('flat');
    setPage(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleClearSearch = () => {
    setQueryInput('');
    setSubmittedQuery('');
    setNarratorInput('');
    setSubmittedNarrator('');
    setSelectedTopic('');
    setSelectedBook('all');
    setSearchMode('all');
    setResultLayout('grouped');
    setPage(1);
    searchInputRef.current?.focus();
  };

  const totalIndexedHadiths = useMemo(
    () => bookStats.reduce((sum, s) => sum + s.indexedCount, 0),
    [bookStats],
  );
  const statsMap = useMemo(() => new Map(bookStats.map((s) => [s.id, s])), [bookStats]);

  const topicRecommendation = useMemo(
    () =>
      analyzeRecentSearchesForTopics(recentSearches, {
        activeQuery: submittedQuery || undefined,
        limit: 6,
        categoryCounts: categoryCountMap,
      }),
    [recentSearches, submittedQuery, categoryCountMap],
  );

  const currentSavedNote = detailTarget
    ? (savedEntries.find(
        (e) => e.hadith.id === `${detailTarget.bookId}:${detailTarget.hadithNumber}`,
      )?.note ?? '')
    : '';

  return (
    <div className="flex min-h-screen flex-col bg-[#FAF8F4] text-[#1C1917] dark:bg-[#141311] dark:text-[#EDEAE4]">
      <Header
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        bookmarkCount={savedEntries.length}
        onOpenQuickLookup={() => setQuickLookupOpen(true)}
      />

      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        {activeTab === 'books' ? (
          <BooksDirectoryView
            bookStats={bookStats}
            bookmarkedIds={bookmarkedIds}
            onToggleBookmark={handleToggleBookmark}
            onOpenDetail={(h) =>
              setDetailTarget({
                bookId: h.bookId,
                hadithNumber: h.hadithNumber,
                initialHadith: h,
              })
            }
            onOpenIsnad={(h) =>
              setDetailTarget({
                bookId: h.bookId,
                hadithNumber: h.hadithNumber,
                initialHadith: h,
                focusSection: 'isnad',
              })
            }
            onCompare={handleCompareHadith}
            onShare={setShareTarget}
            onSearchInBook={handleSearchInBook}
          />
        ) : activeTab === 'topics' ? (
          <TopicsView
            bookmarkedIds={bookmarkedIds}
            onToggleBookmark={handleToggleBookmark}
            onOpenDetail={(h) =>
              setDetailTarget({
                bookId: h.bookId,
                hadithNumber: h.hadithNumber,
                initialHadith: h,
              })
            }
            onOpenIsnad={(h) =>
              setDetailTarget({
                bookId: h.bookId,
                hadithNumber: h.hadithNumber,
                initialHadith: h,
                focusSection: 'isnad',
              })
            }
            onCompare={handleCompareHadith}
            onShare={setShareTarget}
            onSelectTopic={(q) => triggerQuery(q, 'all')}
            initialSelection={topicInitialSelection}
            onConsumeInitialSelection={handleConsumeTopicSelection}
          />
        ) : activeTab === 'compare' ? (
          <ComparisonView
            anchor={comparisonAnchor}
            onSelectAnchor={setComparisonAnchor}
            bookmarkedIds={bookmarkedIds}
            onToggleBookmark={handleToggleBookmark}
            onOpenDetail={(h) =>
              setDetailTarget({
                bookId: h.bookId,
                hadithNumber: h.hadithNumber,
                initialHadith: h,
              })
            }
          />
        ) : activeTab === 'narrators' ? (
          <NarratorStatsView
            bookmarkedIds={bookmarkedIds}
            onToggleBookmark={handleToggleBookmark}
            onOpenDetail={(h) =>
              setDetailTarget({
                bookId: h.bookId,
                hadithNumber: h.hadithNumber,
                initialHadith: h,
              })
            }
            onOpenIsnad={(h) =>
              setDetailTarget({
                bookId: h.bookId,
                hadithNumber: h.hadithNumber,
                initialHadith: h,
                focusSection: 'isnad',
              })
            }
            onCompare={handleCompareHadith}
            onShare={setShareTarget}
          />
        ) : activeTab === 'quiz' ? (
          <QuizView
            bookmarkedIds={bookmarkedIds}
            onToggleBookmark={handleToggleBookmark}
            onOpenDetail={(h) =>
              setDetailTarget({
                bookId: h.bookId,
                hadithNumber: h.hadithNumber,
                initialHadith: h,
              })
            }
          />
        ) : activeTab === 'bookmarks' ? (
          <BookmarksView
            entries={savedEntries}
            onOpenDetail={(h) =>
              setDetailTarget({
                bookId: h.bookId,
                hadithNumber: h.hadithNumber,
                initialHadith: h,
              })
            }
            onRemoveBookmark={handleRemoveBookmark}
            onShare={setShareTarget}
            onGoToSearch={() => setActiveTab('search')}
          />
        ) : (
          <div className="space-y-10">
            <section className="border-b border-stone-200 pb-8 dark:border-stone-800">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-medium tracking-widest uppercase text-stone-500 dark:text-stone-400">
                    Dokuz Temel Hadis Kaynağı · Türkçe ve Arapça Arşiv
                  </p>
                  <h1 className="font-display mt-2 text-4xl font-semibold leading-[1.12] text-stone-900 [text-wrap:balance] sm:text-5xl dark:text-stone-100">
                    Kütüb-i Tis’a’da hadis arayın
                  </h1>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleGlobalMemorizationMode}
                    aria-pressed={globalMemorizationMode}
                    className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] ${
                      globalMemorizationMode
                        ? 'border-[#14532D] bg-[#14532D] text-white hover:bg-[#166534] dark:border-emerald-700 dark:bg-emerald-800 dark:hover:bg-emerald-700'
                        : 'border-stone-200 bg-white text-stone-700 hover:border-[#14532D]/40 hover:text-[#14532D] dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-300 dark:hover:bg-stone-800 dark:hover:text-emerald-400'
                    }`}
                  >
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{globalMemorizationMode ? 'Ezber Modu: Açık' : 'Ezber Modu'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDarkMode((d) => !d)}
                    className="inline-flex items-center gap-2 rounded-md border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 whitespace-nowrap shrink-0 transition-colors hover:bg-stone-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-300 dark:hover:bg-stone-800"
                  >
                    {darkMode ? (
                      <>
                        <Sun className="h-3.5 w-3.5 text-amber-400" />
                        <span>Gündüz Okuma</span>
                      </>
                    ) : (
                      <>
                        <Moon className="h-3.5 w-3.5 text-stone-500" />
                        <span>Gece Okuma</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {globalMemorizationMode ? (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border border-[#14532D]/25 bg-white px-4 py-2.5 text-xs dark:border-emerald-800/60 dark:bg-[#1B1A17]">
                  <p className="text-stone-700 dark:text-stone-300">
                    <strong className="font-semibold text-[#14532D] dark:text-emerald-400">
                      Ezber Modu etkin
                    </strong>{' '}
                    · Kartlarda ve okuma penceresinde hadis metinleri gizli olarak açılır.
                    {totalCompletedHadiths > 0 ? (
                      <span className="ml-1.5 tabular-nums text-stone-500 dark:text-stone-400">
                        ({totalCompletedHadiths} hadis ezberlendi)
                      </span>
                    ) : null}
                  </p>
                  <button
                    type="button"
                    onClick={toggleGlobalMemorizationMode}
                    className="font-medium text-stone-500 whitespace-nowrap shrink-0 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
                  >
                    Modu Kapat
                  </button>
                </div>
              ) : null}

              <form onSubmit={handleSearchSubmit} className="mt-6">
                <div className="flex flex-col gap-2.5 sm:flex-row">
                  <div className="relative flex-1">
                    <Search
                      className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400 dark:text-stone-500"
                      aria-hidden="true"
                    />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={queryInput}
                      onChange={(e) => setQueryInput(e.target.value)}
                      placeholder="Kelime, konu, râvî veya referans yazın (örn: niyet, komşu, Buhârî 1, Tirmizî 1924)…"
                      aria-label="Kütüb-i Tis'a hadis arama kutusu"
                      className="h-12 w-full rounded-lg border border-stone-300 bg-white pl-11 pr-10 text-sm text-stone-900 placeholder:text-stone-400 transition-colors focus:border-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-100 dark:placeholder:text-stone-500 dark:focus:border-emerald-500"
                    />
                    {queryInput ? (
                      <button
                        type="button"
                        onClick={handleClearSearch}
                        aria-label="Aramayı temizle"
                        className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>

                  <button
                    type="submit"
                    className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-[#14532D] px-7 text-sm font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#166534] dark:bg-emerald-800 dark:hover:bg-emerald-700"
                  >
                    <Search className="h-4 w-4" />
                    <span>Hadis Ara</span>
                  </button>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400 dark:text-stone-500" />
                    <input
                      type="text"
                      list="kutubi-tisa-narrator-suggestions"
                      value={narratorInput}
                      onChange={(e) => setNarratorInput(e.target.value)}
                      placeholder="Râvî ismiyle filtrele (örn: Ebû Hüreyre, Hz. Âişe, Zührî)…"
                      aria-label="Râvî ismi filtresi"
                      className="h-10 w-full rounded-lg border border-stone-200 bg-white pl-10 pr-8 text-xs text-stone-900 placeholder:text-stone-400 transition-colors focus:border-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]/15 dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-100 dark:placeholder:text-stone-500 dark:focus:border-emerald-500"
                    />
                    <datalist id="kutubi-tisa-narrator-suggestions">
                      {NARRATOR_SUGGESTIONS.map((name) => (
                        <option key={name} value={name} />
                      ))}
                    </datalist>
                    {narratorInput ? (
                      <button
                        type="button"
                        onClick={() => {
                          setNarratorInput('');
                          setSubmittedNarrator('');
                          setPage(1);
                        }}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>

                  <div className="relative">
                    <Tag className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400 dark:text-stone-500" />
                    <select
                      value={selectedTopic}
                      onChange={(e) => {
                        setSelectedTopic(e.target.value);
                        setPage(1);
                      }}
                      aria-label="Hadis konusu filtresi"
                      className="h-10 w-full appearance-none rounded-lg border border-stone-200 bg-white pl-10 pr-8 text-xs text-stone-900 transition-colors focus:border-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]/15 dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-100 dark:focus:border-emerald-5