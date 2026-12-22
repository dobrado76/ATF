import { buildHandoffPackage } from './handoff.js';
import { verifySuccessorReadiness } from './readiness.js';
import { discoverEvolutionSignals } from './proposals.js';
import { createSuccessionPlan } from './succession.js';

const NOW = '2026-11-14T23:00:00.000Z';

/** Synthetic org for succession/evolution tests. */
export function institutionalEvolutionFixtures() {
  const positionId = 'pos-eng';
  const primaryId = 'emp-eng-a';
  const backupId = 'emp-eng-b';
  const unreliableId = 'emp-eng-flaky';

  const plan = createSuccessionPlan({
    id: 'SUCC_fixture',
    positionId,
    title: 'Software Engineer succession',
    now: NOW,
    primaryEmployeeId: primaryId,
    backups: [
      { employeeId: backupId, role: 'backup' },
      { employeeId: 'emp-eng-c', role: 'alternate' },
    ],
    requiredCapabilities: ['code', 'tests'],
    criticalAssignmentIds: ['task-critical-1'],
    criticalWorkSpecIds: ['WSPEC_fixture'],
    handoffRequirements: undefined,
    replacementCriteria: undefined,
  });

  const handoff = buildHandoffPackage({
    id: 'HAND_fixture',
    positionId,
    fromEmployeeId: primaryId,
    toEmployeeId: backupId,
    now: NOW,
    successionPlanId: plan.id,
    source: {
      assignments: [{ id: 'task-critical-1', title: 'Finish auth module' }],
      openDecisions: [{ id: 'dec-1', title: 'Use JWT vs session' }],
      blockers: [{ id: 'blk-1', title: 'Missing staging credentials' }],
      contextSeedRefs: [{ id: 'seed-eng', title: 'Engineering norms' }],
      operationalMemoryRefs: [{ id: 'mem-1', title: 'Auth spike notes' }],
      recentDeliverables: [{ id: 'del-1', title: 'PR #42 draft' }],
      requiredSkills: ['work-execution'],
      tools: ['git', 'copilot'],
      permissions: ['prepare_draft'],
      pendingApprovals: [{ id: 'appr-1', title: 'Merge policy exception' }],
      workSpecId: 'WSPEC_fixture',
      workStepId: 'WSTEP_impl',
    },
  });

  const readyBackup = verifySuccessorReadiness({
    now: NOW,
    successor: {
      employeeId: backupId,
      status: 'active',
      preferredProviderId: 'copilot',
      preferredModelId: 'gpt-x',
      standingAuthority: ['prepare_draft'],
      allowedCapabilities: ['code', 'tests'],
      skillIds: ['work-execution'],
      toolAccess: ['git', 'copilot'],
      knowledgeScope: { organization: true },
    },
    requirements: {
      requiredCapabilities: ['code', 'tests'],
      requiredSkills: ['work-execution'],
      requiredTools: ['git'],
      requiredPermissions: ['prepare_draft'],
      requireRuntime: true,
      capabilityTestPassedIds: ['caprun-backup-1'],
      critical: true,
    },
  });

  const unready = verifySuccessorReadiness({
    now: NOW,
    successor: {
      employeeId: 'emp-writer',
      status: 'active',
      standingAuthority: [],
      allowedCapabilities: ['write'],
    },
    requirements: {
      requiredCapabilities: ['code'],
      requiredSkills: ['work-execution'],
      requiredTools: ['git'],
      requiredPermissions: ['prepare_draft'],
      requireRuntime: true,
      critical: true,
      capabilityTestPassedIds: [],
    },
  });

  const signals = discoverEvolutionSignals({
    singlePointsOfFailure: [{ title: 'PDF export', onlyProviderId: primaryId, capabilityId: 'cap-pdf' }],
    overloaded: [{ employeeId: primaryId, title: 'Engineer A', openAssignments: 6 }],
    redundantPairs: [{ a: primaryId, b: backupId, overlap: 3 }],
    repeatedFailures: [{ employeeId: unreliableId, title: 'Flaky eng', failureCount: 3 }],
    unreliableConfigs: [{ employeeId: unreliableId, title: 'Flaky eng', issue: 'Preferred model retired' }],
  });

  return {
    now: NOW,
    positionId,
    primaryId,
    backupId,
    unreliableId,
    plan,
    handoff,
    readyBackup,
    unready,
    signals,
  };
}
