import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { initLibrary } from '../initLibrary.js';
import { getTestCase, getTestSuite } from './store.js';
import { getTestFlow } from './flowStore.js';
import { nxLaunchExampleFlows, seedNxLaunchExamples } from './nxLaunchExamples.js';
import { planWindowSelection } from './nxViewportPick.js';
import { generateNxScrScript } from './nxAdapter.js';
import { writeReleaseNote } from './reports.js';
import type { StructuredModelSnapshot } from './domainDiff.js';
import type { TestRun } from './types.js';

describe('NX launch examples', () => {
  it('seeds seven flows, the legacy case, and a sweep suite', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-nx-seed-'));
    initLibrary({ root, name: 'NX examples' });
    expect(nxLaunchExampleFlows()).toHaveLength(7);
    for (const example of nxLaunchExampleFlows()) {
      const saved = getTestFlow(root, example.id);
      expect(saved?.description).toContain('atf-run.ts');
      expect(saved?.description?.toLowerCase()).toContain('not trialled');
    }
    expect(getTestCase(root, 'TC-NX-LEGACY')?.nxSpec?.drawingFile.startsWith('legacy/')).toBe(true);
    expect(getTestSuite(root, 'SUITE-NX-SWEEP')?.purpose).toBe('sweep');
    expect(fs.existsSync(path.join(root, 'testing', 'fixtures', 'golden', 'opening-cut-list.csv'))).toBe(true);
    const again = seedNxLaunchExamples(root);
    expect(again.written).toEqual([]);
  });

  it('projects a window selection and writes a release note', () => {
    const model: StructuredModelSnapshot = {
      entities: [{ id: 'J-03A', memberType: 'joist', openingId: 'O-03' }],
    };
    const plan = planWindowSelection({
      model,
      filter: { memberType: 'joist' },
      cornerA: { x: 100, y: 100 },
      cornerB: { x: 400, y: 400 },
      transform: {
        worldMinX: 0,
        worldMinY: 0,
        worldMaxX: 1000,
        worldMaxY: 1000,
        viewportX: 0,
        viewportY: 0,
        viewportWidth: 800,
        viewportHeight: 400,
      },
    });
    expect(plan.ok).toBe(true);

    const scr = generateNxScrScript(
      {
        mode: 'scr_batch',
        drawingFile: 'a.dwg',
        actions: [{ op: 'undo', command: 'NX_UNDO' }],
      },
      {
        runId: 'RUN-1',
        caseId: 'TC-1',
        attemptId: 'ATT-1',
        workDir: os.tmpdir(),
        manifestFile: 'm.json',
        modelDumpFile: 'd.json',
      },
    );
    expect(scr).toContain('NX_UNDO');

    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-release-'));
    const run: TestRun = {
      id: 'RUN-REL',
      suiteName: 'Release',
      status: 'passed',
      startedAt: '2026-01-01T00:00:00.000Z',
      durationMs: 1,
      counts: { total: 0, passed: 0, failed: 0, skipped: 0, blocked: 0, error: 0 },
      tierBreakdown: { algorithmic: 0, computerUseLocal: 0, computerUseFrontier: 0 },
      estimatedTokens: 0,
      results: [],
    };
    const note = writeReleaseNote(root, run);
    const parsed = JSON.parse(fs.readFileSync(path.join(root, note), 'utf8')) as { runId: string; junitPath: string };
    expect(parsed.runId).toBe('RUN-REL');
    expect(fs.existsSync(path.join(root, parsed.junitPath))).toBe(true);
  });
});
