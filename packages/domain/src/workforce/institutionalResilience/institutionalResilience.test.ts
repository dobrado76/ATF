import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runFaultInjectionSuite } from './fixtures.js';
import { defaultResiliencePolicy } from './policy.js';
import {
  readResilienceStore,
  replaceIntegrityFindings,
  upsertBackup,
  upsertDeploymentPlan,
  upsertIncident,
  upsertResilienceJob,
  writeResilienceStore,
} from './records.js';

describe('institutional resilience', () => {
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
  });

  it('classifies all failure domains and prevents duplicate resume jobs', () => {
    const suite = runFaultInjectionSuite();
    expect(suite.classifications).toHaveLength(15);
    expect(suite.classifications.every((c) => c.retryClass && c.recoveryActions.length)).toBe(true);
    expect(suite.duplicate.created).toBe(false);
    expect(suite.first.created).toBe(true);
    expect(suite.recoveredInc.status).toBe('recovered');
    expect(suite.fsInc.restartInsufficient).toBe(true);
  });

  it('blocks unauthorised provider failover and preserves work on authorised path', () => {
    const suite = runFaultInjectionSuite();
    expect('ok' in suite.unauthFailover && suite.unauthFailover.ok === false).toBe(true);
    expect('ok' in suite.authFailover && suite.authFailover.ok === false).toBe(false);
    const ok = suite.authFailover as { workPreserved: true; authorised: boolean };
    expect(ok.workPreserved).toBe(true);
    expect(ok.authorised).toBe(true);
  });

  it('surfaces integrity findings without silent delete and enters deployment recovery mode', () => {
    const suite = runFaultInjectionSuite();
    expect(suite.indexFindings.some((f) => f.kind === 'index_corruption')).toBe(true);
    expect(suite.indexFindings.some((f) => f.kind === 'orphaned_assignment')).toBe(true);
    expect(suite.indexFindings.every((f) => f.silentDeleteForbidden)).toBe(true);
    expect(suite.plan.recoveryMode).toBe(true);
    expect(suite.plan.rollbackAvailable).toBe(true);
    expect(suite.updateInc.domain).toBe('invalid_software_update');
    expect(suite.backup.consistent).toBe(true);
    expect(suite.incompleteBackup.consistent).toBe(false);
    expect(suite.backup.disposableExcluded.length).toBeGreaterThan(0);
  });

  it('persists registry with immutable safety policy flags', () => {
    const suite = runFaultInjectionSuite();
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-resilience-'));
    roots.push(root);
    let store = readResilienceStore(root, suite.fx.now);
    store = upsertIncident(store, suite.interrupted, suite.fx.now);
    store = upsertResilienceJob(store, suite.first.jobs[0]!, suite.fx.now);
    store = replaceIntegrityFindings(store, suite.indexFindings, suite.fx.now);
    store = upsertBackup(store, suite.backup, suite.fx.now);
    store = upsertDeploymentPlan(store, suite.plan, suite.fx.now);
    writeResilienceStore(root, store);

    const loaded = readResilienceStore(root, suite.fx.now);
    expect(loaded.policy).toMatchObject(defaultResiliencePolicy());
    expect(loaded.policy.faultInjectionLiveForbidden).toBe(true);
    expect(loaded.incidents[0]?.id).toBe(suite.interrupted.id);
    expect(loaded.deploymentPlans[0]?.recoveryMode).toBe(true);
    expect(fs.existsSync(path.join(root, 'workforce', 'institutional-resilience', 'registry.json'))).toBe(true);
  });
});
