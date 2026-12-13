import type { CapabilityRunSummary } from '../capability/types.js';
import type { CapabilityGap } from '../improvement.js';
import type { OrgContextSnapshot } from '../orgContext/types.js';
import type { PlanningProposal, PlanningReview } from '../planning/types.js';
import type { BaselineMetric, ImprovementCycle } from '../selfImprovement/types.js';

export type AutonomyLevel =
  | 'monitor_only'
  | 'draft_proposals'
  | 'research_prepare'
  | 'execute_approved'
  | 'escalate_high_risk';

export type AutonomyAction =
  | 'monitor'
  | 'draft_proposal'
  | 'research_prepare'
  | 'execute_approved'
  | 'high_risk_change';

export type AutonomyPolicyEntry = {
  employeeId: string;
  level: AutonomyLevel;
  updatedAt: string;
  updatedBy?: string;
};

export type AutonomyPolicyStore = {
  defaultLevel: AutonomyLevel;
  entries: AutonomyPolicyEntry[];
};

export type TestPresetId =
  | 'quick_ui_smoke'
  | 'complete_ui_regression'
  | 'assignment_routing'
  | 'skills_compatibility'
  | 'employee_capability'
  | 'department_capability'
  | 'full_health_check'
  | 'org_awareness'
  | 'advisor_jev'
  | 'e2e_delegation';

export type TestPreset = {
  id: TestPresetId;
  title: string;
  category: 'ui_e2e' | 'capability' | 'awareness' | 'decision';
  description: string;
  mode: 'deterministic' | 'simulated' | 'live';
  usesLiveModel: boolean;
  estimatedCostUsd: number;
  scope: 'employee' | 'unit' | 'workforce' | 'repo';
  commandHint?: string;
};

export type EmployeeReadinessRow = {
  employeeId: string;
  title: string;
  name?: string;
  status: string;
  autonomyLevel: AutonomyLevel;
  providerId?: string;
  modelId?: string;
  runtimeReady: boolean;
  assignedSkills: Array<{ skillId: string; version: string; compatibility: string }>;
  lastVerifiedCapability?: {
    runId: string;
    checkId: string;
    outcome: string;
    at: string;
  };
  openAssignments: number;
  blockers: string[];
  operational: boolean;
};

export type DashboardSummary = {
  generatedAt: string;
  operationalSummary: {
    operational: boolean;
    activeEmployees: number;
    passingEmployees: number;
    failingEmployees: number;
    openBlockers: number;
    awaitingApprovalCount: number;
  };
  testSuites: {
    presets: TestPreset[];
    runs: CapabilityRunSummary[];
    latestComparison?: {
      latestRunId: string;
      previousRunId: string;
      passedDelta: number;
      failedDelta: number;
      blockedDelta: number;
    };
  };
  readiness: EmployeeReadinessRow[];
  improvement: {
    planningProposals: PlanningProposal[];
    cycles: ImprovementCycle[];
    gaps: CapabilityGap[];
    currentBaselines: BaselineMetric[];
    latestAfterMetrics: BaselineMetric[];
    implementedCount: number;
    rejectedCount: number;
    regressionsDetected: number;
    capabilitiesGained: string[];
    outstandingWeaknesses: string[];
    recommendedNextIteration?: string;
  };
  awareness: {
    orgContext?: OrgContextSnapshot;
    lastReview?: PlanningReview;
    strategicObjectives: string[];
    stalledOrUnassigned: string[];
    knowledgeGaps: string[];
    conflicts: Array<{ leftId: string; rightId: string; detail: string }>;
  };
};
