import React from 'react';
import { Hash } from 'lucide-react';

export type ActiveTab =
  | 'search'
  | 'books'
  | 'topics'
  | 'compare'
  | 'narrators'
  | 'quiz'
  | 'bookmarks';

interface HeaderProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  bookmarkCount: number;
  onOpenQuickLookup: () => void;
}

const NAV_ITEMS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'search', label: 'Arama' },
  { id: 'books', label: 'Dokuz Kitap' },
  { id: 'topics', label: 'Konular' },
  { id: 'compare', label: 'Karşılaştırma' },
  { id: 'narrators', label: 'Râvî İstatistikleri' },
  { id: 'quiz', label: 'Quiz Modu' },
  { id: 'bookmarks', label: 'Kütüphanem' },
];

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onSelectTab,
  bookmarkCount,
  onOpenQuickLookup,
}) => {
  return (
    <header className="sticky top-0 z-30 border-b border-stone-200/90 bg-[#FAF8F4]/95 backdrop-blur-sm dark:border-stone-800 dark:bg-[#141311]/95">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-4 px-4 sm:px-6 lg:gap-8 lg:px-8">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('search')}
          className="font-display text-2xl font-semibold tracking-tight text-stone-900 whitespace-nowrap shrink-0 transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:text-stone-100"
        >
          Kütüb-i Tis’a
        </button>

        {/* Zone 2: Clean single-line typography nav links */}
        <nav
          aria-label="Ana gezinme"
          className="hidden md:flex items-center gap-3.5 lg:gap-5 text-[13px] xl:text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-2 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] ${
                  isActive
                    ? 'text-[#14532D] dark:text-emerald-400'
                    : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                }`}
              >
                <span>
                  {item.label}
                  {item.id === 'bookmarks' && bookmarkCount > 0 ? (
                    <span className="ml-1.5 text-xs tabular-nums text-stone-400 dark:text-stone-500">
                      ({bookmarkCount})
                    </span>
                  ) : null}
                </span>
                {isActive ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[#14532D] dark:bg-emerald-400"
                  />
                ) : null}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action button */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onOpenQuickLookup}
            className="inline-flex items-center gap-2 rounded-lg bg-[#14532D] px-4 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#166534] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] focus-visible:ring-offset-2 dark:bg-emerald-800 dark:hover:bg-emerald-700 dark:focus-visible:ring-offset-[#141311]"
          >
            <Hash className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Numara ile Bul</span>
          </button>
        </div>
      </div>

      {/* Compact mobile navigation row */}
      <nav
        aria-label="Mobil gezinme"
        className="flex md:hidden items-center justify-between gap-2 overflow-x-auto border-t border-stone-200/70 px-4 py-2 dark:border-stone-800"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`px-2 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                isActive
                  ? 'text-[#14532D] underline underline-offset-4 dark:text-emerald-400'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              {item.label}
              {item.id === 'bookmarks' && bookmarkCount > 0 ? ` (${bookmarkCount})` : ''}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
