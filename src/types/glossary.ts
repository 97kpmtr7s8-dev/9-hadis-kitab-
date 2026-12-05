export type GlossaryDomain =
  | 'Hadis Usûlü'
  | 'Fıkıh ve İbâdet'
  | 'Akaid ve Kelâm'
  | 'Ahlâk ve Tasavvuf'
  | 'Siyer ve Tarih'
  | 'Ölçü ve Gündelik Hayat'
  | 'Klasik Türkçe';

export interface DiyanetGlossaryEntry {
  /** Unique slug identifier */
  id: string;
  /** Canonical headword (Madde başı) */
  term: string;
  /** Arabic script / original root spelling */
  arabicTerm: string;
  /** Etymological root or language note */
  etymology: string;
  /** Thematic classification */
  domain: GlossaryDomain;
  /** Instant concise definition shown prominently in the tooltip */
  shortMeaning: string;
  /** Expanded scholarly Diyanet-style explanation */
  explanation: string;
  /** Optional hadith contextual usage note */
  usageNote?: string;
  /** Cross-referenced term ids or headwords */
  relatedIds?: string[];
  /** Authoritative reference citation */
  sourceRef: string;
  /** Normalized stems for Turkish morphological matching (lowercase, diacritic-folded) */
  stems: string[];
  /** Optional multi-word phrases matched before single words */
  phrases?: string[];
  /** When true, only matches exact whole-word forms (and optional explicit inflections) */
  exactWordOnly?: boolean;
  /** Explicit normalized inflected forms allowed alongside exactWordOnly */
  inflections?: string[];
}
