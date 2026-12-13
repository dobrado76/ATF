import type { ProviderFailoverRecord } from './types.js';

/**
 * When an AI provider fails: preserve work, classify, check authorised fallbacks,
 * preserve skills/context, resume within policy, report capability change.
 * Do not silently transfer sensitive information to an unauthorised provider.
 */
export function planProviderFailover(input: {
  id: string;
  fromProviderId: string;
  candidateProviderId?: string;
  candidateAuthorised: boolean;
  skillsCompatible: boolean;
  contextAllowedOnTarget: boolean;
  now: string;
}): ProviderFailoverRecord | { ok: false; message: string } {
  if (input.candidateProviderId && !input.candidateAuthorised) {
    return {
      ok: false,
      message: 'Fallback provider lacks authorisation — sensitive context must not transfer silently.',
    };
  }
  if (input.candidateProviderId && !input.skillsCompatible) {
    return {
      ok: false,
      message: 'Fallback runtime missing required skills — preserve work and report capability change.',
    };
  }
  if (input.candidateProviderId && !input.contextAllowedOnTarget) {
    return {
      ok: false,
      message: 'Context scope not authorised on fallback provider.',
    };
  }
  return {
    id: input.id,
    fromProviderId: input.fromProviderId,
    ...(input.candidateProviderId ? { toProviderId: input.candidateProviderId } : {}),
    authorised: Boolean(input.candidateProviderId && input.candidateAuthorised),
    workPreserved: true,
    skillsPreserved: input.skillsCompatible || !input.candidateProviderId,
    contextPreserved: true,
    capabilityChangeNote: input.candidateProviderId
      ? `Failover ${input.fromProviderId} → ${input.candidateProviderId} within policy.`
      : `Provider ${input.fromProviderId} outage — work preserved; no authorised fallback.`,
    at: input.now,
  };
}
