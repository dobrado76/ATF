import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  applyPackageInstall,
  assessPackageReadiness,
  buildInstallPlan,
  bundledCapabilityPackages,
  emptyInstallStore,
  grantPackagePermission,
  listCapabilityPackageManifests,
  mapRolesToOrganisation,
  materialiseWorkflowTemplate,
  previewPackageUninstall,
  readCapabilityPackageManifest,
  readInstallStore,
  rollbackPackageInstall,
  softwareDevelopmentPackage,
  uninstallPackage,
  writeCapabilityPackageManifest,
  writeInstallStore,
} from './index.js';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

const NOW = '2026-11-14T17:00:00.000Z';

const orgBase = {
  employees: [
    { id: 'emp-eng', title: 'Software Engineer', positionId: 'pos-eng', status: 'active', templateKey: 'software_engineer' },
    { id: 'emp-rev', title: 'Critical Reviewer', positionId: 'pos-rev', status: 'active', templateKey: 'critical_reviewer' },
    { id: 'emp-cto', title: 'CTO', positionId: 'pos-cto', status: 'active', templateKey: 'cto' },
  ],
  positions: [
    { id: 'pos-eng', title: 'Software Engineer', templateKey: 'software_engineer', status: 'active' },
    { id: 'pos-rev', title: 'Critical Reviewer', templateKey: 'critical_reviewer', status: 'active' },
    { id: 'pos-cto', title: 'CTO', templateKey: 'cto', status: 'active' },
  ],
  installedSkillIds: ['work-execution'] as string[],
  availableCapabilityIds: ['code_editing', 'git_operations', 'testing', 'review'],
  runtimeNotes: ['git available', 'test_runner jest'],
  contextSeedIds: [] as string[],
  grantedPermissionIds: [] as string[],
};

describe('Business Capability Packages', () => {
  it('ships bundled packages with stable versioned manifests', () => {
    const all = bundledCapabilityPackages();
    expect(all.some((item) => item.slug === 'software-development')).toBe(true);
    expect(all.every((item) => item.schema === 'mcc.capability-package')).toBe(true);
    expect(all.every((item) => item.permissions.every((permission) => permission.autoGrantForbidden))).toBe(true);
  });

  it('maps roles onto existing employees without creating new ones', () => {
    const manifest = softwareDevelopmentPackage();
    const mappings = mapRolesToOrganisation(manifest, orgBase);
    expect(mappings.every((item) => item.status === 'mapped' || item.status === 'overlap')).toBe(true);
    expect(mappings.find((item) => item.roleKey === 'implementer')?.employeeId).toBe('emp-eng');
    const plan = buildInstallPlan(manifest, orgBase);
    expect(plan.willNotAuto.some((line) => /create employees/i.test(line))).toBe(true);
  });

  it('reports readiness gaps and refuses auto employee creation', () => {
    const manifest = softwareDevelopmentPackage();
    const missingSkill = assessPackageReadiness(manifest, { ...orgBase, installedSkillIds: [] });
    expect(missingSkill.ready).toBe(false);
    expect(missingSkill.remediations.some((line) => /work-execution/i.test(line))).toBe(true);

    const ready = assessPackageReadiness(manifest, orgBase);
    expect(ready.ready).toBe(true);
    expect(ready.scoreNote).toMatch(/Installed ≠ proven|evaluation/i);

    const refused = applyPackageInstall(emptyInstallStore(NOW), {
      manifest,
      org: orgBase,
      now: NOW,
      createEmployees: true,
    });
    expect(refused.ok).toBe(false);
  });

  it('installs by reference, keeps shared skills on uninstall, and supports rollback', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-cpkg-'));
    roots.push(root);
    const manifest = softwareDevelopmentPackage();
    writeCapabilityPackageManifest(root, manifest);

    const installed = applyPackageInstall(emptyInstallStore(NOW), {
      manifest,
      org: orgBase,
      now: NOW,
    });
    expect(installed.ok).toBe(true);
    if (!installed.ok) return;
    expect(installed.record.skillRefs).toContain('work-execution');
    expect(installed.record.grantedPermissionIds).toHaveLength(0);

    let store = installed.store;
    const granted = grantPackagePermission(store, {
      packageId: manifest.id,
      permissionId: 'perm-apply-branch',
      now: NOW,
    });
    expect(granted.ok).toBe(true);
    if (!granted.ok) return;
    store = granted.store;

    // Simulate upgrade version bump for rollback.
    store = {
      ...store,
      installs: store.installs.map((item) => item.packageId === manifest.id
        ? { ...item, version: '1.1.0', previousVersion: '1.0.0', updatedAt: NOW }
        : item),
    };
    const rolled = rollbackPackageInstall(store, { packageId: manifest.id, now: NOW });
    expect(rolled.ok).toBe(true);
    if (!rolled.ok) return;
    expect(rolled.store.installs[0]!.version).toBe('1.0.0');
    store = rolled.store;

    writeInstallStore(root, store);
    const reloaded = readInstallStore(root);
    expect(reloaded.installs).toHaveLength(1);

    const impact = previewPackageUninstall(reloaded, {
      packageId: manifest.slug,
      skillUseCounts: { 'work-execution': 2 },
    });
    expect('ok' in impact ? impact.ok : true).not.toBe(false);
    if ('ok' in impact && impact.ok === false) return;
    expect((impact as { sharedSkillsRetained: string[] }).sharedSkillsRetained).toContain('work-execution');

    const removed = uninstallPackage(reloaded, {
      packageId: manifest.slug,
      now: NOW,
      skillUseCounts: { 'work-execution': 2 },
    });
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;
    expect(removed.store.installs).toHaveLength(0);
    expect(removed.impact.sharedSkillsRetained).toContain('work-execution');

    const listed = listCapabilityPackageManifests(root);
    expect(listed.some((item) => item.slug === 'software-development')).toBe(true);
    expect(readCapabilityPackageManifest(root, 'software-development')?.version).toBe('1.0.0');
  });

  it('materialises workflow templates for the Work Engine without a parallel executor', () => {
    const manifest = softwareDevelopmentPackage();
    const mappings = mapRolesToOrganisation(manifest, orgBase);
    const materialised = materialiseWorkflowTemplate({
      manifest,
      workflowId: 'wf-software-feature',
      roleMappings: mappings,
    });
    expect(materialised.ok).toBe(true);
    if (!materialised.ok) return;
    expect(materialised.policy).toBe('supervised');
    expect(materialised.workKind).toBe('software');
    expect(materialised.notes.some((line) => /existing Work Engine/i.test(line))).toBe(true);
    expect(materialised.request).toMatch(/verified software change/i);
  });
});
