import type {
  AiCompletionRequest,
  AiCompletionResult,
  AiProvider,
  AiProviderKind,
} from './types.js';

export type OpenAiCompatibleOptions = {
  baseUrl: string;
  model: string;
  apiKey?: string;
  /** When true, omit `response_format: { type: 'json_object' }` even if request asks for JSON (e.g. models with jsonModeOk === false). */
  skipResponseFormat?: boolean;
  /** When true, do not silently drop `response_format` and retry on HTTP 400 JSON-mode errors (used for strict capability probes). */
  disableResponseFormatFallback?: boolean;
  /** Injected fetch for tests. */
  fetchImpl?: typeof fetch;
};

export type ListModelsResult =
  | { ok: true; models: string[] }
  | {
      ok: false;
      code: 'network' | 'provider_error' | 'invalid_response' | 'missing_base_url';
      message: string;
    };

function authHeaders(apiKey?: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
  };
}

/**
 * Discover model ids from an OpenAI-compatible `GET /models` endpoint (LM Studio, etc.).
 */
export async function listOpenAiCompatibleModels(options: {
  baseUrl: string;
  apiKey?: string;
  fetchImpl?: typeof fetch;
}): Promise<ListModelsResult> {
  const base = options.baseUrl.trim().replace(/\/$/, '');
  if (!base) {
    return { ok: false, code: 'missing_base_url', message: 'Base URL is required to list models.' };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(`${base}/models`, {
      method: 'GET',
      headers: authHeaders(options.apiKey),
    });
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      return {
        ok: false,
        code: 'provider_error',
        message: `Provider HTTP ${response.status}: ${body.slice(0, 200)}`,
      };
    }

    const json = (await response.json()) as { data?: unknown };
    if (!Array.isArray(json.data)) {
      return {
        ok: false,
        code: 'invalid_response',
        message: 'Provider /models response missing data array',
      };
    }

    const models = [
      ...new Set(
        json.data
          .map((row) =>
            row && typeof row === 'object' && typeof (row as { id?: unknown }).id === 'string'
              ? (row as { id: string }).id.trim()
              : '',
          )
          .filter(Boolean),
      ),
    ].sort((a, b) => a.localeCompare(b));

    return { ok: true, models };
  } catch (err) {
    return {
      ok: false,
      code: 'network',
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * OpenAI-compatible chat completions adapter (LM Studio, local gateways, etc.).
 */
export class OpenAiCompatibleProvider implements AiProvider {
  readonly kind: AiProviderKind = 'openai_compatible';

  constructor(private readonly options: OpenAiCompatibleOptions) {}

  async complete(request: AiCompletionRequest): Promise<AiCompletionResult> {
    const started = Date.now();
    const base = this.options.baseUrl.replace(/\/$/, '');
    const url = `${base}/chat/completions`;
    const fetchImpl = this.options.fetchImpl ?? fetch;
    let tokenField: 'max_tokens' | 'max_completion_tokens' = 'max_tokens';
    let includeTemperature = true;
    let includeResponseFormat = request.responseFormat === 'json' && this.options.skipResponseFormat !== true;
    let responseFormatFallbackUsed = false;
    let responseFormatError: string | undefined;

    const post = (
      field: 'max_tokens' | 'max_completion_tokens',
      withTemperature: boolean,
      withResponseFormat: boolean,
    ) =>
      fetchImpl(url, {
        method: 'POST',
        headers: authHeaders(this.options.apiKey),
        body: JSON.stringify({
          model: this.options.model,
          messages: request.messages,
          ...(withTemperature ? { temperature: request.temperature ?? 0.2 } : {}),
          ...(request.maxTokens ? { [field]: request.maxTokens } : {}),
          ...(withResponseFormat
            ? { response_format: { type: 'json_object' } }
            : {}),
        }),
      });

    try {
      let response = await post(tokenField, includeTemperature, includeResponseFormat);

      for (let attempt = 0; attempt < 3 && !response.ok && response.status === 400; attempt += 1) {
        const rejected = await response.text().catch(() => '');
        const nextField: 'max_tokens' | 'max_completion_tokens' =
          tokenField === 'max_tokens' && /max_tokens/.test(rejected) && /max_completion_tokens/.test(rejected)
            ? 'max_completion_tokens'
            : tokenField;
        const nextTemperature: boolean = includeTemperature && /unsupported/i.test(rejected) && /temperature/i.test(rejected)
          ? false
          : includeTemperature;
        const nextResponseFormat: boolean =
          includeResponseFormat
          && this.options.disableResponseFormatFallback !== true
          && /json mode|response_format/i.test(rejected)
            ? false
            : includeResponseFormat;
        if (
          nextField === tokenField
          && nextTemperature === includeTemperature
          && nextResponseFormat === includeResponseFormat
        ) {
          return {
            ok: false,
            code: 'provider_error',
            message: `Provider HTTP ${response.status}: ${rejected.slice(0, 500)}`,
            provider: 'openai_compatible',
          };
        }
        if (includeResponseFormat && !nextResponseFormat) {
          responseFormatFallbackUsed = true;
          responseFormatError = rejected.slice(0, 500);
        }
        tokenField = nextField;
        includeTemperature = nextTemperature;
        includeResponseFormat = nextResponseFormat;
        response = await post(tokenField, includeTemperature, includeResponseFormat);
      }

      if (!response.ok) {
        const body = await response.text().catch(() => '');
        return {
          ok: false,
          code: 'provider_error',
          message: `Provider HTTP ${response.status}: ${body.slice(0, 500)}`,
          provider: 'openai_compatible',
        };
      }

      const json = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number; cost?: number };
      };
      const text = json.choices?.[0]?.message?.content;
      if (typeof text !== 'string' || text.length === 0) {
        return {
          ok: false,
          code: 'invalid_response',
          message: 'Provider returned empty content',
          provider: 'openai_compatible',
        };
      }

      const usage = json.usage && typeof json.usage === 'object'
        ? {
          ...(typeof json.usage.prompt_tokens === 'number' ? { promptTokens: json.usage.prompt_tokens } : {}),
          ...(typeof json.usage.completion_tokens === 'number' ? { completionTokens: json.usage.completion_tokens } : {}),
          ...(typeof json.usage.total_tokens === 'number' ? { totalTokens: json.usage.total_tokens } : {}),
          ...(typeof json.usage.cost === 'number' ? { reportedCostUsd: json.usage.cost } : {}),
        }
        : undefined;

      return {
        ok: true,
        text,
        provider: 'openai_compatible',
        model: this.options.model,
        latencyMs: Date.now() - started,
        ...(usage && Object.keys(usage).length ? { usage } : {}),
        ...(responseFormatFallbackUsed
          ? { responseFormatFallbackUsed: true, ...(responseFormatError ? { responseFormatError } : {}) }
          : {}),
      };
    } catch (err) {
      return {
        ok: false,
        code: 'network',
        message: err instanceof Error ? err.message : String(err),
        provider: 'openai_compatible',
      };
    }
  }
}
