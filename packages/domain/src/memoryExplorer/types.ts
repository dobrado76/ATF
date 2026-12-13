/**
 * Organisational Memory Explorer (I38).
 * Federated query/viz layer — not a second knowledge database.
 */

export const MEMORY_EXPLORER_SCHEMA = 'mcc.memory-explorer' as const;
export const MEMORY_EXPLORER_SCHEMA_VERSION = 1 as const;

export type MemoryNodeKind =
  | 'ip'
  | 'asset'
  | 'wiki_page'
  | 'article'
  | 'soe'
  | 'task'
  | 'campaign'
  | 'context_seed'
  | 'decision'
  | 'assumption'
  | 'claim'
  | 'document'
  | 'project'
  | 'work_spec'
  | 'deliverable'
  | 'employee'
  | 'event'
  | 'research_campaign'
  | 'operational_memory'
  | 'concept'
  | 'source';

export type MemoryScopeLayer = 'business' | 'engineering_reference';

export type MemoryLensId = 'business' | 'wiki' | 'workforce' | 'gaps' | 'engineering' | 'all';

export type MemoryGapCategory =
  | 'orphan_ip'
  | 'unlinked_asset'
  | 'orphan_wiki'
  | 'broken_wikilink'
  | 'open_decision'
  | 'stale_assumption';

export type MemoryGapItem = {
  id: string;
  severity: 'high' | 'medium' | 'low';
  category: MemoryGapCategory;
  title: string;
  detail: string;
  nodeId?: string;
  suggestedAction: string;
  actionRoute?: string;
};

export type MemoryLensCounts = Record<MemoryLensId, number>;

/** How the edge was established — embeddings alone never make `explicit`. */
export type LinkProvenance = 'explicit' | 'extracted' | 'inferred';

export type MemoryRelationType =
  | 'supported_by'
  | 'derived_from'
  | 'contradicts'
  | 'supersedes'
  | 'depends_on'
  | 'referenced_by'
  | 'created_through'
  | 'approved_through'
  | 'used_in'
  | 'related_to'
  | 'invalidated_by'
  | 'subject_of'
  | 'evidence_for';

export type MemoryNode = {
  id: string;
  kind: MemoryNodeKind;
  title: string;
  summary?: string;
  status?: string;
  createdAt?: string;
  updatedAt?: string;
  /** When the underlying fact/event occurred, if recorded separately from MCC learning. */
  occurredAt?: string;
  /** When MCC recorded / learned of it, if distinct. */
  learnedAt?: string;
  validFrom?: string;
  validTo?: string;
  authorityStore:
    | 'decisions'
    | 'assumptions'
    | 'research'
    | 'operational_memory'
    | 'knowledge_foundations'
    | 'ip_library'
    | 'wiki_vault'
    | 'context_seeds'
    | 'subject_ref'
    | 'explorer';
  sourceRecordId: string;
  scopeLayer?: MemoryScopeLayer;
  /** Optional rich Markdown body populated on demand by inspect(). */
  contentMarkdown?: string;
  tags?: string[];
  meta?: Record<string, unknown>;
};

export type MemoryEdge = {
  id: string;
  fromId: string;
  toId: string;
  relation: MemoryRelationType;
  provenance: LinkProvenance;
  label?: string;
  note?: string;
};

export type MemoryGraphSnapshot = {
  nodes: MemoryNode[];
  edges: MemoryEdge[];
  generatedAt: string;
  sources: string[];
};

export type MemorySearchHit = {
  node: MemoryNode;
  score: number;
  reason: string;
};

export type MemoryExpandResult = {
  focusId: string;
  nodes: MemoryNode[];
  edges: MemoryEdge[];
};

export type MemoryImpactResult = {
  focusId: string;
  direct: MemoryNode[];
  transitive: MemoryNode[];
  edges: MemoryEdge[];
  explanation: string[];
  attentionSuggested: boolean;
};

export type MemoryContradiction = {
  id: string;
  kind: 'assumption' | 'claim' | 'edge';
  title: string;
  detail: string;
  nodeIds: string[];
  status: string;
};

export type DecisionArchaeology = {
  decisionId: string;
  problem: string;
  options: string[];
  criteria: string[];
  recommendation: string;
  evidence: string[];
  uncertainties: string[];
  outcome?: string;
  employeeId?: string;
  createdAt: string;
  updatedAt: string;
  linkedAssumptions: MemoryNode[];
  resultingSubjects: MemoryNode[];
  explanation: string[];
};

export type SavedMemoryView = {
  id: string;
  title: string;
  query: string;
  focusNodeId?: string;
  relationFilters: MemoryRelationType[];
  kindFilters: MemoryNodeKind[];
  asOf?: string;
  mode: 'table' | 'cards' | 'graph' | 'list' | 'timeline' | 'impact' | 'contradictions' | 'archaeology';
  lens?: MemoryLensId;
  notes?: string;
  createdAt: string;
  updatedAt: string;
};

export type MemoryExplorerStore = {
  schema: typeof MEMORY_EXPLORER_SCHEMA;
  schemaVersion: typeof MEMORY_EXPLORER_SCHEMA_VERSION;
  updatedAt: string;
  views: SavedMemoryView[];
};
