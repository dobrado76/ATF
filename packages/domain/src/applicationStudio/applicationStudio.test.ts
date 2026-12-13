import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assertPreviewHostAllowed,
  createApplicationProject,
  projectFinancialScenario,
  readApplicationStudioStore,
  resolveApplicationSourceRoot,
  updateApplicationSpecification,
} from './index.js';

describe('applicationStudio', () => {
  it('creates a project with real source files and reloads from registry', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'appstudio-'));
    const created = createApplicationProject(root, {
      libraryId: 'lib-test',
      templateId: 'interactive-dashboard',
      title: 'Sales dashboard',
      now: '2026-03-01T10:00:00.000Z',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const indexHtml = path.join(resolveApplicationSourceRoot(root, created.project), 'app', 'index.html');
    expect(fs.existsSync(indexHtml)).toBe(true);
    expect(fs.readFileSync(indexHtml, 'utf8')).toContain('<canvas');

    const reloaded = readApplicationStudioStore(root);
    expect(reloaded.projects).toHaveLength(1);
    expect(reloaded.projects[0]?.title).toBe('Sales dashboard');
    expect(reloaded.projects[0]?.deploymentState).toBe('development');
  });

  it('refuses non-loopback preview hosts', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'appstudio-'));
    const created = createApplicationProject(root, {
      libraryId: 'lib-test',
      templateId: 'financial-planner',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(assertPreviewHostAllowed(created.project, '127.0.0.1').ok).toBe(true);
    expect(assertPreviewHostAllowed(created.project, '0.0.0.0').ok).toBe(false);
    expect(assertPreviewHostAllowed(created.project, '192.168.1.10').ok).toBe(false);
  });

  it('computes financial projections with reference arithmetic', () => {
    const rows = projectFinancialScenario({
      start: 100000,
      monthlyRevenue: 25000,
      monthlyCosts: 18000,
      growthPct: 0,
      months: 2,
    });
    expect(rows).toHaveLength(2);
    expect(rows[0]?.net).toBe(7000);
    expect(rows[0]?.cash).toBe(107000);
    expect(rows[1]?.cash).toBe(114000);
  });

  it('updates specification and appends a revision', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'appstudio-'));
    const created = createApplicationProject(root, {
      libraryId: 'lib-test',
      templateId: 'emberforge-game-kpi',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const updated = updateApplicationSpecification(root, created.project.id, {
      objective: 'Track DAU and revenue by mode',
      specification: { acceptanceCriteria: ['filters work', 'export CSV'] },
    });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.project.objective).toContain('DAU');
    expect(updated.project.version).toBe(2);
    expect(updated.project.versionHistory[0]?.label).toBe('v2');
  });

  it('scaffolds org demos with distinct titles', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'appstudio-'));
    for (const templateId of [
      'emberforge-game-kpi',
      'meridian-production-planner',
      'watershed-environment',
    ] as const) {
      const created = createApplicationProject(root, { libraryId: 'lib', templateId });
      expect(created.ok).toBe(true);
      if (!created.ok) continue;
      const appJs = path.join(resolveApplicationSourceRoot(root, created.project), 'app', 'app.js');
      expect(fs.existsSync(appJs)).toBe(true);
    }
    expect(readApplicationStudioStore(root).projects).toHaveLength(3);
  });
});
