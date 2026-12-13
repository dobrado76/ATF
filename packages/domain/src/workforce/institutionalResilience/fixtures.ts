import { recordBackupInventory } from './backupInventory.js';
import { classifyFailure } from './classify.js';
import {
  createDeploymentPlan,
  enterRecoveryMode,
  failGate,
  passGate,
} from './deployment.js';
import {
  advanceIncident,
  buildCheckpointRef,
  createRecoverableJob,
  openIncident,
  upsertJobByIdempotency,
} from './durability.js';
import { runIntegrityProbe } from './integrity.js';
import { planProviderFailover } from './provider.js';
import type { FailureDomain } from './types.js';

const NOW = '2026-11-14T22:00:00.000Z';

/**
 * Controlled fault-injection scenarios in an isolated fixture environment.
 * Never deliberately crash the user's live MCC instance.
 */
export function institutionalResilienceFixtures() {
  return {
    now: NOW,
    domains: [
      'renderer_crash',
      'main_process_crash',
      'supervisor_crash',
      'database_failure',
      'network_disconnection',
      'provider_outage',
      'model_timeout',
      'tool_failure',
      'agent_session_loss',
      'interrupted_assignment',
      'incomplete_filesystem_operation',
      'corrupted_retrieval_index',
      'invalid_software_update',
      'broken_dependency',
      'interrupted_deployment',
    ] as FailureDomain[],
  };
}

export function runFaultInjectionSuite() {
  const fx = institutionalResilienceFixtures();
  const classifications = fx.domains.map((domain) => ({ domain, ...classifyFailure(domain) }));

  // Restart during delegation
  const interrupted = openIncident({
    id: 'inc-delegate',
    domain: 'interrupted_assignment',
    title: 'Restart during delegation',
    summary: 'Process stopped while a step was delegated.',
    relatedEntityIds: ['WSPEC-1', 'step-2'],
    now: fx.now,
  });
  const checkpoint = buildCheckpointRef({ workSpecId: 'WSPEC-1', revision: 3, stepId: 'step-2' });
  let jobs = [] as ReturnType<typeof createRecoverableJob>[];
  const job1 = createRecoverableJob({
    id: 'job-1',
    kind: 'work_specification',
    title: 'Resume delegated work',
    relatedIncidentIds: [interrupted.id],
    relatedEntityIds: ['WSPEC-1'],
    checkpointRef: checkpoint,
    idempotencyKey: checkpoint,
    now: fx.now,
    leaseHolder: 'work-engine',
  });
  const first = upsertJobByIdempotency(jobs, job1);
  jobs = first.jobs;
  const duplicate = upsertJobByIdempotency(jobs, { ...job1, id: 'job-dup' });
  const recoveredInc = advanceIncident(interrupted, 'recovered', fx.now, 'Idempotent resume; no duplicate task');

  // Crash during file write
  const fsInc = openIncident({
    id: 'inc-fs',
    domain: 'incomplete_filesystem_operation',
    title: 'Crash during file write',
    summary: 'Atomic write interrupted before rename.',
    now: fx.now,
  });

  // Provider timeout / outage
  const providerInc = openIncident({
    id: 'inc-provider',
    domain: 'provider_outage',
    title: 'Provider timeout',
    summary: 'Preferred model provider timed out.',
    now: fx.now,
  });
  const unauthFailover = planProviderFailover({
    id: 'pf-deny',
    fromProviderId: 'openai',
    candidateProviderId: 'shadow-vendor',
    candidateAuthorised: false,
    skillsCompatible: true,
    contextAllowedOnTarget: true,
    now: fx.now,
  });
  const authFailover = planProviderFailover({
    id: 'pf-ok',
    fromProviderId: 'openai',
    candidateProviderId: 'local-lmstudio',
    candidateAuthorised: true,
    skillsCompatible: true,
    contextAllowedOnTarget: true,
    now: fx.now,
  });

  // Broken index
  const indexFindings = runIntegrityProbe({
    now: fx.now,
    assignmentLinks: [
      { taskId: 'task-orphan', workSpecId: 'WSPEC-missing', workStepId: 's1' },
      { taskId: 'task-partial', workSpecId: 'WSPEC-1' },
    ],
    workSpecIds: ['WSPEC-1'],
    libraryResourcePaths: ['workforce/organization.json'],
    missingResourcePaths: ['workforce/skills/missing-skill/SKILL.md'],
    contextSeedDeps: [{ seedId: 'seed-a', dependsOn: 'seed-b', present: false }],
    indexHealthy: false,
    checkpoints: [{ ref: checkpoint, valid: false }],
    imports: [{ id: 'imp-1', complete: false }],
    deployments: [{ id: 'dep-1', finished: false }],
  });

  // Interrupted / failed deployment + rollback recovery mode
  let plan = createDeploymentPlan({
    id: 'dep-plan-1',
    proposalId: 'PE-1',
    now: fx.now,
    irreversibleMigrationPlan: undefined,
  });
  const afterBuild = passGate(plan, 'build_isolation', fx.now, 'Isolated worktree');
  plan = 'ok' in afterBuild && afterBuild.ok === false ? plan : afterBuild as typeof plan;
  const afterTests = passGate(plan, 'run_tests', fx.now);
  plan = 'ok' in afterTests && afterTests.ok === false ? plan : afterTests as typeof plan;
  plan = failGate(plan, 'verify_migrations', fx.now, 'Migration verification failed');
  plan = enterRecoveryMode(plan, fx.now, 'Failed update — recovery mode; rollback available');

  // Application rollback path via invalid software update incident
  const updateInc = openIncident({
    id: 'inc-update',
    domain: 'invalid_software_update',
    title: 'Failed deployment health check',
    summary: 'Update did not pass operational readiness.',
    now: fx.now,
  });

  // Offline recovery backup inventory
  const backup = recordBackupInventory({
    id: 'bak-1',
    label: 'Fixture consistent snapshot',
    now: fx.now,
    pathHint: '/tmp/mcc-fixture-backup',
    presentComponents: [
      'library_metadata',
      'configuration_manifest',
      'context_seed_manifests',
      'skill_assignments',
      'work_specifications',
      'decision_approval_history',
      'organisation_chart',
      'product_evolution',
      'model_intelligence',
    ],
  });

  const incompleteBackup = recordBackupInventory({
    id: 'bak-2',
    label: 'Cache-only (bad)',
    now: fx.now,
    presentComponents: ['library_metadata'],
  });

  return {
    fx,
    classifications,
    interrupted,
    recoveredInc,
    first,
    duplicate,
    fsInc,
    providerInc,
    unauthFailover,
    authFailover,
    indexFindings,
    plan,
    updateInc,
    backup,
    incompleteBackup,
  };
}
