import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  contractForTemplate,
  decideCapabilityMode,
  runSimulatedEmployee,
  type CapabilityBudget,
  type CapabilityMode,
  type CapabilityRunSummary,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';
import { workforceService } from './workforceService.js';

function runsDir(root: string): string {
  return path.join(root, 'workforce', 'capability-runs');
}

function writeRun(root: string, run: CapabilityRunSummary): void {
  const dir = runsDir(root);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${run.id}.json`), `${JSON.stringify(run, null, 2)}\n`, 'utf8');
}

function listRuns(root: string): CapabilityRunSummary[] {
  const dir = runsDir(root);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as CapabilityRunSummary)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

type DeskEmployee = {
  id: string;
  title: string;
  positionId?: string;
  status?: string;
  allowedCapabilities?: string[];
  preferredProviderId?: string;
  preferredModelId?: string;
};
type DeskPosition = { id: string; templateKey?: string; unitId?: string };

function activeEmployees(): { employees: DeskEmployee[]; positions: DeskPosition[] } {
  const snap = workforceService.snapshot();
  if (!snap.ok) return { employees: [], positions: [] };
  const desk = snap.desk as {
    snapshot: { employees: DeskEmployee[]; positions: DeskPosition[] };
  };
  return {
    employees: desk.snapshot.employees.filter((item) => item.status !== 'disabled'),
    positions: desk.snapshot.positions,
  };
}

export const capabilityService = {
  preview(input: {
    mode: CapabilityMode;
    scope: 'employee' | 'position' | 'unit' | 'workforce';
    employeeId?: string;
    positionId?: string;
    unitId?: string;
    budget?: CapabilityBudget;
    confirmLive?: boolean;
  }): { ok: true; mode: CapabilityMode; employeeCount: number; checkCount: number; estimatedCostUsd: number; costUnknown: boolean; message: string }
    | { ok: false; message: string } {
    const gate = decideCapabilityMode({
      requested: input.mode,
      confirmLive: input.confirmLive,
      liveEnvironmentAllowed: process.env.MMG_E2E_LIBRARY_ROOT ? process.env.MMG_E2E_ALLOW_LIVE === '1' : true,
      budget: input.budget,
      estimatedCostUsd: 0,
      costKnown: input.mode === 'simulated',
    });
    if (!gate.ok) return gate;

    const { employees, positions } = activeEmployees();
    let selected = employees;
    if (input.scope === 'employee' && input.employeeId) {
      selected = employees.filter((item) => item.id === input.employeeId);
    } else if (input.scope === 'position' && input.positionId) {
      selected = employees.filter((item) => item.positionId === input.positionId);
    } else if (input.scope === 'unit' && input.unitId) {
      const positionIds = new Set(positions.filter((item) => item.unitId === input.unitId).map((item) => item.id));
      selected = employees.filter((item) => item.positionId && positionIds.has(item.positionId));
    }
    const checkCount = selected.reduce((sum, employee) => {
      const templateKey = positions.find((item) => item.id === employee.positionId)?.templateKey;
      return sum + contractForTemplate(templateKey).checks.length;
    }, 0);
    return {
      ok: true,
      mode: gate.mode,
      employeeCount: selected.length,
      checkCount,
      estimatedCostUsd: gate.mode === 'simulated' ? 0 : checkCount * 0.05,
      costUnknown: gate.mode === 'live',
      message: gate.mode === 'simulated'
        ? `Simulated dry-run: ${selected.length} employee(s), ${checkCount} check(s), $0.`
        : `Live dry-run: ${selected.length} employee(s), ${checkCount} check(s). Cost is uncertain until the provider reports usage.`,
    };
  },

  runSimulated(input: {
    scope: 'employee' | 'position' | 'unit' | 'workforce';
    employeeId?: string;
    positionId?: string;
    unitId?: string;
  }): { ok: true; run: CapabilityRunSummary; message: string } | { ok: false; message: string } {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const gate = decideCapabilityMode({ requested: 'simulated' });
    if (!gate.ok) return gate;

    const { employees, positions } = activeEmployees();
    let selected = employees;
    if (input.scope === 'employee') {
      if (!input.employeeId) return { ok: false, message: 'Pick an employee.' };
      selected = employees.filter((item) => item.id === input.employeeId);
    } else if (input.scope === 'position') {
      if (!input.positionId) return { ok: false, message: 'Pick a position.' };
      selected = employees.filter((item) => item.positionId === input.positionId);
    } else if (input.scope === 'unit') {
      if (!input.unitId) return { ok: false, message: 'Pick a department.' };
      const positionIds = new Set(positions.filter((item) => item.unitId === input.unitId).map((item) => item.id));
      selected = employees.filter((item) => item.positionId && positionIds.has(item.positionId));
    }
    if (!selected.length) return { ok: false, message: 'No active employees match that scope.' };

    const engineer = employees.find((item) => {
      const key = positions.find((position) => position.id === item.positionId)?.templateKey;
      return key === 'software_engineer';
    });

    const runId = `cap-${crypto.randomUUID()}`;
    const startedAt = new Date().toISOString();
    const results = selected.flatMap((employee) => {
      const templateKey = positions.find((item) => item.id === employee.positionId)?.templateKey;
      const summary = runSimulatedEmployee({
        runId: `${runId}-${employee.id}`,
        employee: {
          id: employee.id,
          title: employee.title,
          positionId: employee.positionId,
          templateKey,
          allowedCapabilities: employee.allowedCapabilities,
        },
        routeAssigneeId: templateKey === 'chief_of_staff' ? engineer?.id : undefined,
        now: startedAt,
      });
      return summary.results;
    });
    const finishedAt = new Date().toISOString();
    const run: CapabilityRunSummary = {
      id: runId,
      mode: 'simulated',
      scope: input.scope,
      startedAt,
      finishedAt,
      estimatedCostUsd: 0,
      results,
      passed: results.filter((item) => item.outcome === 'passed').length,
      failed: results.filter((item) => item.outcome === 'failed').length,
      blocked: results.filter((item) => item.outcome === 'blocked').length,
      unsupported: results.filter((item) => item.outcome === 'unsupported').length,
      inconclusive: results.filter((item) => item.outcome === 'inconclusive').length,
      notRun: results.filter((item) => item.outcome === 'not_run').length,
    };
    writeRun(root, run);
    return {
      ok: true,
      run,
      message: `Health Check finished: ${run.passed} passed, ${run.blocked} blocked, ${run.failed} failed.`,
    };
  },

  listRuns(): { ok: true; runs: CapabilityRunSummary[] } | { ok: false; message: string } {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    return { ok: true, runs: listRuns(root) };
  },

  getRun(runId: string): { ok: true; run: CapabilityRunSummary } | { ok: false; message: string } {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const file = path.join(runsDir(root), `${runId}.json`);
    if (!fs.existsSync(file)) return { ok: false, message: 'Capability run not found.' };
    return { ok: true, run: JSON.parse(fs.readFileSync(file, 'utf8')) as CapabilityRunSummary };
  },
};
