export type AiProviderKind = 'mock' | 'openai_compatible';

export type AiProviderConfig = {
  enabled: boolean;
  kind: AiProviderKind;
  /** Base URL for OpenAI-compatible APIs (e.g. http://127.0.0.1:1234/v1). */
  baseUrl?: string;
  model?: string;
  /** Optional API key; never stored in canonical library. */
  apiKey?: string;
};

export type AiMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

export type AiCompletionRequest = {
  messages: AiMessage[];
  /** Expected JSON schema name for structured tasks. */
  responseFormat?: 'text' | 'json';
  temperature?: number;
  /** Completion length cap for long drafts such as a channel remix. */
  maxTokens?: number;
};

export type AiTokenUsage = {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  reportedCostUsd?: number;
};

export type AiCompletionResult =
  | {
      ok: true;
      text: string;
      provider: AiProviderKind;
      model: string;
      latencyMs: number;
      usage?: AiTokenUsage;
      /** True when the provider rejected `response_format` with HTTP 400 and succeeded after retrying plain chat. */
      responseFormatFallbackUsed?: boolean;
      /** Upstream HTTP 400 error body that triggered the response_format fallback. */
      responseFormatError?: string;
    }
  | {
      ok: false;
      code: 'disabled' | 'provider_error' | 'network' | 'invalid_response' | 'escalation_blocked';
      message: string;
      provider: AiProviderKind;
    };

export interface AiProvider {
  readonly kind: AiProviderKind;
  complete(request: AiCompletionRequest): Promise<AiCompletionResult>;
}

export type BoundedAiTask =
  | 'summarise_asset'
  | 'suggest_tags'
  | 'propose_relationships'
  | 'explain_coverage_gaps'
  | 'score_publication_appeal'
  | 'add_new_asset'
  | 'generate_marketing_variants'
  | 'analyze_marketing_effectiveness'
  | 'rewrite_journal_remix';

export type AiProposal = {
  id: string;
  task: BoundedAiTask;
  entityId: string;
  entityType: string;
  status: 'pending' | 'approved' | 'rejected' | 'applied';
  createdAt: string;
  provider: AiProviderKind;
  model: string;
  provenance: {
    contextScope: string;
    focusId?: string;
    disclosedPaths: string[];
    sentExternally: boolean;
  };
  /** Structured payload validated before surfacing. */
  payload: Record<string, unknown>;
  rawText?: string;
  validationNotes: string[];
};
