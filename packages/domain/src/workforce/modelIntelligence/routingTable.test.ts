import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OpenAiCompatibleProvider } from '../../ai/openaiCompatibleProvider.js';
import { classifyAndReclassifyModelFailure, runCapabilityVerificationSuite } from './capabilityProbe.js';
import { classifyTaskComplexity } from './classify.js';
import { buildModelEntryId, discoverSpecialisedMediaStudioModels, setPublishedRating } from './discovery.js';
import { buildJevRoutingShortlist, selectModelWithJev } from './jevRouter.js';
import type { JevDecideRequest } from '../jevDecision.js';
import { applyPublishedProfilesToEntries } from './publishedProfiles.js';
import { emptyModelRegistryStore, readModelRegistryStore, writeModelRegistryStore } from './records.js';
import { DEFAULT_ROUTING_POLICY } from './routing.js';
import { buildVerifiedRoutingTable, classifyRoutingTaskSlot } from './routingTable.js';
import { CORE_CAPABILITY_DOMAINS, ROUTING_TASK_SLOTS, type ModelRegistryEntry } from './types.js';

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
      sources: { discovery: { source: 'test', retrievedAt: '2026-12-01T00:00:00.000Z' } },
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
    lastDiscoveredAt: '2026-12-01T00:00:00.000Z',
    ...partial,
  };
}

describe('Verified Routing Table (buildVerifiedRoutingTable)', () => {
  it('populates all 13 canonical task slots, ranks verified models above unverified ones, and excludes failed/reclassified models', () => {
    const unverifiedHighScore = setPublishedRating(
      mkEntry({ provider: 'openai', providerModelId: 'gpt-5-unverified', availability: 'discovered' }),
      { domain: 'tool_use', score: 96, samples: 5, source: 'published' },
    );
    const verifiedLowerScore = setPublishedRating(
      mkEntry({
        provider: 'openai',
        providerModelId: 'gpt-4.1-verified',
        availability: 'verified_callable',
        capabilityVerification: {
          verifiedAt: '2026-12-10T00:00:00.000Z',
          mode: 'probe',
          chatOk: true,
          jsonModeOk: true,
          toolCallOk: true,
        },
      }),
      { domain: 'tool_use', score: 82, samples: 5, source: 'published' },
    );
    const failedProbe = mkEntry({
      provider: 'gemini',
      providerModelId: 'gemini-broken-chat',
      availability: 'discovered',
      capabilityVerification: {
        verifiedAt: '2026-12-10T00:00:00.000Z',
        mode: 'probe',
        chatOk: false,
        rejectedReasons: ['Chat probe failed'],
      },
    });
    const reclassifiedRealtime = mkEntry({
      provider: 'gemini',
      providerModelId: 'gemini-live-audio',
      runtimeCompatibility: ['realtime_audio'],
      metadata: {
        modalities: { textIn: true, textOut: false, audio: true },
        toolCalling: false,
        structuredOutput: false,
        sources: {},
      },
      capabilityVerification: {
        verifiedAt: '2026-12-10T00:00:00.000Z',
        mode: 'probe',
        chatOk: false,
        reclassifiedFrom: ['openai_compatible', 'tool_loop'],
      },
    });
    const imageModel = mkEntry({
      provider: 'openai',
      providerModelId: 'gpt-image-1',
      availability: 'verified_callable',
      runtimeCompatibility: ['image_generation'],
      metadata: {
        modalities: { textIn: true, textOut: false, imageOut: true },
        toolCalling: false,
        sources: {},
      },
      capabilityVerification: {
        verifiedAt: '2026-12-10T00:00:00.000Z',
        mode: 'probe',
        imageGenOk: true,
      },
    });
    const cursorCoder = mkEntry({
      provider: 'copilot',
      providerModelId: 'claude-sonnet-4-6',
      availability: 'verified_callable',
      runtimeCompatibility: ['coding_agent', 'native_cli'],
    });

    const table = buildVerifiedRoutingTable(
      [unverifiedHighScore, verifiedLowerScore, failedProbe, reclassifiedRealtime, imageModel, cursorCoder],
      DEFAULT_ROUTING_POLICY,
      '2026-12-11T00:00:00.000Z',
    );

    expect(Object.keys(table.slots)).toEqual([...ROUTING_TASK_SLOTS]);

    const chatSlot = table.slots.chat_tool_loop;
    expect(chatSlot.primary?.modelId).toBe(verifiedLowerScore.id);
    expect(chatSlot.primary?.verified).toBe(true);
    expect(chatSlot.primary?.verificationStatus).toBe('verified');
    expect(chatSlot.fallbacks.map((f) => f.modelId)).toContain(unverifiedHighScore.id);
    expect(chatSlot.fallbacks.map((f) => f.modelId)).not.toContain(failedProbe.id);
    expect(chatSlot.fallbacks.map((f) => f.modelId)).not.toContain(reclassifiedRealtime.id);
    expect(chatSlot.verifiedCount).toBe(1);
    expect(chatSlot.unverifiedCount).toBe(1);

    expect(table.slots.image_generation.primary?.modelId).toBe(imageModel.id);
    expect(table.slots.coding_agent.primary?.modelId).toBe(cursorCoder.id);
    expect(table.slots.realtime_audio.primary?.modelId).toBe(reclassifiedRealtime.id);
    expect(table.slots.realtime_audio.primary?.verificationStatus).toBe('reclassified');

    // Verify persistence round-trip in model-intelligence.json
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-rt-'));
    temps.push(root);
    const store = { ...emptyModelRegistryStore(), entries: [verifiedLowerScore, imageModel], routingTable: table };
    writeModelRegistryStore(root, store);
    const reloaded = readModelRegistryStore(root);
    expect(reloaded.routingTable?.slots.chat_tool_loop.primary?.modelId).toBe(verifiedLowerScore.id);
    expect(reloaded.routingTable?.slots.image_generation.primary?.modelId).toBe(imageModel.id);
  });

  it('maps TaskAssessment + dispatchRuntime into canonical routing task slots', () => {
    const imgTask = classifyTaskComplexity({ title: 'Generate an image banner for launch' });
    expect(classifyRoutingTaskSlot({ assessment: imgTask })).toBe('image_generation');

    const diagramTask = classifyTaskComplexity({ title: 'Create a mermaid architecture diagram' });
    expect(classifyRoutingTaskSlot({ assessment: diagramTask })).toBe('diagram_generation');

    const deckTask = classifyTaskComplexity({ title: 'Build a board slide deck presentation' });
    expect(classifyRoutingTaskSlot({ assessment: deckTask })).toBe('presentation_deck');

    const codeTask = classifyTaskComplexity({ title: 'Refactor parser', workKind: 'software' });
    expect(classifyRoutingTaskSlot({ assessment: codeTask, dispatchRuntime: 'copilot' })).toBe('coding_agent');
  });
});

describe('Capability Probe & Auto-Reclassification Runner', () => {
  it('refuses to run paid probes without explicit confirmLive: true', async () => {
    const res = await runCapabilityVerificationSuite({
      entries: [mkEntry({ provider: 'openai', providerModelId: 'gpt-4o-mini' })],
      confirmLive: false,
      budgetUsd: 0.10,
      runner: {
        probeChat: async () => ({ ok: true, text: '{"ok":true}' }),
      },
    });
    expect(res.ok).toBe(false);
  });

  it('auto-reclassifies bidiGenerateContent, JSON-mode fallback, image-only, and deprecated/404 models', async () => {
    const realtime = mkEntry({ provider: 'gemini', providerModelId: 'gemini-2.5-flash-native' });
    const jsonDisabled = mkEntry({ provider: 'gemini', providerModelId: 'gemma-3-27b' });
    const jsonAndChatBroken = mkEntry({ provider: 'openai', providerModelId: 'broken-model' });
    const imageOnly = mkEntry({ provider: 'openai', providerModelId: 'custom-image-endpoint' });
    const deprecated = mkEntry({ provider: 'openai', providerModelId: 'gpt-3.5-old' });
    const healthy = mkEntry({ provider: 'openai', providerModelId: 'gpt-4.1-mini' });

    const run = await runCapabilityVerificationSuite({
      entries: [realtime, jsonDisabled, jsonAndChatBroken, imageOnly, deprecated, healthy],
      confirmLive: true,
      budgetUsd: 1.0,
      maxConcurrency: 2,
      runner: {
        async probeChat(entry, { jsonMode }) {
          if (entry.providerModelId === 'gemini-2.5-flash-native') {
            return { ok: false, error: 'HTTP 400: models/gemini-2.5-flash-native is not found for generateContent, only bidiGenerateContent is supported' };
          }
          if (entry.providerModelId === 'gemma-3-27b') {
            if (jsonMode) return { ok: false, error: 'HTTP 400: JSON mode is not enabled for this model' };
            return { ok: true, text: 'ok', latencyMs: 180 };
          }
          if (entry.providerModelId === 'broken-model') {
            if (jsonMode) return { ok: false, error: 'HTTP 400: response_format json_object is not supported' };
            return { ok: false, error: 'HTTP 400: invalid chat request' };
          }
          if (entry.providerModelId === 'custom-image-endpoint') {
            return { ok: false, error: 'HTTP 400: This model only supports image generation via /images/generations' };
          }
          if (entry.providerModelId === 'gpt-3.5-old') {
            return { ok: false, error: 'HTTP 404: model_not_found — model has been deprecated' };
          }
          return { ok: true, text: '{"ok":true}', latencyMs: 210 };
        },
        async probeToolCall() {
          return { ok: true, latencyMs: 220 };
        },
      },
    });

    expect(run.ok).toBe(true);
    if (!run.ok) return;

    const byModel = new Map(run.updatedEntries.map((e) => [e.providerModelId, e]));

    // 1. bidiGenerateContent -> realtime_audio
    const rtOut = byModel.get('gemini-2.5-flash-native')!;
    expect(rtOut.runtimeCompatibility).toEqual(['realtime_audio']);
    expect(rtOut.capabilityVerification?.chatOk).toBe(false);
    expect(rtOut.capabilityVerification?.reclassifiedFrom).toContain('openai_compatible');

    // 2. JSON mode unsupported -> plain chat succeeds, jsonModeOk: false recorded
    const jsonOut = byModel.get('gemma-3-27b')!;
    expect(jsonOut.availability).toBe('verified_callable');
    expect(jsonOut.capabilityVerification?.chatOk).toBe(true);
    expect(jsonOut.capabilityVerification?.jsonModeOk).toBe(false);
    expect(jsonOut.metadata.structuredOutput).toBe(false);

    // 3. JSON mode unsupported AND plain chat fails -> removes openai_compatible & tool_loop
    const brokenOut = byModel.get('broken-model')!;
    expect(brokenOut.runtimeCompatibility).toEqual([]);
    expect(brokenOut.capabilityVerification?.chatOk).toBe(false);

    // 4. Image-only -> reclassified to image_generation
    const imgOut = byModel.get('custom-image-endpoint')!;
    expect(imgOut.runtimeCompatibility).toEqual(['image_generation']);
    expect(imgOut.capabilityVerification?.chatOk).toBe(false);

    // 5. 404/deprecated -> availability: 'deprecated'
    const depOut = byModel.get('gpt-3.5-old')!;
    expect(depOut.availability).toBe('deprecated');

    // 6. Healthy -> verified_callable with chatOk, jsonModeOk, toolCallOk
    const okOut = byModel.get('gpt-4.1-mini')!;
    expect(okOut.availability).toBe('verified_callable');
    expect(okOut.capabilityVerification?.chatOk).toBe(true);
    expect(okOut.capabilityVerification?.jsonModeOk).toBe(true);
    expect(okOut.capabilityVerification?.toolCallOk).toBe(true);
  });

  it('enforces budget cap and skips remaining cloud models once budget is reached', async () => {
    const entries = [
      mkEntry({ provider: 'openai', providerModelId: 'm1' }),
      mkEntry({ provider: 'openai', providerModelId: 'm2' }),
      mkEntry({ provider: 'openai', providerModelId: 'm3' }),
    ];
    const run = await runCapabilityVerificationSuite({
      entries,
      confirmLive: true,
      budgetUsd: 0.005,
      maxConcurrency: 1,
      runner: {
        async probeChat() {
          return { ok: true, text: '{"ok":true}', costUsd: 0.005 };
        },
      },
    });
    expect(run.ok).toBe(true);
    if (!run.ok) return;
    expect(run.budgetExhausted).toBe(true);
    expect(run.results.filter((r) => r.outcome === 'skipped_budget').length).toBe(2);
  });

  it('skips response_format automatically in OpenAiCompatibleProvider when skipResponseFormat is true', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const provider = new OpenAiCompatibleProvider({
      baseUrl: 'https://api.example.com/v1',
      model: 'gemma-3-27b',
      skipResponseFormat: true,
      fetchImpl: (async (_url: string | URL | Request, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);
        return new Response(JSON.stringify({
          choices: [{ message: { content: '{"ok":true}' } }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }) as typeof fetch,
    });
    const res = await provider.complete({
      messages: [{ role: 'user', content: 'hi' }],
      responseFormat: 'json',
    });
    expect(res.ok).toBe(true);
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).not.toHaveProperty('response_format');
  });

  it('auto-reclassifies operational failures identically to probe failures', () => {
    const entry = mkEntry({ provider: 'gemini', providerModelId: 'gemini-live-2.5' });
    const res = classifyAndReclassifyModelFailure(
      entry,
      'Provider HTTP 400: bidiGenerateContent is required for this model',
      { mode: 'operational' },
    );
    expect(res.action).toBe('reclassified_realtime_audio');
    expect(res.entry.runtimeCompatibility).toEqual(['realtime_audio']);
    expect(res.entry.capabilityVerification?.mode).toBe('operational');
  });

  it('reclassifies JSON-mode-incompatible models as jsonModeOk=false when probing through OpenAiCompatibleProvider with disableResponseFormatFallback', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const mockFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      bodies.push(body);
      if (body.response_format) {
        return new Response('{"error":{"message":"JSON mode is not enabled for this model"}}', {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({
        choices: [{ message: { content: 'ok' } }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch;

    const entry = mkEntry({ provider: 'gemini', providerModelId: 'gemma-3-27b-it' });
    const run = await runCapabilityVerificationSuite({
      entries: [entry],
      confirmLive: true,
      budgetUsd: 0.10,
      runner: {
        async probeChat(target, { jsonMode }) {
          const provider = new OpenAiCompatibleProvider({
            baseUrl: target.endpoint,
            model: target.providerModelId,
            skipResponseFormat: !jsonMode,
            disableResponseFormatFallback: jsonMode,
            fetchImpl: mockFetch,
          });
          const reply = await provider.complete({
            messages: [{ role: 'user', content: jsonMode ? 'Reply {"ok":true}' : 'Reply ok' }],
            responseFormat: jsonMode ? 'json' : 'text',
            maxTokens: 32,
          });
          return reply.ok
            ? { ok: true, text: reply.text, latencyMs: reply.latencyMs }
            : { ok: false, error: reply.message };
        },
      },
    });

    expect(run.ok).toBe(true);
    if (!run.ok) return;
    const updated = run.updatedEntries[0]!;
    expect(bodies).toHaveLength(2);
    expect(bodies[0]).toHaveProperty('response_format');
    expect(bodies[1]).not.toHaveProperty('response_format');
    expect(updated.availability).toBe('verified_callable');
    expect(updated.capabilityVerification?.chatOk).toBe(true);
    expect(updated.capabilityVerification?.jsonModeOk).toBe(false);
    expect(updated.metadata.structuredOutput).toBe(false);
  });

  it('surfaces responseFormatFallbackUsed on OpenAiCompatibleProvider.complete() so operational runs record jsonModeOk=false', async () => {
    const provider = new OpenAiCompatibleProvider({
      baseUrl: 'https://api.example.com/v1',
      model: 'gemma-3-27b-it',
      fetchImpl: (async (_url: string | URL | Request, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        if (body.response_format) {
          return new Response('JSON mode is not enabled for this model', { status: 400 });
        }
        return new Response(JSON.stringify({
          choices: [{ message: { content: '{"answer":"done"}' } }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }) as typeof fetch,
    });

    const res = await provider.complete({
      messages: [{ role: 'user', content: 'hi' }],
      responseFormat: 'json',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.responseFormatFallbackUsed).toBe(true);
    expect(res.responseFormatError).toContain('JSON mode is not enabled');
  });

  it('skips probeToolCall immediately when probeChat exhausts budgetUsd', async () => {
    const toolProbeSpy = vi.fn(async () => ({ ok: true, costUsd: 0.01 }));
    const entry = mkEntry({ provider: 'openai', providerModelId: 'gpt-4.1-mini' });
    const run = await runCapabilityVerificationSuite({
      entries: [entry],
      confirmLive: true,
      budgetUsd: 0.005,
      runner: {
        probeChat: async () => ({ ok: true, text: '{"ok":true}', costUsd: 0.005 }),
        probeToolCall: toolProbeSpy,
      },
    });
    expect(run.ok).toBe(true);
    if (!run.ok) return;
    expect(toolProbeSpy).not.toHaveBeenCalled();
    expect(run.budgetExhausted).toBe(true);
  });
});

describe('JEV-Assisted Model Routing (jevRouter)', () => {
  const m1 = setPublishedRating(
    mkEntry({
      provider: 'openai',
      providerModelId: 'gpt-4.1-mini',
      availability: 'verified_callable',
      latencyMsP50: 450,
      capabilityVerification: { verifiedAt: '2026-12-10T00:00:00.000Z', mode: 'probe', chatOk: true, jsonModeOk: true, toolCallOk: true },
    }),
    { domain: 'tool_use', score: 85, samples: 5, source: 'published' },
  );
  const m2 = setPublishedRating(
    mkEntry({
      provider: 'anthropic',
      providerModelId: 'claude-sonnet-4-6',
      availability: 'verified_callable',
      latencyMsP50: 820,
      capabilityVerification: { verifiedAt: '2026-12-10T00:00:00.000Z', mode: 'probe', chatOk: true, jsonModeOk: true, toolCallOk: true },
    }),
    { domain: 'tool_use', score: 92, samples: 5, source: 'published' },
  );

  it('chooses a verified model from the shortlist via JEV and records rationale', async () => {
    const table = buildVerifiedRoutingTable([m1, m2], DEFAULT_ROUTING_POLICY);
    const shortlist = buildJevRoutingShortlist({
      routingTable: table,
      slot: 'chat_tool_loop',
      policy: DEFAULT_ROUTING_POLICY,
    });
    expect(shortlist.length).toBe(2);

    const pick = await selectModelWithJev({
      taskTitle: 'Synthesize weekly customer feedback',
      slot: 'chat_tool_loop',
      requiredCapabilities: ['tool_loop'],
      shortlist,
      policyPreference: 'balanced',
      jevDecide: async () => ({
        ok: true,
        answers: {
          selectedModel: {
            type: 'choice',
            choice: m1.id,
            probabilities: { [m1.id]: 0.78, [m2.id]: 0.22 },
            confidence: 0.78,
          },
        },
        model: 'typesafe/jev-1.14',
        stateHash: 'abc123',
        summary: 'Lower latency and cost for balanced tier.',
      }),
    });

    expect(pick.selectionSource).toBe('jev');
    expect(pick.selectedModelId).toBe(m1.id);
    expect(pick.rationale).toContain('JEV selected');
    expect(shortlist.every((row) => row.tokenCostKnown === true)).toBe(true);
    expect(shortlist.every((row) => row.strength)).toBe(true);
  });

  it('asks JEV to optimise cost against intelligence and rejects a frontier pick for routine work', async () => {
    const table = buildVerifiedRoutingTable([m1, m2], DEFAULT_ROUTING_POLICY);
    const shortlist = buildJevRoutingShortlist({
      routingTable: table,
      slot: 'chat_tool_loop',
      policy: DEFAULT_ROUTING_POLICY,
    });
    let seen: JevDecideRequest | undefined;
    const pick = await selectModelWithJev({
      taskTitle: 'Summarise standup notes',
      slot: 'chat_tool_loop',
      requiredCapabilities: ['tool_loop'],
      shortlist,
      policyPreference: 'balanced',
      complexity: 2,
      complexityLabel: 'Routine',
      requiredStrength: 'competent',
      jevDecide: async (request) => {
        seen = request;
        return {
          ok: true,
          answers: {
            selectedModel: {
              type: 'choice',
              choice: m2.id,
              probabilities: {},
              confidence: 0.9,
            },
          },
          model: 'typesafe/jev-1.14',
          stateHash: 'abc123',
          summary: 'Pick the frontier model.',
        };
      },
    });
    expect(String(seen?.questions.selectedModel?.instructions)).toContain('cost against intelligence');
    const state = seen?.state as { shortlist?: Array<{ inputPerMillion?: number; strength?: string }> };
    expect(state.shortlist?.[0]?.inputPerMillion).toBeTypeOf('number');
    expect(state.shortlist?.[0]?.strength).toBeTruthy();
    expect(pick.selectionSource).toBe('deterministic_table');
    expect(pick.fallbackReason).toBe('frontier_not_required');
    expect(pick.selectedModelId).toBe(m1.id);
  });

  it('rejects hallucinated / unlisted model IDs from JEV and falls back to deterministic table', async () => {
    const table = buildVerifiedRoutingTable([m1, m2], DEFAULT_ROUTING_POLICY);
    const shortlist = buildJevRoutingShortlist({
      routingTable: table,
      slot: 'chat_tool_loop',
      policy: DEFAULT_ROUTING_POLICY,
    });

    const pick = await selectModelWithJev({
      taskTitle: 'Plan Q1 roadmap',
      slot: 'chat_tool_loop',
      requiredCapabilities: ['tool_loop'],
      shortlist,
      policyPreference: 'balanced',
      jevDecide: async () => ({
        ok: true,
        answers: {
          selectedModel: {
            type: 'choice',
            choice: 'openai::c1::hallucinated-gpt-99::default',
            probabilities: {},
            confidence: 0.99,
          },
        },
        model: 'typesafe/jev-1.14',
        stateHash: 'abc123',
        summary: 'Hallucinated model.',
      }),
    });

    expect(pick.selectionSource).toBe('deterministic_table');
    expect(pick.selectedModelId).toBe(shortlist[0]!.modelId);
    expect(pick.fallbackReason).toContain('unlisted_model');
  });

  it('falls back cleanly when JEV is unavailable or times out', async () => {
    const table = buildVerifiedRoutingTable([m1, m2], DEFAULT_ROUTING_POLICY);
    const shortlist = buildJevRoutingShortlist({
      routingTable: table,
      slot: 'chat_tool_loop',
      policy: DEFAULT_ROUTING_POLICY,
    });

    const unconfigured = await selectModelWithJev({
      taskTitle: 'Draft release notes',
      slot: 'chat_tool_loop',
      requiredCapabilities: ['tool_loop'],
      shortlist,
      policyPreference: 'balanced',
      jevDecide: async () => ({ ok: false, code: 'not_configured', message: 'No JEV key' }),
    });
    expect(unconfigured.selectionSource).toBe('deterministic_table');
    expect(unconfigured.selectedModelId).toBe(shortlist[0]!.modelId);

    const timedOut = await selectModelWithJev({
      taskTitle: 'Draft release notes',
      slot: 'chat_tool_loop',
      requiredCapabilities: ['tool_loop'],
      shortlist,
      policyPreference: 'balanced',
      timeoutMs: 200,
      jevDecide: () => new Promise(() => {}),
    });
    expect(timedOut.selectionSource).toBe('deterministic_table');
    expect(timedOut.selectedModelId).toBe(shortlist[0]!.modelId);
    expect(timedOut.fallbackReason).toContain('timeout');
  });

  it('skips calling JEV when shortlist has fewer than 2 candidates', async () => {
    const table = buildVerifiedRoutingTable([m1], DEFAULT_ROUTING_POLICY);
    const shortlist = buildJevRoutingShortlist({
      routingTable: table,
      slot: 'chat_tool_loop',
      policy: DEFAULT_ROUTING_POLICY,
    });
    const spy = vi.fn();
    const pick = await selectModelWithJev({
      taskTitle: 'Quick check',
      slot: 'chat_tool_loop',
      requiredCapabilities: ['tool_loop'],
      shortlist,
      policyPreference: 'balanced',
      jevDecide: spy,
    });
    expect(spy).not.toHaveBeenCalled();
    expect(pick.selectionSource).toBe('deterministic_table');
    expect(pick.selectedModelId).toBe(m1.id);
  });
});

describe('Specialised Media, Audio, Music, ElevenLabs & NotebookLM Studio Routing', () => {
  it('populates published baselines for previously unrated chat/research/agentic/media models and reclassifies Lyria, Nano Banana & Genie', () => {
    const raw: ModelRegistryEntry[] = [
      mkEntry({ provider: 'openai', providerModelId: 'chat-latest' }),
      mkEntry({ provider: 'gemini', providerModelId: 'models/gemini-flash-latest' }),
      mkEntry({ provider: 'gemini', providerModelId: 'models/gemini-pro-latest' }),
      mkEntry({ provider: 'gemini', providerModelId: 'models/gemini-omni-1.2-flash' }),
      mkEntry({ provider: 'gemini', providerModelId: 'models/deep-research-max-preview-04-2026' }),
      mkEntry({ provider: 'gemini', providerModelId: 'models/antigravity-preview-latest' }),
      mkEntry({ provider: 'gemini', providerModelId: 'models/gemini-robotics-er-2-preview' }),
      mkEntry({ provider: 'gemini', providerModelId: 'models/gemini-2.5-computer-use-preview-10-2025' }),
      mkEntry({ provider: 'gemini', providerModelId: 'models/gemini-decision-1' }),
      mkEntry({ provider: 'gemini', providerModelId: 'models/lyria-3.5' }),
      mkEntry({ provider: 'gemini', providerModelId: 'models/gemini-nano-banana-3' }),
      mkEntry({ provider: 'gemini', providerModelId: 'models/genie-4' }),
    ];
    const { entries } = applyPublishedProfilesToEntries(raw, '2026-12-12T00:00:00.000Z');
    const byId = new Map(entries.map((e) => [e.providerModelId, e]));

    for (const entry of entries) {
      expect(
        Object.keys(entry.evidenceProfiles.published).length,
        `${entry.providerModelId} should have published baseline scores`,
      ).toBeGreaterThan(0);
    }

    expect(byId.get('models/lyria-3.5')!.runtimeCompatibility).toEqual(['music_generation']);
    expect(byId.get('models/gemini-nano-banana-3')!.runtimeCompatibility).toEqual(['image_generation']);
    expect(byId.get('models/genie-4')!.runtimeCompatibility).toEqual(['video_generation']);
  });

  it('discovers all ElevenLabs API capabilities and Google NotebookLM formats and routes them to dedicated Verified Routing Table slots without polluting chat_tool_loop', () => {
    const studio = discoverSpecialisedMediaStudioModels('2026-12-12T00:00:00.000Z');
    const elevenIds = studio.entries.filter((e) => e.provider === 'elevenlabs').map((e) => e.providerModelId);
    const notebookIds = studio.entries.filter((e) => e.provider === 'notebooklm').map((e) => e.providerModelId);

    expect(elevenIds).toEqual(expect.arrayContaining([
      'eleven_v3',
      'eleven_multilingual_v2',
      'eleven_flash_v2_5',
      'eleven_turbo_v2_5',
      'scribe_v2',
      'scribe_v1',
      'eleven_sound_effects_v2',
      'eleven_music_v1',
      'eleven_multilingual_sts_v2',
      'eleven_audio_isolation',
      'eleven_voice_design_v3',
      'eleven_dubbing',
      'eleven_conversational_ai',
    ]));

    expect(notebookIds).toEqual(expect.arrayContaining([
      'notebooklm-infographic',
      'notebooklm-slide-deck',
      'notebooklm-video-overview',
      'notebooklm-audio-overview',
      'notebooklm-mind-map',
      'notebooklm-study-suite',
      'notebooklm-briefing-report',
    ]));

    for (const entry of studio.entries) {
      expect(Object.keys(entry.evidenceProfiles.published).length).toBeGreaterThan(0);
      for (const domain of Object.keys(entry.evidenceProfiles.published)) {
        expect(CORE_CAPABILITY_DOMAINS).not.toContain(domain);
      }
    }

    const table = buildVerifiedRoutingTable(studio.entries, DEFAULT_ROUTING_POLICY, '2026-12-12T00:00:00.000Z');
    expect(table.slots.chat_tool_loop.primary).toBeUndefined();
    expect(table.slots.coding_agent.primary).toBeUndefined();
    expect(table.slots.music_generation.primary?.providerModelId).toBe('eleven_music_v1');
    expect(table.slots.sound_effects.primary?.providerModelId).toBe('eleven_sound_effects_v2');
    expect(table.slots.tts.primary?.providerModelId).toBe('eleven_v3');
    expect(table.slots.audio_transcription.primary?.providerModelId).toBe('scribe_v2');
    expect(table.slots.voice_studio.primary).toBeDefined();
    expect(table.slots.realtime_audio.primary?.providerModelId).toBe('eleven_conversational_ai');
    expect(table.slots.notebooklm_media.primary).toBeDefined();
    expect(table.slots.notebooklm_media.fallbacks.length).toBeGreaterThanOrEqual(5);

    // Task classification routes music, SFX, speech, transcription & NotebookLM media to their dedicated slots.
    expect(classifyRoutingTaskSlot({ assessment: classifyTaskComplexity({ title: 'Compose background music soundtrack for trailer' }) })).toBe('music_generation');
    expect(classifyRoutingTaskSlot({ assessment: classifyTaskComplexity({ title: 'Generate cinematic foley sound effects for UI click' }) })).toBe('sound_effects');
    expect(classifyRoutingTaskSlot({ assessment: classifyTaskComplexity({ title: 'Create voiceover narration via ElevenLabs TTS' }) })).toBe('tts');
    expect(classifyRoutingTaskSlot({ assessment: classifyTaskComplexity({ title: 'Transcribe interview audio with speaker diarization' }) })).toBe('audio_transcription');
    expect(classifyRoutingTaskSlot({ assessment: classifyTaskComplexity({ title: 'Dub the launch video into Spanish with voice cloning' }) })).toBe('voice_studio');
    expect(classifyRoutingTaskSlot({ assessment: classifyTaskComplexity({ title: 'Produce a NotebookLM video explainer and audio overview' }) })).toBe('notebooklm_media');
  });
});
