import { describe, expect, it } from 'vitest';
import { capabilityTask } from './catalog.js';
import { contractForTemplate, defaultCapabilityContracts } from './contracts.js';
import { decideCapabilityMode, summariseRunCounts } from './modeGate.js';
import { runSimulatedCheck, runSimulatedEmployee } from './simulatedRunner.js';
import { validateTaskOutput } from './validators.js';

describe('capability contracts', () => {
  it('covers every built-in template with at least one check', () => {
    const contracts = defaultCapabilityContracts();
    expect(contracts.length).toBeGreaterThan(5);
    expect(contractForTemplate('chief_of_staff').checks[0]?.taskId).toBe('cos-route-assignment');
    expect(contractForTemplate('nope').id).toBe('contract-generic');
  });
});

describe('capability mode gate', () => {
  it('never upgrades simulated to live', () => {
    expect(decideCapabilityMode({ requested: 'simulated', confirmLive: true })).toEqual({ ok: true, mode: 'simulated' });
  });

  it('refuses live without explicit confirmation', () => {
    const decision = decideCapabilityMode({ requested: 'live' });
    expect(decision.ok).toBe(false);
    if (!decision.ok) expect(decision.message).toMatch(/explicit confirmation/i);
  });

  it('refuses live when the environment forbids it', () => {
    const decision = decideCapabilityMode({ requested: 'live', confirmLive: true, liveEnvironmentAllowed: false });
    expect(decision.ok).toBe(false);
  });

  it('allows live when confirmed and within budget', () => {
    expect(decideCapabilityMode({
      requested: 'live',
      confirmLive: true,
      liveEnvironmentAllowed: true,
      budget: { maxTotalUsd: 1 },
      estimatedCostUsd: 0.2,
      costKnown: true,
    })).toEqual({ ok: true, mode: 'live' });
  });
});

describe('capability validators', () => {
  it('requires phrases and word bounds on the writer task', () => {
    const task = capabilityTask('writer-release-note')!;
    const short = validateTaskOutput({ task, artefactText: 'Harborlight Desk 1.2.0 calendar' });
    expect(short.some((item) => !item.ok)).toBe(true);
  });
});

describe('simulated runner', () => {
  it('passes CoS routing when an assignee is supplied', () => {
    const result = runSimulatedCheck({
      employee: {
        id: 'cos',
        title: 'Chief of Staff',
        templateKey: 'chief_of_staff',
        allowedCapabilities: ['plan', 'delegate', 'review'],
      },
      checkId: 'cos-delegate',
      routeAssigneeId: 'eng',
    });
    expect(result.outcome).toBe('passed');
    expect(result.costUsd).toBe(0);
  });

  it('blocks when required capabilities are missing', () => {
    const result = runSimulatedCheck({
      employee: {
        id: 'writer',
        title: 'Writing Partner',
        templateKey: 'writing_partner',
        allowedCapabilities: ['research'],
      },
      checkId: 'writer-note',
    });
    expect(result.outcome).toBe('blocked');
  });

  it('summarises an employee run without counting not_run as passed', () => {
    const run = runSimulatedEmployee({
      runId: 'run-1',
      employee: {
        id: 'advisor',
        title: 'Advisor',
        templateKey: 'advisor',
        allowedCapabilities: ['review', 'research'],
      },
    });
    expect(run.mode).toBe('simulated');
    expect(run.passed).toBeGreaterThan(0);
    expect(run.notRun).toBe(0);
    expect(summariseRunCounts(['passed', 'blocked']).blocked).toBe(1);
  });
});
