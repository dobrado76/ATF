import type { WorkSpecification } from '../types.js';
import { openBlockingFindings } from './findings.js';

/**
 * Bounded repair driven by open blocking findings.
 * Resets implementer steps (and dependents) once per finding wave; never loops forever.
 */
export function planFindingRepair(
  spec: WorkSpecification,
  now: string,
): WorkSpecification | undefined {
  const plan = spec.independentReview;
  if (!plan) return undefined;
  if (plan.repairAttempts >= plan.maxRepairRounds) return undefined;
  const blocking = openBlockingFindings(spec);
  if (!blocking.length) return undefined;

  const implementers = spec.steps.filter((step) =>
    step.purpose === 'work' && step.executor !== 'deterministic' && step.state !== 'skipped');
  if (!implementers.length) return undefined;

  const ids = new Set(implementers.map((step) => step.id));
  const downstream = (id: string): string[] =>
    spec.steps.filter((step) => step.dependsOn.includes(id)).flatMap((step) => [step.id, ...downstream(step.id)]);
  for (const id of [...ids]) {
    for (const dep of downstream(id)) {
      const step = spec.steps.find((item) => item.id === dep);
      // Keep human/adversarial review for re-run after repair, but reset peer review that depends on work.
      if (step && step.purpose !== 'deliver' && step.executor !== 'human') ids.add(dep);
    }
  }

  const nextFindings = (spec.reviewFindings ?? []).map((item) =>
    item.blocking && item.status === 'open'
      ? { ...item, status: 'accepted' as const, updatedAt: now, resolutionNote: 'Accepted into repair cycle.' }
      : item);

  return {
    ...spec,
    state: 'repairing',
    repairRounds: spec.repairRounds + 1,
    independentReview: {
      ...plan,
      repairAttempts: plan.repairAttempts + 1,
      openBlockingCount: 0,
      disposition: 'pending',
    },
    reviewFindings: nextFindings,
    steps: spec.steps.map((step) => (ids.has(step.id) && step.state !== 'skipped'
      ? {
        ...step,
        state: 'pending' as const,
        maxAttempts: step.attempts + 1,
        finishedAt: undefined,
        error: `Repair after review finding: ${blocking[0]!.description.slice(0, 120)}`,
      }
      : step)),
    acceptanceCriteria: spec.acceptanceCriteria.map((item) => ({ ...item, status: 'unverified' as const })),
    updatedAt: now,
    audit: [
      ...spec.audit,
      {
        at: now,
        actor: 'work-engine',
        event: 'finding_repair_started',
        detail: `${blocking.length} blocking finding(s); attempt ${plan.repairAttempts + 1}/${plan.maxRepairRounds}`,
      },
    ],
  };
}

export function shouldEscalateReview(spec: WorkSpecification): boolean {
  const plan = spec.independentReview;
  if (!plan) return false;
  return openBlockingFindings(spec).length > 0 && plan.repairAttempts >= plan.maxRepairRounds;
}
