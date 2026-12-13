import type {
  MetacognitionAssessment,
  MetacognitionFinding,
  MetacognitionInput,
} from './types.js';
import { METACOGNITION_SCHEMA, METACOGNITION_SCHEMA_VERSION } from './types.js';
import { proposalsFromFindings } from './proposals.js';

function finding(partial: Omit<MetacognitionFinding, 'id'> & { id?: string }, index: number): MetacognitionFinding {
  return {
    id: partial.id ?? `FIND_${index}`,
    ...partial,
  };
}

/**
 * Deterministic organisational self-assessment from authoritative inputs.
 * Does not invent competence from titles or confident language.
 */
export function assessOrganisation(input: MetacognitionInput): MetacognitionAssessment {
  const findings: MetacognitionFinding[] = [];
  let n = 0;

  const specs = input.workSpecs;
  const verified = specs.filter((item) => item.outcome === 'verified' || item.state === 'delivered');
  const failed = specs.filter((item) => item.outcome === 'failed' || item.state === 'failed');
  const blocked = specs.filter((item) => item.outcome === 'blocked' || item.state === 'blocked');

  if (verified.length >= 3) {
    findings.push(finding({
      area: 'operations',
      title: 'Verified work deliveries exist',
      detail: `${verified.length} work specification(s) reached verified/delivered outcomes.`,
      polarity: 'strength',
      calibration: 'verified',
      evidenceRefs: verified.slice(0, 5).map((item) => `work:${item.id}`),
      sampleSize: verified.length,
      impact: 'medium',
      evaluatedAt: input.now,
    }, n++));
  } else if (specs.length === 0) {
    findings.push(finding({
      area: 'operations',
      title: 'No work specification outcomes yet',
      detail: 'Operational reliability is not evaluated — there is no delivery sample.',
      polarity: 'unknown',
      calibration: 'not_evaluated',
      evidenceRefs: [],
      sampleSize: 0,
      impact: 'high',
      evaluatedAt: input.now,
    }, n++));
  } else {
    findings.push(finding({
      area: 'operations',
      title: 'Thin verified delivery sample',
      detail: `Only ${verified.length} verified delivery(ies) across ${specs.length} specification(s).`,
      polarity: 'weakness',
      calibration: 'estimated',
      evidenceRefs: specs.slice(0, 5).map((item) => `work:${item.id}`),
      sampleSize: specs.length,
      impact: 'medium',
      evaluatedAt: input.now,
    }, n++));
  }

  if (failed.length || blocked.length) {
    findings.push(finding({
      area: 'operations',
      title: 'Recurring failure or blocked work',
      detail: `${failed.length} failed and ${blocked.length} blocked specification(s). Investigate root causes before assigning more complex work.`,
      polarity: 'weakness',
      calibration: 'verified',
      evidenceRefs: [...failed, ...blocked].slice(0, 8).map((item) => `work:${item.id}`),
      sampleSize: failed.length + blocked.length,
      impact: failed.length + blocked.length >= 3 ? 'critical' : 'high',
      evaluatedAt: input.now,
    }, n++));
  }

  // Per-employee reliability from health checks + work outcomes — never from title alone.
  const runResults = input.capabilityRuns.flatMap((run) =>
    run.results.map((result) => ({ ...result, at: run.startedAt, runId: run.id })));
  for (const employee of input.employees.filter((item) => item.status === 'active')) {
    const checks = runResults.filter((item) => item.employeeId === employee.id);
    const work = specs.filter((item) => item.employeeId === employee.id);
    const failedWork = work.filter((item) => item.outcome === 'failed' || item.state === 'failed');
    const failedChecks = checks.filter((item) => item.outcome === 'failed' || item.outcome === 'blocked');

    if (!checks.length && !work.length) {
      findings.push(finding({
        area: 'capability',
        title: `Employee ${employee.title} not yet evaluated`,
        detail: 'No Health Check results and no Work Specification outcomes for this employee. Title alone is not competence evidence.',
        polarity: 'unknown',
        calibration: 'not_evaluated',
        evidenceRefs: [`employee:${employee.id}`],
        sampleSize: 0,
        impact: 'medium',
        evaluatedAt: input.now,
      }, n++));
      continue;
    }

    if (failedChecks.length >= 2 || (failedWork.length >= 2 && work.length >= 2 && failedWork.length / work.length >= 0.5)) {
      findings.push(finding({
        area: 'capability',
        title: `Do not yet trust ${employee.title} with complex tasks`,
        detail: `${failedChecks.length} failed/blocked Health Check(s); ${failedWork.length}/${work.length || 0} failed work outcomes. Prefer simpler assignments until verified.`,
        polarity: 'weakness',
        calibration: 'verified',
        evidenceRefs: [
          ...failedChecks.slice(0, 3).map((item) => `capability-run:${item.runId}`),
          ...failedWork.slice(0, 3).map((item) => `work:${item.id}`),
        ],
        sampleSize: checks.length + work.length,
        impact: 'high',
        evaluatedAt: checks[0]?.at ?? input.now,
      }, n++));
    } else if (checks.filter((item) => item.outcome === 'passed').length >= 2 && failedWork.length === 0) {
      findings.push(finding({
        area: 'capability',
        title: `${employee.title} shows verified Health Check strength`,
        detail: `${checks.filter((item) => item.outcome === 'passed').length} passed check(s); work failures ${failedWork.length}.`,
        polarity: 'strength',
        calibration: 'verified',
        evidenceRefs: checks.filter((item) => item.outcome === 'passed').slice(0, 3).map((item) => `capability-run:${item.runId}`),
        sampleSize: checks.length,
        impact: 'low',
        evaluatedAt: checks[0]?.at ?? input.now,
      }, n++));
    }
  }

  if (!input.capabilityRuns.length) {
    findings.push(finding({
      area: 'capability',
      title: 'Capability Health Checks not evaluated',
      detail: 'Workforce competencies remain unknown until simulated or live Health Checks run.',
      polarity: 'unknown',
      calibration: 'not_evaluated',
      evidenceRefs: [],
      sampleSize: 0,
      impact: 'high',
      evaluatedAt: input.now,
    }, n++));
  }

  const criticalAssumptions = input.assumptions.filter((item) =>
    /unverified|plausible|under_investigation|contradicted/i.test(item.status)
    && /critical|high/i.test(item.impact ?? 'medium'));
  const openAssumptions = input.assumptions.filter((item) =>
    !/supported|resolved|superseded|retired/i.test(item.status));

  if (criticalAssumptions.length) {
    findings.push(finding({
      area: 'decisions',
      title: 'Critical unresolved assumptions',
      detail: `${criticalAssumptions.length} high/critical assumption(s) remain open — decision quality is uncertain.`,
      polarity: 'weakness',
      calibration: 'verified',
      evidenceRefs: criticalAssumptions.slice(0, 5).map((item) => `assumption:${item.id}`),
      sampleSize: criticalAssumptions.length,
      impact: 'critical',
      evaluatedAt: input.now,
    }, n++));
  } else if (openAssumptions.length) {
    findings.push(finding({
      area: 'decisions',
      title: 'Open assumptions without critical impact tags',
      detail: `${openAssumptions.length} open assumption(s). Treat conclusions that depend on them as provisional.`,
      polarity: 'unknown',
      calibration: 'estimated',
      evidenceRefs: openAssumptions.slice(0, 5).map((item) => `assumption:${item.id}`),
      sampleSize: openAssumptions.length,
      impact: 'medium',
      evaluatedAt: input.now,
    }, n++));
  }

  if (input.integrityFindings.length) {
    const severe = input.integrityFindings.filter((item) => /high|critical|error/i.test(item.severity ?? ''));
    findings.push(finding({
      area: 'knowledge',
      title: severe.length ? 'Knowledge integrity defects' : 'Knowledge integrity findings',
      detail: `${input.integrityFindings.length} integrity finding(s)${severe.length ? ` (${severe.length} severe)` : ''}. Stale or contradicted knowledge reduces retrieval reliability.`,
      polarity: 'weakness',
      calibration: 'verified',
      evidenceRefs: input.integrityFindings.slice(0, 5).map((item) => `integrity:${item.id ?? item.title ?? 'finding'}`),
      sampleSize: input.integrityFindings.length,
      impact: severe.length ? 'high' : 'medium',
      evaluatedAt: input.now,
    }, n++));
  }

  if (input.knowledgeGaps.length) {
    findings.push(finding({
      area: 'knowledge',
      title: 'Documented knowledge gaps',
      detail: `${input.knowledgeGaps.length} knowledge gap record(s). Insufficient evidence for some retrieval/demand paths.`,
      polarity: 'weakness',
      calibration: 'verified',
      evidenceRefs: input.knowledgeGaps.slice(0, 5).map((item) => `gap:${item.id}`),
      sampleSize: input.knowledgeGaps.length,
      impact: 'medium',
      evaluatedAt: input.now,
    }, n++));
  } else if (!input.integrityFindings.length) {
    findings.push(finding({
      area: 'knowledge',
      title: 'Knowledge coverage not deeply evaluated',
      detail: 'No integrity findings or gap records in this snapshot — absence of reports is not proof of complete knowledge.',
      polarity: 'unknown',
      calibration: 'not_evaluated',
      evidenceRefs: [],
      sampleSize: 0,
      impact: 'medium',
      evaluatedAt: input.now,
    }, n++));
  }

  // Overconfidence: thin samples treated as strong lessons, or unverified assumptions.
  for (const lesson of input.learningLessons.filter((item) => /supported|retained/i.test(item.status) && item.sampleSize < 3)) {
    findings.push(finding({
      area: 'decisions',
      title: 'Possible overconfidence in a learning lesson',
      detail: `Lesson marked ${lesson.status} with n=${lesson.sampleSize}: “${lesson.statement.slice(0, 120)}”. Small samples are not strong evidence.`,
      polarity: 'overconfidence',
      calibration: 'inferred',
      evidenceRefs: [`lesson:${lesson.id}`],
      sampleSize: lesson.sampleSize,
      impact: 'medium',
      evaluatedAt: input.now,
    }, n++));
  }

  if (input.attentionCritical > 0) {
    findings.push(finding({
      area: 'operations',
      title: 'Critical Attention items open',
      detail: `${input.attentionCritical} critical and ${input.attentionOpen} open Attention item(s).`,
      polarity: 'weakness',
      calibration: 'verified',
      evidenceRefs: ['attention:store'],
      sampleSize: input.attentionOpen,
      impact: 'high',
      evaluatedAt: input.now,
    }, n++));
  }

  for (const spof of input.singlePointFailures ?? []) {
    findings.push(finding({
      area: 'capability',
      title: 'Single point of failure',
      detail: spof,
      polarity: 'weakness',
      calibration: 'estimated',
      evidenceRefs: ['capability-graph:spof'],
      sampleSize: 1,
      impact: 'high',
      evaluatedAt: input.now,
    }, n++));
  }

  for (const debt of input.knownSoftwareLimitations ?? []) {
    findings.push(finding({
      area: 'infrastructure',
      title: 'Known infrastructure limitation',
      detail: debt,
      polarity: 'weakness',
      calibration: 'estimated',
      evidenceRefs: ['infrastructure:note'],
      sampleSize: 1,
      impact: 'medium',
      evaluatedAt: input.now,
    }, n++));
  }

  const modelFails = input.modelOutcomes.filter((item) => item.success === false);
  if (modelFails.length >= 2) {
    findings.push(finding({
      area: 'operations',
      title: 'Model/routing failures observed',
      detail: `${modelFails.length} unsuccessful model outcome(s). Prefer MIR evaluation before escalating to stronger models by habit.`,
      polarity: 'weakness',
      calibration: 'verified',
      evidenceRefs: modelFails.slice(0, 4).map((item) => `model:${item.modelId ?? 'unknown'}`),
      sampleSize: modelFails.length,
      impact: 'medium',
      evaluatedAt: input.now,
    }, n++));
  }

  const strengths = findings.filter((item) => item.polarity === 'strength');
  const weaknesses = findings.filter((item) => item.polarity === 'weakness');
  const unknowns = findings.filter((item) => item.polarity === 'unknown');
  const overconfidence = findings.filter((item) => item.polarity === 'overconfidence');
  const highestImpactLimitations = [...weaknesses, ...unknowns]
    .sort((a, b) => rankImpact(b.impact) - rankImpact(a.impact))
    .slice(0, 8);

  const proposals = proposalsFromFindings(highestImpactLimitations, input.now);
  const advisorChallengeNotes = buildAdvisorChallenges({
    strengths,
    weaknesses,
    overconfidence,
    verifiedCount: verified.length,
    capabilityRuns: input.capabilityRuns.length,
  });

  return {
    schema: METACOGNITION_SCHEMA,
    schemaVersion: METACOGNITION_SCHEMA_VERSION,
    id: input.assessmentId,
    organizationId: input.organizationId,
    generatedAt: input.now,
    findings,
    strengths,
    weaknesses,
    unknowns,
    overconfidence,
    evidenceCoverage: {
      workSpecs: specs.length,
      capabilityRuns: input.capabilityRuns.length,
      learningObservations: input.learningObservations,
      assumptionsOpen: openAssumptions.length,
      integrityFindings: input.integrityFindings.length,
      knowledgeGaps: input.knowledgeGaps.length,
      note: 'Multi-signal coverage — not an organisational intelligence score.',
    },
    reliabilityTrends: [
      `Verified/delivered: ${verified.length}; failed: ${failed.length}; blocked: ${blocked.length}.`,
      `Health Check runs: ${input.capabilityRuns.length}; learning observations: ${input.learningObservations}.`,
      input.attentionOpen
        ? `Attention open ${input.attentionOpen} (critical ${input.attentionCritical}).`
        : 'No open Attention pressure in this snapshot.',
    ],
    highestImpactLimitations,
    proposals,
    advisorChallengeNotes,
    opaqueScoreForbidden: true,
  };
}

function rankImpact(value: MetacognitionFinding['impact']): number {
  return { low: 1, medium: 2, high: 3, critical: 4 }[value];
}

function buildAdvisorChallenges(input: {
  strengths: MetacognitionFinding[];
  weaknesses: MetacognitionFinding[];
  overconfidence: MetacognitionFinding[];
  verifiedCount: number;
  capabilityRuns: number;
}): string[] {
  const notes: string[] = [];
  if (input.strengths.length && input.verifiedCount < 3) {
    notes.push('Challenge: strengths are reported with a thin verified delivery sample — do not over-generalise.');
  }
  if (!input.capabilityRuns) {
    notes.push('Challenge: capability claims without Health Checks are provisional.');
  }
  if (input.overconfidence.length) {
    notes.push('Challenge: one or more lessons look overconfident relative to sample size.');
  }
  if (!input.weaknesses.length && !input.overconfidence.length) {
    notes.push('Challenge: absence of listed weaknesses may mean insufficient evaluation, not excellence.');
  }
  notes.push('JEV is not used as a universal self-evaluation engine; bounded comparisons only when options are discrete.');
  return notes;
}
