import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Brain,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileDown,
  GitBranch,
  Loader2,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Share2,
  Shuffle,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { useMemorization } from '../context/MemorizationContext.tsx';
import { BOOKS_BY_ID } from '../data/booksMeta.ts';
import type {
  BookId,
  HadithIsnadNetworkResponse,
  HadithRecord,
  HadithVariantsResponse,
} from '../types/hadith.ts';
import { formatAcademicCitation, formatShareBlock } from '../utils/formatters.ts';
import { exportHadithToPdf } from '../utils/hadithPdfExporter.ts';
import {
  buildMemorizationTokens,
  formatMemorizationDuration,
  type MemorizationStrategy,
  type MemorizationTarget,
  type MemorizationToken,
} from '../utils/memorization.ts';
import { extractUniqueGlossaryEntries } from '../utils/glossaryMatcher.ts';
import { GlossaryAnnotatedText } from './GlossaryAnnotatedText.tsx';
import {
  closeGlossaryTooltip,
  isGlossaryTooltipOpen,
  openGlossaryTooltip,
} from './GlossaryTooltipPopover.tsx';
import { HadithSharhSection } from './HadithSharhSection.tsx';
import { NarratorMapTab } from './NarratorMapTab.tsx';

interface HadithDetailModalProps {
  bookId: BookId;
  hadithNumber: number;
  initialHadith?: HadithRecord;
  initialFocusSection?: 'isnad' | 'sharh';
  isBookmarked: boolean;
  savedNote: string;
  onToggleBookmark: (hadith: HadithRecord) => void;
  onSaveNote: (hadith: HadithRecord, note: string) => void;
  onNavigate: (bookId: BookId, hadithNumber: number) => void;
  onCompare?: (hadith: HadithRecord) => void;
  onShare?: (hadith: HadithRecord) => void;
  onClose: () => void;
}

export const HadithDetailModal: React.FC<HadithDetailModalProps> = ({
  bookId,
  hadithNumber,
  initialHadith,
  initialFocusSection,
  isBookmarked,
  savedNote,
  onToggleBookmark,
  onSaveNote,
  onNavigate,
  onCompare,
  onShare,
  onClose,
}) => {
  const [hadith, setHadith] = useState<HadithRecord | null>(initialHadith ?? null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [prevNumber, setPrevNumber] = useState<number | null>(null);
  const [nextNumber, setNextNumber] = useState<number | null>(null);
  const [fontScale, setFontScale] = useState<'normal' | 'large' | 'xlarge'>('normal');
  const [copiedMode, setCopiedMode] = useState<'citation' | 'full' | null>(null);
  const [noteDraft, setNoteDraft] = useState(savedNote);
  const [noteSavedToast, setNoteSavedToast] = useState(false);
  const [pdfState, setPdfState] = useState<'idle' | 'exporting' | 'done'>('idle');
  const [pdfError, setPdfError] = useState<string | null>(null);

  // Web Speech API narration state
  const [speechState, setSpeechState] = useState<'idle' | 'speaking' | 'paused'>('idle');
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  const { globalMemorizationMode, completedRecords, recordCompletion } = useMemorization();
  const currentHadithKey = `${bookId}:${hadithNumber}`;
  const completionRecord = completedRecords[currentHadithKey];

  // Progressive Memorization Mode (Ezber Modu) & Completion Timer state
  const [memorizationMode, setMemorizationMode] = useState(globalMemorizationMode);
  const [hidePercent, setHidePercent] = useState(globalMemorizationMode ? 100 : 25);
  const [memStrategy, setMemStrategy] = useState<MemorizationStrategy>('progressive');
  const [memTarget, setMemTarget] = useState<MemorizationTarget>('both');
  const [memSeed, setMemSeed] = useState(1);
  const [revealedWordIds, setRevealedWordIds] = useState<Set<string>>(() => new Set());
  const [peekingAll, setPeekingAll] = useState(false);

  const [memTimerRunning, setMemTimerRunning] = useState(globalMemorizationMode);
  const [memElapsedMs, setMemElapsedMs] = useState(0);
  const memTimerStartRef = useRef<number | null>(null);
  const memAccumulatedRef = useRef(0);
  const [memCompletedBanner, setMemCompletedBanner] = useState<{
    durationMs: number;
    isNewBest: boolean;
  } | null>(null);

  const [activeModalTab, setActiveModalTab] = useState<'metin' | 'ravi-haritasi'>(
    initialFocusSection === 'isnad' ? 'ravi-haritasi' : 'metin',
  );
  const [glossaryEnabled, setGlossaryEnabled] = useState(true);

  const sharhSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (initialFocusSection === 'isnad') {
      setActiveModalTab('ravi-haritasi');
      return;
    }
    if (initialFocusSection === 'sharh') {
      setActiveModalTab('metin');
      const timer = window.setTimeout(() => {
        sharhSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 180);
      return () => window.clearTimeout(timer);
    }
  }, [initialFocusSection, bookId, hadithNumber]);

  const isSpeechSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  const stopSpeech = useCallback(() => {
    if (isSpeechSupported) {
      window.speechSynthesis.cancel();
    }
    activeUtteranceRef.current = null;
    setSpeechState('idle');
    setSpeechError(null);
  }, [isSpeechSupported]);

  useEffect(() => {
    if (!isSpeechSupported) return;
    const loadVoices = () => {
      setVoices(window.speechSynthesis.getVoices());
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
    };
  }, [isSpeechSupported]);

  // Stop narration when navigating to another hadith or closing the modal
  useEffect(() => {
    stopSpeech();
    return () => {
      stopSpeech();
    };
  }, [bookId, hadithNumber, stopSpeech]);

  useEffect(() => {
    setNoteDraft(savedNote);
    setPdfState('idle');
    setPdfError(null);
  }, [savedNote, bookId, hadithNumber]);

  // Reset per-word manual reveals & completion timer when navigating to a different hadith
  useEffect(() => {
    setRevealedWordIds(new Set());
    setPeekingAll(false);
    setMemCompletedBanner(null);
    memAccumulatedRef.current = 0;
    memTimerStartRef.current = memorizationMode ? Date.now() : null;
    setMemElapsedMs(0);
    setMemTimerRunning(memorizationMode);
  }, [bookId, hadithNumber, memorizationMode]);

  // Accurate stopwatch interval while Memorization Mode timer is active
  useEffect(() => {
    if (!memTimerRunning) return;
    memTimerStartRef.current = Date.now();
    const interval = window.setInterval(() => {
      if (memTimerStartRef.current !== null) {
        setMemElapsedMs(memAccumulatedRef.current + (Date.now() - memTimerStartRef.current));
      }
    }, 250);
    return () => {
      if (memTimerStartRef.current !== null) {
        memAccumulatedRef.current += Date.now() - memTimerStartRef.current;
        memTimerStartRef.current = null;
      }
      window.clearInterval(interval);
    };
  }, [memTimerRunning]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    if (initialHadith && initialHadith.bookId === bookId && initialHadith.hadithNumber === hadithNumber) {
      setHadith(initialHadith);
    }

    fetch(`/api/hadith/${bookId}/${hadithNumber}`)
      .then(async (res) => {
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Hadis metni yüklenemedi.');
        }
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        setHadith(data.hadith);
        setPrevNumber(data.prevNumber ?? null);
        setNextNumber(data.nextNumber ?? null);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Hadis yüklenirken bir hata oluştu.');
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [bookId, hadithNumber, initialHadith]);

  useEffect(() => {
    closeGlossaryTooltip();
    return () => {
      closeGlossaryTooltip();
    };
  }, [bookId, hadithNumber]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isGlossaryTooltipOpen()) {
          closeGlossaryTooltip();
          return;
        }
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const glossaryTerms = useMemo(
    () => (hadith?.textTr ? extractUniqueGlossaryEntries(hadith.textTr) : []),
    [hadith?.textTr],
  );

  const bookMeta = BOOKS_BY_ID[bookId];
  const citation = hadith ? formatAcademicCitation(hadith) : '';

  const handleCopy = async (mode: 'citation' | 'full') => {
    if (!hadith) return;
    try {
      const text = mode === 'citation' ? citation : formatShareBlock(hadith);
      await navigator.clipboard.writeText(text);
      setCopiedMode(mode);
      setTimeout(() => setCopiedMode(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleSaveNote = () => {
    if (!hadith) return;
    onSaveNote(hadith, noteDraft.trim());
    setNoteSavedToast(true);
    setTimeout(() => setNoteSavedToast(false), 1800);
  };

  const handleExportPdf = async () => {
    if (!hadith || pdfState === 'exporting') return;
    setPdfState('exporting');
    setPdfError(null);

    try {
      const [isnadRes, variantsRes] = await Promise.allSettled([
        fetch(`/api/hadith/${encodeURIComponent(bookId)}/${hadithNumber}/isnad-network`).then((r) =>
          r.ok ? (r.json() as Promise<HadithIsnadNetworkResponse>) : null,
        ),
        fetch(`/api/hadith/${encodeURIComponent(bookId)}/${hadithNumber}/variants`).then((r) =>
          r.ok ? (r.json() as Promise<HadithVariantsResponse>) : null,
        ),
      ]);

      const isnadNetwork = isnadRes.status === 'fulfilled' ? isnadRes.value : null;
      const variantsData = variantsRes.status === 'fulfilled' ? variantsRes.value : null;

      await exportHadithToPdf({
        hadith,
        userNote: noteDraft,
        isnadNetwork,
        variantsData,
      });

      setPdfState('done');
      window.setTimeout(() => {
        setPdfState((prev) => (prev === 'done' ? 'idle' : prev));
      }, 2400);
    } catch (err) {
      setPdfState('idle');
      setPdfError(
        err instanceof Error
          ? err.message
          : 'PDF dokümanı oluşturulurken bir hata oluştu.',
      );
    }
  };

  const prepareTurkishSpeechText = (raw: string): string => {
    return raw
      .replace(/\(s\.a\.v\.?\)/gi, 'sallallahu aleyhi ve sellem')
      .replace(/\(a\.s\.?\)/gi, 'aleyhisselam')
      .replace(/\(r\.anhâ\)/gi, 'radıyallahu anha')
      .replace(/\(r\.anhümâ\)/gi, 'radıyallahu anhüma')
      .replace(/\(r\.a\.?\)/gi, 'radıyallahu anh')
      .replace(/\s+/g, ' ')
      .trim();
  };

  const handleStartSpeech = () => {
    if (!isSpeechSupported || !hadith?.textTr) return;
    setSpeechError(null);

    if (speechState === 'paused') {
      window.speechSynthesis.resume();
      setSpeechState('speaking');
      return;
    }

    window.speechSynthesis.cancel();
    const spokenText = prepareTurkishSpeechText(hadith.textTr);
    const utterance = new SpeechSynthesisUtterance(spokenText);
    utterance.lang = 'tr-TR';
    utterance.rate = 0.96;

    const availableVoices =
      voices.length > 0 ? voices : window.speechSynthesis.getVoices();
    const turkishVoice =
      availableVoices.find((v) => v.lang.toLowerCase() === 'tr-tr') ??
      availableVoices.find((v) => v.lang.toLowerCase().startsWith('tr'));
    if (turkishVoice) {
      utterance.voice = turkishVoice;
    }

    utterance.onstart = () => {
      setSpeechState('speaking');
    };
    utterance.onpause = () => {
      setSpeechState('paused');
    };
    utterance.onresume = () => {
      setSpeechState('speaking');
    };
    utterance.onend = () => {
      if (activeUtteranceRef.current === utterance) {
        activeUtteranceRef.current = null;
        setSpeechState('idle');
      }
    };
    utterance.onerror = (event) => {
      if (activeUtteranceRef.current === utterance) {
        activeUtteranceRef.current = null;
        setSpeechState('idle');
        if (event.error !== 'canceled' && event.error !== 'interrupted') {
          setSpeechError('Sesli okuma başlatılamadı. Tarayıcı ses ayarlarını kontrol edin.');
        }
      }
    };

    activeUtteranceRef.current = utterance;
    setSpeechState('speaking');
    window.speechSynthesis.speak(utterance);
  };

  const handlePauseSpeech = () => {
    if (!isSpeechSupported || speechState !== 'speaking') return;
    window.speechSynthesis.pause();
    setSpeechState('paused');
  };

  const trTextClass =
    fontScale === 'xlarge'
      ? 'text-lg leading-[1.9]'
      : fontScale === 'large'
        ? 'text-[17px] leading-[1.85]'
        : 'text-[15.5px] leading-[1.8]';

  const arTextClass =
    fontScale === 'xlarge'
      ? 'text-[28px] leading-[2.25]'
      : fontScale === 'large'
        ? 'text-[25px] leading-[2.2]'
        : 'text-[22px] leading-[2.1]';

  const pauseMemTimer = useCallback(() => {
    if (memTimerStartRef.current !== null) {
      memAccumulatedRef.current += Date.now() - memTimerStartRef.current;
      memTimerStartRef.current = null;
      setMemElapsedMs(memAccumulatedRef.current);
    }
    setMemTimerRunning(false);
  }, []);

  const resetMemTimer = useCallback((autoStart: boolean) => {
    memAccumulatedRef.current = 0;
    memTimerStartRef.current = autoStart ? Date.now() : null;
    setMemElapsedMs(0);
    setMemTimerRunning(autoStart);
  }, []);

  const toggleMemorizationMode = () => {
    setMemorizationMode((prev) => {
      const next = !prev;
      if (next) {
        if (hidePercent === 0) {
          setHidePercent(100);
        }
        setMemCompletedBanner(null);
        resetMemTimer(true);
      } else {
        pauseMemTimer();
        setPeekingAll(false);
      }
      return next;
    });
  };

  const handleToggleFullHideText = () => {
    if (hidePercent === 100) {
      setHidePercent(0);
      setRevealedWordIds(new Set());
    } else {
      setHidePercent(100);
      setRevealedWordIds(new Set());
      setMemCompletedBanner(null);
      if (!memTimerRunning) {
        setMemTimerRunning(true);
      }
    }
  };

  const handleCompleteMemorizationRound = () => {
    let finalDuration = memAccumulatedRef.current;
    if (memTimerRunning && memTimerStartRef.current !== null) {
      finalDuration += Date.now() - memTimerStartRef.current;
    }
    if (finalDuration < 1000) {
      finalDuration = 1000;
    }
    pauseMemTimer();
    const { isNewBest } = recordCompletion(currentHadithKey, finalDuration);
    setMemCompletedBanner({ durationMs: finalDuration, isNewBest });
    setHidePercent(0);
    setRevealedWordIds(new Set());
    setPeekingAll(false);
  };

  const handleStartNewMemorizationRound = () => {
    setMemCompletedBanner(null);
    setHidePercent(100);
    setRevealedWordIds(new Set());
    setPeekingAll(false);
    resetMemTimer(true);
  };

  const toggleRevealWord = useCallback((tokenId: string) => {
    setRevealedWordIds((prev) => {
      const next = new Set(prev);
      if (next.has(tokenId)) {
        next.delete(tokenId);
      } else {
        next.add(tokenId);
      }
      return next;
    });
  }, []);

  const handleStepHidePercent = (delta: number) => {
    setHidePercent((prev) => Math.max(0, Math.min(100, prev + delta)));
  };

  const handleResetMemorization = () => {
    setRevealedWordIds(new Set());
    setPeekingAll(false);
  };

  const handleShuffleMemorization = () => {
    setMemSeed((prev) => prev + 1);
    setRevealedWordIds(new Set());
  };

  const shouldHideAr = memorizationMode && (memTarget === 'both' || memTarget === 'ar');
  const shouldHideTr = memorizationMode && (memTarget === 'both' || memTarget === 'tr');

  const arMemData = useMemo(() => {
    if (!shouldHideAr || !hadith?.textAr) return null;
    return buildMemorizationTokens({
      text: hadith.textAr,
      prefix: 'ar',
      hidePercent,
      strategy: memStrategy,
      seed: memSeed,
      revealedIds: revealedWordIds,
      peekingAll,
    });
  }, [shouldHideAr, hadith?.textAr, hidePercent, memStrategy, memSeed, revealedWordIds, peekingAll]);

  const trMemData = useMemo(() => {
    if (!shouldHideTr || !hadith?.textTr) return null;
    return buildMemorizationTokens({
      text: hadith.textTr,
      prefix: 'tr',
      hidePercent,
      strategy: memStrategy,
      seed: memSeed + 17,
      revealedIds: revealedWordIds,
      peekingAll,
    });
  }, [shouldHideTr, hadith?.textTr, hidePercent, memStrategy, memSeed, revealedWordIds, peekingAll]);

  const memStats = useMemo(() => {
    const totalWords = (arMemData?.totalWords ?? 0) + (trMemData?.totalWords ?? 0);
    const hiddenWords = (arMemData?.hiddenWords ?? 0) + (trMemData?.hiddenWords ?? 0);
    const revealedCount = (arMemData?.revealedCount ?? 0) + (trMemData?.revealedCount ?? 0);
    return { totalWords, hiddenWords, revealedCount };
  }, [arMemData, trMemData]);

  const renderMemorizationTokens = (tokens: MemorizationToken[], isArabic: boolean) => {
    return tokens.map((tok) => {
      if (!tok.isWord) {
        return <React.Fragment key={tok.id}>{tok.raw}</React.Fragment>;
      }

      if (tok.isHidden) {
        if (memStrategy === 'initials' && tok.initialCue) {
          return (
            <button
              key={tok.id}
              type="button"
              onClick={() => toggleRevealWord(tok.id)}
              title="Kelimeyi açmak için tıklayın"
              aria-label="Gizli kelimeyi göster"
              className={`inline rounded-[3px] border-b-2 border-[#854D0E]/60 bg-amber-50/80 px-0.5 text-inherit transition-colors hover:border-[#14532D] hover:bg-[#14532D]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:border-amber-500/50 dark:bg-amber-950/30 dark:hover:border-emerald-400 ${
                isArabic ? 'mx-[1px]' : ''
              }`}
            >
              <span className="text-[#854D0E] dark:text-amber-300">
                {tok.leadingPunct}
                {tok.initialCue}
              </span>
              {tok.remainder ? (
                <span className="invisible select-none" aria-hidden="true">
                  {tok.remainder}
                </span>
              ) : null}
            </button>
          );
        }

        return (
          <button
            key={tok.id}
            type="button"
            onClick={() => toggleRevealWord(tok.id)}
            title="Kelimeyi açmak için tıklayın"
            aria-label="Gizli kelimeyi göster"
            className={`inline-block rounded-[3px] border-b-2 border-stone-400/80 bg-stone-200/85 align-baseline transition-colors hover:border-[#14532D] hover:bg-[#14532D]/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:border-stone-600 dark:bg-stone-800 dark:hover:border-emerald-500 dark:hover:bg-emerald-950/60 ${
              isArabic ? 'px-1.5' : 'px-1'
            }`}
          >
            <span className="invisible select-none" aria-hidden="true">
              {tok.raw}
            </span>
          </button>
        );
      }

      if (tok.isMaskedByLevel && !peekingAll) {
        return (
          <button
            key={tok.id}
            type="button"
            onClick={() => toggleRevealWord(tok.id)}
            title="Kelimeyi tekrar gizlemek için tıklayın"
            className="inline rounded-[2px] border-b border-dashed border-[#14532D]/60 bg-[#14532D]/6 px-0.5 text-[#14532D] transition-colors hover:bg-[#14532D]/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:border-emerald-400/60 dark:bg-emerald-950/40 dark:text-emerald-300"
          >
            {tok.raw}
          </button>
        );
      }

      return <React.Fragment key={tok.id}>{tok.raw}</React.Fragment>;
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Hadis okuma ve tahric penceresi"
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-4 backdrop-blur-[2px] sm:p-6"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden border border-stone-200 bg-[#FAF8F4] shadow-2xl dark:border-stone-800 dark:bg-[#171614]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top editorial modal bar */}
        <div className="flex items-center justify-between gap-4 border-b border-stone-200 bg-white px-6 py-4 dark:border-stone-800 dark:bg-[#1C1B18]">
          <div className="min-w-0">
            <p className="text-xs text-stone-500 dark:text-stone-400">
              <span>{bookMeta.title}</span>
              <span className="mx-2 text-stone-300 dark:text-stone-600">/</span>
              <span className="tabular-nums font-medium text-stone-800 dark:text-stone-200">
                Hadis No: {hadithNumber}
              </span>
            </p>
            <h2 className="font-display mt-0.5 truncate text-2xl font-semibold text-stone-900 dark:text-stone-100">
              {hadith?.sectionNameTr || bookMeta.title}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Share as Text or Image */}
            {onShare && hadith ? (
              <button
                type="button"
                onClick={() => onShare(hadith)}
                className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 whitespace-nowrap transition-colors hover:border-[#14532D]/40 hover:bg-[#14532D]/5 hover:text-[#14532D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:border-emerald-500/40 dark:hover:text-emerald-400"
              >
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Paylaş</span>
              </button>
            ) : null}

            {/* Export Archival PDF Dossier */}
            {hadith ? (
              <button
                type="button"
                onClick={handleExportPdf}
                disabled={pdfState === 'exporting'}
                title="Hadis metni, sened, tahric ve çalışma notlarınızı PDF olarak dışa aktarın"
                aria-label="PDF olarak dışa aktar"
                className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 whitespace-nowrap transition-colors hover:border-[#14532D]/40 hover:bg-[#14532D]/5 hover:text-[#14532D] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:border-emerald-500/40 dark:hover:text-emerald-400"
              >
                {pdfState === 'exporting' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                ) : pdfState === 'done' ? (
                  <Check className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                ) : (
                  <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span className="hidden lg:inline">
                  {pdfState === 'exporting'
                    ? 'PDF Hazırlanıyor…'
                    : pdfState === 'done'
                      ? 'PDF İndirildi'
                      : 'PDF Olarak Dışa Aktar'}
                </span>
                <span className="lg:hidden">
                  {pdfState === 'exporting' ? 'PDF…' : pdfState === 'done' ? 'İndirildi' : 'PDF'}
                </span>
              </button>
            ) : null}

            {/* Quick-jump to Shamela.ws Classical Sharh */}
            <button
              type="button"
              onClick={() => {
                setActiveModalTab('metin');
                window.setTimeout(() => {
                  sharhSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 60);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 whitespace-nowrap transition-colors hover:border-[#854D0E]/40 hover:bg-amber-50/70 hover:text-[#854D0E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:border-amber-500/40 dark:hover:text-amber-400"
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Şerh</span>
            </button>

            {/* Memorization Mode Toggle */}
            <button
              type="button"
              onClick={() => {
                setActiveModalTab('metin');
                toggleMemorizationMode();
              }}
              aria-pressed={memorizationMode}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] ${
                memorizationMode
                  ? 'border-[#14532D] bg-[#14532D] text-white hover:bg-[#166534] dark:border-emerald-700 dark:bg-emerald-800 dark:hover:bg-emerald-700'
                  : 'border-stone-200 bg-white text-stone-700 hover:border-[#14532D]/40 hover:bg-[#14532D]/5 hover:text-[#14532D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:border-emerald-500/40 dark:hover:text-emerald-400'
              }`}
            >
              <Brain className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ezber Modu</span>
            </button>

            {/* Reading scale segmented control */}
            <div className="hidden sm:flex items-center rounded-md border border-stone-200 bg-stone-50 p-0.5 dark:border-stone-700 dark:bg-stone-900">
              {(
                [
                  ['normal', 'A'],
                  ['large', 'A+'],
                  ['xlarge', 'A++'],
                ] as const
              ).map(([scale, label]) => (
                <button
                  key={scale}
                  type="button"
                  onClick={() => setFontScale(scale)}
                  className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
                    fontScale === scale
                      ? 'bg-white text-stone-900 shadow-xs dark:bg-stone-700 dark:text-stone-100'
                      : 'text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Pencereyi kapat"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Dedicated Modal Tab Rail */}
        <div
          role="tablist"
          aria-label="Hadis inceleme sekmeleri"
          className="flex items-center gap-6 border-b border-stone-200 bg-[#FAF8F4] px-6 dark:border-stone-800 dark:bg-[#171614]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeModalTab === 'metin'}
            onClick={() => setActiveModalTab('metin')}
            className={`inline-flex items-center gap-1.5 border-b-2 py-2.5 text-xs font-semibold whitespace-nowrap transition-colors ${
              activeModalTab === 'metin'
                ? 'border-[#14532D] text-[#14532D] dark:border-emerald-400 dark:text-emerald-400'
                : 'border-transparent text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Hadis Metni ve Tahric</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeModalTab === 'ravi-haritasi'}
            onClick={() => setActiveModalTab('ravi-haritasi')}
            className={`inline-flex items-center gap-1.5 border-b-2 py-2.5 text-xs font-semibold whitespace-nowrap transition-colors ${
              activeModalTab === 'ravi-haritasi'
                ? 'border-[#14532D] text-[#14532D] dark:border-emerald-400 dark:text-emerald-400'
                : 'border-transparent text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
            }`}
          >
            <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Râvî Haritası</span>
          </button>
        </div>

        {/* Scrollable reading body */}
        <div className="overflow-y-auto px-6 py-7 sm:px-9">
          {error ? (
            <div className="border border-red-200 bg-red-50/70 p-6 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              {error}
            </div>
          ) : activeModalTab === 'ravi-haritasi' ? (
            <NarratorMapTab
              bookId={bookId}
              hadithNumber={hadithNumber}
              onNavigateHadith={onNavigate}
            />
          ) : (
            <div className="space-y-8">
              {/* Progressive Memorization Control Panel */}
              {memorizationMode && hadith ? (
                <section
                  aria-label="Ezber modu kontrolleri"
                  className="border border-[#14532D]/25 bg-white p-4 sm:p-5 dark:border-emerald-800/60 dark:bg-[#1C1B18]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 pb-3.5 dark:border-stone-800">
                    <div>
                      <div className="flex items-center gap-2">
                        <Brain className="h-4 w-4 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                        <h3 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
                          Ezber Modu · Kademeli Metin Gizleme
                        </h3>
                      </div>
                      <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                        Gizleme oranını kademeli artırın; kontrol etmek istediğiniz gizli kelimelere tek tek dokunun.
                      </p>
                    </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleToggleFullHideText}
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                            hidePercent === 100
                              ? 'border-[#14532D] bg-[#14532D] text-white hover:bg-[#166534] dark:border-emerald-700 dark:bg-emerald-800'
                              : 'border-stone-200 bg-white text-stone-700 hover:border-[#14532D]/40 hover:text-[#14532D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:text-emerald-400'
                          }`}
                        >
                          {hidePercent === 100 ? (
                            <>
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Metni Göster</span>
                            </>
                          ) : (
                            <>
                              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Metni Gizle (%100)</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onPointerDown={() => setPeekingAll(true)}
                          onPointerUp={() => setPeekingAll(false)}
                          onPointerLeave={() => setPeekingAll(false)}
                          onPointerCancel={() => setPeekingAll(false)}
                          onKeyDown={(e) => {
                            if (e.key === ' ' || e.key === 'Enter') setPeekingAll(true);
                          }}
                          onKeyUp={() => setPeekingAll(false)}
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors select-none ${
                            peekingAll
                              ? 'border-[#854D0E] bg-[#854D0E] text-white dark:border-amber-600 dark:bg-amber-700'
                              : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-[#14532D]/40 hover:text-[#14532D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200'
                          }`}
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Basılı Tut: Göz At</span>
                        </button>

                        {memStrategy !== 'trailing' ? (
                          <button
                            type="button"
                            onClick={handleShuffleMemorization}
                            title="Gizlenen kelimeleri yeniden dağıt"
                            className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-600 whitespace-nowrap transition-colors hover:bg-stone-50 hover:text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800"
                          >
                            <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Karıştır</span>
                          </button>
                        ) : null}

                        {revealedWordIds.size > 0 ? (
                          <button
                            type="button"
                            onClick={handleResetMemorization}
                            title="Açılan kelimeleri tekrar gizle"
                            className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-600 whitespace-nowrap transition-colors hover:bg-stone-50 hover:text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800"
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Tekrar Gizle</span>
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {/* Completion Stopwatch Timer Bar */}
                    <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3.5 dark:border-stone-800">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <div className="inline-flex items-center gap-2 border border-stone-200 bg-[#FAF8F4] px-3 py-1.5 font-mono text-sm font-semibold tabular-nums text-stone-900 dark:border-stone-700 dark:bg-[#141311] dark:text-stone-100">
                          <Clock
                            className={`h-4 w-4 ${
                              memTimerRunning
                                ? 'text-[#14532D] dark:text-emerald-400'
                                : 'text-stone-400 dark:text-stone-500'
                            }`}
                            aria-hidden="true"
                          />
                          <span>{formatMemorizationDuration(memElapsedMs)}</span>
                        </div>

                        <div className="text-xs text-stone-500 dark:text-stone-400">
                          <span>Ezber Tamamlama Süresi</span>
                          {completionRecord ? (
                            <>
                              <span className="mx-1.5 text-stone-300 dark:text-stone-600">·</span>
                              <span className="tabular-nums text-[#14532D] dark:text-emerald-400">
                                En iyi: {formatMemorizationDuration(completionRecord.bestDurationMs)} (
                                {completionRecord.completionCount} tekrar)
                              </span>
                            </>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (memTimerRunning) {
                              pauseMemTimer();
                            } else {
                              setMemCompletedBanner(null);
                              setMemTimerRunning(true);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 whitespace-nowrap transition-colors hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800"
                        >
                          {memTimerRunning ? (
                            <>
                              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Duraklat</span>
                            </>
                          ) : (
                            <>
                              <Play className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{memElapsedMs > 0 ? 'Devam Et' : 'Süreyi Başlat'}</span>
                            </>
                          )}
                        </button>

                        {memElapsedMs > 0 ? (
                          <button
                            type="button"
                            onClick={() => resetMemTimer(false)}
                            title="Süreyi sıfırla"
                            className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-600 whitespace-nowrap transition-colors hover:bg-stone-50 hover:text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300"
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Sıfırla</span>
                          </button>
                        ) : null}

                        {memCompletedBanner ? (
                          <button
                            type="button"
                            onClick={handleStartNewMemorizationRound}
                            className="inline-flex items-center gap-1.5 rounded-md bg-[#14532D] px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap transition-colors hover:bg-[#166534] dark:bg-emerald-800 dark:hover:bg-emerald-700"
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Yeni Tur Başlat</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={handleCompleteMemorizationRound}
                            className="inline-flex items-center gap-1.5 rounded-md bg-[#14532D] px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap transition-colors hover:bg-[#166534] dark:bg-emerald-800 dark:hover:bg-emerald-700"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Ezberi Tamamla</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {memCompletedBanner ? (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border border-[#14532D]/25 bg-[#14532D]/[0.04] px-3.5 py-2 text-xs dark:border-emerald-800/60 dark:bg-emerald-950/30">
                        <span className="text-stone-700 dark:text-stone-200">
                          <strong className="text-[#14532D] dark:text-emerald-400">
                            Ezber tamamlandı
                          </strong>{' '}
                          · Süre:{' '}
                          <strong className="tabular-nums">
                            {formatMemorizationDuration(memCompletedBanner.durationMs)}
                          </strong>
                          {memCompletedBanner.isNewBest &&
                          completionRecord &&
                          completionRecord.completionCount > 1
                            ? ' · Yeni en iyi süre'
                            : ''}
                          {' · '}Metin doğrulama için açıldı.
                        </span>
                      </div>
                    ) : null}

                  {/* Progressive hiding level slider + step presets */}
                  <div className="mt-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-stone-700 dark:text-stone-300">
                          Gizleme Seviyesi:
                        </span>
                        <span className="tabular-nums text-xs font-semibold text-[#14532D] dark:text-emerald-400">
                          %{hidePercent}
                        </span>
                        <span className="text-xs text-stone-400 dark:text-stone-500">·</span>
                        <span className="tabular-nums text-xs text-stone-500 dark:text-stone-400">
                          {memStats.hiddenWords} / {memStats.totalWords} kelime gizli
                          {memStats.revealedCount > 0 ? ` (${memStats.revealedCount} ipucu açıldı)` : ''}
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleStepHidePercent(-25)}
                          disabled={hidePercent <= 0}
                          aria-label="Gizleme seviyesini azalt"
                          className="inline-flex h-7 w-7 items-center justify-center rounded border border-stone-200 bg-stone-50 text-stone-600 transition-colors hover:bg-stone-100 disabled:opacity-40 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        {[0, 25, 50, 75, 100].map((step) => (
                          <button
                            key={step}
                            type="button"
                            onClick={() => {
                              setHidePercent(step);
                              setRevealedWordIds(new Set());
                            }}
                            className={`rounded border px-2 py-1 text-xs font-medium tabular-nums transition-colors ${
                              hidePercent === step
                                ? 'border-[#14532D] bg-[#14532D] text-white dark:border-emerald-700 dark:bg-emerald-800'
                                : 'border-stone-200 bg-white text-stone-600 hover:border-stone-300 hover:text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300'
                            }`}
                          >
                            %{step}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => handleStepHidePercent(25)}
                          disabled={hidePercent >= 100}
                          aria-label="Gizleme seviyesini artır"
                          className="inline-flex h-7 w-7 items-center justify-center rounded border border-stone-200 bg-stone-50 text-stone-600 transition-colors hover:bg-stone-100 disabled:opacity-40 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={hidePercent}
                      onChange={(e) => setHidePercent(Number(e.target.value))}
                      aria-label="Gizleme yüzdesi"
                      className="h-1.5 w-full cursor-pointer accent-[#14532D] dark:accent-emerald-500"
                    />

                    {/* Strategy + Target Text selectors */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="mr-1 text-xs text-stone-500 dark:text-stone-400">
                          Yöntem:
                        </span>
                        {(
                          [
                            ['progressive', 'Kademeli Boşluk'],
                            ['trailing', 'Sondan Gizle'],
                            ['initials', 'İlk Harf İpucu'],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              setMemStrategy(key);
                              setRevealedWordIds(new Set());
                            }}
                            className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                              memStrategy === key
                                ? 'border-[#854D0E]/40 bg-amber-50/90 text-[#854D0E] dark:border-amber-600/50 dark:bg-amber-950/40 dark:text-amber-300'
                                : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="mr-1 text-xs text-stone-500 dark:text-stone-400">
                          Metin:
                        </span>
                        <div className="flex items-center rounded-md border border-stone-200 bg-stone-50 p-0.5 dark:border-stone-700 dark:bg-stone-900">
                          {(
                            [
                              ['both', 'İkisi'],
                              ['ar', 'Arapça'],
                              ['tr', 'Türkçe'],
                            ] as const
                          ).map(([targetKey, label]) => (
                            <button
                              key={targetKey}
                              type="button"
                              onClick={() => setMemTarget(targetKey)}
                              className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
                                memTarget === targetKey
                                  ? 'bg-white text-stone-900 shadow-xs dark:bg-stone-700 dark:text-stone-100'
                                  : 'text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </section>
              ) : null}

              {/* Vocalized Arabic Matn */}
              <section aria-label="Arapça metin">
                <div className="mb-3 flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
                  <span className="font-medium tracking-wide">Arapça Metin (Harekeli)</span>
                  <span className="font-arabic text-sm text-stone-600 dark:text-stone-300">
                    {bookMeta.arabicTitle}
                  </span>
                </div>

                <div className="border-t border-b border-stone-200/90 bg-white/80 px-5 py-6 dark:border-stone-800 dark:bg-[#1E1D1A]">
                  {hadith?.babNameAr ? (
                    <p
                      lang="ar"
                      dir="rtl"
                      className="font-arabic mb-4 border-b border-stone-200/70 pb-3 text-right text-base text-[#854D0E] dark:border-stone-800 dark:text-amber-400"
                    >
                      {hadith.babNameAr}
                    </p>
                  ) : null}
                  {loading && !hadith?.textAr ? (
                    <div className="flex items-center justify-center gap-2 py-4 text-xs text-stone-500 dark:text-stone-400">
                      <Loader2 className="h-4 w-4 animate-spin text-[#14532D] dark:text-emerald-400" />
                      <span>Arapça metin getiriliyor…</span>
                    </div>
                  ) : hadith?.textAr ? (
                    <p
                      lang="ar"
                      dir="rtl"
                      className={`font-arabic text-right text-stone-900 dark:text-stone-100 ${arTextClass}`}
                    >
                      {arMemData
                        ? renderMemorizationTokens(arMemData.tokens, true)
                        : hadith.textAr}
                    </p>
                  ) : (
                    <p className="text-center text-xs text-stone-500 dark:text-stone-400">
                      Bu rivayetin Arapça metni şu anda kaynak arşivden alınamadı.
                    </p>
                  )}
                  {hadith?.footnoteAr ? (
                    <div className="mt-4 border-t border-stone-200/70 pt-3 dark:border-stone-800">
                      <p className="mb-1 text-[11px] font-medium text-stone-500 dark:text-stone-400">
                        {hadith.bookId === 'muslim'
                          ? 'Tahkîk Hâmişi (M. Fuâd Abdülbâkî)'
                          : 'Nüsha ve Tahkîk Hâmişi (Shamela.ws)'}
                      </p>
                      <p
                        lang="ar"
                        dir="rtl"
                        className="font-arabic text-right text-sm leading-relaxed text-stone-600 dark:text-stone-300"
                      >
                        {hadith.footnoteAr}
                      </p>
                    </div>
                  ) : null}
                </div>
              </section>

              {/* Turkish Translation */}
              {hadith ? (
                <section aria-label="Türkçe tercüme" className="max-w-[70ch]">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs font-medium text-stone-500 dark:text-stone-400">
                        Türkçe Tercüme
                      </p>
                      {glossaryTerms.length > 0 && !trMemData ? (
                        <>
                          <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">
                            ·
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setGlossaryEnabled((prev) => {
                                if (prev) closeGlossaryTooltip();
                                return !prev;
                              });
                            }}
                            aria-pressed={glossaryEnabled}
                            title="Metindeki nadir ve klasik kavramların Diyanet Hadis Sözlüğü açıklamalarını aç veya kapat"
                            className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] ${
                              glossaryEnabled
                                ? 'text-[#854D0E] hover:text-[#14532D] dark:text-amber-400 dark:hover:text-emerald-400'
                                : 'text-stone-400 hover:text-stone-700 dark:text-stone-500 dark:hover:text-stone-300'
                            }`}
                          >
                            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                            <span className="tabular-nums">
                              Diyanet Sözlüğü ({glossaryTerms.length})
                            </span>
                          </button>
                        </>
                      ) : null}
                    </div>

                    {isSpeechSupported ? (
                      <div className="flex items-center gap-1.5">
                        {speechState === 'idle' ? (
                          <button
                            type="button"
                            onClick={handleStartSpeech}
                            className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 whitespace-nowrap shrink-0 transition-colors hover:border-[#14532D]/40 hover:bg-[#14532D]/5 hover:text-[#14532D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-200 dark:hover:border-emerald-500/40 dark:hover:text-emerald-400"
                          >
                            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Sesli Dinle</span>
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={
                                speechState === 'speaking'
                                  ? handlePauseSpeech
                                  : handleStartSpeech
                              }
                              className="inline-flex items-center gap-1.5 rounded-md bg-[#14532D] px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#166534] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:bg-emerald-800 dark:hover:bg-emerald-700"
                            >
                              {speechState === 'speaking' ? (
                                <>
                                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Duraklat</span>
                                </>
                              ) : (
                                <>
                                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Devam Et</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={stopSpeech}
                              aria-label="Sesli okumayı durdur"
                              className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-600 whitespace-nowrap shrink-0 transition-colors hover:bg-stone-100 hover:text-stone-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-300 dark:hover:bg-stone-800"
                            >
                              <Square className="h-3 w-3" aria-hidden="true" />
                              <span>Durdur</span>
                            </button>
                          </>
                        )}
                      </div>
                    ) : null}
                  </div>

                  {speechError ? (
                    <p
                      role="status"
                      className="mb-3 text-xs text-amber-800 dark:text-amber-400"
                    >
                      {speechError}
                    </p>
                  ) : null}

                  <p className={`text-stone-900 dark:text-stone-100 ${trTextClass}`}>
                    {trMemData ? (
                      renderMemorizationTokens(trMemData.tokens, false)
                    ) : (
                      <GlossaryAnnotatedText
                        text={hadith.textTr}
                        enabled={glossaryEnabled}
                      />
                    )}
                  </p>

                  {glossaryEnabled && !trMemData && glossaryTerms.length > 0 ? (
                    <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-stone-200/80 pt-3 text-xs text-stone-500 dark:border-stone-800 dark:text-stone-400">
                      <span className="font-medium text-stone-600 dark:text-stone-300">
                        Metindeki kavramlar (anlamı için tıklayın):
                      </span>
                      {glossaryTerms.map((termEntry, idx) => (
                        <React.Fragment key={termEntry.id}>
                          {idx > 0 ? (
                            <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">
                              ·
                            </span>
                          ) : null}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openGlossaryTooltip(e.currentTarget, termEntry, termEntry.term);
                            }}
                            className="font-medium text-[#854D0E] underline decoration-dotted underline-offset-4 transition-colors hover:text-[#14532D] hover:decoration-solid focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:text-amber-400 dark:hover:text-emerald-400"
                          >
                            {termEntry.term}
                          </button>
                        </React.Fragment>
                      ))}
                    </div>
                  ) : null}
                </section>
              ) : null}

              {/* Classical Hadith Commentary (Shamela.ws) */}
              {hadith ? (
                <HadithSharhSection
                  bookId={bookId}
                  hadithNumber={hadithNumber}
                  fontScale={fontScale}
                  sectionRef={sharhSectionRef}
                />
              ) : null}

              {/* Accession / Tahric Metadata Grid */}
              {hadith ? (
                <section
                  aria-label="Kaynak ve tahric künyesi"
                  className="border border-stone-200/90 bg-white p-5 dark:border-stone-800 dark:bg-[#1C1B18]"
                >
                  <h3 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
                    Kaynak ve Tahric Künyesi
                  </h3>
                  <dl className="mt-4 grid grid-cols-1 gap-x-8 gap-y-3 border-t border-stone-100 pt-4 text-sm sm:grid-cols-2 dark:border-stone-800">
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-xs text-stone-500 dark:text-stone-400">Eser</dt>
                      <dd className="font-medium text-stone-900 dark:text-stone-100">
                        {bookMeta.title}
                      </dd>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-xs text-stone-500 dark:text-stone-400">Müellif</dt>
                      <dd className="text-stone-800 dark:text-stone-200">
                        {bookMeta.author} ({bookMeta.authorDeathHijri} / {bookMeta.authorDeathGregorian})
                      </dd>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-xs text-stone-500 dark:text-stone-400">Kitâb / Bâb</dt>
                      <dd className="text-stone-800 dark:text-stone-200">
                        {hadith.sectionNameTr || 'Genel Bölüm'}
                      </dd>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-xs text-stone-500 dark:text-stone-400">Hadis Numarası</dt>
                      <dd className="tabular-nums font-medium text-stone-900 dark:text-stone-100">
                        {hadith.hadithNumber}
                        {hadith.arabicNumber && String(hadith.arabicNumber) !== String(hadith.hadithNumber)
                          ? ` (Arapça Sıra: ${hadith.arabicNumber})`
                          : ''}
                      </dd>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-xs text-stone-500 dark:text-stone-400">Akademik Atıf</dt>
                      <dd className="font-medium text-[#14532D] dark:text-emerald-400">
                        {citation}
                      </dd>
                    </div>
                    {hadith.sourceNote || hadith.sourceUrl ? (
                      <div className="flex flex-col gap-0.5 sm:col-span-2">
                        <dt className="text-xs text-stone-500 dark:text-stone-400">
                          Dijital Kaynak Nüshası
                        </dt>
                        <dd className="flex flex-wrap items-center gap-x-3 gap-y-1 text-stone-800 dark:text-stone-200">
                          {hadith.sourceNote ? <span>{hadith.sourceNote}</span> : null}
                          {hadith.sourceUrl ? (
                            <a
                              href={hadith.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#14532D] underline underline-offset-4 hover:text-[#166534] dark:text-emerald-400 dark:hover:text-emerald-300"
                            >
                              <span>Shamela.ws’de Aç</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : null}
                        </dd>
                      </div>
                    ) : null}
                    {hadith.grades && hadith.grades.length > 0 ? (
                      <div className="flex flex-col gap-0.5">
                        <dt className="text-xs text-stone-500 dark:text-stone-400">
                          Sıhhat Değerlendirmesi
                        </dt>
                        <dd className="text-[#854D0E] dark:text-amber-400">
                          {hadith.grades.map((g) => `${g.grade} (${g.name})`).join(' · ')}
                        </dd>
                      </div>
                    ) : null}
                  </dl>

                  {/* Copy actions */}
                  <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-stone-100 pt-4 dark:border-stone-800">
                    <button
                      type="button"
                      onClick={() => handleCopy('citation')}
                      className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700"
                    >
                      {copiedMode === 'citation' ? (
                        <Check className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {copiedMode === 'citation' ? 'Atıf Kopyalandı' : 'Akademik Atfı Kopyala'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopy('full')}
                      className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700"
                    >
                      {copiedMode === 'full' ? (
                        <Check className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {copiedMode === 'full' ? 'Tam Metin Kopyalandı' : 'Arapça + Türkçe Kopyala'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleExportPdf}
                      disabled={pdfState === 'exporting'}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#14532D]/40 bg-[#14532D] px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap transition-colors hover:bg-[#166534] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:border-emerald-700 dark:bg-emerald-800 dark:hover:bg-emerald-700"
                    >
                      {pdfState === 'exporting' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : pdfState === 'done' ? (
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {pdfState === 'exporting'
                          ? 'PDF Hazırlanıyor…'
                          : pdfState === 'done'
                            ? 'PDF İndirildi'
                            : 'PDF Olarak Dışa Aktar'}
                      </span>
                    </button>

                    {onShare ? (
                      <button
                        type="button"
                        onClick={() => onShare(hadith)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#854D0E]/35 bg-amber-50/70 px-3 py-1.5 text-xs font-medium text-[#854D0E] whitespace-nowrap transition-colors hover:bg-[#854D0E] hover:text-white dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-800 dark:hover:text-white"
                      >
                        <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Görsel / Metin Paylaş</span>
                      </button>
                    ) : null}

                    {onCompare ? (
                      <button
                        type="button"
                        onClick={() => {
                          onCompare(hadith);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#14532D]/40 bg-[#14532D]/5 px-3 py-1.5 text-xs font-medium text-[#14532D] transition-colors hover:bg-[#14532D] hover:text-white dark:border-emerald-700/60 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-800 dark:hover:text-white"
                      >
                        <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Diğer Kitaplarla Karşılaştır</span>
                      </button>
                    ) : null}

                    <button
                      type="button"
                      onClick={() => onToggleBookmark(hadith)}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                        isBookmarked
                          ? 'bg-[#14532D] text-white dark:bg-emerald-800'
                          : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200'
                      }`}
                    >
                      <Bookmark
                        className="h-3.5 w-3.5"
                        fill={isBookmarked ? 'currentColor' : 'none'}
                      />
                      <span>{isBookmarked ? 'Kütüphanemde Kayıtlı' : 'Kütüphaneme Ekle'}</span>
                    </button>
                  </div>

                  {pdfError ? (
                    <p
                      role="status"
                      className="mt-2.5 text-xs text-red-700 dark:text-red-400"
                    >
                      {pdfError}
                    </p>
                  ) : null}
                </section>
              ) : null}

              {/* Personal Study Note */}
              {hadith ? (
                <section aria-label="Çalışma notu" className="space-y-2.5">
                  <label
                    htmlFor="hadith-study-note"
                    className="block text-xs font-medium text-stone-600 dark:text-stone-400"
                  >
                    Kişisel Çalışma Notu (Bu tarayıcıda saklanır)
                  </label>
                  <textarea
                    id="hadith-study-note"
                    rows={3}
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Bu hadisle ilgili şerh, ders veya araştırma notunuzu yazabilirsiniz…"
                    className="w-full rounded-md border border-stone-200 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#14532D] focus:outline-none focus:ring-1 focus:ring-[#14532D] dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-100 dark:placeholder:text-stone-500"
                  />
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-stone-500 dark:text-stone-400">
                      {noteSavedToast ? 'Notunuz kütüphanenize kaydedildi.' : 'Not eklediğinizde hadis otomatik olarak Kütüphanem sekmesine kaydedilir.'}
                    </span>
                    <button
                      type="button"
                      onClick={handleSaveNote}
                      className="rounded-md bg-stone-900 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-stone-800 dark:bg-stone-200 dark:text-stone-900 dark:hover:bg-white"
                    >
                      Notu Kaydet
                    </button>
                  </div>
                </section>
              ) : null}
            </div>
          )}
        </div>

        {/* Footer with sequential prev/next hadith navigation */}
        <div className="flex items-center justify-between border-t border-stone-200 bg-white px-6 py-3.5 dark:border-stone-800 dark:bg-[#1C1B18]">
          <button
            type="button"
            disabled={prevNumber === null}
            onClick={() => prevNumber !== null && onNavigate(bookId, prevNumber)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 transition-colors hover:text-stone-900 disabled:pointer-events-none disabled:opacity-40 dark:text-stone-400 dark:hover:text-stone-100"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>Önceki Hadis {prevNumber !== null ? `(#${prevNumber})` : ''}</span>
          </button>

          <button
            type="button"
            disabled={nextNumber === null}
            onClick={() => nextNumber !== null && onNavigate(bookId, nextNumber)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 transition-colors hover:text-stone-900 disabled:pointer-events-none disabled:opacity-40 dark:text-stone-400 dark:hover:text-stone-100"
          >
            <span>Sonraki Hadis {nextNumber !== null ? `(#${nextNumber})` : ''}</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
