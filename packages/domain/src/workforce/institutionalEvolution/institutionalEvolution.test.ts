import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { appendContinuity, assertHistoricalIntegrity, makeContinuityEvent } from './continuity.js';
import { institutionalEvolutionFixtures } from './fixtures.js';
import {
  attachReadiness,
  completeHandoff,
  interruptHandoff,
  resumeInterruptedHandoff,
  startHandoff,
} from './handoff.js';
import { describeEmployeeRetirement, describeModelReplacement, identitySeparationRules } from './identities.js';
import { decideEvolutionProposal, signalToProposal } from './proposals.js';
import { readEvolutionStore, upsertHandoff, upsertPlan, writeEvolutionStore } from './records.js';
import { employeeRetirementOp, guardAgainstOrphans, modelReplacementOp } from './restructure.js';
import { activateBackup } from './succession.js';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('institutional evolution & succession', () => {
  const fx = institutionalEvolutionFixtures();

  it('keeps identity layers distinct for model replacement and employee retirement', () => {
    expect(identitySeparationRules().length).toBeGreaterThanOrEqual(6);
    expect(describeModelReplacement({
      employeeId: fx.primaryId,
      previousModelId: 'old-model',
      nextModelId: 'new-model',
    })).toMatch(/Employee identity unchanged/);
    expect(describeEmployeeRetirement({
      employeeId: fx.primaryId,
      positionId: fx.positionId,
    })).toMatch(/position .* remains/i);
  });

  it('verifies readiness, blocks permission mismatches, and completes critical handoff with evidence', () => {
    expect(fx.readyBackup.ready).toBe(true);
    expect(fx.unready.ready).toBe(false);
    expect(fx.unready.checks.some((c) => !c.passed && c.id.startsWith('permission'))).toBe(true);

    let pack = attachReadiness(fx.handoff, fx.readyBackup, fx.now);
    const started = startHandoff(pack, fx.now);
    expect('ok' in started && started.ok === false).toBe(false);
    pack = started as typeof pack;

    const interrupted = interruptHandoff(pack, fx.now, 'MCC restart');
    expect(interrupted.status).toBe('interrupted');
    const resumed = resumeInterruptedHandoff(interrupted, fx.now);
    expect('ok' in resumed && resumed.ok === false).toBe(false);
    pack = resumed as typeof pack;

    const done = completeHandoff(pack, fx.now);
    expect('ok' in done && done.ok === false).toBe(false);
    expect((done as typeof pack).status).toBe('completed');
    expect(pack.refs.some((r) => r.kind === 'context_seed')).toBe(true);
    expect(pack.summary).not.toMatch(/transcript|conversation dump/i);
  });

  it('activates backup and preserves continuity history integrity', () => {
    const activated = activateBackup(fx.plan, fx.backupId, fx.now);
    expect('ok' in activated && activated.ok === false).toBe(false);
    const plan = activated as typeof fx.plan;
    expect(plan.primaryEmployeeId).toBe(fx.backupId);

    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-evol-'));
    roots.push(root);
    let store = readEvolutionStore(root, fx.now);
    store = upsertPlan(store, plan, fx.now);
    store = upsertHandoff(store, fx.handoff, fx.now);
    store = appendContinuity(store, makeContinuityEvent({
      id: 'CONT_1',
      at: fx.now,
      kind: 'backup_activated',
      positionId: fx.positionId,
      employeeId: fx.backupId,
      relatedEmployeeId: fx.primaryId,
      note: 'Backup activated after primary interruption',
      sourceRefs: ['task-critical-1'],
    }));
    writeEvolutionStore(root, store);
    const loaded = readEvolutionStore(root, fx.now);
    expect(loaded.successionPlans[0]?.primaryEmployeeId).toBe(fx.backupId);
    expect(assertHistoricalIntegrity(loaded.continuity).ok).toBe(true);
    expect(loaded.continuity[0]?.employeeId).toBe(fx.backupId);
  });

  it('guards orphans, requires approval for evolution, and maps model/employee ops', () => {
    const proposal = signalToProposal({
      id: 'EVOL_1',
      now: fx.now,
      signal: {
        ...fx.signals[0]!,
        workforceOps: [employeeRetirementOp(fx.primaryId)],
        protectAssignmentIds: [],
      },
    });
    const orphanGuard = guardAgainstOrphans({
      proposal,
      activeAssignments: [{ assignmentId: 'task-critical-1', employeeId: fx.primaryId, title: 'Finish auth' }],
    });
    expect(orphanGuard.ok).toBe(false);

    const protectedProposal = {
      ...proposal,
      protectAssignmentIds: ['task-critical-1'],
      workforceOps: [modelReplacementOp(fx.primaryId, 'copilot', 'gpt-y')],
    };
    expect(guardAgainstOrphans({
      proposal: protectedProposal,
      activeAssignments: [{ assignmentId: 'task-critical-1', employeeId: fx.primaryId, title: 'Finish auth' }],
    }).ok).toBe(true);

    const rejected = decideEvolutionProposal(proposal, 'reject', fx.now, '');
    expect('ok' in rejected && rejected.ok === false).toBe(true);
    const approved = decideEvolutionProposal(proposal, 'approve', fx.now);
    expect('ok' in approved && approved.ok === false).toBe(false);
    expect((approved as typeof proposal).status).toBe('approved');
  });
});
