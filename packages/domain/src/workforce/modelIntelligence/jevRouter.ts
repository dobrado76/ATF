import type { JevDecideFailure, JevDecideRequest, JevDecideSuccess } from '../jevDecision.js';
import { strengthBandMeets, strengthCeiling, STRENGTH_BAND_LABEL, STRENGTH_BAND_RANK } from './strength.js';
import type {
  ModelRegistryEntry,
  ModelStrengthBand,
  RoutingCandidateEvaluation,
  RoutingPolicyConfig,
  RoutingPreference,
  RoutingTableCandidate,
  RoutingTaskSlot,
  TaskComplexityLevel,
  VerifiedRoutingTable,
} from './types.js';

export type JevDecideFn = (request: JevDecideRequest) => Promise<JevDecideSuccess | JevDecideFailure>;

export type JevRoutingResult = {
  selectionSource: 'jev' | 'deterministic_table';
  selectedModelId: string;
  rationale: string;
  jevConfidence?: number;
  fallbackReason?: string;
};

/**
 * Build a compact, verified, budget-compliant candidate shortlist (top 3–6 candidates)
 * strictly from the Verified Routing Table for a given task slot.
 */
export function buildJevRoutingShortlist(input: {
  routingTable: VerifiedRoutingTable;
  slot: RoutingTaskSlot;
  policy: RoutingPolicyConfig;
  /** Optional set of model IDs already validated for this specific dispatch (e.g. provider/runtime filter). */
  eligibleModelIds?: ReadonlySet<string>;
  maxCandidates?: number;
}): RoutingTableCandidate[] {
  const slotEntry = input.routingTable.slots[input.slot];
  if (!slotEntry) return [];
  const all = [
    ...(slotEntry.primary ? [slotEntry.primary] : []),
    ...slotEntry.fallbacks,
  ];
  const maxCandidates = Math.max(1, Math.min(6, input.maxCandidates ?? 6));

  const filtered = all.filter((cand) => {
    if (input.eligibleModelIds && !input.eligibleModelIds.has(cand.modelId)) return false;
    if (input.policy.maxExecutionCostUsd !== undefined) {
      if (cand.estimatedCostUsd === null || cand.estimatedCostUsd > input.policy.maxExecutionCostUsd) {
        return false;
      }
    }
    return true;
  });

  // Strictly prefer verified candidates when at least one verified candidate exists.
  const verifiedOnly = filtered.filter((c) => c.verified);
  const pool = verifiedOnly.length > 0 ? verifiedOnly : filtered;
  return pool.slice(0, maxCandidates);
}

/**
 * Shortlist for a live dispatch. Starts from models that already cleared the task
 * strength floor, then drops models more than one band above that floor when a
 * sufficient model is already present. JEV chooses inside this band.
 */
export function buildTaskJevShortlist(input: {
  evaluations: readonly RoutingCandidateEvaluation[];
  entries: readonly ModelRegistryEntry[];
  requiredStrength: ModelStrengthBand;
  maxCandidates?: number;
}): RoutingTableCandidate[] {
  const maxCandidates = Math.max(1, Math.min(6, input.maxCandidates ?? 6));
  const byId = new Map(input.entries.map((entry) => [entry.id, entry]));
  const eligible = input.evaluations
    .filter((row) => row.eligible)
    .sort((a, b) => b.compositeRankScore - a.compositeRankScore || a.modelId.localeCompare(b.modelId));
  const ceiling = strengthCeiling(input.requiredStrength);
  const within = eligible.filter((row) => {
    const band = row.strength ?? 'unknown';
    if (band === 'unknown') return STRENGTH_BAND_RANK[input.requiredStrength] <= STRENGTH_BAND_RANK.limited;
    return strengthBandMeets(band, input.requiredStrength) && STRENGTH_BAND_RANK[band] <= STRENGTH_BAND_RANK[ceiling];
  });
  const pool = within.length > 0 ? within : eligible;
  const rows: RoutingTableCandidate[] = [];
  for (const row of pool) {
    const entry = byId.get(row.modelId);
    if (!entry) continue;
    rows.push({
      modelId: entry.id,
      provider: entry.provider,
      providerModelId: entry.providerModelId,
      displayName: entry.displayName,
      availability: entry.availability,
      verificationStatus: entry.capabilityVerification?.chatOk === true || entry.availability === 'verified_callable'
        ? 'verified'
        : 'unverified',
      verified: entry.capabilityVerification?.chatOk === true || entry.availability === 'verified_callable',
      jsonModeSupported: entry.capabilityVerification?.jsonModeOk !== false && entry.metadata.structuredOutput !== false,
      score: row.capabilityScore,
      weakestScore: row.weakestScore,
      strength: row.strength,
      inputPerMillion: row.inputPerMillion,
      outputPerMillion: row.outputPerMillion,
      tokenCostKnown: row.tokenCostKnown,
      regressionRisk: row.regressionRisk,
      rankScore: row.compositeRankScore,
      estimatedCostUsd: row.expectedCostUsd,
      latencyMsP50: entry.latencyMsP50,
      isLocal: entry.isLocal,
      reason: `${STRENGTH_BAND_LABEL[row.strength ?? 'unknown']} on this task`,
    });
    if (rows.length >= maxCandidates) break;
  }
  return rows;
}

/**
 * Use JEV (`jevService.decide`) to choose the optimal model ID from a verified shortlist.
 * Enforces a tight timeout (default 2500ms), rejects hallucinated/unlisted model IDs,
 * and falls back cleanly to the deterministic table primary (`shortlist[0]`).
 */
export async function selectModelWithJev(input: {
  taskTitle: string;
  taskDescription?: string;
  slot: RoutingTaskSlot;
  requiredCapabilities: readonly string[];
  shortlist: readonly RoutingTableCandidate[];
  policyPreference: RoutingPreference;
  complexity?: TaskComplexityLevel;
  complexityLabel?: string;
  requiredStrength?: ModelStrengthBand;
  jevDecide: JevDecideFn;
  timeoutMs?: number;
  traceId?: string;
}): Promise<JevRoutingResult> {
  const primary = input.shortlist[0];
  if (!primary) {
    throw new Error('selectModelWithJev requires a non-empty shortlist.');
  }
  if (input.shortlist.length < 2) {
    return {
      selectionSource: 'deterministic_table',
      selectedModelId: primary.modelId,
      rationale: `Single verified candidate (${primary.displayName}) in ${input.slot} shortlist; deterministic table selected.`,
    };
  }

  const criteria: Record<string, string> = {};
  for (const cand of input.shortlist) {
    const strengthPart = cand.strength ? `strength=${cand.strength}` : 'strength=unrated';
    const weakestPart = cand.weakestScore !== null && cand.weakestScore !== undefined
      ? `weakest=${cand.weakestScore}/100`
      : cand.score !== null ? `score=${cand.score}/100` : 'score=unrated';
    const tokenPart = cand.tokenCostKnown && cand.inputPerMillion !== null && cand.inputPerMillion !== undefined
      && cand.outputPerMillion !== null && cand.outputPerMillion !== undefined
      ? `tokens=$${cand.inputPerMillion}/$${cand.outputPerMillion} per 1M`
      : 'tokens=unknown';
    const costPart = cand.estimatedCostUsd !== null ? `taskCost=$${cand.estimatedCostUsd.toFixed(4)}` : 'taskCost=unknown';
    const riskPart = cand.regressionRisk === 'high' ? 'regressionRisk=high' : 'regressionRisk=low';
    criteria[cand.modelId] = `${cand.displayName} (${cand.provider}, ${strengthPart}, ${weakestPart}, ${tokenPart}, ${costPart}, ${riskPart}, ${cand.verified ? 'verified' : 'unverified'})`;
  }
  const required = input.requiredStrength ? STRENGTH_BAND_LABEL[input.requiredStrength] : 'the task floor';
  const levelNote = input.complexity
    ? `Level ${input.complexity}${input.complexityLabel ? ` (${input.complexityLabel})` : ''}`
    : 'this task';

  const request: JevDecideRequest = {
    state: {
      taskTitle: input.taskTitle.slice(0, 200),
      ...(input.taskDescription ? { taskSummary: input.taskDescription.slice(0, 400) } : {}),
      routingSlot: input.slot,
      policyPreference: input.policyPreference,
      complexity: input.complexity ?? null,
      complexityLabel: input.complexityLabel ?? null,
      requiredStrength: input.requiredStrength ?? null,
      optimisation: 'cost_vs_intelligence',
      requiredCapabilities: [...input.requiredCapabilities],
      shortlist: input.shortlist.map((c) => ({
        modelId: c.modelId,
        displayName: c.displayName,
        provider: c.provider,
        score: c.score,
        weakestScore: c.weakestScore ?? null,
        strength: c.strength ?? null,
        inputPerMillion: c.inputPerMillion ?? null,
        outputPerMillion: c.outputPerMillion ?? null,
        tokenCostKnown: c.tokenCostKnown === true,
        regressionRisk: c.regressionRisk ?? null,
        estimatedCostUsd: c.estimatedCostUsd,
        latencyMsP50: c.latencyMsP50 ?? null,
        verified: c.verified,
        jsonModeSupported: c.jsonModeSupported,
      })),
    },
    questions: {
      selectedModel: {
        type: 'choice',
        instructions: `Choose the model id that optimises cost against intelligence for ${levelNote}. Required strength is ${required}. Use a more expensive model only when every cheaper shortlist model is below that strength. Do not choose a fragile or limited model when a competent or stronger model is listed — weak cheap models are likely to fail or regress working work. Do not choose a frontier model for Trivial or Routine work when a competent or strong model already meets the required strength. Token rates are USD per 1M tokens; unknown token cost is not free.`,
        criteria,
      },
    },
    fit: {
      hasSemanticJudgment: true,
      evidenceReady: true,
      boundedAnswerSpace: true,
      hasFallbackPolicy: true,
      dataExportAuthorized: true,
      valueJustifiesCost: true,
      trivialOrAlreadyResolved: false,
      exactDeterministic: false,
      openEnded: false,
    },
    policyProfile: 'model_routing',
    ...(input.traceId ? { traceId: input.traceId } : {}),
  };

  const timeoutMs = Math.max(200, input.timeoutMs ?? 2500);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let response: JevDecideSuccess | JevDecideFailure;

  try {
    response = await Promise.race([
      input.jevDecide(request),
      new Promise<JevDecideFailure>((resolve) => {
        timer = setTimeout(() => {
          resolve({ ok: false, code: 'timeout', message: `JEV routing decision timed out after ${timeoutMs}ms.` });
        }, timeoutMs);
      }),
    ]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      selectionSource: 'deterministic_table',
      selectedModelId: primary.modelId,
      rationale: `Deterministic table fallback (${primary.displayName}): JEV call threw (${msg}).`,
      fallbackReason: msg,
    };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }

  if (!response.ok) {
    return {
      selectionSource: 'deterministic_table',
      selectedModelId: primary.modelId,
      rationale: `Deterministic table fallback (${primary.displayName}): JEV ${response.code} (${response.message}).`,
      fallbackReason: `${response.code}: ${response.message}`,
    };
  }

  const answer = response.answers.selectedModel;
  if (!answer || answer.type !== 'choice') {
    return {
      selectionSource: 'deterministic_table',
      selectedModelId: primary.modelId,
      rationale: `Deterministic table fallback (${primary.displayName}): JEV response missing choice answer.`,
      fallbackReason: 'missing_choice_answer',
    };
  }

  const matched = input.shortlist.find((c) => c.modelId === answer.choice);
  if (!matched) {
    return {
      selectionSource: 'deterministic_table',
      selectedModelId: primary.modelId,
      rationale: `Deterministic table fallback (${primary.displayName}): JEV returned unlisted model ID "${answer.choice}".`,
      fallbackReason: `unlisted_model:${answer.choice}`,
    };
  }

  if (input.requiredStrength) {
    const safer = input.shortlist.some((c) => c.modelId !== matched.modelId && c.regressionRisk === 'low');
    if (matched.regressionRisk === 'high' && safer) {
      return {
        selectionSource: 'deterministic_table',
        selectedModelId: primary.modelId,
        rationale: `Deterministic table fallback (${primary.displayName}): JEV chose ${matched.displayName}, which is below the strength needed and likely to regress working work.`,
        fallbackReason: 'regression_risk',
      };
    }
    const routine = (input.complexity ?? 3) <= 2;
    const adequate = input.shortlist.some((c) => c.strength === 'competent' || c.strength === 'strong');
    if (routine && matched.strength === 'frontier' && adequate && input.policyPreference !== 'quality') {
      const alternate = input.shortlist.find((c) => c.strength === 'competent' || c.strength === 'strong') ?? primary;
      return {
        selectionSource: 'deterministic_table',
        selectedModelId: alternate.modelId,
        rationale: `Deterministic table fallback (${alternate.displayName}): JEV chose frontier model ${matched.displayName} for ${input.complexityLabel ?? 'routine'} work that a cheaper adequate model can do.`,
        fallbackReason: 'frontier_not_required',
      };
    }
  }

  return {
    selectionSource: 'jev',
    selectedModelId: matched.modelId,
    jevConfidence: answer.confidence,
    rationale: `JEV selected ${matched.displayName} (${matched.provider}, confidence ${answer.confidence.toFixed(2)}): ${response.summary}`,
  };
}
