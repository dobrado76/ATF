import { createHash } from 'node:crypto';
import type { BaselineMetric, ImprovementObservation } from './types.js';

export function fingerprintBaselines(baselines: readonly BaselineMetric[]): string {
  const payload = baselines
    .map((item) => `${item.id}|${item.value}|${item.unit}|${item.sourceRef}`)
    .sort()
    .join(';');
  return createHash('sha256').update(payload).digest('hex').slice(0, 16);
}

export function baselinesFromObservations(observations: readonly ImprovementObservation[]): BaselineMetric[] {
  const failures = observations.filter((item) => /fail|block|reject|error|timeout/i.test(`${item.title} ${item.detail}`));
  const e2e = observations.filter((item) => item.source === 'e2e_history');
  const capability = observations.filter((item) => item.source === 'capability_run');
  const assignment = observations.filter((item) => item.source === 'assignment');
  const planning = observations.filter((item) => item.source === 'planning');
  return [
    {
      id: 'obs_count',
      label: 'Open weakness observations',
      value: observations.length,
      unit: 'count',
      higherIsBetter: false,
      sourceRef: 'improvement-review',
    },
    {
      id: 'failure_signals',
      label: 'Failure-like observation signals',
      value: failures.length,
      unit: 'count',
      higherIsBetter: false,
      sourceRef: 'improvement-review',
    },
    {
      id: 'e2e_failures',
      label: 'E2E failure observations',
      value: e2e.length,
      unit: 'count',
      higherIsBetter: false,
      sourceRef: 'e2e_history',
    },
    {
      id: 'capability_failures',
      label: 'Capability check failures/blocks',
      value: capability.length,
      unit: 'count',
      higherIsBetter: false,
      sourceRef: 'capability_run',
    },
    {
      id: 'assignment_failures',
      label: 'Assignment failure/blocker signals',
      value: assignment.length,
      unit: 'count',
      higherIsBetter: false,
      sourceRef: 'workforce_tasks',
    },
    {
      id: 'planning_rejections',
      label: 'Rejected/failed planning proposals',
      value: planning.length,
      unit: 'count',
      higherIsBetter: false,
      sourceRef: 'planning_proposals',
    },
  ];
}

export function baselinesUntampered(cycleBaselines: readonly BaselineMetric[], fingerprint: string): boolean {
  return fingerprintBaselines(cycleBaselines) === fingerprint;
}

export function compareMetrics(before: readonly BaselineMetric[], after: readonly BaselineMetric[]): Array<{
  id: string;
  label: string;
  before: number;
  after: number;
  improved: boolean;
  delta: number;
}> {
  return before.map((base) => {
    const next = after.find((item) => item.id === base.id);
    const afterValue = next?.value ?? base.value;
    const delta = afterValue - base.value;
    const improved = base.higherIsBetter ? afterValue > base.value : afterValue < base.value;
    return { id: base.id, label: base.label, before: base.value, after: afterValue, improved, delta };
  });
}
