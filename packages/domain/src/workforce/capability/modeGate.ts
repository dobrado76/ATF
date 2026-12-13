import type { CapabilityBudget, CapabilityMode } from './types.js';

export type ModeRequest = {
  requested: CapabilityMode;
  /** Live runs require an explicit confirm flag from UI or CLI. */
  confirmLive?: boolean;
  /** E2E / app sandbox: live only when the sandbox live override is on. */
  liveEnvironmentAllowed?: boolean;
  budget?: CapabilityBudget;
  estimatedCostUsd?: number;
  costKnown?: boolean;
};

export type ModeDecision =
  | { ok: true; mode: CapabilityMode }
  | { ok: false; message: string };

/**
 * Simulated never upgrades to live. Live never starts without confirmLive.
 * A missing cost estimate is allowed only when the caller disclosed costUnknown.
 */
export function decideCapabilityMode(input: ModeRequest): ModeDecision {
  if (input.requested === 'simulated') {
    return { ok: true, mode: 'simulated' };
  }
  if (input.confirmLive !== true) {
    return { ok: false, message: 'Live capability tests require an explicit confirmation. Simulated mode was not substituted.' };
  }
  if (input.liveEnvironmentAllowed === false) {
    return { ok: false, message: 'Live capability tests are blocked in this environment (sandbox or policy).' };
  }
  const maxTotal = input.budget?.maxTotalUsd;
  if (typeof maxTotal === 'number' && input.costKnown !== false && typeof input.estimatedCostUsd === 'number' && input.estimatedCostUsd > maxTotal) {
    return { ok: false, message: `Estimated cost ${input.estimatedCostUsd} exceeds max total budget ${maxTotal}.` };
  }
  return { ok: true, mode: 'live' };
}

export function summariseRunCounts(outcomes: readonly string[]): {
  passed: number;
  failed: number;
  blocked: number;
  unsupported: number;
  inconclusive: number;
  notRun: number;
} {
  const counts = { passed: 0, failed: 0, blocked: 0, unsupported: 0, inconclusive: 0, notRun: 0 };
  for (const outcome of outcomes) {
    if (outcome === 'passed') counts.passed += 1;
    else if (outcome === 'failed') counts.failed += 1;
    else if (outcome === 'blocked') counts.blocked += 1;
    else if (outcome === 'unsupported') counts.unsupported += 1;
    else if (outcome === 'inconclusive') counts.inconclusive += 1;
    else counts.notRun += 1;
  }
  return counts;
}
