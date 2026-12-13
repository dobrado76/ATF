import type { CapabilityRunSummary } from '../capability/types.js';
import type { WorkforceSnapshot } from '../engine.js';
import type { OrgContextSnapshot } from '../orgContext/types.js';
import type { PlanningProposal, PlanningReview } from '../planning/types.js';
import type { ImprovementCycle } from '../selfImprovement/types.js';
import { effectiveAutonomyLevel } from './autonomy.js';
import { TEST_PRESETS } from './presets.js';
import type { AutonomyPolicyStore, DashboardSummary, EmployeeReadinessRow } from './types.js';

export function buildDashboardSummary(input: {
  snapshot: Pick<WorkforceSnapshot, 'employees' | 'tasks' | 'events' | 'gaps' | 'positions'>;
  providers?: ReadonlyArray<{ id: string; available?: boolean; liveVerified?: boolean }>;
  skillsByEmployee?: Record<string, Array<{ skillId: string; version: string; compatibility: string }>>;
  runs: readonly CapabilityRunSummary[];
  planningProposals: readonly PlanningProposal[];
  planningReviews: readonly PlanningReview[];
  cycles: readonly ImprovementCycle[];
  orgContext?: OrgContextSnapshot;
  autonomyStore: AutonomyPolicyStore;
  now?: string;
}): DashboardSummary {
  const now = input.now ?? new Date().toISOString();
  const active = input.snapshot.employees.filter((employee) => employee.status !== 'disabled');
  const sortedRuns = [...input.runs].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const latestRun = sortedRuns[0];
  const prevRun = sortedRuns[1];

  const readiness: EmployeeReadinessRow[] = active.map((employee) => {
    const provider = input.providers?.find((item) => item.id === employee.preferredProviderId);
    const runtimeReady = Boolean(provider ? (provider.available ?? provider.liveVerified ?? false) : employee.actorKind === 'human');
    const latestCheck = sortedRuns
      .flatMap((run) => run.results.filter((result) => result.employeeId === employee.id).map((result) => ({ run, result })))
      .at(0);
    const openAssignments = input.snapshot.tasks.filter((task) => {
      const life = task.assignment?.lifecycle;
      return task.assignment?.assigneeEmployeeId === employee.id
        && life && !['completed', 'canceled'].includes(life);
    }).length;
    const blockers = input.snapshot.events
      .filter((event) => event.category === 'blocker' && event.actorEmployeeId === employee.id)
      .slice(-4)
      .map((event) => event.title);
    const assignedSkills = input.skillsByEmployee?.[employee.id] ?? [];
    const lastOutcome = latestCheck?.result.outcome;
    const operational = employee.status === 'active'
      && blockers.length === 0
      && lastOutcome !== 'failed'
      && lastOutcome !== 'blocked';

    return {
      employeeId: employee.id,
      title: employee.title,
      name: employee.name,
      status: employee.status,
      autonomyLevel: effectiveAutonomyLevel(input.autonomyStore, employee.id),
      providerId: employee.preferredProviderId,
      modelId: employee.preferredModelId,
      runtimeReady,
      assignedSkills,
      ...(latestCheck
        ? {
          lastVerifiedCapability: {
            runId: latestCheck.run.id,
            checkId: latestCheck.result.checkId,
            outcome: latestCheck.result.outcome,
            at: latestCheck.result.finishedAt,
          },
        }
        : {}),
      openAssignments,
      blockers,
      operational,
    };
  });

  const passingEmployees = readiness.filter((row) => row.lastVerifiedCapability?.outcome === 'passed').length;
  const failingEmployees = readiness.filter((row) => row.lastVerifiedCapability?.outcome === 'failed' || row.lastVerifiedCapability?.outcome === 'blocked').length;
  const openBlockers = input.snapshot.events.filter((event) => event.category === 'blocker').length
    + input.snapshot.tasks.filter((task) => task.assignment?.lifecycle === 'blocked').length;
  const awaitingApprovalCount =
    input.planningProposals.filter((item) => item.state === 'proposed').length
    + input.cycles.filter((item) => item.state === 'proposed').length
    + input.snapshot.gaps.filter((item) => item.status === 'proposed').length;

  const latestCycle = input.cycles[0];
  const acceptedCycles = input.cycles.filter((item) => item.state === 'accepted');
  const rejectedCycles = input.cycles.filter((item) => item.state === 'rejected');
  const regressionsDetected = input.cycles.filter((item) => item.state === 'failed' || item.state === 'rolled_back').length;

  const strategicObjectives = (input.orgContext?.sections.find((section) => section.id === 'strategy')?.claims ?? []).map((claim) => claim.text);
  const opsClaims = input.orgContext?.sections.find((section) => section.id === 'operations')?.claims ?? [];
  const stalledOrUnassigned = opsClaims
    .filter((claim) => /stalled|disconnected|no open advancing/i.test(claim.text))
    .map((claim) => claim.text);
  const knowledgeGaps = (input.orgContext?.sections.find((section) => section.id === 'identity')?.claims ?? [])
    .filter((claim) => claim.kind === 'assumption')
    .map((claim) => claim.text);

  return {
    generatedAt: now,
    operationalSummary: {
      operational: readiness.some((row) => row.operational) && failingEmployees === 0,
      activeEmployees: active.length,
      passingEmployees,
      failingEmployees,
      openBlockers,
      awaitingApprovalCount,
    },
    testSuites: {
      presets: TEST_PRESETS,
      runs: sortedRuns.slice(0, 20),
      ...(latestRun && prevRun
        ? {
          latestComparison: {
            latestRunId: latestRun.id,
            previousRunId: prevRun.id,
            passedDelta: latestRun.passed - prevRun.passed,
            failedDelta: latestRun.failed - prevRun.failed,
            blockedDelta: latestRun.blocked - prevRun.blocked,
          },
        }
        : {}),
    },
    readiness,
    improvement: {
      planningProposals: [...input.planningProposals],
      cycles: [...input.cycles],
      gaps: [...input.snapshot.gaps],
      currentBaselines: latestCycle?.baselines ?? [],
      latestAfterMetrics: latestCycle?.afterMetrics ?? [],
      implementedCount: acceptedCycles.length + input.planningProposals.filter((item) => item.state === 'completed').length,
      rejectedCount: rejectedCycles.length + input.planningProposals.filter((item) => item.state === 'rejected').length,
      regressionsDetected,
      capabilitiesGained: acceptedCycles.map((item) => item.title),
      outstandingWeaknesses: [
        ...input.snapshot.gaps.filter((item) => item.status !== 'closed' && item.status !== 'rejected').map((item) => item.title),
        ...input.cycles.filter((item) => item.state === 'proposed' || item.state === 'failed').map((item) => item.title),
      ],
      recommendedNextIteration: input.planningProposals.find((item) => item.state === 'proposed')?.title
        ?? input.cycles.find((item) => item.state === 'proposed')?.title,
    },
    awareness: {
      orgContext: input.orgContext,
      lastReview: input.planningReviews[0],
      strategicObjectives,
      stalledOrUnassigned,
      knowledgeGaps,
      conflicts: input.orgContext?.conflicts ?? [],
    },
  };
}
