/** User Intent & Preference Intelligence — evidence-based, not unstructured chat memory. */

export const PREFERENCE_SCHEMA = 'mcc.preference-intelligence';
export const PREFERENCE_SCHEMA_VERSION = 1;

export type PreferenceClassification = 'explicit' | 'inferred';

export type PreferenceCategory =
  | 'technical'
  | 'user_experience'
  | 'cost'
  | 'risk'
  | 'privacy'
  | 'automation'
  | 'strategy'
  | 'communication'
  | 'architecture'
  | 'workflow'
  | 'negative'
  | 'other';

export type PreferenceStatus =
  | 'proposed'
  | 'active'
  | 'confirmed'
  | 'overridden'
  | 'disabled'
  | 'rejected'
  | 'expired'
  | 'superseded';

export type PreferenceStrength = 'weak' | 'moderate' | 'strong' | 'binding';

/** Qualitative confidence for inferred prefs — not a calibrated probability. */
export type PreferenceConfidence = {
  level: 'unknown' | 'low' | 'medium' | 'high';
  provenance: 'author' | 'decision' | 'rejection' | 'pattern' | 'model' | 'unknown';
  note?: string;
};

export type PreferenceScope = {
  /** organisation | project | work_kind | employee | global */
  kind: 'organisation' | 'project' | 'work_kind' | 'employee' | 'global' | 'decision_class';
  id?: string;
  label?: string;
};

export type PreferenceEvidence = {
  kind: string;
  ref: string;
  note?: string;
  at: string;
};

export type PreferenceSourceKind =
  | 'manual'
  | 'explicit_instruction'
  | 'decision'
  | 'planning_rejection'
  | 'product_rejection'
  | 'operational_memory'
  | 'org_brief'
  | 'attention'
  | 'workflow_pattern'
  | 'correction';

export type PreferenceRecord = {
  schema: typeof PREFERENCE_SCHEMA;
  schemaVersion: typeof PREFERENCE_SCHEMA_VERSION;
  id: string;
  fingerprint: string;
  statement: string;
  category: PreferenceCategory;
  classification: PreferenceClassification;
  status: PreferenceStatus;
  strength: PreferenceStrength;
  scope: PreferenceScope;
  sourceKind: PreferenceSourceKind;
  evidence: PreferenceEvidence[];
  confidence?: PreferenceConfidence;
  exceptions: string[];
  /** Share with employees whose work overlaps this scope; never dump globally. */
  shareWithEmployees: boolean;
  lastConfirmedAt?: string;
  expiresAt?: string;
  userOverride?: string;
  supersededById?: string;
  supersedesId?: string;
  history: Array<{ at: string; actor: string; event: string; note?: string }>;
  createdAt: string;
  updatedAt: string;
};

export type LatentNeedKind = 'observed' | 'inferred' | 'speculative';

export type LatentNeed = {
  id: string;
  fingerprint: string;
  statement: string;
  kind: LatentNeedKind;
  evidence: PreferenceEvidence[];
  relatedPreferenceIds: string[];
  status: 'proposed' | 'accepted' | 'rejected' | 'deferred';
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
};

export type PreferenceStore = {
  schema: typeof PREFERENCE_SCHEMA;
  schemaVersion: typeof PREFERENCE_SCHEMA_VERSION;
  updatedAt: string;
  preferences: PreferenceRecord[];
  latentNeeds: LatentNeed[];
};

export type PreferenceCandidate = {
  statement: string;
  category?: PreferenceCategory;
  classification: PreferenceClassification;
  strength?: PreferenceStrength;
  scope?: PreferenceScope;
  sourceKind: PreferenceSourceKind;
  evidence?: PreferenceEvidence[];
  confidence?: PreferenceConfidence;
  exceptions?: string[];
  shareWithEmployees?: boolean;
  expiresAt?: string;
};

export type PreferenceBrief = {
  confirmed: PreferenceRecord[];
  activeExplicit: PreferenceRecord[];
  inferredCandidates: PreferenceRecord[];
  negatives: PreferenceRecord[];
  latentNeeds: LatentNeed[];
  summary: string;
  /** True when inferred items are hypotheses, not instructions. */
  inferredAreHypotheses: true;
};

export type PreferenceAudience = 'owner' | 'advisor' | 'employee';
