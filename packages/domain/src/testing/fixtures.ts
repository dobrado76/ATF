/**
 * Disposable Fixture Manager & Dirty-Session Quarantine.
 * Copies read-only seed fixtures into isolated per-attempt temp workspaces,
 * preserves failure artifacts under <library>/testing/runs/<runId>/artifacts/<caseId>/,
 * quarantines timed-out / dirty workspaces, and cleans up passing workspaces.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { atomicWriteText } from '../atomicWriteText.js';
import { containedDirectory, containedPath } from './containedPaths.js';
import type { FixtureSpec, TestArtifactRef } from './types.js';

export type DisposableWorkspace = {
  runId: string;
  caseId: string;
  attemptId: string;
  workDir: string;
  copiedFiles: string[];
};

export function fixturesRootDir(libraryRoot: string): string {
  return path.join(libraryRoot, 'testing', 'fixtures');
}

function safeSegment(value: string): string {
  if (!/^[a-zA-Z0-9_-]+$/.test(value)) throw new Error('Invalid workspace identifier.');
  return value;
}

function checkedWorkspace(workspace: DisposableWorkspace): string {
  const relative = `atf-workspaces/${safeSegment(workspace.runId)}/${safeSegment(workspace.caseId)}/${safeSegment(workspace.attemptId)}`;
  const expected = path.dirname(containedPath(os.tmpdir(), `${relative}/.atf-workspace-marker`));
  if (path.resolve(expected).toLowerCase() !== path.resolve(workspace.workDir).toLowerCase()) {
    throw new Error('Workspace does not match its designated temporary directory.');
  }
  return expected;
}

export function prepareDisposableWorkspace(
  libraryRoot: string,
  runId: string,
  caseId: string,
  attemptId: string,
  spec: FixtureSpec,
): { ok: true; workspace: DisposableWorkspace } | { ok: false; error: string } {
  try {
    const baseTemp = containedDirectory(os.tmpdir(), `atf-workspaces/${safeSegment(runId)}/${safeSegment(caseId)}/${safeSegment(attemptId)}`);
    const copiedFiles: string[] = [];
    for (const rel of spec.seedFiles) {
      const cleanRel = rel.replace(/\\/g, '/');
      const src = containedPath(libraryRoot, `testing/fixtures/${cleanRel}`);
      if (!fs.existsSync(src)) {
        return { ok: false, error: `Drawing fixture missing before launch: ${cleanRel}. The NX process was not started.` };
      }
      const dst = containedPath(baseTemp, cleanRel, true);
      fs.copyFileSync(src, dst);
      fs.chmodSync(dst, 0o666);
      copiedFiles.push(cleanRel);
    }
    return { ok: true, workspace: { runId, caseId, attemptId, workDir: baseTemp, copiedFiles } };
  } catch (error) {
    return { ok: false, error: `Cannot prepare fixture workspace: ${error instanceof Error ? error.message : String(error)}` };
  }
}

function artifactKindForFile(filename: string): TestArtifactRef['kind'] {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.dwg' || ext === '.dxf') return 'drawing';
  if (ext === '.csv' || ext === '.json' || ext === '.xml') return 'export';
  if (ext === '.png' || ext === '.jpg' || ext === '.webp') return 'screenshot';
  return 'log';
}

export function preserveFailureArtifacts(
  workspace: DisposableWorkspace,
  libraryRoot: string,
  extraRelativeFiles: string[] = [],
): TestArtifactRef[] {
  const workDir = checkedWorkspace(workspace);
  const destRoot = containedDirectory(libraryRoot,
    `testing/runs/${safeSegment(workspace.runId)}/artifacts/${safeSegment(workspace.caseId)}`);

  const candidates = new Set<string>([...workspace.copiedFiles, ...extraRelativeFiles]);
  // Also collect any top-level output files created inside workDir.
  if (fs.existsSync(workDir)) {
    for (const entry of fs.readdirSync(workDir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) throw new Error('Workspace contains a link.');
      if (entry.isFile()) candidates.add(entry.name);
    }
  }

  const refs: TestArtifactRef[] = [];
  for (const rel of candidates) {
    const src = containedPath(workDir, rel);
    if (!fs.existsSync(src)) continue;
    const dst = containedPath(destRoot, rel, true);
    fs.copyFileSync(src, dst);
    const relativePath = path.relative(libraryRoot, dst).replace(/\\/g, '/');
    refs.push({
      kind: artifactKindForFile(rel),
      label: rel,
      relativePath,
    });
  }
  return refs;
}

/**
 * Quarantine a dirty or timed-out workspace so subsequent tests cannot read mutated state
 * while preserving full forensic evidence for diagnosis.
 */
export function quarantineDirtyWorkspace(
  workspace: DisposableWorkspace,
  libraryRoot: string,
  reason: string,
): { quarantineDir: string; relativePath: string } {
  const workDir = checkedWorkspace(workspace);
  const qDir = containedDirectory(libraryRoot,
    `testing/runs/${safeSegment(workspace.runId)}/quarantined/${safeSegment(workspace.caseId)}-${safeSegment(workspace.attemptId)}`);
  if (fs.existsSync(workDir)) {
    const copy = (relative: string) => {
      const directory = relative ? path.join(workDir, relative) : workDir;
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const name = relative ? `${relative}/${entry.name}` : entry.name;
        const full = path.join(workDir, ...name.split('/'));
        const stat = fs.lstatSync(full);
        if (stat.isSymbolicLink() || (!stat.isFile() && !stat.isDirectory())) {
          throw new Error('Workspace contains a link or unsupported file.');
        }
        if (stat.isDirectory()) {
          containedDirectory(qDir, name);
          copy(name);
        } else {
          const source = containedPath(workDir, name);
          const destination = containedPath(qDir, name, true);
          fs.copyFileSync(source, destination, fs.constants.COPYFILE_EXCL);
        }
      }
    };
    copy('');
  }
  atomicWriteText(
    containedPath(qDir, 'quarantine-meta.json'),
    JSON.stringify(
      {
        runId: workspace.runId,
        caseId: workspace.caseId,
        attemptId: workspace.attemptId,
        reason,
        quarantinedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
  );
  cleanupDisposableWorkspace(workspace);
  return {
    quarantineDir: qDir,
    relativePath: path.relative(libraryRoot, qDir).replace(/\\/g, '/'),
  };
}

export function cleanupDisposableWorkspace(workspace: DisposableWorkspace): void {
  const workDir = checkedWorkspace(workspace);
  if (fs.existsSync(workDir)) {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}
