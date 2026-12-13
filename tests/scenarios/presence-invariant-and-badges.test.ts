import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { generateDemoLibrary, demoPackageById } from '@mmg/domain';
import {
  DEFAULT_PRESENCE_STALL_THRESHOLD_MS,
  defaultAttentionPreferences,
  derivePresence,
  detectAttentionSignals,
  emptyAttentionStore,
  emptySnapshot,
  isOpenAssignmentForEmployee,
  runAttentionCycle,
  type Employee,
  type Position,
  type WorkforceEvent,
  type WorkforceExecution,
  type WorkforceSnapshot,
  type WorkforceTask,
} from '@mmg/domain/workforce';
import { assignmentBadgeTone, assignmentBadgeTooltip } from '../../apps/desktop/src/renderer/modules/workforce/compactSidebar';

const tempDirs: string[] = [];

function mkTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-presence-scenario-'));
  tempDirs.push(dir);
  return dir;
}

function readJsonDir<T>(dir: string): T[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as T);
}

function loadDemoWorkforceSnapshot(root: string): WorkforceSnapshot {
  const snapshot = emptySnapshot();
  snapshot.employees = readJsonDir<Employee>(path.join(root, 'workforce', 'employees'));
  snapshot.positions = readJsonDir<Position>(path.join(root, 'workforce', 'positions'));
  snapshot.tasks = readJsonDir<WorkforceTask>(path.join(root, 'tasks'));
  snapshot.executions = readJsonDir<WorkforceExecution>(path.join(root, 'workforce', 'executions'));
  snapshot.events = readJsonDir<WorkforceEvent>(path.join(root, 'workforce', 'events'));
  return snapshot;
}

afterEach(() => {
  while (tempDirs.length) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Scenario: presence invariant and per-employee open-assignment sidebar badges', () => {
  it('enforces the presence invariant across the generated Emberforge demo library and aligns stalled presence with Attention items', () => {
    const root = mkTempDir();
    const emberforge = demoPackageById('emberforge')!;
    expect(emberforge).toBeDefined();
    generateDemoLibrary(emberforge, root);
    const snapshot = loadDemoWorkforceSnapshot(root);
    const anchorNow = `${emberforge.anchorDate}T09:00:00.000Z`;

    expect(snapshot.employees.length).toBeGreaterThanOrEqual(4);

    const byPresence = new Map<string, Array<{ employeeId: string; count: number; tone: string }>>();

    for (const emp of snapshot.employees) {
      const openTasks = snapshot.tasks.filter((task) => isOpenAssignmentForEmployee(task, emp.id));
      const derived = derivePresence(snapshot, emp.id, { now: anchorNow });

      // Count matches open assignments (completed & canceled excluded).
      expect(derived.assignmentCount).toBe(openTasks.length);
      expect(derived.reason.length).toBeGreaterThan(0);

      // Core invariant: open assignments => NEVER idle; zero open assignments => idle.
      if (openTasks.length > 0) {
        expect(derived.presence).not.toBe('idle');
      } else if (emp.status === 'active') {
        expect(derived.presence).toBe('idle');
      }

      const tone = assignmentBadgeTone(derived.presence);
      const tooltip = assignmentBadgeTooltip(derived.assignmentCount, derived.presence, derived.note);
      expect(tooltip).toContain(String(derived.assignmentCount));

      const bucket = byPresence.get(derived.presence) ?? [];
      bucket.push({ employeeId: emp.id, count: derived.assignmentCount, tone });
      byPresence.set(derived.presence, bucket);
    }

    // Demo coverage: queued, blocked, awaiting_your_approval, stalled, and idle are all represented.
    expect(byPresence.get('queued')?.length ?? 0).toBeGreaterThanOrEqual(1);
    expect(byPresence.get('blocked')?.length ?? 0).toBeGreaterThanOrEqual(1);
    expect(byPresence.get('awaiting_your_approval')?.length ?? 0).toBeGreaterThanOrEqual(1);
    expect(byPresence.get('stalled')?.length ?? 0).toBeGreaterThanOrEqual(1);
    expect(byPresence.get('idle')?.length ?? 0).toBeGreaterThanOrEqual(1);

    // Badge colour mapping per state.
    expect(byPresence.get('queued')![0]!.tone).toBe('neutral');
    expect(byPresence.get('blocked')![0]!.tone).toBe('red');
    expect(byPresence.get('stalled')![0]!.tone).toBe('red');
    expect(byPresence.get('awaiting_your_approval')![0]!.tone).toBe('amber');

    // Stalled assignment also raises an Attention Engine `assignment_stalled` item.
    let seq = 0;
    const store = emptyAttentionStore(anchorNow);
    const detected = detectAttentionSignals({
      now: anchorNow,
      snapshot,
      stallThresholdMs: DEFAULT_PRESENCE_STALL_THRESHOLD_MS,
      records: [],
      memory: store.memory,
    });
    const cycle = runAttentionCycle(store, detected.observations, {
      now: anchorNow,
      cycleId: 'cycle-presence-scenario',
      prefs: defaultAttentionPreferences(),
      ranDetectors: detected.ran,
      objectives: [],
      capacity: {
        activeEmployees: snapshot.employees.filter((e) => e.status === 'active').length,
        openAssignments: snapshot.tasks.filter((t) => t.assignment && !['completed', 'canceled'].includes(t.assignment.lifecycle ?? '')).length,
      },
      proposals: [],
      newId: () => `ATTN_${++seq}`,
    });
    const stalledItems = cycle.store.items.filter((item) => item.type === 'assignment_stalled');
    expect(stalledItems.length).toBeGreaterThanOrEqual(1);
    expect(stalledItems.some((item) => item.affected.employeeIds.includes(byPresence.get('stalled')![0]!.employeeId))).toBe(true);
  }, 20_000);
});
