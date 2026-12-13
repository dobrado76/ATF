import type {
  CapabilityPackageManifest,
  OrgMappingInput,
  PackageComponentStatus,
  PackageInstallPlan,
  PackageReadinessReport,
  RoleMapping,
} from './types.js';

export function mapRolesToOrganisation(
  manifest: CapabilityPackageManifest,
  org: OrgMappingInput,
): RoleMapping[] {
  const usedEmployees = new Set<string>();
  return manifest.roles.map((role) => {
    const positionTemplate = (employeePositionId: string) =>
      org.positions.find((position) => position.id === employeePositionId)?.templateKey;

    const candidates = org.employees.filter((employee) => employee.status === 'active');
    const byTemplate = candidates.find((employee) =>
      employee.templateKey === role.templateKey || positionTemplate(employee.positionId) === role.templateKey);
    const byTitle = candidates.find((employee) =>
      new RegExp(role.title.split(/\s+/).filter((part) => part.length > 3)[0] ?? role.key, 'i').test(`${employee.title}`));
    const candidate = byTemplate ?? byTitle;

    if (!candidate) {
      return {
        roleKey: role.key,
        status: 'unmapped' as const,
        note: `No active employee matched ${role.templateKey ?? role.title}. Map manually — packages never auto-create employees.`,
      };
    }

    const reused = usedEmployees.has(candidate.id);
    usedEmployees.add(candidate.id);
    if (reused && !role.mapAllowsOverlap) {
      return {
        roleKey: role.key,
        employeeId: candidate.id,
        positionId: candidate.positionId,
        status: 'overlap' as const,
        note: 'Candidate already mapped to another role that disallows overlap.',
      };
    }
    return {
      roleKey: role.key,
      employeeId: candidate.id,
      positionId: candidate.positionId,
      status: reused ? 'overlap' as const : 'mapped' as const,
      note: reused ? 'Same employee covers multiple allowed roles.' : undefined,
    };
  });
}

export function assessPackageReadiness(
  manifest: CapabilityPackageManifest,
  org: OrgMappingInput,
  mappings?: RoleMapping[],
): PackageReadinessReport {
  const components: PackageComponentStatus[] = [];
  const roleMappings = mappings ?? mapRolesToOrganisation(manifest, org);

  for (const skill of manifest.skills) {
    const present = org.installedSkillIds.includes(skill.id);
    components.push({
      kind: 'skill',
      id: skill.id,
      title: skill.id,
      state: present ? 'present' : 'missing',
      detail: present
        ? 'Already in Skills Bank — will not be duplicated.'
        : (skill.optional
          ? 'Optional skill not installed.'
          : 'Missing from Skills Bank. Install via Skills Marketplace / Bank (scripts are never executed on package install).'),
      shared: present,
    });
  }

  for (const tool of manifest.tools) {
    const runtimeHit = (org.runtimeNotes ?? []).some((note) => note.toLowerCase().includes(tool.id.toLowerCase()));
    components.push({
      kind: 'tool',
      id: tool.id,
      title: tool.id,
      state: tool.kind === 'work_action' || runtimeHit ? 'present' : (tool.optional ? 'missing' : 'unverified'),
      detail: tool.kind === 'work_action'
        ? 'Work Engine action — available when Work Engine is present.'
        : (runtimeHit ? 'Runtime note indicates availability.' : (tool.note ?? 'Runtime/tool not verified.')),
      shared: true,
    });
  }

  for (const capability of manifest.capabilities) {
    const present = (org.availableCapabilityIds ?? []).includes(capability.capabilityId);
    components.push({
      kind: 'capability',
      id: capability.capabilityId,
      title: capability.capabilityId,
      state: present ? 'present' : (capability.role === 'mandatory' ? 'missing' : 'unverified'),
      detail: present
        ? 'Present in Capability Dependency Graph inventory.'
        : 'Not resolved as available; run Capability Explorer readiness after mapping employees.',
      shared: true,
    });
  }

  for (const runtime of manifest.runtimeRequirements) {
    const present = (org.runtimeNotes ?? []).some((note) => note.toLowerCase().includes(runtime.toLowerCase()));
    components.push({
      kind: 'runtime',
      id: runtime,
      title: runtime,
      state: present ? 'present' : 'unverified',
      detail: present ? 'Runtime noted as available.' : 'Runtime not confirmed for this library.',
      shared: true,
    });
  }

  for (const seed of manifest.contextSeeds) {
    const id = seed.seedId ?? seed.domain ?? 'context';
    const present = seed.seedId
      ? (org.contextSeedIds ?? []).includes(seed.seedId)
      : Boolean(seed.optional) || (org.contextSeedIds ?? []).length > 0;
    components.push({
      kind: 'context_seed',
      id,
      title: id,
      state: present ? 'present' : 'missing',
      detail: seed.note ?? 'Context Seed dependency.',
      shared: true,
    });
  }

  for (const permission of manifest.permissions) {
    const granted = (org.grantedPermissionIds ?? []).includes(permission.id);
    components.push({
      kind: 'permission',
      id: permission.id,
      title: permission.description,
      state: granted ? 'present' : 'blocked',
      detail: granted
        ? 'Explicitly granted earlier.'
        : 'Not granted. Package install never auto-grants permissions.',
      shared: false,
    });
  }

  for (const mapping of roleMappings) {
    components.push({
      kind: 'employee',
      id: mapping.roleKey,
      title: mapping.roleKey,
      state: mapping.status === 'unmapped' ? 'missing' : 'present',
      detail: mapping.note ?? (mapping.employeeId ? `Mapped to ${mapping.employeeId}` : 'Unmapped'),
      shared: false,
    });
  }

  const missing = components.filter((item) =>
    item.state === 'missing' || item.state === 'blocked' || item.state === 'incompatible');

  const blocking = missing.filter((item) => {
    if (item.kind === 'permission') return false;
    if (item.kind === 'tool' || item.kind === 'runtime') return false;
    if (item.kind === 'skill') {
      const skill = manifest.skills.find((row) => row.id === item.id);
      return !skill?.optional;
    }
    if (item.kind === 'capability') {
      const cap = manifest.capabilities.find((row) => row.capabilityId === item.id);
      return cap?.role === 'mandatory';
    }
    if (item.kind === 'employee') return true;
    if (item.kind === 'context_seed') {
      const seed = manifest.contextSeeds.find((row) => (row.seedId ?? row.domain) === item.id);
      return !seed?.optional;
    }
    return item.state === 'incompatible';
  });

  const remediations: string[] = [];
  for (const item of blocking) {
    if (item.kind === 'skill') remediations.push(`Install skill “${item.id}” from Skills Marketplace / Bank, then reassess.`);
    if (item.kind === 'capability') remediations.push(`Cover capability “${item.id}” via employee skills, models or Health Check verification.`);
    if (item.kind === 'employee') remediations.push(`Map role “${item.id}” to an existing employee (do not auto-create).`);
    if (item.kind === 'context_seed') remediations.push(`Attach Context Seed for “${item.id}” or mark optional.`);
  }
  for (const permission of manifest.permissions) {
    if (!(org.grantedPermissionIds ?? []).includes(permission.id)) {
      remediations.push(`Permission “${permission.id}” remains withheld until explicit approval: ${permission.description}`);
    }
  }

  const ready = blocking.length === 0;
  return {
    packageId: manifest.id,
    version: manifest.version,
    ready,
    scoreNote: ready
      ? 'Dependencies and role mappings look sufficient. Installed ≠ proven — run evaluation scenarios.'
      : `${blocking.length} blocking gap(s). A package being installed does not imply the organisation can execute it.`,
    components,
    missing,
    remediations,
    estimatedCostUsd: manifest.estimatedValidationCostUsd,
    warnings: [
      ...(manifest.trust === 'community' ? ['Community package — treat as untrusted; inspect before approve.'] : []),
      'Installation never executes scripts, creates paid subscriptions, or launches external operations.',
      'Shared skills/tools already present will not be duplicated.',
    ],
  };
}

export function buildInstallPlan(
  manifest: CapabilityPackageManifest,
  org: OrgMappingInput,
): PackageInstallPlan {
  const roleMappings = mapRolesToOrganisation(manifest, org);
  const readiness = assessPackageReadiness(manifest, org, roleMappings);
  return {
    packageId: manifest.id,
    version: manifest.version,
    alreadyPresent: readiness.components.filter((item) => item.state === 'present' && item.shared),
    toResolve: readiness.components.filter((item) => item.state !== 'present'),
    willNotAuto: [
      'Will not execute package scripts.',
      'Will not auto-grant permissions.',
      'Will not create employees or duplicate positions.',
      'Will not install unrelated marketplace tools.',
      'Will not create paid subscriptions or access credentials.',
    ],
    roleMappings,
    readiness,
  };
}
