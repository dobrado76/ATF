import type { GraphEdge, GraphNode } from './MemoryForceGraph';

export type GraphLayoutId =
  | 'yifan_hu'
  | 'force_atlas2'
  | 'barnes_hut'
  | 'fruchterman_reingold'
  | 'kamada_kawai'
  | 'hierarchical'
  | 'radial_tree'
  | 'community_clusters'
  | 'kind_clusters'
  | 'concentric'
  | 'spectral'
  | 'circular';

export type GraphLayoutMeta = {
  id: GraphLayoutId;
  label: string;
  description: string;
};

export const GRAPH_LAYOUTS: readonly GraphLayoutMeta[] = [
  {
    id: 'yifan_hu',
    label: 'Yifan Hu (Multi-Level)',
    description: 'Coarsens graph into levels, solves macro clusters first, then refines with Barnes-Hut repulsion.',
  },
  {
    id: 'force_atlas2',
    label: 'ForceAtlas2 (Communities)',
    description: 'Degree-weighted repulsion with hub dissuasion that separates communities cleanly.',
  },
  {
    id: 'barnes_hut',
    label: 'Barnes-Hut (Quadtree)',
    description: 'Spatial quadtree O(N log N) force-directed layout with collision avoidance.',
  },
  {
    id: 'fruchterman_reingold',
    label: 'Fruchterman-Reingold',
    description: 'Classic simulated-annealing force layout with ideal edge spacing and cooling.',
  },
  {
    id: 'kamada_kawai',
    label: 'Kamada-Kawai (Stress)',
    description: 'Shortest-path stress majorization preserving global topological distances.',
  },
  {
    id: 'community_clusters',
    label: 'Community Islands',
    description: 'Label-propagation community detection placed into separated macro-clusters.',
  },
  {
    id: 'kind_clusters',
    label: 'Cluster by Type',
    description: 'Groups IPs, Assets, Wiki, Decisions, Tasks, and Concepts into separate islands.',
  },
  {
    id: 'hierarchical',
    label: 'Hierarchical (Sugiyama)',
    description: 'Layered top-down layout with barycenter edge-crossing reduction.',
  },
  {
    id: 'radial_tree',
    label: 'Radial Tree',
    description: 'BFS rings radiating outward from the selected node or top hub.',
  },
  {
    id: 'concentric',
    label: 'Concentric (Hubs Center)',
    description: 'Highest-degree hubs in inner rings, peripheral nodes on outer rings.',
  },
  {
    id: 'spectral',
    label: 'Spectral (Laplacian)',
    description: 'Normalized Laplacian eigenvectors separating clusters along minimum cuts.',
  },
  {
    id: 'circular',
    label: 'Circular (Community Ring)',
    description: 'Community-ordered ring minimizing long chord crossings.',
  },
] as const;

export type LayoutPoint = { x: number; y: number };

// Deterministic seeded PRNG (Mulberry32) so layouts are reproducible
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function graphTopologySignature(
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
  anchorNodeId?: string | null,
): string {
  const nSig = nodes.map((n) => n.id).sort().join(',');
  const eSig = edges.map((e) => `${e.fromId}>${e.toId}`).sort().join(',');
  return `${hashString(nSig)}:${nodes.length}:${hashString(eSig)}:${edges.length}:${anchorNodeId ?? ''}`;
}

type IndexedGraph = {
  n: number;
  nodes: readonly GraphNode[];
  idToIdx: Map<string, number>;
  edges: Array<[number, number]>;
  adj: number[][];
  deg: Int32Array;
};

function buildIndexedGraph(nodes: readonly GraphNode[], edges: readonly GraphEdge[]): IndexedGraph {
  const n = nodes.length;
  const idToIdx = new Map<string, number>();
  nodes.forEach((node, i) => idToIdx.set(node.id, i));
  const adj: number[][] = Array.from({ length: n }, () => []);
  const deg = new Int32Array(n);
  const pairSeen = new Set<string>();
  const indexedEdges: Array<[number, number]> = [];
  for (const e of edges) {
    const u = idToIdx.get(e.fromId);
    const v = idToIdx.get(e.toId);
    if (u === undefined || v === undefined || u === v) continue;
    const key = u < v ? `${u}:${v}` : `${v}:${u}`;
    if (pairSeen.has(key)) continue;
    pairSeen.add(key);
    indexedEdges.push([u, v]);
    adj[u].push(v);
    adj[v].push(u);
    deg[u]++;
    deg[v]++;
  }
  return { n, nodes, idToIdx, edges: indexedEdges, adj, deg };
}

// ── Spatial Quadtree for O(N log N) Barnes-Hut repulsion ────────────────────
type QuadCell = {
  cx: number;
  cy: number;
  half: number;
  mass: number;
  mx: number;
  my: number;
  body: number; // -1 = empty or internal, >= 0 = single node index
  children: Array<QuadCell | null> | null;
};

function createCell(cx: number, cy: number, half: number): QuadCell {
  return { cx, cy, half, mass: 0, mx: 0, my: 0, body: -1, children: null };
}

function insertQuad(cell: QuadCell, idx: number, x: number, y: number, mass: number, depth = 0): void {
  if (depth > 18) {
    const total = cell.mass + mass;
    cell.mx = (cell.mx * cell.mass + x * mass) / total;
    cell.my = (cell.my * cell.mass + y * mass) / total;
    cell.mass = total;
    return;
  }
  if (cell.mass === 0 && cell.children === null) {
    cell.body = idx;
    cell.mass = mass;
    cell.mx = x;
    cell.my = y;
    return;
  }
  if (cell.children === null) {
    cell.children = [null, null, null, null];
    const oldBody = cell.body;
    const oldX = cell.mx;
    const oldY = cell.my;
    const oldMass = cell.mass;
    cell.body = -1;
    if (oldBody >= 0) {
      putInQuadrant(cell, oldBody, oldX, oldY, oldMass, depth + 1);
    }
  }
  putInQuadrant(cell, idx, x, y, mass, depth + 1);
  const total = cell.mass + mass;
  cell.mx = (cell.mx * cell.mass + x * mass) / total;
  cell.my = (cell.my * cell.mass + y * mass) / total;
  cell.mass = total;
}

function putInQuadrant(cell: QuadCell, idx: number, x: number, y: number, mass: number, depth: number): void {
  const right = x >= cell.cx ? 1 : 0;
  const bottom = y >= cell.cy ? 2 : 0;
  const q = right + bottom;
  if (!cell.children![q]) {
    const h = cell.half * 0.5;
    cell.children![q] = createCell(cell.cx + (right ? h : -h), cell.cy + (bottom ? h : -h), h);
  }
  insertQuad(cell.children![q]!, idx, x, y, mass, depth);
}

function buildQuadtree(xs: Float64Array, ys: Float64Array, masses?: Float64Array): QuadCell {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < xs.length; i++) {
    if (xs[i] < minX) minX = xs[i];
    if (xs[i] > maxX) maxX = xs[i];
    if (ys[i] < minY) minY = ys[i];
    if (ys[i] > maxY) maxY = ys[i];
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const half = Math.max(maxX - minX, maxY - minY, 100) * 0.55 + 10;
  const root = createCell(cx, cy, half);
  for (let i = 0; i < xs.length; i++) {
    insertQuad(root, i, xs[i], ys[i], masses ? masses[i] : 1);
  }
  return root;
}

function applyBarnesHutForce(
  cell: QuadCell,
  idx: number,
  x: number,
  y: number,
  massI: number,
  repulsion: number,
  theta: number,
  outFx: Float64Array,
  outFy: Float64Array,
): void {
  if (cell.mass === 0) return;
  if (cell.body === idx && cell.children === null) return;
  const dx = x - cell.mx;
  const dy = y - cell.my;
  const dist2 = dx * dx + dy * dy + 25;
  const dist = Math.sqrt(dist2);
  if (cell.children === null || (cell.half * 2) / dist < theta) {
    const f = (repulsion * massI * cell.mass) / dist2;
    outFx[idx] += (dx / dist) * f;
    outFy[idx] += (dy / dist) * f;
    return;
  }
  for (let q = 0; q < 4; q++) {
    const ch = cell.children[q];
    if (ch) applyBarnesHutForce(ch, idx, x, y, massI, repulsion, theta, outFx, outFy);
  }
}

// Resolve overlapping circles cleanly after any layout
function deoverlap(xs: Float64Array, ys: Float64Array, minDist: number, passes = 12): void {
  const n = xs.length;
  const minDist2 = minDist * minDist;
  for (let p = 0; p < passes; p++) {
    let moved = false;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = xs[j] - xs[i];
        const dy = ys[j] - ys[i];
        const d2 = dx * dx + dy * dy;
        if (d2 < minDist2) {
          const d = Math.sqrt(d2) || 0.01;
          const push = (minDist - d) * 0.45;
          const nx = dx / d;
          const ny = dy / d;
          xs[i] -= nx * push;
          ys[i] -= ny * push;
          xs[j] += nx * push;
          ys[j] += ny * push;
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
}

function centerPositions(xs: Float64Array, ys: Float64Array): void {
  const n = xs.length;
  if (n === 0) return;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < n; i++) {
    sx += xs[i];
    sy += ys[i];
  }
  sx /= n;
  sy /= n;
  for (let i = 0; i < n; i++) {
    xs[i] -= sx;
    ys[i] -= sy;
  }
}

function initSpiral(n: number, spread = 40): { xs: Float64Array; ys: Float64Array } {
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  const golden = 2.399963229728653;
  for (let i = 0; i < n; i++) {
    const r = spread * Math.sqrt(i + 1);
    const a = i * golden;
    xs[i] = Math.cos(a) * r;
    ys[i] = Math.sin(a) * r;
  }
  return { xs, ys };
}

// Fast label-propagation community detection
function detectCommunities(g: IndexedGraph): Int32Array {
  const labels = new Int32Array(g.n);
  for (let i = 0; i < g.n; i++) labels[i] = i;
  const order = Array.from({ length: g.n }, (_, i) => i);
  const rand = mulberry32(42 + g.n);
  for (let iter = 0; iter < 18; iter++) {
    // Fisher-Yates deterministic shuffle
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = order[i];
      order[i] = order[j];
      order[j] = tmp;
    }
    let changed = 0;
    for (const u of order) {
      const nbrs = g.adj[u];
      if (nbrs.length === 0) continue;
      const counts = new Map<number, number>();
      let bestLabel = labels[u];
      let bestCount = -1;
      for (const v of nbrs) {
        const lbl = labels[v];
        const c = (counts.get(lbl) ?? 0) + 1;
        counts.set(lbl, c);
        if (c > bestCount || (c === bestCount && lbl < bestLabel)) {
          bestCount = c;
          bestLabel = lbl;
        }
      }
      if (bestLabel !== labels[u]) {
        labels[u] = bestLabel;
        changed++;
      }
    }
    if (changed === 0) break;
  }
  // Renumber compactly 0..k-1
  const remap = new Map<number, number>();
  for (let i = 0; i < g.n; i++) {
    const lbl = labels[i];
    if (!remap.has(lbl)) remap.set(lbl, remap.size);
    labels[i] = remap.get(lbl)!;
  }
  return labels;
}

// ── 1. Barnes-Hut Quadtree Force Layout ─────────────────────────────────────
function layoutBarnesHut(
  g: IndexedGraph,
  opts?: {
    xs?: Float64Array;
    ys?: Float64Array;
    iterations?: number;
    repulsion?: number;
    springLen?: number;
    springK?: number;
    gravity?: number;
    masses?: Float64Array;
  },
): { xs: Float64Array; ys: Float64Array } {
  const { n, edges } = g;
  const init = opts?.xs && opts?.ys ? { xs: opts.xs, ys: opts.ys } : initSpiral(n, 48);
  const xs = init.xs;
  const ys = init.ys;
  const fx = new Float64Array(n);
  const fy = new Float64Array(n);
  const iters = opts?.iterations ?? Math.min(220, Math.max(90, 260 - Math.floor(n / 4)));
  const repulsion = opts?.repulsion ?? 9500;
  const springLen = opts?.springLen ?? 120;
  const springK = opts?.springK ?? 0.04;
  const gravity = opts?.gravity ?? 0.012;
  const masses = opts?.masses;

  let step = 80;
  for (let iter = 0; iter < iters; iter++) {
    fx.fill(0);
    fy.fill(0);
    const tree = buildQuadtree(xs, ys, masses);
    for (let i = 0; i < n; i++) {
      applyBarnesHutForce(tree, i, xs[i], ys[i], masses ? masses[i] : 1, repulsion, 0.72, fx, fy);
      fx[i] -= xs[i] * gravity;
      fy[i] -= ys[i] * gravity;
    }
    for (const [u, v] of edges) {
      const dx = xs[v] - xs[u];
      const dy = ys[v] - ys[u];
      const d = Math.sqrt(dx * dx + dy * dy) || 0.01;
      const force = (d - springLen) * springK;
      const sx = (dx / d) * force;
      const sy = (dy / d) * force;
      fx[u] += sx;
      fy[u] += sy;
      fx[v] -= sx;
      fy[v] -= sy;
    }
    for (let i = 0; i < n; i++) {
      const mag = Math.sqrt(fx[i] * fx[i] + fy[i] * fy[i]) || 1;
      const disp = Math.min(mag, step);
      xs[i] += (fx[i] / mag) * disp;
      ys[i] += (fy[i] / mag) * disp;
    }
    step *= 0.975;
  }
  centerPositions(xs, ys);
  if (n <= 450) deoverlap(xs, ys, 44, 8);
  return { xs, ys };
}

// ── 2. Yifan Hu Multi-Level Coarsening ──────────────────────────────────────
function layoutYifanHu(g: IndexedGraph): { xs: Float64Array; ys: Float64Array } {
  type Level = {
    n: number;
    edges: Array<[number, number]>;
    parentOf?: Int32Array;
  };
  const levels: Level[] = [{ n: g.n, edges: g.edges }];
  // Coarsen via greedy heavy/maximal matching until <= 24 supernodes or ratio stalls
  while (levels[levels.length - 1].n > 24 && levels.length < 7) {
    const cur = levels[levels.length - 1];
    const matched = new Int32Array(cur.n).fill(-1);
    let nextN = 0;
    for (const [u, v] of cur.edges) {
      if (matched[u] === -1 && matched[v] === -1) {
        matched[u] = nextN;
        matched[v] = nextN;
        nextN++;
      }
    }
    for (let i = 0; i < cur.n; i++) {
      if (matched[i] === -1) {
        matched[i] = nextN++;
      }
    }
    if (nextN >= cur.n * 0.85) break;
    const seen = new Set<string>();
    const nextEdges: Array<[number, number]> = [];
    for (const [u, v] of cur.edges) {
      const cu = matched[u];
      const cv = matched[v];
      if (cu === cv) continue;
      const key = cu < cv ? `${cu}:${cv}` : `${cv}:${cu}`;
      if (seen.has(key)) continue;
      seen.add(key);
      nextEdges.push([cu, cv]);
    }
    cur.parentOf = matched;
    levels.push({ n: nextN, edges: nextEdges });
  }

  // Solve coarsest level
  const rand = mulberry32(1337 + g.n);
  let top = levels[levels.length - 1];
  let { xs, ys } = initSpiral(top.n, 90);
  const solveLevel = (lvl: Level, lx: Float64Array, ly: Float64Array, iters: number, springLen: number) => {
    const fakeG: IndexedGraph = {
      n: lvl.n,
      nodes: [],
      idToIdx: new Map(),
      edges: lvl.edges,
      adj: [],
      deg: new Int32Array(lvl.n),
    };
    return layoutBarnesHut(fakeG, {
      xs: lx,
      ys: ly,
      iterations: iters,
      repulsion: 14000,
      springLen,
      springK: 0.045,
      gravity: 0.008,
    });
  };
  ({ xs, ys } = solveLevel(top, xs, ys, 140, 170));

  // Uncoarsen level by level with small jitter + local Barnes-Hut refinement
  for (let l = levels.length - 2; l >= 0; l--) {
    const lvl = levels[l];
    const parentOf = lvl.parentOf!;
    const nx = new Float64Array(lvl.n);
    const ny = new Float64Array(lvl.n);
    const jitter = 28 * (l + 1);
    for (let i = 0; i < lvl.n; i++) {
      const p = parentOf[i];
      nx[i] = xs[p] + (rand() - 0.5) * jitter;
      ny[i] = ys[p] + (rand() - 0.5) * jitter;
    }
    const iters = l === 0 ? 110 : 65;
    const springLen = l === 0 ? 115 : 135 + l * 15;
    ({ xs, ys } = solveLevel(lvl, nx, ny, iters, springLen));
  }
  centerPositions(xs, ys);
  if (g.n <= 450) deoverlap(xs, ys, 48, 10);
  return { xs, ys };
}

// ── 3. ForceAtlas2 (Hub-Dissuaded Community Separation) ─────────────────────
function layoutForceAtlas2(g: IndexedGraph): { xs: Float64Array; ys: Float64Array } {
  const masses = new Float64Array(g.n);
  for (let i = 0; i < g.n; i++) {
    masses[i] = 1 + g.deg[i] * 0.85;
  }
  const { xs, ys } = initSpiral(g.n, 60);
  const fx = new Float64Array(g.n);
  const fy = new Float64Array(g.n);
  const iters = Math.min(200, Math.max(95, 240 - Math.floor(g.n / 4)));
  let step = 90;

  for (let iter = 0; iter < iters; iter++) {
    fx.fill(0);
    fy.fill(0);
    const tree = buildQuadtree(xs, ys, masses);
    for (let i = 0; i < g.n; i++) {
      applyBarnesHutForce(tree, i, xs[i], ys[i], masses[i], 6500, 0.75, fx, fy);
      // Strong gravity scaled by degree keeps disconnected components tidy without collapsing clusters
      const dist = Math.sqrt(xs[i] * xs[i] + ys[i] * ys[i]) || 1;
      const gForce = 0.035 * masses[i] * dist;
      fx[i] -= (xs[i] / dist) * gForce;
      fy[i] -= (ys[i] / dist) * gForce;
    }
    // LinLog attraction + dissuade hubs
    for (const [u, v] of g.edges) {
      const dx = xs[v] - xs[u];
      const dy = ys[v] - ys[u];
      const d = Math.sqrt(dx * dx + dy * dy) || 0.01;
      const linLog = Math.log(1 + d) * 3.8;
      const fU = linLog / (1 + g.deg[u] * 0.5);
      const fV = linLog / (1 + g.deg[v] * 0.5);
      fx[u] += (dx / d) * fU;
      fy[u] += (dy / d) * fU;
      fx[v] -= (dx / d) * fV;
      fy[v] -= (dy / d) * fV;
    }
    for (let i = 0; i < g.n; i++) {
      const mag = Math.sqrt(fx[i] * fx[i] + fy[i] * fy[i]) || 1;
      const disp = Math.min(mag, step);
      xs[i] += (fx[i] / mag) * disp;
      ys[i] += (fy[i] / mag) * disp;
    }
    step *= 0.978;
  }
  centerPositions(xs, ys);
  if (g.n <= 450) deoverlap(xs, ys, 50, 10);
  return { xs, ys };
}

// ── 4. Fruchterman-Reingold (Simulated Annealing Cooling) ───────────────────
function layoutFruchtermanReingold(g: IndexedGraph): { xs: Float64Array; ys: Float64Array } {
  const { n, edges } = g;
  const area = Math.max(1, n) * 26000;
  const k = Math.sqrt(area / Math.max(1, n));
  const { xs, ys } = initSpiral(n, k * 0.45);
  const dxArr = new Float64Array(n);
  const dyArr = new Float64Array(n);
  const iters = Math.min(160, Math.max(75, 190 - Math.floor(n / 5)));
  let temp = Math.sqrt(area) * 0.14;
  const cool = temp / (iters + 1);

  for (let iter = 0; iter < iters; iter++) {
    dxArr.fill(0);
    dyArr.fill(0);
    const tree = buildQuadtree(xs, ys);
    for (let i = 0; i < n; i++) {
      applyBarnesHutForce(tree, i, xs[i], ys[i], 1, k * k, 0.72, dxArr, dyArr);
      dxArr[i] -= xs[i] * 0.015;
      dyArr[i] -= ys[i] * 0.015;
    }
    for (const [u, v] of edges) {
      const dx = xs[v] - xs[u];
      const dy = ys[v] - ys[u];
      const d = Math.sqrt(dx * dx + dy * dy) || 0.01;
      const f = (d * d) / k;
      const fx = (dx / d) * f;
      const fy = (dy / d) * f;
      dxArr[u] += fx;
      dyArr[u] += fy;
      dxArr[v] -= fx;
      dyArr[v] -= fy;
    }
    for (let i = 0; i < n; i++) {
      const d = Math.sqrt(dxArr[i] * dxArr[i] + dyArr[i] * dyArr[i]) || 1;
      const move = Math.min(d, temp);
      xs[i] += (dxArr[i] / d) * move;
      ys[i] += (dyArr[i] / d) * move;
    }
    temp = Math.max(1, temp - cool);
  }
  centerPositions(xs, ys);
  if (n <= 450) deoverlap(xs, ys, 44, 8);
  return { xs, ys };
}

// ── 5. Kamada-Kawai (Stress Majorization) ───────────────────────────────────
function layoutKamadaKawai(g: IndexedGraph): { xs: Float64Array; ys: Float64Array } {
  const n = g.n;
  if (n === 0) return { xs: new Float64Array(0), ys: new Float64Array(0) };
  // For very large graphs, fall back to Yifan Hu seed + capped landmark stress
  const L0 = 115;
  const dist = new Float32Array(n * n);
  const queue = new Int32Array(n);
  let maxFinite = 1;
  for (let s = 0; s < n; s++) {
    const rowOff = s * n;
    for (let j = 0; j < n; j++) dist[rowOff + j] = -1;
    dist[rowOff + s] = 0;
    let head = 0;
    let tail = 0;
    queue[tail++] = s;
    while (head < tail) {
      const u = queue[head++];
      const du = dist[rowOff + u];
      for (const v of g.adj[u]) {
        if (dist[rowOff + v] < 0) {
          const dv = du + 1;
          dist[rowOff + v] = dv;
          if (dv > maxFinite) maxFinite = dv;
          queue[tail++] = v;
        }
      }
    }
  }
  const disconnectedDist = Math.min(maxFinite + 2, 8);
  for (let i = 0; i < dist.length; i++) {
    if (dist[i] < 0) dist[i] = disconnectedDist;
  }

  const { xs, ys } = initSpiral(n, L0 * 0.5);
  const iters = n > 260 ? 35 : 70;
  for (let iter = 0; iter < iters; iter++) {
    for (let i = 0; i < n; i++) {
      const rowOff = i * n;
      let sumW = 0;
      let sumX = 0;
      let sumY = 0;
      const xi = xs[i];
      const yi = ys[i];
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const dG = dist[rowOff + j];
        const target = dG * L0;
        const w = 1 / (dG * dG);
        const dx = xi - xs[j];
        const dy = yi - ys[j];
        const curD = Math.sqrt(dx * dx + dy * dy) || 0.01;
        sumW += w;
        sumX += w * (xs[j] + (target * dx) / curD);
        sumY += w * (ys[j] + (target * dy) / curD);
      }
      if (sumW > 0) {
        xs[i] = sumX / sumW;
        ys[i] = sumY / sumW;
      }
    }
  }
  centerPositions(xs, ys);
  if (n <= 450) deoverlap(xs, ys, 44, 8);
  return { xs, ys };
}

// ── 6. Community Islands (Label Propagation Macro-Clusters) ─────────────────
function layoutCommunityClusters(g: IndexedGraph): { xs: Float64Array; ys: Float64Array } {
  const comm = detectCommunities(g);
  const buckets = new Map<number, number[]>();
  for (let i = 0; i < g.n; i++) {
    const c = comm[i];
    if (!buckets.has(c)) buckets.set(c, []);
    buckets.get(c)!.push(i);
  }
  const clusters = [...buckets.values()].sort((a, b) => b.length - a.length);
  return packClusters(g, clusters);
}

// ── 7. Cluster by Type (Semantic Islands) ───────────────────────────────────
function layoutKindClusters(g: IndexedGraph): { xs: Float64Array; ys: Float64Array } {
  const buckets = new Map<string, number[]>();
  for (let i = 0; i < g.n; i++) {
    const k = g.nodes[i].kind;
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k)!.push(i);
  }
  const clusters = [...buckets.values()].sort((a, b) => b.length - a.length);
  return packClusters(g, clusters);
}

function packClusters(g: IndexedGraph, clusters: number[][]): { xs: Float64Array; ys: Float64Array } {
  const xs = new Float64Array(g.n);
  const ys = new Float64Array(g.n);
  if (clusters.length === 0) return { xs, ys };

  // Compute radius for each cluster bubble
  const bubbles = clusters.map((members) => {
    const sorted = [...members].sort((a, b) => g.deg[b] - g.deg[a]);
    const radius = Math.max(65, Math.sqrt(members.length) * 56);
    return { members: sorted, radius, cx: 0, cy: 0 };
  });

  // Pack bubbles on a golden spiral with circle-collision separation
  const golden = 2.399963229728653;
  for (let i = 0; i < bubbles.length; i++) {
    if (i === 0) continue;
    const r = (bubbles[0].radius + bubbles[i].radius) * 0.95 + Math.sqrt(i) * 140;
    const a = i * golden;
    bubbles[i].cx = Math.cos(a) * r;
    bubbles[i].cy = Math.sin(a) * r;
  }
  // Separate overlapping bubbles cleanly
  for (let pass = 0; pass < 40; pass++) {
    let moved = false;
    for (let i = 0; i < bubbles.length; i++) {
      for (let j = i + 1; j < bubbles.length; j++) {
        const dx = bubbles[j].cx - bubbles[i].cx;
        const dy = bubbles[j].cy - bubbles[i].cy;
        const minD = bubbles[i].radius + bubbles[j].radius + 70;
        const d = Math.sqrt(dx * dx + dy * dy) || 0.01;
        if (d < minD) {
          const push = (minD - d) * 0.5;
          const nx = dx / d;
          const ny = dy / d;
          bubbles[i].cx -= nx * push;
          bubbles[i].cy -= ny * push;
          bubbles[j].cx += nx * push;
          bubbles[j].cy += ny * push;
          moved = true;
        }
      }
    }
    if (!moved) break;
  }

  // Place nodes inside each bubble (hubs near center, golden phyllotaxis outward)
  for (const b of bubbles) {
    const m = b.members.length;
    for (let k = 0; k < m; k++) {
      const idx = b.members[k];
      if (m === 1) {
        xs[idx] = b.cx;
        ys[idx] = b.cy;
      } else {
        const r = k === 0 ? 0 : Math.sqrt(k) * 48;
        const a = k * golden;
        xs[idx] = b.cx + Math.cos(a) * r;
        ys[idx] = b.cy + Math.sin(a) * r;
      }
    }
  }
  centerPositions(xs, ys);
  return { xs, ys };
}

// ── 8. Hierarchical (Sugiyama Layered + Barycenter Crossing Reduction) ──────
function layoutHierarchical(g: IndexedGraph, anchorIdx?: number): { xs: Float64Array; ys: Float64Array } {
  const xs = new Float64Array(g.n);
  const ys = new Float64Array(g.n);
  if (g.n === 0) return { xs, ys };

  // Prefer IPs / Projects / Decisions / highest-degree hubs as roots
  const rankWeight = (idx: number) => {
    const k = g.nodes[idx].kind;
    const bonus = k === 'ip' ? 1000 : k === 'project' ? 600 : k === 'decision' ? 400 : 0;
    return bonus + g.deg[idx];
  };
  const layer = new Int32Array(g.n).fill(-1);
  const order = Array.from({ length: g.n }, (_, i) => i).sort((a, b) => rankWeight(b) - rankWeight(a));
  if (anchorIdx !== undefined && anchorIdx >= 0 && anchorIdx < g.n) {
    const pos = order.indexOf(anchorIdx);
    if (pos > 0) {
      order.splice(pos, 1);
      order.unshift(anchorIdx);
    }
  }

  // Multi-source BFS for disconnected components
  const queue: number[] = [];
  for (const start of order) {
    if (layer[start] !== -1) continue;
    layer[start] = 0;
    queue.push(start);
    let head = 0;
    while (head < queue.length) {
      const u = queue[head++];
      const lu = layer[u];
      for (const v of g.adj[u]) {
        if (layer[v] === -1) {
          layer[v] = lu + 1;
          queue.push(v);
        }
      }
    }
  }

  const layers = new Map<number, number[]>();
  for (let i = 0; i < g.n; i++) {
    const l = layer[i];
    if (!layers.has(l)) layers.set(l, []);
    layers.get(l)!.push(i);
  }
  const layerKeys = [...layers.keys()].sort((a, b) => a - b);

  // Barycenter sweeps to minimize edge crossings
  const posInLayer = new Float64Array(g.n);
  for (const lk of layerKeys) {
    layers.get(lk)!.forEach((u, p) => {
      posInLayer[u] = p;
    });
  }
  for (let sweep = 0; sweep < 4; sweep++) {
    for (let li = 1; li < layerKeys.length; li++) {
      const cur = layers.get(layerKeys[li])!;
      cur.sort((a, b) => {
        const avg = (u: number) => {
          let sum = 0;
          let cnt = 0;
          for (const v of g.adj[u]) {
            if (layer[v] === layer[u] - 1) {
              sum += posInLayer[v];
              cnt++;
            }
          }
          return cnt > 0 ? sum / cnt : posInLayer[u];
        };
        return avg(a) - avg(b);
      });
      cur.forEach((u, p) => {
        posInLayer[u] = p;
      });
    }
  }

  const rowGap = 155;
  const colGap = 110;
  for (const lk of layerKeys) {
    const row = layers.get(lk)!;
    const width = (row.length - 1) * colGap;
    const y = lk * rowGap;
    row.forEach((u, idx) => {
      xs[u] = -width / 2 + idx * colGap;
      ys[u] = y;
    });
  }
  centerPositions(xs, ys);
  return { xs, ys };
}

// ── 9. Radial Tree (BFS Rings) ──────────────────────────────────────────────
function layoutRadialTree(g: IndexedGraph, anchorIdx?: number): { xs: Float64Array; ys: Float64Array } {
  const xs = new Float64Array(g.n);
  const ys = new Float64Array(g.n);
  if (g.n === 0) return { xs, ys };

  let root = anchorIdx !== undefined && anchorIdx >= 0 && anchorIdx < g.n ? anchorIdx : 0;
  if (anchorIdx === undefined) {
    for (let i = 1; i < g.n; i++) {
      if (g.deg[i] > g.deg[root]) root = i;
    }
  }

  const depth = new Int32Array(g.n).fill(-1);
  depth[root] = 0;
  const queue = [root];
  let head = 0;
  let maxDepth = 0;
  while (head < queue.length) {
    const u = queue[head++];
    for (const v of g.adj[u]) {
      if (depth[v] === -1) {
        depth[v] = depth[u] + 1;
        if (depth[v] > maxDepth) maxDepth = depth[v];
        queue.push(v);
      }
    }
  }
  // Unreachable nodes go on the outermost ring
  for (let i = 0; i < g.n; i++) {
    if (depth[i] === -1) depth[i] = maxDepth + 1;
  }

  const rings = new Map<number, number[]>();
  for (let i = 0; i < g.n; i++) {
    const d = depth[i];
    if (!rings.has(d)) rings.set(d, []);
    rings.get(d)!.push(i);
  }
  const ringKeys = [...rings.keys()].sort((a, b) => a - b);
  let curRadius = 0;
  for (const rk of ringKeys) {
    const nodesInRing = rings.get(rk)!;
    if (rk === 0) {
      xs[nodesInRing[0]] = 0;
      ys[nodesInRing[0]] = 0;
      continue;
    }
    const minNeeded = (nodesInRing.length * 64) / (Math.PI * 2);
    curRadius = Math.max(curRadius + 130, minNeeded);
    nodesInRing.forEach((u, idx) => {
      const a = (idx / nodesInRing.length) * Math.PI * 2 - Math.PI / 2;
      xs[u] = Math.cos(a) * curRadius;
      ys[u] = Math.sin(a) * curRadius;
    });
  }
  return { xs, ys };
}

// ── 10. Concentric (Hubs in Center, Leaves Outer) ───────────────────────────
function layoutConcentric(g: IndexedGraph): { xs: Float64Array; ys: Float64Array } {
  const xs = new Float64Array(g.n);
  const ys = new Float64Array(g.n);
  if (g.n === 0) return { xs, ys };

  const sorted = Array.from({ length: g.n }, (_, i) => i).sort((a, b) => g.deg[b] - g.deg[a]);
  let idx = 0;
  let ring = 0;
  let radius = 0;
  while (idx < sorted.length) {
    const capacity = ring === 0 ? 1 : Math.max(8, Math.round((2 * Math.PI * radius) / 72));
    const slice = sorted.slice(idx, idx + capacity);
    if (ring === 0) {
      xs[slice[0]] = 0;
      ys[slice[0]] = 0;
    } else {
      slice.forEach((u, k) => {
        const a = (k / slice.length) * Math.PI * 2 + ring * 0.25;
        xs[u] = Math.cos(a) * radius;
        ys[u] = Math.sin(a) * radius;
      });
    }
    idx += slice.length;
    ring++;
    radius += 115;
  }
  return { xs, ys };
}

// ── 11. Spectral (Normalized Laplacian Fiedler Eigenvectors) ────────────────
function layoutSpectral(g: IndexedGraph): { xs: Float64Array; ys: Float64Array } {
  const n = g.n;
  if (n <= 2) return initSpiral(n, 80);

  // Power iteration on shifted transition matrix M = 0.5*(I + D^-1/2 A D^-1/2)
  // Orthogonalize against top eigenvector v0 = D^1/2 * 1 to obtain 2nd & 3rd eigenvectors!
  const invSqrtD = new Float64Array(n);
  const v0 = new Float64Array(n);
  let norm0 = 0;
  for (let i = 0; i < n; i++) {
    const d = Math.max(1, g.deg[i]);
    invSqrtD[i] = 1 / Math.sqrt(d);
    v0[i] = Math.sqrt(d);
    norm0 += v0[i] * v0[i];
  }
  norm0 = Math.sqrt(norm0) || 1;
  for (let i = 0; i < n; i++) v0[i] /= norm0;

  const multiplyM = (v: Float64Array, out: Float64Array) => {
    for (let i = 0; i < n; i++) {
      let s = 0;
      const nbrs = g.adj[i];
      for (let k = 0; k < nbrs.length; k++) {
        const j = nbrs[k];
        s += invSqrtD[j] * v[j];
      }
      out[i] = 0.5 * v[i] + 0.5 * invSqrtD[i] * s;
    }
  };

  const ortho = (v: Float64Array, basis: Float64Array[]) => {
    for (const b of basis) {
      let dot = 0;
      for (let i = 0; i < n; i++) dot += v[i] * b[i];
      for (let i = 0; i < n; i++) v[i] -= dot * b[i];
    }
    let norm = 0;
    for (let i = 0; i < n; i++) norm += v[i] * v[i];
    norm = Math.sqrt(norm) || 1;
    for (let i = 0; i < n; i++) v[i] /= norm;
  };

  const rand = mulberry32(9001 + n);
  const powerVec = (basis: Float64Array[]): Float64Array => {
    let v = new Float64Array(n);
    let next = new Float64Array(n);
    for (let i = 0; i < n; i++) v[i] = rand() - 0.5;
    ortho(v, basis);
    for (let iter = 0; iter < 65; iter++) {
      multiplyM(v, next);
      ortho(next, basis);
      const tmp = v;
      v = next;
      next = tmp;
    }
    return v;
  };

  const e1 = powerVec([v0]);
  const e2 = powerVec([v0, e1]);

  const scale = Math.max(420, Math.sqrt(n) * 95);
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    xs[i] = e1[i] * scale * Math.sqrt(n);
    ys[i] = e2[i] * scale * Math.sqrt(n);
  }
  centerPositions(xs, ys);
  if (n <= 450) deoverlap(xs, ys, 46, 10);
  return { xs, ys };
}

// ── 12. Circular (Community-Ordered Ring) ───────────────────────────────────
function layoutCircular(g: IndexedGraph): { xs: Float64Array; ys: Float64Array } {
  const xs = new Float64Array(g.n);
  const ys = new Float64Array(g.n);
  if (g.n === 0) return { xs, ys };

  const comm = detectCommunities(g);
  const order = Array.from({ length: g.n }, (_, i) => i).sort((a, b) => {
    if (comm[a] !== comm[b]) return comm[a] - comm[b];
    return g.deg[b] - g.deg[a];
  });
  const radius = Math.max(180, (g.n * 38) / (Math.PI * 2));
  order.forEach((u, idx) => {
    const a = (idx / g.n) * Math.PI * 2 - Math.PI / 2;
    xs[u] = Math.cos(a) * radius;
    ys[u] = Math.sin(a) * radius;
  });
  return { xs, ys };
}

// ── Public Entrypoint ───────────────────────────────────────────────────────
export function computeGraphLayout(
  layoutId: GraphLayoutId,
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
  opts?: { anchorNodeId?: string | null },
): Map<string, LayoutPoint> {
  const g = buildIndexedGraph(nodes, edges);
  const anchorIdx = opts?.anchorNodeId ? g.idToIdx.get(opts.anchorNodeId) : undefined;

  let res: { xs: Float64Array; ys: Float64Array };
  switch (layoutId) {
    case 'yifan_hu':
      res = layoutYifanHu(g);
      break;
    case 'force_atlas2':
      res = layoutForceAtlas2(g);
      break;
    case 'barnes_hut':
      res = layoutBarnesHut(g);
      break;
    case 'fruchterman_reingold':
      res = layoutFruchtermanReingold(g);
      break;
    case 'kamada_kawai':
      res = layoutKamadaKawai(g);
      break;
    case 'community_clusters':
      res = layoutCommunityClusters(g);
      break;
    case 'kind_clusters':
      res = layoutKindClusters(g);
      break;
    case 'hierarchical':
      res = layoutHierarchical(g, anchorIdx);
      break;
    case 'radial_tree':
      res = layoutRadialTree(g, anchorIdx);
      break;
    case 'concentric':
      res = layoutConcentric(g);
      break;
    case 'spectral':
      res = layoutSpectral(g);
      break;
    case 'circular':
      res = layoutCircular(g);
      break;
    default:
      res = layoutYifanHu(g);
      break;
  }

  const map = new Map<string, LayoutPoint>();
  for (let i = 0; i < g.n; i++) {
    const x = Number.isFinite(res.xs[i]) ? res.xs[i] : 0;
    const y = Number.isFinite(res.ys[i]) ? res.ys[i] : 0;
    map.set(g.nodes[i].id, { x, y });
  }
  return map;
}
