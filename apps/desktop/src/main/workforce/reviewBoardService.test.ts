import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HAT_CATALOGUE,
  ROLE_HATS,
  readReviewBoardStore,
  resolveHats,
  rubricFor,
  type HatCompleter,
} from '@mmg/domain/reviewBoard';
import { loadBundledCatalogue, readPersonalityStore } from '@mmg/domain/personalities';

let tempRoot = '';
let mockSettings = {
  aiEnabled: true,
  aiProvider: 'openai_compatible',
  aiBaseUrl: 'http://localhost:11434/v1',
  aiModel: 'stub-model',
  aiApiKey: '',
};
let mockSnapshot: {
  positions: Array<{ id: string; templateKey?: string; title: string }>;
  employees: Array<{ id: string; name?: string; title: string; positionId?: string; status: string; preferredProviderId?: string; preferredModelId?: string }>;
} = { positions: [], employees: [] };

const workSpecs = new Map<string, any>();

vi.mock('../libraryService.js', () => ({
  libraryService: {
    getRoot: () => tempRoot || null,
    query: () => [{ id: 'ORG-TEST' }],
  },
}));

vi.mock('../settingsStore.js', () => ({
  loadSettings: () => mockSettings,
}));

vi.mock('../demoIsolation.js', () => ({
  activeDemo: () => undefined,
  demoLiveAiAllowed: () => true,
}));

vi.mock('./workforceService.js', () => ({
  workforceService: {
    snapshot: () => ({ ok: true, desk: { snapshot: mockSnapshot } }),
  },
}));

vi.mock('./modelIntelligenceService.js', () => ({
  modelIntelligenceService: {
    routeTask: () => ({ ok: false }),
  },
}));

vi.mock('./workEngineService.js', async () => {
  const { advanceWork } = await import('@mmg/domain/workforce');
  const { workServiceStep } = await import('./workEngineHooks.js');
  return {
    workEngineService: {
      submitSpecified: async (spec: any) => {
        workSpecs.set(spec.id, spec);
        return { ok: true, spec };
      },
      advance: async (specId: string) => {
        const spec = workSpecs.get(specId);
        if (!spec) return { ok: false, message: 'not found' };
        let seq = 0;
        const result = await advanceWork(
          spec,
          {
            now: () => new Date().toISOString(),
            newId: (p) => `${p}-${++seq}`,
            persist: (next) => { workSpecs.set(specId, next); },
            execute: async (s, step) => {
              const handler = step.service?.kind ? workServiceStep(step.service.kind) : undefined;
              if (!handler) return { state: 'done' };
              return handler(s, step);
            },
          },
          { holder: 'test-runner' },
        );
        workSpecs.set(specId, result.spec);
        return { ok: true, spec: result.spec };
      },
      cancel: async (specId: string) => {
        const spec = workSpecs.get(specId);
        if (spec) workSpecs.set(specId, { ...spec, state: 'canceled' });
        return { ok: true };
      },
    },
  };
});

import { reviewBoardService, setReviewBoardTestCompleter } from './reviewBoardService.js';
import { workEngineService } from './workEngineService.js';

const SAMPLE_TEXT = [
  'Opening Note',
  'We built a smaller release this month so teams can trace every approval without hunting through menus.',
  'Each change stays pinned to the exact draft version before anyone reviews it.',
].join('\n\n');

function stubCompleter(): HatCompleter {
  return async (_prompt, meta) => {
    const rubric = rubricFor('blog_post');
    return {
      text: JSON.stringify({
        reaction: `Clear and grounded reaction from ${meta.hatId}.`,
        wouldContinue: 'yes',
        wouldShare: 'maybe',
        overall: 76,
        scores: rubric.criteria.map((c) => ({
          criterion: c.id,
          score: 76,
          confidence: 'medium',
          reason: 'Clear prose.',
          anchor: { paragraph: 2 },
        })),
        observations: [
          {
            kind: 'reaction',
            text: 'The opening states the value clearly.',
            sentiment: 'positive',
            severity: 'minor',
            criterion: rubric.criteria[0]?.id,
            anchor: { paragraph: 2 },
          },
        ],
        confusions: [],
      }),
      promptTokens: 120,
      completionTokens: 90,
      costUsd: 0.0005,
      model: 'stub-live-model',
      providerId: 'anthropic',
    };
  };
}

describe('reviewBoardService desktop integration', () => {
  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-rb-svc-'));
    workSpecs.clear();
    mockSettings = {
      aiEnabled: true,
      aiProvider: 'openai_compatible',
      aiBaseUrl: 'http://localhost:11434/v1',
      aiModel: 'stub-model',
      aiApiKey: '',
    };
    mockSnapshot = { positions: [], employees: [] };
    setReviewBoardTestCompleter(undefined);
    delete process.env.MMG_E2E_AI_MOCK;
  });

  afterEach(() => {
    setReviewBoardTestCompleter(undefined);
    if (tempRoot) fs.rmSync(tempRoot, { recursive: true, force: true });
    tempRoot = '';
  });

  it('refuses submit and signals offline mock when no Audience Review Analyst is hired', async () => {
    const state = reviewBoardService.state();
    expect(state.ok).toBe(true);
    if (!state.ok) return;
    expect(state.analyst).toBeNull();
    expect(state.liveReviewAvailable).toBe(false);
    expect(state.engine.mode).toBe('mock');
    expect(state.engine.reason).toMatch(/No Audience Review Analyst is hired/);

    const submitted = await reviewBoardService.submit({
      title: 'Test',
      text: SAMPLE_TEXT,
      contentType: 'blog_post',
    });
    expect(submitted).toMatchObject({ ok: false, code: 'no_analyst' });
  });

  it('falls back to offline mock with unmistakable badge when analyst has no provider', async () => {
    mockSnapshot = {
      positions: [{ id: 'POS-1', templateKey: 'audience_review_analyst', title: 'Audience Review Analyst' }],
      employees: [{ id: 'EMP-1', name: 'Sora', title: 'Audience Review Analyst', positionId: 'POS-1', status: 'active' }],
    };
    const state = reviewBoardService.state();
    expect(state.ok).toBe(true);
    if (!state.ok) return;
    expect(state.engine.mode).toBe('mock');
    expect(state.engine.reason).toMatch(/no model provider set/);

    const submitted = await reviewBoardService.submit({
      title: 'No Provider Draft',
      text: SAMPLE_TEXT,
      contentType: 'blog_post',
      hats: 3,
      start: false,
    });
    expect(submitted.ok).toBe(true);
    if (!submitted.ok) return;
    await workEngineService.advance(submitted.workSpecId);

    const fetched = reviewBoardService.get(submitted.review.id);
    expect(fetched.ok).toBe(true);
    if (!fetched.ok) return;
    expect(fetched.reviewMode.mode).toBe('mock');
    expect(fetched.reviewMode.label).toBe('Simulated reader response (offline mock — not a model review)');
    expect(fetched.review.runs.every((r) => r.engine === 'mock')).toBe(true);
  });

  it('falls back to offline mock when AI is disabled in Settings', async () => {
    mockSettings.aiEnabled = false;
    mockSnapshot = {
      positions: [{ id: 'POS-1', templateKey: 'audience_review_analyst', title: 'Audience Review Analyst' }],
      employees: [{ id: 'EMP-1', name: 'Sora', title: 'Audience Review Analyst', positionId: 'POS-1', status: 'active', preferredProviderId: 'anthropic' }],
    };
    const state = reviewBoardService.state();
    expect(state.ok).toBe(true);
    if (!state.ok) return;
    expect(state.engine.mode).toBe('mock');
    expect(state.engine.reason).toMatch(/AI is off in Settings/);
  });

  it('falls back cleanly to offline mock when aiProvider is set to mock in Settings', async () => {
    mockSnapshot = {
      positions: [{ id: 'POS-1', templateKey: 'audience_review_analyst', title: 'Audience Review Analyst' }],
      employees: [{ id: 'EMP-1', name: 'Sora', title: 'Audience Review Analyst', positionId: 'POS-1', status: 'active', preferredProviderId: 'anthropic' }],
    };
    mockSettings = { ...mockSettings, aiEnabled: true, aiProvider: 'mock' };

    const state = reviewBoardService.state();
    expect(state.ok).toBe(true);
    if (!state.ok) return;
    expect(state.engine.mode).toBe('mock');
    expect(state.liveReviewAvailable).toBe(false);
    expect(state.engine.reason).toMatch(/AI provider is set to mock in Settings/);

    const submitted = await reviewBoardService.submit({
      title: 'Settings Mock Provider Draft',
      text: SAMPLE_TEXT,
      contentType: 'blog_post',
      hats: 2,
      start: false,
    });
    expect(submitted.ok).toBe(true);
    if (!submitted.ok) return;
    await workEngineService.advance(submitted.workSpecId);

    const fetched = reviewBoardService.get(submitted.review.id);
    expect(fetched.ok).toBe(true);
    if (!fetched.ok) return;
    expect(fetched.review.state).toBe('completed');
    expect(fetched.reviewMode.mode).toBe('mock');
    expect(fetched.reviewMode.liveModel).toBe(false);
    expect(fetched.review.runs.every((r) => r.engine === 'mock')).toBe(true);
  });

  it('executes live path with stub provider, badges as live model, and re-executes rerun hats without caching them', async () => {
    mockSnapshot = {
      positions: [{ id: 'POS-1', templateKey: 'audience_review_analyst', title: 'Audience Review Analyst' }],
      employees: [{ id: 'EMP-1', name: 'Sora', title: 'Audience Review Analyst', positionId: 'POS-1', status: 'active', preferredProviderId: 'anthropic' }],
    };
    let stubCalls = 0;
    const baseStub = stubCompleter();
    setReviewBoardTestCompleter(() => async (prompt, meta) => {
      stubCalls += 1;
      return baseStub(prompt, meta);
    });

    const state = reviewBoardService.state();
    expect(state.ok).toBe(true);
    if (!state.ok) return;
    expect(state.engine.mode).toBe('model');
    expect(state.liveReviewAvailable).toBe(true);

    const submitted = await reviewBoardService.submit({
      title: 'Live Stub Draft',
      text: SAMPLE_TEXT,
      contentType: 'blog_post',
      hats: 3,
      preferPersonalities: true,
      start: false,
    });
    expect(submitted.ok).toBe(true);
    if (!submitted.ok) return;
    await workEngineService.advance(submitted.workSpecId);

    const fetched = reviewBoardService.get(submitted.review.id);
    expect(fetched.ok).toBe(true);
    if (!fetched.ok) return;
    expect(fetched.review.state).toBe('completed');
    expect(fetched.reviewMode.mode).toBe('model');
    expect(fetched.reviewMode.label).toBe('Simulated reader response (live model)');
    expect(fetched.review.runs.every((r) => r.engine === 'model' && r.model === 'stub-live-model')).toBe(true);
    const initialCalls = stubCalls;
    expect(initialCalls).toBe(fetched.review.hats.length);

    // Rerun one personality seat; the requested seat MUST re-execute via model (not cache) while other seats carry over via cache.
    const rerunHatId = fetched.review.hats[0]!.id;
    const rerun = await reviewBoardService.rerun({ reviewId: fetched.review.id, hatIds: [rerunHatId], start: false });
    expect(rerun.ok).toBe(true);
    if (!rerun.ok) return;
    await workEngineService.advance(rerun.workSpecId);

    const rerunFetched = reviewBoardService.get(rerun.review.id);
    expect(rerunFetched.ok).toBe(true);
    if (!rerunFetched.ok) return;
    expect(rerunFetched.review.state).toBe('completed');
    expect(stubCalls).toBe(initialCalls + 1);
    const rerunTargetRun = rerunFetched.review.runs.find((r) => r.hatId === rerunHatId)!;
    expect(rerunTargetRun.state).toBe('completed');
    expect(rerunTargetRun.engine).toBe('model');
    expect(rerunTargetRun.model).toBe('stub-live-model');
    expect(rerunTargetRun.modelCalls).toBeGreaterThan(0);
    expect(rerunFetched.review.runs.filter((r) => r.engine === 'cache').length).toBe(fetched.review.hats.length - 1);
  });

  it('enforces employee budget caps and daily limits', async () => {
    mockSnapshot = {
      positions: [{ id: 'POS-1', templateKey: 'audience_review_analyst', title: 'Audience Review Analyst' }],
      employees: [{ id: 'EMP-1', name: 'Sora', title: 'Audience Review Analyst', positionId: 'POS-1', status: 'active', preferredProviderId: 'anthropic' }],
    };
    reviewBoardService.updateSettings({ employeeDailyReviews: 1, employeeMaxBudgetUsd: 0.25 });

    const first = await reviewBoardService.submit(
      { title: 'Employee Req 1', text: SAMPLE_TEXT, contentType: 'blog_post', maxBudgetUsd: 5, hats: 2, start: false },
      { kind: 'employee', id: 'EMP-CE' },
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const stored = reviewBoardService.get(first.review.id);
    expect(stored.ok).toBe(true);
    if (stored.ok) expect(stored.review.config.maxBudgetUsd).toBe(0.25);

    const second = await reviewBoardService.submit(
      { title: 'Employee Req 2', text: SAMPLE_TEXT, contentType: 'blog_post', hats: 2, start: false },
      { kind: 'employee', id: 'EMP-CE' },
    );
    expect(second).toMatchObject({ ok: false, code: 'daily_limit' });

    reviewBoardService.updateSettings({ employeeRequestsEnabled: false });
    const disabled = await reviewBoardService.submit(
      { title: 'Employee Req 3', text: SAMPLE_TEXT, contentType: 'blog_post', hats: 2, start: false },
      { kind: 'employee', id: 'EMP-OTHER' },
    );
    expect(disabled).toMatchObject({ ok: false, code: 'employee_requests_disabled' });
  });

  it('supports full CRUD for hats including auto-slug IDs, built-in overrides, and tombstones', () => {
    // Create custom hat with omitted id -> deterministic unique slug
    const first = reviewBoardService.saveHat({
      hat: {
        name: 'Technical Fact-Checker',
        description: 'Checks claims and technical accuracy.',
        category: 'editorial',
        kind: 'specialist',
        perspective: 'I verify every technical claim and flag unsupported leaps in logic.',
      },
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.hat.id).toBe('technical-fact-checker');
    expect(first.hat.version).toBe(1);

    // Second hat with same name avoids collision
    const second = reviewBoardService.saveHat({
      hat: {
        name: 'Technical Fact-Checker',
        description: 'Second variant.',
        category: 'editorial',
        kind: 'specialist',
        perspective: 'I check technical claims from a sceptical engineering perspective.',
      },
    });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.hat.id).toBe('technical-fact-checker-2');

    // Edit custom hat
    const edited = reviewBoardService.saveHat({
      hat: {
        ...first.hat,
        description: 'Updated description for fact checker.',
      },
    });
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    expect(edited.hat.version).toBe(2);
    expect(edited.hat.description).toBe('Updated description for fact checker.');

    // Delete custom hat -> removed from store
    const deletedCustom = reviewBoardService.deleteHat({ hatId: first.hat.id });
    expect(deletedCustom).toEqual({ ok: true, deletedId: 'technical-fact-checker', archivedBuiltIn: false });
    expect(readReviewBoardStore(tempRoot).hats.some((h) => h.id === 'technical-fact-checker')).toBe(false);

    // Edit built-in ROLE_HATS entry -> persisted as library override, catalogue immutable
    const builtInRole = ROLE_HATS[0]!;
    const originalRoleDesc = builtInRole.description;
    const editedRole = reviewBoardService.saveHat({
      hat: { ...builtInRole, description: 'Customised casual reader description.' },
    });
    expect(editedRole.ok).toBe(true);
    expect(builtInRole.description).toBe(originalRoleDesc);
    expect(resolveHats(readReviewBoardStore(tempRoot)).find((h) => h.id === builtInRole.id)?.description).toBe('Customised casual reader description.');

    // Delete built-in HAT_CATALOGUE entry -> archived tombstone override, hidden from active resolveHats
    const builtInCat = HAT_CATALOGUE[0]!;
    const deletedBuiltIn = reviewBoardService.deleteHat({ hatId: builtInCat.id });
    expect(deletedBuiltIn).toEqual({ ok: true, deletedId: builtInCat.id, archivedBuiltIn: true });
    expect(resolveHats(readReviewBoardStore(tempRoot)).some((h) => h.id === builtInCat.id)).toBe(false);
    expect(readReviewBoardStore(tempRoot).hats.find((h) => h.id === builtInCat.id)?.status).toBe('archived');
    expect(builtInCat.status).toBe('active');
  });

  it('supports full CRUD for personalities and exposes active list in state()', () => {
    const initialState = reviewBoardService.state();
    expect(initialState.ok).toBe(true);
    if (!initialState.ok) return;
    expect(Array.isArray(initialState.personalities.items)).toBe(true);
    expect(initialState.personalities.items.length).toBe(initialState.personalities.total);

    // Create custom personality with omitted id
    const created = reviewBoardService.savePersonality({
      personality: {
        name: 'Pragmatic Ops Lead',
        description: 'Focuses on operational clarity and realistic rollout steps.',
        tags: ['ops', 'b2b'],
        profile: { lifeStage: 'Mid-career operations lead', preferredGenres: ['essays'] },
        traits: { skepticism: 0.85, needForClarity: 0.9 },
      },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.personality.id).toBe('custom.pragmatic-ops-lead');

    // Second with same name avoids collision
    const created2 = reviewBoardService.savePersonality({
      personality: {
        name: 'Pragmatic Ops Lead',
        description: 'Second ops lead variant.',
      },
    });
    expect(created2.ok).toBe(true);
    if (!created2.ok) return;
    expect(created2.personality.id).toBe('custom.pragmatic-ops-lead-2');

    // Edit custom personality
    const edited = reviewBoardService.savePersonality({
      personality: {
        ...created.personality,
        description: 'Updated operational clarity description.',
      },
    });
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    expect(edited.personality.description).toBe('Updated operational clarity description.');

    // Delete custom personality -> removed from registry
    const deletedCustom = reviewBoardService.deletePersonality({ personalityId: created.personality.id });
    expect(deletedCustom).toEqual({ ok: true, deletedId: 'custom.pragmatic-ops-lead', archivedBuiltIn: false });
    expect(readPersonalityStore(tempRoot).personalities.some((p) => p.id === 'custom.pragmatic-ops-lead')).toBe(false);

    // Edit & delete built-in personality -> override + archived tombstone, bundled catalogue immutable
    const bundled = loadBundledCatalogue().personalities[0];
    if (!bundled) return;
    const origName = bundled.name;
    const editedBuiltIn = reviewBoardService.savePersonality({
      personality: { ...bundled, name: `${origName} (Edited)` },
    });
    expect(editedBuiltIn.ok).toBe(true);
    expect(loadBundledCatalogue().personalities.find((p) => p.id === bundled.id)?.name).toBe(origName);

    const deletedBuiltIn = reviewBoardService.deletePersonality({ personalityId: bundled.id });
    expect(deletedBuiltIn).toEqual({ ok: true, deletedId: bundled.id, archivedBuiltIn: true });
    const afterState = reviewBoardService.state();
    expect(afterState.ok).toBe(true);
    if (!afterState.ok) return;
    expect(afterState.personalities.items.some((p) => p.id === bundled.id)).toBe(false);
    expect(readPersonalityStore(tempRoot).personalities.find((p) => p.id === bundled.id)?.status).toBe('archived');
  });
});
