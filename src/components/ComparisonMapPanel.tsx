import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import {
  BookOpen,
  Grid2x2,
  Layers,
  Loader2,
  Maximize2,
  Network,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { BOOKS_BY_ID } from '../data/booksMeta.ts';
import type {
  ComparisonMapHadithNode,
  ComparisonMapMatchType,
  ComparisonMapPair,
  ComparisonMapResponse,
  ComparisonMapTopicCluster,
  HadithRecord,
  SearchResponse,
} from '../types/hadith.ts';

interface ComparisonMapPanelProps {
  selectedIds: string[];
  onChangeSelectedIds: (nextIds: string[]) => void;
  onOpenDetail: (hadith: HadithRecord) => void;
  anchorQuickLoadIds?: string[];
  anchorQuickLoadLabel?: string;
}

type MapSubView = 'network' | 'matrix' | 'topics';

interface CuratedMapBundle {
  id: string;
  title: string;
  subtitle: string;
  ids: string[];
}

export const CURATED_MAP_BUNDLES: CuratedMapBundle[] = [
  {
    id: 'niyet-dortlu',
    title: 'Ameller Niyetlere Göredir',
    subtitle: 'Buhârî · Müslim · Ebû Dâvûd · Tirmizî (Lafzî paralellik)',
    ids: ['bukhari:1', 'muslim:4763', 'abudawud:2201', 'tirmidhi:1647'],
  },
  {
    id: 'iman-kardeslik',
    title: 'Îmân, Kardeşlik ve İslâm’ın Esasları',
    subtitle: 'Buhârî 13 & 8 · Müslim 81 & 8 (İki küme + ortak konu köprüsü)',
    ids: ['bukhari:13', 'muslim:81', 'bukhari:8', 'muslim:8'],
  },
  {
    id: 'merhamet-sefkat',
    title: 'Merhamet Etmeyene Merhamet Olunmaz',
    subtitle: 'Buhârî 7376 & 5997 · Tirmizî 1922 · Ebû Dâvûd 5218',
    ids: ['bukhari:7376', 'tirmidhi:1922', 'bukhari:5997', 'abudawud:5218'],
  },
  {
    id: 'kuran-ilim',
    title: 'Kur’ân Öğrenimi ve Fazileti',
    subtitle: 'Buhârî 5027 · Dârimî 3337 · Ahmed b. Hanbel 389',
    ids: ['bukhari:5027', 'darimi:3337', 'ahmad:389'],
  },
];

// Harmonious museum-editorial accent colors per hadith slot (H1..H6)
const HADITH_SLOT_PALETTE = [
  { light: '#14532D', dark: '#34D399', softBg: 'bg-[#14532D]/10 dark:bg-emerald-500/15', text: 'text-[#14532D] dark:text-emerald-300' },
  { light: '#854D0E', dark: '#FBBF24', softBg: 'bg-[#854D0E]/10 dark:bg-amber-500/15', text: 'text-[#854D0E] dark:text-amber-300' },
  { light: '#1E3A5F', dark: '#60A5FA', softBg: 'bg-[#1E3A5F]/10 dark:bg-sky-500/15', text: 'text-[#1E3A5F] dark:text-sky-300' },
  { light: '#9A3412', dark: '#FB923C', softBg: 'bg-[#9A3412]/10 dark:bg-orange-500/15', text: 'text-[#9A3412] dark:text-orange-300' },
  { light: '#5B21B6', dark: '#C084FC', softBg: 'bg-[#5B21B6]/10 dark:bg-purple-500/15', text: 'text-[#5B21B6] dark:text-purple-300' },
  { light: '#3F6212', dark: '#A3E635', softBg: 'bg-[#3F6212]/10 dark:bg-lime-500/15', text: 'text-[#3F6212] dark:text-lime-300' },
];

const MATCH_TYPE_META: Record<
  ComparisonMapMatchType,
  { label: string; shortLabel: string; colorClass: string }
> = {
  lafzi: {
    label: 'Lafzî Yakınlık',
    shortLabel: 'Lafzî',
    colorClass: 'text-[#14532D] dark:text-emerald-400',
  },
  manevi: {
    label: 'Ma‘nevî Yakınlık',
    shortLabel: 'Ma‘nevî',
    colorClass: 'text-[#854D0E] dark:text-amber-400',
  },
  'ortak-konu': {
    label: 'Konu Ortaklığı',
    shortLabel: 'Konu',
    colorClass: 'text-sky-800 dark:text-sky-400',
  },
  ayri: {
    label: 'Farklı Bağlam',
    shortLabel: 'Ayrı',
    colorClass: 'text-stone-500 dark:text-stone-400',
  },
};

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function highlightSharedTermsTr(
  text: string,
  terms: string[],
  enabled: boolean,
): React.ReactNode {
  if (!enabled || terms.length === 0) return text;
  const cleanTerms = terms
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !/[\u0621-\u064A]/.test(t));
  if (cleanTerms.length === 0) return text;

  const patterns = cleanTerms.map((t) => {
    const stem = t.length >= 6 ? t.slice(0, 5) : t.length >= 5 ? t.slice(0, 4) : t;
    return `${escapeRegex(stem)}[a-zA-ZçÇğĞıİöÖşŞüÜâîûÂÎÛ']*`;
  });

  const regex = new RegExp(`(${patterns.join('|')})`, 'gi');
  const parts = text.split(regex);
  if (parts.length <= 1) return text;

  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark
        key={idx}
        className="rounded-xs bg-[#14532D]/14 px-0.5 font-medium text-stone-950 dark:bg-emerald-500/25 dark:text-emerald-100"
      >
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    ),
  );
}

function getMatchedByLabel(source: 'bab' | 'metin' | 'karma'): string {
  if (source === 'karma') return 'Bâb + Metin';
  if (source === 'bab') return 'Bâb';
  return 'Metin';
}

interface D3SimNode extends d3.SimulationNodeDatum {
  id: string;
  kind: 'hadith' | 'topic';
  label: string;
  sublabel: string;
  slotIndex?: number;
  topicCluster?: ComparisonMapTopicCluster;
  hadithNode?: ComparisonMapHadithNode;
}

interface D3SimLink extends d3.SimulationLinkDatum<D3SimNode> {
  id: string;
  kind: 'pair' | 'topic-link';
  pair?: ComparisonMapPair;
  topicId?: string;
}

export const ComparisonMapPanel: React.FC<ComparisonMapPanelProps> = ({
  selectedIds,
  onChangeSelectedIds,
  onOpenDetail,
  anchorQuickLoadIds,
  anchorQuickLoadLabel,
}) => {
  const [mapData, setMapData] = useState<ComparisonMapResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [subView, setSubView] = useState<MapSubView>('network');
  const [selectedPairId, setSelectedPairId] = useState<string | null>(null);
  const [focusedHadithId, setFocusedHadithId] = useState<string | null>(null);
  const [focusedTopicId, setFocusedTopicId] = useState<string | null>(null);
  const [focusedSharedTerm, setFocusedSharedTerm] = useState<string | null>(null);

  // Graph display controls
  const [showTopicNodes, setShowTopicNodes] = useState(true);
  const [onlyStrongLinks, setOnlyStrongLinks] = useState(false);
  const [highlightShared, setHighlightShared] = useState(true);
  const [showArabicInInspector, setShowArabicInInspector] = useState(false);

  // Add hadith search
  const [addQuery, setAddQuery] = useState('');
  const [addResults, setAddResults] = useState<HadithRecord[]>([]);
  const [addSearching, setAddSearching] = useState(false);

  // Dark mode detection for SVG styling
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark'),
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const observer = new MutationObserver(() => {
      setIsDark(document.documentElement.classList.contains('dark'));
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, []);

  // Fetch comparison map whenever selectedIds changes (requires >= 2)
  const idsKey = useMemo(() => selectedIds.join(','), [selectedIds]);

  useEffect(() => {
    if (selectedIds.length < 2) {
      setMapData(null);
      setError(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetch(`/api/compare/map?ids=${encodeURIComponent(idsKey)}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || 'Karşılaştırma haritası oluşturulamadı.');
        }
        return res.json() as Promise<ComparisonMapResponse>;
      })
      .then((data) => {
        setMapData(data);
        setFocusedHadithId(null);
        setFocusedTopicId(null);
        setFocusedSharedTerm(null);
        // Auto-select the strongest pair (prefer strongest text pair, fallback to first)
        const defaultPairId =
          data.summary.strongestTextPairId ?? data.pairs[0]?.id ?? null;
        setSelectedPairId((prev) =>
          prev && data.pairs.some((p) => p.id === prev) ? prev : defaultPairId,
        );
      })
      .catch((err) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        setError(
          err instanceof Error
            ? err.message
            : 'Karşılaştırma haritası yüklenirken bir hata oluştu.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [idsKey, selectedIds.length]);

  // Debounced search to add hadiths to map
  useEffect(() => {
    const trimmed = addQuery.trim();
    if (trimmed.length < 2) {
      setAddResults([]);
      return;
    }

    const timer = window.setTimeout(() => {
      setAddSearching(true);
      fetch(`/api/search?q=${encodeURIComponent(trimmed)}&pageSize=6`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data: SearchResponse | null) => {
          setAddResults(data?.results ?? []);
        })
        .catch(() => {
          setAddResults([]);
        })
        .finally(() => setAddSearching(false));
    }, 240);

    return () => window.clearTimeout(timer);
  }, [addQuery]);

  const handleAddHadith = useCallback(
    (id: string) => {
      if (selectedIds.includes(id) || selectedIds.length >= 6) return;
      onChangeSelectedIds([...selectedIds, id]);
      setAddQuery('');
      setAddResults([]);
    },
    [selectedIds, onChangeSelectedIds],
  );

  const handleRemoveHadith = useCallback(
    (id: string) => {
      if (selectedIds.length <= 2) return;
      onChangeSelectedIds(selectedIds.filter((item) => item !== id));
    },
    [selectedIds, onChangeSelectedIds],
  );

  // Lookup maps
  const hadithById = useMemo(() => {
    const map = new Map<string, ComparisonMapHadithNode>();
    for (const h of mapData?.hadiths ?? []) {
      map.set(h.id, h);
    }
    return map;
  }, [mapData]);

  const pairLookup = useMemo(() => {
    const map = new Map<string, ComparisonMapPair>();
    for (const p of mapData?.pairs ?? []) {
      map.set(`${p.sourceId}__${p.targetId}`, p);
      map.set(`${p.targetId}__${p.sourceId}`, p);
    }
    return map;
  }, [mapData]);

  const activePair = useMemo(() => {
    if (!mapData || mapData.pairs.length === 0) return null;
    return mapData.pairs.find((p) => p.id === selectedPairId) ?? mapData.pairs[0];
  }, [mapData, selectedPairId]);

  const activePairSource = activePair ? hadithById.get(activePair.sourceId) ?? null : null;
  const activePairTarget = activePair ? hadithById.get(activePair.targetId) ?? null : null;

  const focusedTopic = useMemo(() => {
    if (!focusedTopicId || !mapData) return null;
    return mapData.topicClusters.find((c) => c.topicId === focusedTopicId) ?? null;
  }, [focusedTopicId, mapData]);

  // ==================== D3 INTERACTIVE NETWORK GRAPH ====================
  const graphContainerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const zoomBehaviorRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const [graphWidth, setGraphWidth] = useState(820);
  const [tooltip, setTooltip] = useState<{
    x: number;
    y: number;
    title: string;
    subtitle: string;
    detail?: string;
  } | null>(null);

  useEffect(() => {
    const el = graphContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect?.width;
      if (w && w > 240) {
        setGraphWidth(Math.round(w));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [subView, mapData]);

  useEffect(() => {
    if (subView !== 'network' || !mapData || !svgRef.current) return;

    const svgEl = svgRef.current;
    const width = Math.max(360, graphWidth);
    const height = width < 580 ? 440 : 490;
    const cx = width / 2;
    const cy = height / 2;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();
    svg.attr('viewBox', `0 0 ${width} ${height}`);

    // Shared topics shown as bridge nodes (prefer topics shared by 2+, plus top 2 single-hadith topics if none shared)
    const sharedTopicClusters = mapData.topicClusters.filter((c) => c.hadithIds.length >= 2);
    const displayedTopics = showTopicNodes
      ? (sharedTopicClusters.length > 0
          ? sharedTopicClusters.slice(0, 7)
          : mapData.topicClusters.slice(0, 4))
      : [];

    // Build nodes with clean symmetric radial starting positions
    const hadithRadius = Math.min(width, height) * (displayedTopics.length > 0 ? 0.34 : 0.3);
    const topicRadius = Math.min(width, height) * 0.14;

    const simNodes: D3SimNode[] = [];
    mapData.hadiths.forEach((h, i) => {
      const angle = (i / mapData.hadiths.length) * Math.PI * 2 - Math.PI / 2;
      simNodes.push({
        id: h.id,
        kind: 'hadith',
        label: h.shortLabel,
        sublabel: `H${i + 1}`,
        slotIndex: i,
        hadithNode: h,
        x: cx + Math.cos(angle) * hadithRadius,
        y: cy + Math.sin(angle) * hadithRadius,
      });
    });

    displayedTopics.forEach((topic, i) => {
      const angle = (i / Math.max(1, displayedTopics.length)) * Math.PI * 2 + Math.PI / 6;
      const r = displayedTopics.length === 1 ? 0 : topicRadius;
      simNodes.push({
        id: `topic:${topic.topicId}`,
        kind: 'topic',
        label: topic.title,
        sublabel: `${topic.hadithIds.length}/${mapData.hadiths.length}`,
        topicCluster: topic,
        x: cx + Math.cos(angle) * r,
        y: cy + Math.sin(angle) * r,
      });
    });

    // Build links
    const simLinks: D3SimLink[] = [];
    for (const pair of mapData.pairs) {
      const isWeak = pair.textSimilarityPct < 15 && pair.topicSimilarityPct < 25;
      if (onlyStrongLinks && isWeak) continue;
      simLinks.push({
        id: pair.id,
        kind: 'pair',
        source: pair.sourceId,
        target: pair.targetId,
        pair,
      });
    }

    for (const topic of displayedTopics) {
      for (const hId of topic.hadithIds) {
        simLinks.push({
          id: `tlink:${topic.topicId}:${hId}`,
          kind: 'topic-link',
          source: `topic:${topic.topicId}`,
          target: hId,
          topicId: topic.topicId,
        });
      }
    }

    const rootG = svg.append('g').attr('class', 'map-root');

    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.55, 2.4])
      .on('zoom', (event) => {
        rootG.attr('transform', event.transform.toString());
      });
    zoomBehaviorRef.current = zoom;
    svg.call(zoom);

    // Subtle concentric archival guide circle
    rootG
      .append('circle')
      .attr('cx', cx)
      .attr('cy', cy)
      .attr('r', hadithRadius)
      .attr('fill', 'none')
      .attr('stroke', isDark ? 'rgba(168,162,158,0.12)' : 'rgba(120,113,108,0.13)')
      .attr('stroke-dasharray', '3 5')
      .attr('pointer-events', 'none');

    // Layers
    const topicLinkLayer = rootG.append('g').attr('class', 'topic-links');
    const pairLinkLayer = rootG.append('g').attr('class', 'pair-links');
    const pairLabelLayer = rootG.append('g').attr('class', 'pair-labels');
    const nodeLayer = rootG.append('g').attr('class', 'nodes');

    const getPairStrokeColor = (pair: ComparisonMapPair, isSelected: boolean) => {
      if (isSelected) return isDark ? '#34D399' : '#14532D';
      if (pair.matchType === 'lafzi') return isDark ? '#10B981' : '#14532D';
      if (pair.matchType === 'manevi') return isDark ? '#F59E0B' : '#854D0E';
      if (pair.matchType === 'ortak-konu') return isDark ? '#38BDF8' : '#0369A1';
      return isDark ? '#57534E' : '#A8A29E';
    };

    const getPairStrokeWidth = (pair: ComparisonMapPair, isSelected: boolean) => {
      const base =
        pair.textSimilarityPct >= 65
          ? 4.2
          : pair.textSimilarityPct >= 40
            ? 3.1
            : pair.textSimilarityPct >= 20
              ? 2.1
              : 1.4;
      return isSelected ? base + 1.4 : base;
    };

    const topicLinksData = simLinks.filter((l) => l.kind === 'topic-link');
    const pairLinksData = simLinks.filter((l) => l.kind === 'pair');

    // Draw hadith-to-topic dashed bridge lines
    const topicLinkSel = topicLinkLayer
      .selectAll<SVGLineElement, D3SimLink>('line')
      .data(topicLinksData, (d) => d.id)
      .join('line')
      .attr('stroke', (d) =>
        focusedTopicId && d.topicId === focusedTopicId
          ? isDark
            ? '#FBBF24'
            : '#854D0E'
          : isDark
            ? 'rgba(214,211,209,0.22)'
            : 'rgba(120,113,108,0.28)',
      )
      .attr('stroke-width', (d) => (focusedTopicId && d.topicId === focusedTopicId ? 2.2 : 1.2))
      .attr('stroke-dasharray', '4 4');

    // Draw pairwise hadith-to-hadith curved similarity arcs
    const pairLinkSel = pairLinkLayer
      .selectAll<SVGPathElement, D3SimLink>('path')
      .data(pairLinksData, (d) => d.id)
      .join('path')
      .attr('fill', 'none')
      .attr('cursor', 'pointer')
      .attr('stroke', (d) =>
        d.pair ? getPairStrokeColor(d.pair, d.pair.id === selectedPairId) : '#A8A29E',
      )
      .attr('stroke-width', (d) =>
        d.pair ? getPairStrokeWidth(d.pair, d.pair.id === selectedPairId) : 1.5,
      )
      .attr('stroke-dasharray', (d) => {
        if (!d.pair) return null;
        if (d.pair.matchType === 'ayri') return '3 4';
        if (d.pair.matchType === 'ortak-konu') return '6 3';
        return null;
      })
      .attr('stroke-opacity', (d) => {
        if (!d.pair) return 0.5;
        if (d.pair.id === selectedPairId) return 0.95;
        if (focusedHadithId) {
          return d.pair.sourceId === focusedHadithId || d.pair.targetId === focusedHadithId
            ? 0.9
            : 0.16;
        }
        if (focusedTopicId) return 0.2;
        return d.pair.matchType === 'ayri' ? 0.4 : 0.78;
      })
      .on('click', (event, d) => {
        event.stopPropagation();
        if (d.pair) {
          setSelectedPairId(d.pair.id);
          setFocusedTopicId(null);
        }
      })
      .on('mouseenter', (event, d) => {
        if (!d.pair || !graphContainerRef.current) return;
        const rect = graphContainerRef.current.getBoundingClientRect();
        const src = hadithById.get(d.pair.sourceId);
        const tgt = hadithById.get(d.pair.targetId);
        setTooltip({
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
          title: `${src?.shortLabel ?? ''} ↔ ${tgt?.shortLabel ?? ''}`,
          subtitle: `Metin: %${d.pair.textSimilarityPct} · Konu: %${d.pair.topicSimilarityPct} (${MATCH_TYPE_META[d.pair.matchType].label})`,
          detail:
            d.pair.sharedTermsTr.length > 0
              ? `Ortak: ${d.pair.sharedTermsTr.slice(0, 5).join(', ')}`
              : d.pair.sharedTopicTitles.length > 0
                ? `Ortak Konu: ${d.pair.sharedTopicTitles.slice(0, 2).join(', ')}`
                : 'Karşılaştırmak için tıklayın',
        });
      })
      .on('mousemove', (event) => {
        if (!graphContainerRef.current) return;
        const rect = graphContainerRef.current.getBoundingClientRect();
        setTooltip((prev) =>
          prev
            ? {
                ...prev,
                x: event.clientX - rect.left,
                y: event.clientY - rect.top,
              }
            : null,
        );
      })
      .on('mouseleave', () => setTooltip(null));

    // Edge percentage labels at arc midpoints
    const pairLabelSel = pairLabelLayer
      .selectAll<SVGGElement, D3SimLink>('g')
      .data(pairLinksData, (d) => d.id)
      .join('g')
      .attr('cursor', 'pointer')
      .attr('opacity', (d) => {
        if (!d.pair) return 0;
        if (d.pair.id === selectedPairId) return 1;
        if (focusedHadithId) {
          return d.pair.sourceId === focusedHadithId || d.pair.targetId === focusedHadithId
            ? 1
            : 0.15;
        }
        if (focusedTopicId) return 0.2;
        return d.pair.textSimilarityPct >= 15 || d.pair.topicSimilarityPct >= 30 ? 0.94 : 0.55;
      })
      .on('click', (event, d) => {
        event.stopPropagation();
        if (d.pair) {
          setSelectedPairId(d.pair.id);
          setFocusedTopicId(null);
        }
      });

    pairLabelSel
      .append('rect')
      .attr('x', -20)
      .attr('y', -10)
      .attr('width', 40)
      .attr('height', 20)
      .attr('rx', 2)
      .attr('fill', (d) =>
        d.pair?.id === selectedPairId
          ? isDark
            ? '#064E3B'
            : '#14532D'
          : isDark
            ? '#1B1A17'
            : '#FAF8F4',
      )
      .attr('stroke', (d) =>
        d.pair?.id === selectedPairId
          ? isDark
            ? '#34D399'
            : '#14532D'
          : isDark
            ? '#44403C'
            : '#D6D3D1',
      )
      .attr('stroke-width', 1);

    pairLabelSel
      .append('text')
      .attr('text-anchor', 'middle')
      .attr('dominant-baseline', 'central')
      .attr('font-size', '10.5px')
      .attr('font-weight', '600')
      .attr('font-variant-numeric', 'tabular-nums')
      .attr('fill', (d) => {
        if (d.pair?.id === selectedPairId) return '#FAF8F4';
        if (d.pair?.matchType === 'lafzi') return isDark ? '#34D399' : '#14532D';
        if (d.pair?.matchType === 'manevi') return isDark ? '#FBBF24' : '#854D0E';
        return isDark ? '#D6D3D1' : '#57534E';
      })
      .text((d) => {
        if (!d.pair) return '';
        return d.pair.textSimilarityPct > 0
          ? `%${d.pair.textSimilarityPct}`
          : `K:%${d.pair.topicSimilarityPct}`;
      });

    // Draw Nodes (Hadith cards & Topic diamonds)
    const nodeSel = nodeLayer
      .selectAll<SVGGElement, D3SimNode>('g')
      .data(simNodes, (d) => d.id)
      .join('g')
      .attr('cursor', 'grab');

    // Topic Nodes
    const topicNodesSel = nodeSel.filter((d) => d.kind === 'topic');
    topicNodesSel
      .append('rect')
      .attr('x', -14)
      .attr('y', -14)
      .attr('width', 28)
      .attr('height', 28)
      .attr('transform', 'rotate(45)')
      .attr('rx', 2)
      .attr('fill', (d) => {
        const active = d.topicCluster?.topicId === focusedTopicId;
        if (active) return isDark ? '#78350F' : '#854D0E';
        return isDark ? '#25221C' : '#F5F0E4';
      })
      .attr('stroke', (d) => {
        const active = d.topicCluster?.topicId === focusedTopicId;
        if (active) return isDark ? '#FBBF24' : '#854D0E';
        return isDark ? '#A16207' : '#854D0E';
      })
      .attr('stroke-width', (d) => (d.topicCluster?.topicId === focusedTopicId ? 2.2 : 1.4));

    topicNodesSel
      .append('text')
      .attr('text-anchor', 'middle')
      .attr('dominant-baseline', 'central')
      .attr('font-size', '9.5px')
      .attr('font-weight', '700')
      .attr('font-variant-numeric', 'tabular-nums')
      .attr('fill', (d) =>
        d.topicCluster?.topicId === focusedTopicId
          ? '#FAF8F4'
          : isDark
            ? '#FDE68A'
            : '#854D0E',
      )
      .text((d) => d.sublabel);

    topicNodesSel
      .append('text')
      .attr('y', 29)
      .attr('text-anchor', 'middle')
      .attr('font-size', '10.5px')
      .attr('font-weight', '600')
      .attr('fill', isDark ? '#E7E5E4' : '#44403C')
      .text((d) => (d.label.length > 22 ? `${d.label.slice(0, 21)}…` : d.label));

    // Hadith Nodes (Elevated Archival Medallion)
    const hadithNodesSel = nodeSel.filter((d) => d.kind === 'hadith');

    hadithNodesSel
      .append('circle')
      .attr('r', 31)
      .attr('fill', (d) => {
        const isHighlightedByTopic =
          focusedTopicId &&
          d.hadithNode?.topics.some((t) => t.subCategoryId === focusedTopicId);
        const isInSelectedPair =
          activePair && (activePair.sourceId === d.id || activePair.targetId === d.id);
        if (isHighlightedByTopic || d.id === focusedHadithId || isInSelectedPair) {
          return isDark ? '#1F2420' : '#FFFFFF';
        }
        return isDark ? '#1B1A17' : '#FAF8F4';
      })
      .attr('stroke', (d) => {
        const slot = HADITH_SLOT_PALETTE[(d.slotIndex ?? 0) % HADITH_SLOT_PALETTE.length];
        return isDark ? slot.dark : slot.light;
      })
      .attr('stroke-width', (d) => {
        const isInSelectedPair =
          activePair && (activePair.sourceId === d.id || activePair.targetId === d.id);
        return d.id === focusedHadithId || isInSelectedPair ? 3 : 2;
      });

    // Subtle inner archival hairline ring
    hadithNodesSel
      .append('circle')
      .attr('r', 26)
      .attr('fill', 'none')
      .attr('stroke', (d) => {
        const slot = HADITH_SLOT_PALETTE[(d.slotIndex ?? 0) % HADITH_SLOT_PALETTE.length];
        return isDark ? slot.dark : slot.light;
      })
      .attr('stroke-opacity', 0.25)
      .attr('stroke-width', 1);

    // Slot index (H1..H6)
    hadithNodesSel
      .append('text')
      .attr('y', -6)
      .attr('text-anchor', 'middle')
      .attr('font-size', '11px')
      .attr('font-weight', '700')
      .attr('letter-spacing', '0.06em')
      .attr('fill', (d) => {
        const slot = HADITH_SLOT_PALETTE[(d.slotIndex ?? 0) % HADITH_SLOT_PALETTE.length];
        return isDark ? slot.dark : slot.light;
      })
      .text((d) => d.sublabel);

    // Hadith number inside circle
    hadithNodesSel
      .append('text')
      .attr('y', 10)
      .attr('text-anchor', 'middle')
      .attr('font-size', '10.5px')
      .attr('font-weight', '600')
      .attr('font-variant-numeric', 'tabular-nums')
      .attr('fill', isDark ? '#E7E5E4' : '#292524')
      .text((d) => `#${d.hadithNode?.hadithNumber ?? ''}`);

    // Book short title underneath hadith node
    hadithNodesSel
      .append('text')
      .attr('y', 45)
      .attr('text-anchor', 'middle')
      .attr('font-size', '11.5px')
      .attr('font-weight', '600')
      .attr('fill', isDark ? '#F5F5F4' : '#1C1917')
      .text((d) => d.hadithNode?.bookShortTitle ?? d.label);

    // Dim unrelated nodes when a topic is focused
    nodeSel.attr('opacity', (d) => {
      if (!focusedTopicId) return 1;
      if (d.kind === 'topic') {
        return d.topicCluster?.topicId === focusedTopicId ? 1 : 0.25;
      }
      const hasTopic = d.hadithNode?.topics.some((t) => t.subCategoryId === focusedTopicId);
      return hasTopic ? 1 : 0.28;
    });

    // Click and hover handlers on nodes
    nodeSel
      .on('click', (event, d) => {
        event.stopPropagation();
        if (d.kind === 'topic' && d.topicCluster) {
          setFocusedHadithId(null);
          setFocusedTopicId((prev) =>
            prev === d.topicCluster!.topicId ? null : d.topicCluster!.topicId,
          );
        } else if (d.kind === 'hadith') {
          setFocusedTopicId(null);
          setFocusedHadithId((prev) => (prev === d.id ? null : d.id));
        }
      })
      .on('mouseenter', (event, d) => {
        if (!graphContainerRef.current) return;
        const rect = graphContainerRef.current.getBoundingClientRect();
        if (d.kind === 'hadith' && d.hadithNode) {
          setTooltip({
            x: event.clientX - rect.left,
            y: event.clientY - rect.top,
            title: `${d.sublabel} · ${d.hadithNode.citation}`,
            subtitle:
              d.hadithNode.topics.length > 0
                ? `Konular: ${d.hadithNode.topics
                    .slice(0, 3)
                    .map((t) => t.subCategoryTitle)
                    .join(' · ')}`
                : 'Sınıflandırılmış alt başlık yok',
            detail: `${d.hadithNode.hadith.textTr.slice(0, 110)}…`,
          });
        } else if (d.kind === 'topic' && d.topicCluster) {
          setTooltip({
            x: event.clientX - rect.left,
            y: event.clientY - rect.top,
            title: `${d.topicCluster.title} (${d.topicCluster.mainCategoryTitle})`,
            subtitle: `${d.topicCluster.hadithIds.length} / ${mapData.hadiths.length} hadisle eşleşiyor (%${d.topicCluster.coveragePct})`,
            detail: 'İlgili hadisleri vurgulamak için tıklayın',
          });
        }
      })
      .on('mousemove', (event) => {
        if (!graphContainerRef.current) return;
        const rect = graphContainerRef.current.getBoundingClientRect();
        setTooltip((prev) =>
          prev
            ? {
                ...prev,
                x: event.clientX - rect.left,
                y: event.clientY - rect.top,
              }
            : null,
        );
      })
      .on('mouseleave', () => setTooltip(null));

    svg.on('click', () => {
      setFocusedHadithId(null);
      setFocusedTopicId(null);
    });

    // Force simulation: gentle, crisp equilibrium
    const simulation = d3
      .forceSimulation<D3SimNode>(simNodes)
      .force(
        'link',
        d3
          .forceLink<D3SimNode, D3SimLink>(simLinks)
          .id((d) => d.id)
          .distance((l) => {
            if (l.kind === 'topic-link') return 115;
            const sim = l.pair?.textSimilarityPct ?? 0;
            // Closer hadiths pull slightly closer, weak pairs stay cleanly separated
            return Math.max(145, 255 - sim * 1.1);
          })
          .strength((l) => (l.kind === 'topic-link' ? 0.16 : 0.12)),
      )
      .force(
        'charge',
        d3.forceManyBody<D3SimNode>().strength((d) => (d.kind === 'hadith' ? -420 : -190)),
      )
      .force('center', d3.forceCenter(cx, cy))
      .force(
        'collision',
        d3.forceCollide<D3SimNode>().radius((d) => (d.kind === 'hadith' ? 56 : 42)),
      )
      .alphaDecay(0.045);

    const drag = d3
      .drag<SVGGElement, D3SimNode>()
      .on('start', (event, d) => {
        if (!event.active) simulation.alphaTarget(0.25).restart();
        d.fx = d.x;
        d.fy = d.y;
      })
      .on('drag', (event, d) => {
        d.fx = event.x;
        d.fy = event.y;
      })
      .on('end', (event, d) => {
        if (!event.active) simulation.alphaTarget(0);
        d.fx = null;
        d.fy = null;
      });

    nodeSel.call(drag);

    function computeCurve(d: D3SimLink) {
      const s = d.source as D3SimNode;
      const t = d.target as D3SimNode;
      const sx = s.x ?? cx;
      const sy = s.y ?? cy;
      const tx = t.x ?? cx;
      const ty = t.y ?? cy;
      const dx = tx - sx;
      const dy = ty - sy;
      const dist = Math.hypot(dx, dy) || 1;
      // Gentle outward bend so multi-hadith chords never collide at the center
      const mx = (sx + tx) / 2;
      const my = (sy + ty) / 2;
      const nx = -dy / dist;
      const ny = dx / dist;
      const bend = Math.min(34, dist * 0.12);
      const qx = mx + nx * bend;
      const qy = my + ny * bend;
      // Point at t = 0.5 on quadratic Bezier
      const labelX = 0.25 * sx + 0.5 * qx + 0.25 * tx;
      const labelY = 0.25 * sy + 0.5 * qy + 0.25 * ty;
      return {
        path: `M ${sx} ${sy} Q ${qx} ${qy} ${tx} ${ty}`,
        labelX,
        labelY,
      };
    }

    simulation.on('tick', () => {
      topicLinkSel
        .attr('x1', (d) => (d.source as D3SimNode).x ?? cx)
        .attr('y1', (d) => (d.source as D3SimNode).y ?? cy)
        .attr('x2', (d) => (d.target as D3SimNode).x ?? cx)
        .attr('y2', (d) => (d.target as D3SimNode).y ?? cy);

      pairLinkSel.attr('d', (d) => computeCurve(d).path);

      pairLabelSel.attr('transform', (d) => {
        const pt = computeCurve(d);
        return `translate(${pt.labelX}, ${pt.labelY})`;
      });

      nodeSel.attr('transform', (d) => `translate(${d.x ?? cx}, ${d.y ?? cy})`);
    });

    return () => {
      simulation.stop();
    };
  }, [
    subView,
    mapData,
    graphWidth,
    isDark,
    showTopicNodes,
    onlyStrongLinks,
    selectedPairId,
    focusedHadithId,
    focusedTopicId,
    activePair,
    hadithById,
  ]);

  const handleZoom = (factor: number) => {
    if (!svgRef.current || !zoomBehaviorRef.current) return;
    d3.select(svgRef.current).transition().duration(220).call(zoomBehaviorRef.current.scaleBy, factor);
  };

  const handleResetZoom = () => {
    if (!svgRef.current || !zoomBehaviorRef.current) return;
    d3.select(svgRef.current)
      .transition()
      .duration(260)
      .call(zoomBehaviorRef.current.transform, d3.zoomIdentity);
  };

  const commonTopics = useMemo(
    () => (mapData?.topicClusters ?? []).filter((c) => c.hadithIds.length >= 2),
    [mapData],
  );
  const uniqueTopics = useMemo(
    () => (mapData?.topicClusters ?? []).filter((c) => c.hadithIds.length === 1),
    [mapData],
  );

  return (
    <div className="space-y-6">
      {/* ==================== TOP SELECTION & CONTROL TRAY ==================== */}
      <section className="border border-stone-200/90 bg-white dark:border-stone-800 dark:bg-[#1B1A17]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200/80 px-5 py-3.5 dark:border-stone-800">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#854D0E] dark:text-amber-400">
              Çoklu Hadis Mukâyese Haritası · {selectedIds.length} / 6 Hadis
            </p>
            <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
              İki ila altı hadisin lafzî metin benzerliklerini ve Kütüb-i Tis’a konu kesişimlerini tek haritada kıyaslayın.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {anchorQuickLoadIds && anchorQuickLoadIds.length >= 2 ? (
              <button
                type="button"
                onClick={() => onChangeSelectedIds(anchorQuickLoadIds.slice(0, 6))}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border border-[#14532D]/35 bg-[#14532D]/[0.06] px-3 py-1.5 text-xs font-semibold text-[#14532D] transition-colors hover:bg-[#14532D]/12 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{anchorQuickLoadLabel || 'Referans + Varyantları Yükle'}</span>
              </button>
            ) : null}
          </div>
        </div>

        {/* Selected Hadiths Strip */}
        <div className="grid grid-cols-1 divide-y divide-stone-200/70 border-b border-stone-200/80 sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-3 dark:divide-stone-800 dark:border-stone-800">
          {(mapData?.hadiths ?? []).map((node, idx) => {
            const slot = HADITH_SLOT_PALETTE[idx % HADITH_SLOT_PALETTE.length];
            const isHighlightedByTerm =
              focusedSharedTerm &&
              mapData?.sharedTerms.some(
                (t) => t.term === focusedSharedTerm && t.hadithIds.includes(node.id),
              );
            return (
              <div
                key={node.id}
                className={`flex items-start justify-between gap-3 px-4 py-3 transition-colors ${
                  isHighlightedByTerm
                    ? 'bg-[#14532D]/[0.06] dark:bg-emerald-950/35'
                    : ''
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex h-5 w-7 shrink-0 items-center justify-center text-[11px] font-bold tabular-nums ${slot.softBg} ${slot.text}`}
                    >
                      H{idx + 1}
                    </span>
                    <span className="truncate text-xs font-semibold text-stone-900 dark:text-stone-100">
                      {node.citation}
                    </span>
                  </div>
                  <p className="line-clamp-2 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                    {node.hadith.textTr}
                  </p>
                  {node.topics.length > 0 ? (
                    <p className="truncate text-[11px] text-stone-500 dark:text-stone-400">
                      {node.topics
                        .slice(0, 2)
                        .map((t) => t.subCategoryTitle)
                        .join(' · ')}
                    </p>
                  ) : null}
                </div>

                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenDetail(node.hadith)}
                    title="Hadis detayını aç"
                    className="text-[11px] font-medium text-[#14532D] hover:underline dark:text-emerald-400"
                  >
                    Detay
                  </button>
                  {selectedIds.length > 2 ? (
                    <button
                      type="button"
                      onClick={() => handleRemoveHadith(node.id)}
                      title="Haritadan çıkar"
                      className="inline-flex items-center gap-0.5 text-[11px] text-stone-400 hover:text-red-600 dark:text-stone-500 dark:hover:text-red-400"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Çıkar</span>
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}

          {loading && !mapData ? (
            <div className="col-span-full flex items-center justify-center gap-2 py-8 text-xs text-stone-500 dark:text-stone-400">
              <Loader2 className="h-4 w-4 animate-spin text-[#14532D] dark:text-emerald-400" />
              <span>Seçilen hadisler karşılaştırılıyor…</span>
            </div>
          ) : null}
        </div>

        {/* Add Hadith Inline Search + Curated Preset Strip */}
        <div className="grid grid-cols-1 gap-4 px-5 py-4 lg:grid-cols-12">
          <div className="relative lg:col-span-5">
            <label className="sr-only" htmlFor="comparison-map-add-input">
              Haritaya hadis ekle
            </label>
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-3 h-4 w-4 text-stone-400" />
              <input
                id="comparison-map-add-input"
                type="text"
                value={addQuery}
                disabled={selectedIds.length >= 6}
                onChange={(e) => setAddQuery(e.target.value)}
                placeholder={
                  selectedIds.length >= 6
                    ? 'Maksimum 6 hadise ulaşıldı'
                    : 'Haritaya hadis ekle (ör. Buhârî 54, merhamet, sadaka)…'
                }
                className="w-full border border-stone-300 bg-[#FAF8F4] py-2 pl-9 pr-8 text-xs text-stone-900 placeholder:text-stone-400 focus:border-[#14532D] focus:outline-none disabled:opacity-60 dark:border-stone-700 dark:bg-[#141311] dark:text-stone-100 dark:focus:border-emerald-500"
              />
              {addSearching ? (
                <Loader2 className="absolute right-2.5 h-3.5 w-3.5 animate-spin text-stone-400" />
              ) : addQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    setAddQuery('');
                    setAddResults([]);
                  }}
                  aria-label="Aramayı temizle"
                  className="absolute right-2.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>

            {addResults.length > 0 ? (
              <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-72 divide-y divide-stone-200/80 overflow-y-auto border border-stone-200 bg-white shadow-lg dark:divide-stone-800 dark:border-stone-700 dark:bg-[#1B1A17]">
                {addResults.map((item) => {
                  const alreadyAdded = selectedIds.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={alreadyAdded || selectedIds.length >= 6}
                      onClick={() => handleAddHadith(item.id)}
                      className="flex w-full items-start justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-stone-800/60"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[#14532D] dark:text-emerald-400">
                          {BOOKS_BY_ID[item.bookId]?.shortTitle ?? item.bookTitle}, #{item.hadithNumber}
                          {item.sectionNameTr ? ` · ${item.sectionNameTr}` : ''}
                        </p>
                        <p className="mt-0.5 line-clamp-1 text-xs text-stone-600 dark:text-stone-300">
                          {item.textTr}
                        </p>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-stone-600 dark:text-stone-300">
                        <Plus className="h-3 w-3" />
                        {alreadyAdded ? 'Eklendi' : 'Ekle'}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          {/* Curated Quick Bundles */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 lg:col-span-7 lg:justify-end">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-stone-400 dark:text-stone-500">
              Örnek Setler:
            </span>
            {CURATED_MAP_BUNDLES.map((bundle) => {
              const isCurrent = bundle.ids.join(',') === idsKey;
              return (
                <button
                  key={bundle.id}
                  type="button"
                  onClick={() => onChangeSelectedIds(bundle.ids)}
                  title={bundle.subtitle}
                  className={`whitespace-nowrap text-xs transition-colors ${
                    isCurrent
                      ? 'font-semibold text-[#14532D] underline underline-offset-4 dark:text-emerald-400'
                      : 'text-stone-600 hover:text-stone-950 dark:text-stone-400 dark:hover:text-stone-100'
                  }`}
                >
                  {bundle.title}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {error ? (
        <div className="border border-red-200 bg-red-50/70 px-5 py-4 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      ) : null}

      {/* ==================== SUMMARY METRICS & VIEW SWITCHER ==================== */}
      {mapData ? (
        <>
          <section className="grid grid-cols-2 divide-y divide-stone-200/80 border border-stone-200/90 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0 dark:divide-stone-800 dark:border-stone-800 dark:bg-[#1B1A17]">
            <div className="px-5 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-stone-500 dark:text-stone-400">
                Ort. Metin Benzerliği
              </p>
              <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-[#14532D] dark:text-emerald-400">
                %{mapData.summary.avgTextSimilarityPct}
              </p>
            </div>
            <div className="px-5 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-stone-500 dark:text-stone-400">
                Ort. Konu Eşleşmesi
              </p>
              <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-[#854D0E] dark:text-amber-400">
                %{mapData.summary.avgTopicSimilarityPct}
              </p>
            </div>
            <div className="px-5 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-stone-500 dark:text-stone-400">
                Ortak Konu Kesişimi
              </p>
              <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                {mapData.summary.commonTopicsCount}
                <span className="ml-1 text-sm font-normal text-stone-400 dark:text-stone-500">
                  / {mapData.summary.totalTopicsCount}
                </span>
              </p>
            </div>
            <div className="px-5 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-stone-500 dark:text-stone-400">
                Ortak Kavramlar
              </p>
              <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                {mapData.summary.sharedTermsCount}
                <span className="ml-1 text-xs font-normal text-stone-400 dark:text-stone-500">
                  ({mapData.summary.pairCount} çift)
                </span>
              </p>
            </div>
          </section>

          {/* ==================== VISUALIZATION WORKSPACE ==================== */}
          <section className="border border-stone-200/90 bg-white dark:border-stone-800 dark:bg-[#1B1A17]">
            {/* Workspace Mode Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200/80 px-5 py-3 dark:border-stone-800">
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: 'network', label: 'İlişki Ağı', icon: Network },
                    { id: 'matrix', label: 'Benzerlik Matrisi', icon: Grid2x2 },
                    { id: 'topics', label: 'Konu Örtüşmesi', icon: Layers },
                  ] as const
                ).map(({ id, label, icon: Icon }) => {
                  const active = subView === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSubView(id)}
                      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-[#14532D] bg-[#14532D] text-[#FAF8F4] dark:border-emerald-500 dark:bg-emerald-600 dark:text-stone-950'
                          : 'border-transparent text-stone-600 hover:border-stone-200 hover:text-stone-950 dark:text-stone-400 dark:hover:border-stone-700 dark:hover:text-stone-100'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              {subView === 'network' ? (
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-stone-600 dark:text-stone-400">
                    <input
                      type="checkbox"
                      checked={showTopicNodes}
                      onChange={(e) => setShowTopicNodes(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[#14532D]"
                    />
                    <span className="whitespace-nowrap">Konu düğümleri</span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-stone-600 dark:text-stone-400">
                    <input
                      type="checkbox"
                      checked={onlyStrongLinks}
                      onChange={(e) => setOnlyStrongLinks(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[#14532D]"
                    />
                    <span className="whitespace-nowrap">Yalnızca belirgin bağlar</span>
                  </label>
                  <div className="flex items-center border border-stone-200 dark:border-stone-700">
                    <button
                      type="button"
                      onClick={() => handleZoom(1.22)}
                      title="Yakınlaştır"
                      className="p-1.5 text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
                    >
                      <ZoomIn className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleZoom(0.82)}
                      title="Uzaklaştır"
                      className="border-x border-stone-200 p-1.5 text-stone-600 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
                    >
                      <ZoomOut className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleResetZoom}
                      title="Görünümü sıfırla"
                      className="p-1.5 text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ) : null}
            </div>

            {/* SUB-VIEW 1: D3 INTERACTIVE NETWORK GRAPH */}
            {subView === 'network' ? (
              <div className="relative">
                {focusedTopic ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/80 bg-amber-50/60 px-5 py-2.5 text-xs dark:border-amber-900/40 dark:bg-amber-950/25">
                    <div className="text-stone-800 dark:text-stone-200">
                      <span className="font-semibold text-[#854D0E] dark:text-amber-300">
                        Seçili Konu Köprüsü: {focusedTopic.title}
                      </span>{' '}
                      <span className="text-stone-500 dark:text-stone-400">
                        ({focusedTopic.mainCategoryTitle}) ·{' '}
                        {focusedTopic.hadithIds
                          .map((id) => {
                            const h = hadithById.get(id);
                            return h ? `H${h.index + 1} (${h.shortLabel})` : id;
                          })
                          .join(' · ')}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFocusedTopicId(null)}
                      className="text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
                    >
                      Vurguyu kaldır
                    </button>
                  </div>
                ) : null}

                <div
                  ref={graphContainerRef}
                  className="relative min-h-[440px] w-full overflow-hidden bg-[#FAF8F4]/70 dark:bg-[#141311]/75"
                >
                  <svg
                    ref={svgRef}
                    className="block h-[440px] w-full select-none sm:h-[490px]"
                    role="img"
                    aria-label="Çoklu hadis metin benzerliği ve konu eşleşmesi haritası"
                  />

                  {tooltip ? (
                    <div
                      className="pointer-events-none absolute z-20 max-w-xs border border-stone-300 bg-white/95 px-3 py-2 text-xs shadow-md backdrop-blur-xs dark:border-stone-700 dark:bg-[#1B1A17]/95"
                      style={{
                        left: Math.min(Math.max(12, tooltip.x + 14), Math.max(12, graphWidth - 260)),
                        top: Math.max(12, tooltip.y - 12),
                      }}
                    >
                      <p className="font-semibold text-stone-900 dark:text-stone-100">
                        {tooltip.title}
                      </p>
                      <p className="mt-0.5 text-[11px] font-medium text-[#14532D] dark:text-emerald-400">
                        {tooltip.subtitle}
                      </p>
                      {tooltip.detail ? (
                        <p className="mt-1 line-clamp-2 text-[11px] text-stone-500 dark:text-stone-400">
                          {tooltip.detail}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {/* Archival Legend Footer */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200/80 px-5 py-2.5 text-[11px] text-stone-500 dark:border-stone-800 dark:text-stone-400">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="inline-block h-[3px] w-5 bg-[#14532D] dark:bg-emerald-400" />
                      Lafzî Yakınlık
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="inline-block h-[2.5px] w-5 bg-[#854D0E] dark:bg-amber-400" />
                      Ma‘nevî Yakınlık
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="inline-block h-0 w-5 border-t-2 border-dashed border-sky-700 dark:border-sky-400" />
                      Konu Ortaklığı
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="inline-block h-2.5 w-2.5 rotate-45 border border-[#854D0E] bg-[#F5F0E4] dark:border-amber-400 dark:bg-amber-950/60" />
                      Konu Düğümü
                    </span>
                  </div>
                  <span>
                    İncelemek için bağ yüzdesine veya konu düğümüne tıklayın · Düğümleri sürükleyebilirsiniz
                  </span>
                </div>
              </div>
            ) : null}

            {/* SUB-VIEW 2: INTERACTIVE N×N SIMILARITY HEATMAP MATRIX */}
            {subView === 'matrix' ? (
              <div className="overflow-x-auto p-5">
                <p className="mb-4 text-xs text-stone-500 dark:text-stone-400">
                  Her hücre iki hadis arasındaki <strong className="font-semibold text-stone-800 dark:text-stone-200">metin benzerliğini (%)</strong> ve{' '}
                  <strong className="font-semibold text-stone-800 dark:text-stone-200">konu eşleşmesini (%)</strong> gösterir. Ayrıntılı metin kıyaslaması için herhangi bir hücreye tıklayın.
                </p>

                <table className="w-full min-w-[520px] border-collapse text-xs">
                  <thead>
                    <tr>
                      <th className="w-40 border border-stone-200 bg-[#FAF8F4] px-3 py-2.5 text-left font-semibold text-stone-600 dark:border-stone-800 dark:bg-[#141311] dark:text-stone-300">
                        Hadis Çifti
                      </th>
                      {mapData.hadiths.map((col, cIdx) => {
                        const slot = HADITH_SLOT_PALETTE[cIdx % HADITH_SLOT_PALETTE.length];
                        return (
                          <th
                            key={col.id}
                            className="border border-stone-200 bg-[#FAF8F4] px-3 py-2.5 text-center dark:border-stone-800 dark:bg-[#141311]"
                          >
                            <div className={`text-[11px] font-bold ${slot.text}`}>H{cIdx + 1}</div>
                            <div className="mt-0.5 font-medium text-stone-700 dark:text-stone-300">
                              {col.shortLabel}
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {mapData.hadiths.map((row, rIdx) => {
                      const slot = HADITH_SLOT_PALETTE[rIdx % HADITH_SLOT_PALETTE.length];
                      return (
                        <tr key={row.id}>
                          <th className="border border-stone-200 bg-[#FAF8F4] px-3 py-3 text-left dark:border-stone-800 dark:bg-[#141311]">
                            <span className={`font-bold ${slot.text}`}>H{rIdx + 1}</span>
                            <span className="mx-1.5 text-stone-300 dark:text-stone-600">·</span>
                            <span className="font-semibold text-stone-800 dark:text-stone-200">
                              {row.shortLabel}
                            </span>
                          </th>
                          {mapData.hadiths.map((col, cIdx) => {
                            if (rIdx === cIdx) {
                              return (
                                <td
                                  key={col.id}
                                  className="border border-stone-200 bg-stone-100/70 px-3 py-3 text-center text-stone-400 dark:border-stone-800 dark:bg-stone-900/50 dark:text-stone-600"
                                >
                                  —
                                </td>
                              );
                            }

                            const pair = pairLookup.get(`${row.id}__${col.id}`);
                            if (!pair) return <td key={col.id} className="border border-stone-200 dark:border-stone-800" />;
                            const isSelected = activePair?.id === pair.id;
                            const heatBg =
                              pair.textSimilarityPct >= 55
                                ? 'bg-[#14532D]/16 dark:bg-emerald-500/22'
                                : pair.textSimilarityPct >= 30
                                  ? 'bg-[#14532D]/9 dark:bg-emerald-500/12'
                                  : pair.topicSimilarityPct >= 45
                                    ? 'bg-[#854D0E]/11 dark:bg-amber-500/14'
                                    : 'bg-white dark:bg-[#1B1A17]';

                            return (
                              <td
                                key={col.id}
                                className={`border border-stone-200 p-0 dark:border-stone-800 ${heatBg}`}
                              >
                                <button
                                  type="button"
                                  onClick={() => setSelectedPairId(pair.id)}
                                  className={`flex h-full w-full flex-col items-center justify-center gap-0.5 px-2.5 py-2.5 transition-colors hover:bg-[#14532D]/12 dark:hover:bg-emerald-500/20 ${
                                    isSelected
                                      ? 'ring-2 ring-inset ring-[#14532D] dark:ring-emerald-400'
                                      : ''
                                  }`}
                                >
                                  <span className="text-sm font-bold tabular-nums text-stone-950 dark:text-stone-50">
                                    %{pair.textSimilarityPct}
                                  </span>
                                  <span className="text-[10.5px] tabular-nums text-stone-600 dark:text-stone-400">
                                    Konu %{pair.topicSimilarityPct}
                                  </span>
                                  <span
                                    className={`text-[10px] font-semibold ${MATCH_TYPE_META[pair.matchType].colorClass}`}
                                  >
                                    {MATCH_TYPE_META[pair.matchType].shortLabel}
                                  </span>
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : null}

            {/* SUB-VIEW 3: TOPIC COVERAGE CROSS-TAB & SHARED VOCABULARY */}
            {subView === 'topics' ? (
              <div className="space-y-6 p-5">
                {mapData.topicClusters.length === 0 ? (
                  <p className="py-6 text-center text-sm text-stone-500 dark:text-stone-400">
                    Seçilen hadisler için sınıflandırılmış konu eşleşmesi bulunamadı.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[560px] border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-stone-200 bg-[#FAF8F4] dark:border-stone-800 dark:bg-[#141311]">
                          <th className="px-3 py-2.5 text-left font-semibold text-stone-700 dark:text-stone-300">
                            Kütüb-i Tis’a Konu Başlığı
                          </th>
                          {mapData.hadiths.map((h, idx) => {
                            const slot = HADITH_SLOT_PALETTE[idx % HADITH_SLOT_PALETTE.length];
                            return (
                              <th
                                key={h.id}
                                className="px-2.5 py-2.5 text-center font-semibold text-stone-700 dark:text-stone-300"
                              >
                                <span className={`block text-[11px] font-bold ${slot.text}`}>
                                  H{idx + 1}
                                </span>
                                <span className="text-[11px] font-normal text-stone-500 dark:text-stone-400">
                                  {h.shortLabel}
                                </span>
                              </th>
                            );
                          })}
                          <th className="px-3 py-2.5 text-right font-semibold text-stone-700 dark:text-stone-300">
                            Kapsam
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-200/70 dark:divide-stone-800">
                        {[...commonTopics, ...uniqueTopics].map((cluster) => {
                          const isCommon = cluster.hadithIds.length >= 2;
                          return (
                            <tr
                              key={cluster.topicId}
                              className={
                                isCommon
                                  ? 'bg-[#14532D]/[0.03] dark:bg-emerald-950/20'
                                  : ''
                              }
                            >
                              <td className="px-3 py-2.5">
                                <div className="flex flex-wrap items-baseline gap-x-2">
                                  <span className="font-semibold text-stone-900 dark:text-stone-100">
                                    {cluster.title}
                                  </span>
                                  <span className="text-[11px] text-stone-500 dark:text-stone-400">
                                    {cluster.mainCategoryTitle}
                                  </span>
                                  {isCommon ? (
                                    <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#14532D] dark:text-emerald-400">
                                      · Ortak
                                    </span>
                                  ) : null}
                                </div>
                              </td>
                              {mapData.hadiths.map((h) => {
                                const detail = cluster.matchDetails[h.id];
                                if (!detail) {
                                  return (
                                    <td
                                      key={h.id}
                                      className="px-2.5 py-2.5 text-center text-stone-300 dark:text-stone-700"
                                    >
                                      ·
                                    </td>
                                  );
                                }
                                const strengthPct = Math.min(100, Math.round((detail.score / 110) * 100));
                                return (
                                  <td key={h.id} className="px-2.5 py-2.5 text-center">
                                    <div className="mx-auto flex w-16 flex-col items-center gap-1">
                                      <div className="h-1.5 w-full bg-stone-200 dark:bg-stone-800">
                                        <div
                                          className={`h-full ${
                                            isCommon
                                              ? 'bg-[#14532D] dark:bg-emerald-400'
                                              : 'bg-[#854D0E] dark:bg-amber-400'
                                          }`}
                                          style={{ width: `${Math.max(22, strengthPct)}%` }}
                                        />
                                      </div>
                                      <span className="text-[10px] text-stone-500 dark:text-stone-400">
                                        {getMatchedByLabel(detail.matchedBy)}
                                      </span>
                                    </div>
                                  </td>
                                );
                              })}
                              <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-stone-700 dark:text-stone-300">
                                {cluster.hadithIds.length}/{mapData.hadiths.length}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Shared Vocabulary Strip */}
                {mapData.sharedTerms.length > 0 ? (
                  <div className="border-t border-stone-200/80 pt-4 dark:border-stone-800">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-stone-600 dark:text-stone-400">
                        Birden Fazla Hadiste Geçen Ortak Kavramlar
                      </h3>
                      {focusedSharedTerm ? (
                        <button
                          type="button"
                          onClick={() => setFocusedSharedTerm(null)}
                          className="text-[11px] text-stone-500 hover:underline dark:text-stone-400"
                        >
                          Seçimi temizle
                        </button>
                      ) : (
                        <span className="text-[11px] text-stone-400 dark:text-stone-500">
                          Hangi hadislerde geçtiğini üst şeritte vurgulamak için kavrama tıklayın
                        </span>
                      )}
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-baseline gap-x-4 gap-y-1.5 text-xs">
                      {mapData.sharedTerms.map((item) => {
                        const isActive = focusedSharedTerm === item.term;
                        return (
                          <button
                            key={`${item.lang}:${item.term}`}
                            type="button"
                            onClick={() =>
                              setFocusedSharedTerm((prev) =>
                                prev === item.term ? null : item.term,
                              )
                            }
                            className={`transition-colors ${
                              item.lang === 'ar' ? 'font-arabic text-sm' : ''
                            } ${
                              isActive
                                ? 'font-semibold text-[#14532D] underline underline-offset-4 dark:text-emerald-400'
                                : 'text-stone-700 hover:text-[#14532D] dark:text-stone-300 dark:hover:text-emerald-300'
                            }`}
                          >
                            {item.term}{' '}
                            <span className="font-sans text-[10.5px] tabular-nums text-stone-400 dark:text-stone-500">
                              ({item.hadithIds.length}/{mapData.hadiths.length})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>

          {/* ==================== SELECTED PAIR DETAILED INSPECTOR ==================== */}
          {activePair && activePairSource && activePairTarget ? (
            <section className="border border-stone-200/90 bg-white dark:border-stone-800 dark:bg-[#1B1A17]">
              {/* Inspector Header & Pair Selector */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200/80 px-5 py-3.5 dark:border-stone-800">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#854D0E] dark:text-amber-400">
                    İkili Kıyaslama İncelemesi
                  </p>
                  <h3 className="mt-0.5 font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
                    H{activePairSource.index + 1} ({activePairSource.shortLabel}) ↔ H
                    {activePairTarget.index + 1} ({activePairTarget.shortLabel})
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs">
                  {mapData.pairs.length > 1 ? (
                    <select
                      aria-label="İncelenecek hadis çifti"
                      value={activePair.id}
                      onChange={(e) => setSelectedPairId(e.target.value)}
                      className="border border-stone-300 bg-[#FAF8F4] px-2.5 py-1.5 text-xs font-medium text-stone-800 focus:border-[#14532D] focus:outline-none dark:border-stone-700 dark:bg-[#141311] dark:text-stone-200"
                    >
                      {mapData.pairs.map((p) => {
                        const s = hadithById.get(p.sourceId);
                        const t = hadithById.get(p.targetId);
                        return (
                          <option key={p.id} value={p.id}>
                            H{(s?.index ?? 0) + 1} {s?.shortLabel} ↔ H{(t?.index ?? 0) + 1}{' '}
                            {t?.shortLabel} (Metin %{p.textSimilarityPct} · Konu %
                            {p.topicSimilarityPct})
                          </option>
                        );
                      })}
                    </select>
                  ) : null}

                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-stone-600 dark:text-stone-400">
                    <input
                      type="checkbox"
                      checked={highlightShared}
                      onChange={(e) => setHighlightShared(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[#14532D]"
                    />
                    <span>Ortak kelimeleri vurgula</span>
                  </label>

                  {activePairSource.hadith.textAr || activePairTarget.hadith.textAr ? (
                    <button
                      type="button"
                      onClick={() => setShowArabicInInspector((v) => !v)}
                      className="inline-flex items-center gap-1 font-medium text-stone-600 hover:text-stone-950 dark:text-stone-400 dark:hover:text-stone-100"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                      <span>{showArabicInInspector ? 'Arapça Gizle' : 'Arapça Metin'}</span>
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Dual Similarity Progress Bars & Shared Signals */}
              <div className="grid grid-cols-1 gap-4 border-b border-stone-200/80 bg-[#FAF8F4]/70 px-5 py-4 md:grid-cols-2 dark:border-stone-800 dark:bg-[#141311]/70">
                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-stone-700 dark:text-stone-300">
                        Metin Benzerliği (Lafzî / Kök)
                      </span>
                      <span className="font-semibold tabular-nums text-[#14532D] dark:text-emerald-400">
                        %{activePair.textSimilarityPct}
                        {activePair.textSimilarityTrPct > 0 && activePair.textSimilarityArPct > 0
                          ? ` (TR %${activePair.textSimilarityTrPct} · AR %${activePair.textSimilarityArPct})`
                          : ''}
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full bg-stone-200 dark:bg-stone-800">
                      <div
                        className="h-full bg-[#14532D] transition-all dark:bg-emerald-400"
                        style={{ width: `${activePair.textSimilarityPct}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-stone-700 dark:text-stone-300">
                        Konu Eşleşmesi (Kütüb-i Tis’a Tasnifi)
                      </span>
                      <span className="font-semibold tabular-nums text-[#854D0E] dark:text-amber-400">
                        %{activePair.topicSimilarityPct}
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full bg-stone-200 dark:bg-stone-800">
                      <div
                        className="h-full bg-[#854D0E] transition-all dark:bg-amber-400"
                        style={{ width: `${activePair.topicSimilarityPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <p>
                    <span className="font-semibold text-stone-500 dark:text-stone-400">
                      Yakınlık Türü:{' '}
                    </span>
                    <span
                      className={`font-semibold ${MATCH_TYPE_META[activePair.matchType].colorClass}`}
                    >
                      {MATCH_TYPE_META[activePair.matchType].label}
                    </span>
                  </p>
                  <p className="text-stone-700 dark:text-stone-300">
                    <span className="font-semibold text-stone-500 dark:text-stone-400">
                      Ortak Konular:{' '}
                    </span>
                    {activePair.sharedTopicTitles.length > 0
                      ? activePair.sharedTopicTitles.join(' · ')
                      : activePair.sharedMainCategoryTitles.length > 0
                        ? `${activePair.sharedMainCategoryTitles.join(' · ')} (Ana başlık)`
                        : 'Doğrudan konu kesişimi yok'}
                  </p>
                  {activePair.sharedTermsTr.length > 0 ? (
                    <p className="text-stone-700 dark:text-stone-300">
                      <span className="font-semibold text-stone-500 dark:text-stone-400">
                        Ortak Türkçe Kavramlar:{' '}
                      </span>
                      {activePair.sharedTermsTr.slice(0, 10).join(' · ')}
                    </p>
                  ) : null}
                  {activePair.sharedTermsAr.length > 0 ? (
                    <p className="text-stone-700 dark:text-stone-300">
                      <span className="font-semibold text-stone-500 dark:text-stone-400">
                        Ortak Arapça Kökler:{' '}
                      </span>
                      <span className="font-arabic text-sm" dir="rtl">
                        {activePair.sharedTermsAr.slice(0, 8).join(' · ')}
                      </span>
                    </p>
                  ) : null}
                </div>
              </div>

              {/* Side-by-Side Highlighted Texts */}
              <div className="grid grid-cols-1 divide-y divide-stone-200/80 lg:grid-cols-2 lg:divide-x lg:divide-y-0 dark:divide-stone-800">
                {[activePairSource, activePairTarget].map((node) => {
                  const slot = HADITH_SLOT_PALETTE[node.index % HADITH_SLOT_PALETTE.length];
                  return (
                    <article key={node.id} className="flex flex-col justify-between p-5">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex h-5 w-7 items-center justify-center text-[11px] font-bold tabular-nums ${slot.softBg} ${slot.text}`}
                            >
                              H{node.index + 1}
                            </span>
                            <span className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                              {node.citation}
                            </span>
                            {node.hadith.sectionNameTr ? (
                              <span className="text-xs text-stone-500 dark:text-stone-400">
                                · {node.hadith.sectionNameTr}
                              </span>
                            ) : null}
                          </div>
                          <button
                            type="button"
                            onClick={() => onOpenDetail(node.hadith)}
                            className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#14532D] hover:underline dark:text-emerald-400"
                          >
                            <BookOpen className="h-3.5 w-3.5" />
                            <span>Detay</span>
                          </button>
                        </div>

                        {showArabicInInspector && node.hadith.textAr ? (
                          <p
                            dir="rtl"
                            className="border-b border-stone-200/70 pb-3 font-arabic text-lg leading-[2.05] text-stone-800 dark:border-stone-800 dark:text-stone-200"
                          >
                            {node.hadith.textAr}
                          </p>
                        ) : null}

                        <p className="text-[15px] leading-[1.78] text-stone-800 dark:text-stone-200">
                          {highlightSharedTermsTr(
                            node.hadith.textTr,
                            activePair.sharedTermsTr,
                            highlightShared,
                          )}
                        </p>
                      </div>

                      {node.topics.length > 0 ? (
                        <div className="mt-4 border-t border-stone-100 pt-2.5 text-[11px] text-stone-500 dark:border-stone-800/80 dark:text-stone-400">
                          <span className="font-semibold">Konular: </span>
                          {node.topics.map((t) => t.subCategoryTitle).join(' · ')}
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
};
