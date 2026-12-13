import { traverseAssumptionImpact } from '../workforce/assumptions/dependency.js';
import type { AssumptionStore } from '../workforce/assumptions/types.js';
import type { DecisionRecord } from '../workforce/decisionRecords.js';
import type { WikiPage } from '../wiki/pages.js';
import { unresolvedLinks } from '../wiki/links.js';
import { filterSnapshot } from './federate.js';
import type {
  DecisionArchaeology,
  MemoryContradiction,
  MemoryExpandResult,
  MemoryGapItem,
  MemoryGraphSnapshot,
  MemoryImpactResult,
  MemoryLensCounts,
  MemoryLensId,
  MemoryNode,
  MemoryNodeKind,
  MemoryRelationType,
  MemorySearchHit,
} from './types.js';

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/i)
    .filter((t) => t.length >= 2);
}

export function searchMemoryGraph(
  snapshot: MemoryGraphSnapshot,
  query: string,
  opts: {
    asOf?: string;
    relationFilters?: readonly MemoryRelationType[];
    kindFilters?: readonly MemoryNodeKind[];
    limit?: number;
  } = {},
): { hits: MemorySearchHit[]; graph: MemoryGraphSnapshot } {
  const graph = filterSnapshot(snapshot, opts);
  const q = query.trim().toLowerCase();
  const qTokens = new Set(tokenize(query));
  if (!q) {
    return {
      hits: graph.nodes.slice(0, opts.limit ?? 40).map((node) => ({
        node,
        score: 1,
        reason: 'browse',
      })),
      graph,
    };
  }

  const hits: MemorySearchHit[] = [];
  for (const node of graph.nodes) {
    const hay = `${node.title} ${node.summary ?? ''} ${node.status ?? ''} ${node.sourceRecordId}`.toLowerCase();
    let score = 0;
    const reasons: string[] = [];
    if (hay.includes(q)) {
      score += 5;
      reasons.push('substring');
    }
    if (node.id.toLowerCase() === q || node.sourceRecordId.toLowerCase() === q) {
      score += 10;
      reasons.push('exact id');
    }
    const overlap = tokenize(hay).filter((t) => qTokens.has(t)).length;
    if (overlap) {
      score += overlap;
      reasons.push(`tokens:${overlap}`);
    }
    if (score > 0) hits.push({ node, score, reason: reasons.join(',') });
  }
  hits.sort((a, b) => b.score - a.score || a.node.title.localeCompare(b.node.title));
  const limited = hits.slice(0, opts.limit ?? 40);
  const focusIds = new Set(limited.map((h) => h.node.id));
  const edges = graph.edges.filter((e) => focusIds.has(e.fromId) || focusIds.has(e.toId));
  for (const e of edges) {
    focusIds.add(e.fromId);
    focusIds.add(e.toId);
  }
  return {
    hits: limited,
    graph: {
      ...graph,
      nodes: graph.nodes.filter((n) => focusIds.has(n.id)),
      edges,
    },
  };
}

export function inspectMemoryNode(
  snapshot: MemoryGraphSnapshot,
  nodeId: string,
): { node: MemoryNode; edges: MemoryGraphSnapshot['edges']; neighbours: MemoryNode[] } | null {
  const node = snapshot.nodes.find((n) => n.id === nodeId || n.sourceRecordId === nodeId);
  if (!node) return null;
  const edges = snapshot.edges.filter((e) => e.fromId === node.id || e.toId === node.id);
  const neighbourIds = new Set<string>();
  for (const e of edges) {
    neighbourIds.add(e.fromId === node.id ? e.toId : e.fromId);
  }
  const neighbours = snapshot.nodes.filter((n) => neighbourIds.has(n.id));
  return { node, edges, neighbours };
}

export function expandMemoryNeighbours(
  snapshot: MemoryGraphSnapshot,
  focusId: string,
  opts: { hops?: number; relationFilters?: readonly MemoryRelationType[] } = {},
): MemoryExpandResult | null {
  const focus = snapshot.nodes.find((n) => n.id === focusId || n.sourceRecordId === focusId);
  if (!focus) return null;
  const hops = Math.max(1, Math.min(3, opts.hops ?? 1));
  const allowRel = opts.relationFilters?.length ? new Set(opts.relationFilters) : null;
  const keepNodes = new Set<string>([focus.id]);
  const keepEdges: MemoryGraphSnapshot['edges'] = [];
  let frontier = new Set<string>([focus.id]);

  for (let hop = 0; hop < hops; hop += 1) {
    const next = new Set<string>();
    for (const edge of snapshot.edges) {
      if (allowRel && !allowRel.has(edge.relation)) continue;
      const fromIn = frontier.has(edge.fromId);
      const toIn = frontier.has(edge.toId);
      if (!fromIn && !toIn) continue;
      keepEdges.push(edge);
      keepNodes.add(edge.fromId);
      keepNodes.add(edge.toId);
      if (fromIn) next.add(edge.toId);
      if (toIn) next.add(edge.fromId);
    }
    frontier = next;
  }

  return {
    focusId: focus.id,
    nodes: snapshot.nodes.filter((n) => keepNodes.has(n.id)),
    edges: dedupeEdges(keepEdges),
  };
}

function dedupeEdges(edges: MemoryGraphSnapshot['edges']): MemoryGraphSnapshot['edges'] {
  const map = new Map(edges.map((e) => [e.id, e]));
  return [...map.values()];
}

export function analyseMemoryImpact(
  snapshot: MemoryGraphSnapshot,
  focusId: string,
  assumptionStore: AssumptionStore | null,
): MemoryImpactResult | null {
  const focus = snapshot.nodes.find((n) => n.id === focusId || n.sourceRecordId === focusId);
  if (!focus) return null;

  if (focus.kind === 'assumption' && assumptionStore) {
    const report = traverseAssumptionImpact(assumptionStore, focus.sourceRecordId);
    if (!report) return null;
    const toNode = (ref: { kind: string; id: string; title?: string }): MemoryNode | undefined => {
      const match = snapshot.nodes.find(
        (n) => n.sourceRecordId === ref.id || n.id.endsWith(`:${ref.id}`),
      );
      if (match) return match;
      return {
        id: `${ref.kind}:${ref.id}`,
        kind: ref.kind === 'decision' ? 'decision' : ref.kind === 'project' ? 'project' : ref.kind === 'work_spec' ? 'work_spec' : 'concept',
        title: ref.title ?? `${ref.kind} ${ref.id}`,
        authorityStore: 'subject_ref',
        sourceRecordId: ref.id,
      };
    };
    const direct = report.direct.map(toNode).filter(Boolean) as MemoryNode[];
    const transitive = report.transitive.map(toNode).filter(Boolean) as MemoryNode[];
    const ids = new Set([focus.id, ...direct.map((d) => d.id), ...transitive.map((d) => d.id)]);
    return {
      focusId: focus.id,
      direct,
      transitive,
      edges: snapshot.edges.filter((e) => ids.has(e.fromId) && ids.has(e.toId)),
      explanation: report.explanation,
      attentionSuggested: report.attentionSuggested,
    };
  }

  // Generic impact: outbound depends_on / used_in / referenced_by neighbours
  const directEdges = snapshot.edges.filter(
    (e) =>
      (e.toId === focus.id && (e.relation === 'depends_on' || e.relation === 'used_in' || e.relation === 'referenced_by'))
      || (e.fromId === focus.id && (e.relation === 'supported_by' || e.relation === 'supersedes')),
  );
  const directIds = new Set<string>();
  for (const e of directEdges) {
    directIds.add(e.fromId === focus.id ? e.toId : e.fromId);
  }
  const direct = snapshot.nodes.filter((n) => directIds.has(n.id));
  return {
    focusId: focus.id,
    direct,
    transitive: [],
    edges: directEdges,
    explanation: [
      `Impact from recorded edges only for ${focus.kind} ${focus.sourceRecordId}.`,
      direct.length
        ? `Direct dependents/links: ${direct.map((d) => d.title).join('; ')}.`
        : 'No direct dependency edges recorded.',
      'Inferred associations are not treated as authoritative impact.',
    ],
    attentionSuggested: focus.status === 'contradicted',
  };
}

export function listMemoryContradictions(snapshot: MemoryGraphSnapshot): MemoryContradiction[] {
  const out: MemoryContradiction[] = [];
  for (const node of snapshot.nodes) {
    if (node.status === 'contradicted') {
      out.push({
        id: `status:${node.id}`,
        kind: node.kind === 'assumption' ? 'assumption' : 'claim',
        title: node.title,
        detail: `${node.kind} status is contradicted in its authority store.`,
        nodeIds: [node.id],
        status: 'contradicted',
      });
    }
  }
  for (const edge of snapshot.edges) {
    if (edge.relation === 'contradicts' || edge.relation === 'invalidated_by') {
      out.push({
        id: `edge:${edge.id}`,
        kind: 'edge',
        title: edge.label ?? edge.relation,
        detail: edge.note ?? `${edge.fromId} ${edge.relation} ${edge.toId} (${edge.provenance})`,
        nodeIds: [edge.fromId, edge.toId],
        status: edge.relation,
      });
    }
  }
  return out;
}

export function traceDecisionArchaeology(
  decisions: readonly DecisionRecord[],
  snapshot: MemoryGraphSnapshot,
  decisionId: string,
): DecisionArchaeology | null {
  const decision = decisions.find((d) => d.id === decisionId);
  if (!decision) return null;
  const focusId = `decision:${decision.id}`;
  const linkedAssumptions = snapshot.nodes.filter((n) => {
    if (n.kind !== 'assumption') return false;
    return snapshot.edges.some(
      (e) =>
        (e.fromId === focusId && e.toId === n.id)
        || (e.toId === focusId && e.fromId === n.id)
        || (e.fromId === n.id && e.toId === focusId),
    );
  });
  const resultingSubjects = snapshot.nodes.filter((n) => {
    if (n.id === focusId) return false;
    return snapshot.edges.some(
      (e) =>
        (e.fromId === focusId || e.toId === focusId)
        && (n.kind === 'project' || n.kind === 'work_spec' || n.kind === 'deliverable' || n.kind === 'event'),
    );
  });

  return {
    decisionId: decision.id,
    problem: decision.problem,
    options: decision.options,
    criteria: decision.criteria,
    recommendation: decision.recommendation,
    evidence: decision.evidence,
    uncertainties: decision.uncertainties,
    outcome: decision.outcome,
    employeeId: decision.employeeId,
    createdAt: decision.createdAt,
    updatedAt: decision.updatedAt,
    linkedAssumptions,
    resultingSubjects,
    explanation: [
      `Decision Journal record ${decision.id}.`,
      `Problem: ${decision.problem}`,
      `Recommendation: ${decision.recommendation}`,
      decision.outcome ? `Outcome: ${decision.outcome}` : 'No outcome recorded yet.',
      linkedAssumptions.length
        ? `Linked assumptions: ${linkedAssumptions.map((a) => a.title).join('; ')}.`
        : 'No linked assumptions in the federated graph.',
      'Historical certainty is limited to fields preserved on this record — missing discussion trails are not reconstructed.',
    ],
  };
}

const WORKFORCE_KINDS = new Set<MemoryNodeKind>([
  'employee',
  'decision',
  'assumption',
  'operational_memory',
  'context_seed',
  'work_spec',
  'research_campaign',
  'task',
  'claim',
]);

const WIKI_KINDS = new Set<MemoryNodeKind>(['wiki_page', 'context_seed', 'concept']);

function isEngineeringRefNode(node: MemoryNode): boolean {
  return node.scopeLayer === 'engineering_reference';
}

export function applyMemoryLens(snapshot: MemoryGraphSnapshot, lens: MemoryLensId = 'all'): MemoryGraphSnapshot {
  if (lens === 'all' || lens === 'gaps') return snapshot;

  let keepIds: Set<string>;
  if (lens === 'engineering') {
    keepIds = new Set(snapshot.nodes.filter((n) => isEngineeringRefNode(n)).map((n) => n.id));
  } else if (lens === 'business') {
    keepIds = new Set(snapshot.nodes.filter((n) => !isEngineeringRefNode(n)).map((n) => n.id));
  } else if (lens === 'workforce') {
    keepIds = new Set(
      snapshot.nodes
        .filter((n) => !isEngineeringRefNode(n) && WORKFORCE_KINDS.has(n.kind))
        .map((n) => n.id),
    );
  } else {
    // 'wiki': wiki_page + business concepts/seeds + directly linked IPs/assets
    const core = new Set(
      snapshot.nodes
        .filter((n) => !isEngineeringRefNode(n) && WIKI_KINDS.has(n.kind))
        .map((n) => n.id),
    );
    keepIds = new Set(core);
    for (const e of snapshot.edges) {
      if (core.has(e.fromId)) keepIds.add(e.toId);
      if (core.has(e.toId)) keepIds.add(e.fromId);
    }
  }

  return {
    ...snapshot,
    nodes: snapshot.nodes.filter((n) => keepIds.has(n.id)),
    edges: snapshot.edges.filter((e) => keepIds.has(e.fromId) && keepIds.has(e.toId)),
  };
}

export function detectMemoryGaps(
  snapshot: MemoryGraphSnapshot,
  wikiPages: readonly WikiPage[] = [],
): MemoryGapItem[] {
  const gaps: MemoryGapItem[] = [];
  const byId = new Map(snapshot.nodes.map((n) => [n.id, n]));
  const adj = new Map<string, MemoryNode[]>();
  const inDegree = new Map<string, number>();

  for (const e of snapshot.edges) {
    const a = byId.get(e.fromId);
    const b = byId.get(e.toId);
    if (!a || !b) continue;
    if (!adj.has(a.id)) adj.set(a.id, []);
    if (!adj.has(b.id)) adj.set(b.id, []);
    adj.get(a.id)!.push(b);
    adj.get(b.id)!.push(a);
    inDegree.set(b.id, (inDegree.get(b.id) ?? 0) + 1);
  }

  // 1. IPs with no Wiki note and no Business Context Seed / Glossary concept
  for (const node of snapshot.nodes) {
    if (node.kind !== 'ip') continue;
    const neigh = adj.get(node.id) ?? [];
    const hasKnowledge = neigh.some(
      (n) =>
        n.scopeLayer !== 'engineering_reference' &&
        (n.kind === 'wiki_page' || n.kind === 'context_seed' || n.kind === 'concept'),
    );
    if (!hasKnowledge) {
      gaps.push({
        id: `gap:orphan_ip:${node.sourceRecordId}`,
        severity: 'high',
        category: 'orphan_ip',
        title: `IP "${node.title}" has no Wiki or Context Seed link`,
        detail: 'No wiki note, context seed, or business glossary concept references this IP yet.',
        nodeId: node.id,
        suggestedAction: 'Open IP or add a Wiki note mentioning it',
        actionRoute: `/ip/${encodeURIComponent(node.sourceRecordId)}`,
      });
    }
  }

  // 2. Wiki pages with broken [[wikilinks]]
  if (wikiPages.length > 0) {
    const linkIndexEntries = wikiPages.map((p) => ({
      relativePath: p.relativePath,
      title: p.title,
      aliases: p.aliases,
    }));
    for (const page of wikiPages) {
      const broken = unresolvedLinks(page.markdown, linkIndexEntries);
      if (broken.length > 0) {
        const wid = `wiki_page:${page.relativePath}`;
        const sample = broken.slice(0, 3).map((b) => `[[${b.target}]]`).join(', ');
        gaps.push({
          id: `gap:broken_wikilink:${page.relativePath}`,
          severity: 'medium',
          category: 'broken_wikilink',
          title: `Wiki "${page.title}" has ${broken.length} unresolved link${broken.length === 1 ? '' : 's'}`,
          detail: `Unresolved targets: ${sample}${broken.length > 3 ? ` (+${broken.length - 3} more)` : ''}.`,
          nodeId: byId.has(wid) ? wid : undefined,
          suggestedAction: 'Open Wiki page to fix or create target note',
          actionRoute: `/wiki?path=${encodeURIComponent(page.relativePath)}`,
        });
      }
    }
  }

  // 3. Orphan Wiki pages (no incoming wikilinks, excluding index/README)
  for (const node of snapshot.nodes) {
    if (node.kind !== 'wiki_page') continue;
    const base = node.sourceRecordId.split('/').pop()?.toLowerCase() ?? '';
    if (base === 'index.md' || base === 'readme.md' || base === 'home.md') continue;
    if ((inDegree.get(node.id) ?? 0) === 0 && (adj.get(node.id)?.length ?? 0) === 0) {
      gaps.push({
        id: `gap:orphan_wiki:${node.sourceRecordId}`,
        severity: 'low',
        category: 'orphan_wiki',
        title: `Unlinked Wiki note: "${node.title}"`,
        detail: `${node.sourceRecordId} has no incoming or outgoing connections in the business graph.`,
        nodeId: node.id,
        suggestedAction: 'Open Wiki note and link to an IP or related note',
        actionRoute: `/wiki?path=${encodeURIComponent(node.sourceRecordId)}`,
      });
    }
  }

  // 4. Assets with no Tasks, Campaigns, or Wiki coverage
  for (const node of snapshot.nodes) {
    if (node.kind !== 'asset') continue;
    const neigh = adj.get(node.id) ?? [];
    const hasActivity = neigh.some((n) => n.kind === 'task' || n.kind === 'campaign' || n.kind === 'wiki_page');
    if (!hasActivity) {
      gaps.push({
        id: `gap:unlinked_asset:${node.sourceRecordId}`,
        severity: 'low',
        category: 'unlinked_asset',
        title: `Asset "${node.title}" has no linked tasks, campaigns, or wiki notes`,
        detail: node.summary || 'Asset exists in the library without active task or promotion tracking.',
        nodeId: node.id,
        suggestedAction: 'Open Asset or create a task',
        actionRoute: `/assets/${encodeURIComponent(node.sourceRecordId)}`,
      });
    }
  }

  // 5. Open decisions without recorded outcomes & stale/invalidated assumptions
  for (const node of snapshot.nodes) {
    if (node.authorityStore === 'decisions' && node.status === 'open') {
      gaps.push({
        id: `gap:open_decision:${node.sourceRecordId}`,
        severity: 'medium',
        category: 'open_decision',
        title: `Open decision without outcome: "${node.title}"`,
        detail: node.summary || 'Record an outcome once results are observed.',
        nodeId: node.id,
        suggestedAction: 'Inspect decision and record outcome',
      });
    } else if (node.kind === 'assumption' && (node.status === 'invalidated' || node.status === 'unverified' || node.status === 'stale')) {
      gaps.push({
        id: `gap:stale_assumption:${node.sourceRecordId}`,
        severity: node.status === 'invalidated' ? 'high' : 'medium',
        category: 'stale_assumption',
        title: `Assumption (${node.status}): "${node.title}"`,
        detail: node.summary || 'Review assumption validity and affected work.',
        nodeId: node.id,
        suggestedAction: 'Inspect assumption dependencies',
      });
    }
  }

  const order = { high: 0, medium: 1, low: 2 } as const;
  gaps.sort((a, b) => order[a.severity] - order[b.severity] || a.title.localeCompare(b.title));
  return gaps;
}

export function computeLensCounts(
  snapshot: MemoryGraphSnapshot,
  gaps: readonly MemoryGapItem[],
): MemoryLensCounts {
  return {
    business: applyMemoryLens(snapshot, 'business').nodes.length,
    wiki: applyMemoryLens(snapshot, 'wiki').nodes.length,
    workforce: applyMemoryLens(snapshot, 'workforce').nodes.length,
    gaps: gaps.length,
    engineering: applyMemoryLens(snapshot, 'engineering').nodes.length,
    all: snapshot.nodes.length,
  };
}
