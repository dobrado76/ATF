import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rubricFor, type HatCompleter } from '@mmg/domain/reviewBoard';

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
  employees: Array<{
    id: string;
    name?: string;
    title: string;
    positionId?: string;
    status: string;
    preferredProviderId?: string;
    preferredModelId?: string;
  }>;
} = {
  positions: [
    { id: 'POS-CE', templateKey: 'chief_editor', title: 'Chief Editor' },
    { id: 'POS-WR', templateKey: 'copywriter', title: 'Copywriter' },
    { id: 'POS-AN', templateKey: 'audience_review_analyst', title: 'Audience Review Analyst' },
  ],
  employees: [
    { id: 'EMP-CE', name: 'Maren', title: 'Chief Editor', positionId: 'POS-CE', status: 'active', preferredProviderId: 'anthropic' },
    { id: 'EMP-WR', name: 'Toby', title: 'Copywriter', positionId: 'POS-WR', status: 'active', preferredProviderId: 'anthropic' },
    { id: 'EMP-AN', name: 'Sora', title: 'Audience Review Analyst', positionId: 'POS-AN', status: 'active', preferredProviderId: 'anthropic' },
  ],
};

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

import { workEngineService } from './workEngineService.js';
import { reviewBoardService, setReviewBoardTestCompleter } from './reviewBoardService.js';
import { editorialLoopService, setEditorialLoopTestReviser } from './editorialLoopService.js';

const DRAFT_V1 = [
  'Patch 1.4 Overview',
  'The studio opens its doors on Friday with a shorter schedule.',
  'Players asked for faster turns and clearer combat telemetry.',
].join('\n\n');

function stubCompleter(scoreForPrompt: (userPrompt: string) => number): HatCompleter {
  return async (prompt, meta) => {
    const rubric = rubricFor('blog_post');
    const score = scoreForPrompt(prompt.user);
    return {
      text: JSON.stringify({
        reaction: score >= 75 ? `Clear and ready for readers (${meta.hatId}).` : `Opening needs a stronger hook (${meta.hatId}).`,
        wouldContinue: score >= 70 ? 'yes' : 'no',
        wouldShare: score >= 75 ? 'yes' : 'no',
        overall: score,
        scores: rubric.criteria.map((c) => ({
          criterion: c.id,
          score,
          confidence: 'high',
          reason: score >= 75 ? 'Clear prose.' : 'Needs concrete player benefit.',
          anchor: { paragraph: 2 },
        })),
        observations: [
          {
            kind: score >= 75 ? 'reaction' : 'suggestion',
            text: score >= 75 ? 'Crisp lead.' : 'Add concrete player benefit in the opening sentence.',
            sentiment: score >= 75 ? 'positive' : 'negative',
            severity: score >= 75 ? 'minor' : 'major',
            criterion: rubric.criteria[0]?.id,
            anchor: { paragraph: 2 },
          },
        ],
        confusions: [],
      }),
      promptTokens: 80,
      completionTokens: 60,
      costUsd: 0.002,
      model: 'stub-editorial-model',
      providerId: 'anthropic',
    };
  };
}

describe('editorialLoopService', () => {
  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-edloop-svc-'));
    workSpecs.clear();
    mockSettings = {
      aiEnabled: true,
      aiProvider: 'openai_compatible',
      aiBaseUrl: 'http://localhost:11434/v1',
      aiModel: 'stub-model',
      aiApiKey: '',
    };
    setReviewBoardTestCompleter(undefined);
    setEditorialLoopTestReviser(undefined);
  });

  afterEach(() => {
    setReviewBoardTestCompleter(undefined);
    setEditorialLoopTestReviser(undefined);
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it('runs end-to-end draft -> live stub panel -> Chief Editor brief -> Writer revision -> re-review -> owner hand-off and forwards maxBudgetUsd & allowExternalProviders', async () => {
    setReviewBoardTestCompleter(() =>
      stubCompleter((prompt) => (prompt.includes('REVISED_HOOK') ? 84 : 48)),
    );
    let reviserCalls = 0;
    setEditorialLoopTestReviser(({ currentText, brief }) => {
      reviserCalls += 1;
      return {
        revisedText: `REVISED_HOOK: ${currentText}\n\nPlayers save 15 minutes per match with the new telemetry HUD.`,
        revisionSummary: 'Added concrete player benefit in the opening hook.',
        addressedDirectives: brief.directives.map((d) => d.id),
      };
    });

    const started = await editorialLoopService.startCycle({
      title: 'Patch 1.4 Launch Post',
      text: DRAFT_V1,
      contentType: 'blog_post',
      intendedAudience: 'Action RPG players',
      objective: 'Explain the shorter match pacing and telemetry improvements.',
      maxRevisionRounds: 2,
      maxBudgetUsd: 1.75,
      allowExternalProviders: true,
      start: false,
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    await workEngineService.advance(started.workSpecId);

    const fetched = editorialLoopService.get(started.cycle.id);
    expect(fetched.ok).toBe(true);
    if (!fetched.ok) return;

    expect(fetched.cycle.status).toBe('ready_for_owner_review');
    expect(fetched.cycle.maxBudgetUsd).toBe(1.75);
    expect(fetched.cycle.allowExternalProviders).toBe(true);
    expect(reviserCalls).toBe(1);
    expect(fetched.cycle.rounds.length).toBe(2);
    expect(fetched.cycle.rounds[0]!.brief?.rewroteDraftDirectly).toBe(false);
    expect(fetched.cycle.rounds[0]!.brief?.livePanelRan).toBe(true);
    expect(fetched.cycle.ownerHandoff).toBeDefined();
    expect(fetched.cycle.ownerHandoff!.publicationApproved).toBe(false);
    expect(fetched.cycle.ownerHandoff!.requiresHitlApproval).toBe(true);
    expect(fetched.cycle.ownerHandoff!.nextAction).toBe('owner_hitl_review');

    // Verify forwarded review config honoured maxBudgetUsd (not overridden by employee cap) and owner-initiated external providers.
    const firstReviewId = fetched.cycle.rounds[0]!.reviewId!;
    const firstReview = reviewBoardService.get(firstReviewId);
    expect(firstReview.ok).toBe(true);
    if (firstReview.ok) {
      expect(firstReview.review.config.maxBudgetUsd).toBe(1.75);
      expect(firstReview.review.requestedBy.kind).toBe('human');
      expect(firstReview.reviewMode.mode).toBe('model');
    }
  });

  it('blocks honestly at the Writer step when no Writer reviser is wired instead of fabricating addressedDirectives', async () => {
    setReviewBoardTestCompleter(() => stubCompleter(() => 48));
    // Intentionally do NOT call setEditorialLoopTestReviser.

    const started = await editorialLoopService.startCycle({
      title: 'Unwired Writer Draft',
      text: DRAFT_V1,
      contentType: 'blog_post',
      maxRevisionRounds: 3,
      start: false,
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    await workEngineService.advance(started.workSpecId);

    const fetched = editorialLoopService.get(started.cycle.id);
    expect(fetched.ok).toBe(true);
    if (!fetched.ok) return;

    // Must stop at round 1 awaiting a real Writer revision, never looping through cached identical drafts.
    expect(fetched.cycle.rounds.length).toBe(1);
    expect(fetched.cycle.status).toBe('awaiting_revision');
    expect(fetched.cycle.rounds[0]!.revisedVersionHash).toBeUndefined();
    expect(fetched.cycle.rounds[0]!.addressedDirectives).toBeUndefined();
    expect(fetched.cycle.ownerHandoff).toBeUndefined();
  });

  it('records livePanelRan: false cleanly when Settings aiProvider is mock and hands off without publishing', async () => {
    mockSettings = { ...mockSettings, aiProvider: 'mock' };
    setEditorialLoopTestReviser(({ currentText, brief }) => ({
      revisedText: `${currentText}\n\nAdded concrete player outcomes and next-step link.`,
      revisionSummary: 'Applied offline brief.',
      addressedDirectives: brief.directives.map((d) => d.id),
    }));

    const started = await editorialLoopService.startCycle({
      title: 'Offline Mock Editorial Cycle',
      text: DRAFT_V1,
      contentType: 'blog_post',
      maxRevisionRounds: 1,
      start: false,
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    await workEngineService.advance(started.workSpecId);

    const fetched = editorialLoopService.get(started.cycle.id);
    expect(fetched.ok).toBe(true);
    if (!fetched.ok) return;

    expect(fetched.cycle.rounds.length).toBeGreaterThanOrEqual(1);
    expect(fetched.cycle.rounds[0]!.brief?.livePanelRan).toBe(false);
    expect(fetched.cycle.rounds[0]!.brief?.panelNotice).toMatch(/offline mock/i);
    expect(fetched.cycle.ownerHandoff).toBeDefined();
    expect(fetched.cycle.ownerHandoff!.publicationApproved).toBe(false);
    expect(fetched.cycle.ownerHandoff!.requiresHitlApproval).toBe(true);
  });
});
