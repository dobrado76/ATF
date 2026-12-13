import { ORGANISATIONAL_CAPABILITY_CATALOGUE, catalogueById } from './catalogue.js';
import { discoverCapabilities } from './discover.js';
import { blockersFor, readinessFor } from './readiness.js';
import type { CapabilityComposition, CapabilityGapReport } from './types.js';

function compositionId(objective: string): string {
  let hash = 0;
  for (let i = 0; i < objective.length; i += 1) hash = ((hash << 5) - hash + objective.charCodeAt(i)) | 0;
  return `comp-${Math.abs(hash).toString(36)}`;
}

export function prepareCapabilityComposition(objective: string): CapabilityComposition {
  const discovered = discoverCapabilities(objective, 10);
  const steps = discovered.slice(0, 7).map((d) => {
    const desc = catalogueById(d.id);
    const role = d.attention === 'execute'
      ? 'Execute or prepare within standing authority'
      : d.attention === 'prepare_for_approval'
        ? 'Prepare for HITL'
        : 'Keep under consideration';
    return {
      capabilityId: d.id,
      role: `${role}${desc ? ` — ${desc.name}` : ''}`,
      attention: d.attention,
    };
  });
  const executableSteps = steps.filter((s) => s.attention === 'execute').length;
  const blockedSteps = discovered.filter((d) => !d.executableNow).length;
  return {
    id: compositionId(objective),
    title: `Plan for: ${objective.slice(0, 80)}`,
    objective,
    steps,
    executableSteps,
    blockedSteps,
    honesty:
      'Composition is a discovery plan for the Work Engine — not automatic execution. Public/financial steps stay prepare_for_approval. Planned capabilities remain non-executable.',
  };
}

export function prepareCapabilityGapReport(objective: string): CapabilityGapReport {
  const discovered = discoverCapabilities(objective, 15);
  const missing = discovered.filter((d) => !d.readiness.implemented).map((d) => d.id);
  const partial = discovered.filter((d) => d.readiness.implemented && !d.executableNow).map((d) => d.id);
  const alternatives = discovered.filter((d) => d.executableNow).map((d) => d.id);
  return {
    objective,
    missing,
    partial,
    alternatives,
    proposal: missing.length
      ? `Product Evolution candidate: implement or configure ${missing.slice(0, 3).join(', ')} if material after composing alternatives ${alternatives.slice(0, 3).join(', ') || '(none)'}.`
      : 'No capability gap detected among top discoveries; prefer composing existing capabilities before new development.',
    honesty: 'Gap reports do not fabricate tools. Prefer composition before proposing new systems.',
  };
}

export function coverageMap() {
  return ORGANISATIONAL_CAPABILITY_CATALOGUE.map((c) => ({
    id: c.id,
    name: c.name,
    domain: c.domain,
    implementationStatus: c.implementationStatus,
    configurationStatus: c.configurationStatus,
    readiness: readinessFor(c),
    blockers: blockersFor(c),
    executableOperations: c.operations.filter((o) => o.executable).length,
  }));
}
