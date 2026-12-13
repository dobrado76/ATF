/** Competency Passports + Mission Readiness — projections over existing evidence. */

export const COMPETENCY_READINESS_SCHEMA = 'mcc.competency-readiness';
export const COMPETENCY_READINESS_SCHEMA_VERSION = 1;

export type CompetencyState =
  | 'not_evaluated'
  | 'declared_only'
  | 'evaluation_pending'
  | 'demonstrated'
  | 'demonstrated_with_limitations'
  | 'needs_reevaluation'
  | 'evaluation_failed'
  | 'evidence_expired'
  | 'capability_unavailable'
  | 'not_authorised';

export type CompetencyEvidenceKind =
  | 'deterministic_benchmark'
  | 'verified_execution'
  | 'benchmark_assessment'
  | 'human_reviewed'
  | 'operational_history'
  | 'declared';

export type CompetencyEvidenceRef = {
  kind: CompetencyEvidenceKind;
  ref: string;
  at?: string;
  note?: string;
  /** Prefer true only for verified/operational evidence — never for declared-only. */
  verified?: boolean;
};

export type CompetencyEntry = {
  competencyId: string;
  capabilityId: string;
  title: string;
  state: CompetencyState;
  declared: boolean;
  demonstrated: boolean;
  operationallyAvailable: boolean;
  authorised: boolean;
  evidence: CompetencyEvidenceRef[];
  limitations: string[];
  configFingerprint: string;
  lastAssessedAt?: string;
  uncertaintyNote?: string;
};

export type EmployeeCompetencyPassport = {
  employeeId: string;
  title: string;
  positionId?: string;
  positionTitle?: string;
  preferredModelId?: string;
  preferredProviderId?: string;
  skillIds: string[];
  configFingerprint: string;
  entries: CompetencyEntry[];
  summary: {
    demonstrated: number;
    declaredOnly: number;
    needsReevaluation: number;
    notAuthorised: number;
    unavailable: number;
  };
  generatedAt: string;
  note: string;
};

export type ReadinessClass =
  | 'ready'
  | 'ready_with_constraints'
  | 'conditionally_ready'
  | 'requires_preparation'
  | 'blocked'
  | 'insufficient_evidence';

export type GapKind =
  | 'fully_satisfied'
  | 'satisfied_with_limitations'
  | 'declared_but_unverified'
  | 'temporarily_unavailable'
  | 'missing_knowledge'
  | 'missing_tool'
  | 'missing_skill'
  | 'missing_model'
  | 'missing_resource'
  | 'missing_permission'
  | 'unknown';

export type ReadinessGap = {
  capabilityId: string;
  title: string;
  kind: GapKind;
  detail: string;
  governanceBlocker: boolean;
};

export type ExecutionStrategyOption = {
  id: string;
  title: string;
  summary: string;
  tradeoffs: string[];
  requiresPreparation: boolean;
};

export type EmployeeMatch = {
  employeeId: string;
  title: string;
  competencyStates: CompetencyState[];
  openAssignments: number;
  notes: string[];
};

export type MissionReadinessAssessment = {
  id: string;
  objective: string;
  classification: ReadinessClass;
  requirements: Array<{ capabilityId: string; role: string; note?: string }>;
  gaps: ReadinessGap[];
  employeeMatches: EmployeeMatch[];
  strategies: ExecutionStrategyOption[];
  resourceNotes: string[];
  governanceNotes: string[];
  assumptions: string[];
  recommendedPreparations: string[];
  evidenceNote: string;
  createdAt: string;
};

export type CompetencyAttestation = {
  id: string;
  employeeId: string;
  capabilityId: string;
  note: string;
  at: string;
  actor: string;
};

export type CompetencyReadinessStore = {
  schema: typeof COMPETENCY_READINESS_SCHEMA;
  schemaVersion: number;
  policyVersion: string;
  attestations: CompetencyAttestation[];
  assessments: MissionReadinessAssessment[];
  /** Synthetic fixture flags — never treated as live MCC operational proof. */
  syntheticFixtureNote?: string;
  updatedAt: string;
};
