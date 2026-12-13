import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  advanceWork,
  decideApproval,
  resumeBrief,
  specifyWork,
  type WorkEngineAdapters,
  type WorkExecutionReport,
  type WorkRosterEntry,
  type WorkSpecification,
  type WorkStep,
} from '@mmg/domain/workforce';

/**
 * Separately launched: `npm run test:work-engine:live` with MMG_WORK_ENGINE_LIVE=1 and OPENAI_API_KEY set.
 * Optional: OPENAI_BASE_URL (any OpenAI-compatible endpoint), MMG_WORK_ENGINE_LIVE_MODEL.
 * A real model edits code in an isolated git worktree; MCC itself runs the tests, produces the diff,
 * applies the change only after approval, and re-runs the tests on the main checkout.
 */
const LIVE = process.env.MMG_WORK_ENGINE_LIVE === '1' && Boolean(process.env.OPENAI_API_KEY);
const BASE_URL = (process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/$/, '');
const MODEL = process.env.MMG_WORK_ENGINE_LIVE_MODEL ?? 'gpt-4o-mini';

const ROSTER: WorkRosterEntry[] = [
  { id: 'emp-cos', name: 'Cosner', title: 'Chief of Staff', templateKey: 'chief_of_staff', status: 'active', actorKind: 'virtual' },
  { id: 'emp-cto', name: 'Carlito', title: 'CTO', templateKey: 'cto', status: 'active', actorKind: 'virtual', reportsToEmployeeId: 'emp-cos' },
  { id: 'emp-eng', name: 'Sofia', title: 'Software Engineer', templateKey: 'software_engineer', status: 'active', actorKind: 'virtual', reportsToEmployeeId: 'emp-cto' },
];

const SOURCE = `export function slugify(text) {
  return text.replace(' ', '-');
}
`;

const TESTS = `import test from 'node:test';
import assert from 'node:assert/strict';
import { slugify } from './slug.mjs';

test('lowercases and joins words with single hyphens', () => {
  assert.equal(slugify('Hello  Big World'), 'hello-big-world');
});

test('drops punctuation and trims separators', () => {
  assert.equal(slugify('  Ready, set: go!  '), 'ready-set-go');
});

test('keeps digits', () => {
  assert.equal(slugify('Release 2 Notes'), 'release-2-notes');
});
`;

const temp: string[] = [];
afterAll(() => {
  for (const dir of temp) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', ['-c', 'user.name=MCC Live Test', '-c', 'user.email=live@mcc.invalid', ...args], { cwd, encoding: 'utf8' }).trim();
}

function runTests(cwd: string): { passed: boolean; output: string } {
  const result = spawnSync(process.execPath, ['--test', 'slug.test.mjs'], { cwd, encoding: 'utf8', timeout: 60_000 });
  return { passed: result.status === 0, output: `${result.stdout ?? ''}${result.stderr ?? ''}`.slice(-1500) };
}

async function chat(system: string, user: string, json = false): Promise<{ text: string; costUsd: number }> {
  const response = await fetch(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      ...(json ? { response_format: { type: 'json_object' } } : {}),
    }),
  });
  if (!response.ok) throw new Error(`Model call failed: ${response.status} ${await response.text()}`);
  const body = await response.json() as { choices: Array<{ message: { content: string } }>; usage?: { total_tokens?: number } };
  return { text: body.choices[0]?.message.content ?? '', costUsd: ((body.usage?.total_tokens ?? 0) / 1_000_000) * 0.6 };
}

describe.skipIf(!LIVE)('Work Engine live: real model, real code change, isolated verification', () => {
  it('turns a plain request into a verified code change applied only after approval', async () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-work-live-'));
    temp.push(repo);
    fs.writeFileSync(path.join(repo, 'slug.mjs'), SOURCE);
    fs.writeFileSync(path.join(repo, 'slug.test.mjs'), TESTS);
    git(repo, 'init', '-q', '-b', 'main');
    git(repo, 'add', '.');
    git(repo, 'commit', '-q', '-m', 'Initial slugify');
    expect(runTests(repo).passed).toBe(false);

    let seq = 0;
    let spec = specifyWork({
      id: 'WSPEC-LIVE',
      organizationId: 'org-live',
      request: 'Fix the slugify function so the existing tests in slug.test.mjs pass. Implement it and test it, without changing the tests.',
      policy: 'supervised',
      requesterId: 'owner',
      roster: ROSTER,
      now: new Date().toISOString(),
      newId: (prefix) => `${prefix}-${++seq}`,
    });
    expect(spec.steps.some((step) => step.executor === 'engineer_worktree')).toBe(true);

    const board = new Map<string, string>();
    const worktrees = new Map<string, string>();
    const execute = async (current: WorkSpecification, step: WorkStep): Promise<WorkExecutionReport> => {
      if (step.executor === 'engineer_worktree') {
        const branch = `work/${step.id}`;
        const tree = path.join(repo, '..', `${path.basename(repo)}-${step.id}`);
        temp.push(tree);
        if (!worktrees.has(step.id)) git(repo, 'worktree', 'add', '-q', '-b', branch, tree);
        worktrees.set(step.id, tree);
        const reply = await chat(
          'You are a software engineer working in an isolated git worktree. Reply with JSON only: {"summary": string, "files": [{"path": string, "content": string}]}. Only modify slug.mjs. Never modify tests.',
          `${resumeBrief(current, step.id)}\n\n--- slug.mjs ---\n${fs.readFileSync(path.join(tree, 'slug.mjs'), 'utf8')}\n--- slug.test.mjs ---\n${TESTS}`,
          true,
        );
        const proposal = JSON.parse(reply.text) as { summary?: string; files?: Array<{ path: string; content: string }> };
        for (const file of proposal.files ?? []) {
          if (file.path.replace(/^\.\//, '') !== 'slug.mjs') continue;
          fs.writeFileSync(path.join(tree, 'slug.mjs'), file.content);
        }
        const checks = runTests(tree);
        const diff = git(tree, 'diff', '--stat');
        if (diff) git(tree, 'commit', '-q', '-am', proposal.summary?.slice(0, 72) || 'Fix slugify');
        const head = git(tree, 'rev-parse', 'HEAD');
        return {
          state: checks.passed && diff ? 'done' : 'failed',
          error: checks.passed ? (diff ? undefined : 'The engineer made no change.') : `Tests failed in the worktree:\n${checks.output}`,
          output: proposal.summary,
          evidence: [
            { kind: 'test', ref: `node --test@${head}`, passed: checks.passed, note: checks.output.slice(-300), producedBy: 'deterministic' },
            ...(diff ? [{ kind: 'diff' as const, ref: `${branch}@${head}`, note: diff, producedBy: 'deterministic' as const }] : []),
          ],
          artefacts: [{ kind: 'branch', ref: branch }],
          modelCalls: 1,
          costUsd: reply.costUsd,
        };
      }
      if (step.purpose === 'apply') {
        const source = current.steps.find((item) => step.dependsOn.includes(item.id) && item.executor === 'engineer_worktree');
        if (!source) return { state: 'blocked', error: 'There is no engineering branch to apply.' };
        git(repo, 'merge', '-q', '--ff-only', `work/${source.id}`);
        const checks = runTests(repo);
        return {
          state: checks.passed ? 'done' : 'failed',
          evidence: [{ kind: 'state', ref: `main@${git(repo, 'rev-parse', 'HEAD')}`, passed: checks.passed, note: 'Tests re-run on the main checkout after applying.', producedBy: 'deterministic' }],
          artefacts: [{ kind: 'code_change', ref: git(repo, 'rev-parse', 'HEAD') }],
        };
      }
      if (step.executor === 'deterministic') return { state: 'done', evidence: [{ kind: 'state', ref: repo, passed: true, producedBy: 'deterministic' }] };
      const reply = await chat('You are an MCC employee. Do this step briefly and concretely. Do not claim tests ran.', resumeBrief(current, step.id));
      return {
        state: 'done',
        output: reply.text.slice(0, 2000),
        evidence: [{ kind: 'document', ref: `note:${step.id}`, note: reply.text.slice(0, 300), producedBy: 'employee' }],
        artefacts: [{ kind: 'document', ref: `note:${step.id}` }],
        modelCalls: 1,
        costUsd: reply.costUsd,
      };
    };

    const adapters: WorkEngineAdapters = {
      now: () => new Date().toISOString(),
      newId: (prefix) => `${prefix}-${++seq}`,
      persist: (next) => {
        spec = next;
      },
      materialize: async (_spec, step) => {
        const taskId = `TASK-${step.id}`;
        board.set(taskId, step.employeeId ?? '');
        return { ok: true, taskId, delivered: board.get(taskId) === step.employeeId, note: `Held by ${step.employeeId}.` };
      },
      execute,
      observe: async () => undefined,
      cancelStep: async () => undefined,
    };

    ({ spec } = await advanceWork(spec, adapters, { holder: 'live' }));
    expect(spec.state, JSON.stringify(spec.steps.map((step) => [step.title, step.state, step.error]))).toBe('awaiting_approval');
    const implement = spec.steps.find((step) => step.executor === 'engineer_worktree')!;
    expect(implement.state).toBe('done');
    expect(runTests(repo).passed).toBe(false);

    const approval = spec.approvals.find((item) => item.state === 'pending' && item.action === 'apply_to_working_copy')!;
    const granted = decideApproval(spec, { approvalId: approval.id, grant: true, actor: 'owner', now: new Date().toISOString() });
    if (!granted.ok) throw new Error(granted.message);
    ({ spec } = await advanceWork(granted.spec, adapters, { holder: 'live' }));

    expect(spec.state).toBe('delivered');
    expect(runTests(repo).passed).toBe(true);
    expect(fs.readFileSync(path.join(repo, 'slug.test.mjs'), 'utf8')).toBe(TESTS);
    const tests = spec.acceptanceCriteria.find((item) => item.verification.method === 'tests_pass');
    expect(tests?.status).toBe('met');
    expect(['verified', 'partially_verified']).toContain(spec.result?.outcome);
    expect(spec.usage.modelCalls).toBeGreaterThan(0);
  }, 300_000);
});
