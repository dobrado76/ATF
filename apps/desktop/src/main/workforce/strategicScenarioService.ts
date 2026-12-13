import { generateEntityId } from '@mmg/schemas';
import {
  approveScenarioForAction,
  buildStrategicTwin,
  compareScenarioRuns,
  materialiseRecommendationRequest,
  proposeScenarioFromQuestion,
  readScenarioStore,
  referenceTwinFixture,
  simulateScenario,
  upsertScenario,
  upsertTwin,
  appendRun,
  writeScenarioStore,
  STRATEGIC_SCENARIO_SCHEMA,
  STRATEGIC_SCENARIO_SCHEMA_VERSION,
  type ScenarioDelta,
  type ScenarioStore,
  type StrategicScenario,
  type TwinWorkItem,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';
import { workEngineService } from './workEngineService.js';
import { workforceService } from './workforceService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function newId(prefix: 'STWIN' | 'SCEN' | 'SRUN'): string {
  try {
    return generateEntityId(prefix);
  } catch {
    return `${prefix}_${Date.now().toString(36)}`;
  }
}

function loadStore(now = new Date().toISOString()): { root: string; store: ScenarioStore } | { error: string } {
  const root = openRoot();
  if (!root) return { error: 'Open a library first.' };
  return { root, store: readScenarioStore(root, now) };
}

function twinFromWorkforce(now: string): ReturnType<typeof buildStrategicTwin> | { error: string } {
  const snap = workforceService.snapshot();
  if (!snap.ok) return { error: 'Open a library with a workforce first.' };
  const desk = snap.desk as {
    snapshot: {
      tasks: Array<{
        id: string;
        title: string;
        status: string;
        dependsOn?: string[];
        parentTaskId?: string;
        assignment?: { assigneeEmployeeId?: string };
      }>;
      employees: Array<{ id: string; title: string; status: string }>;
      policies: Array<{ monthlyLimit?: number; spent?: number }>;
    };
  };
  const tasks = desk.snapshot.tasks.filter((task) => !/done|cancelled|archived/i.test(task.status));
  const employees = desk.snapshot.employees.filter((employee) => employee.status === 'active');
  if (!tasks.length && !employees.length) {
    return { error: 'No open tasks or active employees to snapshot. Capture the reference twin instead, or add workforce work first.' };
  }

  const items: TwinWorkItem[] = tasks.map((task) => ({
    id: task.id,
    kind: 'task',
    title: task.title,
    sourceRef: task.id,
    objectiveIds: [],
    dependsOn: [
      ...(task.dependsOn ?? []),
      ...(task.parentTaskId ? [task.parentTaskId] : []),
    ].filter((id, index, all) => all.indexOf(id) === index && tasks.some((row) => row.id === id)),
    // Effort is not stored on WorkforceTask — mark missing rather than inventing hours.
    effortHours: { value: 8, provenance: 'estimated', note: 'Default placeholder effort — not observed on the task record.' },
    costUsd: { value: 0, provenance: 'missing', note: 'Task cost not on the workforce snapshot.' },
    ...(task.assignment?.assigneeEmployeeId
      ? { assigneeEmployeeId: task.assignment.assigneeEmployeeId }
      : employees[0]
        ? { assigneeEmployeeId: employees[0].id }
        : {}),
    constraints: [],
    status: task.status,
  }));

  const budget = desk.snapshot.policies.find((policy) => policy.monthlyLimit != null)?.monthlyLimit;

  return buildStrategicTwin({
    id: newId('STWIN'),
    title: 'Operational twin from workforce snapshot',
    now,
    items: items.length
      ? items
      : [{
        id: 'placeholder-capacity',
        kind: 'initiative',
        title: 'Capacity-only twin (no open tasks)',
        objectiveIds: [],
        dependsOn: [],
        effortHours: { value: 0, provenance: 'observed' },
        costUsd: { value: 0, provenance: 'observed' },
        constraints: [],
      }],
    employees: employees.map((employee) => ({
      employeeId: employee.id,
      title: employee.title,
      hoursPerWeek: { value: 40, provenance: 'estimated', note: 'Default week — not from a timesheet.' },
      availableHours: { value: 80, provenance: 'estimated', note: 'Two-week planning window estimate.' },
      openAssignmentCount: tasks.filter((task) => task.assignment?.assigneeEmployeeId === employee.id).length,
    })),
    ...(budget != null ? { budgetUsd: budget } : {}),
    horizonWeeks: 12,
    assumptions: [
      { statement: 'Task effort defaults are estimates until observed durations exist.', impact: 'Makespan is comparative, not a delivery promise.' },
    ],
    limitations: [
      'Snapshotted from workforce tasks/employees — does not invent project financials.',
      'Simulation state is isolated under workforce/strategic-scenarios/.',
    ],
  });
}

export const strategicScenarioService = {
  list(): Result<{
    twins: ScenarioStore['twins'];
    scenarios: ScenarioStore['scenarios'];
    runs: ScenarioStore['runs'];
  }> {
    const loaded = loadStore();
    if ('error' in loaded) return { ok: false, message: loaded.error };
    return {
      ok: true,
      twins: loaded.store.twins,
      scenarios: loaded.store.scenarios,
      runs: loaded.store.runs,
    };
  },

  captureTwin(input: { mode?: 'workforce' | 'reference'; title?: string } = {}): Result<{ twinId: string; message: string }> {
    const now = new Date().toISOString();
    const loaded = loadStore(now);
    if ('error' in loaded) return { ok: false, message: loaded.error };
    const mode = input.mode === 'reference' ? 'reference' : 'workforce';
    const twin = mode === 'reference'
      ? referenceTwinFixture(now, newId('STWIN'))
      : twinFromWorkforce(now);
    if ('error' in twin) return { ok: false, message: twin.error };
    if (input.title?.trim()) twin.title = input.title.trim();
    const store = upsertTwin(loaded.store, twin, now);
    writeScenarioStore(loaded.root, store);
    return {
      ok: true,
      twinId: twin.id,
      message: mode === 'reference'
        ? 'Reference twin captured for verified scheduling checks. Live projects were not modified.'
        : `Twin captured from ${twin.items.length} work item(s). Live projects were not modified.`,
    };
  },

  propose(input: {
    twinId?: string;
    question?: string;
    deltas?: ScenarioDelta[];
    title?: string;
  }): Result<{ scenarioId: string; scenario: StrategicScenario; message: string }> {
    const now = new Date().toISOString();
    const loaded = loadStore(now);
    if ('error' in loaded) return { ok: false, message: loaded.error };
    const twin = loaded.store.twins.find((item) => item.id === input.twinId) ?? loaded.store.twins[0];
    if (!twin) return { ok: false, message: 'Capture a baseline twin first.' };
    const question = String(input.question ?? '').trim();
    if (!question && !(input.deltas?.length)) {
      return { ok: false, message: 'Ask a strategic what-if question or supply explicit deltas.' };
    }

    let scenario: StrategicScenario;
    if (input.deltas?.length) {
      scenario = {
        schema: STRATEGIC_SCENARIO_SCHEMA,
        schemaVersion: STRATEGIC_SCENARIO_SCHEMA_VERSION,
        id: newId('SCEN'),
        twinId: twin.id,
        title: input.title?.trim() || question.slice(0, 80) || 'Manual scenario',
        question: question || 'Manual parameter scenario',
        deltas: input.deltas,
        requiredAssumptions: [
          { statement: 'Manual deltas were supplied by the operator.', impact: 'Review each assumed amount before acting.' },
          { statement: 'Simulation uses the twin snapshot only.', impact: 'Live projects stay unchanged until an approved Work Spec is submitted.' },
        ],
        status: 'draft',
        createdAt: now,
        updatedAt: now,
      };
    } else {
      scenario = proposeScenarioFromQuestion({
        id: newId('SCEN'),
        twin,
        question,
        now,
        createdBy: 'library-owner',
      });
      if (input.title?.trim()) scenario.title = input.title.trim();
    }

    writeScenarioStore(loaded.root, upsertScenario(loaded.store, scenario, now));
    return {
      ok: true,
      scenarioId: scenario.id,
      scenario,
      message: `Draft scenario ready with ${scenario.deltas.length} delta(s). Review assumptions before simulating.`,
    };
  },

  simulate(input: { scenarioId: string; compareBaseline?: boolean }): Result<{
    run: ReturnType<typeof simulateScenario>;
    baselineRun?: ReturnType<typeof simulateScenario>;
    comparison?: ReturnType<typeof compareScenarioRuns>;
    message: string;
  }> {
    const now = new Date().toISOString();
    const loaded = loadStore(now);
    if ('error' in loaded) return { ok: false, message: loaded.error };
    const scenario = loaded.store.scenarios.find((item) => item.id === input.scenarioId);
    if (!scenario) return { ok: false, message: 'Scenario not found.' };
    const twin = loaded.store.twins.find((item) => item.id === scenario.twinId);
    if (!twin) return { ok: false, message: 'Baseline twin missing for this scenario.' };

    const run = simulateScenario({
      twin,
      scenario,
      runId: newId('SRUN'),
      now,
    });
    let store = appendRun(loaded.store, run, now);
    let baselineRun: ReturnType<typeof simulateScenario> | undefined;
    let comparison: ReturnType<typeof compareScenarioRuns> | undefined;

    if (input.compareBaseline !== false) {
      const baselineScenario: StrategicScenario = {
        ...scenario,
        id: `${scenario.id}__baseline`,
        title: 'Baseline (no deltas)',
        question: 'Baseline schedule on the same twin',
        deltas: [],
        requiredAssumptions: [],
      };
      baselineRun = simulateScenario({
        twin,
        scenario: baselineScenario,
        runId: newId('SRUN'),
        now,
      });
      store = appendRun(store, baselineRun, now);
      comparison = compareScenarioRuns(baselineRun, run);
    }

    const reviewed: StrategicScenario = { ...scenario, status: scenario.status === 'draft' ? 'reviewed' : scenario.status, updatedAt: now };
    store = upsertScenario(store, reviewed, now);
    writeScenarioStore(loaded.root, store);

    return {
      ok: true,
      run,
      ...(baselineRun ? { baselineRun } : {}),
      ...(comparison ? { comparison } : {}),
      message: `Simulated makespan ${run.metrics.makespanHours}h. Results are comparative — not a forecast.`,
    };
  },

  setStatus(input: { scenarioId: string; status: StrategicScenario['status'] }): Result<{ message: string }> {
    const now = new Date().toISOString();
    const loaded = loadStore(now);
    if ('error' in loaded) return { ok: false, message: loaded.error };
    const scenario = loaded.store.scenarios.find((item) => item.id === input.scenarioId);
    if (!scenario) return { ok: false, message: 'Scenario not found.' };
    const next = input.status === 'approved_for_action'
      ? approveScenarioForAction(scenario, now)
      : { ...scenario, status: input.status, updatedAt: now };
    writeScenarioStore(loaded.root, upsertScenario(loaded.store, next, now));
    return { ok: true, message: `Scenario marked ${next.status}. Simulation records stay isolated from live projects.` };
  },

  promote(input: {
    scenarioId: string;
    runId: string;
    recommendationId: string;
    submit?: boolean;
  }): Result<{
    request: string;
    policy: 'plan_only' | 'supervised';
    notes: string[];
    previewMarkdown?: string;
    workSpecId?: string;
    message: string;
  }> {
    const loaded = loadStore();
    if ('error' in loaded) return { ok: false, message: loaded.error };
    const scenario = loaded.store.scenarios.find((item) => item.id === input.scenarioId);
    const run = loaded.store.runs.find((item) => item.id === input.runId);
    if (!scenario || !run) return { ok: false, message: 'Scenario or run not found.' };
    if (scenario.status !== 'approved_for_action') {
      return { ok: false, message: 'Approve the scenario for action before promoting a recommendation.' };
    }
    const materialised = materialiseRecommendationRequest({
      scenario,
      run,
      recommendationId: input.recommendationId,
    });
    if (!materialised.ok) return materialised;

    const preview = workEngineService.preview({
      request: materialised.request,
      policy: materialised.policy === 'plan_only' ? 'plan_only' : 'supervised',
    });
    if (!preview.ok) return preview;

    if (input.submit) {
      // Explicit second step — still goes through Work Engine submit; never mutates the twin.
      return {
        ok: true,
        request: materialised.request,
        policy: materialised.policy,
        notes: materialised.notes,
        previewMarkdown: preview.markdown,
        message: 'Preview ready. Submit from the Work Engine panel with explicit approval — the twin and scenario run were not modified.',
      };
    }

    return {
      ok: true,
      request: materialised.request,
      policy: materialised.policy,
      notes: materialised.notes,
      previewMarkdown: preview.markdown,
      message: 'Work Specification preview generated from the recommendation. Baseline simulation records are unchanged.',
    };
  },

  advisorBrief(input: { runId?: string } = {}): Result<{ context: string; message: string }> {
    const loaded = loadStore();
    if ('error' in loaded) return { ok: false, message: loaded.error };
    const run = input.runId
      ? loaded.store.runs.find((item) => item.id === input.runId)
      : loaded.store.runs[0];
    if (!run) return { ok: false, message: 'No scenario runs yet.' };
    const scenario = loaded.store.scenarios.find((item) => item.id === run.scenarioId);
    const lines = [
      'Strategic scenario advisor brief (interpretive — not a numerical engine):',
      ...(run.advisorNotes),
      '',
      'Uncertainty:',
      ...run.uncertainty.uncertainAssumptions.slice(0, 5).map((line) => `- ${line}`),
      '',
      'Model limitations:',
      ...run.uncertainty.modelLimitations.slice(0, 4).map((line) => `- ${line}`),
      '',
      scenario ? `Scenario status: ${scenario.status}` : '',
      'Do not modify live projects because a simulation looked favourable.',
    ].filter(Boolean);
    return { ok: true, context: lines.join('\n'), message: 'Advisor brief ready.' };
  },
};
