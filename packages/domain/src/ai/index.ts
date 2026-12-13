export type {
  AiProviderKind,
  AiProviderConfig,
  AiMessage,
  AiCompletionRequest,
  AiCompletionResult,
  AiProvider,
  BoundedAiTask,
  AiProposal,
} from './types.js';
export { MockAiProvider } from './mockProvider.js';
export {
  OpenAiCompatibleProvider,
  listOpenAiCompatibleModels,
} from './openaiCompatibleProvider.js';
export type { ListModelsResult } from './openaiCompatibleProvider.js';
export { createAiProvider, assertNoSilentEscalation } from './createProvider.js';
export { runBoundedAiTask, describeDisclosure } from './runTask.js';
export type { JournalRemixRewriteContext } from './journalRemixRewrite.js';
export type { RunAiTaskInput, RunAiTaskResult, AvailableIpHint } from './runTask.js';
export { inspectSourcePaths, formatInspectionsForPrompt } from './sourceInspection.js';
export type { SourceInspection } from './sourceInspection.js';
export {
  roleForTask,
  resolveModelForRole,
  resolveModelForTask,
  defaultRegistry,
} from './modelRegistry.js';
export type { AiRole, RegisteredModel, ModelRegistry } from './modelRegistry.js';
export { buildContextEnvelope } from './contextEnvelope.js';
export type { ContextEnvelope } from './contextEnvelope.js';
export {
  MARKETING_VARIANTS_TASK_VERSION,
  LEGACY_MARKETING_VARIANTS_TASK_VERSIONS,
  MAX_MARKETING_BRAND_GUIDANCE,
  MAX_MARKETING_CONTEXT_CHARS,
  MAX_MARKETING_IDEAS,
  MAX_MARKETING_SOURCE_DOCUMENTS,
  decideMarketingVariant,
  isMarketingVariantsPayload,
  marketingContextSize,
  normalizeMarketingChannels,
  validateMarketingVariantsPayload,
} from './marketingGeneration.js';
export {
  MAX_MARKETING_ANALYSIS_CONTEXT_CHARS,
  isMarketingAnalysisPayload,
  marketingAnalysisContextSize,
  validateMarketingAnalysisPayload,
} from './marketingAnalysis.js';
export type {
  MarketingAnalysisContext,
  MarketingAnalysisPayload,
  MarketingAnalysisRecommendation,
} from './marketingAnalysis.js';
export type {
  MarketingAngle,
  MarketingClaim,
  MarketingContextRecord,
  MarketingContextSource,
  MarketingDocumentRef,
  MarketingGenerationContext,
  MarketingProfileContext,
  MarketingStrategyDraft,
  MarketingVariantDraft,
  MarketingVariantsPayload,
} from './marketingGeneration.js';
