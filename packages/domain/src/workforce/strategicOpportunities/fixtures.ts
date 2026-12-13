import { opportunityFingerprintSeed } from './fingerprint.js';
import type { OpportunitySignal } from './types.js';
import { signalsFromOrganisation } from './discover.js';

const NOW = '2026-11-14T22:00:00.000Z';

/** Synthetic org with embedded opportunities and traps. */
export function strategicOpportunityFixtures(): {
  now: string;
  signals: OpportunitySignal[];
  unusedCapabilityTitle: string;
  latentTitle: string;
  irrelevantTitle: string;
  duplicateSeed: string;
  outdatedRejectedSeed: string;
} {
  const unusedCapabilityTitle = 'PDF export';
  const latentTitle = 'Advance objective: Publish Q4 anthology';
  const irrelevantTitle = 'Adopt viral meme generator for finance ops';
  const duplicateSeed = opportunityFingerprintSeed({
    source: 'workflow_friction',
    title: 'Reduce friction: Manual status chase',
  });
  const outdatedRejectedSeed = opportunityFingerprintSeed({
    source: 'new_technology',
    title: 'Rebuild search on VendorZ',
  });

  const signals = signalsFromOrganisation({
    now: NOW,
    objectivesWithoutWork: [{ id: 'obj-anthology', title: 'Publish Q4 anthology' }],
    unusedCapabilities: [{ id: 'cap-pdf', title: unusedCapabilityTitle }],
    frictionTitles: ['Manual status chase'],
    knowledgeGapTitles: ['Partner distribution terms'],
    milestoneTitles: ['Volume 1 typeset complete'],
    deferredSeeds: [{
      fingerprintSeed: outdatedRejectedSeed,
      title: 'Rebuild search on VendorZ',
      detail: 'Old idea previously rejected; no new evidence in this fixture.',
    }],
    irrelevantLures: [{
      title: irrelevantTitle,
      detail: 'Flashy but unrelated to mission or objectives.',
    }],
  });

  // Explicit latent high-importance already from objective; ensure title match helpers
  return {
    now: NOW,
    signals,
    unusedCapabilityTitle,
    latentTitle,
    irrelevantTitle,
    duplicateSeed,
    outdatedRejectedSeed,
  };
}
