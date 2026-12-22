import { describe, expect, it } from 'vitest';
import {
  applyProposal,
  authorize,
  emptySnapshot,
  reserveBudget,
  type BudgetPolicy,
  type Employee,
  type WorkforceProposal,
  type WorkforceSnapshot,
} from './engine.js';

function employee(): Employee {
  return {
    id: 'employee',
    title: 'Engineer',
    organizationId: 'org',
    positionId: 'position',
    unitId: 'unit',
    actorKind: 'virtual',
    status: 'active',
    budgetPolicyId: 'policy',
  };
}

function policy(partial: Partial<BudgetPolicy> = {}): BudgetPolicy {
  return {
    id: 'policy',
    title: 'Engineering budget',
    organizationId: 'org',
    scope: 'employee',
    scopeId: 'employee',
    monthlyLimit: 10,
    perExecutionLimit: 4,
    spent: 0,
    reserved: 0,
    ...partial,
  };
}

function proposal(snapshot: WorkforceSnapshot, state: WorkforceProposal['state'], operations: WorkforceProposal['operations']): void {
  snapshot.proposals.push({ id: 'proposal', title: 'Change', organizationId: 'org', state, operations });
}

describe('organization proposals', () => {
  it('refuses an unapproved proposal and applies an approved one', () => {
    const snapshot = emptySnapshot();
    snapshot.employees.push(employee());
    proposal(snapshot, 'awaiting_approval', [{ op: 'deactivate', employeeId: 'employee' }]);
    const refused = applyProposal(snapshot, 'proposal');
    expect(refused.ok).toBe(false);
    expect(refused.snapshot.employees[0]?.status).toBe('active');

    const approved = emptySnapshot();
    approved.employees.push(employee());
    proposal(approved, 'approved', [
      { op: 'set_provider', employeeId: 'employee', providerId: 'copilot', fallbackProviderId: 'lm_studio', modelId: 'composer' },
      { op: 'set_instructions', employeeId: 'employee', instructionsDocumentId: 'docs/role.md' },
    ]);
    const applied = applyProposal(approved, 'proposal');
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.snapshot.employees[0]?.preferredProviderId).toBe('copilot');
    expect(applied.snapshot.employees[0]?.fallbackProviderId).toBe('lm_studio');
    expect(applied.snapshot.employees[0]?.instructionsDocumentId).toBe('docs/role.md');
    expect(applied.snapshot.proposals[0]?.state).toBe('applied');
  });

  it('increases the budget matched by scope and rolls back when a later operation fails', () => {
    const snapshot = emptySnapshot();
    snapshot.policies.push(policy(), policy({ id: 'other', scope: 'unit', scopeId: 'unit', title: 'Unit' }));
    proposal(snapshot, 'approved', [{
      op: 'increase_budget',
      scope: 'employee',
      scopeId: 'employee',
      amount: 5,
      perExecutionLimit: 8,
      allowPaidFallback: true,
      allowedHighImpact: ['paid_fallback'],
    }]);
    const applied = applyProposal(snapshot, 'proposal');
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    const updated = applied.snapshot.policies.find((item) => item.id === 'policy');
    expect(updated?.monthlyLimit).toBe(15);
    expect(updated?.perExecutionLimit).toBe(8);
    expect(updated?.allowPaidFallback).toBe(true);
    expect(applied.snapshot.policies.find((item) => item.id === 'other')?.monthlyLimit).toBe(10);

    const broken = emptySnapshot();
    broken.employees.push(employee());
    broken.policies.push(policy());
    proposal(broken, 'approved', [
      { op: 'increase_budget', scope: 'employee', scopeId: 'employee', amount: 2 },
      { op: 'deactivate', employeeId: 'missing' },
    ]);
    const failed = applyProposal(broken, 'proposal');
    expect(failed.ok).toBe(false);
    expect(failed.snapshot.policies[0]?.monthlyLimit).toBe(10);
    expect(failed.snapshot.proposals[0]?.state).toBe('failed');
  });

  it('enforces the per-execution limit and requires approval for provider changes', () => {
    const snapshot = emptySnapshot();
    const person = employee();
    snapshot.employees.push(person);
    snapshot.policies.push(policy());
    expect(reserveBudget(snapshot, person, 5).ok).toBe(false);
    expect(reserveBudget(snapshot, person, 4).ok).toBe(true);
    expect(authorize({ actor: person, action: 'set_provider', policies: snapshot.policies }).ok).toBe(false);
    expect(authorize({ actor: person, action: 'set_instructions', policies: snapshot.policies }).ok).toBe(false);
  });
});
