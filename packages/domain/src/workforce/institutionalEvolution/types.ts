/** Institutional Evolution & Succession — org identity independent of models/runtimes. */

export const INSTITUTIONAL_EVOLUTION_SCHEMA = 'mcc.institutional-evolution';
export const INSTITUTIONAL_EVOLUTION_SCHEMA_VERSION = 1;

/** Clear separation: position ≠ employee ≠ model/runtime ≠ capabilities ≠ responsibilities ≠ history. */
export type IdentityLayer =
  | 'organisational_position'
  | 'employee_identity'
  | 'model_runtime'
  | 'assigned_capabilities'
  | 'current_responsibilities'
  | 'historical_work';

export type SuccessionCandidateRole = 'primary' | 'backup' | 'alternate';

export type SuccessionCandidate = {
  employeeId: string;
  role: SuccessionCandidateRole;
  notes?: string;
};

export type SuccessionPlan = {
  id: string;
  positionId: string;
  title: string;
  primaryEmployeeId?: string;
  backups: SuccessionCandidate[];
  requiredCapabilities: string[];
  criticalAssignmentIds: string[];
  criticalWorkSpecIds: string[];
  handoffRequirements: string[];
  replacementCriteria: string[];
  status: 'active' | 'draft' | 'retired';
  createdAt: string;
  updatedAt: string;
};

export type HandoffRef = {
  kind: 'assignment' | 'decision' | 'blocker' | 'context_seed' | 'operational_memory' | 'deliverable' | 'skill' | 'tool' | 'permission' | 'approval' | 'work_spec' | 'work_step';
  ref: string;
  title?: string;
  note?: string;
};

export type HandoffPackage = {
  id: string;
  positionId: string;
  fromEmployeeId: string;
  toEmployeeId: string;
  successionPlanId?: string;
  /** Structured refs — never a conversation transcript dump. */
  refs: HandoffRef[];
  summary: string;
  status: 'draft' | 'ready' | 'in_progress' | 'completed' | 'interrupted' | 'cancelled';
  readiness?: SuccessorReadiness;
  workSpecId?: string;
  workStepId?: string;
  interruptedAt?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
  history: Array<{ at: string; event: string; note?: string }>;
};

export type ReadinessCheck = {
  id: string;
  label: string;
  passed: boolean;
  evidence?: string;
};

export type SuccessorReadiness = {
  ready: boolean;
  checks: ReadinessCheck[];
  capabilityTestIds: string[];
  verifiedAt: string;
  note: string;
};

export type EvolutionChangeKind =
  | 'create_position'
  | 'retire_position'
  | 'reassign_reporting'
  | 'redistribute_responsibilities'
  | 'merge_functions'
  | 'introduce_specialist'
  | 'replace_unreliable_config'
  | 'model_replacement'
  | 'employee_retirement'
  | 'activate_backup';

export type EvolutionProposal = {
  id: string;
  title: string;
  kind: EvolutionChangeKind;
  rationale: string;
  evidence: string[];
  capabilityImpact: string[];
  protectAssignmentIds: string[];
  /** Maps into existing WorkforceChangeProposal operations when approved. */
  workforceOps: Array<Record<string, unknown>>;
  status: 'proposed' | 'approved' | 'rejected' | 'applied' | 'failed';
  linkedWorkforceProposalId?: string;
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
};

/** Append-only continuity — never rewrite historical responsibility. */
export type ContinuityEvent = {
  id: string;
  at: string;
  kind:
    | 'model_changed'
    | 'employee_retired'
    | 'position_retired'
    | 'position_created'
    | 'reporting_changed'
    | 'handoff_started'
    | 'handoff_completed'
    | 'handoff_interrupted'
    | 'backup_activated'
    | 'structure_applied'
    | 'proposal_rejected';
  positionId?: string;
  employeeId?: string;
  relatedEmployeeId?: string;
  workSpecId?: string;
  note: string;
  /** Provenance refs preserved as-is. */
  sourceRefs: string[];
};

export type InstitutionalEvolutionStore = {
  schema: typeof INSTITUTIONAL_EVOLUTION_SCHEMA;
  schemaVersion: number;
  successionPlans: SuccessionPlan[];
  handoffs: HandoffPackage[];
  evolutionProposals: EvolutionProposal[];
  continuity: ContinuityEvent[];
  updatedAt: string;
};
