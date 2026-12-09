import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import {
  ArrowRight,
  BookOpen,
  GitFork,
  Loader2,
  Maximize2,
  Minimize2,
  Network,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { BOOKS_BY_ID, KUTUBI_TISA_BOOKS } from '../data/booksMeta.ts';
import { getHadithIsnadNetworkDirect } from '../lib/clientApi.ts';
import type {
  BookId,
  HadithIsnadNetworkResponse,
  IsnadGraphEdge,
  IsnadGraphNode,
  IsnadNodeRole,
} from '../types/hadith.ts';

interface IsnadNetworkGraphProps {
  bookId: BookId;
  hadithNumber: number;
  onNavigateHadith: (bookId: BookId, hadithNumber: number) => void;
  sectionRef?: React.RefObject<HTMLElement | null>;
}

type LayoutMode = 'layered' | 'force';

interface SimNode extends d3.SimulationNodeDatum {
  id: string;
  data: IsnadGraphNode;
  radius: number;
}

interface SimLink extends d3.SimulationLinkDatum<SimNode> {
  id: string;
  data: IsnadGraphEdge;
  sourceId: string;
  targetId: string;
}

interface HoverCardState {
  x: number;
  y: number;
  kind: 'node' | 'edge';
  node?: IsnadGraphNode;
  edge?: {
    sourceName: string;
    targetName: string;
    termTr: string;
    termAr: string;
    coOccurrences: number;
    isCrossBook: boolean;
  };
}

interface RoleVisualTheme {
  fill: string;
  stroke: string;
  textFill: string;
  label: string;
}

function getRolePalette(dark: boolean): Record<IsnadNodeRole, RoleVisualTheme> {
  if (dark) {
    return {
      prophet: {
        fill: '#065F46',
        stroke: '#34D399',
        textFill: '#ECFDF5',
        label: 'Kaynak (Risâlet)',
      },
      sahabi: {
        fill: '#78350F',
        stroke: '#FBBF24',
        textFill: '#FEF3C7',
        label: 'Sahâbî',
      },
      tabiin: {
        fill: '#1E3A8A',
        stroke: '#60A5FA',
        textFill: '#EFF6FF',
        label: 'Tâbiîn',
      },
      etba: {
        fill: '#4C1D95',
        stroke: '#A78BFA',
        textFill: '#F5F3FF',
        label: 'Etbâu’t-Tâbiîn',
      },
      seyh: {
        fill: '#7C2D12',
        stroke: '#FB923C',
        textFill: '#FFF7ED',
        label: 'Şeyh / Râvî',
      },
      compiler: {
        fill: '#292524',
        stroke: '#D6D3D1',
        textFill: '#FAFAF9',
        label: 'Musannif',
      },
      book: {
        fill: '#1C1917',
        stroke: '#78716C',
        textFill: '#D6D3D1',
        label: 'Kütüb-i Tis’a',
      },
    };
  }

  return {
    prophet: {
      fill: '#14532D',
      stroke: '#052E16',
      textFill: '#FFFFFF',
      label: 'Kaynak (Risâlet)',
    },
    sahabi: {
      fill: '#92400E',
      stroke: '#78350F',
      textFill: '#FFFFFF',
      label: 'Sahâbî',
    },
    tabiin: {
      fill: '#1E3A8A',
      stroke: '#172554',
      textFill: '#FFFFFF',
      label: 'Tâbiîn',
    },
    etba: {
      fill: '#5B21B6',
      stroke: '#3B0764',
      textFill: '#FFFFFF',
      label: 'Etbâu’t-Tâbiîn',
    },
    seyh: {
      fill: '#9A3412',
      stroke: '#7C2D12',
      textFill: '#FFFFFF',
      label: 'Şeyh / Râvî',
    },
    compiler: {
      fill: '#292524',
      stroke: '#0C0A09',
      textFill: '#FAF8F4',
      label: 'Musannif',
    },
    book: {
      fill: '#F5F0E6',
      stroke: '#A8A29E',
      textFill: '#44403C',
      label: 'Kütüb-i Tis’a',
    },
  };
}

function formatCompactCount(n: number): string {
  const safe = Number(n) || 0;
  if (safe >= 10000) return `${(safe / 1000).toFixed(0)}B`;
  if (safe >= 1000) return `${(safe / 1000).toFixed(1).replace('.', ',')}B`;
  return String(safe);
}

function truncateNodeLabel(name: string, maxLen = 22): string {
  const safe = String(name ?? '');
  if (safe.length <= maxLen) return safe;
  return `${safe.slice(0, maxLen - 1).trimEnd()}…`;
}

export const IsnadNetworkGraph: React.FC<IsnadNetworkGraphProps> = ({
  bookId,
  hadithNumber,
  onNavigateHadith,
  sectionRef,
}) => {
  const [data, setData] = useState(null as HadithIsnadNetworkResponse | null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null as string | null);

  const [layoutMode, setLayoutMode] = useState('layered' as LayoutMode);
  const [showBookHubs, setShowBookHubs] = useState(false);
  const [showEdgeLabels, setShowEdgeLabels] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState(null as string | null);
  const [hoverCard, setHoverCard] = useState(null as HoverCardState | null);
  const [isDark, setIsDark] = useState(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false,
  );

  const containerRef = useRef(null as HTMLDivElement | null);
  const svgRef = useRef(null as SVGSVGElement | null);
  const zoomBehaviorRef = useRef(null as d3.ZoomBehavior<SVGSVGElement, unknown> | null);
  const [viewportSize, setViewportSize] = useState({
    width: 760,
    height: 410,
  });

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains('dark'));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 120) {
        setViewportSize({
          width: Math.round(rect.width),
          height: expanded ? 560 : 410,
        });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [expanded]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setHoverCard(null);

    getHadithIsnadNetworkDirect(bookId, hadithNumber)
      .then((raw: any) => {
        if (cancelled) return;
        const safeNodes: IsnadGraphNode[] = (Array.isArray(raw?.nodes) ? raw.nodes : []).map((n: any, idx: number) => ({
          ...n,
          id: String(n.id ?? `node-${idx}`),
          nameTr: String(n.nameTr ?? n.name ?? 'Râvî'),
          nameAr: String(n.nameAr ?? ''),
          role: (n.role ?? 'seyh') as IsnadNodeRole,
          roleLabelTr: String(n.roleLabelTr ?? 'Râvî'),
          tabakaIndex: typeof n.tabakaIndex === 'number' ? n.tabakaIndex : idx,
          chainIndices: Array.isArray(n.chainIndices) ? n.chainIndices : [0],
          totalOccurrences: typeof n.totalOccurrences === 'number' ? n.totalOccurrences : 1,
          booksCovered: typeof n.booksCovered === 'number' ? n.booksCovered : 1,
          byBook: n.byBook && typeof n.byBook === 'object' ? n.byBook : ({} as Record<BookId, number>),
          sampleHadiths: Array.isArray(n.sampleHadiths) ? n.sampleHadiths : [],
        }));

        const safeEdges: IsnadGraphEdge[] = (Array.isArray(raw?.edges) ? raw.edges : []).map((e: any, idx: number) => ({
          ...e,
          id: String(e.id ?? `edge-${idx}`),
          source: String(e.source ?? ''),
          target: String(e.target ?? ''),
          chainIndex: typeof e.chainIndex === 'number' ? e.chainIndex : 0,
          transmissionTermAr: String(e.transmissionTermAr ?? 'عن'),
          transmissionTermTr: String(e.transmissionTermTr ?? 'An'),
          transmissionCategory: e.transmissionCategory ?? 'standard',
          corpusCoOccurrences: typeof e.corpusCoOccurrences === 'number' ? e.corpusCoOccurrences : 1,
        }));

        const normalizedPayload: HadithIsnadNetworkResponse = {
          bookId: raw?.bookId ?? bookId,
          hadithNumber: raw?.hadithNumber ?? hadithNumber,
          citation: String(raw?.citation ?? `${BOOKS_BY_ID[bookId]?.shortTitle ?? bookId} #${hadithNumber}`),
          chainCount: typeof raw?.chainCount === 'number' ? raw.chainCount : 1,
          totalIndexedCorpus:
            typeof raw?.totalIndexedCorpus === 'number'
              ? raw.totalIndexedCorpus
              : typeof raw?.totalCorpus === 'number'
                ? raw.totalCorpus
                : 0,
          nodes: safeNodes,
          edges: safeEdges,
          rawIsnadAr: raw?.rawIsnadAr ?? '',
          sourceChannel: raw?.sourceChannel ?? 'turkish-fallback',
        };

        setData(normalizedPayload);
        const narratorsOnly = safeNodes.filter(
          (n) => n.role !== 'prophet' && n.role !== 'compiler' && n.role !== 'book',
        );
        const preferred =
          narratorsOnly.find((n) => n.role === 'sahabi') ??
          [...narratorsOnly].sort((a, b) => b.totalOccurrences - a.totalOccurrences)[0] ??
          safeNodes[0];
        setSelectedNodeId(preferred?.id ?? null);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'İsnâd ağı oluşturulurken bir hata oluştu.');
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [bookId, hadithNumber]);

  const activeGraph = useMemo(() => {
    if (!data) return null;
    const nodes: IsnadGraphNode[] = [...(data.nodes ?? [])];
    const edges: IsnadGraphEdge[] = [...(data.edges ?? [])];

    if (showBookHubs) {
      const maxTabaka = Math.max(...nodes.map((n) => n.tabakaIndex), 2);
      const narratorNodes = nodes.filter(
        (n) => n.role !== 'prophet' && n.role !== 'compiler' && n.role !== 'book',
      );
      const bookNodeAdded = new Set() as Set<BookId>;

      for (const nar of narratorNodes) {
        const crossBooks = KUTUBI_TISA_BOOKS.filter(
          (b) => b.id !== data.bookId && (nar.byBook?.[b.id] ?? 0) > 0,
        )
          .sort((a, b) => (nar.byBook?.[b.id] ?? 0) - (nar.byBook?.[a.id] ?? 0))
          .slice(0, 4);

        for (const bMeta of crossBooks) {
          const bNodeId = `book:${bMeta.id}`;
          if (!bookNodeAdded.has(bMeta.id)) {
            bookNodeAdded.add(bMeta.id);
            const totalForThisChain = narratorNodes.reduce(
              (acc, n) => acc + (n.byBook?.[bMeta.id] ?? 0),
              0,
            );
            const byBookSingle = KUTUBI_TISA_BOOKS.reduce(
              (acc, b) => {
                acc[b.id] = b.id === bMeta.id ? totalForThisChain : 0;
                return acc;
              },
              {} as Record<BookId, number>,
            );
            nodes.push({
              id: bNodeId,
              nameTr: bMeta.shortTitle,
              nameAr: bMeta.arabicTitle,
              role: 'book',
              roleLabelTr: 'Kütüb-i Tis’a Kaynağı',
              tabakaIndex: maxTabaka + 1,
              chainIndices: [0],
              deathHijri: bMeta.authorDeathHijri,
              bioNote: `${bMeta.title} (${bMeta.author}) — Bu isnâddaki râvîlerin yer aldığı diğer Kütüb-i Tis’a eseri`,
              totalOccurrences: totalForThisChain,
              booksCovered: 1,
              byBook: byBookSingle,
              sampleHadiths: [],
            });
          }

          const freqInBook = nar.byBook?.[bMeta.id] ?? 0;
          edges.push({
            id: `${nar.id}->${bNodeId}`,
            source: nar.id,
            target: bNodeId,
            chainIndex: 99,
            transmissionTermAr: bMeta.shortTitle,
            transmissionTermTr: `${bMeta.shortTitle} (${freqInBook.toLocaleString('tr-TR')} rivayet)`,
            transmissionCategory: 'crossbook',
            corpusCoOccurrences: freqInBook,
          });
        }
      }
    }

    return { nodes, edges };
  }, [data, showBookHubs]);

  const selectedNode = useMemo(() => {
    if (!activeGraph || !selectedNodeId) return null;
    return activeGraph.nodes.find((n) => n.id === selectedNodeId) ?? null;
  }, [activeGraph, selectedNodeId]);

  const selectedNodeRelations = useMemo(() => {
    if (!activeGraph || !selectedNode) return { incoming: [], outgoing: [] };
    const nodeById = new Map(activeGraph.nodes.map((n) => [n.id, n]));
    const incoming = activeGraph.edges
      .filter((e) => e.target === selectedNode.id && e.transmissionCategory !== 'crossbook')
      .map((e) => ({ edge: e, peer: nodeById.get(e.source) }))
      .filter((item): item is { edge: IsnadGraphEdge; peer: IsnadGraphNode } => Boolean(item.peer));

    const outgoing = activeGraph.edges
      .filter((e) => e.source === selectedNode.id && e.transmissionCategory !== 'crossbook')
      .map((e) => ({ edge: e, peer: nodeById.get(e.target) }))
      .filter((item): item is { edge: IsnadGraphEdge; peer: IsnadGraphNode } => Boolean(item.peer));

    return { incoming, outgoing };
  }, [activeGraph, selectedNode]);

  const handleZoomBy = useCallback((factor: number) => {
    if (!svgRef.current || !zoomBehaviorRef.current) return;
    d3.select(svgRef.current)
      .transition()
      .duration(220)
      .call(zoomBehaviorRef.current.scaleBy, factor);
  }, []);

  const handleResetView = useCallback(() => {
    if (!svgRef.current || !zoomBehaviorRef.current) return;
    d3.select(svgRef.current)
      .transition()
      .duration(260)
      .call(zoomBehaviorRef.current.transform, d3.zoomIdentity);
  }, []);
  useEffect(() => {
    if (!activeGraph || !svgRef.current) return;

    const svgEl = svgRef.current;
    const { width, height } = viewportSize;
    const palette = getRolePalette(isDark);

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const narratorCounts = activeGraph.nodes
      .filter((n) => n.role !== 'prophet' && n.role !== 'compiler' && n.role !== 'book')
      .map((n) => n.totalOccurrences ?? 0);
    const maxFreq = Math.max(10, ...narratorCounts);

    const radiusScale = d3.scaleSqrt().domain([1, maxFreq]).range([16, 30]).clamp(true);

    const maxCoOcc = Math.max(10, ...activeGraph.edges.map((e) => e.corpusCoOccurrences ?? 0));
    const edgeWidthScale = d3.scaleSqrt().domain([1, maxCoOcc]).range([1.5, 4.2]).clamp(true);

    const maxTabaka = Math.max(1, ...activeGraph.nodes.map((n) => n.tabakaIndex ?? 0));
    const padX = 76;
    const padY = 58;
    const usableW = Math.max(260, width - padX * 2);

    const tabakaX = (t: number) =>
      maxTabaka === 0 ? width / 2 : padX + (t / maxTabaka) * usableW;

    const byTabaka = new Map() as Map<number, IsnadGraphNode[]>;
    for (const n of activeGraph.nodes) {
      const bucket = byTabaka.get(n.tabakaIndex) ?? [];
      bucket.push(n);
      byTabaka.set(n.tabakaIndex, bucket);
    }

    const simNodes: SimNode[] = activeGraph.nodes.map((n) => {
      let radius = radiusScale(Math.max(1, n.totalOccurrences ?? 1));
      if (n.role === 'prophet') radius = 26;
      else if (n.role === 'compiler') radius = 24;
      else if (n.role === 'book') radius = 16;

      const siblings = byTabaka.get(n.tabakaIndex) ?? [n];
      const sibIdx = siblings.indexOf(n);
      const spreadY = Math.min(height - padY * 2, siblings.length * 88);
      const startY =
        siblings.length === 1
          ? height / 2
          : height / 2 - spreadY / 2 + (sibIdx / (siblings.length - 1)) * spreadY;

      return {
        id: n.id,
        data: n,
        radius,
        x: tabakaX(n.tabakaIndex),
        y: startY,
      };
    });

    const nodeById = new Map(simNodes.map((n) => [n.id, n]));
    const simLinks: SimLink[] = activeGraph.edges
      .filter((e) => nodeById.has(e.source) && nodeById.has(e.target))
      .map((e) => ({
        id: e.id,
        data: e,
        sourceId: e.source,
        targetId: e.target,
        source: e.source,
        target: e.target,
      }));

    const defs = svg.append('defs');
    const createArrowMarker = (id: string, color: string) => {
      defs
        .append('marker')
        .attr('id', id)
        .attr('viewBox', '0 -4.5 9 9')
        .attr('refX', 8)
        .attr('refY', 0)
        .attr('markerWidth', 6.5)
        .attr('markerHeight', 6.5)
        .attr('orient', 'auto')
        .append('path')
        .attr('d', 'M0,-4L8.5,0L0,4Z')
        .attr('fill', color);
    };

    const edgeColorDefault = isDark ? '#78716C' : '#A8A29E';
    const edgeColorActive = isDark ? '#34D399' : '#14532D';
    const edgeColorCross = isDark ? '#57534E' : '#C7C1B5';
    const textPrimary = isDark ? '#F5F5F4' : '#1C1917';
    const textSecondary = isDark ? '#A8A29E' : '#78716C';
    const labelHalo = isDark ? '#171614' : '#FAF8F4';

    createArrowMarker('isnad-arrow-default', edgeColorDefault);
    createArrowMarker('isnad-arrow-active', edgeColorActive);
    createArrowMarker('isnad-arrow-cross', edgeColorCross);

    const rootG = svg.append('g').attr('class', 'isnad-graph-root');

    if (layoutMode === 'layered') {
      const guidesG = rootG.append('g').attr('class', 'tabaka-guides');
      const uniqueTabakas = Array.from(byTabaka.keys()).sort((a, b) => a - b);

      const getColumnTitle = (t: number): string => {
        const bucket = byTabaka.get(t) ?? [];
        if (bucket.some((n) => n.role === 'prophet')) return 'Kaynak';
        if (bucket.some((n) => n.role === 'compiler')) return 'Musannif';
        if (bucket.some((n) => n.role === 'book')) return 'Diğer Eserler';
        if (bucket.some((n) => n.role === 'sahabi')) return 'Sahâbî';
        if (bucket.some((n) => n.role === 'tabiin')) return 'Tâbiîn';
        if (bucket.some((n) => n.role === 'seyh')) return 'Şeyh';
        return `${t}. Tabaka`;
      };

      for (const t of uniqueTabakas) {
        const gx = tabakaX(t);
        guidesG
          .append('line')
          .attr('x1', gx)
          .attr('x2', gx)
          .attr('y1', 28)
          .attr('y2', height - 16)
          .attr('stroke', isDark ? 'rgba(255,255,255,0.06)' : 'rgba(28,25,23,0.07)')
          .attr('stroke-dasharray', '3 4');

        guidesG
          .append('text')
          .attr('x', gx)
          .attr('y', 18)
          .attr('text-anchor', 'middle')
          .attr('font-size', '10px')
          .attr('font-weight', '600')
          .attr('letter-spacing', '0.06em')
          .attr('fill', textSecondary)
          .text(getColumnTitle(t));
      }
    }

    const zoom = d3
      .zoom()
      .scaleExtent([0.55, 2.6])
      .on('zoom', (event) => {
        rootG.attr('transform', event.transform.toString());
      }) as d3.ZoomBehavior<SVGSVGElement, unknown>;
    zoomBehaviorRef.current = zoom;
    svg.call(zoom);

    const neighborsMap = new Map() as Map<string, Set<string>>;
    for (const n of simNodes) neighborsMap.set(n.id, new Set([n.id]));
    for (const l of simLinks) {
      neighborsMap.get(l.sourceId)?.add(l.targetId);
      neighborsMap.get(l.targetId)?.add(l.sourceId);
    }

    const linkGroup = rootG.append('g').attr('class', 'isnad-links');
    const linkPaths = linkGroup
      .selectAll('path')
      .data(simLinks)
      .join('path')
      .attr('fill', 'none')
      .attr('stroke', (d: SimLink) =>
        d.data.transmissionCategory === 'crossbook' ? edgeColorCross : edgeColorDefault,
      )
      .attr('stroke-width', (d: SimLink) =>
        d.data.transmissionCategory === 'crossbook'
          ? 1.25
          : edgeWidthScale(d.data.corpusCoOccurrences ?? 1),
      )
      .attr('stroke-dasharray', (d: SimLink) =>
        d.data.transmissionCategory === 'crossbook' ? '4 4' : 'none',
      )
      .attr('stroke-opacity', (d: SimLink) => (d.data.transmissionCategory === 'crossbook' ? 0.65 : 0.85))
      .attr('marker-end', (d: SimLink) =>
        d.data.transmissionCategory === 'crossbook'
          ? 'url(#isnad-arrow-cross)'
          : 'url(#isnad-arrow-default)',
      )
      .style('cursor', 'pointer');

    const linkHitPaths = linkGroup
      .selectAll('path.edge-hit')
      .data(simLinks)
      .join('path')
      .attr('class', 'edge-hit')
      .attr('fill', 'none')
      .attr('stroke', 'transparent')
      .attr('stroke-width', 14)
      .style('cursor', 'pointer');

    const linkLabelGroup = rootG.append('g').attr('class', 'isnad-link-labels');
    const linkLabels = linkLabelGroup
      .selectAll('text')
      .data(
        showEdgeLabels
          ? simLinks.filter((l) => l.data.transmissionCategory !== 'crossbook')
          : [],
      )
      .join('text')
      .attr('text-anchor', 'middle')
      .attr('font-size', '10px')
      .attr('font-weight', '500')
      .attr('fill', textSecondary)
      .attr('paint-order', 'stroke')
      .attr('stroke', labelHalo)
      .attr('stroke-width', 3.5)
      .attr('stroke-linejoin', 'round')
      .style('pointer-events', 'none')
      .text((d: SimLink) => String(d.data.transmissionTermTr ?? '').split(' ')[0]);

    const nodeGroup = rootG.append('g').attr('class', 'isnad-nodes');
    const nodeG = nodeGroup
      .selectAll('g')
      .data(simNodes)
      .join('g')
      .style('cursor', 'grab');

    nodeG
      .append('circle')
      .attr('class', 'node-outer-ring')
      .attr('r', (d: SimNode) => d.radius + 4.5)
      .attr('fill', 'none')
      .attr('stroke', (d: SimNode) => {
        if (d.id === selectedNodeId) return edgeColorActive;
        const theme = palette[d.data.role] ?? palette.seyh;
        if (d.data.role === 'prophet' || (d.data.booksCovered ?? 0) >= 6) {
          return theme.stroke;
        }
        return 'transparent';
      })
      .attr('stroke-width', (d: SimNode) => (d.id === selectedNodeId ? 2.2 : 1.1))
      .attr('stroke-opacity', (d: SimNode) => (d.id === selectedNodeId ? 1 : 0.45))
      .attr('stroke-dasharray', (d: SimNode) => (d.id === selectedNodeId ? 'none' : '3 2'));

    nodeG
      .append('circle')
      .attr('class', 'node-main-circle')
      .attr('r', (d: SimNode) => d.radius)
      .attr('fill', (d: SimNode) => (palette[d.data.role] ?? palette.seyh).fill)
      .attr('stroke', (d: SimNode) =>
        d.id === selectedNodeId ? edgeColorActive : (palette[d.data.role] ?? palette.seyh).stroke,
      )
      .attr('stroke-width', (d: SimNode) => (d.id === selectedNodeId ? 2.8 : 1.6));

    nodeG
      .append('text')
      .attr('text-anchor', 'middle')
      .attr('dominant-baseline', 'central')
      .attr('font-size', (d: SimNode) => (d.data.role === 'prophet' ? '13px' : d.radius >= 24 ? '11px' : '9.5px'))
      .attr('font-weight', '600')
      .attr('fill', (d: SimNode) => (palette[d.data.role] ?? palette.seyh).textFill)
      .style('font-variant-numeric', 'tabular-nums')
      .style('pointer-events', 'none')
      .text((d: SimNode) => {
        if (d.data.role === 'prophet') return 'ﷺ';
        return formatCompactCount(d.data.totalOccurrences ?? 0);
      });

    nodeG
      .append('text')
      .attr('y', (d: SimNode) => d.radius + 15)
      .attr('text-anchor', 'middle')
      .attr('font-size', (d: SimNode) => (d.data.role === 'book' ? '10.5px' : '11.5px'))
      .attr('font-weight', (d: SimNode) =>
        d.id === selectedNodeId || d.data.role === 'sahabi' || d.data.role === 'prophet'
          ? '600'
          : '500',
      )
      .attr('fill', textPrimary)
      .attr('paint-order', 'stroke')
      .attr('stroke', labelHalo)
      .attr('stroke-width', 3.5)
      .attr('stroke-linejoin', 'round')
      .style('pointer-events', 'none')
      .text((d: SimNode) => truncateNodeLabel(d.data.nameTr, d.data.role === 'book' ? 16 : 22));

    nodeG
      .append('text')
      .attr('y', (d: SimNode) => d.radius + 28)
      .attr('text-anchor', 'middle')
      .attr('font-size', '9.5px')
      .attr('fill', textSecondary)
      .attr('paint-order', 'stroke')
      .attr('stroke', labelHalo)
      .attr('stroke-width', 3)
      .style('pointer-events', 'none')
      .text((d: SimNode) => {
        if (d.data.role === 'prophet') return 'Hadis Kaynağı';
        if (d.data.role === 'compiler') return BOOKS_BY_ID[bookId]?.shortTitle ?? bookId;
        if (d.data.role === 'book') return `${(d.data.totalOccurrences ?? 0).toLocaleString('tr-TR')} eşleşme`;
        const theme = palette[d.data.role] ?? palette.seyh;
        return `${theme.label} · ${d.data.booksCovered ?? 1}/9 kitap`;
      });

    const applyFocusHighlight = (focusNodeId: string | null, focusEdgeId: string | null) => {
      if (!focusNodeId && !focusEdgeId) {
        nodeG.attr('opacity', 1);
        linkPaths
          .attr('stroke', (d: SimLink) =>
            d.data.transmissionCategory === 'crossbook' ? edgeColorCross : edgeColorDefault,
          )
          .attr('stroke-opacity', (d: SimLink) => (d.data.transmissionCategory === 'crossbook' ? 0.65 : 0.85))
          .attr('marker-end', (d: SimLink) =>
            d.data.transmissionCategory === 'crossbook'
              ? 'url(#isnad-arrow-cross)'
              : 'url(#isnad-arrow-default)',
          );
        linkLabels.attr('opacity', 1);
        return;
      }

      if (focusEdgeId) {
        const edgeObj = simLinks.find((l) => l.id === focusEdgeId);
        nodeG.attr('opacity', (d: SimNode) =>
          edgeObj && (d.id === edgeObj.sourceId || d.id === edgeObj.targetId) ? 1 : 0.28,
        );
        linkPaths
          .attr('stroke', (d: SimLink) =>
            d.id === focusEdgeId
              ? edgeColorActive
              : d.data.transmissionCategory === 'crossbook'
                ? edgeColorCross
                : edgeColorDefault,
          )
          .attr('stroke-opacity', (d: SimLink) => (d.id === focusEdgeId ? 1 : 0.2))
          .attr('marker-end', (d: SimLink) =>
            d.id === focusEdgeId
              ? 'url(#isnad-arrow-active)'
              : d.data.transmissionCategory === 'crossbook'
                ? 'url(#isnad-arrow-cross)'
                : 'url(#isnad-arrow-default)',
          );
        linkLabels.attr('opacity', (d: SimLink) => (d.id === focusEdgeId ? 1 : 0.2));
        return;
      }

      if (focusNodeId) {
        const connected = neighborsMap.get(focusNodeId) ?? new Set([focusNodeId]);
        nodeG.attr('opacity', (d: SimNode) => (connected.has(d.id) ? 1 : 0.28));
        linkPaths
          .attr('stroke', (d: SimLink) =>
            d.sourceId === focusNodeId || d.targetId === focusNodeId
              ? edgeColorActive
              : d.data.transmissionCategory === 'crossbook'
                ? edgeColorCross
                : edgeColorDefault,
          )
          .attr('stroke-opacity', (d: SimLink) =>
            d.sourceId === focusNodeId || d.targetId === focusNodeId ? 1 : 0.18,
          )
          .attr('marker-end', (d: SimLink) =>
            d.sourceId === focusNodeId || d.targetId === focusNodeId
              ? 'url(#isnad-arrow-active)'
              : d.data.transmissionCategory === 'crossbook'
                ? 'url(#isnad-arrow-cross)'
                : 'url(#isnad-arrow-default)',
          );
        linkLabels.attr('opacity', (d: SimLink) =>
          d.sourceId === focusNodeId || d.targetId === focusNodeId ? 1 : 0.2,
        );
      }
    };

    const getRelativePointer = (event: MouseEvent): { x: number; y: number } => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return { x: 16, y: 16 };
      return {
        x: Math.max(12, Math.min(rect.width - 240, event.clientX - rect.left + 14)),
        y: Math.max(12, Math.min(rect.height - 110, event.clientY - rect.top - 10)),
      };
    };

    nodeG
      .on('mouseenter', function (event: MouseEvent, d: SimNode) {
        applyFocusHighlight(d.id, null);
        const pos = getRelativePointer(event);
        setHoverCard({ x: pos.x, y: pos.y, kind: 'node', node: d.data });
      })
      .on('mousemove', function (event: MouseEvent, d: SimNode) {
        const pos = getRelativePointer(event);
        setHoverCard({ x: pos.x, y: pos.y, kind: 'node', node: d.data });
      })
      .on('mouseleave', () => {
        applyFocusHighlight(null, null);
        setHoverCard(null);
      })
      .on('click', (event: MouseEvent, d: SimNode) => {
        event.stopPropagation();
        setSelectedNodeId(d.id);
      })
      .on('dblclick', (event: MouseEvent, d: SimNode) => {
        event.stopPropagation();
        d.fx = null;
        d.fy = null;
        simulation.alpha(0.3).restart();
      });

    linkHitPaths
      .on('mouseenter', (event: MouseEvent, d: SimLink) => {
        applyFocusHighlight(null, d.id);
        const src = nodeById.get(d.sourceId)?.data.nameTr ?? d.sourceId;
        const tgt = nodeById.get(d.targetId)?.data.nameTr ?? d.targetId;
        const pos = getRelativePointer(event);
        setHoverCard({
          x: pos.x,
          y: pos.y,
          kind: 'edge',
          edge: {
            sourceName: src,
            targetName: tgt,
            termTr: d.data.transmissionTermTr,
            termAr: d.data.transmissionTermAr,
            coOccurrences: d.data.corpusCoOccurrences ?? 0,
            isCrossBook: d.data.transmissionCategory === 'crossbook',
          },
        });
      })
      .on('mousemove', (event: MouseEvent, d: SimLink) => {
        const src = nodeById.get(d.sourceId)?.data.nameTr ?? d.sourceId;
        const tgt = nodeById.get(d.targetId)?.data.nameTr ?? d.targetId;
        const pos = getRelativePointer(event);
        setHoverCard({
          x: pos.x,
          y: pos.y,
          kind: 'edge',
          edge: {
            sourceName: src,
            targetName: tgt,
            termTr: d.data.transmissionTermTr,
            termAr: d.data.transmissionTermAr,
            coOccurrences: d.data.corpusCoOccurrences ?? 0,
            isCrossBook: d.data.transmissionCategory === 'crossbook',
          },
        });
      })
      .on('mouseleave', () => {
        applyFocusHighlight(null, null);
        setHoverCard(null);
      });

    const simulation = d3
      .forceSimulation(simNodes)
      .force(
        'link',
        d3
          .forceLink(simLinks)
          .id((d: any) => d.id)
          .distance((d: any) =>
            d.data.transmissionCategory === 'crossbook'
              ? 120
              : layoutMode === 'layered'
                ? Math.max(92, usableW / Math.max(2, maxTabaka))
                : 118,
          )
          .strength((d: any) => (d.data.transmissionCategory === 'crossbook' ? 0.25 : 0.7)),
      )
      .force('charge', d3.forceManyBody().strength(layoutMode === 'layered' ? -240 : -460))
      .force(
        'collide',
        d3.forceCollide().radius((d: any) => d.radius + 32).iterations(3),
      );

    if (layoutMode === 'layered') {
      simulation
        .force(
          'x',
          d3
            .forceX((d: any) => tabakaX(d.data.tabakaIndex))
            .strength(0.85),
        )
        .force('y', d3.forceY(height / 2).strength(0.14));
    } else {
      simulation
        .force('center', d3.forceCenter(width / 2, height / 2))
        .force('x', d3.forceX(width / 2).strength(0.06))
        .force('y', d3.forceY(height / 2).strength(0.08));
    }

    const dragBehavior = d3
      .drag()
      .on('start', (event, d: any) => {
        if (!event.active) simulation.alphaTarget(0.28).restart();
        d.fx = d.x;
        d.fy = d.y;
      })
      .on('drag', (event, d: any) => {
        d.fx = event.x;
        d.fy = event.y;
      })
      .on('end', (event, d: any) => {
        if (!event.active) simulation.alphaTarget(0);
        d.fx = event.x;
        d.fy = event.y;
      });

    nodeG.call(dragBehavior as any);

    const computeCurvedPath = (l: SimLink): { d: string; midX: number; midY: number } => {
      const s = l.source as SimNode;
      const t = l.target as SimNode;
      const sx = s.x ?? 0;
      const sy = s.y ?? 0;
      const tx = t.x ?? 0;
      const ty = t.y ?? 0;

      const dx = tx - sx;
      const dy = ty - sy;
      const dist = Math.hypot(dx, dy) || 1;
      const ux = dx / dist;
      const uy = dy / dist;

      const startX = sx + ux * (s.radius + 3);
      const startY = sy + uy * (s.radius + 3);
      const endX = tx - ux * (t.radius + 8);
      const endY = ty - uy * (t.radius + 8);

      const curveSign = (l.data.chainIndex ?? 0) % 2 === 0 ? -1 : 1;
      const curveMagnitude =
        l.data.transmissionCategory === 'crossbook'
          ? 20
          : (l.data.chainIndex ?? 0) > 0
            ? 24 * curveSign
            : Math.min(18, dist * 0.08);

      const mx = (startX + endX) / 2;
      const my = (startY + endY) / 2;
      const cx = mx - uy * curveMagnitude;
      const cy = my + ux * curveMagnitude;

      const labelX = 0.25 * startX + 0.5 * cx + 0.25 * endX;
      const labelY = 0.25 * startY + 0.5 * cy + 0.25 * endY - 5;

      return {
        d: `M${startX.toFixed(1)},${startY.toFixed(1)} Q${cx.toFixed(1)},${cy.toFixed(1)} ${endX.toFixed(1)},${endY.toFixed(1)}`,
        midX: labelX,
        midY: labelY,
      };
    };

    const tickRender = () => {
      linkPaths.attr('d', (d: SimLink) => computeCurvedPath(d).d);
      linkHitPaths.attr('d', (d: SimLink) => computeCurvedPath(d).d);
      linkLabels
        .attr('x', (d: SimLink) => computeCurvedPath(d).midX)
        .attr('y', (d: SimLink) => computeCurvedPath(d).midY);
      nodeG.attr('transform', (d: SimNode) => `translate(${(d.x ?? 0).toFixed(1)},${(d.y ?? 0).toFixed(1)})`);
    };

    simulation.on('tick', tickRender);
    for (let i = 0; i < 60; i += 1) {
      simulation.tick();
    }
    tickRender();

    return () => {
      simulation.stop();
    };
  }, [activeGraph, viewportSize, layoutMode, showEdgeLabels, isDark, selectedNodeId, bookId]);

  const roleLegend = useMemo(() => {
    const pal = getRolePalette(isDark);
    const items: Array<{ role: IsnadNodeRole; fill: string; label: string }> = [
      { role: 'prophet', fill: pal.prophet.fill, label: 'Kaynak (s.a.v.)' },
      { role: 'sahabi', fill: pal.sahabi.fill, label: 'Sahâbî' },
      { role: 'tabiin', fill: pal.tabiin.fill, label: 'Tâbiîn' },
      { role: 'etba', fill: pal.etba.fill, label: 'Etbâu’t-Tâbiîn' },
      { role: 'seyh', fill: pal.seyh.fill, label: 'Şeyh / Râvî' },
      { role: 'compiler', fill: pal.compiler.fill, label: 'Musannif' },
    ];
    if (showBookHubs) {
      items.push({ role: 'book', fill: pal.book.fill, label: 'Diğer Kitaplar' });
    }
    return items;
  }, [isDark, showBookHubs]);

  const narratorCount = useMemo(() => {
    if (!data) return 0;
    return (data.nodes ?? []).filter(
      (n) => n.role !== 'prophet' && n.role !== 'compiler' && n.role !== 'book',
    ).length;
  }, [data]);

  const maxBookCountForSelected = useMemo(() => {
    if (!selectedNode) return 1;
    return Math.max(1, ...KUTUBI_TISA_BOOKS.map((b) => selectedNode.byBook?.[b.id] ?? 0));
  }, [selectedNode]);

  return (
    <section
      ref={sectionRef}
      aria-label="İsnâd zinciri ve râvî ağı"
      className="border border-stone-200/90 bg-white dark:border-stone-800 dark:bg-[#1C1B18]"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200/80 px-5 py-4 dark:border-stone-800">
        <div>
          <div className="flex items-center gap-2">
            <Network
              className="h-4 w-4 text-[#14532D] dark:text-emerald-400"
              aria-hidden="true"
            />
            <h3 className="font-display text-xl font-semibold text-stone-900 dark:text-stone-100">
              İsnâd Zinciri ve Râvî Ağı
            </h3>
          </div>
          {data ? (
            <p className="mt-1 text-xs text-stone-500 dark:text-stone-400 tabular-nums">
              <span>{narratorCount} râvî düğümü</span>
              <span className="mx-1.5 text-stone-300 dark:text-stone-600">·</span>
              <span>{data.chainCount ?? 1} isnâd tarîki</span>
              {(data.totalIndexedCorpus ?? 0) > 0 ? (
                <>
                  <span className="mx-1.5 text-stone-300 dark:text-stone-600">·</span>
                  <span>
                    {(data.totalIndexedCorpus ?? 0).toLocaleString('tr-TR')} hadislik Kütüb-i Tis’a frekansı
                  </span>
                </>
              ) : null}
            </p>
          ) : (
            <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
              Râvîler arası rivayet ilişkileri ve Kütüb-i Tis’a genelindeki geçiş sıklığı
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Ağ yerleşim kipi"
            className="inline-flex items-center rounded-md border border-stone-200 bg-stone-50 p-0.5 dark:border-stone-700 dark:bg-stone-900"
          >
            {(
              [
                ['layered', 'Tabaka Akışı'],
                ['force', 'Serbest Ağ'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setLayoutMode(mode)}
                className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  layoutMode === mode
                    ? 'bg-white text-stone-900 shadow-xs dark:bg-stone-700 dark:text-stone-100'
                    : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowBookHubs((v) => !v)}
            aria-pressed={showBookHubs}
            title="Râvîlerin diğer Kütüb-i Tis'a kitaplarındaki bağlantılarını grafikte göster"
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              showBookHubs
                ? 'border-[#14532D] bg-[#14532D] text-white dark:border-emerald-700 dark:bg-emerald-800'
                : 'border-stone-200 bg-white text-stone-700 hover:border-[#14532D]/40 hover:text-[#14532D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:text-emerald-400'
            }`}
          >
            <GitFork className="h-3.5 w-3.5" aria-hidden="true" />
            <span>9 Kitap Bağlantısı</span>
          </button>

          <button
            type="button"
            onClick={() => setShowEdgeLabels((v) => !v)}
            aria-pressed={showEdgeLabels}
            className={`rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              showEdgeLabels
                ? 'border-stone-300 bg-stone-100 text-stone-900 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100'
                : 'border-stone-200 bg-white text-stone-600 hover:text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-400'
            }`}
          >
            Sîga Etiketleri
          </button>

          <div className="inline-flex items-center rounded-md border border-stone-200 bg-white dark:border-stone-700 dark:bg-stone-900">
            <button
              type="button"
              onClick={() => handleZoomBy(1.22)}
              title="Yakınlaştır"
              aria-label="Grafiği yakınlaştır"
              className="inline-flex h-7 w-7 items-center justify-center text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-900 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleZoomBy(0.82)}
              title="Uzaklaştır"
              aria-label="Grafiği uzaklaştır"
              className="inline-flex h-7 w-7 items-center justify-center border-l border-stone-200 text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-900 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleResetView}
              title="Görünümü sıfırla"
              aria-label="Grafik görünümünü sıfırla"
              className="inline-flex h-7 w-7 items-center justify-center border-l border-stone-200 text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-900 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              title={expanded ? 'Standart yükseklik' : 'Grafiği genişlet'}
              aria-label={expanded ? 'Standart yükseklik' : 'Grafiği genişlet'}
              className="inline-flex h-7 w-7 items-center justify-center border-l border-stone-200 text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-900 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              {expanded ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center gap-2.5 px-6 py-16 text-center">
          <Loader2 className="h-5 w-5 animate-spin text-[#14532D] dark:text-emerald-400" />
          <p className="text-xs font-medium text-stone-700 dark:text-stone-300">
            İsnâd zinciri çözümleniyor ve Kütüb-i Tis’a frekansları hesaplanıyor…
          </p>
        </div>
      ) : error ? (
        <div className="p-6 text-xs text-red-700 dark:text-red-400">{error}</div>
      ) : data && activeGraph ? (
        <div>
          <div
            ref={containerRef}
            className="relative w-full overflow-hidden border-b border-stone-200/80 bg-[#FAF8F4] dark:border-stone-800 dark:bg-[#151412]"
            style={{ height: `${viewportSize.height}px` }}
          >
            <svg
              ref={svgRef}
              width={viewportSize.width}
              height={viewportSize.height}
              role="img"
              aria-label={`${data.citation} hadisi için etkileşimli isnâd zinciri ağı`}
              className="block h-full w-full select-none"
            />

            {hoverCard ? (
              <div
                className="pointer-events-none absolute z-20 max-w-[240px] border border-stone-200 bg-white/95 px-3 py-2.5 text-xs shadow-md backdrop-blur-xs dark:border-stone-700 dark:bg-[#1E1D1A]/95"
                style={{ left: `${hoverCard.x}px`, top: `${hoverCard.y}px` }}
              >
                {hoverCard.kind === 'node' && hoverCard.node ? (
                  <div className="space-y-1">
                    <p className="font-semibold text-stone-900 dark:text-stone-100">
                      {hoverCard.node.nameTr}
                    </p>
                    {hoverCard.node.nameAr ? (
                      <p
                        lang="ar"
                        dir="rtl"
                        className="font-arabic text-right text-sm text-stone-600 dark:text-stone-300"
                      >
                        {hoverCard.node.nameAr}
                      </p>
                    ) : null}
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      {hoverCard.node.roleLabelTr}
                      {hoverCard.node.deathHijri ? ` · ${hoverCard.node.deathHijri}` : ''}
                    </p>
                    <p className="border-t border-stone-100 pt-1 text-[11px] font-medium tabular-nums text-[#14532D] dark:border-stone-800 dark:text-emerald-400">
                      {(hoverCard.node.totalOccurrences ?? 0).toLocaleString('tr-TR')} rivayet ·{' '}
                      {hoverCard.node.booksCovered ?? 1}/9 kitapta geçiyor
                    </p>
                  </div>
                ) : hoverCard.kind === 'edge' && hoverCard.edge ? (
                  <div className="space-y-1">
                    <p className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                      {hoverCard.edge.isCrossBook ? 'Kütüb-i Tis’a Geçişi' : 'Rivayet Bağlantısı'}
                    </p>
                    <p className="font-semibold text-stone-900 dark:text-stone-100">
                      {hoverCard.edge.sourceName} → {hoverCard.edge.targetName}
                    </p>
                    <p className="text-[11px] text-stone-600 dark:text-stone-300">
                      Sîga: <span className="font-medium">{hoverCard.edge.termTr}</span>
                    </p>
                    <p className="border-t border-stone-100 pt-1 text-[11px] font-medium tabular-nums text-[#854D0E] dark:border-amber-400">
                      Kütüb-i Tis’a’da {(hoverCard.edge.coOccurrences ?? 0).toLocaleString('tr-TR')} ortak
                      geçiş
                    </p>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="pointer-events-none absolute right-3 bottom-2.5 text-[10.5px] text-stone-400 dark:text-stone-500">
              Düğümleri sürükleyin · Yakınlaştırmak için kaydırın · Detay için tıklayın
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-b border-stone-200/80 bg-stone-50/70 px-5 py-2.5 text-[11px] text-stone-600 dark:border-stone-800 dark:bg-[#171614] dark:text-stone-400">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              {roleLegend.map((item) => (
                <span key={item.role} className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="inline-block h-2.5 w-2.5 rounded-full border border-black/15 dark:border-white/20"
                    style={{ backgroundColor: item.fill }}
                  />
                  <span>{item.label}</span>
                </span>
              ))}
            </div>
            <span className="text-stone-500 dark:text-stone-400">
              Düğüm çapı = Kütüb-i Tis’a rivayet sıklığı · Çizgi kalınlığı = ortak geçiş sayısı
            </span>
          </div>

          {selectedNode ? (
            <div className="grid grid-cols-1 gap-6 p-5 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-7">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-stone-100 pb-3 dark:border-stone-800">
                  <div>
                    <p className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                      <span>{selectedNode.roleLabelTr}</span>
                      {selectedNode.deathHijri ? (
                        <>
                          <span className="mx-1.5 text-stone-300 dark:text-stone-600">·</span>
                          <span>{selectedNode.deathHijri}</span>
                        </>
                      ) : null}
                    </p>
                    <h4 className="font-display mt-0.5 text-2xl font-semibold text-stone-900 dark:text-stone-100">
                      {selectedNode.nameTr}
                    </h4>
                  </div>

                  {selectedNode.nameAr ? (
                    <span
                      lang="ar"
                      dir="rtl"
                      className="font-arabic text-lg text-stone-700 dark:text-stone-300"
                    >
                      {selectedNode.nameAr}
                    </span>
                  ) : null}
                </div>

                <div className="grid grid-cols-1 gap-2 border border-stone-200/80 bg-[#FAF8F4]/80 p-3 sm:grid-cols-2 dark:border-stone-800 dark:bg-[#151412]">
                  <div>
                    <p className="text-[10.5px] font-medium text-stone-500 dark:text-stone-400">
                      Vefat Yılı
                    </p>
                    <p className="mt-0.5 text-xs font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                      {selectedNode.deathHijri
                        ? `ö. ${selectedNode.deathHijri.trim().replace(/^(?:ö|v)\.?\s*/i, '')}`
                        : 'Kaynakta belirtilmemiş'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10.5px] font-medium text-stone-500 dark:text-stone-400">
                      Güvenilirlik Derecesi
                    </p>
                    {(() => {
                      const lvl =
                        selectedNode.authenticityLevel ??
                        (selectedNode.reliabilityTier === 'zayif'
                          ? 'zayif'
                          : selectedNode.reliabilityTier === 'saduk'
                            ? 'hasen'
                            : 'sahih');
                      const tone =
                        lvl === 'zayif'
                          ? 'text-[#B91C1C] dark:text-red-400'
                          : lvl === 'hasen'
                            ? 'text-[#A16207] dark:text-amber-400'
                            : 'text-[#15803D] dark:text-emerald-400';
                      const dot =
                        lvl === 'zayif'
                          ? 'bg-[#DC2626] dark:bg-red-400'
                          : lvl === 'hasen'
                            ? 'bg-[#CA8A04] dark:bg-amber-400'
                            : 'bg-[#16A34A] dark:bg-emerald-400';
                      const label =
                        selectedNode.authenticityLabelTr ??
                        (lvl === 'zayif' ? 'Zayıf' : lvl === 'hasen' ? 'Hasen' : 'Sahîh');

                      return (
                        <p className={`mt-0.5 flex flex-wrap items-center gap-1.5 text-xs font-semibold ${tone}`}>
                          <span aria-hidden="true" className={`inline-block h-2 w-2 rounded-full ${dot}`} />
                          <span>{label}</span>
                          <span className="font-normal text-stone-500 dark:text-stone-400">
                            · {selectedNode.reliabilityGrade ?? 'Kütüb-i Tis’a Râvîsi'}
                          </span>
                        </p>
                      );
                    })()}
                  </div>
                </div>

                {selectedNode.bioNote || selectedNode.reliabilityNote ? (
                  <div className="space-y-1">
                    {selectedNode.bioNote ? (
                      <p className="text-xs leading-relaxed text-stone-700 dark:text-stone-300">
                        {selectedNode.bioNote}
                      </p>
                    ) : null}
                    {selectedNode.reliabilityNote ? (
                      <p className="text-[11.5px] leading-relaxed text-stone-500 dark:text-stone-400">
                        {selectedNode.reliabilityNote}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium text-stone-800 dark:text-stone-200">
                      Kütüb-i Tis’a Dağılımı
                    </span>
                    <span className="tabular-nums text-stone-500 dark:text-stone-400">
                      Toplam{' '}
                      <strong className="font-semibold text-[#14532D] dark:text-emerald-400">
                        {(selectedNode.totalOccurrences ?? 0).toLocaleString('tr-TR')}
                      </strong>{' '}
                      rivayet · {selectedNode.booksCovered ?? 1}/9 kaynak
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
                    {KUTUBI_TISA_BOOKS.map((b) => {
                      const cnt = selectedNode.byBook?.[b.id] ?? 0;
                      const pct = cnt > 0 ? Math.max(4, Math.round((cnt / maxBookCountForSelected) * 100)) : 0;
                      const isCurrentBook = b.id === bookId;
                      return (
                        <div key={b.id} className="space-y-0.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span
                              className={
                                isCurrentBook
                                  ? 'font-semibold text-[#14532D] dark:text-emerald-400'
                                  : cnt > 0
                                    ? 'text-stone-700 dark:text-stone-300'
                                    : 'text-stone-400 dark:text-stone-600'
                              }
                            >
                              {b.shortTitle}
                            </span>
                            <span className="tabular-nums text-stone-600 dark:text-stone-400">
                              {cnt.toLocaleString('tr-TR')}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden bg-stone-100 dark:bg-stone-800">
                            <div
                              className={`h-full transition-all duration-300 ${
                                isCurrentBook
                                  ? 'bg-[#14532D] dark:bg-emerald-500'
                                  : 'bg-[#854D0E]/75 dark:bg-amber-500/75'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="space-y-4 border-t border-stone-100 pt-4 lg:col-span-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6 dark:border-stone-800">
                <div className="space-y-2.5">
                  <h5 className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                    Bu İsnâddaki Bağlantıları
                  </h5>

                  {selectedNodeRelations.incoming.length > 0 ? (
                    <div className="space-y-1.5">
                      <p className="text-[11px] text-stone-500 dark:text-stone-400">
                        Kimden Aldı (Üst Tabaka / Şeyh)
                      </p>
                      {selectedNodeRelations.incoming.map(({ edge, peer }) => (
                        <button
                          key={edge.id}
                          type="button"
                          onClick={() => setSelectedNodeId(peer.id)}
                          className="flex w-full items-center justify-between gap-2 border border-stone-200/80 bg-[#FAF8F4] px-3 py-2 text-left text-xs transition-colors hover:border-[#14532D]/40 dark:border-stone-800 dark:bg-[#171614] dark:hover:border-emerald-700"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-stone-900 dark:text-stone-100">
                              {peer.nameTr}
                            </p>
                            <p className="text-[11px] text-stone-500 dark:text-stone-400">
                              {edge.transmissionTermTr} ·{' '}
                              <span className="tabular-nums">
                                {(edge.corpusCoOccurrences ?? 0).toLocaleString('tr-TR')} ortak rivayet
                              </span>
                            </p>
                          </div>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-stone-400" />
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {selectedNodeRelations.outgoing.length > 0 ? (
                    <div className="space-y-1.5">
                      <p className="text-[11px] text-stone-500 dark:text-stone-400">
                        Kime Aktardı (Alt Tabaka / Talebe)
                      </p>
                      {selectedNodeRelations.outgoing.map(({ edge, peer }) => (
                        <button
                          key={edge.id}
                          type="button"
                          onClick={() => setSelectedNodeId(peer.id)}
                          className="flex w-full items-center justify-between gap-2 border border-stone-200/80 bg-[#FAF8F4] px-3 py-2 text-left text-xs transition-colors hover:border-[#14532D]/40 dark:border-stone-800 dark:bg-[#171614] dark:hover:border-emerald-700"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-stone-900 dark:text-stone-100">
                              {peer.nameTr}
                            </p>
                            <p className="text-[11px] text-stone-500 dark:text-stone-400">
                              {edge.transmissionTermTr} ·{' '}
                              <span className="tabular-nums">
                                {(edge.corpusCoOccurrences ?? 0).toLocaleString('tr-TR')} ortak rivayet
                              </span>
                            </p>
                          </div>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-stone-400" />
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {selectedNodeRelations.incoming.length === 0 &&
                  selectedNodeRelations.outgoing.length === 0 ? (
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      Bu düğüm seçili isnâdın dış kaynak bağlantısı olarak gösterilmektedir.
                    </p>
                  ) : null}
                </div>

                {Array.isArray(selectedNode.sampleHadiths) && selectedNode.sampleHadiths.length > 0 ? (
                  <div className="space-y-2 border-t border-stone-100 pt-3.5 dark:border-stone-800">
                    <h5 className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                      Bu Râvînin Diğer Rivayetleri
                    </h5>
                    <div className="space-y-2">
                      {selectedNode.sampleHadiths.slice(0, 3).map((sample) => (
                        <button
                          key={sample.id}
                          type="button"
                          onClick={() => onNavigateHadith(sample.bookId, sample.hadithNumber)}
                          className="group block w-full border border-stone-200/80 bg-white p-2.5 text-left transition-colors hover:border-[#14532D]/50 hover:bg-[#FAF8F4] dark:border-stone-800 dark:bg-[#171614] dark:hover:border-emerald-700"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-[#14532D] dark:text-emerald-400">
                              {sample.bookShortTitle} · #{sample.hadithNumber}
                            </span>
                            <span className="inline-flex items-center gap-1 text-stone-400 group-hover:text-[#14532D] dark:group-hover:text-emerald-400">
                              <BookOpen className="h-3 w-3" />
                              <span>İncele</span>
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-stone-600 dark:text-stone-400">
                            {sample.excerpt}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {data.rawIsnadAr ? (
            <div className="border-t border-stone-200/80 bg-[#FAF8F4]/70 px-5 py-3 dark:border-stone-800 dark:bg-[#151412]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500 dark:text-stone-400">
                <span className="font-medium">Çözümlenen Arapça İsnâd Metni</span>
                <span>
                  {data.sourceChannel === 'arabic-full'
                    ? 'Tam Arapça sened zinciri'
                    : data.sourceChannel === 'arabic-short'
                      ? 'Kısa Arapça sened'
                      : 'Türkçe râvî eşleştirmesi'}
                </span>
              </div>
              <p
                lang="ar"
                dir="rtl"
                className="font-arabic mt-1.5 text-right text-base leading-loose text-stone-700 dark:text-stone-300"
              >
                {data.rawIsnadAr}
              </p>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
};
