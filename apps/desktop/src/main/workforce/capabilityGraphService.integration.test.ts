import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initLibrary } from '@mmg/domain';

vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir(), isPackaged: false },
  BrowserWindow: { getAllWindows: () => [] },
  Notification: Object.assign(function Notification() {}, { isSupported: () => false }),
  safeStorage: { isEncryptionAvailable: () => false, encryptString: (value: string) => Buffer.from(value) },
}));

const { libraryService } = await import('../libraryService.js');
const { workforceService } = await import('./workforceService.js');
const { capabilityGraphService } = await import('./capabilityGraphService.js');
const { workEngineService } = await import('./workEngineService.js');

const roots: string[] = [];

function openLibrary(opts: { withoutDefaultOrganization?: boolean } = {}): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-capgraph-svc-'));
  roots.push(root);
  initLibrary({ root, name: 'Capability graph test' });
  if (opts.withoutDefaultOrganization) {
    // New libraries seat a Test Desk organization, including a Software Engineer. Start empty instead.
    const orgFile = path.join(root, 'workforce', 'organization.json');
    const org = JSON.parse(fs.readFileSync(orgFile, 'utf8')) as Record<string, unknown>;
    fs.writeFileSync(orgFile, JSON.stringify({ ...org, units: [], positions: [], employees: [] }), 'utf8');
  }
  const opened = libraryService.open(root);
  if (!opened.ok) throw new Error(opened.error);
  return root;
}

afterEach(() => {
  libraryService.close();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function command(input: Record<string, unknown>) {
  const result = workforceService.command(input);
  if (!result.ok) throw new Error(result.message);
  return result.desk as { snapshot: { employees: Array<{ id: string; title: string }> } };
}

describe('capability graph service', () => {
  it('inventories the workforce and explains a software request with remediations', async () => {
    openLibrary({ withoutDefaultOrganization: true });
    command({ action: 'applyTemplate', templateKey: 'chief_of_staff', staff: true });
    const inventory = capabilityGraphService.inventory();
    expect(inventory.ok, inventory.ok ? '' : inventory.message).toBe(true);
    if (!inventory.ok) return;
    expect(inventory.graph.inventory.length).toBeGreaterThan(5);
    expect(inventory.graph.nodes.some((node) => node.kind === 'employee')).toBe(true);

    const ready = capabilityGraphService.readiness({
      request: 'Implement and test a small git worktree fix',
      workKind: 'software',
    });
    expect(ready.ok, ready.ok ? '' : ready.message).toBe(true);
    if (!ready.ok) return;
    expect(ready.requirements.some((item) => item.capabilityId === 'code_editing')).toBe(true);
    expect(ready.plan.explanation.length).toBeGreaterThan(0);
    // Without an engineer, software work is not ready — and should propose remediations.
    expect(ready.plan.ready).toBe(false);
    expect(ready.plan.acquisition.length + ready.plan.missing.length).toBeGreaterThan(0);

    const staffed = command({ action: 'applyTemplate', templateKey: 'software_engineer', staff: true });
    const engineerId = staffed.snapshot.employees.find((item) => item.title === 'Software Engineer')?.id;
    expect(engineerId).toBeTruthy();
    // Templates now default to Model Router with no pinned provider, and the capability graph only
    // derives runtime capabilities (git, shell, filesystem) from a pinned provider. Pin GitHub Copilot.
    command({ action: 'updateEmployee', employeeId: engineerId, preferredProviderId: 'copilot', modelSelection: 'fixed' });
    const again = capabilityGraphService.readiness({
      request: 'Implement and test a small git worktree fix',
      workKind: 'software',
    });
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.plan.whoCan.length + (again.plan.ready ? 1 : 0)).toBeGreaterThan(0);
  });

  it('attaches capability requirements to a submitted work specification and resolves them', async () => {
    openLibrary();
    command({ action: 'applyTemplate', templateKey: 'software_engineer', staff: true });
    const submitted = await workEngineService.submit({
      request: 'Implement and test a tiny helper. Do not deploy.',
      policy: 'plan_only',
      maxCostUsd: 0.1,
      allowExternalProviders: false,
    });
    expect(submitted.ok, submitted.ok ? '' : submitted.message).toBe(true);
    if (!submitted.ok) return;
    expect(submitted.spec.capabilityRequirements?.length).toBeGreaterThan(0);
    const ready = capabilityGraphService.readiness({ workSpecId: submitted.spec.id });
    expect(ready.ok, ready.ok ? '' : ready.message).toBe(true);
    if (!ready.ok) return;
    expect(ready.graph.subject?.requirements.length).toBeGreaterThan(0);
  });

  it('persists a custom capability and rebuilds inventory afterwards', () => {
    const root = openLibrary();
    const saved = capabilityGraphService.upsertCapability({
      id: 'pdf_export',
      title: 'PDF export',
      summary: 'Render PDFs from documents',
      tags: ['documents'],
      toolProviders: ['pdf'],
    });
    expect(saved.ok).toBe(true);
    expect(fs.existsSync(path.join(root, 'workforce', 'capability-graph', 'overlay.json'))).toBe(true);
    const inventory = capabilityGraphService.inventory();
    expect(inventory.ok && inventory.graph.capabilities.some((item) => item.id === 'pdf_export')).toBe(true);
  });
});
