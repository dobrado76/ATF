export type SeedSourceType = 'library_dir' | 'external_dir' | 'library_zip' | 'external_zip';

export type SeedScopeKind = 'organization' | 'project' | 'restricted';

export type SeedAuthorityKind =
  | 'established_fact'
  | 'approved_decision'
  | 'published_research'
  | 'working_hypothesis'
  | 'draft'
  | 'superseded'
  | 'fictional_canon'
  | 'speculative_concept'
  | 'conflicting_version'
  /** Promotional copy: describes how MMG presents itself, not what is true. */
  | 'marketing_material'
  /** Opinion, discussion or third-party commentary. */
  | 'commentary'
  /** Model output that no person has verified. */
  | 'ai_generated';

export type RetrievalMode =
  | 'focused_lookup'
  | 'contextual_research'
  | 'graph_exploration'
  | 'broad_synthesis'
  | 'coverage_verification';

export type RerankerMode = 'none' | 'term_overlap' | 'local_cross';

export type RetrievalOutcomeStatus =
  | 'supported'
  | 'conflicting_evidence'
  | 'insufficient_evidence'
  | 'source_unavailable'
  | 'outside_authorised_scope';

export type SeedEmbeddingConfig = {
  providerId: 'local-tfidf-v1' | string;
  modelVersion: string;
  dimensions?: number;
};

export type SeedSourceConfig = {
  id: string;
  title: string;
  enabled: boolean;
  sourceType: SeedSourceType;
  /** Relative to libraryRoot for library_* types; absolute/portable for external_* types. */
  sourcePath: string;
  scope: SeedScopeKind;
  projectIds?: string[];
  ownerEmployeeId?: string;
  allowedDomains?: string[];
  /** Higher wins when authority levels tie across seeds. */
  authorityPriority?: number;
  rerankerMode?: RerankerMode;
  embeddingConfig?: SeedEmbeddingConfig;
  /** Optional contextual description enrichment (off by default). */
  enablePassageContextHeaders?: boolean;
  /** Optional authority rules by domain prefix -> preferred authority kinds or priority boost. */
  domainAuthorityRules?: Record<string, { preferredKinds?: SeedAuthorityKind[]; priorityBoost?: number }>;
  /** Optional references to dependent Context Seeds (resolved without duplicating source files). */
  dependencies?: SeedDependencyRef[];
  updatedAt?: string;
};

export type SeedDependencyRef = {
  seedId: string;
  versionConstraint?: string;
  optional?: boolean;
  allowedDomains?: string[];
  reason?: string;
};

export type SeedConfigFile = {
  schemaVersion: '1.0.0';
  seeds: SeedSourceConfig[];
};

export type SeedDocumentKind =
  | 'markdown'
  | 'text'
  | 'json'
  | 'jsonl'
  | 'yaml'
  | 'pdf'
  | 'docx'
  | 'code'
  | 'csv'
  | 'manifest';

export type SeedDocument = {
  id: string;
  seedId: string;
  relativePath: string;
  title: string;
  kind: SeedDocumentKind;
  domain: string;
  version?: string;
  contentHash: string;
  authority?: SeedAuthorityKind;
  sizeBytes: number;
  updatedAt?: string;
  metadata?: Record<string, unknown>;
};

export type SeedSection = {
  id: string;
  seedId: string;
  documentId: string;
  relativePath: string;
  heading: string;
  level: number;
  order: number;
  page?: number;
  text: string;
};

export type SeedPassage = {
  id: string;
  seedId: string;
  documentId: string;
  sectionId: string;
  relativePath: string;
  domain: string;
  heading: string;
  text: string;
  contextHeader?: string;
  page?: number;
  startLine?: number;
  endLine?: number;
  authority?: SeedAuthorityKind;
  version?: string;
  entityIds: string[];
  evidenceIds: string[];
  contentHash: string;
  tokenEstimate: number;
};

export type SeedEntity = {
  id: string;
  seedId: string;
  label: string;
  aliases: string[];
  entityType: string;
  domain: string;
  summary: string;
  authority?: SeedAuthorityKind;
  maturity?: string;
  sourceSupport?: string;
  profilePath?: string;
  evidenceIds: string[];
  metadata?: Record<string, unknown>;
};

export type SeedRelationship = {
  id: string;
  seedId: string;
  fromId: string;
  toId: string;
  relationType: string;
  supportStatus?: 'documented' | 'inferred' | string;
  evidenceIds: string[];
  note?: string;
  sourcePath: string;
};

export type SeedEvidenceRecord = {
  id: string;
  seedId: string;
  sourceId: string;
  locator: string;
  supportKind: string;
  summary: string;
  sourceStatus?: string;
  authority?: SeedAuthorityKind;
  quote?: string;
  sourcePath: string;
};

export type SeedChronologyEvent = {
  id: string;
  seedId: string;
  dateLabel: string;
  title: string;
  domain: string;
  summary: string;
  sourcePath: string;
  entityIds: string[];
};

export type SeedDiagnostic = {
  severity: 'info' | 'warning' | 'error';
  code: string;
  relativePath?: string;
  message: string;
};

export type SeedIndexStats = {
  documentCount: number;
  sectionCount: number;
  passageCount: number;
  entityCount: number;
  relationshipCount: number;
  evidenceCount: number;
  chronologyCount: number;
  unsupportedCount: number;
  buildDurationMs: number;
  indexBytes: number;
};

export type SeedSemanticIndexData = {
  embeddingConfig: SeedEmbeddingConfig;
  idf: Array<[string, number]>;
  vectors: Array<{ passageId: string; norm: number; entries: Array<[string, number]> }>;
};

export type SeedIndex = {
  formatVersion: string;
  seedId: string;
  sourceType: SeedSourceType;
  sourceHash: string;
  packageName?: string;
  packageVersion?: string;
  indexedAt: string;
  documents: SeedDocument[];
  sections: SeedSection[];
  passages: SeedPassage[];
  entities: SeedEntity[];
  relationships: SeedRelationship[];
  evidenceRecords: SeedEvidenceRecord[];
  chronology: SeedChronologyEvent[];
  diagnostics: SeedDiagnostic[];
  semantic: SeedSemanticIndexData;
  stats: SeedIndexStats;
};

export type SeedValidationResult = {
  ok: boolean;
  seedId: string;
  sourceType: SeedSourceType;
  resolvedPath: string;
  sourceExists: boolean;
  packageName?: string;
  packageVersion?: string;
  supportedFiles: number;
  unsupportedFiles: string[];
  diagnostics: SeedDiagnostic[];
};

export type LiveMccFact = {
  id: string;
  title: string;
  summary: string;
  sourceRef: string;
  sourceKind: 'task' | 'project' | 'campaign' | 'decision' | 'event';
  status?: string;
  projectId?: string;
  updatedAt?: string;
};

export type ContextRouteRequest = {
  query: string;
  mode?: RetrievalMode;
  employeeId?: string;
  positionTitle?: string;
  assignmentTitle?: string;
  projectId?: string;
  taskDescription?: string;
  /** Optional explicit domain whitelist for this query. */
  allowedDomains?: string[];
  /** Explicit prohibition list — controlled expansion never crosses into these. */
  prohibitedDomains?: string[];
  /** Allow controlled graph-driven cross-domain expansion. */
  allowScopeExpansion?: boolean;
  /** Specific seed ids to restrict to (otherwise router picks authorised relevant seeds). */
  seedIds?: string[];
  /** Exclude superseded or draft authority kinds when established sources exist. */
  preferAuthoritative?: boolean;
  tokenBudget?: number;
  passageLimit?: number;
  rerankerMode?: RerankerMode;
};

export type DeliveredEvidence = {
  passageId: string;
  seedId: string;
  seedTitle: string;
  documentId: string;
  sectionId: string;
  relativePath: string;
  domain: string;
  heading: string;
  text: string;
  page?: number;
  startLine?: number;
  endLine?: number;
  authority?: SeedAuthorityKind;
  version?: string;
  sourcePriority: number;
  freshness: 'archival_seed' | 'live_mcc';
  score: number;
  scores: {
    lexical: number;
    semantic: number;
    graph: number;
    rrf: number;
    rerank?: number;
  };
  selectionReason: string;
  entityIds: string[];
  evidenceIds: string[];
  tokenEstimate: number;
};

export type ConflictWarning = {
  topic: string;
  items: Array<{ ref: string; label: string; statement: string; freshness: 'archival_seed' | 'live_mcc'; authority?: SeedAuthorityKind }>;
};

export type ContextRouteResult = {
  outcome: RetrievalOutcomeStatus;
  query: string;
  mode: RetrievalMode;
  needsExternalContext: boolean;
  selectedSeedIds: string[];
  searchedDomains: string[];
  expandedDomains: string[];
  usedGraphExpansion: boolean;
  usedReranker: RerankerMode;
  sufficientEvidence: boolean;
  shouldRetrieveFurther: boolean;
  delivered: DeliveredEvidence[];
  liveMccFacts: LiveMccFact[];
  relatedEntities: SeedEntity[];
  relatedRelationships: SeedRelationship[];
  conflicts: ConflictWarning[];
  coverage?: {
    examinedPassages: number;
    totalScopedPassages: number;
    coverageRatio: number;
    examinedDocuments: number;
    totalScopedDocuments: number;
  };
  metrics: {
    retrievedCandidates: number;
    deliveredCount: number;
    retrievedTokensEstimate: number;
    deliveredTokensEstimate: number;
    tokenBudget: number;
    latencyMs: number;
    cacheHit: boolean;
  };
  reason: string;
};

export type BenchmarkQueryCase = {
  id: string;
  category:
    | 'exact_id'
    | 'definition'
    | 'paraphrase'
    | 'relationship'
    | 'chronology'
    | 'cross_domain'
    | 'conflict'
    | 'missing_info'
    | 'canon_boundary'
    | 'provenance'
    | 'restricted'
    | 'coverage';
  query: string;
  mode: RetrievalMode;
  expectedOutcome: RetrievalOutcomeStatus;
  /** Expected relative paths or passage/entity/evidence refs in top-k. */
  expectedRefs: string[];
  forbiddenRefs?: string[];
  prohibitedDomains?: string[];
  allowedDomains?: string[];
};

export type BenchmarkCaseResult = {
  id: string;
  category: BenchmarkQueryCase['category'];
  outcomeMatched: boolean;
  actualOutcome: RetrievalOutcomeStatus;
  recallAtK: number;
  precisionAtK: number;
  reciprocalRank: number;
  ndcgAtK: number;
  citationCorrect: boolean;
  forbiddenLeak: boolean;
  latencyMs: number;
  tokensDelivered: number;
  coverageRatio?: number;
};

export type BenchmarkReport = {
  seedId: string;
  k: number;
  cases: BenchmarkCaseResult[];
  summary: {
    totalCases: number;
    outcomeAccuracy: number;
    meanRecallAtK: number;
    meanPrecisionAtK: number;
    mrr: number;
    meanNdcgAtK: number;
    citationCorrectness: number;
    forbiddenLeaks: number;
    medianLatencyMs: number;
    p95LatencyMs: number;
    avgTokensDelivered: number;
    indexBuildMs: number;
    indexBytes: number;
  };
};

// --- I13 Context Intelligence, Integrity, Memory, Gaps, Dependencies & Compiler ---

export type ContextProfile = {
  id: string;
  targetKind: 'position' | 'template' | 'employee';
  targetId: string;
  title: string;
  defaultSeedIds: string[];
  preferredDomains: string[];
  relevantLibraries?: string[];
  retrievalPriority: 'precision' | 'balanced' | 'breadth';
  defaultMode: RetrievalMode;
  tokenBudget: number;
  allowScopeExpansion: boolean;
  prohibitedDomains?: string[];
  preferAuthoritative: boolean;
  requireOrgOrientation: boolean;
  updatedAt: string;
};

export type EmployeeContextOverride = {
  employeeId: string;
  addSeedIds?: string[];
  excludeSeedIds?: string[];
  preferredDomains?: string[];
  addProjectIds?: string[];
  tokenBudgetOverride?: number;
  allowScopeExpansion?: boolean;
  prohibitedDomains?: string[];
  updatedAt: string;
};

export type ContextProfilesStore = {
  schemaVersion: '1.0.0';
  profiles: ContextProfile[];
  employeeOverrides: EmployeeContextOverride[];
};

export type ResolvedContextProfile = {
  employeeId: string;
  positionId?: string;
  templateKey?: string;
  inheritedFrom?: string;
  seedIds: string[];
  excludedSeedIds: string[];
  preferredDomains: string[];
  prohibitedDomains: string[];
  projectIds: string[];
  defaultMode: RetrievalMode;
  tokenBudget: number;
  allowScopeExpansion: boolean;
  preferAuthoritative: boolean;
  requireOrgOrientation: boolean;
};

export type KnowledgeIntegrityKind =
  | 'stale_source'
  | 'missing_reference'
  | 'broken_relationship'
  | 'superseded_as_current'
  | 'contradiction'
  | 'stale_technical_doc'
  | 'invalidated_assumption'
  | 'orphaned_project_link'
  | 'duplicate_inconsistent_revision';

export type KnowledgeIntegrityFinding = {
  id: string;
  kind: KnowledgeIntegrityKind;
  severity: 'info' | 'warning' | 'critical';
  seedId?: string;
  sourceRef: string;
  relatedRef?: string;
  summary: string;
  remediationHint: string;
  detectedAt: string;
  status: 'open' | 'acknowledged' | 'resolved';
};

export type KnowledgeIntegrityReport = {
  checkedAt: string;
  totalFindings: number;
  staleCount: number;
  contradictionCount: number;
  brokenLinkCount: number;
  findings: KnowledgeIntegrityFinding[];
};

export type MemoryCategory = 'finding' | 'conclusion' | 'blocker' | 'observation' | 'handoff';

export type MemoryPromotionStage =
  | 'observation'
  | 'evidence_review'
  | 'validated'
  | 'promoted'
  | 'superseded'
  | 'expired';

export type OperationalMemoryRecord = {
  id: string;
  employeeId: string;
  assignmentId?: string;
  projectId?: string;
  category: MemoryCategory;
  content: string;
  sourceRefs: string[];
  uncertainty?: string;
  confidence: number;
  proposedAuthority: SeedAuthorityKind;
  stage: MemoryPromotionStage;
  retentionDays: number;
  expiresAt?: string;
  supersededById?: string;
  fingerprint: string;
  createdAt: string;
  updatedAt: string;
};

export type OperationalMemoryStore = {
  schemaVersion: '1.0.0';
  memories: OperationalMemoryRecord[];
};

export type RetrievalMissDiagnosis =
  | 'poor_query_formulation'
  | 'incorrect_retrieval_scope'
  | 'indexing_failure'
  | 'missing_permissions'
  | 'missing_source_material'
  | 'undocumented_knowledge';

export type KnowledgeGapRecord = {
  id: string;
  description: string;
  domain: string;
  diagnosis: RetrievalMissDiagnosis;
  relatedProjectIds: string[];
  relatedTaskIds: string[];
  evidenceRefs: string[];
  detectionMethod: 'retrieval_miss' | 'contradiction' | 'manual' | 'integrity_audit';
  impact: 'low' | 'medium' | 'high';
  priority: 'low' | 'medium' | 'high' | 'critical';
  suggestedResolution: string;
  recommendedOwnerRole: string;
  status: 'open' | 'proposed' | 'in_progress' | 'resolved' | 'dismissed';
  occurrences: number;
  relatedGapIds: string[];
  fingerprint: string;
  linkedTaskId?: string;
  createdAt: string;
  updatedAt: string;
};

export type KnowledgeGapsStore = {
  schemaVersion: '1.0.0';
  gaps: KnowledgeGapRecord[];
};

export type DependencyResolutionResult = {
  rootSeedId: string;
  resolvedSeedIds: string[];
  edges: Array<{ fromSeedId: string; toSeedId: string; versionConstraint?: string; optional?: boolean }>;
  missingDependencies: Array<{ fromSeedId: string; missingSeedId: string; optional: boolean; reason: string }>;
  circularChains: string[][];
  versionMismatches: Array<{ fromSeedId: string; targetSeedId: string; required: string; actual?: string }>;
};

export type CompileProfile = 'compact_orientation' | 'full' | 'scoped' | 'historical_snapshot';
export type CompileDependencyStrategy = 'referenced' | 'self_contained';
export type CompileOutputFormat = 'folder' | 'zip';

export type CompileSeedRequest = {
  packageId: string;
  title: string;
  version?: string;
  profile: CompileProfile;
  dependencyStrategy: CompileDependencyStrategy;
  outputFormat: CompileOutputFormat;
  outputPath: string;
  sourceSeedIds?: string[];
  projectIds?: string[];
  allowedDomains?: string[];
  excludePaths?: string[];
  historicalRevisionAt?: string;
  /** Fixed ISO timestamp for deterministic byte-identical compilation tests when desired. */
  deterministicTimestamp?: string;
};

export type CompilePreviewResult = {
  ok: boolean;
  packageId: string;
  profile: CompileProfile;
  dependencyStrategy: CompileDependencyStrategy;
  includedFiles: Array<{ relativePath: string; contentHash: string; sizeBytes: number; sourceSeedId?: string }>;
  excludedCount: number;
  resolvedDependencies: string[];
  unresolvedDependencies: string[];
  limitations: string[];
  totalBytes: number;
};

export type CompileSeedResult = {
  ok: true;
  outputPath: string;
  outputFormat: CompileOutputFormat;
  manifestHash: string;
  writtenFiles: string[];
  fileCount: number;
  totalBytes: number;
  validated: boolean;
  limitations: string[];
} | { ok: false; message: string };

