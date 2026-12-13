import { useEffect, useMemo, useRef, useState } from 'react';
import { Boxes, Maximize2, RefreshCw, RotateCcw, Tag, ZoomIn, ZoomOut } from 'lucide-react';
import { MEMORY_KIND_COLORS, meaningfulEdgeLabel } from './memoryExplorerHelpers';
import {
  computeGraphLayout,
  GRAPH_LAYOUTS,
  graphTopologySignature,
  type GraphLayoutId,
  type LayoutPoint,
} from './graphLayouts';

export { MEMORY_KIND_COLORS, GRAPH_LAYOUTS, type GraphLayoutId };

export type GraphNode = {
  id: string;
  kind: string;
  title: string;
  summary?: string;
  status?: string;
  createdAt?: string;
  authorityStore?: string;
  sourceRecordId?: string;
  isTypeHub?: boolean;
  hubCount?: number;
};

export type GraphEdge = {
  id: string;
  fromId: string;
  toId: string;
  relation: string;
  provenance: string;
  label?: string;
  isTypeHubEdge?: boolean;
};

const PLURAL_KIND_LABELS: Record<string, string> = {
  ip: 'IPs',
  asset: 'Assets',
  project: 'Projects',
  task: 'Tasks',
  article: 'Journal Articles',
  wiki_page: 'Wiki Pages',
  soe: 'SOE Sites',
  campaign: 'Campaigns',
  context_seed: 'Context Seeds',
  employee: 'Employees',
  decision: 'Decisions',
  assumption: 'Assumptions',
  research: 'Research',
  operational_memory: 'Operational Memory',
  knowledge_entry: 'Knowledge Entries',
};

function pluralKindLabel(kind: string): string {
  return PLURAL_KIND_LABELS[kind] ?? `${kind.replace(/_/g, ' ')}s`;
}

type SimNode = GraphNode & {
  x: number;
  y: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  degree: number;
  radius: number;
};

type SimEdge = GraphEdge & {
  source: SimNode;
  target: SimNode;
};

function colorForKind(kind: string): string {
  return MEMORY_KIND_COLORS[kind] ?? '#94a3b8';
}

function truncateLabel(text: string, max = 30): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function MemoryForceGraph({
  nodes,
  edges,
  selectedId,
  focusedLabel,
  layout = 'yifan_hu',
  onLayoutChange,
  onResetFocus,
  onSelect,
  onFocus,
}: {
  nodes: GraphNode[];
  edges: GraphEdge[];
  selectedId: string | null;
  focusedLabel?: string;
  layout?: GraphLayoutId;
  onLayoutChange?: (layout: GraphLayoutId) => void;
  onResetFocus?: () => void;
  onSelect: (nodeId: string) => void;
  onFocus?: (nodeId: string) => void;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [showLabels, setShowLabels] = useState(true);
  const [groupOrphansByType, setGroupOrphansByType] = useState(true);
  const [hiddenKinds, setHiddenKinds] = useState<Set<string>>(() => new Set());
  const [hoveredTitle, setHoveredTitle] = useState<string>('');
  const [recomputeNonce, setRecomputeNonce] = useState(0);

  // Topology-keyed layout cache: compute once per (layout, nodes+links) and stay fixed until changed
  const layoutCacheRef = useRef<Map<string, Map<string, LayoutPoint>>>(new Map());
  const activeCacheKeyRef = useRef<string>('');

  // Camera transform in world coordinates: screen = world * scale + offset
  const camRef = useRef({ x: 0, y: 0, scale: 1 });
  const simRef = useRef<{
    nodes: SimNode[];
    edges: SimEdge[];
    animStartMs: number;
    animDurationMs: number;
    animating: boolean;
    hoveredId: string | null;
    hoveredEdgeId: string | null;
    dragNode: SimNode | null;
    panning: boolean;
    panStartX: number;
    panStartY: number;
    camStartX: number;
    camStartY: number;
    pointerDownX: number;
    pointerDownY: number;
    moved: boolean;
  }>({
    nodes: [],
    edges: [],
    animStartMs: 0,
    animDurationMs: 320,
    animating: false,
    hoveredId: null,
    hoveredEdgeId: null,
    dragNode: null,
    panning: false,
    panStartX: 0,
    panStartY: 0,
    camStartX: 0,
    camStartY: 0,
    pointerDownX: 0,
    pointerDownY: 0,
    moved: false,
  });

  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const showLabelsRef = useRef(showLabels);
  showLabelsRef.current = showLabels;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onFocusRef = useRef(onFocus);
  onFocusRef.current = onFocus;

  const kindCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const node of nodes) {
      counts.set(node.kind, (counts.get(node.kind) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [nodes]);

  const { visibleNodes, visibleEdges } = useMemo(() => {
    const baseNodes = hiddenKinds.size ? nodes.filter((n) => !hiddenKinds.has(n.kind)) : nodes;
    const baseIds = new Set(baseNodes.map((n) => n.id));
    const baseEdges = hiddenKinds.size
      ? edges.filter((e) => baseIds.has(e.fromId) && baseIds.has(e.toId))
      : edges;

    if (!groupOrphansByType) {
      return { visibleNodes: baseNodes, visibleEdges: baseEdges };
    }

    const connected = new Set<string>();
    for (const e of baseEdges) {
      connected.add(e.fromId);
      connected.add(e.toId);
    }

    const orphansByKind = new Map<string, GraphNode[]>();
    for (const n of baseNodes) {
      if (connected.has(n.id)) continue;
      const list = orphansByKind.get(n.kind) ?? [];
      list.push(n);
      orphansByKind.set(n.kind, list);
    }

    const nextNodes: GraphNode[] = [...baseNodes];
    const nextEdges: GraphEdge[] = [...baseEdges];
    for (const [kind, group] of orphansByKind.entries()) {
      if (group.length < 2) continue;
      const hubId = `__type_hub__:${kind}`;
      nextNodes.push({
        id: hubId,
        kind,
        title: `${pluralKindLabel(kind)} (${group.length})`,
        isTypeHub: true,
        hubCount: group.length,
      });
      for (const orphan of group) {
        nextEdges.push({
          id: `__type_hub_edge__:${kind}:${orphan.id}`,
          fromId: hubId,
          toId: orphan.id,
          relation: 'type_group',
          provenance: 'inferred',
          label: `${pluralKindLabel(kind)}`,
          isTypeHubEdge: true,
        });
      }
    }
    return { visibleNodes: nextNodes, visibleEdges: nextEdges };
  }, [nodes, edges, hiddenKinds, groupOrphansByType]);

  // Compute layout ONCE per (layout, nodes+links signature), cache it, and smoothly ease into fixed positions
  useEffect(() => {
    const prevById = new Map(simRef.current.nodes.map((n) => [n.id, n]));
    const degreeMap = new Map<string, number>();
    for (const e of visibleEdges) {
      degreeMap.set(e.fromId, (degreeMap.get(e.fromId) ?? 0) + 1);
      degreeMap.set(e.toId, (degreeMap.get(e.toId) ?? 0) + 1);
    }

    const anchorForLayout =
      (layout === 'radial_tree' || layout === 'hierarchical') && selectedIdRef.current
        ? selectedIdRef.current
        : null;
    const topoSig = graphTopologySignature(visibleNodes, visibleEdges, anchorForLayout);
    const cacheKey = `${layout}::${topoSig}`;
    activeCacheKeyRef.current = cacheKey;

    let positions = layoutCacheRef.current.get(cacheKey);
    if (!positions) {
      positions = computeGraphLayout(layout, visibleNodes, visibleEdges, { anchorNodeId: anchorForLayout });
      // Cap cache size to 36 layouts
      if (layoutCacheRef.current.size >= 36) {
        const oldest = layoutCacheRef.current.keys().next().value;
        if (oldest) layoutCacheRef.current.delete(oldest);
      }
      layoutCacheRef.current.set(cacheKey, positions);
    }

    const hadPrevious = prevById.size > 0;
    const simNodes: SimNode[] = visibleNodes.map((node) => {
      const prev = prevById.get(node.id);
      const degree = degreeMap.get(node.id) ?? 0;
      const radius = Math.min(18, 6.5 + Math.sqrt(degree) * 2.4);
      const target = positions!.get(node.id) ?? { x: 0, y: 0 };
      const startX = prev ? prev.x : target.x;
      const startY = prev ? prev.y : target.y;
      return {
        ...node,
        x: hadPrevious ? startX : target.x,
        y: hadPrevious ? startY : target.y,
        startX,
        startY,
        targetX: target.x,
        targetY: target.y,
        degree,
        radius,
      };
    });

    const nodeMap = new Map(simNodes.map((n) => [n.id, n]));
    const simEdges: SimEdge[] = [];
    for (const e of visibleEdges) {
      const source = nodeMap.get(e.fromId);
      const target = nodeMap.get(e.toId);
      if (source && target && source !== target) {
        simEdges.push({ ...e, source, target });
      }
    }

    simRef.current.nodes = simNodes;
    simRef.current.edges = simEdges;
    simRef.current.animStartMs = performance.now();
    simRef.current.animating = hadPrevious;
  }, [visibleNodes, visibleEdges, layout, recomputeNonce]);

  const fitView = () => {
    const canvas = canvasRef.current;
    const simNodes = simRef.current.nodes;
    if (!canvas || !simNodes.length) return;
    const rect = canvas.getBoundingClientRect();
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of simNodes) {
      const nx = simRef.current.animating ? n.targetX : n.x;
      const ny = simRef.current.animating ? n.targetY : n.y;
      if (nx < minX) minX = nx;
      if (nx > maxX) maxX = nx;
      if (ny < minY) minY = ny;
      if (ny > maxY) maxY = ny;
    }
    const pad = 72;
    const spanX = Math.max(120, maxX - minX + pad * 2);
    const spanY = Math.max(120, maxY - minY + pad * 2);
    const scale = Math.min(1.6, Math.max(0.18, Math.min(rect.width / spanX, rect.height / spanY)));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    camRef.current = {
      scale,
      x: rect.width / 2 - cx * scale,
      y: rect.height / 2 - cy * scale,
    };
  };

  const zoomBy = (factor: number, clientX?: number, clientY?: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const sx = clientX !== undefined ? clientX - rect.left : rect.width / 2;
    const sy = clientY !== undefined ? clientY - rect.top : rect.height / 2;
    const cam = camRef.current;
    const nextScale = Math.min(12, Math.max(0.12, cam.scale * factor));
    const ratio = nextScale / cam.scale;
    camRef.current = {
      scale: nextScale,
      x: sx - (sx - cam.x) * ratio,
      y: sy - (sy - cam.y) * ratio,
    };
  };

  const recomputeLayout = () => {
    if (activeCacheKeyRef.current) {
      layoutCacheRef.current.delete(activeCacheKeyRef.current);
    }
    setRecomputeNonce((n) => n + 1);
  };

  // Main physics + HiDPI Canvas render loop
  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;
    let dpr = window.devicePixelRatio || 1;
    let didInitialFit = false;

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      dpr = window.devicePixelRatio || 1;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      if (!didInitialFit && width > 40 && height > 40) {
        didInitialFit = true;
        camRef.current = { x: width / 2, y: height / 2, scale: 0.92 };
      }
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const stepAnimation = () => {
      const sim = simRef.current;
      if (!sim.animating) return;
      const elapsed = performance.now() - sim.animStartMs;
      const t = Math.min(1, elapsed / sim.animDurationMs);
      const ease = 1 - Math.pow(1 - t, 3);
      for (const node of sim.nodes) {
        if (node === sim.dragNode) continue;
        node.x = node.startX + (node.targetX - node.startX) * ease;
        node.y = node.startY + (node.targetY - node.startY) * ease;
      }
      if (t >= 1) {
        sim.animating = false;
      }
    };

    const draw = () => {
      const sim = simRef.current;
      const cam = camRef.current;
      const selId = selectedIdRef.current || null;
      const hovId = sim.hoveredId && sim.hoveredId !== selId ? sim.hoveredId : null;
      const hasFocus = Boolean(selId || hovId);

      // Build separate 1-hop neighbor sets so selection (magenta) and hover (cyan) stay visible together
      const selNeighbors = new Set<string>();
      if (selId) {
        selNeighbors.add(selId);
        for (const e of sim.edges) {
          if (e.source.id === selId) selNeighbors.add(e.target.id);
          else if (e.target.id === selId) selNeighbors.add(e.source.id);
        }
      }
      const hovNeighbors = new Set<string>();
      if (hovId) {
        hovNeighbors.add(hovId);
        for (const e of sim.edges) {
          if (e.source.id === hovId) hovNeighbors.add(e.target.id);
          else if (e.target.id === hovId) hovNeighbors.add(e.source.id);
        }
      }

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Subtle radial backdrop glow
      const grad = ctx.createRadialGradient(width * 0.5, height * 0.45, 20, width * 0.5, height * 0.5, Math.max(width, height) * 0.7);
      grad.addColorStop(0, 'rgba(96, 165, 250, 0.045)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      ctx.translate(cam.x, cam.y);
      ctx.scale(cam.scale, cam.scale);

      // Draw edges
      // Dampened node radius so zooming in opens whitespace instead of blowing circles into giant blobs
      const radiusFactor = 1 / Math.pow(Math.max(1, cam.scale), 0.55);
      const hoveredEdgeId = sim.hoveredEdgeId;
      let hoveredEdgeObj: SimEdge | null = null;

      // Pass 1: Draw all edge lines (dimmed first, highlighted on top)
      const highlightedEdges: Array<{ e: SimEdge; isSelEdge: boolean; isHovEdge: boolean; isDirectHover: boolean }> = [];
      for (const e of sim.edges) {
        const isSelEdge = selId ? (e.source.id === selId || e.target.id === selId) : false;
        const isHovEdge = hovId ? (e.source.id === hovId || e.target.id === hovId) : false;
        const isDirectHover = hoveredEdgeId === e.id;
        if (isDirectHover) hoveredEdgeObj = e;
        const isLit = isSelEdge || isHovEdge || isDirectHover;
        if (isLit) {
          highlightedEdges.push({ e, isSelEdge, isHovEdge, isDirectHover });
          continue;
        }
        const dimmed = hasFocus;
        ctx.beginPath();
        ctx.moveTo(e.source.x, e.source.y);
        ctx.lineTo(e.target.x, e.target.y);
        ctx.strokeStyle = dimmed ? 'rgba(148, 163, 184, 0.08)' : 'rgba(148, 163, 184, 0.24)';
        ctx.lineWidth = 1 / Math.max(0.5, cam.scale);
        if (e.provenance === 'inferred') {
          ctx.setLineDash([4 / cam.scale, 4 / cam.scale]);
        } else {
          ctx.setLineDash([]);
        }
        ctx.stroke();
      }
      for (const { e, isSelEdge, isHovEdge, isDirectHover } of highlightedEdges) {
        ctx.beginPath();
        ctx.moveTo(e.source.x, e.source.y);
        ctx.lineTo(e.target.x, e.target.y);
        ctx.strokeStyle = isDirectHover
          ? 'rgba(251, 191, 36, 1)'
          : isSelEdge && isHovEdge
            ? 'rgba(52, 211, 153, 0.95)'
            : isSelEdge
              ? 'rgba(232, 121, 249, 0.85)'
              : 'rgba(251, 191, 36, 0.92)';
        ctx.lineWidth = (isDirectHover ? 2.8 : 1.8) / Math.max(0.5, cam.scale);
        if (e.provenance === 'inferred') {
          ctx.setLineDash([4 / cam.scale, 4 / cam.scale]);
        } else {
          ctx.setLineDash([]);
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Classify and z-order nodes (dimmed -> normal -> neighbour -> hovered -> selected)
      const orderedNodes = sim.nodes
        .map((node) => {
          const isSelected = node.id === selId;
          const isHovered = node.id === hovId;
          const inSel = selNeighbors.has(node.id);
          const inHov = hovNeighbors.has(node.id);
          const isShared = inSel && inHov && Boolean(selId && hovId);
          const isLit = inSel || inHov;
          const dimmed = hasFocus && !isLit;
          const z = isSelected ? 4 : isHovered ? 3 : isLit ? 2 : dimmed ? 0 : 1;
          return { node, isSelected, isHovered, inSel, inHov, isShared, isLit, dimmed, z };
        })
        .sort((a, b) => a.z - b.z);

      // Pass 2: Draw ALL node circles & halos before ANY text
      for (const item of orderedNodes) {
        const { node, isSelected, isHovered, inSel, inHov, isShared, dimmed } = item;
        const baseColor = colorForKind(node.kind);
        const r = node.radius * radiusFactor;

        ctx.save();
        ctx.globalAlpha = dimmed ? 0.18 : 1;

        if (isSelected || isHovered || isShared || node.degree >= 3) {
          ctx.beginPath();
          ctx.arc(node.x, node.y, r + (isSelected || isHovered ? 7 : isShared ? 5 : 3) * radiusFactor, 0, Math.PI * 2);
          ctx.fillStyle = isSelected
            ? 'rgba(217, 70, 239, 0.42)'
            : isHovered
              ? 'rgba(245, 158, 11, 0.42)'
              : isShared
                ? 'rgba(52, 211, 153, 0.36)'
                : `${baseColor}24`;
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
        if (node.isTypeHub) {
          ctx.fillStyle = isSelected
            ? 'rgba(217, 70, 239, 0.28)'
            : isHovered
              ? 'rgba(251, 191, 36, 0.24)'
              : `${baseColor}2e`;
          ctx.fill();
          ctx.lineWidth = (isSelected || isHovered ? 2.6 : 2.1) / Math.max(0.6, cam.scale);
          ctx.strokeStyle = isSelected ? '#e879f9' : isHovered ? '#fbbf24' : baseColor;
          ctx.stroke();
          // Subtle bright center dot so hubs read cleanly as type anchors
          ctx.beginPath();
          ctx.arc(node.x, node.y, Math.max(2.6, r * 0.28), 0, Math.PI * 2);
          ctx.fillStyle = isSelected ? '#ffffff' : isHovered ? '#fef3c7' : baseColor;
          ctx.fill();
        } else {
          ctx.fillStyle = isSelected
            ? '#e879f9'
            : isHovered
              ? '#fbbf24'
              : isShared
                ? '#34d399'
                : baseColor;
          ctx.fill();

          ctx.lineWidth = (isSelected || isHovered ? 2.2 : isShared ? 1.8 : inSel || inHov ? 1.5 : 1.0) / Math.max(0.6, cam.scale);
          ctx.strokeStyle = isSelected
            ? '#ffffff'
            : isHovered
              ? '#fef3c7'
              : isShared
                ? '#a7f3d0'
                : inHov && !inSel
                  ? '#fbbf24'
                  : inSel && !inHov
                    ? '#e879f9'
                    : 'rgba(15, 23, 42, 0.85)';
          ctx.stroke();
        }
        ctx.restore();
      }

      // Exit world-space transform, keeping HiDPI dpr scale so ALL labels render in crisp 1:1 CSS pixels
      // at the exact screen position of every node!
      ctx.restore();
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Pass 3 (SCREEN SPACE): Edge relationship label ONLY when directly hovering that link
      if (hoveredEdgeObj) {
        const rel = meaningfulEdgeLabel(hoveredEdgeObj);
        if (rel) {
          const sx = ((hoveredEdgeObj.source.x + hoveredEdgeObj.target.x) / 2) * cam.scale + cam.x;
          const sy = ((hoveredEdgeObj.source.y + hoveredEdgeObj.target.y) / 2) * cam.scale + cam.y;
          ctx.save();
          ctx.font = '600 11px Inter, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const tw = ctx.measureText(rel).width;
          const padX = 7;
          const padY = 4;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.7)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(sx - tw / 2 - padX, sy - 10 - padY, tw + padX * 2, 12 + padY * 2, 5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#fde68a';
          ctx.fillText(rel, sx, sy - 4);
          ctx.restore();
        }
      }

      // Pass 4 (SCREEN SPACE, ALWAYS ON TOP, WITH COLLISION CULLING):
      // Draw labels in strict priority order (selected -> hovered -> shared -> lit hubs -> hubs -> others).
      // As you zoom in, nodes spread apart while text stays a constant crisp 11px, smoothly revealing more labels with ZERO overlap!
      const labelsOn = showLabelsRef.current;
      const priorityNodes = [...orderedNodes].sort((a, b) => {
        if (a.z !== b.z) return b.z - a.z;
        return b.node.degree - a.node.degree;
      });
      const placed: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
      const collides = (x1: number, y1: number, x2: number, y2: number) => {
        for (let i = 0; i < placed.length; i++) {
          const p = placed[i]!;
          if (x1 < p.x2 && x2 > p.x1 && y1 < p.y2 && y2 > p.y1) return true;
        }
        return false;
      };

      const toDraw: Array<{
        item: (typeof orderedNodes)[number];
        sx: number;
        sy: number;
        rx: number;
        ry: number;
        rw: number;
        rh: number;
        text: string;
        fontSize: number;
        showPill: boolean;
      }> = [];

      for (const item of priorityNodes) {
        const { node, isSelected, isHovered, isLit } = item;
        const alwaysShow = isSelected || isHovered || Boolean(node.isTypeHub);
        const eligible = alwaysShow || isLit || (labelsOn && (cam.scale >= 0.45 || node.degree >= 2));
        if (!eligible) continue;

        const sx = node.x * cam.scale + cam.x;
        const sy = node.y * cam.scale + cam.y;
        // Viewport cull offscreen labels
        if (sx < -160 || sx > width + 160 || sy < -60 || sy > height + 60) continue;

        const screenR = node.radius * radiusFactor * cam.scale;
        const fontSize = alwaysShow ? 13 : 12;
        ctx.font = `${alwaysShow ? '600 ' : '500 '}${fontSize}px Inter, system-ui, sans-serif`;
        const text = alwaysShow ? node.title : truncateLabel(node.title, 24);
        const tw = ctx.measureText(text).width;
        const padX = 5;
        const padY = 2;
        const rw = tw + padX * 2;
        const rh = fontSize + padY * 2;

        // Try 4 clean anchor positions (below -> above -> right -> left) so adjacent nodes
        // like CapCut & Squarespace BOTH show their labels without colliding!
        const candidates = [
          { tx: sx, ty: sy + screenR + 4, rx: sx - rw / 2, ry: sy + screenR + 4 - padY }, // below
          { tx: sx, ty: sy - screenR - 4 - fontSize, rx: sx - rw / 2, ry: sy - screenR - 4 - fontSize - padY }, // above
          { tx: sx + screenR + 6 + tw / 2, ty: sy - fontSize / 2, rx: sx + screenR + 6 - padX, ry: sy - fontSize / 2 - padY }, // right
          { tx: sx - screenR - 6 - tw / 2, ty: sy - fontSize / 2, rx: sx - screenR - 6 - tw - padX, ry: sy - fontSize / 2 - padY }, // left
        ];

        const margin = 2;
        let chosen = candidates[0]!;
        let foundFree = false;
        for (const cand of candidates) {
          if (!collides(cand.rx - margin, cand.ry - margin, cand.rx + rw + margin, cand.ry + rh + margin)) {
            chosen = cand;
            foundFree = true;
            break;
          }
        }
        if (!foundFree && !alwaysShow) {
          continue;
        }

        placed.push({ x1: chosen.rx, y1: chosen.ry, x2: chosen.rx + rw, y2: chosen.ry + rh });
        toDraw.push({
          item,
          sx: chosen.tx,
          sy: chosen.ty,
          rx: chosen.rx,
          ry: chosen.ry,
          rw,
          rh,
          text,
          fontSize,
          showPill: alwaysShow || isLit,
        });
      }

      // Draw lowest priority first so selected/hovered pill paints cleanly on top
      for (let i = toDraw.length - 1; i >= 0; i--) {
        const d = toDraw[i]!;
        const { isSelected, isHovered, inSel, inHov, isShared, dimmed } = d.item;
        ctx.save();
        ctx.globalAlpha = dimmed ? 0.3 : 1;
        ctx.font = `${isSelected || isHovered ? '600 ' : '500 '}${d.fontSize}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';

        if (d.showPill) {
          ctx.fillStyle = isSelected || isHovered ? 'rgba(10, 10, 18, 0.9)' : 'rgba(10, 10, 18, 0.76)';
          ctx.beginPath();
          ctx.roundRect(d.rx, d.ry, d.rw, d.rh, 4);
          ctx.fill();
        }

        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(10, 10, 18, 0.94)';
        ctx.strokeText(d.text, d.sx, d.sy);
        ctx.fillStyle = isSelected
          ? '#fae8ff'
          : isHovered
            ? '#fef3c7'
            : isShared
              ? '#a7f3d0'
              : inHov && !inSel
                ? '#fde68a'
                : inSel && !inHov
                  ? '#f5d0fe'
                  : '#e2e8f0';
        ctx.fillText(d.text, d.sx, d.sy);
        ctx.restore();
      }
      ctx.restore();
    };

    const tick = () => {
      stepAnimation();
      draw();
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  // Auto-fit cleanly whenever topology or layout changes
  useEffect(() => {
    if (!visibleNodes.length) return;
    const t = window.setTimeout(fitView, 40);
    return () => window.clearTimeout(t);
  }, [visibleNodes.length, layout, recomputeNonce]);

  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const cam = camRef.current;
    return {
      x: (clientX - rect.left - cam.x) / cam.scale,
      y: (clientY - rect.top - cam.y) / cam.scale,
    };
  };

  const hitTest = (wx: number, wy: number): SimNode | null => {
    const simNodes = simRef.current.nodes;
    const scale = camRef.current.scale;
    const radiusFactor = 1 / Math.pow(Math.max(1, scale), 0.55);
    const pad = 6 / Math.max(0.4, scale);
    for (let i = simNodes.length - 1; i >= 0; i -= 1) {
      const n = simNodes[i]!;
      const dx = wx - n.x;
      const dy = wy - n.y;
      const r = n.radius * radiusFactor + pad;
      if (dx * dx + dy * dy <= r * r) return n;
    }
    return null;
  };

  const hitTestEdge = (wx: number, wy: number): SimEdge | null => {
    const simEdges = simRef.current.edges;
    const tol = 7 / Math.max(0.35, camRef.current.scale);
    const tol2 = tol * tol;
    let best: SimEdge | null = null;
    let bestD2 = tol2;
    for (let i = 0; i < simEdges.length; i++) {
      const e = simEdges[i]!;
      const ax = e.source.x;
      const ay = e.source.y;
      const bx = e.target.x;
      const by = e.target.y;
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy;
      if (len2 < 1) continue;
      let t = ((wx - ax) * dx + (wy - ay) * dy) / len2;
      if (t < 0.08 || t > 0.92) continue;
      const px = ax + t * dx;
      const py = ay + t * dy;
      const d2 = (wx - px) * (wx - px) + (wy - py) * (wy - py);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = e;
      }
    }
    return best;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = screenToWorld(e.clientX, e.clientY);
    const hit = hitTest(x, y);
    const sim = simRef.current;
    sim.pointerDownX = e.clientX;
    sim.pointerDownY = e.clientY;
    sim.moved = false;
    if (hit) {
      sim.dragNode = hit;
    } else {
      sim.panning = true;
      sim.panStartX = e.clientX;
      sim.panStartY = e.clientY;
      sim.camStartX = camRef.current.x;
      sim.camStartY = camRef.current.y;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const sim = simRef.current;
    if (Math.hypot(e.clientX - sim.pointerDownX, e.clientY - sim.pointerDownY) > 4) {
      sim.moved = true;
    }
    if (sim.dragNode) {
      const { x, y } = screenToWorld(e.clientX, e.clientY);
      sim.dragNode.x = x;
      sim.dragNode.y = y;
      sim.dragNode.startX = x;
      sim.dragNode.startY = y;
      sim.dragNode.targetX = x;
      sim.dragNode.targetY = y;
      const cached = layoutCacheRef.current.get(activeCacheKeyRef.current);
      if (cached) {
        cached.set(sim.dragNode.id, { x, y });
      }
      return;
    }
    if (sim.panning) {
      camRef.current.x = sim.camStartX + (e.clientX - sim.panStartX);
      camRef.current.y = sim.camStartY + (e.clientY - sim.panStartY);
      return;
    }
    const { x, y } = screenToWorld(e.clientX, e.clientY);
    const hit = hitTest(x, y);
    const nextHover = hit?.id ?? null;
    const hitEdge = hit ? null : hitTestEdge(x, y);
    const nextHoverEdge = hitEdge?.id ?? null;
    if (sim.hoveredId !== nextHover || sim.hoveredEdgeId !== nextHoverEdge) {
      sim.hoveredId = nextHover;
      sim.hoveredEdgeId = nextHoverEdge;
      if (hit) {
        setHoveredTitle(hit.isTypeHub ? `${hit.title} — unlinked items grouped by type` : `${hit.title} (${hit.kind})`);
      } else if (hitEdge) {
        const rel = meaningfulEdgeLabel(hitEdge);
        setHoveredTitle(`${hitEdge.source.title} ${rel ? `— ${rel} —` : '↔'} ${hitEdge.target.title}`);
      } else {
        setHoveredTitle('');
      }
      if (canvasRef.current) {
        canvasRef.current.style.cursor = hit ? 'pointer' : 'grab';
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const sim = simRef.current;
    const wasMoved = sim.moved;
    const dragged = sim.dragNode;
    sim.dragNode = null;
    sim.panning = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (!wasMoved) {
      if (dragged) {
        onSelectRef.current(dragged.id);
      } else {
        onSelectRef.current('');
      }
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y } = screenToWorld(e.clientX, e.clientY);
    const hit = hitTest(x, y);
    if (hit && !hit.isTypeHub && onFocusRef.current) {
      onFocusRef.current(hit.id);
    } else {
      fitView();
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
    zoomBy(factor, e.clientX, e.clientY);
  };

  const toggleKind = (kind: string) => {
    setHiddenKinds((prev) => {
      const next = new Set(prev);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });
  };

  return (
    <div ref={wrapRef} className="memory-graph-stage">
      <canvas
        ref={canvasRef}
        className="memory-graph-canvas"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          simRef.current.hoveredId = null;
          simRef.current.hoveredEdgeId = null;
          setHoveredTitle('');
        }}
        onDoubleClick={handleDoubleClick}
        onWheel={handleWheel}
      />

      {focusedLabel && onResetFocus ? (
        <div className="memory-graph-hud-focus">
          <span>Focused: <strong>{truncateLabel(focusedLabel, 32)}</strong></span>
          <button
            type="button"
            className="kf-icon-btn is-accent"
            title="Return to full graph"
            aria-label="Return to full graph"
            onClick={onResetFocus}
          >
            <RotateCcw size={13} />
          </button>
        </div>
      ) : null}

      <div className="memory-graph-hud-top" aria-label="Graph controls">
        {onLayoutChange && (
          <select
            className="memory-graph-layout-select"
            value={layout}
            onChange={(e) => onLayoutChange(e.target.value as GraphLayoutId)}
            title={GRAPH_LAYOUTS.find((l) => l.id === layout)?.description ?? 'Choose graph layout algorithm'}
            aria-label="Graph layout algorithm"
          >
            {GRAPH_LAYOUTS.map((l) => (
              <option key={l.id} value={l.id} title={l.description}>
                {l.label}
              </option>
            ))}
          </select>
        )}
        <button type="button" className="kf-icon-btn" title="Zoom in" aria-label="Zoom in" onClick={() => zoomBy(1.25)}>
          <ZoomIn size={14} />
        </button>
        <button type="button" className="kf-icon-btn" title="Zoom out" aria-label="Zoom out" onClick={() => zoomBy(0.8)}>
          <ZoomOut size={14} />
        </button>
        <button type="button" className="kf-icon-btn" title="Fit graph to view" aria-label="Fit graph to view" onClick={fitView}>
          <Maximize2 size={14} />
        </button>
        <button type="button" className="kf-icon-btn" title="Recompute layout" aria-label="Recompute layout" onClick={recomputeLayout}>
          <RefreshCw size={14} />
        </button>
        <button
          type="button"
          className={`kf-icon-btn${groupOrphansByType ? ' is-accent' : ''}`}
          title={groupOrphansByType ? 'Grouping unlinked items by type — click to show raw unlinked nodes' : 'Group unlinked items by type'}
          aria-label={groupOrphansByType ? 'Ungroup unlinked items' : 'Group unlinked items by type'}
          aria-pressed={groupOrphansByType}
          onClick={() => setGroupOrphansByType((v) => !v)}
        >
          <Boxes size={14} />
        </button>
        <button
          type="button"
          className={`kf-icon-btn${showLabels ? ' is-accent' : ''}`}
          title={showLabels ? 'Hide node labels' : 'Show node labels'}
          aria-label={showLabels ? 'Hide node labels' : 'Show node labels'}
          aria-pressed={showLabels}
          onClick={() => setShowLabels((v) => !v)}
        >
          <Tag size={14} />
        </button>
      </div>

      <div className="memory-graph-hud-bottom">
        <div className="memory-graph-legend">
          {kindCounts.map(([kind, count]) => {
            const hidden = hiddenKinds.has(kind);
            return (
              <button
                key={kind}
                type="button"
                className={`memory-graph-pill${hidden ? ' is-muted' : ''}`}
                title={hidden ? `Show ${kind} nodes` : `Hide ${kind} nodes`}
                onClick={() => toggleKind(kind)}
              >
                <span className="memory-graph-dot" style={{ background: colorForKind(kind) }} />
                <span>{kind.replaceAll('_', ' ')}</span>
                <small>{count}</small>
              </button>
            );
          })}
        </div>
        <span className="memory-graph-meta">
          {hoveredTitle || `${visibleNodes.length} nodes · ${visibleEdges.length} edges · drag nodes, scroll to zoom, double-click to focus`}
        </span>
      </div>
    </div>
  );
}
