import { describe, expect, it } from 'vitest';
import {
  phoneApproveLooksLikeAlreadySettled,
  phoneApproveLooksLikeConflict,
  phoneReviewStillOpen,
  resolveOpenPhoneReview,
} from './phoneEngineeringReviewPath';
import type { PhoneReviewTask } from './PhoneEngineeringReview';

const task = (id: string, title = 'Verify', lifecycle: string = 'awaiting_review'): PhoneReviewTask => ({
  id,
  title,
  engineer: 'Software Engineer',
  branch: `wf/${id}`,
  evidence: [],
  lifecycle,
});

describe('phone engineering review path', () => {
  it('keeps a pinned Verify sheet when the desk poll drops the branch briefly', () => {
    const pinned = task('TASK-1', 'Verify phone Chat dictation');
    expect(resolveOpenPhoneReview({
      reviewTaskId: 'TASK-1',
      pendingReviews: [],
      pinned,
      deskLifecycle: 'awaiting_review',
    })).toEqual(pinned);
    expect(resolveOpenPhoneReview({
      reviewTaskId: 'TASK-1',
      pendingReviews: [task('TASK-1', 'Verify phone Chat dictation (updated)')],
      pinned,
      deskLifecycle: 'awaiting_review',
    })?.title).toBe('Verify phone Chat dictation (updated)');
    expect(resolveOpenPhoneReview({
      reviewTaskId: '',
      pendingReviews: [pinned],
      pinned,
      deskLifecycle: 'awaiting_review',
    })).toBeNull();
  });

  it('never pins a completed / canceled / missing task even when a stale pin remains', () => {
    const pinned = task('TASK-1', 'Verify phone Chat dictation', 'awaiting_review');
    expect(resolveOpenPhoneReview({
      reviewTaskId: 'TASK-1',
      pendingReviews: [],
      pinned,
      deskLifecycle: 'completed',
    })).toBeNull();
    expect(resolveOpenPhoneReview({
      reviewTaskId: 'TASK-1',
      pendingReviews: [],
      pinned,
      deskLifecycle: 'canceled',
    })).toBeNull();
    expect(resolveOpenPhoneReview({
      reviewTaskId: 'TASK-1',
      pendingReviews: [],
      pinned,
      deskLifecycle: null,
    })).toBeNull();
    expect(resolveOpenPhoneReview({
      reviewTaskId: 'TASK-1',
      pendingReviews: [],
      pinned: task('TASK-1', 'Stale', 'completed'),
    })).toBeNull();
    expect(phoneReviewStillOpen('awaiting_review')).toBe(true);
    expect(phoneReviewStillOpen('failed')).toBe(true);
    expect(phoneReviewStillOpen('completed')).toBe(false);
  });

  it('pins failed reviews across a transient pending gap', () => {
    const pinned = task('TASK-2', 'Failed run', 'failed');
    expect(resolveOpenPhoneReview({
      reviewTaskId: 'TASK-2',
      pendingReviews: [],
      pinned,
      deskLifecycle: 'failed',
    })).toEqual(pinned);
  });

  it('recognises merge-conflict Approve refusals for Mark done fallback', () => {
    expect(phoneApproveLooksLikeConflict(
      'Your working copy changed the same lines since this work started, so nothing was merged. Assignment was not completed. On phone tap Mark done if the work is already in your copy.',
    )).toBe(true);
    expect(phoneApproveLooksLikeConflict(
      'Could not set aside 4 uncommitted change(s) on main.',
    )).toBe(true);
    expect(phoneApproveLooksLikeConflict('Only work whose checks pass can be approved.')).toBe(false);
  });

  it('recognises already-settled Approve refusals so the sheet can dismiss', () => {
    expect(phoneApproveLooksLikeAlreadySettled('Only work whose checks pass can be approved.')).toBe(true);
    expect(phoneApproveLooksLikeAlreadySettled('Merge conflict on the same lines.')).toBe(false);
  });

  it('never silently falls back from Approve to completeWithoutApply (no silent branch deletion)', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const source = fs.readFileSync(
      path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'PhoneEngineeringReview.tsx'),
      'utf8',
    );
    const actStart = source.indexOf('const act = async');
    const actEnd = source.indexOf('\n  return (', actStart);
    const actBlock = source.slice(actStart, actEnd);
    expect(actBlock.length).toBeGreaterThan(100);
    expect(actBlock).not.toMatch(/completeWithoutApply:\s*true/);
    expect(source).toMatch(/Approve &amp; merge/);
    expect(actBlock).toMatch(/phoneApproveLooksLikeAlreadySettled/);
    expect(actBlock).toMatch(/await onDone/);
  });

  it('successful approve clears open review: sheet closes after desk adopt and Conversation drops the pin', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const reviewSource = fs.readFileSync(path.resolve(dir, 'PhoneEngineeringReview.tsx'), 'utf8');
    const convoSource = fs.readFileSync(path.resolve(dir, 'PhoneConversation.tsx'), 'utf8');

    // Sheet: parent finishReview closes unless Preview / Stop passes keepOpen.
    expect(reviewSource).toMatch(/await onDone\(nextDesk,\s*opts\)/);
    expect(reviewSource).toMatch(/Preview branch/);
    expect(reviewSource).toMatch(/Open on this phone/);
    expect(reviewSource).toMatch(/keepOpen:\s*true/);

    // Conversation: adopt desk then clear pin unless keepOpen (Preview / Stop).
    expect(convoSource).toMatch(/const finishReview = async/);
    expect(convoSource).toMatch(/if \(!opts\?\.keepOpen\) closeReview\(\)/);
    expect(convoSource).toMatch(/deskLifecycle: openReviewDeskLifecycle/);
    expect(convoSource).toMatch(/if \(activeReviewTask\) return;\s*closeReview\(\);/s);
  });

  it('Verify sheet uses sheet chrome without nested card/notice frames for QA criteria', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const reviewSource = fs.readFileSync(path.resolve(dir, 'PhoneEngineeringReview.tsx'), 'utf8');
    const css = fs.readFileSync(path.resolve(dir, '../styles/app.css'), 'utf8');

    // Sheet body is the surface — no second framed .phone-card inside the sheet.
    expect(reviewSource).toMatch(/chrome="sheet"/);
    expect(reviewSource).toMatch(/phone-review-card--sheet/);
    expect(reviewSource).toMatch(/phone-review-sheet-backdrop/);
    expect(css).toMatch(/\.phone-review-card--sheet\s*\{/);
    expect(css).toMatch(/\.modal-backdrop\.phone-review-sheet-backdrop\s*\{/);
    expect(css).toMatch(/\.phone-review-sheet\s*\{[\s\S]*?width:\s*min\(560px,\s*100%\)/);

    // QA verify / Owner-judgment lists are flat section + checks, not amber notice boxes.
    const escalationStart = reviewSource.indexOf('data-testid="phone-qa-escalation-split"');
    expect(escalationStart).toBeGreaterThan(0);
    const escalationBlock = reviewSource.slice(
      reviewSource.lastIndexOf('return (', escalationStart),
      reviewSource.indexOf('})()}', escalationStart) + 5,
    );
    expect(escalationBlock).toMatch(/phone-review-criteria/);
    expect(escalationBlock).toMatch(/Verified objectively by QA/);
    expect(escalationBlock).toMatch(/Needs Owner judgment/);
    expect(escalationBlock).not.toMatch(/phone-review-notice/);
    expect(css).toMatch(/\.phone-review-criteria\s*\{/);
    expect(css).toMatch(/\.phone-review-note\s*\{/);
  });
});
