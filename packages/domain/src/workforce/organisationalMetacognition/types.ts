/** Organisational metacognition — introspective operational modelling, not consciousness. */

export const METACOGNITION_SCHEMA = 'mcc.organisational-metacognition';
export const METACOGNITION_SCHEMA_VERSION = 1;

export type EvidenceCalibration = 'verified' | 'estimated' | 'inferred' | 'unknown' | 'not_evaluated';

export type MetacognitionFinding = {
  id: string;
  area: 'knowledge' | 'capability' | 'operations' | 'decisions' | 'infrastructure';
  title: string;
  detail: string;
  polarity: 'strength' | 'weakness' | 'unknown' | 'overconfidence';
  calibration: EvidenceCalibration;
  evidenceRefs: string[];
  sampleSize: number;
  evaluatedAt?: string;
  impact: 'low' | 'medium' | 'high' | 'critical';
};

export type MetacognitionProposalDraft = {
  id: string;
  title: string;
  rationale: string;
  target: 'product_evolution' | 'knowledge_acquisition' | 'skill' | 'model_evaluation' | 'workflow' | 'operational';
  findingIds: string[];
  /** Seed fields suitable for Product Evolution when target is product_evolution. */
  productSeed?: {
    title: string;
    unmetOrAnticipatedNeed: string;
    evidence: Array<{ kind: string; ref: string; note?: string; at: string }>;
    expectedBenefits: string[];
    acceptanceCriteria: string[];
  };
};

export type MetacognitionAssessment = {
  schema: typeof METACOGNITION_SCHEMA;
  schemaVersion: typeof METACOGNITION_SCHEMA_VERSION;
  id: string;
  organizationId: string;
  generatedAt: string;
  findings: MetacognitionFinding[];
  strengths: MetacognitionFinding[];
  weaknesses: MetacognitionFinding[];
  unknowns: MetacognitionFinding[];
  overconfidence: MetacognitionFinding[];
  evidenceCoverage: {
    workSpecs: number;
    capabilityRuns: number;
    learningObservations: number;
    assumptionsOpen: number;
    integrityFindings: number;
    knowledgeGaps: number;
    note: string;
  };
  reliabilityTrends: string[];
  highestImpactLimitations: MetacognitionFinding[];
  proposals: MetacognitionProposalDraft[];
  advisorChallengeNotes: string[];
  /** Explicit: never collapse into one intelligence score. */
  opaqueScoreForbidden: true;
};

export type MetacognitionStore = {
  schema: typeof METACOGNITION_SCHEMA;
  schemaVersion: typeof METACOGNITION_SCHEMA_VERSION;
  assessments: MetacognitionAssessment[];
  updatedAt: string;
};

/** Pure assessment inputs — assembled by desktop from authoritative stores. */
export type MetacognitionInput = {
  organizationId: string;
  now: string;
  assessmentId: string;
  workSpecs: Array<{
    id: string;
    title: string;
    state: string;
    outcome?: string;
    updatedAt?: string;
    employeeId?: string;
  }>;
  capabilityRuns: Array<{
    id: string;
    startedAt: string;
    results: Array<{ employeeId: string; outcome: string; checkId?: string }>;
  }>;
  employees: Array<{ id: string; title: string; status: string }>;
  assumptions: Array<{ id: string; statement: string; status: string; impact?: string }>;
  integrityFindings: Array<{ id?: string; severity?: string; title?: string; message?: string }>;
  knowledgeGaps: Array<{ id: string; title?: string; status?: string }>;
  learningObservations: number;
  learningLessons: Array<{ id: string; statement: string; status: string; sampleSize: number; uncertainty?: string }>;
  attentionCritical: number;
  attentionOpen: number;
  modelOutcomes: Array<{ modelId?: string; success?: boolean; note?: string }>;
  singlePointFailures?: string[];
  knownSoftwareLimitations?: string[];
};
