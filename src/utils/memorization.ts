export type MemorizationStrategy = 'progressive' | 'trailing' | 'initials';
export type MemorizationTarget = 'both' | 'ar' | 'tr';

export interface MemorizationToken {
  id: string;
  raw: string;
  isWord: boolean;
  /** True when the token is hidden at the current hidePercent and not manually revealed */
  isHidden: boolean;
  /** True when the word would be hidden by the level, so we can style manual reveals distinctly */
  isMaskedByLevel: boolean;
  /** Leading punctuation (quotes, parens) kept visible in initials mode */
  leadingPunct: string;
  /** First visible letter (+ Arabic diacritics if present) for initials mode */
  initialCue: string;
  /** Remainder of word masked in initials mode */
  remainder: string;
}

const ARABIC_DIACRITICS_RE = /^[\u064B-\u065F\u0670]/;
const WORD_CHAR_RE = /[\p{L}\p{N}]/u;

/**
 * Deterministic hash in [0, 1) for a word index and shuffle seed.
 * Ensures strictly monotonic progressive hiding: any word hidden at 25%
 * remains hidden at 50%, 75%, and 100%.
 */
function deterministicUnitHash(index: number, seed: number): number {
  let x = ((index + 1) * 2654435761 + (seed + 1) * 1013904223) >>> 0;
  x = ((x ^ (x >>> 16)) * 2246822519) >>> 0;
  x = ((x ^ (x >>> 13)) * 3266489917) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  return (x % 10000) / 10000;
}

/**
 * Splits a word into leading punctuation, first base letter (+ trailing Arabic harakat),
 * and the remainder of the word for First-Letter Cue ("İlk Harf İpucu") mode.
 */
function splitInitialCue(word: string): {
  leadingPunct: string;
  initialCue: string;
  remainder: string;
} {
  let i = 0;
  while (i < word.length && !WORD_CHAR_RE.test(word[i])) {
    i += 1;
  }
  const leadingPunct = word.slice(0, i);
  if (i >= word.length) {
    return { leadingPunct: word, initialCue: '', remainder: '' };
  }

  let cueEnd = i + 1;
  // Keep any Arabic harakat attached to the first letter so vocalized Arabic stays readable
  while (cueEnd < word.length && ARABIC_DIACRITICS_RE.test(word[cueEnd])) {
    cueEnd += 1;
  }

  return {
    leadingPunct,
    initialCue: word.slice(i, cueEnd),
    remainder: word.slice(cueEnd),
  };
}

/**
 * Tokenizes Arabic or Turkish hadith text and determines which words are hidden
 * at a given progressive hide percentage (0–100), strategy, seed, and manual reveals.
 */
export function buildMemorizationTokens(params: {
  text: string;
  prefix: 'ar' | 'tr';
  hidePercent: number;
  strategy: MemorizationStrategy;
  seed: number;
  revealedIds: Set<string>;
  peekingAll: boolean;
}): {
  tokens: MemorizationToken[];
  totalWords: number;
  hiddenWords: number;
  revealedCount: number;
} {
  const { text, prefix, hidePercent, strategy, seed, revealedIds, peekingAll } = params;
  const parts = text.split(/(\s+)/);

  // Collect indices of substantive words (containing at least one letter/digit)
  const wordPartIndices: number[] = [];
  for (let i = 0; i < parts.length; i += 1) {
    const p = parts[i];
    if (p && !/^\s+$/.test(p) && WORD_CHAR_RE.test(p)) {
      wordPartIndices.push(i);
    }
  }

  const totalWords = wordPartIndices.length;
  const targetHideCount = Math.round((totalWords * Math.max(0, Math.min(100, hidePercent))) / 100);

  // Determine exact set of word ordinals masked by the current level + strategy
  const maskedWordOrdinals = new Set<number>();
  if (targetHideCount > 0 && totalWords > 0) {
    if (strategy === 'trailing') {
      // Hide progressively from the end backward, keeping the opening phrase as a recitation cue
      const keepVisibleCount = totalWords - targetHideCount;
      for (let ord = keepVisibleCount; ord < totalWords; ord += 1) {
        maskedWordOrdinals.add(ord);
      }
    } else {
      // Strictly monotonic deterministic rank across all words so increasing hidePercent
      // adds new concealed words without uncovering previously hidden ones.
      const ranked = Array.from({ length: totalWords }, (_, ord) => ({
        ord,
        rank: deterministicUnitHash(ord, seed),
      }));
      ranked.sort((a, b) => a.rank - b.rank);
      for (let k = 0; k < targetHideCount; k += 1) {
        maskedWordOrdinals.add(ranked[k].ord);
      }
    }
  }

  const tokens: MemorizationToken[] = [];
  let wordOrd = 0;
  let hiddenWords = 0;
  let revealedCount = 0;

  for (let i = 0; i < parts.length; i += 1) {
    const raw = parts[i];
    if (!raw) continue;
    const isWord = !/^\s+$/.test(raw) && WORD_CHAR_RE.test(raw);
    const id = `${prefix}-${i}`;

    if (!isWord) {
      tokens.push({
        id,
        raw,
        isWord: false,
        isHidden: false,
        isMaskedByLevel: false,
        leadingPunct: '',
        initialCue: '',
        remainder: '',
      });
      continue;
    }

    const isMaskedByLevel = maskedWordOrdinals.has(wordOrd);
    const manuallyRevealed = revealedIds.has(id);
    const isHidden = isMaskedByLevel && !manuallyRevealed && !peekingAll;

    if (isMaskedByLevel) {
      if (manuallyRevealed) {
        revealedCount += 1;
      } else {
        hiddenWords += 1;
      }
    }

    const { leadingPunct, initialCue, remainder } = splitInitialCue(raw);
    tokens.push({
      id,
      raw,
      isWord: true,
      isHidden,
      isMaskedByLevel,
      leadingPunct,
      initialCue,
      remainder,
    });
    wordOrd += 1;
  }

  return { tokens, totalWords, hiddenWords, revealedCount };
}

export interface MemorizationCompletionRecord {
  hadithId: string;
  completionCount: number;
  lastDurationMs: number;
  bestDurationMs: number;
  lastCompletedAt: string;
}

const MEMORIZATION_STORAGE_KEY = 'kutubi_tisa_memorization_completions_v1';

/**
 * Formats an elapsed duration in milliseconds as MM:SS (or H:MM:SS if >= 1 hour).
 */
export function formatMemorizationDuration(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function loadMemorizationRecords(): Record<string, MemorizationCompletionRecord> {
  try {
    const raw = window.localStorage.getItem(MEMORIZATION_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, MemorizationCompletionRecord>;
  } catch {
    return {};
  }
}

export function persistMemorizationRecords(
  records: Record<string, MemorizationCompletionRecord>,
): void {
  try {
    window.localStorage.setItem(MEMORIZATION_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

