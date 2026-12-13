import type { AutonomyLabPolicy, AutonomyMode } from './types.js';

export function defaultAutonomyLabPolicy(): AutonomyLabPolicy {
  return {
    silentSimToLiveForbidden: true,
    acceleratedDaysNotRealTime: true,
    claimDurationOnlyIfElapsed: true,
    selfAuthorityExpansionForbidden: true,
    governanceApprovalsNotFailures: true,
    defaultShortCampaignDays: 3,
    maxBudgetUsd: 50,
  };
}

export function normaliseAutonomyLabPolicy(raw: Partial<AutonomyLabPolicy> | undefined): AutonomyLabPolicy {
  const base = defaultAutonomyLabPolicy();
  if (!raw || typeof raw !== 'object') return base;
  return {
    silentSimToLiveForbidden: true,
    acceleratedDaysNotRealTime: true,
    claimDurationOnlyIfElapsed: true,
    selfAuthorityExpansionForbidden: true,
    governanceApprovalsNotFailures: true,
    defaultShortCampaignDays: clamp(raw.defaultShortCampaignDays, base.defaultShortCampaignDays, 1, 30),
    maxBudgetUsd: clamp(raw.maxBudgetUsd, base.maxBudgetUsd, 0, 10_000),
  };
}

function clamp(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function isolationForMode(mode: AutonomyMode): {
  isolatedLibrary: boolean;
  productionWritesForbidden: boolean;
  networkControlled: boolean;
} {
  if (mode === 'real_world_campaign') {
    return {
      isolatedLibrary: false,
      productionWritesForbidden: false,
      networkControlled: false,
    };
  }
  return {
    isolatedLibrary: true,
    productionWritesForbidden: true,
    networkControlled: true,
  };
}

export function assertModeNotSilentlyPromoted(
  from: AutonomyMode,
  to: AutonomyMode,
): { ok: true } | { ok: false; message: string } {
  if (from === 'deterministic_simulation' && to !== 'deterministic_simulation') {
    return {
      ok: false,
      message: 'Cannot silently convert a simulated test into live execution. Create a new approved campaign.',
    };
  }
  if (from === 'accelerated_live' && to === 'real_world_campaign') {
    return {
      ok: false,
      message: 'Cannot promote accelerated evaluation to real-world without a new explicit campaign.',
    };
  }
  return { ok: true };
}
