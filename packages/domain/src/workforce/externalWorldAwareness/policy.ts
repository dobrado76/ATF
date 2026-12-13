import type { MonitoringPolicy, WatchInterest } from './types.js';

export function defaultMonitoringPolicy(): MonitoringPolicy {
  return {
    scheduledMonitoringEnabled: false,
    defaultFrequencyMinutes: 1440,
    inferenceBudgetUsdPerDay: 0,
    networkRequestsPerHour: 30,
    semanticMonitoringDefault: false,
    autoApplyForbidden: true,
    requireConfirmationForCostlyWatches: true,
  };
}

export function normaliseMonitoringPolicy(raw: Partial<MonitoringPolicy> | undefined): MonitoringPolicy {
  const base = defaultMonitoringPolicy();
  if (!raw || typeof raw !== 'object') return base;
  return {
    scheduledMonitoringEnabled: raw.scheduledMonitoringEnabled === true,
    defaultFrequencyMinutes: clamp(raw.defaultFrequencyMinutes, base.defaultFrequencyMinutes, 15, 60 * 24 * 30),
    inferenceBudgetUsdPerDay: clamp(raw.inferenceBudgetUsdPerDay, base.inferenceBudgetUsdPerDay, 0, 100),
    networkRequestsPerHour: clamp(raw.networkRequestsPerHour, base.networkRequestsPerHour, 1, 500),
    semanticMonitoringDefault: false,
    autoApplyForbidden: true,
    requireConfirmationForCostlyWatches: true,
  };
}

function clamp(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/** Costly semantic watches need explicit confirmation. */
export function enableCostlyWatch(
  interest: WatchInterest,
  now: string,
): WatchInterest | { ok: false; message: string } {
  if (interest.semanticMonitoringEnabled && interest.confirmedCostlyAt) {
    return { ...interest, enabled: true, updatedAt: now };
  }
  return {
    ...interest,
    enabled: true,
    semanticMonitoringEnabled: true,
    confirmedCostlyAt: now,
    updatedAt: now,
  };
}

export function suggestInterestsFromOrganisation(input: {
  now: string;
  objectiveTitles: string[];
  capabilityTitles: string[];
  preferredModelIds: string[];
}): Array<Omit<WatchInterest, 'id'>> {
  const suggestions: Array<Omit<WatchInterest, 'id'>> = [];
  if (input.preferredModelIds.length || /model|llm|ai/i.test(input.capabilityTitles.join(' '))) {
    suggestions.push({
      title: 'AI models and providers',
      kind: 'ai_models_providers',
      keywords: [...input.preferredModelIds.slice(0, 4), 'model', 'pricing', 'deprecat'],
      suggested: true,
      enabled: false,
      semanticMonitoringEnabled: false,
      relatedObjectiveIds: [],
      relatedCapabilityIds: [],
      createdAt: input.now,
      updatedAt: input.now,
      notes: 'Suggested from model configuration / AI capabilities — confirm before costly monitoring.',
    });
  }
  if (/security|auth|crypto/i.test([...input.objectiveTitles, ...input.capabilityTitles].join(' '))) {
    suggestions.push({
      title: 'Security advisories',
      kind: 'security_advisories',
      keywords: ['CVE', 'advisory', 'vulnerability', 'security'],
      suggested: true,
      enabled: false,
      semanticMonitoringEnabled: false,
      relatedObjectiveIds: [],
      relatedCapabilityIds: [],
      createdAt: input.now,
      updatedAt: input.now,
    });
  }
  for (const objective of input.objectiveTitles.slice(0, 3)) {
    suggestions.push({
      title: `Developments related to: ${objective}`,
      kind: 'custom',
      keywords: objective.split(/\s+/).filter((w) => w.length > 3).slice(0, 5),
      suggested: true,
      enabled: false,
      semanticMonitoringEnabled: false,
      relatedObjectiveIds: [],
      relatedCapabilityIds: [],
      createdAt: input.now,
      updatedAt: input.now,
      notes: 'Derived from organisational objective — not auto-enabled.',
    });
  }
  return suggestions;
}
