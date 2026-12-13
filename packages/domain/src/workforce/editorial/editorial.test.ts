import { describe, expect, it } from 'vitest';
import {
  consolidateReview,
  emptyReviewBoardStore,
  planReview,
  rubricFor,
  versionHash,
  type AudienceReview,
  type HatRun,
} from '../reviewBoard/index.js';
import {
  DEFAULT_MAX_REVISION_ROUNDS,
  applyRevisionBrief,
  buildEditorialWorkSpec,
  buildOwnerHandoff,
  createEditorialCycle,
  synthesiseRevisionBrief,
} from './index.js';

const NOW = '2026-12-03T09:00:00.000Z';
let seq = 0;
const newId = (prefix: string) => `${prefix}-${String(++seq).padStart(4, '0')}`;

const DRAFT_V0 = [
  'The River Ledger',
  'At dawn, Archivist Vaelen opened the Sannoch Concordat vault and counted three sealed flasks from Oru.',
  'Nobody had explained why the bells rang, or who paid for the river wall, yet the council demanded a vote by noon.',
].join('\n\n');

function makeReview(engine: 'model' | 'mock', scoresByHat: Array<Record<string, number>>): AudienceReview {
  const planned = planReview({
    store: emptyReviewBoardStore(NOW),
    submission: {
      title: 'The River Ledger',
      text: DRAFT_V0,
      contentType: 'blog_post',
      intendedAudience: 'Curious general readers',
      objective: 'Check clarity and opening hook',
      hatIds: ['reluctant-reader-13', 'copy-editor', 'curious-non-specialist', 'impatient-skimmer'],
    },
    requestedBy: { kind: 'employee', id: 'EMP-CE' },
    newId,
    now: NOW,
  });
  if (!planned.ok) throw new Error(planned.message);
  const runs: HatRun[] = planned.review.hats.map((hat, i) => {
    const scores = scoresByHat[i] ?? { clarity: 70, opening: 70 };
    return {
      id: `HRUN-${i + 1}`,
      hatId: hat.id,
      state: 'completed',
      readingMode: hat.mode,
      engine,
      ...(engine === 'model' ? { model: `stub-model-${i}` } : {}),
      promptTokens: engine === 'model' ? 120 : 0,
      completionTokens: engine === 'model' ? 80 : 0,
      costUsd: engine === 'model' ? 0.001 : 0,
      modelCalls: engine === 'model' ? 1 : 0,
      coverage: { segmentsTotal: 1, directlyRead: [1], fromNotes: false },
      integrity: { issues: [], validAnchors: 1, droppedAnchors: 0 },
      output: {
        reaction: i === 0 ? 'I liked the mystery.' : 'Too many unexplained names in paragraph 2.',
        wouldContinue: i === 0 ? 'yes' : 'no',
        wouldShare: 'maybe',
        scores: Object.entries(scores).map(([criterion, score]) => ({
          criterion,
          score,
          confidence: 'medium',
          reason: 'Synthetic test score.',
          anchor: { paragraph: 2 },
        })),
        observations: [
          {
            kind: 'suggestion',
            text: 'Introduce Archivist Vaelen and the Concordat vault in plain language in paragraph 2.',
            sentiment: 'negative',
            severity: 'major',
            criterion: 'clarity',
            anchor: { paragraph: 2 },
            anchorVerified: true,
          },
        ],
        confusions: [],
      },
    };
  });
  const report = consolidateReview({ ...planned.review, runs }, rubricFor('blog_post'), NOW);
  return { ...planned.review, runs, state: 'completed', report };
}

describe('Editorial revision loop domain', () => {
  it('Chief Editor synthesises one concrete brief, flags polarising/contradictory views, and never rewrites directly', () => {
    const review = makeReview('model', [
      { opening: 90, clarity: 40 },
      { opening: 25, clarity: 42 },
      { opening: 82, clarity: 38 },
      { opening: 30, clarity: 45 },
    ]);
    const brief = synthesiseRevisionBrief({
      review,
      round: 1,
      maxRevisionRounds: DEFAULT_MAX_REVISION_ROUNDS,
      sourceVersionHash: review.source.versionHash,
      editorEmployeeId: 'EMP-CE',
      newId,
      now: NOW,
    });

    expect(brief.rewroteDraftDirectly).toBe(false);
    expect(brief.livePanelRan).toBe(true);
    expect(brief.decision).toBe('revise');
    expect(brief.directives.length).toBeGreaterThan(0);
    expect(brief.polarisingFlags.some((f) => f.kind === 'polarising' || f.kind === 'contradiction')).toBe(true);
  });

  it('notes clearly when no live panel ran (offline mock or missing analyst)', () => {
    const mockReview = makeReview('mock', [
      { opening: 60, clarity: 60 },
      { opening: 60, clarity: 60 },
      { opening: 60, clarity: 60 },
      { opening: 60, clarity: 60 },
    ]);
    const briefMock = synthesiseRevisionBrief({
      review: mockReview,
      round: 1,
      maxRevisionRounds: 3,
      sourceVersionHash: mockReview.source.versionHash,
      newId,
      now: NOW,
    });
    expect(briefMock.livePanelRan).toBe(false);
    expect(briefMock.panelNotice).toMatch(/No live Audience Review Board panel ran/);
    expect(briefMock.reviewModeLabel).toBe('Simulated reader response (offline mock — not a model review)');

    const briefNoAnalyst = synthesiseRevisionBrief({
      round: 1,
      maxRevisionRounds: 3,
      sourceVersionHash: versionHash(DRAFT_V0),
      noPanelReason: 'No Audience Review Analyst is hired.',
      newId,
      now: NOW,
    });
    expect(briefNoAnalyst.livePanelRan).toBe(false);
    expect(briefNoAnalyst.panelNotice).toContain('No Audience Review Analyst is hired');
    expect(briefNoAnalyst.decision).toBe('ready_for_owner_review');
  });

  it('Writer revises against Chief Editor brief, pins new versionHash, and rejects stale versions', async () => {
    const cycle = createEditorialCycle({
      id: 'ECYC-1',
      title: 'The River Ledger',
      text: DRAFT_V0,
      contentType: 'blog_post',
      now: NOW,
    });
    const review = makeReview('model', [
      { opening: 80, clarity: 40 },
      { opening: 40, clarity: 40 },
      { opening: 75, clarity: 42 },
      { opening: 45, clarity: 38 },
    ]);
    const brief = synthesiseRevisionBrief({
      review,
      round: 1,
      maxRevisionRounds: 3,
      sourceVersionHash: cycle.versions[0]!.versionHash,
      newId,
      now: NOW,
    });

    const stale = await applyRevisionBrief({
      title: cycle.title,
      currentVersion: { ...cycle.versions[0]!, versionHash: 'deadbeef'.repeat(8) },
      brief,
      reviser: () => ({ revisedText: 'unused', revisionSummary: 'unused', addressedDirectives: [] }),
      now: NOW,
    });
    expect(stale).toMatchObject({ ok: false, code: 'version_mismatch' });

    const revised = await applyRevisionBrief({
      title: cycle.title,
      currentVersion: cycle.versions[0]!,
      brief,
      reviser: ({ currentText, brief: b }) => ({
        revisedText: `${currentText}\n\nVaelen, the city's records keeper, held the only key to the flood ledger.`,
        revisionSummary: 'Clarified Archivist Vaelen in plain language.',
        addressedDirectives: b.directives.map((d) => d.id),
      }),
      now: NOW,
    });
    expect(revised.ok).toBe(true);
    if (!revised.ok) return;
    expect(revised.version.versionHash).not.toBe(cycle.versions[0]!.versionHash);
    expect(revised.version.basedOnBriefId).toBe(brief.id);
  });

  it('bounds revision rounds and never approves outbound publication in Work Spec or hand-off', () => {
    const cycle = createEditorialCycle({
      id: 'ECYC-2',
      title: 'The River Ledger',
      text: DRAFT_V0,
      contentType: 'blog_post',
      now: NOW,
    });
    expect(cycle.maxRevisionRounds).toBe(DEFAULT_MAX_REVISION_ROUNDS);
    expect(cycle.visualReviewScope).toBe('deferred_v1');

    const spec = buildEditorialWorkSpec({
      cycle,
      specId: 'WSPEC-ED-1',
      organizationId: 'org-1',
      requesterId: 'library-owner',
      newId,
      now: NOW,
    });
    expect(spec.limits.permittedActions).toEqual([]);
    expect(JSON.stringify(spec)).not.toMatch(/"(publish_internal|external_send|deploy)"/);

    const handoff = buildOwnerHandoff({ cycle, newId, now: NOW });
    expect(handoff.publicationApproved).toBe(false);
    expect(handoff.requiresHitlApproval).toBe(true);
    expect(handoff.nextAction).toBe('owner_hitl_review');
    expect(handoff.finalVersionHash).toBe(cycle.versions[0]!.versionHash);
  });
});
