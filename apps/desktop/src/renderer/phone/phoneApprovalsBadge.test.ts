import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { extractPendingEngineeringReviews, type PhoneDeskForReviews } from './PhoneEngineeringReview';
import {
  countPendingPhoneApprovals,
  fetchPendingPhoneApprovalCount,
  hitlPendingList,
  PHONE_APPROVALS_POLL_MS,
  PHONE_WORKFORCE_DESK_UPDATED_EVENT,
  phoneApprovalsBadgeView,
  phoneDashboardApprovalsKpi,
} from './phoneApprovalsBadge';

const root = path.dirname(fileURLToPath(import.meta.url));

function read(name: string): string {
  return readFileSync(path.resolve(root, name), 'utf8');
}

function deskWithReview(lifecycle: string = 'awaiting_review'): PhoneDeskForReviews {
  return {
    snapshot: {
      employees: [{ id: 'eng', name: 'Ada', title: 'Software Engineer' }],
      positions: [{ id: 'pos-eng', title: 'Software Engineer' }],
      tasks: [{
        id: 'TASK-1',
        title: 'Verify phone Approvals badge',
        assignment: {
          assigneeEmployeeId: 'eng',
          lifecycle,
          workKind: 'engineering_run',
          evidence: [{ kind: 'diff', ref: 'wt/TASK-1' }],
        },
      }],
    },
    engineering: {
      branches: { 'TASK-1': 'wf/TASK-1' },
      running: [],
      queued: [],
    },
  };
}

describe('phone Approvals badge — live queue SoT', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('badge is warn+(n) only when pending > 0; empty → gray, title Approvals, no mini-badge', () => {
    expect(phoneApprovalsBadgeView(0)).toEqual({
      count: 0,
      isWarn: false,
      title: 'Approvals',
      showMiniBadge: false,
    });
    expect(phoneApprovalsBadgeView(2)).toEqual({
      count: 2,
      isWarn: true,
      title: '2 pending approvals',
      showMiniBadge: true,
    });
    expect(phoneApprovalsBadgeView(-1).isWarn).toBe(false);
  });

  it('excludes awaiting_review tasks still in qaReviewing; includes them after QA clears', () => {
    const desk = deskWithReview('awaiting_review');
    expect(extractPendingEngineeringReviews(desk)).toHaveLength(1);

    const whileQa: PhoneDeskForReviews = {
      ...desk,
      engineering: {
        ...desk.engineering,
        qaReviewing: ['TASK-1'],
      },
    };
    expect(extractPendingEngineeringReviews(whileQa)).toHaveLength(0);

    const afterQa: PhoneDeskForReviews = {
      ...desk,
      engineering: {
        ...desk.engineering,
        qaReviewing: [],
      },
    };
    expect(extractPendingEngineeringReviews(afterQa)).toHaveLength(1);
  });

  it('count matches Approvals list: HITL pending + extractPendingEngineeringReviews', () => {
    const desk = deskWithReview('awaiting_review');
    const reviews = extractPendingEngineeringReviews(desk);
    expect(reviews).toHaveLength(1);

    const hitl = [{ id: 'hitl-1' }, { id: 'hitl-2' }];
    const total = countPendingPhoneApprovals({
      hitlRes: { items: hitl },
      desk,
      deskOk: true,
    });
    expect(total).toBe(hitl.length + reviews.length);
    expect(total).toBe(3);

    expect(countPendingPhoneApprovals({
      hitlRes: { items: [] },
      desk,
      deskOk: true,
    })).toBe(1);

    expect(countPendingPhoneApprovals({
      hitlRes: { pending: [] },
      desk: deskWithReview('completed'),
      deskOk: true,
    })).toBe(0);

    expect(hitlPendingList({ items: hitl })).toHaveLength(2);
    expect(hitlPendingList(null)).toEqual([]);
  });

  it('after pending clears without navigating away, badge returns to neutral (refresh harness)', async () => {
    // Harness: same path PhoneFrame uses on interval / desk update / Approvals load —
    // not a location.pathname change.
    let approvalCount = 3;
    let badge = phoneApprovalsBadgeView(approvalCount);
    expect(badge.isWarn).toBe(true);
    expect(badge.showMiniBadge).toBe(true);

    const hitlListPending = vi.fn(async () => ({ items: [] as unknown[] }));
    const snapshot = vi.fn(async () => ({ ok: true, desk: deskWithReview('completed') }));
    vi.stubGlobal('window', {
      mmg: { workforce: { hitlListPending, snapshot } },
      dispatchEvent: () => true,
    });

    approvalCount = await fetchPendingPhoneApprovalCount();
    badge = phoneApprovalsBadgeView(approvalCount);

    expect(approvalCount).toBe(0);
    expect(badge).toEqual({
      count: 0,
      isWarn: false,
      title: 'Approvals',
      showMiniBadge: false,
    });
    expect(hitlListPending).toHaveBeenCalled();
    expect(snapshot).toHaveBeenCalled();
  });

  it('Approvals empty state matches badge (both use the same pending count)', () => {
    const emptyTotal = countPendingPhoneApprovals({
      hitlRes: { items: [] },
      desk: { snapshot: { tasks: [] }, engineering: { branches: {} } },
      deskOk: true,
    });
    const badge = phoneApprovalsBadgeView(emptyTotal);
    expect(emptyTotal).toBe(0);
    expect(badge.isWarn).toBe(false);
    expect(badge.title).toBe('Approvals');

    const approvalsSrc = read('PhoneApprovalsDeliverables.tsx');
    expect(approvalsSrc).toMatch(/countPendingPhoneApprovals/);
    expect(approvalsSrc).toMatch(/All clear — nothing waiting for verification or approval/);
    expect(approvalsSrc).toMatch(/onCountChange\?\.\(total\)/);
  });

  it('Home Approvals KPI never warns from stale metrics when live count is 0', () => {
    expect(phoneDashboardApprovalsKpi(0)).toBe(0);
    expect(phoneDashboardApprovalsKpi(null)).toBe(0);
    expect(phoneDashboardApprovalsKpi(undefined)).toBe(0);
    expect(phoneDashboardApprovalsKpi(4)).toBe(4);

    const dash = read('PhoneDashboard.tsx');
    expect(dash).toMatch(/phoneDashboardApprovalsKpi\(liveApprovals\)/);
    expect(dash).not.toMatch(/liveApprovals \?\? metrics\.pendingApprovals/);
    expect(dash).toMatch(/PHONE_WORKFORCE_DESK_UPDATED_EVENT/);
    expect(dash).toMatch(/PHONE_HOME_RECOVERED_EVENT/);
  });

  it('PhoneFrame refreshes on interval, home recover, and desk update — not pathname-only', () => {
    const frame = read('PhoneFrame.tsx');
    expect(frame).toMatch(/fetchPendingPhoneApprovalCount/);
    expect(frame).toMatch(/setInterval\(refresh,\s*PHONE_APPROVALS_POLL_MS\)/);
    expect(frame).toMatch(/PHONE_HOME_RECOVERED_EVENT/);
    expect(frame).toMatch(/PHONE_WORKFORCE_DESK_UPDATED_EVENT/);
    expect(frame).toMatch(/phoneApprovalsBadgeView\(approvalCount\)/);
    expect(frame).toMatch(/data-testid="phone-approvals-badge"/);
    // Regression: must not only refresh when the route changes.
    expect(frame).not.toMatch(/fetchPendingPhoneApprovalCount[\s\S]*\},\s*\[location\.pathname\]/);
    expect(frame).not.toMatch(/setApprovalCount\(list\.length \+ reviews\.length\)[\s\S]*\},\s*\[location\.pathname\]/);

    const conversation = read('PhoneConversation.tsx');
    expect(conversation).toMatch(/emitPhoneWorkforceDeskUpdated\(\)/);

    expect(PHONE_APPROVALS_POLL_MS).toBe(12_000);
    expect(PHONE_WORKFORCE_DESK_UPDATED_EVENT).toBe('mmg:phone-workforce-desk-updated');
  });
});
