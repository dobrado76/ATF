import { effectivePricing } from './discovery.js';
import {
  assessModelCapability,
  costIntelligenceRank,
  formatTokenRate,
  requiredStrengthForComplexity,
  STRENGTH_BAND_LABEL,
  STRENGTH_BAND_MIN_SCORE,
  strengthBandFromScore,
  strengthBandMeets,
} from './strength.js';
import type {
  EmployeeModelConstraints,
  EscalationDecision,
  ExecutionTier,
  ModelRegistryEntry,
  PolicyScopeLevel,
  RoutingCandidateEvaluation,
  RoutingDecisionRecord,
  RoutingPolicyConfig,
  TaskAssessment,
} from './types.js';

export {
  assessModelCapability,
  domainCapabilityEstimate,
  formatTokenRate,
  knownTokenCost,
  requiredStrengthForComplexity,
  requiredStrengthForSlot,
  STRENGTH_BAND_LABEL,
  strengthBandFromScore,
} from './strength.js';

export const DEFAULT_ROUTING_POLICY: RoutingPolicyConfig = {
  preference: 'balanced',
  maxRetries: 2,
  maxEscalationDepth: 2,
  allowPaidEscalation: true,
  explorationBudgetUsd: 0.25,
  /** JEV chooses inside the strength-eligible shortlist when the service is configured. */
  useJevRouting: true,
};

export function resolveHierarchicalPolicy(input: {
  organization?: Partial<RoutingPolicyConfig>;
  position?: Partial<RoutingPolicyConfig>;
  employee?: EmployeeModelConstraints;
  project?: Partial<RoutingPolicyConfig>;
  task?: Partial<RoutingPolicyConfig>;
  execution?: Partial<RoutingPolicyConfig>;
}): { policy: RoutingPolicyConfig; resolvedFrom: PolicyScopeLevel[] } {
  const layers: Array<[PolicyScopeLevel, Partial<RoutingPolicyConfig> | undefined]> = [
    ['organization', input.organization],
    ['position', input.position],
    ['employee', input.employee?.routingPolicy],
    ['project', input.project],
    ['task', input.task],
    ['execution', input.execution],
  ];
  const resolvedFrom: PolicyScopeLevel[] = [];
  let merged: RoutingPolicyConfig = { ...DEFAULT_ROUTING_POLICY };
  for (const [scope, layer] of layers) {
    if (!layer || Object.keys(layer).length === 0) continue;
    resolvedFrom.push(scope);
    merged = {
      ...merged,
      ...layer,
      ...(layer.excludedModelIds || merged.excludedModelIds
        ? { excludedModelIds: [...new Set([...(merged.excludedModelIds ?? []), ...(layer.excludedModelIds ?? [])])] }
        : {}),
      ...(layer.excludedProviders || merged.excludedProviders
        ? { excludedProviders: [...new Set([...(merged.excludedProviders ?? []), ...(layer.excludedProviders ?? [])])] }
        : {}),
    };
  }
  if (input.employee?.maxExecutionCostUsd !== undefined) {
    merged.maxExecutionCostUsd = merged.maxExecutionCostUsd !== undefined
      ? Math.min(merged.maxExecutionCostUsd, input.employee.maxExecutionCostUsd)
      : input.employee.maxExecutionCostUsd;
  }
  if (input.employee?.privacyLocalOnly) merged.localOnly = true;
  if (input.employee?.minRequiredCapability !== undefined) {
    merged.minCapabilityScore = Math.max(merged.minCapabilityScore ?? 0, input.employee.minRequiredCapability);
  }
  if (input.employee?.excludedProviders?.length) {
    merged.excludedProviders = [...new Set([...(merged.excludedProviders ?? []), ...input.employee.excludedProviders])];
  }
  if (input.employee?.excludedModels?.length) {
    merged.excludedModelIds = [...new Set([...(merged.excludedModelIds ?? []), ...input.employee.excludedModels])];
  }
  if (input.employee?.allowedModelPool?.length && !merged.allowedModelIds?.length) {
    merged.allowedModelIds = [...input.employee.allowedModelPool];
  }
  return { policy: merged, resolvedFrom };
}

export function estimateExecutionCostUsd(
  entry: ModelRegistryEntry,
  inputTokens: number,
  outputTokens: number,
): number | null {
  const pricing = effectivePricing(entry);
  if (pricing.billingUnit === 'local_compute') return 0;
  // Subscription seats (GitHub Copilot CLI) are covered outside per-token accounting — check before unknown.
  if (pricing.billingUnit === 'subscription') return 0;
  if (pricing.confidence === 'unknown' || pricing.billingUnit === 'unknown') return null;
  if (pricing.billingUnit === 'per_request') return pricing.requestFee ?? null;
  if (pricing.inputPerMillion === undefined || pricing.outputPerMillion === undefined) return null;
  const cost = (inputTokens / 1_000_000) * pricing.inputPerMillion
    + (outputTokens / 1_000_000) * pricing.outputPerMillion
    + (pricing.requestFee ?? 0);
  return Number(cost.toFixed(6));
}

const UNSTABLE_OR_SNAPSHOT_RE =
  /(?:-(?:preview|exp|experimental|beta|alpha)(?:[.-]|$)|-\d{4}-\d{2}-\d{2}$|-\d{8}$|-\d{2}-\d{2}$)/i;

const STABLE_PRODUCTION_CHAT_RE =
  /^(?:gpt-5(?:\.\d+)?(?:-mini|-nano)?|gpt-4\.1(?:-mini|-nano)?|gpt-4o(?:-mini)?|gemini-2\.5-(?:pro|flash(?:-lite)?)|claude-(?:sonnet|opus)-4(?:[.-]\d+)?)$/;

function productionStabilityTieBreaker(providerModelId: string): number {
  const raw = providerModelId.trim().toLowerCase().replace(/^models\//, '');
  const bare = (raw.split('/').pop() ?? raw).split(':')[0] ?? '';
  if (!bare) return 0;
  if (STABLE_PRODUCTION_CHAT_RE.test(bare)) return 2.5;
  if (UNSTABLE_OR_SNAPSHOT_RE.test(bare)) return -2.0;
  return 0;
}

function meetsStrengthFloor(
  weakestScore: number | null,
  assessment: TaskAssessment,
  policy: RoutingPolicyConfig,
): { ok: true } | { ok: false; reason: string } {
  let required = requiredStrengthForComplexity(assessment.complexity, policy.preference);
  if (assessment.requiresImageGeneration && assessment.complexity <= 2 && STRENGTH_BAND_MIN_SCORE[required] > STRENGTH_BAND_MIN_SCORE.limited) {
    required = 'limited';
  }
  const numericFloor = Math.max(policy.minCapabilityScore ?? 0, STRENGTH_BAND_MIN_SCORE[required]);
  if (weakestScore === null) {
    const allowUnrated = policy.preference === 'economy' && assessment.complexity <= 2;
    if (allowUnrated) return { ok: true };
    return {
      ok: false,
      reason: `No strength evidence for Level ${assessment.complexity} (${assessment.complexityLabel}); unrated models stay off routine and harder work`,
    };
  }
  const band = strengthBandFromScore(weakestScore);
  if (!strengthBandMeets(band, required) || weakestScore < numericFloor) {
    return {
      ok: false,
      reason: `Strength ${STRENGTH_BAND_LABEL[band]} (weakest ${weakestScore}/100) is below ${STRENGTH_BAND_LABEL[required]} required for Level ${assessment.complexity} (${assessment.complexityLabel}). Weak cheap models are excluded so they do not fail the task or regress working work.`,
    };
  }
  return { ok: true };
}

/**
 * Pick the model that clears the task's strength floor at the lowest sensible cost.
 * Frontier models are reserved for work that actually needs them.
 */
export function selectAdaptiveModel(input: {
  decisionId: string;
  taskId?: string;
  employeeId?: string;
  taskTitle?: string;
  assessment: TaskAssessment;
  candidates: readonly ModelRegistryEntry[];
  policy: RoutingPolicyConfig;
  resolvedFrom: PolicyScopeLevel[];
  preferredModelEntryId?: string;
  now?: string;
  /** True only when a human/budget explicitly approved Level 5 / critical inference. */
  criticalApproved?: boolean;
}): { ok: true; decision: RoutingDecisionRecord; selectedModel?: ModelRegistryEntry }
  | { ok: false; message: string; decision: RoutingDecisionRecord } {
  const now = input.now ?? new Date().toISOString();
  const { assessment, policy } = input;

  // 1. Short-circuit to deterministic tool when no AI inference is required.
  if (assessment.deterministicToolCandidate.eligible && policy.preference !== 'custom') {
    const decision: RoutingDecisionRecord = {
      id: input.decisionId,
      taskId: input.taskId,
      employeeId: input.employeeId,
      taskTitle: input.taskTitle,
      tier: 'deterministic_tool',
      deterministicTool: assessment.deterministicToolCandidate.toolName,
      expectedSuccessProb: 1,
      expectedCostUsd: 0,
      effectiveCostOfQualityUsd: 0,
      estimatedTokens: 0,
      estimatedLatencyMs: 25,
      candidatesEvaluated: [],
      policyResolvedFrom: input.resolvedFrom,
      preferenceUsed: policy.preference,
      explanation: assessment.deterministicToolCandidate.reason ?? 'Deterministic tool selected ($0 AI inference).',
      decidedAt: now,
    };
    return { ok: true, decision };
  }

  // 2. Level 5 / Critical safety gate.
  if (assessment.requiresApprovalGate && assessment.complexity === 5 && !input.criticalApproved) {
    const empty: RoutingDecisionRecord = {
      id: input.decisionId,
      taskId: input.taskId,
      employeeId: input.employeeId,
      taskTitle: input.taskTitle,
      tier: 'advanced',
      expectedSuccessProb: 0,
      expectedCostUsd: null,
      effectiveCostOfQualityUsd: null,
      estimatedTokens: assessment.estimatedContextTokens + assessment.estimatedOutputTokens,
      candidatesEvaluated: [],
      policyResolvedFrom: input.resolvedFrom,
      preferenceUsed: policy.preference,
      explanation: 'Level 5 (Critical) execution requires explicit budget/human approval before selecting a model.',
      decidedAt: now,
    };
    return { ok: false, message: empty.explanation, decision: empty };
  }

  const totalTokens = assessment.estimatedContextTokens + assessment.estimatedOutputTokens;
  const requiredStrength = requiredStrengthForComplexity(assessment.complexity, policy.preference);
  const minScore = Math.max(policy.minCapabilityScore ?? 0, STRENGTH_BAND_MIN_SCORE[requiredStrength]);
  const evaluations: RoutingCandidateEvaluation[] = [];
  const eligiblePairs: Array<{ entry: ModelRegistryEntry; evalRow: RoutingCandidateEvaluation }> = [];

  for (const entry of input.candidates) {
    let reject: string | undefined;
    if (entry.availability === 'disabled_by_policy' || entry.availability === 'retired' || entry.availability === 'temporarily_unavailable') {
      reject = `Availability is ${entry.availability}`;
    } else if (policy.localOnly && !entry.isLocal) {
      reject = 'Privacy/local-only constraint excludes cloud models';
    } else if (policy.excludedProviders?.includes(entry.provider)) {
      reject = `Provider ${entry.provider} is excluded`;
    } else if (policy.excludedModelIds?.includes(entry.id) || policy.excludedModelIds?.includes(entry.providerModelId)) {
      reject = 'Model is excluded by policy';
    } else if (policy.allowedModelIds?.length && !policy.allowedModelIds.includes(entry.id) && !policy.allowedModelIds.includes(entry.providerModelId)) {
      reject = 'Not in employee allowed model pool';
    } else if (assessment.requiresToolCalling && (entry.metadata.toolCalling === false || entry.capabilityVerification?.toolCallOk === false)) {
      reject = 'Model does not support required tool calling';
    } else if (assessment.requiresStructuredOutput && (entry.metadata.structuredOutput === false || entry.capabilityVerification?.jsonModeOk === false)) {
      reject = 'Model does not support required structured output';
    } else if (
      entry.capabilityVerification?.chatOk === false
      && !assessment.requiresImageGeneration
      && !assessment.requiredRuntimeCapabilities.includes('image_generation')
    ) {
      reject = 'Model failed capability probe for chat';
    } else if (
      (assessment.requiresImageGeneration || assessment.requiredRuntimeCapabilities.includes('image_generation'))
      && entry.capabilityVerification?.imageGenOk === false
    ) {
      reject = 'Model failed capability probe for image generation';
    } else if (!assessment.requiredRuntimeCapabilities.every((cap) => entry.runtimeCompatibility.includes(cap))) {
      reject = `Runtime lacks required capability (${assessment.requiredRuntimeCapabilities.join(', ')})`;
    } else if (entry.metadata.contextWindow !== undefined && entry.metadata.contextWindow < totalTokens) {
      reject = `Context window (${entry.metadata.contextWindow}) smaller than task (${totalTokens} tokens)`;
    } else if (entry.isLocal && entry.localState?.contentionBusy) {
      reject = 'Local runtime is currently busy with another active workload';
    }

    const cap = assessModelCapability(entry, assessment.prioritisedDomains);
    const estCost = estimateExecutionCostUsd(entry, assessment.estimatedContextTokens, assessment.estimatedOutputTokens);

    if (!reject && policy.maxExecutionCostUsd !== undefined) {
      if (estCost === null) {
        reject = 'Pricing unknown under strict maxExecutionCostUsd limit (unknown is never treated as $0)';
      } else if (estCost > policy.maxExecutionCostUsd) {
        reject = `Estimated cost $${estCost.toFixed(4)} exceeds limit $${policy.maxExecutionCostUsd.toFixed(4)}`;
      }
    }

    if (!reject) {
      const floor = meetsStrengthFloor(cap.weakestScore, assessment, policy);
      if (!floor.ok) reject = floor.reason;
    }

    const effectiveScore = cap.weakestScore ?? 58;
    const gap = (effectiveScore - minScore) / 25;
    const expectedSuccessProb = Number(Math.max(0.25, Math.min(0.98, 0.72 + gap * 0.2)).toFixed(3));
    const expectedAttempts = 1 / expectedSuccessProb + (entry.averageRetries ?? 0);
    const expectedCostPerSuccess = estCost === null ? null : Number((estCost * expectedAttempts).toFixed(6));
    const latencyPenalty = ((entry.latencyMsP50 ?? (entry.isLocal ? 1400 : 1800)) / 1000) * 0.0005;
    const effectiveCostOfQuality = expectedCostPerSuccess === null
      ? null
      : Number((expectedCostPerSuccess + latencyPenalty).toFixed(6));

    let rank = costIntelligenceRank({
      weakestScore: cap.weakestScore,
      strength: cap.strength,
      estimatedCostUsd: estCost,
      complexity: assessment.complexity,
      preference: policy.preference,
      uncertainty: cap.uncertainty,
      latencyMsP50: entry.latencyMsP50,
      isLocal: entry.isLocal,
    });
    if (policy.preferredProviders?.includes(entry.provider)) rank += 4;
    if (input.preferredModelEntryId === entry.id) rank += 3;
    if (entry.availability === 'verified_callable' || entry.capabilityVerification?.chatOk === true) rank += 12;
    if (entry.availability === 'deprecated') rank -= 15;
    rank += productionStabilityTieBreaker(entry.providerModelId);

    const evalRow: RoutingCandidateEvaluation = {
      modelId: entry.id,
      provider: entry.provider,
      providerModelId: entry.providerModelId,
      eligible: !reject,
      ...(reject ? { rejectionReason: reject } : {}),
      capabilityScore: cap.score,
      weakestScore: cap.weakestScore,
      strength: cap.strength,
      inputPerMillion: cap.tokenCost.inputPerMillion,
      outputPerMillion: cap.tokenCost.outputPerMillion,
      tokenCostKnown: cap.tokenCost.known,
      regressionRisk: cap.regressionRisk,
      expectedSuccessProb,
      expectedTokens: totalTokens,
      expectedCostUsd: estCost,
      expectedCostPerSuccess,
      effectiveCostOfQuality,
      compositeRankScore: Number(rank.toFixed(4)),
    };
    evaluations.push(evalRow);
    if (!reject) eligiblePairs.push({ entry, evalRow });
  }

  eligiblePairs.sort((a, b) => b.evalRow.compositeRankScore - a.evalRow.compositeRankScore || a.entry.id.localeCompare(b.entry.id));
  const winner = eligiblePairs[0];

  if (!winner) {
    const empty: RoutingDecisionRecord = {
      id: input.decisionId,
      taskId: input.taskId,
      employeeId: input.employeeId,
      taskTitle: input.taskTitle,
      tier: assessment.recommendedTier,
      expectedSuccessProb: 0,
      expectedCostUsd: null,
      effectiveCostOfQualityUsd: null,
      estimatedTokens: totalTokens,
      candidatesEvaluated: evaluations,
      policyResolvedFrom: input.resolvedFrom,
      preferenceUsed: policy.preference,
      explanation: 'No discovered model satisfies the hard capability, runtime, context, privacy, and budget constraints.',
      decidedAt: now,
    };
    return { ok: false, message: empty.explanation, decision: empty };
  }

  const tier: ExecutionTier = winner.entry.isLocal
    ? 'efficient_local'
    : assessment.complexity >= 4
      ? 'advanced'
      : 'balanced';

  const winnerCap = assessModelCapability(winner.entry, assessment.prioritisedDomains);
  const priceNote = winner.evalRow.expectedCostPerSuccess === null
    ? 'execution cost unknown'
    : `est. $${winner.evalRow.expectedCostPerSuccess.toFixed(4)}/success`;
  const scoreNote = winner.evalRow.weakestScore === null
    ? 'unrated'
    : `weakest ${winner.evalRow.weakestScore}/100`;
  const strengthNote = STRENGTH_BAND_LABEL[winnerCap.strength];

  const decision: RoutingDecisionRecord = {
    id: input.decisionId,
    taskId: input.taskId,
    employeeId: input.employeeId,
    taskTitle: input.taskTitle,
    tier,
    selectedModelId: winner.entry.id,
    providerId: winner.entry.provider,
    providerModelId: winner.entry.providerModelId,
    endpoint: winner.entry.endpoint,
    expectedSuccessProb: winner.evalRow.expectedSuccessProb,
    expectedCostUsd: winner.evalRow.expectedCostUsd,
    effectiveCostOfQualityUsd: winner.evalRow.effectiveCostOfQuality,
    estimatedTokens: totalTokens,
    estimatedLatencyMs: winner.entry.latencyMsP50,
    candidatesEvaluated: evaluations,
    policyResolvedFrom: input.resolvedFrom,
    preferenceUsed: policy.preference,
    selectionSource: 'deterministic_table',
    explanation: `Selected ${winner.entry.displayName} (${winner.entry.provider}, ${strengthNote}, ${tier}) for Level ${assessment.complexity} (${assessment.complexityLabel}) via ${policy.preference}: ${scoreNote}, ${formatTokenRate(winnerCap.tokenCost)}, ${priceNote}.`,
    decidedAt: now,
  };

  return { ok: true, decision, selectedModel: winner.entry };
}

/**
 * Progressive, cost-bounded escalation.
 * Never escalates when failure is caused by permissions, missing files, or broken tools.
 */
export function planEscalation(input: {
  failureCategory: 'model_capability' | 'validation_failed' | 'permissions' | 'missing_file' | 'broken_tool' | 'network';
  currentModel: ModelRegistryEntry;
  candidates: readonly ModelRegistryEntry[];
  assessment: TaskAssessment;
  policy: RoutingPolicyConfig;
  retriesSoFar: number;
  escalationDepthSoFar: number;
  spentUsdSoFar: number;
  elapsedMsSoFar: number;
}): EscalationDecision {
  if (input.failureCategory === 'permissions' || input.failureCategory === 'missing_file' || input.failureCategory === 'broken_tool') {
    return {
      escalate: false,
      retrySameModel: false,
      stopReason: `Failure caused by ${input.failureCategory}; switching to a smarter model will not fix it.`,
    };
  }
  if (input.policy.maxDurationMs !== undefined && input.elapsedMsSoFar >= input.policy.maxDurationMs) {
    return { escalate: false, retrySameModel: false, stopReason: 'Execution duration limit reached.' };
  }
  if (input.retriesSoFar < input.policy.maxRetries && input.failureCategory === 'validation_failed') {
    return { escalate: false, retrySameModel: true, stopReason: 'Bounded retry with repair feedback justified before escalating.' };
  }
  if (input.escalationDepthSoFar >= input.policy.maxEscalationDepth) {
    return { escalate: false, retrySameModel: false, stopReason: `Max escalation depth (${input.policy.maxEscalationDepth}) reached.` };
  }

  const required = requiredStrengthForComplexity(input.assessment.complexity, input.policy.preference);
  const currentCap = assessModelCapability(input.currentModel, input.assessment.prioritisedDomains);
  const currentScore = currentCap.weakestScore ?? 60;
  const stronger = input.candidates
    .filter((entry) =>
      entry.id !== input.currentModel.id
      && entry.availability !== 'disabled_by_policy'
      && entry.availability !== 'retired'
      && entry.availability !== 'temporarily_unavailable'
      && (!input.policy.localOnly || entry.isLocal)
      && (input.policy.allowPaidEscalation !== false || entry.isLocal))
    .map((entry) => {
      const cap = assessModelCapability(entry, input.assessment.prioritisedDomains);
      return {
        entry,
        score: cap.weakestScore ?? 60,
        strength: cap.strength,
        cost: estimateExecutionCostUsd(entry, input.assessment.estimatedContextTokens, input.assessment.estimatedOutputTokens),
      };
    })
    .filter((item) => item.score > currentScore && strengthBandMeets(item.strength, required))
    .sort((a, b) => (a.cost ?? 999) - (b.cost ?? 999) || b.score - a.score);

  const next = stronger[0];
  if (!next) {
    return { escalate: false, retrySameModel: false, stopReason: 'No higher-capability eligible fallback model available.' };
  }
  if (input.policy.maxExecutionCostUsd !== undefined) {
    if (next.cost === null) {
      return { escalate: false, retrySameModel: false, requireApproval: true, stopReason: 'Escalation candidate price is unknown under budget cap.' };
    }
    if (input.spentUsdSoFar + next.cost > input.policy.maxExecutionCostUsd) {
      return {
        escalate: false,
        retrySameModel: false,
        requireApproval: true,
        stopReason: `Escalation would exceed budget ($${(input.spentUsdSoFar + next.cost).toFixed(4)} > $${input.policy.maxExecutionCostUsd.toFixed(4)}).`,
      };
    }
  }
  return {
    escalate: true,
    nextModel: next.entry,
    estimatedRemainingCostUsd: next.cost,
    reason: `Escalating from ${input.currentModel.displayName} (${currentScore}) to ${next.entry.displayName} (${next.score}).`,
  };
}
