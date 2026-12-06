import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  Bookmark,
  Check,
  Columns2,
  Copy,
  Loader2,
  Network,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { BOOKS_BY_ID, KUTUBI_TISA_BOOKS } from '../data/booksMeta.ts';
import {
  getHadithDetailDirect,
  getHadithVariantsDirect,
  searchHadithsDirect,
} from '../lib/clientApi.ts';
import type {
  BookId,
  HadithRecord,
  HadithVariantMatch,
  HadithVariantsResponse,
  VariantMatchType,
} from '../types/hadith.ts';
import { formatAcademicCitation } from '../utils/formatters.ts';
import { CURATED_MAP_BUNDLES, ComparisonMapPanel } from './ComparisonMapPanel.tsx';

export interface ComparisonAnchor {
  bookId: BookId;
  hadithNumber: number;
  initialHadith?: HadithRecord;
}

interface ComparisonViewProps {
  anchor: ComparisonAnchor | null;
  onSelectAnchor: (anchor: ComparisonAnchor) => void;
  bookmarkedIds: Set<string>;
  onToggleBookmark: (hadith: HadithRecord) => void;
  onOpenDetail: (hadith: HadithRecord) => void;
}

const LANDMARK_COMPARISONS: Array<{
  bookId: BookId;
  hadithNumber: number;
  title: string;
  subtitle: string;
}> = [
  { bookId: 'bukhari', hadithNumber: 1, title: 'Ameller niyetlere göredir', subtitle: 'Buhârî 1 · Müttefekun Aleyh' },
  { bookId: 'tirmidhi', hadithNumber: 1924, title: 'Merhamet edenlere Rahmân merhamet eder', subtitle: 'Tirmizî 1924 · Birr ve Sıla' },
  { bookId: 'ahmad', hadithNumber: 8952, title: 'Güzel ahlakı tamamlamak için gönderildim', subtitle: 'Ahmed b. Hanbel 8952 · Müsned' },
  { bookId: 'bukhari', hadithNumber: 13, title: 'Kardeşi için istediğini istemedikçe', subtitle: 'Buhârî 13 · İman ve Kardeşlik' },
  { bookId: 'ahmad', hadithNumber: 205, title: 'Allah’a gereği gibi tevekkül etseydiniz', subtitle: 'Ahmed b. Hanbel 205 · Tevekkül' },
  { bookId: 'darimi', hadithNumber: 3337, title: 'En hayırlınız Kur’ân’ı öğrenen ve öğretendir', subtitle: 'Dârimî 3337 · Fezâilü’l-Kur’ân' },
];

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function renderHighlightedTerms(text: string, terms: string[], enabled: boolean): React.ReactNode {
  if (!enabled || terms.length === 0) return text;
  const cleanTerms = terms
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !/[\u0621-\u064A]/.test(t));
  if (cleanTerms.length === 0) return text;

  const patterns = cleanTerms.map((t) => {
    const stem = t.length >= 6 ? t.slice(0, 5) : t;
    return `${escapeRegex(stem)}[a-zA-ZçÇğĞıİöÖşŞüÜâîûÂÎÛ']*`;
  });

  const regex = new RegExp(`(${patterns.join('|')})`, 'gi');
  const parts = text.split(regex);
  if (parts.length <= 1) return text;

  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="rounded-xs bg-[#14532D]/14 px-0.5 font-medium text-stone-950 dark:bg-emerald-500/25 dark:text-emerald-100">
        {part}
      </mark>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    ),
  );
}

export const ComparisonView: React.FC<ComparisonViewProps> = ({
  anchor,
  onSelectAnchor,
  bookmarkedIds,
  onToggleBookmark,
  onOpenDetail,
}) => {
  const [variantsData, setVariantsData] = useState<HadithVariantsResponse | null>(null);
  const [loadingVariants, setLoadingVariants] = useState(false);
  const [variantsError, setVariantsError] = useState<string | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [enrichedRightHadith, setEnrichedRightHadith] = useState<HadithRecord | null>(null);
  const [loadingRightDetail, setLoadingRightDetail] = useState(false);
  const [bookFilter, setBookFilter] = useState<BookId | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<VariantMatchType | 'all'>('all');
  const [includeSameBook, setIncludeSameBook] = useState(false);
  const [highlightShared, setHighlightShared] = useState(true);
  const [showArabic, setShowArabic] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [workspaceMode, setWorkspaceMode] = useState<'side-by-side' | 'map'>('side-by-side');
  const [mapSelectedIds, setMapSelectedIds] = useState<string[]>(CURATED_MAP_BUNDLES[0].ids);
  const [mapCustomized, setMapCustomized] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerResults, setPickerResults] = useState<HadithRecord[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);

  useEffect(() => {
    if (!anchor) {
      setVariantsData(null);
      setSelectedVariantId(null);
      setEnrichedRightHadith(null);
      return;
    }

    let cancelled = false;
    setLoadingVariants(true);
    setVariantsError(null);
    setBookFilter('all');
    setTypeFilter('all');

    getHadithVariantsDirect(anchor.bookId, anchor.hadithNumber, includeSameBook)
      .then((data) => {
        if (cancelled) return;
        setVariantsData(data as HadithVariantsResponse);
        setSelectedVariantId(data.variants[0]?.hadith.id ?? null);
      })
      .catch((err) => {
        if (cancelled) return;
        setVariantsError(err instanceof Error ? err.message : 'Varyantlar getirilirken hata oluştu.');
      })
      .finally(() => {
        if (!cancelled) setLoadingVariants(false);
      });

    return () => {
      cancelled = true;
    };
  }, [anchor?.bookId, anchor?.hadithNumber, includeSameBook]);

  const filteredVariants = useMemo(() => {
    const list = variantsData?.variants ?? [];
    return list.filter((v) => {
      if (bookFilter !== 'all' && v.hadith.bookId !== bookFilter) return false;
      if (typeFilter !== 'all' && v.matchType !== typeFilter) return false;
      return true;
    });
  }, [variantsData, bookFilter, typeFilter]);

  const activeVariant: HadithVariantMatch | null = useMemo(() => {
    if (filteredVariants.length === 0) return null;
    return filteredVariants.find((v) => v.hadith.id === selectedVariantId) ?? filteredVariants[0];
  }, [filteredVariants, selectedVariantId]);

  useEffect(() => {
    if (!activeVariant) {
      setEnrichedRightHadith(null);
      return;
    }

    const base = activeVariant.hadith;
    setEnrichedRightHadith(base);

    if (base.textAr) {
      setLoadingRightDetail(false);
      return;
    }

    let cancelled = false;
    setLoadingRightDetail(true);

    getHadithDetailDirect(base.bookId, base.hadithNumber)
      .then((data) => {
        if (!cancelled && data?.hadith) setEnrichedRightHadith(data.hadith);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingRightDetail(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeVariant?.hadith.id]);

  const handlePickerSearch = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    const q = pickerQuery.trim();
    if (!q) return;
    setPickerLoading(true);
    try {
      const data = await searchHadithsDirect(q, 1, 8);
      setPickerResults(data.results);
    } finally {
      setPickerLoading(false);
    }
  }, [pickerQuery]);

  const handleCopy = async (hadith: HadithRecord) => {
    const citation = formatAcademicCitation(hadith);
    try {
      await navigator.clipboard.writeText(`"${hadith.textTr}" (${citation})`);
      setCopiedId(hadith.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {}
  };

  const chooseNewAnchor = (h: HadithRecord) => {
    onSelectAnchor({ bookId: h.bookId, hadithNumber: h.hadithNumber, initialHadith: h });
    setMapCustomized(false);
    setShowPicker(false);
    setPickerQuery('');
    setPickerResults([]);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const anchorQuickLoadIds = useMemo(() => {
    if (!anchor) return undefined;
    const anchorId = `${anchor.bookId}:${anchor.hadithNumber}`;
    const variantIds = (variantsData?.variants ?? []).slice(0, 3).map((v) => v.hadith.id);
    const merged = Array.from(new Set([anchorId, ...variantIds]));
    return merged.length >= 2 ? merged : undefined;
  }, [anchor, variantsData]);

  useEffect(() => {
    if (!mapCustomized && anchorQuickLoadIds && anchorQuickLoadIds.length >= 2) {
      setMapSelectedIds(anchorQuickLoadIds);
    }
  }, [anchorQuickLoadIds, mapCustomized]);

  const handleOpenMapMode = () => {
    if (!mapCustomized && anchorQuickLoadIds && anchorQuickLoadIds.length >= 2) {
      setMapSelectedIds(anchorQuickLoadIds);
    }
    setWorkspaceMode('map');
  };

  const handleChangeMapIds = (nextIds: string[]) => {
    setMapCustomized(true);
    setMapSelectedIds(nextIds);
  };

  const handleToggleVariantInMap = (variantId: string) => {
    const anchorId = anchor ? `${anchor.bookId}:${anchor.hadithNumber}` : null;
    setMapCustomized(true);
    setMapSelectedIds((prev) => {
      if (prev.includes(variantId)) {
        if (prev.length <= 2) return prev;
        return prev.filter((id) => id !== variantId);
      }
      const base = anchorId && !prev.includes(anchorId) ? [anchorId, ...prev] : prev;
      if (base.length >= 6) return base;
      return [...base, variantId];
    });
  };