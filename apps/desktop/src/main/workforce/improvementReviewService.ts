import fs from 'node:fs';
import path from 'node:path';
import { generateEntityId } from '@mmg/schemas';
import {
  attachImprovementAdvisorNote,
  evaluateImprovementCycle,
  listImprovementCycles,
  listPlanningProposals,
  rollbackImprovementCycle,
  runImprovementReview,
  transitionImprovementCycle,
  writeImprovementCycle,
  type BaselineMetric,
  type ImprovementCycle,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';
import { capabilityService } from './capabilityService.js';
import { workforceService } from './workforceService.js';

/** Read repo-local E2E history when present. Never writes into the library. */
function readOptionalE2eHistory(): Array<{
  testId: string;
  title: string;
  status: string;
  signature?: string;
  classification?: string;
  error?: string;
  at: string;
  runId: string;
  durationMs?: number;
}> {
  const candidates = [
    path.join(process.cwd(), 'test-results', 'e2e', 'history.jsonl'),
    path.join(process.cwd(), 'apps', 'desktop', 'test-results', 'e2e', 'history.jsonl'),
  ];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    return fs.readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .filter(Boolean)
      .flatMap((line) => {
        try {
          return [JSON.parse(line)];
        } catch {
          return [];
        }
      });
  }
  return [];
}

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function organizationId(): string | undefined {
  return libraryService.query({ entityType: 'company' })[0]?.id;
}

function deskSlice() {
  const snap = workforceService.snapshot();
  if (!snap.ok) return undefined;
  const desk = snap.desk as {
    snapshot: {
      tasks: Array<{ id: string; title: string; status: string; assignment?: { lifecycle?: string; blockedReason?: string; acceptanceCriteria?: string; assigneeEmployeeId?: string } }>;
      events: Array<{ id: string; title: string; category: string; at: string; description?: string; severity?: string; organizationId: string }>;
      employees: Array<{ id: string; title: string }>;
    };
  };
  return desk.snapshot;
}

export const improvementReviewService = {
  list(): { ok: true; cycles: ImprovementCycle[] } | { ok: false; message: string } {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    return { ok: true, cycles: listImprovementCycles(root) };
  },

  runReview(input: {
    humanNote?: string;
    proposerEmployeeId?: string;
  } = {}): { ok: true; cycle: ImprovementCycle; message: string; advisorRecommended: boolean } | { ok: false; message: string } {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const org = organizationId();
    if (!org) return { ok: false, message: 'This library has no company record.' };
    const desk = deskSlice();
    if (!desk) return { ok: false, message: 'Workforce snapshot unavailable.' };

    const runs = capabilityService.listRuns();
    const result = runImprovementReview({
      cycleId: generateEntityId('WFGAP'),
      organizationId: org,
      snapshot: desk as never,
      runs: runs.ok ? runs.runs : [],
      planning: listPlanningProposals(root),
      e2eHistory: readOptionalE2eHistory(),
      humanNotes: input.humanNote?.trim()
        ? [{ id: `human-${Date.now()}`, title: 'Human feedback', detail: input.humanNote.trim() }]
        : undefined,
      proposerEmployeeId: input.proposerEmployeeId,
      existingCycles: listImprovementCycles(root),
    });
    if (!result.ok) return result;
    writeImprovementCycle(root, result.cycle);
    return {
      ok: true,
      cycle: result.cycle,
      message: result.message,
      advisorRecommended: result.advisorRecommended,
    };
  },

  transition(input: {
    cycleId: string;
    to: ImprovementCycle['state'];
    actorEmployeeId?: string;
    note?: string;
    rejectionReason?: string;
  }): { ok: true; cycle: ImprovementCycle; message: string } | { ok: false; message: string } {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const current = listImprovementCycles(root).find((item) => item.id === input.cycleId);
    if (!current) return { ok: false, message: 'Improvement cycle not found.' };
    const next = transitionImprovementCycle(current, input.to, {
      actorEmployeeId: input.actorEmployeeId,
      note: input.note,
      rejectionReason: input.rejectionReason,
    });
    if (!next.ok) return next;
    writeImprovementCycle(root, next.cycle);
    return { ok: true, cycle: next.cycle, message: `Marked ${input.to}.` };
  },

  advisorChallenge(input: {
    cycleId: string;
    note: string;
  }): { ok: true; cycle: ImprovementCycle; message: string } | { ok: false; message: string } {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const current = listImprovementCycles(root).find((item) => item.id === input.cycleId);
    if (!current) return { ok: false, message: 'Improvement cycle not found.' };
    const next = attachImprovementAdvisorNote(current, input.note);
    writeImprovementCycle(root, next);
    return { ok: true, cycle: next, message: 'Advisor challenge recorded. No system change executed.' };
  },

  evaluate(input: {
    cycleId: string;
    afterMetrics: BaselineMetric[];
    operationalEvidence: string;
    actorEmployeeId?: string;
  }): { ok: true; cycle: ImprovementCycle; improved: boolean; comparison: unknown; message: string } | { ok: false; message: string } {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const current = listImprovementCycles(root).find((item) => item.id === input.cycleId);
    if (!current) return { ok: false, message: 'Improvement cycle not found.' };
    const result = evaluateImprovementCycle({
      cycle: current,
      afterMetrics: input.afterMetrics,
      operationalEvidence: input.operationalEvidence,
      actorEmployeeId: input.actorEmployeeId,
    });
    if (!result.ok) return result;
    writeImprovementCycle(root, result.cycle);
    return {
      ok: true,
      cycle: result.cycle,
      improved: result.improved,
      comparison: result.comparison,
      message: result.improved
        ? 'Improvement retained: before/after comparison improved with operational evidence.'
        : 'Intervention did not improve the primary metric (or worsened others). Consider rollback.',
    };
  },

  rollback(input: {
    cycleId: string;
    reason: string;
    actorEmployeeId?: string;
  }): { ok: true; cycle: ImprovementCycle; message: string } | { ok: false; message: string } {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const current = listImprovementCycles(root).find((item) => item.id === input.cycleId);
    if (!current) return { ok: false, message: 'Improvement cycle not found.' };
    const result = rollbackImprovementCycle({
      cycle: current,
      reason: input.reason,
      actorEmployeeId: input.actorEmployeeId,
    });
    if (!result.ok) return result;
    writeImprovementCycle(root, result.cycle);
    return { ok: true, cycle: result.cycle, message: 'Cycle rolled back. The running MCC process was not self-replaced.' };
  },
};
