/**
 * Universal Capability Discovery (I43) — discovery layer over Capability Graph.
 * Not a second registry. Discovery ≠ authority.
 */

export type ImplementationStatus =
  | 'verified'
  | 'implemented_unverified'
  | 'partial'
  | 'planned'
  | 'blocked';

export type ConfigurationStatus = 'configured' | 'unconfigured' | 'not_applicable' | 'unknown';

/** Attention tiers — high awareness, selective interruption. */
export type AttentionTier = 'execute' | 'prepare_for_approval' | 'keep_under_consideration';

export type ReadinessDimensions = {
  described: true;
  implemented: boolean;
  configured: boolean;
  accessible: boolean;
  healthy: boolean;
  tested: boolean;
  competencyVerified: boolean;
  authorisedForRequest: boolean;
};

export type CapabilityDiscoveryDescriptor = {
  id: string;
  name: string;
  version: string;
  domain: string;
  subdomain?: string;
  summary: string;
  purpose: string;
  owningModule: string;
  /** Links into Capability Graph ids when present. */
  capabilityGraphIds: string[];
  intents: string[];
  triggers: string[];
  negativeExamples: string[];
  operations: Array<{ id: string; title: string; executable: boolean; toolHints: string[] }>;
  dependencies: string[];
  authorityNotes: string[];
  implementationStatus: ImplementationStatus;
  configurationStatus: ConfigurationStatus;
  composedWith: string[];
  relatedCapabilities: string[];
  evidenceNotes: string[];
};

export type DiscoveredCapability = {
  id: string;
  name: string;
  domain: string;
  score: number;
  why: string[];
  readiness: ReadinessDimensions;
  attention: AttentionTier;
  executableNow: boolean;
  blockers: string[];
  nextStep: string;
};

export type AffordanceMatch = {
  id: string;
  eventHint: string;
  capabilityId: string;
  benefit: string;
  attention: AttentionTier;
  urgency: 'low' | 'medium' | 'high';
};

export type CapabilityComposition = {
  id: string;
  title: string;
  objective: string;
  steps: Array<{ capabilityId: string; role: string; attention: AttentionTier }>;
  executableSteps: number;
  blockedSteps: number;
  honesty: string;
};

export type CapabilityGapReport = {
  objective: string;
  missing: string[];
  partial: string[];
  alternatives: string[];
  proposal: string;
  honesty: string;
};
