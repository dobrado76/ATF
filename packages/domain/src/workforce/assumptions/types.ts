/** Assumptions & Uncertainty Registry — revisable epistemic claims, not fabricated certainty. */

export const ASSUMPTION_SCHEMA = 'mcc.assumption-registry';
export const ASSUMPTION_SCHEMA_VERSION = 1;

export type AssumptionStatus =
  | 'unverified'
  | 'plausible'
  | 'under_investigation'
  | 'supported'
  | 'contradicted'
  | 'superseded'
  | 'resolved';

export type AssumptionDomain =
  | 'organisation'
  | 'technical'
  | 'research'
  | 'product'
  | 'market'
  | 'operations'
  | 'decision'
  | 'other';

export type AssumptionOrigin = 'source' | 'inferred' | 'imported' | 'manual';

export type AssumptionImpact = 'low' | 'medium' | 'high' | 'critical';

/** Qualitative confidence with provenance — never treat as a calibrated probability. */
export type AssumptionConfidence = {
  level: 'unknown' | 'low' | 'medium' | 'high';
  provenance: 'author' | 'evidence' | 'integrity' | 'jev' | 'model' | 'unknown';
  note?: string;
};

export type AssumptionEvidence = {
  kind: string;
  ref: string;
  note?: string;
  at: string;
  /** supporting | contradicting */
  polarity: 'supporting' | 'contradicting';
};

export type AssumptionSubjectRef = {
  kind: 'objective' | 'project' | 'task' | 'decision' | 'work_spec' | 'seed' | 'gap' | 'other';
  id: string;
  title?: string;
};

export type AssumptionReviewTrigger =
  | 'on_evidence_change'
  | 'on_decision_review'
  | 'on_work_start'
  | 'on_schedule'
  | 'manual';

export type AssumptionRecord = {
  schema: typeof ASSUMPTION_SCHEMA;
  schemaVersion: typeof ASSUMPTION_SCHEMA_VERSION;
  id: string;
  /** Dedup key from normalised statement (+ primary subject when present). */
  fingerprint: string;
  statement: string;
  domain: AssumptionDomain;
  status: AssumptionStatus;
  origin: AssumptionOrigin;
  confidence: AssumptionConfidence;
  impactIfIncorrect: AssumptionImpact;
  validationMethod: string;
  reviewTriggers: AssumptionReviewTrigger[];
  proposingEmployeeId?: string;
  subjects: AssumptionSubjectRef[];
  dependents: AssumptionSubjectRef[];
  evidence: AssumptionEvidence[];
  /** Assumption this one replaces. */
  supersedesId?: string;
  supersededById?: string;
  history: Array<{ at: string; actor: string; event: string; note?: string }>;
  createdAt: string;
  updatedAt: string;
  reviewedAt?: string;
  resolvedAt?: string;
  resolutionNote?: string;
};

export type AssumptionStore = {
  schema: typeof ASSUMPTION_SCHEMA;
  schemaVersion: typeof ASSUMPTION_SCHEMA_VERSION;
  updatedAt: string;
  assumptions: AssumptionRecord[];
};

export type AssumptionCandidate = {
  statement: string;
  domain?: AssumptionDomain;
  origin: AssumptionOrigin;
  impactIfIncorrect?: AssumptionImpact;
  confidence?: AssumptionConfidence;
  validationMethod?: string;
  reviewTriggers?: AssumptionReviewTrigger[];
  subjects?: AssumptionSubjectRef[];
  dependents?: AssumptionSubjectRef[];
  evidence?: AssumptionEvidence[];
  proposingEmployeeId?: string;
};

export type AssumptionImpactReport = {
  assumptionId: string;
  statement: string;
  status: AssumptionStatus;
  direct: AssumptionSubjectRef[];
  transitive: AssumptionSubjectRef[];
  attentionSuggested: boolean;
  recommendedActions: string[];
  explanation: string[];
};

export type AssumptionAdvisorBrief = {
  criticalUnknowns: AssumptionRecord[];
  contradicted: AssumptionRecord[];
  underInvestigation: AssumptionRecord[];
  evidenceGathering: string[];
  consequenceNotes: string[];
  /** True when a bounded JEV judgment may help — never copies JEV confidence into factual probability. */
  jevEligible: boolean;
  summary: string;
};
