import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  Share2,
  X,
} from 'lucide-react';
import type { HadithRecord } from '../types/hadith.ts';
import { formatAcademicCitation, formatShareBlock } from '../utils/formatters.ts';
import {
  buildHadithImageFilename,
  canvasToPngBlob,
  renderHadithShareCanvas,
  type ShareCardAspect,
  type ShareCardTheme,
} from '../utils/hadithImageExporter.ts';

interface HadithShareModalProps {
  hadith: HadithRecord;
  onClose: () => void;
}

type ShareTab = 'image' | 'text';
type CopyState = 'tr' | 'full' | 'citation' | 'image' | null;

export const HadithShareModal: React.FC<HadithShareModalProps> = ({ hadith, onClose }) => {
  const [fullHadith, setFullHadith] = useState<HadithRecord>(hadith);
  const [fetchingArabic, setFetchingArabic] = useState(!hadith.textAr);

  const [activeTab, setActiveTab] = useState<ShareTab>('image');
  const [theme, setTheme] = useState<ShareCardTheme>('parchment');
  const [aspect, setAspect] = useState<ShareCardAspect>('square');
  const [includeArabic, setIncludeArabic] = useState(true);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [pngBlob, setPngBlob] = useState<Blob | null>(null);
  const [rendering, setRendering] = useState(true);
  const [renderError, setRenderError] = useState<string | null>(null);

  const [copiedState, setCopiedState] = useState<CopyState>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  // Close on Escape key
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  // Fetch vocalized Arabic text if the card did not already have it loaded
  useEffect(() => {
    setFullHadith(hadith);
    if (hadith.textAr) {
      setFetchingArabic(false);
      return;
    }

    let cancelled = false;
    setFetchingArabic(true);

    fetch(`/api/hadith/${encodeURIComponent(hadith.bookId)}/${encodeURIComponent(String(hadith.hadithNumber))}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data?.hadith) {
          setFullHadith(data.hadith as HadithRecord);
        }
        setFetchingArabic(false);
      })
      .catch(() => {
        if (!cancelled) setFetchingArabic(false);
      });

    return () => {
      cancelled = true;
    };
  }, [hadith]);

  // Render live PNG preview whenever options or hadith data update
  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    setRendering(true);
    setRenderError(null);

    renderHadithShareCanvas(fullHadith, {
      theme,
      aspect,
      includeArabic: includeArabic && Boolean(fullHadith.textAr),
    })
      .then((canvas) => canvasToPngBlob(canvas))
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setPngBlob(blob);
        setPreviewUrl(objectUrl);
        setRendering(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setRenderError(err instanceof Error ? err.message : 'Görsel oluşturulamadı.');
        setRendering(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [fullHadith, theme, aspect, includeArabic]);

  const citation = useMemo(() => formatAcademicCitation(fullHadith), [fullHadith]);
  const turkishWithRef = useMemo(
    () => `“${fullHadith.textTr}”\n\nKaynak: ${citation}`,
    [fullHadith.textTr, citation],
  );
  const fullShareText = useMemo(() => formatShareBlock(fullHadith), [fullHadith]);

  const supportsWebShareText =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const supportsWebShareFiles = useMemo(() => {
    if (
      typeof navigator === 'undefined' ||
      typeof navigator.share !== 'function' ||
      typeof navigator.canShare !== 'function' ||
      !pngBlob
    ) {
      return false;
    }
    try {
      const testFile = new File([pngBlob], buildHadithImageFilename(fullHadith), {
        type: 'image/png',
      });
      return navigator.canShare({ files: [testFile] });
    } catch {
      return false;
    }
  }, [pngBlob, fullHadith]);

  const flashCopied = (mode: CopyState, note?: string) => {
    setCopiedState(mode);
    setStatusNote(note ?? null);
    setTimeout(() => {
      setCopiedState(null);
      setStatusNote(null);
    }, 2200);
  };

  const handleCopyText = async (mode: 'tr' | 'full' | 'citation') => {
    const payload =
      mode === 'citation' ? citation : mode === 'full' ? fullShareText : turkishWithRef;
    try {
      await navigator.clipboard.writeText(payload);
      flashCopied(mode, 'Panoya kopyalandı.');
    } catch {
      setStatusNote('Tarayıcı pano erişimine izin vermedi; metni manuel seçip kopyalayabilirsiniz.');
    }
  };

  const handleDownloadImage = () => {
    if (!pngBlob) return;
    const url = URL.createObjectURL(pngBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = buildHadithImageFilename(fullHadith);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusNote('Görsel PNG olarak indirildi.');
    setTimeout(() => setStatusNote(null), 2200);
  };

  const handleCopyImage = async () => {
    if (!pngBlob) return;
    try {
      if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
        throw new Error('unsupported');
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
      flashCopied('image', 'Görsel panoya kopyalandı; doğrudan yapıştırabilirsiniz.');
    } catch {
      setStatusNote(
        'Bu tarayıcı penceresinde görseli doğrudan panoya kopyalama desteklenmiyor. "PNG İndir" ile kaydedebilirsiniz.',
      );
    }
  };

  const handleNativeShareImage = async () => {
    if (!pngBlob || !supportsWebShareFiles) return;
    try {
      const file = new File([pngBlob], buildHadithImageFilename(fullHadith), {
        type: 'image/png',
      });
      await navigator.share({
        title: `${fullHadith.bookTitle} · Hadis No: ${fullHadith.hadithNumber}`,
        text: citation,
        files: [file],
      });
    } catch {
      // User dismissed share sheet
    }
  };

  const handleNativeShareText = async () => {
    if (!supportsWebShareText) return;
    try {
      await navigator.share({
        title: `${fullHadith.bookTitle} · Hadis No: ${fullHadith.hadithNumber}`,
        text: includeArabic && fullHadith.textAr ? fullShareText : turkishWithRef,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Hadis paylaşım penceresi"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-stone-950/65 p-4 backdrop-blur-[2px] sm:p-6"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden border border-stone-200 bg-[#FAF8F4] shadow-2xl dark:border-stone-800 dark:bg-[#171614]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-stone-200 bg-white px-6 py-4 dark:border-stone-800 dark:bg-[#1C1B18]">
          <div className="min-w-0">
            <p className="text-xs text-stone-500 dark:text-stone-400">
              <span>{fullHadith.bookTitle}</span>
              <span className="mx-2 text-stone-300 dark:text-stone-600">/</span>
              <span className="tabular-nums font-medium text-stone-800 dark:text-stone-200">
                Hadis No: {fullHadith.hadithNumber}
              </span>
            </p>
            <h2 className="font-display mt-0.5 text-2xl font-semibold text-stone-900 dark:text-stone-100">
              Hadisi Paylaş
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Paylaşım penceresini kapat"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Switcher Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200/80 bg-white/60 px-6 py-3 dark:border-stone-800 dark:bg-[#1A1916]">
          <div
            role="tablist"
            aria-label="Paylaşım biçimi"
            className="inline-flex items-center rounded-md border border-stone-200 bg-stone-100/80 p-0.5 dark:border-stone-700 dark:bg-stone-900"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'image'}
              onClick={() => setActiveTab('image')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                activeTab === 'image'
                  ? 'bg-white text-stone-900 shadow-xs dark:bg-stone-700 dark:text-stone-100'
                  : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Görsel Kart (PNG)</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'text'}
              onClick={() => setActiveTab('text')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                activeTab === 'text'
                  ? 'bg-white text-stone-900 shadow-xs dark:bg-stone-700 dark:text-stone-100'
                  : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
              }`}
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Metin ve Referans</span>
            </button>
          </div>

          <span className="text-xs text-stone-500 dark:text-stone-400">
            Atıf: <strong className="font-medium text-stone-800 dark:text-stone-200">{citation}</strong>
          </span>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto px-6 py-6">
          {activeTab === 'image' ? (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
              {/* Left: Live High-Res PNG Preview */}
              <div className="flex flex-col items-center justify-center border border-stone-200/90 bg-stone-100/70 p-4 md:col-span-7 dark:border-stone-800 dark:bg-[#12110F]">
                {renderError ? (
                  <p className="py-12 text-center text-xs text-red-700 dark:text-red-400">
                    {renderError}
                  </p>
                ) : rendering && !previewUrl ? (
                  <div className="flex items-center gap-2 py-20 text-xs text-stone-500 dark:text-stone-400">
                    <Loader2 className="h-4 w-4 animate-spin text-[#14532D] dark:text-emerald-400" />
                    <span>Paylaşım görseli hazırlanıyor…</span>
                  </div>
                ) : previewUrl ? (
                  <div className="relative w-full">
                    <img
                      src={previewUrl}
                      alt={`${fullHadith.bookTitle} Hadis ${fullHadith.hadithNumber} paylaşım kartı önizlemesi`}
                      className={`mx-auto max-h-[390px] w-auto border border-stone-300/60 object-contain shadow-sm transition-opacity dark:border-stone-700 ${
                        rendering ? 'opacity-60' : 'opacity-100'
                      }`}
                    />
                  </div>
                ) : null}
              </div>

              {/* Right: Card Styling & Export Controls */}
              <div className="flex flex-col justify-between gap-5 md:col-span-5">
                <div className="space-y-5">
                  {/* Theme selector */}
                  <div>
                    <p className="mb-2 text-xs font-medium text-stone-600 dark:text-stone-400">
                      Kart Teması
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          ['parchment', 'Parşömen'],
                          ['emerald', 'Zümrüt'],
                          ['obsidian', 'Gece'],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setTheme(key)}
                          className={`rounded-md border px-2.5 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                            theme === key
                              ? 'border-[#14532D] bg-[#14532D] text-white dark:border-emerald-700 dark:bg-emerald-800'
                              : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300 dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-300'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Aspect ratio selector */}
                  <div>
                    <p className="mb-2 text-xs font-medium text-stone-600 dark:text-stone-400">
                      Görsel Boyutu
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          ['square', 'Kare 1:1'],
                          ['portrait', 'Dikey 4:5'],
                          ['landscape', 'Yatay 16:9'],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setAspect(key)}
                          className={`rounded-md border px-2 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                            aspect === key
                              ? 'border-[#854D0E] bg-amber-50/90 text-[#854D0E] dark:border-amber-600/60 dark:bg-amber-950/40 dark:text-amber-300'
                              : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300 dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-300'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Arabic toggle */}
                  <div className="border-t border-stone-200/80 pt-4 dark:border-stone-800">
                    <label className="flex cursor-pointer items-center justify-between gap-3">
                      <div>
                        <span className="block text-xs font-medium text-stone-800 dark:text-stone-200">
                          Arapça Metni Dahil Et
                        </span>
                        <span className="block text-[11px] text-stone-500 dark:text-stone-400">
                          {fetchingArabic
                            ? 'Harekeli Arapça metin getiriliyor…'
                            : fullHadith.textAr
                              ? 'Harekeli Arapça aslı ve Türkçe tercüme birlikte'
                              : 'Bu rivayette Arapça metin bulunmuyor'}
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        checked={includeArabic && Boolean(fullHadith.textAr)}
                        disabled={fetchingArabic || !fullHadith.textAr}
                        onChange={(e) => setIncludeArabic(e.target.checked)}
                        className="h-4 w-4 cursor-pointer accent-[#14532D] disabled:opacity-40 dark:accent-emerald-500"
                      />
                    </label>
                  </div>
                </div>

                {/* Export Buttons */}
                <div className="space-y-2.5 border-t border-stone-200/80 pt-4 dark:border-stone-800">
                  <button
                    type="button"
                    disabled={!pngBlob || rendering}
                    onClick={handleDownloadImage}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-[#14532D] px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[#166534] disabled:opacity-50 dark:bg-emerald-800 dark:hover:bg-emerald-700"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>PNG Görseli İndir</span>
                  </button>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      disabled={!pngBlob || rendering}
                      onClick={handleCopyImage}
                      className="inline-flex items-center justify-center gap-1.5 rounded-md border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-stone-700 whitespace-nowrap transition-colors hover:bg-stone-50 disabled:opacity-50 dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-200 dark:hover:bg-stone-800"
                    >
                      {copiedState === 'image' ? (
                        <Check className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedState === 'image' ? 'Kopyalandı' : 'Görseli Kopyala'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyText('tr')}
                      className="inline-flex items-center justify-center gap-1.5 rounded-md border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-stone-700 whitespace-nowrap transition-colors hover:bg-stone-50 dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-200 dark:hover:bg-stone-800"
                    >
                      {copiedState === 'tr' ? (
                        <Check className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
                      ) : (
                        <FileText className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedState === 'tr' ? 'Kopyalandı' : 'Metni Kopyala'}</span>
                    </button>
                  </div>

                  {supportsWebShareFiles ? (
                    <button
                      type="button"
                      disabled={!pngBlob || rendering}
                      onClick={handleNativeShareImage}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-[#14532D]/35 bg-[#14532D]/5 px-4 py-2 text-xs font-medium text-[#14532D] transition-colors hover:bg-[#14532D] hover:text-white dark:border-emerald-700/60 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-800 dark:hover:text-white"
                    >
                      <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Cihaz Paylaşım Menüsünde Aç</span>
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          ) : (
            /* Text & Academic Reference Copy Tab */
            <div className="space-y-5">
              <div className="border border-stone-200/90 bg-white p-5 dark:border-stone-800 dark:bg-[#1C1B18]">
                {fullHadith.textAr ? (
                  <p
                    lang="ar"
                    dir="rtl"
                    className="font-arabic mb-4 border-b border-stone-100 pb-4 text-right text-xl leading-[2.05] text-stone-900 dark:border-stone-800 dark:text-stone-100"
                  >
                    {fullHadith.textAr}
                  </p>
                ) : fetchingArabic ? (
                  <div className="mb-4 flex items-center gap-2 border-b border-stone-100 pb-3 text-xs text-stone-500 dark:border-stone-800 dark:text-stone-400">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#14532D] dark:text-emerald-400" />
                    <span>Arapça metin yükleniyor…</span>
                  </div>
                ) : null}

                <p className="text-[15px] leading-[1.8] text-stone-800 dark:text-stone-200">
                  “{fullHadith.textTr}”
                </p>

                <p className="mt-4 border-t border-stone-100 pt-3 text-xs font-medium text-[#14532D] dark:border-stone-800 dark:text-emerald-400">
                  Kaynak: {citation}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleCopyText('tr')}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#14532D] px-4 py-2 text-xs font-medium text-white whitespace-nowrap transition-colors hover:bg-[#166534] dark:bg-emerald-800 dark:hover:bg-emerald-700"
                >
                  {copiedState === 'tr' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {copiedState === 'tr' ? 'Kopyalandı' : 'Türkçe Metin + Referansı Kopyala'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={!fullHadith.textAr}
                  onClick={() => handleCopyText('full')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 whitespace-nowrap transition-colors hover:bg-stone-50 disabled:opacity-45 dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-200 dark:hover:bg-stone-800"
                >
                  {copiedState === 'full' ? (
                    <Check className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {copiedState === 'full' ? 'Kopyalandı' : 'Arapça + Türkçe + Referans'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCopyText('citation')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 whitespace-nowrap transition-colors hover:bg-stone-50 dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-200 dark:hover:bg-stone-800"
                >
                  {copiedState === 'citation' ? (
                    <Check className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {copiedState === 'citation' ? 'Atıf Kopyalandı' : 'Yalnızca Referans'}
                  </span>
                </button>

                {supportsWebShareText ? (
                  <button
                    type="button"
                    onClick={handleNativeShareText}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#14532D]/35 bg-[#14532D]/5 px-3.5 py-2 text-xs font-medium text-[#14532D] whitespace-nowrap transition-colors hover:bg-[#14532D] hover:text-white dark:border-emerald-700/60 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-800 dark:hover:text-white"
                  >
                    <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Paylaş</span>
                  </button>
                ) : null}
              </div>
            </div>
          )}

          {statusNote ? (
            <p
              role="status"
              className="mt-4 border-t border-stone-200/70 pt-3 text-xs font-medium text-[#14532D] dark:border-stone-800 dark:text-emerald-400"
            >
              {statusNote}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
};
