import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { OpenAiCompatibleProvider } from '../../ai/openaiCompatibleProvider.js';
import { emptySnapshot, type Employee } from '../engine.js';
import { classifyTaskComplexity } from './classify.js';
import {
  applyManualPricingOverride,
  buildModelEntryId,
  discoverCopilotCliModels,
  discoverModelsForConnection,
  effectivePricing,
  reconcileDiscoveredModels,
  setPublishedRating,
} from './discovery.js';
import { runModelEvaluationSuite } from './evaluation.js';
import {
  advisorModelRecommendations,
  effectiveCostOfQualityUsd,
  lifecycleEventsToProductSeeds,
  modelRoutingJevFit,
  proposeModelEvaluations,
  recordOperationalOutcome,
} from './learning.js';
import { emptyModelRegistryStore, listModelEvaluationRuns, readModelRegistryStore, writeModelEvaluationRun, writeModelRegistryStore } from './records.js';
import {
  filterCandidatesForDispatch,
  isImageGenerationModel,
  isImageOnlyModel,
  isNonToolLoopModel,
  isVisionChatModel,
  resolveForDispatch,
} from './dispatchResolve.js';
import {
  applyPublishedProfilesToEntries,
  isNonChatUtilityModel,
  lookupPublishedCapabilityProfile,
  PUBLISHED_PROFILE_CATALOG_VERSION,
} from './publishedProfiles.js';
import { DEFAULT_ROUTING_POLICY, domainCapabilityEstimate, estimateExecutionCostUsd, knownTokenCost, planEscalation, resolveHierarchicalPolicy, selectAdaptiveModel } from './routing.js';
import { CORE_CAPABILITY_DOMAINS, type ModelRegistryEntry } from './types.js';
import {
  appendModelUsageEvent,
  buildUsageOverviewCards,
  checkModelUsageBudget,
  listModelUsageEvents,
  readModelUsageBudgetsStore,
  upsertModelUsageBudget,
} from './usage.js';

const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function mkEntry(partial: Partial<ModelRegistryEntry> & Pick<ModelRegistryEntry, 'provider' | 'providerModelId'>): ModelRegistryEntry {
  const id = partial.id ?? buildModelEntryId({
    provider: partial.provider,
    connectionId: partial.connectionId ?? 'c1',
    providerModelId: partial.providerModelId,
    quantisation: partial.localState?.quantisation,
  });
  return {
    id,
    modelFamily: partial.providerModelId,
    connectionId: 'c1',
    displayName: partial.providerModelId,
    endpoint: 'https://api.example.com/v1',
    availability: 'discovered',
    isLocal: false,
    runtimeCompatibility: ['openai_compatible', 'tool_loop'],
    metadata: {
      contextWindow: 128_000,
      maxOutputTokens: 16_384,
      modalities: { textIn: true, textOut: true },
      toolCalling: true,
      structuredOutput: true,
      sources: { discovery: { source: 'test', retrievedAt: '2026-11-14T00:00:00.000Z' } },
    },
    pricing: {
      currency: 'USD',
      billingUnit: 'per_1m_tokens',
      inputPerMillion: 0.5,
      outputPerMillion: 1.5,
      priceSource: 'test',
      confidence: 'verified',
    },
    evidenceProfiles: { published: {}, mcc_benchmark: {}, observed_operational: {} },
    lastDiscoveredAt: '2026-11-14T00:00:00.000Z',
    ...partial,
  };
}

describe('Discovery, metadata, pricing & OpenAI usage telemetry', () => {
  it('discovers models across providers (OpenRouter pricing, LM Studio quantisation), keeps separate identities, and preserves offline entries', async () => {
    const mockFetch: typeof fetch = (async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes('openrouter.ai')) {
        return new Response(JSON.stringify({
          data: [
            {
              id: 'anthropic/claude-3.7-sonnet',
              name: 'Claude 3.7 Sonnet',
              context_length: 200_000,
              pricing: { prompt: '0.000003', completion: '0.000015' },
              supported_parameters: ['tools', 'reasoning', 'structured_outputs'],
            },
            {
              id: 'vendor/mystery-new-model',
              name: 'Mystery Model',
            },
          ],
        }), { status: 200 });
      }
      if (u.includes('/api/v1/models')) {
        return new Response(JSON.stringify({
          data: [
            { id: 'qwen2.5-7b-instruct', quantization: 'Q4_K_M', state: 'loaded', max_context_length: 32768 },
          ],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        data: [{ id: 'qwen2.5-7b-instruct' }],
      }), { status: 200 });
    }) as typeof fetch;

    const orResult = await discoverModelsForConnection({
      connection: { id: 'conn-or', name: 'OpenRouter', provider: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1', apiKey: 'k' },
      fetchImpl: mockFetch,
    });
    expect(orResult.ok).toBe(true);
    expect(orResult.entries).toHaveLength(2);
    const sonnet = orResult.entries.find((e) => e.providerModelId === 'anthropic/claude-3.7-sonnet')!;
    expect(sonnet.pricing.inputPerMillion).toBe(3);
    expect(sonnet.pricing.outputPerMillion).toBe(15);
    expect(sonnet.metadata.toolCalling).toBe(true);

    // Unknown pricing is NEVER treated as $0!
    const mystery = orResult.entries.find((e) => e.providerModelId === 'vendor/mystery-new-model')!;
    expect(mystery.pricing.confidence).toBe('unknown');
    expect(estimateExecutionCostUsd(mystery, 1000, 500)).toBeNull();

    const lmResult = await discoverModelsForConnection({
      connection: { id: 'conn-lm', name: 'LM Studio', provider: 'lm_studio', baseUrl: 'http://127.0.0.1:1234/v1' },
      fetchImpl: mockFetch,
    });
    expect(lmResult.entries[0]?.isLocal).toBe(true);
    expect(lmResult.entries[0]?.localState?.quantisation).toBe('Q4_K_M');
    expect(lmResult.entries[0]?.localState?.loaded).toBe(true);

    // Separate deployment identities for same family across providers.
    expect(sonnet.id).not.toBe(buildModelEntryId({ provider: 'anthropic', connectionId: 'conn-ant', providerModelId: 'claude-3-7-sonnet' }));

    // Reconcile offline preserves models as temporarily_unavailable and detects lifecycle events.
    const offline = reconcileDiscoveredModels({
      existing: orResult.entries,
      discovered: [],
      connectionId: 'conn-or',
      discoverySucceeded: false,
    });
    expect(offline.entries.every((e) => e.availability === 'temporarily_unavailable')).toBe(true);
    expect(offline.events.some((e) => e.kind === 'availability_change')).toBe(true);

    // Manual pricing override keeps original source intact while supplying override.
    const overridden = applyManualPricingOverride(mystery, {
      currency: 'USD',
      billingUnit: 'per_1m_tokens',
      inputPerMillion: 0.4,
      outputPerMillion: 1.2,
    });
    expect(effectivePricing(overridden).confidence).toBe('manual_override');
    expect(estimateExecutionCostUsd(overridden, 1000, 500)).toBeCloseTo(0.001, 6);
  });

  it('captures token usage in OpenAiCompatibleProvider when provider reports it', async () => {
    const provider = new OpenAiCompatibleProvider({
      baseUrl: 'http://127.0.0.1:1234/v1',
      model: 'local-model',
      fetchImpl: (async () => new Response(JSON.stringify({
        choices: [{ message: { content: '{"answer":"ok"}' } }],
        usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 },
      }), { status: 200 })) as typeof fetch,
    });
    const res = await provider.complete({ messages: [{ role: 'user', content: 'hi' }] });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.usage?.promptTokens).toBe(120);
      expect(res.usage?.completionTokens).toBe(30);
      expect(res.usage?.totalTokens).toBe(150);
    }
  });
});

describe('Acceptance Scenarios A–H, deterministic tools, escalation & continuity', () => {
  it('handles deterministic tool tier, Scenarios A–H, bounded escalation, learning & persistence', async () => {
    const lib = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-mi-'));
    temps.push(lib);

    // Deterministic tool optimisation: zero LLM calls needed.
    const detAssess = classifyTaskComplexity({ title: 'Compare hash sha256 for archive' });
    expect(detAssess.recommendedTier).toBe('deterministic_tool');
    expect(detAssess.deterministicToolCandidate.toolName).toBe('hash_compare');

    let cheap = mkEntry({
      provider: 'openai',
      providerModelId: 'gpt-4o-mini',
      displayName: 'GPT-4o Mini',
      pricing: { currency: 'USD', billingUnit: 'per_1m_tokens', inputPerMillion: 0.15, outputPerMillion: 0.6, priceSource: 'ref', confidence: 'verified' },
    });
    cheap = setPublishedRating(cheap, { domain: 'structured_extraction', score: 86, samples: 20 });
    cheap = setPublishedRating(cheap, { domain: 'software_development', score: 68, samples: 20 });
    cheap = setPublishedRating(cheap, { domain: 'debugging', score: 62, samples: 20 });

    let premium = mkEntry({
      provider: 'anthropic',
      providerModelId: 'claude-3-7-sonnet',
      displayName: 'Claude 3.7 Sonnet',
      pricing: { currency: 'USD', billingUnit: 'per_1m_tokens', inputPerMillion: 3.0, outputPerMillion: 15.0, priceSource: 'ref', confidence: 'verified' },
    });
    premium = setPublishedRating(premium, { domain: 'structured_extraction', score: 92, samples: 20 });
    premium = setPublishedRating(premium, { domain: 'software_development', score: 94, samples: 20 });
    premium = setPublishedRating(premium, { domain: 'debugging', score: 93, samples: 20 });
    premium = setPublishedRating(premium, { domain: 'general_reasoning', score: 94, samples: 20 });

    let localModel = mkEntry({
      provider: 'lm_studio',
      providerModelId: 'qwen-7b',
      displayName: 'Qwen 7B Local',
      isLocal: true,
      localState: { loaded: true, quantisation: 'Q4_K_M', contentionBusy: false },
      pricing: { currency: 'USD', billingUnit: 'local_compute', inputPerMillion: 0, outputPerMillion: 0, priceSource: 'local', confidence: 'verified' },
    });
    localModel = setPublishedRating(localModel, { domain: 'structured_extraction', score: 82, samples: 15 });

    const candidates = [cheap, premium, localModel];

    // Scenario A: Trivial classification selects low-cost/local model.
    const trivialTask = classifyTaskComplexity({ title: 'Classify and tag incoming document JSON', workKind: 'operations' });
    expect(trivialTask.complexity).toBe(1);
    const { policy: balPolicy, resolvedFrom } = resolveHierarchicalPolicy({});
    const scenA = selectAdaptiveModel({
      decisionId: 'dec-a',
      assessment: trivialTask,
      candidates,
      policy: balPolicy,
      resolvedFrom,
    });
    expect(scenA.ok).toBe(true);
    if (scenA.ok) expect(scenA.selectedModel?.id).not.toBe(premium.id);

    // Scenario B: Complex CTO architecture/debugging selects high-capability model, not blindly cheapest.
    const complexTask = classifyTaskComplexity({
      title: 'Debug cross-domain concurrency deadlock and redesign protocol architecture',
      workKind: 'software',
    });
    expect(complexTask.complexity).toBe(4);
    const scenB = selectAdaptiveModel({
      decisionId: 'dec-b',
      assessment: complexTask,
      candidates,
      policy: balPolicy,
      resolvedFrom,
    });
    expect(scenB.ok).toBe(true);
    if (scenB.ok) expect(scenB.selectedModel?.id).toBe(premium.id);

    // Level 5 critical task refuses without approval gate.
    const critTask = classifyTaskComplexity({ title: 'Formulate five-year strategic direction and production governance change' });
    expect(critTask.complexity).toBe(5);
    expect(selectAdaptiveModel({
      decisionId: 'dec-crit',
      assessment: critTask,
      candidates,
      policy: balPolicy,
      resolvedFrom,
    }).ok).toBe(false);

    // Scenario D: Local-first prefers local LM Studio model and respects contention.
    const { policy: localPolicy } = resolveHierarchicalPolicy({
      organization: { preference: 'local_first' },
    });
    const scenD = selectAdaptiveModel({
      decisionId: 'dec-d',
      assessment: trivialTask,
      candidates,
      policy: localPolicy,
      resolvedFrom: ['organization'],
    });
    expect(scenD.ok).toBe(true);
    if (scenD.ok) expect(scenD.selectedModel?.isLocal).toBe(true);

    const busyLocal = { ...localModel, localState: { ...localModel.localState, contentionBusy: true } };
    const busyRoute = selectAdaptiveModel({
      decisionId: 'dec-d2',
      assessment: trivialTask,
      candidates: [busyLocal],
      policy: { ...localPolicy, localOnly: true },
      resolvedFrom: ['organization'],
    });
    expect(busyRoute.ok).toBe(false);

    // Scenario E: Escalation distinguishes permissions/broken_tool from model_capability.
    const permFail = planEscalation({
      failureCategory: 'permissions',
      currentModel: cheap,
      candidates,
      assessment: complexTask,
      policy: balPolicy,
      retriesSoFar: 0,
      escalationDepthSoFar: 0,
      spentUsdSoFar: 0.001,
      elapsedMsSoFar: 1000,
    });
    expect(permFail.escalate).toBe(false);

    const capFail = planEscalation({
      failureCategory: 'model_capability',
      currentModel: cheap,
      candidates,
      assessment: complexTask,
      policy: balPolicy,
      retriesSoFar: 1,
      escalationDepthSoFar: 0,
      spentUsdSoFar: 0.001,
      elapsedMsSoFar: 1000,
    });
    expect(capFail.escalate).toBe(true);
    if (capFail.escalate) expect(capFail.nextModel.id).toBe(premium.id);

    // Scenario C & H: New cheaper model triggers evaluation proposal & Product Evolution seed.
    let store = emptyModelRegistryStore();
    const newCheap = mkEntry({
      provider: 'openai',
      providerModelId: 'gpt-5-nano',
      displayName: 'GPT-5 Nano',
      pricing: { currency: 'USD', billingUnit: 'per_1m_tokens', inputPerMillion: 0.05, outputPerMillion: 0.2, priceSource: 'api', confidence: 'verified' },
    });
    const reconciled = reconcileDiscoveredModels({
      existing: [premium],
      discovered: [premium, newCheap],
      connectionId: 'c1',
      discoverySucceeded: true,
    });
    store.entries = reconciled.entries;
    store.lifecycleEvents = reconciled.events;
    expect(reconciled.events.some((e) => e.kind === 'new_model')).toBe(true);

    const evalProps = proposeModelEvaluations({ entries: store.entries, explorationBudgetUsd: 0.25 });
    expect(evalProps.some((p) => p.modelId === newCheap.id && p.requiresApproval)).toBe(true);
    const evoSeeds = lifecycleEventsToProductSeeds(store.lifecycleEvents);
    expect(evoSeeds.length).toBeGreaterThan(0);

    // Evaluation suite updates mcc_benchmark ratings and persists run.
    const evalRun = await runModelEvaluationSuite({
      runId: 'meval-1',
      mode: 'deterministic',
      budgetUsd: 0,
      models: [newCheap],
    });
    expect(evalRun.ok).toBe(true);
    if (!evalRun.ok) return;
    expect(evalRun.run.results.every((r) => r.costUsd === 0)).toBe(true);
    writeModelEvaluationRun(lib, evalRun.run);
    expect(listModelEvaluationRuns(lib)).toHaveLength(1);

    // Operational outcome learning updates observed_operational ratings & respects confidentiality.
    const learned = recordOperationalOutcome(store, {
      id: 'out-1',
      taskCategory: 'structured_extraction',
      domains: ['structured_extraction'],
      complexity: 1,
      modelEntryId: newCheap.id,
      provider: newCheap.provider,
      runtime: 'tool_loop',
      skillIds: ['skill-1'],
      promptTokens: 500,
      completionTokens: 100,
      latencyMs: 320,
      estimatedCostUsd: 0.0001,
      retries: 0,
      verificationOutcome: 'verified_success',
      recordedAt: '2026-11-14T00:00:00.000Z',
    });
    store = learned.store;
    const updatedNano = store.entries.find((e) => e.id === newCheap.id)!;
    expect(updatedNano.evidenceProfiles.observed_operational.structured_extraction?.samples).toBe(1);
    expect(effectiveCostOfQualityUsd({
      id: 'out-2',
      taskCategory: 'coding',
      domains: ['software_development'],
      complexity: 3,
      modelEntryId: newCheap.id,
      provider: newCheap.provider,
      runtime: 'tool_loop',
      skillIds: [],
      promptTokens: 100,
      completionTokens: 50,
      latencyMs: 500,
      estimatedCostUsd: 0.002,
      retries: 2,
      repairEffortMinutes: 6,
      verificationOutcome: 'verified_success',
      recordedAt: '2026-11-14T00:00:00.000Z',
    })).toBeGreaterThan(0.002);

    // Scenario F: Price change updates future cost estimates without touching historical outcomes.
    const repriced = applyManualPricingOverride(updatedNano, {
      currency: 'USD',
      billingUnit: 'per_1m_tokens',
      inputPerMillion: 0.5,
      outputPerMillion: 1.0,
    });
    expect(estimateExecutionCostUsd(repriced, 1_000_000, 0)).toBe(0.5);
    expect(store.outcomes[0]?.estimatedCostUsd).toBe(0.0001);

    // Scenario G: Changing an employee's model preserves identity, skills, knowledgeScope, assignments.
    const snap = emptySnapshot();
    const emp: Employee = {
      id: 'emp-cto',
      title: 'CTO',
      organizationId: 'org-1',
      positionId: 'pos-cto',
      unitId: 'unit-eng',
      actorKind: 'virtual',
      status: 'active',
      preferredProviderId: 'openai',
      preferredModelId: 'gpt-4o',
      knowledgeScope: { organization: true, projectIds: ['proj-1'], restricted: false },
      allowedCapabilities: ['plan', 'code'],
    };
    snap.employees.push(emp);
    const switched: Employee = { ...emp, preferredModelId: 'gpt-5-nano' };
    expect(switched.id).toBe(emp.id);
    expect(switched.knowledgeScope).toEqual(emp.knowledgeScope);

    // Advisor & JEV fit gate.
    const recs = advisorModelRecommendations({ entries: [localModel, { ...cheap, availability: 'deprecated' }], employees: [emp] });
    expect(recs.length).toBeGreaterThan(0);
    expect(modelRoutingJevFit({
      ambiguousSemanticTradeoff: false,
      evidenceReady: true,
      dataExportAuthorized: true,
      valueJustifiesCost: true,
    }).ok).toBe(false);

    writeModelRegistryStore(lib, store);
    expect(readModelRegistryStore(lib).entries.length).toBe(store.entries.length);
  });

  it('enforces hierarchical policy, privacy localOnly, context limits, tool calling, confidentiality, and live eval gate', async () => {
    const cheapCloud = mkEntry({
      provider: 'openai',
      providerModelId: 'gpt-4o-mini',
      isLocal: false,
      metadata: { contextWindow: 8192, toolCalling: false, structuredOutput: true, sources: {} },
    });
    const smallLocal = mkEntry({
      provider: 'lm_studio',
      providerModelId: 'local-4k',
      isLocal: true,
      pricing: { currency: 'USD', billingUnit: 'local_compute', inputPerMillion: 0, outputPerMillion: 0, priceSource: 'local', confidence: 'verified' },
      metadata: { contextWindow: 4096, toolCalling: true, structuredOutput: true, sources: {} },
    });
    const bigLocal = mkEntry({
      provider: 'lm_studio',
      providerModelId: 'local-32k',
      isLocal: true,
      pricing: { currency: 'USD', billingUnit: 'local_compute', inputPerMillion: 0, outputPerMillion: 0, priceSource: 'local', confidence: 'verified' },
      metadata: { contextWindow: 32768, toolCalling: true, structuredOutput: true, sources: {} },
    });

    const { policy, resolvedFrom } = resolveHierarchicalPolicy({
      organization: { preference: 'balanced' },
      employee: { privacyLocalOnly: true, routingPolicy: { maxEscalationDepth: 1 } },
      task: { preference: 'economy' },
    });
    expect(policy.localOnly).toBe(true);
    expect(resolvedFrom).toEqual(['organization', 'employee', 'task']);

    const needToolsLong = classifyTaskComplexity({
      title: 'Search wiki and extract JSON',
      requiredTools: ['searchWiki'],
      estimatedContextTokens: 8000,
    });
    const routed = selectAdaptiveModel({
      decisionId: 'd-hier',
      assessment: needToolsLong,
      candidates: [cheapCloud, smallLocal, bigLocal],
      policy,
      resolvedFrom,
    });
    expect(routed.ok).toBe(true);
    if (routed.ok) expect(routed.selectedModel?.id).toBe(bigLocal.id);

    // Live evaluation refused without confirmLive.
    expect((await runModelEvaluationSuite({
      runId: 'e-refuse',
      mode: 'live',
      confirmLive: false,
      budgetUsd: 0.5,
      models: [bigLocal],
    })).ok).toBe(false);

    // Confidential or unverified operational runs do not update observed ratings.
    let store = emptyModelRegistryStore();
    store.entries = [bigLocal];
    store = recordOperationalOutcome(store, {
      id: 'o-unver',
      taskCategory: 'research',
      domains: ['scientific_research'],
      complexity: 2,
      modelEntryId: bigLocal.id,
      provider: 'lm_studio',
      runtime: 'tool_loop',
      skillIds: [],
      promptTokens: 100,
      completionTokens: 50,
      latencyMs: 200,
      retries: 0,
      verificationOutcome: 'unverified',
      recordedAt: '2026-11-14T00:00:00.000Z',
    }).store;
    store = recordOperationalOutcome(store, {
      id: 'o-conf',
      taskCategory: 'research',
      domains: ['scientific_research'],
      complexity: 2,
      modelEntryId: bigLocal.id,
      provider: 'lm_studio',
      runtime: 'tool_loop',
      skillIds: [],
      promptTokens: 100,
      completionTokens: 50,
      latencyMs: 200,
      retries: 0,
      verificationOutcome: 'verified_success',
      confidential: true,
      allowConfidentialLearning: false,
      recordedAt: '2026-11-14T00:00:00.000Z',
    }).store;
    expect(store.entries[0]?.evidenceProfiles.observed_operational.scientific_research).toBeUndefined();

    // Non-model error refuses escalation.
    expect(planEscalation({
      failureCategory: 'missing_file',
      currentModel: smallLocal,
      candidates: [bigLocal],
      assessment: needToolsLong,
      policy,
      retriesSoFar: 0,
      escalationDepthSoFar: 0,
      spentUsdSoFar: 0,
      elapsedMsSoFar: 100,
    }).escalate).toBe(false);
  });
});

describe('resolveForDispatch (fixed | router)', () => {
  it('fixed mode passthrough uses preferred model without catalog routing', () => {
    const assessment = classifyTaskComplexity({ title: 'Write unit tests for parser', workKind: 'software' });
    const { policy, resolvedFrom } = resolveHierarchicalPolicy({ organization: { preference: 'balanced' } });
    const entry = mkEntry({
      provider: 'copilot',
      providerModelId: 'composer-2',
      runtimeCompatibility: ['coding_agent', 'native_cli'],
    });
    const result = resolveForDispatch({
      mode: 'fixed',
      preferredModelId: 'composer-2',
      decisionId: 'fix-fixed',
      assessment,
      candidates: [entry],
      policy,
      resolvedFrom,
    });
    expect(result.ok).toBe(true);
    expect(result.blocked).toBe(false);
    expect(result.mode).toBe('fixed');
    expect(result.providerModelId).toBe('composer-2');
    expect(result.selectedModel?.id).toBe(entry.id);
  });

  it('router mode selects an eligible model', () => {
    const assessment = classifyTaskComplexity({ title: 'Summarise meeting notes', workKind: 'writing' });
    const { policy, resolvedFrom } = resolveHierarchicalPolicy({ organization: { preference: 'economy' } });
    let cheap = mkEntry({
      provider: 'openai',
      providerModelId: 'gpt-mini',
      pricing: { currency: 'USD', billingUnit: 'per_1m_tokens', inputPerMillion: 0.1, outputPerMillion: 0.2, priceSource: 'test', confidence: 'verified' },
    });
    cheap = setPublishedRating(cheap, { domain: 'technical_writing', score: 70, samples: 10, source: 'test' });
    cheap = setPublishedRating(cheap, { domain: 'general_reasoning', score: 70, samples: 10, source: 'test' });
    const result = resolveForDispatch({
      mode: 'router',
      decisionId: 'fix-router',
      assessment,
      candidates: [cheap],
      policy,
      resolvedFrom,
    });
    expect(result.ok).toBe(true);
    expect(result.blocked).toBe(false);
    expect(result.mode).toBe('router');
    expect(result.providerModelId).toBe('gpt-mini');
  });

  it('router mode fails closed when no eligible model exists', () => {
    const assessment = classifyTaskComplexity({ title: 'Debug cross-domain concurrency deadlock', workKind: 'software' });
    const { policy, resolvedFrom } = resolveHierarchicalPolicy({
      organization: { preference: 'balanced', localOnly: true, maxExecutionCostUsd: 0.0001 },
    });
    const cloudOnly = mkEntry({
      provider: 'openai',
      providerModelId: 'gpt-expensive',
      isLocal: false,
      pricing: { currency: 'USD', billingUnit: 'per_1m_tokens', inputPerMillion: 50, outputPerMillion: 150, priceSource: 'test', confidence: 'verified' },
    });
    const result = resolveForDispatch({
      mode: 'router',
      decisionId: 'fix-fail',
      assessment,
      candidates: [cloudOnly],
      policy,
      resolvedFrom,
    });
    expect(result.ok).toBe(false);
    expect(result.blocked).toBe(true);
    expect(result.message).toBeTruthy();
  });

  it('image seat requireImageCapable routes image_generation to image models and excludes image-only models from auto/chat', () => {
    const assessment = classifyTaskComplexity({ title: 'Generate campaign hero art', workKind: 'creative' });
    const { policy, resolvedFrom } = resolveHierarchicalPolicy({ organization: { preference: 'balanced' } });
    const textOnly = mkEntry({ provider: 'openai', providerModelId: 'gpt-text' });
    let imageModel = mkEntry({
      provider: 'openai',
      providerModelId: 'gpt-image-1',
      metadata: {
        modalities: { textIn: true, textOut: false, imageOut: true },
        sources: { discovery: { source: 'test', retrievedAt: '2026-11-14T00:00:00.000Z' } },
      },
      runtimeCompatibility: ['image_generation'],
    });
    imageModel = setPublishedRating(imageModel, { domain: 'creative_writing', score: 75, samples: 10, source: 'test' });
    const imgResult = resolveForDispatch({
      mode: 'router',
      dispatchRuntime: 'image_generation',
      requireImageCapable: true,
      decisionId: 'fix-img',
      assessment,
      candidates: [textOnly, imageModel],
      policy,
      resolvedFrom,
    });
    expect(imgResult.ok).toBe(true);
    expect(imgResult.providerModelId).toBe('gpt-image-1');

    // Even under `auto` + `requireImageCapable: true`, image-only models are excluded from chat/tool-loop routing.
    const autoResult = resolveForDispatch({
      mode: 'router',
      dispatchRuntime: 'auto',
      requireImageCapable: true,
      decisionId: 'fix-img-auto-excludes-image-only',
      assessment,
      candidates: [textOnly, imageModel],
      policy,
      resolvedFrom,
    });
    expect(autoResult.ok).toBe(false);
    expect(autoResult.blocked).toBe(true);
  });
  it('Softeng Copilot router succeeds with discoverCopilotCliModels coding_agent catalog', () => {
    const assessment = classifyTaskComplexity({
      title: 'Implement drag-handle reorder for Softeng Assignments queue',
      workKind: 'software',
      requiredCapabilities: ['code'],
    });
    expect(assessment.requiredRuntimeCapabilities).toContain('coding_agent');
    const { policy, resolvedFrom } = resolveHierarchicalPolicy({ organization: { preference: 'balanced' } });
    const openaiOnly = mkEntry({
      provider: 'openai',
      providerModelId: 'gpt-4o',
      runtimeCompatibility: ['openai_compatible', 'tool_loop'],
    });
    const copilotCatalog = discoverCopilotCliModels({
      models: [{ id: 'gpt-6.3-astra', label: 'GPT-6.3 Astra' }, { id: 'auto' }],
      now: '2026-12-09T00:00:00.000Z',
    });
    expect(copilotCatalog.entries.every((e) => e.runtimeCompatibility.includes('coding_agent'))).toBe(true);
    expect(estimateExecutionCostUsd(copilotCatalog.entries[0]!, 3_000, 1_000)).toBe(0);

    const ok = resolveForDispatch({
      mode: 'router',
      dispatchRuntime: 'copilot',
      preferredProviderId: 'copilot',
      decisionId: 'test-softeng-cursor-ok',
      employeeId: 'emp-softeng',
      assessment,
      candidates: [openaiOnly, ...copilotCatalog.entries],
      policy,
      resolvedFrom,
    });
    expect(ok.ok).toBe(true);
    expect(ok.blocked).toBe(false);
    expect(ok.providerId).toBe('copilot');
    expect(ok.providerModelId).toBe('gpt-6.3-astra');
    expect(ok.selectedModel?.runtimeCompatibility).toContain('coding_agent');
  });

  it('Softeng Copilot router fails closed when catalog has no coding_agent / Copilot models', () => {
    const assessment = classifyTaskComplexity({
      title: 'Fix Softeng worktree resume race',
      workKind: 'software',
      requiredCapabilities: ['code'],
    });
    const { policy, resolvedFrom } = resolveHierarchicalPolicy({ organization: { preference: 'balanced' } });
    const openaiOnly = mkEntry({
      provider: 'openai',
      providerModelId: 'gpt-4o',
      runtimeCompatibility: ['openai_compatible', 'tool_loop'],
    });
    const fail = resolveForDispatch({
      mode: 'router',
      dispatchRuntime: 'copilot',
      decisionId: 'test-softeng-cursor-fail',
      employeeId: 'emp-softeng',
      assessment,
      candidates: [openaiOnly],
      policy,
      resolvedFrom,
    });
    expect(fail.ok).toBe(false);
    expect(fail.blocked).toBe(true);
    expect(fail.message).toMatch(/Copilot coding-agent/i);
  });

  it('routes image_generation exclusively to image models and NEVER routes openai_compatible tool loops to image-only models', () => {
    const imgTask = classifyTaskComplexity({
      title: 'Generate image illustration of a studio ragdoll mascot banner',
      workKind: 'creative',
    });
    expect(imgTask.complexity).toBeGreaterThanOrEqual(2);
    expect(imgTask.mediaIntent).toBe('image_generation');
    expect(imgTask.requiresImageGeneration).toBe(true);
    expect(imgTask.requiresToolCalling).toBe(true);
    expect(imgTask.prioritisedDomains).toEqual(expect.arrayContaining(['creative_writing', 'tool_use', 'instruction_following']));

    const { policy, resolvedFrom } = resolveHierarchicalPolicy({ organization: { preference: 'balanced' } });

    const gptImage1 = mkEntry({
      provider: 'openai',
      providerModelId: 'gpt-image-1',
      runtimeCompatibility: ['image_generation'],
      metadata: {
        modalities: { textIn: true, textOut: false, imageOut: true },
        sources: { discovery: { source: 'test', retrievedAt: '2026-12-10T00:00:00.000Z' } },
      },
      pricing: { currency: 'USD', billingUnit: 'unknown', priceSource: 'test', confidence: 'unknown' },
    });
    const dalle3 = mkEntry({
      provider: 'openai',
      providerModelId: 'dall-e-3',
      runtimeCompatibility: ['image_generation'],
      metadata: {
        modalities: { textIn: true, textOut: false, imageOut: true },
        sources: { discovery: { source: 'test', retrievedAt: '2026-12-10T00:00:00.000Z' } },
      },
      pricing: { currency: 'USD', billingUnit: 'unknown', priceSource: 'test', confidence: 'unknown' },
    });
    const dalle2 = mkEntry({
      provider: 'openai',
      providerModelId: 'dall-e-2',
      runtimeCompatibility: ['image_generation'],
      metadata: {
        modalities: { textIn: true, textOut: false, imageOut: true },
        sources: { discovery: { source: 'test', retrievedAt: '2026-12-10T00:00:00.000Z' } },
      },
      pricing: { currency: 'USD', billingUnit: 'unknown', priceSource: 'test', confidence: 'unknown' },
    });
    const imagen3 = mkEntry({
      provider: 'gemini',
      providerModelId: 'imagen-3.0-generate-002',
      runtimeCompatibility: ['image_generation'],
      metadata: {
        modalities: { textIn: true, textOut: false, imageOut: true },
        sources: { discovery: { source: 'test', retrievedAt: '2026-12-10T00:00:00.000Z' } },
      },
      pricing: { currency: 'USD', billingUnit: 'unknown', priceSource: 'test', confidence: 'unknown' },
    });
    const geminiFlashImage = mkEntry({
      provider: 'gemini',
      providerModelId: 'gemini-2.5-flash-image',
      runtimeCompatibility: ['openai_compatible', 'tool_loop', 'image_generation'],
      metadata: {
        modalities: { textIn: true, textOut: true, imageIn: true, imageOut: true },
        toolCalling: true,
        sources: { discovery: { source: 'test', retrievedAt: '2026-12-10T00:00:00.000Z' } },
      },
      pricing: { currency: 'USD', billingUnit: 'unknown', priceSource: 'test', confidence: 'unknown' },
    });
    let visionChat = mkEntry({
      provider: 'openai',
      providerModelId: 'gpt-4o',
      runtimeCompatibility: ['openai_compatible', 'tool_loop'],
      metadata: {
        contextWindow: 128_000,
        modalities: { textIn: true, textOut: true, imageIn: true },
        toolCalling: true,
        structuredOutput: true,
        sources: { discovery: { source: 'test', retrievedAt: '2026-12-10T00:00:00.000Z' } },
      },
    });
    visionChat = applyPublishedProfilesToEntries([visionChat], '2026-12-10T00:00:00.000Z').entries[0]!;
    let textOnlyChat = mkEntry({
      provider: 'openai',
      providerModelId: 'gpt-text-only',
      runtimeCompatibility: ['openai_compatible', 'tool_loop'],
    });
    textOnlyChat = setPublishedRating(textOnlyChat, { domain: 'creative_writing', score: 88, samples: 10, source: 'test' });
    textOnlyChat = setPublishedRating(textOnlyChat, { domain: 'tool_use', score: 88, samples: 10, source: 'test' });
    textOnlyChat = setPublishedRating(textOnlyChat, { domain: 'instruction_following', score: 88, samples: 10, source: 'test' });

    // Predicate verification
    expect(isImageGenerationModel(gptImage1)).toBe(true);
    expect(isImageOnlyModel(gptImage1)).toBe(true);
    expect(isVisionChatModel(gptImage1)).toBe(false);

    expect(isImageGenerationModel(imagen3)).toBe(true);
    expect(isImageOnlyModel(imagen3)).toBe(true);
    expect(isVisionChatModel(imagen3)).toBe(false);

    expect(isImageGenerationModel(geminiFlashImage)).toBe(true);
    expect(isImageOnlyModel(geminiFlashImage)).toBe(false);
    expect(isNonToolLoopModel(geminiFlashImage)).toBe(true);
    expect(isVisionChatModel(geminiFlashImage)).toBe(false);

    expect(isImageGenerationModel(visionChat)).toBe(false);
    expect(isImageOnlyModel(visionChat)).toBe(false);
    expect(isVisionChatModel(visionChat)).toBe(true);

    // 1. dispatchRuntime: 'image_generation' picks gpt-image-1 over dall-e-2/dall-e-3 and ignores chat-only models.
    const imgRoute = resolveForDispatch({
      mode: 'router',
      dispatchRuntime: 'image_generation',
      decisionId: 'test-img-gen-openai',
      assessment: imgTask,
      candidates: [textOnlyChat, visionChat, dalle2, dalle3, gptImage1],
      policy,
      resolvedFrom,
    });
    expect(imgRoute.ok).toBe(true);
    expect(imgRoute.providerModelId).toBe('gpt-image-1');

    // 2. dispatchRuntime: 'image_generation' with Gemini provider picks imagen-3.0-generate-002.
    const geminiImgRoute = resolveForDispatch({
      mode: 'router',
      dispatchRuntime: 'image_generation',
      preferredProviderId: 'gemini',
      decisionId: 'test-img-gen-gemini',
      assessment: imgTask,
      candidates: [visionChat, imagen3, geminiFlashImage],
      policy,
      resolvedFrom,
    });
    expect(geminiImgRoute.ok).toBe(true);
    expect(geminiImgRoute.providerModelId).toBe('imagen-3.0-generate-002');

    // 3. dispatchRuntime: 'openai_compatible' NEVER routes to gpt-image-1 / dall-e-3, even with requireImageCapable.
    const chatRoute = resolveForDispatch({
      mode: 'router',
      dispatchRuntime: 'openai_compatible',
      requireImageCapable: true,
      decisionId: 'test-chat-no-image-only',
      assessment: imgTask,
      candidates: [gptImage1, dalle3, textOnlyChat, visionChat],
      policy,
      resolvedFrom,
    });
    expect(chatRoute.ok).toBe(true);
    expect(chatRoute.providerModelId).toBe('gpt-4o');

    // 4. dispatchRuntime: 'openai_compatible' fails closed if ONLY image-only models exist.
    const chatBlocked = resolveForDispatch({
      mode: 'router',
      dispatchRuntime: 'openai_compatible',
      requireImageCapable: true,
      decisionId: 'test-chat-only-image-blocked',
      assessment: imgTask,
      candidates: [gptImage1, dalle3, imagen3],
      policy,
      resolvedFrom,
    });
    expect(chatBlocked.ok).toBe(false);
    expect(chatBlocked.blocked).toBe(true);

    // 5. Fixed mode also blocks pinning an image-only model on openai_compatible chat loop.
    const fixedBlocked = resolveForDispatch({
      mode: 'fixed',
      preferredModelId: 'gpt-image-1',
      dispatchRuntime: 'openai_compatible',
      decisionId: 'test-fixed-image-only-blocked',
      assessment: imgTask,
      candidates: [gptImage1],
      policy,
      resolvedFrom,
    });
    expect(fixedBlocked.ok).toBe(false);
    expect(fixedBlocked.blocked).toBe(true);
  });

  it('excludes Gemini image-gen, gemma, and non-chat/audio/video/embedding models from openai_compatible tool-loop routing while keeping Gemini image models for image_generation', () => {
    const excludedIds = [
      'gemini-2.0-flash-exp-image-generation',
      'gemini-2.5-flash-image',
      'gemini-2.5-flash-image-preview',
      'gemma-3-27b-it',
      'gemini-2.5-flash-preview-tts',
      'gemini-2.5-flash-native-audio-dialog',
      'gemini-2.0-flash-live-001',
      'veo-2.0-generate-001',
      'lyria-realtime-exp',
      'text-embedding-004',
      'embedding-001',
      'aqa',
      'whisper-1',
      'sora-2',
    ];

    const excludedEntries = excludedIds.map((id) =>
      mkEntry({
        provider: 'gemini',
        providerModelId: id,
        runtimeCompatibility: ['openai_compatible', 'tool_loop', ...(id.includes('image') ? ['image_generation' as const] : [])],
        metadata: {
          contextWindow: 128_000,
          modalities: { textIn: true, textOut: true, imageIn: true, ...(id.includes('image') ? { imageOut: true } : {}) },
          toolCalling: true,
          structuredOutput: true,
          sources: { discovery: { source: 'test', retrievedAt: '2026-12-11T00:00:00.000Z' } },
        },
      }),
    );

    for (const entry of excludedEntries) {
      expect(isNonToolLoopModel(entry), `expected ${entry.providerModelId} to be non-tool-loop`).toBe(true);
    }

    const geminiFlashChat = applyPublishedProfilesToEntries([
      mkEntry({
        provider: 'gemini',
        providerModelId: 'gemini-2.5-flash',
        runtimeCompatibility: ['openai_compatible', 'tool_loop'],
        metadata: {
          contextWindow: 1_000_000,
          modalities: { textIn: true, textOut: true, imageIn: true },
          toolCalling: true,
          structuredOutput: true,
          sources: { discovery: { source: 'test', retrievedAt: '2026-12-11T00:00:00.000Z' } },
        },
        pricing: { currency: 'USD', billingUnit: 'per_1m_tokens', inputPerMillion: 0.15, outputPerMillion: 0.6, priceSource: 'ref', confidence: 'verified' },
      }),
    ], '2026-12-11T00:00:00.000Z').entries[0]!;

    const candidates = [...excludedEntries, geminiFlashChat];

    const filteredChat = filterCandidatesForDispatch(candidates, {
      dispatchRuntime: 'openai_compatible',
      requireImageCapable: true,
    });
    expect(filteredChat.map((e) => e.providerModelId)).toEqual(['gemini-2.5-flash']);

    // Gemini image-generation models remain eligible ONLY for dispatchRuntime: 'image_generation'.
    const filteredImageGen = filterCandidatesForDispatch(candidates, {
      dispatchRuntime: 'image_generation',
    });
    expect(filteredImageGen.map((e) => e.providerModelId)).toEqual(
      expect.arrayContaining([
        'gemini-2.0-flash-exp-image-generation',
        'gemini-2.5-flash-image',
        'gemini-2.5-flash-image-preview',
      ]),
    );
    expect(filteredImageGen.map((e) => e.providerModelId)).not.toContain('gemini-2.5-flash');
    expect(filteredImageGen.map((e) => e.providerModelId)).not.toContain('gemma-3-27b-it');

    // Full resolveForDispatch for Glyph's openai_compatible tool-loop selects gemini-2.5-flash.
    const imgTask = classifyTaskComplexity({
      title: 'Generate campaign illustration hero banner',
      workKind: 'creative',
    });
    const { policy, resolvedFrom } = resolveHierarchicalPolicy({ organization: { preference: 'balanced' } });
    const routed = resolveForDispatch({
      mode: 'router',
      dispatchRuntime: 'openai_compatible',
      requireImageCapable: true,
      decisionId: 'test-glyph-chat-excludes-gemini-image-and-gemma',
      assessment: imgTask,
      candidates,
      policy,
      resolvedFrom,
    });
    expect(routed.ok).toBe(true);
    expect(routed.providerModelId).toBe('gemini-2.5-flash');
  });

  it('classifies diagram tasks (Mermaid / SVG / architecture flowchart) as Level 3+ and routes to a capable coding/structured model', () => {
    const diagramTask = classifyTaskComplexity({
      title: 'Create Mermaid architecture flowchart and SVG sequence diagram for payment pipeline',
      workKind: 'general',
    });
    expect(diagramTask.complexity).toBeGreaterThanOrEqual(3);
    expect(diagramTask.mediaIntent).toBe('diagram');
    expect(diagramTask.requiresStructuredOutput).toBe(true);
    expect(diagramTask.prioritisedDomains).toEqual(
      expect.arrayContaining(['software_development', 'structured_extraction', 'planning', 'technical_writing']),
    );

    const { policy, resolvedFrom } = resolveHierarchicalPolicy({ organization: { preference: 'balanced' } });
    let lowTier = mkEntry({
      provider: 'lm_studio',
      providerModelId: 'tiny-local-3b',
      isLocal: true,
      pricing: { currency: 'USD', billingUnit: 'local_compute', inputPerMillion: 0, outputPerMillion: 0, priceSource: 'local', confidence: 'verified' },
    });
    for (const domain of ['software_development', 'structured_extraction', 'planning', 'technical_writing'] as const) {
      lowTier = setPublishedRating(lowTier, { domain, score: 58, samples: 10, source: 'test' });
    }
    const [capable] = applyPublishedProfilesToEntries([
      mkEntry({
        provider: 'openai',
        providerModelId: 'gpt-5-mini',
        pricing: { currency: 'USD', billingUnit: 'per_1m_tokens', inputPerMillion: 0.25, outputPerMillion: 2.0, priceSource: 'ref', confidence: 'verified' },
      }),
    ], '2026-12-10T00:00:00.000Z').entries;

    const routed = resolveForDispatch({
      mode: 'router',
      dispatchRuntime: 'openai_compatible',
      decisionId: 'test-diagram-route',
      assessment: diagramTask,
      candidates: [lowTier, capable!],
      policy,
      resolvedFrom,
    });
    expect(routed.ok).toBe(true);
    expect(routed.providerModelId).toBe('gpt-5-mini');
  });

  it('classifies PowerPoint / slide deck tasks as Level 3+ and routes to a capable balanced/advanced model', () => {
    const pptxTask = classifyTaskComplexity({
      title: 'Build a 12-slide PowerPoint presentation (pptx) pitch deck for Q4 board review',
      workKind: 'general',
    });
    expect(pptxTask.complexity).toBeGreaterThanOrEqual(3);
    expect(pptxTask.mediaIntent).toBe('presentation');
    expect(pptxTask.requiresToolCalling).toBe(true);
    expect(pptxTask.prioritisedDomains).toEqual(
      expect.arrayContaining(['planning', 'technical_writing', 'structured_extraction', 'tool_use', 'long_context']),
    );

    const { policy, resolvedFrom } = resolveHierarchicalPolicy({ organization: { preference: 'balanced' } });
    let lowTier = mkEntry({
      provider: 'openai',
      providerModelId: 'gpt-3.5-turbo',
      pricing: { currency: 'USD', billingUnit: 'per_1m_tokens', inputPerMillion: 0.1, outputPerMillion: 0.2, priceSource: 'ref', confidence: 'verified' },
    });
    lowTier = applyPublishedProfilesToEntries([lowTier], '2026-12-10T00:00:00.000Z').entries[0]!;

    const [strongModel] = applyPublishedProfilesToEntries([
      mkEntry({
        provider: 'anthropic',
        providerModelId: 'claude-sonnet-4-5',
        pricing: { currency: 'USD', billingUnit: 'per_1m_tokens', inputPerMillion: 3.0, outputPerMillion: 15.0, priceSource: 'ref', confidence: 'verified' },
      }),
    ], '2026-12-10T00:00:00.000Z').entries;

    const routed = resolveForDispatch({
      mode: 'router',
      dispatchRuntime: 'openai_compatible',
      decisionId: 'test-pptx-route',
      assessment: pptxTask,
      candidates: [lowTier, strongModel!],
      policy,
      resolvedFrom,
    });
    expect(routed.ok).toBe(true);
    expect(routed.providerModelId).toBe('claude-sonnet-4-5');
    expect(['balanced', 'advanced']).toContain(routed.decision.tier);
  });

});

describe('model usage ledger + budgets', () => {
  it('appends events, rolls period totals, soft-warns and hard-blocks; unknown ≠ $0', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-model-usage-'));
    temps.push(root);

    upsertModelUsageBudget(root, {
      id: 'bud-week-model',
      title: 'Weekly gpt-mini hard cap',
      scope: { modelId: 'gpt-mini', organization: true },
      period: 'week',
      limitUsd: 1,
      hardLimit: true,
      softWarnRatio: 0.8,
    });
    upsertModelUsageBudget(root, {
      id: 'bud-soft-runs',
      title: 'Soft daily runs',
      scope: { providerId: 'openai', organization: true },
      period: 'day',
      limitRuns: 10,
      hardLimit: false,
      softWarnRatio: 0.8,
    });

    const measured = appendModelUsageEvent(root, {
      providerId: 'openai',
      modelId: 'gpt-mini',
      employeeId: 'emp-1',
      promptTokens: 1_000_000,
      completionTokens: 0,
      estimatedCostUsd: 0.5,
      confidence: 'measured',
    });
    expect(measured.confidence).toBe('measured');
    expect(measured.estimatedCostUsd).toBe(0.5);

    const unknown = appendModelUsageEvent(root, {
      providerId: 'copilot',
      modelId: 'composer-2',
      employeeId: 'emp-1',
      confidence: 'unknown',
      estimatedCostUsd: 0,
    });
    expect(unknown.estimatedCostUsd).toBeNull();

    const store = readModelUsageBudgetsStore(root);
    const soft = checkModelUsageBudget({
      store,
      providerId: 'openai',
      modelId: 'other',
      expectedCostUsd: 0.01,
      expectedRuns: 9,
    });
    expect(soft.ok).toBe(true);
    expect(soft.warnings.length).toBeGreaterThan(0);

    const hard = checkModelUsageBudget({
      store,
      providerId: 'openai',
      modelId: 'gpt-mini',
      expectedCostUsd: 0.6,
    });
    expect(hard.ok).toBe(false);
    if (!hard.ok) expect(hard.blocked).toBe(true);

    const unknownHard = checkModelUsageBudget({
      store,
      providerId: 'openai',
      modelId: 'gpt-mini',
      expectedCostUsd: null,
    });
    expect(unknownHard.ok).toBe(false);

    const cards = buildUsageOverviewCards({ store });
    expect(cards.some((c) => c.key === 'bud-week-model' && c.costUsd >= 0.5)).toBe(true);
    expect(listModelUsageEvents(root).length).toBeGreaterThanOrEqual(2);
  });
});

describe('Published capability profiles, utility classification & backfill', () => {
  it('resolves published profiles for all major families including dated snapshots, effort suffixes, and OpenRouter prefixes', () => {
    const cases: Array<[string, string | undefined, string]> = [
      ['o3-2025-04-16', 'openai', 'o3'],
      ['gpt-5.2-2025-12-11', 'openai', 'gpt-5.2'],
      ['gpt-5.4', 'openai', 'gpt-5.4'],
      ['gpt-5.6-sol-high', 'openai', 'gpt-5.6'],
      ['gpt-5-mini', 'openai', 'gpt-5-mini'],
      ['gpt-4.1-mini', 'openai', 'gpt-4.1-mini'],
      ['gpt-4o-2024-11-20', 'openai', 'gpt-4o'],
      ['o4-mini-2025-04-16', 'openai', 'o4-mini'],
      ['o1-2024-12-17', 'openai', 'o1'],
      ['claude-opus-5-5-high', 'anthropic', 'claude-opus-5'],
      ['claude-sonnet-5-5', 'anthropic', 'claude-sonnet-5'],
      ['claude-fable-5-2-medium', 'anthropic', 'claude-fable'],
      ['claude-opus-4-6-max', 'anthropic', 'claude-opus-4'],
      ['claude-sonnet-4-5', 'anthropic', 'claude-sonnet-4'],
      ['anthropic/claude-sonnet-4-5-20250929', 'openrouter', 'claude-sonnet-4'],
      ['claude-haiku-4-5-20251001', 'anthropic', 'claude-haiku-4'],
      ['claude-3-7-sonnet-20250219', 'anthropic', 'claude-3-7-sonnet'],
      ['claude-3-5-haiku-20241022', 'anthropic', 'claude-3-5-haiku'],
      ['gemini-4-neon-medium', 'gemini', 'gemini-4-neon'],
      ['gemini-3-pro-preview', 'gemini', 'gemini-3'],
      ['google/gemini-2.5-pro', 'openrouter', 'gemini-2.5-pro'],
      ['models/gemini-2.5-flash', 'gemini', 'gemini-2.5-flash'],
      ['gemini-2.0-flash-exp', 'gemini', 'gemini-2.0'],
      ['gpt-6.3-astra', 'copilot', 'gpt-6'],
      ['auto', 'copilot', 'copilot-auto'],
      ['grok-4.7-high', 'grok', 'grok-4'],
      ['grok-3-mini', 'grok', 'grok-3-mini'],
      ['deepseek/deepseek-r1:free', 'openrouter', 'deepseek-r1'],
      ['deepseek-v3', 'openai_compatible', 'deepseek-v3'],
      ['qwen2.5-coder-32b-instruct', 'lm_studio', 'qwen-coder'],
      ['meta-llama/llama-3.3-70b-instruct', 'openrouter', 'llama-large'],
      ['codestral-latest', 'openai_compatible', 'codestral'],
      ['mistral-large-2411', 'openai_compatible', 'mistral-large'],
      ['gemma-3-27b-it', 'lm_studio', 'gemma'],
    ];

    for (const [modelId, provider, expectedFamily] of cases) {
      const profile = lookupPublishedCapabilityProfile(modelId, provider);
      expect(profile, `expected profile for ${modelId}`).toBeDefined();
      expect(profile!.familyKey).toBe(expectedFamily);
      expect(profile!.catalogVersion).toBe(PUBLISHED_PROFILE_CATALOG_VERSION);
      expect(profile!.uncertainty).toBeGreaterThanOrEqual(8);
      expect(profile!.uncertainty).toBeLessThanOrEqual(12);
      expect(profile!.notes.length).toBeGreaterThan(10);
      for (const domain of CORE_CAPABILITY_DOMAINS) {
        expect(profile!.scores[domain]).toBeGreaterThanOrEqual(50);
        expect(profile!.scores[domain]).toBeLessThanOrEqual(99);
      }
    }

    // Effort suffix differentiates high vs low on reasoning/coding cleanly.
    const highNeon = lookupPublishedCapabilityProfile('gemini-4-neon-high', 'gemini')!;
    const lowNeon = lookupPublishedCapabilityProfile('gemini-4-neon-low', 'gemini')!;
    expect(highNeon.scores.general_reasoning).toBeGreaterThan(lowNeon.scores.general_reasoning);
  });

  it('uses published baselines in domainCapabilityEstimate while preserving observed_operational > mcc_benchmark > published precedence', () => {
    const base = mkEntry({ provider: 'openai', providerModelId: 'gpt-5.2-2025-12-11' });
    const { entries: backfilled, updatedCount } = applyPublishedProfilesToEntries([base], '2026-12-10T00:00:00.000Z');
    expect(updatedCount).toBe(1);
    const withPub = backfilled[0]!;

    const pubEst = domainCapabilityEstimate(withPub, ['software_development', 'debugging']);
    expect(pubEst.score).not.toBeNull();
    expect(pubEst.source).toBe('published');
    expect(pubEst.samples).toBeGreaterThan(0);

    // mcc_benchmark overrides published.
    const withBench: ModelRegistryEntry = {
      ...withPub,
      evidenceProfiles: {
        ...withPub.evidenceProfiles,
        mcc_benchmark: {
          software_development: {
            domain: 'software_development',
            score: 81,
            evidenceClass: 'mcc_benchmark',
            samples: 4,
            uncertainty: 11,
            source: 'mcc-live-eval',
          },
        },
      },
    };
    const benchEst = domainCapabilityEstimate(withBench, ['software_development']);
    expect(benchEst.score).toBe(81);
    expect(benchEst.source).toBe('mcc_benchmark');

    // observed_operational (samples >= 3) overrides mcc_benchmark and published.
    const withObs: ModelRegistryEntry = {
      ...withBench,
      evidenceProfiles: {
        ...withBench.evidenceProfiles,
        observed_operational: {
          software_development: {
            domain: 'software_development',
            score: 96,
            evidenceClass: 'observed_operational',
            samples: 5,
            uncertainty: 6,
            source: 'workforce-operational',
          },
        },
      },
    };
    const obsEst = domainCapabilityEstimate(withObs, ['software_development']);
    expect(obsEst.score).toBe(96);
    expect(obsEst.source).toBe('observed_operational');
  });

  it('does not fabricate text-reasoning scores for non-chat utility models', async () => {
    const utilityIds = [
      'text-embedding-3-large',
      'whisper-1',
      'gpt-image-1',
      'tts-1',
      'dall-e-3',
      'omni-moderation-latest',
      'sora-2',
      'babbage-002',
      'davinci-002',
    ];
    for (const id of utilityIds) {
      expect(isNonChatUtilityModel(id), `expected ${id} to be non-chat utility`).toBe(true);
      expect(lookupPublishedCapabilityProfile(id, 'openai')).toBeUndefined();
    }

    const mockFetch: typeof fetch = (async () => new Response(JSON.stringify({
      data: [
        { id: 'gpt-5.2-2025-12-11' },
        { id: 'text-embedding-3-large' },
        { id: 'whisper-1' },
        { id: 'gpt-image-1' },
      ],
    }), { status: 200 })) as typeof fetch;

    const discovered = await discoverModelsForConnection({
      connection: { id: 'conn-oai', name: 'OpenAI', provider: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: 'k' },
      fetchImpl: mockFetch,
      now: '2026-12-10T00:00:00.000Z',
    });
    expect(discovered.ok).toBe(true);

    const gpt52 = discovered.entries.find((e) => e.providerModelId === 'gpt-5.2-2025-12-11')!;
    expect(Object.keys(gpt52.evidenceProfiles.published).length).toBe(CORE_CAPABILITY_DOMAINS.length);
    expect(gpt52.pricing.confidence).toBe('estimated');
    expect(gpt52.pricing.inputPerMillion).toBe(1.75);

    for (const utilId of ['text-embedding-3-large', 'whisper-1', 'gpt-image-1']) {
      const entry = discovered.entries.find((e) => e.providerModelId === utilId)!;
      expect(Object.keys(entry.evidenceProfiles.published)).toHaveLength(0);
      expect(domainCapabilityEstimate(entry, ['general_reasoning']).source).toBe('insufficient_evidence');
    }
    const img = discovered.entries.find((e) => e.providerModelId === 'gpt-image-1')!;
    expect(img.metadata.modalities.imageOut).toBe(true);
    expect(img.metadata.modalities.textOut).toBe(false);
    expect(img.runtimeCompatibility).toEqual(['image_generation']);
    expect(gpt52.metadata.modalities.imageIn).toBe(true);
  });

  it('preserves existing mcc_benchmark, observed_operational, and manual overrides across backfill and re-discovery', () => {
    const manualOverride = {
      currency: 'USD',
      billingUnit: 'per_1m_tokens' as const,
      inputPerMillion: 9.99,
      outputPerMillion: 19.99,
      priceSource: 'manual-override',
      confidence: 'manual_override' as const,
    };
    const existing = mkEntry({
      provider: 'anthropic',
      providerModelId: 'claude-sonnet-4-5',
      connectionId: 'conn-ant',
      manualPricingOverride: manualOverride,
      evidenceProfiles: {
        published: {},
        mcc_benchmark: {
          software_development: {
            domain: 'software_development',
            score: 88,
            evidenceClass: 'mcc_benchmark',
            samples: 4,
            source: 'mcc-live-eval',
          },
        },
        observed_operational: {
          debugging: {
            domain: 'debugging',
            score: 94,
            evidenceClass: 'observed_operational',
            samples: 6,
            source: 'workforce-operational',
          },
        },
      },
    });

    // Backfill populates published without touching mcc_benchmark, observed_operational, or manualPricingOverride.
    const first = applyPublishedProfilesToEntries([existing], '2026-12-10T00:00:00.000Z');
    expect(first.updatedCount).toBe(1);
    const updated = first.entries[0]!;
    expect(Object.keys(updated.evidenceProfiles.published).length).toBe(CORE_CAPABILITY_DOMAINS.length);
    expect(updated.evidenceProfiles.mcc_benchmark.software_development?.score).toBe(88);
    expect(updated.evidenceProfiles.observed_operational.debugging?.score).toBe(94);
    expect(updated.manualPricingOverride?.inputPerMillion).toBe(9.99);

    // Idempotent on second pass.
    const second = applyPublishedProfilesToEntries(first.entries, '2026-12-10T01:00:00.000Z');
    expect(second.updatedCount).toBe(0);

    // Re-discovery via reconcileDiscoveredModels also preserves mcc_benchmark, observed_operational, and manual overrides.
    const fresh = mkEntry({
      id: existing.id,
      provider: 'anthropic',
      providerModelId: 'claude-sonnet-4-5',
      connectionId: 'conn-ant',
    });
    const reconciled = reconcileDiscoveredModels({
      existing: [existing],
      discovered: [fresh],
      connectionId: 'conn-ant',
      discoverySucceeded: true,
      now: '2026-12-10T02:00:00.000Z',
    });
    const merged = reconciled.entries[0]!;
    expect(Object.keys(merged.evidenceProfiles.published).length).toBe(CORE_CAPABILITY_DOMAINS.length);
    expect(merged.evidenceProfiles.mcc_benchmark.software_development?.score).toBe(88);
    expect(merged.evidenceProfiles.observed_operational.debugging?.score).toBe(94);
    expect(merged.manualPricingOverride?.inputPerMillion).toBe(9.99);
  });

  it('keeps an operator score on a legacy domain ahead of the compact family prior', () => {
    const entry = mkEntry({
      id: 'lm_studio::conn-lm::qwen-local',
      provider: 'lm_studio',
      providerModelId: 'qwen-local',
      connectionId: 'conn-lm',
    });
    entry.evidenceProfiles.published = {
      writing: { domain: 'writing', score: 88, evidenceClass: 'published', samples: 1, uncertainty: 5, source: 'operator' },
      reasoning: { domain: 'reasoning', score: 88, evidenceClass: 'published', samples: 1, uncertainty: 5, source: 'operator' },
      instruction_following: { domain: 'instruction_following', score: 88, evidenceClass: 'published', samples: 1, uncertainty: 5, source: 'operator' },
    };
    const applied = applyPublishedProfilesToEntries([entry], '2026-12-12T00:00:00.000Z');
    const updated = applied.entries[0]!;
    expect(updated.evidenceProfiles.published.technical_writing?.score).toBe(88);
    expect(updated.evidenceProfiles.published.technical_writing?.source).toBe('operator');
    expect(updated.evidenceProfiles.published.general_reasoning?.score).toBe(88);
    const estimate = domainCapabilityEstimate(updated, ['technical_writing']);
    expect(estimate.weakestScore).toBe(88);
  });
});

describe('Overhauled Model Router: accurate endpoint classification, stale catalog repair & multi-scenario routing', () => {
  it('classifies Gemini supportedGenerationMethods (bidiGenerateContent) and non-chat variants accurately at discovery time without prefix-matching base families', async () => {
    const mockFetch: typeof fetch = (async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes('generativelanguage.googleapis.com')) {
        return new Response(JSON.stringify({
          models: [
            { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent', 'countTokens'], inputTokenLimit: 1_048_576, outputTokenLimit: 65_536 },
            { name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent', 'countTokens'], inputTokenLimit: 1_048_576, outputTokenLimit: 65_536 },
            { name: 'models/gemini-2.5-flash-native-audio-latest', supportedGenerationMethods: ['bidiGenerateContent'], inputTokenLimit: 131_072 },
            { name: 'models/gemini-custom-bidi-only', supportedGenerationMethods: ['bidiGenerateContent'] },
            { name: 'models/gemini-2.5-flash-preview-tts', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-2.0-flash-exp-image-generation', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-2.5-flash-image', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemma-3-27b-it', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/imagen-3.0-generate-002', supportedGenerationMethods: ['predict'] },
            { name: 'models/veo-2.0-generate-001', supportedGenerationMethods: ['predictLongRunning'] },
            { name: 'models/lyria-realtime-exp', supportedGenerationMethods: ['bidiGenerateContent'] },
            { name: 'models/gemini-embedding-001', supportedGenerationMethods: ['embedContent'] },
            { name: 'models/aqa', supportedGenerationMethods: ['generateAnswer'] },
          ],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        data: [
          { id: 'gpt-4o' },
          { id: 'gpt-4o-mini' },
          { id: 'gpt-5.2' },
          { id: 'gpt-4o-realtime-preview' },
          { id: 'gpt-4o-audio-preview' },
          { id: 'gpt-realtime' },
          { id: 'gpt-audio' },
          { id: 'gpt-4o-transcribe' },
          { id: 'gpt-4o-mini-tts' },
          { id: 'gpt-4o-search-preview' },
          { id: 'gpt-image-1' },
          { id: 'dall-e-3' },
          { id: 'text-embedding-3-large' },
          { id: 'whisper-1' },
          { id: 'sora-2' },
          { id: 'omni-moderation-latest' },
        ],
      }), { status: 200 });
    }) as typeof fetch;

    const geminiDisc = await discoverModelsForConnection({
      connection: { id: 'conn-gem', name: 'Gemini', provider: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', apiKey: 'k' },
      fetchImpl: mockFetch,
      now: '2026-12-11T00:00:00.000Z',
    });
    expect(geminiDisc.ok).toBe(true);

    const byGemId = new Map(geminiDisc.entries.map((e) => [e.providerModelId, e]));
    expect(byGemId.get('gemini-2.5-flash')!.runtimeCompatibility).toEqual(['openai_compatible', 'tool_loop']);
    expect(Object.keys(byGemId.get('gemini-2.5-flash')!.evidenceProfiles.published).length).toBe(CORE_CAPABILITY_DOMAINS.length);
    expect(byGemId.get('gemini-2.5-flash')!.pricing.confidence).toBe('estimated');

    // Non-chat Gemini models must NEVER get openai_compatible, tool_loop, published chat scores, or base chat pricing
    expect(byGemId.get('gemini-2.5-flash-native-audio-latest')!.runtimeCompatibility).toEqual(['realtime_audio']);
    expect(byGemId.get('gemini-custom-bidi-only')!.runtimeCompatibility).toEqual(['realtime_audio']);
    expect(byGemId.get('gemini-2.5-flash-preview-tts')!.runtimeCompatibility).toEqual(['tts']);
    expect(byGemId.get('gemini-2.0-flash-exp-image-generation')!.runtimeCompatibility).toEqual(['image_generation']);
    expect(byGemId.get('gemini-2.5-flash-image')!.runtimeCompatibility).toEqual(['image_generation']);
    expect(byGemId.get('imagen-3.0-generate-002')!.runtimeCompatibility).toEqual(['image_generation']);
    expect(byGemId.get('veo-2.0-generate-001')!.runtimeCompatibility).toEqual(['video_generation']);
    expect(byGemId.get('lyria-realtime-exp')!.runtimeCompatibility).toEqual(['music_generation']);
    expect(byGemId.get('gemini-embedding-001')!.runtimeCompatibility).toEqual(['embedding']);
    expect(byGemId.get('gemma-3-27b-it')!.runtimeCompatibility).toEqual([]);
    expect(byGemId.get('aqa')!.runtimeCompatibility).toEqual([]);

    for (const nonChatId of [
      'gemini-2.5-flash-native-audio-latest',
      'gemini-custom-bidi-only',
      'gemini-2.5-flash-preview-tts',
      'gemini-2.0-flash-exp-image-generation',
      'gemini-2.5-flash-image',
      'gemma-3-27b-it',
      'imagen-3.0-generate-002',
      'veo-2.0-generate-001',
      'lyria-realtime-exp',
      'gemini-embedding-001',
      'aqa',
    ]) {
      const entry = byGemId.get(nonChatId)!;
      expect(entry.runtimeCompatibility, `${nonChatId} must not include openai_compatible`).not.toContain('openai_compatible');
      expect(entry.runtimeCompatibility, `${nonChatId} must not include tool_loop`).not.toContain('tool_loop');
      expect(Object.keys(entry.evidenceProfiles.published), `${nonChatId} must not inherit published profile`).toHaveLength(0);
      expect(entry.pricing.confidence, `${nonChatId} must not inherit base chat reference pricing`).toBe('unknown');
    }

    const oaiDisc = await discoverModelsForConnection({
      connection: { id: 'conn-oai', name: 'OpenAI', provider: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: 'k' },
      fetchImpl: mockFetch,
      now: '2026-12-11T00:00:00.000Z',
    });
    expect(oaiDisc.ok).toBe(true);
    const byOaiId = new Map(oaiDisc.entries.map((e) => [e.providerModelId, e]));

    expect(byOaiId.get('gpt-4o-realtime-preview')!.runtimeCompatibility).toEqual(['realtime_audio']);
    expect(byOaiId.get('gpt-4o-audio-preview')!.runtimeCompatibility).toEqual(['realtime_audio']);
    expect(byOaiId.get('gpt-realtime')!.runtimeCompatibility).toEqual(['realtime_audio']);
    expect(byOaiId.get('gpt-audio')!.runtimeCompatibility).toEqual(['realtime_audio']);
    expect(byOaiId.get('gpt-4o-transcribe')!.runtimeCompatibility).toEqual(['audio_transcription']);
    expect(byOaiId.get('whisper-1')!.runtimeCompatibility).toEqual(['audio_transcription']);
    expect(byOaiId.get('gpt-4o-mini-tts')!.runtimeCompatibility).toEqual(['tts']);
    expect(byOaiId.get('gpt-4o-search-preview')!.runtimeCompatibility).toEqual([]);
    expect(byOaiId.get('gpt-image-1')!.runtimeCompatibility).toEqual(['image_generation']);
    expect(byOaiId.get('dall-e-3')!.runtimeCompatibility).toEqual(['image_generation']);
    expect(byOaiId.get('text-embedding-3-large')!.runtimeCompatibility).toEqual(['embedding']);
    expect(byOaiId.get('sora-2')!.runtimeCompatibility).toEqual(['video_generation']);
    expect(byOaiId.get('omni-moderation-latest')!.runtimeCompatibility).toEqual(['moderation']);

    for (const nonChatId of [
      'gpt-4o-realtime-preview',
      'gpt-4o-audio-preview',
      'gpt-realtime',
      'gpt-audio',
      'gpt-4o-transcribe',
      'gpt-4o-mini-tts',
      'gpt-4o-search-preview',
    ]) {
      const entry = byOaiId.get(nonChatId)!;
      expect(Object.keys(entry.evidenceProfiles.published), `${nonChatId} must not inherit gpt-4o published profile`).toHaveLength(0);
      expect(entry.pricing.confidence, `${nonChatId} must not inherit gpt-4o reference pricing`).toBe('unknown');
    }
  });

  it('automatically repairs stale model-intelligence.json entries with wrong runtimeCompatibility, published profiles, and reference pricing', () => {
    const staleProfile = {
      general_reasoning: {
        domain: 'general_reasoning',
        score: 84,
        evidenceClass: 'published' as const,
        samples: 1,
        uncertainty: 8,
        source: 'published-catalog:2026.12.1:gemini-2.5-flash',
      },
    };
    const stalePricing = {
      currency: 'USD',
      billingUnit: 'per_1m_tokens' as const,
      inputPerMillion: 0.15,
      outputPerMillion: 0.6,
      priceSource: 'reference-catalog',
      confidence: 'estimated' as const,
    };
    const staleEntries: ModelRegistryEntry[] = [
      mkEntry({
        provider: 'gemini',
        providerModelId: 'gemini-2.5-flash-native-audio-latest',
        runtimeCompatibility: ['openai_compatible', 'tool_loop'],
        pricing: stalePricing,
        evidenceProfiles: { published: staleProfile, mcc_benchmark: {}, observed_operational: {} },
      }),
      mkEntry({
        provider: 'gemini',
        providerModelId: 'gemini-2.0-flash-exp-image-generation',
        runtimeCompatibility: ['openai_compatible', 'tool_loop', 'image_generation'],
        pricing: stalePricing,
        evidenceProfiles: { published: staleProfile, mcc_benchmark: {}, observed_operational: {} },
      }),
      mkEntry({
        provider: 'gemini',
        providerModelId: 'gemini-2.5-flash-preview-tts',
        runtimeCompatibility: ['openai_compatible', 'tool_loop'],
        pricing: stalePricing,
        evidenceProfiles: { published: staleProfile, mcc_benchmark: {}, observed_operational: {} },
      }),
      mkEntry({
        provider: 'gemini',
        providerModelId: 'gemma-3-27b-it',
        runtimeCompatibility: ['openai_compatible', 'tool_loop'],
        evidenceProfiles: { published: staleProfile, mcc_benchmark: {}, observed_operational: {} },
      }),
      mkEntry({
        provider: 'openai',
        providerModelId: 'gpt-4o-realtime-preview',
        runtimeCompatibility: ['openai_compatible', 'tool_loop'],
        pricing: stalePricing,
        evidenceProfiles: { published: staleProfile, mcc_benchmark: {}, observed_operational: {} },
      }),
    ];

    const repaired = applyPublishedProfilesToEntries(staleEntries, '2026-12-11T00:00:00.000Z');
    expect(repaired.updatedCount).toBe(5);
    const byId = new Map(repaired.entries.map((e) => [e.providerModelId, e]));

    expect(byId.get('gemini-2.5-flash-native-audio-latest')!.runtimeCompatibility).toEqual(['realtime_audio']);
    expect(byId.get('gemini-2.0-flash-exp-image-generation')!.runtimeCompatibility).toEqual(['image_generation']);
    expect(byId.get('gemini-2.5-flash-preview-tts')!.runtimeCompatibility).toEqual(['tts']);
    expect(byId.get('gemma-3-27b-it')!.runtimeCompatibility).toEqual([]);
    expect(byId.get('gpt-4o-realtime-preview')!.runtimeCompatibility).toEqual(['realtime_audio']);

    for (const entry of repaired.entries) {
      for (const domain of Object.keys(entry.evidenceProfiles.published)) {
        expect(CORE_CAPABILITY_DOMAINS).not.toContain(domain);
      }
      expect(entry.metadata.toolCalling).toBe(false);
    }
    expect(byId.get('gemini-2.5-flash-native-audio-latest')!.pricing.confidence).toBe('unknown');

    // Second pass is strictly idempotent.
    const secondPass = applyPublishedProfilesToEntries(repaired.entries, '2026-12-11T01:00:00.000Z');
    expect(secondPass.updatedCount).toBe(0);
  });

  it('prefers stable production chat models over preview/exp/dated snapshot variants when capability scores are close', () => {
    const task = classifyTaskComplexity({ title: 'Draft Q4 partner update email', workKind: 'writing' });
    const { policy, resolvedFrom } = resolveHierarchicalPolicy({ organization: { preference: 'balanced' } });

    const pair1 = applyPublishedProfilesToEntries([
      mkEntry({
        provider: 'gemini',
        providerModelId: 'gemini-2.5-flash-preview-05-20',
        pricing: { currency: 'USD', billingUnit: 'per_1m_tokens', inputPerMillion: 0.15, outputPerMillion: 0.6, priceSource: 'ref', confidence: 'verified' },
      }),
      mkEntry({
        provider: 'gemini',
        providerModelId: 'gemini-2.5-flash',
        pricing: { currency: 'USD', billingUnit: 'per_1m_tokens', inputPerMillion: 0.15, outputPerMillion: 0.6, priceSource: 'ref', confidence: 'verified' },
      }),
    ], '2026-12-11T00:00:00.000Z').entries;

    const r1 = selectAdaptiveModel({
      decisionId: 'stable-gemini',
      assessment: task,
      candidates: pair1,
      policy,
      resolvedFrom,
    });
    expect(r1.ok).toBe(true);
    if (r1.ok) expect(r1.selectedModel?.providerModelId).toBe('gemini-2.5-flash');

    const pair2 = applyPublishedProfilesToEntries([
      mkEntry({
        provider: 'openai',
        providerModelId: 'gpt-5.2-2025-12-11',
        pricing: { currency: 'USD', billingUnit: 'per_1m_tokens', inputPerMillion: 1.75, outputPerMillion: 14, priceSource: 'ref', confidence: 'verified' },
      }),
      mkEntry({
        provider: 'openai',
        providerModelId: 'gpt-5.2',
        pricing: { currency: 'USD', billingUnit: 'per_1m_tokens', inputPerMillion: 1.75, outputPerMillion: 14, priceSource: 'ref', confidence: 'verified' },
      }),
    ], '2026-12-11T00:00:00.000Z').entries;

    const r2 = selectAdaptiveModel({
      decisionId: 'stable-gpt52',
      assessment: task,
      candidates: pair2,
      policy,
      resolvedFrom,
    });
    expect(r2.ok).toBe(true);
    if (r2.ok) expect(r2.selectedModel?.providerModelId).toBe('gpt-5.2');
  });

  it('selects the right model (and NEVER a trap model) across all 7 realistic multi-provider workforce scenarios', async () => {
    const TRAP_IDS = new Set([
      'gemini-2.5-flash-native-audio-latest',
      'gemini-2.5-flash-preview-tts',
      'gemini-2.0-flash-exp-image-generation',
      'gemma-3-27b-it',
      'gpt-4o-realtime-preview',
      'gpt-4o-audio-preview',
      'gpt-image-1',
      'dall-e-3',
      'imagen-3.0-generate-002',
      'text-embedding-3-large',
      'whisper-1',
      'sora-2',
    ]);

    const mockFetch: typeof fetch = (async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes('api.openai.com')) {
        return new Response(JSON.stringify({
          data: [
            { id: 'gpt-4o' },
            { id: 'gpt-4o-mini' },
            { id: 'gpt-5.2' },
            { id: 'gpt-4o-realtime-preview' },
            { id: 'gpt-4o-audio-preview' },
            { id: 'gpt-image-1' },
            { id: 'dall-e-3' },
            { id: 'text-embedding-3-large' },
            { id: 'whisper-1' },
            { id: 'sora-2' },
          ],
        }), { status: 200 });
      }
      if (u.includes('generativelanguage.googleapis.com')) {
        return new Response(JSON.stringify({
          models: [
            { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-2.5-flash-native-audio-latest', supportedGenerationMethods: ['bidiGenerateContent'] },
            { name: 'models/gemini-2.5-flash-preview-tts', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-2.0-flash-exp-image-generation', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemma-3-27b-it', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/imagen-3.0-generate-002', supportedGenerationMethods: ['predict'] },
          ],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        data: [
          { id: 'claude-sonnet-4-5' },
        ],
      }), { status: 200 });
    }) as typeof fetch;

    const oai = await discoverModelsForConnection({
      connection: { id: 'c-oai', name: 'OpenAI', provider: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: 'k' },
      fetchImpl: mockFetch,
      now: '2026-12-11T00:00:00.000Z',
    });
    const gem = await discoverModelsForConnection({
      connection: { id: 'c-gem', name: 'Gemini', provider: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', apiKey: 'k' },
      fetchImpl: mockFetch,
      now: '2026-12-11T00:00:00.000Z',
    });
    const ant = await discoverModelsForConnection({
      connection: { id: 'c-ant', name: 'Anthropic', provider: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', apiKey: 'k' },
      fetchImpl: mockFetch,
      now: '2026-12-11T00:00:00.000Z',
    });
    const cursor = discoverCopilotCliModels({
      models: [{ id: 'composer-2.5', label: 'Composer 2.5' }, { id: 'auto' }],
      now: '2026-12-11T00:00:00.000Z',
    });

    const mixedCatalog = [...oai.entries, ...gem.entries, ...ant.entries, ...cursor.entries];
    const { policy, resolvedFrom } = resolveHierarchicalPolicy({ organization: { preference: 'balanced' } });

    // Scenario 1: Graphic Designer (Glyph) chat tool-loop for "Generate a ragdoll cat image"
    // Must select a stable vision/tool chat model, NEVER native-audio, image-generation, or gemma.
    const glyphChat = resolveForDispatch({
      mode: 'router',
      dispatchRuntime: 'openai_compatible',
      requireImageCapable: true,
      decisionId: 'scen-1-glyph-chat',
      employeeId: 'emp-glyph',
      assessment: classifyTaskComplexity({ title: 'Generate a ragdoll cat image', workKind: 'creative' }),
      candidates: mixedCatalog,
      policy,
      resolvedFrom,
    });
    expect(glyphChat.ok).toBe(true);
    expect(TRAP_IDS.has(glyphChat.providerModelId!)).toBe(false);
    expect(['gemini-2.5-flash', 'gpt-4o', 'gpt-5.2', 'gemini-2.5-pro', 'claude-sonnet-4-5']).toContain(glyphChat.providerModelId);

    // Also verify `auto` + `requireImageCapable: true` NEVER selects a trap model!
    const glyphAuto = resolveForDispatch({
      mode: 'router',
      dispatchRuntime: 'auto',
      requireImageCapable: true,
      decisionId: 'scen-1b-glyph-auto',
      employeeId: 'emp-glyph',
      assessment: classifyTaskComplexity({ title: 'Generate a ragdoll cat image', workKind: 'creative' }),
      candidates: mixedCatalog,
      policy,
      resolvedFrom,
    });
    expect(glyphAuto.ok).toBe(true);
    expect(TRAP_IDS.has(glyphAuto.providerModelId!)).toBe(false);

    // Scenario 2: Image generation endpoint (dispatchRuntime: 'image_generation') -> selects gpt-image-1 or imagen-*
    const imageGen = resolveForDispatch({
      mode: 'router',
      dispatchRuntime: 'image_generation',
      decisionId: 'scen-2-image-gen',
      assessment: classifyTaskComplexity({ title: 'Generate a ragdoll cat image', workKind: 'creative' }),
      candidates: mixedCatalog,
      policy,
      resolvedFrom,
    });
    expect(imageGen.ok).toBe(true);
    expect(['gpt-image-1', 'imagen-3.0-generate-002']).toContain(imageGen.providerModelId);

    // Scenario 3: Diagram / Mermaid / SVG architecture task -> strong coding/structured chat model
    const diagram = resolveForDispatch({
      mode: 'router',
      dispatchRuntime: 'openai_compatible',
      decisionId: 'scen-3-diagram',
      assessment: classifyTaskComplexity({
        title: 'Create Mermaid architecture diagram and SVG flowchart for event pipeline',
        workKind: 'general',
      }),
      candidates: mixedCatalog,
      policy,
      resolvedFrom,
    });
    expect(diagram.ok).toBe(true);
    expect(TRAP_IDS.has(diagram.providerModelId!)).toBe(false);
    expect(['gpt-5.2', 'claude-sonnet-4-5', 'gemini-2.5-pro', 'gemini-2.5-flash', 'gpt-4o']).toContain(diagram.providerModelId);

    // Scenario 4: PowerPoint / slide deck presentation task -> strong planning/writing chat model
    const pptx = resolveForDispatch({
      mode: 'router',
      dispatchRuntime: 'openai_compatible',
      decisionId: 'scen-4-pptx',
      assessment: classifyTaskComplexity({
        title: 'Create a 12-slide PowerPoint presentation deck for quarterly executive review',
        workKind: 'general',
      }),
      candidates: mixedCatalog,
      policy,
      resolvedFrom,
    });
    expect(pptx.ok).toBe(true);
    expect(TRAP_IDS.has(pptx.providerModelId!)).toBe(false);
    expect(['gpt-5.2', 'claude-sonnet-4-5', 'gemini-2.5-pro', 'gemini-2.5-flash', 'gpt-4o']).toContain(pptx.providerModelId);

    // Scenario 5: Complex software debugging / architecture task -> advanced reasoning/coding model
    const complexDebug = resolveForDispatch({
      mode: 'router',
      dispatchRuntime: 'openai_compatible',
      decisionId: 'scen-5-complex-debug',
      assessment: classifyTaskComplexity({
        title: 'Debug cross-domain concurrency deadlock and redesign protocol architecture',
        workKind: 'software',
      }),
      candidates: mixedCatalog,
      policy,
      resolvedFrom,
    });
    expect(complexDebug.ok).toBe(true);
    expect(TRAP_IDS.has(complexDebug.providerModelId!)).toBe(false);
    expect(['gpt-5.2', 'claude-sonnet-4-5', 'gemini-2.5-pro']).toContain(complexDebug.providerModelId);
    expect(complexDebug.decision.tier).toBe('advanced');

    // Scenario 6: Research & evidence synthesis task -> strong research/long-context model
    const research = resolveForDispatch({
      mode: 'router',
      dispatchRuntime: 'openai_compatible',
      decisionId: 'scen-6-research',
      assessment: classifyTaskComplexity({
        title: 'Research and synthesise peer-reviewed evidence citations across 40k token dossier',
        workKind: 'research',
        estimatedContextTokens: 40_000,
      }),
      candidates: mixedCatalog,
      policy,
      resolvedFrom,
    });
    expect(research.ok).toBe(true);
    expect(TRAP_IDS.has(research.providerModelId!)).toBe(false);
    expect(['gemini-2.5-pro', 'gemini-2.5-flash', 'gpt-5.2', 'claude-sonnet-4-5']).toContain(research.providerModelId);

    // Scenario 7: Routine JSON extraction / tagging task -> efficient fast chat model (gpt-4o-mini / gemini-2.5-flash)
    const { policy: economyPolicy, resolvedFrom: econFrom } = resolveHierarchicalPolicy({
      organization: { preference: 'economy' },
    });
    const routineJson = resolveForDispatch({
      mode: 'router',
      dispatchRuntime: 'openai_compatible',
      decisionId: 'scen-7-routine-json',
      assessment: classifyTaskComplexity({
        title: 'Extract and tag JSON metadata fields from incoming ticket',
        workKind: 'operations',
      }),
      candidates: mixedCatalog,
      policy: economyPolicy,
      resolvedFrom: econFrom,
    });
    expect(routineJson.ok).toBe(true);
    expect(TRAP_IDS.has(routineJson.providerModelId!)).toBe(false);
    expect(['gpt-4o-mini', 'gemini-2.5-flash']).toContain(routineJson.providerModelId);
  });
});

describe('Cost versus intelligence routing', () => {
  function catalog(ids: string[]) {
    const rates: Record<string, [number, number]> = {
      'gpt-5-nano': [0.05, 0.4],
      'gemini-2.5-flash': [0.15, 0.6],
      'gemini-2.5-pro': [1.25, 10],
      'claude-opus-4-6': [15, 75],
    };
    return applyPublishedProfilesToEntries(ids.map((providerModelId) => {
      const provider = providerModelId.startsWith('claude') ? 'anthropic' as const
        : providerModelId.startsWith('gemini') ? 'gemini' as const
          : 'openai' as const;
      const [inputPerMillion, outputPerMillion] = rates[providerModelId] ?? [1, 4];
      return mkEntry({
        provider,
        providerModelId,
        pricing: {
          currency: 'USD',
          billingUnit: 'per_1m_tokens',
          inputPerMillion,
          outputPerMillion,
          priceSource: 'reference-catalog',
          confidence: 'estimated',
        },
      });
    }), '2026-12-12T00:00:00.000Z').entries;
  }

  it('records known token rates on the capability assessment', () => {
    const [nano] = catalog(['gpt-5-nano']);
    const cost = knownTokenCost(nano!);
    expect(cost.known).toBe(true);
    expect(cost.inputPerMillion).toBe(0.05);
    expect(cost.outputPerMillion).toBe(0.4);
    const estimate = domainCapabilityEstimate(nano!, ['software_development', 'debugging']);
    expect(estimate.weakestScore).not.toBeNull();
    expect(estimate.weakestScore!).toBeLessThan(78);
  });

  it('uses a cheap model for trivial extraction and refuses it for routine coding', () => {
    expect(DEFAULT_ROUTING_POLICY.useJevRouting).toBe(true);
    const candidates = catalog(['gpt-5-nano', 'gemini-2.5-flash', 'claude-opus-4-6']);
    const { policy, resolvedFrom } = resolveHierarchicalPolicy({});

    const trivial = selectAdaptiveModel({
      decisionId: 'cost-trivial',
      assessment: classifyTaskComplexity({ title: 'Extract and tag JSON metadata fields', workKind: 'operations' }),
      candidates,
      policy,
      resolvedFrom,
    });
    expect(trivial.ok).toBe(true);
    if (trivial.ok) {
      expect(trivial.selectedModel?.providerModelId).toBe('gpt-5-nano');
      expect(trivial.decision.explanation).toContain('per 1M');
    }

    const routine = selectAdaptiveModel({
      decisionId: 'cost-routine',
      assessment: classifyTaskComplexity({ title: 'Review the player controller notes', workKind: 'software' }),
      candidates,
      policy,
      resolvedFrom,
    });
    expect(routine.ok).toBe(true);
    if (routine.ok) {
      expect(routine.selectedModel?.providerModelId).toBe('gemini-2.5-flash');
      const nanoRow = routine.decision.candidatesEvaluated.find((row) => row.providerModelId === 'gpt-5-nano');
      expect(nanoRow?.eligible).toBe(false);
      expect(nanoRow?.regressionRisk).toBe('high');
    }
  });

  it('reserves frontier models for complex work and keeps flash off architecture debugging', () => {
    const candidates = catalog(['gpt-5-nano', 'gemini-2.5-flash', 'claude-opus-4-6', 'gemini-2.5-pro']);
    const { policy, resolvedFrom } = resolveHierarchicalPolicy({});
    const complex = selectAdaptiveModel({
      decisionId: 'cost-complex',
      assessment: classifyTaskComplexity({
        title: 'Debug cross-domain concurrency deadlock and redesign protocol architecture',
        workKind: 'software',
      }),
      candidates,
      policy,
      resolvedFrom,
    });
    expect(complex.ok).toBe(true);
    if (complex.ok) {
      expect(['gemini-2.5-pro', 'claude-opus-4-6']).toContain(complex.selectedModel?.providerModelId);
      expect(complex.selectedModel?.providerModelId).not.toBe('gpt-5-nano');
      expect(complex.selectedModel?.providerModelId).not.toBe('gemini-2.5-flash');
    }
  });
});
