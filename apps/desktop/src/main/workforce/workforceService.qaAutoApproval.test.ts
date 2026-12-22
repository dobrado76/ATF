/**
 * Deterministic integration test for the QA-driven Engineering loop.
 * No paid inference: the GitHub Copilot agent (engineer + QA) is scripted, the checks are stubbed, the repo is a throwaway
 * git repository, and there is no remote to push to.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initLibrary } from '@mmg/domain';
import { getQaLoopStatus } from '@mmg/domain/workforce';

const hoisted = await vi.hoisted(async () => {
  const fsMod = await import('node:fs');
  const osMod = await import('node:os');
  const pathMod = await import('node:path');
  const stateDir = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'mmg-qa-state-'));
  process.env.MMG_WORKFORCE_STATE_DIR = stateDir;
  return {
    stateDir,
    repo: { path: '' },
    engineerScript: [] as Array<(cwd: string) => void>,
    engineerPrompts: [] as string[],
    qaScript: [] as string[],
    qaPrompts: [] as string[],
  };
});

vi.mock('electron', () => ({
  app: { getPath: () => hoisted.stateDir, getAppPath: () => process.cwd() },
  BrowserWindow: { getAllWindows: () => [] },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: (value: string) => Buffer.from(value) },
  shell: { openPath: async () => '' },
}));

vi.mock('../supervisorClient.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../supervisorClient.js')>()),
  repoRoot: () => hoisted.repo.path,
  supervisorRestart: vi.fn(async () => undefined),
  supervisorStatus: vi.fn(async () => ({
    ok: true,
    mode: 'dev',
    supervisorOwned: false,
    canRestart: false,
    message: 'No supervisor in tests.',
  })),
}));

vi.mock('./copilotAgent.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./copilotAgent.js')>()),
  locateCopilot: () => ({ node: 'node', script: 'agent.js' }),
  startCopilotStream: vi.fn((input: { prompt: string; cwd: string; onLine: (line: string) => void }) => {
    hoisted.engineerPrompts.push(input.prompt);
    const step = hoisted.engineerScript.shift();
    if (step) step(input.cwd);
    input.onLine(JSON.stringify({ type: 'result', result: 'Engineer finished the change.' }));
    return { child: { kill: () => undefined }, done: Promise.resolve({ code: 0, stderr: '' }) };
  }),
  runCopilot: vi.fn(async (input: { prompt: string }) => {
    hoisted.qaPrompts.push(input.prompt);
    const text = hoisted.qaScript.shift() ?? 'VERDICT: FAIL\nSUMMARY: No scripted QA verdict.\nFINDINGS:\n- unscripted';
    return { ok: true as const, text };
  }),
}));

vi.mock('./engineerWorkspace.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./engineerWorkspace.js')>()),
  runChecks: vi.fn(async () => [
    { name: 'Desktop typecheck', ok: true, output: '', ms: 1 },
    { name: 'Tests for changed files', ok: true, output: '', ms: 1 },
  ]),
}));

const { libraryService } = await import('../libraryService.js');
const { workforceService, __testEngineerQueue } = await import('./workforceService.js');
const { readWorkspaces } = await import('./engineerWorkspace.js');

type Desk = {
  snapshot: {
    units: Array<{ id: string }>;
    positions: Array<{ id: string; templateKey?: string }>;
    employees: Array<{ id: string; title: string; name?: string; positionId?: string; standingAuthority?: string[] }>;
    tasks: Array<{ id: string; title: string; assignment?: { lifecycle?: string; evidence?: Array<{ kind: string; ref: string; note?: string }> } }>;
    events: Array<{ title: string; category: string; assignmentTaskId?: string }>;
  };
  engineering: { running: string[]; queued: string[]; qaReviewing: string[] };
};

const roots: string[] = [];

function git(cwd: string, args: string[]): string {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${(result.stderr || result.stdout).trim()}`);
  return (result.stdout || '').trim();
}

function write(cwd: string, rel: string, body: string): void {
  const full = path.join(cwd, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, body, 'utf8');
}

function openLibrary(): void {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-qa-lib-'));
  roots.push(root);
  initLibrary({ root, name: 'QA auto approval test' });
  // New libraries seed a Test Desk with a Test Lead, which moves every other seat onto Model Router.
  // This suite exercises the scripted GitHub Copilot engineer + QA loop, so start from an empty organization.
  const orgFile = path.join(root, 'workforce', 'organization.json');
  const org = JSON.parse(fs.readFileSync(orgFile, 'utf8')) as Record<string, unknown>;
  fs.writeFileSync(orgFile, JSON.stringify({ ...org, units: [], positions: [], employees: [] }), 'utf8');
  const opened = libraryService.open(root);
  if (!opened.ok) throw new Error(opened.error);
}

function must<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  if (!result.ok) throw new Error((result as unknown as { message: string }).message);
  return result as Extract<T, { ok: true }>;
}

function deskNow(): Desk {
  return must(workforceService.snapshot()).desk as unknown as Desk;
}

/** Engineering unit with a Software Engineer and a QA Engineer in the same department. */
function staffEngineering(grantQa: boolean): { engineerId: string; qaId: string } {
  const unitDesk = must(workforceService.command({ action: 'createUnit', title: 'Engineering' })).desk as unknown as Desk;
  const unitId = unitDesk.snapshot.units[0]!.id;
  must(workforceService.command({ action: 'applyTemplate', templateKey: 'software_engineer', unitId, staff: true }));
  const staffed = must(workforceService.command({ action: 'applyTemplate', templateKey: 'qa_engineer', unitId, staff: true })).desk as unknown as Desk;
  const positionKey = (employeeId: string) => staffed.snapshot.positions.find(
    (position) => position.id === staffed.snapshot.employees.find((item) => item.id === employeeId)?.positionId,
  )?.templateKey;
  const engineer = staffed.snapshot.employees.find((item) => positionKey(item.id) === 'software_engineer')!;
  const qa = staffed.snapshot.employees.find((item) => positionKey(item.id) === 'qa_engineer')!;
  // Seats default to Model Router; with no GitHub Copilot model catalog in tests, pin the account-default GitHub Copilot model.
  for (const employeeId of [engineer.id, qa.id]) {
    must(workforceService.command({ action: 'updateEmployee', employeeId, modelSelection: 'fixed' }));
  }
  if (grantQa) {
    must(workforceService.command({ action: 'updateEmployee', employeeId: qa.id, standingAuthority: ['approve_engineering_qa'] }));
  }
  return { engineerId: engineer.id, qaId: qa.id };
}

function createTask(employeeId: string, title: string, criteria: string): string {
  const desk = must(workforceService.command({ action: 'createAssignment', employeeId, title, acceptanceCriteria: criteria })).desk as unknown as Desk;
  return [...desk.snapshot.tasks].reverse().find((task) => task.title === title)!.id;
}

async function waitSettled(taskId: string): Promise<Desk> {
  const deadline = Date.now() + 60_000;
  for (;;) {
    const desk = deskNow();
    const task = desk.snapshot.tasks.find((item) => item.id === taskId);
    const life = task?.assignment?.lifecycle;
    const idle = desk.engineering.running.length === 0 && desk.engineering.qaReviewing.length === 0 && __testEngineerQueue.getQueue().length === 0;
    if (idle && (life === 'completed' || life === 'awaiting_review' || life === 'failed')) return desk;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${taskId}; lifecycle ${life}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

const QA_FAIL = (finding: string) => [
  'I inspected the diff.',
  'VERDICT: FAIL',
  'VERIFIABILITY: objective_testable',
  'CONFIDENCE: high — Regression check failed directly.',
  'SUMMARY: Behaviour does not match the acceptance criteria.',
  'VERIFIED_CRITERIA:',
  '- None',
  'SUBJECTIVE_OR_UNVERIFIED_CRITERIA:',
  '- None',
  'FINDINGS:',
  `- ${finding}`,
].join('\n');

const QA_PASS_OBJECTIVE_HIGH = [
  'I inspected the diff and the regression test.',
  'VERDICT: PASS',
  'VERIFIABILITY: objective_testable',
  'CONFIDENCE: high — Desktop typecheck and src/app.test.ts passed covering total(a, b).',
  'SUMMARY: The fix matches the acceptance criteria and the regression test covers it.',
  'VERIFIED_CRITERIA:',
  '- total(a, b) returns a + b (verified by src/app.test.ts and Desktop typecheck)',
  'SUBJECTIVE_OR_UNVERIFIED_CRITERIA:',
  '- None',
  'FINDINGS:',
  '- None',
].join('\n');

const QA_PASS_QUALITATIVE = [
  'I verified the build and tests.',
  'VERDICT: PASS',
  'VERIFIABILITY: qualitative_subjective',
  'CONFIDENCE: medium — Automated checks pass, but visual polish requires Owner judgment.',
  'SUMMARY: Checks pass; visual hierarchy and spacing need Owner eyes.',
  'VERIFIED_CRITERIA:',
  '- Desktop typecheck passed',
  '- Component renders without errors in unit tests',
  'SUBJECTIVE_OR_UNVERIFIED_CRITERIA:',
  '- Card spacing and visual hierarchy look balanced on mobile',
  'FINDINGS:',
  '- None',
].join('\n');

const QA_PASS_MEDIUM_CONFIDENCE = [
  'I inspected the diff and ran available checks.',
  'VERDICT: PASS',
  'VERIFIABILITY: objective_testable',
  'CONFIDENCE: medium — Unit test passed but reconnect behaviour could not be verified end-to-end.',
  'SUMMARY: Unit tests pass, though live reconnect could not be exercised here.',
  'VERIFIED_CRITERIA:',
  '- Unit test covers retry backoff calculation',
  'SUBJECTIVE_OR_UNVERIFIED_CRITERIA:',
  '- End-to-end reconnect timing under packet loss',
  'FINDINGS:',
  '- None',
].join('\n');

let remote: string;
let startHead: string;

beforeEach(() => {
  hoisted.engineerScript.length = 0;
  hoisted.engineerPrompts.length = 0;
  hoisted.qaScript.length = 0;
  hoisted.qaPrompts.length = 0;
  fs.rmSync(path.join(hoisted.stateDir, 'workforce-runs.json'), { force: true });

  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-qa-repo-'));
  roots.push(repo);
  hoisted.repo.path = repo;
  git(repo, ['init', '-b', 'main']);
  git(repo, ['config', 'user.name', 'Test']);
  git(repo, ['config', 'user.email', 'test@mmg.local']);
  write(repo, 'src/app.ts', 'export const total = (a: number, b: number) => a - b;\n');
  fs.mkdirSync(path.join(repo, 'node_modules'), { recursive: true });
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-m', 'init']);
  remote = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-qa-remote-'));
  roots.push(remote);
  git(remote, ['init', '--bare']);
  git(repo, ['remote', 'add', 'origin', remote]);
  startHead = git(repo, ['rev-parse', 'HEAD']);
  openLibrary();
});

afterEach(() => {
  __testEngineerQueue.clear();
  libraryService.close();
  for (const dir of roots.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

const timeout = 90_000;

describe('QA-driven Engineering auto-approval loop', () => {
  it('objectively verifiable bugfix with high-confidence test proof: QA bounces round 1, passes round 2 and auto-merges to local main with no owner Approve', async () => {
    const { engineerId, qaId } = staffEngineering(true);
    const taskId = createTask(engineerId, 'Fix total() adding instead of subtracting', 'total(a, b) must return a + b and have a regression test.');
    hoisted.engineerScript.push(
      (cwd) => write(cwd, 'src/app.ts', 'export const total = (a: number, b: number) => a * b;\n'),
      (cwd) => {
        write(cwd, 'src/app.ts', 'export const total = (a: number, b: number) => a + b;\n');
        write(cwd, 'src/app.test.ts', "import { total } from './app'; // total(2, 3) === 5\n");
      },
    );
    hoisted.qaScript.push(QA_FAIL('src/app.ts total() multiplies instead of adding; expected total(2, 3) === 5.'), QA_PASS_OBJECTIVE_HIGH);

    must(await workforceService.dispatch({ taskId }));
    const desk = await waitSettled(taskId);

    const task = desk.snapshot.tasks.find((item) => item.id === taskId)!;
    expect(task.assignment?.lifecycle).toBe('completed');
    expect(getQaLoopStatus(task.assignment?.evidence)?.state).toBe('auto_merged');
    expect(getQaLoopStatus(task.assignment?.evidence)?.label).toBe('QA auto-merged');

    // Round 2 only happened because QA's structured findings were sent back to the same assignee.
    expect(hoisted.engineerPrompts).toHaveLength(2);
    expect(hoisted.engineerPrompts[1]).toContain('multiplies instead of adding');
    expect(hoisted.qaPrompts).toHaveLength(2);
    expect(hoisted.qaPrompts[0]).toContain('VERIFIABILITY: objective_testable');
    expect(hoisted.qaPrompts[1]).toContain('QA verification round: 2 of 2');

    const titles = desk.snapshot.events.filter((event) => event.assignmentTaskId === taskId).map((event) => event.title);
    expect(titles.some((title) => /QA iterating \(round 1\/2\)/.test(title))).toBe(true);
    const audit = titles.find((title) => title.startsWith('QA-approved & merged by '));
    expect(audit).toBeTruthy();
    const qa = desk.snapshot.employees.find((item) => item.id === qaId)!;
    expect(audit).toContain(qa.name || qa.title);
    expect(titles.some((title) => /^The owner approved/.test(title))).toBe(false);

    // Landed on local main as a 2-parent merge commit, cleanly, with the worktree and branch removed.
    const repo = hoisted.repo.path;
    expect(fs.readFileSync(path.join(repo, 'src/app.ts'), 'utf8')).toContain('a + b');
    expect(git(repo, ['log', '-1', '--pretty=%P']).split(/\s+/).filter(Boolean)).toHaveLength(2);
    expect(git(repo, ['rev-parse', 'HEAD^1'])).toBe(startHead);
    expect(git(repo, ['status', '--porcelain'])).toBe('');
    expect(git(repo, ['branch', '--list', 'wf/*'])).toBe('');
    expect(readWorkspaces()[taskId]).toBeUndefined();

    // QA auto-approval can never publish: nothing reached the remote.
    expect(git(remote, [`--git-dir=${remote}`, 'branch', '--list'])).toBe('');
  }, timeout);

  it('visual/UX polish (qualitative_subjective): escalates to Owner with both verified & subjective lists and does not auto-merge', async () => {
    const { engineerId } = staffEngineering(true);
    const taskId = createTask(
      engineerId,
      'Visual polish for the Verify sheet card layout',
      'Card spacing and visual hierarchy should look balanced on mobile.',
    );
    hoisted.engineerScript.push((cwd) => write(cwd, 'src/styles.css', '.card { gap: 12px; }\n'));
    hoisted.qaScript.push(QA_PASS_QUALITATIVE);

    must(await workforceService.dispatch({ taskId }));
    const desk = await waitSettled(taskId);

    const task = desk.snapshot.tasks.find((item) => item.id === taskId)!;
    expect(task.assignment?.lifecycle).toBe('awaiting_review');
    const loop = getQaLoopStatus(task.assignment?.evidence);
    expect(loop?.state).toBe('escalated');
    expect(loop?.detail).toContain('Verified objectively by QA:');
    expect(loop?.detail).toContain('Needs Owner judgment:');
    expect(loop?.verifiedCriteria).toContain('Desktop typecheck passed');
    expect(loop?.subjectiveOrUnverifiedCriteria?.some((item) => item.includes('Card spacing and visual hierarchy'))).toBe(true);
    expect(git(hoisted.repo.path, ['rev-parse', 'HEAD'])).toBe(startHead);
  }, timeout);

  it('medium QA confidence: escalates to Owner with verified & unverified lists and does not auto-merge', async () => {
    const { engineerId } = staffEngineering(true);
    const taskId = createTask(
      engineerId,
      'Fix reconnect retry backoff calculation',
      'Retry backoff doubles up to 30s and reconnects cleanly under packet loss.',
    );
    hoisted.engineerScript.push((cwd) => write(cwd, 'src/app.ts', 'export const total = (a: number, b: number) => a + b;\n'));
    hoisted.qaScript.push(QA_PASS_MEDIUM_CONFIDENCE);

    must(await workforceService.dispatch({ taskId }));
    const desk = await waitSettled(taskId);

    const task = desk.snapshot.tasks.find((item) => item.id === taskId)!;
    expect(task.assignment?.lifecycle).toBe('awaiting_review');
    const loop = getQaLoopStatus(task.assignment?.evidence);
    expect(loop?.state).toBe('escalated');
    expect(loop?.verifiedCriteria).toContain('Unit test covers retry backoff calculation');
    expect(loop?.subjectiveOrUnverifiedCriteria?.some((item) => item.includes('End-to-end reconnect timing'))).toBe(true);
    expect(git(hoisted.repo.path, ['rev-parse', 'HEAD'])).toBe(startHead);
  }, timeout);

  it('high-risk (schema) change: QA passes with objective high confidence, but the task still stops at awaiting_review for the owner', async () => {
    const { engineerId } = staffEngineering(true);
    const taskId = createTask(engineerId, 'Add a widget schema field', 'Add the optional field to the widget schema.');
    hoisted.engineerScript.push((cwd) => write(cwd, 'packages/schemas/entities/widget.schema.json', '{ "type": "object" }\n'));
    hoisted.qaScript.push(QA_PASS_OBJECTIVE_HIGH);

    must(await workforceService.dispatch({ taskId }));
    const desk = await waitSettled(taskId);

    const task = desk.snapshot.tasks.find((item) => item.id === taskId)!;
    expect(task.assignment?.lifecycle).toBe('awaiting_review');
    const loop = getQaLoopStatus(task.assignment?.evidence);
    expect(loop?.state).toBe('escalated');
    expect(loop?.label).toMatch(/^Escalated to Owner: Touches JSON schemas/);
    const qaEvidence = task.assignment?.evidence?.find((item) => item.kind === 'qa');
    expect(qaEvidence?.note).toMatch(/^Passed/);
    expect(git(hoisted.repo.path, ['rev-parse', 'HEAD'])).toBe(startHead);
    expect(readWorkspaces()[taskId]?.branch).toMatch(/^wf\//);
    expect(git(remote, [`--git-dir=${remote}`, 'branch', '--list'])).toBe('');
  }, timeout);

  it('QA Engineer without approve_engineering_qa never auto-merges, even for an objectively verifiable change', async () => {
    const { engineerId } = staffEngineering(false);
    const taskId = createTask(engineerId, 'Fix a label typo', 'Correct the typo in the label.');
    hoisted.engineerScript.push((cwd) => write(cwd, 'src/app.ts', 'export const total = (a: number, b: number) => a + b;\n'));
    hoisted.qaScript.push(QA_PASS_OBJECTIVE_HIGH);

    must(await workforceService.dispatch({ taskId }));
    const desk = await waitSettled(taskId);

    const task = desk.snapshot.tasks.find((item) => item.id === taskId)!;
    expect(task.assignment?.lifecycle).toBe('awaiting_review');
    expect(getQaLoopStatus(task.assignment?.evidence)?.label).toMatch(/^Escalated to Owner: .*approve_engineering_qa/);
    expect(git(hoisted.repo.path, ['rev-parse', 'HEAD'])).toBe(startHead);
  }, timeout);

  it('QA still failing after maxQaRounds escalates to the owner with QA\'s failure report', async () => {
    const { engineerId } = staffEngineering(true);
    const taskId = createTask(engineerId, 'Fix total() again', 'total(a, b) must return a + b.');
    hoisted.engineerScript.push(
      (cwd) => write(cwd, 'src/app.ts', 'export const total = (a: number, b: number) => a * b;\n'),
      (cwd) => write(cwd, 'src/app.ts', 'export const total = (a: number, b: number) => a / b;\n'),
    );
    hoisted.qaScript.push(QA_FAIL('total() multiplies.'), QA_FAIL('total() now divides.'));

    must(await workforceService.dispatch({ taskId }));
    const desk = await waitSettled(taskId);

    const task = desk.snapshot.tasks.find((item) => item.id === taskId)!;
    expect(task.assignment?.lifecycle).toBe('awaiting_review');
    expect(hoisted.engineerPrompts).toHaveLength(2);
    expect(hoisted.qaPrompts).toHaveLength(2);
    const loop = getQaLoopStatus(task.assignment?.evidence);
    expect(loop?.state).toBe('escalated');
    expect(loop?.label).toMatch(/^Escalated to Owner: QA still found problems after 2 verification round/);
    const qaEvidence = task.assignment?.evidence?.find((item) => item.kind === 'qa');
    expect(qaEvidence?.note).toMatch(/^Failed/);
    expect(qaEvidence?.note).toContain('now divides');
    expect(git(hoisted.repo.path, ['rev-parse', 'HEAD'])).toBe(startHead);
  }, timeout);
});
