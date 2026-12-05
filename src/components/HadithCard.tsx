import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Bookmark,
  Check,
  Clock,
  Columns2,
  Copy,
  Eye,
  EyeOff,
  Network,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Square,
  Volume2,
} from 'lucide-react';
import { useMemorization } from '../context/MemorizationContext.tsx';
import type { HadithRecord } from '../types/hadith.ts';
import { formatAcademicCitation } from '../utils/formatters.ts';
import { GlossaryAnnotatedText } from './GlossaryAnnotatedText.tsx';
import {
  buildMemorizationTokens,
  formatMemorizationDuration,
  type MemorizationToken,
} from '../utils/memorization.ts';
import {
  isWebSpeechSupported,
  pauseTurkishHadith,
  speakTurkishHadith,
  stopTurkishHadith,
  subscribeSpeechCoordinator,
  type SpeechPlaybackStatus,
} from '../utils/turkishSpeech.ts';

interface HadithCardProps {
  hadith: HadithRecord;
  highlightQuery?: string;
  isBookmarked: boolean;
  onToggleBookmark: (hadith: HadithRecord) => void;
  onOpenDetail: (hadith: HadithRecord) => void;
  onOpenIsnad?: (hadith: HadithRecord) => void;
  onCompare?: (hadith: HadithRecord) => void;
  onShare?: (hadith: HadithRecord) => void;
}

type CardMaskMode = 'full' | 'initials' | 'half';

export const HadithCard: React.FC<HadithCardProps> = ({
  hadith,
  highlightQuery = '',
  isBookmarked,
  onToggleBookmark,
  onOpenDetail,
  onOpenIsnad,
  onCompare,
  onShare,
}) => {
  const { globalMemorizationMode, completedRecords, recordCompletion } = useMemorization();
  const completionRecord = completedRecords[hadith.id];

  const [copied, setCopied] = useState(false);

  // Web Speech API Turkish recitation state (coordinated globally across cards)
  const speechOwnerId = `card:${hadith.id}`;
  const speechSupported = isWebSpeechSupported();
  const [speechStatus, setSpeechStatus] = useState<SpeechPlaybackStatus>('idle');
  const [speechError, setSpeechError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeSpeechCoordinator((snap) => {
      if (snap.ownerId === speechOwnerId) {
        setSpeechStatus(snap.status);
        setSpeechError(snap.error);
      } else {
        setSpeechStatus('idle');
        setSpeechError(null);
      }
    });
    return () => {
      unsubscribe();
      stopTurkishHadith(speechOwnerId);
    };
  }, [speechOwnerId]);

  const handleListenToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!hadith.textTr) return;
    if (speechStatus === 'speaking') {
      pauseTurkishHadith(speechOwnerId);
    } else {
      speakTurkishHadith(speechOwnerId, hadith.textTr);
    }
  };

  const handleStopSpeech = (e: React.MouseEvent) => {
    e.stopPropagation();
    stopTurkishHadith(speechOwnerId);
  };

  // Per-card memorization ("Hide Text") & completion timer state
  const [hideText, setHideText] = useState(globalMemorizationMode);
  const [maskMode, setMaskMode] = useState<CardMaskMode>('full');
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set());
  const [peeking, setPeeking] = useState(false);

  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const timerStartRef = useRef<number | null>(null);
  const accumulatedRef = useRef(0);
  const [completionFeedback, setCompletionFeedback] = useState<{
    durationMs: number;
    isNewBest: boolean;
  } | null>(null);

  // Sync card hidden state when user toggles global Ezber Modu
  useEffect(() => {
    setHideText(globalMemorizationMode);
    if (!globalMemorizationMode) {
      setTimerRunning(false);
      timerStartRef.current = null;
      accumulatedRef.current = 0;
      setElapsedMs(0);
      setPeeking(false);
    } else {
      setCompletionFeedback(null);
      setRevealedIds(new Set());
    }
  }, [globalMemorizationMode]);

  // Accurate stopwatch interval while timer is running
  useEffect(() => {
    if (!timerRunning) return;
    timerStartRef.current = Date.now();
    const interval = window.setInterval(() => {
      if (timerStartRef.current !== null) {
        setElapsedMs(accumulatedRef.current + (Date.now() - timerStartRef.current));
      }
    }, 250);
    return () => {
      if (timerStartRef.current !== null) {
        accumulatedRef.current += Date.now() - timerStartRef.current;
        timerStartRef.current = null;
      }
      window.clearInterval(interval);
    };
  }, [timerRunning]);

  const startFreshTimer = () => {
    accumulatedRef.current = 0;
    timerStartRef.current = Date.now();
    setElapsedMs(0);
    setTimerRunning(true);
  };

  const pauseTimer = () => {
    if (timerStartRef.current !== null) {
      accumulatedRef.current += Date.now() - timerStartRef.current;
      timerStartRef.current = null;
      setElapsedMs(accumulatedRef.current);
    }
    setTimerRunning(false);
  };

  const resetTimer = () => {
    accumulatedRef.current = 0;
    timerStartRef.current = timerRunning ? Date.now() : null;
    setElapsedMs(0);
  };

  const handleToggleHideText = () => {
    if (!hideText) {
      setHideText(true);
      setRevealedIds(new Set());
      setPeeking(false);
      setCompletionFeedback(null);
      startFreshTimer();
    } else {
      pauseTimer();
      setHideText(false);
      setPeeking(false);
    }
  };

  const handleCompleteRecall = () => {
    let finalDuration = accumulatedRef.current;
    if (timerRunning && timerStartRef.current !== null) {
      finalDuration += Date.now() - timerStartRef.current;
    }
    if (finalDuration < 1000) {
      finalDuration = 1000;
    }
    pauseTimer();
    accumulatedRef.current = 0;
    setElapsedMs(0);
    const { isNewBest } = recordCompletion(hadith.id, finalDuration);
    setCompletionFeedback({ durationMs: finalDuration, isNewBest });
    setHideText(false);
    setPeeking(false);
  };

  const toggleRevealWord = (tokenId: string) => {
    if (!timerRunning) {
      setTimerRunning(true);
    }
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(tokenId)) {
        next.delete(tokenId);
      } else {
        next.add(tokenId);
      }
      return next;
    });
  };

  const previewLimit = 460;
  const isTruncated = hadith.textTr.length > previewLimit;
  const displayText = isTruncated
    ? `${hadith.textTr.slice(0, previewLimit).trimEnd()}…`
    : hadith.textTr;

  const citation = formatAcademicCitation(hadith);
  const primaryGrade = hadith.grades?.[0]?.grade;

  const arTokens = useMemo(() => {
    if (!hideText || maskMode === 'full' || !hadith.textAr) return null;
    return buildMemorizationTokens({
      text: hadith.textAr,
      prefix: 'ar',
      hidePercent: maskMode === 'initials' ? 85 : 50,
      strategy: maskMode === 'initials' ? 'initials' : 'progressive',
      seed: 1,
      revealedIds,
      peekingAll: peeking,
    });
  }, [hideText, maskMode, hadith.textAr, revealedIds, peeking]);

  const trTokens = useMemo(() => {
    if (!hideText || maskMode === 'full') return null;
    return buildMemorizationTokens({
      text: displayText,
      prefix: 'tr',
      hidePercent: maskMode === 'initials' ? 85 : 50,
      strategy: maskMode === 'initials' ? 'initials' : 'progressive',
      seed: 18,
      revealedIds,
      peekingAll: peeking,
    });
  }, [hideText, maskMode, displayText, revealedIds, peeking]);

  const renderMaskedTokens = (tokens: MemorizationToken[], isArabic: boolean) =>
    tokens.map((tok) => {
      if (!tok.isWord) {
        return <React.Fragment key={tok.id}>{tok.raw}</React.Fragment>;
      }
      if (tok.isHidden) {
        if (maskMode === 'initials' && tok.initialCue) {
          return (
            <button
              key={tok.id}
              type="button"
              onClick={() => toggleRevealWord(tok.id)}
              title="Kelimeyi açmak için tıklayın"
              aria-label="Gizli kelimeyi göster"
              className={`inline rounded-[3px] border-b-2 border-[#854D0E]/60 bg-amber-50/80 px-0.5 text-inherit transition-colors hover:border-[#14532D] hover:bg-[#14532D]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:border-amber-500/50 dark:bg-amber-950/30 ${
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
            className={`inline-block rounded-[3px] border-b-2 border-stone-400/80 bg-stone-200/85 align-baseline transition-colors hover:border-[#14532D] hover:bg-[#14532D]/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:border-stone-600 dark:bg-stone-800 dark:hover:border-emerald-500 ${
              isArabic ? 'px-1.5' : 'px-1'
            }`}
          >
            <span className="invisible select-none" aria-hidden="true">
              {tok.raw}
            </span>
          </button>
        );
      }
      if (tok.isMaskedByLevel && !peeking) {
        return (
          <button
            key={tok.id}
            type="button"
            onClick={() => toggleRevealWord(tok.id)}
            title="Kelimeyi tekrar gizle"
            className="inline rounded-[2px] border-b border-dashed border-[#14532D]/60 bg-[#14532D]/6 px-0.5 text-[#14532D] transition-colors hover:bg-[#14532D]/15 dark:border-emerald-400/60 dark:bg-emerald-950/40 dark:text-emerald-300"
          >
            {tok.raw}
          </button>
        );
      }
      return <React.Fragment key={tok.id}>{tok.raw}</React.Fragment>;
    });

  const handleCopyCitation = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(`"${hadith.textTr}" (${citation})`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  return (
    <article className="group border border-stone-200/90 bg-white px-6 py-6 transition-colors hover:border-stone-300 dark:border-stone-800 dark:bg-[#1B1A17] dark:hover:border-stone-700 sm:px-7">
      {/* Unboxed editorial metadata line (zero pills) */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-b border-stone-100 pb-3.5 dark:border-stone-800/80">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
          <span className="font-semibold text-[#14532D] dark:text-emerald-400">
            {hadith.bookTitle}
          </span>
          <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">
            ·
          </span>
          <span className="text-stone-600 dark:text-stone-300">
            {hadith.sectionNameTr || 'Genel Bölüm'}
          </span>
          <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">
            ·
          </span>
          <span className="tabular-nums font-medium text-stone-700 dark:text-stone-200">
            Hadis No: {hadith.hadithNumber}
          </span>
          {primaryGrade ? (
            <>
              <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">
                ·
              </span>
              <span className="text-[#854D0E] dark:text-amber-400">{primaryGrade}</span>
            </>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {speechSupported && hadith.textTr ? (
            <div className="inline-flex items-center gap-0.5">
              <button
                type="button"
                onClick={handleListenToggle}
                aria-pressed={speechStatus !== 'idle'}
                title={
                  speechStatus === 'speaking'
                    ? 'Sesli okumayı duraklat'
                    : speechStatus === 'paused'
                      ? 'Sesli okumaya devam et'
                      : 'Türkçe hadis metnini sesli dinle'
                }
                className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] ${
                  speechStatus !== 'idle'
                    ? 'bg-[#14532D]/10 text-[#14532D] hover:bg-[#14532D]/15 dark:bg-emerald-950/60 dark:text-emerald-400 dark:hover:bg-emerald-900/60'
                    : 'text-stone-500 hover:bg-stone-100 hover:text-[#14532D] dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-emerald-400'
                }`}
              >
                {speechStatus === 'speaking' ? (
                  <>
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Duraklat</span>
                  </>
                ) : speechStatus === 'paused' ? (
                  <>
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Devam</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Dinle</span>
                  </>
                )}
              </button>

              {speechStatus !== 'idle' ? (
                <button
                  type="button"
                  onClick={handleStopSpeech}
                  title="Sesli okumayı durdur"
                  aria-label="Sesli okumayı durdur"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
                >
                  <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          ) : null}

          <button
            type="button"
            onClick={handleToggleHideText}
            aria-pressed={hideText}
            title={
              hideText
                ? 'Hadis metnini tekrar göster'
                : 'Ezber pratiği için hadis metnini gizle'
            }
            className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] ${
              hideText
                ? 'bg-[#14532D] text-white hover:bg-[#166534] dark:bg-emerald-800 dark:hover:bg-emerald-700'
                : 'text-stone-500 hover:bg-stone-100 hover:text-[#14532D] dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-emerald-400'
            }`}
          >
            {hideText ? (
              <>
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Metni Göster</span>
              </>
            ) : (
              <>
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Metni Gizle</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleCopyCitation}
            title="Hadis ve kaynağı kopyala"
            className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-stone-500 whitespace-nowrap shrink-0 transition-colors hover:bg-stone-100 hover:text-stone-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                <span className="text-[#14532D] dark:text-emerald-400">Kopyalandı</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Alıntıla</span>
              </>
            )}
          </button>

          {onShare ? (
            <button
              type="button"
              onClick={() => onShare(hadith)}
              title="Metin veya görsel olarak paylaş"
              className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-stone-500 whitespace-nowrap shrink-0 transition-colors hover:bg-stone-100 hover:text-[#14532D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-emerald-400"
            >
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Paylaş</span>
            </button>
          ) : null}

          {onCompare ? (
            <button
              type="button"
              onClick={() => onCompare(hadith)}
              title="Diğer külliyatlardaki varyantlarla karşılaştır"
              className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-stone-500 whitespace-nowrap shrink-0 transition-colors hover:bg-stone-100 hover:text-[#14532D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-emerald-400"
            >
              <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Karşılaştır</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => onToggleBookmark(hadith)}
            aria-pressed={isBookmarked}
            title={isBookmarked ? 'Kütüphanemden çıkar' : 'Kütüphaneme kaydet'}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] ${
              isBookmarked
                ? 'text-[#14532D] bg-[#14532D]/8 dark:text-emerald-400 dark:bg-emerald-950/60'
                : 'text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100'
            }`}
          >
            <Bookmark
              className="h-3.5 w-3.5"
              fill={isBookmarked ? 'currentColor' : 'none'}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">{isBookmarked ? 'Kaydedildi' : 'Kaydet'}</span>
          </button>
        </div>
      </div>

      {/* Optional Web Speech error feedback */}
      {speechError ? (
        <p className="mt-3 text-xs text-red-700 dark:text-red-400">{speechError}</p>
      ) : null}

      {/* Inline Card Memorization Recall Bar & Completion Timer */}
      {hideText ? (
        <div className="mt-4 border border-stone-200/90 bg-[#FAF8F4]/80 px-4 py-3 dark:border-stone-800 dark:bg-[#151412]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Mask Level Selector */}
            <div
              role="group"
              aria-label="Ezber gizleme biçimi"
              className="inline-flex items-center rounded-md border border-stone-200 bg-white p-0.5 dark:border-stone-700 dark:bg-[#1C1B18]"
            >
              {(
                [
                  ['full', 'Tam Gizli'],
                  ['initials', 'İlk Harf'],
                  ['half', '%50 Gizli'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setMaskMode(mode);
                    setRevealedIds(new Set());
                    if (!timerRunning && elapsedMs === 0) {
                      startFreshTimer();
                    }
                  }}
                  className={`rounded px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                    maskMode === mode
                      ? 'bg-[#14532D] text-white dark:bg-emerald-800'
                      : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Completion Timer & Recall Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 border border-stone-200 bg-white px-2.5 py-1 text-xs font-mono tabular-nums text-stone-800 dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-200">
                <Clock
                  className={`h-3.5 w-3.5 ${
                    timerRunning
                      ? 'text-[#14532D] dark:text-emerald-400'
                      : 'text-stone-400 dark:text-stone-500'
                  }`}
                  aria-hidden="true"
                />
                <span>{formatMemorizationDuration(elapsedMs)}</span>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (timerRunning) {
                    pauseTimer();
                  } else {
                    setTimerRunning(true);
                  }
                }}
                aria-label={timerRunning ? 'Sayacı duraklat' : 'Sayacı başlat'}
                className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 whitespace-nowrap shrink-0 transition-colors hover:bg-stone-50 dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-200 dark:hover:bg-stone-800"
              >
                {timerRunning ? (
                  <>
                    <Pause className="h-3 w-3" aria-hidden="true" />
                    <span>Duraklat</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3 w-3" aria-hidden="true" />
                    <span>{elapsedMs > 0 ? 'Devam' : 'Başlat'}</span>
                  </>
                )}
              </button>

              {elapsedMs > 0 ? (
                <button
                  type="button"
                  onClick={resetTimer}
                  title="Süreyi sıfırla"
                  aria-label="Süreyi sıfırla"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-stone-200 bg-white text-stone-500 transition-colors hover:text-stone-900 dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-400 dark:hover:text-stone-100"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                </button>
              ) : null}

              <button
                type="button"
                onPointerDown={() => setPeeking(true)}
                onPointerUp={() => setPeeking(false)}
                onPointerLeave={() => setPeeking(false)}
                onPointerCancel={() => setPeeking(false)}
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') setPeeking(true);
                }}
                onKeyUp={() => setPeeking(false)}
                className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 select-none transition-colors ${
                  peeking
                    ? 'border-[#854D0E] bg-[#854D0E] text-white dark:border-amber-600 dark:bg-amber-700'
                    : 'border-stone-200 bg-white text-stone-700 hover:border-[#854D0E]/40 hover:text-[#854D0E] dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-200 dark:hover:text-amber-400'
                }`}
              >
                <Eye className="h-3 w-3" aria-hidden="true" />
                <span>Göz At</span>
              </button>

              <button
                type="button"
                onClick={handleCompleteRecall}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#14532D] px-3 py-1 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#166534] dark:bg-emerald-800 dark:hover:bg-emerald-700"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tamamladım</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Completion feedback strip after finishing a recall session */}
      {!hideText && completionFeedback ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border border-[#14532D]/25 bg-[#14532D]/[0.04] px-4 py-2.5 text-xs dark:border-emerald-800/60 dark:bg-emerald-950/30">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-stone-700 dark:text-stone-200">
            <Check
              className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400"
              aria-hidden="true"
            />
            <span className="font-semibold text-[#14532D] dark:text-emerald-400">
              Ezber pratiği tamamlandı
            </span>
            <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">
              ·
            </span>
            <span className="tabular-nums">
              Süre: <strong>{formatMemorizationDuration(completionFeedback.durationMs)}</strong>
            </span>
            {completionFeedback.isNewBest && completionRecord && completionRecord.completionCount > 1 ? (
              <>
                <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">
                  ·
                </span>
                <span className="font-medium text-[#854D0E] dark:text-amber-400">
                  Yeni en iyi süre
                </span>
              </>
            ) : null}
          </div>

          <button
            type="button"
            onClick={handleToggleHideText}
            className="text-xs font-semibold text-[#14532D] whitespace-nowrap shrink-0 hover:underline underline-offset-4 dark:text-emerald-400"
          >
            Tekrar Pratik Yap
          </button>
        </div>
      ) : null}

      {/* Hadith Content Area: Hidden Recall Surface vs Masked Tokens vs Normal Prose */}
      {hideText && maskMode === 'full' && !peeking ? (
        <div className="mt-4 border border-dashed border-stone-300/90 bg-[#FAF8F4]/70 px-5 py-7 text-center dark:border-stone-700 dark:bg-[#141311]/70">
          <p className="font-display text-lg font-semibold text-stone-800 dark:text-stone-200">
            Hadis metni ezber pratiği için gizlendi
          </p>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-stone-500 dark:text-stone-400">
            Rivayeti zihninizden okumayı deneyin. Kontrol etmek için “Göz At” butonuna basılı tutabilir veya tamamladığınızda süreyi kaydetmek için “Tamamladım” diyebilirsiniz.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setMaskMode('initials');
                if (!timerRunning && elapsedMs === 0) startFreshTimer();
              }}
              className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 whitespace-nowrap transition-colors hover:border-[#854D0E]/50 hover:text-[#854D0E] dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-200 dark:hover:text-amber-400"
            >
              İlk Harf İpucunu Aç
            </button>
            <button
              type="button"
              onClick={handleToggleHideText}
              className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 whitespace-nowrap transition-colors hover:bg-stone-50 dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-200"
            >
              Metni Göster
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Optional inline Arabic snippet if already loaded */}
          {hadith.textAr ? (
            <p
              lang="ar"
              dir="rtl"
              className="font-arabic mt-4 border-b border-stone-100 pb-4 text-right text-xl leading-[2.05] text-stone-800 dark:border-stone-800/70 dark:text-stone-200"
            >
              {hideText && arTokens
                ? renderMaskedTokens(arTokens.tokens, true)
                : hadith.textAr}
            </p>
          ) : null}

          {/* Turkish Hadith Prose (with Diyanet Hadis Sözlüğü interactive tooltips) */}
          <div className="mt-4 max-w-[74ch]">
            <p className="text-[15.5px] leading-[1.8] text-stone-800 dark:text-stone-200">
              {hideText && trTokens ? (
                renderMaskedTokens(trTokens.tokens, false)
              ) : (
                <GlossaryAnnotatedText
                  text={displayText}
                  highlightQuery={highlightQuery}
                />
              )}
            </p>
          </div>
        </>
      )}

      {/* Footer row: Academic citation, personal best recall time & Reading room action */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
          <span>
            Atıf: <span className="font-medium text-stone-700 dark:text-stone-300">{citation}</span>
          </span>
          {completionRecord ? (
            <>
              <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">
                ·
              </span>
              <span className="tabular-nums text-[#14532D] dark:text-emerald-400">
                Ezberlendi (En iyi: {formatMemorizationDuration(completionRecord.bestDurationMs)} ·{' '}
                {completionRecord.completionCount} tekrar)
              </span>
            </>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-4">
          {onOpenIsnad ? (
            <button
              type="button"
              onClick={() => onOpenIsnad(hadith)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 whitespace-nowrap shrink-0 transition-colors hover:text-[#14532D] hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:text-stone-400 dark:hover:text-emerald-400"
            >
              <Network className="h-3.5 w-3.5" aria-hidden="true" />
              <span>İsnâd Ağı</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => onOpenDetail(hadith)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#14532D] whitespace-nowrap shrink-0 transition-colors hover:text-[#166534] hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:text-emerald-400 dark:hover:text-emerald-300"
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isTruncated ? 'Tam Metin ve Arapçasını Oku' : 'Arapça Metin ve Tahric'}</span>
          </button>
        </div>
      </div>
    </article>
  );
};
