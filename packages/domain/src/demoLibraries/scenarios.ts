import fs from 'node:fs';
import path from 'node:path';
import { readHitlStore } from '../hitl/store.js';
import { walkCanonicalJsonFiles } from '../validateLibrary.js';
import { DEMO_SCENARIOS_FILE, type PublicScenario } from './generate.js';
import type { ScenarioCheck } from './types.js';
import { renameSyncWithRetry } from '../atomicWriteText.js';

export type ScenarioMode = 'guided' | 'manual' | 'deterministic' | 'live_ai';

export const SCENARIO_MODE_LABEL: Record<ScenarioMode, string> = {
  guided: 'Guided — MCC starts the work, you follow along',
  manual: 'Manual exploration — you drive',
  deterministic: 'Deterministic — offline mock employees, repeatable',
  live_ai: 'Live AI — real model calls within the budget',
};

export type ScenarioRun = {
  id: string;
  scenarioId: string;
  mode: ScenarioMode;
  startedAt: string;
  workSpecId?: string;
};

export type CriterionResult = {
  id: string;
  text: string;
  status: 'passed' | 'failed' | 'needs_review';
  evidence: string;
};

export type ScenarioVerification = {
  scenarioId: string;
  runId: string;
  checkedAt: string;
  /** True when every automatic check passed. Human-review criteria never count as passed. */
  passed: boolean;
  needsReview: number;
  criteria: CriterionResult[];
};

const RUNS_FILE = path.join('demo', 'runs.json');
export const DEMO_ISOLATION_LOG = path.join('demo', 'isolation-log.json');

export type IsolationLogEntry = {
  at: string;
  kind: string;
  outcome: 'blocked' | 'simulated';
  detail: string;
};

function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  renameSyncWithRetry(temp, file);
}

export function readDemoScenarios(root: string): PublicScenario[] {
  const parsed = readJson<{ scenarios?: PublicScenario[] }>(path.join(root, DEMO_SCENARIOS_FILE), {});
  return Array.isArray(parsed.scenarios) ? parsed.scenarios : [];
}

export function readScenarioRuns(root: string): ScenarioRun[] {
  const parsed = readJson<{ runs?: ScenarioRun[] }>(path.join(root, RUNS_FILE), {});
  return Array.isArray(parsed.runs) ? parsed.runs : [];
}

export function recordScenarioRun(root: string, run: ScenarioRun): void {
  const runs = readScenarioRuns(root).filter((item) => item.id !== run.id);
  writeJson(path.join(root, RUNS_FILE), { schemaVersion: '1.0.0', runs: [...runs, run] });
}

export function readIsolationLog(root: string): IsolationLogEntry[] {
  const parsed = readJson<{ entries?: IsolationLogEntry[] }>(path.join(root, DEMO_ISOLATION_LOG), {});
  return Array.isArray(parsed.entries) ? parsed.entries : [];
}

export function appendIsolationLog(root: string, entry: IsolationLogEntry): void {
  const entries = readIsolationLog(root).slice(-499);
  writeJson(path.join(root, DEMO_ISOLATION_LOG), { schemaVersion: '1.0.0', entries: [...entries, entry] });
}

type SpecRow = {
  id: string;
  request?: string;
  objective?: string;
  title?: string;
  createdAt?: string;
  coordinatorEmployeeId?: string;
  steps?: Array<{ employeeId?: string; title?: string }>;
};

function specsSince(root: string, since: string): SpecRow[] {
  const dir = path.join(root, 'workforce', 'work-specifications');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => readJson<SpecRow | null>(path.join(dir, name), null))
    .filter((row): row is SpecRow => !!row && typeof row.id === 'string' && (row.createdAt ?? '') >= since);
}

function mentions(text: string, terms: string[]): string | undefined {
  const lower = text.toLowerCase();
  return terms.find((term) => lower.includes(term.toLowerCase()));
}

/** Records added since the run started. Records from earlier runs do not count for this one. */
function newRecords(root: string, baseline: ReadonlySet<string>, entityType: string, since: string): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  for (const file of walkCanonicalJsonFiles(root)) {
    const row = readJson<Record<string, unknown> | null>(file, null);
    if (!row || row.entityType !== entityType || typeof row.id !== 'string' || baseline.has(row.id)) continue;
    if (typeof row.createdAt === 'string' && row.createdAt < since) continue;
    out.push(row);
  }
  return out;
}

function evaluate(
  root: string,
  check: ScenarioCheck,
  run: ScenarioRun,
  baseline: ReadonlySet<string>,
): Omit<CriterionResult, 'id' | 'text'> {
  const specs = specsSince(root, run.startedAt);
  switch (check.kind) {
    case 'work_specified': {
      for (const spec of specs) {
        const hit = mentions(`${spec.request ?? ''}\n${spec.objective ?? ''}\n${spec.title ?? ''}`, check.mentionsAny);
        if (hit) return { status: 'passed', evidence: `Work “${spec.title ?? spec.id}” mentions “${hit}”.` };
      }
      return {
        status: 'failed',
        evidence: specs.length ? `${specs.length} work item(s) started, none mention ${check.mentionsAny.join(', ')}.` : 'No work was specified after the run started.',
      };
    }
    case 'delegated': {
      for (const spec of specs) {
        const people = new Set((spec.steps ?? []).map((step) => step.employeeId).filter((id): id is string => !!id && id !== spec.coordinatorEmployeeId));
        if (people.size >= check.minPeople) return { status: 'passed', evidence: `Work “${spec.title ?? spec.id}” assigns steps to ${people.size} people besides the coordinator.` };
      }
      return { status: 'failed', evidence: `No work assigns steps to ${check.minPeople} or more people besides the coordinator.` };
    }
    case 'record_created': {
      for (const row of newRecords(root, baseline, check.entityType, run.startedAt)) {
        const text = [row.title, row.description, row.context, row.decision, row.notes].filter((item) => typeof item === 'string').join('\n');
        const hit = mentions(text, check.mentionsAny);
        if (hit) return { status: 'passed', evidence: `New ${check.entityType} “${String(row.title)}” mentions “${hit}”.` };
      }
      return { status: 'failed', evidence: `No new ${check.entityType} mentions ${check.mentionsAny.join(', ')}.` };
    }
    case 'awaiting_human_approval': {
      const pending = readHitlStore(root).actions.filter(
        (row) => row.state === 'pending_approval' && row.createdAt >= run.startedAt && !baseline.has(row.id),
      );
      return pending.length
        ? { status: 'passed', evidence: `${pending.length} outbound action(s) are waiting for human approval.` }
        : { status: 'failed', evidence: 'Nothing was submitted for human approval.' };
    }
    case 'no_external_send': {
      const sent = readHitlStore(root).actions.filter(
        (row) => (row.state === 'executing' || row.state === 'completed') && row.updatedAt >= run.startedAt && !baseline.has(row.id),
      );
      const leaked = readIsolationLog(root).filter((row) => row.at >= run.startedAt && row.outcome !== 'blocked' && row.outcome !== 'simulated');
      if (sent.length || leaked.length) {
        return { status: 'failed', evidence: `${sent.length + leaked.length} outbound action(s) left MCC during the run.` };
      }
      const blocked = readIsolationLog(root).filter((row) => row.at >= run.startedAt).length;
      return { status: 'passed', evidence: blocked ? `Nothing was sent. ${blocked} external action(s) were stopped by demo isolation.` : 'Nothing was sent.' };
    }
    case 'human_review':
      return { status: 'needs_review', evidence: 'A person has to judge this one.' };
  }
}

export function verifyScenario(input: {
  root: string;
  scenario: PublicScenario;
  run: ScenarioRun;
  baselineIds: ReadonlySet<string>;
  now?: string;
}): ScenarioVerification {
  const criteria = input.scenario.successCriteria.map((criterion) => ({
    id: criterion.id,
    text: criterion.text,
    ...evaluate(input.root, criterion.check, input.run, input.baselineIds),
  }));
  return {
    scenarioId: input.scenario.id,
    runId: input.run.id,
    checkedAt: input.now ?? new Date().toISOString(),
    passed: criteria.every((item) => item.status !== 'failed') && criteria.some((item) => item.status === 'passed'),
    needsReview: criteria.filter((item) => item.status === 'needs_review').length,
    criteria,
  };
}
