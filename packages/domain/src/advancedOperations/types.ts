/**
 * Advanced Organisational Operations (I42).
 * M1: Literary Production & Continuity. One store — not twelve frameworks.
 */

export const ADVANCED_OPS_SCHEMA = 'mcc.advanced-operations' as const;
export const ADVANCED_OPS_SCHEMA_VERSION = 1 as const;

export type AdvancedDomain =
  | 'literary'
  | 'localisation'
  | 'preservation'
  | 'commerce'
  | 'education'
  | 'product_release'
  | 'security'
  | 'equipment'
  | 'experiments'
  | 'membership'
  | 'royalties'
  | 'partnerships';

export type LiteraryStage =
  | 'outline'
  | 'draft'
  | 'developmental_review'
  | 'continuity_review'
  | 'line_edit'
  | 'copy_edit'
  | 'proofreading'
  | 'final'
  | 'publication_prep'
  | 'withdrawn';

export type LiteraryProject = {
  id: string;
  title: string;
  universe?: string;
  series?: string;
  /** SOE slug or library SOE id when known. */
  soeRef?: string;
  /** Lore / canon document keys. */
  canonDocumentRefs: string[];
  status: 'active' | 'paused' | 'archived';
  notes?: string;
  createdAt: string;
  updatedAt: string;
};

export type LiteraryManuscript = {
  id: string;
  projectId: string;
  title: string;
  kind: 'book' | 'chapter' | 'scene' | 'quest_script' | 'other';
  stage: LiteraryStage;
  /** Working manuscript text (demo / local). */
  body: string;
  documentRef?: string;
  spoilerBoundary?: string;
  version: number;
  evidence: string[];
  createdAt: string;
  updatedAt: string;
};

export type CanonRule = {
  id: string;
  projectId: string;
  title: string;
  /** Short rule statement. */
  statement: string;
  /** Patterns that violate the rule when present in manuscript (case-insensitive). */
  violationHints: string[];
  /** Patterns that should appear nearby for a confident hit (optional). */
  contextHints?: string[];
  /** Authority citations — soe:/doc: preferred. */
  evidence: string[];
  spoilerLevel: 'none' | 'soft' | 'hard';
  createdAt: string;
  updatedAt: string;
};

export type ContinuityFinding = {
  id: string;
  projectId: string;
  manuscriptId: string;
  ruleId: string;
  severity: 'info' | 'low' | 'medium' | 'high';
  title: string;
  detail: string;
  /** Exact-ish manuscript excerpt that triggered the finding. */
  passage: string;
  evidence: string[];
  status: 'open' | 'accepted' | 'dismissed' | 'fixed';
  createdAt: string;
  updatedAt: string;
};

export type LiteraryRevisionProposal = {
  id: string;
  findingId: string;
  manuscriptId: string;
  title: string;
  proposedChange: string;
  status: 'proposed' | 'accepted' | 'rejected';
  /** Never auto-applied in M1. */
  applied: false;
  evidence: string[];
  createdAt: string;
  updatedAt: string;
};

export type AdvancedScaffold = {
  id: string;
  domain: Exclude<AdvancedDomain, 'literary'>;
  title: string;
  status: string;
  summary: string;
  phaseReady: false;
  createdAt: string;
  updatedAt: string;
};

export type AdvancedOperationsStore = {
  schema: typeof ADVANCED_OPS_SCHEMA;
  schemaVersion: typeof ADVANCED_OPS_SCHEMA_VERSION;
  updatedAt: string;
  projects: LiteraryProject[];
  manuscripts: LiteraryManuscript[];
  canonRules: CanonRule[];
  findings: ContinuityFinding[];
  revisions: LiteraryRevisionProposal[];
  scaffolds: AdvancedScaffold[];
  audit: Array<{ at: string; actor: string; event: string; detail?: string }>;
};
