import { isImageGenerationModel } from './dispatchResolve.js';
import { estimateExecutionCostUsd } from './routing.js';
import type {
  ModelCapabilityVerification,
  ModelRegistryEntry,
  ModelRuntimeCapability,
} from './types.js';

export type ReclassificationAction =
  | 'reclassified_realtime_audio'
  | 'disabled_json_mode'
  | 'reclassified_image_only'
  | 'reclassified_embedding'
  | 'reclassified_tts'
  | 'marked_deprecated'
  | 'marked_unavailable'
  | 'removed_chat_runtime'
  | 'tool_call_unsupported'
  | 'image_gen_failed';

export type ReclassificationResult = {
  entry: ModelRegistryEntry;
  action: ReclassificationAction;
  reason: string;
  /** True when caller should immediately retry plain chat without response_format. */
  retryPlainChat?: boolean;
};

const REALTIME_AUDIO_ERR_RE =
  /bidiGenerateContent|realtime\s+audio|live\s+api|audio[- ]only|not\s+supported\s+for\s+generateContent.*bidi/i;
const JSON_MODE_ERR_RE =
  /json\s+mode\s+is\s+not\s+enabled|response_format.*(?:not\s+supported|invalid|unsupported|not\s+enabled)|json_object.*(?:not\s+supported|unsupported|invalid)/i;
const IMAGE_ONLY_ERR_RE =
  /images\/generations|image[- ]generation[- ]only|only\s+supports?\s+image\s+generation|not\s+a\s+chat\s+model.*image/i;
const EMBEDDING_ERR_RE =
  /embedContent|batchEmbedContents|embedding\s+model|only\s+supports?\s+embeddings?/i;
const TTS_ERR_RE =
  /audio\/speech|text[- ]to[- ]speech|tts[- ]only|only\s+supports?\s+speech/i;
const DEPRECATED_OR_404_ERR_RE =
  /\b404\b|model_not_found|does\s+not\s+exist|is\s+not\s+found|deprecated|decommissioned|sunset|no\s+longer\s+available|retired/i;
const TRANSIENT_UNAVAIL_ERR_RE =
  /\b(?:502|503|504)\b|service\s+unavailable|temporarily\s+unavailable|overloaded|timed?\s*out/i;

function appendUnique(list: readonly string[] | undefined, items: readonly string[]): string[] {
  return [...new Set([...(list ?? []), ...items.filter(Boolean)])];
}

function mergeVerification(
  entry: ModelRegistryEntry,
  patch: Partial<ModelCapabilityVerification>,
  mode: 'probe' | 'operational',
  now: string,
): ModelCapabilityVerification {
  const prev = entry.capabilityVerification;
  return {
    ...prev,
    ...patch,
    verifiedAt: now,
    mode,
    ...(patch.rejectedReasons || prev?.rejectedReasons
      ? { rejectedReasons: appendUnique(prev?.rejectedReasons, patch.rejectedReasons ?? []).slice(-10) }
      : {}),
    ...(patch.reclassifiedFrom || prev?.reclassifiedFrom
      ? { reclassifiedFrom: appendUnique(prev?.reclassifiedFrom, patch.reclassifiedFrom ?? []) }
      : {}),
  };
}

/**
 * Deterministically inspect a probe or live operational error message and reclassify
 * the model entry so broken / misclassified endpoints auto-heal out of the routing table.
 */
export function classifyAndReclassifyModelFailure(
  entry: ModelRegistryEntry,
  errorMessage: string,
  opts?: {
    mode?: 'probe' | 'operational';
    now?: string;
    failedCheck?: 'chat' | 'json_mode' | 'tool_call' | 'image_gen' | 'vision';
  },
): ReclassificationResult {
  const mode = opts?.mode ?? 'probe';
  const now = opts?.now ?? new Date().toISOString();
  const err = errorMessage.trim();
  const prevRuntimes = [...entry.runtimeCompatibility];

  // 1. Realtime audio (e.g. Gemini bidiGenerateContent)
  if (REALTIME_AUDIO_ERR_RE.test(err)) {
    const reclassifiedFrom = prevRuntimes.filter((r) => r === 'openai_compatible' || r === 'tool_loop');
    const updated: ModelRegistryEntry = {
      ...entry,
      runtimeCompatibility: ['realtime_audio'],
      metadata: {
        ...entry.metadata,
        modalities: { ...entry.metadata.modalities, textOut: false, audio: true },
        toolCalling: false,
        structuredOutput: false,
      },
      capabilityVerification: mergeVerification(
        entry,
        {
          chatOk: false,
          jsonModeOk: false,
          toolCallOk: false,
          rejectedReasons: [`Realtime audio only: ${err.slice(0, 180)}`],
          reclassifiedFrom: reclassifiedFrom.length ? reclassifiedFrom : ['openai_compatible'],
        },
        mode,
        now,
      ),
    };
    return {
      entry: updated,
      action: 'reclassified_realtime_audio',
      reason: 'Reclassified to realtime_audio (bidiGenerateContent / live audio endpoint).',
    };
  }

  // 2. JSON mode / response_format unsupported -> disable jsonModeOk and retry plain chat
  if (JSON_MODE_ERR_RE.test(err) && opts?.failedCheck !== 'chat') {
    const updated: ModelRegistryEntry = {
      ...entry,
      metadata: {
        ...entry.metadata,
        structuredOutput: false,
      },
      capabilityVerification: mergeVerification(
        entry,
        {
          jsonModeOk: false,
          rejectedReasons: [`JSON mode unsupported: ${err.slice(0, 180)}`],
        },
        mode,
        now,
      ),
    };
    return {
      entry: updated,
      action: 'disabled_json_mode',
      reason: 'Disabled response_format JSON mode; eligible for plain chat fallback.',
      retryPlainChat: true,
    };
  }

  // 3. Embedding-only endpoint
  if (EMBEDDING_ERR_RE.test(err)) {
    const reclassifiedFrom = prevRuntimes.filter((r) => r === 'openai_compatible' || r === 'tool_loop');
    const updated: ModelRegistryEntry = {
      ...entry,
      runtimeCompatibility: ['embedding'],
      metadata: {
        ...entry.metadata,
        modalities: { ...entry.metadata.modalities, textOut: false },
        toolCalling: false,
        structuredOutput: false,
      },
      capabilityVerification: mergeVerification(
        entry,
        {
          chatOk: false,
          jsonModeOk: false,
          toolCallOk: false,
          rejectedReasons: [`Embedding-only model: ${err.slice(0, 180)}`],
          reclassifiedFrom: reclassifiedFrom.length ? reclassifiedFrom : ['openai_compatible'],
        },
        mode,
        now,
      ),
    };
    return {
      entry: updated,
      action: 'reclassified_embedding',
      reason: 'Reclassified to embedding runtime.',
    };
  }

  // 4. TTS-only endpoint
  if (TTS_ERR_RE.test(err)) {
    const reclassifiedFrom = prevRuntimes.filter((r) => r === 'openai_compatible' || r === 'tool_loop');
    const updated: ModelRegistryEntry = {
      ...entry,
      runtimeCompatibility: ['tts'],
      metadata: {
        ...entry.metadata,
        modalities: { ...entry.metadata.modalities, textOut: false, audio: true },
        toolCalling: false,
        structuredOutput: false,
      },
      capabilityVerification: mergeVerification(
        entry,
        {
          chatOk: false,
          jsonModeOk: false,
          toolCallOk: false,
          rejectedReasons: [`TTS-only model: ${err.slice(0, 180)}`],
          reclassifiedFrom: reclassifiedFrom.length ? reclassifiedFrom : ['openai_compatible'],
        },
        mode,
        now,
      ),
    };
    return {
      entry: updated,
      action: 'reclassified_tts',
      reason: 'Reclassified to tts runtime.',
    };
  }

  // 5. Image-only endpoint hit via chat
  if (IMAGE_ONLY_ERR_RE.test(err) && opts?.failedCheck !== 'image_gen') {
    const reclassifiedFrom = prevRuntimes.filter((r) => r === 'openai_compatible' || r === 'tool_loop');
    const updated: ModelRegistryEntry = {
      ...entry,
      runtimeCompatibility: ['image_generation'],
      metadata: {
        ...entry.metadata,
        modalities: { ...entry.metadata.modalities, textOut: false, imageOut: true },
        toolCalling: false,
        structuredOutput: false,
      },
      capabilityVerification: mergeVerification(
        entry,
        {
          chatOk: false,
          jsonModeOk: false,
          toolCallOk: false,
          rejectedReasons: [`Image-only endpoint: ${err.slice(0, 180)}`],
          reclassifiedFrom: reclassifiedFrom.length ? reclassifiedFrom : ['openai_compatible'],
        },
        mode,
        now,
      ),
    };
    return {
      entry: updated,
      action: 'reclassified_image_only',
      reason: 'Reclassified to image_generation runtime.',
    };
  }

  // 6. Deprecated / 404 / model not found
  if (DEPRECATED_OR_404_ERR_RE.test(err)) {
    const updated: ModelRegistryEntry = {
      ...entry,
      availability: 'deprecated',
      capabilityVerification: mergeVerification(
        entry,
        {
          ...(opts?.failedCheck === 'image_gen' ? { imageGenOk: false } : { chatOk: false }),
          rejectedReasons: [`Deprecated/404: ${err.slice(0, 180)}`],
        },
        mode,
        now,
      ),
    };
    return {
      entry: updated,
      action: 'marked_deprecated',
      reason: 'Marked deprecated after 404 / model-not-found / deprecation error.',
    };
  }

  // 7. Transient 5xx / timeout -> temporarily_unavailable
  if (TRANSIENT_UNAVAIL_ERR_RE.test(err)) {
    const updated: ModelRegistryEntry = {
      ...entry,
      availability: 'temporarily_unavailable',
      capabilityVerification: mergeVerification(
        entry,
        {
          rejectedReasons: [`Temporarily unavailable: ${err.slice(0, 180)}`],
        },
        mode,
        now,
      ),
    };
    return {
      entry: updated,
      action: 'marked_unavailable',
      reason: 'Marked temporarily_unavailable after transient upstream error.',
    };
  }

  // 8. Tool-call specific failure
  if (opts?.failedCheck === 'tool_call') {
    const updated: ModelRegistryEntry = {
      ...entry,
      metadata: {
        ...entry.metadata,
        toolCalling: false,
      },
      capabilityVerification: mergeVerification(
        entry,
        {
          toolCallOk: false,
          rejectedReasons: [`Tool call failed: ${err.slice(0, 180)}`],
        },
        mode,
        now,
      ),
    };
    return {
      entry: updated,
      action: 'tool_call_unsupported',
      reason: 'Marked toolCallOk=false after tool-call probe failure.',
    };
  }

  // 9. Image-gen specific failure
  if (opts?.failedCheck === 'image_gen') {
    const updated: ModelRegistryEntry = {
      ...entry,
      capabilityVerification: mergeVerification(
        entry,
        {
          imageGenOk: false,
          rejectedReasons: [`Image generation failed: ${err.slice(0, 180)}`],
        },
        mode,
        now,
      ),
    };
    return {
      entry: updated,
      action: 'image_gen_failed',
      reason: 'Marked imageGenOk=false after image generation probe failure.',
    };
  }

  // 10. Default chat failure -> remove openai_compatible & tool_loop
  const remaining: ModelRuntimeCapability[] = prevRuntimes.filter(
    (r) => r !== 'openai_compatible' && r !== 'tool_loop',
  );
  const removed = prevRuntimes.filter((r) => r === 'openai_compatible' || r === 'tool_loop');
  const updated: ModelRegistryEntry = {
    ...entry,
    runtimeCompatibility: remaining,
    capabilityVerification: mergeVerification(
      entry,
      {
        chatOk: false,
        toolCallOk: false,
        rejectedReasons: [`Chat probe failed: ${err.slice(0, 180)}`],
        ...(removed.length ? { reclassifiedFrom: removed } : {}),
      },
      mode,
      now,
    ),
  };
  return {
    entry: updated,
    action: 'removed_chat_runtime',
    reason: 'Removed openai_compatible/tool_loop after chat probe failure.',
  };
}

export type CapabilityProbeChatResult = {
  ok: boolean;
  text?: string;
  error?: string;
  latencyMs?: number;
  promptTokens?: number;
  completionTokens?: number;
  costUsd?: number;
};

export type CapabilityProbeImageResult = {
  ok: boolean;
  error?: string;
  latencyMs?: number;
  costUsd?: number;
};

export type CapabilityProbeRunner = {
  probeChat: (entry: ModelRegistryEntry, opts: { jsonMode: boolean }) => Promise<CapabilityProbeChatResult>;
  probeToolCall?: (entry: ModelRegistryEntry) => Promise<CapabilityProbeChatResult>;
  probeImageGen?: (entry: ModelRegistryEntry) => Promise<CapabilityProbeImageResult>;
};

export type ModelProbeSummary = {
  modelId: string;
  providerModelId: string;
  outcome: 'verified' | 'reclassified' | 'failed' | 'skipped_budget' | 'skipped_unsupported';
  action?: ReclassificationAction;
  detail: string;
  costUsd: number;
};

export type CapabilityVerificationRunResult =
  | { ok: false; message: string }
  | {
    ok: true;
    updatedEntries: ModelRegistryEntry[];
    results: ModelProbeSummary[];
    totalCostUsd: number;
    budgetExhausted: boolean;
    verifiedCount: number;
    reclassifiedCount: number;
    failedCount: number;
  };

function estimateProbeCost(
  entry: ModelRegistryEntry,
  promptTokens = 40,
  completionTokens = 24,
  reportedCostUsd?: number,
): number {
  if (typeof reportedCostUsd === 'number' && Number.isFinite(reportedCostUsd)) {
    return Number(reportedCostUsd.toFixed(6));
  }
  const est = estimateExecutionCostUsd(entry, promptTokens, completionTokens);
  if (est !== null) return est;
  return entry.isLocal ? 0 : 0.001;
}

/**
 * Explicit, budget-capped capability verification & auto-reclassification runner.
 * Never executes paid probes unless `confirmLive === true`.
 */
export async function runCapabilityVerificationSuite(input: {
  entries: readonly ModelRegistryEntry[];
  modelIds?: readonly string[];
  confirmLive?: boolean;
  budgetUsd?: number;
  maxConcurrency?: number;
  runner: CapabilityProbeRunner;
  now?: string;
}): Promise<CapabilityVerificationRunResult> {
  if (input.confirmLive !== true) {
    return {
      ok: false,
      message: 'Capability verification requires explicit live confirmation (confirmLive: true) and a budget cap.',
    };
  }
  const budgetUsd = Math.max(0, input.budgetUsd ?? 0.10);
  const maxConcurrency = Math.max(1, Math.min(8, Math.floor(input.maxConcurrency ?? 3)));
  const now = input.now ?? new Date().toISOString();

  const targetIds = input.modelIds?.length ? new Set(input.modelIds) : undefined;
  const targets = input.entries.filter((entry) => {
    if (targetIds && !targetIds.has(entry.id) && !targetIds.has(entry.providerModelId)) return false;
    if (entry.availability === 'disabled_by_policy' || entry.availability === 'retired') return false;
    return true;
  });

  const updatedById = new Map<string, ModelRegistryEntry>();
  const results: ModelProbeSummary[] = [];
  let totalCostUsd = 0;
  let budgetExhausted = false;
  let verifiedCount = 0;
  let reclassifiedCount = 0;
  let failedCount = 0;

  let cursor = 0;
  const worker = async () => {
    while (cursor < targets.length) {
      const idx = cursor;
      cursor += 1;
      const entry = targets[idx]!;

      if (!entry.isLocal && totalCostUsd >= budgetUsd) {
        budgetExhausted = true;
        results.push({
          modelId: entry.id,
          providerModelId: entry.providerModelId,
          outcome: 'skipped_budget',
          detail: `Skipped: verification budget cap ($${budgetUsd.toFixed(4)}) reached.`,
          costUsd: 0,
        });
        continue;
      }

      // Image generation candidate probe
      if (isImageGenerationModel(entry) && !entry.runtimeCompatibility.includes('openai_compatible')) {
        if (!input.runner.probeImageGen) {
          results.push({
            modelId: entry.id,
            providerModelId: entry.providerModelId,
            outcome: 'skipped_unsupported',
            detail: 'No image-generation probe runner available.',
            costUsd: 0,
          });
          continue;
        }
        const imgRes = await input.runner.probeImageGen(entry);
        const cost = imgRes.costUsd ?? (entry.isLocal ? 0 : 0.01);
        totalCostUsd = Number((totalCostUsd + cost).toFixed(6));
        if (imgRes.ok) {
          const verifiedEntry: ModelRegistryEntry = {
            ...entry,
            availability: 'verified_callable',
            lastVerifiedAt: now,
            ...(imgRes.latencyMs !== undefined ? { latencyMsP50: Math.round(imgRes.latencyMs) } : {}),
            capabilityVerification: mergeVerification(entry, { imageGenOk: true }, 'probe', now),
          };
          updatedById.set(entry.id, verifiedEntry);
          verifiedCount += 1;
          results.push({
            modelId: entry.id,
            providerModelId: entry.providerModelId,
            outcome: 'verified',
            detail: 'Image generation endpoint verified.',
            costUsd: cost,
          });
        } else {
          const reclass = classifyAndReclassifyModelFailure(entry, imgRes.error ?? 'Image generation probe failed', {
            mode: 'probe',
            now,
            failedCheck: 'image_gen',
          });
          updatedById.set(entry.id, reclass.entry);
          if (reclass.action === 'marked_deprecated' || reclass.action === 'marked_unavailable' || reclass.action === 'image_gen_failed') {
            failedCount += 1;
          } else {
            reclassifiedCount += 1;
          }
          results.push({
            modelId: entry.id,
            providerModelId: entry.providerModelId,
            outcome: reclass.action === 'image_gen_failed' || reclass.action === 'marked_deprecated' ? 'failed' : 'reclassified',
            action: reclass.action,
            detail: reclass.reason,
            costUsd: cost,
          });
        }
        continue;
      }

      // OpenAI-compatible / tool_loop candidate probe
      if (
        entry.runtimeCompatibility.includes('openai_compatible')
        || entry.runtimeCompatibility.includes('tool_loop')
      ) {
        let modelCost = 0;
        const jsonRes = await input.runner.probeChat(entry, { jsonMode: true });
        modelCost += estimateProbeCost(entry, jsonRes.promptTokens, jsonRes.completionTokens, jsonRes.costUsd);
        totalCostUsd = Number((totalCostUsd + modelCost).toFixed(6));

        if (jsonRes.ok) {
          let toolCallOk: boolean | undefined;
          if (!entry.isLocal && totalCostUsd >= budgetUsd) {
            budgetExhausted = true;
          }
          if (input.runner.probeToolCall && (entry.isLocal || totalCostUsd < budgetUsd)) {
            const tcRes = await input.runner.probeToolCall(entry);
            const tcCost = estimateProbeCost(entry, tcRes.promptTokens, tcRes.completionTokens, tcRes.costUsd);
            modelCost = Number((modelCost + tcCost).toFixed(6));
            totalCostUsd = Number((totalCostUsd + tcCost).toFixed(6));
            toolCallOk = tcRes.ok;
          }
          const verifiedEntry: ModelRegistryEntry = {
            ...entry,
            availability: 'verified_callable',
            lastVerifiedAt: now,
            ...(jsonRes.latencyMs !== undefined ? { latencyMsP50: Math.round(jsonRes.latencyMs) } : {}),
            metadata: {
              ...entry.metadata,
              structuredOutput: true,
              ...(toolCallOk !== undefined ? { toolCalling: toolCallOk } : {}),
            },
            capabilityVerification: mergeVerification(
              entry,
              {
                chatOk: true,
                jsonModeOk: true,
                ...(toolCallOk !== undefined ? { toolCallOk } : {}),
              },
              'probe',
              now,
            ),
          };
          updatedById.set(entry.id, verifiedEntry);
          verifiedCount += 1;
          results.push({
            modelId: entry.id,
            providerModelId: entry.providerModelId,
            outcome: 'verified',
            detail: `Chat + JSON mode verified${toolCallOk === true ? ' + tool-call ok' : toolCallOk === false ? ' (tool-call unsupported)' : ''}.`,
            costUsd: modelCost,
          });
          continue;
        }

        const firstReclass = classifyAndReclassifyModelFailure(entry, jsonRes.error ?? 'Chat probe failed', {
          mode: 'probe',
          now,
          failedCheck: 'json_mode',
        });

        if (firstReclass.retryPlainChat) {
          const plainRes = await input.runner.probeChat(firstReclass.entry, { jsonMode: false });
          const plainCost = estimateProbeCost(entry, plainRes.promptTokens, plainRes.completionTokens, plainRes.costUsd);
          modelCost = Number((modelCost + plainCost).toFixed(6));
          totalCostUsd = Number((totalCostUsd + plainCost).toFixed(6));

          if (plainRes.ok) {
            const plainVerified: ModelRegistryEntry = {
              ...firstReclass.entry,
              availability: 'verified_callable',
              lastVerifiedAt: now,
              ...(plainRes.latencyMs !== undefined ? { latencyMsP50: Math.round(plainRes.latencyMs) } : {}),
              capabilityVerification: mergeVerification(
                firstReclass.entry,
                { chatOk: true, jsonModeOk: false },
                'probe',
                now,
              ),
            };
            updatedById.set(entry.id, plainVerified);
            verifiedCount += 1;
            results.push({
              modelId: entry.id,
              providerModelId: entry.providerModelId,
              outcome: 'verified',
              action: 'disabled_json_mode',
              detail: 'JSON mode unsupported; plain chat succeeded (response_format will be skipped automatically).',
              costUsd: modelCost,
            });
          } else {
            const secondReclass = classifyAndReclassifyModelFailure(
              firstReclass.entry,
              plainRes.error ?? 'Plain chat fallback failed',
              { mode: 'probe', now, failedCheck: 'chat' },
            );
            updatedById.set(entry.id, secondReclass.entry);
            reclassifiedCount += 1;
            results.push({
              modelId: entry.id,
              providerModelId: entry.providerModelId,
              outcome: 'reclassified',
              action: secondReclass.action,
              detail: secondReclass.reason,
              costUsd: modelCost,
            });
          }
          continue;
        }

        updatedById.set(entry.id, firstReclass.entry);
        const isFailureOnly = firstReclass.action === 'marked_deprecated' || firstReclass.action === 'marked_unavailable';
        if (isFailureOnly) failedCount += 1;
        else reclassifiedCount += 1;
        results.push({
          modelId: entry.id,
          providerModelId: entry.providerModelId,
          outcome: isFailureOnly ? 'failed' : 'reclassified',
          action: firstReclass.action,
          detail: firstReclass.reason,
          costUsd: modelCost,
        });
        continue;
      }

      results.push({
        modelId: entry.id,
        providerModelId: entry.providerModelId,
        outcome: 'skipped_unsupported',
        detail: `Runtime (${entry.runtimeCompatibility.join(', ') || 'none'}) does not require live chat/image probe.`,
        costUsd: 0,
      });
    }
  };

  await Promise.all(Array.from({ length: Math.min(maxConcurrency, Math.max(1, targets.length)) }, () => worker()));

  const updatedEntries = input.entries.map((entry) => updatedById.get(entry.id) ?? entry);
  return {
    ok: true,
    updatedEntries,
    results,
    totalCostUsd: Number(totalCostUsd.toFixed(6)),
    budgetExhausted,
    verifiedCount,
    reclassifiedCount,
    failedCount,
  };
}
