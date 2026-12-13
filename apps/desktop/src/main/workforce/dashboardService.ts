import {
  buildDashboardSummary,
  buildOrgContextSnapshot,
  decideCapabilityMode,
  listDecisionRecords,
  listImprovementCycles,
  listPlanningProposals,
  listPlanningReviews,
  readAutonomyPolicies,
  setAutonomyPolicy,
  TEST_PRESETS,
  writeAutonomyPolicies,
  type AutonomyLevel,
  type CapabilityBudget,
  type DashboardSummary,
  type TestPresetId,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';
import { capabilityService } from './capabilityService.js';
import { skillsBankService } from './skillsBankService.js';
import { workforceService } from './workforceService.js';

let activePresetCancelToken: { cancelled: boolean; presetId: string } | null = null;

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function libraryRecords() {
  const out: Array<{
    id: string;
    entityType: string;
    title: string;
    status?: string;
    projectId?: string;
    objective?: string;
    health?: string;
    dueAt?: string;
    endsAt?: string;
    path?: string;
  }> = [];
  for (const entityType of ['campaign', 'project', 'task'] as const) {
    for (const summary of libraryService.query({ entityType })) {
      const detail = libraryService.get(summary.id);
      const record = (detail?.record ?? {}) as Record<string, unknown>;
      out.push({
        id: summary.id,
        entityType,
        title: String(record.title ?? summary.title ?? summary.id),
        status: typeof record.status === 'string' ? record.status : summary.status,
        projectId: typeof record.projectId === 'string' ? record.projectId : summary.projectId,
        objective: typeof record.objective === 'string' ? record.objective : undefined,
        health: typeof record.health === 'string' ? record.health : summary.health,
        dueAt: typeof record.dueAt === 'string' ? record.dueAt : summary.dueAt,
        endsAt: typeof record.endsAt === 'string' ? record.endsAt : summary.endsAt,
        path: summary.path,
      });
    }
  }
  return out;
}

export const dashboardService = {
  summary(): { ok: true; summary: DashboardSummary } | { ok: false; message: string } {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const snap = workforceService.snapshot();
    if (!snap.ok) return snap;
    const desk = snap.desk as {
      providers?: Array<{ id: string; available?: boolean; liveVerified?: boolean }>;
      snapshot: {
        employees: Array<{
          id: string;
          title: string;
          name?: string;
          status: string;
          actorKind: string;
          preferredProviderId?: string;
          preferredModelId?: string;
          unitId: string;
          positionId: string;
          reportsToEmployeeId?: string;
          allowedCapabilities?: string[];
          allowedProjectIds?: string[];
          knowledgeScope?: { organization?: boolean; projectIds?: string[]; restricted?: boolean };
        }>;
        positions: Array<{ id: string; templateKey?: string; unitId: string }>;
        tasks: Array<{ id: string; title: string; status: string; projectId?: string; assignee?: string; assignment?: { lifecycle?: string; assigneeEmployeeId?: string } }>;
        events: Array<{ id: string; title: string; category: string; at: string; actorEmployeeId?: string; organizationId: string }>;
        gaps: Array<{ id: string; title: string; status: string }>;
      };
    };
    const runs = capabilityService.listRuns();
    const planningProposals = listPlanningProposals(root);
    const planningReviews = listPlanningReviews(root);
    const cycles = listImprovementCycles(root);
    const autonomyStore = readAutonomyPolicies(root);
    const cos = desk.snapshot.employees.find((item) => /chief of staff/i.test(item.title)) ?? desk.snapshot.employees[0];
    const orgContext = cos
      ? buildOrgContextSnapshot({
        libraryRoot: root,
        libraryName: libraryService.status().name ?? undefined,
        employee: cos,
        snapshot: desk.snapshot as never,
        records: libraryRecords(),
        decisions: listDecisionRecords(root).map((record) => ({
          id: record.id,
          title: record.problem.slice(0, 120) || record.id,
          summary: record.recommendation,
          status: record.outcome,
          at: record.updatedAt ?? record.createdAt,
          sourceRef: `workforce/decisions/${record.id}.json`,
        })),
      })
      : undefined;

    const skillsByEmployee: Record<string, Array<{ skillId: string; version: string; compatibility: string }>> = {};
    const assignments = skillsBankService.assignments();
    if (assignments.ok) {
      for (const emp of desk.snapshot.employees) {
        const direct = assignments.assignments
          .filter((item) => (item.target === 'employee' && item.targetId === emp.id)
            || (item.target === 'position' && item.targetId === emp.positionId)
            || (item.target === 'org_unit' && item.targetId === emp.unitId));
        skillsByEmployee[emp.id] = direct.map((item) => ({
          skillId: item.skillId,
          version: item.version,
          compatibility: emp.preferredProviderId ? 'configured' : 'instruction_only',
        }));
      }
    }

    const summary = buildDashboardSummary({
      snapshot: desk.snapshot as never,
      providers: desk.providers,
      skillsByEmployee,
      runs: runs.ok ? runs.runs : [],
      planningProposals,
      planningReviews,
      cycles,
      orgContext,
      autonomyStore,
    });
    return { ok: true, summary };
  },

  runPreset(input: {
    presetId: TestPresetId;
    employeeId?: string;
    unitId?: string;
    confirmLive?: boolean;
    budget?: CapabilityBudget;
  }): { ok: boolean; message: string; result?: unknown; commandHint?: string } {
    const preset = TEST_PRESETS.find((item) => item.id === input.presetId);
    if (!preset) return { ok: false, message: 'Unknown test preset.' };

    const token = { cancelled: false, presetId: preset.id };
    activePresetCancelToken = token;
    try {
      if (preset.usesLiveModel) {
        const gate = decideCapabilityMode({
          requested: 'live',
          confirmLive: input.confirmLive,
          liveEnvironmentAllowed: process.env.MMG_E2E_LIBRARY_ROOT ? process.env.MMG_E2E_ALLOW_LIVE === '1' : true,
          budget: input.budget,
          estimatedCostUsd: preset.estimatedCostUsd,
          costKnown: false,
        });
        if (!gate.ok) return { ok: false, message: gate.message };
        return {
          ok: false,
          message: 'Live preset confirmation checked, but live dashboard execution is disabled until a provider check runner is wired.',
        };
      }
      if (token.cancelled) return { ok: false, message: 'Test run cancelled.' };

      if (preset.id === 'employee_capability') {
        return capabilityService.runSimulated({ scope: 'employee', employeeId: input.employeeId });
      }
      if (preset.id === 'department_capability') {
        return capabilityService.runSimulated({ scope: 'unit', unitId: input.unitId });
      }
      if (preset.id === 'full_health_check') {
        return capabilityService.runSimulated({ scope: 'workforce' });
      }
      if (preset.id === 'org_awareness') {
        const summary = dashboardService.summary();
        if (!summary.ok) return summary;
        const claims = summary.summary.awareness.strategicObjectives.length;
        return {
          ok: true,
          message: `Organisational awareness snapshot built (${claims} strategic objective claim(s), $0 deterministic).`,
          result: summary.summary.awareness,
        };
      }
      if (preset.commandHint) {
        return {
          ok: true,
          message: `Deterministic repo suite (${preset.title}, $0). Run in terminal: ${preset.commandHint}`,
          commandHint: preset.commandHint,
        };
      }
      return { ok: true, message: `${preset.title} ready ($0).` };
    } finally {
      if (activePresetCancelToken === token) activePresetCancelToken = null;
    }
  },

  stopActiveTest(): { ok: true; message: string } {
    if (activePresetCancelToken) {
      activePresetCancelToken.cancelled = true;
    }
    workforceService.stopAllRuns();
    return { ok: true, message: 'Stop requested for active workforce tests and runs.' };
  },

  setAutonomyPolicy(input: {
    employeeId: string;
    level: AutonomyLevel;
    allowPrivilegeExpansion?: boolean;
    updatedBy?: string;
  }): { ok: boolean; message: string } {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const current = readAutonomyPolicies(root);
    const next = setAutonomyPolicy(current, {
      employeeId: input.employeeId,
      level: input.level,
      allowPrivilegeExpansion: input.allowPrivilegeExpansion,
      updatedBy: input.updatedBy,
    });
    if (!next.ok) return next;
    writeAutonomyPolicies(root, next.store);
    return { ok: true, message: `Updated autonomy policy for ${input.employeeId} to ${input.level}.` };
  },
};
