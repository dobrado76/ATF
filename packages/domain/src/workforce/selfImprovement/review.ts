import type { CapabilityRunSummary } from '../capability/types.js';
import type { WorkforceSnapshot } from '../engine.js';
import type { PlanningProposal } from '../planning/types.js';
import { createImprovementCycle, riskRequiresAdvisor } from './cycle.js';
import { collectImprovementObservations, type E2eHistoryLike } from './observe.js';
import type { CycleBounds, ImprovementCycle } from './types.js';

export function runImprovementReview(input: {
  cycleId: string;
  organizationId: string;
  snapshot?: Pick<WorkforceSnapshot, 'tasks' | 'events'>;
  runs?: readonly CapabilityRunSummary[];
  planning?: readonly PlanningProposal[];
  e2eHistory?: readonly E2eHistoryLike[];
  humanNotes?: Array<{ id: string; title: string; detail: string; at?: string }>;
  bounds?: Partial<CycleBounds>;
  depth?: number;
  parentCycleId?: string;
  proposerEmployeeId?: string;
  existingCycles?: readonly ImprovementCycle[];
  now?: string;
}): { ok: true; cycle: ImprovementCycle; observationCount: number; advisorRecommended: boolean; message: string }
  | { ok: false; message: string } {
  const observations = collectImprovementObservations({
    runs: input.runs,
    snapshot: input.snapshot,
    planning: input.planning,
    e2eHistory: input.e2eHistory,
    humanNotes: input.humanNotes,
  });
  if (!observations.length) {
    return { ok: false, message: 'No evidence-backed weaknesses found in the current review inputs.' };
  }
  // Anti-recursion: refuse opening a new cycle for the same primary evidence while one is open.
  const primaryRef = observations[0]?.evidence[0]?.ref;
  if (primaryRef && input.existingCycles?.some((cycle) =>
    !['accepted', 'rejected', 'rolled_back', 'failed'].includes(cycle.state)
    && cycle.diagnosis?.evidence.some((item) => item.ref === primaryRef))) {
    return { ok: false, message: 'An open improvement cycle already covers this evidence. Finish or roll it back first.' };
  }
  const created = createImprovementCycle({
    id: input.cycleId,
    organizationId: input.organizationId,
    observations,
    bounds: input.bounds,
    depth: input.depth,
    parentCycleId: input.parentCycleId,
    proposerEmployeeId: input.proposerEmployeeId,
    now: input.now,
  });
  if (!created.ok) return created;
  return {
    ok: true,
    cycle: created.cycle,
    observationCount: observations.length,
    advisorRecommended: riskRequiresAdvisor(created.cycle.risk),
    message: `Improvement review proposed “${created.cycle.title}” (${created.cycle.risk} risk, ${created.cycle.proposalKind}).`,
  };
}
