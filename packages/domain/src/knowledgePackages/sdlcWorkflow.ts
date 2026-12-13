/**
 * E1–E17 / N6 — Executable Software Development Lifecycle helpers bound to ATF's Work Engine.
 * Does NOT create a second workflow or ticket engine — prepares structured artifacts
 * (interrogation report, specification, quality gate, dependency-checked tickets,
 * review findings classification, and Work Engine submission payloads).
 */

import { planStandardsCompliance, type CompliancePlan } from './compliance.js';
import { checkDecisionsAndLessons, type DecisionIntelligenceResult } from './decisionIntelligence.js';
import { recommendEngineeringPatterns, type PatternRecommendationResult } from './patternSelector.js';
import { retrieveKnowledgeForTask } from './retrieval.js';

export type SdlcRiskTier = 'trivial' | 'moderate' | 'major' | 'critical';

export type SdlcStage =
  | 'idea'
  | 'interrogation'
  | 'specification'
  | 'ticket_decomposition'
  | 'implementation'
  | 'testing'
  | 'independent_review'
  | 'approval_merge'
  | 'release'
  | 'learning';

export const SDLC_STAGES: readonly SdlcStage[] = [
  'idea',
  'interrogation',
  'specification',
  'ticket_decomposition',
  'implementation',
  'testing',
  'independent_review',
  'approval_merge',
  'release',
  'learning',
] as const;

export type InterrogationReport = {
  id: string;
  idea: string;
  kind: 'idea' | 'bug' | 'change_request';
  riskTier: SdlcRiskTier;
  riskRationale: string;
  answersFromContext: Array<{ question: string; assessment: string }>;
  openHumanDecisions: string[];
  applicableStandards: string[];
  adrConflicts: DecisionIntelligenceResult['conflicts'];
  relevantLessons: Array<{ id: string; title: string; summary: string }>;
  patternGuidance: {
    preferSimple: boolean;
    summary: string;
    candidates: string[];
  };
  requiresFullSpecification: boolean;
  requiresIndependentReview: boolean;
  citations: string[];
};

export type EngineeringSpecification = {
  id: string;
  title: string;
  riskTier: SdlcRiskTier;
  status: 'draft' | 'under_review' | 'approved' | 'rejected';
  problemStatement: string;
  objectives: string[];
  currentStateSummary: string;
  proposedArchitecture: string;
  functionalRequirements: string[];
  nonFunctionalRequirements: string[];
  securityAndDataNotes: string;
  errorHandlingNotes: string;
  testingStrategy: string[];
  acceptanceCriteria: string[];
  exclusions: string[];
  risks: string[];
  openDecisions: string[];
  applicableStandardIds: string[];
  candidatePatternIds: string[];
  referencedDecisionIds: string[];
  referencedLessonIds: string[];
};

export type SpecificationQualityGateResult = {
  passed: boolean;
  score: number;
  blockingIssues: string[];
  warnings: string[];
  readyForTicketDecomposition: boolean;
};

export type SdlcTicket = {
  id: string;
  parentSpecId: string;
  title: string;
  objective: string;
  kind: 'infrastructure' | 'implementation' | 'integration' | 'verification' | 'documentation';
  affectedComponents: string[];
  dependsOn: string[];
  acceptanceCriteria: string[];
  testsRequired: string[];
  applicableStandards: string[];
  relevantPatterns: string[];
  complexity: 'small' | 'medium' | 'large';
  riskLevel: SdlcRiskTier;
  assignedRole: 'engineer' | 'qa_verifier' | 'independent_reviewer' | 'tech_writer';
  requiresIndependentReview: boolean;
};

export type TicketDependencyGraph = {
  tickets: SdlcTicket[];
  hasCycle: boolean;
  cyclePath: string[];
  executionLayers: string[][];
  parallelizableCount: number;
};

export type ReviewFindingSeverity = 'blocking' | 'major' | 'minor' | 'advisory';

export type SdlcReviewFinding = {
  id: string;
  severity: ReviewFindingSeverity;
  standardId?: string;
  file?: string;
  issue: string;
  evidence: string;
  recommendedCorrection: string;
  confidence: 'high' | 'medium' | 'low';
  approvedExceptionId?: string;
};

export type ReviewGateEvaluation = {
  approved: boolean;
  blockingCount: number;
  majorCount: number;
  minorCount: number;
  advisoryCount: number;
  returnToStage?: SdlcStage;
  summary: string;
};

/** E3 — Classify risk & complexity so trivial fixes are never buried in heavy process. */
export function classifySdlcRiskTier(text: string): { tier: SdlcRiskTier; rationale: string } {
  if (/\b(auth|authentication|authorisation|permission|rbac|secret|token|payment|billing|financial|destructive migration|encryption|release pipeline|privacy)\b/i.test(text)) {
    return { tier: 'critical', rationale: 'Touches security, authentication, secrets, financial, destructive migration, or release boundaries.' };
  }
  if (/\b(new subsystem|architecture|schema migration|persistence|multi-business|distributed|workflow engine|new package|protocol)\b/i.test(text)) {
    return { tier: 'major', rationale: 'Introduces a new subsystem, architectural boundary, or persisted schema change.' };
  }
  if (/\b(typo|one-line|rename label|css spacing|copy tweak|comment fix|minor label)\b/i.test(text)) {
    return { tier: 'trivial', rationale: 'Bounded, low-risk adjustment following existing patterns with clear regression check.' };
  }
  return { tier: 'moderate', rationale: 'Behaviour change spanning multiple components or integration points.' };
}

/** E2 + E3 — Interrogate a rough idea or bug report using installed knowledge first. */
export function interrogateSdlcIdea(input: {
  idea: string;
  kind?: 'idea' | 'bug' | 'change_request';
  libraryRoot?: string;
  languages?: string[];
  repositoryId?: string;
}): InterrogationReport {
  const kind = input.kind ?? 'idea';
  const { tier, rationale } = classifySdlcRiskTier(input.idea);
  const compliance: CompliancePlan = planStandardsCompliance({
    languages: input.languages ?? ['typescript'],
    repositoryId: input.repositoryId,
  });
  const decisions = checkDecisionsAndLessons({
    proposalText: input.idea,
    libraryRoot: input.libraryRoot,
  });
  const patterns: PatternRecommendationResult = recommendEngineeringPatterns({
    problem: input.idea,
    language: input.languages?.[0] ?? 'typescript',
    complexityTolerance: tier === 'trivial' ? 'low' : 'medium',
    reliability: tier === 'critical' ? 'critical' : tier === 'major' ? 'high' : 'standard',
  });
  const brief = input.libraryRoot
    ? retrieveKnowledgeForTask({
        libraryRoot: input.libraryRoot,
        taskQuery: input.idea,
        language: input.languages?.[0],
      })
    : null;

  const answersFromContext: Array<{ question: string; assessment: string }> = [
    { question: 'What problem is being solved?', assessment: input.idea.trim() },
    {
      question: 'Does the proposal justify its complexity?',
      assessment: patterns.simplestAdequateSolution.recommended
        ? patterns.simplestAdequateSolution.summary
        : `Risk tier is ${tier}. Candidate pattern(s): ${patterns.candidates.map((c) => c.title).join(', ')}.`,
    },
    {
      question: 'What are the security and compatibility implications?',
      assessment: `Non-waivable security standards (${compliance.nonWaivable.length}): ${compliance.nonWaivable.slice(0, 4).join(', ') || 'baseline security checks'}.`,
    },
    {
      question: 'Do any existing ADRs or lessons constrain this work?',
      assessment: decisions.conflicts.length
        ? `CONFLICT: ${decisions.conflicts.map((c) => `${c.decisionId} (${c.matchedProhibition})`).join('; ')}`
        : `${decisions.relevantDecisions.length} relevant ADR(s), ${decisions.relevantLessons.length} relevant lesson(s).`,
    },
  ];

  const openHumanDecisions: string[] = [];
  if (decisions.conflicts.length) {
    for (const conflict of decisions.conflicts) {
      openHumanDecisions.push(`ADR conflict with ${conflict.decisionId}: confirm whether to align with existing ADR or draft a superseding ADR.`);
    }
  }
  if (tier === 'critical') {
    openHumanDecisions.push('Critical-risk change: confirm explicit security/rollback approval before implementation.');
  }

  const citations = [
    ...(brief?.citations ?? []),
    ...compliance.applied.slice(0, 6).map((s) => s.standardId),
    ...patterns.candidates.slice(0, 3).map((p) => p.patternId),
    ...decisions.relevantDecisions.slice(0, 3).map((d) => d.id),
    ...decisions.relevantLessons.slice(0, 3).map((l) => l.id),
  ];

  return {
    id: `INT-${Math.abs(hashText(input.idea)).toString(36).toUpperCase().slice(0, 6)}`,
    idea: input.idea.trim(),
    kind,
    riskTier: tier,
    riskRationale: rationale,
    answersFromContext,
    openHumanDecisions,
    applicableStandards: compliance.applied.map((s) => s.standardId),
    adrConflicts: decisions.conflicts,
    relevantLessons: decisions.relevantLessons.map((l) => ({ id: l.id, title: l.title, summary: l.summary })),
    patternGuidance: {
      preferSimple: patterns.simplestAdequateSolution.recommended,
      summary: patterns.simplestAdequateSolution.summary,
      candidates: patterns.candidates.map((c) => c.patternId),
    },
    requiresFullSpecification: tier !== 'trivial',
    requiresIndependentReview: tier !== 'trivial',
    citations: [...new Set(citations)],
  };
}

/** E4 — Draft an engineering specification grounded in the interrogation report. */
export function draftEngineeringSpecification(input: {
  title: string;
  interrogation: InterrogationReport;
  currentStateSummary?: string;
  proposedArchitecture?: string;
  functionalRequirements?: string[];
  acceptanceCriteria?: string[];
  exclusions?: string[];
}): EngineeringSpecification {
  const { interrogation } = input;
  const specId = `SPEC-${Math.abs(hashText(`${input.title}:${interrogation.id}`)).toString(36).toUpperCase().slice(0, 6)}`;
  return {
    id: specId,
    title: input.title.trim(),
    riskTier: interrogation.riskTier,
    status: 'draft',
    problemStatement: interrogation.idea,
    objectives: [
      `Deliver "${input.title.trim()}" within existing ATF boundaries without duplicating core subsystems.`,
      'Verify behaviour with real executed tests and maintain library isolation.',
    ],
    currentStateSummary:
      input.currentStateSummary?.trim() ||
      'Verified against current repository services, domain packages, and conformance tests before coding.',
    proposedArchitecture:
      input.proposedArchitecture?.trim() ||
      (interrogation.patternGuidance.preferSimple
        ? 'Keep implementation minimal inside the owning domain/service module; no speculative abstractions.'
        : `Extend existing owning module using ${interrogation.patternGuidance.candidates.slice(0, 2).join(', ') || 'existing ports and contracts'}.`),
    functionalRequirements:
      input.functionalRequirements?.length
        ? input.functionalRequirements
        : [`Implement requested behaviour: ${interrogation.idea}`],
    nonFunctionalRequirements: [
      'Deterministic tests with no paid AI calls or external publishing in CI.',
      'Atomic canonical persistence and strict library isolation.',
    ],
    securityAndDataNotes:
      'Enforce least-privilege boundaries, validate untrusted input, and route any external/consequential action through HITL.',
    errorHandlingNotes:
      'Surface explicit structured errors with diagnostic context and user-safe messages; never swallow exceptions.',
    testingStrategy: [
      'Unit and integration tests executing against real domain logic and temporary library fixtures.',
      'Regression and architecture-conformance checks.',
    ],
    acceptanceCriteria:
      input.acceptanceCriteria?.length
        ? input.acceptanceCriteria
        : [
            'All functional requirements pass real automated tests.',
            'Applicable standards compliance check has zero unresolved blocking violations.',
            ...(interrogation.requiresIndependentReview ? ['Independent review produces zero blocking findings.'] : []),
          ],
    exclusions: input.exclusions?.length ? input.exclusions : ['Unrelated legacy refactoring outside task scope.'],
    risks: [
      ...interrogation.adrConflicts.map((c) => `ADR conflict: ${c.decisionId}`),
      ...interrogation.relevantLessons.slice(0, 2).map((l) => `Historical lesson (${l.id}): ${l.title}`),
    ],
    openDecisions: [...interrogation.openHumanDecisions],
    applicableStandardIds: interrogation.applicableStandards.slice(0, 12),
    candidatePatternIds: interrogation.patternGuidance.candidates,
    referencedDecisionIds: interrogation.adrConflicts.map((c) => c.decisionId),
    referencedLessonIds: interrogation.relevantLessons.map((l) => l.id),
  };
}

/** E5 — Specification Quality Gate before ticket decomposition. */
export function evaluateSpecificationQuality(spec: EngineeringSpecification): SpecificationQualityGateResult {
  const blockingIssues: string[] = [];
  const warnings: string[] = [];

  if (!spec.problemStatement.trim()) blockingIssues.push('Missing problem statement.');
  if (!spec.currentStateSummary.trim()) blockingIssues.push('Missing verified current-state analysis.');
  if (spec.functionalRequirements.length === 0) blockingIssues.push('Missing functional requirements.');
  if (spec.acceptanceCriteria.length === 0) blockingIssues.push('Missing testable acceptance criteria.');
  if (spec.testingStrategy.length === 0) blockingIssues.push('Missing testing strategy.');
  if (!spec.errorHandlingNotes.trim()) blockingIssues.push('Missing failure/error handling specification.');
  if ((spec.riskTier === 'major' || spec.riskTier === 'critical') && !spec.securityAndDataNotes.trim()) {
    blockingIssues.push('Major/critical specification requires explicit security and data notes.');
  }
  if (spec.openDecisions.length > 0) {
    blockingIssues.push(`Unresolved human decision(s): ${spec.openDecisions.join(' | ')}`);
  }
  if (spec.exclusions.length === 0) {
    warnings.push('No explicit exclusions listed; consider defining scope boundaries to avoid scope creep.');
  }
  if (spec.status !== 'approved') {
    warnings.push(`Specification status is "${spec.status}" — approval is required before executing tickets.`);
  }

  const score = Math.max(0, 100 - blockingIssues.length * 20 - warnings.length * 5);
  const passed = blockingIssues.length === 0;
  return {
    passed,
    score,
    blockingIssues,
    warnings,
    readyForTicketDecomposition: passed && spec.status === 'approved',
  };
}

/** E7 — Build dependency graph, detect cycles, and compute parallel execution layers. */
export function buildTicketDependencyGraph(tickets: SdlcTicket[]): TicketDependencyGraph {
  const byId = new Map(tickets.map((t) => [t.id, t]));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  let cyclePath: string[] = [];

  const dfs = (id: string, stack: string[]): boolean => {
    if (visiting.has(id)) {
      const idx = stack.indexOf(id);
      cyclePath = [...stack.slice(idx), id];
      return true;
    }
    if (visited.has(id)) return false;
    visiting.add(id);
    const ticket = byId.get(id);
    for (const dep of ticket?.dependsOn ?? []) {
      if (byId.has(dep) && dfs(dep, [...stack, id])) return true;
    }
    visiting.delete(id);
    visited.add(id);
    return false;
  };

  let hasCycle = false;
  for (const t of tickets) {
    if (dfs(t.id, [])) {
      hasCycle = true;
      break;
    }
  }

  const executionLayers: string[][] = [];
  if (!hasCycle) {
    const placed = new Set<string>();
    const remaining = new Set(tickets.map((t) => t.id));
    while (remaining.size > 0) {
      const layer: string[] = [];
      for (const id of remaining) {
        const deps = (byId.get(id)?.dependsOn ?? []).filter((d) => byId.has(d));
        if (deps.every((d) => placed.has(d))) layer.push(id);
      }
      if (layer.length === 0) break;
      executionLayers.push(layer);
      for (const id of layer) {
        placed.add(id);
        remaining.delete(id);
      }
    }
  }

  const parallelizableCount = executionLayers.filter((l) => l.length > 1).reduce((acc, l) => acc + l.length, 0);
  return { tickets, hasCycle, cyclePath, executionLayers, parallelizableCount };
}

/** E6 + E7 — Decompose an approved specification into dependency-linked tickets. */
export function decomposeSpecificationToTickets(spec: EngineeringSpecification): TicketDependencyGraph {
  const prefix = spec.id.replace(/^SPEC-/, 'TKT-');
  const reviewRequired = spec.riskTier !== 'trivial';
  const standards = spec.applicableStandardIds.slice(0, 6);
  const patterns = spec.candidatePatternIds.slice(0, 3);

  const tickets: SdlcTicket[] = [
    {
      id: `${prefix}-1`,
      parentSpecId: spec.id,
      title: `Domain contract & core logic: ${spec.title}`,
      objective: spec.functionalRequirements[0] ?? spec.problemStatement,
      kind: 'implementation',
      affectedComponents: ['packages/domain'],
      dependsOn: [],
      acceptanceCriteria: spec.acceptanceCriteria.slice(0, 2),
      testsRequired: ['Unit tests against domain rules'],
      applicableStandards: standards,
      relevantPatterns: patterns,
      complexity: spec.riskTier === 'trivial' ? 'small' : 'medium',
      riskLevel: spec.riskTier,
      assignedRole: 'engineer',
      requiresIndependentReview: reviewRequired,
    },
    {
      id: `${prefix}-2`,
      parentSpecId: spec.id,
      title: `Service integration & tests: ${spec.title}`,
      objective: `Wire service/IPC integration and execute real integration/regression tests for ${spec.title}.`,
      kind: 'integration',
      affectedComponents: ['apps/desktop/src/main', 'tests'],
      dependsOn: [`${prefix}-1`],
      acceptanceCriteria: spec.acceptanceCriteria,
      testsRequired: spec.testingStrategy,
      applicableStandards: standards,
      relevantPatterns: patterns,
      complexity: 'medium',
      riskLevel: spec.riskTier,
      assignedRole: 'engineer',
      requiresIndependentReview: reviewRequired,
    },
    {
      id: `${prefix}-3`,
      parentSpecId: spec.id,
      title: `Documentation & support updates: ${spec.title}`,
      objective: `Update relevant user/architecture docs and verify support bundle for ${spec.title}.`,
      kind: 'documentation',
      affectedComponents: ['docs'],
      dependsOn: [`${prefix}-1`],
      acceptanceCriteria: ['Documentation matches implemented behaviour and support check passes.'],
      testsRequired: ['npm run docs:support:check'],
      applicableStandards: standards.filter((s) => s.includes('doc') || s.includes('hierarchy')),
      relevantPatterns: [],
      complexity: 'small',
      riskLevel: 'trivial',
      assignedRole: 'tech_writer',
      requiresIndependentReview: false,
    },
    {
      id: `${prefix}-4`,
      parentSpecId: spec.id,
      title: `Independent verification & review: ${spec.title}`,
      objective: `Verify real test execution, standards compliance, and ADR alignment for ${spec.title}.`,
      kind: 'verification',
      affectedComponents: ['tests', 'apps/desktop'],
      dependsOn: [`${prefix}-2`, `${prefix}-3`],
      acceptanceCriteria: ['Zero blocking review findings', 'Executed tests and build pass'],
      testsRequired: ['Full affected test suite', 'Build verification'],
      applicableStandards: standards,
      relevantPatterns: patterns,
      complexity: 'small',
      riskLevel: spec.riskTier,
      assignedRole: 'independent_reviewer',
      requiresIndependentReview: reviewRequired,
    },
  ];

  return buildTicketDependencyGraph(tickets);
}

/** E13 — Classify review findings; blocking findings must prevent approval. */
export function evaluateReviewFindings(findings: readonly SdlcReviewFinding[]): ReviewGateEvaluation {
  const unresolved = findings.filter((f) => !f.approvedExceptionId);
  const blockingCount = unresolved.filter((f) => f.severity === 'blocking').length;
  const majorCount = unresolved.filter((f) => f.severity === 'major').length;
  const minorCount = unresolved.filter((f) => f.severity === 'minor').length;
  const advisoryCount = unresolved.filter((f) => f.severity === 'advisory').length;

  if (blockingCount > 0) {
    return {
      approved: false,
      blockingCount,
      majorCount,
      minorCount,
      advisoryCount,
      returnToStage: 'implementation',
      summary: `Blocked: ${blockingCount} blocking finding(s) must be resolved before approval.`,
    };
  }
  if (majorCount > 0) {
    return {
      approved: false,
      blockingCount,
      majorCount,
      minorCount,
      advisoryCount,
      returnToStage: 'implementation',
      summary: `Hold: ${majorCount} major finding(s) require resolution or approved exception.`,
    };
  }
  return {
    approved: true,
    blockingCount,
    majorCount,
    minorCount,
    advisoryCount,
    summary: `Approved: 0 blocking/major findings (${minorCount} minor, ${advisoryCount} advisory). Advisory items do not force refactoring.`,
  };
}

/** E15 — Format a meaningful post-work lesson in Package 06 Markdown format. */
export function buildPostWorkLessonMarkdown(input: {
  id: string;
  title: string;
  context: string;
  event: string;
  expectedOutcome: string;
  actualOutcome: string;
  rootCause: string;
  evidence: string;
  resolution: string;
  preventiveMeasure: string;
  appliesTo: string[];
  confidence: 'verified' | 'provisional';
}): string {
  return [
    '---',
    `id: ${input.id}`,
    `title: ${JSON.stringify(input.title)}`,
    'type: lesson',
    'package: engineering-decisions-lessons',
    'version: 1.0.0',
    `status: ${input.confidence === 'verified' ? 'approved' : 'proposed'}`,
    'scope: organization',
    'authority: advisory',
    `applies_to: [${input.appliesTo.map((a) => JSON.stringify(a)).join(', ')}]`,
    'provenance:',
    '  - kind: incident_review',
    `    verified: ${input.confidence === 'verified' ? 'true' : 'false'}`,
    '---',
    '',
    `# ${input.title}`,
    '',
    '## Context',
    '',
    input.context,
    '',
    '## Event',
    '',
    input.event,
    '',
    `- **Expected outcome:** ${input.expectedOutcome}`,
    `- **Actual outcome:** ${input.actualOutcome}`,
    '',
    '## Root cause / Best-supported explanation',
    '',
    `${input.rootCause} *(Confidence: ${input.confidence})*`,
    '',
    '## Evidence',
    '',
    input.evidence,
    '',
    '## Resolution & Preventive measure',
    '',
    `- **Resolution:** ${input.resolution}`,
    `- **Preventive measure:** ${input.preventiveMeasure}`,
    '',
  ].join('\n');
}

/** N6 — Build a Work Engine submission request string bound to the SDLC specification & tickets. */
export function buildWorkEngineRequestFromSdlc(spec: EngineeringSpecification, graph: TicketDependencyGraph): string {
  return [
    `SDLC Governed Work (${spec.id}, risk: ${spec.riskTier}): ${spec.title}`,
    `Objective: ${spec.problemStatement}`,
    `Applicable Standards: ${spec.applicableStandardIds.join(', ') || 'baseline'}`,
    `Candidate Patterns: ${spec.candidatePatternIds.join(', ') || 'simplest adequate module'}`,
    `Tickets (${graph.tickets.length}): ${graph.tickets.map((t) => `${t.id} (${t.title})`).join('; ')}`,
    `Acceptance: ${spec.acceptanceCriteria.join(' | ')}`,
  ].join('\n');
}

function hashText(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h;
}
