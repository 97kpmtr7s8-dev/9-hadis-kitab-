import React, { useState } from 'react';
import { BookOpen, Download, Search, Share2, Trash2 } from 'lucide-react';
import type { HadithRecord, SavedHadithEntry } from '../types/hadith.ts';
import { formatAcademicCitation } from '../utils/formatters.ts';
import { GlossaryAnnotatedText } from './GlossaryAnnotatedText.tsx';

interface BookmarksViewProps {
  entries: SavedHadithEntry[];
  onOpenDetail: (hadith: HadithRecord) => void;
  onRemoveBookmark: (hadithId: string) => void;
  onShare?: (hadith: HadithRecord) => void;
  onGoToSearch: () => void;
}

export const BookmarksView: React.FC<BookmarksViewProps> = ({
  entries,
  onOpenDetail,
  onRemoveBookmark,
  onShare,
  onGoToSearch,
}) => {
  const [filterText, setFilterText] = useState('');

  const filtered = entries.filter((entry) => {
    if (!filterText.trim()) return true;
    const q = filterText.toLowerCase();
    return (
      entry.hadith.textTr.toLowerCase().includes(q) ||
      entry.hadith.bookTitle.toLowerCase().includes(q) ||
      entry.note.toLowerCase().includes(q) ||
      String(entry.hadith.hadithNumber).includes(q)
    );
  });

  const handleExportTxt = () => {
    const lines = entries.map((entry, idx) => {
      const citation = formatAcademicCitation(entry.hadith);
      const parts = [
        `${idx + 1}. ${entry.hadith.bookTitle} — Hadis No: ${entry.hadith.hadithNumber}`,
        entry.hadith.textAr ? `Arapça: ${entry.hadith.textAr}` : '',
        `Türkçe: ${entry.hadith.textTr}`,
        `Atıf: ${citation}`,
        entry.note ? `Not: ${entry.note}` : '',
        '----------------------------------------',
      ].filter(Boolean);
      return parts.join('\n');
    });

    const blob = new Blob([lines.join('\n\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'kutubi-tisa-kutuphanem.txt';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-stone-200 pb-6 dark:border-stone-800">
        <div>
          <p className="text-xs font-medium tracking-widest uppercase text-stone-500 dark:text-stone-400">
            Kişisel Çalışma Arşivi
          </p>
          <h1 className="font-display mt-2 text-4xl font-semibold text-stone-900 dark:text-stone-100">
            Kaydedilen Hadisler ve Notlar
          </h1>
          <p className="mt-1.5 text-sm text-stone-600 dark:text-stone-400 tabular-nums">
            Toplam {entries.length} kayıt · Tarayıcınızda yerel olarak saklanır
          </p>
        </div>

        {entries.length > 0 ? (
          <button
            type="button"
            onClick={handleExportTxt}
            className="inline-flex items-center gap-2 rounded-md border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-50 dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-200 dark:hover:bg-stone-800"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Metin Olarak Dışa Aktar (.txt)</span>
          </button>
        ) : null}
      </div>

      {entries.length === 0 ? (
        <div className="border border-stone-200 bg-white px-8 py-16 text-center dark:border-stone-800 dark:bg-[#1B1A17]">
          <BookOpen className="mx-auto h-8 w-8 text-stone-400 dark:text-stone-500" />
          <h2 className="font-display mt-4 text-2xl font-semibold text-stone-900 dark:text-stone-100">
            Kütüphanenizde henüz kayıtlı hadis yok
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-stone-600 dark:text-stone-400">
            Arama sonuçlarında veya okuma penceresinde beğendiğiniz hadisleri kaydedebilir, üzerlerine kişisel çalışma notları ekleyebilirsiniz.
          </p>
          <button
            type="button"
            onClick={onGoToSearch}
            className="mt-6 rounded-lg bg-[#14532D] px-5 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[#166534] dark:bg-emerald-800 dark:hover:bg-emerald-700"
          >
            Hadis Aramaya Başla
          </button>
        </div>
      ) : (
        <>
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Kaydedilenlerde veya notlarda ara…"
              className="w-full rounded-md border border-stone-200 bg-white py-2 pl-9 pr-3 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#14532D] focus:outline-none dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-100"
            />
          </div>

          <div className="space-y-4">
            {filtered.map((entry) => (
              <article
                key={entry.hadith.id}
                className="border border-stone-200/90 bg-white p-6 dark:border-stone-800 dark:bg-[#1B1A17]"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3 dark:border-stone-800">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                    <span className="font-semibold text-[#14532D] dark:text-emerald-400">
                      {entry.hadith.bookTitle}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">Hadis No: {entry.hadith.hadithNumber}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatAcademicCitation(entry.hadith)}</span>
                  </div>

                  <div className="flex items-center gap-3">
                    {onShare ? (
                      <button
                        type="button"
                        onClick={() => onShare(entry.hadith)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-stone-500 transition-colors hover:text-[#14532D] dark:text-stone-400 dark:hover:text-emerald-400"
                      >
                        <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Paylaş</span>
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => onRemoveBookmark(entry.hadith.id)}
                      className="inline-flex items-center gap-1 text-xs text-stone-400 transition-colors hover:text-red-600 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Kaldır</span>
                    </button>
                  </div>
                </div>

                <p className="mt-4 max-w-[72ch] text-[15px] leading-[1.8] text-stone-800 dark:text-stone-200">
                  <GlossaryAnnotatedText text={entry.hadith.textTr} />
                </p>

                {entry.note ? (
                  <div className="mt-4 border-t border-stone-100 bg-[#FAF8F4] px-4 py-3 text-xs leading-relaxed text-stone-700 dark:border-stone-800 dark:bg-[#141311] dark:text-stone-300">
                    <span className="font-semibold text-stone-900 dark:text-stone-100">
                      Çalışma Notu:{' '}
                    </span>
                    {entry.note}
                  </div>
                ) : null}

                <div className="mt-4 flex items-center justify-between">
                  <span className="text-xs text-stone-400 dark:text-stone-500">
                    Kayıt: {new Date(entry.savedAt).toLocaleDateString('tr-TR')}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenDetail(entry.hadith)}
                    className="text-xs font-semibold text-[#14532D] hover:underline underline-offset-4 dark:text-emerald-400"
                  >
                    Arapça Metin ve Notu Düzenle
                  </button>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
};
