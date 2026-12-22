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
  return value.replace(/[^a-zA-Z0-9._-]/g, '_');
}

export function prepareDisposableWorkspace(
  libraryRoot: string,
  runId: string,
  caseId: string,
  attemptId: string,
  spec: FixtureSpec,
): { ok: true; workspace: DisposableWorkspace } | { ok: false; error: string } {
  const baseTemp = path.join(os.tmpdir(), 'atf-workspaces', safeSegment(runId), safeSegment(caseId), safeSegment(attemptId));
  fs.mkdirSync(baseTemp, { recursive: true });
  const fixturesRoot = fixturesRootDir(libraryRoot);
  const copiedFiles: string[] = [];

  for (const rel of spec.seedFiles) {
    const cleanRel = rel.replace(/\\/g, '/').replace(/^\/+/, '');
    if (cleanRel.includes('..')) {
      return { ok: false, error: `Invalid fixture path (traversal not allowed): ${rel}` };
    }
    const src = path.join(fixturesRoot, cleanRel);
    if (!fs.existsSync(src)) {
      return {
        ok: false,
        error: `Drawing fixture missing before launch: ${cleanRel}. The NX process was not started.`,
      };
    }
    const dst = path.join(baseTemp, cleanRel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
    // Ensure copied file is writable in the disposable workspace even if seed is read-only.
    try {
      fs.chmodSync(dst, 0o666);
    } catch {
      // ignore chmod failures on restricted volumes
    }
    copiedFiles.push(cleanRel);
  }

  return {
    ok: true,
    workspace: { runId, caseId, attemptId, workDir: baseTemp, copiedFiles },
  };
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
  const destRoot = path.join(
    libraryRoot,
    'testing',
    'runs',
    safeSegment(workspace.runId),
    'artifacts',
    safeSegment(workspace.caseId),
  );
  fs.mkdirSync(destRoot, { recursive: true });

  const candidates = new Set<string>([...workspace.copiedFiles, ...extraRelativeFiles]);
  // Also collect any top-level output files created inside workDir.
  if (fs.existsSync(workspace.workDir)) {
    for (const entry of fs.readdirSync(workspace.workDir, { withFileTypes: true })) {
      if (entry.isFile()) candidates.add(entry.name);
    }
  }

  const refs: TestArtifactRef[] = [];
  for (const rel of candidates) {
    const src = path.join(workspace.workDir, rel);
    if (!fs.existsSync(src) || !fs.statSync(src).isFile()) continue;
    const dst = path.join(destRoot, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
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
  const qDir = path.join(
    libraryRoot,
    'testing',
    'runs',
    safeSegment(workspace.runId),
    'quarantined',
    `${safeSegment(workspace.caseId)}-${safeSegment(workspace.attemptId)}`,
  );
  fs.mkdirSync(qDir, { recursive: true });
  if (fs.existsSync(workspace.workDir)) {
    fs.cpSync(workspace.workDir, qDir, { recursive: true });
  }
  atomicWriteText(
    path.join(qDir, 'quarantine-meta.json'),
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
  if (fs.existsSync(workspace.workDir)) {
    fs.rmSync(workspace.workDir, { recursive: true, force: true });
  }
}
