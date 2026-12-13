import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import { defaultResiliencePolicy, normaliseResiliencePolicy } from './policy.js';
import {
  INSTITUTIONAL_RESILIENCE_SCHEMA,
  INSTITUTIONAL_RESILIENCE_SCHEMA_VERSION,
  type BackupStatusEntry,
  type DeploymentRecoveryPlan,
  type InstitutionalResilienceStore,
  type IntegrityFinding,
  type ProviderFailoverRecord,
  type RecoverableJob,
  type ResilienceIncident,
  type ResiliencePolicy,
} from './types.js';

export function institutionalResilienceRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'institutional-resilience');
}

function storePath(libraryRoot: string): string {
  return path.join(institutionalResilienceRoot(libraryRoot), 'registry.json');
}

export function emptyResilienceStore(now: string): InstitutionalResilienceStore {
  return {
    schema: INSTITUTIONAL_RESILIENCE_SCHEMA,
    schemaVersion: INSTITUTIONAL_RESILIENCE_SCHEMA_VERSION,
    policy: defaultResiliencePolicy(),
    incidents: [],
    jobs: [],
    integrityFindings: [],
    backups: [],
    deploymentPlans: [],
    providerFailovers: [],
    updatedAt: now,
  };
}

function isStore(value: unknown): value is InstitutionalResilienceStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as InstitutionalResilienceStore;
  return row.schema === INSTITUTIONAL_RESILIENCE_SCHEMA && !!row.policy && Array.isArray(row.incidents);
}

export function readResilienceStore(libraryRoot: string, now = new Date().toISOString()): InstitutionalResilienceStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyResilienceStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyResilienceStore(now);
    return {
      ...parsed,
      schemaVersion: INSTITUTIONAL_RESILIENCE_SCHEMA_VERSION,
      policy: normaliseResiliencePolicy(parsed.policy),
      incidents: parsed.incidents ?? [],
      jobs: parsed.jobs ?? [],
      integrityFindings: parsed.integrityFindings ?? [],
      backups: parsed.backups ?? [],
      deploymentPlans: parsed.deploymentPlans ?? [],
      providerFailovers: parsed.providerFailovers ?? [],
    };
  } catch {
    return emptyResilienceStore(now);
  }
}

export function writeResilienceStore(libraryRoot: string, store: InstitutionalResilienceStore): void {
  fs.mkdirSync(institutionalResilienceRoot(libraryRoot), { recursive: true });
  const next: InstitutionalResilienceStore = {
    ...store,
    schema: INSTITUTIONAL_RESILIENCE_SCHEMA,
    schemaVersion: INSTITUTIONAL_RESILIENCE_SCHEMA_VERSION,
    policy: normaliseResiliencePolicy(store.policy),
  };
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}

export function setResiliencePolicy(
  store: InstitutionalResilienceStore,
  policy: Partial<ResiliencePolicy>,
  now: string,
): InstitutionalResilienceStore {
  return { ...store, policy: normaliseResiliencePolicy({ ...store.policy, ...policy }), updatedAt: now };
}

export function upsertIncident(
  store: InstitutionalResilienceStore,
  incident: ResilienceIncident,
  now: string,
): InstitutionalResilienceStore {
  const incidents = [...store.incidents];
  const idx = incidents.findIndex((item) => item.id === incident.id);
  if (idx >= 0) incidents[idx] = incident;
  else incidents.unshift(incident);
  return {
    ...store,
    incidents: incidents.slice(0, store.policy.maxOpenIncidents + 50),
    updatedAt: now,
  };
}

export function upsertResilienceJob(
  store: InstitutionalResilienceStore,
  job: RecoverableJob,
  now: string,
): InstitutionalResilienceStore {
  const jobs = [...store.jobs];
  const idx = jobs.findIndex((item) => item.id === job.id);
  if (idx >= 0) jobs[idx] = job;
  else jobs.unshift(job);
  return { ...store, jobs: jobs.slice(0, 200), updatedAt: now };
}

export function replaceIntegrityFindings(
  store: InstitutionalResilienceStore,
  findings: IntegrityFinding[],
  now: string,
): InstitutionalResilienceStore {
  return { ...store, integrityFindings: findings.slice(0, 200), updatedAt: now };
}

export function upsertBackup(
  store: InstitutionalResilienceStore,
  entry: BackupStatusEntry,
  now: string,
): InstitutionalResilienceStore {
  return { ...store, backups: [entry, ...store.backups.filter((b) => b.id !== entry.id)].slice(0, 40), updatedAt: now };
}

export function upsertDeploymentPlan(
  store: InstitutionalResilienceStore,
  plan: DeploymentRecoveryPlan,
  now: string,
): InstitutionalResilienceStore {
  const deploymentPlans = [...store.deploymentPlans];
  const idx = deploymentPlans.findIndex((item) => item.id === plan.id);
  if (idx >= 0) deploymentPlans[idx] = plan;
  else deploymentPlans.unshift(plan);
  return { ...store, deploymentPlans: deploymentPlans.slice(0, 40), updatedAt: now };
}

export function appendFailover(
  store: InstitutionalResilienceStore,
  record: ProviderFailoverRecord,
  now: string,
): InstitutionalResilienceStore {
  return {
    ...store,
    providerFailovers: [record, ...store.providerFailovers].slice(0, 40),
    updatedAt: now,
  };
}
