import type { WorkArtefact, WorkEvidence, WorkEvidenceKind, WorkExecutionPolicy } from './types.js';

export const WORK_SPECIFY_TOOL = 'work_specify';
export const WORK_REPORT_TOOL = 'work_report';
export const WORK_ENGINE_TOOL_NAMES = [WORK_SPECIFY_TOOL, WORK_REPORT_TOOL] as const;

export const WORK_ENGINE_LOOP_SYSTEM = [
  'This assignment belongs to an MCC Work Specification. Follow the Work Execution skill.',
  `Report your result with {"tool":"${WORK_REPORT_TOOL}","summary":"...","artefacts":[{"kind":"document|report|branch|wiki_proposal","ref":"..."}],"evidence":[{"kind":"source|document|review|observation|note","ref":"...","note":"..."}]} before your final answer.`,
  `For sub-work too large for this step, call {"tool":"${WORK_SPECIFY_TOOL}","objective":"...","requirements":["..."]}. It becomes a sub-specification; it does not run anything by itself.`,
  'Never claim tests, builds or saved state you did not observe. MCC re-checks those itself.',
].join('\n');

const POLICY_RANK: Record<WorkExecutionPolicy, number> = { plan_only: 0, supervised: 1, bounded_autonomous: 2 };

/** A sub-specification can never run with more autonomy than the work that created it. */
export function stricterPolicy(parent: WorkExecutionPolicy, requested: WorkExecutionPolicy | undefined): WorkExecutionPolicy {
  if (!requested) return parent;
  return POLICY_RANK[requested] <= POLICY_RANK[parent] ? requested : parent;
}

const EMPLOYEE_EVIDENCE: ReadonlySet<WorkEvidenceKind> = new Set(['source', 'document', 'review', 'observation', 'advice', 'note']);
const ARTEFACT_KINDS: ReadonlySet<WorkArtefact['kind']> = new Set(['document', 'report', 'plan', 'decision', 'branch', 'wiki_proposal', 'configuration']);

export type WorkReportCall = {
  summary: string;
  artefacts: WorkArtefact[];
  evidence: Array<Omit<WorkEvidence, 'at' | 'stepId'>>;
};

/**
 * Employees may report sources, documents, reviews and observations. Test, build,
 * diff, delegation and state evidence come only from MCC itself, so an employee
 * claim of that kind is recorded as a note.
 */
export function parseWorkReport(request: Record<string, unknown>): { ok: true; report: WorkReportCall } | { ok: false; message: string } {
  const summary = typeof request.summary === 'string' ? request.summary.trim() : '';
  if (!summary) return { ok: false, message: 'work_report needs a summary.' };
  const artefacts = (Array.isArray(request.artefacts) ? request.artefacts : []).flatMap((item): WorkArtefact[] => {
    if (!item || typeof item !== 'object') return [];
    const row = item as { kind?: unknown; ref?: unknown; title?: unknown };
    if (typeof row.ref !== 'string' || !row.ref.trim()) return [];
    const kind = ARTEFACT_KINDS.has(row.kind as WorkArtefact['kind']) ? (row.kind as WorkArtefact['kind']) : 'document';
    return [{ kind, ref: row.ref.trim().slice(0, 400), ...(typeof row.title === 'string' ? { title: row.title.slice(0, 200) } : {}) }];
  }).slice(0, 20);
  const evidence = (Array.isArray(request.evidence) ? request.evidence : []).flatMap((item): WorkReportCall['evidence'] => {
    if (!item || typeof item !== 'object') return [];
    const row = item as { kind?: unknown; ref?: unknown; note?: unknown };
    if (typeof row.ref !== 'string' || !row.ref.trim()) return [];
    const claimed = String(row.kind ?? 'note') as WorkEvidenceKind;
    const kind: WorkEvidenceKind = EMPLOYEE_EVIDENCE.has(claimed) ? claimed : 'note';
    const note = typeof row.note === 'string' ? row.note.slice(0, 600) : undefined;
    return [{
      kind,
      ref: row.ref.trim().slice(0, 400),
      producedBy: 'employee',
      ...(kind !== claimed ? { note: `Claimed ${claimed}; recorded as a note because MCC verifies ${claimed} itself.${note ? ` ${note}` : ''}` } : note ? { note } : {}),
    }];
  }).slice(0, 30);
  return { ok: true, report: { summary: summary.slice(0, 4000), artefacts, evidence } };
}

export type WorkSpecifyCall = { objective: string; requirements: string[]; policy?: WorkExecutionPolicy };

export function parseWorkSpecify(request: Record<string, unknown>): { ok: true; call: WorkSpecifyCall } | { ok: false; message: string } {
  const objective = typeof request.objective === 'string' ? request.objective.trim() : '';
  if (objective.length < 8) return { ok: false, message: 'work_specify needs an objective of at least a few words.' };
  const requirements = Array.isArray(request.requirements) ? request.requirements.map(String).map((item) => item.trim()).filter(Boolean).slice(0, 12) : [];
  const policy = ['plan_only', 'supervised', 'bounded_autonomous'].includes(String(request.policy)) ? (request.policy as WorkExecutionPolicy) : undefined;
  return { ok: true, call: { objective: objective.slice(0, 2000), requirements, ...(policy ? { policy } : {}) } };
}
