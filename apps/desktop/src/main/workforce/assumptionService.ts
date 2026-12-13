import { generateEntityId } from '@mmg/schemas';
import { readKnowledgeIntegrityReport } from '@mmg/domain';
import {
  attachAssumptionEvidence,
  authorizeAssumption,
  buildAssumptionAdvisorBrief,
  criticalAssumptionsForWork,
  extractAssumptionsFromDecision,
  extractAssumptionsFromText,
  extractAssumptionsFromWork,
  formatAdvisorAssumptionContext,
  linkAssumptionDependent,
  listDecisionRecords,
  listWorkSpecifications,
  rankAssumptions,
  readAssumptionStore,
  reevaluateAssumptionsFromIntegrity,
  setAssumptionStatus,
  supersedeAssumption,
  traverseAssumptionImpact,
  upsertAssumption,
  writeAssumptionStore,
  type AssumptionCandidate,
  type AssumptionEvidence,
  type AssumptionRecord,
  type AssumptionStatus,
  type AssumptionSubjectRef,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';
import { workforceService } from './workforceService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function newId(): string {
  try {
    return generateEntityId('ASSUM');
  } catch {
    return `ASSUM_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }
}

function principal(employeeId?: string): Parameters<typeof authorizeAssumption>[0] {
  if (!employeeId) return { kind: 'owner' };
  const snap = workforceService.snapshot();
  if (!snap.ok) return { kind: 'employee', employeeId, standingAuthority: [] };
  const employee = (snap.desk as { snapshot: { employees: Array<{ id: string; standingAuthority?: string[] }> } }).snapshot.employees.find((item) => item.id === employeeId);
  return { kind: 'employee', employeeId, standingAuthority: employee?.standingAuthority ?? [] };
}

/** Sweep integrity findings into the registry. Called from attention scans. */
export function syncAssumptionsFromIntegrity(root: string, now = new Date().toISOString()) {
  const store = readAssumptionStore(root, now);
  const integrity = readKnowledgeIntegrityReport(root);
  const findings = (integrity?.findings ?? []).map((item) => ({
    id: item.id,
    kind: item.kind,
    sourceRef: item.sourceRef,
    ...(item.relatedRef ? { relatedRef: item.relatedRef } : {}),
    summary: item.summary,
    status: item.status,
    ...(item.severity ? { severity: item.severity } : {}),
  }));
  const sweep = reevaluateAssumptionsFromIntegrity(store, findings, { now });
  if (sweep.changed.length) writeAssumptionStore(root, sweep.store);
  return sweep;
}

export const assumptionService = {
  list(input: { includeClosed?: boolean; subjectKind?: string; subjectId?: string } = {}): Result<{
    assumptions: AssumptionRecord[];
    counts: { critical: number; unverified: number; contradicted: number; open: number };
  }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    syncAssumptionsFromIntegrity(root);
    let rows = readAssumptionStore(root).assumptions;
    if (!input.includeClosed) rows = rows.filter((item) => !['superseded', 'resolved'].includes(item.status));
    if (input.subjectKind && input.subjectId) {
      rows = rows.filter((item) => [...item.subjects, ...item.dependents].some((ref) => ref.kind === input.subjectKind && ref.id === input.subjectId));
    }
    const ranked = rankAssumptions(rows);
    return {
      ok: true,
      assumptions: ranked,
      counts: {
        critical: ranked.filter((item) => (item.impactIfIncorrect === 'high' || item.impactIfIncorrect === 'critical') && !['supported', 'resolved', 'superseded'].includes(item.status)).length,
        unverified: ranked.filter((item) => item.status === 'unverified' || item.status === 'plausible').length,
        contradicted: ranked.filter((item) => item.status === 'contradicted').length,
        open: ranked.filter((item) => !['supported', 'resolved', 'superseded'].includes(item.status)).length,
      },
    };
  },

  create(input: AssumptionCandidate & { employeeId?: string }): Result<{ assumption: AssumptionRecord; created: boolean; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const allowed = authorizeAssumption(principal(input.employeeId), 'create');
    if (!allowed.ok) return allowed;
    const now = new Date().toISOString();
    const result = upsertAssumption(readAssumptionStore(root, now), input, { id: newId(), now, actor: input.employeeId ?? 'library-owner' });
    writeAssumptionStore(root, result.store);
    return {
      ok: true,
      assumption: result.record,
      created: result.created,
      message: result.created ? 'Assumption recorded as unverified.' : 'Matched an existing assumption; linked subjects and evidence were merged.',
    };
  },

  extract(input: {
    text?: string;
    decisionId?: string;
    workSpecId?: string;
    employeeId?: string;
    persist?: boolean;
  }): Result<{ candidates: AssumptionCandidate[]; assumptions: AssumptionRecord[]; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let candidates: AssumptionCandidate[] = [];
    if (input.text?.trim()) {
      candidates = extractAssumptionsFromText(input.text, { proposingEmployeeId: input.employeeId });
    } else if (input.decisionId) {
      const decision = listDecisionRecords(root).find((item) => item.id === input.decisionId);
      if (!decision) return { ok: false, message: 'Decision not found.' };
      candidates = extractAssumptionsFromDecision({
        decisionId: decision.id,
        problem: decision.problem,
        uncertainties: decision.uncertainties,
        evidence: decision.evidence,
        employeeId: input.employeeId ?? decision.employeeId,
        now,
      });
    } else if (input.workSpecId) {
      const spec = listWorkSpecifications(root).find((item) => item.id === input.workSpecId);
      if (!spec) return { ok: false, message: 'Work specification not found.' };
      candidates = extractAssumptionsFromWork({
        workSpecId: spec.id,
        title: spec.title,
        request: spec.request,
        objective: spec.objective,
        requirements: spec.requirements,
        workKind: spec.workKind,
        proposingEmployeeId: input.employeeId ?? spec.coordinatorEmployeeId,
        now,
      });
    } else {
      return { ok: false, message: 'Provide text, a decision id, or a work specification id.' };
    }

    if (!input.persist) {
      return { ok: true, candidates, assumptions: [], message: `Found ${candidates.length} material assumption(s). Nothing was saved.` };
    }
    let store = readAssumptionStore(root, now);
    const assumptions: AssumptionRecord[] = [];
    for (const candidate of candidates) {
      const upserted = upsertAssumption(store, candidate, { id: newId(), now, actor: input.employeeId ?? 'library-owner' });
      store = upserted.store;
      assumptions.push(upserted.record);
    }
    writeAssumptionStore(root, store);
    if (input.workSpecId) {
      // Soft-link: dependents already include the work spec from extraction.
    }
    return { ok: true, candidates, assumptions, message: `Recorded ${assumptions.length} assumption(s). Status stays unverified until evidence arrives.` };
  },

  evidence(input: { assumptionId: string; evidence: AssumptionEvidence; employeeId?: string }): Result<{ assumption: AssumptionRecord; impact?: ReturnType<typeof traverseAssumptionImpact>; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const allowed = authorizeAssumption(principal(input.employeeId), 'evidence');
    if (!allowed.ok) return allowed;
    const applied = attachAssumptionEvidence(readAssumptionStore(root), {
      assumptionId: input.assumptionId,
      evidence: input.evidence,
      actor: input.employeeId ?? 'library-owner',
      now: new Date().toISOString(),
    });
    if (!applied.ok) return applied;
    writeAssumptionStore(root, applied.store);
    const impact = traverseAssumptionImpact(applied.store, applied.record.id);
    return {
      ok: true,
      assumption: applied.record,
      ...(impact ? { impact } : {}),
      message: applied.record.status === 'contradicted'
        ? 'Contradicting evidence recorded. Dependent work is flagged for review — approved decisions were not rewritten.'
        : 'Evidence attached.',
    };
  },

  setStatus(input: { assumptionId: string; status: AssumptionStatus; note?: string; employeeId?: string }): Result<{ assumption: AssumptionRecord; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const allowed = authorizeAssumption(principal(input.employeeId), 'status');
    if (!allowed.ok) return allowed;
    const applied = setAssumptionStatus(readAssumptionStore(root), {
      assumptionId: input.assumptionId,
      status: input.status,
      actor: input.employeeId ?? 'library-owner',
      now: new Date().toISOString(),
      note: input.note,
    });
    if (!applied.ok) return applied;
    writeAssumptionStore(root, applied.store);
    return { ok: true, assumption: applied.record, message: `Assumption marked ${input.status}.` };
  },

  link(input: { assumptionId: string; dependent: AssumptionSubjectRef; employeeId?: string }): Result<{ assumption: AssumptionRecord; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const allowed = authorizeAssumption(principal(input.employeeId), 'link');
    if (!allowed.ok) return allowed;
    const applied = linkAssumptionDependent(readAssumptionStore(root), {
      assumptionId: input.assumptionId,
      dependent: input.dependent,
      actor: input.employeeId ?? 'library-owner',
      now: new Date().toISOString(),
    });
    if (!applied.ok) return applied;
    writeAssumptionStore(root, applied.store);
    return { ok: true, assumption: applied.record, message: 'Dependent linked.' };
  },

  impact(assumptionId: string): Result<{ impact: NonNullable<ReturnType<typeof traverseAssumptionImpact>>; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const impact = traverseAssumptionImpact(readAssumptionStore(root), assumptionId);
    if (!impact) return { ok: false, message: 'Assumption not found.' };
    return { ok: true, impact, message: impact.explanation[0] ?? 'Impact assessed.' };
  },

  advisorBrief(input: { subjectKind?: string; subjectId?: string; decisionHasOptions?: boolean } = {}): Result<{ brief: ReturnType<typeof buildAssumptionAdvisorBrief>; context: string; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    syncAssumptionsFromIntegrity(root);
    const brief = buildAssumptionAdvisorBrief(readAssumptionStore(root), {
      ...(input.subjectKind && input.subjectId ? { subject: { kind: input.subjectKind as AssumptionSubjectRef['kind'], id: input.subjectId } } : {}),
      decisionHasOptions: input.decisionHasOptions,
    });
    return { ok: true, brief, context: formatAdvisorAssumptionContext(brief), message: brief.summary };
  },

  forWork(workSpecId: string): Result<{ assumptions: AssumptionRecord[]; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const assumptions = criticalAssumptionsForWork(readAssumptionStore(root), workSpecId);
    return { ok: true, assumptions, message: assumptions.length ? `${assumptions.length} critical assumption(s) linked to this work.` : 'No critical assumptions linked yet.' };
  },

  supersede(input: { assumptionId: string; statement: string; employeeId?: string }): Result<{ previous: AssumptionRecord; replacement: AssumptionRecord; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const allowed = authorizeAssumption(principal(input.employeeId), 'supersede');
    if (!allowed.ok) return allowed;
    const current = readAssumptionStore(root).assumptions.find((item) => item.id === input.assumptionId);
    if (!current) return { ok: false, message: 'Assumption not found.' };
    const applied = supersedeAssumption(readAssumptionStore(root), {
      assumptionId: input.assumptionId,
      newId: newId(),
      actor: input.employeeId ?? 'library-owner',
      now: new Date().toISOString(),
      replacement: {
        statement: input.statement,
        origin: 'manual',
        domain: current.domain,
        impactIfIncorrect: current.impactIfIncorrect,
        subjects: current.subjects,
        dependents: current.dependents,
      },
    });
    if (!applied.ok) return applied;
    writeAssumptionStore(root, applied.store);
    return { ok: true, previous: applied.previous, replacement: applied.replacement, message: 'Assumption superseded. History is preserved.' };
  },

  /** Used when recording a decision: promote uncertainties into the registry. */
  ingestDecision(decisionId: string): Result<{ assumptions: AssumptionRecord[]; message: string }> {
    return assumptionService.extract({ decisionId, persist: true });
  },

  /** Used when specifying work: extract and persist critical assumptions; return ids for the spec. */
  ingestWorkSpec(workSpecId: string): Result<{ assumptionIds: string[]; assumptions: AssumptionRecord[]; message: string }> {
    const extracted = assumptionService.extract({ workSpecId, persist: true });
    if (!extracted.ok) return extracted;
    return {
      ok: true,
      assumptionIds: extracted.assumptions.map((item) => item.id),
      assumptions: extracted.assumptions,
      message: extracted.message,
    };
  },
};
