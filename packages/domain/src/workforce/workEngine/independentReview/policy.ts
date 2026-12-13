import { INDEPENDENT_REVIEW_LEVEL_LABELS, type IndependentReviewLevel, type ReviewPolicyInput } from './types.js';

export type SelectedReviewPolicy = {
  requiredLevels: IndependentReviewLevel[];
  rationale: string[];
  humanRequired: boolean;
  maxRepairRounds: number;
  costBudgetUsd: number;
};

/**
 * Prefer the least expensive verification sufficient for the risk.
 * Levels may be combined. Level 0 is always included when deterministic checks exist.
 */
export function selectIndependentReviewPolicy(input: ReviewPolicyInput): SelectedReviewPolicy {
  const levels = new Set<IndependentReviewLevel>();
  const rationale: string[] = [];

  if (input.deterministicCoverage || input.workKind === 'software' || input.workKind === 'operations') {
    levels.add(0);
    rationale.push('Deterministic checks (schemas, tests, state re-reads) are available and preferred.');
  }

  const highRisk = input.risks.some((item) => item.level === 'high');
  const mediumRisk = input.risks.some((item) => item.level === 'medium');
  const restricted = input.risks.some((item) => item.action && ['deploy', 'destructive_change', 'financial_commitment', 'privilege_change', 'external_send'].includes(item.action));
  const complex = input.mode === 'full' || input.complexitySignals >= 2;
  const priorFail = (input.previousFailures ?? 0) > 0;

  if (input.policy === 'plan_only') {
    levels.add(0);
    if (complex && input.hasAdvisor) {
      levels.add(3);
      rationale.push('Plan-only high-impact proposals get an Advisor challenge of reasoning, not implementation validation.');
    } else if (complex) {
      levels.add(1);
      rationale.push('Plan-only work uses self-check against acceptance criteria; no implementation review is needed.');
    }
  } else if (input.mode === 'lightweight' && !highRisk && !priorFail) {
    levels.add(0);
    levels.add(1);
    rationale.push('Low-risk lightweight work: deterministic checks plus the executor’s self-review against criteria.');
  } else {
    levels.add(0);
    levels.add(1);
    if (complex || mediumRisk || input.workKind === 'software' || input.workKind === 'writing' || input.workKind === 'research') {
      if (input.hasIndependentReviewer) {
        levels.add(2);
        rationale.push('A different employee reviews the deliverable independently of the implementer.');
      } else {
        rationale.push('No independent reviewer is staffed; independent review is skipped rather than inventing one.');
      }
    }
    if (highRisk || priorFail || (input.workKind === 'software' && complex) || restricted) {
      if (input.hasAdvisor || input.hasIndependentReviewer) {
        levels.add(3);
        rationale.push('Adversarial review looks for incorrect assumptions, missing requirements, fragile reasoning and failure cases.');
      } else {
        rationale.push('Adversarial review is warranted but no Advisor/reviewer is available; escalation to human may apply.');
      }
    }
  }

  let humanRequired = Boolean(input.userRequiresHuman) || restricted || (highRisk && input.policy === 'supervised' && !levels.has(3) && !levels.has(2));
  if (humanRequired) {
    levels.add(4);
    rationale.push('Consequential, restricted or irreversible work reserves human judgment before acceptance.');
  }
  if (!input.hasHuman && humanRequired) {
    rationale.push('Human review is required by policy; completion stays blocked until a human principal decides.');
  }

  // Cost: drop adversarial if ceiling is tiny and risk is only medium — keep independent.
  const ranked = [...levels].sort((a, b) => a - b) as IndependentReviewLevel[];
  let costBudgetUsd = Math.min(input.costCeilingUsd, 0.15 * ranked.filter((level) => level >= 2).length + 0.05 * ranked.filter((level) => level === 1).length);
  if (input.costCeilingUsd < 0.35 && ranked.includes(3) && !highRisk && !restricted) {
    const trimmed = ranked.filter((level) => level !== 3) as IndependentReviewLevel[];
    if (trimmed.length) {
      rationale.push('Cost ceiling is tight; adversarial review deferred while independent/deterministic coverage remains.');
      return {
        requiredLevels: trimmed,
        rationale,
        humanRequired: trimmed.includes(4),
        maxRepairRounds: priorFail || highRisk ? 2 : 1,
        costBudgetUsd: Math.min(input.costCeilingUsd, 0.25),
      };
    }
  }

  if (!ranked.length) {
    ranked.push(0);
    rationale.push('Fallback: at least deterministic verification.');
  }

  const maxRepairRounds = highRisk || priorFail || ranked.includes(3) ? 2 : ranked.includes(2) ? 1 : 1;
  costBudgetUsd = Math.max(costBudgetUsd, ranked.includes(3) ? 0.2 : ranked.includes(2) ? 0.1 : 0.05);

  return {
    requiredLevels: ranked,
    rationale: rationale.length ? rationale : ranked.map((level) => INDEPENDENT_REVIEW_LEVEL_LABELS[level]),
    humanRequired: ranked.includes(4),
    maxRepairRounds,
    costBudgetUsd: Math.min(input.costCeilingUsd, costBudgetUsd),
  };
}

export function complexitySignalCount(request: string): number {
  let count = 0;
  if (/\b(architect(?:ure)?|design|trade-?off|option)\b/i.test(request)) count += 1;
  if (/\b(implement|refactor|migrate|multi-?step)\b/i.test(request)) count += 1;
  if (/\b(security|auth|permission|deploy|production)\b/i.test(request)) count += 1;
  if (/\b(assum(?:e|ption)|uncertain|hypothesis)\b/i.test(request)) count += 1;
  if ((request.match(/\b(and|then|after|before)\b/gi) ?? []).length >= 3) count += 1;
  return count;
}
