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
});
