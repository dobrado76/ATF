import type { WorkSpecification } from '../types.js';
import type {
  IndependentReviewDisposition,
  IndependentReviewLevel,
  ReviewFinding,
  ReviewFindingSeverity,
  ReviewFindingStatus,
} from './types.js';

const VAGUE = /^(looks?\s+(bad|wrong|off)|needs?\s+work|not\s+great|improve\s+this|fix\s+it|bad|wrong)\.?$/i;

export function isVagueCriticism(description: string): boolean {
  const text = description.trim();
  if (text.length < 24) return true;
  return VAGUE.test(text);
}

export function createReviewFinding(input: {
  id: string;
  now: string;
  severity: ReviewFindingSeverity;
  blocking?: boolean;
  location?: string;
  description: string;
  evidence?: ReviewFinding['evidence'];
  reproduction?: string;
  recommendedAction: string;
  reviewLevel: IndependentReviewLevel;
  reviewerEmployeeId?: string;
  stepId?: string;
}): { ok: true; finding: ReviewFinding } | { ok: false; message: string } {
  if (isVagueCriticism(input.description)) {
    return { ok: false, message: 'Vague criticism is not a verified defect. Name the artefact, what is wrong, and the evidence.' };
  }
  const blocking = input.blocking ?? (input.severity === 'high' || input.severity === 'critical');
  const finding: ReviewFinding = {
    id: input.id,
    severity: input.severity,
    blocking,
    ...(input.location ? { location: input.location } : {}),
    description: input.description.trim(),
    evidence: input.evidence ?? [],
    ...(input.reproduction ? { reproduction: input.reproduction } : {}),
    recommendedAction: input.recommendedAction.trim() || 'Investigate and correct the cited defect.',
    status: 'open',
    reviewLevel: input.reviewLevel,
    ...(input.reviewerEmployeeId ? { reviewerEmployeeId: input.reviewerEmployeeId } : {}),
    ...(input.stepId ? { stepId: input.stepId } : {}),
    createdAt: input.now,
    updatedAt: input.now,
  };
  return { ok: true, finding };
}

export function recordReviewFinding(
  spec: WorkSpecification,
  finding: ReviewFinding,
): WorkSpecification {
  const existing = spec.reviewFindings ?? [];
  const nextFindings = [...existing.filter((item) => item.id !== finding.id), finding];
  return withFindings(spec, nextFindings, finding.updatedAt, 'finding_recorded', finding.id);
}

export function resolveReviewFinding(
  spec: WorkSpecification,
  input: { findingId: string; status: ReviewFindingStatus; note?: string; actor: string; now: string },
): { ok: true; spec: WorkSpecification; finding: ReviewFinding } | { ok: false; message: string } {
  const current = (spec.reviewFindings ?? []).find((item) => item.id === input.findingId);
  if (!current) return { ok: false, message: 'Finding not found.' };
  if (input.status === 'false_positive' && !input.note?.trim()) {
    return { ok: false, message: 'Marking a false positive requires a short note explaining why.' };
  }
  const finding: ReviewFinding = {
    ...current,
    status: input.status,
    updatedAt: input.now,
    ...(input.note ? { resolutionNote: input.note } : {}),
  };
  const next = withFindings(
    spec,
    (spec.reviewFindings ?? []).map((item) => (item.id === finding.id ? finding : item)),
    input.now,
    'finding_resolved',
    `${finding.id}:${input.status} by ${input.actor}`,
  );
  return { ok: true, spec: next, finding };
}

export function openBlockingFindings(spec: WorkSpecification): ReviewFinding[] {
  return (spec.reviewFindings ?? []).filter((item) => item.blocking && item.status === 'open');
}

export function computeReviewDisposition(spec: WorkSpecification): IndependentReviewDisposition {
  const plan = spec.independentReview;
  if (!plan) return 'passed';
  const openBlocking = openBlockingFindings(spec).length;
  if (openBlocking) {
    if ((plan.repairAttempts ?? 0) >= plan.maxRepairRounds) return 'escalated';
    return 'failed_blocked';
  }
  const required = new Set(plan.requiredLevels);
  const reviews = spec.steps.filter((step) => step.purpose === 'review' || step.purpose === 'advise');
  if (required.has(4)) {
    const human = reviews.find((step) => step.executor === 'human');
    if (human && human.state !== 'done' && human.state !== 'skipped') return 'pending';
  }
  if (required.has(2) || required.has(3)) {
    const peer = reviews.filter((step) => step.purpose === 'review');
    if (peer.length && peer.every((step) => step.state === 'pending' || step.state === 'running' || step.state === 'awaiting_review')) return 'pending';
    if (peer.some((step) => step.state === 'failed')) return 'failed_blocked';
  }
  const criteriaOk = spec.acceptanceCriteria
    .filter((item) => plan.baselineCriterionIds.includes(item.id) || item.verification.method === 'reviewed' || item.verification.method === 'tests_pass')
    .every((item) => item.status === 'met' || item.status === 'unverified');
  if (!criteriaOk && spec.state === 'delivered') return 'failed_blocked';
  if (['delivered', 'failed', 'blocked', 'canceled'].includes(spec.state) && !openBlocking) return 'passed';
  return plan.disposition === 'waived' ? 'waived' : 'pending';
}

export function syncReviewDisposition(spec: WorkSpecification, now: string): WorkSpecification {
  if (!spec.independentReview) return spec;
  const disposition = computeReviewDisposition(spec);
  const openBlockingCount = openBlockingFindings(spec).length;
  if (spec.independentReview.disposition === disposition && spec.independentReview.openBlockingCount === openBlockingCount) {
    return spec;
  }
  return {
    ...spec,
    independentReview: { ...spec.independentReview, disposition, openBlockingCount },
    updatedAt: now,
    audit: [...spec.audit, { at: now, actor: 'work-engine', event: 'review_disposition', detail: `${disposition}; blocking=${openBlockingCount}` }],
  };
}

/**
 * Parse structured findings from a reviewer report.
 * Accepts lines like: `FINDING [high|blocking] location: … — description — action: …`
 * Ignores vague one-liners.
 */
export function parseFindingsFromReviewOutput(
  output: string,
  input: { idPrefix: string; now: string; reviewLevel: IndependentReviewLevel; reviewerEmployeeId?: string; stepId?: string },
): ReviewFinding[] {
  const lines = output.replace(/\r\n/g, '\n').split('\n').map((line) => line.trim()).filter(Boolean);
  const out: ReviewFinding[] = [];
  let index = 0;
  for (const line of lines) {
    const match = /^FINDING\s*\[([^\]]+)\]\s*(?:([^—\-:]+)[:\-—]\s*)?(.+?)(?:\s+[—\-]\s*action:\s*(.+))?$/i.exec(line);
    if (!match) continue;
    const flags = match[1]!.toLowerCase();
    const severity: ReviewFindingSeverity = flags.includes('critical') ? 'critical'
      : flags.includes('high') ? 'high'
        : flags.includes('medium') ? 'medium'
          : flags.includes('low') ? 'low'
            : 'info';
    const created = createReviewFinding({
      id: `${input.idPrefix}-${++index}`,
      now: input.now,
      severity,
      blocking: /block/.test(flags) || severity === 'high' || severity === 'critical',
      ...(match[2]?.trim() ? { location: match[2].trim() } : {}),
      description: match[3]!.trim(),
      recommendedAction: match[4]?.trim() || 'Correct the cited defect and re-run affected verification.',
      reviewLevel: input.reviewLevel,
      ...(input.reviewerEmployeeId ? { reviewerEmployeeId: input.reviewerEmployeeId } : {}),
      ...(input.stepId ? { stepId: input.stepId } : {}),
      evidence: [{ kind: 'review', ref: input.stepId ?? 'review', note: line.slice(0, 200) }],
    });
    if (created.ok) out.push(created.finding);
  }
  return out;
}

function withFindings(
  spec: WorkSpecification,
  findings: ReviewFinding[],
  now: string,
  event: string,
  detail: string,
): WorkSpecification {
  const openBlockingCount = findings.filter((item) => item.blocking && item.status === 'open').length;
  const independentReview = spec.independentReview
    ? { ...spec.independentReview, openBlockingCount, disposition: openBlockingCount ? 'failed_blocked' as const : spec.independentReview.disposition }
    : undefined;
  return {
    ...spec,
    reviewFindings: findings,
    ...(independentReview ? { independentReview } : {}),
    updatedAt: now,
    audit: [...spec.audit, { at: now, actor: 'work-engine', event, detail }],
  };
}
