import { domainCapabilityEstimate, selectAdaptiveModel } from './routing.js';
import type {
  EmployeeModelConstraints,
  ModelRegistryEntry,
  ModelSelectionMode,
  PolicyScopeLevel,
  RoutingDecisionRecord,
  RoutingPolicyConfig,
  TaskAssessment,
  TaskComplexityLevel,
} from './types.js';

/** Which runtime will execute the dispatch — constrains eligible catalog models. */
export type DispatchRuntime = 'copilot' | 'openai_compatible' | 'image_generation' | 'auto';

export type ResolveForDispatchInput = {
  mode: ModelSelectionMode;
  /** Employee preferred / pinned provider model id (GitHub Copilot CLI id or API model id). */
  preferredModelId?: string;
  /** Catalog entry id when already resolved. */
  preferredModelEntryId?: string;
  fallbackModelEntryId?: string;
  requireImageCapable?: boolean;
  /**
   * When `copilot`, only coding-agent / Copilot catalog entries are eligible
   * (engineering, QA and executive CLI paths). Never pass another provider's id to `--model`.
   */
  dispatchRuntime?: DispatchRuntime;
  /** Prefer this provider when filtering (e.g. employee.preferredProviderId). */
  preferredProviderId?: string;
  decisionId: string;
  taskId?: string;
  employeeId?: string;
  taskTitle?: string;
  assessment: TaskAssessment;
  candidates: readonly ModelRegistryEntry[];
  policy: RoutingPolicyConfig;
  resolvedFrom: PolicyScopeLevel[];
  criticalApproved?: boolean;
  now?: string;
};

export type ResolveForDispatchResult = {
  mode: ModelSelectionMode;
  /** False when dispatch must not call a provider. */
  ok: boolean;
  blocked: boolean;
  message?: string;
  modelId?: string;
  providerId?: string;
  providerModelId?: string;
  endpoint?: string;
  decisionId: string;
  selectedModel?: ModelRegistryEntry;
  decision: RoutingDecisionRecord;
};

function normalizeBareModelId(providerModelId?: string): string {
  const raw = (providerModelId ?? '').trim().toLowerCase();
  const withoutModels = raw.startsWith('models/') ? raw.slice('models/'.length) : raw;
  const slashIdx = withoutModels.lastIndexOf('/');
  const bare = slashIdx >= 0 ? withoutModels.slice(slashIdx + 1) : withoutModels;
  return bare.split(':')[0] ?? '';
}

const NON_TOOL_LOOP_RUNTIMES = new Set<string>([
  'realtime_audio',
  'audio_transcription',
  'tts',
  'music_generation',
  'sound_effects',
  'voice_transformation',
  'audio_isolation',
  'voice_cloning',
  'dubbing',
  'notebooklm_studio',
  'embedding',
  'video_generation',
  'moderation',
]);

const IMAGE_ONLY_ID_RE = /^(?:gpt-image|dall-e|imagen|(?:gemini-)?nano-banana|flux|stable-diffusion|sdxl|midjourney)(?:[.-]|$)/i;
const GEMINI_IMAGE_GEN_ID_RE = /^gemini[^/]*-image/i;
const IMAGE_GEN_SUFFIX_RE = /-image-(?:generation|preview)(?:[.-]|$)/i;
const NON_TOOL_LOOP_ID_RE =
  /^(?:gemma|veo|lyria|genie|notebooklm|eleven_|scribe_|text-embedding|gemini-embedding|embedding|aqa|whisper|sora|tts|gpt-audio|gpt-realtime|gemini-live|omni-moderation|text-moderation|moderation|(?:text-|code-)?(?:babbage|davinci|curie|ada))(?:[.-]|$)|(?:-(?:tts|live|realtime|audio|transcribe|search-preview|embeddings?)(?:[.-]|$)|-native-audio)/i;
const VISION_CHAT_ID_RE =
  /^(?:gpt-4o|gpt-4\.1|gpt-5|gpt-6|claude-(?:3[.-][57]|4|5|opus-4|sonnet-4|haiku-4|opus-5|sonnet-5|fable)|gemini-(?:2(?:\.\d+)?|3(?:\.\d+)?|4(?:\.\d+)?)|(?:cursor-)?grok-4)(?:[.-]|$)/i;

/**
 * True for models that can generate images (`imageOut` / `gpt-image-*`, `dall-e-*`,
 * `imagen-*`, `gemini-*-image*`, `*-image-generation`, `*-image-preview`, `flux-*`).
 * Excludes `notebooklm_studio` entries which belong exclusively to the `notebooklm_media` slot.
 */
export function isImageGenerationModel(entry: ModelRegistryEntry): boolean {
  if (entry.runtimeCompatibility.includes('notebooklm_studio')) return false;
  if (entry.metadata?.modalities?.imageOut === true) return true;
  if (entry.runtimeCompatibility.includes('image_generation')) return true;
  const bare = normalizeBareModelId(entry.providerModelId);
  if (!bare) return false;
  return IMAGE_ONLY_ID_RE.test(bare) || GEMINI_IMAGE_GEN_ID_RE.test(bare) || IMAGE_GEN_SUFFIX_RE.test(bare);
}

/**
 * True for image-generation-only endpoints (`gpt-image-*`, `dall-e-*`, `imagen-*`, `flux-*`)
 * that CANNOT serve `/chat/completions` tool loops.
 */
export function isImageOnlyModel(entry: ModelRegistryEntry): boolean {
  const m = entry.metadata?.modalities;
  if (m?.imageOut === true && m?.textOut === false) return true;
  const bare = normalizeBareModelId(entry.providerModelId);
  if (!bare) return false;
  return IMAGE_ONLY_ID_RE.test(bare);
}

/**
 * True for models that must NEVER be selected for `openai_compatible` / `tool_loop`
 * chat routing:
 * - Image-only & Gemini image-generation models (`gpt-image-*`, `dall-e-*`, `imagen-*`,
 *   `gemini-*-image*`, `*-image-generation`, `*-image-preview`)
 * - `gemma-*` models (Google Gemini API rejects `response_format: json_object` and tool-calling)
 * - Non-chat / audio / realtime / TTS / embedding / video models (`*-tts`, `*-native-audio*`,
 *   `*-live-*`, `veo-*`, `lyria-*`, `text-embedding-*`, `embedding-*`, `aqa`, `whisper-*`, `sora-*`)
 */
export function isNonToolLoopModel(entry: ModelRegistryEntry): boolean {
  if (isImageOnlyModel(entry)) return true;
  if (entry.metadata?.modalities?.textOut === false) return true;
  if (entry.runtimeCompatibility.some((cap) => NON_TOOL_LOOP_RUNTIMES.has(cap))) return true;
  if (
    !isCopilotCodingAgentModel(entry)
    && !entry.runtimeCompatibility.includes('openai_compatible')
    && !entry.runtimeCompatibility.includes('tool_loop')
  ) {
    return true;
  }
  const bare = normalizeBareModelId(entry.providerModelId);
  if (!bare) return false;
  return (
    GEMINI_IMAGE_GEN_ID_RE.test(bare)
    || IMAGE_GEN_SUFFIX_RE.test(bare)
    || NON_TOOL_LOOP_ID_RE.test(bare)
  );
}

/**
 * True for chat/tool-loop models that accept image inputs (`imageIn`: `gpt-4o*`, `gpt-5*`,
 * `claude-3.5+`/`4+`, `gemini-2.5+`/`3+`/`4+`). Never true for image-generation or non-tool-loop endpoints.
 */
export function isVisionChatModel(entry: ModelRegistryEntry): boolean {
  if (isNonToolLoopModel(entry)) return false;
  const m = entry.metadata?.modalities;
  if (m?.textOut === false) return false;
  if (m?.imageIn === true) return true;
  const bare = normalizeBareModelId(entry.providerModelId);
  if (!bare || /embedding/i.test(bare)) return false;
  return VISION_CHAT_ID_RE.test(bare);
}

/** True when the catalog entry can generate images or process image inputs in chat. */
export function isImageCapableModel(entry: ModelRegistryEntry): boolean {
  return isImageGenerationModel(entry) || isVisionChatModel(entry);
}

/**
 * Baseline quality prior for image-generation models when no MCC benchmark or observed
 * operational score exists yet (avoids arbitrary alphabetical ties like `dall-e-2` > `gpt-image-1`).
 */
export function imageGenerationModelQualityPrior(entry: ModelRegistryEntry): number {
  const bare = normalizeBareModelId(entry.providerModelId);
  if (/^gpt-image-1\.5(?:[.-]|$)/.test(bare)) return 92;
  if (/^imagen-4(?:[.-]|$)/.test(bare)) return 90;
  if (/^gpt-image-1-mini(?:[.-]|$)/.test(bare)) return 80;
  if (/^gpt-image-1(?:[.-]|$)/.test(bare)) return 88;
  if (/^gpt-image/.test(bare)) return 86;
  if (/^imagen-3(?:[.-]|$)/.test(bare)) return 86;
  if (/^imagen/.test(bare)) return 84;
  if (GEMINI_IMAGE_GEN_ID_RE.test(bare)) return 84;
  if (/^flux-pro(?:[.-]|$)/.test(bare)) return 82;
  if (/^dall-e-3(?:[.-]|$)/.test(bare)) return 80;
  if (/^flux/.test(bare)) return 76;
  if (/^dall-e-2(?:[.-]|$)/.test(bare)) return 62;
  return 72;
}

export function isCopilotCodingAgentModel(entry: ModelRegistryEntry): boolean {
  if (entry.provider === 'copilot') return true;
  return entry.runtimeCompatibility.includes('coding_agent')
    || entry.runtimeCompatibility.includes('native_cli');
}

export function filterCandidatesForDispatch(
  candidates: readonly ModelRegistryEntry[],
  opts?: {
    requireImageCapable?: boolean;
    dispatchRuntime?: DispatchRuntime;
    preferredProviderId?: string;
  },
): ModelRegistryEntry[] {
  let list = [...candidates];
  const runtime = opts?.dispatchRuntime ?? 'auto';

  if (runtime === 'image_generation') {
    list = list.filter(isImageGenerationModel);
  } else if (runtime === 'copilot') {
    list = list.filter((e) => isCopilotCodingAgentModel(e) && !isNonToolLoopModel(e));
    if (opts?.requireImageCapable) {
      list = list.filter(isImageCapableModel);
    }
  } else if (runtime === 'openai_compatible') {
    // Never route /chat/completions tool loops to image-generation or non-tool-loop endpoints
    // (gpt-image-*, dall-e-*, imagen-*, gemini-*-image*, gemma-*, *-tts, *-live-*, embeddings, etc.).
    list = list.filter((e) =>
      !isNonToolLoopModel(e)
      && (e.runtimeCompatibility.includes('openai_compatible')
        || e.runtimeCompatibility.includes('tool_loop')));
    if (opts?.requireImageCapable) {
      const vision = list.filter(isVisionChatModel);
      if (vision.length > 0) list = vision;
    }
  } else {
    // 'auto' — always exclude non-tool-loop models (even when requireImageCapable is true)
    list = list.filter((e) => !isNonToolLoopModel(e));
    if (opts?.requireImageCapable) {
      const vision = list.filter(isVisionChatModel);
      if (vision.length > 0) {
        list = vision;
      } else {
        list = list.filter(isImageCapableModel);
      }
    }
  }

  const preferred = opts?.preferredProviderId?.trim().toLowerCase();
  if (preferred && preferred !== 'mock' && runtime !== 'copilot') {
    const narrowed = list.filter((e) => String(e.provider).toLowerCase() === preferred);
    if (narrowed.length) list = narrowed;
  }
  return list;
}

export function effectiveModelSelection(
  employee?: { modelSelection?: ModelSelectionMode } | null,
  constraints?: EmployeeModelConstraints | null,
): ModelSelectionMode {
  if (employee?.modelSelection === 'router' || constraints?.modelSelection === 'router') return 'router';
  if (employee?.modelSelection === 'fixed' || constraints?.modelSelection === 'fixed') return 'fixed';
  return 'fixed';
}

/** Ensure dispatch runtime capabilities align with the target execution endpoint. */
export function assessmentForDispatchRuntime(
  assessment: TaskAssessment,
  dispatchRuntime?: DispatchRuntime,
): TaskAssessment {
  if (dispatchRuntime === 'copilot') {
    const required = new Set(assessment.requiredRuntimeCapabilities);
    required.add('coding_agent');
    required.delete('openai_compatible');
    required.delete('tool_loop');
    required.delete('image_generation');
    return {
      ...assessment,
      requiredRuntimeCapabilities: [...required],
    };
  }
  if (dispatchRuntime === 'image_generation') {
    return {
      ...assessment,
      complexity: Math.min(assessment.complexity, 2) as TaskComplexityLevel,
      requiresToolCalling: false,
      requiresStructuredOutput: false,
      requiredRuntimeCapabilities: [],
    };
  }
  return assessment;
}

/**
 * Resolve which model a dispatch should use.
 * Fixed mode short-circuits to the preferred pin (or Copilot auto when empty).
 * Router mode runs selectAdaptiveModel and fails closed when nothing is eligible.
 * Level-5 / unknown-price rules are unchanged (enforced inside selectAdaptiveModel).
 */
export function resolveForDispatch(input: ResolveForDispatchInput): ResolveForDispatchResult {
  const now = input.now ?? new Date().toISOString();
  const mode = input.mode === 'router' ? 'router' : 'fixed';
  const assessment = assessmentForDispatchRuntime(input.assessment, input.dispatchRuntime);

  if (mode === 'fixed') {
    const preferredId = input.preferredModelId?.trim() || undefined;
    const entry =
      (input.preferredModelEntryId
        ? input.candidates.find((e) => e.id === input.preferredModelEntryId)
        : undefined)
      ?? (preferredId
        ? input.candidates.find((e) => e.providerModelId === preferredId || e.id === preferredId)
        : undefined)
      ?? (input.fallbackModelEntryId
        ? input.candidates.find((e) => e.id === input.fallbackModelEntryId || e.providerModelId === input.fallbackModelEntryId)
        : undefined);

    if (input.requireImageCapable && preferredId && entry && !isImageCapableModel(entry)) {
      const decision: RoutingDecisionRecord = {
        id: input.decisionId,
        taskId: input.taskId,
        employeeId: input.employeeId,
        taskTitle: input.taskTitle,
        tier: assessment.recommendedTier,
        expectedSuccessProb: 0,
        expectedCostUsd: null,
        effectiveCostOfQualityUsd: null,
        estimatedTokens: assessment.estimatedContextTokens + assessment.estimatedOutputTokens,
        candidatesEvaluated: [],
        policyResolvedFrom: input.resolvedFrom,
        preferenceUsed: input.policy.preference,
        explanation: `Fixed model “${preferredId}” is not image-capable; pick an image catalog model or switch to Model Router.`,
        decidedAt: now,
      };
      return {
        mode,
        ok: false,
        blocked: true,
        message: decision.explanation,
        decisionId: decision.id,
        decision,
      };
    }

    if (
      input.dispatchRuntime === 'openai_compatible'
      && preferredId
      && entry
      && isNonToolLoopModel(entry)
    ) {
      const explanation = isImageOnlyModel(entry)
        ? `Fixed model “${preferredId}” is an image-generation-only model and cannot serve chat/tool-loop completions; pick a vision-capable chat model or switch to Model Router.`
        : `Fixed model “${preferredId}” is not a chat/tool-loop model and cannot serve OpenAI-compatible completions; pick a chat model or switch to Model Router.`;
      const decision: RoutingDecisionRecord = {
        id: input.decisionId,
        taskId: input.taskId,
        employeeId: input.employeeId,
        taskTitle: input.taskTitle,
        tier: assessment.recommendedTier,
        expectedSuccessProb: 0,
        expectedCostUsd: null,
        effectiveCostOfQualityUsd: null,
        estimatedTokens: assessment.estimatedContextTokens + assessment.estimatedOutputTokens,
        candidatesEvaluated: [],
        policyResolvedFrom: input.resolvedFrom,
        preferenceUsed: input.policy.preference,
        explanation,
        decidedAt: now,
      };
      return {
        mode,
        ok: false,
        blocked: true,
        message: decision.explanation,
        decisionId: decision.id,
        decision,
      };
    }

    if (
      input.dispatchRuntime === 'image_generation'
      && preferredId
      && entry
      && !isImageGenerationModel(entry)
    ) {
      const decision: RoutingDecisionRecord = {
        id: input.decisionId,
        taskId: input.taskId,
        employeeId: input.employeeId,
        taskTitle: input.taskTitle,
        tier: assessment.recommendedTier,
        expectedSuccessProb: 0,
        expectedCostUsd: null,
        effectiveCostOfQualityUsd: null,
        estimatedTokens: assessment.estimatedContextTokens + assessment.estimatedOutputTokens,
        candidatesEvaluated: [],
        policyResolvedFrom: input.resolvedFrom,
        preferenceUsed: input.policy.preference,
        explanation: `Fixed model “${preferredId}” is not an image-generation model; pick an image-generation model or switch to Model Router.`,
        decidedAt: now,
      };
      return {
        mode,
        ok: false,
        blocked: true,
        message: decision.explanation,
        decisionId: decision.id,
        decision,
      };
    }

    if (
      input.dispatchRuntime === 'copilot'
      && preferredId
      && preferredId !== 'auto'
      && entry
      && !isCopilotCodingAgentModel(entry)
    ) {
      const decision: RoutingDecisionRecord = {
        id: input.decisionId,
        taskId: input.taskId,
        employeeId: input.employeeId,
        taskTitle: input.taskTitle,
        tier: assessment.recommendedTier,
        expectedSuccessProb: 0,
        expectedCostUsd: null,
        effectiveCostOfQualityUsd: null,
        estimatedTokens: assessment.estimatedContextTokens + assessment.estimatedOutputTokens,
        candidatesEvaluated: [],
        policyResolvedFrom: input.resolvedFrom,
        preferenceUsed: input.policy.preference,
        explanation: `Fixed model “${preferredId}” is not a Copilot coding-agent model; pick a GitHub Copilot CLI model or switch to Model Router.`,
        decidedAt: now,
      };
      return {
        mode,
        ok: false,
        blocked: true,
        message: decision.explanation,
        decisionId: decision.id,
        decision,
      };
    }

    const decision: RoutingDecisionRecord = {
      id: input.decisionId,
      taskId: input.taskId,
      employeeId: input.employeeId,
      taskTitle: input.taskTitle,
      tier: assessment.recommendedTier,
      selectedModelId: entry?.id,
      providerId: entry?.provider ?? (input.dispatchRuntime === 'copilot' ? 'copilot' : undefined),
      providerModelId: entry?.providerModelId ?? preferredId,
      endpoint: entry?.endpoint,
      expectedSuccessProb: 1,
      expectedCostUsd: null,
      effectiveCostOfQualityUsd: null,
      estimatedTokens: assessment.estimatedContextTokens + assessment.estimatedOutputTokens,
      candidatesEvaluated: [],
      policyResolvedFrom: input.resolvedFrom,
      preferenceUsed: input.policy.preference,
      explanation: preferredId
        ? `Fixed model selection: ${preferredId}.`
        : 'Fixed model selection: account default / auto (no --model pin).',
      decidedAt: now,
    };

    return {
      mode,
      ok: true,
      blocked: false,
      modelId: entry?.id ?? preferredId,
      providerId: entry?.provider ?? (input.dispatchRuntime === 'copilot' ? 'copilot' : undefined),
      providerModelId: entry?.providerModelId ?? preferredId,
      endpoint: entry?.endpoint,
      decisionId: decision.id,
      selectedModel: entry,
      decision,
    };
  }

  const candidates = filterCandidatesForDispatch(input.candidates, {
    requireImageCapable: input.requireImageCapable,
    dispatchRuntime: input.dispatchRuntime,
    preferredProviderId: input.preferredProviderId,
  });

  if (candidates.length === 0) {
    const reason = input.dispatchRuntime === 'copilot'
      ? 'No Copilot coding-agent catalog models are eligible. Refresh the GitHub Copilot CLI model list or set a fixed Copilot model.'
      : input.dispatchRuntime === 'image_generation'
        ? 'No image-generation catalog models are eligible for Model Router.'
        : input.requireImageCapable
          ? 'No image-capable catalog models are eligible for Model Router on this seat.'
          : 'No catalog models are eligible for Model Router under the current constraints.';
    const decision: RoutingDecisionRecord = {
      id: input.decisionId,
      taskId: input.taskId,
      employeeId: input.employeeId,
      taskTitle: input.taskTitle,
      tier: assessment.recommendedTier,
      expectedSuccessProb: 0,
      expectedCostUsd: null,
      effectiveCostOfQualityUsd: null,
      estimatedTokens: assessment.estimatedContextTokens + assessment.estimatedOutputTokens,
      candidatesEvaluated: [],
      policyResolvedFrom: input.resolvedFrom,
      preferenceUsed: input.policy.preference,
      explanation: reason,
      decidedAt: now,
    };
    return {
      mode,
      ok: false,
      blocked: true,
      message: decision.explanation,
      decisionId: decision.id,
      decision,
    };
  }

  // If `dispatchRuntime` is `'auto'` with `requireImageCapable: true` and only image-only models matched
  // (legacy image-seat callers), relax chat/tool-loop runtime requirements just like `image_generation`.
  const effectiveAssessment =
    (input.dispatchRuntime === undefined || input.dispatchRuntime === 'auto')
    && input.requireImageCapable
    && candidates.every(isImageOnlyModel)
      ? assessmentForDispatchRuntime(assessment, 'image_generation')
      : assessment;

  // For `image_generation` dispatches, attach transient family quality priors ONLY to candidates
  // without existing capability ratings so `gpt-image-1.5` / `gpt-image-1` / `imagen-3*` outrank `dall-e-2`.
  const scoringCandidates: readonly ModelRegistryEntry[] = input.dispatchRuntime === 'image_generation'
    ? candidates.map((entry) => {
      const existing = domainCapabilityEstimate(entry, effectiveAssessment.prioritisedDomains);
      if (existing.score !== null) return entry;
      const priorScore = imageGenerationModelQualityPrior(entry);
      const transientPublished = { ...entry.evidenceProfiles.published };
      for (const domain of effectiveAssessment.prioritisedDomains) {
        if (!transientPublished[domain]) {
          transientPublished[domain] = {
            domain,
            score: priorScore,
            evidenceClass: 'published',
            samples: 1,
            uncertainty: 10,
            source: 'image-generation-prior',
          };
        }
      }
      return {
        ...entry,
        evidenceProfiles: {
          ...entry.evidenceProfiles,
          published: transientPublished,
        },
      };
    })
    : candidates;

  const routed = selectAdaptiveModel({
    decisionId: input.decisionId,
    taskId: input.taskId,
    employeeId: input.employeeId,
    taskTitle: input.taskTitle,
    assessment: effectiveAssessment,
    candidates: scoringCandidates,
    policy: input.policy,
    resolvedFrom: input.resolvedFrom,
    preferredModelEntryId: input.preferredModelEntryId ?? input.fallbackModelEntryId,
    criticalApproved: input.criticalApproved,
    now,
  });

  if (!routed.ok) {
    return {
      mode,
      ok: false,
      blocked: true,
      message: routed.message,
      decisionId: routed.decision.id,
      decision: routed.decision,
    };
  }

  // Deterministic-tool short-circuit: no model provider call.
  if (routed.decision.deterministicTool) {
    return {
      mode,
      ok: true,
      blocked: false,
      decisionId: routed.decision.id,
      decision: routed.decision,
      message: routed.decision.explanation,
    };
  }

  if (!routed.selectedModel) {
    return {
      mode,
      ok: false,
      blocked: true,
      message: 'Model Router found no eligible model under policy and budget constraints.',
      decisionId: routed.decision.id,
      decision: {
        ...routed.decision,
        explanation: 'Model Router found no eligible model under policy and budget constraints.',
      },
    };
  }

  // Return the original (unmodified) catalog entry when transient image priors were applied.
  const originalSelected = candidates.find((c) => c.id === routed.selectedModel!.id) ?? routed.selectedModel;

  // Never hand another provider's model id to the GitHub Copilot CLI.
  if (input.dispatchRuntime === 'copilot' && !isCopilotCodingAgentModel(originalSelected)) {
    return {
      mode,
      ok: false,
      blocked: true,
      message: 'Model Router selected a non-Copilot model for a Copilot engineer dispatch — refused.',
      decisionId: routed.decision.id,
      decision: {
        ...routed.decision,
        explanation: 'Model Router selected a non-Copilot model for a Copilot engineer dispatch — refused.',
      },
    };
  }

  // Never route `/chat/completions` or auto tool loops to an image-generation or non-tool-loop endpoint.
  if (input.dispatchRuntime !== 'image_generation' && isNonToolLoopModel(originalSelected)) {
    return {
      mode,
      ok: false,
      blocked: true,
      message: 'Model Router selected a non-tool-loop or image-generation model for an OpenAI-compatible chat/tool loop — refused.',
      decisionId: routed.decision.id,
      decision: {
        ...routed.decision,
        explanation: 'Model Router selected a non-tool-loop or image-generation model for an OpenAI-compatible chat/tool loop — refused.',
      },
    };
  }

  // Never route an image-generation dispatch to a non-image-generation model.
  if (input.dispatchRuntime === 'image_generation' && !isImageGenerationModel(originalSelected)) {
    return {
      mode,
      ok: false,
      blocked: true,
      message: 'Model Router selected a non-image-generation model for an image generation dispatch — refused.',
      decisionId: routed.decision.id,
      decision: {
        ...routed.decision,
        explanation: 'Model Router selected a non-image-generation model for an image generation dispatch — refused.',
      },
    };
  }

  return {
    mode,
    ok: true,
    blocked: false,
    modelId: originalSelected.id,
    providerId: originalSelected.provider,
    providerModelId: originalSelected.providerModelId,
    endpoint: originalSelected.endpoint,
    decisionId: routed.decision.id,
    selectedModel: originalSelected,
    decision: routed.decision,
  };
}
