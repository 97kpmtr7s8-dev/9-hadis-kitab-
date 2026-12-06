import React, { useState } from 'react';
import { ArrowRight, BookOpen, ChevronDown, ChevronRight } from 'lucide-react';
import { BOOKS_BY_ID } from '../data/booksMeta.ts';
import type { BookId, HadithRecord, SourceGroupedSearchBucket } from '../types/hadith.ts';
import { HadithCard } from './HadithCard.tsx';

interface SourceGroupedSearchResultsProps {
  groups: SourceGroupedSearchBucket[];
  highlightQuery: string;
  bookmarkedIds: Set<string>;
  onToggleBookmark: (hadith: HadithRecord) => void;
  onOpenDetail: (hadith: HadithRecord) => void;
  onOpenIsnad: (hadith: HadithRecord) => void;
  onCompare: (hadith: HadithRecord) => void;
  onShare: (hadith: HadithRecord) => void;
  onInspectBookAll: (bookId: BookId) => void;
}

export const SourceGroupedSearchResults: React.FC<SourceGroupedSearchResultsProps> = ({
  groups,
  highlightQuery,
  bookmarkedIds,
  onToggleBookmark,
  onOpenDetail,
  onOpenIsnad,
  onCompare,
  onShare,
  onInspectBookAll,
}) => {
  const [collapsedBooks, setCollapsedBooks] = useState(() => new Set() as Set<BookId>);

  const normalizedGroups = (Array.isArray(groups) ? groups : []).map((raw: any, index: number) => {
    const bookId = (raw.bookId ?? 'bukhari') as BookId;
    const meta = BOOKS_BY_ID[bookId];
    const items: HadithRecord[] = Array.isArray(raw.items)
      ? raw.items
      : Array.isArray(raw.results)
        ? raw.results
        : [];
    const totalCount =
      typeof raw.totalCount === 'number'
        ? raw.totalCount
        : typeof raw.count === 'number'
          ? raw.count
          : items.length;

    return {
      bookId,
      order: raw.order ?? meta?.order ?? index + 1,
      bookTitle: raw.bookTitle ?? meta?.title ?? bookId,
      bookShortTitle: raw.bookShortTitle ?? meta?.shortTitle ?? raw.bookTitle ?? bookId,
      arabicTitle: raw.arabicTitle ?? meta?.arabicTitle ?? '',
      author: raw.author ?? meta?.author ?? '',
      category: raw.category ?? meta?.category ?? '',
      totalCount,
      items,
      hasMore: typeof raw.hasMore === 'boolean' ? raw.hasMore : totalCount > items.length,
    };
  });

  const toggleGroup = (bookId: BookId) => {
    setCollapsedBooks((prev) => {
      const next = new Set(prev);
      if (next.has(bookId)) {
        next.delete(bookId);
      } else {
        next.add(bookId);
      }
      return next;
    });
  };

  const allCollapsed = normalizedGroups.length > 0 && collapsedBooks.size >= normalizedGroups.length;

  const handleToggleAll = () => {
    if (allCollapsed) {
      setCollapsedBooks(new Set() as Set<BookId>);
    } else {
      setCollapsedBooks(new Set(normalizedGroups.map((g) => g.bookId)));
    }
  };

  const scrollToGroup = (bookId: BookId) => {
    setCollapsedBooks((prev) => {
      if (!prev.has(bookId)) return prev;
      const next = new Set(prev);
      next.delete(bookId);
      return next;
    });
    const el = document.getElementById(`source-group-${bookId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="space-y-6">
      {/* Quick Source Distribution & Jump Bar */}
      <div className="border border-stone-200/90 bg-white px-4 py-3.5 dark:border-stone-800 dark:bg-[#1B1A17]">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-stone-100 dark:border-stone-800">
          <div className="flex items-center gap-2 text-xs font-medium text-stone-700 dark:text-stone-300">
            <BookOpen className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
            <span>
              Kaynak Bazlı Dağılım{' '}
              <span className="tabular-nums text-stone-500 dark:text-stone-400">
                ({normalizedGroups.length} kaynak eserde eşleşme)
              </span>
            </span>
          </div>

          {normalizedGroups.length > 1 ? (
            <button
              type="button"
              onClick={handleToggleAll}
              className="text-xs font-medium text-stone-500 whitespace-nowrap shrink-0 transition-colors hover:text-[#14532D] dark:text-stone-400 dark:hover:text-emerald-400"
            >
              {allCollapsed ? 'Tüm Grupları Aç' : 'Tüm Grupları Daralt'}
            </button>
          ) : null}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
          {normalizedGroups.map((group, idx) => (
            <React.Fragment key={group.bookId}>
              <button
                type="button"
                onClick={() => scrollToGroup(group.bookId)}
                className="inline-flex items-baseline gap-1.5 text-stone-700 transition-colors hover:text-[#14532D] hover:underline underline-offset-4 dark:text-stone-300 dark:hover:text-emerald-400"
              >
                <span className="font-medium">{group.bookShortTitle}</span>
                <span className="tabular-nums text-[11px] font-semibold text-[#854D0E] dark:text-amber-400">
                  ({group.totalCount.toLocaleString('tr-TR')})
                </span>
              </button>
              {idx < normalizedGroups.length - 1 ? (
                <span aria-hidden="true" className="text-stone-300 dark:text-stone-700">
                  ·
                </span>
              ) : null}
            </React.Fragment>
          ))}
        </div>
      </div>

      {/* Grouped Source Sections */}
      {normalizedGroups.map((group) => {
        const isCollapsed = collapsedBooks.has(group.bookId);

        return (
          <section
            key={group.bookId}
            id={`source-group-${group.bookId}`}
            aria-label={`${group.bookTitle} arama sonuçları`}
            className="scroll-mt-24 border border-stone-200/90 bg-white/70 dark:border-stone-800 dark:bg-[#171614]"
          >
            {/* Source Book Group Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200/80 bg-white px-5 py-4 dark:border-stone-800 dark:bg-[#1C1B18]">
              <button
                type="button"
                onClick={() => toggleGroup(group.bookId)}
                aria-expanded={!isCollapsed}
                className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D]"
              >
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-stone-200 bg-[#FAF8F4] text-stone-600 dark:border-stone-700 dark:bg-[#141311] dark:text-stone-400">
                  {isCollapsed ? (
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </span>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                    <span className="text-xs font-semibold tabular-nums text-stone-400 dark:text-stone-500">
                      0{group.order}
                    </span>
                    <h3 className="font-display text-xl font-semibold text-stone-900 dark:text-stone-100">
                      {group.bookTitle}
                    </h3>
                    <span
                      lang="ar"
                      dir="rtl"
                      className="font-arabic text-base text-stone-500 dark:text-stone-400"
                    >
                      {group.arabicTitle}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                    {group.author}
                    <span className="mx-1.5 text-stone-300 dark:text-stone-600">·</span>
                    <span>{group.category}</span>
                  </p>
                </div>
              </button>

              <div className="flex items-center gap-4 shrink-0">
                <span className="text-xs tabular-nums text-stone-600 dark:text-stone-300">
                  <strong className="font-semibold text-[#14532D] dark:text-emerald-400">
                    {group.totalCount.toLocaleString('tr-TR')}
                  </strong>{' '}
                  rivayet
                </span>

                {group.hasMore ? (
                  <button
                    type="button"
                    onClick={() => onInspectBookAll(group.bookId)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#14532D] whitespace-nowrap shrink-0 transition-colors hover:underline underline-offset-4 dark:text-emerald-400"
                  >
                    <span>Tümünü gör</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>

            {/* Hadith Cards Inside Source Group */}
            {!isCollapsed ? (
              <div className="space-y-3 p-4">
                {group.items.map((hadith) => (
                  <HadithCard
                    key={hadith.id}
                    hadith={hadith}
                    highlightQuery={highlightQuery}
                    isBookmarked={bookmarkedIds.has(hadith.id)}
                    onToggleBookmark={onToggleBookmark}
                    onOpenDetail={onOpenDetail}
                    onOpenIsnad={onOpenIsnad}
                    onCompare={onCompare}
                    onShare={onShare}
                  />
                ))}

                {group.hasMore ? (
                  <div className="flex items-center justify-between border-t border-stone-200/70 pt-3 text-xs dark:border-stone-800">
                    <span className="tabular-nums text-stone-500 dark:text-stone-400">
                      {group.bookShortTitle} kaynağından ilk {group.items.length} eşleşme gösteriliyor
                    </span>
                    <button
                      type="button"
                      onClick={() => onInspectBookAll(group.bookId)}
                      className="inline-flex items-center gap-1.5 font-semibold text-[#14532D] whitespace-nowrap shrink-0 transition-colors hover:underline underline-offset-4 dark:text-emerald-400"
                    >
                      <span>
                        {group.bookShortTitle} içindeki tüm {group.totalCount.toLocaleString('tr-TR')} rivayeti listele
                      </span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
};