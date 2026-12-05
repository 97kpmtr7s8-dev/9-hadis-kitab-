import type { HadithRecord, SavedHadithEntry } from '../types/hadith.ts';

const BOOKMARKS_KEY = 'kutubi_tisa_saved_v1';

/**
 * Formats a standard Turkish academic hadith citation:
 * e.g., "Buhârî, Bed’ü’l-Vahy, 1." or "Ahmed b. Hanbel, Müsned, 8952."
 */
export function formatAcademicCitation(hadith: HadithRecord): string {
  const sectionShort = (hadith.sectionNameTr ?? hadith.sectionName ?? '')
    .split('·')[0]
    .split('(')[0]
    .trim();
  if (sectionShort && sectionShort !== 'Genel Bölüm') {
    return `${hadith.citationPrefix}, ${sectionShort}, ${hadith.hadithNumber}.`;
  }
  return `${hadith.citationPrefix}, Hadis No: ${hadith.hadithNumber}.`;
}

export function formatShareBlock(hadith: HadithRecord): string {
  const parts: string[] = [];
  if (hadith.textAr) {
    parts.push(hadith.textAr);
    parts.push('');
  }
  parts.push(hadith.textTr);
  parts.push('');
  parts.push(`Kaynak: ${formatAcademicCitation(hadith)}`);
  return parts.join('\n');
}

/**
 * Splits text into plain and highlighted segments matching Turkish query tokens
 * without relying on raw HTML injection.
 */
export function splitHighlightSegments(
  text: string,
  query: string,
): Array<{ text: string; match: boolean }> {
  const cleanQuery = query.replace(/^["“”']+|["“”']+$/g, '').trim();
  if (!cleanQuery || cleanQuery.length < 2) {
    return [{ text, match: false }];
  }

  const tokens = cleanQuery
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !/^\d+$/.test(t));

  if (tokens.length === 0) {
    return [{ text, match: false }];
  }

  const foldChar = (ch: string): string => {
    switch (ch) {
      case 'İ':
      case 'I':
      case 'ı':
      case 'î':
      case 'Î':
        return '[iİIıîÎ]';
      case 'i':
        return '[iİIıîÎ]';
      case 'a':
      case 'A':
      case 'â':
      case 'Â':
        return '[aAâÂ]';
      case 'u':
      case 'U':
      case 'ü':
      case 'Ü':
      case 'û':
      case 'Û':
        return '[uUüÜûÛ]';
      case 'o':
      case 'O':
      case 'ö':
      case 'Ö':
        return '[oOöÖ]';
      case 's':
      case 'S':
      case 'ş':
      case 'Ş':
        return '[sSşŞ]';
      case 'g':
      case 'G':
      case 'ğ':
      case 'Ğ':
        return '[gGğĞ]';
      case 'c':
      case 'C':
      case 'ç':
      case 'Ç':
        return '[cCçÇ]';
      default:
        return ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
  };

  const patternStr = tokens
    .sort((a, b) => b.length - a.length)
    .map((tok) => Array.from(tok).map(foldChar).join(''))
    .join('|');

  try {
    const regex = new RegExp(`(${patternStr})`, 'gi');
    const parts = text.split(regex);
    return parts
      .filter((p) => p.length > 0)
      .map((part) => ({
        text: part,
        match: new RegExp(`^(${patternStr})$`, 'i').test(part),
      }));
  } catch {
    return [{ text, match: false }];
  }
}

export function loadSavedHadiths(): SavedHadithEntry[] {
  try {
    const raw = window.localStorage.getItem(BOOKMARKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedHadithEntry[]) : [];
  } catch {
    return [];
  }
}

export function persistSavedHadiths(entries: SavedHadithEntry[]): void {
  try {
    window.localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors
  }
}
