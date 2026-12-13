/**
 * Persisted repair jobs. Approval enqueues one job. A second approval
 * while that job is open does not start another. The retry budget counts
 * distinct job ids.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { TestCaseResult, TestRun } from '../testing/types.js';

export const REPRODUCTION_FAILURES = 2;
export const REPAIR_JOB_LIMIT = 3;

export type RepairReproduction = {
  caseId: string;
  rerunCommand?: string;
  fixtureName?: string;
  caseRevision?: string;
  dataRow?: string;
  buildCommit?: string;
};

export type RepairJobStatus = 'queued' | 'running' | 'awaiting_merge' | 'merged' | 'failed';

type RepairRecord = {
  taskId: string;
  jobId: string;
  attemptIds: string[];
  unsuccessfulJobIds: string[];
  status: RepairJobStatus;
  reproduction: RepairReproduction;
  caseFingerprint?: string;
  expectationChangeAccepted?: boolean;
  mergeCommit?: string;
};

type DispatchFile = { repairs: Record<string, RepairRecord> };

function dispatchFile(libraryRoot: string): string {
  return path.join(libraryRoot, 'testing', 'repair-dispatch.json');
}

function readFile(libraryRoot: string): DispatchFile {
  const file = dispatchFile(libraryRoot);
  if (!fs.existsSync(file)) return { repairs: {} };
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as DispatchFile;
    return parsed?.repairs ? parsed : { repairs: {} };
  } catch {
    return { repairs: {} };
  }
}

function writeFile(libraryRoot: string, data: DispatchFile): void {
  const file = dispatchFile(libraryRoot);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

export function repairRecord(libraryRoot: string, taskId: string): RepairRecord | undefined {
  return readFile(libraryRoot).repairs[taskId];
}

export function buildKey(run: TestRun): string {
  return run.buildMetadata?.commitSha || run.buildMetadata?.productVersion || '';
}

export function configKey(run: TestRun, result: TestCaseResult): string {
  return [
    run.buildMetadata?.fixtureRevision ?? '',
    run.buildMetadata?.runnerConfig ?? '',
    result.fixtureName ?? '',
    result.caseRevision ?? '',
    result.dataRow ?? '',
  ].join('|');
}

export function observedOnBuild(
  runs: readonly TestRun[],
  caseId: string,
  build: string,
  config: string,
): { passed: boolean; failures: number } {
  let passed = false;
  let failures = 0;
  for (const run of runs) {
    if (buildKey(run) !== build) continue;
    for (const result of run.results) {
      if (result.caseId !== caseId) continue;
      if (configKey(run, result) !== config) continue;
      if (result.status === 'passed') passed = true;
      if (result.status === 'failed' || result.status === 'error') failures += 1;
    }
  }
  return { passed, failures };
}

export function fingerprintRepairTarget(libraryRoot: string, caseId: string): string | undefined {
  const safe = caseId.replace(/[^a-zA-Z0-9_-]/g, '');
  const caseFile = path.join(libraryRoot, 'testing', 'cases', `${safe}.json`);
  if (!fs.existsSync(caseFile)) return undefined;
  const hash = crypto.createHash('sha256');
  const caseText = fs.readFileSync(caseFile);
  hash.update(caseText);
  const paths = new Set<string>();
  for (const match of caseText.toString('utf8').matchAll(/"goldenRelativePath"\s*:\s*"([^"]+)"/g)) {
    const relative = match[1];
    if (relative) paths.add(relative);
  }
  for (const relative of [...paths].sort()) {
    const absolute = path.join(libraryRoot, 'testing', 'fixtures', relative);
    if (fs.existsSync(absolute) && fs.statSync(absolute).isFile()) hash.update(fs.readFileSync(absolute));
  }
  return hash.digest('hex');
}

export function rememberRepair(
  libraryRoot: string,
  taskId: string,
  input: { reproduction: RepairReproduction; caseFingerprint?: string },
): void {
  const data = readFile(libraryRoot);
  const existing = data.repairs[taskId];
  data.repairs[taskId] = {
    taskId,
    jobId: existing?.jobId ?? '',
    attemptIds: existing?.attemptIds ?? [],
    unsuccessfulJobIds: existing?.unsuccessfulJobIds ?? [],
    status: existing?.status ?? 'failed',
    reproduction: input.reproduction,
    caseFingerprint: input.caseFingerprint ?? existing?.caseFingerprint,
    expectationChangeAccepted: existing?.expectationChangeAccepted,
    mergeCommit: existing?.mergeCommit,
  };
  if (!existing) data.repairs[taskId]!.status = 'failed';
  writeFile(libraryRoot, data);
}

const OPEN_JOB: ReadonlySet<RepairJobStatus> = new Set(['queued', 'running', 'awaiting_merge']);

export function prepareRepairDispatch(libraryRoot: string, taskId: string):
  | { applies: false }
  | { applies: true; ok: false; duplicate: true; jobId: string; message: string }
  | { applies: true; ok: true; duplicate: false; jobId: string; attemptId: string; prompt: string } {
  const data = readFile(libraryRoot);
  const record = data.repairs[taskId];
  if (!record) return { applies: false };
  if (record.jobId && OPEN_JOB.has(record.status)) {
    return {
      applies: true,
      ok: false,
      duplicate: true,
      jobId: record.jobId,
      message: `Repair job ${record.jobId} is already ${record.status.replace('_', ' ')}. Approval will not start another.`,
    };
  }
  if (record.unsuccessfulJobIds.length >= REPAIR_JOB_LIMIT) {
    return {
      applies: true,
      ok: false,
      duplicate: true,
      jobId: record.jobId,
      message: `${record.unsuccessfulJobIds.length} repair jobs have failed. The Test Lead has the investigation back.`,
    };
  }
  const jobId = crypto.randomUUID();
  record.jobId = jobId;
  record.attemptIds = [...record.attemptIds, jobId];
  record.status = 'queued';
  data.repairs[taskId] = record;
  writeFile(libraryRoot, data);
  return { applies: true, ok: true, duplicate: false, jobId, attemptId: jobId, prompt: repairPrompt(record) };
}

function repairPrompt(record: RepairRecord): string {
  const repro = record.reproduction;
  return [
    'Reproduction for this ATF defect. Work on the isolated branch this job creates.',
    `Case: ${repro.caseId}.`,
    repro.rerunCommand ? `Rerun: ${repro.rerunCommand}` : 'No rerun command was recorded.',
    repro.fixtureName ? `Fixture: ${repro.fixtureName}.` : '',
    repro.caseRevision ? `Case revision: ${repro.caseRevision}.` : '',
    repro.dataRow ? `Data row: ${repro.dataRow}.` : '',
    repro.buildCommit ? `Build that failed: ${repro.buildCommit}.` : '',
    'Run the same independent harness expectations on the original build and on this branch.',
    'The original build must fail for the expected reason and this branch must pass for that reason.',
    'Leave the probe, the baseline, and the expected result unchanged unless this task already records that change as accepted.',
    'Do not merge. Merge stays on the existing approval.',
  ].filter(Boolean).join('\n');
}

export function markRepairJob(libraryRoot: string, taskId: string, status: 'running' | 'awaiting_merge'): void {
  const data = readFile(libraryRoot);
  const record = data.repairs[taskId];
  if (!record?.jobId) return;
  record.status = status;
  writeFile(libraryRoot, data);
}

export function markRepairJobFailed(libraryRoot: string, taskId: string):
  | { applies: false }
  | { applies: true; counted: boolean; attempts: number; jobId: string } {
  const data = readFile(libraryRoot);
  const record = data.repairs[taskId];
  if (!record?.jobId) return { applies: false };
  const counted = !record.unsuccessfulJobIds.includes(record.jobId);
  if (counted) record.unsuccessfulJobIds = [...record.unsuccessfulJobIds, record.jobId];
  record.status = 'failed';
  writeFile(libraryRoot, data);
  return { applies: true, counted, attempts: record.unsuccessfulJobIds.length, jobId: record.jobId };
}

export function noteRepairMerged(libraryRoot: string, taskId: string, commitSha: string): void {
  const data = readFile(libraryRoot);
  const record = data.repairs[taskId];
  if (!record) return;
  record.status = 'merged';
  record.mergeCommit = commitSha;
  writeFile(libraryRoot, data);
}

export function repairMergeGate(libraryRoot: string, taskId: string):
  | { applies: false }
  | { applies: true; ok: true }
  | { applies: true; ok: false; message: string } {
  const record = repairRecord(libraryRoot, taskId);
  if (!record) return { applies: false };
  if (taskAcceptsExpectationChange(libraryRoot, taskId)) record.expectationChangeAccepted = true;
  if (!record.caseFingerprint) return { applies: true, ok: true };
  const current = fingerprintRepairTarget(libraryRoot, record.reproduction.caseId);
  if (!current || current === record.caseFingerprint || record.expectationChangeAccepted) return { applies: true, ok: true };
  return {
    applies: true,
    ok: false,
    message: 'This repair changed the case, the baseline, or the expected result. Set fields.expectationChangeAccepted to true on the repair task before merge.',
  };
}

export function acceptRepairExpectationChange(libraryRoot: string, taskId: string): void {
  const data = readFile(libraryRoot);
  const record = data.repairs[taskId];
  if (!record) return;
  record.expectationChangeAccepted = true;
  writeFile(libraryRoot, data);
}

export function confirmingRun(libraryRoot: string, runs: readonly TestRun[], taskId: string):
  | { applies: false }
  | { applies: true; ok: false; message: string }
  | { applies: true; ok: true; run: TestRun; result: TestCaseResult } {
  const record = repairRecord(libraryRoot, taskId);
  if (!record) return { applies: false };
  if (!record.mergeCommit) {
    return { applies: true, ok: false, message: 'The repair stays open until it is merged and the case passes on that commit.' };
  }
  for (const run of runs) {
    const result = run.results.find((item) => item.caseId === record.reproduction.caseId);
    if (!result) continue;
    if (!commitMatches(run, record.mergeCommit)) continue;
    if (result.status !== 'passed') {
      return { applies: true, ok: false, message: 'The latest run of this case on the merge commit has not passed.' };
    }
    const mismatch = identityMismatch(record.reproduction, result);
    if (mismatch) return { applies: true, ok: false, message: mismatch };
    return { applies: true, ok: true, run, result };
  }
  return { applies: true, ok: false, message: 'The repair stays open until a rerun of this case passes on the merge commit.' };
}

function taskAcceptsExpectationChange(libraryRoot: string, taskId: string): boolean {
  const file = path.join(libraryRoot, 'tasks', `${taskId}.json`);
  if (!fs.existsSync(file)) return false;
  try {
    const task = JSON.parse(fs.readFileSync(file, 'utf8')) as { fields?: { expectationChangeAccepted?: boolean } };
    return task.fields?.expectationChangeAccepted === true;
  } catch {
    return false;
  }
}

function commitMatches(run: TestRun, mergeCommit: string): boolean {
  const sha = run.buildMetadata?.commitSha;
  if (!sha) return false;
  if (sha === mergeCommit) return true;
  return (run.buildMetadata?.ancestorCommits ?? []).includes(mergeCommit);
}

function identityMismatch(reproduction: RepairReproduction, result: TestCaseResult): string | undefined {
  if (reproduction.caseRevision && result.caseRevision !== reproduction.caseRevision) {
    return 'The passing run used a different case revision.';
  }
  if (reproduction.fixtureName && result.fixtureName !== reproduction.fixtureName) {
    return 'The passing run used a different fixture.';
  }
  if (reproduction.dataRow && result.dataRow !== reproduction.dataRow) {
    return 'The passing run used a different data row.';
  }
  return undefined;
}

/** Reads the flag from the task file when a person accepted an expectation change there. */
export function syncExpectationAcceptance(libraryRoot: string, taskId: string, accepted: boolean): void {
  if (!accepted) return;
  acceptRepairExpectationChange(libraryRoot, taskId);
}
