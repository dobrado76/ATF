/**
 * Client/server/schema compatibility — independent version axes.
 * Update labels must follow evidence, not version inequality alone.
 */

export type UpdateClassification = 'optional' | 'recommended' | 'required' | 'unsupported';

export type CompatibilityOutcome =
  | 'compatible'
  | 'compatible_limited'
  | 'update_recommended'
  | 'update_required_for_operations'
  | 'fully_incompatible';

export type VersionAxes = {
  clientVersion: string;
  serverVersion: string;
  apiProtocolVersion: string;
  librarySchemaVersion: string;
};

export type CompatibilityRange = {
  /** Inclusive semver-ish lower bound for the peer. */
  min?: string;
  /** Inclusive upper bound when known. */
  max?: string;
};

export type ReleaseCompatibilityInput = {
  installed: VersionAxes;
  available?: Partial<VersionAxes> & { clientVersion: string };
  /** Server-advertised supported client protocol range. */
  supportedApiProtocols?: CompatibilityRange;
  /** Library schema the client understands. */
  clientSupportsLibrarySchema?: CompatibilityRange;
  /** Verified security advisory requiring update regardless of schema. */
  criticalSecurityUpdate?: boolean;
  /** Human-readable security reason when criticalSecurityUpdate is set. */
  securityReason?: string;
  breakingProtocol?: boolean;
  additiveOnlyServerChange?: boolean;
};

export type ReleaseCompatibilityResult = {
  classification: UpdateClassification;
  outcome: CompatibilityOutcome;
  reasons: string[];
  axes: VersionAxes;
  availableClientVersion?: string;
};
