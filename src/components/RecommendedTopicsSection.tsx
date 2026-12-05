import React from 'react';
import { ArrowRight, Compass, History, Search, Trash2, X } from 'lucide-react';
import type {
  RecentSearchEntry,
  TopicRecommendationResult,
} from '../utils/searchRecommendations.ts';

interface RecommendedTopicsSectionProps {
  recommendation: TopicRecommendationResult;
  recentSearches: RecentSearchEntry[];
  variant: 'discovery' | 'compact';
  onOpenTopicCategory: (mainId: string, subId: string) => void;
  onRunSearchQuery: (query: string) => void;
  onRemoveRecentSearch?: (query: string) => void;
  onClearRecentSearches?: () => void;
}

export const RecommendedTopicsSection: React.FC<RecommendedTopicsSectionProps> = ({
  recommendation,
  recentSearches,
  variant,
  onOpenTopicCategory,
  onRunSearchQuery,
  onRemoveRecentSearch,
  onClearRecentSearches,
}) => {
  const { isPersonalized, suggestions } = recommendation;

  if (suggestions.length === 0) return null;

  // Compact contextual row displayed alongside active search results
  if (variant === 'compact') {
    const compactCards = suggestions.slice(0, 3);
    return (
      <section
        aria-label="Aramanızla ilgili önerilen konu kartları"
        className="border border-stone-200/90 bg-white px-5 py-4 dark:border-stone-800 dark:bg-[#1B1A17]"
      >
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-center gap-2">
            <Compass
              className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400"
              aria-hidden="true"
            />
            <h3 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
              Aramanızla İlgili Konu Kartları
            </h3>
          </div>
          <span className="text-[11px] text-stone-500 dark:text-stone-400">
            Son sorgularınıza göre tematik hadis başlıkları
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {compactCards.map((card) => (
            <button
              key={card.subId}
              type="button"
              onClick={() => onOpenTopicCategory(card.mainId, card.subId)}
              className="group flex flex-col justify-between border border-stone-200/80 bg-[#FAF8F4]/70 p-3.5 text-left transition-colors hover:border-[#14532D]/50 hover:bg-[#FAF8F4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:border-stone-800 dark:bg-[#141311]/70 dark:hover:border-emerald-700/60 dark:hover:bg-[#1F1E1A]"
            >
              <div>
                <div className="flex items-baseline justify-between gap-2 text-[11px] text-stone-500 dark:text-stone-400">
                  <span className="truncate">{card.mainTitle}</span>
                  {typeof card.hadithCount === 'number' && card.hadithCount > 0 ? (
                    <span className="shrink-0 tabular-nums text-stone-400 dark:text-stone-500">
                      {card.hadithCount.toLocaleString('tr-TR')} rivayet
                    </span>
                  ) : null}
                </div>
                <p className="font-display mt-1 text-base font-semibold leading-snug text-stone-900 group-hover:text-[#14532D] dark:text-stone-100 dark:group-hover:text-emerald-400">
                  {card.title}
                </p>
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-stone-200/70 pt-2 text-[11px] dark:border-stone-800">
                <span className="truncate text-stone-500 dark:text-stone-400">
                  {card.reasonText}
                </span>
                <ArrowRight
                  className="h-3 w-3 shrink-0 text-[#14532D] transition-transform group-hover:translate-x-0.5 dark:text-emerald-400"
                  aria-hidden="true"
                />
              </div>
            </button>
          ))}
        </div>
      </section>
    );
  }

  // Full editorial discovery section on the main view
  const displayedRecent = recentSearches.slice(0, 6);

  return (
    <section
      aria-labelledby="onerilen-konular-baslik"
      className="space-y-4"
    >
      {/* Editorial Section Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-stone-200/90 pb-3.5 dark:border-stone-800">
        <div>
          <p className="text-xs font-medium tracking-widest uppercase text-stone-500 dark:text-stone-400">
            {isPersonalized
              ? 'Son Aramalarınızın Tematik Analizi'
              : 'Hızlı Tematik Keşif · Kütüb-i Tis’a'}
          </p>
          <h2
            id="onerilen-konular-baslik"
            className="font-display mt-1 text-2xl font-semibold text-stone-900 sm:text-3xl dark:text-stone-100"
          >
            {isPersonalized
              ? 'Son Aramalarınıza Göre Önerilen Konular'
              : 'İlgi Alanınıza Göre Konu Kartları'}
          </h2>
        </div>

        {recentSearches.length > 0 && onClearRecentSearches ? (
          <button
            type="button"
            onClick={onClearRecentSearches}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 whitespace-nowrap shrink-0 transition-colors hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Arama Geçmişini Temizle</span>
          </button>
        ) : null}
      </div>

      {/* Quiet Recent Search Trail (Zero Pills — clean typographic list with separators) */}
      {displayedRecent.length > 0 ? (
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-stone-500 dark:text-stone-400">
          <span className="inline-flex items-center gap-1.5 font-medium text-stone-600 dark:text-stone-300">
            <History className="h-3.5 w-3.5 text-stone-400 dark:text-stone-500" aria-hidden="true" />
            <span>Son aramalar:</span>
          </span>
          {displayedRecent.map((entry, idx) => (
            <React.Fragment key={entry.query}>
              <span className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onRunSearchQuery(entry.query)}
                  className="text-stone-700 transition-colors hover:text-[#14532D] hover:underline underline-offset-4 dark:text-stone-300 dark:hover:text-emerald-400"
                >
                  {entry.query}
                </button>
                {onRemoveRecentSearch ? (
                  <button
                    type="button"
                    onClick={() => onRemoveRecentSearch(entry.query)}
                    aria-label={`“${entry.query}” aramasını geçmişten kaldır`}
                    className="rounded p-0.5 text-stone-400 transition-colors hover:text-stone-800 dark:text-stone-500 dark:hover:text-stone-200"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                ) : null}
              </span>
              {idx < displayedRecent.length - 1 ? (
                <span aria-hidden="true" className="text-stone-300 dark:text-stone-700">
                  ·
                </span>
              ) : null}
            </React.Fragment>
          ))}
        </div>
      ) : (
        <p className="text-xs leading-relaxed text-stone-500 dark:text-stone-400">
          Arama kutusunda kelime, konu veya hadis referansı arattığınızda son sorgularınız analiz edilerek ilgili fıkıh, ahlak, tefsir ve siyer konu kartları burada otomatik olarak güncellenir.
        </p>
      )}

      {/* Editorial Topic Recommendation Cards Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {suggestions.map((card) => (
          <article
            key={card.subId}
            className="flex flex-col justify-between border border-stone-200/90 bg-white p-5 transition-colors hover:border-stone-300 dark:border-stone-800 dark:bg-[#1B1A17] dark:hover:border-stone-700"
          >
            <div>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
                  {card.mainTitle}
                  {typeof card.hadithCount === 'number' && card.hadithCount > 0 ? (
                    <span className="tabular-nums text-stone-400 dark:text-stone-500">
                      {' '}
                      · {card.hadithCount.toLocaleString('tr-TR')} rivayet
                    </span>
                  ) : null}
                </span>
                <span
                  lang="ar"
                  dir="rtl"
                  className="font-arabic shrink-0 text-sm text-[#854D0E] dark:text-amber-400"
                >
                  {card.arabicTitle}
                </span>
              </div>

              <h3 className="font-display mt-2 text-xl font-semibold leading-snug text-stone-900 dark:text-stone-100">
                <button
                  type="button"
                  onClick={() => onOpenTopicCategory(card.mainId, card.subId)}
                  className="text-left transition-colors hover:text-[#14532D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:hover:text-emerald-400"
                >
                  {card.title}
                </button>
              </h3>

              <p className="mt-2 text-xs leading-relaxed text-stone-600 dark:text-stone-300">
                {card.description}
              </p>
            </div>

            <div className="mt-4 border-t border-stone-100 pt-3.5 dark:border-stone-800">
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                {card.reasonText}
              </p>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onOpenTopicCategory(card.mainId, card.subId)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#14532D] whitespace-nowrap shrink-0 hover:underline underline-offset-4 dark:text-emerald-400"
                >
                  <span>Konu Hadislerini İncele</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => onRunSearchQuery(card.searchQuery)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 whitespace-nowrap shrink-0 transition-colors hover:text-stone-950 dark:text-stone-400 dark:hover:text-stone-100"
                >
                  <Search className="h-3 w-3" aria-hidden="true" />
                  <span>Aramada Listele</span>
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
};
