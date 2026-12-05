import { DIYANET_HADITH_GLOSSARY } from '../data/diyanetHadithGlossary.ts';
import type { DiyanetGlossaryEntry } from '../types/glossary.ts';

export interface GlossaryTextSegment {
  text: string;
  entry?: DiyanetGlossaryEntry;
}

/**
 * Normalizes a Turkish/Ottoman token into a diacritic- and apostrophe-folded
 * lowercase key so words like "kır'at", "vâkı`", "ahâlîsinden", "Makbûl",
 * "Şahadet", "İ‘tikâf" all resolve deterministically.
 */
export function normalizeTurkishGlossaryToken(raw: string): string {
  return raw
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLowerCase()
    .replace(/[âÂ]/g, 'a')
    .replace(/[îÎ]/g, 'i')
    .replace(/[ûÛ]/g, 'u')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ç/g, 'c')
    .replace(/[’‘'ʻ`´ʾʿ]/g, '')
    .trim();
}

/**
 * Suffix whitelist guard for non-exact stems so that Turkish inflectional
 * endings (case, plural, possessive, copula, verbal derivations) match cleanly
 * without false positives on unrelated longer words.
 */
const TURKISH_SUFFIX_PATTERN =
  /^(?:[aeioui]?|l[ae]r|l[ae]r[iu]?|l[ae]r[iu]n|l[ae]r[iu]n[aei]|l[ae]r[iu]nd[ae]n?|l[ae]rd[ae]n?|l[ae]r[ae]|l[ae]rl[ae]|l[iu]|l[iu]k|l[iu]g[iu]?|s[iu]z|c[iu]|c[iu]l[ae]r|c[ae]|d[ae]n?|t[ae]n?|d[iu]r|t[iu]r|l[ae]|yl[ae]|y[aei]|n[iu]n|n[aei]|nd[ae]n?|s[iu]n?|s[iu]n[aei]|s[iu]nd[ae]n?|[iu]m|[iu]n|[iu]m[iu]z|[iu]n[iu]z|[iu]nd[ae]n?|[ae]|y[iu]p|d[iu]k|d[iu]g[iu]?|t[iu]|d[iu]|m[ae]k|m[ae]y[ae]|m[ae]s[iu]|m[ae]d[ae]n|[iu]nc[ae]|[ae]r[ae]k|m[iu]s|m[iu]st[iu]r|[iu]?yor(?:du|dum|sun|uz|lar|sa)?|olun[a-z]*|edil[a-z]*|et[a-z]*|ed[a-z]*)*$/;

interface PhraseRule {
  phraseWords: string[];
  entry: DiyanetGlossaryEntry;
}

interface StemIndex {
  exactMap: Map<string, DiyanetGlossaryEntry>;
  prefixList: Array<{ stem: string; entry: DiyanetGlossaryEntry }>;
  phraseRules: PhraseRule[];
}

let cachedIndex: StemIndex | null = null;

function getOrBuildIndex(): StemIndex {
  if (cachedIndex) return cachedIndex;

  const exactMap = new Map<string, DiyanetGlossaryEntry>();
  const prefixList: Array<{ stem: string; entry: DiyanetGlossaryEntry }> = [];
  const phraseRules: PhraseRule[] = [];

  for (const entry of DIYANET_HADITH_GLOSSARY) {
    if (entry.phrases) {
      for (const phrase of entry.phrases) {
        const words = phrase
          .split(/[\s-]+/)
          .map((w) => normalizeTurkishGlossaryToken(w))
          .filter(Boolean);
        if (words.length >= 2) {
          phraseRules.push({ phraseWords: words, entry });
        }
      }
    }

    if (entry.exactWordOnly) {
      const allExact = new Set<string>([
        ...entry.stems.map(normalizeTurkishGlossaryToken),
        ...(entry.inflections ?? []).map(normalizeTurkishGlossaryToken),
      ]);
      for (const form of allExact) {
        if (form && !exactMap.has(form)) {
          exactMap.set(form, entry);
        }
      }
    } else {
      for (const rawStem of entry.stems) {
        const stem = normalizeTurkishGlossaryToken(rawStem);
        if (!stem) continue;
        if (stem.includes(' ') || stem.includes('-')) {
          const words = stem.split(/[\s-]+/).filter(Boolean);
          if (words.length >= 2) {
            phraseRules.push({ phraseWords: words, entry });
          }
          continue;
        }
        if (!exactMap.has(stem)) {
          exactMap.set(stem, entry);
        }
        prefixList.push({ stem, entry });
      }
    }
  }

  // Prefer longest stems and longest phrases first
  prefixList.sort((a, b) => b.stem.length - a.stem.length);
  phraseRules.sort((a, b) => b.phraseWords.length - a.phraseWords.length);

  cachedIndex = { exactMap, prefixList, phraseRules };
  return cachedIndex;
}

/**
 * Resolves a single word token against the Diyanet Hadis Sözlüğü index.
 */
export function matchSingleGlossaryWord(rawWord: string): DiyanetGlossaryEntry | undefined {
  const norm = normalizeTurkishGlossaryToken(rawWord);
  if (norm.length < 2) return undefined;

  const { exactMap, prefixList } = getOrBuildIndex();
  const exact = exactMap.get(norm);
  if (exact) return exact;

  for (const { stem, entry } of prefixList) {
    if (norm.length < stem.length) continue;
    if (!norm.startsWith(stem)) continue;

    const remainder = norm.slice(stem.length);
    if (!remainder) return entry;

    // Allow common Turkish consonant softening / vowel drop / inflectional suffixes
    if (remainder.length <= 12 && TURKISH_SUFFIX_PATTERN.test(remainder)) {
      return entry;
    }
  }

  return undefined;
}

interface RawToken {
  text: string;
  isWord: boolean;
  norm: string;
}

// Word matcher supporting Turkish letters, circumflexes, and internal apostrophe/ayn marks
const WORD_SPLIT_REGEX =
  /([A-Za-zÇçĞğİıÖöŞşÜüÂâÎîÛû]+(?:[’‘'ʻ`´ʾʿ][A-Za-zÇçĞğİıÖöŞşÜüÂâÎîÛû]+)*)/g;

/**
 * Segments Turkish hadith prose into plain text and clickable Diyanet Hadis
 * Sözlüğü term spans, preserving exact original casing and punctuation.
 */
export function segmentTextWithGlossary(text: string): GlossaryTextSegment[] {
  if (!text) return [];

  const { phraseRules } = getOrBuildIndex();
  const rawParts = text.split(WORD_SPLIT_REGEX);
  const tokens: RawToken[] = [];

  for (let i = 0; i < rawParts.length; i++) {
    const part = rawParts[i];
    if (!part) continue;
    const isWord = i % 2 === 1;
    tokens.push({
      text: part,
      isWord,
      norm: isWord ? normalizeTurkishGlossaryToken(part) : '',
    });
  }

  const segments: GlossaryTextSegment[] = [];
  const pushPlain = (str: string) => {
    if (!str) return;
    const prev = segments[segments.length - 1];
    if (prev && !prev.entry) {
      prev.text += str;
    } else {
      segments.push({ text: str });
    }
  };

  let idx = 0;
  while (idx < tokens.length) {
    const tok = tokens[idx];
    if (!tok.isWord) {
      pushPlain(tok.text);
      idx++;
      continue;
    }

    // 1. Check multi-word phrase rules first (allowing whitespace or hyphen between words)
    let matchedPhrase: { entry: DiyanetGlossaryEntry; endIdx: number } | null = null;
    for (const rule of phraseRules) {
      const firstWord = rule.phraseWords[0];
      if (!tok.norm.startsWith(firstWord)) continue;

      let cursor = idx;
      let ok = true;
      for (let w = 0; w < rule.phraseWords.length; w++) {
        if (cursor >= tokens.length || !tokens[cursor].isWord) {
          ok = false;
          break;
        }
        const expected = rule.phraseWords[w];
        const actual = tokens[cursor].norm;
        const isLast = w === rule.phraseWords.length - 1;
        if (isLast) {
          if (!actual.startsWith(expected)) {
            ok = false;
            break;
          }
        } else if (actual !== expected) {
          ok = false;
          break;
        }

        if (!isLast) {
          const sep = tokens[cursor + 1];
          if (!sep || sep.isWord || !/^[\s-]+$/.test(sep.text)) {
            ok = false;
            break;
          }
          cursor += 2;
        }
      }

      if (ok) {
        matchedPhrase = { entry: rule.entry, endIdx: cursor };
        break;
      }
    }

    if (matchedPhrase) {
      let combined = '';
      for (let k = idx; k <= matchedPhrase.endIdx; k++) {
        combined += tokens[k].text;
      }
      segments.push({ text: combined, entry: matchedPhrase.entry });
      idx = matchedPhrase.endIdx + 1;
      continue;
    }

    // 2. Single-word stem & inflection lookup
    const singleMatch = matchSingleGlossaryWord(tok.text);
    if (singleMatch) {
      segments.push({ text: tok.text, entry: singleMatch });
    } else {
      pushPlain(tok.text);
    }
    idx++;
  }

  return segments;
}

/**
 * Extracts deduplicated glossary entries present in a given hadith text
 * (useful for the "Bu hadisteki kavramlar" counter / quick reference strip).
 */
export function extractUniqueGlossaryEntries(text: string): DiyanetGlossaryEntry[] {
  const seen = new Set<string>();
  const unique: DiyanetGlossaryEntry[] = [];
  for (const seg of segmentTextWithGlossary(text)) {
    if (seg.entry && !seen.has(seg.entry.id)) {
      seen.add(seg.entry.id);
      unique.push(seg.entry);
    }
  }
  return unique;
}
