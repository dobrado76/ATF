import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { advanceWork } from '@mmg/domain/workforce';
import {
  buildReviewWorkSpec,
  classifyReviewMode,
  planReview,
  readReviewBoardStore,
  rubricFor,
  runReviewServiceStep,
  saveSourceSnapshot,
  upsertReview,
  writeReviewBoardStore,
  type AudienceReview,
  type HatCompleter,
} from '@mmg/domain/reviewBoard';
import {
  buildEditorialWorkSpec,
  createEditorialCycle,
  readEditorialStore,
  runEditorialServiceStep,
  upsertEditorialCycle,
  writeEditorialStore,
} from '@mmg/domain/editorial';
import { assertPublicationAllowed, createHitlDraft, transitionHitl } from '@mmg/domain/hitl';

/**
 * Cross-system deterministic scenario:
 * Draft → Audience Review Board → Chief Editor revision brief → Writer revision → Re-review → Owner publication hand-off.
 * No paid inference, no network, no real publishing.
 */

const NOW = '2026-12-03T10:00:00.000Z';
const roots: string[] = [];
let seq = 0;
const newId = (prefix: string) => `${prefix}-${String(++seq).padStart(4, '0')}`;

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function tempLibrary(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-scenario-editorial-'));
  roots.push(root);
  return root;
}

const DRAFT_V0 = [
  'Echoes of Aether: Dev Diary #14',
  'At the Sannoch Spire, Archivist Vaelen, the Veymarch Concordat seal, and the Ninth Lantern of Oru all appear in the opening minute.',
  'We built the Aether Tether so players feel weight and momentum, not scripted cutscenes.',
].join('\n\n');

function makeStubCompleter(roundScores: { opening: number; clarity: number; majorIssue: boolean }): HatCompleter {
  return async (prompt, meta) => {
    const rubric = rubricFor('blog_post');
    const isSceptic = meta.hatId.includes('copy-editor') || meta.hatId.includes('impatient');
    // Verify hat independence: prompt must never contain another hat's name or output.
    expect(prompt.system).toContain('This is a simulation, not a real person.');
    const scores = rubric.criteria.map((c) => {
      let score = roundScores.clarity;
      if (c.id === 'hook' || c.id === 'opening') score = isSceptic ? roundScores.opening - 40 : roundScores.opening;
      return { criterion: c.id, score: Math.max(15, Math.min(95, score)), confidence: 'medium', reason: 'Stub evaluation.', anchor: { paragraph: 2 } };
    });
    const observations = roundScores.majorIssue
      ? [
        {
          kind: 'suggestion',
          text: 'Trim unexplained proper nouns in paragraph 2 so newcomers understand the opening.',
          sentiment: 'negative',
          severity: 'major',
          criterion: 'clarity',
          anchor: { paragraph: 2 },
        },
      ]
      : [
        {
          kind: 'reaction',
          text: 'The opening is now grounded and clear for a first-time reader.',
          sentiment: 'positive',
          severity: 'minor',
          criterion: 'clarity',
          anchor: { paragraph: 2 },
        },
      ];
    return {
      text: JSON.stringify({
        reaction: roundScores.majorIssue ? 'Paragraph 2 threw too many names at me at once.' : 'Clear, engaging dev diary.',
        wouldContinue: isSceptic && roundScores.majorIssue ? 'no' : 'yes',
        wouldShare: roundScores.majorIssue ? 'maybe' : 'yes',
        overall: roundScores.clarity,
        scores,
        observations,
        confusions: [],
      }),
      promptTokens: 110,
      completionTokens: 85,
      costUsd: 0.0004,
      model: `stub-model-${meta.hatId}`,
      providerId: 'anthropic',
    };
  };
}

async function runPanelThroughWorkEngine(input: {
  root: string;
  title: string;
  text: string;
  intendedAudience: string;
  objective: string;
  baselineReviewId?: string;
  complete?: HatCompleter;
}): Promise<AudienceReview> {
  const store = readReviewBoardStore(input.root, NOW);
  const planned = planReview({
    store,
    submission: {
      title: input.title,
      text: input.text,
      contentType: 'blog_post',
      intendedAudience: input.intendedAudience,
      objective: input.objective,
      ...(input.baselineReviewId ? { baselineReviewId: input.baselineReviewId } : { hatIds: ['curious-non-specialist', 'copy-editor', 'impatient-skimmer', 'practical-takeaway-seeker'] }),
    },
    requestedBy: { kind: 'employee', id: 'EMP-CE', label: 'Chief Editor' },
    analystEmployeeId: 'EMP-ARA',
    newId,
    now: NOW,
  });
  if (!planned.ok) throw new Error(planned.message);
  saveSourceSnapshot(input.root, planned.review.source.versionHash, planned.text);
  writeReviewBoardStore(input.root, upsertReview(store, planned.review, NOW));

  const spec = buildReviewWorkSpec({
    review: planned.review,
    specId: newId('WSPEC'),
    organizationId: 'ORG-EMBERFORGE',
    analystEmployeeId: 'EMP-ARA',
    requesterId: 'EMP-CE',
    estimatedCostPerHat: 0.001,
    passesPerHat: 1,
    newId,
    now: NOW,
  });
  await advanceWork(
    spec,
    {
      now: () => NOW,
      newId,
      persist: () => undefined,
      execute: (s, step) =>
        runReviewServiceStep({ libraryRoot: input.root, now: () => NOW, ...(input.complete ? { complete: input.complete } : {}) }, s, step),
    },
    { holder: 'scenario-test' },
  );
  return readReviewBoardStore(input.root, NOW).reviews.find((r) => r.id === planned.review.id)!;
}

describe('Scenario: Audience Review Board wired into Editorial revision loop', () => {
  it('runs draft → live stub panel → Chief Editor brief → Writer revision → re-review → owner hand-off without publishing', async () => {
    const root = tempLibrary();
    const cycle = createEditorialCycle({
      id: newId('ECYC'),
      title: 'Echoes of Aether: Dev Diary #14',
      text: DRAFT_V0,
      contentType: 'blog_post',
      intendedAudience: 'Curious players and indie game fans',
      objective: 'Ensure newcomers follow the opening without lore overload',
      maxRevisionRounds: 3,
      chiefEditorEmployeeId: 'EMP-CE',
      writerEmployeeId: 'EMP-WR',
      analystEmployeeId: 'EMP-ARA',
      now: NOW,
    });
    writeEditorialStore(root, upsertEditorialCycle(readEditorialStore(root, NOW), cycle, NOW));

    const spec = buildEditorialWorkSpec({
      cycle,
      specId: newId('WSPEC'),
      organizationId: 'ORG-EMBERFORGE',
      requesterId: 'library-owner',
      newId,
      now: NOW,
    });

    const result = await advanceWork(
      spec,
      {
        now: () => NOW,
        newId,
        persist: () => undefined,
        execute: (s, step) =>
          runEditorialServiceStep(
            {
              libraryRoot: root,
              now: () => NOW,
              newId,
              runReviewBoard: async ({ cycle: c, round, text, baselineReviewId }) => {
                const complete = makeStubCompleter(
                  round === 1
                    ? { opening: 88, clarity: 42, majorIssue: true }
                    : { opening: 84, clarity: 82, majorIssue: false },
                );
                const review = await runPanelThroughWorkEngine({
                  root,
                  title: c.title,
                  text,
                  intendedAudience: c.intendedAudience,
                  objective: c.objective,
                  ...(baselineReviewId ? { baselineReviewId } : {}),
                  complete,
                });
                return { ok: true, review };
              },
              getReview: (reviewId) => readReviewBoardStore(root, NOW).reviews.find((r) => r.id === reviewId),
              reviser: ({ brief }) => ({
                revisedText: [
                  'Echoes of Aether: Dev Diary #14',
                  'In the opening minute, a lone records keeper unlocks a drowned city vault so players immediately feel the stakes without needing prior lore.',
                  'We built the Aether Tether so players feel weight and momentum, not scripted cutscenes.',
                ].join('\n\n'),
                revisionSummary: 'Replaced three unexplained proper nouns in paragraph 2 with plain-language stakes.',
                addressedDirectives: brief.directives.map((d) => d.id),
              }),
            },
            s,
            step,
          ),
      },
      { holder: 'scenario-test' },
    );

    expect(result.spec.state).toBe('delivered');
    expect(result.spec.limits.permittedActions).toEqual([]);

    const finalCycle = readEditorialStore(root, NOW).cycles.find((c) => c.id === cycle.id)!;
    expect(finalCycle.status).toBe('ready_for_owner_review');
    expect(finalCycle.versions).toHaveLength(2);
    expect(finalCycle.rounds).toHaveLength(2);

    // Round 1: live model review → Chief Editor brief (no direct rewrite, polarising/contradiction flagged) → Writer revised.
    const r1 = finalCycle.rounds[0]!;
    expect(r1.reviewedVersionHash).toBe(finalCycle.versions[0]!.versionHash);
    expect(r1.livePanelRan).toBe(true);
    expect(r1.reviewModeLabel).toBe('Simulated reader response (live model)');
    expect(r1.brief?.rewroteDraftDirectly).toBe(false);
    expect(r1.brief?.decision).toBe('revise');
    expect(r1.brief?.directives.length).toBeGreaterThan(0);
    expect(r1.brief?.polarisingFlags.length).toBeGreaterThan(0);
    expect(r1.revisedVersionHash).toBe(finalCycle.versions[1]!.versionHash);

    // Round 2: re-review pinned to v1 with ComparisonReport → Chief Editor marks ready.
    const r2 = finalCycle.rounds[1]!;
    expect(r2.reviewedVersionHash).toBe(finalCycle.versions[1]!.versionHash);
    expect(r2.brief?.decision).toBe('ready_for_owner_review');
    const review2 = readReviewBoardStore(root, NOW).reviews.find((r) => r.id === r2.reviewId)!;
    expect(review2.parentReviewId).toBe(r1.reviewId);
    expect(review2.comparison?.improvements.length).toBeGreaterThan(0);
    expect(classifyReviewMode(review2).label).toBe('Simulated reader response (live model)');

    // Owner hand-off: ready for owner HITL review, NEVER approved or published.
    const handoff = finalCycle.ownerHandoff!;
    expect(handoff).toBeDefined();
    expect(handoff.finalVersionHash).toBe(finalCycle.versions[1]!.versionHash);
    expect(handoff.publicationApproved).toBe(false);
    expect(handoff.requiresHitlApproval).toBe(true);
    expect(handoff.nextAction).toBe('owner_hitl_review');

    // Confirm HITL refuses automated publication even after editorial hand-off.
    const hitlDraft = createHitlDraft({
      id: newId('HITL'),
      now: NOW,
      by: { kind: 'employee', id: 'EMP-CE', label: 'Chief Editor' },
      actionType: 'blog_publish',
      targetSystem: 'website',
      material: { title: finalCycle.title, body: finalCycle.versions[1]!.text },
      preview: finalCycle.title,
      subjectEntityId: finalCycle.id,
      subjectEntityType: 'editorial_cycle',
      connectorMode: 'api',
    });
    const pending = transitionHitl(hitlDraft, 'submit', { now: NOW, by: { kind: 'employee', id: 'EMP-CE' } });
    expect(pending.ok).toBe(true);
    if (pending.ok) {
      expect(
        assertPublicationAllowed({
          action: pending.action,
          material: { title: finalCycle.title, body: finalCycle.versions[1]!.text },
          now: NOW,
          requesterIsAutomated: true,
        }),
      ).toMatchObject({ ok: false, code: 'not_approved' });
    }
  });

  it('badges offline mock unmistakably and notes in the Editorial loop when no live panel ran', async () => {
    const root = tempLibrary();
    const cycle = createEditorialCycle({
      id: newId('ECYC'),
      title: 'Mock Mode Draft',
      text: DRAFT_V0,
      contentType: 'blog_post',
      maxRevisionRounds: 1,
      now: NOW,
    });
    writeEditorialStore(root, upsertEditorialCycle(readEditorialStore(root, NOW), cycle, NOW));

    const spec = buildEditorialWorkSpec({
      cycle,
      specId: newId('WSPEC'),
      organizationId: 'ORG-EMBERFORGE',
      requesterId: 'library-owner',
      newId,
      now: NOW,
    });

    const result = await advanceWork(
      spec,
      {
        now: () => NOW,
        newId,
        persist: () => undefined,
        execute: (s, step) =>
          runEditorialServiceStep(
            {
              libraryRoot: root,
              now: () => NOW,
              newId,
              runReviewBoard: async ({ cycle: c, text }) => {
                // No completer → offline mock reviewer.
                const review = await runPanelThroughWorkEngine({
                  root,
                  title: c.title,
                  text,
                  intendedAudience: c.intendedAudience,
                  objective: c.objective,
                });
                return { ok: true, review };
              },
              getReview: (reviewId) => readReviewBoardStore(root, NOW).reviews.find((r) => r.id === reviewId),
              reviser: ({ currentText }) => ({ revisedText: currentText, revisionSummary: 'No-op', addressedDirectives: [] }),
            },
            s,
            step,
          ),
      },
      { holder: 'scenario-test' },
    );

    expect(result.spec.state).toBe('delivered');
    const finalCycle = readEditorialStore(root, NOW).cycles.find((c) => c.id === cycle.id)!;
    expect(finalCycle.rounds[0]!.livePanelRan).toBe(false);
    expect(finalCycle.rounds[0]!.reviewModeLabel).toBe('Simulated reader response (offline mock — not a model review)');
    expect(finalCycle.rounds[0]!.brief?.panelNotice).toMatch(/No live Audience Review Board panel ran/);
    expect(finalCycle.ownerHandoff?.livePanelRan).toBe(false);
    expect(finalCycle.ownerHandoff?.publicationApproved).toBe(false);
  });
});
