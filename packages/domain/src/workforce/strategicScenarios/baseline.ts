import { sourceFingerprint, twinFingerprint } from './fingerprint.js';
import type { StrategicTwin, TwinEmployeeCapacity, TwinWorkItem } from './types.js';
import { STRATEGIC_SCENARIO_SCHEMA_VERSION, STRATEGIC_TWIN_SCHEMA } from './types.js';

export type TwinSeedInput = {
  id: string;
  title: string;
  now: string;
  objectives?: Array<{ id: string; title: string; sourceRef?: string }>;
  items: TwinWorkItem[];
  employees: TwinEmployeeCapacity[];
  capabilities?: StrategicTwin['capabilities'];
  budgetUsd?: number;
  horizonWeeks?: number;
  assumptions?: StrategicTwin['assumptions'];
  limitations?: string[];
};

/** Build an isolated twin snapshot. Never writes to live project/task entities. */
export function buildStrategicTwin(input: TwinSeedInput): StrategicTwin {
  const twin: StrategicTwin = {
    schema: STRATEGIC_TWIN_SCHEMA,
    schemaVersion: STRATEGIC_SCENARIO_SCHEMA_VERSION,
    id: input.id,
    title: input.title,
    capturedAt: input.now,
    objectives: input.objectives ?? [],
    items: input.items,
    employees: input.employees,
    capabilities: input.capabilities ?? [],
    budgetUsd: {
      value: input.budgetUsd ?? 0,
      provenance: input.budgetUsd != null ? 'estimated' : 'missing',
      note: input.budgetUsd != null ? 'Budget supplied to twin.' : 'Budget not provided — cost comparisons are incomplete.',
    },
    horizonWeeks: {
      value: input.horizonWeeks ?? 12,
      provenance: 'estimated',
      note: 'Planning horizon for unfinished detection.',
    },
    assumptions: input.assumptions ?? [],
    limitations: [
      'Twin is a snapshot for simulation only.',
      'Observed vs estimated values stay labelled.',
      ...(input.limitations ?? []),
    ],
    sourceFingerprint: sourceFingerprint([
      input.title,
      ...input.items.map((item) => `${item.id}:${item.effortHours.value}:${item.dependsOn.join(',')}`),
      ...input.employees.map((emp) => `${emp.employeeId}:${emp.availableHours.value}`),
    ]),
  };
  // Ensure fingerprint helper stays consistent with stored twin shape.
  void twinFingerprint(twin);
  return twin;
}

/** Reference fixture: 3 projects / tasks, 2 employees — for verification tests. */
export function referenceTwinFixture(now: string, id = 'STWIN_ref'): StrategicTwin {
  return buildStrategicTwin({
    id,
    title: 'Reference delivery twin',
    now,
    objectives: [{ id: 'obj-1', title: 'Ship foundation then dependent feature' }],
    budgetUsd: 10000,
    horizonWeeks: 8,
    employees: [
      {
        employeeId: 'emp-1',
        title: 'Engineer A',
        hoursPerWeek: { value: 40, provenance: 'observed' },
        availableHours: { value: 80, provenance: 'estimated', note: 'Two-week capacity window.' },
        openAssignmentCount: 0,
      },
      {
        employeeId: 'emp-2',
        title: 'Engineer B',
        hoursPerWeek: { value: 40, provenance: 'observed' },
        availableHours: { value: 80, provenance: 'estimated' },
        openAssignmentCount: 0,
      },
    ],
    items: [
      {
        id: 'A1',
        kind: 'task',
        title: 'Foundation design',
        objectiveIds: ['obj-1'],
        dependsOn: [],
        effortHours: { value: 8, provenance: 'observed' },
        costUsd: { value: 400, provenance: 'estimated' },
        assigneeEmployeeId: 'emp-1',
        constraints: [],
      },
      {
        id: 'A2',
        kind: 'task',
        title: 'Foundation build',
        objectiveIds: ['obj-1'],
        dependsOn: ['A1'],
        effortHours: { value: 16, provenance: 'estimated' },
        costUsd: { value: 800, provenance: 'estimated' },
        assigneeEmployeeId: 'emp-1',
        constraints: [],
      },
      {
        id: 'B1',
        kind: 'task',
        title: 'Dependent feature',
        objectiveIds: ['obj-1'],
        dependsOn: ['A2'],
        effortHours: { value: 24, provenance: 'estimated' },
        costUsd: { value: 1200, provenance: 'estimated' },
        assigneeEmployeeId: 'emp-1',
        constraints: [],
      },
      {
        id: 'C1',
        kind: 'task',
        title: 'Parallel campaign asset',
        objectiveIds: [],
        dependsOn: [],
        effortHours: { value: 40, provenance: 'estimated' },
        costUsd: { value: 500, provenance: 'estimated' },
        assigneeEmployeeId: 'emp-2',
        constraints: [],
      },
    ],
    assumptions: [
      { statement: 'Engineer A remains available for the A→B path.', impact: 'If false, critical path lengthens.' },
    ],
    limitations: ['Reference fixture — not live organisational data.'],
  });
}
