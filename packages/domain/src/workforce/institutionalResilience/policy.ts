import type { ResiliencePolicy } from './types.js';

export function defaultResiliencePolicy(): ResiliencePolicy {
  return {
    faultInjectionLiveForbidden: true,
    restartDoesNotHealCorruption: true,
    silentDeleteForbidden: true,
    cachesNotAuthoritative: true,
    autoFailoverRequiresAuthorisation: true,
    maxOpenIncidents: 100,
  };
}

export function normaliseResiliencePolicy(raw: Partial<ResiliencePolicy> | undefined): ResiliencePolicy {
  const base = defaultResiliencePolicy();
  if (!raw || typeof raw !== 'object') return base;
  const max = typeof raw.maxOpenIncidents === 'number' && Number.isFinite(raw.maxOpenIncidents)
    ? Math.min(500, Math.max(10, Math.round(raw.maxOpenIncidents)))
    : base.maxOpenIncidents;
  return {
    faultInjectionLiveForbidden: true,
    restartDoesNotHealCorruption: true,
    silentDeleteForbidden: true,
    cachesNotAuthoritative: true,
    autoFailoverRequiresAuthorisation: true,
    maxOpenIncidents: max,
  };
}

/** Authoritative library components that backups must cover. */
export const AUTHORITATIVE_BACKUP_COMPONENTS = [
  'library_metadata',
  'configuration_manifest',
  'context_seed_manifests',
  'skill_assignments',
  'work_specifications',
  'decision_approval_history',
  'organisation_chart',
  'product_evolution',
  'model_intelligence',
] as const;

export const DISPOSABLE_CACHES = [
  'entity_index',
  'context_seed_index',
  'snapshot_cache',
  'generated_catalogue',
] as const;
