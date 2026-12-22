import {
  imageGenerationModelQualityPrior,
  isCopilotCodingAgentModel,
  isImageGenerationModel,
  isNonToolLoopModel,
  isVisionChatModel,
  type DispatchRuntime,
} from './dispatchResolve.js';
import { DEFAULT_ROUTING_POLICY, estimateExecutionCostUsd } from './routing.js';
import {
  assessModelCapability,
  complexityForSlot,
  costIntelligenceRank,
  requiredStrengthForSlot,
  strengthBandFromScore,
  strengthBandMeets,
  type ModelCapabilityAssessment,
} from './strength.js';
import {
  ROUTING_TASK_SLOTS,
  type ModelCapabilityDomain,
  type ModelRegistryEntry,
  type RoutingPolicyConfig,
  type RoutingTableCandidate,
  type RoutingTableSlot,
  type RoutingTaskSlot,
  type TaskAssessment,
  type VerificationStatusBadge,
  type VerifiedRoutingTable,
} from './types.js';

type SlotMeta = {
  label: string;
  description: string;
  domains: readonly ModelCapabilityDomain[];
  estimatedContextTokens: number;
  estimatedOutputTokens: number;
  requiresToolCall?: boolean;
  requiresJsonMode?: boolean;
};

export const ROUTING_SLOT_METADATA: Record<RoutingTaskSlot, SlotMeta> = {
  chat_tool_loop: {
    label: 'Chat & Tool Loop',
    description: 'General OpenAI-compatible multi-turn assistant & tool-calling work.',
    domains: ['tool_use', 'instruction_following', 'general_reasoning'],
    estimatedContextTokens: 4_000,
    estimatedOutputTokens: 1_200,
    requiresToolCall: true,
  },
  coding_agent: {
    label: 'Coding Agent',
    description: 'GitHub Copilot CLI / native coding-agent engineering, debugging, and refactoring.',
    domains: ['software_development', 'debugging', 'agentic_completion'],
    estimatedContextTokens: 12_000,
    estimatedOutputTokens: 2_500,
    requiresToolCall: true,
  },
  computer_use: {
    label: 'Computer Use (GUI / QA)',
    description: 'Vision-action models for driving browser/Electron (Playwright) and native Windows desktop UIs with mouse & keyboard.',
    domains: ['computer_use', 'agentic_completion', 'tool_use', 'instruction_following'],
    estimatedContextTokens: 10_000,
    estimatedOutputTokens: 1_500,
    requiresToolCall: true,
  },
  image_generation: {
    label: 'Image Generation',
    description: 'Text-to-image and visual asset synthesis endpoints.',
    domains: ['image_generation', 'creative_writing', 'instruction_following'],
    estimatedContextTokens: 1_000,
    estimatedOutputTokens: 500,
  },
  vision_analysis: {
    label: 'Vision Analysis',
    description: 'Multimodal chat models capable of inspecting images and diagrams.',
    domains: ['general_reasoning', 'instruction_following', 'evidence_synthesis'],
    estimatedContextTokens: 6_000,
    estimatedOutputTokens: 1_200,
  },
  diagram_generation: {
    label: 'Diagram Generation',
    description: 'Structured architecture diagrams, Mermaid, flowcharts, and SVGs.',
    domains: ['software_development', 'structured_extraction', 'planning', 'technical_writing'],
    estimatedContextTokens: 6_000,
    estimatedOutputTokens: 1_800,
    requiresToolCall: true,
    requiresJsonMode: true,
  },
  presentation_deck: {
    label: 'Presentation Deck',
    description: 'Multi-slide PowerPoint / keynote planning and structured visual decks.',
    domains: ['planning', 'technical_writing', 'structured_extraction', 'tool_use'],
    estimatedContextTokens: 8_000,
    estimatedOutputTokens: 2_000,
    requiresToolCall: true,
  },
  research_synthesis: {
    label: 'Research & Synthesis',
    description: 'Evidence synthesis, literature review, and long-context research reports.',
    domains: ['scientific_research', 'evidence_synthesis', 'general_reasoning', 'long_context'],
    estimatedContextTokens: 16_000,
    estimatedOutputTokens: 2_500,
    requiresToolCall: true,
  },
  structured_extraction: {
    label: 'Structured Extraction',
    description: 'JSON schema extraction, classification, and strict structured outputs.',
    domains: ['structured_extraction', 'instruction_following'],
    estimatedContextTokens: 3_000,
    estimatedOutputTokens: 600,
    requiresJsonMode: true,
  },
  creative_writing: {
    label: 'Creative Writing',
    description: 'Marketing copy, editorial prose, storytelling, and brand messaging.',
    domains: ['creative_writing', 'technical_writing', 'instruction_following'],
    estimatedContextTokens: 4_000,
    estimatedOutputTokens: 1_600,
  },
  routine_fast: {
    label: 'Routine & Fast',
    description: 'Low-latency, low-cost Level 1/2 formatting, tagging, and quick summaries.',
    domains: ['instruction_following', 'structured_extraction'],
    estimatedContextTokens: 2_000,
    estimatedOutputTokens: 400,
  },
  realtime_audio: {
    label: 'Realtime Audio',
    description: 'Bidirectional live voice / audio streaming & conversational AI models.',
    domains: ['realtime_voice', 'speech_generation'],
    estimatedContextTokens: 2_000,
    estimatedOutputTokens: 600,
  },
  tts: {
    label: 'Speech Generation (TTS)',
    description: 'Voice synthesis & narration endpoints (ElevenLabs, Gemini TTS, OpenAI TTS).',
    domains: ['speech_generation'],
    estimatedContextTokens: 500,
    estimatedOutputTokens: 500,
  },
  audio_transcription: {
    label: 'Speech-to-Text (STT)',
    description: 'High-accuracy transcription & speaker diarization (ElevenLabs Scribe, Gemini Transcribe, OpenAI Whisper/Transcribe).',
    domains: ['speech_to_text'],
    estimatedContextTokens: 500,
    estimatedOutputTokens: 800,
  },
  music_generation: {
    label: 'Music Generation',
    description: 'Music, soundtrack, vocal & stem composition (Google Lyria 3/3.5/Realtime, ElevenLabs Music).',
    domains: ['music_generation'],
    estimatedContextTokens: 500,
    estimatedOutputTokens: 500,
  },
  sound_effects: {
    label: 'Sound Effects & Foley',
    description: 'Text-to-SFX, foley, cinematic sound design & seamless audio loops (ElevenLabs Sound Effects v2).',
    domains: ['sound_effects'],
    estimatedContextTokens: 300,
    estimatedOutputTokens: 300,
  },
  voice_studio: {
    label: 'Voice Studio (STS / Clone / Dub)',
    description: 'Speech-to-Speech voice changer, Audio Isolation, Voice Design/Cloning & multi-speaker Dubbing (ElevenLabs).',
    domains: ['voice_transformation', 'audio_isolation', 'voice_cloning', 'dubbing_translation'],
    estimatedContextTokens: 500,
    estimatedOutputTokens: 500,
  },
  video_generation: {
    label: 'Video & World Generation',
    description: 'Video synthesis, explainers & interactive world models (Veo, Sora, Genie 4).',
    domains: ['video_generation', 'video_explainer'],
    estimatedContextTokens: 1_000,
    estimatedOutputTokens: 500,
  },
  notebooklm_media: {
    label: 'NotebookLM Media Studio',
    description: 'Source-grounded Infographics, Presentations, Video Explainers, Audio Overviews, Mind Maps, Study Guides & Briefings.',
    domains: ['infographic_design', 'presentation_design', 'video_explainer', 'audio_overview', 'study_synthesis'],
    estimatedContextTokens: 8_000,
    estimatedOutputTokens: 1_500,
  },
  embedding: {
    label: 'Embeddings',
    description: 'Vector embedding endpoints for semantic search and indexing.',
    domains: ['semantic_embedding'],
    estimatedContextTokens: 1_000,
    estimatedOutputTokens: 0,
  },
};

/** Map a classified TaskAssessment + dispatch runtime into a canonical RoutingTaskSlot. */
export function classifyRoutingTaskSlot(input: {
  assessment: TaskAssessment;
  dispatchRuntime?: DispatchRuntime;
  requireImageCapable?: boolean;
}): RoutingTaskSlot {
  const { assessment, dispatchRuntime, requireImageCapable } = input;
  if (dispatchRuntime === 'copilot' || assessment.requiredRuntimeCapabilities.includes('coding_agent')) {
    return 'coding_agent';
  }
  if (assessment.mediaIntent === 'computer_use' || assessment.requiredRuntimeCapabilities.includes('computer_use')) {
    return 'computer_use';
  }
  if (
    dispatchRuntime === 'image_generation'
    || assessment.mediaIntent === 'image_generation'
    || assessment.requiresImageGeneration
  ) {
    return 'image_generation';
  }
  if (assessment.mediaIntent === 'music_generation' || assessment.requiredRuntimeCapabilities.includes('music_generation')) {
    return 'music_generation';
  }
  if (assessment.mediaIntent === 'sound_effects' || assessment.requiredRuntimeCapabilities.includes('sound_effects')) {
    return 'sound_effects';
  }
  if (
    assessment.mediaIntent === 'dubbing'
    || assessment.requiredRuntimeCapabilities.includes('voice_transformation')
    || assessment.requiredRuntimeCapabilities.includes('audio_isolation')
    || assessment.requiredRuntimeCapabilities.includes('voice_cloning')
    || assessment.requiredRuntimeCapabilities.includes('dubbing')
  ) {
    return 'voice_studio';
  }
  if (
    assessment.mediaIntent === 'infographic'
    || assessment.mediaIntent === 'audio_overview'
    || assessment.mediaIntent === 'video_explainer'
    || assessment.mediaIntent === 'study_synthesis'
    || assessment.requiredRuntimeCapabilities.includes('notebooklm_studio')
  ) {
    return 'notebooklm_media';
  }
  if (assessment.requiredRuntimeCapabilities.includes('video_generation')) return 'video_generation';
  if (assessment.requiredRuntimeCapabilities.includes('realtime_audio')) return 'realtime_audio';
  if (assessment.mediaIntent === 'speech_generation' || assessment.requiredRuntimeCapabilities.includes('tts')) return 'tts';
  if (assessment.mediaIntent === 'speech_to_text' || assessment.requiredRuntimeCapabilities.includes('audio_transcription')) {
    return 'audio_transcription';
  }
  if (assessment.requiredRuntimeCapabilities.includes('embedding')) return 'embedding';
  if (assessment.mediaIntent === 'diagram') return 'diagram_generation';
  if (assessment.mediaIntent === 'presentation') return 'presentation_deck';
  if (requireImageCapable) return 'vision_analysis';
  if (
    assessment.prioritisedDomains.includes('scientific_research')
    || assessment.prioritisedDomains.includes('evidence_synthesis')
  ) {
    return 'research_synthesis';
  }
  if (
    assessment.complexity <= 2
    && (assessment.requiresStructuredOutput || assessment.prioritisedDomains.includes('structured_extraction'))
    && !assessment.requiresToolCalling
  ) {
    return 'structured_extraction';
  }
  if (assessment.prioritisedDomains.includes('creative_writing')) {
    return 'creative_writing';
  }
  if (assessment.complexity <= 1 && !assessment.requiresToolCalling) {
    return 'routine_fast';
  }
  return 'chat_tool_loop';
}

const CHAT_SLOTS = new Set<RoutingTaskSlot>([
  'chat_tool_loop',
  'vision_analysis',
  'diagram_generation',
  'presentation_deck',
  'research_synthesis',
  'structured_extraction',
  'creative_writing',
  'routine_fast',
]);

function wasReclassifiedOutOfSlot(entry: ModelRegistryEntry, slot: RoutingTaskSlot): boolean {
  const from = entry.capabilityVerification?.reclassifiedFrom;
  if (!from?.length) return false;
  if (from.includes(slot)) return true;
  if (CHAT_SLOTS.has(slot) && (from.includes('openai_compatible') || from.includes('tool_loop') || from.includes('chat_tool_loop'))) {
    return true;
  }
  if (slot === 'image_generation' && from.includes('image_generation')) return true;
  return false;
}

export function evaluateSlotEligibility(
  entry: ModelRegistryEntry,
  slot: RoutingTaskSlot,
  policy: RoutingPolicyConfig,
): {
  eligible: boolean;
  verified: boolean;
  verificationStatus: VerificationStatusBadge;
  reason: string;
} {
  if (
    entry.availability === 'disabled_by_policy'
    || entry.availability === 'retired'
    || entry.availability === 'temporarily_unavailable'
  ) {
    return { eligible: false, verified: false, verificationStatus: 'failed', reason: `Availability is ${entry.availability}` };
  }
  if (policy.localOnly && !entry.isLocal) {
    return { eligible: false, verified: false, verificationStatus: 'unverified', reason: 'Excluded by local-only policy' };
  }
  if (policy.excludedProviders?.includes(entry.provider)) {
    return { eligible: false, verified: false, verificationStatus: 'unverified', reason: `Provider ${entry.provider} is excluded` };
  }
  if (policy.excludedModelIds?.includes(entry.id) || policy.excludedModelIds?.includes(entry.providerModelId)) {
    return { eligible: false, verified: false, verificationStatus: 'unverified', reason: 'Model excluded by policy' };
  }
  if (policy.allowedModelIds?.length && !policy.allowedModelIds.includes(entry.id) && !policy.allowedModelIds.includes(entry.providerModelId)) {
    return { eligible: false, verified: false, verificationStatus: 'unverified', reason: 'Not in allowed model pool' };
  }

  const cv = entry.capabilityVerification;
  if (wasReclassifiedOutOfSlot(entry, slot)) {
    return { eligible: false, verified: false, verificationStatus: 'reclassified', reason: `Reclassified out of ${slot}` };
  }

  if (slot === 'coding_agent') {
    if (!isCopilotCodingAgentModel(entry) || isNonToolLoopModel(entry)) {
      return { eligible: false, verified: false, verificationStatus: 'unverified', reason: 'Not a coding-agent runtime' };
    }
    if (cv?.chatOk === false) {
      return { eligible: false, verified: false, verificationStatus: 'failed', reason: 'Probe failed chat check' };
    }
  } else if (slot === 'computer_use') {
    const bare = (entry.providerModelId.trim().toLowerCase().replace(/^models\//, '').split('/').pop() ?? '').split(':')[0] ?? '';
    const isKnownComputerUseModel =
      entry.runtimeCompatibility.includes('computer_use')
      || /computer-use/i.test(bare)
      || /^claude-(?:opus|sonnet)-(?:4|5)/i.test(bare)
      || /^gpt-(?:5\.[4-9]|6)(?:[.-]|$)/i.test(bare)
      || /^gemini-2\.5-computer-use/i.test(bare);
    if (!isKnownComputerUseModel || isNonToolLoopModel(entry)) {
      return { eligible: false, verified: false, verificationStatus: 'unverified', reason: 'Model does not support Computer Use GUI vision-action loops' };
    }
    if (cv?.chatOk === false || cv?.visionOk === false) {
      return { eligible: false, verified: false, verificationStatus: 'failed', reason: 'Probe failed vision/chat check for Computer Use' };
    }
  } else if (slot === 'image_generation') {
    if (!isImageGenerationModel(entry)) {
      return { eligible: false, verified: false, verificationStatus: 'unverified', reason: 'Not an image-generation model' };
    }
    if (cv?.imageGenOk === false) {
      return { eligible: false, verified: false, verificationStatus: 'failed', reason: 'Probe failed image-generation check' };
    }
  } else if (slot === 'realtime_audio') {
    if (!entry.runtimeCompatibility.includes('realtime_audio')) {
      return { eligible: false, verified: false, verificationStatus: 'unverified', reason: 'Not a realtime audio model' };
    }
  } else if (slot === 'tts') {
    if (!entry.runtimeCompatibility.includes('tts')) {
      return { eligible: false, verified: false, verificationStatus: 'unverified', reason: 'Not a TTS model' };
    }
  } else if (slot === 'audio_transcription') {
    if (!entry.runtimeCompatibility.includes('audio_transcription')) {
      return { eligible: false, verified: false, verificationStatus: 'unverified', reason: 'Not a speech-to-text model' };
    }
  } else if (slot === 'music_generation') {
    if (!entry.runtimeCompatibility.includes('music_generation')) {
      return { eligible: false, verified: false, verificationStatus: 'unverified', reason: 'Not a music-generation model' };
    }
  } else if (slot === 'sound_effects') {
    if (!entry.runtimeCompatibility.includes('sound_effects')) {
      return { eligible: false, verified: false, verificationStatus: 'unverified', reason: 'Not a sound-effects model' };
    }
  } else if (slot === 'voice_studio') {
    if (
      !entry.runtimeCompatibility.includes('voice_transformation')
      && !entry.runtimeCompatibility.includes('audio_isolation')
      && !entry.runtimeCompatibility.includes('voice_cloning')
      && !entry.runtimeCompatibility.includes('dubbing')
    ) {
      return { eligible: false, verified: false, verificationStatus: 'unverified', reason: 'Not a voice-studio model' };
    }
  } else if (slot === 'video_generation') {
    if (!entry.runtimeCompatibility.includes('video_generation')) {
      return { eligible: false, verified: false, verificationStatus: 'unverified', reason: 'Not a video-generation model' };
    }
  } else if (slot === 'notebooklm_media') {
    if (!entry.runtimeCompatibility.includes('notebooklm_studio')) {
      return { eligible: false, verified: false, verificationStatus: 'unverified', reason: 'Not a NotebookLM studio capability' };
    }
  } else if (slot === 'embedding') {
    if (!entry.runtimeCompatibility.includes('embedding')) {
      return { eligible: false, verified: false, verificationStatus: 'unverified', reason: 'Not an embedding model' };
    }
  } else {
    // Chat / tool-loop slots
    if (isNonToolLoopModel(entry)) {
      return { eligible: false, verified: false, verificationStatus: 'unverified', reason: 'Non-tool-loop / utility model' };
    }
    if (!entry.runtimeCompatibility.includes('openai_compatible') && !entry.runtimeCompatibility.includes('tool_loop')) {
      return { eligible: false, verified: false, verificationStatus: 'unverified', reason: 'Lacks openai_compatible / tool_loop runtime' };
    }
    if (cv?.chatOk === false) {
      return { eligible: false, verified: false, verificationStatus: 'failed', reason: 'Capability probe failed chat check' };
    }
    const meta = ROUTING_SLOT_METADATA[slot];
    if (meta.requiresToolCall && (cv?.toolCallOk === false || entry.metadata.toolCalling === false)) {
      return { eligible: false, verified: false, verificationStatus: 'failed', reason: 'Tool calling unsupported or failed probe' };
    }
    if (slot === 'vision_analysis') {
      if (!isVisionChatModel(entry)) {
        return { eligible: false, verified: false, verificationStatus: 'unverified', reason: 'Model is not vision-capable' };
      }
      if (cv?.visionOk === false) {
        return { eligible: false, verified: false, verificationStatus: 'failed', reason: 'Probe failed vision check' };
      }
    }
    if (slot === 'structured_extraction' && (cv?.jsonModeOk === false || entry.metadata.structuredOutput === false)) {
      return { eligible: false, verified: false, verificationStatus: 'failed', reason: 'JSON mode unsupported for strict structured extraction' };
    }
  }

  // Determine empirical verification status
  let verified = false;
  if (slot === 'image_generation') {
    verified = cv?.imageGenOk === true || entry.availability === 'verified_callable';
  } else if (slot === 'vision_analysis') {
    verified = cv?.visionOk === true || cv?.chatOk === true || entry.availability === 'verified_callable';
  } else if (
    slot === 'realtime_audio'
    || slot === 'tts'
    || slot === 'audio_transcription'
    || slot === 'music_generation'
    || slot === 'sound_effects'
    || slot === 'voice_studio'
    || slot === 'video_generation'
    || slot === 'notebooklm_media'
    || slot === 'computer_use'
    || slot === 'embedding'
    || slot === 'coding_agent'
  ) {
    verified = entry.availability === 'verified_callable'
      || Boolean(cv && (!cv.rejectedReasons || cv.rejectedReasons.length === 0));
  } else {
    const meta = ROUTING_SLOT_METADATA[slot];
    const probeChatPassed = cv?.chatOk === true && (!meta.requiresToolCall || cv.toolCallOk !== false);
    verified = probeChatPassed || entry.availability === 'verified_callable';
  }

  const hasReclassification = Boolean(cv?.reclassifiedFrom?.length);
  const verificationStatus: VerificationStatusBadge = hasReclassification
    ? 'reclassified'
    : verified
      ? 'verified'
      : 'unverified';

  const reason = verified
    ? cv?.mode === 'probe'
      ? `Verified by capability probe${cv.jsonModeOk === false ? ' (plain chat; JSON mode disabled)' : ''}`
      : 'Verified callable via operational runs'
    : hasReclassification
      ? `Reclassified from ${cv!.reclassifiedFrom!.join(', ')}`
      : 'Discovered (unverified)';

  return { eligible: true, verified, verificationStatus, reason };
}

function capabilityForSlot(entry: ModelRegistryEntry, slot: RoutingTaskSlot): ModelCapabilityAssessment {
  const meta = ROUTING_SLOT_METADATA[slot];
  const cap = assessModelCapability(entry, meta.domains);
  if (slot === 'image_generation' && cap.weakestScore === null) {
    const prior = imageGenerationModelQualityPrior(entry);
    const strength = strengthBandFromScore(prior);
    return {
      ...cap,
      score: prior,
      weakestScore: prior,
      strength,
      regressionRisk: strength === 'fragile' || strength === 'limited' || strength === 'unknown' ? 'high' : 'low',
    };
  }
  return cap;
}

function meetsSlotStrength(cap: ModelCapabilityAssessment, slot: RoutingTaskSlot): boolean {
  const required = requiredStrengthForSlot(slot);
  if (cap.strength === 'unknown') {
    return required === 'limited' || required === 'fragile';
  }
  return strengthBandMeets(cap.strength, required);
}

function rankCandidateForSlot(
  entry: ModelRegistryEntry,
  slot: RoutingTaskSlot,
  policy: RoutingPolicyConfig,
  verified: boolean,
  cap: ModelCapabilityAssessment,
): { score: number | null; rankScore: number; estimatedCostUsd: number | null } {
  const meta = ROUTING_SLOT_METADATA[slot];
  const estCost = estimateExecutionCostUsd(entry, meta.estimatedContextTokens, meta.estimatedOutputTokens);
  const chatLike = slot === 'chat_tool_loop'
    || slot === 'routine_fast'
    || slot === 'creative_writing'
    || slot === 'structured_extraction'
    || slot === 'vision_analysis'
    || slot === 'diagram_generation'
    || slot === 'presentation_deck'
    || slot === 'research_synthesis'
    || slot === 'coding_agent'
    || slot === 'computer_use';
  let rank = costIntelligenceRank({
    weakestScore: cap.weakestScore,
    strength: cap.strength,
    estimatedCostUsd: estCost,
    complexity: complexityForSlot(slot),
    preference: policy.preference,
    uncertainty: cap.uncertainty,
    latencyMsP50: entry.latencyMsP50,
    isLocal: entry.isLocal,
    penaliseFrontierOnEasyWork: chatLike,
  });

  if (slot === 'routine_fast') {
    const costPenalty = estCost === null ? 0.02 : estCost;
    rank -= ((entry.latencyMsP50 ?? 1800) / 250) + costPenalty * 400;
  }
  if (policy.preferredProviders?.includes(entry.provider)) rank += 4;
  if (entry.availability === 'deprecated') rank -= 25;
  if (verified) rank += 20;
  if (meta.requiresJsonMode && entry.capabilityVerification?.jsonModeOk === true) rank += 3;

  return {
    score: cap.weakestScore,
    rankScore: Number(rank.toFixed(4)),
    estimatedCostUsd: estCost,
  };
}

/**
 * Deterministically build the Verified Routing Table across all canonical task slots.
 * Verified models strictly outrank unverified models; failed or reclassified models are strictly excluded.
 */
export function buildVerifiedRoutingTable(
  entries: readonly ModelRegistryEntry[],
  policy: RoutingPolicyConfig = DEFAULT_ROUTING_POLICY,
  now = new Date().toISOString(),
): VerifiedRoutingTable {
  const slots = {} as Record<RoutingTaskSlot, RoutingTableSlot>;

  for (const slot of ROUTING_TASK_SLOTS) {
    const meta = ROUTING_SLOT_METADATA[slot];
    const candidates: RoutingTableCandidate[] = [];
    const belowStrength: RoutingTableCandidate[] = [];
    let verifiedCount = 0;
    let unverifiedCount = 0;
    let excludedCount = 0;

    for (const entry of entries) {
      const check = evaluateSlotEligibility(entry, slot, policy);
      if (!check.eligible) {
        excludedCount += 1;
        continue;
      }
      const cap = capabilityForSlot(entry, slot);
      const { score, rankScore, estimatedCostUsd } = rankCandidateForSlot(entry, slot, policy, check.verified, cap);
      if (policy.maxExecutionCostUsd !== undefined) {
        if (estimatedCostUsd === null || estimatedCostUsd > policy.maxExecutionCostUsd) {
          excludedCount += 1;
          continue;
        }
      }
      const row: RoutingTableCandidate = {
        modelId: entry.id,
        provider: entry.provider,
        providerModelId: entry.providerModelId,
        displayName: entry.displayName,
        availability: entry.availability,
        verificationStatus: check.verificationStatus,
        verified: check.verified,
        jsonModeSupported: entry.capabilityVerification?.jsonModeOk !== false && entry.metadata.structuredOutput !== false,
        score,
        weakestScore: cap.weakestScore,
        strength: cap.strength,
        inputPerMillion: cap.tokenCost.inputPerMillion,
        outputPerMillion: cap.tokenCost.outputPerMillion,
        tokenCostKnown: cap.tokenCost.known,
        regressionRisk: cap.regressionRisk,
        rankScore,
        estimatedCostUsd,
        latencyMsP50: entry.latencyMsP50,
        isLocal: entry.isLocal,
        reason: check.reason,
      };
      if (!meetsSlotStrength(cap, slot)) {
        belowStrength.push(row);
        continue;
      }
      if (check.verified) verifiedCount += 1;
      else unverifiedCount += 1;
      candidates.push(row);
    }

    let strengthFloorRelaxed = false;
    if (candidates.length === 0 && belowStrength.length > 0) {
      strengthFloorRelaxed = true;
      for (const row of belowStrength) {
        if (row.verified) verifiedCount += 1;
        else unverifiedCount += 1;
        candidates.push({
          ...row,
          reason: `${row.reason} Strength floor relaxed: no model met ${requiredStrengthForSlot(slot)}.`,
        });
      }
    } else {
      excludedCount += belowStrength.length;
    }

    // Strict precedence: verified > unverified, then rankScore desc, then modelId asc for determinism.
    candidates.sort((a, b) =>
      Number(b.verified) - Number(a.verified)
      || b.rankScore - a.rankScore
      || a.modelId.localeCompare(b.modelId));

    const [primary, ...rest] = candidates;
    slots[slot] = {
      slot,
      label: meta.label,
      description: meta.description,
      strengthFloor: requiredStrengthForSlot(slot),
      ...(strengthFloorRelaxed ? { strengthFloorRelaxed: true } : {}),
      ...(primary ? { primary } : {}),
      fallbacks: rest.slice(0, 5),
      verifiedCount,
      unverifiedCount,
      excludedCount,
    };
  }

  return {
    builtAt: now,
    policyPreference: policy.preference,
    slots,
  };
}
