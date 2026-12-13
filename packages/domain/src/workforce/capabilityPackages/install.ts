import type {
  CapabilityPackageInstallStore,
  CapabilityPackageManifest,
  OrgMappingInput,
  PackageInstallRecord,
  PackageUninstallImpact,
  RoleMapping,
} from './types.js';
import { CAPABILITY_PACKAGE_INSTALLS_SCHEMA, CAPABILITY_PACKAGE_SCHEMA_VERSION } from './types.js';
import { assessPackageReadiness, buildInstallPlan, mapRolesToOrganisation } from './readiness.js';

export function emptyInstallStore(now: string): CapabilityPackageInstallStore {
  return {
    schema: CAPABILITY_PACKAGE_INSTALLS_SCHEMA,
    schemaVersion: CAPABILITY_PACKAGE_SCHEMA_VERSION,
    updatedAt: now,
    installs: [],
  };
}

/**
 * Record an approved install. Does not execute scripts, grant permissions,
 * create employees, or copy skill bodies — only refs + mappings.
 */
export function applyPackageInstall(
  store: CapabilityPackageInstallStore,
  input: {
    manifest: CapabilityPackageManifest;
    org: OrgMappingInput;
    now: string;
    roleMappings?: RoleMapping[];
    createEmployees?: boolean;
  },
): { ok: true; store: CapabilityPackageInstallStore; record: PackageInstallRecord; plan: ReturnType<typeof buildInstallPlan> }
  | { ok: false; message: string } {
  if (input.createEmployees) {
    return { ok: false, message: 'Automatic employee creation is refused. Map existing employees explicitly.' };
  }
  const plan = buildInstallPlan(input.manifest, input.org);
  const roleMappings = input.roleMappings ?? plan.roleMappings;

  const existing = store.installs.find((item) => item.packageId === input.manifest.id || item.slug === input.manifest.slug);
  const record: PackageInstallRecord = {
    packageId: input.manifest.id,
    slug: input.manifest.slug,
    version: input.manifest.version,
    installedAt: existing?.installedAt ?? input.now,
    updatedAt: input.now,
    trust: input.manifest.trust,
    skillRefs: input.manifest.skills.map((item) => item.id),
    workflowIds: input.manifest.workflows.map((item) => item.id),
    roleMappings,
    grantedPermissionIds: existing?.grantedPermissionIds ?? [],
    ...(existing ? { previousVersion: existing.version } : {}),
    status: plan.readiness.ready ? 'installed' : 'pending_validation',
  };

  const installs = existing
    ? store.installs.map((item) => (item.packageId === existing.packageId ? record : item))
    : [...store.installs, record];

  return {
    ok: true,
    plan,
    record,
    store: { ...store, updatedAt: input.now, installs },
  };
}

export function setPackageRoleMappings(
  store: CapabilityPackageInstallStore,
  input: { packageId: string; roleMappings: RoleMapping[]; now: string },
): { ok: true; store: CapabilityPackageInstallStore; record: PackageInstallRecord } | { ok: false; message: string } {
  const current = store.installs.find((item) => item.packageId === input.packageId || item.slug === input.packageId);
  if (!current) return { ok: false, message: 'Package is not installed.' };
  const record: PackageInstallRecord = {
    ...current,
    roleMappings: input.roleMappings,
    updatedAt: input.now,
  };
  return {
    ok: true,
    record,
    store: {
      ...store,
      updatedAt: input.now,
      installs: store.installs.map((item) => (item.packageId === current.packageId ? record : item)),
    },
  };
}

export function grantPackagePermission(
  store: CapabilityPackageInstallStore,
  input: { packageId: string; permissionId: string; now: string },
): { ok: true; store: CapabilityPackageInstallStore } | { ok: false; message: string } {
  const current = store.installs.find((item) => item.packageId === input.packageId || item.slug === input.packageId);
  if (!current) return { ok: false, message: 'Package is not installed.' };
  if (current.grantedPermissionIds.includes(input.permissionId)) return { ok: true, store };
  const record: PackageInstallRecord = {
    ...current,
    grantedPermissionIds: [...current.grantedPermissionIds, input.permissionId],
    updatedAt: input.now,
  };
  return {
    ok: true,
    store: {
      ...store,
      updatedAt: input.now,
      installs: store.installs.map((item) => (item.packageId === current.packageId ? record : item)),
    },
  };
}

export function previewPackageUninstall(
  store: CapabilityPackageInstallStore,
  input: { packageId: string; skillUseCounts: Record<string, number> },
): PackageUninstallImpact | { ok: false; message: string } {
  const current = store.installs.find((item) => item.packageId === input.packageId || item.slug === input.packageId);
  if (!current) return { ok: false, message: 'Package is not installed.' };
  const sharedSkillsRetained = current.skillRefs.filter((skillId) => (input.skillUseCounts[skillId] ?? 0) > 0);
  return {
    packageId: current.packageId,
    sharedSkillsRetained,
    workflowsRemoved: current.workflowIds,
    mappingsCleared: current.roleMappings.length,
    warnings: [
      'Shared skills and tools used elsewhere are retained.',
      'Work Specifications already created from templates are not deleted.',
      'Granted permissions are cleared from this package record only.',
    ],
  };
}

export function uninstallPackage(
  store: CapabilityPackageInstallStore,
  input: { packageId: string; now: string; skillUseCounts: Record<string, number> },
): { ok: true; store: CapabilityPackageInstallStore; impact: PackageUninstallImpact } | { ok: false; message: string } {
  const impact = previewPackageUninstall(store, input);
  if ('ok' in impact && impact.ok === false) return impact;
  const current = store.installs.find((item) => item.packageId === input.packageId || item.slug === input.packageId);
  if (!current) return { ok: false, message: 'Package is not installed.' };
  return {
    ok: true,
    impact: impact as PackageUninstallImpact,
    store: {
      ...store,
      updatedAt: input.now,
      installs: store.installs.filter((item) => item.packageId !== current.packageId),
    },
  };
}

export function previewPackageUpgrade(
  current: PackageInstallRecord,
  next: CapabilityPackageManifest,
  org: OrgMappingInput,
): { compatible: boolean; notes: string[]; readiness: ReturnType<typeof assessPackageReadiness> } {
  const readiness = assessPackageReadiness(next, {
    ...org,
    grantedPermissionIds: current.grantedPermissionIds,
  }, mapRolesToOrganisation(next, org));
  const notes = [
    `Upgrade ${current.version} → ${next.version}`,
    ...(current.version === next.version ? ['Same version — reinstall refreshes mappings only.'] : []),
    'Shared skills already present stay referenced; bodies are not re-copied.',
  ];
  return { compatible: readiness.ready || readiness.missing.every((item) => item.kind !== 'incompatible' as string), notes, readiness };
}

export function rollbackPackageInstall(
  store: CapabilityPackageInstallStore,
  input: { packageId: string; now: string },
): { ok: true; store: CapabilityPackageInstallStore; message: string } | { ok: false; message: string } {
  const current = store.installs.find((item) => item.packageId === input.packageId || item.slug === input.packageId);
  if (!current) return { ok: false, message: 'Package is not installed.' };
  if (!current.previousVersion) return { ok: false, message: 'No previous version recorded to roll back to.' };
  const record: PackageInstallRecord = {
    ...current,
    version: current.previousVersion,
    previousVersion: undefined,
    updatedAt: input.now,
    localModifications: [...(current.localModifications ?? []), `Rolled back to ${current.previousVersion} at ${input.now}`],
  };
  return {
    ok: true,
    message: `Rolled back to ${record.version}.`,
    store: {
      ...store,
      updatedAt: input.now,
      installs: store.installs.map((item) => (item.packageId === current.packageId ? record : item)),
    },
  };
}
