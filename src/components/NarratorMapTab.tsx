import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import {
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  Award,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronRight,
  GitBranch,
  GitFork,
  Loader2,
  MapPin,
  Maximize2,
  Minimize2,
  Network,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { BOOKS_BY_ID, KUTUBI_TISA_BOOKS } from '../data/booksMeta.ts';
import type {
  BookId,
  HadithIsnadNetworkResponse,
  IsnadAuthenticityLevel,
  IsnadGraphEdge,
  IsnadGraphNode,
  IsnadNodeRole,
} from '../types/hadith.ts';
import { IsnadNetworkGraph } from './IsnadNetworkGraph.tsx';

interface NarratorMapTabProps {
  bookId: BookId;
  hadithNumber: number;
  onNavigateHadith: (bookId: BookId, hadithNumber: number) => void;
}

type TreeOrientation = 'horizontal' | 'vertical';
type TreeDirection = 'prophet-to-book' | 'book-to-prophet';
type MapViewKind = 'tree' | 'network';
type MapColorMode = 'reliability' | 'role';

interface TreeNodeDatum {
  treeKey: string;
  node: IsnadGraphNode;
  edgeFromParent?: IsnadGraphEdge;
  isBookLeaf?: boolean;
  bookId?: BookId;
  bookFreq?: number;
  chainIndices: number[];
  hiddenDescendantCount: number;
  children: TreeNodeDatum[];
}

interface RoleStyle {
  accent: string;
  label: string;
}

function getRoleStyles(dark: boolean): Record<IsnadNodeRole, RoleStyle> {
  if (dark) {
    return {
      prophet: { accent: '#34D399', label: 'Kaynak (s.a.v.)' },
      sahabi: { accent: '#FBBF24', label: 'Sahâbî' },
      tabiin: { accent: '#60A5FA', label: 'Tâbiîn' },
      etba: { accent: '#C084FC', label: 'Etbâu’t-Tâbiîn' },
      seyh: { accent: '#FB923C', label: 'Şeyh / Râvî' },
      compiler: { accent: '#D6D3D1', label: 'Musannif' },
      book: { accent: '#A8A29E', label: 'Kütüb-i Tis’a' },
    };
  }
  return {
    prophet: { accent: '#14532D', label: 'Kaynak (s.a.v.)' },
    sahabi: { accent: '#854D0E', label: 'Sahâbî' },
    tabiin: { accent: '#1E3A8A', label: 'Tâbiîn' },
    etba: { accent: '#5B21B6', label: 'Etbâu’t-Tâbiîn' },
    seyh: { accent: '#9A3412', label: 'Şeyh / Râvî' },
    compiler: { accent: '#292524', label: 'Musannif' },
    book: { accent: '#78716C', label: 'Kütüb-i Tis’a' },
  };
}

function formatCompact(n: number): string {
  if (n >= 10000) return `${(n / 1000).toFixed(0)}B`;
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace('.', ',')}B`;
  return String(n);
}

function truncateText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1).trimEnd()}…`;
}

function formatDeathYear(raw?: string): string {
  if (!raw) return '';
  const cleaned = raw.trim().replace(/^(?:ö|v)\.?\s*/i, '');
  return cleaned ? `ö. ${cleaned}` : '';
}

interface AuthenticityStyle {
  accent: string;
  link: string;
  cardBorder: string;
  dot: string;
  labelTr: string;
  textClass: string;
  dotClass: string;
}

function getAuthenticityStyles(dark: boolean): Record<IsnadAuthenticityLevel, AuthenticityStyle> {
  if (dark) {
    return {
      sahih: {
        accent: '#22C55E',
        link: '#22C55E',
        cardBorder: '#166534',
        dot: '#22C55E',
        labelTr: 'Sahîh',
        textClass: 'text-emerald-400',
        dotClass: 'bg-emerald-400',
      },
      hasen: {
        accent: '#EAB308',
        link: '#EAB308',
        cardBorder: '#854D0E',
        dot: '#FACC15',
        labelTr: 'Hasen',
        textClass: 'text-amber-400',
        dotClass: 'bg-amber-400',
      },
      zayif: {
        accent: '#EF4444',
        link: '#EF4444',
        cardBorder: '#991B1B',
        dot: '#F87171',
        labelTr: 'Zayıf',
        textClass: 'text-red-400',
        dotClass: 'bg-red-400',
      },
    };
  }
  return {
    sahih: {
      accent: '#15803D',
      link: '#16A34A',
      cardBorder: '#86EFAC',
      dot: '#16A34A',
      labelTr: 'Sahîh',
      textClass: 'text-[#15803D]',
      dotClass: 'bg-[#16A34A]',
    },
    hasen: {
      accent: '#CA8A04',
      link: '#CA8A04',
      cardBorder: '#EAB308',
      dot: '#CA8A04',
      labelTr: 'Hasen',
      textClass: 'text-[#A16207]',
      dotClass: 'bg-[#CA8A04]',
    },
    zayif: {
      accent: '#B91C1C',
      link: '#DC2626',
      cardBorder: '#FCA5A5',
      dot: '#DC2626',
      labelTr: 'Zayıf',
      textClass: 'text-[#B91C1C]',
      dotClass: 'bg-[#DC2626]',
    },
  };
}

function getNodeAuthenticityLevel(node: IsnadGraphNode): IsnadAuthenticityLevel {
  if (node.authenticityLevel) return node.authenticityLevel;
  if (node.reliabilityTier === 'zayif') return 'zayif';
  if (node.reliabilityTier === 'saduk') return 'hasen';
  return 'sahih';
}

function weakestAuthenticity(
  a: IsnadAuthenticityLevel,
  b: IsnadAuthenticityLevel,
): IsnadAuthenticityLevel {
  if (a === 'zayif' || b === 'zayif') return 'zayif';
  if (a === 'hasen' || b === 'hasen') return 'hasen';
  return 'sahih';
}

function shortReliabilityLabel(node: IsnadGraphNode): string {
  if (node.reliabilityTier === 'source') return 'Kaynak';
  if (node.reliabilityTier === 'sahabi') return 'Sahâbî (Adîl)';
  if (node.reliabilityTier === 'imam') return 'Hüccet · İmam';
  if (node.reliabilityTier === 'sika-sebt') return 'Sika Sebt';
  if (node.reliabilityTier === 'sika') return 'Sika';
  if (node.reliabilityTier === 'saduk') return 'Sadûk';
  if (node.reliabilityTier === 'zayif') return 'Zayıf';
  if (node.reliabilityTier === 'book') return 'Kaynak Eser';
  return '';
}

function getAuthenticityToneClasses(level?: IsnadAuthenticityLevel): string {
  switch (level) {
    case 'zayif':
      return 'text-[#B91C1C] dark:text-red-400';
    case 'hasen':
      return 'text-[#A16207] dark:text-amber-400';
    case 'sahih':
    default:
      return 'text-[#15803D] dark:text-emerald-400';
  }
}

function countAllDescendants(node: TreeNodeDatum): number {
  let count = 0;
  for (const child of node.children) {
    count += 1 + countAllDescendants(child);
  }
  return count;
}

/**
 * Builds a true hierarchical branching tree from the isnâd chains and optional
 * cross-book Kütüb-i Tis'a transmission branches.
 */
function buildIsnadHierarchy(
  data: HadithIsnadNetworkResponse,
  direction: TreeDirection,
  includeBookBranches: boolean,
  collapsedKeys: Set<string>,
): TreeNodeDatum | null {
  const nodeById = new Map<string, IsnadGraphNode>(data.nodes.map((n) => [n.id, n]));

  // Edge lookup supporting both forward and reversed traversal directions
  const edgeLookup = new Map<string, IsnadGraphEdge>();
  for (const e of data.edges) {
    edgeLookup.set(`${e.chainIndex}:${e.source}->${e.target}`, e);
    edgeLookup.set(`${e.source}->${e.target}`, e);
    edgeLookup.set(`${e.chainIndex}:${e.target}->${e.source}`, e);
    edgeLookup.set(`${e.target}->${e.source}`, e);
  }

  const rawChains =
    data.chains.length > 0
      ? data.chains
      : [{ chainIndex: 0, label: 'Ana Sened', nodeIds: data.nodes.map((n) => n.id) }];

  const normalizedChains = rawChains
    .map((ch) => {
      const ordered =
        direction === 'prophet-to-book' ? [...ch.nodeIds] : [...ch.nodeIds].reverse();
      return {
        chainIndex: ch.chainIndex,
        nodeIds: ordered.filter((id) => nodeById.has(id)),
      };
    })
    .filter((ch) => ch.nodeIds.length > 0);

  if (normalizedChains.length === 0) return null;

  const rootId = normalizedChains[0].nodeIds[0];
  const rootNode = nodeById.get(rootId);
  if (!rootNode) return null;

  const root: TreeNodeDatum = {
    treeKey: `root:${rootId}`,
    node: rootNode,
    chainIndices: [normalizedChains[0].chainIndex],
    hiddenDescendantCount: 0,
    children: [],
  };

  // Merge all chains into a prefix tree so divergent paths form real branches
  for (const ch of normalizedChains) {
    let cursor = root;
    const startIdx = ch.nodeIds[0] === rootId ? 1 : 0;

    if (!cursor.chainIndices.includes(ch.chainIndex)) {
      cursor.chainIndices.push(ch.chainIndex);
    }

    for (let i = startIdx; i < ch.nodeIds.length; i += 1) {
      const nextId = ch.nodeIds[i];
      const nextNode = nodeById.get(nextId);
      if (!nextNode) continue;

      let existingChild = cursor.children.find(
        (c) => !c.isBookLeaf && c.node.id === nextId,
      );

      if (!existingChild) {
        const edge =
          edgeLookup.get(`${ch.chainIndex}:${cursor.node.id}->${nextId}`) ??
          edgeLookup.get(`${cursor.node.id}->${nextId}`);

        existingChild = {
          treeKey: `${cursor.treeKey}/${nextId}`,
          node: nextNode,
          edgeFromParent: edge,
          chainIndices: [ch.chainIndex],
          hiddenDescendantCount: 0,
          children: [],
        };
        cursor.children.push(existingChild);
      } else if (!existingChild.chainIndices.includes(ch.chainIndex)) {
        existingChild.chainIndices.push(ch.chainIndex);
      }

      cursor = existingChild;
    }
  }

  // Optionally attach Kütüb-i Tis'a cross-book transmission branches on key narrators
  if (includeBookBranches) {
    const attachedForNarrator = new Set<string>();
    let totalBookLeaves = 0;

    const attachCrossBookBranches = (curr: TreeNodeDatum) => {
      // Recurse into primary isnâd children first so main chain stays visually first
      const mainChildren = [...curr.children];
      for (const child of mainChildren) {
        attachCrossBookBranches(child);
      }

      const n = curr.node;
      if (
        n.role === 'prophet' ||
        n.role === 'compiler' ||
        n.role === 'book' ||
        attachedForNarrator.has(n.id) ||
        totalBookLeaves >= 10
      ) {
        return;
      }

      const maxPerNode = n.role === 'sahabi' ? 3 : 2;
      const otherBooks = KUTUBI_TISA_BOOKS.filter(
        (b) => b.id !== data.bookId && (n.byBook[b.id] ?? 0) > 0,
      )
        .sort((a, b) => (n.byBook[b.id] ?? 0) - (n.byBook[a.id] ?? 0))
        .slice(0, maxPerNode);

      if (otherBooks.length === 0) return;
      attachedForNarrator.add(n.id);

      for (const bMeta of otherBooks) {
        if (totalBookLeaves >= 10) break;
        const freq = n.byBook[bMeta.id] ?? 0;
        const byBookSingle = KUTUBI_TISA_BOOKS.reduce(
          (acc, b) => {
            acc[b.id] = b.id === bMeta.id ? freq : 0;
            return acc;
          },
          {} as Record<BookId, number>,
        );

        const syntheticNode: IsnadGraphNode = {
          id: `branch-book:${n.id}:${bMeta.id}`,
          nameTr: bMeta.shortTitle,
          nameAr: bMeta.arabicTitle,
          role: 'book',
          roleLabelTr: 'Kütüb-i Tis’a Kolu',
          tabakaIndex: n.tabakaIndex + 1,
          chainIndices: curr.chainIndices,
          deathHijri: `${bMeta.authorDeathHijri} / ${bMeta.authorDeathGregorian}`,
          bioNote: `${n.nameTr} râvîsinin ${bMeta.title} (${bMeta.author}) eserindeki rivayet bağlantısı.`,
          reliabilityGrade: 'Kütüb-i Tis’a Kaynak Eseri',
          reliabilityTier: 'book',
          reliabilityNote: `${bMeta.author} tarafından telif edilen bu eserde ${n.nameTr} adına ${freq.toLocaleString('tr-TR')} rivayet kaydı bulunmaktadır.`,
          authenticityLevel: 'sahih',
          authenticityLabelTr: 'Sahîh',
          totalOccurrences: freq,
          booksCovered: 1,
          byBook: byBookSingle,
          sampleHadiths: n.sampleHadiths.filter((s) => s.bookId === bMeta.id),
        };

        curr.children.push({
          treeKey: `${curr.treeKey}/book:${bMeta.id}`,
          node: syntheticNode,
          isBookLeaf: true,
          bookId: bMeta.id,
          bookFreq: freq,
          edgeFromParent: {
            id: `${n.id}->book:${bMeta.id}`,
            source: n.id,
            target: syntheticNode.id,
            chainIndex: 99,
            transmissionTermAr: bMeta.arabicTitle,
            transmissionTermTr: `${freq.toLocaleString('tr-TR')} rivayet`,
            transmissionCategory: 'crossbook',
            corpusCoOccurrences: freq,
          },
          chainIndices: curr.chainIndices,
          hiddenDescendantCount: 0,
          children: [],
        });
        totalBookLeaves += 1;
      }
    };

    attachCrossBookBranches(root);
  }

  // Apply user-collapsed subtrees cleanly
  const pruneCollapsed = (curr: TreeNodeDatum): TreeNodeDatum => {
    if (collapsedKeys.has(curr.treeKey) && curr.children.length > 0) {
      return {
        ...curr,
        hiddenDescendantCount: countAllDescendants(curr),
        children: [],
      };
    }
    return {
      ...curr,
      hiddenDescendantCount: 0,
      children: curr.children.map(pruneCollapsed),
    };
  };

  return pruneCollapsed(root);
}

export const NarratorMapTab: React.FC<NarratorMapTabProps> = ({
  bookId,
  hadithNumber,
  onNavigateHadith,
}) => {
  const [viewKind, setViewKind] = useState<MapViewKind>('tree');
  const [data, setData] = useState<HadithIsnadNetworkResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [orientation, setOrientation] = useState<TreeOrientation>('horizontal');
  const [direction, setDirection] = useState<TreeDirection>('prophet-to-book');
  const [colorMode, setColorMode] = useState<MapColorMode>('reliability');
  const [includeBookBranches, setIncludeBookBranches] = useState(true);
  const [showEdgeLabels, setShowEdgeLabels] = useState(true);
  const [expanded, setExpanded] = useState(false);

  const [collapsedKeys, setCollapsedKeys] = useState<Set<string>>(() => new Set());
  const [selectedTreeKey, setSelectedTreeKey] = useState<string | null>(null);
  const [isBioPanelOpen, setIsBioPanelOpen] = useState(false);
  const [hoveredTreeKey, setHoveredTreeKey] = useState<string | null>(null);

  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false,
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const zoomBehaviorRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const fitTransformRef = useRef<d3.ZoomTransform>(d3.zoomIdentity);

  const [viewport, setViewport] = useState<{ width: number; height: number }>({
    width: 820,
    height: 460,
  });

  // Track light/dark theme toggles on <html>
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains('dark'));
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  // Measure SVG viewport responsively
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 160) {
        setViewport({
          width: Math.round(rect.width),
          height: expanded ? 620 : 470,
        });
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [expanded, viewKind, data]);

  // Fetch isnad hierarchy data whenever hadith changes
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setCollapsedKeys(new Set());
    setHoveredTreeKey(null);

    fetch(`/api/hadith/${encodeURIComponent(bookId)}/${hadithNumber}/isnad-network`)
      .then(async (res) => {
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || 'Râvî haritası verisi yüklenemedi.');
        }
        return (await res.json()) as HadithIsnadNetworkResponse;
      })
      .then((payload) => {
        if (cancelled) return;
        setData(payload);
        // If the hadith already has 2+ distinct isnâd chains, keep cross-book branches off initially to spotlight the primary chains; otherwise turn on to show rich branching
        setIncludeBookBranches(payload.chainCount <= 1);
        setSelectedTreeKey(null);
        setIsBioPanelOpen(false);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Râvî haritası oluşturulurken bir hata oluştu.',
        );
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [bookId, hadithNumber]);

  const treeRootDatum = useMemo(() => {
    if (!data) return null;
    return buildIsnadHierarchy(data, direction, includeBookBranches, collapsedKeys);
  }, [data, direction, includeBookBranches, collapsedKeys]);

  // Flatten visible tree nodes for lookup & default selection
  const flatTreeMap = useMemo(() => {
    const map = new Map<string, TreeNodeDatum>();
    if (!treeRootDatum) return map;
    const walk = (n: TreeNodeDatum) => {
      map.set(n.treeKey, n);
      for (const c of n.children) walk(c);
    };
    walk(treeRootDatum);
    return map;
  }, [treeRootDatum]);

  // Ensure a meaningful default selected narrator (prefer Sahâbî)
  useEffect(() => {
    if (!treeRootDatum) return;
    if (selectedTreeKey && flatTreeMap.has(selectedTreeKey)) return;
    const all = Array.from(flatTreeMap.values());
    const preferred =
      all.find((t) => !t.isBookLeaf && t.node.role === 'sahabi') ??
      all.find((t) => !t.isBookLeaf && t.node.role !== 'prophet' && t.node.role !== 'compiler') ??
      treeRootDatum;
    setSelectedTreeKey(preferred.treeKey);
  }, [treeRootDatum, flatTreeMap, selectedTreeKey]);

  const selectedTreeNode = selectedTreeKey ? flatTreeMap.get(selectedTreeKey) ?? null : null;
  const selectedNode = selectedTreeNode?.node ?? null;

  // Compute direct teachers & students for the selected narrator in this hadith
  const selectedNodeRelations = useMemo(() => {
    if (!data || !selectedNode || selectedNode.role === 'book') {
      return { incoming: [], outgoing: [] } as {
        incoming: Array<{ edge: IsnadGraphEdge; peer: IsnadGraphNode }>;
        outgoing: Array<{ edge: IsnadGraphEdge; peer: IsnadGraphNode }>;
      };
    }
    const nodeById = new Map(data.nodes.map((n) => [n.id, n]));
    const incoming: Array<{ edge: IsnadGraphEdge; peer: IsnadGraphNode }> = [];
    const outgoing: Array<{ edge: IsnadGraphEdge; peer: IsnadGraphNode }> = [];

    for (const edge of data.edges) {
      if (edge.target === selectedNode.id) {
        const peer = nodeById.get(edge.source);
        if (peer && !incoming.some((x) => x.peer.id === peer.id)) {
          incoming.push({ edge, peer });
        }
      } else if (edge.source === selectedNode.id) {
        const peer = nodeById.get(edge.target);
        if (peer && !outgoing.some((x) => x.peer.id === peer.id)) {
          outgoing.push({ edge, peer });
        }
      }
    }
    return { incoming, outgoing };
  }, [data, selectedNode]);

  // Jump from a narrator ID (e.g. clicking a teacher/student inside the bio side panel) to its tree node
  const handleSelectNarratorById = useCallback(
    (nodeId: string) => {
      for (const [treeKey, datum] of flatTreeMap.entries()) {
        if (!datum.isBookLeaf && datum.node.id === nodeId) {
          setSelectedTreeKey(treeKey);
          setIsBioPanelOpen(true);
          return;
        }
      }
    },
    [flatTreeMap],
  );

  const toggleCollapseNode = useCallback((treeKey: string) => {
    setCollapsedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(treeKey)) {
        next.delete(treeKey);
      } else {
        next.add(treeKey);
      }
      return next;
    });
  }, []);

  const handleZoomBy = useCallback((factor: number) => {
    if (!svgRef.current || !zoomBehaviorRef.current) return;
    d3.select(svgRef.current)
      .transition()
      .duration(220)
      .call(zoomBehaviorRef.current.scaleBy, factor);
  }, []);

  const handleFitView = useCallback(() => {
    if (!svgRef.current || !zoomBehaviorRef.current) return;
    d3.select(svgRef.current)
      .transition()
      .duration(280)
      .call(zoomBehaviorRef.current.transform, fitTransformRef.current);
  }, []);

  // ==================== D3 HIERARCHICAL TREE RENDERING ====================
  useEffect(() => {
    if (viewKind !== 'tree' || !treeRootDatum || !svgRef.current) return;

    const svgEl = svgRef.current;
    const { width, height } = viewport;
    const roleStyles = getRoleStyles(isDark);

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const CARD_W = 196;
    const CARD_H = 68;
    const LEAF_W = 152;
    const LEAF_H = 44;

    const getCardDims = (d: TreeNodeDatum) =>
      d.isBookLeaf ? { w: LEAF_W, h: LEAF_H } : { w: CARD_W, h: CARD_H };

    const hierarchy = d3.hierarchy<TreeNodeDatum>(treeRootDatum, (d) => d.children);

    // Compute D3 tidy tree layout
    const treeLayout =
      orientation === 'horizontal'
        ? d3
            .tree<TreeNodeDatum>()
            .nodeSize([94, 272])
            .separation((a, b) => {
              const aLeaf = a.data.isBookLeaf;
              const bLeaf = b.data.isBookLeaf;
              if (aLeaf && bLeaf) return 0.72;
              return a.parent === b.parent ? 1.05 : 1.28;
            })
        : d3
            .tree<TreeNodeDatum>()
            .nodeSize([220, 146])
            .separation((a, b) => {
              const aLeaf = a.data.isBookLeaf;
              const bLeaf = b.data.isBookLeaf;
              if (aLeaf && bLeaf) return 0.85;
              return a.parent === b.parent ? 1.04 : 1.2;
            });

    const laidOut = treeLayout(hierarchy);
    const descendants = laidOut.descendants();
    const links = laidOut.links();

    // Map D3 tree coordinates to screen coordinates (x, y)
    const posOf = (d: d3.HierarchyPointNode<TreeNodeDatum>) =>
      orientation === 'horizontal' ? { x: d.y, y: d.x } : { x: d.x, y: d.y };

    // Compute exact bounding box for auto-fit centering
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const d of descendants) {
      const p = posOf(d);
      const { w, h } = getCardDims(d.data);
      minX = Math.min(minX, p.x - w / 2);
      maxX = Math.max(maxX, p.x + w / 2);
      minY = Math.min(minY, p.y - h / 2);
      maxY = Math.max(maxY, p.y + h / 2);
    }

    const pad = 42;
    const contentW = Math.max(200, maxX - minX);
    const contentH = Math.max(140, maxY - minY);
    const scale = Math.min(
      1.04,
      Math.max(0.4, Math.min((width - pad * 2) / contentW, (height - pad * 2) / contentH)),
    );
    const tx = width / 2 - ((minX + maxX) / 2) * scale;
    const ty = height / 2 - ((minY + maxY) / 2) * scale;
    const initialTransform = d3.zoomIdentity.translate(tx, ty).scale(scale);
    fitTransformRef.current = initialTransform;

    // Highlighted ancestor lineage for hovered or selected node
    const focusKey = hoveredTreeKey ?? selectedTreeKey;
    const lineageKeys = new Set<string>();
    if (focusKey) {
      const targetNode = descendants.find((d) => d.data.treeKey === focusKey);
      if (targetNode) {
        for (const anc of targetNode.ancestors()) {
          lineageKeys.add(anc.data.treeKey);
        }
        // Also highlight immediate children of focused node
        for (const child of targetNode.children ?? []) {
          lineageKeys.add(child.data.treeKey);
        }
      }
    }

    // Palette tokens for SVG elements
    const authStyles = getAuthenticityStyles(isDark);
    const cardFill = isDark ? '#201F1C' : '#FFFFFF';
    const leafFill = isDark ? '#191815' : '#F6F3EC';
    const cardStroke = isDark ? '#3F3C36' : '#D8D1C5';
    const activeStroke = isDark ? '#34D399' : '#14532D';
    const textPrimary = isDark ? '#F5F5F4' : '#1C1917';
    const textMuted = isDark ? '#A8A29E' : '#57534E';
    const linkDefault = isDark ? '#68635D' : '#A8A29E';
    const linkBranch = isDark ? '#92400E' : '#B45309';
    const labelBg = isDark ? '#151412' : '#FAF8F4';

    // Arrowhead markers
    const defs = svg.append('defs');
    const addMarker = (id: string, color: string) => {
      defs
        .append('marker')
        .attr('id', id)
        .attr('viewBox', '0 -4 8 8')
        .attr('refX', 7)
        .attr('refY', 0)
        .attr('markerWidth', 6)
        .attr('markerHeight', 6)
        .attr('orient', 'auto')
        .append('path')
        .attr('d', 'M0,-3.5L7.5,0L0,3.5Z')
        .attr('fill', color);
    };
    addMarker('tree-arrow-default', linkDefault);
    addMarker('tree-arrow-active', activeStroke);
    addMarker('tree-arrow-branch', linkBranch);
    addMarker('tree-arrow-sahih', authStyles.sahih.link);
    addMarker('tree-arrow-hasen', authStyles.hasen.link);
    addMarker('tree-arrow-zayif', authStyles.zayif.link);

    const rootG = svg.append('g').attr('class', 'narrator-tree-root');

    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.32, 2.2])
      .on('zoom', (event) => {
        rootG.attr('transform', event.transform.toString());
      });
    zoomBehaviorRef.current = zoom;
    svg.call(zoom);
    svg.call(zoom.transform, initialTransform);

    // Subtle tabaka depth guide lines
    const depthCoords = new Map<number, number>();
    for (const d of descendants) {
      if (!depthCoords.has(d.depth)) {
        const p = posOf(d);
        depthCoords.set(d.depth, orientation === 'horizontal' ? p.x : p.y);
      }
    }

    const guidesG = rootG.append('g').attr('class', 'depth-guides').attr('pointer-events', 'none');
    for (const [depth, coord] of depthCoords.entries()) {
      if (orientation === 'horizontal') {
        guidesG
          .append('line')
          .attr('x1', coord)
          .attr('x2', coord)
          .attr('y1', minY - 26)
          .attr('y2', maxY + 26)
          .attr('stroke', isDark ? 'rgba(255,255,255,0.04)' : 'rgba(28,25,23,0.05)')
          .attr('stroke-dasharray', '3 5');
        guidesG
          .append('text')
          .attr('x', coord)
          .attr('y', minY - 34)
          .attr('text-anchor', 'middle')
          .attr('font-size', '10px')
          .attr('font-weight', '600')
          .attr('letter-spacing', '0.08em')
          .attr('fill', textMuted)
          .text(depth === 0 ? 'KÖK' : `${depth}. TABAKA`);
      } else {
        guidesG
          .append('line')
          .attr('x1', minX - 24)
          .attr('x2', maxX + 24)
          .attr('y1', coord)
          .attr('y2', coord)
          .attr('stroke', isDark ? 'rgba(255,255,255,0.04)' : 'rgba(28,25,23,0.05)')
          .attr('stroke-dasharray', '3 5');
      }
    }

    // D3 Bézier Link Path Generator connecting card edges cleanly
    const horizGen = d3
      .linkHorizontal<{ source: [number, number]; target: [number, number] }, [number, number]>()
      .x((d) => d[0])
      .y((d) => d[1]);
    const vertGen = d3
      .linkVertical<{ source: [number, number]; target: [number, number] }, [number, number]>()
      .x((d) => d[0])
      .y((d) => d[1]);

    const computeLinkGeom = (l: d3.HierarchyPointLink<TreeNodeDatum>) => {
      const sp = posOf(l.source);
      const tp = posOf(l.target);
      const sd = getCardDims(l.source.data);
      const td = getCardDims(l.target.data);

      let start: [number, number];
      let end: [number, number];

      if (orientation === 'horizontal') {
        start = [sp.x + sd.w / 2, sp.y];
        end = [tp.x - td.w / 2 - 5, tp.y];
      } else {
        start = [sp.x, sp.y + sd.h / 2];
        end = [tp.x, tp.y - td.h / 2 - 5];
      }

      const dStr =
        orientation === 'horizontal'
          ? horizGen({ source: start, target: end }) ?? ''
          : vertGen({ source: start, target: end }) ?? '';

      return {
        d: dStr,
        midX: (start[0] + end[0]) / 2,
        midY: (start[1] + end[1]) / 2,
      };
    };

    // Compute reliability authenticity level for an isnad link (follows weaker endpoint)
    const linkAuthLevel = (l: d3.HierarchyPointLink<TreeNodeDatum>): IsnadAuthenticityLevel =>
      weakestAuthenticity(
        getNodeAuthenticityLevel(l.source.data.node),
        getNodeAuthenticityLevel(l.target.data.node),
      );

    // Draw Links Layer
    const linksG = rootG.append('g').attr('class', 'tree-links');
    linksG
      .selectAll<SVGPathElement, d3.HierarchyPointLink<TreeNodeDatum>>('path')
      .data(links)
      .join('path')
      .attr('fill', 'none')
      .attr('d', (l) => computeLinkGeom(l).d)
      .attr('stroke', (l) => {
        if (l.target.data.isBookLeaf) return linkBranch;
        if (colorMode === 'reliability') {
          return authStyles[linkAuthLevel(l)].link;
        }
        const isLineage =
          lineageKeys.has(l.source.data.treeKey) && lineageKeys.has(l.target.data.treeKey);
        if (isLineage) return activeStroke;
        return linkDefault;
      })
      .attr('stroke-width', (l) => {
        const isLineage =
          lineageKeys.has(l.source.data.treeKey) && lineageKeys.has(l.target.data.treeKey);
        if (isLineage) return 2.8;
        return l.target.data.isBookLeaf ? 1.4 : colorMode === 'reliability' ? 2.2 : 1.9;
      })
      .attr('stroke-dasharray', (l) => {
        if (l.target.data.isBookLeaf) return '5 4';
        if (colorMode === 'reliability' && linkAuthLevel(l) === 'zayif') return '6 3';
        return 'none';
      })
      .attr('stroke-opacity', (l) => {
        if (!focusKey) return l.target.data.isBookLeaf ? 0.72 : 0.92;
        const isLineage =
          lineageKeys.has(l.source.data.treeKey) && lineageKeys.has(l.target.data.treeKey);
        return isLineage ? 1 : 0.25;
      })
      .attr('marker-end', (l) => {
        if (l.target.data.isBookLeaf) return 'url(#tree-arrow-branch)';
        if (colorMode === 'reliability') {
          return `url(#tree-arrow-${linkAuthLevel(l)})`;
        }
        const isLineage =
          lineageKeys.has(l.source.data.treeKey) && lineageKeys.has(l.target.data.treeKey);
        if (isLineage) return 'url(#tree-arrow-active)';
        return 'url(#tree-arrow-default)';
      });

    // Edge Midpoint Sîga / Transmission Labels
    if (showEdgeLabels) {
      const labelG = rootG.append('g').attr('class', 'tree-link-labels').attr('pointer-events', 'none');
      labelG
        .selectAll<SVGTextElement, d3.HierarchyPointLink<TreeNodeDatum>>('text')
        .data(links.filter((l) => Boolean(l.target.data.edgeFromParent?.transmissionTermTr)))
        .join('text')
        .attr('x', (l) => computeLinkGeom(l).midX)
        .attr('y', (l) => computeLinkGeom(l).midY - (orientation === 'horizontal' ? 7 : 0))
        .attr('text-anchor', 'middle')
        .attr('dominant-baseline', 'central')
        .attr('font-size', '9.5px')
        .attr('font-weight', '600')
        .attr('fill', (l) => {
          if (l.target.data.isBookLeaf) return linkBranch;
          if (colorMode === 'reliability') {
            return authStyles[linkAuthLevel(l)].accent;
          }
          const isLineage =
            lineageKeys.has(l.source.data.treeKey) && lineageKeys.has(l.target.data.treeKey);
          if (isLineage) return activeStroke;
          return textMuted;
        })
        .attr('opacity', (l) => {
          if (!focusKey) return 0.94;
          const isLineage =
            lineageKeys.has(l.source.data.treeKey) && lineageKeys.has(l.target.data.treeKey);
          return isLineage ? 1 : 0.25;
        })
        .attr('paint-order', 'stroke')
        .attr('stroke', labelBg)
        .attr('stroke-width', 4)
        .attr('stroke-linejoin', 'round')
        .text((l) => {
          const raw = l.target.data.edgeFromParent?.transmissionTermTr ?? '';
          return l.target.data.isBookLeaf ? raw : raw.split(' ')[0];
        });
    }

    // Draw Narrator & Book Branch Cards
    const nodesG = rootG.append('g').attr('class', 'tree-nodes');
    const nodeGroups = nodesG
      .selectAll<SVGGElement, d3.HierarchyPointNode<TreeNodeDatum>>('g')
      .data(descendants, (d) => d.data.treeKey)
      .join('g')
      .attr('transform', (d) => {
        const p = posOf(d);
        return `translate(${p.x.toFixed(1)},${p.y.toFixed(1)})`;
      })
      .attr('opacity', (d) => {
        if (!focusKey) return 1;
        return lineageKeys.has(d.data.treeKey) ? 1 : 0.34;
      })
      .style('cursor', 'pointer')
      .on('mouseenter', (_event, d) => {
        setHoveredTreeKey(d.data.treeKey);
      })
      .on('mouseleave', () => {
        setHoveredTreeKey(null);
      })
      .on('click', (event, d) => {
        event.stopPropagation();
        setSelectedTreeKey(d.data.treeKey);
        setIsBioPanelOpen(true);
      })
      .on('dblclick', (event, d) => {
        event.stopPropagation();
        if ((d.children && d.children.length > 0) || d.data.hiddenDescendantCount > 0) {
          toggleCollapseNode(d.data.treeKey);
        }
      });

    // Main card container rect
    nodeGroups
      .append('rect')
      .attr('x', (d) => -getCardDims(d.data).w / 2)
      .attr('y', (d) => -getCardDims(d.data).h / 2)
      .attr('width', (d) => getCardDims(d.data).w)
      .attr('height', (d) => getCardDims(d.data).h)
      .attr('rx', 3)
      .attr('fill', (d) => (d.data.isBookLeaf ? leafFill : cardFill))
      .attr('stroke', (d) => {
        if (d.data.isBookLeaf) return isDark ? '#78350F' : '#D6B88C';
        const auth = authStyles[getNodeAuthenticityLevel(d.data.node)];
        if (d.data.treeKey === selectedTreeKey) {
          return colorMode === 'reliability' ? auth.accent : activeStroke;
        }
        if (colorMode === 'reliability') return auth.cardBorder;
        return cardStroke;
      })
      .attr('stroke-width', (d) => (d.data.treeKey === selectedTreeKey ? 2.2 : 1.25))
      .attr('stroke-dasharray', (d) => (d.data.isBookLeaf ? '4 3' : 'none'));

    // Top 3.5px accent bar on narrator cards: Green (Sahih) / Yellow (Hasen) / Red (Zayif) or Role accent
    nodeGroups
      .filter((d) => !d.data.isBookLeaf)
      .append('rect')
      .attr('x', -CARD_W / 2)
      .attr('y', -CARD_H / 2)
      .attr('width', CARD_W)
      .attr('height', 3.5)
      .attr('rx', 1)
      .attr('fill', (d) =>
        colorMode === 'reliability'
          ? authStyles[getNodeAuthenticityLevel(d.data.node)].accent
          : roleStyles[d.data.node.role].accent,
      );

    // Narrator Card Content
    const narratorCards = nodeGroups.filter((d) => !d.data.isBookLeaf);

    // Line 1 Left: Role kicker
    narratorCards
      .append('text')
      .attr('x', -CARD_W / 2 + 11)
      .attr('y', -CARD_H / 2 + 18)
      .attr('text-anchor', 'start')
      .attr('font-size', '9px')
      .attr('font-weight', '700')
      .attr('letter-spacing', '0.07em')
      .attr('fill', (d) => roleStyles[d.data.node.role].accent)
      .text((d) => roleStyles[d.data.node.role].label.toLocaleUpperCase('tr-TR'));

    // Line 1 Right: Color-coded reliability indicator dot + explicit SAHÎH / HASEN / ZAYIF label
    narratorCards
      .append('circle')
      .attr('cx', (d) => {
        const lvl = getNodeAuthenticityLevel(d.data.node);
        const labelLen = authStyles[lvl].labelTr.length;
        return CARD_W / 2 - 11 - labelLen * 6.2 - 5;
      })
      .attr('cy', -CARD_H / 2 + 14.5)
      .attr('r', 3.2)
      .attr('fill', (d) => authStyles[getNodeAuthenticityLevel(d.data.node)].dot);

    narratorCards
      .append('text')
      .attr('x', CARD_W / 2 - 11)
      .attr('y', -CARD_H / 2 + 18)
      .attr('text-anchor', 'end')
      .attr('font-size', '8.8px')
      .attr('font-weight', '700')
      .attr('letter-spacing', '0.05em')
      .attr('fill', (d) => authStyles[getNodeAuthenticityLevel(d.data.node)].accent)
      .text((d) => authStyles[getNodeAuthenticityLevel(d.data.node)].labelTr.toLocaleUpperCase('tr-TR'));

    // Line 2: Turkish Narrator Name
    narratorCards
      .append('text')
      .attr('x', -CARD_W / 2 + 11)
      .attr('y', -CARD_H / 2 + 38)
      .attr('text-anchor', 'start')
      .attr('font-size', '12.5px')
      .attr('font-weight', '600')
      .attr('fill', textPrimary)
      .text((d) => truncateText(d.data.node.nameTr, 24));

    // Line 3 Left: Death Year + Short Reliability Grade
    narratorCards
      .append('text')
      .attr('x', -CARD_W / 2 + 11)
      .attr('y', -CARD_H / 2 + 56)
      .attr('text-anchor', 'start')
      .attr('font-size', '9.8px')
      .attr('fill', textMuted)
      .text((d) => {
        const n = d.data.node;
        const parts: string[] = [];
        const death = formatDeathYear(n.deathHijri);
        if (death) parts.push(death);
        const rel = shortReliabilityLabel(n);
        if (rel) parts.push(rel);
        return truncateText(parts.join(' · '), 21);
      });

    // Line 3 Right: Corpus occurrence count
    narratorCards
      .append('text')
      .attr('x', CARD_W / 2 - 11)
      .attr('y', -CARD_H / 2 + 56)
      .attr('text-anchor', 'end')
      .attr('font-size', '9.2px')
      .attr('font-weight', '600')
      .style('font-variant-numeric', 'tabular-nums')
      .attr('fill', textMuted)
      .text((d) => {
        if (d.data.node.role === 'prophet') return 'ﷺ';
        if (d.data.node.totalOccurrences > 0) {
          return `${formatCompact(d.data.node.totalOccurrences)} riv.`;
        }
        return '';
      });

    // Book Leaf Branch Content
    const bookCards = nodeGroups.filter((d) => Boolean(d.data.isBookLeaf));

    bookCards
      .append('text')
      .attr('x', -LEAF_W / 2 + 10)
      .attr('y', -LEAF_H / 2 + 18)
      .attr('text-anchor', 'start')
      .attr('font-size', '11px')
      .attr('font-weight', '600')
      .attr('fill', isDark ? '#FDE68A' : '#854D0E')
      .text((d) => truncateText(d.data.node.nameTr, 19));

    bookCards
      .append('text')
      .attr('x', -LEAF_W / 2 + 10)
      .attr('y', -LEAF_H / 2 + 34)
      .attr('text-anchor', 'start')
      .attr('font-size', '9.5px')
      .style('font-variant-numeric', 'tabular-nums')
      .attr('fill', textMuted)
      .text((d) => `${(d.data.bookFreq ?? 0).toLocaleString('tr-TR')} rivayet`);

    // Collapsed branch indicator (+N)
    const collapsedNodes = nodeGroups.filter((d) => d.data.hiddenDescendantCount > 0);
    collapsedNodes
      .append('rect')
      .attr('x', orientation === 'horizontal' ? CARD_W / 2 - 14 : -18)
      .attr('y', orientation === 'horizontal' ? -10 : CARD_H / 2 - 8)
      .attr('width', 34)
      .attr('height', 19)
      .attr('rx', 2)
      .attr('fill', activeStroke);

    collapsedNodes
      .append('text')
      .attr('x', orientation === 'horizontal' ? CARD_W / 2 + 3 : -1)
      .attr('y', orientation === 'horizontal' ? 0 : CARD_H / 2 + 2)
      .attr('text-anchor', 'middle')
      .attr('dominant-baseline', 'central')
      .attr('font-size', '10px')
      .attr('font-weight', '700')
      .attr('fill', isDark ? '#052E16' : '#FAF8F4')
      .text((d) => `+${d.data.hiddenDescendantCount}`);

    svg.on('click', () => {
      setHoveredTreeKey(null);
    });
  }, [
    viewKind,
    treeRootDatum,
    viewport,
    orientation,
    colorMode,
    showEdgeLabels,
    isDark,
    selectedTreeKey,
    hoveredTreeKey,
    toggleCollapseNode,
  ]);

  const narratorCount = useMemo(() => {
    if (!data) return 0;
    return data.nodes.filter(
      (n) => n.role !== 'prophet' && n.role !== 'compiler' && n.role !== 'book',
    ).length;
  }, [data]);

  const maxBookCountForSelected = useMemo(() => {
    if (!selectedNode) return 1;
    return Math.max(1, ...KUTUBI_TISA_BOOKS.map((b) => selectedNode.byBook[b.id] ?? 0));
  }, [selectedNode]);

  const roleLegend = useMemo(() => {
    const pal = getRoleStyles(isDark);
    const list: Array<{ role: IsnadNodeRole; accent: string; label: string }> = [
      { role: 'prophet', accent: pal.prophet.accent, label: pal.prophet.label },
      { role: 'sahabi', accent: pal.sahabi.accent, label: pal.sahabi.label },
      { role: 'tabiin', accent: pal.tabiin.accent, label: pal.tabiin.label },
      { role: 'etba', accent: pal.etba.accent, label: pal.etba.label },
      { role: 'seyh', accent: pal.seyh.accent, label: pal.seyh.label },
      { role: 'compiler', accent: pal.compiler.accent, label: pal.compiler.label },
    ];
    return list;
  }, [isDark]);

  // If user switched to free-force network view inside this tab, delegate cleanly
  if (viewKind === 'network') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center border border-stone-200 bg-white dark:border-stone-700 dark:bg-[#1C1B18]">
            <button
              type="button"
              onClick={() => setViewKind('tree')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-600 whitespace-nowrap transition-colors hover:text-stone-950 dark:text-stone-300 dark:hover:text-stone-100"
            >
              <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Hiyerarşik Şecere</span>
            </button>
            <button
              type="button"
              onClick={() => setViewKind('network')}
              className="inline-flex items-center gap-1.5 border-l border-stone-200 bg-[#14532D] px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap dark:border-stone-700 dark:bg-emerald-800"
            >
              <Network className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Serbest İsnâd Ağı</span>
            </button>
          </div>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Râvî düğümlerini sürükleyerek serbest etkileşimli ağ kipinde inceleyin.
          </p>
        </div>

        <IsnadNetworkGraph
          bookId={bookId}
          hadithNumber={hadithNumber}
          onNavigateHadith={onNavigateHadith}
        />
      </div>
    );
  }

  const canToggleCollapseSelected =
    selectedTreeNode &&
    (selectedTreeNode.children.length > 0 || selectedTreeNode.hiddenDescendantCount > 0);

  return (
    <div className="space-y-6">
      {/* Top Toolbar & View Switch */}
      <section className="border border-stone-200/90 bg-white dark:border-stone-800 dark:bg-[#1C1B18]">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200/80 px-5 py-4 dark:border-stone-800">
          <div>
            <div className="flex items-center gap-2">
              <GitBranch
                className="h-4 w-4 text-[#14532D] dark:text-emerald-400"
                aria-hidden="true"
              />
              <h3 className="font-display text-xl font-semibold text-stone-900 dark:text-stone-100">
                Hiyerarşik Râvî Haritası (İsnâd Şeceresi)
              </h3>
            </div>
            {data ? (
              <p className="mt-1 text-xs tabular-nums text-stone-500 dark:text-stone-400">
                <span>{narratorCount} râvî</span>
                <span className="mx-1.5 text-stone-300 dark:text-stone-600">·</span>
                <span>{data.chainCount} sened tarîki</span>
                <span className="mx-1.5 text-stone-300 dark:text-stone-600">·</span>
                <span>
                  {data.sourceChannel === 'arabic-full'
                    ? 'Arapça tam isnâd analizinden'
                    : data.sourceChannel === 'arabic-short'
                      ? 'Arapça isnâd kaydından'
                      : 'Türkçe râvî kaydından'}
                </span>
              </p>
            ) : (
              <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                Râvîlerin tabaka sırasına göre dallanmış hiyerarşik rivayet şeması
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Switch between Hierarchical Tree and Force Network */}
            <div className="inline-flex items-center border border-stone-200 bg-stone-50 dark:border-stone-700 dark:bg-stone-900">
              <button
                type="button"
                onClick={() => setViewKind('tree')}
                className="inline-flex items-center gap-1.5 bg-[#14532D] px-2.5 py-1.5 text-xs font-semibold text-white whitespace-nowrap dark:bg-emerald-800"
              >
                <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Hiyerarşik Şecere</span>
              </button>
              <button
                type="button"
                onClick={() => setViewKind('network')}
                className="inline-flex items-center gap-1.5 border-l border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 whitespace-nowrap transition-colors hover:text-stone-950 dark:border-stone-700 dark:text-stone-300 dark:hover:text-stone-100"
              >
                <Network className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Serbest Ağ</span>
              </button>
            </div>

            {/* Color Highlighting Mode Toggle: Reliability (Sahih/Hasen/Zayif) vs Tabaka */}
            <div
              role="group"
              aria-label="İsnâd renk vurgusu"
              className="inline-flex items-center rounded border border-stone-200 bg-stone-50 p-0.5 dark:border-stone-700 dark:bg-stone-900"
            >
              {(
                [
                  ['reliability', 'Güvenilirlik Rengi'],
                  ['role', 'Tabaka Rengi'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setColorMode(mode)}
                  className={`rounded-xs px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                    colorMode === mode
                      ? 'bg-white text-stone-900 shadow-xs dark:bg-stone-700 dark:text-stone-100'
                      : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Orientation Toggle: Horizontal vs Vertical Tree */}
            <div
              role="group"
              aria-label="Ağaç yönelimi"
              className="inline-flex items-center rounded border border-stone-200 bg-stone-50 p-0.5 dark:border-stone-700 dark:bg-stone-900"
            >
              {(
                [
                  ['horizontal', 'Yatay Ağaç'],
                  ['vertical', 'Dikey Şecere'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setOrientation(mode)}
                  className={`rounded-xs px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                    orientation === mode
                      ? 'bg-white text-stone-900 shadow-xs dark:bg-stone-700 dark:text-stone-100'
                      : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Direction Flip */}
            <button
              type="button"
              onClick={() =>
                setDirection((d) =>
                  d === 'prophet-to-book' ? 'book-to-prophet' : 'prophet-to-book',
                )
              }
              title="İsnâd akış yönünü tersine çevir"
              className="inline-flex items-center gap-1.5 rounded border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 whitespace-nowrap transition-colors hover:border-[#14532D]/40 hover:text-[#14532D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:text-emerald-400"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {direction === 'prophet-to-book' ? 'Kaynak → Musannif' : 'Musannif → Kaynak'}
              </span>
            </button>

            {/* Cross-Book Branch Toggle */}
            <button
              type="button"
              onClick={() => setIncludeBookBranches((v) => !v)}
              aria-pressed={includeBookBranches}
              className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                includeBookBranches
                  ? 'border-[#854D0E] bg-[#854D0E]/10 text-[#854D0E] dark:border-amber-600 dark:bg-amber-950/50 dark:text-amber-300'
                  : 'border-stone-200 bg-white text-stone-600 hover:text-stone-950 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300'
              }`}
            >
              <GitFork className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Kütüb-i Tis’a Dalları</span>
            </button>

            {/* Edge Sîga Labels Toggle */}
            <button
              type="button"
              onClick={() => setShowEdgeLabels((v) => !v)}
              aria-pressed={showEdgeLabels}
              className={`rounded border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                showEdgeLabels
                  ? 'border-stone-300 bg-stone-100 text-stone-900 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100'
                  : 'border-stone-200 bg-white text-stone-600 hover:text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-400'
              }`}
            >
              Sîga Etiketleri
            </button>

            {/* Zoom & Expand Controls */}
            <div className="inline-flex items-center rounded border border-stone-200 bg-white dark:border-stone-700 dark:bg-stone-900">
              <button
                type="button"
                onClick={() => handleZoomBy(1.22)}
                title="Yakınlaştır"
                aria-label="Haritayı yakınlaştır"
                className="inline-flex h-7 w-7 items-center justify-center text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleZoomBy(0.82)}
                title="Uzaklaştır"
                aria-label="Haritayı uzaklaştır"
                className="inline-flex h-7 w-7 items-center justify-center border-l border-stone-200 text-stone-600 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleFitView}
                title="Haritayı ekrana sığdır"
                aria-label="Haritayı ekrana sığdır"
                className="inline-flex h-7 w-7 items-center justify-center border-l border-stone-200 text-stone-600 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setExpanded((e) => !e)}
                title={expanded ? 'Standart yükseklik' : 'Haritayı genişlet'}
                aria-label={expanded ? 'Standart yükseklik' : 'Haritayı genişlet'}
                className="inline-flex h-7 w-7 items-center justify-center border-l border-stone-200 text-stone-600 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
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

        {/* SVG Canvas Area */}
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-2.5 px-6 py-20 text-center">
            <Loader2 className="h-5 w-5 animate-spin text-[#14532D] dark:text-emerald-400" />
            <p className="text-xs font-medium text-stone-700 dark:text-stone-300">
              İsnâd şeceresi çözümleniyor ve dallanmış râvî haritası çiziliyor…
            </p>
          </div>
        ) : error ? (
          <div className="p-6 text-xs text-red-700 dark:text-red-400">{error}</div>
        ) : treeRootDatum ? (
          <>
            {/* Color-Coded Authenticity Visual Indicator Bar (Yeşil: Sahîh · Sarı: Hasen · Kırmızı: Zayıf) */}
            {data?.chainAuthenticitySummary ? (() => {
              const summary = data.chainAuthenticitySummary;
              const totalNarr = Math.max(
                1,
                summary.counts.sahih + summary.counts.hasen + summary.counts.zayif,
              );
              const pctSahih = (summary.counts.sahih / totalNarr) * 100;
              const pctHasen = (summary.counts.hasen / totalNarr) * 100;
              const pctZayif = (summary.counts.zayif / totalNarr) * 100;
              const overallTone = getAuthenticityToneClasses(summary.overallLevel);
              const overallDot =
                summary.overallLevel === 'zayif'
                  ? 'bg-[#DC2626] dark:bg-red-400'
                  : summary.overallLevel === 'hasen'
                    ? 'bg-[#CA8A04] dark:bg-amber-400'
                    : 'bg-[#16A34A] dark:bg-emerald-400';

              return (
                <div
                  aria-label="İsnâd güvenilirlik renk göstergesi"
                  className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-b border-stone-200/80 bg-[#FAF8F4]/90 px-5 py-2.5 text-xs dark:border-stone-800 dark:bg-[#171614]"
                >
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-stone-800 dark:text-stone-200">
                      <span
                        aria-hidden="true"
                        className={`inline-block h-2.5 w-2.5 rounded-full ${overallDot}`}
                      />
                      <span>İsnâd Derecesi:</span>
                      <span className={overallTone}>{summary.overallLabelTr}</span>
                    </span>

                    {/* Proportional 3-Color Chain Reliability Meter */}
                    <div
                      className="flex h-1.5 w-24 overflow-hidden bg-stone-200 dark:bg-stone-800"
                      title={`Sahîh: ${summary.counts.sahih}, Hasen: ${summary.counts.hasen}, Zayıf: ${summary.counts.zayif}`}
                    >
                      {pctSahih > 0 ? (
                        <div
                          className="h-full bg-[#16A34A] dark:bg-emerald-400"
                          style={{ width: `${pctSahih}%` }}
                        />
                      ) : null}
                      {pctHasen > 0 ? (
                        <div
                          className="h-full bg-[#CA8A04] dark:bg-amber-400"
                          style={{ width: `${pctHasen}%` }}
                        />
                      ) : null}
                      {pctZayif > 0 ? (
                        <div
                          className="h-full bg-[#DC2626] dark:bg-red-400"
                          style={{ width: `${pctZayif}%` }}
                        />
                      ) : null}
                    </div>

                    <span className="text-[11px] tabular-nums text-stone-600 dark:text-stone-400">
                      <strong className="font-semibold text-[#15803D] dark:text-emerald-400">
                        {summary.counts.sahih}
                      </strong>{' '}
                      Sahîh
                      <span className="mx-1.5 text-stone-300 dark:text-stone-600">·</span>
                      <strong className="font-semibold text-[#A16207] dark:text-amber-400">
                        {summary.counts.hasen}
                      </strong>{' '}
                      Hasen
                      <span className="mx-1.5 text-stone-300 dark:text-stone-600">·</span>
                      <strong className="font-semibold text-[#B91C1C] dark:text-red-400">
                        {summary.counts.zayif}
                      </strong>{' '}
                      Zayıf
                    </span>
                  </div>

                  {/* Explicit Color Key (Green: Sahih, Yellow: Hasen, Red: Zayif) */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-stone-600 dark:text-stone-400">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="inline-block h-2.5 w-2.5 rounded-full bg-[#16A34A] dark:bg-emerald-400"
                      />
                      <span className="font-medium text-[#15803D] dark:text-emerald-400">
                        Yeşil: Sahîh
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="inline-block h-2.5 w-2.5 rounded-full bg-[#CA8A04] dark:bg-amber-400"
                      />
                      <span className="font-medium text-[#A16207] dark:text-amber-400">
                        Sarı: Hasen
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="inline-block h-2.5 w-2.5 rounded-full bg-[#DC2626] dark:bg-red-400"
                      />
                      <span className="font-medium text-[#B91C1C] dark:text-red-400">
                        Kırmızı: Zayıf
                      </span>
                    </span>
                  </div>
                </div>
              );
            })() : null}

            <div
              ref={containerRef}
              className="relative w-full overflow-hidden border-b border-stone-200/80 bg-[#FAF8F4] dark:border-stone-800 dark:bg-[#151412]"
              style={{ height: `${viewport.height}px` }}
            >
              <svg
                ref={svgRef}
                width={viewport.width}
                height={viewport.height}
                role="img"
                aria-label={`${data?.citation ?? ''} hadisi için dallanmış hiyerarşik râvî haritası`}
                className="block h-full w-full select-none"
              />

              {/* Interactive Biographical Side Panel (Opens on Narrator Name/Node Click) */}
              {isBioPanelOpen && selectedNode ? (
                <aside
                  role="complementary"
                  aria-label={`${selectedNode.nameTr} biyografi ve güvenilirlik kartı`}
                  className="absolute inset-y-0 right-0 z-20 flex w-full flex-col border-l border-stone-200/90 bg-white/98 shadow-xl backdrop-blur-xs sm:w-[364px] dark:border-stone-700/90 dark:bg-[#1C1B18]/98"
                >
                  {/* Sticky Header */}
                  <div className="flex items-start justify-between gap-3 border-b border-stone-200/80 px-4 py-3.5 dark:border-stone-800">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-x-1.5 text-[10.5px] font-semibold uppercase tracking-[0.11em] text-[#854D0E] dark:text-amber-400">
                        <span>{selectedNode.roleLabelTr}</span>
                        {selectedNode.region ? (
                          <>
                            <span className="text-stone-300 dark:text-stone-600">·</span>
                            <span className="inline-flex items-center gap-0.5 normal-case tracking-normal font-medium text-stone-500 dark:text-stone-400">
                              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                              {selectedNode.region}
                            </span>
                          </>
                        ) : null}
                      </p>
                      <h4 className="font-display mt-0.5 text-xl leading-snug font-semibold text-stone-900 dark:text-stone-100">
                        {selectedNode.nameTr}
                      </h4>
                      {selectedNode.nameAr ? (
                        <p
                          lang="ar"
                          dir="rtl"
                          className="font-arabic mt-0.5 text-right text-base text-stone-600 dark:text-stone-300"
                        >
                          {selectedNode.nameAr}
                        </p>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsBioPanelOpen(false)}
                      aria-label="Râvî biyografi panelini kapat"
                      title="Paneli kapat"
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-stone-400 transition-colors hover:bg-stone-100 hover:text-stone-800 dark:hover:bg-stone-800 dark:hover:text-stone-200"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  {/* Scrollable Biographical Content */}
                  <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
                    {/* Two-Cell Archival Key Facts: Vefat Yılı & Güvenilirlik Derecesi */}
                    <div className="grid grid-cols-2 divide-x divide-stone-200/80 border border-stone-200/80 bg-[#FAF8F4]/90 dark:divide-stone-800 dark:border-stone-800 dark:bg-[#151412]">
                      <div className="p-3">
                        <div className="flex items-center gap-1.5 text-[10.5px] font-medium text-stone-500 dark:text-stone-400">
                          <Calendar className="h-3.5 w-3.5 shrink-0 text-stone-400 dark:text-stone-500" aria-hidden="true" />
                          <span>Vefat Yılı</span>
                        </div>
                        <p className="mt-1 text-sm font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                          {selectedNode.deathHijri ? (
                            formatDeathYear(selectedNode.deathHijri)
                          ) : (
                            <span className="font-normal text-stone-500 italic dark:text-stone-400">
                              Kaynakta belirtilmemiş
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="p-3">
                        {(() => {
                          const lvl = getNodeAuthenticityLevel(selectedNode);
                          const tone = getAuthenticityToneClasses(lvl);
                          const dotColor =
                            lvl === 'zayif'
                              ? 'bg-[#DC2626] dark:bg-red-400'
                              : lvl === 'hasen'
                                ? 'bg-[#CA8A04] dark:bg-amber-400'
                                : 'bg-[#16A34A] dark:bg-emerald-400';
                          const authText =
                            selectedNode.authenticityLabelTr ??
                            (lvl === 'zayif' ? 'Zayıf' : lvl === 'hasen' ? 'Hasen' : 'Sahîh');

                          return (
                            <>
                              <div className="flex items-center gap-1.5 text-[10.5px] font-medium text-stone-500 dark:text-stone-400">
                                {lvl === 'zayif' ? (
                                  <AlertTriangle
                                    className={`h-3.5 w-3.5 shrink-0 ${tone}`}
                                    aria-hidden="true"
                                  />
                                ) : lvl === 'hasen' ? (
                                  <ShieldAlert
                                    className={`h-3.5 w-3.5 shrink-0 ${tone}`}
                                    aria-hidden="true"
                                  />
                                ) : selectedNode.reliabilityTier === 'sahabi' ||
                                  selectedNode.reliabilityTier === 'imam' ||
                                  selectedNode.reliabilityTier === 'source' ? (
                                  <Award
                                    className={`h-3.5 w-3.5 shrink-0 ${tone}`}
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <ShieldCheck
                                    className={`h-3.5 w-3.5 shrink-0 ${tone}`}
                                    aria-hidden="true"
                                  />
                                )}
                                <span>Güvenilirlik Derecesi</span>
                              </div>
                              <p
                                className={`mt-1 inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.04em] ${tone}`}
                              >
                                <span
                                  aria-hidden="true"
                                  className={`inline-block h-2 w-2 rounded-full ${dotColor}`}
                                />
                                <span>{authText}</span>
                              </p>
                              <p className="mt-0.5 text-[11.5px] leading-snug font-medium text-stone-700 dark:text-stone-300">
                                {selectedNode.reliabilityGrade ?? 'Kütüb-i Tis’a Râvîsi'}
                              </p>
                            </>
                          );
                        })()}
                      </div>
                    </div>

                    {/* Short Biography & Cerh-Ta'dil Assessment */}
                    {selectedNode.bioNote || selectedNode.reliabilityNote ? (
                      <div className="space-y-2 border-b border-stone-100 pb-3.5 dark:border-stone-800">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-stone-500 dark:text-stone-400">
                          Kısa Biyografi ve Cerh-Ta‘dîl
                        </p>
                        {selectedNode.bioNote ? (
                          <p className="text-xs leading-relaxed text-stone-800 dark:text-stone-200">
                            {selectedNode.bioNote}
                          </p>
                        ) : null}
                        {selectedNode.reliabilityNote ? (
                          <p className="text-[11.5px] leading-relaxed text-stone-600 dark:text-stone-400">
                            {selectedNode.reliabilityNote}
                          </p>
                        ) : null}
                      </div>
                    ) : null}

                    {/* Subtree Collapse / Expand Control */}
                    {canToggleCollapseSelected && selectedTreeNode ? (
                      <button
                        type="button"
                        onClick={() => toggleCollapseNode(selectedTreeNode.treeKey)}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-700 whitespace-nowrap transition-colors hover:border-[#14532D]/40 hover:text-[#14532D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:text-emerald-400"
                      >
                        {selectedTreeNode.hiddenDescendantCount > 0 ? (
                          <>
                            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              Alt Dalı Genişlet (+{selectedTreeNode.hiddenDescendantCount})
                            </span>
                          </>
                        ) : (
                          <>
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Bu Râvînin Alt Dalını Daralt</span>
                          </>
                        )}
                      </button>
                    ) : null}

                    {/* Direct Chain Connections (Teacher / Student Jump Links) */}
                    {selectedNodeRelations.incoming.length > 0 ||
                    selectedNodeRelations.outgoing.length > 0 ? (
                      <div className="space-y-2.5 border-b border-stone-100 pb-3.5 dark:border-stone-800">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-stone-500 dark:text-stone-400">
                          Bu İsnâddaki Rivayet Hattı
                        </p>

                        {selectedNodeRelations.incoming.length > 0 ? (
                          <div className="space-y-1">
                            <p className="text-[10.5px] text-stone-500 dark:text-stone-400">
                              Kimden Aldı (Üst Tabaka)
                            </p>
                            {selectedNodeRelations.incoming.map(({ edge, peer }) => (
                              <button
                                key={edge.id}
                                type="button"
                                onClick={() => handleSelectNarratorById(peer.id)}
                                className="flex w-full items-center justify-between gap-2 border border-stone-200/80 bg-[#FAF8F4] px-2.5 py-1.5 text-left text-xs transition-colors hover:border-[#14532D]/50 dark:border-stone-800 dark:bg-[#151412] dark:hover:border-emerald-700"
                              >
                                <div className="min-w-0">
                                  <p className="truncate font-medium text-stone-900 dark:text-stone-100">
                                    {peer.nameTr}
                                  </p>
                                  <p className="truncate text-[10.5px] text-stone-500 dark:text-stone-400">
                                    {edge.transmissionTermTr}
                                    {peer.deathHijri ? ` · ${formatDeathYear(peer.deathHijri)}` : ''}
                                  </p>
                                </div>
                                <ArrowRight
                                  className="h-3.5 w-3.5 shrink-0 text-stone-400"
                                  aria-hidden="true"
                                />
                              </button>
                            ))}
                          </div>
                        ) : null}

                        {selectedNodeRelations.outgoing.length > 0 ? (
                          <div className="space-y-1">
                            <p className="text-[10.5px] text-stone-500 dark:text-stone-400">
                              Kime Aktardı (Alt Tabaka)
                            </p>
                            {selectedNodeRelations.outgoing.map(({ edge, peer }) => (
                              <button
                                key={edge.id}
                                type="button"
                                onClick={() => handleSelectNarratorById(peer.id)}
                                className="flex w-full items-center justify-between gap-2 border border-stone-200/80 bg-[#FAF8F4] px-2.5 py-1.5 text-left text-xs transition-colors hover:border-[#14532D]/50 dark:border-stone-800 dark:bg-[#151412] dark:hover:border-emerald-700"
                              >
                                <div className="min-w-0">
                                  <p className="truncate font-medium text-stone-900 dark:text-stone-100">
                                    {peer.nameTr}
                                  </p>
                                  <p className="truncate text-[10.5px] text-stone-500 dark:text-stone-400">
                                    {edge.transmissionTermTr}
                                    {peer.deathHijri ? ` · ${formatDeathYear(peer.deathHijri)}` : ''}
                                  </p>
                                </div>
                                <ArrowRight
                                  className="h-3.5 w-3.5 shrink-0 text-stone-400"
                                  aria-hidden="true"
                                />
                              </button>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    {/* 9-Book Frequency Distribution */}
                    {selectedNode.role !== 'prophet' && selectedNode.totalOccurrences > 0 ? (
                      <div className="space-y-2 border-b border-stone-100 pb-3.5 dark:border-stone-800">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-stone-500 dark:text-stone-400">
                            Kütüb-i Tis’a Rivayetleri
                          </p>
                          <span className="text-[11px] font-medium tabular-nums text-stone-700 dark:text-stone-300">
                            {selectedNode.totalOccurrences.toLocaleString('tr-TR')} riv. ·{' '}
                            {selectedNode.booksCovered}/9 kitap
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          {KUTUBI_TISA_BOOKS.filter((b) => (selectedNode.byBook[b.id] ?? 0) > 0)
                            .sort(
                              (a, b) =>
                                (selectedNode.byBook[b.id] ?? 0) -
                                (selectedNode.byBook[a.id] ?? 0),
                            )
                            .map((b) => {
                              const count = selectedNode.byBook[b.id] ?? 0;
                              const pct = Math.max(
                                5,
                                Math.round((count / maxBookCountForSelected) * 100),
                              );
                              return (
                                <div
                                  key={b.id}
                                  className="grid grid-cols-12 items-center gap-2 text-[11px]"
                                >
                                  <span className="col-span-5 truncate text-stone-600 dark:text-stone-400">
                                    {b.shortTitle}
                                  </span>
                                  <div className="col-span-5 h-1.5 bg-stone-100 dark:bg-stone-800">
                                    <div
                                      className="h-full bg-[#14532D] dark:bg-emerald-400"
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                  <span className="col-span-2 text-right font-medium tabular-nums text-stone-700 dark:text-stone-300">
                                    {count.toLocaleString('tr-TR')}
                                  </span>
                                </div>
                              );
                            })}
                        </div>
                      </div>
                    ) : null}

                    {/* Sample Hadiths */}
                    {selectedNode.sampleHadiths.length > 0 ? (
                      <div className="space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-stone-500 dark:text-stone-400">
                          Diğer Örnek Rivayetleri
                        </p>
                        <div className="divide-y divide-stone-100 border border-stone-200/80 dark:divide-stone-800 dark:border-stone-800">
                          {selectedNode.sampleHadiths.slice(0, 3).map((sample) => (
                            <button
                              key={sample.id}
                              type="button"
                              onClick={() => onNavigateHadith(sample.bookId, sample.hadithNumber)}
                              className="flex w-full items-start justify-between gap-2.5 px-2.5 py-2 text-left transition-colors hover:bg-stone-50 dark:hover:bg-stone-900/60"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="text-[11px] font-semibold text-[#14532D] dark:text-emerald-400">
                                  {BOOKS_BY_ID[sample.bookId]?.shortTitle ?? sample.bookShortTitle}, #
                                  {sample.hadithNumber}
                                </p>
                                <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-stone-600 dark:text-stone-400">
                                  {sample.excerpt}
                                </p>
                              </div>
                              <ArrowRight
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stone-400"
                                aria-hidden="true"
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </aside>
              ) : null}
            </div>

            {/* Clean Archival Legend Footer + Quick Biography Trigger */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 text-[11px] text-stone-500 dark:text-stone-400">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                {roleLegend.map((item) => (
                  <span key={item.role} className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-block h-[3px] w-3.5"
                      style={{ backgroundColor: item.accent }}
                    />
                    <span>{item.label}</span>
                  </span>
                ))}
                {includeBookBranches ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block h-0 w-4 border-t-2 border-dashed border-[#854D0E] dark:border-amber-500" />
                    <span>Kütüb-i Tis’a Kolu</span>
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <span>
                  Biyografi ve güvenilirlik kartı için râvî ismine tıklayın · Dalı daraltmak için çift tıklayın
                </span>
                {selectedNode && !isBioPanelOpen ? (
                  <button
                    type="button"
                    onClick={() => setIsBioPanelOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-medium text-[#14532D] whitespace-nowrap transition-colors hover:border-[#14532D]/40 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-emerald-400 dark:hover:bg-stone-800"
                  >
                    <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Biyografi Kartı: {truncateText(selectedNode.nameTr, 22)}</span>
                  </button>
                ) : null}
              </div>
            </div>
          </>
        ) : (
          <div className="p-8 text-center text-sm text-stone-500 dark:text-stone-400">
            Bu hadis kaydı için hiyerarşik râvî şeceresi oluşturulamadı.
          </div>
        )}
      </section>

      {/* Original Raw Arabic Isnâd Strip */}
      {data?.rawIsnadAr ? (
        <section className="border border-stone-200/80 bg-white/80 px-5 py-4 dark:border-stone-800 dark:bg-[#1C1B18]">
          <div className="flex items-center gap-2 text-xs font-medium text-stone-500 dark:text-stone-400">
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Kaynak Nüshadaki Arapça Sened Metni</span>
          </div>
          <p
            lang="ar"
            dir="rtl"
            className="font-arabic mt-2 text-right text-lg leading-[2.0] text-stone-800 dark:text-stone-200"
          >
            {data.rawIsnadAr}
          </p>
        </section>
      ) : null}
    </div>
  );
};
