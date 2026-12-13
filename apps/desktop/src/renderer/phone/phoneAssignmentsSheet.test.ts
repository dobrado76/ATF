import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  collectPhoneAssignments,
  collectPhoneQueuedIntents,
  intentReorderSteps,
  reorderSameBandIds,
  type PhoneAssignmentDesk,
} from './PhoneAssignmentsSheet';

const sampleDesk: PhoneAssignmentDesk = {
  snapshot: {
    positions: [
      { id: 'pos-cos', title: 'Chief of Staff' },
      { id: 'pos-eng', title: 'Software Engineer' },
    ],
    employees: [
      { id: 'emp-cos', name: 'Cosner', positionId: 'pos-cos', status: 'active' },
      { id: 'emp-eng', title: 'Software Engineer', positionId: 'pos-eng', status: 'active' },
    ],
    intents: [
      {
        id: 'int-2',
        employeeId: 'emp-eng',
        kind: 'follow_up',
        state: 'queued',
        sortOrder: 2,
        text: 'Second follow-up',
      },
      {
        id: 'int-1',
        employeeId: 'emp-eng',
        kind: 'follow_up',
        state: 'queued',
        sortOrder: 1,
        text: 'First follow-up',
      },
      {
        id: 'int-done',
        employeeId: 'emp-eng',
        kind: 'follow_up',
        state: 'delivered',
        sortOrder: 0,
        text: 'Already delivered',
      },
    ],
    tasks: [
      {
        id: 't-planned',
        title: 'Verify phone Approve',
        status: 'planned',
        assignment: { assigneeEmployeeId: 'emp-eng', lifecycle: 'accepted', queueOrder: 0 },
      },
      {
        id: 't-exec',
        title: 'Rebuild BCC Phone shell APK',
        status: 'in_progress',
        assignment: { assigneeEmployeeId: 'emp-eng', lifecycle: 'executing', queueOrder: 1 },
      },
      {
        id: 't-review',
        title: 'Fix dictation timing',
        status: 'in_progress',
        assignment: { assigneeEmployeeId: 'emp-eng', lifecycle: 'awaiting_review', queueOrder: 2 },
      },
      {
        id: 't-failed',
        title: 'Flaky integration test',
        status: 'in_progress',
        assignment: { assigneeEmployeeId: 'emp-eng', lifecycle: 'failed', queueOrder: 3 },
      },
      {
        id: 't-done',
        title: 'Already completed',
        status: 'completed',
        assignment: { assigneeEmployeeId: 'emp-eng', lifecycle: 'completed' },
      },
    ],
  },
  engineering: {
    running: ['t-exec'],
    queued: ['t-planned'],
    queuedJobs: [
      {
        taskId: 't-planned',
        title: 'Verify phone Approve',
        employeeId: 'emp-eng',
        criteria: 'Check approve flow on phone',
        feedback: 'Keep it concise',
      },
    ],
  },
};

describe('PhoneAssignmentsSheet', () => {
  it('collects open assignments in status-banded FIFO and excludes completed', () => {
    const all = collectPhoneAssignments(sampleDesk);
    expect(all.map((r) => r.id)).toEqual(['t-exec', 't-planned', 't-review', 't-failed']);
    expect(all[0]?.employeeName).toMatch(/Software Engineer/);
    expect(all[1]?.canEditQueuedJob).toBe(true);
    expect(all[1]?.criteria).toBe('Check approve flow on phone');
    expect(all[1]?.feedback).toBe('Keep it concise');
    expect(all[2]?.awaitingReview).toBe(true);
    expect(collectPhoneAssignments(sampleDesk, 'emp-cos')).toEqual([]);
    expect(collectPhoneAssignments(sampleDesk, 'emp-eng').map((r) => r.id)).toEqual([
      't-exec',
      't-planned',
      't-review',
      't-failed',
    ]);
  });

  it('collects only queued follow-up intents ordered by sortOrder', () => {
    const intents = collectPhoneQueuedIntents(sampleDesk);
    expect(intents.map((i) => i.id)).toEqual(['int-1', 'int-2']);
    expect(collectPhoneQueuedIntents(sampleDesk, 'emp-cos')).toEqual([]);
  });

  it('reorders assignments only within the same status band and same employee (upward and downward)', () => {
    const rows = collectPhoneAssignments(sampleDesk);
    // Upward drag within Active band (band 1): 't-review' onto 't-planned'.
    expect(reorderSameBandIds(rows, 't-review', 't-planned')).toEqual({
      employeeId: 'emp-eng',
      orderedTaskIds: ['t-exec', 't-review', 't-planned', 't-failed'],
    });
    // Downward drag onto adjacent item in a 2-item band: 't-planned' onto 't-review'.
    expect(reorderSameBandIds(rows, 't-planned', 't-review')).toEqual({
      employeeId: 'emp-eng',
      orderedTaskIds: ['t-exec', 't-review', 't-planned', 't-failed'],
    });
    // Downward drag to the bottom of a 3-item band.
    const threeInBand = [
      { id: 't-exec', employeeId: 'emp-eng', band: 0 },
      { id: 't-a', employeeId: 'emp-eng', band: 1 },
      { id: 't-b', employeeId: 'emp-eng', band: 1 },
      { id: 't-c', employeeId: 'emp-eng', band: 1 },
      { id: 't-failed', employeeId: 'emp-eng', band: 2 },
    ];
    expect(reorderSameBandIds(threeInBand, 't-a', 't-c')).toEqual({
      employeeId: 'emp-eng',
      orderedTaskIds: ['t-exec', 't-b', 't-c', 't-a', 't-failed'],
    });
    expect(reorderSameBandIds(threeInBand, 't-a', 't-b')).toEqual({
      employeeId: 'emp-eng',
      orderedTaskIds: ['t-exec', 't-b', 't-a', 't-c', 't-failed'],
    });
    // Cross-band drops (Executing band 0 <-> Active band 1, or Active band 1 <-> Failed band 2) are refused.
    expect(reorderSameBandIds(rows, 't-planned', 't-exec')).toBeNull();
    expect(reorderSameBandIds(rows, 't-failed', 't-planned')).toBeNull();
  });

  it('computes step-by-step reorderIntent calls for dragging queued follow-ups', () => {
    const intents = [
      { id: 'i1', employeeId: 'emp-eng' },
      { id: 'i2', employeeId: 'emp-eng' },
      { id: 'i3', employeeId: 'emp-eng' },
    ];
    expect(intentReorderSteps(intents, 'i3', 'i1')).toEqual([
      { intentId: 'i3', direction: 'up' },
      { intentId: 'i3', direction: 'up' },
    ]);
    expect(intentReorderSteps(intents, 'i1', 'i2')).toEqual([
      { intentId: 'i1', direction: 'down' },
    ]);
    expect(intentReorderSteps(intents, 'i1', 'i1')).toBeNull();
  });

  it('unifies Phone toolbar to one Assignments button with pointer-drag handles and zero up/down arrows', () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const sheet = readFileSync(path.join(dir, 'PhoneAssignmentsSheet.tsx'), 'utf8');
    const convo = readFileSync(path.join(dir, 'PhoneConversation.tsx'), 'utf8');

    expect(sheet).toMatch(/ModalBackdrop/);
    expect(sheet).toMatch(/action:\s*'dispatch'/);
    expect(sheet).toMatch(/assigneeDefaultsToToolLoop/);
    expect(sheet).toMatch(/toolLoop:\s*true/);
    // awaiting_review uses Review CTA — not silent Mark completed / Discard accept-delete.
    expect(sheet).toMatch(/!task\.awaitingReview/);
    expect(sheet).toMatch(/action:\s*'discardRun',\s*taskId:\s*task\.id,\s*asCompleted:\s*true/);
    expect(sheet).toMatch(/action:\s*'discardRun',\s*taskId:\s*task\.id\s*\}/);
    expect(sheet).toMatch(/Approve, Suggest, or Discard this review/);

    // Pointer-event drag handle reordering (no HTML5-only draggable, no ArrowUp/ArrowDown buttons).
    expect(sheet).toMatch(/GripVertical/);
    expect(sheet).toMatch(/onPointerDown/);
    expect(sheet).toMatch(/onPointerMove/);
    expect(sheet).toMatch(/onPointerUp/);
    expect(sheet).toMatch(/setPointerCapture/);
    expect(sheet).toMatch(/touchAction:\s*'none'/);
    expect(sheet).toMatch(/statusBandForAssignment/);
    expect(sheet).toMatch(/is-dragging/);
    expect(sheet).toMatch(/is-drag-over/);
    expect(sheet).toMatch(/action:\s*'reorderAssignments'/);
    expect(sheet).toMatch(/action:\s*'editQueuedJob'/);
    expect(sheet).toMatch(/action:\s*'editIntent'/);
    expect(sheet).toMatch(/action:\s*'withdrawIntent'/);
    expect(sheet).toMatch(/action:\s*'reorderIntent'/);
    expect(sheet).not.toMatch(/ArrowUp|ArrowDown/);

    // PhoneConversation has a single ClipboardList Assignments button and no separate Queue button/modal.
    expect(convo).toMatch(/<PhoneAssignmentsSheet/);
    expect(convo).toMatch(/aria-label="Open assignments"/);
    expect(convo).toMatch(/assignmentsBadgeCount/);
    expect(convo).toMatch(/onOpenQueue=\{\(\) => setAssignmentsOpen\(true\)\}/);
    expect(convo).not.toMatch(/QueueInspectorDialog/);
    expect(convo).not.toMatch(/ListOrdered/);
    expect(convo).not.toMatch(/aria-label="Inspect queue"/);
    // Softeng Status ⊆ Owner board (Desktop + Phone parity).
    expect(convo).toMatch(/softengOwnerReviewStatus/);
    expect(convo).toMatch(/phoneChatStatus/);
  });

  it('never traps the modal on Close or backdrop dismiss during busy/dispatch actions', () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const sheet = readFileSync(path.join(dir, 'PhoneAssignmentsSheet.tsx'), 'utf8');
    const empSheet = readFileSync(path.join(dir, 'PhoneEmployeeSheet.tsx'), 'utf8');
    const convo = readFileSync(path.join(dir, 'PhoneConversation.tsx'), 'utf8');
    const css = readFileSync(path.join(dir, '..', 'styles', 'app.css'), 'utf8');

    // allowBackdropDismiss only blocks on unsaved edit forms, never on busyId.
    expect(sheet).toMatch(/const hasUnsavedEdit = editingJobId !== null \|\| editingIntentId !== null;/);
    expect(sheet).toMatch(/allowBackdropDismiss=\{!hasUnsavedEdit\}/);
    expect(sheet).not.toMatch(/isDirty\s*=\s*Boolean\(busyId/);
    expect(sheet).not.toMatch(/allowBackdropDismiss=\{[^}]*busyId/);

    // Close (×) button is never disabled, stops propagation, and uses phone-sheet-close-btn styling.
    const closeBtn = sheet.match(/<button[\s\S]*?aria-label="Close"[\s\S]*?<\/button>/);
    expect(closeBtn).not.toBeNull();
    expect(closeBtn?.[0]).not.toMatch(/disabled=/);
    expect(closeBtn?.[0]).toMatch(/phone-sheet-close-btn/);
    expect(closeBtn?.[0]).toMatch(/e\.stopPropagation\(\);\s*onClose\(\);/);

    // Touch tap target >= 36px, flex-shrink: 0, elevated z-index in app.css.
    const closeCss = css.match(/\.phone-sheet-head\s+\.kf-icon-btn,\s*\.phone-sheet-close-btn\s*\{[^}]*\}/)?.[0] ?? '';
    expect(closeCss).toMatch(/flex-shrink:\s*0/);
    expect(closeCss).toMatch(/min-width:\s*36px/);
    expect(closeCss).toMatch(/min-height:\s*36px/);
    expect(closeCss).toMatch(/z-index:\s*2/);

    // PhoneEmployeeSheet only blocks backdrop dismiss on dirty, never on saving/assigning, and Close is never disabled.
    expect(empSheet).toMatch(/allowBackdropDismiss=\{!dirty\}/);
    expect(empSheet).not.toMatch(/allowBackdropDismiss=\{!dirty\s*&&\s*!saving/);
    const empCloseBtn = empSheet.match(/<button[\s\S]*?aria-label="Close"[\s\S]*?<\/button>/);
    expect(empCloseBtn).not.toBeNull();
    expect(empCloseBtn?.[0]).not.toMatch(/disabled=/);

    // PhoneConversation closes all open Workforce sheets on Android Back (popstate) and Escape.
    expect(convo).toMatch(/window\.addEventListener\('popstate',\s*onPopState\)/);
    expect(convo).toMatch(/window\.addEventListener\('keydown',\s*onKeyDown\)/);
    expect(convo).toMatch(/assignmentsOpen\s*\|\|\s*employeePickerOpen\s*\|\|\s*Boolean\(editEmployeeId\)\s*\|\|\s*Boolean\(reviewTaskId\)/);

    // resume() fires dispatch and closes the sheet immediately without awaiting the full run.
    const resumeBlock = sheet.match(/const resume = [\s\S]*?^\s{2}\};/m);
    expect(resumeBlock).not.toBeNull();
    expect(resumeBlock?.[0]).toMatch(/void onCommand\(/);
    expect(resumeBlock?.[0]).toMatch(/onClose\(\)/);
    expect(resumeBlock?.[0]).not.toMatch(/setBusyId/);
  });
});
