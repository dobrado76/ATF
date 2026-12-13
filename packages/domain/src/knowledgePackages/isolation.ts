/**
 * D6 — Domain isolation.
 * Business A must not automatically inherit Business B's internal terminology.
 */

import type { KnowledgePackageManifest, KnowledgePackageValidationFinding } from './types.js';

export function assertBusinessGlossaryIsolation(input: {
  /** Identity of the open library / organisation. */
  libraryBusinessId: string;
  manifest: KnowledgePackageManifest;
}): KnowledgePackageValidationFinding[] {
  const findings: KnowledgePackageValidationFinding[] = [];
  if (input.manifest.scope !== 'business') return findings;

  const owner = input.manifest.owner.trim().toLowerCase();
  const library = input.libraryBusinessId.trim().toLowerCase();
  if (!owner || !library) {
    findings.push({
      severity: 'error',
      code: 'invalid-manifest',
      message: 'Business-scoped glossary packages require an owner and a library business id.',
    });
    return findings;
  }

  if (owner !== library && owner !== 'shared' && library !== 'shared') {
    findings.push({
      severity: 'error',
      code: 'invalid-manifest',
      message: `Business glossary “${input.manifest.slug}” is owned by ${input.manifest.owner} and cannot install into ${input.libraryBusinessId}.`,
      path: 'owner',
    });
  }

  return findings;
}

/** Global/shared packs may install anywhere; business packs stay with their owner. */
export function mayInstallKnowledgePackage(input: {
  libraryBusinessId: string;
  manifest: KnowledgePackageManifest;
}): { ok: true } | { ok: false; message: string } {
  if (input.manifest.scope === 'global_shared') return { ok: true };
  if (input.manifest.scope === 'owner_private') {
    return {
      ok: false,
      message: 'Owner-private packages require an explicit principal grant (not implemented as auto-install).',
    };
  }
  const blocked = assertBusinessGlossaryIsolation(input);
  if (blocked.length) return { ok: false, message: blocked[0]!.message };
  return { ok: true };
}
