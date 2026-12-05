import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  ExternalLink,
  Loader2,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import type {
  BookId,
  HadithSharhResponse,
  SharhPageContent,
} from '../types/hadith.ts';

interface HadithSharhSectionProps {
  bookId: BookId;
  hadithNumber: number;
  fontScale: 'normal' | 'large' | 'xlarge';
  sectionRef?: React.RefObject<HTMLElement | null>;
}

function isSafeShamelaUrl(url?: string): url is string {
  return typeof url === 'string' && /^https:\/\/shamela\.ws\/book\/\d+(?:\/\d+)?$/.test(url);
}

export const HadithSharhSection: React.FC<HadithSharhSectionProps> = ({
  bookId,
  hadithNumber,
  fontScale,
  sectionRef,
}) => {
  const [selectedSharhBookId, setSelectedSharhBookId] = useState<number | undefined>(undefined);
  const [data, setData] = useState<HadithSharhResponse | null>(null);
  const [activePage, setActivePage] = useState<SharhPageContent | null>(null);
  const [loading, setLoading] = useState(true);
  const [pageLoading, setPageLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  // Reset selected sharh when switching to a different hadith book
  useEffect(() => {
    setSelectedSharhBookId(undefined);
    setExpanded(false);
  }, [bookId]);

  // Reset expansion state when moving between hadiths
  useEffect(() => {
    setExpanded(false);
  }, [hadithNumber]);

  const loadSharh = useCallback(
    async (sharhId?: number, forceLive = false, signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (sharhId !== undefined) params.set('sharhBookId', String(sharhId));
        if (forceLive) params.set('refresh', 'shamela');
        const qs = params.toString();
        const res = await fetch(
          `/api/hadith/${encodeURIComponent(bookId)}/${encodeURIComponent(String(hadithNumber))}/sharh${qs ? `?${qs}` : ''}`,
          { signal },
        );
        if (!res.ok) {
          const payload = await res.json().catch(() => ({}));
          throw new Error(payload.error || 'Shamela.ws üzerinden şerh getirilemedi.');
        }
        const json = (await res.json()) as HadithSharhResponse;
        setData(json);
        setActivePage(json.page ?? null);
        setLoading(false);
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof Error ? err.message : 'Şerh yüklenirken bir hata oluştu.');
        setLoading(false);
      }
    },
    [bookId, hadithNumber],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadSharh(selectedSharhBookId, false, controller.signal);
    return () => controller.abort();
  }, [loadSharh, selectedSharhBookId]);

  const loadSpecificPage = async (shamelaBookId: number, pageId: number, live = false) => {
    if (pageId < 1) return;
    setPageLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/sharh/${encodeURIComponent(String(shamelaBookId))}/page/${encodeURIComponent(String(pageId))}${live ? '?live=1' : ''}`,
      );
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload.error || 'İstenen şerh sayfası yüklenemedi.');
      }
      const json = (await res.json()) as { page: SharhPageContent };
      setActivePage(json.page);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Şerh sayfası alınırken hata oluştu.');
    } finally {
      setPageLoading(false);
    }
  };

  const sharhArTextClass =
    fontScale === 'xlarge'
      ? 'text-[23px] leading-[2.2]'
      : fontScale === 'large'
        ? 'text-[20.5px] leading-[2.15]'
        : 'text-[18.5px] leading-[2.05]';

  const primarySharhs = useMemo(
    () => (data?.availableSharhs ?? []).filter((s) => !s.isCrossBook),
    [data?.availableSharhs],
  );
  const crossSharhs = useMemo(
    () => (data?.availableSharhs ?? []).filter((s) => s.isCrossBook),
    [data?.availableSharhs],
  );

  const matchedPageId = data?.page?.pageId ?? null;
  const isOnOriginalMatch =
    activePage !== null && matchedPageId !== null && activePage.pageId === matchedPageId;

  const totalChars = useMemo(
    () => (activePage?.paragraphs ?? []).reduce((sum, p) => sum + p.length, 0),
    [activePage],
  );
  const isLongPage = totalChars > 1100 || (activePage?.paragraphs.length ?? 0) > 6;

  const visibleParagraphs = useMemo(() => {
    if (!activePage) return [];
    if (expanded || !isLongPage) return activePage.paragraphs;
    // Show first ~5 paragraphs or ~1000 chars comfortably
    const out: string[] = [];
    let chars = 0;
    for (const para of activePage.paragraphs) {
      out.push(para);
      chars += para.length;
      if (out.length >= 5 || chars >= 1000) break;
    }
    return out;
  }, [activePage, expanded, isLongPage]);

  const handleCopySharh = async () => {
    if (!activePage || !data?.activeSharh) return;
    const header = `${data.activeSharh.authorTr}, ${data.activeSharh.titleTr}, C. ${activePage.vol}, s. ${activePage.printedPage} (${activePage.shamelaUrl})`;
    const body = activePage.paragraphs.join('\n\n');
    const foot = activePage.footnote ? `\n\n[Hâmiş]\n${activePage.footnote}` : '';
    try {
      await navigator.clipboard.writeText(`${header}\n\n${body}${foot}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const confidenceLabel =
    data?.confidence === 'high'
      ? 'Yüksek Eşleşme'
      : data?.confidence === 'medium'
        ? 'Doğrudan Şerh Kaydı'
        : data?.confidence === 'broad'
          ? 'İlgili Bölüm Eşleşmesi'
          : null;

  return (
    <section
      ref={sectionRef}
      aria-label="Klasik Hadis Şerhi (Shamela.ws)"
      className="border border-stone-200/90 bg-white dark:border-stone-800 dark:bg-[#1C1B18]"
    >
      {/* Header bar */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200/80 px-5 py-4 dark:border-stone-800">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 shrink-0 text-[#854D0E] dark:text-amber-400" aria-hidden="true" />
            <h3 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
              Klasik Hadis Şerhi
            </h3>
            <span className="text-stone-300 dark:text-stone-600" aria-hidden="true">·</span>
            <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
              Shamela.ws
            </span>
          </div>

          {data?.activeSharh ? (
            <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
              <span className="font-medium text-stone-800 dark:text-stone-200">
                {data.activeSharh.titleTr}
              </span>
              <span className="mx-1.5 text-stone-300 dark:text-stone-600">·</span>
              <span>
                {data.activeSharh.authorTr} ({data.activeSharh.authorDeath})
              </span>
              {data.activeSharh.editionNote ? (
                <>
                  <span className="mx-1.5 text-stone-300 dark:text-stone-600">·</span>
                  <span>{data.activeSharh.editionNote}</span>
                </>
              ) : null}
            </p>
          ) : (
            <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
              Mektebetü’ş-Şâmile (shamela.ws) klasik şerh külliyatından bu rivayetin şerhi taranıyor.
            </p>
          )}
        </div>

        {/* Live refresh & Shamela link actions */}
        {activePage && data?.activeSharh ? (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={loading || pageLoading}
              onClick={() =>
                loadSpecificPage(activePage.shamelaBookId, activePage.pageId, true)
              }
              title="Sayfayı doğrudan shamela.ws HTML kaynağından canlı yenile"
              className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-medium text-stone-700 whitespace-nowrap shrink-0 transition-colors hover:border-[#14532D]/40 hover:text-[#14532D] disabled:opacity-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300 dark:hover:border-emerald-500/40 dark:hover:text-emerald-400"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${pageLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Canlı Yenile</span>
            </button>

            <button
              type="button"
              onClick={handleCopySharh}
              className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-medium text-stone-700 whitespace-nowrap shrink-0 transition-colors hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{copied ? 'Kopyalandı' : 'Kopyala'}</span>
            </button>

            {isSafeShamelaUrl(activePage.shamelaUrl) ? (
              <a
                href={activePage.shamelaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-md border border-[#14532D]/35 bg-[#14532D]/5 px-2.5 py-1.5 text-xs font-medium text-[#14532D] whitespace-nowrap shrink-0 transition-colors hover:bg-[#14532D] hover:text-white dark:border-emerald-700/60 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-800 dark:hover:text-white"
              >
                <span>Shamela.ws’de Aç</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Commentary selector bar */}
      {data && data.availableSharhs.length > 1 ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-stone-100 bg-[#FAF8F4]/70 px-5 py-2.5 dark:border-stone-800/80 dark:bg-[#171614]/60">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-medium text-stone-500 dark:text-stone-400">
              Şerh Kaynağı:
            </span>
            {primarySharhs.map((s) => {
              const isActive = data.activeSharh.shamelaBookId === s.shamelaBookId;
              return (
                <button
                  key={s.shamelaBookId}
                  type="button"
                  onClick={() => setSelectedSharhBookId(s.shamelaBookId)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    isActive
                      ? 'border-[#14532D] bg-[#14532D] text-white dark:border-emerald-700 dark:bg-emerald-800'
                      : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300 hover:text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300 dark:hover:text-stone-100'
                  }`}
                >
                  {s.titleTr.split('(')[0].split(' bi-')[0].split(' Şerhu')[0].split(' alâ')[0].trim()}
                </button>
              );
            })}
          </div>

          {crossSharhs.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 border-stone-200 sm:border-l sm:pl-3 dark:border-stone-700">
              <span className="mr-0.5 text-[11px] text-stone-400 dark:text-stone-500">
                Çapraz Şerh:
              </span>
              {crossSharhs.map((s) => {
                const isActive = data.activeSharh.shamelaBookId === s.shamelaBookId;
                return (
                  <button
                    key={s.shamelaBookId}
                    type="button"
                    onClick={() => setSelectedSharhBookId(s.shamelaBookId)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      isActive
                        ? 'border-[#854D0E] bg-[#854D0E] text-white dark:border-amber-700 dark:bg-amber-800'
                        : 'border-stone-200 bg-white text-stone-600 hover:border-stone-300 hover:text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                    }`}
                  >
                    {s.titleTr.split('(')[0].split(' bi-')[0].split(' Şerhu')[0].trim()}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Body content */}
      <div className="px-5 py-5">
        {loading ? (
          <div className="flex items-center justify-center gap-2.5 py-8 text-xs text-stone-500 dark:text-stone-400">
            <Loader2 className="h-4 w-4 animate-spin text-[#14532D] dark:text-emerald-400" />
            <span>Shamela.ws klasik şerh arşivinde eşleşen bölüm aranıyor…</span>
          </div>
        ) : error ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border border-amber-200/80 bg-amber-50/50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-300">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => loadSharh(selectedSharhBookId, false)}
              className="rounded border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-50 dark:border-amber-800 dark:bg-stone-900 dark:text-amber-300"
            >
              Tekrar Dene
            </button>
          </div>
        ) : !data?.matched || !activePage ? (
          <div className="space-y-3 py-3 text-xs text-stone-600 dark:text-stone-400">
            <p>
              {data?.message ||
                'Seçili şerh eserinde bu rivayete doğrudan karşılık gelen sayfa bulunamadı.'}
            </p>
            {data?.activeSharh && isSafeShamelaUrl(data.activeSharh.shamelaBookUrl) ? (
              <a
                href={data.activeSharh.shamelaBookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-[#14532D] underline underline-offset-4 hover:text-[#166534] dark:text-emerald-400"
              >
                <span>{data.activeSharh.titleTr} eserini Shamela.ws’de incele</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            ) : null}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Quiet unboxed archival location metadata */}
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-b border-stone-100 pb-3 text-xs text-stone-500 dark:border-stone-800 dark:text-stone-400">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
                <span className="font-medium text-stone-800 dark:text-stone-200">
                  Cilt {activePage.vol} · Sayfa {activePage.printedPage}
                </span>
                <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">·</span>
                <span>Shamela Sayfa #{activePage.pageId}</span>
                {confidenceLabel && isOnOriginalMatch ? (
                  <>
                    <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">·</span>
                    <span className="text-[#14532D] dark:text-emerald-400">{confidenceLabel}</span>
                  </>
                ) : null}
                {activePage.source === 'shamela-live' ? (
                  <>
                    <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">·</span>
                    <span className="text-[#854D0E] dark:text-amber-400">Shamela.ws Canlı Nüsha</span>
                  </>
                ) : null}
              </div>

              {data.activeSharh.titleAr ? (
                <span
                  lang="ar"
                  dir="rtl"
                  className="font-arabic text-sm text-stone-600 dark:text-stone-300"
                >
                  {data.activeSharh.titleAr}
                </span>
              ) : null}
            </div>

            {/* Chapter / Bâb headings from Shamela TOC if present */}
            {activePage.headings.length > 0 ? (
              <div
                lang="ar"
                dir="rtl"
                className="font-arabic border-b border-stone-100 pb-3 text-right text-sm leading-relaxed text-[#854D0E] dark:border-stone-800 dark:text-amber-400"
              >
                {activePage.headings.join(' — ')}
              </div>
            ) : null}

            {/* Classical Arabic commentary paragraphs */}
            <div className="relative">
              {pageLoading ? (
                <div className="flex items-center justify-center gap-2 py-8 text-xs text-stone-500 dark:text-stone-400">
                  <Loader2 className="h-4 w-4 animate-spin text-[#14532D] dark:text-emerald-400" />
                  <span>Shamela.ws sayfası getiriliyor…</span>
                </div>
              ) : (
                <div
                  lang="ar"
                  dir="rtl"
                  className={`font-arabic space-y-3.5 text-right text-stone-900 dark:text-stone-100 ${sharhArTextClass}`}
                >
                  {visibleParagraphs.map((para, idx) => (
                    <p key={`${activePage.pageId}-p-${idx}`}>{para}</p>
                  ))}
                </div>
              )}

              {isLongPage && !pageLoading ? (
                <div className="mt-4 flex justify-center border-t border-stone-100 pt-3 dark:border-stone-800">
                  <button
                    type="button"
                    onClick={() => setExpanded((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-700 whitespace-nowrap transition-colors hover:border-[#14532D]/40 hover:text-[#14532D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300 dark:hover:text-emerald-400"
                  >
                    {expanded ? (
                      <>
                        <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Şerh Metnini Daralt</span>
                      </>
                    ) : (
                      <>
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          Sayfanın Tamamını Göster ({activePage.paragraphs.length} paragraf)
                        </span>
                      </>
                    )}
                  </button>
                </div>
              ) : null}
            </div>

            {/* Editorial footnote (Hâmiş) */}
            {activePage.footnote && !pageLoading ? (
              <div className="border-t border-stone-200/70 pt-3.5 dark:border-stone-800">
                <p className="mb-1.5 text-[11px] font-medium text-stone-500 dark:text-stone-400">
                  Şerh Hâmişi ve Tahkîk Notları
                </p>
                <p
                  lang="ar"
                  dir="rtl"
                  className="font-arabic whitespace-pre-line text-right text-sm leading-relaxed text-stone-600 dark:text-stone-300"
                >
                  {activePage.footnote}
                </p>
              </div>
            ) : null}

            {/* Multi-page continuation navigation inside the Shamela sharh book */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3.5 dark:border-stone-800">
              <button
                type="button"
                disabled={pageLoading || activePage.pageId <= 1}
                onClick={() =>
                  loadSpecificPage(activePage.shamelaBookId, activePage.pageId - 1, false)
                }
                className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-medium text-stone-700 whitespace-nowrap transition-colors hover:bg-stone-100 disabled:pointer-events-none disabled:opacity-40 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Önceki Şerh Sayfası</span>
              </button>

              {!isOnOriginalMatch && matchedPageId !== null ? (
                <button
                  type="button"
                  disabled={pageLoading}
                  onClick={() => {
                    if (data.page) {
                      setActivePage(data.page);
                    } else {
                      loadSpecificPage(activePage.shamelaBookId, matchedPageId, false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#14532D] hover:underline dark:text-emerald-400"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Eşleşen Sayfaya Dön (#{matchedPageId})</span>
                </button>
              ) : (
                <span className="text-[11px] text-stone-400 dark:text-stone-500">
                  Şerhin devamı için ileri/geri sayfa geçebilirsiniz
                </span>
              )}

              <button
                type="button"
                disabled={pageLoading}
                onClick={() =>
                  loadSpecificPage(activePage.shamelaBookId, activePage.pageId + 1, false)
                }
                className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-medium text-stone-700 whitespace-nowrap transition-colors hover:bg-stone-100 disabled:pointer-events-none disabled:opacity-40 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800"
              >
                <span>Sonraki Şerh Sayfası</span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* Alternative matched locations in the same commentary (for repeated hadiths) */}
            {data.otherLocations.length > 1 ? (
              <div className="border-t border-stone-100 pt-3.5 dark:border-stone-800">
                <p className="mb-2 text-[11px] font-medium text-stone-500 dark:text-stone-400">
                  Bu eserdeki diğer eşleşen şerh yerleri:
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {data.otherLocations.map((loc) => {
                    const isCurrent = activePage.pageId === loc.pageId;
                    return (
                      <button
                        key={loc.pageId}
                        type="button"
                        disabled={pageLoading}
                        onClick={() =>
                          loadSpecificPage(activePage.shamelaBookId, loc.pageId, false)
                        }
                        title={
                          loc.headings.length > 0
                            ? loc.headings.join(' / ')
                            : loc.snippet || undefined
                        }
                        className={`rounded border px-2 py-1 text-[11px] font-medium tabular-nums whitespace-nowrap transition-colors ${
                          isCurrent
                            ? 'border-[#854D0E]/60 bg-amber-50/90 text-[#854D0E] dark:border-amber-600/60 dark:bg-amber-950/40 dark:text-amber-300'
                            : 'border-stone-200 bg-white text-stone-600 hover:border-stone-300 hover:text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                        }`}
                      >
                        C. {loc.vol}, s. {loc.printedPage}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
};
