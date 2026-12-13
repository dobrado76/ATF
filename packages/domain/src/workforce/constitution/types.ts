/** Institutional Constitution — enduring governance; not a system prompt and not self-amendable by the workforce. */

export const CONSTITUTION_SCHEMA = 'mcc.institutional-constitution';
export const CONSTITUTION_SCHEMA_VERSION = 1;

export type ClauseKind = 'advisory' | 'enforceable';

export type ClauseSection =
  | 'mission'
  | 'principles'
  | 'strategic_priorities'
  | 'constraints'
  | 'human_authority'
  | 'delegated_authority'
  | 'ethical_boundaries'
  | 'spending'
  | 'privacy_security'
  | 'software_governance'
  | 'amendment_procedure'
  | 'other';

export type EnforcementHook =
  | 'work_engine'
  | 'dispatch'
  | 'authorize'
  | 'learning'
  | 'product_evolution'
  | 'none';

/** Machine-checkable rule attached to an enforceable clause. */
export type PolicyRule =
  | { kind: 'deny_action'; action: string; reason: string }
  | { kind: 'require_human_approval'; action: string; reason: string }
  | { kind: 'max_spend_usd'; amount: number; reason: string }
  | { kind: 'forbid_self_privilege_expansion'; reason: string }
  | { kind: 'forbid_self_amend_constitution'; reason: string }
  | { kind: 'forbid_third_party_authority_grant'; reason: string };

export type ConstitutionClause = {
  id: string;
  section: ClauseSection;
  title: string;
  body: string;
  kind: ClauseKind;
  /** Only for enforceable clauses — executable checks, not LLM-only. */
  rules: PolicyRule[];
  enforcementHook: EnforcementHook;
  status: 'active' | 'proposed' | 'retired' | 'superseded';
  createdAt: string;
  updatedAt: string;
  supersedesId?: string;
};

export type AmendmentStatus = 'proposed' | 'approved' | 'rejected' | 'withdrawn';

export type ConstitutionAmendment = {
  id: string;
  title: string;
  rationale: string;
  impactAnalysis: string;
  advisorNote?: string;
  proposedBy: string;
  status: AmendmentStatus;
  /** Clause payloads to apply on approval (create/update/retire). */
  changes: Array<{
    op: 'upsert' | 'retire';
    clause: Omit<ConstitutionClause, 'createdAt' | 'updatedAt' | 'status'> & { status?: ConstitutionClause['status'] };
  }>;
  expandsAuthority: boolean;
  createdAt: string;
  decidedAt?: string;
  decidedBy?: string;
  decisionNote?: string;
};

export type ConstitutionDocument = {
  schema: typeof CONSTITUTION_SCHEMA;
  schemaVersion: typeof CONSTITUTION_SCHEMA_VERSION;
  id: string;
  organizationId: string;
  title: string;
  version: number;
  missionSummary: string;
  clauses: ConstitutionClause[];
  amendments: ConstitutionAmendment[];
  createdAt: string;
  updatedAt: string;
  /** Only humans listed here (or library-owner) may approve amendments / expand authority. */
  approverPrincipalIds: string[];
};

export type ConstitutionStore = {
  schema: typeof CONSTITUTION_SCHEMA;
  schemaVersion: typeof CONSTITUTION_SCHEMA_VERSION;
  /** One active constitution per organisation id. */
  documents: ConstitutionDocument[];
  updatedAt: string;
};

/** Ordered authority hierarchy — lower ranks cannot override higher restrictions. */
export const AUTHORITY_HIERARCHY = [
  'platform_security',
  'institutional_constitution',
  'organisational_policies',
  'explicit_task_approvals',
  'position_assignment_instructions',
  'skills_and_retrieved_documents',
] as const;

export type AuthorityLayer = (typeof AUTHORITY_HIERARCHY)[number];
