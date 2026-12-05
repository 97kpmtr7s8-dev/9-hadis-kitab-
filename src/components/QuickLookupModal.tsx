import React, { useEffect, useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { KUTUBI_TISA_BOOKS } from '../data/booksMeta.ts';
import type { BookId } from '../types/hadith.ts';

interface QuickLookupModalProps {
  onLookup: (bookId: BookId, hadithNumber: number) => void;
  onClose: () => void;
}

const SAMPLE_REFERENCES: Array<{ label: string; bookId: BookId; num: number }> = [
  { label: 'Buhârî, 1 (Ameller niyetlere göredir)', bookId: 'bukhari', num: 1 },
  { label: 'Müslim, 2588 (Sadaka ve tevazu)', bookId: 'muslim', num: 2588 },
  { label: 'Tirmizî, 1924 (Merhamet hadisi)', bookId: 'tirmidhi', num: 1924 },
  { label: 'Ahmed b. Hanbel, 8952 (Güzel ahlak)', bookId: 'ahmad', num: 8952 },
  { label: 'Dârimî, 297 (İlim talebesinin fazileti)', bookId: 'darimi', num: 297 },
];

export const QuickLookupModal: React.FC<QuickLookupModalProps> = ({
  onLookup,
  onClose,
}) => {
  const [selectedBook, setSelectedBook] = useState<BookId>('bukhari');
  const [numberInput, setNumberInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const resolveAndLookup = async (bookId: BookId, num: number) => {
    if (bookId === 'muslim' && num <= 3033) {
      try {
        const res = await fetch(`/api/hadith/muslim/${num}?by=abdulbaqi`);
        if (res.ok) {
          const data = await res.json();
          if (data.hadith?.hadithNumber) {
            onLookup('muslim', data.hadith.hadithNumber);
            onClose();
            return;
          }
        }
      } catch {
        // Fall back to direct lookup
      }
    }
    onLookup(bookId, num);
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(numberInput.trim());
    if (!parsed || Number.isNaN(parsed) || parsed < 1) {
      setErrorMsg('Lütfen geçerli bir hadis numarası giriniz.');
      return;
    }
    setErrorMsg('');
    void resolveAndLookup(selectedBook, parsed);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Hadis numarası ile hızlı erişim"
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg border border-stone-200 bg-[#FAF8F4] shadow-2xl dark:border-stone-800 dark:bg-[#171614]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-stone-200 bg-white px-6 py-4 dark:border-stone-800 dark:bg-[#1C1B18]">
          <div>
            <h2 className="font-display text-2xl font-semibold text-stone-900 dark:text-stone-100">
              Hadis Numarası ile Bul
            </h2>
            <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
              Kaynak eser ve hadis numarasını seçerek doğrudan metne ulaşın.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-6">
          <div>
            <label
              htmlFor="lookup-book"
              className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-stone-300"
            >
              Hadis Kitabı (Kütüb-i Tis’a)
            </label>
            <select
              id="lookup-book"
              value={selectedBook}
              onChange={(e) => setSelectedBook(e.target.value as BookId)}
              className="w-full rounded-md border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-[#14532D] focus:outline-none focus:ring-1 focus:ring-[#14532D] dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-100"
            >
              {KUTUBI_TISA_BOOKS.map((book) => (
                <option key={book.id} value={book.id}>
                  {book.order}. {book.title} ({book.traditionalCount})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="lookup-number"
              className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-stone-300"
            >
              Hadis Numarası
            </label>
            <input
              id="lookup-number"
              type="number"
              min={1}
              inputMode="numeric"
              autoFocus
              value={numberInput}
              onChange={(e) => setNumberInput(e.target.value)}
              placeholder="Örn: 1, 50, 1924, 2588…"
              className="w-full rounded-md border border-stone-300 bg-white px-3.5 py-2.5 text-sm tabular-nums text-stone-900 placeholder:text-stone-400 focus:border-[#14532D] focus:outline-none focus:ring-1 focus:ring-[#14532D] dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-100 dark:placeholder:text-stone-500"
            />
            {errorMsg ? (
              <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">{errorMsg}</p>
            ) : null}
          </div>

          <button
            type="submit"
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#14532D] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#166534] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:bg-emerald-800 dark:hover:bg-emerald-700"
          >
            <span>Hadise Git</span>
            <ArrowRight className="h-4 w-4" />
          </button>

          <div className="border-t border-stone-200 pt-4 dark:border-stone-800">
            <p className="mb-2.5 text-xs font-medium text-stone-500 dark:text-stone-400">
              Örnek Klasik Referanslar
            </p>
            <div className="space-y-1.5">
              {SAMPLE_REFERENCES.map((ref) => (
                <button
                  key={`${ref.bookId}:${ref.num}`}
                  type="button"
                  onClick={() => {
                    void resolveAndLookup(ref.bookId, ref.num);
                  }}
                  className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs text-stone-700 transition-colors hover:bg-stone-200/60 hover:text-stone-950 dark:text-stone-300 dark:hover:bg-stone-800 dark:hover:text-white"
                >
                  <span>{ref.label}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-stone-400" />
                </button>
              ))}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
