import type { DeploymentGate, DeploymentRecoveryPlan } from './types.js';

export const DEPLOYMENT_GATES: DeploymentGate[] = [
  'build_isolation',
  'run_tests',
  'verify_migrations',
  'capture_recoverable_state',
  'deploy_via_supervisor',
  'health_checks',
  'operational_readiness',
  'rollback_or_recovery_mode',
];

export function createDeploymentPlan(input: {
  id: string;
  proposalId?: string;
  now: string;
  irreversibleMigrationPlan?: string;
}): DeploymentRecoveryPlan {
  return {
    id: input.id,
    ...(input.proposalId ? { proposalId: input.proposalId } : {}),
    gates: DEPLOYMENT_GATES.map((gate) => ({ gate, status: 'pending' as const })),
    ...(input.irreversibleMigrationPlan ? { irreversibleMigrationPlan: input.irreversibleMigrationPlan } : {}),
    rollbackAvailable: !input.irreversibleMigrationPlan,
    recoveryMode: false,
    updatedAt: input.now,
  };
}

export function passGate(
  plan: DeploymentRecoveryPlan,
  gate: DeploymentGate,
  now: string,
  note?: string,
): DeploymentRecoveryPlan | { ok: false; message: string } {
  const idx = plan.gates.findIndex((item) => item.gate === gate);
  if (idx < 0) return { ok: false, message: 'Unknown gate.' };
  // Prior gates must be passed or skipped
  for (let i = 0; i < idx; i += 1) {
    const prior = plan.gates[i]!;
    if (prior.status !== 'passed' && prior.status !== 'skipped') {
      return { ok: false, message: `Gate ${prior.gate} must pass before ${gate}.` };
    }
  }
  const gates = plan.gates.map((item, i) => (
    i === idx ? { ...item, status: 'passed' as const, ...(note ? { note } : {}) } : item
  ));
  return { ...plan, gates, updatedAt: now };
}

export function failGate(
  plan: DeploymentRecoveryPlan,
  gate: DeploymentGate,
  now: string,
  note: string,
): DeploymentRecoveryPlan {
  const gates = plan.gates.map((item) => (
    item.gate === gate ? { ...item, status: 'failed' as const, note } : item
  ));
  return {
    ...plan,
    gates,
    recoveryMode: true,
    updatedAt: now,
  };
}

/**
 * Failed software update must not leave the organisation irrecoverably broken.
 */
export function enterRecoveryMode(
  plan: DeploymentRecoveryPlan,
  now: string,
  reason: string,
): DeploymentRecoveryPlan {
  return {
    ...plan,
    recoveryMode: true,
    updatedAt: now,
    gates: plan.gates.map((item) => (
      item.gate === 'rollback_or_recovery_mode'
        ? { ...item, status: 'passed' as const, note: reason }
        : item
    )),
  };
}

export function deploymentHealthy(plan: DeploymentRecoveryPlan): boolean {
  if (plan.recoveryMode) return false;
  return plan.gates.every((g) => g.gate === 'rollback_or_recovery_mode' || g.status === 'passed' || g.status === 'skipped');
}
