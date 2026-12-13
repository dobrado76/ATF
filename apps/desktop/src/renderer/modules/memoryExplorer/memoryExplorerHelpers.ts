import type { MemoryExplorerLens, MemoryExplorerMode } from '../../../shared/contracts';

export type MemoryNodeDto = {
  id: string;
  kind: string;
  title: string;
  summary: string;
  contentMarkdown?: string;
  status?: string;
  createdAt?: string;
  updatedAt?: string;
  authorityStore: string;
  sourceRecordId: string;
  scopeLayer?: 'business' | 'engineering_reference';
  tags?: string[];
  path?: string;
  ipId?: string;
  assetId?: string;
  meta?: Record<string, unknown>;
};

export type MemoryEdgeDto = {
  id: string;
  fromId: string;
  toId: string;
  relation: string;
  provenance: string;
  label?: string;
};

export type MemoryGapDto = {
  id: string;
  severity: 'high' | 'medium' | 'low';
  category: 'orphan_ip' | 'broken_wikilink' | 'orphan_wiki' | 'unlinked_asset' | 'open_decision' | 'stale_assumption';
  title: string;
  detail: string;
  nodeId?: string;
  suggestedAction: string;
  actionRoute?: string;
};

export type MemoryLensCountsDto = Record<MemoryExplorerLens, number>;

export type MemoryExplorerQueryResultDto = {
  hits: Array<{ node: MemoryNodeDto; score: number; matchedOn: string[] }>;
  graph: { nodes: MemoryNodeDto[]; edges: MemoryEdgeDto[]; totalNodes: number; totalEdges: number; truncated: boolean };
  sources: Record<string, number>;
  lens: MemoryExplorerLens;
  lensCounts: MemoryLensCountsDto;
  gaps: MemoryGapDto[];
  generatedAt: string;
  honesty: string;
};

export type MemoryInspectResultDto = {
  node: MemoryNodeDto;
  edges: MemoryEdgeDto[];
  neighbours: MemoryNodeDto[];
};

export type MemoryBookmarkDto = {
  id: string;
  name: string;
  mode: MemoryExplorerMode;
  lens?: MemoryExplorerLens;
  query?: string;
  focusNodeId?: string;
  asOf?: string;
  savedAt: string;
};

export const MEMORY_KIND_COLORS: Record<string, string> = {
  ip: '#f59e0b',
  asset: '#fb923c',
  wiki_page: '#22d3ee',
  article: '#e879f9',
  soe: '#818cf8',
  project: '#34d399',
  task: '#4ade80',
  campaign: '#f43f5e',
  context_seed: '#14b8a6',
  decision: '#60a5fa',
  assumption: '#fbbf24',
  claim: '#c084fc',
  source: '#94a3b8',
  work_spec: '#2dd4bf',
  employee: '#f472b6',
  research_campaign: '#a78bfa',
  concept: '#38bdf8',
  operational_memory: '#f97316',
  document: '#94a3b8',
};

const KIND_LABELS: Record<string, string> = {
  ip: 'IP',
  asset: 'Asset',
  wiki_page: 'Wiki Note',
  article: 'Article',
  soe: 'SOE Site',
  project: 'Project',
  task: 'Task',
  campaign: 'Campaign',
  context_seed: 'Context Seed',
  decision: 'Decision',
  assumption: 'Assumption',
  claim: 'Claim',
  source: 'Source',
  work_spec: 'Work Spec',
  employee: 'Employee',
  research_campaign: 'Research',
  concept: 'Knowledge Concept',
  operational_memory: 'Memory Note',
  document: 'Document',
};

const STORE_LABELS: Record<string, string> = {
  ip_library: 'IP Library',
  wiki_vault: 'Wiki Vault',
  context_seeds: 'Context Seeds',
  knowledge_foundations: 'Knowledge Foundations',
  decision_journal: 'Decision Journal',
  assumption_registry: 'Assumptions',
  research_workspace: 'Research',
  operational_memory: 'Workforce Memory',
  workforce_registry: 'Workforce',
  work_engine: 'Work Engine',
  project_registry: 'Projects',
};

const GENERIC_RELATIONS = new Set(['related', 'related_to', 'related-to', 'see_also', 'see also']);

/**
 * Returns a concise human label for an edge ONLY when the relationship carries
 * specific meaning (e.g. "asset of IP", "wikilink", "contradicts", "supersedes").
 * Generic filler labels like "related" / "related_to" return null so the UI does
 * not repeat meaningless text on every connection.
 */
export function meaningfulEdgeLabel(edge: { relation: string; label?: string }): string | null {
  const raw = (edge.label?.trim() || edge.relation.trim()).replace(/_/g, ' ');
  if (!raw) return null;
  if (GENERIC_RELATIONS.has(raw.toLowerCase()) || GENERIC_RELATIONS.has(edge.relation.toLowerCase())) {
    if (edge.label && !GENERIC_RELATIONS.has(edge.label.trim().toLowerCase())) {
      return edge.label.trim().replace(/_/g, ' ');
    }
    return null;
  }
  return raw;
}

export function memoryKindColor(kind: string): string {
  return MEMORY_KIND_COLORS[kind] ?? '#94a3b8';
}

export function memoryKindLabel(kind: string): string {
  return KIND_LABELS[kind] ?? kind.replace(/_/g, ' ');
}

export function memoryStoreLabel(store: string): string {
  return STORE_LABELS[store] ?? store.replace(/_/g, ' ');
}

export function sourceRouteForNode(node: MemoryNodeDto): { route: string; label: string } | null {
  switch (node.kind) {
    case 'ip':
      return { route: `/ip/${encodeURIComponent(node.sourceRecordId)}`, label: 'Open IP' };
    case 'asset':
      return { route: `/assets/${encodeURIComponent(node.sourceRecordId)}`, label: 'Open Asset' };
    case 'project':
      return { route: `/projects/${encodeURIComponent(node.sourceRecordId)}`, label: 'Open Project' };
    case 'task':
      return { route: `/tasks/${encodeURIComponent(node.sourceRecordId)}`, label: 'Open Task' };
    case 'wiki_page':
      return {
        route: `/wiki?tab=vault&path=${encodeURIComponent(node.path || node.sourceRecordId)}`,
        label: 'Open in Wiki',
      };
    case 'concept':
      return {
        route: `/wiki?tab=foundations&entry=${encodeURIComponent(node.sourceRecordId)}`,
        label: 'Open in Foundations',
      };
    case 'context_seed':
      return { route: '/wiki?tab=principal', label: 'Open Principal Context' };
    case 'article':
      return { route: '/blogs', label: 'Open Blogs' };
    case 'soe':
      return { route: `/soe/${encodeURIComponent(node.sourceRecordId)}`, label: 'Open SOE' };
    case 'campaign':
      return { route: '/campaigns', label: 'Open Marketing' };
    case 'employee':
      return { route: `/workforce?employee=${encodeURIComponent(node.sourceRecordId)}`, label: 'Open in Workforce' };
    case 'decision':
    case 'assumption':
    case 'claim':
    case 'source':
    case 'research_campaign':
    case 'operational_memory':
      return { route: '/workforce', label: 'Open Workforce' };
    default:
      return null;
  }
}

export function formatShortDate(iso?: string): string {
  if (!iso) return '—';
  const match = iso.match(/^\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : iso.slice(0, 10);
}

export function extractIpSlugFromPath(path?: string): string | undefined {
  if (!path) return undefined;
  const match = path.replace(/\\/g, '/').match(/(?:^|\/)ips\/([^/]+)\//i);
  return match?.[1];
}
