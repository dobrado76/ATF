import { interventionSummary } from './metrics.js';
import type { AutonomyCampaign, CampaignReport, DimensionScore, HumanIntervention } from './types.js';

export function generateCampaignReport(input: {
  id: string;
  campaign: AutonomyCampaign;
  verifiedDeliverables: string[];
  incompleteWork: string[];
  completedWork: string[];
  employeeContributions: Array<{ employeeId: string; contribution: string }>;
  decisions: string[];
  failures: string[];
  recoveryEvents: string[];
  lessonsLearned: string[];
  capabilityImprovements: string[];
  recommendedNextActions: string[];
  dimensionScores: DimensionScore[];
  actualCalendarDays: number;
  now: string;
}): CampaignReport {
  const c = input.campaign;
  const claimedRealWorldDays = c.mode === 'real_world_campaign'
    ? input.actualCalendarDays
    : 0;
  // Never claim 30 real days unless wall clock matches
  const safeClaimed = c.mode === 'real_world_campaign' && input.actualCalendarDays >= (c.spec.plannedDurationDays || 0)
    ? input.actualCalendarDays
    : claimedRealWorldDays;

  const executiveSummary = [
    `Objective: ${c.spec.strategicObjective}`,
    `Mode: ${c.mode.replaceAll('_', ' ')} · status ${c.status}`,
    `Verified deliverables: ${input.verifiedDeliverables.length}; incomplete: ${input.incompleteWork.length}`,
    `Cost: $${c.spentUsd.toFixed(2)} / $${c.spec.budgetUsd.toFixed(2)}`,
    interventionSummary(c.interventions),
    c.mode === 'accelerated_live'
      ? `Accelerated simulated days=${c.simulatedDay} (not real-world elapsed time).`
      : c.mode === 'deterministic_simulation'
        ? `Deterministic simulation day=${c.simulatedDay}; $0 inference.`
        : `Real-world calendar days claimed=${safeClaimed}.`,
  ].join(' ');

  return {
    id: input.id,
    campaignId: c.id,
    objective: c.spec.strategicObjective,
    strategy: c.planning?.strategy ?? 'No plan recorded',
    completedWork: input.completedWork,
    verifiedDeliverables: input.verifiedDeliverables,
    incompleteWork: input.incompleteWork,
    costUsd: c.spentUsd,
    employeeContributions: input.employeeContributions,
    decisions: input.decisions,
    failures: input.failures,
    recoveryEvents: input.recoveryEvents,
    interventions: c.interventions,
    lessonsLearned: input.lessonsLearned,
    capabilityImprovements: input.capabilityImprovements,
    recommendedNextActions: input.recommendedNextActions,
    dimensionScores: input.dimensionScores,
    executiveSummary,
    claimedRealWorldDays: safeClaimed,
    actualCalendarDays: input.actualCalendarDays,
    mode: c.mode,
    generatedAt: input.now,
  };
}

export function formatExecutiveBrief(report: CampaignReport): string {
  return [
    report.executiveSummary,
    'Dimensions:',
    ...report.dimensionScores.map((d) => `- ${d.dimension}: ${d.score} — ${d.note}`),
  ].join('\n');
}
