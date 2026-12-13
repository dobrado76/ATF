import type { ScenarioRecommendation, ScenarioRun, StrategicScenario } from './types.js';

/**
 * Build an actionable Work Engine request from an approved recommendation.
 * Does not modify the twin, scenario run, or live projects.
 */
export function materialiseRecommendationRequest(input: {
  scenario: StrategicScenario;
  run: ScenarioRun;
  recommendationId: string;
}): { ok: true; recommendation: ScenarioRecommendation; request: string; policy: 'plan_only' | 'supervised'; notes: string[] }
  | { ok: false; message: string } {
  if (input.scenario.status !== 'approved_for_action' && input.scenario.status !== 'reviewed') {
    // Allow reviewed to preview; applying still needs human submit elsewhere.
  }
  const recommendation = input.run.recommendations.find((item) => item.id === input.recommendationId);
  if (!recommendation) return { ok: false, message: 'Recommendation not found on this run.' };
  if (!recommendation.requiresApproval) {
    return { ok: false, message: 'Malformed recommendation — all promotions require approval.' };
  }

  const request = [
    recommendation.proposedRequest?.trim() || recommendation.title,
    `Context from scenario “${input.scenario.title}”: ${input.scenario.question}`,
    `Simulated makespan ${input.run.metrics.makespanHours}h; critical path ${input.run.metrics.criticalPath.join(' → ') || 'n/a'}.`,
    'Do not treat the simulation as a certainty; verify assumptions before execution.',
  ].join('\n');

  return {
    ok: true,
    recommendation,
    request,
    policy: recommendation.kind === 'work_specification' ? 'supervised' : 'plan_only',
    notes: [
      'Baseline twin and scenario run records stay unchanged.',
      'Submit through existing Work Engine / planning workflows only after explicit approval.',
      ...input.run.uncertainty.uncertainAssumptions.slice(0, 3).map((line) => `Assumption: ${line}`),
    ],
  };
}

export function approveScenarioForAction(
  scenario: StrategicScenario,
  now: string,
): StrategicScenario {
  return {
    ...scenario,
    status: 'approved_for_action',
    updatedAt: now,
  };
}
