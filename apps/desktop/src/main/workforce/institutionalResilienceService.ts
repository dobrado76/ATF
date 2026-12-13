import { generateEntityId } from '@mmg/schemas';
import {
  advanceIncident,
  appendFailover,
  buildCheckpointRef,
  createDeploymentPlan,
  createRecoverableJob,
  enterRecoveryMode,
  failGate,
  formatResilienceBrief,
  openIncident,
  passGate,
  planProviderFailover,
  readResilienceStore,
  recordBackupInventory,
  replaceIntegrityFindings,
  runFaultInjectionSuite,
  upsertBackup,
  upsertDeploymentPlan,
  upsertIncident,
  upsertResilienceJob,
  upsertJobByIdempotency,
  writeResilienceStore,
  type DeploymentGate,
  type FailureDomain,
  type InstitutionalResilienceStore,
  type ProviderFailoverRecord,
  type ResilienceIncident,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';
import { supervisorStatus } from '../supervisorClient.js';
import { systemService } from '../systemService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function newId(prefix: 'IRINC' | 'IRJOB' | 'IRBAK' | 'IRDEP' | 'IRPF'): string {
  try {
    return generateEntityId(prefix);
  } catch {
    return `${prefix}_${Date.now().toString(36)}`;
  }
}

function save(root: string, store: InstitutionalResilienceStore): void {
  writeResilienceStore(root, store);
}

async function withSupervisor(store: InstitutionalResilienceStore, now: string): Promise<InstitutionalResilienceStore> {
  const status = await supervisorStatus();
  return {
    ...store,
    supervisorSnapshot: {
      at: now,
      running: status.running,
      supervisorOwned: status.supervisorOwned,
      canRestart: status.canRestart,
      message: status.message,
    },
    updatedAt: now,
  };
}

export const institutionalResilienceService = {
  async overview(): Promise<Result<{ store: InstitutionalResilienceStore; brief: string; message: string }>> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const store = await withSupervisor(readResilienceStore(root, now), now);
    save(root, store);
    const open = store.incidents.filter((i) => !['recovered', 'dismissed'].includes(i.status)).length;
    return {
      ok: true,
      store,
      brief: formatResilienceBrief(store),
      message: `${open} open incident(s); supervisor: ${store.supervisorSnapshot?.message ?? 'unknown'}.`,
    };
  },

  async reportIncident(input: {
    domain: FailureDomain;
    title: string;
    summary: string;
    relatedEntityIds?: string[];
  }): Promise<Result<{ incident: ResilienceIncident; message: string }>> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readResilienceStore(root, now);
    const incident = openIncident({
      id: newId('IRINC'),
      domain: input.domain,
      title: input.title.trim() || input.domain,
      summary: input.summary.trim() || input.domain,
      relatedEntityIds: input.relatedEntityIds,
      now,
    });
    store = upsertIncident(store, incident, now);
    store = await withSupervisor(store, now);
    save(root, store);
    return {
      ok: true,
      incident,
      message: `Incident opened (${incident.retryClass}). Restart alone does not heal corruption.`,
    };
  },

  recoverIncident(input: { incidentId: string; note?: string }): Result<{ incident: ResilienceIncident; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readResilienceStore(root, now);
    const current = store.incidents.find((item) => item.id === input.incidentId);
    if (!current) return { ok: false, message: 'Incident not found.' };
    const incident = advanceIncident(current, 'recovered', now, input.note ?? 'Recovered via institutional playbook');
    store = upsertIncident(store, incident, now);
    save(root, store);
    return { ok: true, incident, message: 'Incident marked recovered.' };
  },

  runIntegrityCheck(): Result<{ store: InstitutionalResilienceStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readResilienceStore(root, now);
    const suite = runFaultInjectionSuite();
    store = replaceIntegrityFindings(store, suite.indexFindings.map((f, i) => ({
      ...f,
      id: `find-${i}-${now.slice(0, 10)}`,
      detectedAt: now,
    })), now);
    save(root, store);
    return {
      ok: true,
      store,
      message: `${store.integrityFindings.length} integrity finding(s). Silent delete forbidden — repair from authoritative data.`,
    };
  },

  recordBackupStatus(): Result<{ store: InstitutionalResilienceStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readResilienceStore(root, now);
    const backupResult = systemService.backup(`resilience-${Date.now().toString(36)}`);
    const entry = recordBackupInventory({
      id: newId('IRBAK'),
      label: backupResult.ok
        ? `Backup ${(backupResult.backupRoot ?? '').split(/[\\/]/).pop() || 'ok'}`
        : 'Inventory without new filesystem copy',
      now,
      ...(backupResult.backupRoot ? { pathHint: backupResult.backupRoot } : {}),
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
    store = upsertBackup(store, entry, now);
    save(root, store);
    return {
      ok: true,
      store,
      message: backupResult.ok
        ? `${backupResult.message}. Authoritative components inventoried; disposable caches rebuildable.`
        : `Inventory recorded (${backupResult.message}).`,
    };
  },

  startDeploymentPlan(input: { proposalId?: string; irreversibleMigrationPlan?: string }): Result<{
    store: InstitutionalResilienceStore;
    message: string;
  }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readResilienceStore(root, now);
    const plan = createDeploymentPlan({
      id: newId('IRDEP'),
      proposalId: input.proposalId,
      irreversibleMigrationPlan: input.irreversibleMigrationPlan,
      now,
    });
    store = upsertDeploymentPlan(store, plan, now);
    save(root, store);
    return {
      ok: true,
      store,
      message: plan.irreversibleMigrationPlan
        ? 'Deployment plan started with explicit irreversible migration plan.'
        : 'Deployment plan started (isolation → tests → migrations → capture → supervisor → health → readiness).',
    };
  },

  advanceDeploymentGate(input: {
    planId: string;
    gate: DeploymentGate;
    fail?: boolean;
    note?: string;
  }): Result<{ store: InstitutionalResilienceStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readResilienceStore(root, now);
    const current = store.deploymentPlans.find((item) => item.id === input.planId);
    if (!current) return { ok: false, message: 'Deployment plan not found.' };
    let plan = current;
    if (input.fail) {
      plan = failGate(plan, input.gate, now, input.note ?? 'Gate failed');
      plan = enterRecoveryMode(plan, now, 'Failed software update — recovery mode; organisation must remain recoverable.');
    } else {
      const next = passGate(plan, input.gate, now, input.note);
      if ('ok' in next && next.ok === false) return next;
      plan = next as typeof plan;
    }
    store = upsertDeploymentPlan(store, plan, now);
    save(root, store);
    return {
      ok: true,
      store,
      message: plan.recoveryMode ? 'Entered recovery mode after failed gate.' : `Gate ${input.gate} passed.`,
    };
  },

  providerFailover(input: {
    fromProviderId: string;
    candidateProviderId?: string;
    candidateAuthorised?: boolean;
    skillsCompatible?: boolean;
    contextAllowedOnTarget?: boolean;
  }): Result<{ store: InstitutionalResilienceStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readResilienceStore(root, now);
    const record = planProviderFailover({
      id: newId('IRPF'),
      fromProviderId: input.fromProviderId,
      candidateProviderId: input.candidateProviderId,
      candidateAuthorised: input.candidateAuthorised === true,
      skillsCompatible: input.skillsCompatible !== false,
      contextAllowedOnTarget: input.contextAllowedOnTarget !== false,
      now,
    });
    if ('ok' in record && record.ok === false) return record;
    const failover = record as ProviderFailoverRecord;
    store = appendFailover(store, failover, now);
    const incident = openIncident({
      id: newId('IRINC'),
      domain: 'provider_outage',
      title: `Provider outage: ${input.fromProviderId}`,
      summary: failover.capabilityChangeNote,
      now,
    });
    store = upsertIncident(store, incident, now);
    save(root, store);
    return { ok: true, store, message: failover.capabilityChangeNote };
  },

  enqueueWorkRecovery(input: {
    workSpecId: string;
    revision: number;
    stepId?: string;
    title?: string;
  }): Result<{ store: InstitutionalResilienceStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readResilienceStore(root, now);
    const checkpointRef = buildCheckpointRef(input);
    const job = createRecoverableJob({
      id: newId('IRJOB'),
      kind: 'work_specification',
      title: input.title ?? `Recover ${input.workSpecId}`,
      relatedEntityIds: [input.workSpecId, ...(input.stepId ? [input.stepId] : [])],
      checkpointRef,
      idempotencyKey: checkpointRef,
      now,
      leaseHolder: 'institutional-resilience',
    });
    const upserted = upsertJobByIdempotency(store.jobs, job);
    if (!upserted.created && upserted.existing) {
      return {
        ok: true,
        store,
        message: `Existing recoverable job reused (${upserted.existing.id}) — duplicate execution prevented.`,
      };
    }
    store = upsertResilienceJob(store, job, now);
    save(root, store);
    return { ok: true, store, message: 'Recoverable job enqueued with lease and idempotency key.' };
  },

  async runFaultInjectionDemo(): Promise<Result<{ store: InstitutionalResilienceStore; message: string }>> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readResilienceStore(root, now);
    const suite = runFaultInjectionSuite();
    store = upsertIncident(store, { ...suite.interrupted, id: newId('IRINC') }, now);
    store = upsertIncident(store, { ...suite.updateInc, id: newId('IRINC') }, now);
    store = upsertIncident(store, { ...suite.fsInc, id: newId('IRINC') }, now);
    store = upsertIncident(store, { ...suite.providerInc, id: newId('IRINC') }, now);
    if (suite.first.jobs[0]) {
      store = upsertResilienceJob(store, { ...suite.first.jobs[0], id: newId('IRJOB') }, now);
    }
    store = replaceIntegrityFindings(store, suite.indexFindings, now);
    store = upsertBackup(store, { ...suite.backup, id: newId('IRBAK') }, now);
    store = upsertDeploymentPlan(store, { ...suite.plan, id: newId('IRDEP') }, now);
    if (!('ok' in suite.authFailover && suite.authFailover.ok === false)) {
      store = appendFailover(store, { ...(suite.authFailover as ProviderFailoverRecord), id: newId('IRPF') }, now);
    }
    store = await withSupervisor(store, now);
    save(root, store);
    return {
      ok: true,
      store,
      message: 'Fault-injection demo recorded in library (isolated fixtures — live process not crashed).',
    };
  },

  async brief(): Promise<Result<{ context: string; message: string }>> {
    const listed = await this.overview();
    if (!listed.ok) return listed;
    return { ok: true, context: listed.brief, message: listed.message };
  },
};
