import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  Bookmark,
  BookOpen,
  Check,
  HelpCircle,
  Loader2,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';
import type {
  HadithRecord,
  QuizModeFilter,
  QuizQuestionResponse,
} from '../types/hadith.ts';

interface QuizViewProps {
  bookmarkedIds: Set<string>;
  onToggleBookmark: (hadith: HadithRecord) => void;
  onOpenDetail: (hadith: HadithRecord) => void;
}

type SessionFormat = 'round10' | 'endless';

interface QuizHistoryItem {
  question: QuizQuestionResponse;
  selectedChoiceId: string;
  isCorrect: boolean;
  pointsEarned: number;
  usedHint: boolean;
}

interface PersistedQuizBest {
  bestRoundScore: number;
  bestStreak: number;
  lifetimeAnswered: number;
  lifetimeCorrect: number;
}

const QUIZ_STATS_STORAGE_KEY = 'kutubi_tisa_quiz_stats_v1';
const ROUND_LENGTH = 10;
const CHOICE_LETTERS = ['A', 'B', 'C', 'D'] as const;

function loadPersistedQuizBest(): PersistedQuizBest {
  try {
    const raw = window.localStorage.getItem(QUIZ_STATS_STORAGE_KEY);
    if (!raw) {
      return { bestRoundScore: 0, bestStreak: 0, lifetimeAnswered: 0, lifetimeCorrect: 0 };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedQuizBest>;
    return {
      bestRoundScore: typeof parsed.bestRoundScore === 'number' ? parsed.bestRoundScore : 0,
      bestStreak: typeof parsed.bestStreak === 'number' ? parsed.bestStreak : 0,
      lifetimeAnswered: typeof parsed.lifetimeAnswered === 'number' ? parsed.lifetimeAnswered : 0,
      lifetimeCorrect: typeof parsed.lifetimeCorrect === 'number' ? parsed.lifetimeCorrect : 0,
    };
  } catch {
    return { bestRoundScore: 0, bestStreak: 0, lifetimeAnswered: 0, lifetimeCorrect: 0 };
  }
}

function persistQuizBest(stats: PersistedQuizBest): void {
  try {
    window.localStorage.setItem(QUIZ_STATS_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage errors
  }
}

export const QuizView: React.FC<QuizViewProps> = ({
  bookmarkedIds,
  onToggleBookmark,
  onOpenDetail,
}) => {
  const [mode, setMode] = useState<QuizModeFilter>('mixed');
  const [sessionFormat, setSessionFormat] = useState<SessionFormat>('round10');

  const [question, setQuestion] = useState<QuizQuestionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedChoiceId, setSelectedChoiceId] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(false);

  // Active session scoring state
  const [score, setScore] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestSessionStreak, setBestSessionStreak] = useState(0);
  const [history, setHistory] = useState<QuizHistoryItem[]>([]);
  const [roundFinished, setRoundFinished] = useState(false);

  const [persistedStats, setPersistedStats] = useState<PersistedQuizBest>(() =>
    loadPersistedQuizBest(),
  );

  const seenHadithIdsRef = useRef<string[]>([]);

  const fetchNextQuestion = useCallback(
    async (targetMode: QuizModeFilter, resetSeen = false) => {
      setLoading(true);
      setError(null);
      setSelectedChoiceId(null);
      setShowHint(false);

      if (resetSeen) {
        seenHadithIdsRef.current = [];
      }

      try {
        const params = new URLSearchParams({ mode: targetMode });
        if (seenHadithIdsRef.current.length > 0) {
          params.set('exclude', seenHadithIdsRef.current.slice(-60).join(','));
        }
        const res = await fetch(`/api/quiz/question?${params.toString()}`);
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Soru oluşturulamadı.');
        }
        const q = data as QuizQuestionResponse;
        seenHadithIdsRef.current = [...seenHadithIdsRef.current.slice(-59), q.hadith.id];
        setQuestion(q);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Soru yüklenirken bir hata oluştu.');
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    fetchNextQuestion(mode, true);
  }, [mode, fetchNextQuestion]);

  const startNewRound = (nextFormat: SessionFormat = sessionFormat, nextMode: QuizModeFilter = mode) => {
    setScore(0);
    setAnsweredCount(0);
    setCorrectCount(0);
    setStreak(0);
    setBestSessionStreak(0);
    setHistory([]);
    setRoundFinished(false);
    setSelectedChoiceId(null);
    setShowHint(false);
    if (nextFormat !== sessionFormat) setSessionFormat(nextFormat);
    if (nextMode !== mode) {
      setMode(nextMode);
    } else {
      fetchNextQuestion(nextMode, true);
    }
  };

  const handleSelectChoice = useCallback(
    (choiceId: string) => {
      if (!question || selectedChoiceId !== null) return;
      const isCorrect = choiceId === question.correctChoiceId;
      const nextStreak = isCorrect ? streak + 1 : 0;
      const basePoints = showHint ? 5 : 10;
      const streakBonus = isCorrect && nextStreak >= 3 ? 5 : 0;
      const pointsEarned = isCorrect ? basePoints + streakBonus : 0;

      const nextScore = score + pointsEarned;
      const nextAnswered = answeredCount + 1;
      const nextCorrect = correctCount + (isCorrect ? 1 : 0);
      const nextBestSessionStreak = Math.max(bestSessionStreak, nextStreak);

      setSelectedChoiceId(choiceId);
      setScore(nextScore);
      setAnsweredCount(nextAnswered);
      setCorrectCount(nextCorrect);
      setStreak(nextStreak);
      setBestSessionStreak(nextBestSessionStreak);
      setHistory((prev) => [
        ...prev,
        {
          question,
          selectedChoiceId: choiceId,
          isCorrect,
          pointsEarned,
          usedHint: showHint,
        },
      ]);

      setPersistedStats((prev) => {
        const updated: PersistedQuizBest = {
          bestRoundScore:
            sessionFormat === 'round10' && nextAnswered === ROUND_LENGTH
              ? Math.max(prev.bestRoundScore, nextScore)
              : prev.bestRoundScore,
          bestStreak: Math.max(prev.bestStreak, nextStreak),
          lifetimeAnswered: prev.lifetimeAnswered + 1,
          lifetimeCorrect: prev.lifetimeCorrect + (isCorrect ? 1 : 0),
        };
        persistQuizBest(updated);
        return updated;
      });
    },
    [
      question,
      selectedChoiceId,
      streak,
      showHint,
      score,
      answeredCount,
      correctCount,
      bestSessionStreak,
      sessionFormat,
    ],
  );

  const handleAdvance = useCallback(() => {
    if (sessionFormat === 'round10' && answeredCount >= ROUND_LENGTH) {
      setRoundFinished(true);
      return;
    }
    fetchNextQuestion(mode, false);
  }, [sessionFormat, answeredCount, fetchNextQuestion, mode]);

  // Keyboard shortcuts: 1-4 / A-D to answer, Enter to advance
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (roundFinished || loading || !question) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      if (selectedChoiceId === null) {
        const keyMap: Record<string, number> = {
          '1': 0,
          '2': 1,
          '3': 2,
          '4': 3,
          a: 0,
          b: 1,
          c: 2,
          d: 3,
        };
        const idx = keyMap[e.key.toLowerCase()];
        if (idx !== undefined && question.choices[idx]) {
          e.preventDefault();
          handleSelectChoice(question.choices[idx].id);
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleAdvance();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [roundFinished, loading, question, selectedChoiceId, handleSelectChoice, handleAdvance]);

  const accuracyPct =
    answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;

  const isAnswered = selectedChoiceId !== null;
  const isCurrentCorrect = Boolean(
    question && selectedChoiceId && selectedChoiceId === question.correctChoiceId,
  );
  const currentQuestionNumber = isAnswered ? answeredCount : answeredCount + 1;
  const isBookmarked = question ? bookmarkedIds.has(question.hadith.id) : false;

  return (
    <div className="space-y-8">
      {/* Editorial Header & Mode Controls */}
      <section className="border-b border-stone-200 pb-6 dark:border-stone-800">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium tracking-widest uppercase text-stone-500 dark:text-stone-400">
              Hadis Bilgi Yarışması · Kütüb-i Tis’a
            </p>
            <h1 className="font-display mt-2 text-4xl font-semibold leading-[1.12] text-stone-900 [text-wrap:balance] sm:text-5xl dark:text-stone-100">
              Quiz Modu
            </h1>
            <p className="mt-2.5 max-w-[65ch] text-sm leading-relaxed text-stone-600 dark:text-stone-400">
              Dokuz temel hadis kaynağından rastgele seçilen rivayetlerin hangi kitapta yer aldığını veya hangi sahâbî tarafından nakledildiğini tahmin ederek hadis bilginizi ölçün.
            </p>
          </div>

          <button
            type="button"
            onClick={() => startNewRound(sessionFormat, mode)}
            className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 whitespace-nowrap shrink-0 transition-colors hover:border-[#14532D]/40 hover:text-[#14532D] dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-200 dark:hover:text-emerald-400"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Yeni Tur Başlat</span>
          </button>
        </div>

        {/* Interactive Mode & Format Segmented Controls */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Soru türü"
              className="inline-flex items-center rounded-md border border-stone-200 bg-stone-100/80 p-0.5 dark:border-stone-800 dark:bg-[#1C1B18]"
            >
              {(
                [
                  ['mixed', 'Karma (Kaynak + Râvî)'],
                  ['book', 'Kaynak Eser'],
                  ['narrator', 'Sahâbî Râvî'],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => startNewRound(sessionFormat, m)}
                  className={`rounded px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    mode === m
                      ? 'bg-white text-stone-900 shadow-xs dark:bg-stone-700 dark:text-stone-100'
                      : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div
              role="group"
              aria-label="Oturum biçimi"
              className="inline-flex items-center rounded-md border border-stone-200 bg-stone-100/80 p-0.5 dark:border-stone-800 dark:bg-[#1C1B18]"
            >
              {(
                [
                  ['round10', '10 Soruluk Tur'],
                  ['endless', 'Serbest Çalışma'],
                ] as const
              ).map(([fmt, label]) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => startNewRound(fmt, mode)}
                  className={`rounded px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    sessionFormat === fmt
                      ? 'bg-white text-stone-900 shadow-xs dark:bg-stone-700 dark:text-stone-100'
                      : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <p className="hidden sm:block text-xs text-stone-500 dark:text-stone-400">
            Klavye kısayolu: <span className="font-mono">A–D</span> veya{' '}
            <span className="font-mono">1–4</span> ile seçin,{' '}
            <span className="font-mono">Enter</span> ile ilerleyin
          </p>
        </div>
      </section>

      {/* 4-Metric Hairline Scoreboard Strip */}
      <dl className="grid grid-cols-2 divide-y divide-stone-200/80 border border-stone-200/90 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0 dark:divide-stone-800 dark:border-stone-800 dark:bg-[#1B1A17]">
        <div className="px-5 py-4">
          <dt className="text-xs text-stone-500 dark:text-stone-400">Puan</dt>
          <dd className="font-display mt-1 text-3xl font-semibold tabular-nums text-[#14532D] dark:text-emerald-400">
            {score}
          </dd>
          <p className="mt-0.5 text-[11px] tabular-nums text-stone-500 dark:text-stone-400">
            {persistedStats.bestRoundScore > 0
              ? `En iyi 10’lu tur: ${persistedStats.bestRoundScore}`
              : 'Doğru: +10 · 3+ seri: +5'}
          </p>
        </div>

        <div className="px-5 py-4">
          <dt className="text-xs text-stone-500 dark:text-stone-400">Doğru / Soru</dt>
          <dd className="font-display mt-1 text-3xl font-semibold tabular-nums text-stone-900 dark:text-stone-100">
            {correctCount} / {answeredCount}
          </dd>
          <p className="mt-0.5 text-[11px] tabular-nums text-stone-500 dark:text-stone-400">
            {sessionFormat === 'round10'
              ? `Tur hedefi: ${ROUND_LENGTH} soru`
              : `Toplam kayıt: ${persistedStats.lifetimeAnswered} soru`}
          </p>
        </div>

        <div className="px-5 py-4">
          <dt className="text-xs text-stone-500 dark:text-stone-400">Doğru Serisi</dt>
          <dd className="font-display mt-1 text-3xl font-semibold tabular-nums text-[#854D0E] dark:text-amber-400">
            {streak}
          </dd>
          <p className="mt-0.5 text-[11px] tabular-nums text-stone-500 dark:text-stone-400">
            En uzun seri: {Math.max(bestSessionStreak, persistedStats.bestStreak)}
          </p>
        </div>

        <div className="px-5 py-4">
          <dt className="text-xs text-stone-500 dark:text-stone-400">İsabet Oranı</dt>
          <dd className="font-display mt-1 text-3xl font-semibold tabular-nums text-stone-900 dark:text-stone-100">
            {answeredCount > 0 ? `%${accuracyPct}` : '—'}
          </dd>
          <p className="mt-0.5 text-[11px] tabular-nums text-stone-500 dark:text-stone-400">
            {persistedStats.lifetimeAnswered > 0
              ? `Genel başarı: %${Math.round((persistedStats.lifetimeCorrect / persistedStats.lifetimeAnswered) * 100)}`
              : 'İlk cevabınızla hesaplanır'}
          </p>
        </div>
      </dl>

      {/* Round Completed Summary Screen */}
      {roundFinished ? (
        <section
          aria-label="Tur özeti"
          className="border border-stone-200/90 bg-white p-6 sm:p-8 dark:border-stone-800 dark:bg-[#1B1A17]"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200/80 pb-6 dark:border-stone-800">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium tracking-widest uppercase text-[#14532D] dark:text-emerald-400">
                <Award className="h-4 w-4" aria-hidden="true" />
                <span>10 Soruluk Tur Tamamlandı</span>
              </div>
              <h2 className="font-display mt-2 text-3xl font-semibold text-stone-900 dark:text-stone-100">
                {correctCount} / {ROUND_LENGTH} doğru cevap · {score} puan
              </h2>
              <p className="mt-1.5 text-sm text-stone-600 dark:text-stone-400 tabular-nums">
                İsabet oranı: %{accuracyPct} · Bu turdaki en uzun seri: {bestSessionStreak} · Rekor tur puanı: {persistedStats.bestRoundScore}
              </p>
            </div>

            <button
              type="button"
              onClick={() => startNewRound('round10', mode)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#14532D] px-5 py-2.5 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#166534] dark:bg-emerald-800 dark:hover:bg-emerald-700"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Yeni 10 Soruluk Tur Başlat</span>
            </button>
          </div>

          {/* Compact Review Table of Answered Questions */}
          <div className="mt-6">
            <h3 className="font-display text-xl font-semibold text-stone-900 dark:text-stone-100">
              Soru Değerlendirme Dökümü
            </h3>
            <div className="mt-3 divide-y divide-stone-100 border-t border-b border-stone-200/80 dark:divide-stone-800/80 dark:border-stone-800">
              {history.map((item, index) => {
                const correctChoice = item.question.choices.find(
                  (c) => c.id === item.question.correctChoiceId,
                );
                return (
                  <div
                    key={item.question.questionId}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="tabular-nums font-medium text-stone-400 dark:text-stone-500">
                          {String(index + 1).padStart(2, '0')}.
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            item.isCorrect
                              ? 'text-[#14532D] dark:text-emerald-400'
                              : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          {item.isCorrect ? (
                            <>
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Doğru</span>
                            </>
                          ) : (
                            <>
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Yanlış</span>
                            </>
                          )}
                        </span>
                        <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">
                          ·
                        </span>
                        <span className="font-medium text-stone-800 dark:text-stone-200">
                          {correctChoice?.label}
                        </span>
                        <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">
                          ·
                        </span>
                        <span className="text-stone-500 dark:text-stone-400">
                          {item.question.explanation.citation}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-stone-600 dark:text-stone-400">
                        {item.question.promptTextTr}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenDetail(item.question.hadith)}
                      className="inline-flex items-center gap-1 font-medium text-[#14532D] whitespace-nowrap shrink-0 hover:underline underline-offset-4 dark:text-emerald-400"
                    >
                      <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Hadisi İncele</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      ) : (
        /* Active Quiz Question Workspace */
        <section
          aria-label="Aktif soru"
          className="border border-stone-200/90 bg-white dark:border-stone-800 dark:bg-[#1B1A17]"
        >
          {/* Progress bar for 10-question round */}
          {sessionFormat === 'round10' ? (
            <div className="h-1 w-full bg-stone-100 dark:bg-stone-800">
              <div
                style={{
                  width: `${Math.min(100, (answeredCount / ROUND_LENGTH) * 100)}%`,
                }}
                className="h-full bg-[#14532D] transition-all duration-300 dark:bg-emerald-600"
              />
            </div>
          ) : null}

          {loading ? (
            <div className="flex flex-col items-center justify-center gap-3 px-6 py-20 text-center">
              <Loader2 className="h-6 w-6 animate-spin text-[#14532D] dark:text-emerald-400" />
              <p className="text-sm font-medium text-stone-800 dark:text-stone-200">
                Kütüb-i Tis’a arşivinden yeni soru hazırlanıyor…
              </p>
            </div>
          ) : error || !question ? (
            <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-12">
              <div>
                <p className="text-sm font-medium text-red-800 dark:text-red-300">
                  Soru yüklenemedi
                </p>
                <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                  {error || 'Lütfen tekrar deneyin.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => fetchNextQuestion(mode, false)}
                className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-800 hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tekrar Dene</span>
              </button>
            </div>
          ) : (
            <div className="p-6 sm:p-8">
              {/* Quiet metadata header row */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-4 dark:border-stone-800">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
                  <span className="font-semibold tabular-nums text-stone-800 dark:text-stone-200">
                    Soru {currentQuestionNumber}
                    {sessionFormat === 'round10' ? ` / ${ROUND_LENGTH}` : ''}
                  </span>
                  <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">
                    ·
                  </span>
                  <span className="font-medium text-[#854D0E] dark:text-amber-400">
                    {question.type === 'book' ? 'Kaynak Eser Tahmini' : 'Sahâbî Râvî Tahmini'}
                  </span>
                </div>

                {!isAnswered ? (
                  <button
                    type="button"
                    onClick={() => setShowHint((h) => !h)}
                    aria-expanded={showHint}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 whitespace-nowrap shrink-0 transition-colors hover:text-[#14532D] dark:text-stone-400 dark:hover:text-emerald-400"
                  >
                    <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{showHint ? 'İpucunu Gizle' : 'İpucu Göster (-5 puan)'}</span>
                  </button>
                ) : null}
              </div>

              {/* Question Prompt Title */}
              <h2 className="font-display mt-5 text-2xl font-semibold leading-snug text-stone-900 sm:text-[26px] dark:text-stone-100">
                {question.promptTitle}
              </h2>

              {/* Optional Hint Line */}
              {showHint && !isAnswered ? (
                <p className="mt-3 border border-amber-200/80 bg-amber-50/60 px-4 py-2.5 text-xs text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                  <strong className="font-semibold">İpucu:</strong> {question.hintText}
                </p>
              ) : null}

              {/* Hadith Text Display (Spoiler-Free) */}
              <div className="mt-5 border-t border-b border-stone-200/80 bg-[#FAF8F4]/60 px-5 py-6 dark:border-stone-800 dark:bg-[#141311]/70">
                {question.promptTextAr ? (
                  <p
                    lang="ar"
                    dir="rtl"
                    className="font-arabic mb-4 border-b border-stone-200/70 pb-4 text-right text-xl leading-[2.05] text-stone-900 dark:border-stone-800 dark:text-stone-100"
                  >
                    {question.promptTextAr}
                  </p>
                ) : null}

                <p className="max-w-[70ch] font-display text-xl leading-[1.6] text-stone-900 sm:text-[22px] dark:text-stone-100">
                  “{question.promptTextTr}”
                </p>

                {question.type === 'narrator' && !isAnswered ? (
                  <p className="mt-3 text-[11px] text-stone-500 dark:text-stone-400">
                    Not: Râvî adı ipucu vermemesi için isnâd başlangıcı gizlenmiştir; cevabınızdan sonra tam metin gösterilir.
                  </p>
                ) : null}
              </div>

              {/* Multiple-Choice Grid (A, B, C, D) */}
              <div
                role="radiogroup"
                aria-label="Çoktan seçmeli seçenekler"
                className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2"
              >
                {question.choices.map((choice, idx) => {
                  const letter = CHOICE_LETTERS[idx] ?? String(idx + 1);
                  const isSelected = selectedChoiceId === choice.id;
                  const isCorrectOption = choice.id === question.correctChoiceId;

                  let cardClasses =
                    'border-stone-200/90 bg-white hover:border-[#14532D]/50 hover:bg-[#FAF8F4] dark:border-stone-800 dark:bg-[#1E1D1A] dark:hover:border-emerald-600/60 dark:hover:bg-[#24221E]';
                  let statusLabel: string | null = null;

                  if (isAnswered) {
                    if (isCorrectOption) {
                      cardClasses =
                        'border-[#14532D] bg-[#14532D]/[0.06] dark:border-emerald-500 dark:bg-emerald-950/40';
                      statusLabel = 'Doğru';
                    } else if (isSelected && !isCorrectOption) {
                      cardClasses =
                        'border-red-400 bg-red-50/70 dark:border-red-700 dark:bg-red-950/35';
                      statusLabel = 'Yanlış';
                    } else {
                      cardClasses =
                        'border-stone-200/60 bg-stone-50/50 opacity-60 dark:border-stone-800/60 dark:bg-[#161513]';
                    }
                  }

                  return (
                    <button
                      key={choice.id}
                      type="button"
                      disabled={isAnswered}
                      onClick={() => handleSelectChoice(choice.id)}
                      className={`group flex items-start justify-between gap-3 border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] disabled:cursor-default ${cardClasses}`}
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <span
                          className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center border text-xs font-semibold tabular-nums ${
                            isAnswered && isCorrectOption
                              ? 'border-[#14532D] bg-[#14532D] text-white dark:border-emerald-600 dark:bg-emerald-700'
                              : isAnswered && isSelected && !isCorrectOption
                                ? 'border-red-600 bg-red-600 text-white dark:border-red-700 dark:bg-red-800'
                                : 'border-stone-300 bg-[#FAF8F4] text-stone-700 group-hover:border-[#14532D] group-hover:text-[#14532D] dark:border-stone-700 dark:bg-[#141311] dark:text-stone-300 dark:group-hover:border-emerald-500 dark:group-hover:text-emerald-400'
                          }`}
                        >
                          {letter}
                        </span>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <span className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                              {choice.label}
                            </span>
                            {choice.arabicLabel ? (
                              <span
                                lang="ar"
                                dir="rtl"
                                className="font-arabic text-sm text-[#854D0E] dark:text-amber-400"
                              >
                                {choice.arabicLabel}
                              </span>
                            ) : null}
                          </div>
                          {choice.sublabel ? (
                            <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                              {choice.sublabel}
                            </p>
                          ) : null}
                        </div>
                      </div>

                      {statusLabel ? (
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 text-xs font-semibold ${
                            isCorrectOption
                              ? 'text-[#14532D] dark:text-emerald-400'
                              : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          {isCorrectOption ? (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{statusLabel}</span>
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {/* Post-Answer Scholarly Reveal & Next Action */}
              {isAnswered ? (
                <div className="mt-6 border-t border-stone-200 pt-5 dark:border-stone-800">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1.5">
                      <p
                        className={`inline-flex items-center gap-1.5 text-sm font-semibold ${
                          isCurrentCorrect
                            ? 'text-[#14532D] dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {isCurrentCorrect ? (
                          <>
                            <Check className="h-4 w-4" aria-hidden="true" />
                            <span>
                              Doğru cevap! (+
                              {history[history.length - 1]?.pointsEarned ?? 10} puan)
                            </span>
                          </>
                        ) : (
                          <>
                            <X className="h-4 w-4" aria-hidden="true" />
                            <span>Yanlış cevap · Doğru yanıt işaretlendi.</span>
                          </>
                        )}
                      </p>

                      <p className="text-xs text-stone-600 dark:text-stone-300">
                        <strong className="font-semibold text-stone-900 dark:text-stone-100">
                          Kaynak Atfı:
                        </strong>{' '}
                        {question.explanation.citation}
                        {question.explanation.narratorNameTr ? (
                          <>
                            <span className="mx-2 text-stone-300 dark:text-stone-600">·</span>
                            <strong className="font-semibold text-stone-900 dark:text-stone-100">
                              Sahâbî Râvî:
                            </strong>{' '}
                            {question.explanation.narratorNameTr}
                          </>
                        ) : null}
                      </p>

                      {question.explanation.matnWasTrimmed ? (
                        <p className="mt-2 max-w-[74ch] text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                          <strong className="font-medium text-stone-800 dark:text-stone-200">
                            Tam Rivayet:
                          </strong>{' '}
                          {question.explanation.fullTextTr}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleBookmark(question.hadith)}
                        aria-pressed={isBookmarked}
                        className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                          isBookmarked
                            ? 'border-[#14532D]/40 bg-[#14532D]/8 text-[#14532D] dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400'
                            : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-200'
                        }`}
                      >
                        <Bookmark
                          className="h-3.5 w-3.5"
                          fill={isBookmarked ? 'currentColor' : 'none'}
                          aria-hidden="true"
                        />
                        <span>{isBookmarked ? 'Kaydedildi' : 'Kaydet'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenDetail(question.hadith)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-stone-700 whitespace-nowrap transition-colors hover:border-[#14532D]/40 hover:text-[#14532D] dark:border-stone-700 dark:bg-[#1C1B18] dark:text-stone-200 dark:hover:text-emerald-400"
                      >
                        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Tahric ve Şerh</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleAdvance}
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#14532D] px-4 py-2 text-xs font-medium text-white whitespace-nowrap transition-colors hover:bg-[#166534] dark:bg-emerald-800 dark:hover:bg-emerald-700"
                      >
                        <span>
                          {sessionFormat === 'round10' && answeredCount >= ROUND_LENGTH
                            ? 'Tur Sonucunu Gör'
                            : 'Sonraki Soru'}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
