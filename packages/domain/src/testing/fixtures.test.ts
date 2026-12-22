import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  cleanupDisposableWorkspace,
  fixturesRootDir,
  prepareDisposableWorkspace,
  preserveFailureArtifacts,
  quarantineDirtyWorkspace,
} from './fixtures.js';
import { evaluateGoldenCheckpoints } from './domainDiff.js';

const tempDirs: string[] = [];

function makeTempLib(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-fix-test-'));
  tempDirs.push(dir);
  const fDir = fixturesRootDir(dir);
  fs.mkdirSync(fDir, { recursive: true });
  fs.writeFileSync(path.join(fDir, 'TwoStorey_OffsetGrid.dwg'), 'SEED-DWG-V1', 'utf8');
  return dir;
}

afterEach(() => {
  for (const d of tempDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('Disposable Fixture Manager & Dirty-Session Quarantine', () => {
  it('rejects traversing fixture paths and links to external files', () => {
    const lib = makeTempLib();
    const external = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-fixture-outside-'));
    tempDirs.push(external);
    fs.writeFileSync(path.join(external, 'external.dwg'), 'external');
    fs.symlinkSync(external, path.join(fixturesRootDir(lib), 'linked'), 'junction');
    for (const seed of ['../external.dwg', 'C:\\external.dwg', '/external.dwg', 'linked/external.dwg']) {
      const prep = prepareDisposableWorkspace(lib, 'RUN-SAFE', 'TC-SAFE', 'ATT-SAFE', { seedFiles: [seed] });
      expect(prep.ok).toBe(false);
    }
  });

  it('rejects external artifact captures and linked golden or output files', () => {
    const lib = makeTempLib();
    const external = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-capture-outside-'));
    tempDirs.push(external);
    fs.writeFileSync(path.join(external, 'data.csv'), 'id\n1\n');
    const prep = prepareDisposableWorkspace(lib, 'RUN-CAPTURE', 'TC-CAPTURE', 'ATT-CAPTURE', { seedFiles: ['TwoStorey_OffsetGrid.dwg'] });
    expect(prep.ok).toBe(true);
    if (!prep.ok) return;
    try {
      expect(() => preserveFailureArtifacts(prep.workspace, lib, ['../data.csv'])).toThrow();
      fs.writeFileSync(path.join(prep.workspace.workDir, 'result.csv'), 'id\n1\n');
      const goldenTraversal = { id: 'g', label: 'golden', format: 'csv' as const,
        goldenRelativePath: '../external.csv', actualOutputFile: 'result.csv' };
      expect(evaluateGoldenCheckpoints([goldenTraversal], lib, prep.workspace.workDir)[0]?.passed).toBe(false);
      fs.symlinkSync(external, path.join(prep.workspace.workDir, 'linked'), 'junction');
      expect(() => preserveFailureArtifacts(prep.workspace, lib, ['linked/data.csv'])).toThrow(/link/i);
      const linkedOutput = { ...goldenTraversal, goldenRelativePath: 'golden.csv', actualOutputFile: 'linked/data.csv' };
      expect(evaluateGoldenCheckpoints([linkedOutput], lib, prep.workspace.workDir)[0]?.passed).toBe(false);
      fs.symlinkSync(external, path.join(fixturesRootDir(lib), 'linked'), 'junction');
      const linkedGolden = { ...goldenTraversal, goldenRelativePath: 'linked/data.csv' };
      expect(evaluateGoldenCheckpoints([linkedGolden], lib, prep.workspace.workDir)[0]?.passed).toBe(false);
      expect(() => quarantineDirtyWorkspace(prep.workspace, lib, 'bad output')).toThrow(/link/i);
    } finally {
      cleanupDisposableWorkspace(prep.workspace);
    }
  });
  it('copies read-only seed into disposable workspace, preserves failure artifacts, and cleans up', () => {
    const lib = makeTempLib();
    const prep = prepareDisposableWorkspace(lib, 'RUN-1', 'TC-1', 'ATT-1', {
      seedFiles: ['TwoStorey_OffsetGrid.dwg'],
    });
    expect(prep.ok).toBe(true);
    if (!prep.ok) return;

    // Mutate disposable copy — seed must stay untouched.
    const copied = path.join(prep.workspace.workDir, 'TwoStorey_OffsetGrid.dwg');
    fs.writeFileSync(copied, 'MUTATED-DWG', 'utf8');
    expect(fs.readFileSync(path.join(fixturesRootDir(lib), 'TwoStorey_OffsetGrid.dwg'), 'utf8')).toBe('SEED-DWG-V1');

    const artifacts = preserveFailureArtifacts(prep.workspace, lib);
    expect(artifacts.some((a) => a.kind === 'drawing' && a.label === 'TwoStorey_OffsetGrid.dwg')).toBe(true);

    cleanupDisposableWorkspace(prep.workspace);
    expect(fs.existsSync(prep.workspace.workDir)).toBe(false);
  });

  it('quarantines dirty workspace on timeout and removes temp directory', () => {
    const lib = makeTempLib();
    const prep = prepareDisposableWorkspace(lib, 'RUN-2', 'TC-2', 'ATT-2', {
      seedFiles: ['TwoStorey_OffsetGrid.dwg'],
    });
    expect(prep.ok).toBe(true);
    if (!prep.ok) return;

    const q = quarantineDirtyWorkspace(prep.workspace, lib, 'Timed out after 120000ms');
    expect(fs.existsSync(path.join(q.quarantineDir, 'quarantine-meta.json'))).toBe(true);
    expect(fs.existsSync(path.join(q.quarantineDir, 'TwoStorey_OffsetGrid.dwg'))).toBe(true);
    expect(fs.existsSync(prep.workspace.workDir)).toBe(false);
  });

  it('does not follow a pre-existing link in a quarantine destination', () => {
    const lib = makeTempLib();
    const external = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-quarantine-outside-'));
    tempDirs.push(external);
    const prep = prepareDisposableWorkspace(lib, 'RUN-Q', 'TC-Q', 'ATT-Q', { seedFiles: ['TwoStorey_OffsetGrid.dwg'] });
    expect(prep.ok).toBe(true);
    if (!prep.ok) return;
    try {
      fs.mkdirSync(path.join(prep.workspace.workDir, 'nested'));
      fs.writeFileSync(path.join(prep.workspace.workDir, 'nested', 'output.txt'), 'output');
      const quarantine = path.join(lib, 'testing', 'runs', 'RUN-Q', 'quarantined', 'TC-Q-ATT-Q');
      fs.mkdirSync(quarantine, { recursive: true });
      fs.symlinkSync(external, path.join(quarantine, 'nested'), 'junction');
      expect(() => quarantineDirtyWorkspace(prep.workspace, lib, 'timeout')).toThrow(/link/i);
      expect(fs.readdirSync(external)).toEqual([]);
    } finally {
      cleanupDisposableWorkspace(prep.workspace);
    }
  });
});
