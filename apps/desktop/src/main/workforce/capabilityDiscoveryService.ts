import {
  analyseCapabilityReadiness,
  getOrganisationalCapability,
  listCapabilityAffordances,
  listOrganisationalCapabilities,
  prepareCapabilityCompositionAction,
  prepareCapabilityGapReportAction,
  searchOrganisationalCapabilities,
} from '@mmg/domain/capabilityDiscovery';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

export const capabilityDiscoveryService = {
  capabilities(): Result<{
    discoveryReady: true;
    secondRegistry: false;
    honesty: string;
  }> {
    return {
      ok: true,
      discoveryReady: true,
      secondRegistry: false,
      honesty:
        'Universal Capability Discovery layers metadata on the Capability Graph. Discovery ≠ authority. Attention tiers: execute / prepare_for_approval / keep_under_consideration.',
    };
  },

  list(): Result<Record<string, unknown>> {
    return { ...listOrganisationalCapabilities() , ok: true as const };
  },

  get(capabilityId: string): Result<Record<string, unknown>> {
    const got = getOrganisationalCapability(capabilityId);
    if (!got.ok) return got;
    return { ...got , ok: true as const };
  },

  search(objective: string): Result<Record<string, unknown>> {
    return { ...searchOrganisationalCapabilities(objective) , ok: true as const };
  },

  analyseReadiness(capabilityId: string): Result<Record<string, unknown>> {
    const got = analyseCapabilityReadiness(capabilityId);
    if (!got.ok) return got;
    return { ...got , ok: true as const };
  },

  listAffordances(eventText: string): Result<Record<string, unknown>> {
    return { ...listCapabilityAffordances(eventText) , ok: true as const };
  },

  prepareComposition(objective: string): Result<Record<string, unknown>> {
    return { ...prepareCapabilityCompositionAction(objective) , ok: true as const };
  },

  prepareGap(objective: string): Result<Record<string, unknown>> {
    return { ...prepareCapabilityGapReportAction(objective) , ok: true as const };
  },
};
