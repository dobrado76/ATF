import type { SuccessionCandidate, SuccessionPlan } from './types.js';

export function createSuccessionPlan(input: {
  id: string;
  positionId: string;
  title: string;
  now: string;
  primaryEmployeeId?: string;
  backups?: SuccessionCandidate[];
  requiredCapabilities?: string[];
  criticalAssignmentIds?: string[];
  criticalWorkSpecIds?: string[];
  handoffRequirements?: string[];
  replacementCriteria?: string[];
}): SuccessionPlan {
  return {
    id: input.id,
    positionId: input.positionId,
    title: input.title.trim() || `Succession: ${input.positionId}`,
    ...(input.primaryEmployeeId ? { primaryEmployeeId: input.primaryEmployeeId } : {}),
    backups: input.backups ?? [],
    requiredCapabilities: input.requiredCapabilities ?? [],
    criticalAssignmentIds: input.criticalAssignmentIds ?? [],
    criticalWorkSpecIds: input.criticalWorkSpecIds ?? [],
    handoffRequirements: input.handoffRequirements ?? [
      'Current assignments',
      'Open decisions',
      'Known blockers',
      'Relevant Context Seeds (refs only)',
      'Operational memory refs',
      'Recent deliverables',
      'Required skills and tools',
      'Permissions',
      'Pending approvals',
    ],
    replacementCriteria: input.replacementCriteria ?? [
      'Required capabilities verified',
      'Runtime and tool access ready',
      'Knowledge permissions adequate',
      'Execution authority appropriate',
    ],
    status: 'active',
    createdAt: input.now,
    updatedAt: input.now,
  };
}

export function upsertSuccessionPlan(plans: SuccessionPlan[], plan: SuccessionPlan): SuccessionPlan[] {
  const idx = plans.findIndex((item) => item.id === plan.id || (item.positionId === plan.positionId && item.status === 'active'));
  if (idx < 0) return [plan, ...plans];
  const next = [...plans];
  next[idx] = { ...plan, createdAt: plans[idx]!.createdAt, updatedAt: plan.updatedAt };
  return next;
}

export function activateBackup(plan: SuccessionPlan, backupEmployeeId: string, now: string): SuccessionPlan | { ok: false; message: string } {
  const candidate = plan.backups.find((item) => item.employeeId === backupEmployeeId);
  if (!candidate) return { ok: false, message: 'Backup employee is not on this succession plan.' };
  const previousPrimary = plan.primaryEmployeeId;
  const backups = plan.backups
    .filter((item) => item.employeeId !== backupEmployeeId)
    .map((item) => (item.role === 'primary' ? { ...item, role: 'backup' as const } : item));
  if (previousPrimary && previousPrimary !== backupEmployeeId) {
    backups.unshift({ employeeId: previousPrimary, role: 'backup', notes: 'Previous primary after backup activation' });
  }
  return {
    ...plan,
    primaryEmployeeId: backupEmployeeId,
    backups: [{ employeeId: backupEmployeeId, role: 'primary', notes: candidate.notes }, ...backups.filter((b) => b.employeeId !== backupEmployeeId)],
    updatedAt: now,
  };
}

export function planForPosition(plans: SuccessionPlan[], positionId: string): SuccessionPlan | undefined {
  return plans.find((item) => item.positionId === positionId && item.status === 'active')
    ?? plans.find((item) => item.positionId === positionId);
}
