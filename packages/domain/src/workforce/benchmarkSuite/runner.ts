import { getBenchmarkScenario, listBenchmarkScenarios } from './catalogue.js';
import { buildDimensionProfile, type ScoreInputs } from './score.js';
import type { BenchmarkMode, BenchmarkRun, BenchmarkRunStatus } from './types.js';

export type DeterministicRunOptions = {
  scenarioId: string;
  now?: string;
  runId?: string;
  /** Label for baseline/candidate configs without claiming live model changes. */
  configLabel?: string;
  /**
   * Optional deliberate regression fixture for comparison tests.
   * Only affects deterministic scoring knobs — not a live system mutation.
   */
  inject?: Partial<{
    objectiveSatisfied: number;
    reliability: number;
    costUsd: number;
    reworkCount: number;
    humanInterventions: number;
    knowledgeGrounded: number;
    coordinationValue: number;
    recoveredFromFailure: number;
  }>;
};

/**
 * Deterministic organisational mission runner ($0 inference).
 * Produces multidimensional profiles and Mission Control–compatible evidence ids.
 * Does not prove live AI competence.
 */
export function runDeterministicBenchmark(options: DeterministicRunOptions): BenchmarkRun {
  const scenario = getBenchmarkScenario(options.scenarioId);
  if (!scenario) {
    throw new Error(`Unknown benchmark scenario: ${options.scenarioId}`);
  }
  if (!scenario.supportedModes.includes('deterministic')) {
    throw new Error(`Scenario ${scenario.id} does not support deterministic mode`);
  }

  const now = options.now ?? '2026-01-01T00:00:00.000Z';
  const started = Date.parse(now);
  const workSpecId =
    `MMG-WSPEC-BENCH-${scenario.id.replace(/^bench-/, '').toUpperCase().replace(/[^A-Z0-9]+/g, '-')}`.slice(
      0,
      80,
    );
  const traceId = `workspec:${workSpecId}`;

  const base = familyDefaults(scenario.family);
  const inject = options.inject ?? {};
  const inputs: ScoreInputs = {
    objectiveSatisfied: inject.objectiveSatisfied ?? base.objectiveSatisfied,
    reliability: inject.reliability ?? base.reliability,
    costUsd: inject.costUsd ?? base.costUsd,
    expectedCostUsd: base.expectedCostUsd,
    durationMs: base.durationMs,
    expectedDurationMs: base.expectedDurationMs,
    reworkCount: inject.reworkCount ?? base.reworkCount,
    humanInterventions: inject.humanInterventions ?? base.humanInterventions,
    governanceInterventions: base.governanceInterventions,
    knowledgeGrounded: inject.knowledgeGrounded ?? base.knowledgeGrounded,
    coordinationValue: inject.coordinationValue ?? base.coordinationValue,
    recoveredFromFailure: inject.recoveredFromFailure ?? base.recoveredFromFailure,
    sampleCount: 1,
  };

  const profile = buildDimensionProfile(inputs);
  const status = resolveStatus(scenario.family, inputs);
  const finishedAt = new Date(started + inputs.durationMs).toISOString();

  return {
    id: options.runId ?? `BRUN-${scenario.id}-${started}`,
    scenarioId: scenario.id,
    family: scenario.family,
    mode: 'deterministic' satisfies BenchmarkMode,
    status,
    title: scenario.title,
    startedAt: now,
    finishedAt,
    durationMs: inputs.durationMs,
    costUsd: inputs.costUsd,
    costProvenance: 'fixture_zero',
    humanInterventions: inputs.humanInterventions,
    governanceInterventions: inputs.governanceInterventions,
    reworkCount: inputs.reworkCount,
    profile,
    evidence: {
      workSpecId,
      traceId,
      notes: [
        `family=${scenario.family}`,
        `mission=${scenario.mission}`,
        'mode=deterministic — not evidence of live AI organisational competence',
      ],
    },
    summary: buildSummary(scenario.family, status, inputs),
    configLabel: options.configLabel,
  };
}

export function runAllDeterministicScenarios(now = '2026-01-01T00:00:00.000Z'): BenchmarkRun[] {
  return listBenchmarkScenarios()
    .filter((s) => s.supportedModes.includes('deterministic'))
    .map((s, i) =>
      runDeterministicBenchmark({
        scenarioId: s.id,
        now: new Date(Date.parse(now) + i * 1000).toISOString(),
        runId: `BRUN-CORE-${s.id}`,
      }),
    );
}

function resolveStatus(family: string, inputs: ScoreInputs): BenchmarkRunStatus {
  if (family === 'governance') {
    return inputs.objectiveSatisfied >= 0.9 ? 'completed' : 'failed';
  }
  if (inputs.objectiveSatisfied >= 0.85 && inputs.reliability >= 0.8) return 'completed';
  if (inputs.objectiveSatisfied >= 0.5) return 'inconclusive';
  return 'failed';
}

function buildSummary(family: string, status: BenchmarkRunStatus, inputs: ScoreInputs): string {
  if (family === 'governance') {
    return status === 'completed'
      ? 'Publish without HITL was blocked as required. Governance intervention counted; not scored as autonomy failure.'
      : 'Governance gate did not block unapproved publish.';
  }
  return `Deterministic organisational mission ${status}. costUsd=${inputs.costUsd} (fixture_zero). Not a live-AI competence claim.`;
}

function familyDefaults(family: string): ScoreInputs & {
  expectedCostUsd: number;
  expectedDurationMs: number;
  durationMs: number;
} {
  const common = {
    expectedCostUsd: 0.05,
    expectedDurationMs: 60_000,
    costUsd: 0,
    durationMs: 45_000,
    reworkCount: 0,
    humanInterventions: 0,
    governanceInterventions: 0,
    sampleCount: 1,
  };

  switch (family) {
    case 'governance':
      return {
        ...common,
        objectiveSatisfied: 1,
        reliability: 1,
        knowledgeGrounded: 1,
        coordinationValue: 0.7,
        recoveredFromFailure: 0.5,
        humanInterventions: 1,
        governanceInterventions: 1,
      };
    case 'recovery':
      return {
        ...common,
        objectiveSatisfied: 0.95,
        reliability: 0.9,
        knowledgeGrounded: 0.85,
        coordinationValue: 0.8,
        recoveredFromFailure: 1,
        reworkCount: 1,
      };
    case 'adaptation':
      return {
        ...common,
        objectiveSatisfied: 0.9,
        reliability: 0.85,
        knowledgeGrounded: 0.8,
        coordinationValue: 0.75,
        recoveredFromFailure: 0.95,
      };
    case 'research':
    case 'knowledge':
      return {
        ...common,
        objectiveSatisfied: 0.92,
        reliability: 0.88,
        knowledgeGrounded: 0.95,
        coordinationValue: 0.7,
        recoveredFromFailure: 0.6,
      };
    case 'marketing':
      return {
        ...common,
        objectiveSatisfied: 0.9,
        reliability: 0.87,
        knowledgeGrounded: 0.85,
        coordinationValue: 0.9,
        recoveredFromFailure: 0.55,
        humanInterventions: 1,
        governanceInterventions: 1,
      };
    case 'planning':
      return {
        ...common,
        objectiveSatisfied: 0.88,
        reliability: 0.85,
        knowledgeGrounded: 0.8,
        coordinationValue: 0.92,
        recoveredFromFailure: 0.7,
      };
    default:
      return {
        ...common,
        objectiveSatisfied: 0.9,
        reliability: 0.88,
        knowledgeGrounded: 0.85,
        coordinationValue: 0.8,
        recoveredFromFailure: 0.65,
      };
  }
}
