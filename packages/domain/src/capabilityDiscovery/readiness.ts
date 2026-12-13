import type { CapabilityDiscoveryDescriptor, ReadinessDimensions } from './types.js';

export function readinessFor(descriptor: CapabilityDiscoveryDescriptor): ReadinessDimensions {
  const implemented = descriptor.implementationStatus === 'verified'
    || descriptor.implementationStatus === 'implemented_unverified'
    || descriptor.implementationStatus === 'partial';
  const configured = descriptor.configurationStatus === 'configured'
    || descriptor.configurationStatus === 'not_applicable';
  const tested = descriptor.implementationStatus === 'verified';
  const executableOps = descriptor.operations.some((o) => o.executable);
  return {
    described: true,
    implemented,
    configured,
    accessible: implemented && executableOps,
    healthy: tested,
    tested,
    competencyVerified: tested,
    authorisedForRequest: false, // execution authority assessed at call site / HITL
  };
}

export function blockersFor(descriptor: CapabilityDiscoveryDescriptor): string[] {
  const blockers: string[] = [];
  if (descriptor.implementationStatus === 'planned') {
    blockers.push('Capability is planned but not implemented — do not claim execution.');
  }
  if (descriptor.implementationStatus === 'blocked') {
    blockers.push('Capability is blocked by dependencies.');
  }
  if (descriptor.configurationStatus === 'unconfigured') {
    blockers.push('Required configuration or provider is missing.');
  }
  if (!descriptor.operations.some((o) => o.executable)) {
    blockers.push('No executable operations registered.');
  }
  for (const dep of descriptor.dependencies) {
    if (/oauth|provider|storefront|accounting|api/i.test(dep) && descriptor.configurationStatus === 'unconfigured') {
      blockers.push(`Dependency unsatisfied: ${dep}`);
    }
  }
  return blockers;
}
