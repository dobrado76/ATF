/** Model Intelligence Registry & Adaptive Workforce Routing — models are replaceable resources; employees keep their identity. */

export type ModelProviderId =
  | 'openai'
  | 'anthropic'
  | 'gemini'
  | 'grok'
  | 'openrouter'
  | 'lm_studio'
  | 'openai_compatible'
  | 'copilot'
  | 'claude_code'
  | 'codex'
  | 'elevenlabs'
  | 'notebooklm'
  | string;

export type ModelAvailabilityState =
  | 'published'
  | 'discovered'
  | 'verified_callable'
  | 'temporarily_unavailable'
  | 'deprecated'
  | 'retired'
  | 'disabled_by_policy';

export type ModelCapabilityDomain =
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
  | 'agentic_completion'
  | string;

export const CORE_CAPABILITY_DOMAINS: readonly ModelCapabilityDomain[] = [
  'general_reasoning',
  'software_development',
  'debugging',
  'planning',
  'scientific_research',
  'evidence_synthesis',
  'technical_writing',
  'creative_writing',
  'structured_extraction',
  'tool_use',
  'instruction_following',
  'long_context',
  'multilingual',
  'agentic_completion',
] as const;

export const MEDIA_CAPABILITY_DOMAINS = [
  'image_generation',
  'music_generation',
  'sound_effects',
  'speech_generation',
  'speech_to_text',
  'realtime_voice',
  'voice_transformation',
  'audio_isolation',
  'voice_cloning',
  'dubbing_translation',
  'video_generation',
  'infographic_design',
  'presentation_design',
  'audio_overview',
  'video_explainer',
  'study_synthesis',
  'computer_use',
  'semantic_embedding',
  'content_moderation',
] as const;

export type MediaCapabilityDomain = (typeof MEDIA_CAPABILITY_DOMAINS)[number];

export type EvidenceClass = 'published' | 'mcc_benchmark' | 'observed_operational';

export type DomainCapabilityRating = {
  domain: ModelCapabilityDomain;
  /** 0–100 comparative score. Null when evidence is insufficient; never invented. */
  score: number | null;
  evidenceClass?: EvidenceClass;
  samples: number;
  /** Standard error / +/- uncertainty band on the 0–100 scale. */
  uncertainty?: number;
  confidenceInterval?: [number, number];
  lastEvaluatedAt?: string;
  source?: string;
  notes?: string;
};

export type ModelMetadata = {
  contextWindow?: number;
  maxOutputTokens?: number;
  modalities: {
    textIn: boolean;
    textOut: boolean;
    imageIn?: boolean;
    imageOut?: boolean;
    audio?: boolean;
  };
  structuredOutput?: boolean;
  toolCalling?: boolean;
  reasoningControls?: boolean;
  promptCaching?: boolean;
  batchSupport?: boolean;
  rateLimits?: { rpm?: number; tpm?: number };
  lifecycleState?: string;
  sources: Record<string, { source: string; retrievedAt: string }>;
};

export type ModelPricing = {
  currency: string;
  billingUnit: 'per_1m_tokens' | 'per_request' | 'local_compute' | 'subscription' | 'unknown';
  inputPerMillion?: number;
  outputPerMillion?: number;
  cachedInputPerMillion?: number;
  reasoningPerMillion?: number;
  requestFee?: number;
  toolUseFee?: number;
  batchDiscountRatio?: number;
  priceSource: string;
  effectiveDate?: string;
  lastVerifiedAt?: string;
  confidence: 'verified' | 'estimated' | 'manual_override' | 'unknown';
};

export type LocalModelRuntimeState = {
  loaded?: boolean;
  quantisation?: string;
  contextLimit?: number;
  tokensPerSec?: number;
  promptTokensPerSec?: number;
  loadTimeMs?: number;
  vramMb?: number;
  gpuUtilizationPct?: number;
  cpuUtilizationPct?: number;
  contentionBusy?: boolean;
  downloadApprovedByUser?: boolean;
};

export type ModelRuntimeCapability =
  | 'tool_loop'
  | 'coding_agent'
  | 'openai_compatible'
  | 'native_cli'
  | 'image_generation'
  | 'realtime_audio'
  | 'audio_transcription'
  | 'tts'
  | 'music_generation'
  | 'sound_effects'
  | 'voice_transformation'
  | 'audio_isolation'
  | 'voice_cloning'
  | 'dubbing'
  | 'embedding'
  | 'video_generation'
  | 'notebooklm_studio'
  | 'computer_use'
  | 'moderation';

export type TaskMediaIntent =
  | 'image_generation'
  | 'diagram'
  | 'presentation'
  | 'music_generation'
  | 'sound_effects'
  | 'speech_generation'
  | 'speech_to_text'
  | 'video_explainer'
  | 'infographic'
  | 'audio_overview'
  | 'study_synthesis'
  | 'computer_use'
  | 'dubbing';

export const ROUTING_TASK_SLOTS = [
  'chat_tool_loop',
  'coding_agent',
  'computer_use',
  'image_generation',
  'vision_analysis',
  'diagram_generation',
  'presentation_deck',
  'research_synthesis',
  'structured_extraction',
  'creative_writing',
  'routine_fast',
  'realtime_audio',
  'tts',
  'audio_transcription',
  'music_generation',
  'sound_effects',
  'voice_studio',
  'video_generation',
  'notebooklm_media',
  'embedding',
] as const;

export type RoutingTaskSlot = (typeof ROUTING_TASK_SLOTS)[number];

export type ModelCapabilityVerification = {
  verifiedAt: string;
  mode: 'probe' | 'operational';
  chatOk?: boolean;
  jsonModeOk?: boolean;
  toolCallOk?: boolean;
  visionOk?: boolean;
  imageGenOk?: boolean;
  rejectedReasons?: string[];
  reclassifiedFrom?: string[];
};

export type VerificationStatusBadge = 'verified' | 'reclassified' | 'unverified' | 'failed';

export type RoutingTableCandidate = {
  modelId: string;
  provider: ModelProviderId;
  providerModelId: string;
  displayName: string;
  availability: ModelAvailabilityState;
  verificationStatus: VerificationStatusBadge;
  verified: boolean;
  jsonModeSupported: boolean;
  score: number | null;
  /** Weakest scored domain for this slot. Null when the model has no evidence. */
  weakestScore?: number | null;
  strength?: ModelStrengthBand;
  /** Known USD per 1M input tokens. Null when the rate is not known (never treated as $0). */
  inputPerMillion?: number | null;
  outputPerMillion?: number | null;
  tokenCostKnown?: boolean;
  regressionRisk?: 'high' | 'low';
  rankScore: number;
  estimatedCostUsd: number | null;
  latencyMsP50?: number;
  isLocal: boolean;
  reason: string;
};

export type RoutingTableSlot = {
  slot: RoutingTaskSlot;
  label: string;
  description: string;
  /** Minimum weakest-link strength for this slot. */
  strengthFloor?: ModelStrengthBand;
  /** True when no catalog model met the floor and a weaker model was kept so the slot is not empty. */
  strengthFloorRelaxed?: boolean;
  primary?: RoutingTableCandidate;
  fallbacks: RoutingTableCandidate[];
  verifiedCount: number;
  unverifiedCount: number;
  excludedCount: number;
};

export type VerifiedRoutingTable = {
  builtAt: string;
  policyPreference: RoutingPreference;
  slots: Record<RoutingTaskSlot, RoutingTableSlot>;
};

export type ModelRegistryEntry = {
  /** Distinct deployment identity: provider::connectionId::providerModelId::quantisation */
  id: string;
  modelFamily: string;
  provider: ModelProviderId;
  connectionId?: string;
  providerModelId: string;
  displayName: string;
  endpoint: string;
  revisionOrAlias?: string;
  inferenceConfig?: { temperature?: number; reasoningEffort?: 'low' | 'medium' | 'high' };
  availability: ModelAvailabilityState;
  isLocal: boolean;
  runtimeCompatibility: ModelRuntimeCapability[];
  metadata: ModelMetadata;
  pricing: ModelPricing;
  manualPricingOverride?: ModelPricing;
  localState?: LocalModelRuntimeState;
  /** Separate evidence buckets so vendor claims never overwrite MCC evaluations or observed runs. */
  evidenceProfiles: {
    published: Record<string, DomainCapabilityRating>;
    mcc_benchmark: Record<string, DomainCapabilityRating>;
    observed_operational: Record<string, DomainCapabilityRating>;
  };
  /** Empirical capability verification & auto-reclassification state. */
  capabilityVerification?: ModelCapabilityVerification;
  /** Derived effective speed & reliability telemetry. */
  latencyMsP50?: number;
  averageRetries?: number;
  lastDiscoveredAt: string;
  lastVerifiedAt?: string;
};

/** Weakest-link strength. Fragile and limited models are kept off routine and harder work. */
export type ModelStrengthBand = 'unknown' | 'fragile' | 'limited' | 'competent' | 'strong' | 'frontier';

export type TaskComplexityLevel = 1 | 2 | 3 | 4 | 5;

export type ExecutionTier = 'deterministic_tool' | 'efficient_local' | 'balanced' | 'advanced';

export type TaskAssessment = {
  complexity: TaskComplexityLevel;
  complexityLabel: 'Trivial' | 'Routine' | 'Substantial' | 'Complex' | 'Critical';
  workKind: string;
  prioritisedDomains: ModelCapabilityDomain[];
  requiredTools: string[];
  requiredRuntimeCapabilities: ModelRuntimeCapability[];
  requiresToolCalling: boolean;
  requiresStructuredOutput: boolean;
  mediaIntent?: TaskMediaIntent;
  requiresImageGeneration?: boolean;
  estimatedContextTokens: number;
  estimatedOutputTokens: number;
  consequence: 'low' | 'medium' | 'high' | 'irreversible';
  reversible: boolean;
  privacyLocalOnly: boolean;
  requiresApprovalGate: boolean;
  deterministicToolCandidate: {
    eligible: boolean;
    toolName?: 'hash_compare' | 'file_copy' | 'git_status' | 'math_calc' | 'json_validate' | 'schema_query';
    reason?: string;
  };
  recommendedTier: ExecutionTier;
  reasons: string[];
};

export type RoutingPreference = 'economy' | 'balanced' | 'quality' | 'fastest' | 'local_first' | 'custom';

export type PolicyScopeLevel = 'organization' | 'position' | 'employee' | 'project' | 'task' | 'execution';

export type RoutingPolicyConfig = {
  preference: RoutingPreference;
  preferredProviders?: ModelProviderId[];
  allowedModelIds?: string[];
  excludedModelIds?: string[];
  excludedProviders?: ModelProviderId[];
  minCapabilityScore?: number;
  maxExecutionCostUsd?: number;
  localOnly?: boolean;
  allowPaidEscalation?: boolean;
  maxRetries: number;
  maxEscalationDepth: number;
  maxTokens?: number;
  maxDurationMs?: number;
  explorationBudgetUsd?: number;
  /**
   * When true (the default), JEV (`jevService.decide`) chooses among the strength-eligible
   * shortlist when JEV is configured and live AI is allowed. Unconfigured JEV falls back
   * to the deterministic cost-versus-intelligence rank.
   */
  useJevRouting?: boolean;
  customWeights?: {
    qualityWeight?: number;
    costWeight?: number;
    speedWeight?: number;
  };
};

/** How an employee picks a model for dispatch. Default is fixed (current behaviour). */
export type ModelSelectionMode = 'fixed' | 'router';

export type EmployeeModelConstraints = {
  /** When `router`, dispatches resolve via Model Intelligence instead of a pinned id. */
  modelSelection?: ModelSelectionMode;
  preferredModelEntryId?: string;
  /** Optional pin used when mode is fixed, or as router fallback hint. */
  fallbackModelEntryId?: string;
  allowedModelPool?: string[];
  excludedProviders?: ModelProviderId[];
  excludedModels?: string[];
  minRequiredCapability?: number;
  routingPolicy?: Partial<RoutingPolicyConfig>;
  maxExecutionCostUsd?: number;
  privacyLocalOnly?: boolean;
  /** When true, only catalog entries with imageIn/imageOut are eligible (Glyph / image seats). */
  requireImageCapable?: boolean;
};

export type RoutingCandidateEvaluation = {
  modelId: string;
  provider: ModelProviderId;
  providerModelId: string;
  eligible: boolean;
  rejectionReason?: string;
  capabilityScore: number | null;
  weakestScore?: number | null;
  strength?: ModelStrengthBand;
  inputPerMillion?: number | null;
  outputPerMillion?: number | null;
  tokenCostKnown?: boolean;
  regressionRisk?: 'high' | 'low';
  expectedSuccessProb: number;
  expectedTokens: number;
  expectedCostUsd: number | null;
  expectedCostPerSuccess: number | null;
  effectiveCostOfQuality: number | null;
  compositeRankScore: number;
};

export type RoutingDecisionRecord = {
  id: string;
  taskId?: string;
  employeeId?: string;
  taskTitle?: string;
  tier: ExecutionTier;
  selectedModelId?: string;
  providerId?: string;
  providerModelId?: string;
  endpoint?: string;
  deterministicTool?: string;
  expectedSuccessProb: number;
  expectedCostUsd: number | null;
  effectiveCostOfQualityUsd: number | null;
  estimatedTokens: number;
  estimatedLatencyMs?: number;
  candidatesEvaluated: RoutingCandidateEvaluation[];
  policyResolvedFrom: PolicyScopeLevel[];
  preferenceUsed: RoutingPreference;
  selectionSource?: 'jev' | 'deterministic_table';
  jevRationale?: string;
  routingSlot?: RoutingTaskSlot;
  explanation: string;
  actualCostUsd?: number;
  actualTokens?: number;
  verificationOutcome?: 'verified_success' | 'failed' | 'pending';
  escalatedFromModelId?: string;
  decidedAt: string;
};

export type EscalationDecision =
  | { escalate: true; nextModel: ModelRegistryEntry; estimatedRemainingCostUsd: number | null; reason: string }
  | { escalate: false; retrySameModel: boolean; stopReason: string; requireApproval?: boolean };

export type OperationalOutcomeRecord = {
  id: string;
  decisionId?: string;
  taskId?: string;
  employeeId?: string;
  taskCategory: string;
  domains: ModelCapabilityDomain[];
  complexity: TaskComplexityLevel;
  modelEntryId: string;
  provider: ModelProviderId;
  runtime: string;
  skillIds: string[];
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
  reportedCostUsd?: number;
  estimatedCostUsd?: number;
  retries: number;
  repairEffortMinutes?: number;
  verificationOutcome: 'verified_success' | 'failed' | 'unverified';
  humanCorrections?: number;
  confidential?: boolean;
  allowConfidentialLearning?: boolean;
  recordedAt: string;
};

export type ModelLifecycleEvent = {
  id: string;
  kind: 'new_model' | 'deprecated' | 'retired' | 'price_change' | 'capability_change' | 'availability_change';
  modelId: string;
  provider: ModelProviderId;
  summary: string;
  detail?: string;
  detectedAt: string;
  acknowledged?: boolean;
};

export type ModelEvaluationCase = {
  id: string;
  title: string;
  domain: ModelCapabilityDomain;
  complexity: TaskComplexityLevel;
  prompt: string;
  requiredTerms?: string[];
  jsonKeys?: string[];
  requireToolCall?: string;
};

export type ModelEvaluationRun = {
  id: string;
  startedAt: string;
  finishedAt: string;
  mode: 'deterministic' | 'live';
  suiteTitle: string;
  budgetUsd: number;
  totalCostUsd: number;
  results: Array<{
    modelId: string;
    domain: ModelCapabilityDomain;
    passed: number;
    total: number;
    score: number;
    avgLatencyMs: number;
    costUsd: number;
    costPerSuccessUsd: number | null;
    caseDetails: Array<{ caseId: string; ok: boolean; detail: string }>;
  }>;
};

export type ModelRegistryStore = {
  version: '1.0.0';
  entries: ModelRegistryEntry[];
  routingTable?: VerifiedRoutingTable;
  defaultPolicy: RoutingPolicyConfig;
  scopedPolicies?: {
    position?: Record<string, Partial<RoutingPolicyConfig>>;
    employee?: Record<string, EmployeeModelConstraints>;
    project?: Record<string, Partial<RoutingPolicyConfig>>;
  };
  routingHistory: RoutingDecisionRecord[];
  outcomes: OperationalOutcomeRecord[];
  lifecycleEvents: ModelLifecycleEvent[];
  lastRefreshAt?: string;
};
