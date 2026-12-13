import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import type { AutonomyAction, AutonomyLevel, AutonomyPolicyStore } from './types.js';

const RANK: Record<AutonomyLevel, number> = {
  monitor_only: 0,
  draft_proposals: 1,
  research_prepare: 2,
  execute_approved: 3,
  escalate_high_risk: 4,
};

const REQUIRED_RANK: Record<AutonomyAction, number> = {
  monitor: 0,
  draft_proposal: 1,
  research_prepare: 2,
  execute_approved: 3,
  high_risk_change: 4,
};

export const AUTONOMY_LEVEL_LABELS: Record<AutonomyLevel, string> = {
  monitor_only: 'Read-only monitoring',
  draft_proposals: 'Draft proposals',
  research_prepare: 'Research & preparation',
  execute_approved: 'Execute approved assignments',
  escalate_high_risk: 'Escalate high-risk changes',
};

export function autonomyPoliciesPath(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'autonomy-policies.json');
}

export function readAutonomyPolicies(libraryRoot: string): AutonomyPolicyStore {
  const file = autonomyPoliciesPath(libraryRoot);
  if (!fs.existsSync(file)) return { defaultLevel: 'execute_approved', entries: [] };
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as AutonomyPolicyStore;
    if (!parsed || !Array.isArray(parsed.entries)) return { defaultLevel: 'execute_approved', entries: [] };
    return {
      defaultLevel: parsed.defaultLevel ?? 'execute_approved',
      entries: parsed.entries,
    };
  } catch {
    return { defaultLevel: 'execute_approved', entries: [] };
  }
}

export function writeAutonomyPolicies(libraryRoot: string, store: AutonomyPolicyStore): AutonomyPolicyStore {
  const file = autonomyPoliciesPath(libraryRoot);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeAtomic(file, Buffer.from(`${JSON.stringify(store, null, 2)}\n`, 'utf8'));
  return store;
}

export function effectiveAutonomyLevel(store: AutonomyPolicyStore, employeeId: string): AutonomyLevel {
  return store.entries.find((item) => item.employeeId === employeeId)?.level ?? store.defaultLevel;
}

export function setAutonomyPolicy(
  store: AutonomyPolicyStore,
  input: { employeeId: string; level: AutonomyLevel; updatedBy?: string; at?: string; allowPrivilegeExpansion?: boolean },
): { ok: true; store: AutonomyPolicyStore } | { ok: false; message: string } {
  const current = effectiveAutonomyLevel(store, input.employeeId);
  if (RANK[input.level] > RANK[current] && !input.allowPrivilegeExpansion) {
    return {
      ok: false,
      message: 'Autonomy privileges cannot expand automatically. Confirm explicitly as human principal.',
    };
  }
  const at = input.at ?? new Date().toISOString();
  const nextEntries = [
    ...store.entries.filter((item) => item.employeeId !== input.employeeId),
    { employeeId: input.employeeId, level: input.level, updatedAt: at, ...(input.updatedBy ? { updatedBy: input.updatedBy } : {}) },
  ];
  return { ok: true, store: { ...store, entries: nextEntries } };
}

export function enforceAutonomyPolicy(input: {
  store: AutonomyPolicyStore;
  employeeId: string;
  action: AutonomyAction;
  isApprovedAssignment?: boolean;
  highRiskEscalated?: boolean;
}): { ok: true } | { ok: false; message: string } {
  const level = effectiveAutonomyLevel(input.store, input.employeeId);
  if (input.action === 'execute_approved' && !input.isApprovedAssignment) {
    return { ok: false, message: 'Cannot execute an assignment that has not been approved.' };
  }
  if (input.action === 'high_risk_change') {
    if (!input.highRiskEscalated) {
      return { ok: false, message: 'High-risk changes must be escalated to the human principal for approval.' };
    }
    return { ok: true };
  }
  if (RANK[level] < REQUIRED_RANK[input.action]) {
    return {
      ok: false,
      message: `Autonomy policy “${AUTONOMY_LEVEL_LABELS[level]}” blocks “${input.action}” for ${input.employeeId}.`,
    };
  }
  return { ok: true };
}
