/**
 * Copilot-default and explicitly pinned provider dispatch tests:
 * - Unset Workforce provider defaults to GitHub Copilot.
 * - Explicit OpenAI-compatible / LM Studio pins retain their per-provider routing.
 * - Multi-provider credential resolution selects the exact aiConnections entry matching the routed model
 *   (Gemini key for Gemini model, OpenAI key for OpenAI model, no key required for LM Studio, Grok/OpenRouter, legacy fallback).
 * - No other provider is chosen as a silent fallback.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initLibrary } from '@mmg/domain';
import { writeModelRegistryStore, emptyModelRegistryStore, type ModelRegistryEntry } from '@mmg/domain/workforce';
import type { AppSettings } from '../../shared/contracts.js';

let mockSettings: Partial<AppSettings> = {};
const fetchCalls: Array<{ url: string; authHeader: string | null; model?: string }> = [];
const copilotCalls = vi.hoisted(() => [] as Array<{ prompt: string; model?: string }>);
const copilotResponses = vi.hoisted(() => [] as string[]);

vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir(), getAppPath: () => process.cwd() },
  BrowserWindow: { getAllWindows: () => [] },
  nativeImage: {
    createFromPath: () => ({ isEmpty: () => true, toDataURL: () => '' }),
    createFromBuffer: () => ({ isEmpty: () => true, getSize: () => ({ width: 0, height: 0 }) }),
  },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: (value: string) => Buffer.from(value) },
  shell: { openPath: async () => '' },
}));

vi.mock('../settingsStore.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../settingsStore.js')>();
  return {
    ...actual,
    loadSettings: () => ({
      ...actual.loadSettings(),
      ...mockSettings,
    }),
  };
});

vi.mock('./copilotAgent.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./copilotAgent.js')>()),
  locateCopilot: () => ({ node: 'node', script: 'copilot-loader.js' }),
  runCopilot: async (input: { prompt: string; model?: string }) => {
    copilotCalls.push(input);
    return {
      ok: true,
      text: copilotResponses.shift()
        ?? JSON.stringify({ answer: 'Completed through GitHub Copilot.', citations: [] }),
      sessionId: 'copilot-session',
    };
  },
}));

const { libraryService } = await import('../libraryService.js');
const { modelIntelligenceService } = await import('./modelIntelligenceService.js');
const {
  workforceService,
  resolveDispatchConnectionCredentials,
  __testEngineerQueue,
  __testLiveQaRuns,
} = await import('./workforceService.js');

const roots: string[] = [];
process.env.MMG_WORKFORCE_STATE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-router-wf-state-'));

function openLibrary(opts: { withoutTestDesk?: boolean } = {}): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-router-wf-'));
  roots.push(root);
  initLibrary({ root, name: 'Provider-agnostic Model Router test' });
  if (opts.withoutTestDesk) {
    // New libraries seed a Test Lead, and libraries with one put every other seat on Model Router.
    // An organization without a Test Lead keeps the employee's own fixed / router choice.
    const orgFile = path.join(root, 'workforce', 'organization.json');
    const org = JSON.parse(fs.readFileSync(orgFile, 'utf8')) as Record<string, unknown>;
    fs.writeFileSync(orgFile, JSON.stringify({ ...org, units: [], positions: [], employees: [] }), 'utf8');
  }
  const opened = libraryService.open(root);
  if (!opened.ok) throw new Error(opened.error);
  return root;
}

function stubCapturingLlmFetch(): void {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const headers = new Headers(init?.headers);
    let model: string | undefined;
    try {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as { model?: string };
      model = parsed.model;
    } catch {
      model = undefined;
    }
    fetchCalls.push({ url, authHeader: headers.get('authorization'), model });
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ answer: 'Completed via routed provider.', citations: [] }) } }],
      usage: { prompt_tokens: 12, completion_tokens: 8 },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
}

function mkCatalogEntry(partial: {
  id: string;
  provider: ModelRegistryEntry['provider'];
  connectionId: string;
  providerModelId: string;
  endpoint: string;
  inputCostPer1MTokensUsd: number;
  outputCostPer1MTokensUsd: number;
  score?: number;
  isLocal?: boolean;
}): ModelRegistryEntry {
  const now = new Date().toISOString();
  const score = partial.score ?? 85;
  return {
    id: partial.id,
    modelFamily: partial.providerModelId,
    provider: partial.provider,
    connectionId: partial.connectionId,
    providerModelId: partial.providerModelId,
    displayName: partial.providerModelId,
    availability: 'verified_callable',
    isLocal: partial.isLocal === true,
    endpoint: partial.endpoint,
    runtimeCompatibility: ['openai_compatible', 'tool_loop'],
    metadata: {
      contextWindow: 128_000,
      maxOutputTokens: 8192,
      modalities: { textIn: true, textOut: true },
      toolCalling: true,
      structuredOutput: true,
      sources: {},
    },
    pricing: {
      currency: 'USD',
      billingUnit: partial.isLocal ? 'local_compute' : 'per_1m_tokens',
      inputPerMillion: partial.inputCostPer1MTokensUsd,
      outputPerMillion: partial.outputCostPer1MTokensUsd,
      confidence: 'verified',
      priceSource: 'test',
    },
    evidenceProfiles: {
      published: {
        reasoning: { domain: 'reasoning', score, evidenceClass: 'published', samples: 1, uncertainty: 5, source: 'test' },
        writing: { domain: 'writing', score, evidenceClass: 'published', samples: 1, uncertainty: 5, source: 'test' },
        analysis: { domain: 'analysis', score, evidenceClass: 'published', samples: 1, uncertainty: 5, source: 'test' },
        instruction_following: { domain: 'instruction_following', score, evidenceClass: 'published', samples: 1, uncertainty: 5, source: 'test' },
        tool_calling: { domain: 'tool_calling', score, evidenceClass: 'published', samples: 1, uncertainty: 5, source: 'test' },
      },
      mcc_benchmark: {},
      observed_operational: {},
    },
    lastDiscoveredAt: now,
  };
}

function staffWriter(opts: {
  modelSelection?: 'fixed' | 'router';
  preferredProviderId?: string | null;
  preferredModelId?: string | null;
}): string {
  const desk = workforceService.command({ action: 'createUnit', title: 'Marketing' });
  if (!desk.ok) throw new Error(desk.message);
  // New libraries are seeded with a default Test Desk organization, so look up by title, not index.
  const unitId = (desk.desk as { snapshot: { units: Array<{ id: string; title: string }> } }).snapshot.units
    .find((unit) => unit.title === 'Marketing')?.id ?? '';
  const seated = workforceService.command({
    action: 'applyTemplate',
    templateKey: 'content_writer',
    unitId,
    staff: true,
  });
  if (!seated.ok) throw new Error(seated.message);
  const employeeId = (seated.desk as { snapshot: { employees: Array<{ id: string; unitId: string }> } }).snapshot.employees
    .find((employee) => employee.unitId === unitId)?.id ?? '';
  const updated = workforceService.command({
    action: 'updateEmployee',
    employeeId,
    preferredProviderId: opts.preferredProviderId ?? null,
    preferredModelId: opts.preferredModelId ?? null,
    modelSelection: opts.modelSelection ?? 'fixed',
  });
  if (!updated.ok) throw new Error(updated.message);
  return employeeId;
}

function createAssignment(employeeId: string, title: string): string {
  const res = workforceService.command({
    action: 'createAssignment',
    employeeId,
    title,
    acceptanceCriteria: `Deliver ${title}`,
    workKind: 'writing',
  });
  if (!res.ok) throw new Error(res.message);
  const tasks = (res.desk as { snapshot: { tasks: Array<{ id: string; title: string }> } }).snapshot.tasks;
  const created = [...tasks].reverse().find((t) => t.title === title);
  if (!created) throw new Error(`Task not created: ${title}`);
  return created.id;
}

afterEach(() => {
  vi.restoreAllMocks();
  mockSettings = {};
  fetchCalls.length = 0;
  copilotCalls.length = 0;
  copilotResponses.length = 0;
  __testEngineerQueue.clear();
  __testLiveQaRuns.clear();
  libraryService.close();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('resolveDispatchConnectionCredentials — multi-provider aiConnections lookup', () => {
  const multiSettings: Pick<AppSettings, 'aiConnections' | 'aiActiveConnectionId' | 'aiBaseUrl' | 'aiApiKey' | 'aiModel'> = {
    aiActiveConnectionId: 'conn-openai',
    aiBaseUrl: 'https://api.openai.com/v1',
    aiApiKey: 'sk-openai-key',
    aiModel: 'gpt-4o-mini',
    aiConnections: [
      {
        id: 'conn-openai',
        name: 'OpenAI',
        provider: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        model: 'gpt-4o-mini',
        apiKey: 'sk-openai-key',
      },
      {
        id: 'conn-gemini',
        name: 'Google Gemini',
        provider: 'gemini',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
        model: 'gemini-2.5-flash',
        apiKey: 'AIza-gemini-key',
      },
      {
        id: 'conn-lm',
        name: 'LM Studio',
        provider: 'lm_studio',
        baseUrl: 'http://127.0.0.1:1234/v1',
        model: 'qwen-local',
        apiKey: '',
      },
      {
        id: 'conn-grok',
        name: 'xAI Grok',
        provider: 'custom',
        baseUrl: 'https://api.x.ai/v1',
        model: 'grok-3',
        apiKey: 'xai-grok-key',
      },
      {
        id: 'conn-or',
        name: 'OpenRouter',
        provider: 'openrouter',
        baseUrl: 'https://openrouter.ai/api/v1',
        model: 'openai/gpt-4o-mini',
        apiKey: 'sk-or-key',
      },
    ],
  };

  it('picks Gemini key & baseUrl for a Gemini model even when OpenAI is the active connection', () => {
    const resolved = resolveDispatchConnectionCredentials({
      settings: multiSettings,
      providerId: 'gemini',
      connectionId: 'conn-gemini',
      modelId: 'gemini-2.5-flash',
    });
    expect(resolved).toEqual({
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
      apiKey: 'AIza-gemini-key',
      model: 'gemini-2.5-flash',
      connectionId: 'conn-gemini',
    });
  });

  it('picks OpenAI key & baseUrl for an OpenAI model by provider lookup', () => {
    const resolved = resolveDispatchConnectionCredentials({
      settings: multiSettings,
      providerId: 'openai',
      modelId: 'gpt-4o',
    });
    expect(resolved).toEqual({
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'sk-openai-key',
      model: 'gpt-4o',
      connectionId: 'conn-openai',
    });
  });

  it('picks LM Studio loopback endpoint with no API key required', () => {
    const resolved = resolveDispatchConnectionCredentials({
      settings: multiSettings,
      providerId: 'lm_studio',
      connectionId: 'conn-lm',
      modelId: 'qwen-local',
    });
    expect(resolved).toEqual({
      baseUrl: 'http://127.0.0.1:1234/v1',
      apiKey: undefined,
      model: 'qwen-local',
      connectionId: 'conn-lm',
    });
  });

  it('picks Grok (custom x.ai) and OpenRouter connections by provider', () => {
    expect(resolveDispatchConnectionCredentials({
      settings: multiSettings,
      providerId: 'grok',
      modelId: 'grok-3',
    })).toMatchObject({
      baseUrl: 'https://api.x.ai/v1',
      apiKey: 'xai-grok-key',
      connectionId: 'conn-grok',
    });

    expect(resolveDispatchConnectionCredentials({
      settings: multiSettings,
      providerId: 'openrouter',
      modelId: 'openai/gpt-4o-mini',
    })).toMatchObject({
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKey: 'sk-or-key',
      connectionId: 'conn-or',
    });
  });

  it('falls back to legacy aiApiKey / aiBaseUrl when aiConnections is empty', () => {
    const resolved = resolveDispatchConnectionCredentials({
      settings: {
        aiConnections: [],
        aiActiveConnectionId: null,
        aiBaseUrl: 'https://api.openai.com/v1',
        aiApiKey: 'sk-legacy-only',
        aiModel: 'gpt-4o-mini',
      },
      providerId: 'openai',
      modelId: 'gpt-4o-mini',
    });
    expect(resolved).toEqual({
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'sk-legacy-only',
      model: 'gpt-4o-mini',
    });
  });

  it('does not leak OpenAI active flat key when Gemini has no configured connection', () => {
    const onlyOpenAi = {
      ...multiSettings,
      aiConnections: [multiSettings.aiConnections[0]!],
    };
    const resolved = resolveDispatchConnectionCredentials({
      settings: onlyOpenAi,
      providerId: 'gemini',
      endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai',
      modelId: 'gemini-2.5-flash',
    });
    expect(resolved.apiKey).toBeUndefined();
    expect(resolved.baseUrl).toBe('https://generativelanguage.googleapis.com/v1beta/openai');
  });
});

describe('workforceService.executeDispatch — Copilot default and explicit provider pins', () => {
  it('blocks an explicit LM Studio Software Engineer pin without substituting Copilot', async () => {
    openLibrary();
    const current = workforceService.snapshot();
    if (!current.ok) throw new Error(current.message);
    const engineerId = current.desk.snapshot.employees.find((employee) => employee.title === 'Software Engineer')?.id;
    if (!engineerId) throw new Error('Software Engineer not seeded.');
    const updated = workforceService.command({
      action: 'updateEmployee',
      employeeId: engineerId,
      preferredProviderId: 'lm_studio',
      modelSelection: 'fixed',
      preferredModelId: 'local-coder',
    });
    if (!updated.ok) throw new Error(updated.message);
    const created = workforceService.command({
      action: 'createAssignment',
      employeeId: engineerId,
      title: 'Implement local-model provider test',
      workKind: 'software',
      acceptanceCriteria: 'Run inside an isolated software worktree.',
    });
    if (!created.ok) throw new Error(created.message);
    const task = [...created.desk.snapshot.tasks].reverse()
      .find((item) => item.title === 'Implement local-model provider test');
    if (!task) throw new Error('Software assignment not created.');

    const run = await workforceService.dispatch({ taskId: task.id });
    expect(run.ok).toBe(true);
    expect(run.message).toMatch(/explicitly pinned.*isolated software.*not supported/i);
    expect(copilotCalls).toHaveLength(0);
    expect(fetchCalls).toHaveLength(0);
  });

  it('authenticates against the routed provider key when Gemini is explicitly pinned', async () => {
    const root = openLibrary();
    stubCapturingLlmFetch();
    mockSettings = {
      aiEnabled: true,
      aiProvider: 'openai_compatible',
      aiActiveConnectionId: 'conn-openai',
      aiBaseUrl: 'https://api.openai.com/v1',
      aiApiKey: 'sk-openai-key',
      aiModel: 'gpt-4o-mini',
      aiConnections: [
        {
          id: 'conn-openai',
          name: 'OpenAI',
          provider: 'openai',
          baseUrl: 'https://api.openai.com/v1',
          model: 'gpt-4o-mini',
          apiKey: 'sk-openai-key',
        },
        {
          id: 'conn-gemini',
          name: 'Google Gemini',
          provider: 'gemini',
          baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
          model: 'gemini-2.5-flash',
          apiKey: 'AIza-gemini-routed-key',
        },
      ],
    };

    // Seed catalog where Gemini is cheaper + higher scored so Model Router picks Gemini over OpenAI
    const baseStore = emptyModelRegistryStore();
    writeModelRegistryStore(root, {
      ...baseStore,
      entries: [
        mkCatalogEntry({
          id: 'openai::conn-openai::gpt-4o-mini',
          provider: 'openai',
          connectionId: 'conn-openai',
          providerModelId: 'gpt-4o-mini',
          endpoint: 'https://api.openai.com/v1',
          inputCostPer1MTokensUsd: 2.0,
          outputCostPer1MTokensUsd: 6.0,
          score: 80,
        }),
        mkCatalogEntry({
          id: 'gemini::conn-gemini::gemini-2.5-flash',
          provider: 'gemini',
          connectionId: 'conn-gemini',
          providerModelId: 'gemini-2.5-flash',
          endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai',
          inputCostPer1MTokensUsd: 0.15,
          outputCostPer1MTokensUsd: 0.6,
          score: 90,
        }),
      ],
    });

    const writerId = staffWriter({ modelSelection: 'router', preferredProviderId: 'gemini' });
    const taskId = createAssignment(writerId, 'Draft Q3 launch blog post');

    const run = await workforceService.executeDispatch({ taskId });
    expect(run.ok, run.ok ? '' : run.message).toBe(true);
    if (run.ok) {
      expect(run.liveProvider).toBe(true);
      expect(run.loopOk).toBe(true);
    }
    expect(fetchCalls.length).toBeGreaterThan(0);
    expect(fetchCalls[0]!.url).toContain('generativelanguage.googleapis.com/v1beta/openai/chat/completions');
    expect(fetchCalls[0]!.authHeader).toBe('Bearer AIza-gemini-routed-key');
    expect(fetchCalls[0]!.model).toBe('gemini-2.5-flash');
  });

  it('supports an explicitly pinned LM Studio provider with Model Router constraints', async () => {
    const root = openLibrary({ withoutTestDesk: true });
    stubCapturingLlmFetch();
    mockSettings = {
      aiEnabled: true,
      aiProvider: 'openai_compatible',
      aiActiveConnectionId: 'conn-openai',
      aiBaseUrl: 'https://api.openai.com/v1',
      aiApiKey: 'sk-openai-key',
      aiModel: 'gpt-4o-mini',
      aiConnections: [
        {
          id: 'conn-lm',
          name: 'LM Studio',
          provider: 'lm_studio',
          baseUrl: 'http://127.0.0.1:1234/v1',
          model: 'qwen-local',
          apiKey: '',
        },
      ],
    };

    const baseStore = emptyModelRegistryStore();
    writeModelRegistryStore(root, {
      ...baseStore,
      entries: [
        mkCatalogEntry({
          id: 'lm_studio::conn-lm::qwen-local',
          provider: 'lm_studio',
          connectionId: 'conn-lm',
          providerModelId: 'qwen-local',
          endpoint: 'http://127.0.0.1:1234/v1',
          inputCostPer1MTokensUsd: 0,
          outputCostPer1MTokensUsd: 0,
          score: 88,
          isLocal: true,
        }),
      ],
    });

    const writerId = staffWriter({ modelSelection: 'fixed', preferredProviderId: 'lm_studio' });
    // Override via employee constraints in Model Intelligence
    modelIntelligenceService.setEmployeeConstraints(writerId, { modelSelection: 'router' });
    const taskId = createAssignment(writerId, 'Summarize weekly notes');

    const run = await workforceService.executeDispatch({ taskId });
    expect(run.ok, run.ok ? '' : run.message).toBe(true);
    if (run.ok) {
      expect(run.liveProvider).toBe(true);
      expect(run.loopOk).toBe(true);
    }
    expect(fetchCalls.length).toBeGreaterThan(0);
    expect(fetchCalls[0]!.url).toContain('127.0.0.1:1234/v1/chat/completions');
    expect(fetchCalls[0]!.authHeader).toBeNull();
    expect(fetchCalls[0]!.model).toBe('qwen-local');
  });

  it('defaults an unset fixed provider to Copilot instead of an API or mock fallback', async () => {
    openLibrary({ withoutTestDesk: true });
    mockSettings = {
      aiEnabled: true,
      aiProvider: 'openai_compatible',
      aiBaseUrl: 'https://api.openai.com/v1',
      aiApiKey: 'sk-openai-key',
      aiModel: 'gpt-4o-mini',
      aiConnections: [],
    };

    const writerId = staffWriter({ modelSelection: 'fixed', preferredProviderId: null });
    const taskId = createAssignment(writerId, 'Write release notes');
    copilotResponses.push(
      JSON.stringify({ tool: 'searchWiki', query: 'release notes' }),
      JSON.stringify({ answer: 'Completed through GitHub Copilot.', citations: [] }),
    );

    const run = await workforceService.executeDispatch({ taskId });
    expect(run.ok).toBe(true);
    if (run.ok) {
      expect(run.liveProvider).toBe(true);
      expect(run.loopOk).toBe(true);
      expect(run.reply).toContain('GitHub Copilot');
      expect(run.toolsUsed).toContain('searchWiki');
    }
    expect(copilotCalls).toHaveLength(2);
    expect(fetchCalls).toHaveLength(0);
  });

  it('passes the fixed Copilot model through the registered tool loop', async () => {
    openLibrary({ withoutTestDesk: true });
    const writerId = staffWriter({
      modelSelection: 'fixed',
      preferredProviderId: null,
      preferredModelId: 'gpt-5.3-codex',
    });
    const taskId = createAssignment(writerId, 'Write fixed-model notes');

    const run = await workforceService.executeDispatch({ taskId });
    expect(run.ok, run.ok ? '' : run.message).toBe(true);
    expect(copilotCalls.length).toBeGreaterThan(0);
    expect(copilotCalls.every((call) => call.model === 'gpt-5.3-codex')).toBe(true);
    if (run.ok) {
      expect(run.desk.snapshot.executions.at(-1)?.modelId).toBe('gpt-5.3-codex');
    }
  });

  it('passes the router-selected Copilot model instead of the employee hint', async () => {
    openLibrary({ withoutTestDesk: true });
    const writerId = staffWriter({
      modelSelection: 'router',
      preferredProviderId: 'copilot',
      preferredModelId: 'unresolved-router-hint',
    });
    const taskId = createAssignment(writerId, 'Write router-model notes');

    const run = await workforceService.executeDispatch({ taskId });
    expect(run.ok, run.ok ? '' : run.message).toBe(true);
    expect(copilotCalls.length).toBeGreaterThan(0);
    if (!run.ok) return;
    const dispatchedModel = run.desk.snapshot.executions.at(-1)?.modelId;
    expect(dispatchedModel).toBeTruthy();
    expect(dispatchedModel).not.toBe('unresolved-router-hint');
    expect(copilotCalls.every((call) => call.model === dispatchedModel)).toBe(true);
  });

  it('repairs stale model-intelligence.json trap entries on load and never dispatches chat tool-loops to native-audio/tts/image/gemma', async () => {
    const root = openLibrary();
    stubCapturingLlmFetch();

    mockSettings = {
      aiEnabled: true,
      aiProvider: 'openai_compatible',
      aiBaseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
      aiApiKey: 'AIza-gem-key',
      aiModel: 'gemini-2.5-flash',
      aiConnections: [
        {
          id: 'conn-gemini',
          name: 'Google Gemini',
          provider: 'gemini',
          baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
          apiKey: 'AIza-gem-key',
          model: 'gemini-2.5-flash',
        },
      ],
    };

    // Simulate a legacy stale model-intelligence.json with trap models wrongly marked openai_compatible/tool_loop
    // and given inherited published scores.
    writeModelRegistryStore(root, {
      ...emptyModelRegistryStore(),
      entries: [
        mkCatalogEntry({
          id: 'gemini::conn-gemini::gemini-2.5-flash-native-audio-latest::default',
          provider: 'gemini',
          connectionId: 'conn-gemini',
          providerModelId: 'gemini-2.5-flash-native-audio-latest',
          endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai',
          inputCostPer1MTokensUsd: 0.01,
          outputCostPer1MTokensUsd: 0.01,
          score: 99,
        }),
        mkCatalogEntry({
          id: 'gemini::conn-gemini::gemini-2.5-flash-preview-tts::default',
          provider: 'gemini',
          connectionId: 'conn-gemini',
          providerModelId: 'gemini-2.5-flash-preview-tts',
          endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai',
          inputCostPer1MTokensUsd: 0.01,
          outputCostPer1MTokensUsd: 0.01,
          score: 99,
        }),
        mkCatalogEntry({
          id: 'gemini::conn-gemini::gemma-3-27b-it::default',
          provider: 'gemini',
          connectionId: 'conn-gemini',
          providerModelId: 'gemma-3-27b-it',
          endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai',
          inputCostPer1MTokensUsd: 0.01,
          outputCostPer1MTokensUsd: 0.01,
          score: 99,
        }),
        mkCatalogEntry({
          id: 'gemini::conn-gemini::gemini-2.5-flash::default',
          provider: 'gemini',
          connectionId: 'conn-gemini',
          providerModelId: 'gemini-2.5-flash',
          endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai',
          inputCostPer1MTokensUsd: 0.15,
          outputCostPer1MTokensUsd: 0.6,
          score: 84,
        }),
      ],
    });

    // Loading state via modelIntelligenceService.getState() immediately repairs stale entries.
    const state = modelIntelligenceService.getState();
    const byId = new Map(state.store.entries.map((e) => [e.providerModelId, e]));
    expect(byId.get('gemini-2.5-flash-native-audio-latest')!.runtimeCompatibility).toEqual(['realtime_audio']);
    expect(byId.get('gemini-2.5-flash-preview-tts')!.runtimeCompatibility).toEqual(['tts']);
    expect(byId.get('gemma-3-27b-it')!.runtimeCompatibility).toEqual([]);
    expect(byId.get('gemini-2.5-flash')!.runtimeCompatibility).toEqual(['openai_compatible', 'tool_loop']);

    const writerId = staffWriter({ modelSelection: 'router', preferredProviderId: 'gemini' });
    const taskId = createAssignment(writerId, 'Draft launch summary');
    const run = await workforceService.executeDispatch({ taskId });
    expect(run.ok).toBe(true);
    expect(fetchCalls.length).toBeGreaterThan(0);
    expect(fetchCalls[0]!.model).toBe('gemini-2.5-flash');
  });
});
