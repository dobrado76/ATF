import type {
  CompatibilityOutcome,
  ReleaseCompatibilityInput,
  ReleaseCompatibilityResult,
  UpdateClassification,
} from './types.js';

function parseParts(version: string): number[] {
  const core = version.trim().replace(/^v/i, '').split('-')[0] ?? '';
  return core.split('.').map((p) => {
    const n = Number.parseInt(p, 10);
    return Number.isFinite(n) ? n : 0;
  });
}

/** Compare semver-ish strings. Returns 1 if a>b, -1 if a<b, 0 if equal. */
export function compareSemverish(a: string, b: string): number {
  const pa = parseParts(a);
  const pb = parseParts(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

function inRange(version: string, range?: { min?: string; max?: string }): boolean {
  if (!range) return true;
  if (range.min && compareSemverish(version, range.min) < 0) return false;
  if (range.max && compareSemverish(version, range.max) > 0) return false;
  return true;
}

/**
 * Classify update importance from compatibility and security evidence.
 * A newer client version alone never forces `required`.
 */
export function classifyReleaseUpdate(input: ReleaseCompatibilityInput): ReleaseCompatibilityResult {
  const reasons: string[] = [];
  const axes = input.installed;
  const availableClient = input.available?.clientVersion;

  if (input.criticalSecurityUpdate) {
    reasons.push(input.securityReason?.trim() || 'A verified critical security update is required.');
    return {
      classification: 'required',
      outcome: 'update_required_for_operations',
      reasons,
      axes,
      availableClientVersion: availableClient,
    };
  }

  const protocolOk = inRange(axes.apiProtocolVersion, input.supportedApiProtocols);
  const schemaOk = inRange(axes.librarySchemaVersion, input.clientSupportsLibrarySchema);

  if (!protocolOk || input.breakingProtocol) {
    reasons.push(
      input.breakingProtocol
        ? 'The API protocol has a breaking change outside this client’s supported range.'
        : `Client API protocol ${axes.apiProtocolVersion} is outside the server’s supported range.`,
    );
    return {
      classification: protocolOk ? 'required' : 'unsupported',
      outcome: protocolOk ? 'update_required_for_operations' : 'fully_incompatible',
      reasons,
      axes,
      availableClientVersion: availableClient,
    };
  }

  if (!schemaOk) {
    reasons.push(
      `Library schema ${axes.librarySchemaVersion} is outside what this client supports — refuse unsafe writes.`,
    );
    return {
      classification: 'unsupported',
      outcome: 'fully_incompatible',
      reasons,
      axes,
      availableClientVersion: availableClient,
    };
  }

  if (!availableClient || compareSemverish(availableClient, axes.clientVersion) <= 0) {
    reasons.push('No newer compatible client build is advertised.');
    return {
      classification: 'optional',
      outcome: 'compatible',
      reasons,
      axes,
      availableClientVersion: availableClient,
    };
  }

  if (input.additiveOnlyServerChange) {
    reasons.push(
      'Server changes are additive and remain compatible — update is optional, not forced by schema.',
    );
    return {
      classification: 'optional',
      outcome: 'compatible',
      reasons,
      axes,
      availableClientVersion: availableClient,
    };
  }

  reasons.push(`Client ${availableClient} is available (installed ${axes.clientVersion}).`);
  const classification: UpdateClassification = 'recommended';
  const outcome: CompatibilityOutcome = 'update_recommended';
  return {
    classification,
    outcome,
    reasons,
    axes,
    availableClientVersion: availableClient,
  };
}
