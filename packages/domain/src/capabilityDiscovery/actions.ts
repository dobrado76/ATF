import { matchAffordances } from './affordances.js';
import { ORGANISATIONAL_CAPABILITY_CATALOGUE, catalogueById } from './catalogue.js';
import { prepareCapabilityComposition, prepareCapabilityGapReport, coverageMap } from './compose.js';
import { discoverCapabilities } from './discover.js';
import { blockersFor, readinessFor } from './readiness.js';

export function listOrganisationalCapabilities() {
  return {
    ok: true as const,
    capabilities: ORGANISATIONAL_CAPABILITY_CATALOGUE.map((c) => ({
      id: c.id,
      name: c.name,
      domain: c.domain,
      implementationStatus: c.implementationStatus,
      configurationStatus: c.configurationStatus,
      executableOperations: c.operations.filter((o) => o.executable).length,
      readiness: readinessFor(c),
    })),
    coverage: coverageMap(),
    honesty:
      'Universal catalogue over Capability Graph — not a second registry. Planned capabilities are visible but non-executable. Discovery does not grant authority.',
  };
}

export function getOrganisationalCapability(id: string) {
  const cap = catalogueById(id);
  if (!cap) return { ok: false as const, message: `Capability not found: ${id}` };
  return {
    ok: true as const,
    capability: cap,
    readiness: readinessFor(cap),
    blockers: blockersFor(cap),
  };
}

export function searchOrganisationalCapabilities(objective: string) {
  const discoveries = discoverCapabilities(objective, 12);
  const affordances = matchAffordances(objective, 8);
  const byAttention = {
    execute: discoveries.filter((d) => d.attention === 'execute'),
    prepare_for_approval: discoveries.filter((d) => d.attention === 'prepare_for_approval'),
    keep_under_consideration: discoveries.filter((d) => d.attention === 'keep_under_consideration'),
  };
  const lines = discoveries.slice(0, 8).map((d) => {
    const flag = d.executableNow ? 'executable' : 'not-executable';
    return `- [${d.attention}] ${d.id} (${d.score}) ${d.name} — ${flag}; ${d.why.slice(0, 3).join('; ')}`;
  });
  return {
    ok: true as const,
    objective,
    discoveries,
    affordances,
    byAttention,
    answer: discoveries.length
      ? `Capability discovery for “${objective.slice(0, 120)}”:\n${lines.join('\n')}\n\nAttention tiers: execute = standing authority; prepare_for_approval = HITL; keep_under_consideration = do not interrupt unless asked. Discovery ≠ permission.`
      : 'No matching capabilities. Empty results are reported plainly — do not invent modules.',
    honesty: 'Module names were not required in the objective. Planned ops stay non-executable.',
  };
}

export function analyseCapabilityReadiness(capabilityId: string) {
  const cap = catalogueById(capabilityId);
  if (!cap) return { ok: false as const, message: `Capability not found: ${capabilityId}` };
  return {
    ok: true as const,
    capabilityId,
    readiness: readinessFor(cap),
    blockers: blockersFor(cap),
    operations: cap.operations,
    honesty: 'Readiness dimensions are distinct — described ≠ implemented ≠ configured ≠ authorised.',
  };
}

export function listCapabilityAffordances(eventText: string) {
  return {
    ok: true as const,
    eventText,
    affordances: matchAffordances(eventText, 10),
    honesty: 'Affordances are opportunities, not execution permission.',
  };
}

export function prepareCapabilityCompositionAction(objective: string) {
  return { ok: true as const, ...prepareCapabilityComposition(objective) };
}

export function prepareCapabilityGapReportAction(objective: string) {
  return { ok: true as const, ...prepareCapabilityGapReport(objective) };
}
