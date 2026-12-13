import { createHash } from 'node:crypto';
import type { PlanningProposal } from './types.js';

const REQUIRED: Array<keyof PlanningProposal> = [
  'whyThisAction',
  'whyNow',
  'strategicObjective',
  'problemOrOpportunity',
  'expectedBenefit',
  'ifNotDone',
  'alreadyBeingDone',
  'verificationPlan',
  'acceptanceCriteria',
  'proposedNextAction',
];

export function planningFingerprint(seed: string): string {
  return createHash('sha256').update(seed.trim().toLowerCase()).digest('hex').slice(0, 16);
}

export function qualityGate(proposal: Pick<PlanningProposal, typeof REQUIRED[number] | 'evidence' | 'recommendedEmployeeId' | 'recommendedPositionId' | 'title'>): {
  ok: true;
} | { ok: false; missing: string[] } {
  const missing: string[] = [];
  for (const key of REQUIRED) {
    const value = proposal[key];
    if (typeof value !== 'string' || !value.trim()) missing.push(key);
  }
  if (!proposal.evidence?.length) missing.push('evidence');
  if (!proposal.recommendedEmployeeId && !proposal.recommendedPositionId) missing.push('recommendedEmployeeId|recommendedPositionId');
  if (!proposal.title?.trim()) missing.push('title');
  return missing.length ? { ok: false, missing } : { ok: true };
}

export function isDuplicateFingerprint(
  fingerprint: string,
  open: readonly { fingerprint: string; state: string }[],
): boolean {
  const blocking = new Set(['draft', 'under_review', 'proposed', 'approved', 'executing']);
  return open.some((item) => item.fingerprint === fingerprint && blocking.has(item.state));
}

export function matchesPriorRejection(
  fingerprint: string,
  prior: readonly { fingerprint: string; state: string; rejectionReason?: string }[],
): { rejected: true; reason?: string } | { rejected: false } {
  const hit = prior.find((item) => item.fingerprint === fingerprint && item.state === 'rejected');
  return hit ? { rejected: true, reason: hit.rejectionReason } : { rejected: false };
}
