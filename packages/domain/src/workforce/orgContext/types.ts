/** Provenance-backed organisational knowledge — not a parallel database. */

export type ClaimKind = 'fact' | 'assumption' | 'hypothesis' | 'proposal' | 'outdated';

export type OrgClaim = {
  id: string;
  kind: ClaimKind;
  text: string;
  /** Entity id, file path, or stable section key. */
  sourceRef: string;
  sourceLabel: string;
  at?: string;
  /** When set, another claim id that conflicts with this one. */
  conflictsWith?: string[];
};

export type OrgContextSection = {
  id: string;
  title: string;
  claims: OrgClaim[];
};

export type GoalNode = {
  layer: 'mission' | 'strategic_objective' | 'initiative' | 'project' | 'milestone' | 'task' | 'deliverable';
  id: string;
  title: string;
  parentId?: string;
  sourceRef: string;
  status?: string;
};

export type OrgContextSnapshot = {
  generatedAt: string;
  libraryName?: string;
  employeeId: string;
  focusTaskId?: string;
  focusProjectId?: string;
  sections: OrgContextSection[];
  goalGraph: GoalNode[];
  conflicts: Array<{ leftId: string; rightId: string; detail: string }>;
  /** Compact text for prompts (bounded separately). */
  summaryText: string;
  revisionKey: string;
};

export type LibraryWorkRecord = {
  id: string;
  entityType: string;
  title: string;
  status?: string;
  projectId?: string;
  parentTaskId?: string;
  objective?: string;
  priority?: string;
  health?: string;
  nextAction?: string;
  dueAt?: string;
  endsAt?: string;
  path?: string;
  updatedAt?: string;
};

export type OrgDecisionRef = {
  id: string;
  title: string;
  status?: string;
  summary: string;
  projectId?: string;
  at?: string;
  sourceRef: string;
};
