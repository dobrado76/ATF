import type { ScenarioComparison, ScenarioRun } from './types.js';

export function compareScenarioRuns(baseline: ScenarioRun, scenario: ScenarioRun): ScenarioComparison {
  const makespanDeltaHours = Number((scenario.metrics.makespanHours - baseline.metrics.makespanHours).toFixed(2));
  const costDeltaUsd = Number((scenario.metrics.totalCostUsd - baseline.metrics.totalCostUsd).toFixed(2));
  const criticalPathChanged = baseline.metrics.criticalPath.join('>') !== scenario.metrics.criticalPath.join('>');

  const robust: string[] = [];
  const fragile: string[] = [];
  for (const row of scenario.sensitivity) {
    if (row.robust) robust.push(`${row.parameter}: ${row.note}`);
    else fragile.push(`${row.parameter}: ${row.note}`);
  }
  if (!criticalPathChanged) robust.push('Critical path identity unchanged vs baseline under this scenario.');
  else fragile.push('Critical path changed — conclusions about delivery order are not robust.');

  if (Math.abs(makespanDeltaHours) < 1) robust.push('Makespan nearly unchanged.');
  else fragile.push(`Makespan shifts by ${makespanDeltaHours}h — sensitive to scenario deltas.`);

  return {
    baselineRunId: baseline.id,
    scenarioRunId: scenario.id,
    makespanDeltaHours,
    costDeltaUsd,
    criticalPathChanged,
    robustConclusions: robust.slice(0, 8),
    fragileConclusions: fragile.slice(0, 8),
    opportunityCostNote: makespanDeltaHours < 0
      ? `Scenario finishes ${Math.abs(makespanDeltaHours)}h earlier at cost delta $${costDeltaUsd}. Opportunity cost of not choosing it is that time — still not a certainty.`
      : `Scenario finishes ${makespanDeltaHours}h later (or unchanged) at cost delta $${costDeltaUsd}.`,
  };
}
