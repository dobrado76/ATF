import type { WorkSpecification } from '../workEngine/types.js';
import { evaluationDefinitionHash, learningFingerprint } from './fingerprint.js';
import type {
  ComplexityBand,
  LearningDomain,
  LearningObservation,
  OutcomeQualityFlag,
} from './types.js';

export type WorkSpecLike = Pick<
  WorkSpecification,
  | 'id'
  | 'title'
  | 'workKind'
  | 'state'
  | 'policy'
  | 'steps'
  | 'acceptanceCriteria'
  | 'usage'
  | 'repairRounds'
  | 'result'
  | 'reviewFindings'
  | 'independentReview'
  | 'audit'
  | 'createdAt'
  | 'updatedAt'
  | 'coordinatorEmployeeId'
>;

function inferComplexity(spec: WorkSpecLike): ComplexityBand {
  const steps = spec.steps.length;
  const levels = spec.independentReview?.requiredLevels?.length ?? 0;
  const cost = spec.usage.costUsd;
  if (levels >= 3 || cost >= 1.5 || steps >= 8) return 'critical';
  if (levels >= 2 || cost >= 0.75 || steps >= 5) return 'complex';
  if (steps >= 3 || cost >= 0.25) return 'moderate';
  if (steps <= 1 && cost < 0.05) return 'trivial';
  return 'routine';
}

function outcomeFlags(spec: WorkSpecLike): OutcomeQualityFlag[] {
  const flags: OutcomeQualityFlag[] = [];
  if (spec.state === 'delivered' || spec.result) flags.push('task_completed');
  if (spec.result?.outcome === 'verified') flags.push('task_verified');
  const audit = spec.audit.map((item) => `${item.event} ${item.detail ?? ''}`).join(' ').toLowerCase();
  if (/user.?accept|accepted.?by.?human|principal.?accept/.test(audit)) flags.push('user_accepted');
  if (/objective.?advanc|campaign.?progress/.test(audit)) flags.push('objective_advanced');
  if (/later.?useful|delayed.?feedback.?positive|outcome.?retained/.test(audit)) flags.push('later_demonstrated_useful');
  return flags;
}

function employeeSelfDeclared(spec: WorkSpecLike): boolean {
  return spec.audit.some((item) => /self.?report|employee.?success|claimed.?complete/.test(`${item.event} ${item.detail ?? ''}`.toLowerCase()))
    || spec.steps.some((step) => /self.?report|claimed.?success/.test((step.output ?? '').toLowerCase()));
}

function primaryEmployee(spec: WorkSpecLike): string | undefined {
  const implementer = spec.steps.find((step) =>
    step.purpose === 'work' && step.employeeId && step.executor !== 'deterministic');
  return implementer?.employeeId ?? spec.steps.find((step) => step.employeeId)?.employeeId ?? spec.coordinatorEmployeeId;
}

function primaryModel(spec: WorkSpecLike): { modelId?: string; runtime?: string } {
  for (const step of spec.steps) {
    for (const handoff of step.handoffs) {
      if (handoff.runtimeNote) {
        const modelMatch = /model[:=]\s*([^\s,;]+)/i.exec(handoff.runtimeNote);
        return {
          runtime: handoff.runtimeNote.slice(0, 80),
          ...(modelMatch?.[1] ? { modelId: modelMatch[1] } : { modelId: handoff.runtimeNote.slice(0, 80) }),
        };
      }
    }
    for (const evidence of step.evidence) {
      const hay = `${evidence.ref} ${evidence.note ?? ''}`;
      if (/model|gpt|claude|runtime/i.test(hay)) {
        return { modelId: evidence.ref.slice(0, 80), runtime: evidence.producedBy };
      }
    }
  }
  return {};
}

function skillIds(spec: WorkSpecLike): string[] {
  const ids = new Set<string>();
  for (const step of spec.steps) {
    for (const skill of step.requiredSkills) ids.add(skill);
  }
  return [...ids].slice(0, 12);
}

function tools(spec: WorkSpecLike): string[] {
  const ids = new Set<string>();
  for (const step of spec.steps) {
    for (const tool of step.tools) ids.add(tool);
  }
  return [...ids].slice(0, 16);
}

function domainsFor(spec: WorkSpecLike): LearningDomain[] {
  const domains: LearningDomain[] = ['workflow', 'product'];
  if (primaryEmployee(spec)) domains.push('employee');
  if (primaryModel(spec).modelId || primaryModel(spec).runtime) domains.push('model');
  if (skillIds(spec).length) domains.push('skill');
  if (spec.steps.some((step) => step.purpose === 'review' || step.handoffs.length > 0)) domains.push('delegation');
  if (spec.steps.some((step) => /context|retriev|seed|rag/i.test(`${step.title} ${step.output ?? ''}`))) {
    domains.push('context');
  }
  return domains;
}

/**
 * Build an aggregate learning observation from a Work Specification.
 * Does not copy request/body text — only structural outcome signals.
 */
export function observationFromWorkSpec(spec: WorkSpecLike, input: { id: string; now: string }): LearningObservation | null {
  if (!spec.result && !['delivered', 'failed', 'blocked', 'canceled'].includes(spec.state)) {
    return null;
  }
  const verification = spec.result?.outcome
    ?? (spec.state === 'failed' ? 'failed' : spec.state === 'blocked' ? 'blocked' : 'unknown');
  const retries = spec.steps.reduce((sum, step) => sum + Math.max(0, step.attempts - 1), 0);
  const humanCorrections = (spec.audit.filter((item) => /human.?correct|revise|principal.?edit/i.test(item.event)).length)
    + (spec.reviewFindings?.filter((item) => item.status === 'accepted' || item.reviewLevel === 4).length ?? 0);
  const model = primaryModel(spec);
  const employeeId = primaryEmployee(spec);
  const fingerprint = learningFingerprint([
    spec.id,
    spec.workKind,
    verification,
    String(spec.usage.costUsd),
    String(spec.repairRounds),
  ]);
  const created = Date.parse(spec.createdAt);
  const updated = Date.parse(spec.updatedAt);
  const contextHit = spec.steps.find((step) => /context|retriev|seed|rag/i.test(`${step.title} ${step.output ?? ''}`));
  return {
    id: input.id,
    fingerprint,
    workSpecId: spec.id,
    workKind: spec.workKind,
    complexity: inferComplexity(spec),
    ...(employeeId ? { employeeId } : {}),
    ...(model.modelId ? { modelId: model.modelId } : {}),
    ...(model.runtime ? { runtime: model.runtime } : {}),
    skillIds: skillIds(spec),
    tools: tools(spec),
    ...(contextHit ? { contextStrategy: contextHit.title.slice(0, 80) } : {}),
    executionMethod: spec.policy,
    delegationStructure: spec.steps.length > 1
      ? `${spec.steps.length}-step:${[...new Set(spec.steps.map((step) => step.employeeId).filter(Boolean))].length}-people`
      : 'solo',
    durationMs: Number.isFinite(created) && Number.isFinite(updated) ? Math.max(0, updated - created) : undefined,
    costUsd: Number((spec.result?.costUsd ?? spec.usage.costUsd).toFixed(4)),
    retries,
    repairRounds: spec.repairRounds,
    verificationOutcome: verification as LearningObservation['verificationOutcome'],
    reviewerFindingCount: spec.reviewFindings?.length ?? 0,
    humanCorrectionCount: humanCorrections,
    employeeSelfDeclaredSuccess: employeeSelfDeclared(spec),
    outcomeFlags: outcomeFlags(spec),
    domains: domainsFor(spec),
    evaluationDefinitionHash: evaluationDefinitionHash({
      acceptanceCriteria: spec.acceptanceCriteria.map((item) => item.text),
      reviewLevels: spec.independentReview?.requiredLevels,
    }),
    recordedAt: input.now,
    history: [{ at: input.now, event: 'ingested', note: 'Aggregate observation from Work Specification result.' }],
  };
}

export function ingestWorkObservations(
  existing: readonly LearningObservation[],
  specs: readonly WorkSpecLike[],
  input: { id: (index: number) => string; now: string },
): { observations: LearningObservation[]; created: LearningObservation[] } {
  const bySpec = new Map(existing.map((item) => [item.workSpecId, item]));
  const created: LearningObservation[] = [];
  let index = 0;
  for (const spec of specs) {
    const next = observationFromWorkSpec(spec, { id: input.id(index), now: input.now });
    index += 1;
    if (!next) continue;
    const prev = bySpec.get(spec.id);
    if (prev) {
      const mergedFlags = [...new Set([...prev.outcomeFlags, ...next.outcomeFlags])];
      const delayed = mergedFlags.includes('later_demonstrated_useful') && !prev.outcomeFlags.includes('later_demonstrated_useful');
      bySpec.set(spec.id, {
        ...prev,
        costUsd: next.costUsd,
        retries: next.retries,
        repairRounds: next.repairRounds,
        verificationOutcome: next.verificationOutcome,
        reviewerFindingCount: next.reviewerFindingCount,
        humanCorrectionCount: next.humanCorrectionCount,
        outcomeFlags: mergedFlags,
        evaluationDefinitionHash: prev.evaluationDefinitionHash,
        ...(delayed ? { delayedFeedbackAt: input.now } : {}),
        history: [
          ...prev.history,
          {
            at: input.now,
            event: delayed ? 'delayed_feedback' : 'refreshed',
            note: delayed
              ? 'Later usefulness recorded without rewriting historical evidence.'
              : 'Observation refreshed from latest work result.',
          },
        ],
      });
    } else {
      bySpec.set(spec.id, next);
      created.push(next);
    }
  }
  return { observations: [...bySpec.values()], created };
}
