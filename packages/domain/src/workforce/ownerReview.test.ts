import { describe, expect, it } from 'vitest';
import {
  canClaimOwnerReviewPresence,
  departmentalApproveAllowed,
  hasVisibleArtifactRef,
  isDepartmentalOwnerReview,
  isEngineeringOwnerReview,
  isGeneratedMediaArtifactRef,
  listOwnerReviewTaskIds,
  listOwnerReviewTasks,
  ownerReviewPresenceNote,
  visibleArtifactRefs,
  type OwnerReviewTask,
} from './ownerReview.js';

function task(
  id: string,
  lifecycle: string,
  extra?: Partial<NonNullable<OwnerReviewTask['assignment']>>,
): OwnerReviewTask {
  return {
    id,
    title: id,
    status: lifecycle === 'awaiting_review' ? 'founder_review' : 'in_progress',
    assignment: { lifecycle, ...extra },
  };
}

describe('ownerReview — Softeng ↔ Owner board parity', () => {
  it('lists Softeng awaiting_review with live branch', () => {
    const softeng = task('T1', 'awaiting_review', { workKind: 'software', outputRefs: ['wf/fix'] });
    const listed = listOwnerReviewTasks([softeng], { branches: { T1: 'wf/fix' } });
    expect(listed).toHaveLength(1);
    expect(listed[0]?.kind).toBe('engineering');
    expect(canClaimOwnerReviewPresence('T1', listOwnerReviewTaskIds([softeng], { branches: { T1: 'wf/fix' } }))).toBe(true);
  });

  it('lists orphan Softeng awaiting_review via outputRefs/diff when branch is gone', () => {
    const orphan = task('T2', 'awaiting_review', {
      workKind: 'software',
      outputRefs: ['wf/orphan'],
      evidence: [{ kind: 'diff', ref: 'wf/orphan' }],
    });
    const listed = listOwnerReviewTasks([orphan], { branches: {} });
    expect(listed.map((item) => item.task.id)).toEqual(['T2']);
    expect(canClaimOwnerReviewPresence('T2', ['T2'])).toBe(true);
  });

  it('excludes live QA from Owner board; Softeng must not claim in-review', () => {
    const underQa = task('T3', 'awaiting_review', { workKind: 'software', outputRefs: ['wf/qa'] });
    const ids = listOwnerReviewTaskIds([underQa], {
      branches: { T3: 'wf/qa' },
      qaReviewing: ['T3'],
    });
    expect(ids).toEqual([]);
    expect(canClaimOwnerReviewPresence('T3', ids)).toBe(false);
    expect(ownerReviewPresenceNote('Ship')).toMatch(/Waiting for your review/);
  });

  it('empty board ⇒ Softeng cannot claim Owner review for that task', () => {
    expect(canClaimOwnerReviewPresence('missing', [])).toBe(false);
  });
});

describe('ownerReview — departmental Approve / Suggest path', () => {
  it('lists Marq/Chev awaiting_review as departmental (not engineering)', () => {
    const marq = task('M1', 'awaiting_review', {
      workKind: 'marketing',
      outputRefs: ['campaigns/pasd-q1'],
    });
    expect(isEngineeringOwnerReview(marq, {})).toBe(false);
    expect(isDepartmentalOwnerReview(marq, {})).toBe(true);
    const listed = listOwnerReviewTasks([marq], {});
    expect(listed[0]?.kind).toBe('departmental');
    expect(listed[0]?.artifactLabel).toBe('campaigns/pasd-q1');
  });

  it('Approve requires visible artifact ref', () => {
    const bare = task('M2', 'awaiting_review', { workKind: 'marketing' });
    expect(hasVisibleArtifactRef(bare)).toBe(false);
    expect(departmentalApproveAllowed(bare).ok).toBe(false);
    const withRef = task('M3', 'awaiting_review', {
      workKind: 'writing',
      evidence: [{ kind: 'revision', ref: 'wiki/drafts/note.md' }],
    });
    expect(visibleArtifactRefs(withRef)).toEqual(['wiki/drafts/note.md']);
    const gate = departmentalApproveAllowed(withRef);
    expect(gate.ok).toBe(true);
    if (gate.ok) expect(gate.refs).toContain('wiki/drafts/note.md');
  });

  it('does not treat live Softeng branch as departmental', () => {
    const softeng = task('S1', 'awaiting_review', { workKind: 'software' });
    expect(isDepartmentalOwnerReview(softeng, { S1: 'wf/s1' })).toBe(false);
  });

  it('recognises generated media asset refs (media/..., MASSET_*, media-asset:*) for departmental Approve', () => {
    expect(isGeneratedMediaArtifactRef('media/projects/jobs/MJOB_1_1.png')).toBe(true);
    expect(isGeneratedMediaArtifactRef('media\\projects\\jobs\\MJOB_1_1.png')).toBe(true);
    expect(isGeneratedMediaArtifactRef('MASSET_abc123def456')).toBe(true);
    expect(isGeneratedMediaArtifactRef('MMA_MASSET_abc123def456')).toBe(true);
    expect(isGeneratedMediaArtifactRef('media-asset:MASSET_abc123def456')).toBe(true);
    expect(isGeneratedMediaArtifactRef('assignment-result:T1')).toBe(false);

    const graphic = task('G1', 'awaiting_review', {
      workKind: 'creative',
      outputRefs: ['assignment-result:G1', 'media\\projects\\jobs\\MJOB_1_1.png', 'media-asset:MASSET_abc123def456'],
      evidence: [{ kind: 'artifact', ref: 'media/projects/jobs/MJOB_1_1.png', note: 'Generated image' }],
    });
    expect(isDepartmentalOwnerReview(graphic, {})).toBe(true);
    const refs = visibleArtifactRefs(graphic);
    expect(refs[0]).toBe('media/projects/jobs/MJOB_1_1.png');
    expect(refs).toContain('media-asset:MASSET_abc123def456');

    const gate = departmentalApproveAllowed(graphic);
    expect(gate.ok).toBe(true);
    if (gate.ok) {
      expect(gate.refs[0]).toBe('media/projects/jobs/MJOB_1_1.png');
    }
  });
});
