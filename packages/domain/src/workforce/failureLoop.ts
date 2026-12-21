/**
 * Two loops for the Test Desk.
 * Every distinct failing result becomes one investigation task. Repeats update that task.
 * A reproducible ATF defect also becomes a repair task for the Software Engineer.
 * The repair waits for approval, then runs on a branch. Nothing here merges or edits product code.
 * The Test Lead also receives one task for each specified workflow the suite does not prove yet.
 */

import fs from 'node:fs';
import path from 'node:path';
import { generateEntityId, SCHEMA_VERSION, serializeCanonicalJson } from '@mmg/schemas';
import { isPlantedSelfCheckCase } from '../testing/selfCheck.js';
import type { TestCaseResult, TestRun } from '../testing/types.js';
import {
  REPRODUCTION_FAILURES,
  buildKey,
  configKey,
  confirmingRun,
  fingerprintRepairTarget,
  markRepairJobFailed,
  observedOnBuild,
  rememberRepair,
  type RepairReproduction,
} from './repairDispatch.js';
import { employeeByTemplate, ensureSoftwareEngineer, readOrg } from './testDesk.js';

export const REPAIR_ATTEMPT_LIMIT = 3;

export const REPAIR_CRITERIA = [
  'Use this failing case, or add a smaller regression that fails on the current build for this reason.',
  'Repair it on an isolated branch.',
  'The independent harness must show the original build failing and the candidate passing for the expected reason, then the relevant suite must pass.',
  'Do not merge. Merge stays on the existing approval.',
  'Changing an expected result, skipping a case, or quarantining it has to be written on this task before it happens.',
  'After merge, rerun the case on that commit. Close this task only when that run passes for the same case revision, fixture, and data row.',
  `After ${REPAIR_ATTEMPT_LIMIT} unsuccessful repair jobs, the investigation returns to the Test Lead. Repeated runs of one job count once.`,
].join('\n');

export type FailureCause =
  | 'atf_defect'
  | 'nx_defect'
  | 'broken_test'
  | 'worker_problem'
  | 'flaky'
  | 'inconclusive';

export type FailureRoute = 'software_engineer' | 'nx_team' | 'scripted_tester' | 'test_lead';

const CAUSES = new Set<FailureCause>(['atf_defect', 'nx_defect', 'broken_test', 'worker_problem', 'flaky', 'inconclusive']);

export type ClassifiedFailure = {
  cause: FailureCause;
  route: FailureRoute;
  /** True when this should also become a Software Engineer repair, once a rerun command exists. */
  repair: boolean;
};

export function classifyFailure(input: {
  caseId: string;
  kind?: string;
  failureCategory?: string;
  errorMessage?: string;
  folder?: string;
  tags?: string[];
  seenPassAndFail?: boolean;
  causeConfirmed?: string;
}): ClassifiedFailure {
  const confirmed = CAUSES.has(input.causeConfirmed as FailureCause) ? input.causeConfirmed as FailureCause : undefined;
  if (confirmed) return routeFor(confirmed, confirmed === 'atf_defect');
  if (input.seenPassAndFail) return routeFor('flaky', false);
  const category = input.failureCategory ?? '';
  if (category === 'timeout') return routeFor('inconclusive', false);
  if (category === 'fixture_error') return routeFor('broken_test', false);
  if (category === 'licence_unavailable' || category === 'aborted') return routeFor('worker_problem', false);
  if (category === 'infra_failure') return routeFor('worker_problem', false);
  if (input.kind === 'nx_adapter' && (category === 'product_failure' || category === 'modal_blocked')) return routeFor('nx_defect', false);
  if (category === 'product_failure' && (input.tags ?? []).includes('atf-defect') && !isPlantedSelfCheckCase(input.caseId)) {
    return routeFor('atf_defect', true);
  }
  return routeFor('inconclusive', false);
}

function routeFor(cause: FailureCause, repair: boolean): ClassifiedFailure {
  const route: FailureRoute = cause === 'atf_defect'
    ? 'software_engineer'
    : cause === 'nx_defect'
      ? 'nx_team'
      : cause === 'broken_test'
        ? 'scripted_tester'
        : 'test_lead';
  return { cause, route, repair };
}

export const ATF_PROOF_CATALOGUE: Array<{ id: string; title: string; detail: string; shippedIn?: 'self-check' }> = [
  { id: 'runner-pass', title: 'A passing command exits 0', detail: 'The runner reports exit 0 and a clean JUnit file.', shippedIn: 'self-check' },
  { id: 'runner-detect', title: 'A failing command is product_failure', detail: 'The runner reports exit 1 and keeps the rerun command.', shippedIn: 'self-check' },
  { id: 'runner-fixture', title: 'A missing fixture fails before launch', detail: 'The category is fixture_error and the process does not start.', shippedIn: 'self-check' },
  { id: 'runner-timeout', title: 'A timed-out command is a timeout', detail: 'The category is timeout.', shippedIn: 'self-check' },
  { id: 'nx-missing-member', title: 'A missing joist is named', detail: 'The report names J-03B and keeps the evidence and the rerun command.', shippedIn: 'self-check' },
  { id: 'nx-cut-drift', title: 'Cut-length drift is named', detail: 'The report names the member and cutLengthMm.', shippedIn: 'self-check' },
  { id: 'nx-stale-completion', title: 'A stale completion nonce is an infrastructure failure', detail: 'The harness reads the exit code and the category.', shippedIn: 'self-check' },
  { id: 'nx-unexpected-selection', title: 'Unexpected selection after a click', detail: 'A selection that is not the expected member fails the step, names the actual member, and keeps the rerun.' },
  { id: 'tester-author-run-rerun', title: 'Author, run, inspect, and rerun', detail: 'A second ATF instance creates a case, records a flow, inserts a checkpoint, runs it, inspects the failure, and reruns that row. The saved flow and run record have to match the screen.' },
  { id: 'operator-cancel', title: 'Cancellation leaves the desk usable', detail: 'After cancellation the run has the right status, the worker can take another job, and the seed fixture is intact.' },
  { id: 'operator-crash', title: 'Crash recovery', detail: 'A worker crash is visible, the run is not left looking green, and the next job can start.' },
  { id: 'operator-locator', title: 'Locator repair review', detail: 'A drifted locator stays a review item until a person accepts the repair.' },
  { id: 'operator-hitl', title: 'Computer Use approval and stop', detail: 'A session stays stopped until Approve. Stop ends it.' },
  { id: 'nx-intellicad', title: 'A small set on real IntelliCAD', detail: 'Keep the case labeled not trialled until it has been run on IntelliCAD. The mock suite does not stand in for that pass.' },
];

type TaskFile = {
  $schema: string;
  schemaVersion: string;
  id: string;
  entityType: 'task';
  title: string;
  description?: string;
  status: string;
  priority?: string;
  assignee?: string;
  parentTaskId?: string;
  completedAt?: string;
  tags?: string[];
  fields?: Record<string, unknown>;
  assignment?: {
    lifecycle?: string;
    workKind?: string;
    requesterEmployeeId?: string;
    assigneeEmployeeId?: string;
    supervisorEmployeeId?: string;
    acceptanceCriteria?: string;
    routedReason?: string;
    blockedReason?: string;
    inputRefs?: string[];
    evidence?: Array<{ kind: string; ref: string; note?: string; independent?: boolean }>;
  };
};

export type LoopTaskSummary = {
  id: string;
  title: string;
  loop: string;
  cause?: string;
  created: boolean;
};

function tasksDir(libraryRoot: string): string {
  return path.join(libraryRoot, 'tasks');
}

function writeTask(libraryRoot: string, task: TaskFile): void {
  const dir = tasksDir(libraryRoot);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${task.id}.json`);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, serializeCanonicalJson(task), 'utf8');
  fs.renameSync(tmp, file);
}

function readTasks(libraryRoot: string): TaskFile[] {
  const dir = tasksDir(libraryRoot);
  if (!fs.existsSync(dir)) return [];
  const tasks: TaskFile[] = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    try {
      tasks.push(JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) as TaskFile);
    } catch {
      // Skip a corrupt task file.
    }
  }
  return tasks;
}

function isOpen(task: TaskFile): boolean {
  return !['completed', 'cancelled', 'archived', 'rejected'].includes(task.status);
}

function fieldString(task: TaskFile | undefined, key: string): string | undefined {
  const value = task?.fields?.[key];
  return typeof value === 'string' ? value : undefined;
}

function openBySignature(tasks: TaskFile[], loop: string, signature: string): TaskFile | undefined {
  return tasks.find((task) => isOpen(task) && task.fields?.loop === loop && task.fields?.signature === signature);
}

function normalizeFailureMessage(message: string): string {
  return message
    .toLowerCase()
    .replace(/[a-z]:\\[^\s]+/gi, '<path>')
    .replace(/\/[^\s]+/g, '<path>')
    .replace(/\b\d+ms\b/g, '<ms>')
    .replace(/\b\d+\b/g, '<n>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

export function failureSignature(input: { caseId: string; failureCategory?: string; errorMessage?: string }): string {
  const message = normalizeFailureMessage(input.errorMessage ?? '');
  return `${input.caseId}|${input.failureCategory ?? ''}|${message}`;
}

function readRuns(libraryRoot: string): TestRun[] {
  const dir = path.join(libraryRoot, 'testing', 'runs');
  if (!fs.existsSync(dir)) return [];
  const runs: TestRun[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const file = path.join(dir, entry.name, 'run.json');
    if (!fs.existsSync(file)) continue;
    try {
      runs.push(JSON.parse(fs.readFileSync(file, 'utf8')) as TestRun);
    } catch {
      // Skip a corrupt run file.
    }
  }
  return runs.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

function matchingFailureRuns(runs: readonly TestRun[], run: TestRun, result: TestCaseResult): number {
  const build = buildKey(run);
  if (!build) return 0;
  const config = configKey(run, result);
  const signature = failureSignature(result);
  return new Set(runs.filter((candidate) => buildKey(candidate) === build && candidate.results.some((item) =>
    (item.status === 'failed' || item.status === 'error')
    && failureSignature(item) === signature
    && configKey(candidate, item) === config,
  )).map((candidate) => candidate.id)).size;
}

function caseFile(libraryRoot: string, caseId: string): { folder?: string; tags?: string[]; kind?: string; fixture?: string; updatedAt?: string } {
  const file = path.join(libraryRoot, 'testing', 'cases', `${caseId.replace(/[^a-zA-Z0-9_-]/g, '')}.json`);
  if (!fs.existsSync(file)) return {};
  try {
    const tc = JSON.parse(fs.readFileSync(file, 'utf8')) as {
      folder?: string;
      tags?: string[];
      kind?: string;
      updatedAt?: string;
      fixtureSpec?: { seedFiles?: string[] };
      nxSpec?: { drawingFile?: string };
    };
    const fixture = [...(tc.fixtureSpec?.seedFiles ?? []), tc.nxSpec?.drawingFile].filter(Boolean).join(', ');
    return {
      folder: tc.folder,
      tags: tc.tags,
      kind: tc.kind,
      ...(tc.updatedAt ? { updatedAt: tc.updatedAt } : {}),
      ...(fixture ? { fixture } : {}),
    };
  } catch {
    return {};
  }
}

function buildLabel(run: TestRun): string {
  return run.buildMetadata?.commitSha || run.buildMetadata?.productVersion || run.id;
}

function causeSentence(cause: FailureCause): string {
  switch (cause) {
    case 'atf_defect': return 'Suggested cause: an ATF defect. The Software Engineer repairs it on a branch after approval.';
    case 'nx_defect': return 'Suggested cause: an NX defect. Hand this reproduction to the NX team. Do not change ATF so this assertion passes.';
    case 'broken_test': return 'Suggested cause: a broken test or fixture. The Scripted Tester repairs the test.';
    case 'worker_problem': return 'Suggested cause: a worker problem. It stays with the Test Lead.';
    case 'flaky': return 'This result is flaky. It stays open for investigation and does not open a repair.';
    default: return 'Suggested cause: inconclusive. It stays open for investigation and does not open a repair.';
  }
}

function blankTask(id: string, title: string, status: string): TaskFile {
  return {
    $schema: 'mmg://schemas/task/1.0.0',
    schemaVersion: SCHEMA_VERSION,
    id,
    entityType: 'task',
    title,
    status,
  };
}

function evidenceFor(result: TestCaseResult, run: TestRun): Array<{ kind: string; ref: string; note?: string; independent?: boolean }> {
  const items: Array<{ kind: string; ref: string; note?: string; independent?: boolean }> = [
    { kind: 'run', ref: run.id, ...(result.errorMessage ? { note: result.errorMessage.slice(0, 240) } : {}), independent: true },
  ];
  if (result.rerunCommand) items.push({ kind: 'rerun', ref: result.rerunCommand, independent: true });
  for (const artifact of result.artifacts.slice(0, 4)) {
    items.push({ kind: artifact.kind, ref: artifact.relativePath, note: artifact.label });
  }
  return items;
}

export function captureRunFailures(libraryRoot: string, run: TestRun): { investigations: LoopTaskSummary[]; repairs: LoopTaskSummary[]; skippedPlanted: number } {
  const org = readOrg(libraryRoot);
  if (!org?.organizationId) return { investigations: [], repairs: [], skippedPlanted: 0 };
  const leadId = employeeByTemplate(org, 'test_lead').id;
  if (!leadId) return { investigations: [], repairs: [], skippedPlanted: 0 };
  const testerId = employeeByTemplate(org, 'scripted_tester').id ?? leadId;
  const engineer = ensureSoftwareEngineer(libraryRoot);
  const engineerId = engineer.employeeId;
  const history = readRuns(libraryRoot);
  const tasks = readTasks(libraryRoot);
  const investigations: LoopTaskSummary[] = [];
  const repairs: LoopTaskSummary[] = [];
  let skippedPlanted = 0;

  for (const result of run.results) {
    if (result.status === 'passed') {
      notePass(libraryRoot, tasks, run, result);
      continue;
    }
    if (result.status === 'skipped') continue;
    if (isPlantedSelfCheckCase(result.caseId)) {
      skippedPlanted += 1;
      continue;
    }
    const caseInfo = { ...caseFile(libraryRoot, result.caseId), kind: result.kind };
    const identity = withIdentity(result, caseInfo);
    const observed = observedOnBuild(history, result.caseId, buildKey(run), configKey(run, identity));
    const saved = upsertFailure(libraryRoot, tasks, {
      run,
      result: identity,
      leadId,
      testerId,
      engineerId,
      seenPassAndFail: observed.passed && observed.failures > 0,
      reproduced: matchingFailureRuns(history, run, identity) >= REPRODUCTION_FAILURES,
      caseInfo,
    });
    investigations.push(saved.investigation);
    if (saved.repair) repairs.push(saved.repair);
  }
  return { investigations, repairs, skippedPlanted };
}

export function confirmInvestigationCause(libraryRoot: string, input: {
  taskId: string;
  cause: FailureCause;
  evidence: string;
}): { ok: true; investigation: LoopTaskSummary; repair?: LoopTaskSummary } | { ok: false; message: string } {
  if (!CAUSES.has(input.cause) || !input.evidence.trim()) return { ok: false, message: 'A valid cause and supporting evidence are required.' };
  const tasks = readTasks(libraryRoot);
  const task = tasks.find((item) => item.id === input.taskId && item.fields?.loop === 'investigation' && isOpen(item));
  if (!task) return { ok: false, message: 'Open failure investigation not found.' };
  const previous = fieldString(task, 'causeConfirmed');
  if (previous && previous !== input.cause) return { ok: false, message: 'This investigation already has a confirmed cause; review any existing repair before changing it.' };
  const signature = fieldString(task, 'signature');
  const runIds = Array.isArray(task.fields?.runIds) ? task.fields.runIds.map(String) : [];
  const history = readRuns(libraryRoot);
  const run = history.find((item) => runIds.includes(item.id) && item.results.some((result) => failureSignature(result) === signature && (result.status === 'failed' || result.status === 'error')));
  const result = run?.results.find((item) => failureSignature(item) === signature && (item.status === 'failed' || item.status === 'error'));
  if (!run || !result) return { ok: false, message: 'Recorded failure evidence is unavailable; no classification was changed.' };
  const org = readOrg(libraryRoot);
  const leadId = org && employeeByTemplate(org, 'test_lead').id;
  if (!org || !leadId) return { ok: false, message: 'A Test Lead is required.' };
  const testerId = employeeByTemplate(org, 'scripted_tester').id ?? leadId;
  const engineerId = employeeByTemplate(org, 'software_engineer').id;
  const caseInfo = { ...caseFile(libraryRoot, result.caseId), kind: result.kind };
  const identity = withIdentity(result, caseInfo);
  const observed = observedOnBuild(history, result.caseId, buildKey(run), configKey(run, identity));
  task.fields = { ...task.fields, causeConfirmed: input.cause, causeEvidence: fieldString(task, 'causeEvidence') ?? input.evidence.trim() };
  const saved = upsertFailure(libraryRoot, tasks, {
    run, result: identity, leadId, testerId, engineerId,
    seenPassAndFail: observed.passed && observed.failures > 0,
    reproduced: matchingFailureRuns(history, run, identity) >= REPRODUCTION_FAILURES,
    caseInfo,
  });
  return { ok: true, ...saved };
}

export function captureHarnessMiss(libraryRoot: string, input: {
  id: string;
  title: string;
  reasons: string[];
  text?: string;
  rerunCommand?: string;
  runId?: string;
}): LoopTaskSummary | undefined {
  const org = readOrg(libraryRoot);
  if (!org?.organizationId) return undefined;
  const leadId = employeeByTemplate(org, 'test_lead').id;
  if (!leadId) return undefined;
  const engineerId = ensureSoftwareEngineer(libraryRoot).employeeId;
  if (!engineerId) return undefined;
  const tasks = readTasks(libraryRoot);
  const signature = `harness|${input.id}`;
  const result: TestCaseResult = {
    caseId: input.id,
    caseTitle: input.title,
    kind: 'cli',
    tier: 'algorithmic',
    status: 'failed',
    failureCategory: 'product_failure',
    startedAt: new Date().toISOString(),
    endedAt: new Date().toISOString(),
    durationMs: 0,
    errorMessage: input.reasons.join('; '),
    rerunCommand: input.rerunCommand,
    assertions: [],
    artifacts: [],
  };
  const run: TestRun = {
    id: input.runId || `harness-${input.id}`,
    suiteName: 'ATF self-check',
    status: 'failed',
    startedAt: result.startedAt,
    durationMs: 0,
    counts: { total: 1, passed: 0, failed: 1, skipped: 0, blocked: 0, error: 0 },
    tierBreakdown: { algorithmic: 1, computerUseLocal: 0, computerUseFrontier: 0 },
    estimatedTokens: 0,
    results: [result],
  };
  const saved = upsertFailure(libraryRoot, tasks, {
    run,
    result,
    leadId,
    testerId: leadId,
    engineerId,
    seenPassAndFail: false,
    reproduced: true,
    caseInfo: { kind: 'cli', folder: 'ATF self-check', tags: ['atf-defect'] },
    signature,
    causeOverride: 'atf_defect',
    detail: input.text?.slice(0, 500),
  });
  return saved.repair ?? saved.investigation;
}

function withIdentity(
  result: TestCaseResult,
  caseInfo: { fixture?: string; updatedAt?: string },
): TestCaseResult {
  return {
    ...result,
    ...(result.fixtureName || !caseInfo.fixture ? {} : { fixtureName: caseInfo.fixture }),
    ...(result.caseRevision || !caseInfo.updatedAt ? {} : { caseRevision: caseInfo.updatedAt }),
  };
}

function notePass(libraryRoot: string, tasks: TaskFile[], run: TestRun, result: TestCaseResult): void {
  const identity = withIdentity(result, caseFile(libraryRoot, result.caseId));
  const observed = observedOnBuild(readRuns(libraryRoot), result.caseId, buildKey(run), configKey(run, identity));
  if (!(observed.passed && observed.failures > 0)) return;
  for (const task of tasks) {
    if (!isOpen(task) || task.fields?.loop !== 'investigation' || task.fields?.caseId !== result.caseId) continue;
    const runIds = Array.isArray(task.fields.runIds) ? task.fields.runIds.map(String) : [];
    if (!runIds.includes(run.id)) runIds.push(run.id);
    const confirmed = fieldString(task, 'causeConfirmed');
    task.fields = { ...task.fields, runIds, seenPass: true };
    if (!confirmed) {
      task.fields.cause = 'flaky';
      task.fields.route = 'test_lead';
      task.description = `${task.description ?? ''}\nThis case passed and failed on the same build and configuration. Treat it as flaky until the cause is confirmed.`.trim();
    }
    writeTask(libraryRoot, task);
  }
}

function upsertFailure(libraryRoot: string, tasks: TaskFile[], input: {
  run: TestRun;
  result: TestCaseResult;
  leadId: string;
  testerId: string;
  engineerId?: string;
  seenPassAndFail: boolean;
  reproduced: boolean;
  caseInfo: { folder?: string; tags?: string[]; kind?: string; fixture?: string; updatedAt?: string };
  signature?: string;
  causeOverride?: FailureCause;
  detail?: string;
}): { investigation: LoopTaskSummary; repair?: LoopTaskSummary } {
  const signature = input.signature ?? failureSignature(input.result);
  const existing = openBySignature(tasks, 'investigation', signature);
  const confirmed = fieldString(existing, 'causeConfirmed');
  const classified = input.causeOverride
    ? routeFor(input.causeOverride, input.causeOverride === 'atf_defect')
    : classifyFailure({
      caseId: input.result.caseId,
      kind: input.caseInfo.kind,
      failureCategory: input.result.failureCategory,
      errorMessage: input.result.errorMessage,
      folder: input.caseInfo.folder,
      tags: input.caseInfo.tags,
      seenPassAndFail: input.seenPassAndFail,
      causeConfirmed: confirmed,
    });
  const runIds = Array.isArray(existing?.fields?.runIds) ? existing.fields.runIds.map(String) : [];
  const created = !existing;
  const fresh = !runIds.includes(input.run.id);
  if (fresh) runIds.push(input.run.id);
  const assignee = assigneeFor(classified.route, input);
  const build = buildLabel(input.run);
  const fixture = input.caseInfo.fixture;
  const description = [
    causeSentence(classified.cause),
    `Occurrences: ${runIds.length}.`,
    `Build: ${build}.`,
    fixture ? `Fixture: ${fixture}.` : '',
    input.result.rerunCommand ? `Rerun: ${input.result.rerunCommand}` : 'No rerun command was recorded.',
    input.result.errorMessage ? `Evidence: ${input.result.errorMessage}` : '',
    input.detail ? `Harness: ${input.detail}` : '',
    'Confirm the cause and supporting evidence with the Test Lead before routing a repair.',
  ].filter(Boolean).join('\n');
  const investigation = existing ?? blankTask(generateEntityId('TASK'), `Investigate ${input.result.caseTitle || input.result.caseId}`, 'backlog');
  investigation.title = `Investigate ${input.result.caseTitle || input.result.caseId}`;
  investigation.description = description;
  investigation.status = investigation.status === 'founder_review' ? investigation.status : 'backlog';
  investigation.priority = classified.cause === 'flaky' ? 'medium' : 'high';
  investigation.tags = ['failure-loop', classified.cause];
  if (created) investigation.assignee = assignee;
  investigation.fields = {
    ...(investigation.fields ?? {}),
    loop: 'investigation',
    signature,
    cause: classified.cause,
    route: classified.route,
    caseId: input.result.caseId,
    occurrenceCount: runIds.length,
    runIds,
    ...(input.result.rerunCommand ? { rerunCommand: input.result.rerunCommand } : {}),
    build,
    ...(input.run.buildMetadata?.commitSha ? { buildCommit: input.run.buildMetadata.commitSha } : {}),
    ...(fixture ? { fixture } : {}),
    ...(confirmed ? { causeConfirmed: confirmed } : {}),
  };
  investigation.assignment = {
    ...(investigation.assignment ?? {}),
    lifecycle: investigation.assignment?.lifecycle ?? 'accepted',
    workKind: 'general',
    requesterEmployeeId: input.leadId,
    assigneeEmployeeId: created ? assignee : (investigation.assignment?.assigneeEmployeeId ?? assignee),
    supervisorEmployeeId: input.leadId,
    routedReason: causeSentence(classified.cause),
    acceptanceCriteria: 'Reproduce the failure from the rerun command and the saved evidence. Confirm the cause before anyone changes product code.',
    inputRefs: [input.run.id, input.result.caseId],
    evidence: [
      ...evidenceFor(input.result, input.run),
      { kind: 'note', ref: classified.cause, note: causeSentence(classified.cause), independent: true },
    ],
  };
  writeTask(libraryRoot, investigation);
  if (!existing) tasks.push(investigation);

  let repair: LoopTaskSummary | undefined;
  const reproducible = Boolean(input.result.rerunCommand)
    && classified.repair
    && !input.seenPassAndFail
    && classified.cause === 'atf_defect'
    && input.reproduced;
  if (reproducible && input.engineerId) {
    repair = ensureRepair(libraryRoot, tasks, investigation, input);
  }
  return {
    investigation: { id: investigation.id, title: investigation.title, loop: 'investigation', cause: classified.cause, created },
    ...(repair ? { repair } : {}),
  };
}

function assigneeFor(route: FailureRoute, input: { leadId: string; testerId: string; engineerId?: string }): string {
  if (route === 'scripted_tester') return input.testerId;
  if (route === 'software_engineer' && input.engineerId) return input.engineerId;
  return input.leadId;
}

function ensureRepair(libraryRoot: string, tasks: TaskFile[], investigation: TaskFile, input: {
  run: TestRun;
  result: TestCaseResult;
  leadId: string;
  engineerId?: string;
}): LoopTaskSummary {
  const signature = String(investigation.fields?.signature ?? '');
  const existing = openBySignature(tasks, 'repair', signature);
  const created = !existing;
  const repair = existing ?? blankTask(generateEntityId('TASK'), `Repair ${input.result.caseTitle || input.result.caseId}`, 'founder_review');
  repair.title = `Repair ${input.result.caseTitle || input.result.caseId}`;
  repair.status = repair.assignment?.lifecycle === 'awaiting_approval' || !repair.assignment?.lifecycle ? 'founder_review' : repair.status;
  repair.priority = 'high';
  repair.parentTaskId = investigation.id;
  repair.assignee = input.engineerId;
  repair.tags = ['failure-loop', 'atf-defect'];
  repair.description = [
    'Reproducible ATF defect.',
    input.result.rerunCommand ? `Rerun: ${input.result.rerunCommand}` : '',
    `Build that failed: ${buildLabel(input.run)}.`,
    input.result.errorMessage ?? '',
  ].filter(Boolean).join('\n');
  repair.fields = {
    ...(repair.fields ?? {}),
    loop: 'repair',
    signature,
    cause: 'atf_defect',
    caseId: input.result.caseId,
    investigationTaskId: investigation.id,
    ...(input.result.rerunCommand ? { rerunCommand: input.result.rerunCommand } : {}),
    build: buildLabel(input.run),
    ...(input.run.buildMetadata?.commitSha ? { openedOnCommit: input.run.buildMetadata.commitSha } : {}),
  };
  repair.assignment = {
    ...(repair.assignment ?? {}),
    lifecycle: repair.assignment?.lifecycle ?? 'awaiting_approval',
    workKind: 'software',
    requesterEmployeeId: input.leadId,
    assigneeEmployeeId: input.engineerId,
    supervisorEmployeeId: input.leadId,
    acceptanceCriteria: REPAIR_CRITERIA,
    routedReason: 'Reproducible ATF defect. Approval still has to happen before the branch change.',
    inputRefs: [input.run.id, input.result.caseId],
    evidence: evidenceFor(input.result, input.run),
  };
  writeTask(libraryRoot, repair);
  if (!existing) tasks.push(repair);
  const reproduction: RepairReproduction = {
    caseId: input.result.caseId,
    ...(input.result.rerunCommand ? { rerunCommand: input.result.rerunCommand } : {}),
    ...(input.result.fixtureName ? { fixtureName: input.result.fixtureName } : {}),
    ...(input.result.caseRevision ? { caseRevision: input.result.caseRevision } : {}),
    ...(input.result.dataRow ? { dataRow: input.result.dataRow } : {}),
    ...(input.run.buildMetadata?.commitSha ? { buildCommit: input.run.buildMetadata.commitSha } : {}),
  };
  rememberRepair(libraryRoot, repair.id, {
    reproduction,
    caseFingerprint: fingerprintRepairTarget(libraryRoot, input.result.caseId),
  });
  investigation.fields = { ...(investigation.fields ?? {}), repairTaskId: repair.id };
  writeTask(libraryRoot, investigation);
  return { id: repair.id, title: repair.title, loop: 'repair', cause: 'atf_defect', created };
}

export function noteRepairJobFailed(libraryRoot: string, taskId: string): { applies: false } | { applies: true; counted: boolean; attempts: number; escalated: boolean } {
  const marked = markRepairJobFailed(libraryRoot, taskId);
  if (!marked.applies) return { applies: false };
  const tasks = readTasks(libraryRoot);
  const repairTask = tasks.find((item) => item.id === taskId && item.fields?.loop === 'repair');
  if (!repairTask) return { applies: true, counted: marked.counted, attempts: marked.attempts, escalated: false };
  const investigation = tasks.find((item) => item.id === repairTask.parentTaskId);
  repairTask.fields = { ...(repairTask.fields ?? {}), unsuccessfulAttempts: marked.attempts };
  let escalated = false;
  if (marked.counted && marked.attempts >= REPAIR_ATTEMPT_LIMIT && !repairTask.fields.escalated && investigation) {
    escalated = true;
    const leadId = investigation.assignment?.supervisorEmployeeId ?? investigation.assignee ?? '';
    repairTask.fields.escalated = true;
    repairTask.assignment = {
      ...(repairTask.assignment ?? {}),
      lifecycle: 'revision_required',
      blockedReason: `${marked.attempts} repair jobs still fail. The Test Lead has the investigation back.`,
    };
    repairTask.status = 'in_progress';
    investigation.assignee = leadId;
    investigation.priority = 'critical';
    investigation.assignment = {
      ...(investigation.assignment ?? {}),
      assigneeEmployeeId: leadId,
      blockedReason: repairTask.assignment.blockedReason,
    };
    investigation.description = `${repairTask.assignment.blockedReason}\n${investigation.description ?? ''}`;
    investigation.fields = { ...(investigation.fields ?? {}), escalated: true };
    writeTask(libraryRoot, investigation);
  }
  writeTask(libraryRoot, repairTask);
  return { applies: true, counted: marked.counted, attempts: marked.attempts, escalated };
}

export function confirmRepairReady(libraryRoot: string, taskId: string):
  | { applies: false }
  | { applies: true; ok: false; message: string }
  | { applies: true; ok: true; runId: string; alsoCompleteIds: string[]; evidence: { kind: 'run'; ref: string; note: string; independent: true } } {
  const tasks = readTasks(libraryRoot);
  const task = tasks.find((item) => item.id === taskId);
  if (!task) return { applies: false };
  const loop = task.fields?.loop;
  const repair = loop === 'repair'
    ? task
    : loop === 'investigation' && fieldString(task, 'repairTaskId')
      ? tasks.find((item) => item.id === fieldString(task, 'repairTaskId'))
      : undefined;
  if (!repair) return { applies: false };
  const matched = confirmingRun(libraryRoot, readRuns(libraryRoot), repair.id);
  if (!matched.applies) return { applies: true, ok: false, message: 'The repair has no saved reproduction.' };
  if (!matched.ok) return matched;
  const evidence = {
    kind: 'run' as const,
    ref: matched.run.id,
    note: `Passed on ${matched.run.buildMetadata?.commitSha ?? matched.run.id}.`,
    independent: true as const,
  };
  const current = repair.assignment?.evidence ?? [];
  if (!current.some((item) => item.kind === 'run' && item.ref === matched.run.id)) {
    repair.assignment = { ...(repair.assignment ?? {}), evidence: [...current, evidence] };
    writeTask(libraryRoot, repair);
  }
  const alsoCompleteIds = task.id === repair.id
    ? [repair.parentTaskId, fieldString(repair, 'investigationTaskId')].filter((id): id is string => Boolean(id))
    : [];
  return { applies: true, ok: true, runId: matched.run.id, alsoCompleteIds, evidence };
}

export function closeConfirmedRepair(libraryRoot: string, taskId: string, confirmingRunId: string): { ok: true } | { ok: false; message: string } {
  const tasks = readTasks(libraryRoot);
  const task = tasks.find((item) => item.id === taskId);
  if (!task) return { ok: false, message: 'Repair task was not found.' };
  const repair = task.fields?.loop === 'repair' ? task : tasks.find((item) => item.id === fieldString(task, 'repairTaskId'));
  const investigation = task.fields?.loop === 'investigation' ? task : tasks.find((item) => item.id === repair?.parentTaskId);
  if (!repair) return { ok: false, message: 'This task has no repair to close.' };
  const matched = confirmingRun(libraryRoot, readRuns(libraryRoot), repair.id);
  if (!matched.applies || !matched.ok) {
    return { ok: false, message: matched.applies ? matched.message : 'The repair stays open until it is merged and the case passes on that commit.' };
  }
  if (matched.run.id !== confirmingRunId) {
    return { ok: false, message: 'That run is not the passing rerun on the merge commit. The repair stays open.' };
  }
  const now = new Date().toISOString();
  for (const item of [repair, investigation]) {
    if (!item) continue;
    item.status = 'completed';
    item.completedAt = now;
    if (item.assignment) item.assignment.lifecycle = 'completed';
    item.description = `${item.description ?? ''}\nConfirmed by run ${confirmingRunId}.`.trim();
    writeTask(libraryRoot, item);
  }
  return { ok: true };
}

export function queueCoverageGaps(libraryRoot: string): LoopTaskSummary[] {
  const org = readOrg(libraryRoot);
  const leadId = org ? employeeByTemplate(org, 'test_lead').id : undefined;
  if (!leadId) return [];
  const tasks = readTasks(libraryRoot);
  const caseText = readCaseText(libraryRoot);
  const summaries: LoopTaskSummary[] = [];
  for (const item of ATF_PROOF_CATALOGUE) {
    if (item.shippedIn === 'self-check') continue;
    const progress = coverageProgress(libraryRoot, item.id, caseText);
    const signature = `coverage|${item.id}`;
    const existing = openBySignature(tasks, 'coverage', signature);
    if (progress.state === 'verified') {
      if (existing) {
        existing.status = 'completed';
        existing.completedAt = new Date().toISOString();
        if (existing.assignment) existing.assignment.lifecycle = 'completed';
        existing.fields = { ...(existing.fields ?? {}), coverageState: 'verified', ...(progress.runId ? { verifiedRunId: progress.runId } : {}) };
        existing.description = `${item.detail}\nVerified by run ${progress.runId ?? 'a saved pass'}.`;
        writeTask(libraryRoot, existing);
      }
      continue;
    }
    const stateLine = progress.state === 'linked'
      ? 'A case is linked. It has not been executed.'
      : progress.state === 'executed'
        ? 'A case has been executed. A passing run on the required host is still missing.'
        : 'No case is linked yet.';
    if (existing) {
      existing.fields = { ...(existing.fields ?? {}), coverageState: progress.state };
      existing.description = `${item.detail}\n${stateLine}\nAdd a case the suite can run. When that case fails, it enters the repair loop. This task does not change product code.`;
      writeTask(libraryRoot, existing);
      summaries.push({ id: existing.id, title: existing.title, loop: 'coverage', created: false });
      continue;
    }
    const task = blankTask(generateEntityId('TASK'), `Add coverage: ${item.title}`, 'backlog');
    task.priority = 'medium';
    task.assignee = leadId;
    task.tags = ['coverage-loop', item.id];
    task.description = `${item.detail}\n${stateLine}\nAdd a case the suite can run. When that case fails, it enters the repair loop. This task does not change product code.`;
    task.fields = { loop: 'coverage', signature, catalogueId: item.id, caseId: item.id, coverageState: progress.state };
    task.assignment = {
      lifecycle: 'accepted',
      workKind: 'general',
      requesterEmployeeId: leadId,
      assigneeEmployeeId: leadId,
      acceptanceCriteria: 'The case is linked, then executed, then verified by a passing run. A linked case that has not run stays open.',
      routedReason: 'The current suite does not prove this workflow.',
      evidence: [{ kind: 'note', ref: item.id, note: stateLine, independent: true }],
    };
    writeTask(libraryRoot, task);
    tasks.push(task);
    summaries.push({ id: task.id, title: task.title, loop: 'coverage', created: true });
  }
  return summaries;
}

function coverageProgress(libraryRoot: string, catalogueId: string, caseText: string): { state: 'missing' | 'linked' | 'executed' | 'verified'; runId?: string } {
  const linked = new Set<string>();
  const dir = path.join(libraryRoot, 'testing', 'cases');
  if (fs.existsSync(dir)) {
    for (const name of fs.readdirSync(dir)) {
      if (!name.endsWith('.json')) continue;
      const text = fs.readFileSync(path.join(dir, name), 'utf8');
      if (!text.includes(catalogueId)) continue;
      try {
        const parsed = JSON.parse(text) as { id?: string };
        if (parsed.id) linked.add(parsed.id);
      } catch {
        linked.add(name.replace(/\.json$/, ''));
      }
    }
  }
  if (linked.size === 0 && !caseText.includes(catalogueId)) return { state: 'missing' };
  let executed = false;
  let verifiedRunId: string | undefined;
  for (const run of readRuns(libraryRoot)) {
    for (const result of run.results) {
      if (result.caseId !== catalogueId && !linked.has(result.caseId)) continue;
      executed = true;
      const host = `${run.buildMetadata?.hostVersion ?? ''} ${run.buildMetadata?.runnerConfig ?? ''}`;
      const intellicadOk = catalogueId !== 'nx-intellicad' || /intellicad/i.test(host);
      if (result.status === 'passed' && intellicadOk) verifiedRunId = run.id;
    }
  }
  if (verifiedRunId) return { state: 'verified', runId: verifiedRunId };
  if (executed) return { state: 'executed' };
  return { state: 'linked' };
}

function readCaseText(libraryRoot: string): string {
  const dir = path.join(libraryRoot, 'testing', 'cases');
  if (!fs.existsSync(dir)) return '';
  return fs.readdirSync(dir).filter((name) => name.endsWith('.json')).map((name) => {
    try {
      return fs.readFileSync(path.join(dir, name), 'utf8');
    } catch {
      return '';
    }
  }).join('\n');
}

export function syncFailureLoop(libraryRoot: string): {
  investigations: LoopTaskSummary[];
  repairs: LoopTaskSummary[];
  coverage: LoopTaskSummary[];
  skippedPlanted: number;
  reason?: string;
} {
  const org = readOrg(libraryRoot);
  if (!org?.organizationId) {
    return { investigations: [], repairs: [], coverage: [], skippedPlanted: 0, reason: 'No organization id on this library.' };
  }
  ensureSoftwareEngineer(libraryRoot);
  const investigations: LoopTaskSummary[] = [];
  const repairs: LoopTaskSummary[] = [];
  let skippedPlanted = 0;
  for (const run of readRuns(libraryRoot)) {
    const captured = captureRunFailures(libraryRoot, run);
    investigations.push(...captured.investigations);
    repairs.push(...captured.repairs);
    skippedPlanted += captured.skippedPlanted;
  }
  return { investigations, repairs, coverage: queueCoverageGaps(libraryRoot), skippedPlanted };
}

