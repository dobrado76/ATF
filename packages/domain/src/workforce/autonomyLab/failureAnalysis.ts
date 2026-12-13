import type { FailureAnalysis, FailureCause } from './types.js';

/**
 * Evidence-backed failure analysis. Do not automatically explain every failure
 * by demanding a more powerful model.
 */
export function analyseFailure(input: {
  cause: FailureCause;
  evidence: string[];
  improvementProposal?: string;
}): FailureAnalysis {
  return {
    cause: input.cause,
    evidence: input.evidence,
    modelBlamedWithoutEvidence: false,
    ...(input.improvementProposal ? { improvementProposal: input.improvementProposal } : {}),
  };
}

export function rejectModelOnlyExcuse(evidence: string[]): { ok: false; message: string } | null {
  const onlyModel = evidence.length > 0 && evidence.every((e) => /need.*(bigger|stronger|better).*model|gpt-5|opus/i.test(e));
  if (onlyModel) {
    return {
      ok: false,
      message: 'Do not explain failure solely by demanding a more powerful model without operational evidence.',
    };
  }
  return null;
}
