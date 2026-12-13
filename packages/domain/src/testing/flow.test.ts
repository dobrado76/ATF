import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createStarterFlow,
  deleteTestFlow,
  exportFlowToPlaywright,
  interpolateTemplate,
  listTestFlows,
  nextEdgesForNode,
  saveTestFlow,
  validateTestFlow,
} from './index.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tempRoot(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-flow-'));
  tempDirs.push(dir);
  return dir;
}

describe('visual test flow domain', () => {
  it('validates, persists, lists, and deletes a visual flow', () => {
    const root = tempRoot();
    const bad = validateTestFlow({ name: 'No start', nodes: [], edges: [] });
    expect(bad.ok).toBe(false);

    const starter = createStarterFlow('Health Flow');
    const saved = saveTestFlow(root, starter);
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;

    expect(listTestFlows(root)).toHaveLength(1);
    const pw = exportFlowToPlaywright(saved.flow);
    expect(pw).toContain("import { test, expect } from '@playwright/test'");
    expect(pw).toContain('Health Flow');

    expect(deleteTestFlow(root, saved.flow.id)).toBe(true);
    expect(listTestFlows(root)).toHaveLength(0);
  });

  it('interpolates nested {{var.path}} templates and resolves branch handles', () => {
    const rendered = interpolateTemplate('GET {{baseUrl}}/items/{{res.json.id}}', {
      baseUrl: 'http://127.0.0.1:4000',
      res: { json: { id: 99 } },
    });
    expect(rendered).toBe('GET http://127.0.0.1:4000/items/99');

    const starter = createStarterFlow('Branch Flow');
    const flow = {
      ...starter,
      id: 'FLW-1',
      createdAt: '',
      updatedAt: '',
      edges: [
        { id: 'e_true', source: 'n_branch', target: 'n_ok', sourceHandle: 'true' },
        { id: 'e_false', source: 'n_branch', target: 'n_fail', sourceHandle: 'false' },
      ],
    };
    expect(nextEdgesForNode(flow, 'n_branch', true).map((e) => e.target)).toEqual(['n_ok']);
    expect(nextEdgesForNode(flow, 'n_branch', false).map((e) => e.target)).toEqual(['n_fail']);
  });
});
