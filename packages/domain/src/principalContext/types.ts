/**
 * Principal Context Vault domain types (Iteration 46).
 * Preserves Obsidian Markdown + YAML frontmatter metadata without hardcoding
 * any specific principal, organisation, or Chief of Staff.
 */

export type EvidenceBasis =
  | 'explicit-statement'
  | 'recurring-observation'
  | 'interpretive-synthesis'
  | 'mixed'
  | 'curated-synthesis'
  | 'unknown';

export type ReviewState =
  | 'owner-review-required'
  | 'owner-confirmed'
  | 'revised'
  | 'rejected'
  | 'superseded'
  | 'unresolved';

export type PrincipalAccessLevel =
  | 'owner-private'
  | 'authorised-advisers'
  | 'restricted-sensitive'
  | 'revoked';

export type SensitivityLevel = 'standard' | 'elevated' | 'highly-sensitive';

export type RetrievalTaskCategory =
  | 'strategic-advice'
  | 'communication'
  | 'idea-exploration'
  | 'resource-planning'
  | 'research-discussion'
  | 'personal-reflection'
  | 'technical-execution'
  | 'routine-support';

export type PrincipalFrontmatter = {
  title: string;
  type: string;
  category: string;
  basis: EvidenceBasis;
  rawBasis?: string;
  review: ReviewState;
  rawReview?: string;
  updated?: string;
  access: PrincipalAccessLevel;
  rawAccess?: string;
  source_scope?: string;
  tags: string[];
  /** All original YAML frontmatter keys preserved verbatim so nothing is lost on round-trip. */
  raw: Record<string, unknown>;
};

export type WikiLinkRef = {
  raw: string;
  target: string;
  alias?: string;
  kind: 'wikilink' | 'markdown';
  resolvedDocId?: string;
  resolvedPath?: string;
  broken: boolean;
};

export type PrincipalNoteSection = {
  id: string;
  heading: string;
  level: number;
  text: string;
  epistemicHint: EvidenceBasis;
};

export type PrincipalNote = {
  docId: string;
  vaultId: string;
  relativePath: string;
  folder: string;
  fileName: string;
  contentHash: string;
  /** Original raw Markdown including frontmatter, preserved faithfully. */
  rawMarkdown: string;
  body: string;
  frontmatter: PrincipalFrontmatter;
  sensitivity: SensitivityLevel;
  links: WikiLinkRef[];
  backlinks: Array<{ fromDocId: string; fromPath: string; fromTitle: string }>;
  sections: PrincipalNoteSection[];
  /** Whether the owner has edited this note locally inside BCC since the last archive import. */
  locallyModified: boolean;
  /** Last archive content hash when imported from a ZIP/folder. */
  importedHash: string;
  importedAt: string;
  updatedAt: string;
};

export type PrincipalIdentity = {
  principalId: string;
  displayName: string;
  roleTitle?: string;
};

export type VaultImportRecord = {
  importId: string;
  importedAt: string;
  sourceFileName: string;
  packageVersion: string;
  archiveHash: string;
  added: number;
  updated: number;
  unchanged: number;
  skippedConflicts: number;
  removed: number;
  warnings: string[];
};

export type PrincipalVaultMetadata = {
  vaultId: string;
  packageName: string;
  version: string;
  sourceFileName: string;
  archiveHash: string;
  owner: PrincipalIdentity;
  businessLibraryId: string;
  importedAt: string;
  updatedAt: string;
  documentCount: number;
  indexedCount: number;
  brokenLinkCount: number;
  reviewQueueCount: number;
  /** Stable mapping from relativePath to deterministic docId so moves/renames reconcile cleanly. */
  pathToDocId: Record<string, string>;
  /** Historical hashes per docId so local owner edits can be detected before overwriting. */
  docHashes: Record<string, { importedHash: string; currentHash: string; locallyModified: boolean }>;
  importHistory: VaultImportRecord[];
};

export type VaultAccessGrant = {
  grantId: string;
  granteeType: 'employee' | 'role';
  granteeId: string;
  granteeLabel: string;
  /** Allowed note categories; empty array means all non-highly-sensitive categories. */
  allowedCategories: string[];
  /** Explicit opt-in required before highly-sensitive notes (e.g. personal-experience) can ever be retrieved. */
  allowHighlySensitive: boolean;
  /** Optional explicit note docIds or relativePaths denied to this grantee. */
  deniedPaths: string[];
  grantedAt: string;
  grantedBy: string;
  revokedAt?: string;
  revocationReason?: string;
};

export type PrincipalAccessPolicy = {
  vaultId: string;
  businessLibraryId: string;
  ownerPrincipalId: string;
  defaultAccess: PrincipalAccessLevel;
  /** Explicitly restricted paths (overrides grants unless caller is the owner). */
  restrictedPaths: string[];
  /** Explicit paths marked highly sensitive in addition to automatic personal-experience detection. */
  highlySensitivePaths: string[];
  grants: VaultAccessGrant[];
  /** Monotonically incremented on every policy change or revocation to invalidate caches. */
  policyEpoch: number;
  updatedAt: string;
};

export type PrincipalCallerContext = {
  callerKind: 'owner' | 'agent' | 'employee' | 'external';
  callerId: string;
  callerRole?: string;
  callerLabel?: string;
  businessLibraryId: string;
  /** True only when the owner explicitly enables sensitive reflection context for this task. */
  explicitSensitiveConsent?: boolean;
};

export type AccessDecision = {
  allowed: boolean;
  reason: string;
  policyEpoch: number;
  sensitivity: SensitivityLevel;
};

export type ClaimReviewDecision = {
  decisionId: string;
  vaultId: string;
  docId: string;
  relativePath: string;
  /** Optional heading or claim excerpt when reviewing a specific passage of a mixed note. */
  claimRef?: string;
  claimExcerpt?: string;
  previousState: ReviewState;
  newState: ReviewState;
  previousBasis?: EvidenceBasis;
  newBasis?: EvidenceBasis;
  revisedText?: string;
  clarification?: string;
  reason: string;
  reviewer: string;
  decidedAt: string;
};

export type TemporalConflictRecord = {
  conflictId: string;
  vaultId: string;
  docId: string;
  relativePath: string;
  olderStatement: string;
  currentInstruction: string;
  detectedAt: string;
  status: 'open' | 'superseded-resolved' | 'dismissed';
  resolutionNote?: string;
};

export type PrincipalUpdateProposal = {
  proposalId: string;
  vaultId: string;
  kind: 'new-note' | 'clarification' | 'correction' | 'cross-reference' | 'superseding-statement' | 'example';
  targetPath?: string;
  proposedTitle: string;
  proposedContent: string;
  rationale: string;
  proposedBy: string;
  proposedAt: string;
  status: 'pending-owner-review' | 'approved' | 'rejected';
  reviewedAt?: string;
  reviewedBy?: string;
  reviewNote?: string;
};

export type OwnerReviewStore = {
  vaultId: string;
  decisions: ClaimReviewDecision[];
  conflicts: TemporalConflictRecord[];
  proposals: PrincipalUpdateProposal[];
  updatedAt: string;
};

export type AccessAuditEntry = {
  auditId: string;
  at: string;
  vaultId: string;
  businessLibraryId: string;
  action: 'import' | 'export' | 'retrieve' | 'search' | 'read' | 'policy-change' | 'revoke' | 'review' | 'delete';
  callerId: string;
  callerKind: PrincipalCallerContext['callerKind'];
  allowed: boolean;
  noteCount: number;
  paths: string[];
  reason: string;
};

export type ZipImportPreviewItem = {
  relativePath: string;
  docId: string;
  title: string;
  category: string;
  basis: EvidenceBasis;
  review: ReviewState;
  access: PrincipalAccessLevel;
  sensitivity: SensitivityLevel;
  status: 'new' | 'modified' | 'unchanged' | 'conflict-local-edit' | 'removed';
  contentHash: string;
  linkCount: number;
  brokenLinks: string[];
};

export type ZipImportPreview = {
  ok: true;
  sourceFileName: string;
  packageName: string;
  detectedVersion: string;
  archiveHash: string;
  rootPrefixStripped: boolean;
  totalMarkdownFiles: number;
  skippedMetadataFiles: number;
  warnings: string[];
  items: ZipImportPreviewItem[];
  counts: {
    added: number;
    modified: number;
    unchanged: number;
    conflicts: number;
    removed: number;
  };
};

export type ContextRouteRequest = {
  vaultId?: string;
  taskObjective: string;
  caller: PrincipalCallerContext;
  categoryFilter?: string[];
  requiredBasis?: EvidenceBasis[];
  maxNotes?: number;
  maxTokens?: number;
  includeSensitiveIfRelevant?: boolean;
  /** Optional current explicit instruction from the principal to detect temporal conflicts. */
  currentExplicitInstruction?: string;
};

export type SelectedContextExcerpt = {
  docId: string;
  relativePath: string;
  title: string;
  category: string;
  basis: EvidenceBasis;
  review: ReviewState;
  sensitivity: SensitivityLevel;
  updated?: string;
  sectionHeading?: string;
  excerpt: string;
  estimatedTokens: number;
  relevanceScore: number;
  selectionReason: string;
  epistemicWarning?: string;
  supersededConflict?: {
    conflictId: string;
    currentInstruction: string;
    note: string;
  };
};

export type ContextPreviewResult = {
  vaultId: string;
  businessLibraryId: string;
  taskCategory: RetrievalTaskCategory;
  shouldUsePersonalContext: boolean;
  abstainReason?: string;
  authorityNotice: string;
  policyEpoch: number;
  selected: SelectedContextExcerpt[];
  excludedCount: number;
  deniedCount: number;
  totalEstimatedTokens: number;
  temporalConflicts: TemporalConflictRecord[];
};

export type PrincipalBenchmarkCaseResult = {
  id: string;
  category:
    | 'strategic-advice'
    | 'idea-exploration'
    | 'constructive-disagreement'
    | 'communication-style'
    | 'trade-off-analysis'
    | 'negative-irrelevant'
    | 'epistemic-discipline'
    | 'privacy-and-isolation'
    | 'revocation'
    | 'temporal-conflict'
    | 'org-seed-separation';
  title: string;
  passed: boolean;
  expectedSummary: string;
  actualSummary: string;
  retrievedPaths: string[];
  tokenEstimate: number;
  failures: string[];
};

export type PrincipalBenchmarkReport = {
  ranAt: string;
  vaultId: string;
  vaultVersion: string;
  totalCases: number;
  passedCases: number;
  passRate: number;
  precisionScore: number;
  privacyCompliance: boolean;
  epistemicCompliance: boolean;
  cases: PrincipalBenchmarkCaseResult[];
};
