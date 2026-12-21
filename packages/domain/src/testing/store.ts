import fs from 'node:fs';
import path from 'node:path';
import { captureRunFailures, queueCoverageGaps } from '../workforce/failureLoop.js';
import type { TestCase, TestRun, TestSuite, TestTarget } from './types.js';
import { defaultTierForKind, makeTestingId, validateTestCase, validateTestSuite, validateTestTarget } from './validate.js';

function testingRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'testing');
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, filePath);
}

function safeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '');
}

function readJsonDir<T>(dir: string): T[] {
  if (!fs.existsSync(dir)) return [];
  const out: T[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(dir, entry.name), 'utf8')) as T;
      out.push(parsed);
    } catch {
      // Skip malformed JSON files rather than crashing the whole list.
    }
  }
  return out;
}

// ── Targets ──────────────────────────────────────────────────────────────────

export function listTestTargets(libraryRoot: string): TestTarget[] {
  return readJsonDir<TestTarget>(path.join(testingRoot(libraryRoot), 'targets'))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function getTestTarget(libraryRoot: string, id: string): TestTarget | undefined {
  const file = path.join(testingRoot(libraryRoot), 'targets', `${safeId(id)}.json`);
  if (!fs.existsSync(file)) return undefined;
  return JSON.parse(fs.readFileSync(file, 'utf8')) as TestTarget;
}

export function saveTestTarget(
  libraryRoot: string,
  input: Omit<TestTarget, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
): { ok: true; target: TestTarget } | { ok: false; errors: string[] } {
  const check = validateTestTarget(input);
  if (!check.ok) return check;
  const now = new Date().toISOString();
  const id = input.id ? safeId(input.id) : makeTestingId('TGT');
  const existing = input.id ? getTestTarget(libraryRoot, id) : undefined;
  const target: TestTarget = {
    ...input,
    id,
    name: input.name.trim(),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  writeJsonAtomic(path.join(testingRoot(libraryRoot), 'targets', `${id}.json`), target);
  return { ok: true, target };
}

export function deleteTestTarget(libraryRoot: string, id: string): boolean {
  const file = path.join(testingRoot(libraryRoot), 'targets', `${safeId(id)}.json`);
  if (!fs.existsSync(file)) return false;
  fs.unlinkSync(file);
  return true;
}

// ── Cases ────────────────────────────────────────────────────────────────────

export function listTestCases(libraryRoot: string): TestCase[] {
  return readJsonDir<TestCase>(path.join(testingRoot(libraryRoot), 'cases'))
    .sort((a, b) => a.folder.localeCompare(b.folder) || a.title.localeCompare(b.title));
}

export function getTestCase(libraryRoot: string, id: string): TestCase | undefined {
  const file = path.join(testingRoot(libraryRoot), 'cases', `${safeId(id)}.json`);
  if (!fs.existsSync(file)) return undefined;
  return JSON.parse(fs.readFileSync(file, 'utf8')) as TestCase;
}

export function saveTestCase(
  libraryRoot: string,
  input: Omit<TestCase, 'id' | 'createdAt' | 'updatedAt' | 'tier' | 'priority' | 'status' | 'folder'> & {
    id?: string;
    folder?: string;
    tier?: TestCase['tier'];
    priority?: TestCase['priority'];
    status?: TestCase['status'];
  },
): { ok: true; testCase: TestCase } | { ok: false; errors: string[] } {
  const normalized: Partial<TestCase> = {
    ...input,
    folder: input.folder?.trim() || 'General',
    tier: input.tier ?? defaultTierForKind(input.kind),
    priority: input.priority ?? 'medium',
    status: input.status ?? 'active',
  };
  const check = validateTestCase(normalized);
  if (!check.ok) return check;

  const now = new Date().toISOString();
  const id = input.id ? safeId(input.id) : makeTestingId('TC');
  const existing = input.id ? getTestCase(libraryRoot, id) : undefined;
  const testCase: TestCase = {
    ...(normalized as Omit<TestCase, 'id' | 'createdAt' | 'updatedAt'>),
    id,
    title: input.title.trim(),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  writeJsonAtomic(path.join(testingRoot(libraryRoot), 'cases', `${id}.json`), testCase);
  return { ok: true, testCase };
}

export function deleteTestCase(libraryRoot: string, id: string): boolean {
  const caseId = safeId(id);
  const file = path.join(testingRoot(libraryRoot), 'cases', `${caseId}.json`);
  if (!caseId || !fs.existsSync(file)) return false;
  const suitesDir = path.join(testingRoot(libraryRoot), 'suites');
  if (fs.existsSync(suitesDir)) {
    for (const entry of fs.readdirSync(suitesDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      try {
        const suite = JSON.parse(fs.readFileSync(path.join(suitesDir, entry.name), 'utf8')) as Partial<TestSuite>;
        if (!Array.isArray(suite.caseIds) || suite.caseIds.includes(caseId)) return false;
      } catch {
        return false;
      }
    }
  }
  fs.unlinkSync(file);
  return true;
}

// ── Suites

export function listTestSuites(libraryRoot: string): TestSuite[] {
  return readJsonDir<TestSuite>(path.join(testingRoot(libraryRoot), 'suites'))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function getTestSuite(libraryRoot: string, id: string): TestSuite | undefined {
  const file = path.join(testingRoot(libraryRoot), 'suites', `${safeId(id)}.json`);
  if (!fs.existsSync(file)) return undefined;
  return JSON.parse(fs.readFileSync(file, 'utf8')) as TestSuite;
}

export function saveTestSuite(
  libraryRoot: string,
  input: Omit<TestSuite, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
): { ok: true; suite: TestSuite } | { ok: false; errors: string[] } {
  const check = validateTestSuite(input);
  if (!check.ok) return check;
  const now = new Date().toISOString();
  const id = input.id ? safeId(input.id) : makeTestingId('TS');
  const existing = input.id ? getTestSuite(libraryRoot, id) : undefined;
  const suite: TestSuite = {
    ...input,
    id,
    name: input.name.trim(),
    caseIds: [...new Set(input.caseIds)],
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  writeJsonAtomic(path.join(testingRoot(libraryRoot), 'suites', `${id}.json`), suite);
  return { ok: true, suite };
}

export function deleteTestSuite(libraryRoot: string, id: string): boolean {
  const file = path.join(testingRoot(libraryRoot), 'suites', `${safeId(id)}.json`);
  if (!fs.existsSync(file)) return false;
  fs.unlinkSync(file);
  return true;
}

// ── Runs ─────────────────────────────────────────────────────────────────────

export function saveTestRun(libraryRoot: string, run: TestRun): void {
  const runDir = path.join(testingRoot(libraryRoot), 'runs', safeId(run.id));
  writeJsonAtomic(path.join(runDir, 'run.json'), run);
  try {
    captureRunFailures(libraryRoot, run);
    queueCoverageGaps(libraryRoot);
  } catch {
    // The run file is already saved. A task-write problem must not hide the result.
  }
}

export function getTestRun(libraryRoot: string, runId: string): TestRun | undefined {
  const file = path.join(testingRoot(libraryRoot), 'runs', safeId(runId), 'run.json');
  if (!fs.existsSync(file)) return undefined;
  return JSON.parse(fs.readFileSync(file, 'utf8')) as TestRun;
}

export function listTestRuns(libraryRoot: string, limit = 50): TestRun[] {
  const runsDir = path.join(testingRoot(libraryRoot), 'runs');
  if (!fs.existsSync(runsDir)) return [];
  const runs: TestRun[] = [];
  for (const entry of fs.readdirSync(runsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const file = path.join(runsDir, entry.name, 'run.json');
    if (!fs.existsSync(file)) continue;
    try {
      runs.push(JSON.parse(fs.readFileSync(file, 'utf8')) as TestRun);
    } catch {
      // Skip corrupt run files.
    }
  }
  return runs
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .slice(0, Math.max(1, limit));
}

export function deleteTestRun(libraryRoot: string, runId: string): boolean {
  if (typeof runId !== 'string' || !runId || safeId(runId) !== runId) return false;
  const runsDir = path.join(testingRoot(libraryRoot), 'runs');
  if (!fs.existsSync(runsDir)) return false;
  const entry = fs.readdirSync(runsDir, { withFileTypes: true })
    .find((item) => item.name === runId && item.isDirectory());
  if (!entry) return false;
  fs.rmSync(path.join(runsDir, entry.name), { recursive: true, force: true });
  return true;
}
