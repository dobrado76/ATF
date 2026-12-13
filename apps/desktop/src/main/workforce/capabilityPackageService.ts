import {
  applyPackageInstall,
  assessPackageReadiness,
  buildInstallPlan,
  grantPackagePermission,
  listCapabilityPackageManifests,
  listSkills,
  materialiseWorkflowTemplate,
  previewPackageUninstall,
  previewPackageUpgrade,
  readCapabilityPackageManifest,
  readInstallStore,
  rollbackPackageInstall,
  setPackageRoleMappings,
  uninstallPackage,
  writeInstallStore,
  type OrgMappingInput,
  type RoleMapping,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';
import { workforceService } from './workforceService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function orgInput(root: string, grantedPermissionIds: string[] = []): OrgMappingInput {
  const snap = workforceService.snapshot();
  const snapshot = snap.ok
    ? (snap.desk as {
      snapshot: {
        employees: Array<{ id: string; title: string; positionId: string; status: string }>;
        positions: Array<{ id: string; title: string; status: string; templateKey?: string }>;
      };
    }).snapshot
    : undefined;
  const skills = listSkills(root);
  return {
    employees: (snapshot?.employees ?? []).map((employee) => {
      const position = snapshot?.positions.find((item) => item.id === employee.positionId);
      return {
        id: employee.id,
        title: employee.title,
        positionId: employee.positionId,
        status: employee.status,
        ...(position?.templateKey ? { templateKey: position.templateKey } : {}),
      };
    }),
    positions: (snapshot?.positions ?? []).map((position) => ({
      id: position.id,
      title: position.title,
      status: position.status,
      ...(position.templateKey ? { templateKey: position.templateKey } : {}),
    })),
    installedSkillIds: skills.map((item) => item.id),
    availableCapabilityIds: [
      'code_editing', 'git_operations', 'testing', 'review',
      'web_research', 'scientific_citation', 'document_generation', 'writing',
      'knowledge_curation', 'planning', 'operations', 'model_inference',
    ],
    runtimeNotes: ['git', 'test_runner', 'work_engine'],
    contextSeedIds: [],
    grantedPermissionIds,
  };
}

export const capabilityPackageService = {
  list(): Result<{
    packages: ReturnType<typeof listCapabilityPackageManifests>;
    installs: ReturnType<typeof readInstallStore>['installs'];
  }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    return {
      ok: true,
      packages: listCapabilityPackageManifests(root),
      installs: readInstallStore(root).installs,
    };
  },

  inspect(input: { packageId: string }): Result<{
    manifest: NonNullable<ReturnType<typeof readCapabilityPackageManifest>>;
    plan: ReturnType<typeof buildInstallPlan>;
    install?: ReturnType<typeof readInstallStore>['installs'][number];
  }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const manifest = readCapabilityPackageManifest(root, input.packageId);
    if (!manifest) return { ok: false, message: 'Capability package not found.' };
    const installs = readInstallStore(root);
    const install = installs.installs.find((item) => item.packageId === manifest.id || item.slug === manifest.slug);
    const plan = buildInstallPlan(manifest, orgInput(root, install?.grantedPermissionIds ?? []));
    return { ok: true, manifest, plan, ...(install ? { install } : {}) };
  },

  readiness(input: { packageId: string }): Result<{ report: ReturnType<typeof assessPackageReadiness> }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const manifest = readCapabilityPackageManifest(root, input.packageId);
    if (!manifest) return { ok: false, message: 'Capability package not found.' };
    const install = readInstallStore(root).installs.find((item) => item.packageId === manifest.id || item.slug === manifest.slug);
    return {
      ok: true,
      report: assessPackageReadiness(manifest, orgInput(root, install?.grantedPermissionIds ?? []), install?.roleMappings),
    };
  },

  install(input: { packageId: string; roleMappings?: RoleMapping[]; approve: boolean }): Result<{ message: string; status: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    if (!input.approve) return { ok: false, message: 'Explicit approval is required to install a capability package.' };
    const manifest = readCapabilityPackageManifest(root, input.packageId);
    if (!manifest) return { ok: false, message: 'Capability package not found.' };
    const applied = applyPackageInstall(readInstallStore(root), {
      manifest,
      org: orgInput(root),
      now: new Date().toISOString(),
      ...(input.roleMappings ? { roleMappings: input.roleMappings } : {}),
    });
    if (!applied.ok) return applied;
    writeInstallStore(root, applied.store);
    return {
      ok: true,
      status: applied.record.status,
      message: applied.record.status === 'installed'
        ? `Installed ${manifest.title} ${manifest.version}. Shared skills were referenced, not duplicated. Run readiness/validation next.`
        : `Recorded ${manifest.title} as pending validation — resolve remediations before relying on it.`,
    };
  },

  setMappings(input: { packageId: string; roleMappings: RoleMapping[] }): Result<{ message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const applied = setPackageRoleMappings(readInstallStore(root), {
      packageId: input.packageId,
      roleMappings: input.roleMappings,
      now: new Date().toISOString(),
    });
    if (!applied.ok) return applied;
    writeInstallStore(root, applied.store);
    return { ok: true, message: 'Role mappings updated. Employees were not created.' };
  },

  grantPermission(input: { packageId: string; permissionId: string; approve: boolean }): Result<{ message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    if (!input.approve) return { ok: false, message: 'Permissions require explicit approval.' };
    const applied = grantPackagePermission(readInstallStore(root), {
      packageId: input.packageId,
      permissionId: input.permissionId,
      now: new Date().toISOString(),
    });
    if (!applied.ok) return applied;
    writeInstallStore(root, applied.store);
    return { ok: true, message: 'Permission granted for this package record only.' };
  },

  uninstall(input: { packageId: string; confirm: boolean }): Result<{ message: string; impact: ReturnType<typeof previewPackageUninstall> }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    if (!input.confirm) return { ok: false, message: 'Confirm uninstall to continue.' };
    const skills = listSkills(root);
    const skillUseCounts: Record<string, number> = {};
    for (const skill of skills) skillUseCounts[skill.id] = skill.assignmentCount || 1;
    const removed = uninstallPackage(readInstallStore(root), {
      packageId: input.packageId,
      now: new Date().toISOString(),
      skillUseCounts,
    });
    if (!removed.ok) return removed;
    writeInstallStore(root, removed.store);
    return {
      ok: true,
      impact: removed.impact,
      message: `Uninstalled package. Retained shared skills: ${removed.impact.sharedSkillsRetained.join(', ') || 'none'}.`,
    };
  },

  uninstallImpact(input: { packageId: string }): Result<{ impact: Exclude<ReturnType<typeof previewPackageUninstall>, { ok: false }> }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const skills = listSkills(root);
    const skillUseCounts: Record<string, number> = {};
    for (const skill of skills) skillUseCounts[skill.id] = skill.assignmentCount || 1;
    const impact = previewPackageUninstall(readInstallStore(root), {
      packageId: input.packageId,
      skillUseCounts,
    });
    if ('ok' in impact && impact.ok === false) return impact;
    return { ok: true, impact: impact as Exclude<ReturnType<typeof previewPackageUninstall>, { ok: false }> };
  },

  upgradePreview(input: { packageId: string }): Result<{ notes: string[]; compatible: boolean; readiness: ReturnType<typeof assessPackageReadiness> }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const manifest = readCapabilityPackageManifest(root, input.packageId);
    if (!manifest) return { ok: false, message: 'Capability package not found.' };
    const install = readInstallStore(root).installs.find((item) => item.packageId === manifest.id || item.slug === manifest.slug);
    if (!install) return { ok: false, message: 'Package is not installed.' };
    const preview = previewPackageUpgrade(install, manifest, orgInput(root, install.grantedPermissionIds));
    return { ...preview , ok: true as const };
  },

  rollback(input: { packageId: string }): Result<{ message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const applied = rollbackPackageInstall(readInstallStore(root), {
      packageId: input.packageId,
      now: new Date().toISOString(),
    });
    if (!applied.ok) return applied;
    writeInstallStore(root, applied.store);
    return { ok: true, message: applied.message };
  },

  materialiseWorkflow(input: { packageId: string; workflowId: string; requestOverride?: string }): Result<{
    request: string;
    policy: string;
    workKind: string;
    acceptanceCriteria: string[];
    notes: string[];
    message: string;
  }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const manifest = readCapabilityPackageManifest(root, input.packageId);
    if (!manifest) return { ok: false, message: 'Capability package not found.' };
    const install = readInstallStore(root).installs.find((item) => item.packageId === manifest.id || item.slug === manifest.slug);
    const materialised = materialiseWorkflowTemplate({
      manifest,
      workflowId: input.workflowId,
      ...(install?.roleMappings ? { roleMappings: install.roleMappings } : {}),
      ...(input.requestOverride ? { requestOverride: input.requestOverride } : {}),
    });
    if (!materialised.ok) return materialised;
    return {
      ok: true,
      request: materialised.request,
      policy: materialised.policy,
      workKind: materialised.workKind,
      acceptanceCriteria: materialised.acceptanceCriteria,
      notes: materialised.notes,
      message: 'Workflow template ready for the Work Engine (preview/submit on the Work tab).',
    };
  },
};
