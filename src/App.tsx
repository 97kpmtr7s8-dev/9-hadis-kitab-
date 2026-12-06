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
  const [activeTab, setActiveTab] = useState('search' as ActiveTab);
  const [darkMode, setDarkMode] = useState(() => {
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
  const [selectedBook, setSelectedBook] = useState('all' as BookId | 'all');
  const [searchMode, setSearchMode] = useState('all' as SearchMode);
  const [sortMode, setSortMode] = useState('relevance' as SortMode);
  const [resultLayout, setResultLayout] = useState('grouped' as ResultLayoutMode);
  const [page, setPage] = useState(1);

  const [searchData, setSearchData] = useState(null as SearchResponse | null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(null as string | null);
  const [bookStats, setBookStats] = useState([] as BookStats[]);
  const [dailyHadith, setDailyHadith] = useState(SPOTLIGHT_HADITHS[0] as HadithRecord);
  const [featuredHadiths, setFeaturedHadiths] = useState(SPOTLIGHT_HADITHS as HadithRecord[]);

  const [detailTarget, setDetailTarget] = useState(null as {
    bookId: BookId;
    hadithNumber: number;
    initialHadith?: HadithRecord;
    focusSection?: 'isnad' | 'sharh';
  } | null);
  const [comparisonAnchor, setComparisonAnchor] = useState(null as ComparisonAnchor | null);
  const [quickLookupOpen, setQuickLookupOpen] = useState(false);
  const [shareTarget, setShareTarget] = useState(null as HadithRecord | null);

  const handleCompareHadith = useCallback((hadith: HadithRecord) => {
    setComparisonAnchor({
      bookId: hadith.bookId,
      hadithNumber: hadith.hadithNumber,
      initialHadith: hadith,
    });
    setActiveTab('compare');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const [savedEntries, setSavedEntries] = useState(() => {
    try {
      const res = loadSavedHadiths();
      return Array.isArray(res) ? res : ([] as SavedHadithEntry[]);
    } catch {
      return [] as SavedHadithEntry[];
    }
  });
  const [recentSearches, setRecentSearches] = useState(() => {
    try {
      const res = loadRecentSearches();
      return Array.isArray(res) ? res : ([] as RecentSearchEntry[]);
    } catch {
      return [] as RecentSearchEntry[];
    }
  });
  const [categoryCountMap, setCategoryCountMap] = useState(() => new Map() as Map<string, number>);
  const [topicInitialSelection, setTopicInitialSelection] = useState(null as {
    mainId: string;
    subId: string | null;
  } | null);

  const handleOpenRecommendedTopic = useCallback((mainId: string, subId: string) => {
    setTopicInitialSelection({ mainId, subId });
    setActiveTab('topics');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleConsumeTopicSelection = useCallback(() => {
    setTopicInitialSelection(null);
  }, []);

  const searchInputRef = useRef(null as HTMLInputElement | null);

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
        const map = new Map() as Map<string, number>;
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
    submittedQuery || submittedNarrator || selectedTopic || selectedBook !== 'all'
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
          const matchedSections = (Array.isArray(data.results) ? data.results : [])
            .map((r) => r.sectionNameTr ?? r.sectionName ?? '')
            .filter(Boolean);
          setRecentSearches((prev) => {
            const safePrev = Array.isArray(prev) ? prev : [];
            const next = enrichRecentSearchEntry(safePrev, submittedQuery, matchedSections, data.total);
            return Array.isArray(next) ? next : safePrev;
          });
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
  const safeSavedEntries = Array.isArray(savedEntries) ? savedEntries : [];
  const safeRecentSearches = Array.isArray(recentSearches) ? recentSearches : [];

  const bookmarkedIds = useMemo(
    () => new Set(safeSavedEntries.map((entry) => entry.hadith.id)),
    [safeSavedEntries]
  );

  const handleToggleBookmark = useCallback((hadith: HadithRecord) => {
    setSavedEntries((prev) => {
      const list = Array.isArray(prev) ? prev : [];
      const exists = list.some((e) => e.hadith.id === hadith.id);
      const next = exists
        ? list.filter((e) => e.hadith.id !== hadith.id)
        : [{ hadith, savedAt: new Date().toISOString(), note: '' }, ...list];
      persistSavedHadiths(next);
      return next;
    });
  }, []);

  const handleSaveNote = useCallback((hadith: HadithRecord, note: string) => {
    setSavedEntries((prev) => {
      const list = Array.isArray(prev) ? prev : [];
      const idx = list.findIndex((e) => e.hadith.id === hadith.id);
      const next =
        idx >= 0
          ? list.map((e, i) => (i === idx ? { ...e, hadith, note } : e))
          : [{ hadith, savedAt: new Date().toISOString(), note }, ...list];
      persistSavedHadiths(next);
      return next;
    });
  }, []);

  const handleRemoveBookmark = useCallback((hadithId: string) => {
    setSavedEntries((prev) => {
      const list = Array.isArray(prev) ? prev : [];
      const next = list.filter((e) => e.hadith.id !== hadithId);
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
      setRecentSearches((prev) => {
        const list = Array.isArray(prev) ? prev : [];
        const next = addRecentSearchEntry(list, cleaned, selectedBook);
        return Array.isArray(next) ? next : list;
      });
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
      setRecentSearches((prev) => {
        const list = Array.isArray(prev) ? prev : [];
        const next = addRecentSearchEntry(list, cleaned, book);
        return Array.isArray(next) ? next : list;
      });
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRemoveRecentSearch = useCallback((query: string) => {
    setRecentSearches((prev) => {
      const list = Array.isArray(prev) ? prev : [];
      const next = removeRecentSearchEntry(list, query);
      return Array.isArray(next) ? next : [];
    });
  }, []);

  const handleClearRecentSearches = useCallback(() => {
    const cleared = clearAllRecentSearches();
    setRecentSearches(Array.isArray(cleared) ? cleared : []);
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
    [bookStats]
  );
  const statsMap = useMemo(() => new Map(bookStats.map((s) => [s.id, s])), [bookStats]);

  const topicRecommendation = useMemo(
    () =>
      analyzeRecentSearchesForTopics(safeRecentSearches, {
        activeQuery: submittedQuery || undefined,
        limit: 6,
        categoryCounts: categoryCountMap,
      }),
    [safeRecentSearches, submittedQuery, categoryCountMap]
  );

  const currentSavedNote = detailTarget
    ? (safeSavedEntries.find(
        (e) => e.hadith.id === `${detailTarget.bookId}:${detailTarget.hadithNumber}`
      )?.note ?? '')
    : '';
  return (
    <div className="flex min-h-screen flex-col bg-[#FAF8F4] text-[#1C1917] dark:bg-[#141311] dark:text-[#EDEAE4]">
      <Header
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        bookmarkCount={safeSavedEntries.length}
        onOpenQuickLookup={() => setQuickLookupOpen(true)}
      />

      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        {activeTab === 'books' ? (
          <BooksDirectoryView
            bookStats={bookStats}
            bookmarkedIds={bookmarkedIds}
            onToggleBookmark={handleToggleBookmark}
            onOpenDetail={(h) => setDetailTarget({ bookId: h.bookId, hadithNumber: h.hadithNumber, initialHadith: h })}
            onOpenIsnad={(h) => setDetailTarget({ bookId: h.bookId, hadithNumber: h.hadithNumber, initialHadith: h, focusSection: 'isnad' })}
            onCompare={handleCompareHadith}
            onShare={setShareTarget}
            onSearchInBook={handleSearchInBook}
          />
        ) : activeTab === 'topics' ? (
          <TopicsView
            bookmarkedIds={bookmarkedIds}
            onToggleBookmark={handleToggleBookmark}
            onOpenDetail={(h) => setDetailTarget({ bookId: h.bookId, hadithNumber: h.hadithNumber, initialHadith: h })}
            onOpenIsnad={(h) => setDetailTarget({ bookId: h.bookId, hadithNumber: h.hadithNumber, initialHadith: h, focusSection: 'isnad' })}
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
            onOpenDetail={(h) => setDetailTarget({ bookId: h.bookId, hadithNumber: h.hadithNumber, initialHadith: h })}
          />
        ) : activeTab === 'narrators' ? (
          <NarratorStatsView
            bookmarkedIds={bookmarkedIds}
            onToggleBookmark={handleToggleBookmark}
            onOpenDetail={(h) => setDetailTarget({ bookId: h.bookId, hadithNumber: h.hadithNumber, initialHadith: h })}
            onOpenIsnad={(h) => setDetailTarget({ bookId: h.bookId, hadithNumber: h.hadithNumber, initialHadith: h, focusSection: 'isnad' })}
            onCompare={handleCompareHadith}
            onShare={setShareTarget}
          />
        ) : activeTab === 'quiz' ? (
          <QuizView
            bookmarkedIds={bookmarkedIds}
            onToggleBookmark={handleToggleBookmark}
            onOpenDetail={(h) => setDetailTarget({ bookId: h.bookId, hadithNumber: h.hadithNumber, initialHadith: h })}
          />
        ) : activeTab === 'bookmarks' ? (
          <BookmarksView
            entries={safeSavedEntries}
            onOpenDetail={(h) => setDetailTarget({ bookId: h.bookId, hadithNumber: h.hadithNumber, initialHadith: h })}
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
                    className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] ${globalMemorizationMode ? 'border-[#14532D] bg-[#14532D] text-white hover:bg-[#166534] dark:border-emerald-700 dark:bg-emerald-800 dark:hover:bg-emerald-700' : 'border-stone-200 bg-white text-stone-700 hover:border-[#14532D]/40 hover:text-[#14532D] dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-300 dark:hover:bg-stone-800 dark:hover:text-emerald-400'}`}
                  >
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{globalMemorizationMode ? 'Ezber Modu: Açık' : 'Ezber Modu'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDarkMode((d) => !d)}
                    className="inline-flex items-center gap-2 rounded-md border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 whitespace-nowrap shrink-0 transition-colors hover:bg-stone-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-300 dark:hover:bg-stone-800"
                  >
                    {darkMode ? <><Sun className="h-3.5 w-3.5 text-amber-400" /><span>Gündüz Okuma</span></> : <><Moon className="h-3.5 w-3.5 text-stone-500" /><span>Gece Okuma</span></>}
                  </button>
                </div>
              </div>

              {globalMemorizationMode ? (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border border-[#14532D]/25 bg-white px-4 py-2.5 text-xs dark:border-emerald-800/60 dark:bg-[#1B1A17]">
                  <p className="text-stone-700 dark:text-stone-300">
                    <strong className="font-semibold text-[#14532D] dark:text-emerald-400">Ezber Modu etkin</strong> · Kartlarda ve okuma penceresinde hadis metinleri gizli olarak açılır.
                    {totalCompletedHadiths > 0 ? <span className="ml-1.5 tabular-nums text-stone-500 dark:text-stone-400">({totalCompletedHadiths} hadis ezberlendi)</span> : null}
                  </p>
                  <button type="button" onClick={toggleGlobalMemorizationMode} className="font-medium text-stone-500 whitespace-nowrap shrink-0 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100">
                    Modu Kapat
                  </button>
                </div>
              ) : null}

              <form onSubmit={handleSearchSubmit} className="mt-6">
                <div className="flex flex-col gap-2.5 sm:flex-row">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400 dark:text-stone-500" aria-hidden="true" />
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
                      <button type="button" onClick={handleClearSearch} aria-label="Aramayı temizle" className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200">
                        <X className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>

                  <button type="submit" className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-[#14532D] px-7 text-sm font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#166534] dark:bg-emerald-800 dark:hover:bg-emerald-700">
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
                      {NARRATOR_SUGGESTIONS.map((name) => <option key={name} value={name} />)}
                    </datalist>
                    {narratorInput ? (
                      <button type="button" onClick={() => { setNarratorInput(''); setSubmittedNarrator(''); setPage(1); }} className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>

                  <div className="relative">
                    <Tag className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400 dark:text-stone-500" />
                    <select
                      value={selectedTopic}
                      onChange={(e) => { setSelectedTopic(e.target.value); setPage(1); }}
                      aria-label="Hadis konusu filtresi"
                      className="h-10 w-full appearance-none rounded-lg border border-stone-200 bg-white pl-10 pr-8 text-xs text-stone-900 transition-colors focus:border-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]/15 dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-100 dark:focus:border-emerald-500"
                    >
                      <option value="">Tüm Hadis Konuları (İlim Dalları ve Alt Başlıklar)</option>
                      {HADITH_TAXONOMY.map((main) => (
                        <optgroup key={main.id} label={`${main.order}. ${main.title}`}>
                          <option value={main.id}>Tüm {main.title}</option>
                          {main.subCategories.map((sub) => <option key={sub.id} value={sub.id}>— {sub.title}</option>)}
                        </optgroup>
                      ))}
                    </select>
                    {selectedTopic ? (
                      <button type="button" onClick={() => { setSelectedTopic(''); setPage(1); }} className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div role="group" aria-label="Arama kipi" className="inline-flex items-center rounded-md border border-stone-200 bg-stone-100/80 p-0.5 dark:border-stone-800 dark:bg-[#1C1B18]">
                      {([['all', 'Tüm Kelimeler'], ['exact', 'Tam İfade'], ['number', 'Hadis No']] as const).map(([mode, label]) => (
                        <button key={mode} type="button" onClick={() => { setSearchMode(mode); setPage(1); }} className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${searchMode === mode ? 'bg-white text-stone-900 shadow-xs dark:bg-stone-700 dark:text-stone-100' : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'}`}>
                          {label}
                        </button>
                      ))}
                    </div>

                    <div role="group" aria-label="Sıralama" className="inline-flex items-center rounded-md border border-stone-200 bg-stone-100/80 p-0.5 dark:border-stone-800 dark:bg-[#1C1B18]">
                      {([['relevance', 'Alaka'], ['number', 'Hadis Sırası']] as const).map(([s, label]) => (
                        <button key={s} type="button" onClick={() => { setSortMode(s); setPage(1); }} className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${sortMode === s ? 'bg-white text-stone-900 shadow-xs dark:bg-stone-700 dark:text-stone-100' : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'}`}>
                          {label}
                        </button>
                      ))}
                    </div>

                    <div role="group" aria-label="Sonuç gruplama görünümü" className="inline-flex items-center rounded-md border border-stone-200 bg-stone-100/80 p-0.5 dark:border-stone-800 dark:bg-[#1C1B18]">
                      <button type="button" onClick={() => setResultLayout('grouped')} className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${resultLayout === 'grouped' ? 'bg-white text-[#14532D] shadow-xs dark:bg-stone-700 dark:text-emerald-400' : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'}`}>
                        <Layers className="h-3.5 w-3.5" />
                        <span>Kaynağa Göre Gruplu</span>
                      </button>
                      <button type="button" onClick={() => setResultLayout('flat')} className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${resultLayout === 'flat' ? 'bg-white text-stone-900 shadow-xs dark:bg-stone-700 dark:text-stone-100' : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'}`}>
                        <List className="h-3.5 w-3.5" />
                        <span>Düz Liste</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
                    <span>Örnekler:</span>
                    {SAMPLE_QUERIES.map((sample, idx) => (
                      <React.Fragment key={sample}>
                        <button type="button" onClick={() => triggerQuery(sample, 'all')} className="text-stone-700 transition-colors hover:text-[#14532D] hover:underline underline-offset-4 dark:text-stone-300 dark:hover:text-emerald-400">
                          {sample}
                        </button>
                        {idx < SAMPLE_QUERIES.length - 1 ? <span aria-hidden="true" className="text-stone-300 dark:text-stone-700">·</span> : null}
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              </form>
            </section>
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
              <aside className="space-y-8 lg:col-span-3">
                <div>
                  <div className="mb-3 flex items-baseline justify-between">
                    <h2 className="font-display text-xl font-semibold text-stone-900 dark:text-stone-100">Kaynak Eserler</h2>
                    {selectedBook !== 'all' ? (
                      <button type="button" onClick={() => { setSelectedBook('all'); setPage(1); }} className="text-xs font-medium text-[#14532D] hover:underline dark:text-emerald-400">
                        Tümü
                      </button>
                    ) : null}
                  </div>

                  <div className="border-t border-stone-200 dark:border-stone-800">
                    <button
                      type="button"
                      onClick={() => { setSelectedBook('all'); setPage(1); }}
                      className={`flex w-full items-center justify-between border-b border-stone-200/80 py-2.5 text-left text-xs transition-colors dark:border-stone-800/80 ${selectedBook === 'all' ? 'font-semibold text-[#14532D] dark:text-emerald-400' : 'text-stone-700 hover:text-stone-950 dark:text-stone-300 dark:hover:text-white'}`}
                    >
                      <span>Tüm Kütüb-i Tis’a (9 Kitap)</span>
                      <span className="tabular-nums text-stone-400 dark:text-stone-500">
                        {searchData ? searchData.total.toLocaleString('tr-TR') : totalIndexedHadiths > 0 ? totalIndexedHadiths.toLocaleString('tr-TR') : '9 eser'}
                      </span>
                    </button>

                    {KUTUBI_TISA_BOOKS.map((book) => {
                      const isActive = selectedBook === book.id;
                      const matchCount = searchData?.bookCounts?.[book.id];
                      const indexedCount = statsMap.get(book.id)?.indexedCount;
                      return (
                        <button
                          key={book.id}
                          type="button"
                          onClick={() => { setSelectedBook(book.id); setPage(1); }}
                          className={`flex w-full items-center justify-between border-b border-stone-200/70 py-2.5 text-left text-xs transition-colors dark:border-stone-800/70 ${isActive ? 'font-semibold text-[#14532D] dark:text-emerald-400' : 'text-stone-600 hover:text-stone-950 dark:text-stone-400 dark:hover:text-stone-100'}`}
                        >
                          <span className="truncate pr-2">
                            <span className="mr-1.5 tabular-nums text-stone-400 dark:text-stone-600">{book.order}.</span>
                            {book.shortTitle}
                          </span>
                          <span className="tabular-nums shrink-0 text-stone-400 dark:text-stone-500">
                            {searchData && (submittedQuery || submittedNarrator || selectedTopic)
                              ? (matchCount ?? 0).toLocaleString('tr-TR')
                              : indexedCount && indexedCount > 0
                                ? indexedCount.toLocaleString('tr-TR')
                                : '—'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="hidden lg:block">
                  <div className="mb-3 flex items-baseline justify-between">
                    <h2 className="font-display text-xl font-semibold text-stone-900 dark:text-stone-100">Konu Başlıkları</h2>
                    <button type="button" onClick={() => setActiveTab('topics')} className="text-xs font-medium text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100">
                      Tümü
                    </button>
                  </div>
                  <ul className="space-y-2 text-xs">
                    {TOPIC_GATEWAYS.slice(0, 7).map((topic) => (
                      <li key={topic.id}>
                        <button type="button" onClick={() => triggerQuery(topic.query, 'all')} className="flex w-full items-center justify-between py-1 text-left text-stone-600 transition-colors hover:text-[#14532D] dark:text-stone-400 dark:hover:text-emerald-400">
                          <span>{topic.title}</span>
                          <ArrowRight className="h-3 w-3 opacity-50" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </aside>

              <div className="min-w-0 lg:col-span-9">
                {hasActiveSearchCriteria ? (
                  <section aria-label="Arama sonuçları" className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-3.5 text-xs dark:border-stone-800">
                      <div className="text-stone-600 dark:text-stone-400">
                        {searching ? (
                          <span className="inline-flex items-center gap-2 text-stone-700 dark:text-stone-300">
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#14532D] dark:text-emerald-400" />
                            <span>Kütüb-i Tis’a arşivi taranıyor…</span>
                          </span>
                        ) : searchData ? (
                          <span className="tabular-nums">
                            {submittedQuery ? <><strong className="font-semibold text-stone-900 dark:text-stone-100">“{submittedQuery}”</strong><span className="mx-1.5 text-stone-300 dark:text-stone-600">·</span></> : null}
                            {submittedNarrator ? <><span>Râvî: </span><strong className="font-semibold text-[#14532D] dark:text-emerald-400">{searchData.appliedFilters?.resolvedNarratorName ?? submittedNarrator}</strong><span className="mx-1.5 text-stone-300 dark:text-stone-600">·</span></> : null}
                            {selectedTopic ? <><span>Konu: </span><strong className="font-semibold text-[#854D0E] dark:text-amber-400">{searchData.appliedFilters?.resolvedTopicTitle ?? selectedTopic}</strong><span className="mx-1.5 text-stone-300 dark:text-stone-600">·</span></> : null}
                            <strong className="font-semibold text-stone-900 dark:text-stone-100">{searchData.total.toLocaleString('tr-TR')}</strong> rivayet
                            {selectedBook !== 'all' ? ` · ${BOOKS_BY_ID[selectedBook].title}` : searchData.groupedBySource?.length ? ` · ${searchData.groupedBySource.length} kaynakta` : ' · Tüm Kütüb-i Tis’a'}
                            {searchData.tookMs >= 0 ? ` (${searchData.tookMs} ms)` : ''}
                          </span>
                        ) : null}
                      </div>

                      <button type="button" onClick={handleClearSearch} className="font-medium text-stone-500 whitespace-nowrap shrink-0 transition-colors hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100">
                        Filtreleri Temizle
                      </button>
                    </div>

                    {submittedQuery.trim().length >= 2 && topicRecommendation.isPersonalized ? (
                      <RecommendedTopicsSection
                        recommendation={topicRecommendation}
                        recentSearches={safeRecentSearches}
                        variant="compact"
                        onOpenTopicCategory={handleOpenRecommendedTopic}
                        onRunSearchQuery={(q) => triggerQuery(q, 'all')}
                      />
                    ) : null}

                    {searchError ? (
                      <div className="border border-red-200 bg-red-50/70 p-6 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                        {searchError}
                      </div>
                    ) : null}

                    {searching && !searchData ? (
                      <div className="border border-stone-200 bg-white px-6 py-16 text-center dark:border-stone-800 dark:bg-[#1B1A17]">
                        <Loader2 className="mx-auto h-6 w-6 animate-spin text-[#14532D] dark:text-emerald-400" />
                        <p className="mt-3 text-sm font-medium text-stone-800 dark:text-stone-200">Hadis külliyatı dizini hazırlanıyor…</p>
                        <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">İlk aramada tam metin arşivi önbelleğe alınır; sonraki aramalar anlık sonuç verir.</p>
                      </div>
                    ) : null}

                    {!searching && searchData && searchData.results.length === 0 ? (
                      <div className="border border-stone-200 bg-white px-6 py-14 text-center dark:border-stone-800 dark:bg-[#1B1A17]">
                        <h3 className="font-display text-2xl font-semibold text-stone-900 dark:text-stone-100">Eşleşen hadis bulunamadı</h3>
                        <p className="mx-auto mt-2 max-w-md text-sm text-stone-600 dark:text-stone-400">
                          Daha genel anahtar kelimeler deneyebilir, râvî veya konu filtresini kaldırarak kapsamı genişletebilirsiniz.
                        </p>
                        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                          {searchMode !== 'all' ? (
                            <button type="button" onClick={() => setSearchMode('all')} className="rounded-md bg-[#14532D] px-4 py-2 text-xs font-medium text-white hover:bg-[#166534]">
                              Tüm Kelimeler Kipinde Ara
                            </button>
                          ) : null}
                          {submittedNarrator || selectedTopic ? (
                            <button type="button" onClick={() => { setNarratorInput(''); setSubmittedNarrator(''); setSelectedTopic(''); setPage(1); }} className="rounded-md border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-800 hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200">
                              Râvî ve Konu Filtresini Kaldır
                            </button>
                          ) : null}
                          {selectedBook !== 'all' ? (
                            <button type="button" onClick={() => setSelectedBook('all')} className="rounded-md border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-800 hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200">
                              Tüm Dokuz Kitapta Ara
                            </button>
                          ) : null}
                        </div>
                      </div>
                    ) : null}

                    {searchData && searchData.results.length > 0 ? (
                      <div className={`transition-opacity ${searching ? 'opacity-60' : 'opacity-100'}`}>
                        {resultLayout === 'grouped' && selectedBook === 'all' && searchData.groupedBySource && searchData.groupedBySource.length > 0 ? (
                          <SourceGroupedSearchResults
                            groups={searchData.groupedBySource}
                            highlightQuery={submittedQuery}
                            bookmarkedIds={bookmarkedIds}
                            onToggleBookmark={handleToggleBookmark}
                            onOpenDetail={(h) => setDetailTarget({ bookId: h.bookId, hadithNumber: h.hadithNumber, initialHadith: h })}
                            onOpenIsnad={(h) => setDetailTarget({ bookId: h.bookId, hadithNumber: h.hadithNumber, initialHadith: h, focusSection: 'isnad' })}
                            onCompare={handleCompareHadith}
                            onShare={setShareTarget}
                            onInspectBookAll={handleInspectBookAll}
                          />
                        ) : (
                          <div className="space-y-4">
                            {searchData.results.map((hadith) => (
                              <HadithCard
                                key={hadith.id}
                                hadith={hadith}
                                highlightQuery={submittedQuery}
                                isBookmarked={bookmarkedIds.has(hadith.id)}
                                onToggleBookmark={handleToggleBookmark}
                                onOpenDetail={(h) => setDetailTarget({ bookId: h.bookId, hadithNumber: h.hadithNumber, initialHadith: h })}
                                onOpenIsnad={(h) => setDetailTarget({ bookId: h.bookId, hadithNumber: h.hadithNumber, initialHadith: h, focusSection: 'isnad' })}
                                onCompare={handleCompareHadith}
                                onShare={setShareTarget}
                              />
                            ))}

                            {searchData.totalPages > 1 ? (
                              <div className="flex items-center justify-between border-t border-stone-200 pt-5 dark:border-stone-800">
                                <span className="text-xs tabular-nums text-stone-500 dark:text-stone-400">
                                  Sayfa {searchData.page} / {searchData.totalPages} (Toplam {searchData.total.toLocaleString('tr-TR')} sonuç)
                                </span>
                                <div className="flex items-center gap-2">
                                  <button type="button" disabled={page <= 1} onClick={() => { setPage((p) => Math.max(1, p - 1)); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="rounded-md border border-stone-200 bg-white px-3.5 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-50 disabled:opacity-40 dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-200">
                                    Önceki
                                  </button>
                                  <button type="button" disabled={page >= searchData.totalPages} onClick={() => { setPage((p) => Math.min(searchData.totalPages, p + 1)); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="rounded-md border border-stone-200 bg-white px-3.5 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-50 disabled:opacity-40 dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-200">
                                    Sonraki
                                  </button>
                                </div>
                              </div>
                            ) : null}
                          </div>
                        )}
                      </div>
                    ) : null}
                  </section>
                ) : (
                  <div className="space-y-10">
                    {safeRecentSearches.length > 0 ? (
                      <RecommendedTopicsSection
                        recommendation={topicRecommendation}
                        recentSearches={safeRecentSearches}
                        variant="discovery"
                        onOpenTopicCategory={handleOpenRecommendedTopic}
                        onRunSearchQuery={(q) => triggerQuery(q, 'all')}
                        onRemoveRecentSearch={handleRemoveRecentSearch}
                        onClearRecentSearches={handleClearRecentSearches}
                      />
                    ) : null}

                    <section aria-label="Günün hadisi" className="border border-stone-200/90 bg-white px-6 py-7 sm:px-8 sm:py-8 dark:border-stone-800 dark:bg-[#1B1A17]">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
                        <span className="font-medium tracking-widest uppercase">Günün Hadisi · Seçme Rivayet</span>
                        <span className="font-medium text-[#14532D] dark:text-emerald-400">{formatAcademicCitation(dailyHadith)}</span>
                      </div>

                      {dailyHadith.textAr ? (
                        <p lang="ar" dir="rtl" className="font-arabic mt-5 border-t border-b border-stone-100 py-5 text-right text-2xl leading-[2.1] text-stone-900 dark:border-stone-800 dark:text-stone-100">
                          {dailyHadith.textAr}
                        </p>
                      ) : null}

                      <p className="mt-5 max-w-[68ch] font-display text-2xl leading-[1.5] text-stone-900 dark:text-stone-100">
                        <GlossaryAnnotatedText text={dailyHadith.textTr} />
                      </p>

                      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-stone-100 pt-4 text-xs dark:border-stone-800">
                        <span className="text-stone-500 dark:text-stone-400">
                          {dailyHadith.bookTitle} · {dailyHadith.sectionNameTr}
                          {dailyHadith.grades?.[0]?.grade ? ` · ${dailyHadith.grades[0].grade}` : ''}
                        </span>

                        <div className="flex flex-wrap items-center gap-4">
                          <button type="button" onClick={() => setShareTarget(dailyHadith)} className="inline-flex items-center gap-1.5 font-medium text-stone-600 hover:text-[#14532D] hover:underline underline-offset-4 dark:text-stone-400 dark:hover:text-emerald-400">
                            <Share2 className="h-3.5 w-3.5" />
                            <span>Paylaş</span>
                          </button>
                          <button type="button" onClick={() => handleCompareHadith(dailyHadith)} className="inline-flex items-center gap-1.5 font-medium text-stone-600 hover:text-[#14532D] hover:underline underline-offset-4 dark:text-stone-400 dark:hover:text-emerald-400">
                            <span>Diğer Kitaplarla Karşılaştır</span>
                          </button>
                          <button type="button" onClick={() => setDetailTarget({ bookId: dailyHadith.bookId, hadithNumber: dailyHadith.hadithNumber, initialHadith: dailyHadith, focusSection: 'isnad' })} className="inline-flex items-center gap-1.5 font-medium text-stone-600 hover:text-[#14532D] hover:underline underline-offset-4 dark:text-stone-400 dark:hover:text-emerald-400">
                            <Network className="h-3.5 w-3.5" />
                            <span>İsnâd Ağı</span>
                          </button>
                          <button type="button" onClick={() => setDetailTarget({ bookId: dailyHadith.bookId, hadithNumber: dailyHadith.hadithNumber, initialHadith: dailyHadith })} className="inline-flex items-center gap-1.5 font-semibold text-[#14532D] hover:underline underline-offset-4 dark:text-emerald-400">
                            <BookOpen className="h-3.5 w-3.5" />
                            <span>Tahric ve Okuma Penceresini Aç</span>
                          </button>
                        </div>
                      </div>
                    </section>

                    {safeRecentSearches.length === 0 ? (
                      <RecommendedTopicsSection
                        recommendation={topicRecommendation}
                        recentSearches={safeRecentSearches}
                        variant="discovery"
                        onOpenTopicCategory={handleOpenRecommendedTopic}
                        onRunSearchQuery={(q) => triggerQuery(q, 'all')}
                      />
                    ) : null}

                    <section aria-label="Kütüb-i Tis'a'dan seçkin rivayetler" className="space-y-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h2 className="font-display text-2xl font-semibold text-stone-900 dark:text-stone-100">Kütüb-i Tis’a’dan Temel Rivayetler</h2>
                        <button type="button" onClick={() => setActiveTab('books')} className="text-xs font-medium text-[#14532D] hover:underline underline-offset-4 dark:text-emerald-400">
                          Dokuz Kitap Fihristini İncele
                        </button>
                      </div>

                      <div className="space-y-4">
                        {featuredHadiths.filter((h) => h.id !== dailyHadith.id).map((hadith) => (
                          <HadithCard
                            key={hadith.id}
                            hadith={hadith}
                            isBookmarked={bookmarkedIds.has(hadith.id)}
                            onToggleBookmark={handleToggleBookmark}
                            onOpenDetail={(h) => setDetailTarget({ bookId: h.bookId, hadithNumber: h.hadithNumber, initialHadith: h })}
                            onOpenIsnad={(h) => setDetailTarget({ bookId: h.bookId, hadithNumber: h.hadithNumber, initialHadith: h, focusSection: 'isnad' })}
                            onCompare={handleCompareHadith}
                            onShare={setShareTarget}
                          />
                        ))}
                      </div>
                    </section>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      <footer className="mt-16 border-t border-stone-200/90 bg-[#F4F1EA]/70 dark:border-stone-800 dark:bg-[#11100E]">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-3 px-4 py-8 text-xs text-stone-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8 dark:text-stone-400">
          <p className="font-display text-base font-semibold text-stone-800 dark:text-stone-200">Kütüb-i Tis’a Hadis Arşivi</p>
          <p>Buhârî · Müslim · Ebû Dâvûd · Tirmizî · Nesâî · İbn Mâce · Muvatta’ · Müsned-i Ahmed · Sünen-i Dârimî</p>
        </div>
      </footer>

      {detailTarget ? (
        <HadithDetailModal
          bookId={detailTarget.bookId}
          hadithNumber={detailTarget.hadithNumber}
          initialHadith={detailTarget.initialHadith}
          initialFocusSection={detailTarget.focusSection}
          isBookmarked={bookmarkedIds.has(`${detailTarget.bookId}:${detailTarget.hadithNumber}`)}
          savedNote={currentSavedNote}
          onToggleBookmark={handleToggleBookmark}
          onSaveNote={handleSaveNote}
          onNavigate={(bId, hNum) => setDetailTarget({ bookId: bId, hadithNumber: hNum })}
          onCompare={handleCompareHadith}
          onShare={setShareTarget}
          onClose={() => setDetailTarget(null)}
        />
      ) : null}

      {shareTarget ? <HadithShareModal hadith={shareTarget} onClose={() => setShareTarget(null)} /> : null}
      {quickLookupOpen ? <QuickLookupModal onLookup={(bId, hNum) => setDetailTarget({ bookId: bId, hadithNumber: hNum })} onClose={() => setQuickLookupOpen(false)} /> : null}
    </div>
  );
}

export default function App() {
  return (
    <MemorizationProvider>
      <KutubiTisaApp />
      <GlossaryTooltipHost />
    </MemorizationProvider>
  );
}