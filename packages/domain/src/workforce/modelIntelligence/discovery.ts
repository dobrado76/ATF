import {
  applyPublishedProfileToEntry,
  buildPublishedEvidenceRecord,
  classifyNonChatUtilityModel,
  isNonChatUtilityModel,
  isSpecialisedNonChatVariant,
  lookupPublishedCapabilityProfile,
} from './publishedProfiles.js';
import type {
  DomainCapabilityRating,
  ModelAvailabilityState,
  ModelLifecycleEvent,
  ModelMetadata,
  ModelPricing,
  ModelProviderId,
  ModelRegistryEntry,
} from './types.js';

export type ProviderConnectionInput = {
  id: string;
  name: string;
  provider: ModelProviderId;
  baseUrl: string;
  apiKey?: string;
  enabled?: boolean;
};

export type ReferencePriceEntry = {
  inputPerMillion: number;
  outputPerMillion: number;
  cachedInputPerMillion?: number;
  contextWindow?: number;
  maxOutputTokens?: number;
  toolCalling?: boolean;
  structuredOutput?: boolean;
  reasoningControls?: boolean;
  effectiveDate: string;
  source: string;
};

/**
 * Refreshable pricing/metadata reference table (used only when provider API omits pricing;
 * never overrides explicit provider-reported pricing or manual overrides, and never fabricates
 * prices for unlisted models — unlisted models stay `confidence: 'unknown'`).
 */
export const DEFAULT_PRICING_REFERENCES: Record<string, ReferencePriceEntry> = {
  // OpenAI
  'gpt-5.4': { inputPerMillion: 2.5, outputPerMillion: 15, cachedInputPerMillion: 0.25, contextWindow: 400_000, maxOutputTokens: 128_000, toolCalling: true, structuredOutput: true, reasoningControls: true, effectiveDate: '2026-06-01', source: 'reference-catalog' },
  'gpt-5.2': { inputPerMillion: 1.75, outputPerMillion: 14, cachedInputPerMillion: 0.175, contextWindow: 400_000, maxOutputTokens: 128_000, toolCalling: true, structuredOutput: true, reasoningControls: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'gpt-5': { inputPerMillion: 1.25, outputPerMillion: 10, cachedInputPerMillion: 0.125, contextWindow: 400_000, maxOutputTokens: 128_000, toolCalling: true, structuredOutput: true, reasoningControls: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'gpt-5-mini': { inputPerMillion: 0.25, outputPerMillion: 2, cachedInputPerMillion: 0.025, contextWindow: 400_000, maxOutputTokens: 128_000, toolCalling: true, structuredOutput: true, reasoningControls: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'gpt-5-nano': { inputPerMillion: 0.05, outputPerMillion: 0.4, cachedInputPerMillion: 0.005, contextWindow: 400_000, maxOutputTokens: 128_000, toolCalling: true, structuredOutput: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'gpt-4.1': { inputPerMillion: 2, outputPerMillion: 8, cachedInputPerMillion: 0.5, contextWindow: 1_047_576, maxOutputTokens: 32_768, toolCalling: true, structuredOutput: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'gpt-4.1-mini': { inputPerMillion: 0.4, outputPerMillion: 1.6, cachedInputPerMillion: 0.1, contextWindow: 1_047_576, maxOutputTokens: 32_768, toolCalling: true, structuredOutput: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'gpt-4.1-nano': { inputPerMillion: 0.1, outputPerMillion: 0.4, cachedInputPerMillion: 0.025, contextWindow: 1_047_576, maxOutputTokens: 32_768, toolCalling: true, structuredOutput: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'gpt-4o-mini': { inputPerMillion: 0.15, outputPerMillion: 0.6, cachedInputPerMillion: 0.075, contextWindow: 128_000, maxOutputTokens: 16_384, toolCalling: true, structuredOutput: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'gpt-4o': { inputPerMillion: 2.5, outputPerMillion: 10, cachedInputPerMillion: 1.25, contextWindow: 128_000, maxOutputTokens: 16_384, toolCalling: true, structuredOutput: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'o4-mini': { inputPerMillion: 1.1, outputPerMillion: 4.4, cachedInputPerMillion: 0.275, contextWindow: 200_000, maxOutputTokens: 100_000, toolCalling: true, structuredOutput: true, reasoningControls: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'o3': { inputPerMillion: 2, outputPerMillion: 8, cachedInputPerMillion: 0.5, contextWindow: 200_000, maxOutputTokens: 100_000, toolCalling: true, structuredOutput: true, reasoningControls: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'o3-mini': { inputPerMillion: 1.1, outputPerMillion: 4.4, contextWindow: 200_000, maxOutputTokens: 100_000, toolCalling: true, reasoningControls: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'o1': { inputPerMillion: 15, outputPerMillion: 60, cachedInputPerMillion: 7.5, contextWindow: 200_000, maxOutputTokens: 100_000, toolCalling: true, reasoningControls: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },

  // Anthropic
  'claude-opus-4-6': { inputPerMillion: 15, outputPerMillion: 75, cachedInputPerMillion: 1.5, contextWindow: 200_000, maxOutputTokens: 64_000, toolCalling: true, reasoningControls: true, effectiveDate: '2026-06-01', source: 'reference-catalog' },
  'claude-opus-4-5': { inputPerMillion: 15, outputPerMillion: 75, cachedInputPerMillion: 1.5, contextWindow: 200_000, maxOutputTokens: 64_000, toolCalling: true, reasoningControls: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'claude-opus-4': { inputPerMillion: 15, outputPerMillion: 75, cachedInputPerMillion: 1.5, contextWindow: 200_000, maxOutputTokens: 32_000, toolCalling: true, reasoningControls: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'claude-sonnet-4-6': { inputPerMillion: 3, outputPerMillion: 15, cachedInputPerMillion: 0.3, contextWindow: 200_000, maxOutputTokens: 64_000, toolCalling: true, reasoningControls: true, effectiveDate: '2026-06-01', source: 'reference-catalog' },
  'claude-sonnet-4-5': { inputPerMillion: 3, outputPerMillion: 15, cachedInputPerMillion: 0.3, contextWindow: 200_000, maxOutputTokens: 64_000, toolCalling: true, reasoningControls: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'claude-sonnet-4': { inputPerMillion: 3, outputPerMillion: 15, cachedInputPerMillion: 0.3, contextWindow: 200_000, maxOutputTokens: 64_000, toolCalling: true, reasoningControls: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'claude-haiku-4-5': { inputPerMillion: 1, outputPerMillion: 5, cachedInputPerMillion: 0.1, contextWindow: 200_000, maxOutputTokens: 64_000, toolCalling: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'claude-3-7-sonnet': { inputPerMillion: 3, outputPerMillion: 15, cachedInputPerMillion: 0.3, contextWindow: 200_000, maxOutputTokens: 64_000, toolCalling: true, reasoningControls: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'claude-3-5-sonnet': { inputPerMillion: 3, outputPerMillion: 15, cachedInputPerMillion: 0.3, contextWindow: 200_000, maxOutputTokens: 8_192, toolCalling: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'claude-3-5-haiku': { inputPerMillion: 0.8, outputPerMillion: 4, cachedInputPerMillion: 0.08, contextWindow: 200_000, maxOutputTokens: 8_192, toolCalling: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },

  // Google Gemini
  'gemini-2.5-pro': { inputPerMillion: 1.25, outputPerMillion: 10, cachedInputPerMillion: 0.3125, contextWindow: 1_000_000, maxOutputTokens: 65_536, toolCalling: true, structuredOutput: true, reasoningControls: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'gemini-2.5-flash': { inputPerMillion: 0.15, outputPerMillion: 0.6, cachedInputPerMillion: 0.0375, contextWindow: 1_000_000, maxOutputTokens: 65_536, toolCalling: true, structuredOutput: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'gemini-2.5-flash-lite': { inputPerMillion: 0.1, outputPerMillion: 0.4, contextWindow: 1_000_000, maxOutputTokens: 65_536, toolCalling: true, structuredOutput: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'gemini-2.0-flash': { inputPerMillion: 0.1, outputPerMillion: 0.4, contextWindow: 1_000_000, maxOutputTokens: 8_192, toolCalling: true, structuredOutput: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },

  // xAI / Grok
  'grok-4': { inputPerMillion: 3, outputPerMillion: 15, cachedInputPerMillion: 0.75, contextWindow: 256_000, maxOutputTokens: 64_000, toolCalling: true, structuredOutput: true, reasoningControls: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'grok-3': { inputPerMillion: 3, outputPerMillion: 15, contextWindow: 131_072, maxOutputTokens: 32_768, toolCalling: true, structuredOutput: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'grok-3-mini': { inputPerMillion: 0.3, outputPerMillion: 0.5, contextWindow: 131_072, maxOutputTokens: 32_768, toolCalling: true, reasoningControls: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },

  // DeepSeek
  'deepseek-reasoner': { inputPerMillion: 0.55, outputPerMillion: 2.19, cachedInputPerMillion: 0.14, contextWindow: 128_000, maxOutputTokens: 64_000, toolCalling: true, reasoningControls: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'deepseek-r1': { inputPerMillion: 0.55, outputPerMillion: 2.19, cachedInputPerMillion: 0.14, contextWindow: 128_000, maxOutputTokens: 64_000, toolCalling: true, reasoningControls: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'deepseek-chat': { inputPerMillion: 0.27, outputPerMillion: 1.1, cachedInputPerMillion: 0.07, contextWindow: 128_000, maxOutputTokens: 8_192, toolCalling: true, structuredOutput: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
  'deepseek-v3': { inputPerMillion: 0.27, outputPerMillion: 1.1, cachedInputPerMillion: 0.07, contextWindow: 128_000, maxOutputTokens: 8_192, toolCalling: true, structuredOutput: true, effectiveDate: '2026-01-01', source: 'reference-catalog' },
};

export function inferModelFamily(providerModelId: string): string {
  const clean = providerModelId.split('/').pop() ?? providerModelId;
  return clean.replace(/-\d{8}$|-latest$|:free$/i, '').toLowerCase();
}

function isKnownVisionChatModelId(providerModelId: string, provider?: ModelProviderId): boolean {
  if (isNonChatUtilityModel(providerModelId, provider) || isSpecialisedNonChatVariant(providerModelId)) return false;
  const bare = (providerModelId.trim().toLowerCase().replace(/^models\//, '').split('/').pop() ?? '').split(':')[0] ?? '';
  if (!bare) return false;
  if (/^(?:gpt-4o|gpt-4\.1|gpt-5|gpt-6)(?:[.-]|$)/i.test(bare)) return true;
  if (/^claude-(?:3[.-][57]|4|5|opus-4|sonnet-4|haiku-4|opus-5|sonnet-5|fable)/i.test(bare)) return true;
  if (/^gemini-(?:2(?:\.\d+)?|3(?:\.\d+)?|4(?:\.\d+)?)(?:[.-]|$)/i.test(bare) && !/embedding/i.test(bare)) return true;
  if (/^(?:cursor-)?grok-4(?:[.-]|$)/i.test(bare)) return true;
  return false;
}

export function buildModelEntryId(input: {
  provider: ModelProviderId;
  connectionId?: string;
  providerModelId: string;
  quantisation?: string;
}): string {
  return [
    input.provider,
    input.connectionId || 'default',
    input.providerModelId.trim(),
    input.quantisation?.trim() || 'default',
  ].join('::');
}

function unknownPricing(source: string): ModelPricing {
  return {
    currency: 'USD',
    billingUnit: 'unknown',
    priceSource: source,
    confidence: 'unknown',
  };
}

function localPricing(source: string, now: string): ModelPricing {
  return {
    currency: 'USD',
    billingUnit: 'local_compute',
    inputPerMillion: 0,
    outputPerMillion: 0,
    priceSource: source,
    lastVerifiedAt: now,
    confidence: 'verified',
  };
}

function lookupReferencePrice(
  providerModelId: string,
  references: Record<string, ReferencePriceEntry>,
  provider?: ModelProviderId,
): ReferencePriceEntry | undefined {
  if (isNonChatUtilityModel(providerModelId, provider) || isSpecialisedNonChatVariant(providerModelId)) {
    return undefined;
  }
  const lower = providerModelId.toLowerCase();
  if (references[lower]) return references[lower];
  const bare = (lower.split('/').pop() ?? lower).replace(/:[a-z0-9_-]+$/i, '');
  const normalized = bare.replace(/claude-(\d+)\.(\d+)-/, 'claude-$1-$2-').replace(/claude-(opus|sonnet|haiku)-(\d+)\.(\d+)/, 'claude-$1-$2-$3');
  if (references[bare]) return references[bare];
  if (references[normalized]) return references[normalized];
  // Match longest prefix first so e.g. `gpt-5-mini` beats `gpt-5` and `o3-mini` beats `o3`.
  const keys = Object.keys(references).sort((a, b) => b.length - a.length);
  for (const key of keys) {
    if (normalized === key || normalized.startsWith(`${key}-`)) return references[key];
  }
  return undefined;
}

function authHeaders(provider: ModelProviderId, apiKey?: string): Record<string, string> {
  if (provider === 'anthropic') {
    return {
      'Content-Type': 'application/json',
      ...(apiKey ? { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' } : {}),
    };
  }
  return {
    'Content-Type': 'application/json',
    ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
  };
}

function isLoopbackUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === '127.0.0.1' || host === 'localhost' || host === '::1';
  } catch {
    return false;
  }
}

export type DiscoveryAdapterResult = {
  ok: boolean;
  entries: ModelRegistryEntry[];
  error?: string;
};

/**
 * Discover models from a configured provider without performing any paid inference.
 * Supports OpenAI, Anthropic, Gemini, OpenRouter (with pricing/context), Grok, LM Studio
 * (both /v1/models and native /api/v1/models metadata), and generic OpenAI-compatible servers.
 */
export async function discoverModelsForConnection(input: {
  connection: ProviderConnectionInput;
  fetchImpl?: typeof fetch;
  pricingReferences?: Record<string, ReferencePriceEntry>;
  now?: string;
}): Promise<DiscoveryAdapterResult> {
  const now = input.now ?? new Date().toISOString();
  const base = input.connection.baseUrl.trim().replace(/\/$/, '');
  if (!base) {
    return { ok: false, entries: [], error: 'Base URL is required.' };
  }
  const fetchImpl = input.fetchImpl ?? fetch;
  const refs = input.pricingReferences ?? DEFAULT_PRICING_REFERENCES;
  const provider = input.connection.provider;
  const isLocal = provider === 'lm_studio' || isLoopbackUrl(base);

  let url = `${base}/models`;
  if (provider === 'gemini' && !base.includes('/openai')) {
    url = `${base}/models${input.connection.apiKey ? `?key=${encodeURIComponent(input.connection.apiKey)}` : ''}`;
  } else if (provider === 'openrouter' && !base.endsWith('/api/v1')) {
    url = `${base}/models`;
  }

  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: authHeaders(provider, input.connection.apiKey),
    });
    if (!response.ok) {
      return { ok: false, entries: [], error: `Provider HTTP ${response.status}` };
    }
    const json = (await response.json()) as Record<string, unknown>;
    const rawRows = Array.isArray(json.data)
      ? json.data
      : Array.isArray(json.models)
        ? json.models
        : [];

    // Optional LM Studio native metadata enrichment (/api/v1/models or /api/v0/models).
    const nativeMeta = new Map<string, Record<string, unknown>>();
    if (provider === 'lm_studio') {
      const rootOrigin = base.replace(/\/v1$/, '');
      for (const nativePath of ['/api/v1/models', '/api/v0/models']) {
        try {
          const nativeRes = await fetchImpl(`${rootOrigin}${nativePath}`, { method: 'GET' });
          if (!nativeRes.ok) continue;
          const nativeJson = (await nativeRes.json()) as { data?: unknown[]; models?: unknown[] };
          const rows = Array.isArray(nativeJson.data) ? nativeJson.data : Array.isArray(nativeJson.models) ? nativeJson.models : [];
          for (const row of rows) {
            if (row && typeof row === 'object') {
              const rec = row as Record<string, unknown>;
              const id = String(rec.id ?? rec.key ?? rec.name ?? '');
              if (id) nativeMeta.set(id, rec);
            }
          }
          break;
        } catch {
          // Native endpoint optional.
        }
      }
    }

    const entries: ModelRegistryEntry[] = [];
    for (const row of rawRows) {
      if (!row || typeof row !== 'object') continue;
      const rec = row as Record<string, unknown>;
      const rawId = typeof rec.id === 'string'
        ? rec.id
        : typeof rec.name === 'string'
          ? rec.name.replace(/^models\//, '')
          : '';
      if (!rawId) continue;

      const native = nativeMeta.get(rawId);
      const quant = typeof native?.quantization === 'string'
        ? native.quantization
        : typeof rec.quantization === 'string'
          ? rec.quantization
          : undefined;
      const supportedGenMethods = Array.isArray(rec.supportedGenerationMethods)
        ? rec.supportedGenerationMethods.map(String)
        : undefined;
      const isBidiOnlyGemini = Boolean(
        supportedGenMethods
        && supportedGenMethods.length > 0
        && !supportedGenMethods.includes('generateContent')
        && supportedGenMethods.includes('bidiGenerateContent'),
      );
      const isEmbedOnlyGemini = Boolean(
        supportedGenMethods
        && supportedGenMethods.length > 0
        && !supportedGenMethods.includes('generateContent')
        && (supportedGenMethods.includes('embedContent') || supportedGenMethods.includes('batchEmbedContents')),
      );
      const lacksGenerateContent = Boolean(
        supportedGenMethods
        && supportedGenMethods.length > 0
        && !supportedGenMethods.includes('generateContent'),
      );

      const utility = classifyNonChatUtilityModel(rawId, provider)
        ?? (isBidiOnlyGemini
          ? {
            category: 'realtime_audio' as const,
            label: 'Realtime Audio',
            modalities: { textIn: true, textOut: false, audio: true },
            runtimeCompatibility: ['realtime_audio' as const],
          }
          : isEmbedOnlyGemini
            ? {
              category: 'embedding' as const,
              label: 'Embeddings',
              modalities: { textIn: true, textOut: false },
              runtimeCompatibility: ['embedding' as const],
            }
            : lacksGenerateContent
              ? {
                category: 'legacy_completion' as const,
                label: 'Non-Chat Endpoint',
                modalities: { textIn: true, textOut: false },
                runtimeCompatibility: [],
              }
              : undefined);

      const refPrice = utility ? undefined : lookupReferencePrice(rawId, refs, provider);

      // Parse OpenRouter / Gemini / Anthropic / LM Studio metadata strictly when supplied.
      const orPricing = rec.pricing && typeof rec.pricing === 'object' ? rec.pricing as Record<string, unknown> : undefined;
      const promptUsdPerToken = orPricing?.prompt !== undefined ? Number(orPricing.prompt) : NaN;
      const completionUsdPerToken = orPricing?.completion !== undefined ? Number(orPricing.completion) : NaN;

      let pricing: ModelPricing;
      if (isLocal) {
        pricing = localPricing(`${provider}-local`, now);
      } else if (Number.isFinite(promptUsdPerToken) && Number.isFinite(completionUsdPerToken)) {
        pricing = {
          currency: 'USD',
          billingUnit: 'per_1m_tokens',
          inputPerMillion: Number((promptUsdPerToken * 1_000_000).toFixed(6)),
          outputPerMillion: Number((completionUsdPerToken * 1_000_000).toFixed(6)),
          priceSource: `${provider}-api`,
          lastVerifiedAt: now,
          confidence: 'verified',
        };
      } else if (refPrice) {
        pricing = {
          currency: 'USD',
          billingUnit: 'per_1m_tokens',
          inputPerMillion: refPrice.inputPerMillion,
          outputPerMillion: refPrice.outputPerMillion,
          ...(refPrice.cachedInputPerMillion !== undefined ? { cachedInputPerMillion: refPrice.cachedInputPerMillion } : {}),
          priceSource: refPrice.source,
          effectiveDate: refPrice.effectiveDate,
          lastVerifiedAt: now,
          confidence: 'estimated',
        };
      } else {
        pricing = unknownPricing(`${provider}-discovery`);
      }

      const contextWindow = typeof rec.context_length === 'number'
        ? rec.context_length
        : typeof rec.inputTokenLimit === 'number'
          ? rec.inputTokenLimit
          : typeof native?.max_context_length === 'number'
            ? native.max_context_length
            : refPrice?.contextWindow;

      const maxOutputTokens = typeof rec.max_output_tokens === 'number'
        ? rec.max_output_tokens
        : typeof rec.outputTokenLimit === 'number'
          ? rec.outputTokenLimit
          : refPrice?.maxOutputTokens;

      const arch = rec.architecture && typeof rec.architecture === 'object' ? rec.architecture as Record<string, unknown> : undefined;
      const inputMods = Array.isArray(arch?.input_modalities) ? arch!.input_modalities.map(String) : [];
      const supportedParams = Array.isArray(rec.supported_parameters) ? rec.supported_parameters.map(String) : [];

      const sources: ModelMetadata['sources'] = {
        discovery: { source: `${provider}-api`, retrievedAt: now },
      };
      if (contextWindow !== undefined) sources.contextWindow = { source: rec.context_length ? `${provider}-api` : 'reference-catalog', retrievedAt: now };

      const deprecated = rec.deprecated === true || rec.lifecycle === 'deprecated';
      const availability: ModelAvailabilityState = deprecated
        ? 'deprecated'
        : input.connection.enabled === false
          ? 'disabled_by_policy'
          : 'discovered';

      const publishedProfile = utility ? undefined : lookupPublishedCapabilityProfile(rawId, provider);
      const hasVisionIn = !utility && (inputMods.includes('image') || isKnownVisionChatModelId(rawId, provider));

      const metadata: ModelMetadata = {
        ...(contextWindow !== undefined ? { contextWindow } : {}),
        ...(maxOutputTokens !== undefined ? { maxOutputTokens } : {}),
        modalities: utility
          ? { ...utility.modalities }
          : {
            textIn: true,
            textOut: true,
            ...(hasVisionIn ? { imageIn: true } : {}),
            ...(inputMods.includes('audio') ? { audio: true } : {}),
          },
        ...(utility
          ? { toolCalling: false }
          : supportedParams.includes('tools') || refPrice?.toolCalling !== undefined
            ? { toolCalling: supportedParams.includes('tools') || refPrice?.toolCalling === true }
            : {}),
        ...(!utility && (supportedParams.includes('structured_outputs') || refPrice?.structuredOutput !== undefined)
          ? { structuredOutput: supportedParams.includes('structured_outputs') || refPrice?.structuredOutput === true }
          : {}),
        ...(!utility && (supportedParams.includes('reasoning') || refPrice?.reasoningControls !== undefined)
          ? { reasoningControls: supportedParams.includes('reasoning') || refPrice?.reasoningControls === true }
          : {}),
        lifecycleState: deprecated ? 'deprecated' : 'active',
        sources,
      };

      const runtimeCompat: ModelRegistryEntry['runtimeCompatibility'] = utility
        ? [...utility.runtimeCompatibility]
        : ['openai_compatible', 'tool_loop'];

      entries.push({
        id: buildModelEntryId({
          provider,
          connectionId: input.connection.id,
          providerModelId: rawId,
          quantisation: quant,
        }),
        modelFamily: inferModelFamily(rawId),
        provider,
        connectionId: input.connection.id,
        providerModelId: rawId,
        displayName: typeof rec.display_name === 'string'
          ? rec.display_name
          : typeof rec.name === 'string'
            ? rec.name.replace(/^models\//, '')
            : rawId,
        endpoint: base,
        ...(quant ? { revisionOrAlias: quant } : {}),
        availability,
        isLocal,
        runtimeCompatibility: runtimeCompat,
        metadata,
        pricing,
        ...(isLocal
          ? {
            localState: {
              ...(typeof native?.state === 'string' ? { loaded: native.state === 'loaded' } : {}),
              ...(quant ? { quantisation: quant } : {}),
              ...(contextWindow !== undefined ? { contextLimit: contextWindow } : {}),
              downloadApprovedByUser: true,
            },
          }
          : {}),
        evidenceProfiles: {
          published: publishedProfile ? buildPublishedEvidenceRecord(publishedProfile, now) : {},
          mcc_benchmark: {},
          observed_operational: {},
        },
        lastDiscoveredAt: now,
      });
    }

    return { ok: true, entries };
  } catch (err) {
    return {
      ok: false,
      entries: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Merge newly discovered entries into the existing registry:
 * - Preserves existing ratings, manual pricing overrides, and telemetry.
 * - Marks missing entries from an unreachable connection as `temporarily_unavailable` (never deletes).
 * - Emits ModelLifecycleEvents for new models, deprecations, price changes, and availability shifts.
 */
export function reconcileDiscoveredModels(input: {
  existing: readonly ModelRegistryEntry[];
  discovered: readonly ModelRegistryEntry[];
  connectionId: string;
  discoverySucceeded: boolean;
  now?: string;
}): { entries: ModelRegistryEntry[]; events: ModelLifecycleEvent[] } {
  const now = input.now ?? new Date().toISOString();
  const events: ModelLifecycleEvent[] = [];
  const byId = new Map(input.existing.map((item) => [item.id, item]));
  const discoveredIds = new Set(input.discovered.map((item) => item.id));
  const next: ModelRegistryEntry[] = [];

  for (const existing of input.existing) {
    if (existing.connectionId !== input.connectionId) {
      next.push(existing);
      continue;
    }
    if (!input.discoverySucceeded) {
      if (existing.availability !== 'temporarily_unavailable') {
        events.push({
          id: `mle-unavail-${existing.id}-${now}`,
          kind: 'availability_change',
          modelId: existing.id,
          provider: existing.provider,
          summary: `${existing.displayName} marked temporarily unavailable (discovery offline).`,
          detectedAt: now,
        });
      }
      next.push({ ...existing, availability: 'temporarily_unavailable' });
      continue;
    }
    if (!discoveredIds.has(existing.id)) {
      if (existing.availability !== 'retired') {
        events.push({
          id: `mle-retire-${existing.id}-${now}`,
          kind: 'retired',
          modelId: existing.id,
          provider: existing.provider,
          summary: `${existing.displayName} no longer returned by ${existing.provider}; marked retired.`,
          detectedAt: now,
        });
      }
      next.push({ ...existing, availability: 'retired' });
    }
  }

  for (const fresh of input.discovered) {
    const prior = byId.get(fresh.id);
    if (!prior) {
      events.push({
        id: `mle-new-${fresh.id}-${now}`,
        kind: 'new_model',
        modelId: fresh.id,
        provider: fresh.provider,
        summary: `New model discovered: ${fresh.displayName} (${fresh.provider}).`,
        detectedAt: now,
      });
      next.push(applyPublishedProfileToEntry(fresh, now).entry);
      continue;
    }

    if (fresh.availability === 'deprecated' && prior.availability !== 'deprecated') {
      events.push({
        id: `mle-depr-${fresh.id}-${now}`,
        kind: 'deprecated',
        modelId: fresh.id,
        provider: fresh.provider,
        summary: `${fresh.displayName} is marked deprecated by ${fresh.provider}.`,
        detectedAt: now,
      });
    }

    if (
      prior.pricing.confidence !== 'unknown'
      && fresh.pricing.confidence !== 'unknown'
      && (prior.pricing.inputPerMillion !== fresh.pricing.inputPerMillion
        || prior.pricing.outputPerMillion !== fresh.pricing.outputPerMillion)
    ) {
      events.push({
        id: `mle-price-${fresh.id}-${now}`,
        kind: 'price_change',
        modelId: fresh.id,
        provider: fresh.provider,
        summary: `Price changed for ${fresh.displayName}: $${prior.pricing.inputPerMillion ?? '?'} -> $${fresh.pricing.inputPerMillion ?? '?'}/1M input.`,
        detectedAt: now,
      });
    }

    const priorReclassified = Boolean(prior.capabilityVerification?.reclassifiedFrom?.length);
    const merged: ModelRegistryEntry = {
      ...fresh,
      availability: prior.availability === 'disabled_by_policy'
        ? 'disabled_by_policy'
        : prior.availability === 'verified_callable' && fresh.availability === 'discovered'
          ? 'verified_callable'
          : fresh.availability,
      ...(priorReclassified ? { runtimeCompatibility: prior.runtimeCompatibility } : {}),
      metadata: {
        ...fresh.metadata,
        ...(prior.capabilityVerification?.jsonModeOk === false ? { structuredOutput: false } : {}),
        ...(prior.capabilityVerification?.toolCallOk === false ? { toolCalling: false } : {}),
        ...(priorReclassified ? { modalities: prior.metadata.modalities } : {}),
      },
      manualPricingOverride: prior.manualPricingOverride,
      evidenceProfiles: {
        published: { ...fresh.evidenceProfiles.published, ...prior.evidenceProfiles.published },
        mcc_benchmark: prior.evidenceProfiles.mcc_benchmark,
        observed_operational: prior.evidenceProfiles.observed_operational,
      },
      ...(prior.capabilityVerification ? { capabilityVerification: prior.capabilityVerification } : {}),
      latencyMsP50: prior.latencyMsP50,
      averageRetries: prior.averageRetries,
      lastVerifiedAt: prior.lastVerifiedAt,
      localState: fresh.localState ?? prior.localState,
    };
    next.push(applyPublishedProfileToEntry(merged, now).entry);
  }

  return { entries: next, events };
}

export function applyManualPricingOverride(
  entry: ModelRegistryEntry,
  override: Omit<ModelPricing, 'confidence' | 'priceSource'> & { priceSource?: string },
  now = new Date().toISOString(),
): ModelRegistryEntry {
  return {
    ...entry,
    manualPricingOverride: {
      ...override,
      priceSource: override.priceSource?.trim() || 'manual-override',
      lastVerifiedAt: now,
      confidence: 'manual_override',
    },
  };
}

export function effectivePricing(entry: Pick<ModelRegistryEntry, 'pricing' | 'manualPricingOverride'>): ModelPricing {
  return entry.manualPricingOverride ?? entry.pricing;
}

export function setPublishedRating(
  entry: ModelRegistryEntry,
  rating: Omit<DomainCapabilityRating, 'evidenceClass'>,
): ModelRegistryEntry {
  return {
    ...entry,
    evidenceProfiles: {
      ...entry.evidenceProfiles,
      published: {
        ...entry.evidenceProfiles.published,
        [rating.domain]: { ...rating, evidenceClass: 'published' },
      },
    },
  };
}

/** Synthetic connection id for models advertised by the GitHub Copilot CLI. */
export const COPILOT_CLI_CONNECTION_ID = 'copilot-cli';

export type CopilotCliModelInput = { id: string; label?: string };

/**
 * Build Model Intelligence catalog entries from GitHub Copilot CLI model ids.
 * Entries are `coding_agent` + `native_cli` so Softeng / Copilot engineer routes can match.
 * Pricing is subscription / unknown (never invent $0 token rates).
 */
export function discoverCopilotCliModels(input: {
  models: readonly CopilotCliModelInput[];
  connectionId?: string;
  now?: string;
}): { ok: true; entries: ModelRegistryEntry[] } {
  const now = input.now ?? new Date().toISOString();
  const connectionId = input.connectionId ?? COPILOT_CLI_CONNECTION_ID;
  const entries: ModelRegistryEntry[] = [];
  const seen = new Set<string>();

  for (const model of input.models) {
    const rawId = model.id?.trim();
    if (!rawId || seen.has(rawId)) continue;
    seen.add(rawId);
    const isAuto = rawId === 'auto';
    let entry: ModelRegistryEntry = {
      id: buildModelEntryId({
        provider: 'copilot',
        connectionId,
        providerModelId: rawId,
      }),
      modelFamily: inferModelFamily(rawId),
      provider: 'copilot',
      connectionId,
      providerModelId: rawId,
      displayName: model.label?.trim() || rawId,
      endpoint: 'copilot-cli',
      availability: 'discovered',
      isLocal: false,
      runtimeCompatibility: ['coding_agent', 'native_cli'],
      metadata: {
        contextWindow: 200_000,
        modalities: { textIn: true, textOut: true },
        toolCalling: true,
        lifecycleState: 'active',
        sources: { discovery: { source: 'copilot-cli-list-models', retrievedAt: now } },
      },
      pricing: {
        currency: 'USD',
        billingUnit: 'subscription',
        priceSource: 'copilot-cli',
        confidence: 'unknown',
        lastVerifiedAt: now,
      },
      evidenceProfiles: { published: {}, mcc_benchmark: {}, observed_operational: {} },
      lastDiscoveredAt: now,
    };
    const publishedProfile = lookupPublishedCapabilityProfile(rawId, 'copilot');
    if (publishedProfile) {
      entry = {
        ...entry,
        evidenceProfiles: {
          ...entry.evidenceProfiles,
          published: buildPublishedEvidenceRecord(publishedProfile, now),
        },
      };
    } else if (!isAuto && !classifyNonChatUtilityModel(rawId)) {
      // Provisional published priors so Level 3 Softeng tasks clear the competent floor
      // before MCC evaluation. Not mcc_benchmark — owners replace these via evaluation.
      for (const domain of ['software_development', 'debugging', 'agentic_completion', 'instruction_following'] as const) {
        entry = setPublishedRating(entry, {
          domain,
          score: 80,
          samples: 1,
          uncertainty: 12,
          source: 'copilot-cli-prior',
          lastEvaluatedAt: now,
        });
      }
    }
    entries.push(entry);
  }

  return { ok: true, entries };
}

/** Synthetic connection ids for curated specialised studio catalogs (ElevenLabs API & Google NotebookLM). */
export const ELEVENLABS_API_CONNECTION_ID = 'elevenlabs-api';
export const NOTEBOOKLM_STUDIO_CONNECTION_ID = 'notebooklm-studio';

type SpecialisedStudioSpec = {
  provider: ModelProviderId;
  connectionId: string;
  providerModelId: string;
  displayName: string;
  endpoint: string;
  billingUnit: ModelPricing['billingUnit'];
  priceSource: string;
  requestFee?: number;
  notes?: string;
};

const SPECIALISED_MEDIA_STUDIO_SPECS: readonly SpecialisedStudioSpec[] = [
  // --- ElevenLabs API (complete capability suite) ---
  {
    provider: 'elevenlabs',
    connectionId: ELEVENLABS_API_CONNECTION_ID,
    providerModelId: 'eleven_v3',
    displayName: 'ElevenLabs v3 (Expressive Multilingual TTS)',
    endpoint: 'https://api.elevenlabs.io/v1/text-to-speech',
    billingUnit: 'per_request',
    priceSource: 'elevenlabs-catalog',
  },
  {
    provider: 'elevenlabs',
    connectionId: ELEVENLABS_API_CONNECTION_ID,
    providerModelId: 'eleven_multilingual_v2',
    displayName: 'ElevenLabs Multilingual v2 (Lifelike TTS)',
    endpoint: 'https://api.elevenlabs.io/v1/text-to-speech',
    billingUnit: 'per_request',
    priceSource: 'elevenlabs-catalog',
  },
  {
    provider: 'elevenlabs',
    connectionId: ELEVENLABS_API_CONNECTION_ID,
    providerModelId: 'eleven_flash_v2_5',
    displayName: 'ElevenLabs Flash v2.5 (Ultra-Low Latency TTS)',
    endpoint: 'https://api.elevenlabs.io/v1/text-to-speech',
    billingUnit: 'per_request',
    priceSource: 'elevenlabs-catalog',
  },
  {
    provider: 'elevenlabs',
    connectionId: ELEVENLABS_API_CONNECTION_ID,
    providerModelId: 'eleven_turbo_v2_5',
    displayName: 'ElevenLabs Turbo v2.5 (Fast Balanced TTS)',
    endpoint: 'https://api.elevenlabs.io/v1/text-to-speech',
    billingUnit: 'per_request',
    priceSource: 'elevenlabs-catalog',
  },
  {
    provider: 'elevenlabs',
    connectionId: ELEVENLABS_API_CONNECTION_ID,
    providerModelId: 'scribe_v2',
    displayName: 'ElevenLabs Scribe v2 (Speech-to-Text & Diarization)',
    endpoint: 'https://api.elevenlabs.io/v1/speech-to-text',
    billingUnit: 'per_request',
    priceSource: 'elevenlabs-catalog',
  },
  {
    provider: 'elevenlabs',
    connectionId: ELEVENLABS_API_CONNECTION_ID,
    providerModelId: 'scribe_v1',
    displayName: 'ElevenLabs Scribe v1 (Multilingual STT)',
    endpoint: 'https://api.elevenlabs.io/v1/speech-to-text',
    billingUnit: 'per_request',
    priceSource: 'elevenlabs-catalog',
  },
  {
    provider: 'elevenlabs',
    connectionId: ELEVENLABS_API_CONNECTION_ID,
    providerModelId: 'eleven_sound_effects_v2',
    displayName: 'ElevenLabs Sound Effects v2 (Foley, SFX & Loops)',
    endpoint: 'https://api.elevenlabs.io/v1/sound-generation',
    billingUnit: 'per_request',
    priceSource: 'elevenlabs-catalog',
  },
  {
    provider: 'elevenlabs',
    connectionId: ELEVENLABS_API_CONNECTION_ID,
    providerModelId: 'eleven_music_v1',
    displayName: 'ElevenLabs Music v1 (Vocals, Stems & Soundtracks)',
    endpoint: 'https://api.elevenlabs.io/v1/music',
    billingUnit: 'per_request',
    priceSource: 'elevenlabs-catalog',
  },
  {
    provider: 'elevenlabs',
    connectionId: ELEVENLABS_API_CONNECTION_ID,
    providerModelId: 'eleven_multilingual_sts_v2',
    displayName: 'ElevenLabs Speech-to-Speech v2 (Voice Changer)',
    endpoint: 'https://api.elevenlabs.io/v1/speech-to-speech',
    billingUnit: 'per_request',
    priceSource: 'elevenlabs-catalog',
  },
  {
    provider: 'elevenlabs',
    connectionId: ELEVENLABS_API_CONNECTION_ID,
    providerModelId: 'eleven_audio_isolation',
    displayName: 'ElevenLabs Audio Isolation (Voice Isolator)',
    endpoint: 'https://api.elevenlabs.io/v1/audio-isolation',
    billingUnit: 'per_request',
    priceSource: 'elevenlabs-catalog',
  },
  {
    provider: 'elevenlabs',
    connectionId: ELEVENLABS_API_CONNECTION_ID,
    providerModelId: 'eleven_voice_design_v3',
    displayName: 'ElevenLabs Voice Design & Cloning (IVC / PVC)',
    endpoint: 'https://api.elevenlabs.io/v1/text-to-voice',
    billingUnit: 'per_request',
    priceSource: 'elevenlabs-catalog',
  },
  {
    provider: 'elevenlabs',
    connectionId: ELEVENLABS_API_CONNECTION_ID,
    providerModelId: 'eleven_dubbing',
    displayName: 'ElevenLabs Dubbing Studio (Video & Audio Translation)',
    endpoint: 'https://api.elevenlabs.io/v1/dubbing',
    billingUnit: 'per_request',
    priceSource: 'elevenlabs-catalog',
  },
  {
    provider: 'elevenlabs',
    connectionId: ELEVENLABS_API_CONNECTION_ID,
    providerModelId: 'eleven_conversational_ai',
    displayName: 'ElevenLabs Conversational AI (Realtime Voice Agent)',
    endpoint: 'wss://api.elevenlabs.io/v1/convai/conversation',
    billingUnit: 'per_request',
    priceSource: 'elevenlabs-catalog',
  },

  // --- Google NotebookLM / Gemini Notebook Studio (complete media format suite) ---
  {
    provider: 'notebooklm',
    connectionId: NOTEBOOKLM_STUDIO_CONNECTION_ID,
    providerModelId: 'notebooklm-infographic',
    displayName: 'NotebookLM Infographic Studio (Source-Grounded Visuals)',
    endpoint: 'notebooklm://studio/infographic',
    billingUnit: 'subscription',
    priceSource: 'notebooklm-catalog',
  },
  {
    provider: 'notebooklm',
    connectionId: NOTEBOOKLM_STUDIO_CONNECTION_ID,
    providerModelId: 'notebooklm-slide-deck',
    displayName: 'NotebookLM Slide Deck & Presentation Studio',
    endpoint: 'notebooklm://studio/slide-deck',
    billingUnit: 'subscription',
    priceSource: 'notebooklm-catalog',
  },
  {
    provider: 'notebooklm',
    connectionId: NOTEBOOKLM_STUDIO_CONNECTION_ID,
    providerModelId: 'notebooklm-video-overview',
    displayName: 'NotebookLM Video Explainer Studio (Video Overviews)',
    endpoint: 'notebooklm://studio/video-overview',
    billingUnit: 'subscription',
    priceSource: 'notebooklm-catalog',
  },
  {
    provider: 'notebooklm',
    connectionId: NOTEBOOKLM_STUDIO_CONNECTION_ID,
    providerModelId: 'notebooklm-audio-overview',
    displayName: 'NotebookLM Audio Overview Studio (Deep Dive / Brief / Debate)',
    endpoint: 'notebooklm://studio/audio-overview',
    billingUnit: 'subscription',
    priceSource: 'notebooklm-catalog',
  },
  {
    provider: 'notebooklm',
    connectionId: NOTEBOOKLM_STUDIO_CONNECTION_ID,
    providerModelId: 'notebooklm-mind-map',
    displayName: 'NotebookLM Mind Map & Concept Graph Studio',
    endpoint: 'notebooklm://studio/mind-map',
    billingUnit: 'subscription',
    priceSource: 'notebooklm-catalog',
  },
  {
    provider: 'notebooklm',
    connectionId: NOTEBOOKLM_STUDIO_CONNECTION_ID,
    providerModelId: 'notebooklm-study-suite',
    displayName: 'NotebookLM Study Guide, Flashcards, Quiz & Timeline Studio',
    endpoint: 'notebooklm://studio/study-suite',
    billingUnit: 'subscription',
    priceSource: 'notebooklm-catalog',
  },
  {
    provider: 'notebooklm',
    connectionId: NOTEBOOKLM_STUDIO_CONNECTION_ID,
    providerModelId: 'notebooklm-briefing-report',
    displayName: 'NotebookLM Briefing Doc & Research Report Studio',
    endpoint: 'notebooklm://studio/briefing-report',
    billingUnit: 'subscription',
    priceSource: 'notebooklm-catalog',
  },
];

/**
 * Curated catalog entries for specialised media & audio studios (ElevenLabs API & Google NotebookLM).
 * Pure, deterministic, zero network calls — enriches Model Intelligence & the Verified Routing Table
 * with Music, Sound Effects, Speech, Voice Studio, and NotebookLM media formats.
 */
export function discoverSpecialisedMediaStudioModels(now = new Date().toISOString()): {
  ok: true;
  entries: ModelRegistryEntry[];
} {
  const entries: ModelRegistryEntry[] = SPECIALISED_MEDIA_STUDIO_SPECS.map((spec) => {
    const utility = classifyNonChatUtilityModel(spec.providerModelId, spec.provider);
    const base: ModelRegistryEntry = {
      id: buildModelEntryId({
        provider: spec.provider,
        connectionId: spec.connectionId,
        providerModelId: spec.providerModelId,
      }),
      modelFamily: inferModelFamily(spec.providerModelId),
      provider: spec.provider,
      connectionId: spec.connectionId,
      providerModelId: spec.providerModelId,
      displayName: spec.displayName,
      endpoint: spec.endpoint,
      availability: 'published',
      isLocal: false,
      runtimeCompatibility: utility ? [...utility.runtimeCompatibility] : [],
      metadata: {
        modalities: utility ? { ...utility.modalities } : { textIn: true, textOut: false },
        toolCalling: false,
        lifecycleState: 'active',
        sources: { discovery: { source: spec.priceSource, retrievedAt: now } },
      },
      pricing: {
        currency: 'USD',
        billingUnit: spec.billingUnit,
        ...(spec.requestFee !== undefined ? { requestFee: spec.requestFee } : {}),
        priceSource: spec.priceSource,
        lastVerifiedAt: now,
        confidence: 'unknown',
      },
      evidenceProfiles: { published: {}, mcc_benchmark: {}, observed_operational: {} },
      lastDiscoveredAt: now,
    };
    return applyPublishedProfileToEntry(base, now).entry;
  });

  return { ok: true, entries };
}
