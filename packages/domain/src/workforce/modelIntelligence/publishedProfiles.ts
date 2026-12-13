import {
  CORE_CAPABILITY_DOMAINS,
  type DomainCapabilityRating,
  type ModelCapabilityDomain,
  type ModelMetadata,
  type ModelProviderId,
  type ModelRegistryEntry,
  type ModelRuntimeCapability,
} from './types.js';

/**
 * Versioned published capability baseline catalog.
 * Bump this version whenever baseline scores or family definitions are refreshed
 * so `applyPublishedProfilesToEntries` automatically upgrades stale `published` entries
 * without touching `mcc_benchmark`, `observed_operational`, or manual overrides.
 */
export const PUBLISHED_PROFILE_CATALOG_VERSION = '2026.12.4';

export const PUBLISHED_CATALOG_SOURCE_PREFIX = 'published-catalog:';

export type UtilityModelCategory =
  | 'embedding'
  | 'audio_stt'
  | 'audio_tts'
  | 'realtime_audio'
  | 'music_generation'
  | 'sound_effects'
  | 'voice_studio'
  | 'image_generation'
  | 'moderation'
  | 'video_generation'
  | 'notebooklm_studio'
  | 'legacy_completion';

export type UtilityModelClassification = {
  category: UtilityModelCategory;
  label: string;
  modalities: ModelMetadata['modalities'];
  runtimeCompatibility: ModelRuntimeCapability[];
};

export type CoreCapabilityDomain =
  | 'general_reasoning'
  | 'software_development'
  | 'debugging'
  | 'planning'
  | 'scientific_research'
  | 'evidence_synthesis'
  | 'technical_writing'
  | 'creative_writing'
  | 'structured_extraction'
  | 'tool_use'
  | 'instruction_following'
  | 'long_context'
  | 'multilingual'
  | 'agentic_completion';

const CORE_DOMAIN_KEYS: readonly CoreCapabilityDomain[] = CORE_CAPABILITY_DOMAINS as readonly CoreCapabilityDomain[];

export type CoreDomainScores = Record<CoreCapabilityDomain, number>;

export type PublishedCapabilityProfile = {
  familyKey: string;
  familyLabel: string;
  catalogVersion: string;
  source: string;
  notes: string;
  uncertainty: number;
  scores: CoreDomainScores;
};

type EffortModifier = {
  tag: string;
  reasoningDelta: number;
  codingDelta: number;
  generalDelta: number;
};

const EFFORT_MODIFIERS: Record<string, EffortModifier> = {
  none: { tag: 'none', reasoningDelta: -3, codingDelta: -2, generalDelta: -1 },
  minimal: { tag: 'minimal', reasoningDelta: -3, codingDelta: -2, generalDelta: -1 },
  low: { tag: 'low', reasoningDelta: -2, codingDelta: -2, generalDelta: -1 },
  fast: { tag: 'fast', reasoningDelta: -1, codingDelta: -1, generalDelta: 0 },
  medium: { tag: 'medium', reasoningDelta: 0, codingDelta: 0, generalDelta: 0 },
  high: { tag: 'high', reasoningDelta: 1, codingDelta: 1, generalDelta: 0 },
  xhigh: { tag: 'xhigh', reasoningDelta: 2, codingDelta: 2, generalDelta: 1 },
  max: { tag: 'max', reasoningDelta: 2, codingDelta: 2, generalDelta: 1 },
};

const REASONING_DOMAINS = new Set<string>([
  'general_reasoning',
  'planning',
  'scientific_research',
  'evidence_synthesis',
]);

const CODING_DOMAINS = new Set<string>([
  'software_development',
  'debugging',
  'agentic_completion',
  'tool_use',
]);

function stripProviderPrefix(rawId: string): string {
  const trimmed = rawId.trim().toLowerCase();
  const withoutModels = trimmed.startsWith('models/') ? trimmed.slice('models/'.length) : trimmed;
  const slashIdx = withoutModels.lastIndexOf('/');
  return slashIdx >= 0 ? withoutModels.slice(slashIdx + 1) : withoutModels;
}

/**
 * Specialised non-chat variant tokens that must NEVER prefix-match onto base chat families
 * (such as `gemini-2.5-flash` or `gpt-4o`) for published capability profiles or reference pricing.
 */
const SPECIALISED_NON_CHAT_VARIANT_RE =
  /(?:^|-)(?:native-audio|audio|realtime|live|tts|transcribe|image|search-preview|embeddings?|moderation)(?:[.-]|$)/i;

export function isSpecialisedNonChatVariant(providerModelId: string): boolean {
  const bare = stripProviderPrefix(providerModelId).split(':')[0] ?? '';
  if (!bare) return false;
  return SPECIALISED_NON_CHAT_VARIANT_RE.test(bare);
}

/**
 * Classify non-chat utility models (embeddings, realtime/audio, STT/TTS, image/video generation,
 * moderation, legacy/non-tool-loop completions) so they receive accurate runtimes and are never
 * given fabricated chat-reasoning scores or `openai_compatible`/`tool_loop` compatibility.
 */
export function classifyNonChatUtilityModel(
  providerModelId: string,
  provider?: ModelProviderId,
): UtilityModelClassification | undefined {
  const bare = stripProviderPrefix(providerModelId).split(':')[0] ?? '';
  if (!bare) return undefined;

  // 1. Embeddings
  if (
    /^text-embedding-/.test(bare)
    || /^embedding-/.test(bare)
    || /^gemini-embedding/.test(bare)
    || /^nomic-embed/.test(bare)
    || /^mxbai-embed/.test(bare)
    || /^bge-/.test(bare)
    || /^e5-/.test(bare)
    || /^jina-embeddings/.test(bare)
    || /embedding/.test(bare)
  ) {
    return {
      category: 'embedding',
      label: 'Embeddings',
      modalities: { textIn: true, textOut: false },
      runtimeCompatibility: ['embedding'],
    };
  }

  // 2. Speech-to-Text (STT) — OpenAI Whisper/Transcribe, Gemini Transcribe, ElevenLabs Scribe
  if (
    /^whisper(?:[.-]|$)/.test(bare)
    || /(?:^|-)transcribe(?:[.-]|$)/.test(bare)
    || /^scribe(?:[_.-]|$)/.test(bare)
  ) {
    return {
      category: 'audio_stt',
      label: 'Speech-to-Text',
      modalities: { textIn: false, textOut: true, audio: true },
      runtimeCompatibility: ['audio_transcription'],
    };
  }

  // 3. Music Generation — Google Lyria, ElevenLabs Music
  if (
    /^lyria(?:[.-]|$)/.test(bare)
    || /^eleven_music(?:[_.-]|$)/.test(bare)
  ) {
    return {
      category: 'music_generation',
      label: 'Music Generation',
      modalities: { textIn: true, textOut: false, audio: true },
      runtimeCompatibility: ['music_generation'],
    };
  }

  // 3b. Sound Effects Generation — ElevenLabs Sound Effects
  if (/^eleven_sound_effects(?:[_.-]|$)/.test(bare)) {
    return {
      category: 'sound_effects',
      label: 'Sound Effects',
      modalities: { textIn: true, textOut: false, audio: true },
      runtimeCompatibility: ['sound_effects'],
    };
  }

  // 3c. Voice Studio — ElevenLabs Speech-to-Speech, Audio Isolation, Voice Design/Cloning, Dubbing
  if (/^eleven_(?:english|multilingual)_sts(?:[_.-]|$)/.test(bare)) {
    return {
      category: 'voice_studio',
      label: 'Voice Transformation (STS)',
      modalities: { textIn: false, textOut: false, audio: true },
      runtimeCompatibility: ['voice_transformation'],
    };
  }
  if (/^eleven_audio_isolation(?:[_.-]|$)/.test(bare)) {
    return {
      category: 'voice_studio',
      label: 'Audio Isolation',
      modalities: { textIn: false, textOut: false, audio: true },
      runtimeCompatibility: ['audio_isolation'],
    };
  }
  if (/^eleven_voice_(?:design|clon)/.test(bare)) {
    return {
      category: 'voice_studio',
      label: 'Voice Design & Cloning',
      modalities: { textIn: true, textOut: false, audio: true },
      runtimeCompatibility: ['voice_cloning'],
    };
  }
  if (/^eleven_dubbing(?:[_.-]|$)/.test(bare)) {
    return {
      category: 'voice_studio',
      label: 'Dubbing & Translation',
      modalities: { textIn: true, textOut: false, audio: true },
      runtimeCompatibility: ['dubbing'],
    };
  }
  if (/^eleven_conversational_ai(?:[_.-]|$)/.test(bare)) {
    return {
      category: 'realtime_audio',
      label: 'Realtime Voice Agent',
      modalities: { textIn: true, textOut: true, audio: true },
      runtimeCompatibility: ['realtime_audio'],
    };
  }

  // 3d. Text-to-Speech (TTS) — OpenAI TTS, Gemini TTS, ElevenLabs TTS
  if (
    /^tts(?:[.-]|$)/.test(bare)
    || /-tts(?:[.-]|$)/.test(bare)
    || /^eleven_(?:v\d|multilingual_v|flash_v|turbo_v|monolingual_v)/.test(bare)
  ) {
    return {
      category: 'audio_tts',
      label: 'Text-to-Speech',
      modalities: { textIn: true, textOut: false, audio: true },
      runtimeCompatibility: ['tts'],
    };
  }

  // 4. Image generation (dedicated endpoints + Gemini image-generation & Nano Banana variants)
  if (
    /^dall-e(?:[.-]|$)/.test(bare)
    || /^gpt-image(?:[.-]|$)/.test(bare)
    || /^imagen(?:[.-]|$)/.test(bare)
    || /^gemini[^/]*-image/.test(bare)
    || /-image-(?:generation|preview)(?:[.-]|$)/.test(bare)
    || /^(?:gemini-)?nano-banana(?:[.-]|$)/.test(bare)
    || /^flux(?:[.-]|$)/.test(bare)
    || /^sdxl(?:[.-]|$)/.test(bare)
    || /^stable-diffusion/.test(bare)
    || /^midjourney(?:[.-]|$)/.test(bare)
  ) {
    return {
      category: 'image_generation',
      label: 'Image Generation',
      modalities: { textIn: true, textOut: false, imageOut: true },
      runtimeCompatibility: ['image_generation'],
    };
  }

  // 5. Video / World generation
  if (
    /^sora(?:[.-]|$)/.test(bare)
    || /^veo(?:[.-]|$)/.test(bare)
    || /^genie(?:[.-]|$)/.test(bare)
  ) {
    return {
      category: 'video_generation',
      label: 'Video Generation',
      modalities: { textIn: true, textOut: false },
      runtimeCompatibility: ['video_generation'],
    };
  }

  // 5b. Google NotebookLM / Gemini Notebook Studio
  if (/^notebooklm(?:[.-]|$)/.test(bare)) {
    return {
      category: 'notebooklm_studio',
      label: 'NotebookLM Studio',
      modalities: { textIn: true, textOut: true, imageOut: true, audio: true },
      runtimeCompatibility: ['notebooklm_studio'],
    };
  }

  // 6. Audio / Realtime / Live (bidiGenerateContent, WebSocket realtime, native-audio)
  if (
    /-native-audio/.test(bare)
    || /(?:^|-)audio(?:[.-]|$)/.test(bare)
    || /(?:^|-)realtime(?:[.-]|$)/.test(bare)
    || /(?:^|-)live(?:[.-]|$)/.test(bare)
  ) {
    return {
      category: 'realtime_audio',
      label: 'Realtime Audio',
      modalities: { textIn: true, textOut: false, audio: true },
      runtimeCompatibility: ['realtime_audio'],
    };
  }

  // 7. Moderation
  if (
    /^omni-moderation/.test(bare)
    || /^text-moderation/.test(bare)
    || /^moderation(?:[.-]|$)/.test(bare)
  ) {
    return {
      category: 'moderation',
      label: 'Moderation',
      modalities: { textIn: true, textOut: false },
      runtimeCompatibility: ['moderation'],
    };
  }

  // 8. Legacy completions, AQA, search-preview, and cloud Gemma (rejects json_object / tool calling on Gemini API)
  if (
    /^(?:text-)?(?:babbage|davinci|curie|ada)(?:[.-]|$)/.test(bare)
    || /^code-davinci(?:[.-]|$)/.test(bare)
    || /^aqa(?:[.-]|$)/.test(bare)
    || /-search-preview(?:[.-]|$)/.test(bare)
    || (provider !== 'lm_studio' && /^gemma(?:[.-]|$)/.test(bare))
  ) {
    return {
      category: 'legacy_completion',
      label: 'Legacy / Non-Tool-Loop',
      modalities: { textIn: true, textOut: true },
      runtimeCompatibility: [],
    };
  }

  return undefined;
}

export function isNonChatUtilityModel(providerModelId: string, provider?: ModelProviderId): boolean {
  return classifyNonChatUtilityModel(providerModelId, provider) !== undefined;
}

type FamilyTemplate = {
  familyKey: string;
  familyLabel: string;
  uncertainty: number;
  notes: string;
  match: (normId: string, provider?: ModelProviderId) => boolean;
  scores: CoreDomainScores;
};

function makeScores(s: CoreDomainScores): CoreDomainScores {
  return s;
}

/**
 * Ordered from most specific to most general so mini/nano/flash/coder/size variants
 * match before their parent family prefixes.
 */
const PUBLISHED_FAMILY_TEMPLATES: readonly FamilyTemplate[] = [
  // --- OpenAI GPT-6 / GPT-5 series ---
  {
    familyKey: 'gpt-6',
    familyLabel: 'OpenAI GPT-6 Frontier',
    uncertainty: 9,
    notes: 'Published baseline for GPT-6 frontier reasoning and agentic coding series.',
    match: (id) => /^gpt-6(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 96, software_development: 95, debugging: 95, planning: 95,
      scientific_research: 95, evidence_synthesis: 93, technical_writing: 92, creative_writing: 90,
      structured_extraction: 95, tool_use: 95, instruction_following: 95, long_context: 92,
      multilingual: 93, agentic_completion: 95,
    }),
  },
  {
    familyKey: 'gpt-5-nano',
    familyLabel: 'OpenAI GPT-5 Nano',
    uncertainty: 9,
    notes: 'Published baseline for GPT-5 Nano ultra-low-cost high-throughput tasks.',
    match: (id) => /^gpt-5(?:\.\d+)?-nano(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 78, software_development: 76, debugging: 74, planning: 74,
      scientific_research: 72, evidence_synthesis: 76, technical_writing: 78, creative_writing: 74,
      structured_extraction: 88, tool_use: 84, instruction_following: 85, long_context: 80,
      multilingual: 80, agentic_completion: 76,
    }),
  },
  {
    familyKey: 'gpt-5-mini',
    familyLabel: 'OpenAI GPT-5 Mini',
    uncertainty: 8,
    notes: 'Published baseline for GPT-5 Mini balanced cost/capability workloads.',
    match: (id) => /^gpt-5(?:\.\d+)?-mini(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 86, software_development: 85, debugging: 84, planning: 84,
      scientific_research: 82, evidence_synthesis: 84, technical_writing: 84, creative_writing: 81,
      structured_extraction: 92, tool_use: 90, instruction_following: 90, long_context: 86,
      multilingual: 85, agentic_completion: 86,
    }),
  },
  {
    familyKey: 'gpt-5.6',
    familyLabel: 'OpenAI GPT-5.6',
    uncertainty: 8,
    notes: 'Published baseline for GPT-5.6 flagship reasoning, coding, and agentic workflows.',
    match: (id) => /^gpt-5\.6(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 95, software_development: 95, debugging: 94, planning: 94,
      scientific_research: 94, evidence_synthesis: 92, technical_writing: 91, creative_writing: 89,
      structured_extraction: 95, tool_use: 95, instruction_following: 94, long_context: 91,
      multilingual: 92, agentic_completion: 95,
    }),
  },
  {
    familyKey: 'gpt-5.4',
    familyLabel: 'OpenAI GPT-5.4',
    uncertainty: 8,
    notes: 'Published baseline for GPT-5.4 flagship reasoning and software engineering.',
    match: (id) => /^gpt-5\.4(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 94, software_development: 94, debugging: 93, planning: 93,
      scientific_research: 93, evidence_synthesis: 91, technical_writing: 91, creative_writing: 88,
      structured_extraction: 94, tool_use: 94, instruction_following: 94, long_context: 90,
      multilingual: 91, agentic_completion: 94,
    }),
  },
  {
    familyKey: 'gpt-5.2',
    familyLabel: 'OpenAI GPT-5.2',
    uncertainty: 8,
    notes: 'Published baseline for GPT-5.2 general and coding flagship series.',
    match: (id) => /^gpt-5\.2(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 93, software_development: 93, debugging: 92, planning: 92,
      scientific_research: 92, evidence_synthesis: 90, technical_writing: 90, creative_writing: 87,
      structured_extraction: 94, tool_use: 93, instruction_following: 93, long_context: 89,
      multilingual: 90, agentic_completion: 93,
    }),
  },
  {
    familyKey: 'gpt-5',
    familyLabel: 'OpenAI GPT-5',
    uncertainty: 8,
    notes: 'Published baseline for GPT-5 flagship general and agentic reasoning series.',
    match: (id) => /^gpt-5(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 92, software_development: 92, debugging: 91, planning: 91,
      scientific_research: 91, evidence_synthesis: 89, technical_writing: 89, creative_writing: 87,
      structured_extraction: 93, tool_use: 93, instruction_following: 92, long_context: 89,
      multilingual: 90, agentic_completion: 92,
    }),
  },

  // --- OpenAI o-series reasoning models ---
  {
    familyKey: 'o4-mini',
    familyLabel: 'OpenAI o4-mini',
    uncertainty: 8,
    notes: 'Published baseline for o4-mini fast STEM, coding, and tool-using reasoning.',
    match: (id) => /^o4-mini(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 90, software_development: 89, debugging: 89, planning: 88,
      scientific_research: 89, evidence_synthesis: 85, technical_writing: 82, creative_writing: 76,
      structured_extraction: 90, tool_use: 90, instruction_following: 89, long_context: 84,
      multilingual: 84, agentic_completion: 88,
    }),
  },
  {
    familyKey: 'o3-mini',
    familyLabel: 'OpenAI o3-mini',
    uncertainty: 8,
    notes: 'Published baseline for o3-mini cost-efficient reasoning and coding.',
    match: (id) => /^o3-mini(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 87, software_development: 86, debugging: 86, planning: 85,
      scientific_research: 86, evidence_synthesis: 82, technical_writing: 79, creative_writing: 72,
      structured_extraction: 88, tool_use: 85, instruction_following: 86, long_context: 81,
      multilingual: 80, agentic_completion: 83,
    }),
  },
  {
    familyKey: 'o3',
    familyLabel: 'OpenAI o3',
    uncertainty: 8,
    notes: 'Published baseline for o3 deep multi-step reasoning, science, and debugging.',
    match: (id) => /^o3(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 94, software_development: 92, debugging: 93, planning: 93,
      scientific_research: 94, evidence_synthesis: 90, technical_writing: 86, creative_writing: 80,
      structured_extraction: 92, tool_use: 92, instruction_following: 91, long_context: 87,
      multilingual: 88, agentic_completion: 91,
    }),
  },
  {
    familyKey: 'o1-mini',
    familyLabel: 'OpenAI o1-mini',
    uncertainty: 9,
    notes: 'Published baseline for o1-mini compact reasoning.',
    match: (id) => /^o1-mini(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 82, software_development: 81, debugging: 80, planning: 79,
      scientific_research: 81, evidence_synthesis: 76, technical_writing: 74, creative_writing: 68,
      structured_extraction: 80, tool_use: 72, instruction_following: 80, long_context: 75,
      multilingual: 76, agentic_completion: 74,
    }),
  },
  {
    familyKey: 'o1',
    familyLabel: 'OpenAI o1',
    uncertainty: 9,
    notes: 'Published baseline for o1 deep reasoning series.',
    match: (id) => /^o1(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 90, software_development: 87, debugging: 88, planning: 89,
      scientific_research: 90, evidence_synthesis: 86, technical_writing: 83, creative_writing: 77,
      structured_extraction: 88, tool_use: 84, instruction_following: 87, long_context: 82,
      multilingual: 84, agentic_completion: 84,
    }),
  },

  // --- OpenAI GPT-4.1 / GPT-4o / GPT-4 / GPT-3.5 ---
  {
    familyKey: 'gpt-4.1-nano',
    familyLabel: 'OpenAI GPT-4.1 Nano',
    uncertainty: 9,
    notes: 'Published baseline for GPT-4.1 Nano fast extraction and classification.',
    match: (id) => /^gpt-4\.1-nano(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 74, software_development: 73, debugging: 71, planning: 70,
      scientific_research: 68, evidence_synthesis: 73, technical_writing: 75, creative_writing: 72,
      structured_extraction: 86, tool_use: 82, instruction_following: 83, long_context: 84,
      multilingual: 78, agentic_completion: 73,
    }),
  },
  {
    familyKey: 'gpt-4.1-mini',
    familyLabel: 'OpenAI GPT-4.1 Mini',
    uncertainty: 8,
    notes: 'Published baseline for GPT-4.1 Mini long-context coding and tool use.',
    match: (id) => /^gpt-4\.1-mini(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 83, software_development: 84, debugging: 82, planning: 81,
      scientific_research: 79, evidence_synthesis: 82, technical_writing: 83, creative_writing: 80,
      structured_extraction: 90, tool_use: 88, instruction_following: 89, long_context: 90,
      multilingual: 84, agentic_completion: 84,
    }),
  },
  {
    familyKey: 'gpt-4.1',
    familyLabel: 'OpenAI GPT-4.1',
    uncertainty: 8,
    notes: 'Published baseline for GPT-4.1 long-context instruction following and coding.',
    match: (id) => /^gpt-4\.1(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 88, software_development: 89, debugging: 88, planning: 87,
      scientific_research: 85, evidence_synthesis: 87, technical_writing: 88, creative_writing: 85,
      structured_extraction: 93, tool_use: 92, instruction_following: 92, long_context: 93,
      multilingual: 88, agentic_completion: 89,
    }),
  },
  {
    familyKey: 'gpt-4o-mini',
    familyLabel: 'OpenAI GPT-4o Mini',
    uncertainty: 8,
    notes: 'Published baseline for GPT-4o Mini low-cost general and structured tasks.',
    match: (id) => /^gpt-4o-mini(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 77, software_development: 74, debugging: 72, planning: 73,
      scientific_research: 72, evidence_synthesis: 76, technical_writing: 79, creative_writing: 77,
      structured_extraction: 87, tool_use: 84, instruction_following: 84, long_context: 78,
      multilingual: 81, agentic_completion: 74,
    }),
  },
  {
    familyKey: 'gpt-4o',
    familyLabel: 'OpenAI GPT-4o',
    uncertainty: 8,
    notes: 'Published baseline for GPT-4o multimodal general-purpose assistant.',
    match: (id) => /^(?:chatgpt-)?gpt-4o(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 85, software_development: 83, debugging: 82, planning: 83,
      scientific_research: 82, evidence_synthesis: 84, technical_writing: 86, creative_writing: 86,
      structured_extraction: 91, tool_use: 89, instruction_following: 88, long_context: 82,
      multilingual: 87, agentic_completion: 83,
    }),
  },
  {
    familyKey: 'codex-mini',
    familyLabel: 'OpenAI Codex Mini',
    uncertainty: 9,
    notes: 'Published baseline for Codex Mini CLI coding agent model.',
    match: (id) => /^codex-mini(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 83, software_development: 88, debugging: 87, planning: 82,
      scientific_research: 76, evidence_synthesis: 78, technical_writing: 80, creative_writing: 70,
      structured_extraction: 86, tool_use: 88, instruction_following: 87, long_context: 82,
      multilingual: 78, agentic_completion: 88,
    }),
  },
  {
    familyKey: 'gpt-4',
    familyLabel: 'OpenAI GPT-4',
    uncertainty: 9,
    notes: 'Published baseline for GPT-4 / GPT-4 Turbo legacy flagship series.',
    match: (id) => /^gpt-4(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 82, software_development: 79, debugging: 78, planning: 80,
      scientific_research: 79, evidence_synthesis: 81, technical_writing: 84, creative_writing: 82,
      structured_extraction: 86, tool_use: 84, instruction_following: 84, long_context: 76,
      multilingual: 83, agentic_completion: 78,
    }),
  },
  {
    familyKey: 'gpt-3.5',
    familyLabel: 'OpenAI GPT-3.5 Turbo',
    uncertainty: 10,
    notes: 'Published baseline for legacy GPT-3.5 Turbo.',
    match: (id) => /^gpt-3\.5(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 64, software_development: 60, debugging: 58, planning: 60,
      scientific_research: 58, evidence_synthesis: 63, technical_writing: 68, creative_writing: 67,
      structured_extraction: 74, tool_use: 68, instruction_following: 70, long_context: 55,
      multilingual: 68, agentic_completion: 56,
    }),
  },

  // --- Anthropic Claude 5 / Fable / 4 / 3.7 / 3.5 / 3 series ---
  {
    familyKey: 'claude-opus-5',
    familyLabel: 'Anthropic Claude Opus 5',
    uncertainty: 8,
    notes: 'Published baseline for Claude Opus 5 frontier reasoning, writing, and agentic engineering.',
    match: (id) => /^claude-(?:opus-5|5-opus)(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 96, software_development: 96, debugging: 95, planning: 96,
      scientific_research: 95, evidence_synthesis: 95, technical_writing: 96, creative_writing: 95,
      structured_extraction: 94, tool_use: 95, instruction_following: 96, long_context: 93,
      multilingual: 93, agentic_completion: 96,
    }),
  },
  {
    familyKey: 'claude-sonnet-5',
    familyLabel: 'Anthropic Claude Sonnet 5',
    uncertainty: 8,
    notes: 'Published baseline for Claude Sonnet 5 high-velocity coding and reasoning.',
    match: (id) => /^claude-(?:sonnet-5|5-sonnet)(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 93, software_development: 95, debugging: 94, planning: 93,
      scientific_research: 91, evidence_synthesis: 92, technical_writing: 93, creative_writing: 91,
      structured_extraction: 93, tool_use: 94, instruction_following: 94, long_context: 92,
      multilingual: 91, agentic_completion: 95,
    }),
  },
  {
    familyKey: 'claude-fable',
    familyLabel: 'Anthropic Claude Fable',
    uncertainty: 9,
    notes: 'Published baseline for Claude Fable long-form synthesis, creative, and reasoning tasks.',
    match: (id) => /^claude-fable(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 92, software_development: 90, debugging: 89, planning: 91,
      scientific_research: 90, evidence_synthesis: 93, technical_writing: 95, creative_writing: 96,
      structured_extraction: 91, tool_use: 90, instruction_following: 93, long_context: 92,
      multilingual: 91, agentic_completion: 90,
    }),
  },
  {
    familyKey: 'claude-opus-4',
    familyLabel: 'Anthropic Claude Opus 4',
    uncertainty: 8,
    notes: 'Published baseline for Claude Opus 4 / 4.5 / 4.6 flagship coding and deep reasoning.',
    match: (id) => /^claude-(?:opus-4|4-opus)(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 94, software_development: 95, debugging: 94, planning: 94,
      scientific_research: 93, evidence_synthesis: 93, technical_writing: 94, creative_writing: 93,
      structured_extraction: 93, tool_use: 94, instruction_following: 95, long_context: 91,
      multilingual: 91, agentic_completion: 95,
    }),
  },
  {
    familyKey: 'claude-sonnet-4',
    familyLabel: 'Anthropic Claude Sonnet 4',
    uncertainty: 8,
    notes: 'Published baseline for Claude Sonnet 4 / 4.5 / 4.6 balanced software engineering flagship.',
    match: (id) => /^claude-(?:sonnet-4|4-sonnet)(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 91, software_development: 93, debugging: 92, planning: 91,
      scientific_research: 89, evidence_synthesis: 90, technical_writing: 92, creative_writing: 90,
      structured_extraction: 92, tool_use: 93, instruction_following: 93, long_context: 90,
      multilingual: 89, agentic_completion: 93,
    }),
  },
  {
    familyKey: 'claude-haiku-4',
    familyLabel: 'Anthropic Claude Haiku 4',
    uncertainty: 8,
    notes: 'Published baseline for Claude Haiku 4 / 4.5 fast, cost-efficient tool and coding tasks.',
    match: (id) => /^claude-(?:haiku-4|4-haiku)(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 84, software_development: 85, debugging: 83, planning: 82,
      scientific_research: 80, evidence_synthesis: 83, technical_writing: 85, creative_writing: 82,
      structured_extraction: 90, tool_use: 89, instruction_following: 89, long_context: 86,
      multilingual: 84, agentic_completion: 85,
    }),
  },
  {
    familyKey: 'claude-3-7-sonnet',
    familyLabel: 'Anthropic Claude 3.7 Sonnet',
    uncertainty: 8,
    notes: 'Published baseline for Claude 3.7 Sonnet hybrid reasoning and software development.',
    match: (id) => /^claude-3[.-]7-sonnet(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 89, software_development: 91, debugging: 90, planning: 89,
      scientific_research: 87, evidence_synthesis: 88, technical_writing: 90, creative_writing: 89,
      structured_extraction: 91, tool_use: 91, instruction_following: 91, long_context: 87,
      multilingual: 87, agentic_completion: 90,
    }),
  },
  {
    familyKey: 'claude-3-5-sonnet',
    familyLabel: 'Anthropic Claude 3.5 Sonnet',
    uncertainty: 8,
    notes: 'Published baseline for Claude 3.5 Sonnet coding, writing, and tool use.',
    match: (id) => /^claude-3[.-]5-sonnet(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 87, software_development: 89, debugging: 88, planning: 86,
      scientific_research: 84, evidence_synthesis: 86, technical_writing: 89, creative_writing: 88,
      structured_extraction: 90, tool_use: 90, instruction_following: 89, long_context: 85,
      multilingual: 86, agentic_completion: 88,
    }),
  },
  {
    familyKey: 'claude-3-5-haiku',
    familyLabel: 'Anthropic Claude 3.5 Haiku',
    uncertainty: 8,
    notes: 'Published baseline for Claude 3.5 Haiku fast extraction and routine coding.',
    match: (id) => /^claude-3[.-]5-haiku(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 78, software_development: 79, debugging: 76, planning: 76,
      scientific_research: 74, evidence_synthesis: 78, technical_writing: 81, creative_writing: 78,
      structured_extraction: 87, tool_use: 85, instruction_following: 85, long_context: 80,
      multilingual: 80, agentic_completion: 78,
    }),
  },
  {
    familyKey: 'claude-3-opus',
    familyLabel: 'Anthropic Claude 3 Opus',
    uncertainty: 9,
    notes: 'Published baseline for Claude 3 Opus legacy flagship.',
    match: (id) => /^claude-3-opus(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 84, software_development: 81, debugging: 80, planning: 83,
      scientific_research: 83, evidence_synthesis: 85, technical_writing: 88, creative_writing: 89,
      structured_extraction: 85, tool_use: 82, instruction_following: 85, long_context: 83,
      multilingual: 84, agentic_completion: 80,
    }),
  },
  {
    familyKey: 'claude-3-haiku',
    familyLabel: 'Anthropic Claude 3 Haiku',
    uncertainty: 9,
    notes: 'Published baseline for Claude 3 Haiku compact assistant.',
    match: (id) => /^claude-3-(?:haiku|sonnet)(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 73, software_development: 70, debugging: 68, planning: 70,
      scientific_research: 68, evidence_synthesis: 73, technical_writing: 76, creative_writing: 74,
      structured_extraction: 82, tool_use: 78, instruction_following: 79, long_context: 76,
      multilingual: 76, agentic_completion: 70,
    }),
  },

  // --- Google Gemini 4 / 3 / 2.5 / 2.0 / 1.5 ---
  {
    familyKey: 'gemini-4-neon',
    familyLabel: 'Google Gemini 4 Neon',
    uncertainty: 8,
    notes: 'Published baseline for Gemini 4 Neon flagship reasoning, long-context, and coding.',
    match: (id) => /^gemini-4(?:-neon)?(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 94, software_development: 93, debugging: 92, planning: 93,
      scientific_research: 94, evidence_synthesis: 93, technical_writing: 91, creative_writing: 89,
      structured_extraction: 94, tool_use: 93, instruction_following: 93, long_context: 96,
      multilingual: 94, agentic_completion: 93,
    }),
  },
  {
    familyKey: 'gemini-3-flash',
    familyLabel: 'Google Gemini 3 Flash',
    uncertainty: 8,
    notes: 'Published baseline for Gemini 3 Flash high-throughput long-context workloads.',
    match: (id) => /^gemini-3(?:\.\d+)?-flash(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 86, software_development: 85, debugging: 83, planning: 84,
      scientific_research: 84, evidence_synthesis: 85, technical_writing: 84, creative_writing: 82,
      structured_extraction: 91, tool_use: 88, instruction_following: 88, long_context: 93,
      multilingual: 89, agentic_completion: 85,
    }),
  },
  {
    familyKey: 'gemini-3',
    familyLabel: 'Google Gemini 3 Pro',
    uncertainty: 8,
    notes: 'Published baseline for Gemini 3 Pro multimodal reasoning and synthesis.',
    match: (id) => /^gemini-3(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 92, software_development: 91, debugging: 90, planning: 91,
      scientific_research: 92, evidence_synthesis: 91, technical_writing: 89, creative_writing: 87,
      structured_extraction: 93, tool_use: 91, instruction_following: 91, long_context: 95,
      multilingual: 92, agentic_completion: 90,
    }),
  },
  {
    familyKey: 'gemini-2.5-pro',
    familyLabel: 'Google Gemini 2.5 Pro',
    uncertainty: 8,
    notes: 'Published baseline for Gemini 2.5 Pro deep reasoning and 1M-token synthesis.',
    match: (id) => /^gemini-2\.5-pro(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 91, software_development: 90, debugging: 89, planning: 90,
      scientific_research: 91, evidence_synthesis: 90, technical_writing: 88, creative_writing: 86,
      structured_extraction: 92, tool_use: 90, instruction_following: 90, long_context: 95,
      multilingual: 91, agentic_completion: 89,
    }),
  },
  {
    familyKey: 'gemini-2.5-flash-lite',
    familyLabel: 'Google Gemini 2.5 Flash-Lite',
    uncertainty: 9,
    notes: 'Published baseline for Gemini 2.5 Flash-Lite ultra-low-cost extraction and triage.',
    match: (id) => /^gemini-2\.5-flash-lite(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 76, software_development: 74, debugging: 72, planning: 73,
      scientific_research: 73, evidence_synthesis: 76, technical_writing: 76, creative_writing: 74,
      structured_extraction: 86, tool_use: 82, instruction_following: 83, long_context: 88,
      multilingual: 83, agentic_completion: 74,
    }),
  },
  {
    familyKey: 'gemini-2.5-flash',
    familyLabel: 'Google Gemini 2.5 Flash',
    uncertainty: 8,
    notes: 'Published baseline for Gemini 2.5 Flash fast reasoning and long-context extraction.',
    match: (id) => /^gemini-2\.5-flash(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 84, software_development: 82, debugging: 80, planning: 82,
      scientific_research: 82, evidence_synthesis: 84, technical_writing: 83, creative_writing: 81,
      structured_extraction: 90, tool_use: 87, instruction_following: 87, long_context: 92,
      multilingual: 88, agentic_completion: 82,
    }),
  },
  {
    familyKey: 'gemini-2.0',
    familyLabel: 'Google Gemini 2.0',
    uncertainty: 9,
    notes: 'Published baseline for Gemini 2.0 Flash / Pro multimodal series.',
    match: (id) => /^gemini-2\.0(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 80, software_development: 78, debugging: 76, planning: 78,
      scientific_research: 78, evidence_synthesis: 80, technical_writing: 80, creative_writing: 78,
      structured_extraction: 87, tool_use: 84, instruction_following: 84, long_context: 90,
      multilingual: 86, agentic_completion: 78,
    }),
  },
  {
    familyKey: 'gemini-1.5',
    familyLabel: 'Google Gemini 1.5',
    uncertainty: 9,
    notes: 'Published baseline for Gemini 1.5 Pro / Flash long-context series.',
    match: (id) => /^gemini-1\.5(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 78, software_development: 75, debugging: 73, planning: 75,
      scientific_research: 76, evidence_synthesis: 79, technical_writing: 79, creative_writing: 77,
      structured_extraction: 84, tool_use: 80, instruction_following: 81, long_context: 91,
      multilingual: 84, agentic_completion: 74,
    }),
  },

  // --- Cursor CLI native models ---
  {
    familyKey: 'composer-2.5',
    familyLabel: 'Cursor Composer 2.5',
    uncertainty: 9,
    notes: 'Published baseline for Cursor Composer 2.5 agentic software engineering.',
    match: (id) => /^composer-2\.5(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 86, software_development: 91, debugging: 90, planning: 87,
      scientific_research: 78, evidence_synthesis: 82, technical_writing: 84, creative_writing: 76,
      structured_extraction: 88, tool_use: 92, instruction_following: 90, long_context: 86,
      multilingual: 82, agentic_completion: 92,
    }),
  },
  {
    familyKey: 'composer',
    familyLabel: 'Cursor Composer',
    uncertainty: 9,
    notes: 'Published baseline for Cursor Composer coding agent series.',
    match: (id) => /^composer(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 82, software_development: 87, debugging: 86, planning: 83,
      scientific_research: 74, evidence_synthesis: 78, technical_writing: 80, creative_writing: 73,
      structured_extraction: 85, tool_use: 89, instruction_following: 86, long_context: 82,
      multilingual: 79, agentic_completion: 88,
    }),
  },
  {
    familyKey: 'cursor-auto',
    familyLabel: 'Cursor Auto Router',
    uncertainty: 12,
    notes: 'Published baseline for Cursor Auto dynamic router (higher uncertainty due to dynamic model selection).',
    match: (id, provider) => id === 'auto' && (provider === 'cursor' || provider === undefined),
    scores: makeScores({
      general_reasoning: 82, software_development: 83, debugging: 82, planning: 81,
      scientific_research: 78, evidence_synthesis: 80, technical_writing: 81, creative_writing: 77,
      structured_extraction: 84, tool_use: 84, instruction_following: 84, long_context: 82,
      multilingual: 81, agentic_completion: 83,
    }),
  },
  {
    familyKey: 'muse-wonder',
    familyLabel: 'Muse Wonder',
    uncertainty: 10,
    notes: 'Published baseline for Muse Wonder general and coding series.',
    match: (id) => /^muse-wonder(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 88, software_development: 87, debugging: 86, planning: 87,
      scientific_research: 85, evidence_synthesis: 86, technical_writing: 88, creative_writing: 89,
      structured_extraction: 88, tool_use: 88, instruction_following: 89, long_context: 86,
      multilingual: 86, agentic_completion: 87,
    }),
  },

  // --- xAI / Grok ---
  {
    familyKey: 'grok-4',
    familyLabel: 'xAI Grok 4',
    uncertainty: 8,
    notes: 'Published baseline for xAI Grok 4 / 4.6 / 4.7 flagship reasoning and coding.',
    match: (id) => /^(?:cursor-)?grok-4(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 93, software_development: 92, debugging: 91, planning: 91,
      scientific_research: 92, evidence_synthesis: 89, technical_writing: 88, creative_writing: 87,
      structured_extraction: 92, tool_use: 92, instruction_following: 91, long_context: 89,
      multilingual: 88, agentic_completion: 91,
    }),
  },
  {
    familyKey: 'grok-3-mini',
    familyLabel: 'xAI Grok 3 Mini',
    uncertainty: 9,
    notes: 'Published baseline for xAI Grok 3 Mini cost-efficient reasoning.',
    match: (id) => /^grok-3-mini(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 84, software_development: 82, debugging: 81, planning: 81,
      scientific_research: 82, evidence_synthesis: 79, technical_writing: 79, creative_writing: 77,
      structured_extraction: 85, tool_use: 83, instruction_following: 84, long_context: 80,
      multilingual: 80, agentic_completion: 81,
    }),
  },
  {
    familyKey: 'grok-3',
    familyLabel: 'xAI Grok 3',
    uncertainty: 9,
    notes: 'Published baseline for xAI Grok 3 reasoning and coding.',
    match: (id) => /^grok-3(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 89, software_development: 87, debugging: 86, planning: 87,
      scientific_research: 88, evidence_synthesis: 85, technical_writing: 85, creative_writing: 84,
      structured_extraction: 88, tool_use: 87, instruction_following: 87, long_context: 85,
      multilingual: 85, agentic_completion: 86,
    }),
  },
  {
    familyKey: 'grok-2',
    familyLabel: 'xAI Grok 2',
    uncertainty: 10,
    notes: 'Published baseline for xAI Grok 2 general chat.',
    match: (id) => /^grok-2(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 81, software_development: 78, debugging: 77, planning: 78,
      scientific_research: 77, evidence_synthesis: 79, technical_writing: 80, creative_writing: 80,
      structured_extraction: 83, tool_use: 80, instruction_following: 81, long_context: 78,
      multilingual: 80, agentic_completion: 77,
    }),
  },

  // --- DeepSeek ---
  {
    familyKey: 'deepseek-r1',
    familyLabel: 'DeepSeek R1',
    uncertainty: 8,
    notes: 'Published baseline for DeepSeek R1 / Reasoner chain-of-thought reasoning.',
    match: (id) => /^deepseek-(?:r1|reasoner)(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 91, software_development: 89, debugging: 89, planning: 89,
      scientific_research: 91, evidence_synthesis: 86, technical_writing: 84, creative_writing: 80,
      structured_extraction: 87, tool_use: 82, instruction_following: 86, long_context: 83,
      multilingual: 88, agentic_completion: 84,
    }),
  },
  {
    familyKey: 'deepseek-v3',
    familyLabel: 'DeepSeek V3',
    uncertainty: 8,
    notes: 'Published baseline for DeepSeek V3 / Chat general and coding workloads.',
    match: (id) => /^deepseek-(?:v3|chat|coder)(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 87, software_development: 88, debugging: 86, planning: 85,
      scientific_research: 84, evidence_synthesis: 84, technical_writing: 84, creative_writing: 82,
      structured_extraction: 89, tool_use: 86, instruction_following: 87, long_context: 84,
      multilingual: 88, agentic_completion: 85,
    }),
  },

  // --- Local / Open-Weight Families (Qwen, Llama, Mistral/Codestral, Gemma, Phi) ---
  {
    familyKey: 'qwen-coder',
    familyLabel: 'Qwen Coder',
    uncertainty: 10,
    notes: 'Published baseline for Qwen 2.5 / 3 Coder open-weight coding models.',
    match: (id) => /^qwen\d*(?:\.\d+)?-coder(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 78, software_development: 85, debugging: 83, planning: 77,
      scientific_research: 72, evidence_synthesis: 74, technical_writing: 76, creative_writing: 68,
      structured_extraction: 84, tool_use: 82, instruction_following: 82, long_context: 79,
      multilingual: 80, agentic_completion: 81,
    }),
  },
  {
    familyKey: 'qwen-large',
    familyLabel: 'Qwen Large (32B+)',
    uncertainty: 10,
    notes: 'Published baseline for Qwen 2.5 / 3 / QwQ 32B+ open-weight models.',
    match: (id) => (/^qwq(?:[.-]|$)/.test(id)) || (/^qwen/.test(id) && /(?:32b|72b|110b|235b|max|plus)/.test(id)),
    scores: makeScores({
      general_reasoning: 85, software_development: 83, debugging: 81, planning: 82,
      scientific_research: 82, evidence_synthesis: 81, technical_writing: 81, creative_writing: 78,
      structured_extraction: 87, tool_use: 84, instruction_following: 85, long_context: 83,
      multilingual: 88, agentic_completion: 81,
    }),
  },
  {
    familyKey: 'qwen',
    familyLabel: 'Qwen Compact',
    uncertainty: 10,
    notes: 'Published baseline for Qwen compact local open-weight models (7B–14B).',
    match: (id) => /^qwen/.test(id),
    scores: makeScores({
      general_reasoning: 74, software_development: 74, debugging: 71, planning: 71,
      scientific_research: 70, evidence_synthesis: 73, technical_writing: 74, creative_writing: 71,
      structured_extraction: 82, tool_use: 78, instruction_following: 80, long_context: 76,
      multilingual: 82, agentic_completion: 72,
    }),
  },
  {
    familyKey: 'llama-4',
    familyLabel: 'Meta Llama 4',
    uncertainty: 10,
    notes: 'Published baseline for Meta Llama 4 Scout / Maverick open-weight series.',
    match: (id) => /^llama-?4(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 85, software_development: 83, debugging: 81, planning: 82,
      scientific_research: 81, evidence_synthesis: 83, technical_writing: 83, creative_writing: 81,
      structured_extraction: 87, tool_use: 85, instruction_following: 86, long_context: 90,
      multilingual: 86, agentic_completion: 82,
    }),
  },
  {
    familyKey: 'llama-large',
    familyLabel: 'Meta Llama 3 Large (70B+)',
    uncertainty: 10,
    notes: 'Published baseline for Meta Llama 3.1 / 3.3 70B–405B open-weight models.',
    match: (id) => /^llama/.test(id) && /(?:70b|90b|405b)/.test(id),
    scores: makeScores({
      general_reasoning: 83, software_development: 80, debugging: 78, planning: 80,
      scientific_research: 79, evidence_synthesis: 81, technical_writing: 82, creative_writing: 80,
      structured_extraction: 86, tool_use: 83, instruction_following: 84, long_context: 82,
      multilingual: 83, agentic_completion: 79,
    }),
  },
  {
    familyKey: 'llama',
    familyLabel: 'Meta Llama Compact',
    uncertainty: 11,
    notes: 'Published baseline for Meta Llama 3.x compact local models (3B–11B).',
    match: (id) => /^llama/.test(id),
    scores: makeScores({
      general_reasoning: 71, software_development: 68, debugging: 66, planning: 68,
      scientific_research: 66, evidence_synthesis: 70, technical_writing: 73, creative_writing: 72,
      structured_extraction: 79, tool_use: 75, instruction_following: 77, long_context: 74,
      multilingual: 75, agentic_completion: 67,
    }),
  },
  {
    familyKey: 'codestral',
    familyLabel: 'Mistral Codestral / Devstral',
    uncertainty: 10,
    notes: 'Published baseline for Mistral Codestral / Devstral software engineering models.',
    match: (id) => /^(?:codestral|devstral)(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 79, software_development: 86, debugging: 84, planning: 79,
      scientific_research: 73, evidence_synthesis: 75, technical_writing: 78, creative_writing: 70,
      structured_extraction: 84, tool_use: 84, instruction_following: 83, long_context: 82,
      multilingual: 80, agentic_completion: 84,
    }),
  },
  {
    familyKey: 'mistral-large',
    familyLabel: 'Mistral Large',
    uncertainty: 10,
    notes: 'Published baseline for Mistral Large flagship general and multilingual model.',
    match: (id) => /^mistral-large(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 84, software_development: 82, debugging: 80, planning: 81,
      scientific_research: 80, evidence_synthesis: 82, technical_writing: 83, creative_writing: 81,
      structured_extraction: 87, tool_use: 85, instruction_following: 85, long_context: 83,
      multilingual: 88, agentic_completion: 81,
    }),
  },
  {
    familyKey: 'mistral',
    familyLabel: 'Mistral / Mixtral Compact',
    uncertainty: 10,
    notes: 'Published baseline for Mistral Small / Medium / Ministral / Mixtral models.',
    match: (id) => /^(?:mistral|ministral|mixtral)(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 76, software_development: 75, debugging: 73, planning: 74,
      scientific_research: 72, evidence_synthesis: 75, technical_writing: 77, creative_writing: 75,
      structured_extraction: 83, tool_use: 80, instruction_following: 81, long_context: 79,
      multilingual: 83, agentic_completion: 74,
    }),
  },
  {
    familyKey: 'gemma',
    familyLabel: 'Google Gemma',
    uncertainty: 10,
    notes: 'Published baseline for Google Gemma 2 / 3 open-weight local models.',
    match: (id) => /^gemma(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 75, software_development: 72, debugging: 70, planning: 72,
      scientific_research: 72, evidence_synthesis: 75, technical_writing: 76, creative_writing: 75,
      structured_extraction: 81, tool_use: 75, instruction_following: 79, long_context: 78,
      multilingual: 80, agentic_completion: 71,
    }),
  },
  {
    familyKey: 'phi',
    familyLabel: 'Microsoft Phi',
    uncertainty: 11,
    notes: 'Published baseline for Microsoft Phi-3 / Phi-4 compact reasoning models.',
    match: (id) => /^phi-?\d/.test(id),
    scores: makeScores({
      general_reasoning: 76, software_development: 74, debugging: 72, planning: 73,
      scientific_research: 74, evidence_synthesis: 74, technical_writing: 74, creative_writing: 70,
      structured_extraction: 81, tool_use: 74, instruction_following: 78, long_context: 73,
      multilingual: 72, agentic_completion: 71,
    }),
  },

  // --- Latest Aliases, Agentic Research, Robotics, Computer Use & Decision Models ---
  {
    familyKey: 'openai-chat-latest',
    familyLabel: 'OpenAI Chat Latest Alias',
    uncertainty: 9,
    notes: 'Published baseline for OpenAI rolling chat-latest alias.',
    match: (id, provider) => id === 'chat' || id === 'chat-latest' || (provider === 'openai' && /^chatgpt/.test(id)),
    scores: makeScores({
      general_reasoning: 90, software_development: 89, debugging: 88, planning: 89,
      scientific_research: 87, evidence_synthesis: 88, technical_writing: 89, creative_writing: 88,
      structured_extraction: 90, tool_use: 90, instruction_following: 91, long_context: 87,
      multilingual: 90, agentic_completion: 88,
    }),
  },
  {
    familyKey: 'gemini-pro-latest',
    familyLabel: 'Google Gemini Pro (Latest Alias)',
    uncertainty: 9,
    notes: 'Published baseline for Google Gemini Pro rolling latest alias.',
    match: (id) => id === 'gemini-pro',
    scores: makeScores({
      general_reasoning: 93, software_development: 91, debugging: 90, planning: 92,
      scientific_research: 93, evidence_synthesis: 93, technical_writing: 90, creative_writing: 88,
      structured_extraction: 92, tool_use: 90, instruction_following: 91, long_context: 97,
      multilingual: 93, agentic_completion: 90,
    }),
  },
  {
    familyKey: 'gemini-flash-lite-latest',
    familyLabel: 'Google Gemini Flash-Lite (Latest Alias)',
    uncertainty: 9,
    notes: 'Published baseline for Google Gemini Flash-Lite rolling latest alias.',
    match: (id) => id === 'gemini-flash-lite',
    scores: makeScores({
      general_reasoning: 79, software_development: 76, debugging: 74, planning: 76,
      scientific_research: 75, evidence_synthesis: 79, technical_writing: 80, creative_writing: 76,
      structured_extraction: 87, tool_use: 82, instruction_following: 85, long_context: 90,
      multilingual: 85, agentic_completion: 75,
    }),
  },
  {
    familyKey: 'gemini-flash-latest',
    familyLabel: 'Google Gemini Flash (Latest Alias)',
    uncertainty: 9,
    notes: 'Published baseline for Google Gemini Flash rolling latest alias.',
    match: (id) => id === 'gemini-flash',
    scores: makeScores({
      general_reasoning: 87, software_development: 85, debugging: 83, planning: 85,
      scientific_research: 84, evidence_synthesis: 87, technical_writing: 86, creative_writing: 84,
      structured_extraction: 90, tool_use: 87, instruction_following: 89, long_context: 95,
      multilingual: 90, agentic_completion: 85,
    }),
  },
  {
    familyKey: 'gemini-omni-flash',
    familyLabel: 'Google Gemini Omni Flash',
    uncertainty: 10,
    notes: 'Published baseline for Gemini Omni multimodal fast reasoning and tool-use models.',
    match: (id) => /^gemini-omni(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 88, software_development: 85, debugging: 83, planning: 86,
      scientific_research: 85, evidence_synthesis: 88, technical_writing: 87, creative_writing: 86,
      structured_extraction: 90, tool_use: 88, instruction_following: 90, long_context: 94,
      multilingual: 92, agentic_completion: 86,
    }),
  },
  {
    familyKey: 'deep-research-max',
    familyLabel: 'Google Deep Research Max',
    uncertainty: 9,
    notes: 'Published baseline for Deep Research Max multi-step autonomous scientific & evidence synthesis.',
    match: (id) => /^deep-research-max(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 95, software_development: 86, debugging: 84, planning: 95,
      scientific_research: 97, evidence_synthesis: 98, technical_writing: 95, creative_writing: 84,
      structured_extraction: 93, tool_use: 94, instruction_following: 93, long_context: 97,
      multilingual: 92, agentic_completion: 95,
    }),
  },
  {
    familyKey: 'deep-research',
    familyLabel: 'Google Deep Research',
    uncertainty: 9,
    notes: 'Published baseline for Deep Research autonomous multi-source investigation and reporting.',
    match: (id) => /^deep-research(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 92, software_development: 83, debugging: 81, planning: 92,
      scientific_research: 95, evidence_synthesis: 96, technical_writing: 93, creative_writing: 82,
      structured_extraction: 91, tool_use: 92, instruction_following: 91, long_context: 96,
      multilingual: 90, agentic_completion: 92,
    }),
  },
  {
    familyKey: 'antigravity',
    familyLabel: 'Google Antigravity Agentic Preview',
    uncertainty: 10,
    notes: 'Published baseline for Google Antigravity agentic software engineering & planning previews.',
    match: (id) => /^antigravity(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 93, software_development: 95, debugging: 94, planning: 94,
      scientific_research: 89, evidence_synthesis: 89, technical_writing: 89, creative_writing: 83,
      structured_extraction: 92, tool_use: 95, instruction_following: 93, long_context: 94,
      multilingual: 89, agentic_completion: 96,
    }),
  },
  {
    familyKey: 'gemini-computer-use',
    familyLabel: 'Google Gemini Computer Use',
    uncertainty: 10,
    notes: 'Published baseline for Gemini Computer Use browser/GUI agentic control models.',
    match: (id) => /^gemini[^/]*-computer-use(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 86, software_development: 84, debugging: 83, planning: 89,
      scientific_research: 79, evidence_synthesis: 82, technical_writing: 81, creative_writing: 76,
      structured_extraction: 89, tool_use: 94, instruction_following: 91, long_context: 88,
      multilingual: 86, agentic_completion: 93,
    }),
  },
  {
    familyKey: 'gemini-robotics-er',
    familyLabel: 'Google Gemini Robotics ER',
    uncertainty: 11,
    notes: 'Published baseline for Gemini Robotics Embodied Reasoning spatial & physical planning models.',
    match: (id) => /^gemini-robotics-er(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 88, software_development: 80, debugging: 78, planning: 91,
      scientific_research: 85, evidence_synthesis: 83, technical_writing: 79, creative_writing: 72,
      structured_extraction: 88, tool_use: 89, instruction_following: 89, long_context: 86,
      multilingual: 84, agentic_completion: 90,
    }),
  },
  {
    familyKey: 'gemini-decision',
    familyLabel: 'Google Gemini Decision',
    uncertainty: 10,
    notes: 'Published baseline for Gemini Decision structured judgement, triage, and routing models.',
    match: (id) => /^gemini-decision(?:[.-]|$)/.test(id),
    scores: makeScores({
      general_reasoning: 91, software_development: 82, debugging: 82, planning: 93,
      scientific_research: 87, evidence_synthesis: 91, technical_writing: 85, creative_writing: 75,
      structured_extraction: 93, tool_use: 90, instruction_following: 92, long_context: 88,
      multilingual: 87, agentic_completion: 89,
    }),
  },
];

function normalizeForLookup(providerModelId: string): { normalized: string; effort?: EffortModifier } {
  let clean = stripProviderPrefix(providerModelId);
  // Strip OpenRouter / tag suffixes like :free, :beta, :thinking, @20250514
  clean = clean.replace(/@[^/]+$/, '').replace(/:[a-z0-9_-]+$/i, '');

  // Strip trailing dated snapshots iteratively (e.g. -2025-12-11, -20250514, -05-06, -0613)
  let prev = '';
  while (clean !== prev) {
    prev = clean;
    clean = clean
      .replace(/-\d{4}-\d{2}-\d{2}$/, '')
      .replace(/-\d{8}$/, '')
      .replace(/-\d{2}-\d{2}$/, '')
      .replace(/-(?:latest|preview|exp|experimental|beta|alpha|thinking|chat|instruct|it)$/i, '');
  }

  // Extract trailing effort/speed suffix if present (e.g. -low, -medium, -high, -xhigh, -max, -fast)
  let effort: EffortModifier | undefined;
  const effortMatch = clean.match(/-(none|minimal|low|medium|high|xhigh|max|fast)$/i);
  if (effortMatch) {
    const tag = effortMatch[1]!.toLowerCase();
    effort = EFFORT_MODIFIERS[tag];
    clean = clean.slice(0, -effortMatch[0].length);
  }

  // Re-strip trailing dated snapshot or preview that may have preceded the effort suffix
  clean = clean
    .replace(/-\d{4}-\d{2}-\d{2}$/, '')
    .replace(/-\d{8}$/, '')
    .replace(/-(?:latest|preview|exp|beta)$/i, '');

  return { normalized: clean, effort };
}

function clampScore(value: number): number {
  return Math.max(0, Math.min(99, Math.round(value)));
}

/**
 * Look up a versioned published capability profile for a chat/reasoning/coding model.
 * Returns `undefined` for non-chat utility models (embeddings, STT/TTS, image/video gen,
 * moderation, legacy completions) and for completely unrecognized model families.
 */
export function lookupPublishedCapabilityProfile(
  providerModelId: string,
  provider?: ModelProviderId,
): PublishedCapabilityProfile | undefined {
  if (!providerModelId?.trim()) return undefined;
  if (isNonChatUtilityModel(providerModelId, provider)) return undefined;
  if (isSpecialisedNonChatVariant(providerModelId)) return undefined;

  const { normalized, effort } = normalizeForLookup(providerModelId);
  if (!normalized) return undefined;

  const template = PUBLISHED_FAMILY_TEMPLATES.find((item) => item.match(normalized, provider));
  if (!template) return undefined;

  const adjustedScores = {} as CoreDomainScores;
  for (const domain of CORE_DOMAIN_KEYS) {
    const base = template.scores[domain];
    let delta = 0;
    if (effort) {
      if (REASONING_DOMAINS.has(domain)) delta = effort.reasoningDelta;
      else if (CODING_DOMAINS.has(domain)) delta = effort.codingDelta;
      else delta = effort.generalDelta;
    }
    adjustedScores[domain] = clampScore(base + delta);
  }

  const source = `${PUBLISHED_CATALOG_SOURCE_PREFIX}${PUBLISHED_PROFILE_CATALOG_VERSION}:${template.familyKey}`;
  const notes = effort && effort.tag !== 'medium'
    ? `${template.notes} Effort modifier: ${effort.tag}.`
    : template.notes;

  return {
    familyKey: template.familyKey,
    familyLabel: template.familyLabel,
    catalogVersion: PUBLISHED_PROFILE_CATALOG_VERSION,
    source,
    notes,
    uncertainty: template.uncertainty,
    scores: adjustedScores,
  };
}

export type PublishedMediaProfile = {
  familyKey: string;
  familyLabel: string;
  catalogVersion: string;
  source: string;
  notes: string;
  uncertainty: number;
  scores: Record<string, number>;
};

type MediaFamilyTemplate = {
  familyKey: string;
  familyLabel: string;
  uncertainty: number;
  notes: string;
  match: (bareId: string, provider?: ModelProviderId) => boolean;
  scores: Record<string, number>;
};

const PUBLISHED_MEDIA_TEMPLATES: readonly MediaFamilyTemplate[] = [
  // --- Music Generation ---
  {
    familyKey: 'lyria-3.5',
    familyLabel: 'Google Lyria 3.5 Music',
    uncertainty: 9,
    notes: 'Published baseline for Google Lyria 3.5 studio-grade music & soundtrack generation.',
    match: (id) => /^lyria-3\.5(?:[.-]|$)/.test(id),
    scores: { music_generation: 94 },
  },
  {
    familyKey: 'lyria-3-pro',
    familyLabel: 'Google Lyria 3 Pro Music',
    uncertainty: 9,
    notes: 'Published baseline for Google Lyria 3 Pro full-length multi-instrument music generation.',
    match: (id) => /^lyria-3-pro(?:[.-]|$)/.test(id),
    scores: { music_generation: 91 },
  },
  {
    familyKey: 'lyria-3-clip',
    familyLabel: 'Google Lyria 3 Clip Music',
    uncertainty: 10,
    notes: 'Published baseline for Google Lyria 3 Clip short musical motifs, stingers & clips.',
    match: (id) => /^lyria-3-clip(?:[.-]|$)/.test(id),
    scores: { music_generation: 86 },
  },
  {
    familyKey: 'lyria-realtime',
    familyLabel: 'Google Lyria Realtime Music',
    uncertainty: 10,
    notes: 'Published baseline for Google Lyria Realtime interactive & adaptive music streaming.',
    match: (id) => /^lyria-realtime(?:[.-]|$)/.test(id),
    scores: { music_generation: 88, realtime_voice: 82 },
  },
  {
    familyKey: 'eleven-music-v1',
    familyLabel: 'ElevenLabs Music v1',
    uncertainty: 9,
    notes: 'Published baseline for ElevenLabs Music v1 studio-grade vocals, stems, and music composition via API.',
    match: (id) => /^eleven_music(?:[_.-]|$)/.test(id),
    scores: { music_generation: 93 },
  },

  // --- Sound Effects ---
  {
    familyKey: 'eleven-sound-effects-v2',
    familyLabel: 'ElevenLabs Sound Effects v2',
    uncertainty: 9,
    notes: 'Published baseline for ElevenLabs Sound Effects v2 API (foley, cinematic SFX, loops, ambience).',
    match: (id) => /^eleven_sound_effects(?:[_.-]|$)/.test(id),
    scores: { sound_effects: 95 },
  },

  // --- Speech Generation (TTS) ---
  {
    familyKey: 'eleven-v3',
    familyLabel: 'ElevenLabs v3 Expressive TTS',
    uncertainty: 8,
    notes: 'Published baseline for ElevenLabs v3 expressive multilingual TTS (70+ languages, audio tags, emotional control).',
    match: (id) => /^eleven_v3(?:[_.-]|$)/.test(id),
    scores: { speech_generation: 96 },
  },
  {
    familyKey: 'eleven-multilingual-v2',
    familyLabel: 'ElevenLabs Multilingual v2 TTS',
    uncertainty: 8,
    notes: 'Published baseline for ElevenLabs Multilingual v2 lifelike narration & voiceover TTS (29 languages).',
    match: (id) => /^eleven_multilingual_v2(?:[_.-]|$)/.test(id),
    scores: { speech_generation: 94 },
  },
  {
    familyKey: 'eleven-flash-v2.5',
    familyLabel: 'ElevenLabs Flash v2.5 Low-Latency TTS',
    uncertainty: 8,
    notes: 'Published baseline for ElevenLabs Flash v2.5 ultra-low latency (~75ms) real-time TTS (32 languages).',
    match: (id) => /^eleven_flash_v2/.test(id),
    scores: { speech_generation: 90, realtime_voice: 92 },
  },
  {
    familyKey: 'eleven-turbo-v2.5',
    familyLabel: 'ElevenLabs Turbo v2.5 TTS',
    uncertainty: 8,
    notes: 'Published baseline for ElevenLabs Turbo v2.5 balanced speed & fidelity TTS (32 languages).',
    match: (id) => /^eleven_turbo_v2/.test(id),
    scores: { speech_generation: 91 },
  },
  {
    familyKey: 'gemini-3.8-tts',
    familyLabel: 'Google Gemini 3.8 TTS',
    uncertainty: 9,
    notes: 'Published baseline for Gemini 3.8 Flash / Flash-Lite expressive neural TTS.',
    match: (id) => /^gemini-3\.8[^/]*-tts(?:[.-]|$)/.test(id),
    scores: { speech_generation: 91 },
  },
  {
    familyKey: 'gemini-3.1-tts',
    familyLabel: 'Google Gemini 3.1 TTS',
    uncertainty: 9,
    notes: 'Published baseline for Gemini 3.1 Flash expressive neural TTS.',
    match: (id) => /^gemini-3\.1[^/]*-tts(?:[.-]|$)/.test(id),
    scores: { speech_generation: 89 },
  },
  {
    familyKey: 'gemini-2.5-pro-tts',
    familyLabel: 'Google Gemini 2.5 Pro TTS',
    uncertainty: 9,
    notes: 'Published baseline for Gemini 2.5 Pro multi-speaker expressive TTS.',
    match: (id) => /^gemini-2\.5-pro[^/]*-tts(?:[.-]|$)/.test(id),
    scores: { speech_generation: 90 },
  },
  {
    familyKey: 'gemini-2.5-flash-tts',
    familyLabel: 'Google Gemini 2.5 Flash TTS',
    uncertainty: 9,
    notes: 'Published baseline for Gemini 2.5 Flash fast controllable TTS.',
    match: (id) => /^gemini-2\.5-flash[^/]*-tts(?:[.-]|$)/.test(id),
    scores: { speech_generation: 87 },
  },
  {
    familyKey: 'gpt-4o-mini-tts',
    familyLabel: 'OpenAI GPT-4o Mini TTS',
    uncertainty: 8,
    notes: 'Published baseline for OpenAI GPT-4o Mini steerable speech synthesis.',
    match: (id) => /^gpt-4o-mini-tts(?:[.-]|$)/.test(id),
    scores: { speech_generation: 89 },
  },
  {
    familyKey: 'openai-tts-1-hd',
    familyLabel: 'OpenAI TTS-1 HD',
    uncertainty: 8,
    notes: 'Published baseline for OpenAI TTS-1 HD high-definition narration synthesis.',
    match: (id) => /^tts-1-hd(?:[.-]|$)/.test(id),
    scores: { speech_generation: 84 },
  },
  {
    familyKey: 'openai-tts-1',
    familyLabel: 'OpenAI TTS-1',
    uncertainty: 8,
    notes: 'Published baseline for OpenAI TTS-1 low-latency speech synthesis.',
    match: (id) => /^tts-1(?:[.-]|$)/.test(id),
    scores: { speech_generation: 80 },
  },

  // --- Speech-to-Text (STT) ---
  {
    familyKey: 'eleven-scribe-v2',
    familyLabel: 'ElevenLabs Scribe v2 STT',
    uncertainty: 8,
    notes: 'Published baseline for ElevenLabs Scribe v2 high-accuracy transcription, speaker diarization & audio events (99 languages).',
    match: (id) => /^scribe_v2(?:[_.-]|$)/.test(id),
    scores: { speech_to_text: 96 },
  },
  {
    familyKey: 'eleven-scribe-v1',
    familyLabel: 'ElevenLabs Scribe v1 STT',
    uncertainty: 8,
    notes: 'Published baseline for ElevenLabs Scribe v1 accurate multilingual transcription & diarization.',
    match: (id) => /^scribe_v1(?:[_.-]|$)/.test(id),
    scores: { speech_to_text: 93 },
  },
  {
    familyKey: 'gemini-3.5-transcribe',
    familyLabel: 'Google Gemini 3.5 Transcribe',
    uncertainty: 9,
    notes: 'Published baseline for Gemini 3.5 batch and live streaming speech transcription.',
    match: (id) => /^gemini-3\.5-transcribe(?:[.-]|$)/.test(id),
    scores: { speech_to_text: 93 },
  },
  {
    familyKey: 'gpt-live-transcribe',
    familyLabel: 'OpenAI GPT Live Transcribe',
    uncertainty: 9,
    notes: 'Published baseline for OpenAI GPT Live / Realtime streaming speech transcription.',
    match: (id) => /^gpt-(?:live-transcribe|transcribe)(?:[.-]|$)/.test(id),
    scores: { speech_to_text: 92 },
  },
  {
    familyKey: 'gpt-4o-transcribe',
    familyLabel: 'OpenAI GPT-4o Transcribe',
    uncertainty: 8,
    notes: 'Published baseline for OpenAI GPT-4o Transcribe & speaker diarization.',
    match: (id) => /^gpt-4o-transcribe(?:[.-]|$)/.test(id),
    scores: { speech_to_text: 92 },
  },
  {
    familyKey: 'gpt-4o-mini-transcribe',
    familyLabel: 'OpenAI GPT-4o Mini Transcribe',
    uncertainty: 8,
    notes: 'Published baseline for OpenAI GPT-4o Mini fast low-cost transcription.',
    match: (id) => /^gpt-4o-mini-transcribe(?:[.-]|$)/.test(id),
    scores: { speech_to_text: 88 },
  },
  {
    familyKey: 'whisper-1',
    familyLabel: 'OpenAI Whisper-1',
    uncertainty: 8,
    notes: 'Published baseline for OpenAI Whisper-1 general multilingual speech-to-text.',
    match: (id) => /^whisper(?:[.-]|$)/.test(id),
    scores: { speech_to_text: 85 },
  },

  // --- ElevenLabs Voice Studio (STS, Isolation, Cloning/Design, Dubbing) ---
  {
    familyKey: 'eleven-sts-v2',
    familyLabel: 'ElevenLabs Speech-to-Speech v2',
    uncertainty: 8,
    notes: 'Published baseline for ElevenLabs Speech-to-Speech voice changer preserving timing, emotion & delivery.',
    match: (id) => /^eleven_(?:english|multilingual)_sts(?:[_.-]|$)/.test(id),
    scores: { voice_transformation: 95, speech_generation: 90 },
  },
  {
    familyKey: 'eleven-audio-isolation',
    familyLabel: 'ElevenLabs Audio Isolation',
    uncertainty: 8,
    notes: 'Published baseline for ElevenLabs Audio Isolation API (speech isolation & background noise removal).',
    match: (id) => /^eleven_audio_isolation(?:[_.-]|$)/.test(id),
    scores: { audio_isolation: 95 },
  },
  {
    familyKey: 'eleven-voice-design',
    familyLabel: 'ElevenLabs Voice Design & Cloning',
    uncertainty: 8,
    notes: 'Published baseline for ElevenLabs Voice Design v3, Instant Voice Cloning (IVC), and Professional Voice Cloning (PVC).',
    match: (id) => /^eleven_voice_(?:design|clon)/.test(id),
    scores: { voice_cloning: 96, speech_generation: 92 },
  },
  {
    familyKey: 'eleven-dubbing',
    familyLabel: 'ElevenLabs Dubbing Studio',
    uncertainty: 8,
    notes: 'Published baseline for ElevenLabs Dubbing API (automated multi-speaker video/audio dubbing & translation across 29+ languages).',
    match: (id) => /^eleven_dubbing(?:[_.-]|$)/.test(id),
    scores: { dubbing_translation: 95, speech_generation: 90 },
  },
  {
    familyKey: 'eleven-conversational-ai',
    familyLabel: 'ElevenLabs Conversational AI',
    uncertainty: 8,
    notes: 'Published baseline for ElevenLabs Conversational AI real-time low-latency voice agents.',
    match: (id) => /^eleven_conversational_ai(?:[_.-]|$)/.test(id),
    scores: { realtime_voice: 94, speech_generation: 92 },
  },

  // --- Realtime Voice / Live Audio ---
  {
    familyKey: 'gemini-4-live',
    familyLabel: 'Google Gemini 4 Live Audio',
    uncertainty: 8,
    notes: 'Published baseline for Gemini 4 Live ultra-low-latency native voice & live translation.',
    match: (id) => /^gemini-4-live(?:[.-]|$)/.test(id),
    scores: { realtime_voice: 96, speech_generation: 93, speech_to_text: 94 },
  },
  {
    familyKey: 'gemini-3.8-live',
    familyLabel: 'Google Gemini 3.8 Live Audio',
    uncertainty: 8,
    notes: 'Published baseline for Gemini 3.8 Live & extended-thinking bidirectional voice.',
    match: (id) => /^gemini-3\.8-live(?:[.-]|$)/.test(id),
    scores: { realtime_voice: 93, speech_generation: 91, speech_to_text: 92 },
  },
  {
    familyKey: 'gemini-3.5-live',
    familyLabel: 'Google Gemini 3.5 Live Audio',
    uncertainty: 9,
    notes: 'Published baseline for Gemini 3.5 Live Translate real-time multilingual speech.',
    match: (id) => /^gemini-3\.5-live(?:[.-]|$)/.test(id),
    scores: { realtime_voice: 91, dubbing_translation: 92 },
  },
  {
    familyKey: 'gemini-3.1-live',
    familyLabel: 'Google Gemini 3.1 Flash Live',
    uncertainty: 9,
    notes: 'Published baseline for Gemini 3.1 Flash Live bidirectional audio streaming.',
    match: (id) => /^gemini-3\.1[^/]*-live(?:[.-]|$)/.test(id),
    scores: { realtime_voice: 90, speech_generation: 89 },
  },
  {
    familyKey: 'gemini-2.5-native-audio',
    familyLabel: 'Google Gemini 2.5 Native Audio',
    uncertainty: 9,
    notes: 'Published baseline for Gemini 2.5 Flash Native Audio bidirectional voice.',
    match: (id) => /^gemini-2\.5[^/]*-native-audio/.test(id),
    scores: { realtime_voice: 89, speech_generation: 88 },
  },
  {
    familyKey: 'gpt-realtime-2.1',
    familyLabel: 'OpenAI GPT Realtime 2.1',
    uncertainty: 8,
    notes: 'Published baseline for OpenAI GPT Realtime 2.1 / 2.1 Mini bidirectional voice.',
    match: (id) => /^gpt-realtime-2\.1(?:[.-]|$)/.test(id),
    scores: { realtime_voice: 95, speech_generation: 93, speech_to_text: 93 },
  },
  {
    familyKey: 'gpt-realtime-2',
    familyLabel: 'OpenAI GPT Realtime 2 / Live 1.1',
    uncertainty: 8,
    notes: 'Published baseline for OpenAI GPT Realtime 2 & GPT Live 1.x voice models.',
    match: (id) => /^gpt-(?:realtime-2|live-1\.1)(?:[.-]|$)/.test(id),
    scores: { realtime_voice: 93, speech_generation: 91 },
  },
  {
    familyKey: 'gpt-realtime-1.5',
    familyLabel: 'OpenAI GPT Realtime 1.5 / Audio 1.5',
    uncertainty: 9,
    notes: 'Published baseline for OpenAI GPT Realtime 1.5, GPT Live 1, and GPT Audio 1.5.',
    match: (id) => /^gpt-(?:realtime-1\.5|audio-1\.5|live-1)(?:[.-]|$)/.test(id),
    scores: { realtime_voice: 91, speech_generation: 90 },
  },
  {
    familyKey: 'gpt-realtime',
    familyLabel: 'OpenAI GPT Realtime / Audio',
    uncertainty: 9,
    notes: 'Published baseline for OpenAI GPT Realtime, Realtime Mini, Translate, and GPT Audio series.',
    match: (id) => /^gpt-(?:realtime|audio)(?:[.-]|$)/.test(id),
    scores: { realtime_voice: 88, speech_generation: 87 },
  },

  // --- Image Generation ---
  {
    familyKey: 'gpt-image-2.6',
    familyLabel: 'OpenAI GPT Image 2.6',
    uncertainty: 8,
    notes: 'Published baseline for OpenAI GPT Image 2.6 (Sunburst / Flare) high-fidelity image synthesis.',
    match: (id) => /^gpt-image-2\.6(?:[.-]|$)/.test(id),
    scores: { image_generation: 96 },
  },
  {
    familyKey: 'gpt-image-2.5',
    familyLabel: 'OpenAI GPT Image 2.5',
    uncertainty: 8,
    notes: 'Published baseline for OpenAI GPT Image 2.5 (Sunburst / Flare) visual asset synthesis.',
    match: (id) => /^gpt-image-2\.5(?:[.-]|$)/.test(id),
    scores: { image_generation: 94 },
  },
  {
    familyKey: 'gpt-image-2',
    familyLabel: 'OpenAI GPT Image 2',
    uncertainty: 8,
    notes: 'Published baseline for OpenAI GPT Image 2 text-to-image generation.',
    match: (id) => /^gpt-image-2(?:[.-]|$)/.test(id),
    scores: { image_generation: 91 },
  },
  {
    familyKey: 'gpt-image-1',
    familyLabel: 'OpenAI GPT Image 1',
    uncertainty: 8,
    notes: 'Published baseline for OpenAI GPT Image 1 text-to-image generation.',
    match: (id) => /^gpt-image-1(?:[.-]|$)/.test(id),
    scores: { image_generation: 89 },
  },
  {
    familyKey: 'gemini-3.1-image',
    familyLabel: 'Google Gemini 3.1 Image',
    uncertainty: 8,
    notes: 'Published baseline for Gemini 3.1 Flash / Flash-Lite native image generation.',
    match: (id) => /^gemini-3\.1[^/]*-image/.test(id),
    scores: { image_generation: 93 },
  },
  {
    familyKey: 'gemini-3-pro-image',
    familyLabel: 'Google Gemini 3 Pro Image',
    uncertainty: 8,
    notes: 'Published baseline for Gemini 3 Pro native image generation & typography rendering.',
    match: (id) => /^gemini-3-pro-image/.test(id),
    scores: { image_generation: 94 },
  },
  {
    familyKey: 'nano-banana',
    familyLabel: 'Google Gemini Nano Banana Image',
    uncertainty: 9,
    notes: 'Published baseline for Google Nano Banana / Gemini Nano Banana fast visual & editing image models.',
    match: (id) => /^(?:gemini-)?nano-banana(?:[.-]|$)/.test(id),
    scores: { image_generation: 92 },
  },
  {
    familyKey: 'imagen',
    familyLabel: 'Google Imagen',
    uncertainty: 8,
    notes: 'Published baseline for Google Imagen photorealistic image generation.',
    match: (id) => /^imagen(?:[.-]|$)/.test(id),
    scores: { image_generation: 91 },
  },
  {
    familyKey: 'dall-e',
    familyLabel: 'OpenAI DALL-E',
    uncertainty: 9,
    notes: 'Published baseline for OpenAI DALL-E image generation.',
    match: (id) => /^dall-e(?:[.-]|$)/.test(id),
    scores: { image_generation: 83 },
  },

  // --- Video & World Generation ---
  {
    familyKey: 'genie-4',
    familyLabel: 'Google Genie 4 World Model',
    uncertainty: 10,
    notes: 'Published baseline for Google Genie 4 interactive world & video simulation generation.',
    match: (id) => /^genie(?:[.-]|$)/.test(id),
    scores: { video_generation: 94 },
  },
  {
    familyKey: 'veo',
    familyLabel: 'Google Veo Video',
    uncertainty: 9,
    notes: 'Published baseline for Google Veo high-definition video generation.',
    match: (id) => /^veo(?:[.-]|$)/.test(id),
    scores: { video_generation: 93 },
  },
  {
    familyKey: 'sora',
    familyLabel: 'OpenAI Sora Video',
    uncertainty: 9,
    notes: 'Published baseline for OpenAI Sora cinematic video generation.',
    match: (id) => /^sora(?:[.-]|$)/.test(id),
    scores: { video_generation: 92 },
  },

  // --- Google NotebookLM / Gemini Notebook Studio ---
  {
    familyKey: 'notebooklm-infographic',
    familyLabel: 'Google NotebookLM Infographic Studio',
    uncertainty: 8,
    notes: 'Published baseline for NotebookLM source-grounded Infographics (landscape, portrait, square visual hierarchy).',
    match: (id) => /^notebooklm-infographic(?:[.-]|$)/.test(id),
    scores: { infographic_design: 96, image_generation: 88, study_synthesis: 92 },
  },
  {
    familyKey: 'notebooklm-slide-deck',
    familyLabel: 'Google NotebookLM Slide Deck & Presentation Studio',
    uncertainty: 8,
    notes: 'Published baseline for NotebookLM source-grounded Presentations & Slide Decks.',
    match: (id) => /^notebooklm-slide-deck(?:[.-]|$)/.test(id),
    scores: { presentation_design: 95, study_synthesis: 93 },
  },
  {
    familyKey: 'notebooklm-video-overview',
    familyLabel: 'Google NotebookLM Video Explainer Studio',
    uncertainty: 8,
    notes: 'Published baseline for NotebookLM narrated Video Overviews & visual explainers.',
    match: (id) => /^notebooklm-video-overview(?:[.-]|$)/.test(id),
    scores: { video_explainer: 96, video_generation: 90, study_synthesis: 93 },
  },
  {
    familyKey: 'notebooklm-audio-overview',
    familyLabel: 'Google NotebookLM Audio Overview Studio',
    uncertainty: 8,
    notes: 'Published baseline for NotebookLM two-host Audio Overviews (Deep Dive, Brief, Critique, Debate podcasts).',
    match: (id) => /^notebooklm-audio-overview(?:[.-]|$)/.test(id),
    scores: { audio_overview: 97, speech_generation: 93, study_synthesis: 95 },
  },
  {
    familyKey: 'notebooklm-mind-map',
    familyLabel: 'Google NotebookLM Mind Map Studio',
    uncertainty: 8,
    notes: 'Published baseline for NotebookLM interactive source-linked Mind Maps & concept graphs.',
    match: (id) => /^notebooklm-mind-map(?:[.-]|$)/.test(id),
    scores: { infographic_design: 92, study_synthesis: 95 },
  },
  {
    familyKey: 'notebooklm-study-suite',
    familyLabel: 'Google NotebookLM Study Guide, Flashcards & Quiz Studio',
    uncertainty: 8,
    notes: 'Published baseline for NotebookLM Study Guides, Flashcards, Quizzes, FAQs, and Timelines.',
    match: (id) => /^notebooklm-study-suite(?:[.-]|$)/.test(id),
    scores: { study_synthesis: 96 },
  },
  {
    familyKey: 'notebooklm-briefing-report',
    familyLabel: 'Google NotebookLM Briefing Doc & Report Studio',
    uncertainty: 8,
    notes: 'Published baseline for NotebookLM source-cited Briefing Docs & executive research reports.',
    match: (id) => /^notebooklm-briefing-report(?:[.-]|$)/.test(id),
    scores: { study_synthesis: 95, presentation_design: 88 },
  },

  // --- Embeddings ---
  {
    familyKey: 'gemini-embedding-2',
    familyLabel: 'Google Gemini Embedding 2',
    uncertainty: 8,
    notes: 'Published baseline for Google Gemini Embedding 2 high-dimensional semantic retrieval.',
    match: (id) => /^gemini-embedding-2(?:[.-]|$)/.test(id),
    scores: { semantic_embedding: 94 },
  },
  {
    familyKey: 'gemini-embedding-001',
    familyLabel: 'Google Gemini Embedding 001',
    uncertainty: 8,
    notes: 'Published baseline for Google Gemini Embedding 001 semantic search & RAG.',
    match: (id) => /^gemini-embedding(?:[.-]|$)/.test(id),
    scores: { semantic_embedding: 90 },
  },
  {
    familyKey: 'text-embedding-3-large',
    familyLabel: 'OpenAI Text Embedding 3 Large',
    uncertainty: 8,
    notes: 'Published baseline for OpenAI text-embedding-3-large high-precision semantic search.',
    match: (id) => /^text-embedding-3-large(?:[.-]|$)/.test(id),
    scores: { semantic_embedding: 92 },
  },
  {
    familyKey: 'text-embedding-3-small',
    familyLabel: 'OpenAI Text Embedding 3 Small',
    uncertainty: 8,
    notes: 'Published baseline for OpenAI text-embedding-3-small fast economical embeddings.',
    match: (id) => /^text-embedding-3-small(?:[.-]|$)/.test(id),
    scores: { semantic_embedding: 87 },
  },
  {
    familyKey: 'text-embedding-ada',
    familyLabel: 'OpenAI Text Embedding Ada 002',
    uncertainty: 8,
    notes: 'Published baseline for OpenAI legacy text-embedding-ada-002.',
    match: (id) => /^text-embedding-ada/.test(id),
    scores: { semantic_embedding: 80 },
  },

  // --- Moderation ---
  {
    familyKey: 'omni-moderation',
    familyLabel: 'OpenAI Omni Moderation',
    uncertainty: 8,
    notes: 'Published baseline for OpenAI multimodal text + image content moderation.',
    match: (id) => /^omni-moderation(?:[.-]|$)/.test(id),
    scores: { content_moderation: 93 },
  },

  // --- Cloud Gemma 4 & AQA (non-tool-loop) ---
  {
    familyKey: 'gemma-4-cloud',
    familyLabel: 'Google Gemma 4 (Cloud API, Non-Tool-Loop)',
    uncertainty: 10,
    notes: 'Published baseline for Gemma 4 open-weight models on Gemini API (excludes JSON/tool-loop routing).',
    match: (id) => /^gemma-4(?:[.-]|$)/.test(id),
    scores: { study_synthesis: 84 },
  },
  {
    familyKey: 'google-aqa',
    familyLabel: 'Google Attributed Question Answering (AQA)',
    uncertainty: 9,
    notes: 'Published baseline for Google AQA grounded passage-attributed question answering.',
    match: (id) => /^aqa(?:[.-]|$)/.test(id),
    scores: { study_synthesis: 86 },
  },
];

export function lookupPublishedMediaProfile(
  providerModelId: string,
  provider?: ModelProviderId,
): PublishedMediaProfile | undefined {
  const bare = stripProviderPrefix(providerModelId).split(':')[0] ?? '';
  if (!bare) return undefined;
  const template = PUBLISHED_MEDIA_TEMPLATES.find((item) => item.match(bare, provider));
  if (!template) return undefined;
  return {
    familyKey: template.familyKey,
    familyLabel: template.familyLabel,
    catalogVersion: PUBLISHED_PROFILE_CATALOG_VERSION,
    source: `${PUBLISHED_CATALOG_SOURCE_PREFIX}${PUBLISHED_PROFILE_CATALOG_VERSION}:media:${template.familyKey}`,
    notes: template.notes,
    uncertainty: template.uncertainty,
    scores: { ...template.scores },
  };
}

export function buildPublishedMediaEvidenceRecord(
  profile: PublishedMediaProfile,
  now = new Date().toISOString(),
): Record<string, DomainCapabilityRating> {
  const out: Record<string, DomainCapabilityRating> = {};
  for (const [domain, score] of Object.entries(profile.scores)) {
    const unc = profile.uncertainty;
    out[domain] = {
      domain,
      score,
      evidenceClass: 'published',
      samples: 1,
      uncertainty: unc,
      confidenceInterval: [Math.max(0, score - unc), Math.min(100, score + unc)],
      lastEvaluatedAt: now,
      source: profile.source,
      notes: profile.notes,
    };
  }
  return out;
}

/**
 * Convert a `PublishedCapabilityProfile` into a `Record<string, DomainCapabilityRating>`
 * suitable for `entry.evidenceProfiles.published`.
 */
export function buildPublishedEvidenceRecord(
  profile: PublishedCapabilityProfile,
  now = new Date().toISOString(),
): Record<string, DomainCapabilityRating> {
  const out: Record<string, DomainCapabilityRating> = {};
  for (const domain of CORE_DOMAIN_KEYS) {
    const score = profile.scores[domain];
    const unc = profile.uncertainty;
    out[domain] = {
      domain,
      score,
      evidenceClass: 'published',
      samples: 1,
      uncertainty: unc,
      confidenceInterval: [Math.max(0, score - unc), Math.min(100, score + unc)],
      lastEvaluatedAt: now,
      source: profile.source,
      notes: profile.notes,
    };
  }
  return out;
}

/** Older catalogs scored these names before the core domain list. */
const LEGACY_PUBLISHED_DOMAIN_ALIASES: ReadonlyArray<readonly [ModelCapabilityDomain, readonly string[]]> = [
  ['technical_writing', ['writing']],
  ['creative_writing', ['writing']],
  ['general_reasoning', ['reasoning']],
  ['tool_use', ['tool_calling']],
  ['evidence_synthesis', ['analysis']],
];

function isManagedPublishedRating(rating: DomainCapabilityRating | undefined): boolean {
  if (!rating) return true;
  if (!rating.source) return false;
  return rating.source.startsWith(PUBLISHED_CATALOG_SOURCE_PREFIX)
    || rating.source === 'cursor-cli-prior';
}

function sameStringArray(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function sameModalities(a: ModelMetadata['modalities'], b: ModelMetadata['modalities']): boolean {
  return Boolean(a.textIn) === Boolean(b.textIn)
    && Boolean(a.textOut) === Boolean(b.textOut)
    && Boolean(a.imageIn) === Boolean(b.imageIn)
    && Boolean(a.imageOut) === Boolean(b.imageOut)
    && Boolean(a.audio) === Boolean(b.audio);
}

/**
 * Apply or refresh `evidenceProfiles.published` and endpoint/modality classification on a single entry
 * without touching `mcc_benchmark`, `observed_operational`, `manualPricingOverride`, or custom non-catalog published ratings.
 *
 * Also repairs stale `runtimeCompatibility` (e.g. `["openai_compatible", "tool_loop"]`), wrongly inherited
 * `published` profiles, and bogus `reference-catalog` estimated pricing on non-chat / specialised utility models.
 */
export function applyPublishedProfileToEntry(
  entry: ModelRegistryEntry,
  now = new Date().toISOString(),
): { entry: ModelRegistryEntry; changed: boolean } {
  const utility = classifyNonChatUtilityModel(entry.providerModelId, entry.provider);
  const specialised = isSpecialisedNonChatVariant(entry.providerModelId);
  if (utility || specialised) {
    const targetRuntime: ModelRuntimeCapability[] = utility ? [...utility.runtimeCompatibility] : [];
    const targetModalities: ModelMetadata['modalities'] = utility
      ? { ...utility.modalities }
      : { textIn: true, textOut: false };

    const runtimeChanged = !sameStringArray(entry.runtimeCompatibility, targetRuntime);
    const modalitiesChanged = !sameModalities(entry.metadata.modalities, targetModalities);
    const toolCallingChanged = entry.metadata.toolCalling === true;

    // Strip any managed published catalog ratings wrongly inherited from a base chat family,
    // and populate specialised media/utility published domain ratings when a media profile exists.
    const mediaProfile = lookupPublishedMediaProfile(entry.providerModelId, entry.provider);
    const targetMediaRatings = mediaProfile ? buildPublishedMediaEvidenceRecord(mediaProfile, now) : {};
    const currentPublished = entry.evidenceProfiles.published ?? {};
    const nextPublished: Record<string, DomainCapabilityRating> = {};
    let publishedChanged = false;
    for (const [domain, rating] of Object.entries(currentPublished)) {
      if (isManagedPublishedRating(rating)) {
        const target = targetMediaRatings[domain];
        if (target) {
          if (
            rating.source !== target.source
            || rating.score !== target.score
            || rating.uncertainty !== target.uncertainty
          ) {
            nextPublished[domain] = target;
            publishedChanged = true;
          } else {
            nextPublished[domain] = rating;
          }
        } else {
          publishedChanged = true;
        }
      } else {
        nextPublished[domain] = rating;
      }
    }
    for (const [domain, target] of Object.entries(targetMediaRatings)) {
      if (!nextPublished[domain]) {
        nextPublished[domain] = target;
        publishedChanged = true;
      }
    }

    // Clear wrongly inherited reference-catalog estimated pricing (never touch manual override or verified pricing).
    const pricingChanged =
      entry.pricing.priceSource === 'reference-catalog' && entry.pricing.confidence === 'estimated';

    if (!runtimeChanged && !modalitiesChanged && !toolCallingChanged && !publishedChanged && !pricingChanged) {
      return { entry, changed: false };
    }

    return {
      changed: true,
      entry: {
        ...entry,
        runtimeCompatibility: targetRuntime,
        metadata: {
          ...entry.metadata,
          modalities: targetModalities,
          ...(toolCallingChanged ? { toolCalling: false } : {}),
        },
        ...(pricingChanged
          ? {
            pricing: {
              currency: 'USD',
              billingUnit: 'unknown',
              priceSource: `${entry.provider}-discovery`,
              confidence: 'unknown',
            },
          }
          : {}),
        evidenceProfiles: {
          ...entry.evidenceProfiles,
          published: nextPublished,
        },
      },
    };
  }

  const profile = lookupPublishedCapabilityProfile(entry.providerModelId, entry.provider);
  if (!profile) return { entry, changed: false };

  const targetRatings = buildPublishedEvidenceRecord(profile, now);
  const currentPublished = entry.evidenceProfiles.published ?? {};
  const nextPublished: Record<string, DomainCapabilityRating> = { ...currentPublished };
  let changed = false;

  // Operator scores on pre-catalog names (`writing`, `reasoning`, …) outrank the family prior
  // on the canonical domain, so a local model rated 88 for writing is not rewritten as Limited.
  for (const [canonical, aliases] of LEGACY_PUBLISHED_DOMAIN_ALIASES) {
    const existing = nextPublished[canonical];
    if (existing && !isManagedPublishedRating(existing)) continue;
    for (const alias of aliases) {
      const legacy = currentPublished[alias];
      if (!legacy || legacy.score === null || isManagedPublishedRating(legacy)) continue;
      nextPublished[canonical] = { ...legacy, domain: canonical };
      changed = true;
      break;
    }
  }

  for (const domain of CORE_CAPABILITY_DOMAINS) {
    const existing = nextPublished[domain];
    const target = targetRatings[domain]!;
    if (!existing) {
      nextPublished[domain] = target;
      changed = true;
      continue;
    }
    if (!isManagedPublishedRating(existing)) {
      // Preserve explicit custom/manual published ratings.
      continue;
    }
    if (
      existing.source !== target.source
      || existing.score !== target.score
      || existing.uncertainty !== target.uncertainty
    ) {
      nextPublished[domain] = target;
      changed = true;
    }
  }

  if (!changed) return { entry, changed: false };

  return {
    changed: true,
    entry: {
      ...entry,
      evidenceProfiles: {
        ...entry.evidenceProfiles,
        published: nextPublished,
      },
    },
  };
}

/**
 * Pure helper that fills/refreshes `evidenceProfiles.published` for every matching entry
 * without overwriting existing `mcc_benchmark`, `observed_operational`, or manual overrides.
 */
export function applyPublishedProfilesToEntries(
  entries: readonly ModelRegistryEntry[],
  now = new Date().toISOString(),
): { entries: ModelRegistryEntry[]; updatedCount: number } {
  let updatedCount = 0;
  const nextEntries = entries.map((entry) => {
    const res = applyPublishedProfileToEntry(entry, now);
    if (res.changed) updatedCount += 1;
    return res.entry;
  });
  return { entries: nextEntries, updatedCount };
}

export type { ModelCapabilityDomain };
