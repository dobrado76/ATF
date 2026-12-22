/**
 * Cross-system scenario: Employee Model Router + usage budgets.
 * Deterministic, zero paid AI inference, zero external publishing.
 *
 * Joins: employee modelSelection → resolveForDispatch → checkModelUsageBudget → usage ledger.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  appendModelUsageEvent,
  buildModelEntryId,
  buildUsageOverviewCards,
  checkModelUsageBudget,
  classifyTaskComplexity,
  discoverCopilotCliModels,
  effectiveModelSelection,
  readModelUsageBudgetsStore,
  resolveForDispatch,
  resolveHierarchicalPolicy,
  setPublishedRating,
  upsertModelUsageBudget,
  type ModelRegistryEntry,
} from '@mmg/domain/workforce';

const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function mkEntry(partial: Partial<ModelRegistryEntry> & Pick<ModelRegistryEntry, 'provider' | 'providerModelId'>): ModelRegistryEntry {
  const id = partial.id ?? buildModelEntryId({
    provider: partial.provider,
    connectionId: partial.connectionId ?? 'c1',
    providerModelId: partial.providerModelId,
  });
  return {
    id,
    modelFamily: partial.providerModelId,
    connectionId: 'c1',
    displayName: partial.providerModelId,
    endpoint: 'https://api.example.com/v1',
    availability: 'discovered',
    isLocal: false,
    runtimeCompatibility: ['openai_compatible', 'tool_loop', 'coding_agent'],
    metadata: {
      contextWindow: 128_000,
      maxOutputTokens: 16_384,
      modalities: { textIn: true, textOut: true },
      toolCalling: true,
      structuredOutput: true,
      sources: { discovery: { source: 'test', retrievedAt: '2026-12-09T00:00:00.000Z' } },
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
    lastDiscoveredAt: '2026-12-09T00:00:00.000Z',
    ...partial,
  };
}

describe('scenario: employee Model Router + usage budgets (no paid inference)', () => {
  it('fixed vs router resolve, hard budget blocks, usage cards reflect library limits', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-emp-router-'));
    temps.push(root);

    let cheap = mkEntry({ provider: 'openai', providerModelId: 'gpt-router-mini' });
    cheap = setPublishedRating(cheap, { domain: 'software_development', score: 72, samples: 10, source: 'test' });
    cheap = setPublishedRating(cheap, { domain: 'general_reasoning', score: 70, samples: 10, source: 'test' });
    let image = mkEntry({
      provider: 'openai',
      providerModelId: 'gpt-image-1',
      metadata: {
        modalities: { textIn: true, textOut: false, imageOut: true },
        sources: { discovery: { source: 'test', retrievedAt: '2026-12-09T00:00:00.000Z' } },
      },
      runtimeCompatibility: ['openai_compatible'],
    });
    image = setPublishedRating(image, { domain: 'creative_writing', score: 74, samples: 10, source: 'test' });

    expect(effectiveModelSelection({ modelSelection: 'router' })).toBe('router');
    expect(effectiveModelSelection({ modelSelection: 'fixed' })).toBe('fixed');
    expect(effectiveModelSelection({})).toBe('fixed');

    const assessment = classifyTaskComplexity({ title: 'Summarise standup notes for the team', workKind: 'writing' });
    const { policy, resolvedFrom } = resolveHierarchicalPolicy({ organization: { preference: 'economy' } });
    cheap = setPublishedRating(cheap, { domain: 'technical_writing', score: 72, samples: 10, source: 'test' });

    const fixed = resolveForDispatch({
      mode: 'fixed',
      preferredModelId: 'gpt-6.3-astra',
      decisionId: 'scen-fixed',
      assessment,
      candidates: [cheap],
      policy,
      resolvedFrom,
    });
    expect(fixed.ok).toBe(true);
    expect(fixed.providerModelId).toBe('gpt-6.3-astra');

    const routed = resolveForDispatch({
      mode: 'router',
      decisionId: 'scen-router',
      employeeId: 'emp-softeng',
      assessment,
      candidates: [cheap],
      policy,
      resolvedFrom,
    });
    expect(routed.ok).toBe(true);
    expect(routed.blocked).toBe(false);
    expect(routed.providerModelId).toBe('gpt-router-mini');

    const glyph = resolveForDispatch({
      mode: 'router',
      dispatchRuntime: 'image_generation',
      requireImageCapable: true,
      decisionId: 'scen-glyph',
      employeeId: 'emp-glyph',
      assessment: classifyTaskComplexity({ title: 'Generate reveal campaign hero art', workKind: 'creative' }),
      candidates: [cheap, image],
      policy,
      resolvedFrom,
    });
    expect(glyph.ok).toBe(true);
    expect(glyph.providerModelId).toBe('gpt-image-1');

    const softengAssessment = classifyTaskComplexity({
      title: 'Implement Softeng Assignments drag-handle reorder',
      workKind: 'software',
      requiredCapabilities: ['code'],
    });
    const openaiOnly = mkEntry({
      provider: 'openai',
      providerModelId: 'gpt-4o',
      runtimeCompatibility: ['openai_compatible', 'tool_loop'],
    });
    const copilotCatalog = discoverCopilotCliModels({
      models: [{ id: 'gpt-6.3-astra' }, { id: 'auto' }],
      now: '2026-12-09T00:00:00.000Z',
    });
    const softengFail = resolveForDispatch({
      mode: 'router',
      dispatchRuntime: 'copilot',
      decisionId: 'scen-softeng-fail',
      employeeId: 'emp-softeng',
      assessment: softengAssessment,
      candidates: [openaiOnly],
      policy,
      resolvedFrom,
    });
    expect(softengFail.ok).toBe(false);
    expect(softengFail.blocked).toBe(true);

    const softengOk = resolveForDispatch({
      mode: 'router',
      dispatchRuntime: 'copilot',
      preferredProviderId: 'copilot',
      decisionId: 'scen-softeng-ok',
      employeeId: 'emp-softeng',
      assessment: softengAssessment,
      candidates: [openaiOnly, ...copilotCatalog.entries],
      policy,
      resolvedFrom,
    });
    expect(softengOk.ok).toBe(true);
    expect(softengOk.providerId).toBe('copilot');
    expect(softengOk.providerModelId).toBe('gpt-6.3-astra');

    upsertModelUsageBudget(root, {
      id: 'bud-hard-week',
      title: 'Weekly hard USD',
      scope: { organization: true, modelId: 'gpt-router-mini' },
      period: 'week',
      limitUsd: 0.01,
      hardLimit: true,
      softWarnRatio: 0.8,
    });

    appendModelUsageEvent(root, {
      providerId: 'openai',
      modelId: 'gpt-router-mini',
      employeeId: 'emp-softeng',
      promptTokens: 10_000,
      completionTokens: 2_000,
      estimatedCostUsd: 0.008,
      confidence: 'measured',
      workKind: 'software',
    });

    const store = readModelUsageBudgetsStore(root);
    const blocked = checkModelUsageBudget({
      store,
      employeeId: 'emp-softeng',
      providerId: 'openai',
      modelId: 'gpt-router-mini',
      expectedCostUsd: 0.005,
    });
    expect(blocked.ok).toBe(false);

    const unknownHard = checkModelUsageBudget({
      store,
      modelId: 'gpt-router-mini',
      providerId: 'openai',
      expectedCostUsd: null,
    });
    expect(unknownHard.ok).toBe(false);

    const cards = buildUsageOverviewCards({ store });
    expect(cards.some((c) => c.key === 'bud-hard-week' && c.costUsd >= 0.008)).toBe(true);
    expect(fs.existsSync(path.join(root, 'workforce', 'model-usage', 'events.jsonl'))).toBe(true);
  });
});
